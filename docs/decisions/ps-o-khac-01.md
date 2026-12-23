# PS-O-KHAC-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Thay cách đặt của [PS-TAI-HANG-01](ps-tai-hang-01.md): phụ phí phát sinh cần xem **nằm ngay trong ô Khác** của chuyến, không chen hàng chữ dưới chuyến.

1. Ô Khác của chuyến có một **nhãn cam viền đứt**: số chênh ("+315.789"), chữ bảng chi phí ghi khi là số lẻ ("315789.5 ?"), hoặc chữ ngắn ("Health ?", "loại ?", "chờ tách"). Một chuyến nhiều câu thì nhãn ghi thêm số câu. Ô đã có số thì nhãn nằm dòng trên, số dòng dưới.
2. Bấm nhãn mở **hộp nhỏ cạnh ô** (bấm nhãn không mở chi tiết phụ phí của ô). Hộp ghi ba số đặt thẳng hàng: **Bảng chi phí ghi**, **Sổ khách đang tính**, **Chênh**; hoặc một câu ngắn khi không có số. Hai nút ngang nhau: "Không tính khách" (hoặc "Sổ khách đúng", "Số đúng, bỏ qua"…) và "Tính khách…". Nút "Tính khách…" chỉ hiện cách làm (ghi trên tab khách ở Sheet), vì web không cộng tiền theo bảng chi phí; khoản theo loại (Health cert, Kiểm định, chia loại) thì nút mở thẳng chi tiết phụ phí của chuyến.
3. Cùng một khoản chia cho nhiều cont: hộp có ô tick "Trả lời luôn cho … (cùng khoản)", tick sẵn; bỏ tick thì chỉ trả lời chuyến đang mở.
4. Chữ trên màn gọi là **phụ phí phát sinh** và **bảng chi phí**; bỏ "PS", "hết báo", "cùng khoản với".
5. Thanh việc: "n cont có phụ phí phát sinh cần xem · **Đến cont tiếp**" mở đúng tháng, cuộn tới chuyến và mở hộp. Dòng không gắn được chuyến nào vẫn mở bằng nút Xem.
6. GET sổ thêm `ps_field`, `ps_value` cho dòng gõ sai/số lẻ để hộp ghi đúng ô và chữ bảng chi phí ghi.

Không đổi: luật "không tính" của [PS-HOI-01](ps-hoi-01.md) (chỉ ghi Lịch sử, không đổi tiền, bảng chi phí đổi thì hỏi lại), lệnh ghi, luật tiền. Điện thoại không có ô Khác nên chỉ hiện số đếm.

### Sửa đổi 17/12/2026: dấu góc thay nhãn cam

Thay cách hiện ở mục 1, 2, 3 và 5. Mục 4 và 6, lệnh ghi và luật tiền không đổi.

1. Ô Khác **không chứa nhãn**: góc trên bên phải có dấu tam giác cam như ghi chú của Google Sheets, số trong ô vẫn là số sổ đang tính (trống thì "–"), nên cột giữ bề rộng và cộng ra đúng dòng Cộng. Dòng không tô nền vàng.
2. Rê chuột hoặc Tab tới ô: chú thích hai dòng, ví dụ "Chưa tính khách (số tiền) đ / Bấm để trả lời". Nhiều câu thì ghi số câu. Nhãn đọc màn hình có cùng câu và số cont.
3. Bấm ô mở hộp trả lời. Hộp ghi **Bảng chi phí ghi**; khi lệch thêm **Sổ khách đang tính** và "Sổ khách tính thiếu/thừa"; thêm **Thành tiền nếu tính** (hoặc nếu sửa) trước → sau, chỉ khi Thành tiền của dòng đúng bằng đơn giá cộng phụ phí đang tính, còn lại không đoán. Nút chính ("Tính khách…", "Sửa theo bảng…", "Nhập giá…", "Chia lại…") mở thẳng Chi tiết phụ phí của chuyến; nút kia ("Không tính", "Giữ như sổ"…) ghi câu trả lời. Con trỏ vào nút chính khi hộp mở: nút đó chưa ghi gì, Enter thừa không trả lời hộ.
4. Cùng khoản nhiều cont: ô tick "Trả lời luôn cho n cont cùng khoản", tick sẵn; nút ghi số cont sẽ trả lời ("Không tính 2 cont") và đổi theo tick.
5. Thanh việc có dấu góc nhỏ làm chú giải và nút **Xem danh sách** (khi từ hai cont): bảng mọi câu của sổ, kể cả tháng khác, trả lời từng dòng tại chỗ. Trả lời xong danh sách còn mở, con trỏ sang dòng kế chứ không vào nút; hết câu thì tự đóng. "Đến cont tiếp" giữ như cũ.
6. Màn thấp mà dòng nằm giữa thì hộp mở sang trái ô, không cắt mất hàng nút. Điện thoại vẫn chỉ xem: không có dấu góc, không có danh sách.

