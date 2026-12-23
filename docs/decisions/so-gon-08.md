# SO-GON-08

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách (bản live) giữ nguyên cách dùng; chỉ sửa chất lượng thị giác và độ rõ, đưa CSS về bộ biến chung.

**Giữ nguyên** (người dùng chốt trước khi giao việc):

1. Bố cục, bộ cột, thứ tự cột, số lần bấm, vị trí khối công nợ và khối phiếu thu.
2. Ba màu nhóm cột: xanh Đơn giá, vàng phụ phí, lục Thành tiền (nay là biến `--col-price*`, `--col-fee*`, `--col-total*`).
3. Cột phí trống không ẩn mặc định ở tháng mở ([SO-GON-07](so-gon-07.md)); nút "Ẩn N cột phí trống" giữ như cũ.
4. Sửa thẳng tại ô: Enter, Tab hay rời ô là lưu, Esc trả lại, không qua nút ⋯.
5. Nút giữ viền và chữ như cũ, không nhạt đi hay nhỏ đi. Phần viền của nút phụ đổi theo mục 21 (10/12/2026); chữ giữ nguyên.
6. Phiếu thu luôn hiện sẵn.
7. Khung chính 1280×560 (1265 khi có thanh cuộn); 1920×911 chỉ để kiểm thêm.

**Chốt thêm** (người dùng trả lời từng câu):

8. Tháng chỉ một chuyến vẫn giữ dòng cộng (nút "+ Điều chỉnh cả tháng" luôn một chỗ).
9. Hỏi đáp giữ cả hai lối vào: mục menu trái và nút nổi góc phải dưới. (Từ 17/12/2026 bỏ nút nổi, chỉ còn mục menu: [`AUDIT-UX-1217`](audit-ux-1217.md) mục 5.)
10. Bỏ chữ "Sổ khách /" trước tên khách ở đầu trang (menu trái đã cho biết đang ở Sổ khách).
11. Tháng không có dữ liệu giữ chỗ mờ trên dải tháng (từ mục 21: chữ mờ, không khung).
12. Dòng cont có phụ phí phát sinh cần xem được gắn dấu ngay trên dòng, ngoài dải báo.
13. Giữ nút ổ khóa tháng như cũ (không tách chữ trạng thái khỏi nút).
14. Giữ chỗ các nút "+ Điều chỉnh cả tháng", "Ẩn cột trống", "+ Cột phí".
15. Cột STT dùng khi trao đổi với khách: giữ.
16. Bỏ nút ☰ bung menu rộng.
17. Màu tông xanh-xám riêng của Sổ khách gộp về biến chung của `cong-no-theme.css`; gói đổi hình phải gửi ảnh Trước/Sau chờ duyệt rồi mới merge.

**Chốt thêm 10/12/2026** (người dùng trả lời câu hỏi khi soát bảng vẽ canvas 9/12 với mã thật):

18. Giữ tông màu chung của `cong-no-theme.css`: không đổi xám sang tông lạnh, không làm nền trang sáng hơn.
19. Dòng chuyến giữ cao 35px (38px làm khung 1280×560 thấy 4 chuyến thay vì 5 trước khi cuộn).
20. Khung 1280: cột chữ (Hãng tàu, Shipper, Ngày chuyến, Tuyến) có lề 8px; Đơn giá hẹp lại nhường chỗ cho Shipper, tổng bề ngang bảng không đổi (gói 8).

**Chốt thêm 10/12/2026, chiều** (người dùng chọn một trong hai phương án dọn bố cục trên canvas thiết kế, dữ liệu giả):

21. Hướng "PA1 giữ bố cục": vị trí các khối như cũ, chỉ dọn cho gọn. Nút phụ (biểu tượng trên thanh chuyến, ⋯ của trang, dòng và phiếu, "Ẩn N cột phí trống", "+ Cột phí", "+ Điều chỉnh cả tháng") không khung khi đứng yên, rê chuột hoặc Tab tới mới hiện khung; nút đặc "+ Ghi phiếu thu", ổ khóa tháng và nút đang bật giữ khung. Mép trái chữ và mép phải nút của các khối thẳng một đường. Dấu + và − đứng sát số thay cho cột dấu riêng bên trái. Tháng chưa chọn trên dải tháng chỉ là chữ.

