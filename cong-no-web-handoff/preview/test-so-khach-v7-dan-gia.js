// GIA-O-01 (B): đọc chữ dán thành giá và lập kế hoạch ghi (so-khach-v7-model.js). Dữ liệu giả.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const M = require('./so-khach-v7-model.js');

test('một cột: theo thứ tự, dòng trống là bỏ qua, dòng trống cuối của Sheet bị bỏ, nhận dấu nghìn và chữ đ', () => {
  const parsed = M.parsePricePaste('45000000\r\n45.000.000\n\n47,000,000\n50.000.000 đ\n');
  assert.equal(parsed.mode, 'order');
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.rows.map(row => [row.line, row.priceVnd]), [[1, '45000000'], [2, '45000000'], [3, null], [4, '47000000'], [5, '50000000']]);
});

test('hai cột có container: ghép theo container, cột nào trước cũng được, chữ thường thành chữ hoa', () => {
  const parsed = M.parsePricePaste('DEMU1234567\t45000000\n90.000.000\toldu0000002');
  assert.equal(parsed.mode, 'container');
  assert.deepEqual(parsed.rows.map(row => [row.container, row.priceVnd]), [['DEMU1234567', '45000000'], ['OLDU0000002', '90000000']]);
});

test('chặn cả lần dán và nêu số dòng: số tiền sai, giá 0, nhiều cột, lẫn dòng có và không có container', () => {
  assert.match(M.parsePricePaste('45000000\nabc').errors.join(' '), /Dòng 2: “abc” không đọc được/);
  assert.match(M.parsePricePaste('0').errors.join(' '), /Dòng 1/);
  assert.match(M.parsePricePaste('45 000 000').errors.join(' '), /Dòng 1/);
  assert.match(M.parsePricePaste('DEMU1234567\t02/11\t45000000').errors.join(' '), /Dòng 1: có nhiều cột/);
  assert.match(M.parsePricePaste('45000000\t47000000').errors.join(' '), /có nhiều cột/);
  assert.match(M.parsePricePaste('DEMU1234567\t45000000\n47000000').errors.join(' '), /Có dòng có số container, có dòng không/);
});

const trip = (id, extra) => ({ id, container: `DEMU000000${id}`, event_date: '2026-11-03', status: 'confirmed', unit_price_vnd: null,
  other_fee_vnd: null, amount_vnd: null, is_fee_only: false, editable: true, deleted: false, ...extra });
const snapshot = {
  total_outstanding_vnd: '100000000',
  trips: [trip(1, { other_fee_vnd: '500000' }), trip(2, { unit_price_vnd: '40000000', amount_vnd: '40000000' }),
    trip(3, { status: 'pending_review' }), trip(4, { status: 'rejected' }),
    trip(6, { container: null, is_fee_only: true, other_fee_vnd: '300000', amount_vnd: '300000' }),
    trip(7, { unit_price_vnd: '45000000', amount_vnd: '45000000' })],
  legacy_rows: [{ id: 21, kind: 'trip', current: { container: 'OLDU0000001', event_date: '2026-11-01', unit_price_vnd: null } }],
};

test('theo thứ tự: chỉ ghi chuyến web sửa được; lý do không ghi; nợ trước → sau đúng tiền từng chuyến', () => {
  const parsed = M.parsePricePaste(['45000000', '99000000', '47000000', '1', '1', '1', '45000000', '', '500000', '1'].join('\n'));
  const order = ['trip-1', 'legacy-21', 'trip-2', 'trip-3', 'trip-4', 'trip-6', 'trip-7', 'trip-8', 'trip-9'];
  const plan = M.planPricePaste(parsed, { ...snapshot, trips: [...snapshot.trips, trip(8), trip(9)] }, order);
  assert.deepEqual(plan.items.map(item => item.status === 'skip' ? `skip:${item.reason}` : item.status), [
    'write', 'skip:dòng sổ gốc: sửa từng ô', 'write', 'skip:chờ kiểm', 'skip:đã loại', 'skip:dòng phí lẻ', 'same', 'empty', 'write',
    'skip:thừa, hết chuyến trong bảng tháng']);
  assert.deepEqual(plan.writes.map(item => [item.tripId, item.priceVnd, item.otherFeeVnd, item.oldPriceVnd]),
    [[1, '45000000', '500000', null], [2, '47000000', null, '40000000'], [9, '500000', null, null]]);
  // 45.500.000 (đơn giá + phụ phí đang có) + 7.000.000 (40 → 47 triệu) + 500.000
  assert.equal(plan.deltaVnd, 53000000n);
  assert.equal(plan.afterVnd, 153000000n);
  assert.deepEqual(plan.writes.map(item => [item.overwrite, item.doubt]), [[false, null], [true, null], [false, 'small']]);
});

