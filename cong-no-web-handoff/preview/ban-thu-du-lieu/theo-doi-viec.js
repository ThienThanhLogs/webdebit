// Dữ liệu giả cho bản bấm thử màn Theo dõi việc (THEO-DOI-01 mục 9). Nạp sau ban-thu-shim.js, trước script của trang.
// Tên việc, người, PR đều bịa; không tên khách, không số tiền. Bảng giữ trong RAM: thêm, sửa, kéo, xóa chạy như thật cho
// tới khi tải lại trang.
(() => {
'use strict';
const API = '/api/v7/admin/viec';
const NOW = Math.floor(Date.now() / 1000), DAY = 86400;
const pad = n => String(n).padStart(2, '0');
const stamp = daysAgo => {
  const d = new Date((NOW - daysAgo * DAY) * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} 10:00`;
};
// Ảnh minh họa vẽ bằng SVG (data:, hộp cát cho phép): một khung form cũ và một khung xem mới.
const sketch = (title, rows) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="#f4f6f8"/>`
  + `<rect x="40" y="30" width="560" height="340" rx="10" fill="#fff" stroke="#d6dbe1"/>`
  + `<text x="64" y="72" font-family="system-ui,sans-serif" font-size="22" font-weight="600" fill="#1a1a19">${title}</text>`
  + rows.map(([y, h, fill, text], i) => `<rect x="64" y="${y}" width="512" height="${h}" rx="6" fill="${fill}" stroke="#d6dbe1"/>`
    + (text ? `<text x="80" y="${y + h / 2 + 6}" font-family="system-ui,sans-serif" font-size="16" fill="#52514e" data-i="${i}">${text}</text>` : '')).join('')
  + '</svg>');
const BEFORE = sketch('Sửa việc', [[100, 44, '#fff', 'Tên việc'], [160, 44, '#fff', 'Ở cột'], [220, 44, '#fff', 'Số PR'], [280, 64, '#fff', 'Ghi chú']]);
const AFTER = sketch('Mở thẻ như một PR gọn', [[96, 28, '#eaf2fc', 'Một dòng mô tả'], [140, 130, '#f4f6f8', 'Trước          |          Sau'],
  [286, 40, '#1c5cab', ''], [338, 18, '#f4f6f8', '']]);

const log = (daysAgo, text) => [NOW - daysAgo * DAY, 'Máy', text];
const card = (id, title, col, extra = {}) => ({ id, title, note: '', col, lane: '', summary: '', tech: '', tech_auto: false, page: '',
  files: {}, prs: [], created: NOW - Number(id.slice(1)) * 600, updated: NOW, done_at: null, log: [log(1, `Thêm vào ${col}`)], ...extra });

const board = {
  cards: [
    card('v1', 'Theo dõi việc: mở thẻ xem như một PR gọn', 'dang', {
      lane: 'quan-ly', summary: 'Bấm vào việc thấy ngay ảnh trước và sau, nút bấm thử; phần kỹ thuật thu gọn cho ai cần.',
      files: { truoc: BEFORE, sau: AFTER, 'ban-thu': '#ban-thu' },
      prs: [{ n: 9001, state: 'open', title: 'Theo dõi việc: mở thẻ kiểu PR' }], tech_auto: true,
      tech: '## PR #9001\n## Máy chủ\n- ảnh và bản thử lưu cạnh `theo-doi.json`\n- bản thử chạy trong hộp cát\n## Kiểm\n- test xanh',
      log: [log(2, 'Thêm vào Đang làm'), log(1, 'Thêm ảnh trước'), log(1, 'Thêm ảnh sau'), log(0, 'Thêm bản bấm thử')] }),
    card('v2', 'Sổ khách: nhập phiếu thu nhanh hơn', 'dang', { lane: 'so-khach', summary: 'Gõ phiếu xong bấm Enter là lưu, không phải rê chuột.',
      prs: [{ n: 9002, state: 'open', title: 'Sổ khách: Enter để lưu phiếu' }], log: [log(9, 'Chuyển sang Đang làm theo PR')] }),
    card('v3', 'Đội xe: bảng điều xe theo tuần', 'sap', { lane: 'doi-xe' }),
    card('v4', 'Báo cáo tháng: chọn hai tháng để so', 'quyet', { lane: 'quan-ly', note: 'Chờ sếp chọn: so theo khách hay theo tuyến?' }),
    card('v5', 'Giá: nhắc chuyến còn thiếu giá', 'dung', { lane: 'gia', note: 'Tạm dừng, chờ bảng giá mới.' }),
    card('v6', 'Sổ khách: ô số lớn hiện đủ chữ số', 'xong', { lane: 'so-khach', done_at: stamp(0), page: '/so-khach-v7-live.html',
      summary: 'Số dài không còn hiện dạng 1,2E+11.', prs: [{ n: 9003, state: 'merged', title: 'Sổ khách: ô số lớn' }] }),
    card('v7', 'Ổn định: máy tự khởi động lại không đứt', 'xong', { lane: 'an-toan', done_at: stamp(1) }),
  ],
  checked_at: new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false }).format(NOW * 1000).replace(',', ''),
  error: null,
};

let seq = 100;
const find = id => {
  const found = board.cards.find(c => c.id === id);
  if (!found) throw BanThu.fail(404, 'CARD_NOT_FOUND', 'Không thấy việc này, có thể người khác vừa xóa. Tải lại trang.');
  return found;
};
BanThu.on('GET', API, () => board);
BanThu.on('POST', API, body => {
  const cols = { quyet: 'Cần sếp quyết', sap: 'Sắp làm', dang: 'Đang làm', dung: 'Tạm dừng', xong: 'Đã lên web' };
  if (body.op === 'add') {
    const id = `v${seq += 1}`;
    board.cards.push(card(id, body.title, body.col || 'sap', { lane: body.lane || 'quan-ly', summary: body.summary || '', note: body.note || '',
      prs: (body.prs || []).map(n => ({ n, state: 'open', title: '' })), log: [[Math.floor(Date.now() / 1000), 'Bạn', `Thêm vào ${cols[body.col || 'sap']}`]] }));
    return { ...board, id };
  }
  const target = find(body.id);
  if (body.op === 'delete') board.cards = board.cards.filter(c => c !== target);
  else if (body.op === 'move') Object.assign(target, { col: body.col, done_at: body.col === 'xong' ? stamp(0) : null });
  else Object.assign(target, { title: body.title, summary: body.summary, note: body.note, lane: body.lane || target.lane, col: body.col });
  if (body.op !== 'delete') target.log = [...target.log, [Math.floor(Date.now() / 1000), 'Bạn', body.op === 'move' ? `Chuyển sang ${cols[body.col]}` : 'Sửa']];
  return board;
});
BanThu.on('GET', '/api/v7/customers', () => ({ customers: [] }));
})();