**Chốt thêm 10/12/2026, tối** (Claude chốt thay người dùng, theo lời giao bên dưới):

22. Bo góc theo vai trò, một vai một hình (bảng ở `cong-no-web-handoff/preview/mockups/DESIGN.md`): mọi nút, và ô chọn hay ô nhập đứng cạnh nút, bo 8px qua token `--radius-control`; tab tháng bo hai góc trên 8px; chip lọc và nhãn trạng thái viên thuốc; tab gạch dưới và ô sửa trong ô bảng vuông; thẻ và khung lớn 10px (`--radius`). Theo dõi việc và Nhật ký công việc giữ 6px kiểu GitHub. Không đổi chiều cao, cỡ chữ, màu hay viền nút.

**Chốt thêm 15/12/2026** (người dùng chọn phương án A trong ba phương án trên canvas thiết kế, dữ liệu giả):

23. Đầu trang khách ghi mặt hàng của sổ ở dòng nhỏ ngay dưới tên, cùng chữ với khung Ghi phiếu thu ("Sầu riêng · bộ"), ở cả bốn thẻ. Lý do: một sổ một mặt hàng ([`V7-MH`](v7-mh.md)), nên mặt hàng là một phần của tên sổ; một khách có thể có nhiều sổ cùng tên. Sổ chưa gán ghi "Chưa phân loại", sầu riêng thiếu phương thức ghi "Sầu riêng · chưa ghi cảng/bộ", đều chữ nâu. Đầu trang vẫn cao 52px trên máy tính. Thay câu "không còn dòng mặt hàng dưới tên" của chuẩn đầu trang 3/11/2026 trong [spec trang khách](../../specs/v7-trang-khach.md). Không chọn: mặt hàng cùng dòng với tên (B), mặt hàng cạnh "Chuyến trong tháng" (C).

**Chốt thêm 16/12/2026** (người dùng loại ba phương án vẽ lại và dải số nằm ngang: "vẫn thích cái này, nhưng mà nó chưa đủ tốt"; yêu cầu cả trang "không bị trống như cũ"):

24. Khối "Khách trả trong tháng" giữ bố cục mục 1 (bốn số nợ xếp dọc bên trái, mỗi phiếu một dòng bên phải), chỉ gọt lại:
    - Khối rộng hết ô ở mọi khổ: nút "+ Ghi phiếu thu", nút ⋯ của phiếu và mép phải bảng chuyến chung một đường, số tiền phiếu thẳng cột Thành tiền. Thay mức trần 800px của gói 3. Chỗ dư chia đều cho các khe, không dồn vào một cột, để không lặp lại góp ý 6/11/2026 (giữa dòng phiếu trống lớn).
    - Có hàng tiêu đề cột: Ngày trả, Hình thức, Tham chiếu, Trừ nợ tháng, Số tiền. Dòng phiếu thôi lặp chữ "Trừ nợ"; điện thoại không có tiêu đề nên vẫn ghi chữ đó.
    - Tháng trừ nợ cùng năm với tháng đang xem ghi gọn "T8", khác năm ghi "T12/2025"; các tháng nằm ngang, hết chỗ mới xuống dòng. Phiếu trừ đúng nợ tháng của mình cũng ghi tháng đó (trước để trống), số tiền từng phần vẫn chỉ ghi khi chia nhiều phần ([`DA-THU-01`](da-thu-01.md)).
    - Kẹp giấy là biểu tượng nét cùng bộ với các nút khác, đứng trước số tiền. Mở ô sửa không làm dòng cao lên.
    - Tháng chưa có phiếu: câu "Chưa có phiếu thu trong tháng này" nói một lần ở giữa khối, nút vẫn đúng chỗ.
    - Thẻ Tình hình, Trao đổi, Hồ sơ dùng hết bề ngang, chung mép trái phải với thẻ Sổ; trước dừng ở 1240–1260px nên màn rộng trống gần một phần ba. Dòng chữ ở Trao đổi không dài quá 1000px.
