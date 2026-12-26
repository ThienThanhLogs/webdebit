# 04 · Task Analysis & User Flow: Sổ khách

Phase 00, ngày 19/12/2026, code tại `main` `36698b90`. Luồng hiện tại là **ĐÃ XÁC MINH** (đọc code, đi trên bản thử dữ liệu giả). Phần "Đề xuất" là **ĐỀ XUẤT**. Mã V1–V21 ở [03](03-feature-rationalization.md#1-bảng-tổng-hợp-vấn-đề), mã thành phần ở [02](02-feature-inventory.md), câu hỏi ở [06](06-open-questions.md).

Số thao tác đếm từ lúc đã đứng ở đúng sổ. Một thao tác là một cú bấm, một lần gõ xong một ô, hoặc một phím điều khiển. Các con số ví dụ là dữ liệu giả.

## Tổng quan 12 luồng

| # | Luồng | Vai | Làm bao nhiêu | Thao tác | Ma sát lớn nhất | Vấn đề |
|---|---|---|---|---:|---|---|
| 1 | [Xem tổng công nợ của khách](#1-xem-tổng-công-nợ-của-khách) | A B C | không đo được | 2 | Khách có nhiều sổ thì số này chỉ là một phần | – |
| 2 | [Đối chiếu công nợ theo tháng](#2-đối-chiếu-công-nợ-theo-tháng) | A B | không đo được | 1 mỗi tháng | Kỳ cũ không nói đã trả chưa | V3, V19 |
| 3 | [Kiểm tra từng container](#3-kiểm-tra-từng-container) | A | không đo được | 2–3 | Phải kéo ngang, không có ô tìm trong bảng | V7, V17, V18 |
| 4 | [Nhập giá và phụ phí](#4-nhập-giá-và-phụ-phí) | A | 140 giá, 84 khoản phí | 2 mỗi chuyến | Booking đã ghi sẵn mà vẫn đi từng ô | **V1**, V6 |
| 5 | [Kiểm tra công thức](#5-kiểm-tra-công-thức) | A B | không đo được | 1 | Có cho chuyến, không có cho tháng | V19 |
| 6 | [Xử lý thiếu giá, thiếu cước](#6-xử-lý-thiếu-giá-thiếu-cước) | A | 239 chuyến đang chờ | 1 + 2 mỗi chuyến | Mỗi chỗ đếm một số | V1, V8 |
| 7 | [Xử lý chênh lệch với Sheet](#7-xử-lý-chênh-lệch-với-sheet) | A | 26 lần chọn | 2–3 mỗi dòng | "Sheet" là bốn nguồn khác nhau | V11, V12, V17 |
| 8 | [Ghi phiếu thu](#8-ghi-phiếu-thu) | A | 41 phiếu | 5–7 | Chỉ một số nợ để kiểm | V9 |
| 9 | [Phân bổ khoản thu](#9-phân-bổ-khoản-thu) | máy | 142 phiếu | 0 | Biết sau, không biết trước | V9 |
| 10 | [Xuất debit note](#10-xuất-debit-note) | A | không đo được | 3–6 | Lời nhắn không nói còn cont chưa giá | **V2**, V13, V14 |
| 11 | [Điều chỉnh công nợ](#11-điều-chỉnh-công-nợ) | A | 4 thêm, 3 xóa | 4 | Enter là ghi, không xem trước | **V4** |
| 12 | [Quản lý cột và cấu hình](#12-quản-lý-cột-và-cấu-hình) | D A | 4 cột riêng, 8 sổ VAT | 2–5 | Nút VAT nói tháng này, hộp mở tháng khác | **V5**, V16 |

Hai luồng chiếm gần hết việc ghi: 4 và 8. Hai luồng này hỏng chỗ nào thì sai tiền chỗ đó, nên chúng đứng đầu kế hoạch của giai đoạn sau.

---

## 1. Xem tổng công nợ của khách

| | |
|---|---|
| **Vào từ đâu** | Ô Tìm kiếm ở menu trái; tên khách ▾ trên sổ; bấm dòng ở Tổng quan, Nợ tháng, Bảng thu, Báo cáo |
| **Các bước** | 1. Gõ tên, mặt hàng hoặc số cont → 2. Enter. Sổ mở ra, "Còn nợ hiện tại" đứng cạnh tên khách |
| **Phải quyết gì** | Chọn đúng sổ khi một khách có nhiều mặt hàng |
| **Đổi màn** | Một lần, từ trang đang đứng sang sổ |
| **Ma sát** | Một sổ là một khách × một mặt hàng. Có 16 nhóm sổ trùng phần đầu tên (36 sổ), nên câu "khách này nợ tất cả bao nhiêu" phải cộng bằng tay (GIẢ THUYẾT: 16 nhóm đó là cùng khách). Hôm nay chỉ 1 nhóm nợ ở cả hai sổ |
| **Dễ sai** | Mở nhầm sổ cảng thay vì sổ bộ; đọc "Còn nợ cuối T…" của tháng đang mở thành nợ hiện tại |
| **Sửa sai** | Tên và mặt hàng luôn đứng đầu sổ; đổi sổ ngay ở tên |
| **Đề xuất** | Giữ. Không thêm số gộp nhiều sổ khi mới có 1 nhóm cần; xem lại nếu con số này tăng |

## 2. Đối chiếu công nợ theo tháng

| | |
|---|---|
| **Vào từ đâu** | Dải tháng trong sổ; link từ Nợ tháng, Báo cáo tháng kèm đúng tháng |
| **Các bước** | 1. Bấm ô tháng → đọc Nợ đầu tháng + Phát sinh − Khách trả = Còn nợ cuối T… |
| **Phải quyết gì** | Số này đã bị phiếu thu các tháng sau trừ chưa |
| **Đổi màn** | Không |
| **Ma sát** | Ở tháng cũ, không có chữ nào nói kỳ đó đã được trả. Muốn biết thì phải dò cột "Trừ nợ vào tháng" của từng phiếu ở các tháng sau |
| **Dễ sai** | **V3**: báo khách "T9 còn nợ 80 triệu" trong khi tháng 10 khách đã trả. Ở 223/346 tháng cũ, riêng kỳ đó đã hết nợ |
| **Sửa sai** | Không có gợi ý nào trên màn; người phải tự nhớ kiểm tháng sau |
| **Đề xuất** | **Đã chốt (Q3):** giữ "Còn nợ cuối T9/2026 · 80 triệu" là số dư lịch sử, thêm "Riêng T9 đến nay còn 20 triệu". Máy chủ đã gửi cả hai số, không đổi phép tính |

## 3. Kiểm tra từng container

| | |
|---|---|
| **Vào từ đâu** | Gõ số cont ở Tìm kiếm: mở đúng sổ, đúng tháng, tô dòng. Hoặc cuộn bảng chuyến |
| **Các bước** | 1. Gõ số cont → 2. Enter → 3. đọc giá, phụ phí, VAT, Thành tiền. Bấm ô Thành tiền để xem số từ đâu ra |
| **Phải quyết gì** | Dòng này đúng chưa; nhãn màu cạnh số tiền nghĩa là gì |
| **Đổi màn** | Không |
| **Ma sát** | Ở cửa sổ 1265×560 chỉ thấy 3–6 dòng, và 13/13 sổ từ 8 chuyến đều phải kéo ngang; trong sổ không có ô tìm cont, Ctrl+F chỉ thấy tháng đang mở. Dòng của booking chưa vào sổ nằm lẫn với chuyến thật, bốn kiểu nhãn |
| **Dễ sai** | Dò nhầm dòng khi cột tiền và cột cont không cùng nằm trên màn |
| **Sửa sai** | Cột Thành tiền luôn ghim phải; số bị che một phần hiện "…" thay vì nửa con số |
| **Đề xuất** | Tháng hiện tại cũng ẩn cột phí trống (**đã chốt ở Q4**, thay lựa chọn 25/11). Gom dòng booking chưa vào sổ thành một nhóm sau các chuyến thật (Q13). Ô tìm cont trong sổ: chưa cần, Tìm kiếm chung đã làm được |

## 4. Nhập giá và phụ phí

Luồng nhiều nhất trong ngày, và là chỗ dễ sót tiền nhất.

| | |
|---|---|
| **Vào từ đâu** | Bảng chuyến; nhãn "n chưa giá"; "Đến dòng tiếp" |
| **Các bước** | **Từng chuyến:** Enter mở ô → Enter ghi → xuống ô dưới. Ô có giá booking thì số đã điền sẵn. **Cả bảng:** copy cột giá ở Excel → chọn ô đầu → Ctrl+V → xem lại → Ghi. **Phụ phí:** gõ ở cột có tên, hoặc bấm ô Khác mở Chi tiết phụ phí |
| **Phải quyết gì** | Giá booking đúng chưa; phụ phí của chuyến là loại nào, có cột riêng hay vào Khác |
| **Đổi màn** | Sang file booking khi booking viết chữ không đọc được (58/239 chuyến chưa có gợi ý) |
| **Ma sát** | Sổ nhiều nhất đang thiếu 55 giá, 52 trong đó có gợi ý: khoảng 104 lần Enter. Phụ phí kèm theo phải gõ riêng ở cột khác |
| **Dễ sai** | **V1**: booking ghi "38 triệu + 1 triệu", ô chỉ điền 38 triệu. Ghi xong thì chữ nhắc "phụ phí 1 triệu" biến mất và chuyến không còn nằm trong danh sách thiếu giá. 94 chuyến đang chờ đúng ca này |
| **Sửa sai** | Esc bỏ; giá quá lớn hoặc quá nhỏ thì hỏi lại; sửa đè được ở mọi tháng và Lịch sử giữ số cũ |
| **Đề xuất** | Một bước xem lại cho mọi chuyến có gợi ý, gồm **giá và phụ phí**, bỏ tick dòng không muốn, thấy nợ trước → sau rồi mới ghi. Bước này đã có ở Việc cần làm cho quản lý (`viec-can-lam.js:415-440`), kể cả câu cảnh báo "booking có phụ phí mà lệnh không kèm". Đưa vào sổ là cho người nhập cùng công cụ đó, không làm nghiệp vụ mới (Q1) |

```mermaid
flowchart LR
  subgraph now["Hôm nay · 52 chuyến"]
    a1["Enter mở ô<br/>giá booking điền sẵn"] --> a2["Enter ghi"] --> a3["nhớ gõ phụ phí<br/>ở cột khác"] -. lặp 52 lần .-> a1
  end
  subgraph next["Đề xuất"]
    b1["Bấm 52 chuyến<br/>có giá booking"] --> b2["Xem lại: giá và phụ phí<br/>bỏ tick chuyến sai"] --> b3["Ghi một lần<br/>nợ trước → sau"]
  end
```

## 5. Kiểm tra công thức

| | |
|---|---|
| **Vào từ đâu** | Bấm ô Thành tiền, VAT hoặc DV hải quan của một chuyến |
| **Các bước** | 1. Bấm ô → giữa thanh bảng chuyến hiện ƒx với từng khoản, ô nguồn viền cùng màu |
| **Phải quyết gì** | Không có |
| **Đổi màn** | Không |
| **Ma sát** | Không có dấu hiệu nào cho biết ô bấm được; cửa sổ hẹp thì công thức đè lên tiêu đề cột |
| **Dễ sai** | Không đụng dữ liệu. Nhưng dòng Cộng, Phát sinh, Còn nợ cuối tháng không có công thức, mà đó là chỗ dễ thắc mắc nhất khi có chuyến thiếu giá |
| **Sửa sai** | Esc đóng |
| **Đề xuất** | Cùng kiểu đó cho dòng Cộng và Còn nợ cuối tháng, nói rõ "Phát sinh chưa gồm 3 chuyến chưa giá" (Q9). Dấu hiệu bấm được thì chờ thử với người thật (Q12) |

## 6. Xử lý thiếu giá, thiếu cước

| | |
|---|---|
| **Vào từ đâu** | Chấm trên ô tháng; nhãn "n chưa giá" trong tháng; nhãn từng chuyến ở Đối soát; Việc cần làm hoặc Tổng quan, mở sổ kèm danh sách đã tô |
| **Các bước** | 1. Bấm nhãn → thanh "n chuyến thiếu đơn giá ở T12" → 2. "Đến dòng tiếp" → 3. nhập như luồng 4. Thiếu cước tàu cũng vậy, ở cột Cước tàu |
| **Phải quyết gì** | Đây là việc hôm nay hay dòng cũ chép từ sổ gốc |
| **Đổi màn** | Không, trừ khi phải tra giá ngoài web |
| **Ma sát** | **V8**: chấm tháng nói 2, nhãn nói 14. Cả hai đều đúng theo luật của mình. 245 dòng sổ gốc cũ nằm chung nhãn với 239 chuyến thật |
| **Dễ sai** | Tưởng còn nhiều việc, bỏ qua luôn chuyến thật; hoặc tưởng số nợ chưa gồm các dòng cũ trong khi sổ gốc đã cộng |
| **Sửa sai** | Chú thích ở nhãn có nói dòng nào đã nằm trong Phát sinh, nhưng phải rê chuột mới thấy |
| **Đề xuất** | Một luật đếm. "12 chuyến chưa giá" là việc hôm nay; "thêm 2 dòng cũ, đã tính theo sổ gốc" đứng riêng, chữ nhẹ hơn |

## 7. Xử lý chênh lệch với Sheet

Từ 1/12/2026 người nhập thôi gõ Sheet sổ nợ, nên "Sheet" trên màn giờ là hai nguồn khác: **booking** (danh sách chuyến) và **bảng chi phí** (phụ phí).

| | |
|---|---|
| **Vào từ đâu** | Dòng "Booking đổi" dưới chuyến; nhãn "lệch phí", "phí chưa tính"; thanh việc dưới đầu sổ |
| **Các bước** | **Booking đổi:** bấm Xem → đọc ô Web và ô Sheet → Giữ web hoặc Lấy Sheet. **Phụ phí:** bấm dấu cam → đọc hai số → Tính khách… / Không tính / Giữ như sổ |
| **Phải quyết gì** | Bên nào đúng. Đổi ngày có thể đổi tháng của chuyến |
| **Đổi màn** | Sang file booking hoặc bảng chi phí để xem bản gốc |
| **Ma sát** | Câu hỏi "chia loại khác bảng chi phí" không nói khác loại nào (**V12**). Booking chỉ đổi mã (3/8 dòng hôm nay) vẫn bắt bấm "Đã xem" dù tiền không đổi. Chữ "Lấy Sheet" không nói lấy từ file nào (**V11**) |
| **Dễ sai** | Chọn Lấy Sheet cho ngày và chuyến chuyển sang tháng khác |
| **Sửa sai** | Đổi ngày sang tháng khác thì hỏi lại; tháng cũ còn dòng mờ kèm Hoàn tác |
| **Đề xuất** | Gọi đúng tên: "Booking", "Bảng chi phí", nút "Lấy booking". Dòng chỉ đổi mã thì tự ghi Lịch sử, không hỏi (Q14). Khác loại phí thì đặt hai cột Sổ và Bảng chi phí cạnh nhau, cần máy chủ gửi thêm cách chia (Q6) |

## 8. Ghi phiếu thu

| | |
|---|---|
| **Vào từ đâu** | Nút "+ Ghi phiếu thu"; nút Mở sổ để ghi từ Hỏi đáp; từ Thu chi (khung điền sẵn) |
| **Các bước** | 1. Mở khung → 2. Ngày, hoặc Hôm nay → 3. Số tiền → 4. Ghi chú, ảnh (tùy chọn) → 5. Xem lại → 6. Ghi. Bằng phím: 7 thao tác (gõ 2 ô, bấm 4 phím và 1 nút). Bằng chuột: 5 |
| **Phải quyết gì** | Đúng sổ chưa; một lần chuyển cho một sổ hay chia nhiều sổ |
| **Đổi màn** | Sang sao kê hoặc Zalo để lấy số và ảnh |
| **Ma sát** | Bước Xem lại chỉ có tổng nợ trước → sau. Một lần trả 2,5 triệu cho sổ đang nợ ba tháng thì trừ vào đâu, ghi xong mới biết |
| **Dễ sai** | Ghi nhầm sổ; gõ thừa số 0; ghi trùng một lần chuyển |
| **Sửa sai** | Nghi trùng thì hỏi (cùng số tiền, trong 31 ngày); số lạ thì hỏi; "Hủy phiếu vừa ghi" ngay ở băng kết quả, có lý do sẵn |
| **Đề xuất** | Bước Xem lại thêm một dòng "Trừ vào: T9 · 1,2 triệu, T10 · 1,3 triệu". Không cho chọn kỳ: thứ tự nợ cũ trước giữ nguyên. **Đã chốt (Q11)**, thay lựa chọn 31/10 |

## 9. Phân bổ khoản thu

| | |
|---|---|
| **Vào từ đâu** | Máy tự làm khi ghi phiếu, và làm lại khi một lệnh đổi tiền hoặc tập phiếu |
| **Các bước** | 0. Kết quả ở cột "Trừ nợ vào tháng" của từng phiếu |
| **Phải quyết gì** | Không có. Người ghi không chọn kỳ: đó là quy tắc nghiệp vụ |
| **Đổi màn** | Không |
| **Ma sát** | 40 phiếu trừ từ hai kỳ trở lên, nhiều nhất 4 kỳ; đứng ở tháng cũ thì không thấy phiếu đã trừ nợ của mình nằm ở đâu |
| **Dễ sai** | Tưởng phải tự phân bổ rồi ghi nhiều phiếu nhỏ cho từng tháng |
| **Sửa sai** | Sửa phiếu thì máy phân bổ lại. Hủy phiếu thì phiếu khác giữ nguyên |
| **Đề xuất** | Không đổi luật. Chỉ nói trước (luồng 8) và nói ở tháng cũ (luồng 2) |

## 10. Xuất debit note

| | |
|---|---|
| **Vào từ đâu** | Nút Debit note ở thanh bảng chuyến, mở đúng tháng đang xem |
| **Các bước** | 1. Mở hộp → 2. Kiểm ba ô đã nhớ (đứng tên, tài khoản, gửi cho); lần đầu ở máy này thì chọn lại cả ba → 3. Tải Excel → 4. Copy lời nhắn → gửi qua Zalo hoặc WeChat |
| **Phải quyết gì** | Công ty đứng tên, tài khoản nhận tiền, kho nào, có in ACCOUNT STATUS không |
| **Đổi màn** | Sang Zalo hoặc WeChat để gửi |
| **Ma sát** | Cửa sổ 1280×560 thì hộp khá chật. Không biết tháng trước đã gửi bản nào, vì không có dấu vết (**V14**) |
| **Dễ sai** | **V2**: T12 có 10 cont, 2 cont chưa giá. Debit note ghi tổng của 8 cont, lời nhắn nói "10 container, tổng …" và không nhắc. Khách trả đúng số đó thì sổ vẫn còn nợ. **V13**: máy mới, người nhập mới, tài khoản để trống thì phải chọn lại |
| **Sửa sai** | Sáu phép kiểm chặn bảng cộng sai. Chuyến chưa giá chỉ hiện ở một dòng chữ trong hộp |
| **Đề xuất** | Vẫn không chặn xuất, đúng lựa chọn 12/11. Lời nhắn và màn "Đã tải" ghi "Tổng tạm tính" và "Đã tính 8/10 container · 2 chưa có giá" (**đã chốt**, Q2). Nhớ công ty, tài khoản theo khách ở máy chủ và ghi Lịch sử mỗi lần xuất (Q7) |

## 11. Điều chỉnh công nợ

| | |
|---|---|
| **Vào từ đâu** | "+ Điều chỉnh cả tháng" ở dòng Cộng; ⋯ của dòng điều chỉnh đang có |
| **Các bước** | 1. Bấm nút → 2. gõ số có dấu → 3. gõ ghi chú → 4. Enter, và **ghi luôn** |
| **Phải quyết gì** | Cộng hay trừ; tháng nào; đây là điều chỉnh tháng hay phải sửa giá, sửa phí của chuyến |
| **Đổi màn** | Không |
| **Ma sát** | Không thấy nợ trước → sau. Xóa dòng đó thì lại có đủ hộp xem trước. 19 ngày: thêm 4, xóa 3, ở cùng một sổ (GIẢ THUYẾT: đang thử, hoặc ghi sai rồi làm lại) |
| **Dễ sai** | **V4**: gõ −5 triệu thành 5 triệu là nợ tăng thay vì giảm, không có bước nào nhìn lại. Dùng điều chỉnh thay cho sửa giá thì debit note và đối chiếu không khớp |
| **Sửa sai** | ⋯ của dòng: Sửa điều chỉnh, Xóa điều chỉnh, có hộp trước → sau |
| **Đề xuất** | Thêm và sửa điều chỉnh đi qua cùng hộp trước → sau của xóa và hủy. Enter vẫn dùng được, chỉ thêm một lần nhìn |

## 12. Quản lý cột và cấu hình

| | |
|---|---|
| **Vào từ đâu** | Tên cột phí (dời, ẩn); nút Thêm cột phí; nút Bảng giá; nút VAT 8%; trang Loại phụ phí của quản lý |
| **Các bước** | **Ẩn cột:** tên cột → Ẩn cột… → hộp hỏi nói số tiền sang cột Khác → ghi. **VAT:** nút → chọn tháng, cách tính → xem trước từng tháng → Lưu. **Bảng giá:** mở bảng → sửa hoặc dán → xem chuyến đổi giá → lưu |
| **Phải quyết gì** | Đổi cho sổ này hay cho mọi sổ; áp từ tháng nào |
| **Đổi màn** | Danh mục loại phí ở trang Quản trị |
| **Ma sát** | Cài đặt của cả sổ (Bảng giá, VAT) nằm trong thanh của một tháng (**V16**). **V5**: xem T11 bấm VAT, hộp chọn sẵn T12; lưu luôn thì T11 không đổi |
| **Dễ sai** | Đặt VAT lệch một tháng. Bật VAT rồi vẫn gõ tay khoản VAT ở ô phí thì khách bị tính hai lần, và ô phí không hỏi lại (**V15**) |
| **Sửa sai** | Cột: có Hoàn tác, tiền không đổi. VAT: xem trước từng tháng, đổi lại được, có cảnh báo khoản VAT gõ tay |
| **Đề xuất** | Hộp VAT mở đúng tháng đang xem. Bảng giá và VAT đứng ở đầu sổ, cạnh tên khách (Q8). Gõ khoản VAT ở sổ đã bật VAT thì hỏi ngay |

---

## Ma sát lặp lại ở nhiều luồng

| Kiểu | Ở luồng | Ý nghĩa |
|---|---|---|
| Đổi sang file ngoài để tìm số | 4, 7, 8, 10 | Nguồn nằm ngoài web, web chỉ giữ kết quả |
| Đọc số mà không biết số đó gồm gì | 2, 5, 6, 10 | Phần còn thiếu không được nói cạnh con số |
| Ghi xong mới biết hậu quả | 8, 11 | Bước xem trước không đều giữa các thao tác tiền |
| Nút không cùng phạm vi với chỗ nó đứng | 12 | Cài đặt của sổ nằm trong thanh của tháng |
