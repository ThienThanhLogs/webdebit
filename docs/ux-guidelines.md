# Hướng dẫn UX/UI

Nguồn chung duy nhất về cách làm giao diện trong repo, cho Claude, Codex và mọi người. `AGENTS.md`, `CLAUDE.md`, skill và [quy trình frontend](development.md#quy-trình-frontend) chỉ trỏ về đây. Đổi cách làm thì sửa trang này, không chép sang file khác. Luật tiền ở [business-rules](business-rules.md).

Người dùng chốt quy trình 10 bước, bước phản biện và bốn mức kết quả kiểm ngày 22/12/2026. Ngưỡng nào còn là đề xuất thì ghi ngay tại chỗ.

| Việc | Mức thường gặp | Đọc |
|---|---|---|
| Sửa bất kỳ giao diện nào | | Trang này, và dòng của khối đang sửa ở [Tra luật theo khối](ux-tra-cuu.md) |
| Chỉnh khoảng cách, màu, hình, nhãn | L1 | Không thêm. Cần token thì đúng mục của [DESIGN.md](../cong-no-web-handoff/preview/mockups/DESIGN.md) |
| Lỗi hiển thị: tràn, lệch, mất chữ | L1 hoặc L2 | Tái hiện và tìm nguyên nhân trước khi sửa (skill `go-loi-co-he-thong`); [sổ bài học](design-lessons.md) xem đã gặp chưa |
| Thêm hoặc sửa một thành phần: hộp thoại, menu, ô tiền, bộ lọc | L2 | Quyết định mà dòng của khối dẫn tới; đúng mục của DESIGN.md |
| Làm lại một khối; chọn giữa hai cách; phản biện một yêu cầu | L3 | Như L2, thêm [nguyên tắc thiết kế](design-principles.md) và nhật ký quyết định của màn |
| Làm lại cả màn, màn mới, đổi hành trình người dùng | L3, có tiền thì L4 | Thêm initiative của việc (`product/initiatives/`), [nền người dùng](ux-nen-nguoi-dung.md), [luồng dữ liệu](ux-luong-du-lieu.md), [luồng thao tác](ux-buoc-03-luong-thao-tac.md), [bản đồ màn](../.claude/skills/kiem-chung-web/man/README.md) |
| Đổi cách nhập, hỏi lại, xác nhận, ghi tiền | L4 | [Kiểm thử đối kháng](kiem-thu-doi-khang.md); quyết định của khối; [luật tiền](business-rules.md). Đổi luật thì hỏi người dùng trước |
| Review độc lập | Theo việc được review | Kiểm thử đối kháng mục 1, 4, 6. Đọc code và chạy lại, không đọc lời kể |
| Điều tra hồi quy; lỗi lọt qua lệnh kiểm; lỗi lặp lại | Theo chỗ hỏng | Skill `go-loi-co-he-thong`; sổ bài học (tìm bài cùng loại trước, sửa xong thì ghi); lệnh kiểm trên bản trước và bản sau |
| Thử một AI, hoặc thử một lần đổi quy trình | | [Bộ đề đánh giá](design-evaluation.md) |
| Cần lý thuyết đứng sau một nguyên tắc, hoặc bị chê "giống AI làm" | | [Nền học thuật](../.claude/skills/thiet-ke-ux/reference/nen-tang-hoc-thuat.md), [chống giao diện AI](../.claude/skills/thiet-ke-ux/reference/chong-giao-dien-ai.md) |

Không việc nào phải đọc hết các trang trên. [Mức rủi ro](#mức-rủi-ro) L1 đến L4 quyết định làm bước nào và kiểm tới đâu.

## Người dùng và màn thật

- Người dùng chính trên 40 tuổi, quen Excel. Đúng luồng nghiệp vụ quan trọng hơn hình thức, không có thông tin thừa (người dùng chốt 16/10/2026).
- Màn 1280×720 mức logic, Chrome còn **1265×560** nhìn thấy sau khi trừ thanh cuộn (đo 18/10/2026). Đây là cỡ phải đo đầu tiên.
- Một sổ thường có 4 chuyến và 1 phiếu thu mỗi tháng, nhưng một phần mười số tháng có từ 28 chuyến hoặc từ 3 phiếu, nhiều nhất 220 chuyến và 30 phiếu (đo 19/12/2026). Thiết kế phải ổn ở cả hai đầu.

## Nguyên tắc

ĐỀ XUẤT từ 16/10/2026, đang dùng cho tới khi người dùng chỉnh.

1. **Một màn, một việc chính.** Nút chính rõ, việc phụ nhẹ hơn.
2. **Chỉ hiện thứ cần để quyết định ở bước đó.** Không đưa lên màn mã quyết định, từ kỹ thuật hay lời giải thích quy trình.
3. **Dễ đọc.** Theo [chuẩn đo](#chuẩn-đo). Không chỉ dùng màu để báo trạng thái, luôn kèm chữ.
4. **Từ nghiệp vụ quen thuộc.** Nút ghi đúng việc nó làm. Câu báo nói chuyện gì đã xảy ra và cần làm gì tiếp.
5. **Tiền rõ ràng.** VND nguyên, căn phải, chữ số đều. Chưa có số là `—`, không phải 0. Khoản chờ hay thiếu giá không lẫn vào tổng và phải nói ra.
6. **Thao tác chắc tay.** Việc đụng tiền cho thấy trước → sau rồi mới ghi. Làm được hết bằng bàn phím; không bắt buộc rê chuột, kéo thả hay phím tắt.
7. **Lỗi ngay tại chỗ.** Báo ở đúng ô, giữ nguyên thứ đã gõ.
8. **Nhất quán.** Cùng một việc thì cùng hình dạng, cùng chỗ, cùng chữ ở mọi màn.

## Quy trình 10 bước

| Bước | Làm gì | Xong khi |
|---|---|---|
| 1. Hiểu việc | Ai dùng, đang làm dở việc gì, vướng ở đâu. Lời chê là triệu chứng, tìm điều họ muốn đạt | Viết được một câu "người dùng cần … để …" |
| 2. Lấy mốc | Đo và chụp bản hiện tại lẫn bản trước đó. Đi thử cùng việc đó trên web đang chạy | Có số, có ảnh của bản cũ |
| 3. Nghiên cứu, khi cần | [Tra luật của khối](ux-tra-cuu.md). Màn mới thì đo thói quen ở Lịch sử thao tác. Xem sản phẩm khác chỉ khi chưa có mẫu sẵn | Nêu được luật nào áp dụng |
| 4. Thiết kế | Nhìn gì trước, cái gì luôn thấy, cái gì mở khi cần, làm bằng chuột và phím ra sao. Việc mới hay thay đổi lớn thì hai bản phác khác cấu trúc, vẽ trên màn thật | Có danh sách trạng thái và điều phải giữ nguyên |
| 5. Phản biện | Trả lời [chín câu](#phản-biện-trước-khi-sửa) bằng số hoặc ảnh | Đánh đổi đáng kể đã nói với người dùng. Việc mới thì họ đã chọn một bản phác; chưa chọn thì chưa sửa mã ([BAN-TRUOC-01](decisions/ban-truoc-01.md)) |
| 6. Làm | Dùng token và thành phần chung. Đổi kiểu dùng chung thì `grep` mọi chỗ trước, sửa một lượt | Không thêm giá trị tự đặt, không trùng tên lớp CSS |
| 7. Máy kiểm | Chạy [lệnh kiểm](#kiểm-giao-diện-trước-khi-bàn-giao) của loại giao diện đó | Hết BLOCKER, WARNING nào giữ lại đều có lý do |
| 8. Tự xem ảnh | Đi hết luồng tới bước cuối cùng. Mở ảnh ở 1265×560 và 390×844 | Đã nhìn mọi khối và mọi bước vừa sửa |
| 9. Hồi quy | So trước và sau cùng dữ liệu, cùng cỡ, gồm cả khối không định sửa | Chỗ nào kém đi đều có lý do |
| 10. Người dùng xem | Đưa bản bấm thử, nêu đánh đổi và chỗ cần họ quyết. Xem trước khi merge hay chỉ nhận ảnh sau khi merge thì theo loại thay đổi ([DUYET-THEO-LOAI-01](decisions/duyet-theo-loai-01.md)) | Có câu trả lời, hoặc ghi CÒN MỞ |

## Mức rủi ro

Mức quyết định làm bước nào, mở trang nào và kiểm tới đâu. Việc chạm nhiều mức thì theo **mức cao nhất mà thay đổi thật sự chạm tới**: đổi màu một nút trong hộp phiếu thu là L1, đổi cách hộp đó đọc số tiền là L4. L3 và L4 là việc đáng kể theo Product Operating Model (`product/README.md`): gắn với initiative, làm rõ yêu cầu và nhắc lại cách hiểu trước khi chọn phương án. ĐỀ XUẤT của Claude 22/12/2026 theo khung bốn mức người dùng giao; thay đoạn "Sửa nhỏ" trước đây.

| Mức | Ví dụ | Bước | Phải kiểm trước khi báo xong |
|---|---|---|---|
| **L1 · Hình thức** | Khoảng cách, màu, hình, viền, một nhãn; không đổi bố cục, luồng hay chữ của câu hỏi về tiền | 1, 5 (một câu), 6, 7, 8, 9 | Mọi chỗ dùng chung kiểu vừa sửa (`grep`); các trạng thái dữ liệu của khối đó; lệnh kiểm trước và sau ở cỡ màn bị ảnh hưởng; tự xem ảnh tới bước cuối của luồng |
| **L2 · Một thành phần** | Hộp thoại, thanh công cụ, bộ lọc, bố cục của ô nhập | 1 đến 9 | Như L1, thêm: thành phần này để làm việc gì; đủ bộ trạng thái; chuột và bàn phím hai chiều, tiêu điểm; mọi cỡ ở [chuẩn đo](#chuẩn-đo); đi hết luồng chứa nó |
| **L3 · Làm lại khối, màn, luồng** | Quy trình ghi phiếu, nhập giá hàng loạt, điều chỉnh công nợ, màn mới | Đủ 10, hai phương án khác cấu trúc | Như L2, thêm: luật của từng bước ([bảng tra](ux-tra-cuu.md)); mốc bản cũ; bảng so phương án và sáu góc nhìn ([nguyên tắc](design-principles.md) mục 4); đi hết luồng cả đường lùi; hồi quy khối không định sửa; thứ được và thứ mất bằng số; người dùng tự đi hết luồng |
| **L4 · Đụng tiền hoặc không lùi được** | Cách đọc, hỏi lại, xác nhận, ghi tiền; xóa chuyến có tiền; hủy phiếu; đổi VAT; phân bổ nợ | Theo phần giao diện (L1 đến L3) | Thêm vào mức đó: luật giữ nguyên, nêu mã quyết định; nguồn có thẩm quyền của từng đáp án; đáp án độc lập với thứ đang kiểm; bất biến; ca phủ định; đường lùi và thứ còn lại trong Lịch sử; gate của dự án ([lệnh check](development.md#lint-và-lệnh-check), harness PostgreSQL khi đụng SQL). Cách làm ở [kiểm thử đối kháng](kiem-thu-doi-khang.md). Lệch quyết định thì dừng và hỏi |

L1 vẫn không bỏ bước 7 và 9: ngày 22/12/2026 một tên lớp CSS bị trùng đã đẩy ghi chú phiếu thu ra ngoài hộp xác nhận, và năm lần báo "đạt" sau đó không ai mở tới bước xác nhận ([BH-06](design-lessons.md#bh-06-báo-xong-khi-bằng-chứng-còn-yếu), [BH-07](design-lessons.md#bh-07-tên-lớp-css-dùng-chung-kéo-lệch-khối-khác)).

## Phản biện trước khi sửa

Góp ý của người dùng luôn đúng về chỗ đau, chưa chắc đúng về cách chữa. AI phải có chính kiến, có số, nói lịch sự; không gật theo phản xạ và cũng không cãi cho có.

1. Người dùng thật sự muốn giải quyết chuyện gì?
2. Phương án này cải thiện điều gì, đo bằng gì?
3. Phải đánh đổi điều gì?
4. Có mất thông tin cần để tránh sai tiền không?
5. Có giảm số dòng, số việc nhìn thấy cùng lúc không?
6. Có thêm lần bấm, lần cuộn, quãng mắt phải đi không?
7. Có lệch với khối cùng loại ở chỗ khác không?
8. Có cách đơn giản hơn mà được như vậy không?
9. Dữ liệu trống, ít, nhiều, bất thường thì ra sao?

| Người dùng nói | Đo trước khi làm | Cách thường tốt hơn làm y lời |
|---|---|---|
| "Ghim cái này lại" | Phần ghim chiếm bao nhiêu phần trăm màn 1265×560, bảng còn mấy dòng | Ghim một dòng gọn có đúng thứ cần nhìn, phần còn lại cuộn đi |
| "Bỏ bớt cho gọn" | Từng thứ sắp bỏ: ai nhìn nó để quyết định gì | Bỏ lời giải thích và thứ lặp lại, giữ thông tin chống sai tiền |
| "Cố định chiều cao" | Khoảng trắng khi có 0 và 1 mục, phần bị giấu khi có 20 mục | Cố định chỗ của nút, cho khối cao theo dữ liệu tới một mức trần |

**Không được bỏ khi tối giản:** nợ trước → sau ở mọi hộp đụng nợ ([SO-GON-04](decisions/so-gon-04.md) mục 5); hỏi lại khi nghi trùng phiếu ([PHIEU-TRUNG-01](decisions/phieu-trung-01.md)) và khi giá ngoài khoảng ([GIA-DON-VI-01](decisions/gia-don-vi-01.md)); chữ "tạm tính" và số chuyến chưa có giá ([SK-PHASE-02](decisions/sk-phase-02.md)); khách dư ([V7-CSM](decisions/v7-csm.md)); lý do khi hủy phiếu.

**Đánh đổi đáng kể** (ĐỀ XUẤT) là một trong các việc: mất từ hai dòng dữ liệu trở lên ở 1265×560, thêm một lần bấm cho việc làm hằng ngày, bỏ một thông tin ở danh sách trên, đảo một điều đã chốt. Gặp thì nói trước khi làm phần phụ thuộc, bằng ba câu: hiểu người dùng muốn gì, làm y lời thì mất gì (một con số), cách nào tốt hơn. Phần không phụ thuộc vẫn làm tiếp.

> Ví dụ, 22/12/2026, người dùng muốn khối tháng không trôi mất khi cuộn. Làm y lời: ở 1265×560 bảng chuyến còn 3–4 dòng, bản trước đó thấy 8. Cách tốt hơn: ghim đầu sổ và dải tháng; khi khối tháng khuất thì dải tháng hiện "Đã thu" và nút Ghi phiếu thu. Vẫn biết đang ở khách nào, tháng nào, nợ bao nhiêu, mà bảng thấy 10 dòng.

## Chuẩn đo

| Mục | Máy tính | Điện thoại |
|---|---|---|
| Cỡ phải đo | **1265×560**, 1280×800, 1440×900, 1920×1080, 800×900 | 390×844 |
| Cỡ chữ | Thang 13 · 14 · 15 · 16 · 18 · 22 · 28; chữ trong bảng và cạnh số từ 14 | Như máy tính, ô nhập 16 |
| Tương phản | 4,5:1; chữ từ 24px (hoặc 18,66px đậm), viền ô nhập 3:1 | Như máy tính |
| Vùng bấm | Nút, ô nhập, viên lọc 40px; nút hình trên thanh của bảng 36px | 44px |
| Trong bảng | Dòng chuyến 35px; vật bấm được không dưới 24×24 | Dòng 44px |
| Khoảng cách | Nhịp 4 · 8 · 12 · 16 · 20, hình cách chữ 6 | Như máy tính |
| Vùng ghim khi cuộn | Không quá 40% chiều cao ở 1265×560 (ĐỀ XUẤT) | Như máy tính |
| Cuộn | Trang không cuộn ngang; không có vùng cuộn dọc nằm trong vùng cuộn dọc | Như máy tính |

Dòng chuyến 35px và nút 36px là ngoại lệ đã chốt để thấy nhiều dòng ([SO-GON-08](decisions/so-gon-08.md) mục 19, [THANH-CHUYEN-01](decisions/thanh-chuyen-01.md) mục 6). Ngưỡng riêng của từng màn, như số dòng chuyến phải thấy, ghi ở [trang tra cứu](ux-tra-cuu.md).

## Kiểm giao diện trước khi bàn giao

Áp dụng cho mọi lần sửa giao diện, kể cả bản thử. Người dùng không phải là người soát lỗi máy đo được.

1. **Liệt kê trạng thái** bị ảnh hưởng: trống, một, vài, rất nhiều, chữ dài, thiếu dữ liệu, số âm, đang tải, lưu lỗi, mất mạng, không có quyền. Ghi điều phải đứng yên khi đổi trạng thái.
2. **Chạy lệnh kiểm** theo bảng dưới, trên cả bản trước và bản sau.
3. **Thử từng luật** ở dòng của khối đã sửa trong [bảng tra](ux-tra-cuu.md). Lệnh kiểm chỉ biết luật đã có phép đo: ngày 22/12/2026 nó xanh trong khi bản thử còn tám chỗ trái quyết định, như gõ "38500" vào ô giá là ghi 38.500 đồng. Luật nào chưa có phép đo thì thêm.
   **Bản thử chép luật nào của web thì đáp án phải do chính code của web trả ra**, không viết tay: cách đọc số, ngày, mức phải hỏi lại. Cùng ngày đó, lệnh lại xanh trong khi gõ "1.234,567" vào ô giá thì bản thử ghi một triệu hai, còn web báo lỗi; người viết phép kiểm chỉ thử những cách gõ mình nghĩ ra. So thẳng với hàm của web thì ra 68 chỗ lệch trong một lần chạy. Mẫu: [`so-khach-nhu-web.js`](../scripts/kiem-ui/so-khach-nhu-web.js). Web cũng có thể lệch quyết định: chỗ đó đáp án theo quyết định và ghi rõ là đang lệch ([đáp án lấy từ đâu](kiem-thu-doi-khang.md#1-đáp-án-lấy-từ-đâu)).
4. **Đi hết luồng** bằng chuột rồi bằng bàn phím hai chiều: mở, đóng, quay lại, ghi. Xem tiêu điểm về đâu, chỗ cuộn và chữ đang gõ có còn không.
5. **Tự mở ảnh**, so với bản trước. Máy không biết màu có hài hòa, chữ có dễ hiểu, thứ quan trọng có đủ nổi không.
6. **Báo kết quả** theo bốn mức, ảnh để ngoài repo, chỉ dùng dữ liệu giả.

| Đang sửa | Lệnh | Chứng minh được |
|---|---|---|
| Bản thử Sổ khách | `npm run check:ui:so-khach` ([cách dùng](development.md#kiểm-giao-diện-sổ-khách)) | Bản thử, không phải web |
| Một trang của web | Lái màn, quét bố cục, chụp trước và sau ([cách làm](development.md#chụp-trước-và-sau-của-một-trang)) | Trang thật với dữ liệu giả |
| Trang của web, trước khi merge | `node scripts/soi-web-that.js --trang <màn> --ban-sua` ([cách làm](development.md#soi-web-thật)) | Bản sửa với độ dài dữ liệu thật, chỉ đọc |
| Bản thử khác | Playwright đo và chụp trực tiếp, ghi theo bốn mức | Đúng phần đã chạy |

| Mức | Nghĩa | Xử lý |
|---|---|---|
| BLOCKER | Có thể ghi sai tiền, mất thứ đã gõ, không làm xong việc, kẹt bàn phím, không đọc hay bấm được, thấy ít dòng hơn mục tiêu mà người dùng chưa nhận | Sửa xong mới mời xem. Chỉ còn chỗ phải người dùng chọn thì nêu đúng chỗ đó khi mời xem |
| WARNING | Vẫn xong việc nhưng chậm, khó tìm hoặc lệch chuẩn | Sửa, hoặc nói lý do giữ lại |
| PASS | Đã chạy đúng tình huống và đạt | |
| NOT TESTED | Chưa chạy được | Nói phần nào, vì sao. Không tính là đạt |

**Trước khi báo xong, trả lời đủ sáu câu:** (1) đã kiểm luật nghiệp vụ nào; (2) so với web đang chạy và bản trước, tốt hơn ở đâu, bằng số nào; (3) chỗ nào kém đi; (4) máy đo thấy gì; (5) điều gì chỉ thấy khi xem ảnh; (6) điều gì phải chờ người dùng thật đánh giá. Không nói "chuyên nghiệp" hay "đạt chuẩn" khi chưa có số hoặc người dùng thật xác nhận.

## Bản xem và bản thử

- Khung màn chỉ chứa thứ người dùng sẽ thấy; ghi chú cho người duyệt để ngoài khung. Vẽ đúng tỉ lệ 1:1.
- Chỉ dùng dữ liệu bịa. Không bịa thêm luật, tính năng hay trạng thái chưa có trong spec; chưa chốt thì ghi CÒN MỞ.
- Giữ lại bản vừa được duyệt (commit, hoặc bản sao ngoài repo) làm mốc so sánh trước khi sửa tiếp.
- Bản thử đẹp không thay kiểm thử với backend và không cấp quyền ghi tiền.
