/* Sổ khách V7 bản live — giấy nhớ của khách (GHI-CHU-KHACH-01, specs/ghi-chu-khach.md): các tờ vàng ở chỗ trống bên phải phiếu thu, mỗi tờ một ý,
 * của cả khách nên tháng nào cũng thấy. Không vào phép tính nào, không đổi phiên bản sổ. Lưu ở dấu `note` của /api/v7/marks (ZALO-GROUP-01), gỡ là
 * bỏ dấu: chữ cũ còn trong DB. API không có lệnh sửa nên sửa là ghi tờ mới rồi gỡ tờ cũ.
 * Khối cao cố định, số tờ hiện theo bề ngang còn lại, nên thêm tờ không đẩy bảng chuyến. Máy chủ chưa có đường này thì không hiện gì.
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).pin = ctx => {
  'use strict';
  const { root, api, escape, customerId, dateText } = ctx;
  const NOTE = 156, GAP = 8, SIDE = 44, EDGE = 16, PAY_MIN = 426;   // px: một tờ, khe, cột nút, lề phải, chỗ ít nhất để lại cho phiếu thu
  const URL_MARKS = '/api/v7/marks';
  let notes = null;   // null: chưa đọc được, không vẽ; mới nhất trước
  let open = null;    // { box, id (tờ đang sửa, null là tờ mới), before, sent, saving }; { box, list: true } là khung mọi tờ
  let version = null;

  async function load() {
    try {
      const data = await CongNoNet.fetchJson(`${URL_MARKS}?customer=${encodeURIComponent(customerId)}`, { cache: 'no-store', what: 'ghi chú khách' });
      if (!Array.isArray(data?.marks)) return;
      const next = data.marks.filter(mark => mark.kind === 'note' && !mark.cancelled_at);
      const same = notes && JSON.stringify(next.map(note => note.id)) === JSON.stringify(notes.map(note => note.id));
      notes = next;
      if (!same) paint();
    } catch { /* giữ các tờ đang có; lần đọc sau thử lại */ }
  }

  // "lan · 19/12"; ngày của năm khác thì có năm.
  function signed({ created_name: name, created_by: by, created_at: at }) {
    const day = at ? CongNoFormat.vnDay(Date.parse(at)) : '';
    const shown = day.slice(0, 4) === CongNoFormat.vnDay(Date.now()).slice(0, 4) ? dateText(day).slice(0, 5) : day && dateText(day);
    return [name || String(by ?? '').split('@')[0], shown].filter(Boolean).join(' · ');
  }
  const sheet = note => `<button type="button" class="pin-note" data-note="${escape(note.id)}" aria-label="Ghi chú khách: ${escape(note.note)}. ${escape(signed(note))}. Bấm để sửa hoặc gỡ">`
    + `<span class="pin-text">${escape(note.note)}</span><small>${escape(signed(note))}</small></button>`;

  function paint() {
    const layout = root.querySelector('.month-summary-layout'), old = layout?.querySelector('.pin-board');
    if (!layout || !notes) { old?.remove(); return; }
    const phone = matchMedia('(max-width: 760px)').matches;
    // Điện thoại: chưa có tờ nào thì không chiếm chỗ.
    if (phone && !notes.length) { old?.remove(); return; }
    const room = phone ? layout.clientWidth - 2 * EDGE : layout.clientWidth - layout.querySelector('.month-stats').offsetWidth - PAY_MIN - EDGE;
    const wide = !notes.length && room >= NOTE;
    const shown = Math.min(notes.length, Math.max(0, Math.floor((room - SIDE) / (NOTE + GAP)))), rest = notes.length - shown;
    const focused = old?.contains(document.activeElement) ? document.activeElement.className : '';
    const board = document.createElement('div');
    board.className = 'pin-board';
    board.setAttribute('role', 'group');
    board.setAttribute('aria-label', `Ghi chú khách: ${notes.length ? `${notes.length} tờ` : 'chưa có'}`);
    board.innerHTML = notes.slice(0, shown).map(sheet).join('') + `<div class="pin-side${wide ? ' is-wide' : ''}">`
      + `<button type="button" class="pin-add" aria-label="Thêm ghi chú khách" data-tip="Ghi chú của khách này, tháng nào cũng thấy">${wide ? '+ Ghi chú khách' : '+'}</button>`
      + `${rest ? `<button type="button" class="pin-more" aria-label="Xem cả ${notes.length} ghi chú khách">${shown ? 'còn' : 'có'} ${rest}</button>` : ''}</div>`;
    if (old) old.replaceWith(board); else layout.append(board);
    if (focused) board.querySelector(`.${focused.split(' ')[0]}`)?.focus({ preventScroll: true });
    place();
  }

  // Khung mở ra nằm ngoài #app nên sổ vẽ lại không mất chữ đang gõ; bám mép phải của khối giấy nhớ.
  function place() {
    const at = open && root.querySelector('.pin-board')?.getBoundingClientRect();
    if (!at) return;
    const { offsetWidth: width, offsetHeight: height } = open.box;
    open.box.style.left = `${Math.max(8, Math.min(at.right - EDGE - width, innerWidth - width - 8))}px`;
    open.box.style.top = `${Math.max(8, Math.min(at.top + 6, innerHeight - height - 8))}px`;
  }
  function show(box, state) {
    close(false);
    open = { box, ...state };
    box.setAttribute('role', 'dialog');
    document.body.append(box);
    place();
  }
  function close(back) {
    if (!open) return;
    open.box.remove();
    open = null;
    if (back) root.querySelector('.pin-add')?.focus({ preventScroll: true });
  }

  function openNote(note) {
    const box = document.createElement('div'), before = note?.note ?? '';
    box.className = 'pin-box';
    box.setAttribute('aria-label', note ? 'Sửa ghi chú khách' : 'Thêm ghi chú khách');
    box.innerHTML = '<textarea maxlength="500" rows="4" aria-label="Ghi chú khách" placeholder="Ghi chú của khách này, tháng nào cũng thấy"></textarea>'
      + `<p class="pin-error" role="alert" hidden></p><div class="pin-foot"><span>${note ? escape(signed(note)) : ''}</span>`
      + `${note ? '<button type="button" class="pin-off cn-btn is-quiet">Gỡ</button>' : ''}<button type="button" class="pin-save cn-btn is-primary">Ghi</button></div>`;
    const input = box.querySelector('textarea');
    input.value = before;
    show(box, { id: note?.id ?? null, before });
    box.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
      // Bộ gõ tiếng Việt đang soạn chữ: Enter là nhận chữ, chưa phải ghi. Shift+Enter xuống dòng.
      if (event.key !== 'Enter' || event.isComposing || event.shiftKey || event.altKey || event.target !== input) return;
      event.preventDefault();
      save(true);
    });
    box.addEventListener('click', event => {
      if (event.target.closest('.pin-save')) save(true);
      else if (event.target.closest('.pin-off')) { input.value = ''; save(true); }
    });
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }
  function openList() {
    const box = document.createElement('div');
    box.className = 'pin-box pin-all';
    box.setAttribute('aria-label', `Cả ${notes.length} ghi chú khách`);
    box.tabIndex = -1;
    box.innerHTML = notes.map(sheet).join('');
    box.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); close(true); } });
    box.addEventListener('click', pick);
    show(box, { list: true });
    box.focus({ preventScroll: true });
  }

  const send = (path, body) => CongNoNet.postJson(path, body, { what: 'ghi chú khách', keepalive: true });
  const add = (text, key) => send(URL_MARKS, { customer_id: customerId, kind: 'note', note: text, idempotency_key: key });
  async function takeOff(id, reason) {
    try { await send(`${URL_MARKS}/cancel`, { id, reason }); }
    catch (error) { if (error.code !== 'MARK_ALREADY_CANCELLED') throw error; }   // người khác, hoặc lần bấm trước, đã gỡ
  }
  const save = api.tracked(async back => {
    const now = open;
    if (!now || now.list || now.saving) return;
    const text = now.box.querySelector('textarea').value.trim(), { id, before } = now;
    if (text === before) { close(back); return; }
    now.saving = true;
    now.box.querySelectorAll('button,textarea').forEach(el => { el.disabled = true; });
    try {
      // Mạng rớt rồi bấm lại đúng chữ đó thì gửi lại đúng khóa cũ: máy chủ trả tờ đã ghi, không thêm tờ thứ hai.
      if (text) { if (now.sent?.text !== text) now.sent = { text, key: crypto.randomUUID() }; await add(text, now.sent.key); }
      if (id != null) await takeOff(id, text ? 'Sửa ở Sổ khách' : 'Gỡ ở Sổ khách');
      if (open === now) close(back);
      if (!text) window.CongNoThongBao?.show('Đã gỡ ghi chú.', { action: { label: 'Hoàn tác', run: restore(before) } });
    } catch (error) {
      now.saving = false;
      now.box.querySelectorAll('button,textarea').forEach(el => { el.disabled = false; });
      const line = now.box.querySelector('.pin-error');
      line.textContent = CongNoNet.messageOf(error);
      line.hidden = false;
      place();
    }
    await load();
  });
  const restore = text => api.tracked(async () => {
    try { await add(text, crypto.randomUUID()); } catch (error) { ctx.showNotice(CongNoNet.messageOf(error)); }
    await load();
  });

  const pick = event => {
    const button = event.target.closest('.pin-note'), note = button && notes.find(item => String(item.id) === button.dataset.note);
    if (note) openNote(note);
  };
  root.addEventListener('click', event => {
    if (!event.target.closest('.pin-board')) return;
    if (event.target.closest('.pin-add')) openNote(null);
    else if (event.target.closest('.pin-more')) openList();
    else pick(event);
  });
  // Bấm ra ngoài: có gõ thì ghi, như ghi chú của Excel; cú bấm vẫn làm việc của nó, khung ở lại tới khi ghi xong nên lỗi thì còn nguyên chữ. Riêng bấm
  // sang tờ khác hay link rời trang thì chỉ ghi: mở tiếp sẽ thay mất khung. Pha capture để chặn được hai trường hợp đó.
  document.addEventListener('click', event => {
    if (!open || open.box.contains(event.target)) return;
    if (open.list) close(false);
    else if (!open.saving) {
      if (open.box.querySelector('textarea').value.trim() === open.before) close(false);
      else save(false);
    }
    if (open && event.target.closest?.('.pin-board,a[href]')) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  document.addEventListener('scroll', place, { capture: true, passive: true });
  window.addEventListener?.('resize', () => { paint(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  ctx.busyChecks.push(() => open !== null);
  ctx.pinAfterRender = data => {
    // Sổ vừa có bản mới (người khác ghi, hoặc tự đọc lại) thì đọc lại các tờ; lần đầu đã đọc lúc cài.
    if (version !== null && data.version !== version) load();
    version = data.version;
    paint();
  };
  load();
};
