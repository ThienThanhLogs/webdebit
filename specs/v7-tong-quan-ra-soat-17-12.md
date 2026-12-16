# V7 — Tổng quan: năm mục rà soát 17/12/2026 (DASH-09)

Trạng thái: **ĐÃ CHỐT** ([`DASH-09`](../docs/decisions/dash-09.md), người dùng 17/12/2026, chat). Bổ sung [`v7-tong-quan-v3.md`](v7-tong-quan-v3.md) và [`v7-tim-cont-khach-thang.md`](v7-tim-cont-khach-thang.md); không đổi quy tắc tính nào.

## Người dùng và luồng

Người xem Tổng quan (chủ nghiệp vụ, người rà công nợ, trên 40 tuổi, khung thật 1280×560) lọc bảng khách, mở hết danh sách, cuộn tới một khách, mở sổ khách đó rồi bấm Quay lại để xem khách kế tiếp. Bản rà soát (thao tác trên web, 1920×855) thấy năm chỗ cản luồng này:

| Mã | Vấn đề | Nguyên nhân trong code |
| --- | --- | --- |
| UX-01 | Quay lại từ sổ thì trang về đầu, bảng thu còn 10 dòng | "Đã mở hết" (`state.all`) và chỗ cuộn không lưu ở đâu; bảng vẽ sau khi tải xong nên trình duyệt không tự cuộn lại được |
| UX-02 | Nợ quá hạn 100% mà thanh hiện màu trong hạn | Đoạn trong hạn luôn được vẽ, mỗi đoạn ép rộng ít nhất 2px, phần tràn bị cắt từ bên phải là phía quá hạn |
| UX-04 | Cuộn bảng dài thì mất tên cột | Không ghim; khung cuộn ngang của bảng chặn `position: sticky` |
| UX-05 | Số ở dải đầu và bảng khác phạm vi, dễ tưởng sai | Đúng quy tắc [`DASH-08`](../docs/decisions/dash-08.md), nhưng phạm vi chỉ đọc được một phần; cột ghi "Nhóm này" |
| UX-06 | Không biết vạch đen là ngày hay mục tiêu thu | Tỷ lệ và nghĩa của vạch chỉ có khi rê chuột |

UX-03 (chia hai cột 65/35) **không làm**: chỉ có tác dụng ở màn rộng từ khoảng 1490px, khung chính là 1280×560, và đổi bố cục của [`DASH-07`](../docs/decisions/dash-07.md).

## Hành vi

### Phần A — thanh màu (UX-02)

Áp cho thanh mặt hàng (`.cbar`) và thanh "Theo hạn trả" của từng khách (`.mbar`, cùng lỗi: thanh ngắn mất các nhóm quá hạn lâu nhất).

1. Chỉ vẽ đoạn có tiền dương. Một đoạn thì không có khe.
2. Thanh từ 24px trở lên giữ như cũ: đoạn rộng ít nhất 2px, khe 1px. Thanh ngắn hơn 24px: không khe, không ép bề rộng, đoạn chia đúng tỷ lệ; không đoạn nào tràn hay bị cắt.
3. Cả thanh rộng ít nhất 3px khi tổng dương để khách nhỏ vẫn thấy. Tổng bằng 0 hoặc âm thì không có thanh. Thang chung giữa các dòng giữ nguyên.

### Phần B — quay lại đúng dòng (UX-01)

1. Bấm một dòng khách (tên hoặc chỗ khác trên dòng) thì lưu vào `history.state` của Tổng quan: mã sổ vừa mở, đã mở hết danh sách chưa, khoảng cách từ dòng đó tới mép trên khung nhìn.
2. Quay lại (hoặc tiến tới) trang bằng nút của trình duyệt: sau khi bảng vẽ xong, mở lại đủ số dòng rồi cuộn sao cho dòng khách đó nằm đúng chỗ cũ trên màn. Khách nay nằm ngoài 10 dòng đầu thì mở hết danh sách. Bộ lọc, cột xếp đã nằm trên địa chỉ trang, giữ nguyên cách cũ.
3. Dòng vừa xem nền nhạt khoảng 3 giây rồi trở lại; người dùng bật giảm chuyển động thì nền đổi không chuyển dần.
4. Khách không còn trong kết quả lọc: giữ bộ lọc và chỗ bảng khách trên màn, một dòng `role="status"` phía trên bảng: "<tên> không còn trong danh sách đang lọc." (không lọc gì: "… không còn trong danh sách khách đang nợ."). Câu này dính dưới tiêu đề cột để đang ở giữa bảng vẫn đọc được, hết khi đổi bộ lọc hoặc lượt tải sau có lại khách đó. Không tô dòng nào.
5. Trang mở lại từ bộ nhớ trình duyệt (`pageshow` với `persisted`): trạng thái còn nguyên, chỉ tô dòng vừa xem. Trang tự tải số mới ngay sau đó; khách đổi thứ tự hoặc rời danh sách thì lượt vẽ đó giữ chỗ và báo như điểm 2, 4, trừ khi người dùng đã tự cuộn.
6. Mở trang mới, tải lại trang, hoặc đổi bộ lọc sau khi quay lại: không khôi phục gì. Lượt tự tải 60 giây không cuộn trang.
7. Quay lại rồi cuộn, bấm hay gõ gì khác thì chỗ đã lưu hết nghĩa: rời trang bằng menu hoặc ô tìm khách rồi quay lại không nhảy về khách đã xem từ trước. Trong lúc trang sổ đang tải thì cuộn theo đà không tính.

