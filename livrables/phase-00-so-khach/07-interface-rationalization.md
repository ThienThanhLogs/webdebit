# 07 · Interface Rationalization: Sổ khách

Phase 00B, ngày 19/12/2026, code tại `main` `36698b90`. Về [01 · Discovery](01-product-discovery.md). Đi cùng [08 Tải nhận thức](08-cognitive-load-audit.md), [09 Cấp hiển thị](09-visibility-matrix.md), [10 Diện tích màn](10-screen-real-estate.md), [11 Phương án tinh giản](11-simplification-proposal.md).

**Cập nhật cùng ngày** theo sáu quyết định ở [SK-PHASE-00B](../../docs/decisions/sk-phase-00b.md). Số component chỉ để mô tả, **không phải KPI**.

**Cách đọc mức chắc chắn.** Cột "Dùng thường xuyên?" là **DỮ KIỆN**: đếm thao tác ghi 1–19/12/2026 và đếm trên 259 sổ thật, chỉ xem. Web không ghi lượt xem hay lượt bấm, nên chỗ đó ghi "Không rõ". Các cột còn lại là đánh giá của Claude, tức **ĐỀ XUẤT**. Chỗ nào là phỏng đoán thì ghi **GIẢ THUYẾT**.

## 1. Kết luận

**Kết luận "không có thành phần thừa" ở tài liệu 03 là sai.** Nó chỉ trả lời "chức năng có cần không", rồi suy luôn ra "nút có cần không". Tách thành ba câu hỏi thì ra ba con số rất khác nhau:

| Câu hỏi | Trả lời "có" | Trên 119 |
|---|---:|---:|
| **Nghiệp vụ** có cần chức năng này? | **107** | 90% |
| Có cần một **component riêng**? | **71** | 60% |
| Có cần **hiện thường trực**? | **19** | 16% |
| *Hôm nay đang hiện thường trực* | *30* | *25%* |

