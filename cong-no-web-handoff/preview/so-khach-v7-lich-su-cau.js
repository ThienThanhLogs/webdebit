/* Câu chữ của Lịch sử: mỗi sự kiện một nhãn và một câu "trước → sau", ghi chú, giờ, tên ngắn người làm.
 * Dùng chung cho khung Lịch sử của sổ (so-khach-v7-history-ui.js) và trang Lịch sử ghi sổ (LICH-SU-GHI-SO-01), để hai nơi
 * nói cùng một câu. Container của chuyến và số phiếu tra theo id trong `snapshot()` ({ trips, receipts, legacy_rows }). */
globalThis.LichSuCau = (() => {
  'use strict';
  // GHI-CHU-CHUYEN-01: tên ô mang ghi chú, dùng chung với khung ghi chú ở bảng chuyến. "fee:3" là cột phụ phí riêng có mã loại 3.
  const NOTE_FIELDS = { container: 'Số container', carrier: 'Hãng tàu', shipper: 'Shipper', consignee: 'Consignee', event_date: 'Ngày chuyến', route: 'Tuyến',
    unit_price_vnd: 'Đơn giá', other_fee_vnd: 'Khác', vat_vnd: 'VAT', amount_vnd: 'Thành tiền', customs: 'DV hải quan', domestic: 'Nội địa' };
  const noteField = (field, feeTypeName) => NOTE_FIELDS[field] ?? (/^fee:\d+$/.test(field) ? feeTypeName(Number(field.slice(4))) : 'khác');
  function create({ fmt, dateText, monthKey, monthLabel, model, feeTypeName, snapshot }) {
    const ctx = { get snapshot() { return snapshot(); }, feeTypeName };
    const eventLabels = { paste: 'Dán lô chuyến', price_edit: 'Sửa giá', adjust_trip: 'Điều chỉnh chuyến',
      adjust_month: 'Điều chỉnh cả tháng', receipt: 'Ghi phiếu thu', receipt_edit: 'Sửa phiếu thu', month_lock: 'Mở/khóa tháng',
      void: 'Hủy phiếu', reallocation: 'Phân bổ lại', import: 'Nhập số dư đầu', trip_review: 'Kết luận CHỜ KIỂM',
      trip_edit: 'Sửa ô chuyến', trip_delete: 'Xóa chuyến', legacy_edit: 'Sửa dòng sổ gốc', legacy_delete: 'Xóa dòng sổ gốc',
      sheet_conflict_resolved: 'Đối chiếu Sheet', fee_migration: 'Tách phụ phí', customer_attr: 'Gán mặt hàng',
      add_trip_fees: 'Thêm phụ phí', set_trip_fee_type: 'Sửa phụ phí', replace_trip_fee: 'Sửa khoản phụ phí',
      void_trip_fee: 'Xóa khoản phụ phí', set_book_fee_columns: 'Đổi cột phụ phí riêng', rewrite_trip_fees: 'Tách phụ phí theo PS',
      receipt_image: 'Thêm ảnh chứng từ', receipt_image_remove: 'Gỡ ảnh chứng từ',
      price_table_edit: 'Sửa bảng giá', price_table_apply: 'Điền giá theo bảng',
      adjust_month_delete: 'Xóa điều chỉnh cả tháng' };
    const counterparty = event => event.counterparty_name ?? event.after?.counterparty_name;
    const labelOf = event => event.kind === 'month_lock' && typeof event.after?.locked === 'boolean' ? event.after.locked ? 'Khóa tháng' : 'Mở khóa tháng'
      : event.kind === 'receipt' && counterparty(event) != null ? 'Cấn trừ'
        : event.kind === 'rewrite_trip_fees' && event.after?.source?.kind === 'sheet_total' ? 'Bù phụ phí theo Sheet'
        // KHACH-WEB-01: gán/bỏ tên chủ hàng booking cũng là customer_attr (đổi thông tin sổ, không đụng tiền).
        : event.kind === 'customer_attr' && (event.after?.booking_name_added || event.after?.booking_name_removed) ? 'Tên trên booking'
        // VAT-SO-01: đặt VAT của sổ cũng là customer_attr, nhưng đổi tiền nên nằm ở nhóm Giá/phụ phí.
        : event.kind === 'customer_attr' && event.after?.vat ? 'VAT'
        : Object.hasOwn(eventLabels, event.kind) ? eventLabels[event.kind] : 'Thao tác khác';
    // Lọc theo loại: Thu · Chuyến · Giá/phụ phí · Khóa tháng · Tất cả. Nhập số dư đầu và thao tác lạ chỉ ở Tất cả.
    const GROUPS = [['thu', 'Thu'], ['chuyen', 'Chuyến'], ['gia', 'Giá/phụ phí'], ['khoa', 'Khóa tháng'], ['all', 'Tất cả']];
    const FEE_KINDS = ['add_trip_fees', 'set_trip_fee_type', 'replace_trip_fee', 'void_trip_fee', 'set_book_fee_columns', 'rewrite_trip_fees'];
    const kindGroups = { thu: ['receipt', 'receipt_edit', 'void', 'reallocation', 'receipt_image', 'receipt_image_remove'],
      chuyen: ['paste', 'trip_edit', 'trip_delete', 'legacy_edit', 'legacy_delete', 'trip_review', 'sheet_conflict_resolved'],
      gia: ['price_edit', 'adjust_trip', 'adjust_month', 'adjust_month_delete', 'price_table_edit', 'price_table_apply', 'fee_migration', ...FEE_KINDS],
      khoa: ['month_lock'] };
    function groupOf(event) {
      // Dòng sổ gốc: khoản thu thuộc Thu, sửa đơn giá/phụ phí thuộc Giá/phụ phí.
      const legacy = event.before?.legacy;
      if (['legacy_edit', 'legacy_delete'].includes(event.kind) && legacy?.kind === 'receipt') return 'thu';
      if (event.kind === 'customer_attr' && event.after?.vat) return 'gia';
      if (event.kind === 'legacy_edit' && ['unit_price_vnd', 'other_fee_vnd', 'vat_vnd'].includes(legacy?.field)) return 'gia';
      if (event.kind === 'trip_edit' && event.after?.trip?.field === 'vat_vnd') return 'gia';
      return Object.keys(kindGroups).find(group => kindGroups[group].includes(event.kind)) ?? '';
    }
    const containerOf = id => id == null ? '' : (ctx.snapshot?.trips ?? []).find(trip => String(trip.id) === String(id))?.container || `#${id}`;
    const receiptOf = id => (ctx.snapshot?.receipts ?? []).find(item => String(item.id) === String(id));
    const day = value => dateText(value) || CongNoFormat.BLANK;
    // Khoản cộng thêm hay khoản lệch: "+1.200", "−350", số 0 là "0" (CongNoFormat.money, CHUAN-GIAO-DIEN-01).
    const signed = value => value === null || value === undefined ? CongNoFormat.BLANK : CongNoFormat.money(BigInt(value), { sign: true });
    // Phân bổ của phiếu: "trừ T8 1.000.000 · T9 199.000.000; ứng trước T10 5.000.000" (tháng khác năm của phiếu ghi thêm năm).
    const monthShort = (value, year) => { const key = monthKey(value); return key ? `T${Number(key.slice(5))}${key.slice(0, 4) === year ? '' : `/${key.slice(0, 4)}`}` : CongNoFormat.BLANK; };
    function allocText(lines, year) {
      const list = Array.isArray(lines) ? lines : [];
      const part = (advance, word) => {
        const items = list.filter(line => (line?.kind === 'advance') === advance).map(line => `${monthShort(line.month, year)} ${fmt(line.amount_vnd)}`);
        return items.length ? `${word} ${items.join(' · ')}` : '';
      };
      return [part(false, 'trừ'), part(true, 'ứng trước')].filter(Boolean).join('; ');
    }
    // PHU-PHI-01: lệnh phụ phí ghi {targets: [{trip_id|legacy_row_id, fee_lines, counted_vnd}], batch_count} trước → sau.
    const feeTargetName = target => {
      const snapshot = ctx.snapshot;
      const row = target.trip_id != null ? (snapshot?.trips ?? []).find(trip => trip.id === Number(target.trip_id))
        : (snapshot?.legacy_rows ?? []).find(item => item.id === Number(target.legacy_row_id));
      return (target.trip_id != null ? row?.container : row?.current?.container) || `#${target.trip_id ?? target.legacy_row_id}`;
    };
    const feeTotalText = lines => { const total = model.feeCells(lines ?? [], []).totalVnd; return total === null ? CongNoFormat.BLANK : model.formatVnd(total); };
    // Một chuyến của lệnh phụ phí: tổng trước → sau, kèm khoản vừa thêm; lệnh xóa thì kèm từng khoản đã xóa (có ở trước, không còn ở sau).
    // Chuyến chỉ có đúng khoản bị xóa thì ghi gọn "Neo 100.000 → —", khỏi nói một số hai lần.
    const feeNames = lines => lines.map(line => `${ctx.feeTypeName(line.fee_type_id)} ${fmt(line.amount_vnd)}${line.note ? ` (${line.note})` : ''}`).join(', ');
    const feeGone = (event, target, old) => event.kind !== 'void_trip_fee' ? []
      : (old.fee_lines ?? []).filter(line => !(target.fee_lines ?? []).some(kept => kept.id === line.id));
    function feePart(event, index) {
      const target = event.after.targets[index], old = event.before?.targets?.[index] ?? {};
      const added = feeNames((target.fee_lines ?? []).filter(line => line.id == null)), gone = feeGone(event, target, old);
      const counted = target.legacy_row_id != null && old.counted_vnd != null && old.counted_vnd !== target.counted_vnd
        ? ` · Thành tiền: ${fmt(old.counted_vnd)} → ${fmt(target.counted_vnd)}` : '';
      const after = feeTotalText(target.fee_lines);
      if (gone.length === 1 && old.fee_lines.length === 1) return `${feeTargetName(target)}: ${feeNames(gone)} → ${after}${counted}`;
      return `${feeTargetName(target)}: phụ phí ${feeTotalText(old.fee_lines)} → ${after}${added ? ` (${added})` : gone.length ? `, xóa ${feeNames(gone)}` : ''}${counted}`;
    }
    // XOA-PHI-MOT-LENH-01: một lần xóa là một sự kiện, có thể hơn trăm chuyến. Câu chính ghi số khoản và tổng; quá năm chuyến thì các
    // chuyến nằm ở danh sách mở ra (restOf), đủ từng khoản, không cắt.
    const FEE_SHOWN = 5;
    function restOf(event) {
      const count = event.kind === 'void_trip_fee' ? (event.after?.targets ?? []).length : 0;
      return count > FEE_SHOWN ? Array.from({ length: count }, (_, index) => feePart(event, index)) : [];
    }
    function describeFeeEvent(event) {
      if (event.kind === 'set_book_fee_columns') {
        // COT-PHU-PHI-03: trước → sau là cột chỉ của sổ này (sau bộ chung); rỗng là sổ không có cột riêng.
        const names = list => (list ?? []).map(item => ctx.feeTypeName(item?.fee_type_id ?? item)).join(', ') || 'không có';
        return `Cột riêng: ${names(event.before?.fee_columns)} → ${names(event.after?.fee_columns)}`;
      }
      const after = event.after?.targets ?? [], parts = after.slice(0, FEE_SHOWN).map((target, index) => feePart(event, index));
      const count = event.after?.batch_count ?? after.length;
      const gone = after.flatMap((target, index) => feeGone(event, target, event.before?.targets?.[index] ?? {}));
      if (gone.length > 1) {
        const head = `${gone.length} khoản ở ${count} chuyến, tổng ${feeTotalText(gone)}`;
        return after.length > FEE_SHOWN ? head : `${head} · ${parts.join(' · ')}`;
      }
      return `${count > 1 ? `${count} chuyến · ` : ''}${parts.join(' · ')}${after.length > FEE_SHOWN ? ` · và ${after.length - FEE_SHOWN} chuyến khác` : ''}`;
    }
    const reviewReasonText = { BASELINE_CODE_MATCH: 'Trùng mã với dòng sổ gốc', BASELINE_DATE_WINDOW: 'Cùng container, lệch ngày ≤3 ngày với dòng sổ gốc',
      BASELINE_UNDATED_MONTH: 'Cùng container, cùng tháng với dòng sổ gốc không có ngày',
      WEB_DUPLICATE: 'Trùng chuyến đã nhập trên web', BATCH_DUPLICATE: 'Trùng trong cùng lô dán' };
    const fieldLabels = { container: 'Container', carrier: 'Hãng tàu', shipper: 'Shipper', event_date: 'Ngày chuyến', origin: 'Nơi đi',
      destination: 'Nơi đến', booking: 'Số booking', unit_price_vnd: 'Đơn giá', other_fee_vnd: 'Phụ phí', domestic_vnd: 'Nội địa', vat_vnd: 'VAT' };
    const cellText = (field, value) => value === null || value === undefined || value === '' ? CongNoFormat.BLANK
      : field === 'event_date' ? dateText(value) : field.endsWith('_vnd') ? fmt(value) : String(value);
    // Một ô trước → sau, kèm chuyển tháng và số tính của dòng sổ gốc nếu đổi.
    function describeCellEvent(event) {
      const legacy = event.kind.startsWith('legacy');
      const before = (legacy ? event.before?.legacy : event.before?.trip) ?? {};
      const after = (legacy ? event.after?.legacy : event.after?.trip) ?? {};
      // Sự kiện sửa ô chuyến web chỉ mang id: lấy container từ sổ đang xem (chuyến đã xóa có ảnh đủ ở `before`).
      const known = legacy ? null : (ctx.snapshot?.trips ?? []).find(row => String(row.id) === String(before.id ?? after.id));
      const paid = before.kind === 'receipt';
      const who = `${paid ? 'Khoản thu sổ gốc' : legacy ? 'Dòng sổ gốc' : 'Chuyến'} ${before.container || after.container || known?.container || CongNoFormat.BLANK}`;
      if (event.kind.endsWith('_delete')) {
        const amount = legacy ? before.counted_vnd : before.amount_vnd;
        if (paid) return `${who} · tháng ${monthLabel(monthKey(before.month ?? before.debt_month))} · Số đã trừ nợ: ${fmt(amount)}`;
        return `${who} · ${cellText('event_date', before.event_date)} · tháng ${monthLabel(monthKey(before.month ?? before.debt_month))} · ${legacy ? 'Số đang tính' : 'Thành tiền'}: ${fmt(amount)}`;
      }
      const field = after.field ?? before.field;
      // NGAY-THU-GOC-01: khoản thu sổ gốc chỉ sửa được ngày thu; nhận ra khoản bằng số tiền, vì khối phiếu thu không hiện container.
      if (paid) return `Khoản thu sổ gốc ${fmt(before.counted_vnd)} · Ngày thu: ${cellText(field, before.value)} → ${cellText(field, after.value)}`;
      const label = field === 'cell_note' ? `Ghi chú ô ${noteField(after.cell ?? before.cell, feeTypeName)}` : fieldLabels[field] ?? 'Ô';   // GHI-CHU-CHUYEN-01
      const said = side => field === 'vat_vnd' && side.vat_skip ? 'Không VAT' : cellText(field, side.value);   // VAT-MOT-CHUYEN-01
      const parts = [`${who} · ${label}: ${said(before)} → ${said(after)}`];
      if (field === 'vat_vnd' && before.amount_vnd !== after.amount_vnd) parts.push(`Thành tiền: ${fmt(before.amount_vnd)} → ${fmt(after.amount_vnd)}`);
      const from = legacy ? before.month : event.after?.moved_from_month, to = legacy ? after.month : event.after?.moved_to_month;
      if (from && to && monthKey(from) !== monthKey(to)) parts.push(`Chuyển tháng ${monthLabel(monthKey(from))} → ${monthLabel(monthKey(to))}`);
      if (legacy && before.counted_vnd !== after.counted_vnd) parts.push(`Số tính: ${fmt(before.counted_vnd)} → ${fmt(after.counted_vnd)}`);
      if (event.after?.review_reason) parts.push(`CHỜ KIỂM: ${reviewReasonText[event.after.review_reason] ?? 'Nghi trùng'}`);
      return parts.join(' · ');
    }
    // Phiếu thu: "PH-012: 200.000.000 đ ngày 15/10/2026 · Thu tiền (trừ T8 1.000.000 · T9 199.000.000)".
    function receiptText(event) {
      const after = event.after ?? {};
      const head = [after.pid, `${fmt(after.amount_vnd)} đ ngày ${day(after.date)}`].filter(Boolean).join(': ');
      if (counterparty(event) != null) return `${head} · sổ bên kia ${counterparty(event)}`;
      const alloc = allocText(after.allocations, String(after.date ?? '').slice(0, 4));
      return `${head}${after.method ? ` · ${CongNoFormat.methodLabel(after.method)}` : ''}${after.reference ? ` · ghi chú ${CongNoFormat.receiptNote(after.reference, after.date).label}` : ''}${alloc ? ` (${alloc})` : ''}`;
    }
    // Lịch sử trước SUA-PHIEU-01 không có amount_vnd ở cả hai vế: không nhắc tới số tiền.
    const metaFields = [['amount_vnd', 'số tiền', value => `${fmt(value)} đ`], ['date', 'ngày', day], ['method', 'hình thức', CongNoFormat.methodLabel], ['reference', 'ghi chú', value => CongNoFormat.receiptNote(value).label || CongNoFormat.BLANK]];
    function receiptEditText(event) {
      const before = event.before ?? {}, after = event.after ?? {};
      const show = (value, format) => value === null || value === undefined || value === '' ? CongNoFormat.BLANK : format(value);
      const changes = metaFields.filter(([field]) => Object.hasOwn(after, field) && (before[field] ?? '') !== (after[field] ?? ''))
        .map(([field, word, format]) => `${word} ${show(before[field], format)} → ${show(after[field], format)}`);
      return `${after.pid ?? before.pid ?? ''}: ${changes.join(' · ') || 'không đổi'}`;
    }
    function priceText(event) {
      const before = event.before?.price ?? {}, after = event.after?.price ?? {};
      const name = containerOf(after.trip_id ?? before.trip_id);
      const parts = [['unit_price_vnd', 'Đơn giá'], ['other_fee_vnd', 'Phụ phí']].filter(([field]) => (before[field] ?? null) !== (after[field] ?? null))
        .map(([field, label]) => `${label}: ${fmt(before[field])} → ${fmt(after[field])}`);
      return `${name ? `Chuyến ${name} · ` : ''}${parts.join(' · ') || `Đơn giá: ${fmt(after.unit_price_vnd)}`}`;
    }
    function pasteText(event) {
      const trips = Array.isArray(event.after?.trips) ? event.after.trips : [];
      const items = trips.slice(0, 5).map(trip => `${trip.container || 'phí lẻ'} (${trip.event_date ? dateText(trip.event_date) : trip.date || 'không ngày'}`
        + `${trip.unitPriceVnd ? `, ${fmt(trip.unitPriceVnd)}` : ''})`);
      const review = trips.filter(trip => trip.status === 'pending_review').length;
      return `${trips.length} chuyến: ${items.join(' · ')}${trips.length > 5 ? ` · và ${trips.length - 5} chuyến khác` : ''}${review ? ` · ${review} chuyến chờ kiểm` : ''}`;
    }
    function adjustTripText(event) {
      const before = event.before ?? {}, after = event.after ?? {};
      const field = after.field ?? before.field;
      const fieldLabel = field === 'unit_price_vnd' ? 'Đơn giá' : field === 'other_fee_vnd' ? 'Phụ phí' : null;
      const parts = [`Chuyến ${containerOf(before.trip ?? after.trip_id) || CongNoFormat.BLANK}`];
      if (fieldLabel) parts.push(`${fieldLabel}: ${fmt(before.new_value_vnd)} → ${fmt(after.new_value_vnd)}`);
      parts.push(`Thành tiền: ${fmt(before.amount_vnd ?? after.old_amount_vnd)} → ${fmt(after.new_amount_vnd)}`, `Điều chỉnh: ${signed(after.delta_vnd)}`);
      return parts.join(' · ');
    }
    // VAT-SO-03: "T1 – T3/2026: Không → 8% đơn giá, Neo; từ T1/2027: 8% cả chuyến → 10% cả chuyến".
    function vatName(set) {
      const names = (set.except ?? []).map(id => ctx.feeTypeName(Number(id))).join(', ');
      const base = set.price && set.other ? 'cả chuyến' : set.price ? 'đơn giá' : set.other ? 'phụ phí' : '';
      if (!base && !names) return set.rate_pct === 10 ? 'Không (mức 10%)' : 'Không';
      return `${set.rate_pct}% ${base}${!names ? '' : set.other ? ` trừ ${names}` : `${base && ', '}${names}`}`;
    }
    function vatChange(before, after) {
      const spans = [];   // các khoảng liền nhau đổi giống nhau thì gộp một câu
      for (const range of after) {
        const text = `${vatName(before.find(old => old.from === range.from) ?? {})} → ${vatName(range)}`, last = spans.at(-1);
        const follows = last?.to && new Date(Date.UTC(Number(last.to.slice(0, 4)), Number(last.to.slice(5, 7)), 1)).toISOString().slice(0, 7) === range.from.slice(0, 7);
        if (follows && last.text === text) last.to = range.to;
        else spans.push({ from: range.from, to: range.to, text });
      }
      const short = month => `T${Number(month.slice(5, 7))}`, full = month => `${short(month)}/${month.slice(0, 4)}`;
      return spans.map(({ from, to, text }) => `${!to ? `từ ${full(from)}` : from.slice(0, 7) === to.slice(0, 7) ? full(from)
        : `${from.slice(0, 4) === to.slice(0, 4) ? short(from) : full(from)} – ${full(to)}`}: ${text}`).join('; ');
    }
    // Câu đi sau tên thao tác; thao tác lạ không có câu (không lộ mã hay khóa JSON).
    function describeEvent(event) {
      const before = event.before ?? {}, after = event.after ?? {};
      if (event.kind === 'customer_attr' && after.vat) {
        if (Array.isArray(after.vat.ranges)) return vatChange(before.vat?.ranges ?? [], after.vat.ranges);
        const name = base => ({ none: 'Không', price: 'Trên đơn giá', row: 'Trên cả chuyến' })[base] ?? '—';   // sự kiện trước VAT-SO-03
        return `${name(before.vat?.base)} → ${name(after.vat.base)} · từ tháng ${monthLabel(monthKey(after.vat.from_month))}`;
      }
      if (event.kind === 'customer_attr' && after.commodity_name) return `Mặt hàng: ${after.commodity_name} · nợ không đổi`;
      if (event.kind === 'customer_attr' && after.transport_mode) return `Cảng/bộ: ${{ CANG: 'Cảng', BO: 'Bộ' }[after.transport_mode] ?? '—'} · nợ không đổi`;
      if (event.kind === 'customer_attr' && after.booking_name_added) return `thêm ${after.booking_name_added} · nợ không đổi`;
      if (event.kind === 'customer_attr' && after.booking_name_removed) return `bỏ ${after.booking_name_removed} · nợ không đổi`;
      if (event.kind === 'sheet_conflict_resolved') {
        if (after.field === 'task_assignment') return `Chọn sổ nhận chuyến · chưa giá, nợ không đổi`;
        if (after.field === 'task_price') return after.decision === 'use_sheet'
          ? `Lấy giá Sheet: đơn giá ${fmt(before.value?.unit_price_vnd)} → ${fmt(after.target_value?.unit_price_vnd)}, phụ phí ${fmt(before.value?.other_fee_vnd)} → ${fmt(after.target_value?.other_fee_vnd)}`
          : `Giữ giá web: đơn giá ${fmt(after.target_value?.unit_price_vnd)}, phụ phí ${fmt(after.target_value?.other_fee_vnd)} · nợ không đổi`;
        if (after.field === 'task_removed') return `Giữ chuyến ${after.target_value?.container || ''} · nợ không đổi`;
        if (after.field === 'task_ps') return `Phụ phí PS: trả lời hết báo, giữ phụ phí web ${fmt(after.target_value?.other_fee_vnd)} · nợ không đổi`;

        if (after.field === 'task_source') return `Bỏ qua một dòng Sheet${{ price: ' (giá)', ps: ' (phụ phí)', trip: ' (chuyến)' }[after.target_value?.scope] ?? ''} · nợ không đổi`;
        // LS-01 (audit 17/12/2026): nói rõ ô nào; giữ web mà giá trị như cũ thì ghi một lần, không vẽ mũi tên giữa hai giá trị giống nhau.
        const label = fieldLabels[after.field] ?? 'Ô', was = cellText(after.field, before.value), now = cellText(after.field, after.target_value);
        if (after.decision !== 'use_sheet' && was === now) return `${label}: giữ giá trị web ${now} · không đổi`;
        const moved = after.moved_to_month ? ` · Chuyển tháng ${monthLabel(monthKey(after.moved_from_month))} → ${monthLabel(monthKey(after.moved_to_month))}` : '';   // THEO-BOOKING-01
        const along = after.moved_vnd != null ? ` · ${fmt(after.moved_vnd)} đ đi theo` : '';   // bản 26/12/2026: chuyến có tiền cũng sang tháng
        return `${label}: ${was} → ${now}${moved}${along} · ${after.decision === 'use_sheet' ? 'Lấy Sheet' : 'Giữ web'}`;
      }
      // BANG-GIA-01: sửa bảng giá ghi cả bảng trước → sau; áp giá ghi từng chuyến {container, unit_price_vnd} trước → sau.
      if (event.kind === 'price_table_edit') {
        const size = table => `${(table?.periods ?? []).length} đợt, ${(table?.locations ?? []).length} kho, ${(table?.tt_shippers ?? []).length} shipper TT`;
        return `Bảng giá: ${size(before.price_table)} → ${size(after.price_table)}`;
      }
      if (event.kind === 'price_table_apply') {
        const old = before.trips ?? [], trips = after.trips ?? [];
        const parts = trips.slice(0, 5).map((trip, index) => `${trip.container || `#${trip.trip_id}`}: ${fmt(old[index]?.unit_price_vnd)} → ${fmt(trip.unit_price_vnd)}`);
        return `${trips.length} chuyến · ${parts.join(' · ')}${trips.length > 5 ? ` · và ${trips.length - 5} chuyến khác` : ''}`;
      }
      // CHUNG-TU-01: ảnh không đổi tiền, chỉ ghi phiếu nào (lý do gỡ ở dòng lý do).
      if (event.kind === 'receipt_image' || event.kind === 'receipt_image_remove') return `phiếu ${after.image?.pid ?? CongNoFormat.BLANK}`;
      if (event.kind === 'adjust_month_delete') {
        const old = before.adjustment ?? {};
        return `${monthLabel(monthKey(old.month))}: ${fmt(old.amount_vnd)}${old.note ? ` (${old.note})` : ''} → 0`;
      }
      if (FEE_KINDS.includes(event.kind)) return describeFeeEvent(event);
      if (event.kind === 'month_lock') return monthLabel(monthKey(after.month));
      if (event.kind === 'trip_review') return `chuyến ${after.container || CongNoFormat.BLANK}: ${after.status === 'confirmed' ? 'tính vào sổ' : 'loại, không tính'}`;
      if (['trip_edit', 'trip_delete', 'legacy_edit', 'legacy_delete'].includes(event.kind)) return describeCellEvent(event);
      if (event.kind === 'receipt') return receiptText(event);
      if (event.kind === 'receipt_edit') return receiptEditText(event);
      if (event.kind === 'void') return [before.pid ?? after.pid, before.amount_vnd == null ? '' : `${fmt(before.amount_vnd)} đ`].filter(Boolean).join(': ');
      if (event.kind === 'reallocation') {
        const id = after.receipt ?? before.receipt, year = String(receiptOf(id)?.date ?? '').slice(0, 4);
        return `phiếu ${receiptOf(id)?.pid ?? `#${id ?? CongNoFormat.BLANK}`}: ${allocText(before.allocations, year) || 'chưa trừ'} → ${allocText(after.allocations, year) || 'chưa trừ'}`;
      }
      if (event.kind === 'import') return `${after.openings ?? 0} kỳ số dư đầu, ${after.legacy ?? 0} dòng sổ gốc`;
      if (event.kind === 'adjust_month') return `${monthLabel(monthKey(after.month))}: ${signed(after.amount_vnd)}`;
      if (event.kind === 'adjust_trip') return adjustTripText(event);
      if (event.kind === 'price_edit') return priceText(event);
      if (event.kind === 'paste') return pasteText(event);
      return '';
    }
    // Ghi chú hoặc lý do người làm gõ; không có thì không hiện dòng nào.
    function noteOf(event) {
      const after = event.after ?? {};
      if (event.kind === 'void' && after.void_reason) return `Lý do hủy: ${after.void_reason}`;
      if (event.kind === 'trip_review' && after.review_reason) return `Lý do: ${after.review_reason}`;
      if (event.kind === 'receipt_image_remove' && after.image?.reason) return `Lý do gỡ: ${after.image.reason}`;
      const tripNotes = Array.isArray(after.trips) ? after.trips.map(trip => trip?.note).filter(Boolean).join('; ') : '';
      const note = after.note || tripNotes || event.before?.note;
      return note ? `Ghi chú: ${note}` : '';
    }
    function eventTime(value) {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return 'Chưa rõ thời điểm';
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
      const part = name => parts.find(item => item.type === name).value;
      return `${part('day')}/${part('month')}/${part('year')} ${part('hour')}:${part('minute')}`;
    }
    // PRESENCE-01: tên ngắn server gắn; sổ đọc từ bản API cũ chưa có `actor_name` thì lấy phần trước @ như server.
    const actorName = event => String(event.actor_name || String(event.actor ?? '').split('@')[0] || 'Chưa rõ người làm').slice(0, 40);
    return { eventLabels, labelOf, GROUPS, groupOf, describeEvent, restOf, noteOf, eventTime, actorName, reviewReasonText };
  }
  // Danh sách mở ra của restOf, chung cho khung Lịch sử của sổ và trang Lịch sử ghi sổ; không có gì thì chuỗi rỗng.
  const restHtml = (rest, escape) => rest.length
    ? `<details class="cn-rest"><summary>Xem ${rest.length} chuyến</summary><ul>${rest.map(line => `<li>${escape(line)}</li>`).join('')}</ul></details>` : '';
  return { create, noteField, restHtml };
})();
