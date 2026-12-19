# 10 · Screen Real Estate Audit: Sổ khách

Phase 00B, ngày 19/12/2026, web thật ở bản `36698b90`, chỉ xem. Số đo là **DỮ KIỆN**. Cột "Mục đích" và phần "Lấy lại được gì" là **ĐỀ XUẤT**.

## 1. Kết luận

1. **Ở cửa sổ laptop 1265×560, chưa tới 3 phần 10 màn hình là dữ liệu.** Khoảng trống chiếm 45,5%, nhiều hơn dữ liệu, điều hướng và nút cộng lại.
2. **Nút bấm không phải thứ ăn chỗ.** Toolbar chỉ 2,9%. Bớt nút làm nhẹ đầu, không làm rộng bảng. Chỗ bị mất nằm ở **chiều cao** phía trên bảng và **bề ngang** của cột trống.
3. **Dòng chuyến đầu tiên nằm ở 340px trên 560px.** Sổ đông chuyến chỉ thấy trọn 4 dòng trước khi cuộn.
4. **Khi sổ có việc, dải việc đẩy bảng xuống thêm 56px**, tức mất 1,6 dòng, ở 11/36 sổ. Gom việc vào một vùng là đúng, nhưng nếu vùng đó **luôn chiếm một hàng riêng** thì 26/36 sổ sẽ mất chỗ.
5. **Ẩn cột trống là thứ lấy lại nhiều nhất:** từ 36/36 sổ phải kéo ngang xuống 3/36, ở cả 1280 và 1265.

## 2. Cách đo

- 36 sổ có chuyến trong tháng 12, bốn cỡ màn, tổng 144 lần mở. Đo lúc vừa mở sổ, chưa cuộn.
- Chia màn thành ô 4×4px, hỏi trình duyệt ở mỗi ô đang có gì, rồi xếp vào tám loại. Nền quanh chữ trong cùng một dòng số tính cho dòng đó.
- 1265×560 là khung nhìn của laptop 1280×560 khi có thanh cuộn. 13 sổ có từ 8 chuyến, 23 sổ ít hơn.
- Chỉ ghi tỷ lệ và số đếm. Không lưu ảnh hay chữ của trang.

## 3. Diện tích theo loại

Phần trăm màn hình, trung bình 36 sổ.

| Loại | 1920×1080 | 1280×800 | 1265×560 | 390×844 |
|---|---:|---:|---:|---:|
| **Dữ liệu chính:** chuyến, dòng Cộng, phép cộng tháng, phiếu, nợ hiện tại | **21,1** | **27,3** | **28,8** | **38,3** |
| Tiêu đề cột | 3,1 | 4,1 | 5,8 | 1,9 |
| Ô trống trong bảng | 9,1 | 7,3 | 5,5 | 0 |
| Điều hướng: menu, dải tháng, tên khách | 5,0 | 8,1 | 9,1 | 6,2 |
| Toolbar và nút | 1,0 | 2,0 | 2,9 | 5,4 |
| Thông báo, dải việc | 0,2 | 0,5 | 0,7 | 1,3 |
| Thông tin phụ: nhãn, tiêu đề phiếu | 0,8 | 1,2 | 1,7 | 4,8 |
| **Khoảng trống** | **59,6** | **49,5** | **45,5** | **42,0** |

**Sổ đông và sổ thưa khác nhau nhiều.** Phần lớn khoảng trống ở màn to là vì sổ chỉ có vài chuyến.

| | 1920×1080 | 1280×800 | 1265×560 | 390×844 |
|---|---:|---:|---:|---:|
| Từ 8 chuyến: dữ liệu chính | 38,6 | 43,6 | 35,0 | 51,5 |
| Từ 8 chuyến: khoảng trống | 33,2 | 27,2 | 37,0 | 26,2 |
| Dưới 8 chuyến: dữ liệu chính | 11,3 | 18,1 | 25,3 | 30,9 |
| Dưới 8 chuyến: khoảng trống | 74,6 | 62,1 | 50,3 | 51,0 |

Ở 1265×560, sổ đông chuyến vẫn trống 37%. Trống đó không do thiếu dữ liệu, mà do các khối phía trên bảng.

## 4. Khoảng trống nằm ở đâu

| Chỗ | 1920 | 1280 | 1265 | 390 | Mục đích |
|---|---:|---:|---:|---:|---|
| Dưới bảng | 36,8 | 23,2 | 8,7 | 14,9 | Bình thường: sổ ít chuyến |
| Ô phiếu thu | 8,2 | 8,4 | **11,9** | 3,1 | **Không rõ.** 26/36 sổ tháng này chưa có phiếu |
| Đầu sổ, bên phải số nợ | 4,1 | 5,0 | **7,2** | 5,8 | **Không rõ** |
| Giữa thanh bảng chuyến | 3,2 | 3,6 | 5,2 | 3,3 | Chừa cho công thức khi bấm ô; ngoài lúc đó trống |
| Dải tháng, sau tháng cuối | 2,7 | 2,9 | 4,1 | 0,9 | Chừa cho sổ nhiều tháng |
| Lề giữa các khối | 2,0 | 3,1 | 4,0 | 7,1 | Có: tách khối |
| Trong thẻ tháng | 0,9 | 1,5 | 2,1 | 2,5 | Có: lề |
| Cạnh dải việc | 1,1 | 1,3 | 1,8 | 0,4 | **Không rõ.** Dải rộng hết màn cho một câu ngắn |
| Quanh bảng | 0,6 | 0,5 | 0,5 | 3,9 | Có: lề |

**Ba chỗ không rõ mục đích cộng lại 20,9% màn laptop.** Hai chỗ lớn nhất nằm cạnh nhau theo chiều dọc, đúng phần phía trên bảng.

