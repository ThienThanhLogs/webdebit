// Dữ liệu giả cho bản bấm thử trang Nợ tháng (AUDIT-UX-1217): ma trận ba năm và chi tiết từng tháng, đủ các ca số dư: còn nợ, trả trước,
// tháng âm dương bù nhau, số dư đầu khớp và không khớp phép trừ, tiền thu trừ vào tháng khác, tháng đã thu đủ. Nạp sau ban-thu-shim.js,
// trước script của trang. Tên khách, số tiền, số container đều bịa.
(() => {
'use strict';
const TR = 1000000;
// [mã sổ, tên, mặt hàng, phương thức, { 'năm-tháng': số dư triệu đồng }, tên khác]
const BOOKS = [
  [1, 'Mẫu An Phát', 'Sầu riêng', 'CANG', { '2026-9': 410, '2026-10': 385.5, '2026-11': 620, '2026-12': 148 }, ['ANPHAT']],
  [2, 'Mẫu Đông Á 東亞', 'Sầu riêng', 'CANG', { '2024-8': 96, '2025-11': 310, '2026-10': 275, '2026-12': 92 }, ['Đông Á Logistics']],
  [3, 'Mẫu Hòa Bình', 'Sầu riêng', 'BO', { '2026-11': 264, '2026-12': 187 }],
  [4, 'Mẫu Cửu Long', 'Chuối', 'CANG', { '2025-2': -4.2 }],
  [5, 'Mẫu Tân Thành', 'Chuối', 'CANG', { '2026-11': 71, '2026-12': 45.6 }],
  [6, 'Mẫu Bình Minh', 'Chuối', 'CANG', { '2025-5': 12, '2025-6': -12, '2026-12': 14.2 }],
  [7, 'Mẫu Phú Quý', 'Thanh long', 'BO', { '2026-8': 54, '2026-9': 71.3, '2026-12': 45 }],
  [8, 'Mẫu Kim Long', 'Dừa', 'CANG', { '2026-12': -18 }],
  [9, 'Mẫu Sao Mai', 'Mít', 'BO', { '2025-12': 41, '2026-3': 33 }],
  [10, 'Mẫu Hoa Nam', 'Mít', 'CANG', { '2024-12': 128.5 }],
  [11, 'Mẫu Lộc Phát', null, null, { '2026-12': 9.7 }],
  [12, 'Mẫu Thiên Phúc', 'Thanh long', 'CANG', { '2026-10': 152, '2026-11': 208, '2026-12': 176 }],
  [13, 'Mẫu Gia Hưng', 'Sầu riêng', 'CANG', { '2026-11': 98, '2026-12': 305 }],
  [14, 'Mẫu Minh Châu 明珠', 'Sầu riêng', 'BO', { '2026-7': 22, '2026-12': 84 }],
  // Sổ lớn: đủ các bậc màu đậm (từ 1, 2 và 4 tỷ); thiếu sổ này thì chữ trắng trên ô đậm không ai đo.
  [15, 'Mẫu Vạn Xuân', 'Sầu riêng', 'CANG', { '2026-9': 5200, '2026-10': 4100, '2026-11': 2900, '2026-12': 1400 }],
];
const vnd = million => BigInt(Math.round(million * TR));
const balance = (book, year, month) => vnd(book[4][`${year}-${month}`] ?? 0);
const total = (book, year) => Object.entries(book[4]).filter(([key]) => year == null || key.startsWith(`${year}-`)).reduce((sum, [, value]) => sum + vnd(value), 0n);
const pad = n => String(n).padStart(2, '0');

function matrix(params) {
  const year = Number(params.get('year'));
  const customers = BOOKS.map(book => ({ customer_id: book[0], name: book[1], commodity: book[2], transport_mode: book[3],
    months: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(i + 1), String(balance(book, year, i + 1))])),
    total_year_vnd: String(total(book, year)), total_all_vnd: String(total(book)), oldest_open_month: null }));
  const add = key => String(customers.reduce((sum, row) => sum + BigInt(row[key]), 0n));
  return { as_of: '2026-12-17', year, years_available: [2024, 2025, 2026], customers, grand_total_year_vnd: add('total_year_vnd'), grand_total_all_vnd: add('total_all_vnd') };
}

// Chi tiết mặc định: phát sinh = số dư + một phiếu thu 20 triệu trừ đúng vào tháng. Vài ô có cách ra số riêng.
const SPECIAL = {
  // Tháng sổ gốc, số dư đầu đúng bằng phát sinh trừ đã thu (ca NT-02): khách trả thừa.
  '4:2025-2': { charges: 52.3, received: 56.5, allocated: 0, opening: true },
  // Tháng sổ gốc, số dư đầu không bằng phép trừ: tiền thu tháng khác đã trừ vào trong sổ gốc.
  '10:2024-12': { charges: 180, received: 30, allocated: 0, opening: true },
  // Phiếu thu tháng 12 trừ vào nợ tháng 10 trước.
  '1:2026-10': { charges: 435.5, received: 0, allocated: 50 },
  '1:2026-12': { charges: 148, received: 50, allocated: 0, into: '2026-10-01' },
  // Tháng đã thu đủ.
  '3:2026-10': { charges: 58, received: 58, allocated: 58 },
};
function detail(params) {
  const id = Number(params.get('customer')), month = params.get('month');
  const book = BOOKS.find(row => row[0] === id), year = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  const left = balance(book, year, m), key = `${id}:${year}-${m}`;
  const own = SPECIAL[key] ?? (left > 0n ? { charges: Number(left) / TR + 20, received: 20, allocated: 20 } : left < 0n ? { charges: 30, received: 30 - Number(left) / TR, allocated: 30 - Number(left) / TR } : { charges: 0, received: 0, allocated: 0 });
  const charges = vnd(own.charges), received = vnd(own.received);
  const half = charges / 2n;
  const trip = (n, amount) => ({ id: id * 1000 + n, month, event_date: `${month.slice(0, 8)}${pad(3 + n * 4)}`, container: `MAUU${String(id * 100000 + m * 100 + n).padStart(7, '0')}`, carrier: 'WHL', status: 'confirmed',
    unit_price_vnd: String(amount), other_fee_vnd: null, amount_vnd: String(amount), historical: Boolean(own.opening) });
  return { status: 'active', customer_id: id, month, outstanding_vnd: String(left), charges_vnd: String(charges), received_vnd: String(received), allocated_vnd: String(vnd(own.allocated)),
    opening: Boolean(own.opening), credit_applied_vnd: '0',
    receipts: received && !own.opening ? [{ id: id * 10, pid: `PH-${pad(id)}${pad(m)}`, date: `${month.slice(0, 8)}20`, method: 'bank', reference: 'TT TIEN CUOC', amount_vnd: String(received), counterparty_name: null,
      allocations: [{ month: own.into ?? month, kind: 'debt', amount_vnd: String(received) }] }] : [],
    trips: charges ? [trip(1, half), trip(2, charges - half)] : [] };
}
BanThu.on('GET', '/api/v7/receivables/matrix', (_body, params) => matrix(params));
BanThu.on('GET', '/api/v7/receivables/detail', (_body, params) => detail(params));
BanThu.on('GET', '/api/v7/customers', () => ({ customers: BOOKS.map(book => ({ id: book[0], name: book[1], display_name: book[1], commodity: book[2], transport_mode: book[3], aliases: book[5] ?? [] })) }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox: { items: [] }, dashboard: { todo: { missing_price: [], pending_review: [] } }, debt: { customers: [] } }));
BanThu.on('GET', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/presence', () => ({ people: [] }));
})();
