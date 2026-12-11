# Lời dặn thêm cho bot Hỏi đáp (HOI-LOI-DAN-01)

Trạng thái: ĐÃ CHỐT (người dùng, 11/12/2026: "Làm đi" cho ô "Lời dặn thêm" cho quản lý; cùng ngày chốt: không ghép vào lời dặn
hệ thống). Cách làm dưới đây là ĐỀ XUẤT của Claude. Quyết định: [`HOI-LOI-DAN-01`](../docs/decisions/hoi-loi-dan-01.md).

## Người dùng và luồng

- Người thao tác: quản lý (QUYEN-01), trên máy tính, lúc thấy bot trả lời chưa đúng ý (xưng hô, độ dài, cách nêu nợ). Không thường
  xuyên: vài lần mỗi tuần lúc đầu, sau đó hiếm.
- Luồng: trang Hỏi đáp → nút "Lời dặn cho bot" cuối thanh Các cuộc hỏi → hộp giữa màn: ô gõ (tối đa 2.000 chữ, có đếm), dòng "Sửa
  lần cuối: <tên>, <giờ ngày>" hay "Chưa có lời dặn." → Lưu. Hộp báo "Đã lưu. Bot dùng lời dặn này từ câu hỏi sau." rồi hỏi thử
  ngay trên trang. Xóa hết chữ rồi Lưu là bỏ lời dặn.
- Các lần sửa trước (mới trước, tối đa 20) nằm trong mục gập "Các lần sửa trước": người, giờ, nguyên văn, nút "Dùng lại" chép bản
  đó vào ô (chưa lưu).
- Bị chặn: người dùng (không phải quản lý) không có nút; API trả 403. Bot không chạy thì hộp báo lỗi, không lưu.

## Đầu ra

Quản lý đổi cách bot trả lời mà không cần sửa code hay triển khai. Lời dặn áp cho mọi câu của mọi người hỏi, trên web và Zalo,
bộ trả lời Hermes lẫn bộ cũ, từ câu hỏi kế tiếp.

## Đối chiếu dữ liệu và code hiện có

- Bộ não (`tools/zalo_bot`) đã giữ dữ liệu của trang ngoài DB trong thư mục của nó: cuộc hỏi (`cuoc.py`), màn ghim (`ghim.py`),
  nhóm bật (`nhom_zalo.py`). Lời dặn theo cùng khuôn: file `<state_dir>/loi-dan.json` (0600, ghi nguyên tử), không đụng DB.
- API chuyển qua socket kênh web như `v7_bot_zalo.py`; tiền tố `/api/v7/admin` đã chỉ cho quản lý (`v7_role.ADMIN_API_PREFIXES`).
- Tên người sửa: login trong file, API đổi sang tên ngắn bằng bảng tên PRESENCE-01 (như thẻ Theo dõi việc).
- Chỗ đặt lời dặn trong lời gửi model: **lượt người hỏi**, sau dòng "Hôm nay", trước các lượt trước và câu hỏi (`model.with_history`).
  Không vào lời dặn hệ thống (`model.SYSTEM`, `hermes.SYSTEM`) hay SOUL của Hermes web: hai chỗ đó được nhớ đệm, đổi là mất đệm,
  và SOUL sát trần 20.000 ký tự ([`HERMES-WEB-01`](../docs/decisions/hermes-web-01.md)).

## Giao tiếp frontend–backend

- `GET /api/v7/admin/hoi-loi-dan` → `{"chu", "sua", "nguoi", "lich_su": [{"chu", "sua", "nguoi"}], "tran": 2000}`. `sua` mili giây
  epoch hay `null`; `nguoi` tên ngắn hay `null`.
- `POST /api/v7/admin/hoi-loi-dan` `{"chu": "…"}` → như GET sau khi lưu. Chữ bỏ khoảng trắng hai đầu, `\r\n` thành `\n`; quá 2.000
  chữ hay có ký tự điều khiển (ngoài xuống dòng, tab) thì 400 `LOI_DAN_SAI`. Bộ não không chạy: 503 `LOI_DAN_LOI`.
- Socket (cùng socket kênh web, `tools/zalo_bot/loi_dan.py`):
  `{"v":1,"type":"loi_dan","login":"…"}` và `{"v":1,"type":"loi_dan_ghi","login":"…","chu":"…"}` →
  `{"v":1,"type":"loi_dan_xem","ok":true|false,"loi":null|"<mã>","chu","sua","nguoi","lich_su"}`.

## Hành vi và bất biến

- Lời dặn không đổi luật: bộ kiểm số, quyền công cụ theo vai trò, chỉ đọc vẫn y nguyên; khối lời dặn nói rõ "làm theo khi không trái
  luật trong lời dặn hệ thống".
- Lời dặn rỗng thì lượt người hỏi y như trước (không thêm dòng nào).
- File hỏng: bot coi như không có lời dặn (vẫn trả lời), hộp hiện trống; Lưu ghi file mới, lịch sử cũ mất.
- Mỗi lần lưu (kể cả bỏ lời dặn) là một bản trong lịch sử; lưu y hệt bản đang dùng thì không thêm bản.
- Tiền token: lời dặn đi kèm mỗi câu (2.000 chữ ≈ 700 token đầu vào), không nhớ đệm ở lượt đầu của câu.

## Tiêu chí nghiệm thu

- [ ] `tests/test_zalo_bot_loi_dan.py`: lưu, đọc, lịch sử 20 bản, chặn quá dài, file hỏng, dòng socket sai khuôn.
- [ ] `tests/test_v7_hoi_loi_dan.py`: GET/POST qua socket giả, tên người sửa, 400/503.
- [ ] Bộ trả lời cũ và Hermes: lượt người hỏi có khối lời dặn khi có, y như trước khi rỗng; lời dặn hệ thống không đổi.
- [ ] `test-hoi-dap-loi-dan-browser.js`: quản lý mở hộp, gõ, Lưu, thấy "Đã lưu", Dùng lại bản cũ; người dùng không có nút; lỗi máy chủ
  hiện trong hộp; Esc đóng, tiêu điểm về nút.
- [ ] Trên `hao`: lưu một lời dặn thử, hỏi một câu, nhật ký Hermes có khối lời dặn ở lượt người hỏi; bỏ lời dặn sau khi kiểm.

## Ảnh chụp giao diện

```json
{
  "page": "hoi-dap.html",
  "viewports": [[1280, 560], [1265, 560]],
  "states": [
    {"name": "1-nut", "note": "quản lý: nút Lời dặn cho bot cuối thanh Các cuộc hỏi",
     "steps": [{"waitFor": "#hdt-ld-mo:not([hidden])"}]},
    {"name": "2-hop", "note": "hộp lời dặn có chữ, đếm chữ, người sửa lần cuối, mục các lần sửa trước",
     "steps": [{"click": "#hdt-ld-mo"}, {"waitFor": "#hdt-ld-chu:not([disabled])"}]}
  ]
}
```

## Hoàn tác

Revert PR. File `loi-dan.json` trên `hao` để nguyên (không ai đọc nữa) hay xóa tay.
