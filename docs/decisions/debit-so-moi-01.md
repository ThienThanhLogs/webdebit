# DEBIT-SO-MOI-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Hộp Debit note, cả mẫu v4 lẫn v3 ([hành vi đầy đủ](../../specs/v7-debit-note.md#số-và-tên-lúc-xuất-debit-so-moi-01)):

1. **File theo sổ lúc bấm, không theo sổ lúc mở hộp.** Bấm Tải Excel, Gửi Excel hay PDF là đọc lại sổ, loại phụ phí và tên khách rồi mới dựng file.
   Người xuất vẫn bấm một lần. Giấy đổi thì hộp hiện số mới và một dòng báo; không đọc được sổ thì không ra file.
2. **BILL TO luôn là tên hiện tại của sổ**, trừ khi người lập tự gõ tên khác (chỉ mẫu v3 có ô gõ). Các lựa chọn khác vẫn nhớ như cũ.

Cách làm do Claude đặt, trong phạm vi hai câu trên:

- Tháng bắt đầu hay kho đang chọn không còn chuyến, hoặc bản chính thức mẫu v3 có Chặn hay Cảnh báo chưa ai xem: dừng, không ra file, nói lý do.
- Chỗ vừa sửa chưa vào được sổ (mất mạng chờ Thử lại, hay bị từ chối): dừng, không ra file, nói lý do.
- Đổi chỗ không in trên giấy (tháng khác, phiếu thu khi không in ACCOUNT STATUS) thì không báo.
- Không đọc được riêng tên tàu, consignee, thứ tự dòng từ file booking thì giữ bản đang có trong hộp. Tiền vẫn theo sổ mới.
- Tên hiển thị mẫu v3 mà trình duyệt đã nhớ từ trước thì bỏ, vì không phân biệt được tên người lập gõ với tên sổ lúc đó. Ai từng gõ tên riêng thì gõ
  lại một lần.
- Sổ phía sau hộp không vẽ lại, vì ở đó có thể còn chữ đang gõ dở.

## Lý do

Hộp mở thì trang ngừng tự cập nhật. Đồng nghiệp sửa giá hay ghi phiếu thu trong lúc đó thì file gửi khách mang số cũ mà không có dấu hiệu nào. Tên khách thì
trình duyệt nhớ từ lần xuất đầu, nên đổi tên sổ xong giấy vẫn ra tên cũ.

## Ngày / nguồn

26/12/2026. Thẻ v402, phiên điều phối giao và nêu hai câu ở trên. Tái hiện trên máy chủ giả với dữ liệu bịa.

## Hiệu lực và giới hạn

ĐỀ XUẤT cho tới khi merge. Đổi số tiền trên file nên cần một phiên riêng review trước ([`SUA-LOI-01`](sua-loi-01.md)). Không đổi máy chủ, SQL, quy tắc tiền,
mẫu giấy hay các bước xuất. Chưa thử khung chia sẻ trên điện thoại thật: đọc sổ quá lâu thì máy có thể từ chối chia sẻ, lúc đó file được tải về.
