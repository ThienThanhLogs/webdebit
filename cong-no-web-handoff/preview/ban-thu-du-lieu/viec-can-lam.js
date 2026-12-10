// Dữ liệu giả cho bản bấm thử trang Việc cần làm (HANG-CHO-01, đã thôi dùng Sheet sổ nợ). Nạp sau ban-thu-shim.js, trước script
// của trang. Tên sổ, container đều bịa; không số tiền thật. Ba sổ còn việc: chuyến chưa giá, chờ kiểm, chuyến mới từ booking.
(() => {
'use strict';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());   // hôm nay theo giờ VN (DATE-01)
const customers = [{ id: 1, name: 'Mẫu An Phát', status: 'active' }, { id: 2, name: 'Mẫu Đông Á 東亞', status: 'active' },
  { id: 3, name: 'Mẫu Phú Gia', status: 'active' }];
const dashboard = { as_of: today, todo: { missing_price: [{ customer_id: 1, count: 3 }, { customer_id: 3, count: 1 }], pending_review: [{ customer_id: 2, count: 1 }],
  no_baseline: [], credit: [] } };
const none = { ready: 0, review: 0 };
const book = (id, extra = {}) => ({ customer_id: id, version: 1, receipts: none, prices: none, removed: 0, trips_new: 0, trips_check: 0, ps: 0, text_diff: 0, ...extra });
const inbox = { state: 'ready', sheet_at: `${today}T07:00:00+07:00`, computed_at: `${today}T07:01:00+07:00`, failed: [], debt_sheet_off: '2026-12-01',
  auto: { today_count: 0, today_trips: 2, today_prices: 0, today_ps: 0, today_table: 0 }, books: [book(2, { trips_new: 2 })] };
BanThu.on('GET', '/api/v7/customers', () => ({ customers }));
BanThu.on('GET', '/api/v7/dashboard', () => dashboard);
BanThu.on('GET', '/api/v7/dashboard/debt', () => ({ customers: [] }));
BanThu.on('GET', '/api/v7/inbox', () => inbox);
// Chi tiết một sổ khi mở dòng: sổ trống, chỉ để khung chi tiết vẽ được.
BanThu.on('GET', '/api/v7/ledger', (_body, params) => ({ customer_id: Number(params.get('customer')), version: 1, total_outstanding_vnd: '0', trips: [],
  legacy_rows: [], sheet_sync: { items: [], removed_items: [] }, sheet_prices: { ready: [], review: [] } }));
BanThu.on('GET', '/api/v7/price-table/status', () => ({ trips: [] }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox, dashboard, debt: { customers: [] } }));
BanThu.on('GET', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('GET', '/api/v7/hoi', () => ({ bat: false }));
})();
