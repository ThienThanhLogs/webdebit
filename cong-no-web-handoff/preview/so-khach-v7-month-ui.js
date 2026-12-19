/* Sổ khách V7 bản live — các bảng tháng: tháng nào có chip, tháng nào đang xem, thanh chip tháng dính đầu sổ, thanh của
 * bảng tháng (Debit note, dòng tóm tắt tiền của tháng), thân tháng (bảng chuyến của so-khach-v7-trips-ui.js bên trái,
 * phiếu thu của so-khach-v7-pay-ui.js bên phải), dòng điều chỉnh, dòng mờ "đã chuyển sang tháng", dòng Tổng tháng.
 * SO-GON-05 (1/11/2026, thay H1 của SO-GON-04): một tháng trên màn hình; hàng chip là chỗ chọn tháng duy nhất. Số tiền lấy
 * nguyên từ GET; tổng cột phụ phí do model cộng (ARCH-03).
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).month = ctx => {
  'use strict';
  const { root, model, escape, fmt, num, dateText, monthKey, monthLabel, liveOpenMonth, columns, ghosts, redraw, showNotice,
    legacyTripRow, webTripRow, sheetPendingRows, bookingMissingRows, payRows, rowPick, rowMore } = ctx;
  const { short } = CongNoFormat;
  // Chuyến Sheet chưa vào sổ: dòng mới, hoặc lệch mà chưa nối được dòng nào trong sổ.
  const sheetPending = row => row.sync_state === 'NEW' || !row.existing_id;
  // DONG-MO-BOOKING-01: chuyến booking sổ chưa có; bỏ chuyến đã hiện thành dòng Sheet chờ (cùng container, lệch không quá 3 ngày).
  const contKey = value => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const near = (a, b) => Math.abs(Date.parse(String(a).slice(0, 10)) - Date.parse(String(b).slice(0, 10))) <= 3 * 86400000;
  const bookingMissing = (data, key, sheetRows) => (data.booking_missing?.items ?? []).filter(row => monthKey(row.date) === key
    && !sheetRows.some(other => contKey(other.container) === contKey(row.container) && near(other.event_date, row.date)));
  // Xuống dòng giữa các hàng của bảng tháng, giữ đúng như trước khi tách file để DOM không đổi.
  const GAP = '\n          ';

  // ?month=yyyy-mm (từ Công nợ theo tháng, Đòi nợ): xem tháng đó và cuộn tới sau lần vẽ đầu có tháng đó.
  const wanted = /^\d{4}-(0[1-9]|1[0-2])$/.exec(new URLSearchParams(location.search).get('month') ?? '')?.[0] ?? null;
  // Tháng đang xem (SO-GON-05): chọn ở lần vẽ đầu, rồi chỉ đổi khi người dùng bấm chip hoặc một phần gọi showMonth; chỉ sống
  // trong tab. Tự cập nhật, bỏ đánh dấu ?loc= hay qua ngày không làm sổ tự nhảy tháng.
  let selected = wanted;
  let scrollTarget = wanted;
  // Mở tới đúng một chuyến hay một phiếu (?chuyen=, ?nguon=, ?phieu=): chuyến đã sang tháng khác từ lúc có liên kết thì theo tháng thật của chuyến (QT-01).
  let exact = ['chuyen', 'nguon', 'phieu'].some(name => new URLSearchParams(location.search).has(name));
  // Tháng đang hiện ở lần vẽ gần nhất (để showMonth biết có cần vẽ lại không).
  let lastOpen = null;

  // Tháng có bảng, xếp theo tháng: tháng server có số; tháng hiện tại (giờ VN theo server, đồng hồ máy khi server cũ chưa trả)
  // dù chưa có dữ liệu, để thanh tháng luôn có tháng đang làm; tháng mà một dòng rơi vào.
  function bookMonths(data, active) {
    const openKey = monthKey(data.today_month) || liveOpenMonth;
    const groups = [...(data.months ?? [])];
    if (active && !groups.some(item => monthKey(item.month) === openKey)) {
      groups.push({ month: `${openKey}-01`, placeholder: true });
      groups.sort((a, b) => monthKey(a.month).localeCompare(monthKey(b.month)));
    }
    // Khoản "cấn trừ đi" của sổ nguồn nằm ở tháng của ngày trả, trong khối TIỀN KHÁCH TRẢ (số âm).
    const outgoing = new Map();
    for (const item of data.outgoing_offsets ?? []) {
      const key = monthKey(item.date);
      if (!outgoing.has(key)) outgoing.set(key, []);
      outgoing.get(key).push({ pid: item.pid, date: item.date, method: 'CẤN TRỪ', offset_pair_id: item.offset_pair_id,
        counterparty_customer_id: item.counterparty_customer_id, counterparty_name: item.counterparty_name, outgoing: true,
        void_reason: item.void_reason, voided_by_event: item.voided_by_event, line: { amount_vnd: item.amount_vnd, kind: 'offset' } });
      if (!groups.some(group => monthKey(group.month) === key)) groups.push({ month: `${key}-01`, placeholder: true });
    }
    // Đổi ngày sang tháng khác: chuyến/dòng sổ gốc tự sang bảng tháng đó, chưa có bảng thì bảng tự hiện.
    for (const row of [...(data.trips ?? []), ...(data.legacy_rows ?? []), ...ghosts,
      ...(data.receipts ?? []).map(item => ({ month: item.date })),
      ...(data.sheet_sync?.items ?? []).filter(sheetPending).map(item => ({ month: item.event_date })),
      ...(data.booking_missing?.items ?? []).map(item => ({ month: item.date }))]) {
      const key = monthKey(row.month);
      if (key && !groups.some(group => monthKey(group.month) === key)) groups.push({ month: `${key}-01`, placeholder: true });
    }
    groups.sort((a, b) => monthKey(a.month).localeCompare(monthKey(b.month)));
    return { groups, openKey, outgoing };
  }

  // Tháng có số liệu: có phát sinh hoặc đã thu khác 0 (số của server), hoặc có dòng rơi vào (chuyến, sổ gốc, phiếu thu,
  // chuyến Sheet chờ). Tháng hiện tại server trả toàn 0 khi chưa có gì thì không tính.
  const nonZero = value => value != null && !/^-?0*$/.test(String(value));
  function hasRows(data, item) {
    const key = monthKey(item.month);
    return nonZero(item.charges_vnd) || nonZero(item.received_vnd)
      || [...(data.trips ?? []), ...(data.legacy_rows ?? []), ...(data.receipts ?? []).map(row => ({ month: row.date })),
      ...(data.sheet_sync?.items ?? []).filter(sheetPending).map(row => ({ month: row.event_date }))].some(row => monthKey(row.month) === key);
  }
  // Tháng đang xem (SO-GON-05): giữ tháng đã chọn nếu còn chip; chưa chọn thì tháng của ?loc=, rồi tháng hiện tại có số liệu,
  // rồi tháng gần nhất có số liệu, cuối cùng là tháng hiện tại.
  function openMonths(data, groups, openKey) {
    const keys = groups.map(item => monthKey(item.month));
    if (exact) {
      exact = false;
      const months = (ctx.locMonths?.(data) ?? []).filter(key => keys.includes(key));
      if (months.length && !months.includes(selected)) { selected = months[0]; scrollTarget = selected; }
    }
    if (!selected || !keys.includes(selected)) {
      const filled = groups.filter(item => hasRows(data, item)).map(item => monthKey(item.month));
      selected = (ctx.locMonths?.(data) ?? []).find(key => keys.includes(key))
        ?? (filled.includes(openKey) ? openKey : filled.filter(key => key <= openKey).at(-1) ?? filled.at(-1) ?? openKey);
    }
    return selected;
  }

  // Việc chờ của một tháng, cho chấm cam trên chip: cùng điều kiện với ?loc= (so-khach-v7-loc-ui.js) và dòng Sheet chờ.
  // Mỗi mục [số, tên].
  function monthWork(data, key) {
    const trips = (data.trips ?? []).filter(trip => !trip.deleted && monthKey(trip.month) === key);
    const sheet = (data.sheet_sync?.items ?? []).filter(item => monthKey(item.event_date) === key).length;
    return [[trips.filter(trip => trip.status === 'confirmed' && trip.is_missing_price === true).length, 'chưa có giá'],
      [trips.filter(trip => trip.status === 'pending_review').length, 'chờ kiểm'], [sheet, 'từ Sheet cần xem']]
      .filter(([count]) => count > 0);
  }
  // Dòng sổ gốc của tháng: chuyến và khoản thu cùng một hàng Sheet thành một cặp, giữ thứ tự hàng Sheet.
  // Chuyến vẽ ở bảng chuyến, khoản thu ở danh sách phiếu; `d` là các cột Sheet đã đọc (display).
  function legacyPairs(rows) {
    const byRow = new Map();
    for (const row of rows) {
      const d = typeof row.display === 'object' && row.display !== null ? row.display : {};
      const line = byRow.get(d.row) ?? {};
      line[row.kind === 'receipt' ? 'receipt' : 'trip'] = { ...row, d };
      byRow.set(d.row, line);
    }
    return [...byRow.values()];
  }

  // Thanh tháng: Debit note khi tháng có chuyến tính tiền, dòng tóm tắt Nợ đầu tháng + Phát sinh − Đã thu = Còn nợ cuối tháng
  // (SO-GON-05; số lấy nguyên từ GET, mỗi số tiền của tháng vẫn hiện một lần như SO-GON-03). Không còn ổ khóa tháng
  // (BO-KHOA-THANG-01): người sửa được mọi tháng, khóa tháng chỉ còn chặn máy.
  function monthBar(item, key, { debit, totals }) {
    const label = monthLabel(key);
    const debitButton = debit ? `<button class="debit-open" data-month="${escape(key)}" aria-haspopup="dialog" aria-label="Debit note tháng ${label}" data-tip="Debit note tháng ${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg></button>` : '';
    // Số 0 và ô chưa có số chữ nhạt như mọi ô tiền (lớp cn-money của cong-no-thanh-phan.css, CHUAN-GIAO-DIEN-01).
    const part = (name, value, cls) => `<span class="${cls}">${name} <b class="${CongNoFormat.moneyClass(value == null ? null : BigInt(value))}">`
      + `${fmt(value)}${cls === 'month-end' && value != null ? ' đ' : ''}</b></span>`;
    // SO-GON-08 gói 8: dấu + và − vẽ bằng CSS ngay trước số (so-khach-v7-priority.css), không còn cột dấu riêng.
    const stats = `${part('Nợ đầu tháng', item.prior_months_vnd, 'month-prior')}${part('Phát sinh', totals.chargesVnd, 'month-charges')}`
      + `${part('Khách trả', totals.receivedVnd, 'month-received')}${part(`Còn nợ cuối T${label}`, item.end_of_month_vnd, 'month-end')}`;
    return `<tr class="month"><th colspan="${columns.count()}" scope="rowgroup"><span class="month-title">THÁNG ${label}${debitButton}`
      + `</span></th></tr><tr class="month-summary"><td colspan="${columns.count()}"><div class="month-summary-layout">`
      + `<em class="month-stats" aria-label="Đối chiếu số nợ tháng ${label}">${stats}</em><div class="month-pay-slot"></div></div></td></tr>`;
  }

  // Góp ý 23/10/2026: không hiện dòng số dư đầu, dòng "Theo sổ gốc" và dòng chênh do sửa dòng cũ.
  // Các dòng đó vẫn nằm trong số tiền: dòng Tổng tháng lấy phát sinh/đã thu của Sheet từ server (DA-THU-01), chênh ghi ở Lịch sử.
  // XOA-DC-THANG-01: điều chỉnh cả tháng có ô tích ở cột STT và nút ⋯ trong ô số tiền như dòng chuyến (NUT-XOA-DONG-02). Ô số
  // tiền chỉ để đọc.
  function adjustmentRows(adjustments, active) {
    const label = row => `Điều chỉnh ${row.trip_id ? 'chuyến' : 'cả tháng'}${row.note ? ` · ${escape(row.note)}` : ''}`;
    const what = row => `điều chỉnh cả tháng ${fmt(row.amount_vnd)}`;
    const start = row => (row.trip_id == null && active
      ? `<td class="row-stt"><label class="row-pick-hit">${rowPick('adjustment', row.id, what(row))}</label></td>`
        + `<td colspan="${columns.trip() - 2}">${label(row)}</td>`
      : `<td colspan="${columns.trip() - 1}">${label(row)}</td>`);
    const more = row => (row.trip_id != null || !active ? '' : rowMore('adjustment', row.id, what(row)));
    return adjustments.filter(row => row.legacy_row_id == null)
      .map(row => `<tr class="adjustment">${start(row)}${num(fmt(row.amount_vnd)).replace(/<\/td>$/, `${more(row)}</td>`)}</tr>`).join('');
  }

  // Tháng cũ của dòng vừa đổi ngày sang tháng khác: một dòng mờ có Xem / Hoàn tác (ctx.ghosts, so-khach-v7-edit-ui.js).
  const ghostRows = key => ghosts.map((ghost, index) => ghost.month !== key ? '' : `<tr class="ghost"><td colspan="${columns.count()}">`
    + `↪ ${escape(ghost.container || 'Chuyến')} (ngày cũ ${escape(dateText(ghost.oldIso))}) đã chuyển sang tháng ${monthLabel(ghost.to)}`
    + `<button type="button" class="ghost-go" data-row="${escape(`${ghost.kind}-${ghost.id}`)}">Xem</button>`
    + `<button type="button" class="ghost-undo" data-ghost="${index}">Hoàn tác</button></td></tr>`).join('');

  // Dòng Tổng tháng: tổng từng cột phụ phí (chuyến đã tính tiền và dòng sổ gốc của tháng) và Thành tiền của server. Đã thu ở
  // dòng tóm tắt của thanh tháng và đầu khối phiếu thu (SO-GON-06).
  function subtotalRow(item, { active, feeTotalCells, totals }) {
    // Thêm điều chỉnh là một dòng riêng, đứng đúng chỗ dòng điều chỉnh mới sẽ hiện ra; dòng Cộng chỉ còn số (GOT-HINH-THUC-01).
    return `<tr class="adjust-add"><td></td><td colspan="${columns.count() - 1}"><button class="add-month-adjustment" data-month="${escape(item.month)}" ${active ? '' : 'disabled'}>+ Điều chỉnh cả tháng</button></td></tr>`
      // SO-GON-08 gói 7: chữ "Cộng" ở cuối ô, sát số tổng (điện thoại có chữ riêng, so-khach-v7-phone-ui.js).
      + `<tr class="subtotal"><td colspan="${columns.unitPrice()}"><span class="subtotal-label">Cộng</span></td>`
      + `<td class="num unit-total" title="Chỉ cộng giá đã có; bỏ qua chuyến thiếu giá, chờ kiểm hoặc đã loại">${fmt(totals.unitPriceVnd)}</td>`
      + `${feeTotalCells}${num(fmt(totals.chargesVnd), 'amount-total')}</tr><tr class="spacer"><td colspan="${columns.count()}"></td></tr>`;
  }

  // SO-DOI-SOAT-01: màn tới 1100px danh sách phiếu nằm trên bảng chuyến, đẩy chuyến ra khỏi màn: thu gọn sẵn còn số phiếu, tổng tiền ở
  // dòng Khách trả ngay trên. Máy tính có hai cột nên nút này ẩn và danh sách luôn mở (so-khach-v7-kieu-bang.css).
  let paysOpen = false;
  const foldButton = count => `<button type="button" class="pay-fold" aria-expanded="${paysOpen}">${count ? `${count} phiếu` : 'Phiếu đã hủy'}</button>`;
  function setPays(open) {
    paysOpen = open;
    root.querySelector('.pay-block')?.classList.toggle('is-folded', !open);
    root.querySelector('.pay-fold')?.setAttribute('aria-expanded', String(open));
  }
  const openPays = () => setPays(true);

  function monthSection(item, { data, active, openKey, machineLocks, historical, outgoing }) {
    const key = monthKey(item.month);
    const legacyRows = historical.get(key) ?? [];
    const trips = (data.trips ?? []).filter(row => monthKey(row.month) === key);
    const legacy = legacyPairs(legacyRows);
    const totals = { chargesVnd: item.charges_vnd, receivedVnd: item.received_vnd, unitPriceVnd: model.unitPriceTotal(trips, legacyRows) };
    const debit = legacy.some(line => line.trip) || trips.some(trip => trip.status === 'confirmed');
    // CHUYEN-KHONG-HOI-01: dòng chờ tab Sheet hiện ở tháng của nó để xem; không tạo bảng tháng, không tính vào chấm việc.
    const sheetRows = [...(data.sheet_sync?.items ?? []).filter(row => monthKey(row.event_date) === key && sheetPending(row)),
      ...(data.sheet_sync?.waiting_items ?? []).filter(row => monthKey(row.event_date) === key)];
    // DA-THU-01: phiếu nằm ở tháng của ngày thu, đủ số tiền một lần (như Sheet); `lines` là phần trừ nợ còn hiệu lực
    // (phiếu đã hủy: phần bị hủy cùng lệnh hủy).
    const received = (data.receipts ?? []).filter(row => monthKey(row.date) === key).map(row => {
      const lines = (row.allocations ?? []).filter(line => row.voided_by_event != null
        ? line.superseded_by_event === row.voided_by_event : line.superseded_by_event === null);
      return { ...row, lines, line: { amount_vnd: row.amount_vnd, kind: lines[0]?.kind } };
    });
    const receipts = [...received, ...(outgoing.get(key) ?? [])];
    const adjustments = (data.adjustments ?? []).filter(row => monthKey(row.month) === key);
    // SO-GON-02 (29/10/2026, phương án A): phiếu thu là danh sách riêng, không chung hàng với chuyến, để không đọc nhầm
    // "chuyến này trả số tiền này". SO-GON-06 (1/11/2026): danh sách đó là khối ở đầu tháng, bảng chuyến dùng hết bề ngang.
    // Không có bảng nhập chuyến: chuyến vào sổ từ Sheet (NHAP-SHEET-02). Phiếu thu ghi ở khung "Ghi phiếu thu" (SO-GON-04).
    // STT chuyến web nối tiếp các dòng chuyến từ Sheet của tháng (dòng Sheet vẽ trước, như thứ tự trên Sheet).
    const sttBase = new Set(legacyRows.filter(row => row.kind !== 'receipt').map(row => row.display?.row)).size;
    const tripRows = legacy.map(line => line.trip ? legacyTripRow(line.trip) : '').join('')
      + trips.map((trip, index) => webTripRow(trip, index, sttBase)).join('');
    const pays = payRows(key, { legacy, receipts });
    // SK-G5 (audit 25/11/2026): tháng chưa có phiếu nói một lần, đúng chỗ của "· 3 phiếu"; dòng dưới chỉ còn phiếu đã hủy, nếu có.
    const payCount = legacy.filter(line => line.receipt).length + receipts.filter(row => row.voided_by_event == null).length;
    const payBlock = `<tr class="month-pay"><td colspan="${columns.count()}"><div class="pay-block${pays && !paysOpen ? ' is-folded' : ''}">`
      + `<div class="pay-head">Khách trả trong tháng <span class="pay-count"><i class="ph-dot">· </i>${payCount ? `${payCount} phiếu` : 'chưa có phiếu'}</span>${pays ? foldButton(payCount) : ''}</div>`
      + `<table class="ledger-inner pay-list${pays ? '' : ' empty'}" aria-label="Tiền khách trả tháng ${monthLabel(key)}">`
      + '<colgroup><col class="pay-date-col"><col class="pay-method-col"><col class="pay-amount-col"><col class="pay-ref-col"><col class="pay-alloc-col"><col class="pay-act-col"></colgroup>'
      // SO-GON-08 (25): tiêu đề cột nói một lần cho cả bảng, dòng phiếu không lặp chữ "Trừ nợ".
      + `${payCount ? '<thead><tr><th scope="col">Ngày thu</th><th scope="col">Hình thức</th><th scope="col" class="num">Số tiền</th><th scope="col" class="pay-reference">Ghi chú</th><th scope="col">Trừ nợ vào tháng</th><th scope="col"><span class="sr-only">Thao tác</span></th></tr></thead>' : ''}`
      + `<tbody>${pays}</tbody></table></div></td></tr>`;
    const missing = ctx.missingPrice(data).filter(row => row.month === key);
    const missingTip = missing.length ? `Xem ${missing.length} chuyến chưa có giá (${ctx.missingPriceNote(missing)})` : '';
    const badge = missing.length ? `<button type="button" class="month-missing" data-missing-month="${escape(key)}" title="${missingTip}">${missing.length} chưa giá</button>` : '';
    // Cước tàu chưa nhập thì Phát sinh, Cộng và Còn nợ đều đang cao hơn số phải thu: nói ngay cạnh Phát sinh, bấm là tới ô đầu tiên.
    const noOcean = trips.filter(trip => trip.status === 'confirmed' && ctx.lacksOcean(trip, trip.editable === true));
    const oceanBadge = noOcean.length ? `<button type="button" class="month-missing" data-todo="ocean" data-todo-row="trip-${escape(noOcean[0].id)}" `
      + `title="${noOcean.length} chuyến chưa nhập cước tàu: Phát sinh, Cộng và Còn nợ đang cao hơn số phải thu">${noOcean.length} thiếu cước</button>` : '';
    // Vài tháng của sổ gốc đánh STT không theo thứ tự dòng (1, 2, 7… rồi mới 3, 4): số nhảy trông như thiếu chuyến, nên nói rõ ngay
    // cạnh số chuyến. Thứ tự dòng và số thứ tự đều giữ như Sheet (soát UX 17/12/2026 mục 5).
    const sheetStt = legacy.map(line => /^\d+(\.0+)?$/.test(String(line.trip?.d.stt ?? '')) ? Number(line.trip.d.stt) : null).filter(value => value !== null);
    const jumbled = sheetStt.some((value, index) => index > 0 && value < sheetStt[index - 1]);
    const web = trips.filter(row => !row.deleted).length;
    const order = jumbled ? `<span class="stt-order" data-tip="STT nhảy số theo sổ gốc, không thiếu dòng\nDòng xếp đúng thứ tự trên sổ gốc, STT cũng là số sổ gốc đã đánh. Bảng có đủ ${sttBase} dòng sổ gốc${web ? ` và ${web} chuyến trên web` : ''}.">STT nhảy số theo sổ gốc, không thiếu dòng</span>` : '';
    const heading = `<h3>Chuyến trong tháng <span class="trip-count"><i class="ph-dot">· </i>${sttBase + web}<i class="trip-unit"> chuyến</i></span></h3>`;
    // SO-GON-07: tháng hiện tại hiện đủ cột phụ phí riêng, tháng cũ ẩn cột trống; bấm nút thì mọi tháng theo lựa chọn đó tới khi tải lại.
    // Con mắt mở: đang hiện; gạch chéo: đang ẩn. Chú thích ghi số cột (THANH-CHUYEN-01).
    // Kiểu Đối soát không vẽ cột phí nào nên nút này và nút thêm cột phí cũng ẩn (SO-DOI-SOAT-01).
    const recon = ctx.reconOn();
    const feeToggle = !ctx.feeEmpty || recon ? ''
      : `<button type="button" class="fee-cols-toggle" aria-pressed="${ctx.feeShowAll}" aria-label="Hiện ${ctx.feeEmpty} cột phí trống" data-tip="${ctx.feeShowAll ? 'Ẩn' : 'Hiện'} ${ctx.feeEmpty} cột phí trống">`
        + `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>${ctx.feeShowAll ? '' : '<path d="M4 20 20 4"/>'}</svg></button>`;
    // COT-PHU-PHI-03: nút Thêm cột phí thêm cột cho sổ này (so-khach-v7-cot-phi-ui.js).
    const feeAdd = recon ? '' : ctx.feeColumnAdd?.() ?? '';
    const toolbar = `<div class="trip-toolbar">${heading}<div class="trip-view">${ctx.viewButtons()}${feeToggle}</div>${order}<div class="trip-tools">${feeAdd}</div></div>`;
    const body = `${payBlock}<tr class="month-body"><td class="trip-side" colspan="${columns.trip()}">`
      + `<table class="ledger-inner trip-list${columns.shipper() ? '' : ' no-shipper'}"><colgroup>${columns.tags(0, columns.trip())}</colgroup>`
      + `<tbody>${tripRows}</tbody></table></td></tr>`;
    const counted = [...legacyRows.filter(row => row.kind === 'trip'), ...trips.filter(trip => trip.status === 'confirmed')];
    const feeTotals = model.feeColumnTotals(counted.map(row => row.fee_lines ?? []), ctx.shownFeeIds);
    const vatTotal = model.vatTotal(trips, legacyRows);
    const partTotals = ctx.oceanId ? model.pricePartTotals(counted, ctx.oceanId) : null;
    const feeTotalCells = [...ctx.shownCols.map(col => partTotals && col in partTotals ? partTotals[col] : feeTotals.own[ctx.shownFeeIds.indexOf(col)]), feeTotals.otherVnd]
      .map((value, index) => num(value === null ? '' : model.formatVnd(value), ctx.oceanId && ctx.shownCols[index] === ctx.oceanId ? 'fee price-cut' : 'fee')).join('')
      + (columns.vat() ? num(vatTotal === null ? '' : model.formatVnd(vatTotal), 'vat') : '');
    return [`<section id="thang-${escape(key)}"><table class="ledger" aria-label="Sổ khách tháng ${monthLabel(key)}">`
      + `<colgroup>${columns.all()}</colgroup><tbody>`,
    monthBar(item, key, { debit, totals }).replace('Phát sinh <b', `Phát sinh ${badge}${oceanBadge}<b`),
    `${body}${sheetPendingRows(sheetRows, machineLocks.get(key) ?? key !== openKey)}${bookingMissingRows(bookingMissing(data, key, sheetRows))}${adjustmentRows(adjustments, active)}${ghostRows(key)}`,
    `${subtotalRow(item, { active, feeTotalCells, totals })}</tbody></table>${toolbar}</section>`].join(GAP);
  }

  // Chip một tháng trên thanh tháng (THANH-THANG-01, thay cách ghi năm của SK-N8): chữ luôn là "T9", năm đứng riêng ở nhãn
  // nhóm phía trước; chip đang xem chỉ đổi màu, không đổi chữ. Chấm cam là số việc chờ.
  function monthChip(item, data) {
    const key = monthKey(item.month);
    const end = item.end_of_month_vnd == null ? CongNoFormat.BLANK : short(item.end_of_month_vnd);
    const work = monthWork(data, key);
    const todo = work.map(([count, what]) => `${count} ${what}`).join(' · ');
    const total = work.reduce((sum, [count]) => sum + count, 0);
    return `<a class="month-chip${key === selected ? ' on' : ''}" href="#thang-${escape(key)}" data-month="${escape(key)}" `
      + `${key === selected ? 'aria-current="true" ' : ''}`
      + `aria-label="Tháng ${monthLabel(key)} · còn nợ cuối tháng ${escape(end)}${todo ? ` · ${escape(todo)}` : ''}">`
      + `<span class="chip-name">T${Number(key.slice(5, 7))}</span>`
      + `${total ? `<span class="chip-work" title="${escape(todo)}" aria-hidden="true">${total}</span>` : ''}</a>`;
  }

  // THANH-THANG-01 (26/11/2026, người dùng chọn hướng A): thanh tháng là một dải liên tục chia nhóm theo năm, mỗi năm từ tháng
  // đầu của sổ (hoặc T1) tới tháng cuối của sổ (hoặc T12); tháng không có số liệu vẫn có ô mờ không bấm được để vị trí tháng cố
  // định và thấy rõ khoảng trống. Nhãn năm là nút thu/mở nhóm (sửa đổi cùng ngày). Mặc định: sổ không quá FIT_MONTHS tháng (vừa
  // một hàng ở 1280) mở hết; sổ dài hơn chỉ mở năm của tháng đang xem và năm mới nhất. Người bấm thu/mở năm nào thì nhớ trong tab.
  const FIT_MONTHS = 16;
  const yearOpen = new Map();
  const monthIndex = key => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1;
  const keyOf = index => `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`;
  function monthStrip(groups, data, open) {
    const byKey = new Map(groups.map(item => [monthKey(item.month), item]));
    const keys = [...byKey.keys()];
    if (!keys.length) return '';
    const [first, last] = [monthIndex(keys[0]), monthIndex(keys.at(-1))];
    const years = [...new Set(keys.map(key => key.slice(0, 4)))];
    const shown = new Set(last - first < FIT_MONTHS ? years : [keys.at(-1).slice(0, 4), (open ?? keys.at(-1)).slice(0, 4)]);
    return years.map(year => {
      const expanded = yearOpen.get(year) ?? shown.has(year);
      const current = (open ?? '').startsWith(year);
      const count = keys.filter(key => key.startsWith(year)).length;
      const cells = [];
      for (let index = Math.max(first, Number(year) * 12); index <= Math.min(last, Number(year) * 12 + 11); index += 1) {
        const key = keyOf(index);
        cells.push(byKey.has(key) ? monthChip(byKey.get(key), data)
          : `<span class="month-empty" title="Tháng ${monthLabel(key)} không có số liệu">T${index % 12 + 1}</span>`);
      }
      return `<span class="month-group${expanded ? '' : ' collapsed'}"><button type="button" class="month-year${current ? ' current' : ''}" `
        + `data-year="${year}" aria-expanded="${expanded}" title="${expanded ? 'Thu gọn' : 'Mở'} năm ${year} (${count} tháng có số liệu)">`
        + `${year} <span aria-hidden="true">${expanded ? '▾' : '▸'}</span></button>${cells.join('')}</span>`;
    }).join('');
  }
  // Thu/mở một năm ngay trên thanh, không vẽ lại sổ (chữ đang gõ ở tháng đang xem không mất); lần vẽ sau theo yearOpen.
  function toggleYear(button) {
    const expanded = button.getAttribute('aria-expanded') !== 'true';
    yearOpen.set(button.dataset.year, expanded);
    button.closest('.month-group').classList.toggle('collapsed', !expanded);
    button.setAttribute('aria-expanded', String(expanded));
    button.title = `${expanded ? 'Thu gọn' : 'Mở'}${button.title.replace(/^(Thu gọn|Mở)/, '')}`;
    button.lastElementChild.textContent = expanded ? '▾' : '▸';
  }

  // Các bảng tháng và thanh chip tháng của một bản GET.
  function monthSections(data, active) {
    const { groups, openKey, outgoing } = bookMonths(data, active);
    // Khóa tháng chỉ còn chặn máy (BO-KHOA-THANG-01): chỉ để nói vì sao máy chưa tự thêm một chuyến Sheet.
    const machineLocks = new Map((data.month_locks ?? []).map(row => [monthKey(row.month), row.locked]));
    const historical = new Map();
    for (const row of data.legacy_rows ?? []) {
      const key = monthKey(row.month);
      if (!historical.has(key)) historical.set(key, []);
      historical.get(key).push(row);
    }
    const open = openMonths(data, groups, openKey);
    lastOpen = open;
    const book = { data, active, openKey, machineLocks, historical, outgoing };
    // Chỉ vẽ tháng đang xem (SO-GON-05).
    return { sections: groups.filter(item => monthKey(item.month) === open).map(item => monthSection(item, book)).join(''),
      chips: `<nav class="month-chips" aria-label="Các tháng của sổ">${monthStrip(groups, data, open)}${open === openKey || !groups.some(item => monthKey(item.month) === openKey) ? ''
        : `<button type="button" class="month-now" data-month="${escape(openKey)}" title="Về tháng hiện tại, T${monthLabel(openKey)}">Tháng này</button>`}</nav>` };
  }

  // ---- Chip tháng, tháng đang xem ----
  const sectionOf = key => root.querySelector(`#thang-${key}`);
  // Cuộn về đầu tháng (đầu sổ, dưới phần dính); lần cuộn tới ?month= lúc mở trang thì tức thì, vì lần vẽ lại ngay
  // sau đó (danh sách khách về) giữ vị trí cuộn đang có và sẽ cắt ngang một lần cuộn mượt.
  const scrollToMonth = (key, behavior = 'auto') => sectionOf(key)?.scrollIntoView({ block: 'start', behavior });
  // Bấm chip chỉ cuộn khi đầu tháng đã khuất dưới phần dính (đang đọc giữa tháng trước). Đầu tháng còn trong tầm nhìn thì để
  // yên: cuộn khi đó đẩy dải việc không dính phía trên (vd "n chuyến mới từ Sheet chờ duyệt") ra khỏi màn và kéo thanh chip lệch
  // khỏi chỗ con trỏ, mỗi lần đổi tháng trang lại trượt một đoạn (người dùng báo 10/12/2026).
  function revealMonth(key) {
    const section = sectionOf(key);
    if (section && section.getBoundingClientRect().top < (parseInt(getComputedStyle(section).scrollMarginTop, 10) || 0) - 1) scrollToMonth(key);
  }
  // Chuyển sang xem một tháng (vẽ lại); trả về true khi có vẽ lại. Phần khác gọi trước khi tìm một dòng của tháng.
  function showMonth(key) {
    if (!key || lastOpen === key) return false;
    selected = key;
    keepMonth(key);
    redraw();
    return true;
  }
  // Tháng đang xem nằm trên địa chỉ để F5, Back hay gửi link vẫn đúng tháng. Tham số của đúng một chuyến thì bỏ: giữ lại thì lần
  // mở sau theo tháng của chuyến đó, không theo tháng vừa chọn.
  function keepMonth(key) {
    const query = new URLSearchParams(location.search);
    query.set('month', key);
    for (const name of ['chuyen', 'nguon', 'phieu', 'cont', 'mo']) query.delete(name);
    try { window.history.replaceState(window.history.state, '', `${location.pathname}?${query}`); } catch { /* trình duyệt chặn thì chỉ mất chỗ nhớ */ }
  }
  // Người bấm sang tháng khác (chip, "Xem T7/2026" của ?loc=): tháng đang xem còn ô gõ dở thì báo và đứng yên, trả về false.
  function goMonth(key) {
    const section = lastOpen && key !== lastOpen ? sectionOf(lastOpen) : null;
    if (section && busyIn(section)) {
      showNotice(`Tháng ${monthLabel(lastOpen)} còn ô đang sửa hoặc câu hỏi chưa trả lời. Làm xong hoặc bấm Thôi rồi hãy sang tháng khác.`);
      return false;
    }
    showMonth(key);
    return true;
  }
  // Đổi tháng không được làm mất chữ đang gõ hay dòng hỏi đang mở ở tháng đang xem (khung Ghi phiếu thu nằm ngoài sổ, không
  // bị ảnh hưởng).
  function busyIn(section) {
    return [...section.querySelectorAll('.info-input,.money-input,.month-amount,.month-note,.saved-receipt-input')].some(input => input.value.trim())
      || section.querySelector('.review-prompt,.void-prompt,.move-ask,.month-adjustment-input,.paste-review');
  }
  root.addEventListener('click', event => {
    if (event.target.closest('.fee-cols-toggle')) {
      ctx.toggleFeeColumns();
      root.querySelector('.fee-cols-toggle')?.focus({ preventScroll: true });
      return;
    }
    const missing = event.target.closest('.month-missing[data-missing-month]');
    if (missing) { ctx.showLoc('thieu-gia'); return; }
    const fold = event.target.closest('.pay-fold');
    if (fold) { setPays(fold.getAttribute('aria-expanded') !== 'true'); return; }
    const year = event.target.closest('.month-year');
    if (year) { toggleYear(year); return; }
    const chip = event.target.closest('.month-chip,.month-now');
    if (!chip) return;
    event.preventDefault();
    const key = chip.dataset.month;
    if (!goMonth(key)) return;
    revealMonth(key);
    root.querySelector(`.month-chip[data-month="${key}"]`)?.focus({ preventScroll: true });
  });
  // Chip của tháng đang xem được tô (lúc vẽ); sổ nhiều tháng thì thanh chip cuộn ngang để chip đó luôn trong tầm nhìn.
  function markCurrent() {
    const bar = root.querySelector('.month-chips');
    const chip = bar?.querySelector('.month-chip.on');
    if (chip && (chip.offsetLeft < bar.scrollLeft || chip.offsetLeft + chip.offsetWidth > bar.scrollLeft + bar.clientWidth)) {
      bar.scrollLeft = chip.offsetLeft - (bar.clientWidth - chip.offsetWidth) / 2;
    }
  }
  // Sau mỗi lần vẽ: cuộn tới tháng của ?month= (một lần) rồi đưa chip tháng đang xem vào tầm nhìn.
  function monthsAfterRender() {
    if (typeof root.querySelectorAll !== 'function') return;
    if (scrollTarget && sectionOf(scrollTarget)) {
      scrollToMonth(scrollTarget, 'instant');
      scrollTarget = null;
    }
    markCurrent();
  }

  // Tháng sẽ vẽ của bản GET này (cùng luật monthSections): phần lõi cần trước khi dựng khung cột (SO-GON-07).
  function shownMonthKey(data) {
    const { groups, openKey } = bookMonths(data, data.status === 'active');
    return openMonths(data, groups, openKey);
  }
  // Tháng đang xem có phải tháng hiện tại (giờ VN của server) không: tháng hiện tại hiện đủ cột phí, tháng cũ ẩn cột trống (SO-GON-07).
  const shownMonthCurrent = data => data.status === 'active' && shownMonthKey(data) === (monthKey(data.today_month) || liveOpenMonth);

  Object.assign(ctx, { monthSections, monthsAfterRender, showMonth, goMonth, shownMonthKey, shownMonthCurrent, openPays });
};
