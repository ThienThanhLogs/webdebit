(() => {
'use strict';
// THEO-DOI-02: phần dùng chung của tab Hôm nay (theo-doi-hom-nay*.js): dựng phần tử, biểu tượng GitHub, giờ Việt Nam,
// khoảng thời gian bằng lời và đồng hồ. Các khối của tab gắn hàm vẽ của mình vào window.TDN; theo-doi-hom-nay.js gọi.
const LEVELS = [['Nhỏ', 'var(--lv1)'], ['Vừa', 'var(--lv2)'], ['Lớn', 'var(--lv3)'], ['Rất lớn', 'var(--lv4)']];
// Loại việc do Claude chọn cùng câu vì sao (web/v7_khu_viec.py TYPES); PR cũ hơn 14 ngày không có
const TYPES = { moi: 'Mới', sua: 'Sửa lỗi', 'cai-thien': 'Cải thiện', 'bao-tri': 'Bảo trì' };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name, cls) => { const box = el('span'); box.innerHTML = window.Octicon(name, cls); return box.firstChild; };
const nf = n => n.toLocaleString('vi-VN');
const vnDay = ms => CongNoFormat.vnDay(ms);
const vnTime = ms => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);
const stampMs = stamp => Date.parse(`${stamp.replace(' ', 'T')}:00+07:00`);   // "YYYY-MM-DD HH:MM" giờ VN → ms
const dm = day => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const addDay = (day, n) => vnDay(stampMs(`${day} 12:00`) + n * 864e5);
const weekday = day => new Date(stampMs(`${day} 12:00`)).getUTCDay();          // 0 = Chủ nhật

// "4 giờ", "1 giờ 20 phút", "2 ngày 3 giờ"
function span(ms) {
  const m = Math.max(1, Math.round(ms / 6e4)), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (m < 60) return `${m} phút`;
  if (h < 24) return h < 3 && m % 60 ? `${h} giờ ${m % 60} phút` : `${h} giờ`;
  return h % 24 ? `${d} ngày ${h % 24} giờ` : `${d} ngày`;
}

// Số giờ làm gọn cho cột số: "19 giờ 40", "2 giờ", "45 phút"
function hm(ms) {
  const m = Math.max(1, Math.round(ms / 6e4)), h = Math.floor(m / 60);
  return h ? (m % 60 ? `${nf(h)} giờ ${m % 60}` : `${nf(h)} giờ`) : `${m} phút`;
}

// Đồng hồ việc đang làm: "03:12:45", quá một ngày thì "9 ngày 03:12:45"
function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), pad = n => String(n).padStart(2, '0');
  const hms = `${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return d ? `${d} ngày ${hms}` : hms;
}

// Mọi đồng hồ trên tab (phần tử có data-since = mốc bắt đầu, ms) nhảy từng giây; trang ẩn thì trình duyệt tự giãn nhịp.
setInterval(() => {
  const now = Date.now();
  for (const node of document.querySelectorAll('[data-since]')) node.textContent = clock(now - Number(node.dataset.since));
}, 1000);

// Tên khu ở tab Hôm nay: chữ xám, không nhãn màu (bản "Tối, một màu nhấn": màu chỉ dành cho số đo)
const laneName = id => TheoDoiBang.LANE[id]?.name || 'Chưa xếp khu';
function laneTag(id) {
  const lane = TheoDoiBang.LANE[id];
  return lane ? el('span', 'tdn-lane', lane.name) : null;
}

// Lúc việc đang làm bắt đầu: lần đầu vào Đang làm (máy chủ ghi `started`), thẻ cũ thì lúc vào cột hiện tại
const startOf = card => (card.started || TheoDoiBang.since(card)) * 1000;

window.TDN = { LEVELS, TYPES, el, icon, nf, vnDay, vnTime, stampMs, dm, addDay, weekday, span, hm, clock, laneName, laneTag, startOf };
})();
