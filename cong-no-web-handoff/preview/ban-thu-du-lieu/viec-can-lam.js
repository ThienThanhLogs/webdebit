// Dữ liệu giả cho bản bấm thử trang Việc cần làm (HANG-CHO-01, đã thôi dùng Sheet sổ nợ). Nạp sau ban-thu-shim.js, trước script
// của trang. Tên sổ, container, giá đều bịa; không số tiền thật. Tám sổ còn việc, đủ ba nhóm lọc; sổ 3 có tuyến 9 chuyến chưa giá,
// sổ 4 có phụ phí chưa tính khách ở hai tháng cũ và một booking ghi khác sổ (AUDIT-UX-1217).
(() => {
'use strict';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());   // hôm nay theo giờ VN (DATE-01)
const year = today.slice(0, 4), month = today.slice(0, 7);
const names = ['Mẫu An Phát', 'Mẫu Đông Á 東亞', 'Mẫu Phú Gia', 'Mẫu Bình Minh', 'Mẫu Kim Ngân', 'Mẫu Hoa Nam', 'Mẫu Cửu Long', 'Mẫu Lộc Phát'];
const customers = names.map((name, i) => ({ id: i + 1, name, status: 'active', commodity: i === 7 ? null : 'Sầu riêng', transport_mode: 'CANG' }));
const dashboard = { as_of: today, todo: { missing_price: [{ customer_id: 1, count: 3 }, { customer_id: 3, count: 13 }, { customer_id: 4, count: 1 }, { customer_id: 5, count: 2 }],
  pending_review: [{ customer_id: 2, count: 1 }, { customer_id: 3, count: 1 }], no_baseline: [{ customer_id: 7 }], credit: [] } };
const book = (id, extra = {}) => ({ customer_id: id, version: 1, removed: 0, trips_new: 0, trips_check: 0, ps: 0, text_diff: 0, ...extra });
const inbox = { state: 'ready', sheet_at: `${today}T07:00:00+07:00`, computed_at: `${today}T07:01:00+07:00`, failed: [], debt_sheet_off: '2026-12-01',
  // BAO-THIEU-PHI-01: chuyến có thể thiếu phí (hai khoản, một khoản, giấy chưa có chuyến).
  missing_fees: { unavailable: false, items: [{ customer_id: 5, container: 'MAUU1000501', date: `${month}-20`, fees: ['Bảo hiểm'] },
    { customer_id: 3, container: 'MAUU1000340', date: `${month}-06`, fees: ['Bảo hiểm', 'Health + KĐ'] },
    { customer_id: null, container: 'MAUU9000009', date: `${month}-01`, fees: ['Bảo hiểm'] }] },
  auto: { today_count: 0, today_trips: 2, today_ps: 0, today_table: 0 },
  books: [book(2, { trips_new: 2 }), book(3, { ps: { ready: 0, review: 1 } }), book(4, { ps: { ready: 1, review: 2 }, trips_check: { count: 1 }, removed: { count: 2 } }), book(6, { ps: { ready: 0, review: 1 } }), book(7, { trips_new: 1 })] };
const fp = n => String(n).repeat(64).slice(0, 64);
const trip = (id, date, origin, destination, extra = {}) => ({ id, container: `MAUU${String(1000000 + id)}`, event_date: date, month: `${date.slice(0, 7)}-01`, status: 'confirmed',
  unit_price_vnd: null, other_fee_vnd: null, editable: true, origin, destination, shipper: 'TT MẪU', ...extra });
const day = n => `${month}-${String(n).padStart(2, '0')}`;
const route = Array.from({ length: 9 }, (_, i) => trip(301 + i, day(1 + i), 'KHO MẪU A', 'CẢNG MẪU 1'));
const bookingPrices = Object.fromEntries(route.map((r, i) => [r.id, i % 3 === 0 ? { text: '37TR+1.5TR', unit_price_vnd: '37000000', other_fee_vnd: '1500000' } : { text: '39TR+1.5TR', unit_price_vnd: '39000000', other_fee_vnd: '1500000' }]));
const short = [1, 2, 3].map(i => trip(320 + i, day(i), 'KHO MẪU B', 'CẢNG MẪU 2'));
const ledgers = {
  2: { trips: [trip(201, day(3), 'KHO MẪU A', 'CẢNG MẪU 1', { status: 'pending_review', unit_price_vnd: '40000000', review_reason: 'Nghi trùng, chưa cộng vào nợ' })],
    sheet_sync: { snapshot_sha256: fp('a'), removed_items: [], items: [
      { sync_state: 'NEW', closable: true, source_row: 11, source_fingerprint: fp('b'), container: 'MAUU2000001', event_date: day(9), candidate_books: [{ id: 2, name: 'Mẫu Đông Á', commodity: 'Sầu riêng' }, { id: 5, name: 'Mẫu Kim Ngân', commodity: 'Dừa' }] },
      { sync_state: 'NEW', closable: true, source_row: 12, source_fingerprint: fp('c'), container: 'MAUU2000002', event_date: `${year}-01-04`, candidate_books: [{ id: 2, name: 'Mẫu Đông Á', commodity: 'Sầu riêng' }, { id: 5, name: 'Mẫu Kim Ngân', commodity: 'Dừa' }] }] } },
  3: { total_outstanding_vnd: '250000000', trips: [...route, ...short, trip(330, day(5), 'KHO MẪU C', 'CẢNG MẪU 1'), trip(340, day(6), 'KHO MẪU A', 'CẢNG MẪU 1', { unit_price_vnd: '40000000', shipper: 'TT MẪU' }),
    trip(341, day(7), 'KHO MẪU A', 'CẢNG MẪU 1', { status: 'pending_review', unit_price_vnd: '40000000' })],
    sheet_sync: { items: [], removed_items: [], booking_prices: bookingPrices },
    ps_fees: { snapshot_sha256: fp('d'), ready: [], review: [{ status: 'NEED_HEALTH', message: 'PS đánh dấu Health cert — nhập giá tay', container: 'MAUU1000340', date: day(6), target_kind: 'trip', target_id: 340, month, source_fingerprint: fp('1'), keepable: true }] } },
  4: { trips: [trip(401, day(8), 'KHO MẪU A', 'CẢNG MẪU 1')],
    // BOOKING-GACH-01: booking gạch ngang dòng của chuyến 406 (có tiền) và 407 (chưa có giá).
    sheet_sync: { snapshot_sha256: fp('a'), removed_items: [], cancelled_items: [{ trip_id: 406, container: 'MAUU1000406', event_date: day(12), month: `${month}-01`,
      origin: 'KHO MẪU A', destination: 'CẢNG MẪU 1', status: 'confirmed', amount_vnd: '21000000', source_fingerprint: fp('6'), has_money: true, machine_deletes: false },
      { trip_id: 407, container: 'MAUU1000407', event_date: day(13), month: `${month}-01`, origin: 'KHO MẪU A', destination: 'CẢNG MẪU 1', status: 'confirmed',
        amount_vnd: null, source_fingerprint: fp('7'), has_money: false, machine_deletes: true }], items: [{ sync_state: 'CONFLICT', sync_reason: 'DIFFERENT_FIELDS', source_fingerprint: fp('e'), container: 'MAUU1000402', event_date: day(11),
      changed_fields: ['booking'], booking: 'BKMAU0002', existing_values: { booking: 'BKMAU0001' }, existing_kind: 'trip', existing_id: 402, existing_debt_month: `${month}-01` },
      { sync_state: 'CONFLICT', sync_reason: 'DIFFERENT_FIELDS', source_fingerprint: fp('8'), container: 'MAUU1000401', event_date: day(8), changed_fields: ['booking'], machine_fields: ['booking'],
        booking: 'BKMAU0004', existing_values: { booking: 'BKMAU0003' }, existing_kind: 'trip', existing_id: 401, existing_debt_month: `${month}-01` }] },
    ps_fees: { snapshot_sha256: fp('d'), ready: [{ status: 'READY', container: 'MAUU1000405', date: day(2), target_kind: 'trip', target_id: 405, month, ps_total: '800000', web_total: '800000', before: [{ amount_vnd: '800000' }], after: [{ amount_vnd: '800000' }], source_fingerprint: fp('2') }],
      review: [
        { status: 'WEB_NO_FEE', message: '', container: 'MAUU1000403', date: `${year}-10-28`, target_kind: 'trip', target_id: 403, month: `${year}-10`, ps_total: '1100000', web_total: '0', source_fingerprint: fp('3'), keepable: true },
        { status: 'WEB_NO_FEE', message: '', container: 'MAUU1000404', date: `${year}-11-02`, target_kind: 'trip', target_id: 404, month: `${year}-11`, ps_total: '1300000', web_total: '0', source_fingerprint: fp('4'), keepable: true }] } },
  7: { sheet_road: { snapshot_sha256: fp('a'), items: [{ sync_state: 'NEW', sync_reason: '', container: 'MAUU7000001', event_date: day(10), message: 'Chuyến bộ theo CONT_BO, chưa có trên sổ' }] } },
};
BanThu.on('GET', '/api/v7/customers', () => ({ customers }));
BanThu.on('GET', '/api/v7/dashboard', () => dashboard);
BanThu.on('GET', '/api/v7/dashboard/debt', () => ({ customers: customers.filter(c => !c.commodity).map(c => ({ customer_id: c.id, name: c.name, commodity: null })) }));
BanThu.on('GET', '/api/v7/inbox', () => inbox);
BanThu.on('GET', '/api/v7/ledger', (_body, params) => {
  const id = Number(params.get('customer'));
  return { customer_id: id, version: 1, total_outstanding_vnd: '100000000', trips: [], legacy_rows: [], sheet_sync: { items: [], removed_items: [] }, ...ledgers[id] };
});
// Chuyến booking đã bỏ của sổ 4: Xóa hay Giữ thì hết việc.
const settle = body => {
  const sync = ledgers[body.customer_id].sheet_sync, done = body.trip_id ?? body.target_id;
  sync.cancelled_items = sync.cancelled_items.filter(row => row.trip_id !== done);
  inbox.books.find(row => row.customer_id === body.customer_id).removed = sync.cancelled_items.length ? { count: sync.cancelled_items.length } : 0;
  return { version: 2 };
};
BanThu.on('POST', '/api/v7/sheet/tasks/keep', settle);
BanThu.on('POST', '/api/v7/trips/delete', settle);
BanThu.on('GET', '/api/v7/price-table/status', () => ({ trips: [] }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox, dashboard, debt: { customers: [] } }));
BanThu.on('GET', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('GET', '/api/v7/hoi', () => ({ bat: false }));
})();
