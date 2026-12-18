# Chuẩn hóa giao diện: nền thành phần dùng chung

Trạng thái: phạm vi ĐÃ CHỐT (người dùng, 18/12/2026, "cải thiện lại hết"); quy ước chi tiết do Claude đề xuất, bốn mục còn ĐỀ XUẤT ([`CHUAN-GIAO-DIEN-01`](../docs/decisions/chuan-giao-dien-01.md)). Đợt 1 (spec này): dựng nền, chưa màn nào đổi. Đợt 2: áp cho từng nhóm màn theo [mục 5](#5-chia-nhóm-cho-đợt-2).

Mọi số tiền và tên trong spec, trang mẫu và test là bịa.

## Người dùng và luồng

Người dùng là kế toán và chủ sổ (trên 40 tuổi), mở nhiều màn trong một buổi: Tổng quan, Nợ tháng, Sổ khách, Việc cần làm, Bảng thu, Thu chi. Bản chấm UX/UI của người ngoài cho 6,5/10; lỗi lặp lại là mỗi màn một kiểu: cùng một ô trống mà chỗ gạch ngắn, chỗ gạch dài, chỗ để trắng; cùng nút Đóng mà chỗ giữ số đã gõ, chỗ xóa; bảng chỗ cuộn cả trang, chỗ ẩn cột. Người dùng phải học lại ở từng màn.

Kết quả cần có: một thứ ở đâu cũng trông và cư xử như nhau. Đợt 1 không đổi luồng nào của người dùng.

## Đầu ra

- Một bộ thành phần chung có test: ô tiền, hai mẫu bảng hẹp, viên lọc, nhãn, số đếm, nút, ô nhập, hộp thoại ba loại ([mục 3](#3-thành-phần-đã-dựng)).
- Quy ước ghi ở [`mockups/DESIGN.md`](../cong-no-web-handoff/preview/mockups/DESIGN.md#thành-phần-chuẩn), mục "Thành phần chuẩn" và "Typography".
- Trang mẫu `cong-no-web-handoff/preview/thanh-phan-mau.html`: mở thẳng từ ổ đĩa, bày mọi thành phần ở mọi trạng thái.
- Luật máy chặn: `lint:tok` đếm điểm gãy ngoài bộ, mức trần từng file chỉ được hạ.
- Bảng "màn → phải đổi gì" và cách chia nhóm cho đợt 2.

## 1. Kiểm kê hiện trạng

Đo trên `origin/main` tại `04adc407` (18/12/2026), thư mục `cong-no-web-handoff/preview/`, không tính `mockups/` và gói sinh `so-khach-v7-pack.*`. Có 23 trang `.html`. Đường dẫn dưới đây tính từ thư mục đó.

### 1.1 Tiền

Hàm chung đã có: `cong-no-format.js` với `full` ("1.200 đ", số âm dấu `−`, không nhận NULL), `short`, `billions`, `millions`. Ngoài ra mỗi màn tự viết thêm:

| Màn | Hàm đang dùng | Ô trống (NULL) | Số 0 | Số âm | Dấu `+` | Đơn vị |
| --- | --- | --- | --- | --- | --- | --- |
| Sổ khách | `formatVnd` tự viết, `so-khach-v7-model.js:68-72`; mỗi file UI bọc lại một lần (`so-khach-v7-ui.js:25`, `so-khach-v7-fee-ui.js:9`, `so-khach-v7-row-ask-ui.js:13`) | `–` gạch ngắn; ô phí trống để trắng (`so-khach-v7-trips-ui.js:65`) | Còn nợ bằng 0 hiện `–` (`so-khach-v7-model.js:74-76`) | `-` gạch nối ASCII (`so-khach-v7-model.js:71`) | Khoản lệch và điều chỉnh, mỗi chỗ tự ghép (`so-khach-v7-fee-ui.js:76`, `so-khach-v7-ps-ui.js:81`, `so-khach-v7-price-ui.js:821`, `so-khach-v7-edit-ui.js:415`) | Trong bảng không kèm; hộp và câu tự ghép " đ" (`so-khach-v7-cot-phi-ui.js:16`) |
| Tổng quan | `F.short`, `dashboard-v7.js:19` | | `–` gạch ngắn, lớp `zero` (`dashboard-v7.js:192`, `:363-364`) | `−` | không | rút gọn "tỷ", "triệu" |
| Nợ tháng | `F.full`, `F.millions`, `cong-no-theo-thang.js:33-39` | `—` (`:34`) | `—` (`:149`) | trong ngoặc "(0,02)" (`:39`) | không | đầu cột ghi "(triệu đồng)"; khung chi tiết cắt " đ" (`:390`), đầu cột "Số tiền (đ)" (`:461`) |
| Việc cần làm | `million` tự viết, `viec-can-lam-table.js:26-31`; `F.full` (`:226`) | `—` | số | `−` | không | triệu, không ghi đơn vị ở ô |
| Bảng thu | `number` (`bang-thu-ui.js:10`), `short` (`:11`) | `—` (`:82`) | số | theo `toLocaleString` | không | không kèm |
| Thu chi | `money`, `thu-chi-model.js:75` | `—` | "0 đ" | `−` | không | luôn kèm " đ" |
| Báo cáo tháng | `number` qua `Number()` số thực (`bao-cao-thang-ui.js:29`) | `—` | `—` ở cột tiền chuyến (`:273`) | theo `toLocaleString` | "+ " và "− " có dấu cách (`:225`) | "tr" ở cột chuyến |
| Lịch sử | `VND`, `lich-su-ghi-so-view.js:12` | `–` gạch ngắn | số | `-` | theo câu của Sổ khách (`so-khach-v7-lich-su-cau.js:45`) | không kèm |
| Đội xe, Bảng kê | `fmt` trên kiểu `Number`, `doi-xe-model.js:25`; `fmtDau` (`:26`) | để trắng | số | `−` | `fmtDau` | không kèm |
| Máy chạy | `money`, `may-chay-model.js:8-9`; chép lại ở `may-chay-booking.js:42` | `—` | "0đ" | `-` | không | "đ" dính liền số |
| Đòi nợ | `F.short`, `F.full`, `doi-no.js:110-111` | | số | `−` | không | theo `F` |
| Chat Zalo | `number`, `zalo-chat.js:29`: NULL thành 0 | **hiện 0** | số | | không | `full` ở dòng hẹn trả (`:311-313`) |
| Hỏi đáp | `F.full`, `hoi-dap-man.js:56-62` | `—` (`:19`) | số | `−` | không | " đ" |
| Debit note | nhóm phẩy, số âm trong ngoặc (`debit-note-print.js:7`, `debit-note-v4.js:15-17`) | | | ngoặc | | chứng từ gửi khách: giữ nguyên |

Khoản chưa tính: chỉ Sổ khách có, ở ô Khác: số nhạt lớp `.ps-suggest`, không vào dòng Cộng (`so-khach-v7-ps.css:22`, `so-khach-v7-ps-ui.js:67-74`, [`PS-O-KHAC-01`](../docs/decisions/ps-o-khac-01.md)). Quy ước chung lấy đúng cách này.

Kết luận: ba ký hiệu cho ô trống (`—` ở 34 file, `–` ở 22 file, để trắng), ba kiểu số âm (`-`, `−`, ngoặc), bốn kiểu đơn vị. Hai chỗ sai về nghĩa chứ không chỉ về kiểu: Chat Zalo đổi NULL thành 0, Báo cáo tháng và Đội xe định dạng qua số thực.

### 1.2 Viên lọc, nhãn trạng thái, số đếm

110 tên lớp cho ba việc; bo góc 5, 6, 9, 10, 14, 15, 16, 20px và viên thuốc; độ đậm từ 400 tới 800. Tên và dòng khai báo đầu tiên:

| Màn (file CSS) | Viên lọc | Nhãn trạng thái | Số đếm |
| --- | --- | --- | --- |
| Khung chung | | `cong-no-theme.css:100` `.tag` | `app-nav.css:35` `.badge`, `:70` `.tab-badge` |
| Tổng quan (`dashboard-v7.css`) | `:220-221` `.risk-chips`, `.rchip` | `:120` `.pill`, `:158` `.scope-tag`, `:241` `.new-tag`, `:100` `.export-status` | `:237` `.rdot` |
| Nợ tháng (`cong-no-theo-thang.css`) | `:39` `.only-chip` | `:15` `.status`, `:152` `.tag` | |
| Sổ khách (`so-khach-v7*.css`) | `so-khach-v7-priority.css:83` `.month-chip`, `so-khach-v7.css:561` `.image-chip` | `so-khach-v7.css:108` `.fee-tag`, `:343` `.sheet-tag`, `:482` `.moved-tag`, `:519` `.row-tag`, `so-khach-v7-priority.css:256` `.pay-tag`, `so-khach-v7-phone.css:3` `.ph-tag` | `so-khach-v7.css:52` `.badge`, `so-khach-v7-phone.css:134` `.pay-count` |
| Việc cần làm (`viec-can-lam.css`) | `:34` `.filter-chip` | `:49` `.work-pill`, `:99` `.viec-status` | `:27` `.band-count` |
| Bảng thu (`bang-thu.css`) | | `:34` `.pill` | `:101` `.c-count`, `:197` `.td-count` |
| Thu chi (`thu-chi.css`) | `:42` `.tc-chip` | `:36` `.tc-pill`, `:63` `.tc-kind`, `:72` `.tc-status`, `:20` `.tc-newpill` | |
| Báo cáo tháng (`bao-cao-thang.css`) | `:88-89` `.chips`, `.chip` | `:42` `.flag` | |
| Lịch sử (`lich-su-ghi-so.css`) | `:23` `.ls-chip` | `:28` `.ls-state` | |
| Đòi nợ (`doi-no.css`) | `:3` `.chip` | | |
| Đội xe (`doi-xe.css`, `doi-xe-thu.css`) | `doi-xe.css:55-56` `.dx-chips`, `.dx-chip` | `doi-xe.css:131` `.dx-tag`, `doi-xe-thu.css:21` `.dxt-pill` | |
| Máy chạy (`may-chay.css`) | | `:5` `.status`, `:41` `.tag`, `:81` `.bk-status` | |
| Khách, Loại phụ phí, Người dùng | `khach.css:42` `.kh-chip` | `khach.css:10` `.kh-tag`, `:40` `.kh-kind`, `loai-phu-phi.css:14` `.lpp-tag` | `nguoi-dung.css:31` `.nd-count` |
| Bot Zalo, Nối WeChat, Chat Zalo | `zalo-chat.css:81` `.chip` | `bot-zalo.css:22` `.bz-status`, `:102` `.bz-pill`, `zalo-chat.css:75` `.new-pill` | `bot-zalo.css:40` `.count`, `noi-wechat.css:11` `.nwx-count`, `zalo-chat.css:20` `.count` |
| Hỏi đáp, Theo dõi việc | `hoi-dap-trang.css:51` `.hdt-chip`, `theo-doi-viec.css:11` `.td-chip`, `nhat-ky-cong-viec.css:81` `.fchip` | `nhat-ky-cong-viec.css:83` `.tag` | `theo-doi-viec.css:19` `.td-count`, `nhat-ky-cong-viec.css:94` `.count` |

Tên `.tag`, `.chip`, `.pill`, `.badge`, `.count`, `.status` mỗi tên có 2–4 định nghĩa khác nhau ở các file khác nhau: không thể dùng lại tên đó cho lớp chung, nên lớp chung mang tiền tố `cn-`.

### 1.3 Hộp thoại

| Màn | Cách dựng | Đóng / nút phụ | Esc | Bấm nền | Chữ đã gõ khi đóng |
| --- | --- | --- | --- | --- | --- |
| Sổ khách, khung ghi phiếu | ngăn kéo tự dựng, `so-khach-v7-entry-ui.js:183-195` | "Đóng": ẩn khung, không xóa ô (`:226-231`) | bước xem lại thì lùi về bước nhập, bước nhập thì đóng (`:487-497`) | | **giữ, mở lại không báo gì**; chỉ xóa sau khi ghi (`:233-241`) |
| Sổ khách, hỏi xóa hay hủy dòng | `role=dialog aria-modal`, `so-khach-v7-row-ask-ui.js:83` | "Thôi" | Thôi (`:245`) | Thôi (`:238`) | |
| Sổ khách, hỏi lại phụ phí | `so-khach-v7-fee-ui.js:32` | "Thôi" | Thôi (`:101`) | Thôi (`:98`) | |
| Sổ khách, bảng giá | `so-khach-v7-price-ui.js:167-168` | "Đóng" | đóng | đóng, trừ khi đang ở bước xem lại (`:950`) | bỏ |
| Sổ khách, debit note / VAT / sửa dòng / cấn trừ | `so-khach-v7-debit-ui.js:31-32`, `so-khach-v7-vat-ui.js:16-17`, `so-khach-v7-edit-ui.js:177-178`, `so-khach-v7-offset-ui.js:70` | "Đóng" | đóng (`so-khach-v7-debit-ui.js:599`, `so-khach-v7-offset-ui.js:203`) | đóng (`so-khach-v7-debit-ui.js:538`, `so-khach-v7-vat-ui.js:140`) | bỏ |
| Đội xe, Bảng kê | `role=dialog` + `cong-no-modal.js`, `doi-xe-ui.js:671,700,725`, `doi-xe-thu-ui.js:611` | "Bỏ" (`doi-xe-ui.js:666`), "Đóng" (`:708`) | đóng (`:1002`) | đóng (lớp nền mang `data-act="dong"`) | bỏ |
| Khách, thêm khách | `<dialog>.showModal()`, `khach-ui.js:272` | "Thôi" | đóng, đang gửi thì chặn (`:322`) | đóng (`:325`) | giữ, không báo (`:327`) |
| Người dùng, thêm người | `<dialog>`, `nguoi-dung-ui.js:273` | "Thôi" | đóng | đóng (`:277`) | bỏ (`:279-280`) |
| Theo dõi việc | `<dialog>`, `theo-doi-viec-ui.js:176`, `theo-doi-viec-xem.js:110` | "Đóng" | đóng | đóng cả hộp có ô nhập (`theo-doi-viec-ui.js:228`) | bỏ |
| Chat Zalo | `<dialog>`, `zalo-chat.js:380,443,486,740` | nút `[data-close]` (`:525`) | đóng | hộp nhập không đóng; hộp xem ảnh đóng (`:742`) | bỏ, xóa lúc mở (`:373`) |
| Hỏi đáp, lời dặn | `<dialog>`, `hoi-dap-loi-dan.js:88` | `[data-dong]` (`:92-93`) | đóng | | |
| Bot Zalo, xem ảnh | `<dialog>`, `bot-zalo-anh.js:89` | | đóng | đóng (`:91`) | |
| Việc cần làm, xem lại phiếu | khung `role=dialog` không chặn, `viec-can-lam-table.js:153`, `viec-can-lam.js:521,771` | | | | |
| Nợ tháng, ngăn kéo khách | `aria-modal=false`, `cong-no-theo-thang.html:61` | "Đóng" | đóng (`cong-no-theo-thang.js:581`) | | |
| Thu chi, khung chi tiết | khung bên, `thu-chi-ui.js:545` | | đóng | | |

Kết luận: bấm nền có ba nghĩa (đóng, Thôi, không làm gì), kể cả đóng hộp đang nhập dở (Theo dõi việc, Khách, Người dùng). Chữ đã gõ có ba số phận (bỏ, giữ không báo, xóa lúc mở lại). Nút thoát có ba tên: Đóng, Thôi, Bỏ (`doi-xe-ui.js:666`, `zalo-chat.html:88`). Không màn nào dùng nút "Hủy" đứng một mình để thoát hộp; "Hủy" chỉ có trong "Hủy phiếu", "Hủy dòng".

Lỗi người kiểm thử nêu (nhập phiếu, Xem lại, Đóng, mở lại vẫn còn số cũ mà không báo) nằm ở dòng đầu bảng. Trên `origin/main` chưa có bản sửa. Phiên "Kiểm thử UX/UI website" đang sửa theo hướng giữ nháp và báo; quy ước hộp nhập ở đây tổng quát hóa đúng hướng đó.

### 1.4 Bảng và màn hẹp

| Màn | Bảng | Cách xử lý màn hẹp hiện tại |
| --- | --- | --- |
| Nợ tháng | ma trận `.heat`, cột đầu ghim (`cong-no-theo-thang.css:51,61`) | Tới 1100px cuộn trong `.table-wrap`, bảng tối thiểu 1080px (`:167-171`); 761–1100px ghim thêm cột cuối (`:173-177`); tới 760px ẩn bảng, dựng danh sách `.phone-list` riêng (`:220-224`) |
| Tổng quan | `.dtable` trong `.tbl-wrap` (`dashboard-v7.css:253-254`) | 701–1009px bỏ cột STT, thanh hạn trả và cho đầu cột xuống dòng để bảng vừa khung (`:275-282`); tới 700px ẩn thêm sáu loại cột (`:442-443`) |
| Sổ khách | `.ledger` | Tới 760px còn ba cột, bấm dòng mở khung chi tiết (`so-khach-v7-phone.css:37-108`) |
| Việc cần làm | `.work-table` tối thiểu 860px trong `.work-scroll` (`viec-can-lam.css:37-38`) | Cuộn trong khung; danh sách chi tiết là lưới cột cố định (`:65`) |
| Bảng thu | bảng `.thu` (`bang-thu-ui.js:151,209`) | Tới 760px ẩn cột phụ và cho `.list` cuộn ngang (`bang-thu.css:193-198`) |
| Báo cáo tháng | `.sum-table`, `.trip-table`, `.cust-table` | Tới 900px mỗi dòng thành khối lưới (`bao-cao-thang.css:157-204`) |
| Lịch sử | `.act-table` tối thiểu 900px trong `.act-scroll` (`lich-su-ghi-so.css:33-34`) | Tới 760px mỗi dòng thành lưới (`:63-69`) |
| Thu chi | các dòng là lưới, không phải `<table>` | Tới 1000px xếp lại vùng lưới (`thu-chi.css:129-130`) |
| Máy chạy | `.jobwrap`, `.bk-tablewrap` | Cuộn trong khung (`may-chay.css:55,106`) |
| Đội xe, Bảng kê | `.dx-scroll`, `.dxt-scroll` | Cuộn trong khung |

Kết luận: đã có đủ cả hai cách làm (cuộn trong khung có ghim cột; mỗi dòng thành khối), nhưng mỗi màn tự viết, gãy ở mốc khác nhau (700, 760, 900, 1000, 1009, 1100), và có hai kiểu nên bỏ: ẩn cột không có chỗ khác để xem (Bảng thu), dựng danh sách thứ hai song song với bảng (Nợ tháng).

### 1.5 Điểm gãy

95 điều kiện bề rộng, 27 mốc px khác nhau:

| Mốc (px) | Số lần | Ghi chú |
| --- | --- | --- |
| 760 và 761 | 44 | đa số màn |
| 700 và 701 | 10 | Tổng quan, Sổ khách, Thu chi, Việc cần làm |
| 1100 và 1101 | 9 | Nợ tháng, Sổ khách, Theo dõi việc |
| 1009, 1010 và 1011 | 6 | Tổng quan, Nhật ký, Theo dõi hôm nay |
| 640 | 3 | Theo dõi việc |
| 900 | 4 | Báo cáo tháng, Nợ tháng, Tổng quan, Thông tin cty |
| 1099, 1199, 1200 | 6 | Tổng quan |
| 380, 560, 600, 980, 1000, 1060, 1180, 1264, 1279, 1599, 1640, 1877, 1878 | mỗi mốc 1–2 | rải rác |

JavaScript hỏi bề rộng ở 7 chỗ; hai chỗ ngoài bộ: `bao-cao-thang-ui.js:24` (900), `so-khach-v7-ui.js:713` (1877).

Chọn 760 và 1100 vì hai mốc này đã chiếm 53 trên 95 điều kiện; các mốc 700, 900, 1000, 1010 chỉ lệch vài chục px so với hai mốc đó mà không ứng với loại máy nào khác. Sau khi chọn, còn 43 điều kiện ngoài bộ ở 16 file (kể cả JavaScript), `scripts/css-tokens-baseline.json` ghi mức trần từng file dưới khóa `gay`.

### 1.6 Độ đậm chữ

679 khai báo `font-weight` bằng số trong `.css` và `.html`: 400 có 93, 500 có 9, 600 có 370, 700 có 196, 800 có 11. Tức 577 khai báo là 600 trở lên. Riêng `so-khach-v7.css` có 61 lần 700; `dashboard-v7.css` 19; `cong-no-theo-thang.css` 14; `doi-xe.css` 13. Ô thân bảng đậm 700 ở nhiều màn: `bao-cao-thang.css:38`, `so-khach-v7-priority.css:259`, `cong-no-theo-thang.css:70`. Mức 800 dùng cho nhiều số trên cùng màn ở Bảng thu (4 chỗ) và Thu chi (3 chỗ).

## 2. Quy ước

Bản đầy đủ ở [`mockups/DESIGN.md`](../cong-no-web-handoff/preview/mockups/DESIGN.md#thành-phần-chuẩn). Mỗi quy ước một dòng, kèm lý do chọn:

| # | Quy ước | Vì sao |
| --- | --- | --- |
| 1 | Ô chưa có số là `—`, chữ nhạt; không phải 0 | [`ux-guidelines.md`](../docs/ux-guidelines.md) đã ghi `—`; AGENTS.md: NULL khác 0 |
| 2 | Số 0 là `0`, nhạt trong bảng | để gạch chỉ có một nghĩa; ba màn đang quen gạch thì chờ ĐỀ XUẤT (b) |
| 3 | Số âm: dấu trừ `−` sát số, không đỏ | `−` rộng bằng `+` nên cột không lệch; đỏ để dành cho việc phải xử lý |
| 4 | Khoản chưa tính: số hiện thẳng trong ô, nhạt, không `+`, không vào tổng | người dùng chốt ở `PS-O-KHAC-01`; chú thích rê chuột không dùng được trên điện thoại |
| 5 | Dấu `+` chỉ cho khoản cộng thêm và khoản lệch | theo Sổ khách: số dư có `+` dễ đọc nhầm thành khoản phát sinh |
| 6 | "đ": đầu cột ghi một lần; số đứng một mình kèm " đ" | cột số sạch, so được; số lẻ loi thiếu đơn vị thì không biết là tiền |
| 7 | Một hàm: `CongNoFormat.money` / `moneyHtml`, BigInt | bỏ hơn 15 hàm tự viết, trong đó hai hàm đi qua số thực |
| 8 | Hai mẫu bảng hẹp; trang không cuộn ngang, một thanh cuộn trong bảng | đã là hai cách làm tốt nhất đang có; bỏ ẩn cột và danh sách song song |
| 9 | Điểm gãy 760 và 1100 | mục 1.5 |
| 10 | `cn-chip`, `cn-tag`, `cn-count` | mục 1.2 |
| 11 | Hộp xem: Đóng, Esc, bấm nền đều đóng | không có gì để mất |
| 12 | Hộp nhập: Đóng và Esc giữ nháp, báo "Nháp chưa ghi", có "Xóa nháp"; bấm nền không làm gì | bấm trượt hay nhầm Đóng không được làm mất chữ; mở lại thấy số cũ thì phải biết đó là nháp |
| 13 | Hộp hỏi: "Thôi" đứng trước, nhận tiêu điểm; Esc là Thôi; bấm nền không làm gì | Enter lỡ tay không được xóa hay hủy |
| 14 | "Hủy" không làm nút thoát hộp | trên web này "Hủy" là hủy phiếu, hủy dòng, bắt buộc lý do |
| 15 | Đang gửi lệnh thì hộp không đóng; lỗi hiện trong hộp | người dùng phải thấy kết quả của lệnh mình vừa bấm |
| 16 | Độ đậm: 400 ô bảng, 600 nhãn và đầu cột, 700 tiêu đề và dòng cộng, 800 một số mỗi màn | mục 1.6: khi 85% là đậm thì không còn gì nổi |

Bốn mục ĐỀ XUẤT chờ người dùng chọn: (a) số âm của ma trận Nợ tháng bỏ ngoặc; (b) ô bằng 0 bỏ gạch ở ba màn; (c) bậc màn rộng 1600px; (d) Đóng hộp nhập giữ nháp hay bỏ. Chi tiết ở [quyết định](../docs/decisions/chuan-giao-dien-01.md#đề-xuất-chờ-người-dùng-chọn).

## 3. Thành phần đã dựng

| Thành phần | Tên | File |
| --- | --- | --- |
| Chữ của ô tiền | `CongNoFormat.money(value, { unit, sign, paren, zeroDash })` | `cong-no-format.js` |
| Ô tiền dạng HTML | `CongNoFormat.moneyHtml(value, { unit, sign, pending, paren, zeroDash, tag, cls })`, `moneyClass`, `amountOrNull`, `BLANK`, `MINUS` | `cong-no-format.js` |
| Kiểu ô tiền | `.cn-money` + `.is-blank`, `.is-zero`, `.is-pending`, `.is-negative`; `.cn-pair` (nhãn trái, số phải); `.cn-sr` (chữ cho trình đọc màn hình) | `cong-no-thanh-phan.css` |
| Bảng | `.cn-table-wrap` (khung cuộn, không tự vẽ viền: viền là của thẻ `.card` chứa nó), `.cn-table`, `.cn-pin`, `.cn-pin-end`, `.is-key`, `tr.is-total`, `.is-stack`; biến `--cn-pin` | `cong-no-thanh-phan.css` |
| Bảng, phần JavaScript | `CongNoThanhPhan.table(wrap, { label })`: nhãn cho mẫu 2, vai trò ARIA, khung cuộn nhận tiêu điểm, `data-scrolled` | `cong-no-thanh-phan.js` |
| Viên lọc | `.cn-chips`, `.cn-chip` (`aria-pressed`), `.cn-chip.is-applied`, `.cn-chip-x` | `cong-no-thanh-phan.css` |
| Nhãn trạng thái | `.cn-tag` + `.is-critical`, `.is-warning`, `.is-ok`, `.is-credit`, `.is-info` | `cong-no-thanh-phan.css` |
| Số đếm | `.cn-count`, `.is-alert` | `cong-no-thanh-phan.css` |
| Nút, ô nhập | `.cn-btn` + `.is-primary`, `.is-danger`, `.is-quiet`; `.cn-field`, `.cn-input`, `.cn-error` | `cong-no-thanh-phan.css` |
| Hộp thoại | `CongNoModal.open({ kind, title, body, actions, draftKey, wide, onEscape, onClose })` trả `{ el, body, close, done, busy, error, clearDraft }`; Enter trong ô nhập một dòng của hộp nhập là bấm nút chính; `onClose(reason, how)` nhận lý do (`dong`, `thoi`, `xong`) và cách đóng (`nut`, `esc`, `nen`, `lenh`); kiểu `.cn-dialog-layer`, `.cn-dialog`, `.cn-dialog-head`, `-body`, `-foot`, `.cn-draft` | `cong-no-modal.js`, `cong-no-thanh-phan.css` |
| Luật máy | loại đếm `gay` | `scripts/check-css-tokens.js`, `scripts/css-tokens-baseline.json` |
| Trang mẫu | | `thanh-phan-mau.html`, `thanh-phan-mau.css`, `thanh-phan-mau.js` |

Cách dùng ở một màn: nạp `cong-no-thanh-phan.css` sau `cong-no-theme.css`; nạp `cong-no-modal.js` và `cong-no-thanh-phan.js` khi cần hộp thoại hay bảng. Mọi lớp dùng biến màu và bo góc của `cong-no-theme.css`; trang chưa nạp theme (Sổ khách) phải có các biến cùng tên trong `:root` của mình. `cong-no-thanh-phan.css` không đổi kiểu của thẻ trần, nên nạp vào màn cũ không làm đổi gì cho tới khi phần tử mang lớp `cn-…`.

`cong-no-format.js` và `cong-no-modal.js` nằm trong gói Sổ khách: PR nào đổi hai file này phải dựng lại gói bằng `node scripts/build-so-khach-pack.js`.

## 4. Màn → phải đổi gì

| Màn | Tiền | Bảng hẹp | Điểm gãy ngoài bộ | Viên, nhãn, đếm | Hộp thoại | Độ đậm |
| --- | --- | --- | --- | --- | --- | --- |
| Sổ khách | `formatVnd`, `formatOutstanding` gọi `money`; `–` thành `—`, `-` thành `−`; bỏ các chỗ tự ghép `+` và " đ" | giữ mã điện thoại riêng (mẫu 2 có sẵn) | 7: 700 (4 chỗ), 1877, 1878, một chỗ JS | `.badge`, `.month-chip`, `.pay-tag`, `.fee-tag`, `.row-tag`, `.sheet-tag`, `.moved-tag`, `.ph-tag`, `.pay-count` về lớp chung | khung ghi phiếu: báo nháp; 8 hộp còn lại theo ba loại; hộp hỏi: bấm nền đang là Thôi, đổi thành không làm gì; giữ dòng ghi cách trả lời của `GHI-CAU-BAO-01` bằng tham số thứ hai của `onClose` | 61 lần 700 ở `so-khach-v7.css`; `pay-list td.num` về 400 |
| Tổng quan | ô 0 theo ĐỀ XUẤT (b); `–` thành `—` | bảng khách: mẫu 1 ở 761–1100, mẫu 2 tới 760 | 17 | `.rchip`, `.pill`, `.scope-tag`, `.new-tag`, `.rdot` | khung chọn tháng là hộp xem | 19 lần 700; còn một số 800 |
| Nợ tháng | số âm theo ĐỀ XUẤT (a); ô 0 theo (b) | ma trận: mẫu 1, ghim hai cột; bỏ `.phone-list` song song hoặc ghi rõ vì sao giữ | 2: 560, 900 | `.only-chip`, `.status`, `.tag` | ngăn kéo khách là hộp xem | 14 lần 700; dòng nhóm về 600 |
| Việc cần làm | `million` tự viết về `F.millions` hoặc `money` | `.work-table`: mẫu 1 | 2: 700, 1060 | `.filter-chip`, `.work-pill`, `.viec-status`, `.band-count` | khung xem lại phiếu là hộp nhập (giữ nháp) | một số 800 |
| Bảng thu | `number` về `money` | bỏ ẩn cột: mẫu 2 tới 760 | 0 | `.pill`, `.c-count`, `.td-count` | | 800 dùng 4 chỗ, còn 1 |
| Thu chi | `money` về hàm chung; "0 đ" giữ | dòng lưới: giữ, gãy ở 760 và 1100 | 2: 700, 1000 | `.tc-chip`, `.tc-pill`, `.tc-kind`, `.tc-status`, `.tc-newpill` | khung chi tiết là hộp xem | 800 dùng 3 chỗ, còn 1 |
| Báo cáo tháng | **bỏ `Number()`**, dùng `money`; "+ " thành `+` sát số | khối lưới tới 900 thành mẫu 2 tới 760, mẫu 1 ở 761–1100 | 3: 380, 900, một chỗ JS | `.chip`, `.flag` | | `sum-table td` 700 về 400, dòng cộng 700 |
| Lịch sử | `VND` về `money`; `–` thành `—` | `.act-table`: mẫu 2 tới 760 (đã gần đúng) | 0 | `.ls-chip`, `.ls-state` | | |
| Đòi nợ | giữ `F.short`, `F.full` | | 0 | `.chip` | | |
| Chat Zalo | **`number` không đổi NULL thành 0** | | 0 | `.chip`, `.new-pill`, `.count` | hộp nhập giữ nháp thay vì xóa lúc mở | |
| Đội xe, Bảng kê | `fmt` trên `Number` về `money` (BigInt); ô trống `—` thay để trắng | `.dx-scroll`, `.dxt-scroll`: mẫu 1 | 0 | `.dx-chip`, `.dx-tag`, `.dxt-pill` | "Bỏ" thành "Thôi"; bấm nền không đóng hộp nhập | 13 lần 700 |
| Máy chạy | `money` về hàm chung; "0đ" thành "0 đ"; `-` thành `−`; bỏ bản chép ở `may-chay-booking.js:42` | mẫu 1 | 1: 980 | `.status`, `.tag`, `.bk-status` | | 25 lần 600 |
| Khách, Người dùng, Loại phụ phí | | | 0 | `.kh-chip`, `.kh-tag`, `.kh-kind`, `.lpp-tag`, `.nd-count` | `<dialog>` thêm khách, thêm người: bấm nền không đóng, giữ nháp có báo | |
| Thông tin cty, Nối WeChat, Bot Zalo | | | 1: 900 (Thông tin cty) | `.bz-status`, `.bz-pill`, `.count`, `.nwx-count` | hộp xem ảnh là hộp xem (đã đúng) | |
| Hỏi đáp | giữ `F.full` | | 0 | `.hdt-chip` | hộp lời dặn là hộp nhập | |
| Theo dõi việc, Nhật ký | | | 6: 640 (3 chỗ), 600, 1011 (2 chỗ) | giữ kiểu GitHub có chủ đích | hộp có ô nhập: bấm nền không đóng | 500 dùng 7 chỗ (`theo-doi-kieu-github.css`, `theo-doi-hom-nay*.css`): giữ, theo kiểu GitHub |
| Khung chung (theme, menu) | | | 2: 1180, 1279 ở `cong-no-theme.css` | `.tag` của theme trỏ về `.cn-tag`; `.badge` của menu | | |

## 5. Chia nhóm cho đợt 2

Mỗi nhóm một phiên, một nhánh, một PR; file không chồng nhau. File dùng chung giữa các nhóm ghi rõ nhóm nào giữ.

| Nhóm | Màn | File giữ | Độ khó | Ghi chú |
| --- | --- | --- | --- | --- |
| A | Sổ khách | `so-khach-v7-*.js`, `so-khach-v7*.css`, `so-khach-v7-live.html`, `so-khach-v7.html`, gói sinh; **giữ `so-khach-v7-model.js`** | **Phức tạp, cần model mạnh** | 9 hộp, hơn 10 chỗ ghép tiền, 61 lần 700; đụng đường ghi tiền nên chạy đủ test Sổ khách; phải khai biến theme trong `so-khach-v7-priority.css`; chờ bản sửa khung ghi phiếu của phiên kiểm thử merge trước |
| B | Tổng quan, Nợ tháng, Đòi nợ, Chat Zalo | `dashboard-v7.*`, `tong-quan-*.js`, `xuat-so.js`, `dashboard-v7-model.js`, `cong-no-theo-thang.*`, `doi-no.*`, `zalo-chat.*`; **giữ `dashboard-v7.css`** | **Phức tạp, cần model mạnh** | 19 điểm gãy ngoài bộ; hai ĐỀ XUẤT (a), (b) rơi vào nhóm này: chưa chọn thì gọi `paren`, `zeroDash` |
| C | Việc cần làm, Bảng thu, Thu chi, Lịch sử, Báo cáo tháng | `viec-can-lam.*`, `viec-can-lam-table.js`, `bang-thu*`, `thu-chi*`, `lich-su-ghi-so*`, `bao-cao-thang*` | Vừa | nhiều bảng đổi sang mẫu 2; Báo cáo tháng bỏ số thực |
| D | Đội xe, Bảng kê, Máy chạy, hàng chờ Sheet | `doi-xe*`, `doi-xe-thu*`, `may-chay*`, `sheet-trip-queue-live.*` | Vừa | đổi `Number` sang BigInt ở Đội xe: kiểm cả model |
| E | Khách, Người dùng, Loại phụ phí, Thông tin cty, Nối WeChat, Bot Zalo; khung chung | `khach*`, `nguoi-dung*`, `loai-phu-phi*`, `thong-tin-cty*`, `noi-wechat*`, `bot-zalo*`; **giữ `nguoi-dung.css`, `cong-no-theme.css`, `app-nav.*`, `presence.*`, `ban-moi.*`, `cong-no-thong-bao.*`** | Nhẹ | phần khung chung (hai mốc 1180, 1279 của menu, `.tag` của theme) merge sau cùng vì đụng mọi màn |
| F | Hỏi đáp, Theo dõi việc, Nhật ký | `hoi-dap-*`, `theo-doi-*`, `nhat-ky-*`, `octicons-github.js` | Nhẹ | Theo dõi việc giữ kiểu GitHub: chỉ đổi điểm gãy và nghĩa bấm nền |

Thứ tự: A và B trước (người dùng mở nhiều nhất, và quyết định ĐỀ XUẤT rơi vào đó); C, D, E, F chạy song song được. `so-khach-v7-model.js` còn được Lịch sử và Việc cần làm nạp: nhóm C chỉ gọi, không sửa. Mỗi PR hạ mức trần `gay` và các loại khác của file mình sửa bằng `node scripts/check-css-tokens.js --update`.

Phiên kiểm thử màn hẹp (test quét mọi màn ở 390, 800, 1280px) là lưới chung cho cả đợt 2; test của trang mẫu chỉ giữ thành phần chung.

## 6. Lỗi thấy ở màn khi kiểm kê

Không sửa trong đợt 1; ghi để nhóm tương ứng xử lý.

1. Sổ khách: đóng khung ghi phiếu rồi mở lại vẫn còn số cũ, không báo gì (`so-khach-v7-entry-ui.js:226-231`). Phiên kiểm thử đang sửa.
2. Chat Zalo: `number` đổi NULL thành 0 (`zalo-chat.js:29`), trái luật NULL khác 0.
3. Báo cáo tháng: định dạng tiền qua `Number()` (`bao-cao-thang-ui.js:29`); Đội xe tính và định dạng bằng `Number` (`doi-xe-model.js:25`). Chưa thấy số sai vì số tiền hiện có nhỏ hơn 2^53, nhưng trái luật VND nguyên chính xác bằng BigInt.
4. Theo dõi việc, Khách, Người dùng: bấm trượt ra nền là đóng hộp đang nhập dở (`theo-doi-viec-ui.js:228`, `khach-ui.js:325`, `nguoi-dung-ui.js:277`).
5. Bảng thu trên điện thoại ẩn cột phụ, không có chỗ khác để xem (`bang-thu.css:193-198`).
6. Chỉ ba trang nạp `cong-no-modal.js` (Đội xe, Bảng kê, gói Sổ khách); các trang dùng `<dialog>` chặn nền nhờ trình duyệt, các khung `role=dialog` tự dựng còn lại không chặn.

## Nguồn quyết định

- [`CHUAN-GIAO-DIEN-01`](../docs/decisions/chuan-giao-dien-01.md) (quyết định này).
- [`SO-GON-08`](../docs/decisions/so-gon-08.md) (biến chung, bo góc theo vai), [`PS-O-KHAC-01`](../docs/decisions/ps-o-khac-01.md) (số chưa tính hiện nhạt), [`DASH-10`](../docs/decisions/dash-10.md), [`AUDIT-UX-1217`](../docs/decisions/audit-ux-1217.md), [`CONG-THUC-O-01`](../docs/decisions/cong-thuc-o-01.md).
- AGENTS.md: VND nguyên chính xác; NULL khác 0; hủy phiếu bắt buộc lý do.

## Hành vi và bất biến

- Tiền tính và định dạng bằng BigInt, đủ từng đồng; hàm từ chối số thực, kiểu `Number` và chuỗi không phải số nguyên.
- NULL, `undefined`, chuỗi rỗng là "chưa có số": hiện `—`, không bao giờ thành 0 và không cộng.
- Khoản chưa tính không có `+` và không vào tổng; phần cộng do model của từng màn làm, hàm định dạng không cộng.
- Thành phần chung không gọi máy chủ, không ghi gì. Nháp của hộp nhập chỉ nằm trong bộ nhớ của tab, không vào `localStorage`, mất khi tải lại trang.
- `cong-no-thanh-phan.css` không đổi kiểu thẻ trần và không đổi selector đang có của `cong-no-theme.css`.

## Tiêu chí nghiệm thu

- [x] `node --test cong-no-web-handoff/preview/test-cong-no-format-tien.js`: ô trống khác 0, số lớn hơn 2^53 giữ đúng, từ chối số thực, `+` chỉ khi khai, lớp trạng thái, chữ cho trình đọc màn hình.
- [x] `node --test cong-no-web-handoff/preview/test-thanh-phan-mau-browser.js` ở 390, 800, 1280px: trang không cuộn ngang, không phần tử nào thò ra ngoài, ô tiền cùng cột một mép phải, hai mẫu bảng, viên lọc, ba loại hộp thoại (Đóng, Thôi, Esc, bấm nền, nháp, đang gửi lệnh, hộp chồng hộp), độ đậm.
- [x] Chạy thêm một lượt test trang mẫu với phông DejaVu Sans (phông của runner Linux, rộng hơn Segoe UI khoảng 18%).
- [x] `node --test scripts/test-check-css-tokens.js`: loại `gay` đếm đúng `@media`, cú pháp khoảng, chuỗi trong JavaScript; `@container` không tính.
- [x] `node scripts/ui-capture.js` trên trang mẫu (mục "Ảnh chụp giao diện"): 5 trạng thái × 4 khung, không còn phát hiện nào.
- [x] `npm run check:may` và `node scripts/check-secrets.js` xanh ở máy.
- [ ] `ci-ok` xanh trên GitHub (bộ test trình duyệt đầy đủ chỉ chạy ở đó; kết quả ghi ở PR).
- [ ] Người dùng mở trang mẫu, chọn bốn mục ĐỀ XUẤT.
- [ ] Đợt 2: từng nhóm màn theo mục 4 và 5.

## Ảnh chụp giao diện

Trang mẫu chạy thẳng, không cần bản thử: `node scripts/ui-capture.js --spec specs/chuan-hoa-giao-dien.md --root cong-no-web-handoff/preview --out <thư mục ảnh>`.

Lượt đo 18/12/2026: 20 ảnh, không phát hiện nào. Lượt đầu có ba loại phát hiện, đã sửa ở thành phần chung chứ không ở trang mẫu: khung bảng tự vẽ viền nên thành thẻ lồng trong thẻ (bỏ viền của `.cn-table-wrap`); đầu cột rớt hai dòng ở 390px (đầu cột không còn được xuống dòng); nút "Thôi" được hộp hỏi đặt tiêu điểm mà không có viền (nút ở chân hộp luôn hiện viền khi có tiêu điểm). Trạng thái 2 lọc bằng bàn phím: viên bấm bằng chuột không hiện viền tiêu điểm, đúng theo `:focus-visible`, và công cụ đo báo chỗ đó là lỗi.

```json
{
  "page": "thanh-phan-mau.html",
  "viewports": [[1280, 560], [1265, 560], [800, 700], [390, 800]],
  "states": [
    {"name": "1-trang-mau", "note": "Mở trang mẫu, chưa bấm gì", "fullPage": true},
    {"name": "2-dang-loc", "note": "Lọc bảng khách theo Quá hạn bằng bàn phím, viên đang có viền tiêu điểm", "fullPage": true,
     "steps": [{"focus": "#chips [data-group=\"qua-han\"]"}, {"press": "Enter"}]},
    {"name": "3-hop-nhap-co-nhap", "note": "Gõ ngày, Đóng, mở lại: hộp báo Nháp chưa ghi", "shot": ".cn-dialog",
     "steps": [{"click": "#open-nhap"}, {"fill": [".cn-dialog [name=\"ngay\"]", "15/12/2026"]}, {"click": ".cn-dialog-close"}, {"click": "#open-nhap"}]},
    {"name": "4-hop-hoi", "note": "Hỏi trước khi xóa dòng, tiêu điểm ở Thôi", "shot": ".cn-dialog",
     "steps": [{"click": "#open-hoi"}]},
    {"name": "5-hop-xem", "note": "Xem một phiếu thu", "shot": ".cn-dialog",
     "steps": [{"click": "#open-xem"}]}
  ]
}
```

## Phạm vi agent

- Agent: claude
- Được sửa trong đợt 1: file mới; `cong-no-web-handoff/preview/cong-no-format.js`, `cong-no-modal.js` và gói Sổ khách sinh lại; `scripts/check-css-tokens.js` kèm test và mức trần; `mockups/DESIGN.md`; `specs/`, `docs/`, `MAP.md`; một dòng khai biến toàn cục `CongNoThanhPhan` trong `eslint.config.js`.
- Cấm trong đợt 1: sửa `.html`, `.js`, `.css` của bất kỳ màn nào đang có; đổi API, DB, tiền, quyền.

## Hoàn tác

Revert PR. Không màn nào dùng thành phần mới nên không ảnh hưởng người dùng; không đụng dữ liệu. Mức trần `gay` mất theo, các loại khác không đổi.

## Bằng chứng

Ghi ở mô tả PR: lệnh đã chạy và kết quả ở máy, lượt DejaVu, `ci-ok`. Mọi bằng chứng là trên trang mẫu với dữ liệu giả; chưa có bằng chứng nào trên màn thật vì chưa màn nào đổi.

## Câu hỏi mở

- Bốn mục ĐỀ XUẤT (a)–(d) chờ người dùng.
- Ngăn kéo (Nợ tháng, Thu chi, khung ghi phiếu Sổ khách) là khung bên, không phải hộp giữa màn: đợt 2 giữ hình ngăn kéo và chỉ áp nghĩa của Đóng, Esc, nháp, hay chuyển hẳn sang `CongNoModal.open`? Đề xuất giữ hình, áp nghĩa.
- Nháp có nên sống qua tải lại trang (lưu `sessionStorage`)? Bản này không lưu, để số tiền chưa ghi không nằm lại trên máy dùng chung.
