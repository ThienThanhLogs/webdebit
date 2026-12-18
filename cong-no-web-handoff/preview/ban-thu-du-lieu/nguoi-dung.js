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
})();