25. Khối "Khách trả trong tháng" theo phương án C (người dùng duyệt 16/12/2026). Thay các chi tiết của khối này ở mục 24, gồm cả luật "tham chiếu dài xuống dòng, không cắt":
    - Khối chiếm hết phần còn lại của thẻ. Nút "+ Ghi phiếu thu" đứng ngay sau tiêu đề, cách 20px, cùng hàng, như "+ Cột phí" ở thẻ chuyến; không còn ở mép phải. Nút cùng độ cao ở mọi tháng, còn vị trí ngang theo chữ "· N phiếu".
    - Cột theo thứ tự Ngày, Hình thức, Số tiền, Ghi chú, Trừ nợ vào tháng, Thao tác, rộng 8, 7, 11, 26, 42, 6 phần trăm khi khối từ 1000px. Khối hẹp hơn (màn 1280) thì ngày, hình thức, số tiền, thao tác vừa đủ chữ, phần còn lại chia cho ghi chú và tháng trừ nợ.
    - Hình thức là nhãn nhỏ nền xám. Ghi chú (giá trị vẫn là tham chiếu của phiếu) luôn một dòng, dài quá thì "…", rê chuột thấy đủ; điện thoại không rê chuột được nên xuống dòng, hiện đủ.
    - Trừ nợ ghi "T9/2025 số tiền" đủ năm và số cho mọi phiếu, kể cả phiếu chỉ trừ một tháng.
    - Kẹp giấy rời số tiền sang cột thao tác, đứng trước ⋯. Phiếu cấn trừ: đường sang sổ bên kia ("từ", "sang" kèm tên sổ) ở cột Ghi chú.
    - Chữ tiêu đề cột và nhãn hình thức 13px, không phải 12px như bản thiết kế, vì mức tối thiểu của web là 13px (`lint:css`). Dòng phiếu ở màn 1280 giữ 32px để khung 1280×560 còn thấy đủ chuyến; khối rộng thì 39px.

### Nói đúng phạm vi và ảnh hưởng tiền (17/12/2026)

Theo bản soát UX người dùng gửi. Không đổi phép tính, số dư hay dữ liệu.

26. Câu báo và nhãn phải nói đúng phạm vi và ảnh hưởng tiền:
    - Câu báo thiếu đơn giá nói cho tháng đang xem. Tháng đó hết mà tháng khác còn thì nêu tháng gần nhất còn, có nút "Xem T…" mở đúng tháng, đúng dòng; chỉ nói "không còn ở tháng nào" khi cả sổ hết. Đếm cả dòng sổ gốc, khớp nhãn "n chưa giá" cạnh Phát sinh, và nói số đó đã nằm trong Phát sinh chưa (dòng sổ gốc không có đơn giá nhưng có Thành tiền thì đã tính theo Thành tiền).
    - Phụ phí phát sinh đang chờ trả lời: nhãn ghi "chưa tính" và số không có dấu cộng. Dấu cộng, trừ chỉ dùng cho khoản chênh, có chữ "lệch" đứng trước. Chuyến đã trả lời "Không tính khách" ghi "không tính" ở ô Khác đang trống. Bấm "Đến cont" thì bảng tự cuộn ngang để nhãn không nằm dưới cột Thành tiền ghim.
    - Phiếu sổ gốc có ngày thu khác tháng đang xem ghi thêm "kỳ ghi sổ T…". Ngày dạng số của Sheet mà đảo ngày với tháng thì hợp lý hơn: web hỏi "ngày có thể là …?", không tự đổi ngày, tháng hay kỳ. Tiêu đề cột là "Ngày thu".
    - "Còn nợ hiện tại" của cả sổ đứng cạnh tên khách, không còn trong menu ⋯. Số cuối khối tháng ghi rõ tháng ("Còn nợ cuối T8/2026"). Menu ⋯ đóng khi bấm Esc (tiêu điểm về nút ⋯), bấm ra ngoài, đổi tháng hoặc chọn Lịch sử.
    - Tháng có STT sổ gốc không tăng dần thì cạnh số chuyến có câu "STT nhảy số theo sổ gốc, không thiếu dòng", không đánh số lại, không xếp lại dòng. **Thay ngày 23/12/2026** bằng [XEP-NGAY-01](xep-ngay-01.md): xếp theo ngày, STT đếm lại từ 1, bỏ câu này.
    - Nút VAT ghi trạng thái của tháng đang xem ("VAT 8% · Tắt", "Đơn giá", "Cả chuyến"). Nút ẩn, hiện cột phí trống giữ lựa chọn qua các tháng ([SO-GON-07](so-gon-07.md), sửa đổi 17/12/2026).
    - Sheet chỉ đổi thông tin không đụng tiền (booking, nơi đi, nơi đến, hãng tàu, shipper): nhãn "Booking đổi · Tiền không đổi", nền xanh nhạt. Khác cần người chọn: "KHÁC: …", nền vàng nâu. Màu đỏ để dành cho sai lệch tiền và lỗi. Chi tiết đưa ô khác nhau lên trước, Web và Sheet cạnh nhau, rồi mới tới các ô giống nhau.

