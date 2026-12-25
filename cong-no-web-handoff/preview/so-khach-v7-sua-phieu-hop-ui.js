/* Sổ khách V7 bản live — hộp Sửa phiếu thu (SUA-PHIEU-01), mở từ ⋯ → Chỉnh sửa của phiếu: số tiền, hình thức, ngày, ghi chú và ảnh ở một chỗ,
 * cùng khung và cùng các mảnh với hộp Ghi phiếu thu (ctx.entryKit, so-khach-v7-entry-ui.js). Một bước: đổi số tiền, ngày thì ghi "Trước: …" dưới ô,
 * còn nợ trước → sau đứng trên nút Lưu. Mọi ô đi trong một lệnh, chỉ gửi ô đã đổi; máy chủ phân bổ lại các phiếu theo nợ cũ trước. Ảnh thì lưu
 * ngay khi đính, như ở khung xem ảnh. Esc, Thôi, ✕ bỏ chữ vừa gõ, như Esc ở ô sửa tại chỗ (so-khach-v7-sua-phieu-ui.js).
 * Khoản cấn trừ hai sổ không vào đây: số tiền theo cặp, chỉ đổi ngày. Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).payedit = ctx => {
  'use strict';
  const { root, model, api, live, customerId, escape, fmt, dateText, monthKey, monthLabel, moneyText, showNotice } = ctx;
  const { receiptNote, receiptReference } = CongNoFormat;
  const FIELDS = ['amount_vnd', 'method', 'date', 'reference'];
  const CHANGED = 'Sổ vừa thay đổi. Xem lại số rồi bấm Lưu lần nữa.';
  const UNREAD = 'Không tải được sổ mới nên chưa lưu. Tải lại trang rồi sửa lại phiếu.';
  let box = null;       // hộp đang mở
  let base = null;      // phiếu mà các ô đang so với: lúc mở hộp, hoặc bản mới nhất khi sổ vừa đổi
  let state = 'form';   // 'form' · 'sending': chờ máy chủ · 'unknown': mất mạng, chưa rõ đã lưu · 'gone': phiếu đã hủy ở nơi khác
  let agreed = new Set();   // câu hỏi đã tích, gắn với đúng phiếu nghi trùng, đúng số tiền hay đúng nội dung nơi khác vừa ghi
  let theirs = new Set();   // ô đang sửa mà nơi khác cũng vừa sửa: phải cho thấy nội dung của họ rồi mới ghi đè
  const $ = selector => box.querySelector(selector);
  const receipts = () => ctx.snapshot?.receipts ?? [];
  const rowOf = pid => receipts().find(row => row.pid === pid);
  const boxOf = { amount_vnd: 'receipt-amount', date: 'receipt-date', reference: 'receipt-reference' };
  ctx.busyChecks.push(() => Boolean(box));   // tạm dừng tự cập nhật, để số trước → sau không đổi dưới tay
  // Đóng tab: hỏi theo chữ trong ô, không theo nút Lưu. Nút còn tắt lúc đang gửi, và lúc bị từ chối mà sổ mới chưa đọc về.
  ctx.leaveChecks.push(() => Boolean(box) && state !== 'gone' && unsaved());

  const html = () => `<header><div><h2 id="edit-receipt-title">Sửa phiếu thu</h2><p class="entry-who">${escape(live.customerName(customerId) ?? '')}</p></div>
      <button type="button" class="edit-close" title="Đóng" aria-label="Đóng">${SoKhachV7ImageViewerHtml.icon('close')}</button></header>
    <div class="entry-body"><div class="entry-form">
      <div class="entry-field"><label class="sr-only" for="edit-amount">Số tiền</label><div class="entry-cash"><input id="edit-amount" class="receipt-amount" placeholder="Số tiền" inputmode="numeric" autocomplete="off"></div>
        <div class="entry-notes"><span class="cell-error receipt-amount-error" role="status"></span><span class="edit-was" data-was="amount_vnd" role="status"></span></div></div>
      <div class="entry-field">${ctx.entryKit.methodRow('edit-method', base.method)}</div>
      <div class="entry-field"><label class="sr-only" for="edit-day">Ngày thu</label><div class="entry-date"><input id="edit-day" class="receipt-date" placeholder="dd/mm/yyyy" inputmode="numeric" autocomplete="off"><button type="button" class="entry-today">Hôm nay</button></div>
        <div class="entry-notes"><span class="cell-error receipt-date-error" role="status"></span><span class="edit-was" data-was="date" role="status"></span></div></div>
      <div class="entry-field"><label class="sr-only" for="edit-reference">Ghi chú</label><input id="edit-reference" class="receipt-reference" placeholder="Ghi chú" maxlength="500" autocomplete="off"><div class="entry-images"></div></div>
      <div class="entry-foot"><div class="edit-due"></div><div class="edit-asks"></div><p class="cell-error entry-error" role="alert"></p><div class="entry-actions"><button type="button" class="edit-close">Thôi</button><button type="button" class="receipt-save">Lưu</button></div></div>
    </div></div>`;

  // Điền một ô theo phiếu `row`.
  function fill(field, row) {
    if (field === 'method') { for (const radio of box.querySelectorAll('.edit-method')) radio.checked = radio.value === row.method; return; }
    $(`.${boxOf[field]}`).value = field === 'amount_vnd' ? fmt(row.amount_vnd) : field === 'date' ? dateText(row.date) : receiptNote(row.reference).text;
  }
  // Các ô đang gõ. `bad`: ô chưa đọc được { ô: câu lỗi }, theo thứ tự trên hộp.
  function read() {
    const next = { method: $('.edit-method:checked')?.value ?? base.method }, bad = {};
    const amount = $('.receipt-amount').value.trim(), day = $('.receipt-date').value.trim();
    try { next.amount_vnd = moneyText(amount); } catch { bad.amount_vnd = model.MONEY_INPUT_HELP; }
    if (!amount) bad.amount_vnd = 'Nhập số tiền khách trả.';
    else if (next.amount_vnd === '0') bad.amount_vnd = 'Số tiền phải lớn hơn 0.';
    try { next.date = model.parseCellEdit('event_date', day, null); } catch { bad.date = 'Ngày thu phải dạng dd/mm/yyyy.'; }
    if (!day) bad.date = 'Nhập ngày thu.';
    else if (next.date > ctx.todayIso()) bad.date = 'Ngày thu không được sau hôm nay.';
    next.reference = receiptReference(base.reference, $('.receipt-reference').value) ?? '';
    return { next, bad };
  }
  const changes = ({ next, bad }) => Object.fromEntries(FIELDS.filter(field => !bad[field] && next[field] !== (base[field] ?? '')).map(field => [field, next[field]]));
  // Còn ô khác với phiếu trong sổ, kể cả ô chưa đọc được.
  const unsaved = (typed = read()) => Object.keys({ ...changes(typed), ...typed.bad }).length > 0;

  function paint() {
    const typed = read(), diff = changes(typed), amount = $('.receipt-amount').value.trim(), shown = model.readMoneyInput(amount);
    const was = (field, parts) => { $(`[data-was="${field}"]`).textContent = parts.filter(Boolean).join(' · '); };
    was('amount_vnd', [shown && shown !== amount && `Hiểu là ${shown} đ`, diff.amount_vnd && `Trước: ${fmt(base.amount_vnd)}`]);
    const month = diff.date && monthKey(diff.date);
    was('date', [diff.date && `Trước: ${dateText(base.date)}`, month && month !== monthKey(base.date) && `phiếu sang T${monthLabel(month)}`]);
    // Tổng nợ và số cũ của phiếu lấy cùng một bản sổ: sổ có thể vừa đọc lại sau lúc mở hộp.
    const now = (rowOf(base.pid) ?? base).amount_vnd;
    $('.edit-due').innerHTML = ctx.entryKit.dueHtml(model.planReceiptPreview(ctx.snapshot.total_outstanding_vnd, diff.amount_vnd ?? now, now));
    $('.receipt-save').disabled = state !== 'form' || !unsaved(typed);
  }
  const paintImages = () => { $('.entry-images').innerHTML = ctx.imageEditBox?.(rowOf(base.pid) ?? base) ?? ''; };
  const error = text => { $('.entry-error').textContent = text; };
  const RETRY = '<button type="button" class="entry-retry">Thử lại</button>';
  // Lệnh khác (thường là ảnh vừa dán) mất mạng lúc hộp đang mở: câu báo và Thử lại ở đầu sổ nằm sau hộp, nên hộp có của mình.
  const stuck = () => api.hasPending() && !api.sending() && !api.progress()?.running;
  const tellStuck = (first = '') => { if (state === 'form' && stuck()) $('.entry-error').innerHTML = `${first}Ảnh hay thao tác vừa gửi chưa rõ đã lưu chưa (mất kết nối). Bấm Thử lại trước rồi làm tiếp. ${RETRY}`; };
  const offerRetry = () => { tellStuck(); $('.entry-retry').focus(); };
  const focusActions = () => ($('.receipt-save').disabled ? $('.entry-actions .edit-close') : $('.receipt-save')).focus();
  // Câu mời Thử lại còn đúng khi gõ tiếp, nên ở lại; các câu khác tắt.
  function clearErrors() { for (const node of box.querySelectorAll('.cell-error')) if (!node.querySelector('.entry-retry')) node.textContent = ''; }
  function fieldError(field, text) { $(`.${boxOf[field]}-error`).textContent = text; $(`.${boxOf[field]}`).focus(); }

  // Như khung Ghi phiếu thu: phiếu nghi trùng (PHIEU-TRUNG-01) và số nghi nhầm đơn vị thì phải tích mới lưu. Chỉ hỏi điều do lần sửa này sinh ra:
  // hai phiếu vốn đã giống nhau thì sửa ghi chú, đổi ngày không bị hỏi lại. Nơi khác vừa sửa đúng ô đang sửa thì cũng phải tích mới ghi đè.
  function questions(diff) {
    const list = [], clash = FIELDS.filter(field => field in diff && theirs.has(field)).map(field => said[field](base));
    if (clash.length) list.push({ name: 'entry-over', key: `đè ${clash.join('|')}`, title: 'Vẫn lưu đè', why: `Phiếu vừa được sửa ở nơi khác: ${clash.join(' · ')}` });
    if (!diff.amount_vnd && !diff.date) return list;
    const { dupId, dupText } = ctx.entryKit, others = receipts().filter(row => row.pid !== base.pid);
    const dup = model.nearReceipt(others, diff.amount_vnd ?? base.amount_vnd, diff.date ?? base.date);
    if (dup && dupId(dup) !== dupId(model.nearReceipt(others, base.amount_vnd, base.date))) list.push({ name: 'entry-dup', key: `dup ${dupId(dup)}`, title: 'Vẫn lưu, đây là lần trả khác', why: dupText(dup) });
    if (diff.amount_vnd && model.receiptDoubt(diff.amount_vnd)) list.push({ name: 'entry-doubt', key: `số ${diff.amount_vnd}`, title: 'Đúng số này', why: model.receiptDoubtText(diff.amount_vnd) });
    return list;
  }
  const said = { amount_vnd: row => `số tiền ${fmt(row.amount_vnd)}`, method: row => `hình thức ${CongNoFormat.methodLabel(row.method)}`, date: row => `ngày ${dateText(row.date)}`,
    reference: row => (row.reference ? `ghi chú "${receiptNote(row.reference).text}"` : 'đã xóa ghi chú') };
  // Còn câu chưa tích thì hiện ra và trả true. Tiêu điểm nằm ở ô tích, nên Enter bấm theo đà không lưu.
  function ask(diff) {
    const asks = questions(diff);
    if (asks.every(item => agreed.has(item.key))) return false;
    $('.edit-asks').innerHTML = asks.map(item => ctx.entryKit.askHtml(item.name, agreed.has(item.key), item.title, item.why)).join('');
    box.querySelectorAll('.edit-asks input').forEach((input, index) => { input.dataset.key = asks[index].key; });
    const first = $('.edit-asks input:not(:checked)');
    error(`Tích "${first.nextElementSibling.textContent}" thì mới lưu được.`);
    first.focus();
    return true;
  }

  // Khóa các ô trong lúc gửi; chưa rõ kết quả thì vẫn đóng được hộp, câu báo và Thử lại còn ở đầu sổ.
  function lock(next) {
    state = next;
    for (const node of box.querySelectorAll('.entry-form :is(input,button),.edit-close')) node.disabled = next !== 'form' && !(node.matches('.edit-close') && next !== 'sending');
    paint();
    // Khóa ô làm con trỏ rơi ra ngoài hộp, Esc hết tác dụng: đưa về khung hộp, không về nút Lưu để Enter đang giữ không lưu luôn.
    if (next !== 'sending' && document.activeElement === document.body) box.focus({ preventScroll: true });
  }
  // Sổ vừa đọc lại: ô chưa đụng tới theo số mới của phiếu, ô đang sửa giữ chữ đã gõ. Trả true khi phiếu đã khác bản đang so, để không ghi đè
  // điều người dùng chưa thấy.
  function rebase() {
    const now = rowOf(base.pid);
    if (!now || now.voided_by_event != null) { lock('gone'); error('Phiếu này vừa bị hủy ở nơi khác. Đóng hộp rồi xem lại danh sách phiếu.'); return true; }
    const typed = read(), diff = changes(typed);
    const differs = FIELDS.some(field => (now[field] ?? '') !== (base[field] ?? ''));
    for (const field of Object.keys(diff)) if ((now[field] ?? '') !== (base[field] ?? '')) theirs.add(field);
    base = now;
    for (const field of FIELDS) if (!(field in diff) && !typed.bad[field]) fill(field, now);
    paint();
    return differs;
  }
  // Sau rebase(): chưa lưu, nói cho người dùng biết phiếu vừa đổi. Trả true khi tiêu điểm đã đặt vào câu phải tích.
  function review() {
    if (state === 'gone') return false;
    lock('form');
    const diff = changes(read());
    if (!Object.keys(diff).length) error('Phiếu đã có đúng nội dung này, không còn gì để lưu.');
    else if (ask(diff)) return true;
    else error(CHANGED);
    return false;
  }

  async function save() {
    if (state !== 'form') return;
    clearErrors();
    const typed = read(), wrong = Object.keys(boxOf).find(field => typed.bad[field]), diff = changes(typed);
    if (wrong) { fieldError(wrong, typed.bad[wrong]); return; }
    if (!Object.keys(diff).length) return;
    if (ask(diff)) return;
    if (!api.snapshot()) { error(UNREAD); return; }
    if (stuck()) { offerRetry(); return; }
    if (api.hasPending()) { error('Còn thao tác khác chưa xong. Chờ xong rồi bấm Lưu.'); return; }
    const sent = { box, before: base, diff }, button = $('.receipt-save');
    lock('sending');
    const slow = setTimeout(() => { button.textContent = 'Đang lưu…'; }, 500);
    let key;
    try {
      // Ô ở sổ còn đang ghi, ảnh vừa dán chen vào trước: chờ hết. Không dùng api.settle(): nó chờ cả lần đọc màu Sheet ở nền, có khi vài giây.
      // Không có await nào giữa lần hỏi cuối và lúc gửi, nên không ai chen được nữa.
      while (api.saving() || api.sending()) await new Promise(done => { setTimeout(done, 20); });
      if (stuck()) { lock('form'); offerRetry(); return; }
      if (!api.snapshot()) { lock('form'); error(UNREAD); return; }
      // Sổ đọc lại trong lúc chờ có thể thêm câu phải hỏi (nơi khác vừa ghi phiếu giống), dù phiếu này không đổi.
      if (rebase() || questions(diff).some(item => !agreed.has(item.key))) { review(); return; }
      const sending = api.submit('receiptMeta', { pid: base.pid, ...diff });
      key = api.pendingKey();
      await sending;
    } catch (problem) { lock('form'); error(CongNoNet.messageOf(problem)); return; }
    finally { clearTimeout(slow); button.textContent = 'Lưu'; }
    const known = api.outcomeOf(key);
    if (known) { finish(sent, known); return; }
    // Mất mạng: Thử lại gửi đúng lệnh cũ (cùng khóa), bấm ở đây hay ở đầu sổ đều được.
    lock('unknown');
    $('.entry-error').innerHTML = 'Chưa rõ đã lưu chưa (mất kết nối). Bấm Thử lại: phiếu không bị sửa hai lần. ' + RETRY;
    $('.entry-retry').focus();
    api.afterRetry(key).then(result => finish(sent, result));
  }

  function finish({ box: mine, before, diff }, { status, result, unread }) {
    const here = box === mine, { pid } = before;
    if (status === 'saved') {
      if (here) close();
      const moved = diff.date && monthKey(diff.date) !== monthKey(before.date);
      const facts = [diff.amount_vnd && `${fmt(before.amount_vnd)} → ${fmt(diff.amount_vnd)} đ`, moved && `chuyển sang tháng ${monthLabel(monthKey(diff.date))}`].filter(Boolean).join(' · ');
      showNotice(`Đã sửa phiếu ${pid}${facts ? `: ${facts}` : ''}.${result?.duplicate_reference ? ' Ghi chú trùng với phiếu khác trong sổ.' : ''}`
        + (unread ? ' Chưa tải lại được sổ nên màn còn số cũ. Tải lại trang rồi kiểm tra.' : ''));
      ctx.entryKit.flashReceipt(pid);
      return;
    }
    const why = status === 'stale' ? live.stale : result?.message ?? 'Không lưu được thao tác.';
    if (!here) { showNotice(`Chưa sửa phiếu ${pid}: ${why}`); return; }
    window.CongNoThongBao?.hide();   // hộp tự nói lý do; thông báo nổi cùng ý đó che nút Lưu, Thôi
    lock('form');
    error('');
    if (status === 'stale' && !api.snapshot()) error(UNREAD);
    else if (status === 'stale') { rebase(); if (review()) return; }
    else if (result?.error === 'FUTURE_RECEIPT_DATE') { fieldError('date', 'Ngày thu không được sau hôm nay.'); return; }
    else error(why);
    focusActions();
  }

  // Thử lại lệnh khác xong: còn mất mạng thì vẫn mời Thử lại; bị từ chối thì hộp nói lý do; xong thì về nút Lưu. Trong lúc chờ, các ô vẫn gõ
  // được: người dùng đã sang ô hay nút khác thì để yên con trỏ, không thì số đang gõ dở bị cắt và Enter lưu luôn số cụt đó.
  function retried(key) {
    const now = document.activeElement, idle = !now || now === document.body || now.matches('.entry-retry');
    paint();
    if (stuck()) { tellStuck(); if (idle) $('.entry-retry').focus(); return; }
    const known = api.outcomeOf(key), failed = known && known.status !== 'saved';
    if (failed) window.CongNoThongBao?.hide();
    error(failed ? `Chưa lưu được: ${known.status === 'stale' ? live.stale : known.result?.message ?? 'máy chủ từ chối.'} Nếu là ảnh vừa dán thì dán lại.` : '');
    if (idle) focusActions();
  }

  function editReceipt(pid) {
    const row = rowOf(pid);
    if (box || !row || row.voided_by_event != null || row.offset_pair_id != null || ctx.snapshot.status !== 'active') return;
    base = row;
    agreed = new Set();
    theirs = new Set();
    box = document.createElement('div');
    box.className = 'entry-drawer edit-receipt';
    box.tabIndex = -1;
    box.hidden = true;
    for (const [name, value] of [['role', 'dialog'], ['aria-modal', 'true'], ['aria-labelledby', 'edit-receipt-title']]) box.setAttribute(name, value);
    box.innerHTML = html();
    document.body.append(box);
    for (const field of FIELDS) fill(field, row);
    listen();
    lock('form');
    paintImages();
    tellStuck();
    ctx.entryKit.showBox(box, true);
    $('.receipt-amount').focus();
    $('.receipt-amount').select();
  }
  // Đóng hộp: tiêu điểm về ⋯ của phiếu; phiếu vừa sang tháng khác thì về nút Ghi phiếu thu. Không cuộn trang.
  function close() {
    ctx.closeDraftImage?.();
    ctx.entryKit.showBox(box, false);
    box.remove();
    box = null;
    (root.querySelector(`.row-more[data-more="receipt:${CSS.escape(base.pid)}"]`) ?? root.querySelector('.entry-open'))?.focus({ preventScroll: true });
  }

  function listen() {
    box.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      if (button.matches('.edit-close')) close();
      else if (button.matches('.receipt-save')) { if (event.detail < 2) await save(); }
      else if (button.matches('.entry-today')) {
        fill('date', { date: ctx.todayIso() });
        touched(event);
        if (event.pointerType !== 'touch') $('.receipt-date').focus();
      }
      else if (button.matches('.entry-retry')) {
        const key = api.pendingKey(), own = state === 'unknown', mine = box;
        button.disabled = true;
        await api.retry();
        if (button.isConnected) button.disabled = false;
        if (!own && box === mine) retried(key);   // đóng hộp hay mở phiếu khác trong lúc chờ thì thôi
      }
    });
    box.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (ctx.closeDraftImage?.() || state === 'sending') return;   // ảnh đang xem lớn cạnh hộp thì thu ảnh trước
        close();
      } else if (event.key === 'Enter' && event.target.matches('.receipt-amount,.receipt-date,.receipt-reference,.edit-method')) {
        event.preventDefault();
        if (!event.repeat) save();   // giữ phím Enter từ menu không tự lưu
      }
    });
    // Sửa ô thì lỗi và câu hỏi cũ tắt ngay; câu đã tích còn nhớ, gặp lại đúng số đó thì khỏi tích lần nữa.
    function touched(event) {
      if (event.target.dataset.key) {
        if (event.target.checked) agreed.add(event.target.dataset.key); else agreed.delete(event.target.dataset.key);
        error('');
        return;
      }
      clearErrors();
      $('.edit-asks').innerHTML = '';
      paint();
    }
    // Chỉ nghe `input`: `change` của ô chữ tới lúc rời ô, tức là đúng lúc câu hỏi vừa hiện và nhận tiêu điểm.
    box.addEventListener('input', event => { if (event.target.closest('.entry-form') && event.target.type !== 'file') touched(event); });
    // Rời ô Số tiền: số đọc được thì ghi lại có nhóm nghìn, như khung Ghi phiếu thu.
    box.addEventListener('focusout', event => {
      if (!event.target.matches('.receipt-amount')) return;
      const shown = model.readMoneyInput(event.target.value);
      if (shown && shown !== event.target.value) { event.target.value = shown; paint(); }
    });
  }

  // Phiếu đang sửa và hộp của nó: ảnh dán lúc này vào đúng phiếu đó, ảnh xem lớn nằm trong hộp, cạnh ô gõ (so-khach-v7-images-ui.js).
  const editing = () => (box ? { pid: base.pid, box } : null);
  const imagesChanged = note => { if (box) { paintImages(); paint(); tellStuck(note); } };
  Object.assign(ctx, { editReceipt, editing, editImages: imagesChanged });
};
