# SOAT-TIEN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sau lượt soát logic tiền 5/12/2026, người dùng chốt bốn điểm theo hướng Claude nêu:

1. **Trần tiền một dòng.** Máy chủ từ chối một số tiền người dùng gửi lên vượt một nghìn tỷ đồng (10^12, mỗi chiều âm dương): đơn giá, phụ phí, phiếu thu, điều chỉnh, cấn trừ và giá trong bảng giá. Báo riêng mã `VND_TOO_LARGE` (422), không ghi gì. Trước đó cổng API chỉ chặn ở trần kiểu số của DB; một đơn giá sát trần được nhận rồi làm phép cộng tràn ở mọi lượt đọc sổ đó và ở Tổng quan cả công ty.
2. **Ghi lại khoản phụ phí làm tiền tháng đổi thì phân bổ lại ngay.** Lệnh `rewrite_trip_fees` (tách phụ phí theo PS) giữ nguyên tổng khoản, nhưng ở sổ VAT cả dòng ([`VAT-SO-01`](vat-so-01.md)) chuyển khoản sang hoặc khỏi loại miễn VAT làm VAT, tức tiền tính nợ của tháng, đổi. Khi đó lệnh phân bổ lại các phiếu chưa hủy theo nợ cũ trước ngay trong chính lệnh, như mọi lệnh đổi tiền tháng. Tiền không đổi thì không phân bổ lại, như trước.
3. **`overpayment_vnd` của lệnh ghi phiếu thu giữ nguyên cách tính.** Số này là phần dư của cả sổ do phiếu vừa ghi tạo ra, tính trước bước phân bổ lại. Khi phiếu mới có ngày cũ hơn phiếu đã có, sau phân bổ lại dòng ứng trước có thể nằm ở phiếu kia; tổng dư của khách vẫn đúng bằng số đã báo. Không đổi code.
4. **Ghi phiếu mới cũng phân bổ lại các phiếu cũ.** Câu quy tắc được sửa cho đúng code: mọi lệnh làm tiền tháng hoặc tập phiếu đổi (nhận, sửa, xóa chuyến; sửa giá; phụ phí; điều chỉnh; kết luận CHỜ KIỂM; bật tắt VAT; cấn trừ; ghi phiếu mới; đổi ngày phiếu) đều phân bổ lại mọi phiếu chưa hủy theo nợ cũ trước, xếp theo ngày phiếu rồi mã phiếu. Riêng lệnh hủy phiếu không phân bổ lại phiếu khác; các phiếu còn lại được xếp lại ở lệnh tiền kế tiếp. Không đổi code.

## Thay thế

- Vế "phân bổ lại chạy khi điều chỉnh, sửa giá, dán lô hoặc đổi ngày phiếu" của [`V7-SO`](v7-so.md) trong `docs/business-rules.md` và `AGENTS.md`: danh sách đó thiếu, thay bằng điểm 4.
- Vế "không phân bổ lại" của [spec tách phụ phí theo PS](../../specs/v7-phu-phi-tu-ps.md) và ghi chú đầu migration [`MAY-PS-01`](may-ps-01.md): thay bằng điểm 2.

## Vì sao

Lượt soát tái hiện được trên PostgreSQL dùng một lần, dữ liệu bịa: (1) một ô gõ nhầm làm cả công ty mất màn Tổng quan, và màn Sổ khách không mở được sổ để sửa; (2) dòng phân bổ của phiếu vượt tiền tháng cho tới lệnh tiền kế tiếp, tổng nợ khách vẫn đúng nhưng nợ từng tháng lệch trong khoảng đó. Điểm 3 và 4 là tài liệu lệch code, không có số sai.

## Ngày / nguồn

6/12/2026, chat. Claude trình bốn mục kèm các hướng; người dùng: "Làm theo hướng đó". Con số trần một nghìn tỷ là Claude đặt, người dùng nhận cùng câu đó.

## Hiệu lực và giới hạn

ĐÃ CHỐT. Điểm 1 chỉ đổi code app (`web/v7_api_validate.py`, hằng `MAX_LINE_VND`); kiểm bằng `tests/test_v7_tran_tien_mot_dong.py`. Trần đặt ở cổng API của Sổ khách: hàm SQL vẫn chỉ chặn ở trần kiểu số, nên lệnh gọi thẳng DB và các đường đọc số từ Sheet sổ nợ (đã thôi dùng từ 1/12/2026 theo [`WEB-CHINH-01`](web-chinh-01.md)) không qua trần này; module Đội xe có kiểm riêng, không đổi. Điểm 2 đổi một hàm SQL bằng migration `2026-12-06-v7-ps-phan-bo-lai.sql`, kiểm bằng ca `VAT-SO.03` (tiền đổi thì phân bổ lại) và `PS-FEE.01` (tiền không đổi thì không) của harness PostgreSQL; ĐÃ TRIỂN KHAI trên `hao` 6/12/2026 cùng điểm 1 ([nhật ký](../deploys/2026-12-06-ps-phan-bo-lai.md)); chưa sổ thật nào bật VAT cả dòng nên nhánh phân bổ lại mới kiểm bằng dữ liệu giả.
