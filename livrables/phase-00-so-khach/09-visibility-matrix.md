# 09 · Visibility Matrix: Sổ khách

Phase 00B, ngày 19/12/2026, code tại `main` `36698b90`. Cột "Hôm nay" là **DỮ KIỆN** (đọc code, đo trên màn). Cấp đề xuất và lý do là **ĐỀ XUẤT**. Thay cho [mục 7 của 05](05-information-architecture.md#7-năm-mức-hiện-diện-của-119-thành-phần), bản đó xếp cấp theo chức năng và chưa xét component. Đánh giá từng thành phần ở [07](07-interface-rationalization.md).

## 1. Năm cấp và điều kiện vào cấp

| Cấp | Tên | Nghĩa | Muốn vào cấp này phải |
|---|---|---|---|
| **L0** | Always visible | Mở sổ là thấy, sổ nào cũng thấy | Trả lời câu hỏi người ta vào màn này để hỏi, **hoặc** là cửa duy nhất tới một nhóm việc |
| **L1** | Contextual | Tự hiện khi ca đó xảy ra, hết ca thì biến mất | Bỏ sót thì sai tiền hoặc chuyến bị kẹt, nhưng chỉ vài sổ gặp |
| **L2** | On demand | Người dùng bấm hoặc chạm vào mới thấy | Cần khi đang làm đúng việc đó, không cần khi đọc số |
| **L3** | Advanced settings | Nằm trong cài đặt của sổ hoặc của bộ cột | Đặt một lần rồi áp cho nhiều tháng, nhiều sổ |
| **L4** | Administrative settings | Ở trang Quản trị, chỉ quản lý | Đổi là đổi cho cả web |

## 2. Dịch chuyển

| Cấp | Hôm nay | Đề xuất |
|---|---:|---:|
| L0 | 30 | **20** |
| L1 | 58 | **56** |
| L2 | 28 | **32** |
| L3 | 2 | **9** |
| L4 | 1 | **1** |
| Bỏ | – | 1 |
| Cộng | 119 | 119 |

17 thành phần đổi cấp. Phần lớn đi từ "luôn thấy" xuống, không thành phần nào đi lên.

| # | Thành phần | Hôm nay | Đề xuất | Lý do |
|---|---|:-:|:-:|---|
| D6 | Khối "Khách trả trong tháng" | L0 | **L1** | Chưa có phiếu thì nút ghi là đủ |
| E2 | Danh sách phiếu | L0 | **L1** | Có phiếu mới có gì để đọc |
| F8 | Cột phụ phí có tên | L0 | **L1** | Có tiền hoặc đủ chỗ mới đáng một cột |
| D12 | "+ Điều chỉnh cả tháng" | L0 | **L2** | Hiếm, lại đổi nợ ngay: không nên đứng sẵn cạnh số tổng |
| D14 | Con mắt cột phí trống | L0 | **L2** | Chỉ khi muốn thấy cả cột trống |
| H9 | Nút Làm mới từ Sheet | L0 | **L2** | Chỉ cần khi không muốn chờ lượt 15 phút |
| H1 | Menu ở tên cột phí | L0 | **L3** | Đổi một lần cho mọi sổ |
| H2 | Nút Thêm cột phí | L0 | **L3** | Đặt một lần cho sổ |
| H5 | Nút VAT 8% | L0 | **L3** | Đặt một lần cho sổ |
| H7 | Nút Bảng giá và bảng giá | L0 | **L3** | Đặt một lần cho sổ |
| D9 | "STT nhảy số theo sổ gốc" | L1 | **L2** | Ai thắc mắc về STT sẽ nhìn vào STT |
| F13 | Chữ "không tính" ở ô Khác | L1 | **L2** | Đã trả lời xong thì không còn là việc |
| G2 | Hàng "Không cần làm gì" | L1 | **L2** | Tự nhãn đã nói là không có việc |
| H3 | Menu của cột riêng | L1 | **L3** | Đặt một lần cho sổ |
| D3 | Nút "Tháng này" | L1 | **Bỏ** | Một nút cho việc mà ô bên cạnh đã làm |
| H10 | Cấu hình debit note | L2 | **L3** | Đặt một lần cho khách; nhầm tài khoản là tiền đi sai chỗ nên tóm tắt phải thấy |
| J3 | Chọn công ty, tài khoản, bên nhận | L2 | **L3** | Đặt một lần cho khách |

Các thành phần khác giữ cấp. Gộp thì không đổi cấp: ví dụ tám dải việc vẫn là L1, chỉ là nằm chung một vùng.

## 3. Ma trận đầy đủ

Cột "Hiện ở": component mang thành phần này sau khi gộp. Dấu – là tự nó.

### L0 · Always visible: 20

| # | Thành phần | Hôm nay | Hiện ở | Vì sao ở cấp này |
|---|---|:-:|:-:|---|
| A1 | Menu trái, 8 trang | L0 | – | Lối ra duy nhất của màn; lần tra nào cũng bắt đầu hoặc kết thúc ở đây |
| A2 | Nút Tìm kiếm ở menu trái | L0 | – | Cùng một chỗ ở mọi trang, tay đã quen |
| A5 | ▾ cạnh tên khách | L0 | B1 | Không chiếm thêm chỗ |
| B1 | Tên khách | L0 | – | Sai khách là sai mọi số bên dưới |
| B2 | Mặt hàng · cảng/bộ dưới tên | L0 | B1 | Là nửa sau của tên sổ |
| B3 | Còn nợ hiện tại | L0 | – | Lý do chính người ta mở màn này |
| B4 | Nút ⋯ của sổ | L0 | – | Một cửa cho cài đặt và Lịch sử của sổ |
| D1 | Dải tháng | L0 | – | Mọi số bên dưới đọc theo nó |
| D4 | Phép cộng tháng | L0 | – | Câu trả lời của một kỳ |
| D7 | Tên bảng và số chuyến | L0 | F1 | Đứng cùng hàng với nút, bỏ cũng không lợi chiều cao |
| D11 | Dòng Cộng | L0 | – | Kế toán dò theo cột |
| E1 | Nút "+ Ghi phiếu thu" | L0 | – | Việc ghi tiền duy nhất không bắt đầu từ một ô |
| F1 | Bảng chuyến | L0 | – | Nội dung chính của màn |
| F3 | Ô đơn giá | L0 | – | Việc làm nhiều nhất màn |
| F9 | Ô Khác, mở Chi tiết phụ phí | L0 | – | Cửa nhập phí duy nhất luôn có |
| F10 | ⋯ của chuyến | L0 | – | Bản "rê chuột mới hiện" đã thử và bị người dùng loại 3/12 |
| F11 | Ô tích đầu dòng | L0 | – | Giữ như hiện nay tới khi thử xong |
| F19 | Đối soát, Chi tiết | L0 | – | Đổi mục đích đọc cả bảng |
| F23 | Cột Thành tiền đứng yên khi kéo ngang | L0 | – | Là cách bảng cư xử, không chiếm chỗ |
| L1 | Bảng ba cột, khung chi tiết | L0 | – | Là bảng chuyến ở màn nhỏ |

### L1 · Contextual: 56

| # | Thành phần | Hôm nay | Hiện ở | Vì sao ở cấp này |
|---|---|:-:|:-:|---|
| A4 | Nút mở menu ở cửa sổ hẹp | L1 | – | Chỉ có nghĩa khi menu đang thu |
| A6 | Băng "Dữ liệu thử" | L1 | – | Chỉ ở bản thử, và ở đó phải luôn thấy |
| A7 | Đang đọc sổ, lỗi đọc sổ | L1 | – | Chỉ khi chưa có số để xem |
| A8 | Chặn rời trang khi chưa ghi xong | L1 | – | Chỉ khi còn lệnh chưa ghi |
| B6 | Con trỏ người đang cùng xem | L1 | – | Chỉ khi có người thứ hai trong sổ |
| C1 | Dải "chuyến mới chờ duyệt" | L1 | C13 | Chỉ khi có chuyến chờ |
| C2 | Dải "phụ phí phát sinh cần xem" | L1 | C13 | Chỉ khi bảng chi phí hỏi |
| C3 | Dải "phụ phí không gắn chuyến" | L1 | C13 | Chỉ khi có khoản lạc |
| C4 | Dải "tách phụ phí theo bảng" | L1 | C13 | Chỉ khi tách được |
| C5 | Điền giá theo bảng, có xem lại | L1 | – | Chỉ khi máy có sẵn giá để điền |
| C6 | Dải "bảng giá đã đổi" | L1 | C5 | Chỉ khi bảng giá vừa đổi |
| C7 | Dải "Sheet không còn dòng" | L1 | C13 | Chỉ khi máy sắp xóa chuyến |
| C8 | Dải "chuyến bộ chờ chọn sổ" | L1 | C13 | Chỉ khi máy không biết chọn sổ |
| C9 | Băng đang ghi, chưa rõ đã ghi | L1 | – | Chỉ khi lệnh chưa xong |
| C10 | "Không đọc được chuyến mới" | L1 | C13 | Chỉ khi nguồn hỏng |
| C11 | Chặn ghi khi chưa có số dư đầu | L1 | – | Chỉ khi sổ thiếu số dư đầu |
| C12 | Băng "Đã ghi phiếu", nút hủy | L1 | – | Chỉ sau khi ghi, tới khi đóng |
| C13 | Thanh dẫn tới dòng thiếu giá | L1 | – | Chỉ khi sổ còn việc |
| C14 | "Về Việc cần làm" | L1 | C13 | Chỉ khi tới từ trang đó |
| D2 | Số việc trên ô tháng | L1 | – | Chỉ ở tháng còn việc |
| D5 | Nút Debit note | L1 | – | Chỉ khi tháng có chuyến tính tiền |
| D6 | Khối "Khách trả trong tháng" | **L0** | E2 | Chưa có phiếu thì nút ghi là đủ |
| D8 | Nhãn "n chưa giá" | L1 | C13 | Chỉ khi có chuyến chưa giá |
| D10 | Dòng mờ "đã chuyển sang tháng" | L1 | – | Chỉ sau khi vừa đổi ngày |
| D13 | Dòng điều chỉnh của tháng | L1 | – | Chỉ khi tháng có khoản ngoài chuyến |
| E2 | Danh sách phiếu | **L0** | – | Có phiếu mới có gì để đọc |
| E3 | Cột "Trừ nợ vào tháng" | L1 | E2 | Theo từng phiếu |
| E5 | Kẹp giấy | L1 | – | Theo từng phiếu |
| E7 | ⋯ của phiếu | L1 | – | Theo từng phiếu |
| E8 | "n phiếu đã hủy" | L1 | – | Chỉ ở tháng có phiếu hủy |
| E9 | Nhãn khoản thu sổ gốc | L1 | – | Chỉ ở khoản chép từ sổ cũ |
| E10 | Nút thu gọn phiếu ở cửa sổ hẹp | L1 | – | Ba phiếu trở xuống không cần giấu |
| F4 | "booking …" trong ô giá | L1 | – | Chỉ khi ô trống và booking có số |
| F5 | Nhãn lệch bảng giá | L1 | – | Chỉ ở sổ có bảng giá |
| F7 | Hỏi lại khi giá lạ | L1 | – | Chỉ khi số quá lớn hoặc quá nhỏ |
| F8 | Cột phụ phí có tên | **L0** | – | Có tiền hoặc đủ chỗ mới đáng một cột |
| F12 | Dấu cam và hộp trả lời phụ phí | L1 | – | Chỉ khi sổ và bảng chi phí khác nhau |
| F14 | Cột VAT 8% | L1 | – | Chỉ ở sổ có VAT |
| F15 | Cột Cước tàu, DV hải quan, Nội địa | L1 | – | Chỉ ở sổ đó |
| F16 | Cột Consignee | L1 | – | Chỉ ở sổ đó |
| F17 | Nhãn "chờ kiểm", "đã loại" | L1 | – | Chỉ khi nghi trùng cont |
| F18 | Thành tiền chưa trừ cước | L1 | – | Chỉ khi thiếu cước tàu |
| F20 | Nhãn việc ở Đối soát | L1 | – | Chỉ khi cột giá đang ẩn |
| G1 | Hàng "CHỜ DUYỆT" | L1 | – | Chỉ khi có chuyến chờ |
| G3 | Hàng "KHÁC" | L1 | G1 | Chỉ khi dòng chưa nối được chuyến |
| G4 | Hàng "CHƯA VÀO SỔ" | L1 | G1 | Chỉ khi booking có mà sổ chưa có |
| G5 | Dòng "Booking đổi" | L1 | – | Chỉ khi có điều phải chọn |
| G7 | "Máy tự xóa sau 1 giờ", nút Giữ | L1 | – | Chỉ khi booking bỏ chuyến |
| I8 | Hỏi lại khi trùng hoặc số lạ | L1 | – | Chỉ khi nghi trùng |
| I9 | Nháp giữ lại | L1 | – | Chỉ khi có nháp |
| I13 | Khung điền sẵn từ Thu chi, Hỏi đáp | L1 | – | Chỉ khi tới từ hai trang đó |
| J4 | Sáu phép kiểm, sai thì khóa nút | L1 | J5 | Chỉ nói khi sai |
| K1 | Thông báo nổi, có Hoàn tác | L1 | – | Chỉ khi kết quả không thấy ngay trên dòng |
| K2 | Câu báo tại ô khi mất mạng | L1 | C9 | Chỉ khi chưa rõ đã ghi |
| K3 | Hộp hỏi có nợ trước → sau | L1 | – | Chỉ trước khi đổi tổng nợ |
| L2 | Nhãn việc trên điện thoại | L1 | F20 | Chỉ khi chuyến còn việc |

### L2 · On demand: 32

| # | Thành phần | Hôm nay | Hiện ở | Vì sao ở cấp này |
|---|---|:-:|:-:|---|
| A3 | Hộp tìm khách, mặt hàng, số cont | L2 | A2 | Chỉ cần lúc đổi khách |
| B5 | Khung Lịch sử sổ này | L2 | – | Mở khi có thắc mắc, không cần khi đọc số |
| B7 | Giờ đọc booking gần nhất | L2 | H9 | Cần khi nghi số cũ; nguồn hỏng thì C10 báo |
| D9 | "STT nhảy số theo sổ gốc" | **L1** | F1 | Ai thắc mắc về STT sẽ nhìn vào STT |
| D12 | "+ Điều chỉnh cả tháng" | **L0** | F10 | Hiếm, lại đổi nợ ngay: không nên đứng sẵn cạnh số tổng |
| D14 | Con mắt cột phí trống | **L0** | H1 | Chỉ khi muốn thấy cả cột trống |
| E4 | Sửa phiếu ngay tại ô | L2 | – | Bấm đúng ô mới vào sửa |
| E6 | Khung xem ảnh | L2 | – | Bấm kẹp giấy mới mở |
| F2 | Sửa thông tin chuyến tại ô | L2 | – | Bấm đúng ô mới vào sửa |
| F6 | Dán cột giá từ Excel | L2 | – | Ctrl+V, không có nút nào |
| F13 | Chữ "không tính" ở ô Khác | **L1** | K4 | Đã trả lời xong thì không còn là việc |
| F21 | Công thức của ô | L2 | – | Bấm ô tiền mới hiện |
| F22 | Chọn vùng ô, chép sang Excel | L2 | – | Kéo chọn mới có |
| G2 | Hàng "Không cần làm gì" | **L1** | G1 | Tự nhãn đã nói là không có việc |
| G6 | Khung Giữ web, Lấy Sheet | L2 | – | Bấm dòng "Booking đổi" mới mở |
| H9 | Nút Làm mới từ Sheet | **L0** | – | Chỉ cần khi không muốn chờ lượt 15 phút |
| I1 | Ngày trả | L2 | – | Trong khung ghi phiếu |
| I2 | "Không rõ ngày trả" | L2 | I1 | Chỉ khi sao kê không có ngày |
| I3 | Hình thức | L2 | – | 141/142 phiếu không cần chạm vào |
| I4 | Số tiền | L2 | – | Trong khung ghi phiếu |
| I5 | Ghi chú | L2 | – | Trong khung ghi phiếu |
| I6 | Ảnh chuyển khoản | L2 | – | Trong khung ghi phiếu |
| I7 | Bước Xem lại | L2 | – | Bước cuối trước khi ghi |
| I10 | Dán nhiều phiếu | L2 | – | Chỉ khi nhập cả loạt |
| I11 | Chia cho nhiều sổ | L2 | – | Chỉ khi khách trả chung |
| I12 | Cấn trừ hai sổ | L2 | – | Chỉ khi cấn trừ |
| J1 | Bản in xem trước | L2 | – | Trong hộp debit note |
| J2 | Tháng, kho, gửi cho ai | L2 | – | Trong hộp debit note |
| J5 | Dòng trạng thái | L2 | – | Trong hộp debit note |
| J6 | Tải Excel, In, Gửi Excel | L2 | – | Trong hộp debit note |
| J7 | Lời nhắn mẫu | L2 | – | Trong hộp debit note |
| K4 | Chi tiết phụ phí | L2 | – | Bấm ô Khác mới mở |

### L3 · Advanced settings: 9

| # | Thành phần | Hôm nay | Hiện ở | Vì sao ở cấp này |
|---|---|:-:|:-:|---|
| H1 | Menu ở tên cột phí | **L0** | – | Đổi một lần cho mọi sổ |
| H2 | Nút Thêm cột phí | **L0** | H1 | Đặt một lần cho sổ |
| H3 | Menu của cột riêng | **L1** | H1 | Đặt một lần cho sổ |
| H5 | Nút VAT 8% | **L0** | B4 | Đặt một lần cho sổ |
| H6 | Hộp VAT | L3 | – | Đặt một lần, có xem trước |
| H7 | Nút Bảng giá và bảng giá | **L0** | – | Đặt một lần cho sổ |
| H8 | Danh sách shipper giá TT | L3 | H7 | Đặt cùng bảng giá |
| H10 | Cấu hình debit note | **L2** | – | Đặt một lần cho khách; nhầm tài khoản là tiền đi sai chỗ nên tóm tắt phải thấy |
| J3 | Chọn công ty, tài khoản, bên nhận | **L2** | H10 | Đặt một lần cho khách |

### L4 · Administrative settings: 1

| # | Thành phần | Hôm nay | Hiện ở | Vì sao ở cấp này |
|---|---|:-:|:-:|---|
| H4 | Lối tắt "Quản lý loại phụ phí" | L4 | – | Danh mục của cả web thuộc Quản trị |

### Bỏ: 1

| # | Thành phần | Hôm nay | Việc đó làm ở đâu | Vì sao |
|---|---|:-:|:-:|---|
| D3 | Nút "Tháng này" | L1 | D1 | Một nút cho việc mà ô bên cạnh đã làm |

H4 cũng bỏ, nhưng chỉ bỏ lối tắt: việc của nó vẫn ở cấp L4, trang Quản trị.

## 4. Luật lên và xuống cấp

Để giai đoạn sau không phải tranh luận lại từng nút.

1. **L1 lên L0** khi quá nửa số sổ đang chạy gặp ca đó. Hôm nay chỉ "chưa giá" (25/36 sổ) ở mức này, và nó đã có số trên ô tháng ở L0.
2. **L0 xuống L3** khi dưới 1 trong 10 sổ dùng tới. Bảng giá (5/259) và VAT (8/259) rơi vào đây.
3. **L1 phải tự tắt.** Xong việc, trả lời rồi, hoặc không ai phải làm gì thì không còn chỗ trên màn. Nhãn "Không cần làm gì" vi phạm luật này.
4. **Cài đặt đang bật phải để lại dấu ở dữ liệu**, không ở nút. Sổ bật VAT thì nhìn cột VAT là biết. Chỗ không có cột đó (kiểu Đối soát, điện thoại, tháng chưa có chuyến) phải có dấu khác, theo điều kiện PO đặt ở Q8.
5. **Thành phần tiền có rủi ro cao được lùi cấp, nhưng không được mất bước xem trước.** "+ Điều chỉnh cả tháng" vào ⋯ của dòng Cộng và thêm xem trước số trước, số sau.
6. **Lựa chọn của người dùng thắng luật của máy** trong phiên đó, đúng điều kiện đã chốt ở Q4.

Ngưỡng "quá nửa" và "1 trong 10" là đề xuất của Claude, chưa có ai chốt.
