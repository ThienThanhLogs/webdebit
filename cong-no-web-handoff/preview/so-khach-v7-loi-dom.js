/* Sổ khách V7 — màn của lõi nhập liệu (NHAP-LIEU-01, specs/so-khach-loi-nhap.md mục 9, 10).
 * Chỉ file này mở ô nhập số và dời tiêu điểm giữa các ô của bảng chuyến (Đơn giá, cột phụ phí riêng, Nội địa; ô chữ thì Enter, ↑ ↓). Số nào vào ô nào,
 * đi đâu, dừng ở đâu là của lõi (so-khach-v7-loi-nhap.js); ở đây đưa sự kiện vào, vẽ số và lời hỏi là của so-khach-v7-loi-ve.js, gửi lệnh là của
 * SoKhachV7LoiGui. Trường ctx: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).nhap = ctx => {
  'use strict';
  const { root } = ctx;
  if (typeof root.querySelectorAll !== 'function') return;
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
  // Số nào phải chờ ở ô: giá lạ, xóa phí, số làm Thành tiền tính lại (so-khach-v7-loi-ve.js).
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
  // matGia: dòng không còn nhận đơn giá theo bản sổ mới nhất, kể cả khi màn chưa vẽ lại và ô trông vẫn gõ được.
  const matGia = new Set(), daXoa = new Set();   // daXoa: dòng đã bị xóa theo bản sổ mới nhất, không ô nào nhận số
  let daVeTu = null;
  const suaDuoc = o => o.row !== DUNG && !daXoa.has(o.row) && !(o.col === 'price' && matGia.has(o.row)) &&cellAt(o)?.matches('td.editable,.info-edit,td.fee.own.fee-edit') === true;
  const ve = SoKhachV7LoiVe.tao({ s, loi, khoa, dung: DUNG, cellAt, addrOf, typeName, model, fmt, escape, fieldNames });
  const { format, inputHtml, noteHtml, button, boDo, original, keep, typingIn, veO, paint } = ve;

  // ---- đưa sổ vừa vẽ vào lõi ----
  const ten = new Map();       // dòng → container đã thấy, để còn gọi tên chuyến sau khi nó rời sổ
  function feed() {
    const data = ctx.snapshot;
    if (!data) return;
    const { cells, thang } = SoKhachV7LoiO.docSo(data, model.legacyShown);
    const rows = hangVe();
    ve.soVe(cells);
    daVeTu = data;
    for (const trip of data.trips ?? []) if (trip.container) ten.set(`trip:${trip.id}`, trip.container);
    for (const old of data.legacy_rows ?? []) if (old.current?.container) ten.set(`legacy:${old.id}`, old.current.container);
    phiCho = phiDangHoi();
    on.snapshot(data.version, cells, rows.map(h => h.row), { thang, rows, todo: locViec(), xem: shownMonth() ?? undefined });
    noiPhiThoi();
    boCauHoi();
  }
  // Khoản đang chờ ở ô bị bỏ vì người khác, hay việc sau của chính mình, vừa đổi đúng ô đó: câu "Chưa lưu" nói như trang hôm nay. Xét khi vẽ sổ và
  // sau mỗi câu trả lời của máy chủ (after), vì lõi thấy số đổi ở cả hai chỗ.
  const phiDangHoi = () => s.outbox.filter(c => c.state === 'ask' && c.addr.col.startsWith('fee:'));
  let phiCho = [];
  function noiPhiThoi() {
    const truoc = phiCho;
    phiCho = phiDangHoi();
    for (const c of truoc) if (s.notices.some(x => x.id === c.id)) ctx.feeChanged(c.addr.row, c.addr.col.slice(4), c.value === null ? null : BigInt(c.value));
  }
  // Dòng vừa thành không nhận đơn giá (chờ kiểm, đã loại) mà còn giá đang hỏi: thôi hỏi, nêu số ở "Chưa lưu" như trang hôm nay.
  function boCauHoi() {
    for (const h of ctx.loiHang()) {
      if (h.takes || !KEY.test(h.row)) continue;
      const addr = { row: coreRow(h.row), col: 'price' }, c = choHoi(addr), name = ten.get(addr.row);
      if (!c) continue;
      on.forget(addr);
      ctx.matGia(h.row, c.value, name);
      showNotice('');
    }
  }
  const locViec = () => card()?.matches('.is-todo:not(.is-note)') === true;
  const hangVe = () => ctx.loiHang().filter(h => KEY.test(h.row)).map(h => {
    const tr = root.querySelector(`.trip-list tr[data-row="${CSS.escape(h.row)}"]`), diec = [...tr.querySelectorAll(h.gone ? ':scope>td.fee.own' : ':scope>td.fee.own:not(.fee-edit)')].map(td => `fee:${td.dataset.feeType}`);   // chuyến đã xóa: không ô phí nào nhận
    matGia[h.takes ? 'delete' : 'add'](coreRow(h.row)); daXoa[h.gone ? 'add' : 'delete'](coreRow(h.row));
    if (!h.takes || !tr.cells[priceIndex()]?.matches('.editable,.info-edit')) diec.push('price');
    return { row: coreRow(h.row), shown: h.shown, empty: h.empty, work: h.work, doubt: h.doubt, loose: h.loose, diec };
  });
  // Bật, tắt bộ lọc không vẽ lại sổ: lõi vẫn cần biết hàng nào đang hiện.
  function loiLoc() { if (!drawing && ctx.snapshot) on.loc(hangVe(), locViec()); }

  // Chữ sai còn ở ô lúc bảng vẽ lại: ô về số của sổ, câu "Chưa lưu" đứng cạnh (so-khach-v7-loi-ve.js giữ trong boDo).
  function catChuSai() {
    for (const [key, draft] of [...s.mo]) {
      boDo.set(key, { addr: draft.addr, text: draft.text.trim(), was: loi.shown(draft.addr) });
      on.forget(draft.addr, true);   // số đang chờ hỏi ở ô đó vẫn chờ
    }
    for (const [key, item] of boDo) if (loi.shown(item.addr) !== item.was) boDo.delete(key);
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
    if (o) veO(o);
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

  // ---- khay "Chưa vào ô nào", nút đếm, dòng đã dừng (so-khach-v7-loi-dong-tong.js) ----
  const { paintFoot, paintStopped, loiChuaLuu } = SoKhachV7LoiDongTong.tao({ root, s, card, shownMonth, button, escape, fmt, typeName, domRow, ten, boDo,
    veChan: (...args) => ctx.veChan(...args), feeClear: (row, type) => ctx.feeClear(row, type), chuyenDi: on.chuyenDi });
  // Viên tháng, nút Cần xử lý, nhãn tạm tính đếm cả số đang chờ hỏi (loiCho) và dòng còn số chưa lưu (loiChuaLuu): đổi hai tập đó thì sổ vẽ lại một nhịp sau.
  let counted = '', countedFees = '';
  // Gõ lại đúng số cũ của ô phí mà sổ vừa đọc có số khác, màn chưa kịp vẽ: người gõ tưởng ô đang là số mình gõ. Nói như trang hôm nay.
  function goLaiSoCu() {
    const g = s.goLai;
    s.goLai = null;
    if (!g || !ctx.snapshot) return;
    const dang = SoKhachV7LoiO.docSo(ctx.snapshot, model.legacyShown).cells.get(`${g.addr.row}|${g.addr.col}`) ?? null;
    if (dang !== g.value) ctx.feeChanged(g.addr.row, g.addr.col.slice(4), BigInt(g.value));
  }
  function after() {
    goLaiSoCu();
    gui?.day?.();
    noiPhiThoi();
    paint();
    paintStopped();
    paintFoot();
    const asks = s.outbox.filter(c => c.state === 'ask'), said = c => `${khoa(c.addr)}=${c.value}`;
    // fitWaits: cột phí nới tại chỗ cho vừa số chờ kèm dấu hỏi; vẽ lại cả sổ phải đợi người dùng gõ xong ô khác. Cột giá thì đợi lần vẽ đó.
    const fees = asks.filter(c => c.addr.col !== 'price').map(said).join();
    if (fees !== countedFees) { countedFees = fees; ctx.fitWaits(); }
    const now = [...asks.map(said), ...loiChuaLuu().map(x => x.key)].join();
    if (now !== counted) { counted = now; ctx.paintSoon(); }
  }

  /** Cửa để phần khác (dán, đổi ngày, khung ô Khác) đưa việc vào lõi: chạy job(on), vẽ lại, gửi, đưa tiêu điểm theo nếu lõi dời con trỏ; trả đúng thứ job trả. */
  // xuongHang: gõ theo hàng vừa xuống giá hàng kế (so-khach-v7-go-hang.js): tiêu điểm tới chỗ lõi đứng, kể cả ô dừng khi lõi vừa dừng.
  function loiViec(job, xuongHang = false) {
    const truoc = s.active && khoa(s.active), ra = job(on);
    after();
    if (xuongHang || (s.active && khoa(s.active)) !== truoc) go();
    if (xuongHang) doneNotice({ col: 'price' });
    return ra;
  }

  // Lượt dán có thể bị trả lại: số thừa ngoài bảng nêu ngay lúc bấm Ghi; bị trả mà hơn ba số thì dòng tổng nêu đủ (đầu sổ nêu ba, HANG-DOI-GIU-SO-01 (5)).
  const loiSapDan = (list, from) => {
    const du = [...root.querySelectorAll('.paste-review [data-du]')].map(el => el.dataset.du), col = from.dataset.feeType ? `fee:${from.dataset.feeType}` : 'price', thang = s.thangXem;
    if (du.length) loiViec(on => on.pasteAt([[{ row: list.at(-1).key.replace('-', ':'), col }, '']], { du })); const truoc = s.lanDan;
    return sent => { if ((!sent || s.lanDan === truoc) && list.length + du.length > 3) loiViec(on => on.traDan(list.map(x => ({ addr: { row: x.key.replace('-', ':'), col }, value: x.value })), thang)); }; };

  // ---- tiêu điểm ----
  let moving = false, drawing = 0, press = 0, askedAt = -1;
  // Đưa tiêu điểm tới chỗ lõi đang đứng. Lõi đã dừng (s.active null) thì tới ô dừng: số gõ tiếp vào khay.
  function go() {
    const o = s.active;
    if (o?.row === DUNG && o.col !== 'price') { shut(); if (root.contains(document.activeElement)) document.activeElement.blur(); return; }
    // Chỗ về nằm ở tháng khác (trả lời một số chờ của tháng này xong): sang tháng đó như trang hôm nay.
    const month = o && (o.row === DUNG ? o.thang : s.thang.get(o.row));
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
  document.addEventListener('keydown', event => {
    tab = event.key !== 'Tab' ? 'back' : event.shiftKey ? 'up' : 'on';
    if (event.key === 'Escape' && event.target.closest?.('.fee-drawer,td.fee-other')) on.moi();   // Esc ở khung hay ô Khác: lượt gõ mới
  }, true);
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
    // Khung ô Khác không cắt số đang gõ dở ở khay: phím của nó có thể đang đi vào khay từ chính khung đó, khung vẽ lại thì tiêu điểm về ô của nó.
    if (el.closest?.('.note-box,.cn-menu,.fee-drawer')) { if (s.draft || s.loose && !el.closest('.fee-drawer')) leave(); else shut(); return; }
    const o = addrOf(el);
    // Con trỏ còn đứng ở ô lõi không giữ (s.tro.at) mà ra khỏi bảng cũng là rời bảng: không thì dòng đó bị giữ lại khi lọc.
    if (!o) { const cho = choNgang(el); if (cho || engaged() || s.tro.at) { leave(cho, tab); if (s.active) go(); } return; }   // lõi dừng thì tiêu điểm tới ô dừng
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
    const left = ctx.loiHang().some(h => h.owes && loi.shown({ row: coreRow(h.row), col: 'price' }) === null) || s.outbox.some(c => c.state === 'ask' || c.source === 'paste');   // cột vừa dán chưa vào sổ thì chưa đủ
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
    on.enter(true);   // ô đã mở: Enter ở số chờ chưa gõ gì là xem xong, đi tiếp theo luật con trỏ (số vẫn chờ)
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
    } else if (key === '-' && editable && !s.loose && o.col !== 'price') {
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
      if (editable && !s.loose) openCell(o); else move('enter');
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
      // Ô dừng hết câu để đóng thì Esc đi tiếp cho lọc: mỗi lần Esc đóng một thứ.
      if (asked || o.row === DUNG && (s.loose || s.notices.some(x => x.giay?.month === s.thangXem))) swallow(event);
      const at = s.active && khoa(s.active), dangHoi = Boolean(asked);
      shut();
      if (o.row === DUNG) {
        if (!s.active && s.cho) on.stop(s.het);   // đã dừng vì không chắc: đứng ở ô dừng mà giấy vẫn không chắc, chỉ bấm chọn ô mới làm chắc lại
        if (s.loose) on.esc(); else on.read();   // đọc xong câu thì bỏ; số chưa biết của ô nào thì giữ
        if (!s.active) on.click(STOP);
      } else if (dangHoi || !waiting || s.draft || s.loose) on.esc();   // câu hỏi đã đóng thì Esc nữa không đưa đi đâu
      after();
      if ((s.active && khoa(s.active)) !== at) go();   // cả khi lõi vừa dừng (s.active null): ô được tô là ô nhận chữ số
    } else if (key === 'Delete' || key === 'Backspace') {
      // Đang chọn một vùng ô phí thì phím xóa là của cả vùng (so-khach-v7-fee-ui.js).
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
  const dangGhep = SoKhachV7LoiBoGo.nghe(root, box => keyInBox({ key: 'Enter', preventDefault() {}, stopImmediatePropagation() {} }, addrOf(box), box));
  root.addEventListener('keydown', event => {
    const el = event.target;
    if (event.key === 'Tab' && el.matches?.('.odd-count') && !suaDuoc(s.active ?? STOP)) { swallow(event); go(); return; }
    // Chữ số không phải việc của một nút ở hàng chuyến hay dòng tổng: về ô dừng mà nhận, để Enter kế tiếp không bấm nút. Nút của một câu hỏi thì để yên.
    if (/^[0-9]$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey && el.matches?.('.trip-list tr[data-row] button:not([data-loi-nut]),tr.subtotal button')) {
      on.stop(el.closest('tr.subtotal') ? s.het : { col: 'price', end: false }); go();
      keyOnCell(event, STOP); return;
    }
    const o = addrOf(el), composing = dangGhep(event);
    if (!o || composing ||event.ctrlKey || event.metaKey || event.altKey || el.closest('button,[data-loi-nut]')) return;
    // Sổ đã đọc lại mà chưa vẽ (chuột còn giữ): dòng nào còn nhận giá, hàng nào giấy có thể không có đã khác trước khi phím này tới lõi.
    if (ctx.snapshot !== daVeTu) loiLoc();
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

  // ---- ô lõi không giữ (chữ, ngày): Enter xuống ô cùng cột hàng dưới, ↑ ↓ sang ô cùng cột (so-khach-v7-edit-ui.js, go-hang gọi) ----
  // Chỗ đứng của một ô bảng theo luật con trỏ: { row: 'trip-11', null là ô dừng; col: 'price' | 'route/pickup' | tên cột }.
  function choCua(el) {
    const td = el?.closest?.('td');
    if (!td || !root.contains(td) || el.closest('button,a,label')) return null;
    if (td.matches('.unit-total')) return { row: null, col: 'price' };
    const row = td.closest('.trip-list tr[data-row]')?.dataset.row, part = el.closest('.route-cell [data-field]');
    if (!row) return null;
    const col = part ? `route/${part.dataset.field}` : columns.keys()[td.cellIndex] ?? '';
    return { row, col: col === 'unit_price_vnd' ? 'price' : col };
  }
  function oCua({ row, col }) {
    if (row === null) return col === 'price' ? root.querySelector('td.unit-total') : null;
    const tr = root.querySelector(`.trip-list tr[data-row="${CSS.escape(row)}"]`);
    return col.startsWith('route/') ? tr?.querySelector(`.route-cell [data-field="${col.slice(6)}"]`) ?? null
      : tr?.cells[columns.keys().indexOf(col === 'price' ? 'unit_price_vnd' : col)] ?? null;
  }
  // Hàng kế không có ô cùng cột thì tới ô dừng: số gõ tiếp không được vào chuyến khác. Lõi biết chỗ mới ở focusin (arrived).
  function toi(cho) {
    const cell = oCua(cho) ?? root.querySelector('td.unit-total');
    if (!cell) return;
    if (cell.matches('.unit-total')) card().classList.add('has-stop'); else if (card().matches('.is-todo')) cell.closest('tr').classList.add('todo-row');
    const target = cell.querySelector('input:not([readonly],[type="checkbox"])') ?? cell;   // ô còn mở vì gõ sai thì vào ô nhập
    if (target === cell && !cell.hasAttribute('tabindex')) cell.tabIndex = -1;
    target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    target.focus({ preventScroll: true });
  }
  function enterFrom(cell) {
    const from = choCua(cell);
    if (!from) { cell?.focus(); return; }
    // Hết hàng: cột phí ra khỏi bảng, cột khác đứng yên.
    const below = Move.below(ctx.loiHang(), from, locViec());
    toi(below.row === null && from.col !== 'price' && !oCua(from)?.matches('td.fee.own') ? from : below);
  }
  // true khi có hàng để sang.
  function arrowFrom(cell, way) {
    const from = choCua(cell), row = from && Move.step(ctx.loiHang(), from, way, locViec());
    if (!row || !oCua({ ...from, row })) return false;
    toi({ ...from, row });
    if (oCua({ ...from, row }).matches('td.fee-other')) on.moi();
    return true;
  }

  // ---- chuột ----
  function nextWaiting() {
    // Số gõ dở ở chỗ sổ không nhận thì xong rồi: để dở là sổ hoãn vẽ, nút không sang được tháng khác.
    if (s.loose) leave();
    on.turn(shownMonth());
    const waiting = () => s.outbox.filter(c => c.state === 'ask' && cellAt(c.addr)).map(c => ({ o: c.addr, el: cellAt(c.addr) }))
      .sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    let list = waiting();
    if (!list.length) {
      const month = s.outbox.filter(c => c.state === 'ask').map(c => c.saw.month).sort()[0];
      if (!month || !ctx.goMonth(month)) return;
      on.anchor(shownMonth());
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
    else if (kind === 'giu' || kind === 'bo') {
      // Bỏ số ở một ô là bỏ luôn các số bị từ chối trước nó ở đúng ô đó: chính người dùng đã gõ số sau thay chúng.
      if (notice?.kind === 'xung-dot') for (const x of s.notices.filter(y => y.kind === 'xung-dot' && y.at < notice.at && khoa(y.addr) === khoa(notice.addr))) on.dismiss(x.id);
      on.dismiss(id);
    }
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
    if (!o) { if (event.detail && el.closest('td.fee-other')) on.moi(); return; }   // bấm chuột mở khung là lượt gõ mới; Enter ở ô Khác thì không
    // Shift, Ctrl, ⌘, Alt + bấm không mở ô nhập nào (mục 10 điểm 13). stopPropagation chứ không chặn hẳn: copy-ui còn nghe ở pha capture để chọn vùng.
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) { if (!el.closest('button,a,label')) event.stopPropagation(); return; }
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
  let onOther = null;    // dòng của ô Khác đang có tiêu điểm: gõ số ở đó ra tiền mà lõi không giữ ô đó
  let agreeing = null;   // đang đứng ở nút đồng ý của câu này
  ctx.leaveChecks.push(() => s.outbox.length > 0 || s.draft !== null || s.loose !== '' || s.mo.size > 0 || boDo.size > 0 || s.notices.some(x => x.value !== null));
  function loiTruocVe() {
    if (drawing++) return;
    const now = document.activeElement;
    held = Boolean(now && root.contains(now) && (addrOf(now) || now.closest('.price-ask')));
    agreeing = now?.matches?.('.price-yes') && asked ? asked.said : null;
    onOther = now && root.contains(now) ? now.closest('td.fee-other')?.closest('tr').dataset.row ?? null : null;
    shut();
    // Gỡ ô nhập trước: sổ không coi là chữ gõ dở bị vẽ đè, vẽ xong mở lại từ lõi.
    for (const box of root.querySelectorAll('input[data-loi]')) { const td = box.closest('td'); box.blur = () => {}; td.innerHTML = original.get(td)?.html ?? ''; }
    opened = null;
  }
  function loiSauVe() {
    if (--drawing) return;
    ve.boVeCu();
    feed();
    ve.daVe(s.outbox.map(c => c.id));
    // Cột vừa bị bỏ khỏi bảng mà khoản còn: thôi chờ và nói rõ.
    for (const c of s.outbox.filter(x => x.state === 'ask' && x.addr.col !== 'price')) {
      if (cellAt(c.addr) || !root.querySelector(`.trip-list tr[data-row="${CSS.escape(domRow(c.addr.row))}"]`)) continue;
      ctx.feeLost(c.addr.row, c.addr.col.slice(4), c.value === null ? null : BigInt(c.value));
      on.forget(c.addr);
    }
    catChuSai();
    // Cột phí con trỏ đang đứng vừa bị bỏ mà hàng còn: dừng hẳn, kẻo số gõ tiếp vẫn vào chuyến đó.
    const o = s.active;
    if (o && o.row !== DUNG && o.col !== 'price' && !s.draft && !cellAt(o) && root.querySelector(`.trip-list tr[data-row="${CSS.escape(domRow(o.row))}"]`)) on.stop({ col: 'price', end: false });
    // Ô Khác đang đứng: dòng rời bảng thì dừng như ô lõi giữ mất dòng (NHAP-LIEU-01 (11)); dòng còn thì bộ lọc nào cũng chưa được giấu nó.
    const other = onOther && root.querySelector(`.trip-list tr[data-row="${CSS.escape(onOther)}"]>td.fee-other`), lost = Boolean(onOther) && !other;
    if (lost) on.lost(); else if (other && card().matches('.is-todo')) other.closest('tr').classList.add('todo-row');
    after();
    if (!held && !lost) return;
    go();
    if (s.active && s.draft && khoa(s.draft.addr) === khoa(s.active)) openCell(s.active, true);
    // Câu y nguyên thì đứng yên ở nút đồng ý; câu đổi thì ở lại ô: Enter không được đồng ý với câu chưa đọc.
    if (agreeing !== null && asked?.said === agreeing) asked.focusYes();
  }
  const loiDangLuu = td => { const o = addrOf(td); return Boolean(o) && s.outbox.some(c => c.state !== 'ask' && c.op !== 'add' && khoa(c.addr) === khoa(o)); };
  const loiGiu = (month, row) => Move.holds(s.tro, month, coreRow(row)) || coreRow(row) === s.active?.row;
  const loiCho = () => s.outbox.filter(c => c.state === 'ask' && c.addr.col === 'price').map(c => ({ key: domRow(c.addr.row), month: c.saw.month, value: c.value }));
  const loiPhiCho = () => s.outbox.filter(c => c.state === 'ask' && c.addr.col !== 'price').map(c => ({ row: domRow(c.addr.row), type: c.addr.col.slice(4),
    count: ctx.feeClear(c.addr.row, c.addr.col.slice(4))?.count ?? 1, amount: c.value === null ? null : BigInt(c.value) }));
  Object.assign(ctx, { loiSapDan, loiViec,loiTruocVe, loiSauVe, loiDangLuu, loiGiu, loiCho, loiPhiCho, loiChuaLuu, loiLoc, enterFrom, arrowFrom });
};
