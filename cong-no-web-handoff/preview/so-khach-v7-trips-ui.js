/* Sổ khách V7 bản live — bảng chuyến bên trái của mỗi tháng (SO-GON-02): dòng sổ gốc, chuyến web, chuyến Sheet chờ duyệt
 * và nhãn trên dòng khác Sheet (chỉ đổi thông tin, hay cần chọn). Tách từ renderSnapshot của so-khach-v7-ui.js (31/10/2026, DOM không đổi).
 * Mọi số tiền lấy nguyên từ GET; phần này chỉ định dạng (ARCH-03). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).trips = ctx => {
  'use strict';
  const { root, model, escape, fmt, cell, num, empty, columns, dateText, dayHtml, sheetDay, fieldNames, moved, ghosts, feeTypeName, rowPick, rowMore, monthKey } = ctx;
  const { shipperCell, consigneeCell } = columns;
  // CONSIGNEE-01: chữ CONSIGNEE của booking cho chuyến web ghép chắc (phần `consignee` của GET); sổ gốc và dòng Sheet để trống.
  // Chỉ xem, không sửa trên web: sửa ở file booking. Chữ dài bị cắt "…", rê chuột xem đủ.
  const consigneeOf = trip => trip ? ctx.snapshot?.consignee?.trips?.[String(trip.id)] ?? '' : '';
  const consigneeText = text => consigneeCell(text ? `<td class="consignee" title="${escape(text)}">${escape(text)}</td>` : empty('consignee'));
  const consigneeEmpty = () => consigneeCell(empty('consignee'));
  const moneyCell = value => /^-?\d+$/.test(value ?? '') ? fmt(value) : (value ?? '');
  // Chuyến chưa có giá: nhãn vàng ngay ở ô Đơn giá. Sổ có bảng giá thì so-khach-v7-price-ui.js đổi chữ của nhãn thành lý do.
  const NO_PRICE = '<span class="cell-tag">Thiếu giá</span>';
  const dayCell = text => `<td>${dayHtml(text)}</td>`;
  const conflictFields = row => row.changed_fields?.length
    ? row.changed_fields.map(field => field === 'shipper_unavailable' ? 'Sheet không ghi shipper' : model.BOOKING_FIELDS[field] || field).join(', ')
    : ({ OTHER_CUSTOMER: 'khách khác', OTHER_BOOK_LEGACY: 'đã có ở sổ gốc của sổ khác', BASELINE_MATCH_UNRESOLVED: 'bản mốc chưa nối',
      AMBIGUOUS_MATCH: 'nhiều chuyến trùng' })[row.sync_reason] || 'chưa rõ';
  // Dòng khác Sheet chia hai loại (soát UX 17/12/2026 mục 7). `info`: chỉ khác ô chữ, các ô này không nằm trong phép cộng nào nên
  // tiền không đổi dù chọn bên nào: màu trung tính. Còn lại (ngày, số container, chưa nối được) có thể đổi tháng hay đổi
  // chuyến: cần người chọn, màu cảnh báo. Màu đỏ để dành cho lệch tiền đã xác minh, bảng đối chiếu này không có loại đó.
  const INFO_FIELDS = ['carrier', 'shipper', 'shipper_unavailable', 'origin', 'destination', 'booking'];
  // Ngày máy tự lấy theo Sheet (THEO-BOOKING-01) cũng là loại này: người không phải chọn. Riêng ngày sang tháng khác thì tiền đi theo (bản 26/12/2026).
  const conflictInfo = row => Boolean(row.changed_fields?.length) && row.changed_fields.every(field => INFO_FIELDS.includes(field) || row.machine_fields?.includes(field));
  // Ô mang khung "khác Sheet": đúng các ô ghi khác. Khác ở chỗ bảng không có cột (số booking, chưa nối được) thì khung ở Số container.
  const DIFF_AT = { carrier: () => 2, shipper: () => (columns.shipper() ? 3 : -1), shipper_unavailable: () => (columns.shipper() ? 3 : -1), event_date: () => columns.unitPrice() - 2 };
  const diffSpots = (target, fields) => {
    const spots = new Set(fields.map(field => ['origin', 'destination'].includes(field) ? target.querySelector(`.route-in>[data-field="${field}"]`)
      : target.cells[DIFF_AT[field]?.() ?? -1]).filter(Boolean));
    return spots.size ? [...spots] : [target.cells[1]];
  };
  // CHUYEN-KHONG-HOI-01: container đã có trong sổ, tab khách chưa có dòng riêng. Chỉ để xem: không nút, không tính là việc.
  const WAITING_WHY = 'Container này đã có trong sổ và tab khách trên Sheet chưa có dòng riêng cho chuyến này. '
    + 'Không cần làm gì trên web: tab có dòng riêng thì dòng này thành chuyến mới như thường.';
  // NHAP-SHEET-01: mọi ô chuyến (web và sổ gốc) sửa đè tại ô, ở mọi tháng. Xóa hẳn: nút ⋯ cuối dòng hoặc tích ô ở cột STT
  // rồi "Xóa N dòng" (NUT-XOA-DONG-02, so-khach-v7-row-act-ui.js).
  // Đổi ngày sang tháng khác (góp ý 23/10/2026): dòng vừa chuyển tô vàng ở tháng mới (ctx.moved, so-khach-v7-edit-ui.js).
  // Chuyến có tiền sang tháng khác vì Sheet booking đổi ngày (THEO-BOOKING-01, bản 26/12/2026) có nhãn riêng, đọc từ `sheet_moves` của GET nên còn
  // sau khi tải lại trang. Máy cũng đổi cả ngày người vừa chuyển tay: nhãn "Vừa chuyển" chỉ đúng khi chuyến còn ở tháng người chuyển tới.
  const movedText = (rowKey, trip = null) => {
    if (moved.has(rowKey) && (!trip || ghosts.some(ghost => `${ghost.kind}-${ghost.id}` === rowKey && ghost.to === monthKey(trip.month))))
      return `Vừa chuyển từ T${Number(moved.get(rowKey).slice(5))}`;
    const left = trip?.sheet_moves?.[0];
    return left ? `Từ T${Number(left.month.slice(5, 7))} (ngày cũ ${dayHtml(dateText(left.date))}), theo Sheet booking` : '';
  };
  const movedTag = text => text ? `<tr class="moved-note"><td colspan="${columns.trip()}"><span class="moved-tag">↪ ${text}</span></td></tr>` : '';
  const infoCell = (kind, id, field, text, classes = '', html = field === 'event_date' ? dayHtml(text) : escape(text)) => {
    const tag = ['origin', 'destination'].includes(field) ? 'span' : 'td';
    return `<${tag} class="info-edit ${classes}" data-kind="${kind}" data-id="${escape(id)}" `
    + `data-field="${field}" tabindex="0" role="button" aria-label="Sửa ${fieldNames[field]}">${html}</${tag}>`;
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
  // Chuyến đã có giá mà chưa có cước tàu: ô Cước tàu nhắc "chưa nhập", Thành tiền chữ cam. Tháng không vẽ cột Cước tàu thì không nhắc.
  const lacksOcean = (trip, editable) => editable && ctx.shownFeeIds.includes(ctx.oceanId) && model.oceanMissing(trip, ctx.oceanId);
  const feeCells = (target, what, lines, editable, trip = null) => {
    const cells = model.feeCells(lines ?? [], ctx.shownFeeIds);
    const parts = trip && ctx.oceanId ? model.priceParts(trip, ctx.oceanId) : { customs: null, domestic: null };
    // Ô chưa nhận phụ phí (chuyến chờ kiểm, đã loại, dòng sổ gốc chưa có giá) vẫn là một chỗ dừng của Tab và chuột: số gõ theo đà được nêu ở dòng tổng
    // (so-khach-v7-gia-cho-ui.js). Không dừng được thì Tab nhảy qua, và sổ vẽ lại là con trỏ rơi khỏi bảng: số gõ sau đó mất mà không ai nói.
    const ownCell = (key, name, value, edit, extra = '', hint = '') => `<td class="num fee own${edit ? ' fee-edit' : ''}${extra}" data-fee-target="${target}" `
      + `data-fee-type="${key}"${edit ? ` tabindex="0" role="button" aria-label="Sửa ${escape(name)} ${escape(what)}${hint}"` : ' tabindex="0"'}>`
      + `${value === null ? '' : model.formatVnd(value)}</td>`;
    const own = ctx.shownCols.map(col => {
      if (col === 'customs') return customsCell(parts.customs);
      if (col === 'domestic') return ownCell(col, model.PART_NAMES.domestic, parts.domestic, editable && trip !== null, ' price-part');
      if (String(col).startsWith('ps:')) return `<td class="num fee" data-ps-col="${escape(String(col).slice(3))}"></td>`;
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
  // Ô giá chỉ đọc: Tab không dừng, nhưng bấm chuột hay Enter từ hàng trên thì con trỏ đứng được, để số gõ ở đây được nêu ở dòng tổng.
  const readPrice = (html, classes = '') => `<td class="num ${classes}" tabindex="-1">${html}</td>`;
  const feeEmpty = () => ctx.shownCols.map(() => empty('num fee')).join('') + empty('num fee') + vatEmpty();
  // VAT-SO-01/02: ô VAT lấy nguyên vat_vnd của GET, cả chuyến web lẫn dòng sổ gốc.
  function vatEmpty() { return columns.vat() ? empty('num vat') : ''; }
  // VAT-MOT-CHUYEN-01: dòng người dùng đã bỏ VAT ghi chữ, không ghi số 0 hay để trống: ô trống đọc như thiếu số.
  const vatValue = (row, shown) => !columns.vat() ? '' : shown && row.vat_skip && !row.saving ? num('Không VAT', 'vat vat-off') : shown && row.vat_vnd != null && !row.saving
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
    const edit = (field, text, classes, html) => infoCell('legacy', trip.id, field, text, classes, html);
    return [pickCell('legacy', trip.id, stt, `dòng sổ gốc ${what}`),
      edit('container', cur.container || 'Phí lẻ'), edit('carrier', cur.carrier ?? ''), shipperCell(edit('shipper', cur.shipper ?? '')),
      consigneeEmpty(), edit('event_date', curDay(cur, t)), route(edit('origin', cur.origin ?? ''), edit('destination', cur.destination ?? '')),
      model.legacyPriceMissing(trip) ? edit('unit_price_vnd', '', 'num missing', NO_PRICE) : edit('unit_price_vnd', unitText, 'num '), feeCells(`legacy:${trip.id}`, what, trip.fee_lines, cur.unit_price_vnd != null, trip),
      vatValue(trip, true), withMore(countedCell(cur, trip), rowMore('legacy', trip.id, `dòng sổ gốc ${what}`, { fee: cur.unit_price_vnd != null }))].join('');
  };
  const legacySheet = (trip, t, stt) => [cell(stt), cell(t.container || 'Phí lẻ'), cell(t.carrier ?? ''), shipperCell(cell(t.shipper ?? '')),
    consigneeEmpty(), dayCell(t.date ? dateText(t.date) : sheetDay(t.raw_date)), routeText(t.from ?? '', t.to ?? ''),
    model.legacyPriceMissing(trip) ? readPrice(NO_PRICE, 'missing') : readPrice(escape(moneyCell(t.unit_price))),
    feeCells(`legacy:${trip.id}`, t.container || 'phí lẻ', trip.fee_lines, false), vatValue(trip, true),
    num(fmt(model.legacyShown(trip.source_total_vnd, trip)))].join('');
  // `stt`: số thứ tự do so-khach-v7-month-ui.js đếm theo thứ tự hàng, "–" ở phí lẻ (XEP-NGAY-01).
  function legacyTripRow(trip, stt) {
    const t = trip.d;
    const cur = trip.editable && trip.current ? trip.current : null;
    // Ô trống trong `current` nghĩa là bản gốc không đọc được thành số/ngày: hiện chữ Sheet, trừ khi đã bị xóa giá (model.legacyPriceMissing).
    const unitText = cur?.unit_price_vnd != null ? fmt(cur.unit_price_vnd) : moneyCell(t.unit_price);
    const tripCells = cur ? legacyEditable(trip, cur, t, stt, unitText) : legacySheet(trip, t, stt);
    const rowKey = trip.id != null ? `legacy-${trip.id}` : '';
    const note = movedText(rowKey);
    return `<tr class="legacy${note ? ' moved' : ''}"${rowKey ? ` data-row="${escape(rowKey)}"` : ''}>${tripCells}</tr>${movedTag(note)}`;
  }

  // Chuyến web; `number` như `stt` ở trên.
  function webTripRow(trip, number) {
    const pending = trip?.status === 'pending_review';
    const info = trip?.info_editable === true;
    const infoCells = info
      ? ['container', 'carrier', ...(columns.shipper() ? ['shipper'] : [])].map(field => infoCell('trip', trip.id, field, trip[field] ?? '')).join('')
        + consigneeText(consigneeOf(trip)) + infoCell('trip', trip.id, 'event_date', dateText(trip.event_date))
        + route(infoCell('trip', trip.id, 'origin', trip.origin ?? ''), infoCell('trip', trip.id, 'destination', trip.destination ?? ''))
      : `${cell(trip?.container ?? '')}${cell(trip?.carrier ?? '')}${shipperCell(cell(trip?.shipper ?? ''))}${consigneeText(consigneeOf(trip))}`
        + `${dayCell(dateText(trip?.event_date))}${routeText(trip?.origin ?? '', trip?.destination ?? '')}`;
    const rowKey = trip ? `trip-${trip.id}` : '';
    const feeEditable = trip?.editable === true && trip.status === 'confirmed';
    const what = trip?.container || 'phí lẻ';
    const stt = info ? pickCell('trip', trip.id, number, `chuyến ${what}`)
      : trip && !trip.is_fee_only ? cell(number) : empty();
    const more = info ? rowMore('trip', trip.id, `chuyến ${what}`, { fee: feeEditable }) : '';
    // WEB-CHINH-01: từ 1/12/2026 giá gõ trên web, nên ô chưa giá luôn ghi "Thiếu giá", kể cả chuyến máy dán từ booking.
    const priceText = trip?.is_missing_price ? NO_PRICE : escape(fmt(trip?.unit_price_vnd));
    // GIA-BOOKING-01: chuyến sửa được có giá booking đọc chắc thì ô hiện giá đó; mở ô là điền sẵn, Enter mới ghi (so-khach-v7-edit-ui.js).
    const booking = !pending && trip?.is_missing_price && trip.editable === true ? model.bookingHint(ctx.snapshot, trip) : null;
    // Nhãn này đứng thay "Thiếu giá" để dòng vẫn một hàng: cùng màu nên vẫn là ô phải điền, và nói luôn số sẽ điền.
    const hint = booking?.unit ? `<span class="cell-tag booking-fill" title="${escape(`Thiếu giá. Booking ghi "${booking.text}": bấm để điền ${fmt(booking.unit)} đ, Enter mới ghi.`)}">${escape(model.bookingLabel(booking.unit))}</span>` : '';
    // Chờ kiểm, đã loại: việc phải làm nằm ở nhãn cuối dòng, thiếu giá chỉ ghi chữ.
    const price = pending || trip?.status === 'rejected' ? readPrice(trip.is_missing_price ? 'Thiếu giá' : escape(fmt(trip.unit_price_vnd)))
      : trip ? `<td class="num editable ${trip.is_missing_price ? 'missing' : ''}" data-trip="${trip.id}" data-field="unit_price_vnd" tabindex="0" `
        + `role="button" aria-label="Sửa đơn giá chuyến ${number}${hint ? `, thiếu giá, giá booking ${escape(fmt(booking.unit))} đồng` : ''}">${hint || priceText}</td>` : empty('num');
    // SO-GON-04 (L5): trạng thái dòng là nhãn chữ có nền màu ở cột Thành tiền — "chờ kiểm" bấm mở dòng kết luận, "đã loại" gạch.
    const amount = withMore(!trip ? empty('num') : pending ? `<td class="num review-cell"><button type="button" class="review-open row-tag review" data-trip="${trip.id}" aria-expanded="false" `
        + `aria-label="Kết luận chuyến ${escape(trip.container)} đang chờ kiểm">chờ kiểm</button></td>`
      : trip.status === 'rejected' ? '<td class="num"><span class="trip-rejected row-tag rejected">đã loại</span></td>'
        : trip.saving ? savingCell()
          : lacksOcean(trip, feeEditable) ? `<td class="num amount-over" title="Chưa trừ cước tàu, đang cao hơn số phải thu">${fmt(trip.amount_vnd)}</td>`
            : num(fmt(trip.amount_vnd)), more);
    const note = movedText(rowKey, trip);
    return `<tr${rowKey ? ` data-row="${rowKey}"` : ''}${note ? ' class="moved"' : ''}>${stt}
            ${infoCells}
            ${price}
            ${trip ? feeCells(`trip:${trip.id}`, what, trip.fee_lines, feeEditable, trip) + vatCell(trip) : feeEmpty()}
            ${amount}
            </tr>${movedTag(note)}`;
  }

  // Chuyến chưa vào sổ (dòng Sheet mới, lệch chưa nối được dòng nào trong sổ, chờ tab Sheet, booking có mà sổ chưa có): một hàng như chuyến đang
  // tính, chữ nhạt; vì sao chưa vào đứng ở vùng các cột tiền còn trống, nút ở cột Thành tiền.
  const whyCell = (text, tip = '') => `<td class="wait-why" colspan="${columns.trip() - columns.unitPrice() - 1}"><span class="sheet-why"${tip ? ` title="${escape(tip)}"` : ''}>${escape(text)}</span></td>`;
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
      const [why, whyTip] = isNew ? newWhy(row, today, locked) : [];
      const reason = isNew ? whyCell(why, whyTip) : waiting ? whyCell('Chờ tab Sheet', WAITING_WHY) : whyCell(`Khác Sheet: ${conflictFields(row)}`);
      const act = canApprove ? `<td class="num sheet-new-act"><button type="button" class="sheet-row-approve" data-source-row="${escape(row.source_row)}" `
        + `aria-label="Duyệt chuyến ${escape(row.container)} ngày ${escape(dateText(row.event_date))}">Duyệt</button></td>` : num(CongNoFormat.BLANK);
      return `<tr class="${isNew ? 'sheet-new' : waiting ? 'sheet-waiting' : 'sheet-conflict'}"${isNew && row.source_row != null ? ` data-sheet-new="${escape(row.source_row)}"` : ''}${row.source_fingerprint ? ` data-sheet-source="${escape(String(row.source_fingerprint).slice(0, 16))}"` : ''}>
          ${empty()}<td>${escape(row.container)}</td>`
        + `${cell(row.carrier)}${shipperCell(cell(row.shipper))}${consigneeEmpty()}${dayCell(dateText(row.event_date))}${routeText(row.origin, row.destination)}
          ${reason}${act}
          </tr>`;
    }).join('');
  };

  // DONG-MO-BOOKING-01: chuyến booking có mà sổ chưa có, theo lượt so sổ web mỗi giờ. Chỉ để xem, không nút ghi: "Xem" mở
  // danh sách "web chưa có" của Báo cáo tháng, nơi ghi vì sao máy chưa đưa vào sổ. Tháng trước 10/2026 máy không tự thêm (DU-CHUYEN-01 (3)).
  // Chỉ một câu ngắn trên màn (góp ý 25/11/2026: bớt chữ); câu giải thích ở chữ rê chuột.
  const bookingTip = month => month < AUTO_TRIPS_FROM
    ? 'Booking có chuyến này mà sổ chưa có. Tháng cũ máy không tự thêm: chủ sổ kết luận sót tiền, booking ghi lặp hay không tính.'
    : 'Booking có chuyến này mà sổ chưa có. Máy thường tự đưa vào sổ ở lượt mỗi giờ; bấm Xem để biết vì sao chưa.';
  const bookingMissingRows = rows => rows.map(row => {
    const month = String(row.date).slice(0, 7);
    return `<tr class="booking-missing" title="${escape(bookingTip(month))}">${empty()}<td>${escape(row.container)}</td>`
      + `${cell('')}${shipperCell(cell(''))}${consigneeEmpty()}${dayCell(dateText(row.date))}`
      + `${empty()}${whyCell('Chưa vào sổ')}<td class="num"><a class="booking-missing-go" `
      + `href="/bao-cao-thang.html?month=${escape(month)}&amp;webchua=1" aria-label="Xem vì sao chuyến ${escape(row.container)} chưa vào sổ">Xem</a></td></tr>`;
  }).join('');

  // Dòng trong sổ mà Sheet ghi khác: chữ ở ô khác thành nút có khung, bấm mở hai bên để chọn (so-khach-v7-sheet-ui.js). Dòng không cao thêm; khác
  // ở ô nào, tiền có đổi không thì ở chữ rê chuột. data-why, data-note là chữ cho điện thoại (so-khach-v7-phone-ui.js).
  function conflictsAfterRender(data) {
    (data.sheet_sync?.items ?? []).forEach(row => {
      const target = row.sync_state === 'CONFLICT' && row.existing_id ? root.querySelector(`[data-row="${row.existing_kind}-${row.existing_id}"]`) : null;
      if (!target) return;
      const info = conflictInfo(row), same = info && !ctx.sheetToMonth(row), what = conflictFields(row), byMachine = !model.sheetNeedsPerson(row);   // by-machine: không phải việc cần xử lý
      target.classList.add('sheet-conflict');
      target.classList.toggle('sheet-info', info);
      for (const spot of diffSpots(target, row.changed_fields ?? [])) {
        const button = document.createElement('button');
        button.type = 'button'; button.className = `sheet-diff${byMachine ? ' by-machine' : ''}`;
        button.append(...spot.childNodes);
        const shown = button.textContent.trim();
        if (!shown) button.textContent = CongNoFormat.BLANK;
        Object.assign(button.dataset, { diff: ctx.sheetDiffKey(row), why: `khác Sheet: ${what}`, tip: `Khác Sheet: ${what}\nBấm xem hai bên.${same ? ' Tiền không đổi.' : ''}`,
          note: byMachine ? `Sheet ghi khác ở: ${what}. Máy tự lấy theo Sheet.` : same ? `Sheet ghi khác ở: ${what}. Tiền không đổi.` : `Sheet ghi khác ở: ${what}. Sổ vẫn tính theo số đang hiện.` });
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-label', `${shown || 'Ô trống'}, khác Sheet: ${what}. Xem hai bên`);
        spot.append(button);
      }
    });
    markDoubled(data);
  }

  // TINH-2-LAN-01: hai dòng cùng số container, cùng ngày mà đều đang tính tiền: có thể tính hai lần. Một container không chạy hai chuyến trong một ngày, nên hoặc
  // thừa một dòng, hoặc một dòng ghi sai ngày. Đọc ngay từ sổ, không chờ lượt so booking: xóa một dòng hay sửa ngày là hết nhắc. Trả về Map: dòng → các dòng kia.
  function doubled(data) {
    const groups = new Map();
    const add = (row, key, now, date, money) => {
      const container = String(now.container ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!date || !(Number(money) > 0) || !/^[A-Z]{4}\d{7}$/.test(container)) return;
      const same = `${container} ${String(date).slice(0, 10)}`;
      groups.set(same, [...(groups.get(same) ?? []), { row, key, money, month: monthKey(now.month ?? row.month) }]);
    };
    for (const row of data.legacy_rows ?? []) {
      const now = row.current ?? row.display ?? {};
      if (row.kind === 'trip' && !now.deleted) add(row, `legacy-${row.id}`, now, now.event_date ?? now.date, model.legacyShown(now.counted_vnd ?? row.source_total_vnd, row));   // như ô Thành tiền, gồm VAT
    }
    for (const row of data.trips ?? []) {
      if (!row.deleted && !row.is_fee_only && row.status === 'confirmed') add(row, `trip-${row.id}`, row, row.event_date, row.amount_vnd);
    }
    return new Map([...groups.values()].filter(group => group.length > 1)
      .flatMap(group => group.map(item => [item.row, { ...item, others: group.filter(other => other !== item) }])));
  }
  // Nhãn đứng cuối ô Tuyến, ngoài hộp .route-in nên chép ô không kèm nhãn; bấm thì tới dòng kia. data-why, data-note là chữ cho điện thoại.
  function markDoubled(data) {
    for (const { key, month, others } of doubled(data).values()) {
      const cell = root.querySelector(`[data-row="${key}"] .route-cell`);
      if (!cell) continue;
      const other = others[0], beside = other.month === month && root.querySelector(`[data-row="${other.key}"]`);
      const where = beside ? `dòng ${beside.cells[0].textContent.trim()}` : `một dòng ở T${Number(other.month.slice(5))}/${other.month.slice(0, 4)}`;
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'cell-tag twice-mark'; button.textContent = 'Tính 2 lần?';
      Object.assign(button.dataset, { other: other.key, month: other.month, why: 'tính 2 lần?', note: `Cùng số container, cùng ngày với ${where} (${fmt(other.money)} đ). Thừa thì xóa một dòng, sai ngày thì sửa ngày.`,
        tip: `Cùng cont, cùng ngày với ${where}: ${fmt(other.money)} đ\nThừa thì xóa một dòng. Sai ngày thì sửa ngày.` });
      button.setAttribute('aria-label', `Tính 2 lần? Cùng số container, cùng ngày với ${where}. Tới dòng đó`);
      cell.prepend(button);
    }
  }
  root.addEventListener('click', event => {
    const mark = event.target.closest('.twice-mark');
    if (!mark) return;
    const { other, month } = mark.dataset;
    if (month !== ctx.shownMonthKey(ctx.snapshot) && !ctx.goMonth(month)) return;
    const row = root.querySelector(`[data-row="${CSS.escape(other)}"]`);
    row?.querySelector('.twice-mark')?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
    row?.classList.remove('ps-flash');
    void row?.offsetWidth;   // chạy lại nhịp nháy khi bấm lần nữa
    row?.classList.add('ps-flash');
  });

  Object.assign(ctx, { legacyTripRow, webTripRow, sheetPendingRows, bookingMissingRows, conflictsAfterRender, doubled });
};