### Ô Khác dùng dấu góc, khối phiếu trống gọn một câu (17/12/2026)

27. Phụ phí phát sinh cần xem không còn là nhãn trong ô Khác (nhãn chen với số, làm cột phình và bị cắt chữ). Ô mang dấu tam giác cam ở góc, rê chuột hiện câu ngắn, bấm ô mở hộp trả lời; thanh việc có "Xem danh sách" để trả lời nhiều cont trong một bảng. Chi tiết ở [PS-O-KHAC-01](ps-o-khac-01.md), sửa đổi 17/12/2026. Thay phần nhãn "chưa tính", "lệch" trong ô ở mục 26; chữ "không tính" của chuyến đã trả lời giữ nguyên. Dấu trên dòng ở mục 12 nay là dấu góc này; dòng không còn tô nền vàng.
28. Tháng chưa có phiếu thu: tiêu đề khối ghi "Khách trả trong tháng · chưa có phiếu", bỏ câu riêng bên dưới; dòng "n phiếu đã hủy, không tính tiền" thẳng mép trái với tiêu đề. Bốn dòng số nợ của tháng: chữ và số đứng chung một chân chữ; ô tick của bảng chuyến đứng giữa dòng.

29. Từ 19/12/2026 số nổi nhất màn là "Còn nợ hiện tại" ở đầu sổ (22px); "Còn nợ cuối T…" 18px thay 22px ([SO-DOI-SOAT-01](so-doi-soat-01.md) mục 2).

### Khối phiếu thu đọc một kiểu (19/12/2026)

30. Theo bản kiểm giao diện người dùng gửi 19/12/2026 (điểm V01, V02, V03, V04, V09, V12). Thay mấy chi tiết của mục 25:
    - Hình thức thu hiện viết thường ("Thu tiền", "Cấn trừ", "Ứng trước", "Khác") ở nhãn, ô chọn, câu xem lại, Lịch sử và Bảng thu. Giá trị lưu và gửi đi vẫn viết hoa. Ô sửa hình thức chọn sẵn theo giá trị của phiếu, không theo chữ trên nhãn.
    - Số tiền của khoản thu sổ gốc và phiếu web cùng cỡ, cùng độ đậm 600. Số đếm "n phiếu", "n chuyến" cùng cỡ 14px, cùng màu.
    - Trường tham chiếu của phiếu gọi một tên là "Ghi chú" ở mọi màn: khung Ghi phiếu thu, chia nhiều sổ, menu ⋯, khung xem ảnh, Lịch sử, phiếu nháp của Hỏi đáp. Ảnh chứng từ chỉ gọi "Thêm ảnh chứng từ", "Xem ảnh chứng từ", "Gỡ ảnh chứng từ". File Excel xuất sổ giữ tên cột "Tham chiếu, ghi chú".
    - Điện thoại: kẹp giấy và ⋯ của phiếu mỗi nút một vùng chạm 40px, nét vẽ giữ cỡ, dòng không cao thêm.
    - Khối từ 1000px: cột Ghi chú 44%, Trừ nợ vào tháng 24% (trước 26 và 42). Tháng có phiếu chia nhiều tháng thì cột trừ nợ tự rộng theo phiếu dài nhất, tới 42% khối.

