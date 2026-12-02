# Mở sổ không vẽ lại thừa: gộp các lần vẽ lại, đọc ảnh và trạng thái giá song song với sổ, sửa cột tại chỗ (MO-SO-NHANH-04)

Trạng thái: ĐÃ CHỐT. Người dùng hỏi 2/12/2026 "check màn sổ khách xem còn gì để nâng cấp về performance"; Claude đo và đề xuất 3 mục, người dùng trả lời "Làm 1 và 2 ngay" (ngoại lệ của [`DONG-BANG-01`](../docs/decisions/dong-bang-01.md), ghi ở mục Ngoại lệ đã chốt). Cách làm do Claude chọn theo [`CLAUDE-ALL-01`](../docs/decisions/claude-all-01.md). Phạm vi: thứ tự đọc và vẽ của trang Sổ khách. Không đổi API, SQL, luật tiền, bố cục hay chữ trên màn.

Tiếp [MO-SO-NHANH-01](mo-so-nhanh-01.md)…[03](mo-so-nhanh-03.md) và [HIEU-NANG-01](hieu-nang-01.md)…[03](hieu-nang-03.md): phía server đã nhanh, phần còn lại nằm ở trình duyệt.

## Người dùng và luồng

Người nhập mở Sổ khách (từ Tổng quan, Việc cần làm, ô tìm), chờ bảng tháng hiện rồi bắt đầu gõ. Màn hình và thao tác không đổi; chỉ bớt các lần trang dựng lại cả sổ ngay sau khi sổ hiện (giật, ô vừa bấm bị thay).

## Số đo trước khi làm

`hao` 2/12/2026 khoảng 09:20, bản `054e8d2`. Chromium headless 1920×1080 từ PC qua Tailscale, chỉ GET (mọi lệnh khác bị chặn).

- Server: GET sổ (đã giữ theo dấu) sổ 176 45–68 ms, sổ 79 112–120 ms, sổ 104 77–159 ms; ảnh chứng từ, trạng thái giá, loại phí, danh sách khách 45–105 ms; `pack.js` trả 304.
- Trình duyệt, PC này: sổ 79/104 hiện sau 300–380 ms, xong hẳn 400–470 ms; một việc dài 68–115 ms (layout 55–85 ms). Đổi tháng 12–34 ms. Nhịp 60 giây khi sổ không đổi không vẽ lại.
- CPU giả lập chậm ×4 (máy văn phòng yếu), sổ 104: chạy gói JS 204 ms; lần vẽ đầu 642 ms, trong đó **vẽ cả sổ hai lần liền** (lần hai chỉ để tính lại bề ngang cột theo vùng sổ đo được, SO-GON-05); sau đó **vẽ lại cả sổ thêm 3 lần** (193, 137, 127 ms) vì danh sách khách, loại phí, trạng thái giá, ảnh chứng từ về sau sổ, mỗi thứ gọi vẽ lại riêng.

## Nguyên nhân

1. `GET /api/v7/receipt-images` và `GET /api/v7/price-table/status` chỉ bắt đầu khi sổ đã về (`imagesOnSnapshot`, `priceOnSnapshot`), nên luôn về sau lần vẽ đầu và mỗi cái vẽ lại cả sổ.
2. `redrawWhenFree` vẽ ngay mỗi lần được gọi: dữ liệu phụ về sát nhau thì vẽ bấy nhiêu lần.
3. Lần vẽ đầu chưa biết bề ngang vùng sổ (`fitWidth = 0`); đo xong thì `renderSnapshot` vẽ lại cả sổ, dù chỉ bề ngang các `<col>` đổi.

## Đầu ra

1. `so-khach-v7-prefetch.js` đọc thêm ảnh chứng từ và trạng thái giá ngay đầu `<head>`, song song với sổ; `take(tên, mã khách)` trả phản hồi đúng một lần. Phần ảnh và phần bảng giá dùng nó cho bản GET đầu (lỗi mạng thì đọc lại một lần như thường), các bản sau đọc như cũ theo `version`.
2. `redrawWhenFree` hẹn vẽ ở khung hình kế (`requestAnimationFrame`; tab ẩn thì `setTimeout`): nhiều lời gọi trong cùng khung thành một lần vẽ; lần vẽ cả sổ chen vào trước đó (bản GET mới) thì khỏi vẽ. Việc hẹn tính vào `live.idle`. Đang có dòng hỏi/ô gõ trong sổ thì vẫn hoãn như cũ.
3. `refitColumns`: bề ngang đo được khác thì tính lại cột và sửa tại chỗ `<col class="col-N">` của mọi bảng, tính lại chữ rê chuột ô bị cắt. Bảng chuyển sang hay thôi cuộn ngang (`fee-over` đổi cấu trúc khung bảng chuyến, SK-N1) thì vẽ lại cả sổ như trước. Tối đa 3 lượt đo (trước đây đệ quy không giới hạn).

