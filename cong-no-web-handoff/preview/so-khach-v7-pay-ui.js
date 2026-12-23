/* Sổ khách V7 bản live — khối phiếu thu của tháng đang xem (SO-KHACH-MOT-TO-01 (4)): mỗi phiếu một dòng gồm ngày, hình thức, số tiền,
 * ghi chú, ảnh, ⋯; khoản thu sổ gốc trước (thứ tự Sheet) rồi phiếu web. Rộng thì xếp hai, ba cột. Gọn sẵn còn các phiếu mới nhất để bảng
 * chuyến không nhảy chỗ khi đổi tháng, "Xem cả n phiếu" mở đủ; phiếu đã hủy nằm sau nút "n phiếu đã hủy". Ghi phiếu mới ở khung
 * "Ghi phiếu thu" (so-khach-v7-entry-ui.js, SO-GON-04). Số tiền lấy nguyên từ GET, chỉ định dạng (ARCH-03).
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).pay = ctx => {
  'use strict';
  const { root, escape, fmt, num, dateText, dayHtml, monthKey, monthLabel, redraw, rowMore } = ctx;
  const { sheetDate, receiptNote } = CongNoFormat;
  // Tháng (yyyy-mm) đang mở danh sách phiếu đã hủy; chỉ sống trong tab.
  const openVoided = new Set();
  const offsetAttrs = receipt => receipt.offset_pair_id == null ? ''
    : ` data-pair="${escape(receipt.offset_pair_id)}" data-other="${escape(receipt.counterparty_customer_id)}"`
      + ` data-other-name="${escape(receipt.counterparty_name)}"`;
  const offsetLink = receipt => receipt.offset_pair_id == null ? ''
    : `<a class="offset-link" href="/so-khach-v7-live.html?customer=${encodeURIComponent(receipt.counterparty_customer_id)}">`
      + `${receipt.outgoing ? 'sang' : 'từ'} ${escape(receipt.counterparty_name)}</a>`;
  // Phiếu có tham chiếu: chữ đọc được (receiptNote), không có mã máy, bấm để sửa. Chưa có: ô ẩn, mở bằng "Thêm ghi chú" trong
  // nút ⋯ của phiếu (NUT-XOA-DONG-02) — không còn nút chỉ hiện khi rê chuột.
  const referenceInline = receipt => {
    const { label } = receiptNote(receipt.reference, receipt.date);
    return label
      ? `<small class="receipt receipt-edit receipt-ref" data-pid="${escape(receipt.pid)}" data-field="reference" `
        + `tabindex="0" role="button" aria-label="Sửa ghi chú ${escape(receipt.pid)}">${escape(label)}</small>`
      : `<small class="receipt receipt-edit receipt-ref empty" data-pid="${escape(receipt.pid)}" data-field="reference" tabindex="-1" `
        + `aria-label="Thêm ghi chú ${escape(receipt.pid)}"></small>`;
  };
  // DA-THU-01: phiếu nằm ở tháng của ngày thu, đủ số tiền một lần (như Sheet). Phần trừ nợ từng tháng không có cột riêng: phiếu trả nợ tháng
  // khác hoặc còn dư thành ứng trước thì lời nhắc của số tiền ghi đủ; phiếu trả đúng tháng của mình thì không có gì để nói thêm.
  function paidTip(receipt, key) {
    const lines = receipt.lines ?? [];
    const debts = lines.filter(line => line.kind !== 'advance');
    if (!lines.length || (lines.every(line => monthKey(line.month) === key) && (!debts.length || debts.length === lines.length))) return '';
    return [...(debts.length ? ['Trừ nợ vào tháng'] : []),
      ...lines.map(line => `${line.kind === 'advance' ? 'Ứng trước' : `T${monthLabel(monthKey(line.month))}`}: ${fmt(line.amount_vnd)}`)].join('\n');
  }
  // Ghi chú một dòng, dài quá thì "…"; title ghi đủ chữ. Cấn trừ: tên sổ bên kia (bấm sang sổ đó) đứng đầu ghi chú.
  const noteCell = (html, text) => `<td class="pay pay-reference"><div class="pay-note"${text ? ` title="${escape(text)}"` : ''}>${html}</div></td>`;
  const receiptNoteCell = receipt => {
    const link = offsetLink(receipt);
    const side = link ? `${receipt.outgoing ? 'sang' : 'từ'} ${receipt.counterparty_name}` : '';
    const label = receipt.outgoing ? '' : receiptNote(receipt.reference, receipt.date).label;
    return noteCell(`${link}${link && label ? ' · ' : ''}${receipt.outgoing ? '' : referenceInline(receipt)}`, [side, label].filter(Boolean).join(' · '));
  };
  const methodText = receipt => CongNoFormat.methodLabel(receipt.line.kind === 'advance' ? 'ỨNG TRƯỚC' : receipt.offset_pair_id != null ? 'CẤN TRỪ' : receipt.method);
  const tag = text => `<span class="pay-tag">${escape(text)}</span>`;
  const toolsCell = html => `<td class="pay pay-act"><div class="pay-tools">${html}</div></td>`;
  function payRow(receipt, key) {
    const pid = escape(receipt.pid);
    const dateCell = `<td class="pay pay-start receipt receipt-edit" data-pid="${pid}" data-field="date"${offsetAttrs(receipt)} tabindex="0">${dayHtml(dateText(receipt.date))}</td>`;
    const methodCell = receipt.offset_pair_id != null ? `<td class="pay pay-method offset-method">${tag(methodText(receipt))}</td>`
      : `<td class="pay pay-method receipt receipt-edit" data-pid="${pid}" data-field="method" tabindex="0">${tag(methodText(receipt))}</td>`;
    const tip = paidTip(receipt, key);
    const amountCell = `<td class="pay num pay-amount"><span class="receipt-sum"${tip ? ` tabindex="0" data-tip="${escape(tip)}"` : ''}>${fmt(receipt.line.amount_vnd)}</span></td>`;
    // Cột cuối: kẹp giấy (ảnh chứng từ) rồi ⋯ (NUT-XOA-DONG-02): Đổi hình thức, Thêm ghi chú, Thêm ảnh, Hủy phiếu… (hoặc Hủy cấn trừ…).
    const what = `${receipt.offset_pair_id != null ? 'khoản cấn trừ' : 'phiếu'} ${receipt.pid}`;
    return `<tr class="pay-row">${dateCell}${methodCell}${amountCell}${receiptNoteCell(receipt)}`
      + `${toolsCell(`${ctx.imageClip?.(receipt) ?? ''}${rowMore('receipt', receipt.pid, what, { attrs: ` data-pid="${pid}"${offsetAttrs(receipt)}` })}`)}</tr>`;
  }
  // Khoản thu Sheet (dòng sổ gốc): ngày, ghi chú, số tiền. Ô ngày trên Sheet hay gõ lẫn chữ ("16/9/2026 tt", "đã tt"): ngày vào cột ngày,
  // chữ vào cột ghi chú; không đọc được ngày thì cột ngày ghi "không ghi ngày". Hình thức thu không suy từ ghi chú (V7-MIG còn mở): cột
  // hình thức ghi "Sổ gốc"; ghi chú chỉ hiện khi không lặp lại ô ngày. XOA-THU-GOC-01: xóa hẳn được bằng nút ⋯ ở cột
  // cuối như phiếu web (NUT-XOA-DONG-02).
  // Ngày thu nằm ngoài tháng đang xem là chuyện thường của sổ gốc (khách trả tháng 10 cho khối tháng 6), nhưng đứng một mình thì đọc
  // như xếp nhầm tháng: ghi rõ kỳ ghi sổ (soát UX 17/12/2026 mục 3).
  // Ô Sheet kiểu ngày mà ngoài tháng thì còn một nghi ngờ nữa: người gõ ngày/tháng, Sheet hiểu tháng/ngày. Chỉ nêu cách đọc kia để
  // người kiểm với chứng từ; trang không tự đảo, số dư không phụ thuộc ngày này.
  function legacyPeriod(receipt, day, serial) {
    const [, dd, mm, year] = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(day) ?? [];
    const key = monthKey(receipt.month);
    if (!dd || !key || `${year}-${mm}` === key) return { ask: '', label: '', tip: '' };
    const swapped = serial && Number(dd) <= 12 && dd !== mm ? `${mm}/${dd}/${year}` : '';
    const tip = `Sổ gốc ghi khoản này ở khối tháng ${monthLabel(key)} nên tiền trừ vào tháng đó`
      + (swapped ? `. Ô ngày trên Sheet có thể bị hiểu đảo ngày và tháng (${swapped}): kiểm với chứng từ` : '');
    // Kỳ luôn là tháng đang xem nên không vẽ năm, như ngày trong bảng (SO-KHACH-MOT-TO-01 (7)); năm vẫn nằm trong ô.
    const [month, inYear] = monthLabel(key).split('/');
    return { tip, ask: swapped ? `<span class="pay-swap">có thể là ${dayHtml(swapped)}?</span> ` : '',
      label: `<span class="pay-period">kỳ ghi sổ T${escape(month)}<span class="day-year">/${escape(inYear)}</span></span>` };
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
    const dayCell = fixed ? `<td class="pay pay-start" title="Ngày thu đã sửa trên web. Sổ gốc ghi: ${escape(source || 'không ghi ngày')}">${dayHtml(day)}</td>`
      : day ? `<td class="pay pay-start">${dayHtml(day)}</td>`
      : '<td class="pay pay-start pay-unset" title="Sổ gốc không ghi ngày thu">không ghi ngày</td>';
    const methodCell = '<td class="pay pay-unset" title="Khoản thu chép từ sổ gốc; sổ gốc không ghi hình thức thu"><span class="pay-tag">Sổ gốc</span></td>';
    const period = legacyPeriod(receipt, day, !fixed && !r.date && read.serial);
    // Một dòng chữ, thiếu chỗ thì cắt ở cuối: câu hỏi cần người kiểm đứng đầu, nhãn kỳ đứng cuối vì cột ngày đã cho thấy khác tháng.
    const line = period.ask + [noteText && escape(noteText), period.label].filter(Boolean).join(' · ');
    return `<tr class="pay-row legacy-pay" data-legacy-pay="g${receipt.id}">${dayCell}${methodCell}${num(fmt(receipt.source_total_vnd), 'pay pay-amount')}`
      + `${noteCell(line && `<span>${line}</span>`, [noteText, period.tip].filter(Boolean).join(' · '))}${deleteCell}</tr>`;
  }
  // Audit P0 29/10/2026: phiếu đã hủy không chiếm chỗ phiếu thật, không tính tiền: chỉ còn nút "n phiếu đã hủy", bấm mới hiện từng phiếu.
  const voidRow = row => `<tr class="void-trace"><td><s>${fmt(row.line.amount_vnd)}</s> · `
    + [escape(dateText(row.date)), row.outgoing ? '' : `hủy ${escape(dateText(row.voided_on))}`, escape(row.void_reason)].filter(Boolean).join(' · ')
    + `${ctx.imageClip?.(row) ?? ''}</td></tr>`;

  // Số phiếu hiện sẵn theo bề rộng của khối, [số cột, số phiếu]: điện thoại, một cột, hai cột, ba cột. Hai phiếu trở xuống luôn đứng một cột.
  // CSS chọn cỡ theo bề rộng thật (container query trong so-khach-v7-priority.css); ở đây chỉ đưa số cột --k, số hàng --r của từng cỡ.
  const FIT = { p: [1, 2], a: [1, 3], b: [2, 4], c: [3, 6] };
  const grid = (count, open) => Object.entries(FIT).map(([name, [most, limit]]) => {
    const shown = open ? count : Math.min(count, limit);
    const across = shown > 2 ? Math.min(most, Math.ceil(shown / 2)) : 1;
    return `--k${name}:${across};--r${name}:${Math.max(1, Math.ceil(shown / across))}`;
  }).join(';');
  // Tháng (yyyy-mm) đang mở đủ phiếu; sang tháng khác thì gọn lại.
  let unfolded = null;
  const foldText = (count, open) => (open ? 'Thu gọn' : `Xem cả ${count} phiếu`);

  // Khối phiếu của tháng `key`: legacy là cặp dòng sổ gốc của tháng (so-khach-v7-month-ui.js), receipts là phiếu web và khoản cấn trừ đi đã
  // gắn `line`, `lines`. Nút "+ Ghi phiếu thu" được renderShell đặt vào đầu .pay-foot.
  function payBlock(key, { legacy, receipts }) {
    const old = legacy.flatMap(line => (line.receipt ? [line.receipt] : []));
    const kept = receipts.filter(row => row.voided_by_event == null), voided = receipts.filter(row => row.voided_by_event != null);
    const count = old.length + kept.length, open = unfolded === key, showVoided = openVoided.has(key);
    // Cả tháng đều là "Thu tiền" thì cột hình thức không nói thêm gì: ẩn, đổi hình thức vẫn ở nút ⋯.
    const plain = !old.length && kept.every(row => methodText(row) === 'Thu tiền');
    const over = Object.values(FIT).map(([, limit]) => (count > limit ? ` over-${limit}` : '')).join('');
    return `<div class="pay-block${open ? '' : ' is-folded'}${plain ? ' no-method' : ''}${count < 3 ? ' few' : ''}" data-month="${escape(key)}" data-count="${count}" style="${grid(count, open)}">`
      + `<h3 class="pay-head sr-only">Phiếu thu trong tháng: ${count ? `${count} phiếu` : 'chưa có phiếu'}</h3>`
      + (count ? '' : `<p class="pay-none">Tháng ${Number(key.slice(5))} chưa có phiếu thu</p>`)
      + `<table class="ledger-inner pay-list" aria-label="Phiếu thu tháng ${monthLabel(key)}">`
      + (count ? '<thead class="sr-only"><tr><th scope="col">Ngày thu</th><th scope="col">Hình thức</th><th scope="col">Số tiền</th><th scope="col">Ghi chú</th><th scope="col">Thao tác</th></tr></thead>' : '')
      + `<tbody class="pay-kept">${old.map(legacyPayRow).join('')}${kept.map(row => payRow(row, key)).join('')}</tbody>`
      + `${showVoided && voided.length ? `<tbody class="pay-voided">${voided.map(voidRow).join('')}</tbody>` : ''}</table>`
      + `<div class="pay-foot">${over ? `<button type="button" class="pay-fold${over}" aria-expanded="${open}">${foldText(count, open)}</button>` : ''}`
      + (voided.length ? `<button type="button" class="void-toggle" data-month="${escape(key)}" aria-expanded="${showVoided}" data-tip="${voided.length} phiếu đã hủy, không tính tiền">${voided.length} phiếu đã hủy</button>` : '')
      + '</div></div>';
  }
  function setPays(open) {
    const block = root.querySelector('.pay-block');
    if (!block) return;
    const count = Number(block.dataset.count);
    unfolded = open ? block.dataset.month : null;
    block.classList.toggle('is-folded', !open);
    block.style.cssText = grid(count, open);
    const button = block.querySelector('.pay-fold');
    button?.setAttribute('aria-expanded', String(open));
    if (button) button.textContent = foldText(count, open);
    ctx.markCut();   // phiếu vừa hiện ra chưa được dò chữ bị cắt: lúc vẽ sổ nó đang ẩn
  }
  // Mở đủ phiếu khi phiếu cần tới đang bị gọn; phiếu đã thấy thì để yên cho bảng chuyến khỏi nhảy.
  const openPays = row => { if (!row || !row.getClientRects().length) setPays(true); };
  root.addEventListener('click', event => {
    const fold = event.target.closest('.pay-fold');
    if (fold) { setPays(fold.getAttribute('aria-expanded') !== 'true'); return; }
    const toggle = event.target.closest('.void-toggle');
    if (!toggle) return;
    if (!openVoided.delete(toggle.dataset.month)) openVoided.add(toggle.dataset.month);
    redraw();
    if (typeof CSS !== 'undefined') root.querySelector(`.void-toggle[data-month="${CSS.escape(toggle.dataset.month)}"]`)?.focus();
  });
  Object.assign(ctx, { payBlock, openPays });
};
