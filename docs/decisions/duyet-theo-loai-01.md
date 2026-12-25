# DUYET-THEO-LOAI-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng không xem hết mọi thay đổi trước khi lên web. Ai cho qua thì tùy loại:

| Loại thay đổi | Ai cho qua trước khi merge | Người dùng nhận gì |
| --- | --- | --- |
| Việc mới: màn mới, đổi các bước làm, bỏ nút, cột hay chức năng | Người dùng: chọn bản phác, rồi xem bản đã code xong | Như [`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md) mục 2, 4, 5, 7 |
| Sửa lỗi tiền, các bước người dùng làm giữ nguyên | Một phiên riêng review | Một dòng khi đã lên web: sai gì, bao nhiêu sổ bị, một ví dụ số trước → sau |
| Sửa nhỏ: chữ, màu, khoảng cách, lỗi hiển thị mà con số giữ nguyên | Claude, khi check xanh và đã tự lái màn đó | Một dòng kèm ảnh Trước / Sau trên thẻ Theo dõi việc |
| Đổi quy tắc tiền, chỉnh dữ liệu tiền đã lưu | Người dùng | Nguyên nhân, số sổ bị, ví dụ số, cách sửa đề xuất |

1. **Không chắc loại nào thì lấy loại phải hỏi người dùng.** Một PR có hai loại thì theo loại nặng hơn, hoặc tách ra.
2. **Người dùng nói bỏ một sửa nhỏ thì hoàn lại ngay** bằng PR revert, bàn sau. Sửa nhỏ vẫn gom vào một PR mỗi phiên.
3. **Mọi PR đổi mã tiền phải được một phiên riêng review, dù thuộc loại nào**, kể cả khi gọi là chỉ đổi giao diện. Mã tiền là mã lưu, tính, gửi, xuất hay trả lời một số tiền, hoặc đưa chuyến và tiền vào sổ nào. Máy coi mọi `.sql` và mọi file mã ở `web/`, `tools/`, `preview/` là mã tiền, trừ các file đã khai là không đụng tiền ở [`scripts/review-tien.js`](../../scripts/review-tien.js).
4. **GitHub chặn, không chỉ dặn.** Phiên review ghi dấu lên đúng bản đã đọc (`node scripts/review-tien.js dat <PR> <SHA>`). Job `review-tien` ở hàng đợi merge không cho PR đổi mã tiền đi qua khi chưa có dấu, dấu ghi còn lỗi, hoặc mã tiền đã đổi sau bản được đọc. Gộp `main` vào nhánh thì dấu vẫn còn, trừ khi `main` đổi ngay sát dòng của PR: lúc đó phải đọc lại.

## Sửa phạm vi quyết định khác

- [`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md): chỉ còn áp dụng cho việc mới. Mục 3 (đổi nhỏ chờ xem) và mục 6 (lỗi gấp chờ đồng ý) hết hiệu lực.
- [`SUA-LOI-01`](sua-loi-01.md) mục 2: bỏ bước chờ người dùng xem nguyên nhân gốc khi sửa lỗi tiền mà các bước làm giữ nguyên; vẫn chờ khi phải đổi quy tắc tiền hay chỉnh dữ liệu đã lưu. Bước phiên riêng review giữ nguyên và nay có máy chặn. Mục 1 và 3 không đổi.
- Không đổi luật tiền, dữ liệu, quyền đăng nhập và cách triển khai.

## Ngày / nguồn

25/12/2026, người dùng, chat. Người dùng: "current process is bottleneck i think, i cant review all". Claude đưa hai bản: A duyệt theo loại, B một giờ xem cố định mỗi ngày. Người dùng: "A is ok, moreover i need a better flow for claude to work also". Bảng và điều kiện GitHub chặn trước khi bỏ bước chờ nằm trong bản A người dùng đã xem. Bản đó còn đề xuất tối đa ba việc mới đang code cùng lúc; cùng ngày người dùng nói không chạy ít phiên hơn được ("cant run fewer session") nên bỏ; cách nhận mã tiền, cách ghi dấu và mục 1 là chi tiết Claude viết.

Bằng chứng, đo từ PR đã merge:

- Từ 23/12 tới 25/12/2026 có 55 PR, khoảng 32 PR nhìn thấy trên web: 22 việc mới, 6 sửa lỗi tiền, 4 sửa nhỏ.
- Hai bước bắt hai loại lỗi khác nhau. Người dùng xem thì thấy bố cục khó dùng; phiên riêng review mới thấy số sai. Có PR người dùng đã xem và đồng ý mà phiên review vẫn tìm ra phụ phí bị ghi đè.
- Bản đầu kê file đụng tiền. Phiên riêng review chặn vì danh sách sót chỗ máy tự thêm, xóa chuyến, màn Đội xe, file xuất Excel và vài công cụ của bot, nên đổi thành kê file không đụng tiền. Thử trên 200 PR gần nhất: bản kê cũ bắt 97, bản mới bắt 129 và không sót PR nào bản cũ bắt; từ 23/12 là 40 trên 67 PR.

## Hiệu lực và giới hạn

ĐÃ CHỐT, áp dụng từ khi PR này merge, vì cổng chặn đi cùng PR.

- Mọi phiên dùng chung một tài khoản GitHub: cổng chặn được quên, không chặn được phiên cố tình tự chấm bài mình. Lệnh ghi dấu từ chối khi đang đứng ở chính nhánh của PR. Đổi chính cổng này (kể cả bản khai và test của nó) cũng tính là đổi mã tiền, nên phải có phiên khác đọc. Gỡ cổng khỏi `ci-ok` thì `scripts/test-check-gates.js` (A09) đỏ.
- File mới quên khai thì thừa một lượt review, không lọt. File đã khai mà về sau có trường tiền (`…_vnd`) thì test đỏ; tiền mang tên khác thì test không thấy. Test và dữ liệu giả được miễn, nhưng công cụ thật mượn hàm của chúng thì test cũng đỏ.
- Cổng chỉ xem `.sql` và file mã. File cấu hình `.json`, `.html`, `.css` không tính.
- Mỗi PR trong hàng đợi phải có lượt kiểm riêng thì cổng mới đủ: cài đặt hàng đợi của GitHub giữ ở `ALLGREEN` ([`MERGE-QUEUE-01`](merge-queue-01.md)), nằm ngoài repo nên test không canh được.
- Sửa nhỏ mà xấu thì có thể nằm trên web vài giờ trước khi người dùng thấy.
- [ ] Kiểm lại 2027-01-08: đếm sửa nhỏ bị người dùng bảo bỏ, PR tiền bị cổng chặn đúng và chặn oan, số PR đang chờ người dùng xem; sửa nhỏ bị bỏ quá một phần tư thì đề xuất quay lại xem trước.
