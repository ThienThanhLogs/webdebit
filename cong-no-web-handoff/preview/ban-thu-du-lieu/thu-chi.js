// Dữ liệu giả cho bản bấm thử trang Thu chi (ZALO-THU-CHI-01). Nạp sau ban-thu-shim.js, trước script của trang.
// Nhóm chat, người gửi, sổ, biển số, số tiền đều bịa. Máy Zalo báo về lần cuối từ hôm qua, đủ để xem dòng cảnh báo.
(() => {
'use strict';
const vnDay = ms => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
const shift = days => vnDay(Date.now() - days * 86400000);
const today = shift(0);
const iso = (day, hhmm) => `${day}T${hhmm}:00+07:00`;
const group = '1'.repeat(64);
const khoan = (id, days, hhmm, direction, amount, status, target, text, extra = {}) => ({ source: 'chat', message_id: id, conversation_id: group, conversation_name: 'Nhóm thu chi thử',
  sent_at: Date.parse(iso(shift(days), hhmm)), day: shift(days), sender_name: 'Lan', direction, amount_vnd: amount, text, media: [], target, ambiguous: false, status, shared: false,
  unchecked: false, ledger_ref: null, ledger_vnd: null, ...extra });
const so = (id, label) => ({ kind: 'so', id, label });
const items = [
  khoan('m1', 1, '16:20', 'thu', 20000000, 'WAITING', so(1, 'Mẫu An Phát'), 'thu 20tr Mẫu An Phát', { review: { decision: 'confirm', last_action: 'confirm', last_by: 'Lan', last_at: iso(shift(1), '17:05'), reviews: 1 } }),
  khoan('m2', 1, '09:05', 'chi', 1500000, 'WAITING', { kind: 'xe', id: 10, label: '51C-000.01' }, 'chi 1tr5 sửa xe 51C-000.01'),
  khoan('m3', 5, '10:40', 'thu', 35000000, 'MISSING', so(2, 'Mẫu Phú Gia'), 'thu 35tr Mẫu Phú Gia'),
  khoan('m4', 5, '08:15', 'thu', 12000000, 'RECORDED', so(3, 'Mẫu Bình Minh'), 'thu 12tr Mẫu Bình Minh', { ledger_ref: { kind: 'receipt', customer_id: 3, pid: 'PH-031', date: shift(5) } }),
];
BanThu.on('GET', '/api/v7/cash-chat', () => ({ unavailable: false, sources_failed: [], from: shift(6), to: today, today, items, totals: {}, counts: {}, bundle_at: iso(today, '00:10'),
  last_message_at: items[0].sent_at, zalo: { state: 'silent', at: iso(shift(1), '18:00'), silent_minutes: 400, identity: 'attached', quiet_minutes: 0 } }));
BanThu.on('GET', '/api/v7/customers', () => ({ customers: [] }));
})();
