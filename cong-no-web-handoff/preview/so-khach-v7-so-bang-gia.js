/* Sổ khách V7 bản live — phần so sánh thuần của khung Bảng giá (so-khach-v7-price-ui.js): tên nơi đi, tên shipper, hai bảng giá.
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
  return { keyOf, lookalike, tableChanges, ttForNobody, addDays, spansOf };
})();

if (typeof module !== 'undefined') module.exports = SoKhachV7SoBangGia;
