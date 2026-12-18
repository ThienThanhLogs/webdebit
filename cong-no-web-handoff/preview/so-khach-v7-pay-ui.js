/* Sổ khách V7 bản live — danh sách phiếu thu bên phải của mỗi tháng (SO-GON-02, phương án A 29/10/2026): khoản thu Sheet
 * (thứ tự Sheet), phiếu web, phiếu đã hủy gom cuối. Ghi phiếu mới ở khung "Ghi phiếu thu" (so-khach-v7-entry-ui.js, SO-GON-04),
 * không còn khung nhập ở từng tháng. Tách từ renderSnapshot của so-khach-v7-ui.js (31/10/2026). Số tiền lấy nguyên từ GET,
 * chỉ định dạng (ARCH-03). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).pay = ctx => {
  'use strict';
  const { root, escape, fmt, cell, num, dateText, monthKey, monthLabel, redraw, rowMore } = ctx;
  const { sheetDate, receiptNote } = CongNoFormat;
  // Tháng (yyyy-mm) đang mở danh sách phiếu đã hủy; chỉ sống trong tab.
  const openVoided = new Set();
  const offsetAttrs = receipt => receipt.offset_pair_id == null ? ''
    : ` data-pair="${escape(receipt.offset_pair_id)}" data-other="${escape(receipt.counterparty_customer_id)}"`
      + ` data-other-name="${escape(receipt.counterparty_name)}"`;
  const offsetLink = receipt => receipt.offset_pair_id == null || receipt.voided_by_event != null ? ''
    : `<a class="offset-link" href="/so-khach-v7-live.html?customer=${encodeURIComponent(receipt.counterparty_customer_id)}">`
      + `${receipt.outgoing ? 'sang' : 'từ'} ${escape(receipt.counterparty_name)}</a>`;
  // Phiếu có tham chiếu: chữ đọc được (receiptNote), không có mã máy, bấm để sửa. Chưa có: ô ẩn, mở bằng "Thêm ghi chú" trong
  // nút ⋯ của phiếu (NUT-XOA-DONG-02) — không còn nút chỉ hiện khi rê chuột.
  const referenceInline = receipt => {
    const voided = receipt.voided_by_event != null;
    const { label } = receiptNote(receipt.reference, receipt.date);
    return label
      ? `<small class="receipt receipt-edit receipt-ref${voided ? ' voided' : ''}" data-pid="${escape(receipt.pid)}" data-field="reference" `
        + `tabindex="${voided ? '-1' : '0'}" role="button" aria-label="Sửa ghi chú ${escape(receipt.pid)}">${escape(label)}</small>`
      : `<small class="receipt receipt-edit receipt-ref empty" data-pid="${escape(receipt.pid)}" data-field="reference" tabindex="-1" `
        + `aria-label="Thêm ghi chú ${escape(receipt.pid)}"></small>`;
  };
  // DA-THU-01: phiếu nằm ở tháng của ngày thu, đủ số tiền một lần (như Sheet); phần trừ nợ từng tháng chỉ ghi chữ nhỏ,
  // ở cột "Trừ nợ vào tháng". SO-GON-08 (25): các cặp "T9/2025 số tiền" nằm ngang, cặp nào cũng cùng bề ngang nên thẳng cột giữa
  // các phiếu. Chữ "Trừ nợ" đã ở tiêu đề cột, chỉ điện thoại (không có tiêu đề cột) mới hiện trước cặp đầu.
  const allocationInline = (receipt, key) => {
    const lines = receipt.voided_by_event == null ? receipt.lines ?? [] : [];
    // Phiếu trừ đúng nợ tháng của mình: dưới tiêu đề cột mà để trống thì trông như thiếu số liệu, nên vẫn ghi (điện thoại ẩn).
    const own = lines.every(line => monthKey(line.month) === key);
    if (!lines.length || (own && (receipt.outgoing || lines.every(line => line.kind === 'advance')))) return '';
    const part = line => `<span class="alloc-line"><span>${line.kind === 'advance' ? 'Ứng trước' : `T${escape(monthLabel(monthKey(line.month)))}`}</span>`
      + ` <span class="alloc-sum">${fmt(line.amount_vnd)}</span></span>`;
    const label = lines.some(line => line.kind !== 'advance') ? '<span class="alloc-label">Trừ nợ</span> ' : '';
    return `<small class="receipt-allocation${own ? ' own-month' : ''}">${label}<span class="alloc-lines">${lines.map(part).join(' ')}</span></small>`;
  };
  // SO-GON-08 (25): hình thức là nhãn nhỏ. Mục 30: chữ trên nhãn viết thường, ô sửa hình thức chọn sẵn theo giá trị của phiếu, không theo chữ này.
  const tag = text => `<span class="pay-tag cn-tag">${escape(text)}</span>`;
  // Ghi chú một dòng, dài quá thì "…"; title ghi đủ chữ. Cấn trừ: tên sổ bên kia (bấm sang sổ đó) đứng đầu ghi chú.
  const noteCell = (html, text) => `<td class="pay pay-reference"><div class="pay-note"${text ? ` title="${escape(text)}"` : ''}>${html}</div></td>`;
  const receiptNoteCell = receipt => {
    const link = offsetLink(receipt);
    const side = link ? `${receipt.outgoing ? 'sang' : 'từ'} ${receipt.counterparty_name}` : '';
    const label = receipt.outgoing ? '' : receiptNote(receipt.reference, receipt.date).label;
    return noteCell(`${link}${link && label ? ' · ' : ''}${receipt.outgoing ? '' : referenceInline(receipt)}`, [side, label].filter(Boolean).join(' · '));
  };
  const methodText = (receipt, voided, plain) => CongNoFormat.methodLabel(voided ? 'ĐÃ HỦY' : receipt.line.kind === 'advance' ? 'ỨNG TRƯỚC' : plain);
  const toolsCell = html => `<td class="pay pay-act"><div class="pay-tools">${html}</div></td>`;
  function payCells(receipt, key) {
    const voided = receipt.voided_by_event != null;
    const tab = voided ? '-1' : '0';
    const dateCell = `<td class="pay pay-start receipt receipt-edit${voided ? ' voided' : ''}" data-pid="${escape(receipt.pid)}" data-field="date"`
      + `${offsetAttrs(receipt)} tabindex="${tab}">${escape(dateText(receipt.date))}</td>`;
    const methodCell = receipt.offset_pair_id != null
      ? `<td class="pay pay-method offset-method${voided ? ' voided-method' : ''}">${tag(methodText(receipt, voided, 'CẤN TRỪ'))}</td>`
      : `<td class="pay pay-method receipt receipt-edit${voided ? ' voided-method' : ''}" data-pid="${escape(receipt.pid)}" data-field="method" tabindex="${tab}">`
        + `${tag(methodText(receipt, voided, receipt.method))}</td>`;
    const amountCell = `<td class="pay num pay-amount${voided ? ' voided' : ''}">`
      + `<span class="receipt-sum">${fmt(receipt.line.amount_vnd)}</span></td>`;
    // Cột thao tác: kẹp giấy (ảnh chứng từ) rồi ⋯. NUT-XOA-DONG-02: nút ⋯ ở cột cuối, luôn hiện: Thêm ghi chú, ảnh chứng từ, Hủy phiếu… (hoặc Hủy cấn trừ…).
    const what = `${receipt.offset_pair_id != null ? 'khoản cấn trừ' : 'phiếu'} ${receipt.pid}`;
    const more = voided ? '' : rowMore('receipt', receipt.pid, what, { attrs: ` data-pid="${escape(receipt.pid)}"${offsetAttrs(receipt)}` });
    return dateCell + methodCell + amountCell + receiptNoteCell(receipt)
      + `<td class="pay pay-allocation">${allocationInline(receipt, key)}</td>` + toolsCell(`${ctx.imageClip?.(receipt) ?? ''}${more}`);
  }
  // Khoản thu Sheet (dòng sổ gốc): ngày, ghi chú, số tiền. Ô ngày trên Sheet hay gõ lẫn chữ ("16/9/2026 tt", "đã tt"): ngày vào cột ngày,
  // chữ vào cột ghi chú; không đọc được ngày thì cột ngày ghi "không ghi ngày". Hình thức thu không suy từ ghi chú (V7-MIG còn mở): cột
  // hình thức ghi "Sổ gốc"; ghi chú chỉ hiện khi không lặp lại ô ngày. XOA-THU-GOC-01: xóa hẳn được bằng nút ⋯ ở cột
  // cuối như phiếu web (NUT-XOA-DONG-02).
  // Ngày thu nằm ngoài tháng đang xem là chuyện thường của sổ gốc (khách trả tháng 10 cho khối tháng 6), nhưng đứng một mình thì đọc
  // như xếp nhầm tháng: ghi rõ kỳ ghi sổ, khác với cột "Trừ nợ vào tháng" là của phiếu web (soát UX 17/12/2026 mục 3).
  // Ô Sheet kiểu ngày mà ngoài tháng thì còn một nghi ngờ nữa: người gõ ngày/tháng, Sheet hiểu tháng/ngày. Chỉ nêu cách đọc kia để
  // người kiểm với chứng từ; trang không tự đảo, số dư không phụ thuộc ngày này.
  function legacyPeriod(receipt, day, serial) {
    const [, dd, mm, year] = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(day) ?? [];
    const key = monthKey(receipt.month);
    if (!dd || !key || `${year}-${mm}` === key) return { html: '', tip: '' };
    const swapped = serial && Number(dd) <= 12 && dd !== mm ? `${mm}/${dd}/${year}` : '';
    const tip = `Sổ gốc ghi khoản này ở khối tháng ${monthLabel(key)} nên tiền trừ vào tháng đó`
      + (swapped ? `. Ô ngày trên Sheet có thể bị hiểu đảo ngày và tháng (${swapped}): kiểm với chứng từ` : '');
    return { tip, html: `<span class="pay-period">kỳ ghi sổ T${escape(monthLabel(key))}</span>${swapped ? ` <span class="pay-swap">ngày có thể là ${swapped}?</span>` : ''}` };
  }
  function legacyPayRow(receipt) {
    const r = receipt.d;
    const read = sheetDate(r.raw_date);
    const source = r.date ? dateText(r.date) : read.day;
    // NGAY-THU-GOC-01: máy chủ chỉ gửi current.event_date khi ngày thu đã sửa trên web; ngày của ô sổ gốc còn trong lời nhắc của ô.
    const fixed = receipt.current?.event_date ? dateText(receipt.current.event_date) : '';
    const day = fixed || source;
    const note = sheetDate(r.note);
    const noteText = [read.rest, r.note && r.note !== r.raw_date && (note.day !== source || note.rest) ? r.note : ''].filter(Boolean).join(' · ');
    const deleteCell = toolsCell(rowMore('legacy', receipt.id, `khoản thu sổ gốc ${fmt(receipt.source_total_vnd)}`));
    // SK-N9 (audit 25/11/2026): ô trống ghi rõ thay hai dấu "–" không tên.
    const dayCell = fixed ? `<td class="pay pay-start" title="Ngày thu đã sửa trên web. Sổ gốc ghi: ${escape(source || 'không ghi ngày')}">${escape(day)}</td>`
      : day ? cell(day, 'pay pay-start')
      : '<td class="pay pay-start pay-unset" title="Sổ gốc không ghi ngày thu">không ghi ngày</td>';
    const methodCell = '<td class="pay pay-unset" title="Khoản thu chép từ sổ gốc; sổ gốc không ghi hình thức thu"><span class="pay-tag cn-tag">Sổ gốc</span></td>';
    const period = legacyPeriod(receipt, day, !fixed && !r.date && read.serial);
    return `<tr class="pay-row legacy-pay" data-legacy-pay="g${receipt.id}">${dayCell}${methodCell}${num(fmt(receipt.source_total_vnd), 'pay pay-amount')}${noteCell([noteText && `<span>${escape(noteText)}</span>`, period.html].filter(Boolean).join(' · '), [noteText, period.tip].filter(Boolean).join(' · '))}${cell('', 'pay pay-allocation')}${deleteCell}</tr>`;
  }
  // Audit P0 29/10/2026: phiếu đã hủy không chiếm chỗ phiếu thật — gom một dòng mờ, bấm Xem mới hiện từng phiếu.
  function voidRows(key, voided) {
    if (!voided.length) return '';
    const open = openVoided.has(key);
    const trace = row => `<tr class="void-trace"><td colspan="6"><s>${fmt(row.line.amount_vnd)}</s> · `
      + [escape(dateText(row.date)), row.outgoing ? '' : `hủy ${escape(dateText(row.voided_on))}`, escape(row.void_reason)].filter(Boolean).join(' · ')
      + `${ctx.imageClip?.(row) ?? ''}</td></tr>`;
    return `<tr class="void-summary"><td colspan="6">${voided.length} phiếu đã hủy, không tính tiền <button type="button" class="void-toggle" `
      + `data-month="${escape(key)}" aria-expanded="${open}">${open ? 'Ẩn' : 'Xem'}</button></td></tr>`
      + (open ? voided.map(trace).join('') : '');
  }
  // Các hàng của danh sách phiếu tháng `key`: legacy là cặp dòng sổ gốc của tháng (so-khach-v7-month-ui.js),
  // receipts là phiếu web và khoản cấn trừ đi đã gắn `line`.
  function payRows(key, { legacy, receipts }) {
    const kept = receipts.filter(row => row.voided_by_event == null);
    const voided = voidRows(key, receipts.filter(row => row.voided_by_event != null));
    return legacy.map(line => line.receipt ? legacyPayRow(line.receipt) : '').join('')
      + kept.map(receipt => `<tr class="pay-row">${payCells(receipt, key)}</tr>`).join('') + voided;
  }
  root.addEventListener('click', event => {
    const toggle = event.target.closest('.void-toggle');
    if (!toggle) return;
    if (!openVoided.delete(toggle.dataset.month)) openVoided.add(toggle.dataset.month);
    redraw();
    if (typeof CSS !== 'undefined') root.querySelector(`.void-toggle[data-month="${CSS.escape(toggle.dataset.month)}"]`)?.focus();
  });
  Object.assign(ctx, { payRows });
};
