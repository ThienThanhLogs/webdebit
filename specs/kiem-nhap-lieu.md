# Toàn vẹn nhập liệu Sổ khách: kiến trúc và bộ kiểm

Trạng thái: hướng kiến trúc và chặng 0 ĐÃ CHỐT (người dùng, 29/12/2026, [`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md)). Chặng 1 giao 30/12/2026, làm theo đợt ([mục 9](#9-các-chặng)); đợt B và đợt con trỏ (v416, v458) đã lên web. Chặng 2 tới 6 giao 1/1/2027, theo [giao thức lõi nhập liệu](so-khach-loi-nhap.md).

Initiative: [SK-001](../product/initiatives/sk-001.md).

Phiên mới tiếp quản: đọc mục 1 tới 4, chạy lệnh ở mục 5, rồi xem mục 9 để biết đang đứng ở chặng nào.

## 1. Bài toán

Gõ liền ba giá, mỗi giá một Enter, không nhìn màn. Đúng lúc đó máy đưa một chuyến mới vào giữa sổ:

| Chuyến | Trên giấy | Sổ hôm nay |
| --- | --- | --- |
| 12 | giá A | giá A |
| (chuyến mới) | | giá B |
| 13 | giá B | giá C |
| 14 | giá C | giữ giá cũ |

Hai giá vào nhầm chuyến, một giá mất, màn không nói gì. Gần 20 thẻ lỗi nhập liệu trên bảng Theo dõi việc là các biến thể của cùng một kiểu này. Sửa từng thẻ thì lỗi quay lại ở chỗ khác, vì nguyên nhân chung chưa đổi:

- **Con trỏ không có chủ.** 184 lệnh `.focus(` ở 30 file, 24 file nghe `keydown` (đếm 29/12/2026). Hộp hỏi, vẽ lại sổ, Hoàn tác đều dời được con trỏ giữa hai phím.
- **Số không mang địa chỉ.** Phím vào ô nào là do con trỏ đang ở đâu lúc đó, không do chuyến người gõ định.
- **Nhiều đường ghi.** 8 chỗ gửi lệnh ghi, 7 chỗ ngoài `so-khach-v7-api.js`; mỗi chỗ một cách xử lý khi lỗi.
- **Máy chủ chỉ so phiên bản cả sổ**, không biết người gõ đã thấy số nào ở ô đó. Hoặc từ chối oan cả hàng đợi, hoặc cho đè.

## 2. Bất biến

Bộ kiểm chấm theo các câu này, không theo cách mã đang chạy.

| | Bất biến | Loại lỗi trong bộ kiểm |
| --- | --- | --- |
| I1 | Số không bao giờ vào ô khác ô người gõ định | `SAI-O`, `SO-LA` |
| I2 | Số đã gõ thì đã lưu, đang chờ, được nêu là chưa lưu, hoặc do người gõ tự bỏ. Không có trường hợp thứ năm | `MAT-IM`, `NEU-THIEU`, `NEU-GOP`, `NEU-LENH`, `GHI-SO-BO`, `XOA-LA`, `XOA-ROI` |
| I3 | Câu trả lời cũ không đè số mới | `SO-CU-DE-MOI`, `SO-CU-BAO-MAT`, `MAN-LUI` |
| I4 | Màn không báo sai kết quả, cả hai chiều | `BAO-SAI`, `BAO-DA-LUU`, `MAN-KHAC-SO`, `BAO-ROI-MAT` |
| I5 | Người khác đã đổi số mà màn chưa hiện thì không tự đè | `DE-NGUOI-KHAC` |
| I6 | Một lần gõ tối đa một lần ghi | `GHI-HAI-LAN` |
| I7 | Một ô bị xung đột không chặn, không làm rơi các ô khác ([`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (12)) | kiểm ở mô hình; ở trang từ chặng 3 |

"Màn đã hiện" ở I5 là số đang ở ô đó lúc gõ chữ số đầu. Trang đã vẽ số mới ra rồi thì gõ đè là quyền của người gõ, dù họ đang nhìn giấy.

I7 chốt ngày 1/1/2027, thay luật dừng cả hàng đợi ở [`HANG-DOI-GIU-SO-01`](../docs/decisions/hang-doi-giu-so-01.md) (4) cho số gõ vào ô. Web chưa đổi, nên với đường nhập cũ bộ kiểm chỉ đếm, không làm đỏ; đường mới thì phải đỏ.

## 3. Kiến trúc đã chọn

**Lõi nhập liệu (B) + máy chủ so "số đã thấy" (C).** Lõi là mã thuần, không đụng DOM, giữ con trỏ, số đang gõ, hàng đợi và kết quả từng số. Bốn luật:

1. Chỉ lõi được dời con trỏ. Hộp hỏi, vẽ lại, Hoàn tác phải xin.
2. Chữ số đầu gắn số với một địa chỉ {chuyến, cột}. Sổ vẽ lại, chuyến chen vào, địa chỉ không đổi.
3. Không phím nào bị bỏ im lặng. Không có ô nhận thì số nằm ở khay "chưa vào ô nào".
4. Mỗi số một kết quả riêng, còn đó tới khi lưu được hoặc người gõ bỏ.

Mỗi lệnh ghi kèm số người gõ đã thấy ở ô (`saw`). Máy chủ so với số đang có của đúng ô đó: bằng thì ghi, khác thì từ chối đúng ô đó.

Đã loại: vá từng thẻ (A, lỗi quay lại), viết lại cả bảng (D, đổi mọi thứ một lúc giữa kỳ chốt tháng).

Đặc tả chạy được của lõi là `scripts/kiem-nhap-lieu/mo-hinh.js`. Lõi thật ở chặng 2 phải qua đúng bộ chuỗi `thu-mo-hinh.js` (tham số `tao`).

## 4. Bộ kiểm

Tất cả ở `scripts/kiem-nhap-lieu/`: dữ liệu bịa, máy chủ giả, trình duyệt ẩn.

| Phần | File | Việc |
| --- | --- | --- |
| Tờ giấy (chuẩn đúng sai) | `to-giay.js` | Biết ba điều: giấy ghi số nào cho ô nào, sổ của máy chủ đổi ra sao, màn nói gì. Không nạp mã nào của web; test chặn |
| Người gõ | `nguoi-go.js` | Gõ theo giấy trên trang thật, không sửa theo con trỏ. Đồng hồ trang đứng yên, mọi lệnh mạng bị giữ, chỉ chạy khi chuỗi bảo |
| Bộ sinh, rút gọn | `chuoi.js` | Seed ra chuỗi; danh sách thao tác lượt sạch không kiểm (`NGOAI_SACH`); rút gọn để người đọc điều tra |
| Lỗi đã biết, kết quả | `ca/*.json`, `ca.js` | Mỗi file một lỗi hoặc một việc phải giữ đúng; `ketQua` xếp loại một chuỗi |
| Bộ nhanh | `nhanh.js` | Phần chạy mỗi PR |
| Tìm và phát lại | `chay.js` | Dòng lệnh |
| Cài lỗi ngược | `dot-bien.js` | Chép web ra thư mục tạm, làm hỏng từng chỗ, đòi bộ nhanh đỏ đúng lý do. Tiến trình con có hạn giờ; bị giết, quá hạn hay bộ kiểm hỏng thì không tính là bắt được |
| Mô hình lõi | `mo-hinh.js`, `thu-mo-hinh.js` | Kiểm các luật ở mục 3 trước khi có mã thật. Con trỏ phải ở đâu, ô phải hiện số nào được tính riêng từ phím đã bấm và gói tin đã tới, không hỏi lõi |
| Chép giấy | `chep-giay.js` | Một người chép một cột từ giấy, không nhìn màn, chốc chốc quay lại trả lời giá chờ; đồng nghiệp đổi bảng. Chạy trên lõi thật. Bảng ở spec đơn giá lạ nói đúng một ô thì con trỏ phải ở đúng ô đó. Không ai khác sửa giá trong mô hình này, nên máy chủ thấy số đã thấy lệch là lỗi của lõi (`I5`) |

**Bộ kiểm hỏng khác lỗi web.** Chuỗi không chạy hết (hết giờ chờ, không bấm được) thì không kết luận gì về web: báo riêng là "bộ kiểm hỏng", vẫn đỏ. Chỉ khi trang tự ném lỗi mới tính là lỗi web.

**Kết quả của một chuỗi** chỉ lấy từ những gì thấy ở chính lượt chạy đó. Không chạy một chuỗi đã sửa để đoán lỗi này của thẻ nào ([vì sao](#bỏ-cơ-chế-đoán-lỗi-này-của-thẻ-nào)).

| Kết quả | Khi nào | Màu |
| --- | --- | --- |
| Khớp baseline | chạy trọn, ra đúng từng lỗi đã khai **cho đúng chuỗi đó**. Chỉ có ở ca và seed cố định | không đỏ, số lượt vẫn được in |
| Chưa nhận diện | có vi phạm ngoài danh sách. Chuỗi ngẫu nhiên không có danh sách, nên vi phạm nào cũng thuộc loại này, dù giống một thẻ tới đâu | đỏ |
| Không kết luận được | không thấy vi phạm, nhưng bộ kiểm hỏng, trang chết giữa chừng hay có bước bấm hụt | đỏ, đếm riêng |
| Lỗi cũ đã hết | chạy trọn mà thiếu lỗi đã khai | đỏ tới khi có người ghi nhận |
| Đạt | chạy trọn, không vi phạm nào | xanh |

Vi phạm được xét trước: bộ kiểm hỏng sau khi đã thấy một vi phạm thì vi phạm đó vẫn là thật. Mọi chuỗi chưa nhận diện hay không kết luận được đều được lưu nguyên bản ngay lúc gặp: chuỗi, nhật ký, mọi vi phạm, seed, bản mã.

**Hai lượt ngẫu nhiên.** Lượt đầy đủ dùng mọi thao tác. Lượt sạch bỏ tám thao tác mà web hôm nay còn làm sai: Tab sang phụ phí, phím mũi tên, dán cột giá, xóa trắng phụ phí, chuyến mới chen vào, đổi ngày, Hoàn tác, người khác sửa cùng lúc. Bỏ tám thứ đó thì hai tình huống khác cũng không còn đường sinh ra: phụ phí ở cột Khác, và trang đọc lại sổ giữa lúc gõ. Lượt sạch đỏ nghĩa là gõ thường vừa hỏng; lượt sạch xanh **chỉ** nói gõ thường không sai, và dòng đầu của mọi tổng kết kể ra đủ mười thứ đó. Một bài thử so những gì hai lượt sinh ra để danh sách không thiếu. Sửa xong lỗi của thao tác nào thì bỏ nó khỏi `NGOAI_SACH`.

**Luật thêm của lượt sạch.** Nói chung, một số không lưu được mà màn có báo thì không vi phạm: người khác vừa sửa ô đó thì từ chối là đúng. Lượt sạch không có ai khác, nên từ chối nào cũng vô cớ: `TU-CHOI-VO-CO`. Màn đòi Thử lại khi chưa lệnh nào mất mạng hay gặp máy chủ bận: `THU-LAI-VO-CO`. Số còn đang gõ dở trong ô mở thì không tính.

**Phủ thật.** Tổng kết cũng in đã làm trọn bao nhiêu bước phải bấm, gõ bao nhiêu số trên số định gõ, và hụt ở loại thao tác nào. "Không vi phạm" chỉ nói về phần đã làm.

**Tên ô không kèm số.** `HANG-DOI-GIU-SO-01` (5) đòi câu báo nêu tên ô kèm số đã gõ. Tên không kèm số chỉ được tính là đã nêu khi chính ô đó (đúng chuyến, đúng cột) vừa bị xóa trắng, và mỗi lần xóa chỉ đỡ cho một tên. Ví dụ ba tên rồi "và 1 ô khác": có "Neo của …" vừa xóa thì đúng luật (`NEU-GOP`); cũng câu đó mà ô Neo có số, hay tên thiếu số là đơn giá, thì là nêu thiếu (`NEU-THIEU`).

**Hoàn tác.** Mỗi lần bấm là một yêu cầu. Đổi ngày rồi Hoàn tác, hai lượt, thì ngày cũ vào sổ hai lần là đúng; ghi nhiều hơn số lần bấm mới là `GHI-HAI-LAN`. Nút báo "Chưa hoàn tác gì" thì lần bấm đó coi như bỏ, mà vẫn ghi là `GHI-SO-BO`.

**Gõ đè lúc ô còn mở.** Gõ dở một số, bấm lại đúng ô đó, bôi đen rồi gõ số khác là một lần gõ. Số bị đè không còn phải vào sổ, dù sau đó nhấn Enter hay Esc; nó mà nằm trong sổ thì là `GHI-SO-BO` (hay `SO-CU-DE-MOI`, `SO-CU-BAO-MAT` khi số sau mất). Chỉ tính là gõ đè khi thấy ô còn mở và còn đúng số đó: trang đã đóng ô và làm rơi số thì số đó vẫn là mất.

**Báo rồi mất khác chưa từng báo.** Số mất mà câu "chưa lưu" có hiện rồi tắt là `BAO-ROI-MAT`, hay `SO-CU-BAO-MAT` khi số gõ trước còn nằm trong sổ. Chưa có câu nào là `MAT-IM`, hay `SO-CU-DE-MOI`. Câu chỉ được tính khi nó **hiện ra sau** lần gõ hay lần bấm đó: câu của lần bấm trước, hay câu cũ còn trên màn được nối thêm chữ về ô khác, không đỡ cho lần sau. Quy tắc này chỉ áp cho câu **đã tắt**: câu từ chối còn trên màn lúc cuối vẫn được tính là đang báo, kể cả khi nó hiện ra từ lần bấm trước, vì web dùng y một câu cho mọi lần bấm nên bộ kiểm không phân biệt được.

**Xóa trắng cũng là đè.** Bảo xóa một ô lúc màn hiện số cũ, người khác ghi số mới vào đúng ô đó, rồi lệnh xóa làm mất số mới: `DE-NGUOI-KHAC`, dù người xóa chỉ rời ô hay nhấn Enter. Màn đã hiện số mới rồi mới xóa thì đúng, kể cả xóa thêm lần nữa lúc ô đã trống. Thấy số mới **sau** khi đã bảo xóa thì không đỡ được cho lệnh xóa đó.

**Esc của bộ kiểm khác Esc của người gõ.** Hết giấy, bộ kiểm tự nhấn Esc để đóng hộp hỏi còn che nút Thử lại. Cú Esc đó không phải người gõ bỏ số: số gõ rơi vào hộp hỏi vẫn là mất.

**Phát lại.** Một chuỗi là JSON tự đủ: sổ ban đầu, nhịp gõ, từng bước, thứ tự và số phận từng lệnh mạng. Seed chỉ để sinh; đổi bộ sinh thì seed cũ ra chuỗi khác, nên luôn lưu cả chuỗi. Chính xác theo thứ tự sự kiện, không theo mili giây. Lệnh mạng đánh số theo lúc trang gửi, không theo lúc tới nơi: hai lệnh gửi gần như cùng lúc có khi tới đảo nhau ([số đo](#seed-cố-định-trên-pr-tìm-mới-ban-đêm)). Lệnh không đi qua `fetch` thì không có số: báo bộ kiểm hỏng, không đoán. Phông Linux rộng hơn Windows nên câu báo có thể thêm dòng và che nút: chuỗi từ CI không ra ở PC thì phát lại trong WSL. `--lap 5` phát lại năm lần và so nhật ký từng chữ; một test ở mỗi PR cũng so hai lượt.

**Rút gọn** (`--lai <file> --rut`) chỉ chạy khi người đọc cần chuỗi ngắn hơn, bám đúng loại lỗi, đúng ô và đúng số của người gõ. Chuỗi ngắn là một chuỗi khác: nó không đổi kết quả nào của lượt tìm.

**Baseline.** `mong` là đúng các lỗi ca đó phải ra hôm nay. Thừa một lỗi là đỏ; thiếu một lỗi cũng đỏ, để người sửa phải ghi nhận bằng cách đặt `mong` về `[]`. Từ đó ca ấy canh lỗi không quay lại. Trong `seed-co-dinh.json`, `the` chỉ là thẻ nên đọc trước, không phép so nào dùng.

**Lỗi còn được phép ra.** Trang chỉ còn một đường nhập (chặng 6) và mọi ca phải sạch, trừ chín mục thuộc ba câu còn chờ chủ chọn (v417, v418, v425). Danh sách đó nằm ở `test-nhap-lieu-kiem.js`, chỉ được bớt:
chủ chọn xong thì sửa mã rồi để `mong` về `[]`. Lỗi mới thì sửa mã, không khai thêm.

## 5. Chạy

| Muốn | Lệnh |
| --- | --- |
| Như mỗi PR | `node --test cong-no-web-handoff/preview/test-nhap-lieu-kiem.js cong-no-web-handoff/preview/test-nhap-lieu-browser.js` |
| Chỉ các seed cố định của PR | `node scripts/kiem-nhap-lieu/chay.js --co-dinh` (12 seed, khoảng 20 giây) |
| Lượt sạch 5 phút | `node scripts/kiem-nhap-lieu/chay.js --luot sach --phut 5 --hat 7 --ra <thư mục tạm>` |
| Lượt đầy đủ 10 phút | `node scripts/kiem-nhap-lieu/chay.js --phut 10 --hat 7 --ra <thư mục tạm>` |
| Phát lại một lỗi, kể từng bước | `node scripts/kiem-nhap-lieu/chay.js --lai scripts/kiem-nhap-lieu/ca/v417.json` (thêm `--lap 5`: có ổn định không; `--ban-goc`: chuỗi trước khi rút gọn; `--rut --loi 2`: tìm chuỗi ngắn hơn còn ra lỗi thứ hai) |
| Cài lỗi ngược | `node scripts/kiem-nhap-lieu/dot-bien.js` |

Khi đỏ:

- **"lỗi mới"** (ở PR): phát lại, đọc nhật ký. Web sai thì sửa web, hoặc lập thẻ rồi thêm file vào `ca/`. Bộ kiểm chấm sai thì sửa `to-giay.js` kèm tình huống viết tay ở `test-nhap-lieu-kiem.js`, rồi chạy lại `dot-bien.js`. Không xóa phép kiểm cho xanh.
- **"vi phạm chưa nhận diện" ở lượt sạch**: gõ thường vừa hỏng. Làm như trên, trước mọi việc khác.
- **"vi phạm chưa nhận diện" ở lượt đầy đủ**: đỏ là bình thường tới khi web hết lỗi nhập liệu. Đọc bảng "theo loại và cột", xem loại nào mới có hay tăng hẳn, rồi mở chuỗi đã lưu. Giống một thẻ thì mới là *có thể* cùng gốc: phải lần trên chính chuỗi đó rồi mới nói.
- **"không kết luận được"**: file đã lưu nói bước nào hụt hay bộ kiểm hỏng ở đâu. Chưa biết gì về web ở chuỗi đó.
- **"không áp dụng"** (từ 1/1/2027): sổ cho biết chưa chuyến nào chuyển đi để hoàn tác, hay chuyến không còn trong sổ, nên việc đó không có gì để làm. Đổi ngày một chuyến đã sang tháng khác thì người gõ giả mở tháng đó ra đổi tiếp (từ 2/1/2027): Hoàn tác sau hai lần đổi ngày chỉ lộ ra nhờ vậy. Được đếm riêng, không tính là đã làm. Sổ nói còn mà màn không có thì vẫn là hụt.
  Lượt dán trước còn "Đang ghi…" hay nút Hoàn tác chưa hiện vì lệnh chưa trả lời thì người gõ giả đợi rồi làm tiếp, như người thật. Thứ cần bấm chưa hiện thì làm như người thật: chốt số gõ dở (trang hoãn vẽ khi ô còn mở), bấm Thử lại nếu trang đang hỏi, chờ thêm ba giây; vẫn không có mới là hụt. Cùng 120 chuỗi (hạt 310000 trở đi), không kết luận được giảm từ 21 xuống 2.
  Ô bị che cũng vậy: bấm phần còn hở; câu hỏi tại ô đang che thì Esc; câu báo góc màn đang che thì đọc rồi đóng, số chưa lưu nêu trong câu đó tính là đã báo cho các lần gõ trước lúc đóng. Trang tự cất câu đi thì vẫn là lỗi. Câu đã đóng cũng phải đúng: sổ đã có số đó, hay trang tự ghi nó sau khi người gõ đóng câu, là `BAO-SAI`. Cả 11 chuỗi không kết luận được của lượt 300 chuỗi ngày 2/1/2027 (hạt 340000 trở đi) nay kết luận được, không chuỗi nào có vi phạm.
- **"bấm hụt"**: chỗ định bấm bị che, đang tắt hoặc không còn, nên số của lượt đó chưa hề được gõ. Xem màn trước, không sửa `mong`.
- **"không còn lỗi"**: web vừa hết một lỗi đã biết. Đặt `mong` của ca đó về `[]`.
- **"bộ kiểm hỏng"**: chưa biết gì về web. Đọc câu lỗi kèm theo; chuỗi để chạy lại nằm ở file `khong-ket-luan_…` của artifact.
- **"BỘ KIỂM HỎNG ở …"** (cài lỗi ngược): tiến trình con không tự chạy xong, chưa biết lỗi cài có bị bắt không. Chạy lại riêng lỗi đó.
- **"KHÔNG CÀI ĐƯỢC"**: mã web ở chỗ cài lỗi đã đổi. Tìm chỗ mới tương ứng trong `dot-bien.js`.

## 6. CI

| Bộ | Khi nào | Gồm | Đo trên PC, 29/12/2026 |
| --- | --- | --- | --- |
| Nhanh | Mỗi PR, trong `test.yml` | 4.000 chuỗi mô hình, 41 lỗi cài vào mô hình, 11 lõi sai mà tự nhất quán, 8 ca hai máy, tình huống viết tay của tờ giấy, tiến trình con hỏng của cài lỗi ngược; mọi file trong `ca/`, 4 chuỗi gốc lấy từ CI, các seed chạy đúng hết (`nhanh.js`) và các seed gặp lỗi đã có thẻ (`seed-co-dinh.json`) trên trình duyệt, một lượt so hai lần phát lại, bảy lượt tìm thật với chuỗi đã biết trước kết quả. Số chuỗi cố định, không phụ thuộc giờ chạy hay số lượt | 81 giây cả hai file (30/12/2026) |
| Cài lỗi ngược | PR sửa chính bộ kiểm (`nhap-lieu-dem.yml`) | Cài 29 lỗi ngược (2 lỗi thử theo luật lượt sạch), không tìm bằng seed mới | 3 phút |
| Đêm | 03:10 mỗi đêm và chạy tay, tối đa 20 phút mỗi lượt (`nhap-lieu-dem.yml`) | Ba job riêng, mỗi job một màu: `cai-loi`, `sach` 15 phút, `day-du` 15 phút, hai job sau dùng seed mới. Artifact của mỗi lượt giữ tổng kết và mọi chuỗi vi phạm hay không kết luận được | 3 phút; hai lượt tìm khoảng 50 chuỗi mỗi phút |

PR không tìm lỗi mới bằng seed ngẫu nhiên: PR sửa một chữ mà đỏ vì xui seed thì không ai tin nó nữa. PR hỏi "thay đổi này có làm hỏng gì không", lượt đêm hỏi "web còn sai ở đâu" ([`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (5)). Cài lỗi ngược không chạy ở mỗi PR: nó kiểm bộ kiểm, và bộ kiểm hiếm khi đổi. Bộ đêm không thuộc `ci-ok`.

Không ghép vào `flaky-nightly.yml`: workflow đó tự chạy 10 lượt trên hai máy mỗi khi PR đụng file của nó.

## 7. Ma trận phủ

"Nhanh" là chạy ở mỗi PR. "Đêm" là chỉ gặp ở chuỗi ngẫu nhiên. "Chưa" là không kiểm.

| Thao tác | Phủ | Bất biến đang bị phạm (thẻ) |
| --- | --- | --- |
| Gõ giá liền, Enter | Nhanh | không |
| Gõ giá liền khi chuyến mới chen vào | Nhanh | I1, I2 (v417) |
| Gõ phụ phí ở cột riêng | Nhanh | không |
| Gõ phụ phí ở ô Khác | Nhanh | I4 (v403) |
| Gõ theo hàng: giá, Tab, phí, Enter | Nhanh | I1, I2 (v418) |
| Phím mũi tên lúc đang gõ | Nhanh | I1, I2 (v425) |
| Xóa trắng phụ phí rồi rời ô | Nhanh | không. Đã sửa ở đợt con trỏ: hộp hỏi lấy con trỏ (v416). Bấm Xóa hay Giữ lại ở câu hỏi tại ô: chưa có trong bộ này, có test riêng |
| Dán một cột giá | Nhanh | I3 (v415). Đã sửa ở đợt B: bị trả lại mà màn quên (v446), câu báo mất khi sổ vừa đổi (`v449.json`) |
| Gõ sửa cùng một ô | Nhanh | không |
| Bấm chuột rời ô, Esc | Nhanh | không |
| Đổi ngày, chuyển tháng | Nhanh | I2 (v405), I3 khi đổi hai lần liền (v448). Đã sửa ở đợt B: v445, v447 |
| Hoàn tác chuyển tháng | Nhanh | I5 (v384), I3 câu báo rồi mất khi máy chủ từ chối lệnh đã gửi (v449). Đã sửa ở đợt B: màn im khi sổ vừa đổi (v445) |
| Người khác sửa cùng lúc | Nhanh | I2 nêu thiếu (`luat-neu-gop`, xem dưới) |
| Mất mạng trước, sau khi ghi; máy chủ bận; trả lời đảo thứ tự | Nhanh | không |
| Giá lạ đứng chờ ở ô ("?") | Chưa | có test riêng của [đơn giá lạ](v7-gia-la-cho-o.md), chưa ghép với các thao tác khác |
| Phiếu thu, cấn trừ, điều chỉnh tháng, ghi chú, ô chữ | Chưa | |
| Khung Chi tiết phụ phí, dán phụ phí, Hoàn tác khoản phí | Chưa | |
| Hai cửa sổ thật, màn điện thoại, bộ gõ tiếng Việt | Chưa | |
| Máy chủ thật, PostgreSQL | Chưa | máy chủ ở đây là bản giả của bộ test Sổ khách |

Thẻ đã biết:

| Tình trạng | Thẻ |
| --- | --- |
| Có chuỗi phát lại trong `ca/` | v384, v403, v405, v415, v416, v417, v418, v425, và năm thẻ dưới |
| Luật cũ yếu hơn I2, không phải web chạy sai | `luat-neu-gop`: câu báo nêu ba ô rồi đếm "và 2 ô khác". Đúng [`HANG-DOI-GIU-SO-01`](../docs/decisions/hang-doi-giu-so-01.md) (5). `luat-neu-lenh` (chỉ nói "Lệnh vừa bấm chưa ghi") hết từ đợt B: câu đó còn nguyên, thêm tên ngày chưa lưu |
| Bộ kiểm tự tìm ra, lập thẻ 29/12/2026 | v445: đang ghi giá vừa dán mà bấm Chuyển ngày thì ngày mới bị bỏ; cũng thế khi bấm Hoàn tác rồi dán giá lúc một giá khác đang ghi mà sổ vừa đổi. v446: dán giá lúc còn lệnh chưa rõ kết quả thì lượt dán bị trả lại, bấm Thử lại xong là câu báo mất. v447: như v446 nhưng là bấm Chuyển ngày. Ba lỗi này cùng một gốc: `whenReady` ở `so-khach-v7-api.js` từ chối bằng một câu thoáng qua, câu kế tiếp đè lên. v448: đổi ngày một chuyến sang tháng khác, bấm Chuyển, đổi tiếp ngày khác ở đúng ô đó khi lệnh trước chưa xong thì lần đổi sau bị bỏ, sổ giữ ngày trước (ô khóa mà không báo). v449: câu "chưa ghi" của lượt dán, của ngày hay của nút Hoàn tác mất khi một giá khác lưu xong, cùng kiểu v403 |
| Đã hết ở đợt B chặng 1, ca ở lại canh (`daSua`) | v445 (3 ca), v446, v447, `luat-neu-lenh`, và `v449.json`: lượt dán bị trả lại **trước khi gửi**, cùng cửa. v449 **còn** ở ba ca `v449-hoan-tac*` và seed 4067: máy chủ từ chối **sau khi gửi**, đường khác, không sửa ở đợt này |
| Đã hết ở đợt con trỏ chặng 1, ca ở lại canh (`daSua`) | v416 (2 ca); seed 4074 chạy đúng hết, chuyển sang nhóm phải xanh |
| Chưa tái hiện | v406 |
| Chưa có chuỗi trong bộ này | v338, v346, v351, v367, v377, v404, v419, v428, v429, v431 |
| Ngoài phạm vi (bot) | v420, v423, v430 |

29 lỗi cài ngược, đều bị bắt đúng loại lỗi: 27 bởi bộ nhanh, 2 bởi các chuỗi và luật của lượt sạch ([nghiệm thu](#12-nghiệm-thu-chặng-0)).

**Viết lại cả 29 lỗi cài cho đường nhập mới (2/1/2027, chặng 6).** Gỡ đường cũ xong thì 8 lỗi cài không còn chỗ cài, nhiều lỗi khác nằm ở mã mà số gõ không còn đi qua. Lượt đầu với bộ mới lọt 5, và 2 bị bắt vì lý do khác:

| Lọt vì | Đã làm |
| --- | --- |
| Không ca nào thử tình huống đó: bấm chuột ra ngoài; đồng nghiệp thêm chuyến giữa lượt gõ; đồng nghiệp chuyển tháng chuyến đang gõ dở; Esc ở ô phí đang có khoản | thêm bốn ca `dung-…` |
| Bộ kiểm chỉ đọc câu đếm của đường cũ ("Ghi được 1/3 giá rồi dừng"), nên trang mới nói "Ghi được 3/3 giá" lúc sổ nhận 2 mà vẫn xanh | đọc "Ghi được n/m giá" và "Đã ghi n giá"; chỉ đếm mà không nêu số nào chưa vào thì không tính là đã báo |
| Lỗi cài không trúng: trang không vẽ lại lúc ô đang mở, hay máy chủ đã chặn trước | cài lại đúng chỗ số có thể sai |

## 8. Chặn mã mới phá quyền sở hữu (ĐỀ XUẤT)

Chưa bật gì ở chặng 0: lõi chưa có thì cấm là cấm mã đang chạy.

| Khi | Chốt | Vì sao lúc đó |
| --- | --- | --- |
| Chặng 2 | Test cấm lõi nhắc tới `document`, `window`, `fetch` | Lõi còn thuần thì mới chạy được 100.000 chuỗi trong vài giây |
| Chặng 3 | Mức trần số `.focus(` và lệnh ghi ngoài lõi, chỉ được giảm, như `check-css-tokens.js` | Cấm hẳn thì phải sửa 30 file một lúc |
| Chặng 6 | ESLint `no-restricted-syntax` cấm hẳn hai thứ đó ngoài lõi | Mức trần đã về 0 |

Chốt có giá trị nhất vẫn là bộ nhanh: nó bắt hậu quả, dù mã vi phạm bằng cách nào.

## 9. Các chặng

| Chặng | Việc | Tình trạng |
| --- | --- | --- |
| 0 | Bộ kiểm và tài liệu này | Đã merge (PR 1227). Phần tác giả tự kiểm ở [mục 12](#12-nghiệm-thu-chặng-0) |
| 1 | Chặn thiệt hại trên mã cũ: v416, v418, v425, v445 tới v448; phụ phí lạ thì hỏi | Giao 30/12/2026. Đợt B (v445, v446, v447) đã lên web (PR 1234). Đợt con trỏ (v416, v458) đã lên web (PR 1236, PR 1237). Còn v418, v425, v448, phụ phí lạ |
| 2 | Lõi chạy bóng: nhận sự kiện, so kết quả, không ghi | |
| 3 | Đơn giá và cột phí riêng chạy qua lõi, có công tắc | |
| 4 | Ô Khác, dán, xóa, Hoàn tác, chuyển tháng (v384, v403, v405, v415) | |
| 5 | Máy chủ nhận "số đã thấy" | |
| 6 | Gỡ đường cũ, bật chốt ở mục 8 | |

Mốc cũ "không bật đường nhập mới tới khoảng 12/1/2027" được thay ngày 1/1/2027 bằng các cổng bằng chứng ([`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (10)).

**Chặng 1, đợt B: một chỗ ghi nhận việc bị trả lại.** Bấm Chuyển ngày, Hoàn tác hay Ghi giá vừa dán lúc thao tác trước chưa xong thì cửa `whenReady` trả lại, không gửi gì. Trước đây lời từ chối chỉ nằm ở chỗ báo dùng chung nên kết quả tới sau đè mất. Nay cửa đó ghi ngày hay từng giá vào danh sách "Chưa lưu …" có sẵn: còn đó tới khi làm lại được hay bấm ×. Không tự gửi lại, không thêm lệnh ghi nào. Hai số cùng một ô thì so theo lúc bấm: số bấm sau không bị số bấm trước đè tên, và số bấm trước lưu xong không xóa câu của số bấm sau. Máy chủ báo sổ đã đúng số đó (`NO_CHANGE`) thì câu cũng rời.

Tác giả tự kiểm đợt B, 30/12/2026, **không phải review độc lập**. Lượt đầy đủ, cùng 300 chuỗi (`--luot day-du --chuoi 300 --hat 900`), so từng chuỗi:

| | Trang trước đợt B | Trang có đợt B |
| --- | --- | --- |
| Chuỗi có vi phạm | 147 (425 vi phạm) | 133 (400 vi phạm) |
| Không kết luận được | 19 | 21: hai chuỗi hết vi phạm, còn bước hụt có sẵn |
| Lệnh vào sổ | 1678 | 1678 |

Bản đầu của đợt B có 5 vi phạm mới ở lượt này. Bốn là lỗi thật của bản sửa (số bấm trước lưu xong xóa câu của số bấm sau), đã sửa và có test. Còn một, hạt 900173: câu nay nêu thêm ngày nên một giá trước có tên thành "và 1 ô khác", đúng luật nêu ba ô (`NEU-GOP`, thẻ `luat-neu-gop`).

Số liệu trên đo ở `c9083c50`, không chạy lại 300 chuỗi sau lần sửa dưới đây. Review độc lập chặn bản đó một điểm: số bấm trước **không lưu được** (máy chủ từ chối, hay bị bỏ vì sổ đổi) thay tên số bấm sau ở cùng ô, vì `notSaved` không so lúc bấm. Bộ kiểm không gặp ca này. Nay so ngay ở `notSaved`, nơi giữ danh sách; test cho giá và ngày, cả hai đường, thêm hai ca trên trang.

Seed 4000 bớt một lỗi vì cách chia câu, không phải vì nới luật: lượt dán bị trả lại nêu chuyến 15 ở câu riêng "sổ vừa đổi", nên câu "nhập lại các ô đó" trống một chỗ trong ba tên và giá gõ sau của chuyến 12 có tên. Giá của chuyến 13 vẫn bị gộp, vẫn khai.

**Chặng 1, đợt con trỏ: việc cũ xong muộn không lấy con trỏ.** Ba đường cùng một kiểu mã: chờ xong một việc (người dùng trả lời hộp, máy chủ trả lời) rồi đặt con trỏ về chỗ cũ mà không xem người gõ đã sang ô khác chưa. Xóa trắng phụ phí rồi rời ô (v416), nút Giữ chuyến, ghi chú bị từ chối. Nay đường thứ nhất không còn hộp: khoản chờ xóa tại ô ([`PHI-ROI-O-01`](../docs/decisions/phi-roi-o-01.md) (2)), dùng chung câu hỏi cạnh ô, nút đếm và luật con trỏ của [đơn giá lạ](v7-gia-la-cho-o.md). Hai đường sau qua `focusIfFree` (`so-khach-v7-edit-ui.js`): chỉ đặt con trỏ khi nó không đứng ở đâu; chữ ghi chú bị từ chối được giữ để mở lại. Không đổi lệnh gửi, máy chủ, SQL hay quy tắc tiền.

Tác giả tự kiểm đợt con trỏ, 31/12/2026, **không phải review độc lập**: `ca/v416.json` từ 5 vi phạm xuống 0, `ca/v416-thu-lai.json` từ 1 xuống 0, seed 4074 từ 4 xuống 0; 12 seed cố định còn lại ra y như đã khai. Không chạy lại 300 chuỗi. Bộ sinh chưa có bước bấm Xóa hay Giữ lại.

Phần còn lại của v416 là thẻ v458: hộp "Thành tiền sẽ đổi" ở ô cột phí của dòng sổ gốc. Từ 31/12/2026 số chờ tại ô thay cho hộp ([`PHI-ROI-O-01`](../docs/decisions/phi-roi-o-01.md) (3); đã lên web 31/12/2026). Test trình duyệt ở `test-so-khach-v7-phi-roi-o-browser.js`; bộ kiểm chuỗi ngẫu nhiên chưa có dòng sổ gốc như vậy.

**Điều kiện sang chặng 1.** Ngày 30/12/2026 người dùng bỏ điều kiện chờ cho việc viết mã chặng 1 ([`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (7)). Mục nào chưa đạt vẫn để trống, không tính là đạt:

- [ ] PR chặng 0 xanh trên cả hai máy của CI và được duyệt merge.
- [ ] (bỏ điều kiện 30/12/2026, **chưa đạt**) Lượt sạch đạt ba đêm liền. Lượt đầy đủ còn đỏ thì mỗi loại lỗi của ba đêm đó đã có người đọc, và loại nào chưa có thẻ thì đã lập thẻ.
- [ ] `dot-bien.js` bắt đủ mọi lỗi cài trên runner Linux.
- [ ] Một phiên hay người khác đã review bộ kiểm ([mục 12](#12-nghiệm-thu-chặng-0) là phần tác giả tự kiểm).
- [x] Người dùng chọn câu 2 ở mục 10 (30/12/2026).

## 10. CÒN MỞ, chờ người dùng chọn

1. ĐÃ CHỐT 1/1/2027 ([`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (11)): ô kế không còn chắc chắn thì dừng, số vào khay "Chưa vào ô nào"; số đã bắt đầu gõ thì bám đúng ô. Có mã ở đường nhập mới (nhánh PR 1241), chưa lên web.
2. ĐÃ CHỐT 30/12/2026 ([`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (8)): gõ theo hàng ở sổ chỉ có cột Khác, Enter sang ô giá chuyến kế sau khi phí đã được nhận; bị từ chối hay cần xác nhận thì giữ số và nói rõ. Có mã ở nhánh PR 1241, chưa lên web.
3. ĐÃ CHỐT 1/1/2027 ([`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (12)): chỉ ô xung đột dừng, ô độc lập lưu tiếp; chuyến bị xóa, chuyển và mất quyền, khóa tháng xét riêng. Có mã ở đường nhập mới (nhánh PR 1241), chưa lên web.

Còn mở cho các đợt sau của chặng 1, chưa ai chọn: phím ↑↓ lúc đang gõ dở (v425); gõ theo hàng ở sổ có cột phí riêng hay chuyến có nhiều khoản ở ô Khác (v418), gồm cả lúc gõ lại số ở ô phí đang hỏi xóa (trang hôm nay về cột giá, nên phí của chuyến kế nằm chờ ở ô giá chuyến đó kèm dấu hỏi, chưa ghi); đổi ngày lần hai khi lần đầu chưa xong (v448); phụ phí bao nhiêu thì coi là lạ và hỏi thế nào.

**Chuyến mới đã hiện trên bảng trước khi bắt đầu lượt gõ** (1/1/2027, chưa ai chọn): tờ giấy in từ trước không có chuyến đó, người gõ bấm một chuyến ở trên rồi gõ xuống, số kế vào chuyến mới. Quyết định (11) chỉ nói lúc bảng đổi giữa lượt gõ. Trang hôm nay và lõi mới giống nhau ở đây; bộ kiểm ngẫu nhiên gặp 2 trong 150 chuỗi. Trang không có cách nào biết giấy có chuyến đó hay không, nên không tự đặt luật.

## 11. Giới hạn

- Bộ kiểm chứng minh có lỗi, không chứng minh hết lỗi. Nó chỉ thấy các thao tác ở mục 7.
- Mô hình chứng minh các luật ở mục 3 đủ giữ bất biến, không chứng minh mã web.
- Lượt đầy đủ đỏ mỗi đêm tới khi web hết lỗi nhập liệu: gần một nửa số chuỗi có vi phạm. Nó không tự nói được lỗi nào là mới; phải có người đọc.
- Lượt sạch hẹp: một mình nó chỉ thấy 10 trong 19 lỗi cài (60 chuỗi mỗi lỗi, đo trước khi có luật thêm của lượt sạch). Lỗi mới ở tám thao tác bị loại chỉ hiện ở lượt đầy đủ và các ca cố định.
- Tờ giấy không nạp mã web, nhưng người gõ dựa vào web ở ba chỗ: `busyCount()` để biết trang đã hết việc, lớp `is-saving` và `price-held` để biết ô nào đang chờ. Web khai sai ở đó thì bộ kiểm có thể nhìn sai lúc.
- PR xanh chỉ nói về các ca và 25 seed cố định, không nói web hết lỗi. Lỗi khác có sẵn của web chỉ lượt đêm mới gặp.
- Lượt nào xanh cũng không có nghĩa là không còn lỗi: 15 phút vẫn có thể không gặp một lỗi cần đúng thứ tự hiếm ([mục 12](#12-nghiệm-thu-chặng-0)).
- Câu báo nêu đúng số nhưng sai tên chuyến thì chưa bị bắt.
- Câu "Chưa lưu…" hiện oan một lúc rồi tự mất thì chưa bị bắt: `BAO-SAI` chỉ xét câu còn trên màn ở cuối chuỗi.
- Chưa bài thử nào canh điều kiện "số cuối còn nằm trong ô đang mở" ở người gõ (`conMo`, `nguoi-go.js`): bỏ nó đi thì không gì đỏ.
- Lượt tìm ngẫu nhiên vẫn hụt khoảng một phần tư số lần đổi ngày: chỉ chuyến 16 được đổi ngày, mà sau lần chuyển đầu dòng đó nằm ở tháng khác đang thu gọn. Đổi ngày nhiều lần liền chỉ được canh bằng ca cố định (v448, `dung-hoan-tac-hai-luot`).
- Máy chủ giả có thể khác máy chủ thật. Chặng 5 cần thêm test PostgreSQL.

## 12. Nghiệm thu chặng 0

**Đây là phần tác giả bộ kiểm tự kiểm, 29/12/2026, không phải review độc lập.** Người viết bộ kiểm cũng chọn các lỗi đem thử, nên phần này không thay được một phiên hay một người khác đọc và thử lại. Chỗ nên soi trước ở cuối mục. Các mục dưới đây kể theo thời gian; chỗ nào nói "vùng", "đối chiếu", "unknown" hay "gán cho thẻ cũ" là cơ chế **đã bỏ** ngày 30/12/2026 ([phần này](#bỏ-cơ-chế-đoán-lỗi-này-của-thẻ-nào)), số liệu của nó không còn nói về bản hiện tại.

Bộ kiểm bản đầu (`59979032`) có CI xanh và bắt 9/9 lỗi cài, nhưng khi thử thêm 18 lỗi cài khác thì **lọt 6**, và lượt tìm ngẫu nhiên có thể xanh khi có lỗi mới. Đã sửa trong chính PR này:

| Chỗ | Bản đầu | Bây giờ |
| --- | --- | --- |
| 18 lỗi cài mới, bộ nhanh | lọt 6: phụ phí sai loại, lượt dán đếm thừa, Esc vẫn ghi, đè ô người khác sửa lúc chờ, giá gửi kèm phụ phí cũ, xóa phụ phí không gửi | bắt đủ; 9 lỗi trong đó (có cả 6 lỗi lọt) đưa vào `dot-bien.js` |
| 10 lỗi cài lần hai, viết sau khi bộ kiểm đã chốt | chưa có | lượt đầu đỏ 8: 6 đúng loại lỗi đã đoán trước, 2 đỏ dưới loại khác; xanh 2. Hai lỗi xanh cài không trúng (một chỗ không được gọi tới, một chỗ trang tự chuyển sang Thử lại); viết lại hai lỗi đó thì bắt được, nhưng là viết sau khi đã thấy kết quả |
| Rút gọn chuỗi có từ hai lỗi cùng kiểu | 7/8 chuỗi trôi sang số khác | 0/8 |
| Một chuỗi có nhiều lỗi | chỉ xét lỗi đầu, lỗi cũ che lỗi mới | xét mọi lỗi |
| Tìm số trong ô đang mở | số cần tìm nằm lọt trong một số dài hơn cũng tính là còn trên màn | so cả số, đúng ô |
| Bộ kiểm hỏng giữa chừng | báo như lỗi web mới | báo riêng, vẫn đỏ |
| Job đêm bị dừng giữa chừng | mất chuỗi | chuỗi gốc lưu trước khi rút gọn, tổng kết luôn được ghi |

Bằng chứng chạy lại được:

| Câu hỏi | Kết quả |
| --- | --- |
| Phát lại có ổn định không | 29 chuỗi × 4 lượt: nhật ký giống từng chữ; vẫn giống khi CPU chậm 4 lần, đổi múi giờ, đổi ngày máy (+4, +40, +400 ngày). Đo trên bản đầu; bản này có test so hai lượt ở mỗi PR và `--lap` |
| Lỗi cài đỏ vì chính nó không | đối chứng chạy cùng 37 chuỗi trên bản chép chưa hỏng: không có lỗi ngoài baseline. Hai chuỗi do lượt tìm tự rút gọn trên bản hỏng: phát lại đỏ trên bản hỏng, sạch trên bản thật |
| Riêng lượt tìm ngẫu nhiên có thấy lỗi cài không | thử 8 lỗi, mỗi lỗi 70 chuỗi cùng seed, so với đối chứng: thấy 7. **Không thấy** lỗi giá chờ gửi kèm phụ phí cũ làm mất khoản phí vừa ghi; lỗi đó chỉ có ca cố định `dung-phi-roi-gia` bắt |
| Lượt tìm có đỏ giả không | 110 chuỗi mỗi hạt 4, 5, 6 trên web hiện nay: không có lỗi mới, bộ kiểm không hỏng lượt nào. Đối chiếu unknown 9, 26 và 14 lượt, không lượt nào được tính là hết lỗi. Hạt 5 và 6 đã dùng để sửa bộ kiểm nên không phải là thử trên chuỗi lạ |
| Trong đó, bao nhiêu việc được làm thật | Hạt 6: trọn 533/557 bước phải bấm, gõ 919/946 số; **hụt** đổi ngày 5/32, Hoàn tác 5/17, dán 5/33, xóa 2/26, gõ liền 7/449. Hạt 5: trọn 514/539 bước phải bấm, gõ 861/902 số; **hụt** đổi ngày 6/39, Hoàn tác 3/18, dán 9/36, gõ liền 7/424. Hạt 4: trọn 522/547 bước phải bấm, gõ 902/920 số. **Hụt:** đổi ngày 15/56, Hoàn tác 4/22, dán 3/26, gõ liền 3/437. Phần hụt chưa được kiểm, "không có lỗi mới" không nói gì về nó |
| Linux | hai file test xanh trong WSL Ubuntu, 149 ca |

Lệnh: `node scripts/kiem-nhap-lieu/dot-bien.js`; `node scripts/kiem-nhap-lieu/chay.js --chuoi 110 --hat 4`; `node scripts/kiem-nhap-lieu/chay.js --lai <file> --lap 5`.

### Sau `2773c3ce`: chín chỗ sai của bộ kiểm, không chỗ nào là lỗi web

CI trên `2773c3ce` đỏ ở "Tìm lỗi nhập liệu" (seed 3008). Lần theo thì ra bộ kiểm chấm sai. Đọc máy trên PR, một phiên Claude khác và lượt review độc lập của Codex tìm thêm các chỗ còn lại:

| Chỗ sai | Ai thấy | Bây giờ |
| --- | --- | --- |
| Tên ô vừa xóa trắng, không có số để kèm, bị chấm là nêu thiếu | CI, seed 3008 | nhận đúng, theo quy tắc ở mục 4; ca `luat-neu-gop-o-vua-xoa` |
| Lượt đối chiếu hỏng trả danh sách rỗng, lỗi mới bị gán cho thẻ cũ | đọc máy trên PR | unknown, mục 4 |
| Hoàn tác hai lần bị chấm là một lần ghi hai lần | đọc máy trên PR | đếm theo số lần bấm; ca `dung-hoan-tac-hai-luot` |
| Bấm hụt giữa lúc gõ dở thì người gõ giả quên số đang gõ, gõ số sau nối vào | phiên Claude khác, seed 4100 | nhớ tới khi con trỏ thật sự rời ô; có test trình duyệt |
| Chuẩn của mô hình lấy con trỏ và số đang hiện từ chính lõi: lõi đổi mọi cú bấm sang dòng khác vẫn xanh 4.000 seed | Codex | tính riêng; 11 lõi sai mà tự nhất quán đều phải đỏ |
| Cài lỗi ngược tính "bắt được" cả khi tiến trình con bị giết hay bộ kiểm hỏng, và không có hạn giờ | Codex | chỉ tính khi con tự chạy xong, thoát 1 vì đúng lỗi nó ghi ra; hạn 5 phút; file cài lỗi luôn được trả lại |
| Lượt tìm nói "không có lỗi mới" mà không nói phần bấm hụt; đếm ra thì Hoàn tác hụt 19/19 lần ở hạt 3 và 16/19 ở hạt 4, vì bộ sinh cho bấm Hoàn tác khi chưa chuyến nào được chuyển | Codex hỏi về số lần hụt | tổng kết in phần phủ thật; bộ sinh chuyển chuyến trước đã, Hoàn tác hụt còn 4/22 |
| Đối chiếu chỉ so tổng số lần hụt: hụt Hoàn tác đổi thành hụt gõ thì tổng vẫn bằng, lỗi mới bị gán cho thẻ cũ | Codex, lượt review `eb1c8c8b` | so từng bước, mục 4; test hoán đổi bước hụt, kể cả hai bước cùng loại |
| Gõ dở một số, bấm lại đúng ô gõ số khác rồi Esc: số đầu bị chấm là mất. Ở ô Khác thì Enter cũng bị | CI trên `7319fc3f`, seed 5030 | là một lần gõ, mục 4; ca `dung-go-lai-roi-esc`, `dung-go-lai-phi-khac` |

Chuẩn tính riêng vừa bật đã thấy một lỗi thật của **mô hình** (mã đặc tả, trang không nạp): bản sổ mới có số người khác đã tới, rồi câu trả lời "đã lưu" cũ hơn tới sau, ô hiện lùi về số của mình. Đã sửa ở `mo-hinh.js`, giữ lại thành lỗi cài `tra-loi-cu-de`. Lõi thật ở chặng 2 phải tránh đúng chỗ này.

Mỗi chỗ sửa đều được phá thử: 36 cách làm hỏng bộ kiểm, đo ở `31c7ef7b` (trả unknown thành danh sách rỗng, nới hay siết quy tắc nêu tên, bỏ hạn giờ, bỏ xem `hong`…) đều làm hai file test đỏ, từ một đối chứng xanh. Con trỏ sai bị canh ở ba lớp, nên phải phá cả ba mới lọt. Phần tách hai tên lỗi phá thêm 12 cách, mỗi cách chỉ chạy đúng bài thử liên quan: cả 12 đỏ đúng lý do đã đoán.

### Hai hạt 5034 và 6024: lỗi web thật, và chỗ bộ kiểm từng gộp nhầm

CI trên `31c7ef7b` đỏ ở seed 6024. Chuỗi đó chạy lại ra y hệt và là **lỗi web thật, cùng gốc v445**: một giá đang ghi, bấm Hoàn tác, dán giá; giá kia bị từ chối vì người khác vừa sửa sổ, nên cả Hoàn tác lẫn lượt dán bị bỏ. Trang chỉ có một chỗ cho câu từ chối, câu của lượt dán đè lên câu của Hoàn tác, người gõ không hề thấy gì về Hoàn tác. Đối chứng: bỏ lượt dán thì câu "Lệnh vừa bấm chưa ghi" hiện ra; bỏ Hoàn tác thì không còn lỗi.

Lần theo thì thấy bản `31c7ef7b` **che đúng kiểu lỗi này**: đổi "người khác sửa" thành "chuyến mới chen vào" thì Hoàn tác vẫn bị bỏ im lặng mà bộ kiểm xếp vào v449, vì hai chuyện khác nhau mang chung tên `SO-CU-DE-MOI`. Bây giờ tách tên theo mục 4 "Báo rồi mất khác chưa từng báo":

| | v449 (câu báo rồi mất) | v445 (màn im) |
| --- | --- | --- |
| Tên lỗi | `SO-CU-BAO-MAT` | `SO-CU-DE-MOI` |
| Chuyện gì | Hoàn tác bị từ chối, câu báo hiện, một giá khác lưu xong thì câu tắt | câu từ chối bị câu của lượt dán đè trước khi ai thấy |
| Vùng | bỏ Hoàn tác thì hết **và** bỏ chuyến mới thì hết | bỏ Hoàn tác, bỏ lượt dán, bỏ người khác sửa: bỏ thứ nào cũng hết |
| File | `v449-hoan-tac` | `v445-hoan-tac` (seed 6024), `v445-hoan-tac-hai-lan` (seed 5034) |

Seed 5034 là bằng chứng thứ hai. Chuỗi đầy đủ bấm Hoàn tác **hai lần**: lần đầu có câu báo rồi mất (v449), lần sau im lặng vì lượt dán (v445). Bản cũ lấy câu của lần đầu đỡ cho lần sau, nên rút gọn trôi từ lỗi này sang lỗi kia. Chuỗi đầy đủ và lỗi phải ra giữ nguyên, chuyển sang đúng thẻ v445; chuỗi ngắn cũ ở lại v449.

Chuỗi đầy đủ của seed 6024 giữ nguyên như CI, còn gặp ba lỗi của v418 (gõ theo hàng); cả bốn khai đủ ở `mongGoc` và so đúng từng lỗi.

**Chưa khai, nên lượt đêm gặp thì vẫn đỏ:** Hoàn tác im lặng khi sổ đổi vì chuyến mới (một test giữ đúng điều này: không được nhận là v449).

### Seed cố định trên PR, tìm mới ban đêm

Trước đây PR sửa bộ kiểm cũng tìm bằng seed mới ở mỗi lần đẩy, nên đỏ vì lỗi có sẵn của web. Người dùng duyệt tách ngày 30/12/2026.

**Chọn seed.** Dải 4000 tới 4109, 110 chuỗi đã kiểm và không có lỗi mới. Lấy seed làm trọn mọi bước, lỗi nào cũng đã có thẻ, không lượt đối chiếu nào unknown, ba lượt phát lại giống từng chữ, và thêm được một kiểu lỗi hay một nhóm thao tác chưa có: ra 20. Công cụ chọn dựa vào cơ chế đoán nên đã gỡ cùng nó; danh sách lỗi của từng seed thì so thẳng, không phụ thuộc cách chọn. Bài thử so đúng từng lỗi, không qua vùng.

**Bỏ 6 trong 20, còn 14.** Năm seed (4002, 4007, 4008, 4017, 4038) vì phát lại không y hệt khi sáu tiến trình cùng chạy, mỗi tiến trình 5 lượt. Seed thứ sáu, 4103, ổn định trên Windows nhưng trên Linux nút Ghi của hộp dán không bấm được nên lượt dán bị hụt (mục 4 "Phát lại"). Một vòng dài hơn (8 lượt) đã bị dừng giữa chừng, không tính là đạt.

**Bộ kiểm sai ở đâu.** Trên Linux, seed 4000 có 1 trong 8 lượt ra kết quả khác. Trang gửi lệnh đọc sổ và lệnh ghi giá gần như cùng lúc, bộ kiểm đánh số theo thứ tự tới, nên bước "trả lệnh thứ hai" có khi trả nhầm lệnh. Nay trang tự gắn số lúc gửi. Một bài thử ép từng loại lệnh tới muộn và đòi nhật ký giống từng chữ; quay về cách cũ thì bài đó đỏ. Sau khi sửa, seed 4000, năm seed đã bỏ và chuỗi đầy đủ của 7075 đều giống nhau 18/18 lượt khi sáu tiến trình cùng chạy. 14 seed cố định chạy lại ở sáu tiến trình, mỗi tiến trình 2 lượt: đúng hết. Cả dải 4000 tới 4109 chạy lại: không lỗi mới, phần phủ và 9 lượt unknown y như trước khi sửa. Năm seed đó vẫn để ngoài.

**Hai lỗi CI tìm ra trên `afe002e9`** (run 52658312449), đều là lỗi web thật, cùng gốc với thẻ đã có:

| | Seed 7051 | Seed 7075 |
| --- | --- | --- |
| Người gõ gặp gì | Chuyển tháng xong, con trỏ mất, giá gõ kế tiếp rơi, giá gõ trước nằm lại, màn im | Hoàn tác bị từ chối và có báo, một giá khác lưu xong thì câu báo mất phần nói về Hoàn tác |
| Thẻ | v405 | v449 |
| Đối chứng | bỏ đổi ngày, hay chọn Giữ ngày cũ: hết lỗi. Bỏ giá gõ trước ở chính chuyến đó: thành `MAT-IM` giá, đúng loại v405 đã khai. Con trỏ ở ô giá trước khi gói tin về, ở `BODY` sau đó, y như v405 | bỏ Hoàn tác, hay bỏ người khác sửa: hết lỗi. Bỏ giá lưu xong sau đó: câu về Hoàn tác còn nguyên |
| Vùng khai thêm | `SO-CU-DE-MOI`, cột giá, bỏ lượt bấm Chuyển thì hết | `SO-CU-BAO-MAT`, cột ngày, bỏ Hoàn tác thì hết **và** bỏ người khác sửa thì hết |
| Phát lại khi máy bận, đo trước khi sửa bộ kiểm | chuỗi ngắn và đầy đủ: 72/72 giống từng chữ | chuỗi ngắn: 72/72. Chuỗi đầy đủ: 69/72, lỗi vẫn y nguyên; sau khi sửa bộ kiểm 18/18 |
| File | `v405-gia-cu`, có chuỗi gốc | `v449-hoan-tac-nguoi-khac`; chuỗi đầy đủ **chưa thể baseline**, chỉ để ở `chuaBaseline` làm bằng chứng, không bài thử nào dựa vào |

Chuỗi đầy đủ của 7075 còn một phụ phí mất im lặng ở chuyến 16. CI rút gọn rồi xếp nó vào v405; hỏi thẳng trên chuỗi đầy đủ thì lượt đối chiếu ra unknown. Chưa lần riêng nên không khai thêm gì.

### Review riêng trên `d1db9c3b` tới `8e328530`

Các phiên Claude khác review chỉ đọc ở checkout riêng, thêm lượt review tự động trên PR. Cùng họ model với bên viết nên có thể mù ở cùng một chỗ; không thay được người hay model khác. Các điểm còn liên quan tới bản hiện tại, đều đã sửa:

| Điểm | Sửa | Chứng cứ đỏ rồi xanh |
| --- | --- | --- |
| Chạy tay để ô seed mặc định thì luôn chạy seed 0, 1, 2… vì GitHub đưa vào chữ `'0'` | so với 0 trước khi dùng | trả về biểu thức cũ thì bài thử workflow đỏ |
| Xóa trắng làm mất số người khác vừa ghi mà tờ giấy im; thấy số đó **sau** khi đã bảo xóa mà vẫn đỡ được; thấy rồi xóa hai lần liền thì báo oan | luật "Xóa trắng cũng là đè" ở mục 4 | tình huống viết tay cho từng chiều, 1 ca trên trang thật, lỗi cài `xoa-de`. Web hôm nay làm đúng: từ chối xóa và nói ra |
| Bài thử workflow để lọt `\|\| true`, bỏ `--ra`, artifact sai chỗ, ghi cứng seed, tắt lịch, `if: false` | đòi đúng nguyên dòng | mọi cách phá đều đỏ |
| Lớp bọc `fetch` mất header của `Request`; lệnh không có số thứ tự thì im | giữ header; thiếu số thì báo bộ kiểm hỏng | chỉ đọc mã, trang hiện không dùng hai cách đó |
| Esc dọn dẹp lúc hết giấy bị tính là người gõ bỏ số, nên giá mất im mà xanh | mục 4 "Esc của bộ kiểm" | `ca/v416-thu-lai`: cách cũ thì đỏ |

### Bỏ cơ chế đoán "lỗi này của thẻ nào"

Trước 30/12/2026, lượt tìm gặp một lỗi thì bỏ thao tác của thẻ cũ ra khỏi chuỗi rồi chạy lại: hết lỗi thì coi là lỗi cũ và không đỏ. Cách này sai từ gốc. Chuỗi không còn Tab là việc của một người khác, nên bộ kiểm phải bịa ra người đó sẽ làm gì thay vào. Bốn lượt review liền tìm ra lỗi mới bị xếp thành lỗi cũ, mỗi lượt sửa lại bịa thêm một chỗ. Hai chỗ cuối, trên `8e328530`:

| Bộ kiểm bịa | Hậu quả |
| --- | --- |
| gõ lại phụ phí ở cuối chuỗi | đè lên số gõ sau ở đúng ô đó |
| tự nhấn Esc để đóng khung phụ phí | bỏ luôn số phụ phí trang chưa nhận |

Bản vá cho cả hai chỗ chạy sạch 330 chuỗi mà vẫn còn 54 lượt đối chiếu chưa kết luận được. Người dùng chọn bỏ cả cơ chế ([`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (6)). Bộ nhanh ở PR chưa từng dùng nó: ca và seed cố định so thẳng với danh sách.

**Không thay bằng cách nhận theo dấu hiệu.** Đo trên bản ghi có sẵn: nhận theo loại lỗi, cột và thao tác có trong chuỗi, không chạy lại, thì 413 trong 423 vi phạm của web hôm nay thành "lỗi cũ", nhưng 53 trong 94 vi phạm do một lỗi cài thêm (`doi-chu-so`) cũng vậy.

Đo trước khi chốt hai lượt, web hôm nay, 300 chuỗi mỗi lượt: đầy đủ có 147 chuỗi vi phạm và 51 chuỗi bấm hụt; sạch không vi phạm, không hụt. Loại bảy thao tác (còn người khác sửa cùng lúc) thì chưa đủ: 3 trong 60 chuỗi vẫn có câu báo nêu gộp.

**Tác giả tự kiểm bản mới, 30/12/2026**, một lượt không sửa mã giữa chừng, ở `449e6f45` (đã gộp `main` tới #1230; các commit sau chỉ gộp #1231, không đụng trang hay bộ kiểm, và sửa tài liệu):

| Việc | Kết quả |
| --- | --- |
| Hai file test | 156/156 trên Windows, 156/156 trên Linux (WSL) |
| Cài lỗi ngược | 25/25 bị bắt đúng loại lỗi |
| Lượt sạch, 300 chuỗi | thoát 0. Không vi phạm, không chuỗi nào hụt; trọn 1294/1294 bước phải bấm, gõ 2307/2307 số |
| Lượt đầy đủ, cùng hạt, 300 chuỗi | thoát 1, đúng như phải thế. 147 chuỗi có vi phạm (425 vi phạm), 19 chuỗi không kết luận được, 134 chuỗi đạt. Lưu 166 chuỗi, đúng bằng 147 + 19. **Hụt** gõ liền 20/1191, đổi ngày 27/130, dán 13/73, Hoàn tác 18/53 |
| Phá thử luật của bộ kiểm | 38/38 cách phá đều bị thấy: 31 cách làm test đỏ, 7 cách làm lượt cài lỗi ngược đỏ. Lượt trước lọt một: không đếm cú hụt ở nút Chuyển; đã sửa rồi chạy lại cả lượt |
| Rút gọn chạy tay một chuỗi đã lưu | 8 bước còn 1, file gốc không đổi |

Lệnh: `node scripts/kiem-nhap-lieu/chay.js --luot sach --chuoi 300 --hat 900`, rồi cùng lệnh với `--luot day-du`. Cùng 166 chuỗi bị lưu như lần đo trước; thêm 2 vi phạm nhờ phép so màn với sổ ở cuối chuỗi.

**Bản `97b38b11` bị review độc lập chặn, đã sửa:**

- Lượt sạch cho qua cả khi web từ chối vô cớ một giá bình thường mà có báo, hoặc lưu xong vẫn đòi Thử lại: thêm hai luật của lượt sạch (mục 4).
- Danh sách không kiểm thiếu hai tình huống: đã thêm, có bài thử so hai lượt.
- Nhiều luật của bộ kiểm phá đi mà không test nào đỏ: thêm 6 lỗi cài ngược và các bài thử.
- Khi sửa mới thấy: phép so màn với sổ ở **cuối** chuỗi chưa từng chạy (bỏ qua 60/60 chuỗi của bộ nhanh), vì ô đánh dấu chọn dòng bị tính là ô đang gõ dở. Nay chạy ở 56/60 chuỗi, 4 chuỗi kia kết thúc lúc còn ô mở hay câu hỏi treo. Số liệu nghiệm thu trước `449e6f45` đều chưa có phép so này.

**Bản `f09a7e5b` bị review độc lập chặn một điểm, đã sửa:** mất mạng một lần, số đã vào sổ, mà dòng Thử lại không tắt và bấm không ăn thua thì chuỗi vẫn "đạt". Vòng dọn cuối bấm đủ 40 lần rồi thôi, không ghi gì. Nay hết vòng mà trang chưa yên là `TREO`. Đo lại đúng phần này, trên trang của `f09a7e5b` và bộ kiểm đã sửa:

| Việc | Kết quả |
| --- | --- |
| Bộ kiểm cũ, trang cài lỗi `ket-thu-lai` | Lọt: bộ nhanh thoát 0, lượt sạch 40 chuỗi (`--hat 1500`) thoát 0 |
| Bộ kiểm mới, cùng trang đó | Bộ nhanh đỏ đúng `TREO`; lượt sạch 40 chuỗi đỏ 5 chuỗi, đều `TREO` |
| Bộ kiểm mới, trang nguyên | Bộ nhanh thoát 0, có cả ca mất mạng rồi Thử lại được; lượt sạch 300 chuỗi (`--hat 900`) thoát 0, không hụt |
| Hai file test, Windows | 156/156 |
| Cài lỗi ngược | 26/26 bị bắt đúng loại lỗi |

Không chạy lại ở bản này: lượt đầy đủ 300 chuỗi, 38 cách phá và lượt WSL trên máy. Số của chúng ở bảng trên là của `449e6f45`. Chỗ sửa chỉ có thể thêm `TREO` vào chuỗi không yên được sau 40 vòng, không đổi luật nào khác.

**Lỗi web mới thấy ở `449e6f45`, chưa có thẻ, để chặng 1:** trang đã hết việc mà ô ngày vẫn báo đang lưu và ô Thành tiền vẫn hiện "…", thêm mười phút của đồng hồ trang vẫn vậy. Ngày trong sổ đúng, chỉ màn sai. Gặp ở seed 900125 và 900247 của lượt đầy đủ (`BAO-SAI`).

**Merge sẽ làm gì:**

- `Deploy hao` **chạy thật, không bỏ qua**: điều kiện bỏ qua chỉ xét thư mục, mà hai file test mới nằm trong `cong-no-web-handoff/preview/`. API bản thử rồi API thật khởi động lại một lần.
- Gói phát hành khác `main` đúng bốn file tài liệu: `docs/decisions.md`, `docs/decisions/nhap-lieu-01.md`, `specs/README.md`, `specs/kiem-nhap-lieu.md`. `scripts/` và `preview/test-*` không vào gói. Không file HTML, JS, CSS hay Python nào đổi nên web cư xử như cũ và tab đang mở không bị nhắc tải lại.
- `nhap-lieu-dem.yml` bắt đầu có lịch 03:10 (GitHub chỉ chạy lịch của nhánh `main`). Job `day-du` sẽ đỏ mỗi đêm nên GitHub gửi email mỗi đêm; không chặn merge, không đụng web.
- Bảng máy chạy nền ở `docs/van-hanh.md` chưa kể tên `nhap-lieu-dem`: bảng đó sinh từ `web/v7_jobs.json`, file có trong gói phát hành, nên PR này không đụng.
- `flaky-nightly.yml` chạy thêm file test trình duyệt mới, mỗi lượt khoảng 80 giây.

**Người review nên soi trước:** `ketQua` ở `ca.js` và vòng lặp của `tim` ở `chay.js` (có đường nào để một vi phạm hay một bước hụt mà không đỏ, không được lưu); `NGOAI_SACH` ở `chuoi.js` (lượt sạch có thật bỏ đúng những gì nó nói); `neuDu`, `goi`, `xet` ở `to-giay.js` (có tha nhầm không); hàm `nguoi` ở `thu-mo-hinh.js` (còn chỗ nào lấy chuẩn từ lõi không); `ketLuan` ở `dot-bien.js`; rồi tự cài vài lỗi chưa có trong `dot-bien.js`.
