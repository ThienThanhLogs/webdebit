/* Sổ khách V7 — màn của lõi nhập liệu (NHAP-LIEU-01 chặng 3, specs/so-khach-loi-nhap.md mục 9, 10). Bật bằng ?nhap-loi=1.
 * Bật thì chỉ file này mở ô nhập số, dời tiêu điểm giữa các ô số và vẽ số chưa ghi, cho ô Đơn giá, cột phụ phí riêng và Nội địa. Số nào vào ô nào,
 * đi đâu, dừng ở đâu là của lõi (so-khach-v7-loi-nhap.js); ở đây chỉ đưa sự kiện vào và vẽ trạng thái ra. Gửi lệnh là của SoKhachV7LoiGui.
 * Luật về hàng, giá lạ và lời hỏi lấy của so-khach-v7-gia-cho-ui.js, so-khach-v7-phi-cho-ui.js, không chép lại. Trường ctx: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).nhap = ctx => {
  'use strict';
  const bat = new URLSearchParams(window.location?.search ?? '').get('nhap-loi') === '1';
  ctx.nhapLoi = bat;
  const { root } = ctx;
  if (!bat || typeof root.querySelectorAll !== 'function') return;
  const { api, model, customerId, escape, fmt, columns, showNotice, moneyText, fieldNames } = ctx;
  const Lib = SoKhachV7LoiNhap, Move = SoKhachV7ConTro, DUNG = Lib.DUNG;
  const STOP = { row: DUNG, col: 'price' }, KEY = /^(trip|legacy)-\d+$/;
  const khoa = o => `${o.row}|${o.col}`;
  const coreRow = dom => dom.replace('-', ':'), domRow = row => row.replace(':', '-');

  const find = (data, key) => {
    const [kind, id] = key.split('-'), row = (kind === 'trip' ? data?.trips : data?.legacy_rows)?.find(item => String(item.id) === id);
    return row ? { kind, id, row } : null;
  };
  const typeName = col => (col === 'fee:domestic' ? model.PART_NAMES.domestic : ctx.feeTypeName(Number(col.slice(4))));
  const feeArgs = cell => [`${cell.row.kind}:${cell.row.id}`, cell.col.slice(4)];

  // ---- lõi ----
  // Ngày và một khoản (line:) do khung của chúng đọc và hỏi trước khi đưa vào lõi: chữ đã là số chuẩn hóa, không xét lại ở đây.
  const doKhung = col => col === 'date' || col.startsWith('line:');
  function doc(text, cell) {
    if (doKhung(cell.col)) return { value: text };
    try {
      if (cell.col === 'price') return { value: String(cell.row.kind === 'trip' ? moneyText(text, true) : model.parseCellEdit('unit_price_vnd', text)) };
      const type = cell.col.slice(4);
      const value = model.parseFeeInput(text, type === 'domestic' ? 'domestic' : model.feeSign((ctx.feeTypes ?? []).find(item => String(item.id) === type)), { allowBlank: true });
      return { value: value === null ? '' : String(value) };
    } catch (problem) { return { error: problem.message }; }
  }
  // Số nào phải chờ ở ô: đúng các hàm đường cũ dùng.
  function hoi(y) {
    const { col } = y.cell, { kind, id } = y.cell.row;
    if (doKhung(col)) return null;
    if (col === 'price') return y.value !== null && ctx.giaPhaiHoi(`${kind}-${id}`, y.value) ? 'PRICE_ODD' : null;
    const [target, type] = feeArgs(y.cell), recount = type !== 'domestic' && ctx.feeTarget(target)?.countedDiffers;
    if (y.value === null) return ctx.feeClear(target, type) ? (recount ? 'COUNTED_CHANGES' : 'FEE_CLEAR') : null;
    return recount && ctx.feeAsk(target, type, BigInt(y.value)) ? 'COUNTED_CHANGES' : null;
  }
  const loi = Lib.tao({ order: [], cells: new Map(), version: 0, thang: new Map(), session: window.crypto?.randomUUID?.() ?? `t${Date.now()}`,
    // arrows 'ignore': ↑↓ lúc đang gõ dở không ghi, không đi, như ô hôm nay.
    policy: { arrows: 'ignore', secondMove: 'hold' }, hoi, doc, book: customerId });
  const { s, on } = loi;
  const gui = typeof SoKhachV7LoiGui === 'undefined' ? null : SoKhachV7LoiGui.tao({ core: loi, api, changed: () => after(), snapshot: () => ctx.snapshot });
  const choHoi = o => s.outbox.find(c => c.state === 'ask' && c.op !== 'add' && khoa(c.addr) === khoa(o));

  // ---- ô trên màn ----
  const card = () => root.querySelector('.trip-card');
  const shownMonth = () => card()?.closest('section')?.id.slice(6) ?? null;
  const priceIndex = () => columns.keys().indexOf('unit_price_vnd');
  function addrOf(el) {
    const td = el?.closest?.('td');
    if (!td || !root.contains(td)) return null;
    if (td.matches('.unit-total')) return STOP;
    const tr = td.closest('tr[data-row]');
    if (!tr || !KEY.test(tr.dataset.row) || !tr.closest('.trip-list')) return null;
    const col = td.cellIndex === priceIndex() ? 'price' : td.matches('td.fee.own') ? `fee:${td.dataset.feeType}` : null;
    return col && { row: coreRow(tr.dataset.row), col };
  }
  function cellAt(o) {
    if (o.row === DUNG) return card()?.querySelector('td.unit-total') ?? null;
    const tr = root.querySelector(`.trip-list tr[data-row="${CSS.escape(domRow(o.row))}"]`);
    if (!tr) return null;
    return o.col === 'price' ? tr.cells[priceIndex()] ?? null : tr.querySelector(`:scope>td.fee.own[data-fee-type="${CSS.escape(o.col.slice(4))}"]`);
  }
  const suaDuoc = o => o.row !== DUNG && cellAt(o)?.matches('td.editable,.info-edit,td.fee.own.fee-edit') === true;
  const format = (col, value) => (value === null ? '' : col === 'price' ? fmt(value) : model.formatVnd(BigInt(value)));

  // ---- đưa sổ vừa vẽ vào lõi ---- ('date': ngày nghiệp vụ YYYY-MM-DD, đúng chữ máy chủ so với saw.text)
  let drawn = new Map();       // số các ô theo bản vừa vẽ
  const ten = new Map();       // dòng → container đã thấy, để còn gọi tên chuyến sau khi nó rời sổ
  const original = new Map();  // ô → { html, label, value } trước khi file này đụng vào
  function feed() {
    const data = ctx.snapshot;
    if (!data) return;
    const cells = new Map();
    const put = (row, col, v) => { if (v !== null && v !== undefined) cells.set(`${row}|${col}`, String(v)); };
    const fees = (row, lines) => {
      const byType = new Map();
      for (const line of lines ?? []) {
        byType.set(line.fee_type_id, (byType.get(line.fee_type_id) ?? 0n) + BigInt(line.amount_vnd));
        if (line.id !== null && line.id !== undefined) put(row, `line:${line.id}`, line.amount_vnd);   // khoản thêm còn chờ chưa có mã
      }
      for (const [type, v] of byType) put(row, `fee:${type}`, v);
    };
    for (const trip of data.trips ?? []) {
      const row = `trip:${trip.id}`;
      put(row, 'price', trip.unit_price_vnd); put(row, 'date', trip.event_date); put(row, 'fee:domestic', trip.domestic_vnd); fees(row, trip.fee_lines);
    }
    for (const old of data.legacy_rows ?? []) {
      const row = `legacy:${old.id}`, cur = old.current ?? {};
      put(row, 'price', cur.unit_price_vnd); put(row, 'date', cur.event_date); put(row, 'fee:domestic', old.domestic_vnd);
      put(row, 'counted', model.legacyShown(cur.counted_vnd, old)); fees(row, old.fee_lines);
    }
    // Tháng của mọi dòng còn trong sổ, kể cả đang không hiện: đổi tháng trên màn không phải là chuyến bị xóa.
    const thang = new Map([...(data.trips ?? []).filter(x => !x.deleted).map(x => [`trip:${x.id}`, String(x.month).slice(0, 7)]),
      ...(data.legacy_rows ?? []).filter(x => !x.current?.deleted).map(x => [`legacy:${x.id}`, String(x.current?.month ?? x.month).slice(0, 7)])]);
    const rows = ctx.loiHang().filter(h => KEY.test(h.row)).map(h => {
      const tr = root.querySelector(`.trip-list tr[data-row="${CSS.escape(h.row)}"]`), diec = [...tr.querySelectorAll(':scope>td.fee.own:not(.fee-edit)')].map(td => `fee:${td.dataset.feeType}`);
      if (!tr.cells[priceIndex()]?.matches('.editable,.info-edit')) diec.push('price');
      return { row: coreRow(h.row), shown: h.shown, empty: h.empty, work: h.work, doubt: h.doubt, loose: h.loose, diec };
    });
    drawn = cells;
    for (const trip of data.trips ?? []) if (trip.container) ten.set(`trip:${trip.id}`, trip.container);
    for (const old of data.legacy_rows ?? []) if (old.current?.container) ten.set(`legacy:${old.id}`, old.current.container);
    on.snapshot(data.version, cells, rows.map(h => h.row), { thang, rows, todo: card()?.matches('.is-todo:not(.is-note)') === true });
  }

  // ---- vẽ trạng thái của lõi lên ô ----
  const touched = new Map();   // ô đã vẽ khác bản sổ từ lần vẽ cả sổ gần nhất
  let sauVe = new Set();       // các lệnh đã có từ lần vẽ cả sổ đó
  function keep(el, o) {
    if (!original.has(el)) original.set(el, { html: el.innerHTML, label: el.getAttribute('aria-label'), value: drawn.get(khoa(o)) ?? null });
    return original.get(el);
  }
  const typingIn = el => el.contains(document.activeElement) && document.activeElement.matches('input[data-loi]');
  function inputHtml(o, value) {
    const legacy = o.row.startsWith('legacy:');
    const cls = o.col !== 'price' ? 'fee-own-input' : legacy ? 'info-input money-input' : 'money-input';
    const name = o.col !== 'price' ? typeName(o.col) : legacy ? `${fieldNames.unit_price_vnd[0].toUpperCase()}${fieldNames.unit_price_vnd.slice(1)}` : 'Đơn giá';
    return `<input class="${cls}" data-loi inputmode="numeric" aria-label="${escape(name)} mới" value="${escape(value)}">`;
  }
  const noteHtml = text => `<span class="cell-error" role="status">${escape(text)}</span>`;
  const button = (kind, id, text, extra = '') => `<button type="button" class="loi-${kind}" data-loi-nut="${kind}" data-id="${escape(id)}"${extra}>${text}</button>`;
  // Chữ sai bỏ lại ở một ô: ô còn mở tới lần vẽ cả sổ; vẽ rồi thì như ô hôm nay, ô về số của sổ, câu "Chưa lưu" đứng cạnh tới khi ô mở lại hay nhận số khác.
  const boDo = new Map();   // ô → { addr, text, was: số của ô lúc bỏ lại }
  function catChuSai() {
    for (const [key, draft] of [...s.mo]) {
      boDo.set(key, { addr: draft.addr, text: draft.text.trim(), was: loi.shown(draft.addr) });
      on.forget(draft.addr);
    }
    for (const [key, item] of boDo) if (loi.shown(item.addr) !== item.was) boDo.delete(key);
  }
  function paintCell(o) {
    const el = cellAt(o);
    if (!el || o.row === DUNG || typingIn(el)) return;
    const was = keep(el, o), key = khoa(o);
    const command = s.outbox.findLast(c => c.op !== 'add' && khoa(c.addr) === key), said = s.notices.findLast(x => x.kind === 'xung-dot' && khoa(x.addr) === key), open = s.mo.get(key);
    el.classList.remove('price-held', 'fee-held', 'fee-void', 'is-saving', 'loi-chua-luu');
    if (was.label === null) el.removeAttribute('aria-label'); else el.setAttribute('aria-label', was.label);
    const now = loi.shown(o);
    const plain = () => (now === was.value ? was.html : escape(format(o.col, now)));
    if (open) { el.innerHTML = inputHtml(o, open.text) + noteHtml(open.loi ?? ''); return; }
    if (command?.state === 'ask') {
      const value = command.value;
      if (o.col === 'price') {
        el.classList.add('price-held');
        el.innerHTML = `${fmt(value)}<i class="odd-q" aria-hidden="true">?</i>`;
        el.setAttribute('aria-label', `Đơn giá ${fmt(value)}, chưa ghi`);
      } else if (value === null) {
        el.classList.add('fee-void');
        el.innerHTML = was.html;
        el.setAttribute('aria-label', `${was.label}, chờ xóa`);
      } else {
        el.classList.add('fee-held');
        el.innerHTML = `${format(o.col, value)}<i class="odd-q" aria-hidden="true">?</i>`;
        el.setAttribute('aria-label', `${was.label}, đã gõ ${format(o.col, value)}, chưa ghi`);
      }
      return;
    }
    if (command) {
      const why = s.chan.get('tat') ?? s.chan.get(command.saw.month);
      el.innerHTML = plain() + (why ? `<small class="loi-chu">chưa lưu${why === 'MONTH_LOCKED' ? ', tháng đang khóa' : ''}</small>` : '');
      // Như ô hôm nay: dấu "đang lưu" đứng tại chỗ tới lần vẽ cả sổ kế tiếp, sau đó chỉ Thành tiền của dòng còn chờ.
      if (!why && sauVe.has(command.id)) return;
      el.classList.add(why ? 'loi-chua-luu' : 'is-saving');
      const total = el.closest('tr').lastElementChild;
      if (!why && o.col !== 'fee:domestic' && total !== el) { total.textContent = '…'; total.classList.add('is-saving'); }
      return;
    }
    if (said) {
      el.classList.add('loi-chua-luu');
      const mine = said.value === null ? 'xóa' : format(o.col, said.value);
      // Số chưa lưu luôn đứng cạnh số của sổ, dù bị từ chối vì lý do gì: người đọc không được tưởng số của mình đã vào sổ.
      el.innerHTML = `<span class="loi-cua-toi">${escape(mine)}</span><small class="loi-chu">chưa lưu${said.doc || said.value !== now ? ` · sổ đang có ${escape(format(o.col, now) || 'trống')}` : ''}</small>`
        + (said.doc ? button('ghi', said.id, 'Ghi số của tôi') + button('giu', said.id, 'Giữ số đang có') : button('giu', said.id, '×', ' aria-label="Bỏ số này"'));
      return;
    }
    el.innerHTML = plain() + (boDo.has(key) ? `<span class="cell-error unsaved" role="status">Chưa lưu "${escape(boDo.get(key).text)}"</span>` : '');
  }
  function paint() {
    for (const item of boDo.values()) touched.set(khoa(item.addr), item.addr);
    for (const c of s.outbox) if (c.op !== 'add') touched.set(khoa(c.addr), c.addr);
    for (const x of s.notices) if (x.kind === 'xung-dot') touched.set(khoa(x.addr), x.addr);
    for (const d of s.mo.values()) touched.set(khoa(d.addr), d.addr);
    for (const o of touched.values()) paintCell(o);
    // Ô nhập đang mở đi theo chữ của lõi (số vừa lấy từ khay) và nêu lý do chữ sai.
    const box = document.activeElement?.matches?.('input[data-loi]') ? document.activeElement : null, o = box && addrOf(box);
    if (!o || !s.draft || khoa(s.draft.addr) !== khoa(o)) return;
    if (box.value !== s.draft.text) box.value = s.draft.text;
    let note = box.parentElement.querySelector('.cell-error');
    if (!note) { box.insertAdjacentHTML('afterend', noteHtml('')); note = box.nextElementSibling; }
    note.textContent = s.draft.loi ?? '';
  }

  // ---- ô nhập ----
  let opened = null;   // { el, value: chữ lúc mở, hint: giá booking điền sẵn }
  function openCell(o, atEnd = false) {
    const el = cellAt(o);
    if (!el || !suaDuoc(o)) return;
    const live = el.querySelector('input[data-loi]');
    if (live) { live.focus(); return; }
    shut();
    if (!original.has(el)) { ctx.openCell(el); keep(el, o); }
    boDo.delete(khoa(o));
    const draft = s.draft && khoa(s.draft.addr) === khoa(o) ? s.draft : null, waiting = choHoi(o);
    const item = o.col === 'price' && o.row.startsWith('trip:') ? find(ctx.snapshot, domRow(o.row)) : null;
    const booking = !draft && !waiting && item?.row.is_missing_price && loi.shown(o) === null ? model.bookingHint(ctx.snapshot, item.row) : null;
    const hint = booking?.unit ? fmt(booking.unit) : '';
    const value = draft ? draft.text : hint || format(o.col, loi.shown(o));
    el.classList.remove('price-held', 'fee-held', 'fee-void', 'is-saving', 'loi-chua-luu');
    el.innerHTML = inputHtml(o, value)
      + (hint ? `<span class="cell-unit booking-note">giá booking, đồng · Enter để ghi${booking.fee != null ? ` · phụ phí ${escape(fmt(booking.fee))} gõ ở cột phụ phí` : ''}</span>` : '')
      + noteHtml(draft?.loi ?? '');
    const box = el.querySelector('input');
    opened = { el, value, hint };
    box.focus({ preventScroll: true });
    if (atEnd && !draft?.khay) box.setSelectionRange(box.value.length, box.value.length); else box.select();   // số từ khay: gõ là đè, không nối
  }
  function closeCell() {
    if (!opened) return;
    const { el } = opened;
    opened = null;
    if (!el.isConnected) return;
    const o = addrOf(el);
    el.innerHTML = original.get(el).html;
    if (o) { touched.set(khoa(o), o); paintCell(o); }
  }

  // ---- câu hỏi cạnh ô ----
  let asked = null;   // { el, said, close, focusYes }
  function question(command) {
    const o = command.addr, key = domRow(o.row);
    if (o.col === 'price') return ctx.hoiGia(key, command.value);
    const target = o.row, type = o.col.slice(4);
    const found = command.value === null ? ctx.feeClear(target, type) : ctx.feeAsk(target, type, BigInt(command.value));
    if (!found) return null;
    const words = command.value === null ? { no: 'Giữ lại', yes: 'Xóa', danger: true, how: 'Mũi tên phải rồi Enter để xóa.' }
      : { no: 'Giữ nguyên', yes: 'Đồng ý', how: 'Enter để sửa số, mũi tên phải rồi Enter để đồng ý.' };
    return { text: found.text, more: found.more, ...words };
  }
  function shut() {
    if (!asked) return;
    const { el, close, was } = asked;
    asked = null;
    if (was === null) el.removeAttribute('aria-description'); else el.setAttribute('aria-description', was);   // ô có ghi chú vẫn đọc ra ghi chú
    close();
  }
  function ask(o) {
    const command = choHoi(o), el = cellAt(o), words = command && el && !typingIn(el) ? question(command) : null;
    if (!words) { shut(); return; }
    const said = `${words.text} ${words.more}`;
    if (asked?.el === el && asked.said === said) return;
    shut();
    const { how, ...rest } = words, price = o.col === 'price', was = el.getAttribute('aria-description');
    el.setAttribute('aria-description', [words.text, words.more, how].filter(Boolean).join(' '));
    const fix = () => { if (price) { cellAt(o)?.focus({ preventScroll: true }); openCell(o); } else answer(false); };
    // Câu đã đổi mà hộp chưa kịp nói (người khác vừa sửa): hỏi lại, không đồng ý với câu chưa đọc.
    const agree = () => { const again = question(choHoi(o) ?? command); if (`${again?.text} ${again?.more}` !== said) { shut(); ask(o); return; } answer(true); };
    asked = { el, said, was, ...window.SoKhachV7AskPrice.beside(el, { root, ...rest, fix, agree }) };
  }
  function answer(agree) {
    const at = s.active;
    shut();
    on.answer(agree);
    after();
    if (!at || !s.active || khoa(at) !== khoa(s.active)) go(); else cellAt(at)?.focus({ preventScroll: true });
  }

  // ---- khay "Chưa vào ô nào", nút đếm, dòng đã dừng ----
  const SHOWN = 3;
  const amount = value => (/^-?\d+$/.test(value) ? fmt(value) : value);
  function paintFoot() {
    const box = card(), note = box?.querySelector('.subtotal-note');
    if (!note) return;
    const month = shownMonth(), list = s.notices.filter(x => x.kind === 'chua-vao-o' || x.kind === 'chua-xoa'), waiting = s.outbox.filter(c => c.state === 'ask');
    const what = ({ tu: { col }, loai }) => (col === 'price' ? 'đơn giá' : col === 'date' ? 'ngày' : col.startsWith('line:') ? 'phụ phí' : typeName(col === 'other' ? `fee:${loai}` : col));   // khoản thêm ở ô Khác: tên loại của nó
    const from = x => {
      if (!x.tu) return '';
      const name = ten.get(x.tu.row);
      return `${what(x)} của ${name ? `chuyến ${name}` : 'một dòng đã rời bảng'}${x.code === 'ROW_MOVED' ? ', vừa chuyển tháng' : ''}`;
    };
    const chip = x => (x.kind === 'chua-xoa' ? `<span>Chưa xóa ${escape(from(x))}</span>` : button('so', x.id, escape(amount(x.value)), ` title="${escape(from(x) || 'Bấm để đưa vào ô đang chọn')}"`))
      + button('bo', x.id, '×', ` aria-label="Bỏ số ${escape(x.value === null ? '' : amount(x.value))}"`);
    const words = some => (list.length || s.loose ? `<span class="odd-extra" role="status">Chưa vào ô nào: ${list.slice(0, some).map(chip).join(' ')}`
      + `${list.length > some ? ` ${some ? 'và ' : ''}${list.length - some} số${some ? ' khác' : ''}` : ''}${s.loose ? ` <span class="loi-dang-go">${escape(amount(s.loose))}</span>` : ''}</span>` : '');
    const prices = waiting.filter(c => c.addr.col === 'price').length, empty = waiting.filter(c => c.value === null && c.addr.col !== 'price'), typed = waiting.length - prices - empty.length;
    // Một ô gộp nhiều khoản thì đếm đủ khoản sẽ xóa.
    const voids = empty.reduce((sum, c) => sum + (ctx.feeClear(c.addr.row, c.addr.col.slice(4))?.count ?? 1), 0);
    const count = [prices && `${prices} giá chưa ghi`, typed && `${typed} phí chưa ghi`, voids && `${voids} khoản chờ xóa`].filter(Boolean).join(' · ');
    // Hết chuyến, hay hàng sổ không nhận số: câu như trang hôm nay. Có số chưa biết của ô nào thì nêu hết ở khay, bấm được.
    const o = s.active, khay = list.some(x => !x.giay) || (s.loose && (s.cho || !o));
    if (!khay) {
      note.querySelector('.loi-cuoi')?.remove();
      const noi = list.map(x => ({ ...x.giay, value: x.value })), dung = o?.row === DUNG;
      if (s.loose) noi.push({ month, row: dung ? null : o.row, col: dung ? s.het?.col ?? 'price' : o.col, end: dung && Boolean(s.het?.end), value: s.loose });
      const said = ctx.veChan(note, noi.filter(x => x.month === month).map(x => ({ ...x, row: x.row && domRow(x.row) })), count);
      box.classList.toggle('has-stop', said || dung);
      return;
    }
    note.querySelector('.odd-end:not(.loi-cuoi)')?.remove();
    const html = some => words(some) + (count ? `<button type="button" class="odd-count">${count}</button>` : '');
    const source = html(SHOWN);
    let end = note.querySelector('.loi-cuoi');
    if ((end?.source ?? '') !== source) {
      if (!end) { note.insertAdjacentHTML('beforeend', '<span class="odd-end loi-cuoi"></span>'); end = note.lastElementChild; }
      end.source = source;
      // Không vừa dòng (màn 1280 px) thì nêu bớt số, sau cùng chỉ đếm.
      for (let some = SHOWN; some >= 0; some -= 1) { end.innerHTML = html(some); const said = end.querySelector('.odd-extra'); if (!said || said.scrollWidth <= said.clientWidth + 1) break; }
      if (!source) end.remove();
    }
    box.classList.toggle('has-stop', source !== '' || s.active?.row === DUNG);
  }
  function paintStopped() {
    root.querySelector('.loi-dung')?.remove();
    const held = s.outbox.filter(c => c.state === 'wait' && (s.chan.has('tat') || s.chan.has(c.saw.month)));
    if (!s.chan.size || !card()) return;
    const why = s.chan.has('tat') ? 'hết phiên hoặc không còn quyền ghi' : `tháng ${[...s.chan.keys()].map(month => Number(month.slice(-2))).join(', ')} đang khóa`;
    card().insertAdjacentHTML('beforebegin', `<div class="loi-dung" role="alert">Chưa lưu ${held.length} số: ${why}. ${button('tiep', '', 'Gửi tiếp')}</div>`);
  }
  // Viên tháng, nút Cần xử lý, nhãn tạm tính đếm cả số đang chờ hỏi (loiCho): đổi tập số chờ thì sổ vẽ lại một nhịp sau.
  let counted = '';
  function after() {
    gui?.day?.();
    paint();
    paintStopped();
    paintFoot();
    const now = s.outbox.filter(c => c.state === 'ask').map(c => `${khoa(c.addr)}=${c.value}`).join();
    // fitWaits: cột phí nới tại chỗ cho vừa số chờ kèm dấu hỏi; vẽ lại cả sổ phải đợi người dùng gõ xong ô khác.
    if (now !== counted) { counted = now; ctx.fitWaits(); ctx.paintSoon(); }
  }

  /** Cửa để phần khác (dán, đổi ngày, khung ô Khác) đưa việc vào lõi: chạy job(on), vẽ lại, gửi, đưa tiêu điểm theo nếu lõi dời con trỏ; trả đúng thứ job trả. */
  function loiViec(job) {
    const truoc = s.active && khoa(s.active), ra = job(on);
    after();
    if ((s.active && khoa(s.active)) !== truoc) go();
    return ra;
  }

  // ---- tiêu điểm ----
  let moving = false, drawing = 0, press = 0, askedAt = -1;
  // Đưa tiêu điểm tới chỗ lõi đang đứng. Lõi đã dừng (s.active null) thì tới ô dừng: số gõ tiếp vào khay.
  function go() {
    const o = s.active;
    if (o?.row === DUNG && o.col !== 'price') { shut(); if (root.contains(document.activeElement)) document.activeElement.blur(); return; }
    // Chỗ về nằm ở tháng khác (trả lời một số chờ của tháng này xong): sang tháng đó như trang hôm nay.
    const month = o && o.row !== DUNG ? s.thang.get(o.row) : null;
    if (month && month !== shownMonth()) ctx.goMonth(month);
    const el = (o && cellAt(o)) ?? cellAt(STOP);
    if (!el) return;
    if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
    if (el.matches('.unit-total')) card().classList.add('has-stop'); else if (card().matches('.is-todo')) el.closest('tr').classList.add('todo-row');
    el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    moving = true; (el.querySelector('input[data-loi]') ?? el).focus({ preventScroll: true }); moving = false;
    if (o && choHoi(o)) ask(o); else shut();
    paintFoot();
  }
  let tab = 'back';   // phím vừa rồi có phải Tab: tiêu điểm tới bằng Tab, ⇧Tab khác với bấm chuột
  document.addEventListener('keydown', event => { tab = event.key !== 'Tab' ? 'back' : event.shiftKey ? 'up' : 'on'; }, true);
  document.addEventListener('pointerdown', () => { tab = 'back'; press += 1; }, true);
  const engaged = () => Boolean(s.active || s.draft || s.loose);
  // Ô của sổ mà lõi không giữ (chữ, ngày, Khác, Thành tiền): hàng nào, cột nào.
  function choNgang(el) {
    const td = el?.closest?.('td'), row = td && root.contains(td) && !el.closest('button,a,label') ? td.closest('.trip-list tr[data-row]')?.dataset.row : null;
    return row ? { row: coreRow(row), col: el.closest('.route-cell [data-field]') ? `route/${el.closest('[data-field]').dataset.field}` : `o${td.cellIndex}` } : null;
  }
  function leave(cho = null, how = 'back') { shut(); on.leave(cho, how); closeCell(); after(); }
  function arrived(el) {
    if (drawing || moving || el.closest?.('.price-ask,[data-loi-nut],.odd-count')) return;
    // Ghi chú, menu hay khung phụ phí của ô đang đứng: đóng lại là về ô đó, nên con trỏ vẫn tính là ở đấy. Số đang gõ dở thì xong rồi.
    if (el.closest?.('.note-box,.cn-menu,.fee-drawer')) { if (s.draft || s.loose) leave(); else shut(); return; }
    const o = addrOf(el);
    if (!o) { const cho = choNgang(el); if (cho || engaged()) leave(cho, tab); return; }
    if (el.matches('input[data-loi]') && opened?.el !== el.closest('td')) { closeCell(); opened = { el: el.closest('td'), value: el.value, hint: '' }; }
    // ⇧Tab trong ô nhập tới chính ô bảng chứa nó: vẫn là rời ô nhập, số vừa gõ được ghi.
    const self = s.draft !== null && el === opened?.el;
    if (s.active && khoa(o) === khoa(s.active) && !self) { if (choHoi(o)) ask(o); return; }
    shut();
    on.click(o, tab);
    if (opened && (self || !opened.el.contains(el))) closeCell();
    after();
    if (!s.active) { go(); return; }   // Tab tới chỗ không còn chắc: lõi dừng, tiêu điểm tới ô dừng
    if (choHoi(o)) { askedAt = press; ask(o); } else if (s.draft && khoa(s.draft.addr) === khoa(o)) openCell(o, true);
    paintFoot();
  }

  // ---- phím ----
  const swallow = event => { event.preventDefault(); event.stopImmediatePropagation(); };
  function doneNotice(from) {
    if (from?.col !== 'price' || s.active?.row !== DUNG || !card()?.matches('.is-todo:not(.is-note)')) return;
    const left = ctx.loiHang().some(h => !h.doubt && loi.shown({ row: coreRow(h.row), col: 'price' }) === null) || s.outbox.some(c => c.state === 'ask');
    if (!left) showNotice(`Đã đủ giá tháng ${Number(shownMonth().slice(-2))}.`);
  }
  function move(event) {
    const from = s.active;
    on[event]();
    after();
    go();
    doneNotice(from);
  }
  function keyInBox(event, o, box) {
    if (event.key === 'Escape') { swallow(event); if (s.draft) on.esc(); closeCell(); after(); go(); return; }
    if (event.key !== 'Enter') { event.stopPropagation(); return; }
    swallow(event);
    if (!s.draft && opened?.hint && box.value === opened.hint) on.input(box.value);
    const from = s.active;
    // Enter ở ô đang chờ, chưa gõ gì: đóng ô rồi đi tiếp như ↓ (số vẫn chờ).
    if (!s.draft && choHoi(o)) on.down(); else on.enter();
    if (s.draft?.loi) { after(); return; }
    box.blur = () => {};   // ô sắp đóng: không coi là rời ô
    closeCell();
    after();
    go();
    doneNotice(from);
  }
  function keyOnCell(event, o) {
    const { key } = event, waiting = choHoi(o), editable = suaDuoc(o);
    if (/^[0-9]$/.test(key)) {
      swallow(event);
      on.digit(key);
      if (editable && s.draft && khoa(s.draft.addr) === khoa(o)) openCell(o, true);
      after();
    } else if (key === '-' && editable && o.col !== 'price') {
      swallow(event);
      openCell(o);
      const box = cellAt(o).querySelector('input[data-loi]');
      box.value = '-'; on.input('-'); after();
    } else if (key === '-' && !editable && !s.loose && (o.row === DUNG ? s.het?.col ?? 'price' : o.col) !== 'price') {
      swallow(event);
      on.digit('-'); after();
    } else if (s.loose && /^[.,\s]$/.test(key)) { swallow(event);   // dấu cách, dấu chấm trong một số: trang không cuộn
    } else if (key === 'Enter') {
      swallow(event);
      if (event.repeat && waiting) return;   // giữ phím từ ô trên: nhịp lặp không mở ô đang chờ
      if (editable) openCell(o); else move('enter');
    } else if ((key === 'F2' && !event.shiftKey || key === ' ' && o.col !== 'price' && !waiting) && editable) {
      swallow(event);
      openCell(o);
    } else if ((key === 'ArrowDown' || key === 'ArrowUp') && !event.shiftKey) {
      swallow(event);
      // Ô dừng còn số chưa vào đâu: ↑ đứng yên tới khi Esc, kẻo gõ lên sửa là đè chuyến cuối.
      move(key === 'ArrowDown' ? 'down' : 'up');
    } else if (key === 'ArrowRight' && waiting && !event.shiftKey) {
      swallow(event);
      ask(o); asked?.focusYes();
    } else if (key === 'Escape') {
      if (asked || o.row === DUNG) swallow(event);
      const at = s.active && khoa(s.active), dangHoi = Boolean(asked);
      shut();
      if (o.row === DUNG) {
        if (s.loose) on.esc(); else on.read();   // đọc xong câu thì bỏ; số chưa biết của ô nào thì giữ
        if (!s.active) on.click(STOP);
      } else if (dangHoi || !waiting || s.draft || s.loose) on.esc();   // câu hỏi đã đóng thì Esc nữa không đưa đi đâu
      after();
      if ((s.active && khoa(s.active)) !== at) go();   // cả khi lõi vừa dừng (s.active null): ô được tô là ô nhận chữ số
    } else if (key === 'Delete' || key === 'Backspace') {
      // Đang chọn một vùng ô phí thì phím xóa là của cả vùng, như đường cũ.
      if (waiting && !(o.col !== 'price' && root.querySelector('.trip-list td.cell-range'))) {
        swallow(event);
        // Phí chờ xóa: bấm thêm một phím xóa chưa phải là trả lời, chỉ hỏi. Số chưa ghi thì bỏ, con trỏ ở yên.
        if (waiting.value === null && o.col !== 'price') ask(o); else { shut(); on.drop(); after(); }
      } else if (key === 'Backspace' && s.loose) { swallow(event); on.input(s.loose.slice(0, -1)); after(); }
    } else if (key === 'Tab' && o.row === DUNG) {   // đi khỏi ô dừng thì số gõ tiếp mất hay vào một nút
      swallow(event);
      on.done(); after();
      if (event.shiftKey) card()?.querySelector('.odd-count')?.focus();
    }
  }
  root.addEventListener('keydown', event => {
    const el = event.target;
    if (event.key === 'Tab' && el.matches?.('.odd-count') && !suaDuoc(s.active ?? STOP)) { swallow(event); go(); return; }
    // Chữ số không phải việc của một nút ở hàng chuyến hay dòng tổng: về ô dừng mà nhận, để Enter kế tiếp không bấm nút. Nút của một câu hỏi thì để yên.
    if (/^[0-9]$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey && el.matches?.('.trip-list tr[data-row] button:not([data-loi-nut]),tr.subtotal button')) {
      on.stop(el.closest('tr.subtotal') ? s.het : { col: 'price', end: false }); go();
      keyOnCell(event, STOP); return;
    }
    const o = addrOf(el);
    if (!o || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.keyCode === 229 || el.closest('button,[data-loi-nut]')) return;
    if (el.matches('input[data-loi]')) keyInBox(event, o, el); else if (!el.matches('input,select,textarea')) keyOnCell(event, o);
  }, true);
  root.addEventListener('input', event => {
    const box = event.target;
    if (!box.matches?.('input[data-loi]')) return;
    // Ctrl+Z về đúng chữ lúc mở là chưa gõ gì.
    if (event.inputType === 'historyUndo' && box.value === opened?.value) { if (s.draft) on.esc(); } else on.input(box.value);
    const note = box.parentElement.querySelector('.cell-error');
    if (note) note.textContent = '';
    after();
  });
  root.addEventListener('paste', event => {
    const at = addrOf(event.target), text = event.clipboardData?.getData('text/plain') ?? '';
    if (at?.row !== DUNG || !text.trim()) return;
    swallow(event);
    ctx.loiViec(viec => viec.paste(STOP, text.split(/[\t\r\n]+/).map(word => word.replace(/\D/g, '').replace(/^0+(?=\d)/, '')).filter(Boolean)));
  }, true);

  // ---- chuột ----
  function nextWaiting() {
    on.turn(shownMonth());
    const waiting = () => s.outbox.filter(c => c.state === 'ask' && cellAt(c.addr)).map(c => ({ o: c.addr, el: cellAt(c.addr) }))
      .sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    let list = waiting();
    if (!list.length) {
      const month = s.outbox.filter(c => c.state === 'ask').map(c => c.saw.month).sort()[0];
      if (!month || !ctx.goMonth(month)) return;
      list = waiting();
    }
    if (!list.length) return;
    const next = list[(list.findIndex(item => s.active && khoa(item.o) === khoa(s.active)) + 1) % list.length];
    if (!next.el.hasAttribute('tabindex')) next.el.tabIndex = -1;
    if (card().matches('.is-todo')) next.el.closest('tr').classList.add('todo-row');   // đang lọc thì hàng có số chờ phải hiện ra
    next.el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    next.el.focus({ preventScroll: true });
    arrived(next.el);
  }
  function press_(kind, id) {
    const notice = s.notices.find(x => x.id === id);
    if (kind === 'so' && notice) {
      on.pick(notice.value);
      after();
      if (s.active && s.draft) openCell(s.active, true);
      return;
    }
    if (kind === 'ghi') on.mine(id);
    else if (kind === 'giu' || kind === 'bo') on.dismiss(id);
    else if (kind === 'tiep') on.resume();
    after();
  }
  root.addEventListener('click', event => {
    const el = event.target;
    if (el.closest('.price-ask')) return;
    const own = el.closest('[data-loi-nut]');
    if (own) { swallow(event); press_(own.dataset.loiNut, own.dataset.id); return; }
    if (el.closest('.odd-count')) { swallow(event); nextWaiting(); return; }
    const o = addrOf(el);
    if (!o || event.shiftKey || event.ctrlKey || event.metaKey) return;
    if (el.matches('input[data-loi]')) { event.stopImmediatePropagation(); return; }
    if (el.closest('button,a,label')) return;
    event.stopImmediatePropagation();
    // Cú bấm vừa đưa con trỏ tới ô chờ chỉ mở câu hỏi; bấm nữa mới là sửa số.
    if (event.detail && askedAt === press && choHoi(o)) { askedAt = -1; return; }
    openCell(o);
  }, true);
  // Nút của khay và của ô xung đột không lấy tiêu điểm khỏi ô đang chọn.
  root.addEventListener('mousedown', event => { if (event.target.closest('[data-loi-nut]')) event.preventDefault(); }, true);
  document.addEventListener('focusin', event => arrived(event.target));
  // Tiêu điểm không sang phần tử nào (bấm chỗ trống): rời ô ngay sau sự kiện này, như ô cũ. Sang cửa sổ khác thì ô vẫn là phần tử đang chọn; sang phần tử
  // khác thì focusin lo. Để sau sự kiện (microtask) vì chính file này gỡ ô nhập cũng bắn focusout, lúc đó tiêu điểm được đặt lại ngay sau.
  document.addEventListener('focusout', event => {
    if (drawing || event.relatedTarget) return;
    queueMicrotask(() => { if (!drawing && document.activeElement === document.body && engaged()) leave(); });
  });

  // ---- quanh một lần vẽ lại cả sổ ----
  let held = false;      // trước khi vẽ, tiêu điểm đang ở một ô của file này
  let agreeing = null;   // đang đứng ở nút đồng ý của câu này
  ctx.leaveChecks.push(() => s.outbox.length > 0 || s.draft !== null || s.loose !== '' || s.mo.size > 0 || s.notices.some(x => x.value !== null));
  function loiTruocVe() {
    if (drawing++) return;
    const now = document.activeElement;
    held = Boolean(now && root.contains(now) && (addrOf(now) || now.closest('.price-ask')));
    agreeing = now?.matches?.('.price-yes') && asked ? asked.said : null;
    shut();
    // Gỡ ô nhập trước: sổ không coi là chữ gõ dở bị vẽ đè, vẽ xong mở lại từ lõi.
    for (const box of root.querySelectorAll('input[data-loi]')) { const td = box.closest('td'); box.blur = () => {}; td.innerHTML = original.get(td)?.html ?? ''; }
    opened = null;
  }
  function loiSauVe() {
    if (--drawing) return;
    original.clear();
    touched.clear();
    feed();
    sauVe = new Set(s.outbox.map(c => c.id));
    // Cột vừa bị bỏ khỏi bảng mà khoản còn: thôi chờ và nói rõ, như đường cũ.
    for (const c of s.outbox.filter(x => x.state === 'ask' && x.addr.col !== 'price')) {
      if (cellAt(c.addr) || !root.querySelector(`.trip-list tr[data-row="${CSS.escape(domRow(c.addr.row))}"]`)) continue;
      ctx.feeLost(c.addr.row, c.addr.col.slice(4), c.value === null ? null : BigInt(c.value));
      on.forget(c.addr);
    }
    catChuSai();
    after();
    if (!held) return;
    go();
    if (s.active && s.draft && khoa(s.draft.addr) === khoa(s.active)) openCell(s.active, true);
    // Câu y nguyên thì đứng yên ở nút đồng ý; câu đổi thì ở lại ô: Enter không được đồng ý với câu chưa đọc.
    if (agreeing !== null && asked?.said === agreeing) asked.focusYes();
  }
  const loiDoDang = () => s.loose !== '';
  const loiGiu = (month, row) => Move.holds(s.tro, month, coreRow(row)) || coreRow(row) === s.active?.row;
  const loiCho = () => s.outbox.filter(c => c.state === 'ask' && c.addr.col === 'price').map(c => ({ key: domRow(c.addr.row), month: c.saw.month, value: c.value }));
  const loiPhiCho = () => s.outbox.filter(c => c.state === 'ask' && c.addr.col !== 'price').map(c => ({ row: domRow(c.addr.row), type: c.addr.col.slice(4),
    count: ctx.feeClear(c.addr.row, c.addr.col.slice(4))?.count ?? 1, amount: c.value === null ? null : BigInt(c.value) }));
  Object.assign(ctx, { loiViec, loiTruocVe, loiSauVe, loiDoDang, loiGiu, loiCho, loiPhiCho });
};
