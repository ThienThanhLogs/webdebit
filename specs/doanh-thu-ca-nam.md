# Doanh thu cả năm

Trạng thái: ĐÃ CHỐT bố cục (người dùng, 30/12/2026, "Bản B") và cách tính doanh thu theo Phát sinh, giữ cả tiền ghi hai lần (cùng ngày, chọn "A"); các định nghĩa còn lại là ĐỀ XUẤT. Quyết định: [`DOANH-THU-01`](../docs/decisions/doanh-thu-01.md).

## Bài toán

Quản lý muốn xem tình hình cả năm: tháng nào nhiều, loại hàng nào, đường nào, khách nào chiếm bao nhiêu. Hiện phải nhờ kéo số ra một file Excel. Tổng quan và Báo cáo tháng chỉ trả lời cho một tháng và không chia theo loại hàng.

## Đầu ra

Trang `/doanh-thu.html`, chỉ quản lý, chỉ xem. Một bảng × 12 tháng theo [`DOANH-THU-01`](../docs/decisions/doanh-thu-01.md).

## Định nghĩa và nguồn từng con số

| Trên màn | Là gì | Nguồn |
| --- | --- | --- |
| Hàng Tổng, Doanh thu cả năm | Phát sinh của mọi sổ trong tháng, gồm phụ phí và VAT, theo tháng nợ. Gồm cả sổ đã lưu trữ; Tổng quan và Báo cáo tháng bỏ sổ lưu trữ | `charges_vnd` từng tháng của `get_ledger` |
| Ô của một loại hàng, đường, khách | Tiền của các chuyến thuộc loại đó: chuyến web lấy `amount_vnd`, dòng sổ gốc lấy `counted_vnd` + `vat_vnd` | `get_ledger` |
| Khoản không theo cont | Hàng Tổng trừ tiền đã nằm ở các chuyến: dòng "VAT", "THUE", dòng trống số cont, điều chỉnh cả tháng. Có thể âm | phép trừ |
| Số cont | Số chuyến; một chuyến là một cont. Dòng cùng số cont, cách nhau không quá 3 ngày (sổ thiếu ngày thì theo ngày booking đã ghép, không có nữa thì cùng tháng nợ) mà không quá một dòng khớp booking thì đếm một. Sổ ghi biển số xe thay số cont: chỉ dòng cùng ngày mới là một chuyến, vì một xe chạy nhiều chuyến | dòng sổ đã ghép với booking (`v7_trip_source_match`) |
| Loại hàng | Của booking đã ghép; booking không ghi thì mặt hàng của sổ; không có cả hai thì "Chưa ghi tên hàng". Chuyến ghi hai dòng: tiền cả hai dòng theo booking của dòng được đếm; booking không cho biết thì mỗi dòng theo sổ của nó | `commodity`, `durian_type` của `snapshot.json`, `road.json`; `commodity` của sổ |
| Sầu riêng chưa rõ loại | Sầu riêng mà booking không ghi FRESH hay FROZEN, hoặc không ghép được booking. Không đoán | như trên |
| Đường | Biển hay bộ theo booking đã ghép; không ghép được thì theo sổ | `transport_mode` |
| Cont chưa có giá | Chuyến web chưa có giá hoặc đang chờ kiểm; dòng sổ gốc trống đơn giá và tính 0. Đơn giá 0 đồng là đã có giá. Chuyến ghi hai dòng thì xét dòng được đếm (dòng khớp booking trước): dòng đó trống giá thì vẫn báo, vì dòng kia có thể chỉ là phí thu thêm | `get_ledger` |
| Tháng thiếu giá | Tháng có từ 10% số cont chưa có giá: đầu cột ghi "thiếu giá", nền vàng, không tô đậm nhạt. Ô có cont mà chưa cont nào có tiền ghi "chưa giá", không ghi "—". Đếm cont thì không có tháng thiếu | `doanh-thu-model.js` (`late`) |
| Số liệu lúc | Giờ của lượt tính gần nhất | `checked_at` trong file |

Bất biến: với mỗi sổ và mỗi tháng, cộng mọi dòng bằng đúng Phát sinh. Tiền là số nguyên suốt đường đi, chỉ làm tròn khi hiện; rê chuột thấy đủ đồng.

## Cách hiện

