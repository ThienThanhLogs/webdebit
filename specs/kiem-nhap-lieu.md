# Toàn vẹn nhập liệu Sổ khách: kiến trúc và bộ kiểm

Trạng thái: hướng kiến trúc và chặng 0 ĐÃ CHỐT (người dùng, 29/12/2026, [`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md)). Chặng 1 tới 6 là ĐỀ XUẤT, giao từng chặng một.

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
| I2 | Số đã gõ thì đã lưu, đang chờ, được nêu là chưa lưu, hoặc do người gõ tự bỏ. Không có trường hợp thứ năm | `MAT-IM`, `NEU-THIEU`, `XOA-LA` |
| I3 | Câu trả lời cũ không đè số mới | `SO-CU-DE-MOI`, `MAN-LUI` |
| I4 | Màn không báo sai kết quả, cả hai chiều | `BAO-SAI`, `MAN-KHAC-SO`, `BAO-ROI-MAT` |
| I5 | Người khác đã đổi số mà màn chưa hiện thì không tự đè | `DE-NGUOI-KHAC` |
| I6 | Một lần gõ tối đa một lần ghi | `GHI-HAI-LAN` |
| I7 | ĐỀ XUẤT: một ô bị xung đột không làm rơi các ô khác | chỉ kiểm ở mô hình |

"Màn đã hiện" ở I5 là số đang ở ô đó lúc gõ chữ số đầu. Trang đã vẽ số mới ra rồi thì gõ đè là quyền của người gõ, dù họ đang nhìn giấy.

I7 trái luật hiện hành [`HANG-DOI-GIU-SO-01`](../docs/decisions/hang-doi-giu-so-01.md) (4): sổ vừa đổi thì cả hàng đợi dừng. Chưa ai đổi luật đó, nên trên web bộ kiểm chỉ đếm, không làm đỏ.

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
| Bộ sinh, rút gọn | `chuoi.js` | Seed ra chuỗi; bỏ dần từng bước tới khi không bỏ được nữa mà lỗi vẫn còn |
| Lỗi đã biết | `ca/*.json`, `ca.js` | Mỗi file một lỗi hoặc một việc phải giữ đúng |
| Bộ nhanh | `nhanh.js` | Phần chạy mỗi PR |
| Tìm và phát lại | `chay.js` | Dòng lệnh |
| Cài lỗi ngược | `dot-bien.js` | Chép web ra thư mục tạm, làm hỏng từng chỗ, đòi bộ nhanh đỏ đúng lý do |
| Mô hình lõi | `mo-hinh.js`, `thu-mo-hinh.js` | Kiểm các luật ở mục 3 trước khi có mã thật |

**Phát lại.** Một chuỗi là JSON tự đủ: sổ ban đầu, nhịp gõ, từng bước, thứ tự và số phận từng lệnh mạng. Seed chỉ để sinh; đổi bộ sinh thì seed cũ ra chuỗi khác, nên luôn lưu cả chuỗi. Chính xác theo thứ tự sự kiện, không theo mili giây. Phông Linux rộng hơn Windows nên câu báo có thể thêm dòng và che nút: chuỗi từ CI không ra ở PC thì phát lại trong WSL.

**Baseline.** `mong` là đúng các lỗi ca đó phải ra hôm nay. Thừa một lỗi là đỏ; thiếu một lỗi cũng đỏ, để người sửa phải ghi nhận bằng cách đặt `mong` và `vung` về `[]`. Từ đó ca ấy canh lỗi không quay lại.

**Vùng.** Lượt tìm ngẫu nhiên gặp lại lỗi cũ thì nhận ra nhờ `vung`: đúng loại lỗi, đúng cột, và **bỏ riêng thao tác của lỗi đó ra khỏi chuỗi thì lỗi hết**. Trong vùng thì chỉ đếm; ngoài vùng thì rút gọn, lưu chuỗi và đỏ. Nghĩa là lượt tìm **chưa canh được** một lỗi mới cùng loại, cùng cột, cùng thao tác với lỗi cũ. Sửa xong một lỗi là vùng của nó mất, phần đó tự được canh.

## 5. Chạy

| Muốn | Lệnh |
| --- | --- |
| Như mỗi PR | `node --test cong-no-web-handoff/preview/test-nhap-lieu-kiem.js cong-no-web-handoff/preview/test-nhap-lieu-browser.js` |
| Tìm lỗi mới 10 phút | `node scripts/kiem-nhap-lieu/chay.js --phut 10 --hat 7 --ra <thư mục tạm>` |
| Phát lại một lỗi, kể từng bước | `node scripts/kiem-nhap-lieu/chay.js --lai scripts/kiem-nhap-lieu/ca/v417.json` |
| Cài lỗi ngược | `node scripts/kiem-nhap-lieu/dot-bien.js` |

Khi đỏ:

- **"lỗi mới"**: phát lại, đọc nhật ký. Web sai thì sửa web, hoặc lập thẻ rồi thêm file vào `ca/`. Bộ kiểm chấm sai thì sửa `to-giay.js` kèm tình huống viết tay ở `test-nhap-lieu-kiem.js`, rồi chạy lại `dot-bien.js`. Không xóa phép kiểm, không nới vùng cho xanh.
- **"bấm hụt"**: chỗ định bấm bị che, đang tắt hoặc không còn, nên số của lượt đó chưa hề được gõ. Xem màn trước, không sửa `mong`.
- **"không còn lỗi"**: web vừa hết một lỗi đã biết. Đặt `mong`, `vung` của ca đó về `[]`.
- **"KHÔNG CÀI ĐƯỢC"**: mã web ở chỗ cài lỗi đã đổi. Tìm chỗ mới tương ứng trong `dot-bien.js`.

## 6. CI

| Bộ | Khi nào | Gồm | Đo trên PC, 29/12/2026 |
| --- | --- | --- | --- |
| Nhanh | Mỗi PR, trong `test.yml` | 4.000 chuỗi mô hình, 15 lỗi cài vào mô hình, tình huống viết tay của tờ giấy; 17 ca và 8 chuỗi trộn trên trình duyệt | dưới 1 giây + 22 giây |
| Đêm | 03:10 mỗi đêm, chạy tay, và PR sửa chính bộ kiểm (`nhap-lieu-dem.yml`) | Cài 9 lỗi ngược; tìm lỗi mới 15 phút bằng seed mới | 50 giây + 15 phút, khoảng 25 chuỗi mỗi phút |

Bộ nhanh không tìm lỗi mới bằng seed ngẫu nhiên: PR sửa một chữ mà đỏ vì xui seed thì không ai tin nó nữa. Cài lỗi ngược không chạy ở mỗi PR: nó kiểm bộ kiểm, và bộ kiểm hiếm khi đổi. Bộ đêm không thuộc `ci-ok`.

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
| Xóa trắng phụ phí, hộp hỏi | Nhanh | I1, I2 (v416) |
| Dán một cột giá | Nhanh | I3 (v415), I2 khi còn lệnh chưa rõ kết quả (`moi-3`), I4 khi sổ vừa đổi (`moi-6`) |
| Gõ sửa cùng một ô | Nhanh | không |
| Bấm chuột rời ô, Esc | Nhanh | không |
| Đổi ngày, chuyển tháng | Nhanh | I2 (v405), I2 khi đang ghi giá vừa dán (`moi-2`) hay còn lệnh chưa rõ kết quả (`moi-4`), I3 khi đổi hai lần liền (`moi-5`), I4 (`moi-6`) |
| Hoàn tác chuyển tháng | Nhanh | I5 (v384) |
| Người khác sửa cùng lúc | Nhanh | I2 nêu thiếu (`moi-1`, xem dưới) |
| Mất mạng trước, sau khi ghi; máy chủ bận; trả lời đảo thứ tự | Nhanh | không |
| Giá lạ đứng chờ ở ô ("?") | Chưa | có test riêng của [đơn giá lạ](v7-gia-la-cho-o.md), chưa ghép với các thao tác khác |
| Phiếu thu, cấn trừ, điều chỉnh tháng, ghi chú, ô chữ | Chưa | |
| Khung Chi tiết phụ phí, dán phụ phí, Hoàn tác khoản phí | Chưa | |
| Hai cửa sổ thật, màn điện thoại, bộ gõ tiếng Việt | Chưa | |
| Máy chủ thật, PostgreSQL | Chưa | máy chủ ở đây là bản giả của bộ test Sổ khách |

Thẻ đã biết:

| Tình trạng | Thẻ |
| --- | --- |
| Có chuỗi phát lại trong `ca/` | v384, v403, v405, v415, v416, v417, v418, v425 |
| Luật cũ yếu hơn I2, không phải web chạy sai | `moi-1`: sổ vừa đổi thì các số đang chờ bị bỏ, câu báo nêu ba ô rồi đếm "và 2 ô khác", đúng [`HANG-DOI-GIU-SO-01`](../docs/decisions/hang-doi-giu-so-01.md) (4), (5) |
| Bộ kiểm tự tìm ra, chưa có thẻ | `moi-2`: đang ghi giá vừa dán mà bấm Chuyển ngày thì ngày mới bị bỏ. `moi-3`: dán giá lúc còn lệnh chưa rõ kết quả thì lượt dán bị trả lại, bấm Thử lại xong là câu báo mất. `moi-4`: như `moi-3` nhưng là bấm Chuyển ngày. Ba lỗi này cùng một gốc: `whenReady` ở `so-khach-v7-api.js` từ chối bằng một câu thoáng qua, câu kế tiếp đè lên. `moi-5`: đổi ngày một chuyến sang tháng khác, bấm Chuyển, đổi tiếp ngày khác ở đúng ô đó khi lệnh trước chưa xong thì lần đổi sau bị bỏ, sổ giữ ngày trước (ô khóa mà không báo). `moi-6`: câu "chưa ghi" của lượt dán hay của ngày mất khi một giá khác lưu xong, cùng kiểu v403 |
| Chưa tái hiện | v406 |
| Chưa có chuỗi trong bộ này | v338, v346, v351, v367, v377, v404, v419, v428, v429, v431 |
| Ngoài phạm vi (bot) | v420, v423, v430 |

Lỗi cài ngược, đều bị bộ nhanh bắt đúng lý do: sai ô, mất số (hai cách), ghi đè số đang gõ, phản hồi cũ, báo lưu sai (hai chiều), đè số người khác, ghi hai lần. Trang chặn việc vẽ đè lúc đang gõ ở hai chỗ; phá một chỗ thì trang vẫn đúng, nên lỗi cài phá cả hai.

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
| 0 | Bộ kiểm và tài liệu này | Đang làm |
| 1 | Chặn thiệt hại trên mã cũ: v416, v418, v425, `moi-2` tới `moi-5`; phụ phí lạ thì hỏi | Chờ giao |
| 2 | Lõi chạy bóng: nhận sự kiện, so kết quả, không ghi | |
| 3 | Đơn giá và cột phí riêng chạy qua lõi, có công tắc | |
| 4 | Ô Khác, dán, xóa, Hoàn tác, chuyển tháng (v384, v403, v405, v415) | |
| 5 | Máy chủ nhận "số đã thấy" | |
| 6 | Gỡ đường cũ, bật chốt ở mục 8 | |

Không bật đường nhập mới trong kỳ chốt tháng 12 (tới khoảng 12/1/2027).

**Sang chặng 1 khi:**

- [ ] PR chặng 0 xanh trên cả hai máy của CI và được duyệt merge.
- [ ] Lượt đêm chạy ba đêm liền không có lỗi mới, hoặc lỗi mới đã có thẻ và file trong `ca/`.
- [ ] `dot-bien.js` bắt đủ mọi lỗi cài trên runner Linux.
- [ ] Người dùng chọn câu 2 ở mục 10 (chặng 1 sửa đúng chỗ đó).

## 10. CÒN MỞ, chờ người dùng chọn

1. Chuyến mới chen vào giữa lúc gõ: dừng và nêu ra (khuyên chọn), hay cứ gõ theo thứ tự trên màn. Cần trước chặng 3.
2. Gõ theo hàng ở sổ chỉ có cột Khác: Enter về ô giá chuyến sau như Excel (khuyên chọn), hay giữ như nay. Cần trước chặng 1. Giới hạn hiện tại ghi ở [đơn giá lạ](v7-gia-la-cho-o.md#giới-hạn).
3. Một ô xung đột thì các ô khác vẫn ghi (I7, khuyên chọn), hay dừng hết như `HANG-DOI-GIU-SO-01` (4). Cần trước chặng 5.

## 11. Giới hạn

- Bộ kiểm chứng minh có lỗi, không chứng minh hết lỗi. Nó chỉ thấy các thao tác ở mục 7.
- Mô hình chứng minh các luật ở mục 3 đủ giữ bất biến, không chứng minh mã web.
- Bên trong vùng của lỗi đã biết, lượt tìm chưa phân biệt được lỗi mới (mục 4).
- Mỗi chuỗi chỉ xét lỗi đầu tiên, vì lỗi đầu thường kéo theo các lỗi sau.
- Máy chủ giả có thể khác máy chủ thật. Chặng 5 cần thêm test PostgreSQL.
