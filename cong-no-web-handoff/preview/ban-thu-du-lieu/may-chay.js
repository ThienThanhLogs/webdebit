// Dữ liệu giả cho bản bấm thử tab Máy chạy (MAY-CHAY-01, khối Mọi job của JOB-01 phần 2). Nạp sau ban-thu-shim.js, trước script
// của trang. Lượt đối soát, job, máy đều bịa; không tên khách, không số tiền, không số container.
(() => {
'use strict';
const pad = n => String(n).padStart(2, '0');
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());   // hôm nay theo giờ VN (DATE-01)
const at = (h, m) => `${DAY}T${pad(h)}:${pad(m)}:00+07:00`;
const run = { state: 'done', mode: 'fix', started_at: at(9, 5), finished_at: at(9, 10), books: 12, counts: { KHOP: 12 }, fixed: 0, created: 0,
  unlinked: {}, customers: {}, too_many: false,
  segments: [['tai', 9, 5], ['sach', 9, 5], ['doc', 9, 7], ['so', 9, 9], ['luu', 9, 9]].map(([stage, h, m]) => ({ stage, at: at(h, m) })) };
const jobs = [
  { id: 'reconcile', name: 'So sổ với booking', does: 'So chuyến booking với sổ web, không ghi', every: 'Mỗi giờ, 7–22 giờ', last: at(9, 5), next: at(10, 5), state: 'ok' },
  { id: 'sheet', name: 'Bản chụp Sheet', does: 'Đọc nguồn chuyến', every: '15 phút một lần', last: at(9, 30), next: at(9, 45), state: 'ok' },
];
const row = (id, name, every, state, tone, text, extra = {}) => ({ id, name, every, state, tone, text, last: null, next: null, commit: null, dirty: null, ...extra });
const allJobs = [
  { machine: 'hao', name: 'Máy chủ hao', head: 'Báo lúc 09:38', head_tone: 'ok', tone: 'ok', jobs: [
    row('api', 'API + web', 'luôn chạy', 'ok', 'ok', 'Đang chạy'),
    row('backup-hourly', 'Sao lưu theo giờ', 'mỗi giờ', 'ok', 'ok', 'Ổn', { last: at(9, 0), next: at(10, 0) }),
    row('hermes-web', 'Hermes của web', 'luôn chạy', 'running', 'ok', 'Đang chạy từ 06:12'),
    row('prices', 'Giá Sheet', '15 phút', 'off', 'off', 'thôi dùng Sheet sổ nợ') ] },
  { machine: 'msi', name: 'MSI', head: 'Báo lúc 09:37', head_tone: 'ok', tone: 'bad', jobs: [
    row('gia-wechat', 'Giá WeChat', 'mỗi giờ', 'failed', 'bad', 'Lỗi 2 lượt liền', { last: at(9, 0), next: at(10, 0), commit: 'a1b2c3d', dirty: 0 }),
    row('phi-cont', 'Phí cont Zalo', 'mỗi giờ', 'failed_once', 'warn', 'Lượt cuối lỗi', { last: at(9, 1), next: at(10, 1) }),
    row('zalo-agent', 'Máy Zalo', 'luôn chạy', 'running', 'ok', 'Đang chạy', { last: at(6, 2) }),
    row('gom-tin', 'Bộ gom tin', 'mỗi phút', 'ok', 'ok', 'Ổn', { last: at(9, 37), next: at(9, 38) }) ] },
  { machine: 'anhhao', name: 'PC anhhao', head: 'Báo lúc 09:36', head_tone: 'ok', tone: 'ok', jobs: [
    row('live-sync', 'Live-sync Zalo', 'luôn chạy', 'running', 'ok', 'Đang chạy', { last: at(5, 30), commit: '0f1e2d3', dirty: 5 }),
    row('keo-ban-sao', 'Kéo bản sao', 'mỗi ngày 04:30', 'ok', 'ok', 'Ổn', { last: at(4, 30), next: at(4, 30) }) ] },
  { machine: 'github', name: 'GitHub', head: '', head_tone: 'ok', tone: 'off', jobs: [
    row('workflows', 'Tests, Deploy hao', 'theo PR', 'elsewhere', 'off', 'Canh nơi khác: email GitHub') ] },
];
const body = () => ({ now: at(9, 40), run, jobs, office: { state: 'off', tasks: {}, updated_at: null }, zalo: { state: 'missing' },
  zalo_bot: { state: 'missing' }, debt_sheet_off: null, all_jobs: allJobs });
BanThu.on('GET', '/api/v7/machine', () => ({ ...body(), runs: [] }));
BanThu.on('GET', '/api/v7/machine/now', () => body());
BanThu.on('GET', '/api/v7/customers', () => ({ customers: [] }));
})();
