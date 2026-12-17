# DEBIT-NOTE-07

[← Sổ quyết định](../decisions.md)

## Quyết định

Debit note v4 (bản in/PDF và Excel) của **sổ có cột Cước tàu** ([`COT-CUOC-TAU-01`](cot-cuoc-tau-01.md)) in cột tiền như file Excel
khách đó đang nhận, thay cho Unit price, bảy cột phí trống và một cột mang mã `[OCEAN_FREIGHT]`.

1. Cột tiền theo thứ tự: Other fees, Customs service `报关服务费`, Inland transport `内陆运费`, Ocean freight (paid by customer)
   `海运费(客户自付)`, VAT 8%, Amount. Customs service là DV hải quan và Inland transport là Nội địa của Sổ khách, cùng phép tính
   (`priceParts`).
2. **Cước tàu chỉ để khách đối chiếu:** in số dương, chữ xám, không cộng vào Amount. Các cột còn lại cộng ngang đúng bằng Amount, và
   phép kiểm 1–3 tính trên các cột đó.
3. **Chuyến chưa tách được** (thiếu cước tàu hoặc Nội địa): phần giá đang tính nằm ở cột Unit price, ô chưa có số để trống, không coi
   là 0. Cả tháng đã tách đủ thì không có cột Unit price.
4. **Hộp Debit note nhắc "N chuyến chưa nhập cước tàu"** cạnh tổng tiền khi tháng đã có chuyến ghi cước tàu: Amount của các chuyến
   đó đang gồm cả cước tàu. Vẫn xuất được, như mọi cảnh báo của hộp.
5. Bảy cột phí của mẫu ([`DEBIT-NOTE-04`](debit-note-04.md)) ở sổ này chỉ in khi có số, như Sổ khách ẩn cột chung còn trống.
6. VAT tự chọn "Trên Unit price" (khi sổ không cộng VAT) tính trên giá đã trừ cước tàu.

Từ 18/12/2026 ([`CUOC-TAU-TRA-HO-01`](cuoc-tau-tra-ho-01.md)): phần cước tàu công ty trả thay khách in ở cột riêng Ocean freight (paid on
behalf) `代付海运费`, cộng vào Amount, không chịu VAT; cột "paid by customer" chỉ còn phần khách tự trả. Dòng sổ gốc tách cột như chuyến web.

Không đổi: số nợ, VAT và Total của sổ; debit note của sổ không có cột Cước tàu; mẫu v3.

## Ngày / nguồn

16/12/2026, chat: người dùng gửi ảnh hộp Debit note cạnh ảnh Sổ khách của sổ 149 và giao "phải fix luôn debit" của khách này. Thứ tự
cột lấy từ file Excel người lập sổ đang gửi khách. Điểm 2–6 và tên tiếng Anh, tiếng Trung của ba cột là ĐỀ XUẤT của Claude.

## Hiệu lực và giới hạn

ĐÃ CHỐT mục đích theo lời người dùng; cách làm là ĐỀ XUẤT. Thay câu "DV hải quan và Nội địa là cách tách nội bộ, không in" của
COT-CUOC-TAU-01: file Excel gửi khách vốn đã có hai cột này.

So với file Excel, debit note web có thêm tên tàu, ETD, ETA từ [`DEBIT-NOTE-08`](debit-note-08.md). CÒN MỞ: chưa có nguồn cho số tờ khai và số bill.
