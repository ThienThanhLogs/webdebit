// Dữ liệu giả cho bản bấm thử trang Khách (KHACH-WEB-01): sổ có sẵn kèm tên booking, và chủ hàng booking chưa có sổ.
// Tên chủ hàng, tên sổ, số container đều bịa (mã MAUU + dãy số vô nghĩa).
(() => {
'use strict';
const book = (id, name, mode, commodity, bookingNames, extra = {}) => ({
  id, name, display_name: name, status: 'active', archived: false, transport_mode: mode, commodity, booking_names: bookingNames, ...extra,
});
const customers = [
  book(1, 'MẪU THỬ A', 'CANG', 'Sầu riêng', ['MẪU THỬ A', 'CTY MẪU A']),
  book(2, 'MẪU THỬ B', 'BO', 'Thanh long', ['MẪU THỬ B']),
  book(3, 'MẪU THỬ C', null, 'Xoài', []),
  book(4, 'MẪU THỬ CŨ', 'CANG', 'Dừa', [], { archived: true }),
];
const owner = (name, family, trips, extra = {}) => ({
  name, family, trips, first: '2026-11-03', last: '2026-12-14', commodities: ['Sầu riêng'],
  containers: Array.from({ length: Math.min(trips, 5) }, (_, i) => `MAUU${String(1000000 + i * 7).slice(0, 7)}`),
  sheet_tabs: [], suggest_customer_id: null, suggest_reasons: null, suggest_numbers: null, many_books: 0, assigned_to: null, ...extra,
});
const owners = [
  owner('CHỦ HÀNG MẪU 1', 'BIEN', 12, { suggest_customer_id: 1, suggest_reasons: ['name', 'commodity'], sheet_tabs: [{ tab: 'MẪU THỬ A', book_name: 'MẪU THỬ A', trips: 12, customer_id: 1 }] }),
  owner('CHỦ HÀNG MẪU 2', 'BO', 7, { commodities: ['Thanh long'], suggest_customer_id: 2, suggest_reasons: ['shipper'], suggest_numbers: { book: ['1'], owner: ['2'] } }),
  owner('CHỦ HÀNG MẪU 3', 'BIEN', 3, { commodities: [] }),
  owner('CHỦ HÀNG MẪU 4', 'BIEN', 2, { many_books: 2, commodities: ['Xoài', 'Dừa'] }),
  owner('CHỦ HÀNG MẪU 5', 'BO', 1, { commodities: ['Ớt'], sheet_tabs: [{ tab: 'MẪU THỬ B', book_name: 'MẪU THỬ B', trips: 1, customer_id: 2 }] }),
];
BanThu.on('GET', '/api/v7/admin/customers', () => ({
  customers,
  unmapped: { state: 'ok', road_state: 'ok', sheet_state: 'ok', owners, variants: [{ name: 'MẪU THỬ A (BIẾN THỂ)', customer_id: 1 }], snapshot_created_at: '2026-12-16T07:00:00Z', snapshot_stale_minutes: null },
}));
BanThu.on('GET', '/api/v7/ledger/events', () => ({ customer_id: 1, version: 1, events: [] }));
})();
