/* Sổ khách V7 bản live — việc làm với dòng (NUT-XOA-DONG-02, specs/v7-xoa-dong-c.md; thay thùng rác hiện khi rê chuột của
 * NUT-XOA-DONG-01). Một dòng: nút ⋯ cuối dòng, luôn hiện, mở danh sách việc của dòng đó. Nhiều dòng: ô tích ở cột STT (dòng
 * xóa được của tháng mở) và thanh việc làm ở đầu sổ. Xóa/hủy luôn qua hộp hỏi giữa màn (ctx.askRows, so-khach-v7-row-ask-ui.js).
 * Danh sách việc nằm ngoài #app; sổ vẽ lại thì rowActAfterRender tích lại các dòng còn trên màn và bỏ dòng đã mất (đổi tháng
 * đang xem, dòng đã xóa, tháng vừa khóa). Số tiền lấy nguyên từ GET, tổng qua model (ARCH-03). Trường ctx: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).act = ctx => {
  'use strict';
  const { root, model, escape, showNotice } = ctx;
  const picked = new Set();   // dòng đang tích: "trip:12", "legacy:5", "adjustment:3", theo thứ tự tích
  let menu = null;            // danh sách việc đang mở: { el, button, items }
  let menuEl = null;
  const DOTS = '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
  const TRASH = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  const attr = value => (typeof CSS !== 'undefined' ? CSS.escape(value) : String(value));
  const splitKey = key => { const at = String(key).indexOf(':'); return [key.slice(0, at), key.slice(at + 1)]; };

  // Ô tích ở cột STT: chỉ dòng xóa được của tháng mở (phiếu thu không có: hủy phiếu cần lý do riêng từng phiếu).
  const rowPick = (kind, id, what) => `<input type="checkbox" class="row-pick" data-row-target="${kind}:${escape(id)}" `
    + `aria-label="Chọn ${escape(what)}">`;
  // Nút ⋯. flags: locked (tháng khóa: mục xóa mờ), fee (thêm phụ phí được), attrs (thuộc tính đã thoát, ví dụ cặp cấn trừ).
  const rowMore = (kind, id, what, { locked = false, fee = false, attrs = '' } = {}) => `<button type="button" class="row-more" `
    + `data-more="${kind}:${escape(id)}"${locked ? ' data-locked="1"' : ''}${fee ? ' data-fee="1"' : ''}${attrs} aria-haspopup="menu" `
    + `aria-expanded="false" aria-label="Việc với ${escape(what)}" title="Việc với dòng này">${DOTS}</button>`;

  const moreOf = key => root.querySelector(`.row-more[data-more="${attr(key)}"]`);
  const boxOf = key => root.querySelector(`.row-pick[data-row-target="${attr(key)}"]`);
  const feeKeys = () => [...picked].filter(key => moreOf(key)?.dataset.fee === '1');
  const rowPicks = ({ fee = false } = {}) => (fee ? feeKeys() : [...picked]);
  const rowPicksClear = () => { picked.clear(); paint(); };

  // ---- Thanh việc làm: hiện khi có dòng tích, dính đầu sổ khi cuộn ----
  function paint() {
    root.querySelectorAll('.row-pick').forEach(box => { box.checked = picked.has(box.dataset.rowTarget); });
    root.querySelector('.row-bar')?.remove();
    ctx.rowPicksChanged?.();
    if (!picked.size) return;
    const sum = model.sumVnd([...picked].map(key => ctx.rowInfo(key)?.amount ?? null));
    const fee = feeKeys().length;
    const bar = document.createElement('div');
    bar.className = 'row-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Dòng đã chọn');
    bar.innerHTML = `<strong>Đã chọn ${picked.size} dòng</strong>${sum === null ? '' : `<span class="row-bar-sum">· cộng ${model.formatVnd(sum)} đ</span>`}`
      + '<span class="row-bar-gap"></span>'
      + (fee ? `<button type="button" class="fee-batch">Thêm phụ phí cho ${fee} chuyến</button>` : '')
      + `<button type="button" class="row-bar-delete">${TRASH}Xóa ${picked.size} dòng</button>`
      + '<button type="button" class="row-bar-clear">Bỏ chọn</button>';
    root.querySelector('.book-head')?.after(bar);
  }

  // ---- Danh sách việc của một dòng ----
  function menuItems(button) {
    const key = button.dataset.more;
    const [kind, id] = splitKey(key);
    const row = button.closest('tr');
    const click = selector => () => row?.querySelector(selector)?.click();
    if (kind === 'receipt') {
      const items = [];
      if (row?.querySelector('.receipt-ref.empty')) items.push({ label: 'Thêm tham chiếu', run: click('.receipt-ref.empty') });
      const clip = row?.querySelector('.image-clip');
      if (clip) items.push({ label: clip.classList.contains('none') ? 'Thêm ảnh chứng từ' : 'Xem ảnh chứng từ', run: click('.image-clip') });
      items.push(button.dataset.pair
        ? { label: 'Hủy cấn trừ…', danger: true, run: () => ctx.openOffsetReceipt(button) }
        : { label: 'Hủy phiếu…', danger: true, run: () => ctx.askRows({ receipt: id }, { back: key }) });
      return items;
    }
    const items = button.dataset.fee === '1' ? [{ label: 'Thêm phụ phí', run: click(`td.fee-other[data-fee-target="${attr(key)}"]`) }] : [];
    // SUA-DC-THANG-01: điều chỉnh cả tháng sửa số/ghi chú tại dòng (so-khach-v7-edit-ui.js); tháng khóa thì mờ như mục xóa.
    if (kind === 'adjustment') items.push({ label: 'Sửa điều chỉnh…', locked: button.dataset.locked === '1', verb: 'sửa', run: () => ctx.editAdjustment(id) });
    const label = kind === 'trip' ? 'Xóa chuyến…' : kind === 'adjustment' ? 'Xóa điều chỉnh…'
      : ctx.rowInfo(key)?.paid ? 'Xóa khoản thu…' : 'Xóa dòng…';
    items.push({ label, danger: true, locked: button.dataset.locked === '1', run: () => ctx.askRows({ rows: [key] }, { back: key }) });
    return items;
  }
  function openMenu(button) {
    closeMenu(false);
    if (!menuEl) {
      menuEl = document.createElement('div');
      menuEl.className = 'row-menu';
      menuEl.setAttribute('role', 'menu');
      menuEl.hidden = true;
      document.body.append(menuEl);
      menuEl.addEventListener('click', event => {
        const item = event.target.closest('.row-menu-item');
        if (item && menu) pick(menu.items[Number(item.dataset.index)]);
      });
      menuEl.addEventListener('keydown', menuKeys);
    }
    const items = menuItems(button);
    menu = { el: menuEl, button, items };
    menuEl.setAttribute('aria-label', button.getAttribute('aria-label'));
    menuEl.innerHTML = items.map((item, index) => `<button type="button" role="menuitem" class="row-menu-item${item.danger ? ' danger' : ''}"`
      + `${item.locked ? ' aria-disabled="true"' : ''} data-index="${index}">${item.danger ? TRASH : ''}<span>${escape(item.label)}`
      + `${item.locked ? '<small>Tháng đã khóa · mở khóa tháng trước</small>' : ''}</span></button>`).join('');
    menuEl.hidden = false;
    // Mở dưới nút, mép phải thẳng mép phải nút; sát đáy màn thì mở lên trên.
    const at = button.getBoundingClientRect();
    const height = menuEl.offsetHeight, width = menuEl.offsetWidth;
    const below = at.bottom + 4 + height <= window.innerHeight || at.top - 4 - height < 0;
    menuEl.style.top = `${below ? at.bottom + 4 : at.top - 4 - height}px`;
    menuEl.style.left = `${Math.max(8, at.right - width)}px`;
    button.setAttribute('aria-expanded', 'true');
    menuEl.querySelector('.row-menu-item')?.focus();
  }
  function closeMenu(back = true) {
    if (!menu) return;
    const { button } = menu;
    menu = null;
    menuEl.hidden = true;
    menuEl.innerHTML = '';
    if (!button.isConnected) return;
    button.setAttribute('aria-expanded', 'false');
    if (back) button.focus();
  }
  function pick(item) {
    if (!item) return;
    if (item.locked) {
      closeMenu();
      showNotice(`Tháng này đang khóa. Mở khóa tháng ở thanh tháng rồi ${item.verb ?? 'xóa'}.`);
      return;
    }
    closeMenu(false);
    item.run();
  }
  function menuKeys(event) {
    const items = [...menuEl.querySelectorAll('.row-menu-item')];
    const at = items.indexOf(document.activeElement);
    const move = index => { event.preventDefault(); items[(index + items.length) % items.length]?.focus(); };
    if (event.key === 'ArrowDown') move(at + 1);
    else if (event.key === 'ArrowUp') move(at - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(items.length - 1);
    else if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); closeMenu(); }
  }

  root.addEventListener('click', event => {
    const more = event.target.closest('.row-more');
    if (more) { if (menu?.button === more) closeMenu(); else openMenu(more); return; }
    if (event.target.closest('.row-bar-clear')) { rowPicksClear(); return; }
    if (event.target.closest('.row-bar-delete')) ctx.askRows({ rows: [...picked] }, { back: '.row-bar-delete' });
  });
  root.addEventListener('change', event => {
    if (!event.target.matches?.('.row-pick')) return;
    const key = event.target.dataset.rowTarget;
    if (event.target.checked) picked.add(key); else picked.delete(key);
    paint();
  });
  if (typeof document.addEventListener === 'function') {
    // Bấm ra ngoài danh sách, cuộn hay đổi cỡ cửa sổ: đóng (danh sách nằm cố định trên màn, không đi theo dòng).
    document.addEventListener('pointerdown', event => {
      if (menu && !menuEl.contains(event.target) && !menu.button.contains(event.target)) closeMenu(false);
    }, true);
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('scroll', () => closeMenu(false), true);
    window.addEventListener('resize', () => closeMenu(false));
  }

  ctx.rowActAfterRender = () => {
    if (typeof document.createElement !== 'function') return;   // trang thử không có DOM thật
    if (menu && !menu.button.isConnected) closeMenu(false);
    for (const key of [...picked]) if (!boxOf(key)) picked.delete(key);
    paint();
  };
  // Còn dòng tích hoặc danh sách việc đang mở: tạm dừng tự tải lại sổ.
  ctx.busyChecks.push(() => picked.size > 0 || Boolean(menu));
  Object.assign(ctx, { rowPick, rowMore, rowPicks, rowPicksClear });
};
