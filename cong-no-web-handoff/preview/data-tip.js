/* Ô chú thích khi rê chuột hoặc focus bàn phím, dùng chung cho Tổng quan, Bảng thu, Sổ khách (gom từ dashboard-v7.js 4/11/2026): phần tử có
   data-tip nằm trong `scope`, dòng đầu đậm, các dòng sau là chi tiết; data-tip-side="below" để không che phần phía trên, data-tip-align="end" để mép phải thẳng mép phải phần tử ("start": mép trái), data-tip-look đổi kiểu chữ ("note": ghi chú của chuyến). Trang đặt sẵn <div class="tip" id="tip" role="tooltip" hidden></div>.
   full(phần tử): chỗ chữ bị cắt "…" chứa phần tử đó (chữ đủ ở `title`), không thì null. Chuột đã có title; bàn phím và chạm không đọc được title
   nên Tab tới thì hiện ở đây, chạm lần đầu chỉ để đọc, chạm lần nữa mới bấm. */
globalThis.DataTip = (() => {
  'use strict';
  function mount(scope, { full = () => null } = {}) {
    const tip = document.getElementById('tip');
    let shown = null, touched = null;
    const hide = () => { tip.hidden = true; shown = null; };
    function place() {
      const box = shown.getBoundingClientRect();
      const start = { start: box.left, end: box.right - tip.offsetWidth }[shown.dataset.tipAlign] ?? box.left + box.width / 2 - tip.offsetWidth / 2;
      const left = Math.min(Math.max(8, start), innerWidth - tip.offsetWidth - 8);
      const above = box.top - tip.offsetHeight - 8;
      tip.style.left = `${left}px`;
      tip.style.top = `${above > 8 && shown.dataset.tipSide !== 'below' ? above : box.bottom + 8}px`;
    }
    function show(el) {
      const text = el.dataset.tip ?? el.title;
      if (el.disabled || !text) return hide();
      tip.replaceChildren(...(el.dataset.tip ? text.split('\n').map((line, index) => {
        const node = document.createElement(index === 0 ? 'b' : 'span');
        node.textContent = line;
        return node;
      }) : [text]));
      tip.dataset.look = el.dataset.tipLook ?? '';
      tip.hidden = false;
      shown = el;
      place();
    }
    const tipOf = target => target.closest?.(`${scope} [data-tip]`);
    const byKeyboard = () => Boolean(shown?.matches(':focus-visible') || shown?.querySelector(':focus-visible'));
    document.addEventListener('pointerover', event => { const el = tipOf(event.target); if (el) show(el); else if (!shown?.contains(event.target)) hide(); });
    // Tiêu điểm do chuột, chạm hay do trang đặt lại sau một cú bấm (đóng hộp) thì không tự bật chú thích.
    document.addEventListener('focusin', event => {
      const el = tipOf(event.target) ?? full(event.target);
      // Chạm một ô thì khung cuộn chứa nó nhận tiêu điểm ngay sau đó: chú thích vừa mở phải ở lại.
      if (!el) { if (!event.target.contains(shown)) hide(); } else if (event.target.matches(':focus-visible')) show(el);
    });
    // Nút khác mất tiêu điểm vì người dùng vừa chạm sang ô này thì không tắt chú thích của ô này.
    document.addEventListener('focusout', event => { if (!shown || shown.contains(event.target) || event.target.contains(shown)) hide(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
    // Tab tới một ô có thể tự cuộn trang hay khung bảng: chú thích đi theo ô đó, các lúc khác cuộn là tắt.
    addEventListener('scroll', () => { if (byKeyboard()) place(); else hide(); }, { capture: true, passive: true });
    document.addEventListener('pointerdown', event => {
      const el = event.pointerType === 'touch' ? full(event.target) : null;
      touched = el === shown ? null : el;
    }, true);
    document.addEventListener('click', event => {
      const el = touched;
      touched = null;
      if (!el?.contains(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      show(el);
    }, true);
  }
  return { mount };
})();
