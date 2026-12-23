(() => {
  'use strict';
  // Báo cáo tháng (BAO-CAO-THANG-04, specs/v7-bao-cao-thang.md). Hai việc: web có thiếu chuyến booking nào không; tháng này có khách nào,
  // chuyến nào, giá bao nhiêu. Một tờ, mỗi chuyến một dòng, gom theo khách. Chỉ xem. Phần tính ở bao-cao-thang-model.js.
  const F = CongNoFormat;
  const M = BaoCaoThangModel;
  const { esc, monthTitle } = F;
  const $ = id => document.getElementById(id);
  const root = $('bao-cao');
  const svg = body => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const ICON = { prev: svg('<path d="M15 6l-6 6 6 6"/>'), next: svg('<path d="M9 6l6 6-6 6"/>') };

  const query = new URLSearchParams(location.search);
  const kept = history.state ?? {};
  // Địa chỉ giữ tháng, nút lọc và "Thu gọn hết" để tải lại hay gửi link ra cùng màn. Chữ đang tìm và khách thu, mở lẻ là tên khách nên để ở
  // history.state, không để trên địa chỉ. `webchua=1` (nút Xem ở Sổ khách) và `lech=1` là địa chỉ cũ của "Web thiếu".
  const state = {
    month: M.MONTH.test(query.get('month') ?? '') ? query.get('month') : null,
    show: M.SHOWS.includes(query.get('viec')) ? query.get('viec') : query.get('webchua') === '1' || query.get('lech') === '1' ? 'thieu' : null,
    find: typeof kept.find === 'string' ? kept.find : '',
    fold: { shut: query.get('gon') === '1', flip: new Set(Array.isArray(kept.flip) ? kept.flip : []) },
    body: null, groups: [], why: null,   // why: { month, reasons } | { month, loading } | { month, error }
  };
  // Lọc hay tìm thì mở mọi khách còn lại để thấy ngay dòng khớp; thu gọn lúc đó tính riêng, bỏ lọc là về đúng tờ đang xem.
  let found = { shut: false, flip: new Set() };
  const narrowed = () => Boolean(state.show || state.find.trim());
  const fold = () => (narrowed() ? found : state.fold);
  const isOpen = key => fold().shut === fold().flip.has(key);
  let turn = 0, whyTurn = 0;

  // QUYEN-01: người dùng không mở được trang quản lý (Khách, Việc cần làm); hỏi quyền lúc vẽ.
  const isAdmin = () => globalThis.AppNav?.isAdmin() ?? true;
  const ledgerHref = book => `/so-khach-v7-live.html?customer=${encodeURIComponent(book)}&amp;month=${esc(state.body.month)}`;
  const dayMonth = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
  const number = value => F.money(String(value));
  const timeText = iso => {
    const at = new Date(iso);
    if (!iso || Number.isNaN(at.getTime())) return '';
    const part = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: false }).formatToParts(at);
    const get = type => part.find(item => item.type === type)?.value ?? '';
    return `${get('hour')}:${get('minute')} ${get('day')}/${get('month')}`;
  };
  // Vẽ lại chỉ khi chữ đổi: ô đang gõ, tiêu điểm và chỗ đang cuộn không mất khi lượt tải sau ra cùng một tờ.
  const put = (node, html) => { if (node.cnHtml !== html) { node.cnHtml = html; node.innerHTML = html; return true; } return false; };

  function remember() {
    const next = new URLSearchParams();
    if (state.month) next.set('month', state.month);
    if (state.show) next.set('viec', state.show);
    if (state.fold.shut) next.set('gon', '1');
    history.replaceState({ find: state.find, flip: [...state.fold.flip] }, '', `${location.pathname}${next.size ? `?${next}` : ''}`);
  }

  function paintMonthNav(body) {
    const list = M.months(body.start, body.current ? body.month : (body.end ?? body.month));
    if (!list.includes(body.month)) list.push(body.month);
    list.sort().reverse();
    const at = list.indexOf(body.month);
    const step = (id, label, icon, target, edge) => `<button type="button" class="btn icon-btn step" id="${id}" aria-label="${label}"${
      target ? ` data-month="${esc(target)}" data-tip="${esc(monthTitle(target))}"` : ` disabled data-tip="${edge}"`}>${icon}</button>`;
    put($('month-nav'), `${step('month-older', 'Tháng trước', ICON.prev, list[at + 1], 'Chưa có báo cáo tháng cũ hơn')}<select id="month-pick" aria-label="Chọn tháng">${
      list.map(month => `<option value="${esc(month)}"${month === body.month ? ' selected' : ''}>${esc(monthTitle(month))}</option>`).join('')}</select>${
      step('month-newer', 'Tháng sau', ICON.next, list[at - 1], 'Đang ở tháng mới nhất')}`);
  }

  // Chưa có hai bảng booking của tháng thì không kết luận được web thiếu hay đủ.
  const compared = body => body.state !== 'none' && body.state !== 'outside';
  function notice(body) {
    if (body.state === 'none') return '<p class="note is-critical">Chưa có kết quả so với booking nên chưa biết web thiếu chuyến nào. Máy so mỗi giờ, từ 7 tới 22 giờ.</p>';
    if (body.state === 'outside') return '<p class="note is-warning">Tháng này trước khi có đủ bảng booking (từ 12/2025) nên không kiểm được chuyến thiếu.</p>';
    if (body.state === 'stale') return `<p class="note is-warning">So với booking lúc ${esc(timeText(body.checked_at))}, lượt máy sau đó chưa chạy xong hoặc bị lỗi.</p>`;
    return '';
  }
  const whyFailed = () => (state.show === 'thieu' && state.why?.error
    ? `<p class="note is-critical">${esc(F.loadError('lý do'))} <button type="button" class="btn" id="retry-why">Thử lại</button></p>` : '');

  function chips(all) {
    const chip = (show, label, alert = false) => `<button type="button" class="cn-chip" id="show-${show ?? 'all'}" data-show="${show ?? ''}" aria-pressed="${state.show === show}">${label}<span class="cn-count${alert ? ' is-alert' : ''}">${
      number(show ? all[show] : all.trips)}</span></button>`;
    const lack = all.thieu || state.show === 'thieu' ? chip('thieu', 'Web thiếu', all.thieu > 0) : compared(state.body) ? '<span class="cn-tag is-ok" id="enough">Web đủ chuyến</span>' : '';
    return `${chip(null, 'Tất cả chuyến')}${lack}${all['chua-gia'] || state.show === 'chua-gia' ? chip('chua-gia', 'Chưa giá') : ''}`;
  }

  // Vì sao web chưa có một chuyến, và chỗ xử lý. Chỉ hiện khi lọc "Web thiếu"; máy chủ đọc hàng chờ từng sổ nên mất vài giây.
  function whyCell(trip, group) {
    const why = state.why?.month === state.body.month ? state.why : null;
    if (why?.error) return '<td colspan="3" class="why">—</td>';
    if (!why?.reasons) return '<td colspan="3" class="why mute">Đang xem vì sao…</td>';
    const row = why.reasons.get(M.tripKey(trip)) ?? {}, go = M.actionOf(row);
    const LINK = {
      khach: () => (isAdmin() ? '<a href="/khach.html">Mở trang Khách</a>' : 'Quản lý gán ở trang Khách'),
      viec: () => (isAdmin() ? `<a href="/viec-can-lam.html?so=${encodeURIComponent(go.book)}&amp;nhom=${go.group}">Mở Việc cần làm</a>` : 'Quản lý xử lý'),
      so: () => (go.book === group.book ? '' : `<a href="${ledgerHref(go.book)}">Mở sổ có chuyến này</a>`),
    };
    // Sổ đoán theo tên có thể khác tên trên booking: nêu tên booking để người xem tìm đúng dòng.
    const owner = trip.owner && F.foldText(trip.owner).trim() !== F.foldText(group.name).trim() ? `<span class="mute">Booking ghi «${esc(trip.owner)}».</span> ` : '';
    return `<td colspan="3" class="why">${owner}${esc(M.reasonOf(row.reason).text)}. ${go ? LINK[go.to]() : ''}</td>`;
  }

  const cell = (value, cls) => F.moneyHtml(value, { tag: 'td', cls });
  function moneyCells(trip, group) {
    if (trip.kind === 'thieu') return state.show === 'thieu' ? whyCell(trip, group) : '<td colspan="3" class="sign"><span class="cn-tag is-critical">Web chưa có</span></td>';
    if (trip.kind === 'khong-ngay') return '<td colspan="3" class="sign mute">Web không ghi ngày, xem giá trong sổ</td>';
    // Phụ phí trống là chuyến không có phụ phí, để ô trống; "—" chỉ dành cho giá chưa có.
    const fee = trip.fee == null ? '<td class="fee"></td>' : cell(trip.fee, 'fee');
    const amount = trip.review && trip.amount == null ? '<td class="sum cn-money"><span class="cn-tag is-warning">Chờ kiểm</span></td>'
      : trip.debt ? `<td class="sum cn-money is-pending">${F.money(trip.amount)}<small>nợ ${esc(monthTitle(trip.debt).toLowerCase())}</small></td>` : cell(trip.amount, 'sum');
    return `${cell(trip.price, `price${trip.price === trip.amount ? ' same' : ''}`)}${fee}${amount}`;
  }

  function groupHtml(group) {
    const open = isOpen(group.key), sum = open && M.hasSum(group), other = sum && group.other !== 0n;
    const span = group.trips.length + (sum ? 1 : 0) + (other ? 1 : 0);
    const name = extra => `<td class="stt cn-pin"${open && span > 1 ? ` rowspan="${span}"` : ''}><div>${group.stt}</div></td><th scope="rowgroup" class="who cn-pin"${extra}><div><button type="button" class="fold" data-key="${esc(group.key)}" aria-expanded="${open}"><span class="caret" aria-hidden="true"></span><span>${esc(group.name)}</span></button>${
      open && group.book ? `<a class="open-book" href="${ledgerHref(group.book)}">Mở sổ</a>` : ''}</div></th>`;
    if (!open || !span) return `<tbody class="shut"><tr>${name(' colspan="7"')}</tr></tbody>`;
    const rows = group.trips.map(trip => `<td class="day">${dayMonth(trip.date) || '—'}</td><td class="cont">${esc(trip.cont || '—')}</td><td class="ref">${esc(trip.ref ?? '')}</td>${moneyCells(trip, group)}`);
    if (other) rows.push(`<td colspan="5" class="label">VAT, phí lẻ, khoản khác</td>${cell(group.other.toString(), 'sum')}`);
    if (sum) rows.push(`<td colspan="5" class="label">Cộng${group.unpriced ? `<span class="mute"> · ${number(group.unpriced)} chuyến chưa giá</span>` : ''}</td>${cell(group.total.toString(), 'sum')}`);
    return `<tbody>${rows.map((row, i) => {
      const trip = group.trips[i];
      return `<tr class="${trip ? (trip.kind === 'thieu' ? 'lack' : '') : i === rows.length - 1 ? 'is-total' : 'other'}">${i ? '' : name(` rowspan="${span}"`)}${row}</tr>`;
    }).join('')}</tbody>`;
  }

  function sheetHtml() {
    const list = M.filter(state.groups, state);
    if (!list.length) {
      const text = !state.groups.length ? 'Tháng này chưa có chuyến nào.' : state.show === 'thieu' && !state.find.trim() ? 'Web đã có đủ chuyến booking của tháng này.' : 'Không có chuyến nào khớp.';
      return `<p class="empty">${text}${narrowed() ? ' <button type="button" class="btn" id="clear">Xem tất cả chuyến</button>' : ''}</p>`;
    }
    const money = state.show === 'thieu' ? '<th scope="col" colspan="3" class="why">Vì sao web chưa có</th>'
      : '<th scope="col" class="cn-money">Đơn giá (đ)</th><th scope="col" class="cn-money">Phụ phí (đ)</th><th scope="col" class="cn-money">Thành tiền (đ)</th>';
    return `<div class="card"><div class="cn-table-wrap"><table class="cn-table"><colgroup><col class="c-stt"><col class="c-who"><col class="c-day"><col class="c-cont"><col class="c-ref"><col class="c-price"><col class="c-fee"><col class="c-sum"></colgroup>
      <thead><tr><th scope="col" class="stt cn-pin">STT</th><th scope="col" class="who cn-pin">Khách (${number(list.length)})</th><th scope="col">Ngày</th><th scope="col">Container</th><th scope="col">Số booking</th>${money}</tr></thead>
      ${list.map(groupHtml).join('')}</table></div></div>`;
  }

  // Khung dựng một lần: ô tìm phải là cùng một nút suốt lúc gõ, thay nút giữa chừng thì bộ gõ tiếng Việt mất dấu.
  function build() {
    if ($('sheet')) return;
    root.innerHTML = '<div id="notice"></div><div class="tools"><div class="cn-chips" id="chips" role="group" aria-label="Lọc chuyến"></div>'
      + '<button type="button" class="cn-btn" id="fold-all"></button><input class="cn-input" id="find" type="search" placeholder="Tìm khách, số container" aria-label="Tìm khách, số container, số booking" autocomplete="off" spellcheck="false"></div><div id="sheet"></div>';
    $('find').value = state.find;
  }

  function paint() {
    if (!state.body) return;
    build();
    paintMonthNav(state.body);
    const active = document.activeElement, id = root.contains(active) ? active.id : '', key = root.contains(active) ? active.dataset.key : null;
    put($('notice'), notice(state.body) + whyFailed());
    put($('chips'), chips(M.count(state.groups)));
    $('fold-all').textContent = fold().shut ? 'Mở hết' : 'Thu gọn hết';
    $('fold-all').disabled = !state.groups.length;
    if (put($('sheet'), sheetHtml())) for (const wrap of $('sheet').querySelectorAll('.cn-table-wrap')) CongNoThanhPhan.table(wrap, { label: 'Chuyến của tháng theo khách' });
    if (key != null) $('sheet').querySelector(`.fold[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    else if (id && document.activeElement.id !== id) $(id)?.focus({ preventScroll: true });
    document.body.dataset.loaded = '1';
  }

  async function loadWhy(month) {
    const mine = ++whyTurn;
    state.why = { month, loading: true };
    paint();
    let next = { month, error: true };
    try {
      const response = await fetch(`/api/v7/report/month/missing?month=${encodeURIComponent(month)}`, { cache: 'no-store' });
      if (response.ok) next = { month, reasons: M.reasonsByTrip((await response.json()).rows) };
    } catch { /* báo ở `whyFailed`, có nút Thử lại */ }
    if (mine !== whyTurn) return;
    state.why = next;
    paint();
  }
  // Mỗi tháng đọc lý do một lần, chỉ khi người dùng lọc "Web thiếu" và có chuyến thiếu.
  const needWhy = () => { if (state.show === 'thieu' && M.count(state.groups).thieu && state.why?.month !== state.body.month) loadWhy(state.body.month); };

  async function load() {
    const mine = ++turn;
    try {
      const response = await fetch(`/api/v7/report/month${state.month ? `?month=${state.month}` : ''}`, { cache: 'no-store' });
      if (!response.ok) throw Error(String(response.status));
      const body = await response.json();
      const groups = M.sheet(body.customers, body.month);
      if (mine !== turn) return;   // người dùng vừa đổi tháng: lượt mới hơn sẽ vẽ
      Object.assign(state, { body, groups, month: body.month });
      if (!state.why?.loading) state.why = null;   // làm mới: đọc lại lý do
      $('as-of').textContent = `Cập nhật ${timeText(body.now)}`;
      $('error').hidden = true;
      paint();
      needWhy();
    } catch {
      if (mine !== turn) return;
      const alert = $('error');
      alert.hidden = false;
      alert.innerHTML = `${esc(F.loadError('báo cáo tháng'))}<button type="button" class="btn" id="retry">Thử lại</button>`;
      if (!state.body) root.replaceChildren();
      document.body.dataset.loaded = '1';
    }
  }

  function showMonth(month) {
    if (!M.MONTH.test(month ?? '') || month === state.month) return;
    state.month = month;
    state.fold.flip.clear();
    remember();
    load();
  }

  // Đổi nút lọc hay chữ tìm: mọi khách còn lại mở sẵn, về đầu tờ.
  function narrow(change) {
    Object.assign(state, change);
    found = { shut: false, flip: new Set() };
    remember();
    paint();
    needWhy();
  }

  document.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.id === 'retry' || target.id === 'refresh-data') return load();
    if (target.id === 'retry-why') return loadWhy(state.body.month);
    if (target.dataset.month) return showMonth(target.dataset.month);
    if (target.id === 'clear') {
      $('find').value = '';
      narrow({ show: null, find: '' });
      return $('show-all').focus({ preventScroll: true });
    }
    if (target.dataset.show !== undefined) return narrow({ show: target.dataset.show && state.show !== target.dataset.show ? target.dataset.show : null });
    if (target.id === 'fold-all') {
      fold().shut = !fold().shut;
      fold().flip.clear();
    } else if (target.classList.contains('fold')) {
      const { flip } = fold(), { key } = target.dataset;
      if (!flip.delete(key)) flip.add(key);
    } else return;
    remember();
    paint();
    // Tên khách ghim theo khi cuộn: thu một khách dài từ giữa chừng thì đưa dòng của khách đó về lại trong khung.
    if (target.dataset.key) $('sheet').querySelector(`.fold[data-key="${CSS.escape(target.dataset.key)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  });
  document.addEventListener('change', event => { if (event.target.id === 'month-pick') showMonth(event.target.value); });
  root.addEventListener('input', event => { if (event.target.id === 'find') narrow({ find: event.target.value }); });
  load();
})();
