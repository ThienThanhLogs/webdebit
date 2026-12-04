/* Sổ khách V7 bản live — Phụ phí nhiều loại (PHU-PHI-01, specs/v7-phu-phi-nhieu-loai.md), theo mockup
 * preview/mockups/phu-phi-nhieu-loai đã duyệt 29/10/2026: ô cột riêng gõ số, khung Chi tiết phụ phí, thêm một khoản
 * cho nhiều chuyến, Cài đặt loại phụ phí. Nạp trước so-khach-v7-ui.js, dùng chung phạm vi initLive qua ctx (hợp đồng: so-khach-v7-ctx.js).
 * Mọi số tiền lấy từ server; model chỉ cộng các khoản để hiện và tính trước Thành tiền khi hỏi lại. */
(window.SoKhachV7LiveParts ??= {}).fee = ctx => {
  'use strict';
  const { root, model, api, escape, monthKey, showNotice, redraw, submit } = ctx;
  const vndText = value => value === null || value === undefined ? '–' : model.formatVnd(BigInt(value));
  // Chuyến đang tích để thêm một khoản cho nhiều chuyến: ô tích và thanh việc làm chung của sổ (NUT-XOA-DONG-02,
  // so-khach-v7-row-act-ui.js); ở đây chỉ lấy các chuyến thêm phụ phí được.
  const selected = () => ctx.rowPicks({ fee: true });
  let drawer = null;                   // { target } | { batch: true }
  let drawerError = '';
  let settingsError = '';
  let editingLine = null;              // id khoản đang sửa số trong khung
  let renaming = null;                 // id loại đang đổi tên trong cài đặt

  let typesError = '';
  // Khung, hộp hỏi và cài đặt nằm ngoài #app (sổ vẽ lại #app mỗi lần đọc); trang thử không có DOM thật thì dùng vỏ rỗng.
  const layer = (tag, className, attrs = []) => {
    if (typeof document.createElement !== 'function') {
      return { hidden: true, innerHTML: '', onclick: null, onkeydown: null, addEventListener() {}, setAttribute() {},
        querySelector: () => null, contains: () => false };
    }
    const element = document.createElement(tag);
    element.className = className;
    element.hidden = true;
    for (const [name, value] of attrs) element.setAttribute(name, value);
    document.body.append(element);
    return element;
  };
  const drawerEl = layer('aside', 'fee-drawer', [['aria-label', 'Chi tiết phụ phí']]);
  const confirmEl = layer('div', 'fee-confirm', [['role', 'dialog'], ['aria-modal', 'true'], ['aria-label', 'Hỏi lại trước khi ghi phụ phí']]);
  const settingsEl = layer('div', 'fee-settings', [['role', 'dialog'], ['aria-modal', 'true'], ['aria-label', 'Cài đặt loại phụ phí']]);

  const types = () => ctx.feeTypes ?? [];
  const typeOf = id => types().find(type => Number(type.id) === Number(id));
  const isSystem = type => type?.system_key != null;
  // Khoản mới chọn được: loại đang dùng, trừ "Phụ phí ban đầu" (chỉ migration tạo). Khoản cũ giữ được loại hiện có.
  const usable = keep => types().filter(type => type.active && type.system_key !== 'initial' || Number(type.id) === Number(keep));
  const options = (selectedId, keep) => usable(keep).map(type =>
    `<option value="${type.id}"${Number(type.id) === Number(selectedId) ? ' selected' : ''}>${escape(type.name)}</option>`).join('');

  function monthLocked(key) {
    const snapshot = ctx.snapshot;
    const flag = (snapshot?.month_locks ?? []).find(row => monthKey(row.month) === key);
    return flag ? flag.locked : key !== monthKey(snapshot?.today_month);
  }
  // Đích của một lệnh phụ phí: chuyến web hoặc dòng sổ gốc, kèm lý do không sửa được nếu có.
  function findTarget(target) {
    const [kind, idText] = String(target).split(':');
    const id = Number(idText);
    const snapshot = ctx.snapshot;
    if (kind === 'trip') {
      const row = (snapshot?.trips ?? []).find(trip => trip.id === id);
      if (!row) return null;
      const locked = monthLocked(monthKey(row.month));
      const blocked = locked ? 'Tháng đã khóa — mở khóa tháng để sửa phụ phí.'
        : row.status === 'pending_review' ? 'Chuyến đang CHỜ KIỂM — kết luận chuyến trước rồi mới sửa phụ phí.'
        : row.status !== 'confirmed' ? 'Chuyến đã loại, không sửa phụ phí.' : '';
      return { target, payload: { trip_id: id }, row, lines: row.fee_lines ?? [], what: row.container || 'phí lẻ',
        date: row.event_date, unitPrice: row.unit_price_vnd, locked, blocked, countedDiffers: false };
    }
    const row = (snapshot?.legacy_rows ?? []).find(item => item.id === id && item.kind !== 'receipt');
    if (!row) return null;
    const cur = row.current ?? {};
    const locked = monthLocked(monthKey(row.month));
    const blocked = locked ? 'Tháng đã khóa — mở khóa tháng để sửa phụ phí.'
      : cur.unit_price_vnd == null ? 'Dòng này chưa có đơn giá — điền đơn giá trước rồi mới sửa phụ phí.' : '';
    return { target, payload: { legacy_row_id: id }, row, lines: row.fee_lines ?? [], what: cur.container || 'phí lẻ',
      date: cur.event_date, unitPrice: cur.unit_price_vnd, counted: cur.counted_vnd, locked, blocked,
      countedDiffers: row.counted_differs === true };
  }

  // Dòng sổ gốc có Thành tiền khác đơn giá + phụ phí: lần sửa phí đầu tiên tính lại Thành tiền — hỏi trước khi ghi.
  function confirmRecount(items) {
    const changing = items.filter(item => item.info.countedDiffers);
    if (!changing.length) return Promise.resolve(true);
    const rows = changing.map(({ info, change }) => recountItem(info, model.recountPreview(info.counted, info.unitPrice, info.lines, change))).join('');
    return ask(`<h2>Thành tiền sẽ đổi</h2>
      <p>${changing.length > 1 ? `${changing.length} dòng có` : 'Dòng này có'} Thành tiền khác đơn giá + phụ phí. Sau lệnh này Thành tiền tính lại = đơn giá + các khoản phụ phí:</p>
      <ul>${rows}</ul><p class="fee-muted">Số dư đầu không đổi; phần chênh ghi ở Lịch sử.</p>`, 'Ghi', '.fee-yes');
  }
  const recountItem = (info, preview) => `<li><b>${escape(info.what)}</b>: Thành tiền đang là <b>${model.formatVnd(preview.beforeVnd)}</b> → <b>${model.formatVnd(preview.afterVnd)}</b>
    (${preview.deltaVnd >= 0n ? '+' : ''}${model.formatVnd(preview.deltaVnd)})</li>`;
  // Hộp hỏi một câu: trả true khi bấm nút ghi; Thôi, Esc hoặc bấm ra nền là false.
  function ask(body, yes, focus) {
    return new Promise(resolve => {
      confirmEl.innerHTML = `<div class="fee-confirm-box">${body}
        <div class="fee-actions"><button type="button" class="fee-no">Thôi</button><button type="button" class="fee-yes">${yes}</button></div></div>`;
      // cong-no-modal.js coi hộp aria-modal đứng sau cùng trong trang là hộp trên cùng, còn lại thành inert. Hộp hỏi tạo trước
      // hộp Cài đặt nên khi hỏi đè lên Cài đặt thì chính nó bị inert: đưa xuống cuối <body> trước khi hiện.
      if (confirmEl.isConnected) document.body.append(confirmEl);
      confirmEl.hidden = false;
      // Đặt con trỏ sau một nhịp: phím Enter vừa lưu ô không được bấm luôn nút ghi.
      setTimeout(() => confirmEl.querySelector(focus)?.focus(), 0);
      // GHI-CAU-BAO-01: ghi tiêu đề hộp và cách trả lời; click có detail 0 là do phím Enter/Space trên nút đang có tiêu điểm.
      const title = confirmEl.querySelector('h2')?.textContent ?? 'Hộp hỏi phụ phí';
      const close = (answer, how) => {
        window.CongNoGhiCauBao?.report('ask', `${title} → ${how}`);
        confirmEl.hidden = true; confirmEl.innerHTML = ''; confirmEl.onclick = null; confirmEl.onkeydown = null; resolve(answer);
      };
      const by = event => (event.detail === 0 ? 'phím' : 'chuột');
      confirmEl.onclick = event => {
        if (event.target.closest('.fee-yes')) close(true, `${yes} (${by(event)})`);
        else if (event.target.closest('.fee-no')) close(false, `Thôi (${by(event)})`);
        else if (event.target === confirmEl) close(false, 'Thôi (bấm ra nền)');
      };
      // Esc chỉ đóng hộp hỏi: không lan lên document, nơi Esc đóng tiếp khung chi tiết hay hộp Cài đặt nằm dưới.
      confirmEl.onkeydown = event => { if (event.key === 'Escape') { event.stopPropagation(); close(false, 'Thôi (Esc)'); } };
    });
  }

  const waitText = 'Lệnh trước đang lưu. Đợi một chút rồi làm lại.';
  // Gửi một lệnh sổ; trả '' khi đã lưu, thông báo lỗi khi không.
  async function send(action, fields) {
    if (api.sending?.()) return waitText;   // gửi lúc này bị từ chối ngay, chưa tới máy chủ: đừng báo "Chưa lưu được"
    const result = await submit(action, fields);
    const outcome = api.lastOutcome();
    if (outcome?.status === 'saved') return '';
    return result?.message || outcome?.result?.message
      || (outcome?.status === 'stale' ? 'Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.' : 'Chưa lưu được. Thử lại.');
  }

  // ---- Ô cột riêng: bấm → gõ số → Enter lưu (một lệnh "đặt loại = số"), Esc thôi; xóa trắng = bỏ mọi khoản loại đó. ----
  function openOwn(td) {
    const info = findTarget(td.dataset.feeTarget);
    if (!info) return;
    if (info.blocked) { showNotice(info.blocked); return; }
    const typeId = Number(td.dataset.feeType), spot = ctx.markOf(td);
    td.querySelector('.cell-error')?.remove();   // câu "Chưa lưu …" trong ô không phải số của ô
    td.innerHTML = `<input class="fee-own-input" inputmode="numeric" aria-label="${escape(ctx.feeTypeName(typeId))} mới" value="${escape(td.textContent.trim())}"><span class="cell-error" role="status"></span>`;
    const input = td.querySelector('input');
    input.focus(); input.select();
    // SO-GON-04 (L5): Enter lưu rồi tiêu điểm xuống ô cùng cột hàng dưới; Esc/Thôi về lại chính ô này.
    const down = () => ctx.stepRow(ctx.findMark(spot), 1);
    // readOnly: ô đã đóng hay đã nhận số, lần vẽ lại sau đó không coi là chữ gõ dở (focusMark, so-khach-v7-edit-ui.js).
    const close = () => { input.readOnly = true; redraw(); };
    input.addEventListener('keydown', async event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const error = td.querySelector('.cell-error');
      let amount;
      try { amount = model.parseFeeInput(input.value, typeOf(typeId)?.sign, { allowBlank: true }); }
      catch (problem) { error.textContent = problem.message; return; }
      const current = model.feeCells(info.lines, [typeId]).own[0];
      if (current === amount) { close(); down(); return; }
      input.readOnly = true;
      if (!await confirmRecount([{ info, change: { set: { typeId, amountVnd: amount } } }])) { close(); ctx.findMark(spot)?.focus(); return; }
      // NHAP-NHANH-01: ô hiện số ngay, Thành tiền của dòng "…" tới khi máy chủ tính; lệnh "đặt loại = số" ghi nền.
      const fields = { target: info.payload, fee_type_id: typeId, amount_vnd: amount === null ? null : amount.toString() };
      try { api.quick('feeSet', fields, { patch: data => model.patchLedger(data, 'feeSet', fields), label: `${ctx.feeTypeName(typeId)} của ${info.what}` }); }
      catch (problem) { input.readOnly = false; showNotice(problem.message); if (td.isConnected) td.querySelector('.cell-error').textContent = problem.message; return; }
      if (!td.isConnected) { ctx.findMark(spot)?.focus(); return; }
      td.textContent = amount === null ? '' : model.formatVnd(amount);
      td.classList.add('is-saving');
      const total = td.closest('tr[data-row]')?.lastElementChild;
      if (total && total !== td) { total.textContent = '…'; total.classList.add('is-saving'); }
      down();
    });
  }

  // ---- Xóa khoản: mất ngay trên sổ, lệnh đi lần lượt ở nền như ô cột riêng (NHAP-NHANH-01) ----
  // Trước 30/11/2026 mỗi lần xóa chờ gửi lệnh rồi đọc lại cả sổ (vài giây), bấm xóa tiếp trong lúc đó thì không gửi được.
  // Trả '' khi đã xếp hàng; máy chủ từ chối thì hàng đợi báo khoản nào chưa xóa và đọc lại sổ.
  function queueVoids(items) {
    if (api.sending?.()) return waitText;
    try {
      for (const { info, line } of items) {
        const fields = { fee_line_id: Number(line.id) };
        api.quick('feeVoid', fields, { patch: data => model.patchLedger(data, 'feeVoid', fields), label: `lệnh xóa ${ctx.feeTypeName(line.fee_type_id)} của ${info.what}` });
      }
    } catch (problem) { return problem.message; }
    return '';
  }
  // Delete/Backspace như Sheet: vùng ô đã chọn (CHEP-O-01) hoặc ô phụ phí đang đứng. Ô cột riêng gồm các khoản loại đó, ô Khác
  // gồm mọi khoản không có cột riêng đang hiện (như model.feeCells). Xóa tiền nên luôn hỏi một câu, tiêu điểm ở Thôi.
  async function deleteCells(cells) {
    if (cells.some(td => !td.matches('td.fee'))) { showNotice('Phím Delete chỉ xóa khoản phụ phí. Chọn vùng chỉ gồm ô phụ phí.'); return; }
    const items = [], blocked = new Map();
    let saving = false;
    for (const td of cells) {
      const info = td.dataset.feeTarget && findTarget(td.dataset.feeTarget);
      if (!info) continue;
      const own = td.dataset.feeType, shown = ctx.shownFeeIds.map(Number);
      const lines = info.lines.filter(line => own === undefined ? !shown.includes(Number(line.fee_type_id)) : Number(line.fee_type_id) === Number(own));
      if (!lines.length) continue;
      if (info.blocked) blocked.set(info.target, info.blocked);
      else if (lines.some(line => line.id == null)) saving = true;   // khoản vừa gõ, máy chủ chưa trả id
      else items.push(...lines.map(line => ({ info, line })));
    }
    if (saving) { showNotice('Ô vừa sửa còn đang lưu. Đợi lưu xong rồi xóa.'); return; }
    if (!items.length) { if (blocked.size) showNotice([...blocked.values()][0]); return; }
    const spot = ctx.markOf(cells[0]);
    const rows = [...new Map(items.map(item => [item.info.target, item.info])).values()];   // một dòng sổ có thể chọn nhiều ô
    const list = items.map(({ info, line }) => `<li><b>${escape(info.what)}</b> · ${escape(ctx.feeTypeName(line.fee_type_id))} ${vndText(line.amount_vnd)}</li>`).join('');
    const recount = rows.filter(info => info.countedDiffers).map(info => {
      const kept = info.lines.filter(line => !items.some(item => item.line.id === line.id));
      return recountItem(info, model.recountPreview(info.counted, info.unitPrice, kept, {}));
    }).join('');
    const total = model.feeCells(items.map(item => item.line), []).totalVnd;
    const yes = await ask(`<h2>Xóa ${items.length} khoản phụ phí?</h2>
      <p>${rows.length} dòng, tổng <b>${model.formatVnd(total)}</b>. Lịch sử vẫn ghi.</p><ul class="fee-voidlist">${list}</ul>
      ${recount ? `<p>Thành tiền tính lại = đơn giá + các khoản còn lại:</p><ul>${recount}</ul>` : ''}
      ${blocked.size ? `<p class="fee-info">${blocked.size} dòng không xóa được: ${escape([...new Set(blocked.values())].join(' '))}</p>` : ''}`,
    `Xóa ${items.length} khoản`, '.fee-no');
    ctx.findMark(spot)?.focus();
    if (!yes) return;
    const error = queueVoids(items);
    if (error) showNotice(error);
  }
  document.addEventListener('keydown', event => {
    if ((event.key !== 'Delete' && event.key !== 'Backspace') || event.defaultPrevented || event.repeat) return;
    if (event.ctrlKey || event.metaKey || event.altKey || !confirmEl.hidden) return;
    if (event.target.matches?.('input:not([type="checkbox"]),select,textarea')) return;   // đang gõ: phím thuộc ô nhập
    if (event.target !== document.body && !root.contains(event.target)) return;   // khung, hộp ngoài sổ: không đụng
    let cells = [...(root.querySelectorAll?.('table.trip-list td.cell-range') ?? [])];
    if (!cells.length) {
      const here = event.target.closest?.('table.trip-list td.fee');
      if (!here) return;
      cells = [here];
    }
    event.preventDefault();
    deleteCells(cells);
  });

  // ---- Khung Chi tiết phụ phí ----
  function drawerHtml() {
    if (drawer.batch) {
      const targets = selected().map(findTarget).filter(Boolean);
      return `<header><h2>Thêm một khoản cho ${targets.length} chuyến<small>${targets.map(info => escape(info.what)).join(', ')}</small></h2><button type="button" class="fee-close">Đóng</button></header>
        <div class="fee-body"><p>Mỗi chuyến nhận một khoản giống nhau. Tất cả cùng vào, hoặc không chuyến nào vào.</p>${addForm(`Thêm cho ${targets.length} chuyến`)}</div>`;
    }
    const info = findTarget(drawer.target);
    const frozen = Boolean(info.blocked);
    const rows = info.lines.map(line => {
      const type = typeOf(line.fee_type_id);
      const tags = (ctx.feeColumnIds.includes(Number(line.fee_type_id)) ? '<span class="fee-tag">cột riêng</span>' : '')
        + (type?.kind === 'pass_through' ? '<span class="fee-tag pass">chi hộ</span>' : '');
      if (frozen || line.id == null) return `<tr><td>${escape(type?.name ?? ctx.feeTypeName(line.fee_type_id))}${tags ? `<br>${tags}` : ''}</td><td class="num"><b>${vndText(line.amount_vnd)}</b></td><td>${escape(line.note ?? '')}</td><td></td></tr>`;
      const amount = editingLine === line.id
        ? `<input class="fee-line-amount" data-line="${line.id}" inputmode="numeric" value="${vndText(line.amount_vnd)}" aria-label="Số tiền mới">`
        : vndText(line.amount_vnd);
      return `<tr><td><select class="fee-line-type" data-line="${line.id}" aria-label="Loại">${options(line.fee_type_id, line.fee_type_id)}</select>${tags}</td>
        <td class="num fee-amt" data-line="${line.id}" tabindex="0" role="button" aria-label="Sửa số tiền ${vndText(line.amount_vnd)}">${amount}</td>
        <td><input class="fee-line-note" data-line="${line.id}" value="${escape(line.note ?? '')}" placeholder="Ghi chú" aria-label="Ghi chú" maxlength="2000"></td>
        <td><button type="button" class="fee-del" data-line="${line.id}" aria-label="Xóa khoản ${escape(type?.name ?? '')} ${vndText(line.amount_vnd)}" title="Xóa khoản">🗑</button></td></tr>`;
    }).join('');
    const total = model.feeCells(info.lines, []).totalVnd;
    return `<header><h2>Chi tiết phụ phí<small>${escape(info.what)}${info.date ? ` · ${escape(ctx.dateText(info.date))}` : ''}${info.unitPrice != null ? ` · đơn giá ${vndText(info.unitPrice)}` : ''}</small></h2><button type="button" class="fee-close">Đóng</button></header>
      <div class="fee-body">${typesError ? `<p class="fee-error">${escape(typesError)}</p>` : ''}${info.blocked ? `<p class="fee-info">${escape(info.blocked)}</p>` : ''}
        ${info.lines.length ? `<table class="fee-lines"><thead><tr><th>Loại</th><th class="num">Số tiền</th><th>Ghi chú</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="fee-muted">Chưa có khoản phụ phí nào.</p>'}
        <div class="fee-sumline"><span>Tổng phụ phí</span><span>${total === null ? '–' : model.formatVnd(total)}</span></div>
        <div class="fee-sumline calc">${calcLine(info, total)}</div>
        ${frozen ? '' : addForm('Thêm')}</div>`;
  }
  // Thành tiền ngay trong khung (khung che cột Thành tiền của sổ): số server, phép tính chỉ để đọc.
  function calcLine(info, total) {
    const amount = info.target.startsWith('trip:') ? info.row.amount_vnd : model.legacyShown(info.counted, info.row);
    if (info.row.saving) return '<span>Thành tiền</span><b title="Đang lưu, chờ máy chủ tính">…</b>';
    if (amount == null) return '<span>Thành tiền</span><b>chưa tính — thiếu đơn giá</b>';
    if (info.countedDiffers) return `<span>Thành tiền đang là</span><b>${vndText(amount)}</b>`;
    // VAT-SO-01: chuyến của sổ cộng VAT thì phép tính có cả số VAT máy chủ trả, cho khớp Thành tiền.
    const vat = info.row.vat_vnd != null && String(info.row.vat_vnd) !== '0' ? ` + VAT ${vndText(info.row.vat_vnd)}` : '';
    return `<span>Thành tiền${info.unitPrice != null ? ` = ${vndText(info.unitPrice)} + ${total === null ? '0' : model.formatVnd(total)}${vat}` : ''}</span><b>${vndText(amount)}</b>`;
  }
  function addForm(label) {
    const other = types().find(type => type.system_key === 'other');
    return `<form class="fee-add"><h3>Thêm khoản</h3><select class="fee-add-type" aria-label="Loại">${options(other?.id)}</select>
      <input class="fee-add-amount" inputmode="numeric" placeholder="Số tiền" aria-label="Số tiền"><input class="fee-add-note" placeholder="Ghi chú (tùy chọn)" aria-label="Ghi chú" maxlength="2000">
      <p class="fee-error" role="alert">${escape(drawerError)}</p><button type="submit">${label}</button></form>`;
  }
  function renderDrawer() {
    if (drawer && !drawer.batch && !findTarget(drawer.target)) drawer = null;
    if (drawer?.batch && !selected().length) drawer = null;
    drawerEl.hidden = !drawer;
    drawerEl.innerHTML = drawer ? drawerHtml() : '';
    root.querySelectorAll('.fee-other.open').forEach(cell => cell.classList.remove('open'));
    if (drawer?.target) root.querySelector(`.fee-other[data-fee-target="${drawer.target}"]`)?.classList.add('open');
  }
  function openDrawer(next) { drawer = next; drawerError = ''; editingLine = null; renderDrawer(); drawerEl.querySelector(next.batch ? '.fee-add-amount' : '.fee-close')?.focus(); }
  function closeDrawer() {
    const back = drawer?.target;
    drawer = null; renderDrawer();
    if (back) root.querySelector(`.fee-other[data-fee-target="${back}"]`)?.focus();
  }
  async function drawerCommand(action, fields, items) {
    if (!await confirmRecount(items)) return;
    drawerError = await send(action, fields);
    editingLine = null;
    renderDrawer();
    return drawerError === '';
  }
  const lineOf = id => findTarget(drawer.target)?.lines.find(line => line.id === Number(id));

  drawerEl.addEventListener('click', async event => {
    if (event.target.closest('.fee-close')) { closeDrawer(); return; }
    const amount = event.target.closest('.fee-amt');
    if (amount && !amount.querySelector('input')) {
      editingLine = Number(amount.dataset.line); renderDrawer();
      const input = drawerEl.querySelector('.fee-line-amount'); input.focus(); input.select(); return;
    }
    const remove = event.target.closest('.fee-del');
    if (remove) {
      const info = findTarget(drawer.target), line = lineOf(remove.dataset.line);
      if (!line || !await confirmRecount([{ info, change: { void: { lineId: line.id } } }])) return;
      drawerError = queueVoids([{ info, line }]);
      editingLine = null;
      renderDrawer();
      drawerEl.querySelector('.fee-close')?.focus();
    }
  });
  drawerEl.addEventListener('change', event => {
    const line = event.target.dataset.line && lineOf(event.target.dataset.line);
    if (!line) return;
    if (event.target.matches('.fee-line-type')) {
      const typeId = Number(event.target.value);
      try { model.parseFeeInput(String(line.amount_vnd), typeOf(typeId)?.sign); }
      catch (problem) { drawerError = problem.message; renderDrawer(); return; }
      // Đổi loại không đổi số tiền: Thành tiền giữ nguyên, không cần hỏi lại.
      drawerCommand('feeReplace', { fee_line_id: line.id, fee_type_id: typeId, amount_vnd: String(line.amount_vnd), note: line.note ?? '' }, []);
    }
    if (event.target.matches('.fee-line-note') && event.target.value.trim() !== (line.note ?? '')) {
      drawerCommand('feeReplace', { fee_line_id: line.id, fee_type_id: Number(line.fee_type_id), amount_vnd: String(line.amount_vnd),
        note: event.target.value.trim() }, []);
    }
  });
  drawerEl.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.target.matches('.fee-line-amount')) { event.preventDefault(); closeDrawer(); return; }
    if (event.target.matches('.fee-amt') && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); event.target.click(); return; }
    if (!event.target.matches('.fee-line-amount')) return;
    if (event.key === 'Escape') { event.preventDefault(); editingLine = null; renderDrawer(); return; }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const line = lineOf(event.target.dataset.line), info = findTarget(drawer.target);
    let amount;
    try { amount = model.parseFeeInput(event.target.value, typeOf(line.fee_type_id)?.sign); }
    catch (problem) { drawerError = `${problem.message}${problem.message.startsWith('Nhập số') ? ' — muốn bỏ khoản thì bấm thùng rác' : ''}`; renderDrawer(); return; }
    if (amount === BigInt(line.amount_vnd)) { editingLine = null; renderDrawer(); return; }
    drawerCommand('feeReplace', { fee_line_id: line.id, fee_type_id: Number(line.fee_type_id), amount_vnd: amount.toString(), note: line.note ?? '' },
      [{ info, change: { replace: { lineId: line.id, amountVnd: amount } } }]);
  });
  drawerEl.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    const typeId = Number(form.querySelector('.fee-add-type').value), note = form.querySelector('.fee-add-note').value.trim();
    let amount;
    try { amount = model.parseFeeInput(form.querySelector('.fee-add-amount').value, typeOf(typeId)?.sign); }
    catch (problem) { form.querySelector('.fee-error').textContent = problem.message; form.querySelector('.fee-add-amount').focus(); return; }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;   // bấm lặp không gửi hai lệnh
    if (drawer.batch) {
      const infos = selected().map(findTarget).filter(Boolean);
      const ok = await drawerCommand('feeAdd', { targets: infos.map(info => info.payload), fee_type_id: typeId, amount_vnd: amount.toString(), ...(note ? { note } : {}) },
        infos.map(info => ({ info, change: { add: { typeId, amountVnd: amount } } })));
      if (ok) {
        showNotice(`Đã thêm ${ctx.feeTypeName(typeId)} ${model.formatVnd(amount)} cho ${infos.length} chuyến.`);
        drawer = null; renderDrawer(); ctx.rowPicksClear();
      } else if (button.isConnected) button.disabled = false;
      return;
    }
    const info = findTarget(drawer.target);
    const ok = await drawerCommand('feeAdd', { targets: [info.payload], fee_type_id: typeId, amount_vnd: amount.toString(), ...(note ? { note } : {}) },
      [{ info, change: { add: { typeId, amountVnd: amount } } }]);
    if (ok) drawerEl.querySelector('.fee-add-amount')?.focus();
    else if (button.isConnected) button.disabled = false;
  });

  root.addEventListener('click', event => {
    const own = event.target.closest('td.fee.own[data-fee-type]');
    if (own && !own.querySelector('input')) {
      const info = findTarget(own.dataset.feeTarget);
      if (info?.blocked) showNotice(info.blocked); else if (own.classList.contains('fee-edit')) openOwn(own);
      return;
    }
    const other = event.target.closest('td.fee-other');
    if (other) { openDrawer({ target: other.dataset.feeTarget }); return; }
    if (event.target.closest('.fee-batch')) { openDrawer({ batch: true }); return; }
    if (event.target.closest('.fee-settings-open')) openSettings();
  });
  root.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('td.fee[role="button"]')) { event.preventDefault(); event.target.click(); }
  });
  // Như ô Đơn giá (GIA-O-01 A): đứng ở ô cột riêng gõ một chữ số (hoặc dấu trừ: Giảm trừ nhận số âm) là mở ô với đúng ký tự đó,
  // thay số cũ; Enter vẫn mở với số đang có. Đi đúng đường bấm chuột (click → openOwn): ô bị chặn thì báo như bấm, lệnh ghi
  // "đặt loại = số" không đổi. Ô Khác mở khung nhiều dòng nên không mở bằng phím gõ (diễn tập đường nhập tiền 29/11/2026).
  root.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || !/^[0-9-]$/.test(event.key)) return;
    const cell = event.target;
    if (!cell.matches?.('td.fee.own.fee-edit[data-fee-type]') || cell.querySelector('input')) return;
    event.preventDefault();
    cell.click();
    const input = cell.querySelector('input.fee-own-input');
    if (!input) return;
    input.value = event.key;
    input.setSelectionRange(1, 1);
  });

  // ---- Cài đặt loại phụ phí ----
  function usedHere(typeId) {
    const snapshot = ctx.snapshot;
    return [...(snapshot?.trips ?? []), ...(snapshot?.legacy_rows ?? [])]
      .filter(row => (row.fee_lines ?? []).some(line => Number(line.fee_type_id) === Number(typeId))).length;
  }
  // Vẽ lại hộp thay cả HTML (sau mỗi lần lưu và khi sổ tải lại), nên giữ vị trí cuộn, ô đang đứng (theo lớp fee-* + data-id,
  // data-step) và chữ đang gõ ở Thêm loại. Trước đây bấm một ô ở dòng dưới là hộp nhảy về đầu, focus rơi ra ngoài trang và
  // tên vừa gõ mất khi báo trùng (audit hộp Cài đặt loại phụ phí 4/12/2026).
  function keepPlace() {
    const active = settingsEl.contains(document.activeElement) ? document.activeElement : null;
    return {
      top: settingsEl.querySelector('.fee-panel')?.scrollTop ?? 0,
      cls: active ? [...active.classList].find(name => name.startsWith('fee-')) : null,
      id: active?.dataset.id, step: active?.dataset.step,
      draft: settingsEl.querySelector('.fee-new-name')?.value ?? '', draftKind: settingsEl.querySelector('.fee-new-kind')?.value,
    };
  }
  function restorePlace(place) {
    const panel = settingsEl.querySelector('.fee-panel');
    if (panel) panel.scrollTop = place.top;
    const draft = settingsEl.querySelector('.fee-new-name');
    if (draft) draft.value = place.draft;
    if (place.draftKind) settingsEl.querySelector('.fee-new-kind').value = place.draftKind;
    if (!place.cls) return;
    const attr = (name, value) => (value == null ? '' : `[data-${name}="${value}"]`);
    let target = settingsEl.querySelector(`.${place.cls}${attr('id', place.id)}${attr('step', place.step)}`);
    // Nút vừa bấm không còn hoặc bị mờ (đưa cột lên đầu thì ← mờ, lưu tên xong ô sửa tên đóng): đứng vào ô khác cùng dòng.
    if ((!target || target.disabled) && place.id != null) {
      target = [...settingsEl.querySelectorAll(`tr[data-id="${place.id}"] :is(button, input, select)`)].find(el => !el.disabled) ?? null;
    }
    target?.focus({ preventScroll: true });
  }
  function renderSettings() {
    const place = keepPlace();
    const columns = ctx.feeColumnIds;
    const rows = types().map(type => {
      const id = Number(type.id), position = columns.indexOf(id), system = isSystem(type);
      // Tên đổi được là nút (bàn phím Tab tới và Enter được; trước là ô bảng chỉ bấm chuột được, audit giao diện 23/11 F4).
      const name = renaming === id ? `<input class="fee-rename" data-id="${id}" value="${escape(type.name)}" aria-label="Tên mới" maxlength="200">`
        : system ? escape(type.name) : `<button type="button" class="fee-name-btn" data-id="${id}" aria-label="Đổi tên ${escape(type.name)}">${escape(type.name)}</button>`;
      const column = type.system_key === 'other' ? '<span class="fee-muted">luôn là cột Khác</span>'
        : system ? '<span class="fee-muted">hiện ở cột Khác</span>'
        : `<label class="fee-colbox"><input type="checkbox" class="fee-col" data-id="${id}"${position >= 0 ? ' checked' : ''}${position < 0 && !type.active ? ' disabled' : ''} aria-label="Cột riêng ${escape(type.name)}">${position >= 0 ? `<span class="fee-pos">${position + 1}</span>` : ''}</label>`;
      const move = position >= 0 ? `<button type="button" class="fee-move" data-id="${id}" data-step="-1" ${position === 0 ? 'disabled' : ''} aria-label="Đưa ${escape(type.name)} sang trái">←</button> <button type="button" class="fee-move" data-id="${id}" data-step="1" ${position === columns.length - 1 ? 'disabled' : ''} aria-label="Đưa ${escape(type.name)} sang phải">→</button>` : '';
      const kind = type.system_key === 'discount' ? 'số âm' : system ? '–'
        : `<select class="fee-kind" data-id="${id}" aria-label="Tính chất ${escape(type.name)}"><option value="service"${type.kind === 'service' ? ' selected' : ''}>Phí dịch vụ</option><option value="pass_through"${type.kind === 'pass_through' ? ' selected' : ''}>Chi hộ</option></select>`;
      return `<tr class="${type.active ? '' : 'off'}" data-id="${id}"><td class="fee-name"${system ? '' : ` data-id="${id}" title="Bấm để đổi tên"`}>${name}${system ? '<br><span class="fee-muted">loại hệ thống — không đổi tên, không ngừng dùng</span>' : ''}${type.active ? '' : ' <span class="fee-muted">(ngừng dùng)</span>'}</td>
        <td>${kind}</td><td class="num">${usedHere(id)}</td><td>${column}</td><td>${move}</td>
        <td>${system ? '' : `<button type="button" class="fee-active" data-id="${id}" data-active="${type.active ? 'false' : 'true'}">${type.active ? 'Ngừng dùng' : 'Dùng lại'}</button>`}</td></tr>`;
    }).join('');
    settingsEl.innerHTML = `<div class="fee-panel"><header><h2>Cài đặt loại phụ phí</h2><button type="button" class="fee-settings-close">Đóng</button></header><div class="fee-panel-body">
      <p class="fee-muted">Danh mục dùng chung cho mọi sổ. <b>Cột riêng</b> chỉ áp cho sổ đang mở; loại không bật cột riêng hiện ở cột Khác. Bỏ cột riêng không mất số. <b>Chi hộ</b> chỉ là nhãn, vẫn cộng nợ khách.</p>
      <div class="fee-colall" role="group" aria-label="Bật tắt cột riêng của sổ này"><button type="button" class="fee-col-all"${pickable().every(id => columns.includes(id)) ? ' disabled' : ''}>Bật tất cả</button><button type="button" class="fee-col-none"${columns.length ? '' : ' disabled'}>Tắt tất cả</button><button type="button" class="fee-col-default"${sameIds(columns, defaults()) || !defaults().length ? ' disabled' : ''} title="${escape(defaults().map(typeName).join(', '))}">Về mặc định</button></div>
      <p class="fee-error" role="alert">${escape(settingsError || typesError)}</p>
      <table class="fee-types"><thead><tr><th>Loại</th><th>Tính chất</th><th class="num">Chuyến dùng ở sổ này</th><th>Cột riêng trên sổ này (${columns.length})</th><th>Thứ tự</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <form class="fee-newtype"><b>Thêm loại</b><input class="fee-new-name" placeholder="Tên loại, ví dụ Nâng hạ" aria-label="Tên loại mới" maxlength="200"><select class="fee-new-kind" aria-label="Tính chất loại mới"><option value="service">Phí dịch vụ</option><option value="pass_through">Chi hộ</option></select><button type="submit">Thêm loại</button></form>
    </div></div>`;
    restorePlace(place);
  }
  // Đổi danh mục chung (áp cho mọi sổ) thì hỏi lại trước khi lưu, nút mặc định là Thôi; Thôi thì ô về như cũ. Ô chọn Tính
  // chất trên Windows đổi giá trị ngay khi bấm phím mũi tên, trước đây là lưu luôn cho mọi sổ (audit 4/12/2026).
  async function askCatalog(control, body, yes, fields) {
    const back = `.${control.classList[0]}[data-id="${control.dataset.id}"]`;
    if (await ask(body, yes, '.fee-no')) await catalog(fields); else renderSettings();
    settingsEl.querySelector(back)?.focus({ preventScroll: true });
  }
  // COT-PHU-PHI-01: không giới hạn số cột riêng; bật tất cả giữ thứ tự đang có rồi thêm theo danh mục.
  const pickable = () => types().filter(type => type.active && !isSystem(type)).map(type => Number(type.id));
  const defaults = () => types().filter(type => type.active && type.default_position != null)
    .sort((a, b) => a.default_position - b.default_position).map(type => Number(type.id));
  const sameIds = (a, b) => a.length === b.length && a.every((id, index) => id === b[index]);
  const typeName = id => typeOf(id)?.name ?? `Loại #${id}`;
  function openSettings() { settingsError = ''; renaming = null; settingsEl.hidden = false; renderSettings(); settingsEl.querySelector('.fee-settings-close')?.focus(); }
  function closeSettings() { settingsEl.hidden = true; settingsEl.innerHTML = ''; renaming = null; root.querySelector('.fee-settings-open')?.focus(); }
  async function reloadTypes() {
    try { ctx.feeTypes = await api.loadFeeTypes(); typesError = ''; } catch (problem) { settingsError = problem.message; }
    redraw();
  }
  async function catalog(fields) {
    let outcome;
    try { outcome = await api.submitCatalog(fields.command ? 'feeTypeUpdate' : 'feeTypeAdd', fields); }
    catch (problem) { settingsError = problem.message; renderSettings(); return false; }
    settingsError = outcome.status === 'saved' ? '' : outcome.result?.message || 'Chưa lưu được. Thử lại.';
    renaming = null;
    await reloadTypes();
    return outcome.status === 'saved';
  }
  async function setColumns(ids) {
    settingsError = await send('feeColumns', { fee_type_ids: ids });
    if (!settingsEl.hidden) renderSettings();
  }
  settingsEl.addEventListener('click', event => {
    if (event.target.closest('.fee-settings-close') || event.target === settingsEl) { closeSettings(); return; }
    const move = event.target.closest('.fee-move');
    if (move) {
      const ids = [...ctx.feeColumnIds], index = ids.indexOf(Number(move.dataset.id)), next = index + Number(move.dataset.step);
      [ids[index], ids[next]] = [ids[next], ids[index]];
      setColumns(ids); return;
    }
    if (event.target.closest('.fee-col-all')) { setColumns([...ctx.feeColumnIds, ...pickable().filter(id => !ctx.feeColumnIds.includes(id))]); return; }
    if (event.target.closest('.fee-col-none')) { setColumns([]); return; }
    if (event.target.closest('.fee-col-default')) { setColumns(defaults()); return; }
    const active = event.target.closest('.fee-active');
    if (active) {
      const fields = { command: 'set_fee_type_active', fee_type_id: Number(active.dataset.id), active: active.dataset.active === 'true' };
      if (fields.active) { catalog(fields); return; }   // Dùng lại: không mất gì, không hỏi
      const name = escape(typeName(fields.fee_type_id));
      askCatalog(active, `<h2>Ngừng dùng loại ${name}?</h2><p>Áp cho <b>mọi sổ</b>, không riêng sổ này: không chọn được ${name} cho khoản mới.</p>
        <p class="fee-muted">Khoản đã ghi giữ nguyên, tiền không đổi. Bấm Dùng lại để mở lại.</p>`, 'Ngừng dùng ở mọi sổ', fields);
      return;
    }
    const name = event.target.closest('td.fee-name[data-id]');
    if (name && !name.querySelector('input')) { renaming = Number(name.dataset.id); renderSettings(); const input = settingsEl.querySelector('.fee-rename'); input.focus(); input.select(); }
  });
  settingsEl.addEventListener('change', event => {
    if (event.target.matches('.fee-col')) {
      const id = Number(event.target.dataset.id);
      setColumns(event.target.checked ? [...ctx.feeColumnIds, id] : ctx.feeColumnIds.filter(item => item !== id)); return;
    }
    if (event.target.matches('.fee-kind')) {
      const id = Number(event.target.dataset.id), kind = event.target.value;
      const label = kind === 'pass_through' ? 'Chi hộ' : 'Phí dịch vụ', name = escape(typeName(id));
      askCatalog(event.target, `<h2>Đổi ${name} thành ${label}?</h2><p>Áp cho <b>mọi sổ</b>, không riêng sổ này.</p>
        <p class="fee-muted">Chỉ đổi nhãn: tiền, số dư và nợ khách không đổi.</p>`, 'Đổi ở mọi sổ', { command: 'set_fee_type_kind', fee_type_id: id, kind });
    }
  });
  settingsEl.addEventListener('keydown', event => {
    if (event.target.matches('.fee-rename')) {
      if (event.key === 'Escape') { event.preventDefault(); renaming = null; renderSettings(); return; }
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const value = event.target.value.trim(), type = typeOf(event.target.dataset.id);
      if (!value) { settingsError = 'Nhập tên loại'; renderSettings(); return; }
      if (value === type.name) { renaming = null; renderSettings(); return; }
      catalog({ command: 'rename_fee_type', fee_type_id: Number(type.id), name: value });
      return;
    }
    // Hộp hỏi lại đang mở đè lên (ngay trước khi nó nhận focus): Esc không đóng Cài đặt bên dưới.
    if (event.key === 'Escape' && confirmEl.hidden) { event.preventDefault(); closeSettings(); }
  });
  settingsEl.addEventListener('submit', async event => {
    event.preventDefault();
    const name = settingsEl.querySelector('.fee-new-name').value.trim();
    if (!name) { settingsError = 'Nhập tên loại'; renderSettings(); return; }
    if (types().some(type => type.name.toLowerCase() === name.toLowerCase())) { settingsError = `Đã có loại ${name}`; renderSettings(); return; }
    // Vẽ lại hộp giữ chữ đang gõ (restorePlace); thêm được rồi thì xóa ô cho loại kế tiếp.
    if (await catalog({ name, kind: settingsEl.querySelector('.fee-new-kind').value })) {
      settingsEl.querySelector('.fee-new-name').value = '';
      settingsEl.querySelector('.fee-new-kind').value = 'service';
    }
  });

  // ---- Gắn vào vòng vẽ của sổ ----
  ctx.feeAfterRender = () => {
    if (typeof document.createElement !== 'function') return;   // trang thử không có DOM thật
    renderDrawer();
    if (!settingsEl.hidden) renderSettings();
  };
  // Đổi dòng tích: khung thêm một khoản cho nhiều chuyến vẽ lại (bỏ tích hết chuyến thì khung đóng).
  ctx.rowPicksChanged = () => {
    if (!drawer?.batch) return;
    if (selected().length) renderDrawer(); else closeDrawer();
  };
  // Đang mở khung, hộp hỏi lại, cài đặt: tạm dừng tự tải lại sổ (còn dòng tích thì phần việc làm với dòng tự báo).
  ctx.busyChecks.push(() => Boolean(drawer) || !confirmEl.hidden || !settingsEl.hidden || Boolean(root.querySelector?.('.fee-own-input')));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !confirmEl.hidden || drawerEl.contains(event.target) || settingsEl.contains(event.target)) return;
    if (!settingsEl.hidden) closeSettings(); else if (drawer) closeDrawer();
  });
  // Danh mục dùng tên cho cột riêng và ô chọn loại; đọc lỗi thì cột hiện "Loại #id" và khung báo lỗi, sổ vẫn dùng được.
  api.loadFeeTypes().then(list => { ctx.feeTypes = list; typesError = ''; ctx.redrawWhenFree(); })
    .catch(() => { typesError = 'Không đọc được danh mục phụ phí. Tải lại trang.'; });
};
