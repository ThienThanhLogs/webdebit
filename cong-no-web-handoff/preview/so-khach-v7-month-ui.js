/* Sổ khách V7 bản live — các bảng tháng: tháng nào có chip, tháng nào đang xem, thanh chip tháng dính đầu sổ, thanh của
 * bảng tháng (Debit note, dòng tóm tắt tiền của tháng), thân tháng (bảng chuyến của so-khach-v7-trips-ui.js bên trái,
 * phiếu thu của so-khach-v7-pay-ui.js bên phải), dòng điều chỉnh, dòng mờ "đã chuyển sang tháng", dòng tổng.
 * SO-GON-05 (1/11/2026, thay H1 của SO-GON-04): một tháng trên màn hình; hàng chip là chỗ chọn tháng duy nhất. Số tiền lấy
 * nguyên từ GET; tổng cột phụ phí do model cộng (ARCH-03).
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).month = ctx => {
  'use strict';
  const { root, model, escape, fmt, num, dateText, dayHtml, sheetDay, dateInput, monthKey, monthLabel, liveOpenMonth, columns, ghosts, redraw, showNotice, todayIso,
    legacyTripRow, webTripRow, sheetPendingRows, bookingMissingRows, payBlock, rowPick, rowMore } = ctx;
  const { short } = CongNoFormat, Order = SoKhachV7ThuTu;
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
    for (const row of [...(data.trips ?? []), ...(data.legacy_rows ?? []), ...ghosts, ...(data.trips ?? []).flatMap(trip => trip.sheet_moves ?? []),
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

  // Việc còn phải làm của cả sổ, mỗi việc { month, row, what }. Cùng điều kiện với các dấu trong bảng mà nút "Cần xử lý" lọc
  // (so-khach-v7-kieu-bang-ui.js), nên chấm trên viên tháng và số trên nút luôn nói về đúng các dòng đó. `row` là khóa dòng: một
  // chuyến có hai việc vẫn là một dòng phải xử lý.
  function todoList(data) {
    const list = [];
    const add = (month, row, what) => list.push({ month: monthKey(month), row, what });
    const trips = (data.trips ?? []).filter(trip => !trip.deleted);
    // Giá lạ đang chờ ở ô (GIA-DON-VI-01): kể riêng, chuyến đó thôi nằm trong số thiếu giá.
    const held = ctx.heldPrices(data);
    for (const item of held) add(item.month, item.key, 'giá chưa ghi');
    for (const item of ctx.loiChuaLuu?.() ?? []) add(item.month, item.key, 'số chưa lưu');
    for (const item of ctx.missingPrice(data)) if (!held.some(one => one.key === item.key)) add(item.month, item.key, 'chuyến thiếu giá');
    for (const trip of trips) {
      if (trip.status === 'pending_review') add(trip.month, `trip-${trip.id}`, 'chuyến chờ kiểm');
      if (lacksOcean(data, trip)) add(trip.month, `trip-${trip.id}`, 'chuyến thiếu cước tàu');
    }
    const monthOf = (kind, id) => (kind === 'legacy' ? data.legacy_rows ?? [] : trips).find(row => String(row.id) === String(id))?.month;
    for (const item of [...(data.ps_fees?.review ?? []), ...(data.ps_fees?.hints ?? [])]) {
      if (item.target_kind) add(monthOf(item.target_kind, item.target_id), `${item.target_kind}-${item.target_id}`, 'chuyến có phí cần xem');
    }
    const sheet = data.sheet_sync?.items ?? [];
    sheet.forEach((item, index) => {
      // Dòng mới của ngày sau hôm nay thì tới ngày máy tự đưa vào: chưa phải việc.
      if (item.sync_state === 'NEW') {
        if (item.source_row != null && String(item.event_date ?? '') <= todayIso()) add(item.event_date, `sheet-${index}`, 'chuyến chờ vào sổ');
      } else if (!item.existing_id) add(item.event_date, `sheet-${index}`, 'chuyến khác Sheet');
      else if (item.sync_state === 'CONFLICT' && model.sheetNeedsPerson(item)) add(monthOf(item.existing_kind, item.existing_id), `${item.existing_kind}-${item.existing_id}`, 'chuyến khác Sheet');
    });
    for (const item of ctx.doubled(data).values()) add(item.month, item.key, 'chuyến có thể tính 2 lần');
    for (const item of [...(data.sheet_sync?.removed_items ?? []), ...(data.sheet_sync?.cancelled_items ?? [])]) add(item.month, `trip-${item.trip_id}`, 'chuyến booking đã bỏ');
    for (const month of new Set((data.booking_missing?.items ?? []).map(row => monthKey(row.date)))) {
      bookingMissing(data, month, sheetOf(data, month)).forEach((row, index) => add(month, `booking-${index}`, 'chuyến chờ vào sổ'));
    }
    return list;
  }
  // COT-CUOC-TAU-01: chuyến đã có giá mà chưa có cước tàu, ở tháng có vẽ cột Cước tàu (tháng hiện tại, hoặc tháng có chuyến đã tách giá).
  function lacksOcean(data, trip) {
    if (!ctx.oceanId || trip.status !== 'confirmed' || trip.editable !== true || !model.oceanMissing(trip, ctx.oceanId)) return false;
    const key = monthKey(trip.month);
    return key === (monthKey(data.today_month) || liveOpenMonth) || [...(data.trips ?? []), ...(data.legacy_rows ?? [])].some(row => monthKey(row.month) === key
      && (row.domestic_vnd != null || (row.fee_lines ?? []).some(line => Number(line.fee_type_id) === ctx.oceanId)));
  }
  // Chuyến Sheet chưa vào sổ của một tháng: chờ duyệt, lệch chưa nối, chờ tab Sheet (chỉ để xem, CHUYEN-KHONG-HOI-01).
  const sheetOf = (data, key) => [...(data.sheet_sync?.items ?? []).filter(row => monthKey(row.event_date) === key && sheetPending(row)),
    ...(data.sheet_sync?.waiting_items ?? []).filter(row => monthKey(row.event_date) === key)];
  // Chuyến chưa tính đủ vào nợ (chưa có giá, có giá chưa ghi, chờ kiểm, chưa trừ cước tàu), theo tháng: { "2026-12": 2 }. Số nợ từ tháng đó trở đi
  // là số tạm tính (SO-KHACH-MOT-TO-01 (2)). Dòng sổ gốc thiếu đơn giá mà Sheet ghi sẵn Thành tiền thì đã nằm trong nợ.
  function openTrips(data) {
    const open = new Map();   // khóa dòng → tháng: chuyến có hai lý do vẫn đếm một
    for (const { key, month } of [...ctx.missingPrice(data).filter(item => !item.counted), ...ctx.heldPrices(data)]) open.set(key, monthKey(month));
    for (const trip of data.trips ?? []) if (!trip.deleted && (trip.status === 'pending_review' || lacksOcean(data, trip))) open.set(`trip-${trip.id}`, monthKey(trip.month));
    const months = new Map();
    for (const month of open.values()) months.set(month, (months.get(month) ?? 0) + 1);
    return months;
  }
  // Nhãn "tạm tính" cạnh một số nợ, lời nhắc ghi tháng nào còn mấy chuyến; `until` là tháng cuối nằm trong số đó. Đủ số thì không có nhãn.
  function openTag(data, until = '9999-12') {
    const months = [...openTrips(data)].filter(([key]) => key <= until).sort(([a], [b]) => b.localeCompare(a));
    if (!months.length) return '';
    const lines = months.slice(0, 4).map(([key, count]) => `T${monthLabel(key)}: ${count} chuyến`);
    const tip = ['Còn chuyến chưa tính đủ', ...lines, ...(months.length > 4 ? [`và ${months.length - 4} tháng trước đó`] : [])].join('\n');
    return `<em class="tam-tinh" data-tip="${escape(tip)}">tạm tính</em>`;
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

  // Thứ tự hàng chuyến: dòng sổ gốc và chuyến web chung một danh sách, theo dòng của file booking nên container cùng tàu đứng liền nhau
  // (THU-TU-TAU-01, so-khach-v7-thu-tu.js). Chuyến booking không có, và cả tháng của sổ xe, thì theo ngày đang hiện ở cột Ngày (XEP-NGAY-01): cùng ngày
  // thì dòng sổ gốc trước, rồi thứ tự vào sổ; ô ngày là chữ không đọc ra ngày thì đứng cuối.
  function inOrder(data, oldTrips, webTrips) {
    const isoDay = text => { const day = dateInput(String(text ?? '')); return /^\d{4}-\d\d-\d\d$/.test(day) ? day : '9999'; };
    const oldRow = trip => {
      const cur = trip.editable && trip.current ? trip.current : null, d = trip.d ?? trip.display ?? {};
      return { key: `legacy-${trip.id}`, bookingRow: Order.bookingRow(data, 'legacy', trip.id), day: isoDay((cur ? cur.event_date : d.date) || sheetDay(d.raw_date)), loose: !(cur ?? d).container, draw: number => legacyTripRow(trip, number) };
    };
    const webRow = trip => ({ key: `trip-${trip.id}`, bookingRow: Order.bookingRow(data, 'trip', trip.id), day: isoDay(trip.event_date), loose: trip.is_fee_only === true, draw: number => webTripRow(trip, number) });
    return [...oldTrips.map(oldRow), ...webTrips.map(webRow)].sort(Order.byShip);
  }
  // STT đếm lại từ 1 theo thứ tự đó; phí lẻ không phải chuyến nên không có số.
  function drawTrips(data, oldTrips, webTrips) {
    let number = 0;
    return inOrder(data, oldTrips, webTrips).map(row => row.draw(row.loose ? '–' : String(++number))).join('');
  }
  // Chỗ đứng của từng dòng chuyến trong sổ, cho nút "Đến dòng tiếp" đi từ trên xuống.
  const rowOrder = data => new Map(inOrder(data, (data.legacy_rows ?? []).filter(row => row.kind !== 'receipt'), data.trips ?? []).map((row, index) => [row.key, index]));

  // Số nợ của tháng: Nợ đầu tháng + Phát sinh − Đã thu = Nợ cuối tháng (SO-GON-05; số lấy nguyên từ GET, mỗi số tiền của tháng vẫn hiện
  // một lần như SO-GON-03). Khách trả dư: nhãn "Dư …" và số không mang dấu trừ. Dấu + và − của phép cộng vẽ bằng CSS (so-khach-v7-priority.css).
  function sumLines(item, tag) {
    const inCredit = value => /^-/.test(value ?? '');
    // Số 0 và ô chưa có số chữ nhạt như mọi ô tiền (lớp cn-money của cong-no-thanh-phan.css, CHUAN-GIAO-DIEN-01).
    const part = (cls, name, value, shown = value) => `<span class="${cls}">${name} <b class="${CongNoFormat.moneyClass(value == null ? null : BigInt(value))}">${fmt(shown)}</b></span>`;
    const balance = (cls, when, value, note = '') => part(`${cls}${inCredit(value) ? ' in-credit' : ''}`, `${inCredit(value) ? 'Dư' : 'Nợ'} ${when}${note}`, value,
      inCredit(value) ? String(value).slice(1) : value);
    return `${balance('month-prior', 'đầu tháng', item.prior_months_vnd)}${part('month-charges', 'Phát sinh', item.charges_vnd)}`
      + `${part('month-received', 'Đã thu', item.received_vnd)}${balance('month-end', `cuối tháng ${Number(monthKey(item.month).slice(5))}`, item.end_of_month_vnd, tag && ` ${tag}`)}`;
  }
  // Các dòng đó của mọi tháng trong sổ, chỉ để đo (so-khach-v7-dat-khoi.js): cột số nợ rộng theo dòng dài nhất của cả sổ, nên vạch chia hai
  // cột đứng yên khi đổi tháng.
  function sumProbe(data) {
    const first = [...openTrips(data).keys()].sort()[0];
    return (data.months ?? []).map(item => `<em class="month-stats">${sumLines(item, first && first <= monthKey(item.month) ? '<em class="tam-tinh">tạm tính</em>' : '')}</em>`).join('');
  }
  // Không còn ổ khóa tháng (BO-KHOA-THANG-01): người sửa được mọi tháng, khóa tháng chỉ còn chặn máy.
  function monthBar(data, item, key, totals) {
    const label = monthLabel(key);
    const debit = totals.debit ? `<button class="debit-open" data-month="${escape(key)}" aria-haspopup="dialog" aria-label="Debit note tháng ${label}" data-tip="Debit note tháng ${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg></button>` : '';
    return `<tr class="month"><th colspan="${columns.count()}" scope="rowgroup"><span class="month-title">THÁNG ${label}${debit}`
      + `</span></th></tr><tr class="month-summary"><td colspan="${columns.count()}"><div class="month-summary-layout">`
      + `<em class="month-stats" aria-label="Đối chiếu số nợ tháng ${label}">${sumLines(item, openTag(data, key))}</em><div class="month-pay-slot"></div></div></td></tr>`;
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

  // Đầu nhóm các chuyến chưa vào sổ (Sheet chờ duyệt, booking sổ chưa có), đứng sau các chuyến đang tính.
  const waitHead = count => (count ? `<tr class="wait-head"><td colspan="${columns.trip()}"><b>${count}</b> chuyến chờ vào sổ</td></tr>` : '');

  // THEO-BOOKING-01 (bản 26/12/2026): chuyến có tiền rời tháng này vì Sheet booking đổi ngày để lại một dòng mờ, kèm số tiền đã đi theo. Đọc từ
  // `sheet_moves` của GET nên còn sau khi tải lại trang. Không có Hoàn tác: ngày theo Sheet, muốn đổi thì sửa ở Sheet.
  const sheetGhostRows = (trips, key) => trips.flatMap(trip => (trip.sheet_moves ?? []).filter(left => monthKey(left.month) === key).map(left =>
    `<tr class="ghost by-sheet"><td colspan="${columns.count()}">↪ ${escape(trip.container || 'Chuyến')} · ${dayHtml(dateText(left.date))} · <b>${fmt(left.amount_vnd)} đ</b> `
    + `đã sang T${Number(monthKey(trip.month).slice(5))}, theo Sheet booking<button type="button" class="ghost-go" data-go-row="${escape(`trip-${trip.id}`)}">Xem</button></td></tr>`)).join('');

  // Tháng cũ của dòng vừa đổi ngày sang tháng khác: một dòng mờ có Xem / Hoàn tác (ctx.ghosts, so-khach-v7-edit-ui.js).
  // data-row chỉ đặt trên dòng chuyến thật: các phần khác tìm dòng bằng nó, nút Xem mang trùng thì bị nhận nhầm là dòng và lần vẽ dừng giữa chừng.
  // Nút Hoàn tác mang tên dòng và tháng cũ, không mang số thứ tự: đang gõ dở thì sổ hoãn vẽ, nút cũ còn trên màn khi danh sách đã đổi.
  // Sau lần chuyển tay mà máy đổi ngày theo Sheet thì chuyến không còn ở tháng `to`: dòng này hết đúng, không vẽ.
  const stillThere = (ghost, trips) => ghost.kind !== 'trip' || monthKey(trips.find(trip => String(trip.id) === String(ghost.id))?.month) === ghost.to;
  const ghostRows = (trips, key) => ghosts.map(ghost => ghost.month !== key || !stillThere(ghost, trips) ? '' : `<tr class="ghost"><td colspan="${columns.count()}">`
    + `↪ ${escape(ghost.container || 'Chuyến')} (${ghost.oldIso ? `ngày cũ ${escape(dateText(ghost.oldIso))}` : 'trước đó chưa có ngày'}) đã chuyển sang tháng ${monthLabel(ghost.to)}`
    + `<button type="button" class="ghost-go" data-go-row="${escape(`${ghost.kind}-${ghost.id}`)}">Xem</button>`
    // Dòng trước đó chưa có ngày thì không có gì để hoàn tác: máy chủ không nhận ngày trống (INVALID_DATE).
    + `${ghost.oldIso ? `<button type="button" class="ghost-undo" data-ghost="${escape(`${ghost.kind}-${ghost.id}-${ghost.month}`)}">Hoàn tác</button>` : ''}</td></tr>`).join('') + sheetGhostRows(trips, key);

  // Dòng tổng: tổng từng cột phụ phí (chuyến đã tính tiền và dòng sổ gốc của tháng) và Thành tiền của server. Đã thu ở số nợ của tháng và
  // khối phiếu thu (SO-GON-06). Không có chữ "Cộng" (SO-KHACH-MOT-TO-01 (7)): dòng đậm dưới cột số tự nói là tổng.
  function subtotalRow(item, { active, feeTotalCells, totals, open }) {
    const number = Number(monthKey(item.month).slice(5));
    return `<tr class="subtotal" aria-label="Tổng tháng ${number}"><td colspan="2" class="subtotal-act">`
      + `<button class="add-month-adjustment" data-month="${escape(item.month)}" ${active ? '' : 'disabled '}aria-label="Điều chỉnh cả tháng ${number}" data-tip="Điều chỉnh cả tháng ${number}">Điều chỉnh…</button>`
      + `</td><td colspan="${columns.unitPrice() - 2}" class="subtotal-note">${open ? '<span class="tam-tinh">tạm tính</span>' : ''}</td>`
      // Ô dừng của cột giá: Enter ở chuyến cuối tới đây, nên số gõ tiếp theo đà không đè lên chuyến nào (so-khach-v7-loi-dom.js).
      + `<td class="num unit-total" tabindex="-1" data-stop="price" title="Chỉ cộng giá đã có; bỏ qua chuyến thiếu giá, chờ kiểm hoặc đã loại">${fmt(totals.unitPriceVnd)}</td>`
      + `${feeTotalCells}${num(fmt(totals.chargesVnd), 'amount-total')}</tr>`;
  }

  function monthSection(item, { data, active, openKey, machineLocks, historical, outgoing }) {
    const key = monthKey(item.month);
    const legacyRows = historical.get(key) ?? [];
    const trips = (data.trips ?? []).filter(row => monthKey(row.month) === key);
    const legacy = legacyPairs(legacyRows);
    const totals = { chargesVnd: item.charges_vnd, unitPriceVnd: model.unitPriceTotal(trips, legacyRows),
      debit: legacy.some(line => line.trip) || trips.some(trip => trip.status === 'confirmed') };
    const sheetRows = sheetOf(data, key), missingRows = bookingMissing(data, key, sheetRows);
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
    const oldTrips = legacy.flatMap(line => line.trip ?? []);
    const tripRows = drawTrips(data, oldTrips, trips);
    const web = trips.filter(row => !row.deleted).length;
    const count = oldTrips.length + web;
    const heading = `<h3><span class="sr-only">Chuyến trong tháng: </span><span class="trip-count">${count ? `${count} chuyến` : 'Chuyến'}</span></h3>`;
    // SO-GON-07: tháng hiện tại hiện đủ cột phụ phí riêng, tháng cũ ẩn cột trống; bấm nút thì mọi tháng theo lựa chọn đó tới khi tải lại.
    // Bảng rộng hơn màn thì cột trống tự ẩn trước (SO-KHACH-MOT-TO-01 (5)); số trên nút là số cột đang ẩn.
    const feeToggle = !ctx.feeEmpty ? ''
      : `<button type="button" class="fee-cols-toggle" aria-pressed="${ctx.feeShowAll}" aria-label="Hiện ${ctx.feeEmpty} cột phí trống" data-tip="${ctx.feeShowAll ? 'Ẩn' : 'Hiện'} ${ctx.feeEmpty} cột phí trống">`
        + `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M9.2 5v14M14.8 5v14"/></svg>${ctx.feeShowAll ? '' : `<i class="tool-badge" aria-hidden="true">${ctx.feeEmpty}</i>`}</button>`;
    const toolbar = `<div class="trip-toolbar">${heading}<div class="trip-view">${ctx.viewButtons()}</div><div class="trip-tools">${feeToggle}</div></div>`;
    const noTrips = count || sheetRows.length || missingRows.length ? '' : `<tr class="no-trips"><td colspan="${columns.trip()}">Tháng ${Number(key.slice(5))} chưa có chuyến</td></tr>`;
    const body = `<tr class="month-pay"><td colspan="${columns.count()}">${payBlock(key, { legacy, receipts })}</td></tr><tr class="month-body"><td class="trip-side" colspan="${columns.trip()}">`
      + `<table class="ledger-inner trip-list${columns.shipper() ? '' : ' no-shipper'}"><colgroup>${columns.tags(0, columns.trip())}</colgroup>`
      + `<tbody>${tripRows}${noTrips}</tbody></table></td></tr>`;
    const counted = [...legacyRows.filter(row => row.kind === 'trip'), ...trips.filter(trip => trip.status === 'confirmed')];
    const feeTotals = model.feeColumnTotals(counted.map(row => row.fee_lines ?? []), ctx.shownFeeIds);
    const vatTotal = model.vatTotal(trips, legacyRows);
    const partTotals = ctx.oceanId ? model.pricePartTotals(counted, ctx.oceanId) : null;
    const feeTotalCells = [...ctx.shownCols.map(col => partTotals && col in partTotals ? partTotals[col] : (feeTotals.own[ctx.shownFeeIds.indexOf(col)] ?? null)), feeTotals.otherVnd]
      .map((value, index) => num(value === null ? '' : model.formatVnd(value), ctx.oceanId && ctx.shownCols[index] === ctx.oceanId ? 'fee price-cut' : 'fee')).join('')
      + (columns.vat() ? num(vatTotal === null ? '' : model.formatVnd(vatTotal), 'vat') : '');
    return [`<section id="thang-${escape(key)}"><table class="ledger" aria-label="Sổ khách tháng ${monthLabel(key)}">`
      + `<colgroup>${columns.all()}</colgroup><tbody>`,
    monthBar(data, item, key, totals),
    `${body}${waitHead(sheetRows.length + missingRows.length)}${sheetPendingRows(sheetRows, machineLocks.get(key) ?? key !== openKey)}${bookingMissingRows(missingRows)}${adjustmentRows(adjustments, active)}${ghostRows(data.trips ?? [], key)}`,
    `${subtotalRow(item, { active, feeTotalCells, totals, open: openTrips(data).has(key) })}</tbody></table>${toolbar}</section>`].join(GAP);
  }

  // Viên một tháng trên dải tháng (THANH-THANG-01, thay cách ghi năm của SK-N8): chữ luôn là "T9", năm đứng riêng ở nhãn nhóm phía
  // trước; viên đang xem chỉ đổi màu, không đổi chữ. Tháng hiện tại có thêm "tháng này" (CSS vẽ, trình đọc màn hình đọc ở nhãn).
  // Tháng còn việc có chấm; việc gì, mấy chuyến ghi ở lời nhắc.
  function monthChip(item, data, todos, openKey) {
    const key = monthKey(item.month), now = key === openKey;
    const end = item.end_of_month_vnd == null ? CongNoFormat.BLANK : short(item.end_of_month_vnd);
    const kinds = new Map();
    for (const todo of todos.filter(one => one.month === key)) kinds.set(todo.what, (kinds.get(todo.what) ?? 0) + 1);
    const todo = [...kinds].map(([what, count]) => `${count} ${what}`).join(', ');
    return `<a class="month-chip${key === selected ? ' on' : ''}${now ? ' now' : ''}" href="#thang-${escape(key)}" data-month="${escape(key)}" `
      + `${key === selected ? 'aria-current="true" ' : ''}${todo ? `title="${escape(todo)}" ` : ''}`
      + `aria-label="Tháng ${monthLabel(key)}${now ? ' · tháng này' : ''} · nợ cuối tháng ${escape(end)}${todo ? ` · ${escape(todo)}` : ''}">`
      + `<span class="chip-name">T${Number(key.slice(5, 7))}</span>${todo ? '<span class="chip-work" aria-hidden="true"></span>' : ''}</a>`;
  }

  // THANH-THANG-01 (26/11/2026, người dùng chọn hướng A): thanh tháng là một dải liên tục chia nhóm theo năm, mỗi năm từ tháng
  // đầu của sổ (hoặc T1) tới tháng cuối của sổ (hoặc T12); tháng không có số liệu vẫn có ô mờ không bấm được để vị trí tháng cố
  // định và thấy rõ khoảng trống. Nhãn năm là nút thu/mở nhóm (sửa đổi cùng ngày). Mặc định: sổ không quá FIT_MONTHS tháng (vừa
  // một hàng ở 1280) mở hết; sổ dài hơn chỉ mở năm của tháng đang xem và năm mới nhất. Người bấm thu/mở năm nào thì nhớ trong tab.
  const FIT_MONTHS = 16;
  const yearOpen = new Map();
  const monthIndex = key => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1;
  const keyOf = index => `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`;
  function monthStrip(groups, data, open, openKey) {
    const byKey = new Map(groups.map(item => [monthKey(item.month), item]));
    const keys = [...byKey.keys()];
    if (!keys.length) return '';
    const todos = todoList(data);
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
        cells.push(byKey.has(key) ? monthChip(byKey.get(key), data, todos, openKey)
          : `<span class="month-empty" title="Tháng ${monthLabel(key)} không có số liệu">T${index % 12 + 1}</span>`);
      }
      // Năm đang thu gọn thì chấm việc của các tháng trong đó dồn lên nhãn năm (CSS chỉ hiện khi thu gọn).
      const work = new Set(todos.filter(one => one.month.startsWith(year)).map(one => `${one.month} ${one.row}`)).size;
      return `<span class="month-group${expanded ? '' : ' collapsed'}"><button type="button" class="month-year${current ? ' current' : ''}" `
        + `data-year="${year}" aria-expanded="${expanded}" title="${expanded ? 'Thu gọn' : 'Mở'} năm ${year} (${count} tháng có số liệu)${work ? ` · ${work} chuyến cần xử lý` : ''}">`
        + `${year}${work ? '<span class="chip-work" aria-hidden="true"></span>' : ''} <span aria-hidden="true">${expanded ? '▾' : '▸'}</span></button>${cells.join('')}</span>`;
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
    // Chỉ vẽ tháng đang xem (SO-GON-05). Cuộn xuống khỏi khối phiếu thu thì cuối dải tháng nhắc lại phần đã thu và nút ghi phiếu (watchPays).
    const month = groups.find(item => monthKey(item.month) === open);
    const paid = (data.receipts ?? []).filter(row => row.voided_by_event == null && monthKey(row.date) === open).length
      + (outgoing.get(open) ?? []).filter(row => row.voided_by_event == null).length + (historical.get(open) ?? []).filter(row => row.kind === 'receipt').length;
    const recap = `<div class="recap"><button type="button" class="recap-top" title="Lên đầu tháng">Đã thu <b>${fmt(month?.received_vnd)}</b> · ${paid ? `${paid} phiếu` : 'chưa có phiếu'}</button>`
      + `<button type="button" class="recap-open" ${active ? '' : 'disabled'}>+ Ghi phiếu thu</button></div>`;
    return { sections: month ? monthSection(month, book) : '',
      chips: `<nav class="month-chips" aria-label="Các tháng của sổ">${monthStrip(groups, data, open, openKey)}${recap}</nav>` };
  }

  // ---- Chip tháng, tháng đang xem ----
  const sectionOf = key => root.querySelector(`#thang-${key}`);
  // Cuộn về đầu tháng (đầu sổ, dưới phần dính); lần cuộn tới ?month= lúc mở trang thì tức thì, vì lần vẽ lại ngay
  // sau đó (danh sách khách về) giữ vị trí cuộn đang có và sẽ cắt ngang một lần cuộn mượt.
  const scrollToMonth = (key, behavior = 'auto') => sectionOf(key)?.scrollIntoView({ block: 'start', behavior });
  // Bấm chip hay mở trang bằng ?month= chỉ cuộn khi đầu tháng đã khuất dưới phần dính (đang đọc giữa tháng trước). Đầu tháng còn
  // trong tầm nhìn thì để yên: cuộn khi đó đẩy dải việc không dính phía trên (vd "Chuyến bộ chờ chọn sổ") ra khỏi màn và kéo thanh
  // chip lệch khỏi chỗ con trỏ, mỗi lần đổi tháng trang lại trượt một đoạn (người dùng báo 10/12/2026).
  function revealMonth(key, behavior) {
    const section = sectionOf(key);
    if (section && section.getBoundingClientRect().top < (parseInt(getComputedStyle(section).scrollMarginTop, 10) || 0) - 1) scrollToMonth(key, behavior);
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
    if (event.target.closest('.recap-top')) { scrollToMonth(lastOpen); return; }
    const year = event.target.closest('.month-year');
    if (year) { toggleYear(year); return; }
    const chip = event.target.closest('.month-chip');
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
  // Khối phiếu thu đã trôi khỏi màn thì #app có lớp is-past: dải tháng hiện "Đã thu … · n phiếu" và nút ghi phiếu (SO-KHACH-MOT-TO-01 (3)).
  let watcher = null;
  function watchPays() {
    watcher?.disconnect();
    const foot = root.querySelector('.pay-foot');
    if (!foot || typeof IntersectionObserver !== 'function') return;
    const bar = root.querySelector('.month-chips');
    const top = bar && getComputedStyle(bar).position === 'sticky' ? (parseInt(getComputedStyle(bar).top, 10) || 0) + bar.offsetHeight : 0;
    watcher = new IntersectionObserver(([entry]) => root.classList.toggle('is-past', !entry.isIntersecting && entry.boundingClientRect.top < top + 1),
      { rootMargin: `-${top}px 0px 0px 0px` });
    watcher.observe(foot);
  }
  // Sau mỗi lần vẽ: bảo đảm thấy đầu tháng của ?month= (một lần) rồi đưa chip tháng đang xem vào tầm nhìn.
  function monthsAfterRender() {
    if (typeof root.querySelectorAll !== 'function') return;
    if (scrollTarget && sectionOf(scrollTarget)) {
      revealMonth(scrollTarget, 'instant');
      scrollTarget = null;
    }
    markCurrent();
    watchPays();
  }

  // Tháng sẽ vẽ của bản GET này (cùng luật monthSections): phần lõi cần trước khi dựng khung cột (SO-GON-07).
  function shownMonthKey(data) {
    const { groups, openKey } = bookMonths(data, data.status === 'active');
    return openMonths(data, groups, openKey);
  }
  // Tháng đang xem có phải tháng hiện tại (giờ VN của server) không: tháng hiện tại hiện đủ cột phí, tháng cũ ẩn cột trống (SO-GON-07).
  const shownMonthCurrent = data => data.status === 'active' && shownMonthKey(data) === (monthKey(data.today_month) || liveOpenMonth);

  Object.assign(ctx, { monthSections, monthsAfterRender, showMonth, goMonth, shownMonthKey, shownMonthCurrent, openTag, sumProbe, rowOrder });
};
