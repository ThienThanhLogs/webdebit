<!-- du-lieu-gia: 1.485.250.000 533.350.000 587.200.000 330.950.000 350.000.000 96.500.000 253.500.000 -->
# 22 · Quyết định thiết kế của L4

Phase 03B, ngày 19/12/2026. Xem cùng [bản bấm thử](21-layout-convergence.html) và [kế hoạch thử](23-usability-test-plan.md). Phần người dùng đã chốt ghi ở [SK-PHASE-03](../../docs/decisions/sk-phase-03.md); phần còn lại trong file này là **ĐỀ XUẤT**.

**Chưa đổi code, CSS hay dữ liệu của web.** Mọi số trong bản thử là số bịa.

## 1. L4 là gì

Khung của L1: bảng chuyến chiếm hết bề ngang, phép cộng ghim ở đáy. Thêm cách gập của L3 và bảng phân bổ phiếu thu của L2.

```
khách    tên · còn nợ hiện tại · tạm tính · việc còn thiếu        ⋯ của sổ
kỳ       2026  T10  T11  T12          Đối soát|Chi tiết  Cột  Debit note
ô        Đơn giá · MAUU1000101   ƒx   công thức, trước và sau, việc đang làm
+------------------------------------------------------------------------+
|                           bảng chuyến                                  |
+------------------------------------------------------------------------+
| Cộng theo từng cột                                                     |
| (mở ra)  phiếu nào trừ vào tháng nào      Nợ đầu kỳ, Phát sinh, Đã thu |
| [Ghi phiếu thu]  Phiếu thu · 3                Nợ cuối kỳ T12     số nợ |
+------------------------------------------------------------------------+
```

| Phạm vi | Chỗ đứng | Luôn thấy | Mở khi cần |
|---|---|---|---|
| Khách | Hàng 1 | Tên, còn nợ hiện tại, "tạm tính" hay "đủ số liệu", số việc thiếu | Tìm khách; ⋯ có bảng giá, VAT, lịch sử |
| Kỳ | Hàng 2, bên trái | Dải tháng, chấm ở tháng còn thiếu | Chọn năm |
| Bảng chuyến | Hàng 2 bên phải, dòng ô, bảng | Kiểu xem, Cột, Debit note, dòng Cộng | Menu cột phí, menu dòng, menu dòng Cộng |
| Tiền của kỳ | Chân sổ | Nợ cuối kỳ kèm "tạm tính", số phiếu, nút Ghi phiếu thu | Bốn dòng phép cộng, bảng phân bổ |
| Chi tiết | Ngăn phải, hộp giữa màn, khung dưới trên điện thoại | Không có gì | Ghi phiếu, điều chỉnh, xóa, chi tiết chuyến |

## 2. Các quyết định chính

| | Cách làm | Vì sao |
|---|---|---|
| **K1** Chân sổ bung lên trên | Dòng Ghi phiếu thu và Nợ cuối kỳ không đổi chỗ khi mở hay gập | Nút ghi tiền mà nhảy chỗ thì dễ bấm nhầm |
| **K2** Mở hay gập do người dùng | Lần đầu là gập. Sau đó nhớ lựa chọn cho mọi tháng, mọi khách, cả khi mở lại trang | Đề bài: không tự đổi khi chuyển tháng |
| **K3** Một dòng cho ô đang chọn | Công thức, số đang gõ, vùng chọn, việc với các dòng đã chọn, lỗi chưa lưu đều hiện ở đây | Cao cố định 32px nên không đẩy bảng. Không cần thêm dải báo nào khác |
| **K4** Bấm "Thiếu giá 5" | Tô các ô thiếu và đưa tới ô đầu tiên. Không giấu dòng nào | Giấu dòng thì dòng Cộng không còn khớp với các dòng đang thấy |
| **K5** Cột đứng yên khi nhập | Bề rộng chốt lúc mở tháng, chừa sẵn chỗ cho số dài hơn | Bản L1 chưa chừa chỗ nên cột có thể nở khi tổng dài thêm |
| **K6** Enter không bao giờ ghi phiếu | Enter ở ô nhập chỉ sang bước xem lại. Phải bấm nút Ghi | Gõ theo đà Enter hai lần là ghi tiền |
| **K7** Cột có tiền không tắt được trong menu Cột | Muốn gộp thì vào menu của chính cột đó, có hộp hỏi | Tắt cột thì Thành tiền không còn cộng ra từ các ô đang thấy |

**Một ví dụ cho K3.** Chọn một ô Thành tiền thì dòng này ghi Đơn giá trừ Cước tàu cộng Health + KĐ, mỗi số một màu, ô nguồn viền cùng màu. Gõ giá mới thì dòng này đổi thành Thành tiền và Nợ cuối kỳ, số trước → số sau.

