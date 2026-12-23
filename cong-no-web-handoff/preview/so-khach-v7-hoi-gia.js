/* Sổ khách V7 bản live — câu hỏi "đơn giá này có đúng không" ngay dưới dòng (GIA-DON-VI-01); so-khach-v7-edit-ui.js gọi khi model.priceDoubt.
 * Hỏi chứ không chặn, nhưng chỉ hành động cố ý mới là đồng ý. Người gõ cả hàng theo đà "giá, Tab, phí, Tab, phí, Enter" mà mắt nhìn chứng từ,
 * nên Tab và Enter luôn dừng ở "Sửa lại"; sang nút Ghi thì bấm chuột hoặc phím ← →. */
globalThis.SoKhachV7AskPrice = (cell, options) => {
  'use strict';
  const { question, amount, span, onYes, onNo } = options, row = cell.closest('tr');
  if (row.nextElementSibling?.classList.contains('price-ask')) row.nextElementSibling.remove();
  row.insertAdjacentHTML('afterend', `<tr class="move-ask price-ask"><td colspan="${span}">${question} `
    + `<button type="button" class="price-no">Sửa lại</button> <button type="button" class="price-yes" tabindex="-1">Ghi ${amount} đ</button></td></tr>`);
  const ask = row.nextElementSibling, no = ask.querySelector('.price-no'), yes = ask.querySelector('.price-yes');
  const back = () => { if (ask.isConnected) { ask.remove(); onNo(); } };
  no.addEventListener('click', back);
  // Bấm ra ngoài ô thì câu hỏi hiện ngay dưới con trỏ: lần bấm thứ hai của cú bấm đúp không phải lời đồng ý.
  yes.addEventListener('click', event => { if (event.detail < 2) { ask.remove(); onYes(); } });
  // Quay lại ô là sửa tiếp: đóng câu hỏi, không để lại nút Ghi của số cũ.
  cell.querySelector('input').addEventListener('focus', back, { once: true });
  ask.addEventListener('keydown', event => {
    if (event.key === 'Escape') back();
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') (event.target === no ? yes : no).focus();
    else if (event.key !== 'Tab') return;
    event.preventDefault();
  });
  no.focus();
};
