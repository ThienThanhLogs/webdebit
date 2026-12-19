/* Sổ khách V7 bản live — bảng chuyến bên trái của mỗi tháng (SO-GON-02): dòng sổ gốc, chuyến web, chuyến Sheet chờ duyệt
 * và nhãn trên dòng khác Sheet (chỉ đổi thông tin, hay cần chọn). Tách từ renderSnapshot của so-khach-v7-ui.js (31/10/2026, DOM không đổi).
 * Mọi số tiền lấy nguyên từ GET; phần này chỉ định dạng (ARCH-03). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).trips = ctx => {
  'use strict';
  const { root, model, escape, fmt, cell, num, empty, columns, dateText, sheetDay, fieldNames, moved, feeTypeName, rowPick, rowMore } = ctx;
  const { shipperCell, consigneeCell } = columns;
  // CONSIGNEE-01: chữ CONSIGNEE của booking cho chuyến web ghép chắc (phần `consignee` của GET); sổ gốc và dòng Sheet để trống.
  // Chỉ xem, không sửa trên web: sửa ở file booking. Chữ dài bị cắt "…", rê chuột xem đủ.
  const consigneeOf = trip => trip ? ctx.snapshot?.consignee?.trips?.[String(trip.id)] ?? '' : '';
  const consigneeText = text => consigneeCell(text ? `<td class="consignee" title="${escape(text)}">${escape(text)}</td>` : empty('consignee'));
  const consigneeEmpty = () => consigneeCell(empty('consignee'));
  const moneyCell = value => /^-?\d+$/.test(value ?? '') ? fmt(value) : (value ?? '');
  // 45000000 → "45 tr", 45500000 → "45,5 tr": nhãn ngắn trong ô giá hẹp.
  const millionText = value => {
    const n = BigInt(value), fraction = (n % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
    return `${n / 1000000n}${fraction ? `,${fraction}` : ''} tr`;
  };
  const conflictFields = row => row.changed_fields?.length
    ? row.changed_fields.map(field => model.BOOKING_FIELDS[field] || field).join(', ')
    : ({ OTHER_CUSTOMER: 'khách khác', OTHER_BOOK_LEGACY: 'đã có ở sổ gốc của sổ khác', BASELINE_MATCH_UNRESOLVED: 'bản mốc chưa nối',
      AMBIGUOUS_MATCH: 'nhiều chuyến trùng' })[row.sync_reason] || 'chưa rõ';
  // Dòng khác Sheet chia hai loại (soát UX 17/12/2026 mục 7). `info`: chỉ khác ô chữ, các ô này không nằm trong phép cộng nào nên
  // tiền không đổi dù chọn bên nào: nhãn và màu trung tính. Còn lại (ngày, số container, chưa nối được) có thể đổi tháng hay đổi
  // chuyến: cần người chọn, màu cảnh báo. Màu đỏ để dành cho lệch tiền đã xác minh, bảng đối chiếu này không có loại đó.
  const INFO_FIELDS = { carrier: 'hãng tàu', shipper: 'shipper', origin: 'nơi đi', destination: 'nơi đến', booking: 'booking', shipper_unavailable: '' };
  const conflictInfo = row => Boolean(row.changed_fields?.length) && row.changed_fields.every(field => Object.hasOwn(INFO_FIELDS, field));
  function infoText(row) {
    const names = row.changed_fields.map(field => INFO_FIELDS[field]).filter(Boolean).join(', ');
    return [names && `${names[0].toUpperCase()}${names.slice(1)} đổi`, row.changed_fields.includes('shipper_unavailable') && 'Sheet thiếu shipper']
      .filter(Boolean).join(', ');
  }
  // Chữ trên nhãn: một cụm ngắn vừa một dòng dưới số container (GOT-HINH-THUC-01); câu đủ ở chữ rê chuột và khung đối chiếu.
  const LABELS = { event_date: 'Khác ngày', container: 'Khác số cont', booking: 'Booking đổi', carrier: 'Hãng tàu đổi', shipper: 'Shipper đổi',
    origin: 'Nơi đi đổi', destination: 'Nơi đến đổi', shipper_unavailable: 'Thiếu shipper', OTHER_CUSTOMER: 'Khác khách', OTHER_BOOK_LEGACY: 'Có ở sổ khác',
    BASELINE_MATCH_UNRESOLVED: 'Chưa nối mốc', AMBIGUOUS_MATCH: 'Trùng chuyến' };
  function conflictLabel(row) {
    const fields = row.changed_fields ?? [];
    if (!fields.length) return LABELS[row.sync_reason] ?? 'Khác Sheet';
    if (fields.length === 1) return LABELS[fields[0]] ?? 'Khác Sheet';
    if (fields.every(field => field === 'origin' || field === 'destination')) return 'Tuyến đổi';
    return conflictInfo(row) ? `${fields.length} ô đổi` : `Khác ${fields.length} ô`;
  }
  // CHUYEN-KHONG-HOI-01: container đã có trong sổ, tab khách chưa có dòng riêng. Chỉ để xem: không nút, không tính là việc.
  const WAITING_WHY = 'Container này đã có trong sổ và tab khách trên Sheet chưa có dòng riêng cho chuyến này. '
    + 'Không cần làm gì trên web: tab có dòng riêng thì dòng này thành chuyến mới như thường.';
  // NHAP-SHEET-01: mọi ô chuyến (web và sổ gốc) sửa đè tại ô, ở mọi tháng. Xóa hẳn: nút ⋯ cuối dòng hoặc tích ô ở cột STT
  // rồi "Xóa N dòng" (NUT-XOA-DONG-02, so-khach-v7-row-act-ui.js).
  // Đổi ngày sang tháng khác (góp ý 23/10/2026): dòng vừa chuyển tô vàng ở tháng mới (ctx.moved, so-khach-v7-edit-ui.js).
  const movedTag = rowKey => moved.has(rowKey)
    ? `<tr class="moved-note"><td colspan="${columns.trip()}"><span class="moved-tag">↪ Vừa chuyển từ T${Number(moved.get(rowKey).slice(5))}</span></td></tr>`
    : '';
  const infoCell = (kind, id, field, text, classes = '') => {
    const tag = ['origin', 'destination'].includes(field) ? 'span' : 'td';
    return `<${tag} class="info-edit ${classes}" data-kind="${kind}" data-id="${escape(id)}" `
    + `data-field="${field}" tabindex="0" role="button" aria-label="Sửa ${fieldNames[field]}">${escape(text)}</${tag}>`;
  };
  // Ô Tuyến giữ là ô bảng (cao theo dòng, nhận màu nền của dòng); hộp flex cắt nơi đi trước nằm ở div bên trong (SK-N5).
  const route = (origin, destination) => `<td class="route-cell"><div class="route-in">${origin}<span class="route-arrow" aria-hidden="true"> → </span>${destination}</div></td>`;
  const routeText = (origin, destination) => route(`<span data-field="origin">${escape(origin)}</span>`, `<span data-field="destination">${escape(destination)}</span>`);
  // NUT-XOA-DONG-02: ô STT của dòng xóa được (tháng mở) có ô tích trước số thứ tự; bấm cả ô là tích. Nút ⋯ nằm trong ô cuối
  // dòng (Thành tiền chừa lề phải), nên bảng không thêm cột.
  const pickCell = (kind, id, text, what) => `<td class="row-stt"><label class="row-pick-hit">${rowPick(kind, id, what)}`
    + `<span class="stt-num">${escape(text)}</span></label></td>`;
  const withMore = (html, more) => html.replace(/<\/td>$/, `${more}</td>`);
  // PHU-PHI-01: cụm cột phụ phí = cột riêng của sổ (0–3, theo fee_columns) + Khác. Số lấy từ fee_lines của server,
  // model cộng để hiện (ARCH-03). Ô cột riêng: bấm gõ số; ô Khác: mở khung chi tiết (so-khach-v7-fee-ui.js).
  // COT-CUOC-TAU-01: `trip` (chuyến web hoặc dòng sổ gốc sửa được, CUOC-TAU-TRA-HO-01) cho hai cột tách giá: DV hải quan máy tính, Nội địa gõ được.
  // Chuyến đã có giá mà chưa có cước tàu: ô Cước tàu nhắc "chưa nhập", Thành tiền ghi "tạm" trước số, chữ cam không đậm. Tháng không vẽ cột Cước tàu thì không nhắc.
  const lacksOcean = (trip, editable) => editable && ctx.shownFeeIds.includes(ctx.oceanId) && model.oceanMissing(trip, ctx.oceanId);
  const feeCells = (target, what, lines, editable, trip = null) => {
    const cells = model.feeCells(lines ?? [], ctx.shownFeeIds);
    const parts = trip && ctx.oceanId ? model.priceParts(trip, ctx.oceanId) : { customs: null, domestic: null };
    const ownCell = (key, name, value, edit, extra = '', hint = '') => `<td class="num fee own${edit ? ' fee-edit' : ''}${extra}" data-fee-target="${target}" `
      + `data-fee-type="${key}"${edit ? ` tabindex="0" role="button" aria-label="Sửa ${escape(name)} ${escape(what)}${hint}"` : ''}>`
      + `${value === null ? '' : model.formatVnd(value)}</td>`;
    const own = ctx.shownCols.map(col => {
      if (col === 'customs') return customsCell(parts.customs);
      if (col === 'domestic') return ownCell(col, model.PART_NAMES.domestic, parts.domestic, editable && trip !== null, ' price-part');
      const value = cells.own[ctx.shownFeeIds.indexOf(col)];
      const ask = col === ctx.oceanId && lacksOcean(trip, editable);
      return ownCell(col, feeTypeName(col), value, editable, `${col === ctx.oceanId ? ' price-cut' : ''}${ask ? ' fee-ask' : ''}`, ask ? ', chưa nhập' : '');
    }).join('');
    // SO-GON-04 (P0-4): ô Khác trống ghi "—" (ô chưa có số, CHUAN-GIAO-DIEN-01); "+ thêm" chỉ hiện khi rê chuột, đứng ở dòng hoặc tick chọn dòng (CSS).
    // SO-GON-05: ô có khoản chỉ hiện số (hàng đều một dòng); số khoản ở chữ rê chuột và nhãn đọc màn hình.
    const other = cells.otherCount ? `<span class="fee-sum">${model.formatVnd(cells.otherVnd)}</span>`
      : editable ? `<span class="fee-dash" aria-hidden="true">${CongNoFormat.BLANK}</span><span class="fee-plus">+ thêm</span>` : '';
    const count = cells.otherCount ? ` (${cells.otherCount} khoản)` : '';
    return `${own}<td class="num fee fee-other" data-field="other_fee_vnd" data-fee-target="${target}" tabindex="0" role="button" `
      + `${count ? `title="Phụ phí khác${count}" ` : ''}aria-label="Chi tiết phụ phí ${escape(what)}${count}">${other}</td>`;
  };
  // Âm: Cước tàu cộng Nội địa vượt Đơn giá, thường là gõ thừa số 0 hay nhầm dòng.
  const customsCell = value => value === null ? empty('num fee price-part') : value < 0n
    ? `<td class="num fee price-part part-bad" title="Cước tàu cộng Nội địa lớn hơn Giá trọn gói: kiểm lại ba ô này">${model.formatVnd(value)}</td>`
    : num(model.formatVnd(value), 'fee price-part');
  const feeEmpty = () => ctx.shownCols.map(() => empty('num fee')).join('') + empty('num fee') + vatEmpty();
  // VAT-SO-01/02: ô VAT lấy nguyên vat_vnd của GET, cả chuyến web lẫn dòng sổ gốc.
  function vatEmpty() { return columns.vat() ? empty('num vat') : ''; }
  const vatValue = (row, shown) => !columns.vat() ? '' : shown && row.vat_vnd != null && !row.saving
    ? num(fmt(row.vat_vnd), 'vat') : empty('num vat');
  const vatCell = trip => vatValue(trip, trip?.status === 'confirmed');

  // Dòng chuyến sổ gốc (bản sao Sheet). `trip.d` là cột Sheet đã đọc; `current` là bản đang dùng khi dòng sửa được.
  // Sheet history in the ledger columns: amounts come from the copy as digit strings; no maths here.
  // The loader resolves every serial date to one reading (dd/mm/yyyy); anything left is text typed in the Sheet ("da tt").
  const curDay = (cur, t) => cur.event_date ? dateText(cur.event_date) : sheetDay(t.raw_date);
  // NHAP-NHANH-01: dòng vừa sửa còn đang ghi nền (`saving` do bản vá đặt) — Thành tiền chờ số máy chủ, trang không tự tính.
  const savingCell = () => '<td class="num is-saving" title="Đang lưu, chờ máy chủ tính">…</td>';
  const countedCell = (cur, trip) => (trip.saving ? savingCell()
    : num(cur.unit_price_vnd == null && cur.counted_vnd === '0' ? CongNoFormat.BLANK : fmt(model.legacyShown(cur.counted_vnd, trip))));
  const legacyEditable = (trip, cur, t, stt, unitText) => {
    const what = cur.container || 'phí lẻ';
    const edit = (field, text, classes) => infoCell('legacy', trip.id, field, text, classes);
    return [pickCell('legacy', trip.id, stt || '–', `dòng sổ gốc ${what}`),
      edit('container', cur.container || 'Phí lẻ'), edit('carrier', cur.carrier ?? ''), shipperCell(edit('shipper', cur.shipper ?? '')),
      consigneeEmpty(), edit('event_date', curDay(cur, t)), route(edit('origin', cur.origin ?? ''), edit('destination', cur.destination ?? '')),
      edit('unit_price_vnd', unitText[0], `num ${unitText[1]}`), feeCells(`legacy:${trip.id}`, what, trip.fee_lines, cur.unit_price_vnd != null, trip),
      vatValue(trip, true), withMore(countedCell(cur, trip), rowMore('legacy', trip.id, `dòng sổ gốc ${what}`, { fee: cur.unit_price_vnd != null }))].join('');
  };
  const legacySheet = (trip, t, stt) => [cell(stt), cell(t.container || 'Phí lẻ'), cell(t.carrier ?? ''), shipperCell(cell(t.shipper ?? '')),
    consigneeEmpty(), cell(t.date ? dateText(t.date) : sheetDay(t.raw_date)), routeText(t.from ?? '', t.to ?? ''),
    !t.unit_price && (t.flags ?? []).includes('MISSING_PRICE') ? '<td class="num missing">chưa có giá</td>' : num(moneyCell(t.unit_price)),
    feeCells(`legacy:${trip.id}`, t.container || 'phí lẻ', trip.fee_lines, false), vatValue(trip, true),
    num(fmt(model.legacyShown(trip.source_total_vnd, trip)))].join('');
  function legacyTripRow(trip) {
    const t = trip.d;
    const cur = trip.editable && trip.current ? trip.current : null;
    const stt = String(t.stt ?? '').replace(/^(\d+)\.0+$/, '$1');
    // Ô trống trong `current` nghĩa là bản gốc không đọc được thành số/ngày: hiện chữ Sheet, trừ khi đã bị xóa giá.
    const unitText = cur?.unit_price_vnd != null ? [fmt(cur.unit_price_vnd), '']
      : /^\d+$/.test(t.unit_price ?? '') || !t.unit_price && (t.flags ?? []).includes('MISSING_PRICE')
        ? ['chưa có giá', 'missing'] : [moneyCell(t.unit_price), ''];
    const tripCells = cur ? legacyEditable(trip, cur, t, stt, unitText) : legacySheet(trip, t, stt);
    const rowKey = trip.id != null ? `legacy-${trip.id}` : '';
    return `<tr class="legacy${moved.has(rowKey) ? ' moved' : ''}"${rowKey ? ` data-row="${escape(rowKey)}"` : ''}>${tripCells}</tr>${movedTag(rowKey)}`;
  }

  // Chuyến web. STT nối tiếp các dòng chuyến từ Sheet của tháng (`sttBase`, dòng Sheet vẽ trước như thứ tự trên Sheet).
  function webTripRow(trip, index, sttBase) {
    const pending = trip?.status === 'pending_review';
    const info = trip?.info_editable === true;
    const infoCells = info
      ? ['container', 'carrier', ...(columns.shipper() ? ['shipper'] : [])].map(field => infoCell('trip', trip.id, field, trip[field] ?? '')).join('')
        + consigneeText(consigneeOf(trip)) + infoCell('trip', trip.id, 'event_date', dateText(trip.event_date))
        + route(infoCell('trip', trip.id, 'origin', trip.origin ?? ''), infoCell('trip', trip.id, 'destination', trip.destination ?? ''))
      : `${cell(trip?.container ?? '')}${cell(trip?.carrier ?? '')}${shipperCell(cell(trip?.shipper ?? ''))}${consigneeText(consigneeOf(trip))}`
        + `${cell(dateText(trip?.event_date))}${routeText(trip?.origin ?? '', trip?.destination ?? '')}`;
    const rowKey = trip ? `trip-${trip.id}` : '';
    const feeEditable = trip?.editable === true && trip.status === 'confirmed';
    const what = trip?.container || 'phí lẻ';
    const number = sttBase + index + 1;
    const stt = info ? pickCell('trip', trip.id, trip.is_fee_only ? '–' : number, `chuyến ${what}`)
      : trip && !trip.is_fee_only ? cell(number) : empty();
    const more = info ? rowMore('trip', trip.id, `chuyến ${what}`, { fee: feeEditable }) : '';
    // WEB-CHINH-01: từ 1/12/2026 giá gõ trên web, nên ô chưa giá luôn ghi "chưa có giá", kể cả chuyến máy dán từ booking.
    const priceText = trip?.is_missing_price ? 'chưa có giá' : fmt(trip?.unit_price_vnd);
    // GIA-BOOKING-01: chuyến sửa được có giá booking đọc chắc thì ô hiện giá đó; mở ô là điền sẵn, Enter mới ghi (so-khach-v7-edit-ui.js).
    const booking = !pending && trip?.is_missing_price && trip.editable === true ? model.bookingHint(ctx.snapshot, trip) : null;
    const hint = booking?.unit ? `<span class="booking-fill" title="${escape(`Booking ghi "${booking.text}". Bấm để điền ${fmt(booking.unit)} đ, Enter mới ghi.`)}">booking ${escape(millionText(booking.unit))}</span>` : '';
    const price = pending || trip?.status === 'rejected' ? num(priceText)
      : trip ? `<td class="num editable ${trip.is_missing_price ? 'missing' : ''}" data-trip="${trip.id}" data-field="unit_price_vnd" tabindex="0" `
        + `role="button" aria-label="Sửa đơn giá chuyến ${index + 1}${hint ? `, giá booking ${escape(fmt(booking.unit))} đồng` : ''}">${priceText}${hint}</td>` : empty('num');
    // SO-GON-04 (L5): chưa tính tiền thì chữ nói vì sao đứng đúng chỗ con số — "chờ kiểm" bấm mở dòng kết luận, "đã loại" gạch.
    const amount = withMore(!trip ? empty('num') : pending ? `<td class="num review-cell"><button type="button" class="review-open row-tag review" data-trip="${trip.id}" aria-expanded="false" `
        + `aria-label="Kết luận chuyến ${escape(trip.container)} đang chờ kiểm">chờ kiểm</button></td>`
      : trip.status === 'rejected' ? '<td class="num"><span class="trip-rejected row-tag rejected">đã loại</span></td>'
        : trip.saving ? savingCell()
          : lacksOcean(trip, feeEditable) ? `<td class="num amount-over" title="Chưa trừ cước tàu, đang cao hơn số phải thu"><small class="amount-tag">tạm</small>${fmt(trip.amount_vnd)}</td>`
            : num(fmt(trip.amount_vnd)), more);
    return `<tr${rowKey ? ` data-row="${rowKey}"` : ''}${moved.has(rowKey) ? ' class="moved"' : ''}>${stt}
            ${infoCells}
            ${price}
            ${trip ? feeCells(`trip:${trip.id}`, what, trip.fee_lines, feeEditable, trip) + vatCell(trip) : feeEmpty()}
            ${amount}
            </tr>${movedTag(rowKey)}`;
  }

  // Chuyến Sheet chưa vào sổ: Chờ duyệt (dòng mới), Chờ tab Sheet, hoặc lệch chưa nối được dòng nào trong sổ. Nhãn dưới số container như mọi
  // dòng; câu vì sao đứng ở ô Đơn giá và tràn qua các ô phí còn trống, nên dòng cao bằng dòng chuyến.
  // DUYET-TAI-HANG-01: máy tự duyệt chuyến mới chắc chắn (v7_inbox._auto_trips); hàng còn lại ghi vì sao máy chưa duyệt
  // và có nút Duyệt ngay ở cột Thành tiền. Ngày sau hôm nay thì không có nút (máy chặn FUTURE_DATE), tới ngày máy tự duyệt.
  const todayVn = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // Tháng đầu máy tự đưa chuyến vào sổ dù tháng khóa đối với máy (v7_inbox.AUTO_LOCKED_TRIPS_FROM).
  const AUTO_TRIPS_FROM = '2026-10';
  // Câu ngắn vì sao máy chưa tự duyệt (cùng điều kiện với _auto_trips); câu đủ ở chữ rê chuột. Dòng khớp mặt hàng mà
  // không vướng tháng cũ là dòng máy chưa tới lượt: trang thấy dòng Sheet ngay, máy chạy theo đợt đọc Sheet.
  const matchedWhy = (row, locked) => locked && String(row.event_date ?? '').slice(0, 7) < AUTO_TRIPS_FROM
    ? ['Tháng cũ, máy không tự thêm', 'Máy không tự thêm chuyến vào tháng trước 10/2026. Bấm Duyệt nếu đúng.']
    : ['Chờ máy duyệt', 'Máy tự đưa vào sổ sau lần đọc Sheet kế tiếp (15 phút một lần). Cần ngay thì bấm Duyệt.'];
  const newWhy = (row, today, locked) => String(row.event_date ?? '') > today ? ['Ngày sau hôm nay', 'Tới ngày máy tự duyệt; chưa duyệt tay được.']
    : row.book_match === 'COMMODITY_UNKNOWN' ? ['Sheet chưa ghi mặt hàng', 'Máy chỉ tự duyệt khi mặt hàng trên Sheet khớp sổ. Đúng khách này thì bấm Duyệt.']
      : row.book_match === 'COMMODITY_MISMATCH' ? [`Sheet ghi ${row.commodity ?? 'mặt hàng khác'}`, 'Mặt hàng trên Sheet khác sổ này. Chỉ duyệt khi chắc chuyến thuộc sổ này.']
        : row.book_match === 'COMMODITY_OK' ? matchedWhy(row, locked)
          : ['Chưa chắc sổ này', 'Máy chưa chắc chuyến thuộc sổ này. Đúng khách này thì bấm Duyệt.'];
  // `rows` là dòng Sheet của một tháng, `locked` là máy có bị chặn ở tháng đó không.
  const sheetPendingRows = (rows, locked) => {
    const today = todayVn();
    return rows.map(row => {
      const isNew = row.sync_state === 'NEW';
      const waiting = row.sync_state === 'WAITING';
      const canApprove = isNew && row.source_row != null && String(row.event_date ?? '') <= today;
      const [tag, why, tip] = isNew ? ['Chờ duyệt', ...newWhy(row, today, locked)] : waiting ? ['Chờ tab Sheet', 'Không cần làm gì', WAITING_WHY]
        : [conflictLabel(row), `Chưa nối được vào sổ: ${conflictFields(row)}`, 'Sheet có chuyến này nhưng chưa nối được vào dòng nào trong sổ.'];
      const act = canApprove ? `<td class="num sheet-new-act"><button type="button" class="sheet-row-approve" data-source-row="${escape(row.source_row)}" `
        + `aria-label="Duyệt chuyến ${escape(row.container)} ngày ${escape(dateText(row.event_date))}">Duyệt</button></td>` : num(CongNoFormat.BLANK);
      return `<tr class="off-book ${isNew ? 'sheet-new' : waiting ? 'sheet-waiting' : 'sheet-conflict'}"${isNew && row.source_row != null ? ` data-sheet-new="${escape(row.source_row)}"` : ''}${row.source_fingerprint ? ` data-sheet-source="${escape(String(row.source_fingerprint).slice(0, 16))}"` : ''}>
          ${empty()}<td>${escape(row.container)}<small class="sheet-tag">${tag}</small></td>`
        + `${cell(row.carrier)}${shipperCell(cell(row.shipper))}${consigneeEmpty()}${cell(dateText(row.event_date))}${routeText(row.origin, row.destination)}
          <td class="sheet-why-cell"><small class="sheet-why" title="${escape(tip)}">${escape(why)}</small></td>${feeEmpty()}${act}
          </tr>`;
    }).join('');
  };

  // DONG-MO-BOOKING-01: chuyến booking có mà sổ chưa có, theo lượt so sổ web mỗi giờ. Chỉ để xem, không nút ghi: "Xem" mở
  // danh sách "web chưa có" của Báo cáo tháng, nơi ghi vì sao máy chưa đưa vào sổ. Tháng trước 10/2026 máy không tự thêm (DU-CHUYEN-01 (3)).
  // Chỉ một nhãn trên màn (góp ý 25/11/2026: bớt chữ); câu giải thích ở chữ rê chuột.
  const bookingTip = month => month < AUTO_TRIPS_FROM
    ? 'Booking có chuyến này mà sổ chưa có. Tháng cũ máy không tự thêm: chủ sổ kết luận sót tiền, booking ghi lặp hay không tính.'
    : 'Booking có chuyến này mà sổ chưa có. Máy thường tự đưa vào sổ ở lượt mỗi giờ; bấm Xem để biết vì sao chưa.';
  const bookingMissingRows = rows => rows.map(row => {
    const month = String(row.date).slice(0, 7);
    return `<tr class="off-book booking-missing" title="${escape(bookingTip(month))}">${empty()}<td>${escape(row.container)}`
      + `<small class="sheet-tag">Chưa vào sổ</small></td>${cell('')}${shipperCell(cell(''))}${consigneeEmpty()}${cell(dateText(row.date))}`
      + `${empty()}${empty('num')}${feeEmpty()}<td class="num"><a class="booking-missing-go" `
      + `href="/bao-cao-thang.html?month=${escape(month)}&amp;webchua=1" aria-label="Xem vì sao chuyến ${escape(row.container)} chưa vào sổ">Xem</a></td></tr>`;
  }).join('');

  // Dòng trong sổ mà Sheet có dữ liệu khác: nhãn dưới số container nói khác gì và chính nó là nút mở khung đối chiếu
  // (so-khach-v7-sheet-ui.js). Chỉ đổi thông tin (tiền không đổi) thì nhãn xanh; cần chọn thì nhãn vàng và đúng ô đang khác có nền
  // vàng, không tô cả dòng (GOT-HINH-THUC-01). data-note là câu đủ cho khung chi tiết trên điện thoại (so-khach-v7-phone-ui.js).
  const diffCell = (row, field) => ({ container: row.cells[1], event_date: row.cells[columns.unitPrice() - 2],
    origin: row.cells[columns.unitPrice() - 1], destination: row.cells[columns.unitPrice() - 1] })[field];
  function conflictsAfterRender(data) {
    const sheetRows = data.sheet_sync?.items ?? [];
    for (const row of sheetRows.filter(item => item.sync_state === 'CONFLICT' && item.existing_id)) {
      const target = root.querySelector(`[data-row="${row.existing_kind}-${row.existing_id}"]`);
      if (target) {
        const info = conflictInfo(row);
        target.classList.add('sheet-conflict');
        target.classList.toggle('sheet-info', info);
        target.title = info ? 'Sheet ghi khác ở ô thông tin. Sổ giữ chữ đang có, tiền không đổi.' : 'Chuyến Sheet có dữ liệu khác. Giữ nguyên sổ hiện có.';
        const label = document.createElement('small'); label.className = 'sheet-tag';
        label.dataset.note = info ? `${infoText(row)} trên Sheet. Tiền không đổi.` : `Sheet ghi khác ở: ${conflictFields(row)}. Sổ vẫn tính theo số đang hiện.`;
        const button = document.createElement('button'); button.type = 'button'; button.className = 'sheet-diff';
        button.dataset.index = String(sheetRows.indexOf(row)); button.textContent = conflictLabel(row);
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-label', `${label.dataset.note} Xem chỗ khác`);
        button.title = label.dataset.note;
        label.append(button);
        target.cells[1]?.append(label);
        if (!info) for (const field of row.changed_fields ?? []) diffCell(target, field)?.classList.add('cell-diff');
      }
    }
  }

  Object.assign(ctx, { lacksOcean, legacyTripRow, webTripRow, sheetPendingRows, bookingMissingRows, conflictsAfterRender });
};
