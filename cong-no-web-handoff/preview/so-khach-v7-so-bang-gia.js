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
  // Bảng giá đổi gì: so bảng đã lưu với bảng sắp gửi (chỉ là dữ liệu bảng, không phải tiền). Đợt mới thì so với đợt liền trước.
  function tableChanges(before, after) {
    const periods = table => new Map((table?.periods ?? []).map(item => [item.valid_from, item.valid_to ?? null]));
    const flat = table => {
      const map = new Map();
      for (const item of table?.periods ?? []) for (const rate of item.rates ?? []) map.set(`${item.valid_from}|${keyOf(rate.location)}|${keyOf(rate.destination)}|${rate.tier}`, String(rate.unit_price_vnd));
      return map;
    };
    const [old, now, oldRates, newRates] = [periods(before), periods(after), flat(before), flat(after)];
    // lines: các cặp [nhãn, giá trị] cho bảng tóm tắt ở bước xem lại; đợt mới đứng đầu.
    const lines = [];
    for (const [from, to] of now) if (!old.has(from)) lines.push(['Áp dụng từ', `${dateText(from)}${to ? ` đến ${dateText(to)}` : ''}`]);
    for (const [from, to] of now) if (old.has(from) && old.get(from) !== to) lines.push([`Đợt từ ${dateText(from)}`, to ? `hết ngày ${dateText(to)}` : 'còn dùng, bỏ ngày kết thúc']);
    for (const [from, to] of old) if (!now.has(from)) lines.push(['Xóa đợt', `từ ${dateText(from)}${to ? ` đến ${dateText(to)}` : ''}`]);
    const starts = [...now.keys()].sort();
    const rows = [];
    let same = 0;
    const byParts = (a, b) => { const [x, y] = [a.split('|'), b.split('|')]; return x.reduce((order, part, i) => order || part.localeCompare(y[i]), 0); };
    for (const key of [...new Set([...oldRates.keys(), ...newRates.keys()])].sort(byParts)) {
      const [from, kho, den, tier] = key.split('|');
      let was = oldRates.get(key) ?? null;
      const is = newRates.get(key) ?? null;
      if (!old.has(from) && now.has(from)) {   // đợt mới: so với đợt liền trước có giá của cùng nơi đi, nơi đến, loại giá
        was = null;
        for (const start of starts.filter(start => start < from).reverse()) if (newRates.has(`${start}|${kho}|${den}|${tier}`)) { was = newRates.get(`${start}|${kho}|${den}|${tier}`); break; }
      }
      if (was === is) { same += 1; continue; }
      rows.push({ kho, den, from, tier, was, is });
    }
    const ships = [new Set((before?.tt_shippers ?? []).map(keyOf)), new Set((after?.tt_shippers ?? []).map(keyOf))];
    const added = [...ships[1]].filter(name => !ships[0].has(name)), removed = [...ships[0]].filter(name => !ships[1].has(name));
    if (added.length) lines.push(['Sang giá TT', added.join(', ')]);
    if (removed.length) lines.push(['Về giá khách', removed.join(', ')]);
    return { lines, rows, same };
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
  return { keyOf, lookalike, tableChanges, addDays, spansOf };
})();

if (typeof module !== 'undefined') module.exports = SoKhachV7SoBangGia;
