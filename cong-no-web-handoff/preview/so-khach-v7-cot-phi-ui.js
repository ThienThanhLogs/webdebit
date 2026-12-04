/* Sổ khách V7 bản live — bộ cột phụ phí dùng chung mọi sổ (COT-PHU-PHI-02, specs/v7-cot-phu-phi-chung.md).
 * Tên cột phí trên tiêu đề là nút mở menu "Cột X · áp dụng cho mọi sổ": Dời sang trái, Dời sang phải, Ẩn cột. Nút "+ Cột phí"
 * trên thanh bảng chuyến mở danh sách loại chưa có cột, loại có tiền trong tháng đang xem đứng đầu. Mỗi lệnh gửi bộ cột đang
 * thấy và bộ mới; máy chủ đang có bộ khác thì từ chối FEE_COLUMNS_CHANGED và sổ tải bộ mới. Xong thì thông báo có Hoàn tác
 * (gửi lại bộ cũ), cột vừa đổi sáng lên tới khi thông báo tắt. Ẩn cột không xóa khoản nào: tiền của loại đó cộng vào cột Khác.
 * Danh mục (loại mới, đổi tên, chi hộ, ngừng dùng) ở Quản trị › Loại phụ phí. Hợp đồng ctx: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).cols = ctx => {
  'use strict';
  const { root, model, api, escape, monthKey } = ctx;
  let pop = null;        // menu đang mở: { el, kind: 'col' | 'add', typeId }
  let sending = false;
  let flash = null;      // mã loại vừa đổi, hoặc 'other' khi vừa ẩn cột (tiền sang cột Khác)
  let focusTarget = null; // chọn nút nhận focus sau khi sổ vẽ lại (refocus)
  const isAdmin = () => document.documentElement?.dataset?.role !== 'user';
  const money = value => `${model.formatVnd(value)} đ`;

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
  // Dời một cột qua cột đang hiện kế bên (tháng khóa ẩn cột trống: dời qua cột trống không thấy gì đổi). null ở hai đầu.
  function movedSet(id, step) {
    const shown = ctx.shownFeeIds, at = shown.indexOf(id), near = shown[at + step];
    if (at < 0 || near === undefined) return null;
    const next = ctx.feeColumnIds.filter(other => other !== id);
    next.splice(next.indexOf(near) + (step > 0 ? 1 : 0), 0, id);
    return next;
  }

  const item = (act, label, { disabled = false, note = '', typeId = '' } = {}) =>
    `<button type="button" role="menuitem" class="fee-col-item" data-act="${act}"${typeId === '' ? '' : ` data-fee-type="${typeId}"`}`
    + `${disabled ? ' disabled' : ''}><span>${label}</span>${note ? `<small>${escape(note)}</small>` : ''}</button>`;
  const footer = () => `<p class="fee-col-pop-foot">${isAdmin()
    ? '<a href="/loai-phu-phi.html">Loại mới, đổi tên, chi hộ: Quản trị › Loại phụ phí</a>'
    : 'Loại mới, đổi tên, chi hộ: nhờ quản lý sửa ở Quản trị › Loại phụ phí.'}</p>`;
  function columnMenu(id) {
    const shown = ctx.shownFeeIds, at = shown.indexOf(id), name = escape(ctx.feeTypeName(id)), sum = monthSums().get(id);
    return `<p class="fee-col-pop-head">Cột <b>${name}</b> · áp dụng cho mọi sổ</p>`
      + item('left', '← Dời sang trái', { disabled: at <= 0 })
      + item('right', 'Dời sang phải →', { disabled: at < 0 || at >= shown.length - 1 })
      + '<div class="fee-col-pop-sep" role="separator"></div>'
      + item('hide', `Ẩn cột ${name}`, { note: sum === undefined ? 'Tháng này cột trống' : `Tháng này ${money(sum)} → cột Khác` })
      + footer();
  }
  function addMenu() {
    const sums = monthSums(), have = new Set(ctx.feeColumnIds);
    const list = (ctx.feeTypes ?? []).filter(type => type.active && !type.system_key && !have.has(Number(type.id)))
      .map(type => ({ id: Number(type.id), name: String(type.name), sum: sums.get(Number(type.id)) }))
      .sort((a, b) => (a.sum === undefined) - (b.sum === undefined)
        || (a.sum !== undefined && b.sum !== a.sum ? (b.sum > a.sum ? 1 : -1) : 0) || a.name.localeCompare(b.name, 'vi'));
    const items = list.map(type => item('add', escape(type.name),
      { typeId: type.id, note: type.sum === undefined ? 'tháng này chưa có' : `trong Khác: ${money(type.sum)}` })).join('');
    return '<p class="fee-col-pop-head">Thêm cột ở mọi sổ</p>'
      + (items ? `<div class="fee-col-grid">${items}</div>` : '<p class="fee-col-pop-empty">Mọi loại đang dùng đã có cột.</p>') + footer();
  }

  // ---- Menu nổi (ngoài #app: sổ vẽ lại #app không làm mất menu) ----
  const opener = () => !pop ? null : root.querySelector(pop.kind === 'add' ? '.fee-col-add' : `.fee-col-menu[data-fee-type="${pop.typeId}"]`);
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
    el.setAttribute('aria-label', kind === 'add' ? 'Thêm cột phụ phí ở mọi sổ' : `Cột ${ctx.feeTypeName(typeId)}`);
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
  function choose(event) {
    const button = event.target.closest('.fee-col-item');
    if (!button || button.disabled) return;
    const id = pop.typeId, act = button.dataset.act;
    if (act === 'add') {
      const added = Number(button.dataset.feeType);
      close();
      change([...ctx.feeColumnIds, added], added, sum => `Đã thêm cột ${ctx.feeTypeName(added)} ở mọi sổ${sum === undefined
        ? '.' + (ctx.shownFeeIds.includes(added) ? '' : ' Tháng đang xem khóa và không có khoản loại này nên cột chưa hiện.')
        : `: ${money(sum)} tách khỏi cột Khác.`}`, added, columnButton(added));
      return;
    }
    close();
    if (act === 'hide') {
      change(ctx.feeColumnIds.filter(other => other !== id), 'other', sum => `Đã ẩn cột ${ctx.feeTypeName(id)} ở mọi sổ.${sum === undefined
        ? '' : ` ${money(sum)} của ${ctx.feeTypeName(id)} nay nằm trong cột Khác.`}`, id, '.fee-col-add');
      return;
    }
    const next = movedSet(id, act === 'left' ? -1 : 1);
    if (next) change(next, id, () => `Đã dời cột ${ctx.feeTypeName(id)} sang ${act === 'left' ? 'trái' : 'phải'} ở mọi sổ.`, id, columnButton(id));
  }
  const columnButton = id => `.fee-col-menu[data-fee-type="${id}"]`;
  // Sổ vẽ lại sau khi lưu nên nút vừa bấm mất: đưa focus về nút tiêu đề của cột vừa đổi (ẩn cột thì nút + Cột phí), chỉ khi focus
  // đang không ở đâu (người dùng chưa bấm sang chỗ khác). Giữ tới khi đóng thông báo hay bấm chuột, vì sổ có thể vẽ lại hai lần.
  function refocus() {
    const now = document.activeElement;
    if (!focusTarget || (now && now !== document.body && now.isConnected)) return;
    (root.querySelector(focusTarget) ?? root.querySelector('.fee-col-add'))?.focus();
  }

  // ---- Gửi lệnh, Hoàn tác, làm sáng cột vừa đổi ----
  // Gửi bộ mới kèm bộ đang thấy. Lỗi đã hiện ở thông báo (api.send); bộ đã đổi ở nơi khác thì tải lại sổ để thấy bộ mới.
  async function send(next) {
    if (sending) return null;
    const before = [...ctx.feeColumnIds];
    sending = true;
    try {
      const reply = await api.submitCatalog('feeColumns', { expected_fee_type_ids: before, fee_type_ids: next });
      if (reply.status === 'error' && reply.result?.error === 'FEE_COLUMNS_CHANGED') await api.read({ paint: true }).catch(() => {});
      return reply.status === 'saved' ? before : null;
    } catch (error) { ctx.showNotice(error.message); return null; }
    finally { sending = false; }
  }
  async function change(next, lit, text, sumOf, target) {
    const sum = monthSums().get(sumOf);
    const before = await send(next);
    if (!before) return;
    light(lit);
    focusTarget = target;
    refocus();
    window.CongNoThongBao?.show(text(sum), { kind: 'ok', onHide: unlight, action: { label: 'Hoàn tác', run: async () => {
      if (!await send(before)) return;
      focusTarget = target;
      refocus();
      window.CongNoThongBao?.show('Đã hoàn tác.', { kind: 'ok' });
    } } });
  }
  const litCells = () => {
    if (flash === null) return [];
    if (flash !== 'other') return [...root.querySelectorAll(`td.fee[data-fee-type="${flash}"]`),
      ...[...root.querySelectorAll(`.fee-col-menu[data-fee-type="${flash}"]`)].map(button => button.closest('th'))];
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
  // Nút "+ Cột phí" trên thanh bảng chuyến của bảng sổ (bảng chi tiết không có cột riêng nên không có nút).
  ctx.feeColumnAdd = () => '<button type="button" class="fee-col-add" aria-haspopup="menu" aria-expanded="false" '
    + 'title="Thêm cột phụ phí ở mọi sổ">+ Cột phí</button>';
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
    if (pop &&!pop.el.contains(event.target) && !event.target.closest?.('.fee-col-menu, .fee-col-add')) close(false);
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
