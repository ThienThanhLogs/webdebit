// Dữ liệu giả cho bản bấm thử trang Bảng thu (audit 17/12/2026, BT-01..BT-05): tháng 12/2026 có phiếu trừ vào hai tháng nợ và phiếu
// đã hủy, tháng 7/2026 có dòng Sheet không rõ ngày. Nạp sau ban-thu-shim.js, trước script của trang. Sổ, số tiền, ghi chú đều bịa.
(() => {
'use strict';
const AS_OF = '2026-12-17', TODAY = '2026-12-01';
const BOOKS = [[1, 'Mẫu An Phát', 'Sầu riêng', 'CANG'], [2, 'Mẫu Đông Á', 'Thanh long', null], [3, 'Mẫu Hòa Bình', 'Sầu riêng', 'BO'], [4, 'Mẫu Cửu Long', 'Mít', null],
  [5, 'Mẫu Tân Thành', 'Chuối', null], [6, 'Mẫu Bình Minh', 'Sầu riêng', 'CANG'], [7, 'Mẫu Phú Quý', 'Dừa', null]];
const nameOf = id => BOOKS.find(book => book[0] === id)[1];
const debt = (month, amount) => ({ month: `${month}-01`, kind: 'debt', amount_vnd: String(amount) });
let next = 100;
const web = (customer_id, date, amount, allocations, note = 'CK') => ({ source: 'web', id: (next += 1), pid: `PH-${next}`, customer_id, name: nameOf(customer_id), date,
  book_month: `${date.slice(0, 7)}-01`, amount_vnd: String(amount), method: 'THU TIỀN', note, allocations });
const sheet = (customer_id, date, amount, block, note) => ({ source: 'sheet', id: (next += 1), pid: null, customer_id, name: nameOf(customer_id), date,
  book_month: `${block}-01`, amount_vnd: String(amount), method: null, note, allocations: [] });
const sum = rows => rows.reduce((total, row) => total + Number(row.amount_vnd), 0);

function book(month, dated, undated, voided) {
  const dates = [...new Set(dated.map(row => row.date))].sort().reverse();
  const days = dates.map(date => { const rows = dated.filter(row => row.date === date); return { date, rows, count: rows.length, total_vnd: String(sum(rows)) }; });
  const customers = [...new Set([...dated, ...undated].map(row => row.customer_id))].map(id => {
    const mine = dated.filter(row => row.customer_id === id), off = undated.filter(row => row.customer_id === id);
    return { customer_id: id, name: nameOf(id), total_vnd: String(sum(mine)), count: mine.length, undated_vnd: String(sum(off)), undated_count: off.length,
      last_date: mine.map(row => row.date).sort().at(-1) ?? null, book_month: [...mine, ...off].map(row => row.book_month).sort().at(-1) };
  }).sort((a, b) => b.total_vnd - a.total_vnd || b.undated_vnd - a.undated_vnd);
  const today = days.find(day => day.date === AS_OF);
  return { month: `${month}-01`, as_of: AS_OF, today_month: TODAY, days, undated, customers, offsets: [], voided,
    summary: { total_vnd: String(sum(dated)), count: dated.length, customers: customers.filter(row => row.count).length, undated_vnd: String(sum(undated)), undated_count: undated.length,
      today_vnd: today?.total_vnd ?? '0', today_count: today?.count ?? 0, has_sheet: [...dated, ...undated].some(row => row.source === 'sheet') } };
}
const gone = (customer_id, date, amount, voided_on, void_reason) => ({ pid: `PH-${(next += 1)}`, customer_id, name: nameOf(customer_id), date, amount_vnd: String(amount), voided_on, void_reason });
const BOOK = {
  '2026-12': book('2026-12', [
    web(2, '2026-12-16', 246500000, [debt('2026-11', 246500000)]), web(5, '2026-12-16', 88000000, [debt('2026-10', 88000000)], 'CK đợt 2'),
    web(1, '2026-12-15', 940000000, [debt('2026-08', 700000000), debt('2026-09', 240000000)], 'CK nợ cũ'), web(6, '2026-12-15', 135300000, [debt('2026-11', 135300000)]),
    web(3, '2026-12-11', 310000000, [debt('2026-09', 120000000), debt('2026-10', 190000000)]), web(4, '2026-12-08', 64700000, [debt('2026-11', 64700000)], 'Tiền mặt'),
    web(7, '2026-12-03', 52000000, [debt('2026-11', 52000000)])],
  [], [gone(2, '2026-12-16', 246500001, '2026-12-16', 'gõ nhầm số'), gone(1, '2026-12-09', 94000000, '2026-12-12', 'nhập trùng')]),
  '2026-07': book('2026-07', [sheet(1, '2026-07-31', 392000000, '2026-06', '31/07 tt'), sheet(4, '2026-07-18', 71500000, '2026-07', '18/07'), sheet(5, '2026-07-04', 48000000, '2025-10', '04/07 trả nợ cũ')],
    [sheet(2, null, 130000000, '2026-07', 'da tt'), sheet(3, null, 96400000, '2026-07', ''), sheet(5, null, 22000000, '2026-07', 'ck')], []),
  '2026-02': book('2026-02', [], [sheet(6, null, 57000000, '2026-02', 'da tt'), sheet(7, null, 18500000, '2026-02', '')], []),
};
const months = Object.values(BOOK).map(({ month, summary }) => ({ month, total_vnd: summary.total_vnd, count: summary.count, undated_vnd: summary.undated_vnd, undated_count: summary.undated_count }));
BanThu.on('GET', '/api/v7/receipt-book', (body, query) => {
  const month = (query.get('month') ?? TODAY).slice(0, 7);
  return { ...(BOOK[month] ?? book(month, [], [], [])), months };
});
BanThu.on('GET', '/api/v7/customers', () => ({ customers: BOOKS.map(([id, name, commodity, transport_mode]) => ({ id, name, commodity, transport_mode })) }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox: { items: [] }, dashboard: { todo: { missing_price: [], pending_review: [] } }, debt: { customers: [] } }));
BanThu.on('GET', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/presence', () => ({ people: [] }));
})();
