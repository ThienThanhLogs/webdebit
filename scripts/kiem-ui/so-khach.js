'use strict';
// Khai màn Sổ khách cho cổng kiểm giao diện (scripts/kiem-ui.js): bản nào, cỡ nào, phép kiểm nào, việc nào chạy ở cỡ nào.
// Thêm màn khác: viết một file như file này, xuất đủ các tên ở cuối, rồi thêm một dòng vào MAN của scripts/kiem-ui.js
// (docs/development.md, mục "Kiểm giao diện Sổ khách"). Ngưỡng số dòng ở ./so-khach-bo-cuc.js, lý do ở docs/ux-tra-cuu.md.
const { NGUONG, ten, moTrang, boCuc, cuonBang } = require('./so-khach-bo-cuc.js');
const { phieuThu, hopThoai, banPhim, onDinh } = require('./so-khach-luong.js');
const { nhuWeb } = require('./so-khach-nhu-web.js');

const KHO = [[1265, 560], [390, 844], [800, 900], [1280, 800], [1440, 900], [1920, 1080]];   // hai cỡ đầu là cỡ của --nhanh
const [MAN_THAT, DIEN_THOAI, , , RONG, LON] = KHO;

/** Việc phải chạy. Mỗi việc mở một trang riêng ở mỗi cỡ, tự về sổ mới tinh trước từng phép kiểm. */
const VIEC = [
  { ten: 'bố cục', kho: KHO, chay: boCuc },
  { ten: 'cuộn bảng', kho: KHO, chay: cuonBang },
  { ten: 'hộp thoại', kho: KHO, chay: hopThoai },
  { ten: 'phiếu thu', kho: [MAN_THAT, DIEN_THOAI], chay: phieuThu },
  { ten: 'như web', kho: [MAN_THAT], chay: nhuWeb },
  { ten: 'bàn phím', kho: [MAN_THAT, RONG], chay: banPhim },
  { ten: 'ổn định', kho: [MAN_THAT, DIEN_THOAI, LON], chay: onDinh },
];

