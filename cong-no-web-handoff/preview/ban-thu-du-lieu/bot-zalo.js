// Dữ liệu giả cho bản bấm thử trang Quản trị › Bot Zalo (ZALO-BOT-01, specs/bot-zalo-trang.md). Nạp sau ban-thu-shim.js, trước
// script của trang. Tên người, tên nhóm, câu hỏi đều bịa; không tên khách, không số tiền. Tin gửi thử giữ trong RAM tới khi tải lại.
// Ảnh là hình tự vẽ (SVG), không phải ảnh thật.
(() => {
'use strict';
const ago = minutes => Date.now() - minutes * 60000;
const ma = letter => letter.repeat(64);
const PHOTOS = {
  [ma('a')]: '<rect x="20" y="70" width="280" height="140" rx="6" fill="#4a7fb5"/>'
    + [60, 100, 140, 180, 220, 260].map(x => `<rect x="${x - 6}" y="80" width="8" height="120" fill="#3b6a99"/>`).join('')
    + '<text x="160" y="50" font-size="20" text-anchor="middle" fill="#333">Ảnh thử: container</text>',
  [ma('b')]: '<rect x="70" y="20" width="180" height="280" rx="8" fill="#fff" stroke="#999"/>'
    + [70, 100, 130, 160, 190, 220].map(y => `<rect x="90" y="${y}" width="${y % 60 ? 140 : 100}" height="10" rx="3" fill="#ccc"/>`).join('')
    + '<text x="160" y="270" font-size="18" text-anchor="middle" fill="#333">Ảnh thử: phiếu</text>',
};
const picture = key => new Response(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">`
  + `<rect width="320" height="320" fill="#eef1f4"/>${PHOTOS[key]}</svg>`], { type: 'image/svg+xml' }), { status: 200, headers: { 'Content-Type': 'image/svg+xml' } });
const chats = {
  b2b2b2b2b2b2b2b2: { id: 'b2b2b2b2b2b2b2b2', loai: 'nhom', ten: 'Nhóm thử nghiệm', tin: [
    { luc: ago(1500), chieu: 'vao', tu: 'nguoi', ten: 'Lan', loai: 'text', chu: 'Khách A còn bao nhiêu chuyến chưa thu?' },
    { luc: ago(1499), chieu: 'ra', tu: 'bot', ten: null, loai: 'text', chu: 'Khách A còn 12 chuyến chưa thu, cũ nhất từ tháng 10.' },
    { luc: ago(1490), chieu: 'vao', tu: 'nguoi', ten: 'Minh', loai: 'image', chu: null },
    { luc: ago(30), chieu: 'vao', tu: 'nguoi', ten: 'Minh', loai: 'image', chu: 'Cont vừa hạ bãi chiều nay', anh: { ma: ma('a'), tt: 'co' } },
    { luc: ago(29), chieu: 'vao', tu: 'nguoi', ten: 'Minh', loai: 'image', chu: null, anh: { ma: ma('c'), tt: 'het' } },
    { luc: ago(12), chieu: 'ra', tu: 'web', ten: 'quanly', loai: 'text', chu: 'Chiều nay 3 giờ mọi người xem lại sổ tháng 11 nhé.' },
    { luc: ago(8), chieu: 'vao', tu: 'nguoi', ten: 'Lan', loai: 'text', chu: 'Dạ em nhận.' },
  ] },
  a1a1a1a1a1a1a1a1: { id: 'a1a1a1a1a1a1a1a1', loai: 'rieng', ten: 'Chủ', tin: [
    { luc: ago(90), chieu: 'vao', tu: 'nguoi', ten: 'Chủ', loai: 'text', chu: 'Hôm nay thu được mấy phiếu?' },
    { luc: ago(89), chieu: 'ra', tu: 'bot', ten: null, loai: 'text', chu: 'Hôm nay sổ ghi 4 phiếu thu ở 3 sổ khách.' },
    { luc: ago(60), chieu: 'vao', tu: 'nguoi', ten: 'Chủ', loai: 'image', chu: 'phiếu này của sổ nào?', anh: { ma: ma('b'), tt: 'co' } },
    { luc: ago(59), chieu: 'ra', tu: 'bot', ten: null, loai: 'text', chu: 'Phiếu trong ảnh ghi ngày 10/12, nội dung "thanh toán cước". Số đọc từ ảnh bằng máy, có thể sai: đối chiếu lại với ảnh.' },
    { luc: ago(40), chieu: 'vao', tu: 'nguoi', ten: 'Chủ', loai: 'image', chu: null, anh: { ma: ma('d'), tt: 'loi' } },
  ] },
  c3c3c3c3c3c3c3c3: { id: 'c3c3c3c3c3c3c3c3', loai: 'nhom', ten: 'Nhóm …7777', tin: [] },
};
const status = { kenh: { trang_thai: 'online', ma: null, ban: '0.4.0', tu_luc: ago(180), tin_cuoi: ago(1) }, bat: true,
  hom_nay: { tin_toi: 12, tra_loi: 10, khong_chac: 1, loi: 0, tien_nano_usd: 420000000, tran_nano_usd: 10000000000 } };