## 5. Dữ liệu hữu ích thấy ngay

| | 1920×1080 | 1280×800 | 1265×560 | 390×844 |
|---|---:|---:|---:|---:|
| Dòng chuyến đầu tiên ở (px) | 340 | 340 | 340 | 461 |
| … khi sổ có dải việc | 396 | 396 | 396 | tới 541 |
| Phần màn nằm trên dòng đầu, trung bình | 33% | 45% | **64%** | 57% |
| Dòng thấy trọn, sổ từ 8 chuyến: trung vị (ít nhất–nhiều nhất) | 16 (10–19) | 10 (8–13) | **4** (3–6) | 7 (6–7) |
| Sổ thấy hết mọi chuyến không cần cuộn | 33/36 | 25/36 | 21/36 | 23/36 |
| Sổ phải kéo ngang | 0/36 | **36/36** | **36/36** | 0/36 |
| … phần bị khuất, trung vị (px) | – | 220 | 280 | – |
| … nếu ẩn cột trống | – | **3/36** | **3/36** | – |

Ẩn cột trống đưa 16 cột còn 9 ở 29/36 sổ. Ba sổ còn phải kéo: hai sổ có thêm vài cột phí thật, một sổ dùng giá trọn gói vốn đã ẩn cột trống (`phi-model:92`).

## 6. 340px phía trên bảng gồm những gì

Đo ở 1265×560. Điện thoại để so.

| Khối | 1265×560 | Đứng yên khi cuộn | 390×844 |
|---|---:|:-:|---:|
| Đầu sổ: tên khách, nợ hiện tại | 52 | có | 93 |
| Dải tháng | 46 | có | 45 |
| **Khối tháng:** bốn dòng số nợ, phiếu thu | **163** | không | **229** |
| Thanh bảng chuyến | 44 | có | 58 |
| Tiêu đề cột | 35 | có | 36 |
| **Cộng** | **340** | 171 | **461** |

- **Khối tháng chiếm gần nửa.** Chiều cao do bốn dòng số nợ quyết định: 152px, mỗi dòng 38px, cao hơn một dòng chuyến (35px). Khối phiếu khi trống chỉ cần 40px, nên thu gọn khối phiếu **không** làm bảng lên cao hơn.
- **Cuộn rồi vẫn mất 171px**, tức 31% màn laptop, cho bốn dải đứng yên. Còn lại đủ khoảng 11 dòng chuyến.

## 7. Lấy lại được gì

| Việc | Được | Chắc tới đâu |
|---|---|---|
| Ẩn cột trống khi thiếu chỗ (Q4) | 33 sổ hết kéo ngang; bảy cột phí trống không còn chiếm 280px | **DỮ KIỆN**, đã đo bằng con mắt có sẵn |
| Vùng việc nằm vào chỗ trống đầu sổ khi đủ chỗ, bỏ dải riêng | 56px ở 11/36 sổ: thêm 1,6 dòng chuyến | Chiều cao là DỮ KIỆN. Vừa chỗ hay không là **GIẢ THUYẾT**: đầu sổ trống 7,2% màn, câu dài nhất chưa thử |
| Không vẽ khối phiếu khi chưa có phiếu | 0px chiều cao; bớt một tiêu đề và một câu trùng | DỮ KIỆN |
| Thanh bảng chuyến còn ba nút | 0px chiều cao; trống thêm bề ngang cho công thức | DỮ KIỆN |
| Thanh bảng chuyến và dải tháng chung một hàng | 44px: thêm 1,3 dòng, và cuộn rồi vẫn được | **GIẢ THUYẾT.** Chỉ nghĩ tới sau khi thanh còn ba nút. Thuộc về thiết kế, chưa đề xuất |
| Bỏ dòng "Khách trả 0" hoặc "Nợ đầu tháng 0" ở cửa sổ thấp | 38px ở 17/36 sổ, 76px ở 11/36 sổ | Chiều cao là DỮ KIỆN. **Không khuyến nghị:** phép cộng lúc ba dòng lúc bốn dòng khó đọc, và cách ghi số 0 vừa chốt 19/12 ([SO-DOI-SOAT-01](../../docs/decisions/so-doi-soat-01.md)) |

**Điều cần nhớ khi thiết kế:** tinh giản nút không tự cho thêm dòng dữ liệu. Muốn thấy nhiều chuyến hơn ở laptop phải giảm **số hàng** phía trên bảng, không phải giảm số nút trong một hàng.

## 8. Điện thoại

- Bảng không kéo ngang và không có ô trống, nên tỷ lệ dữ liệu cao nhất: 38,3%.
- Dòng đầu ở 461px vì đầu sổ xuống hai hàng và khối tháng cao 229px.
- Toolbar chiếm 5,4%, gần gấp đôi laptop, vì nút chạm to 40–44px. Ở đây có Ghi phiếu thu, Bảng giá, Làm mới, Debit note. Bảng giá đứng sẵn trên điện thoại ở cả 259 sổ trong khi 5 sổ có bảng giá.

## 9. Giới hạn

- Đo tháng 12, mùa thấp: trung vị 4 chuyến một sổ. Mùa cao một tháng có thể tới 220 chuyến, khi đó "dưới bảng" gần bằng 0 và chiều cao phía trên bảng càng đáng kể.
- Chỉ đo lúc vừa mở sổ. Không biết người dùng cuộn tới đâu và dùng cửa sổ cỡ nào (Q12).
- Cỡ 1920 và 1280 đo khi trình duyệt ẩn thanh cuộn, rộng hơn cửa sổ thật khoảng 15px. Cỡ 1265 đã trừ thanh cuộn.
