# NHAP-LIEU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Nhập liệu Sổ khách được sửa tận gốc bằng kiến trúc, không vá từng thẻ. Thiết kế, bất biến, các chặng ở [spec](../../specs/kiem-nhap-lieu.md).

1. **Một lõi nhập liệu thuần** giữ con trỏ, số đang gõ, hàng đợi và kết quả từng số; thay dần từng cột sau công tắc. **Máy chủ so "số đã thấy"** của đúng ô đó trước khi ghi.
2. **Làm theo bảy chặng, giao từng chặng một.** Đã giao chặng 0 (29/12/2026: bộ kiểm và tài liệu, không sửa mã sản phẩm) và chặng 1 (30/12/2026, điểm 7). Chặng 2 tới 6 giao ngày 1/1/2027 (điểm 10).
3. **Lỗi đã biết có baseline rõ.** Lỗi mới làm đỏ; lỗi cũ hết thì cũng đỏ tới khi có người ghi nhận. Không bỏ phép kiểm hay bỏ qua ca để lấy xanh.
4. **Bộ nhanh chạy mỗi PR, bộ sâu chạy đêm.**
5. **PR chạy tình huống và seed cố định; seed mới chỉ ở lượt đêm và chạy tay, báo riêng** (30/12/2026). Lỗi mới ở lượt đêm vẫn đỏ. Ca phát lại không ổn định thì ghi chưa thể baseline.
6. **Lượt ngẫu nhiên không tự gán nguyên nhân** (30/12/2026). Bỏ cơ chế sửa chuỗi rồi chạy lại để đoán "lỗi này của thẻ nào". Mọi vi phạm được lưu và báo đỏ là "chưa nhận diện", dù giống lỗi đã biết; chuỗi chưa kiểm đủ là "không kết luận được", cũng không báo đạt. Khớp baseline chỉ có ở đúng ca và seed đã khai. Đêm có hai lượt: đầy đủ, chấp nhận đỏ tới khi web hết lỗi; và sạch, luôn ghi rõ mọi thao tác và tình huống không kiểm. Ở lượt sạch, từ chối một số mà không có lý do cũng là vi phạm, dù màn có báo.
7. **Chặng 1 viết mã ngay, không chờ ba đêm sạch** (30/12/2026). Ba đêm đó **chưa có**: đây là bỏ điều kiện, không phải đã đạt. Chỉ bỏ cho việc viết mã
   chặng 1; review độc lập, CI xanh và quyền merge, deploy giữ như cũ. Chặng 1 chia đợt; đợt B (v445, v446, v447) làm trước.
8. **Gõ theo hàng ở sổ chỉ có cột Khác:** Enter ở phụ phí sang ô giá chuyến kế **sau khi khoản phí đã được nhận**. Phí bị từ chối hay còn phải xác nhận thì giữ số
   lại và nói rõ, chưa đi tiếp (30/12/2026). Phạm vi đúng sổ chỉ có cột Khác; gõ xuống theo cột ở các cột khác không đổi. Có mã ở nhánh PR 1241, chưa merge, chưa lên web.
9. **Việc cũ xong muộn không lấy con trỏ.** Câu trả lời của máy chủ hay của người dùng chỉ được đưa con trỏ về chỗ của nó khi con trỏ không đứng ở đâu
   khác (30/12/2026). Áp cho xóa trắng phụ phí ([`PHI-ROI-O-01`](phi-roi-o-01.md) (2)), nút Giữ chuyến, ghi chú bị từ chối. Chữ ghi chú được giữ lại; ô đã có ghi chú khác thì khung nêu cả hai, bấm ra ngoài không
   ghi đè. Từ 31/12/2026 áp cả cho số phụ phí làm Thành tiền của dòng sổ gốc tính lại ([`PHI-ROI-O-01`](phi-roi-o-01.md) (3), thẻ v458).
10. **Giao cả chặng 1 tới 6, thay mốc chờ bằng cổng bằng chứng** (1/1/2027). Thay điểm 2 ở chỗ "giao từng chặng một" và bỏ mốc "không bật đường nhập mới tới khoảng
    12/1/2027". Mỗi phần chỉ lên web khi đủ: CI xanh và review độc lập trên cùng SHA cuối, thử trên bản staging đúng gói, đã tập lùi bản. Máy chủ và màn được làm
    song song sau khi chốt [giao thức](../../specs/so-khach-loi-nhap.md). Lỗi còn lại của chặng 1 được sửa thẳng ở lõi mới nếu có ca canh. Trước đó chưa ai duyệt việc này:
    điểm 2 và điểm 7 đúng ở thời điểm ghi.