- Hai dòng Tổng, Cont chưa có giá ghim ở mép dưới. Số cont chưa có giá của cả năm đứng cạnh Doanh thu cả năm.
- Chưa chọn năm thì mở năm nay; trong tháng 1 mở năm vừa xong nếu có số (`v7_revenue.default_year`).
- Điện thoại (tới 760px): cột Cả năm đứng ngay sau tên, tên xuống dòng thay vì bị cắt, chạm một lần thấy số đủ đồng, mở hàng thì bảng đứng yên.

## Đường đi của số

1. Lượt so sổ web với booking chạy mỗi giờ 7–22 giờ (`v7_booking_web_hourly.py`) đã đọc sổ mọi khách và ghép chuyến; `v7_revenue_report.py` tính thêm từ đúng dữ liệu đó, ghi `doanh-thu.json` (mode 600) cạnh `booking-web.json`. Lỗi ở bước này không làm hỏng phép so booking, file cũ giữ nguyên, kể cả khi chỉ một sổ không đọc được tiền.
2. `GET /api/v7/revenue?year=YYYY` (`v7_revenue.py`) lọc theo năm. Chỉ quản lý (`ADMIN_API_PREFIXES`). Không có file: `none`; file quá cũ: `stale`, cùng luật với Báo cáo tháng.
3. `doanh-thu-model.js` dựng bảng, `doanh-thu-ui.js` vẽ.

Đã cân nhắc hàm SQL đọc tức thì: phải chép luật ghép booking vào SQL và cần migration. Đổi lại, số trên trang chậm tối đa một giờ, nên trang ghi giờ của số liệu và có nút tính lại.

## Nút ↻ tính lại ngay (DOANH-THU-01 mục 7)

1. `POST /api/v7/revenue/refresh {}` ghi giờ bấm và người bấm vào `office/doanh-thu.request` (`v7_revenue_refresh.py`). API không chạy lượt tính và không cần thêm quyền.
2. Unit `v7-doanh-thu-tinh-lai.path` trên máy chủ thấy file đổi thì chạy `v7-reconcile-auto.service`, đúng lượt mỗi giờ. Lượt chỉ đọc sổ; không ghi tiền.
3. Trang hỏi `GET /api/v7/revenue/refresh` hai giây một lần, xong thì tải lại bảng.

| `state` | Khi nào | Trên màn |
| --- | --- | --- |
| `unavailable` | chưa có file tín hiệu: máy chưa cài | nút chỉ tải lại số đang có |
| `idle` | chưa ai bấm, hoặc đã có lượt bắt đầu đọc sổ từ lúc bấm trở đi | "Số liệu … ngày …" |
| `running` | có lần bấm chưa được lượt nào như vậy đáp ứng, chờ chưa quá 4 phút | "Đang tính lại… (khoảng 1 phút)"; bấm thêm vẫn ghi, trừ cú thứ hai của bấm đúp |
| `failed` | quá 4 phút từ lần bấm đầu còn chờ hoặc từ lượt gần nhất đã xong | "Chưa tính lại được, vẫn là số …"; bấm lại được |

- `checked_at` của file là lúc **bắt đầu** đọc sổ, không phải lúc ghi file: giá nhập trong lúc đang đọc có thể chưa vào. `booking-web.json` cùng lượt cũng vậy.
- Bấm giữa lượt đang chạy (kể cả lượt mỗi giờ) thì lượt đó chạy thêm một vòng ngay sau khi xong, tối đa ba vòng một lượt. Trang chỉ báo xong khi có vòng bắt đầu sau lần bấm cuối.
- Lượt do bấm còn đang chạy lúc phút 05 thì lượt mỗi giờ của giờ đó gộp vào. Giờ sau, trong khoảng một phút chờ lượt mới, trang có thể báo số cũ.
- Loại hàng và đường theo bản chụp booking gần nhất (15 phút một lần); nút không đọc lại file booking.

## Khác file Excel mẫu ở đâu

- **Dòng ghi hai lần:** Excel bỏ cả tiền; web không đếm thêm cont nhưng vẫn cộng tiền, vì sổ của khách đang tính số đó. Muốn bớt thì sửa trong sổ, cả nợ và doanh thu cùng giảm.
- **Dòng trống số cont, thuế, phí, điều chỉnh tay:** Excel để ở tờ "Không tính"; web để ở hàng "Khoản không theo cont". Cộng tờ "Không tính" vào Excel thì ra Phát sinh.
- **Đường sắt:** máy không đọc tab booking đường sắt nên các chuyến này hiện theo đường của sổ. Chỉ vài cont cả năm.
- **Giờ chụp:** Excel là số lúc xuất file; web đổi theo sổ mỗi giờ, nhất là tháng đang nhập giá.

