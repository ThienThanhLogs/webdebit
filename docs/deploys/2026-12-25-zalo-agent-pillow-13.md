# Nâng Pillow 13 cho agent Zalo ở PC `anhhao` (ZALO-AGENT-01, 25/12/2026)

**ĐÃ TRIỂN KHAI trên PC `anhhao` lúc 15:39 giờ VN ngày 25/12/2026.** Người dùng giao trong chat ("Fix both") sau khi xem kết quả soát cảnh báo bảo mật trên GitHub. Không đụng `hao`, DB, API hay sổ; mã agent vẫn là bản ghim `ac8cf9aeab14`.

| Mục | Kết quả |
| --- | --- |
| Vì sao | Agent mở ảnh chat bằng Pillow 12.3.0, còn lỗi ghi tràn bộ nhớ khi đọc JPEG 2000 (`GHSA-78g4-xqwv-q3g8`). Repo đã ghim 13.0.0 nên GitHub không báo: GitHub chỉ đọc file ghim, không biết máy đang cài bản nào |
| Đổi | `pillow` 13.0.0 vào `D:\zalo-agent\agent-venv`, khóa hash như `zalo_agent/requirements-rapidocr.txt`, không kèm gói phụ thuộc |
| Không đổi | Python 3.13 của máy vẫn Pillow 12.3.0; `agent-venv` mượn gói của Python này (`include-system-site-packages`), bản cài riêng được dùng trước |
| Backup | danh sách gói trước khi cài: `D:\zalo-agent\backup\agent-venv-packages-20261225-153808.txt` |
| Thời gian dừng | 43 giây, lúc không còn ảnh nào chờ đọc |

`zalo_agent_release.ps1` chỉ đổi mã agent, không cài gói Python nào. Dòng cũ trong `PLAN.md` ghi nâng Pillow bằng script này là sai, đã sửa.

## Kiểm trước khi cài

Cài Pillow 13 vào thư mục tạm, đọc cùng ảnh bằng hai bản rồi đưa qua đúng mã nhận số tiền của agent (`ocr.analyse`, `ocr.verdict`).

| Kiểm | Kết quả |
| --- | --- |
| Mở 445 ảnh đang lưu | không ảnh nào lỗi; 75 ảnh lệch điểm ảnh rất nhẹ, đều là ảnh phải thu nhỏ về 1600 px (12 ảnh đo thử: mở ra giống hệt, chỉ bước thu nhỏ khác) |
| Số tiền trên 164 ảnh có tiền | 0 ảnh đổi số tiền, giờ chuyển, ngân hàng, mã giao dịch, chiều tiền |
| Độ tin | 6 ảnh qua lại ngưỡng chắc/không chắc, mỗi chiều 3 ảnh, số tiền vẫn như cũ |
| Đối chứng | đọc lại 75 ảnh bằng bản cũ: giống hệt lần đầu |
| Ảnh JXL của Zalo | mã hóa rồi giải mã lại đúng từng điểm ảnh ở cả hai bản |

## Kiểm sau khi cài

- Agent chạy lại, `status.json` ở máy và ở `hao` đều mới, không lỗi.
- Đọc 3 ảnh bằng đúng đường đọc của agent trên bản mới: khớp số tiền cũ.
- Pillow 13 vẫn báo thư viện JPEG 2000 là 2.5.4: bản dựng cho Windows tự vá lỗi trên và giữ nguyên số phiên bản (`winbuild/build_prepare.py`, tag 13.0.0).
- CHƯA KIỂM: ảnh mới tới sau lúc cài, vì chưa có ảnh nào.

## Hoàn tác

Dừng task `ZaloAgent`, chờ hết tiến trình `zalo_agent … run`, xóa `PIL` và `pillow-13.0.0.dist-info` trong `D:\zalo-agent\agent-venv\Lib\site-packages`, bật lại task: agent dùng lại Pillow 12.3.0 của Python 3.13.
