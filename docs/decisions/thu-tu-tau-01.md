# THU-TU-TAU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Bảng chuyến ở Sổ khách và debit note xếp container theo tàu, theo lô, như file booking. Áp cho mọi người, mọi sổ có trong file booking.

1. **Thứ tự là số dòng của file booking.** Đối tác xếp các dòng cùng tàu liền nhau, nên máy lấy đúng thứ tự dòng, không gom lại theo tên tàu.
   Ngày trong một tháng vì vậy có thể nhảy: 02, 05, 07, 03.
2. **Không có vạch ngăn, không thêm chữ, không có nút chọn kiểu xếp.** STT vẫn đếm 1, 2, 3… theo thứ tự đang hiện.
3. **Debit note cùng thứ tự với Sổ khách**, cả bản in và Excel.
4. **Vẫn theo ngày** ([XEP-NGAY-01](xep-ngay-01.md)): sổ xe, tháng trước 12/2025, và tháng mà booking có chưa tới nửa số chuyến. Trong tháng xếp
   theo tàu, chuyến booking không có và phí lẻ đứng sau, theo ngày.
5. **Ghép để xếp chỗ:** cùng số container, ngày lệch không quá 3 ngày, lấy dòng gần ngày nhất; tính cả dòng sổ gốc. Ghép nhầm thì dòng chỉ
   đứng sai chỗ, không đụng tiền.
6. **Đang gõ thì dòng không đổi chỗ:** lượt đọc ngay sau khi ghi, hay lúc không đọc được file booking, thì trang giữ thứ tự đang có.

Không đổi: số tiền, tháng, dữ liệu, Báo cáo tháng (vẫn xếp theo ngày, [BAO-CAO-THANG-04](bao-cao-thang-04.md)).

## Ngày / nguồn

24/12/2026, chat. Người dùng gửi lời nhắn của người dùng sổ: "cái thứ tự cont e sắp xếp như bảng chốt dc ko e, ko sắp theo ngày, do nó theo lô theo tàu".
Claude đưa hai bản phác (A theo tàu cho mọi người, có vạch đậm giữa hai tàu; B mỗi người tự chọn), người dùng trả lời: "ko cần vạch đậm, ship for
everyone". Điểm 4, 5, 6 là ĐỀ XUẤT của Claude.

## Bằng chứng

Đo chỉ đọc ngày 24/12/2026, chỉ đếm, trên 260 sổ:

- Tháng 11 và 12: 77 tháng của các sổ xếp theo tàu, 646 chuyến, chuyến nào cũng có dòng booking. 337 nhóm tàu nằm trong đúng 337 cụm; xếp theo ngày thì
  thành 410 cụm.
- Quay lại thứ tự trước 23/12 không đủ: chuyến tháng 12 khi đó đứng theo lúc vào sổ, tàu vẫn bị xé gần như khi xếp theo ngày.
- Mở 6 sổ thật, 69 tháng, 2.786 dòng bằng bản mới, chặn mọi lệnh ghi: cùng dòng, cùng số tiền, cùng tổng với web đang chạy; sổ xe đứng yên.

## Hiệu lực và giới hạn

ĐÃ CHỐT mục 1, 2. Thay mục 1 của XEP-NGAY-01 ở các sổ và tháng có trong file booking. STT trên debit đã gửi khách có thể khác STT trên web; tra chuyến bằng
số container. Lên web khi người dùng đã xem ở máy và đồng ý ([GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)).

CÒN MỞ: "bảng chốt" được hiểu là cùng thứ tự với file booking; chưa so với một bảng chốt thật.

- [ ] Kiểm lại 2027-01-08: hỏi người nhập, sau lượt chốt tháng 12, thứ tự có khớp bảng chốt không; lệch thì xin một bảng để so.