1. **48 thành phần không cần component riêng.** 40 trong số đó vẫn cần về nghiệp vụ, chỉ là việc của chúng nằm gọn được trong một thành phần khác.
2. **11 thành phần đang đứng sẵn mà không cần đứng sẵn**, phần lớn ở thanh nút và tiêu đề của bảng chuyến. 10 trong số đó đã có hướng; ô tích (F11) chờ thử với người nhập.
3. **48/119 thành phần nên đổi:** 27 gộp, 12 thu hẹp, 7 lùi, 2 bỏ. 70 giữ, 1 chưa chốt. Không năng lực nghiệp vụ nào mất ([bảng bảo toàn ở 11](11-simplification-proposal.md#4-năng-lực-còn-nguyên)).
4. **Ví dụ rõ nhất:** nút Bảng giá và nút VAT đứng sẵn ở cả 259 sổ. 5 sổ có bảng giá, 8 sổ bật VAT.
5. **Chỉ 22 thành phần có bằng chứng dùng thường xuyên.** 59 có số đo nhưng ít hoặc hiếm, 38 không đo được. Thiếu số đo không phải lý do để bỏ, nhưng cũng không phải lý do để chiếm chỗ.

## 2. Thừa nằm ở đâu

Không phải ở chức năng lạ. Thừa ở chỗ **một việc có nhiều cửa** và **việc của vài sổ đứng ở mọi sổ**.

| Cụm | Hôm nay | Cần | Vì sao |
|---|---|---|---|
| Sổ này còn việc gì | 12 thứ: 8 dải, 1 thanh dẫn, 1 nhãn, 1 số trên ô tháng, 1 câu báo nguồn hỏng | **1 vùng việc + số trên ô tháng** | Cùng trả lời "còn gì phải làm, ở đâu". Việc đụng tiền đứng trước, mỗi loại đếm theo đơn vị của nó |
| Kiểu xem và bộ cột | 3 nút: Đối soát, Chi tiết, con mắt | **2 trục: mục đích xem, quản lý cột** | Đối soát và Chi tiết là hai việc khác nhau, giữ cả hai. Con mắt thuộc quản lý cột, và Q4 để máy tự lo phần lớn |
| Cài đặt của sổ | 3 nút trên thanh tháng | **Bảng giá, cấu hình VAT trong ⋯ của sổ** | Đặt một lần, 5 và 8 sổ dùng. Trạng thái VAT vẫn phải đọc được |
| Lệnh của cả web | Nút Làm mới nằm trong thanh của một tháng | **Ngoài menu của khách, chỗ mới chọn khi thiết kế** | Nó lấy booking cho mọi sổ |
| Đổi bộ cột phí | Nút Thêm cột, menu cột chung, menu cột riêng, lối tắt | **1 menu ở tên cột** | 4 lần ở 2 sổ trong 19 ngày |
| Chọn nhiều dòng | Ô tích ở mọi dòng và kéo chọn vùng | **Chưa chốt, thử ba cách** | Hai kiểu chọn cho cùng một bảng; người nhập thử rồi mới quyết (Q19) |
| Booking chưa vào sổ | 4 loại hàng lẫn giữa các chuyến | **1 nhóm, mỗi dòng một lý do** | Cùng một chuyện "booking có, sổ chưa có" |
| Ghi phiếu cách khác | Ô hình thức, ô đánh dấu, 2 nút | **1 lối "Cách ghi khác"** | 141/142 phiếu là "Thu tiền" thường |

```mermaid
flowchart LR
  subgraph now["Hôm nay: 10 thành phần"]
    a["Chuyến chờ duyệt · C1"]
    b["Phụ phí cần xem · C2, C3, C4"]
    c["Sheet mất dòng, chờ chọn sổ · C7, C8"]
    d["n chưa giá · D8"]
    e["Nguồn hỏng · C10"]
    f["Về Việc cần làm · C14"]
    g["Thanh dẫn dòng · C13"]
  end
  subgraph next["Đề xuất"]
    h["<b>Một vùng việc theo ngữ cảnh</b><br/>việc đụng tiền trước, mỗi loại một đơn vị"]
  end
  a --> h
  b --> h
  c --> h
  d --> h
  e --> h
  f --> h
  g --> h
```

## 3. Bảng đánh giá 119 thành phần

| Ký hiệu | Nghĩa |
|---|---|
| ● / ◐ / – | Có / chỉ giúp nhìn hoặc đi tắt, không đổi được việc gì / không |
| đã | Hôm nay đã như vậy |
| **Nghiệp vụ** | Chức năng có cần tồn tại không |
| **Riêng** | Có cần một component riêng không |
| **Sẵn** | Có cần hiện thường trực không |
| **Gộp** | Gộp được vào thành phần nào |
| **Theo ca** | Chỉ xuất hiện khi có ca đó được không |
| **Tại chỗ** | Thay bằng thao tác thẳng trên dữ liệu được không |
| **Cài đặt** | Chuyển sang thiết lập nâng cao được không |

### A. Khung trang và điều hướng

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| A1 | Menu trái, 8 trang | ● | ● | ● | – | – | – | – | Muốn sang trang khác phải nhớ địa chỉ | Không rõ. Không đo được lượt bấm | Giữ |
| A2 | Nút Tìm kiếm ở menu trái | ● | ● | ● | – | – | – | – | Vào sổ khác phải quay về Tổng quan | Không rõ. | Giữ |
| A3 | Hộp tìm khách, mặt hàng, số cont | ● | – | – | A2 | đã | – | – | Không gì | Không rõ. Trên màn này chỉ có một hộp, mở từ hai nút | **Gộp** vào A2. Kiểm kê cũ đếm một hộp hai lần |
| A4 | Nút mở menu ở cửa sổ hẹp | ◐ | ● | – | – | đã | – | – | Cửa sổ hẹp mất lối sang trang khác | Không rõ. | Giữ |
| A5 | ▾ cạnh tên khách | ● | – | ● | B1 | – | đã | – | Đổi khách phải đưa mắt sang menu trái | Không rõ. | **Gộp** vào B1. Là chính cái tên, không phải nút thứ hai |
| A6 | Băng "Dữ liệu thử" | ● | ● | – | – | đã | – | – | Nhầm bản thử với sổ thật | Ít. 0 trên web thật | Giữ |
| A7 | Đang đọc sổ, lỗi đọc sổ | ● | ● | – | – | đã | – | – | Trang trắng không rõ vì sao | Ít. Hiếm | Giữ |
| A8 | Chặn rời trang khi chưa ghi xong | ● | – | – | – | đã | – | – | Mất số tiền vừa gõ | Ít. Hiếm | Giữ. Hộp của trình duyệt |

### B. Đầu sổ

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| B1 | Tên khách | ● | ● | ● | – | – | đã | – | Ghi nhầm khách | Có. Mọi lần mở sổ | Giữ |
| B2 | Mặt hàng · cảng/bộ dưới tên | ● | – | ● | B1 | – | – | – | Không phân biệt được sổ cùng tên | Ít. 16 nhóm sổ trùng phần đầu tên (36 sổ) | Giữ. Đã nằm trong B1 |
| B3 | Còn nợ hiện tại | ● | ● | ● | – | – | – | – | Mất câu trả lời được hỏi nhiều nhất | Có. Mọi lần mở sổ | Giữ |
| B4 | Nút ⋯ của sổ | ◐ | ● | ● | – | – | – | – | Không còn lối vào Lịch sử | Không rõ. | Giữ. Nhận thêm Bảng giá và cấu hình VAT |
| B5 | Khung Lịch sử sổ này | ● | ● | – | – | – | – | – | Không biết ai đổi số nào | Không rõ. | Giữ |
| B6 | Con trỏ người đang cùng xem | ◐ | ● | – | – | đã | – | – | Hai người sửa một ô mà không biết | Không rõ. | Giữ. Nút "Ẩn con trỏ" là L3 |
| B7 | Giờ đọc booking gần nhất | ● | – | – | H9 | đã | – | – | Không biết số mới tới lúc nào | Không rõ. | **Gộp** vào H9. Một dòng với "Làm mới" |

### C. Thanh việc và băng trạng thái

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| C1 | Dải "chuyến mới chờ duyệt" | ● | – | – | C13 | đã | – | – | Không biết tháng khác có chuyến chờ | Ít. 6 chuyến, 4 sổ | **Gộp** vào C13. Một mục trong vùng việc |
| C2 | Dải "phụ phí phát sinh cần xem" | ● | – | – | C13 | đã | – | – | Câu hỏi phụ phí ở tháng khác bị sót | Ít. 15 cont, 10 sổ | **Gộp** vào C13. Một mục trong vùng việc |
| C3 | Dải "phụ phí không gắn chuyến" | ● | – | – | C13 | đã | – | – | Khoản này không có hàng nào để đặt | Ít. Hiếm | **Gộp** vào C13. Một mục trong vùng việc |
| C4 | Dải "tách phụ phí theo bảng" | ● | – | – | C13 | đã | – | – | Phí nằm sai cột | Ít. Hiếm | **Gộp** vào C13. Một mục trong vùng việc |
| C5 | Điền giá theo bảng, có xem lại | ● | ● | – | – | đã | – | – | Phải gõ từng giá | Ít. 2 lần; 5/259 sổ có bảng giá | Giữ. Bảng xem lại dùng chung cho giá booking (Q1) |
| C6 | Dải "bảng giá đã đổi" | ● | – | – | C5 | đã | – | – | Chuyến còn mang giá cũ | Ít. Hiếm | **Gộp** vào C5. Một nguồn giá nữa của bảng C5 |
| C7 | Dải "Sheet không còn dòng" | ● | – | – | C13 | đã | – | – | Chuyến bị xóa mà không kịp giữ | Ít. 0 hôm nay | **Gộp** vào C13. Một mục trong vùng việc |
| C8 | Dải "chuyến bộ chờ chọn sổ" | ● | – | – | C13 | đã | – | – | Chuyến không vào sổ nào | Ít. 0 hôm nay | **Gộp** vào C13. Một mục trong vùng việc |
| C9 | Băng đang ghi, chưa rõ đã ghi | ● | ● | – | – | đã | – | – | Ghi hai lần, hoặc tưởng đã ghi | Không rõ. | Giữ |
| C10 | "Không đọc được chuyến mới" | ● | – | – | C13 | đã | – | – | Tưởng không có chuyến mới | Ít. Hiếm | **Gộp** vào C13. Một mục trong vùng việc |
| C11 | Chặn ghi khi chưa có số dư đầu | ● | ● | – | – | đã | – | – | Ghi vào sổ chưa sẵn sàng | Ít. 0 hôm nay | Giữ |
| C12 | Băng "Đã ghi phiếu", nút hủy | ● | ● | – | – | đã | – | – | Không hủy ngay được, không biết trừ kỳ nào | Có. 41 phiếu | Giữ. Người dùng vừa chốt 19/12 |
| C13 | Thanh dẫn tới dòng thiếu giá | ● | ● | – | – | đã | – | – | Phải tự dò các ô trống | Có. 25/36 sổ có chuyến chưa giá | Giữ. Thành **vùng việc cần xử lý** duy nhất của sổ: việc đụng tiền đứng trước, mỗi loại đếm theo đơn vị của nó |
| C14 | "Về Việc cần làm" | ◐ | – | – | C13 | đã | – | – | Thêm hai cú bấm để quay lại | Không rõ. | **Gộp** vào C13. Đã nằm trong C13 |

### D. Tháng

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| D1 | Dải tháng | ● | ● | ● | – | – | – | – | Không đổi được kỳ | Không rõ. | Giữ |
| D2 | Số việc trên ô tháng | ● | ● | – | – | đã | – | – | Không biết tháng khác còn việc | Có. 26/36 sổ | **Thu hẹp**. Đếm cùng luật với C13, bỏ dòng cũ đã tính |
| D3 | Nút "Tháng này" | ◐ | – | – | D1 | đã | – | – | Bấm ô tháng ở cuối dải thay cho nút | Không rõ. Năm mới nhất mở sẵn nên ô đó có sẵn | **Bỏ** |
| D4 | Phép cộng tháng | ● | ● | ● | – | – | – | – | Không đối chiếu được kỳ | Không rõ. | Giữ. Tháng cũ còn dư nợ thì thêm số của riêng kỳ (Q3) |
| D5 | Nút Debit note | ● | ● | – | – | đã | – | – | Không gửi được bảng kê | Không rõ. | Giữ |
| D6 | Khối "Khách trả trong tháng" | ● | – | – | E2 | ● | – | – | Không gì | Ít. 26/36 sổ tháng này chưa có phiếu | **Gộp** vào E2. Kiểm kê cũ đếm khối và ruột khối |
| D7 | Tên bảng và số chuyến | ◐ | – | ● | F1 | – | – | – | Mất chỗ so số cont với booking | Không rõ. | **Gộp** vào F1. Là tên của bảng, không phải khối riêng |
| D8 | Nhãn "n chưa giá" | ● | – | – | C13 | đã | – | – | Không gì: C13 nói cùng con số | Có. 25/36 sổ | **Gộp** vào C13. Một mục trong vùng việc |
| D9 | "STT nhảy số theo sổ gốc" | ◐ | – | – | F1 | đã | – | – | Phải đưa chuột vào tên cột mới đọc được | Ít. 7/856 tháng sổ gốc, 6 sổ | **Lùi**. Chú thích của tên cột STT |
| D10 | Dòng mờ "đã chuyển sang tháng" | ● | ● | – | – | đã | – | – | Chuyến biến mất không dấu vết | Ít. 2 lần sửa thông tin chuyến | Giữ |
| D11 | Dòng Cộng | ● | ● | ● | – | – | – | – | Không đối chiếu được từng cột | Không rõ. | Giữ |
| D12 | "+ Điều chỉnh cả tháng" | ● | – | – | F10 | ● | – | – | Thêm một cú bấm | Ít. 4 lần, ở 1/259 sổ, trong 19 ngày | **Lùi**. Vào ⋯ ở cuối dòng Cộng |
| D13 | Dòng điều chỉnh của tháng | ● | ● | – | – | đã | – | – | Cộng các chuyến không ra tổng | Ít. 6 khoản, 5 sổ | Giữ |
| D14 | Con mắt cột phí trống | ◐ | – | – | H1 | ● | – | – | Không gì: quản lý cột có mục hiện cột trống | Không rõ. | **Gộp** vào H1. Thuộc trục quản lý cột, không phải kiểu xem; Q4 tự ẩn hiện theo chỗ |

### E. Khách trả trong tháng

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| E1 | Nút "+ Ghi phiếu thu" | ● | ● | ● | – | – | – | – | Không biết ghi tiền ở đâu | Có. 41 phiếu, 30 sổ | Giữ |
| E2 | Danh sách phiếu | ● | ● | – | – | ● | – | – | Không thấy tiền đã thu | Ít. 10/36 sổ có phiếu tháng này | **Thu hẹp**. Không phiếu thì không có khối; ẩn cột Hình thức khi mọi phiếu cùng hình thức, có hai hình thức thì hiện đủ |
| E3 | Cột "Trừ nợ vào tháng" | ● | – | – | E2 | đã | – | – | Không biết tiền trừ kỳ nào | Có. 105/142 phiếu trừ nợ tháng khác | **Gộp** vào E2. Là một cột của E2 |
| E4 | Sửa phiếu ngay tại ô | ● | – | – | – | – | đã | – | Sai nhỏ cũng phải hủy phiếu làm lại | Ít. 2 lần | Giữ |
| E5 | Kẹp giấy | ● | ● | – | – | đã | – | – | Không biết phiếu nào có chứng từ | Có. 37 ảnh, 24 sổ | Giữ |
| E6 | Khung xem ảnh | ● | ● | – | – | – | – | – | Không đối chiếu được chứng từ | Không rõ. | Giữ |
| E7 | ⋯ của phiếu | ● | ● | – | – | đã | – | – | Không hủy được phiếu | Ít. 4 lần hủy | **Thu hẹp**. Bỏ mục "Thêm ghi chú": bấm thẳng ô Ghi chú trống |
| E8 | "n phiếu đã hủy" | ● | ● | – | – | đã | – | – | Khách bảo đã trả mà sổ không thấy gì | Ít. 16 phiếu, 8 sổ | Giữ |
| E9 | Nhãn khoản thu sổ gốc | ● | – | – | E2 | đã | – | – | Nhầm với phiếu ghi trên web | Ít. 1.221 khoản | Giữ |
| E10 | Nút thu gọn phiếu ở cửa sổ hẹp | ◐ | ● | – | – | đã | – | – | Tháng nhiều phiếu đẩy bảng xuống | Ít. 57/789 tháng có hơn 3 phiếu | **Thu hẹp**. Chỉ khi quá 3 phiếu; ít hơn thì mở sẵn |

### F. Bảng chuyến và nhập liệu tại ô

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| F1 | Bảng chuyến | ● | ● | ● | – | – | – | – | Không còn gì để dò | Không rõ. | Giữ |
| F2 | Sửa thông tin chuyến tại ô | ● | – | – | – | – | đã | – | Phải sửa ở booking rồi chờ | Ít. 2 lần | Giữ |
| F3 | Ô đơn giá | ● | ● | ● | – | – | đã | – | Không nhập được giá | Có. 140 lần, 31 sổ | Giữ |
| F4 | "booking …" trong ô giá | ● | ● | – | – | đã | – | – | Phải mở file booking | Có. 179 ô, 19/36 sổ | Giữ. Nhiều ô thì ghi một lần ở bảng xem trước (Q1) |
| F5 | Nhãn lệch bảng giá | ● | – | – | F3 | đã | – | – | Không biết giá lệch bảng | Ít. 5/259 sổ có bảng giá; 0 nhãn hôm nay | Giữ |
| F6 | Dán cột giá từ Excel | ● | – | – | – | – | đã | – | Phải gõ từng ô | Ít. Hiếm | Giữ |
| F7 | Hỏi lại khi giá lạ | ● | ● | – | – | đã | – | – | Thừa một số 0 | Ít. Hiếm | Giữ |
| F8 | Cột phụ phí có tên | ● | ● | – | – | ● | đã | – | Gõ phí ở ô Khác thay vì ở cột | Có. 50 ô, 11 sổ; 6/36 sổ có phí tháng này | **Thu hẹp**. Cột trống ẩn khi thiếu chỗ (Q4) |
| F9 | Ô Khác, mở Chi tiết phụ phí | ● | ● | ● | – | – | đã | – | Không còn lối nhập phí khi cột có tên đang ẩn | Có. 34 khoản, 12 sổ | Giữ |
| F10 | ⋯ của chuyến | ● | ● | ● | – | – | – | – | Không xóa được chuyến | Ít. 16 lần xóa, ở 1 sổ | Giữ |
| F11 | Ô tích đầu dòng | ● | – | – | F22 | ● | ● | – | Không gì, nếu bấm số STT chọn được dòng | Ít. 301 ô tích đứng sẵn ở 36 sổ | **Chưa chốt**. Q19 chưa chốt: thử ba cách với người nhập |
| F12 | Dấu cam và hộp trả lời phụ phí | ● | ● | – | – | đã | đã | – | Phí khách phải trả bị sót | Ít. 15 cont, 10 sổ | Giữ |
| F13 | Chữ "không tính" ở ô Khác | ◐ | – | – | K4 | đã | – | – | Khách hỏi vì sao không tính thì bấm ô mới thấy | Ít. 1 chỗ ở 36 sổ tháng này | **Lùi**. Vào Chi tiết phụ phí |
| F14 | Cột VAT 8% | ● | ● | – | – | đã | – | – | Không biết VAT từng chuyến | Ít. 8/259 sổ | Giữ. Là dấu hiệu "VAT đang bật", thay cho nút H5 |
| F15 | Cột Cước tàu, DV hải quan, Nội địa | ● | ● | – | – | đã | – | – | Sổ giá trọn gói không tính được nợ | Ít. 1 sổ | Giữ |
| F16 | Cột Consignee | ● | ● | – | – | đã | – | – | Khách đó không đối chiếu được | Ít. 1 sổ | Giữ |
| F17 | Nhãn "chờ kiểm", "đã loại" | ● | – | – | F1 | đã | – | – | Cont trùng bị tính hai lần | Ít. 0 hôm nay | Giữ |
| F18 | Thành tiền chưa trừ cước | ● | – | – | F1 | đã | – | – | Đòi khách cao hơn số phải thu | Ít. 0 hôm nay | Giữ |
| F19 | Đối soát, Chi tiết | ● | ● | ● | – | – | – | – | Cửa sổ hẹp phải kéo ngang | Không rõ. | Giữ. Hai kiểu theo mục đích: dò tiền và xem đủ từng khoản |
| F20 | Nhãn việc ở Đối soát | ● | – | – | F1 | đã | – | – | Không biết vì sao Thành tiền trống | Có. 25/36 sổ có chuyến chưa giá | Giữ |
| F21 | Công thức của ô | ● | ● | – | – | đã | đã | – | Không biết số tính từ đâu | Không rõ. | Giữ |
| F22 | Chọn vùng ô, chép sang Excel | ● | – | – | – | – | đã | – | Đối chiếu phải gõ lại | Không rõ. | Giữ. Nhận việc chọn dòng của F11 |
| F23 | Cột Thành tiền đứng yên khi kéo ngang | ● | – | ● | F1 | – | đã | – | Đọc nhầm nửa con số | Không rõ. Mọi sổ khi phải kéo ngang | Giữ |

### G. Việc chờ từ nguồn ngoài

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| G1 | Hàng "CHỜ DUYỆT" | ● | ● | – | – | đã | – | – | Chuyến không vào sổ | Ít. 6 chuyến, 4 sổ | Giữ. Thành nhóm "Booking chưa vào sổ" |
| G2 | Hàng "Không cần làm gì" | ◐ | – | – | G1 | đã | – | – | Ai hỏi "cont này đâu" phải bấm thêm | Ít. 16 chuyến, 10 sổ | **Lùi**. Một số đếm trong nhóm G1 |
| G3 | Hàng "KHÁC" | ● | – | – | G1 | đã | – | – | Không biết dòng booking lạc | Ít. 13 chuyến, 4 sổ | **Gộp** vào G1. Một lý do trong nhóm G1 |
| G4 | Hàng "CHƯA VÀO SỔ" | ● | – | – | G1 | đã | – | – | Sót doanh thu | Ít. 31 chuyến, 10 sổ | **Gộp** vào G1. Một lý do trong nhóm G1 |
| G5 | Dòng "Booking đổi" | ● | ● | – | – | đã | – | – | Booking sửa mà sổ không theo | Ít. 8 dòng; 3 dòng chỉ đổi mã | **Thu hẹp**. Chỉ đổi mã thì ghi Lịch sử, không hỏi (Q14) |
| G6 | Khung Giữ web, Lấy Sheet | ● | ● | – | – | – | – | – | Không chọn được bên đúng | Có. 26 lần, 10 sổ | Giữ |
| G7 | "Máy tự xóa sau 1 giờ", nút Giữ | ● | ● | – | – | đã | – | – | Mất chuyến thật | Ít. 0 hôm nay | Giữ |

### H. Cấu hình

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| H1 | Menu ở tên cột phí | ● | ● | – | – | – | đã | đã | Không đổi được bộ cột | Ít. Hiếm; 251 tên cột bấm được ở 36 sổ | **Thu hẹp**. Một chỗ quản lý cột: thêm, sửa, ẩn, hiện cột trống |
| H2 | Nút Thêm cột phí | ● | – | – | H1 | – | – | ● | Thêm một cú bấm | Ít. 4 lần, 2 sổ | **Gộp** vào H1. Một mục trong menu tên cột |
| H3 | Menu của cột riêng | ● | – | – | H1 | đã | đã | đã | Không gì | Ít. 2 sổ có cột riêng | **Gộp** vào H1. Cùng một menu với H1 |
| H4 | Lối tắt "Quản lý loại phụ phí" | ◐ | – | – | A1 | đã | – | – | Đi bằng menu Quản trị | Ít. Hiếm, chỉ quản lý thấy | **Bỏ**. Trang quản lý vẫn ở Quản trị |
| H5 | Nút VAT 8% | ● | – | – | B4 | ● | – | ● | Thêm một cú bấm | Ít. 8/259 sổ có VAT | **Lùi**. Cấu hình vào ⋯; trạng thái VAT của tháng vẫn phải đọc được |
| H6 | Hộp VAT | ● | ● | – | – | – | – | đã | Không đổi được cách tính VAT | Ít. Hiếm | Giữ. Sửa lỗi mở sai tháng |
| H7 | Nút Bảng giá và bảng giá | ● | ● | – | – | ● | – | ● | Thêm một cú bấm | Ít. 5/259 sổ; 2 lần | **Lùi**. Nút vào ⋯; có giá để điền thì vùng việc tự nhắc |
| H8 | Danh sách shipper giá TT | ● | – | – | H7 | – | – | đã | Không gì | Ít. Chỉ ở sổ có bảng giá | **Gộp** vào H7. Một phần của bảng giá |
| H9 | Nút Làm mới từ Sheet | ● | – | – | – | ● | – | – | Thêm một cú bấm | Không rõ. Trang tự đọc lại sổ mỗi 60 giây, máy đọc booking 15 phút một lần | **Lùi**. Lệnh của cả web: ra khỏi thanh của tháng, không vào menu khách. Chỗ mới chọn khi thiết kế |
| H10 | Cấu hình debit note | ● | ● | – | – | – | – | ● | Không gì, nếu một dòng tóm tắt vẫn hiện | Không rõ. | **Thu hẹp**. Hiện một dòng "đứng tên · tài khoản", bấm mới sửa |

### I. Ghi phiếu thu

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| I1 | Ngày trả | ● | ● | – | – | – | – | – | Phiếu vào sai kỳ | Có. 41 phiếu | Giữ |
| I2 | "Không rõ ngày trả" | ● | – | – | I1 | ● | – | – | Thêm một cú bấm | Không rõ. | **Gộp** vào I1. Một lựa chọn của ô ngày |
| I3 | Hình thức | ● | ● | – | – | ● | – | – | Thêm một cú bấm khi không phải thu tiền | Ít. 1/142 phiếu khác "Thu tiền" | **Thu hẹp**. Điền sẵn "Thu tiền", đổi ở "Cách ghi khác" |
| I4 | Số tiền | ● | ● | – | – | – | – | – | Không ghi được phiếu | Có. 41 phiếu | Giữ |
| I5 | Ghi chú | ● | ● | – | – | – | – | – | Khó tìm lại phiếu | Có. 105/142 phiếu có ghi chú | Giữ |
| I6 | Ảnh chuyển khoản | ● | ● | – | – | – | đã | – | Phiếu không có chứng từ | Có. 37 ảnh cho 41 phiếu | Giữ |
| I7 | Bước Xem lại | ● | ● | – | – | – | – | – | Ghi xong mới biết sai | Có. 41 phiếu | Giữ. Kỳ được trừ (Q11) thay câu "hiện ngay sau khi ghi" |
| I8 | Hỏi lại khi trùng hoặc số lạ | ● | ● | – | – | đã | – | – | Ghi hai lần một lần chuyển | Ít. Hiếm | Giữ |
| I9 | Nháp giữ lại | ● | ● | – | – | đã | – | – | Mất phần đã gõ | Không rõ. | Giữ |
| I10 | Dán nhiều phiếu | ● | ● | – | – | ● | – | – | Thêm một cú bấm | Ít. Hiếm | **Thu hẹp**. Chung một lối "Cách ghi khác" |
| I11 | Chia cho nhiều sổ | ● | ● | – | – | ● | – | – | Thêm một cú bấm | Ít. Hiếm | **Thu hẹp**. Chung một lối "Cách ghi khác" |
| I12 | Cấn trừ hai sổ | ● | ● | – | – | ● | – | – | Thêm một cú bấm | Ít. 0 lần | **Thu hẹp**. Chung một lối "Cách ghi khác" |
| I13 | Khung điền sẵn từ Thu chi, Hỏi đáp | ● | ● | – | – | đã | – | – | Phải gõ lại | Không rõ. | Giữ |

### J. Debit note

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| J1 | Bản in xem trước | ● | ● | – | – | – | – | – | Không thấy thứ khách sẽ nhận | Không rõ. | Giữ |
| J2 | Tháng, kho, gửi cho ai | ● | ● | – | – | – | – | – | Gửi sai phần | Không rõ. | Giữ. Tháng đã chọn sẵn theo tháng đang xem |
| J3 | Chọn công ty, tài khoản, bên nhận | ● | – | – | H10 | – | – | ● | Không gì | Không rõ. | **Gộp** vào H10. Cùng các ô với H10 |
| J4 | Sáu phép kiểm, sai thì khóa nút | ● | – | – | J5 | đã | – | – | Gửi bảng cộng sai | Không rõ. | **Gộp** vào J5. Kết quả kiểm là một dòng trạng thái |
| J5 | Dòng trạng thái | ● | ● | – | – | – | – | – | Không biết còn thiếu gì | Không rõ. | Giữ |
| J6 | Tải Excel, In, Gửi Excel | ● | ● | – | – | – | – | – | Không gửi được | Không rõ. | Giữ |
| J7 | Lời nhắn mẫu | ● | ● | – | – | – | – | – | Phải tự gõ lời nhắn | Không rõ. | Giữ. Đổi câu theo Q2 |

### K. Sửa sai, hoàn tác, thông báo

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| K1 | Thông báo nổi, có Hoàn tác | ● | ● | – | – | đã | – | – | Không biết lệnh đã xong | Có. Sau mỗi lần ghi nhiều ô | Giữ. "Đã lưu." trơn đã bỏ từ 23/10 |
| K2 | Câu báo tại ô khi mất mạng | ● | – | – | C9 | đã | – | – | Không biết ghi lại có an toàn không | Ít. Hiếm | **Gộp** vào C9. Một câu, hiện ở chỗ đang thao tác |
| K3 | Hộp hỏi có nợ trước → sau | ● | ● | – | – | đã | – | – | Xóa nhầm mà không biết nợ đổi | Ít. 4 hủy, 16 xóa | Giữ. Dùng thêm cho điều chỉnh cả tháng |
| K4 | Chi tiết phụ phí | ● | ● | – | – | – | – | – | Không thêm được khoản ít gặp | Có. 34 khoản, 12 sổ | Giữ |

### L. Điện thoại

| # | Thành phần | Nghiệp vụ | Riêng | Sẵn | Gộp | Theo ca | Tại chỗ | Cài đặt | Rời màn chính thì mất gì | Dùng thường xuyên? | Kết luận |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|---|---|
| L1 | Bảng ba cột, khung chi tiết | ● | ● | ● | – | – | – | – | Không tra được khi đi đường | Không rõ. | Giữ |
| L2 | Nhãn việc trên điện thoại | ● | – | – | F20 | đã | – | – | Không gì | Không rõ. | **Gộp** vào F20. Cùng nhãn với Đối soát |

## 4. Tổng hợp theo kết luận

| Kết luận | Nghĩa | Số | Thành phần |
|---|---|---:|---|
| **Giữ** | Vẫn là một component, không đổi chỗ | 70 | Các mã không nằm ở năm dòng dưới |
| **Gộp** | Component biến mất, việc chuyển sang thành phần khác | 27 | A3 → A2, A5 → B1, B7 → H9, C1 → C13, C2 → C13, C3 → C13, C4 → C13, C6 → C5, C7 → C13, C8 → C13, C10 → C13, C14 → C13, D6 → E2, D7 → F1, D8 → C13, D14 → H1, E3 → E2, G3 → G1, G4 → G1, H2 → H1, H3 → H1, H8 → H7, I2 → I1, J3 → H10, J4 → J5, K2 → C9, L2 → F20 |
| **Thu hẹp** | Vẫn còn, nhưng chỉ hiện khi có lý do hoặc nói ít hơn | 12 | D2, E2, E7, E10, F8, G5, H1, H10, I3, I10, I11, I12 |
| **Lùi** | Vẫn còn, không đứng sẵn nữa | 7 | D9, D12, F13, G2, H5, H7, H9 |
| **Chưa chốt** | Chờ thử với người nhập | 1 | F11 |
| **Bỏ** | Lối tắt trùng với thứ ngay bên cạnh | 2 | D3, H4 |

**8 trong 27 mục gộp không đổi gì trên màn:** A3, A5, C14, D6, D7, E3, J3, L2 vốn đã nằm trong thành phần kia, bản kiểm kê cũ đếm tách ra. Còn 19 mục là gộp thật.

## 5. Những thứ tôi đã định bỏ rồi giữ lại

| Thành phần | Vì sao định bỏ | Vì sao giữ |
|---|---|---|
| ⋯ ở mỗi dòng chuyến (F10) | 315 nút ở 36 sổ, 16 lần xóa trong 19 ngày | Người dùng đã thử bản "rê chuột mới hiện" và loại ngày 3/12 ([NUT-XOA-DONG-02](../../docs/decisions/nut-xoa-dong-02.md)) |
| "Còn nợ cuối T…" ở tháng mới nhất (D4) | Trùng số với "Còn nợ hiện tại" ở 36/36 sổ | Một số là câu trả lời, một số là kết quả phép cộng. Bỏ thì phép cộng không có đáp số |
| Dòng Cộng (D11) | Thành tiền trùng với Phát sinh ở 36/36 sổ | Kế toán dò từng cột phí; chỉ dòng này có tổng theo cột |
| Cột STT | Trùng với số chuyến ở tên bảng | Dùng khi nói chuyện với khách, đã chốt 9/12 ([SO-GON-08](../../docs/decisions/so-gon-08.md) mục 15) |
| Đối soát, Chi tiết (F19) | Ẩn cột trống đã hết kéo ngang ở 33/36 sổ. Bản đầu đề xuất một nút ba mức | Hai kiểu phục vụ hai việc: dò tiền, và xem đủ từng khoản. PO giữ cả hai (Q18) |
| Tháng trống chữ mờ trong dải tháng (D1) | 81 ô không bấm được ở 18 sổ | Giữ vị trí tháng cố định, đã chốt ([THANH-THANG-01](../../docs/decisions/thanh-thang-01.md)) |

## 6. Chỗ sai của bản kiểm kê cũ

Tìm ra khi đánh giá lại, đã sửa ở [02](02-feature-inventory.md):

| Mục | Đã ghi | Đúng là |
|---|---|---|
| B2 | Chữ "chưa ghi cảng/bộ" hiện ở 129 sổ | **3 sổ**. Màn chỉ nhắc với sầu riêng (`head-ui:27-29`); 12 sổ khác ghi "Chưa phân loại". Không sổ nào trong số này có chuyến tháng 11 hay 12 |
| A2, A3 | Hai ô tìm khách | Một hộp, mở từ hai nút (`live.html:12`, `:14`) |
| I3 | Hình thức: thu tiền, trả trước, tiền mặt | Thu tiền, Cấn trừ, Ứng trước, Khác (`ui:106`) |
