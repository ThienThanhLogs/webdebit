/* Chữ của ô chat Hỏi đáp (HOI-WEB-01 mục 8): hàm thuần, không đụng DOM, để hoi-dap-chung.js vẽ và test Node gọi thẳng.
 *
 * phanTich(text): câu trả lời của bot là chữ thường (bot viết cho Zalo), tách thành khối để vẽ dễ đọc:
 *   - dòng "1. …" / "2) …" liền nhau thành danh sách đánh số (giữ đúng số bot viết);
 *   - dòng "- …" / "• …" / "* …" liền nhau thành danh sách gạch đầu dòng;
 *   - dòng khác mỗi dòng một đoạn; dòng trống tạo khoảng cách lớn hơn trước đoạn sau.
 *   Trong mỗi dòng, số tiền ("1.234.567 đ", "0 đ", "1.000 đồng") và chữ bọc **…** thành đoạn in đậm.
 *   Kết quả chỉ là chữ và cờ: hoi-dap-chung.js gán bằng textContent, không bao giờ thành HTML.
 * GOI_Y: bốn câu gợi ý ở màn chào của trang Hỏi đáp; trang Bot WeChat lấy hai câu đầu làm ví dụ.
 * gio(ms): giờ:phút theo giờ Việt Nam (DATE-01) để ghi dưới câu hỏi. ngay(ms): "dd/mm/yyyy" theo giờ Việt Nam. ngaySo(ms): số
 *   thứ tự ngày theo giờ Việt Nam (UTC+7, không đổi giờ), để so "hôm nay", "hôm qua" (lịch sử cuộc hỏi, HOI-MAN-01 mục 7). */
(() => {
  'use strict';
  const SO = /^\s*(\d{1,3})[.)]\s+(.*)$/;
  const GACH = /^\s*[-•*–]\s+(.*)$/;
  // Số tiền: nhóm nghìn bằng dấu chấm, theo sau là đ/đồng (không dính chữ khác: "đơn", "đồng hồ" vẫn là đ + chữ nên phải chặn).
  const TIEN = /-?\d{1,3}(?:\.\d{3})*\s?(?:đồng|đ)(?![\p{L}\p{M}])/gu;
  const DAM = /\*\*([^*\n]+)\*\*/g;

  // Một dòng → các đoạn { chu, dam }. Chữ **…** in đậm (bỏ dấu sao); số tiền in đậm, đánh dấu `tien` để dùng chữ số cùng độ rộng.
  function doan(line) {
    const out = [];
    const push = (chu, dam = false, tien = false) => {
      if (!chu) return;
      const last = out.at(-1);
      if (last && !dam && !last.dam) last.chu += chu; else out.push({ chu, dam, tien });
    };
    let at = 0;
    for (const match of line.matchAll(DAM)) {
      tachTien(line.slice(at, match.index), push);
      push(match[1], true);
      at = match.index + match[0].length;
    }
    tachTien(line.slice(at), push);
    return out;
  }

  function tachTien(text, push) {
    let at = 0;
    for (const match of text.matchAll(TIEN)) {
      push(text.slice(at, match.index));
      push(match[0], true, true);
      at = match.index + match[0].length;
    }
    push(text.slice(at));
  }

  function phanTich(text) {
    const blocks = [];
    let cach = false;
    for (const raw of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
      if (!raw.trim()) { cach = blocks.length > 0; continue; }
      const so = SO.exec(raw), gach = so ? null : GACH.exec(raw);
      const loai = so ? 'ol' : gach ? 'ul' : 'p';
      const muc = so ? { so: Number(so[1]), doan: doan(so[2]) } : { doan: doan(gach ? gach[1] : raw.trim()) };
      const last = blocks.at(-1);
      if (loai !== 'p' && last?.loai === loai && !cach) last.muc.push(muc);
      else blocks.push(loai === 'p' ? { loai, doan: muc.doan, cach } : { loai, muc: [muc], cach });
      cach = false;
    }
    return blocks;
  }

  // Màn chào của trang Hỏi đáp (HOI-MAN-01): câu nào cũng phải là câu bot tra được bằng công cụ của mọi vai trò (QUYEN-01).
  const GOI_Y = ['Khách nào đang nợ nhiều nhất?', 'Tháng này thu được bao nhiêu tiền?', 'Bao nhiêu khách đang quá hạn?',
    'Nợ trễ trên 3 tháng tổng bao nhiêu?'];

  const GIO = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false });
  const gio = ms => (Number.isFinite(ms) ? GIO.format(ms) : '');
  const NGAY = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' });
  const ngay = ms => (Number.isFinite(ms) ? NGAY.format(ms) : '');
  const ngaySo = ms => Math.floor((ms + 7 * 3600 * 1000) / 86_400_000);

  const api = { phanTich, GOI_Y, gio, ngay, ngaySo };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.HoiDapChu = api;
})();
