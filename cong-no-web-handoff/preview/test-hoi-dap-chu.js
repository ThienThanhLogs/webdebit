/* Tách chữ câu trả lời và câu gợi ý của ô chat Hỏi đáp (HOI-WEB-01 mục 8). Hàm thuần, không cần trình duyệt. Dữ liệu giả. */
const assert = require('node:assert/strict');
const test = require('node:test');
const { phanTich, goiY, gio, ngay, ngaySo } = require('./hoi-dap-chu.js');

const plain = blocks => blocks.map(block => (block.loai === 'p'
  ? ['p', block.doan.map(piece => piece.chu).join(''), block.cach]
  : [block.loai, block.muc.map(item => [item.so, item.doan.map(piece => piece.chu).join('')]), block.cach]));
const bold = text => phanTich(text).flatMap(block => (block.doan ? [block.doan] : block.muc.map(item => item.doan)))
  .flat().filter(piece => piece.dam).map(piece => [piece.chu, piece.tien]);

test('phanTich: mỗi dòng một đoạn; dòng số liền nhau thành danh sách giữ số bot viết; dòng trống tạo khoảng', () => {
  assert.deepEqual(plain(phanTich('Ba khách:\n1. A\n2) B\n4. C\n\n- x\n• y\n\nHết.')), [
    ['p', 'Ba khách:', false],
    ['ol', [[1, 'A'], [2, 'B'], [4, 'C']], false],
    ['ul', [[undefined, 'x'], [undefined, 'y']], true],
    ['p', 'Hết.', true],
  ]);
  // Dòng trống giữa hai mục số: hai danh sách, danh sách sau cách ra.
  assert.deepEqual(plain(phanTich('1. A\n\n2. B')), [['ol', [[1, 'A']], false], ['ol', [[2, 'B']], true]]);
  assert.deepEqual(phanTich(''), []);
  assert.deepEqual(phanTich(null), []);
  assert.deepEqual(plain(phanTich('a\r\nb')), [['p', 'a', false], ['p', 'b', false]]);
});

test('phanTich: số tiền in đậm (đánh dấu tien), **…** in đậm bỏ dấu sao; số không phải tiền để nguyên', () => {
  assert.deepEqual(bold('Còn nợ 12.500.000 đ, đã trả 0 đ và -1.000 đ; ghi 1.000 đồng.'),
    [['12.500.000 đ', true], ['0 đ', true], ['-1.000 đ', true], ['1.000 đồng', true]]);
  assert.deepEqual(bold('Tháng 12/2026 đã thu 14 phiếu, 2026 đơn'), []);   // "2026 đã", "2026 đơn": chữ đ của từ khác, không phải tiền
  assert.deepEqual(bold('Cả hai **đã quá hạn** rồi'), [['đã quá hạn', false]]);
  assert.deepEqual(bold('**Tổng: 3.000 đ**'), [['Tổng: 3.000 đ', false]]);
  // Dòng mục số bắt đầu bằng số tiền không bị hiểu nhầm là số thứ tự.
  assert.deepEqual(plain(phanTich('12.500.000 đ là tổng')), [['p', '12.500.000 đ là tổng', false]]);
});

test('phanTich: chữ có thẻ HTML giữ nguyên là chữ', () => {
  assert.deepEqual(plain(phanTich('<img src=x onerror="alert(1)"> <b>đậm</b>')), [['p', '<img src=x onerror="alert(1)"> <b>đậm</b>', false]]);
});

test('goiY: theo trang; trang có tên khách thì câu ghi rõ tên; trang khác dùng câu chung', () => {
  assert.deepEqual(goiY('so-khach-v7-live', ' Khách Thử '), ['Khách Thử còn nợ bao nhiêu, quá hạn bao nhiêu?',
    'Khách Thử trả tiền lần cuối khi nào?', 'Khách Thử hứa trả khi nào?']);
  assert.equal(goiY('bang-thu', '')[0], 'Hôm nay thu được bao nhiêu tiền?');
  assert.equal(goiY('bao-cao-thang')[0], 'Tháng này bao nhiêu chuyến theo booking, Sheet và web?');
  assert.deepEqual(goiY('dashboard-v7'), goiY('cong-no-theo-thang'));
  assert.deepEqual(goiY('khong-co', ''), ['Khách nào đang nợ nhiều nhất?', 'Tháng này thu được bao nhiêu tiền?', 'Bao nhiêu khách đang quá hạn?']);
});

test('gio: giờ:phút theo giờ Việt Nam; không có thời điểm thì rỗng', () => {
  assert.equal(gio(Date.UTC(2026, 11, 4, 2, 5)), '09:05');
  assert.equal(gio(undefined), '');
});

test('ngay, ngaySo: ngày theo giờ Việt Nam (cuộc hỏi đã lưu); 23:30 giờ UTC đã là hôm sau ở Việt Nam', () => {
  assert.equal(ngay(Date.UTC(2026, 11, 4, 2, 5)), '04/12/2026');
  assert.equal(ngay(Date.UTC(2026, 11, 4, 17, 30)), '05/12/2026');   // 0:30 sáng 5/12 giờ Việt Nam
  assert.equal(ngay(undefined), '');
  assert.equal(ngaySo(Date.UTC(2026, 11, 4, 17, 30)) - ngaySo(Date.UTC(2026, 11, 4, 2, 5)), 1);
  assert.equal(ngaySo(Date.UTC(2026, 11, 4, 16, 59)), ngaySo(Date.UTC(2026, 11, 4, 2, 5)));   // 23:59 vẫn cùng ngày
});
