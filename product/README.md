# Product Operating Model

Áp dụng cho WebDebit từ 22/12/2026 theo [PRODUCT-OPERATING-01](../docs/decisions/product-operating-01.md). Đây là cách tổ chức sản phẩm cho một chủ nghiệp vụ làm việc trực tiếp với AI. Quy tắc nghiệp vụ, quyền truy cập và triển khai vẫn theo [hướng dẫn chung](../AGENTS.md).

## Nguồn chính thức

| Câu hỏi | Nguồn duy nhất |
| --- | --- |
| Vì sao phát triển, kết quả nào quan trọng? | [Chiến lược và chỉ số](strategy.md) |
| Bài toán lớn nào đang làm, bằng chứng và bước kế tiếp? | Initiative trong `product/initiatives/` |
| Mốc và thứ tự ưu tiên hiện tại? | [Roadmap](../docs/roadmap.md) và [PLAN](../PLAN.md) (chỉ dẫn tới initiative đang tập trung) |
| Hành vi cụ thể của thay đổi? | [Spec](../specs/README.md) |
| Quy tắc nghiệp vụ và điều đã chốt? | [Nghiệp vụ](../docs/business-rules.md), [quyết định](../docs/decisions.md) |
| Cách thực hiện, kiểm và phát hành? | [Quy trình phát triển](../docs/development.md), code, test, CI, nhật ký triển khai |
| Backlog và việc kỹ thuật? | Màn Theo dõi việc (Sắp làm/Tạm dừng) và PR GitHub; initiative lớn có hồ sơ trong repo, gắn mã vào thẻ/PR |

Tài liệu nhạy cảm và bằng chứng nguồn thật vẫn ngoài Git. Trong initiative chỉ ghi kết quả tổng hợp đã lọc, ngày, môi trường và con trỏ tới hồ sơ được phép truy cập. Không duy trì bản sao độc lập của spec hay quyết định.

## Từ vựng chung

| Thuật ngữ | Nghĩa tại WebDebit |
| --- | --- |
| Requirements Elicitation | Khai thác và làm rõ nhu cầu, phạm vi, ràng buộc và tiêu chí thành công |
| Playback / Alignment | Tóm tắt cách hiểu bằng lời thường và thống nhất những yêu cầu còn chưa rõ với người dùng |
| Outcome | Kết quả đo được cho người dùng hoặc công ty, ví dụ thời gian xử lý hoặc tỷ lệ ghi đúng |
| Opportunity / Problem | Bất tiện hoặc rủi ro đã quan sát, có người chịu ảnh hưởng |
| Initiative | Một bài toán đủ lớn để có mục tiêu, giả thuyết, nhiều giải pháp hoặc nhiều thay đổi; có mã `SK-001` kiểu khu-số |
| Backlog item | Một thay đổi cụ thể, gồm spec nếu đáng kể, có thể là một phần của initiative |
| Baseline | Số đo hoặc quan sát trước thay đổi, kèm phương pháp và phạm vi |
| Hypothesis | Giả thuyết giải pháp sẽ cải thiện một outcome |
| Acceptance criteria | Điều kiện kiểm được để xác nhận hành vi của một thay đổi |
| Usability test | Người sử dụng thực hiện tác vụ, ghi mức hoàn thành, thời gian, lỗi và trợ giúp |
| Release | Bản thay đổi thực sự đã chạy trong môi trường đích |
| Validation | Kiểm kết quả sử dụng sau phát hành, hoặc xác nhận trong môi trường/thời gian đã định |

## Vòng đời Initiative

| Trạng thái | Điều kiện và bằng chứng |
| --- | --- |
| backlog | Có bài toán, người ảnh hưởng và nguồn ghi nhận |
| discovery | Có hoặc đang thu thập bằng chứng, đường cơ sở, giả thuyết |
| ready | Yêu cầu đã thống nhất, phạm vi, outcome, cách đo, giải pháp và tiêu chí đạt đã đủ để triển khai; nêu điều còn mở không chặn |
| in-progress | Đang thực hiện thay đổi trong các spec đã liên kết |
| review | Thay đổi đã sẵn sàng kiểm/duyệt, có PR hoặc bằng chứng tương ứng |
| released | Phạm vi đã định thực sự lên môi trường đích, có revision và bằng chứng triển khai |
| validated | Đã ghi kết quả đo/kiểm người dùng so với tiêu chí outcome; đánh giá đạt hoặc không đạt |
| on-hold | Có lý do tạm dừng, điều kiện làm lại và bước tiếp theo |
| closed | Ngừng initiative hoặc thu hẹp kết thúc với lý do và kết quả đã biết |