const PHEP_KIEM = {
  'loi-js': { nhom: 'Bố cục', ten: 'Trang không báo lỗi JavaScript' },
  'khung-tran': { nhom: 'Bố cục', ten: 'Không tràn ngang, không có nút nằm ngoài khung' },
  'tien-nguyen': { nhom: 'Bố cục', ten: 'Số tiền hiện trọn: không bị cắt, che hay gãy dòng, kể cả khi kéo ngang dở dang' },
  'bi-che': { nhom: 'Bố cục', ten: 'Chữ không bị khối khác đè' },
  'trong-hop': { nhom: 'Bố cục', ten: 'Nội dung hộp thoại nằm trong hộp, hộp nằm trong màn' },
  'sat-vien': { nhom: 'Bố cục', ten: 'Chữ và số trong khung kẻ chừa lề, không chạm viền', muc: 'WARNING' },
  'nut-chinh-thay': { nhom: 'Bố cục', ten: 'Nút chính của hộp phiếu thu thấy được, không phải cuộn' },
  'so-dong-cuon': { nhom: 'Mật độ', ten: 'Đủ số dòng chuyến khi đang làm việc trong bảng' },
  'so-dong-mo': { nhom: 'Mật độ', ten: 'Đủ số dòng chuyến lúc vừa mở' },
  'vung-ghim': { nhom: 'Mật độ', ten: 'Vùng ghim không chiếm quá 40% chiều cao màn (quá 50% là BLOCKER)', muc: 'WARNING' },
  'khong-thu-nho': { nhom: 'Mật độ', ten: 'Không đạt số dòng bằng cách thu chữ dưới 14px, dòng dưới 35px (điện thoại 44px)' },
  'khoang-trong': { nhom: 'Mật độ', ten: 'Không có khoảng trống thừa trong khối tháng', muc: 'WARNING' },
  'rot-dong': { nhom: 'Bố cục', ten: 'Nhãn ngắn không rớt dòng', muc: 'WARNING' },
  'lech-mep': { nhom: 'Bố cục', ten: 'Mép các khối và cột số thẳng nhau', muc: 'WARNING' },
  'cuon-long': { nhom: 'Bố cục', ten: 'Mỗi lúc chỉ một vùng cuộn dọc', muc: 'WARNING' },
  'so-no-to': { nhom: 'Đọc được', ten: 'Số nợ hiện tại ít nhất 24px và là chữ to nhất màn (SK-PHASE-03)' },
  'co-chu': { nhom: 'Đọc được', ten: 'Chữ từ 13px', muc: 'WARNING' },
  'tuong-phan': { nhom: 'Đọc được', ten: 'Tương phản chữ đủ 4,5:1 (dưới 3:1 là BLOCKER)', muc: 'WARNING' },
  'vung-bam': { nhom: 'Đọc được', ten: 'Vùng bấm đủ lớn (nút ghi tiền dưới 40px, nút khác dưới 24px là BLOCKER)', muc: 'WARNING' },
  'bang-dung-yen': { nhom: 'Ổn định', ten: 'Bảng chuyến không nhảy quá một dòng phiếu khi số phiếu đổi', muc: 'WARNING' },
  'cot-dung-yen': { nhom: 'Ổn định', ten: 'Cột tiền không lệch quá 16px khi đổi tháng', muc: 'WARNING' },
  'cot-khi-ghi': { nhom: 'Ổn định', ten: 'Cột đứng yên khi gõ giá và khi ghi phiếu' },
  'giu-cho-cuon': { nhom: 'Ổn định', ten: 'Mở, đóng hộp và ghi phiếu không làm mất chỗ đang cuộn' },
  'ngu-canh': { nhom: 'Ổn định', ten: 'Cuộn bảng vẫn thấy khách, số nợ và tháng đang xem' },
  'ghi-phieu-gan': { nhom: 'Ổn định', ten: 'Cuộn bảng vẫn bấm được Ghi phiếu thu' },
  'tab-xuoi': { nhom: 'Bàn phím', ten: 'Tab đi hết bảng rồi ra ngoài, không kẹt' },
  'tab-nguoc': { nhom: 'Bàn phím', ten: 'Shift+Tab đi ngược hết bảng rồi ra ngoài' },
  'esc-ra-bang': { nhom: 'Bàn phím', ten: 'Đang ở giữa bảng 80 dòng, Esc rồi Tab ra được ngay' },
  'tab-trong-hop': { nhom: 'Bàn phím', ten: 'Tab trong hộp đi đủ mọi nút, đúng thứ tự, không lọt ra ngoài' },
  'tra-tieu-diem': { nhom: 'Bàn phím', ten: 'Esc đóng hộp và trả tiêu điểm về nút đã mở' },
  'menu-tab': { nhom: 'Bàn phím', ten: 'Tab rời menu thì menu đóng' },
  'vien-tieu-diem': { nhom: 'Bàn phím', ten: 'Nơi đang nhận tiêu điểm có viền và không bị khối ghim đè', muc: 'WARNING' },
  'xong-con-cho': { nhom: 'Bàn phím', ten: 'Hủy phiếu, xóa chuyến, hoàn tác, duyệt booking xong tiêu điểm còn ở gần đó, không rơi về đầu trang' },
  'cuon-giu-o-noi': { nhom: 'Bàn phím', ten: 'Đang mở ô nổi mà cuộn bảng thì tiêu điểm và chữ đang gõ còn nguyên' },
  'o-go-dung-cho': { nhom: 'Bàn phím', ten: 'Bấm vào ô nào thì khung gõ mở đúng trên ô đó' },
  'nhap-nhanh': { nhom: 'Bàn phím', ten: 'Nhập giá liên tiếp: gõ, Enter sang ô thiếu giá kế, Tab sang cột kế, Esc trả lại' },
  'khong-khac-0': { nhom: 'Dữ liệu', ten: 'Chưa có số khác với số 0' },
  'tam-tinh': { nhom: 'Dữ liệu', ten: 'Thiếu giá thì đầu sổ, tổng kết và bước xác nhận đều nói tạm tính' },
  'khach-du': { nhom: 'Dữ liệu', ten: 'Khách trả dư thì nói "Khách dư", không ghi số nợ âm', muc: 'WARNING' },
  'xac-nhan-truoc': { nhom: 'Ghi tiền', ten: 'Phải qua bước xác nhận mới ghi' },
  'no-truoc-sau': { nhom: 'Ghi tiền', ten: 'Bước xác nhận có nợ trước → sau trên một dòng, đúng số' },
  'bao-toan': { nhom: 'Ghi tiền', ten: 'Số tiền, hình thức, ngày, ghi chú, chứng từ còn đủ ở bước xác nhận và ở phiếu đã ghi' },
  'hop-dung-yen': { nhom: 'Ổn định', ten: 'Hộp phiếu thu đứng yên khi báo lỗi và khi sang bước xác nhận', muc: 'WARNING' },
  'sua-lai': { nhom: 'Ghi tiền', ten: 'Sửa lại từ bước xác nhận không mất gì đã điền' },
  'khong-ghi-doi': { nhom: 'Ghi tiền', ten: 'Bấm đúp nút Ghi chỉ ra một phiếu' },
  'bao-da-ghi': { nhom: 'Ghi tiền', ten: 'Ghi xong báo đủ số nợ mới; muốn bỏ phiếu vừa ghi thì qua hộp hủy có lý do điền sẵn (SO-GON-04 H3)' },
  'doc-tien-nhu-web': { nhom: 'Ghi tiền', ten: 'Gõ cùng một chuỗi, ô tiền nào cũng ra đúng kết quả của web: ghi số đó, hỏi lại, hay báo lỗi (khoảng trắng lẻ thì theo GIA-DON-VI-01)' },
  'doc-chu-nhu-web': { nhom: 'Dữ liệu', ten: 'Ô ngày, số container, hãng tàu, shipper nhận và từ chối đúng như web' },
  'doi-thang': { nhom: 'Ghi tiền', ten: 'Đổi ngày sang tháng khác: hỏi trước, chuyến về đúng chỗ, lấy lại được, không để lại lời báo trỏ vào chỗ trống' },
  'hoi-trung': { nhom: 'Ghi tiền', ten: 'Phiếu nghi trùng: nói mã, ngày, hình thức của phiếu đã có, hỏi "Vẫn ghi", chưa bấm thì không ghi (PHIEU-TRUNG-01)' },
  'trung-dung-luat': { nhom: 'Ghi tiền', ten: 'Nghi trùng đúng luật: cùng số tiền, cách không quá 31 ngày, lấy phiếu gần nhất, bỏ phiếu đã hủy, đổi phiếu hay bấm Sửa lại thì hỏi lại' },
  'hoi-don-vi': { nhom: 'Ghi tiền', ten: 'Dưới 100.000 hay trên 1 tỷ: hỏi "Đúng số này", bấm Sửa lại thì hỏi lại từ đầu (PHIEU-WEB-01)' },
  'chan-nhap-sai': { nhom: 'Ghi tiền', ten: 'Số tiền và ngày sai bị chặn, có câu báo và con trỏ về đúng ô' },
  'giu-nhap': { nhom: 'Ghi tiền', ten: 'Đóng hộp phiếu thu giữa chừng, mở lại còn đủ thứ đã gõ và ghi "Nháp chưa ghi"' },
  'hoi-gia': { nhom: 'Ghi tiền', ten: 'Giá chuyến dưới 1 triệu, kể cả 0, hay trên 1 tỷ: hỏi tại ô, chưa trả lời thì chưa ghi (GIA-DON-VI-01)' },
  'vat-tung-thang': { nhom: 'Ghi tiền', ten: 'Hộp VAT nói số trước → sau của từng tháng bị đổi (VAT-SO-02)' },
  'phi-sai-bao': { nhom: 'Ghi tiền', ten: 'Phụ phí, điều chỉnh gõ sai, thiếu số hay âm: báo tại ô, không bỏ lặng lẽ (PHU-PHI-01)' },
  'giu-nhap-phi': { nhom: 'Ghi tiền', ten: 'Esc ở hộp phụ phí không bỏ mất số đã gõ mà không báo', muc: 'WARNING' },
  'huy-ly-do': { nhom: 'Ghi tiền', ten: 'Hủy phiếu bắt buộc lý do, có nợ trước → sau' },
  'huy-dung-phieu': { nhom: 'Ghi tiền', ten: 'Hai phiếu giống hệt: hộp hủy nói mã phiếu, hủy đúng phiếu đã chọn' },
  'mat-chu': { nhom: 'So bản trước', ten: 'Không mất nhãn nào so với bản trước', muc: 'WARNING' },
  'it-dong-hon': { nhom: 'So bản trước', ten: 'Không thấy ít dòng chuyến hơn bản trước', muc: 'WARNING' },
  'keo-ngang': { nhom: 'So bản trước', ten: 'Không phải kéo ngang bảng nhiều hơn bản trước', muc: 'WARNING' },
  'ngoai-pham-vi': { nhom: 'So bản trước', ten: 'Chỉ những khối định sửa mới đổi', muc: 'WARNING' },
  'du-co': { nhom: 'Phạm vi', ten: 'Chạy đủ mọi cỡ màn' },
  'chay-het': { nhom: 'Phạm vi', ten: 'Mọi việc kiểm chạy được tới cuối' },
  'trinh-doc': { nhom: 'Ngoài tầm máy', ten: 'Trình đọc màn hình đọc đúng', khongDo: 'phải thử tay với trình đọc màn hình' },
  'loi-mang': { nhom: 'Ngoài tầm máy', ten: 'Đang tải, lưu lỗi, mất mạng, không có quyền', khongDo: 'bản thử không gọi máy chủ nên không có các trạng thái này' },
  'may-that': { nhom: 'Ngoài tầm máy', ten: 'Bàn phím ảo, chạm và ánh sáng trên điện thoại thật', khongDo: 'Chromium ngầm không có' },
  'nguoi-that': { nhom: 'Ngoài tầm máy', ten: 'Người nhập làm nhanh hơn, dễ hiểu hơn', khongDo: 'phải cho người dùng thật đi luồng' },
};

