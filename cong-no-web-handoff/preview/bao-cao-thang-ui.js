(() => {
  'use strict';
  // Đối chiếu chuyến (DOI-CHIEU-01, specs/v7-bao-cao-thang.md; tệp và địa chỉ giữ tên cũ là Báo cáo tháng). Hai việc: booking và web lệch
  // nhau chuyến nào; khách nào còn bao nhiêu chuyến chưa có giá. Chỉ xem. Phần tính ở bao-cao-thang-model.js.
  const F = CongNoFormat;
  const M = BaoCaoThangModel;
  const { esc, monthTitle } = F;
  const $ = id => document.getElementById(id);
  const root = $('bao-cao');
  const svg = body => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const ICON = { prev: svg('<path d="M15 6l-6 6 6 6"/>'), next: svg('<path d="M9 6l6 6-6 6"/>') };

  const query = new URLSearchParams(location.search);
  // Địa chỉ chỉ giữ tháng. Tham số lọc của bản cũ (`webchua`, `viec`, `gon`) bỏ qua: chuyến web chưa có và lý do luôn hiện sẵn.
  const state = { month: M.MONTH.test(query.get('month') ?? '') ? query.get('month') : null, body: null, compare: null, unpriced: null,
    why: null };   // why: { month, reasons } | { month, loading } | { month, error }
  let turn = 0, whyTurn = 0;

  // QUYEN-01: người dùng không mở được trang quản lý (Khách, Việc cần làm); hỏi quyền lúc vẽ.
  const isAdmin = () => globalThis.AppNav?.isAdmin() ?? true;
  const ledgerHref = (book, month = state.body.month) => `/so-khach-v7-live.html?customer=${encodeURIComponent(book)}&amp;month=${esc(month)}`;
  const dayMonth = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
  const number = value => F.money(String(value));
  const timeText = iso => {
    const at = new Date(iso);
    if (!iso || Number.isNaN(at.getTime())) return '';
    const part = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: false }).formatToParts(at);
    const get = type => part.find(item => item.type === type)?.value ?? '';
    return `${get('hour')}:${get('minute')} ${get('day')}/${get('month')}`;
  };
  // Vẽ lại chỉ khi chữ đổi: tiêu điểm và chỗ đang cuộn không mất khi lượt tải sau ra cùng một số.
  const put = (node, html) => { if (node.cnHtml !== html) { node.cnHtml = html; node.innerHTML = html; return true; } return false; };

  function paintMonthNav(body) {
    const list = M.months(body.start, body.current ? body.month : (body.end ?? body.month));
    if (!list.includes(body.month)) list.push(body.month);
    list.sort().reverse();
    const at = list.indexOf(body.month);
    const step = (id, label, icon, target, edge) => `<button type="button" class="btn icon-btn step" id="${id}" aria-label="${label}"${
      target ? ` data-month="${esc(target)}" data-tip="${esc(monthTitle(target))}"` : ` disabled data-tip="${edge}"`}>${icon}</button>`;
    put($('month-nav'), `${step('month-older', 'Tháng trước', ICON.prev, list[at + 1], 'Không có tháng cũ hơn')}<select id="month-pick" aria-label="Chọn tháng">${
      list.map(month => `<option value="${esc(month)}"${month === body.month ? ' selected' : ''}>${esc(monthTitle(month))}</option>`).join('')}</select>${
      step('month-newer', 'Tháng sau', ICON.next, list[at - 1], 'Đang ở tháng mới nhất')}`);
    $('month-pick').value = body.month;
  }

  // Chưa có hai bảng booking của tháng thì không kết luận được web thiếu hay đủ.
  const compared = body => body.state !== 'none' && body.state !== 'outside';
  function notice(body) {
    if (body.state === 'none') return '<p class="note is-critical">Chưa có kết quả so với booking nên chưa biết web thiếu chuyến nào. Máy so mỗi giờ, từ 7 tới 22 giờ.</p>';
    if (body.state === 'outside') return '<p class="note is-warning">Tháng này trước khi có đủ bảng booking (từ 12/2025) nên không kiểm được chuyến thiếu.</p>';
    if (body.state === 'stale') return `<p class="note is-warning">So với booking lúc ${esc(timeText(body.checked_at))}, lượt máy sau đó chưa chạy xong hoặc bị lỗi.</p>`;
    return '';
  }
  // Vì sao web chưa có một chuyến, và chỗ xử lý. Máy chủ đọc hàng chờ từng sổ nên về sau danh sách vài giây.
  function whyHtml(trip) {
    const why = state.why?.month === state.body.month ? state.why : null;
    if (why?.error) return '';
    if (!why?.reasons) return '<p class="why mute">Đang xem vì sao…</p>';
    const row = why.reasons.get(M.tripKey(trip)) ?? {}, go = M.actionOf(row);
    const LINK = {
      khach: () => (isAdmin() ? '<a href="/khach.html">Mở trang Khách</a>' : 'Quản lý gán ở trang Khách'),
      viec: () => (isAdmin() ? `<a href="/viec-can-lam.html?so=${encodeURIComponent(go.book)}&amp;nhom=${go.group}">Mở Việc cần làm</a>` : 'Quản lý xử lý'),
      so: () => `<a href="${ledgerHref(go.book)}">Mở sổ</a>`,
    };
    // Sổ đoán theo tên có thể khác tên trên booking: nêu tên booking để người xem tìm đúng dòng.
    const owner = trip.owner && F.foldText(trip.owner).trim() !== F.foldText(trip.name).trim() ? `Booking ghi «${esc(trip.owner)}». ` : '';
    return `<p class="why">${owner}${esc(M.reasonOf(row.reason).text)}. ${go ? LINK[go.to]() : ''}</p>`;
  }

  const TAG = {
    thieu: () => '<span class="cn-tag is-critical">Web chưa có</span>',
    'khong-booking': () => '<span class="cn-tag is-warning">Booking không có</span>',
    'lech-ngay': trip => `<span class="cn-tag is-warning">Lệch ngày${trip.bookingDate ? `: booking ${dayMonth(trip.bookingDate)}` : ''}</span>`,
    'khong-ngay': () => '<span class="cn-tag is-warning">Web không ghi ngày</span>',
  };
  const openBook = (book, name, { extra = '', month } = {}) => (book ? `<a class="open-book" href="${ledgerHref(book, month)}${extra}" aria-label="Mở sổ ${esc(name)}">Mở sổ</a>` : '');
  const fact = (value, label, cls = '') => `<div class="fact${cls}"><b>${number(value)}</b> <span>${label}</span></div>`;
  const tableHtml = (cls, head, rows) => `<div class="card"><div class="cn-table-wrap"><table class="cn-table ${cls}"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></div></div>`;

  // Chuyến không so được không nằm trong hai số: nói ra để người đếm bên Sheet booking hiểu vì sao số lệch với mình.
  function outsideHtml({ future, noSource, waiting, early }) {
    const parts = [[future, 'chuyến booking chưa tới ngày'], [early, 'chuyến booking trước khi khách có sổ'], [noSource, 'chuyến web hàng nhập, bán cước'], [waiting, 'chuyến web chờ so']]
      .filter(([count]) => count).map(([count, label]) => `${number(count)} ${label}`);
    return parts.length ? `<p class="outside mute">Chưa tính: ${parts.join(' · ')}</p>` : '';
  }

  function compareHtml() {
    const { booking, web, rows, outside } = state.compare;
    if (!compared(state.body)) return notice(state.body);
    const missing = rows.some(trip => trip.kind === 'thieu');
    const failed = missing && state.why?.month === state.body.month && state.why.error
      ? `<p class="note is-critical">${esc(F.loadError('lý do'))} <button type="button" class="btn" id="retry-why">Thử lại</button></p>` : '';
    const lines = rows.map(trip => `<tr><td class="day">${dayMonth(trip.date) || '—'}</td><td class="cont">${esc(trip.cont || '—')}</td><td class="who">${esc(trip.name)}</td><td class="diff"><div>${
      TAG[trip.kind](trip)}${trip.kind === 'thieu' ? '' : openBook(trip.book, trip.name, { month: trip.date?.slice(0, 7) })}</div>${trip.kind === 'thieu' ? whyHtml(trip) : ''}</td></tr>`);
    const list = rows.length ? tableHtml('diffs', '<th scope="col" class="day">Ngày</th><th scope="col" class="cont">Container</th><th scope="col" class="who">Khách</th><th scope="col" class="diff">Lệch gì</th>', lines) : '';
    return `${notice(state.body)}<div class="facts">${fact(booking, 'Booking')}${fact(web, 'Web')}${
      rows.length ? fact(rows.length, 'chuyến lệch', ' is-alert') : booking || web ? '<span class="cn-tag is-ok" id="enough">Khớp hết</span>' : ''}</div>${outsideHtml(outside)}${failed}${list}`;
  }

  function unpricedHtml() {
    const { rows, trips } = state.unpriced;
    if (!rows.length) return '<div class="facts"><span class="cn-tag is-ok" id="priced">Không còn chuyến nào</span></div>';
    const lines = rows.map(row => `<tr><td class="who">${esc(row.name)}</td><td class="count">${number(row.unpriced)} <span class="mute">/ ${number(row.trips)}</span></td><td class="go">${
      openBook(row.book, row.name, { extra: '&amp;loc=thieu-gia' })}</td></tr>`);
    return `<div class="facts">${fact(trips, 'chuyến')}${fact(rows.length, 'khách')}</div>${
      tableHtml('blanks', '<th scope="col" class="who">Khách</th><th scope="col" class="count">Chưa giá</th><th scope="col" class="go"><span class="cn-sr">Mở sổ</span></th>', lines)}`;
  }

  function paint() {
    if (!state.body) return;
    if (!$('compare')) root.innerHTML = '<div class="halves"><section aria-labelledby="h-compare"><h2 id="h-compare">Booking và web</h2><div id="compare"></div></section>'
      + '<section aria-labelledby="h-unpriced"><h2 id="h-unpriced">Chưa có giá</h2><div id="unpriced"></div></section></div>';
    paintMonthNav(state.body);
    for (const [id, html, label] of [['compare', compareHtml(), 'Chuyến lệch giữa booking và web'], ['unpriced', unpricedHtml(), 'Khách còn chuyến chưa có giá']]) {
      if (put($(id), html)) for (const wrap of $(id).querySelectorAll('.cn-table-wrap')) CongNoThanhPhan.table(wrap, { label });
    }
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
    } catch { /* báo ở `compareHtml`, có nút Thử lại */ }
    if (mine !== whyTurn) return;
    state.why = next;
    paint();
  }
  // Đọc lý do khi có chuyến web chưa có. Tháng trước khi có bảng booking thì danh sách không hiện nên không đọc.
  const needWhy = () => { if (compared(state.body) && state.compare.rows.some(trip => trip.kind === 'thieu') && state.why?.month !== state.body.month) loadWhy(state.body.month); };

  async function load() {
    const mine = ++turn;
    try {
      const response = await fetch(`/api/v7/report/month${state.month ? `?month=${state.month}` : ''}`, { cache: 'no-store' });
      if (!response.ok) throw Error(String(response.status));
      const body = await response.json();
      const next = { body, compare: M.compare(body), unpriced: M.unpriced(body.customers, body.month), month: body.month };
      if (mine !== turn) return;   // người dùng vừa đổi tháng: lượt mới hơn sẽ vẽ
      Object.assign(state, next);
      if (!state.why?.loading) state.why = null;   // làm mới: đọc lại lý do
      $('as-of').textContent = `Cập nhật ${timeText(body.now)}`;
      $('error').hidden = true;
      paint();
      needWhy();
    } catch {
      if (mine !== turn) return;
      const alert = $('error');
      alert.hidden = false;
      alert.innerHTML = `${esc(F.loadError('số đối chiếu'))}<button type="button" class="btn" id="retry">Thử lại</button>`;
      // Số của tháng khác không ở lại dưới tháng vừa chọn.
      if (state.body?.month !== state.month) state.body = null;
      if (!state.body) { root.replaceChildren(); $('as-of').textContent = ''; }
      document.body.dataset.loaded = '1';
    }
  }

  function showMonth(month) {
    if (!M.MONTH.test(month ?? '') || (month === state.month && state.body)) return;
    state.month = month;
    if ($('month-pick')) $('month-pick').value = month;
    history.replaceState(null, '', `${location.pathname}?month=${month}`);
    load();
  }

  document.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.id === 'retry' || target.id === 'refresh-data') return load();
    if (target.id === 'retry-why') return loadWhy(state.body.month);
    if (target.dataset.month) return showMonth(target.dataset.month);
  });
  document.addEventListener('change', event => { if (event.target.id === 'month-pick') showMonth(event.target.value); });
  load();
})();
