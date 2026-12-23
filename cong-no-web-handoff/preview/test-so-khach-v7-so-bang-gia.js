/* So tên và so hai bảng giá của khung Bảng giá (so-khach-v7-so-bang-gia.js). Tên và giá đều giả. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { keyOf, lookalike, tableChanges } = require('./so-khach-v7-so-bang-gia.js');

test('tên gần giống: khác khoảng trắng, dấu chấm hay tới 2 ký tự; tên ngắn hoặc khác hẳn thì không', () => {
  assert.equal(keyOf('  hoa   sen 88 '), 'HOA SEN 88');
  assert.equal(lookalike('HOASEN.88', ['BIEN XANH', 'HOA SEN 88']), 'HOA SEN 88');
  assert.equal(lookalike('HOA SENN 88', ['HOA SEN 88']), 'HOA SEN 88');
  assert.equal(lookalike('ABC', ['ABD']), undefined, 'tên ngắn khác một chữ là hai tên');
  assert.equal(lookalike('SAO MAI', ['HOA SEN 88']), undefined);
});

test('bảng giá đổi gì: đợt mới so với đợt liền trước, giá trống khác 0, shipper thêm và bỏ', () => {
  const rate = (location, tier, unit_price_vnd) => ({ location, destination: '', tier, unit_price_vnd });
  const before = { tt_shippers: ['MOT'], periods: [{ valid_from: '2026-09-01', valid_to: null, rates: [rate('NOI A', 'khach', '5000000'), rate('NOI B', 'tt', '7000000')] }] };
  const after = { tt_shippers: ['HAI'], periods: [{ ...before.periods[0], valid_to: '2026-10-31' },
    { valid_from: '2026-11-01', valid_to: null, rates: [rate('NOI A', 'khach', '5000000'), rate('NOI A', 'tt', '6000000'), rate('NOI B', 'tt', '8000000')] }] };
  const { lines, rows, same } = tableChanges(before, after);
  assert.deepEqual(lines, ['Đợt 01/09/2026 kết thúc ngày 31/10/2026.', 'Thêm đợt giá từ 01/11/2026.', 'Thêm shipper áp giá TT: HAI.', 'Bỏ shipper áp giá TT: MOT.']);
  assert.deepEqual(rows.map(row => [row.from, row.kho, row.tier, row.was, row.is]),
    [['2026-11-01', 'NOI A', 'tt', null, '6000000'], ['2026-11-01', 'NOI B', 'tt', '7000000', '8000000']]);
  assert.equal(same, 3);
});
