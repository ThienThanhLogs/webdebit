# Sổ khách: một tờ công nợ, phiếu thu và chuyến

Trạng thái: ĐÃ CHỐT (người dùng, 23/12/2026, phạm vi màn Sổ khách; quyết định [`SO-KHACH-MOT-TO-01`](../docs/decisions/so-khach-mot-to-01.md))

Initiative: [SK-001](../product/initiatives/sk-001.md)

## Bài toán và bằng chứng

Mở sổ ở màn người dùng đang dùng (1265×560) thì bản đang chạy chỉ thấy 4 dòng chuyến trọn vẹn: đầu sổ, dải việc, dải tháng, hai thẻ rời nhau và thanh bảng chuyến chiếm gần hết chiều cao. Khối phiếu thu dài thêm theo số phiếu nên bảng chuyến nhảy chỗ mỗi lần đổi tháng. Chuyến thiếu giá phải tự dò trong bảng.

Bản bấm thử (PR 1101, `livrables/phase-04c-so-khach/28-color-playground.html`) giữ cách dùng cũ, xếp lại các khối thành một tờ và được người dùng duyệt ngày 23/12/2026 sau khi tự bấm. Đo trên bản thử với 16 chuyến giả: 8 dòng ở 1265×560, 14 dòng ở 1280×800, 8 dòng ở 390×844.

## Yêu cầu đã thống nhất

Người dùng, 23/12/2026: "thấy cũng ok rồi. có thể code và đưa lên web thật dc ko?" sau khi xem bản bấm thử và nói "Đã rõ" với khối phiếu thu. Các yêu cầu giữ từ lượt trước:

- không đổi phép tính tiền, kiểm tra tiền, cảnh báo phiếu trùng, nợ trước và sau khi ghi;
- không bảng phân bổ nợ theo tháng, không chữ "Cộng", không dải nhắc lặp lại điều bảng đã nói;
- Bảng giá, VAT, Debit note bấm thẳng, không nằm trong menu;
- không đổi màn khác, màu theo bảng màu chung của web.

## Người dùng và luồng

Người nhập và kế toán, máy tính 1265×560 (150%), làm cả ngày; người quản lý xem trên điện thoại.

1. Mở sổ: đọc tên khách, còn nợ hiện tại; tháng đang xem đã chọn sẵn.
2. Đọc tháng: nợ đầu tháng, phát sinh, đã thu, nợ cuối tháng ở cột trái; từng phiếu thu của tháng ở cột phải, mới nhất ở dưới.
3. Làm việc còn thiếu: bấm "Cần xử lý (n)", bảng chỉ còn các chuyến có việc, con trỏ đứng ở ô đầu tiên. Gõ giá, Enter thì sang chuyến thiếu giá kế tiếp. Bấm lại nút hoặc Esc thì về đủ bảng.
4. Ghi phiếu thu: gõ số tiền, chọn hình thức, xem lại nợ trước và sau, ghi. Bấm đúp ở "Xem lại" không ghi phiếu.
5. Cuộn sâu: tên khách, còn nợ, dải tháng, nợ cuối tháng, tiêu đề cột và dòng tổng vẫn thấy.

## Đầu ra

Trang `so-khach-v7-live.html` có đầu sổ một hàng, dải tháng có chấm báo việc, một tờ gồm số nợ tháng cạnh phiếu thu rồi tới bảng chuyến, dòng tổng dính đáy; hộp ghi phiếu thu ở giữa màn hai bước cùng một khung. Điện thoại theo cùng cách xếp.

## Đối chiếu dữ liệu và code hiện có

