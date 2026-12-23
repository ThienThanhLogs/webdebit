# TEN-MAT-HANG-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt (8/12/2026, chat, "Chốt, làm A + B"): **máy không làm mất chuyến khi booking đổi tên chủ hàng, và một tên chủ hàng được dẫn vào nhiều sổ theo mặt hàng, người dạy máy bằng một lần bấm.** Hai phần:

- **A. Booking đổi tên chủ hàng thì giữ chuyến ở sổ cũ.** Chuyến web máy lấy từ booking không còn bị coi là "booking không còn dòng" ([`MAY-XOA-CHUYEN-01`](may-xoa-chuyen-01.md)) khi booking vẫn còn dòng cùng container (cùng số booking hoặc lệch không quá 3 ngày), dù dòng đó nay gắn sang sổ khác mà máy **không** tự đưa vào sổ đó (mặt hàng khác sổ, chưa ghi mặt hàng, sổ đường bộ), hay dòng đó thiếu thông tin (ô chủ hàng trống). Chỉ khi sổ khác nhận chắc (mặt hàng khớp, `COMMODITY_OK`) thì như cũ: xóa ở sổ cũ sau một giờ, máy dán vào sổ mới; từ 23/12/2026 chuyến cũ đã có tiền thì chờ người xóa trước.
- **B. Một tên nhiều sổ theo mặt hàng, gợi ý sổ theo dấu vân.**
  1. Một tên chủ hàng booking được gán cho nhiều sổ khi mọi sổ giữ tên đều có mặt hàng, không phải sổ đường bộ, và mặt hàng khác nhau từng đôi (thay mục 1 "một tên chỉ ứng một sổ" của [`KHACH-WEB-01`](khach-web-01.md)). Tên đang dẫn chuyến vào sổ khác (trùng tên sổ, bảng `WEB_GHEP_KHACH`, tên booking của sổ khác, máy nhận tên viết khác) vẫn gán được vào sổ khác mặt hàng.
  2. Máy chọn sổ: dòng booking biển mà sổ theo tên khác mặt hàng (hay tên dẫn tới nhiều sổ) thì máy xét mọi sổ tên đó dẫn tới; đúng một sổ cùng mặt hàng thì vào sổ đó (`COMMODITY_OK`, máy tự dán như mọi dòng khớp). Dòng đã khớp mặt hàng không đổi sổ. Dòng PS của chuyến theo cùng sổ.
  3. Việc cần làm: chuyến bị giữ vì mặt hàng khác sổ hiện tối đa ba sổ gợi ý, xếp theo dấu vân của sổ (tên, số khách, nơi đi, nơi đến, hãng tàu, shipper, nhà xe, mặt hàng của các chuyến đã vào sổ), kèm lý do. Người chọn sổ, bấm **"Vào sổ, nhớ tên"**: web gán tên chủ hàng cho sổ đó (một dòng Lịch sử như gán ở trang Khách); lượt máy sau chuyến vào sổ, và mọi chuyến sau cùng tên cùng mặt hàng tự vào.
  4. **Máy không tự đưa chuyến theo dấu vân.** Dấu vân chỉ để xếp gợi ý.

## Vì sao

Ca 7–8/12/2026: một khách có hai sổ (sầu riêng, chuối). Sáng 7/12 booking ghi tên khác cho bốn chuyến chuối, máy dán vào sổ chuối; trưa người giữ booking đổi tên chủ hàng thành mã khách, tên này chỉ dẫn vào sổ sầu riêng. Máy coi bốn chuyến ở sổ chuối là "booking không còn dòng", xóa sau một giờ, rồi giữ ba dòng ở sổ sầu riêng vì sai mặt hàng; một dòng ô chủ hàng trống. Không ai được báo. Sửa tạm ngày 8/12 bằng file tên khách trên `hao` ([nhật ký](../deploys/2026-12-08-ten-khach-343.md)); tên trong file đó không sửa được trên web.

Phép đo chỉ đọc trên `hao` ngày 8/12/2026: 5.648 chuyến biển web ↔ booking đã ghép, 130 sổ; đoán tháng 8–12 chỉ từ chuyến các tháng trước (1.503 chuyến):

| Máy đoán sổ bằng | Đúng ngay | Sổ đúng trong 3 gợi ý |
| --- | --- | --- |
| Tên chủ hàng | 94,8% | 95,1% |
| Dấu vân, giấu tên | 68,1% | 86,0% |
| Tên + dấu vân | 95,9% | 97,8% |

Nhóm máy đang kẹt (tên chưa từng vào đúng sổ, 45 dòng trong 5 tháng): theo tên đúng 0; tên + dấu vân đúng ngay 31, sổ đúng trong 3 gợi ý 38 (84%). Cho máy tự đưa khi chắc từ 99% thì 21 dòng sai 1 (~5%): quá cao cho sổ tiền, nên dấu vân chỉ gợi ý (mục B4). 100/490 booking từ 9/2026 có chuyến của hai chủ hàng trở lên, nên "cùng số booking là cùng khách" không dùng.

## Ngày / nguồn

8/12/2026, chat. Người dùng hỏi ý làm phần tên khách tốt hơn; Claude nêu ba điểm yếu, đề xuất A + B, đo dấu vân theo yêu cầu "chạy phép đo", người dùng chốt "Chốt, làm A + B". Mục A, B1–B4 là cách Claude đặt (ĐỀ XUẤT) trong hướng đã chốt.

## Hiệu lực và giới hạn

ĐÃ CHỐT hướng. Chi tiết ở [spec](../../specs/v7-ten-mat-hang.md). Đổi quy tắc tiền ở mục A (máy xóa ít chuyến hơn). Migration `2026-12-08-v7-ten-nhieu-so.sql`: bảng `booking_name` đổi khóa từ `name` sang `(name, customer_id)`, `set_booking_name` cho gán tên đã ở sổ khác khi khác mặt hàng. Không đổi tiền của lệnh nào, phân bổ, khóa tháng hay quyền. Chuyến bộ (`CONT_BO`) không đổi: tên ở hai sổ thì đường chuyến bộ bỏ tên đó như hai sổ trùng khóa hôm nay.

**ĐÃ TRIỂN KHAI trên `hao` 8/12/2026** (release `b314007b`, nhật ký [`deploys/2026-12-08-ten-nhieu-so.md`](../deploys/2026-12-08-ten-nhieu-so.md)): migration áp không dừng API, dấu vân tiền và bảng tên trùng trước/sau, checker OK. CÒN MỞ: người dùng chưa bấm "Vào sổ, nhớ tên" trên dữ liệu thật.
