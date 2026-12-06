const assert = require('node:assert/strict');
const test = require('node:test');

// Phần nghĩ của trang Hỏi đáp (hoi-dap-nghi.js): xếp bước tra và đoạn nghĩ thành các dòng. Dữ liệu giả.
const nghi = require('./hoi-dap-nghi.js');

test('Đoạn nghĩ đứng trước bước thứ `sau`; đoạn liền nhau gộp một khối, bước trùng tên liền nhau gộp ×N', () => {
  assert.deepEqual(nghi.rows(['tim_khach', 'no_khach', 'no_khach'], [
    { sau: 0, chu: 'Tìm sổ.' }, { sau: 0, chu: 'Cần mã sổ.' }, { sau: 1, chu: 'Xem nợ.' }, { sau: 3, chu: 'Đủ rồi.' },
  ]), [
    { loai: 'nghi', chu: 'Tìm sổ.\n\nCần mã sổ.' },
    { loai: 'buoc', ten: 'tim_khach', lan: 1 },
    { loai: 'nghi', chu: 'Xem nợ.' },
    { loai: 'buoc', ten: 'no_khach', lan: 2 },
    { loai: 'nghi', chu: 'Đủ rồi.' },
  ]);
});

test('Bước trùng tên không gộp qua một khối nghĩ', () => {
  assert.deepEqual(nghi.rows(['no_khach', 'no_khach'], [{ sau: 1, chu: 'Xem tháng khác.' }]), [
    { loai: 'buoc', ten: 'no_khach', lan: 1 },
    { loai: 'nghi', chu: 'Xem tháng khác.' },
    { loai: 'buoc', ten: 'no_khach', lan: 1 },
  ]);
});

test('Không bước, không nghĩ, chỉ nghĩ; đoạn có `sau` lớn hơn số bước đứng cuối', () => {
  assert.deepEqual(nghi.rows([], []), []);
  assert.deepEqual(nghi.rows(['tim_khach'], []), [{ loai: 'buoc', ten: 'tim_khach', lan: 1 }]);
  assert.deepEqual(nghi.rows([], [{ sau: 0, chu: 'Chỉ nghĩ.' }]), [{ loai: 'nghi', chu: 'Chỉ nghĩ.' }]);
  assert.deepEqual(nghi.rows(['tim_khach'], [{ sau: 5, chu: 'Sau cùng.' }]).at(-1), { loai: 'nghi', chu: 'Sau cùng.' });
});

test('rows không sửa danh sách đầu vào (trang giữ đoạn nghĩ trong phiên)', () => {
  const thinks = [{ sau: 0, chu: 'A.' }, { sau: 0, chu: 'B.' }];
  nghi.rows([], thinks);
  assert.deepEqual(thinks, [{ sau: 0, chu: 'A.' }, { sau: 0, chu: 'B.' }]);
});

test('masked: có dấu che thì trang ghi chú số được che', () => {
  assert.equal(nghi.MASK, '•••');
  assert.equal(nghi.masked([{ sau: 0, chu: 'Tìm sổ.' }, { sau: 1, chu: 'Nợ ••• đ.' }]), true);
  assert.equal(nghi.masked([{ sau: 0, chu: 'Tìm sổ.' }]), false);
  assert.equal(nghi.masked([]), false);
});
