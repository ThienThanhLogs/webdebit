# VIEC-KHONG-ROI-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Mở nhiều phiên cùng lúc vẫn được, nhưng việc rơi giữa chừng phải tự hiện lại. Cách làm từng phần ở [Product Operating Model](../../product/README.md).

1. **Năm bước** thay chín trạng thái cũ: Vấn đề → Chọn → Làm → Lên web → Có dùng.
2. **Ba làn:** lỗi tiền luôn đi trước, rồi sửa nhỏ, rồi việc mới.
3. **Máy soi mỗi lần mở phiên**, báo tối đa ba dòng: chờ người dùng, rơi giữa chừng, tới hẹn kiểm lại. Việc rơi phải được làm tiếp, đóng hẳn, hoặc ghi là cố ý để đó tới một ngày.
4. **Việc mới nào cũng hẹn ngày kiểm lại** có ai dùng không; tới ngày thì giữ, sửa hay bỏ.
5. **Chỉ nhắc, không chặn.** Quá ba việc chờ người dùng thì máy khuyên trả lời bớt; vẫn mở được việc mới. Không đóng băng tính năng.

## Sửa phạm vi quyết định khác

Thay vòng đời chín trạng thái của [`PRODUCT-OPERATING-01`](product-operating-01.md); phần còn lại của quyết định đó giữ nguyên. Thêm bước hẹn kiểm lại cho việc mới theo [`BAN-TRUOC-01`](ban-truoc-01.md). Không đổi [`SUA-LOI-01`](sua-loi-01.md), [`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md), luật tiền, quyền hay check bắt buộc trên GitHub.

## Ngày / nguồn

24/12/2026, người dùng, chat: "i dont wanna freeze, what i want is a better workflow, operating model or framework." Claude đưa hai bản: một phiên điều phối, hoặc danh sách việc tự động. Người dùng chọn "Automatic work list". Các con số (một ngày, ba ngày, ba việc, 30 ngày) là Claude đặt.

Bằng chứng, đếm ngày 24/12/2026:

- Bản sửa một lỗi tiền ở Sổ khách nằm chưa commit từ 19/12 trong worktree của một phiên hết lượt: không PR, không thẻ. Nhật ký của 38 phiên có tên thư mục đó, kể cả hai phiên điều phối; có phiên còn thấy đúng ba file chưa commit. Không câu trả lời nào của Claude nhắc tới nó. Thiếu không phải là người nhìn, mà là chỗ bắt phải trả lời.
- Chạy thử trên hiện trạng hôm đó, máy đưa đúng thư mục ấy lên đầu, cùng 9 việc rơi khác (1 thư mục, 3 nhánh, 5 PR).
- Bốn lời hẹn "đếm xem có ai dùng" nằm rải ở bốn file, không gì nhắc khi tới ngày.

## Hiệu lực và giới hạn

ĐÃ CHỐT 24/12/2026, áp dụng cho phiên mở từ khi PR này merge.

- Máy không thấy ý tưởng chỉ nói trong chat, và không thấy việc chỉ nằm trên máy khác.
- Câu nhắc vào phiên Claude; Claude phải nói lại cho người dùng. Bỏ qua câu nhắc thì không gì chặn.
- Mỗi lần mở phiên chờ thêm khoảng ba giây (đo với 67 worktree); dọn worktree đã merge thì nhanh hơn.
- [ ] Kiểm lại 2027-01-07: đếm số việc rơi còn lại so với 10 việc ngày 24/12, số phiên có nói lại cho người dùng, số tính năng mới có ngày hẹn. Người dùng thấy phiền hoặc số không giảm thì sửa hay bỏ.
