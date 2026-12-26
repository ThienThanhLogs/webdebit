// Luật đơn giá lạ (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md): khoảng cố định và luật 5 lần so với giá mốc của sổ.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { marksFor, odd, oddAt, question, REASONS } = require('./so-khach-v7-gia-la.js');
const model = require('./so-khach-v7-model.js');

const trip = (id, event_date, unit_price_vnd, more = {}) => ({ id, event_date, unit_price_vnd, status: 'confirmed', ...more });
const old = (id, event_date, unit_price_vnd, more = {}) => ({ id, kind: 'trip', editable: true, current: { event_date, unit_price_vnd }, display: {}, ...more });
const book = (trips, legacy_rows = []) => ({ trips, legacy_rows });
const TODAY = '2026-12-20', plain = marks => marks && [String(marks.low), String(marks.high)];

test('khoảng cố định 1 triệu đến 1 tỷ đồng, dùng cả khi sổ chưa có giá nào (audit 23/11/2026, F1)', () => {
  for (const value of ['45', 0n, '0', '999999']) assert.equal(odd(value), 'small', String(value));
  for (const value of ['1000000', '45000000', 1000000000n]) assert.equal(odd(value), null, String(value));
  for (const value of ['1000000001', '45000000000000']) assert.equal(odd(value), 'large', value);
  for (const bad of ['4,5', '-5', '', 'abc']) assert.throws(() => odd(bad), /Invalid VND/, bad);
});

test('luật 5 lần: đúng 5 lần là lạ, lệch 1 đồng thì không, cả hai phía; so với giá mốc thấp nhất và cao nhất', () => {
  const marks = { low: 60000000n, high: 90000000n };
  assert.equal(odd('12000000', marks), 'low');
  assert.equal(odd('12000001', marks), null);
  assert.equal(odd('450000000', marks), 'high');
  assert.equal(odd('449999999', marks), null);
  assert.equal(odd('60000000', marks), null);
  // Khoảng cố định xét trước: thiếu hai số 0 vẫn nói là nhầm đơn vị.
  assert.equal(odd('750000', marks), 'small');
  assert.equal(odd('1200000000', marks), 'large');
  // So bằng số nguyên: 1/5 của giá mốc lẻ không bị làm tròn.
  assert.equal(odd('12000000', { low: 60000001n, high: 60000001n }), 'low');
  assert.equal(odd('12000000', { low: 59999999n, high: 59999999n }), null);
});

test('giá mốc: ngày từ 90 ngày trước tới đúng ngày của chuyến', () => {
  const at = date => plain(marksFor(book([trip(1, TODAY, null), trip(2, date, '75000000')]), 'trip', 1));
  assert.deepEqual(at(TODAY), ['75000000', '75000000'], 'cùng ngày');
  assert.deepEqual(at('2026-09-21'), ['75000000', '75000000'], 'đúng 90 ngày trước');
  assert.equal(at('2026-09-20'), null, '91 ngày trước');
  assert.equal(at('2026-12-21'), null, 'ngày sau');
  assert.deepEqual(plain(marksFor(book([trip(1, TODAY, '1'), trip(2, '2026-12-01', '70000000'), trip(3, '2026-11-01', '90000000')]), 'trip', 1)), ['70000000', '90000000']);
});

test('không làm mốc: chính chuyến đó, giá 0 hay trống, chuyến đã xóa, chờ kiểm, bị loại, phiếu thu, dòng không ngày', () => {
  const none = (row, legacy) => assert.equal(marksFor(book([trip(1, TODAY, '80000000'), ...(row ? [row] : [])], legacy ? [legacy] : []), 'trip', 1), null);
  none(null);
  none(trip(2, TODAY, null));
  none(trip(2, TODAY, '0'));
  none(trip(2, TODAY, '75000000', { deleted: true }));
  none(trip(2, TODAY, '75000000', { status: 'pending_review' }));
  none(trip(2, TODAY, '75000000', { status: 'rejected' }));
  none(trip(2, null, '75000000'));
  none(trip(2, '2026-1-5', '75000000'));
  none(null, old(1, TODAY, '75000000', { kind: 'receipt' }));
  none(null, old(1, TODAY, '75000000', { current: { event_date: TODAY, unit_price_vnd: '75000000', deleted: true } }));
  none(null, old(1, null, '75000000'));
  none(null, { id: 1, kind: 'trip', editable: false, current: null, display: { date: TODAY, unit_price: 'da tt' } });
  // Chuyến đang gõ chưa có ngày, hay không có trong sổ: chỉ còn khoảng cố định.
  for (const day of [null, '', '45200', '2026-13-45']) assert.equal(marksFor(book([trip(1, day, null), trip(2, TODAY, '75000000')]), 'trip', 1), null, String(day));
  assert.equal(marksFor(book([trip(2, TODAY, '75000000')]), 'trip', 9), null);
  assert.equal(marksFor(null, 'trip', 1), null);
});

test('dòng sổ gốc: theo giá và ngày đã sửa trên web, không theo chữ gốc của Sheet; dòng chỉ đọc theo cột Sheet đã đọc', () => {
  const edited = old(5, '2026-12-10', '70000000', { display: { date: '2025-01-01', raw_date: '45000', unit_price: '7000000' } });
  assert.deepEqual(plain(marksFor(book([trip(1, TODAY, null)], [edited]), 'trip', 1)), ['70000000', '70000000']);
  const readOnly = { id: 6, kind: 'trip', editable: false, current: null, display: { date: '2026-12-11', unit_price: '65000000' } };
  assert.deepEqual(plain(marksFor(book([trip(1, TODAY, null)], [readOnly]), 'trip', 1)), ['65000000', '65000000']);
  // Mã chuyến web và mã dòng sổ gốc là hai dãy số khác nhau: trùng số vẫn là hai dòng.
  assert.deepEqual(plain(marksFor(book([trip(5, '2026-12-10', '80000000')], [edited]), 'legacy', 5)), ['80000000', '80000000']);
  assert.equal(oddAt(book([trip(5, '2026-12-10', '80000000')], [edited]), 'legacy', 5, '7000000'), 'low');
});

test('giá vừa gõ mà lệnh còn đang gửi đã là mốc', () => {
  const ledger = book([trip(1, TODAY, null, { other_fee_vnd: null }), trip(2, TODAY, null, { other_fee_vnd: null })]);
  assert.equal(oddAt(ledger, 'trip', 2, '7100000'), null);
  const sending = model.patchLedger(ledger, 'price', { trip_id: 1, unit_price_vnd: '72000000', other_fee_vnd: null });
  assert.equal(oddAt(sending, 'trip', 2, '7100000'), 'low');
  assert.equal(oddAt(sending, 'trip', 2, '71000000'), null);
});

test('câu hỏi và lý do: ngắn, đúng số đã gõ', () => {
  assert.equal(question('800000', 'small'), 'Giá chỉ 800.000 đ?');
  assert.equal(question('7100000', 'low'), 'Giá chỉ 7.100.000 đ?');
  assert.equal(question('800000000', 'high'), 'Giá tới 800.000.000 đ?');
  assert.equal(question('2000000000', 'large'), 'Giá tới 2.000.000.000 đ?');
  assert.equal(question('71000000', null), 'Giá 71.000.000 đ chưa ghi.');
  assert.deepEqual(Object.keys(REASONS), ['small', 'large', 'low', 'high']);
});
