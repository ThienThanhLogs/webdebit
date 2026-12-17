/* Trang Chưa giá (CHUA-GIA-01, specs/chua-gia-01.md): mọi chuyến chưa có đơn giá của mọi sổ trong một bảng, cho người nhập.
 * Đọc GET /api/v7/dashboard (sổ nào còn chuyến chưa giá) rồi GET /api/v7/ledger từng sổ, vẽ dần. Giá gợi ý nằm sẵn trong ô, chữ nhạt;
 * chỉ hàng được tích mới ghi. Gõ giá, hoặc Enter ở ô, thì hàng tự tích. Bấm "Ghi" gửi từng chuyến bằng lệnh ghi giá đang có
 * (POST /api/v7/trips/price), xong có Hoàn tác. Phép tính tiền ở chua-gia-model.js. */
(() => {
  'use strict';
  const F = CongNoFormat, T = globalThis.InboxTable, G = globalThis.ChuaGiaModel;
  const { esc } = F;
  const root = document.getElementById('chua-gia');
  const notice = document.getElementById('cg-notice');
  const writeButton = document.getElementById('cg-write');
  // books: id → { id, label, count, ledger, rows, failed, message }. typed: mã chuyến → giá người gõ. picked: mã chuyến → giá lúc tích
  // (booking đổi sau đó thì giá đã nhận vẫn giữ nguyên). stale: vừa ghi mà chưa đọc lại được sổ nên số còn nợ không hiện.
  // bad: khóa ô → { text, note, price? }: chữ chưa dùng được; có `price` là đọc được nhưng ngoài khoảng thường gặp, chờ người tự tích.
  // unknown: mã chuyến → thân lệnh đã gửi mà chưa rõ kết quả (mất mạng).
  const state = { books: new Map(), typed: new Map(), picked: new Map(), bad: new Map(), open: new Set(), unknown: new Map(), year: '', failed: false,
    loadedAt: 0, reading: null, painting: false, busy: null, undo: [] };

  const hexKey = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
  const rowKey = (book, row) => `r:${book.id}:${row.key}`;
  const priceOf = (trip, row) => state.typed.get(trip.id) ?? state.picked.get(trip.id) ?? row.suggest;
  const picksOf = book => (book.rows ?? []).flatMap(row => row.trips.filter(trip => state.picked.has(trip.id) && priceOf(trip, row))
    .map(trip => ({ trip, price: priceOf(trip, row) })));
  const tripCount = book => (book.rows ? book.rows.reduce((n, row) => n + row.trips.length, 0) : book.count);

  // ---- Vẽ ----
  // Ô của một hàng (hay một chuyến khi `trip`): mọi chuyến cùng giá thì hiện giá đó; khác nhau thì để trống, ghi "nhiều giá" bên dưới.
  function cellState(book, row, trip) {
    const trips = trip ? [trip] : row.trips, bad = state.bad.get(trip ? `t:${trip.id}` : rowKey(book, row));
    const prices = trips.map(item => priceOf(item, row)), same = prices.every(price => G.samePrice(price, prices[0]));
    const on = trips.filter(item => state.picked.has(item.id)).length;
    return { text: bad ? bad.text : same ? G.priceText(prices[0]) : '', note: bad ? bad.note : same ? '' : 'nhiều giá', wrong: Boolean(bad && !bad.price),
      ask: Boolean(bad?.price), usable: bad ? Boolean(bad.price) : prices.some(Boolean), all: on === trips.length, some: on > 0 && on < trips.length };
  }
  function priceCell(key, name) {
    return `<td class="cg-price"><input type="text" inputmode="text" autocomplete="off" data-cell="${esc(key)}" aria-label="Giá (triệu) ${esc(name)}"><span class="cg-note" data-note></span></td>`
      + `<td class="cg-pick"><label><input type="checkbox" data-pick="${esc(key)}" aria-label="Ghi giá ${esc(name)}"></label></td>`;
  }
  function rowHtml(book, row) {
    const key = rowKey(book, row), many = row.trips.length > 1, open = many && state.open.has(key);
    const last = row.last ? `${esc(G.priceText(row.last))}<small>${esc(G.dayRange([{ event_date: row.last.date }], state.year))}</small>` : '—';
    const trips = many ? `<button type="button" class="cg-trips" data-open="${esc(key)}" aria-expanded="${open}">${row.trips.length} chuyến ${T.icon(open ? 'up' : 'down', 14)}</button>` : esc(row.trips[0].container ?? '—');
    const day = list => esc(G.dayRange(list, state.year));
    return `<tr class="cg-row${G.differsFromLast(row) ? ' is-diff' : ''}"><td class="cg-route">${esc(row.label)}</td><td class="cg-cont">${trips}</td><td class="cg-day num">${day(row.trips)}</td>`
      + `<td class="cg-src num" data-label="Booking">${esc(row.booking || '—')}</td><td class="cg-src cg-last num" data-label="Chuyến trước">${last}</td>${priceCell(key, `${book.label}, ${row.label}`)}</tr>`
      + (open ? row.trips.map(trip => `<tr class="cg-row cg-sub"><td class="cg-route"></td><td class="cg-cont">${esc(trip.container ?? '—')}</td><td class="cg-day num">${day([trip])}</td>`
        + `<td class="cg-src"></td><td class="cg-src"></td>${priceCell(`t:${trip.id}`, trip.container ?? row.label)}</tr>`).join('') : '');
  }
  function bookHtml(book) {
    const locked = book.ledger ? G.lockedCount(book.ledger) : 0;
    const head = `<tr class="cg-book"><th scope="rowgroup" colspan="3"><a href="/so-khach-v7-live.html?customer=${book.id}&amp;loc=thieu-gia">${esc(book.label)}</a><span>${tripCount(book)} chuyến${locked ? ` · ${locked} chuyến tháng khóa` : ''}</span></th>`
      + `<td colspan="3" class="cg-debt num" data-debt></td><td class="cg-pick">${book.rows?.length ? `<label><input type="checkbox" data-pick-book="${book.id}" aria-label="Ghi giá mọi chuyến của ${esc(book.label)}"></label>` : ''}</td></tr>`;
    const line = (text, kind) => `<tr class="${kind}"><td colspan="7"${kind === 'cg-message' ? ' role="alert"' : ''}>${text}</td></tr>`;
    return head + (book.message ? line(esc(book.message), 'cg-message') : '')
      + (book.failed ? line(`Chưa đọc được sổ này. <button type="button" class="btn" data-retry="${book.id}">Thử lại</button>`, 'cg-message')
        : book.rows ? book.rows.map(row => rowHtml(book, row)).join('') : line('Đang đọc sổ…', 'cg-wait'));
  }
  const shown = () => [...state.books.values()].filter(book => !book.rows || book.rows.length || book.failed || book.message || G.lockedCount(book.ledger));
  function tableHtml(books) {
    return `<div class="cg-box"><table class="cg-table"><thead><tr><th>Tuyến</th><th>Chuyến</th><th class="num">Ngày</th><th class="num">Booking</th><th class="num">Chuyến trước</th><th class="num">Giá (triệu)</th><th class="cg-pick">Ghi</th></tr></thead>`
      + `${books.map(book => `<tbody data-book="${book.id}">${bookHtml(book)}</tbody>`).join('')}</table></div>`;
  }
  // Dựng lại bảng khi có sổ mới đọc xong; tiêu điểm và chữ đang gõ dở được đặt lại đúng ô.
  function paint() {
    const active = root.contains(document.activeElement) ? document.activeElement : null;
    const attr = active && ['data-cell', 'data-pick', 'data-pick-book', 'data-open'].find(name => active.hasAttribute(name)), value = attr && active.getAttribute(attr);
    const draft = attr === 'data-cell' && active.value !== active.dataset.shown ? { text: active.value, at: active.selectionStart } : null;
    const books = shown();
    state.painting = true;
    root.innerHTML = state.failed ? `<p class="cg-state" role="alert">${esc(F.loadError('chuyến chưa giá'))} <button type="button" class="btn" data-retry-all>Thử lại</button></p>`
      : books.length ? tableHtml(books) : `<p class="cg-state">${state.loadedAt ? 'Chuyến nào cũng đã có giá.' : 'Đang tải…'}</p>`;
    sync();
    const again = attr && root.querySelector(`[${attr}="${CSS.escape(value)}"]`);
    again?.focus({ preventScroll: true });
    if (again && draft) { again.value = draft.text; again.setSelectionRange(draft.at, draft.at); }
    state.painting = false;
  }
  const find = key => {
    for (const book of state.books.values()) for (const row of book.rows ?? []) {
      if (rowKey(book, row) === key) return { book, row, trip: null };
      const trip = row.trips.find(item => `t:${item.id}` === key);
      if (trip) return { book, row, trip };
    }
    return null;
  };
  // Điền số, dấu tích, nợ trước → sau vào bảng đang có, không dựng lại DOM: người đang gõ không mất con trỏ.
  function sync() {
    const busy = state.busy !== null;
    for (const input of root.querySelectorAll('[data-cell]')) {
      const { book, row, trip } = find(input.dataset.cell), cell = cellState(book, row, trip);
      const typing = input === document.activeElement && input.dataset.shown !== undefined && input.value !== input.dataset.shown;
      if (!typing) input.value = cell.text;
      input.dataset.shown = cell.text;
      input.classList.toggle('is-on', cell.all);
      input.classList.toggle('is-bad', cell.wrong);
      input.setAttribute('aria-invalid', String(cell.wrong));
      input.disabled = busy;
      const line = input.closest('tr'), note = line.querySelector('[data-note]'), pick = line.querySelector('[data-pick]');
      note.textContent = cell.note;
      note.classList.toggle('is-ask', cell.ask);
      note.classList.toggle('is-bad', cell.wrong);
      pick.checked = cell.all; pick.indeterminate = cell.some; pick.disabled = busy || !cell.usable;
    }
    const plans = [];
    for (const book of state.books.values()) {
      const body = book.ledger && root.querySelector(`tbody[data-book="${book.id}"]`);
      if (!body) continue;
      const picks = picksOf(book), plan = G.bookPlan(book.ledger, picks);
      plans.push(plan);
      body.querySelector('[data-debt]').innerHTML = plan.before === null || book.stale ? '' : `Còn nợ ${T.million(plan.before)}${plan.count ? ` → <b>${T.million(plan.after)}</b>${plan.vat ? ' chưa VAT' : ''}` : ''}`;
      const all = body.querySelector('[data-pick-book]'), able = book.rows.flatMap(row => row.trips.filter(trip => priceOf(trip, row))).length;
      if (all) { all.checked = able > 0 && picks.length === able; all.indeterminate = picks.length > 0 && picks.length < able; all.disabled = busy || !able; }
    }
    const count = plans.reduce((n, plan) => n + plan.count, 0);
    document.getElementById('cg-added').textContent = count ? `+${T.million(G.sum(plans.map(plan => plan.added)))} triệu` : '';
    writeButton.textContent = busy ? `Đang ghi ${state.busy.done}/${state.busy.total}` : count ? `Ghi ${count} chuyến` : 'Ghi giá';
    writeButton.disabled = busy || !count;
    const books = shown(), waiting = books.filter(book => !book.rows && !book.failed).length;
    document.getElementById('cg-count').textContent = !books.length ? ''
      : `${books.reduce((n, book) => n + tripCount(book), 0)} chuyến · ${books.length} sổ${waiting ? ` · còn đọc ${waiting} sổ` : ''}`;
  }
  function tell(html, warn = false) {
    notice.innerHTML = html ? `<div class="cg-result${warn ? ' is-warn' : ''}" role="${warn ? 'alert' : 'status'}">${html}</div>` : '';
  }

  // ---- Đọc ----
  const readLedger = id => CongNoNet.fetchJson(`/api/v7/ledger?customer=${id}`, { what: 'sổ khách' });
  function forget(id) { state.typed.delete(id); state.picked.delete(id); state.bad.delete(`t:${id}`); state.unknown.delete(id); }
  async function loadBook(book) {
    try {
      const ledger = await readLedger(book.id);
      Object.assign(book, { ledger, rows: G.rows(ledger), failed: false, stale: false });
      // Chuyến vừa được người khác hay máy ghi giá thì bỏ dấu tích và giá đã gõ của nó.
      const left = new Set(book.rows.flatMap(row => row.trips.map(trip => trip.id)));
      for (const trip of ledger.trips ?? []) if (!left.has(trip.id)) forget(trip.id);
    } catch { if (!book.ledger) book.failed = true; }
    paint();
  }
  async function each(list, limit, work) {
    const queue = [...list];
    await Promise.all(Array.from({ length: limit }, async () => { while (queue.length) await work(queue.shift()); }));
  }
  /** Mỗi lúc một lượt đọc; đang ghi thì thôi. `asked`: người bấm nút Đọc lại, nên đọc lỗi phải nói ra. */
  function load(asked = false) {
    if (state.busy) return null;
    return state.reading ??= readAll(asked).finally(() => { state.reading = null; });
  }
  async function readAll(asked) {
    try {
      const [dashboard, customers] = await Promise.all([CongNoNet.fetchJson('/api/v7/dashboard', { what: 'chuyến chưa giá' }), CongNoNet.customers().catch(() => null)]);
      const labels = F.customerLabels(customers?.customers ?? []);
      const list = dashboard.todo.missing_price.map(item => ({ id: item.customer_id, count: item.count, label: labels.get(String(item.customer_id)) ?? item.name }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi'));
      // Sổ đang có trên màn giữ nguyên chỗ, sổ mới vào cuối: bảng không nhảy dưới tay người đang gõ.
      const now = new Map(list.map(item => [item.id, item]));
      const kept = [...state.books.values()].filter(book => now.has(book.id)).map(book => Object.assign(book, now.get(book.id), { message: '' }));
      const fresh = list.filter(item => !state.books.has(item.id)).map(item => ({ ...item, ledger: null, rows: null, failed: false, message: '' }));
      state.books = new Map([...kept, ...fresh].map(book => [book.id, book]));
      Object.assign(state, { year: String(dashboard.as_of ?? '').slice(0, 4), failed: false, loadedAt: Date.now() });
      paint();
      await each(state.books.values(), 4, loadBook);
    } catch {
      state.failed = !state.loadedAt;
      if (asked && state.loadedAt) tell(`<span>${esc(F.loadError('chuyến chưa giá'))}</span>`, true);
      paint();
    }
  }

  // ---- Gõ giá, tích ----
  /** Nhận chữ trong ô. Trả false khi ô còn phải sửa, hoặc giá lạ còn chờ người tự tích. */
  function commit(input) {
    const key = input.dataset.cell;
    if (input.value === input.dataset.shown) return !state.bad.has(key);
    const { book, row, trip } = find(key), trips = trip ? [trip] : row.trips, text = input.value.trim();
    state.bad.delete(rowKey(book, row));
    for (const item of trips) forget(item.id);
    if (text) {
      try {
        const price = G.readPrice(text);
        if (price.fee != null && trips.some(item => item.other_fee_vnd != null)) throw Error('Chuyến đã có phụ phí, chỉ gõ đơn giá');
        for (const item of trips) state.typed.set(item.id, price);
        if (G.doubt(price)) state.bad.set(key, { text: G.priceText(price), note: `${F.full(price.unit)}${price.fee == null ? '' : ` + ${F.full(price.fee)}`}?`, price });
        else for (const item of trips) state.picked.set(item.id, price);
      } catch (error) { state.bad.set(key, { text, note: error.message }); }
    }
    input.dataset.shown = input.value;
    sync();
    return !state.bad.has(key);
  }
  function pick(key, on) {
    const { row, trip } = find(key);
    if (on && state.bad.get(key)?.price) state.bad.delete(key);   // tự tay tích là đã xem câu hỏi đơn vị (GIA-DON-VI-01)
    // Tích cả hàng không nhận hộ chuyến đang gõ sai hay còn câu hỏi ở dòng riêng của nó.
    for (const item of trip ? [trip] : row.trips) {
      const price = on && (trip || !state.bad.has(`t:${item.id}`)) ? priceOf(item, row) : null;
      if (price) state.picked.set(item.id, price); else state.picked.delete(item.id);
    }
    sync();
  }
  // Tích cả sổ bỏ qua ô sai, ô còn câu hỏi đơn vị và hàng booking khác chuyến trước (chữ vàng): những hàng đó phải tự tay xem. Không còn
  // gì để tích thêm thì bấm lần nữa là bỏ tích cả sổ.
  function pickBook(book, on) {
    const priced = list => list.flatMap(row => row.trips.map(trip => [trip.id, priceOf(trip, row)]).filter(([, price]) => price));
    const easy = book.rows.filter(row => !state.bad.has(rowKey(book, row)) && (!G.differsFromLast(row) || row.trips.every(trip => state.typed.has(trip.id))));
    const more = on ? priced(easy).filter(([id]) => !state.picked.has(id) && !state.bad.has(`t:${id}`)) : [];
    if (more.length) for (const [id, price] of more) state.picked.set(id, price); else for (const [id] of priced(book.rows)) state.picked.delete(id);
    sync();
  }
  function move(input, step) {
    const cells = [...root.querySelectorAll('[data-cell]:not(:disabled)')], next = cells[cells.indexOf(input) + step];
    if (next) next.focus(); else if (step > 0) writeButton.focus();
  }

  // ---- Ghi ----
  // Mỗi chuyến một lệnh; trong một sổ ghi lần lượt, lệnh sau mang phiên bản lệnh trước trả về. Mất mạng giữa chừng: giữ nguyên lệnh chưa rõ
  // (cùng khóa chống trùng), lần bấm Ghi sau gửi lại đúng lệnh đó. Sổ vừa bị người khác hay máy đổi: đọc lại, chuyến vẫn chưa giá thì ghi tiếp.
  async function send(body) {
    const response = await fetch('/api/v7/trips/price', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const answer = await response.json();
    return { ...answer, ok: response.ok && Number.isInteger(answer.version) };
  }
  async function writeBook(book) {
    const done = [], picks = picksOf(book), sameAsSent = ({ trip, price }) => {
      const sent = state.unknown.get(trip.id);
      return sent && sent.unit_price_vnd === price.unit && sent.other_fee_vnd === G.command(book.ledger, trip, price, '').other_fee_vnd ? sent : null;
    };
    const queue = picks.map(item => ({ ...item, body: sameAsSent(item) })).sort((a, b) => Boolean(b.body) - Boolean(a.body));
    let ledger = book.ledger, retried = 0, taken = 0, lost = false;
    book.message = '';
    while (queue.length) {
      const { trip, price } = queue[0], body = queue[0].body ?? G.command(ledger, trip, price, hexKey());
      let answer;
      try { answer = await send(body); } catch { state.unknown.set(trip.id, body); lost = true; break; }
      if (answer.ok) {
        done.push({ id: trip.id, key: body.idempotency_key, price });
        ledger = { ...ledger, version: answer.version, trips: ledger.trips.map(item => (item.id === trip.id
          ? { ...item, unit_price_vnd: body.unit_price_vnd, other_fee_vnd: body.other_fee_vnd, is_missing_price: false } : item)) };
        forget(trip.id); queue.shift(); state.busy.done += 1; retried = 0; sync();
        continue;
      }
      state.unknown.delete(trip.id);
      if (answer.error !== 'STALE_LEDGER' || retried >= 2) { book.message = answer.message ?? 'Chưa ghi được.'; break; }
      retried += 1;
      try { ledger = await readLedger(book.id); } catch { book.message = 'Sổ vừa đổi mà chưa đọc lại được.'; break; }
      const open = new Set((ledger.trips ?? []).filter(item => T.isMissing(item) && item.editable === true).map(item => item.id));
      for (const item of queue) item.body = null;
      const gone = queue.filter(item => !open.has(item.trip.id)).length;
      queue.splice(0, queue.length, ...queue.filter(item => open.has(item.trip.id)));
      taken += gone; state.busy.total -= gone;
    }
    if (taken) book.message = `${taken} chuyến vừa được ghi giá ở chỗ khác. ${book.message}`.trim();
    // Chuyến đã ghi rời bảng ngay cả khi lượt đọc lại sau đây lỗi.
    // Danh sách hàng đổi thì phải vẽ lại ngay: sổ khác còn đang ghi vẫn gọi sync() trên bảng này.
    if (done.length) { Object.assign(book, { ledger, rows: G.rows(ledger), stale: true }); paint(); }
    return { book, done, version: ledger.version, lost };
  }
  async function write() {
    const picked = () => [...state.books.values()].filter(book => picksOf(book).length), size = list => list.reduce((n, book) => n + picksOf(book).length, 0);
    if (state.busy || !picked().length) return;
    state.busy = { done: 0, total: size(picked()) };   // khóa ô ngay; sổ còn đang đọc thì chờ đọc xong rồi mới gửi
    tell(''); sync();
    await state.reading;
    const books = picked(), results = [];
    state.busy.total = size(books);
    await each(books, 3, async book => { results.push(await writeBook(book)); });
    const wrote = results.filter(result => result.done.length), count = state.busy.done, lost = results.some(result => result.lost), stopped = books.filter(book => book.message).length;
    state.busy = null;
    state.undo = wrote.map(result => ({ id: result.book.id, version: result.version, done: result.done, key: null }));
    tell(`<span>${[count ? `Đã ghi ${count} chuyến · ${wrote.length} sổ` : 'Chưa ghi được chuyến nào', stopped && `${stopped} sổ cần xem lại`,
      lost && 'mất kết nối, bấm Ghi để gửi tiếp (không ghi trùng)'].filter(Boolean).join(' · ')}</span>${count ? '<button type="button" class="btn" data-undo>Hoàn tác</button>' : ''}`, lost || stopped > 0);
    await each(books, 4, loadBook);
  }
  async function undo() {
    const list = state.undo, left = [];
    if (state.busy || !list.length) return;
    const size = items => items.reduce((n, item) => n + item.done.length, 0);
    const send = item => CongNoNet.postJson('/api/v7/sheet/batch/undo', { customer_id: item.id, expected_version: item.version,
      idempotency_key: item.key ??= crypto.randomUUID(), command_keys: item.done.map(entry => entry.key) }, { what: 'kết quả hoàn tác' });   // mất mạng thì lần sau gửi đúng lệnh cũ
    let message = '';
    state.busy = { done: 0, total: size(list) }; sync();
    await state.reading;
    await each(list, 3, async item => {
      try {
        let answer;
        try { answer = await send(item); } catch (error) {
          if (error.code !== 'STALE_LEDGER') throw error;
          // Sổ có thêm việc khác từ lúc ghi: đọc phiên bản mới rồi gửi lại một lần. Máy chủ tự từ chối nếu giá của chính các chuyến này đã đổi.
          Object.assign(item, { version: (await readLedger(item.id)).version, key: null });
          answer = await send(item);
        }
        if (answer.complete !== true) throw Error(answer.message ?? 'Chưa hoàn tác hết, mở sổ để xem.');
        for (const entry of item.done) state.typed.set(entry.id, entry.price);   // giá quay lại ô, chưa tích, để sửa rồi ghi lại
      } catch (error) { left.push(item); message = CongNoNet.messageOf(error); }
    });
    state.busy = null; state.undo = left;
    const back = size(list) - size(left);
    tell(left.length ? `<span>${back ? `Đã hoàn tác ${back} chuyến. ` : ''}${esc(message)}</span><button type="button" class="btn" data-undo>Thử lại</button>` : `<span>Đã hoàn tác ${back} chuyến</span>`, left.length > 0);
    await load();
  }

  // ---- Sự kiện ----
  root.addEventListener('focusin', event => { if (event.target.matches('[data-cell]') && !state.painting) event.target.select(); });
  root.addEventListener('focusout', event => { if (event.target.matches('[data-cell]') && !state.painting) commit(event.target); });
  root.addEventListener('keydown', event => {
    const input = event.target.closest('[data-cell]');
    if (!input || event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      const untouched = input.value === input.dataset.shown;
      if (!commit(input)) { input.select(); return; }
      if (untouched && input.value) pick(input.dataset.cell, true);   // Enter trên giá gợi ý: nhận giá đó
      move(input, 1);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (commit(input)) move(input, event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Escape') { input.value = input.dataset.shown; input.select(); }
  });
  root.addEventListener('change', event => {
    if (event.target.matches('[data-pick]')) pick(event.target.dataset.pick, event.target.checked);
    else if (event.target.matches('[data-pick-book]')) pickBook(state.books.get(Number(event.target.dataset.pickBook)), event.target.checked);
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.open) {
      if (!state.open.delete(button.dataset.open)) state.open.add(button.dataset.open);
      paint();
    } else if (button.dataset.retry) { const book = state.books.get(Number(button.dataset.retry)); book.failed = false; paint(); loadBook(book); }
    else if (button.hasAttribute('data-retry-all')) load();
  });
  notice.addEventListener('click', event => { if (event.target.closest('[data-undo]')) undo(); });
  writeButton.addEventListener('click', write);
  document.getElementById('refresh-data').addEventListener('click', () => load(true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - state.loadedAt > 60_000) load(); });
  window.addEventListener('beforeunload', event => { if (state.picked.size || state.busy) event.preventDefault(); });
  load();
})();
