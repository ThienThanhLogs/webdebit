# Nguyên tắc thiết kế: nghĩ gì trước khi vẽ, chọn thế nào khi hai điều tốt kéo ngược nhau

Trang này giữ **cách phán đoán**, dùng cho mọi màn của WebDebit. Quy trình, chuẩn đo và mức rủi ro ở [Hướng dẫn UX/UI](ux-guidelines.md); luật đã chốt của từng khối ở [bảng tra](ux-tra-cuu.md); màu, chữ, thành phần ở [DESIGN.md](../cong-no-web-handoff/preview/mockups/DESIGN.md); lý thuyết đứng sau (Fitts, Hick, Gestalt, WCAG) ở [nền học thuật](../.claude/skills/thiet-ke-ux/reference/nen-tang-hoc-thuat.md). Cách làm rõ yêu cầu với người dùng theo Product Operating Model (`product/README.md`, mục "Làm rõ và thống nhất yêu cầu"), không chép lại ở đây.

**Trạng thái:** ĐỀ XUẤT của Claude ngày 22/12/2026, rút từ đợt làm lại Sổ khách ([nhật ký](decisions/sk-phase-04.md)) và [sổ bài học](design-lessons.md). Dòng nào dẫn một quyết định thì theo quyết định đó. Nguyên tắc ở đây không thắng một quyết định đã chốt; thấy hai bên lệch nhau thì nói ra, không tự chọn.

## 1. Trước khi vẽ: mười hai câu về việc của người dùng

Trả lời bằng thứ đã có trong repo trước. Mỗi câu trả lời ghi rõ là **bằng chứng** (đo được, đọc được, có nguồn) hay **giả định**. Chỉ hỏi người dùng câu nào không tự tìm được và câu trả lời làm đổi phương án.

