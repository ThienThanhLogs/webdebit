// CHUAN-GIAO-DIEN-01: một API ô tiền cho mọi màn (money, moneyClass, moneyHtml của cong-no-format.js). Số trong file là số bịa.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const F = require('./cong-no-format.js');

test('money: ô chưa có số là "—", không bao giờ thành 0, không kèm đ hay dấu', () => {
  for (const blank of [null, undefined, '']) {
    assert.equal(F.money(blank), '—');
    assert.equal(F.money(blank, { unit: true, sign: true, paren: true }), '—');
    assert.equal(F.amountOrNull(blank), null);
  }
  assert.equal(F.BLANK, '—');
  assert.notEqual(F.money(null), F.money('0'), 'trống và 0 phải khác nhau trên màn');
});

test('money: số 0 là "0"; số dương nhóm nghìn bằng dấu chấm; số âm dùng dấu trừ U+2212 sát số', () => {
  assert.equal(F.money('0'), '0');
  assert.equal(F.money('0', { unit: true }), '0 đ');
  assert.equal(F.money('4321000'), '4.321.000');
  assert.equal(F.money(4321000n, { unit: true }), '4.321.000 đ');
  assert.equal(F.money('-4321000'), '−4.321.000');
  assert.equal(F.money('-4321000', { unit: true }), '−4.321.000 đ');
  assert.equal(F.MINUS, '−');
  assert.equal(F.money('4321000', { unit: true }), F.full('4321000'), 'cùng chữ với full() đang dùng');
  assert.equal(F.money('-4321000', { unit: true }), F.full('-4321000'));
});

test('money: giữ VND nguyên chính xác ở số lớn hơn 2^53, không qua số thực', () => {
  assert.equal(F.money('9007199254740993'), '9.007.199.254.740.993');
  assert.equal(F.money('-1000000000000'), '−1.000.000.000.000');
  assert.equal(F.amountOrNull('9007199254740993'), 9007199254740993n);
});

test('money: từ chối số lẻ, số kiểu Number và chữ, không đoán', () => {
  for (const bad of ['1.5', '1,000', ' 12', 'abc', 12, 0, NaN, false]) assert.throws(() => F.money(bad), /không hợp lệ/, String(bad));
});

test('money: dấu + chỉ khi khai sign (khoản cộng thêm, khoản lệch); số 0 và số âm không có +', () => {
  assert.equal(F.money('1200', { sign: true }), '+1.200');
  assert.equal(F.money('-300', { sign: true }), '−300');
  assert.equal(F.money('0', { sign: true }), '0');
  assert.equal(F.money('1200'), '1.200');
  assert.equal(F.money('1200', { sign: true, unit: true }), '+1.200 đ');
});

test('money: paren ghi số âm trong ngoặc cho ma trận Nợ tháng, số dương không đổi', () => {
  assert.equal(F.money('-20000', { paren: true }), '(20.000)');
  assert.equal(F.money('20000', { paren: true }), '20.000');
  assert.equal(F.money('-20000', { paren: true, unit: true }), '(20.000) đ');
});

test('money: zeroDash hiện số 0 bằng gạch cho màn đang quen kiểu đó; ô vẫn mang lớp số 0 và đọc lên là 0', () => {
  assert.equal(F.money('0', { zeroDash: true }), '—');
  assert.equal(F.money('0', { zeroDash: true, unit: true, sign: true }), '—');
  assert.equal(F.money('20000', { zeroDash: true }), '20.000');
  assert.equal(F.moneyHtml('0', { tag: 'td', zeroDash: true }), '<td class="cn-money is-zero"><span class="cn-sr">0</span><span aria-hidden="true">—</span></td>');
  assert.equal(F.moneyHtml(null, { tag: 'td', zeroDash: true }), F.moneyHtml(null, { tag: 'td' }));
});

test('moneyClass: trống, 0, âm, chưa tính mỗi thứ một lớp; số dương thường không thêm lớp', () => {
  assert.equal(F.moneyClass('4321000'), 'cn-money');
  assert.equal(F.moneyClass(null), 'cn-money is-blank');
  assert.equal(F.moneyClass(''), 'cn-money is-blank');
  assert.equal(F.moneyClass('0'), 'cn-money is-zero');
  assert.equal(F.moneyClass('-5'), 'cn-money is-negative');
  assert.equal(F.moneyClass('315000', { pending: true }), 'cn-money is-pending');
  assert.equal(F.moneyClass('0', { pending: true }), 'cn-money is-pending');
  assert.equal(F.moneyClass(null, { pending: true }), 'cn-money is-blank', 'chưa có số thì không có gì để đề xuất');
});

test('moneyHtml: thẻ bọc, lớp thêm của trang, chữ đã thoát ký tự', () => {
  assert.equal(F.moneyHtml('4321000'), '<span class="cn-money">4.321.000</span>');
  assert.equal(F.moneyHtml('4321000', { tag: 'td', unit: true }), '<td class="cn-money">4.321.000 đ</td>');
  assert.equal(F.moneyHtml('-4321000', { tag: 'td', cls: 'is-key' }), '<td class="cn-money is-negative is-key">−4.321.000</td>');
  assert.equal(F.moneyHtml('0', { tag: 'b' }), '<b class="cn-money is-zero">0</b>');
  assert.equal(F.moneyHtml('1', { cls: 'a"b' }), '<span class="cn-money a&quot;b">1</span>');
  assert.throws(() => F.moneyHtml('1', { tag: 'td onclick=x' }), /không hợp lệ/);
});

test('moneyHtml: ô trống và khoản chưa tính có chữ cho trình đọc màn hình; khoản chưa tính không bao giờ có dấu +', () => {
  assert.equal(F.moneyHtml(null, { tag: 'td' }), '<td class="cn-money is-blank"><span class="cn-sr">chưa có số</span><span aria-hidden="true">—</span></td>');
  assert.equal(F.moneyHtml('315000', { pending: true }), '<span class="cn-money is-pending"><span class="cn-sr">chưa tính </span>315.000</span>');
  assert.equal(F.moneyHtml('315000', { pending: true, sign: true }), F.moneyHtml('315000', { pending: true }));
  assert.equal(F.moneyHtml('315000', { sign: true }), '<span class="cn-money">+315.000</span>');
});
