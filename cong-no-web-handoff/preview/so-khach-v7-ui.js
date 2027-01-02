/* Bản xem sổ khách ẩn danh: chỉ lấy số tiền từ SoKhachV7Model.
 * Bản live (initLive) chỉ giữ trạng thái, dựng ctx, vẽ đầu sổ và tự làm mới; mỗi vùng màn hình do một phần
 * so-khach-v7-*-ui.js vẽ, theo hợp đồng ctx ở so-khach-v7-ctx.js. */
(() => {
  'use strict';
  const live = window.SoKhachV7Api;
  const book = live ? null : structuredClone(SO_KHACH_V7_MAU);
  const model = { ...SoKhachV7Model, ...SoKhachV7PhiModel };
  const root = document.querySelector('#app');
  const suppliedToday = new URLSearchParams(location.search).get('today');
  let today = '2026-10-19';
  if (suppliedToday && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(suppliedToday)
    && !Number.isNaN(Date.parse(`${suppliedToday}T00:00:00Z`))) today = suppliedToday;
  const openMonth = today.slice(0, 7);
  const months = live ? [] : [...book.months].sort((a, b) => a.key.localeCompare(b.key));
  const locks = Object.fromEntries(months.map(month => [month.key, month.key !== openMonth]));
  const history = [];
  let historyOpen = false;
  let monthPrompt = null;
  // Thoát HTML và nhãn tháng "7/2026" dùng chung (CongNoFormat); các phần nhận qua ctx dưới tên escape/monthLabel.
  const { esc: escape, monthLabel, loadError } = CongNoFormat;
  const sheetFieldLabel = field => ({ carrier: 'Hãng tàu', shipper: 'Shipper', event_date: 'Ngày chuyến', origin: 'Điểm đi',
    destination: 'Điểm đến', booking: 'Booking' }[field] || field);
  const resolvableSheetFields = new Set(['carrier', 'shipper', 'origin', 'destination', 'event_date', 'booking']);
  const money = amount => amount === null || amount === undefined ? CongNoFormat.BLANK : model.formatVnd(amount);
  const fieldMoney = amount => amount === null || amount === undefined ? CongNoFormat.BLANK : model.formatVnd(model.parseVnd(amount));
  const outstanding = model?.formatOutstanding;
  // SO-GON-02 (29/10/2026): bản live bỏ cột "Còn nợ cộng dồn" (luôn trống); còn nợ cuối tháng ở thanh tháng.
  // SO-GON-03 (29/10/2026): mỗi số tiền của tháng hiện một lần — thanh tháng chỉ ghi còn nợ cuối tháng (rê chuột xem
  // cách tính), dòng Tổng tháng chỉ cộng cột (phụ phí, Thành tiền, Đã thu).
  // PHU-PHI-01: bản live có các cột phụ phí riêng của sổ chen giữa Đơn giá và Khác, nên số cột đổi theo sổ (useLiveColumns).
  // COT-PHU-PHI-01: không giới hạn số cột riêng (mặc định bảy).
  let labels = live
    ? ['STT', 'Số container', 'Hãng tàu', 'Shipper', 'Ngày chuyến', 'Nơi đi', 'Nơi đến', 'Đơn giá', 'Khác', 'Thành tiền', 'Ngày trả', 'Hình thức',
      'Số tiền trả']
    : ['STT', 'Số container', 'Hãng tàu', 'Ngày chuyến', 'Nơi đi', 'Nơi đến', 'Đơn giá', 'Phụ phí', 'Thành tiền', 'Ngày trả', 'Hình thức',
      'Số tiền trả', 'Còn nợ cộng dồn'];
  let wide = live ? [52, 148, 104, 188, 104, 118, 118, 128, 116, 148, 124, 124, 224] : [52, 148, 104, 104, 118, 118, 128, 116, 148, 112, 112, 150, 158];
  const colTags = (from, to) => wide.slice(from, to).map((width, index) => `<col style="width:${width}px" class="col-${from + index}">`).join('');
  let widths = colTags(0, wide.length);
  let ownCount = 0;
  let ownTypeIds = [];   // mã loại của từng cột riêng đang hiện: tên cột là nút mở menu cột (COT-PHU-PHI-02)
  let bookOnly = [];   // cột đang hiện nào là cột chỉ của sổ này, sau bộ chung (COT-PHU-PHI-03)
  let ownEmpty = [];   // cột riêng chưa có khoản nào trong sổ: hẹp, tên loại chữ nhỏ hai dòng (COT-PHU-PHI-01)
  let feeOver = false;   // cột vẫn không vừa vùng sổ: bảng chuyến cuộn ngang trong khung, không cắt mất cột
  const tight = false;
  let cellKeys = [];
  let showShipper = true;
  let showConsignee = false;   // CONSIGNEE-01: cột Consignee sau Shipper, chỉ ở sổ máy chủ gửi phần `consignee`
  let showVat = false;   // VAT-SO-01: sổ có mốc VAT thì thêm cột VAT (tên kèm mức của tháng đang xem) trước Thành tiền
  const shipperCell = html => showShipper ? html : '';
  const consigneeCell = html => showConsignee ? html : '';
  // SK-N5: sổ chuyến bộ (transport_mode BO của khách) ghi biển số ở ô carrier nên cột tên "Xe"; chưa biết loại sổ thì giữ "Hãng tàu".
  function useLiveColumns(ownNames, shipper = true, ownUsed = ownNames.map(() => true), carrier = 'Hãng tàu', vat = false, ownIds = [],
    ownBook = ownNames.map(() => false), consignee = false, priceTable = false, texts = /** @type {any} */ ({})) {
    showShipper = shipper;
    showConsignee = consignee;
    showVat = vat;
    ownCount = ownNames.length;
    ownTypeIds = ownIds;
    bookOnly = ownBook;
    const price = ownIds.includes('customs') ? model.PACKAGE_PRICE : 'Đơn giá';
    labels = ['STT', 'Số container', carrier, ...(shipper ? ['Shipper'] : []), ...(consignee ? ['Consignee'] : []), 'Ngày chuyến', 'Tuyến',
      price, ...ownNames, 'Khác',
      ...(vat ? [`VAT ${texts.vatRate ?? 8}%`] : []), 'Thành tiền'];
    // GHI-CHU-CHUYEN-01: tên của từng cột, để ghi chú bám đúng cột khi cột dời, ẩn hay thêm. Cột STT không ghi chú được.
    cellKeys = ['', 'container', 'carrier', ...(shipper ? ['shipper'] : []), ...(consignee ? ['consignee'] : []), 'event_date', 'route', 'unit_price_vnd',
      ...ownNames.map((_, index) => typeof ownIds[index] === 'number' ? `fee:${ownIds[index]}` : ownIds[index] ?? ''), 'other_fee_vnd', ...(vat ? ['vat_vnd'] : []), 'amount_vnd'];
    ownEmpty = ownNames.map((_, index) => !ownUsed[index]);
    const family = globalThis.getComputedStyle?.(root)?.fontFamily;
    wide = SoKhachV7ChiaCot.baseWidths({ shipper, consignee, vat, priceTable, family, empty: ownEmpty, book: ownBook, ocean: ownIds.includes('domestic'), ...texts });
    // SO-GON-08 gói 3, THANH-CHUYEN-01: chỗ dư cho Tuyến, Shipper hiện đủ chữ rồi tới tên cột phí một dòng (so-khach-v7-chia-cot.js).
    const font = family ? `400 13px ${family}` : '';
    const fees = ownNames.map((name, index) => ({ index: labels.indexOf(price) + 1 + index, need: SoKhachV7ChiaCot.feeHeadWidth(name, font) }));
    // Chỗ cho cột = vùng sổ trừ viền tờ 1px mỗi bên.
    const fit = fitWidth ? Math.floor(fitWidth) - 2 : 0, route = labels.indexOf('Tuyến'), routeNeed = SoKhachV7ChiaCot.routeWidth(texts.routes ?? [], family);
    wide = SoKhachV7ChiaCot.spread(wide, { fit, route, shipper: shipper ? 3 : -1, fees, routeNeed, shipperNeed: SoKhachV7ChiaCot.textWidth(texts.shippers ?? [], family) });
    // Vẫn không vừa (nhiều cột riêng ở màn 1280): bảng chuyến cuộn ngang trong khung như màn hẹp; tiêu đề cột đi cùng bảng.
    feeOver = Boolean(fitWidth) && wide.reduce((sum, value) => sum + value, 0) + 2 > Math.floor(fitWidth);
    widths = colTags(0, wide.length);
  }
  let fitWidth = 0;
  // MO-SO-NHANH-04: vùng sổ đo được bề ngang khác (lần vẽ đầu chưa biết, mở/đóng khung bên) thì chỉ bề ngang cột đổi: sửa tại chỗ
  // các <col class="col-N"> thay vì dựng lại cả sổ. Bảng chuyển sang hay thôi cuộn ngang (fee-over đổi cấu trúc khung bảng chuyến,
  // renderShell) thì trả false để vẽ lại như cũ; waits (số phí vừa chờ, PHI-ROI-O-01) thì giữ kiểu khung cũ, cột chữ nhường tạm.
  function refitColumns(width, args, waits = false) {
    const wasOver = feeOver;
    fitWidth = width;
    useLiveColumns(...args);
    if (waits && feeOver && !wasOver) wide = SoKhachV7ChiaCot.lend(wide, Math.floor(width) - 2, ['Tuyến', 'Shipper', 'Consignee'].map(name => labels.indexOf(name)).filter(index => index > 0));
    if (waits) feeOver = wasOver; else if (feeOver !== wasOver) return false;
    for (const col of root.querySelectorAll('col[class^="col-"]')) {
      const index = Number(col.className.slice(4));
      if (Number.isInteger(index) && wide[index] !== undefined) col.style.width = `${wide[index]}px`;
    }
    return true;
  }
  // Chỉ số cột: chuyến 0..tripCols-1 (cụm phụ phí từ feeStart()). Bản fixture còn ba cột phiếu thu ở cuối; bản live không
  // (SO-GON-06: phiếu thu là khối riêng ở đầu tháng).
  const tripCols = () => live ? labels.length : labels.length - 3;
  // Cột phụ phí riêng đầu tiên (ngay sau Đơn giá): 8 khi có cột Shipper, 7 khi không, thêm 1 khi có cột Consignee. Cột VAT (nếu có) nằm giữa Khác và Thành tiền.
  const feeStart = () => tripCols() - ownCount - 2 - (live && showVat ? 1 : 0);
  // Khung cột cho các phần vẽ bản live (ctx.columns): luôn đọc bố cục hiện tại, useLiveColumns đổi nó mỗi lần vẽ.
  // Ba cột của bảng phiếu thu đầu tháng (SO-GON-06): ngày trả, hình thức, số tiền kèm tham chiếu và tháng trừ nợ.
  const payTags = () => [190, 150, 300].map((width, index) => `<col style="width:${width}px" class="pay-col-${index}">`).join('');
  const columns = { count: () => labels.length, keys: () => cellKeys, trip: tripCols, feeStart, unitPrice: () => feeStart() - 1, tags: colTags,
    all: () => widths, shipper: () => showShipper, consignee: () => showConsignee, vat: () => live && showVat, shipperCell, consigneeCell, payTags };
  const cell = (value, classes = '') => `<td class="${classes}">${escape(value)}</td>`;
  const num = (value, classes = '') => cell(value, `num ${classes}`);
  const empty = (classes = '') => `<td class="${classes}"></td>`;
  const methods = ['THU TIỀN', 'CẤN TRỪ', 'ỨNG TRƯỚC', 'KHÁC'];
  let notice = '';
  let voidPrompt = null;

  function log(type, description, reason = '') {
    history.unshift({ time: new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }), type, description, reason });
  }

  function reallocate(plan = model.planReallocation(book)) {
    const old = new Map(months.flatMap(month => month.receipts.filter(receipt => receipt.voided === null)
      .map(receipt => [receipt.pid, new Set(months.filter(item => item.receipts.some(line => line.pid === receipt.pid && line.voided === null))
        .map(item => item.key))])));
    for (const month of months) month.receipts = month.receipts.filter(receipt => receipt.voided !== null);
    for (const line of plan.lines) months.find(month => month.key === line.monthKey).receipts.push(line.receipt);
    const changed = plan.changedPids.map(pid => {
      const before = [...(old.get(pid) ?? [])].map(monthLabel).join(', ');
      const after = months.filter(month => month.receipts.some(receipt => receipt.pid === pid && receipt.voided === null))
        .map(month => monthLabel(month.key)).join(', ');
      return `${pid}: tháng ${before} → tháng ${after}`;
    });
    if (changed.length) log('Phân bổ lại', changed.join(' · '));
    notice = plan.changedPids.length
      ? `Đã phân bổ lại khoản thu theo nợ cũ trước: ${plan.changedPids.join(', ')}` : '';
  }

  function editCell(value, field, index, month, classes = '') {
    const what = field === 'unitPriceVnd' ? 'đơn giá' : 'phụ phí';
    return `<td class="num editable ${classes}" tabindex="0" role="button" aria-label="Sửa ${what} dòng ${index + 1} tháng ${monthLabel(month.key)}" `
      + `data-month="${month.key}" data-index="${index}" data-field="${field}">${escape(value)}</td>`;
  }

  function referenceFields(scope = root) {
    const reference = scope.querySelector('.receipt-reference')?.value.trim();
    return reference ? { reference } : {};
  }

  function referenceLine(receipt, entry = false) {
    if (!receipt && !entry) return '';
    const voided = receipt && (receipt.voided != null || receipt.voided_by_event != null);
    const reference = receipt
      ? `<td colspan="3" class="pay receipt receipt-edit${voided ? ' voided' : ''}" data-pid="${escape(receipt.pid)}" data-field="reference" `
        + `tabindex="${voided ? '-1' : '0'}" role="button" aria-label="Sửa tham chiếu ${escape(receipt.pid)}">`
        + `Tham chiếu: ${escape(receipt.reference || '–')}</td>`
      : '<td colspan="3" class="pay"><label>Tham chiếu <input class="receipt-reference" aria-label="Tham chiếu" maxlength="500" '
        + 'placeholder="Tùy chọn: số giao dịch, ngoại tệ/tỷ giá…"></label></td>';
    return `<tr class="reference-row"><td colspan="9"></td>${reference}<td></td></tr>`;
  }

  function renderLine(trip, receipt, index, month) {
    const result = trip ? model.tripAmount(trip) : null;
    const feeOnly = result?.isFeeOnly;
    const missing = result?.isMissingPrice;
    const pending = trip?.status === 'pending_review';
    const open = month.key === openMonth;
    const entry = open && index === month.receipts.length;
    let payCells;
    if (receipt) {
      const voided = receipt.voided !== null, pid = escape(receipt.pid), tab = receipt.voided === null ? '0' : '-1';
      payCells = [
        `<td class="pay pay-start receipt receipt-edit ${voided ? 'voided' : ''}" data-pid="${pid}" data-field="date" tabindex="${tab}">`
          + `${escape(receipt.date)}</td>`,
        `<td class="pay receipt receipt-edit ${voided ? 'voided-method' : ''}" data-pid="${pid}" data-field="method" tabindex="${tab}">`
          + `${escape(voided ? 'ĐÃ HỦY' : receipt.method)}</td>`,
        `<td class="pay num receipt ${voided ? 'voided' : ''}" data-pid="${pid}" tabindex="${tab}">${escape(fieldMoney(receipt.amountVnd))}</td>`];
    } else {
      payCells = [
        `<td class="pay pay-start">${entry ? '<input class="empty-entry receipt-date" aria-label="Ngày trả" placeholder="dd/mm/yyyy" inputmode="numeric">'
          + '<span class="cell-error receipt-date-error" role="status"></span>' : ''}</td>`,
        `<td class="pay">${entry
          ? `<select class="receipt-method" aria-label="Hình thức">${methods.map(method => `<option>${method}</option>`).join('')}</select>` : ''}</td>`,
        `<td class="pay num">${entry ? '<input class="empty-entry receipt-amount" aria-label="Số tiền trả" inputmode="numeric">'
          + '<span class="cell-error receipt-amount-error" role="status"></span>' : ''}</td>`];
    }
    const cells = [
      trip && !feeOnly ? cell(index + 1) : empty(),
      cell(trip?.container ?? (month.opening ? 'Nợ cũ chuyển sang sổ mới' : feeOnly ? 'Phí lẻ' : '')),
      cell(trip?.carrier ?? ''), cell(trip?.date ?? ''), cell(trip?.from ?? ''), cell(trip?.to ?? ''),
      pending ? num(fieldMoney(trip.unitPriceVnd))
        : trip ? editCell(missing ? 'chưa có giá' : fieldMoney(trip.unitPriceVnd), 'unitPriceVnd', index, month, missing ? 'missing' : '') : empty('num'),
      pending ? num(fieldMoney(trip.otherFeeVnd)) : trip ? editCell(fieldMoney(trip.otherFeeVnd), 'otherFeeVnd', index, month) : empty('num'),
      trip ? num(pending ? 'CHỜ KIỂM' : missing ? CongNoFormat.BLANK : money(result.amountVnd)) : empty('num'),
      ...payCells,
      empty('num'),
    ];
    const adjustmentRows = (month.adjustments ?? []).filter(item => trip && item.lineId === (trip.id ?? `${month.key}#${index}`))
      .map(adjustment => `<tr class="adjustment"><td colspan="8">Điều chỉnh chuyến ${index + 1} · <label>Ghi chú <input class="adjustment-note" `
        + `data-month="${month.key}" data-adj="${escape(adjustment.adjId)}" aria-label="Ghi chú điều chỉnh chuyến ${index + 1}" `
        + `value="${escape(adjustment.reason ?? '')}" placeholder="Tùy chọn, Enter lưu"></label></td>${num(money(model.adjustmentAmount(adjustment)))}`
        + '<td class="pay pay-start" colspan="4"></td></tr>').join('');
    return `<tr>${cells.join('')}</tr>${referenceLine(receipt, entry)}${adjustmentRows}`;
  }

  function renderMonth(month, summary, _balance) {
    const label = monthLabel(month.key);
    const open = month.key === openMonth;
    const editable = model.isMonthOpen(locks, month.key);
    const lineCount = Math.max(month.trips.length, month.receipts.length + (open ? 1 : 0));
    const lines = Array.from({ length: lineCount }, (_, index) => renderLine(month.trips[index], month.receipts[index], index, month)).join('');
    const prompt = voidPrompt?.monthKey === month.key
      ? `<tr class="void-prompt"><td colspan="13">Hủy phiếu ${escape(voidPrompt.pid)} — ${money(voidPrompt.totalVnd)} (${voidPrompt.monthCount} tháng) `
        + '<label>Lý do <input class="void-reason" aria-label="Lý do hủy phiếu"></label> <button class="confirm-void">Hủy phiếu</button> '
        + '<button class="cancel-void">Thôi</button><span class="cell-error void-error" role="status"></span></td></tr>' : '';
    const traces = model.voidedLines(book, month.key).map(line => '<tr class="void-trace"><td colspan="13">'
      + `${money(line.amountVnd)} · ${escape(line.date)} · ${escape(line.voidedOn)} · ${escape(line.reason)}</td></tr>`).join('');
    const status = open && notice ? `<tr class="receipt-status"><td colspan="13" role="status">${escape(notice)}</td></tr>` : '';
    const paste = editable ? '<tr class="paste-row"><td colspan="9"><label>Dán các dòng từ Sheet vào đây '
      + `<textarea class="paste-input" data-month="${month.key}" rows="2" aria-label="Dán các dòng từ Sheet vào đây"></textarea></label>`
      + '<span class="paste-error" role="status"></span></td><td class="pay pay-start" colspan="4"></td></tr>' : '';
    const monthAdjustments = (month.adjustments ?? []).filter(item => !item.lineId).map(item => '<tr class="adjustment month-adjustment"><td colspan="8">'
      + `Điều chỉnh cả tháng${item.reason ? ` · ${escape(item.reason)}` : ''}</td>${num(money(model.adjustmentAmount(item)))}`
      + '<td class="pay pay-start" colspan="4"></td></tr>').join('');
    const input = monthPrompt === month.key ? '<tr class="month-adjustment-input"><td colspan="8">Điều chỉnh cả tháng · '
      + `<label>Ghi chú <input class="month-note" aria-label="Ghi chú điều chỉnh cả tháng ${label}"></label></td>`
      + `<td><input class="month-amount" aria-label="Số điều chỉnh cả tháng ${label}" inputmode="decimal" placeholder="+5.000.000">`
      + '<span class="cell-error month-error" role="status"></span></td><td class="pay pay-start" colspan="4"></td></tr>' : '';
    const head = `<tr class="month"><th colspan="13" scope="rowgroup"><span class="month-title">THÁNG ${label}<button class="month-lock" `
      + `data-month="${month.key}" aria-label="${editable ? 'Khóa' : 'Mở khóa'} tháng ${label}" title="${editable ? 'Đang mở' : 'Đã khóa'}" `
      + `aria-pressed="${editable}">${editable ? '🔓' : '🔒'}</button><em>Nợ các tháng trước: ${outstanding(summary.carryVnd)}</em></span></th></tr>`;
    const subtotal = `<tr class="subtotal"><td colspan="8">Tổng tháng ${label} <button class="add-month-adjustment" data-month="${month.key}">`
      + `+ Điều chỉnh cả tháng</button></td>${num(money(summary.totalChargesVnd))}<td class="pay pay-start" colspan="2">Đã thu</td>`
      + `${num(outstanding(summary.receivedVnd), 'pay')}${num(outstanding(summary.endOfMonthVnd))}</tr><tr class="spacer"><td colspan="13"></td></tr>`;
    return `<section id="thang-${escape(month.key)}"><table class="ledger${editable ? '' : ' locked'}" aria-label="Sổ khách tháng ${label}">`
      + `<colgroup>${widths}</colgroup><tbody>${head}${lines}${monthAdjustments}${input}${prompt}${traces}${status}${paste}${subtotal}</tbody>`
      + '</table></section>';
  }

  // Thay #app gỡ ô đang có tiêu điểm và trình duyệt bắn blur (có chữ mới thì cả change) cho ô đó. Đó không phải người dùng rời
  // ô: chặn ngay ở #app, trước trình nghe của ô, để không lần vẽ lại nào gửi chữ đang gõ dở (nút duyệt, STALE_LEDGER…).
  // Ô sửa trong #app lưu theo blur/change; focusout để nguyên cho presence.js (nghe ở document).
  let repainting = false;
  for (const type of ['blur', 'change']) {
    root.addEventListener?.(type, event => { if (repainting) event.stopImmediatePropagation(); }, true);
  }

  function renderShell(view) {
    const scrollY = window.scrollY;
    // SK-N1: vẽ lại (sau mỗi lần sửa) giữ chỗ cuộn ngang của bảng chuyến rộng, không nhảy về cột đầu.
    const scrollX = new Map([...root.querySelectorAll?.('.trip-body-scroll') ?? []].map(box => [box.closest('section')?.id, box.scrollLeft]));
    // Một thanh đầu sổ (góp ý người dùng 23/10/2026): tên khách, Lịch sử, tổng còn nợ.
    // Bản live: đầu trang một dòng = tên khách ▾ (so-khach-v7-head-ui.js, phần đó cũng dời ô tìm khách lên thanh trên), Còn nợ hiện tại
    // của cả sổ (soát UX 17/12/2026 mục 4: số phải thấy ngay, trước đây nằm trong menu ⋯) và menu ⋯ có Lịch sử. Phần còn lại của sổ — dải nút việc chờ và "Làm mới" (không dính),
    // các bảng tháng — nằm trong #the-so.
    const moreOpen = root.querySelector('.page-more')?.open;
    const liveControls = live && document.querySelector('#live-controls');
    const refreshButton = live && document.querySelector('#refresh-data');
    // Nút "Ẩn con trỏ" của presence.js: giữ đúng nút đó (có trình nghe) và dời vào menu ⋯ mỗi lần vẽ (SO-GON-06, sửa đổi 4/12/2026).
    const pointerToggle = live && document.querySelector('.presence-toggle');
    // Bản live: menu trái cũng có "Lịch sử" (mọi sổ), nên nút và khung ở đây nói rõ phạm vi. Trang mẫu không có menu trái, giữ chữ cũ.
    const historyName = live ? 'Lịch sử sổ này' : 'Lịch sử';
    const history = `<button class="history-toggle" aria-expanded="${historyOpen}" aria-controls="history-panel">${historyName}</button>`;
    const total = `<div class="head-item total"><span>Tổng còn nợ (mọi tháng)</span><strong>${view.total}</strong></div></div>`;
    const head = live
      ? `<div class="book-head">${view.pageHead}<div class="head-item total" title="Tổng còn nợ của sổ, gộp mọi tháng"><span>${view.totalName}</span>${view.totalTag}<strong>${view.total}</strong></div>`
        + `<details class="page-more"${moreOpen ? ' open' : ''}><summary aria-label="Thêm: ${historyName}">⋯</summary><div class="page-more-menu">${history}</div></details>${view.entryButton}</div>`
      : `<div class="book-head"><h1>Sổ khách · ${escape(view.customer)}</h1>${history}${view.sheetButton ?? ''}${total}`;
    const pay = index => !live && index >= 9 && index <= 11;
    // COT-PHU-PHI-02: tên cột phí riêng là nút mở menu "Áp dụng cho mọi sổ" (dời, ẩn); cột Khác giữ chữ, trước chữ là dấu + tách cột riêng
    // (COT-PHI-CANH-KHAC-01, view.feeAdd).
    // COT-PHU-PHI-03: cột chỉ của sổ này (sau bộ chung) gạch chân nét đứt, menu "Chỉ sổ này".
    // COT-CUOC-TAU-01: DV hải quan, Nội địa là phần tách của Đơn giá: tên cột chỉ là chữ, không có menu cột phí. Cước tàu luôn đứng ngay
    // sau Đơn giá, nền của nhóm giá (price-cut).
    const columnHead = labels.map((label, index) => {
      const fee = live && index >= feeStart() && index <= feeStart() + ownCount;
      const col = fee ? ownTypeIds[index - feeStart()] : undefined, part = typeof col === 'string';
      const typeId = part ? undefined : col, cut = typeId !== undefined && ownTypeIds[index - feeStart() + 1] === 'customs';
      const book = typeId !== undefined && bookOnly[index - feeStart()];
      // Tháng đang xem đã nói năm nên cột ngày hẹp, tên cột chỉ hiện "Ngày"; chữ đủ vẫn nằm trong ô (chép bảng, trình đọc màn hình).
      const other = fee && col === undefined;
      const text = other ? `${view.feeAdd ?? ''}<span title="Phụ phí">${escape(label)}</span>` : typeId === undefined ? live && label === 'Ngày chuyến' ? 'Ngày<span class="day-year"> chuyến</span>' : escape(label)
        : `<button type="button" class="fee-col-menu${book ? ' is-book' : ''}" data-fee-type="${typeId}" aria-haspopup="menu" aria-expanded="false" `
          + `title="${cut ? 'Khách tự trả hãng tàu, trừ khỏi Giá trọn gói' : `Cột ${escape(label)}${book ? ' · chỉ sổ này: dời, bỏ, dùng cho mọi sổ' : ': dời, ẩn ở mọi sổ'}`}">`
          + `${book ? `<span class="fee-col-name">${escape(label)}</span>` : escape(label)}</button>`;
      return `<th scope="col" class="${pay(index) ? 'pay ' : ''}${!live && index === 9 ? 'pay-start' : ''}`
        + `${fee ? `fee-h num${ownEmpty[index - feeStart()] ? ' fee-narrow' : ''}${cut ? ' price-cut-h' : ''}` : live && index >= columns.unitPrice() ? `num ${index === columns.unitPrice() ? 'unit-h' : index === labels.length - 1 ? 'amount-h' : 'vat-h'}` : ''}"${part && model.PART_TITLES[col] ? ` title="${model.PART_TITLES[col]}"` : label === model.PACKAGE_PRICE ? ' title="Đã gồm cước tàu"' : ''}>${text}</th>`;
    }).join('');
    // Hai lần xuống dòng giữa ba khối giữ đúng như bản trước (DOM không đổi). Bản live (SO-GON-04): thanh chip tháng dính ngay
    // trên tiêu đề cột thay danh sách tháng bên phải; bản fixture giữ danh sách tháng. Khung Lịch sử nằm ngoài #the-so, nút ở đầu trang.
    const aside = `<aside id="history-panel" class="history-panel" aria-label="Lịch sử thay đổi" ${historyOpen ? '' : 'hidden'}><header><h2>${historyName}</h2>`
      + `<button class="history-close" aria-label="Đóng lịch sử">Đóng</button></header>${view.history}</aside>`;
    const book = `${view.notice ?? ''}<div class="layout"><div class="ledger-book${tight ? ' tight' : ''}${live && feeOver ? ' fee-over' : ''}${live && ownTypeIds.includes('customs') ? ' has-ocean' : ''}"${live && feeOver ? ` style="--cont:${wide[1]}px"` : ''}>${view.chips ?? ''}<table class="ledger ledger-head" aria-label="Cột sổ khách">`
      + `<colgroup>${widths}</colgroup><thead><tr class="columns">${columnHead}</tr></thead></table>${view.sections}</div>`;
    const html = (live
      ? [head, '<div id="the-so"><div class="book-bar">'
        + `<div class="book-tasks">${view.barButtons}</div><div class="live-slot"></div>${view.bookTools ?? ''}</div>${book}`, `</div></div>${aside}`]
      : [head, book, `<nav class="months-nav" aria-label="Danh sách tháng"><h2>DANH SÁCH THÁNG</h2>${view.navigation}</nav></div>${aside}`]).join('\n    ');
    repainting = true;
    try { root.innerHTML = html; } finally { repainting = false; }
    // "Cập nhật … · Làm mới" giữ trình nghe của sheet-refresh.js: chỉ dời vào dải đầu sổ.
    const liveSlot = root.querySelector('.live-slot');
    if (liveControls && liveSlot) liveSlot.append(liveControls);
    const more = root.querySelector('.page-more-menu');
    if (pointerToggle && more) more.append(pointerToggle);
    if (live && typeof root.querySelectorAll === 'function') SoKhachV7DatKhoi.place(root, { widths, feeOver, scrollX, unitPrice: columns.unitPrice(), liveControls, refreshButton, sums: view.sums });
    pinReceipts();
    window.scrollTo(0, scrollY);
  }

  // Góp ý 28/10/2026: cuộn xuống trong tháng vẫn thấy các khoản đã thu. SO-GON-02: phiếu thu là danh sách riêng
  // bên phải (không chung hàng với chuyến); cả danh sách dính khi vừa màn. Dài hơn màn thì để yên
  // (không cắt khung: ô chọn sổ cấn trừ mở xuống dưới hàng nhập).
  // Bản fixture dính dưới dòng tháng; bản live (SO-GON-04: dòng tháng không dính nữa) dính dưới tiêu đề cột.
  function pinReceipts() {
    if (typeof root.querySelectorAll !== 'function' || typeof getComputedStyle !== 'function') return;
    const columnHead = live ? root.querySelector('.ledger-head') : null;
    for (const table of root.querySelectorAll('section > table.ledger')) {
      // Bản live (SO-GON-06) không còn danh sách phiếu bên phải để dính.
      const head = columnHead ?? table.querySelector('tr.month th'), stick = table.querySelector('.pay-stick');
      if (!head || !stick) continue;
      const top = (Number.parseInt(getComputedStyle(head).top, 10) || 0) + head.offsetHeight;
      const fits = stick.offsetHeight <= window.innerHeight - top - 8;
      stick.classList.toggle('pinned', fits);
      stick.style.top = fits ? `${top}px` : '';
    }
  }
  if (typeof window.addEventListener === 'function') window.addEventListener('resize', pinReceipts);

  function render() {
    const chain = model.monthChain(book);
    const remaining = model.outstandingByMonth(book);
    const historyItem = item => `<li><time>${escape(item.time)}</time><span>Bản thử — chưa đăng nhập</span><strong>${escape(item.type)}</strong>`
      + `<p>${escape(item.description)}</p>${item.reason ? `<small>Ghi chú/lý do: ${escape(item.reason)}</small>` : ''}</li>`;
    renderShell({ customer: book.customer,
      total: money(chain.totalOutstandingVnd),
      sections: months.map((month, index) => renderMonth(month, chain.months[index], remaining[index])).join(''),
      navigation: months.map((month, index) => `<a href="#thang-${escape(month.key)}"><span>${monthLabel(month.key)}</span>`
        + `<small>${outstanding(remaining[index].outstandingVnd)}</small></a>`).join(''),
      history: history.length ? `<ol>${history.map(historyItem).join('')}</ol>` : '<p>Chưa có thay đổi nào</p>' });
  }

  function initLive() {
    const customerId = Number(new URLSearchParams(location.search).get('customer'));
    if (!Number.isSafeInteger(customerId) || customerId < 1) {
      // Trang chọn khách: một việc là tìm rồi mở sổ. Ô tìm nằm trong trang (có sổ thì lên thanh trên, so-khach-v7-head-ui.js),
      // con trỏ đặt sẵn; chưa có sổ nên không có gì để Làm mới.
      document.body?.classList?.add('picker-home');
      root.innerHTML = '<div class="picker-head"><h1>Sổ khách</h1><p>Chọn khách để mở sổ</p></div>';
      const picker = document.querySelector('#customer-picker');
      const search = document.querySelector('#customer-search');
      if (picker?.id === 'customer-picker') root.append(picker);
      if (search?.id === 'customer-search') {
        search.focus();
        document.querySelector('.picker-open')?.addEventListener?.('click', () => search.focus());
      }
      const button = document.querySelector('#refresh-data');
      if (button?.id === 'refresh-data') button.disabled = true;
      return;
    }
    let snapshot = null;
    // Nút "Làm mới" đọc Sheet ngay (specs/v7-sheet-refresh.md); server chưa bật thì giữ chữ "Cập nhật …".
    let sheetRefresh = null;
    let pendingText = '';
    const clockParts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    const liveOpenMonth = clockParts.find(part => part.type === 'year').value + '-' + clockParts.find(part => part.type === 'month').value;
    // Chữ một số tiền của sổ: ô tiền chung (CHUAN-GIAO-DIEN-01): chưa có số "—", số âm "−", số 0 "0".
    const fmt = value => value === null || value === undefined ? CongNoFormat.BLANK : CongNoFormat.money(BigInt(value));
    const dateText = value => /^\d{4}-\d\d-\d\d$/.test(value ?? '')
      ? value.slice(8) + '/' + value.slice(5, 7) + '/' + value.slice(0, 4) : (value ?? '');
    // SO-KHACH-MOT-TO-01 (7): ngày trong bảng và khối phiếu ghi dd/mm vì tháng đang xem đã nói năm. Năm vẫn nằm trong ô (chỉ không vẽ), nên sửa tại ô,
    // chép sang Excel và trình đọc màn hình có đủ ngày; ngày của năm khác thì hiện cả năm.
    let shownYear = '';
    const shortDay = text => /^\d\d\/\d\d\/\d{4}$/.test(text ?? '') && text.slice(6) === shownYear ? text.slice(0, 5) : text ?? '';
    const dayHtml = text => { const short = shortDay(text); return short === (text ?? '') ? escape(short) : `${short}<span class="day-year">${text.slice(5)}</span>`; };
    const dateInput = value => /^\d\d\/\d\d\/\d{4}$/.test(value) ? value.slice(6) + '-' + value.slice(3, 5) + '-' + value.slice(0, 2) : value;
    const monthKey = value => typeof value === 'string' ? value.slice(0, 7) : '';
    // Ngày trong ô của Sheet (dòng sổ gốc): số ngày Excel ("46032.0", hệ 1900) hoặc chuỗi ISO có giờ → dd/mm/yyyy; chữ khác giữ nguyên.
    const sheetDay = value => {
      const text = String(value ?? '').trim();
      const serial = /^(\d{5})(\.0+)?$/.exec(text);
      if (serial && Number(serial[1]) >= 20000 && Number(serial[1]) <= 80000) {
        const date = new Date(Date.UTC(1899, 11, 30) + Number(serial[1]) * 86400000);
        return `${String(date.getUTCDate()).padStart(2, '0')}/${String(date.getUTCMonth() + 1).padStart(2, '0')}/${date.getUTCFullYear()}`;
      }
      const iso = /^(\d{4})-(\d\d)-(\d\d)(?:[ T]\d\d:\d\d(?::\d\d(?:\.\d+)?)?)?$/.exec(text);
      return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : text;
    };
    // Đổi ngày sang tháng khác (góp ý 23/10/2026): dòng vừa chuyển tô vàng ở tháng mới, tháng cũ giữ một dòng mờ
    // có Xem / Hoàn tác. Chỉ sống trong tab: tải lại trang là hết.
    const moved = new Map();   // `${kind}-${id}` → tháng cũ (yyyy-mm)
    const ghosts = [];         // { kind, id, month, to, container, oldIso }
    const fieldNames = { container: 'số container', carrier: 'hãng tàu', shipper: 'shipper', event_date: 'ngày chuyến', origin: 'nơi đi',
      destination: 'nơi đến', unit_price_vnd: 'đơn giá', other_fee_vnd: 'phụ phí' };
    // PHU-PHI-01: cột phụ phí riêng (fee_columns, đọc lại mỗi lần vẽ) và danh mục loại phụ phí (so-khach-v7-fee-ui.js nạp).
    // COT-PHU-PHI-02 (4/12/2026): fee_columns là bộ cột dùng chung mọi sổ, đổi ở tiêu đề cột (so-khach-v7-cot-phi-ui.js).
    // COT-PHU-PHI-03: sau bộ chung là cột riêng của sổ ("book": true), bookFeeIds theo thứ tự.
    let feeColumnIds = [], bookFeeIds = [];
    // SO-GON-07 (sửa đổi 25/11/2026, người dùng chọn A; SK-G7): tháng đang mở hiện đủ cột phụ phí riêng để gõ thẳng vào lưới như
    // Sheet; tháng khóa ẩn cột riêng không có khoản nào trong tháng. Cấu hình cột của sổ (feeColumnIds) giữ nguyên. Nút ở thanh
    // bảng chuyến đổi cho mọi tháng của lần mở sổ này (feeOverride; trước 17/12/2026 đổi tháng là mất, so hai tháng phải bấm lại),
    // tải lại thì về mặc định; không nhớ theo trình duyệt để mọi máy thấy cùng một bảng (khóa cũ 'so-khach.cot-phi-trong' bị xóa).
    let shownFeeIds = [];
    let oceanId = null, shownCols = [];   // COT-CUOC-TAU-01: xem feeView ở so-khach-v7-phi-model.js
    const columnName = col => String(col).startsWith('ps:') ? String(col).slice(3) : model.PART_NAMES[col] ?? feeTypeName(col);
    let feeEmpty = 0, feeShowAll = false, feeOverride = null;   // feeOverride: true | false khi người dùng đã bấm nút; null: theo mặc định của từng tháng
    const keptFeeIds = new Set();   // cột vừa thêm: còn trống vẫn hiện tới khi tải lại hay bấm nút cột phí trống (COT-PHI-CANH-KHAC-01)
    try { localStorage.removeItem('so-khach.cot-phi-trong'); } catch { /* trình duyệt chặn lưu: không có gì để xóa */ }
    let feeTypes = [];
    const feeTypeName = id => feeTypes.find(type => Number(type.id) === Number(id))?.name ?? `Loại #${id}`;
    // Vẽ lại sổ từ bản đang có (không tải lại). Khung Ghi phiếu thu nằm ngoài #app (so-khach-v7-entry-ui.js) nên chữ đang gõ
    // ở đó không mất khi vẽ lại.
    // Vẽ lại thay cả #app: ô đang được chọn bằng phím (Enter/Tab/mũi tên dời tới, chưa mở để gõ) được chọn lại theo data-* của nó.
    // Trả true khi đã vẽ, false khi hoãn vì đang gõ dở một ô (renderSnapshot).
    function redraw() {
      if (!snapshot) return false;
      const key = focusKey(document.activeElement);
      if (renderSnapshot(snapshot)) return false;
      // Chỉ khi tiêu điểm đã rơi mất: data-* của ô chỉ đọc (chữ rê chuột, dấu bị cắt) có thể trùng ô của chuyến khác, nhảy sang đó là số gõ tiếp vào nhầm chuyến.
      if (key && document.activeElement === document.body) root.querySelector(key)?.focus({ preventScroll: true });
      return true;
    }
    function focusKey(node) {
      if (!node || node === root || !root.contains(node) || typeof CSS === 'undefined') return null;
      const attrs = Object.entries(node.dataset ?? {});
      if (!attrs.length) return null;
      return node.tagName.toLowerCase() + attrs.map(([name, value]) =>
        `[data-${name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}="${CSS.escape(value)}"]`).join('');
    }
    // Vẽ lại vì việc nền (đổi cỡ màn, danh sách khách hay dữ liệu phụ về muộn), không phải vì người dùng vừa bấm. Vẽ lại thay cả
    // #app nên xóa dòng hỏi, ô đang gõ, chi tiết đang mở trong #app: có những thứ đó thì hoãn, hết mới vẽ. Khung nằm ngoài #app
    // (Ghi phiếu thu, phụ phí, bảng giá) không mất gì nên không phải chờ. Lần vẽ khác chen vào trong lúc hoãn đã dùng bố cục và
    // dữ liệu mới nhất nên không vẽ thêm.
    // MO-SO-NHANH-04: vẽ ở khung hình kế tiếp, không vẽ ngay: danh sách khách, danh mục phụ phí, trạng thái giá, ảnh chứng từ
    // về sát nhau (thường ngay sau sổ) chỉ dựng lại sổ một lần, và lần vẽ cả sổ chen vào trước đó (bản GET mới) thì khỏi vẽ.
    // Tab đang ẩn không có khung hình: hẹn bằng setTimeout. Việc hẹn tính vào live.idle như nhịp vẽ của onPatched.
    let redrawDue = false, fitWaits = () => false;
    let redrawWait = 0;
    let redrawFrame = false;
    function redrawWhenFree() {
      clearTimeout(redrawWait);
      redrawDue = true;
      if (redrawFrame) return;
      redrawFrame = true;
      const later = typeof requestAnimationFrame === 'function' && !document.hidden ? requestAnimationFrame : setTimeout;
      live.track(new Promise(done => {
        later(() => {
          redrawFrame = false;
          try {
            if (!redrawDue) return;
            if (openInBook()) redrawWait = setTimeout(() => { if (redrawDue) redrawWhenFree(); }, 300);
            else redraw();
          } finally { done(); }
        });
      }));
    }
    // Đầu trang: tổng còn nợ, băng thông báo, nút chính "Ghi phiếu thu" (so-khach-v7-entry-ui.js) và dải nút của các phần ngay
    // dưới đầu trang (phụ phí, bảng giá, duyệt Sheet, giá và phiếu thu Sheet) — SO-GON-04 L7. Tên khách: so-khach-v7-head-ui.js.
    // THONG-BAO-01: băng đầu sổ chỉ còn tình trạng kéo dài; tin của từng thao tác hiện nổi ở góc (cong-no-thong-bao.js).
    const statusIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">'
      + '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg>';
    function statusRows(data) {
      const row = (text, extra = '', kind = '') => `<div class="book-status-row${kind ? ` is-${kind}` : ''}">${statusIcon}<span>${escape(text)}</span>${extra}</div>`;
      // GIA-O-01 (B): chuỗi giá đang ghi thì báo tiến độ, không đưa nút Thử lại (bấm vào giữa lúc đang ghi không có gì để thử lại).
      const run = api.progress?.(), waiting = api.waiting?.();
      return (run?.running ? row(`Đang ghi giá đã dán: ${Math.min(run.done + 1, run.total)}/${run.total}…`)
        : api.saving?.() ? row('Đang lưu…', '', 'saving')   // NHAP-NHANH-01: ô đã hiện, lệnh đang ghi nền
        // Lệnh đang gửi mà sổ vẽ lại (bản hoãn của hàng đợi ghi nền) thì chưa có gì để Thử lại.
        : api.hasPending() && !api.sending?.() ? row(`${pendingText || 'Chưa rõ thao tác vừa gửi đã lưu chưa.'}${waiting ? ` Chờ sau lệnh này, chưa lưu: ${waiting}.` : ''}`, '<button type="button" class="retry-command">Thử lại thao tác vừa gửi</button>', 'error') : '')
        + (data?.sheet_sync?.unavailable ? row('Không đọc được chuyến mới từ Sheet.') : '')
        + (data && data.status !== 'active' ? row('Khách chưa có số dư đầu hiệu lực. Chưa thể ghi.') : '');
    }
    function headView(data, active) {
      const notice = `<div class="book-status" role="status">${statusRows(data)}</div>`;
      // SO-GON-06: một thanh việc — bên trái việc cần làm (nút ghi/duyệt và các ô "cần xem" phần khác chèn vào). Sửa đổi
      // 4/12/2026: cài đặt của sổ là nút hình (Phụ phí, Bảng giá, VAT); renderShell dời chúng lên thanh chuyến cạnh Làm mới,
      // Khóa, In. Không còn menu "Cài đặt ▾".
      const price = ctx.priceButtons?.(active) ?? { task: '', setting: '' };
      // Chuyến mới từ Sheet duyệt tại hàng (DUYET-TAI-HANG-01); dải "n chuyến mới chờ duyệt" do so-khach-v7-sheet-ui.js chèn.
      const barButtons = price.task;
      // COT-PHU-PHI-02: không còn nút Cài đặt phụ phí; cột phí đổi ngay trên tiêu đề cột (so-khach-v7-cot-phi-ui.js).
      const bookTools = `<div class="book-tools" role="group" aria-label="Cài đặt sổ">${price.setting}${ctx.vatSetting?.() ?? ''}</div>`;
      // Khách trả dư thì nhãn nói "Khách dư", số không mang dấu trừ. Còn chuyến chưa tính đủ vào nợ thì có nhãn "tạm tính" (SO-KHACH-MOT-TO-01 (2)).
      const owed = data.total_outstanding_vnd, credit = String(owed ?? '').startsWith('-');
      return { total: CongNoFormat.moneyHtml(credit ? String(owed).slice(1) : owed, { unit: true }), totalName: credit ? 'Khách dư' : 'Còn nợ hiện tại', totalTag: ctx.openTag(data), notice,   // 0 nhạt, chưa có số "—"
        entryButton: ctx.entryButton(active), barButtons, bookTools };
    }
    // Giờ của lượt đọc gần nhất, ghi cả khi sổ vẽ lại lẫn khi đọc lại mà không có gì đổi.
    function paintUpdated() {
      const updated = document.querySelector('#updated-at'), time = new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      if (updated?.id === 'updated-at') updated.textContent = `Cập nhật ${time} · tự tải mỗi 60 giây`;
      sheetRefresh?.paint();
      return updated;
    }
    // Vẽ cả sổ từ một bản GET; mọi số tiền lấy nguyên từ GET, trang không cộng trừ tiền. Bảng tháng: so-khach-v7-month-ui.js
    // (bảng chuyến: trips-ui, phiếu thu: pay-ui); Lịch sử: history-ui; thanh ?loc: loc-ui; móc sau khi vẽ của các phần khác.
    // HANG-DOI-GIU-SO-01 (6): đang gõ dở một ô trong sổ thì không vẽ, dù ai gọi: giữ bản mới, vẽ khi rời ô (paintWhenFree).
    // Trả true khi hoãn, false khi đã vẽ.
    function renderSnapshot(data, asked = null) {
      if (typingBox(asked) || ctx.midNumber()) { snapshot = data; paintWhenFree(); return true; }
      drawSnapshot(data);
      return false;
    }
    // Câu hỏi chuyển tháng còn mở không cản việc vẽ: dời theo sang bảng mới (so-khach-v7-cau-hoi-mo.js).
    const drawSnapshot = data => { ctx.heldDraw(data, () => asks.draw(data, drawBook)); stillHeld.drawn(data); };   // heldDraw: giá lạ đang chờ ở ô đứng yên (so-khach-v7-gia-cho-ui.js)
    function drawBook(data) {
      const focus = ctx.focusMark();   // vẽ lại thay cả #app: giữ tiêu điểm ở đúng ô (so-khach-v7-edit-ui.js)
      redrawDue = false;
      snapshot = data;
      ctx.imagesOnSnapshot?.(data);
      ctx.priceOnSnapshot?.(data);
      // Cột Shipper chỉ hiện khi có dòng có shipper: chuyến web, dòng sổ gốc, chuyến Sheet chờ duyệt (các dòng sổ vẽ ra).
      const shipperRows = [...(data.trips ?? []).filter(row => !row.deleted),
        ...(data.legacy_rows ?? []).filter(row => !row.current?.deleted).flatMap(row => [row.current, row.display]),
        ...(data.sheet_sync?.items ?? []).filter(row => row.sync_state === 'NEW' || !row.existing_id),
        ...(data.sheet_sync?.waiting_items ?? [])];
      const shownKey = ctx.shownMonthKey(data);
      shownYear = shownKey.slice(0, 4);
      fitWidth = root.querySelector?.('#the-so .ledger-book')?.clientWidth || fitWidth;   // vừa đổi cỡ màn: khung cũ còn đó, đã có bề ngang mới
      const inShown = row => monthKey(row.current?.month ?? row.month) === shownKey;
      const shownRows = [...(data.trips ?? []).filter(row => !row.deleted), ...(data.legacy_rows ?? []).filter(row => !row.current?.deleted)].filter(inShown);
      const hints = (data.ps_fees?.hints ?? []).filter(h => monthKey(h.month) === shownKey);
      const virtual = new Set(hints.flatMap(h => h.pending_fees.filter(p => !p.fee_type_id).map(p => 'ps:' + p.name)));
      const pending = [...hints, ...(data.ps_fees?.review ?? [])].filter(ask => monthKey(ask.month) === shownKey);
      const waitingFees = () => ctx.feeWaits().filter(item => item.amount !== null && shownRows.some(row => `legacy-${row.id}` === item.row));
      const pickCols = showAll => {
        const cols = model.feeView(data.fee_columns ?? [], shownRows, ctx.shownMonthCurrent(data), showAll, ctx.feeTypes ?? [], keptFeeIds, pending, waitingFees());
        ({ feeColumnIds, bookFeeIds, oceanId, feeEmpty, feeShowAll, shownFeeIds, shownCols } = cols);
        if (virtual.size) shownCols = [...shownCols, ...virtual];
        return cols;
      };
      const cols = pickCols(feeOverride);
      // Sổ có cột Cước tàu: tháng đang xem chỉ một shipper thì cột Shipper nhường chỗ cho các cột tiền; tháng có hai shipper thì hiện.
      const ofMonth = row => monthKey(row?.month ?? row?.event_date) === shownKey;
      const shippers = new Set((oceanId ? shipperRows.filter(ofMonth) : shipperRows).map(row => String(row?.shipper ?? '').trim()).filter(Boolean));
      const road = live.customerRow?.(customerId)?.transport_mode === 'BO';
      fieldNames.carrier = road ? 'xe' : 'hãng tàu';
      const dayOf = row => row.current?.event_date ?? row.event_date ?? row.display?.date;
      // Chữ và số của tháng đang xem, để chia bề ngang cột vừa chữ (so-khach-v7-chia-cot.js).
      const shownTrips = shownRows.filter(row => row.kind !== 'receipt'), now = shownTrips.map(row => row.current ?? row);
      const waiting = [...shipperRows.filter(ofMonth), ...(data.booking_missing?.items ?? []).filter(row => monthKey(row.date) === shownKey)];   // dòng chờ vào sổ
      const twice = ctx.doubled(data);
      const textsOf = () => ({ vatRate: model.vatAt(data.vat, shownKey).rate, rows: shownTrips.length, containers: [...now, ...waiting].map(row => row.container),
        days: shownTrips.map(row => shortDay(dayOf(row) ? dateText(dayOf(row)) : sheetDay(row.display?.raw_date))),
        carriers: now.map(row => row.carrier), routes: shownTrips.map(row => [(row.current ?? row).origin, `${(row.current ?? row).destination ?? ''}${twice.has(row) ? '   Tính 2 lần?' : ''}`]), shippers: now.map(row => row.shipper),
        hints: shownTrips.flatMap(row => { const unit = row.is_missing_price && model.bookingHint(data, row)?.unit; return unit ? [model.bookingLabel(unit)] : []; }),
        amounts: model.widestAmounts(shownTrips, { shownCols, shownFeeIds, oceanId, chargesVnd: (data.months ?? []).find(item => monthKey(item.month) === shownKey)?.charges_vnd,
          waiting: ctx.heldPrices(data).filter(item => item.month === shownKey).map(item => item.value),
          waitingFees: waitingFees() }) });
      const argsOf = () => [shownCols.map(columnName), shippers.size > (oceanId ? 1 : 0),
        shownCols.map(col => typeof col !== 'number' || cols.usedTypes.has(col) || waitingFees().some(item => Number(item.type) === col)), road ? 'Xe' : 'Hãng tàu', model.hasVat(data.vat), shownCols,
        shownCols.map(col => bookFeeIds.includes(col)), data.consignee != null, ctx.priceTableOn?.() === true, textsOf()];
      useLiveColumns(...argsOf());
      // Bảng không vừa màn mà người dùng chưa chọn gì: cột phí trống tự ẩn trước khi phải cuộn ngang; nút cột phí ghi số cột đang ẩn.
      if (feeOver && feeOverride === null && feeShowAll && feeEmpty) { pickCols(false); useLiveColumns(...argsOf()); }
      const columnArgs = argsOf(); fitWaits = () => refitColumns(fitWidth, argsOf(), true);
      const updated = paintUpdated();
      const refresh = document.querySelector('#refresh-data');
      if (refresh?.id === 'refresh-data') {
        refresh.setAttribute('aria-label', `Làm mới từ Sheet · ${updated?.textContent ?? ''}`);
      }
      const active = data.status === 'active';
      const head = headView(data, active);
      const { sections, chips } = monthSections(data, active);
      renderShell({ ...head, sections, chips, feeAdd: ctx.feeColumnAdd?.() ?? '', sums: ctx.sumProbe(data), pageHead: ctx.pageHead(), history: historyList(data) });
      conflictsAfterRender(data);
      ctx.removedAfterRender?.(data, active);
      ctx.roadChoicesAfterRender?.(data, active);
      ctx.priceAfterRender?.(active);
      ctx.heldAfterRender();
      ctx.psAfterRender?.(data, active);
      ctx.noteAfterRender();
      ctx.entryAfterRender();
      monthsAfterRender();
      locAfterRender(data);
      ctx.rowActAfterRender?.();
      ctx.feeAfterRender?.();
      ctx.colsAfterRender?.();
      ctx.viewAfterRender();
      ctx.formulaAfterRender?.();
      ctx.pinAfterRender?.(data);
      ctx.phoneAfterRender?.();
      // SO-GON-05: cột chữ lấy phần bề ngang dư theo bề ngang thật của vùng sổ; lần đầu hoặc vừa đổi cỡ thì tính lại cột.
      // MO-SO-NHANH-04: chỉ bề ngang cột đổi thì sửa tại chỗ (refitColumns); bảng chuyển sang/thôi cuộn ngang thì vẽ lại.
      for (let pass = 0; pass < 3; pass++) {
        const width = root.querySelector('#the-so .ledger-book')?.clientWidth ?? 0;
        if (!width || Math.abs(width - fitWidth) <= 1) break;
        if (!refitColumns(width, columnArgs)) { drawBook(data); break; }
      }
      ctx.markCut(); ctx.psPlace?.(); ctx.focusBack(focus);   // sau lần vẽ cuối: đặt hộp phụ phí, trả tiêu điểm; ghi chú ô gõ dở không bị lần vẽ theo bề ngang xóa mất
    }
    let resizing = 0;
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('resize', () => {
        clearTimeout(resizing);
        resizing = setTimeout(() => {
          const width = root.querySelector('#the-so .ledger-book')?.clientWidth ?? 0;
          if (width && Math.abs(width - fitWidth) > 1) redrawWhenFree();
        }, 150);
      });
    }
    // Tin sau thao tác: nổi ở góc (THONG-BAO-01). Còn lệnh chưa rõ kết quả thì câu vào băng đầu sổ cạnh nút Thử lại, không
    // nổi, vì đó là tình trạng phải xử lý chứ không phải tin đã xong.
    const paintStatus = () => { const status = root.querySelector('.book-status'); if (status) status.innerHTML = statusRows(snapshot); };
    // HANG-DOI-GIU-SO-01: còn ô "Chưa lưu …" (api.notSaved) thì câu đó ở lại cạnh mọi tin sau, tới khi ô đó lưu được hoặc người dùng bấm ×.
    // Câu chuyến còn CHỜ KIỂM sau khi sửa (so-khach-v7-con-cho-kiem.js) cũng ở lại như vậy, tới khi có người kết luận chuyến.
    const stillHeld = globalThis.SoKhachV7StillHeld({ model, dateText, reasonText: code => ctx.reviewReasonText[code], notSaved: () => api.notSaved?.() ?? '', unclear: () => api.hasPending(), notice: showNotice });
    function showNotice(value) {
      const named = text => (ctx.presenceStale ? ctx.presenceStale(text) : text);
      const { lost, own, message } = stillHeld.compose(snapshot, value, named);
      const toast = window.CongNoThongBao;
      // GHI-CAU-BAO-01: câu không phải "đã xong" thì ghi về log API, kể cả câu dồn xuống băng đầu sổ (dễ bị bỏ sót).
      const log = kind => { if (message && toast?.kindOf?.(String(message)) !== 'ok') window.CongNoGhiCauBao?.report(kind, message); };
      toast?.keep?.('');
      if (api.hasPending() && !api.saving?.()) { pendingText = named(own); if (!lost) toast?.hide(); log('status'); }
      else {
        pendingText = '';
        // "Đã lưu." trơn không báo: kết quả đã thấy ngay trên dòng (góp ý 23/10/2026).
        if (message === 'Đã lưu.') toast?.hide(); else if (!lost) { toast?.show(message); log('notice'); }
      }
      if (lost && toast?.keep?.(pendingText ? named(lost) : message, () => { api.forgetNotSaved(); stillHeld.forget(); }) && !pendingText) log('notice');
      paintStatus();
    }
    // Danh sách khách về sau sổ thì vẽ lại từ bản đang có, không xóa ô đang gõ dở hay dòng hỏi đang mở.
    // NHAP-NHANH-01: bản sổ vá ngay sau khi gõ và bản đọc lại của hàng đợi ghi nền vẽ khi rảnh (không đang gõ, không đang nhấn
    // chuột), để không thay #app giữa lúc mở ô kế tiếp; ô vừa lưu đã đổi chữ tại chỗ (so-khach-v7-edit-ui.js).
    const api = live.create({ customerId, onSnapshot: showAnswer, onRedraw: () => redrawWhenFree(), onNotice: showNotice,
      asking: () => { const now = document.activeElement; return now && root.contains(now) ? now.closest(ASK_ROWS) : null; },
      onUnchanged: () => { paintUpdated(); },
      onPatched: data => { snapshot = data; asks.note(data); paintSoon(); },
      onSaving: paintStatus, onTripEdited: stillHeld.edited,
      isBusy: () => busy() });   // lượt đọc ở nền về lúc người dùng đang gõ hay đang mở câu hỏi thì bỏ (busy ở dưới)
    // Hoãn một nhịp: Tab/Enter đang dời tiêu điểm sang ô kế, vẽ sau khi tiêu điểm đã tới để giữ đúng ô đó.
    // CHO-GHI-01: nhịp vẽ này tính vào việc đang chạy (live.idle) để test chờ tới khi sổ đã vẽ bản đọc lại; đang gõ thì
    // paintWhenFree tự hẹn lần sau, không giữ idle chờ.
    const paintSoon = () => { live.track(new Promise(done => { setTimeout(() => { try { paintWhenFree(); } finally { done(); } }); })); };
    const asks = globalThis.SoKhachV7OpenAsks({ root, api, markOf: cell => ctx.markOf(cell), findMark: mark => ctx.findMark(mark), say: showNotice, paintLater: () => paintWhenFree() });
    // Hàng đợi chỉ sống trong trang. Rời đi khi đang ghi hoặc chưa rõ kết quả sẽ mất các lệnh chưa gửi.
    const unsaved = () => api.hasPending() || api.saving();
    // Ô còn mở với chữ vừa gõ (PHIEU-ROI-O-01): sang cửa sổ khác không lưu nữa, nên đóng tab hay tải lại phải hỏi trước.
    window.addEventListener?.('beforeunload', event => {
      if (!unsaved() && !ctx.typedBoxes().length && !ctx.leaveChecks.some(check => check())) return;
      event.preventDefault();
      event.returnValue = '';
    });
    document.addEventListener('click', event => {
      const link = event.target.closest?.('a[href]');
      if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
        || link.hasAttribute('download') || link.target && link.target !== '_self') return;
      const next = new URL(link.href, location.href), here = new URL(location.href);
      if (!['http:', 'https:'].includes(next.protocol)) return;
      if (next.hash && next.origin === here.origin && next.pathname === here.pathname && next.search === here.search) return;
      if (!unsaved()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.CongNoThongBao?.show(api.saving() || api.sending() || api.progress()?.running
        ? 'Sổ đang lưu. Chờ lưu xong rồi chuyển trang.'
        : 'Có thao tác chưa rõ đã lưu chưa. Bấm Thử lại thao tác vừa gửi trước khi chuyển trang.');
    }, true);
    const moneyText = (value, nullable = false) => {
      if (nullable && !value.trim()) return null;
      let number;
      try { number = model.parseVnd(value); } catch { throw Error('Số tiền không hợp lệ.'); }
      if (number > 9223372036854775807n) throw Error('Số tiền không hợp lệ.');
      return number.toString();
    };
    async function submit(action, fields, options) {
      try { return await api.submit(action, fields, options); }
      catch (error) { showNotice(error.message); }
    }
    // Dòng hỏi/chi tiết chèn sau một hàng trải hết bảng chứa hàng đó (bảng chuyến, danh sách phiếu thu 3 cột, cả sổ).
    const spanOf = row => (typeof row?.closest === 'function' && row.closest('table')?.querySelector(':scope > colgroup')?.children.length)
      || labels.length;
    // Hợp đồng ctx (trường, ai ghi, ai đọc, thứ tự cài các phần): so-khach-v7-ctx.js. install() cài các phần đã đăng ký vào
    // window.SoKhachV7LiveParts theo thứ tự trong hợp đồng — cũng là thứ tự trình nghe sự kiện trên #app — rồi mới tới
    // trình nghe của lõi bên dưới; phần đọc trường chưa có hoặc ghi trường không khai thì dừng ngay.
    const ctx = { root, model, api, live, customerId, escape, fmt, cell, num, empty, spanOf, dateText, dayHtml, sheetDay, dateInput, monthKey, monthLabel,
      liveOpenMonth, methods, fieldNames, moved, ghosts, sheetFieldLabel, resolvableSheetFields, moneyText, referenceFields,
      showNotice, renderSnapshot, redraw, redrawWhenFree, paintSoon, submit, columns, feeTypeName, fitWaits: () => fitWaits(),
      get feeTypes() { return feeTypes; }, set feeTypes(value) { feeTypes = value; },
      get feeColumnIds() { return feeColumnIds; }, get bookFeeIds() { return bookFeeIds; }, get shownFeeIds() { return shownFeeIds; }, get shownCols() { return shownCols; }, get oceanId() { return oceanId; }, get feeEmpty() { return feeEmpty; }, get feeShowAll() { return feeShowAll; },
      toggleFeeColumns: () => {
        feeOverride = !feeShowAll;
        keptFeeIds.clear();
        redraw();
      }, keepFeeColumn: id => { keptFeeIds.add(Number(id)); }, get snapshot() { return snapshot; },
      get historyOpen() { return historyOpen; }, set historyOpen(value) { historyOpen = value; },
      busyChecks: [], leaveChecks: [] };
    SoKhachV7Ctx.install(ctx, window.SoKhachV7LiveParts ?? {});
    const { monthSections, monthsAfterRender, historyList, conflictsAfterRender, locAfterRender } = ctx;
    // Đổi khổ màn qua một mốc (CHUAN-GIAO-DIEN-01) thì vẽ lại: bề rộng cột, chỗ của dòng Nợ cuối tháng và dòng tổng khác nhau theo khổ.
    if (typeof matchMedia === 'function') for (const edge of ['(max-width:760px)', '(max-width:1100px)', '(max-width:1599px)']) matchMedia(edge).addEventListener?.('change', () => redrawWhenFree());
    // Audit UX 31/10/2026 (P1-6): đọc sổ lỗi thì một câu tiếng Việt và nút Thử lại; không hiện chữ của trình duyệt.
    let refreshing = false;
    const firstRead = () => {
      root.innerHTML = '<p role="status">Đang đọc sổ khách…</p>';
      refreshing = true;
      api.read().catch(() => {
        root.innerHTML = `<div class="load-error" role="alert"><p>${escape(loadError('sổ khách'))}</p>`
          + '<button type="button" class="load-retry">Thử lại</button></div>';
      }).finally(() => { refreshing = false; });
    };
    root.addEventListener('click', event => { if (event.target.closest('.load-retry')) firstRead(); });
    firstRead();
    // Đang nhập hoặc đang mở chi tiết thì không tự cập nhật (vẽ lại sẽ xóa ô đang gõ hoặc đóng khung đang xem), kể cả khi
    // người dùng bắt đầu gõ lúc lượt đọc đã gửi đi: vẽ đè lúc đó làm ô mất tiêu điểm và tự ghi số gõ dở.
    // Ô đang đứng lấy theo activeElement, không theo ":focus": sang cửa sổ khác thì ":focus" thôi khớp mà ô vẫn mở với chữ gõ dở.
    const BUSY_OPEN = '.offset-backdrop,.sheet-detail,.review-prompt,.month-adjustment-input,'
      + '.void-prompt,.move-ask,.price-panel,.history-panel:not([hidden])';
    // NHAP-NHANH-01: bản sổ của hàng đợi ghi nền vẽ khi không đang gõ trong sổ và không đang nhấn chuột (vẽ lúc đó thay mất ô
    // vừa nhấn, cú bấm không tới). Khung đang mở (Lịch sử, chi tiết…) không chặn: lần đọc sau khi ghi vẫn vẽ ngay như trước.
    let pointerHeld = false, paintWait = 0;
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('pointerdown', () => { pointerHeld = true; }, true);
      // Nhả chuột và click đi cùng một lượt của trình duyệt: không hẹn giờ nào chen giữa, gỡ cờ ngay là đủ.
      for (const name of ['pointerup', 'pointercancel']) document.addEventListener(name, () => { pointerHeld = false; }, true);
    }
    const midway = () => pointerHeld || ctx.midNumber()
      || CongNoMenu.isOpen();   // rời ô bằng cách bấm ⋯: vẽ lại lúc này là menu vừa mở tự đóng
    function paintWhenFree() {
      clearTimeout(paintWait);
      const now = document.activeElement;
      const typing = midway() || (now && root.contains(now) && now.matches('input:not([type="checkbox"]),textarea,select'))
        || asks.wait(snapshot);   // hỏi xong thì vẽ thêm lần nữa
      if (typing) paintWait = setTimeout(paintWhenFree, 300); else redraw();
    }
    // Ô đang gõ dở trong sổ. Không tính: ô khóa chờ máy chủ, ô của dòng vừa gửi lệnh (asked), ô tìm khách và dải Làm mới (dời nguyên sang bảng mới).
    function typingBox(asked = null) {
      const now = document.activeElement;
      return now && root.contains(now) && now.matches('input:not([type="checkbox"]),textarea,select') && !now.readOnly
        && !now.closest('#customer-picker,#live-controls') && !asked?.contains(now) ? now : null;
    }
    // Bản sổ về sau một lệnh. Vẽ ngay để dòng hỏi của lệnh đó đóng; người dùng đã sang ô khác thì chỉ đóng đúng dòng đó, sổ vẽ khi rời ô.
    const ASK_ROWS = '.month-adjustment-input,.review-prompt,.void-prompt';
    function showAnswer(data, asked) {
      if (asked?.contains(document.activeElement) || (!typingBox(asked) && !midway())) return renderSnapshot(data, asked);
      if (asked?.isConnected) {
        if (asked.dataset.edit) asked.previousElementSibling.hidden = false;   // dòng điều chỉnh cũ bị ẩn trong lúc sửa
        (asked.closest('.pay-asking') ?? asked).remove();
      }
      snapshot = data;
      paintWhenFree();
      return true;
    }
    const inBox = () => { const now = document.activeElement; return Boolean(now && root.contains(now) && now.matches('input,textarea,select')); };
    const openInBook = () => inBox() || root.querySelector(`${BUSY_OPEN},.fee-own-input`)
      || [...root.querySelectorAll('.info-input')].some(input => input.value.trim());
    const busy = () => api.hasPending() || api.saving?.() || ctx.busyChecks.some(check => check()) || openInBook();
    async function refresh(manual = false) {
      if (refreshing) return;
      if (busy()) {
        const updated = document.querySelector('#updated-at');
        if (updated?.id === 'updated-at') updated.textContent = 'Tạm dừng tự cập nhật khi đang nhập hoặc xem chi tiết';
        if (manual) showNotice('Đóng chi tiết hoặc lưu/bỏ nháp trước khi làm mới.');
        return;
      }
      refreshing = true;
      try { await api.read(manual ? { paint: true } : { background: true }); } catch { showNotice('Không tải được sổ mới. Thử lại.'); }
      finally { refreshing = false; }
      if (manual) await sheetRefresh?.trigger();
      else await sheetRefresh?.load();
    }
    const refreshButton = document.querySelector('#refresh-data');
    if (globalThis.SheetRefresh) {
      sheetRefresh = globalThis.SheetRefresh.create({ node: document.querySelector('#updated-at'), button: refreshButton,
        onDone: () => (busy() || refreshing ? undefined : refresh()) });
      sheetRefresh.load();
    }
    if (refreshButton?.id === 'refresh-data') refreshButton.addEventListener('click', () => refresh(true));
    setInterval(() => { if (!document.hidden) refresh(); }, 60_000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    // SO-DOI-TUC-THI-01: người khác hoặc máy vừa ghi sổ này thì đọc lại ngay, không đợi nhịp 60 giây. Đang nhập hoặc xem chi tiết
    // thì nhớ lại và đọc khi rảnh (luật cũ: không vẽ đè ô đang gõ). Tab ẩn thì thôi: quay lại tab đã tự đọc lại.
    let changed = false, changeTimer = 0;
    function applyChange() {
      clearTimeout(changeTimer);
      if (!changed) return;
      if (document.hidden) { changed = false; return; }
      if (refreshing || busy()) { changeTimer = setTimeout(applyChange, 2000); return; }
      changed = false;
      refresh();
    }
    if (typeof window.addEventListener === 'function') window.addEventListener('v7:books-changed', event => {
      const customers = event.detail?.customers;
      if (customers !== null && !customers?.includes(customerId)) return;
      changed = true;
      clearTimeout(changeTimer);
      changeTimer = setTimeout(applyChange, 300);   // gộp các tín hiệu sát nhau (lệnh ghi rồi máy) thành một lượt đọc
    });
  }

  function startEdit(cell) {
    notice = '';
    if (cell.querySelector('input')) return;
    const { month, index, field } = cell.dataset;
    const trip = months.find(item => item.key === month).trips[Number(index)];
    const original = cell.innerHTML;
    const current = trip[field] === null ? '' : fieldMoney(trip[field]);
    cell.innerHTML = `<input class="money-input" aria-label="${escape(cell.getAttribute('aria-label'))}" value="${escape(current)}">`
      + '<span class="cell-error" role="status"></span>';
    const input = cell.querySelector('input');
    input.focus(); input.select();
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape') { cell.innerHTML = original; cell.focus(); }
      if (event.key !== 'Enter') return;
      event.preventDefault();
      let value = null;
      const lineId = trip.id ?? `${month}#${index}`;
      try { if (input.value.trim()) value = model.parseVnd(input.value).toString(); }
      catch { cell.querySelector('.cell-error').textContent = 'Số tiền không hợp lệ'; return; }
      if (model.isMonthOpen(locks, month)) {
        const before = fieldMoney(trip[field]);
        trip[field] = value;
        log('Sửa đè ' + (field === 'unitPriceVnd' ? 'đơn giá' : 'phụ phí'),
          `Tháng ${monthLabel(month)}, chuyến ${Number(index) + 1}: ${before} → ${fieldMoney(value)}`);
        reallocate();
      }
      else {
        let amount;
        try { amount = model.amountWith(trip, { [field]: value }); }
        catch { cell.querySelector('.cell-error').textContent = 'Chuyến chưa có giá'; return; }
        const owner = months.find(item => item.key === month);
        owner.adjustments ??= [];
        const planned = model.planAdjustment(book, locks, { monthKey: month, lineId, newAmountVnd: amount.toString() });
        if (planned) {
          owner.adjustments.push(planned);
          log('Điều chỉnh chuyến',
            `Tháng ${monthLabel(month)}, chuyến ${Number(index) + 1}: ${money(planned.oldAmountVnd)} → ${money(planned.newAmountVnd)}`);
          reallocate();
        }
      }
      render();
    });
  }

  function saveReceipt(input) {
    const row = input.closest('tr');
    const date = row.querySelector('.receipt-date');
    const amount = row.querySelector('.receipt-amount');
    const method = row.querySelector('.receipt-method').value;
    const reference = referenceFields().reference ?? null;
    row.querySelectorAll('.receipt-date-error,.receipt-amount-error').forEach(error => { error.textContent = ''; });
    let amountVnd;
    try { amountVnd = model.parsePositiveVnd(amount.value); }
    catch { row.querySelector('.receipt-amount-error').textContent = 'Số tiền phải lớn hơn 0 và đúng định dạng'; amount.focus(); return; }
    const pid = model.nextReceiptPid(book);
    let plan;
    try { plan = model.planReceipt(book, { pid, date: date.value, method, amountVnd: amountVnd.toString() }); }
    catch { row.querySelector('.receipt-date-error').textContent = 'Ngày trả không hợp lệ'; date.focus(); return; }
    for (const line of plan.lines) months.find(month => month.key === line.monthKey).receipts.push({
      pid, reference, date: date.value, method: line.kind === 'advance' ? 'ỨNG TRƯỚC' : method,
      amountVnd: line.amountVnd, kind: line.kind, ...(line.kind === 'advance' ? { receiptMethod: method } : {}), voided: null,
    });
    const duplicate = reference && months.some(month => month.receipts.some(item => item.pid !== pid && item.reference === reference));
    notice = model.receiptNotice(pid, plan) + (duplicate ? ' Tham chiếu trùng với phiếu khác trong sổ.' : '');
    log('Ghi thu', `${pid}: 0 → ${money(amountVnd)}. ${notice}`);
    voidPrompt = null;
    render();
  }

  function startReceiptEdit(cell) {
    if (cell.querySelector('input,select')) return;
    const { pid, field } = cell.dataset;
    const original = cell.innerHTML;
    const value = field === 'reference' ? months.flatMap(month => month.receipts).find(item => item.pid === pid)?.reference ?? '' : cell.textContent;
    cell.innerHTML = (field === 'reference'
      ? `<input class="saved-receipt-input" aria-label="Sửa tham chiếu ${escape(pid)}" maxlength="500" value="${escape(value)}">`
      : field === 'date'
        ? `<input class="saved-receipt-input receipt-date" aria-label="Sửa ngày trả ${escape(pid)}" value="${escape(value)}" inputmode="numeric">`
        : `<select class="saved-receipt-input receipt-method" aria-label="Sửa hình thức ${escape(pid)}">`
          + `${methods.map(method => `<option${method === value ? ' selected' : ''}>${method}</option>`).join('')}</select>`)
      + '<span class="cell-error" role="status"></span>';
    const input = cell.querySelector('.saved-receipt-input');
    input.focus();
    if (field === 'date') input.select();
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.stopPropagation(); cell.innerHTML = original; cell.focus(); return; }
      if (event.key !== 'Enter') return;
      event.preventDefault(); event.stopPropagation();
      let plan;
      try { plan = model.planReceiptEdit(book, pid, { [field]: input.value }); }
      catch { cell.querySelector('.cell-error').textContent = field === 'date' ? 'Ngày trả không hợp lệ' : 'Hình thức không hợp lệ'; return; }
      log(field === 'reference' ? 'Sửa tham chiếu phiếu' : field === 'date' ? 'Sửa ngày phiếu' : 'Sửa hình thức phiếu', `${pid}: ${value} → ${input.value}`);
      for (const line of plan.lines) months.find(month => month.key === line.monthKey).receipts[line.index] = line.receipt;
      if (plan.reallocation) reallocate(plan.reallocation);
      const duplicate = field === 'reference' && input.value.trim()
        && months.some(month => month.receipts.some(item => item.pid !== pid && item.reference === input.value.trim()));
      notice = duplicate ? 'Tham chiếu trùng với phiếu khác trong sổ.' : '';
      render();
    });
  }

  if (!live) root.addEventListener('click', event => {
    if (event.target.closest('.history-toggle')) { historyOpen = !historyOpen; render(); return; }
    if (event.target.closest('.history-close')) { historyOpen = false; render(); root.querySelector('.history-toggle').focus(); return; }
    const lock = event.target.closest('.month-lock');
    if (lock) {
      locks[lock.dataset.month] = !locks[lock.dataset.month];
      log(locks[lock.dataset.month] ? 'Khóa tháng' : 'Mở tháng', `Tháng ${monthLabel(lock.dataset.month)}`);
      render();
      return;
    }
    const addMonth = event.target.closest('.add-month-adjustment');
    if (addMonth) { monthPrompt = addMonth.dataset.month; render(); root.querySelector(`#thang-${monthPrompt} .month-amount`).focus(); return; }
    const cell = event.target.closest('td.editable');
    if (cell) { startEdit(cell); return; }
    const receipt = event.target.closest('td.receipt[data-pid]');
    if (receipt && !receipt.classList.contains('voided') && !receipt.classList.contains('voided-method')) {
      if (receipt.classList.contains('receipt-edit')) { startReceiptEdit(receipt); return; }
      const pid = receipt.dataset.pid;
      const details = model.receiptDetails(book, pid);
      voidPrompt = { pid, monthKey: receipt.closest('section').id.slice(6), totalVnd: details.totalVnd, monthCount: details.monthKeys.length };
      notice = '';
      render();
      root.querySelector('.void-reason')?.focus();
      return;
    }
    if (event.target.matches('.cancel-void')) { voidPrompt = null; render(); return; }
    if (event.target.matches('.confirm-void')) {
      const reasonInput = root.querySelector('.void-reason');
      const reason = reasonInput.value.trim();
      if (!reason) { root.querySelector('.void-error').textContent = 'Cần nhập lý do'; reasonInput.focus(); return; }
      const voidedOn = today.split('-').reverse().join('/');
      const plan = model.planVoid(book, voidPrompt.pid, reason, voidedOn);
      log('Hủy phiếu', `${voidPrompt.pid}: ${money(plan.totalVnd)} → đã hủy`, reason);
      for (const line of plan.lines) months.find(month => month.key === line.monthKey).receipts[line.index] = line.receipt;
      voidPrompt = null;
      notice = '';
      render();
    }
  });
  if (!live) root.addEventListener('keydown', event => {
    if (event.target.matches('.month-amount,.month-note') && event.key === 'Enter') {
      event.preventDefault();
      const row = event.target.closest('tr');
      const amount = row.querySelector('.month-amount');
      const reason = row.querySelector('.month-note').value.trim();
      let planned;
      try { planned = model.planMonthAdjustment(book, { monthKey: monthPrompt, amount: amount.value, reason }); }
      catch { row.querySelector('.month-error').textContent = 'Số điều chỉnh phải khác 0 và đúng định dạng'; amount.focus(); return; }
      const owner = months.find(month => month.key === monthPrompt);
      owner.adjustments ??= [];
      owner.adjustments.push(planned);
      log('Điều chỉnh cả tháng', `Tháng ${monthLabel(monthPrompt)}: 0 → ${money(model.adjustmentAmount(planned))}`, reason);
      monthPrompt = null;
      reallocate(); render(); return;
    }
    const activate = event.key === 'Enter' || event.key === ' ';
    if (event.target.matches('td.editable') && activate) { event.preventDefault(); startEdit(event.target); }
    if (event.target.matches('td.receipt[data-pid]') && activate) { event.preventDefault(); event.target.click(); }
    if (event.target.matches('.receipt-date') && event.key === 'Enter') {
      event.preventDefault();
      event.target.closest('tr').querySelector('.receipt-amount').focus();
    }
    if ((event.target.matches('.receipt-amount') || event.target.matches('.receipt-reference')) && event.key === 'Enter') {
      event.preventDefault();
      saveReceipt(root.querySelector('.receipt-amount'));
    }
    if (event.target.matches('.adjustment-note') && event.key === 'Enter') {
      event.preventDefault();
      const { month, adj } = event.target.dataset;
      const owner = months.find(item => item.key === month);
      const item = owner.adjustments.find(adjustment => adjustment.adjId === adj);
      if (!item) return;
      const note = event.target.value.trim();
      if (item.reason !== note) {
        log('Ghi chú điều chỉnh chuyến', `Tháng ${monthLabel(month)}, ${money(model.adjustmentAmount(item))}: ${item.reason || '–'} → ${note || '–'}`, note);
      }
      owner.adjustments[owner.adjustments.indexOf(item)] = { ...item, reason: note };
      render();
    }
  });
  if (!live) root.addEventListener('paste', event => {
    if (!event.target.matches('.paste-input')) return;
    event.preventDefault();
    const result = model.parsePastedTrips(event.clipboardData.getData('text/plain'));
    const error = event.target.closest('tr').querySelector('.paste-error');
    if (result.errors) { error.textContent = result.errors.join(' · '); return; }
    const classified = model.classifyPastedTrips(result.trips, months.flatMap(month => month.trips));
    months.find(item => item.key === event.target.dataset.month).trips.push(...classified);
    log('Dán lô', `Tháng ${monthLabel(event.target.dataset.month)}: 0 → ${result.trips.length} dòng`);
    reallocate();
    render();
  });
  if (!live) root.addEventListener('input', event => {
    if (event.target.matches('.receipt-date:not(.saved-receipt-input)') && event.target.value.length === 10) {
      event.target.closest('tr').querySelector('.receipt-amount').focus();
    }
    if (event.target.matches('.void-reason')) root.querySelector('.void-error').textContent = '';
  });
  if (!live) document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && historyOpen) { historyOpen = false; render(); root.querySelector('.history-toggle').focus(); }
  });
  if (live) {
    const topbar = document.querySelector('.topbar');
    const menuToggle = topbar?.querySelector('.nav-toggle');
    menuToggle?.addEventListener('click', () => {
      const expanded = topbar.classList.toggle('expanded');
      menuToggle.setAttribute('aria-expanded', String(expanded));
    });
    topbar?.addEventListener('click', event => event.target === topbar && event.clientX > 240 && topbar.classList.contains('expanded') && menuToggle.click());   // điện thoại: bấm phần tối cạnh menu thì đóng, như app-nav.js
    initLive();
  } else render();
})();
