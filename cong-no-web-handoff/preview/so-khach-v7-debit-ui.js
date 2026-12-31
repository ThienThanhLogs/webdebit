/* Sổ khách V7 bản live — Debit Note theo tháng công nợ (DEBIT-NOTE-01, mẫu v3 DEBIT-NOTE-02, specs/v7-debit-note.md).
 * Nút "Debit note" ở tiêu đề tháng mở hộp: bên trái điền thông tin chứng từ (số, ngày, bên phát hành, khách, thanh toán,
 * tỷ giá), bên phải là các điểm chặn/cảnh báo và bản xem trước. Xuất PDF (hộp in trình duyệt) và Excel đối chiếu.
 * Dòng chứng từ, tổng, quy đổi USD và kiểm tra do model dựng (ARCH-03). Không gửi lệnh nào; thông tin công ty và khách
 * người lập đã điền được trình duyệt này nhớ để lần sau điền sẵn (không lưu lên máy chủ).
 * Mẫu v4 (DEBIT-NOTE-03) dùng hộp khác: màn rộng thì ba khối thông tin sẽ in chính là chỗ chọn, dưới là bảng gọn, bấm "Xem bản in" thì
 * hiện đúng tờ sẽ xuất (DEBIT-THONG-TIN-IN-01, debit-note-v4-bang.js); điện thoại theo luồng D; ba ô gõ tìm tên, Excel là nút chính,
 * bảng có gì xuất nấy (phần cuối file).
 * DEBIT-SO-MOI-01: hộp mở thì trang ngừng tự cập nhật, nên bấm Excel hay PDF là đọc lại sổ rồi mới dựng file (exportFresh). */
