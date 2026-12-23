# BANG-GIA-07

[← Sổ quyết định](../decisions.md)

## Quyết định

Khung **Bảng giá** để các đợt giá **cạnh nhau cho dễ so**, đợt mới nhất đứng đầu, sát tên nơi đi; đợt cũ hơn ở bên phải, chữ xám. Thay phần bố cục của [`BANG-GIA-05`](bang-gia-05.md); ma trận nơi đi × đợt giá, bước xem lại trước khi lưu và dải "nơi đi ngoài bảng" giữ nguyên.

1. **Đợt đang dùng** tô xanh, có nhãn "đang dùng"; nơi đi chưa có giá ở đợt này ghi "chưa có".
2. **Một danh sách shipper**, mỗi tên chọn Khách hoặc TT, thay hai danh sách.
3. **Một nút ở đầu khung: "Giá mới từ ngày…"**. Bấm là có ngay cột mới sát tên nơi đi, đã chép giá đang dùng, con trỏ ở ô ngày.
4. **Nút lưu chỉ hiện khi có thay đổi**, ở chân khung, cùng chỗ với lỗi và câu báo, để hàng đang gõ không bị đẩy.
5. **Cột Nơi đến chỉ hiện ở sổ có dùng**; sổ khác bấm "+ Cột nơi đến" khi cần ([`BANG-GIA-04`](bang-gia-04.md) giữ nguyên).
6. **Bỏ** ô "Tìm nơi đi" và nút "Dán từ Sheet" trên đầu khung. Dán vùng Sheet vào ô bất kỳ vẫn chạy; sổ chưa có bảng giá vẫn có ô dán lớn.

Không đổi luật tiền, API hay DB: `GET/POST /api/v7/price-table` giữ nguyên, giá trống vẫn khác 0.

## Ngày / nguồn

24/12/2026, chat. Người dùng gửi ảnh khung đang chạy: "i think this is not user friendly and bad UX UI for user". Xem ba hình Bây giờ, A (mỗi đợt một thẻ), B (các đợt cạnh nhau) rồi chọn: "I need periods side by side for easier to compare".

Đo trước khi phác (Lịch sử trên web, chỉ đọc, chỉ đếm, 29/10–24/12/2026): 14 lần lưu bảng giá, 5 sổ, một người; lần nào cũng là cả một đợt mới, không lần nào chỉ sửa một giá. Mỗi sổ 1–3 đợt, 4–14 nơi đi, một sổ dùng Nơi đến.

## Hiệu lực và giới hạn

Hướng bố cục người dùng ĐÃ CHỐT. Mục 1–6 có trong bản phác B hoặc đã báo trước khi người dùng chọn, trừ nút "+ Cột nơi đến" do Claude tự thêm để không mất đường nhập giá riêng theo nơi đến. Cách làm chi tiết là của Claude, ghi ở [spec](../../specs/v7-bang-gia-ma-tran.md). Lên web khi người dùng xem bản đã code xong ở máy và đồng ý ([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)).

Phương án A có ô "Giá TT = giá khách + N". Không làm: người dùng chọn B, và đã bỏ "Cộng đều +N" ngày 13/11/2026 (`BANG-GIA-05`).

- [ ] Kiểm lại 2027-01-14: đếm trong Lịch sử số lần lưu bảng giá (`price_table_edit`), số sổ và số người từ ngày lên web, và nút "+ Cột nơi đến" có thêm sổ nào dùng không; không ai dùng thì đề xuất bỏ.
