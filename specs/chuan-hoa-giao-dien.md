# Chuẩn hóa giao diện: nền thành phần dùng chung

Trạng thái: phạm vi ĐÃ CHỐT (người dùng, 18/12/2026, "cải thiện lại hết"); quy ước chi tiết là cách làm của Claude; hai mục số âm và số 0 người dùng chốt 18/12/2026 ("Đổi sang dấu trừ và 0"); không còn mục ĐỀ XUẤT ([`CHUAN-GIAO-DIEN-01`](../docs/decisions/chuan-giao-dien-01.md)). Đợt 1 (spec này): dựng nền, chưa màn nào đổi. Đợt 2: áp cho từng nhóm màn theo [mục 5](#5-chia-nhóm-cho-đợt-2).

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

Đo trên `origin/main` tại `366d8a3d` (18/12/2026), thư mục `cong-no-web-handoff/preview/`, không tính `mockups/` và gói sinh `so-khach-v7-pack.*`. Có 23 trang `.html`. Đường dẫn dưới đây tính từ thư mục đó.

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
| Báo cáo tháng | `number` qua `Number()` số thực (`bao-cao-thang-ui.js:29`) | `—` | `—` ở cột tiền chuyến (`:272`) | theo `toLocaleString` | "+ " và "− " có dấu cách (`:225`) | "tr" ở cột chuyến |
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
| Bảng thu (`bang-thu.css`) | | `:34` `.pill` | `:103` `.c-count`, `:199` `.td-count` |
| Thu chi (`thu-chi.css`) | `:51` `.tc-chip` | `:45` `.tc-pill`, `:72` `.tc-kind`, `:81` `.tc-status`, `:20` `.tc-newpill` | |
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
| Sổ khách, khung ghi phiếu | ngăn kéo tự dựng, `so-khach-v7-entry-ui.js:189-202` | "Đóng": ẩn khung, không xóa ô (`:233-239`) | bước xem lại thì lùi về bước nhập, bước nhập thì đóng (`:499-509`) | | giữ; từ `366d8a3d` mở lại có dòng "Nháp lần trước, chưa ghi" (`:35`, `:197`) và nút "Xóa nháp" (`:50`, `:464`); xóa sau khi ghi (`:241-254`) |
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

Lỗi người kiểm thử nêu (nhập phiếu, Xem lại, Đóng, mở lại vẫn còn số cũ mà không báo) nằm ở dòng đầu bảng. Đợt kiểm thử 18/12/2026 đã sửa trên `main` (`366d8a3d`) theo hướng giữ nháp và báo; quy ước hộp nhập ở đây tổng quát hóa đúng hướng đó cho mọi hộp nhập.

### 1.4 Bảng và màn hẹp

| Màn | Bảng | Cách xử lý màn hẹp hiện tại |
| --- | --- | --- |
| Nợ tháng | ma trận `.heat`, cột đầu ghim (`cong-no-theo-thang.css:51,61`) | Tới 1100px cuộn trong `.table-wrap`, bảng tối thiểu 1080px (`:167-171`); 761–1100px ghim thêm cột cuối (`:173-177`); tới 760px ẩn bảng, dựng danh sách `.phone-list` riêng (`:220-224`) |
| Tổng quan | `.dtable` trong `.tbl-wrap` (`dashboard-v7.css:253-254`) | 701–1009px bỏ cột STT, thanh hạn trả và cho đầu cột xuống dòng để bảng vừa khung (`:275-282`); tới 700px ẩn thêm sáu loại cột (`:442-443`) |
| Sổ khách | `.ledger` | Tới 760px còn ba cột, bấm dòng mở khung chi tiết (`so-khach-v7-phone.css:37-108`) |
| Việc cần làm | `.work-table` tối thiểu 860px trong `.work-scroll` (`viec-can-lam.css:37-38`) | Cuộn trong khung; danh sách chi tiết là lưới cột cố định (`:65`); khung hẹp hơn 860px thì phần chi tiết đứng yên trong vùng đang thấy và mỗi việc thành thẻ (`:138-153`) |
| Bảng thu | bảng `.thu` (`bang-thu-ui.js:151,209`) | Tới 760px ẩn cột phụ và cho `.list` cuộn ngang (`bang-thu.css:195-200`) |
| Báo cáo tháng | `.sum-table`, `.trip-table`, `.cust-table` | Tới 900px mỗi dòng thành khối lưới (`bao-cao-thang.css:157-204`) |
| Lịch sử | `.act-table` tối thiểu 900px trong `.act-scroll` (`lich-su-ghi-so.css:33-34`) | Tới 760px mỗi dòng thành lưới (`:63-69`) |
| Thu chi | các dòng là lưới, không phải `<table>` | Tới 1000px xếp lại vùng lưới (`thu-chi.css:138-139`) |
| Máy chạy | `.jobwrap`, `.bk-tablewrap` | Cuộn trong khung (`may-chay.css:55,106`) |
| Đội xe, Bảng kê | `.dx-scroll`, `.dxt-scroll` | Cuộn trong khung |

Kết luận: đã có đủ cả hai cách làm (cuộn trong khung có ghim cột; mỗi dòng thành khối), nhưng mỗi màn tự viết, gãy ở mốc khác nhau (700, 760, 900, 1000, 1009, 1100), và có hai kiểu nên bỏ: ẩn cột không có chỗ khác để xem (Bảng thu), dựng danh sách thứ hai song song với bảng (Nợ tháng).

Đầu cột khi cuộn dọc. Đo trên bản thử dữ liệu giả ở 1280px và 800px: cuộn trang quá mép trên bảng rồi xem đầu cột còn trong khung nhìn không.

| Màn | Ghim bằng gì | 1280px | 800px |
| --- | --- | --- | --- |
| Nợ tháng | `.heat thead th{position:sticky;top:0}` (`cong-no-theo-thang.css:51`), dòng cộng `tfoot td{bottom:0}` (`:87`); `.table-wrap` không cuộn (`:46`) | ghim theo trang | **mất đầu cột**: tới 1100px `.table-wrap{overflow-x:auto}` (`:168`) thành vùng cuộn, đầu cột chỉ ghim trong khung mà khung không cuộn dọc |
| Tổng quan | `.dtable thead th{position:sticky;top:0}` (`dashboard-v7.css:269`); `.tbl-wrap` không cuộn (`:253`) | ghim theo trang | ghim theo trang |

Đọc từ CSS, chưa cuộn được trên bản thử:

- Lịch sử: đầu cột không ghim, `position` đo được là `static` ở cả hai bề rộng (`lich-su-ghi-so.css:35`); bảng nằm trong `.act-scroll{overflow-x:auto}` (`:33`). Bản thử chỉ có 12 dòng nên chưa cuộn tới mức đầu cột khuất.
- Tổng quan trên điện thoại: `thead` ghim dưới dải lọc, cách mép trên `--dt-filters` (`dashboard-v7.css:452`); dải lọc ghim `top:0` (`:464`).
- Nợ tháng mở ngăn kéo khách ở màn từ 900px: `.table-wrap` cũng thành vùng cuộn (`cong-no-theo-thang.css:137`).
- Sổ khách (bản thử chỉ có 4 dòng, trang không cuộn): chồng thanh ghim theo trang, `top` cộng từ các biến `--banner`, `--bar`, `--head`, `--chips`: `.ledger-head` (`so-khach-v7.css:38`) và dải đầu cột riêng `.trip-head-scroll`, vừa ghim theo trang vừa cuộn ngang (`so-khach-v7-priority.css:149`). Lưới trong hộp là vùng cuộn có chiều cao giới hạn: `.pm-scroll` (`so-khach-v7.css:408-411`), `.rv-list` (`:473-475`).

Rút ra: phần tử `overflow-x:auto` là vùng cuộn cho cả hai chiều, nên đầu cột bên trong không ghim theo trang được; thẻ `.card{overflow:hidden}` (`cong-no-theme.css:80`) chặn y như vậy. Quy ước 17 ở mục 2 theo hai điều này.

### 1.5 Điểm gãy

96 điều kiện bề rộng, 27 mốc px khác nhau:

| Mốc (px) | Số lần | Ghi chú |
| --- | --- | --- |
| 760 và 761 | 45 | đa số màn |
| 700 và 701 | 10 | Tổng quan, Sổ khách, Thu chi, Việc cần làm |
| 1100 và 1101 | 9 | Nợ tháng, Sổ khách, Theo dõi việc |
| 1009, 1010 và 1011 | 6 | Tổng quan, Nhật ký, Theo dõi hôm nay |
| 640 | 3 | Theo dõi việc |
| 900 | 4 | Báo cáo tháng, Nợ tháng, Tổng quan, Thông tin cty |
| 1099, 1199, 1200 | 6 | Tổng quan |
| 380, 560, 600, 980, 1000, 1060, 1180, 1264, 1279, 1599, 1640, 1877, 1878 | mỗi mốc 1–2 | rải rác |

JavaScript hỏi bề rộng ở 7 chỗ; hai chỗ ngoài bộ: `bao-cao-thang-ui.js:24` (900), `so-khach-v7-ui.js:713` (1877).

Chọn 760 và 1100 vì hai mốc này đã chiếm 54 trên 96 điều kiện; các mốc 700, 900, 1000, 1010 chỉ lệch vài chục px so với hai mốc đó mà không ứng với loại máy nào khác. Sau khi chọn, còn 43 điều kiện ngoài bộ ở 16 file (kể cả JavaScript), `scripts/css-tokens-baseline.json` ghi mức trần từng file dưới khóa `gay`.

### 1.6 Độ đậm chữ

680 khai báo `font-weight` bằng số trong `.css` và `.html`: 400 có 93, 500 có 9, 600 có 371, 700 có 196, 800 có 11. Tức 578 khai báo là 600 trở lên. Riêng `so-khach-v7.css` có 61 lần 700; `dashboard-v7.css` 19; `cong-no-theo-thang.css` 14; `doi-xe.css` 13. Ô thân bảng đậm 700 ở nhiều màn: `bao-cao-thang.css:38`, `so-khach-v7-priority.css:259`, `cong-no-theo-thang.css:70`. Mức 800 dùng cho nhiều số trên cùng màn ở Bảng thu (4 chỗ) và Thu chi (3 chỗ).

## 2. Quy ước

Bản đầy đủ ở [`mockups/DESIGN.md`](../cong-no-web-handoff/preview/mockups/DESIGN.md#thành-phần-chuẩn). Mỗi quy ước một dòng, kèm lý do chọn:

| # | Quy ước | Vì sao |
| --- | --- | --- |
| 1 | Ô chưa có số là `—`, chữ nhạt; không phải 0 | [`ux-guidelines.md`](../docs/ux-guidelines.md) đã ghi `—`; AGENTS.md: NULL khác 0 |
| 2 | Số 0 là `0`, nhạt trong bảng | để gạch chỉ có một nghĩa là chưa có số; người dùng chốt 18/12/2026 cho cả ba chỗ đang hiện gạch (Nợ tháng, bảng khách Tổng quan, Còn nợ Sổ khách) |
| 3 | Số âm: dấu trừ `−` sát số, không đỏ | `−` rộng bằng `+` nên cột không lệch; đỏ để dành cho việc phải xử lý; người dùng chốt 18/12/2026: ma trận Nợ tháng bỏ ngoặc |
| 4 | Khoản chưa tính: số hiện thẳng trong ô, nhạt, không `+`, không vào tổng | người dùng chốt ở `PS-O-KHAC-01`; chú thích rê chuột không dùng được trên điện thoại |
| 5 | Dấu `+` chỉ cho khoản cộng thêm và khoản lệch | theo Sổ khách: số dư có `+` dễ đọc nhầm thành khoản phát sinh |
| 6 | "đ": đầu cột ghi một lần; số đứng một mình kèm " đ" | cột số sạch, so được; số lẻ loi thiếu đơn vị thì không biết là tiền |
| 7 | Một hàm: `CongNoFormat.money` / `moneyHtml`, BigInt; không có tùy chọn để màn chọn kiểu riêng | bỏ hơn 15 hàm tự viết, trong đó hai hàm đi qua số thực; còn tùy chọn là còn đường cho mỗi màn một kiểu |
| 8 | Hai mẫu bảng hẹp; trang không cuộn ngang, một thanh cuộn trong bảng | đã là hai cách làm tốt nhất đang có; bỏ ẩn cột và danh sách song song |
| 9 | Điểm gãy 760 và 1100 | mục 1.5 |
| 10 | `cn-chip`, `cn-tag`, `cn-count` | mục 1.2 |
| 11 | Hộp xem: Đóng, Esc, bấm nền đều đóng | không có gì để mất |
| 12 | Hộp nhập: Đóng và Esc giữ nháp, báo "Nháp chưa ghi", có "Xóa nháp"; bấm nền không làm gì; hộp nhập bắt buộc có khóa nháp (`draftKey`), thiếu thì không mở | bấm trượt hay nhầm Đóng không được làm mất chữ; mở lại thấy số cũ thì phải biết đó là nháp |
| 13 | Hộp hỏi: "Thôi" đứng trước, nhận tiêu điểm; Esc là Thôi; bấm nền không làm gì | Enter lỡ tay không được xóa hay hủy |
| 14 | "Hủy" không làm nút thoát hộp | trên web này "Hủy" là hủy phiếu, hủy dòng, bắt buộc lý do |
| 15 | Đang gửi lệnh thì hộp không đóng; lỗi hiện trong hộp | người dùng phải thấy kết quả của lệnh mình vừa bấm |
| 16 | Độ đậm: 400 ô bảng, 600 nhãn và đầu cột, 700 tiêu đề và dòng cộng, 800 một số mỗi màn | mục 1.6: khi 85% là đậm thì không còn gì nổi |
| 17 | Đầu cột ghim khi cuộn dọc. Bảng vừa khung: trang cuộn, đầu cột ghim ở mép trên khung nhìn, cách mép `--cn-top`. Bảng rộng hơn khung: khung cuộn cả hai chiều, cao không quá khung nhìn, đầu cột ghim trong khung. Dòng cộng ghim mép dưới khi bảng mang `.is-pin-foot` | mục 1.4: giữ nguyên chỗ đang ghim theo trang ở Nợ tháng và Tổng quan, sửa chỗ Nợ tháng mất đầu cột ở 761–1100px; thanh cuộn ngang luôn trong khung nhìn |

Không còn mục ĐỀ XUẤT. (a) số âm của ma trận Nợ tháng bỏ ngoặc và (b) ô bằng 0 bỏ gạch ở ba màn: người dùng chốt 18/12/2026 trong chat với phiên điều phối, nguyên văn "Đổi sang dấu trừ và 0". (c) bậc màn rộng 1600px và (d) Đóng hộp nhập giữ nháp: cách làm của Claude. Debit note gửi khách nằm ngoài (a) và (b). Chi tiết ở [quyết định](../docs/decisions/chuan-giao-dien-01.md#bốn-mục-từng-là-đề-xuất).

## 3. Thành phần đã dựng

| Thành phần | Tên | File |
| --- | --- | --- |
| Chữ của ô tiền | `CongNoFormat.money(value, { unit, sign })` | `cong-no-format.js` |
| Ô tiền dạng HTML | `CongNoFormat.moneyHtml(value, { unit, sign, pending, tag, cls })`, `moneyClass`, `amountOrNull`, `BLANK`, `MINUS` | `cong-no-format.js` |
| Kiểu ô tiền | `.cn-money` + `.is-blank`, `.is-zero`, `.is-pending`, `.is-negative`; `.cn-pair` (nhãn trái, số phải); `.cn-sr` (chữ cho trình đọc màn hình) | `cong-no-thanh-phan.css` |
| Bảng | `.cn-table-wrap` (khung cuộn, không tự vẽ viền: viền là của thẻ `.card` chứa nó), `.cn-table`, `.cn-pin`, `.cn-pin-end`, `.is-key`, `tr.is-total`, `.is-stack`, `.is-pin-foot` (dòng cộng ghim mép dưới); biến `--cn-pin`, `--cn-top` (chiều cao các thanh ghim phía trên của màn), `--cn-table-max` (chiều cao tối đa của khung khi khung cuộn) | `cong-no-thanh-phan.css` |
| Bảng, phần JavaScript | `CongNoThanhPhan.table(wrap, { label })`: nhãn cho mẫu 2, vai trò ARIA, khung cuộn nhận tiêu điểm, `data-scrolled`; đo rồi đặt `data-fit` khi bảng vừa khung (đầu cột ghim theo trang), tự đổi khi cửa sổ đổi bề rộng | `cong-no-thanh-phan.js` |
| Viên lọc | `.cn-chips`, `.cn-chip` (`aria-pressed`), `.cn-chip.is-applied`, `.cn-chip-x` | `cong-no-thanh-phan.css` |
| Nhãn trạng thái | `.cn-tag` + `.is-critical`, `.is-warning`, `.is-ok`, `.is-credit`, `.is-info` | `cong-no-thanh-phan.css` |
| Số đếm | `.cn-count`, `.is-alert` | `cong-no-thanh-phan.css` |
| Nút, ô nhập | `.cn-btn` + `.is-primary`, `.is-danger`, `.is-quiet`; `.cn-field`, `.cn-input`, `.cn-error` | `cong-no-thanh-phan.css` |
| Hộp thoại | `CongNoModal.open({ kind, title, body, actions, draftKey, wide, hasDraft, onEscape, onClose })` trả `{ el, body, close, done, busy, error, clearDraft }`; hộp nhập thiếu `draftKey` thì ném lỗi ngay khi mở; `hasDraft()` trả false thì đóng không giữ nháp (mới chọn tháng để xem số); Enter trong ô nhập một dòng của hộp nhập là bấm nút chính; `onClose(reason, how)` nhận lý do (`dong`, `thoi`, `xong`) và cách đóng (`nut`, `esc`, `nen`, `lenh`); kiểu `.cn-dialog-layer`, `.cn-dialog`, `.cn-dialog-head`, `-body`, `-foot`, `.cn-draft` | `cong-no-modal.js`, `cong-no-thanh-phan.css` |
| Menu (19/12/2026, [MENU-COT-01](../docs/decisions/menu-cot-01.md)) | `CongNoMenu.open({ name, opener, groups, align })`, `close`, `place`, `isOpen`; `.cn-menu`, `.cn-menu-group`, `.cn-menu-label`, `.cn-menu-item`, `.cn-menu-amount` | `cong-no-menu.js`, `cong-no-thanh-phan.css` |
| Luật máy | loại đếm `gay` | `scripts/check-css-tokens.js`, `scripts/css-tokens-baseline.json` |
| Trang mẫu | | `thanh-phan-mau.html`, `thanh-phan-mau.css`, `thanh-phan-mau.js` |

Cách dùng ở một màn: nạp `cong-no-thanh-phan.css` sau `cong-no-theme.css`; nạp `cong-no-modal.js` và `cong-no-thanh-phan.js` khi cần hộp thoại hay bảng. Mọi lớp dùng biến màu và bo góc của `cong-no-theme.css`; trang chưa nạp theme (Sổ khách) phải có các biến cùng tên trong `:root` của mình. `cong-no-thanh-phan.css` không đổi kiểu của thẻ trần, nên nạp vào màn cũ không làm đổi gì cho tới khi phần tử mang lớp `cn-…`.

Bảng: đặt `.cn-table-wrap` trực tiếp trong thẻ `.card` (file chung đổi thẻ đó sang `overflow:clip` để đầu cột ghim theo trang được) và gọi `CongNoThanhPhan.table` sau mỗi lần vẽ lại. Màn có thanh ghim phía trên (thanh tên sổ, dải lọc) khai tổng chiều cao của chúng ở `--cn-top`. Không tự đặt `overflow` hay `max-height` cho khung.

`cong-no-format.js`, `cong-no-modal.js` và `cong-no-menu.js` nằm trong gói Sổ khách: PR nào đổi ba file này phải dựng lại gói bằng `node scripts/build-so-khach-pack.js`.

## 4. Màn → phải đổi gì

| Màn | Tiền | Bảng hẹp | Điểm gãy ngoài bộ | Viên, nhãn, đếm | Hộp thoại | Độ đậm |
| --- | --- | --- | --- | --- | --- | --- |
| Sổ khách (đã làm, nhóm A đợt 2) | `formatVnd`, `formatOutstanding` gọi `money`: `—` chưa có số, `−` số âm, Còn nợ bằng 0 là `0` nhạt; khoản lệch và câu "… đ" đi qua `money` (`sign`, `unit`); chép ô ra Excel đổi `−` về `-` (`so-khach-v7-copy-ui.js`) | giữ mã điện thoại riêng; sổ cái giữ `.trip-head-scroll` | 0: 700 thành 760, 1877/1878 thành 1599/1600, mốc JS 1599 | `.pay-tag`, `.fee-tag`, `.ph-tag` thành `cn-tag`; còn lại giữ (dưới bảng) | ba loại, chữ "Thôi" cho nút an toàn; hộp hỏi bấm nền không làm gì; VAT là hộp nhập có nháp; khung ghi phiếu chữ "Nháp chưa ghi" | 51 lần 700 thành 600, 9 lần giữ 700 (tiêu đề, dòng cộng); `pay-list td.num` 400 |
| Tổng quan | ô bằng 0 thành `0` nhạt (đang gạch `–`); ô chưa có số là `—` | bảng khách: mẫu 1 ở 761–1100, mẫu 2 tới 760; đầu cột giữ ghim theo trang, điện thoại khai `--cn-top` bằng chiều cao dải lọc | 17 | `.rchip`, `.pill`, `.scope-tag`, `.new-tag`, `.rdot` | khung chọn tháng là hộp xem | 19 lần 700; còn một số 800 |
| Nợ tháng | số âm bỏ ngoặc, dùng `−`; ô bằng 0 thành `0` nhạt (đang gạch `—`) | ma trận: mẫu 1, ghim hai cột; dòng cộng ghim bằng `.is-pin-foot`; ở 761–1100px đầu cột ghim trong khung (đang mất); bỏ `.phone-list` song song hoặc ghi rõ vì sao giữ | 2: 560, 900 | `.only-chip`, `.status`, `.tag` | ngăn kéo khách là hộp xem | 14 lần 700; dòng nhóm về 600 |
| Việc cần làm | ĐÃ LÀM (nhóm C): `million` bỏ; câu và số dùng `money` đủ đồng kèm đ, ô nhập giá và nút gợi ý giữ triệu vì ô nhập là triệu; phụ phí chưa tính nhạt, không `+` | mẫu 2 tới 760 (nút Mở trong sổ hiện), mẫu 1 ở 761–1100 (cột Khách và nút mở ghim); bảng xem lại hoàn tác cũng là `cn-table` | 0 | viên lọc và ô việc là `cn-chip` kèm `cn-count`; `.computing` và dòng trạng thái là `cn-tag`; `.band-count` giữ một số 800 | khung xem lại phiếu giữ nguyên trong trang (cả vùng vẽ lại mỗi lần đổi trạng thái nên không dùng `CongNoModal`), nhưng Esc là Thôi và lý do đã gõ giữ làm nháp theo dòng | 400 ô bảng, 600 nhãn và tên, một số 800 |
| Bảng thu | ĐÃ LÀM (nhóm C): `number` là `money`, ô qua `moneyHtml` | bỏ ẩn cột: mẫu 2 tới 760 (Ghi chú, Trừ nợ hiện kèm nhãn), mẫu 1 ở 761–1100; dải tab điện thoại không bị cắt | 0 | `.pill`, viên lọc là `cn-chip` kèm `cn-count`, viên ngày lọc có ✕; `.c-count`, `.td-count` là cột số của bảng nên để là số thường | | 800 còn một (số lớn) |
| Thu chi | ĐÃ LÀM (nhóm C): `money` gọi `F.money` đủ đồng kèm đ, ô chưa có số `—`; số của thẻ qua `moneyHtml` | dòng lưới giữ, gãy ở 760 và 1100; hai thẻ cùng một lưới | 0 | `.tc-chip`, `.tc-newpill` là `cn-chip` kèm `cn-count`; `.tc-pill`, `.tc-kind`, `.tc-status` là `cn-tag` | khung chi tiết là khung mở ngay dưới dòng (không có nền mờ): Esc và Đóng đóng, chữ đã gõ bỏ khi đóng, giữ nguyên | 800 còn một (số lớn của thẻ) |
| Báo cáo tháng | ĐÃ LÀM (nhóm C): bỏ `Number()`, số đếm và tiền cùng qua `money`; Phát sinh qua `moneyClass`/`moneyHtml`, số 0 là `0` nhạt, khoản khác `+250.000` sát số; phần Sheet cũ vẫn `short` triệu (chỉ tháng cũ) | bảng khách: mẫu 2 riêng tới 760, mẫu 1 ở 761–1100 (cột Khách và Phát sinh ghim, tiêu đề hai tầng dính); bảng cont lồng trong ô giữ riêng | 0 | `.chip` là `cn-tag`, ô khớp vẫn chữ nhạt; `.flag` là `cn-count is-alert`; `.work` là `cn-chip` | | `sum-table td` 400, cột Tổng 600, dòng cộng 700 |
| Lịch sử | ĐÃ LÀM (nhóm C): `VND` là `money`, `–` thành `—` | `.act-table`: mẫu 2 tới 760; cột Sổ (định danh) đứng đầu và ghim, nút Mở sổ ghim phải; không còn hai thanh cuộn | 0 | `.ls-chip` là `cn-chip` kèm `cn-count`; `.ls-state` là khối thông báo nên giữ | | |
| Đòi nợ | giữ `F.short`, `F.full` | | 0 | `.chip` | | |
| Chat Zalo | **`number` không đổi NULL thành 0** | | 0 | `.chip`, `.new-pill`, `.count` | hộp nhập giữ nháp thay vì xóa lúc mở | |
| Đội xe, Bảng kê | ĐÃ LÀM (nhóm D): `fmt` về `F.money` trên BigInt, cộng bằng `0n`, ô trống `—` nhạt (`F.moneyHtml`), ô nhập trống để trống, số trong câu/nút/hộp kèm " đ", ô bảng không kèm (ghi "(đ)" ở đầu cột); test model có số lớn hơn 2^53 | ĐÃ LÀM: lưới Đội xe giữ (cuộn trong khung, cột ghim sẵn, đầu cột dính) vì là lưới nhập tại ô, không phải `<table>`; bảng Người nhận ứng ≤760px thành mẫu 2; Bảng kê: cột Ngày ghim (mẫu 1), ≤760px mỗi chặng một khối (mẫu 2) | 0 | `.dx-chip`, `.dx-tag`, `.dxt-pill`, `.dxt-loc`, `.dx-noi`, `.dx-sk`, `.dxt-loai`, `.dxt-lap` về `cn-chip`, `cn-tag`, `cn-count` (`.dx-ghi` là chữ ghi chú nhạt, không viên) | ĐÃ LÀM: Ghi ứng và Hủy lần ứng/đợt hoàn dùng `CongNoModal` (loại nhập, giữ nháp; Đóng/Esc giữ chữ, bấm nền không đóng, lỗi hiện trong hộp; lần đã hủy là hộp xem), "Bỏ" thành "Thôi"; GIỮ: Lịch sử là ngăn kéo đọc, và các panel Gửi, Đối chiếu, Tiền về, Hủy tiền về, Điều chỉnh của Bảng kê là khung nằm trong trang, không phải hộp | 700 chỉ còn ở tiêu đề, dòng cộng, tên nhóm |
| Máy chạy | ĐÃ LÀM: `money` về `F.money` (BigInt, " đ", `−`), bỏ bản chép ở `may-chay-booking.js`; ô tiền Kiểm booking qua `F.moneyHtml` | ĐÃ LÀM: bảng job và danh sách Kiểm booking là `cn-table` mẫu 2 (≤760px) kèm cột đầu ghim ở 761–1100px, thay khung `.jobwrap`, `.bk-tablewrap` | 0 (980 về 1100) | ĐÃ LÀM: `.tag` về `cn-tag`, `#task-n` về `cn-count`, `.bk-group` về `cn-chip` + `cn-count`; GIỮ `.status` (đèn + câu trạng thái) và `.bk-status` (câu dài xuống dòng): là câu, không phải viên | không có hộp | h2/h3/tên thẻ 700, nhãn và tab 600 |
| Khách, Người dùng, Loại phụ phí | | | 0 | `.kh-chip`, `.kh-tag`, `.kh-kind`, `.lpp-tag`, `.nd-count` | `<dialog>` thêm khách, thêm người: bấm nền không đóng, giữ nháp có báo | |
| Thông tin cty, Nối WeChat, Bot Zalo | | | 1: 900 (Thông tin cty) | `.bz-status`, `.bz-pill`, `.count`, `.nwx-count` | hộp xem ảnh là hộp xem (đã đúng) | |
| Hỏi đáp | giữ `F.full` | | 0 | `.hdt-chip` | hộp lời dặn là hộp nhập | |
| Theo dõi việc, Nhật ký | | | 6: 640 (3 chỗ), 600, 1011 (2 chỗ) | giữ kiểu GitHub có chủ đích | hộp có ô nhập: bấm nền không đóng | 500 dùng 7 chỗ (`theo-doi-kieu-github.css`, `theo-doi-hom-nay*.css`): giữ, theo kiểu GitHub |
| Khung chung (theme, menu) | | | 2: 1180, 1279 ở `cong-no-theme.css` | `.tag` của theme trỏ về `.cn-tag`; `.badge` của menu | | |


Sổ khách, chỗ cố ý giữ (nhóm A đợt 2):

- `.month-chip` là tab tháng nối với khối tháng phía dưới như tab trang tính Excel, không phải viên lọc; `.image-chip` nằm trên nền tối của khung xem ảnh.
- `.sheet-tag`, `.moved-tag`, `.sheet-removed-tag` là chữ ghi chú nhỏ trong ô như ghi chú Excel; `.row-tag` dùng chung cho nút CHỜ KIỂM và nhãn "đã loại" trong ô Thành tiền. Đổi sang viên làm dòng cao hơn 35px.
- `.pay-count` là chữ nhạt "· 3 phiếu" cạnh tiêu đề, không phải viên đếm; `.badge` là số việc trên thanh menu (thuộc khung chung).
- `.pay-tag` theo hình `cn-tag` nhưng cao 20px bằng dòng chữ để dòng phiếu giữ 32px.
- Ô phụ phí trống vẽ `—` bằng CSS `::before`, không bọc `moneyHtml`: chữ ẩn cho trình đọc màn hình sẽ lọt vào khi chép ô.
- Dấu `+`/`−` trước Phát sinh, Khách trả ở thanh tháng là phép tính dọc, vẽ bằng CSS.
- Hộp hỏi lại phụ phí đặt tiêu điểm ở "Ghi": hỏi sau khi gõ, không xóa hay hủy gì, để nhập nhanh không chậm lại.
- Bảng giá giữ câu hỏi "Lưu / Bỏ thay đổi / Ở lại" thay cho nháp: bảng đọc lại từ máy chủ mỗi lần mở. Debit note là hộp xem, bấm nền vẫn đóng. Ngăn kéo Chi tiết phụ phí ghi từng ô ngay, không phải hộp chặn. Dòng hỏi trong bảng (sửa điều chỉnh tháng) giữ kiểu Excel.
- Không hộp nào chuyển sang `CongNoModal.open`: hộp nào cũng phải viết lại cách vẽ, hoặc mất dòng ghi cách trả lời của `GHI-CAU-BAO-01`. Mỗi hộp tự giữ đúng nghĩa Đóng, Esc, nền, nháp.
- Trang Lịch sử nạp `so-khach-v7-lich-su-cau.js` với hàm tiền riêng (`lich-su-ghi-so-view.js:12`), nên câu ở đó vẫn `–` tới khi đổi dòng Lịch sử của bảng trên.

Debit note gửi khách không thuộc bảng này: chứng từ giữ hàm riêng (nhóm phẩy, số âm trong ngoặc, số 0 là gạch `–`, thiếu số để trống; `debit-note-v4.js:15-20`, `debit-note-print.js:7`, `debit-note-v4-xlsx.js:15`). Nhóm A sửa các file Sổ khách nhưng không đổi các hàm đó sang `CongNoFormat.money`.

## 5. Chia nhóm cho đợt 2

Mỗi nhóm một phiên, một nhánh, một PR; file không chồng nhau. File dùng chung giữa các nhóm ghi rõ nhóm nào giữ.

| Nhóm | Màn | File giữ | Độ khó | Ghi chú |
| --- | --- | --- | --- | --- |
| A | Sổ khách | `so-khach-v7-*.js`, `so-khach-v7*.css`, `so-khach-v7-live.html`, `so-khach-v7.html`, gói sinh; **giữ `so-khach-v7-model.js`** | **Phức tạp, cần model mạnh** | 9 hộp, hơn 10 chỗ ghép tiền, 61 lần 700; đụng đường ghi tiền nên chạy đủ test Sổ khách; phải khai biến theme trong `so-khach-v7-priority.css`; bản sửa khung ghi phiếu của đợt kiểm thử đã vào `main` (`366d8a3d`) |
| B | Tổng quan, Nợ tháng, Đòi nợ, Chat Zalo | `dashboard-v7.*`, `tong-quan-*.js`, `xuat-so.js`, `dashboard-v7-model.js`, `cong-no-theo-thang.*`, `doi-no.*`, `zalo-chat.*`; **giữ `dashboard-v7.css`** | **Phức tạp, cần model mạnh** | 19 điểm gãy ngoài bộ; hai mục người dùng chốt (số âm bỏ ngoặc, ô bằng 0 bỏ gạch) rơi vào nhóm này, đổi luôn trong đợt 2. ĐÃ LÀM (nhóm B, 18/12/2026): mục 4 của bốn màn; giữ `.phone-list` của Nợ tháng vì mẫu 2 mất dải màu theo tháng và mở ngăn kéo từng tháng |
| C | Việc cần làm, Bảng thu, Thu chi, Lịch sử, Báo cáo tháng | `viec-can-lam.*`, `viec-can-lam-table.js`, `bang-thu*`, `thu-chi*`, `lich-su-ghi-so*`, `bao-cao-thang*` | Vừa | nhiều bảng đổi sang mẫu 2; Báo cáo tháng bỏ số thực |
| D | Đội xe, Bảng kê, Máy chạy, hàng chờ Sheet | `doi-xe*`, `doi-xe-thu*`, `may-chay*`, `sheet-trip-queue-live.*` | Vừa | đổi `Number` sang BigInt ở Đội xe: kiểm cả model |
| E | Khách, Người dùng, Loại phụ phí, Thông tin cty, Nối WeChat, Bot Zalo; khung chung | `khach*`, `nguoi-dung*`, `loai-phu-phi*`, `thong-tin-cty*`, `noi-wechat*`, `bot-zalo*`; **giữ `nguoi-dung.css`, `cong-no-theme.css`, `app-nav.*`, `presence.*`, `ban-moi.*`, `cong-no-thong-bao.*`** | Nhẹ | phần khung chung (hai mốc 1180, 1279 của menu, `.tag` của theme) merge sau cùng vì đụng mọi màn |
| F | Hỏi đáp, Theo dõi việc, Nhật ký | `hoi-dap-*`, `theo-doi-*`, `nhat-ky-*`, `octicons-github.js` | Nhẹ | Theo dõi việc giữ kiểu GitHub: chỉ đổi điểm gãy và nghĩa bấm nền |

Thứ tự: A và B trước (người dùng mở nhiều nhất, và hai mục người dùng chốt rơi vào đó); C, D, E, F chạy song song được. `so-khach-v7-model.js` còn được Lịch sử và Việc cần làm nạp: nhóm C chỉ gọi, không sửa. Mỗi PR hạ mức trần `gay` và các loại khác của file mình sửa bằng `node scripts/check-css-tokens.js --update`.

Phiên kiểm thử màn hẹp (test quét mọi màn ở 390, 800, 1280px) là lưới chung cho cả đợt 2; test của trang mẫu chỉ giữ thành phần chung.

## 6. Lỗi thấy ở màn khi kiểm kê

Không sửa trong đợt 1; ghi để nhóm tương ứng xử lý.

1. Sổ khách: đóng khung ghi phiếu rồi mở lại vẫn còn số cũ, không báo gì. Đã sửa trên `main` (`366d8a3d`): khung báo nháp và có nút "Xóa nháp" (`so-khach-v7-entry-ui.js:35`, `:50`, `:233-239`).
2. Chat Zalo: `number` đổi NULL thành 0 (`zalo-chat.js:29`), trái luật NULL khác 0. Đã sửa ở nhóm B: chưa có số là `—`.
3. Báo cáo tháng: định dạng tiền qua `Number()` (`bao-cao-thang-ui.js:29`); Đội xe tính và định dạng bằng `Number` (`doi-xe-model.js:25`). Chưa thấy số sai vì số tiền hiện có nhỏ hơn 2^53, nhưng trái luật VND nguyên chính xác bằng BigInt.
4. Theo dõi việc, Khách, Người dùng: bấm trượt ra nền là đóng hộp đang nhập dở (`theo-doi-viec-ui.js:228`, `khach-ui.js:325`, `nguoi-dung-ui.js:277`).
5. Bảng thu trên điện thoại ẩn cột phụ, không có chỗ khác để xem (`bang-thu.css:195-200`).
6. Chỉ ba trang nạp `cong-no-modal.js` (Đội xe, Bảng kê, gói Sổ khách); các trang dùng `<dialog>` chặn nền nhờ trình duyệt, các khung `role=dialog` tự dựng còn lại không chặn.
7. Nợ tháng ở 761–1100px: cuộn trang là mất đầu cột của ma trận (đo ở 800px trên bản thử), vì `.table-wrap{overflow-x:auto}` (`cong-no-theo-thang.css:168`) thành vùng cuộn mà không cuộn dọc. Mở ngăn kéo khách ở màn từ 900px có cùng khai báo (`:137`), chưa đo. Đã sửa ở nhóm B: ma trận là mẫu 1, khung cuộn hai chiều, đầu cột và dòng ròng ghim trong khung; ngăn kéo đứng cạnh bảng từ 1101px.
8. Lịch sử: đầu cột của `.act-table` không ghim (`lich-su-ghi-so.css:35`), bảng dài thì cuộn mất đầu cột.

## Nguồn quyết định

- [`CHUAN-GIAO-DIEN-01`](../docs/decisions/chuan-giao-dien-01.md) (quyết định này).
- [`SO-GON-08`](../docs/decisions/so-gon-08.md) (biến chung, bo góc theo vai), [`PS-O-KHAC-01`](../docs/decisions/ps-o-khac-01.md) (số chưa tính hiện nhạt), [`DASH-10`](../docs/decisions/dash-10.md), [`AUDIT-UX-1217`](../docs/decisions/audit-ux-1217.md), [`CONG-THUC-O-01`](../docs/decisions/cong-thuc-o-01.md).
- AGENTS.md: VND nguyên chính xác; NULL khác 0; hủy phiếu bắt buộc lý do.

## Hành vi và bất biến

- Tiền tính và định dạng bằng BigInt, đủ từng đồng; hàm từ chối số thực, kiểu `Number` và chuỗi không phải số nguyên.
- NULL, `undefined`, chuỗi rỗng là "chưa có số": hiện `—`, không bao giờ thành 0 và không cộng.
- Số âm luôn là dấu trừ và số 0 luôn là `0` ở mọi màn; hàm định dạng không có tùy chọn cho kiểu khác. Debit note gửi khách dùng hàm riêng của chứng từ.
- Khoản chưa tính không có `+` và không vào tổng; phần cộng do model của từng màn làm, hàm định dạng không cộng.
- Thành phần chung không gọi máy chủ, không ghi gì. Nháp của hộp nhập chỉ nằm trong bộ nhớ của tab, không vào `localStorage`, mất khi tải lại trang. Hộp nhập không có khóa nháp thì không mở.
- `cong-no-thanh-phan.css` không đổi kiểu thẻ trần và không đổi selector đang có của `cong-no-theme.css`.

## Tiêu chí nghiệm thu

- [x] `node --test cong-no-web-handoff/preview/test-cong-no-format-tien.js`: ô trống khác 0, số lớn hơn 2^53 giữ đúng, từ chối số thực, `+` chỉ khi khai, không màn nào chọn được kiểu riêng cho số âm và số 0, lớp trạng thái, chữ cho trình đọc màn hình.
- [x] `node --test cong-no-web-handoff/preview/test-thanh-phan-mau-browser.js` ở 390, 800, 1280px: trang không cuộn ngang, không phần tử nào thò ra ngoài, ô tiền cùng cột một mép phải, hai mẫu bảng, viên lọc, ba loại hộp thoại (Đóng, Thôi, Esc, bấm nền, nháp, đang gửi lệnh, hộp chồng hộp; hộp nhập thiếu khóa nháp thì không mở), độ đậm, và đầu cột ghim khi cuộn dọc bảng dài 26 dòng: 1280px ghim theo trang, 800px ghim trong khung cuộn nằm gọn trong khung nhìn, 390px ghim dòng đầu danh sách, đổi bề rộng cửa sổ thì tự đổi trạng thái.
- [x] Chạy thêm một lượt test trang mẫu với phông DejaVu Sans (phông của runner Linux, rộng hơn Segoe UI khoảng 18%).
- [x] `node --test scripts/test-check-css-tokens.js`: loại `gay` đếm đúng `@media`, cú pháp khoảng, chuỗi trong JavaScript; `@container` không tính.
- [x] `node scripts/ui-capture.js` trên trang mẫu (mục "Ảnh chụp giao diện"): 5 trạng thái × 4 khung, không còn phát hiện nào.
- [x] `npm run check:may` và `node scripts/check-secrets.js` xanh ở máy.
- [ ] `ci-ok` xanh trên GitHub (bộ test trình duyệt đầy đủ chỉ chạy ở đó; kết quả ghi ở PR).
- [x] Người dùng chốt hai mục số âm và số 0 (18/12/2026: "Đổi sang dấu trừ và 0"); hai mục còn lại là cách làm của Claude.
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

- Ngăn kéo (Nợ tháng, Thu chi, khung ghi phiếu Sổ khách) là khung bên, không phải hộp giữa màn: đợt 2 giữ hình ngăn kéo và chỉ áp nghĩa của Đóng, Esc, nháp, hay chuyển hẳn sang `CongNoModal.open`? Đề xuất giữ hình, áp nghĩa.
- Nháp có nên sống qua tải lại trang (lưu `sessionStorage`)? Bản này không lưu, để số tiền chưa ghi không nằm lại trên máy dùng chung.
