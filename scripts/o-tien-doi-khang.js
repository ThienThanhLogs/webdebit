'use strict';
// Bộ chuỗi đối kháng cho MỌI ô nhập tiền, và lệnh soi các hàm đọc tiền của web bằng bộ chuỗi đó.
//
//   node scripts/o-tien-doi-khang.js           in bảng: hàm đọc nào nhận chuỗi phải từ chối, hàm nào đọc ra số khác
//
// Vì sao có file này: ngày 22/12/2026 bản thử Sổ khách tự viết lại bộ đọc tiền, đọc "1.234,567" và "12 34 567" thành một triệu hai;
// phép kiểm lúc đó chỉ thử các chuỗi người viết nghĩ ra nên vẫn xanh (docs/design-lessons.md, bài BH-01, BH-02).
// Đáp án ở đây viết tay từ câu chữ của quyết định, KHÔNG lấy từ kết quả của hàm đang kiểm. Cách dùng: docs/kiem-thu-doi-khang.md.
// Chỉ đọc: không gọi mạng, không ghi sổ, không sửa code web.
const path = require('node:path');

/* Căn cứ của đáp án.
   QD : suy được từ câu chữ GIA-DON-VI-01 ("chỉ chữ số hoặc nhóm ngăn nghìn đều; số lẻ bị từ chối; không bỏ dấu rồi đọc thành số khác")
        và luật chung "NULL/blank không phải 0" (AGENTS.md).
   MOC: quyết định không nói tới. Đáp án là hành vi web đang có test, giữ làm mốc hồi quy; đổi thì cần người chốt, không phải luật.
   Phạm vi: GIA-DON-VI-01 nêu tên ô gõ tiền của Thu chi, Chat Zalo và Sổ khách. Ô của màn khác khai `ngoaiQD` (hiện có Đội xe): chỗ lệch ở đó
   là ĐỀ XUẤT áp cùng luật, chờ người dùng chốt, chưa phải lệch quyết định. */
const QD = 'QD', MOC = 'MOC';

/** Mười sáu lớp tối thiểu của một ô tiền. Mười ba lớp đầu là chuỗi gõ, ba lớp cuối là cách thao tác (xem LUONG). */
const LOP = {
  null: 'NULL', trong: 'Bỏ trống', khong: 'Số 0', am: 'Số âm', lon: 'Rất lớn', quaTran: 'Vượt giới hạn', dungTran: 'Đúng giới hạn', duoiTran: 'Dưới giới hạn một đơn vị',
  dau: 'Dấu chấm, dấu phẩy', lanDau: 'Dấu phân cách không nhất quán', khoangTrang: 'Khoảng trắng bất thường', donVi: 'Chuỗi có đơn vị', dan: 'Dán từ Excel hoặc Sheet',
  goNhanh: 'Gõ nhanh, xóa và gõ lại', suaSauHoi: 'Sửa số sau khi đã xác nhận cảnh báo', guiLai: 'Gửi lại, bấm nhiều lần',
};

/** [chuỗi gõ, lớp, đáp án của bộ đọc chặt (chuỗi chữ số là đọc được, null là phải từ chối), căn cứ, tùy chọn hợp lệ nếu có].
    Tùy chọn: 'space' = ô khai nhận khoảng trắng ngăn nghìn đều; 'unit' = ô khai nhận đuôi đ, ₫, VND; 'dau' = ô khai nhận dấu cộng trừ. */
