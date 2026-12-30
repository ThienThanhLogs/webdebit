# DASH-11

[← Sổ quyết định](../decisions.md)

## Quyết định (ĐỀ XUẤT)

Dựng lại cả màn Tổng quan theo câu hỏi người quản lý mang tới, không theo bố cục cũ. Trang chỉ còn bốn phần, đọc từ trên xuống:

1. **Còn phải thu là bao nhiêu, vì sao đổi trong tháng.** Một số lớn, rồi phép tính: nợ cuối tháng trước + phát sinh − đã thu = còn phải thu. Chuyến chưa giá đứng cạnh Phát sinh vì nó làm chính số đó thấp hơn thật.
2. **Tiền đang ở hạn nào.** Ba hạn: quá hạn, đến hạn cuối tháng này, chưa đến hạn; dòng phụ "trên 6 tháng" nằm trong quá hạn. Thay năm nhóm.
3. **Tháng nào chưa thu xong.** Cột 12 tháng: cao là phát sinh, phần còn nợ tô màu theo hạn. Bấm một cột thì bảng khách thành phép trừ của tháng đó: phát sinh, đã trả, còn nợ.
4. **Ai giữ phần lớn số đó.** Bảng chỉ mở sẵn ít khách nhất giữ 80% số đang xem; khách khác và khách không có số đó gập thành hai dòng có tổng, nên bảng luôn cộng ra đúng số ở trên. Bấm Quá hạn, Đến hạn hay Còn nợ thì đổi số đang xếp.

**Lọc cả trang còn hai chiều:** mặt hàng, và **còn đi hàng hay ngừng đi hàng**. Ngừng đi hàng là hơn 90 ngày không có chuyến, mốc máy chủ đang dùng; đây là dấu hiệu duy nhất tô đỏ trong hàng.

## Căn cứ

Đo chỉ đọc trên `hao` ngày 25/12/2026, 24 tháng (cách đo ở [spec](../../specs/v7-tong-quan-v5.md#bài-toán-và-bằng-chứng)):

- Khách có nợ quá hạn mà **còn đi hàng** thì hai tháng sau trả khoảng 3/4 số quá hạn; khách hơn 90 ngày không có chuyến trả chưa tới 1/10.
- Khách còn đi hàng mà hơn 60 ngày chưa trả vẫn trả gần đủ sau đó, nên "đang trả hay không" không tách được khách khó đòi.
- Nhãn Rủi ro cao trúng hơn nửa số khách đang nợ, nên không giúp chọn ai trước.
- Vài khách giữ phần lớn nợ quá hạn; danh sách 10 dòng cố định lúc thừa lúc thiếu.

## Sửa phạm vi quyết định khác

Có hiệu lực khi người dùng đồng ý:

- [`DASH-03`](dash-03.md): hạn trả và cách tính quá hạn giữ nguyên; năm nhóm hạn trả chỉ còn ở máy chủ và bot.
- [`DASH-05`](dash-05.md) điểm 1, [`DASH-07`](dash-07.md), [`DASH-10`](dash-10.md): bố cục và chip mức rủi ro bị thay. Khối mặt hàng giữ ý (luôn hiện, bấm để lọc).
- [`DASH-06`](dash-06.md): thay bốn tình trạng và mốc 30 ngày bằng còn/ngừng đi hàng với mốc 90 ngày; hình 12 tháng nay là phát sinh và phần còn nợ.
- [`DASH-08`](dash-08.md): lọc chéo giữ, còn hai chiều. [`DASH-09`](dash-09.md): quay lại đúng dòng, ghim tên cột giữ; tỷ lệ thu bỏ.
- [`KHACH-THANG-01`](khach-thang-01.md), [`KHACH-THANG-02`](khach-thang-02.md): bỏ bộ chọn tháng của cả trang. Sổ tháng nợ đầu + phát sinh − đã thu = nợ cuối của mọi khách không còn ở màn này; từng khách vẫn có ở thanh tháng của Sổ khách.
- [`KHACH-MOI-01`](khach-moi-01.md): giữ nhãn Mới trên dòng khách, bỏ ô lọc.

## Ngày / nguồn

25/12/2026, chat. Người dùng: "quan trọng là mình muốn thiết kế lại mọi thứ trong tổng quan luôn, về layout, thông tin các thứ cho nó hiệu quả hơn", rồi "i need u to act as a data analyst who can understand webdebit data, hypothesis users need and build a professional dashboard". Các lựa chọn ở trên là của Claude theo số đo.

## Hiệu lực và giới hạn

ĐỀ XUẤT, chờ người dùng xem bản đã code ở máy ([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)). Chỉ đổi trang; không đổi API, SQL, quyền, cách tính tiền. Bot vẫn trả lời theo năm nhóm hạn trả và ba mức rủi ro của máy chủ.

Chưa làm: tỷ lệ trả đúng hạn theo tháng (cần một hàm đọc mới ở máy chủ).
