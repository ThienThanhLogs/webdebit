// Dữ liệu giả cho bản bấm thử trang Báo cáo tháng (BAO-CAO-THANG-01..03): báo cáo so booking với sổ web của tháng 11/2026, kèm
// Phát sinh tháng của từng khách và giá từng chuyến web. Nạp sau ban-thu-shim.js, trước script của trang. Sổ, chủ hàng, số tiền, số container đều bịa.
(() => {
'use strict';
const MONTH = '2026-11';
const day = d => `${MONTH}-${String(d).padStart(2, '0')}`;
let next = 1;
const cont = () => `MAUU${String(next++).padStart(7, '0')}`;
// [sổ, tên, mặt hàng, BIEN|BO, số cont booking, lệch {web_chua, lech_ngay, khong_booking}, phát sinh tháng].
const BOOKS = [
  [1, 'Mẫu An Phát', 'Sầu riêng', 'BIEN', 42, { web_chua: 2 }, 1386000000],
  [3, 'Mẫu Hòa Bình', 'Sầu riêng', 'BO', 28, { lech_ngay: 1 }, 532000000],
  [6, 'Mẫu Bình Minh', 'Sầu riêng', 'BIEN', 12, { khong_booking: 1 }, 410400000],
  [2, 'Mẫu Đông Á', 'Thanh long', 'BIEN', 35, {}, 980000000],
  [4, 'Mẫu Cửu Long', 'Mít', 'BIEN', 19, {}, 627000000],
  [5, 'Mẫu Tân Thành', 'Chuối', 'BO', 16, {}, 288000000],
  [7, 'Mẫu Phú Quý', 'Thanh long', 'BO', 9, {}, 154000000],
  [8, 'Mẫu Kim Long', 'Dừa', 'BIEN', 6, {}, 198000000],
  [9, 'Mẫu Sao Mai', 'Mít', 'BO', 4, {}, 0],
];
const COUNT_KEYS = ['thieu', 'khong_booking', 'lech_ngay', 'khong_ngay', 'chep', 'ngoai', 'chi_web', 'web_thieu', 'web_chua', 'cho_ngay', 'thieu_web'];
const zero = () => Object.fromEntries(COUNT_KEYS.map(key => [key, 0]));

// Giá của chuyến web như get_trip_month: đơn giá theo sổ, cứ 5 chuyến có một chuyến phụ phí; `noPrice` chuyến cuối chưa có giá (NULL,
// không phải 0).
function webTrip(date, unit, i, noPrice) {
  const base = { date, source: 'web', status: 'confirmed', debt_month: `${MONTH}-01` };
  if (noPrice || !unit) return { ...base, unit_price_vnd: null, other_fee_vnd: null, amount_vnd: null };
  const fee = i % 5 === 4 ? 1200000 : null;
  return { ...base, unit_price_vnd: String(unit), other_fee_vnd: fee === null ? null : String(fee), amount_vnd: String(unit + (fee ?? 0)) };
}

function tripRows(family, total, gaps, unit = 0, noPrice = 0) {
  const rows = [];
  for (let i = 0; i < total; i += 1) {
    const waits = i === 1 && (gaps.web_chua ?? 0) > 1;   // chuyến của ngày mai: máy tự ghi khi tới ngày (hôm nay 29/11)
    const date = waits ? day(30) : day(1 + (i * 27) % 29);
    const booking = { date, ref: `BK${String(1000 + i)}`, owner: 'CHU HANG MAU' };
    const missing = i < (gaps.web_chua ?? 0);
    const late = !missing && i < (gaps.web_chua ?? 0) + (gaps.lech_ngay ?? 0);
    const webDate = late ? day(Math.min(29, 4 + (i * 27) % 29)) : date;
    rows.push({ cont: cont(), family, booking, date: webDate, amount_vnd: null, row: null, block: null,
      status: late ? 'lech_ngay' : missing ? 'thieu' : 'khop', ...(waits ? { cho_ngay: true } : {}), web: missing ? null : webTrip(webDate, unit, i, i >= total - noPrice) });
  }
  for (let i = 0; i < (gaps.khong_booking ?? 0); i += 1) {
    rows.push({ cont: cont(), family, booking: null, date: day(12), amount_vnd: null, row: null, block: null, status: 'khong_booking', web: webTrip(day(12), unit, 4, false) });
  }
  const at = row => row.booking?.date ?? row.date;
  return rows.sort((a, b) => at(a).localeCompare(at(b)) || a.cont.localeCompare(b.cont));   // như API: theo ngày rồi container
}
// Đơn giá giả của một sổ: phát sinh chia số cont, bớt phần VAT và phí lẻ, tròn trăm nghìn.
const unitOf = (charges, total) => Math.floor(charges / total / 1.12 / 100000) * 100000;

const customers = BOOKS.map(([id, name, commodity, family, total, gaps, charges]) => {
  const counts = { ...zero(), ...gaps, cho_ngay: (gaps.web_chua ?? 0) > 1 ? 1 : 0, thieu: gaps.web_chua ?? 0, thieu_web: gaps.web_chua ?? 0 };
  const issues = counts.web_chua - counts.cho_ngay + counts.khong_booking + counts.lech_ngay + counts.khong_ngay;
  return { name, owner: null, book_id: id, rows: tripRows(family, total, gaps, unitOf(charges, total), id === 6 ? 1 : 0), booking: total, sheet: null,
    web: total - counts.web_chua + counts.khong_booking, ...counts, amount_vnd: '0', issues, commodity, families: [family],
    charges_vnd: String(charges) };
});
// Chủ hàng trên booking chưa gắn sổ web: có cont, không có tiền (ô tiền "—").
const stray = tripRows('BIEN', 3, { web_chua: 3 });
customers.splice(3, 0, { name: null, owner: 'CTY MAU XUAN', book_id: null, rows: stray, booking: 3, sheet: null, web: 0,
  ...zero(), thieu: 3, web_chua: 3, cho_ngay: 1, thieu_web: 3, amount_vnd: '0', issues: 2, commodity: null, families: ['BIEN'],
  charges_vnd: null });

const total = list => ({ booking: list.reduce((s, c) => s + c.booking, 0), sheet: null, web: list.reduce((s, c) => s + c.web, 0),
  ...Object.fromEntries(COUNT_KEYS.map(key => [key, list.reduce((s, c) => s + c[key], 0)])), amount_vnd: '0',
  issues: list.reduce((s, c) => s + c.issues, 0) });
const body = {
  month: MONTH, state: 'ok', compare: 'web', checked_at: '2026-11-29T09:05:00+07:00', now: '2026-11-29T09:40:00+07:00',
  start: '2025-12', end: '2026-11', current: true, before_book: 0,
  totals: { BIEN: total(customers.filter(c => c.families[0] === 'BIEN')), BO: total(customers.filter(c => c.families[0] === 'BO')), ALL: total(customers) },
  customers,
};
BanThu.on('GET', '/api/v7/report/month', () => body);
// Lý do máy giữ của từng chuyến web chưa có, đúng các chuyến trong `customers`.
const missing = customers.flatMap(c => c.rows.filter(row => !row.web).map((row, i) => ({ cont: row.cont, date: row.date, family: row.family,
  owner: c.owner ?? row.booking.owner, book_id: c.book_id, name: c.name, machine_book: c.book_id,
  reason: row.cho_ngay ? 'FUTURE' : c.book_id === null ? 'NO_BOOK' : i ? 'NEXT_RUN' : 'CONTAINER_REUSED_OR_CHANGED' })));
BanThu.on('GET', '/api/v7/report/month/missing', () => ({ month: MONTH, rows: missing }));
BanThu.on('GET', '/api/v7/customers', () => ({ customers: BOOKS.map(([id, name]) => ({ id, name })) }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox: { items: [] }, dashboard: { todo: { missing_price: [], pending_review: [] } }, debt: { customers: [] } }));
BanThu.on('GET', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/presence', () => ({ people: [] }));
})();
