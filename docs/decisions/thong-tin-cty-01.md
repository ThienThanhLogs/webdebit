# THONG-TIN-CTY-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Web có tab **Thông tin cty**, chỉ xem, lấy dữ liệu từ Google Sheet "thông tin khách hàng" của công ty (tab `THÔNG TIN CTY`: shipper, thông tin xuất hóa đơn, ngân hàng của khách; tab `TÀI KHOẢN USD`: các tài khoản nhận tiền). Hộp debit note mẫu v4 chọn khách và tài khoản nhận tiền từ danh bạ này. Spec: [`specs/v7-thong-tin-cty.md`](../../specs/v7-thong-tin-cty.md).

1. **Sheet là nơi sửa duy nhất.** Một job trên `hao` (`webdebit-company-info.timer`, mỗi giờ, user `v7app`, tài khoản dịch vụ chỉ đọc) đọc hai tab và ghi bản chụp ngoài repo; web chỉ đọc bản chụp. Mã Sheet chỉ nằm trong file biến môi trường trên `hao`. Người dùng không phải chủ Sheet gốc nên không chia sẻ được cho tài khoản dịch vụ; người dùng chọn (12/11/2026, "Tạo Sheet cầu") một Sheet cầu trong Drive của mình lấy hai tab bằng `IMPORTRANGE`, chia sẻ Viewer cho tài khoản dịch vụ, thay vì đặt tài khoản Gmail cá nhân lên `hao` (đọc được mọi Sheet của người dùng).
2. **Dữ liệu không đi qua repo hay chat**: repo public chỉ có code và dữ liệu giả.
3. **Debit note**: ô *Chọn từ Thông tin cty* nằm ở khối **Công ty phát hành (đầu trang)**: chọn một công ty thì đầu trang in tên, địa chỉ, MST, điện thoại, email tách từ bản shipper (tiếng Anh; trống thì bản xuất hóa đơn), bỏ dấu khi in; không chọn thì theo cấu hình máy chủ. BILL TO vẫn do người lập điền (người dùng sửa 12/11/2026: "thông tin cty phải thay cái này mới đúng, chứ k phải là chỗ bill to", kèm ảnh đầu trang HTH). Chọn tài khoản thì PAYMENT INFORMATION in theo tài khoản đó (ghi đè cấu hình máy chủ cho riêng chứng từ). ~~Không tự chọn tài khoản thay người lập; chưa chọn thì cảnh báo cần xác nhận.~~ Thay bởi [TAI-KHOAN-COT-E-01](tai-khoan-cot-e-01.md) (12/11/2026): chọn công ty đứng tên thì tự chọn tài khoản ở cột E cùng khối. Trình duyệt nhớ lựa chọn theo sổ.
4. Cột E của khối công ty khách (BILL TO) chỉ hiện ở tab, không in lên debit note. Cột E của công ty đứng tên là tài khoản nhận tiền ([TAI-KHOAN-COT-E-01](tai-khoan-cot-e-01.md)).
5. **Chữ gạch ngang trên Sheet gốc là không dùng nữa** (người dùng, chat 30/11/2026, chỉ các khối bị gạch: "bị gạch đi mà", "là bỏ"): web không hiện, debit note không chọn được. `IMPORTRANGE` chỉ chép chữ và tài khoản dịch vụ không đọc được Sheet gốc, nên người dùng chọn (30/11/2026, "Dùng Apps Script") thay vì nhờ chủ Sheet chia sẻ: một Apps Script gắn vào Sheet cầu, chạy bằng tài khoản của người dùng 15 phút một lần, ghi bản đã bỏ chữ gạch sang các tab `WEB …`; job đọc các tab đó và không dùng bản quá 2 giờ. Người dùng tự bấm cấp quyền cho script (Google cấp quyền xem và sửa Google Sheets của tài khoản; script chỉ đọc Sheet gốc và ghi Sheet cầu).
6. **Danh sách khách thu gọn** (người dùng, chat 19/12/2026: "Làm luôn" cho bảng Bây giờ / Nên là của Claude): mỗi khách còn tên (tối đa hai dòng), tên trên hóa đơn, MST và nút *Chép hóa đơn*; bấm mới bung đủ ba khối và dòng trên Sheet; tìm còn một khách thì bung sẵn. Trước đó 60 khách kéo trang dài hơn 40 màn hình ở 1265×560.

## Ngày / nguồn

12/11/2026, chat: người dùng cần danh sách khách và thông tin ngân hàng để chọn khi xuất debit note mà không lộ thông tin; đề xuất dùng runner đọc Sheet, gửi link Sheet, chọn "Cả hai" (khách từ `THÔNG TIN CTY`, tài khoản từ `TÀI KHOẢN USD`) và "Một ô nhiều dòng" cho cột hóa đơn, rồi đề xuất tab Thông tin cty trên web và "Làm đi". Cách đọc, giờ chạy, cảnh báo khi chưa chọn tài khoản do Claude chọn theo [`CLAUDE-ALL-01`](claude-all-01.md).

## Hiệu lực và giới hạn

ĐÃ CHỐT. Code theo PR; job cần cài tay trên `hao` theo [runbook](../v7-deploy-runbook.md#thông-tin-cty-thong-tin-cty-01--timer-webdebit-company-info) và Sheet phải chia sẻ Viewer cho tài khoản dịch vụ. Địa chỉ HTH: cấu hình cũ khác khối tài khoản trên Sheet; người dùng chốt theo Sheet (chat 12/11/2026, "Theo Sheet"). Từ 9/12/2026 tên, địa chỉ, email công ty không ghi trong repo nữa mà nằm trong file cấu hình riêng trên `hao` (`WEBDEBIT_DEBIT_NOTE_CONFIG`, nhóm `company`), mẫu v3 cũng điền sẵn bên phát hành HTH từ đó. Còn lại: Sheet sửa xong chậm tối đa khoảng 15 phút cộng một giờ mới lên web (nút Làm mới đọc bản chép gần nhất). Mất quyền xem Sheet gốc hoặc script ngừng chạy thì web giữ bản cũ và ghi giờ cũ.
