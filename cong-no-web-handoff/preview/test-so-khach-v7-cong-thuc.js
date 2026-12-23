// Công thức của ô máy tính trên Sổ khách (CONG-THUC-O-01, specs/v7-cong-thuc-o.md): các số cộng ra ô đó, chỉ trả khi khớp số đang hiện.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const model = require('./so-khach-v7-phi-model.js');

const OCEAN = 40, EXTRA = 41, PAID = 42, INSURANCE = 7, GROUP = 3;
// Bộ khoản chịu VAT của tháng (VAT-SO-03): cả chuyến trừ Bảo hiểm và Cước tàu trả hộ, chỉ đơn giá, không khoản nào.
const ROW = { rate: 8, price: true, other: true, except: [INSURANCE, PAID] }, PRICE = { rate: 8, price: true, other: false, except: [] }, NONE = { ...PRICE, price: false };
const line = (type, amount) => ({ fee_type_id: type, amount_vnd: String(amount) });
const info = (unit, lines, amount, vat, extra = {}) => ({ unitPrice: unit, amount, lines,
  row: { unit_price_vnd: unit, fee_lines: lines, vat_vnd: vat, ...extra } });
const ocean = { shownFeeIds: [EXTRA, OCEAN], shownCols: [OCEAN, 'customs', 'domestic', EXTRA], oceanId: OCEAN, vat: ROW };
const plain = { shownFeeIds: [GROUP], shownCols: [GROUP], oceanId: null, vat: NONE };
const text = found => found && found.terms.map(term => `${term.key}:${term.vnd}`).join(' ') + (found.rate ? ` x${found.rate}` : '');

test('sổ có cột Cước tàu, đủ số tách giá: Thành tiền cộng ngang DV hải quan, Nội địa, phí, VAT như Excel', () => {
  const trip = info('40000000', [line(OCEAN, -20000000), line(EXTRA, 1000000), line(GROUP, 500000)], '23220000', '1720000', { domestic_vnd: '13000000' });
  assert.equal(text(model.cellFormula('amount', trip, ocean)), `customs:7000000 domestic:13000000 ${EXTRA}:1000000 other:500000 vat:1720000`);
  assert.equal(text(model.cellFormula('vat', trip, ocean)), `customs:7000000 domestic:13000000 ${EXTRA}:1000000 other:500000 x8`);
  assert.equal(text(model.cellFormula('customs', trip, ocean)), `price:40000000 ${OCEAN}:-20000000 domestic:-13000000`);
});

test('cước tàu công ty trả hộ (CUOC-TAU-TRA-HO-01): cộng vào Thành tiền, không nằm trong số tính VAT; dòng sổ gốc tách giá như chuyến web', () => {
  // Dòng sổ gốc: đơn giá ở `current`. 65.000.000 − 43.400.000 + 3.029.630 = 24.629.630; VAT 1.970.370; cộng 43.400.000 trả hộ.
  const lines = [line(OCEAN, -43400000), line(EXTRA, 3029630), line(PAID, 43400000)];
  const old = { unitPrice: '65000000', amount: 70000000n, lines, row: { current: { unit_price_vnd: '65000000' }, domestic_vnd: '15000000', fee_lines: lines, vat_vnd: '1970370' } };
  const view = { ...ocean, shownFeeIds: [EXTRA, OCEAN, PAID], shownCols: [OCEAN, 'customs', 'domestic', EXTRA, PAID] };
  assert.equal(text(model.cellFormula('amount', old, view)), `customs:6600000 domestic:15000000 ${EXTRA}:3029630 ${PAID}:43400000 vat:1970370`);
  assert.equal(text(model.cellFormula('vat', old, view)), `customs:6600000 domestic:15000000 ${EXTRA}:3029630 x8`);
  assert.equal(text(model.cellFormula('customs', old, view)), `price:65000000 ${OCEAN}:-43400000 domestic:-15000000`);
  assert.deepEqual(model.pricePartTotals([old.row, { unit_price_vnd: '40000000', domestic_vnd: '13000000', fee_lines: [line(OCEAN, -20000000)] }], OCEAN), { customs: 13600000n, domestic: 28000000n });
});

