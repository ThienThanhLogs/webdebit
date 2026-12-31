/* Sổ khách V7 bản live — cách trả lời một câu hỏi mở cạnh ô. Người gõ nhìn chứng từ, không nhìn màn, nên phím gõ theo đà không bao giờ là lời
 * đồng ý: phải bấm chuột vào đúng nút, hoặc phím → rồi Enter liền sau đó.
 * `answers`: hai câu "Chuyển sang tháng…" của chuyến (so-khach-v7-edit-ui.js) và của phiếu (so-khach-v7-sua-phieu-ui.js): tiêu điểm ở nút an toàn.
 * `beside`: câu hỏi của đơn giá lạ hay phụ phí chờ xóa đang chờ ở ô (GIA-DON-VI-01, PHI-ROI-O-01, so-khach-v7-gia-cho-ui.js): tiêu điểm ở lại ô, phím nào
 * cũng vào ô. */
globalThis.SoKhachV7AskPrice = (() => {
  'use strict';
  // Cú bấm đang làm ô mất tiêu điểm (tức là mở câu hỏi) nằm ở đâu: hộp có thể hiện ngay dưới con trỏ, che ô vừa bấm. Nghe mousedown vì
  // chạm màn cũng chỉ dời tiêu điểm ở mousedown, sau khi đã pointerup. `last` còn giữ cả sau khi nhả chuột: trả lời câu này xong là con trỏ có thể
  // tới ngay một ô chờ khác, câu hỏi mới hiện dưới đúng cú bấm vừa rồi.
  let pressed = null, last = null;
  let replied = null;   // vừa trả lời câu hỏi ở một ô chờ bằng chuột: { x, y, at }
  const spot = event => ({ x: event.clientX, y: event.clientY });
  document.addEventListener('mousedown', event => { pressed = last = spot(event); }, { capture: true, passive: true });
  document.addEventListener('mouseup', () => { pressed = null; }, { capture: true, passive: true });
  document.addEventListener('keydown', () => { last = replied = null; }, { capture: true, passive: true });
  // Bấm lại đúng chỗ vừa bấm (bấm đúp, hay bấm chậm vì tưởng ô chưa mở) không phải lời đồng ý: con trỏ phải rời chỗ cũ rồi mới bấm
  // được nút đồng ý. 10px là phần tay rung. Câu hỏi mở bằng phím thì không có cú bấm nào để lặp lại: chuột nằm sẵn ở nút vẫn bấm được.
  function pressAgain(from) {
    const watching = new AbortController();
    let moved = !from;
    const leave = event => { const now = spot(event); if (Math.hypot(now.x - from.x, now.y - from.y) > 10) { moved = true; watching.abort(); } };
    if (from) for (const name of ['pointerdown', 'pointermove']) document.addEventListener(name, leave, { capture: true, passive: true, signal: watching.signal });
    return event => event.detail > 1 || event.detail === 1 && !moved;
  }

  // Hai nút của một câu hỏi: `back` là nút an toàn (nhận true khi cú bấm chỉ là bấm lại chỗ cũ), `agree` là đồng ý.
  // `settle`: câu hỏi vừa hiện chưa tới ngần này ms thì bấm nút đồng ý không tính. Cú bấm đó nhắm vào ô nằm ở đấy trước khi nút hiện ra.
  function answers(ask, { no, yes, back, agree, settle = 0 }) {
    const again = pressAgain(pressed), shown = performance.now();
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

  // ---- Câu hỏi của đơn giá đang chờ ----
  // Bấm một trong hai nút là hộp biến mất, cú bấm sau ở đúng chỗ đó (bấm đúp, tay rung, hay bấm lại vì tưởng chưa ăn) rơi xuống ô nằm dưới hộp: ô phụ
  // phí của chuyến khác mở ra, giá gõ tiếp thành phụ phí mà không ai hỏi. Bỏ các cú đó trong 1,5 giây, trừ khi chuột đã dời chỗ hay đã gõ phím.
  for (const name of ['mousedown', 'mouseup', 'click', 'dblclick']) document.addEventListener(name, event => {
    if (!replied || !event.detail || performance.now() - replied.at > 1500 || Math.hypot(event.clientX - replied.x, event.clientY - replied.y) > 10) return;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  // Bên phải ô, hết chỗ thì bên trái: hộp không che ô giá nào, kẻo cú bấm nhắm ô giá của chuyến khác lại rơi vào nút. Cửa sổ hẹp, không bên nào đủ `need`
  // (bề ngang một hàng): bên rộng hơn, hai nút xuống hàng dưới; không lấn qua mép trái của bảng vì menu trái đè lên hộp. Ô trôi khỏi khung bảng thì hộp
  // ẩn theo, nút của nó không nhận phím: không ai đồng ý được với một câu không thấy.
  function seat(box, cell, need) {
    const at = cell.getBoundingClientRect(), wide = document.documentElement.clientWidth, middle = at.top + at.height / 2, card = cell.closest('.trip-card');
    const before = at.left - 10 - (card?.getBoundingClientRect().left ?? 8), after = wide - 8 - at.right - 10, right = after >= Math.min(need, before);
    box.classList.toggle('is-narrow', (right ? after : before) < need);
    const size = box.getBoundingClientRect(), top = Math.max(8, Math.min(middle - size.height / 2, innerHeight - size.height - 8));
    box.dataset.side = right ? 'right' : 'left';
    box.style.left = `${right ? at.right + 10 : at.left - 10 - size.width}px`;
    box.style.top = `${top}px`;
    box.style.setProperty('--tip-at', `${middle - top}px`);
    const edge = (query, side, none) => card?.querySelector(query)?.getBoundingClientRect()[side] ?? none;
    const frame = cell.closest('.trip-body-scroll')?.getBoundingClientRect() ?? { left: 0, right: wide }, across = at.left + at.width / 2;
    box.classList.toggle('is-away', middle < edge('.ledger-head', 'bottom', 0) || middle > edge('.trip-foot', 'top', innerHeight) || across < frame.left || across > frame.right);
  }
  /** cell: ô đang chờ; text: câu hỏi; more: dòng nhỏ bên dưới, có thể trống; no, yes: chữ của nút an toàn và nút đồng ý; danger: đồng ý là xóa, nút đỏ; fix, agree: việc của hai nút. */
  function beside(cell, { root, text, more, no = 'Sửa lại', yes: go = 'Vẫn ghi', danger = false, fix, agree }) {
    const { esc } = CongNoFormat, again = pressAgain(last);
    root.insertAdjacentHTML('beforeend', `<div class="price-ask" role="group" aria-label="${esc(text)}"><span>${esc(text)}${more ? `<small>${esc(more)}</small>` : ''}</span>`
      + `<button type="button" class="price-no" tabindex="-1">${esc(no)}</button><button type="button" class="price-yes${danger ? ' is-danger' : ''}" tabindex="-1">${esc(go)}</button></div>`);
    const box = root.lastElementChild, yes = box.querySelector('.price-yes');
    // Bấm chuột trong hộp không lấy tiêu điểm khỏi ô: Enter kế tiếp vẫn là của ô.
    box.addEventListener('mousedown', event => event.preventDefault());
    for (const [button, act] of [[box.querySelector('.price-no'), fix], [yes, agree]]) button.addEventListener('click', event => {
      if (again(event)) return;
      if (event.detail) replied = { ...spot(event), at: performance.now() };
      act();
    });
    // → đã đưa tiêu điểm tới nút đồng ý: Enter hay phím cách ngay sau đó là bấm nút. Phím khác về ô và làm đúng việc của nó ở ô.
    box.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { if (event.repeat) event.preventDefault(); return; }
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(event.key)) return;
      cell.focus({ preventScroll: true });
      if (event.key === 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;   // trình duyệt làm nốt, tính từ ô
      event.preventDefault(); event.stopPropagation();
      cell.dispatchEvent(new KeyboardEvent('keydown', { key: event.key, code: event.code, shiftKey: event.shiftKey, bubbles: true, cancelable: true }));
    });
    // Hộp đi theo ô khi cuộn, đổi cỡ cửa sổ, hay băng báo đầu sổ đẩy bảng xuống mà không cuộn.
    const listening = new AbortController(), { signal } = listening, need = box.offsetWidth, follow = () => { if (cell.isConnected) seat(box, cell, need); };
    document.addEventListener('scroll', follow, { capture: true, passive: true, signal });
    window.addEventListener('resize', follow, { signal });
    const grown = new ResizeObserver(follow);
    grown.observe(root);
    signal.addEventListener('abort', () => grown.disconnect());
    follow();
    return { box, close: () => { listening.abort(); box.remove(); },
      // instant: trang cuộn mượt (so-khach-v7.css) thì ngay lúc này ô còn khuất, hộp còn ẩn, nút không nhận được tiêu điểm.
      focusYes: () => { cell.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); follow(); yes.focus({ preventScroll: true }); } };
  }
  return { answers, beside };
})();
