// Dữ liệu giả cho bản bấm thử trang Đòi nợ (đọc /api/v7/dashboard/debt, /reminders, /customers). Nạp sau ban-thu-shim.js, trước
// script của trang. Tên khách, số tiền đều bịa; số liệu tính từ danh sách bên dưới, không gõ tay.
(() => {
'use strict';
const AS_OF = '2026-12-17';
const ago = days => new Date(Date.UTC(2026, 11, 17 - days)).toISOString().slice(0, 10);
const MILLION = 1000000;
// [tên, mặt hàng, đường, quá hạn (triệu), tổng nợ (triệu), rủi ro, ngày từ lần trả gần nhất, tháng nợ cũ nhất, đã nhắc (ngày trước)]
const LIST = [
  ['Mẫu An Phát', 'Sầu riêng', 'CANG', 2800, 3000, 'high', 20, '2026-08', 4],
  ['Mẫu Hòa Bình', 'Sầu riêng', 'CANG', 950, 1400, 'high', 81, '2026-07', null],
  ['Mẫu Thành Đạt', 'Sầu riêng', 'CANG', 260, 350, 'watch', 12, '2026-11', 2],
  ['Mẫu Gia Hưng', 'Sầu riêng', 'CANG', 700, 1000, 'watch', 40, '2026-10', null],
  ['Mẫu Bình Minh', 'Sầu riêng', 'BO', 180, 280, 'watch', 15, '2026-11', 9],
  ['Mẫu Tây Đô', 'Sầu riêng', 'BO', 700, 700, 'high', 70, '2026-10', null],
  ['Mẫu Đông Á', 'Thanh long', null, 750, 900, 'high', 66, '2026-09', 1],
  ['Mẫu Phú Quý', 'Thanh long', null, 430, 480, 'watch', 64, '2026-09', null],
  ['Mẫu Cửu Long', 'Mít', null, 680, 750, 'high', 52, '2026-08', 15],
  ['Mẫu Sao Mai', 'Mít', null, 660, 660, 'high', 150, '2026-02', null],
  ['Mẫu Phương Nam', 'Sầu riêng', 'BO', 260, 260, 'watch', 25, '2026-10', 3],
  ['Mẫu Vĩnh Thịnh', 'Thanh long', null, 330, 330, 'watch', 48, '2026-08', null],
];
const customers = LIST.map(([name, commodity, mode, overdue, total, risk, pay, month], i) => ({
  customer_id: i + 1, name, commodity, transport_mode: mode, outstanding_vnd: String(total * MILLION), overdue_vnd: String(overdue * MILLION),
  long_overdue_vnd: String(risk === 'high' ? overdue * MILLION : 0), risk, oldest_open_month: `${month}-01`, last_receipt_date: ago(pay),
}));
const reminders = LIST.flatMap(([, , , , , , , , asked], i) => asked == null ? []
  : [{ customer_id: i + 1, last_reminded: ago(asked), reminder_count: 1 + (i % 3), last_source: 'copy-button' }]);
BanThu.on('GET', '/api/v7/dashboard/debt', () => ({ as_of: AS_OF, month: '2026-12-01', customers }));
BanThu.on('GET', '/api/v7/reminders', () => ({ reminders }));
BanThu.on('POST', '/api/v7/reminders', () => ({ ok: true, reminded_at: AS_OF }));
BanThu.on('GET', '/api/v7/customers', () => ({ customers: customers.map(({ customer_id, name }) => ({ id: customer_id, name })) }));
})();
