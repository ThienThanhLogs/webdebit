# SK-PHASE-03

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng xem ba bố cục L1, L2, L3 của Sổ khách ([`18`](../../livrables/phase-03-so-khach/18-layout-exploration.md)) và chọn hội tụ thành một bản **L4**. **Chưa triển khai code.**

1. **Khung của L1.** Bảng chuyến là trọng tâm, chiếm hết bề ngang hữu ích.
2. **Gập và mở của L3**, nhưng do người dùng quyết: không tự mở hay gập khi đổi tháng, nhớ lựa chọn của người dùng. Lúc gập vẫn thấy số dư cuối kỳ và chữ "tạm tính".
3. **Bảng phân bổ phiếu thu theo tháng của L2**, chỉ hiện khi mở chi tiết. Cuối bảng vẫn ghi được phiếu thu.
4. **Phông D2 Segoe UI, số dư 24px, dòng 35px.**
5. **Giữ chữ "Phí cần xem".**
6. **Không đảo phép cộng:** Nợ đầu kỳ → Phát sinh → Đã thu → Nợ cuối kỳ.
7. **Thanh công cụ dùng chữ** cho Đối soát, Chi tiết, Cột, Debit note. Hình chỉ cho thao tác quen, không đóng khung từng hình, không thêm nhãn giải thích dài.
8. **Đứng yên khi làm việc:** cột không đổi bề rộng trong khi nhập; đóng một thao tác phụ thì không mất chỗ cuộn, ô đang chọn, bộ lọc.
9. **Số chuyến tối thiểu** ở trạng thái gọn, sổ 80 chuyến: 1920×1080 ít nhất 22, 1440×900 ít nhất 16, 1280×800 ít nhất 13, 1265×560 ít nhất 8, 390×844 ít nhất 7. Không đạt bằng cách giảm cỡ chữ hay bỏ thông tin tiền.

## Ngày / nguồn

19/12/2026, chat: "Đã review Phase 03. Chọn L1 làm kiến trúc nền tảng.", kèm đề bài Phase 03B.

## Hiệu lực và giới hạn

**Phần bố cục đã bị thay cùng ngày.** Mục 1, 2 và 9 không còn hiệu lực: người dùng quay về bố cục đang chạy, xem [SK-PHASE-04](sk-phase-04.md). Các mục khác vẫn dùng.

ĐÃ CHỐT chín điểm trên. CHƯA CODE, CHƯA TRIỂN KHAI: chưa sửa web đang chạy, chưa merge.

ĐỀ XUẤT, chờ duyệt: bản L4 cụ thể ở [`21`](../../livrables/phase-03b-so-khach/21-layout-convergence.html) và các cách làm ở [`22`](../../livrables/phase-03b-so-khach/22-design-decisions.md).

CÒN MỞ: bấm một lần chỉ chọn ô hay mở ô để sửa như hôm nay; lần đầu để chân sổ gập hay mở; có đổi nhãn "tháng" thành "kỳ" ở cả Tổng quan và Nợ tháng không; cách chọn nhiều dòng (Q19). Hai câu đầu và Q19 cần thử với người nhập, kế hoạch ở [`23`](../../livrables/phase-03b-so-khach/23-usability-test-plan.md).

Khi triển khai sẽ thay [THANH-CHUYEN-01](thanh-chuyen-01.md) mục 1 (nút chỉ là hình). Nếu duyệt L4 như bản thử thì thay thêm mục 4 (công thức nằm giữa thanh). Tới lúc đó các quyết định trên vẫn là hành vi đang chạy.
