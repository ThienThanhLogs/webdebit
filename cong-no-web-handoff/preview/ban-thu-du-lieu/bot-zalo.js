// Dữ liệu giả cho bản bấm thử trang Quản trị › Bot Zalo (ZALO-BOT-01, specs/bot-zalo-trang.md). Nạp sau ban-thu-shim.js, trước
// script của trang. Tên người, tên nhóm, câu hỏi đều bịa; không tên khách, không số tiền. Tin gửi thử giữ trong RAM tới khi tải lại.
(() => {
'use strict';
const ago = minutes => Date.now() - minutes * 60000;
const chats = {
  b2b2b2b2b2b2b2b2: { id: 'b2b2b2b2b2b2b2b2', loai: 'nhom', ten: 'Nhóm thử nghiệm', tin: [
    { luc: ago(1500), chieu: 'vao', tu: 'nguoi', ten: 'Lan', loai: 'text', chu: 'Khách A còn bao nhiêu chuyến chưa thu?' },
    { luc: ago(1499), chieu: 'ra', tu: 'bot', ten: null, loai: 'text', chu: 'Khách A còn 12 chuyến chưa thu, cũ nhất từ tháng 10.' },
    { luc: ago(30), chieu: 'vao', tu: 'nguoi', ten: 'Minh', loai: 'image', chu: null },
    { luc: ago(29), chieu: 'ra', tu: 'bot', ten: null, loai: 'text', chu: 'Bot chưa đọc được ảnh trong nhóm. Anh gõ câu hỏi bằng chữ giúp em.' },
    { luc: ago(12), chieu: 'ra', tu: 'web', ten: 'quanly', loai: 'text', chu: 'Chiều nay 3 giờ mọi người xem lại sổ tháng 11 nhé.' },
    { luc: ago(8), chieu: 'vao', tu: 'nguoi', ten: 'Lan', loai: 'text', chu: 'Dạ em nhận.' },
  ] },
  a1a1a1a1a1a1a1a1: { id: 'a1a1a1a1a1a1a1a1', loai: 'rieng', ten: 'Chủ', tin: [
    { luc: ago(90), chieu: 'vao', tu: 'nguoi', ten: 'Chủ', loai: 'text', chu: 'Hôm nay thu được mấy phiếu?' },
    { luc: ago(89), chieu: 'ra', tu: 'bot', ten: null, loai: 'text', chu: 'Hôm nay sổ ghi 4 phiếu thu ở 3 sổ khách.' },
  ] },
  c3c3c3c3c3c3c3c3: { id: 'c3c3c3c3c3c3c3c3', loai: 'nhom', ten: 'Nhóm …7777', tin: [] },
};
const status = { kenh: { trang_thai: 'online', ma: null, ban: '0.3.0', tu_luc: ago(180), tin_cuoi: ago(1) }, bat: true,
  hom_nay: { tin_toi: 12, tra_loi: 10, khong_chac: 1, loi: 0, tien_nano_usd: 420000000, tran_nano_usd: 10000000000 } };
BanThu.on('GET', '/api/v7/bot-zalo', () => ({ tinh_trang: status,
  cuoc: Object.values(chats).map(chat => ({ id: chat.id, loai: chat.loai, ten: chat.ten, tin_cuoi: chat.tin.at(-1)?.luc ?? null }))
    .sort((a, b) => (b.tin_cuoi ?? 0) - (a.tin_cuoi ?? 0)) }));
BanThu.on('GET', '/api/v7/bot-zalo/cuoc', (_, query) => {
  const chat = chats[query.get('id')];
  if (!chat) throw BanThu.fail(404, 'CUOC_KHONG_CO', 'Cuộc này không còn trong danh sách của bot.');
  return { cuoc: chat };
});
BanThu.on('POST', '/api/v7/bot-zalo/gui', body => {
  const chat = chats[body.id];
  if (!chat) throw BanThu.fail(404, 'CUOC_KHONG_CO', 'Cuộc này không còn trong danh sách của bot.');
  chat.tin.push({ luc: Date.now(), chieu: 'ra', tu: 'web', ten: 'ban-thu', loai: 'text', chu: body.chu });
  return { da_gui: true, cuoc: chat };
});
BanThu.on('GET', '/api/v7/customers', () => ({ customers: [] }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({ inbox: { state: 'ready', books: [] },
  dashboard: { todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] } }, debt: { customers: [] } }));
})();
