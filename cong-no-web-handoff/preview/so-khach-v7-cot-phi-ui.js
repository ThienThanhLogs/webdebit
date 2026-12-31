/* Sổ khách V7 bản live — cột phụ phí: bộ chung mọi sổ (COT-PHU-PHI-02) rồi cột riêng của sổ (COT-PHU-PHI-03), spec
 * specs/v7-cot-phu-phi-chung.md. Tên cột phí trên tiêu đề là nút mở menu chung (cong-no-menu.js; nội dung ở so-khach-v7-cot-phi-menu.js):
 * cột chung dời, ẩn ở mọi sổ (gửi bộ đang thấy và bộ mới; máy chủ đang có bộ khác thì FEE_COLUMNS_CHANGED, sổ tải bộ mới); cột riêng
 * dời, bỏ chỉ ở sổ này (lệnh sổ có version, ghi Lịch sử sổ) hay Dùng cho mọi sổ. Nút Thêm cột phí thêm cột cho sổ đang mở.
 * Ẩn, bỏ cột và thêm cột Cước tàu thì hỏi trước (MENU-COT-01). Xong thì thông báo có Hoàn tác, cột vừa đổi sáng khoảng 2 giây rồi mờ
 * đi (so-khach-v7-cot-phi.css). Ẩn hay bỏ cột không xóa khoản nào: tiền loại đó cộng vào cột Khác.
 * Danh mục (loại mới, đổi tên, chi hộ, ngừng dùng) ở Quản trị › Loại phụ phí. Hợp đồng ctx: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).cols = ctx => {
  'use strict';
  const { root, model, api, escape, monthKey, monthLabel } = ctx;
  const menus = window.SoKhachV7ColMenu;
  let asking = false;    // hộp hỏi trước khi đổi đang mở
  let sending = false;
  let flash = null;      // mã loại vừa đổi, hoặc 'other' khi vừa ẩn/bỏ cột (tiền sang cột Khác)
  let focusTarget = null; // chọn nút nhận focus sau khi sổ vẽ lại (refocus)
  const isAdmin = () => document.documentElement?.dataset?.role !== 'user';
  const money = value => CongNoFormat.money(value, { unit: true });
  const bookIds = () => [...ctx.bookFeeIds];
  const sharedIds = () => ctx.feeColumnIds.filter(id => !ctx.bookFeeIds.includes(id));
  const name = id => ctx.feeTypeName(id);

  // Tổng từng loại của tháng đang xem (chuyến tính tiền và dòng sổ gốc), cho menu của dấu + cạnh cột Khác và hộp hỏi.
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
    return menus.column({ book: ctx.bookFeeIds.includes(id), at: shown.indexOf(id), count: shown.length, ocean: id === ctx.oceanId, admin: isAdmin() });
  }
  function addMenu() {
    const sums = monthSums(), have = new Set(ctx.feeColumnIds);
    const types = (ctx.feeTypes ?? []).filter(type => type.active && (!type.system_key || type.system_key === 'ocean') && !have.has(Number(type.id)))
      .map(type => ({ id: Number(type.id), name: String(type.name), sum: sums.get(Number(type.id)), ocean: type.system_key === 'ocean' }));
    return menus.add({ money, types });
  }

  // ---- Menu và hộp hỏi (ngoài #app: sổ vẽ lại #app không làm mất) ----
  function openMenu(button) {
    const id = button.matches('.fee-col-add') ? null : Number(button.dataset.feeType);
    const run = item => () => item.act === 'new' ? nameType() : (item.ask ? confirm : apply)(item.act, item.typeId ?? id);
    CongNoMenu.open({ name: id === null ? 'Thêm cột phụ phí cho sổ này' : `Cột ${name(id)}`, align: id === null ? 'end' : 'start',
      opener: () => root.querySelector(id === null ? '.fee-col-add' : columnButton(id)),
      groups: (id === null ? addMenu() : columnMenu(id)).map(group => ({ ...group, items: group.items.map(item => ({ ...item, run: item.href ? undefined : run(item) })) })) });
  }
  function confirm(act, id) {
    const { title, button, rows } = menus.ask({ act, name: name(id), month: monthLabel(ctx.shownMonthKey(ctx.snapshot)), sum: monthSums().get(id), money });
    asking = true;
    CongNoModal.open({ kind: 'hoi', title, onClose: () => { asking = false; },
      body: rows.map(([label, value, main]) => `<div class="cn-pair"><span>${escape(label)}</span><${main ? 'b' : 'span'}>${escape(value)}</${main ? 'b' : 'span'}></div>`).join(''),
      actions: [{ label: button, primary: true, run: box => { box.busy(true); apply(act, id, box); } }] });
  }
  // Loại chưa có trong danh mục: gõ tên là thêm loại (dùng chung mọi sổ) rồi thêm cột cho sổ này. Tên của loại đã có thì dùng loại đó.
  function nameType() {
    asking = true;
    const box = CongNoModal.open({ kind: 'nhap', title: 'Thêm cột loại phí mới', draftKey: 'cot-phi-loai-moi', onClose: () => { asking = false; },
      body: '<label class="cn-field"><span>Tên loại phí</span><input class="cn-input" name="ten" maxlength="200" autocomplete="off"></label>',
      actions: [{ label: 'Thêm cột', primary: true, run: addNamed }] });
    box.body.querySelector('input').focus();
  }
  async function addNamed(box) {
    box.error('');
    box.busy(true);
    try {
      const { type } = await ctx.feeTypeNamed(box.body.querySelector('input').value), id = Number(type.id);
      if (ctx.feeColumnIds.includes(id)) throw Error(`Sổ này đã có cột ${type.name}.`);
      if (!type.active) throw Error(`Loại ${type.name} đã ngừng dùng.`);
      if (type.system_key && type.system_key !== 'ocean') throw Error(`${type.name} không làm cột riêng được.`);
      if (type.system_key !== 'ocean') { await apply('add', id, box); return; }
      box.done();
      confirm('add', id);
    } catch (problem) {
      box.busy(false);
      box.error(problem.message);
    }
  }
  const notShown = id => ctx.shownFeeIds.includes(id) ? ''
    : ` Tháng đang xem không có khoản loại này nên cột chưa hiện.`;
  // Làm việc đã chọn với cột `id`. box: hộp hỏi đang chờ lệnh xong.
  function apply(act, id, box = null) {
    const shared = sharedIds(), book = bookIds();
    if (act === 'add') {
      // Cột vừa thêm luôn hiện, kể cả còn trống. Bảng chật thì các cột trống khác tự ẩn (SO-KHACH-MOT-TO-01 (5)): nói ra để khỏi tưởng mất cột.
      const wide = ctx.feeShowAll;
      ctx.keepFeeColumn(id);
      return change(bookStep([...book, id], book), id, sum => `Đã thêm cột ${name(id)} cho sổ này${sum === undefined ? '.' : `: ${money(sum)} tách khỏi cột Khác.`}${
        wide && !ctx.feeShowAll && ctx.feeEmpty ? ` ${ctx.feeEmpty} cột trống khác tạm ẩn cho vừa màn.` : ''}`, id, columnButton(id), box);
    }
    if (act === 'hide' || act === 'drop') {
      const step = act === 'hide' ? sharedStep(shared.filter(other => other !== id), shared) : bookStep(book.filter(other => other !== id), book);
      change(step, 'other', sum => `Đã ${act === 'hide' ? `ẩn cột ${name(id)} ở mọi sổ` : `bỏ cột ${name(id)} khỏi sổ này`}.${sum === undefined
        ? '' : ` ${money(sum)} của ${name(id)} nay nằm trong cột Khác.`}`, id, '.fee-col-add', box);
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
  async function change(step, lit, text, sumOf, target, box = null) {
    const sum = monthSums().get(sumOf), saved = await guarded(step.run);
    box?.done();   // lỗi thì cũng đóng: thông báo đã nói, và sổ có thể vừa tải bộ cột mới
    if (!saved) return;
    light(lit);
    focusTarget = target;
    refocus();
    window.CongNoThongBao?.show(text(sum), { kind: 'ok', onHide: () => { unlight(); focusTarget = null; }, action: { label: 'Hoàn tác', run: async () => {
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
  }

  // ---- Gắn vào sổ ----
  // Dấu + ở tên cột Khác (COT-PHI-CANH-KHAC-01): cột mới là tiền tách ra từ cột đó, và mọi việc của cột đều nằm trên hàng tên cột.
  ctx.feeColumnAdd = () => '<button type="button" class="fee-col-add" aria-haspopup="menu" aria-expanded="false" '
    + 'aria-label="Thêm cột phí" data-tip="Thêm cột phí\nChỉ cho sổ này"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>';
  ctx.colsAfterRender = () => {
    if (flash !== null) for (const cell of litCells()) cell?.classList.add('fee-col-lit');
    CongNoMenu.place();
    refocus();
    window.SoKhachV7LoiBong?.veLai(ctx.feeTypes);   // chạy bóng đọc thứ tự dòng vừa vẽ
  };
  ctx.busyChecks.push(() => asking || sending);
  root.addEventListener('click', event => {
    const button = event.target.closest('.fee-col-menu, .fee-col-add');
    if (!button) return;
    if (CongNoMenu.isOpen(button)) CongNoMenu.close(); else openMenu(button);
  });
  // Mờ xong thì thôi sáng, để sổ vẽ lại không sáng lần nữa. Cột chưa hiện thì không có gì mờ: thông báo tắt mới thôi (onHide).
  root.addEventListener('animationend', event => { if (event.animationName === 'fee-col-lit') unlight(); });
  document.addEventListener('pointerdown', () => { focusTarget = null; }, true);
};
