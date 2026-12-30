# BAO-THIEU-PHI-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Màn **Việc cần làm** hiện một dòng chữ cho mỗi chuyến có thể thiếu phí, nằm trong thẻ sổ còn việc, ngay trên bảng: thiếu khoản gì, khách, container, ngày. Chỉ để biết: không nút, không thêm cột, không cộng vào số trên menu. Nhập phí xong thì dòng tự hết; không thiếu gì thì không hiện gì.

1. **Bảo hiểm:** có giấy bảo hiểm Zalo mà chuyến chưa có khoản Bảo hiểm. Sổ không thu bảo hiểm (`NO_CHARGE_BOOKS`) không báo. Số giấy đang nằm ở khoản Khác thì coi là đã vào sổ. Giấy chưa tìm ra chuyến thì ghi "Chưa thấy chuyến".
2. **Khoản khác:** chuyến web đã có giá mà thiếu khoản sổ đó thường thu. Chuyến chưa có giá không báo, vì giá thường gõ cuối tháng. Chuyến ghi rời Health cert hay Kiểm định không bị coi là thiếu Health + KĐ.

**Chỗ Claude tự chọn, đổi lại được:**

- Giấy không khớp booking thì tìm chuyến cùng container gần ngày tàu chạy nhất (trước 14 ngày tới sau 3 ngày). Một chuyến trong khoảng đó đã có đúng số giấy thì coi là đã thu, để không nhắc thu trùng ở chuyến khác. Chỉ để nhắc; job tự ghi phí vẫn đòi khớp booking ([BAO-HIEM-ZALO-01](bao-hiem-zalo-01.md)).
- "Thường thu" là có ở ít nhất 9/10 số chuyến có giá liền trước (tối đa 10, tối thiểu 5 chuyến).
- Màn không có nút tắt, nên mục 2 và giấy chưa có chuyến chỉ báo trong tháng này và tháng trước. Giấy đã thấy chuyến thì báo tới khi sổ có phí.
- Giấy không đọc được ngày thì chỉ báo khi container đã có chuyến và không chuyến nào của container trong 120 ngày có Bảo hiểm.
- Không đọc được giấy thì nói "Chưa đọc được giấy bảo hiểm", để im lặng không bị hiểu là không thiếu.

## Ngày / nguồn

30/12/2026, người dùng, chat. Một chuyến có giấy mà sổ thiếu phí Bảo hiểm vì số booking trên giấy lệch một chữ số, không màn nào báo. Người dùng: "mình nghĩ các thiếu sót như vậy khá nghiêm trọng". Hai bản đầu (thêm cột; bảng riêng có nút) bị bỏ: "ko hiệu quả và khó nhìn", "mình chỉ cần biết thôi". Người dùng chọn chỗ đặt "Màn Việc cần làm", xem hình bản một dòng chữ, được báo điểm yếu là không có nút tắt, rồi nói "Làm như hình".

## Hiệu lực và giới hạn

ĐÃ CHỐT 30/12/2026. Chỉ đọc: không đổi số tiền, luật ghi phí, quyền hay DB. Những ca im lặng đã biết: giấy chưa từng gửi vào Zalo; giấy không đọc được số container; quên cùng một khoản ở nhiều chuyến liền nhau thì hai chuyến đầu hiện trước, nhập xong mới hiện chuyến kế. Giấy không đọc được ngày mà container có hai chuyến cùng chưa có Bảo hiểm thì báo ở chuyến mới hơn. Khoản thường thu mà gõ vào ô Khác thì vẫn báo, tới khi đổi đúng loại phí. Mã ở `web/v7_missing_fees.py`.

- [ ] Kiểm lại 2027-01-13: đếm số dòng đang hiện, bao nhiêu dòng đã hết vì có người nhập phí và bao nhiêu là nhắc nhầm; nhắc nhầm nhiều hơn đúng thì siết mức "thường thu" hoặc bỏ mục 2.
