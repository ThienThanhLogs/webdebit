/* Sổ khách V7 bản live — cột phụ phí: bộ chung mọi sổ (COT-PHU-PHI-02) rồi cột riêng của sổ (COT-PHU-PHI-03), spec
 * specs/v7-cot-phu-phi-chung.md. Tên cột phí trên tiêu đề là nút mở menu (chữ ở so-khach-v7-cot-phi-menu.js): cột chung dời, ẩn
 * ở mọi sổ (gửi bộ đang thấy và bộ mới; máy chủ đang có bộ khác thì FEE_COLUMNS_CHANGED, sổ tải bộ mới); cột riêng dời, bỏ chỉ ở
 * sổ này (lệnh sổ có version, ghi Lịch sử sổ) hay Dùng cho mọi sổ. "+ Cột phí" thêm cột cho sổ đang mở. Xong thì thông báo có
 * Hoàn tác, cột vừa đổi sáng lên tới khi thông báo tắt. Ẩn hay bỏ cột không xóa khoản nào: tiền loại đó cộng vào cột Khác.
 * Danh mục (loại mới, đổi tên, chi hộ, ngừng dùng) ở Quản trị › Loại phụ phí. Hợp đồng ctx: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).cols = ctx => {
  'use strict';
  const { root, model, api, escape, monthKey } = ctx;
  const menus = window.SoKhachV7ColMenu;
  let pop = null;        // menu đang mở: { el, kind: 'col' | 'add', typeId }
  let sending = false;
  let flash = null;      // mã loại vừa đổi, hoặc 'other' khi vừa ẩn/bỏ cột (tiền sang cột Khác)
  let focusTarget = null; // chọn nút nhận focus sau khi sổ vẽ lại (refocus)
  const isAdmin = () => document.documentElement?.dataset?.role !== 'user';
  const money = value => CongNoFormat.money(value, { unit: true });
  const bookIds = () => [...ctx.bookFeeIds];
  const sharedIds = () => ctx.feeColumnIds.filter(id => !ctx.bookFeeIds.includes(id));
  const name = id => ctx.feeTypeName(id);

  // Tổng từng loại của tháng đang xem (chuyến tính tiền và dòng sổ gốc), để menu nói trước tiền nào đi đâu.
  function monthSums() {
    const data = ctx.snapshot;
    if (!data) return new Map();
    const key = ctx.shownMonthKey(data);
    const lists = [...(data.trips ?? []).filter(row => !row.deleted && row.status === 'confirmed' && monthKey(row.month) === key),
      ...(data.legacy_rows ?? []).filter(row => row.kind !== 'receipt' && !row.current?.deleted && monthKey(row.current?.month ?? row.month) === key)]
      .map(row => row.fee_lines ?? []);
    const ids = [...new Set(lists.flat().map(line => Number(line.fee_type_id)))];
    const own = model.feeColumnTotals(lists, ids).own;
    return new Map(ids.map((id, index) => [id, own[index]]).filter(([, sum]) => sum !== null));
  }
  const groupOf = id => ctx.bookFeeIds.includes(id) ? bookIds() : sharedIds();
  // Cột Cước tàu luôn đứng ngay sau Đơn giá (COT-CUOC-TAU-01) nên không tính vào hàng cột dời được.
  const shownIn = list => ctx.shownFeeIds.filter(id => id !== ctx.oceanId && list.includes(id));
  function columnMenu(id) {
    const shown = shownIn(groupOf(id));
    return menus.column({ escape, money, name: name(id), book: ctx.bookFeeIds.includes(id), at: shown.indexOf(id), ocean: id === ctx.oceanId,
      count: shown.length, sum: monthSums().get(id), admin: isAdmin() });
  }
  function addMenu() {
    const sums = monthSums(), have = new Set(ctx.feeColumnIds);
    const types = (ctx.feeTypes ?? []).filter(type => type.active && (!type.system_key || type.system_key === 'ocean') && !have.has(Number(type.id)))
      .map(type => ({ id: Number(type.id), name: String(type.name), sum: sums.get(Number(type.id)), ocean: type.system_key === 'ocean' }));
    return menus.add({ escape, money, types, admin: isAdmin() });
  }

  // ---- Menu nổi (ngoài #app: sổ vẽ lại #app không làm mất menu) ----
  const opener = () => !pop ? null : root.querySelector(pop.kind === 'add' ? '.fee-col-add' : columnButton(pop.typeId));
  const items = () => [...pop?.el.querySelectorAll('.fee-col-item:not([disabled]), .fee-col-pop-foot a') ?? []];
  function place() {
    const button = opener();
    if (!button) { close(false); return; }
    button.setAttribute('aria-expanded', 'true');
    const box = button.getBoundingClientRect(), width = pop.el.offsetWidth, height = pop.el.offsetHeight;
    pop.el.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - width - 8))}px`;
    pop.el.style.top = `${box.bottom + 4 + height > window.innerHeight - 8 ? Math.max(8, box.top - height - 4) : box.bottom + 4}px`;
  }
  function open(kind, typeId) {
    close(false);
    const el = document.createElement('div');
    el.className = `fee-col-pop${kind === 'add' ? ' is-add' : ''}`;
    el.setAttribute('role', 'menu');
    el.setAttribute('aria-label', kind === 'add' ? 'Thêm cột phụ phí cho sổ này' : `Cột ${name(typeId)}`);
    el.innerHTML = kind === 'add' ? addMenu() : columnMenu(typeId);
    document.body.append(el);
    pop = { el, kind, typeId };
    el.addEventListener('click', choose);
    el.addEventListener('keydown', keys);
    place();
    items()[0]?.focus();
  }
  function close(refocus = true) {
    if (!pop) return;
    const button = opener();
    pop.el.remove();
    pop = null;
    button?.setAttribute('aria-expanded', 'false');
    if (refocus) button?.focus();
  }
  function keys(event) {
    const list = items(), at = list.indexOf(document.activeElement);
    const go = index => { event.preventDefault(); list[(index + list.length) % list.length]?.focus(); };
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === 'Tab') close(false);
    else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') go(at + 1);
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') go(at - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(list.length - 1);
  }
  const notShown = id => ctx.shownFeeIds.includes(id) ? ''
    : ` Tháng đang xem không có khoản loại này nên cột chưa hiện.`;
  function choose(event) {
    const button = event.target.closest('.fee-col-item');
    if (!button || button.disabled) return;
    const id = pop.typeId, act = button.dataset.act, shared = sharedIds(), book = bookIds();
    close();
    if (act === 'add') {
      const added = Number(button.dataset.feeType);
      change(bookStep([...book, added], book), added, sum => `Đã thêm cột ${name(added)} cho sổ này${sum === undefined
        ? '.' + notShown(added) : `: ${money(sum)} tách khỏi cột Khác.`}`, added, columnButton(added));
    } else if (act === 'hide' || act === 'drop') {
      const step = act === 'hide' ? sharedStep(shared.filter(other => other !== id), shared) : bookStep(book.filter(other => other !== id), book);
      change(step, 'other', sum => `Đã ${act === 'hide' ? `ẩn cột ${name(id)} ở mọi sổ` : `bỏ cột ${name(id)} khỏi sổ này`}.${sum === undefined
        ? '' : ` ${money(sum)} của ${name(id)} nay nằm trong cột Khác.`}`, id, '.fee-col-add');
    } else if (act === 'share') {
      // Dùng cho mọi sổ: cột vào cuối bộ chung (máy chủ thôi đọc nó là cột riêng). Hoàn tác: trả bộ chung rồi trả cột riêng.
      const step = { run: () => sendShared([...shared, id]), undo: async () => await sendShared(shared) && await sendBook(book) };
      change(step, id, () => `Đã dùng cột ${name(id)} cho mọi sổ.${notShown(id)}`, id, columnButton(id));
    } else {
      const inBook = book.includes(id), list = inBook ? book : shared;
      const next = menus.moved(list, shownIn(list), id, act === 'left' ? -1 : 1);
      const where = inBook ? 'ở sổ này' : 'ở mọi sổ';
      if (next) change(inBook ? bookStep(next, book) : sharedStep(next, shared), id,
        () => `Đã dời cột ${name(id)} sang ${act === 'left' ? 'trái' : 'phải'} ${where}.`, id, columnButton(id));
    }
  }
  const columnButton = id => `.fee-col-menu[data-fee-type="${id}"]`;
  // Sổ vẽ lại sau khi lưu nên nút vừa bấm mất: đưa focus về nút tiêu đề của cột vừa đổi (ẩn/bỏ cột thì nút Thêm cột phí), chỉ khi
  // focus đang không ở đâu (người dùng chưa bấm sang chỗ khác). Giữ tới khi đóng thông báo hay bấm chuột, vì sổ có thể vẽ lại hai lần.
  function refocus() {
    const now = document.activeElement;
    if (!focusTarget || (now && now !== document.body && now.isConnected)) return;
    (root.querySelector(focusTarget) ?? root.querySelector('.fee-col-add'))?.focus();
  }

  // ---- Gửi lệnh, Hoàn tác, làm sáng cột vừa đổi ----
  // Lỗi đã hiện ở thông báo (api); bộ chung đã đổi ở nơi khác thì tải lại sổ để thấy bộ mới. Trả true khi đã lưu.
  const reloadIfChanged = error => error === 'FEE_COLUMNS_CHANGED' ? api.read({ paint: true }).catch(() => {}) : null;
  async function sendShared(next) {
    const reply = await api.submitCatalog('feeColumns', { expected_fee_type_ids: sharedIds(), fee_type_ids: next });
    if (reply.status === 'error') await reloadIfChanged(reply.result?.error);
    return reply.status === 'saved';
  }
  async function sendBook(next) {
    const reply = await api.submit('bookFeeColumns', { fee_type_ids: next });
    const outcome = api.lastOutcome();
    if (outcome?.status === 'error') await reloadIfChanged(reply?.error ?? outcome.result?.error);
    return outcome?.status === 'saved';
  }
  const sharedStep = (next, before) => ({ run: () => sendShared(next), undo: () => sendShared(before) });
  const bookStep = (next, before) => ({ run: () => sendBook(next), undo: () => sendBook(before) });
  async function guarded(run) {
    if (sending) return false;
    sending = true;
    try { return await run(); } catch (error) { ctx.showNotice(error.message); return false; } finally { sending = false; }
  }
  async function change(step, lit, text, sumOf, target) {
    const sum = monthSums().get(sumOf);
    if (!await guarded(step.run)) return;
    light(lit);
    focusTarget = target;
    refocus();
    window.CongNoThongBao?.show(text(sum), { kind: 'ok', onHide: unlight, action: { label: 'Hoàn tác', run: async () => {
      if (!await guarded(step.undo)) return;
      focusTarget = target;
      refocus();
      window.CongNoThongBao?.show('Đã hoàn tác.', { kind: 'ok' });
    } } });
  }
  const litCells = () => {
    if (flash === null) return [];
    if (flash !== 'other') return [...root.querySelectorAll(`td.fee[data-fee-type="${flash}"]`),
      ...[...root.querySelectorAll(columnButton(flash))].map(button => button.closest('th'))];
    return [...root.querySelectorAll('td.fee-other'), ...[...root.querySelectorAll('th.fee-h')].filter(th => !th.querySelector('.fee-col-menu'))];
  };
  function light(lit) {
    unlight();
    flash = lit;
    const cells = litCells();
    for (const cell of cells) cell?.classList.add('fee-col-lit');
    // Bảng rộng hơn khung thì cuộn ngang tới cột vừa đổi (hai khung tiêu đề và thân cuộn theo nhau).
    const head = cells.find(cell => cell?.tagName === 'TH'), box = head?.closest('.trip-head-scroll');
    if (box && (head.offsetLeft < box.scrollLeft || head.offsetLeft + head.offsetWidth > box.scrollLeft + box.clientWidth)) {
      const left = Math.max(0, head.offsetLeft - (box.clientWidth - head.offsetWidth) / 2);
      box.scrollLeft = left;
      const body = box.parentElement?.querySelector('.trip-body-scroll');
      if (body) body.scrollLeft = left;
    }
  }
  function unlight() {
    for (const cell of root.querySelectorAll('.fee-col-lit')) cell.classList.remove('fee-col-lit');
    flash = null;
    focusTarget = null;
  }

  // ---- Gắn vào sổ ----
  // Nút Thêm cột phí trên thanh bảng chuyến của bảng sổ (bảng chi tiết không có cột riêng nên không có nút).
  ctx.feeColumnAdd = () => '<button type="button" class="fee-col-add" aria-haspopup="menu" aria-expanded="false" '
    + 'aria-label="Thêm cột phí" data-tip="Thêm cột phí\nChỉ cho sổ này"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="8" height="16" rx="1.5"/><path d="M18 8.5v7M14.5 12h7"/></svg></button>';
  ctx.colsAfterRender = () => {
    if (flash !== null) for (const cell of litCells()) cell?.classList.add('fee-col-lit');
    if (pop) place();
    refocus();
  };
  ctx.busyChecks.push(() => Boolean(pop) || sending);
  root.addEventListener('click', event => {
    const head = event.target.closest('.fee-col-menu'), add = event.target.closest('.fee-col-add');
    if (!head && !add) return;
    const same = pop && (add ? pop.kind === 'add' : pop.kind === 'col' && pop.typeId === Number(head.dataset.feeType));
    if (same) close(); else open(add ? 'add' : 'col', add ? null : Number(head.dataset.feeType));
  });
  document.addEventListener('pointerdown', event => {
    focusTarget = null;
    if (pop && !pop.el.contains(event.target) && !event.target.closest?.('.fee-col-menu, .fee-col-add')) close(false);
  }, true);
  // Cuộn (người cuộn, hay sổ vẽ lại tự đặt lại chỗ cuộn của bảng): menu đi theo nút; nút ra khỏi màn thì đóng.
  window.addEventListener?.('scroll', event => {
    if (!pop || pop.el.contains(event.target)) return;
    const box = opener()?.getBoundingClientRect();
    if (!box || box.bottom < 0 || box.top > window.innerHeight || box.right < 0 || box.left > window.innerWidth) close(false);
    else place();
  }, true);
  window.addEventListener?.('resize', () => close(false));
};
