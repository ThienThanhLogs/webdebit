const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const B = require('../../scripts/o-tien-doi-khang.js');
const F = require('./cong-no-format.js');
const SK = require('./so-khach-v7-model.js');
const GiaLa = require('./so-khach-v7-gia-la.js');
const TC = require('./thu-chi-model.js');

// Bộ chuỗi đối kháng của ô tiền (scripts/o-tien-doi-khang.js) và các hàm đọc tiền của web.
// Đáp án trong file này viết tay từ câu chữ quyết định; không dòng nào lấy kết quả của hàm đang kiểm làm đáp án.
// Cách dùng cho màn mới và bản thử: docs/kiem-thu-doi-khang.md.

test('Bộ chuỗi đủ mười sáu lớp tối thiểu của ô tiền; mỗi đáp án là chữ viết tay và có ghi căn cứ', () => {
  for (const lop of Object.keys(B.LOP)) assert.ok(B.CHUOI.some(c => c.lop === lop) || B.LUONG.some(l => l.lop === lop), `lớp "${B.LOP[lop]}" chưa có chuỗi hay luồng nào`);
  assert.equal(Object.keys(B.LOP).length, 16);
  for (const c of B.CHUOI) {
    assert.ok(c.chat === null || /^\d+$/.test(c.chat), `${B.xem(c.go)}: đáp án phải là null hoặc chuỗi chữ số`);
    assert.ok([B.QD, B.MOC].includes(c.can), `${B.xem(c.go)}: thiếu căn cứ`);
    assert.ok(c.tuyChon === null || ['space', 'unit', 'dau'].includes(c.tuyChon), `${B.xem(c.go)}: tùy chọn lạ`);
    assert.ok(B.LOP[c.lop], `${B.xem(c.go)}: lớp chưa khai`);
  }
  assert.equal(new Set(B.CHUOI.map(c => B.xem(c.go))).size, B.CHUOI.length, 'có chuỗi bị khai hai lần');
  for (const l of B.LUONG) assert.ok(l.batBien.length > 20, `luồng "${B.LOP[l.lop]}" phải nói điều phải đúng sau khi thao tác`);
});

test('GIA-DON-VI-01: bộ đọc chung trả đúng đáp án của cả bộ chuỗi; tùy chọn space và unit chỉ mở đúng các chuỗi đã khai', () => {
  for (const c of B.CHUOI) assert.equal(F.readVnd(c.go), c.chat, `readVnd(${B.xem(c.go)}) [${B.LOP[c.lop]}, ${c.can}]`);
  for (const c of B.CHUOI.filter(x => x.chat === null)) {
    const moHet = F.readVnd(c.go, { space: true, unit: true });
    if (c.tuyChon === 'space' || c.tuyChon === 'unit') assert.match(String(moHet), /^\d+$/, `${B.xem(c.go)} phải đọc được khi ô bật ${c.tuyChon}`);
    else assert.equal(moHet, null, `${B.xem(c.go)} vẫn phải bị từ chối dù ô bật cả space lẫn unit`);
  }
  assert.equal(F.readVnd('1 234 567', { space: true }), '1234567');
  assert.equal(F.readVnd('5.000.000 đ', { unit: true }), '5000000');
});

test('Ngưỡng hỏi lại và trần tiền: thử dưới một đơn vị, đúng ngưỡng, trên một đơn vị', () => {
  // GIA-DON-VI-01: hỏi khi giá nằm ngoài khoảng từ 1 triệu đến 1 tỷ; giá 0 cũng nằm ngoài khoảng.
  // Vế lệch từ 5 lần so với giá của sổ (sửa đổi 26/12/2026) kiểm ở test-so-khach-v7-gia-la.js.
  assert.deepEqual(B.bien(1000000).map(v => GiaLa.odd(v)), ['small', null, null]);
  assert.deepEqual(B.bien(1000000000).map(v => GiaLa.odd(v)), [null, null, 'large']);
  assert.equal(GiaLa.odd(0n), 'small');
  // PHIEU-WEB-01: phiếu thu dưới 100.000 đ hay trên 1 tỷ đ thì hỏi.
  assert.deepEqual(B.bien(100000).map(v => SK.receiptDoubt(v)), ['small', null, null]);
  assert.deepEqual(B.bien(1000000000).map(v => SK.receiptDoubt(v)), [null, null, 'large']);
  // SOAT-TIEN-01 (1): từ chối số vượt một nghìn tỷ; đúng một nghìn tỷ còn nhận.
  assert.deepEqual(B.bien(10n ** 12n).map(v => TC.parseAmount(v.toString())), ['999999999999', '1000000000000', null]);
  // PHIEU-TRUNG-01: nghi trùng khi cùng số tiền, ngày trả cách không quá 31 ngày; phiếu đã hủy không tính.
  const phieu = [{ pid: 'PH-1', date: '2026-11-01', amount_vnd: '5000000', voided_by_event: null }, { pid: 'PH-2', date: '2026-12-02', amount_vnd: '5000000', voided_by_event: 9 }];
  assert.deepEqual(['2026-12-01', '2026-12-02', '2026-12-03'].map(ngay => SK.nearReceipt(phieu, '5000000', ngay)?.pid ?? null), ['PH-1', 'PH-1', null], 'cách 30, 31, 32 ngày');
});

