# GHI-CAU-BAO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 3/12/2026 ("Cho làm"): **Sổ khách ghi lại về máy chủ mỗi lần màn hình chặn một thao tác**, để lần sau
người nhập báo "sửa không được" thì tra log ra ngay bị chặn ở đâu, không phải đoán.

Bối cảnh: chiều 3/12/2026 một người nhập báo không bỏ được phụ phí của một sổ. Log API cho thấy trang của người đó không gửi
lệnh xóa nào lên máy chủ (bị chặn ngay trên trình duyệt), nhưng web không lưu câu báo đã hiện nên không biết chặn ở bước nào.

Cách làm do Claude đặt (ĐỀ XUẤT, trong phạm vi câu đã chốt):

1. **Ghi gì.** Trang Sổ khách gửi một dòng khi:
   - hiện một câu báo không phải "đã xong" (`notice`), hoặc câu báo bị dồn xuống dòng trạng thái đầu sổ vì còn thao tác chưa
     rõ kết quả (`status`);
   - người dùng trả lời hộp hỏi trước khi ghi phụ phí (`ask`): tiêu đề hộp và nút đã chọn, kèm bấm bằng phím hay chuột;
   - trang gặp lỗi JS chưa bắt (`js`): câu lỗi, file và dòng.
2. **Ghi ở đâu.** `POST /api/v7/client-log`; API in một dòng `CAU-BAO: <người> <loại> <trang> sổ=<mã> | <câu>` vào log
   (`journalctl -u v7-ledger-api`). Không ghi DB, không đụng sổ, không đánh thức hộp ngoại lệ hay luồng tính sẵn.
3. **Không lộ số.** Trang đổi mọi dãy từ 5 chữ số trở lên (số tiền, số container) thành `#` trước khi gửi; máy chủ đổi lại
   lần nữa, cắt câu tới 300 ký tự và bỏ ký tự điều khiển.
4. **Không làm ngập log.** Trang gửi cùng một câu tối đa một lần trong 10 giây và tối đa 20 dòng một phút; máy chủ nhận tối
   đa 30 dòng một phút mỗi người, vượt thì bỏ im lặng.
5. **Không làm phiền người dùng.** Gửi lỗi (mất mạng, API đang khởi động lại) thì bỏ qua, không báo gì.

Phạm vi: chỉ trang Sổ khách. Trang khác chưa có khung báo chung nên chưa ghi.

## Tra

```sh
journalctl -u v7-ledger-api --since "13:30" --until "13:45" | grep "CAU-BAO:"
```

Giờ trong `journalctl` là UTC (giờ VN trừ 7).

## Trạng thái

ĐÃ CHỐT 3/12/2026. ĐÃ TRIỂN KHAI: xem PR và lượt `Deploy hao`. ĐÃ KIỂM CHỨNG: test Python và trình duyệt trong
`npm run check`; trên `hao` ghi ở nhật ký PR.
