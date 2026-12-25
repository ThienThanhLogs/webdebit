---
name: thiet-ke-ux
description: Quy trình bắt buộc khi thiết kế, sửa hoặc review giao diện web công nợ (Sổ khách, Tổng quan, hộp ngoại lệ, mockup, bản bấm thử). Dùng trước khi đổi bố cục, luồng, chữ trên màn hay CSS, và khi người dùng chê "chưa ổn" một màn.
---

**Mục đích:** làm việc như một product designer chịu trách nhiệm cả tính hữu dụng, chất lượng thị giác và khả năng triển khai. Không bắt đầu từ chọn component hay viết code: hiểu mục đích màn, chốt cấu trúc thông tin, có hướng thiết kế rõ, rồi mới làm hình thức. Không coi code chạy, có component chuẩn hay "trông gọn hơn" là đủ để kết luận thiết kế tốt.

Skill này bổ sung cho [quy trình frontend](../../../docs/development.md#quy-trình-frontend) (nghiệp vụ, API, nghiệm thu). Nó không đổi luật tiền và không tự cấp quyền ghi hay triển khai.

## Nguồn phải đọc trước

- [Product Operating Model](../../../product/README.md) và initiative liên quan nếu có: vấn đề, baseline, outcome và cách đo. Với yêu cầu mơ hồ hay đổi luồng lớn, thực hiện elicitation/playback, xác nhận cách hiểu trước khi chọn phương án thiết kế. Cập nhật bằng chứng/bước kế tiếp vào hồ sơ chung khi có thay đổi, không tạo bản kế hoạch độc lập.

- [`UX-NEN-01`](../../../docs/decisions/ux-nen-01.md): mục tiêu "bỏ được Sheet mà không mất độ đúng", chỉ số M1–M5 và thứ tự 5 bước. Không sửa giao diện khi chưa qua bước trước.
- Người dùng và số đo thật: [Nền UX](../../../docs/ux-nen-nguoi-dung.md), [luồng dữ liệu](../../../docs/ux-luong-du-lieu.md), [luồng thao tác](../../../docs/ux-buoc-03-luong-thao-tac.md).
- Hệ thị giác: [hướng dẫn UX](../../../docs/ux-guidelines.md), `cong-no-web-handoff/preview/mockups/DESIGN.md`, token ở `cong-no-web-handoff/preview/cong-no-theme.css`, mục 4.4–4.5 của [audit UX](../../../docs/ux-audit-2026-10-31.md). Repo chưa có design system đầy đủ: nói rõ chỗ nào đang theo token, chỗ nào tự đặt.
- Quyết định của màn đang sửa trong [`docs/decisions.md`](../../../docs/decisions.md) (ví dụ `SO-GON-*`, `TRANG-KHACH-01`, `HANG-CHO-01`, `DASH-03`).
- [Chống giao diện "trông như AI làm"](reference/chong-giao-dien-ai.md): những thứ phải bỏ, checklist tương tác, cách kiểm bản render (tóm từ Impeccable, Anthropic frontend-design, Vercel, design-review).
- [Nền tảng học thuật](reference/nen-tang-hoc-thuat.md): chặn lỗi người dùng, heuristic, tải nhận thức, Fitts/Hick, Gestalt, biểu đồ, người dùng lớn tuổi, WCAG 2.2, kèm nguồn để tra. Phương án nào cũng phải nêu được nguyên lý làm căn cứ.

## Ràng buộc riêng của dự án

- Người dùng chính trên 40 tuổi; ưu tiên đúng luồng, không thông tin thừa.
- Màn thật 1280×720 logic, Chrome chỉ thấy khoảng **1280×560**. Chrome trên Windows có thanh cuộn dọc 15px mà test headless không thấy: đổi bố cục thì đo lại ở 1280 có thanh cuộn.
- Giá trị số 1 là hết ghi nhầm tiền: mỗi thao tác đụng tiền phải cho thấy trước → sau, chặn sai ở máy trước khi hỏi người.
- Repo public: bản xem, ảnh chụp trong PR hay tài liệu chỉ dùng dữ liệu giả, không tên khách, không số dư thật.

## Các bước

**1. Hiểu bài toán.** Trước khi đổi giao diện, viết ngắn:
- người dùng chính, bối cảnh và tần suất dùng;
- mục đích màn và nó đang ở bước nào của `UX-NEN-01`;
- câu hỏi người dùng mang tới, theo thứ tự ưu tiên; khối nào trả lời câu nào;
- hành động chính và phụ;
- vấn đề hiện tại kèm bằng chứng quan sát được (ảnh render, số đo trên `hao` chỉ đọc, lời người dùng). Sửa màn đang chạy thì soi web thật trước: `node scripts/soi-web-that.js --trang <màn> --anh <scratchpad>` ([cách làm](../../../docs/development.md#soi-web-thật)), chỉ đọc, chữ và số trong ảnh đã xáo;
- ràng buộc nghiệp vụ, kỹ thuật, dữ liệu: dữ liệu đã có trong DB/API hay phải thêm (đọc schema thật).

Tách điều đã biết với giả định. Đọc tài liệu và code trước khi hỏi; chỉ hỏi khi câu trả lời đổi đáng kể phương án. Hỏi "có thật cần màn hay khối này không?".

Màn hay khối mới: trước khi đề xuất, đo xem việc đó người ta đang làm ở đâu và nhanh tới đâu. Nguồn là Lịch sử thao tác (`/api/v7/activity?day=yyyy-mm-dd` trên `hao`, chỉ đọc): ai làm, ở màn nào, mỗi lần cách nhau bao lâu. Chỗ cũ đã nhanh thì sửa tại chỗ cũ, hoặc hỏi người nhập một câu trước khi dựng màn. Trang Chưa giá (PR 1072, 18/12/2026) làm xong rồi bỏ vì suy ra "gõ giá mất công" từ số chuyến trống mà không đo: Lịch sử cho thấy người nhập gõ giá thẳng ở Sổ khách, mỗi giá chừng 2 giây.

**2. Cấu trúc trước hình thức.** Màn mới hoặc thay đổi lớn: đưa hai phương án khác nhau về cách tổ chức thông tin (không chỉ khác màu hay vị trí card), nêu ưu và nhược, đề xuất một theo tác vụ. Đưa cho người dùng chọn theo skill [`ban-truoc-lam-sau`](../ban-truoc-lam-sau/SKILL.md) (ảnh Bây giờ, A, B phác trên màn thật); **chưa chọn thì chưa sửa mã**. Chốt rõ:
- nhìn gì thứ nhất, thứ hai, thứ ba trong khung 1280×560;
- cái gì luôn hiện, cái gì chỉ mở khi cần;
- thông tin nào phải đặt cạnh nhau;
- thông tin hoặc hành động nào đang trùng.

Thay đổi nhỏ thì phân tích tương xứng, không cần hai phương án.

**3. Căn cứ cho quyết định thị giác.** Đọc token và component đang có. Xem reference nếu được cung cấp, nói học được gì và điều gì không hợp. Chốt cỡ chữ, mật độ, khoảng cách, màu trạng thái, cách nhóm; giữ nhất quán với các trang khác. Không mặc định mỗi nhóm một card; không thêm KPI, biểu đồ, gradient, icon hay hiệu ứng khi không có mục đích. Chưa có reference thì nói rõ, dựng phương án kiểm được; không giả vờ đã nghiên cứu.

Màu, cỡ chữ, bo góc lấy từ token có sẵn: `npm run check` có bước `lint:tok` (`scripts/check-css-tokens.js`) chặn màu viết thẳng, cỡ chữ ngoài thang 13/14/15/16/18/22/28, bo góc không qua `var(--radius)` và viền màu một bên vượt mức trần của từng file. Sửa màn cũ thì dọn luôn giá trị tự đặt ở chỗ đụng tới rồi chạy `--update` để hạ mức trần. Cần màu mới thì khai biến trước, không viết mã màu thẳng.

Đổi một kiểu dáng dùng chung (bo góc, màu, khoảng cách, cỡ nút): tìm mọi chỗ trong CSS của mọi trang bằng một lượt `grep` trước khi sửa, gom vào một PR. Bo góc 8px từng đi ba PR (968, 970, 972 "còn sót", 10/12/2026) vì sửa theo chỗ nhìn thấy.

**Người dùng chọn xong, mở trang xem trực tiếp trước khi sửa dòng đầu tiên** (người dùng chốt 23/12/2026): chạy nền `node scripts/xem-truc-tiep.js` từ worktree đang sửa, mở địa chỉ nó in ra trong khung Browser kèm `#<màn>`, nói một câu cho người dùng biết là đang mở. Trang tự nạp lại mỗi lần lưu, có nút Trước / Sau; người dùng góp ý ngay lúc đang sửa. Để ở nguồn **Web thật** cho người dùng xem: Sau là web đang chạy cộng đúng phần đã sửa. Sửa một màn đang có thì sửa trên code màn đó, không vẽ lại thành trang riêng rồi xin duyệt: bản vẽ lại thiếu thứ web thật đang có (người dùng báo 23/12/2026). Hiện dải "cần gộp main" thì gộp trước khi hỏi ý kiến ([cách làm](../../../docs/development.md#xem-trực-tiếp-lúc-đang-sửa)).

**4. Hành vi và trạng thái.** Ngoài màn đủ dữ liệu, xét:
- đang tải, trống, thiếu dữ liệu (NULL hiện `—`, không như 0), lỗi, mất mạng;
- chữ dài, tên khách có chữ Hán, sổ nhiều dòng, màn hẹp;
- tháng mở và tháng khóa, quyền xem và sửa khác nhau;
- phản hồi sau thao tác, xác nhận hoặc hoàn tác khi đụng tiền: chọn theo mục "Mẫu tương tác" của `mockups/DESIGN.md` (sửa tại ô, dòng hỏi tại chỗ, bước xem lại, hộp giữa màn, băng kết quả); cần mẫu mới thì thêm vào đó đủ ba ý dùng khi, không dùng khi, điểm bắt buộc.

Dùng từ nghiệp vụ người dùng quen; không để thuật ngữ kỹ thuật hay tên bảng DB quyết định cách trình bày.

**5. Kiểm sau khi làm.** Phải xem bản render thật trước khi kết luận: chụp giao diện thật (trang `*-live.html` hay trang gọi `/api/`), không chụp bản fixture cũ như `so-khach-v7.html`. Cách chụp Trước/Sau:
- `cong-no-web-handoff/preview/ban-thu.js` dựng bản thử: trang thật cộng dữ liệu giả trong `preview/ban-thu-du-lieu/`. Trang chưa có file dữ liệu giả thì thêm (chỉ dữ liệu giả). Trước lấy trang ở `origin/main` (`--tu`), Sau lấy worktree; hai bản đặt cùng tên tệp trong hai thư mục.
- `scripts/ui-capture.js` mở bản thử dưới địa chỉ https giả, làm theo các bước khai trong mục `## Ảnh chụp giao diện` của spec (mẫu ở `specs/_template.md`, `"page"` là tên tệp bản thử), chụp ảnh và đo. Sửa nhỏ không có spec thì viết riêng mục đó vào một file `.md` trong scratchpad. Khung nên là `[[1280, 560], [1265, 560]]`: 1265 là 1280 trừ thanh cuộn 15px mà headless không vẽ. Màn có bố cục điện thoại thì thêm `[360, 740], [390, 844], [414, 896]`.
- Chạy từ gốc worktree, sau `npm ci --ignore-scripts`. `$S` là scratchpad của phiên:

  ```bash
  P=cong-no-web-handoff/preview; D=$P/ban-thu-du-lieu/<trang>.js; mkdir -p "$S/truoc" "$S/sau"
  node $P/ban-thu.js --trang <trang>.html --du-lieu $D --tu origin/main --ra "$S/truoc/trang.html"
  node $P/ban-thu.js --trang <trang>.html --du-lieu $D --ra "$S/sau/trang.html"
  node scripts/ui-capture.js --spec <spec.md> --root "$S/truoc" --out "$S/ui-before" --label before
  node scripts/ui-capture.js --spec <spec.md> --root "$S/sau" --out "$S/ui-after" --label after --compare "$S/ui-before/report.json"
  ```
- Soi bản sửa với dữ liệu thật: `node scripts/soi-web-that.js --trang <màn> --ban-sua --anh "$S/that"`. Còn dòng nào thì sửa, hoặc kéo dữ liệu giả cho giống hình dạng thật. Không tới được web thì nói rõ là chưa soi.
- Đọc `$S/ui-after/checks.md`: dòng "MỚI" là do lần sửa này (cỡ chữ dưới 12px, tương phản dưới 4.5:1, chữ kỹ thuật hay tiền viết tắt lọt lên màn, vùng bấm dưới 40px, cuộn ngang, focus không có viền). Mở ảnh PNG để tự xem thứ tự chú ý.
- Phần đo bố cục trong cùng `checks.md`: chữ ngắn (nút, tiêu đề, số tiền, nhãn) rớt dòng, khối bị cắt mà không có "…", mép thẻ cùng cấp lệch 1–6px, số tiền cùng thẻ hay bảng lệch mép phải, thẻ lồng trong thẻ, hai hàng thẻ cùng số thẻ mà chia cột ở chỗ khác nhau. Đây là các lỗi người dùng đã chê 17–18/12/2026 ("lệch", "rớt dòng tùm lum", "thẻ lồng trong khung xanh", "không cân đối"); chạy trên bản Tổng quan trước PR 1075, script bắt đúng thẻ lồng và chữ rớt dòng. **Trước khi đưa người dùng xem** ảnh, bản bấm thử hay canvas: không còn dòng MỚI thuộc các loại này, dòng nào giữ lại thì nói lý do trong báo cáo. Người dùng không phải là người soát lỗi đo được.
- Lớp giả chỉ trả những gì file dữ liệu giả có. Trạng thái cần dữ liệu khác thì thêm vào file đó; không dựng được thì xem bằng trình duyệt trên bản diễn tập hoặc `hao` chỉ đọc, và nói rõ phần nào chưa chụp được.

Kiểm:
- thứ tự chú ý có đúng mục đích màn không;
- tìm thông tin và hành động chính có nhanh không;
- chữ dễ đọc, tương phản đạt, trạng thái tương tác rõ;
- dữ liệu dài và thiếu dữ liệu có làm vỡ bố cục không;
- có theo token và hướng đã chọn không;
- có thông tin lặp hay trang trí gây nhiễu không;
- có dấu hiệu "AI làm" trong danh sách bỏ của [tài liệu chống giao diện AI](reference/chong-giao-dien-ai.md) không, và checklist tương tác ở đó đã đạt chưa.

Thấy lỗi thì sửa rồi kiểm lại. Không render được thì nói rõ phần chưa xác minh. Bước cuối của `UX-NEN-01` là người dùng thật đi hết luồng (xong việc, thời gian, số lỗi): Claude tự xem không thay bước đó.

## Báo cáo

Mỗi nhiệm vụ có bằng chứng ngắn cho ba giai đoạn:
1. Trước khi làm: bài toán, thứ tự ưu tiên, hướng thiết kế.
2. Sau khi làm: ảnh render (dữ liệu giả) và kết quả kiểm (`checks.md` của `ui-capture.js`).
3. Bàn giao: thay đổi chính, lý do, giới hạn còn lại; ghi ĐỀ XUẤT / ĐÃ CHỐT / ĐÃ KIỂM CHỨNG theo `AGENTS.md`.

Người dùng đã chọn bản phác, hoặc việc nhỏ đã rõ, thì làm tới khi xong, không xin duyệt từng bước. Việc mới thì dừng trước khi merge, mời người dùng xem bản đã code xong ở máy; sửa nhỏ thì tự lái màn đó, merge, rồi báo một dòng kèm ảnh Trước/Sau ([`DUYET-THEO-LOAI-01`](../../../docs/decisions/duyet-theo-loai-01.md)). Khi được yêu cầu chỉ phân tích hoặc chờ duyệt phương án thì dừng đúng ở đó. Người dùng chê chung chung thì hỏi lại bằng các chỗ cụ thể kèm phác thảo, không đoán.

**Điều cấm:** dùng dữ liệu khách thật trong bản xem hay ảnh chia sẻ; biến lựa chọn trên UI thành chính sách khi quy tắc còn CÒN MỞ; nhảy vào sửa CSS khi chưa qua bước 1–2 với thay đổi lớn.
