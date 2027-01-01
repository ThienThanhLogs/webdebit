/* Sổ khách V7 bản live — đơn giá lạ chờ ở ô (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md).
 * Giá lạ không gửi đi: ô hiện "800.000 ?", con trỏ đi tiếp như vừa lưu, nên giá gõ sau vẫn vào đúng chuyến. Con trỏ tới ô đó thì câu hỏi mở cạnh ô
 * (so-khach-v7-hoi-gia.js), tiêu điểm ở lại ô. Chỉ "Vẫn ghi", hay gõ một giá thường, mới ghi vào sổ.
 * Số gõ ở chỗ sổ không nhận được (sau chuyến cuối, ô giá chỉ đọc, phụ phí của dòng sổ gốc chưa có giá) nêu ở dòng tổng, không mất im lặng. Hàng đó mà
 * giấy có thể không có (chuyến chờ kiểm, đã loại, dòng phí lẻ) thì con trỏ dừng luôn: không biết các số sau là của chuyến nào.
 * Phụ phí chờ xóa, phụ phí chưa ghi (so-khach-v7-phi-cho-ui.js) dùng chung câu hỏi cạnh ô, nút đếm và chỗ con trỏ về sau khi trả lời ở đây.
 * Số chờ chỉ ở trong tab này: chưa phải lệnh, không vào tổng nào. Thế nào là lạ: so-khach-v7-gia-la.js; con trỏ đi đâu: so-khach-v7-con-tro.js.
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).held = ctx => {
  'use strict';
  const { root, api, model, escape, fmt, monthKey, columns, showNotice, nhapLoi } = ctx;
  const Move = SoKhachV7ConTro, Rule = SoKhachV7GiaLa;
  const held = new Map();     // khóa dòng ("trip-11") → { value, name, html, label }; html, label: ô theo sổ, để trả lại khi bỏ số chờ
  let extra = [];             // số gõ ở chỗ sổ không nhận được: { month, row (null: ở ô dừng), col, value, end (ở ô dừng vì hết chuyến) }
  let typing = null;          // số đang gõ dở ở một chỗ như vậy
  let pasted = [];            // số vừa dán mà sổ chưa có: { key, value, fee: loại phụ phí, null là đơn giá; old, told: giá chờ ở ô đó và các số đã nêu từ trước }
  let going = [], writing = false;   // các số của lượt dán còn trên đường vào sổ; writing: đang ghi (mất mạng, chờ Thử lại thì hỏi api.progress)
  let halt = { col: 'price', end: true };   // con trỏ tới ô dừng từ cột nào, vì hết chuyến hay dừng giữa chừng
  let cursor = Move.start();  // con trỏ đang ở đâu và chỗ đang gõ dở
  let ask = null;             // câu hỏi đang mở: { place, now: giá của sổ lúc hỏi, said: lời hỏi, was: lời tả cũ của ô (ghi chú), close, focusYes }
  let drawing = false;        // đang vẽ lại cả sổ: tiêu điểm đổi lúc này không phải do người dùng
  let gesture = 'back', moving = null, left = null;   // Tab ('on'), ⇧Tab ('up') hay phím khác, chuột; trang đang tự đưa con trỏ (Enter, ↑ ↓); ô sắp rời vừa được gõ một số
  let press = 0, opened = 0;  // cú bấm chuột thứ mấy, và cú nào vừa mở câu hỏi
  const typed = new WeakSet();   // các ô nhập đã được gõ thật; Ctrl+Z về lại như lúc mở thì coi như chưa gõ

  const find = (data, key) => {
    const [kind, id] = String(key).split('-'), row = (kind === 'trip' ? data?.trips : data?.legacy_rows)?.find(item => String(item.id) === id);
    return row ? { kind, id, row, now: kind === 'trip' ? row : row.current ?? {} } : null;
  };
  // Ô giá này gõ được không: cùng điều kiện với webTripRow, legacyTripRow (so-khach-v7-trips-ui.js).
  const takesPrice = item => Boolean(item) && (item.kind === 'trip' ? !item.row.deleted && !['pending_review', 'rejected'].includes(item.row.status)
    : item.row.editable === true && Boolean(item.row.current) && !item.now.deleted);
  const priceOf = item => String(item?.now.unit_price_vnd ?? '');   // '' là sổ chưa có giá
  // Dòng không còn nhận đơn giá mà còn số chưa ghi: nêu số đó ở "Chưa lưu". Đường cũ và đường nhập mới cùng gọi.
  function matGia(key, value, name) {
    const [kind, id] = key.split('-');
    const [action, fields] = kind === 'trip' ? ['price', { trip_id: Number(id) }] : ['legacyEdit', { legacy_row_id: Number(id), field: 'unit_price_vnd' }];
    api.lostCell(action, fields, `đơn giá "${fmt(value)}" của ${name ? `chuyến ${name}` : 'dòng phí lẻ'}`, 'dòng này không còn sửa được trong sổ.');
  }
  // Sổ đã có đúng số đó ở ô ấy. fee: loại phụ phí, "domestic" là Nội địa; null là Đơn giá.
  const has = (item, fee, value) => Boolean(item) && (fee === null ? priceOf(item) : String(model.feeOf(item.row, fee) ?? '')) === value;
  // Hàng mà tờ giấy có thể không có: chuyến chờ kiểm (nghi trùng), đã loại, hay người khác vừa xóa mà màn chưa kịp vẽ.
  const isDoubt = item => !item || (item.kind === 'trip' ? !takesPrice(item) : item.now.deleted === true);
  // Dòng phí lẻ: không container, không đơn giá, mà cũng không phải chuyến thiếu giá.
  const isLoose = item => Boolean(item) && !item.now.container && priceOf(item) === '' && (item.kind === 'trip' ? item.row.is_fee_only === true : !model.legacyPriceMissing(item.row));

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
      const { row } = tr.dataset, item = find(ctx.snapshot, row);
      // Vừa được duyệt mà màn chưa vẽ lại: ô giá còn chỉ đọc nên số gõ ở đó chưa vào sổ, vẫn là hàng chưa chắc.
      const doubt = isDoubt(item) || item.kind === 'trip' && !tr.querySelector(':scope>td.unit-price.editable');
      const empty = doubt ? priceOf(item) === '' : missing.has(row) && takesPrice(item);
      return { row, shown: all || tr.matches('.todo-row'), empty, gone: !item || Boolean(item.now.deleted), takes: takesPrice(item),owes: empty && takesPrice(item), work: ctx.rowWork(tr),   // takes: sổ còn nhận đơn giá; owes: còn nợ một đơn giá, kể cả dòng màn chưa kịp vẽ
        waiting: held.has(row) || coming({ row, col: 'price' }),
        doubt, loose: isLoose(item) };
    });
  };
  // Enter ở ô này đưa con trỏ tới đâu. Hết hàng: cột giá xuống ô dừng ở dòng tổng, cột phí ra khỏi bảng, cột khác đứng yên.
  function next(from) {
    const to = Move.below(rows(), from, todo());
    return to.row === null && from.row !== null && from.col !== 'price' && !cellAt(from)?.matches('td.fee.own') ? from : to;
  }
  const stopOf = month => ({ month, row: null, col: 'price' });
  const unsure = from => Move.unsure(cursor, rows(), from);
  // Như trên, cùng lý do dừng. given: vừa gõ một số ở ô này; không chắc giấy có hàng này thì tới ô dừng (Move.unsure).
  function onward(from, given) {
    const to = next(from), cut = given && unsure(from);
    if (from.row !== null && (cut || to.row === null)) halt = { col: from.col, end: to.row === null };
    return cut ? stopOf(from.month) : to;
  }
  const after = from => (cellAt(from)?.querySelector('input') ? from : onward(from, true));   // ô gõ sai nên còn mở thì chỗ đứng là chính ô đó
  const priceAt = key => ({ month: shownMonth(), row: key, col: 'price' });
  const waits = place => Boolean(place) && (place.col === 'price' ? held.has(place.row) : ctx.feeWaiting(cellAt(place)) !== null);
  // Ô vừa dán mà số còn trên đường vào sổ: màn chưa hiện số đó, nhưng giấy đã qua nó rồi.
  const feeOf = col => (col === 'price' ? null : col.startsWith('fee:') ? Number(col.slice(4)) : col);
  const coming = ({ row, col }) => (writing || api.progress() !== null) && going.some(item => item.key === row && item.fee === feeOf(col));
  // Ô giá thì hỏi bản sổ đang giữ, đã có cả số vừa gõ: chữ trong ô còn có nhãn "Thiếu giá", "booking 45 tr".
  function kindOf(place) {
    if (waits(place)) return 'waiting';
    if (coming(place)) return 'filled';
    if (place.row === null || place.col === 'price') return priceOf(find(ctx.snapshot, place.row)) ? 'filled' : 'blank';
    const cell = cellAt(place);
    return (cell?.querySelector('input')?.defaultValue ?? cell?.firstChild?.textContent ?? '').trim() ? 'filled' : 'blank';
  }
  // Bảng lúc này, cho luật con trỏ. Đọc các hàng là đọc cả sổ trên màn, nên chỉ đọc khi luật cần tới.
  const sheet = () => { let list = null; return { get rows() { return list ??= rows(); }, todo: todo(), kindOf }; };
  // Đang lọc thì chưa được ẩn hàng này (so-khach-v7-kieu-bang-ui.js).
  const cursorHolds = row => ctx.loiGiu?.(shownMonth(), row) || Move.holds(cursor, shownMonth(), row);

  // Con trỏ vừa tới một chỗ (null: ra khỏi bảng). from: ô vừa rời mới được gõ một số; rời nó không phải bằng Enter hay Tab thì tính như đã Enter trước.
  function stand(to, how, from) {
    const other = from && !(to && how === 'on');
    if (other) cursor = Move.arrive(cursor, after(from), 'on', sheet(), true);
    cursor = to ? Move.arrive(cursor, to, how, sheet(), Boolean(from) && !other) : Move.leave(cursor);
  }
  // Đưa con trỏ tới một chỗ; false khi trang không cho sang tháng đó (lý do đã báo), hay hàng đó không còn ở đấy.
  function go(place, how) {
    if (place.month !== shownMonth() && (!ctx.goMonth(place.month) || place.month !== shownMonth())) return false;
    const cell = cellAt(place);
    if (!cell && place.row !== null) return false;
    if (!cell) {   // qua hàng cuối của cột phí: không ô nào nhận phím, gõ theo đà không ghi đè chuyến cuối
      shut(); stand(place, 'on', left); left = null;
      if (root.contains(document.activeElement)) document.activeElement.blur();
      paintFoot(); return true;
    }
    if (place.row === null) card().classList.add('has-stop'); else if (card().matches('.is-todo')) cell.closest('tr').classList.add('todo-row');
    const target = cell.querySelector('input:not([readonly],[type="checkbox"])') ?? cell;   // ô còn mở vì gõ sai thì vào ô nhập
    if (target === cell && !cell.hasAttribute('tabindex')) cell.tabIndex = -1;
    target.scrollIntoView({ block: 'nearest', behavior: 'instant' });   // cuộn trước, cuộn xong ngay: tiêu điểm tới ô chờ là câu hỏi mở theo chỗ ô đang nằm
    moving = how; target.focus({ preventScroll: true }); moving = null;
    return true;
  }
  // Tới ô dừng giữa chừng: số gõ tiếp không biết là của chuyến nào, chỉ được nêu ra.
  function stop(col) { halt = { col, end: false }; go(stopOf(shownMonth()), 'on'); }
  // Không tới được chỗ đó (chuyến vừa bị xóa, dời tháng) thì tới ô dừng: số gõ tiếp là của chuyến đó, không được vào chuyến khác.
  const goOrStop = place => { if (!go(place, 'on')) stop(place.col); };
  // Các ô mà số kế tiếp trên giấy có thể vào: chỉ một thì tới đó, nhiều hơn là không chắc.
  const settle = spots => { if (spots.length > 1) stop('price'); else goOrStop(spots[0]); };
  // Ghi xong bằng Enter thì xuống hàng dưới; trả lời xong một giá chờ thì về chỗ đang gõ dở (Move.answered).
  function moveOn(from) {
    const why = halt, given = left !== null, to = onward(from, given), asked = cursor.kind === 'waiting';
    if (asked && Move.places(cursor).length) halt = why;   // về ô dừng đã đứng trước đó: lý do dừng vẫn là lý do cũ
    settle(asked ? Move.answered(cursor, sheet(), given) : [to]);
    return to;
  }
  function enterFrom(cell) {
    const from = placeOf(cell);
    if (!from) { cell?.focus(); return; }
    const to = moveOn(from);
    if (todo() && from.col === 'price' && from.row !== null && to.row === null && !rows().some(item => item.empty && takesPrice(find(ctx.snapshot, item.row)) || item.waiting)) showNotice(`Đã đủ giá tháng ${Number(from.month.slice(-2))}.`);
  }
  // ↑ ↓: true khi có hàng để sang.
  function arrowFrom(cell, way) {
    const from = placeOf(cell);
    if (!from) return false;
    if (way === 'up' && from.row === null && heldAtStop(from.month)) { done(); paintFoot(); return true; }
    if (left && way === 'down' && unsure(from)) { stop(from.col); return true; }
    const row = Move.step(rows(), from, way, todo());
    return row ? go({ ...from, row }, way) : false;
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
    if (!item || value === null || !isLoose(item) && !Rule.oddAt(ctx.snapshot, item.kind, item.id, value)) return false;
    if (same) { cell.innerHTML = original; return true; }
    held.set(key, { value: String(value), name: item.now.container, html: old?.html ?? original, label: old ? old.label : cell.getAttribute('aria-label') });
    placed(key, value, true); paint(key); changed();
    return true;
  }
  // Số vừa vào một chuyến thì rời câu ở dòng tổng: số gõ sau chuyến cuối thì chuyến nào nhận cũng được, số gõ ở một dòng thì chính dòng đó phải nhận.
  // Nhiều chuyến cùng một giá là chuyện thường: chuyến khác nhận số ấy thì chưa nói được gì về dòng này.
  // told: các số đã nêu trước lúc dán; số nêu sau đó mà trùng giá dán là một số khác.
  function placed(key, value, price, told = extra) {
    const at = value === null ? -1 : extra.findIndex(item => told.includes(item) && (item.col === 'price') === price && item.value === String(value) && (item.row ?? key) === key);
    if (at >= 0) extra.splice(at, 1);
    return at >= 0;
  }
  function priceSaved(cell, value) {
    const key = keyOf(cell), old = held.get(key), gone = placed(key, value, true);
    if (old) { held.delete(key); unmark(cell, old); }
    if (old || gone) changed();
  }
  const numberPlaced = (cell, value) => { if (placed(keyOf(cell), value, false)) paintFoot(); };   // phụ phí (so-khach-v7-fee-ui.js)

  // ---- câu hỏi ----
  function open(place) {
    shut();
    const cell = cellAt(place), asked = place.col === 'price' ? askPrice(cell, place.row) : askFee(cell);
    if (!asked) return;   // người khác vừa xóa chuyến hay khoản này, màn chưa kịp vẽ
    const { text, more, now, how } = asked, was = cell.getAttribute('aria-description');
    cell.setAttribute('aria-description', [text, more, how].filter(Boolean).join(' '));
    ask = { place, now, said: `${text} ${more}`, was, ...window.SoKhachV7AskPrice.beside(cell, { root, ...asked }) };
  }
  // Phụ phí đang chờ: Enter ở ô vẫn là mở ô để sửa, như mọi ô phí.
  function askFee(cell) {
    const { clear, amount } = ctx.feeWaiting(cell);
    const words = amount === null ? { no: 'Giữ lại', yes: 'Xóa', danger: true, how: 'Mũi tên phải rồi Enter để xóa.' }
      : { no: 'Giữ nguyên', yes: 'Đồng ý', how: 'Enter để sửa số, mũi tên phải rồi Enter để đồng ý.' };
    return clear && { text: clear.text, more: clear.more, ...words, fix: () => { shut(); ctx.feeUnhold(cell); goBack(cell); }, agree: acceptFee };
  }
  // Lời hỏi của một giá chờ ở dòng `key`; so-khach-v7-loi-dom.js dùng chung.
  function priceWords(key, value) {
    const item = find(ctx.snapshot, key), now = priceOf(item);
    if (!item) return null;
    const odd = Rule.oddAt(ctx.snapshot, item.kind, item.id, value), loose = isLoose(item);
    const text = loose && !odd ? `Giá ${fmt(value)} đ?` : Rule.question(value, odd), more = now ? `Sổ đang có ${fmt(now)} đ` : loose ? 'Dòng phí lẻ, không phải chuyến' : '';
    return { text, more, how: 'Enter để sửa, mũi tên phải rồi Enter để vẫn ghi.' };
  }
  const priceMustAsk = (key, value) => { const item = find(ctx.snapshot, key); return Boolean(item) && (isLoose(item) || Boolean(Rule.oddAt(ctx.snapshot, item.kind, item.id, value))); };
  function askPrice(cell, key) {
    const words = priceWords(key, held.get(key).value);
    return words && { ...words, now: priceOf(find(ctx.snapshot, key)), fix: () => { cell.focus({ preventScroll: true }); cell.click(); }, agree: accept };
  }
  function shut() {
    if (!ask) return;
    const { place, was, close } = ask, cell = cellAt(place);
    ask = null; close();
    if (was === null) cell?.removeAttribute('aria-description'); else cell?.setAttribute('aria-description', was);
  }
  function accept() {
    const { place, now } = ask, key = place.row, { value } = held.get(key), cell = priceCell(key), askAgain = () => reopen(place);
    // Giá trong sổ vừa đổi mà câu hỏi chưa kịp nói: hỏi lại với số mới.
    if (priceOf(find(ctx.snapshot, key)) !== now) { shut(); askAgain(); return; }
    shut();
    if (!ctx.writePrice(cell, value)) askAgain(); else moveOn(placeOf(cell));
  }
  const reopen = place => { cellAt(place)?.focus({ preventScroll: true }); if (waits(place) && !Move.same(ask?.place ?? null, place)) open(place); };
  function acceptFee() {
    const { place, said } = ask, cell = cellAt(place), { clear, same, amount } = ctx.feeWaiting(cell);
    shut();
    // Khoản vừa bị người khác đổi mà màn chưa kịp vẽ: không ghi đè số người dùng chưa thấy. Vẽ là ô thôi chờ, có câu báo.
    if (!same) { cell.focus({ preventScroll: true }); ctx.redraw(); return; }
    if (`${clear.text} ${clear.more}` !== said) { reopen(place); return; }   // Thành tiền sau lệnh này đã khác câu vừa đọc: hỏi lại
    try { clear.send(); } catch (problem) { showNotice(problem.message); reopen(place); return; }
    ctx.feeUnhold(cell); ctx.feeQueued(cell, amount);
    goBack(cell);
  }
  // Trả lời xong thì về chỗ đang gõ dở; không có chỗ nào thì đứng lại ở ô.
  function goBack(cell) {
    const spots = Move.places(cursor);
    if (spots.length) settle(spots); else cell.focus({ preventScroll: true });
  }
  // Cú bấm vừa đưa con trỏ tới ô chờ chỉ mở câu hỏi; bấm nữa mới là sửa số.
  function heldClick(event, cell) {
    if (event.detail === 0 || opened !== press || !cell.matches('.price-held,.fee-void,.fee-held')) return false;
    opened = 0;
    return true;
  }

  // ---- dòng tổng: câu "Hết chuyến…" và nút đếm ----
  const LIMIT = 8;   // nêu từng ấy số, còn lại đếm; rê chuột đọc đủ. Chỗ chật thì xuống dòng hai, rồi nêu ít hơn, chật nữa thì chỉ đếm (texts)
  function sentence(list) {
    const told = list.map(({ row, value }) => {
      const first = row && rowAt(row)?.cells[0].textContent, number = first?.match(/\d+/)?.[0];   // dòng phí lẻ không có số thứ tự
      return `${/\d/.test(value) ? fmt(value) : value}${first ? ` (dòng ${number ?? 'phí lẻ'})` : ''}`;
    });
    const why = list.some(item => item.row === null && item.end) ? 'Hết chuyến · ' : '', start = why ? 'chưa ghi' : 'Chưa ghi';
    const naming = some => `${start} ${told.slice(0, some).join(', ')}${told.length > some ? ` và ${told.length - some} số khác` : ''}`;
    const texts = Array.from({ length: LIMIT }, (_, at) => LIMIT - at).filter(some => some === LIMIT || some < told.length - 1).map(naming);
    return { why, texts: [...texts, told.length > 1 ? `${start} ${told.length} số` : texts[0].replace(/ \(.*/, '')], full: `${why}${start} ${told.join(', ')}` };
  }
  // Ô chữ chật thì bỏ "Hết chuyến ·" trước, rồi nút đếm, rồi nêu bớt số, sau cùng chỉ đếm (có một số thì giữ số đó, bỏ số dòng). Đo chữ thật: phông của máy, cỡ chữ và số dài ngắn mỗi lúc mỗi khác.
  const fit = typeof ResizeObserver === 'function' ? new ResizeObserver(([{ target }]) => {
    const said = target.querySelector('.odd-extra'), words = document.createRange();
    const cut = () => { const size = words.getBoundingClientRect(); return size.width > said.getBoundingClientRect().width + 0.1 || size.height > 40; };   // quá 40px là sang dòng ba
    target.classList.remove('no-why', 'no-count', 'two');
    if (!said) return;
    [said.lastChild.data] = target.texts;
    words.selectNodeContents(said);
    for (const name of ['no-why', 'no-count']) if (cut()) target.classList.add(name);
    // Bỏ chữ quanh rồi mà riêng các số vẫn không vừa: hai số trở lên thì xuống dòng hai trước khi bớt số, người chép giấy phải đọc được từng số.
    if (target.many && cut()) target.classList.add('two');
    for (const text of target.texts.slice(1)) if (cut()) said.lastChild.data = text;
  }) : null;
  function paintFoot() {
    if (nhapLoi) return;   // dòng tổng là của so-khach-v7-loi-dom.js
    const box = card(), note = box?.querySelector('.subtotal-note');
    if (!note) return;
    const month = shownMonth(), list = [...extra, ...typing ? [typing] : []].filter(item => item.month === month);
    const waits = ctx.feeWaits(), typedFees = waits.filter(item => item.amount !== null).length, voids = waits.reduce((sum, item) => sum + (item.amount === null ? item.count : 0), 0);
    const count = [held.size && `${held.size} giá chưa ghi`, typedFees && `${typedFees} phí chưa ghi`, voids && `${voids} khoản chờ xóa`].filter(Boolean).join(' · ');
    // Đang lọc thì dòng tổng ẩn; có chuyện để nói, hay con trỏ đứng ở ô dừng, thì hiện riêng phần đó (CSS).
    box.classList.toggle('has-stop', drawFoot(note, list, count) || cursor.at?.row === null && cursor.at.col === 'price' && cursor.at.month === month);
  }
  // Câu và nút đếm ở dòng tổng; so-khach-v7-loi-dom.js dùng chung. true khi có chuyện để nói.
  function drawFoot(note, list, count) {
    const said = list.length ? sentence(list) : null;
    const words = said ? `<span class="odd-extra" role="status" title="${escape(said.full)}">${said.why && `<span class="odd-why">${said.why}</span>`}${escape(said.texts[0])}</span>` : '';
    const now = words + count;
    let end = note.querySelector('.odd-end:not(.loi-cuoi)');
    if ((end?.source ?? '') !== now) {
      fit?.disconnect();
      if (!end) { note.insertAdjacentHTML('beforeend', '<span class="odd-end"></span>'); end = note.lastElementChild; }
      // Nút đếm giữ nguyên, chỉ đổi chữ ngay trong nút chữ của nó: bấm nút lúc còn số gõ dở thì số đếm đổi giữa lúc nhấn và nhả chuột, thay nút (hay
      // nút chữ) lúc đó là trình duyệt bỏ cú bấm.
      const button = end.querySelector('.odd-count');
      end.querySelector('.odd-extra')?.remove(); end.insertAdjacentHTML('afterbegin', words);
      if (button && count) button.firstChild.data = count; else button?.remove();
      if (!button && count) end.insertAdjacentHTML('beforeend', `<button type="button" class="odd-count">${count}</button>`);
      end.source = now; end.texts = said?.texts; end.many = list.length > 1;
      if (now) fit?.observe(end); else end.remove();
    }
    return now !== '';
  }
  // Rời chỗ sổ không nhận: số gõ ở đó thành một mục của câu.
  function done() {
    if (typing && /\d/.test(typing.value)) extra.push({ ...typing, value: typing.value.replace(/^(-?)0+(?=\d)/, '$1') });
    typing = null;
  }
  // Esc: đọc xong câu ở dòng tổng thì bỏ. true khi có câu để bỏ. Ở ô dừng thì từ đây ↑ đi được (heldAtStop).
  function clearStop() {
    const month = shownMonth(), some = extra.some(item => item.month === month);
    if (cursor.at?.row === null) cursor = { ...cursor, chosen: true };
    if (some) { extra = extra.filter(item => item.month !== month); paintFoot(); }
    return some;
  }

  // ---- quanh một lần vẽ lại cả sổ ----
  function heldDraw(data, draw) {
    const again = ask?.place ?? null, said = ask?.said, agreeing = Boolean(again && document.activeElement?.closest?.('.price-ask'));
    const month = shownMonth(), at = agreeing || Move.same(placeOf(document.activeElement), cursor.at) ? cursor.at : null;   // ô người dùng đang đứng
    let lost = false;
    drawing = true;
    try {
      if (agreeing) cellAt(again)?.focus({ preventScroll: true });   // sổ nhớ chỗ đứng theo ô
      shut();
      for (const key of landed(data)) held.delete(key);
      for (const [key, { value, name }] of [...held]) {
        const item = find(data, key);
        if (takesPrice(item)) { if (priceOf(item) === value) held.delete(key); continue; }
        held.delete(key); lost = true;
        matGia(key, value, name);
      }
      // Số nêu ở dòng tổng kèm số dòng mà nay sổ đã có đúng số đó ở ô ấy (người khác vừa ghi): thôi nói "chưa ghi".
      extra = extra.filter(({ row, col, value }) => !row || !has(find(data, row), feeOf(col), value));
      draw();
    } finally { drawing = false; }
    if (lost) showNotice('');
    ctx.tellLostWaits();
    // Sổ không trả con trỏ về đúng ô đang đứng được (chuyến vừa thành chờ kiểm nên ô giá chỉ đọc, bộ lọc vừa ẩn hàng đó, bảng vừa thêm cột): tự về ô đó. Hàng
    // đó mất rồi (bị xóa, dời tháng) thì tới ô dừng: số gõ tiếp là của nó, không được vào chuyến khác.
    if (at && shownMonth() === month && !cellAt(at)?.contains(document.activeElement)) { goOrStop(at); return; }
    if (!waits(again) || document.activeElement !== cellAt(again)) return;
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
      if (cell) { item.html = cell.innerHTML; item.label = cell.getAttribute('aria-label'); paint(key); }
    }
    ctx.feeWaitAfterRender();
    paintFoot();
  }

  // ---- phím và chuột ----
  // Trước khi tiêu điểm đổi: người dùng đi tiếp (Tab) hay sang chỗ khác, và ô sắp rời có vừa được gõ một số không. Enter và ↑ ↓ thì trang tự đưa
  // con trỏ đi (go).
  // Xóa trắng ô, Ctrl+Z về như cũ, hay Esc, thì không tính. Gõ lại đúng số ô đang có, đang chờ hay booking gợi ý, hay Enter ở giá gợi ý, thì có. Sửa một ô chữ không
  // phải là gõ một số: sửa xong nơi đến thì chỗ đang gõ dở vẫn chắc.
  function begin(how, key = '') {
    outside();
    const at = document.activeElement, box = at?.matches?.('input'), place = box || typing ? placeOf(at) : null;
    const given = typing ? /\d/.test(typing.value) : box && at.value.trim() !== '' && (at.value !== at.defaultValue
      || place?.col === 'price' && (typed.has(at) || key === 'Enter' && kindOf(place) === 'blank'));
    gesture = how;
    left = given && key !== 'Escape' && place && Move.direct(place) ? place : null;
  }
  // Vừa bấm ra ngoài bảng: con trỏ không ở ô nào nữa, số gõ dở tính như đã Enter. Xem lại ở phím hay cú bấm kế tiếp vì ô vừa lưu thay luôn ô nhập,
  // trình duyệt không báo rời ô ấy.
  function outside() {
    if (document.activeElement && document.activeElement !== document.body) return;
    stand(null, 'back', left);
    left = null;
  }
  function arrived(event) {
    if (drawing) return;
    const el = event.target, from = left;
    left = null;
    // Ghi chú, menu hay khung phụ phí của ô đang đứng: đóng lại là về ô đó, nên con trỏ vẫn tính là ở đấy. Đang lọc mà hàng vừa xong việc bị ẩn lúc hộp còn mở thì
    // không về được, số gõ tiếp mất.
    const box = el.closest?.('.note-box,.cn-menu,.fee-drawer');
    if (box) shut();
    // Chưa phải một chỗ đứng khác, nhưng số đang gõ dở thì xong rồi: để dở là sổ hoãn vẽ, nút đếm không sang được tháng khác.
    if (box || el.closest?.('.price-ask,.odd-count')) { done(); if (from) stand(null, 'back', from); return; }
    // Tab sau khi gõ theo đà một số ở hàng mà giấy có thể không có: cũng dừng như Enter, phụ phí gõ tiếp không vào hàng đó.
    if (from && moving === null && gesture === 'on' && unsure(from)) { left = from; stop(from.col); return; }
    const to = placeOf(el), editing = el.matches?.('input') === true;
    if (to && Move.same(to, cursor.at)) {
      if (editing) { shut(); return; }
      if (from) stand(to, moving ?? gesture, from);   // ⇧Tab hay bấm vào mép ô đang mở: số vừa gõ đã xong mà con trỏ còn ở chính ô đó
      if (waits(to) && !Move.same(ask?.place ?? null, to)) open(to);
      return;
    }
    shut(); done();
    stand(to, moving ?? gesture, from);
    if (to?.row === null && moving === null) halt = { col: 'price', end: false };   // tự bấm vào ô dừng: chưa chắc đã hết chuyến, và số gõ tiếp là giá
    if (waits(to) && !editing) { opened = press; open(to); }
    paintFoot();
  }
  // Ô đang chờ: → tới nút đồng ý, Esc đóng câu hỏi (vẫn chờ). Delete hay Backspace: ở ô có số chưa ghi là bỏ số đó (sổ không đổi), ở ô phí chờ xóa thì chỉ
  // hỏi, vì bấm thêm một phím xóa chưa phải là trả lời.
  function heldKeys(event) {
    const cell = event.target, key = keyOf(cell), place = cell.matches?.('td.price-held,td.fee-void,td.fee-held') ? placeOf(cell) : null;
    if (!waits(place) || event.ctrlKey || event.metaKey || event.altKey) return;
    // Đang chọn một vùng ô phí thì phím xóa là của cả vùng: để so-khach-v7-fee-ui.js hỏi.
    if (place.col !== 'price' && (event.key === 'Delete' || event.key === 'Backspace') && root.querySelector('.trip-list td.cell-range')) return;
    if (event.key === 'ArrowRight' && !event.shiftKey) { if (!ask) open(place); ask?.focusYes(); }
    else if (event.key === 'Escape' && ask) { shut(); const spots = Move.places(cursor); if (spots.length) settle(spots); }
    else if (event.key === 'Delete' || event.key === 'Backspace') { if (place.col === 'price') { shut(); drop(key); } else if (cell.matches('.fee-held')) { shut(); ctx.feeUnhold(cell); } else if (!ask) open(place); }
    else return;
    event.preventDefault(); event.stopImmediatePropagation();
  }
  // Chỗ sổ không nhận được số, kể cả khi màn chưa kịp vẽ lại (hàng vừa bị xóa hay thành chờ kiểm, giá của dòng sổ gốc vừa bị từ chối): vẫn nghe phím số
  // để nói ra ở dòng tổng.
  const DEAF = 'td.unit-total,td.unit-price:not(.editable,.info-edit),td.fee.own:not(.fee-edit)';
  const deaf = cell => cell.matches?.(DEAF) || cell.matches?.('td.unit-price') && !takesPrice(find(ctx.snapshot, keyOf(cell)))
    || cell.matches?.('td.fee.own') && ctx.feeTarget(cell.dataset.feeTarget)?.blocked !== '';
  // Ô dừng là chỗ người gõ đứng mà mắt nhìn giấy. ↑ đứng yên tới khi Esc: còn số chưa ghi nêu ở đó (gõ lên sửa nó là đè chuyến cuối), hay trang dừng
  // giữa cột (người gõ tưởng mình còn ở một chuyến).
  const heldAtStop = month => typing !== null || extra.some(item => item.row === null && item.month === month) || !halt.end && !cursor.chosen;
  function deafKeys(event) {
    let cell = event.target;
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    // Đứng ở nút đếm là do ⇧Tab ở ô dừng: Tab hay ⇧Tab nữa thì về ô dừng. Đi tiếp là ra ngoài bảng, số gõ tiếp mất; đi lùi là tới "Điều chỉnh…",
    // Enter ở đó mở ô điều chỉnh cả tháng và giá gõ tiếp thành tiền điều chỉnh.
    if (event.key === 'Tab' && cell.matches?.('.odd-count') && cursor.at?.row === null && go(stopOf(shownMonth()), 'on')) {
      event.preventDefault(); event.stopImmediatePropagation(); return;
    }
    // Chữ số không phải việc của một nút ở hàng chuyến hay dòng tổng: về ô dừng mà nhận, để Enter kế tiếp không bấm nút. Nút của một câu hỏi (đổi
    // tháng, xem lại lượt dán) thì để yên: tiêu điểm ở nút an toàn là có chủ đích.
    if (/^[0-9]$/.test(event.key) && cell.matches?.('.trip-list tr[data-row] button,tr.subtotal button')) {
      if (!cell.closest('tr.subtotal')) halt = { col: 'price', end: false };
      if (go(stopOf(shownMonth()), 'on')) cell = document.activeElement;
    }
    if (!deaf(cell)) return;
    const spot = placeOf(cell), at = spot?.row === null ? { ...spot, ...halt } : spot, value = typing?.value ?? '';
    if (!at) return;
    if (/^[0-9]$/.test(event.key)) typing = { ...at, value: value + event.key };
    else if (event.key === '-' && !value && at.col !== 'price') typing = { ...at, value: '-' };
    else if (event.key === 'Backspace' && value) typing = value.length > 1 ? { ...at, value: value.slice(0, -1) } : null;
    else if (event.key === 'Escape' && value) typing = null;
    else if (event.key === 'Enter') { done(); enterFrom(cell); }
    else if (event.key === 'Tab' && at.row === null) {   // ô dừng: đi khỏi đây thì số gõ tiếp mất hay vào một nút. ⇧Tab chỉ tới nút đếm
      done();
      if (event.shiftKey) card()?.querySelector('.odd-count')?.focus();
    }
    else if (!value || !/^[.,\s]$/.test(event.key)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    paintFoot();
  }
  // Dán ở ô dừng như gõ ở đó: số được nêu, không vào đâu. Excel chép kèm ảnh các ô: để ảnh đó đi tiếp thì khung phiếu thu mở ra, con trỏ nhảy vào ô
  // số tiền và giá gõ tiếp thành số tiền phiếu (lượt kiểm riêng). Chỉ dán ảnh thì vẫn là dán chứng từ.
  function stopPaste(event) {
    const spot = placeOf(event.target), text = event.clipboardData?.getData('text/plain') ?? '';
    if (spot?.row !== null || !text.trim()) return;
    event.preventDefault(); event.stopPropagation();
    done();
    const at = { ...spot, ...halt }, numbers = text.split(/[\t\r\n]+/).map(word => word.replace(/\D/g, '').replace(/^0+(?=\d)/, '')).filter(Boolean);
    extra.push(...numbers.map(value => ({ ...at, value })));
    paintFoot();
  }
  // Nút đếm: ô chờ đầu tiên của tháng đang xem, đang đứng ở một ô chờ thì ô kế tiếp; tháng này không có thì sang tháng có.
  function countClick(event) {
    if (!event.target.closest?.('.odd-count')) return;
    cursor = Move.turn(cursor, shownMonth());   // bấm nút ở tháng nào thì trả lời xong về chỗ của tháng đó
    const colOf = type => (type === 'domestic' ? type : `fee:${type}`);
    const list = () => { const voids = ctx.feeWaits(); return rows().flatMap(({ row }) => [...held.has(row) ? [priceAt(row)] : [],
      ...voids.filter(item => item.row === row).map(({ type }) => ({ ...priceAt(row), col: colOf(type) }))]); };
    let shown = list();
    if (!shown.length) {
      const voidMonths = ctx.feeWaits().flatMap(({ row }) => { const item = find(ctx.snapshot, row); return item ? [monthKey(item.row.month)] : []; });
      const [month] = [...heldPrices(ctx.snapshot).map(item => item.month), ...voidMonths].sort();
      if (!month || !ctx.goMonth(month)) return;
      shown = list();
    }
    if (!cursor.at) cursor = { ...cursor, at: stopOf(shownMonth()) };   // đang ở ngoài bảng: như đứng ở ô dừng, nên nút dẫn sang tháng khác thì vẫn nhớ chỗ đang gõ dở
    if (shown.length) go(shown[(shown.findIndex(place => Move.same(place, cursor.at)) + 1) % shown.length], 'back');
  }
  // Đường mới bật (?nhap-loi=1) thì các ô số không nghe ở đây nữa: mỗi ô chỉ một đường ghi. Ô chữ vẫn xuống hàng bằng enterFrom, arrowFrom.
  if (!nhapLoi && typeof root.querySelectorAll === 'function') {
    document.addEventListener('pointerdown', () => { press += 1; begin('back'); }, true);
    document.addEventListener('keydown', event => begin(event.key !== 'Tab' ? 'back' : event.shiftKey ? 'up' : 'on', event.key), true);
    document.addEventListener('input', event => typed[event.inputType === 'historyUndo' ? 'delete' : 'add'](event.target), true);
    document.addEventListener('focusin', arrived);
    document.addEventListener('focusout', () => { if (!drawing) setTimeout(() => {
      if (document.activeElement !== document.body) return;
      shut(); done(); outside(); paintFoot();
    }); });
    root.addEventListener('keydown', heldKeys, true);
    root.addEventListener('keydown', deafKeys, true);
    root.addEventListener('paste', stopPaste, true);
    root.addEventListener('click', countClick);
  }

  // ---- cho phần khác ----
  const heldPrices = data => ctx.loiCho?.() ?? [...held].flatMap(([key, { value }]) => { const item = find(data, key); return item ? [{ key, month: monthKey(item.row.month), value }] : []; });
  const heldValue = cell => held.get(keyOf(cell))?.value ?? null;
  // Chép: số của sổ ở một ô giá hay ô phí có số chưa ghi, liền không dấu chấm.
  const heldText = cell => { const item = find(ctx.snapshot, keyOf(cell)); return cell.matches('.fee-held') ? String(model.feeOf(item.row, Number(cell.dataset.feeType)) ?? '') : priceOf(item); };
  // Bắt đầu ghi một cột số vừa dán vào ô from. list: { key, value, fee }; last: dòng cuối có số, null khi ghép theo số container. Sổ có đúng số dán lúc nào
  // (lượt dán xong, hay mất mạng rồi Thử lại) thì lúc đó giá chờ có từ trước ở ô ấy bỏ, câu "chưa ghi" ở dòng tổng bớt số ấy. Giá lạ gõ sau lúc này là một
  // mục khác nên vẫn chờ. Trả về hàm gọi khi lượt dán đã xong, dừng hay chưa rõ; sent false là chưa lệnh nào đi được.
  function heldPaste(list, from, last) {
    const place = placeOf(from), to = row => ({ ...place, row }), was = cursor, before = going;
    const mine = list.map(item => ({ ...item, told: [...extra], old: item.fee === null ? held.get(item.key) : undefined }));
    const covered = pasted.filter(item => mine.some(({ key, fee }) => item.key === key && item.fee === fee));
    cursor = Move.pasted(cursor, list.map(({ key }) => to(key)), last && next(to(last)), sheet());
    const { flow } = cursor;
    // Lượt dán trước còn chưa vào sổ (mất mạng, đang chờ Thử lại) thì vẫn nhớ, trừ ô vừa dán lại.
    pasted = [...pasted.filter(item => !covered.includes(item)), ...mine];
    going = mine; writing = true;
    return sent => {
      writing = false;
      if (!sent) {   // như chưa dán. Trong lúc đợi mà đã gõ tiếp ở ô khác thì chỗ đang gõ dở là của lúc gõ, không trả lại
        going = before; pasted = [...pasted.filter(item => !mine.includes(item)), ...covered];
        if (cursor.flow === flow) cursor = { ...cursor, flow: was.flow, run: was.run };
      }
      for (const key of landed(ctx.snapshot)) drop(key, true);   // đang gõ dở ô khác thì sổ chưa vẽ lại: giá chờ nào vừa có giá dán thay thì vẫn bỏ ngay
      paintFoot();
    };
  }
  // Các số dán nay đã nằm trong sổ; trả về các ô còn giá chờ có từ trước lúc dán.
  function landed(data) {
    const done = pasted.filter(({ key, value, fee }) => has(find(data, key), fee, value));
    pasted = pasted.filter(item => !done.includes(item));
    for (const { key, value, fee, told } of done) placed(key, value, fee === null, told);
    return done.filter(({ key, old }) => old && held.get(key) === old).map(({ key }) => key);
  }
  // Đang gõ dở một số ở chỗ sổ không nhận: sổ chưa được vẽ lại. Chuyến vừa hết chờ kiểm hay dòng vừa có giá thì ô đó gõ được, vẽ giữa chừng là
  // con số bị cắt đôi: phần đầu ở dòng tổng, phần đuôi vào sổ như một số khác.
  const midNumber = () => typing !== null || ctx.loiDoDang?.() === true;
  const typedIn = input => typed.has(input);
  const waitChanged = () => paintFoot();   // số ô phí đang chờ vừa đổi
  ctx.leaveChecks.push(() => held.size > 0 || extra.length > 0 || midNumber());
  Object.assign(ctx, { matGia, veChan: drawFoot,loiHang: rows, hoiGia: priceWords, giaPhaiHoi: priceMustAsk, keepPrice, priceSaved, numberPlaced, midNumber, heldPaste, typedIn, heldValue, heldClick, heldPrices, heldText, cursorHolds, enterFrom, arrowFrom, clearStop, heldDraw, heldAfterRender, waitChanged });
};
