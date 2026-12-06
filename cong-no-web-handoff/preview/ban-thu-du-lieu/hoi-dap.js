// Dữ liệu giả cho bản bấm thử trang Hỏi đáp (HOI-MAN-01). Nạp sau ban-thu-shim.js, trước script của trang.
// Tên khách (KHACH AN, KHACH BAY, KHACH CAU) và mọi số đều bịa. Câu trả lời chọn theo chữ trong câu hỏi:
//   "so sánh" → màn so sánh hai khách cạnh nhau; "nhiều nhất" → bảng; "quá hạn", "rủi ro", "trễ" → màn tổng hợp;
//   "tháng" → cột theo tháng; câu khác → chữ không có màn.
(() => {
'use strict';
const SO = '/so-khach-v7-live.html?customer=7';
const NGUON = 'Tổng quan · dữ liệu lúc 15:00 05/12/2026';
const card = (nhan, gia_tri, extra = {}) => ({ nhan, kieu: 'tien', gia_tri, ...extra });
const months = (name, values) => ({ loai: 'cot', tieu_de: `Nợ cuối tháng · ${name}`, nguon: 'Sổ khách', mo: null,
  cot: [{ nhan: 'Tháng', kieu: 'ngay' }, { nhan: 'Nợ cuối tháng', kieu: 'tien' }],
  dong: values.map((value, i) => [`${String(7 + i).padStart(2, '0')}/2026`, value]), con: 0 });
const side = (name, owed, late, values) => [
  { loai: 'the_so', tieu_de: name, nguon: 'Sổ khách', mo: null, o: [card('Còn nợ', owed), card('Quá hạn', late, late ? { muc: 'xau' } : {})] },
  months(name, values)];
const TABLE = { loai: 'bang', tieu_de: 'Khách nợ nhiều nhất', nguon: NGUON, mo: '/dashboard-v7.html',
  cot: [{ nhan: 'Khách', kieu: 'chu' }, { nhan: 'Còn nợ', kieu: 'tien' }, { nhan: 'Quá hạn', kieu: 'tien' }],
  dong: [['KHACH AN', 186400000, 42000000], ['KHACH BAY', 98500000, null], ['KHACH CAU', 61250000, 12000000]], con: 0 };

const ANSWERS = [
  [/so sánh/i, {
    tra_loi: 'KHACH AN còn nợ **186.400.000 đ**, gần gấp đôi KHACH BAY; nợ cuối tháng của KHACH AN tăng dần từ tháng 7, KHACH BAY gần như đứng yên.',
    man: { loai: 'nhieu', tieu_de: 'So sánh KHACH AN và KHACH BAY', nguon: 'Sổ khách', mo: null, canh: true, khoi: [
      ...side('KHACH AN', 186400000, 42000000, [74000000, 88500000, 112000000, 139600000, 161000000, 186400000]),
      ...side('KHACH BAY', 98500000, null, [96000000, 101200000, 97800000, 99000000, 95400000, 98500000])] } }],
  [/nhiều nhất/i, { tra_loi: 'KHACH AN đang nợ nhiều nhất: **186.400.000 đ**, trong đó quá hạn 42.000.000 đ.', man: TABLE }],
  [/quá hạn|rủi ro|trễ/i, {
    tra_loi: 'Đang quá hạn **54.000.000 đ** ở 2 khách, khoảng 15% tổng nợ.',
    man: { loai: 'nhieu', tieu_de: 'Rủi ro công nợ', nguon: NGUON, mo: '/dashboard-v7.html', khoi: [
      { loai: 'the_so', tieu_de: 'Số chính', nguon: NGUON, mo: null, o: [
        card('Quá hạn', 54000000, { muc: 'xau', phu: [{ nhan: 'tổng nợ', kieu: 'ti_le', gia_tri: '15,4' }, { nhan: 'khách quá hạn', kieu: 'so', gia_tri: 2 }] }),
        card('Tổng nợ', 346150000)] },
      { loai: 'chong', tieu_de: 'Tuổi nợ', nguon: NGUON, mo: null, o: [card('Chưa tới hạn', 212150000), card('Đến hạn tháng này', 80000000),
        card('Trễ 1–2 tháng', 42000000), card('Trễ trên 3 tháng', 12000000)] },
      TABLE] } }],
  [/tháng/i, { tra_loi: 'Tháng 12 đến nay thu **38.000.000 đ**.', man: { ...months('cả sổ', [52000000, 61500000, 48000000, 70250000, 66000000, 38000000]),
    tieu_de: 'Thu theo tháng', cot: [{ nhan: 'Tháng', kieu: 'ngay' }, { nhan: 'Đã thu', kieu: 'tien' }] } }],
];

let count = 0;
const asked = new Map();
BanThu.on('GET', '/api/v7/hoi', () => ({ bat: true }));
BanThu.on('POST', '/api/v7/hoi', body => {
  count += 1;
  const ma = String(count).padStart(16, '0');
  asked.set(ma, String(body?.cau_hoi ?? ''));
  return { ma };
});
BanThu.on('GET', '/api/v7/hoi/tra-loi', (_, query) => {
  const question = asked.get(query.get('ma')) ?? '';
  const [, hit] = ANSWERS.find(([pattern]) => pattern.test(question)) ?? [null, {
    tra_loi: 'Bản thử chỉ trả lời vài câu mẫu: hỏi "so sánh KHACH AN và KHACH BAY", "khách nào nợ nhiều nhất", "bao nhiêu khách quá hạn".' }];
  return { xong: true, ket_qua: 'answered', ghi_chu: [`Nguồn: ${NGUON}`], mo: hit.man?.mo ?? SO, ...hit };
});
BanThu.on('POST', '/api/v7/hoi/bao-sai', () => ({ da_bao: true }));
// Danh sách sổ cho chọn khách "@" (hoi-dap-lenh.js): tên bịa như trên, một sổ ngừng để thấy xếp sau.
BanThu.on('GET', '/api/v7/customers', () => ({ customers: [
  { id: 7, name: 'KHACH BAY', commodity: 'durian', status: 'active' },
  { id: 8, name: 'KHACH AN', commodity: 'coconut', status: 'active' },
  { id: 9, name: 'KHACH CAU', commodity: 'durian', status: 'active' },
  { id: 10, name: 'KHACH BAY CU', commodity: 'durian', status: 'inactive' },
] }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({}));
})();
