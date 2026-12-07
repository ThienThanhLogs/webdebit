# Tra cứu, bảng biểu và Debit theo kho lên hao (7/12/2026)

ĐÃ TRIỂN KHAI trên `hao`: PR #893, release `190ebe8bfa2240efa3221f5fca686e80e63e7276`,
thay `f8cc316e864f60fefd2fa9e0ba839ae035016ca1`. Bao gồm phần bot của PR #892 (đã đóng vì tích hợp).
Người dùng giao kiểm ba phiên và đưa lên hao trong chat ngày 7/12/2026; Codex thực hiện theo
[DEPLOY-CLAUDE-01](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md).

Người dùng cho phép hai ngoại lệ chỉ cho đợt này: dùng migration-test trên GitHub CI thay lượt tại máy
vì bộ điều phối được chỉ định không tồn tại; chạy Docker Compose cập nhật Hermes theo runbook.

## Phạm vi và kiểm trước triển khai

- Lọc Debit theo kho/nơi đóng hàng; Excel và khung in dùng cùng dữ liệu đã lọc. Phí thiếu kho/điều chỉnh tháng
  ở nhóm riêng; không phân bổ thu hoặc số dư tài khoản theo kho.
- Bảng giá theo nơi, kỳ và loại; chênh lệch tính bằng code. Đổi cách vẽ và xem tiếp giữ dữ liệu.
- Bot tra chi tiết việc xuyên tháng, container nhiều khách, tên gần đúng, điều kiện thời gian rõ ràng.
- Review sửa lỗi mất thứ tự sắp xếp khi Xem tiếp; tích hợp điều kiện tuổi nợ vào snapshot, màn ghim và lời dẫn trang tiếp.
  Test bố cục chờ hết đọc nền trước khi kiểm tên phụ phí; không đổi tiêu chí assertion.
- `npm run check` trên môi trường mới đạt: Python 2622 ca (21 bỏ qua), JS unit 428, browser 764;
  kiểm bí mật và tên khách đạt. Test xuất XLSX đọc bytes file và kiểm dòng/tổng; PDF kiểm khung in với dữ liệu giả.
- [CI PR](https://github.com/ThienThanhLogs/webdebit/actions/runs/47740363837) và
  [CI merge queue đúng SHA triển khai](https://github.com/ThienThanhLogs/webdebit/actions/runs/47740972645)
  đạt toàn bộ, gồm migration upgrade, schema snapshot, quyền và bất biến PostgreSQL.

## DB và release

Migration `2026-12-07-v7-bot-container-trung.sql` chỉ thêm hàm đọc
`sokhach.find_duplicate_containers(integer)`; không sửa giao dịch, số dư hay luật tiền.

1. Diễn tập trên dump phục hồi vào DB mới: áp hai lần, đối chiếu dấu vân, chạy checker, drop hàm mới để thử
   hoàn tác, so toàn catalog và dữ liệu với baseline, áp lại và kiểm lại. Tất cả đạt.
2. Restore đổi cách đặt ngoặc của đúng một điều kiện AND trong `v_vat_row_legacy`. Đã so toàn văn dưới cùng
   `search_path`: chỉ khác `(A AND B) AND C` với `A AND B AND C`. Live catalog khớp target trừ hàm mới;
   bản sao không có khác biệt catalog nào khác. Checker bản sao dùng manifest riêng chỉ thay checksum view
   sau phép so chính xác này; checker production giữ nguyên manifest từ commit.
3. Cửa sổ áp DB thật: 03:20:28–03:20:45 UTC (10:20 giờ VN). Tạm dừng API và timer ghi liên quan đang hoạt động,
   chờ writer xong; backup toàn DB mới, kiểm đọc dump và phục hồi lại, diễn tập lại trước khi áp thật.
4. Dấu vân số dư từng khách/tháng, tổng từng khách, phiên bản, event, chuyến, phiếu và phân bổ trùng trước/sau.
   Checker production đạt `OK catalog_manifest`, kiểm quyền đạt. Bật lại đúng các unit trước đó hoạt động.
5. Gói app tạo bằng `git archive` từ SHA merge theo `scripts/deploy/release-paths.txt`, hash khớp;
   phát hành qua script release có sẵn. API active, `/healthz` 200 và DB ok.
6. Hermes cài gói đủ `scripts/hermes-web`, `scripts/hermes-office`, `scripts/hermes-hao`; giữ bản cài trước,
   Compose recreate thành công, boot ghép 11 kỹ năng; API không khóa trả 401, có khóa trả 200.

[Deploy hao](https://github.com/ThienThanhLogs/webdebit/actions/runs/47741650054) xanh sau khi triển khai tay;
đây không thay bằng chứng migration ở thư mục bên dưới. Script release báo không dọn được một số release cũ
do file thuộc user khác (đã có từ trước); không xóa các file đó trong đợt này.

## Kiểm sau triển khai

- API và bộ não active; hộp việc ready, không có sổ đọc lỗi.
- Công cụ thật: phân trang khách và tuổi nợ giữ phiên dữ liệu, container nhiều khách, khoảng hai tháng lịch trước,
  bảng giá và chi tiết việc của sổ mẫu đọc thành công. Không in dữ liệu khách vào nhật ký chia sẻ.
- Hội thoại thật dựng bảng 25 khách; câu tiếp đổi sang cột ngang giữ nguyên toàn bộ 25 dòng.
- Lưới an toàn `--dry-run`: ok, không vấn đề, catalog khớp; lượt này kiểm 32 sổ trong vòng luân phiên, không phải full scan.
- Chưa xuất Debit của khách thật hay lưu PDF thật sau deploy; đường xuất đã kiểm trên Chromium với dữ liệu giả.

## Bằng chứng và hoàn tác

Bằng chứng ngoài Git trên hao: `/srv/v7/backup-three-20261207-190ebe8/` (thư mục 700):
dump trước áp, hash input/gói, fingerprint, checker, catalog bản sao, log rollback diễn tập, kết quả Hermes và smoke.
Các DB thử có tên riêng được giữ để đối chiếu; không thay dữ liệu legacy hay Sheet.

Hoàn tác app về release `f8cc316`; Hermes về thư mục `before-three-<SHA>` đã giữ và recreate theo runbook.
Nếu hoàn tác DB, drop đúng hàm đọc mới sau khi lùi code; đối chiếu dấu vân và checker với manifest của release cũ.
Phần drop hàm và áp lại đã thử trên bản sao, chưa cần dùng trên DB thật.
