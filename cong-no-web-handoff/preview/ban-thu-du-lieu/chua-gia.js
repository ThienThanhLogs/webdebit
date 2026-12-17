// Dữ liệu giả cho bản bấm thử trang Chưa giá (CHUA-GIA-01). Nạp sau ban-thu-shim.js, trước script của trang. Tên sổ, container, giá đều
// bịa. Năm sổ: sổ 3 nhiều tuyến (booking khớp chuyến trước, booking khác chuyến trước, booking không đọc được, chưa có gì để gợi ý),
// sổ 5 có VAT, sổ 2 tên có chữ Hán, sổ 6 đọc lỗi lần đầu. Ghi và hoàn tác chạy được như thật trên sổ giả.
(() => {
'use strict';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());   // hôm nay theo giờ VN (DATE-01)
const now = new Date(`${today}T00:00:00Z`);
const ago = days => new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10);
const tr = value => String(Math.round(value * 1000000));
let lastId = 100;
const trip = (days, origin, destination, extra = {}) => ({ id: lastId += 1, container: `MAUU${1000000 + lastId}`, event_date: ago(days), month: `${ago(days).slice(0, 7)}-01`, status: 'confirmed',
  unit_price_vnd: null, other_fee_vnd: null, is_missing_price: true, editable: true, origin, destination, shipper: 'TT MẪU', ...extra });
const priced = (days, origin, destination, unit, fee = null) => trip(days, origin, destination, { unit_price_vnd: tr(unit), other_fee_vnd: fee === null ? null : tr(fee), is_missing_price: false });
const many = (count, from, origin, destination) => Array.from({ length: count }, (_, i) => trip(from + i, origin, destination));
const hints = (trips, text, unit, fee = null) => Object.fromEntries(trips.map(row => [row.id, { text, unit_price_vnd: unit === null ? null : tr(unit), other_fee_vnd: fee === null ? null : tr(fee) }]));
const A = 'KHO MẪU A', B = 'KHO MẪU B', C = 'KHO MẪU MIỀN TÂY', X = 'CẢNG MẪU 1', Y = 'CẢNG MẪU 2', Z = 'CẢNG MẪU PHÍA BẮC';

const khop = many(6, 2, A, X), khac = many(3, 4, A, Y), lech = trip(3, A, Y), chu = many(2, 5, B, X), chuaCo = trip(9, C, Z);
const an = many(4, 1, B, Y), dong = many(2, 2, A, Z), kim = many(3, 3, C, X), cuu = trip(6, B, Z);
const ledger = (id, owing, trips, booking = {}, extra = {}) => ({ customer_id: id, version: 10, total_outstanding_vnd: tr(owing), vat: [], legacy_rows: [], trips,
  sheet_sync: { items: [], removed_items: [], booking_prices: booking }, ...extra });
const ledgers = new Map([
  [3, ledger(3, 317, [...khop, ...khac, lech, ...chu, chuaCo, priced(20, A, X, 43), priced(25, A, Y, 41), priced(28, B, X, 39.5)],
    { ...hints(khop, '42TR+1', 42, 1), ...hints(khac, '43.5TR', 43.5), ...hints([lech], '41TR', 41), ...hints(chu, '38TR+7USD', null) })],
  [1, ledger(1, 122.5, [...an, priced(16, B, Y, 37.5)])],
  [5, ledger(5, 88, [...kim, priced(12, C, X, 52, 2)], {}, { vat: [{ base: 'row', rate_pct: 8, from_month: `${ago(40).slice(0, 7)}-01` }] })],
  [2, ledger(2, 64, [...dong], hints(dong, '36TR', 36))],
  [6, ledger(6, 45, [cuu], hints([cuu], '34TR', 34))],
]);
const names = { 1: 'Mẫu An Phát', 2: 'Mẫu Đông Á 東亞', 3: 'Mẫu Phú Gia', 5: 'Mẫu Kim Ngân', 6: 'Mẫu Cửu Long' };
const customers = Object.entries(names).map(([id, name]) => ({ id: Number(id), name, status: 'active', commodity: 'Sầu riêng', transport_mode: 'CANG' }));
const dashboard = () => ({ as_of: today, todo: { pending_review: [], no_baseline: [], credit: [], missing_price: [...ledgers.values()]
  .map(book => ({ customer_id: book.customer_id, name: names[book.customer_id], count: book.trips.filter(row => row.is_missing_price).length })).filter(item => item.count) } });

let broken = true;
const written = new Map();
const add = (book, value) => { book.total_outstanding_vnd = String(BigInt(book.total_outstanding_vnd) + value); book.version += 1; };
const amount = row => BigInt(row.unit_price_vnd ?? 0) + BigInt(row.other_fee_vnd ?? 0);
BanThu.on('GET', '/api/v7/dashboard', dashboard);
BanThu.on('GET', '/api/v7/customers', () => ({ customers }));
BanThu.on('GET', '/api/v7/ledger', (_body, params) => {
  const id = Number(params.get('customer'));
  if (id === 6 && broken) { broken = false; throw Error('lỗi đọc giả'); }
  return structuredClone(ledgers.get(id));
});
BanThu.on('POST', '/api/v7/trips/price', body => {
  const book = ledgers.get(body.customer_id), row = book.trips.find(item => item.id === body.trip_id);
  written.set(body.idempotency_key, { id: row.id, unit: row.unit_price_vnd, fee: row.other_fee_vnd });
  Object.assign(row, { unit_price_vnd: body.unit_price_vnd, other_fee_vnd: body.other_fee_vnd, is_missing_price: false });
  add(book, amount(row));
  return { version: book.version };
});
BanThu.on('POST', '/api/v7/sheet/batch/undo', body => {
  const book = ledgers.get(body.customer_id);
  for (const key of body.command_keys) {
    const before = written.get(key), row = book.trips.find(item => item.id === before.id);
    add(book, -amount(row));
    Object.assign(row, { unit_price_vnd: before.unit, other_fee_vnd: before.fee, is_missing_price: true });
  }
  return { complete: true, version: book.version, written: body.command_keys.length };
});
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox: { state: 'ready', books: [], failed: [] }, dashboard: dashboard(), debt: { customers: [] } }));
BanThu.on('GET', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/presence', () => ({ people: [] }));
})();
