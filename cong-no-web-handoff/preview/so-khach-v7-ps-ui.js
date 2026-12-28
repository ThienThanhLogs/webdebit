/* Sổ khách V7 bản live — Tách phụ phí theo bảng PS (specs/v7-phu-phi-tu-ps.md, PR-2; mockup mockups/tach-phu-phi-ps).
 * Server tính chuyến tách được (READY) và chuyến cần xem từ bản chụp CONT_MASTER; trang chỉ hiện và gửi một lệnh
 * cho cả lô. Tách chỉ đổi loại khoản, không đổi tiền. Nạp trước so-khach-v7-ui.js, dùng chung phạm vi qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).ps = ctx => {
  'use strict';
  const { root, model, api, customerId, escape, dateText, monthKey, monthLabel, showNotice, renderSnapshot } = ctx;
  // null | 'confirm' | 'review' | { error }; giữ qua lần vẽ lại. psDone: chuyến vừa tách, tô xanh tới thao tác sau.
  let psView = null;
  let psApproval = null;
  let psDone = new Set();
  let nextJump = 0;
  const rowKey = item => `${item.target_kind}-${item.target_id}`;
  const linesText = lines => escape(model.feeLinesText(lines, ctx.feeTypeName));
  const what = item => `<span class="ps-cont">${escape(item.container ?? '')}</span> · ${escape(dateText(item.date))}`;
  // PS-HOI-01: câu trả lời được bằng nút "không" (chỉ ghi Lịch sử, không đổi tiền); ô PS hoặc phí chuyến trên web đổi thì hỏi lại.
  const ASK = new Set(['WEB_NO_FEE', 'PS_BAD_AMOUNT', 'PS_TYPO', 'TOTAL_DIFF', 'TYPED_CONFLICT', 'NEED_HEALTH', 'NEED_KD', 'PS_SOURCE_ERROR']);
  const HINTS = {
    AMBIGUOUS: 'Container khớp nhiều chuyến nên máy không biết chuyến nào: phân loại tay ở đúng chuyến.',
    FEE_TYPE_MISSING: 'Thêm loại đó trong Cài đặt phụ phí.',
  };
  const groupKey = item => `${item.status}|${item.message}|${JSON.stringify(item.pending_fees ?? [])}`;
  function months(items) {
    const keys = [...new Set(items.map(item => monthKey(item.month)).filter(Boolean))].sort();
    return keys.map(key => `tháng ${monthLabel(key)}`).join(', ');
  }
  function panel(ps) {
    const ready = ps.ready ?? [];
    if (psView === 'confirm' && ready.length) {
      const plan = model.planPsFees(ready);
      const items = ready.map(item => `<li><div class="what">${what(item)} · ${linesText(item.before)}<span class="ps-arrow">→</span>${linesText(item.after)}</div></li>`).join('');
      const same = plan.same
        ? `<span class="ps-same">${plan.fills ? `Tổng còn nợ giữ nguyên: ${plan.fills} chuyến chỉ ghi đủ khoản đã tính sẵn trong Thành tiền.` : `Tổng tiền không đổi: phụ phí ${plan.count} chuyến vẫn là ${CongNoFormat.money(plan.totalVnd, { unit: true })}, tổng còn nợ giữ nguyên.`}</span>`
        : '<p role="alert"><strong>Kế hoạch tách làm đổi tổng tiền nên không tách.</strong> Tải lại sổ.</p>';
      return `<div class="price-panel confirm ps-panel" role="region" aria-label="Xác nhận tách phụ phí theo bảng PS"><p><strong>Tách phụ phí theo bảng PS cho ${plan.count} chuyến ${escape(months(ready))}?</strong></p><ul class="ps-list">${items}</ul>${same}<div class="price-actions"><button type="button" class="ps-write primary" ${plan.same ? '' : 'disabled'}>Tách ${plan.count} chuyến</button><button type="button" class="ps-cancel">Thôi</button></div></div>`;
    }
    if (psView?.error) return `<div class="price-panel err ps-panel" role="alert"><p><strong>Chưa tách chuyến nào.</strong> ${escape(psView.error)}</p><div class="price-actions"><button type="button" class="ps-reload primary">Tải lại sổ</button></div></div>`;
    if (psView !== 'review') return '';
    // Chỉ còn các dòng PS không gắn được chuyến nào trên sổ (ví dụ lỗi của bộ lập bill); dòng có chuyến hỏi ngay ở hàng.
    const loose = (ps.review ?? []).filter(item => !item.target_kind)
      .map(item => `<li><div class="what">${what(item)} · ${escape(item.message)}${HINTS[item.status] ? `<small>${HINTS[item.status]}</small>` : ''}</div></li>`).join('');
    return `<div class="price-panel ps-panel ps-review" role="region" aria-label="Dòng PS không gắn được chuyến"><ul>${loose}</ul></div>`;
  }
  // PS-O-KHAC-01 (sửa đổi 17/12/2026): chuyến có phụ phí phát sinh cần xem mang dấu tam giác ở góc ô Khác, như ghi chú của Google
  // Sheets. Số đậm là số sổ đang tính, cột cộng ra đúng dòng Cộng; số nhạt chưa tính khách. Rê chuột hiện câu ngắn, bấm ô mở hộp trả lời;
  // "Xem danh sách" trên thanh việc trả lời nhiều chuyến một lượt. Nút "Không tính" chỉ ghi Lịch sử, không đổi tiền (PS-HOI-01);
  // nút "Tính khách…" mở Chi tiết phụ phí của chuyến, vì web không tự cộng tiền theo bảng chi phí.
  const big = value => value == null || value === '' ? null : BigInt(value);
  const vnd = value => model.formatVnd(value);
  const strong = value => `<b>${escape(value)}</b>`;
  const CLOSE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  // Ô PS số lẻ: nói đúng tab, dòng, số thật và số Sheet đang hiện để người dùng tìm được ô (model.psOddText).
  function badAmountText(item) {
    const odd = model.psOddText(item.ps_value);
    const field = item.ps_field === 'Khác' ? 'Phí khác' : item.ps_field ? `Ô ${item.ps_field}` : 'Ô';
    const where = item.ps_source ? ` ở ${item.ps_source}` : '';
    if (odd) return `${field}${where} là ${odd.exact} đ (trên Sheet hiện tròn ${odd.shown}), không phải số đồng nguyên nên máy không đọc được.`;
    return item.ps_value != null ? `${field}${where} ghi "${item.ps_value}", không phải số đồng nguyên nên máy không đọc được.` : item.message;
  }
  // Dòng "Thành tiền nếu …" của hộp; model trả null khi không tính chắc được (sổ cộng VAT, dòng sổ gốc tính khác) thì không có dòng này.
  function afterRow(item, label) {
    const info = ctx.feeTarget?.(`${item.target_kind}:${item.target_id}`);
    const sum = info && !info.row.saving ? model.psFeePreview(info.amount, info.unitPrice, item.web_total, item.ps_total) : null;
    return sum ? [[label, `${vnd(sum.beforeVnd)} <span aria-hidden="true">→</span><span class="sr-only"> thành </span> ${strong(vnd(sum.afterVnd))}`]] : [];
  }
  // Một câu hỏi thành chữ cho từng chỗ: short, sub, sum là một dòng của danh sách; tip là chú thích khi rê chuột; title, rows, text là
  // hộp trả lời; note là câu cho khung chi tiết trên điện thoại; todo là chữ trên nhãn việc cạnh Thành tiền (Đối soát, điện thoại), phần
  // trước dấu phẩy đứng một mình vẫn đủ nghĩa. no: nút chỉ ghi Lịch sử; fee: nút mở Chi tiết phụ phí.
  // Khoản chưa vào nợ ghi "chưa tính" và số trơn, dấu + chỉ đứng sau chữ "lệch" (soát UX 17/12/2026 mục 2).
  function separateRows(item) {
    const rows = [];
    if (item.outside_vnd != null) rows.push(['Khoản khác trên sổ', vnd(big(item.outside_vnd)) + ' đ']);
    if (item.discount_vnd != null) rows.push(['Giảm trừ riêng', vnd(big(item.discount_vnd)) + ' đ']);
    return rows;
  }
  function explain(item) {
    const changes = item.comparison?.filter(p => p.delta !== '0') ?? [];
    if (changes.length) {
      const rows = changes.flatMap(part => [
        [part.name + ' · Sheet', vnd(big(part.sheet)) + ' đ'],
        [part.name + ' · Sổ khách', vnd(big(part.web)) + ' đ'],
        [big(part.delta) > 0n ? 'Sổ thấp hơn' : 'Sổ cao hơn', strong(vnd(big(part.delta) < 0n ? -big(part.delta) : big(part.delta)) + ' đ'), 'ps-diff'],
      ]);
      const names = changes.map(p => p.name).join(', ');
      return { short: 'Lệch ' + names, todo: 'lệch ' + names, sub: item.message, sum: vnd(big(item.ps_total)),
        tip: item.message, title: 'Đối chiếu từng loại phí', rows: [...rows, ...separateRows(item)],
        note: item.message, no: 'Giữ như sổ', fee: 'Xem phụ phí…' };
    }
    const ps = big(item.ps_total), web = big(item.web_total) ?? 0n;
    const cell = item.ps_value != null ? `${item.ps_field ?? ''} ${item.ps_value}`.trim() : null;
    switch (item.status) {
      case 'WEB_NO_FEE': return ps === null ? null : { short: 'Chưa tính khách', todo: 'phí chưa tính', sum: vnd(ps), tip: `Chưa tính khách ${vnd(ps)} đ`,
        title: 'Phụ phí chưa tính khách', rows: [...(item.pending_fees ?? []).map(part => [escape(part.name), strong(`${vnd(big(part.amount))} đ`)]), ['Bảng chi phí ghi', strong(`${vnd(ps)} đ`)], ...separateRows(item), ...afterRow(item, 'Thành tiền nếu tính')],
        note: `Bảng chi phí ghi phụ phí ${vnd(ps)} đ, chưa tính khách nên chưa có trong Thành tiền.`, no: 'Không tính', fee: 'Tính khách…' };
      case 'TOTAL_DIFF': {
        if (ps === null) return null;
        const diff = ps - web, size = vnd(diff < 0n ? -diff : diff);
        return { short: 'Lệch bảng chi phí', todo: 'lệch phí', sub: `Sổ đang tính ${vnd(web)}`, sum: vnd(ps), tip: `Bảng chi phí ghi ${vnd(ps)} đ, sổ tính ${vnd(web)} đ`,
          title: 'Phụ phí lệch bảng chi phí', rows: [['Bảng chi phí ghi', `${vnd(ps)} đ`], ['Sổ khách đang tính', `${vnd(web)} đ`],
            [`Sổ khách tính ${diff > 0n ? 'thiếu' : 'thừa'}`, strong(`${size} đ`), 'ps-diff'], ...afterRow(item, 'Thành tiền nếu sửa')],
          note: `Phụ phí trên bảng chi phí lệch ${CongNoFormat.money(diff, { sign: true, unit: true })} so với sổ; Thành tiền theo số của sổ.`, no: 'Giữ như sổ', fee: 'Sửa theo bảng…' };
      }
      case 'PS_BAD_AMOUNT': {
        const odd = model.psOddText(item.ps_value)?.exact ?? item.ps_value ?? CongNoFormat.BLANK;
        return { short: 'Bảng ghi số lẻ', todo: 'phí số lẻ', sub: item.ps_source, sum: odd, tip: `Bảng chi phí ghi số lẻ ${odd}`,
          title: 'Bảng chi phí ghi số lẻ', text: badAmountText(item), no: 'Không tính', fee: 'Tính khách…' };
      }
      case 'PS_TYPO': return { short: 'Bảng có thể gõ sai', todo: 'phí gõ sai?', sub: 'Gõ sai thì sửa trên bảng chi phí', sum: item.ps_value ?? CongNoFormat.BLANK, tip: `Bảng chi phí ghi ${cell ?? 'số lạ'}, có thể gõ sai`,
        title: 'Bảng chi phí có thể gõ sai', text: `${cell ? `Ô ${cell} nhỏ bất thường.` : item.message} Gõ sai thì sửa trên bảng chi phí, lần đọc sau web tự cập nhật.`, no: 'Số đúng, bỏ qua' };
      case 'TYPED_CONFLICT': return { short: 'Khác loại phụ phí', todo: 'khác loại phí, tổng đúng', sub: 'Tổng tiền bằng nhau', sum: ps === null ? CongNoFormat.BLANK : vnd(ps), tip: 'Bảng chi phí chia loại phụ phí khác sổ, tổng tiền bằng nhau',
        title: 'Loại phụ phí khác bảng chi phí', text: 'Tổng tiền bằng nhau, nhưng sổ khách chia loại phụ phí khác bảng chi phí.', no: 'Giữ như sổ', fee: 'Chia lại…' };
      case 'NEED_HEALTH': case 'NEED_KD': {
        const health = item.status === 'NEED_HEALTH', name = health ? 'Health cert' : 'Kiểm định';
        return { short: `Có ${name}`, todo: health ? 'chưa giá Health' : 'chưa giá kiểm định', sub: 'Bảng không ghi giá', sum: CongNoFormat.BLANK, tip: `Có ${name}, chưa có giá`, title: `Có ${name}, chưa có giá`,
          text: `Bảng chi phí đánh dấu chuyến này có ${name} nhưng không ghi giá.`, no: 'Không tính', fee: 'Nhập giá…' };
      }
      case 'PS_SOURCE_ERROR': return { short: 'Bộ lập bill báo lỗi', todo: 'bill báo lỗi', sub: item.message, sum: CongNoFormat.BLANK, tip: 'Bộ lập bill báo lỗi ở dòng này',
        title: 'Bộ lập bill báo lỗi ở dòng này', text: `${item.message} Sửa trong bộ lập bill, lần đọc sau web tự cập nhật.`, no: 'Bỏ qua' };
      default: {
        const title = item.message || 'Phụ phí phát sinh cần xem';
        return { short: title, todo: 'xem phí', sub: HINTS[item.status], sum: CongNoFormat.BLANK, tip: title, title, text: HINTS[item.status] };
      }
    }
  }
  const lower = text => text.charAt(0).toLowerCase() + text.slice(1);
  const keyOf = item => `${item.source_fingerprint}:${rowKey(item)}`;
  const contList = items => items.length > 3 ? `${items.slice(0, 2).map(item => item.container).join(', ')} và ${items.length - 2} cont khác` : items.map(item => item.container).join(', ');
  // Chuyến đang mở hộp, danh sách đang mở, câu bỏ tick "trả lời luôn cho cont cùng khoản"; giữ qua lần vẽ lại.
  let openKey = null;
  let listOpen = false;
  const alone = new Set();
  let asked = { byRow: new Map(), groups: new Map() };
  let opener = null;
  const markOf = key => opener?.isConnected && opener.dataset.psRow === key ? opener : key && root.querySelector(`.ps-mark[data-ps-row="${CSS.escape(key)}"]`);
  const ASKS = '.ps-mark';
  function decorateAsks(review) {
    const groups = new Map();
    for (const item of review.filter(item => item.keepable && ASK.has(item.status))) {
      if (!groups.has(groupKey(item))) groups.set(groupKey(item), []);
      groups.get(groupKey(item)).push(item);
    }
    const byRow = new Map();
    for (const item of review.filter(item => item.target_kind && explain(item))) {
      if (!byRow.has(rowKey(item))) byRow.set(rowKey(item), []);
      byRow.get(rowKey(item)).push(item);
    }
    asked = { byRow, groups };
    for (const [key, items] of byRow) {
      const row = root.querySelector(`[data-row="${CSS.escape(key)}"]`);
      // Tháng khác: hiện khi xem tháng đó. Chuyến chưa xác nhận không có ô Khác bấm được thì dùng ô phí cuối.
      const fallback = row?.querySelector('td.fee-other') ?? [...row?.querySelectorAll('td.fee') ?? []].at(-1);
      if (!fallback) continue;
      const parts = items.find(item => item.status === 'WEB_NO_FEE')?.pending_fees ?? [];
      const amounts = new Map();
      for (const part of parts) {
        const target = row.querySelector(`td.fee[data-fee-type="${Number(part.fee_type_id)}"]`) ?? fallback;
        amounts.set(target, (amounts.get(target) ?? 0n) + big(part.amount));
      }
      for (const part of items.flatMap(item => item.comparison ?? [])) {
        if (part.delta === '0') continue;
        const target = row.querySelector('td.fee[data-fee-type="' + Number(part.fee_type_id) + '"]') ?? fallback;
        amounts.set(target, null);
      }
      if (!amounts.size) amounts.set(fallback, null);
      for (const [cell, amount] of amounts) markCell(cell, amount, items, key);
    }
  }
  function markCell(cell, amount, items, key) {
      const views = items.map(explain);
      const tip = views.length > 1 ? `${views.length} câu: ${views.map(view => lower(view.short)).join(', ')}` : views[0].tip;
      if (!cell.textContent) cell.insertAdjacentHTML('beforeend', `<span class="fee-dash" aria-hidden="true">${CongNoFormat.BLANK}</span>`);
      // Sổ chưa có số nào mà bảng chi phí có đúng một khoản: hiện luôn số đó, mờ, thay dấu "—". Vẫn là .fee-dash nên không lẫn vào số
      // chép ra, bản điện thoại hay dòng Cộng.
      const dash = cell.querySelector('.fee-dash');
      if (dash && (amount !== null || (items.length === 1 && items[0].status === 'WEB_NO_FEE'))) {
        dash.textContent = amount === null ? views[0].sum : vnd(amount);
        dash.classList.add('ps-suggest');
      }
      cell.removeAttribute('title');   // chữ "Phụ phí khác (n khoản)" của ô sẽ hiện chồng lên chú thích của dấu
      cell.removeAttribute('role');   // cả ô là nút trả lời: Tab dừng một lần ở nút, không dừng thêm ở ô
      cell.setAttribute('tabindex', '-1');
      cell.insertAdjacentHTML('beforeend', `<button type="button" class="ps-mark" data-ps-row="${escape(key)}" data-tip="${escape(tip)}&#10;Bấm để trả lời" data-tip-align="end" `
        + `data-why="${escape([...new Set(views.map(view => view.todo))].join(' · '))}" data-ask="${escape(views[0].title)}" data-sum="${escape(views[0].sum === CongNoFormat.BLANK || items[0].status === 'TYPED_CONFLICT' ? '' : views[0].sum)}" `
        + `data-sub="${escape(views.length > 1 ? tip : ['TOTAL_DIFF', 'TYPED_CONFLICT'].includes(items[0].status) ? views[0].sub : '')}" aria-haspopup="dialog" aria-expanded="${openKey === key}" `
        + `aria-label="Phụ phí phát sinh cần xem, ${escape(lower(tip))}: ${escape(items[0].container ?? '')}"></button>`);
  }
  // Khoản đã trả lời "Không tính": ô Khác còn trống thì ghi "không tính", để phân biệt với chuyến không có khoản nào.
  function markWaived(waived) {
    for (const item of waived) {
      const cell = root.querySelector(`[data-row="${CSS.escape(rowKey(item))}"] td.fee-other`);
      const dash = cell?.querySelector('.fee-dash');
      const ps = big(item.ps_total);
      if (!dash || ps === null) continue;
      dash.textContent = 'không tính';
      dash.classList.add('ps-waived');
      cell.title = `Bảng chi phí ghi ${vnd(ps)} đ; đã trả lời Không tính khách`;
    }
  }
  const keepButton = (item, view, group, many = '') => item.keepable && view.no
    ? `<button type="button" class="ps-keep" data-own="${escape(keyOf(item))}" data-keys="${escape(group.map(keyOf).join(' '))}">${escape(view.no)}${many}</button>` : '';
  const feeButton = (item, view, main = '') => view.fee ? `<button type="button" class="ps-fee-open${main}" data-target="${escape(rowKey(item))}">${escape(view.fee)}</button>` : '';
  function popItem(item) {
    const view = explain(item);
    const group = asked.groups.get(groupKey(item)) ?? [item];
    const mates = item.keepable && view.no ? group.filter(entry => entry !== item) : [];
    const only = alone.has(keyOf(item));
    const actions = keepButton(item, view, group, mates.length ? `<span class="ps-many"${only ? ' hidden' : ''}> ${group.length} cont</span>` : '') + feeButton(item, view, ' primary');
    return `<section class="ps-pop-item"><h3>${escape(view.title)}</h3><p class="ps-pop-what">${what(item)}</p>`
      + (view.rows ? `<dl class="ps-nums">${view.rows.map(([label, value, cls]) => `<div${cls ? ` class="${cls}"` : ''}><dt>${escape(label)}</dt><dd>${value}</dd></div>`).join('')}</dl>` : '')
      + (view.text ? `<p class="ps-pop-text">${escape(view.text)}</p>` : '')
      + (mates.length ? `<label class="ps-group"><input type="checkbox" class="ps-group-pick" data-item="${escape(keyOf(item))}"${only ? '' : ' checked'}>`
        + `<span>Trả lời luôn cho ${mates.length} cont cùng khoản<small>${escape(contList(mates))}</small></span></label>` : '')
      + (actions ? `<div class="ps-pop-actions">${actions}</div>` : '') + '</section>';
  }
  function placePop() {
    const pop = root.querySelector('.ps-pop');
    const anchor = markOf(openKey);
    if (!pop || !anchor) return;
    // Hộp không che thanh bảng chuyến ("Đến cont tiếp" bấm được khi hộp đang mở): trần là mép dưới thanh.
    const strip = root.querySelector('.trip-toolbar')?.getBoundingClientRect();
    placeAtCell(pop, pop.querySelector('.ps-pop-body'), anchor, strip && strip.bottom > 0 ? strip.bottom + 8 : 8);
  }
  // Đặt một hộp nổi cạnh ô đã mở nó, có mũi nhọn chỉ vào ô; body là phần tự cuộn khi thiếu chỗ, ceiling là mép trên không được vượt.
  // Khung Chi tiết phụ phí và câu hỏi giá lạ dùng chung; `start`: mép trái hộp thẳng mép trái ô thay vì mép phải.
  const placeAtCell = ctx.placeAtCell = (pop, body, anchor, ceiling, start = false) => {
    const rect = anchor.getBoundingClientRect();
    body.style.maxHeight = '';
    const width = pop.offsetWidth, height = pop.offsetHeight;
    // Mở xuống dưới ô; không đủ chỗ thì lên trên; màn thấp mà dòng nằm giữa, hai phía đều thiếu, thì sang trái ô để hàng nút không bị cắt.
    const floor = innerHeight - 8;
    const below = floor - (rect.bottom + 8), above = rect.top - 8 - ceiling;
    const side = height <= below ? 'down' : height <= above ? 'up' : rect.left - 8 - width >= 8 ? 'left' : above > below ? 'up' : 'down';
    const room = Math.max({ down: below, up: above, left: floor - ceiling }[side], 120);
    if (height > room) body.style.maxHeight = `${room - 2}px`;   // trừ viền của hộp
    const tall = Math.min(height, room);
    const left = side === 'left' ? rect.left - 8 - width : Math.max(8, Math.min(start ? rect.left : rect.right - width, innerWidth - width - 8));
    const middle = rect.top + rect.height / 2;
    const top = { down: rect.bottom + 8, up: rect.top - 8 - tall, left: Math.max(ceiling, Math.min(middle - tall / 2, floor - tall)) }[side];
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    // Mũi nhọn chỉ vào giữa ô, hộp mở phía nào cũng vậy.
    pop.dataset.side = side;
    pop.style.setProperty('--tip-at', side === 'left' ? `${Math.max(12, Math.min(middle - top, tall - 12))}px`
      : `${Math.max(12, Math.min(rect.left + rect.width / 2 - left, width - 12))}px`);
  };
  function renderPop() {
    root.querySelectorAll('.ps-pop').forEach(node => node.remove());
    const items = openKey && asked.byRow.get(openKey);
    if (!items || !markOf(openKey)) { openKey = null; return; }
    root.insertAdjacentHTML('beforeend', `<div class="ps-pop" role="dialog" tabindex="-1" aria-label="Phụ phí phát sinh ${escape(items[0].container ?? '')}">`
      + `<div class="ps-pop-body">${items.map(popItem).join('')}</div><button type="button" class="ps-close ps-pop-close" aria-label="Đóng">${CLOSE}</button></div>`);
    psPlace();
  }
  const markOpen = () => root.querySelectorAll(ASKS).forEach(button => button.setAttribute('aria-expanded', String(button === markOf(openKey))));
  // Lõi gọi lại sau khi vẽ xong: bề ngang cột chỉ có từ lúc đó.
  function psPlace() {
    if (!openKey) return;
    markOpen();
    placePop();
  }
  // Bảng rộng hơn khung thì cột Khác nằm dưới cột Thành tiền đang ghim: cuộn ngang vừa đủ để thấy trọn ô, cột sau vẫn khuất hẳn.
  function uncover(mark) {
    const box = mark?.closest('.trip-body-scroll');
    if (!box) return;
    const over = mark.closest('td').getBoundingClientRect().right - mark.closest('tr').lastElementChild.getBoundingClientRect().left;
    if (over > 0) box.scrollLeft += over;
  }
  // Tiêu điểm vào chính hộp (SO-DOI-SOAT-01): hộp có thể tự mở từ Việc cần làm, Enter hay phím cách gõ theo đà không được trả lời thay.
  function openPop(key, button = null) {
    opener = button;
    openKey = key;
    uncover(markOf(key));
    renderPop();
    root.querySelector('.ps-pop')?.focus({ preventScroll: true });
  }
  // back: trả tiêu điểm về chỗ đã mở hộp, không cuộn trang.
  function closePop(back) {
    const key = openKey;
    openKey = null;
    root.querySelectorAll('.ps-pop').forEach(node => node.remove());
    markOpen();
    if (back) markOf(key)?.focus({ preventScroll: true });
  }
  // Danh sách mọi câu của sổ, trả lời từng dòng ngay tại đó: khỏi rê từng ô, và không câu nào chỉ nằm trong chú thích rê chuột.
  function listRow(item) {
    const view = explain(item);
    return `<tr tabindex="-1"><td><span class="ps-cont">${escape(item.container ?? '')}</span><small>${escape(dateText(item.date))}</small></td>`
      + `<td>${escape(view.short)}${view.sub ? `<small>${escape(view.sub)}</small>` : ''}</td><td class="num">${escape(view.sum)}</td>`
      + `<td><div class="ps-list-actions">${keepButton(item, view, [item])}${feeButton(item, view)}</div></td></tr>`;
  }
  function placeList() {
    const list = root.querySelector('.ps-asks');
    const strip = root.querySelector('.trip-toolbar')?.getBoundingClientRect(), opener = root.querySelector('.ps-list-open')?.getBoundingClientRect();
    if (!list || !strip) return;
    const top = Math.max(8, strip.bottom + 6);
    list.style.top = `${top}px`;
    list.style.left = `${Math.max(8, Math.min(opener?.left || strip.left, innerWidth - list.offsetWidth - 8))}px`;
    list.style.maxHeight = `${Math.max(200, innerHeight - top - 8)}px`;
  }
  function renderList() {
    const scroll = root.querySelector('.ps-asks-body')?.scrollTop ?? 0;
    root.querySelectorAll('.ps-asks').forEach(node => node.remove());
    const items = [...asked.byRow.values()].flat();
    if (!items.length || !root.querySelector('.ps-list-open')) listOpen = false;
    if (!listOpen) return;
    const keys = [...new Set(items.map(item => monthKey(item.month)).filter(Boolean))];
    root.insertAdjacentHTML('beforeend', `<section class="ps-asks" role="dialog" aria-label="Phụ phí cần xem" tabindex="-1"><header><h3>Phụ phí cần xem · ${keys.length === 1 ? `T${monthLabel(keys[0])}` : `${keys.length} tháng`}</h3>`
      + `<button type="button" class="ps-close ps-asks-close" aria-label="Đóng">${CLOSE}</button></header><div class="ps-asks-body"><table><thead><tr><th scope="col">Container</th><th scope="col">Câu hỏi</th>`
      + `<th scope="col" class="num">Bảng chi phí</th><th scope="col"><span class="sr-only">Trả lời</span></th></tr></thead><tbody>${items.map(listRow).join('')}</tbody></table></div></section>`);
    placeList();
    root.querySelector('.ps-asks-body').scrollTop = scroll;
  }
  function setList(open, focusOpener) {
    listOpen = open;
    const opener = root.querySelector('.ps-list-open');
    opener?.setAttribute('aria-expanded', String(open));
    renderList();
    if (open) root.querySelector('.ps-asks')?.focus({ preventScroll: true });
    else if (focusOpener) opener?.focus();
  }
  // Nút phủ ô Khác (ô bấm vào là mở Chi tiết phụ phí): bắt ở pha bắt sự kiện để bấm dấu chỉ mở hộp. Bấm ngoài hộp, ngoài danh sách thì đóng;
  // bấm vào chỗ trống (không gì nhận tiêu điểm) thì tiêu điểm về chỗ đã mở hộp.
  document.addEventListener('click', event => {
    const inside = selector => event.target.closest?.(selector);
    if (listOpen && !inside('.ps-asks,.ps-list-open')) setList(false);
    const mark = inside(ASKS);
    if (mark && root.contains(mark)) {
      event.stopPropagation();
      event.preventDefault();
      if (mark === markOf(openKey)) closePop(); else openPop(mark.dataset.psRow, mark);
      return;
    }
    if (openKey && !inside('.ps-pop')) closePop(document.activeElement === document.body);
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !(openKey || listOpen)) return;
    event.preventDefault();
    if (openKey) closePop(true); else setList(false, true);
  });
  const place = () => { placePop(); placeList(); };
  document.addEventListener('scroll', place, { capture: true, passive: true });
  window.addEventListener?.('resize', place);
  root.addEventListener('change', event => {
    const pick = event.target.closest('.ps-group-pick');
    if (!pick) return;
    if (pick.checked) alone.delete(pick.dataset.item); else alone.add(pick.dataset.item);
    const many = pick.closest('.ps-pop-item')?.querySelector('.ps-many');
    if (many) many.hidden = !pick.checked;
  });
  const rowOf = item => {
    ctx.showMonth(monthKey(item.month));
    return root.querySelector(`[data-row="${CSS.escape(rowKey(item))}"]`);
  };
  root.addEventListener('click', event => {
    const button = event.target.closest('.ps-close,.ps-list-open,.ps-fee-open');
    if (!button) return;
    if (button.matches('.ps-pop-close')) { closePop(true); return; }
    if (button.matches('.ps-asks-close')) { setList(false, true); return; }
    if (button.matches('.ps-list-open')) { setList(!listOpen, true); return; }
    // "Tính khách…", "Sửa theo bảng…", "Nhập giá…": mở khung Chi tiết phụ phí của đúng chuyến (cùng khung mở từ ô Khác), đúng tháng.
    const item = asked.byRow.get(button.dataset.target)?.[0];
    closePop();
    setList(false);
    const row = item && rowOf(item);
    row?.scrollIntoView({ block: 'nearest' });
    row?.querySelector('td.fee-other')?.click();
  });
  // Cụm ô phụ phí của một dòng hiện theo danh sách khoản (khi xác nhận: kết quả dự kiến sau khi tách).
  function showLines(row, lines) {
    const cells = model.feeCells(lines, ctx.shownFeeIds);
    ctx.shownFeeIds.forEach((id, index) => {
      const cell = row.querySelector(`td.fee.own[data-fee-type="${CSS.escape(String(id))}"]`);
      if (cell) cell.textContent = cells.own[index] === null ? '' : model.formatVnd(cells.own[index]);
    });
    const other = row.querySelector('td.fee-other');
    if (other) other.innerHTML = cells.otherCount ? `<span class="fee-sum">${model.formatVnd(cells.otherVnd)}</span><small>${cells.otherCount} khoản</small>` : '';
  }
  // Link từ bảng đối soát chỉ mang tọa độ. Kiểm lại chuyến đích khi lấy số từ máy chủ.
  const opened = new URLSearchParams(location.search);
  const sourceKey = /^(\d{4}-\d{2})\/([1-9]\d{0,6})$/.exec(opened.get('psSource') ?? '');
  const sourceTrip = opened.get('chuyen');
  let sourceRead;
  function showSource(bar) {
    if (!sourceKey || !sourceTrip || !/^g?\d+$/.test(sourceTrip)) return;
    const [, month, num] = sourceKey;
    const key = sourceTrip.startsWith('g') ? 'legacy-' + sourceTrip.slice(1) : 'trip-' + sourceTrip;
    const row = root.querySelector('[data-row="' + key + '"]');
    if (!row) return;
    sourceRead ??= fetch('/api/v7/ps/audit?month=' + month, { cache: 'no-store' })
      .then(res => res.ok ? res.json() : null).catch(() => null);
    sourceRead.then(d => {
      if (!bar.isConnected || !row.isConnected || root.querySelector('.ps-origin-note')) return;
      const r = d?.rows?.find(x => x.num === Number(num));
      const found = r && (r.candidates ?? [r]).find(x => x.customer === customerId &&
        (x.kind === 'legacy' ? 'g' : '') + x.target === sourceTrip);
      const block = document.createElement('div');
      block.className = 'price-panel ps-origin-note';
      block.setAttribute('role', 'status');
      block.textContent = !found || d.stale || d.error || d.unavailable ? 'Cần tải lại đối soát để kiểm tra nguồn phí.' :
        [r.candidates ? 'Chuyến gợi ý, chưa gán phí' : 'Chỉ đối chiếu, chưa ghi thêm phí', r.container, d.tab,
          ...r.parts.map(p => p.col + r.num + ' ' + p.name + ' ' + (p.amount == null ? 'cần kiểm tra' : CongNoFormat.full(p.amount)) +
            (p.unverified ? ' (chưa xác nhận)' : '')), ...(found.reasons ?? [])].join(' · ');
      bar.insertAdjacentElement('afterend', block);
    });
  }
  function markHints(hints) {
    const groups = new Map();
    for (const hint of hints) {
      const row = root.querySelector(`[data-row="${CSS.escape(rowKey(hint))}"]`);
      const part = hint.pending_fees[0];
      const cell = row?.querySelector(part.fee_type_id ? `td.fee[data-fee-type="${Number(part.fee_type_id)}"]`
        : `td[data-ps-col="${CSS.escape(part.name)}"]`);
      if (!cell) continue;
      if (!groups.has(cell)) groups.set(cell, []);
      groups.get(cell).push(hint);
    }
    for (const [cell, items] of groups) {
      const part = items[0].pending_fees[0], verify = items.length > 1 || items[0].verify;
      const label = verify ? 'Cần xác minh' : 'Chờ duyệt';
      const detail = items.map(h => [h.source, h.pending_fees[0].amount == null ? 'Chưa rõ số tiền' :
        CongNoFormat.full(h.pending_fees[0].amount), ...h.reasons].join(' · ')).join('\n');
      const button = document.createElement('button');
      const occupied = cell.querySelector('.ps-mark') || cell.textContent.trim() && !cell.querySelector('.fee-dash');
      button.type = 'button'; button.className = 'fee-dash ps-hint' + (verify ? ' verify' : '') + (occupied ? ' corner' : '');
      button.textContent = occupied ? '?' : items.length > 1 ? items.length + ' nguồn' :
        part.amount == null ? '?' : vnd(BigInt(part.amount));
      button.setAttribute('aria-label', button.dataset.tip = label + ' · ' + detail);
      button.onclick = event => {
        event.stopPropagation(); const dialog = document.createElement('dialog');
        dialog.className = 'ps-hint-detail';
        dialog.innerHTML = `<strong>${label} · ${escape(part.name)}</strong><p>${escape(items[0].container)}</p>
          <p>${escape(detail)}</p><p>Chỉ đối chiếu, chưa cộng vào công nợ. Kiểm tra sổ và nguồn trước khi ghi phí.</p>
          <form method="dialog"><button class="btn">Đóng</button></form>`;
        if (cell.matches('.fee-edit') && !cell.querySelector('.ps-mark')) {
          dialog.querySelector('form').insertAdjacentHTML('afterbegin', '<button class="btn" value="edit">Mở ô nhập phí</button>');
        }
        document.body.append(dialog);
        dialog.onclose = () => { dialog.remove(); if (dialog.returnValue === 'edit' && cell.isConnected) cell.click(); };
        dialog.showModal();
      };
      cell.append(button);
    }
  }
  function psAfterRender(data, active) {
    const ps = active ? data.ps_fees ?? {} : {};
    const ready = ps.ready ?? [];
    const review = ps.review ?? [];
    if (!ready.length && psView === 'confirm') psView = null;
    if (!review.length && psView === 'review') psView = null;
    for (const key of psDone) root.querySelector(`[data-row="${CSS.escape(key)}"]`)?.classList.add('ps-done');
    for (const item of ready) {
      const row = root.querySelector(`[data-row="${CSS.escape(rowKey(item))}"]`);
      if (!row) continue;
      row.classList.add(psView === 'confirm' ? 'ps-plan' : 'ps-ready');
      if (psView === 'confirm') showLines(row, item.after);
    }
    // SO-GON-04 (L7): nút việc chờ nằm ở dải ngay dưới đầu sổ, cùng các nút ghi từ Sheet.
    const bar = root.querySelector('.book-bar');
    if (!bar) return;
    if (active) showSource(bar);
    if (ready.length && psView !== 'confirm') bar.querySelector('.book-tasks')?.insertAdjacentHTML('afterbegin', `<button type="button" class="ps-approve">Tách ${ready.length} phụ phí theo bảng PS</button>`);
    markWaived(ps.waived ?? []);
    decorateAsks(review);
    if (ps.hints_unavailable) bar.insertAdjacentHTML('afterend', '<div class="price-panel">Chưa tải đủ phụ phí bổ sung. Kiểm tra lại nguồn.</div>');
    if (psView !== 'confirm') markHints(ps.hints ?? []);
    let anchor = bar;
    while (anchor.nextElementSibling?.matches('.price-panel')) anchor = anchor.nextElementSibling;
    const placed = review.filter(item => item.target_kind).length;
    const loose = review.length - placed;
    const conts = new Set(review.filter(item => item.target_kind).map(rowKey)).size;
    if (!loose && psView === 'review') psView = null;
    // Câu gắn với chuyến thì ô Khác của chuyến đã có dấu; danh sách và "Đến cont tiếp" đứng cạnh nút Cần xử lý, chỉ hiện khi đang lọc
    // (SO-KHACH-MOT-TO-01 (6)). Từ hai cont thì chính câu đếm là nút mở danh sách; điện thoại không có danh sách nên còn câu đếm.
    // Dòng không gắn chuyến và lỗi đọc bảng PS không thấy ở đâu trong bảng nên vẫn là một dòng ở thanh việc.
    const asks = `<strong>${conts}</strong> cont có phụ phí cần xem`;
    if (placed && !ps.unavailable) root.querySelector('.todo-tools')?.insertAdjacentHTML('beforeend', `<span class="ps-strip"><span class="ps-count">${asks}</span>`
      + (conts > 1 || listOpen ? `<button type="button" class="ps-list-open" aria-haspopup="dialog" aria-expanded="${listOpen}"><span>${asks}</span></button>` : '')
      + `<button type="button" class="ps-next">Đến cont${conts > 1 ? ' tiếp' : ''}</button></span>`);
    const task = ps.unavailable ? '<span class="ps-unavailable">Chưa đọc được bảng PS; nút tách phụ phí tạm ẩn tới lần đọc sau.</span>'
      : loose ? `<span>${loose} dòng phụ phí phát sinh không gắn chuyến</span> <button type="button" class="ps-review-toggle" aria-expanded="${psView === 'review'}">${psView === 'review' ? 'Đóng' : 'Xem'}</button>` : '';
    if (task) bar.querySelector('.book-tasks')?.insertAdjacentHTML('beforeend', `<div class="price-strip ps-loose">${task}</div>`);
    anchor.insertAdjacentHTML('afterend', panel(ps));
    renderPop();
    renderList();
  }
  root.addEventListener('click', api.tracked(async event => {
    const target = event.target.closest('.ps-approve,.ps-cancel,.ps-review-toggle,.ps-reload,.ps-write,.ps-next');
    if (!target || target.disabled || !ctx.snapshot) return;
    if (target.matches('.ps-next')) {
      // Lần lượt từng chuyến có câu hỏi: mở đúng tháng, cuộn tới hàng, con trỏ vào nút trả lời.
      const keys = [...asked.byRow.values()].map(items => items[0]);
      if (!keys.length) return;
      // Điện thoại chỉ để xem: mở khung chi tiết của từng cont, không có hộp trả lời.
      if (ctx.phoneAsks?.(keys.map(entry => ({ key: rowKey(entry), month: monthKey(entry.month) })))) return;
      const item = keys[nextJump++ % keys.length];
      const row = rowOf(item);
      if (!row) { showNotice(`Không thấy chuyến ${item.container ?? ''} trên sổ đang xem.`); return; }
      ctx.keepTodo();
      row.scrollIntoView({ block: 'center' });
      row.classList.remove('ps-flash');
      void row.offsetWidth;
      row.classList.add('ps-flash');
      openPop(rowKey(item));
      return;
    }
    if (target.matches('.ps-approve,.ps-cancel,.ps-review-toggle')) {
      psDone = new Set();
      psView = target.matches('.ps-approve') ? 'confirm'
        : target.matches('.ps-review-toggle') && psView !== 'review' ? 'review' : null;
      renderSnapshot(ctx.snapshot);
      root.querySelector(psView === 'confirm' ? '.ps-write' : '.ps-review-toggle')?.focus();
      return;
    }
    if (target.matches('.ps-reload')) {
      psView = null;
      psApproval = null;
      await api.read({ paint: true }).catch(() => showNotice('Không tải được sổ mới. Thử lại.'));
      return;
    }
    // Tách cả lô: giữ nguyên khóa khi chưa rõ kết quả để bấm lại không tách trùng (server cũng chặn theo từng chuyến).
    if (api.notReady()) { showNotice(api.notReady()); return; }
    const ps = ctx.snapshot.ps_fees;
    psApproval ??= { customer_id: customerId, expected_version: ctx.snapshot.version,
      snapshot_sha256: ps.snapshot_sha256, idempotency_key: crypto.randomUUID() };
    const keys = (ps.ready ?? []).map(rowKey);
    const plan = model.planPsFees(ps.ready);
    target.disabled = true;
    let response, result;
    try {
      response = await fetch('/api/v7/ps/fees', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(psApproval) });
      result = await response.json();
    } catch {
      target.disabled = false;
      showNotice('Chưa rõ kết quả tách phụ phí. Tải lại sổ để kiểm tra trước khi thử lại.');
      return;
    }
    psApproval = null;
    if (!response.ok) {
      psView = { error: result.error === 'STALE_SHEET' ? 'Bảng PS đã đổi sau khi mở sổ. Tải lại rồi tách.'
        : result.error === 'STALE_LEDGER' ? 'Sổ vừa thay đổi. Tải lại rồi tách.' : result.message || 'Không tách được phụ phí theo bảng PS.' };
      renderSnapshot(ctx.snapshot);
      return;
    }
    psView = null;
    psDone = new Set(result.complete === false ? [] : keys);
    try { await api.read(); } catch { showNotice('Đã tách phụ phí; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
    showNotice(result.complete === false
      ? `Đã tách ${result.written} chuyến; còn ${result.remaining} chuyến chưa tách. Bấm "Tách … phụ phí theo bảng PS" để tách tiếp.`
      : `Đã tách phụ phí ${result.written} chuyến theo bảng PS. Tổng tiền không đổi${plan.same ? ` (${CongNoFormat.money(plan.totalVnd, { unit: true })} phụ phí)` : ''}; Lịch sử ghi từng chuyến.`);
  }));
  // "… hết báo": một lệnh giữ cho mỗi chuyến (keep_sheet_task 'ps'), lần lượt, đọc lại sổ giữa hai lệnh để có version mới.
  // Chưa rõ kết quả thì bấm lại gửi đúng khóa cũ (không ghi Lịch sử hai lần).
  const keepBodies = new Map();
  root.addEventListener('click', api.tracked(async event => {
    const button = event.target.closest('.ps-keep');
    if (!button || button.disabled || !ctx.snapshot) return;
    if (api.notReady()) { showNotice(api.notReady()); return; }
    // Bỏ tick "trả lời luôn cho cont cùng khoản" thì chỉ trả lời chuyến đang mở.
    const wanted = (button.closest('.ps-pop-item')?.querySelector('.ps-group-pick')?.checked === false ? button.dataset.own : button.dataset.keys).split(' ');
    // Mỗi lần một câu: lệnh sau cần version của lần đọc sau lệnh trước, nên khóa mọi nút trả lời tới khi xong.
    const busy = value => root.querySelectorAll('.ps-keep').forEach(item => { item.disabled = value; });
    const at = [...root.querySelectorAll('.ps-asks tbody tr')].indexOf(button.closest('tr'));
    busy(true);
    let done = 0;
    for (const key of wanted) {
      const [fingerprint, target] = key.split(':');
      const split = target.indexOf('-');
      let body = keepBodies.get(key);
      if (!body) {
        body = { customer_id: customerId, expected_version: ctx.snapshot.version, idempotency_key: crypto.randomUUID(), task_kind: 'ps',
          target_kind: target.slice(0, split), target_id: Number(target.slice(split + 1)), source_fingerprint: fingerprint };
        keepBodies.set(key, body);
      }
      let response, result;
      try {
        response = await fetch('/api/v7/sheet/tasks/keep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        result = await response.json();
      } catch {
        busy(false);
        showNotice(`Chưa rõ kết quả${done ? ` (đã xong ${done}/${wanted.length})` : ''}. Bấm lại để thử đúng thao tác đó.`);
        return;
      }
      keepBodies.delete(key);
      if (!response.ok) {
        await api.read().catch(() => {});
        busy(false);   // sổ không đổi hoặc không đọc được thì trang không vẽ lại, nút phải bấm lại được
        showNotice(`${done ? `Đã trả lời ${done}/${wanted.length} cont. ` : ''}${result.message || 'Dòng PS hoặc sổ vừa đổi. Xem lại câu hỏi.'}`);
        return;
      }
      done += 1;
      if (done === wanted.length) openKey = null;
      try { await api.read(); } catch { showNotice('Đã ghi câu trả lời; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
    }
    // Trả lời từ danh sách: tiêu điểm sang dòng kế, không vào thẳng nút, để Enter hai lần không trả lời luôn câu sau.
    const rows = root.querySelectorAll('.ps-asks tbody tr');
    if (at >= 0 && rows.length) rows[Math.min(at, rows.length - 1)].focus();
    showNotice(`Đã ghi câu trả lời cho ${done} cont; số nợ không đổi, Lịch sử ghi người chọn. Bảng chi phí đổi thì máy hỏi lại.`);
  }));
  Object.assign(ctx, { psAfterRender, psPlace, psOpen: openPop });
};
