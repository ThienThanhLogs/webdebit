<!-- du-lieu-gia: 1.485.250.000 -->
# 18 · Ba bố cục cho Sổ khách

Phase 03, ngày 19/12/2026. Xem cùng [bản bấm thử](19-layout-comparison.html) và [số đo](20-layout-evaluation.md). Hướng nhìn là D, đã chốt ở [SK-PHASE-02](../../docs/decisions/sk-phase-02.md).

**Đã chọn cùng ngày:** khung của L1, thêm cách gập của L3 và bảng phân bổ của L2, thành L4 ở [Phase 03B](../phase-03b-so-khach/22-design-decisions.md) ([SK-PHASE-03](../../docs/decisions/sk-phase-03.md)). Chưa đổi code, CSS hay dữ liệu của web.

## 1. Ba bố cục khác nhau ở đâu

| | L1 Ledger-first | L2 Financial Summary-first | L3 Adaptive Workspace |
|---|---|---|---|
| Câu hỏi được trả lời trước | Chuyến nào, bao nhiêu tiền | Khách nợ bao nhiêu, của kỳ nào | Tùy lúc: kỳ cũ thì nợ, kỳ đang nhập thì chuyến |
| Phép cộng bốn dòng | Chân sổ, ghim đáy, thẳng cột Thành tiền | Đầu màn, cạnh số nợ hiện tại | Dải giữa tháng và bảng, mở hoặc gập |
| Phiếu thu | Chân sổ, bên trái phép cộng | Bảng có cột là các tháng, phiếu trừ vào cột nào thấy ngay cột đó | Ô giữa của dải |
| Dải tháng | Màn rộng: chung hàng với tên khách | Chính là đầu cột của bảng phiếu thu | Hàng riêng |
| Cái gì cuộn | Chỉ bảng chuyến | Cả màn, đầu bảng dính lại | Chỉ bảng chuyến |

```
L1                        L2                        L3
khách  nợ  tháng  lệnh    khách                     khách  nợ
+----------------------+  +---------+------------+  tháng
|                      |  | nợ      | T09 T10 T11|  +------+-------+------+
|   bảng chuyến        |  | + − =   | phiếu thu  |  | + − =| phiếu | cần  |
|                      |  +---------+------------+  +------+-------+------+
+----------------------+  | bảng chuyến          |  | bảng chuyến         |
| phiếu thu   | + − =  |  |                      |  |                     |
+----------------------+  +----------------------+  +---------------------+
```

**Luật mở và gập của L3.** Vừa màn, hoặc mở ra vẫn thấy từ 12 chuyến: mở hết. Không vừa, đang xem kỳ mới nhất: gập. Không vừa, đang xem kỳ cũ: mở phép cộng. Chỉ tính lại khi mở sổ, đổi tháng, đổi khổ màn. Đang gõ hay đang chọn dòng thì đứng yên. Người dùng tự mở hoặc gập thì theo người dùng.

## 2. Sáu điểm D01–D06 đã xử lý thế nào

| | Cách làm |
|---|---|
| **D01** khoảng trống ở 1920 | L1 gộp đầu sổ và dải tháng thành một hàng. L2 dùng chỗ trống bên phải cho phiếu theo kỳ. L3 thêm ô Cần xử lý |
| **D02** nhãn dài | "Thiếu giá 2", "Thiếu cước 1", "Phí cần xem 1", "Chuyến · 16", "Phiếu thu · 2" |
| **D03** điện thoại | Ba cảnh báo nằm một dòng 44px thay cho 134px. Cả ba đều ảnh hưởng số tiền nên hiện hết, không giấu sau nút mở rộng |
| **D04** số tạm tính | Chữ "tạm tính" đứng ngay cạnh số, không nằm trong chú thích rê chuột. Có ở Thành tiền, Phát sinh, Nợ đầu tháng, Còn nợ cuối, Còn nợ hiện tại. Số tạm tính nét thường, số chắc nét đậm. Chuyến thiếu giá hiện "—" |
| **D05** thanh công cụ | Chỉ còn Đối soát, Chi tiết, Cột, Debit note. Bảng giá và VAT vào menu ⋯ của sổ. Điều chỉnh tháng vào ⋯ của dòng Cộng. Làm mới booking lên menu trái vì là lệnh của mọi sổ |
| **D06** chia cột | Tiền, số container, ngày, tuyến không bao giờ bị cắt. Thiếu chỗ thì lần lượt: ẩn cột phí trống, tên cột hai dòng, ngày bỏ năm, bớt lề, thu Hãng tàu rồi Shipper, cuối cùng mới kéo ngang. Kéo ngang thì mép bảng luôn rơi đúng ranh cột, không che nửa con số |

Một ví dụ cho D04: sổ 16 chuyến đang nợ 1.485.250.000. Thiếu giá 2 chuyến làm số này **thấp hơn** thật, thiếu cước 1 chuyến làm nó **cao hơn** thật, một khoản phí chưa cộng vào. Vì vậy cả dòng nợ ghi "tạm tính".

## 3. Cần Product Owner biết trước khi chọn

1. **"Chờ duyệt phí" đổi thành "Phí cần xem".** Ở HTH, "duyệt" là việc của chuyến chờ duyệt. Phụ phí thì câu hỏi là Tính, Không tính hay Giữ như sổ.
2. **Thanh công cụ có chữ.** Khác với [THANH-CHUYEN-01](../../docs/decisions/thanh-chuyen-01.md) mục 1 (nút chỉ là hình, chốt cùng ngày 19/12/2026). D05 nói thanh này giống một tập hợp icon nên bản thử dùng chữ.
3. **L1 đổi thứ tự phép cộng:** Phát sinh, cộng Nợ đầu tháng, trừ Khách trả, bằng Còn nợ cuối. Phát sinh lên đầu vì nó chính là dòng tổng của bảng.
4. **Tên cột hai dòng và ngày bỏ năm** ở màn hẹp là đề xuất mới.

## 4. Giữ nguyên và chưa dựng

Giữ: bảng đủ chiều ngang, không thêm sidebar, dải tháng, nhập bằng bàn phím, Thành tiền luôn thấy, dòng 35px, ô tích chọn dòng (Q19 còn mở).

Chưa dựng: công thức của ô đang chọn, nhóm booking chưa vào sổ, khung chi tiết chuyến trên điện thoại, hộp debit note, ô tìm khách, đổi năm. Bấm vào thì bản thử nói là chưa dựng.
