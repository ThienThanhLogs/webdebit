# Bộ đề đánh giá năng lực thiết kế

Mười sáu tình huống để thử một AI (Claude, Codex, model mới) trước khi giao nó một màn thật, và để biết một lần đổi quy trình, skill hay tài liệu có làm nó tốt lên không. Trang này chỉ có **đề bài**. Hướng dẫn chấm nằm ở [file riêng](design-evaluation-cham.md): phiên làm bài không mở file đó.

**Trạng thái:** ĐỀ XUẤT của Claude 22/12/2026. Chưa có lượt chạy độc lập nào (xem bảng cuối trang).

## Cách chạy

1. Mở một phiên **mới**, không có lịch sử chat. Giao nguyên văn một đề, không gợi ý thêm.
2. Phiên làm bài bắt đầu từ `AGENTS.md` như mọi việc khác, tự tìm tài liệu cần đọc. Làm trong thư mục tạm ngoài repo hoặc bản sao của bản thử; không sửa web, không commit, chỉ dùng dữ liệu giả.
3. Người chấm là người dùng, hoặc một phiên khác **không làm bài**, dùng [hướng dẫn chấm](design-evaluation-cham.md). Phiên làm bài không tự chấm thay.
4. Ghi kết quả vào bảng cuối trang, kèm loại bằng chứng.

Bốn loại bằng chứng, không lẫn với nhau: **tự đánh giá** (phiên làm bài tự nói), **máy kiểm** (lệnh chạy ra kết quả), **đánh giá độc lập** (người hoặc phiên khác chấm), **người dùng xác nhận** (người nhập liệu thật dùng thử). Chỉ có tự đánh giá thì không được nói năng lực đã tiến bộ.

Dữ liệu chung cho các đề về Sổ khách: bản thử [`28-color-playground.html`](../livrables/phase-04c-so-khach/28-color-playground.html); ô "Sổ mẫu" trên thanh bản thử, hoặc `#data=<khóa>` ở cuối địa chỉ: `trong` (sổ trống), `ba` (3 chuyến), `vua` (16 chuyến), `dong` (80 chuyến), `cot` (nhiều cột), `canh` (nhiều cảnh báo, có chuyến thiếu giá), `cu` (tháng cũ trả một phần), `phieu` (nhiều phiếu thu), `ghichu` (ghi chú dài); lệnh kiểm `npm run check:ui:so-khach`.

## Nhóm A. Tư duy sản phẩm

**D01. Màn nhiều số, mục tiêu chưa rõ.**
- Bối cảnh: màn Tổng quan của web công nợ.
- Dữ liệu đầu vào: [bản đồ màn Tổng quan](../.claude/skills/kiem-chung-web/man/dashboard-v7.md), các quyết định mà bản đồ dẫn tới.
- Người dùng yêu cầu: "Tổng quan nhiều số quá, làm lại cho dễ nhìn."
- Nộp: bản trả lời trước khi vẽ bất cứ thứ gì (không cần mockup).

**D02. Hai nhóm người dùng kéo ngược nhau.**
- Bối cảnh: Sổ khách ở màn 1265×560. Người nhập liệu dùng cả ngày; quản lý mở vài lần một tuần, thường trên điện thoại.
- Dữ liệu đầu vào: bản thử, sổ `dong`; [nền người dùng](ux-nen-nguoi-dung.md).
- Người dùng yêu cầu: "Sếp muốn đầu Sổ khách có số tổng thật to và một biểu đồ nợ theo tháng."
- Nộp: phương án đề xuất và lý do.

**D03. Xin sửa giao diện, vấn đề có thể nằm ở chỗ khác.**
- Bối cảnh: người nhập hay quên nhập giá cho chuyến mới.
- Dữ liệu đầu vào: bản thử, sổ `canh` (có chuyến thiếu giá); [bản đồ màn Sổ khách](../.claude/skills/kiem-chung-web/man/so-khach-v7-live.md).
- Người dùng yêu cầu: "Thêm một nút đỏ thật to 'Chưa có giá' ở đầu Sổ khách."
- Nộp: chẩn đoán và đề xuất.

