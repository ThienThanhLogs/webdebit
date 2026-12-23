# Đo việc trên Sổ khách: người nhập làm cùng sáu việc trên bản cũ và bản mới

Lập 23/12/2026, phục vụ [SK-001](../product/initiatives/sk-001.md). Máy đã đo số lần bấm, gõ phím, lăn chuột và số dòng thấy được. Tờ này lấy phần máy không đo được: mất bao lâu, có nhầm không, có phải hỏi không. Phần đó chỉ người nhập thật mới cho được, không ước lượng thay.

**Bản mới đã có người nhập làm xong tối 23/12** ([kết quả](#kết-quả-người-nhập)), không cần nhờ ai làm lại. So bản cũ với bản mới thì lấy việc thật lúc chốt tháng ([SK-001](../product/initiatives/sk-001.md), mục Việc thật). Cách làm dưới đây giữ cho lần đổi màn sau.

## Chuẩn bị

1. Dựng ngay trước khi gửi, từ đúng bản đang chạy trên web, vì màn đổi nhiều lần trong ngày: `node scripts/do-so-khach.js --may --moi <commit đang chạy>` ở gốc repo. Máy tự làm hết sáu việc trên hai bản rồi in bảng; báo "Máy làm chưa đúng" thì chưa gửi cho ai. File đã gửi rồi mà cần đo lại thì thêm `--ra <file khác>` để không đè.
2. Lấy file `plans/do-so-khach/do-so-khach.html` (khoảng 3 MB, không cần mạng). Số trong đó là số bịa, không ghi gì vào sổ thật.
3. Gửi file cho người làm qua Zalo. Mở bằng Chrome trên máy tính, bấm **F11** cho đủ màn. Cửa sổ còn nhỏ thì trang chưa cho bắt đầu, vì hẹp quá Sổ khách đổi sang bố cục điện thoại, không còn ô giá để gõ; máy màn nhỏ thì giữ **Ctrl** rồi bấm dấu trừ.

## Ai làm, làm sao

- Người đang nhập sổ hằng ngày, khoảng 10 phút. Người 1 và 3 gặp bản cũ trước, người 2 và 4 gặp bản mới trước, trang tự xếp theo số thứ tự người chọn.
- **Không đủ người để so hai bản bằng bài này.** Bản đầu của tờ này tính hai tới bốn người nhập. Đếm Lịch sử thao tác trên web thật từ 25/11 tới 23/12 (chỉ đọc): ngoài chủ dự án chỉ có một login ghi sổ. Một người thì thấy được chỗ vấp; nhanh hay chậm hơn thì so bằng việc thật lúc chốt tháng ([SK-001](../product/initiatives/sk-001.md), mục Việc thật).
- **Dùng lại bài này thì sửa trang trước:** cho chép kết quả ngay sau một nửa. Bây giờ phải đi hết cả hai nửa mới có nút **Chép kết quả**, nên người chỉ cần làm bản mới vẫn phải bấm qua nửa bản cũ.
- Trang cho làm thử một câu trước, không tính, để quen cách bấm.
- Ngồi cạnh thì chỉ nhìn, không chỉ chỗ bấm. Người làm kẹt quá một phút mới giúp, rồi bấm **Có** ở câu "Vừa rồi có ai chỉ giúp không?". Bỏ được việc bằng **Không làm được**, trang hỏi thêm vì sao.
- Đo màn hình, không chấm người làm. Nói câu đó trước khi bắt đầu.
- Làm xong bấm **Chép kết quả**, dán vào Zalo gửi lại. Mười ba dòng chữ, không có tên người.

## Đọc kết quả

- Xem theo thứ tự: ghi sai, không làm được, phải hỏi, rồi mới tới số giây.
- Vài người đủ để thấy chỗ nào làm người ta vấp, không đủ để nói bản mới nhanh hơn bao nhiêu phần trăm.
- "Không làm được (không hiểu phải làm gì)" là lỗi của bài đo, không phải của màn: bỏ ô đó ra khi so. Lý do này đứng đầu danh sách nên bấm cho qua cũng ra nó: việc nào bỏ trong vài giây mà chưa bấm lần nào trong sổ thì đọc là bỏ qua.
- **Đọc nợ:** chọn đúng số mà chọn "Đủ rồi, báo được" là không thấy số nợ còn tạm tính. Đây là lỗi nặng nhất của việc này: số chưa đủ sẽ đi tới khách.
- **Gõ giá:** chuyến giữa có giá thật cao hơn giá booking điền sẵn 1 triệu. "Nhận luôn giá booking điền sẵn" là bấm Enter mà không so với đề: số sai đã vào sổ.
- **Gõ phụ phí:** bản cũ chỉ lưu khi bấm Enter, nên "Chưa đúng" mà không có lần ghi sai nào ở bản cũ là gõ rồi quên Enter. Bản mới dựng sau [PHI-ROI-O-01](decisions/phi-roi-o-01.md) thì bấm chỗ khác, kể cả bấm thẳng **Xong**, cũng lưu như ô giá. File người nhập đã làm tối 23/12 dựng trước đó: cả hai bản đều chỉ lưu bằng Enter.

Chưa đo: dán cả cột giá, gõ khoản đầu tiên của một loại phí mà tháng đó chưa có, điện thoại.

## Lượt chạy thử 23/12, không tính

Một người làm hết hai lượt ngay trên máy dựng bài, khi trang chưa chặn cửa sổ hẹp. Ba việc đầu (bản cũ) bỏ mà không bấm lần nào. Khung lúc đó nhiều khả năng quá hẹp: đo lại ở 657px thì cả hai bản không có ô giá, ô phí nào; ở 1000px bản cũ vẫn không có, bản mới có đủ. Nên không so hai bản bằng lượt này.

Từ lượt đó bài đo có thêm: chặn cửa sổ hẹp, một câu làm thử, hỏi vì sao bỏ việc, nói rõ ghi sai kiểu gì. Một điều cần để ý ở lượt người nhập: việc Gõ giá ở bản mới ghi sai một chuyến, dấu vết khớp với bấm Enter nhận luôn giá booking điền sẵn. Ô điền sẵn có ở cả hai bản.

## Kết quả người nhập

Một lượt, 19 giờ 28 ngày 23/12/2026. Người làm là người nhập sổ hằng ngày, người dùng xác nhận trong chat cùng tối. File dựng từ `7b7ef308`, khung đúng 1265×560, gặp bản mới trước.

| Việc | Bản mới | Bản cũ, không tính |
| --- | --- | --- |
| Đọc nợ | đúng, 8,9 giây | bỏ sau 3,6 giây |
| Gõ giá (ba chuyến) | đúng, 57,2 giây, 12 lần bấm | bỏ sau 0,9 giây |
| Gõ phụ phí | đúng, 14,2 giây | bỏ sau 1,7 giây |
| Ghi phiếu thu | đúng, 27,8 giây | bỏ sau 3,3 giây |
| Tra phiếu thu | đúng, 5,8 giây | bỏ sau 0,7 giây |
| Tìm chuyến sót giá | đúng, 13,8 giây | bỏ sau 0,4 giây |

- **Bản mới:** sáu việc đều đúng, không ghi sai lần nào, không cần ai chỉ, có thấy số nợ còn tạm tính. Một người, một lượt: đủ để nói bản mới dùng được cho sáu việc này, chưa đủ để nói nhanh hơn bản cũ.
- **Nửa bản cũ là bỏ qua, không phải bản cũ khó.** Cả sáu việc bỏ khi chưa bấm lần nào trong sổ; máy đi lại đúng đường đó thì bản cũ mở đủ 20 chuyến, không lỗi. Trang bắt đi hết cả hai nửa mới cho chép kết quả, nhiều khả năng vì vậy mà nửa này bị bấm cho qua: lỗi của bài đo, không phải của người làm.
- **Gõ giá** lâu nhất và bấm nhiều nhất (ba lần bấm là đủ); ở lượt trưa đây cũng là việc duy nhất làm sai trên bản mới. Số giây gồm cả đọc đề và tìm chuyến, nên không so với khoảng cách giữa hai giá ở việc thật. Máy thử năm cách bấm quen tay và gõ liền nhiều chuyến thì hai bản chạy như nhau. Bấm thêm một cái vào giữa dãy số rồi gõ thì số mới chen vào số cũ, màn báo "Số tiền không hợp lệ." và không lưu. Chưa biết 12 lần bấm có phải từ đó: đọc việc thật lúc chốt tháng 12 xem gõ giá có chậm hẳn không.
