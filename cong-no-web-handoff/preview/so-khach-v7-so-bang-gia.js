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
  // Thứ tự các đợt: ngày bắt đầu, rồi ngày kết thúc (trống là còn dùng); ngày gõ sai xuống cuối.
  const sortKey = period => [isoOf(period.from) ?? '9999-99-99', String(period.to).trim() ? (isoOf(period.to) ?? '9999-99-99') : '9999-12-31'];
  function byDate(a, b) {
    const [x, y] = [sortKey(a), sortKey(b)];
    return x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]) || a.uid - b.uid;
  }
  // Nhãn đợt: "từ 01/12", "21/11 – 30/11"; năm chỉ ghi khi khác năm nay (year), và ghi một lần nếu hai ngày cùng năm.
  function labelOf({ from, to }, year, dmy) {
    const start = isoOf(from), end = String(to).trim() ? isoOf(to) : '';
    if (!start || end === null) return [from, to].map(text => String(text).trim()).filter(Boolean).join(' – ') || 'chưa có ngày';
    const day = (iso, ...years) => years.includes(iso.slice(0, 4)) ? dmy(iso).slice(0, 5) : dmy(iso);
    return end ? `${day(start, year, end.slice(0, 4))} – ${day(end, year)}` : `từ ${day(start, year)}`;
  }
  // Đợt giá so với hôm nay (iso): future chưa tới ngày, old đã hết hạn, còn lại đang dùng. Chỉ để đọc, không phải luật tra giá.
  function stateAt({ from, to }, now) {
    const end = String(to).trim() ? isoOf(to) : '';
    return isoOf(from) > now ? 'future' : end && end < now ? 'old' : 'now';
  }
  // Cột tên sắp dán có đặt nơi khác lên dòng của hàng này, hay nêu nơi của nó ở dòng khác không.
  function movesPlace(rows, start, parts, row) {
    const here = (part, k) => part && keyOf('kho' in part ? part.kho : rows[start + k]?.kho) === keyOf(row.kho) && (!('den' in part) || keyOf(part.den) === keyOf(row.den));
    const at = rows.indexOf(row) - start;
    return !here(parts[at], at) && (at in parts || parts.some(here));
  }
  // Dòng k còn đúng tên, hàng của nó người dùng thêm chưa ghi nơi đến: nơi đến vừa dán điền vào chính hàng đó, giá ở lại dòng. Cặp đó đã đứng
  // sẵn trong khối thì là đổi chỗ các cặp, không phải điền thêm.
  function fillsDen(was, parts, k, saved) {
    const row = was[k], part = parts[k], kho = keyOf(row?.kho), den = keyOf(part.den);
    return Boolean(kho && !keyOf(row.den) && !saved(row) && (!('kho' in part) || keyOf(part.kho) === kho)
      && !was.some(item => keyOf(item.kho) === kho && keyOf(item.den) === den));
  }
  // Dán cột tên (Nơi đi, Nơi đến) vào lưới từ hàng start; parts: mỗi dòng dán một { kho, den }, cột nào không dán thì không có khóa.
  // Các dòng vừa dán thành một khối liền từ start, đúng thứ tự dán, để cột giá dán lượt sau (điền theo vị trí) đứng đúng nơi. Nơi đã
  // có thì cả hàng dời theo, giá mọi đợt đi cùng tên. Mỗi dòng dán một hàng, kể cả dòng trống và nơi lặp lại: bớt hàng nào là giá dưới lệch.
  // make: hàng mới; keep(row): hàng bị dán đè còn phải giữ; saved(row): hàng có từ trước khi sửa, giá của nó không đổi nơi đến; clash(row, k): không
  // dời hàng này vào dòng k. Trả { block: hàng của từng dòng dán, rows: cả lưới, pushed: hàng bị đè xuống dưới }.
  function placeNames(rows, start, parts, { make, keep, saved, clash = () => false }) {
    const was = rows.slice(start, start + parts.length), taken = new Set(), found = parts.map(() => null);
    const names = parts.map((part, k) => keyOf('kho' in part ? part.kho : was[k]?.kho)), dens = parts.some(part => 'den' in part);
    const of = (list, kho) => list.filter(row => keyOf(row.kho) === kho), count = kho => names.filter(name => name === kho).length;
    const take = (row, k) => { if (row && !found[k] && !taken.has(row) && (row === was[k] || !clash(row, k))) { taken.add(row); found[k] = row; } };
    if (dens) {
      const waiting = new Set(was.filter((row, k) => fillsDen(was, parts, k, saved)));   // chờ nơi đến của chính dòng nó: dòng khác không lấy
      const pairs = k => (names[k] ? of(rows, names[k]).filter(row => !taken.has(row) && !waiting.has(row) && keyOf(row.den) === keyOf(parts[k].den)) : []);
      names.forEach((kho, k) => { if (pairs(k).includes(was[k])) take(was[k], k); });   // hàng đứng sẵn ở dòng đó được trước
      names.forEach((kho, k) => take(pairs(k)[0], k));
    } else {
      // Không dán Nơi đến: cả hàng dời theo tên. Nơi có nhiều nơi đến thì dò đúng thứ tự khi đủ số dòng, không thì dòng nào còn tên cũ giữ
      // nguyên; còn lại để trống nơi đến, không đoán.
      for (const kho of new Set(names)) { const same = of(was, kho); if (kho && same.length === count(kho)) { let n = 0; names.forEach((name, k) => { if (name === kho) take(same[n++], k); }); } }
      names.forEach((kho, k) => { if (was[k] && keyOf(was[k].kho) === kho) take(was[k], k); });
      names.forEach((kho, k) => { const same = of(rows, kho); if (kho) take(same.find(row => !taken.has(row) && !keyOf(row.den)) ?? (same.length === 1 && count(kho) === 1 ? same[0] : null), k); });
    }
    const block = found.map((row, k) => {
      if (row) return row;
      const old = was[k], open = old && !saved(old) && !taken.has(old);
      if (open && old.fresh && (!('kho' in parts[k]) || fillsDen(was, parts, k, saved))) { taken.add(old); return Object.assign(old, { den: keyOf(parts[k].den) }); }   // điền nơi đến vào chính hàng đó
      // Sửa một tên ở hàng người tự thêm: nơi đến của dòng đó còn nguyên.
      return Object.assign(make(), { kho: names[k], den: keyOf(dens ? parts[k].den : open && !old.hint && !names.includes(keyOf(old.kho)) ? old.den : '') });
    });
    // own: hàng người tự đưa vào (dán, hay bấm Thêm nơi đi); cột giá dán cho các hàng đó không tràn sang nơi máy điền sẵn, nơi đã lưu hay nơi
    // bị dán đè. Hàng bị đè xuống sau các hàng own liền dưới, kẻo chen giữa danh sách của người đang dán.
    const free = row => !taken.has(row), below = rows.slice(start + parts.length).filter(free), pushed = was.filter(row => free(row) && keep(row));
    const run = below.findIndex(row => !row.own), cut = run < 0 ? below.length : run;
    block.forEach((row, k) => { if ('kho' in parts[k] || !row.hint) row.own = true; });
    for (const row of pushed) row.own = false;
    return { block, pushed, rows: [...rows.slice(0, start).filter(free), ...block, ...below.slice(0, cut), ...pushed, ...below.slice(cut)] };
  }
  // Cột tên dán lên lưới đang có giá: giá nào của nơi nào. Giá đứng cạnh tên thì theo tên. Giá dán riêng một cột (laid giữ giá trước đó) thì:
  // - ở nơi máy điền sẵn, hay hàng chưa có tên: sang tên dán lên dòng đó, một lần;
  // - ở nơi đã lưu: tên hay nơi đến dán lên làm dòng đó đổi nơi mà không kèm giá thì không dán gì (unsure: cột giá còn thiếu); có kèm giá thì nơi
  //   đã lưu lấy lại giá trước đó.
  // get, set, unsaved: đọc, ghi ô giá của đợt đang sửa, ô có giá chưa lưu. showDen: cột Nơi đến đang hiện. Còn lại như placeNames.
  function pasteNames(rows, start, parts, { tiers, showDen, saved, make, keep, laid, key, get, set, unsaved }) {
    const was = rows.slice(start, start + parts.length);
    // Dòng chưa có tên thật mà đã có nơi đến: tên vừa dán đứng cạnh nơi đến của dòng nó.
    if (!('den' in parts[0]) && was.some(row => (!keyOf(row.kho) || row.hint) && keyOf(row.den))) parts = parts.map((part, k) => ({ ...part, den: was[k]?.den ?? '' }));
    const isLaid = (row, tier) => laid.has(key(row, tier)), before = (row, tier) => laid.get(key(row, tier)) ?? '';
    const off = rows.filter(row => saved(row) && movesPlace(rows, start, parts, row));
    const unsure = tiers.findLast(tier => !parts.some(part => part[tier]) && off.some(row => isLaid(row, tier)));
    if (unsure) return { unsure };
    const moved = was.flatMap((row, k) => (saved(row) ? [] : tiers)
      .filter(tier => isLaid(row, tier) || ((!keyOf(row.kho) || fillsDen(was, parts, k, saved)) && String(get(row, tier)).trim()))
      .map(tier => ({ row, k, tier, value: get(row, tier), open: isLaid(row, tier) || !keyOf(row.kho) })));
    for (const row of [...off, ...was.filter(item => !saved(item))]) for (const tier of tiers) {
      if (isLaid(row, tier) || moved.some(item => item.row === row && item.tier === tier)) set(row, tier, before(row, tier));
      laid.delete(key(row, tier));
    }
    // Nơi ở chỗ khác đang có giá chưa lưu mà dòng này cũng mang giá: để thành hai hàng cho người dùng thấy, không đè mất giá nào.
    const clash = (row, k) => moved.some(item => item.k === k && !parts[k][item.tier] && unsaved(row, item.tier));
    const placed = placeNames(rows, start, parts, { make, keep, saved, clash });
    placed.block.forEach((row, k) => {
      const named = 'kho' in parts[k] && (!showDen || 'den' in parts[k] || !saved(row));   // đã rõ nơi: giá đang đứng đó là của nơi đó
      if (named) for (const tier of tiers) laid.delete(key(row, tier));
      for (const { tier, value, open } of moved.filter(item => item.k === k)) {
        if (open && !named) laid.set(key(row, tier), get(row, tier));
        set(row, tier, value);
      }
    });
    return placed;
  }
  // Mở cột Nơi đến: từ đây một nơi là cả nơi đi lẫn nơi đến, nên giá đã dán ở các hàng này (nơi đã lưu) lại thành chưa rõ là của nơi nào.
  function unsettle(rows, { tiers, laid, key, was, changed }) {
    for (const row of rows) for (const tier of tiers) if (changed(row, tier) && !laid.has(key(row, tier))) laid.set(key(row, tier), was(row, tier));
  }
  return { keyOf, lookalike, tableChanges, ttForNobody, addDays, spansOf, isoOf, byDate, labelOf, stateAt, movesPlace, placeNames, pasteNames, unsettle };
})();

if (typeof module !== 'undefined') module.exports = SoKhachV7SoBangGia;
