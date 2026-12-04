// Dữ liệu giả cho bản bấm thử màn Theo dõi việc (THEO-DOI-01 mục 9). Nạp sau ban-thu-shim.js, trước script của trang.
// Tên việc, người, PR đều bịa; không tên khách, không số tiền. Bảng giữ trong RAM: thêm, sửa, kéo, xóa chạy như thật cho
// tới khi tải lại trang.
(() => {
'use strict';
const API = '/api/v7/admin/viec';
const NOW = Math.floor(Date.now() / 1000), DAY = 86400;
const pad = n => String(n).padStart(2, '0');
const dayOf = daysAgo => {
  const d = new Date((NOW - daysAgo * DAY) * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const stamp = (daysAgo, hhmm = '10:00') => `${dayOf(daysAgo)} ${hhmm}`;
const secAt = (daysAgo, hhmm) => Math.floor(Date.parse(`${dayOf(daysAgo)}T${hhmm}:00`) / 1000);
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
      lane: 'quan-tri', summary: 'Bấm vào việc thấy ngay ảnh trước và sau, nút bấm thử; phần kỹ thuật thu gọn cho ai cần.',
      files: { truoc: BEFORE, sau: AFTER, 'ban-thu': '#ban-thu' },
      prs: [{ n: 9001, state: 'open', title: 'Theo dõi việc: mở thẻ kiểu PR' }], tech_auto: true,
      tech: '## PR #9001\n## Máy chủ\n- ảnh và bản thử lưu cạnh `theo-doi.json`\n- bản thử chạy trong hộp cát\n## Kiểm\n- test xanh',
      log: [log(2.27, 'Thêm vào Đang làm'), log(1, 'Thêm ảnh trước'), log(1, 'Thêm ảnh sau'), log(0, 'Thêm bản bấm thử')] }),
    card('v2', 'Sổ khách: nhập phiếu thu nhanh hơn', 'dang', { lane: 'so-khach', summary: 'Gõ phiếu xong bấm Enter là lưu, không phải rê chuột.',
      prs: [{ n: 9002, state: 'open', title: 'Sổ khách: Enter để lưu phiếu' }], log: [log(9.31, 'Chuyển sang Đang làm theo PR')] }),
    card('v3', 'Đội xe: bảng điều xe theo tuần', 'sap', { lane: 'doi-xe' }),
    card('v4', 'Báo cáo tháng: chọn hai tháng để so', 'quyet', { lane: 'bao-cao', note: 'Chờ sếp chọn: so theo khách hay theo tuyến?' }),
    card('v5', 'Giá: nhắc chuyến còn thiếu giá', 'dung', { lane: 'so-khach', note: 'Tạm dừng, chờ bảng giá mới.' }),
    card('v6', 'Sổ khách: ô số lớn hiện đủ chữ số', 'xong', { lane: 'so-khach', done_at: stamp(0), page: '/so-khach-v7-live.html',
      summary: 'Số dài không còn hiện dạng 1,2E+11.', prs: [{ n: 9003, state: 'merged', title: 'Sổ khách: ô số lớn' }] }),
    card('v7', 'Ổn định: máy tự khởi động lại không đứt', 'xong', { lane: 'he-thong', done_at: stamp(1) }),
    // THEO-DOI-02: việc lên web hôm nay, có PR đã đo trong Nhật ký giả bên dưới
    card('v8', 'Sổ khách: lưu phiếu thu bằng phím Enter', 'xong', { lane: 'so-khach', done_at: stamp(0, '09:12'), started: secAt(0, '04:10'),
      prs: [{ n: 9011, state: 'merged', title: 'Sổ khách: Enter để lưu phiếu' }] }),
    card('v9', 'Cột phụ phí riêng cho từng sổ', 'xong', { lane: 'so-khach', done_at: stamp(0, '10:40'), started: secAt(2, '08:30'),
      prs: [{ n: 9012, state: 'merged', title: 'Cột phụ phí riêng: dữ liệu' }, { n: 9013, state: 'merged', title: 'Cột phụ phí riêng: màn' }] }),
    card('v10', 'Trang Lịch sử ghi sổ cho mọi người', 'xong', { lane: 'bao-cao', done_at: stamp(0, '13:05'),
      prs: [{ n: 9014, state: 'merged', title: 'Trang Lịch sử ghi sổ' }] }),
    card('v11', 'Đồng bộ: booking xóa dòng thì máy xóa chuyến', 'xong', { lane: 'he-thong', done_at: stamp(0, '17:55'), started: secAt(0, '15:10'),
      prs: [{ n: 9015, state: 'merged', title: 'Đồng bộ: xóa chuyến' }] }),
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
    board.cards.push(card(id, body.title, body.col || 'sap', { lane: body.lane || 'quan-tri', summary: body.summary || '', note: body.note || '',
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

// Nhật ký giả (tab Lịch sử, số đo cho tab Hôm nay): mỗi thay đổi [#số, tên, khu, thêm, bỏ, file, HH:MM, số đo]
// ca/cr: dòng code thêm/bỏ (thanh +/− kiểu GitHub), tổng là c; y: loại việc (THEO-DOI-02 điểm 8)
const measured = (c, cf, db, w, o, ca = c, cr = 0, y = null) => ({ lv: Math.min(4, 1 + [50, 300, 1000].filter(t => c >= t).length + (db ? 1 : 0)),
  c, ca, cr, cf, db, w, o, y });
const days = {};
const today = [
  ['#9011', 'Sổ khách: Enter để lưu phiếu', 'so-khach', 150, 36, 5, '09:12', measured(186, 5, false, 'Chỉ đổi cách lưu trên màn, không đụng cách tính tiền.', stamp(0, '05:02'), 150, 36, 'cai-thien')],
  ['#9012', 'Cột phụ phí riêng: dữ liệu', 'so-khach', 820, 140, 18, '08:55', measured(960, 18, true, 'Thêm cột mới vào dữ liệu sổ và đường ghi tiền, phải diễn tập trước khi lên.', stamp(1, '09:00'), 820, 140, 'moi')],
  ['#9013', 'Cột phụ phí riêng: màn', 'so-khach', 400, 60, 13, '10:40', measured(460, 13, false, 'Nhiều màn đổi theo cột mới.', stamp(0, '08:00'), 400, 60, 'moi')],
  ['#9014', 'Trang Lịch sử ghi sổ', 'bao-cao', 500, 72, 22, '13:05', measured(572, 22, false, 'Trang mới có nhiều bộ lọc, chỉ xem nên ít rủi ro cho số liệu.', stamp(0, '11:20'), 500, 72, 'moi')],
  ['#9015', 'Đồng bộ: xóa chuyến', 'he-thong', 70, 18, 4, '17:55', measured(88, 4, false, 'Đổi một luật đồng bộ chuyến, có kiểm tự động kèm theo.', stamp(0, '15:10'), 70, 18, 'sua')],
  ['#9003', 'Sổ khách: ô số lớn', 'so-khach', 12, 4, 2, '10:00', measured(16, 2, false, 'Sửa chỗ hiển thị nhỏ.', stamp(0, '09:30'), 12, 4, 'sua')],
];
days[dayOf(0)] = { headline: 'Cột phụ phí riêng', items: [['so-khach', 'Mỗi sổ có cột phụ phí riêng.'], ['so-khach', 'Lưu phiếu thu bằng Enter.']], changes: today };
const NAMES = [['Sổ khách: phiếu thu gọn', 'so-khach'], ['Tổng quan: thẻ nợ quá hạn', 'bao-cao'], ['Đồng bộ: đối soát Sheet', 'he-thong'],
  ['Người dùng: lần vào gần nhất', 'quan-tri'], ['Sao lưu nhanh hơn', 'he-thong'], ['Đội xe: điều xe', 'doi-xe']];
const TYPES = ['moi', 'sua', 'cai-thien', 'bao-tri'];
let n = 8800;
for (let back = 1; back <= 34; back += 1) {
  const count = back % 11 === 0 ? 0 : 1 + ((back * 7) % 4);   // ngày 11, 22, 33 trống: chuỗi 11 ngày tới hôm nay, cũng là kỷ lục
  if (!count) continue;
  const changes = [];
  for (let i = 0; i < count; i += 1) {
    const [title, lane] = NAMES[(back + i) % 6], code = 10 + ((n * 37) % 700);
    n += 1;
    changes.push([`#${n}`, title, lane, code, 5, 1 + (n % 9), `${pad(8 + ((n * 5) % 15))}:${pad((n * 7) % 60)}`, measured(code, 1 + (n % 9), false, '', '', code - 5, 5, TYPES[n % 4])]);
  }
  days[dayOf(back)] = { headline: 'Việc nổi bật trong ngày', items: changes.slice(0, 2).map(c => [c[2], `Câu lời thường về ${c[1].split(':')[0]}.`]), changes };
}
const keys = Object.keys(days).sort();
BanThu.on('GET', '/api/v7/nhat-ky', () => ({ available: true, repo: 'x/y', checked_at: board.checked_at, error: null, from: keys[0],
  to: keys[keys.length - 1], highlights: [], next: [], days, levels: [50, 300, 1000] }));
})();
