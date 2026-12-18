// Dữ liệu giả cho bản bấm thử trang Chat Zalo (ZALO-CHAT-01, ZALO-GROUP-01): hai group, tin theo trang, trả lời tin, cảm xúc, dấu tin.
// Chỉ đọc: lệnh gắn sổ, ghi dấu tin chưa khai nên trả 503. Tên người, nội dung tin đều bịa; không có ảnh hay âm thanh thật. Nạp sau
// ban-thu-shim.js, trước script của trang.
(() => {
'use strict';
const OWNER = 'a'.repeat(64), KHACH = 'b'.repeat(64), KETOAN = 'c'.repeat(64);
const G1 = '5'.repeat(64), G2 = '6'.repeat(64);
const people = { [OWNER]: 'Chủ sổ', [KHACH]: 'Khách Mẫu', [KETOAN]: 'Kế toán Mẫu' };
const BASE = Date.now() - 6 * 86400000;
const msg = (group, i, sender, text, more = {}) => ({
  message_id: `${group}-${i}`, sender_id: sender, sender_name: people[sender], is_own: sender === OWNER, timestamp_ms: BASE + i * 3_600_000,
  message_type: 1, type_label: 'Văn bản', status: sender === OWNER ? 2 : 4, status_label: sender === OWNER ? 'đã gửi' : 'đã nhận',
  body_kind: 'text', body_text: text, body_state: 'decoded_basic_encryption', attachment: null, media: [], deleted: false,
  sender_avatar: null, quote: null, reactions: [], sticker: null, ...more,
});
const SENDERS = [OWNER, KHACH, KETOAN];
const rows = (group, count) => Array.from({ length: count }, (_, i) => {
  const sender = SENDERS[i % 3];
  if (i === 40) return msg(group, i, KHACH, 'Trả lời tin cũ', { quote: { message_id: `${group}-3`, found: true, sender_id: OWNER, sender_name: people[OWNER], type_label: 'Văn bản', deleted: false, body_text: 'Tin mẫu số 3' },
    reactions: [{ emoji: '/-heart', count: 3 }, { emoji: '/-strong', count: 1 }] });
  if (i === 41) return msg(group, i, KETOAN, null, { message_type: 2, type_label: 'Ảnh', body_kind: 'card', body_text: null });
  if (i === 42) return msg(group, i, KHACH, 'Anh gửi file công nợ tháng 11', { message_type: 19, type_label: 'Tệp', attachment: { state: 'unmatched', title: 'cong-no-mau.pdf', url_count: 1, media_items: [] } });
  return msg(group, i, sender, `Tin mẫu số ${i}: kiểm tra container và hạn trả của tháng này`);
});
const data = { [G1]: rows('g1', 130), [G2]: rows('g2', 12) };
const conversations = [
  { conversation_id: G1, display_name: 'Nhóm Mẫu A - công nợ', name_status: 'name_index', message_count: 130, last_message_at: BASE + 129 * 3_600_000,
    last_own_message_at: BASE + 129 * 3_600_000, participant_count: 3, is_group: true },
  { conversation_id: G2, display_name: 'Nhóm Mẫu B', name_status: 'name_index', message_count: 12, last_message_at: BASE + 11 * 3_600_000,
    last_own_message_at: BASE + 9 * 3_600_000, participant_count: 3, is_group: true },
];
BanThu.on('GET', '/api/v7/zalo/report', () => ({ status: 'BUNDLED', conversation_count: 2, message_count: 142, media_count: 0, built_at: new Date(Date.now() - 600000).toISOString() }));
BanThu.on('GET', '/api/v7/zalo/conversations', () => ({ total: conversations.length, conversations }));
BanThu.on('GET', '/api/v7/zalo/messages', (_body, q) => {
  const id = q.get('conversation'), limit = Number(q.get('limit') ?? 50), page = Number(q.get('page') ?? 0);
  const all = data[id] ?? [];
  const end = Math.max(all.length - page * limit, 0), start = Math.max(end - limit, 0);
  return { conversation_id: id, messages: all.slice(start, end), total: all.length, page, limit, pages: Math.ceil(all.length / limit), has_older: start > 0,
    query: q.get('q') ?? '', token: 'mau:0' };
});
BanThu.on('GET', '/api/v7/zalo/links', () => ({ links: [{ conversation_id: G1, customer_id: 7, customer_name: 'Mẫu Thử A · Sầu riêng' }] }));
BanThu.on('GET', '/api/v7/customers', () => ({ customers: [{ id: 7, name: 'MAU THU A', label: 'Mẫu Thử A · Sầu riêng' }, { id: 8, name: 'MAU THU B', label: 'Mẫu Thử B · Thanh long' }] }));
BanThu.on('GET', '/api/v7/marks', () => ({ marks: [{ id: 1, conversation_id: G1, customer_id: 7, customer_name: 'Mẫu Thử A · Sầu riêng', kind: 'promise', amount_vnd: '50000000',
  on_date: '2026-12-20', note: null, status: 'pending', paid_vnd: '0', message_id: 'g1-100', created_at: new Date(Date.now()).toISOString() }] }));
})();
