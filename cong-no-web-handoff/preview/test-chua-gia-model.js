// Phần tính của trang Chưa giá (CHUA-GIA-01): đọc ô giá, gom hàng, nợ trước → sau, lệnh ghi. Dữ liệu giả.
const assert = require('node:assert/strict');
const { test } = require('node:test');
globalThis.SoKhachV7Model = require('./so-khach-v7-model.js');
require('./viec-can-lam-table.js');
require('./chua-gia-model.js');
const G = globalThis.ChuaGiaModel;

const trip = (id, extra = {}) => ({ id, container: `MAUU${1000000 + id}`, event_date: '2026-12-05', status: 'confirmed', unit_price_vnd: null, other_fee_vnd: null,
  is_missing_price: true, editable: true, origin: 'KHO A', destination: 'CẢNG 1', shipper: 'TT MẪU', ...extra });
const priced = (id, unit, fee, day, extra = {}) => trip(id, { unit_price_vnd: unit, other_fee_vnd: fee, event_date: day, is_missing_price: false, ...extra });
const ledger = (trips, booking = {}, extra = {}) => ({ customer_id: 7, version: 4, total_outstanding_vnd: '100000000', vat: [], trips, sheet_sync: { booking_prices: booking }, ...extra });

test('đọc ô giá: triệu là mặc định, "+" là phụ phí, số viết đủ đồng không bị đọc thành triệu', () => {
  for (const [text, unit, fee] of [['45', '45000000', null], ['45,5', '45500000', null], ['45.5', '45500000', null], [' 45tr ', '45000000', null], ['45TR+1.5', '45000000', '1500000'],
    ['45 + 1 + 0,5', '45000000', '1500000'], ['45.000.000', '45000000', null], ['45000000+1.500.000', '45000000', '1500000']]) assert.deepEqual(G.readPrice(text), { unit, fee }, text);
  for (const text of ['', '0', '-45', '45+', '+1', '45tr/cont', '45,5,5', '4.500.00', '38TR+7USD', '1500000000000']) assert.throws(() => G.readPrice(text), new RegExp('Gõ giá bằng triệu'), text);
});

test('chữ trong ô đọc lại ra đúng giá cũ', () => {
  for (const price of [{ unit: '45000000', fee: null }, { unit: '21345678', fee: null }, { unit: '45000000', fee: '1500000' }]) assert.deepEqual(G.readPrice(G.priceText(price)), price);
  assert.equal(G.priceText(null), '');
});

test('giá lạ chỉ hỏi: dưới một triệu, trên một tỷ, phụ phí lạ', () => {
  assert.equal(G.doubt({ unit: '450000', fee: null }), 'small');
  assert.equal(G.doubt({ unit: '45000000000', fee: null }), 'large');
  assert.equal(G.doubt({ unit: '45000000', fee: '150000000' }), 'large');
  assert.equal(G.doubt({ unit: '45000000', fee: '1500000' }), null);
});

test('một hàng là một tuyến cùng giá booking; booking đi trước, không có booking thì lấy chuyến web gần nhất', () => {
  const book = ledger([trip(1), trip(2, { event_date: '2026-12-09' }), trip(3), trip(4), trip(5, { destination: 'CẢNG 2' }), trip(6, { destination: 'CẢNG 3' }),
    priced(20, '40000000', null, '2026-11-01'), priced(21, '44000000', '2000000', '2026-11-20'), priced(22, '39000000', '500000', '2026-11-21', { destination: 'CẢNG 2' })],
  { 1: { text: '45TR+1', unit_price_vnd: '45000000', other_fee_vnd: '1000000' }, 2: { text: '45TR+1', unit_price_vnd: '45000000', other_fee_vnd: '1000000' }, 3: { text: '38TR+7USD', unit_price_vnd: null, other_fee_vnd: null } });
  const rows = G.rows(book);
  assert.deepEqual(rows.map(row => [row.trips.map(item => item.id), row.booking, G.priceText(row.suggest), G.priceText(row.last)]), [
    [[1, 2], '45+1', '45+1', '44+2'],
    [[3], '38TR+7USD', '', '44+2'],      // booking có chữ máy không đọc chắc: hiện chữ, không gợi ý
    [[4], '', '44', '44+2'],             // phụ phí là của riêng chuyến trước, không chép theo
    [[5], '', '39', '39+0,5'],
    [[6], '', '', ''],
  ]);
  assert.deepEqual(rows.map(G.differsFromLast), [false, false, false, false, false], '45+1 và 44+2 là cùng số tiền');
  assert.equal(new Set(rows.map(row => row.key)).size, rows.length);
  assert.equal(G.differsFromLast({ ...rows[0], suggest: { unit: '47000000', fee: null } }), true);
});

test('chỉ chuyến chưa giá gõ được vào bảng; thiếu nơi đi thì đứng riêng; chuyến chờ kiểm, dòng phí lẻ, chuyến khóa đứng ngoài', () => {
  const book = ledger([trip(1, { origin: '' }), trip(2, { origin: null, destination: null }), trip(3, { status: 'pending_review' }), trip(4, { container: null, other_fee_vnd: '500000', is_missing_price: false }),
    trip(5, { editable: false }), priced(6, '40000000', null, '2026-12-01')]);
  assert.deepEqual(G.rows(book).map(row => [row.trips.map(item => item.id), row.label]), [[[1], '— → CẢNG 1'], [[2], '—']]);
  assert.equal(G.lockedCount(book), 1);
  assert.deepEqual(G.rows({ trips: [] }), []);
});

test('khoảng ngày: một ngày, nhiều ngày, khác năm đang xem', () => {
  assert.equal(G.dayRange([trip(1)], '2026'), '05/12');
  assert.equal(G.dayRange([trip(1), trip(2, { event_date: '2026-11-30' })], '2026'), '30/11 – 05/12');
  assert.equal(G.dayRange([trip(1)], '2027'), '05/12/2026');
  assert.equal(G.dayRange([trip(1, { event_date: null })], '2026'), '—');
});

test('nợ trước → sau cộng đơn giá và phụ phí; giữ phụ phí đang có của chuyến; báo sổ có VAT', () => {
  const own = trip(2, { other_fee_vnd: '300000' }), book = ledger([trip(1), own]);
  const picks = [{ trip: trip(1), price: { unit: '45000000', fee: '1000000' } }, { trip: own, price: { unit: '40000000', fee: null } }];
  assert.deepEqual(G.bookPlan(book, picks), { count: 2, added: '86300000', before: '100000000', after: '186300000', vat: false });
  assert.equal(G.bookPlan({ ...book, vat: [{ base: 'row', rate_pct: 8, from_month: '2026-12-01' }] }, []).vat, true);
  assert.deepEqual(G.command(book, own, picks[1].price, 'k'), { customer_id: 7, expected_version: 4, idempotency_key: 'k', trip_id: 2, unit_price_vnd: '40000000', other_fee_vnd: '300000' });
  assert.equal(G.command(book, trip(1), picks[1].price, 'k').other_fee_vnd, null, 'không gõ phụ phí thì để trống, không phải 0');
  assert.equal(G.sum(['1', '2']), '3');
  assert.deepEqual(G.bookPlan({ ...book, total_outstanding_vnd: null }, picks), { count: 2, added: '86300000', before: null, after: null, vat: false });
});