### Bảng chuyến cuộn ngang không hiện nửa con số (19/12/2026)

31. Theo lượt nghiệm thu trên web thật người dùng gửi 19/12/2026 (điểm SK-D01, HD01, HD02):
    - Bảng rộng hơn khung: khi chưa cuộn, mép cột Thành tiền ghim trùng mép một cột, chỗ hở cho Tuyến. Cột sau khuất hẳn cho tới khi cuộn.
    - Cuộn dở giữa một cột: số bị cột ghim hay mép khung che một phần thì ô ghi "…", cuộn tới đủ ô thì số hiện lại. Trước đó số có bảy, tám chữ số bị che đuôi đọc thành một số khác. Bấm "hỏi phí" thì cuộn tới đúng mép ô phí.
    - Tiêu đề VAT thẳng cột với số và cuộn cùng bảng; chỉ Thành tiền ghim và chừa chỗ cho nút ⋯.
    - Màn rộng: tháng có tuyến dài thì cột Tuyến rộng tới khi hiện đủ nơi đi và nơi đến, trần 420px. Tháng toàn tuyến ngắn vẫn theo trần 300px.

### Thanh bảng chuyến chỉ dùng hình (19/12/2026)

32. Nút trên thanh "Chuyến trong tháng" không còn chữ, tên và trạng thái ở chú thích; công thức nằm giữa thanh; Tuyến và Shipper được chia chỗ dư trước tên cột phí ([THANH-CHUYEN-01](thanh-chuyen-01.md)). Thay phần chữ trên nút ở mục 3, 14, 21, 26 và thứ tự chia chỗ của gói 3.

## Ngày / nguồn

9/12/2026, chat. Cùng ngày người dùng thử vẽ lại màn trên canvas thiết kế (ba hướng) và loại cả ba vì kém tiện hơn bản đang chạy. Mục 1–7 có trong lời giao việc; mục 8–17 trả lời câu hỏi Claude đưa ra cùng ngày. Mục 18–20: 10/12/2026, chat. Mục 21: 10/12/2026, chat ("chọn hướng PA1, tiếp tục nâng cấp từ hướng này"), sau khi xem bảng so sánh Hiện tại, PA1, PA2 trên canvas. Mục 23: 15/12/2026, chat ("Chọn A"), sau khi người dùng thấy thẻ Sổ không có chỗ nào ghi mặt hàng. Mục 24: 16/12/2026, chat, kèm ảnh chụp khối phiếu ở màn rộng; hướng giữ bố cục do người dùng chọn, các chi tiết gọt do Claude chốt theo quyền tự làm giao diện (11/12/2026). Mục 25: 16/12/2026, chat, người dùng gửi bản thiết kế phương án C đã duyệt kèm mô tả từng cột; phần 13px, dòng 32px ở màn 1280 và chỗ đặt đường sang sổ bên kia do Claude chốt khi làm. Mục 22: 10/12/2026, người dùng giao audit hệ thống nút theo chuẩn ngành và dặn "audit và đề xuất rồi chốt giúp mình", Claude chốt thay. Căn cứ: hai báo cáo audit cùng ngày (kiểm kê mã và đo từng nút trên màn, ngoài repo): cùng một vai nút đang có 4, 6, 8, 10px đứng cạnh nhau; với nút cao 36–40px thì Shopify Polaris (8px mọi cỡ) và Ant Design (nút lớn 40px) đều dùng 8px, và 8px đã là bo của phần lớn nút trên web. Gói đổi hình nên vẫn qua ảnh Trước/Sau chờ duyệt (mục 17). Mục 26: 17/12/2026, người dùng gửi bản soát UX bảy mục của màn Sổ khách; Claude đối chiếu từng mục với code và chốt chi tiết theo quyền tự làm giao diện (11/12/2026). Mục 27, 28: 17/12/2026, chat, người dùng gửi ảnh chụp ô Khác và khối phiếu thu, dặn vẽ lên canvas trước; chê hai bản vẽ đầu (xấu, cột phình), Claude tra cách làm của ngành rồi vẽ lại, người dùng chọn "Dùng dấu góc". Mục 30: 19/12/2026, chat, người dùng gửi bản kiểm giao diện 12 điểm của màn Sổ khách; Claude đối chiếu với code, đề xuất sửa năm điểm và chia lại cột, người dùng trả lời "ok". Mục 31: 19/12/2026, chat, người dùng gửi kết quả nghiệm thu trên web thật kèm ba lỗi còn lại của bảng chuyến; cách sửa là của Claude.

