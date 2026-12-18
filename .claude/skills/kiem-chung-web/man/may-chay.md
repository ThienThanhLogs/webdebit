# Máy chạy

Các job của máy chủ có chạy đúng lịch không, hôm nay máy đã ghi gì vào sổ, bảng việc của quản lý Hermes (MAY-CHAY-01). Trang
`may-chay.html`, test `test-may-chay-browser.js`, `test-may-chay-booking-browser.js`, `test-may-chay-model.js`. Văn phòng vẽ lượt đối soát
với Sheet sổ nợ, dải lượt đã chạy, diễn tập và nút "Sheet sổ nợ" ở Kiểm booking gỡ 10/12/2026; job "Giá Sheet" và việc máy ghi giá
theo Sheet gỡ 11/12/2026 ([spec gỡ mã theo Sheet](../../../../specs/go-ma-theo-sheet-so-no.md)).

## Có gì

- Dòng trạng thái có đèn: lượt so sổ với booking kế tiếp, job nào đang chạy, job nào cần xem; mất kết nối thì đèn đỏ và nói rõ.
- Khối hai thẻ: **Đụng vào tiền** (việc máy ghi vào sổ hôm nay, gom theo sổ, link mở sổ; nhật ký lần chạy của job) và **Bảng việc**
  (thẻ Hermes viết, đổi mã khách thành tên).
- Bảng các job trên máy chủ: làm gì, lịch, lần trước, lần kế, tình trạng. Từ 760px trở xuống mỗi job là một khối (tên job bên trái, tình trạng bên phải).
- Máy Zalo (Zalo vẫn nối mà đứng tin quá 90 phút trong ngày làm việc thì ghi số phút và nhắc xem màn đăng nhập), Bot Zalo hỏi đáp (ẩn khi chưa cài), Mọi job trên mọi máy (dòng cần xem luôn hiện, dòng ổn gập lại).
- Kiểm sổ với booking: số chuyến booking đã có trên sổ web, nhóm đụng tiền trước; bấm nhóm (viên có số đếm, `aria-pressed`) thấy từng dòng, lọc theo sổ. Số tiền hiện không kèm đơn vị, đơn vị ghi ở đầu cột; tiền trống là `—`.

## Vào bằng đường nào

- Menu trái, nhóm Quản trị, thẻ Máy chạy; hoặc mở thẳng `/may-chay.html`. Chỉ quản lý mở được.
- Bot Hỏi đáp, câu "máy có chạy không", trả link về trang này.

## Ảnh chụp giao diện

```json
{
  "page": "may-chay.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name": "1-trang-thai-va-hom-nay", "note": "mở trang: dòng trạng thái, việc máy ghi hôm nay, bảng job",
     "steps": [{"waitFor": "#cards .card >> nth=0"}, {"waitFor": "#jobs-body tr >> nth=0"}]},
    {"name": "2-bang-viec", "note": "thẻ Bảng việc của Hermes",
     "steps": [{"click": "#tab-tasks"}, {"waitFor": "#tasks .mock"}]},
    {"name": "3-kiem-booking", "note": "Kiểm booking: mở nhóm booking có mà web chưa có",
     "steps": [{"click": "[data-group=\"missing\"]"}, {"waitFor": "#bk-body tr >> nth=0"}]}
  ]
}
```

## Chỗ hay lừa

- Trang hỏi `/api/v7/machine/now` mỗi 2 giây và vẽ lại: chờ phần tử hiện, đừng chờ theo giây.
- "Hôm nay máy đã ghi N việc" đếm thẻ (một thẻ mỗi sổ và loại việc), không đếm chuyến.
- Khối Kiểm booking tự làm mới 5 phút một lần; nhóm 0 dòng thì nút bị tắt, bấm không mở gì.
- Bản thử không có systemd: lịch và tình trạng job là số bịa trong dữ liệu giả.
