const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const test = require('node:test');
const { matrix, path } = require('./noi-wechat-qr.js');

// Đáp án lấy từ thư viện khác (python qrcode 8, mức M, chế độ byte, cùng kiểu phủ), không phải từ chính mã này. Lúc viết (16/12/2026)
// đã so từng ô 24 chuỗi × 8 kiểu phủ, phiên bản 1–15: không lệch ô nào.
const rowsOf = (text, mask) => matrix(text, mask).map(row => row.map(Number).join(''));

test('QR: mã nhỏ nhất khớp từng ô với thư viện khác', () => {
  assert.deepEqual(rowsOf('A', 0), ['111111100111001111111', '100000101011101000001', '101110100010001011101', '101110100100001011101', '101110101100101011101',
    '100000100010101000001', '111111101010101111111', '000000000001100000000', '101010100011000010010', '100111000100001000110', '010000101110100010001',
    '101010000110001000100', '101001101010101010101', '000000001111010101010', '111111100001011101111', '100000100101110111000', '101110101101011101101',
    '101110100000001000110', '101110101100100010001', '100000100110001000110', '111111101000101010111']);
});

test('QR: mã dài (nhiều khối, có ô phiên bản) khớp với thư viện khác', () => {
  for (const [text, mask, size, hash] of [['https://x.example/q?ma=' + 'k7'.repeat(30), 3, 37, '7a99f41deaf2d12fd416320c'],
    ['https://x.example/q?ma=' + 'k7'.repeat(90), 5, 57, 'a034d09011f178986565c41d'], ['z'.repeat(400), 6, 77, '3be1170dccbde79d79b74382']]) {
    const rows = rowsOf(text, mask);
    assert.equal(rows.length, size);
    assert.equal(createHash('sha256').update(rows.join('\n')).digest('hex').slice(0, 24), hash);
  }
});

test('QR: tự chọn một trong tám kiểu phủ; chữ lạ hay quá dài thì báo lỗi, không vẽ mã sai', () => {
  const text = 'https://x.example/q?a=1&b=2', auto = JSON.stringify(matrix(text));
  assert.equal([0, 1, 2, 3, 4, 5, 6, 7].filter(mask => JSON.stringify(matrix(text, mask)) === auto).length, 1);
  for (const bad of ['', 'có dấu', 'a b', 'z'.repeat(451)]) assert.throws(() => matrix(bad));
  assert.equal(matrix('z'.repeat(450)).length, 81);
  assert.equal(path([[true, false], [false, true]]), 'M0 0h1v1h-1zM1 1h1v1h-1z');
});