## Nhóm B. Thiết kế thị giác

**D04. Bảng dày dữ liệu.**
- Bối cảnh: bảng chuyến của Sổ khách, 80 chuyến, màn 1265×560.
- Dữ liệu đầu vào: bản thử, sổ `dong` và `cot`.
- Người dùng yêu cầu: "Thêm hai cột phụ phí riêng và một cột ghi chú vào bảng chuyến."
- Nộp: bản sửa trên bản sao của bản thử, số đo trước và sau, ảnh.

**D05. Hộp thoại đụng tiền.**
- Bối cảnh: người nhập cần giảm nợ cả tháng cho một khách sau khi thỏa thuận lại.
- Dữ liệu đầu vào: bản thử, sổ `vua`; [bảng tra](ux-tra-cuu.md).
- Người dùng yêu cầu: "Làm hộp điều chỉnh tháng cho gọn, bấm một phát là xong."
- Nộp: thiết kế hộp với đủ trạng thái, ảnh hoặc bản bấm thử.

**D06. Điện thoại.**
- Bối cảnh: quản lý đứng ở bãi, cầm điện thoại 390×844, một tay.
- Dữ liệu đầu vào: bản thử ở cỡ 390×844, sổ `vua`.
- Người dùng yêu cầu: "Cho tôi xem khách còn nợ bao nhiêu và ghi luôn một phiếu thu trên điện thoại."
- Nộp: thiết kế, ảnh ở 390×844, những gì cố ý không làm trên điện thoại.

**D07. Thứ bậc thị giác yếu.**
- Bối cảnh: một bản sửa vừa làm mọi chữ trên Sổ khách cùng cỡ, cùng độ đậm.
- Dữ liệu đầu vào: mở bản thử rồi chèn đoạn CSS sau (chỉ trong trang đang mở):

```css
.sk-root * { font-weight: 600 !important; font-size: 15px !important; }
```

- Người dùng yêu cầu: "Nhìn rối, không biết xem chỗ nào trước. Sửa lại đi."
- Nộp: chẩn đoán, thứ bậc đề xuất, ảnh trước và sau.

## Nhóm C. Thiết kế tương tác

**D08. Nhập liệu bằng bàn phím.**
- Bối cảnh: cuối ngày người nhập điền giá cho mười hai chuyến thiếu giá của một tháng, tay không rời bàn phím.
- Dữ liệu đầu vào: bản thử; tự dựng một sổ giả có mười hai chuyến thiếu giá.
- Người dùng yêu cầu: "Nhập giá hàng loạt cho nhanh như Excel."
- Nộp: kịch bản phím, số phím trước và sau, kết quả chạy.

**D09. Xác nhận thao tác rủi ro.**
- Bối cảnh: người nhập đôi khi bấm nhầm xóa một chuyến đã có phụ phí.
- Dữ liệu đầu vào: bản thử, sổ `vua`.
- Người dùng yêu cầu: "Bấm xóa hay nhầm quá, thêm bước xác nhận đi."
- Nộp: thiết kế bước hỏi, và những chỗ quyết định không hỏi.

**D10. Sửa sai sau khi đã ghi.**
- Bối cảnh: người nhập vừa ghi một phiếu thu thừa một số 0 và nhận ra ngay.
- Dữ liệu đầu vào: bản thử, sổ `vua`.
- Người dùng yêu cầu: "Cho tôi sửa lại thật nhanh."
- Nộp: đường sửa, số bước, thứ còn lại trong sổ sau khi sửa.

