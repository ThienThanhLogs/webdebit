# BO-THE-KHACH-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt: **bỏ ba thẻ Tình hình, Trao đổi, Hồ sơ của trang khách.** Trang khách chỉ còn Sổ, không còn thanh thẻ.

1. **Đường vào:** bấm tên khách ở Tổng quan, Công nợ theo tháng, Đòi nợ, Chat Zalo và link bot gửi đều mở thẳng Sổ. Link cũ còn `the=` vẫn mở Sổ, không báo lỗi.
2. **Xóa code, không ẩn:** hai file phần, ba file CSS, model Tình hình và test của chúng. Cần lại thì lấy từ Git (trước PR này).
3. **Giữ dữ liệu và đường ghi:** bảng `contact_mark`, `zalo_link` và API của chúng không đổi. Hứa trả, gắn group vẫn làm và xem ở trang Chat Zalo; bot vẫn trả lời được tình hình nợ và hứa trả.
4. **Đầu trang khách** còn tên khách (bấm để đổi khách), mặt hàng, nút ⋯.

Thay: phần bốn thẻ, K2 và K6 (chỗ gắn ở Hồ sơ) của [`TRANG-KHACH-01`](trang-khach-01.md); toàn bộ [`TINH-HINH-01`](tinh-hinh-01.md) và bố cục thẻ của [`HO-SO-01`](ho-so-01.md); hành vi 1 của [`TUONG-TAC-01`](tuong-tac-01.md); điểm 2 của [`DASH-05`](dash-05.md) (bấm tên nay mở Sổ); mục 2 của [`DIEN-THOAI-SEP-01`](dien-thoai-sep-01.md); chỗ hiện ở trang khách của [`KHACH-MOI-01`](khach-moi-01.md); vế "nối vào thẻ Trao đổi" của [`ZALO-GROUP-01`](zalo-group-01.md).

## Ngày / nguồn

17/12/2026, chat. Người dùng nói ba màn này không ai dùng. Claude kiểm chỉ đọc trên `hao`: từ 1/11/2026 tới nay chỉ có 1 hứa trả và 1 lần gắn group, đều ghi đúng ngày mở tính năng; sáu nút của Hồ sơ chỉ báo "chưa lưu được". Người vào ba thẻ chủ yếu vì link từ trang khác đưa tới. Web không ghi lượt xem từng thẻ, nên không đếm được số lần mở. Claude đề xuất bỏ cả ba và hỏi có giữ Tình hình cho sếp không; người dùng trả lời "Bỏ cả ba".

## Cái mất

- Hình 12 tháng của một khách và phần quá hạn chia theo từng tháng. Thay bằng: thanh tháng của Sổ (nợ cuối từng tháng), cột quá hạn, trả gần nhất, chuyến gần nhất ở Tổng quan, và Công nợ theo tháng.
- Dòng thời gian trao đổi của một khách. Tin và dấu vẫn ở Chat Zalo.

## Hiệu lực và giới hạn

ĐÃ CHỐT. Chỉ đổi trang và link của bot; không có migration, không đổi số tiền, phân bổ hay quyền ghi. Triển khai tự động khi merge qua `Deploy hao`.

Bốn quy tắc hạng khách, tín dụng, hạn mức của `HO-SO-01` chưa từng code và nay không có chỗ hiện; muốn làm thì chốt lại chỗ đặt.