Một initiative có thể quay lại discovery khi bằng chứng thay đổi. Mỗi thay đổi con có vòng đời PR riêng. `merged` là trạng thái code giữa review và release; bằng chứng merge không tự xác nhận trạng thái released/validated. Thẻ Theo dõi việc hiện suy cột Đã lên web từ PR merge ([THEO-DOI-01](../docs/decisions/theo-doi-01.md)); khi báo trạng thái sản phẩm phải kiểm release riêng. Sửa cách trình bày thẻ là một thay đổi sản phẩm riêng.

## Ưu tiên và review sản phẩm

Khi chọn việc tiếp theo, đối chiếu mục tiêu hiện hành. Ưu tiên lỗi/rủi ro làm sai sổ hoặc gián đoạn vận hành; với cải tiến, so mức ảnh hưởng, tần suất tác vụ, bằng chứng/confidence và công sức triển khai. Ghi lý do ưu tiên thay vì tự gán điểm khi chưa có dữ liệu. Việc chưa chắc giá trị đi discovery; việc chủ dự án đã tạm dừng vẫn nằm backlog tới khi được giao lại.

Giữ PLAN ngắn: các initiative thực sự đang tập trung, bước tiếp theo và việc đang chặn. Khi thêm một mục tiêu lớn, xét lại thứ tự các việc hiện tại để tránh nhiều hướng song song cùng một phạm vi. Trong phiên review định kỳ hoặc sau một milestone, kiểm outcome, backlog, PR hiện tại và quyết định tiếp tục/thu hẹp/tạm dừng; chỉ cập nhật nguồn chính thức nào có thay đổi.

## Làm rõ và thống nhất yêu cầu (Requirements Elicitation & Alignment)

AI chịu trách nhiệm dẫn dắt trao đổi khi người dùng giao một ý tưởng sản phẩm hoặc thay đổi đáng kể. Bắt đầu bằng việc đọc đủ context liên quan, kiểm hiện trạng từ code, dữ liệu được phép đọc và các quyết định đã chốt. Sau đó xác định rõ:

| Nội dung | Câu hỏi cần trả lời |
| --- | --- |
| Ý định và outcome | Người dùng muốn giải quyết vấn đề gì, vì sao cần làm lúc này? |
| Người dùng và tác vụ | Ai thực hiện, trong hoàn cảnh nào, khó khăn hoặc rủi ro thực tế là gì? |
| Phạm vi và ràng buộc | Luồng/bộ phận nào bị tác động, hành vi nào đã chốt, có giới hạn dữ liệu/quyền/tiền nào? |
| Tiêu chí thành công | Khi nào người dùng coi thay đổi đạt, bằng chứng nào có thể kiểm được? |
| Sự không chắc chắn | Giả định nào còn thiếu bằng chứng, quyết định nào chỉ chủ nghiệp vụ có thể chốt? |

**Cách hỏi:** tự tìm trước câu trả lời đã có trong repo, source và ý định người dùng; hỏi kỹ phần còn mơ hồ có thể làm đổi mục tiêu, phạm vi, luồng, chính sách hoặc giải pháp. Hỏi theo từng nhóm ngắn và cụ thể, có lý do/2–3 phương án với trade-off khi người dùng cần quyết định. Nếu câu trả lời làm phát sinh vấn đề mới có ảnh hưởng đáng kể, hỏi tiếp. Không buộc người dùng biết thuật ngữ kỹ thuật; hỏi bằng ngôn ngữ nghiệp vụ.

**Playback (xác nhận cách hiểu):** trước khi chọn giải pháp hoặc sửa code cho việc lớn còn mơ hồ, tóm tắt bằng lời thường mục tiêu, người dùng, phạm vi, ràng buộc, kết quả mong đợi và điều cần chốt. Người dùng xác nhận hoặc sửa lại; ghi nội dung đã thống nhất vào spec/initiative hiện có. Phải nhận được câu trả lời cho những quyết định có ảnh hưởng đáng kể trước khi làm phần phụ thuộc. Chừng đó, AI vẫn tiếp tục đọc, đo hoặc so phương án không phụ thuộc vào câu trả lời.

**Bàn trước, làm sau** ([BAN-TRUOC-01](../docs/decisions/ban-truoc-01.md)): với việc mới, playback đi kèm hai bản phác trên màn thật; người dùng chọn rồi mới sửa mã. Mẫu tin nhắn và cách phác nhanh ở skill [`ban-truoc-lam-sau`](../.claude/skills/ban-truoc-lam-sau/SKILL.md).

**Mức áp dụng:**