test('ghép container: không có trong sổ, có nhiều dòng, dán hai lần cho một chuyến thì không ghi', () => {
  const twin = { ...snapshot, trips: [...snapshot.trips, trip(10, { container: 'DEMU0000002' })] };
  const parsed = M.parsePricePaste(['DEMU0000001\t45000000', 'XXXU9999999\t45000000', 'DEMU0000002\t45000000', 'OLDU0000001\t45000000'].join('\n'));
  const plan = M.planPricePaste(parsed, twin, []);
  assert.deepEqual(plan.items.map(item => item.status === 'skip' ? item.reason : item.status),
    ['write', 'không có trong sổ', 'container có nhiều dòng trong sổ', 'dòng sổ gốc: sửa từng ô']);
  const again = M.planPricePaste(M.parsePricePaste('DEMU0000001\t45000000\nDEMU0000001\t46000000'), snapshot, []);
  assert.deepEqual(again.items.map(item => item.reason), ['dán hai lần cho cùng chuyến', 'dán hai lần cho cùng chuyến']);
  assert.equal(again.writes.length, 0);
  assert.equal(again.afterVnd, again.beforeVnd);
});

test('sau review: dòng trống sau chuyến cuối là trống; trùng giá đang có vẫn tính là dán hai lần; container sổ có khoảng trắng; số quá lớn bị chặn', () => {
  const tail = M.planPricePaste(M.parsePricePaste('45000000\n\n46000000'), snapshot, ['trip-1']);
  assert.deepEqual(tail.items.map(item => item.status === 'skip' ? item.reason : item.status), ['write', 'empty', 'thừa, hết chuyến trong bảng tháng']);
  const twice = M.planPricePaste(M.parsePricePaste('DEMU0000002\t40000000\nDEMU0000002\t41000000'), snapshot, []);
  assert.deepEqual(twice.items.map(item => item.reason), ['dán hai lần cho cùng chuyến', 'dán hai lần cho cùng chuyến']);
  const spaced = { ...snapshot, trips: [...snapshot.trips, trip(11, { container: 'DEMU 0000011' }), trip(12, { container: 'demu0000011' })] };
  assert.equal(M.planPricePaste(M.parsePricePaste('DEMU0000011\t45000000'), spaced, []).items[0].reason, 'container có nhiều dòng trong sổ');
  assert.match(M.parsePricePaste('99999999999999999999').errors.join(' '), /Dòng 1/);
});

test('dán lô: giá lạ mang cờ doubt theo luật chung (so-khach-v7-gia-la.js), so với giá khác của sổ; chỉ cờ, vẫn ghi được', () => {
  const doubt = text => M.planPricePaste(M.parsePricePaste(text), snapshot, []).writes.map(item => item.doubt);
  assert.deepEqual(doubt('DEMU0000001\t2000000000'), ['large']);
  assert.deepEqual(doubt('DEMU0000001\t45'), ['small']);
  assert.deepEqual(doubt('DEMU0000001\t45000000'), [null]);
  // Giá mốc của chuyến 1 là 40 và 45 triệu (chuyến 2 và 7): thiếu hay thừa một số 0.
  assert.deepEqual(doubt('DEMU0000001\t4500000'), ['low']);
  assert.deepEqual(doubt('DEMU0000001\t450000000'), ['high']);
  // Số trong cùng lượt dán chưa phải giá mốc: ghi đè cả hai giá cũ thì vẫn so với giá đang có trong sổ.
  assert.deepEqual(doubt('DEMU0000002\t4000000\nDEMU0000007\t4500000'), ['low', 'low']);
});

