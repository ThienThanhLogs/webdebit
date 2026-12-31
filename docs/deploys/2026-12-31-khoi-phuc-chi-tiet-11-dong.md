# Ghi dữ liệu một lần: khôi phục chi tiết 11 dòng sổ gốc (31/12/2026)

**ĐÃ GHI trên `hao` từ 23:22:00 tới 23:22:54 giờ VN ngày 31/12/2026, ĐÃ KIỂM CHỨNG.** Người dùng duyệt qua chat cùng ngày: đúng 11 dòng ở sổ 85 và 107, theo kế hoạch bản 3 và ba file đã review, gồm ghi DB trực tiếp cho 6 dòng sổ 107. Quyết định: [`PHU-PHI-BU-01`](../decisions/phu-phi-bu-01.md), phần sửa đổi 31/12/2026. Thẻ v462, **vẫn mở**.

| Mục | Sổ 85 | Sổ 107 |
| --- | --- | --- |
| Số dòng, tháng | 5 dòng, tháng 9/2026 | 6 dòng, tháng 7/2026 |
| Đổi gì | Thêm mỗi dòng một khoản Giảm trừ theo Sheet gốc; đơn giá giữ nguyên | Trả lại đơn giá theo Sheet gốc, thêm mỗi dòng một khoản Khác |
| Cách ghi | Lệnh có sẵn `rewrite_trip_fees` | Ghi DB trực tiếp: chưa có lệnh nào đổi đơn giá mà giữ Thành tiền |
| Phiên bản sổ | 32 → 39 | 249 → 261 |
| Mục Lịch sử mới | 7: 5 sửa phụ phí, 1 mở và 1 khóa lại tháng | 12: 6 sửa giá, 6 sửa phụ phí |

Tổng cộng 19 mục Lịch sử, người làm `claude`. Không đổi mã, schema hay release (`5b921e3`). Sau ghi, cả 11 dòng có đơn giá + phụ phí bằng Thành tiền.

## Ai làm gì

- **Phiên lập kế hoạch v462:** đối chiếu Sheet gốc, viết kế hoạch và script, diễn tập trên bản sao. Không ghi gì lên `hao`. Sau khi ghi xong, phiên này kiểm lại bằng truy vấn chỉ đọc của mình.
- **Phiên review:** review độc lập kế hoạch và script, rồi thực thi lượt ghi và tự kiểm sau ghi.

Vì phiên review vừa ghi vừa tự kiểm, bảng dưới tách hai nguồn. Lượt kiểm của phiên lập kế hoạch cũng có giới hạn: nó so DB với kế hoạch do chính phiên đó viết, còn bản thân kế hoạch thì phiên review đã đọc.

## Trước khi ghi (phiên review thực hiện và báo)

1. Backup mới, phục hồi thử vào DB tạm: khớp, 42 bảng, 263 sổ. Đã xóa DB tạm.
2. Mã băm của ba file trên `hao` trùng bản đã review.
3. Chạy chỉ đọc, rồi chạy thử trên DB thật và tự hủy: phiên bản vẫn 85=32, 107=249.
4. Diễn tập ghi thật trên DB phục hồi, đối chiếu từng đơn giá và từng khoản phí: 11/11 dòng khớp. Đưa thử 8 kiểu sai cố ý, kể cả hai sai lệch bù trừ nhau: bộ kiểm bắt đủ 8.
5. Ngay trước khi ghi: kiểm lại phiên bản, release và việc đang chạy, không có gì đổi.

## Kiểm sau ghi

| Bất biến hoặc kết quả | Phiên review tự kiểm | Phiên lập kế hoạch tự kiểm lại (chỉ đọc) |
| --- | --- | --- |
| Từng đơn giá, từng khoản phí của 11 dòng khớp kế hoạch | Đạt 11/11 | Đạt 11/11 |
| Phiên bản mới 85=39, 107=261; 19 mục Lịch sử | Đạt | Đạt |
| Thành tiền, nợ từng tháng, tổng nợ, phiếu thu và phân bổ, VAT đang lưu không đổi | Đạt ở cả 263 sổ | Đạt ở sổ 85 và 107 |
| Dòng khác trong sổ 85 và 107 không đổi | Đạt | Đạt |
| Sổ 14 không đổi, vẫn phiên bản 75 | Đạt | Đạt |
| 172 dòng chưa có giá: không dòng nào bị ghi, đơn giá vẫn trống, Thành tiền như cũ | Đạt | Đạt 172/172 |
| Checker sau triển khai 10/10, lưới an toàn không lỗi, `healthz` 200 | Đạt | Không kiểm lại, nhận báo cáo |
| Lịch sử đọc được trên web thật | Đạt | Không kiểm lại, nhận báo cáo |
| Debit note và file Excel trên web thật | Đạt | Không kiểm lại trên web thật; trước đó đã so trước/sau trên bản sao |

