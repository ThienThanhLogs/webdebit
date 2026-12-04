# Khi web dừng: ghi tạm rồi nhập lại

Lập 4/12/2026 (Claude) cho mục E2 của [checklist chuyển hẳn](chuyen-han-checklist.md) và việc P6 của [PLAN](../PLAN.md).
**ĐÃ CHỐT** bốn điểm ở cuối trang ([`GHI-TAM-01`](decisions/ghi-tam-01.md), người dùng chốt 4/12/2026); các bước chi tiết là
cách Claude đặt, chưa chạy thật lần nào (không diễn tập, người dùng bỏ cùng ngày), sửa sau lần web dừng thật đầu tiên. Từ
1/12/2026 web là nơi nhập duy nhất ([`WEB-CHINH-01`](decisions/web-chinh-01.md)), nên khi `hao` dừng thì việc phải nhập không
còn chỗ nào giữ.

**Web dừng** là khi web không mở được, hoặc bấm Thử lại vẫn lỗi, kéo dài quá 5 phút. Lỗi một lần rồi Thử lại được là chuyện
thường, không cần trang này.

## 1. Người nhập: khi web không vào được

1. **Báo chủ sổ ngay**, kèm giờ bắt đầu lỗi. Đừng bấm Ghi đi bấm lại.
2. **Trang web còn mở thì chụp màn hình** sổ đang làm trước khi tải lại hay đóng: nếu phải dựng lại máy, ảnh giúp biết việc
   nào đã vào sổ (mục 5).
3. **Mỗi việc chưa nhập được ghi thành một dòng ở sổ tạm** (mục 2): phiếu thu, giá, phụ phí, sửa chuyến, ảnh phiếu. Việc đang
   ghi dở lúc web lỗi (khung báo "Chưa rõ…") cũng ghi, cột Ghi chú để "chưa rõ đã vào sổ chưa".
4. **Không ghi vào Sheet sổ nợ cũ.** Từ 1/12/2026 không máy nào chép từ đó vào web nữa
   ([nhật ký](deploys/2026-12-01-tat-may-theo-sheet.md)): ghi ở đó là mất.
5. **Không cần ghi chuyến mới từ booking.** Web chạy lại thì máy tự dán các chuyến booking còn thiếu; phép kiểm "sổ đủ chuyến
   theo booking" mỗi giờ báo nếu sót ([`DU-CHUYEN-01`](decisions/du-chuyen-01.md)).
6. **Khách hỏi còn nợ bao nhiêu:** không đọc số ở Sheet sổ nợ (từ 1/12 không còn khớp web). Hẹn gửi khi web chạy lại; gấp
   thì hỏi chủ sổ.

## 2. Sổ tạm

**Ở đâu:** một file Google Sheet riêng tên "SỔ TẠM – chỉ dùng khi web dừng", lập sẵn từ trước, người nhập và chủ
sổ có quyền sửa; link ghim ở kênh báo của mục 3, không ghi vào repo. Mất cả mạng thì ghi giấy theo cùng các cột, có mạng lại
chép vào file. File này không phải sổ: không ai đọc số nợ từ đó, không máy nào chép từ đó.

| Cột | Ghi gì |
| --- | --- |
| Giờ ghi, Người ghi | giờ:phút lúc ghi dòng; login của mình |
| Sổ | tên sổ như trên web |
| Việc | Phiếu thu, Giá, Phụ phí, Sửa chuyến, Ảnh phiếu, Khác (ghi rõ) |
| Ngày | ngày nghiệp vụ: ngày khách trả với phiếu thu, ngày chuyến với giá và phụ phí; không phải ngày ghi |
| Container | với giá, phụ phí, sửa chuyến |
| Số tiền | đủ số đồng, không viết tắt "tr"; giảm trừ ghi dấu trừ |
| Hình thức, tham chiếu | như khung Ghi phiếu thu: THU TIỀN, CẤN TRỪ, ỨNG TRƯỚC hoặc KHÁC; mã giao dịch ngân hàng |
| Nguồn | chỗ tìm lại được: ảnh chuyển khoản trong Zalo, sao kê, booking, lời khách |
| Ghi chú | ví dụ "chưa rõ đã vào sổ chưa", "khoảng mất" (mục 5) |
| Đã nhập web | điền khi nhập xong: giờ, người nhập; hoặc "đã có sẵn" |