test('chưa đủ số tách giá: lấy Giá trọn gói và Cước tàu đã có', () => {
  const none = info('40000000', [], '43200000', '3200000', { domestic_vnd: null });
  assert.equal(text(model.cellFormula('amount', none, ocean)), 'price:40000000 vat:3200000');
  assert.equal(text(model.cellFormula('vat', none, ocean)), 'price:40000000 x8');
  assert.equal(model.cellFormula('customs', none, ocean), null);
  const cut = info('40000000', [line(OCEAN, -20000000)], '21600000', '1600000', { domestic_vnd: null });
  assert.equal(text(model.cellFormula('amount', cut, ocean)), `price:40000000 ${OCEAN}:-20000000 vat:1600000`);
});

test('sổ thường không VAT: đơn giá cộng cột phí và Khác; phí lẻ không đơn giá chỉ có phí', () => {
  assert.equal(text(model.cellFormula('amount', info('9000000', [line(GROUP, 300000), line(EXTRA, 200000)], '9500000', null), plain)), `price:9000000 ${GROUP}:300000 other:200000`);
  assert.equal(text(model.cellFormula('amount', info(null, [line(GROUP, 300000)], '300000', null), plain)), `${GROUP}:300000`);
});

test('VAT trên đơn giá chỉ lấy đơn giá; Bảo hiểm không chịu VAT dù có cột riêng hay nằm trong Khác', () => {
  const lines = [line(GROUP, 1000000), line(INSURANCE, 250000)];
  assert.equal(text(model.cellFormula('vat', info('9000000', lines, '10970000', '720000'), { ...plain, vat: PRICE })), 'price:9000000 x8');
  const trip = info('9000000', lines, '11050000', '800000');
  assert.equal(text(model.cellFormula('vat', trip, { ...plain, vat: ROW, shownFeeIds: [GROUP, INSURANCE], shownCols: [GROUP, INSURANCE] })), `price:9000000 ${GROUP}:1000000 x8`);
  assert.equal(text(model.cellFormula('vat', trip, { ...plain, vat: ROW })), `price:9000000 ${GROUP}:1000000 x8`);
  assert.equal(text(model.cellFormula('amount', trip, { ...plain, vat: ROW })), `price:9000000 ${GROUP}:1000000 other:250000 vat:800000`);
});

test('số đang hiện khác phép cộng (dòng sổ gốc ghi số riêng), thiếu số: không có công thức', () => {
  assert.equal(model.cellFormula('amount', info('9000000', [], '9100000', null), plain), null);
  assert.equal(model.cellFormula('amount', info(null, [], '9100000', null), plain), null);
  assert.equal(model.cellFormula('amount', info('9000000', [], undefined, null), plain), null);
  assert.equal(model.cellFormula('vat', info('9000000', [], '9720000', '700000'), { ...plain, vat: ROW }), null);
  assert.equal(model.cellFormula('vat', info(null, [], '720000', '720000'), { ...plain, vat: PRICE }), null);
});

test('VAT làm tròn nửa lên như máy chủ, số âm làm tròn đối xứng', () => {
  assert.ok(model.cellFormula('vat', info('1000007', [], '1080008', '80001'), { ...plain, vat: ROW }));
  assert.ok(model.cellFormula('vat', info('0', [line(GROUP, -1000007)], '-1080008', '-80001'), { ...plain, vat: ROW }));
});

