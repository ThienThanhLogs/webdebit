# Hỏi đáp

Trang hỏi bot về sổ ([`HOI-MAN-01`](../../../../docs/decisions/hoi-man-01.md)): gõ câu hỏi, bot tra sổ rồi trả lời bằng chữ, câu nào có số liệu dạng bảng hay biểu đồ thì mở thêm một "màn" ở ngăn phải. Bot chỉ đọc sổ, không ghi gì; muốn ghi phiếu thu thì bot soạn phiếu nháp để người tự ghi ở Sổ khách ([`HOI-LAM-01`](../../../../docs/decisions/hoi-lam-01.md)). Trang `hoi-dap.html`, test `test-hoi-dap-trang-browser.js`.

## Có gì

- Màn chờ: câu "Hỏi về sổ công nợ", ô gõ ở giữa khung, bốn câu gợi ý bấm là hỏi ngay.
- Gửi câu hỏi (Enter; Shift+Enter xuống dòng): trang chuyển thành cột chat, hiện "Đang tra sổ…" kèm số giây, rồi câu trả lời có dòng "Đã tra sổ", số tiền in đậm, nguồn.
- Đang tra: các bước bot tra ("Tìm sổ khách", "Xem nợ của khách ×2", "Tra và dựng màn" khi bot dùng màn có sẵn…) hiện dần từng dòng; bot đang nghĩ thì dòng cuối là "Đang nghĩ", chữ nghĩ không hiện lúc chờ. Trả lời xong danh sách gập thành nút "Đã nghĩ và tra sổ · N bước · M giây" (chỉ nghĩ: "Đã nghĩ · M giây"), bấm mở thì thấy các bước, xen giữa là phần nghĩ của bot (dấu bóng đèn, chữ xám; số bị che "•••", cuối danh sách có dòng ghi chú) và, với quản lý, dòng chi phí.
- Dưới câu trả lời: link mở trang nguồn và nút Báo sai (bấm một lần, đổi thành "Đã báo").
- Câu trả lời có màn: ngăn phải tự mở, cột chat thu hẹp (400px ở màn 1280, rộng dần tới 680px ở màn rộng). Câu sau chỉ có chữ thì màn cũ vẫn mở, dưới đầu ngăn có dòng "Màn của câu hỏi trước: …". Loại màn: bảng (bấm tiêu đề cột để xếp), thẻ số, biểu đồ cột, tuổi nợ chia phần, nợ tăng giảm, màn tổng hợp nhiều khối, màn so sánh hai bên cạnh nhau.
- Mỗi câu có màn để lại một thẻ trong cột chat: bấm để mở lại màn của câu đó; đóng ngăn bằng nút đóng hoặc Esc.
- Thôi chờ khi đang tra, Hỏi lại câu vừa thôi; nút "Cuộc mới" về màn chào để hỏi chuyện khác, cuộc vừa rồi vẫn lưu ở thanh bên trái.
- Thanh "Các cuộc hỏi" bên trái (HOI-MAN-01 mục 7): các cuộc đã hỏi của tài khoản này, xếp Hôm nay / Hôm qua / 7 ngày qua / 30 ngày qua / Cũ hơn. Bấm một cuộc thì câu cũ hiện lại (không hiện dần, màn không tự mở), thanh đầu ghi tên cuộc, hỏi tiếp được trong cuộc đó. Cuộc của hôm khác: giờ kèm ngày và dòng nhắc "Số trong các câu trả lời là số lúc hỏi". Thùng rác cuối dòng: hỏi "Xóa cuộc này?" tại dòng, Xóa / Thôi. Nút đầu thanh thu thanh còn dải hẹp (nhớ khi mở lại trang); ngăn màn mở thì thanh tự thu, đóng thì hiện lại. Ô "Tìm cuộc hỏi" đầu thanh (có cuộc mới hiện) lọc theo tên cuộc ngay khi gõ, không cần dấu, các chữ không cần liền nhau; không khớp thì báo "Không có cuộc nào có chữ …"; ↓ xuống dòng đầu, Enter mở dòng đầu, Esc xóa chữ.
- Gõ "/" ở đầu ô: bảng 10 lệnh (câu hỏi sẵn, Cuộc mới, Chép); gõ tiếp để lọc, ↑↓ chọn, Enter/Tab dùng, Esc đóng. Lệnh hỏi sẵn gửi luôn; câu mẫu có "@" thì điền vào ô rồi mở chọn khách.
- Gõ "@" rồi vài chữ tên (không cần dấu): chọn sổ khách, ô gõ điền "TÊN (sổ N)", không gửi.
- Dưới câu trả lời có nút Chép (chữ và nguồn); ngăn màn có bảng có nút Tải CSV.
- Ô gõ trống bấm ↑ gọi lại câu đã hỏi (↑ cũ hơn, ↓ mới hơn, quá câu mới nhất thì trống); Cuộc mới không xóa danh sách này. Đang tra mà bấm Esc là Thôi chờ.
- Đang tra vẫn gõ được: Enter (hay chọn lệnh hỏi sẵn) thì câu nằm ở dòng "Gửi khi tra xong: …" trên ô gõ, ô trống lại; gõ thêm câu nữa thì nối xuống dòng. Câu trả lời về thì câu chờ tự gửi trong cùng cuộc. Nút "Sửa" đưa câu chờ về ô gõ. Thôi chờ (nút, Esc) hay câu đang tra bị lỗi thì câu chờ không gửi mà về ô gõ, đứng trước chữ đang gõ dở. Ô gõ cao lên thì cột chat đang ở cuối vẫn ở cuối.
- Chỉ quản lý (HOI-MAN-01 mục 8): ô chọn mức model sau chip "Chỉ xem sổ" (Thường · Sonnet 5.5 / Nhanh · Haiku 5.5 / Kỹ · Opus 5.5), nhớ qua lần tải lại; bấm "Đã tra sổ · N giây" của câu trả lời thì cuối phần mở ra có dòng xám "Opus 5.5 · câu này 0,051 USD · hôm nay 1,23/10 USD". Vai trò người dùng không có ô chọn, không có dòng chi phí. Ngăn màn mở thì dòng mẹo phím cạnh nút gửi ẩn; ở đó và trên điện thoại chip "Chỉ xem sổ" của quản lý chỉ còn ổ khóa.
- Gửi kèm ảnh (HOI-MAN-01 mục 9, mọi tài khoản): nút kẹp giấy đầu hàng dưới ô gõ, hay dán (Ctrl+V), kéo ảnh vào ô gõ. Trên ô chữ hiện ảnh nhỏ, cỡ ("Ảnh · 120 KB") và nút Bỏ ảnh; chỉ có ảnh thì vẫn gửi được, câu là "Xem ảnh này giúp mình.". Câu đã gửi có ảnh nhỏ trên bong bóng; bước tra đầu là "Đọc ảnh gửi kèm", câu trả lời có ghi chú "Số đọc từ ảnh bằng máy, có thể sai…". Đang tra thì không gửi ảnh (báo chờ). Ảnh không lưu: tải lại trang chỉ còn dòng "Kèm một ảnh (ảnh không lưu lại)".
- Phiếu thu nháp (HOI-LAM-01 mục 1, mọi tài khoản): hỏi kiểu "ghi phiếu thu 5 triệu cho KHACH AN" hay gửi ảnh chuyển khoản rồi nhờ ghi. Dưới chữ trả lời có thẻ "Phiếu thu nháp" nhãn "Chưa ghi": Khách, Số tiền, Ngày ("Chưa có, gõ ở Sổ khách" khi không có), Tham chiếu khi số đọc từ ảnh; nút "Mở sổ để ghi" mở Sổ khách của khách đó với khung Ghi phiếu thu điền sẵn (xem [Sổ khách](so-khach-v7-live.md)). Một câu tối đa 4 thẻ, mỗi sổ một thẻ. Bot không ghi gì.
- Lời dặn cho bot (HOI-LOI-DAN-01, chỉ quản lý): nút "Lời dặn cho bot" (bút chì) ở đáy thanh Các cuộc hỏi; thanh thu hẹp thì chỉ còn biểu tượng. Bấm mở hộp giữa màn: một câu giải thích, ô gõ (tối đa 2.000 chữ, đếm "78/2.000 chữ"), "Sửa lần cuối: <tên>, <giờ ngày>" hay "Chưa có lời dặn.", mục gập "Các lần sửa trước (N)" mỗi bản có người, giờ và nút "Dùng lại" (chép vào ô, chưa lưu). Nút Lưu chỉ sáng khi chữ khác bản đang dùng; xóa hết chữ thì nút thành "Bỏ lời dặn". Lưu xong: "Đã lưu. Bot dùng lời dặn này từ câu hỏi sau." Esc khi còn chữ chưa lưu không đóng hộp mà nhắc; Thôi, dấu × hay Esc khi không có gì chưa lưu thì đóng, tiêu điểm về nút. Bot tắt: báo lỗi, ô khóa. Người dùng không có nút. Khối "Thử trước khi lưu" dưới ô gõ (12/12/2026): nút "Thử với câu mẫu" chỉ sáng khi chữ khác bản đang lưu (xóa hết chữ cũng thử được), dòng "Còn 6/6 lần thử hôm nay, mỗi lần khoảng 1,4 USD."; bấm thì "Đang thử: 5/12 câu…" với thanh tiến độ (đóng hộp vẫn chạy, mở lại thấy tiếp), xong hiện dòng kết luận ("Lời dặn mới làm sai thêm 1 câu, đúng thêm 1 câu: xem từng câu bên dưới."), bảng Đang lưu / Đang gõ (Trả lời đúng "7/9", Văn phong 1-5 "3,8"), dòng "Lần thử lúc …, <tên> · tốn khoảng … USD" và mục gập "Xem từng câu (N)" (câu hai bên khác nhau lên đầu, mỗi bên có nhãn Đúng/Sai/Chưa trả lời, điểm văn phong, lý do, chữ trả lời). Sửa chữ sau khi thử: dòng "Chữ trong ô đã khác bản vừa thử" và nút "Chép lời dặn đã thử vào ô". Hết lượt, lần thử hỏng, bot tắt: báo trong khối.
- Dòng "Hỏi qua WeChat" (mọi tài khoản) ở đáy thanh Các cuộc hỏi, trên Lời dặn cho bot: sang trang [Nối WeChat](noi-wechat.md); thanh thu hẹp thì chỉ còn biểu tượng.
- Nút mở đúng chỗ (HOI-LAM-01 mục 4, mọi tài khoản): câu trả lời nói tới một sổ, một tháng hay vài chuyến thì hàng nút có 1–3 nút như "Sổ KHACH AN · tháng 11/2026 · 2 chuyến", bấm là sang Sổ khách đúng tháng, các chuyến đó đã tô (xem [Sổ khách](so-khach-v7-live.md)). Nút cùng link với Mở trang thì đứng thay Mở trang. Nhãn dài cắt bằng dấu …, rê chuột thấy đủ.

