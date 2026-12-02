# Tính sẵn sổ vừa mở: lượt chụp Sheet, lệnh ghi hay khởi động lại không bắt người mở sổ đầu tiên chờ (HIEU-NANG-04)

Trạng thái: ĐÃ CHỐT. Người dùng hỏi 2/12/2026 "còn có thể nâng tầm gì thêm", Claude đề xuất tìm hiểu chỗ sổ lớn đôi khi chờ 1–2 giây, người dùng trả lời "Có, tìm hiểu", rồi chọn "Làm cách 1" trong ba cách Claude nêu (ngoại lệ của [`DONG-BANG-01`](../docs/decisions/dong-bang-01.md), ghi ở mục Ngoại lệ đã chốt). Cách làm do Claude chọn theo [`CLAUDE-ALL-01`](../docs/decisions/claude-all-01.md). Phạm vi: một luồng đọc nền trong API. Không đổi SQL, luật tiền, thân JSON, giao diện.

Tiếp [HIEU-NANG-03](hieu-nang-03.md) (bộ nhớ đọc theo từng sổ, tính sẵn Tổng quan; mục Còn mở của [nhật ký triển khai](../docs/deploys/2026-12-02-dau-theo-so.md)) và [MO-SO-NHANH-04](mo-so-nhanh-04.md).

## Người dùng và luồng

Người nhập mở Sổ khách nhiều lần trong ngày, quay lại các sổ vừa xem, nhiều người cùng xem một sổ. Màn hình không đổi: chỉ lượt mở sổ đầu tiên sau mỗi lần dữ liệu đổi bớt chờ.

## Số đo trước khi làm

`hao` 2/12/2026 10:10–10:30 giờ VN, bản `b8a4f7d`. `curl` qua Tailscale, mỗi 20 giây đọc đầy đủ sổ 79, 104, 155, 176 và `?book=1` sổ 104 (57 vòng). Trong khung này không có lệnh ghi nào qua API (journal).

| Lúc | Sổ lớn |
| --- | --- |
| Bình thường (54/57 vòng) | 0,1–0,3 s |
| Vòng ngay sau lượt chụp Sheet 10:15 (`webdebit-sheet-sync`, `-ps-snapshot` xong 03:15:09–12 UTC) | sổ 79: 1,39 s; 104: 0,52 s; 155: 0,62 s |
| Lượt đọc đầu sau khi API khởi động lại (3 lần trước 10 giờ hôm nay, do triển khai) | 0,5–1,8 s |

Nhật ký HIEU-NANG-03 đo thêm: lượt mở sổ lớn đầu tiên sau một lệnh ghi ở sổ khác 0,6–0,7 s.

## Nguyên nhân

- Phần chiếu của sổ (`attach_projections`, `v7_api_sheet.py`) khóa theo **dấu chung** của DB và **dấu các file chụp** (`projection_sources`: `mtime`, cỡ file). Lệnh ghi ở bất kỳ sổ nào, hay lượt chụp Sheet 15 phút (luôn ghi lại file, trong file có giờ chụp), làm phần chiếu của mọi sổ trượt. `get_ledger` thì khóa theo dấu từng sổ nên vẫn trúng.
- API khởi động lại thì cả bộ nhớ đọc lẫn bộ nhớ chiếu trống.
- Chỉ người mở đầu tiên sau đó phải chờ tính lại; tab đang mở tự đọc lại mỗi 60 giây ở nền nên không thấy.

## Đầu ra

- `web/v7_read_warm_books.py`, lớp `BookWarmer`: nhớ các sổ có người mở trong 30 phút qua (tối đa 12, mới nhất trước) từ GET sổ đầy đủ và presence của trang sổ. Khi khóa của phần chiếu đổi (dấu file chụp xét mỗi 5 giây chỉ bằng `os.stat`; dấu chung đọc lại 2 giây sau lệnh ghi cuối của API, tối đa 15 giây khi ghi liên tục, và mỗi 60 giây cho máy khác ghi thẳng DB), hay có sổ mới vào danh sách, luồng nền chạy đúng đường GET sổ đầy đủ cho từng sổ chưa tính theo khóa đó.
- `v7_ledger_api.full_ledger`: đường GET sổ đầy đủ (dấu chung trước, `get_ledger` qua bộ nhớ theo sổ, rồi `attach_projections`) tách thành hàm dùng chung cho GET và luồng nền, để lượt của người dùng trúng đúng khóa luồng nền đã tính.
- Lệnh ghi trong lúc đang tính: dừng lượt, chờ yên rồi tính lại từ sổ mới nhất. Lượt nền và lượt người dùng cùng khóa chỉ chạy một lần (hai bộ nhớ gộp lượt bay).

