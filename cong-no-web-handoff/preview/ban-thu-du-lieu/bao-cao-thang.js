// Dữ liệu giả cho bản bấm thử trang Đối chiếu chuyến (DOI-CHIEU-01): kết quả so booking với sổ web của tháng 11/2026. Số khách, số chuyến
// mỗi khách, độ dài tên giống hình dạng một tháng thật; sổ, chủ hàng, số tiền, số container đều bịa. Nạp sau ban-thu-shim.js, trước script của trang.
(() => {
'use strict';
const MONTH = '2026-11';
const day = d => `${MONTH}-${String(d).padStart(2, '0')}`;
// [tên, số chuyến, đơn giá (0: chưa nhập giá), thêm]. Thêm: `vat` có VAT tính trên tổng tháng, `trong` số chuyến cuối chưa giá.
const BOOKS = [
  ['An Phát', 3, 32900000], ['Ba Vì', 1, 42400000], ['Bến Tre 168', 2, 0], ['Bình Minh 明日', 4, 32900000], ['Cẩm Tú 锦秀', 6, 32900000, { vat: true }],
  ['Cửu Long', 1, 84900000], ['Diệp Lục', 2, 28500000], ['Đại Lộc', 8, 0], ['Đông Á', 32, 28500000, { trong: 3 }], ['Đồng Tâm', 1, 19000000],
  ['Gia Lâm', 5, 19000000], ['Hải Yến', 17, 42500000], ['Hòa Bình - THANH LONG', 21, 33000000, { vat: true }], ['Hoa Sen', 1, 28500000], ['Hồng Hạc', 4, 0],
  ['Khánh An', 1, 33000000], ['Kim Long 金龙 - CHUỐI', 20, 19000000], ['Lam Sơn', 2, 42500000], ['Lộc Vừng', 3, 28500000], ['Minh Khai', 10, 33000000, { trong: 1 }],
  ['Mỹ Lệ', 1, 19000000], ['Nam Hải', 1, 0], ['Ngọc Lan 玉兰', 9, 42500000], ['Ô Môn', 2, 28500000], ['Phú Quý', 15, 28500000], ['Phước Thịnh', 1, 33000000],
  ['Phương Nam', 4, 19000000], ['Quả Ngọt - SẦU RIÊNG', 71, 85000000, { trong: 12 }], ['Quang Vinh', 6, 0], ['Rạng Đông', 1, 42500000], ['Sao Mai', 13, 28500000],
  ['Sông Tiền', 2, 33000000], ['Tân Thành', 18, 19000000], ['Thái Hà', 5, 42500000], ['Thiên Ân - MÍT', 11, 28500000], ['Trường Xuân 长春', 7, 33000000],
  ['Tuyết Mai - DỪA', 20, 15500000], ['Vạn Hưng', 19, 42500000], ['Việt Hương', 4, 28500000], ['Xuân Lộc', 2, 33000000], ['Yên Bình', 1, 0],
];
let next = 1;
const cont = () => `MAUU${String(next++).padStart(7, '0')}`;
const row = (name, date, extra = {}) => ({ cont: cont(), family: 'BIEN', status: 'khop', date, amount_vnd: null, row: null, block: null,
  booking: { date, ref: `BK${1000 + next}`, owner: `Mẫu ${name}` }, web: null, ...extra });
const price = (date, unit, fee = null, extra = {}) => ({ date, source: 'web', status: 'confirmed', debt_month: `${MONTH}-01`, unit_price_vnd: unit ? String(unit) : null,
  other_fee_vnd: unit && fee ? String(fee) : null, amount_vnd: unit ? String(unit + (fee ?? 0)) : null, ...extra });
const lack = (name, date, extra = {}) => row(name, date, { status: 'thieu', ...extra });

const customers = BOOKS.map(([name, size, unit, more = {}], at) => {
  const rows = Array.from({ length: size }, (_, i) => {
    const date = day(1 + (i * 27) % 29);
    return row(name, date, { web: price(date, i >= size - (more.trong ?? 0) ? 0 : unit, i % 5 === 4 ? 1200000 : null) });
  });
  return { name: `Mẫu ${name}`, owner: null, book_id: at + 1, commodity: null, families: ['BIEN'], rows, vat: more.vat };
});
const of = name => customers.find(item => item.name === `Mẫu ${name}`).rows;
of('Bình Minh 明日').push(lack('Bình Minh 明日', day(2)));
of('Cẩm Tú 锦秀').push(lack('CTY CAM TU 422', day(12)));
of('Diệp Lục').push(row('Diệp Lục', day(3), { web: price(day(3), 28500000, null, { debt_month: '2026-10-01' }) }));   // tính vào nợ tháng trước
of('Đồng Tâm').push(row('Đồng Tâm', day(9), { web: price(day(9), 0, null, { status: 'pending_review' }) }));
of('Gia Lâm').push(row('Gia Lâm', day(6), { web_khong_ngay: true }));   // web không ghi ngày: giá nằm ở `khac_ngay`
const other = (at, date, amount) => ({ cont: at ?? cont(), date, status: 'confirmed', unit_price_vnd: String(amount), other_fee_vnd: null, amount_vnd: String(amount) });
const LATE = { 'Mẫu Gia Lâm': [other(of('Gia Lâm').at(-1).cont, null, 19000000)], 'Mẫu Phương Nam': [other(null, '2026-10-29', 19000000)] };   // chuyến tháng trước tính tháng này
of('Khánh An').push(lack('Khánh An', day(30), { cho_ngay: true }));   // hôm nay 29/11: chưa tới ngày, không phải thiếu
of('Hải Yến').push(row('Hải Yến', day(14), { status: 'khong_booking', booking: null, web: price(day(14), 42500000) }));
of('Đông Á').push(row('Đông Á', day(20), { status: 'lech_ngay', booking: { date: day(11), ref: 'BK3001', owner: 'Mẫu Đông Á' }, web: price(day(20), 28500000) }));
of('Thái Hà').push(row('Thái Hà', day(18), { status: 'ngoai', booking: null, web: price(day(18), 9000000) }));   // hàng nhập: không có booking để so
for (const item of customers) {
  const sum = item.rows.reduce((n, r) => n + (r.web?.debt_month === `${MONTH}-01` ? Number(r.web.amount_vnd ?? 0) : 0), 0);
  item.khac_ngay = LATE[item.name] ?? [];
  item.charges_vnd = String((item.vat ? Math.round(sum * 1.08) : sum) + item.khac_ngay.reduce((n, t) => n + Number(t.amount_vnd), 0));
}
// Chủ hàng trên booking chưa gắn sổ web: có chuyến, không có sổ nên không có tiền.
customers.push({ name: null, owner: 'CTY MAU XUAN', book_id: null, commodity: null, families: ['BIEN'], charges_vnd: null, rows: [lack('Xuân', day(5), { booking: { date: day(5), ref: 'BK2001', owner: 'CTY MAU XUAN' } })] });

BanThu.on('GET', '/api/v7/report/month', () => ({ month: MONTH, state: 'ok', compare: 'web', checked_at: '2026-11-29T09:05:00+07:00',
  now: '2026-11-29T09:40:00+07:00', start: '2025-12', end: '2026-11', current: true, before_book: 0, totals: {}, customers }));
// Lý do máy giữ của từng chuyến web chưa có, đúng các chuyến trong `customers`.
const REASONS = { 'Mẫu Bình Minh 明日': 'NEXT_RUN', 'Mẫu Cẩm Tú 锦秀': 'NO_BOOK' };
const missing = customers.flatMap(c => c.rows.filter(r => r.status === 'thieu').map(r => ({ cont: r.cont, date: r.date, family: r.family, owner: r.booking.owner,
  book_id: c.book_id, name: c.name, machine_book: null, reason: r.cho_ngay ? 'FUTURE' : REASONS[c.name] ?? 'NO_BOOK' })));
BanThu.on('GET', '/api/v7/report/month/missing', () => ({ month: MONTH, rows: missing }));
BanThu.on('GET', '/api/v7/customers', () => ({ customers: customers.filter(c => c.book_id).map(c => ({ id: c.book_id, name: c.name })) }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox: { items: [] }, dashboard: { todo: { missing_price: [], pending_review: [] } }, debt: { customers: [] } }));
BanThu.on('GET', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/presence', () => ({ people: [] }));
})();