### Phần C — bảng khách và nhãn (UX-04, UX-05, UX-06)

1. **Tiêu đề cột ghim** ở mép trên khung nhìn khi cuộn bảng (thanh đầu trang của Tổng quan cuộn theo trang nên không có gì phía trên), cả bảng hôm nay lẫn bảng lọc tháng, ở màn từ 1010px và ở điện thoại. Từ 701 tới 1009px bảng vẫn cuộn ngang trong khung như cũ, không ghim. Hàng chip mức rủi ro không ghim: khung nhìn chỉ cao 560px. Nền đặc, có đường kẻ dưới; bấm xếp, dấu cột đang xếp và chú thích vẫn chạy khi ghim.
2. **Dòng tổng** `#list-sum` giữa hàng chip và bảng, chỉ hiện khi đang lọc, cộng **mọi** khách khớp bộ lọc kể cả khi bảng mới hiện 10 dòng:
   - lọc nhóm hạn trả: "**5 khách · 3,57 tỷ nợ > 6 tháng**" (tiền thuộc nhóm đó);
   - không lọc nhóm hạn trả: "**5 khách · 3,57 tỷ còn nợ**";
   - có khách dư (âm) ở nhóm hạn trả đang lọc thì ô trên dải đầu, là số ròng, ít hơn dòng tổng: chú thích của dòng tổng ghi "Ô > 6 tháng ở trên đã trừ 1 khách dư … ở nhóm này";
   - đang lọc tháng: "**3 khách · phát sinh … · đã thu … · còn nợ cuối tháng …**", cùng bốn số của bảng tháng (cuối tháng âm ghi "cuối tháng dư …"; máy chủ chưa có số cuối tháng thì bỏ vế đó); có sổ dư lẫn trong đó thì chú thích ghi "Số cuối tháng đã trừ 1 khách dư …";
   - không có khách: "0 khách", câu "Không có khách nào khớp bộ lọc." của bảng giữ nguyên.
   Số đồng đầy đủ ở chú thích. Bên phải cùng dòng: nút **"Xóa tất cả bộ lọc"** (`data-clear="all"`) đưa về tất cả tháng, mọi mặt hàng, hạn trả, mức rủi ro, khách mới; cột xếp về mặc định nếu cột đang xếp chỉ có ở bảng tháng; sau khi bấm, focus về chip "Tất cả".
3. Chip mức rủi ro và Khách mới đang chọn có thêm dấu × ở cuối, cùng nghĩa với chip tháng, hạn trả, mặt hàng: bấm là bỏ. Chip "Tất cả" vẫn chỉ đặt lại mức rủi ro.
4. Cột đang ghi **"Nhóm này"** (khối mặt hàng và bảng khách) đổi thành tên nhóm: "Nợ > 6 tháng", "Nợ 3–6 tháng", "Nợ 1–2 tháng", "Nợ hạn 30/11", "Nợ chưa đến hạn". Cột đủ rộng để không cắt chữ ở 1280; trên điện thoại được xuống dòng.
5. Dải đầu khi đang lọc nhóm hạn trả: nhãn phạm vi ghi thêm **"mọi hạn trả"** (dải đầu luôn cộng đủ các nhóm, theo `DASH-08`).
6. **Thẻ Thu tháng**, hàng dưới thước: trái "**Thu bằng 481% phát sinh**" (phát sinh bằng 0: "**Không có phát sinh**"; âm: "**Phát sinh âm**"); phải "▎hôm nay 17/12 · còn 14 ngày", trong đó ▎ là mẫu của vạch đen trên thước. Ngày cuối tháng: "▎hôm nay 31/12 · ngày cuối tháng". Tháng đã qua: không vạch, không ngày còn lại, phải ghi "cả tháng T11/2026" như cũ. Không dùng chữ "hoàn thành" hay "chỉ tiêu". Tỷ lệ lấy từ `monthProgress` (tính trên số gốc), không tính lại.

