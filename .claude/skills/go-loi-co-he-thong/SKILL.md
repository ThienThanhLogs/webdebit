---
name: go-loi-co-he-thong
description: 'Quy trình gỡ lỗi trong repo webdebit: tìm nguyên nhân gốc trước khi sửa. Dùng khi người dùng báo lỗi, gặp lỗi, test đỏ (local hoặc CI), số tiền/số dư lệch, Deploy hao đỏ hoặc hành vi lạ — trước khi đề xuất bất kỳ cách sửa nào.'
---

**Mục đích:** sửa đúng gốc, không vá triệu chứng: có nguyên nhân gốc kèm bằng chứng rồi mới đề xuất sửa; báo đã sửa khi triệu chứng ban đầu đã hết ở đúng nơi nó xảy ra.

**Phạm vi file:** lúc chẩn đoán chỉ đọc và chạy lệnh; sửa trong phạm vi nhiệm vụ. Không chạy DDL, loader hay ghi DB thật để chẩn đoán.

**Trước khi chẩn đoán: đủ thông tin** ([`SUA-LOI-01`](../../../docs/decisions/sua-loi-01.md); bỏ qua khi lỗi là test đỏ, CI đỏ hay log đã nói rõ)

Lỗi người dùng báo cần năm điều: màn và sổ/tháng nào; đã làm gì; mong thấy gì; đã thấy gì; lúc nào, ai gặp. Tự tìm phần thiếu trước (trang Lịch sử, log `CAU-BAO:` theo [`GHI-CAU-BAO-01`](../../../docs/decisions/ghi-cau-bao-01.md), mở đúng màn chỉ đọc). Vẫn thiếu điều làm đổi hướng tìm thì hỏi một lần, gộp các câu. Không đoán "mong thấy gì" của một con số. Tên khách, số tiền thật chỉ ở chat, không vào repo hay PR.

**Cách làm**
- Hệ nhiều tầng (UI → API V7 → PostgreSQL, CI → `npm run check` → bộ test): ghi dữ liệu vào/ra ở mỗi ranh giới, chạy một lần để thấy tầng nào hỏng rồi mới đào tầng đó. Giá trị sai nằm sâu thì lần ngược tới nguồn và sửa ở nguồn.
- Có đoạn code tương tự đang chạy đúng trong repo thì so với nó.
- Viết test tái hiện lỗi trước (đỏ), rồi mới sửa (xanh). Một bản sửa cho đúng gốc, không kèm refactor tiện tay; kiểm lại theo skill `kiem-chung-truoc-khi-bao-xong`.
- **Lỗi đụng tiền thì dừng chờ người dùng** trước khi viết bản sửa (mục dưới). Đang sửa lỗi khác mới thấy đụng tiền thì dừng ngay lúc đó.
- Đã thử 3 bản sửa mà không được: dừng, nghi thiết kế chứ không thử bản thứ 4; báo người dùng và bàn hướng khác.

**Lỗi đụng tiền** (`SUA-LOI-01`)

Là lỗi mà bản sửa làm đổi một số tiền web lưu, tính, hiện, xuất hoặc bot trả lời, hoặc đổi khách, tháng, ngày, điều kiện ghi của số đó. Chỉ đổi cách trình bày mà con số giữ nguyên thì không tính. Không chắc thì coi là đụng tiền.

