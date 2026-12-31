# Sổ khách: gõ xong hiện ngay như Sheet, ghi nền (NHAP-NHANH-01)

ĐỀ XUẤT của Claude theo yêu cầu người dùng ngày 13/11/2026: sổ khách đang chậm sau khi nhập hoặc xóa, người dùng muốn vùng này giống Sheet. ĐÃ CHỐT: người dùng duyệt merge lên `hao` ngày 16/11/2026 (PR #426), phạm vi là Sổ khách trên web V7.

## Số đo trước khi làm

Đo trên `hao` ngày 13/11/2026, bản `1c2d1a2`, sổ 155 có 31 hàng bảng:

- `GET /api/v7/ledger`: khoảng 1,8 giây mỗi lần (đo 4 lần liên tiếp), 490 KB.
- Dựng lại `#app`: khoảng 20 ms.

Ngày nay, mỗi lần sửa một ô thì web gửi lệnh ghi, **đọc lại cả sổ**, vẽ lại cả trang, rồi ô mới hiện số. Lượt đọc ngay sau một lệnh ghi không dùng được bộ nhớ đọc của HIEU-NANG-01, vì dấu dữ liệu đã đổi. Gõ thêm một ô trong lúc chờ thì bị chặn với câu "Còn thao tác chưa rõ kết quả".

## Luồng người dùng

1. Người nhập sửa một ô rồi nhấn Enter, nhấn Tab hoặc bấm ra ngoài. Các ô áp dụng: chữ, ngày, Đơn giá, ô phụ phí cột riêng. Xóa trắng ô phụ phí rồi nhấn Tab hoặc bấm ra ngoài thì khoản chờ xóa tại ô, chưa gửi lệnh; Enter ở ô trắng thì xóa luôn ([`PHI-ROI-O-01`](../docs/decisions/phi-roi-o-01.md)). Từ 25/12/2026 thêm ngày (cùng tháng), hình thức, ghi chú của phiếu thu; sang cửa sổ khác không phải rời ô, và đóng tab khi còn chữ gõ dở thì hỏi trước ([`PHIEU-ROI-O-01`](../docs/decisions/phieu-roi-o-01.md)).
2. Ô hiện ngay giá trị mới. Thành tiền của dòng đó tạm hiện "…" (đang lưu). Tiêu điểm đi tiếp như hôm nay, và người nhập gõ tiếp được ngay.
3. Các lệnh ghi đi lần lượt ở nền, mỗi lệnh dùng số phiên bản mà lệnh trước trả về. Đầu sổ hiện dòng "Đang lưu…".
4. Khi mọi lệnh đã ghi xong, web đọc lại sổ **một lần**. Thành tiền, số tổng tháng và tổng còn nợ hiện số của máy chủ.
5. Xóa dòng: bấm "Xóa hẳn" thì dòng biến mất ngay, lệnh xóa đi theo cùng hàng đợi.

## Bất biến

- Trang **không cộng trừ tiền**. Thành tiền và số tổng luôn lấy từ máy chủ. Trong lúc chờ, ô Thành tiền của dòng vừa sửa hiện "…", không tính tạm.
- Một lệnh trong hàng đợi bị máy chủ từ chối (sổ vừa đổi, tháng khóa, sai dữ liệu…) thì hàng đợi dừng:
  - Các ô chưa lưu về ngay số máy chủ xác nhận lần cuối, rồi web đọc lại sổ.
  - Web báo rõ ô nào chưa lưu và vì sao. Các ô đã gõ sau ô đó, trước khi máy chủ trả lời, cũng chưa lưu, và web nêu tên từng ô kèm số tiền đã gõ (quá ba ô thì đếm phần còn lại).
  - Ô gõ trong lúc sổ đang đọc lại vẫn nhận, gửi sau khi đọc xong; câu "Chưa lưu …" ở lại tới khi bấm × hoặc chính ô đó lưu được, kể cả qua các lượt ghi sau ([`HANG-DOI-GIU-SO-01`](../docs/decisions/hang-doi-giu-so-01.md) (1)). Sổ đọc về do người khác vừa đổi thì chỉ gửi ô của dòng còn y như lúc gõ, ô còn lại nêu trong câu báo; lệnh xóa khoản phụ phí khi đó không gửi, các ô gõ sau nó cũng không ([`GIA-DON-VI-01`](../docs/decisions/gia-don-vi-01.md) (5)).
- Số phiên bản luôn đi cùng nội dung sổ: ô lưu xong thì bản đang giữ có cả ô đó lẫn phiên bản mới. Lượt đọc cũ hơn về muộn thì bỏ.
- Mất mạng hoặc chưa rõ kết quả: giữ nguyên lệnh đó với cùng khóa idempotency, đầu sổ hiện nút "Thử lại thao tác vừa gửi". Thử lại sẽ gửi lại lệnh đó rồi đi tiếp phần còn lại, như chuỗi dán giá (GIA-O-01 B).
- Máy chủ bận (`DB_BUSY`, lệnh chưa tới DB): tự gửi lại y nguyên lệnh đó, cùng khóa, tối đa hai lần; vẫn bận thì như mất mạng, giữ cả hàng đợi chờ Thử lại. Lỗi khác không tự gửi lại.
- Lệnh không đi hàng đợi (dán giá, phiếu thu, điều chỉnh tháng, cấn trừ…) đang gửi: ô gõ lúc đó vẫn nhận và hiện ngay, gửi sau lệnh ấy với phiên bản nó để lại. Lệnh ấy chưa rõ kết quả thì các ô chờ sau Thử lại. Trong lúc chờ mà người khác đổi sổ thì chỉ gửi ô của dòng còn y như lúc gõ, kể cả khi màn đã đọc lại sổ giữa chừng (hộp Xóa chuyến, khung phụ phí PS).
- Trong lúc hàng đợi còn lệnh, sổ không tự đọc lại mỗi 60 giây. Nếu một lần đọc lại xen vào, các ô chưa ghi xong vẫn giữ giá trị vừa gõ, không nháy về số cũ.
- Thao tác khác (ghi phiếu thu, khóa tháng, dán giá…) chờ hàng đợi xong rồi mới gửi, không còn báo "Còn thao tác chưa rõ kết quả". Lệnh trước còn đang gửi hay sổ đang đọc lại sau lệnh đó, hoặc còn ô đã gõ mà chưa gửi, thì không lệnh nào bắt đầu: màn báo "Thao tác trước còn đang lưu. Chờ xong rồi bấm lại." Trong lúc chờ, một ô bị từ chối và sổ đã bị người khác đổi thì lệnh đó không gửi, màn nói rõ và người dùng bấm lại trên số mới; ô bị từ chối mà sổ không ai đổi thì vẫn gửi ([`HANG-DOI-GIU-SO-01`](../docs/decisions/hang-doi-giu-so-01.md) (4)). Một chỗ quyết định chung: `afterQueue` trong `so-khach-v7-api.js`.
- Hộp Debit note chờ hàng đợi xong và sổ đọc lại rồi mới dựng chứng từ (nối với bản sửa #421).

## Ngoài phạm vi (giữ đường cũ: chờ máy chủ rồi mới hiện)

- Đổi ngày sang tháng khác (hỏi trước, dòng chuyển tháng).
- Sửa tiền ở tháng khóa (dòng điều chỉnh có ghi chú).
- Phụ phí nhập ở khung Khác cần xác nhận "Thành tiền sẽ đổi", sau khi người dùng bấm Ghi. Ở ô cột phí thì số chờ tại ô, bấm Đồng ý là vào hàng đợi như mọi ô ([`PHI-ROI-O-01`](../docs/decisions/phi-roi-o-01.md) (3)).
- Khung Chi tiết phụ phí (trừ xóa khoản, xem dưới), dán dòng mới, ghi và hủy phiếu thu, cấn trừ.

Từ 30/11/2026 **xóa khoản phụ phí** (thùng rác trong khung, hay Delete trên bảng) đi cùng hàng đợi này: khoản mất ngay, Thành tiền hiện "…". Người dùng báo xóa chậm; trước đó mỗi lần xóa chờ gửi lệnh rồi đọc lại cả sổ, bấm xóa tiếp trong lúc đó thì lệnh không được gửi và khung báo "Chưa lưu được".

## Đối chiếu dữ liệu và code hiện có

- Lệnh sổ đi qua `sokhach._finish_command`, nên trả `version` mới. `edit_trip_info` còn trả `pending_review` và `reason`.
- Lệnh trả lỗi `NO_CHANGE` (giá trị như cũ) thì coi như xong, giữ `version`.
- `api.submitSeries` (dán cột giá) đã ghi nối tiếp theo `version` trả về và đọc lại một lần ở cuối. Hàng đợi mới dùng cùng cách, cho nhiều loại lệnh.

## Tiêu chí nghiệm thu

- [x] Unit (`test-so-khach-v7-model.js`): các hàm vá bản sổ (`patchLedger`) cho từng loại lệnh. Không đổi bản gốc; đánh dấu dòng đang lưu.
- [x] Trình duyệt (`test-so-khach-v7-nhap-nhanh-browser.js`, máy chủ giả, lệnh ghi chậm 400 ms):
  - Gõ ba ô liên tiếp: cả ba hiện ngay, gửi ba lệnh theo thứ tự với `expected_version` nối tiếp, chỉ đọc lại sổ một lần sau cùng.
  - Thành tiền hiện "…" rồi ra số máy chủ.
- [x] Trình duyệt: xóa dòng thì dòng biến mất ngay, sổ đọc lại sau.
- [x] Trình duyệt: lệnh thứ hai bị từ chối thì ô quay về số cũ, báo ô nào chưa lưu và số ô sau đó chưa lưu.
- [x] Trình duyệt: mất mạng ở lệnh giữa thì có nút Thử lại; bấm thì ghi nốt, không trùng lệnh.
- [x] Trình duyệt: Debit note mở trong lúc đang lưu thì ra số sau khi lưu (`test-so-khach-v7-go-la-sua-browser.js`, từ #421, nay chạy qua hàng đợi).
- [x] Trình duyệt: ghi phiếu thu trong lúc hàng đợi còn lệnh thì chờ hàng đợi xong rồi gửi, không báo "chưa rõ kết quả".
- [x] Trình duyệt và unit (`test-so-khach-v7-hang-doi-mat-so-browser.js`, `test-so-khach-v7-hang-doi-ghi-nen.js`; thao tác ngẫu nhiên, hạt cố định: `test-so-khach-v7-hang-doi-ngau-nhien.js`): các luật của `HANG-DOI-GIU-SO-01`, thêm mất mạng giữa chừng, bấm Thử lại hai lần, đóng trang lúc còn ô chờ, giá gõ lúc phụ phí cùng chuyến đang ghi. Luật 6 ở `test-so-khach-v7-tra-loi-giu-o-browser.js`: năm lệnh ghi xong lúc đang gõ dở bảy loại ô; câu hỏi chuyển tháng, giá lạ còn mở lúc sổ về; người khác đổi, xóa đúng chuyến đang hỏi.
- [ ] `npm run check` xanh. Đo lại trên `hao` sau triển khai: thời gian từ Enter tới khi ô hiện số mới.

## Sửa mất hàng đợi khi rời trang (1/12/2026)

Người dùng giao sửa sau khi tái hiện trên trình duyệt với máy chủ giả: mất mạng khi đang ghi nhiều ô, tải lại trang không
cảnh báo, hàng đợi mất và ô quay về số cũ. Phạm vi là lệnh đang gửi/đợi gửi hoặc chưa rõ kết quả, không phải lưu nháp qua
phiên trình duyệt.

- Tải lại/đóng trang khi còn lệnh: yêu cầu trình duyệt hiện cảnh báo rời trang. Chọn ở lại giữ nguyên hàng đợi và khóa chống trùng.
- Bấm link rời sổ hoặc chọn khách bằng Enter: giữ trang, báo chờ lưu xong hoặc dùng nút Thử lại đang có. Không tự gửi lại lệnh.
- Lưu xong hoặc máy chủ đã từ chối lệnh và hàng đợi dừng: không giữ cảnh báo. Neo trong trang, link mở tab khác và tải file
  vẫn dùng được. Người dùng vẫn có thể chọn rời đi trong cảnh báo của trình duyệt; đây không phải cơ chế phục hồi sau đóng tab.
- Không đổi API ghi, DB, công thức tiền, phân bổ hay dữ liệu thật. Chưa triển khai lên `hao`.

| Thao tác | Đường xử lý | Kiểm |
| --- | --- | --- |
| Rời trang khi lưu nền/phiếu thu đang gửi | `so-khach-v7-ui.js`, trạng thái `hasPending`/`saving` của API | `test-so-khach-v7-leave-browser.js`: cảnh báo, chặn link, sau lưu đi được |
| Mất mạng rồi tải lại | cùng đường, nút Thử lại hiện có | cùng file: hộp `beforeunload` thật, ở lại giữ hai ô, gửi lại cùng khóa và đủ lệnh |
| Đổi khách bằng Enter | `so-khach-v7-api.js`: kích hoạt link như bấm chuột | cùng file: không điều hướng, không cần dựa vào hộp `beforeunload` |

ĐÃ KIỂM CHỨNG cục bộ trên Chromium bằng dữ liệu giả: bốn ca đạt; các ca mất mạng/đổi khách/phiếu thu cảnh báo đã thất bại
trên mã trước sửa. Test máy chủ giả không chứng minh lưu tiền trên production. Trình duyệt quyết định nội dung và việc hiện
cảnh báo đóng trang; đóng cưỡng bức tiến trình/mất điện nằm ngoài khả năng của cảnh báo này.

## Phạm vi file

`cong-no-web-handoff/preview/`:

- Hàng đợi: `so-khach-v7-api.js`.
- Hàm vá thuần: `so-khach-v7-model.js`.
- Đường lưu ô: `so-khach-v7-edit-ui.js`, `so-khach-v7-fee-ui.js`, `so-khach-v7-sua-phieu-ui.js`.
- Ô "…": `so-khach-v7-trips-ui.js`.
- Dòng "Đang lưu…": `so-khach-v7-ui.js`.
- Máy chủ giả và test.

Không đổi máy chủ, SQL hay quy tắc tiền.

## Thay đổi đi kèm (tìm ra khi làm)

- `hasPending()` chỉ còn nghĩa "còn lệnh chưa rõ kết quả hoặc lệnh thường đang gửi". Hàng đợi đang ghi bình thường là `saving()`, nên Ghi phiếu thu, duyệt Sheet… không bị chặn. Tự làm mới 60 giây tạm dừng cả khi `saving()`.
- Menu "Cài đặt ▾" đang mở thì không vẽ lại nền. Lần vẽ lại sau khi đổi cỡ màn đóng mất menu giữa lúc chọn mục; test ma trận bảng giá 1280×560 lộ ra lỗi này. (Menu này bỏ từ 4/12/2026, `SO-GON-06` sửa đổi.)
- Câu "Sổ vừa thay đổi" vẫn kèm tên người cùng mở sổ khi đứng sau "Chưa lưu ô …:".
