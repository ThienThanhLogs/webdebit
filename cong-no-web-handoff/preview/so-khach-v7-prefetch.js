/* Sổ khách V7 bản live — bắt đầu GET sổ ngay khi trang mở (MO-SO-NHANH-01, 4/11/2026).
 *
 * Thẻ <script> này đứng đầu <head>, trước CSS và 36 file JS của trang: GET /api/v7/ledger chạy song song với việc tải
 * các file đó thay vì đợi tải xong (đo trên hao 4/11/2026: tải file 330–500 ms, GET sổ 155–670 ms, trước đây cộng dồn).
 * Cất promise ở window.SoKhachV7Prefetch; so-khach-v7-api.js dùng phản hồi sổ đúng một lần cho cùng mã khách.
 * Danh sách khách cũng tải song song từ đây, CongNoNet.customers dùng chung cho menu/presence/sổ. Không vẽ ở đây.
 * MO-SO-NHANH-04 (2/12/2026): ảnh chứng từ và trạng thái bảng giá của sổ cũng đọc từ đây thay vì đợi sổ về rồi mới gọi; phần
 * ảnh (so-khach-v7-images-ui.js) và bảng giá (so-khach-v7-price-ui.js) lấy phản hồi đúng một lần qua take(tên, mã khách). */
(() => {
  'use strict';
  if (typeof fetch !== 'function' || typeof location === 'undefined' || typeof window === 'undefined') return;
  const customerId = new URLSearchParams(location.search).get('customer');
  const start = path => {
    const promise = fetch(path, { cache: 'no-store' });
    promise.catch(() => {});   // lỗi mạng báo ở lần đọc của trang, không thành "unhandled rejection" ở đây
    return promise;
  };
  window.SoKhachV7Prefetch = { customerId, customers: start('/api/v7/customers'), startedAt: Date.now() };
  if (!customerId) return;
  const id = encodeURIComponent(customerId);
  window.SoKhachV7Prefetch.response = start(`/api/v7/ledger?customer=${id}`);
  const extra = { images: start(`/api/v7/receipt-images?customer=${id}`), prices: start(`/api/v7/price-table/status?customer=${id}`) };
  window.SoKhachV7Prefetch.take = (name, forCustomer) => {
    if (!Object.hasOwn(extra, name)) return null;
    const promise = String(forCustomer) === customerId ? extra[name] : null;
    extra[name] = null;
    return promise;
  };
})();
