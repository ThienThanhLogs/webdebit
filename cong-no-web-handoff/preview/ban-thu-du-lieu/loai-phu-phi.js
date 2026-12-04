// Dữ liệu giả cho bản bấm thử trang Quản trị › Loại phụ phí (COT-PHU-PHI-02). Nạp sau ban-thu-shim.js, trước script của trang.
// Loại phí, người làm, số đếm đều bịa; không tên khách, không số tiền. Danh mục giữ trong RAM: thêm, sửa, ngừng dùng chạy như
// thật cho tới khi tải lại trang.
(() => {
'use strict';
const at = daysAgo => new Date(Date.now() - daysAgo * 86400000).toISOString();
const type = (id, name, extra = {}) => ({ id, name, kind: 'service', sign: 'plus', system_key: null, active: true, sort: id, default_position: null,
  trips: 0, books: 0, ...extra });
const data = {
  fee_types: [
    type(1, 'Lưu bãi', { default_position: 1, trips: 46, books: 9 }),
    type(2, 'Ghép', { default_position: 2, trips: 31, books: 7 }),
    type(3, 'Điện', { default_position: 3, trips: 12, books: 3 }),
    type(4, 'Neo', { default_position: 4, trips: 8, books: 4 }),
    type(5, 'Health + KĐ', { default_position: 5, trips: 5, books: 2 }),
    type(6, 'Phí hủy', { default_position: 6, trips: 2, books: 2 }),
    type(7, 'Sửa bill', { default_position: 7, trips: 3, books: 1 }),
    type(8, 'Nâng hạ', { trips: 6, books: 2 }),
    type(9, 'Bảo hiểm', { kind: 'pass_through', trips: 4, books: 1 }),
    type(10, 'Cân hàng', { active: false, trips: 1, books: 1 }),
    type(20, 'Khác', { system_key: 'other', sort: 900, trips: 18, books: 6 }),
    type(21, 'Giảm trừ', { system_key: 'discount', sign: 'minus', sort: 901, trips: 2, books: 1 }),
    type(22, 'Phụ phí ban đầu', { system_key: 'initial', sort: 902, trips: 40, books: 12 }),
  ],
  events: [
    { id: 3, at: at(0.1), actor: 'nv@example.test', actor_name: 'Nhân viên A', fee_type_id: null, payload: { command: 'set_fee_columns' },
      before: { fee_columns: [1, 3, 2, 4, 5, 6, 7] }, after: { fee_columns: [1, 2, 3, 4, 5, 6, 7] } },
    { id: 2, at: at(1), actor: 'ql@example.test', actor_name: 'Quản lý', fee_type_id: 10, payload: { command: 'set_fee_type_active' },
      before: { name: 'Cân hàng', active: true, default_position: null }, after: { name: 'Cân hàng', active: false, default_position: null } },
    { id: 1, at: at(2), actor: 'ql@example.test', actor_name: 'Quản lý', fee_type_id: 9, payload: { command: 'add_fee_type' },
      before: null, after: { name: 'Bảo hiểm', kind: 'pass_through' } },
  ],
};
const key = name => String(name).trim().toLowerCase();
const log = (command, id, before, after) => data.events.unshift({ id: data.events.length + 1, at: at(0), actor: 'ban-thu',
  actor_name: 'Bạn', fee_type_id: id, payload: { command }, before, after });
function unique(name, id) {
  if (data.fee_types.some(item => key(item.name) === key(name) && item.id !== id)) throw BanThu.fail(409, 'FEE_TYPE_DUPLICATE', 'Tên loại phụ phí đã tồn tại.');
}
BanThu.on('GET', '/api/v7/admin/fee-types', () => data);
BanThu.on('POST', '/api/v7/fee-types', body => {
  unique(body.name);
  const added = type(Math.max(...data.fee_types.map(item => item.id)) + 1, body.name, { kind: body.kind, sort: 99 });
  data.fee_types.push(added);
  log('add_fee_type', added.id, null, { ...added });
  return { fee_type: added };
});
BanThu.on('POST', '/api/v7/fee-types/update', body => {
  const item = data.fee_types.find(row => row.id === body.fee_type_id);
  if (!item || item.system_key) throw BanThu.fail(422, 'FEE_TYPE_INACTIVE', 'Loại phụ phí không tồn tại hoặc đã ngừng dùng.');
  const before = { ...item };
  if (body.command === 'rename_fee_type') { unique(body.name, item.id); item.name = body.name; }
  else if (body.command === 'set_fee_type_kind') item.kind = body.kind;
  else { item.active = body.active; if (!body.active) item.default_position = null; }
  log(body.command, item.id, before, { ...item });
  return { fee_type: item };
});
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox: { state: 'ready', books: [] },
  dashboard: { todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] } }, debt: { customers: [] } }));
})();
