# PHU-PHI-BU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt: **dòng sổ gốc có Thành tiền khác đơn giá + phụ phí vì tiền nằm ở cột không tiêu đề trên tab Sheet thì bù phần thiếu vào phụ phí, Thành tiền giữ nguyên.**

- **Dòng được bù:** chỉ khi TOTAL trên Sheet bằng đúng đơn giá + mọi ô tiền bên trái cột giá, tới từng đồng. Dòng khác để người xem.
- **Cách ghi:** phần thiếu thành một khoản **Khác** (âm thì **Giảm trừ**), đúng [`PHU-PHI-01`](phu-phi-01.md) (8): cột phí trên tab không có nghĩa cố định. Khoản ghi chú "Theo TOTAL Sheet: cột không tiêu đề".
- **"Phụ phí ban đầu" trên dòng được bù đổi thành Khác:** lệnh ghi không nhận lại loại này. Cùng nhóm chưa phân loại nên máy PS vẫn tách được ([`MAY-PS-01`](may-ps-01.md)).
- **Không đổi tiền:** TOTAL, số dư và phân bổ phiếu thu giữ nguyên, không sinh dòng điều chỉnh. Sheet không bị đụng tới.
- **Tháng khóa:** mở, ghi, khóa lại như [`MAY-KHOA-01`](may-khoa-01.md); tháng người đang mở giữ nguyên.

## Sửa đổi 31/12/2026: 11 trong 14 dòng còn lại

Người dùng chốt: **11 dòng ở sổ 85 và 107 được khôi phục chi tiết theo Sheet gốc, Thành tiền giữ nguyên.** Áp dụng một lần cho đúng 11 dòng này, không thành quy tắc cho dòng khác.

- **Căn cứ từng dòng:** đơn giá và khoản phí lấy từ ô trên Sheet gốc, cộng lại bằng đúng Thành tiền. Không tạo khoản bù chỉ để cộng cho khớp.
- **Sổ 85, 5 dòng:** thêm khoản Giảm trừ bằng lệnh có sẵn như đợt 6/11; đơn giá không đổi.
- **Sổ 107, 6 dòng:** đơn giá đang lưu cũng sai, nên trả lại đơn giá và thêm khoản Khác. Chưa có lệnh nào đổi đơn giá mà giữ Thành tiền, nên người dùng cho **ghi DB trực tiếp** riêng 6 dòng này, có Lịch sử, kiểm phiên bản và hoàn tác được.
- **Không đổi:** Thành tiền, nợ, VAT đang lưu, phiếu thu và phân bổ của mọi sổ.

## Vì sao

Bộ nạp chỉ đọc cột có tiêu đề "OTHER FEE"/"PHU PHI". Cột không tiêu đề không vào phụ phí, trong khi Thành tiền lấy thẳng ô TOTAL. Hậu quả: bảng sổ cộng không ra, debit note bị chặn vì lệch, và sửa một khoản phí trên dòng đó sẽ làm Thành tiền tính lại thiếu phần này, tức giảm nợ nhầm.

Dòng mới không bị vì `sheet_fee` đã lấy phụ phí = TOTAL − đơn giá (`GIA-NGUON-01`), nên chỉ cần bù một lần cho dòng nạp cũ, không đổi bộ nạp.

## Người chốt, thời điểm, phạm vi

Người dùng, chat 4/11/2026: "Có, bù 293 dòng", sau khi Claude báo đo trên `hao` (chỉ đọc): 307 dòng lệch, 293 dòng giải thích được, 14 dòng chưa rõ. Phạm vi: dòng sổ gốc đã nạp, một lần, bằng `tools/v7_fill_fee_gap.py`.

Sửa đổi 31/12/2026: người dùng, chat, duyệt "đúng 11 dòng ở sổ 85 và 107 theo kế hoạch v3 và ba checksum đã review, bao gồm ghi DB trực tiếp cho 6 dòng sổ 107", sau khi xem bảng đối chiếu từng dòng, kết quả diễn tập và review độc lập.

## Trạng thái

ĐÃ CHỐT; ĐÃ TRIỂN KHAI trên `hao` 6/11/2026: 295 dòng ở 42 sổ, số dư không đổi ([nhật ký](../deploys/2026-11-06-bu-phu-phi.md)). Đợt đó để lại 14 dòng ở 3 sổ chưa rõ nguyên nhân.

Sửa đổi 31/12/2026: ĐÃ TRIỂN KHAI trên `hao` và ĐÃ KIỂM CHỨNG cùng ngày: 11 dòng ở sổ 85 và 107 ([nhật ký](../deploys/2026-12-31-khoi-phuc-chi-tiet-11-dong.md)). CÒN MỞ: 3 dòng ở sổ 14, chờ người dùng chọn cách hiện đơn giá. Quy tắc sửa giá và phụ phí ở dòng sổ gốc theo thẻ v462, chưa đóng.
