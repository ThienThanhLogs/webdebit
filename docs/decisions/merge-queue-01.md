# MERGE-QUEUE-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Repo chuyển từ tài khoản cá nhân sang organization `ThienThanhLogs` (`ThienThanhLogs/webdebit`) để dùng **merge queue** của GitHub. Merge queue chỉ bật được cho repo thuộc organization. Nó thay luật "nhánh phải theo kịp `main` trước khi merge" (`strict`) của ruleset `main`.

- PR có `ci-ok` xanh thì vào hàng đợi (`gh pr merge <số>`, không thêm `--squash` vì hàng đợi tự squash; hoặc nút *Merge when ready*). PR chưa xanh thì `gh pr merge <số> --auto`. Không cần `gh pr update-branch` nữa.
- Hàng đợi ghép PR lên `main` mới nhất, chạy lại workflow `Tests` ở sự kiện `merge_group` rồi mới squash vào `main`. Nhiều PR có thể kiểm chung một lượt; nhóm đỏ thì hàng đợi tự tách PR hỏng ra.
- Required check vẫn chỉ là `ci-ok`. Workflow `Tests` lắng nghe `merge_group`; job `changes` lọc file theo `merge_group.base_sha...head_sha`, nên nhóm chỉ đổi tài liệu vẫn bỏ qua các job PostgreSQL.
- `Deploy hao` chạy ngay khi hàng đợi push vào `main`, nếu lượt `Tests` ở `merge_group` đã xanh trên đúng SHA đó. Từ 25/12/2026 đây là đường tự động duy nhất ([dưới đây](#bỏ-lượt-chạy-lại-trên-main-25122026)). SHA cũ hơn bản đang chạy thì bỏ qua, không deploy lùi.
- Xung đột văn bản vẫn phải tự gộp `origin/main` ở máy như trước. Hàng đợi chỉ bỏ vòng update-branch rồi chờ CI khi nhánh không xung đột.

Thiết lập kèm theo khi chuyển (người dùng duyệt "Làm hết 1–5", 25/11/2026):

- Hàng đợi: squash, nhóm ALLGREEN, tối đa 5 PR mỗi lượt, chờ gom 1 phút, quá 60 phút không có `ci-ok` thì PR bị đẩy ra.
- Bảo mật bật lại vì không theo repo sang org: CodeQL (default setup), secret scanning, chặn push có secret, Dependabot vá lỗi bảo mật.
- Org bắt buộc 2FA. Không bật "chỉ phương thức 2FA an toàn" để không khóa tài khoản đang dùng SMS.
- Bản nâng patch/minor của Dependabot tự vào hàng đợi khi `ci-ok` xanh (`dependabot-auto-merge.yml`); bản nâng major để người xem. Từ 4/12/2026 auto-merge bật bằng token của GitHub App riêng của org, không bằng `GITHUB_TOKEN` (xem CÒN MỞ).

Tên cũ `FinanceBullkk/webdebit` được GitHub tự chuyển hướng (git và API). Link trong tài liệu cũ giữ nguyên; code đọc API (`v7_nhat_ky.py`) dùng tên mới.

## Bỏ lượt chạy lại trên main (25/12/2026)

Người dùng hỏi luồng CI/CD có lỗi thời, kém hiệu quả không, xem bảng năm điểm rồi chốt "Make the five changes":

1. **`Tests` không chạy lại trên `main`.** Đo từ 25/11: 502 lượt chạy lại, 12 đỏ, cả 12 trên commit hàng đợi đã kiểm xanh, tức
   là test chập chờn hay máy trục trặc, việc của job đêm. Mỗi lượt tốn khoảng 32 phút máy và chiếm chỗ của PR khác. Giữ một
   ngoại lệ: push đổi `package-lock.json` hay `requirements*.txt` thì vẫn chạy, để ghi cache của `main` cho các PR sau.
2. **Bỏ đường deploy dự phòng (`workflow_run`).** Trong 139 lượt chỉ 4 lượt đưa bản lên thật; hai trong số đó là vá lại lỗi
   của chính nó: lượt dự phòng chen vào nhóm `deploy-hao`, GitHub hủy lượt push đang chờ, bản mới trễ 8–12 phút. Đường push giờ
   hỏi lại tối đa 3 phút, không thấy lượt xanh thì **đỏ** kèm cách chạy tay, không im lặng bỏ qua. Nút chạy tay giữ nguyên.
3. **Bộ test trình duyệt chia hai máy** (mỗi hệ điều hành), chạy song song.
4. **PR chỉ đổi tài liệu bỏ bộ test trình duyệt**, như đã bỏ các job PostgreSQL. Lint, unittest, test JS còn lại vẫn chạy.
5. **PostgreSQL của test cùng bản với `hao`** (18.7). `hao` tự nâng bản vá ban đêm nên sẽ lại lệch: phải nâng tay ở
   `pg_v7_harness.IMAGE`.

**Hệ quả:** commit vào `main` trong lúc còn migration chưa chạy tay thì `Deploy hao` của nó đỏ và không tự chạy lại. Xong đợt
tay mà `main` đã có commit mới hơn thì chạy tay `Deploy hao` với SHA mới nhất, hoặc chờ lượt merge kế.

- [ ] Kiểm lại 2027-01-08: đo lại như trên (`gh run list -w test.yml`, `-w deploy-hao.yml`): thời gian một lượt PR và hàng đợi
  so với trung vị 7,5 và 7,1 phút, thời gian từ vào hàng tới lên web so với 8,7 phút, và có lượt `Deploy hao` nào đỏ vì không
  thấy lượt Tests xanh không.

## Ngày / nguồn

25/11/2026, chat. Người dùng hỏi cách chuẩn trong ngành để bớt vòng update-branch rồi chạy lại CI khi nhiều phiên cùng merge (#632 tụt sau `main` hai lần trong một buổi). Claude đưa ba hướng: merge queue, bỏ `strict` rồi dựa vào CI chạy lại trên `main`, hoặc bot tự update-branch. Người dùng chọn "Chuyển repo sang org", tự tạo org `ThienThanhLogs` và gửi link; Claude chuyển repo bằng API.

## Trạng thái

ĐÃ CHỐT (người dùng, 25/11/2026). ĐÃ TRIỂN KHAI trên GitHub 25/11/2026: repo đã chuyển; secrets, environment `hao` (4 secret, 2 biến, luật nhánh được bảo vệ), ruleset `main` và 6 PR đang mở đã sang repo mới. Merge queue bật trong ruleset `main` ngày 25/11/2026 sau khi #643 (trigger `merge_group`) vào `main`; `strict` đã tắt.

CÒN MỞ (kiểm ở lượt chạy thật):

- ĐÃ KIỂM CHỨNG 25/12/2026: commit hàng đợi đẩy lên `main` trùng SHA với lượt `merge_group` đã kiểm (52/52 lượt từ 23/12 tới 25/12).
- PR Dependabot tự vào hàng đợi. Đã quan sát (3/12/2026): auto-merge bật bằng `GITHUB_TOKEN` không bao giờ đưa PR vào hàng đợi. Tài liệu Dependabot của GitHub ghi `GITHUB_TOKEN` không thêm được PR vào merge queue, phải dùng PAT hoặc token GitHub App. #719, #720, #771 đều có auto-merge do `github-actions` bật ngay khi mở, nhưng chỉ vào hàng khi người dùng enqueue tay; #719, #720 kẹt hơn ba ngày. Sửa 4/12/2026 (người dùng chọn GitHub App, không PAT): App `webdebit-dependabot-merge` của org, chỉ cài cho repo này, ba quyền ghi Contents, Pull requests, Merge queues; private key ở Dependabot secret `DEPENDABOT_MERGE_APP_KEY` (workflow do Dependabot kích không đọc Actions secrets); workflow xin token sống một giờ. Còn kiểm ở PR Dependabot patch/minor kế tiếp: timeline phải có `AddedToMergeQueueEvent` do bot của App, không do người bấm tay. PR nhóm `actions` đổi file workflow; nếu App bị từ chối ở PR đó thì cân nhắc thêm quyền Workflows.