(window.SoKhachV7LiveParts ??= {}).debit = ctx => {
  'use strict';
  const { root, model, live, customerId, escape, monthLabel } = ctx;
  if (typeof document.createElement !== 'function') return;   // trang thử không có DOM thật
  const printer = DebitNotePrint, writer = DebitNoteXlsx;     // debit-note-print.js, debit-note-xlsx.js (và debit-note-v4*.js) nạp trước
  // Bên phát hành chọn được. Công ty mình (HTH) điền sẵn từ cấu hình máy chủ (company của GET /api/v7/debit-note/config,
  // repo public không ghi tên, địa chỉ thật); bên khác người lập điền một lần, trình duyệt nhớ.
  const ISSUERS = [{ code: 'HTH', label: 'HTH' }, { code: 'NSX', label: 'NSX' }, { code: 'DN', label: 'Công ty khác' }];
  let ownCompany = {};   // config.company, đặt mỗi lần mở hộp
  const fromConfig = company => Object.fromEntries(Object.entries({ name: company.name, address: company.address, taxId: company.tax_id,
    tel: company.tel, email: company.email }).filter(([, value]) => value));
  const PROFILE_KEY = 'debit-note:v3:profiles', CUSTOMER_KEY = `debit-note:v3:customer:${customerId}`;
  const read = key => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? {}; } catch { return {}; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* không nhớ được cũng không sao */ } };
  const blankIssuer = { name: '', address: '', taxId: '', tel: '', email: '' };
  const blankPayment = { beneficiary: '', address: '', bank: '', bankAddress: '', account: '', currency: 'USD', swift: '' };
  const profile = code => {
    const saved = read(PROFILE_KEY)[code] ?? {};
    return { issuer: { ...blankIssuer, ...(code === 'HTH' ? fromConfig(ownCompany) : {}), ...saved.issuer }, payment: { ...blankPayment, ...saved.payment } };
  };

  const dialog = document.createElement('div');
  dialog.className = 'debit-dialog';
  dialog.hidden = true;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Debit note');
  document.body.append(dialog);
  let open = null;   // { note, monthKey, opener, state, book: bản sổ đang dựng chứng từ, feeTypes, name: tên khách vừa đọc lại }

  // Safari trên iPhone tự phóng to chữ khi khối nội dung rộng hơn khung (trang A4 1123px trong khung 390px), cột giữ bề rộng px
  // nên chữ xuống dòng, đè lên nhau và phép chia trang đo sai. Mọi khung xem trước và khung in tắt việc này (DIEN-THOAI-DEBIT-01).
  const NO_INFLATE = 'html{-webkit-text-size-adjust:100%;text-size-adjust:100%}';
  const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // Dịch vụ mặc định theo sổ: cảng = Sea freight, bộ = Road freight; sầu riêng = Durian.
  function defaultService() {
    const row = live.customerRow?.(customerId) ?? {};
    const mode = row.transport_mode === 'BO' ? 'Road freight 陆运' : 'Sea freight 海运';
    const goods = /sau ?rieng/.test(String(row.commodity ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()) ? 'Durian 榴莲' : '';
    return [mode, goods].filter(Boolean).join(' · ');
  }
  const nameOf = row => String(row?.display_name ?? row?.name ?? live.customerName(customerId) ?? '').split(' · ')[0];
  const defaultDisplay = () => open?.name ?? nameOf(live.customerRow?.(customerId));

  // ---- Xuất theo sổ lúc bấm (DEBIT-SO-MOI-01) ----
  const bookNow = () => ({ book: ctx.snapshot ?? {}, feeTypes: ctx.feeTypes ?? [], refusals: ctx.api.refusals() });
  const feeColumns = book => (book.fee_columns ?? []).map(column => Number(column.fee_type_id));
  // Đọc riêng cho hộp, không vẽ lại sổ phía sau (có thể còn chữ đang gõ dở ở đó).
  async function readNow() {
    const mine = open;
    await ctx.api.settle?.({ sheet: false });   // ô vừa gõ còn đang lưu
    // Chỗ vừa sửa chưa vào sổ (mất mạng, chờ Thử lại; hay vừa bị từ chối): sổ trên máy chủ không có nó, ra file là thiếu mà không ai biết.
    if (ctx.api.notReady()) throw Error('Sổ còn chỗ vừa sửa chưa rõ đã lưu chưa. Đóng hộp này, bấm Thử lại ở đầu sổ, rồi xuất lại.');
    if (ctx.api.refusals() !== mine.refusals) {
      mine.refusals = ctx.api.refusals();
      throw Error(`${ctx.api.notSaved() || 'Chỗ vừa sửa không lưu được.'} Bấm lần nữa thì file theo sổ, không có chỗ đó.`);
    }
    const [book, feeTypes, people] = await Promise.all([CongNoNet.fetchJson(`/api/v7/ledger?customer=${encodeURIComponent(customerId)}`, { what: 'sổ mới nhất' }),
      ctx.api.loadFeeTypes(), CongNoNet.customers({ fresh: true })]);
    if (Number(book?.customer_id) !== Number(customerId) || !Number.isSafeInteger(book.version)) throw Error('Máy chủ trả về sổ không hợp lệ. Bấm lại sau ít phút.');
    return { book, feeTypes, name: nameOf((people?.customers ?? []).find(row => Number(row.id) === Number(customerId))) };
  }
  // Chữ lấy từ file booking (tên tàu, consignee, thứ tự dòng): lượt đọc này không lấy được thì giữ bản đang có, số tiền vẫn theo sổ mới.
  const keepBooking = (book, had) => Object.assign(book, Object.fromEntries(['vessel', 'consignee', 'ship_order']
    .filter(part => had[part] && (!book[part] || book[part].unavailable)).map(part => [part, had[part]])));
  // Câu báo khi giấy đổi so với lúc đang xem. Giấy không đổi (phiếu thu không in, tháng khác) thì không báo.
  const sayChange = (before, after) => (before.paper === after.paper ? null
    : { text: before.sum !== null && after.sum !== null && before.sum !== after.sum
      ? `Sổ vừa đổi: ${after.what} ${dotted(before.sum)} → ${dotted(after.sum)} đ. File theo số mới.` : 'Sổ vừa đổi. File theo bản mới nhất.' });
  // Đọc sổ, vẽ lại hộp theo bản đó rồi mới ra file. Không đọc được thì không ra file; bấm thêm lúc đang đọc không tính; hộp đã đóng thì thôi.
  async function exportFresh(button, make) {
    if (open.reading) return;
    const mine = open, slow = setTimeout(() => { if (open === mine) button.textContent = 'Đang đọc sổ…'; }, 300);
    mine.reading = true;
    let fresh = null, error = '';
    try { fresh = await readNow(); } catch (reason) { error = CongNoNet.messageOf(reason); }
    clearTimeout(slow);
    if (open !== mine) return;
    mine.reading = false;
    if (error) (mine.v4 ? refreshV4 : refresh)({ stop: true, text: `Chưa ra file. ${error}` });
    else if ((mine.v4 ? renewV4 : renewV3)({ ...fresh, book: keepBooking(fresh.book, mine.book) })) await make();
  }

  const field = (name, label, value, { type = 'text', area = false, hint = '' } = {}) => `<label class="debit-field"><span>${escape(label)}</span>${area
    ? `<textarea name="${name}" rows="2">${escape(value)}</textarea>`
    : `<input name="${name}" type="${type}" value="${escape(value)}"${type === 'number' ? ' min="0" max="365" step="1"' : ''} autocomplete="off">`}${hint ? `<small>${escape(hint)}</small>` : ''}</label>`;
  function form(state) {
    const { issuer, buyer, payment, usd } = state;
    return `<form class="debit-form" novalidate>
      <fieldset><legend>Chứng từ</legend>${field('number', 'Số debit note', state.number)}${field('issueDate', 'Ngày phát hành', state.issueDate, { type: 'date' })}
        ${field('paymentDays', 'Số ngày thanh toán', String(state.paymentDays), { type: 'number', hint: 'Hạn thanh toán = ngày phát hành + số ngày.' })}
        ${field('service', 'Dịch vụ (in trên chứng từ)', state.service)}${field('vatNo', 'Số hóa đơn GTGT (nếu có)', state.vatNo)}</fieldset>
      <fieldset><legend>Bên phát hành</legend><label class="debit-field"><span>Công ty</span><select name="issuerCode">${ISSUERS.map(item =>
        `<option value="${item.code}"${item.code === state.issuerCode ? ' selected' : ''}>${escape(item.label)}</option>`).join('')}</select></label>
        ${field('issuer.name', 'Tên', issuer.name)}${field('issuer.address', 'Địa chỉ', issuer.address, { area: true })}${field('issuer.taxId', 'Mã số thuế', issuer.taxId)}
        ${field('issuer.tel', 'Điện thoại', issuer.tel)}${field('issuer.email', 'Email', issuer.email)}</fieldset>
      <fieldset><legend>Khách (BILL TO)</legend>${field('buyer.display', 'Tên hiển thị', buyer.display)}${field('buyer.legal', 'Tên pháp lý', buyer.legal)}
        ${field('buyer.address', 'Địa chỉ', buyer.address, { area: true })}${field('buyer.attn', 'Người nhận (Attn)', buyer.attn)}</fieldset>
      <fieldset><legend>Thanh toán</legend>${field('payment.beneficiary', 'Người nhận tiền', payment.beneficiary)}${field('payment.address', 'Địa chỉ người nhận', payment.address, { area: true })}
        ${field('payment.bank', 'Ngân hàng', payment.bank)}${field('payment.bankAddress', 'Địa chỉ ngân hàng', payment.bankAddress, { area: true })}
        ${field('payment.account', 'Số tài khoản', payment.account)}<label class="debit-field"><span>Loại tiền tài khoản</span><select name="payment.currency">${['USD', 'VND'].map(code =>
          `<option${code === payment.currency ? ' selected' : ''}>${code}</option>`).join('')}</select></label>${field('payment.swift', 'SWIFT', payment.swift)}</fieldset>
      <fieldset><legend>Quy đổi USD</legend><label class="debit-check"><input type="checkbox" name="usd.on"${usd.on ? ' checked' : ''}> In thêm số tiền quy đổi USD</label>
        ${field('usd.rate', 'Tỷ giá VND/USD', usd.rate, { hint: 'Một tỷ giá cho cả chứng từ, quy đổi một lần trên tổng.' })}${field('usd.source', 'Nguồn tỷ giá', usd.source)}
        ${field('usd.date', 'Ngày lấy tỷ giá', usd.date, { type: 'date' })}</fieldset></form>`;
  }
  // Đọc form → thông tin chứng từ (chỉ chữ; số tiền không nhập ở đây).
  function readForm() {
    const state = { issuer: {}, buyer: {}, payment: {}, usd: {} };
    for (const input of dialog.querySelectorAll('.debit-form [name]')) {
      const value = input.type === 'checkbox' ? input.checked : input.value.trim();
      const [head, tail] = input.name.split('.');
      if (tail) state[head][tail] = value; else state[head] = value;
    }
    state.paymentDays = /^\d+$/.test(state.paymentDays) ? Number(state.paymentDays) : NaN;
    return state;
  }

  const LEVEL = { block: 'Chặn', warn: 'Cảnh báo', info: 'Lưu ý' };
  function refresh(notice = null) {
    const state = readForm();
    const checks = model.debitNoteChecks(open.note, state);
    const blocks = checks.filter(item => item.level === 'block').length, warns = checks.filter(item => item.level === 'warn').length;
    const ack = dialog.querySelector('.debit-ack input');
    const official = blocks === 0 && (warns === 0 || ack?.checked === true);
    open.state = state; open.official = official;
    dialog.querySelector('.debit-checks').innerHTML = (notice ? `<li class="is-${notice.stop ? 'block' : 'warn'}">${escape(notice.text)}</li>` : '') + (checks.length ? checks.map(item => `<li class="is-${item.level}"><b>${LEVEL[item.level]}:</b> ${escape(item.text)}</li>`).join('')
      : '<li class="is-ok">Đủ điều kiện phát hành.</li>');
    const ackLabel = dialog.querySelector('.debit-ack');
    ackLabel.hidden = blocks > 0 || warns === 0;
    dialog.querySelector('.debit-status').textContent = `${open.note.containerCount} container · ${official ? 'bản chính thức' : 'bản nháp'}`;
    dialog.querySelector('.debit-print').textContent = official ? 'In / Lưu PDF' : 'In bản nháp';
    dialog.querySelector('.debit-excel').textContent = official ? 'Tải Excel' : 'Excel bản nháp';
    preview(printer.html(open.note, state, { model, draft: !official }));
    remember(state);
  }
  const paperV3 = () => ({ paper: printer.html(open.note, open.state, { model, draft: false }), sum: open.note.totalVnd, what: 'tổng' });
  // Trả về true khi được ra file. Bản chính thức mà sổ mới sinh chỗ chặn hay cảnh báo người lập chưa thấy thì dừng cho xem trước.
  function renewV3({ book, feeTypes, name }) {
    const warned = () => JSON.stringify(model.debitNoteChecks(open.note, open.state).filter(item => item.level === 'warn'));
    const before = paperV3(), seen = warned(), official = open.official, display = dialog.querySelector('[name="buyer.display"]');
    if (display.value.trim() === defaultDisplay()) display.value = name;
    Object.assign(open, { book, feeTypes, name, note: model.debitNote(book, open.monthKey, feeTypes) });
    refresh();
    if (warned() !== seen) dialog.querySelector('.debit-ack input').checked = false;
    refresh();
    const stopped = official && !open.official;
    refresh(stopped ? { stop: true, text: 'Chưa ra file: sổ vừa đổi, xem lại các điểm dưới đây rồi bấm lần nữa.' } : sayChange(before, paperV3()));
    return !stopped;
  }
  // Bản xem trước nằm trong khung riêng để CSS của trang sổ không lọt vào; chỉ thay nội dung nên giữ được chỗ đang cuộn.
  function preview(html) {
    const target = dialog.querySelector('.debit-preview')?.contentDocument;
    if (!target) return;
    if (!target.querySelector('.debit-root')) {
      target.open();
      target.write(`<!doctype html><html><head><meta charset="utf-8"><style>${NO_INFLATE}html,body{margin:0;background:#e6e9ee}body{padding:12px}${printer.SCREEN_CSS}.debit-root{zoom:.82}</style></head><body><div class="debit-root"></div></body></html>`);
      target.close();
    }
    target.querySelector('.debit-root').innerHTML = html;
    fitPreview();
  }
  // Điện thoại (DIEN-THOAI-DEBIT-01): thu bản xem trước vừa bề ngang khung để thấy cả trang, không cuộn ngang trong khung.
  // Màn rộng giữ cỡ cũ (v3 .82, v4 .6). Phép chia trang v4 đo ngoài .debit-root nên zoom không đổi số trang.
  const narrow = () => typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches;
  function fitPreview() {
    const frame = dialog.querySelector('.debit-preview'), target = frame?.contentDocument, box = target?.querySelector('.debit-root');
    if (!box || !open) return;
    const [max, pagePx] = open.v4 ? [0.74, 1123] : [0.82, 1209];   // v4: A4 ngang 297mm; v3: trang kê 297mm + lề 0,9in
    const room = target.documentElement.clientWidth - 24;          // body padding 12px hai bên
    if (open.v4 && isWide()) { if (open.print) fitSheet(frame, box); else DebitNoteV4Bang.fit(dialog.querySelector('.dn4-table')); place(); return; }
    // Khung hẹp: v4 luôn vừa bề ngang khung (điện thoại tối đa .74); v3 chỉ thu trên điện thoại như cũ.
    box.style.zoom = (open.v4 || narrow()) && room > 0 ? String(Math.floor(Math.min(max, room / pagePx) * 100) / 100) : '';
    if (open.v4) frame.style.height = target.documentElement.style.overflowY = dialog.querySelector('.dn4').style.marginTop = '';
  }
  // Màn rộng, đang xem bản in: tờ trải hết bề ngang hộp. Tờ cao hơn màn thì thu chữ cho vừa; phải thu quá nhỏ (dưới 1,08: chữ bảng còn 13px)
  // thì giữ cỡ đầy bề ngang và cuộn trong khung tờ: hàng tên cột và dòng tổng đứng yên (SHEET_CSS).
  const SHEET_PX = 1123;   // A4 ngang 297mm: hẹp hơn thì cột chật hơn bản in
  function fitSheet(frame, box) {
    const pane = dialog.querySelector('.debit-body'), page = frame.contentDocument.documentElement, at = page.scrollTop;
    const across = () => Math.floor(page.clientWidth / SHEET_PX * 100) / 100;
    const height = zoom => { box.style.zoom = String(zoom); return Math.ceil(box.getBoundingClientRect().height); };
    page.style.overflowY = 'hidden';
    frame.style.height = '100vh';   // kéo hộp cao hết mức cho phép để đo chỗ dành cho tờ
    const room = pane.clientHeight, least = Math.min(1.08, across() * 0.9);
    let zoom = across();
    while (zoom >= least && height(zoom) > room) zoom = Math.round((zoom - 0.03) * 100) / 100;
    if (zoom < least) { page.style.overflowY = 'scroll'; zoom = across(); }
    frame.style.height = `${Math.min(room, height(zoom))}px`;
    page.scrollTop = at;   // đổi lựa chọn giữa chừng thì vẫn đứng ở dòng đang xem
  }
  // Mở hộp, đổi tháng: hộp ở giữa màn. Lọc kho, xem bản in làm hộp cao thấp khác đi thì mép trên đứng yên để nút không chạy khỏi con trỏ,
  // chỉ nhích lên khi thiếu chỗ.
  const EDGE = 16;   // hộp cách mép màn ít nhất chừng này (max-height của .is-wide)
  function place() {
    const panel = dialog.querySelector('.dn4'), done = panel.querySelector('.dn4-done'), spare = dialog.clientHeight - panel.offsetHeight;
    open.top = Math.min(open.top ?? spare / 2, spare - EDGE);
    panel.style.marginTop = `${Math.round(open.top)}px`;
    // Thẻ lời nhắn nổi dưới nút Tải Excel, được thò ra ngoài hộp khi tháng ít chuyến.
    Object.assign(done.style, { top: `${panel.querySelector('header').getBoundingClientRect().bottom + 8}px`, right: `${innerWidth - panel.getBoundingClientRect().right + 24}px` });
  }
  addEventListener('resize', () => {
    if (!open) return;
    open.top = open.was = null;   // cỡ màn đổi: đặt hộp lại giữa màn
    if (open.v4 && isWide()) for (const [kind] of PICKS) closeList(kind);
    if (open.v4 && arrange()) refreshV4(open.notice);   // qua mốc điện thoại: đổi cả bố cục lẫn cách vẽ tờ
    else fitPreview();
  });
  function remember(state) {
    write(PROFILE_KEY, { ...read(PROFILE_KEY), [state.issuerCode]: { issuer: state.issuer, payment: state.payment } });
    // Tên hiển thị chỉ nhớ khi người lập gõ khác tên sổ; không thì đổi tên khách xong giấy vẫn ra tên cũ. Bản nhớ cũ (buyer.display) không
    // phân biệt được hai loại nên bỏ qua.
    const { display, ...buyer } = state.buyer;
    write(CUSTOMER_KEY, { issuerCode: state.issuerCode, buyer, ...(display && display !== defaultDisplay() ? { typedName: display } : {}), paymentDays: state.paymentDays, service: state.service, usd: { on: state.usd.on, source: state.usd.source } });
  }

  function showV3(monthKey, opener) {
    const now = bookNow(), note = model.debitNote(now.book, monthKey, now.feeTypes);
    const saved = read(CUSTOMER_KEY);
    const issuerCode = ISSUERS.some(item => item.code === saved.issuerCode) ? saved.issuerCode : 'HTH';
    const company = profile(issuerCode);
    const state = { number: model.suggestNumber(issuerCode, monthKey), issueDate: todayIso(), paymentDays: Number.isInteger(saved.paymentDays) ? saved.paymentDays : 15,
      service: saved.service || defaultService(), vatNo: '', issuerCode, issuer: company.issuer, payment: company.payment,
      buyer: { legal: '', address: '', attn: '', ...saved.buyer, display: saved.typedName || defaultDisplay() },
      usd: { on: saved.usd?.on === true, rate: '', source: saved.usd?.source ?? '', date: todayIso() } };
    open = { ...now, note, monthKey, opener };
    dialog.innerHTML = `<div class="debit-panel"><header><h2>Debit note tháng ${escape(monthLabel(monthKey))}<small class="debit-status"></small></h2>
      <button type="button" class="debit-print">In / Lưu PDF</button><button type="button" class="debit-excel">Tải Excel</button><button type="button" class="debit-close">Đóng</button></header>
      <div class="debit-main">${form(state)}<div class="debit-side"><div class="debit-review" role="status"><ul class="debit-checks"></ul>
        <label class="debit-ack" hidden><input type="checkbox"> Tôi đã xem các cảnh báo, phát hành bản chính thức</label></div>
        <div class="debit-body"><iframe class="debit-preview" title="Xem trước debit note"></iframe></div></div></div></div>`;
    dialog.hidden = false;
    refresh();
    dialog.querySelector('.debit-print').focus();
  }
  // ---- Mẫu v4 (DEBIT-NOTE-03, docs/debit-note-v4/SPEC.md): một trang A4 ngang, 6 phép kiểm, sai thì không xuất. ----
  // Mẫu nào do cấu hình máy chủ quyết (GET /api/v7/debit-note/config, mặc định v3); ?debit=v4 hoặc ?debit=v3 trên địa chỉ trang
  // để xem thử mẫu kia. Tên phí lấy từ cấu hình; công ty phát hành (đầu trang) và tài khoản nhận tiền chọn từ Thông tin cty (THONG-TIN-CTY-01) hoặc theo cấu hình.
  const V4_CUSTOMER_KEY = `debit-note:v4:customer:${customerId}`;
  let configLoad = null;
  // THONG-TIN-CTY-01: danh bạ khách và tài khoản nhận tiền đọc từ Sheet thông tin khách hàng (GET /api/v7/company-info).
  const ACCOUNT_CN = { USD: '美元账号', VND: '越南盾账号', CNY: '人民币账号', EUR: '欧元账号' };
  const tail = number => `…${(String(number ?? '').replace(/\D/g, '') || String(number ?? '')).slice(-4)}`;   // số viết có dấu cách: "1044 009 276"
  const accountsOf = directory => (directory?.available ? directory.accounts : []);
  // Mỗi khách một nhãn để chọn: tên (cột A hoặc dòng đầu khối); trùng tên thì kèm dòng bắt đầu trên Sheet.
  const customersOf = directory => {
    const list = directory?.available ? directory.customers : [];
    const count = new Map();
    for (const item of list) count.set(item.name, (count.get(item.name) ?? 0) + 1);
    return list.map(item => ({ ...item, pickLabel: count.get(item.name) > 1 ? `${item.name} · dòng ${item.rows[0]}` : item.name }));
  };
  // Chữ Việt bỏ dấu khi in đầu trang (chứng từ không in tiếng Việt, DEBIT-NOTE-03).
  const plain = value => (value == null ? value : String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D'));
  // Công ty phát hành chọn từ Thông tin cty thay cả đầu trang (tên, địa chỉ, MST, điện thoại, email) cho riêng chứng từ này;
  // tài khoản chọn ở hộp thay phần ngân hàng. Không chọn thì theo cấu hình máy chủ.
  function effectiveConfig(config, account, issuer) {
    let out = config;
    if (issuer) {
      const h = issuer.header ?? {};
      out = { ...out, company: { name: plain(h.name || issuer.company), address: plain(h.address), tax_id: plain(h.tax_id), tel: plain(h.tel), email: h.email } };
    }
    if (!account) return out;
    const payment = { ...(out?.payment ?? {}), beneficiary: account.beneficiary, bank: account.bank, account: account.account, swift: account.swift };
    if (account.currency) Object.assign(payment, { account_label_en: `${account.currency} Account`, account_label_cn: ACCOUNT_CN[account.currency] ?? '账号' });
    return { ...out, payment };
  }
  const issuerOf = (directory, label) => (label ? customersOf(directory).find(item => item.pickLabel === label) ?? null : null);
  // TAI-KHOAN-COT-E-01: tài khoản ở cột E (THONG TIN NGAN HANG) cùng khối với công ty đứng tên là tài khoản của chính công ty đó.
  // Chọn công ty đứng tên thì "Nhận tiền vào" tự chọn tài khoản USD đầu tiên của khối; danh sách để tài khoản của khối lên đầu,
  // rồi tới các tài khoản ở tab TÀI KHOẢN USD (bỏ số trùng).
  const digitsOf = number => String(number ?? '').replace(/\D/g, '');
  function accountsFor(directory, issuerLabel) {
    const issuer = issuerOf(directory, issuerLabel);
    const own = (issuer?.accounts ?? []).map(item => ({ ...item, own: issuer.pickLabel }));
    const seen = new Set(own.map(item => digitsOf(item.account)));
    return [...own, ...accountsOf(directory).filter(item => !seen.has(digitsOf(item.account)))];
  }
  const ownDefault = issuer => {
    const own = issuer?.accounts ?? [];
    return (own.find(item => item.currency === 'USD') ?? own.find(item => !item.currency) ?? own[0])?.id ?? '';
  };
  // ---- Hộp v4 theo luồng D (DEBIT-NOTE-03, người dùng chốt 12/11/2026; specs/v7-debit-note.md Mẫu v4 → Luồng). ----
  // Người dùng làm debit note từng khách, khi cần; công ty đứng tên, tài khoản và công ty khách đổi theo từng lần; gửi file Excel
  // qua Zalo hoặc WeChat. Nên: ba ô gõ tìm tên (chọn sẵn như lần trước của sổ), Excel là nút chính, không có ô xác nhận
  // (bảng có gì xuất nấy); chỉ chặn khi không có chuyến, không đọc được cấu hình hoặc phép cộng của chứng từ sai.
  const fold = text => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const dotted = value => (value === null || value === undefined ? '' : value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
  // Gửi cho: tên, địa chỉ, MST của công ty khách theo Thông tin cty, in ở ô tên pháp lý của BILL TO (bỏ dấu khi in).
  const billText = item => (item ? [item.header?.name || item.company || item.name, item.header?.address,
    item.header?.tax_id ? `Tax ID ${item.header.tax_id}` : ''].filter(Boolean).join(', ') : '');
  const companyLine = item => [item.header?.name || item.company, item.header?.address].filter(Boolean).join(' · ');
  const PICKS = [['issuer', 'Đứng tên', 'Gõ tên công ty'], ['account', 'Nhận tiền vào', 'Gõ tên chủ tài khoản, ngân hàng, số'], ['bill', 'Gửi cho', 'Gõ tên công ty khách']];   // mã, nhãn, gợi ý trong ô gõ
  // Các lựa chọn của một ô: id, dòng chính, dòng phụ trong danh sách (`full`: bản đủ số tài khoản, cho màn rộng), dòng xem lại dưới ô.
  function pickOptions(kind) {
    const directory = open.directory, config = open.config ?? {};
    if (kind === 'account') {
      const pay = config.payment ?? {};
      const first = pay.account
        ? { id: '', main: pay.beneficiary || 'Tài khoản theo cấu hình', sub: [pay.bank, tail(pay.account), 'theo cấu hình'].filter(Boolean).join(' · '), full: [pay.bank, DebitNoteV4Bang.grouped(pay.account), 'theo cấu hình'].filter(Boolean).join(' · ') }
        : { id: '', main: 'Chưa chọn', sub: 'Chứng từ in [Account no.]' };
      return [{ ...first, note: first.sub },
        ...accountsFor(directory, open.state.issuer).map(item => {
          const about = number => [item.bank, item.currency, number, item.own ? `của ${item.own}` : ''].filter(Boolean).join(' · ');
          return { id: item.id, main: item.beneficiary || item.label, sub: about(tail(item.account)), full: about(DebitNoteV4Bang.grouped(item.account)),
            note: [item.bank, item.currency, `STK ${item.account}`, item.swift ? `SWIFT ${item.swift}` : ''].filter(Boolean).join(' · ') };
        })];
    }
    const companies = customersOf(directory).map(item => ({ id: item.pickLabel, main: item.pickLabel, sub: item.header?.name || item.company || '', item }));
    if (kind === 'issuer') {
      const company = config.company ?? {};
      return [{ id: '', main: company.name || 'Theo cấu hình', sub: 'Mặc định (theo cấu hình)', note: [company.name, company.address].filter(Boolean).join(' · ') },
        ...companies.map(option => ({ ...option, note: companyLine(option.item) }))];
    }
    return [{ id: '', main: 'Chưa chọn', sub: 'Chứng từ in [Customer legal name & address]', note: 'Chứng từ in [Customer legal name & address]' },
      ...companies.map(option => ({ ...option, note: billText(option.item) }))];
  }
  // VAT-DEBIT-01: VAT tính trên Unit price hoặc cả dòng, mức 8% hay 10%; có VAT thì không in ACCOUNT STATUS (sổ web chưa cộng VAT).
  const VAT_CHOICES = [['', 'Không', 'Không VAT'], ['price', '8% trên Unit price', 'VAT 8% đơn giá'], ['row', '8% trên cả dòng (giá + phí)', 'VAT 8% giá + phí'],
    ['price10', '10% trên Unit price', 'VAT 10% đơn giá'], ['row10', '10% trên cả dòng (giá + phí)', 'VAT 10% giá + phí']];   // mã, chữ ở điện thoại, chữ ở màn rộng
  // VAT-SO-01: tháng sổ đã cộng VAT thì chứng từ lấy VAT của sổ (ô chọn khóa) và in được ACCOUNT STATUS.
  const BOOK_VAT = { price: 'trên đơn giá', row: 'trên cả chuyến', custom: 'trên các khoản đã chọn' };
  const bookVat = () => { const set = model.vatAt(open.book.vat, open.monthKey); return BOOK_VAT[set.base] ? set : null; };
  // Mỗi tháng một mức (VAT-SO-03): vẽ lại theo tháng đang chọn, không thì đổi tháng trong hộp mà ô vẫn ghi mức của tháng cũ.
  function showVat() {
    const book = bookVat(), select = dialog.querySelector('[name="vat"]'), text = book && `Theo sổ: ${book.rate}% ${BOOK_VAT[book.base]}`;
    select.closest('.dn4-vat').classList.toggle('is-book', Boolean(book));
    select.closest('.dn4-vat').classList.toggle('is-filter', !book && open.state.vat !== '');
    select.disabled = Boolean(book);
    select.title = book ? `${text}. Đổi bằng nút VAT trên thanh bảng chuyến` : '';
    select.innerHTML = book ? `<option selected>${isWide() ? `VAT ${book.rate}% theo sổ` : text}</option>` : VAT_CHOICES.map(([value, label, short]) => `<option value="${value}"${open.state.vat === value ? ' selected' : ''}>${isWide() ? short : label}</option>`).join('');
  }
  // DEBIT-NHIEU-THANG-01: gộp từ một tháng cũ hơn tới tháng đang chọn. Tháng cũ nhất còn nợ đứng đầu; sổ không có tháng cũ hơn thì ẩn ô.
  function showFrom() {
    const before = monthsOnBook().filter(key => key < open.monthKey).sort().reverse(), owing = DebitNoteNhieuThang.firstOwing(open.book);
    const months = [...before.filter(key => key === owing), ...before.filter(key => key !== owing)];
    if (!months.includes(open.state.from)) open.state.from = null;
    const box = dialog.querySelector('.dn4-from'), from = open.state.from;
    box.hidden = !months.length;
    box.classList.toggle('is-filter', from !== null);
    box.querySelector('select').innerHTML = '<option value="">Chỉ tháng này</option>' + months.map(key =>
      `<option value="${key}"${key === from ? ' selected' : ''}>Gộp từ tháng ${escape(monthLabel(key))}${key === owing ? ' · còn nợ từ đây' : ''}</option>`).join('');
    dialog.querySelector('.dn4').classList.toggle('is-many', from !== null);
  }
  const chosen = kind => pickOptions(kind).find(option => option.id === open.state[kind]) ?? pickOptions(kind)[0];
  const searchIcon = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="#3e5871" stroke-width="2"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/></svg>';
  const caret = '<svg class="dn4-caret" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg>';
  function picksHtml() {
    const unread = open.directoryError ? `Chưa đọc được Thông tin cty: ${open.directoryError}` : open.directory?.available ? '' : 'Máy chủ chưa đọc Sheet thông tin khách hàng.';
    return PICKS.map(([kind, label, hint]) => `<div class="dn4-pick" data-kind="${kind}"><div class="dn4-card"><label for="dn4-${kind}">${label}</label>`
      + `<div class="dn4-combo"><input id="dn4-${kind}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="dn4-${kind}-list" autocomplete="off" placeholder="${escape(hint)}">`
      + `${searchIcon}<div class="dn4-list" id="dn4-${kind}-list" role="listbox" aria-label="${label}" hidden></div></div><small class="dn4-note"></small></div></div>`).join('')
      + (unread ? `<p class="dn4-warn">${escape(unread)}</p>` : '')
      + '<label class="dn4-check dn4-vat"><span>VAT</span> <select name="vat" aria-label="VAT"></select>' + caret + '</label>'
      + `<label class="dn4-check dn4-status"><input type="checkbox" name="accountStatus"${open.state.accountStatus ? ' checked' : ''}> <span class="dn4-long">In thêm <span class="dn4-word">ACCOUNT STATUS</span></span><span class="dn4-short">Kèm số dư</span><small class="dn4-why"></small></label>`;
  }
  // Màn rộng: ba khối hiện trọn thông tin sẽ in; bấm khối nào thì ô gõ tìm thả ngay dưới khối đó.
  const boxesHtml = () => PICKS.map(([kind, label]) => `<button type="button" class="dn4-box" data-kind="${kind}" aria-haspopup="listbox" aria-expanded="false"><span>${label}</span><b></b><small></small>${caret}</button>`).join('');
  // Ô gõ tìm: bấm vào là thả cả danh sách (chữ trong ô xóa, chữ cũ thành gợi ý), gõ là lọc, bỏ dấu khi so; rời ô thì hiện lại lựa chọn.
  const comboOf = kind => dialog.querySelector(`.dn4-pick[data-kind="${kind}"]`);
  function showPick(kind) {
    const box = comboOf(kind), option = chosen(kind);
    box.querySelector('input').value = option.main;
    box.querySelector('.dn4-note').textContent = kind === 'account' && noAccount() ? `${noAccount()} chưa có tài khoản ở cột ngân hàng trên Sheet. ${option.note}` : option.note;
  }
  // Tên công ty đứng tên đã chọn mà trên Sheet chưa có tài khoản nào (và người xuất cũng chưa chọn tài khoản khác).
  function noAccount() {
    const issuer = open.state.account ? null : issuerOf(open.directory, open.state.issuer);
    return issuer && !issuer.accounts?.length ? issuer.pickLabel : '';
  }
  // ---- Màn rộng (DEBIT-THONG-TIN-IN-01, người dùng 24/12/2026): đầu hộp là phạm vi và nút xuất, ba khối thông tin sẽ in, bảng gọn. ----
  // Cùng một bộ ô chọn cho hai bố cục: điện thoại xếp thành cột như cũ.
  const FORM_ORDER = ['.dn4-from', '.dn4-origin', '.dn4-scope', '.dn4-pick[data-kind="issuer"]', '.dn4-pick[data-kind="account"]', '.dn4-pick[data-kind="bill"]', '.dn4-warn', '.dn4-vat', '.dn4-status'];
  const isWide = () => Boolean(dialog.querySelector('.dn4.is-wide'));
  function arrange() {
    const panel = dialog.querySelector('.dn4'), part = name => panel.querySelector(name), wide = !narrow();
    if (panel.classList.contains('is-wide') === wide) return false;
    if (!part('.dn4-done').hidden) hideDone();
    for (const [kind] of PICKS) closeList(kind);
    panel.classList.toggle('is-wide', wide);
    const form = part('.dn4-form'), actions = part('.dn4-actions'), stop = part('.debit-checks'), news = part('.dn4-moi'), [look, print, excel] = ['.dn4-look', '.debit-print', '.debit-excel'].map(part);
    if (wide) {
      part('.dn4-alerts').append(...[news, stop, part('.dn4-warn'), part('.dn4-scope')].filter(Boolean));
      part('.dn4-bar').append(...['.dn4-when', '.dn4-from', '.dn4-origin', '.dn4-vat', '.dn4-status'].map(part));
      actions.append(look, print, excel);
      part('header').insertBefore(actions, part('.debit-close'));
    } else {
      form.append(...FORM_ORDER.map(part).filter(Boolean));
      part('header').insertBefore(part('.dn4-when'), part('.debit-close'));
      actions.append(news, stop, excel, print, look);
      part('.dn4-side').append(form, part('.dn4-done'), actions);
    }
    return true;
  }
  // Ba khối, bảng và dòng chân của màn rộng, vẽ lại theo chứng từ vừa dựng. Khối giữ nguyên nút để tiêu điểm bàn phím không mất.
  function drawWide(doc, bill, warnings) {
    const header = bill?.header ?? {};
    const blocks = DebitNoteV4Bang.blocks(doc, { account: open.state.account !== '', noAccount: noAccount(),
      bill: bill && { name: plain(header.name || bill.company || bill.name), address: plain(header.address), taxId: header.tax_id } });
    for (const [kind] of PICKS) {
      const box = boxOf(kind), item = blocks[kind];
      box.classList.toggle('is-empty', item.empty);
      box.querySelector('b').textContent = item.name;
      box.querySelector('small').innerHTML = item.detail;
    }
    const table = dialog.querySelector('.dn4-table'), at = table.scrollTop;
    const view = many() ? DebitNoteNhieuThangBang : DebitNoteV4Bang;
    table.innerHTML = view.table(doc);
    DebitNoteV4Bang.fit(table);
    table.scrollTop = at;   // đổi lựa chọn giữa chừng thì vẫn đứng ở dòng đang xem
    dialog.querySelector('.dn4-foot').innerHTML = view.foot(doc, warnings);
  }
  // "Xem bản in": đúng tờ sẽ xuất thay chỗ bảng gọn, đầu hộp và ba khối đứng yên nên vẫn đổi lựa chọn được.
  function showPrint(on) {
    if (on) open.was = open.top; else open.top = open.was;   // tờ in cao hơn nên hộp có thể nhích lên: xem xong về đúng chỗ cũ
    open.print = on;
    dialog.querySelector('.dn4').classList.toggle('is-print', on);
    dialog.querySelector('.dn4-look').textContent = on ? 'Về bảng gọn' : 'Xem bản in';
    if (!on && open.rewind) { scrollers()[0].scrollTop = 0; open.rewind = false; }   // đổi tháng lúc bảng đang ẩn: khi đó không cuộn được bảng về đầu
    fitPreview();
  }
  // Ô gõ tìm thả ngay dưới khối vừa bấm, danh sách liền dưới ô.
  function openPick(kind) {
    comboOf(kind).classList.add('is-open');
    boxOf(kind).setAttribute('aria-expanded', 'true');
    comboOf(kind).querySelector('input').focus({ preventScroll: true });   // vào ô là danh sách thả ra (focusin)
    const card = comboOf(kind).querySelector('.dn4-card'), list = card.querySelector('.dn4-list'), box = boxOf(kind).getBoundingClientRect(), width = Math.max(420, box.width);
    Object.assign(card.style, { left: `${Math.min(box.left, dialog.querySelector('.dn4').getBoundingClientRect().right - width)}px`, top: `${box.bottom - 1}px`, width: `${width}px` });
    list.style.maxHeight = `${Math.min(320, innerHeight - box.bottom - (card.offsetHeight - list.offsetHeight) - 12)}px`;
  }
  const boxOf = kind => dialog.querySelector(`.dn4-box[data-kind="${kind}"]`);
  function openList(kind, query = '') {
    const box = comboOf(kind), input = box.querySelector('input'), list = box.querySelector('.dn4-list');
    const words = fold(query).split(/\s+/).filter(Boolean);
    // Khớp ở dòng chính (tên công ty, tên chủ tài khoản) lên trước khớp ở ngân hàng, địa chỉ.
    const has = text => words.every(word => fold(text).includes(word));
    const found = pickOptions(kind).filter(option => has(`${option.main} ${option.sub} ${option.note}`));
    const options = [...found.filter(option => has(option.main)), ...found.filter(option => !has(option.main))];
    // Chưa gõ gì thì đứng ở dòng đang chọn, để Enter ngay sau khi mở không đổi sang dòng đầu ("Chưa chọn").
    const active = words.length ? 0 : Math.max(0, options.findIndex(option => option.id === open.state[kind]));
    list.innerHTML = options.length ? options.map((option, index) => `<div class="dn4-opt${index === active ? ' is-active' : ''}" role="option" id="dn4-${kind}-${index}"`
      + ` data-id="${escape(option.id)}" aria-selected="${option.id === open.state[kind]}"><b>${escape(option.main)}</b><span>${escape((isWide() && option.full) || option.sub)}</span></div>`).join('')
      : '<div class="dn4-empty">Không có tên này trong Thông tin cty.</div>';
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-activedescendant', options.length ? `dn4-${kind}-${active}` : '');
    fitList(kind);
    list.scrollTop = list.children[active].offsetTop - list.children[0].offsetTop;
  }
  // Điện thoại (DIEN-THOAI-DEBIT-01, bổ sung 13/11): danh sách thả xuống của ô dưới cùng bị thanh nút đáy và bàn phím che (đo khung iPhone 13
  // trên WebKit 13/11/2026: "Gửi cho" chỉ thấy 27/260px). Khi danh sách mở: ẩn xem trước và thanh nút (.is-picking), kéo ô lên
  // đầu vùng cuộn, danh sách cao vừa phần màn còn thấy trên bàn phím (visualViewport); đóng danh sách thì trả lại như cũ.
  let picking = null;
  function fitList(kind) {
    if (!narrow()) return;
    const panel = dialog.querySelector('.dn4'), form = dialog.querySelector('.dn4-form'), box = comboOf(kind);
    const input = box.querySelector('input'), list = box.querySelector('.dn4-list');
    if (picking !== kind) {
      picking = kind;
      panel.classList.add('is-picking');
      form.scrollTop += box.getBoundingClientRect().top - form.getBoundingClientRect().top;
    }
    const view = window.visualViewport, bottom = view ? view.offsetTop + view.height : innerHeight;
    list.style.maxHeight = `${Math.max(132, Math.floor(bottom - input.getBoundingClientRect().bottom - 10))}px`;
  }
  function unfitList(kind) {
    if (picking !== kind) return;
    picking = null;
    dialog.querySelector('.dn4')?.classList.remove('is-picking');
    comboOf(kind)?.querySelector('.dn4-list').style.removeProperty('max-height');
  }
  window.visualViewport?.addEventListener('resize', () => { if (open?.v4 && picking) fitList(picking); });
  function closeList(kind) {
    const box = comboOf(kind);
    if (!box) return;
    box.querySelector('.dn4-list').hidden = true;
    box.querySelector('input').setAttribute('aria-expanded', 'false');
    box.querySelector('input').removeAttribute('aria-activedescendant');
    if (box.classList.contains('is-open')) {   // màn rộng: ô gõ đóng theo danh sách
      box.classList.remove('is-open');
      boxOf(kind).setAttribute('aria-expanded', 'false');
      box.querySelector('.dn4-list').removeAttribute('style');
    }
    unfitList(kind);
    showPick(kind);
  }
  function choose(kind, id) {
    const changed = open.state[kind] !== id;
    open.state[kind] = id;
    closeList(kind);
    if (narrow()) comboOf(kind).querySelector('input').blur();   // điện thoại: chọn xong thì cất bàn phím, hiện lại nút Gửi Excel
    else boxOf(kind).focus({ preventScroll: true });
    if (kind === 'issuer' && changed) {   // đổi công ty đứng tên: tài khoản theo khối của công ty đó
      open.state.account = ownDefault(issuerOf(open.directory, id));
      showPick('account');
    }
    refreshV4();
  }
  function moveActive(kind, step) {
    const box = comboOf(kind), items = [...box.querySelectorAll('.dn4-opt')];
    if (!items.length) return;
    const at = Math.max(0, items.findIndex(item => item.classList.contains('is-active')));
    const next = items[(at + step + items.length) % items.length];
    items[at].classList.remove('is-active');
    next.classList.add('is-active');
    next.scrollIntoView({ block: 'nearest' });
    box.querySelector('input').setAttribute('aria-activedescendant', next.id);
  }
  // Bản in xem trên màn rộng là một tờ liền: bỏ khổ A4, lề xám và số trang; khoảng giữa bảng và PAYMENT còn một dòng. Cuộn tờ dài thì hàng tên cột và dòng tổng
  // đứng yên như Freeze Panes của Excel.
  const SHEET_CSS = '.lien,.lien body{background:#fff}.lien{overscroll-behavior:contain}.lien body{padding:0}.lien .debit-root [data-page]{width:auto!important;height:auto!important;margin:0;box-shadow:none}'
    + '.lien [data-blk="LH"]{padding-top:12px!important}.lien [data-page]>:last-child{padding-bottom:12px!important}'
    + '.lien [data-blk="TABLE"]+div{min-height:20px!important}.lien [data-footer]>:last-child{display:none}'
    + '.lien [data-reftop]{position:sticky;top:0;z-index:1}.lien [data-total]{position:sticky;bottom:0;z-index:1;background:#fff}';
  // Cột của bản in là số px cố định cho khổ A4; tờ rộng hơn thì mọi cột giãn theo cùng tỉ lệ, không dồn hết vào Shipper (1fr).
  function stretch(columns) {
    const parts = columns.split(' ').map(part => (part.endsWith('px') ? Number(part.slice(0, -2)) : null)), free = parts.filter(px => px === null).length;   // null: cột 1fr
    const rest = Math.max(1, (SHEET_PX - 88 - parts.reduce((sum, px) => sum + (px ?? 0), 0)) / Math.max(1, free));   // 88: lề hai bên 80 và 8px cuối dòng
    return parts.map(px => `minmax(${px ?? rest}px, ${px ?? rest}fr)`).join(' ');
  }
  const many = () => open.state.from !== null, writerV4 = () => (many() ? DebitNoteNhieuThangXlsx : DebitNoteV4Xlsx), sheetV4 = () => (many() ? DebitNoteNhieuThangIn : DebitNoteV4);
  const fileName = () => `${writerV4().baseName(open.doc)}.xlsx`;
  // Chứng từ theo bản sổ của hộp và lựa chọn đang có; `origin`, `book` khác lựa chọn thì chỉ để đếm dòng.
  function draft(origin = open.state.origin, book = open.book) {
    const s = open.state;
    const account = accountsFor(open.directory, s.issuer).find(item => item.id === s.account) ?? null;
    const config = effectiveConfig(open.config, account, issuerOf(open.directory, s.issuer));
    // Số debit: đuôi là số cuối tên sổ; ngày phát hành là ngày xuất theo giờ VN (VAT-DEBIT-01, người dùng 29/11/2026).
    const vat = bookVat() ? 'book' : s.vat.replace('10', ''), vatRate = bookVat()?.rate ?? (s.vat.endsWith('10') ? 10 : 8);
    const name = DebitNoteV4.splitName(defaultDisplay());   // BILL TO luôn là tên hiện tại của sổ: hộp này không có ô gõ tên
    const form = { number: model.suggestNumber('HTH', open.monthKey, defaultDisplay()), issueDate: todayIso(), vat, vatRate, accountStatus: s.accountStatus, book: defaultDisplay(),
      customer: { nameEn: name.en, nameZh: name.zh, legal: billText(billOf()) } };
    const source = { model, feeTypes: open.feeTypes, feeColumnIds: feeColumns(open.book), config, form };
    return many() ? DebitNoteNhieuThang.fromLedger(book, { ...source, from: s.from, to: open.monthKey }) : DebitNoteV4.fromLedger(book, open.monthKey, { ...source, origin });
  }
  const billOf = () => customersOf(open.directory).find(item => item.pickLabel === open.state.bill) ?? null;
  // Mọi chữ, số sẽ in, thành một chuỗi để so trước và sau khi đọc lại sổ.
  function paperV4() {
    const doc = draft(), rest = many() || doc.showAccount;
    return { paper: sheetV4().pagesHtml(doc, many() ? DebitNoteNhieuThangIn.whole(doc) : [{ kind: 'single', rows: doc.rows }]), total: doc.total.amount, rest: rest ? (many() ? doc.outstanding : doc.account.outstanding) : null };
  }
  // Trả về true khi được ra file. Tháng bắt đầu không còn chuyến thì hộp về một tháng: dừng để người xuất thấy, không lặng lẽ ra file khác.
  function renewV4({ book, feeTypes, name }) {
    const before = paperV4(), from = open.state.from;
    Object.assign(open, { book, feeTypes, name });
    showHead();
    refreshV4();
    if (open.state.from !== from) { refreshV4({ text: `Chưa ra file: tháng ${monthLabel(from)} không còn chuyến trên sổ. Xem lại rồi bấm lần nữa.` }); return false; }
    if (!open.ready) return false;
    const after = paperV4(), by = !many() && before.total !== after.total ? 'total' : 'rest';
    refreshV4(sayChange({ ...before, sum: before[by] }, { ...after, sum: after[by], what: by === 'total' ? 'tổng' : 'còn nợ' }));
    return true;
  }
  // Dựng chứng từ theo lựa chọn, chia trang (đo trong khung xem trước) rồi vẽ; nút xuất chỉ khóa khi còn chặn. `notice`: câu của lần xuất
  // vừa rồi; đổi lựa chọn là vẽ lại không kèm câu đó.
  function refreshV4(notice = null) {
    const s = open.state;
    showVat();
    showFrom();
    if (isWide()) dialog.querySelector('.dn4-done').hidden = true;   // đổi lựa chọn thì lời nhắn vừa xuất đã cũ
    const doc = draft();
    const warehouse = dialog.querySelector('[name="origin"]');
    const origins = [...doc.origins].sort((a, b) => Number(!a.value) - Number(!b.value));   // nhóm chưa có kho đứng cuối
    warehouse.innerHTML = `<option value="all">${isWide() ? 'Mọi kho' : 'Tất cả'}</option>` + origins.map(item =>
      `<option value="${escape(JSON.stringify(item.value))}">${escape(item.label)}</option>`).join('');
    warehouse.value = s.origin === null ? 'all' : JSON.stringify(s.origin);
    warehouse.title = s.origin === null ? 'Xuất theo kho' : `Xuất theo kho: ${doc.originLabel}`;   // tên dài bị cắt "…" ở đầu hộp
    const scope = dialog.querySelector('.dn4-scope');
    scope.textContent = s.origin === null
      ? 'Lọc theo cột Nơi đi. Dòng thiếu kho và điều chỉnh tháng ở nhóm Chưa có kho / phí chung.'
      : `Đang xuất: ${doc.originLabel}. Không in số dư và phiếu thu chung của sổ. Phí chưa có kho nằm ở nhóm Chưa có kho / phí chung.`;
    scope.classList.toggle('is-filter', s.origin !== null);
    dialog.querySelector('.dn4-origin').classList.toggle('is-filter', s.origin !== null);
    const blocks = [...(open.configError ? [{ text: `Không đọc được cấu hình debit note: ${open.configError}` }] : []),
      ...(many() ? DebitNoteNhieuThang : DebitNoteV4).checks(doc).filter(item => item.level === 'block')];
    Object.assign(open, { doc, ready: blocks.length === 0, notice });
    const accountBox = dialog.querySelector('[name="accountStatus"]');
    const manualVat = s.vat !== '' && !bookVat();
    if (accountBox) { accountBox.disabled = manualVat || s.origin !== null; accountBox.checked = s.accountStatus && !accountBox.disabled; }
    dialog.querySelector('.dn4-why').textContent = manualVat ? ' (không in khi có VAT)' : s.origin !== null ? ' (không in khi lọc kho)' : '';
    const stop = dialog.querySelector('.debit-checks');
    stop.textContent = blocks.map(item => `Chưa xuất được: ${item.text}`).concat(notice?.stop ? notice.text : []).join(' ');
    stop.hidden = !stop.textContent;
    const news = dialog.querySelector('.dn4-moi');
    news.textContent = notice && !notice.stop ? notice.text : '';
    news.hidden = !news.textContent;
    for (const button of dialog.querySelectorAll('.debit-print, .debit-excel')) button.disabled = !open.ready;
    dialog.querySelector('.debit-excel').textContent = narrow() ? 'Gửi Excel' : 'Tải Excel';
    dialog.querySelector('.debit-print').textContent = 'PDF';
    dialog.querySelector('.dn4-status').title = dialog.querySelector('.dn4-why').textContent.trim() || (isWide() ? 'In thêm khối ACCOUNT STATUS: nợ trước, kỳ này, đã thu, còn nợ' : '');
    const missing = doc.rows.filter(row => !row.feeOnly && row.amount === null).length;
    // Giá lạ còn chờ ở ô (GIA-DON-VI-01): file lấy số trong sổ, không chặn; nói ra vì người vừa gõ tưởng số đó đã có trong file.
    // Đếm bằng chính chứng từ của riêng các chuyến có giá chờ, nên bỏ điều chỉnh cả tháng: mỗi điều chỉnh cũng là một dòng (DEBIT-NOTE-06).
    const linesOf = keys => { const at = (kind, rows) => (rows ?? []).filter(row => keys.includes(`${kind}-${row.id}`)); return keys.length ? draft(s.origin, { ...open.book, trips: at('trip', open.book.trips), legacy_rows: at('legacy', open.book.legacy_rows), adjustments: [] }).rows.length : 0; };
    const unsaved = linesOf(ctx.heldPrices(open.book).map(item => item.key)), waits = ctx.feeWaits().filter(item => linesOf([item.row])), typedFees = waits.filter(item => item.amount !== null).length,
      voids = waits.reduce((sum, item) => sum + (item.amount === null ? item.count : 0), 0);   // PHI-ROI-O-01: phí chờ xóa vẫn nằm trong file, phí chưa ghi thì chưa
    // Xuất một kho: dòng chưa ghi kho không nằm trong file, nói số dòng để người xuất không sót tiền.
    const noOrigin = s.origin && !many() ? draft('').rows.length : 0;
    const undated = many() ? doc.payments.filter(item => item.date === null).length : 0;
    const warnings = [undated ? `${undated} lần trả không rõ ngày` : '', noOrigin ? `chưa gồm ${noOrigin} dòng chưa ghi kho` : '',
      missing ? `${missing} chuyến chưa có giá` : '', unsaved ? `${unsaved} giá chưa ghi` : '', typedFees ? `${typedFees} phí chưa ghi` : '', voids ? `${voids} khoản chờ xóa còn tính` : '', doc.oceanMissing ? `${doc.oceanMissing} chuyến chưa nhập cước tàu` : '',
      doc.vesselMissing ? `${doc.vesselMissing} chuyến chưa đủ tên tàu, ETD, ETA` : '', doc.vesselUnread ? 'chưa đọc được tên tàu từ file booking' : ''].filter(Boolean);
    // Điện thoại: dòng tóm tắt dưới tên hộp. Màn rộng: chỉ cho trình đọc màn hình, mắt đọc ở dòng tổng và dòng chân của bảng.
    dialog.querySelector('.debit-status').textContent = [doc.originLabel, `${doc.total.count} container`, many() ? `còn nợ ${dotted(doc.outstanding)} đ` : `${dotted(doc.total.amount)} đ`, ...warnings].filter(Boolean).join(' · ');
    if (isWide()) drawWide(doc, billOf(), warnings);
    else if (many()) dialog.querySelector('.dn4-table').innerHTML = DebitNoteNhieuThangBang.table(doc);   // điện thoại: phần tổng thay chỗ tờ in thu nhỏ
    const target = dialog.querySelector('.debit-preview')?.contentDocument;
    if (many() && !isWide()) fitPreview();   // điện thoại gộp tháng: không vẽ tờ thu nhỏ, bản in xem bằng nút PDF
    else if (target) {
      if (!target.querySelector('.debit-root')) {
        target.open();
        target.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${NO_INFLATE}html,body{margin:0;background:#e6e9ee}body{padding:12px}`
          + '.debit-root{zoom:.6}.debit-root [data-page]{margin:0 auto 16px;box-shadow:0 1px 6px #0003}'
          + `${SHEET_CSS}</style></head><body><div class="debit-root"></div></body></html>`);
        target.close();
        // Bấm vào tờ thì tiêu điểm vào khung; Esc ở đó vẫn có tác dụng.
        target.addEventListener('keydown', event => { if (event.key === 'Escape') back(); });
      }
      // Màn rộng: một tờ liền như file Excel, PAYMENT ngay dưới dòng tổng. Chia trang A4 chỉ có khi in (printV4 tự chia lại).
      target.documentElement.classList.toggle('lien', isWide());
      // Màn rộng vẫn chạy, kể cả khi đang xem bảng gọn: split còn đo bề rộng cột cho file Excel (khung bị ẩn bằng visibility nên vẫn đo được).
      // File nhiều tháng tự tính bề rộng cột nên chỉ cần đo cột cho tờ in, không chia trang (sổ dài tới vài trăm dòng).
      if (many()) DebitNoteV4.fitColumns(doc, target);
      const pages = many() ? DebitNoteNhieuThangIn.whole(doc) : DebitNoteV4.split(doc, target);
      target.querySelector('.debit-root').innerHTML = sheetV4().pagesHtml(doc, isWide() && !many() ? [{ kind: 'single', rows: doc.rows }] : pages);
      if (isWide()) for (const row of target.querySelectorAll('[data-reftop], [data-row], [data-band], [data-total]')) row.style.gridTemplateColumns = stretch(row.style.gridTemplateColumns);
      fitPreview();
    }
    write(V4_CUSTOMER_KEY, { issuer: s.issuer, account: s.account, bill: s.bill, accountStatus: s.accountStatus === true, vat: s.vat });
  }
  // Tháng chọn được trong hộp: các tháng có chuyến lên chứng từ (chuyến web đã xác nhận, dòng chuyến của sổ gốc), mới trước.
  const monthsOnBook = () => {
    const snap = open.book, month = row => String(row.month ?? '').slice(0, 7);
    return [...new Set([...(snap.trips ?? []).filter(trip => !trip.deleted && trip.status === 'confirmed').map(month),
      ...(snap.legacy_rows ?? []).filter(row => row.kind === 'trip' && !row.current?.deleted).map(month)].filter(Boolean))];
  };
  // Tên sổ và các tháng chọn được: vẽ lúc mở hộp và sau mỗi lần đọc lại sổ.
  function showHead() {
    const title = dialog.querySelector('.dn4-head h2');
    title.title = defaultDisplay();
    title.textContent = `Debit note · ${defaultDisplay()}`;
    dialog.querySelector('.dn4-month').innerHTML = [...new Set([open.monthKey, ...monthsOnBook()])].sort().reverse()
      .map(key => `<option value="${key}"${key === open.monthKey ? ' selected' : ''}>Tháng ${escape(monthLabel(key))}</option>`).join('');
  }
  function showV4(monthKey, opener, config, configError = '', directory = null, directoryError = '') {
    const remembered = read(V4_CUSTOMER_KEY);
    const companies = customersOf(directory);
    // Lựa chọn đã nhớ mà không còn trên Sheet thì coi như chưa chọn.
    const keep = (value, list, key) => (list.some(item => item[key] === value) ? value : '');
    const issuer = keep(remembered.issuer, companies, 'pickLabel');
    open = { ...bookNow(), v4: true, print: false, monthKey, opener, config, configError, directory, directoryError,
      state: { from: null, origin: null, issuer, account: keep(remembered.account, accountsFor(directory, issuer), 'id'), bill: keep(remembered.bill, companies, 'pickLabel'),
        accountStatus: remembered.accountStatus === true, vat: VAT_CHOICES.some(([value]) => value && value === remembered.vat) ? remembered.vat : '' } };
    picking = null;
    // tabindex -1: bấm vào chỗ trống trong hộp thì tiêu điểm vẫn ở trong hộp, Esc còn tác dụng.
    dialog.innerHTML = `<div class="debit-panel dn4" tabindex="-1"><header><div class="dn4-head"><h2></h2><small class="debit-status" role="status"></small></div><div class="dn4-bar"></div>`
      + `<label class="dn4-when"><span>Tháng</span><select class="dn4-month" aria-label="Tháng công nợ"></select>${caret}</label>`
      + '<button type="button" class="debit-close" aria-label="Đóng"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg></button>'
      + `</header><div class="dn4-alerts"></div><div class="dn4-boxes">${boxesHtml()}</div><div class="debit-main"><div class="dn4-side"><div class="dn4-form"><label class="debit-field dn4-from"><span>Gộp nhiều tháng</span><select name="from" aria-label="Gộp nhiều tháng"></select>${caret}</label><label class="debit-field dn4-origin"><span>Kho<span> / Nơi đóng hàng</span></span><select name="origin" title="Xuất theo kho" aria-describedby="dn4-scope"></select>${caret}</label><p id="dn4-scope" class="dn4-note dn4-scope" role="status"></p>${picksHtml()}</div><div class="dn4-done" role="status" hidden></div>`
      + '<div class="dn4-actions"><p class="dn4-moi" role="status" hidden></p><p class="debit-checks" role="status" hidden></p><button type="button" class="debit-excel dn4-primary">Tải Excel</button><button type="button" class="debit-print">PDF</button><button type="button" class="dn4-look">Xem bản in</button></div></div>'
      + '<div class="dn4-table" tabindex="-1"></div><div class="debit-body"><iframe class="debit-preview" title="Xem trước debit note" tabindex="-1"></iframe></div></div><div class="dn4-foot"></div></div>';
    dialog.hidden = false;
    arrange();
    showHead();
    for (const [kind] of PICKS) showPick(kind);
    refreshV4();
    dialog.querySelector(open.ready ? '.debit-excel' : '.debit-close').focus();
  }
  function blobOf(bytes) { return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }); }
  function downloadV4(bytes) {
    const url = URL.createObjectURL(blobOf(bytes));
    const link = document.createElement('a');
    link.href = url; link.download = fileName();
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  // Điện thoại: mở khung chia sẻ của máy (chọn Zalo, WeChat) nếu trình duyệt chia sẻ được file; không thì tải về như máy tính.
  async function sendV4() {
    const bytes = writerV4().xlsx(open.doc), name = fileName();
    const file = narrow() && typeof File === 'function' ? new File([bytes], name, { type: blobOf(bytes).type }) : null;
    if (file && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); showDone(true); }
      catch (error) { if (error?.name !== 'AbortError') { downloadV4(bytes); showDone(false); } }
      return;
    }
    downloadV4(bytes);
    showDone(false);
  }
  // Xuất xong: tên file và lời nhắn Việt/Trung để dán kèm file vào Zalo/WeChat.
  function messageOf(doc) {
    const [year, month] = doc.monthKey.split('-').map(Number);
    if (many()) {
      const [firstYear, first] = doc.from.split('-').map(Number), one = firstYear === year, sum = doc.total.amount + doc.adjustments;
      return `Gửi anh/chị bảng công nợ tháng ${first}${one ? '' : `/${firstYear}`} đến ${month}/${year}: ${doc.opening ? `nợ trước ${dotted(doc.opening)} đ, ` : ''}`
        + `${doc.total.count} container, tổng ${dotted(sum)} đ, đã trả ${dotted(doc.paid)} đ, còn nợ ${dotted(doc.outstanding)} đ.\n`
        + `您好，附上${firstYear}年${first}月至${one ? '' : `${year}年`}${month}月对账单：${doc.opening ? `期初余额${DebitNoteV4.money(doc.opening)}越南盾，` : ''}`
        + `${doc.total.count}个柜，账单合计${DebitNoteV4.money(sum)}越南盾，已付款${DebitNoteV4.money(doc.paid)}越南盾，未结余额${DebitNoteV4.money(doc.outstanding)}越南盾。`;
    }
    const scope = doc.originLabel ? ` (${doc.originLabel})` : '';
    return `Gửi anh/chị debit note tháng ${month}/${year}${scope}: ${doc.total.count} container, tổng ${dotted(doc.total.amount)} đ.\n`
      + `您好，附上${year}年${month}月账单${doc.originLabel ? ` (${DebitNoteV4.latin(doc.originLabel)})` : ''}：${doc.total.count}个柜，合计${DebitNoteV4.money(doc.total.amount)}越南盾。`;
  }
  function showDone(shared) {
    const done = dialog.querySelector('.dn4-done');
    done.innerHTML = `<p class="dn4-done-title"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>`
      + `${shared ? 'Đã mở khung gửi file' : 'Đã tải file Excel'}</p><p class="dn4-file">${escape(fileName())}</p>${open.notice && !isWide() ? `<p class="dn4-done-moi">${escape(open.notice.text)}</p>` : ''}<p class="dn4-msg">${escape(messageOf(open.doc))}</p>`
      + `<div class="dn4-done-actions"><button type="button" class="dn4-copy">Copy lời nhắn</button><button type="button" class="dn4-back">${isWide() ? 'Đóng' : 'Sửa lại'}</button></div>`;
    done.hidden = false;
    // Màn rộng: lời nhắn là thẻ nổi dưới nút Tải Excel, bảng vẫn thấy; điện thoại thay chỗ các ô chọn.
    dialog.querySelector('.dn4-form').hidden = !isWide();
    dialog.querySelector('.dn4-actions').hidden = !isWide();
    done.querySelector('.dn4-copy').focus();
  }
  function hideDone() {
    dialog.querySelector('.dn4-done').hidden = true;
    dialog.querySelector('.dn4-form').hidden = false;
    dialog.querySelector('.dn4-actions').hidden = false;
    dialog.querySelector('.debit-excel').focus();
  }
  async function copyMessage(button) {
    const text = messageOf(open.doc);
    // Clipboard của trình duyệt có thể treo khi chờ quyền (Chrome không giao diện trên Linux) thay vì báo lỗi: chờ tối đa 0,8 giây.
    const wrote = await Promise.race([navigator.clipboard?.writeText(text).then(() => true, () => false) ?? Promise.resolve(false),
      new Promise(resolve => { setTimeout(() => resolve(false), 800); })]);
    if (!wrote) {   // trình duyệt chặn clipboard (trang không an toàn, chưa cho quyền): chép bằng ô ẩn
      const area = document.createElement('textarea');
      area.value = text; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;left:-9999px';
      document.body.append(area); area.select(); document.execCommand?.('copy'); area.remove();
      button.focus();   // ô ẩn vừa lấy tiêu điểm: trả lại, không thì Esc không tới hộp
    }
    button.textContent = 'Đã copy';
  }
  // In bằng khung ẩn: chia trang lại trong chính khung in (cùng bề ngang 297mm), khổ A4 ngang lề 0 theo @page.
  function printV4() {
    const frame = document.createElement('iframe');
    frame.className = 'debit-print-frame';
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:297mm;height:210mm;border:0;right:0;bottom:0;visibility:hidden';
    document.body.append(frame);
    const target = frame.contentDocument;
    target.open();
    target.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(writerV4().baseName(open.doc))}</title><style>${NO_INFLATE}${DebitNoteV4.PRINT_CSS}</style></head><body></body></html>`);
    target.close();
    const pages = sheetV4().split(open.doc, target);
    target.body.innerHTML = sheetV4().pagesHtml(open.doc, pages);
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
  }
  async function show(monthKey, opener) {
    configLoad ??= ctx.api.readDebitConfig();
    // Sửa 13/11/2026: bấm nút từ ô đang gõ thì ô đó vừa gửi lệnh lưu; chờ lệnh xong và sổ đọc lại rồi mới dựng chứng từ.
    await ctx.api.settle?.();
    let config = null, configError = '';
    try { config = await configLoad; } catch (error) { configError = CongNoNet.messageOf(error); configLoad = null; }
    const asked = new URLSearchParams(location.search).get('debit');
    const template = ['v3', 'v4'].includes(asked) ? asked : config?.template ?? 'v3';
    ownCompany = config?.company ?? {};
    if (template !== 'v4') { showV3(monthKey, opener); return; }
    // Danh bạ đọc lại mỗi lần mở hộp (Sheet sửa xong thì lần mở sau thấy); lỗi thì hộp vẫn dùng như trước.
    let directory = null, directoryError = '';
    try { directory = await (ctx.api.readCompanyInfo?.() ?? null); } catch (error) { directoryError = CongNoNet.messageOf(error); }
    showV4(monthKey, opener, config ?? {}, configError, directory, directoryError);
  }

  function close() {
    const opener = open?.opener;
    dialog.hidden = true; dialog.innerHTML = ''; open = null;
    const again = opener?.dataset?.month && root.querySelector(`.debit-open[data-month="${CSS.escape(opener.dataset.month)}"]`);
    (again || opener)?.focus?.();
  }
  const baseName = () => writer.baseName(open.state, open.monthKey, !open.official);
  function download() {
    const bytes = writer.xlsx(open.note, open.state, { model, draft: !open.official });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const link = document.createElement('a');
    link.href = url; link.download = `${baseName()}.xlsx`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  // In bằng khung ẩn để không bị chặn cửa sổ bật lên; chọn "Lưu dưới dạng PDF" để ra file PDF (tên file = tiêu đề).
  function print() {
    const frame = document.createElement('iframe');
    frame.className = 'debit-print-frame';
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
    document.body.append(frame);
    frame.contentDocument.open();
    frame.contentDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escape(baseName())}</title><style>${NO_INFLATE}${printer.printCss(open.state.issuer.name)}</style></head>
      <body>${printer.html(open.note, open.state, { model, draft: !open.official })}</body></html>`);
    frame.contentDocument.close();
    printer.fitSummary(frame.contentDocument);
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
  }
  root.addEventListener('click', event => {
    const button = event.target.closest('.debit-open');
    if (button) show(button.dataset.month, button);
  });
  // Bấm ra nền thì đóng hộp; trừ khi cú bấm đó để đóng danh sách đang mở, hoặc bôi đen chữ trong ô rồi thả chuột ra nền.
  let outside = false, pressed = null;   // pressed: khối đang mở mà bị nhấn lại, cú bấm đó chỉ để đóng danh sách
  // Esc lùi một bước: đóng lời nhắn, về bảng gọn, rồi mới đóng hộp.
  function back() {
    if (open?.v4 && isWide() && !dialog.querySelector('.dn4-done').hidden) hideDone();
    else if (open?.print && isWide()) { showPrint(false); dialog.querySelector('.dn4-look').focus(); }
    else close();
  }
  dialog.addEventListener('click', event => {
    const again = pressed; pressed = null;
    if (event.target.closest('.debit-close') || (event.target === dialog && outside)) close();
    else if (event.target.closest('.debit-excel')) ctx.api.track(exportFresh(event.target.closest('.debit-excel'), open.v4 ? sendV4 : download));
    else if (event.target.closest('.debit-print')) ctx.api.track(exportFresh(event.target.closest('.debit-print'), open.v4 ? printV4 : print));
    else if (event.target.closest('.dn4-copy')) copyMessage(event.target.closest('.dn4-copy'));
    else if (event.target.closest('.dn4-back')) hideDone();
    else if (event.target.closest('.dn4-look')) showPrint(!open.print);
    else if (event.target.closest('.dn4-box')) { if (event.target.closest('.dn4-box') !== again) openPick(kindOf(event.target)); }
    else if (open?.v4 && event.target.matches('.dn4-combo input') && comboOf(kindOf(event.target)).querySelector('.dn4-list').hidden) {
      event.target.value = '';   // bấm lại vào ô đang chọn (sau khi đã chọn một dòng) thì thả lại cả danh sách
      openList(kindOf(event.target));
    }
  });
  // Ô gõ tìm của hộp v4: bấm vào thả danh sách, gõ lọc, bấm (nhấn chuột) một dòng là chọn; rời ô là đóng.
  const kindOf = target => target?.closest?.('.dn4-pick, .dn4-box')?.dataset.kind;
  dialog.addEventListener('focusin', event => {
    const kind = open?.v4 && event.target.matches('.dn4-combo input') && kindOf(event.target);
    if (!kind) return;
    event.target.placeholder = isWide() ? PICKS.find(([name]) => name === kind)[2] : chosen(kind).main;   // màn rộng: lựa chọn cũ có dấu ✓ trong danh sách
    event.target.value = '';
    openList(kind);
  });
  dialog.addEventListener('focusout', event => {
    const kind = open?.v4 && event.target.matches('.dn4-combo input') && kindOf(event.target);
    if (kind) closeList(kind);
  });
  dialog.addEventListener('mousedown', event => {
    outside = event.target === dialog && !dialog.querySelector('.dn4-pick.is-open');
    pressed = event.target.closest('.dn4-box[aria-expanded="true"]');
    // Nhấn trong khung chọn: tiêu điểm ở lại ô gõ, không thì khung đóng trước khi bấm xong.
    if (open?.v4 && !event.target.matches('input') && event.target.closest('.dn4-pick.is-open')) event.preventDefault();
    const option = open?.v4 && event.target.closest('.dn4-opt');
    if (!option) return;
    event.preventDefault();   // giữ con trỏ ở ô, chọn trước khi ô mất chọn
    choose(kindOf(option), option.dataset.id);
  });
  dialog.addEventListener('input', event => {
    if (open?.v4) { const kind = event.target.matches('.dn4-combo input') && kindOf(event.target); if (kind) openList(kind, event.target.value); return; }
    if (!open || !event.target.closest('.debit-form, .debit-ack') || event.target.name === 'issuerCode') return;   // đổi công ty xử lý ở change
    if (event.target.name === 'number') event.target.dataset.touched = '1';
    (open.v4 ? refreshV4 : refresh)();
  });
  // Hai chỗ cuộn của màn rộng: bảng gọn và tờ in.
  const scrollers = () => [dialog.querySelector('.dn4-table'), dialog.querySelector('.debit-preview').contentDocument.documentElement];
  dialog.addEventListener('change', event => {
    if (!open) return;
    if (open.v4) {
      if (event.target.name === 'accountStatus') { open.state.accountStatus = event.target.checked; refreshV4(); }
      else if (event.target.name === 'vat') { open.state.vat = event.target.value; refreshV4(); }
      else if (event.target.name === 'from') { open.state.from = event.target.value || null; dialog.querySelector('.dn4-table').scrollTop = 0; refreshV4(); }
      else if (event.target.name === 'origin') { open.state.origin = event.target.value === 'all' ? null : JSON.parse(event.target.value); refreshV4(); }
      else if (event.target.matches('.dn4-month')) { Object.assign(open, { monthKey: event.target.value, top: null, was: null, rewind: open.print }); for (const page of scrollers()) page.scrollTop = 0; open.state.origin = null; if (!isWide()) hideDone(); refreshV4(); }
      return;
    }
    if (event.target.name === 'issuerCode') {   // đổi bên phát hành: điền lại thông tin công ty và gợi ý số mới
      const company = profile(event.target.value);
      for (const [group, values] of Object.entries(company))
        for (const [key, value] of Object.entries(values)) { const input = dialog.querySelector(`[name="${group}.${key}"]`); if (input) input.value = value ?? ''; }
      const number = dialog.querySelector('[name="number"]');
      if (!number.dataset.touched) number.value = model.suggestNumber(event.target.value, open.monthKey);
    }
    if (event.target.closest('.debit-form, .debit-ack')) refresh();
  });
  dialog.addEventListener('keydown', event => {
    const kind = open?.v4 && event.target.matches?.('.dn4-combo input') && kindOf(event.target);
    if (kind) {
      const list = comboOf(kind).querySelector('.dn4-list');
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); if (list.hidden) openList(kind); else moveActive(kind, event.key === 'ArrowDown' ? 1 : -1); return; }
      if (event.key === 'Enter') { event.preventDefault(); const active = list.querySelector('.dn4-opt.is-active'); if (!list.hidden && active) choose(kind, active.dataset.id); return; }
      if (event.key === 'Tab' && isWide()) boxOf(kind).focus({ preventScroll: true });   // sang ô kế trong hàng, tính từ ô vừa mở
      if (event.key === 'Escape' && !list.hidden) { event.preventDefault(); closeList(kind); if (isWide()) boxOf(kind).focus({ preventScroll: true }); else event.target.select(); return; }
    }
    if (event.key === 'Escape') { event.preventDefault(); back(); return; }
    // Tháng nhiều chuyến: Page Down, Page Up cuộn bảng (hoặc tờ in) dù con trỏ đang ở nút hay khối nào.
    if (['PageDown', 'PageUp'].includes(event.key) && isWide() && !event.target.matches('select')) {
      event.preventDefault();
      const page = scrollers()[open.print ? 1 : 0];
      page.scrollTop += (event.key === 'PageDown' ? 0.7 : -0.7) * page.clientHeight;   // 0,7: hàng tên cột và dòng tổng che một phần khung
      return;
    }
    if (event.key !== 'Tab') return;   // giữ Tab trong hộp
    const items = [...dialog.querySelectorAll('button, input, select, textarea')].filter(item => !item.disabled && item.getClientRects().length > 0);
    const at = items.indexOf(document.activeElement);
    if (event.shiftKey && at <= 0) { event.preventDefault(); items[items.length - 1].focus(); }
    else if (!event.shiftKey && at === items.length - 1) { event.preventDefault(); items[0].focus(); }
  });
  ctx.busyChecks.push(() => !dialog.hidden);
};