Dự kiến: mở sổ dựng `#app` một lần thay vì 2–5 lần; máy yếu bớt khoảng 300–550 ms việc trên luồng chính sau khi sổ hiện.

## Đối chiếu dữ liệu và code hiện có

- Bề ngang cột chỉ nằm ở `<col style="width:…" class="col-N">` (`colTags`/`widths`, mọi bảng lấy qua `ctx.columns.all/tags`) và cờ `feeOver` (lớp `fee-over`, cách bọc khung cuộn ngang trong `renderShell`). `labels`, `ownEmpty`, số cột không phụ thuộc `fitWidth`. Bảng chi tiết (`c-*`) và bảng phiếu thu (`pay-col-*`) không dùng `fitWidth`.
- Trạng thái giá chỉ dùng khi sổ `active` (`priceButtons`, `decoratePrices`); bản đọc sớm chỉ thay cho bản GET đầu, sổ chưa hiệu lực rồi mới có số dư đầu thì bản sau đọc lại.
- Số lượt gọi API không đổi, trừ sổ chưa hiệu lực: thêm một `price-table/status` lúc mở (trước đây bỏ qua).

## Hành vi và bất biến

- Không đổi số tiền, API, thân JSON, chữ hay bố cục; DOM cuối cùng sau khi mở như trước (cột cộng đủ bề ngang vùng sổ như SO-GON-05).
- Vẽ lại vì việc nền vẫn không xóa dòng hỏi hay ô đang gõ (`openInBook`), tiêu điểm trả về sau lần vẽ cuối như #740.
- Số dư vẫn đọc từ server; không giữ JSON ở trình duyệt.

## Tiêu chí nghiệm thu

- [x] `preview/test-so-khach-v7-mo-so-mot-lan-browser.js`: dữ liệu phụ về trước sổ thì `#app` dựng đúng 1 lần và đã có nhãn lệch giá, ảnh chứng từ, cột phụ phí riêng (bản cũ: 4 lần); ba phản hồi phụ về sau sổ trong cùng khung hình thì vẽ lại 1 lần (bản cũ: 3); cột sau lần dựng đầu cộng đủ bề ngang vùng sổ và mọi bảng cùng cột (bản cũ: dựng 3 lần). Đã chạy đỏ trên mã cũ.
- [x] `preview/test-so-khach-v7-customer-prefetch.js`: đầu head gọi thêm ảnh và trạng thái giá; `take` trả một lần, đúng mã khách.
- [x] `npm run check` xanh (2/12/2026, như CI qua uv: unittest 2153, JS 389, trình duyệt 677); `node scripts/check-secrets.js` sạch.
- [ ] Sau deploy lên `hao`: đo lại như mục Số đo (số lần dựng `#app`, việc dài, CPU ×4).

## Phạm vi agent

- Agent: claude (`CLAUDE-ALL-01`)
- Được sửa: `cong-no-web-handoff/preview/so-khach-v7-ui.js`, `so-khach-v7-prefetch.js`, `so-khach-v7-images-ui.js`, `so-khach-v7-price-ui.js`, `so-khach-v7-pack.js` (sinh lại), hai file test trên, spec này, `docs/decisions/dong-bang-01.md` (ngoại lệ)
- Cấm: đổi API/SQL, luật tiền, bố cục; tách gói JS (mục 3 của đề xuất, chưa giao).

## Hoàn tác

Revert PR; không đụng dữ liệu hay DB.

## CÒN MỞ

- Mục 3 của đề xuất (tách debit note ~150 KB khỏi gói 1 MB, tải khi bấm): lợi nhỏ vì trình duyệt giữ bản biên dịch; chưa giao.
- Đổi cỡ màn vẫn vẽ lại cả sổ (`resize` → `redrawWhenFree`); có thể dùng `refitColumns` khi chỉ bề ngang đổi. Chưa làm.
