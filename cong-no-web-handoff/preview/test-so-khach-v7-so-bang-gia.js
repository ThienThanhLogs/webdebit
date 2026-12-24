/* So tên và so hai bảng giá của khung Bảng giá (so-khach-v7-so-bang-gia.js). Tên và giá đều giả. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { keyOf, lookalike, tableChanges, ttForNobody, spansOf } = require('./so-khach-v7-so-bang-gia.js');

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
  const { lines, rows } = tableChanges(before, after);
  assert.deepEqual(lines, [['Áp dụng từ', '01/11/2026'], ['Đợt từ 01/09/2026', 'hết ngày 31/10/2026'], ['Sang giá TT', 'HAI'], ['Về giá khách', 'MOT']]);
  assert.deepEqual(rows.map(row => [row.from, row.kho, row.tier, row.was, row.is]),
    [['2026-11-01', 'NOI A', 'tt', null, '6000000'], ['2026-11-01', 'NOI B', 'tt', '7000000', '8000000']]);
});

test('bảng giá đổi gì: xóa một đợt và bỏ ngày kết thúc đều nói ra; giá từng ngày không đổi thì không liệt kê', () => {
  const table = (...periods) => ({ tt_shippers: [], periods: periods.map(([valid_from, valid_to, unit_price_vnd = '5000000']) => ({ valid_from, valid_to, rates: [{ location: 'NOI A', destination: '', tier: 'khach', unit_price_vnd }] })) });
  const { lines, rows } = tableChanges(table(['2026-09-01', '2026-10-31'], ['2026-11-01', null]), table(['2026-09-01', null]));
  assert.deepEqual(lines, [['Đợt từ 01/09/2026', 'còn dùng, bỏ ngày kết thúc'], ['Xóa đợt', 'từ 01/11/2026']]);
  assert.deepEqual(rows, [], 'đợt trước kéo dài đúng giá đó');
  const spans = (before, after) => tableChanges(before, after).rows.map(row => [row.from, row.to, row.was, row.is]);
  assert.deepEqual(spans(table(['2026-09-01', '2026-10-31'], ['2026-11-01', null, '6000000']), table(['2026-09-01', '2026-10-31'])), [['2026-11-01', null, '6000000', null]]);
  assert.deepEqual(spans(table(['2026-10-10', null]), table(['2026-11-10', null])), [['2026-10-10', '2026-11-09', '5000000', null]], 'dời ngày bắt đầu: nói đúng khoảng bị mất giá');
  assert.deepEqual(spans(table(['2026-09-01', '2026-10-09'], ['2026-10-10', null]), table(['2026-09-01', '2026-10-09', '6000000'], ['2026-10-10', null, '6000000'])),
    [['2026-09-01', null, '5000000', '6000000']], 'hai đợt liền ngày đổi như nhau thì một dòng');
});

test('giá TT không áp cho ai: chỉ giá TT bắt đầu hay đổi mà chưa có shipper nào; giá khách đổi, giá TT dừng hay nơi đi đổi tên thì không', () => {
  const table = (tt_shippers, ...periods) => ({ tt_shippers, periods: periods.map(([valid_from, valid_to, ...rates]) => ({ valid_from, valid_to, rates: rates.map(([location, tier, unit_price_vnd, destination = '']) => ({ location, destination, tier, unit_price_vnd })) })) });
  const now = [['NOI A', 'khach', '60'], ['NOI A', 'tt', '70']], old = table([], ['2026-10-10', null, ...now]);
  const asks = (...periods) => ttForNobody(old, table([], ...periods));
  assert.equal(asks(['2026-10-10', null, now[0], ['NOI A', 'tt', '66']]), true, 'đổi giá TT');
  assert.equal(ttForNobody(old, table(['HOA SEN 88'], ['2026-10-10', null, now[0], ['NOI A', 'tt', '66']])), false, 'đã có shipper');
  assert.equal(ttForNobody(null, table([], ['2026-10-10', null, ...now])), true, 'bảng đầu tiên có giá TT');
  assert.equal(ttForNobody(null, table([], ['2026-10-10', null, now[0]])), false, 'bảng chỉ có giá khách');
  assert.equal(asks(['2026-10-10', '2026-10-31', ...now], ['2026-11-01', null, ['NOI A', 'khach', '61'], now[1]]), false, 'đợt mới giữ nguyên giá TT');
  assert.equal(asks(['2026-10-10', null, now[0]]), false, 'giá TT dừng');
  assert.equal(asks(['2026-10-10', null, ['NOI B', 'khach', '60'], ['NOI B', 'tt', '70']]), false, 'đổi tên nơi đi');
  assert.equal(asks(['2026-10-10', null, ['NOI B', 'khach', '60'], ['NOI B', 'tt', '66']]), true, 'đổi tên và đổi cả giá TT');
  assert.equal(asks(['2026-10-10', null, ...now, ['NOI B', 'tt', '70']]), true, 'thêm nơi đi có giá TT bằng nơi cũ');
  assert.equal(asks(['2026-09-01', '2026-10-09', now[1]], ['2026-10-10', null, now[0]]), true, 'giá TT dời sang ngày khác');
  const two = (a, b) => table([], ['2026-10-10', null, ['NOI A', 'tt', a], ['NOI B', 'tt', b]]);
  assert.equal(ttForNobody(two('70', '72'), two('72', '70')), true, 'hai nơi đổi giá TT cho nhau');
  const one = (...rates) => table([], ['2026-10-10', null, ...rates]);
  assert.equal(ttForNobody(two('70', '72'), one(['NOI B', 'tt', '70'])), true, 'bỏ một nơi, nơi đã có đổi sang đúng giá đó');
  assert.equal(ttForNobody(one(...now, ['NOI B', 'khach', '50']), one(now[0], ['NOI B', 'khach', '50'], ['NOI B', 'tt', '70'])), true, 'dời giá TT sang nơi đã có trong bảng');
  assert.equal(ttForNobody(old, one(now[0], ['NOI B', 'tt', '70'])), true, 'nơi cũ còn trong bảng thì không phải đổi tên');
  assert.equal(asks(['2026-09-01', null, ['NOI B', 'khach', '60'], ['NOI B', 'tt', '70']]), true, 'đổi tên và dời ngày: giá TT có hiệu lực thêm ngày');
  assert.equal(ttForNobody(table([], ['2026-10-10', '2026-10-31', ...now]), one(['NOI B', 'khach', '60'], ['NOI B', 'tt', '70'])), true, 'đổi tên và bỏ ngày kết thúc: cũng là có hiệu lực thêm ngày');
  assert.equal(ttForNobody(one(...now, ['NOI A', 'tt', '75', 'KHO 1']), one(...now, ['NOI B', 'tt', '75', 'KHO 1'])), false, 'đổi tên hàng có nơi đến riêng, giá chung của nơi cũ còn nguyên');
});

test('bảng giá đổi gì: giá đang dùng bị dừng, giá đã hết hạn dùng lại, và ngày kết thúc đổi ở đợt trùng ngày bắt đầu đều phải nói ra', () => {
  const table = (...periods) => ({ tt_shippers: [], periods: periods.map(([valid_from, valid_to, ...rates]) => ({ valid_from, valid_to, rates: rates.map(([tier, unit_price_vnd]) => ({ location: 'NOI A', destination: '', tier, unit_price_vnd })) })) });
  const rowsOf = (before, after) => tableChanges(before, after).rows.map(row => [row.from, row.tier, row.was, row.is]);
  assert.deepEqual(rowsOf(table(['2026-09-01', null, ['khach', '60']], ['2026-10-10', null, ['tt', '70']]),
    table(['2026-09-01', '2026-11-30', ['khach', '60']], ['2026-10-10', '2026-11-30', ['tt', '70']], ['2026-12-01', null, ['tt', '66']])),
  [['2026-12-01', 'khach', '60', null], ['2026-12-01', 'tt', '70', '66']], 'giá khách bị dừng từ 01/12');
  assert.deepEqual(rowsOf(table(['2026-10-10', '2026-10-31', ['khach', '60']]), table(['2026-10-10', '2026-10-31', ['khach', '60']], ['2026-11-05', null, ['khach', '60']])),
    [['2026-11-05', 'khach', null, '60']], 'giá đã hết hạn có lại hiệu lực');
  const same = to => table(['2026-09-01', to, ['tt', '75']], ['2026-09-01', null, ['khach', '60']]);
  assert.deepEqual(rowsOf(same('2026-10-09'), same('2026-10-05')), [['2026-10-06', 'tt', '75', null]], 'giá TT nghỉ sớm hơn từ 06/10');
});

test('bảng giá đổi gì: xóa một trong hai đợt cùng ngày bắt đầu thì nói là xóa, kèm ngày; bỏ ngày kết thúc thì nói là còn dùng', () => {
  const table = (...periods) => ({ tt_shippers: [], periods: periods.map(([valid_to, ...tiers]) => ({ valid_from: '2026-09-01', valid_to, rates: tiers.map(tier => ({ location: 'NOI A', destination: '', tier, unit_price_vnd: '60' })) })) });
  const both = table([null, 'khach'], ['2026-10-09', 'tt']);
  assert.deepEqual(tableChanges(both, table([null, 'khach'])).lines, [['Xóa đợt', 'từ 01/09/2026 đến 09/10/2026']]);
  assert.deepEqual(tableChanges(both, table(['2026-10-09', 'tt'])).lines, [['Xóa đợt', 'từ 01/09/2026']]);
  assert.deepEqual(tableChanges(both, table([null, 'khach', 'tt'])).lines, [['Đợt từ 01/09/2026', 'còn dùng, bỏ ngày kết thúc']]);
  assert.deepEqual(tableChanges(both, table([null, 'khach'], ['2026-10-05', 'tt'])).lines, [['Đợt từ 01/09/2026', 'hết ngày 05/10/2026']]);
  const renamed = structuredClone(table(['2026-10-05', 'khach']));
  renamed.periods[0].rates[0].location = 'NOI B';
  assert.deepEqual(tableChanges(table(['2026-10-09', 'khach']), renamed).lines, [['Đợt từ 01/09/2026', 'hết ngày 05/10/2026']], 'đổi tên nơi đi kèm đổi ngày thì không phải xóa đợt');
});

test('cắt trục ngày: mỗi đoạn mới nhất trước kèm các đợt phủ trọn đoạn; hai loại giá đổi khác ngày thì cắt ở cả hai chỗ; ngày không ai có giá thì bỏ', () => {
  const cut = list => spansOf(list).map(({ from, to, ranges }) => [from, to, ranges.map(item => item.id).join('')]);
  assert.deepEqual(cut([]), []);
  assert.deepEqual(cut([{ id: 'a', from: '2026-09-01', to: '2026-10-09' }, { id: 'b', from: '2026-10-10', to: '' }]), [['2026-10-10', null, 'b'], ['2026-09-01', '2026-10-09', 'a']]);
  assert.deepEqual(cut([{ id: 'k', from: '2026-09-01', to: '' }, { id: 't', from: '2026-10-10', to: '2026-12-31' }]),
    [['2027-01-01', null, 'k'], ['2026-10-10', '2026-12-31', 'tk'], ['2026-09-01', '2026-10-09', 'k']]);
  assert.deepEqual(cut([{ id: 'a', from: '2026-01-01', to: '2026-02-28' }, { id: 'b', from: '2026-04-01', to: '2026-04-30' }]), [['2026-04-01', '2026-04-30', 'b'], ['2026-01-01', '2026-02-28', 'a']]);
});
