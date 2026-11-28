# Diễn tập đường nhập tiền và tắt máy ngày 1/12 trên bản sao (29/11/2026)

Lý do: từ 1/12/2026 người nhập gõ mọi đầu vào sổ nợ trên web ([`WEB-CHINH-01`](../decisions/web-chinh-01.md)), mà nhiều đường
nhập tiền người thật gần như chưa dùng (đo 28/11 trên `hao`: kết luận CHỜ KIỂM 0 lần, cấn trừ hai sổ chưa ai dùng). Phiên con của
audit bàn giao giao: tự đi hết các đường đó trên bản sao DB thật chạy ở PC, rồi diễn tập 7 bước tắt máy ngày 1/12
([runbook](../v7-deploy-runbook.md#tắt-máy-theo-sheet-sổ-nợ-ngày-1122026-web-chinh-01--chưa-chạy)) với giờ giả.

**Không ghi gì lên `hao`.** Trên `hao` chỉ đọc: bản chụp Sheet và CHAU_HAO (`/var/lib/webdebit-sheet-sync/`), danh sách timer,
release đang chạy. Ảnh chụp có dữ liệu thật chỉ để ở thư mục tạm ngoài repo (mục Dọn ở cuối). Ở đây chỉ có số đếm và mã sổ.

| Mục | Nội dung |
| --- | --- |
| Bản dùng | Bản giờ 22:00 ngày 28/11 PC đã kéo về lúc 22:35; `sha256` khớp, giải mã bằng khóa age trên PC, `verify` MATCH |
| Máy | Docker trên PC, ảnh `postgres:18.6` ghim của harness (cùng bản `hao`), `--network none`, nhãn `codex.test`/`codex.run`; role như `hao` (`v7_app` LOGIN trong `sokhach_app`) |
| Phục hồi | Hai lần, mỗi lần `restore` MATCH: 36 bảng, 251 sổ. Bản 1 đi đường nhập, bản 2 diễn tập tắt máy |
| Mã | `d33abc1` (cùng mã app với release `93adf8d` đang chạy lúc đó); `v7_post_deploy_check.sql` đạt cả `catalog_manifest`. Kiểm lại nút Làm mới và hộp việc sau khi `main` có R1 (ThienThanhLogs/webdebit#704): `cc34ceb` |
| API | `web/v7_ledger_api.py --real-copy --db-user v7_app`, một tiến trình vai người dùng (`QUYEN-01`), một tiến trình vai quản lý cho trang quản lý và cho người thứ hai ở bài 9 |
| Trình duyệt | Chromium headless qua Playwright, 1280×720, `vi-VN`, giờ VN |

## Đường nhập (bản 1, giờ thật 29/11)

Mỗi đường kiểm ba thứ: số trên màn bằng số GET sổ; thu trừ nợ cũ trước (không tháng nào còn nợ mà tháng sau đã nhận phần thu
web, trừ khi vừa hủy phiếu: hủy không phân bổ lại phiếu khác, đúng `V7-SO`); Lịch sử có dòng mang đúng login với trước → sau.

| Bài | Sổ | Kết quả |
| --- | --- | --- |
| 1 Tìm, đọc sổ | 30 sổ | Đạt. Ở Tổng quan (vai người dùng) viên chuyến chưa giá là nút, bung 30 sổ; bấm sổ thì Sổ khách mở tháng có chuyến thiếu giá, tô vàng. Lịch sử nằm ở menu "⋯" góc phải, có giờ, login, trước → sau |
| 2 Gõ giá | 82 | Đạt. Gõ số + Enter: một lệnh, nợ tháng 11 tăng đúng giá, màn khớp sổ. Gõ "45": máy hỏi, hai nút "Sửa lại" và "Ghi 45 đ" (bài thử tả khác, đã sửa) |
| 3 Dán cột giá | 79 | Đạt. 18 giá, ba kiểu viết số, đúng thứ tự dòng; 18 lệnh, 18 dòng Lịch sử |
| 4 Phụ phí | 155 | Đạt, một vướng nhỏ: ô phụ phí phải bấm mới mở; đứng ở ô rồi gõ số (như ô giá) thì không có gì xảy ra. Dán 6 ô một cột: số 5.000 có cờ nghi sai đơn vị |
| 5 Phiếu thu | 47 | Đạt. Phiếu trả hơn nợ tháng cũ nhất: trừ hết tháng đó rồi sang tháng kế. Bấm đúp nút Ghi phiếu: 1 phiếu. Phiếu có trong Bảng thu. Sửa ngày phiếu sang tháng 10: 2 phiếu phân bổ lại theo ngày. Hủy: lý do trống bị chặn; hủy xong tổng nợ về như trước |
| 6 Không rõ ngày | 104 | Đạt. Ngày 31/10/2026, tham chiếu có đuôi "(ngày tượng trưng)", hiện ở Bảng thu tháng 10 |
| 6 Chia nhiều sổ | 107, 252 | Đạt. Tổng các phần lệch tổng chuyển bị chặn; xem lại từng sổ; 2 phiếu ở 2 sổ, mỗi sổ trừ nợ cũ trước |
| 6 Dán nhiều phiếu | 14 | Đạt. 3 phiếu, ba kiểu viết số, mỗi dòng một lệnh |
| 6 Cấn trừ hai sổ | 11 ← 46 | Đạt (lần đầu cấn trừ chạy trên dữ liệu thật, ở bản sao). Khung xác nhận có trước → sau của cả hai sổ; một lệnh ghi cả hai; sổ nhận trừ nợ cũ trước; Lịch sử ở cả hai sổ |
| 6 Phiếu từ Thu chi | | Không thử: PC không có bản xuất Zalo |
| 7 Tháng khóa | 11 | Đạt về luật: tháng 10 khóa không còn ô tiền nào sửa được; bốn ô chữ (`KHOA-CHU-01`) sửa được, tổng không đổi; phiếu ngày 20/10 ghi được; gọi API thẳng thì giá, điều chỉnh tháng, container, xóa chuyến đều `MONTH_LOCKED`, phiên bản sổ không đổi; mở khóa → sửa giá → khóa lại có đủ Lịch sử. **Lỗi 1** ở chữ hỏi khi khóa (dưới) |
| 8 Chuyến bộ chọn sổ | 85, 134 | Đạt. Ca thật trên bản chụp (`AMBIGUOUS_TAB`) đang ẩn vì container đã ở sổ 85; xóa chuyến đó (tháng mở, có hỏi xác nhận) thì dải "Chuyến bộ chờ chọn sổ: 1" hiện; chưa chọn sổ thì không gửi; chọn sổ 134: chuyến vào sổ 134 chưa giá, nợ không đổi |
| CHỜ KIỂM | 155 | Đạt (lần đầu có kết luận bằng login vai người dùng, ở bản sao). Đổi container 2 chuyến tháng 11 thành trùng: cả hai vào CHỜ KIỂM (`WEB_DUPLICATE`), ra khỏi số dư; lý do kết luận bắt buộc; "Tính vào sổ" đưa lại vào số dư, "Loại" gạch "đã loại" |
| Điều chỉnh tháng | 14 | Đạt. Thêm một khoản giảm trừ cả tháng: nợ giảm đúng, phân bổ lại nợ cũ trước; bấm số tiền để xóa hẳn: có hỏi, xóa xong tổng về như trước; Lịch sử hai dòng |
| 9 Hai người | 156 | Đạt phần không mất dữ liệu: người sau ghi trên phiên bản cũ nhận `STALE_LEDGER`, câu "Chưa lưu Đơn giá chuyến …: Sổ vừa thay đổi…", sổ đọc lại có số người kia; ghi lại thì lưu. Phần thấy tên người kia (`PRESENCE-01`) không thử được: mỗi tiến trình API chỉ có một login giả |

"Điều chỉnh theo chuyến" (`adjust_trip`) không còn là thao tác của người từ [khóa tháng 24/10](../decisions/khoa-thang-2026-10-24.md):
tháng khóa thì ô tiền chỉ đọc, tháng mở thì sửa thẳng giá.

## Lỗi mạng, bấm lặp, tốc độ (E6, trên bản sao)

- Phiếu thu ghi xong mà trả lời mất (máy chủ đã ghi): khung báo "Chưa rõ phiếu đã lưu chưa (mất kết nối). Bấm Thử lại: phiếu không
  bị ghi hai lần."; Thử lại gửi cùng khóa: vẫn 1 phiếu.
- Dán 28 giá, mất mạng ở lệnh thứ 3: dừng sau 2 chuyến, Thử lại ghi nốt; mỗi chuyến đúng 1 dòng Lịch sử, tổng đúng.
- Tốc độ trên PC (mỗi lệnh qua `docker exec`): dán 18 giá 11 giây (0,6 giây một chuyến); 28 giá kể cả một lần dừng và Thử lại 49 giây;
  mở sổ 7–14 giây. Trên `hao` nhanh hơn; chưa đo.

## Tắt máy ngày 1/12 (bản 2, giờ giả)

Giờ giả: thân các hàm `sokhach`/`doixe` và 27 cột mặc định đổi `clock_timestamp()`/`now()` sang hàm cộng độ lệch; tiến trình Python
dùng `sitecustomize`; trình duyệt dùng `page.clock.setFixedTime`. Bản chụp CHAU_HAO đổi giờ runner theo giờ giả mỗi khi "runner chạy";
`prices.json`, `receipts.json` đứng yên từ 21:45 ngày 30/11 như khi runner giá bị mask. Không có systemd trên PC: bước 2 và 4 làm
bằng tay như mô tả.

| Bước (giờ giả) | Kết quả |
| --- | --- |
| 21:50 30/11, API đủ 6 cờ | Máy tự dán 2 chuyến chưa có trong bản 22:00 (chưa giá, không đổi tiền), rồi đứng yên |
| 1. 21:54 | Ghi tổng nợ và tháng của 251 sổ; chép `reconcile.json` |
| 2 | Không áp dụng (không có timer) |
| 3 | Khởi động lại API với `text,trips,road,ps`: `/healthz` báo đúng bộ cờ đó |
| 4 | Đóng băng `prices.json`, `receipts.json`; ba bản chụp CHAU_HAO vẫn "chạy" |
| 5. 21:56 | `--booking-only` thoát 0 sau 106 giây, `"mode": "booking-only"`, `"ok": true`; `booking-web.json` mới (7.760 chuyến booking, 7.696 có trên web, 7.694 ghép); `reconcile.json` không đổi giờ sửa |
| 6 | Có file công tắc: Việc cần làm mất tab "Số nợ lệch", có dòng "Sheet sổ nợ đã thôi dùng từ 01/12/2026"; dòng đối soát 9 → 0, cờ "khớp Sheet" 13 → 0; Máy chạy có câu báo, bảng job có "So sổ với booking", không còn "Giá Sheet". Máy canh `--dry-run`: không công tắc thì hai báo động giả (đối soát chưa chạy, cờ tắt `prices`, `headers`), có công tắc thì không còn dòng nào về Sheet sổ nợ |
| 23:30 30/11 | `v7_giu_mo_thang.py --open`: đếm 30 sổ, 157 chuyến tháng 11 chưa giá, 221 sổ đủ giá; `--apply` ghi 30, 0 lỗi |
| 07:05 và 08:05 1/12 | `--booking-only` thoát 0 cả hai lượt (122 và 134 giây); `reconcile.json` vẫn không đổi |
| 7. 08:07 1/12 | Tổng nợ 251/251 sổ bằng bước 1. Từ bước 1 chỉ có 30 dòng "Mở khóa tháng" của `giu-mo-thang`, 0 lệnh tiền |
| Sáng 1/12, vai người dùng | Sổ 82 (được giữ mở): tháng 11 có 29 ô giá sửa được, gõ giá trễ lưu được, Lịch sử đúng login. Sổ 11 (đủ giá): tháng 11 khóa, 0 ô tiền sửa được; phiếu ngày 30/11 vào tháng 11 (có câu "đang khóa; phiếu vẫn ghi được"), phiếu 1/12 vào tháng 12. Hai sổ này không còn câu chờ hay lấy theo Sheet sổ nợ (mã `d33abc1`; chưa soát bảng chi tiết và hộp PS, sửa riêng ở ThienThanhLogs/webdebit#705, ThienThanhLogs/webdebit#706) |

Tổng nợ không đổi là tiêu chí đúng; dấu theo từng tháng thì đổi ở các sổ không có việc tháng 11, vì sang 1/12 GET sổ chuyển dòng
"tháng hiện tại" từ tháng 11 sang tháng 12 (`SK-C1`).

## Lỗi tìm được

1. **Chữ hỏi khi khóa tháng sai luật.** "Khóa tháng N? Sau khi khóa, sửa tiền trong tháng sẽ thành dòng điều chỉnh." là luật cũ của
   `V7-SO`, đã thay bằng khóa tháng 24/10: tháng khóa chỉ đọc phần tiền, muốn sửa phải mở khóa. Người đọc câu cũ tưởng khóa rồi vẫn sửa
   tiền được. Sửa: ThienThanhLogs/webdebit#707.
2. **Giờ "Sheet lúc …" ở Việc cần làm kẹt ở 30/11 sau khi thôi Sheet sổ nợ.** ThienThanhLogs/webdebit#704 (R1 của
   [spec gỡ mã](../../specs/go-ma-theo-sheet-so-no.md)) đã sửa nút Làm mới và `/healthz` (kiểm trên bản 2: nút báo bản chụp chuyến
   08:00 ngày 1/12, `/healthz` 849 giây); hộp việc còn tính theo cặp `snapshot.json`/`prices.json` nên đồng hồ trang đứng ở 21:45
   ngày 30/11. Sửa: ThienThanhLogs/webdebit#708.

## Ghi chú cho người chạy ngày 1/12

- Bước 1 ghi số dư trước bước 3. Nếu runner giá ghi `prices.json` mới giữa bước 1 và bước 3 (có người còn gõ Sheet sau 22:05), máy
  có thể thêm giá trước khi bị tắt, và bước 7 sẽ lệch. Khi đó so Lịch sử: chỉ được có dòng của `may-theo-sheet` trước giờ bước 3.
- `--booking-only` trên `hao` mất khoảng 31 giây (25/11); trên PC 106–134 giây do mỗi lần đọc sổ qua `docker exec`.
- Báo cáo tháng sau khi tắt máy (R2 của spec gỡ mã, chờ người dùng chốt): sáng 1/12 trên bản 2 trang báo "Tháng này trước khi có đủ
  hai bảng booking…" và "Booking và Sheet theo lượt máy lúc 22:05 28/11", đúng như spec đã đoán.

## Còn mở

- Phần thấy tên người cùng sửa (bài 9, mục C4) và phiếu từ Thu chi chỉ thử được trên `hao` với login thật.
- Người nhập vẫn phải tự đi [bài thử](../bai-thu-nhap-web.md) trên `hao` bằng login của mình (mục C1–C5): diễn tập trên bản sao không
  thay việc đó.
- Đo tốc độ dán nhiều chuyến trên `hao` (E6).

## Dọn

29/11/2026 khoảng 02:05 giờ VN: xóa hai container diễn tập và hai volume dữ liệu của chúng (không có volume ẩn danh: dữ liệu nằm ở
volume có tên), xóa bản sao lưu đã giải mã, bản chụp chép từ `hao`, ảnh chụp và số dư trong thư mục tạm. Bản đã mã hóa trên PC
không đổi. Còn sót một worktree trống `.claude/worktrees/dien-tap-gio-hop-viec` (nhánh cục bộ `claude/gio-sheet-hop-viec`, không
commit nào): lệnh gỡ bị cài đặt quyền chặn, dọn tay khi tiện.
