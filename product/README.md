# Product Operating Model

Cách một chủ nghiệp vụ làm sản phẩm trực tiếp với AI, áp dụng cho WebDebit từ 22/12/2026 ([PRODUCT-OPERATING-01](../docs/decisions/product-operating-01.md)), gọn lại 24/12/2026 để việc không rơi giữa chừng ([VIEC-KHONG-ROI-01](../docs/decisions/viec-khong-roi-01.md)). Quy tắc nghiệp vụ, quyền truy cập và triển khai vẫn theo [hướng dẫn chung](../AGENTS.md).

## Năm bước

| Bước | Xong khi | `Status` trong hồ sơ |
| --- | --- | --- |
| Vấn đề | Biết ai vướng gì, có bằng chứng, có số trước khi đổi hoặc cách đo | `van-de` |
| Chọn | Người dùng đã chọn một bản phác, thống nhất phạm vi và thế nào là đạt | `chon` |
| Làm | Code, test, review xong; người dùng đã xem nếu nhìn thấy trên web | `lam` |
| Lên web | Bản đó thật sự chạy trên `hao`, và **đã hẹn ngày kiểm lại** | `len-web` |
| Có dùng | Tới ngày hẹn đã đếm: giữ, sửa hay bỏ | `co-dung` |

Dừng giữa chừng thì `dung`, ghi lý do và điều kiện làm lại. Có bằng chứng mới thì quay lại bước trước. PR đã merge chưa phải là đã lên web; cột Đã lên web ở màn Theo dõi việc suy từ PR merge nên báo trạng thái thì kiểm lượt triển khai riêng ([THEO-DOI-01](../docs/decisions/theo-doi-01.md)).

**Hẹn kiểm lại** là một dòng trong spec, quyết định, nhật ký hay hồ sơ initiative của chính việc đó. Tới ngày thì phiên nào mở cũng được nhắc; kiểm xong đổi `[ ]` thành `[x]` và ghi kết quả:

```
- [ ] Kiểm lại YYYY-MM-DD: <đếm gì, ở đâu>; không ai dùng thì đề xuất bỏ.
```

## Ba làn

1. **Lỗi tiền** luôn đi trước. Thấy mà chưa sửa ngay thì gõ thẻ tên bắt đầu bằng `Lỗi tiền:` ngay lúc thấy, không đợi có PR; cách sửa theo [SUA-LOI-01](../docs/decisions/sua-loi-01.md).
2. **Sửa nhỏ:** lỗi rõ, yêu cầu đã cụ thể. Sau câu xác nhận, theo quy trình rút gọn.
3. **Việc mới:** đủ năm bước. So mức ảnh hưởng, tần suất, bằng chứng và công sức; chưa chắc có giá trị thì ở lại bước Vấn đề, không tự gán điểm khi chưa có số.

Ai cho qua trước khi merge ở từng làn: [DUYET-THEO-LOAI-01](../docs/decisions/duyet-theo-loai-01.md). Việc người dùng đã tạm dừng thì chờ giao lại.

## Máy soi việc rơi

Mở phiên nào thì [`scripts/viec-do-dang.js`](../scripts/viec-do-dang.js) cũng đọc git, GitHub và bảng Theo dõi việc rồi báo tối đa ba dòng: **chờ người dùng**, **rơi giữa chừng** (file chưa commit hay commit chưa vào PR quá một ngày, PR đứng yên quá ba ngày hoặc xung đột quá một ngày, thẻ lỗi tiền chưa ai làm), **tới hẹn kiểm lại**. Phiên báo lại cho người dùng sau phần hỏi làm rõ nếu có, không tự làm. Mỗi việc rơi có ba lối ra: làm tiếp tới PR, đóng hẳn, hoặc cố ý để đó: `node scripts/viec-do-dang.js giu <mã> "<lý do>" [ngày]`. Quá ba việc chờ người dùng thì máy khuyên trả lời bớt, không chặn.

Máy không thấy ý tưởng mới chỉ nói trong chat: gõ thẻ thì nó mới không mất.

## Nguồn chính thức

| Câu hỏi | Nguồn duy nhất |
| --- | --- |
| Vì sao phát triển, kết quả nào quan trọng? | [Chiến lược và chỉ số](strategy.md) |
| Bài toán lớn đang làm, bằng chứng, bước kế tiếp? | Initiative trong `product/initiatives/` |
| Mốc và thứ tự ưu tiên? | [Roadmap](../docs/roadmap.md), [PLAN](../PLAN.md) (ngắn, trỏ tới initiative đang tập trung) |
| Hành vi cụ thể của thay đổi? | [Spec](../specs/README.md) |
| Quy tắc nghiệp vụ, điều đã chốt? | [Nghiệp vụ](../docs/business-rules.md), [quyết định](../docs/decisions.md) |
| Cách làm, kiểm, phát hành? | [Quy trình phát triển](../docs/development.md), code, test, CI, nhật ký triển khai |
| Việc đang chờ, đang làm, tạm dừng? | Màn Theo dõi việc và PR GitHub |

Không giữ bản sao của spec hay quyết định. Bằng chứng nhạy cảm ở ngoài Git; hồ sơ chỉ ghi kết quả tổng hợp đã lọc, ngày, môi trường và con trỏ.

## Làm rõ và thống nhất yêu cầu (Requirements Elicitation & Alignment)

