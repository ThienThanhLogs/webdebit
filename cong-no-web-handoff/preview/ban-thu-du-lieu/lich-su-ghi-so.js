// Dữ liệu giả cho bản bấm thử trang Lịch sử ghi sổ (LICH-SU-GHI-SO-01). Nạp sau ban-thu-shim.js, trước script của trang.
// Tên sổ, người làm, container, số tiền đều bịa. Cũng đủ để chụp ảnh "Trước" là tab Đã làm của Việc cần làm (bản origin/main):
// các đường Việc cần làm trả bản rỗng, đã thôi dùng Sheet sổ nợ.
(() => {
'use strict';
const vnDay = ms => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
const today = vnDay(Date.now());
const before = vnDay(Date.now() - 2 * 86400000);
// Giờ VN trong một ngày yyyy-mm-dd → ISO.
const at = (day, hhmm) => new Date(`${day}T${hhmm}:00+07:00`).toISOString();
const trip = (id, container, day, note = 'Chuyến đồng bộ') => ({ trip_id: id, container, event_date: day, unitPriceVnd: null, status: 'confirmed', note });
const may = (id, customerId, customer, hhmm, trips) => ({ id, customer_id: customerId, customer, kind: 'paste', actor: 'may-theo-sheet', actor_name: 'Máy (theo Sheet)',
  at: at(today, hhmm), before: {}, after: { trips } });
const wiped = [250, 400, 150, 300, 650, 200, 350].map((nghin, n) => [71 + n, `MAUU10000${71 + n}`, `${nghin}000`]);   // id, cont, số tiền
const events = [
  { id: 60, customer_id: 4, customer: 'Mẫu Bình Minh', kind: 'receipt', actor: 'thu@example.test', actor_name: 'Chị Thu', at: at(today, '11:02'), before: {},
    after: { pid: 'PH-031', date: today, method: 'CK', amount_vnd: '12000000', allocations: [] } },
  may(59, 1, 'Mẫu An Phát', '10:41', [trip(91, 'MAUU1000011', today)]),
  { id: 58, customer_id: 3, customer: 'Mẫu Phú Gia', kind: 'price_edit', actor: 'lan@example.test', actor_name: 'Lan', at: at(today, '10:15'),
    before: { price: { trip_id: 88, unit_price_vnd: null, other_fee_vnd: null } }, after: { price: { trip_id: 88, unit_price_vnd: '41500000', other_fee_vnd: null } } },
  may(57, 2, 'Mẫu Đông Á 東亞', '09:30', [trip(86, 'MAUU1000086', today), trip(87, 'MAUU1000087', today), trip(85, 'MAUU1000085', today)]),
  may(56, 5, 'Mẫu Kim Long', '08:48', [trip(84, 'MAUU1000084', today)]),
  { id: 55, customer_id: 4, customer: 'Mẫu Bình Minh', kind: 'receipt', actor: 'thu@example.test', actor_name: 'Chị Thu', at: at(today, '08:32'), before: {},
    after: { pid: 'PH-030', date: today, method: 'TM', amount_vnd: '5500000', allocations: [] } },
  may(54, 6, 'Mẫu Lộc Phát', '08:05', [trip(83, 'MAUU1000083', today)]),
  may(53, 1, 'Mẫu An Phát', '07:40', [trip(82, 'MAUU1000082', today)]),
  may(51, 2, 'Mẫu Đông Á 東亞', '07:10', [trip(80, 'MAUU1000080', today)]),
  may(50, 6, 'Mẫu Lộc Phát', '06:55', [trip(79, 'MAUU1000079', today)]),
  { id: 49, customer_id: 3, customer: 'Mẫu Phú Gia', kind: 'sheet_conflict_resolved', actor: 'lan@example.test', actor_name: 'Lan', at: at(today, '06:40'),
    before: { field: 'container', value: 'MAUU1000088' }, after: { field: 'container', target_value: 'MAUU1000088', decision: 'keep_web' } },
  // Một lần xóa phụ phí nhiều chuyến là một dòng, mở ra thấy từng khoản (XOA-PHI-MOT-LENH-01).
  { id: 48, customer_id: 1, customer: 'Mẫu An Phát', kind: 'void_trip_fee', actor: 'lan@example.test', actor_name: 'Lan', at: at(today, '06:30'),
    before: { batch_count: 7, targets: wiped.map(([id, , amount]) => ({ trip_id: id, fee_lines: [{ id: id + 500, fee_type_id: 7, amount_vnd: amount, note: null }] })) },
    after: { batch_count: 7, targets: wiped.map(([id]) => ({ trip_id: id, fee_lines: [] })) } },
  { id: 52, customer_id: 3, customer: 'Mẫu Phú Gia', kind: 'price_edit', actor: 'may-theo-bang-gia', actor_name: 'Máy (theo bảng giá)', at: at(today, '07:20'),
    before: { price: { trip_id: 81, unit_price_vnd: null, other_fee_vnd: null } }, after: { price: { trip_id: 81, unit_price_vnd: '38000000', other_fee_vnd: null } } },
];
const trips = [[91, 'MAUU1000011'], [88, 'MAUU1000088'], [86, 'MAUU1000086'], [87, 'MAUU1000087'], [85, 'MAUU1000085'], [84, 'MAUU1000084'],
  [83, 'MAUU1000083'], [82, 'MAUU1000082'], [81, 'MAUU1000081'], ...wiped].map(([id, container]) => ({ id, container }));
const days = {
  [today]: { day: today, today, prev_day: before, next_day: null, total: events.length, events, trips, receipts: [], legacy_rows: [], fee_types: [{ id: 7, name: 'Khác' }] },
  [before]: { day: before, today, prev_day: null, next_day: today, total: 1, trips: [], receipts: [], legacy_rows: [], fee_types: [],
    events: [{ id: 40, customer_id: 2, customer: 'Mẫu Đông Á 東亞', kind: 'void', actor: 'lan@example.test', actor_name: 'Lan', at: at(before, '15:10'),
      before: { pid: 'PH-022', amount_vnd: '3000000' }, after: { pid: 'PH-022', void_reason: 'ghi trùng' } }] },
};
const empty = day => ({ day, today, prev_day: before < day ? before : null, next_day: today, total: 0, events: [], trips: [], receipts: [], legacy_rows: [], fee_types: [] });
BanThu.on('GET', '/api/v7/activity', (_, query) => days[query.get('day') ?? today] ?? empty(query.get('day')));
BanThu.on('GET', '/api/v7/customers', () => ({ customers: [] }));

// Chỉ cho ảnh "Trước" (Việc cần làm bản cũ, tab Đã làm): không sổ nào còn việc, đã thôi dùng Sheet sổ nợ.
const dashboard = { as_of: today, todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] },
  today: { trips: 7, receipts: 2, voids: 0, received_vnd: '17500000', by_actor: [{ actor: 'Chị Thu', trips: 0, receipts: 2, voids: 0, received_vnd: '17500000' }, { actor: 'Lan', trips: 0, receipts: 0, voids: 0, received_vnd: '0' }] } };
const inbox = { state: 'ready', sheet_at: at(today, '07:00'), computed_at: at(today, '07:01'), failed: [], reconcile: null, debt_sheet_off: '2026-12-01',
  auto: { today_count: 0, today_trips: 7, today_ps: 0, today_table: 1 }, books: [] };
BanThu.on('GET', '/api/v7/inbox', () => inbox);
BanThu.on('GET', '/api/v7/dashboard', () => dashboard);
BanThu.on('GET', '/api/v7/dashboard/debt', () => ({ customers: [] }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox, dashboard, debt: { customers: [] } }));
})();
