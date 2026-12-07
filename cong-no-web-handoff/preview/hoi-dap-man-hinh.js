/* Hình của màn bot dựng (HOI-MAN-01 mục 4, bản thử người dùng chốt trên canvas): ba kiểu vẽ bằng thẻ HTML, không thư viện.
 *   columns — cột đứng theo thời gian (khối "cot" có nhãn là tháng hay ngày): số rút gọn trên đầu cột, đủ số khi rê chuột.
 *   stack   — khối "chong": một thanh chia phần theo thứ tự nhẹ → nặng (tuổi nợ), chú thích có đủ số và phần trăm.
 *   flow    — khối "thac": nợ đầu, các khoản làm nợ tăng (xanh dương), giảm (xanh lục), nợ cuối; thanh nối tiếp nhau.
 * Số học bằng BigInt qua CongNoFormat; chỉ vị trí, độ dài thanh đổi sang Number (số dưới 10^15, không mất chính xác). Chữ gán
 * bằng textContent qua `h.el`. Nạp sau cong-no-format.js, trước hoi-dap-man.js. */
globalThis.HoiDapManHinh = (() => {
  'use strict';
  const F = CongNoFormat;
  const BLANK = '—';
  const MINUS = '−';

  const big = value => (value === null ? null : BigInt(value));

  /** Nhãn ngắn dưới cột: "11/2026" → "T11", "05/11/2026" → "05/11"; năm ghi dòng dưới ở cột đầu và khi đổi năm. */
  function tick(text) {
    const month = /^(\d{2})\/(\d{4})$/.exec(text ?? '');
    if (month) return { top: `T${Number(month[1])}`, year: month[2] };
    const day = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text ?? '');
    if (day) return { top: `${day[1]}/${day[2]}`, year: day[3] };
    return { top: text ?? BLANK, year: null };
  }

  function columns(man, h) {
    const list = h.el('ol', 'hdm-cot-doc');
    const kieu = man.cot[1].kieu;
    const sizes = man.dong.map(([, value]) => big(value));
    // Màn so sánh truyền thang chung (h.scale) để hai biểu đồ cạnh nhau cao thấp đúng tỉ lệ với nhau.
    const top = h.scale ?? sizes.reduce((max, size) => (size !== null && (size < 0n ? -size : size) > max ? (size < 0n ? -size : size) : max), 0n);
    let lastYear = null;
    man.dong.forEach(([label, value], index) => {
      const item = h.el('li', value !== null && value < 0 ? 'am' : '');
      const full = `${h.cellText(man.cot[0].kieu, label)}: ${h.cellText(kieu, value)}`;
      item.title = full;
      const shortText = value === null ? BLANK : kieu === 'tien' ? F.short(sizes[index], 'tr') : value.toLocaleString('vi-VN');
      const track = h.el('span', 'hdm-cd-ray');
      const fill = h.el('span', 'hdm-cd-thanh');
      fill.style.height = `${sizes[index] === null ? 0 : F.barWidth(sizes[index] < 0n ? -sizes[index] : sizes[index], top)}%`;
      track.append(fill);
      const { top: tickTop, year } = tick(label);
      const name = h.el('span', 'hdm-cd-nhan', tickTop);
      if (year && year !== lastYear) name.append(h.el('small', '', year));
      lastYear = year ?? lastYear;
      const parts = [h.el('span', 'hdm-cd-so', shortText), track, name];   // máy đọc màn chỉ đọc dòng ẩn đủ số
      parts.forEach(part => part.setAttribute('aria-hidden', 'true'));
      item.append(h.el('span', 'hdm-an', full), ...parts);
      list.append(item);
    });
    list.setAttribute('aria-label', `${man.cot[0].nhan} và ${man.cot[1].nhan}`);
    return list;
  }

  function line(man, h) {
    const box = h.el('div', 'hdm-duong');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 640 240');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `${man.cot[0].nhan} và ${man.cot[1].nhan}`);
    const values = man.dong.map(([, value]) => value).filter(value => value !== null);
    const low = Math.min(0, ...values);
    const high = Math.max(Number(h.scale ?? 0), 0, ...values);
    const x = i => 20 + i * 600 / Math.max(1, man.dong.length - 1);
    const y = value => 220 - (value - low) * 200 / (high - low || 1);
    const path = document.createElementNS(svg.namespaceURI, 'path');
    let move = true;
    const segments = [];
    const legend = h.el('ol', 'hdm-duong-chu');
    man.dong.forEach(([label, value], i) => {
      const full = `${h.cellText(man.cot[0].kieu, label)}: ${h.cellText(man.cot[1].kieu, value)}`;
      legend.append(h.el('li', '', full));
      if (value === null) { move = true; return; }
      segments.push(`${move ? 'M' : 'L'}${x(i)},${y(value)}`);
      move = false;
      const point = document.createElementNS(svg.namespaceURI, 'circle');
      point.setAttribute('cx', String(x(i)));
      point.setAttribute('cy', String(y(value)));
      point.setAttribute('r', '4');
      const title = document.createElementNS(svg.namespaceURI, 'title');
      title.textContent = full;
      point.append(title);
      svg.append(point);
    });
    path.setAttribute('d', segments.join(' '));
    svg.prepend(path);
    box.append(svg, legend);
    return box;
  }

  /** Bậc màu 1-6 cho phần thứ `index` trong `count` phần: trải đều từ nhạt tới đậm. */
  const step = (index, count) => String(count === 1 ? 1 : 1 + Math.round((index * 5) / (count - 1)));

  function stack(man, h) {
    const box = h.el('div', 'hdm-chong');
    const bar = h.el('div', 'hdm-chong-thanh');
    bar.setAttribute('aria-hidden', 'true');
    const total = man.o.reduce((sum, part) => sum + (part.gia_tri === null ? 0n : BigInt(part.gia_tri)), 0n);
    const legend = h.el('ul', 'hdm-chong-chu');
    man.o.forEach((part, index) => {
      const color = step(index, man.o.length);
      const value = big(part.gia_tri);
      const amount = h.cellText(part.kieu, part.gia_tri);
      if (value !== null && value > 0n) {
        const piece = h.el('span', 'hdm-chong-phan');
        piece.dataset.buoc = color;
        piece.style.flexGrow = String(F.barWidth(value, total));
        piece.title = `${part.nhan}: ${amount}`;
        bar.append(piece);
      }
      const line = h.el('li');
      const swatch = h.el('span', 'hdm-mau');
      swatch.dataset.buoc = color;
      line.append(swatch, h.el('span', 'hdm-chong-nhan', part.nhan), h.el('strong', value === null ? 'trong' : '', amount));
      if (value !== null) line.append(h.el('span', 'hdm-chong-pt', F.percent(value, total)));
      legend.append(line);
    });
    box.append(bar, legend);
    return box;
  }

  /** Mỗi dòng: [từ, tới] trên trục tiền. Đầu và cuối đứng từ 0; tăng nối lên từ mức trước, giảm lùi xuống. */
  function spans(items) {
    let level = 0n;
    return items.map(item => {
      const value = BigInt(item.gia_tri);
      if (item.vai === 'dau' || item.vai === 'cuoi') { level = value; return [0n, value]; }
      const from = level;
      level = item.vai === 'tang' ? level + value : level - value;
      return from < level ? [from, level] : [level, from];
    });
  }

  function flow(man, h) {
    const box = h.el('div', 'hdm-thac');
    const ranges = spans(man.o);
    const ends = ranges.flat();
    const low = ends.reduce((min, x) => (x < min ? x : min), 0n);
    const high = ends.reduce((max, x) => (x > max ? x : max), 0n);
    const width = Number(high - low) || 1;
    const at = x => (Number(x - low) * 100) / width;
    man.o.forEach((item, index) => {
      const row = h.el('div', 'hdm-thac-dong');
      row.dataset.vai = item.vai;
      const [from, to] = ranges[index];
      const track = h.el('span', 'hdm-thac-ray');
      const fill = h.el('span', 'hdm-thac-thanh');
      fill.style.left = `${at(from)}%`;
      fill.style.width = `${Math.max(at(to) - at(from), 0.4)}%`;
      track.append(fill);
      track.setAttribute('aria-hidden', 'true');
      const sign = item.vai === 'tang' ? '+' : item.vai === 'giam' ? MINUS : '';
      row.append(h.el('span', 'hdm-thac-nhan', item.nhan), track, h.el('span', 'hdm-thac-so', `${sign}${h.cellText('tien', item.gia_tri)}`));
      box.append(row);
    });
    const legend = h.el('p', 'hdm-thac-chu');
    for (const [vai, text] of [['tang', 'làm nợ tăng'], ['giam', 'làm nợ giảm'], ['cuoi', 'nợ đầu, nợ cuối']]) {
      const key = h.el('span');
      const swatch = h.el('span', 'hdm-mau');
      swatch.dataset.vai = vai;
      key.append(swatch, document.createTextNode(text));
      legend.append(key);
    }
    box.append(legend);
    return box;
  }

  return { columns, stack, flow, tick, line };
})();
if (typeof module !== 'undefined') module.exports = globalThis.HoiDapManHinh;