AI dẫn dắt phần này. Đọc hiện trạng từ code, dữ liệu được phép đọc và quyết định đã chốt trước, rồi xác định: người dùng muốn giải quyết gì và vì sao lúc này; ai làm tác vụ đó, đang vướng gì; luồng nào bị tác động, giới hạn dữ liệu, quyền, tiền nào; khi nào coi là đạt; giả định nào thiếu bằng chứng và điều gì chỉ chủ nghiệp vụ chốt được.

- **Hỏi từng câu** theo [BAN-TRUOC-01](../docs/decisions/ban-truoc-01.md). Tự tra điều repo trả lời được. Mỗi lượt một câu, chờ trả lời rồi chọn câu tiếp theo. Khi cần người dùng quyết định, nêu đề xuất và lý do. Khi tìm hiểu trải nghiệm, để họ tự kể. Chờ câu trả lời trước khi sửa, ghi dữ liệu, push hoặc phát hành. Im lặng không phải đồng ý.
  - Việc nhỏ đã rõ thì xác nhận phạm vi một lần. Ví dụ “Mình đề xuất chỉ đổi nhãn ở Báo cáo tháng để giữ cách gọi ở Sổ khách. Phạm vi đó đúng ý bạn chứ?”
  - Với lời chê hoặc vấn đề chưa rõ, đi theo bằng chứng dưới đây. Bỏ qua điều đã biết. Độ sâu tùy mức chưa chắc chắn và hậu quả nếu hiểu sai.
    1. Xin một lần xảy ra gần nhất bằng một câu mở ngắn. Ví dụ “Bạn kể lại lần gần nhất chuyện này xảy ra được không?” Dừng để nghe, kể cả khi đề bài xin luôn giải pháp.
    2. Lần theo người làm, mục tiêu, thứ tự thao tác, nguồn họ tra và chỗ phải dừng hoặc làm lại. Mỗi lượt chọn một chi tiết từ câu vừa nghe để hỏi sâu.
    3. Phân biệt triệu chứng với nguyên nhân. Đối chiếu lời kể với quy tắc, code, dữ liệu được phép đọc hoặc ca tái hiện. Tìm một trường hợp tương tự làm được để kiểm giả thuyết khác. Code chỉ cho biết máy làm gì. Thiếu bằng chứng thì nói rõ điều chưa biết và hỏi cách kiểm, chưa thiết kế.
    4. Xác định tần suất, hậu quả và cách người làm biết kết quả đúng. Nói lại ngắn gọn ai gặp gì, vì sao, bằng chứng và tiêu chí nghiệm thu quan sát được. Chờ xác nhận phần còn mở.
    5. Sau khi thống nhất mới so phương án theo tiêu chí đó, kể cả thay đổi quy trình làm việc nếu phù hợp. Ghi bằng chứng và điều chưa chắc vào hồ sơ đang dùng.
  - Khi đã thống nhất, tiếp tục trong phạm vi đó, không hỏi lại cho từng bước kỹ thuật. Duyệt bản mới, đổi luật tiền, chỉnh dữ liệu và review tiền vẫn theo các quyết định tương ứng.
- **Nói lại cách hiểu** (playback) bằng lời thường trước khi chọn giải pháp cho việc lớn còn mơ hồ. Điều có ảnh hưởng đáng kể phải có câu trả lời rồi mới làm phần phụ thuộc; phần khác vẫn đọc, đo, so phương án. Ghi điều đã thống nhất vào spec hoặc initiative.
- **Bàn trước, làm sau** ([BAN-TRUOC-01](../docs/decisions/ban-truoc-01.md)): việc mới thì kèm hai bản phác trên màn thật, người dùng chọn rồi mới sửa mã. Mẫu tin nhắn ở skill [`ban-truoc-lam-sau`](../.claude/skills/ban-truoc-lam-sau/SKILL.md).
- **Quy tắc nghiệp vụ, tiền, quyền còn mở:** chủ nghiệp vụ chốt trước, không đặt bằng giả định.

Chi tiết kỹ thuật đảo lại được thì AI tự chọn và ghi giả định. Người dùng đổi ý thì cập nhật cách hiểu, spec, rồi kiểm lại phần bị tác động.

## Làm việc qua các phiên

- **Khi nào có hồ sơ initiative:** tính năng, đổi luồng, thiết kế lại hoặc bài toán nhiều PR, và chưa có hồ sơ phù hợp. Không tạo cho mỗi commit hay mỗi lỗi. Dùng [mẫu](initiatives/_template.md).
- **Nhận việc:** đọc chiến lược, initiative liên quan, [MAP](../MAP.md), spec, quyết định và code theo phạm vi. Luồng mới thì thử giả thuyết bằng mẫu trước khi viết nhiều code.
- **Bàn giao:** đổi bước, có bằng chứng mới hay dừng việc thì cập nhật hồ sơ và thẻ: đã làm gì, còn mở gì, làm tiếp từ đâu, để phiên khác nối được mà không đọc chat cũ. Không để việc nằm chưa commit khi kết thúc phiên.

`npm run check` có bước `lint:product` kiểm hồ sơ initiative (mã, bước, ngày, mục, bằng chứng, hẹn kiểm lại) và mọi dòng hẹn kiểm lại trong tài liệu. Bước này kiểm cấu trúc, không thay việc đối chiếu bằng chứng thật.

Hồ sơ hiện có: [SK-001 · Hiệu quả sử dụng Sổ khách](initiatives/sk-001.md), [BCT-001 · Báo cáo tháng trả lời được hai câu hỏi](initiatives/bct-001.md).
