# Hỏi đáp

Trang hỏi bot về sổ ([`HOI-MAN-01`](../../../../docs/decisions/hoi-man-01.md)): gõ câu hỏi, bot tra sổ rồi trả lời bằng chữ, câu nào có số liệu dạng bảng hay biểu đồ thì mở thêm một "màn" ở ngăn phải. Bot chỉ đọc sổ, không ghi gì. Trang `hoi-dap.html`, test `test-hoi-dap-trang-browser.js` (trang) và `test-hoi-dap-browser.js` (khung nổi ở các trang khác).

## Có gì

- Màn chào: câu chào, ô gõ ở giữa khung, bốn câu gợi ý bấm là hỏi ngay.
- Gửi câu hỏi (Enter; Shift+Enter xuống dòng): trang chuyển thành cột chat, hiện "Đang tra sổ…" kèm số giây, rồi câu trả lời có dòng "Đã tra sổ", số tiền in đậm, nguồn.
- Đang tra: các bước bot tra ("Tìm sổ khách", "Xem nợ của khách ×2"…) hiện dần từng dòng, xen giữa là phần nghĩ của bot (dấu bóng đèn, chữ xám); số trong phần nghĩ bị che "•••", cuối danh sách có dòng ghi chú. Trả lời xong danh sách gập thành nút "Đã nghĩ và tra sổ · N bước · M giây" (chỉ nghĩ: "Đã nghĩ · M giây"), bấm mở lại. Khung nổi không có phần nghĩ.
- Dưới câu trả lời: link mở trang nguồn và nút Báo sai (bấm một lần, đổi thành "Đã báo").
- Câu trả lời có màn: ngăn phải tự mở, cột chat thu hẹp. Loại màn: bảng (bấm tiêu đề cột để xếp), thẻ số, biểu đồ cột, tuổi nợ chia phần, nợ tăng giảm, màn tổng hợp nhiều khối, màn so sánh hai bên cạnh nhau.
- Mỗi câu có màn để lại một thẻ trong cột chat: bấm để mở lại màn của câu đó; đóng ngăn bằng nút đóng hoặc Esc.
- Thôi chờ khi đang tra, Hỏi lại câu vừa thôi; nút "Cuộc mới" xóa cuộc hỏi và về màn chào.
- Gõ "/" ở đầu ô: bảng 10 lệnh (câu hỏi sẵn, Cuộc mới, Chép); gõ tiếp để lọc, ↑↓ chọn, Enter/Tab dùng, Esc đóng. Lệnh hỏi sẵn gửi luôn; câu mẫu có "@" thì điền vào ô rồi mở chọn khách.
- Gõ "@" rồi vài chữ tên (không cần dấu): chọn sổ khách, ô gõ điền "TÊN (sổ N)", không gửi.
- Dưới câu trả lời có nút Chép (chữ và nguồn); ngăn màn có bảng có nút Tải CSV.
- Ô gõ trống bấm ↑ gọi lại câu đã hỏi (↑ cũ hơn, ↓ mới hơn, quá câu mới nhất thì trống); Cuộc mới không xóa danh sách này. Đang tra mà bấm Esc là Thôi chờ.

## Vào bằng đường nào

- Menu trái có mục Hỏi đáp (sau Lịch sử), trên trang này mục sáng. Cũng vào được từ khung hỏi nổi (nút "Hỏi đáp" góc phải dưới các trang khác): nút "Mở trang Hỏi đáp" trên đầu khung, cuộc hỏi đang dở đi theo sang trang; hoặc mở thẳng `/hoi-dap.html`.
- Câu mới nhất trong khung nổi có màn thì có nút "Xem bảng", dẫn tới trang với màn mở sẵn.
- Màn ở ngăn phải: tự mở khi câu trả lời có màn (máy tính); trên điện thoại không tự mở, bấm thẻ trong cột chat thì màn phủ cả trang.
- Chỉ tài khoản được bật hỏi đáp mới gõ được; chưa bật thì trang báo "chưa bật" và khóa ô gõ.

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
               {"waitFor": ".hdt-dap:not(.hien)"}, {"click": "button.hdt-da-tra"}, {"waitFor": ".hdt-dap .hdt-nghi-che"}]}
  ]
}
```

## Chỗ hay lừa

- Bản thử không có bot thật: câu trả lời chọn theo chữ trong câu hỏi ("so sánh", "nhiều nhất", "quá hạn", "tháng"), câu khác chỉ ra một câu chữ mẫu. Bản thử chứng minh trang vẽ đúng từng loại màn, không chứng minh bot tra đúng sổ.
- Ô gõ bị khóa cho tới khi trang hỏi xong máy chủ là tài khoản có được hỏi không: chờ gợi ý hiện rồi mới `fill`.
- Bấm một câu gợi ý là gửi luôn, không cần Enter; trong kịch bản đừng vừa bấm gợi ý vừa gõ.
- Câu trả lời hiện dần từng chữ; trong lúc đó nguồn, link và nút Báo sai đã có trong trang nhưng còn mờ, màn ở ngăn phải thì đã vẽ xong. Chờ `.hdt-dap:not(.hien)` rồi mới chụp: chỉ chờ `.hdt-dap`, `.hdt-bao` hay phần tử của màn thì ảnh ra câu trả lời dở.
- Mở màn tự động chỉ có ở khung rộng; khung 390px phải bấm thẻ `.hdt-the-man` mới thấy màn.
- "Đang tra sổ… N giây", Thôi chờ, Hỏi lại: bản thử trả lời ngay nên không dừng được ở trạng thái đang tra; có trong test trình duyệt.
- Bước tra và phần nghĩ hiện dần lúc đang tra: bản thử trả lời ngay nên chỉ thấy khi bấm nút gập dưới câu trả lời (ba câu có màn có sẵn bước và phần nghĩ); hiện dần có trong test trình duyệt. Phần nghĩ bản thử là chữ viết sẵn, số che sẵn: không chứng minh bộ não che số (test `test_zalo_bot_nghi.py`).
- Tài khoản chưa bật, lỗi đọc trạng thái, màn sai khuôn bị bỏ, chữ có thẻ HTML hiện nguyên chữ: bản thử không dựng được, có trong test trình duyệt.
- Link "Mở trang" trong bản thử chỉ hiện câu "Bản thử chỉ có trang này." và không đi đâu.
- Bảng lệnh và chọn khách chỉ mở khi có sự kiện gõ: `fill` có phát sự kiện `input` nên mở được; bảng mở phía dưới ô gõ ở màn chào (lớp `duoi`), phía trên khi đã có cột chat. Chờ `.hdl-dong` chứ đừng chờ `.hdl-ds`: lúc danh sách khách đang tải bảng chỉ có dòng "Đang tải danh sách khách…".
- Chép (cần quyền clipboard) và Tải CSV (tải tệp) không có trong kịch bản: có trong test trình duyệt (chép giả clipboard, đọc tệp tải về).
- ↑ gọi lại chỉ chạy khi ô gõ trống và trong tab đã hỏi câu nào; bản thử mới mở chưa có câu nào. Esc thôi chờ cần trạng thái đang tra, bản thử không dừng ở đó: cả hai có trong test trình duyệt.
