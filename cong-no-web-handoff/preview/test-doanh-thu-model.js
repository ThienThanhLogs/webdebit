const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('./doanh-thu-model.js');

// DOANH-THU-01: dữ liệu giả cùng dạng GET /api/v7/revenue.
const row = (customer_id, month, goods, route, conts, amount, unpriced = 0) => ({ customer_id, month: `2026-${month}`, goods, route, conts, unpriced, amount_vnd: String(amount) });
const BODY = { books: { 1: 'Mẫu An', 2: 'Mẫu Bình' }, rows: [
  row(1, '01', 'chuoi', 'bien', 10, 300000000), row(1, '02', 'chuoi', 'bien', 5, 150000000), row(1, '02', 'sau_tuoi', 'bo', 2, 60000000),
  row(2, '01', 'sau_tuoi', 'bien', 3, 90000000), row(2, '02', 'sau_tuoi', 'bo', 20, 100000000, 2), row(2, '02', null, null, 0, -4000000)] };
const cells = item => item.cells.slice(0, 2).map(Number);

test('ba cách xếp cho cùng một hàng Tổng, mỗi cột cộng lại bằng Tổng', () => {
  for (const metric of ['tien', 'cont']) {
    for (const by of Object.keys(M.VIEWS)) {
      const view = M.table(BODY, { by, metric });
      assert.deepEqual(cells(view.total), metric === 'cont' ? [13, 27] : [390000000, 306000000]);
      for (const m of M.MONTHS) assert.equal(view.lines.reduce((sum, item) => sum + item.cells[m], 0n), view.total.cells[m], `${metric} ${by} T${m + 1}`);
      assert.deepEqual([Number(view.revenue), Number(view.conts)], [696000000, 40], 'dòng tóm tắt không đổi theo cách xếp');
    }
  }
});

test('hàng con cộng lại bằng hàng mẹ; chỉ một phần thì không có gì để mở', () => {
  const view = M.table(BODY);
  assert.deepEqual(view.lines.map(item => [item.label, cells(item), item.subs.map(sub => [sub.label, cells(sub)])]), [
    ['Chuối', [300000000, 150000000], []],
    ['Sầu riêng tươi', [90000000, 160000000], [['Đường biển', [90000000, 0]], ['Đường bộ', [0, 160000000]]]],
    ['Khoản không theo cont', [0, -4000000], []]]);
});

test('xếp theo khách: nhiều tiền đứng trước, tiền không gắn cont nằm trong khách đó', () => {
  const [first, second] = M.table(BODY, { by: 'khach' }).lines;
  assert.deepEqual([first.label, first.subs.map(sub => sub.label)], ['Mẫu An', ['Chuối', 'Sầu riêng tươi']]);
  assert.deepEqual([second.label, cells(second), second.subs.map(sub => sub.label)], ['Mẫu Bình', [90000000, 96000000], ['Sầu riêng tươi', 'Khoản không theo cont']]);
});

test('đếm cont thì không có hàng thuế, phí', () => {
  assert.deepEqual(M.table(BODY, { metric: 'cont' }).lines.map(item => [item.label, cells(item)]), [['Chuối', [10, 5]], ['Sầu riêng tươi', [3, 22]]]);
  assert.deepEqual(M.table(BODY, { by: 'khach', metric: 'cont' }).lines.map(item => item.label), ['Mẫu Bình', 'Mẫu An']);
});

test('tháng có từ một phần mười số cont chưa giá thì báo', () => {
  const at = (conts, unpriced) => M.table({ books: {}, rows: [row(1, '03', 'chuoi', 'bien', conts, 5, unpriced)] }).late[2];
  assert.deepEqual([at(10, 1), at(11, 1), at(10, 0)], [true, false, false]);
  const view = M.table(BODY);
  assert.deepEqual([view.unpriced.slice(0, 3), view.unpricedTotal], [[0, 2, 0], 2]);
});

test('độ đậm theo ô lớn nhất, không tính khoản không gắn cont', () => {
  assert.deepEqual([0n, 8n, 9n, 25n, 26n, 55n, 56n, 100n].map(value => M.heat(value, 100n)), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(M.heat(-5n, 100n), 0);
  assert.equal(M.table({ books: {}, rows: [row(1, '01', 'chuoi', 'bien', 1, 5), row(1, '01', null, null, 0, 900)] }).max, 5n);
});

test('làm tròn bằng số nguyên: triệu, tỷ, phần trăm', () => {
  assert.deepEqual([499999n, 500000n, -500000n, 163662400000n].map(M.millions), [0n, 1n, -1n, 163662n]);
  assert.deepEqual([163662000000n, 49999999n, 1234567890123n, -2500000000n].map(M.billions), ['163,7 tỷ', '0,0 tỷ', '1.234,6 tỷ', '-2,5 tỷ']);
  assert.deepEqual([[1n, 3n], [1n, 1000n], [0n, 5n], [5n, 0n]].map(pair => M.share(...pair)), ['33%', '<1%', '—', '—']);
});
