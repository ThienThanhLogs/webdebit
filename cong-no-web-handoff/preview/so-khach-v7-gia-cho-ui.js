/* Sổ khách V7 bản live — đơn giá lạ chờ ở ô (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md).
 * Giá lạ không gửi đi: ô hiện "800.000 ?", con trỏ đi tiếp như vừa lưu, nên giá gõ sau vẫn vào đúng chuyến. Con trỏ tới ô đó thì câu hỏi mở cạnh ô
 * (so-khach-v7-hoi-gia.js), tiêu điểm ở lại ô. Chỉ "Vẫn ghi", hay gõ một giá thường, mới ghi vào sổ.
 * Số gõ ở chỗ sổ không nhận được (sau chuyến cuối, ô giá chỉ đọc, phụ phí của dòng sổ gốc chưa có giá) nêu ở dòng tổng, không mất im lặng.
 * Số chờ chỉ ở trong tab này: chưa phải lệnh, không vào tổng nào. Thế nào là lạ: so-khach-v7-gia-la.js; con trỏ đi đâu: so-khach-v7-con-tro.js.
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).held = ctx => {
  'use strict';
  const { root, api, escape, fmt, monthKey, columns, showNotice } = ctx;
  const Move = SoKhachV7ConTro, Rule = SoKhachV7GiaLa;
  const held = new Map();     // khóa dòng ("trip-11") → { value, name, html, label }; html, label: ô theo sổ, để trả lại khi bỏ số chờ
  let extra = [];             // số gõ ở chỗ sổ không nhận được: { month, row (null: sau chuyến cuối), col, value }
  let typing = null;          // số đang gõ dở ở một chỗ như vậy
  let cursor = Move.start();  // con trỏ đang ở đâu và chỗ về
  let ask = null;             // câu hỏi đang mở: { key, now: giá của sổ lúc hỏi, said: lời hỏi, close, focusYes }
  let drawing = false;        // đang vẽ lại cả sổ: tiêu điểm đổi lúc này không phải do người dùng
  let gesture = 'on', moving = null, left = null;   // phím hay chuột gần nhất; trang đang tự đưa con trỏ; ô vừa rời còn số gõ dở
  let press = 0, opened = 0;  // cú bấm chuột thứ mấy, và cú nào vừa mở câu hỏi
  const typed = new WeakSet();   // các ô gõ đã có phím gõ thật

  const find = (data, key) => {
    const [kind, id] = String(key).split('-'), row = (kind === 'trip' ? data?.trips : data?.legacy_rows)?.find(item => String(item.id) === id);
    return row ? { kind, id, row, now: kind === 'trip' ? row : row.current ?? {} } : null;
  };
  // Ô giá này gõ được không: cùng điều kiện với webTripRow, legacyTripRow (so-khach-v7-trips-ui.js).
  const takesPrice = item => Boolean(item) && (item.kind === 'trip' ? !item.row.deleted && !['pending_review', 'rejected'].includes(item.row.status)
    : item.row.editable === true && Boolean(item.row.current) && !item.now.deleted);
  const priceOf = item => String(item?.now.unit_price_vnd ?? '');   // '' là sổ chưa có giá

  // ---- chỗ đứng ↔ ô trên màn ----
  const card = () => root.querySelector?.('.trip-card') ?? null;
  const shownMonth = () => card()?.closest('section')?.id.slice(6) ?? null;   // id "thang-2026-09"
  const todo = () => card()?.matches('.is-todo:not(.is-note)') === true;
  const rowAt = key => root.querySelector(`.trip-list tr[data-row="${CSS.escape(key)}"]`);
  const priceCell = key => rowAt(key)?.querySelector(':scope>td.unit-price') ?? null;
  const keyOf = cell => cell?.closest?.('.trip-list tr[data-row]')?.dataset.row ?? null;
  function placeOf(el) {
    const td = el?.closest?.('td'), month = td && root.contains(td) && !el.closest('button,a,label') ? td.closest('section')?.id.slice(6) : null;
    if (!month) return null;
    if (td.matches('.unit-total')) return { month, row: null, col: 'price' };
    const row = keyOf(td), part = el.closest('.route-cell [data-field]');
    if (!row) return null;
    const col = part ? `route/${part.dataset.field}` : columns.keys()[td.cellIndex] ?? '';
    return { month, row, col: col === 'unit_price_vnd' ? 'price' : col };
  }
  function cellAt({ month, row, col }) {
    if (month !== shownMonth()) return null;
    if (row === null) return col === 'price' ? root.querySelector('td.unit-total') : null;
    const tr = rowAt(row);
    return col.startsWith('route/') ? tr?.querySelector(`.route-cell [data-field="${col.slice(6)}"]`) ?? null
      : tr?.cells[columns.keys().indexOf(col === 'price' ? 'unit_price_vnd' : col)] ?? null;
  }
  const rows = () => {
    const missing = new Set(ctx.missingPrice(ctx.snapshot).map(item => item.key)), all = !card()?.matches('.is-todo');
    return [...root.querySelectorAll('.trip-list tr[data-row]')].map(tr => {
      const { row } = tr.dataset;
      return { row, shown: all || tr.matches('.todo-row'), empty: missing.has(row) && takesPrice(find(ctx.snapshot, row)), waiting: held.has(row), work: ctx.rowWork(tr) };
    });
  };
  // Enter ở ô này đưa con trỏ tới đâu. Hết hàng: cột giá xuống ô dừng ở dòng tổng, cột phí ra khỏi bảng, cột khác đứng yên.
  function next(from) {
    const to = Move.below(rows(), from, todo());
    return to.row === null && from.row !== null && from.col !== 'price' && !cellAt(from)?.matches('td.fee.own') ? from : to;
  }
  const after = from => (cellAt(from)?.querySelector('input') ? from : next(from));   // ô gõ sai nên còn mở thì chỗ đứng là chính ô đó
  const waits = place => place?.col === 'price' && held.has(place.row);
  const cursorHolds = row => Move.holds(cursor, shownMonth(), row);   // đang lọc thì chưa được ẩn hàng này (so-khach-v7-kieu-bang-ui.js)

  // Đưa con trỏ tới một chỗ; false khi trang không cho sang tháng đó (lý do đã báo), hay hàng đó không còn ở đấy.
  function go(place, how) {
    if (place.month !== shownMonth() && (!ctx.goMonth(place.month) || place.month !== shownMonth())) return false;
    const cell = cellAt(place);
    if (!cell && place.row !== null) return false;
    if (!cell) {   // qua hàng cuối của cột phí: không ô nào nhận phím, gõ theo đà không ghi đè chuyến cuối
      shut(); cursor = { ...Move.start(), at: place };
      if (root.contains(document.activeElement)) document.activeElement.blur();
      paintFoot(); return true;
    }
    if (place.row === null) card().classList.add('has-stop'); else if (card().matches('.is-todo')) cell.closest('tr').classList.add('todo-row');
    const target = cell.querySelector('input:not([readonly],[type="checkbox"])') ?? cell;
    if (target === cell && !cell.hasAttribute('tabindex')) cell.tabIndex = -1;
    target.scrollIntoView({ block: 'nearest', behavior: 'instant' });   // cuộn trước, cuộn xong ngay: tiêu điểm tới ô chờ là câu hỏi mở theo chỗ ô đang nằm
    moving = how; target.focus({ preventScroll: true }); moving = null;
    return true;
  }
  // Như trên; không tới được (chuyến vừa bị xóa, dời tháng) thì tới ô dừng: số gõ tiếp là của chuyến đó, không được vào chuyến khác.
  const goOrStop = place => { if (!go(place, 'on')) go({ month: shownMonth(), row: null, col: 'price' }, 'on'); };
  // Ghi xong bằng Enter, hay trả lời xong một giá chờ: về chỗ đã rời nếu vừa quay lại, không thì xuống hàng dưới.
  function moveOn(from) {
    const to = next(from);
    goOrStop(Move.answered(cursor, to));
    return to;
  }
  function enterFrom(cell) {
    const from = placeOf(cell);
    if (!from) { cell?.focus(); return; }
    const to = moveOn(from);
    if (todo() && from.col === 'price' && from.row !== null && to.row === null && !rows().some(item => item.empty || item.waiting)) showNotice(`Đã đủ giá tháng ${Number(from.month.slice(-2))}.`);
  }
  // ↑ ↓: true khi có hàng để sang.
  function arrowFrom(cell, way) {
    const from = placeOf(cell), row = from && Move.step(rows(), from, way, todo());
    return row ? go({ ...from, row }, way === 'up' ? 'up' : 'on') : false;
  }

  // ---- số chờ ----
  const changed = () => { paintFoot(); ctx.paintSoon(); };
  function paint(key) {
    const cell = priceCell(key), { value } = held.get(key);
    if (!cell) return;
    cell.classList.add('price-held');   // chỉ thêm lớp, không thêm data-*: sổ tìm lại ô sau khi vẽ bằng data-* (markOf)
    cell.innerHTML = `${fmt(value)}<i class="odd-q" aria-hidden="true">?</i>`;
    cell.setAttribute('aria-label', `Đơn giá ${fmt(value)}, chưa ghi`);
  }
  const unmark = (cell, { label }) => { cell.classList.remove('price-held'); if (label === null) cell.removeAttribute('aria-label'); else cell.setAttribute('aria-label', label); };
  // outside: số bị bỏ không phải do người đang đứng ở ô (vừa dán đè). Ô đó đang được gõ lại thì để yên phần đang gõ.
  function drop(key, outside = false) {
    const old = held.get(key), cell = priceCell(key);
    if (!old) return;
    held.delete(key);
    if (cell && !(outside && cell.querySelector('input'))) cell.innerHTML = old.html;
    if (cell) unmark(cell, old);
    changed();
  }
  // Ô giá vừa gõ xong. true: không có gì để gửi (thành số chờ, hay bỏ số chờ); false: giá thường, nơi gọi gửi như mọi giá. value: chuỗi số hay null.
  function keepPrice(cell, value, original) {
    const key = keyOf(cell), item = find(ctx.snapshot, key), old = held.get(key), same = String(value ?? '') === priceOf(item);
    if (old && (value === null || same)) { drop(key); return true; }
    if (!item || value === null || !Rule.oddAt(ctx.snapshot, item.kind, item.id, value)) return false;
    if (same) { cell.innerHTML = original; return true; }
    held.set(key, { value: String(value), name: item.now.container, html: old?.html ?? original, label: old ? old.label : cell.getAttribute('aria-label') });
    placed(value, true); paint(key); changed();
    return true;
  }
  // Số vừa vào một chuyến thì rời câu ở dòng tổng.
  function placed(value, price) {
    const at = value === null ? -1 : extra.findIndex(item => (item.col === 'price') === price && item.value === String(value));
    if (at >= 0) extra.splice(at, 1);
    return at >= 0;
  }
  function priceSaved(cell, value) {
    const key = keyOf(cell), old = held.get(key), gone = placed(value, true);
    if (old) { held.delete(key); unmark(cell, old); }
    if (old || gone) changed();
  }
  const numberPlaced = value => { if (placed(value, false)) paintFoot(); };   // phụ phí (so-khach-v7-fee-ui.js)

  // ---- câu hỏi ----
  function open(key) {
    shut();
    const cell = priceCell(key), { value } = held.get(key), item = find(ctx.snapshot, key), now = priceOf(item);
    const text = Rule.question(value, Rule.oddAt(ctx.snapshot, item.kind, item.id, value)), more = now ? `Sổ đang có ${fmt(now)} đ` : '';
    cell.setAttribute('aria-description', [text, more, 'Enter để sửa, mũi tên phải rồi Enter để vẫn ghi.'].filter(Boolean).join(' '));
    ask = { key, now, said: `${text} ${more}`, ...window.SoKhachV7AskPrice.beside(cell, { root, text, more, fix: () => { cell.focus({ preventScroll: true }); cell.click(); }, agree: accept }) };
  }
  function shut() {
    if (!ask) return;
    const { key, close } = ask;
    ask = null; close();
    priceCell(key)?.removeAttribute('aria-description');
  }
  function accept() {
    const { key, now } = ask, { value } = held.get(key), cell = priceCell(key);
    const askAgain = () => { priceCell(key)?.focus({ preventScroll: true }); if (held.has(key) && ask?.key !== key) open(key); };
    // Giá trong sổ vừa đổi mà câu hỏi chưa kịp nói: hỏi lại với số mới.
    if (priceOf(find(ctx.snapshot, key)) !== now) { shut(); askAgain(); return; }
    shut();
    if (!ctx.writePrice(cell, value)) askAgain(); else moveOn(placeOf(cell));
  }
  // Cú bấm vừa đưa con trỏ tới ô chờ chỉ mở câu hỏi; bấm nữa mới là sửa số.
  function heldClick(event, cell) {
    if (event.detail === 0 || opened !== press || !cell.matches('.price-held')) return false;
    opened = 0;
    return true;
  }

  // ---- dòng tổng: câu "Hết chuyến…" và nút đếm ----
  const LIMIT = 3;   // nêu từng ấy số, còn lại đếm; rê chuột đọc đủ
  function sentence(list) {
    const told = list.map(({ row, value }) => {
      const number = row && rowAt(row)?.cells[0].textContent.match(/\d+/)?.[0];
      return `${/\d/.test(value) ? fmt(value) : value}${number ? ` (dòng ${number})` : ''}`;
    });
    const why = list.some(item => item.row === null) ? 'Hết chuyến · ' : '', start = why ? 'chưa ghi' : 'Chưa ghi';
    return { why, text: `${start} ${told.slice(0, LIMIT).join(', ')}${told.length > LIMIT ? ` và ${told.length - LIMIT} số khác` : ''}`, full: `${why}${start} ${told.join(', ')}` };
  }
  // Ô chữ chật thì bỏ "Hết chuyến ·" trước, rồi nút đếm; con số giữ tới cùng. Đo chữ thật: phông của máy, cỡ chữ và số dài ngắn mỗi lúc mỗi khác.
  const fit = typeof ResizeObserver === 'function' ? new ResizeObserver(([{ target }]) => {
    const said = target.querySelector('.odd-extra'), words = document.createRange();
    target.classList.remove('no-why', 'no-count');
    if (!said) return;
    words.selectNodeContents(said);
    for (const name of ['no-why', 'no-count']) if (words.getBoundingClientRect().width > said.getBoundingClientRect().width + 0.1) target.classList.add(name);
  }) : null;
  function paintFoot() {
    const box = card(), note = box?.querySelector('.subtotal-note');
    if (!note) return;
    const month = shownMonth(), list = [...extra, ...typing ? [typing] : []].filter(item => item.month === month), said = list.length ? sentence(list) : null;
    const html = `${said ? `<span class="odd-extra" role="status" title="${escape(said.full)}">${said.why && `<span class="odd-why">${said.why}</span>`}${escape(said.text)}</span>` : ''}${held.size ? `<button type="button" class="odd-count">${held.size} giá chưa ghi</button>` : ''}`;
    const old = note.querySelector('.odd-end');
    if ((old?.source ?? '') !== html) {   // không đổi thì để yên: nút đang được chọn không mất tiêu điểm
      old?.remove(); fit?.disconnect();
      if (html) { note.insertAdjacentHTML('beforeend', `<span class="odd-end">${html}</span>`); note.lastElementChild.source = html; fit?.observe(note.lastElementChild); }
    }
    // Đang lọc thì dòng tổng ẩn; có chuyện để nói, hay con trỏ đứng ở ô dừng, thì hiện riêng phần đó (CSS).
    box.classList.toggle('has-stop', html !== '' || cursor.at?.row === null && cursor.at.col === 'price' && cursor.at.month === month);
  }
  // Rời chỗ sổ không nhận: số gõ ở đó thành một mục của câu.
  function done() {
    if (typing && /\d/.test(typing.value)) extra.push({ ...typing, value: typing.value.replace(/^(-?)0+(?=\d)/, '$1') });
    typing = null;
  }
  // Esc: đọc xong câu ở dòng tổng thì bỏ. true khi có câu để bỏ.
  function clearStop() {
    const month = shownMonth(), some = extra.some(item => item.month === month);
    if (some) { extra = extra.filter(item => item.month !== month); paintFoot(); }
    return some;
  }

  // ---- quanh một lần vẽ lại cả sổ ----
  function heldDraw(data, draw) {
    const again = ask?.key ?? null, said = ask?.said, agreeing = Boolean(again && document.activeElement?.closest?.('.price-ask'));
    let lost = false;
    drawing = true;
    try {
      if (agreeing) priceCell(again)?.focus({ preventScroll: true });   // sổ nhớ chỗ đứng theo ô
      shut();
      for (const [key, { value, name }] of [...held]) {
        const item = find(data, key), [kind, id] = key.split('-');
        if (takesPrice(item)) { if (priceOf(item) === value) held.delete(key); continue; }
        held.delete(key); lost = true;
        const [action, fields] = kind === 'trip' ? ['price', { trip_id: Number(id) }] : ['legacyEdit', { legacy_row_id: Number(id), field: 'unit_price_vnd' }];
        api.lostCell(action, fields, `đơn giá "${fmt(value)}" của ${name ? `chuyến ${name}` : 'dòng phí lẻ'}`, 'dòng này không còn sửa được trong sổ.');
      }
      draw();
    } finally { drawing = false; }
    if (lost) showNotice('');
    if (!again || !held.has(again) || document.activeElement !== priceCell(again)) return;
    open(again);
    // Đang đứng ở "Vẫn ghi" mà lệnh trước vừa ghi xong nên sổ vẽ lại: câu hỏi y nguyên thì đứng yên đó, Enter kế tiếp vẫn là trả lời nó. Câu hỏi đổi (người
    // khác vừa sửa giá này, giá mốc đổi) thì ở lại ô: Enter không được đồng ý với một câu chưa đọc.
    if (agreeing && ask.said === said) ask.focusYes();
  }
  // Sau khi vẽ xong các ô, trước khi đếm việc và trả tiêu điểm.
  function heldAfterRender() {
    if (typeof root.querySelectorAll !== 'function') return;
    for (const [key, item] of held) {
      const cell = priceCell(key);
      if (cell && !cell.querySelector('input')) { item.html = cell.innerHTML; item.label = cell.getAttribute('aria-label'); paint(key); }
    }
    paintFoot();
  }

  // ---- phím và chuột ----
  // Trước khi tiêu điểm đổi: người dùng đang quay lại (chuột, Shift+Tab), đi lên (↑) hay đi xuôi, và ô sắp rời có số gõ dở không.
  function begin(how) {
    const at = document.activeElement;
    gesture = how;
    left = at?.matches?.('input') && (typed.has(at) || at.value !== at.defaultValue) ? placeOf(at) : null;
    if ((!at || at === document.body) && cursor.at?.row !== null) cursor = Move.start();   // không đứng ở đâu; trừ khi vừa ra khỏi hàng cuối
  }
  function arrived(event) {
    if (drawing) return;
    const el = event.target, from = left;
    left = null;
    if (el.closest?.('.price-ask,.odd-count')) { if (from) cursor = { ...cursor, at: after(from) }; return; }   // chưa phải một chỗ đứng khác
    const to = placeOf(el), editing = el.matches?.('input') === true;
    if (to && Move.same(to, cursor.at)) { if (editing) shut(); else if (waits(to) && ask?.key !== to.row) open(to.row); return; }
    shut(); done();
    cursor = to ? Move.arrive(cursor, to, moving ?? gesture, { waiting: waits(to), left: from ? after(from) : undefined }) : Move.start();
    if (waits(to) && !editing) { opened = press; open(to.row); }
    paintFoot();
  }
  // Ô giá đang chờ: → tới "Vẫn ghi", Esc đóng câu hỏi (số vẫn chờ), Delete hay Backspace bỏ số chờ (giá trong sổ không đổi).
  function heldKeys(event) {
    const cell = event.target, key = keyOf(cell);
    if (!cell.matches?.('td.price-held') || !held.has(key) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'ArrowRight' && !event.shiftKey) { if (!ask) open(key); ask.focusYes(); }
    else if (event.key === 'Escape' && ask) { shut(); if (cursor.back) goOrStop(cursor.back); }
    else if (event.key === 'Delete' || event.key === 'Backspace') { shut(); drop(key); }
    else return;
    event.preventDefault(); event.stopImmediatePropagation();
  }
  // Chỗ sổ không nhận được số: vẫn nghe phím số để nói ra ở dòng tổng.
  const DEAF = 'td.unit-total,td.unit-price:not(.editable,.info-edit),td.fee.own:not(.fee-edit)';
  function deafKeys(event) {
    const cell = event.target;
    if (!cell.matches?.(DEAF) || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    const at = placeOf(cell), value = typing?.value ?? '';
    if (!at) return;
    if (/^[0-9]$/.test(event.key)) typing = { ...at, value: value + event.key };
    else if (event.key === '-' && !value && cell.matches('.fee')) typing = { ...at, value: '-' };
    else if (event.key === 'Backspace' && value) typing = value.length > 1 ? { ...at, value: value.slice(0, -1) } : null;
    else if (event.key === 'Escape' && value) typing = null;
    else if (event.key === 'Enter') { done(); enterFrom(cell); }
    else if (!value || !/^[.,\s]$/.test(event.key)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    paintFoot();
  }
  // Nút đếm: giá chờ đầu tiên của tháng đang xem, đang đứng ở một giá chờ thì giá kế tiếp; tháng này không có thì sang tháng có.
  function countClick(event) {
    if (!event.target.closest?.('.odd-count')) return;
    const list = () => rows().filter(item => item.waiting).map(item => item.row);
    let shown = list();
    if (!shown.length) {
      const [month] = heldPrices(ctx.snapshot).map(item => item.month).sort();
      if (!month || !ctx.goMonth(month)) return;
      shown = list();
    }
    if (shown.length) go({ month: shownMonth(), row: shown[((waits(cursor.at) ? shown.indexOf(cursor.at.row) : -1) + 1) % shown.length], col: 'price' }, 'back');
  }
  if (typeof root.querySelectorAll === 'function') {
    document.addEventListener('pointerdown', () => { press += 1; begin('back'); }, true);
    document.addEventListener('keydown', event => begin(event.key === 'ArrowUp' ? 'up' : event.key === 'Tab' && event.shiftKey ? 'back' : 'on'), true);
    document.addEventListener('input', event => typed.add(event.target), true);
    document.addEventListener('focusin', arrived);
    document.addEventListener('focusout', () => { if (!drawing) setTimeout(() => {
      if (document.activeElement !== document.body) return;
      shut(); done();
      if (cursor.at?.row !== null) cursor = Move.start();   // bấm ra ngoài: không đứng ở đâu nữa
      paintFoot();
    }); });
    root.addEventListener('keydown', heldKeys, true);
    root.addEventListener('keydown', deafKeys, true);
    root.addEventListener('click', countClick);
  }

  // ---- cho phần khác ----
  const heldPrices = data => [...held].flatMap(([key, { value }]) => { const item = find(data, key); return item ? [{ key, month: monthKey(item.row.month), value }] : []; });
  const heldValue = cell => held.get(keyOf(cell))?.value ?? null;
  const heldText = cell => priceOf(find(ctx.snapshot, keyOf(cell)));   // chép: số của sổ, liền không dấu chấm
  const dropHeld = keys => keys.forEach(key => drop(key, true));
  ctx.leaveChecks.push(() => held.size > 0 || extra.length > 0 || typing !== null);
  Object.assign(ctx, { keepPrice, priceSaved, numberPlaced, dropHeld, heldValue, heldClick, heldPrices, heldText, cursorHolds, enterFrom, arrowFrom, clearStop, heldDraw, heldAfterRender });
};
