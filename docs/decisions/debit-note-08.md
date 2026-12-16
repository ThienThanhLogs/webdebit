# DEBIT-NOTE-08

[← Sổ quyết định](../decisions.md)

## Quyết định

Debit note v4 (bản in/PDF và Excel) của **sổ 149** có thêm **tên tàu, ETD, ETA**, lấy từ file booking.

1. **Cột của bảng:** No., Container no., Vessel `船名航次`, Loading date, ETD `开船日`, ETA `到港日`, Loading place, POD, rồi các cột tiền của
   [`DEBIT-NOTE-07`](debit-note-07.md). Vessel thay cột Line và Shipper: file Excel khách đang nhận không có hai cột đó, và bỏ đi mới đủ chỗ
   cho một dòng mỗi container. Bản in ghi ETD, ETA dạng `04 Nov`; Excel ghi ngày đầy đủ.
2. **Nguồn:** cột TÊN TÀU, ETD, ETA của tab tháng trong file booking. Đối tác xếp các container cùng tàu liền nhau và chỉ ghi ở dòng đầu
   nhóm, nên máy đọc theo nhóm:
   - dòng dưới theo tên tàu và ETD của nhóm chừng nào còn cùng hãng tàu và chưa có tên tàu khác hay ETD khác;
   - ETA chỉ theo dòng **cùng cảng đến** trong nhóm, vì một tàu tới mỗi cảng một ngày;
   - ghi chú gõ ở cột TÊN TÀU ("DELAY 17-19/11", "MỚI ADD", "CÓ HOÁ ĐƠN ĐẦU VÀO") không phải tên tàu;
   - dòng theo nhóm mà ngày đóng hàng sau ETD, hay trước ETD quá 21 ngày, thì để trống: có thể là nhóm mới chưa ai điền tàu.
3. **Ghép vào chuyến:** như Consignee ([`CONSIGNEE-01`](consignee-01.md) điểm 2): chỉ khi ghép chắc đúng một dòng booking của sổ. Không ghi DB,
   không sửa trên web; sai thì sửa ở file booking, web theo ở lượt đồng bộ kế tiếp.
4. **Thiếu thì để trống và nói ra:** hộp Debit note nhắc "N chuyến chưa đủ tên tàu, ETD, ETA", hoặc "chưa đọc được tên tàu từ file booking" khi
   thiếu bản chụp. Vẫn xuất được. Tháng không chuyến nào có số liệu tàu thì bảng như trước (Line, Shipper).
5. **Sổ nào có cột:** danh sách mã sổ `VESSEL_BOOKS` trong `cong-no-web-handoff/web/v7_consignee.py`.

Không đổi: số tiền, VAT, Total, Sổ khách, sổ khác, DB, mẫu v3.

## Ngày / nguồn

16/12/2026, chat: Claude hỏi có làm tiếp tên tàu, ETD, ETA từ file booking vào debit của sổ này không, người dùng trả lời "Làm tiếp đi". Cách đọc
theo nhóm, thứ tự cột, tên cột và điểm 4 là ĐỀ XUẤT của Claude.

## Bằng chứng

Đọc file booking thật ngày 16/12/2026, so 88 container của sổ với file Excel người lập sổ gửi khách:

- Tên tàu: 86 khớp, 1 khác (file booking ghi tàu khác), 1 trống (file booking chưa ghi). Chỉ đọc ô của chính dòng thì trống 51.
- ETD và ETA: 77 khớp ở mỗi cột, 11 khác ở mỗi cột. Đã xem từng dòng khác: file booking ghi ngày muộn hơn (một phần kèm ghi chú DELAY), Excel ghi
  ETA của cảng khác cùng tàu, hoặc Excel gõ nhầm ngày; 1 container hai file ghi ETA khác nhau, không rõ bên nào đúng.
- Cả 13 tab (5.918 container): không dòng nào có ETD trước ngày đóng hàng hay ETA trước ETD.

## Hiệu lực và giới hạn

ĐÃ CHỐT mục đích; cách làm là ĐỀ XUẤT. Lên `hao` qua `Deploy hao` khi PR merge; bản chụp booking có số liệu tàu từ lượt đồng bộ kế tiếp sau đó.

CÒN MỞ: số tờ khai và số bill của file Excel chưa có nguồn trong file booking.