**File đã lập 4/12/2026** (Claude, trong Drive của chủ dự án; link ngoài repo), cùng ngày chia sẻ quyền sửa cho người nhập,
không mở cho người có link. File cài vùng Việt Nam và giờ VN nên ngày gõ dạng ngày/tháng/năm. Tab SỔ TẠM có các cột trên, Giờ ghi/Người ghi và Hình thức/Tham chiếu tách thành cột
riêng; Việc và Hình thức có ô chọn; gõ sai kiểu ở Ngày, Số tiền thì cảnh báo, không chặn; dòng đã điền Đã nhập web tự mờ đi.
Tab CÁCH GHI chép mục 1, bảng cột và phần người nhập của mục 4 để người nhập đọc ngay trong file: sửa các phần đó ở trang
này thì sửa cả tab CÁCH GHI.

## 3. Chủ sổ và người trông máy: trong lúc dừng

1. Biết tin từ người nhập, hoặc từ email DOWN của check **nhịp sống** (tới khoảng một giờ sau khi `hao` tắt,
   [`CANH-BAO-01`](decisions/canh-bao-01.md)). Báo người nhập "web dừng từ <giờ>, ghi vào sổ tạm"; giờ này là mốc của cả việc.
2. Tìm nguyên nhân theo [vận hành](van-hanh.md#khi-hao-chết): điện (laptop không pin), mạng, Tailscale.
3. **Ổ còn tốt thì cho chính ổ đó chạy lại, không dựng từ bản sao.** Ổ của `hao` luôn mới hơn mọi bản sao lưu: dựng từ bản
   sao là tự bỏ phần mới nhất, và thành hai sổ khác nhau. Mất điện hay mạng lâu ở chỗ đặt máy thì mang laptop sang chỗ có điện
   và mạng (tên và IP tailnet đi theo máy); laptop hỏng mà ổ còn thì thử gắn ổ sang máy khác. Chỉ
   [dựng lại `hao`](rebuild-hao.md) từ bản sao khi ổ hỏng (máy canh báo SMART) hoặc các cách trên không được.
4. **Không mở sổ thứ hai.** Bản dựng thử từ bản sao trên PC (nếu có) chỉ để xem, không ai nhập vào đó. Cần tra số gấp thì mở
   file "Tải cả sổ" mới nhất nếu có (nút ở Tổng quan, [`XUAT-SO-01`](decisions/xuat-so-01.md)) và nói rõ số tính tới giờ tải.

## 4. Web chạy lại: nhập từ sổ tạm

Người trông máy, trước khi báo "web chạy lại từ <giờ>":

- `hao` lên lại, ổ còn: `/healthz` trả 200 và web mở được; các check healthchecks.io xanh lại sau một hai lượt máy canh.
  PostgreSQL tự phục hồi; lệnh web đã báo lưu xong thì còn trong sổ.
- Dựng lại từ bản sao: làm [dựng lại `hao`](rebuild-hao.md) tới hết mục F, rồi mục 5 dưới đây, xong mới cho nhập.

Người nhập: mỗi người nhập các dòng mình ghi (vắng thì chủ sổ nhập), bằng login của mình, theo đường thường
([bài làm thử](bai-thu-nhap-web.md)).

1. Dòng "chưa rõ": mở sổ, xem Bảng thu và Lịch sử trước. Có rồi thì cột Đã nhập web ghi "đã có sẵn", không nhập lại.
2. Ngày trên phiếu là ngày ở cột Ngày, không phải hôm nay. Nhập theo thứ tự nào cũng được: mỗi lần ghi phiếu, sổ chia lại mọi
   phiếu chưa hủy theo ngày phiếu ([`V7-SO`](decisions/v7-so.md), sửa 29/10/2026), kết quả như nhập đúng giờ.
3. Phiếu thu ghi được cả ở tháng đã khóa. Giá, phụ phí, sửa chuyến của tháng đã khóa (web dừng qua cuối tháng thì tháng cũ
   khóa theo mặc định) phải mở khóa tháng, sửa, rồi khóa lại (bài 7 của [bài làm thử](bai-thu-nhap-web.md)).
4. Nhập xong dòng nào điền ngay cột Đã nhập web của dòng đó, để không ai nhập lần hai. Web báo "Tham chiếu trùng với phiếu
   khác trong sổ" thì dừng xem có ghi hai lần không; trùng thật thì Hủy phiếu, lý do "nhập trùng từ sổ tạm".

## 5. Khoảng mất khi dựng lại từ bản sao

Sổ dựng lại chỉ có tới giờ của bản sao lưu mà PC đã kéo gần nhất: trong 6–22 giờ mất tối đa khoảng 1 giờ 45 phút, ngoài giờ
về bản 02:40 ([dựng lại `hao`](rebuild-hao.md)). Việc đã ghi trên web từ giờ đó tới lúc web dừng không có trong sổ mới, cũng
không có trong sổ tạm.

1. Người trông máy lấy giờ của bản (`created_at_vn`, bước 3 của trang dựng lại). Khoảng mất là từ giờ đó tới mốc web dừng;
   báo người nhập khoảng giờ này.
2. Ổ cũ còn đọc được: chép ổ, dựng tạm DB cũ trên máy khác không mạng, đọc Lịch sử (`sokhach.event`) có giờ sau giờ của bản,
   đưa người nhập danh sách theo từng sổ. Không chép DB cũ đè sổ mới, không cho máy cũ chạy lại làm sổ.
3. Ổ cũ không đọc được: mỗi người rà việc mình làm trong khoảng mất từ nguồn (ảnh chuyển khoản trong Zalo, sao kê, booking,
   ảnh chụp ở mục 1), ghi thành dòng sổ tạm với Ghi chú "khoảng mất". Chủ sổ so sao kê ngân hàng trong khoảng mất với Bảng
   thu để bắt phiếu sót.
4. Nhập như mục 4. Chuyến booking máy tự dán lại, không cần dòng sổ tạm.

## 6. Đóng sổ tạm

Người trông máy, khi mọi dòng đã có cột Đã nhập web:

- Lưới an toàn xanh ([`LUOI-AN-TOAN-01`](decisions/luoi-an-toan-01.md)). Sau dựng lại, mốc của lưới không lùi theo DB nên
  kiểm 3, 4 sẽ báo: chạy `v7_safety_net.py --dry-run` xem đúng là phần của bản sao rồi `--accept`; đối soát tổng khách đã đạt
  ở bước 25 của trang dựng lại.
- Số dòng sổ tạm bằng số dòng có Đã nhập web; Lịch sử từ giờ web chạy lại có lệnh tương ứng của từng login.
- Đổi tên tab sổ tạm theo ngày sự cố, mở tab trống cho lần sau; không xóa, đó là chứng từ của các lần nhập.
- Ghi nhật ký `docs/deploys/<ngày>-web-dung.md`: giờ dừng, giờ chạy lại, nguyên nhân, cùng máy hay dựng lại, khoảng mất, số
  dòng sổ tạm và số đã nhập. Không tên khách, không số tiền.

## Đã chốt, còn mở

Người dùng chốt 4/12/2026 ([`GHI-TAM-01`](decisions/ghi-tam-01.md)):

1. **Sổ tạm** là file Google Sheet riêng như mục 2; mất mạng thì ghi giấy.
2. **Chủ sổ báo** "web dừng" và "web chạy lại" trong nhóm chat văn phòng đang dùng; link sổ tạm ghim ở đó.
3. **Chỉ dựng lại từ bản sao khi ổ hỏng** như mục 3, không dựng chỉ vì chờ lâu.
4. **Không diễn tập** (người dùng bỏ cùng ngày, khi được hỏi giờ). Lần web dừng thật đầu tiên là lần đầu trang này chạy: ghi
   nhật ký như mục 6, rồi sửa trang và tab CÁCH GHI theo chỗ vướng.

File sổ tạm đã lập và đã chia sẻ quyền sửa cho người nhập 4/12/2026 (mục 2). Còn mở: chọn nhóm chat và ghim link (tab CÁCH
GHI thay cho bản in mục 1–2: lúc web dừng người nhập không mở trang này). E2 của checklist đạt theo tiêu chí của nó.
