/* Sổ khách V7 bản live — bắt đầu GET sổ ngay khi trang mở (MO-SO-NHANH-01, 4/11/2026).
 *
 * Thẻ <script> này đứng đầu <head>, trước CSS và 36 file JS của trang: GET /api/v7/ledger chạy song song với việc tải
 * các file đó thay vì đợi tải xong (đo trên hao 4/11/2026: tải file 330–500 ms, GET sổ 155–670 ms, trước đây cộng dồn).
 * Cất promise ở window.SoKhachV7Prefetch; so-khach-v7-api.js dùng phản hồi sổ đúng một lần cho cùng mã khách.
 * Danh sách khách cũng tải song song từ đây, CongNoNet.customers dùng chung cho menu/presence/sổ. Không vẽ ở đây. */
(() => {
  'use strict';
  if (typeof fetch !== 'function' || typeof location === 'undefined' || typeof window === 'undefined') return;
  const customerId = new URLSearchParams(location.search).get('customer');
  const customers = fetch('/api/v7/customers', { cache: 'no-store' });
  customers.catch(() => {});
  window.SoKhachV7Prefetch = { customerId, customers, startedAt: Date.now() };
  if (!customerId) return;
  const response = fetch(`/api/v7/ledger?customer=${encodeURIComponent(customerId)}`, { cache: 'no-store' });
  response.catch(() => {});   // lỗi mạng báo ở lần đọc của trang, không thành "unhandled rejection" ở đây
  window.SoKhachV7Prefetch.response = response;
})();
