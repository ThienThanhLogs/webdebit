/* Sổ khách V7 bản live — ghi chú của một chuyến (GHI-CHU-CHUYEN-01, specs/ghi-chu-chuyen.md), cách dùng như ghi chú của Excel: ô Số container có
 * góc xanh, rê chuột hay Tab tới thì đọc; thêm và sửa ở ⋯ cuối dòng hoặc Shift+F2. Không vào phép tính nào. Khung gõ nằm ngoài #app nên sổ vẽ
 * lại không mất chữ đang gõ. Bản GET không có `row_note` (máy chủ chưa có phần này) thì không hiện chỗ ghi chú. Trường ctx: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).note = ctx => {
  'use strict';
  const { root, model, api, escape, dateText, markOf, findMark } = ctx;
  let open = null;   // { key, box, before, since, back }: khung đang mở, chữ lúc mở, chỗ trả tiêu điểm

  const rowOf = key => {
    const [kind, id] = key.split(':');
    const rows = kind === 'trip' ? ctx.snapshot?.trips : kind === 'legacy' ? ctx.snapshot?.legacy_rows : null;
    const row = rows?.find(item => String(item.id) === id);
    return row && Object.hasOwn(row, 'row_note') && (kind === 'trip' || (row.current && row.kind !== 'receipt')) ? row : null;
  };
  const nameOf = row => (row.current ?? row).container || 'phí lẻ';
  const cellOf = key => root.querySelector(`tr[data-row="${CSS.escape(key.replace(':', '-'))}"]`)?.cells[1] ?? null;
  // "Lan · 19/12"; ngày của năm khác thì có năm.
  function signed({ by, at }) {
    const day = at ? CongNoFormat.vnDay(Date.parse(at)) : '';
    const shown = day && day.slice(0, 4) === CongNoFormat.vnDay(Date.now()).slice(0, 4) ? dateText(day).slice(0, 5) : day && dateText(day);
    return [by, shown].filter(Boolean).join(' · ');
  }
  const noteItem = key => {
    const row = rowOf(key);
    return row && { label: row.row_note ? 'Sửa ghi chú' : 'Thêm ghi chú', icon: 'edit', act: 'note', run: () => openNote(key) };
  };

  function noteAfterRender() {
    for (const [kind, rows] of [['trip', ctx.snapshot?.trips], ['legacy', ctx.snapshot?.legacy_rows]]) for (const row of rows ?? []) {
      const cell = row.row_note && cellOf(`${kind}:${row.id}`);
      if (!cell) continue;
      const { text } = row.row_note, head = signed(row.row_note) || 'Ghi chú';
      cell.classList.add('has-note');
      cell.dataset.tip = `${head}\n${text}`;
      // Cột này sát thanh điều hướng bên trái: chữ rê chuột mở từ mép trái ô, đặt giữa ô thì chui xuống dưới thanh đó.
      Object.assign(cell.dataset, { tipLook: 'note', tipAlign: 'start' });
      cell.setAttribute('aria-label', `${cell.getAttribute('aria-label') ?? nameOf(row)}. Ghi chú: ${text}`);
      // Ô đang có khung "khác Sheet": khung phủ cả ô và có chú thích riêng, nên ghi chú đứng tiếp ở đó.
      const diff = cell.querySelector('.sheet-diff');
      if (diff) diff.dataset.tip += `\nGhi chú: ${text}`;
    }
    place();
  }

  // Dưới ô Số container, thẳng mép trái; thiếu chỗ thì lên trên. Không che thanh bảng chuyến. Dòng cuộn khỏi màn thì khung dừng ở mép.
  function place() {
    const cell = open && cellOf(open.key);
    if (!cell) return;
    const at = cell.getBoundingClientRect(), { offsetWidth: width, offsetHeight: height } = open.box;
    const ceiling = Math.max(8, (root.querySelector('.trip-toolbar')?.getBoundingClientRect().bottom ?? 0) + 4), floor = innerHeight - height - 8;
    const top = at.bottom + 4 <= floor || at.top - height - 4 < ceiling ? at.bottom + 4 : at.top - height - 4;
    open.box.style.left = `${Math.max(8, Math.min(at.left, innerWidth - width - 8))}px`;
    open.box.style.top = `${Math.max(ceiling, Math.min(top, floor))}px`;
  }
  // `text`: chữ vừa gõ của lệnh bị từ chối, mở lại để không phải gõ lại.
  function openNote(key, text = null) {
    const row = rowOf(key);
    if (!row) return;
    close(false);
    const before = row.row_note?.text ?? '', box = document.createElement('div');
    box.className = 'note-box';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', `Ghi chú ${nameOf(row)}`);
    box.innerHTML = `<textarea maxlength="500" rows="3" aria-label="Ghi chú ${escape(nameOf(row))}" placeholder="Ghi chú cho chuyến này"></textarea>`
      + `<p class="note-error" role="alert" hidden></p><div class="note-foot"><span>${escape(before ? signed(row.row_note) : '')}</span>`
      + `${before ? '<button type="button" class="note-clear cn-btn is-quiet">Xóa</button>' : ''}<button type="button" class="note-save cn-btn is-primary">Ghi</button></div>`;
    const input = box.querySelector('textarea');
    input.value = text ?? before;
    open = { key, box, before, since: performance.now(), back: markOf(document.activeElement) };
    box.addEventListener('keydown', api.tracked(async event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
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
  // back: trả tiêu điểm về chỗ đã mở khung (không trả khi người dùng vừa bấm sang chỗ khác).
  function close(back) {
    if (!open) return;
    const { box, back: mark, key } = open;
    open = null;
    box.remove();
    if (back) (findMark(mark) ?? cellOf(key))?.focus({ preventScroll: true });
  }
  async function save(typed, back) {
    const { key, before, box } = open, note = typed.trim();
    if (note === before) { close(back); return; }
    const [kind, id] = key.split(':'), fields = { target: { [kind === 'trip' ? 'trip_id' : 'legacy_row_id']: Number(id) }, note };
    let done;
    try { done = api.quick('rowNote', fields, { patch: data => model.patchLedger(data, 'rowNote', fields), label: `ghi chú của ${nameOf(rowOf(key))}` }); }
    catch (error) {
      const line = box.querySelector('.note-error');
      line.textContent = error.message;
      line.hidden = false;
      place();
      return;
    }
    close(back);
    const outcome = await done;
    // Băng đầu sổ đã nói vì sao chưa lưu; mở lại đúng chữ vừa gõ, trừ khi người dùng đang gõ ghi chú khác.
    if (outcome?.status !== 'saved' && !open) openNote(key, note);
  }

  root.addEventListener('keydown', event => {
    if (event.key !== 'F2' || !event.shiftKey || event.target.matches('input,select,textarea')) return;
    const row = event.target.closest('tr[data-row]')?.dataset.row, key = row?.replace('-', ':');
    if (!key || !rowOf(key)) return;
    event.preventDefault();
    openNote(key);
  });
  // Bấm ra ngoài: có sửa thì ghi, như ghi chú của Excel. Cú bấm đã mở khung (mục trong menu) đi tới đây sau khi khung mở nên bỏ qua theo giờ.
  document.addEventListener('click', api.tracked(async event => {
    if (open && event.timeStamp >= open.since && !open.box.contains(event.target)) await save(open.box.querySelector('textarea').value, false);
  }));
  document.addEventListener('scroll', place, { capture: true, passive: true });
  window.addEventListener?.('resize', place);
  ctx.busyChecks.push(() => open !== null);
  Object.assign(ctx, { noteItem, noteAfterRender });
};