const CHUOI = [
  [null, 'null', null, QD], [undefined, 'null', null, QD],
  ['', 'trong', null, QD], ['   ', 'trong', null, QD], ['\t', 'trong', null, QD],
  ['0', 'khong', '0', QD], ['00', 'khong', '00', QD], ['0.000', 'khong', null, MOC],
  ['-5000000', 'am', null, QD, 'dau'], ['\u22125000000', 'am', null, QD, 'dau'], ['-5.000.000', 'am', null, QD, 'dau'], ['(5.000.000)', 'am', null, QD], ['+5000000', 'am', null, QD, 'dau'],
  ['123456789012345678901234567890', 'lon', '123456789012345678901234567890', QD],
  ['1000000000001', 'quaTran', '1000000000001', QD], ['1000000000000', 'dungTran', '1000000000000', QD], ['999999999999', 'duoiTran', '999999999999', QD],
  ['45', 'dau', '45', QD], ['38500000', 'dau', '38500000', QD], ['38.500.000', 'dau', '38500000', QD], ['38,500,000', 'dau', '38500000', QD], ['1.500', 'dau', '1500', QD], ['007', 'dau', '007', QD],
  ['1.234,567', 'lanDau', null, QD], ['1,234.567', 'lanDau', null, QD], ['45.000.000,50', 'lanDau', null, QD], ['45,000,000.50', 'lanDau', null, QD],
  ['1.23.456', 'lanDau', null, QD], ['1.234.56', 'lanDau', null, QD], ['12.3456', 'lanDau', null, QD], ['1..500', 'lanDau', null, QD], ['1,5', 'lanDau', null, QD], ['1.5', 'lanDau', null, QD], ['0,5', 'lanDau', null, QD],
  ['0.123.456', 'lanDau', null, MOC],
  ['12 34 567', 'khoangTrang', null, QD], ['1 2 3', 'khoangTrang', null, QD], ['4 500.000', 'khoangTrang', null, QD],
  ['1 234 567', 'khoangTrang', null, MOC, 'space'], ['1\u00A0234\u00A0567', 'khoangTrang', null, MOC, 'space'],
  [' 38500000 ', 'khoangTrang', '38500000', MOC], ['\u200B38500000', 'khoangTrang', null, QD],
  ['5000000đ', 'donVi', null, QD, 'unit'], ['5.000.000 đ', 'donVi', null, QD, 'unit'], ['5000000VND', 'donVi', null, QD, 'unit'], ['VND 5000000', 'donVi', null, QD],
  ['5tr', 'donVi', null, QD], ['1,2tr', 'donVi', null, QD], ['650k', 'donVi', null, QD], ['5 triệu', 'donVi', null, QD], ['mười triệu', 'donVi', null, QD],
  ['38500000\t', 'dan', '38500000', MOC], ['38.500.000\r\n', 'dan', '38500000', MOC], ['"5,000,000"', 'dan', null, QD], ['5,000,000.00', 'dan', null, QD], ['5.000.000,00', 'dan', null, QD],
  ['5E+06', 'dan', null, QD], ['5e6', 'dan', null, QD], ['=5000000', 'dan', null, QD], ['\uFF11\uFF12\uFF13', 'dan', null, MOC],
].map(([go, lop, chat, can, tuyChon]) => ({ go, lop, chat, can, tuyChon: tuyChon || null }));

/** Ba lớp không phải là chuỗi: phải lái giao diện mới thử được. `batBien` là điều phải đúng sau khi thao tác. */
const LUONG = [
  { lop: 'goNhanh', batBien: 'Số ghi vào bằng đúng chuỗi cuối cùng còn trên ô; không sót ký tự, không ghi số gõ dở ở giữa chừng' },
  { lop: 'suaSauHoi', batBien: 'Lời xác nhận cũ hết hiệu lực; số mới còn đáng ngờ thì phải hỏi lại, và câu hỏi nói đúng số mới' },
  { lop: 'guiLai', batBien: 'Bấm đúp, Enter hai lần hay gửi lại sau lỗi mạng chỉ ra đúng một bản ghi' },
];

/** Biên của một ngưỡng: dưới một đơn vị, đúng ngưỡng, trên một đơn vị. Dùng cho mọi ngưỡng hỏi lại và trần tiền. */
const bien = nguong => [BigInt(nguong) - 1n, BigInt(nguong), BigInt(nguong) + 1n];

