# KHUNG-PHU-PHI-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Khung Chi tiết phụ phí của Sổ khách là hộp nhỏ ngay cạnh ô Khác vừa bấm, thay khung cao hết màn ở mép phải.

1. **Không che dòng đang sửa.** Hộp mở ở dưới ô, thiếu chỗ thì ở trên; đơn giá, các cột phí và Thành tiền của chuyến luôn thấy.
2. **Một bảng cho cả hai việc:** khoản đang có và dòng thêm khoản dùng chung cột Loại, Số tiền, Ghi chú. Mọi số tiền thẳng một mép. Không có dòng Thành tiền hay tổng phụ phí: dòng chuyến ngay cạnh luôn thấy và đã có số đó (người dùng 23/12/2026: "remove this thành tiền in this one, because not necessary").
3. **Mở là gõ được:** con trỏ ở ô Số tiền của dòng thêm, Enter là lưu, con trỏ ở lại cho khoản kế tiếp.
4. **Khoản đang có trông như chữ,** rê chuột hay Tab tới mới hiện viền ô. Bỏ nhãn "cột riêng", dòng ngày và đơn giá ở đầu khung: dòng chuyến ngay cạnh đã ghi.
5. **Bấm ra ngoài là đóng.** Còn số chưa lưu thì hộp ở lại và ghi "Chưa lưu số vừa gõ. Enter để lưu, Esc để bỏ."; ghi chú đang gõ thì được lưu. Lúc đó cú bấm không tới trang, nên menu Thêm cột phí hay nút khác không mở và không giành phím Enter.
6. **Thêm một khoản cho nhiều chuyến** dùng cùng hộp, mở cạnh nút trên thanh việc làm, ở lại để tích thêm chuyến.
7. **Loại chưa có trong danh mục thì thêm ngay ở cột Loại:** mục cuối danh sách "+ Thêm loại mới…" đổi ô đó thành ô gõ tên. Enter thêm loại vào danh mục dùng chung mọi sổ rồi ghi khoản. Tên chỉ khác dấu, chữ hoa hay khoảng trắng với loại đã có thì chọn loại đó, không thêm loại trùng. **Ai mở được Sổ khách cũng thêm được loại**; trang Quản trị › Loại phụ phí (đổi tên, chi hộ, ngừng dùng) vẫn chỉ quản lý mở ([COT-PHU-PHI-02](cot-phu-phi-02.md) (5)). Người dùng 23/12/2026 hỏi "what if user need to add a different name?", rồi bác cách ghi tên vào ô ghi chú vì dễ nhầm; cùng ngày người dùng chốt quyền thêm: "Everyone can add". Người dùng đã xem cách làm này ở máy.

Thêm loại dùng lệnh thêm loại đã có. Ngoài ra không đổi lệnh gửi lên, phép tính, câu hỏi lại khi Thành tiền đổi, API, DB hay quyền.

## Ngày / nguồn

23/12/2026, chat. Người dùng gửi ảnh khung cũ: "i dont like this UI for this". Cách làm là của Claude, dựa trên số đếm chỉ đọc ở `hao` cùng ngày: 2 250 dòng có phụ phí thì 78% chỉ có một khoản, năm dòng có trên ba khoản; 78% khoản ở nhóm Khác có ghi chú, thường dài 21 chữ, trong khi ô ghi chú cũ hiện được chừng 7 chữ.

## Hiệu lực và giới hạn

ĐÃ CHỐT 23/12/2026: người dùng xem bản đã code ở máy ([GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)), góp ý rồi đáp "Yes, put it live". Triển khai tự động khi merge qua `Deploy hao`. Thay phần khung bên phải của mockup `phu-phi-nhieu-loai` trong [PHU-PHI-01](phu-phi-01.md). Điện thoại không đổi: bảng chuyến ở đó chỉ để xem nên không mở khung này.