11. **Chuyến thêm, xóa, đổi thứ tự làm ô kế không còn chắc chắn thì dừng** (1/1/2027). Không tự đưa con trỏ đi, giữ nguyên số vừa gõ ở trạng thái "Chưa vào ô nào",
    không gửi lệnh ghi; nhân viên chọn đúng ô rồi đi tiếp, không gõ lại. Số **đã bắt đầu gõ** ở một ô có mã thì bám đúng ô đó, không dừng chỉ vì bảng vẽ lại hay máy
    chủ trả lời. Cách xét từng trường hợp ở [giao thức, mục 6](../../specs/so-khach-loi-nhap.md#6-chuyến-thêm-xóa-đổi-thứ-tự-lúc-đang-gõ). Có mã ở nhánh PR 1241, chưa merge, chưa lên web.

12. **Một ô xung đột chỉ chặn ô đó** (1/1/2027). Ô độc lập khác vẫn lưu tiếp. **Thay quy tắc dừng cả hàng đợi** ở [`HANG-DOI-GIU-SO-01`](hang-doi-giu-so-01.md) (4)
    cho số gõ vào ô.
    - Ô xung đột giữ số mình vừa nhập, hiện số hiện tại của đồng nghiệp, báo rõ chưa lưu. Không tự ghi đè, không tự gửi lại. Chọn ghi số của mình thì máy chủ vẫn
      kiểm lại giá trị hiện tại.
    - **Không chắc ô đích, hoặc chuyến đã bị xóa hay chuyển đi, là trường hợp khác:** giữ mọi thao tác bị ảnh hưởng để người dùng xác nhận.
    - **Mất quyền hay khóa tháng** thì dừng đúng phạm vi đó.
    - Phải có test hai client: ô xung đột không bị ghi đè; ô độc lập lưu đúng một lần; phản hồi muộn không làm mất số, không xóa cảnh báo.

    Cách xét ở [giao thức, mục 10](../../specs/so-khach-loi-nhap.md#10-bị-từ-chối-thì-dừng-tới-đâu). Máy chủ có mã ở PR 1240, trang ở nhánh PR 1241; cả hai chưa merge, chưa lên web. Web đang chạy vẫn theo quy
    tắc cũ tới khi chặng 3 lên web.

## Ngày / nguồn

29/12/2026, người dùng, chat: "Mình duyệt hướng kiến trúc và cho phép triển khai chặng 0." và "Chưa tự merge, deploy hoặc triển khai chặng tiếp theo." Hướng do Claude đề xuất sau điều tra cùng ngày; người dùng đặt mục tiêu "loại bỏ cả một lớp lỗi nhập liệu trong tương lai, không chỉ làm xanh 19 thẻ lỗi hiện tại".

Điểm 5: 30/12/2026, chủ dự án duyệt, Codex chuyển lời: "mỗi PR chạy bộ tình huống và seed cố định kiểm regression; ban đêm khám phá seed mới và báo riêng".

Điểm 6: 30/12/2026, chủ dự án, chat: "Đồng ý hướng bỏ cơ chế tự quy lỗi bằng cách biến đổi chuỗi. Chưa duyệt thu hẹp cảnh báo đêm", rồi "Duyệt triển khai thiết kế này trong PR 1227". So hai phiên bản web trên cùng chuỗi để thành bước tùy chọn sau chặng 0, chưa làm.

Điểm 7: 30/12/2026, người dùng, chat: "mình nghĩ là triển khai hết đi, ko chờ dc nữa". Codex điều phối chuyển lời và làm rõ phạm vi: làm chặng 1, bỏ điều kiện ba
đêm, không phải chặng 2 tới 6, chưa merge hay deploy.

Điểm 8: 30/12/2026, người dùng chọn, Codex điều phối chuyển lời, không phải nguyên văn.

Điểm 9: 30/12/2026, người dùng, chat: "Phản hồi máy chủ tới muộn không được kéo con trỏ khỏi nơi đang gõ." và "nếu cùng cơ chế giành con trỏ thì sửa chung".

Điểm 10: 1/1/2027, người dùng, bản giao việc bằng văn bản: "Tôi đồng ý thay mốc chờ cứng 12/01 và điều kiện đợi đủ số đêm bằng các cổng bằng chứng trong kế hoạch. Cho
backend chuẩn bị song song UI sau khi thống nhất contract; review chạy song song CI trên frozen SHA." Không gồm quyền ghi dữ liệu thật; merge và deploy theo quyền hiện hành.

Điểm 11: 1/1/2027, người dùng, chat: "Chọn A. Khi thêm/xóa/đổi thứ tự chuyến khiến ô đích tiếp theo không còn chắc chắn, dừng điều hướng tự động, giữ nguyên số vừa gõ ở
trạng thái “Chưa vào ô nào”, không gửi lệnh ghi." và "Số đã bắt đầu gõ ở ô có ID xác định phải tiếp tục bám đúng ô đó".

Điểm 12: 1/1/2027, người dùng, chat: "Chọn A. Xung đột giá trị ở một ô chỉ chặn ô đó; các ô độc lập tiếp tục lưu." và "Ghi đây là quyết định thay thế quy tắc dừng cả
hàng đợi trước đó." Câu hỏi đưa ra kèm bản bấm thử hai cách.

## Hiệu lực và giới hạn

- Đợt B: đã merge, đã triển khai 30/12/2026 (PR 1234). Không đổi máy chủ, SQL hay quy tắc tiền.
- Đợt con trỏ: v416 đã merge, đã triển khai 31/12/2026 (PR 1236); v458 đã merge, đã triển khai 31/12/2026 (PR 1237, bản `5b921e30`). Không đổi máy chủ, SQL hay quy tắc tiền. v418 và phím ↑↓ (v425) để đợt sau.
- Đợt B chưa đổi luật nào đang chạy, chỉ đưa thêm ngày và giá dán bị trả lại vào câu "Chưa lưu …" sẵn có. [`HANG-DOI-GIU-SO-01`](hang-doi-giu-so-01.md), [`GIA-DON-VI-01`](gia-don-vi-01.md) giữ nguyên.
- CÒN MỞ: các câu của chặng 1 ghi cuối mục 10 của spec.
- Điểm 12 chỉ nói số gõ vào ô. Lệnh tác động cả sổ (xóa dòng, phiếu thu, cấn trừ, xóa nhiều khoản một lượt) vẫn theo `HANG-DOI-GIU-SO-01` (4): sổ vừa đổi thì không gửi. Claude
  hiểu như vậy vì các lệnh đó không có một ô để so; người dùng chưa nói riêng.
- Tám thao tác lượt sạch bỏ ra, tên file, số chuỗi, giờ chạy đêm, và việc xếp v445 tới v448 vào chặng 1 là Claude đề xuất.
- CÒN MỞ, chưa ai chọn, trang giữ như hôm nay: phím ↑↓ lúc đang gõ dở một số (v425); đổi ngày lần hai khi lần đầu chưa xong (v448); chuyến mới đã hiện trên bảng, hay chuyến cũ đã mất khỏi bảng, trước khi bắt đầu lượt gõ; gõ theo hàng ở
  sổ có cột phí riêng (v418), gồm cả chữ số gõ thẳng ở ô Khác của sổ đó: hôm nay không vào đâu và màn không nói; phụ phí bao nhiêu thì coi là lạ; ghi khoản cùng loại khác số ở khung thì câu "Chưa lưu" của ô cột phí có hết không (trang theo [`HANG-DOI-GIU-SO-01`](hang-doi-giu-so-01.md) (1): hết).
- [ ] Kiểm lại 2027-01-20: khi trang qua lõi đã lên web, đếm chỉ đọc trong nhật ký máy chủ số lệnh bị `CELL_CHANGED`, `ROW_MOVED` và trong Lịch sử số ô bị sửa lại trong hai phút bởi cùng người,
  đặt cạnh hai tuần trước đó. Nhiều hơn trước thì tìm nguyên nhân trước khi làm tiếp việc khác ở ô nhập.