| Vùng | Dữ liệu | Code hiện có | Đổi |
| --- | --- | --- | --- |
| Đầu sổ | `total_outstanding_vnd` | `so-khach-v7-head-ui.js`, `renderShell` | Nhãn hai dòng cạnh số; "tạm tính" khi còn chuyến chưa tính vào nợ |
| Dải tháng | `months`, việc của từng tháng | `monthStrip`, `monthWork` | Viên chọn tháng, chấm báo việc, chữ "tháng này" trong viên |
| Số nợ tháng | `prior_months_vnd`, `charges_vnd`, `received_vnd`, `end_of_month_vnd` | `monthBar` | Cột trái của tờ, mỗi số một dòng; "Nợ cuối tháng" chung hàng với thanh bảng chuyến (cửa sổ tới 1100px thì là dòng cuối của cột) |
| Phiếu thu | `receipts`, khoản thu sổ gốc, cấn trừ, phiếu đã hủy | `so-khach-v7-pay-ui.js` | Danh sách một cột, bỏ cột "Trừ nợ vào tháng", ba phiếu mới nhất rồi "Xem cả n phiếu" |
| Bảng chuyến | `trips`, `legacy_rows`, chuyến Sheet, booking | `trips-ui`, `month-ui`, `kieu-bang-ui` | Mỗi chuyến một dòng 35px, tiêu đề nền đậm, bỏ ba màu nhóm cột, bề rộng cột theo chữ và số của tháng, dòng tổng dính đáy, ngày dd/mm |
| Việc còn thiếu | `is_missing_price`, câu hỏi phụ phí, chuyến Sheet chờ | `loc-ui`, `ps-ui`, `sheet-ui` | Nút "Cần xử lý (n)" lọc bảng, thay các dải nhắc nói lại điều đã có trong bảng |
| Hộp phiếu thu | API `receipt`, `receipt/preview` | `so-khach-v7-entry-ui.js` | Khung giữa màn, hai bước cùng khung, chặn bấm đúp |

## Giao tiếp frontend–backend

Không đổi API, SQL, quyền. Mọi số lấy nguyên từ bản GET; tổng cột vẫn do `SoKhachV7Model` cộng (ARCH-03).

## Nguồn quyết định

- [`SO-KHACH-MOT-TO-01`](../docs/decisions/so-khach-mot-to-01.md) ghi các phần của SO-GON-06, SO-GON-07, SO-GON-08, SO-DOI-SOAT-01, THANH-CHUYEN-01, DA-THU-01 và các quyết định khác được thay.
- Bảng tra nghiệp vụ: [`docs/business-rules.md`](../docs/business-rules.md).

## Hành vi và bất biến

- VND nguyên; ô chưa có số hiện `—`, khác số 0. Thành tiền của chuyến chưa có giá là `—`, chuyến chưa trừ cước tàu là chữ cam; nợ và dòng tổng còn chuyến chưa tính thì ghi "tạm tính".
- Phiếu thu nằm ở tháng của ngày thu, đủ số tiền một lần (DA-THU-01). Phần trừ nợ từng tháng vẫn xem được ở lời nhắc của số tiền phiếu, không còn cột riêng.
- Sửa tại ô, thứ tự nhập, Lịch sử, hủy phiếu có lý do, sửa đè tháng cũ: như trang đang chạy.
- Chữ đang gõ không mất khi sổ tự cập nhật hay khi bấm sang tháng khác.
- Điện thoại chỉ xem bảng chuyến ([DIEN-THOAI-CHUYEN-01](../docs/decisions/dien-thoai-chuyen-01.md)).

## Tiêu chí nghiệm thu