1. **Trình nguyên nhân gốc rồi chờ.** Bằng lời thường: sai ở đâu và vì sao, bao nhiêu sổ bị (số đếm), một ví dụ số trước → sau, định sửa thế nào, dữ liệu đã lưu sai thì có phải chỉnh không. Trong lúc chờ được viết test đỏ trên nhánh; không viết bản sửa, không merge, không ghi dữ liệu.
2. **Phiên riêng review trước khi merge.** `ci-ok` xanh thì mở một phiên mới (`start_session`, `context: "fresh"`, worktree riêng; người dùng đã chốt bước này nên không hỏi lại). Phiên đó không push, không sửa nhánh PR, không ghi dữ liệu; chỉ thử bỏ bản sửa trong worktree của nó. Đưa cho nó: số PR và SHA, năm điều ở trên, quy tắc tiền liên quan. Không đưa kết luận của mình, để nó tự tìm nguyên nhân gốc từ code. Nó phải trả lời: bản sửa có đúng gốc không; còn trường hợp nào số vẫn sai; test có đỏ khi bỏ bản sửa không.
3. **Chưa có kết quả review thì không merge, không bật `--auto`.** Phát hiện của phiên review thì đối chiếu với code rồi sửa hoặc nói rõ vì sao không. Sửa thêm code sau review thì review lại phần đổi. Không mở được phiên riêng thì nhờ người dùng mở; tự review không thay được.

**Bẫy đã biết của repo (kiểm trước khi kết luận là lỗi code)**
- Worktree thiếu `.venv`: unittest/viewer đỏ giả (thiếu `tzdata`), ruff FAIL giả. Đặt `VIRTUAL_ENV` và `WEBDEBIT_PYTHON`.
- Test đỏ quanh 17:00 UTC hoặc ngày 1 hằng tháng: ranh giới tháng giờ VN; truyền `today_month`, ghim `page.clock`.
- `ERR_NO_BUFFER_SPACE` trên runner Windows: `connect()` của Chromium thỉnh thoảng trả 10055, chưa rõ gốc, không phải cạn cổng. `test` ở `shared-browser.js` đã tự chạy lại ca một lần và ghi `Thử lại ca này vì ...`. Rơi vào CSS/JS thì triệu chứng là bố cục sai hoặc chờ quá 30 giây, không hiện mã lỗi này.
- Test mất mạng bằng Playwright: Chrome tự gửi lại GET khi socket bị cắt một lần; dùng `page.route` abort `{times: 1}`.
- Số tiền lệch: đối chiếu quy tắc ở `AGENTS.md` (NULL không phải 0, pending ngoài số dư, thu theo nợ cũ trước, opening không cộng lại lịch sử) trước khi nghi phép tính.

**Sau khi lên `hao`: xem lại triệu chứng ban đầu**

`Deploy hao` xanh thì làm lại đúng việc người dùng đã báo, trên web thật, đúng màn và sổ đó, chỉ đọc. Phải bấm lệnh ghi mới thấy lỗi thì không tự bấm: nhờ người dùng thử, và báo "đã lên web, chờ kiểm". Còn lỗi thì quay lại bước tìm nguyên nhân gốc. Lỗi không có trên web (test, CI, công cụ) thì chạy lại ở đúng nơi nó đỏ.

**Hoàn thành khi:** nêu được nguyên nhân gốc kèm bằng chứng (lệnh, output, dòng code); có test đỏ → xanh; `npm run check:may` xanh ở máy và `ci-ok` xanh trên PR; triệu chứng ban đầu đã hết ở nơi nó xảy ra; lỗi đụng tiền có lời đồng ý của người dùng và kết quả của phiên review. Nếu kết luận là lỗi môi trường hoặc bên ngoài: ghi lại đã điều tra gì, xử lý phù hợp (thử lại, thông báo lỗi rõ) và nói thẳng là chưa sửa được gốc.

**Điều cấm:** đề xuất sửa trước khi có nguyên nhân gốc; sửa nhiều chỗ cùng lúc rồi chạy test; tắt, skip hoặc nới test để cho xanh; tuyên bố đã sửa khi chưa chạy lại đúng triệu chứng ban đầu; merge bản sửa đụng tiền khi thiếu lời đồng ý hoặc thiếu review của phiên riêng.

Phỏng theo skill `systematic-debugging` của [obra/superpowers](https://github.com/obra/superpowers) (MIT, © Jesse Vincent).
