// Dữ liệu giả cho bản bấm thử trang Bot WeChat (WECHAT-BOT-01 mục 8 và 10, specs/noi-wechat.md). Nạp sau ban-thu-shim.js, trước
// script của trang. Giờ đều bịa; mã QR chỉ là một câu chữ, quét ra không nối được gì. Bấm Bắt đầu thì mã hiện sau 1 lượt hỏi, khoảng
// 10 giây sau thành "đã quét", thêm 4 giây là nối xong, thêm 10 giây nữa là bot nhận câu đầu tiên.
// Không muốn chờ thì bấm vào mã, hình điện thoại hay khung chat mẫu: sang bước kế ở lượt hỏi sau.
(() => {
'use strict';
let noi = null, scan = null;
function mine() {
  let phien = null;
  if (scan) {
    const past = Date.now() - scan;
    if (past > 14000) { scan = null; noi = { luc: Date.now(), co_dinh: false, tt: 'online', het_phien: false, tin_cuoi: null }; } else {
      phien = past < 1500 ? { tt: 'cho_ma', ma: null, loi: null } : past < 10000
        ? { tt: 'cho_quet', ma: 'https://example.com/ban-thu-khong-noi-duoc-gi?ma=0123456789abcdef0123456789abcdef', loi: null }
        : { tt: 'da_quet', ma: null, loi: null };
    }
  } else if (noi && !noi.tin_cuoi && Date.now() - noi.luc > 10000) noi = { ...noi, tin_cuoi: Date.now() };
  return { duoc: true, kenh: true, noi, phien };
}
document.addEventListener('click', event => {
  const past = scan && Date.now() - scan;
  if (past && past < 10000 && event.target.closest('.nwx-qr')) scan = Date.now() - 10000;
  else if (past >= 10000 && event.target.closest('.nwx-icon')) scan = Date.now() - 14001;
  else if (noi && !noi.tin_cuoi && event.target.closest('.nwx-chat')) noi.luc = Date.now() - 10001;
});
BanThu.on('GET', '/api/v7/noi-wechat', mine);
BanThu.on('POST', '/api/v7/noi-wechat', body => {
  if (body.viec === 'bat_dau') scan = Date.now();
  if (body.viec === 'thoi') scan = null;
  if (body.viec === 'go') noi = null;
  return mine();
});
})();