Dự kiến: lượt mở sổ vừa xem sau lượt chụp Sheet, lệnh ghi hay khởi động lại về 0,1–0,3 s như lúc yên, nếu luồng nền đã tính xong (vài giây sau sự kiện).

## Đối chiếu dữ liệu và code hiện có

- Phép chiếu không phụ thuộc người đọc (chỉ chuyển `actor` cho runner, hàm SQL chỉ đòi có tên), bộ nhớ chiếu vốn đã dùng chung mọi người; luồng nền đọc dưới tên `tinh-san` như tính sẵn Tổng quan.
- Presence (`report_presence`) đã có `page` và `customer_id`; chỉ trang `so-khach` được tính.
- Tốn thêm: mỗi lần khóa đổi, tối đa 12 sổ × (0,1–1,4 s), một luồng, tuần tự. Tab đang mở vốn đã tự đọc lại mỗi 60 giây, nên phần thêm thật chỉ là các sổ đã đóng trong 30 phút qua.

## Hành vi và bất biến

- Chỉ đọc, không ghi DB hay file. Không đổi điều kiện giữ của hai bộ nhớ (dấu trước và sau, nguồn không đổi trong lúc chiếu, phần chiếu lỗi không giữ).
- Thân trả về của `GET /api/v7/ledger` (đầy đủ và `?book=1`) như trước.
- DB chưa có hàm dấu hay lỗi: không tính sẵn. Một sổ lỗi (ví dụ đã xóa) ghi journal một dòng mỗi lần đổi trạng thái, không chặn sổ khác, không thử lại tới khi khóa đổi.

## Tiêu chí nghiệm thu

- [x] `tests/test_v7_read_warm_books.py`: sổ mới nhất trước, một lần mỗi khóa; đổi file chụp thì tính lại mà không đọc lại dấu DB; lệnh ghi đọc lại dấu và tính lại; máy khác ghi thì thấy theo nhịp 60 giây; sổ mới vào danh sách được tính không cần khóa đổi; chỉ sổ trong 30 phút, tối đa 12; lệnh ghi giữa lượt dừng lượt và lượt sau bắt đầu từ sổ mới nhất; không có dấu DB thì không tính; sổ lỗi ghi một dòng, không chặn sổ khác. Nối API: GET đầy đủ và presence trang sổ ghi nhận sổ, `?book=1` và trang khác thì không; lệnh ghi đánh thức luồng; sổ đã tính sẵn thì lượt GET sau không chiếu lại, không đọc lại `get_ledger`.
- [x] `npm run check` xanh (2/12/2026, như CI qua uv: unittest 2168, JS 389, trình duyệt 677); `node scripts/check-secrets.js` sạch.
- [ ] Sau triển khai trên `hao`: đọc lặp các sổ đã mở qua một mốc chụp Sheet (:00/:15/:30/:45), lượt sau mốc không còn 0,5–1,4 s; journal không có dòng lỗi "tính sẵn sổ".

## Phạm vi agent

- Agent: claude (`CLAUDE-ALL-01`)
- Được sửa: `cong-no-web-handoff/web/v7_read_warm_books.py` (mới), `cong-no-web-handoff/web/v7_ledger_api.py`, `cong-no-web-handoff/tests/test_v7_read_warm_books.py` (mới), `test_v7_ledger_api.py`, `test_v7_peer_trust.py`, `test_v7_tailnet_https.py` (chặn luồng mới khi thử `main`), `scripts/deploy/release-paths.txt` nếu cần, spec này, `docs/decisions/dong-bang-01.md`
- Cấm: đổi SQL, khóa của hai bộ nhớ, thân JSON; tính sẵn mọi sổ.

## Hoàn tác

Revert PR; luồng nền mất, mọi thứ như trước. Không đụng dữ liệu hay DB.

## CÒN MỞ

- Cách 2 (chỉ coi file chụp là đổi khi nội dung Sheet đổi) và cách 3 (ghi sổ A không làm sổ B tính lại phần Sheet) chưa giao.
- Sổ chưa ai mở trong 30 phút vẫn chịu lượt đầu chậm sau khi dữ liệu đổi.
