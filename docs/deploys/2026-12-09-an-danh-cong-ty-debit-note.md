# Thông tin công ty của Debit Note chuyển ra cấu hình riêng trên hao (9/12/2026)

**ĐÃ GHI trên `hao` lúc 20:55 giờ VN ngày 9/12/2026, trước khi merge PR gỡ các giá trị đó khỏi repo.**

- Người dùng chốt trong chat 9/12/2026: repo public không ghi tên, địa chỉ, email công ty phát hành Debit Note hay tên, MST
  của bên phát hành thứ hai; giá trị thật để trong file cấu hình riêng trên `hao`.
- Ghi trước khi merge để trang không lúc nào thiếu tên công ty: file riêng thêm đúng các giá trị bản mặc định đang có, nên
  chứng từ in ra không đổi. Sau merge, bản mặc định trong repo để trống (`null`), file riêng lo phần công ty.
- Không có phiên điều phối đang chạy lúc ghi (danh sách phiên không có), nên không xin lượt.
- Không đổi DB. Không ghi tiền. Không khởi động lại dịch vụ: API đọc lại file mỗi lần gọi.

| Mục | Kết quả |
| --- | --- |
| File | `WEBDEBIT_DEBIT_NOTE_CONFIG` của unit API và unit bản thử (cùng một file). Trước: chỉ có `template`, `show_place_cn`. Sau: thêm nhóm `company` gồm `name`, `address`, `email` |
| Quyền | Giữ nguyên chủ sở hữu và quyền 600 (ghi file tạm rồi thay) |
| Sao lưu | Bản trước khi đổi nằm cạnh file, đuôi `.bak-20261209-an-danh` |
| Kiểm | `v7_debit_note_config.load` của release đang chạy, chạy dưới user của API: mẫu `v4`, công ty có tên, địa chỉ, email; MST, điện thoại vẫn trống như trước |
| Hoàn tác | Chép bản sao lưu đè lại. Chỉ làm sau khi đã revert PR, vì bản mặc định mới không còn tên công ty |

## Còn lại

- Mẫu v3 (chỉ mở bằng `?debit=v3`): bên phát hành HTH điền sẵn từ cấu hình này; bên thứ hai (NSX) không còn điền sẵn, người
  lập điền một lần, trình duyệt nhớ.
- `check-secrets` chặn các giá trị này trong tài liệu qua danh sách tên riêng ngoài repo (thêm 9/12/2026). Lịch sử Git cũ vẫn
  còn bản trước.