/** Bảng số dòng chuyến thấy trọn. `sau`, `truoc`: { "1265×560": { mo, cuon, ghim } }, lấy từ việc "cuộn bảng". */
function bang({ sau, truoc }) {
  const o = (n, k) => (n ? n[k] : 'không đo'), ghim = n => (n ? `${n.ghim}%` : 'không đo');
  return [['Số dòng chuyến thấy trọn ở sổ 80 chuyến', ['Cỡ', 'Trước: lúc mở', 'Trước: đã cuộn', 'Sau: lúc mở', 'Sau: đã cuộn', 'Mục tiêu', 'Màn không dành cho dòng chuyến, trước → sau'],
    ...KHO.map(ten).filter(k => sau[k]).map(k => [k, o(truoc?.[k], 'mo'), o(truoc?.[k], 'cuon'), o(sau[k], 'mo'), o(sau[k], 'cuon'), NGUONG[k] ?? 'chưa đặt', `${ghim(truoc?.[k])} → ${ghim(sau[k])}`])]];
}
/** So với bản trước: số dòng thấy được và quãng phải kéo ngang. Kém hơn không tự động là sai, nhưng phải nói ra vì sao đáng đổi. */
function soSanh({ sau, truoc }, ghi) {
  for (const k of Object.keys(sau)) if (truoc[k]) {
    for (const [ma, luc] of [['mo', 'lúc mở'], ['cuon', 'khi đã cuộn']]) ghi('it-dong-hon', sau[k][ma] >= truoc[k][ma], { o: k, ct: `${luc} thấy ${sau[k][ma]} dòng, bản trước ${truoc[k][ma]}` });
    for (const [so, px] of Object.entries(sau[k].ngang || {})) { const cu = truoc[k].ngang?.[so]; if (cu != null) ghi('keo-ngang', px <= cu + 1, { o: `${k}, ${so}`, ct: `bảng rộng hơn khung ${px}px, bản trước ${cu}px` }); }
  }
}

module.exports = {
  ma: 'so-khach', ten: 'Sổ khách (bản thử)', file: 'livrables/phase-04c-so-khach/28-color-playground.html',
  KHO, VIEC, PHEP_KIEM, tenKho: ten, moTrang, bang, soSanh, soDo: 'cuộn bảng', cayLoi: () => require('./so-khach-cay-loi.js').CAY, doiChung: () => require('./so-khach-cay-loi.js').DOI_CHUNG,
};
