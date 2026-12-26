/* Sổ khách V7 bản live — câu hỏi "đơn giá này có đúng không" trong hộp nhỏ cạnh ô (GIA-DON-VI-01); so-khach-v7-edit-ui.js gọi khi giá lạ (so-khach-v7-gia-la.js).
 * Hỏi chứ không chặn, nhưng chỉ hành động cố ý mới là đồng ý. Người gõ cả hàng theo đà "giá, Tab, phí, Tab, phí, Enter" mà mắt nhìn chứng từ,
 * nên phím nào không phải câu trả lời cũng đưa về "Sửa lại". Muốn ghi: bấm chuột, hoặc phím → rồi Enter liền sau đó.
 * Cách trả lời đó (`answers`) dùng chung với câu hỏi chuyển phiếu (so-khach-v7-sua-phieu-ui.js), chuyển chuyến (so-khach-v7-edit-ui.js) sang tháng khác. */
globalThis.SoKhachV7AskPrice = (() => {
  'use strict';
  // Cú bấm đang làm ô mất tiêu điểm (tức là mở câu hỏi) nằm ở đâu: hộp có thể hiện ngay dưới con trỏ, che ô vừa bấm. Nghe mousedown vì
  // chạm màn cũng chỉ dời tiêu điểm ở mousedown, sau khi đã pointerup.
  let pressed = null;
  const spot = event => ({ x: event.clientX, y: event.clientY });
  document.addEventListener('mousedown', event => { pressed = spot(event); }, { capture: true, passive: true });
  document.addEventListener('mouseup', () => { pressed = null; }, { capture: true, passive: true });
  // Hai nút của một câu hỏi: `back` là nút an toàn (nhận true khi cú bấm chỉ là bấm lại chỗ cũ), `agree` là đồng ý.
  // `settle`: câu hỏi vừa hiện chưa tới ngần này ms thì bấm nút đồng ý không tính. Cú bấm đó nhắm vào ô nằm ở đấy trước khi nút hiện ra.
  function answers(ask, { no, yes, back, agree, settle = 0 }) {
    // Bấm lại đúng chỗ vừa bấm (bấm đúp, hay bấm chậm vì tưởng ô chưa mở) không phải lời đồng ý: con trỏ phải rời chỗ cũ rồi mới bấm
    // được nút đồng ý. 10px là phần tay rung. Câu hỏi mở bằng phím thì không có cú bấm nào để lặp lại: chuột nằm sẵn ở nút vẫn bấm được.
    const from = pressed, watching = new AbortController();
    let moved = !from;
    const leave = event => { const now = spot(event); if (Math.hypot(now.x - from.x, now.y - from.y) > 10) { moved = true; watching.abort(); } };
    if (from) for (const name of ['pointerdown', 'pointermove']) document.addEventListener(name, leave, { capture: true, passive: true, signal: watching.signal });
    const again = event => event.detail > 1 || event.detail === 1 && !moved;
    const shown = performance.now();
    let early = settle > 0;   // chưa đặt tay xuống chính nút này thì chưa phải lời đồng ý
    // pointerdown: trên màn chạm, mousedown chỉ tới lúc nhấc ngón tay.
    yes.addEventListener('pointerdown', event => { early = event.timeStamp - shown < settle; });
    no.addEventListener('click', event => back(again(event)));
    // Bấm chuột đã dời tiêu điểm sang nút đồng ý: trả về nút an toàn, kẻo Enter theo đà lại ghi.
    // Phím → rồi Enter (detail 0) là cố ý, không phải chờ.
    yes.addEventListener('click', event => { if (again(event) || event.detail && early) no.focus(); else agree(); });
    // Bấm vào chữ trong câu hỏi thì tiêu điểm vẫn ở nút an toàn.
    ask.addEventListener('mousedown', event => { if (!event.target.closest('button')) event.preventDefault(); });
    ask.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') return;   // bấm nút đang đứng
      if (event.key === 'Escape') back(); else (event.key === 'ArrowRight' ? yes : no).focus();
      if (['Escape', 'Tab', 'ArrowLeft', 'ArrowRight'].includes(event.key)) event.preventDefault();
    });
  }
  const askPrice = (cell, options) => {
    const { root, question, place, onYes, onNo } = options;
    root.insertAdjacentHTML('beforeend', `<div class="price-ask" role="alertdialog" aria-label="${question}"><span>${question}</span>`
      + '<button type="button" class="price-no">Sửa lại</button><button type="button" class="price-yes" tabindex="-1">Vẫn ghi</button></div>');
    const ask = Object.assign(root.lastElementChild, { askedCell: cell }), no = ask.querySelector('.price-no'), yes = ask.querySelector('.price-yes');
    const input = cell.querySelector('input'), asked = input.value;
    // Hộp đi theo ô khi cuộn. Sổ vẽ lại (đổi khách) thì hộp mất theo, lần cuộn sau tự thôi nghe.
    const listening = new AbortController(), { signal } = listening;
    const follow = () => { if (!ask.isConnected) listening.abort(); else if (cell.getClientRects().length) place(ask); };
    document.addEventListener('scroll', follow, { capture: true, passive: true, signal });
    window.addEventListener('resize', follow, { signal });
    // Băng báo đầu sổ (Thử lại…) đẩy bảng xuống mà không cuộn: hộp cũng phải theo.
    const grown = new ResizeObserver(follow);
    grown.observe(root);
    signal.addEventListener('abort', () => grown.disconnect());
    const close = () => { listening.abort(); ask.remove(); cell.classList.remove('price-odd'); };
    const back = () => { close(); onNo(); };
    // Ctrl+Z vẫn đổi được ô khi đang hỏi: nút chỉ ghi đúng số đã hỏi.
    answers(ask, { no, yes, back, agree: () => { if (input.value !== asked) back(); else { close(); onYes(); } } });
    // Quay lại ô là sửa tiếp: đóng câu hỏi, không để lại nút Ghi của số cũ.
    input.addEventListener('focus', back, { once: true, signal });
    cell.classList.add('price-odd');
    place(ask);
    no.focus({ preventScroll: true });
  };
  return Object.assign(askPrice, { answers });
})();