**Một ví dụ cho bảng phân bổ.** Phiếu 10/12 là 350.000.000. Nhìn ngang thấy 96.500.000 nằm ở cột T09 và 253.500.000 nằm ở cột T10. Cột chỉ hiện những tháng có phiếu trừ vào hoặc còn nợ.

## 3. Số nào hiện hai nơi, và vì sao

| Số | Hai nơi | Lý do giữ |
|---|---|---|
| Nợ | Đầu sổ và chân sổ | Hai câu hỏi khác nhau. Xem T10 của sổ "Nhiều cảnh báo": đầu sổ 533.350.000 là nợ hôm nay, chân sổ 587.200.000 là nợ cuối T10. Chỉ ở tháng mới nhất hai số mới bằng nhau |
| Phát sinh | Dòng Cộng và phép cộng, khi chân sổ mở | Dòng Cộng là tổng của từng cột, phép cộng cần đủ bốn dòng đúng thứ tự. Trên điện thoại không có tổng từng cột, nên lúc mở thì bỏ dòng Cộng |
| Tổng đã thu | Chân sổ | Chỉ một nơi: lúc gập đứng cạnh "Phiếu thu · 3", lúc mở chuyển vào dòng Đã thu |

## 4. Số đo

Sổ 80 chuyến, Segoe UI, dòng 35px, số nợ 24px, có thanh cuộn thật. Đếm số chuyến thấy trọn khi vừa mở sổ.

| Khổ màn | Cần | L4 gập | L4 mở | L1 | Hiện tại |
|---|---|---|---|---|---|
| 1920×1080 | 22 | **23** | 19 | 24 | 18 |
| 1440×900 | 16 | **18** | 14 | 18 | 13 |
| 1280×800 | 13 | **15** | 11 | 15 | 10 |
| 1265×560 | 8 | **9** | 5 | 10 | 4 |
| 390×844 | 7 | **9** | 5 | 8 | 2 |

Trạng thái gập đạt cả năm mức, trạng thái mở thì không mức nào. Mở ra thì bớt 4 chuyến ở cả năm khổ, đổi lấy phép cộng và bảng phân bổ.

"Hiện tại" là cách xếp của web khoác cùng hướng nhìn D, làm mốc so, không phải ảnh web thật.

Đổi tháng thì bảng và chân sổ dịch 0px. Không có số tiền, số container, ngày nào bị cắt ở 6 khổ và 7 tình huống. Ở 1265×560 tên hãng tàu và shipper dài bị rút bằng dấu "…".

## 5. Khác với web đang chạy

| | Web hôm nay | L4 | Trạng thái |
|---|---|---|---|
| Nút trên thanh bảng | Chỉ hình ([THANH-CHUYEN-01](../../docs/decisions/thanh-chuyen-01.md) mục 1) | Chữ | Đã chốt |
| Chỗ của công thức | Giữa thanh (mục 4) | Dòng riêng, luôn có | Đề xuất |
| **Bấm một lần vào ô giá** | **Mở ô để sửa** | **Chỉ chọn ô. Gõ số, bấm đúp, Enter hoặc F2 mới sửa** | **Đề xuất, phải thử với người nhập** |
| Tên bốn dòng | Nợ đầu tháng, Phát sinh, Khách trả, Còn nợ cuối T12/2026 | Nợ đầu kỳ, Phát sinh, Đã thu, Nợ cuối kỳ T12 | Theo chữ trong đề bài. Tổng quan và Nợ tháng đang ghi "tháng", muốn đổi thì đổi cả ba màn |
| Nút Làm mới booking | Trên thanh bảng | Menu trái | Đã chốt hướng ở [SK-PHASE-00B](../../docs/decisions/sk-phase-00b.md) |

## 6. Giới hạn

- Các mục bảng giá, cấu hình VAT, lịch sử, chứng từ, debit note, thêm cột phí chỉ có tên trong menu. Bấm vào thì bản thử nói là ngoài phạm vi.
- Chưa dựng nhóm booking chưa vào sổ, ô nhập chuyến mới, và dán nhiều giá từ Excel. Ba việc này web đang có, nên phải đưa vào trước khi code.
- Chọn nhiều dòng vẫn dùng ô tích, thêm Shift để chọn một dải. Q19 còn mở.
- Trên điện thoại chỉ xem chuyến và ghi phiếu thu, chưa sửa giá.
- Máy đã kiểm 80 điều về thao tác và đều đạt. Chưa có người nhập nào dùng thử.
