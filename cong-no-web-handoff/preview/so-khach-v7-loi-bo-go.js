/* Bộ gõ đang ghép chữ (IME) ở ô nhập của màn lõi (NHAP-LIEU-01, so-khach-v7-loi-dom.js).
   Enter gõ lúc đang ghép mà bỏ qua thì số gõ sau nối vào số trước. Ghép xong thì tính là Enter đó; phím khác hay cú bấm chen vào thì thôi. */
const SoKhachV7LoiBoGo = (() => {
  'use strict';
  const laEnter = event => event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter';
  // nhanEnter(ô nhập): việc của một Enter ở ô đó. Trả hàm gọi ở mỗi phím, true khi bộ gõ đang giữ phím ấy.
  function nghe(root, nhanEnter) {
    let cho = null;
    root.addEventListener('compositionend', event => {
      const box = event.target;
      if (box !== cho) return;
      cho = null;
      queueMicrotask(() => { if (document.activeElement === box) nhanEnter(box); });   // chữ vừa ghép đã tới lõi qua sự kiện input
    });
    root.addEventListener('mousedown', () => { cho = null; }, true);
    return event => {
      const ghep = event.isComposing || event.keyCode === 229;
      cho = ghep && laEnter(event) && event.target.matches?.('input[data-loi]') ? event.target : null;
      return ghep;
    };
  }
  return { nghe };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SoKhachV7LoiBoGo;
