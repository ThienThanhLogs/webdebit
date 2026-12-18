// Dữ liệu giả cho bản bấm thử trang Chuyến từ Sheet (hàng chờ chỉ xem, GET /api/v7/sheet-queue). Nạp sau ban-thu-shim.js,
// trước script của trang. Tên khách, số container, lý do đều bịa.
(() => {
'use strict';
const REASONS = ['NEEDS_CUSTOMER', 'NO_PRICE', 'DATE_MISSING', 'DUPLICATE_CONTAINER'];
const items = Array.from({ length: 18 }, (_, i) => ({
  source_row: 120 + i * 7, container: `MAUU${String(3000001 + i * 13).padStart(7, '0')}`,
  event_date: i % 6 === 2 ? null : `2026-12-${String(1 + (i % 15)).padStart(2, '0')}`, source_date: `0${1 + (i % 9)}/12/2026`,
  customer_name: i % 4 === 1 ? null : `Mẫu Thử ${1 + (i % 5)}`,
  review_status: i % 5 === 3 ? 'INVALID' : 'NEEDS_REVIEW', review_reasons: [REASONS[i % 4], ...(i % 3 === 0 ? [REASONS[(i + 1) % 4]] : [])],
}));
BanThu.on('GET', '/api/v7/sheet-queue', () => ({ snapshot_sha256: 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90', items }));
})();