| Câu hỏi | Tự tìm ở đâu |
|---|---|
| 1. Ai dùng màn này? | [Nền người dùng](ux-nen-nguoi-dung.md) mục 8, quyền ở [QUYEN-01](decisions/quyen-01.md) |
| 2. Họ cần làm xong việc gì? | Initiative của việc (`product/initiatives/`), [bản đồ từng màn](../.claude/skills/kiem-chung-web/man/README.md) |
| 3. Bao lâu làm một lần? | Đếm ở Lịch sử thao tác; số đã đo ở [nền người dùng](ux-nen-nguoi-dung.md) mục 2, 3 |
| 4. Điều gì đang làm họ chậm hoặc sai? | Lời chê gần nhất trong quyết định của màn, các file `docs/ux-audit-*.md`, tự đi luồng trên bản thử |
| 5. Sai một lần thì mất gì? | [Luật tiền](business-rules.md); từ đó ra [mức rủi ro](ux-guidelines.md#mức-rủi-ro) |
| 6. Thứ gì phải thấy cùng lúc? | Những số phải so với nhau mới quyết định được (nợ trước và sau; số tiền, ngày, khách) |
| 7. Thứ gì chỉ cần khi tra cứu? | Phần còn lại: cho mở bằng một lần bấm |
| 8. Thao tác nào làm nhiều nhất? | Như câu 3; thao tác này được đường ngắn nhất và làm được bằng bàn phím |
| 9. Thao tác nào hiếm nhưng sai là nặng? | Việc đụng tiền không lùi được bằng một chạm: hủy phiếu, điều chỉnh tháng, đổi VAT, xóa dòng |
| 10. Thiết bị, cỡ màn? | [Người dùng và màn thật](ux-guidelines.md#người-dùng-và-màn-thật): đo 1265×560 trước |
| 11. Nhìn vào đâu để biết đã tốt hơn? | Chọn số đo ở mục 2, ghi vào initiative trước khi làm |
| 12. Có cách đơn giản hơn không? | Sửa chữ, đổi giá trị mặc định, bỏ bớt, hoặc không làm. Ghi lý do loại từng cách |

## 2. Số đo: chọn theo việc, không bịa

| Số đo | Hợp khi | Đo bằng thứ đã có | Dễ lừa ở chỗ |
|---|---|---|---|
| Số lần bấm, số phím cho một việc | Việc lặp hằng ngày | Đếm trong kịch bản lái màn | Ít bấm hơn nhưng phải nhớ nhiều hơn |
| Số dòng thấy, quãng cuộn, kéo ngang | Bảng làm việc | Cổng kiểm: `so-dong-mo`, `so-dong-cuon`, `keo-ngang` | Đạt bằng cách thu chữ, giấu thông tin |
| Thứ thấy cùng lúc ở bước quyết định | Hộp xác nhận, bước đụng tiền | Liệt kê thứ phải so, tìm trong ảnh 1265×560 | Có trên màn nhưng phải cuộn mới thấy |
| Số ô phải gõ lại thứ máy đã biết | Luồng nhiều bước | Đếm khi đi luồng | |
| Số lần đổi màn, đổi hộp | Việc đi qua nhiều màn | Đếm khi đi luồng | |
| Đường lùi sau khi ghi | Mọi thao tác ghi | Có lùi được không, mấy bước, có mất gì đã gõ | Hoàn tác một chạm ở chỗ quyết định đã cấm |
| Đường ghi sai tiền còn lại | Mức L3, L4 | [Kiểm thử đối kháng](kiem-thu-doi-khang.md) | Chỉ thử các ca mình nghĩ ra |
| Thời gian xong việc, tỉ lệ nhập sai của người thật | Khi có lượt thử với người nhập | Chưa có trên web: ghi NOT TESTED | Bấm giờ kịch bản máy rồi gọi là thời gian của người |

- Số chỉ lấy từ ba nguồn: máy đo, Lịch sử thao tác, người dùng nói. Ước chừng thì ghi là giả định. Không có thì ghi "chưa đo".
- Không khoe một số đo. Mỗi phương án ghi cả số được và số mất, ít nhất ba dòng: việc chính nhanh hay chậm hơn, còn mấy dòng ở 1265×560, thông tin chống sai tiền còn đủ không.

## 3. Phán đoán thiết kế

Mỗi nguyên tắc có chỗ dùng và chỗ không dùng. "Kiểm bằng" ghi tên phép kiểm của [cổng kiểm Sổ khách](development.md#kiểm-giao-diện-sổ-khách) khi đã có; màn khác thì đo cùng điều đó.

| Đang phân vân về | Xem |
|---|---|
| Thứ bậc: thứ gì nổi, đọc theo thứ tự nào | P5, P11 |
| Xếp thông tin: gộp, ẩn, bỏ | P3, P11; mục 1 câu 6 và 7 |
| Khoảng cách, canh mép, chia khối | P2, P13; [nhịp và bề mặt](../cong-no-web-handoff/preview/mockups/DESIGN.md#spacing--bề-mặt) |
| Tương tác: nút ở đâu, hỏi lại khi nào, bàn phím | P4, P6, P7, P9, P12; Fitts, Hick, Gestalt ở nền học thuật |
| Màn nghiệp vụ dày số: bảng, ghim, sửa tại ô, ô tiền | P1, P6, P8, P9; [mẫu tương tác](../cong-no-web-handoff/preview/mockups/DESIGN.md#mẫu-tương-tác-khi-dùng-khi-không-dùng) |
| Chất lượng hình: chữ, màu, tương phản, trạng thái | P5, P10; DESIGN.md; [chuẩn đo](ux-guidelines.md#chuẩn-đo) |

**P1. Bảng là chỗ làm việc: chia chiều cao màn trước khi xếp khối, ghim thật ít.**
- Dùng khi: màn có bảng mà người dùng làm việc trong đó (Sổ khách, Việc cần làm, Bảng thu). Chỉ ghim thứ trả lời "đang ở đâu" và "làm gì tiếp".
- Đừng dùng khi: màn chỉ để đọc một kết luận (Tổng quan). Ở đó con số tổng mới là việc chính.
- Đúng: Sổ khách ghim tên khách, số nợ và dải tháng; khối tháng trôi đi, cuộn xuống thì 1265×560 thấy 10 dòng chuyến. Sai: ghim cả khối tháng, còn 3 dòng.
- Đổi lại: muốn xem từng phiếu phải cuộn lên hoặc bấm "Đã thu". Kiểm bằng: `so-dong-mo`, `so-dong-cuon`, `vung-ghim`, `ngu-canh`.

**P2. Khối cao theo dữ liệu, nút ở yên một chỗ quen tay.**
- Dùng khi: số mục thay đổi nhiều (phiếu thu: thường 1, có tháng 30).
- Đừng dùng khi: khối là bảng chính đã có khung cuộn riêng.
- Đúng: danh sách phiếu dài theo số phiếu tới một mức trần, nút Ghi phiếu thu ngay dưới phiếu cuối. Sai: cố định ba dòng, tháng một phiếu để trống, tháng hai mươi phiếu bị giấu.
- Đổi lại: khối bên dưới xê dịch khi đổi tháng, phải nói xê dịch bao nhiêu. Kiểm bằng: `khoang-trong`, `bang-dung-yen`, đo ở 0, 1, 3 và 20 mục.

**P3. Tối giản là bỏ thứ không dùng để quyết định, không bỏ thứ chống sai.**
- Dùng khi: màn có lời giải thích, số lặp lại, trạng thái ai cũng biết.
- Đừng dùng khi: thứ sắp bỏ cho thấy hậu quả của thao tác tiền, hoặc là câu hỏi lại khi số có vẻ sai. Danh sách không được bỏ ở [Hướng dẫn UX/UI](ux-guidelines.md#phản-biện-trước-khi-sửa).
- Đúng: bước xác nhận phiếu thu bỏ bảng chia nợ theo tháng, giữ một dòng nợ trước → sau. Sai: bỏ luôn nợ trước.
- Đổi lại: thêm một dòng trên màn. Kiểm bằng: `no-truoc-sau`, `mat-chu`, hỏi "ai nhìn thứ này để quyết định gì" cho từng thứ định bỏ.

**P4. Một việc, một khung: các bước của cùng một việc giữ nguyên chỗ, cỡ và thứ tự.**
- Dùng khi: hộp nhiều bước (nhập, xác nhận, kết quả) và lúc báo lỗi.
- Đừng dùng khi: bước sau là một việc khác hẳn.
- Đúng: hộp phiếu thu đứng yên khi sang bước xác nhận, số tiền ở cùng chỗ. Sai: bước xác nhận là hộp cỡ khác, nút chính đổi bên.
- Đổi lại: bước ít nội dung có chỗ trống. Kiểm bằng: `hop-dung-yen`, đặt ảnh hai bước cạnh nhau.

**P5. Mỗi màn một thứ nổi nhất, và đó là câu trả lời cho câu hỏi chính của màn.**
- Dùng khi: mọi màn. Nhấn bằng một cách (cỡ, hoặc đậm, hoặc màu), không dồn cả ba. Thứ nổi nhất là chỗ mắt dừng đầu tiên; phần còn lại xếp theo thứ tự làm việc (Sổ khách: khách và nợ, tháng, phiếu thu, rồi chuyến).
- Đừng dùng khi: không có ngoại lệ; chỉ khác nhau ở chỗ thứ nào được nổi.
- Đúng: số nợ hiện tại 24px là chữ to nhất Sổ khách, mỗi hộp một nút chính. Sai: ngày 18/12/2026 có 577 trên 679 khai báo chữ đậm từ 600, nên không còn gì nổi.
- Đổi lại: thứ phụ phải nhạt đi mà vẫn đủ tương phản. Kiểm bằng: `so-no-to`, `tuong-phan`, nhìn ảnh thu nhỏ xem mắt dừng ở đâu trước.

**P6. Việc hằng ngày thì dày và nhanh, việc hiếm mà nặng thì chậm lại có chủ ý.**
- Dùng khi: phân biệt nhập liệu lặp lại với thao tác không lùi được.
- Đừng dùng khi: định thêm bước hỏi cho việc hằng ngày đang đúng, hoặc định rút gọn hộp đụng tiền cho đỡ rườm.
- Đúng: gõ giá tại ô, Enter sang ô thiếu giá kế; hủy phiếu thì hộp giữa màn, bắt buộc lý do, "Thôi" đứng trước. Sai: hủy phiếu một chạm; hỏi lại mọi giá hợp lệ.
- Đổi lại: màn dày khó với người mới, cần nhãn rõ. Kiểm bằng: đếm thao tác của việc hằng ngày trước và sau; `huy-ly-do`, `bao-da-ghi`.

**P7. Hỏi lại đúng lúc số có vẻ sai, và câu hỏi phải đủ để người dùng tự kiểm.**
- Dùng khi: giá lạ, phiếu nghi trùng, số nghi sai đơn vị.
- Đừng dùng khi: số nằm trong khoảng thường gặp, hoặc nghiệp vụ có ngoại lệ thật mà lại chặn cứng.
- Đúng: gõ giá 38.500 thì số đó chờ tại ô, chưa ghi, và người đang nhìn giấy gõ tiếp được mà không vào nhầm chuyến ([GIA-DON-VI-01](decisions/gia-don-vi-01.md), sửa đổi 26/12/2026); câu nghi trùng nêu mã phiếu, ngày, hình thức, tham chiếu. Sai: giá 0 ghi luôn; câu nghi trùng thiếu mã phiếu nên không tìm được phiếu kia.
- Đổi lại: thêm một lần bấm ở ca hiếm. Kiểm bằng: `hoi-gia`, `hoi-trung`, thử dưới ngưỡng một đơn vị, đúng ngưỡng, trên một đơn vị.

**P8. Không đoán số: chuỗi mơ hồ thì từ chối tại ô và nói dạng đúng.**
- Dùng khi: mọi ô tiền, kể cả bản thử. Đọc bằng `CongNoFormat.readVnd`, không viết bộ đọc riêng. [GIA-DON-VI-01](decisions/gia-don-vi-01.md) đã chốt điều này cho Sổ khách, Thu chi và Chat Zalo; ở màn khác là ĐỀ XUẤT.
- Đừng dùng khi: không có ngoại lệ. Muốn nhận thêm cách gõ (gõ tắt, khoảng trắng) thì đó là quyết định nghiệp vụ, khai thành tùy chọn của bộ đọc chung.
- Đúng: "1.234,567" báo lỗi, giữ nguyên chữ đã gõ. Sai: bỏ dấu rồi ghép thành một triệu hai.
- Đổi lại: người quen gõ tắt phải gõ đủ số. Kiểm bằng: `node scripts/o-tien-doi-khang.js`; bản thử thì so từng chuỗi với hàm của web.

**P9. Nhập liệu đi được hết bằng bàn phím, cư xử như Excel.**
- Dùng khi: bảng nhập, hộp nhập.
- Đừng dùng khi: định bắt người dùng học phím tắt riêng, hoặc giữ tiêu điểm lại trong bảng.
- Đúng: Enter, Tab lưu và đi tiếp, Esc trả lại; Tab đi hết bảng rồi ra ngoài; đóng hộp thì tiêu điểm về nút đã mở. Sai: Tab kẹt trong bảng; làm xong một việc thì tiêu điểm rơi về đầu trang.
- Đổi lại: phải thiết kế thứ tự Tab và chỗ trở về cho từng hộp. Kiểm bằng: nhóm Bàn phím của cổng kiểm; đi hết luồng không dùng chuột, cả hai chiều.

**P10. Trạng thái là một bộ, thiết kế cùng một lượt.**
- Dùng khi: khối có dữ liệu thay đổi. Liệt kê trước khi vẽ: trống, một, vài, rất nhiều, chữ dài, thiếu giá, khách dư, đang tải, lưu lỗi, không có quyền; ghi điều phải đứng yên.
- Đừng dùng khi: không có ngoại lệ; sửa nhỏ thì chỉ xét trạng thái bị ảnh hưởng.
- Đúng: 16 loại sổ giả của cổng kiểm chạy trên mọi bản. Sai: chỉ xem sổ 16 chuyến trông đẹp; khoảng cách đổi giữa tháng không phiếu và tháng ba phiếu.
- Đổi lại: chậm hơn lúc đầu. Kiểm bằng: ảnh các trạng thái đặt cạnh nhau, `khong-khac-0`, `tam-tinh`, `khach-du`.

**P11. Thứ phải so với nhau thì cùng hiện; thứ chỉ tra cứu thì một lần bấm.**
- Dùng khi: chi tiết ít người xem (từng phiếu cũ, công thức của ô).
- Đừng dùng khi: giấu thứ phải so mới quyết định được, giấu đúng một mục, hoặc lồng vùng cuộn trong vùng cuộn.
- Đúng: dòng gộp "N phiếu trước, tổng …" mở tại chỗ. Sai: danh sách phiếu có thanh cuộn riêng; "Xem thêm" để giấu một phiếu.
- Đổi lại: người hay xem phải bấm thêm một lần. Kiểm bằng: `cuon-long`; đếm thứ phải so ở mỗi bước và tìm đủ trong một ảnh.

**P12. Nút đặt cạnh dữ liệu nó tác động, ở chỗ mắt và tay đang đứng.**
- Dùng khi: đặt nút của một khối.
- Đừng dùng khi: gom mọi nút về một thanh xa dữ liệu; đặt nút hủy sát nút ghi.
- Đúng: Ghi phiếu thu ngay dưới danh sách phiếu, nút chứng từ cạnh ghi chú. Sai: nội dung phiếu ở trái, nút ở mép phải, mắt phải lia cả chiều ngang màn.
- Đổi lại: nút dời chỗ khi danh sách dài, nên dải ghim cần một bản gọn của nút. Kiểm bằng: `ghi-phieu-gan`, đo quãng từ dữ liệu tới nút.

**P13. Khoảng cách nói lên nhóm: một lưới, một nhịp, khoảng trống nào cũng có lý do.**
- Dùng khi: xếp khối, đặt nhãn với số, kẻ viền. Thứ cùng nhóm đứng gần nhau hơn thứ khác nhóm; khoảng cách lấy từ nhịp 4 · 8 · 12 · 16 · 20; số tiền căn phải để cả cột chung một mép ([ô tiền](../cong-no-web-handoff/preview/mockups/DESIGN.md#ô-tiền)).
- Đừng dùng khi: định chia thêm cột hay bọc thêm thẻ chỉ để màn trông có bố cục; thẻ lồng thẻ luôn sai. Số đo đúng mà mắt vẫn thấy lệch (hình đứng cạnh chữ) thì căn theo mắt rồi ghi lại số.
- Đúng: cột tiền của bảng chuyến và dòng Cộng chung một mép phải. Sai: số nợ chạm viền khung; mỗi trạng thái một khoảng cách; khoảng trống sinh ra vì khối cao cố định, đó là lỗi chứ không phải thoáng.
- Đổi lại: giữ một lưới thì có khối không lấp hết chiều ngang. Kiểm bằng: `lech-mep`, `sat-vien`, `khoang-trong`; đặt ảnh các trạng thái cạnh nhau ở 1265×560.

## 4. Tự phản biện từ sáu góc nhìn

Làm hai lần: trước khi code và trước khi bàn giao. Mỗi góc nhìn một câu trả lời có bằng chứng; không trả lời được là việc còn thiếu, không phải là "đạt".

| Góc nhìn | Câu phải trả lời | Bằng chứng nhận được |
|---|---|---|
| Người nhập liệu | Việc hằng ngày có ít thao tác hơn không, gõ liên tục có bị ngắt không? | Số thao tác trước và sau; đi luồng bằng bàn phím |
| Quản lý đọc nhanh | Năm giây có biết khách nợ bao nhiêu, tháng nào, có gì lạ không? | Ảnh 1265×560, thứ nổi nhất |
| Product designer | Thứ bậc, nhịp, trạng thái đủ bộ, có lệch khối cùng loại ở màn khác không? | Ảnh các trạng thái cạnh nhau |
| Frontend engineer | Dựng bằng thành phần và token có sẵn không, có trùng tên lớp, trạng thái nào CSS chưa lo? | `grep`, cổng kiểm, `lint:tok` |
| Người chịu trách nhiệm đúng tiền | Còn đường nào ghi sai số, ghi trùng, mất thứ đã gõ? Quyết định nào áp dụng, đã thử chưa? | [Bảng tra](ux-tra-cuu.md) + [kiểm thử đối kháng](kiem-thu-doi-khang.md) |
| Người bảo trì sau này | Luật nằm một chỗ hay bị chép lại? Luật đổi thì test nào đỏ? | Con trỏ tới nguồn, tên test |

Có từ hai phương án thì so trên **cùng** tiêu chí, rồi chọn một:

| Tiêu chí | A | B |
|---|---|---|
| Việc chính: số thao tác | | |
| Số dòng thấy ở 1265×560, lúc mở và khi cuộn | | |
| Thông tin chống sai tiền còn đủ | | |
| Ổn định khi đổi trạng thái, đổi tháng | | |
| Lệch với khối cùng loại ở màn khác | | |
| Công dựng và rủi ro còn lại | | |

Kết bằng một câu: "Chọn … vì …; mất …". Với người dùng chỉ đưa kết luận, bằng chứng và đánh đổi; không kể lại quá trình nghĩ.

## 5. Phản biện góp ý của người dùng

Bảng "người dùng nói, đo gì, cách thường tốt hơn" ở [Hướng dẫn UX/UI](ux-guidelines.md#phản-biện-trước-khi-sửa). Thái độ khi phản biện:

- **Không nịnh.** Làm y lời mà mất một thứ đáng kể thì nói trước, bằng một con số, kèm cách tốt hơn.
- **Bị hỏi không phải là bị bác.** "Sao không làm X?" là câu hỏi: trả lời bằng lý do và số. Chỉ đổi phương án khi có thông tin mới, và nói rõ thông tin nào làm đổi.
- **Không cố thủ.** Người dùng đã nghe đánh đổi mà vẫn chọn X thì làm X và ghi lại; không cãi lần hai. Có bằng chứng mới trái ý mình thì đổi ngay.
- **Đề xuất không tự thành luật.** Điều AI đề xuất ghi là ĐỀ XUẤT cho tới khi người dùng chốt; ngưỡng AI tự đặt cũng vậy.

## 6. Khi nào dừng vá

Ngày 22/12/2026 khối phiếu thu của Sổ khách đổi sáu cách trình bày trong một ngày (phương án A, phương án B, hướng 1, cuộn riêng, nút mở, dòng gộp), mỗi cách chữa lời chê vừa nghe, và người dùng vẫn chưa chọn được. Lời chê lặp lại là dấu hiệu sai ở cấu trúc, không phải ở chi tiết.

**Dấu hiệu dừng** (ĐỀ XUẤT): cùng một khối bị chê lần thứ hai sau khi đã sửa, hoặc lần sửa mới làm hỏng thứ lần trước vừa chữa. Khi đó không sửa tiếp, mà:

1. Viết lại một câu: người dùng đang cố làm việc gì ở khối này.
2. Liệt kê các giả định cấu trúc đang giữ (khối nào phải có, thứ gì luôn thấy, thứ tự nào) và đánh dấu giả định chưa có bằng chứng.
3. Dựng hai phương án **khác cấu trúc**, so theo bảng ở mục 4, trên cả bộ trạng thái của P10.
4. Đưa người dùng chọn, kèm thứ mỗi phương án làm mất.