## Hiệu lực và giới hạn

**Cập nhật 23/12/2026:** mục 2, 8, 24, 25, 28, 29, nút phụ không khung và cột dấu của mục 21, cách xếp khối phiếu thu của mục 30, bề rộng cột của gói 3 và gói 8 thay bởi [`SO-KHACH-MOT-TO-01`](so-khach-mot-to-01.md).

ĐÃ CHỐT. Chỉ đổi cách hiện: không đổi luồng, dòng tiền, số dư, phân bổ, phím tắt hay quyền ghi. Nguồn đúng của biến là `cong-no-web-handoff/preview/cong-no-theme.css`; Sổ khách chưa nạp file đó nên chép các biến cùng tên, cùng giá trị vào khối `:root` của `so-khach-v7-priority.css`.

Triển khai theo gói: gói 1 (#948, biến cho màu lệch không đáng kể, bo góc, cỡ chữ; không đổi hình), gói 1b (#949, gộp các họ màu còn lại, mục 17), gói 2 (#950, ô gõ được: rê chuột hiện viền mảnh và con trỏ chữ, đang sửa có viền đậm; Thành tiền và dòng cộng không đổi khi rê; gạch ô phí trống nhạt hơn số thật nhưng vẫn đạt tương phản; dòng cộng của cột không có số để trống), gói 4 (#952, `mockups/DESIGN.md` cùng tên và giá trị token với `cong-no-theme.css`, có test giữ khớp) và gói 3 (#951, chia bề ngang: chỗ dư ở màn rộng cho cột phí riêng trước tới khi tên loại phí nằm một dòng, Tuyến và Shipper có trần 300/240px, phần còn lại chia đều; khối phiếu thu rộng tối đa 800px nên nút "+ Ghi phiếu thu" đứng gần bảng phiếu; màn 1280 và 1265 không đổi điểm ảnh nào). Mục 12 có sẵn từ trước gói 1: dòng có phụ phí phát sinh cần xem được tô nền vàng nhạt và có nhãn cam trong ô Khác ([PS-O-KHAC-01](ps-o-khac-01.md)). Gói 5 (#953): mục 10 (đầu trang chỉ còn "Tên khách ▾") và mục 16 (màn máy tính không còn nút ☰; điện thoại giữ ☰ vì đó là chỗ mở menu duy nhất). Mục 16 áp thêm cho menu chung của các trang khác (`app-nav.css`: Tổng quan, Công nợ theo tháng, Hỏi đáp…) cho menu giữa các trang khớp nhau (người dùng giao 10/12/2026): màn máy tính không còn ☰, menu bung rộng chỉ còn ở điện thoại. Gói 6 (10/12/2026): hai thẻ (công nợ tháng, chuyến) bo `--radius` và đổ bóng `--shadow` như `.card` của các trang khác; số "Còn nợ cuối tháng" 22px (bỏ dòng đè 20px nằm ngoài thang chữ); vị trí khối và bề ngang cột không đổi. Gói 7 (10/12/2026), dòng cộng cuối bảng chuyến ở màn máy tính: chữ "Cộng" ở cuối ô đầu, sát số tổng (điện thoại giữ "Cộng tháng, bằng Phát sinh"); trả lại nét trên 2px màu `--line`; nút "+ Điều chỉnh cả tháng" cùng kiểu nút "+ Cột phí" (chữ 14px, cao 36px, viền `--control-line`, bo `--radius-md`), vẫn ở chỗ cũ; dòng cộng vẫn cao 40px, bề ngang cột và màn điện thoại không đổi. Gói 8 (10/12/2026, mục 20 và 21): nút phụ không khung, bo góc nút 8px qua `--radius-control`, rê chuột hiện khung và nền `--col-head`, Tab tới có viền focus 3px; mép trái thẳng 107px, mép phải thẳng 1249px (1234px khi có thanh cuộn) ở khung 1280×560: lề phải bảng chuyến nằm ở khung cuộn nên Thành tiền ghim dừng đúng mép chung, chỗ cho cột trừ thêm viền thẻ chuyến 2px (trước bảng phình 2px), khối phiếu bị ô giới hạn (dưới 800px) thì bảng phiếu kéo đủ khối, màn rộng vẫn ôm nội dung; dấu + − vẽ bằng CSS sát số với chữ thay thế rỗng (trình đọc màn hình đọc như cũ), bỏ dấu "="; cột chữ có lề phải 8px, Đơn giá 116px (sổ có bảng giá giữ ít nhất 136px vì nhãn "≠ bảng" và lý do thiếu giá cùng dòng với số (đo chữ theo phông thật: Segoe UI vừa 136px, DejaVu trên CI cần rộng hơn)), Shipper tối thiểu 90px (trước bị ép tới 70px); tên cột phí và dấu ▾ gọn trong ô, tiêu đề cột một dòng 35px; ô "chưa có giá" kèm giá booking một dòng; khối tháng gọn lại (dòng số 32px, đệm 6px), dòng phiếu 32px, khe giữa hai thẻ 8px. Khung 1280×560 thấy trọn 6 chuyến (trước 4). Phông rộng (DejaVu Sans của CI) đã đo: tiêu đề cột cao 40px, dòng "chưa có giá" 41px, đều thấp hơn bản trước (42 và 48px). Gói 9 (10/12/2026, mục 22): `--radius-control` khai ở `cong-no-theme.css`; nút và ô nhập còn lệch của Sổ khách (ghi phiếu thu, hỏi khóa tháng, debit note, phụ phí, bảng giá, menu ⋯ của trang, Tình hình, chờ kiểm, hộp xóa/hủy dòng, thanh chọn dòng, khung ảnh chứng từ, bảng chi tiết) về 8px; nút "Lưu" và ô chọn tháng của khung VAT trước mang kiểu mặc định của trình duyệt, nay là nút chính và ô chọn như các khung khác. Giữ nguyên thứ không phải nút: ô nhập trong ô bảng, dải báo, nhãn trong ô, ảnh thu nhỏ, và menu điều hướng bên trái (10px, chung với các trang khác). Trang ngoài Sổ khách (cùng mục 22, PR riêng sau gói 9): bộ chọn tháng của Tổng quan, nút và ô nhập của Hỏi đáp kể cả ô hỏi đáp nổi (từ 10px), nút "Chép" ở Thông tin cty và ô chọn sổ ở Máy chạy (từ 6px) về 8px; chỗ đang viết số `8px` cho nút và ô nhập đổi sang `--radius-control`, không đổi hình. Phần còn sót (cùng mục 22, PR sau đó): nút và ô nhập của Đội xe và Bảng giá, nút trên thông báo nổi và nút "Thử lại" của Sổ khách (từ 6px), hai nút của băng "Web vừa có bản mới" (từ 10px) về 8px, riêng băng này trên Theo dõi việc giữ 6px; hộp kết luận chờ kiểm và hộp xóa chuyến tháng khóa trước mang nút mặc định của trình duyệt, nay có nút chính tô đặc và nút phụ viền như khung hủy cấn trừ; ô lý do của khung đó cũng bo 8px.
