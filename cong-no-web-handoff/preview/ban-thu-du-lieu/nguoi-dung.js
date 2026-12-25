// Dữ liệu giả cho bản bấm thử trang Người dùng (QUYEN-02). Nạp sau ban-thu-shim.js, trước script của trang.
// Mọi login, tên gọi bịa (địa chỉ @mau.test); không có người thật.
(() => {
'use strict';
const ago = minutes => new Date(Date.now() - minutes * 60000).toISOString();
const user = (login, name, role, extra = {}) => ({ login, name, role, online: false, me: false, fixed: false, last_seen: null, ...extra });
const users = [
  user('quanly@mau.test', 'Quản lý Mẫu', 'admin', { me: true, fixed: true, online: true, last_seen: ago(1) }),
  user('lan@mau.test', 'Lan', 'user', { last_seen: ago(95) }),
  user('minh@mau.test', 'Minh', 'user', { last_seen: ago(60 * 30) }),
  user('hoa@mau.test', '', 'user', { last_seen: ago(60 * 24 * 6) }),
  user('thu@mau.test', 'Thu', 'admin', { last_seen: null }),
];
const denied = [{ login: 'xinvao@mau.test', count: 3, last_at: ago(180) }, { login: 'khach2@mau.test', count: 1, last_at: ago(60 * 20) }];
const history = ['add', 'role', 'name', 'remove', 'add', 'role', 'add'].map((action, i) => ({
  action, login: users[1 + (i % 4)].login, actor: i % 3 ? 'quanly@mau.test' : 'may-chu', at: ago(60 * (i + 2)),
  before: action === 'add' ? {} : { role: 'user', name: 'Cũ' }, after: { role: action === 'role' ? 'admin' : 'user', name: 'Mới' },
}));
BanThu.on('GET', '/api/v7/admin/users', () => ({ configured: true, broken: false, version: 'v1', seen_since: '2026-12-03', users, denied, history }));
// Cột Bot WeChat (WECHAT-BOT-01 mục 10): đủ các tình trạng, kèm một người không còn vào được web.
const link = extra => ({ luc: Date.now() - 2880 * 60000, co_dinh: false, tt: 'online', het_phien: false, tin_cuoi: Date.now() - 14 * 60000, ...extra });
const off = { co_dinh: false, boi: null, luc: null, noi: null };
const on = { duoc: true, co_dinh: false, boi: 'quanly@mau.test', luc: Date.now() - 3000 * 60000, noi: null };
const wechat = {
  'quanly@mau.test': { ...on, co_dinh: true, boi: null, luc: null, noi: link({ co_dinh: true, luc: null }) },
  'lan@mau.test': { ...on, noi: link({ tin_cuoi: Date.now() - 1700 * 60000 }) },
  'minh@mau.test': on,
  'thu@mau.test': { ...on, noi: link({ het_phien: true, tt: 'login_required' }) },
  'cu@mau.test': { ...on, noi: link({ tin_cuoi: null }) },
};
const nguoi = () => [...users.map(item => ({ login: item.login, ten: item.name, vai_tro: item.role, me: item.me, vao_web: true, duoc: item.login in wechat, ...(wechat[item.login] ?? off) })),
  ...Object.keys(wechat).filter(login => !users.some(item => item.login === login)).map(login => ({ login, ten: null, vai_tro: null, me: false, vao_web: false, ...wechat[login] }))];
const bot = () => ({ nguoi: nguoi(), kenh: true, tien_nano_usd: 120000000, tran_nano_usd: 1000000000 });
BanThu.on('GET', '/api/v7/admin/noi-wechat', bot);
BanThu.on('POST', '/api/v7/admin/noi-wechat', body => {
  if (body.bat) wechat[body.ai] = { ...on, luc: Date.now() }; else delete wechat[body.ai];
  return bot();
});
})();
