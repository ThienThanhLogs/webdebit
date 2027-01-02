/* Sổ khách V7 bản live — Phụ phí nhiều loại (PHU-PHI-01, specs/v7-phu-phi-nhieu-loai.md), theo mockup
 * preview/mockups/phu-phi-nhieu-loai đã duyệt 29/10/2026: khung Chi tiết phụ phí, thêm một khoản cho nhiều chuyến, xóa
 * khoản bằng phím Delete (gõ số ở ô cột riêng là của so-khach-v7-loi-dom.js). COT-PHU-PHI-02 (4/12/2026) bỏ hộp Cài đặt loại phụ phí: đổi cột ở tiêu đề cột (so-khach-v7-cot-phi-ui.js),
 * danh mục ở Quản trị › Loại phụ phí. Nạp trước so-khach-v7-ui.js, dùng chung phạm vi initLive qua ctx (hợp đồng: so-khach-v7-ctx.js).
 * Mọi số tiền lấy từ server; model chỉ cộng các khoản để hiện và tính trước Thành tiền khi hỏi lại. */
(window.SoKhachV7LiveParts ??= {}).fee = ctx => {
  'use strict';
  const { root, model, api, escape, showNotice } = ctx;
  const vndText = value => value === null || value === undefined ? CongNoFormat.BLANK : model.formatVnd(BigInt(value));
  // Chuyến đang tích để thêm một khoản cho nhiều chuyến: ô tích và thanh việc làm chung của sổ (NUT-XOA-DONG-02,
  // so-khach-v7-row-act-ui.js); ở đây chỉ lấy các chuyến thêm phụ phí được.
  const selected = () => ctx.rowPicks({ fee: true });
  let drawer = null;                   // { target } | { batch: true, done: khoản đã lưu, gui: khoản đã thêm trong lần mở này }
  let chuaRo = null;                   // việc vừa mất trả lời, chưa có kết quả
  let drawerError = '';                // câu báo về chữ đang gõ; việc đã gửi có câu báo riêng (box.messages)
  let editing = null;                  // khoản đang sửa số trong khung: { id, blank: mở lúc số trước còn đang lưu nên ô trống }
  const goneText = 'Dòng này không còn trong sổ. Chữ vừa gõ chưa được ghi.';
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
  const hang = window.SoKhachV7GoHang(ctx, drawerEl, { drawer: () => drawer, open: openDrawer, close: closeDrawer });   // sổ chỉ có cột Khác: gõ theo hàng
  const box = window.SoKhachV7FeeBox(drawerEl, ctx, { attempt, back: focusTyped, isOpen: job => isOpen(job), changed: () => renderDrawer(), settled: (job, reply) => { settled(job, reply); hang.done(job, reply); }, unsure: job => { unsure(job); hang.done(job, { error: true }); } });   // lệnh đang gửi, chữ đang gõ (so-khach-v7-khung-phi-gui.js)
  const sender = window.SoKhachV7FeeSend(drawerEl, ctx, box, () => drawer);   // việc đi đâu, tên loại (so-khach-v7-khung-phi-viec.js)
  const confirmEl = layer('div', 'fee-confirm', [['role', 'dialog'], ['aria-modal', 'true'], ['aria-label', 'Hỏi lại trước khi ghi phụ phí']]);
  const ask = window.SoKhachV7FeeAsk(confirmEl);   // hộp hỏi một câu

  const types = () => ctx.feeTypes ?? [];
  const typeOf = id => types().find(type => Number(type.id) === Number(id));
  const usable = keep => model.pickableTypes(types(), ctx.oceanId, keep);   // khoản cũ giữ được loại hiện có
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

  // ---- Xóa khoản: mất ngay trên sổ, lệnh đi ở nền (NHAP-NHANH-01) ----
  // Một khoản đi qua lõi. Nhiều khoản của một lần xóa đi chung một lệnh (XOA-PHI-MOT-LENH-01): tất cả mất hoặc không khoản nào mất, sổ vẽ
  // lại một lần. Trả '' khi không còn gì để báo; máy chủ từ chối thì hàng đợi báo và đọc lại sổ.
  const VOID_MAX = 500;   // giới hạn một lệnh của máy chủ (void_trip_fees), cửa xoaNhieu cắt theo đúng số này
  function queueVoids(items) {
    if (api.sending?.()) return box.waitText;
    if (items.length === 1) return api.nhapLoi.xoaNut(items[0].info.target, items[0].line.id);
    const lines = items.map(item => item.line);
    try {
      for (let from = 0; from < items.length; from += VOID_MAX) {
        const [action, fields] = SoKhachV7LoiGui.xoaNhieu(lines, from), { length } = fields.fee_line_ids;
        const what = length > 1 ? `${length} khoản phụ phí` : `${ctx.feeTypeName(lines[from].fee_type_id)} của ${items[from].info.what}`;
        api.quick(action, fields, { patch: data => model.patchLedger(data, action, fields), label: `lệnh xóa ${what}` });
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
      if (ctx.loiDangLuu?.(td)) saving = true;   // khoản vừa gõ còn trong lệnh đang gửi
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
  // Tích đúng một chuyến là khoản của một dòng: đi đường của khung một chuyến (lõi), nên tên khung cũng là chuyến đó.
  const where = () => { const rows = drawer.batch ? selected() : [drawer.target]; return rows.length === 1 ? rows[0] : 'batch'; };
  // Khung thêm nhiều chuyến đổi số chuyến tích thì where() đổi theo. Khoản còn đợi của chuyến đang tích, và khoản đã thêm từ khung này, vẫn liệt
  // kê và ghi rõ chuyến của nó. Khoản chưa rõ không lặp ở đây: câu "Chưa rõ … đã lưu chưa" của khung đã nêu.
  function conDoi() {
    const noi = new Set([...selected(), ...drawer.gui.map(job => job.where)]);
    noi.delete(where());
    return [...noi].flatMap(key => box.adding(key)).filter(job => !job.unsure).map(job => box.sentRow({ ...job,
      note: [job.targets.map(target => findTarget(target)?.what).filter(Boolean).join(', '), job.note].filter(Boolean).join(' · ') })).join('');
  }
  function drawerHtml() {
    const error = `${box.messages(where())}<p class="fee-error" role="alert">${escape(drawerError)}</p>`;
    const sent = box.adding(where()).map(job => box.sentRow(job)).join('');
    if (drawer.batch) {
      const targets = selected().map(findTarget).filter(Boolean);
      return `${head(`Thêm phụ phí cho ${targets.length} chuyến<small>${targets.map(info => escape(info.what)).join(', ')}</small>`)}
        <div class="fee-body">${linesTable(drawer.done.map(job => box.sentRow(job, true)).join('') + sent + conDoi(), addRow(`Thêm cho ${targets.length} chuyến`))}${error}</div>`;
    }
    const info = findTarget(drawer.target);
    const frozen = Boolean(info.blocked);
    const rows = box.order(drawer.target, info.lines).filter(line => !line.them).map(shownLine).map(line => {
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
  // Mọi chữ gõ ở khung chưa được nhận, kể cả ghi chú còn con trỏ: đóng khung thì nêu, đóng tab thì trang hỏi.
  const dangGo = () => [...drawerEl.querySelectorAll?.('.fee-add-name,.fee-add-amount,.fee-add-note,.fee-line-amount,.fee-line-note') ?? []]
    .filter(box.unsaved).map(node => node.value.trim()).filter(Boolean);
  let cuaAi = '';   // khung đang hiện là của ai, để câu nêu vẫn nói được khi khung đã đóng
  ctx.leaveChecks?.push(() => Boolean(drawer) && dangGo().length > 0);
  const adder = name => drawerEl.querySelector(`.fee-add-${name}`);
  // Dòng thêm khoản còn nguyên như lúc mới mở.
  const untouched = () => Boolean(adder('amount')) && !drawer.naming && drawer.typeId === undefined && !adder('amount').value.trim() && !adder('note').value.trim();
  const anchor = () => root.querySelector(drawer?.batch ? '.fee-batch' : `td.fee-other[data-fee-target="${drawer?.target}"]`);
  // Vẽ lại lúc nào cũng được: chữ người dùng đang gõ và con trỏ ở yên (box.redraw), chỉ số của sổ đổi.
  function renderDrawer({ fresh = false } = {}) {
    if (drawer && !drawer.batch && !findTarget(drawer.target)) {
      // Dòng đã rời sổ mà còn chữ chưa gửi: khung đứng yên cùng chữ đó, chỉ nói vì sao (giao thức mục 9, chỗ giao nhau 6).
      if (!fresh && fields().some(box.unsaved)) {
        drawerError = goneText;
        box.frozen(drawer.target, goneText);
        return;
      }
      drawer = null;
    }
    if (drawer?.batch && !selected().length) drawer = null;
    if (drawer?.target) box.order(drawer.target, findTarget(drawer.target).lines);
    if (editing) editing.id = box.now(editing.id);   // khoản đang sửa vừa được thay bằng khoản mới
    if (drawer) cuaAi = drawer.batch ? ` cho ${selected().length} chuyến` : ` của ${findTarget(drawer.target).what}`;
    else {   // khung sắp đóng: nêu chữ chưa gửi, và khoản còn chưa rõ vì đầu sổ không nêu số của lệnh đó
      const cau = dangGo().length ? [`Chưa lưu "${dangGo().join('", "')}" gõ ở khung phụ phí${cuaAi}.`] : [];
      if (!drawerEl.hidden && chuaRo?.unsure) cau.push(cauChuaRo(chuaRo));
      if (cau.length) showNotice(cau.join(' '));
    }
    drawerEl.hidden = !drawer; if (!drawer) api.nhapLoi.roi.thoi();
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
    drawer = next; drawerError = ''; editing = null; sender.reset();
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
    drawerError = chanKe() ? unsureText : `Chưa lưu ${note ? 'ghi chú' : 'số'} vừa gõ. Enter để lưu, Esc để bỏ.`;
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
  // Sau cú bấm bị chặn, số gõ tiếp ở ô Số tiền là số rời (api.nhapLoi.roi), không phím nào sửa số trong khung; Enter khi không có số mới thì lưu
  // số đó như câu nhắc. Bấm vào ô Số tiền, hay Tab quay về ô, mới là sửa tiếp: khung tự đưa con trỏ về (keepTyping) thì không.
  const oTien = node => node.matches('.fee-add-amount,.fee-line-amount'); let tab = false;
  for (const type of ['keydown', 'keyup']) document.addEventListener(type, event => { if (event.key === 'Tab') tab = type === 'keydown'; }, true);
  drawerEl.addEventListener('focusin', event => { if (tab && oTien(event.target)) api.nhapLoi.roi.thoi(); });
  drawerEl.addEventListener('beforeinput', event => { if (event.inputType !== 'insertLineBreak' && oTien(event.target) && api.nhapLoi.roi.dang()) event.preventDefault(); });   // insertLineBreak là Enter
  drawerEl.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || !api.nhapLoi.roi.phim(event.key, oTien(event.target), event.repeat)) return;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  drawerEl.addEventListener('paste', event => {
    if (oTien(event.target) && api.nhapLoi.roi.dan(event.clipboardData.getData('text/plain'))) event.preventDefault();
  }, true);
  for (const type of ['pointerdown', 'mousedown', 'click', 'contextmenu']) document.addEventListener(type, event => {
    const press = type === 'pointerdown', blocked = held;
    if (type !== 'mousedown') held = false;
    if (!drawer || !confirmEl.hidden || drawerEl.contains(event.target)) { if (press && oTien(event.target)) api.nhapLoi.roi.thoi(); return; }
    const retry = event.target.closest?.('.retry-command');   // Thử lại ở đầu sổ: khung ở lại, theo kết quả
    if (retry || drawer.batch) { if (retry && type === 'click') focusTyped(); return; }
    if (press ? unsaved() : blocked) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (press) { held = true; tab = false; api.nhapLoi.roi.chan(); keepTyping(); }   // tab: phím nhả ngoài trang thì cờ còn đứng, keepTyping không phải Tab về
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
  // Một khoản cho nhiều dòng đi cửa của tầng gửi; một dòng là số gõ vào ô (addOne).
  function addCommand(job, targets) {
    const change = { add: { typeId: job.typeId, amountVnd: job.amount } };
    if (targets.length === 1) return { change };
    const [action, fields] = SoKhachV7LoiGui.themNhieu(targets, job.typeId, job.amount.toString(), job.note);
    return { action, fields, change };
  }
  // Khoản một dòng đã phải đợi việc trước cùng dòng ở hàng việc của khung (Thành tiền đã đồng ý): tới lượt thì vẫn đi lõi, số đã thấy là số lúc đó.
  async function addOne(job) {
    const [target] = job.targets;
    const id = api.nhapLoi.them(target, job.typeId, job.amount.toString(), { note: job.note, chup: api.nhapLoi.chup(target) });
    if (id === null) return { error: 'Chưa lưu được. Thử lại.' };
    job.id = id;
    const { ket, cau, chuaRo } = await api.nhapLoi.choBiet(id);
    if (chuaRo) { job.key = api.pendingKey(); return { unsure: true }; }   // như lệnh đi thẳng: khung nói chưa rõ, Thử lại xong thì theo
    return ket === 'saved' || ket === 'same' ? {} : { error: cau || 'Chưa lưu được. Thử lại.', clash: api.nhapLoi.xungDot(id) !== null };
  }
  // Gửi một việc khi tới lượt (box.add): không hỏi, không đụng con trỏ. Sổ đọc lúc gửi: việc trước có thể vừa đổi khoản này.
  async function attempt(job) {
    const before = api.refusals();
    const error = await sender.naming(job);
    if (error) return { error };
    const wait = await box.ready(before);
    if (wait) return wait;
    const infos = job.targets.map(findTarget).filter(Boolean);
    if (infos.length !== job.targets.length) return { error: 'Có chuyến không còn trong sổ. Chọn lại rồi làm lại.' };
    const command = job.line ? box.replaceLine(infos[0], job.line, job.change) : addCommand(job, infos.map(info => info.payload));
    if (!command || command.error) return command ?? {};
    const off = job.agreed && box.shifted(job, infos, command.change);
    if (off) return { error: shiftedText(off) };
    return !job.line && job.targets.length === 1 ? addOne(job) : box.send(job, ctx.submit, command.action, command.fields);
  }
  const isOpen = job => Boolean(drawer) && where() === job.where && (drawer.batch || Boolean(findTarget(drawer.target)));   // khung đứng yên vì mất chuyến: như đã đóng
  // Biết kết quả: chỉ đổi dòng và câu báo. Ô nhập chỉ nhận lại khoản không lưu được khi còn nguyên; đụng số người khác (clash) thì số ở lại câu có hai nút.
  function settled(job, { error, clash }) {
    const open = isOpen(job), batch = job.lo, sameTrips = !batch || box.sameTrips(selected(), job.targets);
    if (job === chuaRo) chuaRo = null;
    if (drawerError === unsureText) drawerError = '';
    if (error && job.id && job.line && job.change.amount_vnd) timKhoanThay(job).catch(() => { /* không đọc được Lịch sử: câu chưa lưu giữ nguyên */ });
    if (error && !clash && !job.line && open && sameTrips && untouched()) {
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
      if (sameTrips && !box.busy() && (!open || untouched() && !box.refused(job.where).length)) {
        if (open) drawer = null;
        ctx.rowPicksClear();
      }
    }
    renderDrawer();
  }
  let soDongChuaRo = 0;   // số dòng của lệnh vừa mất trả lời
  function unsure(job) {
    soDongChuaRo = job.targets.length;
    chuaRo = job;
    if (!isOpen(job)) showNotice(cauChuaRo(job));
    renderDrawer();
  }
  const cauChuaRo = job => `Chưa rõ ${job.what}${job.whose} đã lưu chưa. Bấm Thử lại thao tác vừa gửi ở đầu sổ.`;
  const unsureText = 'Bấm Thử lại ở khoản chưa rõ trước.';
  // Chỉ lệnh nhiều dòng còn chưa rõ mới chặn việc mới (chữ ở lại trong ô). Khoản chưa rõ của một dòng thì việc sau xếp hàng đợi nó.
  const chanKe = () => box.unsure() && soDongChuaRo > 1;
  function mustRetry() {
    if (chanKe()) { drawerError = unsureText; renderDrawer(); }
    return chanKe();
  }
  // Khoản của ai, để câu nêu vẫn nói được khi khung không còn đó. Khung thêm nhiều chuyến mà tích một: `what` đã nói "cho 1 chuyến", thêm tên chuyến.
  const whose = (targets = [drawer.target]) => (targets.length > 1 ? ''
    : drawer.batch ? ` (${findTarget(targets[0])?.what})` : ` của ${findTarget(targets[0])?.what}`);
  const lineJob = (line, change, what) => ({ where: drawer.target, targets: [drawer.target], line: line.id, typeId: Number(line.fee_type_id), change, what, whose: whose() });
  // Người khác vừa sửa đúng khoản đang sửa: máy chủ cho khoản đó mã mới nên chỉ nói "không tìm thấy". Lịch sử ghi khoản nào bị thay bằng khoản ra sao;
  // lần ra khoản mới thì câu chưa lưu có số đang có và hai lựa chọn, như khi đụng số ở một ô (NHAP-LIEU-01 (12)). Khoản bị xóa hẳn thì câu giữ nguyên.
  // Khoản thay nằm trong Lịch sử không có mã, nên nhận ra bằng loại, số, ghi chú: hai khoản giống hệt thì sửa khoản nào cũng ra cùng một sổ.
  async function timKhoanThay(job) {
    await api.nhapLoi.cho(job.id);   // tới đây sổ đã đọc lại, có khoản mới
    const { events } = await api.readEvents();
    const dong = side => side?.targets?.flatMap(target => target.fee_lines ?? []) ?? [];
    const giong = (a, b) => ['fee_type_id', 'amount_vnd', 'note'].every(name => String(a[name] ?? '') === String(b[name] ?? ''));
    const cu = box.now(job.line);
    let bi = line => line.id === cu, moi = null;
    for (const event of events.filter(item => item.kind === 'replace_trip_fee').sort((a, b) => a.id - b.id)) {
      const thay = dong(event.before).some(bi) && dong(event.after).find(line => !line.id);
      if (thay) { moi = thay; bi = line => giong(line, thay); }   // khoản thay có thể lại bị sửa tiếp
    }
    const line = moi && findTarget(job.where)?.lines.find(item => giong(item, moi));
    if (!line) return;
    api.nhapLoi.khoanBiThay(job.id, { row: job.where, line: line.id, value: job.change.amount_vnd, note: job.change.note });
    Object.assign(job, { line: line.id, clash: true });
    renderDrawer();
  }
  // Không vẽ lại ở đây: rời ô là do nhấn chuột vào chỗ khác trong khung, vẽ lại giữa cú bấm thì nút đang bấm biến mất.
  function saveNote(input) {
    if (!drawer || drawer.batch || !box.unsaved(input) || chanKe()) return;
    const line = lineOf(input.dataset.line), note = input.value.trim();
    if (!line) return;
    input.defaultValue = input.value;   // chữ này đã gửi
    sender.change(lineJob(line, { note }, `ghi chú "${note}"`), line);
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
      editing = { id, blank: box.onLine(id).some(job => job.change.amount_vnd) }; api.nhapLoi.roi.thoi(); renderDrawer();   // bấm số của khoản là mở ô để gõ
      const input = drawerEl.querySelector('.fee-line-amount'); input.focus(); input.select(); return;
    }
    const dismiss = event.target.closest('.fee-dismiss, .fee-keep');
    if (dismiss) { box.dismiss(Number(dismiss.dataset.at)); renderDrawer(); focusDrawer(); return; }
    const mine = event.target.closest('.fee-mine');
    if (mine) { if (await sender.writeMine(Number(mine.dataset.at), askFirst)) { renderDrawer(); focusDrawer(); } return; }
    // Bấm Thêm hai lần: dòng vừa thêm hiện đúng chỗ nút, cú bấm thứ hai (detail 2) không được xóa nó.
    const remove = event.detail < 2 && event.target.closest('.fee-del');
    if (remove) {
      const info = findTarget(drawer.target), line = lineOf(remove.dataset.line);
      if (line && (box.onLine(line.id).length || !sender.takes(drawer.target, line) && api.sending?.())) { drawerError = box.waitText; renderDrawer(); return; }
      const what = line && `lệnh xóa ${ctx.feeTypeName(line.fee_type_id)} ${vndText(line.amount_vnd)}`;
      if (!line || !await confirmRecount([{ info, change: { void: { lineId: line.id } } }], what)) return;
      // Xóa khoản đang gõ dở là cố ý: không báo "chưa lưu" cho chữ của khoản đó. Đang có lệnh khác thì khoản chưa xóa, giữ chữ.
      if (!box.busy()) drawerEl.querySelectorAll(`input[data-line="${line.id}"]`).forEach(input => { input.value = input.defaultValue; });
      editing = null;
      drawerError = '';
      if (sender.takes(drawer.target, line)) sender.remove(lineJob(line, {}, what), line); else drawerError = queueVoids([{ info, line }]);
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
    const close = () => { api.nhapLoi.roi.thoi(); editing = null; drawerError = ''; renderDrawer(); };
    if (editing.blank && !input.value.trim()) { close(); return; }
    let amount;
    try { amount = model.parseFeeInput(input.value, model.feeSign(typeOf(line.fee_type_id))); }
    catch (problem) { drawerError = `${problem.message}${problem.message.startsWith('Nhập số') ? ' — muốn bỏ khoản thì bấm thùng rác' : ''}`; renderDrawer(); return; }
    if (amount !== BigInt(line.amount_vnd)) {
      if (mustRetry()) return;
      api.nhapLoi.roi.thoi();
      const job = lineJob(line, { amount_vnd: amount.toString() }, `${ctx.feeTypeName(line.fee_type_id)} ${model.formatVnd(amount)}`);
      const asked = askFirst(job, { replace: { lineId: line.id, amountVnd: amount } });
      if (asked && !await asked) { drawerEl.querySelector('.fee-line-amount')?.focus({ preventScroll: true }); return; }
      sender.change(job, line);
    }
    close();
  });
  function nameNew(on) {
    drawer.naming = on; drawerError = '';
    renderDrawer();
    drawerEl.querySelector(on ? '.fee-add-name' : '.fee-add-type').focus({ preventScroll: true });
  }
  ctx.feeTypeNamed = sender.typeNamed;
  api.tenLoai = id => ctx.feeTypeName(id);   // tên loại phí cho câu "Chưa lưu …" của lõi nhập liệu
  // Tên đang gõ ở cột Loại. Tên đã có thì chọn loại đó và chờ Enter lần nữa; trả '' là chưa ghi khoản được.
  function newName() {
    const name = adder('name').value.replace(/\s+/g, ' ').trim(), twin = sender.named(name);
    const stop = (message, spot) => { drawerError = message; renderDrawer(); adder(spot).focus({ preventScroll: true }); return ''; };
    if (!name) return stop('Nhập tên loại mới.', 'name');
    if (!twin) return name;
    if (!usable().some(type => Number(type.id) === Number(twin.id))) return stop(`Loại ${twin.name} đã có nhưng không chọn được ở đây.`, 'name');
    Object.assign(drawer, { naming: false, typeId: Number(twin.id) });
    return stop(`Đã có loại ${twin.name} nên chọn loại đó. Enter để lưu.`, 'amount');
  }
  drawerEl.addEventListener('submit', async event => {
    event.preventDefault();
    if (untouched() && box.busy()) { focusDrawer(); return; }   // Enter lặp, bấm Thêm hai lần: khoản đã rời ô
    if (!drawer.batch && !findTarget(drawer.target)) { renderDrawer(); return; }
    const typeId = Number(adder('type')?.value);
    let amount, name = '';
    try { amount = model.parseFeeInput(adder('amount').value, drawer.naming ? 'positive' : model.feeSign(typeOf(typeId))); }
    catch (problem) { drawerError = problem.message; renderDrawer(); adder('amount').focus(); return; }
    if (mustRetry()) return;
    if (drawer.naming && !(name = newName())) return;
    api.nhapLoi.roi.thoi();
    const targets = drawer.batch ? selected() : [drawer.target];
    const job = { where: where(), lo: Boolean(drawer.batch), targets, typeId, name, amount, note: adder('note').value.trim(), whose: whose(targets),
      what: `${name || ctx.feeTypeName(typeId)} ${model.formatVnd(amount)}${drawer.batch ? ` cho ${targets.length} chuyến` : ''}` };
    const asked = askFirst(job, { add: { typeId, amountVnd: amount } });
    if (asked && !await asked) { adder('amount')?.focus({ preventScroll: true }); adder('amount')?.select(); return; }
    // Khoản rời ô nhập ngay và thành một dòng "đang lưu"; ô nhập về như lúc mới mở cho khoản kế tiếp.
    // Khung đã đóng mất lúc đang hỏi thì khoản vẫn được ghi: người dùng đã bấm Ghi.
    for (const field of [adder('amount'), adder('note')]) if (field) field.value = '';
    if (drawer) Object.assign(drawer, { naming: false, typeId: undefined });
    drawerError = '';
    drawer?.gui?.push(job);
    hang.wait(job); sender.add(job); renderDrawer(); focusDrawer();
  });

  // Lý do ô cột riêng không nhận phụ phí. Nghe ở document, pha capture: so-khach-v7-loi-dom.js chặn cú bấm ở ô cột riêng ngay tại sổ.
  // Bấm kèm Shift, Ctrl, ⌘, Alt là chọn vùng, không nói gì.
  document.addEventListener('click', event => {
    const own = event.target.closest?.('td.fee.own[data-fee-type]');
    if (!own || !root.contains(own) || own.querySelector('input') || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    if (ctx.heldClick(event, own)) return;   // cú bấm vừa đưa con trỏ tới ô chờ xóa: mới mở câu hỏi
    const blocked = findTarget(own.dataset.feeTarget)?.blocked;
    if (blocked) showNotice(blocked);
  }, true);

  root.addEventListener('click', event => {
    const other = event.target.closest('td.fee-other');
    if (other) { openDrawer({ target: other.dataset.feeTarget }); return; }
    if (event.target.closest('.fee-batch')) openDrawer({ batch: true, done: [], gui: [] });
  });
  root.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('td.fee[role="button"]')) { event.preventDefault(); event.target.click(); }
  });

  // ---- Gắn vào vòng vẽ của sổ ----
  Object.assign(ctx, { feeTarget: findTarget, feeLinesAhead: box.linesAfter });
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