/** Chuỗi gõ viết sao cho mắt phân biệt được: ký tự không thấy (dấu cách cứng, dấu cách không độ rộng, chữ số toàn chiều) hiện bằng mã. */
const xem = go => (go === null ? 'null' : go === undefined ? 'undefined' : JSON.stringify(go).replace(/[\u00a0\u200b\uff10-\uff19]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`));

/** Chấm một hàm đọc trên cả bộ chuỗi. `doc(chuỗi)` trả { v: bigint } | { trong: true } | { loi: true }.
    `khai`: { tuyChon: [...], khong0: true nếu ô cấm số 0, tran: bigint nếu ô tự chặn trần }. Trả các chỗ lệch, nặng trước. */
function soi(doc, khai = {}) {
  const lech = [];
  for (const c of CHUOI) {
    let ra; try { ra = doc(c.go); } catch { ra = { loi: true }; }
    const theoTuyChon = c.tuyChon && (khai.tuyChon || []).includes(c.tuyChon), rong = c.lop === 'null' || c.lop === 'trong';
    if (c.chat === null) {
      if (ra.v === undefined || theoTuyChon) continue;
      lech.push({ go: c.go, lop: c.lop, can: c.can, kieu: rong ? 'TRỐNG THÀNH SỐ' : c.can === QD ? 'NHẬN CHUỖI PHẢI TỪ CHỐI' : 'khác mốc web', ra: ra.v.toString() });
    } else if (ra.v === undefined) {
      const dung = BigInt(c.chat), doLuatO = (khai.khong0 && dung === 0n) || (khai.tran !== undefined && dung > khai.tran);
      if (!doLuatO) lech.push({ go: c.go, lop: c.lop, can: c.can, kieu: 'từ chối chuỗi hợp lệ', ra: ra.trong ? 'trống' : 'lỗi' });
    } else if (ra.v !== BigInt(c.chat)) lech.push({ go: c.go, lop: c.lop, can: c.can, kieu: 'ĐỌC RA SỐ KHÁC', ra: ra.v.toString() });
  }
  const NANG = ['ĐỌC RA SỐ KHÁC', 'TRỐNG THÀNH SỐ', 'NHẬN CHUỖI PHẢI TỪ CHỐI', 'khác mốc web', 'từ chối chuỗi hợp lệ'];
  return lech.sort((a, b) => NANG.indexOf(a.kieu) - NANG.indexOf(b.kieu));
}

/** Các hàm đọc tiền (đơn vị đồng) của web. Thêm ô nhập tiền mới thì thêm một dòng ở đây. Ô giá của Việc cần làm tính bằng triệu
    (`parseMillions`, GIA-DON-VI-01 mục 3) là hợp đồng khác nên không nằm trong bảng này. */
function hamDocCuaWeb(goc = path.resolve(__dirname, '..')) {
  const P = f => require(path.join(goc, 'cong-no-web-handoff/preview', f));
  const F = P('cong-no-format.js'), SK = P('so-khach-v7-model.js'), TC = P('thu-chi-model.js'), DX = P('doi-xe-model.js');
  const tuChuoi = d => (d === null ? { loi: true } : { v: BigInt(d) }), tuBig = ham => s => ({ v: ham(s) });
  return [
    { ten: 'Bộ đọc chung readVnd', o: 'cong-no-format.js', doc: s => tuChuoi(F.readVnd(s)) },
    { ten: 'Sổ khách, ô Đơn giá', o: 'so-khach-v7-model.js parseCellEdit', doc: s => { const v = SK.parseCellEdit('unit_price_vnd', s); return v === '' ? { trong: true } : { v: BigInt(v) }; } },
    { ten: 'Sổ khách, phiếu thu', o: 'so-khach-v7-model.js parsePositiveVnd', doc: tuBig(SK.parsePositiveVnd), khong0: true },
    { ten: 'Sổ khách, điều chỉnh tháng', o: 'so-khach-v7-model.js parseSignedVnd', doc: tuBig(SK.parseSignedVnd), khong0: true, tuyChon: ['dau'] },
    { ten: 'Sổ khách, ô phụ phí', o: 'so-khach-v7-model.js parseFeeInput', doc: s => { const v = SK.parseFeeInput(s, 'positive', { allowBlank: true }); return v === null ? { trong: true } : { v }; }, khong0: true, tuyChon: ['dau', 'space'] },
    { ten: 'Thu chi, ô Số đúng', o: 'thu-chi-model.js parseAmount', doc: s => tuChuoi(TC.parseAmount(s)), khong0: true, tran: 10n ** 12n, tuyChon: ['space'] },
    { ten: 'Chat Zalo, ô Đánh dấu', o: 'zalo-chat.js gọi readVnd(space, unit)', doc: s => tuChuoi(F.readVnd(s, { space: true, unit: true })), tuyChon: ['space', 'unit'] },
    { ten: 'Đội xe, ô tiền', o: 'doi-xe-model.js docTien', doc: s => { const r = DX.docTien(s); return r.loi ? { loi: true } : r.v === null ? { trong: true } : { v: r.v }; }, tran: 10n ** 16n - 1n, tuyChon: ['unit', 'space'], ngoaiQD: true },
  ];
}

function inBang(goc) {
  const dong = [];
  for (const h of hamDocCuaWeb(goc)) {
    const lech = soi(h.doc, h);
    dong.push(`${h.ten} (${h.o}): ${lech.length ? `${lech.length} chỗ lệch` : 'khớp cả bộ chuỗi'}`);
    if (h.ngoaiQD && lech.length) dong.push('    GIA-DON-VI-01 không nêu tên ô này: các dòng dưới là ĐỀ XUẤT áp cùng luật, chờ người dùng chốt.');
    for (const l of lech) dong.push(`    ${h.ngoaiQD && l.kieu === 'NHẬN CHUỖI PHẢI TỪ CHỐI' ? 'nhận chuỗi mà bộ đọc chặt từ chối' : l.kieu}: gõ ${xem(l.go)} [${LOP[l.lop]}, căn cứ ${l.can}] → ${l.ra}`);
  }
  return dong.join('\n');
}

if (require.main === module) console.log(`${CHUOI.length} chuỗi, ${Object.keys(LOP).length} lớp.\n${inBang()}`);
module.exports = { QD, MOC, LOP, CHUOI, LUONG, bien, soi, hamDocCuaWeb, inBang, xem };
