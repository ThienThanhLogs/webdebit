# LUOT-TEST-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Nhiều phiên cùng chạy test trên PC của người dùng thì:

1. **Thay nhau chạy.** Cả máy tối đa 4 file test trình duyệt và 2 lượt cả bộ (unittest Python đủ bộ, `run-tests.js unit`) cùng
   lúc, hai làn riêng để lượt 4 phút không chặn lượt 15 giây. Hết chỗ thì chờ, quá 10 phút thì chạy luôn. Mọi cách gọi file test
   trình duyệt đều qua hàng chờ, kể cả `node --test <file>`; các lượt không xếp hàng ghi ở Giới hạn. GitHub không xếp hàng.
2. **Không chạy lại phần thừa.** `check:may` trên nhánh chỉ đổi `.js`, `.css`, `.html`, `.md` thì chỉ chạy file test Python có đọc
   file vừa đổi. Đổi loại file khác, hoặc không biết đã đổi gì, thì chạy đủ bộ. GitHub luôn chạy đủ, và `ci-ok` vẫn là điều kiện merge.

Cách dùng: [development.md](../development.md#test-trên-pc-thay-nhau-chạy).

## Vì sao

Người dùng không chạy ít phiên hơn được và hỏi cách khác về hạ tầng. PC lên 100% CPU khi các lượt test chồng nhau, nhưng test chỉ
là phần đỉnh: không có trình duyệt test nào chạy thì CPU đã bận 46 tới 60% vì các phiên và chương trình khác. Hàng chờ không bớt
được phần nền đó.

Đo trên PC (6 nhân, 12 luồng), hai phiên mỗi phiên 12 file test trình duyệt cùng lúc, bên cạnh một chương trình khác dùng 4 luồng.
Lượt ít bị phiên khác chen vào nhất:

| | Không có hàng chờ | Hàng chờ 4 chỗ |
|---|---|---|
| Trình duyệt cùng chạy, nhiều nhất | 24 | 6 (có cả lượt của phiên chưa có hàng chờ) |
| Chương trình kia bị khựng quá 50 ms trong 45 giây | 347 lần | 11 lần |
| Hai lượt test nhiều file xong sau | 70 và 78 giây | 96 và 103 giây |

- **Hàng chờ không làm test nhanh hơn.** Nó giữ cho máy không giật; lượt nhiều file trả giá bằng thời gian. Từ 23/12 tới 25/12 có
  542 lượt gọi thẳng file test trình duyệt đếm được số file: 392 lượt một file, 24 lượt từ 5 file. Dựng lại lịch sử đó qua hàng
  chờ 4 chỗ thì gần như không lượt nào phải chờ, nên phần lợi này chỉ thấy lúc nhiều lượt nhiều file trùng nhau, không phải mỗi ngày.
- **Phần nhanh hơn là `check:may`:** bộ Python từ khoảng 4 phút còn 41 giây, CPU từ 132 giây còn 8 giây. Áp cho 34 trong 71 PR
  vào `main` từ 23/12 tới 25/12.

Đã thử và bỏ:

- Hàng chờ 6, 8, 10 chỗ: CPU vẫn trên 90%, test vẫn chậm hơn khi không có hàng chờ.
- Cho test chạy ở mức ưu tiên thấp của Windows: cả hai lần thử đều có test đỏ, mà
  chính các file đó xanh ở mọi lần đo khác. Đỏ oan tốn hơn máy chậm.

## Giới hạn

- Worktree cắt trước PR này chưa có hàng chờ; gộp `main` vào thì có.
- Lượt gọi thẳng `python -m unittest`, harness PostgreSQL, các script chụp màn hình và `scripts/flaky-repeat.js` không xếp hàng.
- Test treo giữ chỗ của nó tới khi bị kill. Bốn test treo cùng lúc thì mỗi lượt sau chờ đủ 10 phút rồi mới chạy.
- Luật chọn test Python có thể sót: lúc đó máy xanh mà GitHub đỏ, không lọt vào `main`. Đã thử bằng cách làm rỗng mọi file web và tài liệu
  mà luật nói một file test không đọc, cho từng file trong 184 file test: hai file đỏ, đã thêm vào luật.

## Ngày / nguồn

25/12/2026, chat. Claude đưa ba hướng (hàng chờ, máy test riêng, phiên cloud) và khuyên hàng chờ trước. Người dùng trả lời: "Build the
test queue".

## Trạng thái

ĐÃ CHỐT 25/12/2026. ĐÃ KIỂM CHỨNG trên PC như trên; mỗi cấu hình đo hai lượt trên máy đang có phiên khác chạy, nên số chỉ là cỡ.

- [ ] Kiểm lại 2027-01-08: đếm trong lịch sử phiên số lượt test có in `Chờ lượt test` và thời gian chờ, và số PR mà `check:may` xanh nhưng job
  `python` trên GitHub đỏ. Gần như không lượt nào chờ thì đề xuất bỏ hàng chờ; có PR lọt vì chọn thiếu test thì sửa luật chọn.
