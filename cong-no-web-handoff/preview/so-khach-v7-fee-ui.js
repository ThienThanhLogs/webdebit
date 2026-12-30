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
  let drawer = null;                   // { target } | { batch: true, done: khoản đã lưu trong lần mở này }
  let drawerError = '';                // câu báo về chữ đang gõ; việc đã gửi có câu báo riêng (box.messages)
  let editing = null;                  // khoản đang sửa số trong khung: { id, blank: mở lúc số trước còn đang lưu nên ô trống }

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
  const box = window.SoKhachV7FeeBox(drawerEl, ctx, { attempt, settled, unsure, back: focusTyped, isOpen: job => isOpen(job) });   // lệnh đang gửi, chữ đang gõ (so-khach-v7-khung-phi-gui.js)
  const confirmEl = layer('div', 'fee-confirm', [['role', 'dialog'], ['aria-modal', 'true'], ['aria-label', 'Hỏi lại trước khi ghi phụ phí']]);
  const ask = window.SoKhachV7FeeAsk(confirmEl);   // hộp hỏi một câu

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

  // Dòng sổ gốc có Thành tiền khác đơn giá + phụ phí: lần sửa phí đầu tiên tính lại Thành tiền — hỏi trước khi ghi, tính cả việc đang đợi trước nó.
  function confirmRecount(items, what) {
    const changing = items.filter(item => item.info.countedDiffers);
    if (!changing.length) return Promise.resolve(true);
    const rows = changing.map(({ info, change }) => recountItem(info, model.recountPreview(info.counted, info.unitPrice, box.linesAfter(info), change))).join('');
    return askTotal(changing, what, `<h2>Thành tiền sẽ đổi</h2>
      <p>${changing.length > 1 ? `${changing.length} dòng có` : 'Dòng này có'} Thành tiền khác đơn giá + phụ phí. Sau lệnh này Thành tiền tính lại = đơn giá + các khoản phụ phí:</p>
      <ul>${rows}</ul><p class="fee-muted">Số dư đầu không đổi; phần chênh ghi ở Lịch sử.</p>`, 'Ghi', '.fee-yes');
  }
  // Bấm nút ghi thì so lại với sổ: dòng nào giờ ra Thành tiền khác số trong câu hỏi thì không ghi và nói rõ. `what`: tên việc.
  async function askTotal(items, what, ...question) {
    const changed = box.sameTotals(items, findTarget), yes = await ask(...question), off = yes && changed();
    if (off) showNotice(`Chưa lưu ${what}: ${shiftedText(off)}`);
    return yes && !off;
  }
  const shiftedText = info => `Thành tiền của ${info.what} đã khác lúc nhập. Làm lại để xem số mới.`;
  const recountItem = (info, preview) => `<li><b>${escape(info.what)}</b>: Thành tiền đang là <b>${model.formatVnd(preview.beforeVnd)}</b> → <b>${model.formatVnd(preview.afterVnd)}</b>
    (${CongNoFormat.money(preview.deltaVnd, { sign: true })})</li>`;

  // ---- Ô cột riêng: bấm → gõ số → Enter, Tab hay rời ô là lưu (một lệnh "đặt loại = số"), Esc thôi; xóa trắng = bỏ mọi khoản loại đó. ----
  // Số ở một ô cột riêng đang gộp những khoản nào, câu hỏi trước khi xóa và lệnh xóa; null khi ô trống hay dòng không nhận phụ phí. type "domestic": Nội địa.
  function feeClear(target, type) {
    const info = findTarget(target);
    if (!info || info.blocked) return null;
    const domestic = type === 'domestic', typeId = Number(type), name = ownName(type), money = value => CongNoFormat.money(value, { unit: true });
    const part = domestic ? model.priceParts(info.row).domestic : null;
    const amounts = domestic ? [part].filter(value => value !== null) : info.lines.filter(line => Number(line.fee_type_id) === typeId).map(line => BigInt(line.amount_vnd));
    if (!amounts.length) return null;
    const several = amounts.length > 1, total = money(amounts.reduce((sum, value) => sum + value, 0n));
    const recount = !domestic && info.countedDiffers ? model.recountPreview(info.counted, info.unitPrice, box.linesAfter(info), { set: { typeId, amountVnd: null } }) : null;
    return { count: amounts.length, seen: amounts.join('|'), what: `${name} của ${info.what}`,
      text: several ? `Xóa ${amounts.length} khoản ${name}, tổng ${total}?` : `Xóa ${name} ${total}?`,
      more: [several ? amounts.map(value => model.formatVnd(value)).join(' và ') : '',
        recount ? `Thành tiền ${model.formatVnd(recount.beforeVnd)} → ${model.formatVnd(recount.afterVnd)}` : ''].filter(Boolean).join(' · '),
      send: () => queueOwn(info, type, null) };
  }
  const ownName = type => (type === 'domestic' ? model.PART_NAMES.domestic : ctx.feeTypeName(Number(type)));
  // NHAP-NHANH-01: lệnh "đặt loại = số" ghi nền; ném lỗi khi trang chưa nhận.
  function queueOwn(info, type, amount) {
    const sent = amount === null ? null : amount.toString(), old = info.payload.legacy_row_id != null, domestic = type === 'domestic';
    const action = !domestic ? 'feeSet' : old ? 'legacyEdit' : 'tripDomestic';
    const fields = !domestic ? { target: info.payload, fee_type_id: Number(type), amount_vnd: sent }
      : { ...info.payload, ...(old ? { field: 'domestic_vnd', value: sent ?? '' } : { domestic_vnd: sent }) };
    api.quick(action, fields, { patch: data => model.patchLedger(data, action, fields), label: `${ownName(type)} của ${info.what}` });
  }
  // Ô hiện số ngay, Thành tiền của dòng "…" tới khi máy chủ tính.
  function showQueued(td, amount) {
    td.textContent = amount === null ? '' : model.formatVnd(amount); ctx.numberPlaced(td, amount);
    td.classList.add('is-saving');
    const total = td.closest('tr[data-row]')?.lastElementChild;
    if (total && total !== td && td.dataset.feeType !== 'domestic') { total.textContent = '…'; total.classList.add('is-saving'); }
  }
  function openOwn(td) {
    const info = findTarget(td.dataset.feeTarget);
    if (!info) return;
    if (info.blocked) { showNotice(info.blocked); return; }
    // COT-CUOC-TAU-01: ô Nội địa gõ như ô cột riêng nhưng là lệnh khác (chuyến web: tripDomestic, dòng sổ gốc: legacyEdit) và không đổi Thành tiền.
    const domestic = td.dataset.feeType === 'domestic', typeId = Number(td.dataset.feeType), spot = ctx.markOf(td);
    const name = ownName(td.dataset.feeType), had = feeClear(info.target, td.dataset.feeType), original = ctx.openCell(td);
    td.innerHTML = `<input class="fee-own-input" inputmode="numeric" aria-label="${escape(name)} mới" value="${escape(td.textContent.trim())}"><span class="cell-error" role="status"></span>`;
    const input = td.querySelector('input');
    input.focus(); input.select();
    // SO-GON-04 (L5): Enter lưu rồi tiêu điểm xuống ô cùng cột hàng dưới; Esc/Thôi về lại chính ô này.
    const down = () => ctx.enterFrom(ctx.findMark(spot));
    let editing = true;   // false khi đã đóng, đang hỏi hay đã gửi: Enter xong ô mất tiêu điểm thì không gửi lần nữa
    const close = () => { editing = false; td.innerHTML = original; };
    const save = async leaving => {
      if (!editing) return;
      // Rời ô mà chưa gõ gì thì không ghi: ô có thể đang hiện số dự kiến (đối soát phụ phí), chưa phải số của sổ.
      if (leaving && input.value === input.defaultValue) { close(); return; }
      let amount;
      try { amount = model.parseFeeInput(input.value, domestic ? 'domestic' : model.feeSign(typeOf(typeId)), { allowBlank: true }); }
      catch (problem) { td.querySelector('.cell-error').textContent = problem.message; return; }
      const valueOf = at => (domestic ? model.priceParts(at.row).domestic : model.feeCells(at.lines, [typeId]).own[0]);
      const current = valueOf(info), latest = valueOf(findTarget(info.target) ?? info);
      if (current === amount) {
        // Gõ lại đúng số cũ mà sổ vừa có số khác, màn chưa kịp vẽ: người gõ tưởng ô đang là số mình gõ.
        if (latest !== amount) showNotice(`Chưa lưu ${name} ${vndText(amount)} của ${info.what}: ô này vừa đổi thành ${vndText(latest)}. Xem lại rồi gõ lại.`);
        close(); ctx.feeUnhold(td); if (!leaving) down(); return;   // ô đang chờ xóa mà gõ lại đúng số cũ là giữ lại
      }
      // Xóa trắng rồi rời ô có thể là lỡ tay nên hỏi, ngay tại ô: con trỏ đã sang chỗ khác, hộp giữa màn mở lúc này là số gõ tiếp rơi vào hộp hay vào ô
      // phí này (NHAP-LIEU-01 chặng 1). Enter ở ô trắng là cố ý, xóa luôn.
      if (leaving && amount === null) { close(); ctx.feeHold(td, had); return; }
      // readOnly: ô đang chờ trả lời hay đã nhận số, lần vẽ lại sau đó không coi là chữ gõ dở (focusMark, so-khach-v7-edit-ui.js).
      editing = false; input.readOnly = true;
      // Không có gì phải hỏi thì không chờ: lệnh vào hàng đợi trước khi cú bấm tới link hay ô khác.
      const question = !domestic && info.countedDiffers && confirmRecount([{ info, change: { set: { typeId, amountVnd: amount } } }], `${name} ${vndText(amount)}`);
      if (question && !await question) { close(); ctx.findMark(spot)?.focus(); return; }
      try { queueOwn(info, td.dataset.feeType, amount); }
      catch (problem) {
        editing = true; input.readOnly = false; showNotice(problem.message);
        if (td.isConnected) td.querySelector('.cell-error').textContent = problem.message;
        return;
      }
      ctx.feeUnhold(td);
      if (!td.isConnected) { ctx.findMark(spot)?.focus(); return; }
      showQueued(td, amount);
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
  // Câu hỏi trước khi xóa khoản bằng phím Delete: tiêu điểm ở Thôi. Ô bị xóa trắng rồi rời đi thì hỏi ngay tại ô (so-khach-v7-phi-cho-ui.js).
  function askVoid(items, blocked = new Map()) {
    const rows = [...new Map(items.map(item => [item.info.target, item.info])).values()];   // một dòng sổ có thể chọn nhiều ô
    const list = items.map(({ info, line }) => `<li><b>${escape(info.what)}</b> · ${escape(ctx.feeTypeName(line.fee_type_id))} ${vndText(line.amount_vnd)}</li>`).join('');
    const differing = rows.filter(info => info.countedDiffers).map(info => ({ info, change: { void: { lineIds: items.map(item => item.line.id) } } }));
    const recount = differing.map(({ info, change }) => recountItem(info, model.recountPreview(info.counted, info.unitPrice, box.linesAfter(info), change))).join('');
    const total = model.feeCells(items.map(item => item.line), []).totalVnd;
    return askTotal(differing, `lệnh xóa ${items.length} khoản`, `<h2>Xóa ${items.length} khoản phụ phí?</h2>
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
  const where = () => (drawer.batch ? 'batch' : drawer.target);
  function drawerHtml() {
    const error = `${box.messages(where())}<p class="fee-error" role="alert">${escape(drawerError)}</p>`;
    const sent = box.adding(where()).map(job => box.sentRow(job)).join('');
    if (drawer.batch) {
      const targets = selected().map(findTarget).filter(Boolean);
      return `${head(`Thêm phụ phí cho ${targets.length} chuyến<small>${targets.map(info => escape(info.what)).join(', ')}</small>`)}
        <div class="fee-body">${linesTable(drawer.done.map(job => box.sentRow(job, true)).join('') + sent, addRow(`Thêm cho ${targets.length} chuyến`))}${error}</div>`;
    }
    const info = findTarget(drawer.target);
    const frozen = Boolean(info.blocked);
    const rows = box.order(drawer.target, info.lines).map(shownLine).map(line => {
      const type = typeOf(line.fee_type_id), name = escape(type?.name ?? ctx.feeTypeName(line.fee_type_id)), [job] = box.onLine(line.id);
      const tag = type?.kind === 'pass_through' ? '<span class="fee-tag cn-tag is-ok">chi hộ</span>' : '';
      if (frozen || line.id == null) return `<tr><td class="fee-text">${name}${tag}</td><td class="num"><b>${vndText(line.amount_vnd)}</b></td><td class="fee-text" colspan="2">${escape(line.note ?? '')}</td></tr>`;
      const amount = editing?.id === line.id
        ? `<input class="fee-line-amount" data-line="${line.id}" inputmode="numeric" ${editing.blank ? 'placeholder' : 'value'}="${vndText(line.amount_vnd)}" aria-label="Số tiền mới">`
        : vndText(line.amount_vnd);
      return `<tr data-khoan="${line.id}"><td><select class="fee-line-type" data-line="${line.id}" aria-label="Loại">${options(line.fee_type_id, line.fee_type_id)}</select>${tag}</td>
        <td class="num fee-amt" data-line="${line.id}" tabindex="0" role="button" aria-label="Sửa số tiền ${vndText(line.amount_vnd)}">${amount}</td>
        <td><input class="fee-line-note" data-line="${line.id}" value="${escape(line.note ?? '')}" title="${escape(line.note ?? '')}" placeholder="Ghi chú" aria-label="Ghi chú" maxlength="2000">${box.unsureTag(job)}</td>
        <td>${job ? box.mark(job) : `<button type="button" class="fee-del" data-line="${line.id}" aria-label="Xóa khoản ${name} ${vndText(line.amount_vnd)}" title="Xóa khoản">${CongNoMenu.icon('trash')}</button>`}</td></tr>`;
    }).join('') + sent;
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
  // Khoản có sẵn như khung đang hiện: phần người dùng vừa đổi hiện ngay, máy chủ từ chối thì về số của sổ.
  const shownLine = line => Object.assign({}, line, ...box.onLine(line.id).map(job => job.change));
  const lineOf = id => { const line = findTarget(drawer.target)?.lines.find(item => item.id === box.now(id)); return line && shownLine(line); };
  // Số, chữ đã gõ mà chưa gửi. Ghi chú đang có con trỏ không tính: rời ô là nó lưu.
  const fields = () => [...drawerEl.querySelectorAll('.fee-add-name,.fee-add-amount,.fee-add-note,.fee-line-amount')];
  const leftNote = () => [...drawerEl.querySelectorAll('.fee-line-note')].find(node => node !== document.activeElement && box.unsaved(node));
  const unsaved = () => fields().some(box.unsaved) || Boolean(leftNote());
  const adder = name => drawerEl.querySelector(`.fee-add-${name}`);
  // Dòng thêm khoản còn nguyên như lúc mới mở.
  const untouched = () => Boolean(adder('amount')) && !drawer.naming && drawer.typeId === undefined && !adder('amount').value.trim() && !adder('note').value.trim();
  const anchor = () => root.querySelector(drawer?.batch ? '.fee-batch' : `td.fee-other[data-fee-target="${drawer?.target}"]`);
  // Vẽ lại lúc nào cũng được: chữ người dùng đang gõ và con trỏ ở yên (box.redraw), chỉ số của sổ đổi.
  function renderDrawer({ fresh = false } = {}) {
    if (drawer && !drawer.batch && !findTarget(drawer.target)) drawer = null;
    if (drawer?.batch && !selected().length) drawer = null;
    if (drawer?.target) box.order(drawer.target, findTarget(drawer.target).lines);
    if (editing) editing.id = box.now(editing.id);   // khoản đang sửa vừa được thay bằng khoản mới
    drawerEl.hidden = !drawer;
    const lost = box.redraw(drawer ? `${drawerHtml()}<form id="fee-add-form" hidden></form>` : '', !fresh && Boolean(drawer));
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
  // Về ô còn chữ chưa gửi, không có thì ô Số tiền. Chỉ gọi khi người dùng vừa bấm, không gọi lúc máy chủ trả lời.
  function focusTyped() {
    const field = drawer && fields().find(box.unsaved);
    if (field) field.focus({ preventScroll: true }); else focusDrawer();
  }
  function openDrawer(next) {
    if (keepTyping()) return;
    drawer = next; drawerError = ''; editing = null;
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
    drawerError = box.unsure() ? unsureText : `Chưa lưu ${note ? 'ghi chú' : 'số'} vừa gõ. Enter để lưu, Esc để bỏ.`;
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
    if (!drawer || !confirmEl.hidden || drawerEl.contains(event.target)) return;
    const retry = event.target.closest?.('.retry-command');   // Thử lại ở đầu sổ: khung ở lại, theo kết quả
    if (retry || drawer.batch) { if (retry && type === 'click') focusTyped(); return; }
    if (press ? unsaved() : blocked) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (press) { held = true; keepTyping(); }
    } else if (press) {
      if (drawerEl.contains(document.activeElement)) document.activeElement.blur();
      closeDrawer(false);
    }
  }, true);
  // Hỏi lại Thành tiền ngay lúc Enter, trước khi nhận việc. Trả false khi không có gì phải hỏi, còn lại là lời hứa của câu trả lời.
  function askFirst(job, change) {
    const news = box.agree(job, job.targets.map(findTarget).filter(Boolean), change);
    return news.length > 0 && confirmRecount(news.map(info => ({ info, change })), job.what);
  }
  // Gửi một việc khi tới lượt (box.add): không hỏi, không đụng con trỏ. Sổ đọc lúc gửi: việc trước có thể vừa đổi khoản này.
  async function attempt(job) {
    const before = api.refusals();
    if (job.name) {
      const { type, made } = await typeNamed(job.name);
      Object.assign(job, { name: '', typeId: Number(type.id) });
      // Người khác vừa thêm đúng tên này: như loại đã có sẵn, chờ người gõ xem lại.
      if (!made) return { error: `Đã có loại ${type.name} nên chọn loại đó. Enter để lưu.` };
    }
    const wait = await box.ready(before);
    if (wait) return wait;
    const infos = job.targets.map(findTarget).filter(Boolean);
    if (infos.length !== job.targets.length) return { error: 'Có chuyến không còn trong sổ. Chọn lại rồi làm lại.' };
    const command = job.line ? box.replaceLine(infos[0], job.line, job.change) : { action: 'feeAdd', fields: { targets: infos.map(info => info.payload), fee_type_id: job.typeId, amount_vnd: job.amount.toString(), ...(job.note ? { note: job.note } : {}) },
      change: { add: { typeId: job.typeId, amountVnd: job.amount } } };
    if (!command || command.error) return command ?? {};
    const off = job.agreed && box.shifted(job, infos, command.change);
    if (off) return { error: shiftedText(off) };
    return box.send(job, submit, command.action, command.fields);
  }
  const isOpen = job => Boolean(drawer) && where() === job.where;
  // Biết kết quả của một việc. Chỉ đổi các dòng và câu báo; ô nhập chỉ nhận lại khoản không lưu được khi nó còn nguyên.
  function settled(job, { error }) {
    const open = isOpen(job), batch = job.where === 'batch', sameTrips = !batch || box.sameTrips(selected(), job.targets);
    if (drawerError === unsureText) drawerError = '';
    if (error && !job.line && open && sameTrips && untouched()) {
      const here = Boolean(document.activeElement?.closest?.('.fee-add'));
      Object.assign(drawer, { naming: Boolean(job.name), typeId: job.name ? undefined : job.typeId });
      renderDrawer();
      box.giveBack(job, here);
      return;
    }
    if (batch && !error) {
      showNotice(`Đã thêm ${job.what}.`);
      if (open) drawer.done.push(job);
      // Hết việc với đúng các chuyến đang tích thì đóng khung, bỏ tích. Đang gõ khoản kế tiếp hay còn khoản không lưu được thì ở lại.
      if (sameTrips && !box.busy() && (!open || untouched() && !box.refused('batch').length)) {
        if (open) drawer = null;
        ctx.rowPicksClear();
      }
    }
    renderDrawer();
  }
  function unsure(job) {
    if (!isOpen(job)) showNotice(`Chưa rõ ${job.what}${job.whose} đã lưu chưa. Bấm Thử lại thao tác vừa gửi ở đầu sổ.`);
    renderDrawer();
  }
  const unsureText = 'Bấm Thử lại ở khoản chưa rõ trước.';
  // Còn việc chưa rõ thì không nhận thêm việc: chữ ở lại trong ô.
  function mustRetry() {
    if (box.unsure()) { drawerError = unsureText; renderDrawer(); }
    return box.unsure();
  }
  const whose = () => (drawer.batch ? '' : ` của ${findTarget(drawer.target)?.what}`);
  const lineJob = (line, change, what) => ({ where: drawer.target, targets: [drawer.target], line: line.id, change, what, whose: whose() });
  // Không vẽ lại ở đây: rời ô là do nhấn chuột vào chỗ khác trong khung, vẽ lại giữa cú bấm thì nút đang bấm biến mất.
  function saveNote(input) {
    if (!drawer || drawer.batch || !box.unsaved(input) || box.unsure()) return;
    const line = lineOf(input.dataset.line), note = input.value.trim();
    if (!line) return;
    input.defaultValue = input.value;   // chữ này đã gửi
    box.add(lineJob(line, { note }, `ghi chú "${note}"`));
  }

  drawerEl.addEventListener('click', async event => {
    if (event.target.closest('.fee-close')) { closeDrawer(); return; }
    // Mũi tên ở ô tên mới nằm đúng chỗ mũi tên của danh sách: bấm là về danh sách và mở luôn.
    if (event.target.closest('.fee-add-back')) {
      nameNew(false);
      try { drawerEl.querySelector('.fee-add-type').showPicker(); } catch { /* trình duyệt không cho mở sẵn: danh sách vẫn ở đó */ }
      return;
    }
    const amount = event.target.closest('.fee-amt');
    if (amount && !amount.querySelector('input')) {
      const id = Number(amount.dataset.line);
      editing = { id, blank: box.onLine(id).some(job => job.change.amount_vnd) }; renderDrawer();
      const input = drawerEl.querySelector('.fee-line-amount'); input.focus(); input.select(); return;
    }
    const dismiss = event.target.closest('.fee-dismiss');
    if (dismiss) { box.dismiss(Number(dismiss.dataset.at)); renderDrawer(); focusDrawer(); return; }
    // Bấm Thêm hai lần: dòng vừa thêm hiện đúng chỗ nút, cú bấm thứ hai (detail 2) không được xóa nó.
    const remove = event.detail < 2 && event.target.closest('.fee-del');
    if (remove) {
      const info = findTarget(drawer.target), line = lineOf(remove.dataset.line);
      if (line && (box.onLine(line.id).length || api.sending?.())) { drawerError = box.waitText; renderDrawer(); return; }
      if (!line || !await confirmRecount([{ info, change: { void: { lineId: line.id } } }], `lệnh xóa ${ctx.feeTypeName(line.fee_type_id)} ${vndText(line.amount_vnd)}`)) return;
      // Xóa khoản đang gõ dở là cố ý: không báo "chưa lưu" cho chữ của khoản đó. Đang có lệnh khác thì khoản chưa xóa, giữ chữ.
      if (!box.busy()) drawerEl.querySelectorAll(`input[data-line="${line.id}"]`).forEach(input => { input.value = input.defaultValue; });
      drawerError = queueVoids([{ info, line }]);
      editing = null;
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
    if (mustRetry()) return;   // danh sách loại về lại loại của sổ
    const line = lineOf(event.target.dataset.line), typeId = Number(event.target.value);
    if (!line) return;
    try { model.parseFeeInput(String(line.amount_vnd), typeOf(typeId)?.sign); }
    catch (problem) { drawerError = problem.message; renderDrawer(); return; }
    // Đổi loại không đổi số tiền: Thành tiền giữ nguyên, không cần hỏi lại.
    drawerError = '';
    box.add(lineJob(line, { fee_type_id: typeId }, `loại ${ctx.feeTypeName(typeId)}`));
    renderDrawer();
  });
  drawerEl.addEventListener('keydown', async event => {
    if (event.key === 'Escape' && event.target.matches('.fee-add-name')) { event.preventDefault(); nameNew(false); return; }
    if (event.key === 'Escape' && !event.target.matches('.fee-line-amount')) { event.preventDefault(); closeDrawer(); return; }
    if (event.target.matches('.fee-amt') && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); event.target.click(); return; }
    if (event.target.matches('.fee-line-note') && event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      if (box.unsaved(event.target) && !mustRetry()) { drawerError = ''; saveNote(event.target); renderDrawer(); }
      return;
    }
    if (!event.target.matches('.fee-line-amount')) return;
    if (event.key === 'Escape') { event.preventDefault(); editing = null; renderDrawer(); return; }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const input = event.target, line = lineOf(input.dataset.line);
    if (!line) return;
    const close = () => { editing = null; drawerError = ''; renderDrawer(); };
    if (editing.blank && !input.value.trim()) { close(); return; }
    let amount;
    try { amount = model.parseFeeInput(input.value, model.feeSign(typeOf(line.fee_type_id))); }
    catch (problem) { drawerError = `${problem.message}${problem.message.startsWith('Nhập số') ? ' — muốn bỏ khoản thì bấm thùng rác' : ''}`; renderDrawer(); return; }
    if (amount !== BigInt(line.amount_vnd)) {
      if (mustRetry()) return;
      const job = lineJob(line, { amount_vnd: amount.toString() }, `${ctx.feeTypeName(line.fee_type_id)} ${model.formatVnd(amount)}`);
      const asked = askFirst(job, { replace: { lineId: line.id, amountVnd: amount } });
      if (asked && !await asked) { drawerEl.querySelector('.fee-line-amount')?.focus({ preventScroll: true }); return; }
      box.add(job);
    }
    close();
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
  // Tên đang gõ ở cột Loại. Tên đã có thì chọn loại đó và chờ Enter lần nữa; trả '' là chưa ghi khoản được.
  function newName() {
    const name = adder('name').value.replace(/\s+/g, ' ').trim(), twin = named(name);
    const stop = (message, spot) => { drawerError = message; renderDrawer(); adder(spot).focus({ preventScroll: true }); return ''; };
    if (!name) return stop('Nhập tên loại mới.', 'name');
    if (!twin) return name;
    if (!offered(twin)) return stop(`Loại ${twin.name} đã có nhưng không chọn được ở đây.`, 'name');
    Object.assign(drawer, { naming: false, typeId: Number(twin.id) });
    return stop(`Đã có loại ${twin.name} nên chọn loại đó. Enter để lưu.`, 'amount');
  }
  drawerEl.addEventListener('submit', async event => {
    event.preventDefault();
    if (untouched() && box.busy()) { focusDrawer(); return; }   // Enter lặp, bấm Thêm hai lần: khoản đã rời ô
    const typeId = Number(adder('type')?.value);
    let amount, name = '';
    try { amount = model.parseFeeInput(adder('amount').value, drawer.naming ? 'positive' : model.feeSign(typeOf(typeId))); }
    catch (problem) { drawerError = problem.message; renderDrawer(); adder('amount').focus(); return; }
    if (mustRetry()) return;
    if (drawer.naming && !(name = newName())) return;
    const targets = drawer.batch ? selected() : [drawer.target];
    const job = { where: where(), targets, typeId, name, amount, note: adder('note').value.trim(), whose: whose(),
      what: `${name || ctx.feeTypeName(typeId)} ${model.formatVnd(amount)}${drawer.batch ? ` cho ${targets.length} chuyến` : ''}` };
    const asked = askFirst(job, { add: { typeId, amountVnd: amount } });
    if (asked && !await asked) { adder('amount')?.focus({ preventScroll: true }); adder('amount')?.select(); return; }
    // Khoản rời ô nhập ngay và thành một dòng "đang lưu"; ô nhập về như lúc mới mở cho khoản kế tiếp.
    // Khung đã đóng mất lúc đang hỏi thì khoản vẫn được ghi: người dùng đã bấm Ghi.
    for (const field of [adder('amount'), adder('note')]) if (field) field.value = '';
    if (drawer) Object.assign(drawer, { naming: false, typeId: undefined });
    drawerError = '';
    box.add(job); renderDrawer(); focusDrawer();
  });

  root.addEventListener('click', event => {
    const own = event.target.closest('td.fee.own[data-fee-type]');
    if (own && !own.querySelector('input')) {
      if (ctx.heldClick(event, own)) return;   // cú bấm vừa đưa con trỏ tới ô chờ xóa: mới mở câu hỏi
      const info = findTarget(own.dataset.feeTarget);
      if (info?.blocked) showNotice(info.blocked); else if (own.classList.contains('fee-edit')) openOwn(own);
      return;
    }
    const other = event.target.closest('td.fee-other');
    if (other) { openDrawer({ target: other.dataset.feeTarget }); return; }
    if (event.target.closest('.fee-batch')) openDrawer({ batch: true, done: [] });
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
  Object.assign(ctx, { feeTarget: findTarget, feeClear, feeQueued: showQueued });
  ctx.feeAfterRender = () => {
    if (typeof document.createElement !== 'function') return;   // trang thử không có DOM thật
    renderDrawer();
  };
  // Đổi dòng tích: khung thêm một khoản cho nhiều chuyến vẽ lại (bỏ tích hết chuyến thì khung đóng).
  ctx.rowPicksChanged = () => {
    if (!drawer?.batch) return;
    if (selected().length) renderDrawer(); else closeDrawer(drawerEl.contains(document.activeElement));
  };
  // Đang mở khung, hộp hỏi lại: tạm dừng tự tải lại sổ (còn dòng tích thì phần việc làm với dòng tự báo).
  ctx.busyChecks.push(() => Boolean(drawer) || !confirmEl.hidden || Boolean(root.querySelector?.('.fee-own-input')));
  document.addEventListener('keydown', event => {
    // defaultPrevented: Esc trong khung vừa vẽ lại khung, ô bấm phím không còn trong khung nữa nhưng Esc đó đã xử lý xong.
    if (event.key !== 'Escape' || event.defaultPrevented || !confirmEl.hidden || drawerEl.contains(event.target)) return;
    if (drawer) closeDrawer();
  });
  // Danh mục dùng tên cho cột riêng và ô chọn loại; đọc lỗi thì cột hiện "Loại #id" và khung báo lỗi, sổ vẫn dùng được.
  api.track(api.loadFeeTypes().then(list => { ctx.feeTypes = list; typesError = ''; ctx.redrawWhenFree(); })
    .catch(() => { typesError = 'Không đọc được danh mục phụ phí. Tải lại trang.'; }));
};
