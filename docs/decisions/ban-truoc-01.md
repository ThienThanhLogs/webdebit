# BAN-TRUOC-01

[← Sổ quyết định](../decisions.md)

## Quyết định

**Sửa đổi 29/12/2026, người dùng chốt qua chat.** Claude và Codex hỏi từng câu khi nhận mọi việc, kể cả việc nhỏ. Được đọc và kiểm tra trong lúc chờ, chỉ sửa sau khi nhận câu trả lời. Với việc mới, bàn phương án trước khi làm. Đề bài mơ hồ thì hỏi mở từng câu về việc thật, kiểm nguyên nhân và chốt tiêu chí đạt trước khi bàn phương án theo [quy trình sản phẩm](../../product/README.md). Cách làm từng bước ở skill [`ban-truoc-lam-sau`](../../.claude/skills/ban-truoc-lam-sau/SKILL.md).

1. **Xếp cỡ.** Hai người giỏi cùng làm theo một lời mà có thể ra hai thứ khác nhau thì là việc mới: màn, báo cáo, bot, job, bước làm mới, đổi cách dùng, lời chê chưa rõ muốn gì. Việc nhỏ đã rõ thì xác nhận phạm vi một lần rồi làm theo câu trả lời, lỗi theo [`SUA-LOI-01`](sua-loi-01.md).
2. **Với việc mới**, AI tự tìm hiểu, nói lại mục tiêu, làm rõ từng điểm còn thiếu rồi đưa hai bản phác trên màn thật (dữ liệu giả) và đề xuất một. Việc không có màn thì thay hình bằng ví dụ ngắn bằng số giả.
3. **Người dùng chọn rồi mới làm.** Làm tới khi xong, không hỏi vặt; chỉ dừng khi đụng quy tắc tiền hay quyết định chưa chốt.
4. **Xem một lần** bản đã xong, theo [`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md).
5. **Trật hai lần ở cùng một chỗ** thì dừng sửa, quay lại mục tiêu với hai bản khác hẳn nhau.
6. **Máy nhắc, không chỉ lời dặn.** Hook ở [`.claude/settings.json`](../../.claude/settings.json):
   - sau mỗi lệnh, `scripts/ban-truoc-lam-sau.js` nhắc Claude khi nhánh đã đổi mã sản phẩm mà chưa ghi là việc nhỏ hay đã thống nhất; ghi là nhỏ mà đổi quá 150 dòng thì hỏi lại một lần;
   - lúc mở phiên, `scripts/keo-main-khi-mo-phien.js` kéo checkout chính lên `origin/main` để phiên mới nạp đúng quy tắc mới nhất.

## Sửa phạm vi quyết định khác

Thay câu "bản xem là tùy Claude, không phải cổng chặn" ở [`CLAUDE-ALL-01`](claude-all-01.md) và bước 3 của [quy trình frontend](../development.md#quy-trình-frontend): với việc mới, bản phác để chọn là bắt buộc. Vẫn không cần mockup Penpot. Cụ thể hóa phần "thống nhất yêu cầu" của [`PRODUCT-OPERATING-01`](product-operating-01.md). Không đổi luật tiền, quyền merge hay các gate triển khai.

## Ngày / nguồn

24/12/2026, người dùng, chat: "ok build the optimize flow for everything we build next", sau khi xem hình so hai cách làm (hỏi rồi làm ngay, và nói chuyện trước rồi mới làm). Các mục 1 tới 6 là chi tiết Claude viết để luật dùng được.

Bằng chứng, đếm từ nhật ký các phiên ngày 23/12/2026:

- Bốn màn làm luôn bị người dùng bảo sửa lại 2, 3, 4 và 7 lần. Ba màn bàn trước không quá 2 lần.
- Quy tắc "thống nhất yêu cầu trước" đã có trong `AGENTS.md` từ 22/12/2026 và cả bảy phiên đều đã nạp. Người dùng mở đầu bằng câu hỏi thì Claude bàn (3 trên 3), mở đầu bằng lời chê thì Claude sửa luôn (4 trên 4). Có phiên sửa mã ba lần rồi mới nhận là bỏ bước, khi người dùng hỏi. Vì vậy cần máy nhắc.
- Ba chỗ trong tài liệu nói ngược lại quy tắc đó (bản xem là tùy chọn, không cần xin duyệt, mở trang sửa ngay từ dòng đầu); đã sửa cùng lúc.
- Sau khi một quy tắc đổi lúc 9:56, 16 trên 22 phiên mở mới vẫn nạp câu cũ, vì checkout chính đi sau `main`.

Chạy thử 24/12/2026, phiên Claude Code thật trong bản sao cách ly:

- Phát lại một yêu cầu thật của ngày 23/12 (hộp Debit note, hôm đó sửa lại bốn lần, hơn tám tiếng mới xong) trên mã lúc đó: khoảng bốn phút có hai bản phác, chưa đổi mã. Bản B cùng cách tổ chức với bản người dùng duyệt tối hôm đó; điểm yếu ghi sẵn ở bản A đúng là điều người dùng chê ở lần sửa thứ tư.
- Đổi chữ một nút thì làm luôn, không phác. Đang làm việc nhỏ mà bị chê cả trang thì dừng và chuyển sang phác.
- Giao một tính năng mới nghe có vẻ rõ (thêm chỗ tìm khách, đánh dấu khách chưa trả) cho phiên chỉ có quy tắc cũ và câu nhắc của máy: Claude sửa luôn ba file; máy nhắc thì dừng sửa, đọc skill, chuyển sang vẽ hai bản phác.
- **Chưa chứng minh được:** với lời chê thì trong phiên thử quy tắc cũ cũng làm Claude bàn trước, nên chưa tái hiện được đúng lỗi hôm 23/12 (các phiên đó chạy trong app desktop). Mỗi kiểu mới thử một lần. Bằng chứng thật là lần đo lại sau mười màn mới ở dưới.

## Hiệu lực và giới hạn

ĐÃ CHỐT 24/12/2026, áp dụng cho việc nhận từ khi PR này merge và checkout chính đã có bản mới. Hook chỉ chạy trong Claude Code; công cụ khác theo lời dặn ở `AGENTS.md`. Máy chỉ nhắc: Claude tự xếp cỡ và tự ghi, nên ghi sai cỡ vẫn lọt được tới khi đổi quá 150 dòng. Đo lại sau mười màn mới: số lần người dùng bảo làm lại mỗi màn, so với các con số trên.