BanThu.on('GET', '/api/v7/bot-zalo', () => ({ tinh_trang: status,
  cuoc: Object.values(chats).map(chat => ({ id: chat.id, loai: chat.loai, ten: chat.ten, tin_cuoi: chat.tin.at(-1)?.luc ?? null }))
    .sort((a, b) => (b.tin_cuoi ?? 0) - (a.tin_cuoi ?? 0)) }));
BanThu.on('GET', '/api/v7/bot-zalo/cuoc', (_, query) => {
  const chat = chats[query.get('id')];
  if (!chat) throw BanThu.fail(404, 'CUOC_KHONG_CO', 'Cuộc này không còn trong danh sách của bot.');
  return { cuoc: chat };
});
BanThu.on('GET', '/api/v7/bot-zalo/anh', (_, query) => {
  if (!PHOTOS[query.get('ma')]) throw BanThu.fail(404, 'ANH_HET', 'Ảnh này không còn trên máy chủ: đã quá 90 ngày hoặc chưa tải được.');
  return picture(query.get('ma'));
});
BanThu.on('POST', '/api/v7/bot-zalo/gui', body => {
  const chat = chats[body.id];
  if (!chat) throw BanThu.fail(404, 'CUOC_KHONG_CO', 'Cuộc này không còn trong danh sách của bot.');
  chat.tin.push({ luc: Date.now(), chieu: 'ra', tu: 'web', ten: 'ban-thu', loai: 'text', chu: body.chu });
  return { da_gui: true, cuoc: chat };
});
// Tab Nhóm Zalo: mọi nhóm nick đang ở; bật thì phải gõ đúng tên (như bộ não), nhóm cấu hình không tắt được.
const groups = [
  { id: 'b2b2b2b2b2b2b2b2', ten: 'Nhóm thử nghiệm', co_ten: true, thanh_vien: 4, bat: true, co_dinh: false, roi_nhom: false, bat_boi: 'quanly', bat_luc: ago(1600) },
  { id: 'c3c3c3c3c3c3c3c3', ten: 'Nhóm …7777', co_ten: false, thanh_vien: null, bat: true, co_dinh: true, roi_nhom: true, bat_boi: null, bat_luc: null },
  { id: 'd4d4d4d4d4d4d4d4', ten: 'Đội xe nội bộ', co_ten: true, thanh_vien: 12, bat: false, co_dinh: false, roi_nhom: false, bat_boi: null, bat_luc: null },
  { id: 'e5e5e5e5e5e5e5e5', ten: 'Kế toán HTH', co_ten: true, thanh_vien: 3, bat: false, co_dinh: false, roi_nhom: false, bat_boi: null, bat_luc: null },
  { id: 'f6f6f6f6f6f6f6f6', ten: 'Nhóm bạn học cũ', co_ten: true, thanh_vien: 25, bat: false, co_dinh: false, roi_nhom: false, bat_boi: null, bat_luc: null },
];
const history = [{ luc: ago(1600), ai: 'quanly', id: 'b2b2b2b2b2b2b2b2', ten: 'Nhóm thử nghiệm', bat: true }];
const groupView = () => ({ nhom: [...groups].sort((a, b) => (b.bat - a.bat) || a.ten.localeCompare(b.ten, 'vi')), lay_luc: ago(2), lich_su: history });
BanThu.on('GET', '/api/v7/bot-zalo/nhom', groupView);
BanThu.on('POST', '/api/v7/bot-zalo/nhom', body => {
  const row = groups.find(item => item.id === body.id);
  if (!row) throw BanThu.fail(404, 'NHOM_KHONG_CO', 'Nick Zalo của bot không còn ở nhóm này, hoặc chưa đọc được tên nhóm. Bấm Đọc lại rồi thử lại.');
  if (row.co_dinh) throw BanThu.fail(409, 'NHOM_CO_DINH', 'Nhóm này bật trong cấu hình máy chủ, trang không tắt được.');
  if (body.bat && body.ten.trim() !== row.ten) throw BanThu.fail(409, 'TEN_NHOM_SAI', 'Tên gõ vào chưa đúng tên nhóm. Gõ lại đúng từng chữ, kể cả dấu và chữ hoa.');
  if (row.bat !== body.bat) {
    Object.assign(row, { bat: body.bat, bat_boi: body.bat ? 'ban-thu' : null, bat_luc: body.bat ? Date.now() : null });
    history.unshift({ luc: Date.now(), ai: 'ban-thu', id: row.id, ten: row.ten, bat: body.bat });
    if (body.bat) chats[row.id] = { id: row.id, loai: 'nhom', ten: row.ten, tin: [] };
    else delete chats[row.id];
  }
  return groupView();
});
// Tab Cần xem: câu bịa, mới trước; câu đã xử lý xếp cuối.
const bad = [
  { id: '0a0a0a0a0a0a0a0a', luc: ago(35), cong: 'wechat', loai: 'rieng', ai: 'Chủ', hoi: 'chi tiết 12 khách', dap: 'Có 12 khách:\nKhách A – 5 chuyến\nKhách B – 3 chuyến\nCòn 10 khách, 14 chuyến chưa kể.', ly_do: ['che', 'chiu'], sau: 'sao không gửi đủ', xong: null },
  { id: '1b1b1b1b1b1b1b1b', luc: ago(80), cong: 'zalo', loai: 'nhom', ai: 'Lan', hoi: 'hôm qua có chuyến nào', dap: 'Chưa tra được chuyến theo từng ngày. Xem trong Sổ khách trên web.', ly_do: ['chiu'], sau: null, xong: null },
  { id: '2c2c2c2c2c2c2c2c', luc: ago(1500), cong: 'web', loai: 'web', ai: 'quanly', hoi: 'so nợ khách A với khách B giúp mình, tính từ đầu năm tới giờ', dap: 'Chưa chắc số này. Xem trên web.', ly_do: ['chua_chac'], sau: null, xong: null },
  { id: '3d3d3d3d3d3d3d3d', luc: ago(1600), cong: 'zalo', loai: 'nhom', ai: 'Minh', hoi: 'khách A trả lúc nào', dap: '', ly_do: ['loi'], sau: null, xong: null },
  { id: '4e4e4e4e4e4e4e4e', luc: ago(3000), cong: 'wechat', loai: 'rieng', ai: 'Chủ', hoi: 'cụ thể', dap: 'Có 9 khách, kể 3 khách.', ly_do: ['hoi_lai'], sau: 'cụ thể 9 khách', xong: { luc: ago(600), ghi_chu: '#12' } },
];
BanThu.on('GET', '/api/v7/bot-zalo/cau-hong', () => ({ cau: bad, so_chua: 4, tu: ago(14 * 1440) }));
BanThu.on('GET', '/api/v7/customers', () => ({ customers: [] }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox: { state: 'ready', books: [] },
  dashboard: { todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] } }, debt: { customers: [] } }));
})();
