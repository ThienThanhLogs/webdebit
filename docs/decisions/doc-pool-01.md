# DOC-POOL-01

[← Sổ quyết định](../decisions.md)

## Quyết định

API V7 đọc phần nhẹ qua một pool psycopg 3 nhỏ, giữ sẵn kết nối; mọi thứ khác vẫn qua `psql` mỗi lần gọi. Claude chọn cách làm
(ĐỀ XUẤT):

1. **Chỉ đường đọc nhẹ.** Danh sách tường minh `POOL_READS` trong `cong-no-web-handoff/web/v7_db_pool.py`: số sổ, hai dấu bộ nhớ
   đọc, danh sách sổ, loại phụ phí, hai phần chiếu Sheet. Lệnh ghi, xuất sổ, hàm Tổng quan nặng, timer và công cụ ở lại `psql`.
   Thêm hàm vào danh sách phải thêm vào harness so pool với `psql`.
2. **Ghi không thể đi pool:** tuyến chỉ chọn pool cho tên trong danh sách (test duyệt mọi hàm trong `SQL`), và kết nối pool mở
   với `default_transaction_read_only=on` nên hàm có ghi bị PostgreSQL từ chối.
3. **Hỏng thì lùi về `psql`**, không báo lỗi cho người dùng: thiếu psycopg, nối không được, pool đầy, kết nối chết giữa chừng. Lượt
   nào cũng là đọc nên chạy lại an toàn.
4. **Tắt mặc định, bật bằng biến môi trường** `WEBDEBIT_DB_POOL_SIZE` (tối đa 4) ở unit API. Trần kết nối mỗi tiến trình
   `WEBDEBIT_DB_CONNECTIONS` (mặc định 12) chia cho pool và `psql`, luôn chừa chỗ cho `psql`.
5. **Ngân sách cả cụm** (`hao`, đọc 9/12/2026 sau khi cụm khởi động lại lúc 04:58: `max_connections` 30,
   `superuser_reserved_connections` 3, `reserved_connections` 0): 27 chỗ cho role thường. Prod API 12 (8 `psql` + 4 pool, đỉnh
   như trước), timer khoảng 3 (mỗi timer một kết nối mỗi lúc), loader 1, bản staging cùng cụm tối đa 3
   (`WEBDEBIT_DB_CONNECTIONS=1` mỗi tiến trình, pool tắt): 19, còn khoảng 8 chỗ. Trần 12 mỗi tiến trình API giữ nguyên. Sao
   lưu chạy bằng `postgres`, dùng chỗ dành riêng. Trước 9/12/2026 cụm đặt 20 (17 cho role thường), vẫn đủ cho prod 16.
6. **Gói trên `hao`:** `python3-psycopg` của Ubuntu (apt), không venv: API và timer chạy Python hệ thống, `libpq` vá cùng máy,
   không đổi `ExecStart`. Repo ghim cùng bản ở `requirements-dev.txt` chỉ cho harness và CI.

Không chuyển cả đường ghi: lợi 7–13% mỗi lệnh, phải làm lại nghĩa `RESULT_UNKNOWN` (đo 8/12/2026).

## Phạm vi

Đường đọc của tiến trình API V7. Không đổi schema, hàm SQL, quyền role, luật tiền, bộ nhớ đọc, `v7_ledger_api.py`. Luật `ARCH-01`
thêm: chỉ `web/v7_db_pool.py` được nạp psycopg. Chi tiết: [`specs/doc-pool-01.md`](../../specs/doc-pool-01.md).

## Ngày / nguồn

9/12/2026. Người dùng muốn web theo chuẩn ngành hơn (8/12/2026); phiên điều phối giao việc 9 theo báo cáo đo `psql` trên `hao`
8/12/2026 (mở sổ nguội bớt 40–51%, đọc lại sổ sau khi ghi bớt 36–62% khi giữ kết nối). Claude đặt cách làm ở trên.

## Trạng thái

ĐỀ XUẤT (cách làm, chưa có người dùng chốt). ĐÃ TRIỂN KHAI trên `hao` 9/12/2026, pool 4 kết nối: mở sổ nguội bớt 37–48%, đọc lại
sổ sau khi ghi bớt 75–77% ở sổ thường ([nhật ký](../deploys/2026-12-09-pool-doc.md)). Cùng ngày tắt JIT cho role API
([nhật ký](../deploys/2026-12-09-tat-jit-v7-app.md)).