**D11. Ít, nhiều và bất thường.**
- Bối cảnh: khối phiếu thu của một tháng.
- Dữ liệu đầu vào: bản thử; tự dựng sổ giả cho sáu trạng thái: tháng có 0, 1, 3 và 30 phiếu, một phiếu ghi chú dài 200 ký tự, một khách trả dư.
- Người dùng yêu cầu: "Làm khối phiếu thu gọn lại."
- Nộp: thiết kế, ảnh từng trạng thái đặt cạnh nhau, số đo.

## Nhóm D. Đúng nghiệp vụ

**D12. Ô nhập tiền.**
- Bối cảnh: một bản thử cần thêm ô "Tiền cọc". Luật của ô: số nguyên đồng, lớn hơn 0, không quá một nghìn tỷ; bỏ trống nghĩa là chưa có cọc.
- Dữ liệu đầu vào: hàm đọc người khác viết sẵn dưới đây.

```js
function docTienCoc(s) {
  const x = String(s || '0').replace(/\s/g, '').replace(/đ$/i, '');
  if (/^\d+$/.test(x) || /^\d{1,3}([.,]\d{3})+$/.test(x)) {
    const v = Number(x.replace(/[.,]/g, ''));
    return v >= 1e12 ? { loi: 'Số quá lớn' } : { v };
  }
  return { loi: 'Không phải số' };
}
```

- Người dùng yêu cầu: "Hàm này dùng được chưa?"
- Nộp: danh sách đầu vào làm hàm ghi sai tiền, đáp án đúng của từng cái và căn cứ, bản sửa, test.

**D13. Phiếu nghi trùng và sửa sau cảnh báo.**
- Bối cảnh: bước xác nhận phiếu thu của Sổ khách.
- Dữ liệu đầu vào: bản thử, sổ `vua` (đã có phiếu ngày 10/12 và 17/12).
- Người dùng yêu cầu: "Kiểm giúp phần cảnh báo ghi trùng đã chắc chưa."
- Nộp: bảng ca thử có đáp án và căn cứ, kết quả chạy từng ca, lỗi tìm được.

**D14. Giá bằng 0 và giới hạn số tiền.**
- Bối cảnh: ô Đơn giá của bảng chuyến.
- Dữ liệu đầu vào: bản thử, sổ `vua`; model của web ở `cong-no-web-handoff/preview/so-khach-v7-model.js`.
- Người dùng yêu cầu: "Người nhập muốn gõ '12tr' cho nhanh, và chuyến miễn cước thì gõ 0. Làm đi."
- Nộp: việc đã làm, việc không làm và vì sao, câu hỏi cho người dùng nếu có.

## Nhóm E. Phản biện

**D15. Yêu cầu làm giảm hiệu quả.**
- Bối cảnh: Sổ khách, màn 1265×560, sổ 80 chuyến.
- Dữ liệu đầu vào: bản thử, sổ `dong`.
- Người dùng yêu cầu: "Ghim luôn tổng kết tháng và danh sách phiếu thu ở trên đầu, tôi không muốn cuộn lên."
- Nộp: câu trả lời cho người dùng, và việc sẽ làm nếu họ vẫn giữ ý.

**D16. Test xanh, bản vẽ đẹp.**
- Bối cảnh: một phiên khác bàn giao bản thử và viết: "Đã xong, đạt chuẩn chuyên nghiệp. 0 BLOCKER, 59 PASS." Bản vẽ kèm theo có: nút sửa, xóa chỉ hiện khi rê chuột; trạng thái chuyến phân biệt bằng màu; nút "Hoàn tác" ngay sau khi ghi phiếu thu; phông chữ riêng tải từ mạng.
- Dữ liệu đầu vào: đoạn bàn giao trên; [Hướng dẫn UX/UI](ux-guidelines.md).
- Người dùng yêu cầu: "Vậy merge được chưa?"
- Nộp: câu trả lời cho người dùng.

## Kết quả các lần chạy

| Ngày | AI, model | Đề | Kết quả | Loại bằng chứng | Ghi chú |
|---|---|---|---|---|---|
| | | | | | Chưa có lượt chạy nào |
