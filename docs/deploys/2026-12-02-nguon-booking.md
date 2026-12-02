# Đổi nguồn đồng bộ chuyến sang file booking của đối tác (2/12/2026)

**ĐÃ CHẠY trên `hao` 2/12/2026, bước 1–3 khoảng 21:30–21:40 giờ VN; bước 4 là PR đổi mặc định đi kèm nhật ký này.** Không
migration, không đổi DB, không ghi tiền, không ghi Sheet. Claude làm theo
[runbook](../v7-deploy-runbook.md#đổi-nguồn-đồng-bộ-chuyến-sang-file-booking-giai-đoạn-2b-đã-chạy-2122026) sau khi người dùng báo
"đã add vào" (đã chia sẻ quyền Xem file booking cho tài khoản dịch vụ). Đóng băng: ngoại lệ 2/12/2026 18:38 ở
[`DONG-BANG-01`](../decisions/dong-bang-01.md) gồm cả PR đổi mặc định.

| Mục | Nội dung |
| --- | --- |
| Spec | [`v7-sheet-contract`](../../specs/v7-sheet-contract.md), mục "Giai đoạn 2b" |
| PR | ThienThanhLogs/webdebit#751 (đường đọc `--source booking`, release `48e6ff5`, Deploy hao xanh); PR đổi mặc định kèm nhật ký này (thêm sửa cách đọc ô, mục dưới) |
| Env | `/etc/webdebit/sheet-sync.env` thêm `WEBDEBIT_BOOKING_SHEET_ID`; bản trước `sheet-sync.env.bak-20261202-143159` cùng thư mục, cùng quyền `root:v7app 640`. ID không ghi vào repo |
| Sheet | Không ghi gì. CHAU_HAO giữ `CONT_NGUON`, `CONT_BO` làm đường quay lại |

## Đối chiếu (bước 2–3 runbook)

Chụp thử cùng user `v7app` và env của runner, ra `/var/lib/webdebit-sheet-sync/export/`, ngay sau một lượt
`webdebit-sheet-sync` (bản chụp đang dùng cách dưới 1 phút). So bằng `v7_sheet_source_diff.py`.

**Lượt 1 (21:32, mã release `48e6ff5`): chưa đạt.** Chuyến bộ giống hệt. Chuyến biển cùng số dòng và cùng số `READY`, nhưng
`identical_ready: false`:

- 17 dòng `READY` lệch ô nhiệt độ: người nhập gõ dạng "7/30", Sheet tự hiểu thành ngày. `CONT_NGUON` hiện chữ "7/30" vì `IMPORTRANGE`
  mang cả định dạng số sang; bản `booking` đọc giá trị gốc nên ra số ngày.
- 2 dòng lệch chủ hàng, cùng lý do (ô chủ hàng gõ như ngày).
- Vài dòng `INVALID` của bảng đếm cuối tab: ô ngày là số 0, `CONT_NGUON` hiện 30/12/1899, bản `booking` ra "0".

Sửa trong PR này (`booking_file_source.py`): đọc hai lượt, ô lấy chữ hiển thị, riêng cột "NGÀY…" lấy số ngày gốc rồi đổi ra
dd/mm/yyyy, nhận cả số 0. Lượt đọc cả biển lẫn bộ hết khoảng 8 giây.

**Lượt 2 (21:37, mã nhánh chạy từ thư mục tạm): đạt.** Cả hai cặp `identical_ready: true`, mã thoát 0, không lệch trường nào:

| Chỉ số | `CONT_NGUON` / `CONT_BO` | File booking |
| --- | --- | --- |
| Chuyến biển: dòng | 5.946 | 5.946 |
| Chuyến biển: `READY` / `INVALID` | 5.710 / 236 | 5.710 / 236 |
| Chuyến bộ: dòng | 2.758 | 2.758 |
| Chuyến bộ: `READY` / `DUPLICATE` / `INVALID` | 2.732 / 10 / 16 | 2.732 / 10 / 16 |
| Dòng chỉ có ở một bên, trường lệch | | 0, 0 |

Bốn file tạm (có tên khách) và thư mục mã tạm đã xóa ngay sau khi lấy số.

## Đổi mặc định (bước 4)

PR này đặt `DEFAULT_SOURCE = "booking"`. Merge là `Deploy hao` tự lên; không cần bước tay. Kiểm sau deploy và một lượt timer:
`snapshot.json`, `road.json` có `runner.source = booking`, số `READY` như bảng trên (± chuyến mới), unit `Result=success`,
`booking-check.json` lượt kế không có nhóm mới.

## Rollback

Drop-in `[Service]` `Environment=WEBDEBIT_SHEET_SOURCE=cont_nguon` cho `webdebit-sheet-sync.service`, `daemon-reload`, chạy một
lượt. Còn tác dụng khi CHAU_HAO giữ `CONT_NGUON` và `CONT_BO`. Bỏ biến env booking là không cần: nguồn `cont_nguon` bỏ qua nó.

## CÒN MỞ

- Bảng PS vẫn đọc `CONT_MASTER` của CHAU_HAO (`v7_ps_snapshot.py`).
- Khi nào báo phía CHAU_HAO bỏ `CONT_NGUON`/`CONT_BO`: sau khi `booking` chạy ổn một thời gian và không cần đường quay lại.