## Vào bằng đường nào

- Mở thẳng `/hoi-dap.html`; menu trái không còn mục Hỏi đáp (25/12/2026, WECHAT-BOT-01 mục 9), trên trang này không mục nào sáng. Không còn khung hỏi nổi ở trang khác (17/12/2026, AUDIT-UX-1217). Rời trang giữa lúc tra rồi quay lại thì cuộc hỏi vẫn tiếp.
- Màn ở ngăn phải: tự mở khi câu trả lời có màn (máy tính); từ 1100px trở xuống không tự mở, bấm thẻ trong cột chat thì màn phủ cột chat (điện thoại: phủ cả trang).
- Chỉ tài khoản được bật hỏi đáp mới gõ được; chưa bật thì trang báo "chưa bật" và khóa ô gõ, không có thanh các cuộc hỏi.
- Lời dặn cho bot: nút ở đáy thanh Các cuộc hỏi (trên điện thoại ở đáy ngăn kéo), chỉ quản lý.
- Điện thoại: thanh các cuộc hỏi mở bằng nút (đồng hồ có mũi tên) cạnh nút ☰, thành ngăn kéo từ trái; Esc, bấm nền hay chọn cuộc thì đóng.

## Ảnh chụp giao diện

```json
{
  "page": "hoi-dap.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name": "1-chao", "note": "mở trang: màn chào, bốn gợi ý, ô gõ sẵn sàng",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=3"}]},
    {"name": "2-man-bang", "note": "hỏi câu có bảng: ngăn phải tự mở, bảng có dòng",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "khách nào đang nợ nhiều nhất"]}, {"press": "Enter"},
               {"waitFor": "#hdt-man:not([hidden]) .hdm-bang tbody tr >> nth=0"}, {"waitFor": ".hdt-dap:not(.hien)"}]},
    {"name": "3-man-tong-hop", "note": "hỏi về quá hạn: màn tổng hợp có thẻ số, tuổi nợ, bảng",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "bao nhiêu khách quá hạn"]}, {"press": "Enter"},
               {"waitFor": ".hdm-chong-phan >> nth=0"}, {"waitFor": ".hdt-dap:not(.hien)"}]},
    {"name": "4-man-so-sanh", "note": "hỏi so sánh: hai bên cạnh nhau",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "so sánh hai khách nợ nhiều nhất"]}, {"press": "Enter"},
               {"waitFor": ".hdm[data-canh]"}, {"waitFor": ".hdt-dap:not(.hien)"}]},
    {"name": "5-chi-co-chu", "note": "câu ngoài mẫu: chỉ có chữ, ngăn phải không mở",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "xin chào"]}, {"press": "Enter"},
               {"waitFor": ".hdt-bao"}, {"waitFor": ".hdt-dap:not(.hien)"}]},
    {"name": "6-dong-man", "note": "đóng ngăn phải: thẻ trong cột chat ghi Mở, chat rộng lại",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "khách nào đang nợ nhiều nhất"]}, {"press": "Enter"},
               {"waitFor": "#hdt-man:not([hidden])"}, {"waitFor": ".hdt-dap:not(.hien)"}, {"click": "#hdt-man-dong"}, {"waitFor": ".hdt-the-man[aria-expanded=\"false\"]"}]},
    {"name": "7-lenh", "note": "gõ / ở màn chào: bảng lệnh mở phía dưới ô gõ, lọc còn một lệnh",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "/tong"]}, {"waitFor": ".hdl-ds.duoi .hdl-dong >> nth=0"}]},
    {"name": "8-chon-khach", "note": "sau một câu trả lời, gõ @bay: danh sách sổ khớp mở phía trên ô gõ, sổ ngừng xếp sau",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "xin chào"]}, {"press": "Enter"},
               {"waitFor": ".hdt-dap:not(.hien)"}, {"fill": ["#hdt-cau", "@bay"]}, {"waitFor": ".hdl-ds:not(.duoi) .hdl-dong >> nth=1"}]},
    {"name": "9-chon-xong", "note": "Enter chọn sổ đầu: ô gõ có tên kèm mã sổ, bảng đóng, chưa gửi",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "@bay"]}, {"waitFor": ".hdl-dong >> nth=0"}, {"press": "Enter"},
               {"waitFor": "#hdt-cau[aria-expanded=\"false\"]"}]},
    {"name": "10-phan-nghi", "note": "bấm Đã nghĩ và tra sổ dưới câu trả lời: bước tra và phần nghĩ (số che •••) mở ra",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "khách nào đang nợ nhiều nhất"]}, {"press": "Enter"},
               {"waitFor": ".hdt-dap:not(.hien)"}, {"click": "button.hdt-da-tra"}, {"waitFor": ".hdt-dap .hdt-nghi-che"}]},
    {"name": "11-cuoc-cu", "note": "bấm cuộc ở nhóm 7 ngày qua: câu cũ hiện ngay, giờ kèm ngày, dòng nhắc số lúc hỏi, thanh đầu ghi tên cuộc",
     "steps": [{"waitFor": ".hdt-ls-cuoc >> nth=3"}, {"click": ".hdt-ls-cuoc >> nth=2"}, {"waitFor": ".hdt-cu"}]},
    {"name": "12-xoa-hoi", "note": "mở cuộc hôm nay rồi bấm thùng rác: dòng hỏi Xóa cuộc này? tại chỗ",
     "steps": [{"waitFor": ".hdt-ls-cuoc >> nth=3"}, {"click": ".hdt-ls-cuoc >> nth=0"}, {"waitFor": ".hdt-dap >> nth=0"},
               {"click": ".hdt-ls-dong:has([aria-current]) .hdt-ls-xoa"}, {"waitFor": ".hdt-ls-hoi"}]},
    {"name": "13-thu-gon", "note": "bấm nút đầu thanh: thanh các cuộc hỏi thu còn dải hẹp",
     "steps": [{"waitFor": ".hdt-ls-cuoc >> nth=3"}, {"click": "#hdt-ls-thu"}, {"waitFor": ".hdt[data-ls=\"thu\"]"}]},
    {"name": "14-tim-cuoc", "note": "gõ thang (không dấu) vào ô tìm đầu thanh: còn cuộc có chữ tháng, các nhóm khác ẩn",
     "steps": [{"waitFor": ".hdt-ls-cuoc >> nth=3"}, {"fill": ["#hdt-ls-tim", "thang"]}, {"waitFor": ".hdt-ls-cuoc >> nth=0"}]},
    {"name": "15-tim-khong-co", "note": "gõ chữ không có trong tên cuộc nào: thanh báo không có cuộc nào có chữ đó",
     "steps": [{"waitFor": ".hdt-ls-cuoc >> nth=3"}, {"fill": ["#hdt-ls-tim", "xyz"]}, {"waitFor": ".hdt-ls-trong"}]},
    {"name": "16-cau-cho", "note": "đang tra mà gõ câu tiếp rồi Enter: dòng Gửi khi tra xong trên ô gõ, ô gõ trống, dòng đang tra không bị che",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "khách nào đang nợ nhiều nhất"]}, {"press": "Enter"},
               {"waitFor": ".hdt-cho"}, {"fill": ["#hdt-cau", "so sánh hai khách nợ nhiều nhất"]}, {"press": "Enter"},
               {"waitFor": "#hdt-xep:not([hidden])"}]},
    {"name": "17-cau-cho-gui", "note": "câu trả lời đầu về: câu chờ tự gửi, thành câu hỏi thứ hai đang tra, dòng chờ ẩn",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "khách nào đang nợ nhiều nhất"]}, {"press": "Enter"},
               {"waitFor": ".hdt-cho"}, {"fill": ["#hdt-cau", "so sánh hai khách nợ nhiều nhất"]}, {"press": "Enter"},
               {"waitFor": ".hdt-dap >> nth=0"}, {"waitFor": ".hdt-hoi >> nth=1"}]},
    {"name": "18-muc-ky", "note": "quản lý chọn Kỹ rồi hỏi, bấm Đã nghĩ và tra sổ: ô chọn ghi Kỹ · Opus 5.5, cuối phần mở ra có dòng chi phí Opus 5.5",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"select": ["#hdt-muc", "ky"]}, {"fill": ["#hdt-cau", "khách nào đang nợ nhiều nhất"]},
               {"press": "Enter"}, {"waitFor": ".hdt-dap:not(.hien)"}, {"click": "button.hdt-da-tra"}, {"waitFor": ".hdt-chi-phi"}]},
    {"name": "19-phieu-nhap", "note": "nhờ ghi phiếu thu: thẻ Phiếu thu nháp nhãn Chưa ghi, nút Mở sổ để ghi, chữ nói chưa ghi vào sổ",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "ghi phiếu thu 5 triệu cho KHACH AN"]}, {"press": "Enter"},
               {"waitFor": ".hdt-dap .hdp"}, {"waitFor": ".hdt-dap:not(.hien)"}]},
    {"name": "20-mo-dung-cho", "note": "hỏi chuyến chưa có giá: hàng nút có nút Sổ KHACH AN · tháng 11/2026 · 2 chuyến",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"fill": ["#hdt-cau", "KHACH AN còn chuyến nào chưa có giá?"]}, {"press": "Enter"},
               {"waitFor": ".hdt-dap .hdt-mo-cho"}, {"waitFor": ".hdt-dap:not(.hien)"}]},
    {"name": "21-loi-dan", "note": "quản lý bấm Lời dặn cho bot: hộp có lời dặn giả, người sửa lần cuối, đếm chữ, Các lần sửa trước (2)",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"click": "#hdt-ld-mo"}, {"waitFor": "#hdt-ld-chu:not([disabled])"}]},
    {"name": "22-thu-loi-dan", "note": "sửa chữ trong hộp rồi bấm Thử với câu mẫu: xong thì có dòng kết luận, bảng Đang lưu / Đang gõ, dòng lần thử",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"click": "#hdt-ld-mo"}, {"waitFor": "#hdt-ld-chu:not([disabled])"},
               {"fill": ["#hdt-ld-chu", "Xưng em, trả lời ngắn."]}, {"click": "#hdt-ld-thu-bat"}, {"waitFor": "#hdt-ld-thu-kq:not([hidden])"}]},
    {"name": "23-thu-tung-cau", "note": "mở mục Xem từng câu: câu hai bên khác nhau nằm đầu, mỗi bên có nhãn Đúng/Sai, điểm văn phong và chữ trả lời",
     "steps": [{"waitFor": "#hdt-goi-y button >> nth=0"}, {"click": "#hdt-ld-mo"}, {"waitFor": "#hdt-ld-chu:not([disabled])"},
               {"fill": ["#hdt-ld-chu", "Xưng em, trả lời ngắn."]}, {"click": "#hdt-ld-thu-bat"}, {"waitFor": "#hdt-ld-thu-kq:not([hidden])"},
               {"click": "#hdt-ld-thu-cau-ten"}, {"waitFor": "#hdt-ld-thu-ds li >> nth=0"}]}
  ]
}
```

