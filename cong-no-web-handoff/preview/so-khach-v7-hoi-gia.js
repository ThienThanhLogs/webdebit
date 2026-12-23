/* Sổ khách V7 bản live — câu hỏi "đơn giá này có đúng không" trong hộp nhỏ cạnh ô (GIA-DON-VI-01); so-khach-v7-edit-ui.js gọi khi model.priceDoubt.
 * Hỏi chứ không chặn, nhưng chỉ hành động cố ý mới là đồng ý. Người gõ cả hàng theo đà "giá, Tab, phí, Tab, phí, Enter" mà mắt nhìn chứng từ,
 * nên phím nào không phải câu trả lời cũng đưa về "Sửa lại". Muốn ghi: bấm chuột, hoặc phím → rồi Enter liền sau đó. */
globalThis.SoKhachV7AskPrice = (cell, options) => {
  'use strict';
  const { root, question, place, onYes, onNo } = options;
  root.insertAdjacentHTML('beforeend', `<div class="price-ask" role="alertdialog" aria-label="${question}"><span>${question}</span>`
    + '<button type="button" class="price-no">Sửa lại</button><button type="button" class="price-yes" tabindex="-1">Vẫn ghi</button></div>');
  const ask = root.lastElementChild, no = ask.querySelector('.price-no'), yes = ask.querySelector('.price-yes');
  const input = cell.querySelector('input'), asked = input.value;
  // Hộp đi theo ô khi cuộn. Sổ vẽ lại (đổi khách) thì hộp mất theo, lần cuộn sau tự thôi nghe.
  const listening = new AbortController(), { signal } = listening;
  const follow = () => { if (!ask.isConnected) listening.abort(); else if (cell.getClientRects().length) place(ask); };
  document.addEventListener('scroll', follow, { capture: true, passive: true, signal });
  window.addEventListener('resize', follow, { signal });
  const close = () => { listening.abort(); ask.remove(); cell.classList.remove('price-odd'); };
  const back = () => { close(); onNo(); };
  no.addEventListener('click', back);
  // Bấm ra ngoài ô thì câu hỏi hiện ngay dưới con trỏ: lần bấm thứ hai của cú bấm đúp không phải lời đồng ý.
  yes.addEventListener('click', event => {
    if (event.detail > 1) return;
    if (input.value !== asked) { back(); return; }   // Ctrl+Z vẫn đổi được ô khi đang hỏi: nút chỉ ghi đúng số đã hỏi
    close(); onYes();
  });
  // Bấm vào chữ trong hộp thì tiêu điểm vẫn ở "Sửa lại".
  ask.addEventListener('mousedown', event => { if (!event.target.closest('button')) event.preventDefault(); });
  // Quay lại ô là sửa tiếp: đóng câu hỏi, không để lại nút Ghi của số cũ.
  input.addEventListener('focus', back, { once: true, signal });
  ask.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') return;   // bấm nút đang đứng
    if (event.key === 'Escape') back(); else (event.key === 'ArrowRight' ? yes : no).focus();
    if (['Escape', 'Tab', 'ArrowLeft', 'ArrowRight'].includes(event.key)) event.preventDefault();
  });
  cell.classList.add('price-odd');
  place(ask);
  no.focus({ preventScroll: true });
};