// WEB-CHINH-01 mục 4: dán cột phụ phí riêng (PHU-PHI-01), cùng cách chọn dòng và luật bỏ qua như dán giá.
const line = (type, amount) => ({ id: type * 100, fee_type_id: type, amount_vnd: amount, note: null });
test('dán phụ phí: đọc theo dấu của loại, ô 0 hay sai dấu báo dòng', () => {
  const parsed = M.parseFeePaste('1.500.000\n\n300000 đ\n', 'positive');
  assert.deepEqual(parsed.rows.map(row => row.priceVnd), ['1500000', null, '300000']);
  assert.deepEqual(parsed.errors, []);
  assert.match(M.parseFeePaste('-200.000', 'positive').errors.join(' '), /Dòng 1/);
  assert.match(M.parseFeePaste('0', 'positive').errors.join(' '), /Dòng 1/);
  assert.deepEqual(M.parseFeePaste('-200.000', 'negative').rows.map(row => row.priceVnd), ['-200000']);
  assert.match(M.parseFeePaste('200.000', 'negative').errors.join(' '), /Dòng 1/);
});

test('dán phụ phí: chỉ chuyến web sửa được; nợ chỉ đổi ở chuyến đã có giá, đúng phần chênh của loại đó', () => {
  const fees = { ...snapshot, trips: [
    trip(1, { fee_lines: [] }),
    trip(2, { unit_price_vnd: '40000000', amount_vnd: '40500000', other_fee_vnd: '500000', fee_lines: [line(7, '200000'), line(9, '300000')] }),
    trip(3, { status: 'pending_review' }), trip(4, { status: 'rejected' }),
    trip(6, { container: null, is_fee_only: true, other_fee_vnd: '300000', amount_vnd: '300000' }),
    trip(7, { unit_price_vnd: '45000000', amount_vnd: '45200000', fee_lines: [line(7, '200000')] })] };
  const order = ['trip-1', 'legacy-21', 'trip-2', 'trip-3', 'trip-4', 'trip-6', 'trip-7'];
  const plan = M.planFeePaste(M.parseFeePaste(['150000', '1', '250000', '1', '1', '1', '200000'].join('\n'), 'positive'), fees, order, 7);
  assert.deepEqual(plan.items.map(item => item.status === 'skip' ? `skip:${item.reason}` : item.status), [
    'write', 'skip:dòng sổ gốc: sửa từng ô', 'write', 'skip:chờ kiểm', 'skip:đã loại', 'skip:dòng phí lẻ', 'same']);
  assert.deepEqual(plan.writes.map(item => [item.tripId, item.amountVnd, item.oldVnd, item.counted, item.overwrite]),
    [[1, '150000', null, false, false], [2, '250000', 200000n, true, true]]);
  // Chuyến 1 chưa có giá: chưa tính nợ. Chuyến 2: loại 7 từ 200.000 lên 250.000, khoản loại 9 giữ nguyên.
  assert.equal(plan.deltaVnd, 50000n);
  assert.equal(plan.afterVnd, 100050000n);
});

test('dán phụ phí: nghi sai đơn vị ngoài 10.000 đ – 100 triệu đ (trị tuyệt đối), chỉ cờ không chặn', () => {
  assert.equal(M.feeDoubt(9999n), 'small');
  assert.equal(M.feeDoubt('10000'), null);
  assert.equal(M.feeDoubt('-100000000'), null);
  assert.equal(M.feeDoubt('-100000001'), 'large');
  const plan = M.planFeePaste(M.parseFeePaste('1500\n150000000', 'positive'), { ...snapshot, trips: [trip(1), trip(2)] }, ['trip-1', 'trip-2'], 7);
  assert.deepEqual(plan.writes.map(item => item.doubt), ['small', 'large']);
});

