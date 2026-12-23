# CUOC-TAU-TRA-HO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ 149 ghi các tháng cũ theo kiểu gộp: một container hai dòng, không có cột Cước tàu, Nội địa. Người dùng nhờ đưa các tháng đó về đúng như file Excel. Đối chiếu ra rằng trước tháng 8/2026 công ty trả cước tàu thay khách rồi thu lại đúng số đó, và Excel không tính VAT trên phần này. Web chưa có chỗ ghi khoản như vậy: mọi phụ phí trừ Bảo hiểm đều chịu VAT. Claude đề xuất một loại khoản mới, người dùng trả lời trong chat ngày 18/12/2026: "Đồng ý, thêm khoản".

1. **Loại phụ phí "Cước tàu trả hộ".** Cước công ty trả hãng tàu thay khách rồi thu lại. Cộng vào nợ, **không chịu VAT** khi sổ tính VAT trên cả chuyến. Thêm vào ngoại lệ ở [VAT-SO-01](vat-so-01.md) điểm 4: từ nay hai loại không chịu VAT là Bảo hiểm và Cước tàu trả hộ. Từ 23/12/2026 đây là mặc định, người dùng tích được ([VAT-SO-03](vat-so-03.md) điểm 3).
2. **Tên cố định**, như Bảo hiểm ([SOAT-TIEN-02](soat-tien-02.md)): máy nhận ra loại này bằng tên, nên không đổi tên nó và không đặt tên loại khác thành tên đó.
3. **Cách ghi một container:** Cước tàu vẫn ghi toàn bộ cước (khoản trừ, [COT-CUOC-TAU-01](cot-cuoc-tau-01.md)); Cước tàu trả hộ ghi phần công ty đã trả. Thành tiền = (giá trọn gói − cước tàu + phí) × 1,08 + cước tàu trả hộ. Khách tự trả hết thì không có khoản trả hộ; công ty trả một phần thì chỉ ghi phần đó.
4. **Dòng sổ gốc gõ được ô Nội địa**, nên DV hải quan máy cũng tính ra như chuyến nhập trên web. Số này chỉ để tách giá, không đổi nợ, có Lịch sử; tháng khóa thì máy không ghi được.
5. **Cột Cước tàu trả hộ là cột riêng của sổ.** Tháng không có container nào được trả hộ thì cột ẩn, cả ở tháng hiện tại.

<!-- du-lieu-gia: 65.000.000, 43.400.000, 3.029.630, 24.629.630, 1.970.370, 70.000.000 -->
Ví dụ, số bịa: trọn gói 65.000.000, cước tàu 43.400.000 công ty trả hết, phí phát sinh 3.029.630. Phần chịu VAT là 24.629.630, VAT 1.970.370, cộng 43.400.000 trả hộ, ra Thành tiền 70.000.000.

## Đi kèm

- Debit note v4: cột mới "Ocean freight (paid on behalf)" cộng vào Amount; cột "Ocean freight (paid by customer)" chỉ còn phần khách trả ([DEBIT-NOTE-07](debit-note-07.md)).
- Hàng chờ phụ phí theo bảng kho: khoản trả hộ nằm ngoài phép so như Cước tàu, tách phí thì ghi lại nguyên.
- Bot hỏi đáp: câu về VAT của sổ nói đủ hai loại được trừ.

## Ngày / nguồn

18/12/2026, chat. Người dùng chốt điểm 1 và việc sửa các tháng 12/2025 đến 10/2026 của sổ 149; công thức lấy từ file Excel của người lập sổ. Điểm 2–5 là cách làm của Claude theo mục đích đó.

## Hiệu lực và giới hạn

ĐÃ CHỐT, ĐÃ TRIỂN KHAI trên `hao` và đã ghi 11 tháng cũ của sổ 149 ngày 18/12/2026 ([nhật ký](../deploys/2026-12-18-tach-thang-cu-so-149.md)). Migration `2026-12-18-v7-cuoc-tau-tra-ho.sql`: loại mới chưa có khoản nào nên không sổ nào đổi số khi nâng cấp. Migration tự dừng (`FEE_TYPE_NAME_TAKEN`) nếu danh mục đã có loại trùng tên đang được dùng.

- Không đổi công thức nợ, phân bổ phiếu thu hay VAT của khoản nào đang có.
- Hoàn tác dừng khi đã có khoản Cước tàu trả hộ hoặc số Nội địa của dòng sổ gốc.