## Kết quả đối chiếu 30/12/2026

- Hàng Tổng bằng Phát sinh ở cả 12 tháng. Tiền tháng 1–11 bằng Excel cộng tờ "Không tính", không lệch đồng nào.
- Số cont khớp ở tháng 2, 3, 7, 8, 10, 11. Lệch ở năm tháng: tháng 1 (−1), 4 (−1), 5 (+4), 6 (+5), 9 (−2).
  - Tháng 6: năm dòng chưa có giá là cùng chuyến với dòng đã có giá ở tháng 7. Web đếm cả hai và báo thêm năm cont chưa có giá; xóa dòng thừa trong sổ là hết.
  - Tháng 5: chuyến đã hủy chỉ thu phí chứng từ, booking vẫn có dòng nên web đếm bốn; Excel bỏ theo ghi chú đọc tay.
  - Tháng 1, 4, 9: dòng không khớp booking, cùng số cont với dòng khác cách không quá 3 ngày hoặc không ghi ngày nên web coi là một chuyến; Excel tính là hai.
- Tháng 12 khác vì Excel chụp ngày 26/12, sau đó sổ có thêm chuyến và giá. Từ ngày 1 tới 25 hai bên bằng nhau từng ngày.
- Đo lại chiều cùng ngày bằng bản sau review (cách đếm biển số xe, dòng thiếu ngày, chỗ xếp tiền của chuyến ghi hai dòng): số cont, cont chưa có giá và tiền của mọi tháng không đổi so với lần đo đầu.
- So từng cont, tháng 7 và 8 có chỗ thừa và chỗ thiếu bù nhau nên tổng vẫn bằng. Ba kiểu web không tự biết, Excel sửa theo ghi chú đọc tay:
  - sổ gõ sai số cont, nên một chuyến thành hai cont khác nhau (tháng 7: dòng trống giá bị báo thêm một cont chưa có giá);
  - khoản thu thêm trên cont của khách khác, web đếm là một cont;
  - một chuyến ghi ở hai tháng: web đếm ở tháng có dòng khớp booking. Dòng đó trống giá thì web báo thêm cont chưa có giá (tháng 8: một; tháng 6: năm, đã nêu ở trên).

## Tiêu chí nghiệm thu

- [x] `tests/test_v7_revenue_report.py`: tổng bằng Phát sinh ở mọi ca; ghi hai lần, chưa giá, giá 0, sầu tươi/đông/chưa rõ, tháng nợ khác ngày chuyến, lỗi thì giữ file cũ.
- [x] `tests/test_v7_revenue.py`, `tests/test_v7_ledger_api.py`: lọc năm, năm sai, file thiếu/cũ/hỏng, người dùng thường bị từ chối.
- [x] `test-doanh-thu-model.js`, `test-doanh-thu-browser.js`: ba cách xếp cùng một tổng, bàn phím, đổi năm, mất mạng, tháng thiếu giá, dòng Tổng ghim, chạm trên điện thoại, 1280/1265/800/390px.
- [x] Đối chiếu từng tháng với file Excel trên dữ liệu thật (30/12/2026, chỉ đọc, mã mới chỉ chạy trong bộ nhớ): xem mục dưới.
- [ ] Sau triển khai: kiểm chuyến bộ đã tách sầu riêng tươi, đông lạnh. Bản chụp `road.json` hiện chưa có tên hàng nên phần này mới kiểm bằng test.
- [x] Đếm lại số cont từng tháng so với Excel bằng bản sau review (30/12/2026, chỉ đọc).
- [x] Người dùng xem bản chạy và đồng ý mở PR (30/12/2026).
- [x] Nút ↻: `tests/test_v7_revenue_refresh.py`, `tests/test_v7_booking_web_hourly.py` (bấm giữa lượt), `test-doanh-thu-browser.js` (đang tính, xong, lỗi, chưa cài, 1280/390px).
- [ ] Trên máy chủ: cài unit, bấm một lần trên trang thật, thấy giờ số liệu mới và có một lượt ngoài phút 05.
- [ ] Kiểm lại 2027-01-31: đếm số lần quản lý mở `/doanh-thu.html` và số lần bấm ↻ (`POST /api/v7/revenue/refresh`) trong nhật ký API trên máy chủ; không ai dùng thì đề xuất bỏ.
