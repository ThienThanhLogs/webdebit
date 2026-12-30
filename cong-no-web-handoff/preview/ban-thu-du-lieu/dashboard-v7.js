// Dữ liệu giả cho bản bấm thử trang Tổng quan (DASH-11): số liệu đến 17/12/2026, 36 khách đang nợ. Hình dạng giống sổ thật đo 25/12/2026:
// vài khách giữ phần lớn nợ quá hạn, hơn mười khách đã ngừng đi hàng, các tháng tới T8 gần thu xong còn T9–T12 còn nợ nhiều. Có ba khách
// mới, sổ đã hết nợ, sổ trả thừa. Nạp sau ban-thu-shim.js, trước script của trang. Tên khách, số tiền đều bịa. Tổng, nhóm hạn trả, số
// từng tháng đều tính ra từ chính danh sách khách bên dưới, không gõ tay: trang khóa bộ lọc khi các số lệch nhau (totalsMatch).
(() => {
'use strict';
const AS_OF = '2026-12-17';
const RULE = { due_after_months: 1, long_overdue_months: 3, no_pay_days: 60, no_trip_days: 90, active_trip_days: 30,
  new_days: 60, new_no_pay_days: 30, new_unpaid_days: 45 };
const MILLION = 1000000;
const vnd = million => Math.round(million * MILLION);
const round100k = value => Math.round(value / 100000) * 100000;
const dayBefore = days => new Date(Date.UTC(2026, 11, 17 - days)).toISOString().slice(0, 10);
// Nhóm hạn trả của tháng nợ (cùng quy tắc với server, hạn sau 1 tháng): tháng 12 chưa đến hạn, tháng 11 đến hạn, 9–10 quá 1–2 tháng,
// 5–8 quá 3–6 tháng, tháng 4 trở về trước quá trên 6 tháng.
const tierOf = month => {
  const late = (2026 - Number(month.slice(0, 4))) * 12 + 12 - Number(month.slice(5, 7)) - RULE.due_after_months;
  return late < 0 ? 0 : late === 0 ? 1 : late <= 2 ? 2 : late <= 6 ? 3 : 4;
};
const sum = list => list.reduce((total, value) => total + value, 0);

// [tên, mặt hàng, cảng/bộ, nợ từng tháng (triệu), ngày từ lần trả gần nhất, ngày từ chuyến gần nhất, thêm]. Ngày null là chưa có;
// `idle`: tháng gần đây không có chuyến lẫn tiền thu; `isNew`: sổ mới (first = ngày chuyến đầu, flag, unpaid = chuyến chưa trả đủ).
const SR = 'Sầu riêng', TL = 'Thanh long';
const DEBTORS = [
  ['Mẫu An Phát', SR, 'CANG', { '2026-12': 250, '2026-11': 600, '2026-10': 2400, '2026-09': 1750 }, 9, 2],
  ['Mẫu Thiên Phú', 'Chuối', null, { '2026-04': 610, '2026-03': 370 }, 221, 226, { idle: true }],
  ['Mẫu Hòa Bình', SR, 'CANG', { '2026-12': 120, '2026-11': 420, '2026-10': 520, '2026-07': 230 }, 33, 2],
  ['Mẫu Đông Á', TL, null, { '2026-12': 180, '2026-11': 320, '2026-10': 470 }, 42, 1],
  ['Mẫu Gia Hưng', SR, 'CANG', { '2026-12': 40, '2026-11': 130, '2026-10': 310 }, 26, 4],
  ['Mẫu Sao Mai', 'Mít', null, { '2026-06': 150, '2026-05': 90 }, 136, 140, { idle: true }],
  ['Mẫu Tây Đô', SR, 'BO', { '2026-12': 30, '2026-11': 90, '2026-10': 215 }, 74, 1],
  ['Mẫu Cửu Long', 'Mít', null, { '2026-12': 260, '2026-11': 540, '2026-10': 205 }, 65, 2],
  ['Mẫu Vĩnh Thịnh', TL, null, { '2026-10': 55, '2026-08': 120 }, 54, 5],
  ['Mẫu Hải Đăng', SR, 'CANG', { '2026-06': 80, '2026-05': 45 }, 25, 121, { idle: true }],
  ['Mẫu Thiên Ân', null, null, { '2025-07': 120 }, 520, 530, { idle: true }],
  ['Mẫu Minh Châu', 'Mít', null, { '2025-01': 105 }, 760, 820, { idle: true }],
  ['Mẫu Phú Quý', TL, null, { '2026-11': 200, '2026-10': 95 }, 18, 6],
  ['Mẫu Kim Long', 'Dừa', null, { '2026-12': 60, '2026-11': 150, '2026-10': 88 }, 29, 3],
  ['Mẫu Phương Nam', SR, 'BO', { '2026-10': 84 }, 25, 4],
  ['Mẫu Nhật Quang', 'Mít', null, { '2026-12': 30, '2026-11': 110, '2026-10': 76 }, 71, 8],
  ['Mẫu Vạn Lợi', 'Chuối', null, { '2026-12': 30, '2026-10': 70 }, 36, 14],
  ['Mẫu Cổ Chiên', 'Dừa', null, { '2026-11': 90, '2026-10': 62 }, 31, 12],
  ['Mẫu Ba Tri', 'Dừa', null, { '2026-07': 58 }, 155, 160, { idle: true }],
  ['Mẫu Sơn Hà', 'Măng cụt', null, { '2026-08': 52 }, 110, 120, { idle: true }],
  ['Mẫu Long Vân', SR, 'BO', { '2026-12': 40, '2026-11': 120, '2026-10': 45 }, 9, 7],
  ['Mẫu Lộc Vừng', 'Dừa', null, { '2026-08': 40 }, 126, 131, { idle: true }],
  ['Mẫu Hòa Thuận', TL, null, { '2026-05': 36 }, 190, 196, { idle: true }],
  ['Mẫu Khởi Nghiệp', SR, 'BO', { '2026-12': 80, '2026-10': 34 }, null, 6, { isNew: { first: dayBefore(53), flag: 'no_pay', unpaid: dayBefore(53) } }],
  ['Mẫu Nhỏ Một', 'Mít', null, { '2026-03': 28 }, 210, 220, { idle: true }],
  ['Mẫu Nhỏ Hai', 'Chuối', null, { '2025-11': 21 }, 400, 410, { idle: true }],
  ['Mẫu Nhỏ Ba', SR, 'CANG', { '2026-02': 17 }, 240, 250, { idle: true }],
  ['Mẫu Nhỏ Bốn', 'Dừa', null, { '2026-01': 12 }, 300, 310, { idle: true }],
  ['Mẫu Mới Phát', TL, null, { '2026-12': 60, '2026-10': 24 }, 14, 5, { isNew: { first: dayBefore(48), flag: 'slow', unpaid: dayBefore(48) } }],
  ['Mẫu Thành Đạt', SR, 'CANG', { '2026-12': 90, '2026-11': 310 }, 12, 5],
  ['Mẫu Bình Minh', SR, 'BO', { '2026-12': 100, '2026-11': 240 }, 15, 4],
  ['Mẫu Tân Thành', 'Chuối', null, { '2026-12': 80, '2026-11': 140 }, 10, 3],
  ['Mẫu Dư Phú', 'Mít', null, { '2026-12': 60, '2026-11': 90 }, 22, 4],
  ['Mẫu Hồng Phúc', TL, null, { '2026-12': 50 }, 5, 2],
  ['Mẫu Kiến Hưng', 'Chuối', null, { '2026-12': 25 }, 6, 6],
  ['Mẫu Tân Khai', 'Chuối', null, { '2026-12': 45 }, null, 12, { isNew: { first: dayBefore(12), flag: null, unpaid: null } }],
];

const rows = DEBTORS.map(([name, commodity, mode, buckets, payDays, tripDays, extra = {}], index) => {
  const months = Object.entries(buckets).map(([month, million]) => [month, vnd(million)]).sort((a, b) => a[0].localeCompare(b[0]));
  const tiers = [0, 0, 0, 0, 0];
  for (const [month, value] of months) tiers[tierOf(month)] += value;
  const overdue = sum(tiers.slice(2));
  const longOverdue = sum(tiers.slice(3));
  // Mức rủi ro như server: có quá hạn, và quá hạn từ 3 tháng, hoặc quá 60 ngày chưa trả, hoặc quá 90 ngày không đi hàng.
  const risk = overdue <= 0 ? 'ok' : (longOverdue > 0 || payDays == null || payDays > RULE.no_pay_days || tripDays == null || tripDays > RULE.no_trip_days) ? 'high' : 'watch';
  const open = months.find(([, value]) => value > 0);
  const fresh = extra.isNew;
  return { id: index + 1, name, commodity, mode, months, tiers, total: sum(tiers), overdue, longOverdue, risk, idle: Boolean(extra.idle),
    c12: Math.max(0, vnd(buckets['2026-12'] ?? 0)),
    item: { customer_id: index + 1, name, commodity, transport_mode: mode, tiers_vnd: tiers.map(String), outstanding_vnd: String(sum(tiers)),
      overdue_vnd: String(overdue), long_overdue_vnd: String(longOverdue), risk, oldest_open_month: open ? `${open[0]}-01` : null,
      last_receipt_date: payDays == null ? null : dayBefore(payDays), last_receipt_exact: payDays == null ? null : true, pay_days: payDays,
      last_trip_date: tripDays == null ? null : dayBefore(tripDays), last_trip_exact: tripDays == null ? null : true, trip_days: tripDays,
      months: months.map(([month, value]) => ({ month: `${month}-01`, outstanding_vnd: String(value) })),
      is_new: Boolean(fresh), first_trip_day: fresh?.first ?? null, new_flag: fresh?.flag ?? null, oldest_unpaid_trip_day: fresh?.unpaid ?? null } };
});

// Sổ đã hết nợ (101–103, có phát sinh các tháng trước) và sổ trả thừa (104–106, tính riêng ngoài Còn phải thu). `flow` là phát sinh (c) và đã
// thu (r) của tháng 12, 11, 10; nợ cuối mỗi tháng suy ngược từ nợ hôm nay.
const PAID = [
  { id: 101, name: 'Mẫu Bảo Ngọc', commodity: 'Chuối', mode: null, flow: { c12: 20, r12: 260, c11: 100, r11: 50, c10: 0, r10: 0 } },
  { id: 102, name: 'Mẫu Ngọc Lan', commodity: TL, mode: null, flow: { c12: 0, r12: 180, c11: 0, r11: 0, c10: 0, r10: 0 } },
  { id: 103, name: 'Mẫu Thái Bình', commodity: SR, mode: 'BO', flow: { c12: 35, r12: 90, c11: 20, r11: 0, c10: 0, r10: 0 } },
];
const CREDITS = [[104, 'Mẫu Trả Thừa Một', 'Mít', 95], [105, 'Mẫu Trả Thừa Hai', 'Dừa', 60], [106, 'Mẫu Trả Thừa Ba', TL, 30]];

// Số tháng 12: thu bằng khoảng 4,6 lần phát sinh, chia cho khách đang nợ theo phần nợ cũ (khách ngừng hoạt động không có thu).
const charges12 = sum(rows.map(row => row.c12));
const target = round100k(charges12 * 4.6);
const weight = row => (row.idle ? 0 : Math.max(0, row.total - row.c12));
const weights = sum(rows.map(weight));
const biggest = rows.reduce((top, row) => (weight(row) > weight(top) ? row : top), rows[0]);
for (const row of rows) row.r12 = round100k(target * weight(row) / weights);
biggest.r12 += target - sum(rows.map(row => row.r12));

// Chuỗi tháng: nợ cuối tháng 12 = nợ hôm nay; đầu tháng 12 = cuối tháng 11; mỗi tháng đầu = cuối − phát sinh + đã thu.
function chain(total, flow) {
  const out = {};
  let end = total;
  for (const key of ['12', '11', '10']) {
    const prior = end - flow[`c${key}`] + flow[`r${key}`];
    out[key] = { prior, charges: flow[`c${key}`], received: flow[`r${key}`], end };
    end = prior;
  }
  return out;
}
function debtorFlow(row) {
  const bucket = month => row.months.find(([key]) => key === month)?.[1] ?? 0;
  const flow = { c12: row.c12, r12: row.r12 };
  const endNov = row.total - flow.c12 + flow.r12;
  flow.r11 = row.idle ? 0 : Math.max(0, round100k(endNov * 0.3));
  flow.c11 = Math.max(0, bucket('2026-11')) + round100k(flow.r11 / 2);
  const endOct = endNov - flow.c11 + flow.r11;
  flow.r10 = row.idle ? 0 : Math.max(0, round100k(endOct * 0.25));
  flow.c10 = Math.max(0, bucket('2026-10')) + round100k(flow.r10 / 2);
  return flow;
}
const books = [
  ...rows.map(row => ({ id: row.id, commodity: row.commodity, mode: row.mode, months: chain(row.total, debtorFlow(row)) })),
  ...PAID.map(book => ({ id: book.id, commodity: book.commodity, mode: book.mode,
    months: chain(0, Object.fromEntries(Object.entries(book.flow).map(([key, million]) => [key, vnd(million)]))) })),
];
// T10–T12 lấy từ chuỗi trên. T1–T9: phát sinh cả công ty (tỷ) bịa cho giống nhịp mùa vụ, trừ phần còn nợ rồi chia đều cho các sổ đang
// đi hàng; phần đó coi là đã trả ngay trong tháng.
const PAST = { '01': 5.4, '02': 5.6, '03': 9.8, '04': 8.8, '05': 9.5, '06': 8.1, '07': 12, '08': 11, '09': 8.7 };
const paidEarly = key => {
  const open = sum(rows.map(row => Math.max(0, row.months.find(([month]) => month === `2026-${key}`)?.[1] ?? 0)));
  return round100k((PAST[key] * 1000 * MILLION - open) / (rows.length + PAID.length));
};
const monthBooks = key => (PAST[key] ? [...rows, ...PAID].map((book, i) => {
  const open = Math.max(0, book.months?.find(([month]) => month === `2026-${key}`)?.[1] ?? 0);
  const paid = paidEarly(key) * (i % 2 ? 0.5 : 1.5);
  return { id: book.id, prior: 0, charges: open + paid, received: paid, end: open };
}) : books.map(book => ({ ...book, ...book.months[key] })).filter(book => book.charges > 0 || book.received > 0));
const monthBody = key => {
  const list = monthBooks(key);
  return { month: `2026-${key}-01`, charges_vnd: String(sum(list.map(book => book.charges))), received_vnd: String(sum(list.map(book => book.received))),
    outstanding_vnd: String(sum(list.map(book => book.end))),
    customers: list.map(book => ({ customer_id: book.id, prior_months_vnd: String(book.prior), charges_vnd: String(book.charges),
      received_vnd: String(book.received), end_of_month_vnd: String(book.end), outstanding_vnd: String(book.end) })) };
};
const KEYS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));

