/* Sổ khách V7 bản live — ghi chú của từng ô ở bảng chuyến (GHI-CHU-CHUYEN-01, specs/ghi-chu-chuyen.md), cách dùng như Excel: bấm chuột phải vào ô
 * rồi Thêm ghi chú (hoặc Shift+F2); ô có góc xanh, rê chuột hay Tab tới thì đọc. Không vào phép tính nào. Khung gõ nằm ngoài #app nên sổ vẽ lại
 * không mất chữ đang gõ. Bản GET không có `cell_notes` (máy chủ chưa có phần này) thì không hiện chỗ ghi chú. Trường ctx: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).note = ctx => {
  'use strict';
  const { root, api, escape, dateText, columns, feeTypeName } = ctx;
  let open = null;   // { key, field, box, before, since, clash }: khung đang mở, của ô nào, chữ lúc mở; clash: chữ cũ chưa lưu, trong khi ô đã có ghi chú khác
  const tips = new WeakMap();   // ô có ghi chú → các dòng của chữ rê chuột
  const unsent = new Map();     // "trip:12|carrier" → { note, before }: chữ máy chủ từ chối, và ghi chú người gõ thấy lúc đó. Mở lại ghi chú ô đó thì chữ còn nguyên

  // key: "trip:12", "legacy:5". field: tên cột (columns.keys), không phải vị trí, nên cột dời hay thêm thì ghi chú vẫn ở đúng ô.
  const rowOf = key => {
    const [kind, id] = key.split(':');
    const rows = kind === 'trip' ? ctx.snapshot?.trips : kind === 'legacy' ? ctx.snapshot?.legacy_rows : null;
    const row = rows?.find(item => String(item.id) === id);
    return row && Object.hasOwn(row, 'cell_notes') && (kind === 'trip' || (row.current && row.kind !== 'receipt')) ? row : null;
  };
  const contOf = row => (row.current ?? row).container || 'phí lẻ';
  const nameOf = field => globalThis.LichSuCau.noteField(field, feeTypeName);
  // Cột đang ẩn thì ghi chú hiện ở ô thay, không mất tăm: khoản phí lúc đó nằm trong Khác, còn lại về Số container.
  const homeOf = field => columns.keys().includes(field) ? field : field.startsWith('fee:') ? 'other_fee_vnd' : 'container';
  const cellOf = (key, field) => root.querySelector(`tr[data-row="${CSS.escape(key.replace(':', '-'))}"]`)?.cells[columns.keys().indexOf(homeOf(field))] ?? null;
  // Ghi chú hiện ở một ô: của chính ô đó trước, rồi của các cột đang ẩn.
  const notesAt = (row, home) => Object.entries(row.cell_notes).filter(([field]) => homeOf(field) === home).sort(([a], [b]) => (b === home) - (a === home));
  function spotOf(target) {
    const cell = target.closest?.('.trip-list tr[data-row]>td'), key = cell?.parentElement.dataset.row.replace('-', ':');
    const field = cell && columns.keys()[cell.cellIndex];
    return field && rowOf(key) ? { key, field } : null;
  }
  function focusCell(cell) {
    if (cell && !cell.hasAttribute('tabindex')) cell.tabIndex = -1;
    cell?.focus({ preventScroll: true });
  }
  // "Lan · 19/12"; ngày của năm khác thì có năm.
  function signed({ by, at }) {
    const day = at ? CongNoFormat.vnDay(Date.parse(at)) : '';
    const shown = day && day.slice(0, 4) === CongNoFormat.vnDay(Date.now()).slice(0, 4) ? dateText(day).slice(0, 5) : day && dateText(day);
    return [by, shown].filter(Boolean).join(' · ');
  }
  // Mọi ghi chú của một dòng, theo thứ tự cột: khung chi tiết của điện thoại.
  function notesOf(key) {
    const row = rowOf(key), at = field => columns.keys().indexOf(homeOf(field));
    return row ? Object.entries(row.cell_notes).sort(([a], [b]) => at(a) - at(b)).map(([field, note]) => ({ name: nameOf(field), text: note.text, signed: signed(note) })) : [];
  }

  function markCell(cell, row, home) {
    const notes = notesAt(row, home), text = notes.map(([, note]) => note.text).join('\n');
    const lines = notes.flatMap(([field, note]) => [[field === home ? '' : nameOf(field), signed(note)].filter(Boolean).join(' · ') || 'Ghi chú', note.text]);
    // Ô có dấu phủ cả ô (khác Sheet, phụ phí cần xem) với chú thích riêng: ghi chú đứng tiếp ở đó.
    cell.querySelectorAll('[data-tip]').forEach(over => { over.dataset.tip += `\nGhi chú: ${text}`; });
    // Chữ rê chuột sẵn có của ô (title) dồn vào cuối: hai ô chú thích sẽ chồng lên nhau.
    for (const el of [cell, ...cell.querySelectorAll('[title]')]) if (el.title) { lines.push(el.title); el.removeAttribute('title'); }
    tips.set(cell, lines);
    noteTip(cell, '');
    cell.classList.add('has-note');
    // Mở từ mép trái ô: đặt giữa ô thì ở các cột đầu chữ chui xuống dưới thanh điều hướng.
    Object.assign(cell.dataset, { tipLook: 'note', tipAlign: 'start' });
    cell.setAttribute('aria-description', `Ghi chú: ${text}`);
    if (!cell.hasAttribute('tabindex')) cell.tabIndex = cell.querySelector('a,button,[tabindex]') ? -1 : 0;
  }
  // `full`: chữ đủ của ô khi ô đang bị cắt "…" (so-khach-v7-kieu-bang-ui.js), rỗng khi không cắt.
  function noteTip(cell, full) {
    const lines = tips.get(cell) ?? [];
    cell.dataset.tip = [...lines, ...(full && !lines.includes(full) ? [full] : [])].join('\n');
  }
  function noteAfterRender() {
    for (const [kind, rows] of [['trip', ctx.snapshot?.trips], ['legacy', ctx.snapshot?.legacy_rows]]) for (const row of rows ?? []) {
      const key = `${kind}:${row.id}`;
      for (const home of new Set(Object.keys(row.cell_notes ?? {}).map(homeOf))) {
        const cell = cellOf(key, home);
        if (cell) markCell(cell, row, home);
      }
    }
    place();
  }

  // Dưới ô đang ghi chú, thẳng mép trái; thiếu chỗ thì lên trên. Không che thanh bảng chuyến. Dòng cuộn khỏi màn thì khung dừng ở mép.
  function place() {
    const cell = open && cellOf(open.key, open.field);
    root.querySelectorAll?.('.note-at').forEach(old => { if (old !== cell) old.classList.remove('note-at'); });
    if (!cell) return;
    cell.classList.add('note-at');
    const at = cell.getBoundingClientRect(), { offsetWidth: width, offsetHeight: height } = open.box;
    const ceiling = Math.max(8, (root.querySelector('.trip-toolbar')?.getBoundingClientRect().bottom ?? 0) + 4), floor = innerHeight - height - 8;
    const top = at.bottom + 4 <= floor || at.top - height - 4 < ceiling ? at.bottom + 4 : at.top - height - 4;
    open.box.style.left = `${Math.max(8, Math.min(at.left, innerWidth - width - 8))}px`;
    open.box.style.top = `${Math.max(ceiling, Math.min(top, floor))}px`;
  }
  function say(box, text) {
    const line = box.querySelector('.note-error');
    line.textContent = text;
    line.hidden = false;
  }
  // Khung đang mở có chữ của lệnh bị từ chối: nói ra, kèm ghi chú khác mà ô đang có.
  function sayUnsent(kept) {
    const { before, box } = open, other = kept.before !== before;
    open.clash = other ? kept.note : null;
    say(box, `Chữ này chưa lưu.${!other ? '' : before ? ` Ô đang có ghi chú khác: “${before}”.` : ' Ghi chú cũ của ô vừa bị xóa.'}`);
  }
  function openNote(key, field) {
    const row = rowOf(key);
    if (!row) return;
    close(false);
    const note = row.cell_notes[field], before = note?.text ?? '', box = document.createElement('div');
    box.className = 'note-box';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', `Ghi chú ô ${nameOf(field)}, ${contOf(row)}`);
    box.innerHTML = `<textarea maxlength="500" rows="3" aria-label="Ghi chú ô ${escape(nameOf(field))}, ${escape(contOf(row))}" placeholder="Ghi chú cho ô ${escape(nameOf(field))}"></textarea>`
      + `<p class="note-error" role="alert" hidden></p><div class="note-foot"><span>${escape(note ? signed(note) : '')}</span>`
      + `${before ? '<button type="button" class="note-clear cn-btn is-quiet">Xóa</button>' : ''}<button type="button" class="note-save cn-btn is-primary">Ghi</button></div>`;
    const input = box.querySelector('textarea');
    const kept = unsent.get(`${key}|${field}`);
    input.value = kept?.note ?? before;
    open = { key, field, box, before, since: performance.now(), clash: null };
    if (kept) sayUnsent(kept);
    box.addEventListener('keydown', api.tracked(async event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); unsent.delete(`${key}|${field}`); close(true); return; }
      // Bộ gõ tiếng Việt đang soạn chữ: Enter là nhận chữ, chưa phải ghi.
      if (event.key !== 'Enter' || event.isComposing || event.shiftKey || event.altKey || !event.target.matches('textarea')) return;
      event.preventDefault();
      await save(input.value, true);
    }));
    box.addEventListener('click', api.tracked(async event => {
      if (event.target.closest('.note-save')) await save(input.value, true);
      else if (event.target.closest('.note-clear')) await save('', true);
    }));
    document.body.append(box);
    place();
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }
  // back: trả tiêu điểm về ô vừa ghi chú (không trả khi người dùng vừa bấm sang chỗ khác).
  function close(back) {
    if (!open) return;
    const { box, key, field } = open;
    open = null;
    box.remove();
    place();
    if (back) focusCell(cellOf(key, field));
  }
  async function save(typed, back) {
    const { key, field, before, box } = open, note = typed.trim();
    unsent.delete(`${key}|${field}`);
    if (note === before) { close(back); return; }
    const [kind, id] = key.split(':'), fields = { target: { [kind === 'trip' ? 'trip_id' : 'legacy_row_id']: Number(id) }, field, note };
    let done;
    try { done = api.quick('cellNote', fields, { patch: data => window.SoKhachV7LiveParts.note.patch(data, fields), label: `ghi chú ô ${nameOf(field)} của ${contOf(rowOf(key))}` }); }
    catch (error) {
      say(box, error.message);
      place();
      return;
    }
    close(back);
    const outcome = await done;
    if (outcome?.status === 'saved') { unsent.delete(`${key}|${field}`); return; }
    // Băng đầu sổ đã nói vì sao chưa lưu; mở lại đúng chữ vừa gõ. Người dùng đã sang ô khác hay ghi chú khác thì khung không tự mở (NHAP-LIEU-01): số đang gõ
    // sẽ rơi vào khung. Chữ giữ lại, họ mở ghi chú của ô đó thì có.
    if (note) unsent.set(`${key}|${field}`, { note, before });   // lần xóa ghi chú bị từ chối thì không có chữ nào để giữ
    if (note && open?.key === key && open.field === field) {   // khung của ô này đã mở lại, lúc sổ trên màn còn hiện chữ chưa lưu: so lại với sổ thật
      open.before = rowOf(key)?.cell_notes[field]?.text ?? '';
      sayUnsent(unsent.get(`${key}|${field}`)); place();
    } else if (!open && ctx.focusIfFree(null, cellOf(key, field))) openNote(key, field);
    else if (note) ctx.showNotice('Mở lại ghi chú của ô thì chữ vừa gõ còn nguyên.');
  }
  const saveTyped = api.tracked(async () => {
    const { key, field, box, clash } = open, typed = box.querySelector('textarea').value;
    // Mở ra xem rồi bấm chỗ khác không phải là đồng ý thay ghi chú người khác vừa viết: chữ cũ vẫn giữ, chưa gửi. Sửa chữ, Enter hay "Ghi" thì gửi.
    if (clash === null || typed !== clash) { await save(typed, false); return; }
    const row = rowOf(key);   // null: chuyến vừa bị xóa, không còn chỗ nào để ghi
    close(false);
    if (row) ctx.showNotice(`Chưa lưu ghi chú ô ${nameOf(field)} của ${contOf(row)}: ô đang có ghi chú khác.`);
  });
  // Sang ô khác khi khung còn mở: ghi trước, như bấm ra ngoài. false: chưa ghi được, khung cũ còn đó kèm lý do.
  function settled() {
    if (open) saveTyped();
    return !open;
  }

  function openMenu({ key, field }, align) {
    const row = rowOf(key), has = Object.hasOwn(row.cell_notes, field);
    const items = [{ label: has ? 'Sửa ghi chú' : 'Thêm ghi chú', icon: 'edit', act: 'note', run: () => openNote(key, field) }];
    if (has) items.push({ label: 'Xóa ghi chú', icon: 'trash', act: 'note-clear', run: api.tracked(async () => { openNote(key, field); await save('', true); }) });
    for (const [other] of notesAt(row, field)) if (other !== field) items.push({ label: `Sửa ghi chú ${nameOf(other)}`, icon: 'edit', act: 'note-hidden', run: () => openNote(key, other) });
    const vat = field === 'vat_vnd' ? ctx.rowVatItem(key) : null;   // VAT-MOT-CHUYEN-01: việc của ô VAT đứng trên ghi chú
    focusCell(cellOf(key, field));   // Esc ở menu thì về ô này
    CongNoMenu.open({ name: `Ô ${nameOf(field)}, ${contOf(row)}`, opener: () => cellOf(key, field), fromCell: true, align, groups: [...(vat ? [{ items: [vat] }] : []), { items }] });
  }
  const picksText = cell => { const picked = window.getSelection(); return !picked.isCollapsed && picked.containsNode(cell, true); };
  // Bấm chuột trái một cái là ô đã mở để sửa, nên người dùng thấy mình mới "đứng ở ô". Chưa gõ gì (chữ còn như lúc mở) thì chuột phải vẫn là
  // ghi chú; đã gõ thì là đang sửa chữ, để menu của trình duyệt (dán, chép).
  const CELL_INPUT = '.info-input,.money-input,.fee-own-input';
  const untouched = input => input.matches(CELL_INPUT) && !input.readOnly && input.value === input.defaultValue;
  // Phím Menu và Shift+F10 của Windows cũng ra sự kiện này. Đang gõ trong ô, đang bôi chữ để chép, điện thoại (chỉ đọc): để menu của trình duyệt.
  root.addEventListener('contextmenu', event => {
    const spot = spotOf(event.target), input = event.target.closest('input,select,textarea');
    if (!spot || (input && !untouched(input)) || matchMedia('(max-width: 760px)').matches) return;
    const cell = cellOf(spot.key, spot.field);
    if (!input && picksText(cell)) return;
    event.preventDefault();
    const at = cell.getBoundingClientRect();
    if (!settled()) return;
    // Đóng ô bằng đúng đường Esc của ô đó (ô chuyến, ô tiền, ô cột phí mỗi loại tự nghe): trả chữ cũ, không ghi.
    input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    openMenu(spot, event.clientX > at.left + at.width / 2 ? 'end' : 'start');   // menu mở về phía con chuột
  });
  root.addEventListener('keydown', event => {
    if (event.key !== 'F2' || !event.shiftKey || event.target.matches('input,select,textarea')) return;
    const spot = spotOf(event.target);
    if (!spot) return;
    event.preventDefault();
    if (settled()) openNote(spot.key, spot.field);
  });
  // Bấm ra ngoài: có sửa thì ghi, như ghi chú của Excel. Cú bấm đã mở khung (mục trong menu) đi tới đây sau khi khung mở nên bỏ qua theo giờ.
  document.addEventListener('click', event => { if (open && event.timeStamp >= open.since && !open.box.contains(event.target)) saveTyped(); });
  document.addEventListener('scroll', place, { capture: true, passive: true });
  window.addEventListener?.('resize', place);
  ctx.busyChecks.push(() => open !== null);
  ctx.leaveChecks.push(() => [...unsent.keys()].some(id => rowOf(id.split('|')[0])));
  Object.assign(ctx, { noteAfterRender, noteTip, notesOf });
};

// NHAP-NHANH-01: bản sổ đã vá theo ghi chú vừa gõ, để góc xanh hiện ngay trong lúc lệnh còn ghi nền; người ghi và ngày có ở lần đọc lại.
// Không đổi bản gốc, không đụng số nào. Không thấy dòng thì null.
window.SoKhachV7LiveParts.note.patch = (ledger, { target, field, note }) => {
  const part = target.trip_id != null ? 'trips' : 'legacy_rows', id = String(target.trip_id ?? target.legacy_row_id);
  if (!ledger?.[part]?.some(row => String(row.id) === id)) return null;
  return { ...ledger, [part]: ledger[part].map(row => {
    if (String(row.id) !== id) return row;
    const { [field]: _, ...others } = row.cell_notes ?? {};
    return { ...row, cell_notes: note ? { ...others, [field]: { text: note, by: null, at: null } } : others };
  }) };
};
