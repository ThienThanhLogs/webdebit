# Đo việc trên Sổ khách: người nhập làm cùng sáu việc trên bản cũ và bản mới

Lập 23/12/2026, phục vụ [SK-001](../product/initiatives/sk-001.md). Máy đã đo số lần bấm, gõ phím, lăn chuột và số dòng thấy được. Tờ này lấy phần máy không đo được: mất bao lâu, có nhầm không, có phải hỏi không. Phần đó chỉ người nhập thật mới cho được, không ước lượng thay.

## Chuẩn bị

1. Dựng ngay trước khi gửi, từ đúng bản đang chạy trên web, vì màn đổi nhiều lần trong ngày: `node scripts/do-so-khach.js --may --moi <commit đang chạy>` ở gốc repo. Máy tự làm hết sáu việc trên hai bản rồi in bảng; báo "Máy làm chưa đúng" thì chưa gửi cho ai. File đã gửi rồi mà cần đo lại thì thêm `--ra <file khác>` để không đè.
2. Lấy file `plans/do-so-khach/do-so-khach.html` (khoảng 3 MB, không cần mạng). Số trong đó là số bịa, không ghi gì vào sổ thật.
3. Gửi file cho người làm qua Zalo. Mở bằng Chrome trên máy tính, bấm **F11** cho đủ màn. Cửa sổ còn nhỏ thì trang chưa cho bắt đầu, vì hẹp quá Sổ khách đổi sang bố cục điện thoại, không còn ô giá để gõ; máy màn nhỏ thì giữ **Ctrl** rồi bấm dấu trừ.

## Ai làm, làm sao

- Hai tới bốn người đang nhập sổ hằng ngày, mỗi người khoảng 10 phút. Người 1 và 3 gặp bản cũ trước, người 2 và 4 gặp bản mới trước, trang tự xếp theo số thứ tự người chọn. Nên đủ số chẵn.
- **Làm sớm.** Người nhập đã dùng bản mới từ sáng 23/12; để lâu thì quên bản cũ và lượt so nghiêng về bản mới.
- Trang cho làm thử một câu trước, không tính, để quen cách bấm.
- Ngồi cạnh thì chỉ nhìn, không chỉ chỗ bấm. Người làm kẹt quá một phút mới giúp, rồi bấm **Có** ở câu "Vừa rồi có ai chỉ giúp không?". Bỏ được việc bằng **Không làm được**, trang hỏi thêm vì sao.
- Đo màn hình, không chấm người làm. Nói câu đó trước khi bắt đầu.
- Làm xong bấm **Chép kết quả**, dán vào Zalo gửi lại. Mười ba dòng chữ, không có tên người.

## Đọc kết quả

- Xem theo thứ tự: ghi sai, không làm được, phải hỏi, rồi mới tới số giây.
- Hai tới bốn người đủ để thấy chỗ nào làm người ta vấp, không đủ để nói bản mới nhanh hơn bao nhiêu phần trăm.
- "Không làm được (không hiểu phải làm gì)" là lỗi của bài đo, không phải của màn: bỏ ô đó ra khi so.
- **Đọc nợ:** chọn đúng số mà chọn "Đủ rồi, báo được" là không thấy số nợ còn tạm tính. Đây là lỗi nặng nhất của việc này: số chưa đủ sẽ đi tới khách.
- **Gõ giá:** chuyến giữa có giá thật cao hơn giá booking điền sẵn 1 triệu. "Nhận luôn giá booking điền sẵn" là bấm Enter mà không so với đề: số sai đã vào sổ.
- **Gõ phụ phí:** ô phụ phí chỉ lưu khi bấm Enter, ở cả hai bản; ô giá thì bấm chỗ khác cũng lưu. "Chưa đúng" mà không có lần ghi sai nào là gõ rồi quên Enter.

Chưa đo: dán cả cột giá, gõ khoản đầu tiên của một loại phí mà tháng đó chưa có, điện thoại.

## Lượt chạy thử 23/12, không tính

Một người làm hết hai lượt ngay trên máy dựng bài, khi trang chưa chặn cửa sổ hẹp. Ba việc đầu (bản cũ) bỏ mà không bấm lần nào. Khung lúc đó nhiều khả năng quá hẹp: đo lại ở 657px thì cả hai bản không có ô giá, ô phí nào; ở 1000px bản cũ vẫn không có, bản mới có đủ. Nên không so hai bản bằng lượt này.

Từ lượt đó bài đo có thêm: chặn cửa sổ hẹp, một câu làm thử, hỏi vì sao bỏ việc, nói rõ ghi sai kiểu gì. Một điều cần để ý ở lượt người nhập: việc Gõ giá ở bản mới ghi sai một chuyến, dấu vết khớp với bấm Enter nhận luôn giá booking điền sẵn. Ô điền sẵn có ở cả hai bản.

## Kết quả người nhập

Mỗi ô ghi lần lượt từng người: số giây; thêm "sai", "hỏi" hoặc "bỏ" nếu có.

| Việc | Bản cũ (`5d607e14`) | Bản mới |
| --- | --- | --- |
| Đọc nợ | chưa có | chưa có |
| Gõ giá (ba chuyến) | chưa có | chưa có |
| Gõ phụ phí | chưa có | chưa có |
| Ghi phiếu thu | chưa có | chưa có |
| Tra phiếu thu | chưa có | chưa có |
| Tìm chuyến sót giá | chưa có | chưa có |
