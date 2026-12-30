// Dữ liệu giả cho bản bấm thử trang Doanh thu (DOANH-THU-01): bịa hoàn toàn, sinh từ hạt cố định, không lấy từ sổ hay file nào.
(() => {
'use strict';
const YEAR = '2026';
let seed = 20261;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const PRICE = { chuoi: 29, sau_dong: 67, sau_tuoi: 18, sau: 40, thanh_long: 33, dua: 26, xoai: 24, mit: 31, khac: 35, chua_ghi: 20 };
const SEASON = { chuoi: [8, 8, 12, 11, 9, 6, 7, 6, 6, 6, 7, 9], sau_dong: [3, 4, 7, 8, 9, 6, 14, 13, 10, 6, 3, 2], sau_tuoi: [1, 1, 3, 4, 14, 24, 17, 18, 10, 8, 3, 1],
  thanh_long: [7, 5, 6, 5, 5, 5, 4, 4, 5, 6, 8, 9], dua: [4, 4, 5, 5, 4, 4, 4, 3, 3, 3, 4, 4] };
const FLAT = [1, 1, 2, 1, 1, 2, 1, 1, 1, 1, 1, 1];
// [tên, loại hàng, đường, cỡ, loại hàng thứ hai]
const BOOKS = [['An Bình 安平 - Chuối', 'chuoi', 'bien', 7.1], ['Hoàng Gia Fruit', 'sau_dong', 'bien', 4.4, 'mit'], ['Đại Phát 大发', 'chuoi', 'bien', 5.2], ['Đường bộ Tân Lộc', 'sau_tuoi', 'bo', 3.1],
  ['Minh Khôi - Sầu riêng', 'sau_dong', 'bien', 2.9, 'sau_tuoi'], ['Phương Đông 东方', 'thanh_long', 'bien', 3.8], ['Đường bộ Hải Yến', 'sau_tuoi', 'bo', 2.4, 'sau'], ['Việt Xanh', 'chuoi', 'bien', 3.3],
  ['Sông Tiền - Dừa', 'dua', 'bien', 3.6], ['Thuận Thiên 顺天 - Sầu riêng', 'sau_tuoi', 'bien', 1.1], ['Trường Sơn Export', 'chuoi', 'bien', 2.6], ['Lộc Phát 禄发', 'sau_dong', 'bien', 1.3],
  ['Đường bộ Bảo Ngọc', 'sau_tuoi', 'bo', 1.5], ['Nam Hưng - Thanh long', 'thanh_long', 'bien', 2.1], ['Hưng Thịnh 兴盛', 'chuoi', 'bien', 1.7], ['Đường bộ Kim Long', 'sau_dong', 'bo', 0.35],
  ['Cát Tường', 'dua', 'bien', 1.2], ['Tâm Đức', 'xoai', 'bien', 2.2], ['Đường bộ Phú Quý', 'thanh_long', 'bo', 0.9], ['Mỹ Lộc Trading Xuất Nhập Khẩu', 'chuoi', 'bien', 0.9], ['Bình Minh', 'khac', 'bien', 0.9], ['Á Châu 亚洲', 'chua_ghi', 'khac', 0.4]];
const rows = [];
const add = (customer_id, m, goods, route, size) => {
  const conts = Math.round(size * (SEASON[goods] ?? FLAT)[m] * (0.75 + rnd() * 0.5) * 1.18);
  if (!conts) return;
  const unpriced = m === 11 ? Math.min(conts, Math.round(conts * (0.55 + rnd() * 0.35))) : rnd() > 0.985 ? 1 : 0;
  rows.push({ customer_id, month: `${YEAR}-${String(m + 1).padStart(2, '0')}`, goods, route, conts, unpriced, amount_vnd: String(Math.round((conts - unpriced) * PRICE[goods] * (0.93 + rnd() * 0.16) * 10) * 100000) });
};
BOOKS.forEach(([, goods, route, size, more], at) => {
  for (let m = 0; m < 12; m += 1) { add(at + 1, m, goods, route, size); if (more) add(at + 1, m, more, route, size / 3); }
});
const loose = (customer_id, month, amount) => rows.push({ customer_id, month: `${YEAR}-${month}`, goods: null, route: null, conts: 0, unpriced: 0, amount_vnd: String(amount) });
loose(4, '05', 14600000); loose(7, '06', 21350000); loose(1, '10', -12000000);
// Nút ↻: giả một lượt tính 4 giây, xong thì giờ số liệu đổi.
let asked = 0, checked = '2026-12-27T09:05:30+07:00';
const refresh = () => {
  if (asked && Date.now() - asked > 4000) { asked = 0; checked = '2026-12-27T09:15:10+07:00'; }
  return { state: asked ? 'running' : 'idle' };
};
BanThu.on('GET', '/api/v7/revenue/refresh', refresh);
BanThu.on('POST', '/api/v7/revenue/refresh', () => { asked ||= Date.now(); return refresh(); });
BanThu.on('GET', '/api/v7/revenue', (body, query) => {
  const year = query.get('year') ?? YEAR;
  const mine = year === YEAR ? rows : [];
  return { year, state: 'ok', checked_at: checked, now: '2026-12-27T09:15:00+07:00', month: '2026-12', years: ['2025', YEAR],
    books: Object.fromEntries(mine.length ? BOOKS.map(([name], at) => [at + 1, `Mẫu ${name}`]) : []), rows: mine };
});
BanThu.on('GET', '/api/v7/customers', () => ({ customers: BOOKS.map(([name], at) => ({ id: at + 1, name: `Mẫu ${name}` })) }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox: { items: [] }, dashboard: { todo: { missing_price: [], pending_review: [] } }, debt: { customers: [] } }));
})();