test('GIA-BOOKING-01: gợi ý booking dùng chung cho Sổ khách và Việc cần làm', () => {
  const ledger = { sheet_sync: { booking_prices: { 1: { text: '45tr', unit_price_vnd: '45000000', other_fee_vnd: '1500000' },
    2: { text: 'giá cũ' }, 3: { text: ' ', unit_price_vnd: '1' } } } };
  assert.deepEqual(M.bookingHint(ledger, { id: 1, other_fee_vnd: null }), { text: '45tr', unit: '45000000', fee: '1500000' });
  assert.deepEqual(M.bookingHint(ledger, { id: 1, other_fee_vnd: '200000' }), { text: '45tr', unit: '45000000', fee: null });
  assert.deepEqual(M.bookingHint(ledger, { id: 2 }), { text: 'giá cũ', unit: null, fee: null });
  assert.equal(M.bookingHint(ledger, { id: 3 }), null);
  assert.equal(M.bookingHint({}, { id: 1 }), null);
});

// Sổ có VAT (VAT-SO-02): amount_vnd máy chủ trả đã gồm VAT. Xem trước so trước thuế với trước thuế và báo chưa gồm VAT của phần đổi,
// thay vì lấy giá mới trừ Thành tiền có VAT (trước đây ra số nợ sau thấp hơn thật cả phần VAT cũ).
test('tháng có VAT: nợ trước → sau cộng phần đổi trước thuế, đánh dấu chưa gồm VAT; tháng không VAT thì không đánh dấu', () => {
  const vatSnapshot = { total_outstanding_vnd: '10800000', vat: [{ from_month: '2026-11-01', base: 'price', rate_pct: 8, price: true, other: false, except: [] }],
    trips: [trip(1, { month: '2026-11-01', unit_price_vnd: '10000000', amount_vnd: '10800000', vat_vnd: '800000' }),
      trip(2, { month: '2026-11-01' }), trip(3, { month: '2026-10-01', unit_price_vnd: '5000000', amount_vnd: '5000000' })], legacy_rows: [] };
  const plan = M.planPricePaste(M.parsePricePaste('12000000\n20000000'), vatSnapshot, ['trip-1', 'trip-2']);
  assert.deepEqual(plan.writes.map(item => [item.tripId, item.deltaVnd, item.vat]), [[1, 2000000n, true], [2, 20000000n, true]]);
  assert.equal(plan.afterVnd, 32800000n);
  assert.equal(plan.vatExcluded, true);
  assert.equal(M.planPricePaste(M.parsePricePaste('6000000'), vatSnapshot, ['trip-3']).vatExcluded, false, 'tháng 10 trước mốc VAT');
  // Phụ phí: VAT theo đơn giá không đổi theo phụ phí; VAT cả dòng thì có.
  const fee = text => M.planFeePaste(M.parseFeePaste(text, 'positive'), vatSnapshot, ['trip-1'], 3);
  assert.equal(fee('500000').vatExcluded, false);
  const rowVat = { ...vatSnapshot, vat: [{ from_month: '2026-11-01', base: 'row', rate_pct: 8, price: true, other: true, except: [] }] };
  assert.equal(M.planFeePaste(M.parseFeePaste('500000', 'positive'), rowVat, ['trip-1'], 3).vatExcluded, true);
  // VAT-SO-03: từng loại phụ phí chịu VAT hay không.
  const feeVat = except => M.planFeePaste(M.parseFeePaste('500000', 'positive'), { ...vatSnapshot, vat: [{ ...vatSnapshot.vat[0], except }] }, ['trip-1'], 3).vatExcluded;
  assert.deepEqual([feeVat([3]), feeVat([4])], [true, false]);
});