### Kiểm bổ sung ngày 1/1/2027 (phiên review, chỉ đọc)

Phiên đã ghi tự làm hai lượt này, nên đây không phải kiểm độc lập. Không chạy lại thao tác khôi phục.

- **Nhật ký API** từ trước lúc backup tới lúc kiểm: không có dòng lỗi. Cùng cách tìm đó thấy lỗi ở 24 giờ trước, nên bộ lọc có bắt được lỗi.
- **So cả 263 sổ với bản chụp ngay trước khi ghi:** chỉ khác 11 dòng đã duyệt, phiên bản và mục Lịch sử của sổ 85 và 107, cộng một thay đổi theo lịch ở mọi sổ: tháng hiện tại chuyển từ 12/2026 sang 1/2027. Không có mục Lịch sử nào mới ở bất kỳ sổ nào sau lượt ghi; tháng 9 sổ 85 đang khóa.

## Debit note: thay đổi đúng dự kiến

Debit note không lưu gì vào sổ. VAT trên tờ chỉ tính lúc xuất, khi người xuất chọn; mặc định là "Không VAT".

- **Sổ 85, tháng 9:** cả sổ, một kho và nhóm chưa ghi kho trước bị chặn vì dòng lệch, nay xuất được. Tổng tiền và VAT ở mọi lựa chọn không đổi.
- **Sổ 85, nhiều tháng:** có **hai** khoảng từ bị chặn thành xuất được: tháng 9–10 và tháng 9–11. *Đính chính:* tài liệu chuẩn bị (giữ riêng) ghi bốn khoảng là sai. Hai mục thừa: một là riêng tháng 9, không phải nhiều tháng; một kéo tới tháng 12, tháng đó sổ không có chuyến nên web không cho chọn.
- **Sổ 107, tháng 7, một kho có 2 dòng vừa khôi phục:** trước bị chặn, nay xuất được. Tổng không VAT không đổi. VAT tính trên cả dòng không đổi. **VAT tính trên đơn giá thì tăng**, vì đơn giá đã đúng theo Sheet gốc; trước đó cơ sở tính thấp hơn thực tế.
- **Sổ 107, cả tháng 7:** vẫn bị chặn như dự kiến, vì còn 25 dòng khác chưa có giá.

## Hoàn tác

Script có lượt hoàn tác riêng từng sổ, cũng ghi Lịch sử và cũng giữ Thành tiền; đã diễn tập trên bản sao. Nó từ chối nếu dòng đã bị sửa hoặc sổ đã bật VAT sau lượt ghi. Bản sao lưu, script và bằng chứng chi tiết giữ riêng, ngoài Git.

## CÒN MỞ ở v462

1. **3 dòng sổ 14** vẫn lệch: người dùng chưa chọn cách hiện đơn giá.
2. **Sửa đơn giá ở dòng sổ gốc đã có giá:** đã chốt qua chat, chưa sửa mã. Thành tiền mới = Thành tiền cũ + (đơn giá mới − đơn giá cũ), giữ phần chênh cũ, không tự tạo khoản phí để giải thích phần chênh. Web hiện vẫn tính lại Thành tiền mà không hỏi.
3. **Sửa phụ phí ở dòng sổ gốc:** đã chốt nguyên tắc: tiền phải thu thêm thì Thành tiền đổi đúng phần tăng giảm; bổ sung chi tiết cho tiền đã nằm trong Thành tiền thì Thành tiền giữ nguyên. Chưa chốt cách người nhập phân biệt hai việc này; máy không được đoán từ số tiền.
4. **Đơn giá đang trống và xóa đơn giá:** mới chốt trống không phải 0. Quy tắc cho Thành tiền chưa chốt.
5. Khi sửa mã phải kiểm cả đường nhập tay lẫn đường ghi giá từ Sheet.
6. **172 dòng chưa có giá** đã phân loại, chưa quyết định xử lý. Không tự điền giá.