### Phần D — bản thử và bản đồ màn

Dữ liệu giả `preview/ban-thu-du-lieu/dashboard-v7.js` và bản đồ `.claude/skills/kiem-chung-web/man/dashboard-v7.md`, để chụp Trước/Sau và lái lại màn này. Dữ liệu cần: trên 30 khách đang nợ; mặt hàng dưới 1% toàn quá hạn; khách rất nhỏ có nợ ở nhóm trên 6 tháng; khách mới; khách dư; số tháng hiện tại thu vượt phát sinh; một tháng đã qua có khách, một tháng không có khách nào khớp khi lọc chồng.

## Bất biến

- Không đổi API, SQL, công thức, thứ tự xếp, địa chỉ trang đang dùng (`?han= ?muc= ?mh= ?moi= ?xep= ?thang=`).
- Tiền BigInt, `F.short` ngoài màn, `F.full` ở chú thích. NULL khác 0.
- Không lọc gì thì Tổng quan trông như trước, trừ thanh màu, hàng dưới thước thu tháng và tiêu đề ghim.
- 1280×720: `.strip` và `.com-band` vẫn nằm trong 560px đầu (test có sẵn).

## Tiêu chí nghiệm thu

- [x] A: đo trong trình duyệt thanh 1, 2, 3, 5px và 200px với 0/100, 100/0, hỗn hợp, và năm nhóm đều nhau: đoạn 0 không chiếm chỗ, tổng bề rộng các đoạn bằng thanh (sai số 0,5px), không đoạn nào ngoài thanh.
- [x] B: 30 khách, mở hết, cuộn, mở sổ dòng 25, quay lại: dòng 25 cách mép trên như cũ (sai số 2px), đủ 30 dòng, được tô; ca có ba bộ lọc + cột xếp; ca khách rời kết quả; ca đổi thứ tự; ca tải lại trang không khôi phục.
- [x] C: cuộn bảng 30 khách: tiêu đề ở mép trên, thẳng cột (sai số 1px) ở cả hai chế độ bảng; dòng tổng bằng tổng mọi dòng; gỡ từng lọc; Xóa tất cả; thẻ Thu tháng dưới 100%, bằng 100%, trên 100%, phát sinh 0, tháng đã qua.
- [x] D: `node scripts/kiem-chung-web.js dashboard-v7 --ra <thư mục tạm>` thoát 0.
- [x] Không cuộn ngang ở 390, 701, 1009, 1010, 1265, 1280, 1366, 1440, 1920.
- [ ] `npm run check:may`, `node scripts/check-secrets.js`, hai test trình duyệt của màn xanh ở máy; `ci-ok` xanh trên GitHub.
- [ ] Người dùng tự đi lại luồng của bản rà soát trên web.

## Phạm vi agent

Mỗi phần một worktree, rẽ từ nhánh `tong-quan-6-muc`; chỉ sửa file của mình. Trần `dashboard-v7.js` là 600 dòng (`check-file-lines`), nên mỗi phần có ngân sách dòng.

| Phần | Nhánh | Được sửa | Ngân sách ở `dashboard-v7.js` |
| --- | --- | --- | --- |
| A | `tong-quan-a-thanh` | `dashboard-v7.js` (hai chỗ vẽ `.cbar`, `.mbar`), `dashboard-v7.css` (luật `.cbar`, `.mbar`), file test mới `test-v7-dashboard-thanh-browser.js` | +0 dòng |
| B | `tong-quan-b-quay-lai` | file mới `tong-quan-quay-lai.js`, thẻ `<script>` trong `dashboard-v7.html`, các móc gọi trong `dashboard-v7.js`, cuối `dashboard-v7.css`, file test mới `test-v7-dashboard-quay-lai-browser.js` | +8 dòng |
| C | `tong-quan-c-bang` | `dashboard-v7.js`, `dashboard-v7.css` (luật bảng, chip, thẻ tháng, khối mặt hàng), `dashboard-v7-model.js`, `test-dashboard-v7-model.js`, `test-v7-dashboard-browser.js` (câu cũ đổi theo chữ mới), file test mới `test-v7-dashboard-bang-browser.js` | +16 dòng |
| D | `tong-quan-d-ban-thu` | `ban-thu-du-lieu/dashboard-v7.js`, `man/dashboard-v7.md`, `man/README.md` | 0 |

Cấm mọi phần: `web/`, SQL, migration, `so-khach-v7-*`, dependency mới, nâng mức trần ở `scripts/*-baseline.json`.

## Hoàn tác

Revert PR; không đụng dữ liệu.
