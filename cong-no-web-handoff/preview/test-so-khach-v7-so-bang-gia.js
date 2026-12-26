/* So tên và so hai bảng giá của khung Bảng giá (so-khach-v7-so-bang-gia.js). Tên và giá đều giả. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { keyOf, lookalike, tableChanges, ttForNobody, spansOf, isoOf, byDate, labelOf, stateAt, movesPlace, placeNames, pasteNames, unsettle } = require('./so-khach-v7-so-bang-gia.js');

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

// Xếp hàng khi dán cột tên: 'NƠI' hay 'NƠI>ĐẾN'; hàng trong saved có giá đã lưu (không phải ô gõ tên), hàng khác là hàng mới chưa giá.
function place(rows, start, lines, { cols = 'kho', saved = [], keep = [], renamed = null } = {}) {
  const split = text => { const [kho, den = ''] = text.split('>'); return { kho, den }; };
  const show = row => (row.den ? `${row.kho}>${row.den}` : row.kho);
  const grid = rows.map((text, i) => ({ ...split(text), id: i, fresh: i === renamed || !saved.includes(text), hint: keep.includes(text), own: !saved.includes(text) && !keep.includes(text) }));
  const parts = lines.map(text => { const both = split(text); return cols === 'kho' ? { kho: text } : cols === 'den' ? { den: text } : both; });
  const { block, rows: all } = placeNames(grid, start, parts, { make: () => ({ kho: '', den: '', fresh: true, own: true, id: 'mới' }), keep: row => !row.fresh || row.hint, saved: row => saved.includes(rows[row.id]) });
  assert.ok(block.every((row, k) => row === all[all.indexOf(block[0]) + k]), 'khối vừa dán đứng liền nhau');
  assert.equal(new Set(all).size, all.length, 'không hàng nào có hai chỗ');
  return { all: all.map(show), ids: block.map(row => row.id), other: all.filter(row => !row.own).map(show) };
}
test('dán nơi đi: khối vừa dán liền nhau đúng thứ tự, nơi đã có dời cả hàng, dòng trống và nơi lặp lại mỗi dòng một hàng', () => {
  assert.deepEqual(place(['A', 'B', 'C', ''], 3, ['C', 'X', 'A'], { saved: ['A', 'B', 'C'] }), { all: ['B', 'C', 'X', 'A'], ids: [2, 'mới', 0], other: ['B'] });
  assert.deepEqual(place(['A', 'B'], 0, ['B', '', 'B', 'X'], { keep: ['A', 'B'] }), { all: ['B', '', 'B', 'X', 'A'], ids: [1, 'mới', 'mới', 'mới'], other: ['A'] });
  assert.deepEqual(place(['A', ''], 1, ['X', '', 'A'], { saved: ['A'] }).all, ['X', '', 'A'], 'dòng trống nằm quá cuối bảng');
  assert.deepEqual(place(['A', 'B', 'C'], 1, ['a ', ' x'], { keep: ['A', 'B', 'C'] }).all, ['A', 'X', 'B', 'C'], 'so tên như server: không phân biệt hoa thường, khoảng trắng');
});
test('dán nơi đi đè lên tên cũ: tên người vừa dán mà chưa có giá thì mất như Excel, nơi đã có giá hay máy điền sẵn thì xuống dưới', () => {
  assert.deepEqual(place(['A', 'SAI', 'C'], 0, ['A', 'B', 'C']), { all: ['A', 'B', 'C'], ids: [0, 'mới', 2], other: [] });
  assert.deepEqual(place(['A', 'B', 'C'], 0, ['X', 'Y', 'Z'], { saved: ['B'], keep: ['C'] }), { all: ['X', 'Y', 'Z', 'B', 'C'], ids: ['mới', 'mới', 'mới'], other: ['B', 'C'] });
});
test('sửa hai tên ở giữa danh sách vừa dán: phần dưới vẫn liền với khối, nơi bị đè mà còn giữ thì xuống sau cùng', () => {
  assert.deepEqual(place(['A', 'B', 'C', 'D', 'E'], 1, ['X', 'Y'], { keep: ['B', 'E'] }), { all: ['A', 'X', 'Y', 'D', 'B', 'E'], ids: ['mới', 'mới'], other: ['B', 'E'] });
});
test('dán nơi đi mà không dán nơi đến: cả hàng dời theo tên; nơi có nhiều nơi đến thì hàng không đổi tên còn nguyên, chỗ không chắc để trống', () => {
  assert.deepEqual(place(['A>1', 'B>2'], 0, ['A', 'X'], { saved: ['A>1', 'B>2'] }), { all: ['A>1', 'X', 'B>2'], ids: [0, 'mới'], other: ['B>2'] });
  assert.deepEqual(place(['A>1', 'B>2'], 0, ['B', 'A'], { saved: ['A>1', 'B>2'] }), { all: ['B>2', 'A>1'], ids: [1, 0], other: [] });
  assert.deepEqual(place(['A>1', 'A>2'], 0, ['A', 'A'], { saved: ['A>1', 'A>2'] }), { all: ['A>1', 'A>2'], ids: [0, 1], other: [] });
  assert.deepEqual(place(['A>1', 'A>2', 'B>3', ''], 0, ['X', 'A', 'A', 'B']), { all: ['X', 'A>1', 'A>2', 'B>3'], ids: ['mới', 0, 1, 2], other: [] }, 'đủ số dòng thì dò theo thứ tự');
  assert.deepEqual(place(['A>1', 'B'], 0, ['A', 'A'], { saved: ['A>1', 'B'] }).all, ['A>1', 'A', 'B']);
  assert.deepEqual(place(['A>1', ''], 1, ['A', 'A'], { saved: ['A>1'] }).all, ['A>1', 'A', 'A'], 'dán hai dòng mà chỉ có một: không biết dòng nào');
  assert.deepEqual(place(['A>1', 'A>2', ''], 2, ['A'], { saved: ['A>1', 'A>2'] }).all, ['A>1', 'A>2', 'A'], 'không biết nơi đến nào thì không đoán');
});
test('sửa một tên sai: nơi đến của dòng đó và các dòng khác còn nguyên; hàng tên sai đã có giá thì ở lại dưới và được nêu tên', () => {
  assert.deepEqual(place(['K>1', 'X>1', 'K>3', 'Y'], 1, ['N', 'K', 'Z'], { saved: ['K>1'] }), { all: ['K>1', 'N>1', 'K>3', 'Z'], ids: ['mới', 2, 'mới'], other: ['K>1'] });
  assert.deepEqual(place(['X>1', 'X>2'], 0, ['N', 'X']).all, ['N', 'X>2'], 'tên cũ còn trong danh sách thì N không phải bản sửa của nó');
  const row = (kho, id, priced) => ({ kho, den: '', id, priced, fresh: true, own: true });
  const { rows, pushed } = placeNames([row('SAI', 0, true), row('B', 1, true), row('C', 2, false)], 0, [{ kho: 'A' }, { kho: 'B' }, { kho: 'D' }],
    { make: () => ({ kho: '', den: '' }), keep: item => item.priced, saved: () => false });
  assert.deepEqual([rows.map(item => item.kho), pushed.map(item => item.kho)], [['A', 'B', 'D', 'SAI'], ['SAI']]);
});
test('hàng không được dời (clash) thì thành hai hàng cùng tên, không hàng nào mất', () => {
  const rows = ['A', 'B', 'C'].map((kho, id) => ({ kho, den: '', id, hint: true, fresh: true }));
  const placed = placeNames(rows, 0, [{ kho: 'C' }], { make: () => ({ kho: '', den: '', id: 'mới' }), keep: () => true, saved: () => false, clash: row => row.id === 2 });
  assert.deepEqual(placed.rows.map(row => [row.kho, row.id]), [['C', 'mới'], ['A', 0], ['B', 1], ['C', 2]]);
});
test('dán nơi đến: tìm hàng đã có đúng cặp, chưa có thì điền vào hàng đang gõ; hàng đã lưu không bị đổi nơi đến', () => {
  assert.deepEqual(place(['A>1', 'A>2', 'A', 'A'], 2, ['2', '3'], { cols: 'den', saved: ['A>1', 'A>2'] }), { all: ['A>1', 'A>2', 'A>3'], ids: [1, 3], other: ['A>1'] });
  assert.deepEqual(place(['A', 'B>1'], 0, ['5', '6'], { cols: 'den', saved: ['B>1'] }), { all: ['A>5', 'B>6', 'B>1'], ids: [0, 'mới'], other: ['B>1'] });
  assert.deepEqual(place(['A', 'B'], 0, ['5', ''], { cols: 'den', saved: ['A'], keep: ['A'], renamed: 0 }), { all: ['A>5', 'B', 'A'], ids: ['mới', 1], other: ['A'] }, 'đang mở tên để sửa cũng là hàng đã lưu: giá các đợt cũ không sang nơi đến khác');
  assert.deepEqual(place(['A', 'B', 'C', 'D'], 0, ['5', '6'], { cols: 'den', saved: ['A', 'D'], keep: ['A'], renamed: 0 }), { all: ['A>5', 'B>6', 'C', 'A', 'D'], ids: ['mới', 1], other: ['A', 'D'] }, 'ô nơi đến cuối trống: hàng bị đè xuống sau hàng cuối của khối, không chen vào giữa');
  assert.deepEqual(place(['A>1', 'A>2'], 0, ['2', '1'], { cols: 'den' }), { all: ['A>2', 'A>1'], ids: [1, 0], other: [] });
  assert.deepEqual(place(['A>1', 'A>2', ''], 2, ['A>2', 'A>7', 'A>1'], { cols: 'both', saved: ['A>1', 'A>2'] }), { all: ['A>2', 'A>7', 'A>1'], ids: [1, 'mới', 0], other: [] });
});
test('ngày gõ hay dán: ngày/tháng/năm, ngày không có thật thì không nhận', () => {
  assert.deepEqual(['1/9/2026', ' 09-10-2026 ', '31/02/2026', '2026-09-01', '', null].map(isoOf), ['2026-09-01', '2026-10-09', null, null, null, null]);
});
test('thứ tự và nhãn của các đợt', () => {
  const period = (uid, from, to) => ({ uid, from, to }), dmy = iso => iso.split('-').reverse().join('/');
  assert.deepEqual([period(1, '01/12/2026', ''), period(2, 'gõ dở', ''), period(3, '01/10/2026', '30/11/2026'), period(4, '01/10/2026', '')].sort(byDate).map(item => item.uid), [3, 4, 1, 2]);
  assert.deepEqual([period(1, '01/12/2026', ''), period(1, '21/11/2026', '30/11/2026'), period(1, '01/02/2025', '28/02/2025'), period(1, '', '')].map(item => labelOf(item, '2026', dmy)),
    ['từ 01/12', '21/11 – 30/11', '01/02 – 28/02/2025', 'chưa có ngày']);
});
test('trạng thái của đợt theo ngày hôm nay', () => {
  const at = (from, to) => stateAt({ from, to }, '2026-11-15');
  assert.deepEqual([at('01/12/2026', ''), at('01/10/2026', '14/11/2026'), at('01/10/2026', '15/11/2026'), at('15/11/2026', '')], ['future', 'old', 'now', 'now']);
});
test('cột tên có làm dòng của một nơi đổi nơi không: tên và nơi đến, hàng ngoài khối, nơi đứng yên', () => {
  const rows = ['A>1', 'A>2', 'B', 'C'].map(text => { const [kho, den = ''] = text.split('>'); return { kho, den }; });
  const moves = (i, start, ...parts) => movesPlace(rows, start, parts, rows[i]);
  assert.deepEqual([moves(2, 0, { kho: 'X' }, { kho: 'B' }), moves(2, 2, { kho: 'B' }, { kho: 'X' }), moves(2, 2, { kho: 'X' }, { kho: 'Y' }), moves(2, 0, { kho: 'X' }, { kho: 'Y' })], [true, false, true, false]);
  assert.deepEqual([moves(3, 0, { kho: 'X' }, { kho: 'C' }), moves(0, 2, { kho: 'X' }, { kho: 'A' })], [true, true], 'hàng nằm ngoài khối đang dán');
  assert.deepEqual([moves(0, 0, { kho: 'A' }, { kho: 'A' }), moves(1, 0, { kho: 'A' }, { kho: 'A' })], [false, false]);
  assert.deepEqual([moves(0, 0, { kho: 'A', den: '2' }, { kho: 'A', den: '1' }), moves(0, 0, { kho: 'A', den: '1' }, { kho: 'A', den: '2' }), moves(0, 0, { den: '2' }, { den: '1' })], [true, false, true]);
});
test('dán nơi đến: hàng còn thiếu nơi đến nhận nơi đến của chính dòng nó, dòng khác không lấy; đổi chỗ các cặp đã có thì dò theo cặp', () => {
  const dens = (rows, list, saved = []) => { const { block } = placeNames(rows, 0, list.map(den => ({ den })), { make: () => ({ kho: '', den: '', id: 'mới' }), keep: () => true, saved: row => saved.includes(row.id) }); return block.map(row => [`${row.kho}>${row.den}`, row.id]); };
  const own = (...list) => list.map((text, id) => { const [kho, den] = text.split('>'); return { kho, den, id, fresh: true, own: true }; });
  assert.deepEqual(dens(own('A>', 'A>', 'B>'), ['1', '', '2']), [['A>1', 0], ['A>', 1], ['B>2', 2]]);
  assert.deepEqual(dens(own('A>', 'A>', 'A>'), ['', '1', '']), [['A>', 0], ['A>1', 1], ['A>', 2]]);
  assert.deepEqual(dens(own('A>', 'A>1'), ['1', '']), [['A>1', 1], ['A>', 0]]);
  assert.deepEqual(dens(own('A>', 'B>', 'A>1'), ['1', '2'], [2]), [['A>1', 2], ['B>2', 1]], 'cặp đã lưu ở ngoài khối thì dùng hàng đó');
  assert.deepEqual(dens(own('A>', 'A>2'), ['1', '']), [['A>1', 0], ['A>', 1]], 'dòng xin nơi đến trống không lấy hàng đang chờ của dòng trên');
  const both = placeNames(own('A>', 'B>'), 0, [{ kho: 'A', den: '1' }, { kho: 'C', den: '2' }], { make: () => ({ kho: '', den: '', id: 'mới' }), keep: () => true, saved: () => false });
  assert.deepEqual(both.rows.map(row => [`${row.kho}>${row.den}`, row.id]), [['A>1', 0], ['C>2', 'mới'], ['B>', 1]], 'tên kèm nơi đến: còn đúng tên thì điền vào chính hàng đó, tên khác thì hàng mới');
  const above = own('A>', 'B>', 'A>');   // hàng trên khối trùng tên với hàng trong khối
  assert.deepEqual(placeNames(above, 1, [{ den: '2' }, { den: '' }], { make: () => ({}), keep: () => true, saved: () => false }).block.map(row => row.id), [1, 2], 'hàng đứng sẵn ở dòng đó được trước');
  assert.deepEqual(dens(own('A>', 'B>'), ['1', '2'], [0]), [['A>1', 'mới'], ['B>2', 1]], 'hàng đã lưu không đổi nơi đến');
});
// Hàng viết "tên>nơi đến=giá"; saved: hàng đã lưu, laid: ô vừa dán giá riêng và giá trước đó, unsaved: ô có giá chưa lưu.
test('giá nào của nơi nào khi dán cột tên: chỉ hàng chưa có tên và nơi máy điền sẵn đưa giá theo dòng; dán kèm giá thì không chặn hàng ở chỗ khác lên', () => {
  const run = (list, parts, { saved = [], laid = [], unsaved = [] }) => {
    let id = 100;
    const rows = list.map((text, i) => { const [name, khach] = text.split('='), [kho, den = ''] = name.split('>'); return { id: i, kho, den, khach, fresh: !saved.includes(i), own: !saved.includes(i) }; });
    const marks = new Map(laid.map(([i, value]) => [`${i}`, value]));
    const placed = pasteNames(rows, 0, parts, { tiers: ['khach'], showDen: parts.some(part => 'den' in part) || list.some(text => text.includes('>')), saved: row => saved.includes(row.id), keep: row => Boolean(row.khach),
      make: () => ({ id: id += 1, kho: '', den: '', khach: '', own: true, fresh: true }), laid: marks, key: row => `${row.id}`, get: row => row.khach, set: (row, tier, value) => { row.khach = value; }, unsaved: row => unsaved.includes(row.id) });
    return placed.unsure ?? { rows: placed.rows.map(row => `${row.kho}${row.den && `>${row.den}`}=${row.khach}`), marks: [...marks.keys()] };
  };
  assert.deepEqual(run(['=5', 'K=9'], [{ kho: 'K', khach: '7' }], { saved: [1], unsaved: [1] }).rows, ['K=5'], 'kèm giá: K ở dưới lên, một hàng; giá dán kèm (7) ghi đè ngay sau đó');
  assert.deepEqual(run(['=5', 'K=9'], [{ kho: 'K' }], { saved: [1], unsaved: [1] }).rows, ['K=5', 'K=9'], 'không kèm giá: hai hàng, không đè giá nào');
  assert.deepEqual(run(['K=2', 'Q=9'], [{ kho: 'Q', khach: '' }, { kho: 'K', khach: '5' }], { saved: [0, 1], laid: [['0', '100']], unsaved: [0, 1] }).rows, ['Q=9', 'K=100'], 'giá dán riêng ở nơi đã lưu không sang dòng khác');
  assert.equal(run(['K=2'], [{ kho: 'M' }], { saved: [0], laid: [['0', '100']] }), 'khach');
  assert.deepEqual(run(['>1=5'], [{ kho: 'M', den: '2' }], {}).rows, ['M>2=5'], 'dán cả nơi đến thì theo nơi đến vừa dán, không theo nơi đến đang đứng đó');
  assert.deepEqual(run(['=5', 'K>1=100'], [{ kho: 'K' }], { saved: [1] }), { rows: ['K>1=5'], marks: ['1'] }, 'nơi đã lưu nhận giá theo dòng: chưa rõ cho tới khi dán nơi đến');
});

test('mở cột Nơi đến: chỉ ô có giá đã đổi thành chưa rõ; ô đang chưa rõ sẵn thì nhớ giá đứng ngay trước lúc dán, không phải giá lúc mở bảng', () => {
  const laid = new Map([['K', '5']]);
  unsettle(['K', 'Q', 'H'], { tiers: ['khach'], laid, key: row => row, was: () => '100', changed: row => row !== 'H' });
  assert.deepEqual([...laid], [['K', '5'], ['Q', '100']]);
});
