(() => {
  'use strict';
  // BAO-CAO-THANG-01 (specs/v7-bao-cao-thang.md): tháng này có những khách nào, đi bao nhiêu cont, đối chiếu booking (CONT_NGUON,
  // CONT_BO), Sheet sổ nợ và sổ web. Chỉ xem. Số đếm do GET /api/v7/report/month tính; chữ và lọc ở bao-cao-thang-model.js.
  // Body có `compare: 'web'` (đã thôi Sheet sổ nợ, R2 của specs/go-ma-theo-sheet-so-no.md): chỉ so booking với web, không cột Sheet.
  const F = CongNoFormat;
  const M = BaoCaoThangModel;
  const { esc, dateText, monthTitle } = F;
  const $ = id => document.getElementById(id);
  const root = $('bao-cao');
  const svg = body => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const ICON = { prev: svg('<path d="M15 6l-6 6 6 6"/>'), next: svg('<path d="M9 6l6 6-6 6"/>'), open: svg('<path d="M9 6l6 6-6 6"/>') };
  const query = new URLSearchParams(location.search);
  const state = {
    month: M.MONTH.test(query.get('month') ?? '') ? query.get('month') : null,
    // Một bộ lọc việc một lúc: 'lech' (?lech=1, link cũ), 'cho-so' hoặc 'chua-gia' (?viec=).
    show: query.get('lech') === '1' ? 'lech' : M.SHOWS.includes(query.get('viec')) ? query.get('viec') : null,
    family: ['BIEN', 'BO'].includes(query.get('loai')) ? query.get('loai') : null,
    showMissing: query.get('webchua') === '1',
    open: new Set(), body: null, painted: null, html: null,
    missing: null,   // BAO-CAO-THANG-02: { month, rows } | { month, error } | { month, loading }, tải khi mở danh sách
  };
  // Màn hẹp: phần "Cách tính" thu lại, bấm mới mở (màn rộng luôn mở); kéo cửa sổ qua mốc thì vẽ lại.
  const narrow = matchMedia('(max-width:760px)');
  let notesOpen = false;
  let missingTurn = 0;
  let turn = 0;

  // Số đếm (cont, khách, chuyến) và tiền cùng đi qua CongNoFormat.money: không còn Number() làm tròn số lớn (CHUAN-GIAO-DIEN-01).
  const number = value => F.money(value === null || value === undefined ? null : String(value));
  const TONE = { warn: 'is-warning', bad: 'is-critical' };
  const ledgerHref = (id, month) => `/so-khach-v7-live.html?customer=${encodeURIComponent(id)}&amp;month=${esc(month)}`;
  const dayMonth = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
  const tipAttr = lines => ` data-tip="${esc(lines.filter(Boolean).join('\n'))}"`;
  const timeText = iso => {
    const at = new Date(iso);
    if (!iso || Number.isNaN(at.getTime())) return '';
    const part = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: false }).formatToParts(at);
    const get = type => part.find(item => item.type === type)?.value ?? '';
    return `${get('hour')}:${get('minute')} ${get('day')}/${get('month')}`;
  };

  function syncAddress() {
    const next = new URLSearchParams();
    if (state.month) next.set('month', state.month);
    if (state.show === 'lech') next.set('lech', '1'); else if (state.show) next.set('viec', state.show);
    if (state.family) next.set('loai', state.family);
    if (state.showMissing) next.set('webchua', '1');
    const text = next.toString();
    history.replaceState(null, '', `${location.pathname}${text ? `?${text}` : ''}`);
  }

  function paintMonthNav(body) {
    const list = M.months(body.start, body.current ? body.month : (body.end ?? body.month));
    if (!list.includes(body.month)) list.push(body.month);
    list.sort().reverse();
    const at = list.indexOf(body.month);
    const newer = list[at - 1], older = list[at + 1];
    const step = (id, label, icon, target, edge) => `<button type="button" class="btn icon-btn step" id="${id}" aria-label="${label}"${target ? ` data-month="${esc(target)}"${tipAttr([monthTitle(target)])}` : ` disabled${tipAttr([edge])}`}>${icon}</button>`;
    $('month-nav').innerHTML = `${step('month-older', 'Tháng trước', ICON.prev, older, 'Chưa có báo cáo tháng cũ hơn')}<select id="month-pick" aria-label="Chọn tháng">${
      list.map(month => `<option value="${esc(month)}"${month === body.month ? ' selected' : ''}>${esc(monthTitle(month))}</option>`).join('')}</select>${
      step('month-newer', 'Tháng sau', ICON.next, newer, 'Đang ở tháng mới nhất')}`;
  }

  const webOnly = body => body.compare === 'web';
  // QUYEN-01: người dùng không mở được trang quản lý (Việc cần làm, Khách); link vẽ sau lúc tải nên tự hỏi quyền.
  const isAdmin = () => globalThis.AppNav?.isAdmin() ?? true;
  const quote = names => names.map(name => `«${esc(name)}»`).join(', ');

  function notice(body) {
    const at = timeText(body.checked_at);
    const web = webOnly(body);
    if (body.state === 'none') return `<p class="note bad">Chưa có kết quả ${web ? 'so booking với sổ web' : 'đối chiếu Sheet với booking'}. Máy chạy mỗi giờ từ 7 tới 22 giờ; bảng dưới chỉ có số web.</p>`;
    if (body.state === 'outside') return `<p class="note warn">Tháng này trước khi có đủ hai bảng booking (biển từ 12/2025) nên chỉ có số web.</p>`;
    if (body.state === 'stale') return `<p class="note warn">${web ? 'Số so booking' : 'Số Sheet và booking'} là của lượt ${esc(at)}, cũ hơn một giờ: lượt máy gần nhất chưa chạy xong hoặc bị lỗi.</p>`;
    return '';
  }

  function summary(body) {
    const web = webOnly(body);
    const rows = M.summaryRows(body.totals, body.current, web, { customers: body.customers, month: body.month });
    const outside = M.outsideFamilies(body.totals);
    const cell = (value, row, i) => `<td class="num">${row.flag && value && !row.quiet?.[i] ? `<span class="cn-count is-alert">${number(value)}</span>` : number(value)}</td>`;
    // "Booking có, web chưa có": màn hẹp chỉ còn "Web chưa có" để không rớt dòng.
    const name = row => `<span>${esc(row.label).replace(/^[^,]+, /, '<span class="wide">$&</span>')}</span>`;
    const label = row => (row.list && row.values[2] ? `<button type="button" class="sum-open" id="show-missing" aria-expanded="${state.showMissing}" aria-controls="missing"><span class="caret" aria-hidden="true"></span>${name(row)}</button>`
      : row.show && row.values[2] ? `<button type="button" class="sum-open" id="sum-${row.key}" data-show="${row.show}" aria-pressed="${state.show === row.show}" title="Lọc bảng khách còn cont chưa tính tiền">${name(row)}</button>` : name(row));
    const at = timeText(body.checked_at);
    const notes = [
      !at ? 'Web theo lúc mở trang.' : web ? `So booking với sổ web theo lượt máy lúc ${esc(at)}; web theo lúc mở trang.`
        : `Booking và Sheet theo lượt máy lúc ${esc(at)}; web theo lúc mở trang.`,
      'Booking là hai tab CONT_NGUON (biển) và CONT_BO (bộ). Tháng theo ngày chuyến.',
      body.current && !web ? 'Tháng đang chạy: chuyến mới thường lên Sheet chậm một hai ngày.' : '',
      outside ? `Ô Tổng của Web đã ghi gồm ${number(outside)} chuyến không thuộc biển hay bộ (bán cước, hàng nhập).` : '',
      body.before_book ? `${number(body.before_book)} chuyến booking trước khi có sổ khách nằm trong số dư đầu kỳ, không tính.` : '',
      web ? `Phát sinh: tiền chuyến, phụ phí, điều chỉnh của tháng, đơn vị đồng; cont chưa có giá chưa cộng vào. Đã thu, còn nợ: <a href="/dashboard-v7.html?thang=${esc(body.month)}">Tổng quan ${esc(monthTitle(body.month).toLowerCase())}</a>.` : '',
    ].filter(Boolean);
    return `<section class="sum" aria-label="Tổng tháng"><table class="sum-table"><thead><tr><th scope="col">${esc(monthTitle(body.month))}</th><th scope="col">Biển</th><th scope="col">Bộ</th><th scope="col">Tổng</th></tr></thead>
      <tbody>${rows.map(row => `<tr class="${row.sub ? 'sub' : row.flag ? 'gap' : ''}${row.list && state.showMissing && row.values[2] ? ' open' : ''}"><th scope="row">${label(row)}</th>${row.values.map((value, i) => cell(value, row, i)).join('')}</tr>`).join('')}</tbody></table>
      <details class="sum-notes"${!narrow.matches || notesOpen ? ' open' : ''}><summary>Cách tính</summary><ul>${notes.map(text => `<li>${text}</li>`).join('')}</ul></details></section>`;
  }

  // BAO-CAO-THANG-02: chuyến booking có mà web chưa có, kèm lý do máy chưa đưa vào sổ và ai phải làm. Lý do tải riêng khi mở
  // (GET /api/v7/report/month/missing đọc hàng chờ từng sổ, vài giây), nên bảng tổng vẫn mở nhanh như cũ.
  function missingSection(body) {
    const count = body.totals?.ALL?.web_chua ?? 0;
    if (!state.showMissing || !count) return '';
    const data = state.missing?.month === body.month ? state.missing : null;
    const open = '<section class="miss" id="missing" aria-label="Chuyến booking có, web chưa có">';
    const head = `<h2>Chuyến booking có, web chưa có <span class="muted">(${number(count)})</span></h2>`;
    if (!data || data.loading) return `${open}${head}<p class="loading">Đang xem máy giữ các chuyến này vì sao…</p></section>`;
    if (data.error) return `${open}${head}<p class="note bad">${esc(F.loadError('lý do'))} <button type="button" class="btn" id="retry-missing">Thử lại</button></p></section>`;
    const admin = isAdmin();
    const khach = admin ? '<a href="/khach.html">Trang Khách</a>' : 'quản lý gán tên ở trang Khách';
    // Mỗi link tới thẳng chuyến của dòng (M.actionOf); `mo=baocao` để Sổ khách có đường về danh sách này.
    const inBook = (go, text, find) => `<a href="${ledgerHref(go.book, body.month)}&amp;${find}&amp;mo=baocao">${text}</a>`;
    const LINK = {
      khach: () => khach,
      duyet: go => inBook(go, 'Duyệt trong sổ', `nguon=${encodeURIComponent(go.source)}`),
      viec: go => (admin ? `<a href="/viec-can-lam.html?so=${encodeURIComponent(go.book)}&amp;nhom=${go.group}">Việc cần làm</a>` : 'quản lý xử lý'),
      so: go => inBook(go, 'Mở sổ', `cont=${encodeURIComponent(go.cont)}`),
    };
    const lines = M.missingOrder(data.rows).map(row => {
      const why = M.reasonOf(row.reason);
      const book = row.machine_book ?? null, go = M.actionOf(row);
      const where = go ? ` · ${LINK[go.to](go)}` : '';
      // Chỉ nêu sổ khi máy đã chọn đúng sổ đó; sổ báo cáo đoán theo tên mà máy chưa gắn thì không nêu, tránh nói ngược lý do.
      const named = book && book === row.book_id && row.name && row.name !== row.owner ? `<span class="muted"> · sổ ${esc(row.name)}</span>` : '';
      return `<tr class="w-${why.who ?? 'none'}"><td class="day">${row.date ? esc(dateText(row.date)) : '—'}</td><td class="cont">${esc(row.cont)}</td>
        <td>${esc(M.familyText([row.family]))}</td><td>${esc(row.owner || '—')}${named}</td><td>${esc(why.text)}</td><td class="act">${esc(why.whoText)}${where}</td></tr>`;
    }).join('');
    return `${open}${head}
      <table class="trip-table miss-table"><thead><tr><th scope="col">Ngày</th><th scope="col">Container</th><th scope="col">Loại</th><th scope="col">Chủ hàng trên booking</th><th scope="col">Máy chưa đưa vào web vì</th><th scope="col">Xử lý</th></tr></thead>
      <tbody>${lines || '<tr><td colspan="6" class="empty">Web đã có mọi chuyến booking của tháng.</td></tr>'}</tbody></table></section>`;
  }

  async function loadMissing(month, reveal = false) {
    const mine = ++missingTurn;
    state.missing = { month, loading: true };
    paint();
    try {
      const response = await fetch(`/api/v7/report/month/missing?month=${encodeURIComponent(month)}`, { cache: 'no-store' });
      if (!response.ok) throw Error(String(response.status));
      const data = await response.json();
      if (mine !== missingTurn) return;
      state.missing = { month, rows: data.rows ?? [] };
      paint();
      if (reveal) $('missing')?.scrollIntoView({ block: 'nearest' });   // vừa bấm mở: đưa danh sách vào khung 560px
      return;
    } catch {
      if (mine !== missingTurn) return;
      state.missing = { month, error: true };
    }
    paint();
  }

  // Đọc lý do khi mở danh sách, hoặc khi mở một khách có chuyến web chưa có (link dưới bảng chuyến theo lý do); mỗi tháng một lần.
  function needMissing(reveal = false) {
    const body = state.body;
    const want = state.showMissing || (body?.customers ?? []).some(item => item.web_chua && state.open.has(M.customerKey(item)));
    if (want && body?.totals?.ALL?.web_chua && state.missing?.month !== body.month) loadMissing(body.month, reveal);
  }

  // Chỉ chỗ cần xem mới có nền màu; dòng khớp ghi chữ nhạt để mắt dừng ở chỗ lệch.
  function chipHtml(chip) {
    return chip.tone === 'ok' ? `<span class="quiet">${esc(chip.text)}</span>` : `<span class="cn-tag${TONE[chip.tone] ? ` ${TONE[chip.tone]}` : ''}">${esc(chip.text)}</span>`;
  }

  function tripRows(item, body) {
    const onlyWeb = webOnly(body);
    const head = '<tr><th scope="col">Container</th><th scope="col">Ngày chuyến</th><th scope="col">Booking</th><th scope="col">Sheet</th><th scope="col">Web</th><th scope="col">Tình trạng</th></tr>';
    const lines = onlyWeb ? '' : item.rows.map(row => {
      const status = M.statusOf(row, body.current, onlyWeb);
      const booking = row.booking ? `${dayMonth(row.booking.date)}${row.booking.ref ? ` · ${esc(row.booking.ref)}` : ''}` : '—';
      const sheet = row.row ? `dòng ${esc(row.row)}${row.block && row.block !== body.month ? ` · khối ${esc(row.block.slice(5, 7))}/${esc(row.block.slice(0, 4))}` : ''}${row.amount_vnd ? ` · ${esc(F.short(row.amount_vnd, 'tr'))}` : row.status === 'chep' ? ' · 0đ' : ''}` : '—';
      const web = row.web ? `${dayMonth(row.web.date)}${row.web.source === 'legacy' ? ' · sổ gốc' : ''}` : '—';
      const day = row.booking?.date ?? row.date ?? row.web?.date;
      return `<tr class="t-${status.tone}"><td class="cont">${esc(row.cont)}</td><td class="day">${day ? esc(dateText(day)) : '<span class="muted">không ngày</span>'}</td>
        <td>${booking}</td><td>${sheet}</td><td>${web}</td><td>${chipHtml(status)}</td></tr>`;
    }).join('');
    // Chuyến máy giữ vì tên chủ hàng chưa gắn sổ: chỗ sửa là trang Khách. Sổ báo cáo đoán theo tên (bỏ số đuôi) mở ra không có
    // chuyến đó, nên chỉ còn link Mở sổ khi khách đã có chuyến trên web. Lý do chưa tải xong hay lỗi thì giữ link như cũ.
    const missing = state.missing?.month === body.month ? state.missing.rows : null;
    const owners = missing ? M.unnamedOwners(item, missing) : [];
    const assign = !owners.length ? '' : isAdmin() ? `<a class="open-book" href="/khach.html">Gán tên ${quote(owners)} vào sổ ở trang Khách ${ICON.open}</a>`
      : `<span class="muted">Tên ${quote(owners)} chưa gắn sổ web: quản lý gán ở trang Khách</span>`;
    const openBook = item.book_id && (!owners.length || item.rows.some(row => row.web))
      ? `<a class="open-book" href="${ledgerHref(item.book_id, body.month)}">Mở sổ ${esc(monthTitle(body.month).toLowerCase())} ${ICON.open}</a>` : '';
    const noBook = item.name ? (onlyWeb ? 'Chưa có sổ web cùng tên' : 'Chưa có sổ web cùng tên tab Sheet') : `Chủ hàng trên booking: ${esc(item.owner || '—')}; máy chưa đoán được sổ`;
    const link = assign || openBook ? `${assign}${openBook}` : `<span class="muted">${noBook}</span>`;
    const table = onlyWeb ? pricedTable(item, body) : `<table class="trip-table"><thead>${head}</thead><tbody>${lines}</tbody></table>`;
    return `<tr class="trips"><td colspan="${onlyWeb ? 6 : 7}"><div class="trips-box">${table}<div class="trip-links">${link}</div></div></td></tr>`;
  }

  // Báo cáo sổ web khi xổ một khách: đủ cột như Sổ khách (booking, web, đơn giá, phụ phí, thành tiền, tình trạng; thành tiền như
  // Sổ khách, có VAT khi sổ tính VAT theo dòng). Cuối bảng là phép cộng: tiền các cont + khoản khác = Phát sinh, đúng số ở
  // hàng khách, để biết đọc số nào. Cont chưa có giá, chờ kiểm hay tính vào nợ tháng khác không cộng vào dòng cont.
  function pricedTable(item, body) {
    const none = '<td class="num muted">—</td>';
    const counted = web => web?.amount_vnd != null && (web.debt_month ?? body.month).slice(0, 7) === body.month;
    const amountCell = web => {
      if (web.amount_vnd == null) return web.status === 'pending_review' ? '<td class="num"><span class="cn-tag is-warning">Chờ kiểm</span></td>' : none;
      if (counted(web)) return F.moneyHtml(web.amount_vnd, { tag: 'td', cls: 'num amount' });
      const other = monthTitle(web.debt_month.slice(0, 7)).toLowerCase();
      return `<td class="num other cn-money" tabindex="0"${tipAttr([`Tính vào nợ ${other}`, 'Không cộng ở đây'])}>${F.money(web.amount_vnd)}<span class="sr-only">, tính vào nợ ${esc(other)}</span></td>`;
    };
    // Chuyến web chưa có giá ghi rõ (NULL không phải 0); cont web chưa có thì không có giá.
    const priceCells = web => (!web ? none.repeat(3)
      : `${web.unit_price_vnd == null ? (web.status === 'pending_review' ? none : '<td class="num"><span class="cn-tag is-warning">Chưa có giá</span></td>') : F.moneyHtml(web.unit_price_vnd, { tag: 'td', cls: 'num' })}`
        + `${F.moneyHtml(web.other_fee_vnd, { tag: 'td', cls: `num${web.other_fee_vnd == null ? ' muted' : ''}` })}${amountCell(web)}`);
    const lines = M.tripOrder(item.rows, state.show).map(row => {
      const status = M.statusOf(row, body.current, true);
      const day = row.booking?.date ?? row.date ?? row.web?.date;
      const booking = row.booking ? `${dayMonth(row.booking.date)}${row.booking.ref ? ` · ${esc(row.booking.ref)}` : ''}` : '—';
      const web = row.web ? `${dayMonth(row.web.date)}${row.web.source === 'legacy' ? ' · sổ gốc' : ''}` : row.web_khong_ngay ? 'không ngày · sổ gốc' : '—';
      // Thành tiền đúng bằng đơn giá: màn hẹp không nhắc lại đơn giá.
      const same = row.web?.amount_vnd != null && row.web.amount_vnd === row.web.unit_price_vnd ? ' same' : '';
      return `<tr class="t-${status.tone}${same}"><td class="cont">${esc(row.cont)}</td><td class="day">${day ? esc(dateText(day)).replace(/\/\d{4}$/, '<span class="wide">$&</span>') : '<span class="muted">không ngày</span>'}</td>
        <td class="src" data-name="Booking">${booking}</td><td class="src${row.web || row.web_khong_ngay ? '' : ' none'}" data-name="Web">${web}</td>${priceCells(row.web)}<td class="st">${chipHtml(status)}</td></tr>`;
    }).join('');
    const onWeb = item.rows.filter(row => row.web);
    const inSum = onWeb.filter(row => counted(row.web));
    const contSum = F.sum(inSum.map(row => row.web.amount_vnd));
    const left = [[onWeb.filter(row => row.web.amount_vnd == null).length, 'chưa có giá hoặc chờ kiểm'],
      [onWeb.filter(row => row.web.amount_vnd != null && !counted(row.web)).length, 'tính vào nợ tháng khác']]
      .filter(([n]) => n).map(([n, text]) => `${number(n)} cont ${text}`);
    // Số 0 là "0" nhạt như cột Phát sinh của hàng khách, để hai chỗ đọc giống nhau.
    const line = (label, value, cls = '') => `<tr class="${cls}"><th scope="row" colspan="6">${label}</th>${value}<td></td></tr>`;
    const sum = value => F.moneyHtml(F.sum([value]).toString(), { tag: 'td', cls: 'num' });
    const sums = [line(`Cộng ${number(inSum.length)} cont${left.length ? ` <span class="muted"><span class="dot">· </span>${left.join(' · ')}, không cộng</span>` : ''}`, sum(contSum))];
    if (item.charges_vnd != null) {
      const other = F.sum([item.charges_vnd]) - contSum;
      if (other !== 0n) sums.push(line('<span class="wide">Khoản khác: </span>VAT, phí lẻ, điều chỉnh', F.moneyHtml(other.toString(), { tag: 'td', cls: 'num', sign: true })));
      sums.push(line(`Phát sinh ${esc(monthTitle(body.month).toLowerCase())}`, sum(item.charges_vnd), 'total'));
    }
    const head = '<tr><th scope="col">Container</th><th scope="col">Ngày chuyến</th><th scope="col">Booking</th><th scope="col">Web</th>'
      + '<th scope="col" class="num">Đơn giá</th><th scope="col" class="num">Phụ phí</th><th scope="col" class="num">Thành tiền</th><th scope="col">Tình trạng</th></tr>';
    return `<table class="trip-table priced"><thead>${head}</thead><tbody>${lines}</tbody>${onWeb.length || item.charges_vnd != null ? `<tfoot>${sums.join('')}</tfoot>` : ''}</table>`;
  }

  // Phát sinh tháng của từng sổ (get_month_customers, cùng số với Tổng quan khi lọc tháng), viết đủ đồng như bảng xổ. null: chủ hàng
  // chưa có sổ web (hay máy chủ chưa có số), không như 0. Đã thu, còn nợ ở Tổng quan lọc tháng (link ở ghi chú đầu trang).
  // BC-02: còn cont chưa tính thì ghi ngay dưới số tiền; chưa tính cont nào thì ghi "Chưa tính", không để giống tháng phát sinh 0.
  const moneyCell = (value, tip = '', count = null) => {
    // Chưa tính cont nào thì số tiền đã ghi "Chưa tính", bỏ câu "Đã tính 0/4" ở dòng dưới.
    const left = M.pricingText(count).replace(/^Đã tính 0\/\d+ · /, '');
    // Màn hẹp mỗi ý một dòng ("Đã tính 12/13", "1 chưa giá"): giữ cả số đã tính để người xem khỏi tự trừ (kiểm thử 18/12/2026, BC-1).
    const part = (text, i) => (i ? `<span><span class="wide"> · </span>${esc(text)}</span>` : `<span>${esc(text)}</span>`);
    const under = left ? `<small class="left">${left.split(' · ').map(part).join('')}</small>` : '';
    // Cột Phát sinh là số chính của bảng nên đậm vừa (is-key); chưa có số "—", bằng 0 "0" đều nhạt (CongNoFormat.moneyClass).
    if (value == null) return F.moneyHtml(null, { tag: 'td', cls: 'num money none is-key cn-pin-end' });
    if (F.sum([value]) === 0n) return `<td class="${F.moneyClass(value)} num money zero is-key cn-pin-end">${left ? 'Chưa tính' : '0'}${under}</td>`;
    return `<td class="${F.moneyClass(value)} num money is-key cn-pin-end"${tip ? tipAttr([tip]) : ''}>${F.money(value)}${under}</td>`;
  };
  const moneyTotal = list => {
    const values = list.map(item => item.charges_vnd).filter(value => value != null);
    return values.length ? F.sum(values).toString() : null;
  };

  function customers(body) {
    const onlyWeb = webOnly(body);
    const list = M.filter(body.customers, { show: state.show, family: state.family, month: body.month });
    const all = body.customers.length;
    const countOf = show => M.showCount(body.customers, show, { family: state.family, month: body.month });
    const issues = countOf('lech').customers;
    const scope = { BIEN: ' biển', BO: ' bộ' }[state.family] ?? '';
    // Việc của máy (chờ lượt so) và cont chưa tính tiền: nút lọc riêng, không gộp vào việc người phải xem (BC-02, BC-03).
    const pick = (show, label) => {
      const n = countOf(show);
      if (!onlyWeb || (!n.customers && state.show !== show)) return '';
      return `<button type="button" class="cn-chip work" id="show-${show}" data-show="${show}" aria-pressed="${state.show === show}">${label} <span class="cn-count">${number(n.customers)}</span><span class="wide">khách / ${number(n.trips)} chuyến</span></button>`;
    };
    const seg = (value, label) => `<button type="button" class="seg${state.family === value ? ' on' : ''}" data-family="${value ?? ''}" aria-pressed="${state.family === value}">${label}</button>`;
    const rows = list.map(item => {
      const key = M.customerKey(item);
      const open = state.open.has(key);
      const name = item.name ? esc(item.name) : `<span class="muted">Chưa rõ sổ · ${esc(item.owner || '—')}</span>`;
      const chips = M.chips(item, body.current, onlyWeb);
      const sheet = onlyWeb ? '' : `<td class="num">${number(item.sheet)}</td>`;
      const money = onlyWeb ? moneyCell(item.charges_vnd, '', M.pricing(item, body.month))
        : `<td class="num money is-key cn-pin-end">${item.amount_vnd && item.amount_vnd !== '0' ? esc(F.short(item.amount_vnd, 'tr')) : '—'}</td>`;
      return `<tr class="cust${item.issues ? ' has-issue' : ''}${open ? ' open' : ''}" data-key="${esc(key)}">
        <th scope="row" class="cn-pin"><button type="button" class="cust-btn" aria-expanded="${open}"><span class="caret" aria-hidden="true"></span><span class="who">${name}</span>${item.commodity ? ` <span class="com">${esc(item.commodity)}</span>` : ''}</button></th>
        <td class="fam">${esc(M.familyText(item.families))}</td><td class="num" data-name="Booking">${number(item.booking)}</td>${sheet}<td class="num" data-name="Web">${number(item.web)}</td>
        <td class="see"><div class="chips">${chips.length ? chips.map(chipHtml).join('') : chipHtml({ text: onlyWeb ? 'Khớp booking' : 'Khớp', tone: 'ok' })}</div></td>${money}</tr>${open ? tripRows(item, body) : ''}`;
    }).join('');
    // Sổ web: tiêu đề hai tầng để biết số nào là cont, số nào là tiền.
    const charges = `<th scope="col" class="num is-key cn-pin-end" rowspan="2" tabindex="0"${tipAttr(['Phát sinh', 'Chuyến, phụ phí, điều chỉnh của tháng (như dòng Tổng tháng của sổ)'])}>Phát sinh (đ)</th>`;
    const head = onlyWeb
      ? `<tr><th scope="col" rowspan="2" class="cn-pin">Khách</th><th scope="col" rowspan="2">Loại</th><th scope="colgroup" colspan="2" class="grp">Số cont</th><th scope="col" rowspan="2">Cần xem</th>${charges}</tr>
        <tr class="sub"><th scope="col" class="num">Booking</th><th scope="col" class="num">Web</th></tr>`
      : '<tr><th scope="col" class="cn-pin">Khách</th><th scope="col">Loại</th><th scope="col" class="num">Booking</th><th scope="col" class="num">Sheet</th><th scope="col" class="num">Web</th><th scope="col">Cần xem</th><th scope="col" class="num is-key cn-pin-end">Tiền trên Sheet</th></tr>';
    const count = field => list.reduce((total, item) => total + (item[field] ?? 0), 0);
    const foot = onlyWeb && list.length ? `<tfoot><tr><th scope="row" class="cn-pin">Cộng ${number(list.length)} khách</th><td class="fam"></td><td class="num" data-name="Booking">${number(count('booking'))}</td><td class="num" data-name="Web">${number(count('web'))}</td><td class="see"></td>${
      moneyCell(moneyTotal(list), `Phát sinh, cộng ${number(list.length)} khách đang hiện`, M.pricingSum(list, body.month))}</tr></tfoot>` : '';
    // Không có việc tay mà máy còn chuyến chờ so: nói rõ để "0" không bị hiểu là mọi thứ đã so xong (BC-03).
    const waiting = onlyWeb && state.show === 'lech' ? countOf('cho-so') : { customers: 0 };
    const none = waiting.customers
      ? `Không có khách${scope} nào cần xem. Còn ${number(waiting.customers)} khách / ${number(waiting.trips)} chuyến web ghi sau lượt so${timeText(body.checked_at) ? ` lúc ${esc(timeText(body.checked_at))}` : ''}, máy so ở lượt sau. <button type="button" class="btn" data-show="cho-so">Xem các khách này</button>`
      : 'Không có khách nào khớp bộ lọc.';
    return `<section class="cust-box" aria-label="Theo khách"><div class="cust-tools"><h2>Khách <span class="muted">(${number(list.length)}${list.length !== all ? `/${number(all)}` : ''})</span></h2>
      <label class="only"><input type="checkbox" id="only-issues"${state.show === 'lech' ? ' checked' : ''}> <span><span class="wide">Chỉ khách </span>cần xem</span> <span class="cn-count">${number(issues)}</span></label>${pick('cho-so', 'Chờ lượt so')}${pick('chua-gia', 'Chưa tính tiền')}
      <div class="segs" role="group" aria-label="Lọc biển hay bộ">${seg(null, 'Tất cả')}${seg('BIEN', 'Biển')}${seg('BO', 'Bộ')}</div></div>
      <div class="cn-table-wrap"><table class="cn-table cust-table${onlyWeb ? ' grouped' : ''}"><thead>${head}</thead>
      <tbody>${rows || `<tr><td colspan="${onlyWeb ? 6 : 7}" class="empty">${none}</td></tr>`}</tbody>${foot}</table></div></section>`;
  }

  function paint() {
    const body = state.body;
    if (!body) return;
    const signature = JSON.stringify([body, state.show, state.family, [...state.open], state.showMissing, state.missing]);
    if (signature === state.painted) return;
    state.painted = signature;
    paintMonthNav(body);
    // Lý do tải xong thì vẽ lại cả vùng: giữ tiêu điểm ở nút khách (hay nút có id) người vừa bấm bằng phím.
    const active = root.contains(document.activeElement) ? document.activeElement : null;
    const activeKey = active?.classList.contains('cust-btn') ? active.closest('tr.cust')?.dataset.key : null;
    // Vẽ ra đúng chữ HTML đang hiện thì giữ nguyên cây DOM: bấm một khách mở lý do, khi phản hồi về vẫn vẽ lại nhưng thường ra cùng
    // chữ; thay cả cây thì nút, ô và dòng đang cầm (tiêu điểm, cuộn trong khung, test đang đọc) thành nút đã tách khỏi trang.
    const html = `${notice(body)}${summary(body)}${missingSection(body)}${customers(body)}`;
    if (html === state.html) { document.body.dataset.loaded = '1'; return; }
    state.html = html;
    root.innerHTML = html;
    // Bảng khách rộng hơn khung (761–1100px) thì cuộn trong khung, cột Khách và Phát sinh ghim; vẽ lại thì đo lại.
    for (const wrap of root.querySelectorAll('.cn-table-wrap')) CongNoThanhPhan.table(wrap, { label: 'Bảng khách của báo cáo tháng' });
    if (activeKey) root.querySelector(`tr.cust[data-key="${CSS.escape(activeKey)}"] .cust-btn`)?.focus({ preventScroll: true });
    else if (active?.id) $(active.id)?.focus({ preventScroll: true });
    document.body.dataset.loaded = '1';
  }

  async function load() {
    const mine = ++turn;
    try {
      const response = await fetch(`/api/v7/report/month${state.month ? `?month=${state.month}` : ''}`, { cache: 'no-store' });
      if (!response.ok) throw Error(String(response.status));
      const body = await response.json();
      if (mine !== turn) return;   // người dùng vừa đổi tháng: lượt mới hơn sẽ vẽ
      state.body = body;
      state.month = state.month ?? body.month;
      $('as-of').textContent = `Cập nhật ${timeText(body.now)}`;
      $('error').hidden = true;
      if (state.missing?.month === body.month && !state.missing.loading) state.missing = null;   // làm mới: đọc lại lý do
      paint();
      needMissing();
    } catch {
      if (mine !== turn) return;
      const alert = $('error');
      alert.hidden = false;
      alert.innerHTML = `${esc(F.loadError('báo cáo tháng'))}<button type="button" class="btn" id="retry">Thử lại</button>`;
      if (!state.body) { root.replaceChildren(); state.html = null; }
      document.body.dataset.loaded = '1';
    }
  }

  function showMonth(month) {
    if (!M.MONTH.test(month ?? '') || month === state.month) return;
    state.month = month;
    state.open.clear();
    syncAddress();
    load();
  }

  document.addEventListener('click', event => {
    const target = event.target.closest('button, a');
    if (!target) return;
    if (target.id === 'retry' || target.id === 'refresh-data') return load();
    if (target.id === 'retry-missing') return loadMissing(state.body.month);
    if (target.id === 'show-missing') {
      state.showMissing = !state.showMissing;
      syncAddress();
      paint();
      needMissing(state.showMissing);
      if (state.showMissing && state.missing?.rows) $('missing')?.scrollIntoView({ block: 'nearest' });
      return $('show-missing')?.focus({ preventScroll: true });
    }
    if (target.dataset.month) return showMonth(target.dataset.month);
    if (target.dataset.show) {
      state.show = state.show === target.dataset.show ? null : target.dataset.show;
      syncAddress();
      paint();
      if (target.id.startsWith('sum-')) document.querySelector('.cust-box')?.scrollIntoView({ block: 'nearest' });
      return $(target.id || 'show-cho-so')?.focus({ preventScroll: true });
    }
    if (target.classList.contains('seg')) {
      state.family = target.dataset.family || null;
      syncAddress();
      return paint();
    }
    if (target.classList.contains('cust-btn')) {
      const key = target.closest('tr').dataset.key;
      if (state.open.has(key)) state.open.delete(key); else state.open.add(key);
      // Mở khách có chuyến web chưa có thì phải đọc lý do: đặt trạng thái "đang đọc" trước rồi vẽ một lần, không vẽ cả vùng hai lần liên tiếp.
      needMissing();
      paint();
      document.querySelector(`tr.cust[data-key="${CSS.escape(key)}"] .cust-btn`)?.focus();
    }
  });
  root.addEventListener('toggle', event => { if (narrow.matches) notesOpen = event.target.open; }, true);
  narrow.addEventListener('change', () => { state.painted = null; paint(); });
  document.addEventListener('change', event => {
    if (event.target.id === 'month-pick') showMonth(event.target.value);
    if (event.target.id === 'only-issues') {
      state.show = event.target.checked ? 'lech' : null;
      syncAddress();
      paint();
      $('only-issues')?.focus();
    }
  });
  load();
})();
