# JOB-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Mọi job phục vụ web trên mọi máy (`hao`, PC `msi`, PC `anhhao`, GitHub, Google) được ghi trong **một danh sách job chung** ở
`cong-no-web-handoff/web/v7_jobs.json`. Bảng "Máy và việc" của [van-hanh.md](../van-hanh.md) và danh sách job của tab Máy chạy
sinh từ danh sách đó; `npm run check` đỏ khi bảng lệch danh sách. Mỗi máy tự báo tình trạng job lên `hao`, máy canh gửi email theo
danh sách; code của job nào cũng có Git, bản trên GitHub và chạy bản ghim. Cách làm ở
[spec](../../specs/van-hanh-danh-sach-job.md).

Người dùng chốt ngày 9/12/2026, khi trả lời năm câu hỏi mở của spec:

1. **Máy im** (PC không báo tình trạng lên `hao`) chỉ báo trong **7–20 giờ**, giống nhóm Zalo. MSI tắt ban đêm là bình thường.
2. **Cho nghỉ** (`retired`) các job: Hermes "Đối chiếu cont" trên `anhhao`; task tự trả lời 星星 `HTH-XingXing-AutoReply` và
   `Webdebit Hermes Quan Ly` trên MSI; `ZaloAgentNewPC` và `WebDebitInsuranceSync` trên `anhhao`.
3. `D:\zalu` và `D:\remoteonha` lên GitHub làm repo **riêng tư dưới `ThienThanhLogs`**.
4. Hai container Hermes (`hermes-web`, `hermes-telegram`) **vào danh sách và được máy canh theo dõi**.

Câu "email cho job trên PC là check mới riêng hay gộp vào Zalo" người dùng chưa trả lời, kể cả khi được hỏi lại lúc giao phần 2;
làm theo mặc định là một check mới riêng (`WEBDEBIT_ALERT_PING_URL_MAYPC`, chưa có thì về check chính). Người dùng tạo check trên
healthchecks.io.

## Ngày / nguồn

9/12/2026, chat. Job giá WeChat trên MSI ngưng 4–9/12/2026 vì MSI tắt mà không ai biết. Người dùng hỏi có thể dựng gì để quản lý
code và job, rồi giao "viết spec làm 1 2 3" và trả lời câu hỏi mở qua hộp chọn.

## Hiệu lực và giới hạn

ĐÃ CHỐT các điểm trên. Phần 1 (danh sách, bảng sinh, tab đọc danh sách) ĐÃ CÓ trong repo từ PR của quyết định này. Phần 2
(máy báo trên PC, lệnh nhận và bước báo container trên `hao`, nhóm `maypc` của máy canh, khối Mọi job trên tab) ĐÃ CÓ trong repo
từ 9/12/2026 (người dùng giao "Làm phần 2"); cài lên `hao` và hai PC theo
[runbook](../v7-deploy-runbook.md#mọi-job-máy-pc-tự-báo-container-trên-hao-bổ-sung-9122026--webdebit-job-report-task-webdebit-job-report),
trạng thái cài ở nhật ký trong `deploys/`. Phần 3 (Git, bản ghim) CHƯA LÀM.

Trạng thái thật ngày 9/12/2026, do Claude làm theo câu 2: hai task trên MSI và `ZaloAgentNewPC` đã `Disable`, job Hermes "Đối
chiếu cont" đã pause. `WebDebitInsuranceSync` tắt theo điều kiện riêng của
[`BAO-HIEM-ZALO-01`](bao-hiem-zalo-01.md): lần thử đầu phải bật lại vì `msi` còn đẩy đè snapshot bảo hiểm; người dùng cho tắt
đường đó (`ZaloInsuranceSync` ghi `off`), rồi task được `Disable` cùng ngày
([nhật ký](../deploys/2026-12-09-tat-day-bao-hiem-msi.md)).

Không đổi DB, quy tắc tiền, quyền hay schema. Danh sách chỉ chứa tên máy, tên task, mã job và đường thư mục; không IP, URL ping
hay khóa (test chặn).