## Chỗ hay lừa

- Bản thử không có bot thật: câu trả lời chọn theo chữ trong câu hỏi ("so sánh", "nhiều nhất", "quá hạn", "tháng"), câu khác chỉ ra một câu chữ mẫu. Bản thử chứng minh trang vẽ đúng từng loại màn, không chứng minh bot tra đúng sổ.
- Ô gõ bị khóa cho tới khi trang hỏi xong máy chủ là tài khoản có được hỏi không: chờ gợi ý hiện rồi mới `fill`.
- Bấm một câu gợi ý là gửi luôn, không cần Enter; trong kịch bản đừng vừa bấm gợi ý vừa gõ.
- Câu trả lời hiện dần từng chữ; trong lúc đó nguồn, link và nút Báo sai đã có trong trang nhưng còn mờ, màn ở ngăn phải thì đã vẽ xong. Chờ `.hdt-dap:not(.hien)` rồi mới chụp: chỉ chờ `.hdt-dap`, `.hdt-bao` hay phần tử của màn thì ảnh ra câu trả lời dở.
- Mở màn tự động chỉ có ở khung rộng; khung 390px phải bấm thẻ `.hdt-the-man` mới thấy màn.
- Bản thử tra mỗi câu chừng 3 giây, các bước hiện dần (từ 7/12/2026), nên chụp được "Đang tra sổ… N giây", Thôi chờ và câu chờ gửi; kịch bản chờ câu trả lời bằng `waitFor` như cũ. Hỏi lại sau lỗi cần máy chủ báo lỗi: có trong test trình duyệt.
- Dòng "Đang nghĩ" lúc đang tra: bản thử chỉ cho bước, phần nghĩ chỉ thấy khi bấm nút gập dưới câu trả lời (ba câu có màn có sẵn bước và phần nghĩ); dòng "Đang nghĩ" có trong test trình duyệt. Phần nghĩ bản thử là chữ viết sẵn, số che sẵn: không chứng minh bộ não che số (test `test_zalo_bot_nghi.py`).
- Tài khoản chưa bật, lỗi đọc trạng thái, màn sai khuôn bị bỏ, chữ có thẻ HTML hiện nguyên chữ: bản thử không dựng được, có trong test trình duyệt.
- Link "Mở trang" trong bản thử chỉ hiện câu "Bản thử chỉ có trang này." và không đi đâu. Nút "Mở sổ để ghi" của phiếu nháp cũng không sang được Sổ khách trong bản thử: đường để nháp rồi mở Sổ khách, và Sổ khách điền khung, có trong test trình duyệt (`test-hoi-dap-trang-browser.js`, `test-so-khach-v7-phieu-dien-san-browser.js`). Câu nào có chữ "ghi phiếu" hay "phiếu thu" cũng ra cùng phiếu giả của KHACH AN: bản thử không chứng minh bot chọn đúng sổ, đúng số (test `test_zalo_bot_phieu_nhap.py`). Câu có "chưa có giá" ra câu giả có nút mở đúng chỗ; nút cũng không đi đâu trong bản thử, và bản thử không chứng minh bot dựng đúng link (test `test_zalo_bot_mo_cho.py`).
- Bảng lệnh và chọn khách chỉ mở khi có sự kiện gõ: `fill` có phát sự kiện `input` nên mở được; bảng mở phía dưới ô gõ ở màn chào (lớp `duoi`), phía trên khi đã có cột chat. Chờ `.hdl-dong` chứ đừng chờ `.hdl-ds`: lúc danh sách khách đang tải bảng chỉ có dòng "Đang tải danh sách khách…".
- Thanh các cuộc hỏi trong bản thử có sẵn bốn cuộc giả, giờ tính theo lúc mở bản thử (2 giờ trước, hôm qua, 4 và 12 ngày trước), nên ảnh luôn đủ bốn nhóm; câu hỏi trong bản thử lưu vào cuộc theo mã trang gửi. Thu gọn nhớ ở `localStorage`: chụp ảnh khác sau ảnh "13-thu-gon" trong cùng trình duyệt thì thanh vẫn thu. Không mở được cuộc khác khi đang tra, cuộc bị xóa ở tab khác, máy chủ chưa có lịch sử (lỗi, Thử lại), ngăn kéo điện thoại: có trong test trình duyệt.
- Chép (cần quyền clipboard) và Tải CSV (tải tệp) không có trong kịch bản: có trong test trình duyệt (chép giả clipboard, đọc tệp tải về).
- Gửi kèm ảnh cần một tệp ảnh: kịch bản chụp không chọn được tệp, nên ảnh trên ô gõ, câu có ảnh và câu trả lời đọc ảnh của bản thử (câu nào có ảnh cũng ra cùng một câu chuyển khoản giả) chỉ xem được khi tự bấm thử hay trong test trình duyệt. Bản thử không đọc ảnh thật: không chứng minh bộ não đọc đúng số (test `test_zalo_bot_doc_anh.py`).
- Lời dặn cho bot trong bản thử lưu trong trang (người lưu là "Bạn"), tải lại là về lời dặn giả: không chứng minh bộ não lưu, cũng không chứng minh bot làm theo (test `test_zalo_bot_loi_dan.py`; thử thật trên hao theo [spec](../../../../specs/hoi-loi-dan.md)). Lần thử trong bản thử là kết quả bịa cố định (6 câu, tên KHACH BAY/AN/CAU), chạy chừng 1,5 giây, mỗi lần bấm Thử ra đúng một kết quả: không chứng minh bộ não hỏi bot, chấm đúng/sai hay Haiku chấm văn phong (test `test_zalo_bot_thu_loi_dan.py`; thử thật trên hao). Kịch bản chờ `#hdt-ld-thu-kq` (hết thanh tiến độ), không chờ nút Thử: nút đổi chữ "Đang thử…" rồi về "Thử với câu mẫu". Tiến độ giữa chừng, hết lượt, lần thử hỏng, đóng rồi mở lại giữa lúc thử: test trình duyệt. Esc nhắc chữ chưa lưu, bot tắt, lưu hỏng, người dùng không thấy nút: test trình duyệt `test-hoi-dap-loi-dan-browser.js`.
- ↑ gọi lại chỉ chạy khi ô gõ trống và trong tab đã hỏi câu nào; bản thử mới mở chưa có câu nào: có trong test trình duyệt. Câu chờ về ô gõ khi Thôi chờ, nút Sửa, nối câu thứ hai: test trình duyệt; ô tìm chỉ xem tên cuộc (câu hỏi đầu), không tìm trong các câu sau của cuộc.
