/* Sổ khách V7 bản live — hộp Ghi phiếu thu (SO-GON-04, SO-KHACH-MOT-TO-01 (8)). Hộp chặn giữa màn, hai bước trong cùng một khung;
 * nằm ngoài #app nên vẽ lại sổ không mất chữ đang gõ. Enter ở ô nhập (hoặc nút Xem lại) chỉ sang bước xem lại, chưa gửi lệnh;
 * nút Ghi phiếu mới gửi đúng một lệnh, cú bấm thứ hai của một lần bấm đúp thì bỏ qua. Ghi xong: tháng của phiếu hiện chi tiết, dòng
 * phiếu tô 3 giây, băng kết quả ghi phần trừ nợ theo sổ vừa tải và nút "Hủy phiếu vừa ghi" (H3: hộp hủy phiếu có lý do điền sẵn,
 * người dùng tự bấm Hủy phiếu). Hình thức CẤN TRỪ đi hộp xác nhận của so-khach-v7-offset-ui.js. Tiền tính ở model (ARCH-03).
 * Kiểu dáng: so-khach-v7-phieu-thu.css. Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).entry = ctx => {
  'use strict';
  const { root, model, api, live, customerId, escape, fmt, dateText, monthKey, monthLabel, methods, moneyText,
    referenceFields, showNotice, submit } = ctx;
  // Khóa nháp ảnh chứng từ của khung (so-khach-v7-images-ui.js giữ ảnh theo khóa này tới khi phiếu ghi xong).
  const KEY = 'phieu-moi';
  const VOID_REASON = 'Ghi nhầm, hủy ngay sau khi ghi';
  let step = 'form';     // 'form' | 'review'
  let review = null;     // { date, method, amount, reference } đã kiểm, chờ bấm Ghi phiếu
  let saving = false;
  let lastSaved = null;  // { pid, date, amount, duplicate, imageText, todo, allocations, untilBook } cho băng kết quả
  let highlightPid = null;
  let reviewAt = 0;      // lúc sang bước xem lại, để nhận ra cú chạm thứ hai của một lần chạm đúp
  const drawer = typeof document.createElement === 'function' ? document.createElement('div') : null;
  if (drawer) {
    drawer.className = 'entry-drawer';
    drawer.hidden = true;
    for (const [name, value] of [['role', 'dialog'], ['aria-modal', 'true'], ['aria-labelledby', 'entry-title']]) drawer.setAttribute(name, value);
    document.body.append(drawer);
  }
  const $ = selector => drawer.querySelector(selector);
  const isOpen = () => Boolean(drawer && !drawer.hidden);
  const active = () => ctx.snapshot?.status === 'active';
  // Khung đang mở thì tạm dừng tự cập nhật, để số trước → sau ở bước xem lại không đổi dưới tay.
  ctx.busyChecks.push(isOpen);
  // Đóng tab: hỏi khi hộp đang mở mà đã gõ. Hộp tự tay đóng còn giữ nháp thì không hỏi, trừ khi đóng lúc phiếu đang gửi hay chưa rõ kết quả:
  // người dùng tưởng đã ghi, mà phiếu có thể bị từ chối. Phiếu đó đã lưu nhờ Thử lại ở đầu sổ thì trong hộp chỉ còn ảnh là chưa lưu.
  let sentAway = false;
  ctx.leaveChecks.push(() => (isOpen() || sentAway) && (api.outcomeOf(own?.key)?.status === 'saved' ? hasImages() : hasDraft()));

  // Mở, đóng hộp: trang phía sau đứng yên, chỗ thanh cuộn vẫn giữ nên bố cục không nhảy ngang (hai lớp của hộp chung, cong-no-modal.js).
  function showBox(box, on) {
    const page = document.documentElement;
    if (on && box.hidden) page.classList.toggle('cn-dialog-gutter', window.innerWidth > page.clientWidth);
    if (!on) page.classList.remove('cn-dialog-gutter');
    page.classList.toggle('cn-dialog-open', on);
    box.hidden = !on;
  }
  // Bốn hình thức là một hàng chọn (nút tròn ẩn dưới mỗi ô). `name`: tên nhóm và lớp của các nút.
  const methodRow = (name, picked = methods[0]) => `<div class="entry-methods" role="radiogroup" aria-label="Hình thức">${methods.map(method =>
    `<label><input type="radio" class="${name}" name="${name}" value="${escape(method)}"${method === picked ? ' checked' : ''}>${escape(CongNoFormat.methodLabel(method))}</label>`).join('')}</div>`;
  // Còn nợ trước → sau (hai số tính ở model). Khách dư: chữ "Khách dư" thay dấu trừ, như đầu sổ. Nợ không đổi thì một số.
  const debtText = value => (String(value).startsWith('-') ? `Khách dư ${CongNoFormat.money(String(value).slice(1))}` : CongNoFormat.money(value));
  const dueHtml = ({ beforeVnd, afterVnd }) => `<p class="entry-due"><span>Còn nợ hiện tại ${ctx.openTag(ctx.snapshot)}</span><span class="entry-change">`
    + (beforeVnd === afterVnd ? '' : `${debtText(beforeVnd)}<span class="sr-only"> sau khi lưu: </span><i aria-hidden="true">→</i>`) + `<b>${debtText(afterVnd)}</b></span></p>`;
  // Câu phải tích mới ghi được: phiếu nghi trùng, số nghi nhầm đơn vị.
  const askHtml = (name, ticked, title, why) => `<label class="entry-ask ${name}"><input type="checkbox" class="${name}-ok"${ticked ? ' checked' : ''}><b>${title}</b><small>${escape(why)}</small></label>`;
  const dupId = dup => (dup ? dup.pid ?? String(dup.id) : null);
  const dupText = dup => `Đã có ${dupId(dup)} cùng số tiền, ngày ${[dateText(dup.date), dup.method && CongNoFormat.methodLabel(dup.method),
    CongNoFormat.receiptNote(dup.reference, dup.date).label].filter(Boolean).join(' · ')}`;
  const TITLES = { form: 'Ghi phiếu thu', review: 'Xác nhận phiếu thu' };
  // Người dùng chốt 23/12/2026: bớt chữ ở bước nhập. Ô tự nói nó là gì (gợi ý trong ô, chữ "đ", dạng ngày) nên nhãn chỉ còn cho máy đọc
  // màn hình; bước xem lại vẫn gọi tên từng ô trước khi ghi.
  const formHtml = () => `<header><div><h2 id="entry-title"></h2><p class="entry-who"><span class="entry-customer"></span><b class="entry-kept" hidden>Nháp chưa ghi</b></p></div><button type="button" class="entry-close" title="Đóng" aria-label="Đóng">${SoKhachV7ImageViewerHtml.icon('close')}</button></header>
    <div class="entry-body"><div class="entry-form">
      <p class="entry-note entry-from" hidden></p>
      <div class="entry-field"><label class="sr-only" for="entry-amount">Số tiền</label><div class="entry-cash"><input id="entry-amount" class="receipt-amount" placeholder="Số tiền" inputmode="numeric" autocomplete="off"></div>
        <div class="entry-notes"><span class="cell-error receipt-amount-error" role="status"></span><span class="entry-amount-hint" role="status"></span></div></div>
      <div class="entry-field">${methodRow('receipt-method')}</div>
      <div class="offset-slot"></div>
      <div class="entry-field"><label class="entry-day-name sr-only" for="entry-day">Ngày thu</label><div class="entry-date"><input id="entry-day" class="receipt-date" placeholder="dd/mm/yyyy" inputmode="numeric" autocomplete="off"><button type="button" class="entry-today">Hôm nay</button>
        <select class="receipt-month" aria-label="Tháng thu" hidden></select><label class="entry-unknown"><input type="checkbox" class="receipt-unknown">Không rõ ngày</label></div>
        <div class="entry-notes"><span class="cell-error receipt-date-error" role="status"></span><span class="cell-error receipt-month-error" role="status"></span><span class="entry-symbolic-hint" role="status"></span><span class="entry-month-hint" role="status"></span></div></div>
      <div class="entry-field"><label class="sr-only" for="entry-reference">Ghi chú</label><input id="entry-reference" class="receipt-reference" placeholder="Ghi chú" maxlength="500" autocomplete="off"><div class="entry-images"></div></div>
      <div class="entry-actions"><details class="entry-more"><summary title="Thao tác khác" aria-label="Thao tác khác">⋯</summary><div class="entry-more-menu"><button type="button" class="entry-offset">Cấn trừ từ sổ khác…</button></div></details>
        <button type="button" class="entry-clear" hidden>Xóa nháp</button><button type="button" class="entry-next">Xem lại</button></div>
    </div><div class="entry-review" role="group" aria-label="Phiếu thu chờ ghi" hidden></div></div>`;
  const paintImages = () => { if (drawer?.firstChild) { $('.entry-images').innerHTML = ctx.imageEntryBox?.(KEY) ?? ''; paintDraft(); } };
  // Kiểm thử 18/12/2026 (SK-5): Đóng giữ chữ đã gõ; mở lại thì đầu hộp nói còn nháp và có nút Xóa nháp. Đang gõ lần đầu thì chưa có gì
  // để xóa nên không hiện nút; phiếu điền sẵn từ Thu chi, Hỏi đáp thì có.
  let kept = false;
  const method = () => $('.receipt-method:checked').value;
  const hasImages = () => (ctx.imageEntryCount?.(KEY) ?? 0) > 0;
  const hasDraft = () => ['.receipt-amount', '.receipt-reference', '.receipt-date'].some(box => $(box).value.trim())
    || $('.receipt-unknown').checked || method() !== methods[0] || hasImages();
  const paintDraft = () => { if (drawer?.firstChild) { $('.entry-clear').hidden = Boolean(own) || !hasDraft() || !kept && $('.entry-from').hidden; paintMonthHint(); } };
  const closeMenu = () => { const menu = $('.entry-more[open]'); if (menu) menu.open = false; return Boolean(menu); };
  function showStep(next) {
    step = next;
    if (next === 'review') reviewAt = performance.now();
    closeMenu();
    $('#entry-title').textContent = TITLES[next];
    $('.entry-kept').hidden = !kept || next !== 'form' || Boolean(own);
    for (const [name, selector] of [['form', '.entry-form'], ['review', '.entry-review']]) $(selector).hidden = next !== name;
    $('.entry-body').scrollTop = 0;
  }

  async function open() {
    if (!drawer || !active()) return;
    // Phiếu chưa rõ đã có kết quả ở đầu sổ trong lúc khung đóng: xử lý trước (đã lưu thì hiện băng kết quả, không mở khung trống
    // rồi xóa mất phiếu người dùng gõ tiếp).
    if (own && !own.offset && api.pendingKey() !== own.key && await resolveOwn()) return;
    if (!drawer.firstChild) drawer.innerHTML = formHtml();
    $('.entry-customer').textContent = live.customerName(customerId) ?? '';
    showBox(drawer, true);
    paintImages();
    showStep(step);
    $(step === 'review' ? '.entry-sum' : own ? '.entry-retry' : '.receipt-amount').focus();
  }
  // Trả tiêu điểm về nút vừa mở hộp: nút cuối khối phiếu thu, hoặc nút ở dải tháng khi khối đó đã cuộn qua. Không cuộn trang.
  let opener = '.entry-open';
  function focusOpener() {
    for (const selector of [opener, '.entry-open']) {
      const node = root.querySelector(selector);
      node?.focus({ preventScroll: true });
      if (node && document.activeElement === node) return;
    }
  }
  // SK-C2: sang bước xem lại thì tiêu điểm vào bản tóm tắt, không vào nút Ghi phiếu: Enter, Enter theo thói quen Sheet không
  // ghi tiền khi người gõ chưa đọc dòng trước → sau. Muốn ghi phải Tab tới Ghi phiếu (hay bấm), rồi Enter.
  const focusReview = () => $('.entry-sum')?.focus();
  // Số đã hiểu có nhóm nghìn hiện ngay dưới ô khi gõ (SK-N10). Chưa đọc được thì để trống, lỗi chỉ báo khi bấm Xem lại; chữ trong ô
  // đã đúng dạng đó rồi thì không nhắc lại.
  const paintAmountHint = () => {
    const typed = $('.receipt-amount').value.trim(), shown = model.readMoneyInput(typed);
    $('.entry-amount-hint').textContent = shown && shown !== typed ? `Hiểu là ${shown} đ` : '';
  };
  // "Không rõ ngày": ô ngày nhường chỗ cho ô chọn tháng (12 tháng tới tháng hiện tại, chưa chọn sẵn để không ghi nhầm tháng) và câu
  // ngày sẽ ghi. Bỏ chọn thì về ô ngày như cũ.
  function paintUnknown() {
    const unknown = $('.receipt-unknown').checked, select = $('.receipt-month');
    $('.receipt-date').disabled = $('.receipt-date').hidden = $('.entry-today').hidden = unknown;
    select.hidden = !unknown;
    $('.entry-day-name').textContent = unknown ? 'Tháng thu' : 'Ngày thu';
    if (unknown) {   // dựng lại mỗi lần đánh dấu: trang mở qua nửa đêm ngày 1 vẫn có tháng mới (review #671)
      const today = ctx.todayIso();
      let n = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
      const months = Array.from({ length: 12 }, () => { const key = `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`; n -= 1; return key; });
      select.innerHTML = '<option value="">Chọn tháng</option>' + months.map(key => `<option value="${key}">Tháng ${monthLabel(key)}</option>`).join('');
    }
    if (!unknown) select.value = '';
    $('.receipt-date-error').textContent = '';
    $('.receipt-month-error').textContent = '';
    paintSymbolicHint();
  }
  const paintMonthHint = () => {   // SO-DOI-SOAT-01: phiếu vào sổ theo tháng của ngày thu; khác tháng đang xem thì nói ngay dưới ô ngày
    const shown = ctx.snapshot && ctx.shownMonthKey(ctx.snapshot), unknown = $('.receipt-unknown').checked;
    let key = $('.receipt-month').value;
    if (!unknown) try { key = monthKey(model.parseCellEdit('event_date', $('.receipt-date').value, null)); } catch { /* ngày đang gõ dở */ }
    $('.entry-month-hint').textContent = key && shown && key !== shown ? `${unknown ? 'Đ' : `Phiếu vào T${monthLabel(key)}, đ`}ang xem T${monthLabel(shown)}` : '';
  };
  const paintSymbolicHint = () => {
    const month = $('.receipt-unknown').checked && $('.receipt-month').value;
    $('.entry-symbolic-hint').textContent = month ? `Ghi ngày ${dateText(CongNoFormat.symbolicDate(month, ctx.todayIso()))} (ngày tượng trưng).` : '';
  };
  function close() {
    if (!isOpen()) return;
    ctx.closeDraftImage?.();
    showBox(drawer, false);
    if (step === 'review' && !own && !saving) { review = null; showStep('form'); }   // phiếu đang gửi hay chưa rõ: giữ bước xem lại của đúng phiếu đó
    kept = hasDraft();
    sentAway = saving || Boolean(own);
    focusOpener();
  }
  // Khung về trống cho phiếu sau; hình thức về THU TIỀN (sự kiện change để ô Lấy từ sổ tự ẩn).
  function resetForm() {
    for (const box of drawer.querySelectorAll('.receipt-amount,.receipt-date,.receipt-reference')) box.value = '';
    for (const box of drawer.querySelectorAll('.cell-error,.entry-amount-hint')) box.textContent = '';
    $('.entry-from').hidden = true;
    $('.receipt-unknown').checked = false;
    paintUnknown();
    const first = $('.receipt-method');
    if (!first.checked) { first.checked = true; first.dispatchEvent(new Event('change', { bubbles: true })); }
    review = null;
    kept = false;
    offsetNote('');
  }
  const FUTURE_DAY = 'Ngày thu không được sau hôm nay.';
  function fieldError(field, text) {
    $(`.${field}-error`).textContent = text;
    $(`.${field}`).focus();
  }

  // Bước 1 → bước xem lại: kiểm số tiền rồi ngày, đúng thứ tự trên hộp; chưa gửi lệnh nào.
  async function next() {
    if (own) { if (!retrying) offsetNote(offsetWaiting); return; }
    $('.entry-offset-note')?.remove();
    const form = $('.entry-form'), how = method(), unknown = $('.receipt-unknown').checked;
    for (const box of form.querySelectorAll('.cell-error')) box.textContent = '';
    // Cấn trừ từ sổ khác (menu Thao tác khác): phần cấn trừ kiểm và mở hộp xác nhận của nó. Cấn trừ thường đi tiếp như mọi hình thức.
    // Ô ngày còn trống thì nhắc ngay ở đây: phần cấn trừ chỉ biết câu "Ngày thu không hợp lệ".
    if (how === 'CẤN TRỪ' && form.querySelector('.offset-source-row') && !unknown && !$('.receipt-date').value.trim()) { fieldError('receipt-date', 'Nhập ngày thu.'); return; }
    if (how === 'CẤN TRỪ' && await ctx.startOffset(form)) return;
    let date, amount;
    if (!$('.receipt-amount').value.trim()) { fieldError('receipt-amount', 'Nhập số tiền khách trả.'); return; }
    try { amount = moneyText($('.receipt-amount').value); } catch { fieldError('receipt-amount', model.MONEY_INPUT_HELP); return; }
    if (amount === '0') { fieldError('receipt-amount', 'Số tiền phải lớn hơn 0.'); return; }
    if (unknown) {
      // PHIEU-WEB-01: không rõ ngày thì ngày tượng trưng của tháng khách trả (cuối tháng, không sau hôm nay), cùng luật máy Sheet.
      if (!$('.receipt-month').value) { fieldError('receipt-month', 'Chọn tháng khách trả.'); return; }
      date = CongNoFormat.symbolicDate($('.receipt-month').value, ctx.todayIso());
    } else {
      if (!$('.receipt-date').value.trim()) { fieldError('receipt-date', 'Nhập ngày thu, hoặc tích "Không rõ ngày".'); return; }
      try { date = model.parseCellEdit('event_date', $('.receipt-date').value, null); }
      catch { fieldError('receipt-date', 'Ngày thu phải dạng dd/mm/yyyy.'); return; }
      if (date > ctx.todayIso()) { fieldError('receipt-date', FUTURE_DAY); return; }
    }
    const reference = referenceFields(form).reference ?? null;
    review = { date, method: how, amount, symbolic: unknown, reference: unknown ? CongNoFormat.symbolicReference(reference) : reference };
    paintReview();
    showStep('review');
    focusReview();
  }
  // Bước xem lại (H5): từng ô vừa điền, đứng đúng chỗ của nó ở bước trước; còn nợ trước → sau (từ model) ngay trên nút ghi. Phân bổ từng
  // tháng do server quyết định nên chỉ hiện sau khi ghi.
  function paintReview() {
    const data = ctx.snapshot;
    const plan = model.planReceiptPreview(data.total_outstanding_vnd, review.amount);
    const key = monthKey(review.date), images = ctx.imageEntryCount?.(KEY) ?? 0;
    // Phiếu nghi trùng (PHIEU-TRUNG-01): sổ đã có phiếu chưa hủy cùng số tiền, ngày cách ≤ 31 ngày. Tính lại mỗi lần vẽ (sổ đổi
    // dưới tay thì có thể có phiếu mới); "Vẫn ghi" gắn với đúng phiếu đã hiện, phiếu nghi trùng khác thì hỏi lại.
    const dup = model.nearReceipt(data.receipts ?? [], review.amount, review.date);
    review.dup = dupId(dup);
    const fact = (name, value, cls = '') => `<div${cls}><dt>${name}</dt><dd>${value}</dd></div>`;
    $('.entry-review').innerHTML = `<dl class="entry-sum" tabindex="-1">${fact('Số tiền', `${fmt(review.amount)} <small>đ</small>`, ' class="is-money"')}${fact('Hình thức', escape(CongNoFormat.methodLabel(review.method)))}`
      + fact('Ngày thu', `${escape(dateText(review.date))}${review.symbolic ? ' (ngày tượng trưng)' : ''}${key === ctx.shownMonthKey(data) ? '' : ` · vào sổ T${monthLabel(key)}`}`)
      + `${review.reference ? fact('Ghi chú', escape(review.reference)) : ''}${images ? fact('Chứng từ', `${images} ảnh`) : ''}</dl>`
      + (dup ? askHtml('entry-dup', review.dupOk === review.dup, 'Vẫn ghi, đây là lần trả khác', dupText(dup)) : '')
      // Số nghi nhầm đơn vị (receiptDoubt): phải tích "Đúng số này" mới ghi.
      + (model.receiptDoubt(review.amount) ? askHtml('entry-doubt', review.doubtOk, 'Đúng số này', model.receiptDoubtText(review.amount)) : '')
      + `<p class="cell-error entry-error" role="alert"></p><div class="entry-foot">${dueHtml(plan)}`
      + '<div class="entry-actions"><button type="button" class="entry-back">Sửa lại</button><button type="button" class="receipt-save">Ghi phiếu</button></div></div>';
  }

  // Phiếu của khung này "chưa rõ đã lưu" (mất mạng khi ghi): giữ khóa lệnh và nội dung phiếu đó. Khung chỉ cho Thử lại đúng
  // lệnh này; phiếu sửa lại hay phiếu mới không gửi khi lệnh còn chờ (gửi thì sổ từ chối, Thử lại sẽ ghi phiếu cũ mà báo phiếu
  // mới). Lệnh đã có kết quả ở chỗ khác (Thử lại ở đầu sổ) thì không gửi lại (khóa mới là hai phiếu): đóng khung, báo kiểm danh sách.
  let own = null;   // { key, sent }, hay { key, offset: true } khi là cấn trừ từ sổ khác (followOffset)
  let retrying = false;
  const ownWaiting = 'Phiếu vừa gửi chưa rõ đã lưu chưa. Bấm Thử lại (phiếu không bị ghi hai lần) trước khi sửa hay ghi phiếu khác. <button type="button" class="entry-retry">Thử lại</button>';
  // Phiếu chưa rõ đã có kết quả ở chỗ khác (Thử lại ở đầu sổ): hỏi đúng kết quả của khóa lệnh đó. Đã lưu thì như ghi xong (ảnh
  // nháp đính vào đúng phiếu đó, băng kết quả); bị từ chối thì nói rõ, giữ phiếu để xem lại rồi ghi lại. Không gửi lại tự động.
  async function resolveOwn() {
    // Lệnh khác đang chạy hay chưa rõ: chưa xử lý (đính ảnh nháp vào phiếu lúc này sẽ bị từ chối mà nháp đã xóa).
    if (api.hasPending()) { $('.entry-error').textContent = 'Đang có thao tác khác chưa xong. Chờ xong rồi bấm lại (cần Thử lại thì đóng hộp này, bấm nút ở đầu sổ).'; return false; }
    const result = api.outcomeOf(own.key), sent = own.sent;
    own = null;
    if (result?.status === 'saved') { await done(sent, result.result); return true; }
    if (!result) {
      // Không còn biết kết quả: xóa phiếu khỏi khung để không gửi lại bằng một cú bấm (gửi lại là khóa mới, có thể thành hai phiếu).
      resetForm();
      $('.receipt-amount-error').textContent = 'Chưa biết kết quả phiếu vừa gửi. Kiểm tra danh sách phiếu thu; chưa có thì nhập lại.';
      return false;
    }
    if (result.status === 'stale') paintReview();
    $('.entry-error').textContent = result.status === 'stale' ? 'Phiếu vừa gửi không ghi được vì sổ vừa thay đổi. Xem lại số rồi bấm Ghi phiếu.'
      : `Phiếu vừa gửi không ghi được: ${result.result?.message || 'server từ chối'}. Xem lại rồi bấm Ghi phiếu.`;
    return false;
  }
  // Cấn trừ từ sổ khác (so-khach-v7-offset-ui.js) chưa rõ đã ghi: cũng là lệnh của khung, đứng ở bước nhập. Các ô khóa nhưng còn thấy số, chỉ
  // cho Thử lại. Theo đúng khóa lệnh đó tới khi có kết quả, dù bấm Thử lại ở đây hay ở đầu sổ, khung đang mở hay đóng. `refused` trả lý
  // do, hoặc null khi câu trả lời không cho biết lệnh đã ghi hay chưa: xóa số khỏi khung như resolveOwn.
  const offsetLost = 'Chưa rõ cấn trừ đã lưu chưa (mất kết nối). Bấm Thử lại: cấn trừ không bị ghi hai lần. <button type="button" class="entry-retry">Thử lại</button>';
  const offsetWaiting = 'Cấn trừ vừa gửi chưa rõ đã lưu chưa. Bấm Thử lại (không bị ghi hai lần) trước khi sửa hay ghi phiếu khác. <button type="button" class="entry-retry">Thử lại</button>';
  function offsetNote(html) {
    $('.entry-offset-note')?.remove();
    if (html) $('.entry-form').insertAdjacentHTML('afterbegin', `<p class="entry-note entry-offset-note" role="alert">${html}</p>`);
    for (const node of drawer.querySelectorAll('.entry-field,.offset-slot,.entry-more')) node.inert = Boolean(own);
    showStep('form');
    paintDraft();
    if (html && isOpen()) $(own ? '.entry-retry' : '.receipt-amount').focus();
  }
  function followOffset(saved, refused) {
    const key = api.pendingKey();
    own = { key, offset: true };
    offsetNote(offsetLost);
    api.afterRetry(key).then(outcome => {
      own = null;
      if (outcome.status === 'saved') { saved(outcome); return; }
      const why = refused(outcome);
      if (!why) resetForm();
      offsetNote(why ? `Cấn trừ vừa gửi không ghi được: ${escape(why)}. Xem lại số rồi ghi lại.`
        : 'Chưa biết kết quả cấn trừ vừa gửi. Kiểm tra danh sách phiếu thu; chưa có thì nhập lại.');
    });
  }
  async function save() {
    if (saving || !review) return;
    if (own) {
      if (api.pendingKey() !== own.key) await resolveOwn();
      else $('.entry-error').innerHTML = ownWaiting;
      return;
    }
    // Phiếu nghi trùng (PHIEU-TRUNG-01): phải tích "Vẫn ghi" cho đúng phiếu đang hiện mới gửi.
    if (review.dup && review.dupOk !== review.dup) {
      $('.entry-error').textContent = 'Tích "Vẫn ghi, đây là lần trả khác" thì mới ghi được.';
      $('.entry-dup-ok')?.focus();
      return;
    }
    // Số nghi nhầm đơn vị (receiptDoubt): phải tích "Đúng số này" mới gửi. Xác nhận giữ trong phiếu đang
    // xem lại, sổ đổi rồi vẽ lại bước xem lại thì không phải tích lại.
    if (model.receiptDoubt(review.amount) && !review.doubtOk) {
      $('.entry-error').textContent = 'Tích "Đúng số này" thì mới ghi được.';
      $('.entry-doubt-ok')?.focus();
      return;
    }
    // Còn lệnh khác chưa rõ kết quả (hay chuỗi giá đang ghi): không gửi phiếu. Gửi thì sổ từ chối, mà khung này lại tưởng
    // phiếu là lệnh "chưa rõ" và Thử lại ở đây sẽ chạy tiếp lệnh kia rồi báo đã ghi phiếu.
    if (api.hasPending()) {
      $('.entry-error').textContent = 'Còn thao tác khác chưa xong hoặc chưa rõ đã lưu. Đóng hộp này (chữ đã gõ vẫn giữ), xong việc đó (nút Thử lại ở đầu sổ) rồi ghi phiếu.';
      return;
    }
    saving = true;
    // Đang gửi thì khóa cả Sửa lại; mạng chậm quá nửa giây thì nút nói đang ghi, để hộp không trông như đứng hình.
    const button = $('.receipt-save'), label = button.textContent, locked = [button, $('.entry-back')];
    for (const node of locked) node.disabled = true;
    const slow = setTimeout(() => { button.textContent = 'Đang ghi…'; }, 500);
    const sent = review;
    try {
      const result = await submit('receipt', { date: sent.date, method: sent.method, amount_vnd: sent.amount,
        ...(sent.reference ? { reference: sent.reference } : {}) });
      await settle(sent, result);
    } finally {
      clearTimeout(slow);
      saving = false;
      button.textContent = label;
      for (const node of locked) node.disabled = false;
      // Nút bị khóa thì mất tiêu điểm: chưa ghi được thì trả về bản tóm tắt, để phím vẫn ở trong hộp.
      if (isOpen() && step === 'review' && !drawer.contains(document.activeElement)) focusReview();
    }
  }
  // Kết quả lệnh ghi: lưu được thì xong; ngày sau hôm nay về ô Ngày; sổ đổi thì xem lại số mới; mất mạng thì Thử lại cùng lệnh
  // (cùng khóa chống trùng, không ghi hai lần).
  async function settle(sent, result) {
    const outcome = api.lastOutcome();
    if (outcome?.status === 'saved') { await done(sent, outcome.result); return; }
    // Có kết quả dứt khoát mà không lưu (bị từ chối): phiếu này không còn "chưa rõ", lần Ghi phiếu sau là phiếu mới.
    if (outcome?.status !== 'unknown' && !api.hasPending()) own = null;
    result ??= outcome?.result;
    if (result?.error === 'FUTURE_RECEIPT_DATE') { review = null; showStep('form'); fieldError('receipt-date', FUTURE_DAY); return; }
    if (outcome?.status === 'stale') { paintReview(); $('.entry-error').textContent = 'Sổ vừa thay đổi. Xem lại số rồi bấm Ghi phiếu lần nữa.'; return; }
    const box = $('.entry-error');
    if (outcome?.status === 'unknown' || api.hasPending()) {
      const key = api.pendingKey();
      own = key ? { key, sent } : null;
      box.innerHTML = 'Chưa rõ phiếu đã lưu chưa (mất kết nối). Bấm Thử lại: phiếu không bị ghi hai lần. <button type="button" class="entry-retry">Thử lại</button>';
      return;
    }
    box.textContent = result?.message || 'Không ghi được phiếu. Thử lại.';
  }
  async function done(sent, result) {
    own = null;
    const pid = result?.pid ?? null;
    const images = pid ? await ctx.afterReceiptSaved?.(KEY, pid) : null;
    resetForm();
    // Người dùng đã tự đóng hộp từ lúc còn đang gửi để làm việc khác: không đổi tháng, không kéo tiêu điểm khỏi ô đang gõ.
    const here = isOpen();
    showBox(drawer, false);
    highlightPid = pid;
    lastSaved = { pid, date: sent.date, amount: sent.amount, duplicate: Boolean(result?.duplicate_reference), imageText: images?.text ?? '',
      todo: Boolean(images?.todo || result?.duplicate_reference),
      allocations: Array.isArray(result?.allocations) ? result.allocations : [], untilBook: true };
    showNotice('');   // băng kết quả thay câu "Đã lưu."
    if (here) ctx.showMonth(monthKey(sent.date));
    paintStrip();
    countStrip();
    markJustSaved();
    if (here) focusOpener();
  }
  // Dòng phiếu chỉ có sau khi sổ về. Tô một lần khi dòng xuất hiện, cuộn vừa đủ. Cuộn tức thì: cuộn mượt thì lệnh cuộn sau đó mất tác dụng.
  function flashReceipt(pid) {
    const row = root.querySelector(`td.receipt[data-pid="${CSS.escape(pid)}"][data-field="date"]`)?.closest('tr');
    if (!row) return false;
    ctx.openPays(row);
    row.classList.add('just-saved');
    row.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    setTimeout(() => row.classList.remove('just-saved'), 3000);
    return true;
  }
  function markJustSaved() {
    if (highlightPid && typeof root.querySelector === 'function' && flashReceipt(highlightPid)) highlightPid = null;
  }

  // Băng kết quả nổi ở đáy màn nên bảng không nhảy chỗ: phần trừ nợ lấy từ phiếu trong sổ vừa tải (đúng số server). Phiếu đã hủy thì băng
  // tắt; không ai bấm thì sau 12 giây băng tự tắt, đang rê chuột hay đứng ở nút của băng thì chờ. Hủy phiếu lúc nào cũng còn ở ⋯ của phiếu.
  // Băng còn việc cho người (ảnh chưa lưu, ghi chú hay ảnh trùng phiếu khác) thì ở lại tới khi bấm Đóng: không chỗ nào khác báo lại.
  const STRIP_MS = 12000;
  let stripTimer = 0;
  function countStrip() {
    clearTimeout(stripTimer);
    if (lastSaved?.todo) return;
    stripTimer = setTimeout(() => {
      if (root.querySelector('.saved-strip:is(:hover,:focus-within)')) { countStrip(); return; }
      lastSaved = null; paintStrip();
    }, STRIP_MS);
  }
  function paintStrip() {
    root.querySelector('.saved-strip')?.remove();
    if (!lastSaved || typeof root.querySelector !== 'function') return;
    const receipt = (ctx.snapshot?.receipts ?? []).find(row => row.pid === lastSaved.pid);
    if (receipt?.voided_by_event != null) { lastSaved = null; return; }
    // Phiếu chưa có trong sổ: băng dùng phần trừ nợ của chính lệnh ghi. Sổ về rồi mà không thấy phiếu thì tắt băng.
    if (!receipt && !lastSaved.untilBook) { lastSaved = null; return; }
    if (receipt) lastSaved.untilBook = false;
    const lines = (receipt ? receipt.allocations ?? [] : lastSaved.allocations ?? []).filter(line => line.superseded_by_event == null);
    const debt = lines.filter(line => line.kind !== 'advance').map(line => `T${monthLabel(monthKey(line.month))} ${fmt(line.amount_vnd)}`);
    const advance = lines.filter(line => line.kind === 'advance').map(line => `ứng trước ${fmt(line.amount_vnd)}`);
    const text = [`Đã ghi phiếu${lastSaved.pid ? ` ${lastSaved.pid}` : ''}`, `${fmt(receipt?.amount_vnd ?? lastSaved.amount)} đ`, `ngày ${dateText(receipt?.date ?? lastSaved.date)}`,
      ...(debt.length ? [`trừ nợ ${debt.join(' · ')}`] : []), ...advance].join(' · ')
      + (lastSaved.duplicate ? '. Ghi chú trùng với phiếu khác trong sổ.' : '.') + (lastSaved.imageText ? ` ${lastSaved.imageText}` : '');
    root.querySelector('.book-bar')?.insertAdjacentHTML('afterend', `<div class="saved-strip" role="status"><span>${escape(text)}</span>`
      + (lastSaved.pid ? `<button type="button" class="saved-void" data-pid="${escape(lastSaved.pid)}">Hủy phiếu vừa ghi</button>` : '')
      + '<button type="button" class="saved-close">Đóng</button></div>');
  }
  // "Hủy phiếu vừa ghi" (H3): hộp hủy phiếu giữa màn (NUT-XOA-DONG-02, lý do bắt buộc) với lý do điền sẵn, sửa được.
  function voidJustSaved(pid) {
    const receipt = (ctx.snapshot?.receipts ?? []).find(row => row.pid === pid);
    if (!receipt) return;
    ctx.showMonth(monthKey(receipt.date));
    root.querySelector(`.row-more[data-more="receipt:${CSS.escape(pid)}"]`)?.scrollIntoView({ block: 'center' });
    ctx.askRows({ receipt: pid, reason: VOID_REASON }, { back: '.saved-void' });
  }

  root.addEventListener('click', event => {
    const from = event.target.closest('.entry-open,.recap-open');
    if (from) { opener = from.matches('.recap-open') ? '.recap-open' : '.entry-open'; open(); return; }
    if (event.target.closest('.saved-close')) { lastSaved = null; paintStrip(); return; }
    const undo = event.target.closest('.saved-void');
    if (undo) voidJustSaved(undo.dataset.pid);
  });
  if (drawer) {
    // Nút Ghi phiếu đứng đúng chỗ nút Xem lại: cú thứ hai của một lần bấm đúp (chạm đúp trên điện thoại) không được ghi phiếu.
    const slipped = event => event.detail > 1 || (event.pointerType === 'touch' && event.timeStamp - reviewAt < 500);
    drawer.addEventListener('click', async event => {
      if (!event.target.closest('.entry-more')) closeMenu();
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      if (button.matches('.entry-close')) close();
      else if (button.matches('.entry-next')) await next();
      else if (button.matches('.entry-today')) {   // người dùng chốt 25/12/2026: ô Ngày thu để trống, hôm nay là một cú bấm
        $('.receipt-date').value = dateText(ctx.todayIso());
        $('.receipt-date-error').textContent = '';
        paintDraft();
        if (event.pointerType !== 'touch') $('.receipt-date').focus();   // Enter tiếp là xem lại; chạm thì khỏi bật bàn phím
      }
      else if (button.matches('.entry-clear') && !own) { ctx.imageEntryClear?.(KEY); resetForm(); paintImages(); $('.receipt-amount').focus(); }
      else if (button.matches('.entry-offset')) {
        closeMenu();
        $('.receipt-method[value="CẤN TRỪ"]').checked = true;
        paintDraft();
        await ctx.openOffsetSource($('.entry-form'));
      }
      else if (button.matches('.entry-back')) {
        // Phiếu chưa rõ: không cho sửa (sửa rồi Thử lại sẽ lẫn ảnh và số của hai phiếu); có kết quả rồi thì xử lý kết quả trước.
        if (own) { if (api.pendingKey() !== own.key) await resolveOwn(); else $('.entry-error').innerHTML = ownWaiting; return; }
        review = null; showStep('form'); $('.receipt-amount').focus();
      }
      else if (button.matches('.receipt-save')) { if (!slipped(event)) await save(); }
      else if (button.matches('.entry-retry')) {
        // Lệnh đang chờ không còn là phiếu của khung (đã xong ở đầu sổ, hay là lệnh khác): không chạy lệnh đó từ đây.
        if (!own || retrying) return;
        if (api.pendingKey() !== own.key) { if (!own.offset) await resolveOwn(); return; }   // cấn trừ: kết quả đang về (followOffset)
        retrying = true;
        const { sent, offset } = own;
        for (const node of drawer.querySelectorAll('.entry-retry')) node.disabled = true;
        try {
          await api.retry();
          if (!offset) await settle(sent, undefined); else if (own) offsetNote(offsetLost);   // vẫn chưa rõ
        } finally { retrying = false; }
      }
    });
    drawer.addEventListener('keydown', async event => {
      // Giữ phím Enter không tự bấm Ghi phiếu khi vừa sang bước xem lại.
      if (event.key === 'Enter' && event.repeat) { event.preventDefault(); return; }
      if (event.key === 'Escape') {
        if (drawer.querySelector('.offset-picker')) return;   // Esc đóng danh sách chọn sổ trước (offset-ui)
        event.preventDefault();
        if (ctx.closeDraftImage?.()) return;                  // rồi tới ảnh đang xem lớn cạnh hộp
        if (closeMenu()) { $('.entry-more>summary').focus(); return; }
        if (saving) return;
        if (step === 'review' && own) {   // như nút Sửa lại: phiếu chưa rõ không về bước nhập
          if (api.pendingKey() !== own.key) await resolveOwn(); else $('.entry-error').innerHTML = ownWaiting;
          return;
        }
        if (step === 'review') { review = null; showStep('form'); $('.receipt-amount').focus(); }
        else close();
        return;
      }
      if (event.key !== 'Enter') return;
      if (event.target.matches('.receipt-amount,.receipt-method,.receipt-date,.receipt-month,.receipt-unknown,.receipt-reference')) { event.preventDefault(); await next(); }
    });
    drawer.addEventListener('input', event => {
      // Sửa ô thì lỗi cũ của ô đó tắt ngay (không đợi lần Xem lại sau); số tiền hiện số đã hiểu có nhóm nghìn.
      if (event.target.matches('.entry-doubt-ok') && review) { review.doubtOk = event.target.checked; $('.entry-error').textContent = ''; return; }
      if (event.target.matches('.entry-dup-ok') && review) { review.dupOk = event.target.checked ? review.dup : null; $('.entry-error').textContent = ''; return; }
      if (event.target.matches('.receipt-date')) $('.receipt-date-error').textContent = '';
      if (event.target.matches('.receipt-amount')) { $('.receipt-amount-error').textContent = ''; paintAmountHint(); }
      paintDraft();
    });
    drawer.addEventListener('change', event => {
      if (event.target.matches('.receipt-unknown')) { paintUnknown(); (event.target.checked ? $('.receipt-month') : $('.receipt-date')).focus(); }
      if (event.target.matches('.receipt-month')) { $('.receipt-month-error').textContent = ''; paintSymbolicHint(); }
      paintDraft();
    });
    // Rời ô Số tiền: số đọc được thì ghi lại có nhóm nghìn (cùng số, dễ soát thừa thiếu số 0); chưa đọc được thì giữ nguyên chữ gõ.
    drawer.addEventListener('focusout', event => {
      if (!event.target.matches('.receipt-amount')) return;
      const shown = model.readMoneyInput(event.target.value);
      if (shown) event.target.value = shown;
      paintAmountHint();
    });
  }

  const entryButton = on => `<button type="button" class="entry-open" ${on ? '' : 'disabled'}>+ Ghi phiếu thu</button>`;
  // PHIEU-WEB-01 mục 4: trang Thu chi mở sổ với ?ghi-phieu=1 và để phiếu nháp (ngày, số tiền, tham chiếu đọc từ tin/ảnh) trong
  // sessionStorage. Lần vẽ đầu: đúng sổ, nháp còn mới (dưới 15 phút) thì mở khung và điền sẵn; người xem lại rồi tự bấm ghi.
  // Nháp dùng một lần; ngày sau hôm nay thì không điền ngày. Trang Hỏi đáp dùng cùng đường cho phiếu bot soạn (HOI-LAM-01 mục 1,
  // `nguon: 'hoi-dap'`): chỉ khác dòng ghi chú trong khung.
  let fromThuChi = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ghi-phieu') === '1';
  function takeDraft() {
    let draft;
    try { draft = JSON.parse(sessionStorage.getItem('webdebit:phieu-nhap') ?? 'null'); sessionStorage.removeItem('webdebit:phieu-nhap'); } catch { draft = null; }
    try { const url = new URL(location.href); url.searchParams.delete('ghi-phieu'); history.replaceState(history.state, '', url); } catch { /* giữ địa chỉ */ }
    if (!draft || String(draft.customerId) !== String(customerId) || !(Date.now() - draft.at < 15 * 60 * 1000)) return null;
    return draft;
  }
  async function openFromThuChi() {
    fromThuChi = false;
    const draft = takeDraft();
    if (!draft || !active() || isOpen()) return;
    await open();
    if (step !== 'form' || own) return;
    resetForm();
    // Nháp không có ngày đọc được thì để trống cho người gõ.
    $('.receipt-date').value = /^\d{4}-\d\d-\d\d$/.test(draft.date ?? '') && draft.date <= ctx.todayIso() ? dateText(draft.date) : '';
    if (/^[1-9][0-9]*$/.test(draft.amount ?? '')) $('.receipt-amount').value = fmt(draft.amount);
    $('.receipt-reference').value = String(draft.reference ?? '').slice(0, 500);
    paintAmountHint();
    const note = $('.entry-from');
    note.textContent = draft.nguon === 'hoi-dap'
      ? 'Điền sẵn từ Hỏi đáp (bot soạn, chưa ghi). Kiểm đúng sổ, ngày và số tiền với chứng từ rồi bấm Xem lại.'
      : 'Điền sẵn từ Thu chi (tin, ảnh Zalo). Kiểm ngày và số tiền với chứng từ rồi bấm Xem lại.';
    note.hidden = false;
    paintDraft();
    $('.receipt-amount').focus();
  }
  function entryAfterRender() { paintStrip(); markJustSaved(); paintImages(); if (fromThuChi) openFromThuChi(); }
  // Ảnh dán khi không đứng ở ô nhập nào: vào khung Ghi phiếu thu (mở khung nếu đang đóng); sổ chưa ghi được thì null.
  function entryImageKey() {
    if (!active() || !drawer) return null;
    if (!isOpen()) open();
    return KEY;
  }
  // Ảnh của phiếu đang nhập xem lớn cạnh hộp, trong cùng hộp chặn: vừa nhìn ảnh vừa gõ số (so-khach-v7-images-ui.js).
  const entryBox = () => drawer;
  // Cấn trừ ghi xong (so-khach-v7-offset-ui.js): khung về trống và đóng.
  function afterOffsetSaved() {
    if (!drawer?.firstChild) return;
    resetForm();
    if (isOpen()) showBox(drawer, false);   // Thử lại ở đầu sổ thì khung có thể đang đóng
  }
  // Hộp Sửa phiếu thu (so-khach-v7-sua-phieu-hop-ui.js) dựng từ cùng các mảnh này.
  const entryKit = { showBox, methodRow, dueHtml, askHtml, dupId, dupText, flashReceipt };
  Object.assign(ctx, { entryButton, entryAfterRender, entryImageKey, entryBox, afterOffsetSaved, followOffset, entryKit });
};
