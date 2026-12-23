# SOAT-TIEN-02

[← Sổ quyết định](../decisions.md)

## Quyết định

Sau lượt soát các hàm ghi tiền 13/12/2026, người dùng chốt hướng A Claude nêu: **tên loại phụ phí Bảo hiểm cố định.** Lệnh đổi tên
loại phụ phí từ chối (mã `FEE_TYPE_NAME_LOCKED`, 422, không ghi gì) khi:

1. đổi tên loại Bảo hiểm sang một tên khác; hoặc
2. đặt tên một loại khác thành Bảo hiểm.

Đổi mà tên khóa (`name_key`, chữ thường bỏ khoảng trắng hai đầu) vẫn là "bảo hiểm" thì vẫn được. Các lệnh khác của loại phụ phí
(thêm, đổi kiểu, ngừng/dùng lại) không đổi.

Từ 18/12/2026 loại Cước tàu trả hộ cũng bị khóa tên như vậy, vì cũng miễn VAT theo tên ([`CUOC-TAU-TRA-HO-01`](cuoc-tau-tra-ho-01.md)).
Từ 23/12/2026 hai loại này chỉ là mặc định không chịu VAT ([`VAT-SO-03`](vat-so-03.md)); máy vẫn nhận ra bằng tên nên tên vẫn khóa.

## Vì sao

Phí loại Bảo hiểm không chịu VAT khi sổ tính VAT trên cả chuyến ([`VAT-SO-01`](vat-so-01.md) điểm 4). Web nhận ra loại đó bằng tên
(`_vat_exempt` so `name_key = 'bảo hiểm'`), mà trang Loại phụ phí cho mọi người đổi tên. Lượt soát tái hiện trên PostgreSQL dùng một
lần, dữ liệu bịa: sổ VAT cả dòng có 100.000đ phí Bảo hiểm, khách trả đủ, tháng khóa; đổi tên loại thành "Bảo hiểm hàng" làm sổ nợ
thêm 8.000đ ở chính tháng khóa, Lịch sử sổ không có dòng nào, phiếu thu không phân bổ lại. Lệnh bật/tắt VAT ở tháng khóa thì bị chặn,
chỉ đường đổi tên lọt. Chiều ngược lại (loại khác đặt tên Bảo hiểm) làm tiền giảm. Máy tách phụ phí theo PS và job bảo hiểm Zalo cũng
tìm loại theo tên ([`v7_ps_queue.py`](../../cong-no-web-handoff/web/v7_ps_queue.py) `fee_type_ids`), đổi tên thì mất dấu.

Hướng B (nhận ra Bảo hiểm bằng mã hệ thống thay tên) không chọn: phải sửa thêm job bảo hiểm và máy tách PS.

## Ngày / nguồn

13/12/2026, chat. Claude trình hai hướng (A chặn đổi tên, B mã cố định); người dùng: "Hướng A: chặn đổi tên".

## Hiệu lực và giới hạn

ĐÃ CHỐT; ĐÃ TRIỂN KHAI trên `hao` 14/12/2026, bản thử và máy thật ([nhật ký](../deploys/2026-12-14-khoa-ten-bao-hiem.md)). Đổi một hàm SQL (`_change_fee_type`) bằng migration `2026-12-13-v7-khoa-ten-bao-hiem.sql`, mã lỗi trong
`web/v7_api_tables.py`; kiểm bằng ca `PRB.02` của harness PostgreSQL (`check_fee_catalog`). Lúc chốt, trên `hao` có 4 sổ từng bật VAT
cả dòng và chưa sổ nào có dòng phí Bảo hiểm, nên chưa có số nào sai. Không chặn đổi tên các loại khác mà máy tách PS tìm theo tên
(chỉ làm máy mất dấu, không đổi tiền).
