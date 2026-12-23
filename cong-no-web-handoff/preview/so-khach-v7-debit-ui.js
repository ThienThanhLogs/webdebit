/* Sổ khách V7 bản live — Debit Note theo tháng công nợ (DEBIT-NOTE-01, mẫu v3 DEBIT-NOTE-02, specs/v7-debit-note.md).
 * Nút "Debit note" ở tiêu đề tháng mở hộp: bên trái điền thông tin chứng từ (số, ngày, bên phát hành, khách, thanh toán,
 * tỷ giá), bên phải là các điểm chặn/cảnh báo và bản xem trước. Xuất PDF (hộp in trình duyệt) và Excel đối chiếu.
 * Dòng chứng từ, tổng, quy đổi USD và kiểm tra do model dựng (ARCH-03). Không gửi lệnh nào; thông tin công ty và khách
 * người lập đã điền được trình duyệt này nhớ để lần sau điền sẵn (không lưu lên máy chủ).
 * Mẫu v4 (DEBIT-NOTE-03) dùng hộp khác: màn rộng thì tờ debit chiếm gần hết màn và chọn thẳng trên tờ (DEBIT-TREN-TO-01), điện thoại
 * theo luồng D; ba ô gõ tìm tên, Excel là nút chính, bảng có gì xuất nấy (phần cuối file). */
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
  let open = null;   // { note, monthKey, opener, state }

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
  function defaultDisplay() {
    const row = live.customerRow?.(customerId);
    return String(row?.display_name ?? row?.name ?? live.customerName(customerId) ?? '').split(' · ')[0];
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
  function refresh() {
    const state = readForm();
    const checks = model.debitNoteChecks(open.note, state);
    const blocks = checks.filter(item => item.level === 'block').length, warns = checks.filter(item => item.level === 'warn').length;
    const ack = dialog.querySelector('.debit-ack input');
    const official = blocks === 0 && (warns === 0 || ack?.checked === true);
    open.state = state; open.official = official;
    dialog.querySelector('.debit-checks').innerHTML = checks.length ? checks.map(item => `<li class="is-${item.level}"><b>${LEVEL[item.level]}:</b> ${escape(item.text)}</li>`).join('')
      : '<li class="is-ok">Đủ điều kiện phát hành.</li>';
    const ackLabel = dialog.querySelector('.debit-ack');
    ackLabel.hidden = blocks > 0 || warns === 0;
    dialog.querySelector('.debit-status').textContent = `${open.note.containerCount} container · ${official ? 'bản chính thức' : 'bản nháp'}`;
    dialog.querySelector('.debit-print').textContent = official ? 'In / Lưu PDF' : 'In bản nháp';
    dialog.querySelector('.debit-excel').textContent = official ? 'Tải Excel' : 'Excel bản nháp';
    preview(printer.html(open.note, state, { model, draft: !official }));
    remember(state);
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
    if (open.v4 && onPaper()) { fitSheet(frame, box); return; }
    // Khung hẹp: v4 luôn vừa bề ngang khung (điện thoại tối đa .74); v3 chỉ thu trên điện thoại như cũ.
    box.style.zoom = (open.v4 || narrow()) && room > 0 ? String(Math.floor(Math.min(max, room / pagePx) * 100) / 100) : '';
    if (open.v4) frame.style.height = target.documentElement.style.overflowY = dialog.querySelector('.dn4').style.marginTop = '';
  }
  // Màn rộng: hộp giữa màn, tờ trải hết bề ngang hộp, hộp cao vừa tờ nên tháng ít chuyến không thừa chỗ. Tờ cao hơn màn thì thu chữ cho vừa;
  // phải thu quá nhỏ (dưới 1,08: chữ bảng còn 13px) thì giữ cỡ đầy bề ngang và cuộn trong khung tờ: hàng tên cột và dòng tổng đứng yên (SHEET_CSS).
  const SHEET_PX = 1123;   // A4 ngang 297mm: hẹp hơn thì cột chật hơn bản in
  function fitSheet(frame, box) {
    const panel = dialog.querySelector('.dn4'), pane = dialog.querySelector('.debit-body'), page = frame.contentDocument.documentElement, at = page.scrollTop;
    const across = () => Math.floor(page.clientWidth / SHEET_PX * 100) / 100;
    const height = zoom => { box.style.zoom = String(zoom); return Math.ceil(box.getBoundingClientRect().height); };
    page.style.overflowY = 'hidden';
    frame.style.height = '100vh';   // kéo hộp cao hết mức cho phép để đo chỗ dành cho tờ và lề trên dưới của hộp
    const room = pane.clientHeight, gap = (dialog.clientHeight - panel.offsetHeight) / 2, least = Math.min(1.08, across() * 0.9);
    let zoom = across();
    while (zoom >= least && height(zoom) > room) zoom = Math.round((zoom - 0.03) * 100) / 100;
    if (zoom < least) { page.style.overflowY = 'scroll'; zoom = across(); }
    frame.style.height = `${Math.min(room, height(zoom))}px`;
    page.scrollTop = at;   // đổi lựa chọn giữa chừng thì vẫn đứng ở dòng đang xem
    // Mở hộp, đổi tháng: giữa màn. Lọc kho, đổi công ty làm tờ dài ngắn khác đi thì mép trên đứng yên để nút không chạy khỏi con trỏ, chỉ nhích lên khi thiếu chỗ.
    const spare = dialog.clientHeight - panel.offsetHeight;
    open.top = Math.min(open.top ?? spare / 2, spare - gap);
    panel.style.marginTop = `${Math.round(open.top)}px`;
    panel.style.setProperty('--z', String(zoom));   // đầu hộp, dải báo thẳng lề với tờ, trừ thanh cuộn của tờ
    panel.style.setProperty('--bar', `${frame.clientWidth - page.clientWidth}px`);
  }
  addEventListener('resize', () => {
    if (!open) return;
    open.top = null;   // cỡ màn đổi: đặt hộp lại giữa màn
    if (open.v4 && onPaper()) for (const [kind] of PICKS) closeList(kind);
    if (open.v4 && arrange()) refreshV4();   // qua mốc điện thoại: đổi cả bố cục lẫn cách vẽ tờ
    else fitPreview();
  });
  function remember(state) {
    write(PROFILE_KEY, { ...read(PROFILE_KEY), [state.issuerCode]: { issuer: state.issuer, payment: state.payment } });
    write(CUSTOMER_KEY, { issuerCode: state.issuerCode, buyer: state.buyer, paymentDays: state.paymentDays, service: state.service, usd: { on: state.usd.on, source: state.usd.source } });
  }

  function showV3(monthKey, opener) {
    const note = model.debitNote(ctx.snapshot ?? {}, monthKey, ctx.feeTypes ?? []);
    const saved = read(CUSTOMER_KEY);
    const issuerCode = ISSUERS.some(item => item.code === saved.issuerCode) ? saved.issuerCode : 'HTH';
    const company = profile(issuerCode);
    const state = { number: model.suggestNumber(issuerCode, monthKey), issueDate: todayIso(), paymentDays: Number.isInteger(saved.paymentDays) ? saved.paymentDays : 15,
      service: saved.service || defaultService(), vatNo: '', issuerCode, issuer: company.issuer, payment: company.payment,
      buyer: { display: defaultDisplay(), legal: '', address: '', attn: '', ...saved.buyer },
      usd: { on: saved.usd?.on === true, rate: '', source: saved.usd?.source ?? '', date: todayIso() } };
    open = { note, monthKey, opener };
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
  const PICKS = [['issuer', 'Đứng tên', 'Gõ tên công ty', 'Chọn công ty'], ['account', 'Nhận tiền vào', 'Gõ tên chủ tài khoản, ngân hàng', 'Chọn tài khoản'],
    ['bill', 'Gửi cho', 'Gõ tên công ty khách', 'Chọn khách']];   // mã, nhãn, gợi ý trong ô gõ, chữ trên ô còn trống
  // Các lựa chọn của một ô: id, dòng chính, dòng phụ (trong danh sách), dòng xem lại (dưới ô), chữ để tìm.
  function pickOptions(kind) {
    const directory = open.directory, config = open.config ?? {};
    if (kind === 'account') {
      const pay = config.payment ?? {};
      const first = pay.account
        ? { id: '', main: pay.beneficiary || 'Tài khoản theo cấu hình', sub: [pay.bank, tail(pay.account), 'theo cấu hình'].filter(Boolean).join(' · '), brief: tail(pay.account) }
        : { id: '', main: 'Chưa chọn', sub: 'Chứng từ in [Account no.]' };
      return [{ ...first, note: first.sub },
        ...accountsFor(directory, open.state.issuer).map(item => ({ id: item.id, main: item.beneficiary || item.label,
          sub: [item.bank, item.currency, tail(item.account), item.own ? `của ${item.own}` : ''].filter(Boolean).join(' · '),
          brief: [item.currency, tail(item.account)].filter(Boolean).join(' '), note: [item.bank, item.currency, `STK ${item.account}`, item.swift ? `SWIFT ${item.swift}` : ''].filter(Boolean).join(' · ') }))];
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
  const VAT_CHOICES = [['', 'Không'], ['price', '8% trên Unit price'], ['row', '8% trên cả dòng (giá + phí)'], ['price10', '10% trên Unit price'], ['row10', '10% trên cả dòng (giá + phí)']];
  // VAT-SO-01: tháng sổ đã cộng VAT thì chứng từ lấy VAT của sổ (ô chọn khóa) và in được ACCOUNT STATUS.
  const BOOK_VAT = { price: 'trên đơn giá', row: 'trên cả chuyến', custom: 'trên các khoản đã chọn' };
  const bookVat = () => { const set = model.vatAt(ctx.snapshot?.vat, open.monthKey); return BOOK_VAT[set.base] ? set : null; };
  // Mỗi tháng một mức (VAT-SO-03): vẽ lại theo tháng đang chọn, không thì đổi tháng trong hộp mà ô vẫn ghi mức của tháng cũ.
  function showVat() {
    const book = bookVat(), select = dialog.querySelector('[name="vat"]'), text = book && `Theo sổ: ${book.rate}% ${BOOK_VAT[book.base]}`;
    select.closest('.dn4-vat').classList.toggle('is-book', Boolean(book));
    select.disabled = Boolean(book);
    select.title = book ? `${text}. Đổi bằng nút VAT trên thanh bảng chuyến` : '';
    select.innerHTML = book ? `<option selected>${onPaper() ? `${book.rate}% theo sổ` : text}</option>` : VAT_CHOICES.map(([value, label]) => `<option value="${value}"${open.state.vat === value ? ' selected' : ''}>${label}</option>`).join('');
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
      + `<label class="dn4-check dn4-status"><input type="checkbox" name="accountStatus"${open.state.accountStatus ? ' checked' : ''}> <span>In thêm <span class="dn4-word">ACCOUNT STATUS</span></span><small class="dn4-why"></small></label>`;
  }
  // Màn rộng: ba ô này đứng cùng hàng với tháng, kho, VAT ở đầu hộp; bấm thì ô gõ tìm mở ngay tại đó.
  const boxesHtml = () => PICKS.map(([kind, label]) => `<button type="button" class="dn4-box" data-kind="${kind}" aria-haspopup="listbox"><span>${label}</span><b></b>${caret}</button>`).join('');
  // Ô gõ tìm: bấm vào là thả cả danh sách (chữ trong ô xóa, chữ cũ thành gợi ý), gõ là lọc, bỏ dấu khi so; rời ô thì hiện lại lựa chọn.
  const comboOf = kind => dialog.querySelector(`.dn4-pick[data-kind="${kind}"]`);
  function showPick(kind) {
    const box = comboOf(kind), option = chosen(kind);
    box.querySelector('input').value = option.main;
    const issuer = kind === 'account' && !open.state.account ? issuerOf(open.directory, open.state.issuer) : null;
    const noAccount = Boolean(issuer && !issuer.accounts?.length);
    box.querySelector('.dn4-note').textContent = noAccount
      ? `${issuer.pickLabel} chưa có tài khoản ở cột ngân hàng trên Sheet. ${option.note}` : option.note;
    // Màn rộng: ô ở đầu hộp ghi lựa chọn đang dùng (tài khoản: loại tiền và 4 số cuối đứng trước nên không bị cắt); chỗ còn in [Tên trường] thì tô vàng.
    const empty = !option.id && (kind === 'bill' || !(kind === 'issuer' ? open.config?.company?.name : open.config?.payment?.account));
    const ask = PICKS.find(([name]) => name === kind)[3], item = boxOf(kind);
    for (const part of [box, item]) part.classList.toggle('is-empty', empty);
    box.classList.toggle('no-account', noAccount);
    item.querySelector('b').textContent = empty ? ask : [option.brief, option.main].filter(Boolean).join(' · ');
    item.title = noAccount ? box.querySelector('.dn4-note').textContent : empty ? '' : option.note;
  }
  // ---- Màn rộng (DEBIT-TREN-TO-01, người dùng 23/12/2026): mọi lựa chọn nằm một hàng ở đầu hộp, cuộn tờ dài vẫn thấy. ----
  // Bấm thẳng vào chữ in trên tờ cũng đổi được (markCells). Cùng một bộ ô chọn cho hai bố cục: điện thoại xếp thành cột như cũ.
  const FORM_ORDER = ['.dn4-origin', '.dn4-scope', '.dn4-pick[data-kind="issuer"]', '.dn4-pick[data-kind="account"]', '.dn4-pick[data-kind="bill"]', '.dn4-warn', '.dn4-vat', '.dn4-status'];
  const onPaper = () => Boolean(dialog.querySelector('.dn4.is-paper'));
  function arrange() {
    const panel = dialog.querySelector('.dn4'), part = name => panel.querySelector(name), wide = !narrow();
    if (panel.classList.contains('is-paper') === wide) return false;
    if (!part('.dn4-done').hidden) hideDone();
    for (const [kind] of PICKS) closeList(kind);
    panel.classList.toggle('is-paper', wide);
    const form = part('.dn4-form'), actions = part('.dn4-actions'), stop = part('.debit-checks');
    for (const item of part('.dn4-month').options) item.textContent = `${wide ? '' : 'Tháng '}${monthLabel(item.value)}`;   // màn rộng: nhãn Tháng nằm trên ô
    if (wide) {
      part('.dn4-alerts').append(...[stop, part('.dn4-warn'), part('.dn4-scope')].filter(Boolean));
      part('.dn4-bar').prepend(part('.dn4-when'), part('.dn4-origin'));
      part('.dn4-bar').append(part('.dn4-vat'), part('.dn4-status'));
      part('header').insertBefore(actions, part('.debit-close'));
    } else {
      form.append(...FORM_ORDER.map(part).filter(Boolean));
      part('header').insertBefore(part('.dn4-when'), part('.debit-close'));
      actions.prepend(stop);
      part('.dn4-side').append(form, part('.dn4-done'), actions);
    }
    return true;
  }
  // Đánh dấu chỗ in tên công ty, khách, tài khoản trên tờ xem trước: bấm vào là đổi, còn in [Tên trường] thì nền vàng nhạt (SHEET_CSS).
  // Chỉ gắn vào tờ trên màn; Excel và bản in dựng riêng nên không dính gì.
  function markCells(target) {
    const first = name => target.querySelector(`[data-blk="${name}"] > div`).firstElementChild;
    const cells = { issuer: [first('LH')], bill: [first('INFO').lastElementChild.lastElementChild],
      account: [...first('BOTTOM').lastElementChild.children].slice(0, 4).map(pair => pair.lastElementChild) };   // chủ tài khoản, ngân hàng, số, SWIFT; dòng Payment Ref. không chọn
    for (const [kind, list] of Object.entries(cells)) for (const cell of list) {
      Object.assign(cell.dataset, { pick: kind }, comboOf(kind).classList.contains('is-empty') ? { empty: '' } : {});
      cell.title = `Bấm để đổi: ${PICKS.find(([name]) => name === kind)[1]}`;
    }
  }
  // Mở ô gõ tìm đè lên chỗ vừa bấm (ô ở đầu hộp hoặc chữ in trên tờ), danh sách thả liền dưới; sát đáy màn thì thả lên trên.
  function openPick(kind, anchor) {
    open.anchor = anchor;
    comboOf(kind).classList.add('is-open');
    comboOf(kind).querySelector('input').focus({ preventScroll: true });   // vào ô là danh sách thả ra (focusin)
    placeCard(kind);
  }
  function placeCard(kind) {
    const card = comboOf(kind).querySelector('.dn4-card'), list = card.querySelector('.dn4-list'), box = open.anchor.getBoundingClientRect();
    const frame = open.anchor.ownerDocument === document ? null : dialog.querySelector('.debit-preview').getBoundingClientRect();
    const left = frame ? box.left + frame.left - 11 : box.left, start = frame ? box.top + frame.top - 8 : box.top;   // trên tờ: chữ gõ nằm đúng chỗ chữ in
    const typing = card.offsetHeight - list.offsetHeight, below = innerHeight - start - typing - 12, above = start - 12, up = below < 200 && above > below, width = Math.max(420, box.width);
    list.style.maxHeight = `${Math.min(320, up ? above : below)}px`;
    card.classList.toggle('is-up', up);
    Object.assign(card.style, { left: `${Math.min(left, innerWidth - width - 12)}px`, width: `${width}px`,
      top: up ? 'auto' : `${start}px`, bottom: up ? `${innerHeight - start - typing}px` : 'auto' });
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
      + ` data-id="${escape(option.id)}" aria-selected="${option.id === open.state[kind]}"><b>${escape(option.main)}</b><span>${escape(option.sub)}</span></div>`).join('')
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
  // Tờ liền trên màn rộng: bỏ khổ A4, lề xám và số trang; khoảng giữa bảng và PAYMENT còn một dòng. Cuộn tờ dài thì hàng tên cột và dòng tổng
  // đứng yên như Freeze Panes của Excel.
  const SHEET_CSS = '.lien,.lien body{background:#fff}.lien{overscroll-behavior:contain}.lien body{padding:0}.lien .debit-root [data-page]{width:auto!important;height:auto!important;margin:0;box-shadow:none}'
    + '.lien [data-blk="LH"]{padding-top:12px!important}.lien [data-page]>:last-child{padding-bottom:12px!important}'
    + '.lien [data-blk="TABLE"]+div{min-height:20px!important}.lien [data-footer]>:last-child{display:none}'
    + '.lien [data-reftop]{position:sticky;top:0;z-index:1}.lien [data-total]{position:sticky;bottom:0;z-index:1;background:#fff}'
    + '.lien [data-pick]{width:fit-content;max-width:100%;justify-self:start;cursor:pointer}.lien [data-pick="account"]{min-width:88px}.lien [data-empty]{background:#fdf3e1;box-shadow:-4px 0 #fdf3e1,4px 0 #fdf3e1}'
    + ['issuer', 'bill', 'account'].map(kind => `.lien:has([data-pick="${kind}"]:hover) [data-pick="${kind}"]`).join() + '{background:#eaf2fc;box-shadow:-4px 0 #eaf2fc,4px 0 #eaf2fc}';
  // Cột của bản in là số px cố định cho khổ A4; tờ rộng hơn thì mọi cột giãn theo cùng tỉ lệ, không dồn hết vào Shipper (1fr).
  function stretch(columns) {
    const parts = columns.split(' ').map(part => (part.endsWith('px') ? Number(part.slice(0, -2)) : null)), free = parts.filter(px => px === null).length;   // null: cột 1fr
    const rest = Math.max(1, (SHEET_PX - 88 - parts.reduce((sum, px) => sum + (px ?? 0), 0)) / Math.max(1, free));   // 88: lề hai bên 80 và 8px cuối dòng
    return parts.map(px => `minmax(${px ?? rest}px, ${px ?? rest}fr)`).join(' ');
  }
  const fileName = () => `${DebitNoteV4Xlsx.baseName(open.doc)}.xlsx`;
  // Dựng chứng từ theo lựa chọn, chia trang (đo trong khung xem trước) rồi vẽ; nút xuất chỉ khóa khi còn chặn.
  function refreshV4() {
    const s = open.state;
    showVat();
    if (onPaper()) dialog.querySelector('.dn4-done').hidden = true;   // đổi lựa chọn thì lời nhắn vừa xuất đã cũ
    const account = accountsFor(open.directory, s.issuer).find(item => item.id === s.account) ?? null;
    const bill = customersOf(open.directory).find(item => item.pickLabel === s.bill) ?? null;
    const config = effectiveConfig(open.config, account, issuerOf(open.directory, s.issuer));
    // Số debit: đuôi là số cuối tên sổ; ngày phát hành là ngày xuất theo giờ VN (VAT-DEBIT-01, người dùng 29/11/2026).
    const vat = bookVat() ? 'book' : s.vat.replace('10', ''), vatRate = bookVat()?.rate ?? (s.vat.endsWith('10') ? 10 : 8);
    const form = { number: model.suggestNumber('HTH', open.monthKey, defaultDisplay()), issueDate: todayIso(), vat, vatRate, accountStatus: s.accountStatus, book: defaultDisplay(),
      customer: { nameEn: s.nameEn, nameZh: s.nameZh, legal: billText(bill) } };
    const draft = origin => DebitNoteV4.fromLedger(ctx.snapshot ?? {}, open.monthKey, { model, feeTypes: ctx.feeTypes ?? [], feeColumnIds: ctx.feeColumnIds ?? [], config, form, origin });
    const doc = draft(s.origin);
    const warehouse = dialog.querySelector('[name="origin"]');
    const origins = [...doc.origins].sort((a, b) => Number(!a.value) - Number(!b.value));   // nhóm chưa có kho đứng cuối
    warehouse.innerHTML = '<option value="all">Tất cả</option>' + origins.map(item =>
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
      ...DebitNoteV4.checks(doc).filter(item => item.level === 'block')];
    Object.assign(open, { doc, ready: blocks.length === 0 });
    const accountBox = dialog.querySelector('[name="accountStatus"]');
    const manualVat = Boolean(vat) && vat !== 'book';
    if (accountBox) { accountBox.disabled = manualVat || s.origin !== null; accountBox.checked = s.accountStatus && !accountBox.disabled; }
    dialog.querySelector('.dn4-why').textContent = manualVat ? ' (không in khi có VAT)' : s.origin !== null ? ' (không in khi lọc kho)' : '';
    const stop = dialog.querySelector('.debit-checks');
    stop.hidden = !blocks.length;
    stop.textContent = blocks.map(item => `Chưa xuất được: ${item.text}`).join(' ');
    for (const button of dialog.querySelectorAll('.debit-print, .debit-excel')) button.disabled = !open.ready;
    dialog.querySelector('.debit-excel').textContent = narrow() ? 'Gửi Excel' : 'Tải Excel';
    dialog.querySelector('.dn4-status').title = dialog.querySelector('.dn4-why').textContent.trim();
    const missing = doc.rows.filter(row => !row.feeOnly && row.amount === null).length;
    // Xuất một kho: dòng chưa ghi kho không nằm trong file, nói số dòng để người xuất không sót tiền.
    const noOrigin = s.origin ? draft('').rows.length : 0;
    dialog.querySelector('.debit-status').textContent = [doc.originLabel, `${doc.total.count} container`, `${dotted(doc.total.amount)} đ`,
      noOrigin ? `chưa gồm ${noOrigin} dòng chưa ghi kho` : '',
      missing ? `${missing} chuyến chưa có giá` : '', doc.oceanMissing ? `${doc.oceanMissing} chuyến chưa nhập cước tàu` : '',
      doc.vesselMissing ? `${doc.vesselMissing} chuyến chưa đủ tên tàu, ETD, ETA` : '', doc.vesselUnread ? 'chưa đọc được tên tàu từ file booking' : ''].filter(Boolean).join(' · ');
    const target = dialog.querySelector('.debit-preview')?.contentDocument;
    if (target) {
      if (!target.querySelector('.debit-root')) {
        target.open();
        target.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${NO_INFLATE}html,body{margin:0;background:#e6e9ee}body{padding:12px}`
          + '.debit-root{zoom:.6}.debit-root [data-page]{margin:0 auto 16px;box-shadow:0 1px 6px #0003}'
          + `${SHEET_CSS}</style></head><body><div class="debit-root"></div></body></html>`);
        target.close();
        // Bấm vào tờ thì tiêu điểm vào khung; Esc ở đó vẫn đóng hộp.
        target.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
        target.addEventListener('click', event => {
          const kind = onPaper() && event.target.closest?.('[data-pick]')?.dataset.pick;
          if (kind) openPick(kind, target.querySelector(`[data-pick="${kind}"]`));
        });
        // Danh sách mở từ chữ trên tờ mà cuộn tờ thì chữ đã trôi đi: đóng.
        target.addEventListener('scroll', () => { const kind = dialog.querySelector('.dn4-pick.is-open')?.dataset.kind; if (kind && open.anchor.ownerDocument === target) closeList(kind); }, { passive: true });
      }
      // Màn rộng: một tờ liền như file Excel, PAYMENT ngay dưới dòng tổng. Chia trang A4 chỉ có khi in (printV4 tự chia lại).
      target.documentElement.classList.toggle('lien', onPaper());
      const pages = DebitNoteV4.split(doc, target);   // màn rộng vẫn chạy: split còn đo bề rộng cột cho tờ và file Excel
      target.querySelector('.debit-root').innerHTML = DebitNoteV4.pagesHtml(doc, onPaper() ? [{ kind: 'single', rows: doc.rows }] : pages);
      if (onPaper()) for (const row of target.querySelectorAll('[data-reftop], [data-row], [data-total]')) row.style.gridTemplateColumns = stretch(row.style.gridTemplateColumns);
      if (onPaper()) markCells(target);
      fitPreview();
    }
    write(V4_CUSTOMER_KEY, { customer: { nameEn: s.nameEn, nameZh: s.nameZh }, issuer: s.issuer, account: s.account, bill: s.bill, accountStatus: s.accountStatus === true, vat: s.vat });
  }
  // Tháng chọn được trong hộp: các tháng có chuyến lên chứng từ (chuyến web đã xác nhận, dòng chuyến của sổ gốc), mới trước.
  const monthsOnBook = () => {
    const snap = ctx.snapshot ?? {}, month = row => String(row.month ?? '').slice(0, 7);
    return [...new Set([...(snap.trips ?? []).filter(trip => !trip.deleted && trip.status === 'confirmed').map(month),
      ...(snap.legacy_rows ?? []).filter(row => row.kind === 'trip' && !row.current?.deleted).map(month)].filter(Boolean))];
  };
  function showV4(monthKey, opener, config, configError = '', directory = null, directoryError = '') {
    const remembered = read(V4_CUSTOMER_KEY), saved = remembered.customer ?? {};
    const name = DebitNoteV4.splitName(defaultDisplay());
    const companies = customersOf(directory);
    // Lựa chọn đã nhớ mà không còn trên Sheet thì coi như chưa chọn.
    const keep = (value, list, key) => (list.some(item => item[key] === value) ? value : '');
    const issuer = keep(remembered.issuer, companies, 'pickLabel');
    open = { v4: true, monthKey, opener, config, configError, directory, directoryError,
      state: { origin: null, issuer, account: keep(remembered.account, accountsFor(directory, issuer), 'id'), bill: keep(remembered.bill, companies, 'pickLabel'),
        accountStatus: remembered.accountStatus === true, vat: VAT_CHOICES.some(([value]) => value && value === remembered.vat) ? remembered.vat : '', nameEn: saved.nameEn || name.en, nameZh: saved.nameZh ?? name.zh } };
    picking = null;
    const months = [...new Set([monthKey, ...monthsOnBook()])].sort().reverse();
    // tabindex -1: bấm vào chỗ trống trong hộp thì tiêu điểm vẫn ở trong hộp, Esc còn tác dụng.
    dialog.innerHTML = `<div class="debit-panel dn4" tabindex="-1"><header><div class="dn4-head"><h2>Debit note · ${escape(defaultDisplay())}</h2><small class="debit-status"></small></div>`
      + `<label class="dn4-when"><span>Tháng</span><select class="dn4-month" aria-label="Tháng công nợ">${months.map(key => `<option value="${key}"${key === monthKey ? ' selected' : ''}>Tháng ${escape(monthLabel(key))}</option>`).join('')}</select>${caret}</label>`
      + '<button type="button" class="debit-close" aria-label="Đóng"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg></button>'
      + `<div class="dn4-bar">${boxesHtml()}</div></header>`
      + `<div class="dn4-alerts"></div><div class="debit-main"><div class="dn4-side"><div class="dn4-form"><label class="debit-field dn4-origin"><span>Kho<span> / Nơi đóng hàng</span></span><select name="origin" title="Xuất theo kho" aria-describedby="dn4-scope"></select>${caret}</label><p id="dn4-scope" class="dn4-note dn4-scope" role="status"></p>${picksHtml()}</div><div class="dn4-done" role="status" hidden></div>`
      + '<div class="dn4-actions"><p class="debit-checks" role="status" hidden></p><button type="button" class="debit-excel dn4-primary">Tải Excel</button><button type="button" class="debit-print">PDF</button></div></div>'
      + '<div class="debit-body"><iframe class="debit-preview" title="Xem trước debit note" tabindex="-1"></iframe></div></div></div>';
    dialog.hidden = false;
    arrange();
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
    if (!open.ready) return;
    const bytes = DebitNoteV4Xlsx.xlsx(open.doc), name = fileName();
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
    const scope = doc.originLabel ? ` (${doc.originLabel})` : '';
    return `Gửi anh/chị debit note tháng ${month}/${year}${scope}: ${doc.total.count} container, tổng ${dotted(doc.total.amount)} đ.\n`
      + `您好，附上${year}年${month}月账单${doc.originLabel ? ` (${DebitNoteV4.latin(doc.originLabel)})` : ''}：${doc.total.count}个柜，合计${DebitNoteV4.money(doc.total.amount)}越南盾。`;
  }
  function showDone(shared) {
    const done = dialog.querySelector('.dn4-done');
    done.innerHTML = `<p class="dn4-done-title"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>`
      + `${shared ? 'Đã mở khung gửi file' : 'Đã tải file Excel'}</p><p class="dn4-file">${escape(fileName())}</p><p class="dn4-msg">${escape(messageOf(open.doc))}</p>`
      + `<div class="dn4-done-actions"><button type="button" class="dn4-copy">Copy lời nhắn</button><button type="button" class="dn4-back">${onPaper() ? 'Đóng' : 'Sửa lại'}</button></div>`;
    done.hidden = false;
    // Màn rộng: lời nhắn là thẻ nổi dưới nút Tải Excel, tờ debit vẫn thấy; điện thoại thay chỗ các ô chọn.
    dialog.querySelector('.dn4-form').hidden = !onPaper();
    dialog.querySelector('.dn4-actions').hidden = !onPaper();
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
    if (!open.ready) return;
    const frame = document.createElement('iframe');
    frame.className = 'debit-print-frame';
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:297mm;height:210mm;border:0;right:0;bottom:0;visibility:hidden';
    document.body.append(frame);
    const target = frame.contentDocument;
    target.open();
    target.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(DebitNoteV4Xlsx.baseName(open.doc))}</title><style>${NO_INFLATE}${DebitNoteV4.PRINT_CSS}</style></head><body></body></html>`);
    target.close();
    const pages = DebitNoteV4.split(open.doc, target);
    target.body.innerHTML = DebitNoteV4.pagesHtml(open.doc, pages);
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
  let outside = false;
  dialog.addEventListener('click', event => {
    if (event.target.closest('.debit-close') || (event.target === dialog && outside)) close();
    else if (event.target.closest('.debit-excel')) (open?.v4 ? sendV4 : download)();
    else if (event.target.closest('.debit-print')) (open?.v4 ? printV4 : print)();
    else if (event.target.closest('.dn4-copy')) copyMessage(event.target.closest('.dn4-copy'));
    else if (event.target.closest('.dn4-back')) hideDone();
    else if (event.target.closest('.dn4-box')) openPick(kindOf(event.target), event.target.closest('.dn4-box'));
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
    event.target.placeholder = onPaper() ? PICKS.find(([name]) => name === kind)[2] : chosen(kind).main;   // màn rộng: lựa chọn cũ có dấu ✓ trong danh sách
    event.target.value = '';
    openList(kind);
  });
  dialog.addEventListener('focusout', event => {
    const kind = open?.v4 && event.target.matches('.dn4-combo input') && kindOf(event.target);
    if (kind) closeList(kind);
  });
  dialog.addEventListener('mousedown', event => {
    outside = event.target === dialog && !dialog.querySelector('.dn4-pick.is-open');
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
  dialog.addEventListener('change', event => {
    if (!open) return;
    if (open.v4) {
      if (event.target.name === 'accountStatus') { open.state.accountStatus = event.target.checked; refreshV4(); }
      else if (event.target.name === 'vat') { open.state.vat = event.target.value; refreshV4(); }
      else if (event.target.name === 'origin') { open.state.origin = event.target.value === 'all' ? null : JSON.parse(event.target.value); refreshV4(); }
      else if (event.target.matches('.dn4-month')) { Object.assign(open, { monthKey: event.target.value, top: null }); dialog.querySelector('.debit-preview').contentDocument.documentElement.scrollTop = 0; open.state.origin = null; if (!onPaper()) hideDone(); refreshV4(); }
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
      if (event.key === 'Tab' && onPaper()) boxOf(kind).focus({ preventScroll: true });   // sang ô kế trong hàng, tính từ ô vừa mở
      if (event.key === 'Escape' && !list.hidden) { event.preventDefault(); closeList(kind); if (onPaper()) boxOf(kind).focus({ preventScroll: true }); else event.target.select(); return; }
    }
    if (event.key === 'Escape' && onPaper() && !dialog.querySelector('.dn4-done').hidden) { event.preventDefault(); hideDone(); return; }
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    // Tờ nhiều chuyến: Page Down, Page Up cuộn tờ dù con trỏ đang ở nút hay ô nào ở đầu hộp.
    if (['PageDown', 'PageUp'].includes(event.key) && onPaper() && !event.target.matches('select')) {
      event.preventDefault();
      const page = dialog.querySelector('.debit-preview').contentDocument.documentElement;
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
