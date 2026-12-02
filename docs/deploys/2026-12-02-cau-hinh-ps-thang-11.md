# Cấu hình tháng 12 của bộ lập bill CHAU_HAO: sửa tên tab phí PS tháng 11 (2/12/2026)

**ĐÃ GHI trên Sheet CHAU_HAO ngày 2/12/2026, khoảng 16:58 giờ VN.** Theo [`TU-LAM-01`](../decisions/tu-lam-01.md) (ghi Google Sheet
không hỏi trước). Người dùng nhờ "cấu hình tháng 12 cho chau_hao" trong chat; Claude rà tab `CAU_HINH`, báo ba bảng và hỏi hai việc.
Người dùng chọn "Sửa T11, T12 thêm sau" (bảng 2) và "Bỏ qua" (bảng 3). Không đổi code, DB hay release.

| Mục | Kết quả |
| --- | --- |
| Sheet CHAU_HAO, tab `CAU_HINH` | Ô `G18` (bảng 2, dòng tháng 11/2026): `CHI PHI PS THANG 11` → `THANG 11` |
| Ghi bằng | Connector Google Sheets của người dùng, một ô |
| Bản trước | Giá trị cũ ở dòng trên; chụp cả vùng `CAU_HINH!A1:AG200` trước khi ghi |

## Rà `CAU_HINH` cho tháng 12

- **Bảng 1 (tab booking theo tháng):** đã có `THÁNG 12/2026`, trạng thái `OK`; `KIEM_SOAT` tháng 12: số cont booking bằng số ở
  `CONT_MASTER`. Không phải làm gì.
- **Bảng 2 (tab phí PS):** dòng 11/2026 trỏ tab `CHI PHI PS THANG 11`, nhưng file PS đặt tên tab tháng 11 là `THANG 11` (ô B1
  "THÁNG 11/2026", tiêu đề cột giống tab tháng 10, nên dải `E3:W` và sơ đồ `T8_PLUS` giữ nguyên). Cột trạng thái chỉ kiểm hình thức
  (tháng, dải, sơ đồ), không kiểm tab có thật, nên vẫn hiện `OK`. Hệ quả: `PS_DATA` có dòng từ tab tháng 5 tới tháng 10, **không
  dòng nào của tháng 11**. File PS chưa có tab tháng 12.
- **Bảng 3 (giá Health cert / kiểm định):** chỉ có dòng tháng 10/2026; theo ghi chú trong Sheet, bill mới ghi "Yes", chưa dùng cột
  giá. Người dùng chọn để trống tháng 12.

## Kiểm sau khi ghi

- Đọc lại `CAU_HINH!F17:J18`: dòng 11/2026 là `THANG 11`, `E3:W`, `T8_PLUS`, `OK`.
- `PS_DATA` (công thức `IMPORTRANGE` gộp mọi dòng bảng 2) có dòng nguồn `THANG 11`, nối sau dòng tháng 10.
- `CONT_MASTER`: 235/293 cont tháng 11 khớp dòng phí, nguồn đều là tab `THANG 11`; 3 cont có tiền PS (tháng 10 cũng 3).
  `KIEM_SOAT` tháng 11: không lỗi, không phí PS lạc cont.
- `KIEM_SOAT` tháng 12 hiện 1 cont lỗi: "Thiếu số cont" ở một dòng booking mới của tab `THÁNG 12/2026`, không khớp phí PS nào;
  lỗi của dữ liệu booking, không do lần ghi này.
- `hao`, chỉ đọc: lượt `webdebit-ps-snapshot` 17:00 giờ VN `ok`; `ps.json` có 3 dòng tháng 11, khớp `CONT_MASTER`. Máy PS của web
  chỉ tách loại phụ phí, giữ nguyên tổng ([spec](../../specs/v7-phu-phi-tu-ps.md)), nên số nợ không đổi vì lần ghi này.

## Rollback

Ghi lại `CHI PHI PS THANG 11` vào `CAU_HINH!G18`. Phí PS tháng 11 lại rời `PS_DATA` và `CONT_MASTER` ở lần tính lại kế tiếp.

## CÒN MỞ

- **Tháng 12, bảng 2:** khi file PS có tab tháng 12, thêm dòng `12/2026` (tên tab đúng như file PS, dải và sơ đồ theo tiêu đề của
  tab). Không đặt sẵn tên đoán trước: `PS_DATA` là một công thức `IMPORTRANGE` gộp mọi dòng, một dòng trỏ tab không có có thể làm
  lỗi cả bảng.
- Cột trạng thái bảng 2 không báo tab không tồn tại; lần đổi tên tab bên file PS sau này sẽ lại lặng lẽ làm mất phí của tháng đó.
- Dòng booking thiếu số cont ở tab `THÁNG 12/2026` chờ người giữ file booking sửa.