const total = sum(rows.map(row => row.total));
const high = rows.filter(row => row.risk === 'high');
const credit = sum(CREDITS.map(([, , , million]) => vnd(million)));
const december = monthBody('12');
const dashboard = { as_of: AS_OF, receivable: { total_vnd: String(total), customers: rows.length },
  credit: { total_vnd: String(-credit), customers: CREDITS.length }, by_commodity: [], aging: [], top_debtors: [],
  todo: { missing_price: [[2, 'Mẫu Hòa Bình', 6], [10, 'Mẫu Đông Á', 4], [14, 'Mẫu Cửu Long', 3], [101, 'Mẫu Bảo Ngọc', 1]]
    .map(([customer_id, name, count]) => ({ customer_id, name, count })), pending_review: [], no_baseline: [],
    credit: CREDITS.map(([customer_id, name, , million]) => ({ customer_id, name, credit_vnd: String(-vnd(million)) })) } };
const debt = { as_of: AS_OF, month: '2026-12-01', rule: RULE, receivable_vnd: String(total),
  due_tiers: ['not_due', 'due_this_month', 'late_1_2', 'late_3_6', 'late_over_6']
    .map((tier, i) => ({ tier, receivable_vnd: String(sum(rows.map(row => row.tiers[i]))) })),
  summary: { overdue_vnd: String(sum(rows.map(row => row.overdue))), long_overdue_vnd: String(sum(rows.map(row => row.longOverdue))),
    overdue_customers: rows.filter(row => row.risk !== 'ok').length, high_customers: high.length, high_overdue_vnd: String(sum(high.map(row => row.overdue))) },
  this_month: { month: '2026-12-01', charges_vnd: december.charges_vnd, received_vnd: december.received_vnd,
    customers: december.customers.map(book => ({ customer_id: book.customer_id, charges_vnd: book.charges_vnd, received_vnd: book.received_vnd,
      commodity: books.find(item => item.id === book.customer_id).commodity, transport_mode: books.find(item => item.id === book.customer_id).mode })) },
  customers: rows.map(row => row.item) };
