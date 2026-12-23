/* Sổ khách V7 bản live — câu hỏi "số tiền này có đúng không" ngay dưới dòng: đơn giá lạ (GIA-DON-VI-01, so-khach-v7-edit-ui.js) và phụ phí
 * trông như VAT đã có (VAT-GO-TAY-01, so-khach-v7-fee-ui.js). Nút an toàn là "Sửa lại", hoặc chữ ở `no` (onNo); `onBack` là quay lại ô.
 * Hỏi chứ không chặn, nhưng chỉ hành động cố ý mới là đồng ý. Người gõ cả hàng theo đà "giá, Tab, phí, Tab, phí, Enter" mà mắt nhìn chứng từ,
 * nên phím nào không phải câu trả lời cũng đưa về nút an toàn. Muốn ghi: bấm chuột, hoặc phím → rồi Enter liền sau đó. */
globalThis.SoKhachV7AskPrice = (cell, options) => {
  'use strict';
  const { question, amount, span, onYes, onNo, no: noText = 'Sửa lại', onBack = onNo } = options, row = cell.closest('tr');
  if (row.nextElementSibling?.classList.contains('price-ask')) row.nextElementSibling.remove();
  row.insertAdjacentHTML('afterend', `<tr class="move-ask price-ask"><td colspan="${span}">${question} `
    + `<button type="button" class="price-no">${noText}</button> <button type="button" class="price-yes" tabindex="-1">Ghi ${amount} đ</button></td></tr>`);
  const ask = row.nextElementSibling, no = ask.querySelector('.price-no'), yes = ask.querySelector('.price-yes');
  const input = cell.querySelector('input'), asked = input.value;
  const back = () => { ask.remove(); onBack(); }, refuse = () => { ask.remove(); onNo(); };
  no.addEventListener('click', refuse);
  // Bấm ra ngoài ô thì câu hỏi hiện ngay dưới con trỏ: lần bấm thứ hai của cú bấm đúp không phải lời đồng ý.
  yes.addEventListener('click', event => {
    if (event.detail > 1) return;
    if (input.value !== asked) { back(); return; }   // Ctrl+Z vẫn đổi được ô khi đang hỏi: nút chỉ ghi đúng số nó nêu
    ask.remove(); onYes();
  });
  // Quay lại ô là sửa tiếp: đóng câu hỏi, không để lại nút Ghi của số cũ.
  input.addEventListener('focus', back, { once: true });
  ask.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') return;   // bấm nút đang đứng
    if (event.key === 'Escape') refuse(); else (event.key === 'ArrowRight' ? yes : no).focus();
    if (['Escape', 'Tab', 'ArrowLeft', 'ArrowRight'].includes(event.key)) event.preventDefault();
  });
  no.focus();
};