### Sửa đổi 19/12/2026: tiêu điểm vào hộp

Hộp vừa mở (bấm ô, "Đến cont", hay từ Việc cần làm) thì tiêu điểm ở chính hộp, không ở nút chính nữa; Enter, phím cách không bấm nút nào ([SO-DOI-SOAT-01](so-doi-soat-01.md) mục 5).

### Sửa đổi lượt hai 19/12/2026: hộp ở kiểu Đối soát, khác loại mà tổng đúng

- Đối soát không hiện ô Khác nên hộp bám vào nhãn cạnh Thành tiền, không chuyển sang Chi tiết nữa. Đóng hộp thì tiêu điểm về nhãn (ở Chi tiết: về dấu góc). Đóng hộp không phải là trả lời: không gửi lệnh nào.
- Loại phụ phí ghi khác bảng chi phí nhưng tổng bằng nhau: chú thích, hộp và khung điện thoại nói "tổng tiền bằng nhau", không đưa số ra như còn thiếu tiền.

### Sửa đổi lượt hai 17/12/2026: số chưa tính khách hiện thẳng, chữ nhạt

Sổ chưa có phụ phí nào ở chuyến đó mà bảng chi phí có đúng một khoản rõ số tiền: ô Khác ghi luôn số đó bằng chữ nhạt, thay dấu "–" ở mục 1 trên. Dấu góc, chú thích và hộp trả lời giữ nguyên.

- Số nhạt chưa tính khách: không vào Thành tiền, không vào dòng Cộng, không theo khi chép dòng.
- Ô đã có số của sổ thì giữ số đó; phần lệch xem ở chú thích và hộp.
- Nhiều câu trong một ô, số lẻ hoặc chưa có giá thì vẫn "–" kèm dấu góc: không có một số chắc chắn để hiện.

## Ngày / nguồn

13/11/2026, chat. Sau khi PS-TAI-HANG-01 lên `hao`, người dùng gửi ảnh hàng hỏi và nói "thiết kế và ghi chú như hiện tại thì sẽ không người dùng nào hiểu, không trực quan và không hợp lý". Claude nêu ba chỗ khó hiểu (chữ của máy, số không nằm ở cột tiền nào, chỉ có nút "Không thu"), người dùng chọn tên "Phụ phí phát sinh" và xin mockup trên canvas; Claude vẽ bốn khung (bây giờ, bảng so sánh riêng, số trong ô Khác, sang Việc cần làm), người dùng chọn "B · Trong ô Khác".

Sửa đổi 17/12/2026, chat: người dùng gửi ảnh ô Khác có nhãn bị cắt và "+ thêm" chen cạnh; chê bản vẽ nhãn mới "làm cái cột bị phình to ra", muốn rê hoặc bấm mới hiện, rồi hỏi ngành làm thế nào. Claude tra tài liệu: Google Sheets và Excel đánh dấu góc ô có ghi chú; IBM Sterling để dấu trong ô và chữ khi rê; Carbon và NN/g khuyên không để thông tin cần hành động chỉ nằm trong chú thích rê chuột, nên có thêm hộp khi bấm và danh sách. Người dùng xem bản vẽ ba cách và chọn "Dùng dấu góc".

Sửa đổi lượt hai 19/12/2026, chat: audit người dùng gửi (mục SK01, SK02), nguồn và phạm vi ở [SO-DOI-SOAT-01](so-doi-soat-01.md).

Sửa đổi lượt hai 17/12/2026, chat: người dùng xem bản bấm thử, gửi ảnh chú thích của một ô: "mấy cái đề xuất như thế này thì nên hiện số trực tiếp lên nhưng làm mờ để người dùng biết".

## Hiệu lực và giới hạn

**Cập nhật 23/12/2026:** nút "Xem danh sách" ở mục 5 nay là câu "n cont có phụ phí cần xem", hiện khi bấm "Cần xử lý (n)" ([`SO-KHACH-MOT-TO-01`](so-khach-mot-to-01.md)).

ĐÃ CHỐT theo lựa chọn của người dùng. Thay PS-TAI-HANG-01 mục 1–4. Chỉ đổi giao diện trang live và thêm hai trường đọc ở GET sổ; không đổi DB hay luật tiền. Sửa đổi 17/12/2026 ĐÃ CHỐT, thay nhãn cam và hộp ba số của bản 13/11/2026. CÒN MỞ: người dùng tự đi hết luồng trên `hao`; các khung Giá/Phiếu thu từ Sheet chưa đổi.
