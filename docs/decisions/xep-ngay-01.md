# XEP-NGAY-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Bảng chuyến ở Sổ khách theo thứ tự của web, không theo thứ tự dòng của Sheet. Áp cho mọi sổ, mọi tháng.

1. Dòng sổ gốc và chuyến web chung một danh sách, xếp theo ngày đang hiện ở cột Ngày, từ đầu tháng tới cuối tháng. Cùng ngày thì dòng sổ gốc trước, rồi thứ tự vào sổ.
2. STT đếm lại 1, 2, 3… theo thứ tự đó, như Debit note. Phí lẻ không phải chuyến nên ghi "–". Dòng mà ô ngày là chữ, không đọc ra ngày, đứng cuối.
3. Bỏ câu "STT nhảy số theo sổ gốc, không thiếu dòng".

Sửa ngày một chuyến thì dòng về đúng chỗ của nó và các dòng sau đổi số. Dòng chờ duyệt từ Sheet và dòng booking chưa vào sổ vẫn ở dưới các chuyến.

## Sửa đổi 24/12/2026

Sổ và tháng có trong file booking xếp theo tàu, theo dòng của file booking ([THU-TU-TAU-01](thu-tu-tau-01.md)). Mục 1 còn áp cho sổ xe, tháng booking không có, và các chuyến
booking không có trong một tháng. Mục 2 (STT đếm lại từ 1), 3 giữ nguyên.

## Ngày / nguồn

23/12/2026, người dùng, chat: về câu giải thích STT "we dont need this"; rồi "first, we need to to sort by our web; second, should arrange them by date pls", kèm ảnh cột Ngày đang nhảy 21/05, 12/05, 23/05.

## Hiệu lực và giới hạn

ĐÃ CHỐT. Thay ý "không đánh số lại, không xếp lại dòng" ở [SO-GON-08](so-gon-08.md) (26). Chỉ đổi cách hiện: số STT gốc của Sheet vẫn lưu, không đổi tiền, tháng hay dữ liệu. STT trên bill cũ đã gửi khách có thể khác STT trên web; tra chuyến bằng số container. Lên web khi người dùng đã xem ở máy và đồng ý ([GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)).
