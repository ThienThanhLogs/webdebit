# Quy trình phát triển chung

## Nguồn sửa chính

Theo lựa chọn người dùng 15/10/2026, GitHub là nơi dev/AI cùng phát triển. Trên PC hiện tại, checkout chính là `repo/` bên trong workspace; đường dẫn cụ thể ở hướng dẫn workspace, không là dependency code/test. Máy khác clone ở vị trí bất kỳ.

Handoff ngoài checkout giữ làm hồ sơ mốc trước chuyển đổi. Release/capture bất biến, không là working tree. Không sửa hai bản song song, không tự copy ngược preview/runtime. Hotfix bên ngoài phải so từng file và có spec/test/provenance trước khi nhập vào nhánh.

Mốc bàn giao `69a84a41382217265f745c1c9ae87cba9e557c16` có 34 file. Bản chia sẻ đổi nhãn fixture, bỏ submit/importer nội bộ và test phụ thuộc. Không lấy số test nội bộ làm số test repo. Chênh CRLF/LF tách khỏi nội dung; `.gitattributes` quy định LF.

## Quản trị sản phẩm

Theo [Product Operating Model](../product/README.md): năm bước, ba làn, [làm rõ yêu cầu](../product/README.md#làm-rõ-và-thống-nhất-yêu-cầu-requirements-elicitation--alignment) trước phần phụ thuộc, hẹn ngày kiểm lại cho việc mới. Không mở thêm một bộ báo cáo/spec song song. Sửa nhỏ theo quy trình rút gọn bên dưới.

## Một vòng thay đổi

1. Kiểm nhánh, HEAD, status/diff, bảo vệ thay đổi của người khác. Một phạm vi một người/agent ghi; khi cần dùng checkout/worktree riêng. Không tự discard/stash/absorb thay đổi chưa rõ chủ.
2. Đọc nghiệp vụ/quyết định, mở spec với tiêu chí quan sát được. Việc nhỏ mô tả trong PR; không cần framework specs.
3. Sửa hẹp, dùng runner hiện có. Regression có ý nghĩa chạy thất bại trước sửa và đạt sau sửa khi khả thi. Map thao tác → entry point → kiểm đúng tầng.
4. Chạy `npm run check` (xem [Lint và lệnh check](#lint-và-lệnh-check)) thay cho việc nhớ từng runner. Nghiệm thu bằng clone sạch, venv mới không kế thừa site-packages, dependency/browser mới; không copy `node_modules` hay dùng cache Hermes/package Python toàn cục làm bằng chứng máy mới.
5. Review mọi diff định đưa lên, kiểm bí mật/nhạy cảm; không copy toàn docs/capture. Commit/PR chỉ gồm phần task khi được phép; review/CI đúng revision trước merge. Không tự push main hoặc mở ghi tiền vì test xanh.
6. Ghi revision/hash, môi trường, kết quả và giới hạn ở `docs/verification.md` hoặc PR. Phân biệt thêm workflow với CI đã chạy; fixture với DB/live.

Nghiệp vụ chia sẻ ở `docs/`, spec ở `specs/`. Hồ sơ ngoài repo là bằng chứng lịch sử theo hash trong [source register](source-register.md). Quyết định mới cập nhật repo, không duy trì hai bản sống. Nội dung nhạy cảm chỉ dẫn tới hồ sơ có quyền riêng, không dán vào issue/CI log/tài liệu.

## Quy trình PR và triển khai

Từ 29/10/2026, để giảm PR lỗi thời và conflict khi nhiều người/agent làm cùng lúc:

1. **Mỗi việc một worktree mới từ `origin/main`**, PR nhỏ, merge trong ngày. Một nhóm file chỉ một người/agent giữ tại một thời điểm.
2. **Merge qua hàng đợi** (từ 25/11/2026, [`MERGE-QUEUE-01`](decisions/merge-queue-01.md)): PR xanh thì `gh pr merge <số>` (không thêm `--squash`: hàng đợi tự squash; hoặc *Merge when ready*) đưa vào merge queue; PR chưa xanh thì `gh pr merge <số> --auto` để tự vào hàng khi xanh; hàng đợi tự ghép lên `main` mới nhất và chạy lại CI, không cần update-branch. Conflict văn bản thì gộp `origin/main` ở máy. Repo chỉ cho **squash merge**, lịch sử `main` thẳng; required check duy nhất là `ci-ok` ([CI](#ci-trên-runner-github)). PR đổi mã tiền mà chưa có phiên riêng review đúng bản đó thì job `review-tien` chặn ở hàng đợi; xem trước bằng `node scripts/review-tien.js <số>` ([`DUYET-THEO-LOAI-01`](decisions/duyet-theo-loai-01.md)). PR xếp chồng: retarget PR con về `main` trước khi merge PR cha, rồi rebase PR con.
3. **Quyết định** ghi trong đúng file `docs/decisions/<id>.md` của nó; quyết định mới tạo file mới và thêm một dòng vào bảng của [`decisions.md`](decisions.md). Hai PR sửa hai quyết định khác nhau không còn đụng nhau.
4. **Triển khai app không cần PR tài liệu riêng.** Merge vào `main` là tự triển khai lên `hao`; bằng chứng là lượt `Deploy hao` (bảng *Tóm tắt triển khai*: kết quả, SHA trước/sau, commit trong đợt) và tab *Environments → hao* trên GitHub. Trong PR của tính năng, file quyết định ghi "triển khai tự động khi merge qua `Deploy hao`", không ghi trước "ĐÃ TRIỂN KHAI". Lượt đỏ thì sửa và báo lại, không ghi là đã triển khai.
5. **Triển khai tay** (gate SQL/migration/loader dừng `Deploy hao`; từ 29/10/2026 Claude tự chạy phần SQL/migration theo [`DEPLOY-CLAUDE-01`](decisions/deploy-claude-01.md), từ 22/11/2026 cả loader/nạp dữ liệu theo [`TU-LAM-01`](decisions/tu-lam-01.md)): nhật ký mỗi đợt là một file mới trong [`docs/deploys/`](deploys/README.md), không chèn thêm mục vào [runbook](v7-deploy-runbook.md); runbook chỉ giữ quy trình. Đợt đó cập nhật trạng thái trong file quyết định liên quan ở cùng PR. **Gom nhật ký** (từ 18/12/2026; 8–17/12 có 25 trên 179 PR chỉ để ghi nhật ký, mỗi PR một lượt CI và hàng đợi): phiên còn việc kế tiếp (việc mới, PR sửa sau triển khai) thì commit nhật ký vào nhánh của việc đó; chỉ khi phiên hết việc mới mở PR nhật ký riêng, và một PR gom mọi file nhật ký phiên đó còn chưa merge. Trong lúc `main` có migration chưa chạy trên `hao`, mọi lượt `Deploy hao` sau đó cũng dừng ở bước kiểm diff (so với bản đang chạy) cho tới đợt triển khai tay, và không tự chạy lại: xong đợt tay mà `main` có commit mới hơn thì chạy tay `Deploy hao` với SHA mới nhất.

### Nhiều phiên Claude Code cùng lúc

Đặt ra 29/10/2026 sau một ngày 5–6 phiên song song va nhau liên tục:

- **Mỗi lúc chỉ một phiên sửa SQL/migration** (`tools/migrations/`, `*.sql`, `specs/v7-backend/`). Các phiên khác làm UI/tài liệu. Hai migration cùng dựng lại một ràng buộc (ví dụ `event_kind_check`) thì bản chạy sau xóa phần của bản trước; PR thứ hai phải gộp `main` và liệt kê đủ. Riêng hai ràng buộc loại event, `tests/test_v7_event_kind_chain.py` bắt lỗi này mà không cần DB: tập loại của các migration phải lồng nhau, tập lớn nhất bằng `schema-draft.sql`.
- **Trước push luôn gộp `origin/main` mới nhất** và chạy lại `npm run check`. Khi có PR khác cùng sửa file nóng, xếp thứ tự merge trước (một phiên điều phối giữ hàng chờ).
- **Chỗ thêm mới đã tự động, không sửa danh sách chung:** test JS chạy theo tên file (`scripts/run-tests.js`: `preview/test-*.js`, `*-browser.js` cho Chromium); phần màn hình sổ khách tự đăng ký (mục [bố cục](#bố-cục-mã-sổ-khách-v7-từ-29102026)); mục lục [`decisions.md`](decisions.md) gộp kiểu union (giữ cả hai dòng thêm cuối bảng), `check-doc-links.js` chặn dòng trùng hoặc file quyết định chưa có link.
- **Test mới để ở file mới** (`test-<tính-năng>.js`/`-browser.js`) thay vì thêm tiếp vào `test-so-khach-v7-api.js`.

## Quy trình frontend

Phần giao diện của quy trình này (thiết kế, phản biện, đo, xem ảnh, bàn giao) theo [Hướng dẫn UX/UI](ux-guidelines.md), áp dụng cho mọi lần sửa, kể cả bản dựng HTML độc lập và lần sửa nhỏ (người dùng chốt 22/12/2026). Tám bước dưới đây lo phần nghiệp vụ, API và nghiệm thu.

ĐÃ CHỐT bởi người dùng/chủ nghiệp vụ ngày 16/10/2026 trong chat; **sửa 29/10/2026** theo [`CLAUDE-ALL-01`](decisions/claude-all-01.md): Claude làm hết, bỏ bắt buộc mockup Penpot (bước 3–4 cũ). Áp dụng các bước dưới đây cho luồng frontend mới hoặc thay đổi đáng kể trong repo. Quy trình không tự cấp quyền triển khai hoặc ghi tiền.

1. **Chốt kết quả nghiệp vụ:** xác định người thao tác, đầu vào, kết quả, điều kiện bị chặn và tiêu chí nghiệm thu. Quy tắc chưa chốt phải ghi CÒN MỞ, không biến lựa chọn trên UI thành chính sách.
2. **Đối chiếu dữ liệu/backend:** đọc nguồn, trường dữ liệu và entry point/API hiện có; ghi phần dùng được, phần thiếu, dữ liệu thật và fixture. Không dựng trường tiền từ giả định.
3. **Bản phác để chọn:** việc mới hoặc đổi cách dùng thì Claude nói lại mục tiêu, đưa hai bản phác trên màn thật với dữ liệu giả, chờ người dùng chọn rồi mới code ([`BAN-TRUOC-01`](decisions/ban-truoc-01.md), cách phác ở skill [`ban-truoc-lam-sau`](../.claude/skills/ban-truoc-lam-sau/SKILL.md)). Sửa nhỏ đã rõ thì không cần; không dùng dữ liệu khách/chứng từ thật trong tài liệu chia sẻ.
4. **Ghi điều đã chọn:** mục tiêu và lời người dùng ghi bằng `node scripts/ban-truoc-lam-sau.js chot`; quy tắc nghiệp vụ người dùng chốt thì ghi vào spec; quy tắc chưa chốt vẫn là CÒN MỞ.
5. **Chốt giao tiếp frontend–backend:** thống nhất request/response, validation, lỗi, quyền và trạng thái nghiệp vụ; bổ sung backend cần thiết cho luồng. Backend phải kiểm quyền và điều kiện ghi, không dựa vào nút bị ẩn trên UI.
6. **Code và nối backend:** tái sử dụng thành phần hiện có, theo luồng trong spec. Có thể dùng fixture trước khi API sẵn sàng nhưng phải ghi rõ; chưa coi luồng tích hợp hoàn thành khi vẫn dùng fixture.
7. **Kiểm trình duyệt và tích hợp:** chạy checks hiện có và kiểm bố cục, bàn phím/focus, nhập sai, tải chậm/mất mạng, bấm lặp, thiếu quyền theo phạm vi tác động. Kiểm luồng nối backend trên môi trường thử với dữ liệu giả; phân biệt bằng chứng fixture, tích hợp và live. Không thử ghi trên Sheet/DB thật từ quy trình này.
8. **Nghiệm thu và phát hành:** người dùng đi hết luồng trên môi trường thử, đối chiếu kết quả/nguồn. Ghi revision, môi trường, kết quả và khoảng trống; chỉ phát hành trong phạm vi được phép sau khi tiêu chí đạt. Duyệt mockup không thay nghiệm thu nghiệp vụ, chứng cứ hoặc quyền ghi tiền. Việc mới: người dùng xem bản đã code xong ở máy và nói đồng ý **trước khi merge**, vì merge là lên web thật; trong lúc chờ PR để nháp. Sửa nhỏ thì merge rồi báo kèm ảnh Trước/Sau ([`DUYET-THEO-LOAI-01`](decisions/duyet-theo-loai-01.md)).

Giữ hồ sơ gọn trong spec/PR hiện có: thao tác → module/API → check → bằng chứng; kèm các gate còn mở. Không tạo thêm bộ tài liệu song song.

**Sửa nhỏ:** đổi chữ, khoảng cách hoặc sửa lỗi hiển thị mà không đổi luồng, ý nghĩa nghiệp vụ, dữ liệu, quyền hay hành vi không cần cập nhật spec luồng. Kiểm phù hợp phần sửa; không bỏ kiểm accessibility hoặc ranh giới tài chính. Quy trình không buộc làm lại toàn bộ màn hình cũ nếu chúng chưa thuộc phạm vi thay đổi.

**Giới hạn thực thi:** AGENTS.md và quy trình hướng dẫn dev/AI; review phải đối chiếu spec và bằng chứng. CI hiện có kiểm code/fixture, chưa tự xác nhận người dùng đã nghiệm thu luồng thật.

### Bố cục mã sổ khách V7 (từ 29/10/2026)

Sổ khách live tách theo khu vực màn hình để các PR ít sửa chung một file (PR FinanceBullkk/webdebit#129). Sửa tính năng nào thì mở đúng file đó:

| File trong `cong-no-web-handoff/preview/` | Nội dung |
|---|---|
| `so-khach-v7-model.js` | mọi phép tính tiền (ARCH-03), có test riêng |
| `so-khach-v7-api.js` | đọc/gửi lệnh tới `/api/v7/*`, giữ phiên bản và khóa trùng lệnh |
| `so-khach-v7-ui.js` | bản fixture; `initLive` (lõi bản live): trạng thái, dựng `ctx`, thanh đầu sổ, `renderSnapshot`/`redraw` gọi các phần vẽ, `submit`, tự làm mới |
| `so-khach-v7-ctx.js` | hợp đồng `ctx`: trường, ai ghi, ai đọc, thứ tự cài các phần; `install()` |
| `so-khach-v7-dat-khoi.js` | sau mỗi lần vẽ: đặt khối tháng, thanh bảng chuyến, tiêu đề cột, dòng tổng vào khung dính, nối ba khung cuộn ngang, nới cột tổng kết theo con số dài nhất |
| `so-khach-v7-month-ui.js` | bảng tháng: tháng nào có bảng, tháng nào hiện chi tiết hay thu gọn (`SO-GON-04`), thanh chip tháng dính đầu sổ, thanh tháng, điều chỉnh, dòng "đã chuyển sang tháng", Tổng tháng; `showMonth` cho phần khác hiện chi tiết một tháng trước khi tìm dòng của tháng đó |
| `so-khach-v7-trips-ui.js` | bảng chuyến bên trái: dòng sổ gốc, chuyến web, chuyến Sheet chờ duyệt, khung ở ô khác Sheet |
| `so-khach-v7-kieu-bang-ui.js` | nút "Cần xử lý (n)" lọc bảng chuyến (SO-KHACH-MOT-TO-01), lời nhắc của ô bị cắt chữ |
| `so-khach-v7-chia-cot.js` | chia bề ngang cột theo chữ và số của tháng đang xem |
| `so-khach-v7-copy-ui.js` | chọn vùng ô ở bảng chuyến (kéo chuột, Shift+bấm, Shift+mũi tên) và Ctrl+C chép như Sheet (CHEP-O-01) |
| `so-khach-v7-pay-ui.js` | danh sách phiếu thu bên phải: khoản thu Sheet, phiếu web, phiếu đã hủy |
| `so-khach-v7-ghi-chu-khach-ui.js` | giấy nhớ của khách, bên phải phiếu thu (`GHI-CHU-KHACH-01`) |
| `so-khach-v7-entry-ui.js` | khung "Ghi phiếu thu" (giữa màn, nằm ngoài `#app` nên vẽ lại sổ không mất chữ đang gõ), bước xem lại trước khi ghi, băng kết quả và "Hủy phiếu vừa ghi" (`SO-GON-04`); CẤN TRỪ đi hộp của offset-ui; kiểu ở `so-khach-v7-phieu-thu.css` |
| `so-khach-v7-loc-ui.js` | thanh `?loc=thieu-gia\|cho-kiem` khi mở từ Việc cần làm; `showLoc` mở `loc=` ngay trong trang |
| `so-khach-v7-head-ui.js` | phần trái đầu trang khách: tên khách ▾ (mở hộp đổi khách), mặt hàng; đưa ô tìm khách lên thanh trên (`TRANG-KHACH-01`, `BO-THE-KHACH-01`) |
| `so-khach-v7-history-ui.js` | Lịch sử: diễn giải sự kiện, danh sách trong khung Lịch sử |
| `so-khach-v7-sheet-ui.js` | đối chiếu chuyến theo nguồn booking: chuyến mới, ô khác, chuyến nguồn không còn, chuyến bộ chờ chọn sổ |
| `so-khach-v7-offset-ui.js` | cấn trừ hai sổ (CT-2SO): ô chọn sổ nguồn trong khung Ghi phiếu thu, hộp xác nhận, hủy cấn trừ |
| `so-khach-v7-edit-ui.js` | CHỜ KIỂM, sửa ô chuyến, xóa dòng, chuyển tháng |
| `so-khach-v7-hoan-tac-ui.js` | nút Xem, Hoàn tác ở dòng mờ của chuyến vừa chuyển sang tháng khác |
| `so-khach-v7-sua-phieu-ui.js` | sửa tại ô ngày, hình thức, ghi chú của phiếu thu và ngày cấn trừ; hỏi trước khi phiếu sang tháng khác (`PHIEU-ROI-O-01`) |
| `so-khach-v7-cau-hoi-mo.js` | giữ câu hỏi đổi tháng còn mở, ô ngày đang chờ chuyển tháng và chữ đã gõ qua một lần vẽ lại sổ (`HANG-DOI-GIU-SO-01`) |
| `so-khach-v7-gia-la.js` | luật đơn giá lạ (`GIA-DON-VI-01`): ngoài 1 triệu đến 1 tỷ, hay lệch từ 5 lần so với giá 90 ngày của sổ; hàm thuần, Sổ khách, dán cột giá và Việc cần làm cùng gọi |
| `so-khach-v7-gia-cho-ui.js`, `so-khach-v7-gia-cho.css` | giá lạ chờ ở ô: số chờ, câu hỏi, ô dừng và nút "n giá chưa ghi" ở dòng tổng, Enter đưa con trỏ đi đâu |
| `so-khach-v7-phi-cho-ui.js` | phụ phí chờ ở ô (`PHI-ROI-O-01`): xóa trắng, hay số làm Thành tiền của dòng sổ gốc tính lại; ô nào đang chờ, lời hỏi, thôi chờ khi sổ đổi; khung câu hỏi, nút đếm dùng chung với giá chờ |
| `so-khach-v7-con-tro.js` | luật con trỏ khi gõ giá và quay lại trả lời: nhớ mọi ô mà số kế tiếp có thể vào, còn từ hai ô thì dừng; hàm thuần, thử bằng một người gõ giả chỉ nhìn giấy, ý định gieo ngẫu nhiên (`test-so-khach-v7-con-tro.js`) |
| `so-khach-v7-hoi-gia.js` | cách trả lời an toàn của câu hỏi đổi tháng (`answers`); hộp hỏi cạnh ô giá đang chờ (`beside`) |
| `so-khach-v7-ps-ui.js`, `so-khach-v7-ps.css` | tách phụ phí theo bảng PS, phụ phí phát sinh cần xem: nhãn trong ô Khác và hộp nhỏ (PS-HOI-01, PS-O-KHAC-01) |
| `so-khach-v7-price-ui.js` | bảng giá theo ngày hiệu lực: khung Bảng giá (mở ra để đọc, đổi giá là màn riêng, `BANG-GIA-07`), điền giá theo bảng, chữ nhỏ ở ô Đơn giá |
| `so-khach-v7-so-bang-gia.js` | phần so sánh thuần của khung Bảng giá: tên nơi đi, tên shipper, hai bảng giá; không đụng trang |
| `so-khach-v7-debit-ui.js`, `debit-note-xlsx.js` | debit note theo tháng công nợ: hộp xem trước, in, ghi `.xlsx` (DEBIT-NOTE-01) |
| `so-khach-v7-vat-ui.js` | VAT của sổ: nút trên thanh bảng chuyến, hộp là bảng khoản × tháng, bấm hay kéo qua ô, hàng đầu là mức 8% hay 10% (VAT-SO-03) |
| `so-khach-v7.css` | CSS khung sổ live, tách nguyên văn khỏi khối `<style>` của `so-khach-v7-live.html` (31/10/2026), nạp trước `presence.css`; bản fixture `so-khach-v7.html` vẫn giữ `<style>` riêng vì offset sticky và bề rộng khác |

**Hợp đồng `ctx` (từ 31/10/2026).** Mỗi file phần là `window.SoKhachV7LiveParts.<tên> = ctx => { … }`: lấy trường dùng chung từ `ctx` ở đầu, trả hàm cho phần khác bằng `Object.assign(ctx, …)` ở cuối. `so-khach-v7-ctx.js` là nguồn duy nhất của hợp đồng: `FIELDS` ghi từng trường — ai ghi (lõi `core` hay phần nào; trường đọc/ghi kèm phần được gán, ví dụ `core+fee`), kiểu (giá trị, hàm, đọc, đọc/ghi, danh sách, móc), ai đọc, ý nghĩa; `PARTS` ghi thứ tự cài và các trường của phần khác mà một phần đọc ngay lúc cài. `initLive` dựng `ctx` rồi gọi `SoKhachV7Ctx.install(ctx, window.SoKhachV7LiveParts)`: cài theo `PARTS`, không theo thứ tự thẻ `<script>` — đó cũng là thứ tự trình nghe sự kiện của các phần trên `#app`, trước trình nghe của lõi — và dừng ngay với câu lỗi nêu tên khi lõi đưa thiếu/thừa trường, thiếu phần, phần đọc lúc cài trường chưa có hoặc ghi trường không khai. `test-so-khach-v7-ctx.js` quét mã từng file và đỏ khi trường đọc/ghi lệch hợp đồng. Giá trị đổi theo thời gian đọc qua getter (`ctx.snapshot`, `ctx.feeColumnIds`, `ctx.historyOpen`, `ctx.feeTypes`); khung cột hiện tại qua `ctx.columns`. Phần đang mở hộp/nhập dở cần chặn tự cập nhật thì `ctx.busyChecks.push(() => …)`. Móc (`ctx.imageClip?.()`, `ctx.priceAfterRender?.()`…) là trường phần có thể không ghi; nơi đọc gọi bằng `?.`.

**Vẽ sổ live theo vùng màn hình.** `renderSnapshot` chỉ đặt bề rộng cột, dựng thanh đầu sổ rồi gọi các phần: `monthSections` (month-ui; bảng chuyến `legacyTripRow`/`webTripRow`/`sheetPendingRows` ở trips-ui, phiếu thu `payRows` ở pay-ui), `historyList` (history-ui), sau đó các móc sau khi vẽ (`conflictsAfterRender`, `decoratePrices`, …, `monthsAfterRender`, `locAfterRender`). Tháng thu gọn không có dòng trong DOM: phần nào tìm một dòng (nhảy tới, tô, mở hỏi) gọi `ctx.showMonth(tháng)` trước. Phần dính đầu trang tính từ biến CSS `--banner`, `--bar`, `--head`, `--chips`, `--cols` trong `so-khach-v7.css`. Phần vẽ chỉ định dạng số GET trả; tiền vẫn ở model (ARCH-03 quét mọi `*-ui.js`). Thêm phần mới không sửa `so-khach-v7-ui.js`: khai trường ở `FIELDS`, thêm một dòng ở `PARTS`, thêm thẻ script ngay trên `so-khach-v7-ui.js`; CSS riêng để ở file `.css` của phần (như `presence.css`).

**Thêm file preview chỉ sửa một chỗ: thẻ `<script>`/`<link>` trong trang HTML.** Server `web/v7_ledger_api.py` phục vụ đúng các file mà trang trong `PAGES` nạp (file khác vẫn 404), test unit `test-so-khach-v7-api.js` nạp theo thứ tự thẻ của `so-khach-v7-live.html`, test trình duyệt phục vụ cả thư mục, `Deploy hao` đóng gói cả `preview/`. Trang mới thì thêm vào `PAGES`. Test trình duyệt sổ khách dùng chung máy chủ giả `so-khach-v7-browser-world.js`.

**Test sổ khách chờ lệnh ghi bằng `settled(page)`, không chờ chữ trên màn hay hẹn giờ (CHO-GHI-01).** Từ NHAP-NHANH-01 ô đổi chữ trước, lệnh ghi đi nền sau, nên chữ trên màn không cho biết lệnh đã tới máy chủ. `so-khach-v7-api.js` đếm việc ghi/đọc sổ đang chạy (hàng đợi ghi nền, lệnh thường, chuỗi giá, đọc lại sổ, nhịp vẽ bản đọc lại, ba lượt đọc phụ về muộn thì vẽ lại sổ: danh mục phụ phí, trạng thái giá, ảnh chứng từ; trình nghe của phần gửi lệnh thẳng bọc bằng `api.tracked`/`api.track`); `SoKhachV7Api.idle()` xong khi không còn việc nào. Chỉ đếm, không đổi luồng người dùng. `withPage` và `reload(page)` của `so-khach-v7-browser-world.js` chờ sẵn tín hiệu này; ca tự giữ một lượt đọc phụ thì đặt `world.holdsReads = true` rồi tự chờ. Trong test, gọi `settled(page)` trước khi đọc `posts(world)`/`world.requests` hay kiểm số sau lệnh ghi; phần mới gửi `fetch` POST thẳng thì bọc trình nghe bằng `api.tracked`. Muốn lộ chỗ còn chờ sai: `WEBDEBIT_TEST_WRITE_DELAY_MS=800` làm máy chủ giả trả lệnh ghi chậm.

**Helper chuỗi dùng chung nằm ở `cong-no-format.js`** (`CongNoFormat`, từ 31/10/2026): thoát HTML `esc`; bỏ dấu `fold` (khóa tìm kiếm, gộp ký tự lạ thành khoảng trắng) và `foldText` (giữ dấu câu và độ dài, cùng quy tắc với `fold` của `web/v7_zalo_chat.py`); `transportText`/`commodityText`; `customerLabel`/`customerLabels` (khóa `String(id)`); nhãn tháng `monthLabel` "7/2026", `monthTitle` "Tháng 07/2026", `monthTag` "T7"/"T12/2025"; ngày `dateText` "22/10/2026"; số triệu không đơn vị `millions` cho bảng ghi "Đơn vị: triệu đồng" một lần (ma trận); câu lỗi tải trang `loadError` ("Không tải được … Kiểm tra mạng rồi bấm Thử lại.", trang đặt kèm nút "Thử lại"). Mọi trang nạp `cong-no-format.js` trước script khác rồi destructure hàm cần dùng; không định nghĩa lại trong file trang (tiền vẫn ở `so-khach-v7-model.js` theo ARCH-03).

**Đọc/gửi API với lỗi tiếng Việt nằm ở `cong-no-net.js`** (`CongNoNet`, từ 23/11/2026, audit giao diện F3): `fetchJson(url, { what })`
và `postJson(url, body, { what })` trả JSON hoặc ném lỗi có câu "Không tải được <what>: mất kết nối tới máy chủ…" (mã `NETWORK`),
câu của API (mã `error` của API), hay câu theo mã HTTP khi proxy trả trang HTML; `fetchResponse`/`readJson` cho chỗ tự xét
`response.ok`; `messageOf(error, fallback)` đổi lỗi gốc của trình duyệt ("Failed to fetch", "Load failed" của Safari, JSON
hỏng) thành câu tiếng Việt ở `catch`. Không hiện `error.message` của fetch thẳng lên màn. Lệnh ghi tiền có khóa chống trùng
giữ đường riêng ("chưa rõ đã ghi"), không đi qua module này.

## Sửa bot hỏi đáp khi trả lời sai

Đặt ra 18/12/2026: 8–17/12 có 35 PR `ZALO-BOT-01`, phần lớn vá từng câu sai bằng lời dặn. Các câu kể danh sách, đếm, cộng sai được vá lần lượt (PR 1031, 1032, 1037, 1038, 1039) rồi mới tới cách gốc ở PR 1040: máy in danh sách, model chỉ chọn. Lời dặn của Hermes web đã sát trần 20.000 ký tự.

1. **Đọc câu hỏng trước khi sửa:** tab *Cần xem* trên trang Bot Zalo hay `python -B -m zalo_bot.cau_hong` trên `hao` (`tools/zalo_bot/cau_hong.py`); gom các câu cùng kiểu sai, không sửa từng câu một.
2. **Câu sai thành câu chấm trước:** `python -B -m zalo_bot.bao_sai_nhap` thêm câu vào file câu thật của [bộ chấm](../specs/zalo-bot.md#phần-6-nhật-ký-đo-nhịp-tim); sửa xong thì chấm lại đúng câu đó.
3. **Sai về số, danh sách, đếm, cộng, ngày hay chọn sổ thì sửa bằng code:** công cụ trả sẵn con số hay danh sách, bộ kiểm số, máy in danh sách. Không thêm câu vào lời dặn cho loại sai này. Lời dặn chỉ dùng cho văn phong và cách hỏi lại.
4. **Một kiểu sai đã vá bằng lời dặn mà còn tái hiện** thì chuyển sang code, không vá lời dặn lần hai.

## Lint và lệnh check

`npm run check` ở gốc repo chạy các bước sau theo thứ tự: file mới đã `git add` (`lint:git`), `ruff check`, luật nghiệp vụ
(`scripts/check-business-rules.js`), link tài liệu (`scripts/check-doc-links.js`), cấu trúc initiative (`scripts/check-product-initiatives.js`), cỡ chữ tối thiểu
(`scripts/check-font-size.js`), token CSS (`scripts/check-css-tokens.js`), secrets và dữ liệu thật (`scripts/check-secrets.js --all`), `eslint`, trần số dòng (`lint:len`), kiểu JavaScript (`lint:ts`), kiểu Python (`lint:pyr`), `unittest` của `cong-no-web-handoff/tests`,
`node --test` cho model JS, rồi bộ test trình duyệt Playwright (`test:browser`; bộ `test:viewer` của viewer M1 đã bỏ 18/11/2026).
Máy chưa cài lại từ khi `package.json` thêm `pyright` và `typescript` thì hai bước kiểu báo thiếu gói: `npm ci --ignore-scripts`.
Từ 19/11/2026 (audit kiến trúc, A11) thiếu Python hoặc chưa tải Chromium là **FAIL** kèm câu thiếu gì và cách cài theo
README, không còn SKIP: trước đó máy thiếu công cụ vẫn thoát 0 dù không chạy tầng test. Cố ý chạy thiếu thì bỏ bằng
`--skip=<mã bước>` (`test:py`, `test:browser`...): bước đó in SKIP, mã thoát vẫn 0 nhưng tổng kết in dòng `CHƯA ĐỦ` kèm
các mã đã bỏ — xanh khi đó chỉ nói về các bước đã chạy, không dùng làm bằng chứng đủ kiểm.
`npm run lint` chạy riêng các bước lint khi đang sửa dở (bước kiểu Python khi đó chỉ kiểm file đã đổi).

### Test trình duyệt chạy trên GitHub

Người dùng chốt 9/12/2026: agent làm trên PC của người dùng không chạy bộ test trình duyệt đầy đủ nữa. Lý do: `node --test`
chạy song song mỗi file một Chromium (máy 12 luồng là 11 file), một lượt check ăn khoảng 3–4 GB RAM, hai phiên cùng chạy
lên khoảng 6–8 GB trên máy 16 GB đang dùng việc khác. Job `javascript` trên GitHub đã chạy đủ bộ này cho mọi PR đổi mã (khoảng 5
phút, từ 25/12/2026 chia hai máy) và `ci-ok` là check bắt buộc trước merge, nên lượt chạy ở PC là lặp lại.

- Trước khi kiểm bản cuối, cập nhật nhánh làm việc với `origin/main`. Nếu có xung đột, giải quyết và hoàn tất merge trước. Với bản sửa lỗi, chạy lại test tái hiện đúng lỗi trên bản vừa đồng bộ. Test đỏ thì sửa và chạy lại test đó.
- Khi các bước trên đã thành công, chạy một lượt `npm run check:may` ở nền trong cùng worktree (Claude Code dùng Bash với `run_in_background: true`). Chờ kết quả của lượt đó, kiểm mã thoát 0 trước khi mở PR. Nếu bản được kiểm thay đổi, kiểm lại trên bản mới.
- Ở PC: `npm run check:may` (= `node scripts/check.js --skip=test:browser --py-lien-quan`). Tổng kết in `CHƯA ĐỦ` cho
  `test:browser`, và cho `test:py` khi [chỉ chạy một phần](#test-trên-pc-thay-nhau-chạy): đúng ý, không phải lỗi. Sửa giao diện màn nào thì chạy thêm riêng file test trình duyệt của màn đó: `node --test <file>`.
- Bằng chứng đủ kiểm là `ci-ok` xanh trên PR. Đỏ thì đọc log CI, chạy lại riêng file đỏ ở máy, sửa rồi push một lần.
- Máy khác (CI, máy dev không chạy việc khác) vẫn dùng `npm run check` đầy đủ. Không chuyển bộ test sang `hao` hay runner
  tự host.

### Test trên PC thay nhau chạy

**Nguồn:** `scripts/luot-test.js`, `scripts/py-tests-lien-quan.js` ([`LUOT-TEST-01`](decisions/luot-test-01.md)). Không phải nhớ gì:
gọi test như cũ, kể cả `node --test <file>`.

- **Chờ lượt:** cả máy chạy tối đa 4 file test trình duyệt và 2 lượt cả bộ (unittest Python đủ bộ hay `run-tests.js unit`) cùng
  lúc. Hết chỗ thì test in `Chờ lượt test (…)` rồi tự chạy khi có chỗ. Chưa thấy test chạy mà có dòng này thì chờ, đừng gọi lại.
  Chờ quá 10 phút thì chạy luôn. Tiến trình bị kill thì hệ điều hành trả chỗ ngay, không có file khóa nào phải dọn.
- **Không xếp hàng:** GitHub, lượt gọi thẳng `python -m unittest`, harness PostgreSQL, `flaky-repeat.js`. Cần chạy ngay một lượt khác:
  đặt `WEBDEBIT_CO_LUOT=1` trước lệnh.
- **`check:may` bớt phần thừa:** nhánh chỉ đổi `.js`, `.css`, `.html`, `.md` thì `test:py` chỉ chạy file test có đọc file vừa đổi.
  Đổi loại file nào khác thì chạy đủ bộ. GitHub luôn chạy đủ. Muốn chạy đủ ở máy: `npm run check -- --skip=test:browser`.

### Ba bẫy máy dev

Từ 6/12/2026 lệnh tự chặn hoặc tự tránh ba bẫy dưới đây, không còn là việc phải nhớ:

- `lint:git` đỏ khi còn file mới chưa `git add` (trừ file trong `.gitignore`): luật nghiệp vụ, quét secrets và test đường
  release chỉ quét file git đã biết, nên file mới từng lọt ở máy rồi đỏ trên CI. Câu báo liệt kê file.
- `lint:py` đỏ trước khi chạy khi `ruff --version` khác bản ghim trong `requirements-dev.txt`, kèm lệnh `uv run` chạy đúng
  bản: ruff lệch bản báo lỗi ở file không ai sửa.
- Trên Windows, mọi bước chạy với thư mục `bash` của Git đứng đầu PATH: từ PowerShell, `bash` vốn là trình khởi chạy WSL
  làm các test gọi shell đỏ giả.

**Thư mục tạm của test phải tự dọn** (từ 26/12/2026; trước đó mỗi lượt test để lại khoảng 400 thư mục trong Temp): trong
`cong-no-web-handoff/tests/`, `ruff` (TID251) cấm `tempfile.mkdtemp`, dùng `self.enterContext(tempfile.TemporaryDirectory())`.
Test JS xóa ở `after`, không bọc `catch` rỗng: xóa không được thì phải đỏ. Test tạo repo git thử gọi git kèm
`-c core.hooksPath=/dev/null`, vì hook riêng của máy có thể để tiến trình nền giữ thư mục.

**Cỡ chữ** (từ 23/11/2026, audit giao diện F6): `check-font-size.js` đỏ khi CSS hay HTML giao diện trong
`cong-no-web-handoff/preview/` có `font-size`/`font:` dưới 13px (px hoặc rem; pt của bản in debit note không xét). Thang chữ
theo mục 4.4 của [audit UX](ux-audit-2026-10-31.md#44-hệ-thống-thiết-kế-dùng-chung-mở-rộng-designmd-cho-cả-sáu-trang): chú thích 13px
là tối thiểu, chữ trong bảng và cạnh số 14px — mức 14 máy không phân biệt được nên vẫn do người review. Chỗ còn nợ của file
phiên khác đang sửa ghi ở `PENDING` trong script; dòng nợ đã sửa mà chưa bỏ cũng làm bước đỏ.

**Token CSS chỉ được giảm** (từ 25/11/2026, người dùng chê giao diện "lộn xộn, trông như AI"): `check-css-tokens.js` đếm
trong cùng phạm vi với bước cỡ chữ năm loại giá trị tự đặt: màu viết thẳng ngoài khai báo biến `--ten:` (trắng, đen không
tính), cỡ chữ ngoài thang 13/14/15/16/18/22/28, bo góc bằng số ngoài `var(--radius)` (0, 50%, viên thuốc không tính), viền màu
một bên dày từ 2px, và điểm gãy ngoài bộ (từ 18/12/2026, [`CHUAN-GIAO-DIEN-01`](decisions/chuan-giao-dien-01.md)): điều kiện
bề rộng của `@media` chỉ được là `max-width` 760 / 1100 / 1599 hoặc `min-width` 761 / 1101 / 1600, tính bằng px; loại này xét
thêm chuỗi bề rộng trong file JavaScript của trang (đưa vào `matchMedia`), `@container` không tính. Mỗi file có mức trần trong `scripts/css-tokens-baseline.json`; file mới có trần 0. Vượt trần thì đỏ kèm
dòng; dưới trần cũng đỏ, kèm lời nhắc chạy `node scripts/check-css-tokens.js --update` để hạ mức (lệnh này không nâng mức).
Hai PR cùng hạ một file thì gộp `main` rồi chạy lại `--update`. Cách chọn token và những gì nên bỏ: skill
[`thiet-ke-ux`](../.claude/skills/thiet-ke-ux/reference/chong-giao-dien-ai.md).

**Thành phần giao diện dùng chung** (từ 18/12/2026, `CHUAN-GIAO-DIEN-01`): ô tiền, bảng trên màn hẹp, viên lọc, nhãn, số
đếm, nút, ô nhập, hộp thoại và menu lấy từ `cong-no-format.js` (`money`, `moneyHtml`), `cong-no-thanh-phan.css` / `.js` và
`CongNoModal.open` của `cong-no-modal.js`, `CongNoMenu.open` của `cong-no-menu.js`; màn không tự dựng bản riêng. Quy ước ở
[`mockups/DESIGN.md`](../cong-no-web-handoff/preview/mockups/DESIGN.md#thành-phần-chuẩn), kiểm kê và việc của từng màn ở
[spec](../specs/chuan-hoa-giao-dien.md). Xem mọi thành phần ở mọi trạng thái: mở thẳng file
`cong-no-web-handoff/preview/thanh-phan-mau.html` từ ổ đĩa (dữ liệu giả, không cần máy chủ); sửa thành phần chung thì chạy
`node --test cong-no-web-handoff/preview/test-thanh-phan-mau-browser.js` (menu: `test-cong-no-menu-browser.js`).

**Kiểu Python** (từ 8/12/2026): `check-py-types.js` chạy pyright (cài từ npm, ghim đúng bản trong `package.json`), chế độ
basic, trên `cong-no-web-handoff/web` và `cong-no-web-handoff/tools`. `pyrightconfig.json` cố định Python 3.13 và nền Linux;
pyright không nhìn gói Python của máy, nên máy Windows và CI ra cùng một số lỗi. Mỗi file có mức trần số lỗi trong
`scripts/py-types-baseline.json` (lúc đặt: 728 lỗi trong 120 file); file không có trong đó trần 0. Vượt thì đỏ kèm dòng;
dưới trần cũng đỏ, chạy `node scripts/check-py-types.js --update` để hạ mức (không nâng). Tách file thì mã chuyển sang file
mới phải 0 lỗi; đổi tên nguyên file thì sửa tay khóa trong file mức trần. `npm run lint` chỉ kiểm file `.py` đã đổi so với
`origin/main` (đổi cấu hình, `package-lock.json` hay mức trần thì kiểm đủ); `npm run check` kiểm đủ, khoảng 20 giây.
Không thêm `--threads` của pyright: cùng một mã mà mỗi lượt ra một số khác. PR nâng pyright (Dependabot) có thể đổi số
lỗi: sửa lỗi mới, hoặc xóa file mức trần rồi `--update` để đặt lại và nói rõ trong PR.

**Kiểu JavaScript** (từ 8/12/2026): `check-js-types.js` chạy `tsc --noEmit` (`tsconfig.json`), chỉ báo lỗi ở file trong
`preview/` có `// @ts-check` ở đầu. Mười model tính tiền bắt buộc giữ chỉ thị đó (`MONEY_MODELS` trong script). Bật thêm
file: thêm dòng `// @ts-check`, chữa bằng JSDoc, không đổi hành vi; biến toàn cục dùng chéo giữa các file khai ở
`preview/types/globals.d.ts`. Không bật `noImplicitAny`: tham số chưa chú thích là `any`, máy chỉ kiểm phần suy ra được và
`null`. Sửa file nguồn của gói Sổ khách thì chạy lại `node scripts/build-so-khach-pack.js`.

**Trần số dòng** (từ 8/12/2026): `check-file-lines.js` đếm file `.py`, `.js`, `.mjs`, `.cjs`, `.gs` git đã theo dõi, trừ test
và file gói sinh. File mới không quá 600 dòng (lúc đặt, chín phần mười file mã dưới 555 dòng). File lúc đặt đã trên 600 có
mức trần trong `scripts/file-lines-baseline.json`: file 601–1.000 dòng được dài tới 1.000, file trên 1.000 dòng không được
dài thêm. Vượt thì tách theo trách nhiệm. File bớt từ 50 dòng trở lên thì bước đỏ để nhắc chạy
`node scripts/check-file-lines.js --update`: trần mới là số dòng hiện tại nếu còn trên 1.000, là 1.000 nếu còn 601–1.000,
và dòng đó bị bỏ nếu còn từ 600 trở xuống; lệnh này không nâng mức, không thêm file. Đổi tên file có mức trần thì sửa tay
khóa, giữ nguyên số.

**Dữ liệu thật trong tài liệu** (từ 18/11/2026, sau khi gỡ tổng nợ, số tiền khách, tên khách và số container thật khỏi
nhật ký triển khai và spec): `check-secrets.js` bắt số tiền nhóm chấm từ 7 chữ số (dạng `x.xxx.xxx` trở lên, trừ cỡ file ghi
kèm "byte") và số container 4 chữ hoa + 7 số trong `docs/`, `specs/`, `contexte/`, `livrables/` và mọi file `.md`. Ghi số đếm,
mã sổ hoặc câu giữ ý ("tổng nợ không đổi", "bằng tổng Sheet"). Dữ liệu giả cố ý (ví dụ trong spec, fixture tổng hợp) khai
trong chính file đó bằng `<!-- du-lieu-gia: <giá trị> ... -->`; mã chủ container bịa `MAUU`, `HTHU`, `ALTU` được bỏ qua sẵn.
File dưới `specs/v7-backend/` thì khai ở `FAKE_VALUES_BY_FILE` trong script, không thêm dòng khai vào file: mọi thay đổi ở
thư mục đó làm `Deploy hao` dừng ở cổng triển khai tay.
Lưới thô: số viết liền, nhóm phẩy, tiền rút gọn ("43,5 triệu") và số booking vẫn do người review; tên khách xem đoạn dưới.

**Tên khách thật** (từ 18/11/2026): trong cùng phạm vi tài liệu, `check-secrets.js` bắt tên khách theo một danh sách
**không nằm trong repo** (repo public). Nguồn, theo thứ tự: biến `WEBDEBIT_TEN_KHACH` (CI lấy từ secret cùng tên của repo
ở job `javascript`; `scripts/check.js` chỉ đưa biến này cho bước `lint:sec`), rồi file `webdebit-ten-khach.txt` trong
thư mục git chung (`git rev-parse --git-common-dir`, tức `.git/` của checkout chính): mọi worktree của bản clone dùng chung
file đó và Git không theo dõi gì trong thư mục này. Mỗi dòng một tên; dòng trống và dòng bắt đầu bằng `#` bỏ qua.

- So như so tên tab: bỏ dấu, `đ` thành `d`, không phân biệt hoa thường; khoảng trắng và dấu câu là ranh giới từ, khớp trọn
  từ (tên viết trong slug tên file cũng bị bắt). Tên dưới 6 chữ/số, hoặc chỉ một từ dưới 8 chữ, bị bỏ: bỏ dấu rồi thì trùng
  chữ thường gặp.
- Báo khớp chỉ in `file:dòng [customer-name #n]`, `n` là số dòng của tên trong danh sách; không bao giờ in tên. Tên đủ dài
  mà vẫn trùng một cụm từ thường gặp (báo nhầm) thì xóa dòng `n` khỏi file và secret. Không khai tên trong tài liệu để được
  bỏ qua: dòng khai chính là chỉ đường tới tên đó.
- Không có danh sách thì bước in `BỎ QUA customer-name` và không đỏ vì lý do đó. PR từ fork và PR của Dependabot không
  nhận secret của repo nên luôn bỏ qua; lượt push lên `main` và PR từ nhánh trong repo thì có.
- CI chỉ thấy tên khi nhánh đã lên GitHub, lúc đó diff của PR đã public. Máy có file danh sách thì chạy `npm run check`
  (hoặc `node scripts/check-secrets.js` trên diff đã stage) trước khi push.
- Dựng hoặc cập nhật danh sách: tên sổ khách V7 (cột `name` của `sokhach.customer`, phiên chỉ đọc), `display_name` và
  tên khác (`aliases`) trong file ánh xạ tên khách (`WEBDEBIT_CUSTOMER_NAME_MAPPING_PATH`) trên `hao`; ghi thẳng vào file
  danh sách, chỉ giữ tên đủ ngưỡng và bỏ tên trùng sau chuẩn hóa, không in ra màn hình hay log. Chạy
  `node scripts/check-secrets.js --all`, xử lý từng `#n` (tên thật thì sửa tài liệu, báo nhầm thì xóa dòng), rồi mới
  `gh secret set WEBDEBIT_TEN_KHACH < <file danh sách>` từ chính file đó để `#n` trên CI và ở máy trùng nhau. Đọc từ
  `hao` và tạo, sửa secret đều hỏi người dùng trước. Secret ĐÃ TẠO 18/11/2026 (người dùng đồng ý), 312 tên.

CI gọi đúng `npm run check` (job `javascript` trong `.github/workflows/test.yml` — kết quả gom vào job `ci-ok`, required check duy nhất). Nếu CI gọi một lệnh
khác thì màu xanh ở máy không còn nói lên điều gì — đổi bước kiểm thì đổi ở `scripts/check.js`,
không đổi riêng trong workflow. Ngoại lệ duy nhất: `--skip=<mã bước>` (ví dụ `test:py`) để job không chạy lại bước
mà job khác đã chạy cùng môi trường; mã gõ sai thì lệnh dừng với mã 2 chứ không im lặng bỏ bước. Ở máy chỉ dùng cờ này
khi cố ý chạy thiếu (xem trên) và báo kết quả kèm dòng `CHƯA ĐỦ`. Mọi job của `test.yml` phải nằm trong `needs` của
`ci-ok`; `scripts/test-check-gates.js` đỏ nếu quên (audit kiến trúc 19/11/2026, A09: job `postgres-v7-xuat-so` từng thiếu).

### Quét bố cục cả web

Người dùng chốt 18/12/2026 "cải thiện lại hết" giao diện sau một lượt chấm UX/UI bên ngoài. Điểm yếu có bằng chứng rõ nhất là màn
hẹp: người kiểm thử đi web thật ở 1920, 800 và 390px và gặp cột bị khuất, bảng 860px nằm trong vùng 325px, hai thanh cuộn ngang
cùng lúc, dải tab bị cắt, nút nằm ngoài khung. Mỗi lần sửa một màn thì lỗi cùng loại vẫn còn ở màn khác vì không có gì quét cả
web, nên có bộ quét: `cong-no-web-handoff/preview/test-quet-bo-cuc-browser.js` (chạy trong `npm run test:browser`, tức là trên
GitHub) cộng `scripts/quet-bo-cuc.js` (lệnh chạy tay), `scripts/quet-bo-cuc-do.js` (hàm đo chạy trong trang) và mức trần
`scripts/quet-bo-cuc-baseline.json`.

- **Quét gì:** mỗi trang trong `preview/` có dữ liệu giả ở `preview/ban-thu-du-lieu/` được dựng thành bản thử (`ban-thu.js`, cùng
  đường với skill `kiem-chung-web`) và mở ở ba cỡ 390×844, 800×900, 1280×800. Trạng thái mặc định là trạng thái đầu của bản đồ màn
  (`.claude/skills/kiem-chung-web/man/`); trạng thái đổi bố cục (mở nhóm, đang lọc, mở hộp thoại, màn khác của ngăn phải) khai ở
  `THEM_TRANG_THAI` trong script, chạy lại đúng các bước của bản đồ; trang chưa có bản đồ thì kịch bản riêng ở `KICH_BAN_RIENG`.
  Bước của bản đồ viết cho cửa sổ rộng mà màn hẹp bố trí khác (nhóm gập, bảng nằm trong thẻ phải bấm mở, viên bỏ lọc ở dải ghim
  trên đầu) thì `BUOC_HEP` đổi bước cho cửa sổ dưới 761px; bước không chạy được ở một cỡ thì lượt đó ghi vào `boQua`, không phải
  lỗi bố cục. `waitFor` hỏng ở trạng thái mặc định ở cỡ hẹp thì vẫn đo trang như đã nạp.
- **Trang mới phải vào bộ quét.** Trang `.html` trong `preview/` mà không có dữ liệu giả (`ban-thu-du-lieu/<tên>.js`, chỉ số bịa) và
  không nằm trong `LOAI_TRU` (kèm lý do thật) thì `scripts/test-quet-bo-cuc.js` đỏ và lệnh quét thoát mã 1. Làm theo thứ tự: viết
  dữ liệu giả cho trang (xem mẫu ở các file cùng thư mục), chạy `node scripts/quet-bo-cuc.js --trang <tên>` xem trang dựng đúng, rồi
  `node scripts/quet-bo-cuc.js --update --nhan-trang <tên>.html` để ghi lỗi hiện có của riêng trang đó làm mức trần đầu tiên (không
  có cờ này, `--update` từ chối vì lỗi mới). Trang không dựng được bằng `ban-thu.js` hay người dùng không mở thì ghi `LOAI_TRU`.
- **Sáu loại lỗi** (`KINDS` trong `scripts/quet-bo-cuc.js`; dung sai 2px, riêng trang cuộn ngang đo từng px): `trang-cuon-ngang`
  (`scrollWidth` lớn hơn cửa sổ); `khoi-bi-cat` (bảng, nút, chữ không xuống dòng rộng hơn khung `overflow: hidden/clip`; chữ và liên
  kết có `text-overflow: ellipsis` là cắt có chủ đích, không tính); `cuon-long` (trang cuộn ngang mà một khung bên trong cũng cuộn
  ngang, hoặc khung cuộn nằm trong khung cuộn); `ngoai-khung` (nút, link, ô nhập, tiêu đề cột nằm ngoài khung nhìn hoặc ngoài
  khung chứa mà không nằm trong khung cuộn ngang); `dai-bi-cat` (dải tab/viên lọc: một hàng từ ba nút, hoặc `role=tablist`, có mục
  không tới được; khung cuộn mà `scrollbar-width: none` cũng tính vì người dùng chuột không có cách cuộn và không thấy còn mục).
  Loại thứ sáu `bang-cuon-hep` thêm ngoài năm loại giao: bảng trong khung cuộn ngang mà khung chỉ cho thấy dưới hai phần ba
  bề rộng bảng và cột đầu không ghim bên trái (ca "bảng 860px trong vùng 325px" của Việc cần làm là khung cuộn có chủ đích nên năm loại kia không thấy). Bảng cuộn mà ghim cột đầu (ô đầu dòng `position: sticky`, `left` khác `auto`, ở dòng đầu và dòng cuối) được miễn: đó là mẫu bảng đã chốt ở `CHUAN-GIAO-DIEN-01`, cuộn mà vẫn thấy tên dòng. Mục
  của dải tab chỉ tính ở `dai-bi-cat`, không tính lại ở `khoi-bi-cat` và `ngoai-khung`.
- **Chưa đo, đã kiểm tay: phần tử bấm được bị phần tử khác đè.** Người kiểm thử 18/12/2026 thấy ở Tổng quan 390px đang lọc chồng viên
  thứ ba và dấu ✕ bị nút "Bỏ hết" che; bộ quét không bắt vì nó đo tràn và cắt, không đo đè. Kiểm lại trên `main` sau #1077/#1079:
  dải viên bỏ lọc xuống dòng, "Bỏ hết" nằm cạnh viên cuối, không che (dò `elementFromPoint` ở tâm mọi nút, link, ô nhập ở trạng thái
  đó: chỉ còn ô lọc trượt dưới dải ghim khi cuộn, đúng ý của dải ghim). Nên chưa thêm loại đo thứ bảy; gặp ca che thật thì thêm loại
  dò `elementFromPoint` ở tâm (bỏ vùng `sticky`/`fixed`) kèm test, như các loại hiện có.
- **Mức trần chỉ được giảm**, làm như `check-css-tokens.js`: file mức trần ghi theo `trang#trạng-thái` → cỡ → loại → số lượng
  (và `boQua`). Lỗi mới hay nhiều hơn thì đỏ, in trang, cỡ, phần tử và số px thò ra; hết lỗi mà file còn ghi thì cũng đỏ kèm lời
  nhắc `node scripts/quet-bo-cuc.js --update` (hạ mức, không nâng; còn lỗi mới thì từ chối). Trang mới có trần 0. Mức trần đếm
  số chỗ, không đếm px: một chỗ tệ hơn nhưng không thêm chỗ thì máy không thấy, người review xem `--json <file>` (mọi chỗ kèm số px).
  Một thành phần dùng chung (ví dụ dải tab của nav quản trị) lỗi thì lỗi lặp ở mọi trang có nó; sửa một chỗ hạ mức trần ở nhiều trang.
- **Chạy riêng:** `node --test cong-no-web-handoff/preview/test-quet-bo-cuc-browser.js` (khoảng 40 giây, một Chromium), hoặc
  `node scripts/quet-bo-cuc.js [--trang <chuỗi trong tên trang>]` để xem bảng số lỗi theo trang và cỡ. Phần không cần trình duyệt
  (so mức trần, danh sách quét, hình dạng file mức trần) ở `scripts/test-quet-bo-cuc.js`, nằm trong bộ test đơn vị.
- **Vì sao kết quả giống nhau trên Windows và Linux.** Runner Ubuntu không có Segoe UI nên chữ rơi về DejaVu Sans, rộng hơn khoảng
  20%; Linux còn làm tròn bề rộng ký tự theo hinting còn Windows để phần lẻ. Nếu để trình duyệt tự chọn phông thì cùng một trang cho
  số lỗi khác nhau trên hai máy và mức trần không giữ được. Cách chọn: bộ quét tự đặt một phông cố định cho mọi máy: DejaVu Sans
  (thường và đậm; cắt còn chữ Latin, tiếng Việt, dấu câu, mũi tên, ký hiệu: `scripts/quet-bo-cuc-phong/*.woff`, 230 KB, giấy phép
  DejaVu ở `LICENSE_DEJAVU`) nhúng dạng `data:` vào đầu bản thử, trước mọi script của trang (trang đo chữ lúc nạp không thấy phông
  của máy), cùng `text-rendering: geometricPrecision` để Linux không làm tròn. Chọn DejaVu vì đó đúng là phông CI Linux đang dùng
  nên mức trần chặt như CI (rộng hơn Segoe UI của người dùng: một số lỗi trong danh sách có thể không hiện trên máy họ, và ngược
  lại chỗ vừa khít ở bản thử là chỗ chắc chắn vừa ở máy họ). Đã chứng minh: 12/2026 chạy cùng mã trên Windows (Chromium 1259) và
  trong WSL Ubuntu (headless shell 1248) cho cùng từng chỗ lỗi và cùng số px (chênh tối đa 0px). Một ca trong file test đo
  bề rộng hai chữ mẫu để bắt phông bị đổi hay không nạp.
- **Giờ cố định:** `page.clock.install({ time })` một mình không dừng giờ (Playwright vẫn để đồng hồ chạy theo giờ thật), nên bộ
  quét gọi thêm `pauseAt`; timer của trang chỉ chạy khi test cho chạy (`runFor`, và một ticker trong lúc một bước đang chờ). Dữ
  liệu giả tính ngày theo `Date.now()` nên ngày cố định (16/12/2026, giờ Việt Nam) giữ số và nhãn ngày không trôi. Múi giờ
  `Asia/Ho_Chi_Minh`, tắt hoạt ảnh, mỗi lượt một context mới (không lẫn trạng thái).
- **Khi đỏ trên CI mà xanh ở máy:** chạy lại riêng file test; nếu vẫn xanh thì so phiên bản Chromium và `npm ci` (bản
  Playwright ghim trong `package.json`), vì bộ quét không phụ thuộc phông. Không đẩy thử từng lần.

### Xem trực tiếp lúc đang sửa

Người dùng chốt 23/12/2026 (chat): muốn xem Claude đang đổi gì ngay ở máy, không đợi lên web mới thấy. Sửa giao diện thì mở trang
xem **trước khi sửa dòng đầu tiên** và để mở tới lúc xong.

- **Lệnh:** `node scripts/xem-truc-tiep.js`, chạy nền từ worktree đang sửa; lệnh in ra địa chỉ `http://127.0.0.1:<cổng>/`. Mở địa chỉ
  đó trong khung Browser của app Claude, thêm `#<màn>` để vào đúng màn (tên file trong `preview/ban-thu-du-lieu/`, ví dụ
  `#so-khach-v7-live`; thêm `/gia` để mở với dữ liệu giả).
- **Web thật** (mặc định khi máy có `WEBDEBIT_WEB_URL`): Trước là web đang chạy, Sau là chính web đó với đúng những file nhánh đã sửa.
  Người dùng báo ngày 23/12/2026 rằng bản xem thử thiếu thứ web thật đang có nên khó sửa giao diện; ở đây file nào nhánh không đụng thì
  lấy thẳng từ web thật, nên không thiếu được. Trước và Sau luôn mở cùng sổ, cùng tháng. Web có bản mới thì chừng một phút sau tự nạp lại.
- **Dữ liệu giả:** bản thử của `ban-thu.js`, dùng khi cần thử ghi phiếu, sửa giá hay chụp ảnh. Trước là `origin/main`.
- **Trang có gì:** ô chọn màn (nhóm "Đang sửa" ở trên), nút Trước / Sau đổi tại chỗ, cỡ Máy tính (ít nhất 1280px, thu nhỏ cho vừa khung)
  và Điện thoại (390px). Lưu file nào trong `preview/` là bản Sau tự nạp lại; màn về trạng thái lúc mới mở, hộp đang mở sẽ đóng. Sổ
  khách tự gộp gói trong RAM, nhưng trước khi commit vẫn phải chạy `node scripts/build-so-khach-pack.js`.
- **Mở lần đầu có thể mất vài giây** (đo được gần 8 giây khi máy đang chạy test): trang ghi "Đang mở màn…"; quá 10 giây thì ghi chưa mở
  được và có nút Thử lại.
- **Nhánh cũ hơn `main`:** file chỉ `main` mới sửa thì bản Sau tự lấy ở `main`. File cả hai bên cùng sửa thì trang hiện dải vàng "cần gộp
  main": gộp `origin/main` vào nhánh rồi mới xin người dùng góp ý.
- **Giới hạn:** Web thật chỉ xem, mọi lệnh ghi bị chặn ở máy, và chưa có phần máy chủ hay DB mà nhánh sửa. Khung có tên khách, số tiền
  thật: agent không chụp ảnh, không đọc chữ trong khung đó; cần ảnh thì dùng Dữ liệu giả. Dữ liệu giả không chứng minh tiền tính hay ghi
  đúng. Địa chỉ chỉ mở được trên máy đang chạy lệnh và tắt theo phiên; bản xem lâu dài vẫn gắn vào thẻ Theo dõi việc.

### Soi web thật

Người dùng chốt 19/12/2026 ("mở web lên xem UI UX hiện tại trên web prod thì sẽ chính xác hơn", rồi "Làm luôn"): việc giao diện bắt đầu
bằng soi web thật để tìm chỗ cần sửa, rồi sửa và thử trên bản thử. Lý do có số đo: hôm đó bộ quét trên bản thử sạch lỗi mà trang
Thông tin cty thật dài hơn 40 màn hình, tên khách rớt tới 6 dòng, vì dữ liệu giả có tên 10 chữ còn tên thật dài tới 80.

- **Lệnh:** `node scripts/soi-web-that.js [--trang <tên,…>] [--so <mã,…>|het] [--ban-sua] [--anh <thư mục>] [--json <file>]`, chạy ở máy
  vào được web (`WEBDEBIT_WEB_URL`). Nó mở trang thật ở 390, 800, 1265, 1905px, đo bằng cùng bộ đo của bản thử và **chỉ in chỗ bản thử
  không có**: chữ rớt dòng, bị cắt, khó đọc, mục cao hơn một màn, trang thật dài gấp đôi bản thử. `--so het` đi hết mọi sổ khách (vài phút).
- **Trước khi merge một PR giao diện:** chạy lại với `--ban-sua` trên trang đã sửa: CSS, JS, HTML lấy từ worktree, dữ liệu lấy từ web thật.
- **Thấy "dữ liệu giả ngắn hơn thật"** thì kéo dữ liệu giả của trang đó cho giống hình dạng thật (độ dài tên, số dòng, số khách; chỉ dùng
  số đếm, không chép nội dung) trong cùng PR, để bộ quét và CI giữ được lỗi đó về sau.
- **Chỉ đọc và không lộ chữ:** mọi lệnh không phải GET, nhịp `/presence` và lượt ra máy chủ khác bị chặn trong trình duyệt của lệnh; kết quả
  chỉ có tên phần tử và số đếm; ảnh chỉ chụp sau khi xáo mọi chữ và số (trừ nhãn có sẵn trong mã nguồn), đặt ngoài repo. Ảnh đó để tự
  xem, không gắn vào thẻ việc hay PR; ảnh Trước/Sau vẫn lấy từ bản thử.
- **Không thay bản thử và CI:** web thật không bấm được lệnh ghi, không có trạng thái lỗi hay trống theo ý muốn. Lệnh chỉ đo trang lúc vừa
  mở; hộp thoại và menu vẫn đo bằng bản đồ màn trên bản thử. Không chạy trong CI (runner không vào được web).

### Chụp trước và sau của một trang

Dùng khi sửa một trang của web: chụp và đo cùng trạng thái, cùng dữ liệu giả, ở bản trước (`origin/main`) và bản đang sửa. Chỉ dòng `MỚI` trong báo cáo là do lần sửa này.

1. Trạng thái cần chụp khai ở mục `## Ảnh chụp giao diện` của spec (mẫu `specs/_template.md`). Sửa nhỏ không có spec thì viết riêng mục đó vào một file `.md` ở thư mục tạm. Khung nên có `[1265, 560]` và `[390, 844]`.
2. Trang chưa có dữ liệu giả thì thêm vào `cong-no-web-handoff/preview/ban-thu-du-lieu/`, chỉ số bịa. Dữ liệu phải có dòng dài, dòng thiếu, tháng trống.
3. Chạy từ gốc worktree, `$S` là thư mục tạm ngoài repo:

   ```bash
   P=cong-no-web-handoff/preview; D=$P/ban-thu-du-lieu/<trang>.js; mkdir -p "$S/truoc" "$S/sau"
   node $P/ban-thu.js --trang <trang>.html --du-lieu $D --tu origin/main --ra "$S/truoc/trang.html"
   node $P/ban-thu.js --trang <trang>.html --du-lieu $D --ra "$S/sau/trang.html"
   node scripts/ui-capture.js --spec <spec.md> --root "$S/truoc" --out "$S/ui-before" --label before
   node scripts/ui-capture.js --spec <spec.md> --root "$S/sau" --out "$S/ui-after" --label after --compare "$S/ui-before/report.json"
   ```

4. Đọc `$S/ui-after/checks.md`: cỡ chữ, tương phản, từ kỹ thuật lọt lên màn, vùng bấm, chữ rớt dòng, khối bị cắt, mép lệch 1–6px, thẻ lồng thẻ, hai hàng thẻ chia cột khác nhau. Còn dòng MỚI thì sửa, hoặc nói lý do giữ lại. Lệnh này luôn thoát 0, nên phải đọc báo cáo.
5. Mở từng ảnh. Trạng thái không dựng được bằng dữ liệu giả thì ghi NOT TESTED.

Kiểm thêm: lái màn bằng skill [`kiem-chung-web`](../.claude/skills/kiem-chung-web/SKILL.md), `node scripts/quet-bo-cuc.js --trang <tên>` ([quét bố cục](#quét-bố-cục-cả-web)), rồi [soi web thật](#soi-web-thật) với `--ban-sua` trước khi merge.

### Kiểm giao diện Sổ khách

Một lệnh cho bản thử Sổ khách ([`28-color-playground.html`](../livrables/phase-04c-so-khach/28-color-playground.html)), ai chạy cũng ra như nhau. Lệnh mở bản đang sửa ở sáu cỡ màn với mười sáu loại dữ liệu giả, đi luồng bằng chuột và bàn phím, rồi so với bản trước. Không gọi mạng, không đụng sổ thật. Kết quả nói về bản thử, không nói gì về web đang chạy.

| Lúc nào | Lệnh |
|---|---|
| Đang sửa dở (hai cỡ màn, hơn 10 giây) | `npm run check:ui:so-khach -- --nhanh` |
| Trước khi đưa người dùng xem (đủ sáu cỡ, khoảng 1 phút) | `npm run check:ui:so-khach -- --sua "Phiếu thu,Hộp thoại"` |
| Sửa bộ kiểm, hoặc đổi tên lớp hay hàm của bản thử | `npm run check:ui:so-khach -- --tu-kiem` |

- `--sua` là các khối định sửa; khối khác mà đổi thì báo. Tên khối: Menu trái, Đầu sổ, Dải tháng, Tổng kết tháng, Phiếu thu, Thanh bảng, Bảng chuyến, Hộp thoại. Không ghi thì phép kiểm này là NOT TESTED.
- `--truoc` là bản để so: ref git, một file HTML, hoặc `khong`. Không ghi thì so với `HEAD`; đã commit rồi nên bản đang kiểm trùng `HEAD` thì lệnh tự lùi về bản ngay trước lần sửa file gần nhất, để trước và sau khi commit vẫn ra cùng kết quả. Bốn phép kiểm so bản trước đổi kết quả theo mốc này, nên đọc dòng "So với" ở đầu kết quả trước khi đối chiếu hai lần chạy.
- Nhóm "như web" gõ cùng một chuỗi vào bản thử và vào code của web rồi so ([`so-khach-nhu-web.js`](../scripts/kiem-ui/so-khach-nhu-web.js)). Đỏ thì sửa bản thử, không sửa đáp án. Chỗ nào web lệch quyết định thì đáp án theo quyết định và ghi rõ trong file đó.
- Báo cáo và ảnh nằm ở thư mục tạm ngoài repo, lệnh in đường dẫn ở dòng cuối; đổi chỗ bằng `--ra`. Repo public nên lệnh từ chối ghi vào trong repo.

Bốn mức và cách xử lý theo [bảng chung](ux-guidelines.md#kiểm-giao-diện-trước-khi-bàn-giao). Mã thoát 1 là còn BLOCKER, 2 là lệnh không chạy được. Xanh rồi vẫn phải mở ảnh trong `bao-cao.html`: PASS chỉ nói đúng thứ phép kiểm đo.

**Thêm một luật:** khai tên ở `PHEP_KIEM` trong [`scripts/kiem-ui/so-khach.js`](../scripts/kiem-ui/so-khach.js), viết phép đo, rồi thêm một lỗi cấy ở [`so-khach-cay-loi.js`](../scripts/kiem-ui/so-khach-cay-loi.js), kèm câu phép kiểm phải nói ra khi gặp lỗi đó. `--tu-kiem` chỉ tính là bắt được khi bản sạch đạt, bản có lỗi đo ra đúng câu đó; gãy giữa chừng, hết giờ chờ, không chạy hay đỏ vì chuyện khác đều không tính. Lượt chạy mà việc không tới cuối, trang ném lỗi JavaScript, hay một phép kiểm đi không hết luồng cũng không tính, kể cả khi phép kiểm đã nói đúng câu: luồng kiểm thấy lỗi thì dừng gọn, không đi tiếp vào bước không còn chạy được; lỗi cấy cố ý làm trang ném lỗi thì khai thêm `loi-js` trong `phai`. Lệnh chạy kèm năm đối chứng, như đổi vô hại hay nút không bấm được: cái nào bị tính là "bắt được" thì chính cách chấm đang hỏng. Thiếu lỗi cấy thì `scripts/test-kiem-ui.js` đỏ: phép kiểm chưa từng đỏ thì chưa biết nó có đo gì không. Người dùng hoặc mắt mình bắt được lỗi mà lệnh báo xanh thì thêm luật cùng lần sửa.

**Thêm một màn:** viết `scripts/kiem-ui/<màn>.js` xuất đủ các tên như `so-khach.js`, một file lỗi cấy, một dòng ở `MAN` trong [`scripts/kiem-ui.js`](../scripts/kiem-ui.js) và một lệnh trong `package.json`. Hàm đo ở `do.js` và phần chấm, viết báo cáo ở `ket-qua.js` dùng chung. Trang của web thì dựng bản thử bằng `ban-thu.js` rồi trỏ `file` vào đó.

**Không hạ ngưỡng cho xanh.** Mục tiêu số dòng ở `NGUONG` theo [bảng tra](ux-tra-cuu.md#số-dòng-chuyến-phải-thấy-trọn), dưới mục tiêu là BLOCKER. Người dùng nhận mức thấp hơn thì ghi mức đó và ngày chốt vào `SAN_DA_CHOT`; không tự điền số của bản đang làm.

**Trên GitHub** bộ test trình duyệt chạy phần gõ số và ghi tiền ([`test-ban-thu-so-khach-browser.js`](../cong-no-web-handoff/preview/test-ban-thu-so-khach-browser.js), khoảng 20 giây) và hai file test của chính bộ kiểm. Bố cục, số dòng, ảnh vẫn chạy tay: chúng phụ thuộc phông chữ của máy.

### Gõ thử trên bản thử (staging)

Người dùng giao 24/12/2026 ("Run and build it"). Test trình duyệt trong repo chạy với máy chủ giả nên chỉ chứng minh trang gửi đúng lệnh, không
chứng minh số nằm trong PostgreSQL; trước đó chỗ này phải nhờ người dùng gõ một số thật trên web thật.

- **Lệnh:** `node scripts/thu-ghi-staging.js [--viec phi,gia,thu] [--so <mã>] [--ban-sua]`, chạy ở máy vào được web (`WEBDEBIT_WEB_URL`) bằng login
  quản lý. Nó mở Sổ khách trên [bản thử](hao-auto-deploy.md#bản-thử-staging) bằng trình duyệt ẩn, gõ như người dùng, bấm ra chỗ khác, đọc lại sổ
  từ máy chủ, tải lại trang rồi kiểm: đúng một lệnh được gửi, số trong DB và số trên màn đúng số vừa gõ, nợ cuối tháng đổi đúng bằng phần tiền
  đổi. Sau đó gỡ ra bằng chính giao diện và kiểm mọi số tiền của sổ y như trước.
- **Khi nào chạy:** sửa ô nhập, hộp ghi hay đường gửi lệnh của Sổ khách. Trước khi merge thì thêm `--ban-sua` (trang lấy từ worktree, API và DB là
  của bản thử); sau `Deploy hao` thì chạy không cờ.
- **Không ghi được vào máy thật:** địa chỉ luôn là cổng bản thử; máy chủ phải tự nhận là bản sao (`real_copy`) trước mỗi việc; lệnh ghi ngoài danh
  sách hoặc sang sổ khác bị chặn ngay trong trình duyệt. Kết quả chỉ có mã sổ và số bịa do lệnh gõ.
- **Để lại gì:** Lịch sử của sổ trên bản thử có vài dòng đứng tên login chạy lệnh, mất ở lượt làm mới 04:30.
- **Tự chờ (thoát 75, chưa gõ gì):** khi có lượt `Deploy hao` chạy hay xếp hàng (lượt đó khởi động lại bản thử và so số sổ trước, sau), khi không hỏi
  được GitHub, và từ 04:25 tới 04:45. Migration áp tay lên bản thử thì lệnh không biết: hỏi phiên đang làm trước.
- **Đã kiểm lệnh bắt được lỗi thật (24/12/2026):** trang trước bản sửa [`PHI-ROI-O-01`](decisions/phi-roi-o-01.md) thì việc phụ phí hỏng (trang không
  gửi lệnh nào khi rời ô); trang có bản sửa thì cả ba việc đạt trên hai sổ, mọi số tiền về như trước, web thật không có sự kiện nào.
- **Chưa thay được:** bản thử không phải web thật, nên [`SUA-LOI-01`](decisions/sua-loi-01.md) (3) vẫn cần thấy triệu chứng hết trên web thật. Lệnh
  chưa thử điện thoại, dòng sổ gốc hay hai người cùng sửa; tháng cũ chỉ được thử khi sổ không có chuyến gõ được ở tháng hiện tại. Không chạy trong
  CI (runner không vào được bản thử).

### CI trên runner GitHub

**ĐÃ TRIỂN KHAI** (nguồn: `.github/workflows/test.yml`): từ 21/10/2026 repo chuyển public và mọi job
chạy trên máy của GitHub (`ubuntu-latest`, `windows-latest`), thay cho runner tự host `hao` và
`windows-local` dùng từ commit `98edf29` (18/10/2026).

| Job | Runner | Chạy gì |
|---|---|---|
| `python` | `ubuntu-latest` và `windows-latest` | unittest `cong-no-web-handoff/tests` qua `uv`: ubuntu với Python 3.12, 3.13 và 3.14; Windows với 3.14 và thêm `requirements-dev.txt` (test cần Pillow chỉ chạy ở bản này). Từ 3/12/2026 bản Windows là job riêng chạy song song, không còn nối đuôi trong `npm run check` của job `javascript` |
| `postgres-v7-backend`, `postgres-v7-p0`, `postgres-v7-grants-direct`, `postgres-v7-fifo`, `postgres-v7-bat-bien`, `postgres-v7-luoi-an-toan`, `postgres-doixe` | `ubuntu-latest` | harness V7, mỗi job một container PostgreSQL dùng một lần, cùng bản với `hao` (`pg_v7_harness.IMAGE`); `postgres-v7-fifo` chạy chuỗi lệnh ghi tiền ngẫu nhiên so với mô hình tham chiếu ([spec](../specs/v7-fifo-ngau-nhien.md)), cần Hypothesis từ `requirements-dev.txt`; `postgres-v7-bat-bien` chạy chuỗi lệnh ghi tiền ngẫu nhiên seed cố định trên ba sổ giả và kiểm bất biến tiền sau mỗi lệnh ([spec](../specs/v7-bat-bien-tien.md)); `postgres-v7-luoi-an-toan` kiểm lưới an toàn của máy canh bằng vi phạm cố ý ([spec](../specs/v7-luoi-an-toan.md)); `postgres-doixe` kiểm schema đội xe `doixe` ([spec](../specs/chi-phi-xe-01.md)) |
| `postgres-v7-nhap-lieu` | `ubuntu-latest` | nhập liệu Sổ khách suốt đường: Chromium gõ trên trang thật, API thật, PostgreSQL 18 dùng một lần, rồi so màn, bảng, nợ cuối tháng và Lịch sử với phép tính riêng (`test_pg_v7_nhap_lieu.py`; `--loi` chạy lõi nhập liệu mới). Dữ liệu giả; ảnh màn của ca đỏ nằm ở artifact |
| `javascript` | `ubuntu-latest` và `windows-latest` | Các bước của `npm run check` với Python 3.14 qua `uv` (bản `hao` chạy), mỗi hệ điều hành chia hai phần chạy song song (từ 25/12/2026): `1/2` là nửa bộ test trình duyệt (`node scripts/run-tests.js browser --phan=1/2`), `2/2` là nửa còn lại kèm lint và test JS. PR chỉ đổi tài liệu thì còn một phần `khong`, không chạy bộ trình duyệt. Không chạy `test:py` vì job `python` đã chạy unittest trên ubuntu và Windows. Không test JS nào gọi Python (đo 18/11/2026), nên một bản Python là đủ |
| `review-tien` | `ubuntu-latest` | `node scripts/review-tien.js ci`: PR đổi mã tiền phải có dấu của phiên riêng review trên đúng bản đang merge ([`DUYET-THEO-LOAI-01`](decisions/duyet-theo-loai-01.md)). Lượt CI của PR chỉ nhắc, hàng đợi merge mới chặn |
| `ci-ok` | `ubuntu-latest` | gom kết quả mọi job trên; **required check duy nhất** của `main` |

**Luật nhánh `main`** (từ 29/10/2026): required check chỉ còn `ci-ok`, chỉ cho squash merge và lịch sử thẳng.
Từ 25/11/2026 ([`MERGE-QUEUE-01`](decisions/merge-queue-01.md)) repo thuộc org `ThienThanhLogs` và merge qua
merge queue thay cho luật bắt nhánh theo kịp `main` (`strict`): workflow `Tests` chạy cả ở sự kiện `merge_group`,
`ci-ok` của lượt hàng đợi quyết PR có vào `main` hay không. Từ 25/12/2026 `Tests` không chạy lại sau khi vào `main`, trừ push đổi
`package-lock.json` hay `requirements*.txt` (ghi cache cho các PR sau). Thêm job mới vào workflow thì thêm vào `needs` của
`ci-ok`; không cần sửa luật nhánh.

Lý do bỏ runner tự host: `hao` là máy chạy DB thật `webdebit_ledger` và web xem sổ; với repo public,
PR từ fork có thể đưa mã lạ chạy trên chính máy đó. Máy GitHub sạch mỗi lượt, không chạm `hao`, nên
rủi ro CÒN MỞ trước đây (chạy mã PR cạnh DB thật) không còn áp dụng cho CI. Lượt cũ của cùng PR bị hủy
khi có commit mới (`concurrency`). Gỡ đăng ký runner tự host khỏi repo là việc trong Settings của
người dùng, không nằm trong workflow. Lưu ý (kiểm 31/10/2026): repo này không có runner tự host, nhưng trên
`hao` vẫn còn một runner tự host của dự án khác chạy dưới tài khoản quản trị; đó là rủi ro của máy, không của
CI này, theo dõi ở audit hạ tầng ngoài Git.

**Chuỗi cung ứng** (31/10/2026, audit DevOps mục 11): mọi `uses:` trong workflow ghim SHA đầy đủ, comment
ghi tag. Không sửa SHA bằng tay: `.github/dependabot.yml` mỗi thứ Hai gom bản nâng của từng hệ
(github-actions, npm, pip) vào một PR (bản vá bảo mật, khi đã bật, vào một PR riêng) và tự cập nhật cả SHA
lẫn comment. PR Dependabot đi qua `ci-ok` và review như PR
khác; merge là Deploy hao. Setting repo (Dependabot alerts/security updates, *require SHA pinning*, CodeQL)
là cài đặt tài khoản của người dùng, không nằm trong file nào ở đây.

Chọn luật theo một nguyên tắc: **chỉ bật luật bắt lỗi thật, không bật luật định dạng.** Mã hiện có
451 dòng Python vượt 88 ký tự và dòng JS dài nhất 1878 ký tự; ép định dạng sẽ tạo một diff khổng
lồ không liên quan nghiệp vụ và che mất phát hiện thật. Lý do của từng lựa chọn nằm ngay trong
`ruff.toml` và `eslint.config.js`, gồm cả các luật bị tắt (luật Unicode "nhập nhằng" báo nhầm trên
mọi chuỗi tiếng Việt) và các ngoại lệ theo file.

Thêm luật mới: ưu tiên biến một quy tắc nghiệp vụ đã chốt thành thứ máy kiểm được — luật ruff/eslint
có sẵn, ràng buộc SQL, hoặc một bước mới trong `scripts/check.js`. Luật chỉ nằm trong tài liệu thì
mỗi lần review lại phải soi bằng mắt.

### Lượt Claude đọc riêng trên PR

**Nguồn:** `.github/workflows/claude-review.yml`, `scripts/claude-review/` ([`REVIEW-MAY-01`](decisions/review-may-01.md), đang
thử). PR đụng tiền, database hay triển khai thì khoảng 1 tới 3 phút sau có một nhận xét "Claude đọc riêng". Không thuộc `ci-ok`.

- **Phiên giữ PR làm gì:** job đang chạy thì chờ nó xong rồi mới merge. Mỗi mục trong nhận xét là một nghi vấn, không phải kết luận:
  mở đúng dòng code để kiểm. Đúng thì sửa trong PR đó, gom vào một lần đẩy. Rồi trả lời một dòng để đếm: `Review: đúng 1; nhầm 2`
  (kèm lý do nhầm). Mỗi lần đẩy là một lượt đọc mới: mục `vừa` hiếm gặp thì được để lại kèm lý do, không đẩy mãi cho tới khi trống.
  Nhận xét ghi "Chưa review được" thì merge theo luật cũ.
- **Đổi diện review hay lời dặn:** `AREAS` trong `review.js`, `prompt.md`. PR sửa hai file này chạy bằng chính bản mới nếu nó thuộc
  diện (thêm một dòng vào workflow là thuộc diện).
- **Thử ở máy trên một commit cũ** (cần `claude auth login`; `--goc` là bản code của commit đó, giải nén bằng `git archive`):
  `node scripts/claude-review/review.js chon --tu <sha>~1 --den <sha> --ra <thư mục tạm>`, rồi
  `node scripts/claude-review/review.js chay --goc <thư mục code> --ra <thư mục tạm>`; đọc `comment.md`.
- **Khóa:** người dùng chạy `claude setup-token` rồi `gh secret set CLAUDE_CODE_OAUTH_TOKEN`; sống một năm. Không dán khóa vào chat.
- **Tắt:** `gh workflow disable claude-review.yml`. Nâng bản CLI: sửa số trong `scripts/claude-review/package.json` rồi
  `npm install --package-lock-only --ignore-scripts --prefix scripts/claude-review`.

### Job đêm tìm test chập chờn

**Nguồn:** `.github/workflows/flaky-nightly.yml` (CHAP-CHON-01, 18/11/2026). Test trình duyệt chập chờn chỉ đỏ một
trong bốn job `javascript` dù cùng mã, nên CI của PR hiếm khi bắt được trước khi nó làm đỏ `main`. Job đêm chạy riêng
bộ browser (`node scripts/run-tests.js browser`) nhiều lượt liền trên `ubuntu-latest` và `windows-latest`, mỗi lượt y
như CI (các file chạy song song), rồi đếm ca nào đỏ mấy lần. Không chạy lại ca đỏ cho xanh; ERR_NO_BUFFER_SPACE vẫn
chạy lại một lần như trong `shared-browser.js` và được đếm riêng.

- **Khi chạy:** 02:30 giờ Việt Nam mỗi đêm trên `main`, và chạy tay ở Actions → Flaky nightly → Run workflow
  (chọn nhánh, số lượt, độ chậm). Từ dòng lệnh: `gh workflow run flaky-nightly.yml --ref <nhánh> -f rounds=10 -f slowdown=0`.
  Nút chạy tay chỉ có khi file đã nằm trên `main`; PR sửa chính workflow, `scripts/flaky-*.js` hay `shared-browser.js`
  thì job tự chạy trên PR đó. Không đụng `test.yml`, không thuộc `ci-ok`, nên không chặn merge.
- **Đọc kết quả:** trang tóm tắt của run có một bảng mỗi máy (`Ca | File | Đỏ | Lỗi đầu tiên`, `Đỏ` là số lượt đỏ trên
  số lượt) và một bảng gộp hai máy (job `Bảng gộp hai máy`). Ca đỏ 10/10 là lỗi thật, không phải chập chờn; ca đỏ vài
  lượt là chập chờn. "Lượt … hỏng mà không có ca đỏ" là lượt treo quá 20 phút, file vỡ hay không chạy ca nào: mở
  artifact `flaky-<máy>`, đọc `round-<lượt>.log` (log spec đầy đủ) và `round-<lượt>.jsonl` (mỗi ca một dòng).
- **Có đỏ thì:** job đỏ và GitHub gửi email báo run đỏ cho người sửa lịch `cron` gần nhất trong workflow. Sửa tận gốc
  như dưới đây, không thêm thử lại, không nới thời hạn.
- **Ở máy:** `node scripts/flaky-repeat.js --rounds 10` (mặc định cả bộ browser, log ở `.flaky/`, đã ignore); đưa tên
  file để chạy riêng vài file. Máy mạnh hiếm khi đỏ lại được lỗi của runner 4 lõi; khi đó bật
  `WEBDEBIT_TEST_CPU_SLOWDOWN=4` (`shared-browser.js` làm JS của trang chậm 4 lần qua CDP) để lộ ca chờ sai. Làm chậm
  đều không đổi thứ tự các phản hồi, nên ca đua giữa lượt đọc nền và phép đo vẫn xanh; khi đó cho fixture trả chậm ngẫu
  nhiên một hai route (`setTimeout` trước `send`) trong một bản chép tạm của test để tái hiện, đừng commit bản chép.

**Bản đồ tính năng cũng chạy trong job đêm** (từ 6/12/2026). Job `Bản đồ tính năng` của cùng workflow lái mọi màn có
bản đồ trong `.claude/skills/kiem-chung-web/man/` trên bản thử dữ liệu giả, một lượt, trên `ubuntu-latest`:
`node scripts/kiem-chung-web.js --tat-ca --ra <thư mục ngoài repo>`. Lệnh đi hết mọi màn rồi mới thoát 1 nếu có màn
đỏ, dòng cuối nêu tên từng màn hỏng. Không chạy ở CI của PR để PR không chậm thêm; ở đó `scripts/test-kiem-chung-web.js`
chỉ kiểm khuôn của file bản đồ. Job đỏ thì tải artifact `ban-do-tinh-nang` (ảnh từng trạng thái, `report.json`) và xét
hai khả năng như skill ghi: bản đồ cũ so với màn thì sửa bản đồ, màn hỏng thì sửa màn. PR sửa
`scripts/kiem-chung-web.js` cũng tự chạy workflow này.

**Lỗi nhập liệu Sổ khách có job đêm riêng** (`.github/workflows/nhap-lieu-dem.yml`, từ 29/12/2026): cách đọc khi đỏ ở
[spec kiểm nhập liệu](../specs/kiem-nhap-lieu.md#5-chạy).

**Viết test trình duyệt không chập chờn.** Chờ đúng tín hiệu, không ngủ rồi đo: không `waitForTimeout`, không
`setTimeout` trong `page.evaluate` để "chờ trang xử lý xong". Tín hiệu có sẵn: phản hồi mạng (`waitForResponse`, gắn
trước thao tác gây ra request), phần tử hay chữ mới xuất hiện (`waitFor`, `waitForFunction`), và tín hiệu chỉ đọc của
trang: `SoKhachV7Api.idle()` qua `settled(page)` (sổ khách), `ViecCanLam.idle()` (Việc cần làm, mọi lượt đọc nền đã vẽ),
`body[data-loads]` (Bảng thu, số lượt đọc đã vẽ), `body[data-loaded]` (Đội xe, Đối chiếu chuyến, Thông tin cty). Muốn kiểm
"không xảy ra" thì chờ một tín hiệu cho biết trang đã xử lý xong (ví dụ hai lần hỏi `/api/v7/machine/now` của Máy
chạy, vì lần sau chỉ đi khi lần trước đã vẽ) rồi mới kiểm, không đếm trong một cửa sổ giờ. Trang thiếu tín hiệu thì
thêm tín hiệu chỉ đọc, không đổi hành vi. Đo bố cục (`boundingBox`) chỉ sau tín hiệu "hết đọc nền": phần tử đã hiện
vẫn có thể bị lượt vẽ sau thay, và `boundingBox` tìm phần tử rồi mới đo nên trả `null` nếu lượt vẽ chen giữa (ca
`undefined+undefined` ở `test-viec-can-lam-tong-browser.js`, 18/11). `locator.evaluate` và `evaluateAll` cũng hai bước như
vậy mà không báo gì: đọc phải phần tử đã rời trang thì chữ mất dấu cách, bề ngang bằng 0. Chỗ trang hay vẽ lại thì tìm và
đọc trong một `page.evaluate` (`prices` ở `test-so-khach-v7-gia-cho-browser.js`, 26/12).
Đồng hồ giả: `page.clock.install()` một mình không
dừng giờ trang, hẹn giờ và `requestAnimationFrame` vẫn chạy theo giờ thật (Playwright 1.64 và 1.65, đo 6/12/2026); muốn giờ chỉ
chạy ở `runFor`/`fastForward` thì thêm `pauseAt(Date.now() + 60_000)` (giờ phía trước vì `pauseAt` không lùi giờ; hẹn
giờ tới hạn trong khoảng nhảy chạy một lần). Giờ đã dừng thì trang chỉ hẹn lượt kế khi xử lý xong phản hồi, mà phản hồi
mạng về chưa phải lúc đó: chờ trang xử lý xong (chữ mới, hay `pollHandled` ở `test-thu-chi-browser.js` khi số không đổi)
rồi mới tua, kẻo lượt kế không bao giờ tới. Test Sổ khách có ngày cố định (`clock` ở `shared-browser.js`, để qua nửa đêm
không đỏ giả): truyền `now()` của file đó cho `install` và `pauseAt`, không dùng `Date.now()`.

### Khi nào chạy harness PostgreSQL ở máy

Harness `tools/test_pg_*.py` không nằm trong `npm run check`; CI chạy chúng ở các job `postgres-*`
cho mọi PR. Ở máy chỉ chạy tay harness của phạm vi đang sửa:

| Sửa gì | Chạy ở máy |
|---|---|
| UI, preview, model JS, tài liệu | `npm run check`, không chạy harness |
| Python ngoài SQL (adapter, công cụ nạp) | `npm run check`; harness chỉ khi đụng câu SQL gửi đi |
| `v7_backend_functions.sql`, schema, migration, đường ghi tiền | harness V7 liên quan (`test_pg_v7_backend.py`, thêm `test_pg_v7_p0_harness.py`/`test_pg_v7_grants.py` nếu đụng quyền); đụng phân bổ thu hoặc lệnh ghi tiền thì thêm `test_pg_v7_fifo_ngau_nhien.py` (lệnh chạy và cờ `--mutant` ở [spec](../specs/v7-fifo-ngau-nhien.md)) và `test_pg_v7_bat_bien.py` (bất biến tiền trên nhiều sổ gồm cấn trừ, khóa tháng, Lịch sử; đỏ thì in chuỗi lệnh tối giản và lệnh chạy lại, [spec](../specs/v7-bat-bien-tien.md)); thêm bảng tiền, đổi `get_dashboard*`, `get_ledger` hay `_check_allocations` thì thêm `test_pg_v7_luoi_an_toan.py` (bảng tiền mới phải vào dấu vân của `_safety_fingerprints`); đổi hình dạng `get_ledger`, `get_dashboard*`, `list_customers` hay `get_fee_types` thì thêm `test_pg_v7_xuat_so.py` (bản xuất cả sổ đọc đúng các trường đó, [spec](../specs/v7-xuat-ca-so.md)); lệch so với mô hình thì sửa SQL hoặc sửa `tools/v7_fifo_model.py` kèm test tính tay trong `tests/test_v7_fifo_model.py` |
| Schema đội xe `doixe` (migration `*-v7-doi-xe*.sql`, hàm `doixe.*`) | `test_pg_doixe.py`; phần thu, bảng kê HTH, giá tuyến (đợt 2, `DOI-XE-THU-01`) thêm `test_pg_doixe_thu.py`; điều độ, chặng sinh từ booking (`DOI-XE-DIEU-DO-01`) thêm `test_pg_doixe_dieu_do.py`; mục Chặng, hàm đọc thu chi lãi gộp (`DOI-XE-CHANG-01`) thêm `test_pg_doixe_chang.py`; sửa lỗi audit 23/11/2026 (số đang thấy, áp giá ngược, container lặp) thêm `test_pg_doixe_audit.py`; ứng/hoàn/hủy vào tháng khóa gắn cờ (`DOI-XE-SAU-KHOA-01`) thêm `test_pg_doixe_sau_khoa.py`; migration mới của `doixe` cũng vào chuỗi `--migration-test` như dưới. `v7_schema_current.pgsql` chỉ chụp `sokhach`, đọc định nghĩa `doixe` ở migration |
| Migration mới | `test_pg_v7_backend.py --migration-test` (CI chạy lệnh này): nâng từ schema cũ, so hàm/cột/view/ràng buộc với khởi tạo mới trước mọi case. Thêm file vào chuỗi `check_migration` theo thứ tự triển khai; thiếu thì lệnh báo tên file |
| Bất kỳ SQL V7 nào ở trên (hàm, view, bảng, quyền) | sinh lại file đọc định nghĩa hiện hành rồi commit cùng PR: `python cong-no-web-handoff/tools/v7_schema_snapshot.py` (cần Docker). Job `postgres-v7-backend` chạy lại với `--check`, lệch thì đỏ và in lệnh này; máy không có Docker thì tải artifact `v7-schema-snapshot-*` của lượt CI đỏ (hai file sinh lại, giữ 3 ngày) rồi commit |

**Đọc định nghĩa đang chạy ở đâu.** Một hàm như `sokhach.get_ledger` có nhiều bản trong `v7_backend_functions.sql`
và `tools/migrations/*.sql`; đừng dò migration cuối cùng. Đọc [`cong-no-web-handoff/schema/v7_schema_current.pgsql`](../cong-no-web-handoff/schema/v7_schema_current.pgsql):
file sinh tự động từ PostgreSQL dùng một lần nạp đúng thứ tự harness (`schema-draft.sql` → `v7_backend_functions.sql`
→ migration Sheet), mỗi hàm/view/bảng một lần, hàm sắp theo tên + chữ ký (`pg_get_functiondef`) kèm chủ sở hữu và
quyền; bảng kèm cột, ràng buộc, chỉ mục, trigger, chú thích. `--migration-test` đã chứng minh chuỗi migration lên `hao`
cho cùng hàm/cột/view/ràng buộc. File chỉ để đọc, không sửa tay, không nạp: đuôi `.pgsql` và thư mục `schema/` nằm
ngoài cổng SQL và gói release của `Deploy hao` (test `tests/test_v7_schema_snapshot.py` giữ điều này), nên PR chỉ
sinh lại file không phải triển khai tay.

Từ 29/10/2026 `test_pg_v7_backend.py` chỉ giữ danh sách case (`CASES`), bảng `CHECKS`, `check_migration`
và `main`; lệnh chạy không đổi (vẫn một container cho mọi case). Phần dựng PostgreSQL dùng một lần và
fixture chung (`Pg`, `PsqlSession`, `seed`, `new_book`, đường dẫn migration…) ở `tools/pg_v7_harness.py`;
thân case ở `tools/test_pg_v7_backend_<nhóm>.py`: `opening` (opening/cutover, model, golden, dashboard),
`receipts` (thu/hủy phiếu), `locks` (khóa tháng, migration CSM), `bo_khoa_thang` (người qua khóa, máy vẫn chặn), `trips` (nhập/sửa ô/xóa chuyến, kiểm trùng,
duyệt chuyến), `offset` (cấn trừ CT-2SO), `sheet_fee` (Sheet, giá, phụ phí), `schema` (case SCHEMA). Case mới:
viết hàm trong file nhóm, thêm `case(...)` vào `CASES` và tên vào `CHECKS`. Công cụ khác vẫn import helper từ
`test_pg_v7_backend` (tên liệt kê ở `__all__`).

Trên Windows mỗi `docker exec` tốn ~0,4–0,5 giây qua Docker Desktop/WSL (Linux ~0,1 giây), nên harness
chậm chủ yếu vì số lần gọi exec chứ không phải PostgreSQL. Từ 28/10/2026 `run()` của
`test_pg_v7_backend.py` (cũng là đường của p0, grants, direct, rehearse) gửi lệnh `docker exec … psql`
qua `tools/docker_exec_channel.py`: một `docker exec` sống suốt lượt chạy, mỗi lệnh vẫn là một tiến
trình psql mới trong container với cùng argv, env, stdin, mã thoát — tức vẫn một kết nối, một phạm vi
transaction như trước. Đo 28/10/2026 trên máy Windows của người dùng: `test_pg_v7_backend.py` từ 1195 giây xuống 238 giây, cùng 60 case xanh, 2 case CÒN MỞ bỏ qua. Lệnh chạy đồng thời (case lock/tranh chấp) và argv lạ vẫn đi `docker exec` riêng.

Từ 3/11/2026, sau kênh đó phần tốn còn lại là mở psql + kết nối mới cho từng lệnh (~50 ms qua Docker
Desktop, kết nối giữ sẵn ~4 ms; một lượt backend ~5.800 lệnh). `Pg.sql` với user `postgres` và
`check=True` (lệnh phải thành công) chạy trên một kết nối psql giữ sẵn cho mỗi database
(`run_kept_psql`): sau mỗi lệnh chạy `ROLLBACK; DISCARD ALL` rồi mới trả kết quả, nên transaction dở,
khóa, `SET`, role, bảng tạm và advisory lock không sang lệnh sau; lỗi vẫn dừng psql theo
`ON_ERROR_STOP` với cùng mã thoát và stderr, lệnh sau mở kết nối mới. Lệnh chờ lỗi (`rejects`,
`check=False`), user khác `postgres`, input có lệnh `\` của psql và lệnh chạy đồng thời vẫn đi psql mới
như trên. Câu `DROP/ALTER DATABASE` hoặc có `TEMPLATE` (PostgreSQL từ chối khi còn kết nối khác vào
database đó) đóng mọi kết nối giữ sẵn của container trước rồi chạy psql mới. BOM UTF-8 ở đầu input (file migration lưu kèm BOM) được bỏ như psql vẫn bỏ ở đầu input. Đo
3/11/2026 trên máy dev: `test_pg_v7_backend.py` 421 giây xuống 96 giây, cùng 75 case xanh, 2 case CÒN MỞ
bỏ qua; ~5.300 lệnh đi kết nối giữ sẵn, ~450 lệnh vẫn đi psql mới.

### Luật nghiệp vụ máy đã kiểm

`scripts/business-rules.js` giữ các quy tắc **ĐÃ CHỐT** đã code hóa; `scripts/check-business-rules.js`
chạy chúng, và `scripts/test-business-rules.js` chứng minh từng luật bắt được vi phạm bằng fixture
tạm (mỗi luật có một nửa vi phạm phải bị bắt và một nửa sạch phải đi qua — một check chỉ xanh trên
mã hiện tại thì không chứng minh được gì). Thông báo lỗi bằng tiếng Việt, nói rõ luật nào và sửa thế nào.

Bảng dưới đây có hai loại luật, và cột "Nguồn" phân biệt chúng. `VND-*`/`DATE-*`/`FUTURE-*`/
`TRIP-DATE-*` truy về một dòng **ĐÃ CHỐT** trong sổ quyết định. `ARCH-*` thì không: chúng giữ
**ranh giới kiến trúc** — hiện trạng mã đã đo được, chốt lại để lần refactor sau không làm mất êm.
Đổi một ranh giới ARCH là sửa luật kèm lý do, không phải tắt luật.

| Luật | Nội dung kiểm | Nguồn |
| --- | --- | --- |
| `VND-01` | Cột `*_vnd` trong `CREATE TABLE` phải là `numeric(p,0)` hoặc integer/bigint; chặn `numeric(p,s>0)`, `real`, `double precision`, `float`, `money`, và `numeric` không khai scale | `business-rules.md` ô "Tiền chưa rõ" — VND nguyên chính xác |
| `VND-02` | Không `float()` (Python), `parseFloat`/`toFixed` (JS), không gán số thập phân cho tên `*_vnd`/`*Vnd` ở đường tính tiền | cùng nguồn; test được miễn để dựng dữ liệu vi phạm |
| `DATE-01` | "Hôm nay" phải theo `Asia/Ho_Chi_Minh`: chặn `current_date`, `localtimestamp`, `now()::date` trong SQL và `date.today()`, `datetime.now()` trần trong Python. `now()` cho cột timestamptz và `datetime.now(UTC)` cho provenance không bị chặn | `FUTURE-01`, người dùng chốt 16/10/2026 |
| `FUTURE-01` | Mỗi hàm ghi tiền (INSERT vào `proposal`/`posting`) có dính `posting_date` phải so với hôm nay theo giờ VN rồi RAISE ngay trong hàm đó — mọi hàm ghi sổ tự chặn, không trông vào hàm khác. Luật quét từng hàm, không theo bước của luồng, nên vẫn đúng sau khi `V6-DB` (19/10/2026) bỏ bước duyệt | `FUTURE-01` + `specs/p0-fixture-future-posting-date.md` |
| `TRIP-DATE-01` | Hàm ghi tiền nhận `p_event_date` phải chặn NULL — ngày nghiệp vụ chuyến là bắt buộc, blank/NULL giữ là chưa biết | `DATE`, người dùng làm rõ 14/10/2026 |
| `ARCH-01` | Chỉ tầng DB được gọi `psql`. Danh sách cho phép viết tường minh trong `PSQL_ALLOWED` kèm lý do từng file, chính là `web/v7_psql.py` (V7), các công cụ và harness PostgreSQL của V7 trong `tools/` cùng test của chúng (adapter lịch sử M1 `web/ledger_db.py` và các harness sổ cũ đã gỡ 28/11/2026). `scripts/` ngoài phạm vi vì là mã của chính bộ kiểm. Từ 9/12/2026 luật cũng chặn nạp psycopg ngoài `PSYCOPG_ALLOWED`, chỉ có `web/v7_db_pool.py` ([`DOC-POOL-01`](decisions/doc-pool-01.md)) | Ranh giới kiến trúc — hiện trạng đã kiểm 19/10/2026 |
| `ARCH-02` | Tầng web (`web/*.py`) không import ngược vào `tools/` hay `pilot/`: kiểm câu import, `importlib.import_module` và vá `sys.path`. Chiều ngược lại được phép — phụ thuộc chạy một chiều | như trên |
| `ARCH-03` | Tính tiền chỉ ở model: chặn `+ - *` và `+= -= *=` trên tên tiền (`*_vnd`/`*Vnd`), hằng BigInt và `BigInt(...)` trong file `*-ui.js`; so sánh và định dạng được phép. Chỉ tầng JS — xem giới hạn ngay dưới | như trên |

**Mức bằng chứng của `FUTURE-01`** — luật này có *hai* lớp kiểm, và chúng chứng minh hai việc khác
nhau. `lint:biz` là check **tĩnh**: nó chỉ xác nhận guard *có mặt* trong văn bản SQL, không chứng
minh guard chạy đúng trên PostgreSQL. Lớp hành vi của sổ V7 nằm ở harness PostgreSQL: ca `7.21` của
`cong-no-web-handoff/tools/test_pg_v7_backend.py` ghi phiếu thu ngày hôm nay (phải nhận) và ngày mai (phải từ
chối, phiên bản sổ không đổi). Harness cần Docker và không nằm trong `npm run check`: ở máy gọi tay theo
[bảng phạm vi](#khi-nào-chạy-harness-postgresql-ở-máy), CI chạy ở job PostgreSQL riêng
([CI trên runner GitHub](#ci-trên-runner-github)).

Lần kiểm đột biến 19/10/2026 (bỏ từng guard một rồi chạy lại) làm trên harness sổ cũ `test_pg_ledger_schema.py`;
harness đó cùng schema sổ trước V7 đã gỡ 28/11/2026. Hồ sơ lần kiểm:
[bản tài liệu trước khi rút gọn](https://github.com/ThienThanhLogs/webdebit/blob/13a1542df0600f97a06d730977b483ab24a94967/docs/development.md#luật-nghiệp-vụ-máy-đã-kiểm).

**Mức bằng chứng của `ARCH-*`** — ba luật này là check **tĩnh** trên văn bản mã, và mỗi luật có cả
case âm (nạp đoạn mã vi phạm, đòi linter bắt được) lẫn case dương trong
`scripts/test-business-rules.js`.

Giới hạn đã biết, ghi ngay cạnh từng luật trong `business-rules.js`:

- `ARCH-02` không bắt được import động dựng tên module từ biến.
- `ARCH-03` nhận tiền qua tên (`*_vnd`/`*Vnd`), hằng BigInt và `BigInt(...)`; ô tiền đặt tên khác
  nằm ngoài lưới. Tên **hàm** kết thúc bằng `Vnd` được lọc ra có
  chủ ý: `'…' + fmtVnd(x)` là nối chuỗi quanh bộ định dạng, không phải cộng tiền — không lọc thì
  luật bắt nhầm đúng cái việc nó muốn khuyến khích.
- Cả ba nằm ngoài script nhúng thẳng trong `.html`, vì `collect()` chỉ đọc .sql/.py/.js.

**`ARCH-03` chỉ phủ tầng JS.** Tầng JS có cặp `X-model.js` + `X-ui.js` nạp đúng thứ tự đó trong .html, số học
tiền nằm ở model. Tầng Python không có cặp tương ứng, nên luật khoanh vào `*-ui.js` (`UI_FILE` trong
`business-rules.js`). **CÒN MỞ:** có tách model/UI cho tầng Python hay không cần quyết định của người dùng;
nếu tách thì mở rộng `UI_FILE` của `ARCH-03`. Lý do lúc đặt luật (19/10/2026) là viewer M1 cộng trừ tiền ngay
trong đường render; file đó đã xóa 18/11/2026, tầng Python của V7 chưa đo lại.

Phần **CÒN MỞ không được code hóa**, và đây là giới hạn của bảng trên, không phải sơ suất:

- Tên trường của ngày xe nhập kho. Sổ quyết định (`DATE`) chốt *ngữ nghĩa* "ngày nghiệp vụ chuyến là
  ngày xe nhập kho" nhưng ghi rõ backend "chưa kiểm runtime đã đổi". Trong mã hiện hành không có cột
  nào tên `warehouse_in_date`: schema dùng `event_date`, preview dùng `row.date` với nhãn
  "Ngày xe nhập kho". Nên `TRIP-DATE-01` chỉ kiểm được *tính bắt buộc*, không kiểm được tên; ép một
  tên cột qua linter là tự đặt chính sách người dùng chưa duyệt.
- Cấm import cross-layer *nói chung*. Ba ranh giới đo được đã code hóa thành `ARCH-01`/`ARCH-02`/
  `ARCH-03` (19/10/2026); một đồ hình tầng đầy đủ cho cả repo thì vẫn CÒN MỞ — xem mục dưới.
- `json.loads` không có `parse_float=Decimal` ở đường đọc tiền của V7 (`web/v7_psql.py`). Hiện vô hại vì
  `numeric(20,0)` ra JSON không có dấu thập phân. Chưa bật thành luật.

### Ranh giới tầng — ba luật ĐÃ TRIỂN KHAI, đồ hình đầy đủ CÒN MỞ

Ba ranh giới đo được ngày 19/10/2026 đã thành luật `ARCH-01`/`ARCH-02`/`ARCH-03` trong `scripts/business-rules.js`
(bảng ở mục trên), chạy trong bước `lint:biz` của `npm run check`. Luật "cấm import cross-layer" *nói chung* vẫn
CÒN MỞ: lần đo đó kết luận repo chưa có tầng theo nghĩa import, nên đặt một đồ hình tầng lên mã là tự phát minh
ranh giới. Lần đo viết trên các file đời M1 đã xóa (18/11 và 28/11/2026) và chưa làm lại trên mã V7; hồ sơ của nó:
[bản tài liệu trước khi rút gọn](https://github.com/ThienThanhLogs/webdebit/blob/13a1542df0600f97a06d730977b483ab24a94967/docs/development.md#ranh-giới-tầng--ba-luật-đã-triển-khai-đồ-hình-đầy-đủ-còn-mở).

### Bố cục API V7 (`web/`, từ 31/10/2026)

API sổ khách V7 tách theo việc để mỗi thay đổi mở đúng một file. Điểm vào vẫn là `web/v7_ledger_api.py` (systemd trên `hao` gọi đường này); từ 9/12/2026 file đó chỉ còn `main` (đọc cờ dòng lệnh, dựng máy chủ, khởi động luồng nền), tầng HTTP chia ra các file `v7_api_*` dưới đây.

| File trong `cong-no-web-handoff/web/` | Nội dung |
|---|---|
| `v7_ledger_api.py` | điểm vào: `main` và re-export tên test cũ gọi qua `api.` (`handle`, `validate`, bảng tra); không module nào import ngược file này |
| `v7_api_state.py` | trạng thái dùng chung của tiến trình: `PRESENCE`, `READS`, `WARMER`, `BOOKS`, `INBOX`, `full_ledger` |
| `v7_api_guard.py` | hàm kiểm dùng chung: cỡ thân (`body_limit`, `declared_length`), Host (`checked_host`), `/healthz`, `loopback` |
| `v7_api_handle.py` | `handle`: kiểm Host/Origin/Content-Type/kích thước, giải danh tính một lần, tra route, đánh thức luồng tính sẵn sau lệnh ghi |
| `v7_api_routes.py` | bảng route ngoài DB: `POST_HANDLERS`, `QUIET_POSTS`, `GET_HANDLERS`, `MACHINE_READS` và hàm của chúng |
| `v7_api_http.py` | `Handler` (đọc yêu cầu, giữ kết nối, bỏ thân thừa, `do_GET`/`do_POST`) và mọi giá trị lớp của nó |
| `v7_api_send.py` | `ResponseSender`, lớp cha của `Handler`: gửi thân, file tĩnh, xuất sổ, SSE, ảnh/tệp |
| `v7_api_assets.py` | file tĩnh: `BAN_WEB`, nén gzip, `asset_versions` |
| `v7_api_server.py` | `ThreadingHTTPServer` (trần luồng `WORKERS`), `TailnetHTTPSServer` (TLS, chặn máy ngoài) |
| `v7_api_tables.py` | bảng tra: `PAGES`/`ASSETS`, `ROUTES` của POST, `ERRORS`, `SQL` sinh từ `ARGUMENTS`/`CAST` |
| `v7_api_validate.py` | `ApiError`, kiểm thân lệnh POST (`validate`) và chuỗi truy vấn GET (`GET_ROUTES`) |
| `v7_psql.py` | chạy hàm `sokhach.*` qua psql (`Psql` container thử, `PsqlDirect` socket); mục ARCH-01 duy nhất của API |
| `v7_db_pool.py` | pool psycopg cho hàm đọc nhẹ trong `POOL_READS`, `v7_psql.py` gọi; tắt mặc định, hỏng thì lùi về psql ([`DOC-POOL-01`](decisions/doc-pool-01.md)) |
| `v7_api_sheet.py` | đồng bộ Sheet/PS: chiếu hàng chờ, duyệt theo lô (`approve_request` dùng chung), xung đột, làm mới, tên hiển thị khách |
| `v7_ship_order.py` | thứ tự chuyến theo dòng của file booking cho Sổ khách và debit note (`THU-TU-TAU-01`) |

Lệnh ghi mới: thêm dòng vào `ROUTES` và `ARGUMENTS` (SQL tự sinh), luật kiểm vào `validate`; đường đọc mới thêm vào `GET_ROUTES`. Test vá biến toàn cục ở module có mã đọc nó, ví dụ `patch.object(v7_api_sheet, "SHEET_SNAPSHOT_PATH", …)`, `patch.object(v7_api_state, "READS", …)`, `patch.object(v7_api_http, "HEAD_SECONDS", …)`: vá bản re-export trong `v7_ledger_api` không đổi lời gọi bên trong module khác, test vẫn xanh mà không kiểm gì. `PatchTargetTest` trong `tests/test_v7_ledger_api.py` chặn mọi lần vá `api.<tên>` mà `main` không đọc.

## Hoàn tác và ranh giới

Thay đổi hiện tại chỉ code/tài liệu/CI. Hoàn tác bằng diff/commit đã review, không xóa capture/release hay đụng DB. CI chỉ chạy fixture và DB thử dùng một lần trên máy của GitHub, không chạm `hao`; xem [CI trên runner GitHub](#ci-trên-runner-github). Ghi tiền/deploy cần scope, policy, DB test và quyền riêng theo gate nghiệp vụ.