- [x] Dữ liệu giả 30 chuyến: thấy trọn 8 dòng ở 1265×560, 13 ở 1280×800, 16 ở 1440×900, 22 ở 1920×1080, 7 ở 390×844.
- [x] Vị trí bảng chuyến không đổi khi tháng có 0, 1, 2 phiếu; từ ba phiếu trở lên thấp hơn đúng một dòng 32px, bao nhiêu phiếu cũng vậy (chưa bấm "Xem cả"; sửa 23/12/2026 khi phiếu thu về một cột).
- [x] "Cần xử lý" chỉ hiện chuyến có việc, gõ giá rồi Enter tới chuyến kế tiếp, hết giá phải gõ thì báo.
- [x] Bấm đúp "Xem lại" không ghi phiếu; bước xem lại có nợ trước và sau; phiếu giống phiếu đã có vẫn phải xác nhận.
- [x] Bộ quét bố cục không có lỗi nào ở 390, 800, 1280px, kể cả khi đang lọc.
- [x] Test trình duyệt của Sổ khách, `npm run check:may`, `ci-ok` xanh ([PR #1109](https://github.com/ThienThanhLogs/webdebit/pull/1109)).
- [ ] Người dùng tự đi hết luồng trên bản thử hoặc web thật và xác nhận.

## Hoàn tác

Revert PR; không đụng dữ liệu, API hay schema.

## Ảnh chụp giao diện

Kịch bản lái nằm ở [bản đồ màn Sổ khách](../.claude/skills/kiem-chung-web/man/so-khach-v7-live.md): mở sổ, tháng trước, ghi phiếu hai bước, "Cần xử lý", điền giá, hỏi phụ phí.

## Bằng chứng

ĐÃ KIỂM CHỨNG trên trang thật với dữ liệu giả, 23/12/2026:

Số dòng chuyến thấy trọn khi vừa mở, tháng 30 chuyến, cùng dữ liệu và cùng cách đo cho hai bản:

| Cửa sổ | Bản trước, tháng có 0 / 3 / 9 / 20 phiếu | Bản này, tháng nào cũng vậy |
| --- | --- | --- |
| 1265×560 | 4 / 4 / 0 / 0 | 8 |
| 1280×800 | 11 / 10 / 5 / 0 | 14 |
| 1440×900 | 14 / 13 / 8 / 0 | 17 |
| 1920×1080 | 19 / 18 / 11 / 0 | 22 |
| 800×900 | 12 / 11 / 11 / 11 | 16 |
| 390×844 | 6 / 6 / 6 / 6 | 7 |

Bản trước, dòng chuyến đầu tiên lùi xuống theo số phiếu (1265×560: từ 396px tới 962px); bản này luôn ở một chỗ (246px).

Từ khi phiếu thu về một cột (23/12/2026), cột "Bản này" đúng cho tháng tới hai phiếu; tháng từ ba phiếu trở lên bảng chuyến lùi thêm 32px.

- Test mới: `test-so-khach-v7-mot-dong-browser.js` (mỗi chuyến một dòng, chấm và số đếm khớp bộ lọc, chữ bị cắt ở dòng chờ vẫn đọc đủ được); `test-so-khach-v7-kieu-o-browser.js` (tiền điều chỉnh cùng kiểu với tiền chuyến, dòng đang rê hay đang tích một kiểu, vùng ô đang chọn đủ bốn cạnh ở cột ghim, nút tắt và viền tiêu điểm nhìn ra được); test đang lọc ở cửa sổ hẹp trong `test-so-khach-v7-ps-browser.js`; các test cũ đổi theo DOM mới, giữ điều đang kiểm.
- Lệnh lái màn và bộ quét bố cục chạy hết các trạng thái, không lỗi. Bộ quét bắt được một lỗi thật (đang lọc ở cửa sổ 800px thì ba nút hình bị cắt), đã sửa và có test giữ.
- Chạy thêm bộ test trình duyệt bằng phông rộng hơn (DejaVu, phông của máy GitHub): bắt được bốn chỗ tràn ở cửa sổ hẹp, một chỗ gặp cả với phông Windows (công thức dài che tiêu đề cột ở cửa sổ 1180–1250px). Đã sửa và có test giữ: tên khách dài xuống dòng, vạch chia đứng yên khi đổi tháng, công thức dài bỏ tên ô.
- Đọc web thật (chỉ xem) bằng bản sửa ở 1265×560, đi hết 430 tháng của 61 sổ (6015 dòng chuyến): không lỗi trang, không cuộn ngang, mọi dòng cao 35px (bản trước có 194 dòng cao 41–86px); ô bị cắt chữ còn 843 thay vì 1630, số container đúng mẫu thì không ô nào bị cắt.

Chưa đo: thời gian làm việc của người nhập trước và sau; so sau khi lên web bằng Lịch sử thao tác ([SK-001](../product/initiatives/sk-001.md)).

## Câu hỏi mở

- Không.
