# THEO-DOI-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Web có màn **Theo dõi việc** (chỉ quản lý) để sếp thấy việc sắp làm, đang làm, tạm dừng, cần sếp quyết và đã lên web. Spec:
[`specs/theo-doi-01.md`](../../specs/theo-doi-01.md).

1. **Bảng cột** (phương án A): dải "Cần sếp quyết" ở trên, chỉ hiện khi có thẻ; dưới là 4 cột Sắp làm · Đang làm · Tạm dừng ·
   Đã lên web. Kéo thả được. Việc đã xong dẫn sang [Nhật ký](nhat-ky-01.md), không chép lại.
2. **Thẻ do Claude gõ hộ**: phiên Claude nhận việc đáng kể thì thêm thẻ bằng lời thường cho sếp qua
   `cong-no-web-handoff/tools/the_viec.py`, mở PR thì gắn số PR. Người làm và sếp vẫn thêm, sửa, kéo được.
3. **Thẻ chạy theo PR**: máy chủ đọc PR đang mở mỗi 5 phút (PR đã merge lấy từ Nhật ký); thẻ có PR tự sang Đang làm khi PR mở,
   sang Đã lên web khi mọi PR của thẻ đã merge. Chỉ chuyển khi trạng thái PR đổi, nên kéo tay không bị kéo ngược.
4. **Mọi quản lý được sửa**; người nhập sổ (vai người dùng) không thấy màn ([`QUYEN-01`](quyen-01.md)). Mỗi thay đổi ghi ai
   làm vào lịch sử thẻ.
5. **Lưu ngoài DB**: `theo-doi.json` trong thư mục của Nhật ký trên `hao` (đã có quyền ghi), không đụng tiền.
6. Lịch họp **chưa** đưa lên màn này; họp vẫn ở bảng Artifact trên claude.ai nếu cần.
7. **Máy tự thêm và xếp việc** (bổ sung chiều 3/12/2026): PR chưa gắn việc nào thì máy tự thêm thẻ — PR đang mở vào Đang làm
   (nháp vào Tạm dừng), PR đã merge từ 3/12/2026 vào Đã lên web — tự xếp mảng theo luật của Nhật ký, Claude viết lại tên bằng
   lời thường cho sếp. Gắn PR vào một việc khác thì thẻ máy thêm tự bỏ; xóa việc thì PR đó không bị thêm lại.
8. **Không chữ kỹ thuật, có màu** (bổ sung chiều 3/12/2026): mặt thẻ và đầu màn không số PR, không chữ GitHub; mỗi cột một màu
   trạng thái, mảng là nhãn màu; tên mảng nói theo lời người dùng, đổi cả ở Nhật ký.
9. **Mở thẻ xem như một PR gọn** (bổ sung tối 3/12/2026): bấm thẻ mở trang xem (bấm "Sửa" mới ra form): tên và một dòng mô
   tả, ảnh **Trước/Sau**, nút **Bấm thử**, khối **Chi tiết kỹ thuật** thu gọn (ai cần thì mở), lịch sử. Ảnh chụp trên máy
   chủ giả, dữ liệu bịa. Bản bấm thử dựng từ chính giao diện thật với dữ liệu giả, đặt trên `hao` (chỉ quản lý mở được, chạy
   trong hộp cát, không gọi được sổ thật); việc đã lên web có thêm nút sang đúng trang thật. Thẻ máy tự thêm lấy chi tiết kỹ
   thuật từ nội dung PR, Claude viết thêm một dòng mô tả lời thường; ảnh và bản thử do phiên Claude làm việc đó đưa lên.

## Ngày / nguồn

3/12/2026, chat. Người dùng muốn một nơi để sếp theo dõi tính năng làm cho webdebit; Claude nêu hai hướng (bảng trên claude.ai
hoặc màn trên `hao`), người dùng chọn "tạo 1 màn mới riêng". Câu hỏi nguồn thẻ: người dùng hỏi "có cách nào để claude hiểu và
gõ cho mình luôn ko?" → Claude chọn gõ hộ từ phiên làm việc + tự chạy theo PR. Quyền: "Mọi quản lý". Họp: "Chưa, chỉ theo dõi
việc". Bố cục: "A. Bảng cột". Đóng băng đã bỏ hẳn sáng 3/12/2026 ([`DONG-BANG-01`](dong-bang-01.md)).

## Hiệu lực và giới hạn

ĐÃ CHỐT 3/12/2026; mục 7–8 người dùng chốt chiều cùng ngày sau khi xem bản đầu ("kanban này nhìn cùi quá", "màu sắc còn
hơi chán, chữ còn technical quá, với chưa tự tạo và phân loại cho mình"), chọn trong hộp hỏi: "Cột màu theo trạng thái",
"Đang làm + đã lên từ 3/12", bỏ cả bốn loại chữ kỹ thuật. Mục 9 người dùng chốt tối 3/12/2026: gửi bài về cách một nhóm
viết PR khi làm với AI (tên và một dòng, ảnh Trước/Sau, link bản thử, phần kỹ thuật do AI viết thu gọn) kèm câu "khi check
tasks mình muốn nó phải như vậy nè", rồi chọn trong hộp hỏi: "Bản thử trên hao", "Dữ liệu giả", "Trang xem kiểu PR", "Đọc từ
PR". Thẻ chỉ đúng khi phiên Claude nhớ gõ (`CLAUDE.md` trỏ skill `.claude/skills/bang-viec-cho-sep/`, từ 4/12/2026); PR đang mở chưa có thẻ vẫn hiện ở cuối cột
để không bị giấu. GitHub không token cho 60 lượt/giờ mỗi máy; Nhật ký và bảng này mỗi bên hỏi 12 lượt/giờ (cộng vài lượt
Nhật ký đọc chi tiết PR mới merge). Sáng 3/12/2026 hết lượt (chung IP), người dùng chốt cấp token: token GitHub chỉ đọc
repo public trong `/etc/webdebit/github.token` (`v7app`, mode 600), drop-in `github-token.conf` đặt
`WEBDEBIT_GITHUB_TOKEN_FILE`; có token thì 5.000 lượt/giờ, lượt 304 không tính. Người dùng tự tạo và tự đặt token (tổ chức chỉ nhận token fine-grained hạn tối đa 366 ngày); hết hạn thì
hai màn quay về 60 lượt/giờ và đầu màn báo hết lượt.

**Từ 4/12/2026:** màn có ba tab (Hôm nay · Bảng cột · Lịch sử), bảng cột nằm ở tab Bảng cột; Nhật ký là tab Lịch sử ([`THEO-DOI-02`](theo-doi-02.md)).