test('VAT từng khoản (VAT-SO-03): chỉ hiện các khoản đã chọn, đúng mức 8% hay 10%', () => {
  const lines = [line(GROUP, 1000000), line(INSURANCE, 250000), line(EXTRA, 400000)];
  const of = (vat, amount, set) => text(model.cellFormula('vat', info('9000000', lines, amount, vat), { ...plain, vat: set }));
  assert.equal(of('900000', '11550000', { ...PRICE, rate: 10 }), 'price:9000000 x10');
  assert.equal(of('100000', '10750000', { rate: 10, price: false, other: false, except: [GROUP] }), `${GROUP}:1000000 x10`);
  // Cột "Khác" gộp Bảo hiểm (không chịu) và Phí phát sinh (chịu): lấy cả ô rồi trừ phần không chịu.
  assert.equal(of('852000', '11502000', { rate: 8, price: true, other: false, except: [GROUP, EXTRA, INSURANCE] }), `price:9000000 ${GROUP}:1000000 other:650000 x8`);
  assert.equal(of('832000', '11482000', ROW), `price:9000000 ${GROUP}:1000000 other:650000 other:-250000 x8`);
  assert.equal(of('0', '10650000', NONE), null);
  // Tách giá: DV hải quan + Nội địa đã trừ Cước tàu. Cước tàu không chịu VAT thì phải lấy Giá trọn gói.
  const trip = info('40000000', [line(OCEAN, -20000000), line(EXTRA, 1000000)], '25100000', '4100000', { domestic_vnd: '13000000' });
  assert.equal(text(model.cellFormula('vat', trip, { ...ocean, vat: { rate: 10, price: true, other: true, except: [OCEAN] } })), `price:40000000 ${EXTRA}:1000000 x10`);
});

test('VAT-GO-TAY-01: phụ phí bằng VAT của dòng, hoặc 8% hay 10% đơn giá đang chịu VAT, thì trông như VAT gõ tay; tháng chưa tính VAT thì không', () => {
  const mark = (over = {}) => [{ from_month: '2026-12-01', base: 'custom', rate_pct: 8, price: true, other: false, except: [], ...over }];
  const typed = (amount, over = {}, settings = mark()) => model.typedVat(settings, { month: '2026-12-01', unit_price_vnd: '10000000', vat_vnd: '800000', ...over }, amount);
  assert.deepEqual([800000n, '800000', 1000000n, 800001n, 500000n, 0n, -800000n].map(amount => typed(amount)), [true, true, true, false, false, false, false]);
  // Tròn nửa lên như máy chủ: 8% của 10.000.007 là 800.000,56.
  assert.deepEqual([800001n, 800000n].map(amount => typed(amount, { vat_vnd: null, unit_price_vnd: '10000007' })), [true, false]);
  // Tháng trước mốc, sổ không đặt VAT, chuyến chưa có giá: không có gì để so.
  assert.deepEqual([typed(800000n, { month: '2026-11-01', vat_vnd: null }), typed(800000n, { vat_vnd: null }, []), typed(800000n, { vat_vnd: null, unit_price_vnd: null })], [false, false, false]);
  // VAT trên cả chuyến: số gõ tay là VAT của giá và phí, không phải 8% đơn giá.
  assert.deepEqual(['840000', '880000'].map(vat => typed(840000n, { vat_vnd: vat }, mark({ other: true }))), [true, false]);
  // Chỉ phụ phí chịu VAT: 8% đơn giá là một khoản phí thường.
  assert.equal(typed(800000n, { vat_vnd: '40000' }, mark({ price: false, other: true })), false);
  // Dòng sổ gốc: giá và tháng đang tính nằm ở `current`; đổi ngày sang tháng khác thì theo tháng mới.
  const old = (month, to) => ({ month, vat_vnd: null, unit_price_vnd: undefined, current: { month: to, unit_price_vnd: '10000000' } });
  assert.deepEqual([typed(800000n, old('2026-11-01', '2026-12-01')), typed(800000n, old('2026-12-01', '2026-11-01'))], [true, false]);
  assert.match(model.typedVatText(800000n), /^800\.000 đ trông như tiền VAT\..*có thể là tính hai lần\.$/);
});
