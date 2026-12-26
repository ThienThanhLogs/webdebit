/* Sổ khách V7 bản live — phần thuần của khung Bảng giá (so-khach-v7-price-ui.js): so tên nơi đi, tên shipper, hai bảng giá; xếp hàng khi dán.
 * Không đụng trang, không gọi máy chủ, không tính tiền. */
const SoKhachV7SoBangGia = (() => {
  'use strict';
  const { dateText } = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');
  // Khóa so tên như server (_price_key): hoa, gộp khoảng trắng.
  const keyOf = text => String(text ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  // Tên shipper gần giống một shipper TT: bỏ khoảng trắng/dấu chấm/gạch thì trùng, hoặc khác không quá 2 ký tự.
  const loose = text => keyOf(text).replace(/[\s.\-_,]/g, '');
  function distance(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) {
      const current = [i];
      for (let j = 1; j <= b.length; j += 1) current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
    return previous[b.length];
  }
  const lookalike = (name, ships) => ships.find(ship => { const [a, b] = [loose(name), loose(ship)]; return a && b && (a === b || (Math.min(a.length, b.length) >= 5 && distance(a, b) <= 2)); });
  // Bảng giá đổi gì: so bảng đã lưu với bảng sắp gửi (chỉ là dữ liệu bảng, không phải tiền). So giá có hiệu lực từng ngày chứ không
  // so từng đợt, nên giá nào bắt đầu, đổi hay dừng cũng có mặt, kể cả loại giá mà màn gõ không hiện.
  function tableChanges(before, after) {
    const endsOf = table => {
      const map = new Map();   // ngày bắt đầu → các ngày kết thúc; '' là còn dùng
      for (const item of table?.periods ?? []) map.set(item.valid_from, [...new Set([...(map.get(item.valid_from) ?? []), item.valid_to ?? ''])].sort());
      return map;
    };
    const rateKey = rate => `${keyOf(rate.location)}|${keyOf(rate.destination)}|${rate.tier}`;
    const keysAt = (table, from, to) => (table?.periods ?? []).filter(item => item.valid_from === from && (to == null || (item.valid_to ?? '') === to)).flatMap(item => (item.rates ?? []).map(rateKey));
    const pricesOf = table => {
      const map = new Map();
      for (const item of table?.periods ?? []) for (const rate of item.rates ?? []) {
        const key = rateKey(rate);
        map.set(key, [...(map.get(key) ?? []), { from: item.valid_from, to: item.valid_to ?? '', price: String(rate.unit_price_vnd) }]);
      }
      return map;
    };
    const [old, now, oldPrices, newPrices] = [endsOf(before), endsOf(after), pricesOf(before), pricesOf(after)];
    // lines: các cặp [nhãn, giá trị] cho bảng tóm tắt ở bước xem lại; đợt mới đứng đầu.
    const lines = [], until = to => to ? ` đến ${dateText(to)}` : '';
    for (const [from, ends] of now) if (!old.has(from)) for (const to of ends) lines.push(['Áp dụng từ', `${dateText(from)}${until(to)}`]);
    for (const [from, ends] of now) if (old.has(from) && ends.join() !== old.get(from).join()) {
      const added = ends.filter(to => !old.get(from).includes(to)), left = keysAt(after, from);
      // Hai đợt cùng ngày bắt đầu mà một đợt biến mất: không giá nào của nó còn ở ngày đó là bị xóa, còn thì chỉ là đổi ngày kết thúc.
      const gone = old.get(from).filter(to => old.get(from).length > ends.length && !ends.includes(to) && !keysAt(before, from, to).some(key => left.includes(key)));
      for (const to of added.length || gone.length ? added : [ends[0] && ends.at(-1)]) lines.push([`Đợt từ ${dateText(from)}`, to ? `hết ngày ${dateText(to)}` : 'còn dùng, bỏ ngày kết thúc']);
      for (const to of gone) lines.push(['Xóa đợt', `từ ${dateText(from)}${until(to)}`]);
    }
    for (const [from, ends] of old) if (!now.has(from)) for (const to of ends) lines.push(['Xóa đợt', `từ ${dateText(from)}${until(to)}`]);
    const spans = spansOf([...(before?.periods ?? []), ...(after?.periods ?? [])].map(item => ({ from: item.valid_from, to: item.valid_to ?? '' }))).reverse();
    const priceOn = (list, day) => (list ?? []).find(item => item.from <= day && (!item.to || item.to >= day))?.price ?? null;
    const rows = [];
    for (const key of new Set([...oldPrices.keys(), ...newPrices.keys()])) {
      const [kho, den, tier] = key.split('|');
      let last = null;
      for (const { from, to } of spans) {
        const was = priceOn(oldPrices.get(key), from), is = priceOn(newPrices.get(key), from);
        if (was === is) { last = null; continue; }
        if (last?.to && addDays(last.to, 1) === from && last.was === was && last.is === is) last.to = to;
        else rows.push(last = { kho, den, from, to, tier, was, is });
      }
    }
    const order = row => [row.from, row.to ?? '9999-12-31', row.kho, row.den, row.tier];
    rows.sort((a, b) => order(a).reduce((sum, part, i) => sum || part.localeCompare(order(b)[i]), 0));
    const ships = [new Set((before?.tt_shippers ?? []).map(keyOf)), new Set((after?.tt_shippers ?? []).map(keyOf))];
    const added = [...ships[1]].filter(name => !ships[0].has(name)), removed = [...ships[0]].filter(name => !ships[1].has(name));
    if (added.length) lines.push(['Sang giá TT', added.join(', ')]);
    if (removed.length) lines.push(['Về giá khách', removed.join(', ')]);
    return { lines, rows };
  }
  // Bảng sắp gửi có giá TT bắt đầu hay đổi mà không shipper nào tính giá TT: giá đó không áp cho chuyến nào, phải hỏi trước khi lưu.
  // Đổi tên nơi đi thì giá TT cũ chỉ sang tên mới, không phải giá mới: tên cũ không còn trong bảng, tên mới chưa từng có.
  function ttForNobody(before, after) {
    if (after.tt_shippers.length) return false;
    const rows = tableChanges(before, after).rows.filter(row => row.tier === 'tt');
    const has = (table, { kho, den }) => (table?.periods ?? []).some(item => (item.rates ?? []).some(rate => keyOf(rate.location) === kho && keyOf(rate.destination) === den));
    return rows.some(row => row.is != null && (has(before, row) || !rows.some(old => !has(after, old) && old.was === row.is && old.from === row.from && old.to === row.to)));
  }
  const addDays = (iso, days) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + days)).toISOString().slice(0, 10);
  // Cắt trục ngày ở mọi chỗ có đợt bắt đầu hay kết thúc, mới nhất trước: trong một đoạn thì giá khách và giá TT không đổi, kể cả khi
  // hai loại giá đổi khác ngày nhau. ranges của đoạn là các đợt phủ trọn đoạn đó, đợt bắt đầu muộn nhất trước. to = null là còn dùng.
  function spansOf(ranges) {
    const cuts = [...new Set(ranges.flatMap(({ from, to }) => to ? [from, addDays(to, 1)] : [from]))].sort();
    return cuts.map((from, i) => ({ from, to: cuts[i + 1] ? addDays(cuts[i + 1], -1) : null,
      ranges: ranges.filter(item => item.from <= from && (!item.to || item.to >= from)).sort((a, b) => b.from.localeCompare(a.from)) }))
      .filter(span => span.ranges.length).reverse();
  }
  // Ngày dạng d/m/yyyy hoặc dd/mm/yyyy (như Sheet hiện) → yyyy-mm-dd; sai thì null.
  function isoOf(text) {
    const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(String(text ?? '').trim());
    if (!match) return null;
    const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return date.toISOString().slice(0, 10);
  }
  // Vùng chép từ Excel, Sheet → dòng, ô. Chỉ bỏ dấu xuống dòng kèm sau ô cuối: ô trống ở cuối cột vẫn là một ô.
  const splitLines = text => String(text).replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map(line => line.split('\t').map(cell => cell.trim()));
  // Dán cột tên (Nơi đi, Nơi đến) vào lưới từ hàng start; parts: mỗi dòng dán một { kho, den }, cột nào không dán thì không có khóa.
  // Các dòng vừa dán thành một khối liền từ start, đúng thứ tự dán, để cột giá dán lượt sau (điền theo vị trí) đứng đúng nơi. Nơi đã
  // có thì cả hàng dời theo, giá mọi đợt đi cùng tên. Mỗi dòng dán một hàng, kể cả dòng trống và nơi lặp lại: bớt hàng nào là giá dưới lệch.
  // make: hàng mới; keep(row): hàng bị dán đè còn phải giữ; saved(row): hàng có từ trước khi sửa, giá của nó không đổi nơi đến. Trả { block: hàng của từng dòng dán, rows: cả lưới }.
  function placeNames(rows, start, parts, { make, keep, saved }) {
    const was = rows.slice(start, start + parts.length), taken = new Set();
    const wanted = parts.map((part, k) => {
      const kho = keyOf('kho' in part ? part.kho : was[k]?.kho);
      if (parts.some(item => 'den' in item)) return { kho, den: keyOf(part.den) };
      // Không dán Nơi đến thì cột đó đứng yên như Excel: dòng người tự đưa vào giữ nơi đến đang có, kẻo sửa một tên sai là mất nơi đến cả cột.
      if (was[k]?.own && was[k].den) return { kho, den: keyOf(was[k].den) };
      // Hàng khác (đã lưu, máy điền sẵn): chỉ giữ nơi đến khi dán đúng tên cũ vào đúng hàng của nó. Nơi đi có nhiều nơi đến thì để trống, không đoán.
      const only = kho && rows.filter(row => keyOf(row.kho) === kho).length === 1 && parts.filter(item => keyOf(item.kho) === kho).length === 1;
      return { kho, den: only && keyOf(was[k]?.kho) === kho ? keyOf(was[k].den) : '' };
    });
    const found = wanted.map(({ kho, den }) => {
      const row = kho && rows.find(item => !taken.has(item) && keyOf(item.kho) === kho && keyOf(item.den) === den);
      if (row) taken.add(row);
      return row;
    });
    const block = found.map((row, k) => {
      if (row) return row;
      if ('kho' in parts[k] || !was[k].fresh || saved(was[k]) || taken.has(was[k])) return Object.assign(make(), wanted[k]);
      taken.add(was[k]);   // chỉ dán Nơi đến vào hàng còn gõ tên được: điền vào chính hàng đó
      return Object.assign(was[k], { den: wanted[k].den });
    });
    // own: hàng người tự đưa vào (dán, hay bấm Thêm nơi đi); cột giá dán cho các hàng đó không tràn sang nơi máy điền sẵn, nơi đã lưu hay nơi
    // bị dán đè. Hàng bị đè xuống sau các hàng own liền dưới, kẻo chen giữa danh sách của người đang dán.
    const free = row => !taken.has(row), below = rows.slice(start + parts.length).filter(free), pushed = was.filter(row => free(row) && keep(row));
    const run = below.findIndex(row => !row.own), cut = run < 0 ? below.length : run;
    for (const row of block) row.own = true;
    for (const row of pushed) row.own = false;
    return { block, rows: [...rows.slice(0, start).filter(free), ...block, ...below.slice(0, cut), ...pushed, ...below.slice(cut)] };
  }
  // Cột giá dán riêng thuộc về dòng (form.laid, kèm giá trước lúc dán): dán lại cột tên thì giá đó sang tên mới, nơi cũ lấy lại giá trước.
  // Giá đã lưu, giá gõ tay và giá dán cùng lượt với tên là giá của nơi: đi theo nơi, và giá dán riêng không đè lên hai loại sau (form.fixed).
  // form(): bảng giá đang sửa (đổi bản khi mở lại); giá trị trong ô do price-ui giữ, ở đây chỉ nhớ giá nào thuộc về đâu.
  function priceMarks({ form, cellKey, cellOf, setCell }) {
    const priceKey = (row, period, tier) => `${cellKey(row, period)}|${tier}`;
    function lay(row, period, tier, value) {
      const key = priceKey(row, period, tier);
      if (!form().laid.has(key)) form().laid.set(key, { was: cellOf(row, period)[tier], fixed: form().fixed.delete(key) });
      setCell(row, period, tier, value);
    }
    function fix(row, period, tier, value) {
      const key = priceKey(row, period, tier);
      form().laid.delete(key); form().fixed.add(key);
      setCell(row, period, tier, value);
    }
    function lift(row, period, tier) {
      const key = priceKey(row, period, tier), { was, fixed } = form().laid.get(key);
      form().laid.delete(key); if (fixed) form().fixed.add(key);
      setCell(row, period, tier, was);
    }
    return { priceKey, lay, fix, lift };
  }
  return { keyOf, lookalike, tableChanges, ttForNobody, addDays, spansOf, isoOf, splitLines, placeNames, priceMarks };
})();

if (typeof module !== 'undefined') module.exports = SoKhachV7SoBangGia;
