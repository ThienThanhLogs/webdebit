/* Sổ khách V7 bản live — Phụ phí nhiều loại (PHU-PHI-01, specs/v7-phu-phi-nhieu-loai.md), theo mockup
 * preview/mockups/phu-phi-nhieu-loai đã duyệt 29/10/2026: ô cột riêng gõ số, khung Chi tiết phụ phí, thêm một khoản
 * cho nhiều chuyến. COT-PHU-PHI-02 (4/12/2026) bỏ hộp Cài đặt loại phụ phí: đổi cột ở tiêu đề cột (so-khach-v7-cot-phi-ui.js),
 * danh mục ở Quản trị › Loại phụ phí. Nạp trước so-khach-v7-ui.js, dùng chung phạm vi initLive qua ctx (hợp đồng: so-khach-v7-ctx.js).
 * Mọi số tiền lấy từ server; model chỉ cộng các khoản để hiện và tính trước Thành tiền khi hỏi lại. */
(window.SoKhachV7LiveParts ??= {}).fee = ctx => {
  'use strict';
  const { root, model, api, escape, showNotice, submit } = ctx;
  const vndText = value => value === null || value === undefined ? CongNoFormat.BLANK : model.formatVnd(BigInt(value));
  // Chuyến đang tích để thêm một khoản cho nhiều chuyến: ô tích và thanh việc làm chung của sổ (NUT-XOA-DONG-02,
  // so-khach-v7-row-act-ui.js); ở đây chỉ lấy các chuyến thêm phụ phí được.
  const selected = () => ctx.rowPicks({ fee: true });
  let drawer = null;                   // { target } | { batch: true }
  let drawerError = '';
  let editingLine = null;              // id khoản đang sửa số trong khung

  let typesError = '';
  // Khung và hộp hỏi nằm ngoài #app (sổ vẽ lại #app mỗi lần đọc); trang thử không có DOM thật thì dùng vỏ rỗng.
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
  const box = window.SoKhachV7FeeBox(drawerEl, ctx);   // chữ đang gõ và lệnh đang gửi (so-khach-v7-khung-phi-gui.js)
  const confirmEl = layer('div', 'fee-confirm', [['role', 'dialog'], ['aria-modal', 'true'], ['aria-label', 'Hỏi lại trước khi ghi phụ phí']]);

  const types = () => ctx.feeTypes ?? [];
  const typeOf = id => types().find(type => Number(type.id) === Number(id));
  // Khoản mới chọn được: loại đang dùng, trừ "Phụ phí ban đầu" (chỉ migration tạo) và Cước tàu khi sổ không có cột đó hay khi đổi
  // loại một khoản có sẵn (COT-CUOC-TAU-01). Khoản cũ giữ được loại hiện có.
  const offered = (type, keep) => type.active && type.system_key !== 'initial'
    && (type.system_key !== 'ocean' || keep === undefined && Number(type.id) === ctx.oceanId);
  const usable = keep => types().filter(type => offered(type, keep) || Number(type.id) === Number(keep));
  const options = (selectedId, keep) => usable(keep).map(type =>
    `<option value="${type.id}"${Number(type.id) === Number(selectedId) ? ' selected' : ''}>${escape(type.name)}</option>`).join('');

  // Đích của một lệnh phụ phí: chuyến web hoặc dòng sổ gốc, kèm lý do không sửa được nếu có.
  function findTarget(target) {
    const [kind, idText] = String(target).split(':');
    const id = Number(idText);
    const snapshot = ctx.snapshot;
    if (kind === 'trip') {
      const row = (snapshot?.trips ?? []).find(trip => trip.id === id);
      if (!row) return null;
      const blocked = row.status === 'pending_review' ? 'Chuyến đang CHỜ KIỂM — kết luận chuyến trước rồi mới sửa phụ phí.'
        : row.status !== 'confirmed' ? 'Chuyến đã loại, không sửa phụ phí.' : '';
      return { target, payload: { trip_id: id }, row, lines: row.fee_lines ?? [], what: row.container || 'phí lẻ',
        date: row.event_date, unitPrice: row.unit_price_vnd, amount: row.amount_vnd, blocked, countedDiffers: false };
    }
    const row = (snapshot?.legacy_rows ?? []).find(item => item.id === id && item.kind !== 'receipt');
    if (!row) return null;
    const cur = row.current ?? {};
    const blocked = cur.unit_price_vnd == null ? 'Dòng này chưa có đơn giá — điền đơn giá trước rồi mới sửa phụ phí.' : '';
    return { target, payload: { legacy_row_id: id }, row, lines: row.fee_lines ?? [], what: cur.container || 'phí lẻ',
      date: cur.event_date, unitPrice: cur.unit_price_vnd, counted: cur.counted_vnd, amount: model.legacyShown(cur.counted_vnd, row), blocked,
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
    (${CongNoFormat.money(preview.deltaVnd, { sign: true })})</li>`;
  // Hộp hỏi một câu: trả true khi bấm nút ghi; Thôi, Esc hoặc bấm ra nền là false.
  function ask(body, yes, focus) {
    return new Promise(resolve => {
      confirmEl.innerHTML = `<div class="fee-confirm-box">${body}
        <div class="fee-actions"><button type="button" class="fee-no">Thôi</button><button type="button" class="fee-yes">${yes}</button></div></div>`;
      // cong-no-modal.js coi hộp aria-modal đứng sau cùng trong trang là hộp trên cùng, còn lại thành inert: đưa hộp hỏi xuống
      // cuối <body> trước khi hiện, để hộp mở sau nó (khung khác) không làm nó bị inert.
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
        // Hộp hỏi (CHUAN-GIAO-DIEN-01): bấm ra nền không làm gì.
      };
      // Esc chỉ đóng hộp hỏi: không lan lên document, nơi Esc đóng tiếp khung chi tiết nằm dưới.
      confirmEl.onkeydown = event => { if (event.key === 'Escape') { event.stopPropagation(); close(false, 'Thôi (Esc)'); } };
    });
  }

  // ---- Ô cột riêng: bấm → gõ số → Enter, Tab hay rời ô là lưu (một lệnh "đặt loại = số"), Esc thôi; xóa trắng = bỏ mọi khoản loại đó. ----
  function openOwn(td) {
    const info = findTarget(td.dataset.feeTarget);
    if (!info) return;
    if (info.blocked) { showNotice(info.blocked); return; }
    // COT-CUOC-TAU-01: ô Nội địa gõ như ô cột riêng nhưng là lệnh khác (chuyến web: tripDomestic, dòng sổ gốc: legacyEdit) và không đổi Thành tiền.
    const domestic = td.dataset.feeType === 'domestic', typeId = Number(td.dataset.feeType), spot = ctx.markOf(td);
    const name = domestic ? model.PART_NAMES.domestic : ctx.feeTypeName(typeId), original = ctx.openCell(td);
    td.innerHTML = `<input class="fee-own-input" inputmode="numeric" aria-label="${escape(name)} mới" value="${escape(td.textContent.trim())}"><span class="cell-error" role="status"></span>`;
    const input = td.querySelector('input');
    input.focus(); input.select();
    // SO-GON-04 (L5): Enter lưu rồi tiêu điểm xuống ô cùng cột hàng dưới; Esc/Thôi về lại chính ô này.
    const down = () => ctx.stepRow(ctx.findMark(spot), 1);
    let editing = true;   // false khi đã đóng, đang hỏi hay đã gửi: Enter xong ô mất tiêu điểm thì không gửi lần nữa
    const close = () => { editing = false; td.innerHTML = original; };
    const save = async leaving => {
      if (!editing) return;
      // Rời ô mà chưa gõ gì thì không ghi: ô có thể đang hiện số dự kiến (đối soát phụ phí), chưa phải số của sổ.
      if (leaving && input.value === input.defaultValue) { close(); return; }
      let amount;
      try { amount = model.parseFeeInput(input.value, domestic ? 'domestic' : model.feeSign(typeOf(typeId)), { allowBlank: true }); }
      catch (problem) { td.querySelector('.cell-error').textContent = problem.message; return; }
      const current = domestic ? model.priceParts(info.row).domestic : model.feeCells(info.lines, [typeId]).own[0];
      if (current === amount) { close(); if (!leaving) down(); return; }
      // readOnly: ô đang chờ trả lời hay đã nhận số, lần vẽ lại sau đó không coi là chữ gõ dở (focusMark, so-khach-v7-edit-ui.js).
      editing = false; input.readOnly = true;
      // Xóa trắng rồi rời ô có thể là lỡ tay nên hỏi như phím Delete (người dùng chốt 23/12/2026); Enter ở ô trắng là cố ý, xóa luôn.
      // Không có gì phải hỏi thì không chờ: lệnh vào hàng đợi trước khi cú bấm tới link hay ô khác.
      const cleared = leaving && amount === null;
      const question = domestic ? cleared && ask(`<h2>Xóa số ${escape(name)}?</h2><p><b>${escape(info.what)}</b> đang ghi <b>${model.formatVnd(current)}</b>. Lịch sử vẫn ghi.</p>`, 'Xóa', '.fee-no')
        : cleared ? askVoid(info.lines.filter(line => Number(line.fee_type_id) === typeId).map(line => ({ info, line })))
          : info.countedDiffers && confirmRecount([{ info, change: { set: { typeId, amountVnd: amount } } }]);
      if (question && !await question) { close(); ctx.findMark(spot)?.focus(); return; }
      // NHAP-NHANH-01: ô hiện số ngay, Thành tiền của dòng "…" tới khi máy chủ tính; lệnh "đặt loại = số" ghi nền.
      const sent = amount === null ? null : amount.toString(), old = info.payload.legacy_row_id != null;
      const action = !domestic ? 'feeSet' : old ? 'legacyEdit' : 'tripDomestic';
      const fields = !domestic ? { target: info.payload, fee_type_id: typeId, amount_vnd: sent }
        : { ...info.payload, ...(old ? { field: 'domestic_vnd', value: sent ?? '' } : { domestic_vnd: sent }) };
      try { api.quick(action, fields, { patch: data => model.patchLedger(data, action, fields), label: `${name} của ${info.what}` }); }
      catch (problem) {
        editing = true; input.readOnly = false; showNotice(problem.message);
        if (td.isConnected) td.querySelector('.cell-error').textContent = problem.message;
        return;
      }
      if (!td.isConnected) { ctx.findMark(spot)?.focus(); return; }
      td.textContent = amount === null ? '' : model.formatVnd(amount);
      td.classList.add('is-saving');
      const total = td.closest('tr[data-row]')?.lastElementChild;
      if (total && total !== td && !domestic) { total.textContent = '…'; total.classList.add('is-saving'); }
      if (!leaving) down(); else if (question) td.focus();
    };
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); td.focus(); }
      else if (event.key === 'Enter') { event.preventDefault(); save(false); }
    });
    // Tab hay bấm ra ngoài: lưu như ô đơn giá (SO-GON-08 (4)). Sang cửa sổ khác thì trang mất tiêu điểm chứ người dùng chưa rời ô: số gõ dở ở lại.
    input.addEventListener('blur', () => { if (document.hasFocus()) save(true); });
  }

  // ---- Xóa khoản: mất ngay trên sổ, lệnh đi ở nền như ô cột riêng (NHAP-NHANH-01) ----
  // Mọi khoản của một lần xóa đi chung một lệnh (XOA-PHI-MOT-LENH-01): tất cả mất hoặc không khoản nào mất, sổ vẽ lại một lần.
  // Trả '' khi đã xếp hàng; máy chủ từ chối thì hàng đợi báo và đọc lại sổ.
  const VOID_MAX = 500;   // giới hạn một lệnh của máy chủ (void_trip_fees)
  function queueVoids(items) {
    if (api.sending?.()) return box.waitText;
    try {
      for (let from = 0; from < items.length; from += VOID_MAX) {
        const part = items.slice(from, from + VOID_MAX), [{ info, line }] = part;
        const fields = { fee_line_ids: part.map(item => Number(item.line.id)) };
        const what = part.length > 1 ? `${part.length} khoản phụ phí` : `${ctx.feeTypeName(line.fee_type_id)} của ${info.what}`;
        api.quick('feeVoid', fields, { patch: data => model.patchLedger(data, 'feeVoid', fields), label: `lệnh xóa ${what}` });
      }
    } catch (problem) { return problem.message; }
    return '';
  }
  // Câu hỏi trước khi xóa khoản, chung cho phím Delete và ô bị xóa trắng rồi rời đi: tiêu điểm ở Thôi.
  function askVoid(items, blocked = new Map()) {
    const rows = [...new Map(items.map(item => [item.info.target, item.info])).values()];   // một dòng sổ có thể chọn nhiều ô
    const list = items.map(({ info, line }) => `<li><b>${escape(info.what)}</b> · ${escape(ctx.feeTypeName(line.fee_type_id))} ${vndText(line.amount_vnd)}</li>`).join('');
    const recount = rows.filter(info => info.countedDiffers).map(info => {
      const kept = info.lines.filter(line => !items.some(item => item.line === line));
      return recountItem(info, model.recountPreview(info.counted, info.unitPrice, kept, {}));
    }).join('');
    const total = model.feeCells(items.map(item => item.line), []).totalVnd;
    return ask(`<h2>Xóa ${items.length} khoản phụ phí?</h2>
      <p>${rows.length} dòng, tổng <b>${model.formatVnd(total)}</b>. Lịch sử vẫn ghi.</p><ul class="fee-voidlist">${list}</ul>
      ${recount ? `<p>Thành tiền tính lại = đơn giá + các khoản còn lại:</p><ul>${recount}</ul>` : ''}
      ${blocked.size ? `<p class="fee-info">${blocked.size} dòng không xóa được: ${escape([...new Set(blocked.values())].join(' '))}</p>` : ''}`,
    `Xóa ${items.length} khoản`, '.fee-no');
  }
  // Delete/Backspace như Sheet: vùng ô đã chọn (CHEP-O-01) hoặc ô phụ phí đang đứng. Ô cột riêng gồm các khoản loại đó, ô Khác
  // gồm mọi khoản không có cột riêng đang hiện (như model.feeCells). Xóa tiền nên luôn hỏi một câu.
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
    if (!items.length) {
      if (blocked.size) showNotice([...blocked.values()][0]);
      else if (cells.some(td => td.dataset.feeType === 'domestic' && td.textContent.trim())) showNotice('Ô Nội địa: Enter mở ô, xóa trắng rồi Enter.');
      return;
    }
    const spot = ctx.markOf(cells[0]);
    const yes = await askVoid(items, blocked);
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

  // ---- Khung Chi tiết phụ phí: hộp nhỏ ngay cạnh ô Khác (KHUNG-PHU-PHI-01) ----
  // Khoản đang có và dòng thêm khoản chung một bảng nên mọi số tiền thẳng một mép. Thành tiền không nhắc lại: dòng chuyến ngay cạnh đã có.
  const head = title => `<header><h2>${title}</h2><button type="button" class="fee-close" aria-label="Đóng" title="Đóng">${CongNoMenu.icon('remove')}</button></header>`;
  const linesTable = (rows, foot) => `<table class="fee-lines"><colgroup><col><col><col><col></colgroup>${rows ? `<tbody>${rows}</tbody>` : ''}<tfoot>${foot}</tfoot></table>`;
  function drawerHtml() {
    const error = `<p class="fee-error" role="alert">${box.unsureHtml()}${escape(drawerError)}</p>`;
    if (drawer.batch) {
      const targets = selected().map(findTarget).filter(Boolean);
      return `${head(`Thêm phụ phí cho ${targets.length} chuyến<small>${targets.map(info => escape(info.what)).join(', ')}</small>`)}
        <div class="fee-body">${linesTable('', addRow(`Thêm cho ${targets.length} chuyến`))}${error}</div>`;
    }
    const info = findTarget(drawer.target);
    const frozen = Boolean(info.blocked);
    const rows = box.order(drawer.target, info.lines).map(line => {
      const type = typeOf(line.fee_type_id), name = escape(type?.name ?? ctx.feeTypeName(line.fee_type_id));
      const tag = type?.kind === 'pass_through' ? '<span class="fee-tag cn-tag is-ok">chi hộ</span>' : '';
      if (frozen || line.id == null) return `<tr><td class="fee-text">${name}${tag}</td><td class="num"><b>${vndText(line.amount_vnd)}</b></td><td class="fee-text" colspan="2">${escape(line.note ?? '')}</td></tr>`;
      const amount = editingLine === line.id
        ? `<input class="fee-line-amount" data-line="${line.id}" inputmode="numeric" value="${vndText(line.amount_vnd)}" aria-label="Số tiền mới">`
        : vndText(line.amount_vnd);
      return `<tr><td><select class="fee-line-type" data-line="${line.id}" aria-label="Loại">${options(line.fee_type_id, line.fee_type_id)}</select>${tag}</td>
        <td class="num fee-amt" data-line="${line.id}" tabindex="0" role="button" aria-label="Sửa số tiền ${vndText(line.amount_vnd)}">${amount}</td>
        <td><input class="fee-line-note" data-line="${line.id}" value="${escape(line.note ?? '')}" title="${escape(line.note ?? '')}" placeholder="Ghi chú" aria-label="Ghi chú" maxlength="2000"></td>
        <td><button type="button" class="fee-del" data-line="${line.id}" aria-label="Xóa khoản ${name} ${vndText(line.amount_vnd)}" title="Xóa khoản">${CongNoMenu.icon('trash')}</button></td></tr>`;
    }).join('');
    return `${head(`Phụ phí <span>${escape(info.what)}</span>`)}
      <div class="fee-body">${typesError ? `<p class="fee-error">${escape(typesError)}</p>` : ''}${info.blocked ? `<p class="fee-info">${escape(info.blocked)}</p>` : ''}
        ${linesTable(rows, frozen ? '' : addRow('Thêm'))}${error}</div>`;
  }
  // Tên chưa có trong danh mục thì gõ ngay ở cột Loại (drawer.naming): tên khoản không nằm trong Ghi chú. drawer.typeId: loại đang chọn.
  const NEW_TYPE = 'moi';
  function addRow(label) {
    const chosen = drawer.typeId ?? types().find(type => type.system_key === 'other')?.id;
    const type = drawer.naming
      ? `<span class="fee-naming"><input class="fee-add-name" form="fee-add-form" autocomplete="off" placeholder="Tên loại mới" aria-label="Tên loại mới" maxlength="200"><button type="button" class="fee-add-back" tabindex="-1" aria-label="Chọn loại có sẵn" title="Chọn loại có sẵn (Esc)">${CongNoMenu.icon('down')}</button></span>`
      : `<select class="fee-add-type" form="fee-add-form" aria-label="Loại khoản mới">${options(chosen)}${types().length ? `<option value="${NEW_TYPE}">+ Thêm loại mới…</option>` : ''}</select>`;
    return `<tr class="fee-add"><td>${type}</td>
      <td><input class="fee-add-amount" form="fee-add-form" inputmode="numeric" autocomplete="off" placeholder="Số tiền" aria-label="Số tiền khoản mới"></td>
      <td><input class="fee-add-note" form="fee-add-form" placeholder="Ghi chú" aria-label="Ghi chú khoản mới" maxlength="2000"></td>
      <td><button type="submit" form="fee-add-form"${label === 'Thêm' ? '' : ` aria-label="${label}"`}>Thêm</button></td></tr>`;
  }
  // Số, chữ đã gõ mà chưa gửi. Ghi chú đang có con trỏ không tính: rời ô là nó lưu.
  const fields = () => [...drawerEl.querySelectorAll('.fee-add-name,.fee-add-amount,.fee-add-note,.fee-line-amount')];
  const leftNote = () => [...drawerEl.querySelectorAll('.fee-line-note')].find(node => node !== document.activeElement && box.unsaved(node));
  const unsaved = () => fields().some(box.unsaved) || Boolean(leftNote());
  const anchor = () => root.querySelector(drawer?.batch ? '.fee-batch' : `td.fee-other[data-fee-target="${drawer?.target}"]`);
  // Vẽ lại lúc nào cũng được: chữ người dùng đang gõ và con trỏ ở yên (box.capture/restore), chỉ số của sổ đổi.
  function renderDrawer({ fresh = false } = {}) {
    if (drawer && !drawer.batch && !findTarget(drawer.target)) drawer = null;
    if (drawer?.batch && !selected().length) drawer = null;
    const lost = box.redraw(() => {
      if (drawer?.target) box.order(drawer.target, findTarget(drawer.target).lines);
      if (editingLine !== null) editingLine = box.now(editingLine);   // khoản đang sửa vừa được thay bằng khoản mới
      drawerEl.hidden = !drawer;
      drawerEl.innerHTML = drawer ? `${drawerHtml()}<form id="fee-add-form" hidden></form>` : '';
    }, !fresh && Boolean(drawer));
    if (lost.length) showNotice(`Chưa lưu "${lost.join('", "')}": khoản này vừa đổi.`);
    root.querySelectorAll('.fee-other.open').forEach(cell => cell.classList.remove('open'));
    if (drawer?.target) anchor()?.classList.add('open');
    placeDrawer();
  }
  // Được che thanh bảng chuyến (trần 8px) để luôn có chỗ ở dưới hay trên: hàng đang sửa phải thấy đủ đơn giá, phí, Thành tiền.
  // Ô đang bị ẩn (thu cửa sổ xuống cỡ điện thoại khi khung còn mở) thì khung đứng yên chỗ cũ.
  function placeDrawer() {
    const cell = drawer && anchor();
    if (cell?.getClientRects().length) ctx.placeAtCell(drawerEl, drawerEl.querySelector('.fee-body'), cell, 8);
  }
  document.addEventListener('scroll', placeDrawer, { capture: true, passive: true });
  window.addEventListener?.('resize', placeDrawer);
  // Mở là gõ được số ngay; chuyến không sửa được thì đứng ở nút Đóng.
  const focusDrawer = () => (drawerEl.querySelector('.fee-add-amount') ?? drawerEl.querySelector('.fee-close'))?.focus({ preventScroll: true });
  function openDrawer(next) {
    if (keepTyping()) return;
    drawer = next; drawerError = ''; editingLine = null;
    box.forget();
    renderDrawer({ fresh: true });
    focusDrawer();
  }
  function closeDrawer(back = true) {
    const cell = back && drawer ? anchor() : null;
    drawer = null; renderDrawer();
    cell?.focus();
  }
  // Bấm ra ngoài hay sang chuyến khác khi còn số chưa lưu: khung ở lại và nói rõ, không lặng lẽ bỏ số vừa gõ.
  function keepTyping() {
    if (!drawer || !unsaved()) return false;
    const typed = fields().find(box.unsaved), note = typed ? null : leftNote();
    drawerError = box.unsure() ? '' : `Chưa lưu ${note ? 'ghi chú' : 'số'} vừa gõ. Enter để lưu, Esc để bỏ.`;   // chưa rõ: câu đó đang hiện
    const spot = note ? `.fee-line-note[data-line="${note.dataset.line}"]`
      : typed.matches('.fee-line-amount') ? '.fee-line-amount' : '.fee-add-amount';
    renderDrawer();
    drawerEl.querySelector(spot)?.focus({ preventScroll: true });
    return true;
  }
  // Bấm ra ngoài là đóng. Nghe lúc nhấn xuống, không nghe click: chính cú click mở khung (ô Khác, ⋯, "Nhập giá…") không đóng nó lại.
  // Thêm cho nhiều chuyến thì khung ở lại để tích thêm chuyến. blur() cho ghi chú đang gõ kịp lưu trước khi khung mất.
  // Còn số chưa lưu thì cả cú bấm (nhấn, thả, click) không tới trang: menu Thêm cột phí, menu ghi chú (chuột phải) hay nút khác mà mở ra và giữ bàn phím thì Enter
  // chạy việc của nó, không lưu số vừa gõ như câu nhắc nói.
  let held = false;
  for (const type of ['pointerdown', 'mousedown', 'click', 'contextmenu']) document.addEventListener(type, event => {
    const press = type === 'pointerdown', blocked = held;
    if (type !== 'mousedown') held = false;
    if (!drawer || drawer.batch || !confirmEl.hidden || drawerEl.contains(event.target)) return;
    if (event.target.closest?.('.retry-command')) return;   // Thử lại ở đầu sổ: khung ở lại, theo kết quả
    if (press ? unsaved() : blocked) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (press) { held = true; keepTyping(); }
    } else if (press) {
      if (drawerEl.contains(document.activeElement)) document.activeElement.blur();
      closeDrawer(false);
    }
  }, true);
  // Một lệnh của khung, đi lần lượt. `build` đọc sổ lúc gửi: { action, fields, items }, null là không còn gì để ghi, { error } là
  // không gửi được. `carry`: các ô có chữ đi theo lệnh. `what`: phần chưa lưu, nêu trong câu báo khi không lưu được.
  function drawerCommand(build, { carry = [], what, done = () => {}, home = false }) {
    if (box.unsure()) return;   // lệnh trước chưa rõ: không gửi lệnh thứ hai; câu báo và nút Thử lại đang hiện
    const at = drawer, ticket = box.ticket();
    carry.forEach(node => box.carry(node, ticket));
    drawerError = '';
    const where = at.target ? ` của ${findTarget(at.target)?.what}` : '';
    const settle = error => {
      box.finish(ticket, !error);
      if (error) {
        if (drawer === at) drawerError = `Chưa lưu ${what}: ${error}`; else showNotice(`Chưa lưu ${what}${where}: ${error}`);
      } else done(at);
      renderDrawer();
      // Thêm xong mà con trỏ không còn ở đâu (nút đã bấm bị vẽ lại) thì về ô Số tiền; người dùng đã đi chỗ khác thì thôi.
      if (home && !error && drawer === at && document.activeElement === document.body) focusDrawer();
      return !error;
    };
    const run = box.queue(async () => {
      const job = build();
      if (!job) return settle('');
      if (job.error) return settle(job.error);
      if (!await confirmRecount(job.items)) { box.finish(ticket, false); renderDrawer(); return false; }
      if (job.action === 'feeReplace') box.expect(job.fields.fee_line_id, job.fields);
      const reply = await box.send(submit, job.action, job.fields);
      if (!reply.key) return settle(reply.error);
      drawerError = '';
      box.hold(reply.key, `${what}${where}`, settle);   // chữ đã gửi ở lại trong ô tới khi Thử lại cho biết
      if (drawer === at) renderDrawer(); else showNotice(`Chưa rõ ${what}${where} đã lưu chưa. Bấm Thử lại thao tác vừa gửi ở đầu sổ.`);
      return false;
    }, () => {   // lệnh trước không lưu được: chữ của lệnh này ở lại, chờ người dùng Enter lại
      box.finish(ticket, false);
      if (drawer !== at) { showNotice(`Chưa lưu ${what}${where}.`); return; }
      drawerError += ` Chưa gửi ${what}${box.unsure() ? '.' : ': Enter để lưu.'}`;
      renderDrawer();
    });
    ctx.live.track?.(run);
  }
  function saveNote(input) {
    if (!drawer || drawer.batch || !box.unsaved(input)) return;
    const target = drawer.target, id = Number(input.dataset.line), note = input.value.trim();
    drawerCommand(() => box.replaceLine(findTarget(target), id, { note }), { carry: [input], what: `ghi chú "${note}"` });
  }
  const lineOf = id => findTarget(drawer.target)?.lines.find(line => line.id === Number(id));

  drawerEl.addEventListener('click', async event => {
    if (event.target.matches(box.TYPING) && box.carried(event.target)) event.target.select();
    if (event.target.closest('.fee-close')) { closeDrawer(); return; }
    // Mũi tên ở ô tên mới nằm đúng chỗ mũi tên của danh sách: bấm là về danh sách và mở luôn.
    if (event.target.closest('.fee-add-back')) {
      nameNew(false);
      try { drawerEl.querySelector('.fee-add-type').showPicker(); } catch { /* trình duyệt không cho mở sẵn: danh sách vẫn ở đó */ }
      return;
    }
    const amount = event.target.closest('.fee-amt');
    if (amount && !amount.querySelector('input')) {
      editingLine = Number(amount.dataset.line); renderDrawer();
      const input = drawerEl.querySelector('.fee-line-amount'); input.focus(); input.select(); return;
    }
    const remove = event.target.closest('.fee-del');
    if (remove) {
      const info = findTarget(drawer.target), line = lineOf(remove.dataset.line);
      if (!line || !await confirmRecount([{ info, change: { void: { lineId: line.id } } }])) return;
      // Xóa khoản đang gõ dở là cố ý: không báo "chưa lưu" cho chữ của khoản đó. Đang có lệnh khác thì khoản chưa xóa, giữ chữ.
      if (!api.sending?.() && !box.unsure()) drawerEl.querySelectorAll(`input[data-line="${line.id}"]`).forEach(input => { input.value = input.defaultValue; });
      drawerError = queueVoids([{ info, line }]);
      editingLine = null;
      renderDrawer();
      focusDrawer();
    }
  });
  box.onLeaveNote(saveNote);
  drawerEl.addEventListener('change', event => {
    if (box.drawing()) return;
    if (event.target.matches('.fee-add-type')) {
      if (event.target.value === NEW_TYPE) nameNew(true); else drawer.typeId = Number(event.target.value);
      return;
    }
    if (!event.target.matches('.fee-line-type')) return;
    if (box.unsure()) { renderDrawer(); return; }   // danh sách loại về lại loại của sổ
    const line = lineOf(event.target.dataset.line), typeId = Number(event.target.value);
    if (!line) return;
    try { model.parseFeeInput(String(line.amount_vnd), typeOf(typeId)?.sign); }
    catch (problem) { drawerError = problem.message; renderDrawer(); return; }
    // Đổi loại không đổi số tiền: Thành tiền giữ nguyên, không cần hỏi lại.
    const target = drawer.target;
    drawerCommand(() => box.replaceLine(findTarget(target), line.id, { fee_type_id: typeId }), { what: `loại ${ctx.feeTypeName(typeId)}` });
  });
  drawerEl.addEventListener('keydown', event => {
    if (event.key === 'Escape' && event.target.matches('.fee-add-name')) { event.preventDefault(); nameNew(false); return; }
    if (event.key === 'Escape' && !event.target.matches('.fee-line-amount')) { event.preventDefault(); closeDrawer(); return; }
    if (event.target.matches('.fee-amt') && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); event.target.click(); return; }
    if (event.target.matches('.fee-line-note') && event.key === 'Enter' && !event.isComposing) { event.preventDefault(); saveNote(event.target); return; }
    if (!event.target.matches('.fee-line-amount')) return;
    if (event.key === 'Escape') { event.preventDefault(); editingLine = null; renderDrawer(); return; }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const input = event.target, line = lineOf(input.dataset.line);
    if (!line || box.carried(input) || box.unsure()) return;   // số này đã gửi: Enter lặp không gửi lại
    let amount;
    try { amount = model.parseFeeInput(input.value, model.feeSign(typeOf(line.fee_type_id))); }
    catch (problem) { drawerError = `${problem.message}${problem.message.startsWith('Nhập số') ? ' — muốn bỏ khoản thì bấm thùng rác' : ''}`; renderDrawer(); return; }
    if (amount === BigInt(line.amount_vnd) && !box.busy()) { editingLine = null; renderDrawer(); return; }
    const target = drawer.target, id = line.id;
    drawerCommand(() => box.replaceLine(findTarget(target), id, { amount_vnd: amount.toString() }, true), { carry: [input],
      what: `${ctx.feeTypeName(line.fee_type_id)} ${model.formatVnd(amount)}`,
      // Đóng ô đã lưu; đang gõ số khác hay đã sang khoản khác thì để yên.
      done: at => {
        const open = drawer === at && drawerEl.querySelector(`.fee-line-amount[data-line="${box.now(id)}"]`);
        if (open && !box.unsaved(open)) editingLine = null;
      } });
    input.select();
  });
  function nameNew(on) {
    drawer.naming = on; drawerError = '';
    renderDrawer();
    drawerEl.querySelector(on ? '.fee-add-name' : '.fee-add-type').focus({ preventScroll: true });
  }
  // Loại mang tên này: chưa có thì thêm vào danh mục dùng chung mọi sổ (made), tên chỉ khác dấu, chữ hoa hay khoảng trắng với loại đã có thì
  // là loại đó, không đẻ thêm loại trùng. Không được thì ném câu lỗi. Dấu + cạnh cột Khác cũng dùng (so-khach-v7-cot-phi-ui.js).
  const plain = text => String(text).normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
  const named = name => types().find(type => plain(type.name) === plain(name));
  async function typeNamed(text) {
    const name = text.replace(/\s+/g, ' ').trim();
    if (!name) throw Error('Nhập tên loại mới.');
    const twin = named(name);
    if (twin) return { type: twin, made: false };
    const reply = await api.submitCatalog('feeTypeAdd', { name, kind: 'service' });
    // Người khác vừa thêm đúng tên này thì dùng luôn loại đó.
    if (reply.status !== 'saved' && reply.result?.error !== 'FEE_TYPE_DUPLICATE') throw Error(reply.result?.message || 'Chưa thêm được loại này. Thử lại.');
    ctx.feeTypes = await api.loadFeeTypes();
    const type = named(name);
    if (!type) throw Error(`Không chọn được loại ${name}. Tải lại trang rồi thử lại.`);
    return { type, made: true };
  }
  ctx.feeTypeNamed = typeNamed;
  // Chọn loại vừa gõ tên cho khoản đang gõ; trả mã loại, 0 là chưa ghi khoản được. Loại đã có thì chọn nó và chờ Enter lần nữa.
  async function addType(text) {
    const at = drawer;
    const stop = (message, spot) => {
      if (drawer !== at) { showNotice(message); return 0; }
      drawerError = message; renderDrawer(); drawerEl.querySelector(spot)?.focus({ preventScroll: true });
      return 0;
    };
    const pick = type => { at.naming = false; at.typeId = Number(type.id); };
    let type, made;
    try { ({ type, made } = await typeNamed(text)); } catch (problem) { return stop(problem.message, '.fee-add-name'); }
    if (!offered(type)) return stop(`Loại ${type.name} đã có nhưng không chọn được ở đây.`, '.fee-add-name');
    if (!made) { if (drawer === at) pick(type); return stop(`Đã có loại ${type.name} nên chọn loại đó. Enter để lưu.`, '.fee-add-amount'); }
    if (drawer !== at) return stop(`Đã thêm loại ${type.name}, chưa ghi khoản nào.`);
    pick(type); renderDrawer();
    return Number(type.id);
  }
  let adding = false;   // đang thêm loại mới: Enter lặp không gửi hai lệnh
  drawerEl.addEventListener('submit', async event => {
    event.preventDefault();
    if (adding || box.unsure()) return;
    const field = name => drawerEl.querySelector(`.fee-add-${name}`);
    if (box.carried(field('amount'))) return;   // số đang ở ô đã gửi: Enter lặp, bấm Thêm hai lần không thành hai khoản
    const note = field('note').value.trim();
    let typeId = Number(field('type')?.value), amount;
    try { amount = model.parseFeeInput(field('amount').value, drawer.naming ? 'positive' : model.feeSign(typeOf(typeId))); }
    catch (problem) { drawerError = problem.message; renderDrawer(); field('amount').focus(); return; }
    if (drawer.naming) {
      adding = true;
      try { typeId = await addType(field('name').value); } finally { adding = false; }
      if (!typeId) return;
    }
    const batch = drawer.batch, targets = batch ? selected() : [drawer.target];
    const carry = [field('amount'), ...(note ? [field('note')] : [])];
    drawerCommand(() => {
      const infos = targets.map(findTarget).filter(Boolean);
      if (infos.length !== targets.length) return { error: 'Có chuyến không còn trong sổ. Chọn lại rồi làm lại.' };
      return { action: 'feeAdd', fields: { targets: infos.map(info => info.payload), fee_type_id: typeId, amount_vnd: amount.toString(), ...(note ? { note } : {}) },
        items: infos.map(info => ({ info, change: { add: { typeId, amountVnd: amount } } })) };
    }, { carry, what: `${ctx.feeTypeName(typeId)} ${model.formatVnd(amount)}`, home: true,
      done: at => {
        if (!batch) { if (drawer === at && drawer.typeId === typeId) drawer.typeId = undefined; return; }   // dòng kế tiếp về lại Khác
        showNotice(`Đã thêm ${ctx.feeTypeName(typeId)} ${model.formatVnd(amount)} cho ${targets.length} chuyến.`);
        // Đang gõ khoản kế tiếp cho cùng các chuyến thì khung và các dòng tích ở lại.
        if (drawer === at) { if (unsaved()) return; drawer = null; }
        else if (String(selected()) !== String(targets)) return;   // khung đã đóng, người dùng đã tích chuyến khác: để yên
        ctx.rowPicksClear();
      } });
    // Số đã gửi ở lại cho thấy đang lưu, được chọn cả: gõ khoản kế tiếp là thay.
    if (box.carried(document.activeElement)) document.activeElement.select();
    field('amount').closest('tr').querySelector('[type="submit"]').disabled = true;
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
    if (event.target.closest('.fee-batch')) openDrawer({ batch: true });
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

  // ---- Gắn vào vòng vẽ của sổ ----
  ctx.feeTarget = findTarget;
  ctx.feeAfterRender = () => {
    if (typeof document.createElement !== 'function') return;   // trang thử không có DOM thật
    renderDrawer();
  };
  // Đổi dòng tích: khung thêm một khoản cho nhiều chuyến vẽ lại (bỏ tích hết chuyến thì khung đóng).
  ctx.rowPicksChanged = () => {
    if (!drawer?.batch) return;
    if (selected().length) renderDrawer(); else closeDrawer();
  };
  // Đang mở khung, hộp hỏi lại: tạm dừng tự tải lại sổ (còn dòng tích thì phần việc làm với dòng tự báo).
  ctx.busyChecks.push(() => Boolean(drawer) || !confirmEl.hidden || Boolean(root.querySelector?.('.fee-own-input')));
  document.addEventListener('keydown', event => {
    // defaultPrevented: Esc trong khung vừa vẽ lại khung, ô bấm phím không còn trong khung nữa nhưng Esc đó đã xử lý xong.
    if (event.key !== 'Escape' || event.defaultPrevented || !confirmEl.hidden || drawerEl.contains(event.target)) return;
    if (drawer) closeDrawer();
  });
  // Danh mục dùng tên cho cột riêng và ô chọn loại; đọc lỗi thì cột hiện "Loại #id" và khung báo lỗi, sổ vẫn dùng được.
  api.loadFeeTypes().then(list => { ctx.feeTypes = list; typesError = ''; ctx.redrawWhenFree(); })
    .catch(() => { typesError = 'Không đọc được danh mục phụ phí. Tải lại trang.'; });
};
