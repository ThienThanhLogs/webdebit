// Dữ liệu giả cho bản bấm thử trang Nối WeChat (WECHAT-BOT-01 mục 8, specs/noi-wechat.md). Nạp sau ban-thu-shim.js, trước script
// của trang. Người, giờ, tiền đều bịa; mã QR chỉ là một câu chữ, quét ra không nối được gì. Bấm Nối thì mã hiện sau 1 lượt hỏi,
// khoảng 10 giây sau thành "đã quét", thêm 4 giây là nối xong.
(() => {
'use strict';
const ago = minutes => Date.now() - minutes * 60000;
const link = extra => ({ luc: ago(2880), co_dinh: false, tt: 'online', het_phien: false, tin_cuoi: ago(14), ...extra });
const person = (login, ten, extra = {}) => ({ login, ten, vai_tro: 'user', me: false, vao_web: true, duoc: false, co_dinh: false, boi: null, luc: null, noi: null, ...extra });
const on = { duoc: true, boi: 'chu@example.com', luc: ago(3000) };
const nguoi = [
  person('chu@example.com', 'Chủ', { vai_tro: 'admin', duoc: true, co_dinh: true, noi: link({ co_dinh: true, luc: null }) }),
  person('minh@example.com', 'Minh', { vai_tro: 'admin', me: true, ...on }),
  person('lan@example.com', 'Lan', { ...on, noi: link({ het_phien: true, tt: 'login_required', tin_cuoi: ago(1600) }) }),
  person('hoa@example.com', 'Hoa', on),
  person('tuan@example.com', 'Tuấn'),
  person('nga@example.com', null),
];
const me = nguoi[1];
let scan = null;
function mine() {
  let phien = null;
  if (scan) {
    const past = Date.now() - scan;
    if (past > 14000) { scan = null; me.noi = link({ luc: Date.now(), tin_cuoi: null }); } else {
      phien = past < 1500 ? { tt: 'cho_ma', ma: null, loi: null } : past < 10000
        ? { tt: 'cho_quet', ma: 'https://example.com/ban-thu-khong-noi-duoc-gi?ma=0123456789abcdef0123456789abcdef', loi: null }
        : { tt: 'da_quet', ma: null, loi: null };
    }
  }
  return { duoc: me.duoc, kenh: true, noi: me.noi, phien };
}
const all = () => ({ nguoi, kenh: true, tien_nano_usd: 120000000, tran_nano_usd: 1000000000 });
BanThu.on('GET', '/api/v7/noi-wechat', mine);
BanThu.on('POST', '/api/v7/noi-wechat', body => {
  if (body.viec === 'bat_dau') scan = Date.now();
  if (body.viec === 'thoi') scan = null;
  if (body.viec === 'go') me.noi = null;
  return mine();
});
BanThu.on('GET', '/api/v7/admin/noi-wechat', all);
BanThu.on('POST', '/api/v7/admin/noi-wechat', body => {
  const row = nguoi.find(item => item.login === body.ai);
  Object.assign(row, body.bat ? { duoc: true, boi: me.login, luc: Date.now() } : { duoc: false, boi: null, luc: null, noi: null });
  return all();
});
})();