/* CÒN MỞ, chưa phải hành vi được duyệt: các hàm đọc dưới đây đọc khác bộ đọc chung (ghi nhận 22/12/2026, chờ người dùng quyết).
   Đội xe lỏng hơn (nhận chuỗi bộ đọc chung từ chối); Thu chi khắt hơn (từ chối "007"). GIA-DON-VI-01 không nêu tên Đội xe,
   nên dòng Đội xe là ĐỀ XUẤT áp cùng luật, không phải lệch quyết định. Test ghim đúng hiện trạng: lệch THÊM là đỏ (lỗi mới); lệch BỚT cũng đỏ để nhắc xóa dòng ở đây. Sửa code web không nằm trong việc này. */
const LECH_DA_BIET = {
  'Thu chi, ô Số đúng': ['007'],
  'Đội xe, ô tiền': ['1.234,567', '1,234.567', '12 34 567', '1 2 3', '0.000', '0.123.456'],
};

test('Hàm đọc tiền của web: chỗ lệch với bộ chuỗi đúng bằng danh sách CÒN MỞ đã biết, không thêm không bớt', () => {
  const thay = {};
  for (const h of B.hamDocCuaWeb()) { const lech = B.soi(h.doc, h).map(l => l.go).sort(); if (lech.length) thay[h.ten] = lech; }
  assert.deepEqual(thay, Object.fromEntries(Object.entries(LECH_DA_BIET).map(([ten, l]) => [ten, [...l].sort()])));
  // Hàm soi phải biết đỏ: một bộ đọc tự bỏ dấu rồi ghép số (kiểu bản thử 22/12/2026) bị nêu đúng hai lỗi gốc.
  const cau = s => { const x = String(s ?? '').replace(/\s/g, ''); return /^\d+$/.test(x) || /^\d{1,3}([.,]\d{3})+$/.test(x) ? { v: BigInt(x.replace(/[.,]/g, '')) } : { loi: true }; };
  const bat = B.soi(cau).filter(l => l.kieu === 'NHẬN CHUỖI PHẢI TỪ CHỐI').map(l => l.go);
  assert.ok(bat.includes('1.234,567') && bat.includes('12 34 567'), bat.join(' | '));
  assert.deepEqual(B.soi(s => (String(s ?? '').trim() === '' ? { v: 0n } : { loi: true })).filter(l => l.kieu === 'TRỐNG THÀNH SỐ').length, 5, 'bỏ trống mà đọc thành 0 phải bị nêu ở cả năm chuỗi trống');
});

test('Code web không tự viết biểu thức nhóm nghìn nhận lẫn chấm với phẩy, ngoài chỗ CÒN MỞ đã biết', () => {
  // Dấu hiệu của lỗi "1.234,567 đọc thành 1234567": nhóm ([.,]\d{3}) lặp lại mà không buộc cùng một loại dấu. Đọc tiền thì gọi CongNoFormat.readVnd.
  const DAU_HIEU = /\(\[(?:\.,|,\.)\](?:\\d|\[0-9\])\{3\}\)[+*]/;
  const co = fs.readdirSync(__dirname).filter(f => f.endsWith('.js') && !f.startsWith('test-') && f !== 'so-khach-v7-pack.js' && DAU_HIEU.test(fs.readFileSync(path.join(__dirname, f), 'utf8')));
  assert.deepEqual(co, ['doi-xe-model.js']);
});