| Loại yêu cầu | Cách bắt đầu |
| --- | --- |
| Lỗi rõ ràng, sửa nhỏ, yêu cầu kỹ thuật đã cụ thể | Kiểm hiện trạng và thực hiện trong phạm vi; hỏi nếu phát hiện điểm chưa rõ có ảnh hưởng đáng kể; lỗi đụng tiền theo [SUA-LOI-01](../docs/decisions/sua-loi-01.md) |
| Ý tưởng, yêu cầu mơ hồ, thiết kế/luồng mới hoặc thay đổi lớn | Elicitation và playback kèm hai bản phác; nghiên cứu bằng chứng, người dùng chọn rồi mới đầu tư triển khai |
| Quy tắc nghiệp vụ, tiền, quyền hoặc quyết định còn mở | Đối chiếu quyết định hiện hành; hỏi chủ nghiệp vụ và ghi nội dung được chốt trước phần phụ thuộc |

Khi người dùng đã nêu hoặc duyệt đủ yêu cầu, dùng nội dung đó làm căn cứ, không lặp lại yêu cầu xác nhận. AI tự quyết các chi tiết kỹ thuật có thể đảo ngược trong phạm vi đã giao và ghi giả định khi cần. Nếu người dùng đổi ý giữa chừng, cập nhật cách hiểu và spec/initiative, kiểm lại phần bị tác động trước khi tiếp tục.

Ví dụ yêu cầu "làm lại Sổ khách cho dễ dùng hơn": đọc `SK-001`, xem luồng đang chạy và dữ liệu hoạt động, xác định tác vụ cần cải thiện rồi hỏi người dùng về điểm vướng còn thiếu và mức ưu tiên. Sau khi thống nhất mục tiêu/tác vụ/tiêu chí, mới xác định phương án giao diện có thể kiểm được.

## AI làm việc qua các phiên

1. **Nhận yêu cầu.** Đọc [AGENTS](../AGENTS.md), chiến lược, initiative liên quan và [MAP](../MAP.md). Đọc spec/decision/code theo phạm vi. Với yêu cầu mới, xác định vấn đề và nguồn bằng chứng trước khi chọn giải pháp. Áp dụng elicitation/playback ở mục trên cho thay đổi đáng kể hoặc yêu cầu mơ hồ. Ghi giả định riêng.
2. **Chọn mức công việc.** Sửa lỗi nhỏ, bảo trì, hiệu chỉnh chữ/hiển thị giữ quy trình phát triển rút gọn. Tính năng, thay đổi luồng, thiết kế lại hoặc bài toán nhiều PR dùng initiative (tạo mới chỉ khi chưa có initiative phù hợp). Không tạo một initiative cho mỗi commit hay mỗi bug.
3. **Discovery.** Đọc dữ liệu hoạt động, phản hồi người dùng và hiện trạng. Khi số đo chưa có, ghi kế hoạch đo, chỉ tiếp tục phần có bằng chứng hoặc có thể đảo ngược. Với luồng mới, kiểm giả thuyết bằng mẫu/so sánh tác vụ trước khi đầu tư nhiều vào code. Điều cần chủ nghiệp vụ quyết định phải được ghi rõ; AI tự xử lý lựa chọn kỹ thuật trong phạm vi đã giao.
4. **Delivery.** Dùng [spec hiện có](../specs/_template.md), liên kết initiative nếu có, gắn PR vào thẻ Theo dõi việc. Tuân quy trình frontend, kiểm code/DB/trình duyệt và giới hạn ghi tiền. Uỷ quyền, review và phát hành theo quy định hiện hành của từng công cụ và phạm vi nhiệm vụ.
5. **Đo và học.** Sau release, ghi observation đúng revision/môi trường. Nếu chưa có kết quả người sử dụng, ghi bước cần xác nhận. Đối chiếu outcome và ghi quyết định tiếp theo.
6. **Bàn giao.** Cập nhật initiative khi thay đổi giai đoạn, bằng chứng hoặc bước kế tiếp; ghi rõ việc đã làm, việc còn mở và nơi tiếp tục. Một phiên khác có thể nối từ đây mà không cần đọc chat cũ.

Các bước này là trách nhiệm công việc của AI trong phiên hiện tại, không yêu cầu lập nhóm agent hay tạo tài liệu bổ sung cho từng vai trò. Không đặt quy tắc nghiệp vụ bằng giả định hoặc tự mở các việc đã tạm dừng.

Kiểm `npm run check` có bước `lint:product` đọc hồ sơ initiative và kiểm tên/mã, trạng thái, ngày, mục bắt buộc và việc khai bằng chứng release/validation. Bước này kiểm cấu trúc, không thay việc đối chiếu bằng chứng thật.

## Mẫu và áp dụng thử

- [Mẫu Initiative](initiatives/_template.md).
- [SK-001 · Hiệu quả sử dụng Sổ khách](initiatives/sk-001.md) là bài toán thử mô hình mới. Các việc đang phát triển vẫn đi theo nhánh/PR và quyết định của chúng.
- [BCT-001 · Báo cáo tháng trả lời được hai câu hỏi](initiatives/bct-001.md).