const customers = [...rows, ...PAID.map(book => ({ id: book.id, name: book.name, commodity: book.commodity, mode: book.mode })),
  ...CREDITS.map(([id, name, commodity]) => ({ id, name, commodity, mode: null }))]
  .map(row => ({ id: row.id, name: row.name, commodity: row.commodity, transport_mode: row.mode }));

BanThu.on('GET', '/api/v7/dashboard', () => dashboard);
BanThu.on('GET', '/api/v7/dashboard/debt', () => debt);
BanThu.on('GET', '/api/v7/customers', () => ({ customers }));
BanThu.on('GET', '/api/v7/month-end-totals', () => ({ months: KEYS.map(monthBody).map(({ customers: _, ...month }) => month) }));
// Mười hai tháng của 2026 có khách; tháng khác không có ai (như máy chủ với tháng chưa có số).
BanThu.on('GET', '/api/v7/month-customers', (_body, query) => {
  const month = query.get('month') ?? '';
  const key = KEYS.find(item => month.startsWith(`2026-${item}`));
  return key ? monthBody(key) : { month, charges_vnd: '0', received_vnd: '0', outstanding_vnd: '0', customers: [] };
});
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox: { items: [] }, dashboard,
  debt: { customers: rows.map(({ id, name, commodity, mode }) => ({ customer_id: id, name, commodity, transport_mode: mode })) } }));
BanThu.on('GET', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/presence', () => ({ people: [] }));
})();
