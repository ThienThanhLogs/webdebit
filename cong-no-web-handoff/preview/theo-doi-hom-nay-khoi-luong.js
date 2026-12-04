(() => {
'use strict';
// THEO-DOI-02 (bản "khủng", 4/12/2026): khối "Khối lượng" của tab Hôm nay: mỗi việc lên web trong ngày là một ô, diện tích theo
// số dòng code máy đo, màu theo mức. Xếp ô kiểu treemap "squarified" (Bruls, Huizing, van Wijk 2000): ô gần vuông, dễ so.
const { el, nf } = window.TDN;
const W = 300, H = 200;   // khung tính toán theo tỉ lệ khối trên trang; ô đặt bằng phần trăm nên co giãn theo bề rộng thật

// Đặt một hàng ô dọc cạnh ngắn của phần còn trống; trả phần còn trống sau hàng đó
function place(row, box, out) {
  const total = row.reduce((a, r) => a + r.v, 0);
  if (box.w >= box.h) {
    const width = total / box.h;
    let y = box.y;
    for (const r of row) { out.push({ ...r, x: box.x, y, w: width, h: r.v / width }); y += r.v / width; }
    return { x: box.x + width, y: box.y, w: box.w - width, h: box.h };
  }
  const height = total / box.w;
  let x = box.x;
  for (const r of row) { out.push({ ...r, x, y: box.y, w: r.v / height, h: height }); x += r.v / height; }
  return { x: box.x, y: box.y + height, w: box.w, h: box.h - height };
}

// Tỉ lệ dài/rộng xấu nhất của một hàng ô khi đặt dọc cạnh dài `side`
function worst(row, side) {
  const total = row.reduce((a, r) => a + r.v, 0), max = Math.max(...row.map(r => r.v)), min = Math.min(...row.map(r => r.v));
  return Math.max((side * side * max) / (total * total), (total * total) / (side * side * min));
}

function squarify(values) {
  const out = [];
  let box = { x: 0, y: 0, w: W, h: H }, row = [];
  for (const value of values) {
    const side = Math.min(box.w, box.h);
    if (row.length && worst([...row, value], side) > worst(row, side)) { box = place(row, box, out); row = []; }
    row.push(value);
  }
  if (row.length) place(row, box, out);
  return out;
}

function treemap(box, items) {
  const sized = items.filter(i => i.code > 0).sort((a, b) => b.code - a.code);
  const pending = items.filter(i => !i.lv).length;
  if (!sized.length) {
    box.replaceChildren(el('p', 'tdn-empty', items.length ? 'Đang đo số dòng code của các việc trong ngày.' : 'Chưa có việc lên web.'));
    return;
  }
  const total = sized.reduce((a, i) => a + i.code, 0);
  const map = el('div', 'tdn-tm-map');
  for (const r of squarify(sized.map((item, k) => ({ k, v: (item.code / total) * W * H })))) {
    const item = sized[r.k], tile = el(item.card ? 'button' : 'div', `tdn-tm-tile lv${item.lv}`);
    if (item.card) { tile.type = 'button'; tile.dataset.id = item.card.id; }
    tile.style.cssText = `left:${(r.x / W) * 100}%;top:${(r.y / H) * 100}%;width:${(r.w / W) * 100}%;height:${(r.h / H) * 100}%`;
    tile.title = `${item.title}: ${nf(item.code)} dòng code`;
    // Ô nhỏ chỉ ghi số dòng, ô rất nhỏ để trống (tên và số vẫn có khi rê chuột)
    if (r.w >= 90 && r.h >= 44) tile.append(el('span', 'tdn-tm-t', item.title));
    if (r.w >= 34 && r.h >= 22) tile.append(el('span', 'tdn-tm-n', nf(item.code)));
    map.append(tile);
  }
  const note = el('p', 'tdn-tm-note', `Ô to là việc nhiều dòng code, màu theo mức · tổng ${nf(total)} dòng`);
  if (pending) note.append(` · ${nf(pending)} việc đang đo`);
  box.replaceChildren(map, note);
}

Object.assign(window.TDN, { treemap });
})();
