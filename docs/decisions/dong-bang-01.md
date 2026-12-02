# DONG-BANG-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 28/11/2026: **từ buổi bàn giao dự án 29/11/2026, đóng băng tính năng mới; chỉ làm sửa lỗi và việc cho
ngày 1/12/2026.**

Lý do, theo audit trước bàn giao (28/11/2026, chỉ đọc):

- 7 ngày trước bàn giao có 129 commit lên `main` và 20 quyết định mới.
- Từ 1/12 mọi đầu vào sổ nợ do người gõ trên web ([`WEB-CHINH-01`](web-chinh-01.md)), trong khi các đường nhập tiền gần như
  chưa người thật nào dùng.
- Thêm tính năng lúc này làm lỗi khó tìm hơn, và người nhận bàn giao phải nắm một hệ thống còn đang đổi.

Claude đặt cách hiểu dưới đây (ĐỀ XUẤT, trong phạm vi câu đã chốt).

**Được làm:**

- Sửa lỗi:
  - hành vi sai so với quyết định đã chốt;
  - lỗi bảo mật;
  - nâng phụ thuộc để vá lỗi.
- Việc cho ngày 1/12 ở [PLAN](../../PLAN.md):
  - bài làm thử của người nhập, đối soát cuối tháng 11, giữ tháng 11 mở;
  - tắt máy theo Sheet sổ nợ, khóa Sheet, chỗ ghi tạm khi `hao` sập.
- Vận hành: sao lưu, cảnh báo, sự cố trên `hao`. Tài liệu và bàn giao.
- Các việc người dùng đã giao ngày 28/11, trước khi chốt quyết định này:
  - diễn tập các đường nhập tiền trên bản sao;
  - sổ tay bảo trì;
  - gỡ mã cũ thời V6/M1;
  - kê mã theo Sheet sổ nợ, và gỡ phần đó sau khi máy tắt ngày 1/12.

**Không làm, tới khi người dùng bỏ đóng băng:**

- Trang, luồng, module hay máy mới; đổi quy tắc tiền.
- Tách hay viết lại mã chỉ để gọn, khi không gắn với một lỗi.
- Các việc mới đang dở: giữ nguyên, không merge, không bật.
  - Sổ tiền P0-a ([`SO-TIEN-01`](so-tien-01.md); ThienThanhLogs/webdebit#639, ThienThanhLogs/webdebit#649).
  - Thu chi tự sinh (ThienThanhLogs/webdebit#632).
  - Đội xe đợt 3: dầu, sửa chữa, định phí, lãi lỗ.
  - Cài bot Zalo hỏi đáp ([`ZALO-BOT-01`](zalo-bot-01.md)); bật báo thu chi qua Telegram ([`TELEGRAM-01`](telegram-01.md)).

Ca không rõ là sửa lỗi hay tính năng: hỏi người dùng trước khi làm.

## Phạm vi

Áp cho mọi người và mọi phiên AI làm trên repo này. Không đổi DB, quyền, tiền hay máy đang chạy. Thay câu "Tạm dừng thêm tính
năng mới cho tới khi song song đã chạy" của PLAN bản 23/11/2026; câu đó đã bỏ khỏi PLAN ngày 28/11/2026.

## Ngày / nguồn

28/11/2026, chat, phiên audit trước bàn giao. Claude hỏi "Ghi quyết định đóng băng tính năng mới sau bàn giao, chỉ sửa lỗi và
việc ngày 1/12?"; người dùng chọn "Ghi quyết định". Số commit và số quyết định đếm trên `main` từ 21/11 tới 28/11/2026.

## Trạng thái

ĐÃ CHỐT 28/11/2026: đóng băng tính năng mới từ bàn giao 29/11/2026, chỉ sửa lỗi và việc cho ngày 1/12. Danh sách được làm và
không làm ở trên là ĐỀ XUẤT của Claude.

Ngoại lệ đã chốt:

- 1/12/2026 21:55, chat: người dùng bỏ đóng băng cho việc tăng tốc tải dữ liệu của web
  ([HIEU-NANG-03](../../specs/hieu-nang-03.md): bộ nhớ đọc theo từng sổ, tính sẵn Tổng quan, trả 304 cho lượt tự đọc lại; phần 304 sau đó bỏ, lý do ở spec).
  Claude hỏi "Bạn có muốn bỏ đóng băng cho bước 1–3 để mình viết spec rồi làm không?"; người dùng trả lời "Bỏ đóng băng, làm".
  Claude hiểu là bỏ cho phạm vi của câu hỏi; các việc khác vẫn đóng băng.
- 2/12/2026 09:26, chat: người dùng giao tăng tốc mở Sổ khách phía trình duyệt ([MO-SO-NHANH-04](../../specs/mo-so-nhanh-04.md):
  gộp các lần vẽ lại, đọc ảnh và trạng thái giá song song với sổ, sửa bề ngang cột tại chỗ). Claude hỏi "Bạn muốn tôi làm mục 1
  và 2 ngay (coi như sửa lỗi giật khi mở sổ), hay để sau khi bỏ đóng băng?"; người dùng trả lời "Làm 1 và 2 ngay". Mục 3 (tách
  gói JS) chưa giao.
- 2/12/2026 10:38, chat: người dùng giao tính sẵn các sổ vừa mở ([HIEU-NANG-04](../../specs/hieu-nang-04.md)). Claude
  tìm hiểu vì sao sổ lớn đôi khi chờ 1–2 giây, nêu ba cách sửa và hỏi "Bạn có muốn tôi làm cách 1 không?"; người dùng trả lời
  "Làm cách 1". Cách 2, 3 chưa giao.
- 2/12/2026 18:38, chat: người dùng bỏ đóng băng cho giai đoạn 2b của [v7-sheet-contract](../../specs/v7-sheet-contract.md)
  (máy đồng bộ chuyến đọc thẳng file booking của đối tác, ThienThanhLogs/webdebit#751). Claude hỏi "Bạn có bỏ đóng băng cho 2b
  để mình merge PR #751 ngay không, hay để PR nằm chờ tới khi bỏ đóng băng?"; người dùng trả lời "Bỏ đóng băng, merge". Claude
  hiểu là bỏ cho 2b, gồm cả PR đổi mặc định sau khi đối chiếu hai nguồn đạt; các việc khác vẫn đóng băng.
- 2/12/2026 23:00, chat: người dùng giao máy canh Sheet ([`CANH-SHEET-01`](canh-sheet-01.md): hỏi Google giờ sửa file, file đổi
  thì đọc Sheet ngay). Claude hỏi "Bạn cho phép làm cách B ngoài đóng băng không?"; người dùng so sánh B với C rồi trả lời "LÀM b".

**BỎ ĐÓNG BĂNG 3/12/2026**, chat: Claude hỏi "Bạn cho phép làm ý 1 ngoài đóng băng không, hay chỉ làm ý 2 trước?" (ý tăng thời
gian thực, [`SO-DOI-TUC-THI-01`](so-doi-tuc-thi-01.md)); người dùng trả lời "ok bỏ đóng băng và làm ý 1 và 2". Claude hiểu là bỏ
đóng băng cho mọi việc, không chỉ hai ý đó. Các việc mới từng dừng (sổ tiền P0-a, thu chi tự sinh, Đội xe đợt 3, bot Zalo, báo
Telegram, đổi tên sổ) không tự chạy lại: chờ người dùng giao từng việc. Quyết định này chỉ còn là lịch sử.
