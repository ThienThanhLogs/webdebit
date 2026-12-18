(() => {
  'use strict';
  const F = CongNoFormat;
  const currentYear = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric' }).format(new Date()));
  const currentMonth = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', month: 'numeric' }).format(new Date()));
  const yearMin = 2000;
  const yearMax = currentYear + 1;
  // Địa chỉ trang giữ chỗ đang xem (AUDIT-UX-1217, NT-01) để Back, tải lại hay mở thẻ mới về đúng chỗ: ?nam= năm, ?tim= chữ lọc, ?mh= mặt hàng,
  // ?con-no=1 chỉ khách còn nợ, ?trong-nam=1 chỉ khách có số dư trong năm, ?tuoi=0–3 nhóm tuổi nợ, ?xep=con-no|nam thứ tự (bỏ nhóm
  // mặt hàng), ?khach=<id> dòng vừa xem (tô và cuộn tới một lần), ?thang=1–12 ô đang mở của khách đó. Tổng quan mở bằng cùng các khóa này.
  const opened = new URLSearchParams(location.search);
  const whole = (key, min, max) => { const text = opened.get(key) ?? ''; return /^\d{1,9}$/.test(text) && Number(text) >= min && Number(text) <= max ? Number(text) : null; };
  const SORTS = { 'con-no': 'debt', nam: 'year' };
  const state = { year: whole('nam', yearMin, yearMax) ?? currentYear, data: null, query: (opened.get('tim') ?? '').slice(0, 100), commodity: opened.get('mh') ?? '',
    onlyOpen: opened.get('con-no') === '1', onlyYear: opened.get('trong-nam') === '1', request: 0, detail: 0, detailFocus: null, open: null,
    age: whole('tuoi', 0, 3), sort: SORTS[opened.get('xep')] ?? 'group', focus: whole('khach', 1, 999999999), scrolled: false, phoneOpen: new Set(),
    // ?ds=<mã khách,…>&nhom=<tên>: đúng các khách đang lọc ở Tổng quan, kèm tên bộ lọc để nói ra.
    only: /^\d{1,9}(,\d{1,9}){0,499}$/.test(opened.get('ds') ?? '') ? new Set(opened.get('ds').split(',').map(Number)) : null, onlyName: (opened.get('nhom') ?? '').slice(0, 100),
    restore: whole('thang', 1, 12), gone: null, rows: [], names: null };
  // Khách được chỉ tới (?khach=) mở sẵn trên danh sách điện thoại (DIEN-THOAI-THANG-01).
  if (state.focus != null) state.phoneOpen.add(state.focus);
  const AGES = ['Tháng này', '1–2 tháng trước', '3–6 tháng trước', 'Trên 6 tháng'];
  // Nhóm tuổi của một tháng như get_dashboard; tháng sau tháng hiện tại không thuộc nhóm nào trên ma trận.
  const ageOf = month => {
    const diff = (currentYear - state.year) * 12 + currentMonth - month;
    return diff < 0 ? -1 : diff === 0 ? 0 : diff <= 2 ? 1 : diff <= 6 ? 2 : 3;
  };
  const pickClass = month => state.age == null ? '' : ageOf(month) === state.age ? ' pick' : ' dim';
  const markUpdated = () => { const node = document.querySelector('#updated-at'); if (node) node.textContent = `Cập nhật ${new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} · tự tải mỗi 60 giây`; };
  const $ = selector => document.querySelector(selector);
  const { esc, commodityText, monthTag } = F;
  const vnd = F.toBig;
  const fmt = value => F.full(typeof value === 'bigint' ? value : vnd(String(value)));
  // Số đứng một mình (ngăn kéo): đủ từng đồng kèm " đ"; chưa có số là "—" (CHUAN-GIAO-DIEN-01).
  const signed = value => F.money(value ?? null, { unit: true });
  // Audit UX 31/10/2026 (P0-6): ô, cột tổng và dòng tổng ghi số triệu đồng không kèm đơn vị (không còn "tr");
  // Đơn vị "(triệu đồng)" ghi một lần ở tiêu đề cột Khách, cùng dòng để tiêu đề một dòng (THEO-THANG-GON-01), cho 12 cột tháng vừa màn 1280 không cuộn ngang.
  // Số âm (khách trả trước, tháng trả thừa) dùng dấu trừ "−0,02" như mọi màn; số 0 là "0" nhạt (người dùng chốt 18/12/2026: "Đổi sang dấu trừ và 0").
  const inMillions = value => F.millions(value);
  const millionsCell = (value, cls = '', title = '') => '<td class="' + esc([cls, value === 0n ? 'cn-money is-zero' : 'cn-money'].filter(Boolean).join(' ')) + '"'
    + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(inMillions(value)) + '</td>';
  const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
  const yearTotal = customer => vnd(customer.total_year_vnd);
  const allTotal = customer => vnd(customer.total_all_vnd);
  const monthValue = (customer, month) => vnd(customer.months?.[String(month)]);
  // Nhóm theo mặt hàng · phương thức, như Tổng quan; '' là chưa phân loại.
  const groupKey = customer => customer.commodity ? commodityText(customer.commodity, customer.transport_mode) : '';
  const groupLabel = key => key || 'Chưa phân loại';
  const inYear = customer => MONTHS.some(month => monthValue(customer, month) !== 0n);
  const filtered = () => Boolean(state.query.trim() || state.commodity || state.onlyOpen || state.onlyYear || state.age != null || state.only);
  // Ô lọc khớp như ô Tìm kiếm ở menu: tên Sheet, tên trên web, tên khác của khách, mặt hàng, không cần gõ dấu; gõ số thì khớp cả mã sổ.
  function matchesText(customer) {
    const raw = state.query.trim();
    if (!raw) return true;
    const loose = F.fold(raw), exact = F.foldText(raw);
    return /^\d+$/.test(raw) && Number(raw) === customer.customer_id
      || [customer.name, groupKey(customer), ...(state.names?.get(customer.customer_id) ?? [])]
        .some(value => (loose && F.fold(value).includes(loose)) || F.foldText(value).includes(exact));
  }
  function loadNames() {
    if (state.names) return;
    state.names = new Map();
    CongNoNet.customers().then(body => {
      state.names = new Map((body.customers ?? []).map(row => [Number(row.id), [row.name, row.display_name, row.label, ...(row.aliases ?? [])].filter(Boolean)]));
      if (state.query.trim()) render();
    }).catch(() => { state.names = null; });   // không có danh sách khách thì vẫn lọc theo tên trong bảng
  }
  // Mặc định không ghi vào địa chỉ; khóa lạ của trang khác giữ nguyên.
  function saveView() {
    const query = new URLSearchParams(location.search);
    const put = (key, value) => (value ? query.set(key, String(value)) : query.delete(key));
    put('nam', state.year === currentYear ? '' : state.year);
    put('tim', state.query.trim());
    put('mh', state.commodity);
    put('con-no', state.onlyOpen ? 1 : '');
    put('trong-nam', state.onlyYear ? 1 : '');
    put('tuoi', state.age == null ? '' : String(state.age));
    put('ds', state.only ? [...state.only].join(',') : '');
    put('nhom', state.only ? state.onlyName : '');
    put('xep', Object.keys(SORTS).find(key => SORTS[key] === state.sort) ?? '');
    put('khach', state.focus);
    put('thang', state.open?.month);
    const text = query.toString();
    try { history.replaceState(null, '', location.pathname + (text ? '?' + text : '')); } catch { /* trình duyệt chặn thì chỉ mất chỗ nhớ, bảng vẫn chạy */ }
  }
  const compareDesc = (a, b) => (b > a ? 1 : b < a ? -1 : 0);

  function validatePayload(payload, year) {
    if (payload.year !== year || !Array.isArray(payload.customers)) throw Error('Dữ liệu ma trận từ API không hợp lệ.');
    vnd(payload.grand_total_year_vnd); vnd(payload.grand_total_all_vnd);
    for (const customer of payload.customers) {
      if (!Number.isSafeInteger(customer.customer_id) || customer.customer_id <= 0 || typeof customer.name !== 'string'
          || (customer.commodity !== null && typeof customer.commodity !== 'string')) throw Error('Dữ liệu khách từ API không hợp lệ.');
      vnd(customer.total_year_vnd); vnd(customer.total_all_vnd);
      for (const month of MONTHS) monthValue(customer, month);
    }
  }

  // Lỗi tải: một câu "chuyện gì · cần làm gì" và nút Thử lại tải lại đúng năm vừa hỏi; không hiện chữ của trình duyệt.
  let retryLoad = null;
  function showError(message, retry = null) {
    const el = $('#error');
    el.hidden = !message;
    retryLoad = retry;
    el.innerHTML = message ? esc(message) + (retry ? ' <button type="button" class="btn" data-retry>Thử lại</button>' : '') : '';
  }

  const monthClass = month => 'm' + (month % 2 ? '' : ' even') + pickClass(month);

  function heatCell(customer, month) {
    const value = monthValue(customer, month);
    const attrs = 'data-id="' + esc(customer.customer_id) + '" data-month="' + month + '" type="button" title="' + esc(fmt(value < 0n ? -value : value)) + (value < 0n ? ' trả thừa' : '') + '"';
    if (value === 0n) return '<td class="' + monthClass(month) + '"></td>';
    if (value < 0n) return '<td class="' + monthClass(month) + '"><button class="cell-btn neg money" ' + attrs + '>' + esc(inMillions(value)) + '</button></td>';
    const step = F.heatStep(value);
    return '<td class="' + monthClass(month) + '"><button class="cell-btn money" ' + attrs + ' style="background:var(--heat-' + step + ');color:' + (step >= 5 ? '#fff' : 'var(--ink)') + '">' + esc(inMillions(value)) + '</button></td>';
  }

  // Cột Mọi năm là cột kết quả: ghim mép phải khi bảng cuộn ngang (.cn-pin-end).
  function totalCell(value, cls) {
    return millionsCell(value, 'tot ' + cls + (cls === 'all' ? ' cn-pin-end' : '') + (value < 0n ? ' neg' : ''), value === 0n ? '' : fmt(value));
  }

  function renderSummary(data) {
    const debtors = data.customers.filter(customer => allTotal(customer) > 0n);
    const creditors = data.customers.filter(customer => allTotal(customer) < 0n);
    const receivable = F.sum(debtors.map(customer => customer.total_all_vnd));
    const credit = -F.sum(creditors.map(customer => customer.total_all_vnd));
    const other = receivable - F.sum(debtors.map(customer => customer.total_year_vnd));
    const put = (id, value) => { $(id).textContent = F.short(value); $(id).title = fmt(value); };
    put('#scope-receivable', receivable);
    put('#scope-credit', credit);
    // Phần của số Còn phải thu nằm ngoài năm đang xem; âm là các khách này trả thừa ở năm khác. Bằng 0 thì không hiện.
    put('#scope-other', other < 0n ? -other : other);
    $('#scope-other').parentElement.hidden = other === 0n;
    $('#scope-other-label').textContent = (other < 0n ? 'Trả thừa ' : 'Trong đó ') + (state.year === currentYear ? 'trước ' : 'ngoài năm ') + state.year;
    const closed = data.customers.length - debtors.length - creditors.length;
    $('#scope-all').textContent = 'Toàn bộ ' + data.customers.length + ' khách';
    $('#scope-debtors').textContent = debtors.length + ' khách';
    $('#scope-creditors').textContent = creditors.length + ' khách';
    // Khách có tháng còn số nhưng cộng mọi năm bằng 0: không thuộc hai nhóm trên, ghi ra để ba số cộng đủ tổng.
    $('#scope-status').hidden = closed === 0;
    $('#scope-status').textContent = closed + ' khách cộng lại bằng 0';
  }

  // Dòng chân theo chuẩn kế toán (VAS 21/IAS 1 không bù trừ phải thu với người mua trả trước): khi có khách trả trước
  // thì ghi ba dòng — Phải thu (khách tổng Mọi năm dương), Trừ: khách trả trước, Còn phải thu ròng; không có thì một dòng.
  // Dòng Phải thu cột Mọi năm bằng đúng số Còn phải thu ở dải đầu khi không lọc.
  function footRows(rows) {
    if (!rows.length) return '';
    const cell = (value, index) => millionsCell(value, index === 13 ? 'cn-pin-end' : '', fmt(value));
    const sums = list => [...MONTHS.map(month => F.sum(list.map(customer => monthValue(customer, month)))),
      F.sum(list.map(customer => customer.total_year_vnd)), F.sum(list.map(customer => customer.total_all_vnd))].map(cell).join('');
    const prepaid = rows.filter(customer => allTotal(customer) < 0n);
    if (!prepaid.length) return '<tr class="net"><td class="khach cn-pin">Tổng ' + rows.length + ' khách</td>' + sums(rows) + '</tr>';
    const owing = rows.filter(customer => allTotal(customer) >= 0n);
    // Dòng ròng dính đáy chỉ in nhãn (một dòng vừa cột Khách kể cả font rộng); số khách ở chữ rê chuột và ở dải tổng (THEO-THANG-GON-01).
    const label = (text, count, full, shown = true) => '<td class="khach cn-pin" title="' + esc(full + ' · ' + count + ' khách') + '">' + text + (shown ? ' <small>' + count + ' khách</small>' : '') + '</td>';
    return '<tr class="sub">' + label('Phải thu', owing.length, 'Phải thu khách hàng') + sums(owing) + '</tr>'
      + '<tr class="sub">' + label('Trừ: trả trước', prepaid.length, 'Trừ: khách trả trước') + sums(prepaid) + '</tr>'
      + '<tr class="net">' + label('Còn phải thu ròng', rows.length, 'Còn phải thu ròng', false) + sums(rows) + '</tr>';
  }

  function paintAgePick() {
    const box = $('#age-pick');
    box.hidden = state.age == null;
    if (state.age == null) return;
    const months = MONTHS.filter(month => ageOf(month) === state.age);
    const span = months.length ? 'tháng ' + months[0] + (months.length > 1 ? '–' + months.at(-1) : '') + '/' + state.year : 'không có tháng nào trong năm ' + state.year;
    box.innerHTML = '<span>Đang xem nhóm <b>' + AGES[state.age] + '</b> (' + span + (state.age === 3 ? ', kể cả nợ ngoài năm ở cột Mọi năm' : '') + ') — chỉ hiện khách có nợ trong nhóm này.</span><button type="button" class="btn" id="age-clear">Bỏ chọn nhóm</button>';
    $('#age-clear').addEventListener('click', () => {
      state.age = null;
      changed();
    });
  }

  // Điện thoại (DIEN-THOAI-THANG-01): ma trận 15 cột thành danh sách theo khách, cùng khách, cùng thứ tự, cùng số của bản GET.
  // Mỗi khách: tổng Mọi năm, "Nợ từ T…", dải 12 ô cùng thang màu ô ma trận; chạm thì bung các tháng còn số, chạm tháng mở
  // đúng ngăn kéo như bấm ô. CSS chỉ hiện danh sách dưới 760px; màn rộng giữ ma trận.
  const heatStyle = value => 'background:var(--heat-' + F.heatStep(value) + ');color:' + (F.heatStep(value) >= 5 ? '#fff' : 'var(--ink)');
  function phoneItem(customer) {
    const id = customer.customer_id;
    const total = allTotal(customer);
    const outside = total - yearTotal(customer);
    const debts = MONTHS.filter(month => monthValue(customer, month) > 0n);
    const since = total < 0n ? 'Trả trước'
      : outside > 0n && state.year === currentYear ? 'Nợ từ trước ' + state.year
        : debts.length ? 'Nợ từ T' + debts[0] + (debts.length > 1 ? ' · ' + debts.length + ' tháng' : '')
          : outside !== 0n ? 'Nợ ngoài năm ' + state.year : 'Không còn nợ';
    const strip = MONTHS.map(month => {
      const value = monthValue(customer, month);
      return value === 0n ? '<i></i>' : value < 0n ? '<i class="neg"></i>' : '<i style="background:var(--heat-' + F.heatStep(value) + ')"></i>';
    }).join('');
    const out = outside === 0n ? '' : '<div class="pl-month pl-out"><span>' + (state.year === currentYear ? 'Trước ' : 'Ngoài năm ') + state.year + '</span><b'
      + (outside < 0n ? ' class="neg"' : '') + '>' + esc(inMillions(outside)) + '</b></div>';
    const months = MONTHS.filter(month => monthValue(customer, month) !== 0n).map(month => {
      const value = monthValue(customer, month);
      return '<button type="button" class="pl-month" data-id="' + esc(id) + '" data-month="' + month + '"><span>Tháng ' + month + '/' + state.year + (value < 0n ? ' · trả thừa' : '')
        + '</span><b' + (value < 0n ? ' class="neg"' : ' style="' + heatStyle(value) + '"') + '>' + esc(inMillions(value)) + '</b><span aria-hidden="true">›</span></button>';
    }).join('');
    const open = state.phoneOpen.has(id);
    return '<div class="pl-item' + (id === state.focus ? ' focus' : '') + '" data-pl="' + esc(id) + '"><button type="button" class="pl-row" aria-expanded="' + open + '" aria-controls="pl-m-' + esc(id) + '">'
      + '<span class="pl-name">' + esc(customer.name) + '</span><b class="pl-total' + (total < 0n ? ' neg' : '') + '">' + esc(inMillions(total)) + '</b><span class="pl-caret" aria-hidden="true"></span>'
      + '<span class="pl-line"><span class="pl-strip" aria-hidden="true">' + strip + '</span><span class="pl-since">' + esc(since) + '</span></span></button>'
      + '<div class="pl-months" id="pl-m-' + esc(id) + '"' + (open ? '' : ' hidden') + '>' + out + months
      + '<a class="pl-open" href="/so-khach-v7-live.html?customer=' + esc(id) + '">Mở sổ ›</a></div></div>';
  }
  function phoneFoot(rows) {
    const total = list => F.sum(list.map(customer => customer.total_all_vnd));
    const line = (label, count, value, cls = '') => '<div class="pl-foot' + cls + '"><span>' + label + ' <small>' + count + ' khách</small></span><b>' + esc(inMillions(value)) + '</b></div>';
    const prepaid = rows.filter(customer => allTotal(customer) < 0n);
    if (!prepaid.length) return line('Tổng', rows.length, total(rows), ' net');
    const owing = rows.filter(customer => allTotal(customer) >= 0n);
    return line('Phải thu', owing.length, total(owing)) + line('Trừ: trả trước', prepaid.length, total(prepaid)) + line('Phải thu ròng', rows.length, total(rows), ' net');
  }
  function phoneList(ordered, rows) {
    if (!rows.length) return '<p class="pl-empty">Không có khách phù hợp.</p>';
    const groups = ordered.map(([key, members]) => (key === null ? '' : '<div class="pl-group"><span>' + esc(groupLabel(key)) + ' <small>(' + members.length + ')</small></span><b>'
      + esc(inMillions(F.sum(members.map(customer => customer.total_all_vnd)))) + '</b></div>') + members.map(phoneItem).join('')).join('');
    return '<div class="pl-box"><div class="pl-cols"><span>Khách</span><span>triệu đồng</span></div>' + groups + phoneFoot(rows) + '</div><p class="pl-note">12 ô: tháng 1–12/' + state.year + ' · đậm: nợ nhiều · xanh lá: trả thừa</p>';
  }
  // NT-05: dải tổng ở đầu trang là toàn bộ khách, dòng này là đúng các khách đang hiện trong bảng.
  function paintResult(rows, all) {
    const box = $('#filter-result');
    box.hidden = !filtered();
    document.body.classList.toggle('is-filtered', !box.hidden);   // điện thoại: đang lọc thì chỉ hiện tổng của các khách đang xem
    if (box.hidden) { box.innerHTML = ''; return; }
    const total = F.sum(rows.map(customer => customer.total_all_vnd));
    const others = Boolean(state.query.trim() || state.commodity || state.onlyOpen || state.onlyYear || state.age != null);
    const onlyName = state.onlyName || 'Tổng quan';
    // Tổng theo năm và phần khách trả trước đã có ở dòng Tổng của bảng; ở đây chỉ số khách và số còn nợ.
    // Nhóm khách mang từ Tổng quan là viên đang lọc chung (cn-chip is-applied), bấm ✕ là bỏ.
    box.innerHTML = (state.only ? '<span class="cn-chip is-applied">' + esc(onlyName) + '<button type="button" class="cn-chip-x" id="only-clear" aria-label="Bỏ lọc ' + esc(onlyName) + '">✕</button></span>' : '')
      + (others ? '<button type="button" class="btn" id="filter-clear">Bỏ lọc</button>' : '')
      // Kiểm thử 18/12/2026 (NT-1): từ Tổng quan sang, số này là tổng cột Mọi năm chứ không phải tiền của nhóm đã lọc bên đó: ghi nhãn ngay cạnh số.
      + '<span class="res"><span><b>' + rows.length + '</b>/' + all + ' khách</span>' + (rows.length ? '<span>còn nợ mọi năm <b class="res-sum" title="' + esc(fmt(total)) + '">'
        + esc(F.short(total, 'triệu đồng')) + '</b></span>' : '') + '</span>';
    $('#only-clear')?.addEventListener('click', () => {
      Object.assign(state, { only: null, onlyName: '' });
      changed();
      $('#find').focus();
    });
    $('#filter-clear')?.addEventListener('click', () => {
      Object.assign(state, { query: '', commodity: '', onlyOpen: false, onlyYear: false, age: null, only: null, onlyName: '' });
      changed();
      $('#find').focus();
    });
  }
  // NT-01: quay lại mà dòng vừa xem không còn trong bảng thì nói vì sao, giữ nguyên bộ lọc.
  function paintGone() {
    const box = $('#seen-gone');
    box.hidden = state.gone == null;
    if (state.gone == null) { box.innerHTML = ''; return; }
    const customer = state.data.customers.find(row => row.customer_id === state.gone);
    box.innerHTML = (customer ? '<b>' + esc(customer.name) + '</b> vừa xem không còn khớp bộ lọc đang chọn. Bộ lọc giữ nguyên.'
      : 'Khách vừa xem không còn số dư ở năm nào nên không còn trong bảng.') + ' <a href="/so-khach-v7-live.html?customer=' + esc(state.gone) + '">Mở sổ khách ›</a>';
  }
  // Người dùng vừa đổi bộ lọc hay thứ tự: vẽ lại, ghi địa chỉ, bỏ câu báo của lần quay lại.
  function changed() { state.gone = null; render(); saveView(); }
  function render() {
    const data = state.data;
    if (!data) return;
    const rows = data.customers.filter(customer => {
      const matchesCommodity = state.commodity === '' ? true : groupKey(customer) === (state.commodity === '__none' ? '' : state.commodity);
      // Nhóm trên 6 tháng gồm cả nợ ngoài năm đang xem (cột Mọi năm lớn hơn cột Năm).
      const inAge = state.age == null || MONTHS.some(month => ageOf(month) === state.age && monthValue(customer, month) > 0n)
        || (state.age === 3 && allTotal(customer) > yearTotal(customer));
      return (!state.only || state.only.has(customer.customer_id)) && matchesText(customer) && matchesCommodity && inAge && (!state.onlyOpen || allTotal(customer) > 0n) && (!state.onlyYear || inYear(customer));
    });
    state.rows = rows;
    paintAgePick();
    paintResult(rows, data.customers.length);
    paintGone();
    const groups = new Map();
    rows.forEach(customer => {
      const key = groupKey(customer);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(customer);
    });
    const groupAll = members => F.sum(members.map(customer => customer.total_all_vnd));
    const byDebt = (a, b) => compareDesc(allTotal(a), allTotal(b)) || a.name.localeCompare(b.name, 'vi');
    // Xếp theo năm: khách có số trong năm đứng trước, nợ năm đó nhiều trước; khách trống cả 12 tháng xuống cuối.
    const byYear = (a, b) => Number(inYear(b)) - Number(inYear(a)) || compareDesc(yearTotal(a), yearTotal(b)) || byDebt(a, b);
    const ordered = state.sort !== 'group' ? [[null, rows.slice()]] : [...groups.entries()].sort((a, b) => {
      if (a[0] === '') return 1;
      if (b[0] === '') return -1;
      return compareDesc(groupAll(a[1]), groupAll(b[1])) || a[0].localeCompare(b[0], 'vi');
    });
    const isCurrent = month => state.year === currentYear && month === currentMonth;
    $('#heat-head').innerHTML = '<th class="khach cn-pin" scope="col">Khách <span class="unit">(triệu đồng)</span></th>' +
      MONTHS.map(month => '<th class="mh' + (month % 2 ? '' : ' even') + (isCurrent(month) ? ' cur' : '') + pickClass(month).replace(' dim', '') + '" scope="col" aria-label="Tháng ' + month + '">T' + month + '</th>').join('') +
      '<th class="tot" scope="col">Năm ' + state.year + '</th><th class="tot cn-pin-end" scope="col">Mọi năm</th>';
    const parts = [];
    for (const [key, members] of ordered) {
      members.sort(state.sort === 'year' ? byYear : byDebt);
      // Xếp theo nợ: một danh sách liền, không dòng nhóm (dòng Tổng cuối bảng vẫn là tổng).
      if (key !== null) parts.push('<tr class="group"><td class="khach cn-pin" title="' + esc(groupLabel(key)) + '">' + esc(groupLabel(key)) + '<span class="n">(' + members.length + ')</span></td><td colspan="12"></td>' +
        totalCell(F.sum(members.map(customer => customer.total_year_vnd)), 'yr') + totalCell(groupAll(members), 'all') + '</tr>');
      // Tên khách mở sổ; ô tháng và ngăn kéo mở sổ đúng tháng.
      members.forEach((customer, index) => {
        parts.push('<tr class="' + (index % 2 ? 'alt' : '') + (customer.customer_id === state.focus ? ' focus' : '') + '" data-row="' + esc(customer.customer_id) + '"><td class="khach cn-pin"><a href="/so-khach-v7-live.html?customer=' + esc(customer.customer_id) + '" title="Mở sổ ' + esc(customer.name) + '">' + esc(customer.name) + '</a></td>' +
          MONTHS.map(month => heatCell(customer, month)).join('') + totalCell(yearTotal(customer), 'yr') + totalCell(allTotal(customer), 'all') + '</tr>');
      });
    }
    $('#heat-body').innerHTML = parts.length ? parts.join('') : '<tr><td colspan="15" class="empty-message">' + (data.customers.length ? 'Không có khách phù hợp bộ lọc đang chọn.' : 'Chưa có khách nào còn số dư.') + '</td></tr>';
    $('#heat-foot').innerHTML = footRows(rows);
    $('#phone-list').innerHTML = phoneList(ordered, rows);
    // Mẫu 1 (CHUAN-GIAO-DIEN-01): bảng vừa khung thì đầu cột ghim theo trang; rộng hơn khung (761–1100px, ngăn kéo đang mở) thì
    // khung cuộn cả hai chiều, đầu cột và dòng cộng ghim trong khung, cột Khách và Mọi năm ghim hai bên.
    CongNoThanhPhan.table($('#heat-wrap'), { label: 'Ma trận công nợ theo tháng' });

    renderSummary(data);
    $('#year-cur').textContent = state.year;
    $('#as-of').textContent = data.as_of ? 'Số liệu đến ' + data.as_of.split('-').reverse().join('/') : '';
    const monthSum = F.sum(data.customers.flatMap(customer => MONTHS.map(month => monthValue(customer, month))));
    const customerYearSum = F.sum(data.customers.map(customer => customer.total_year_vnd));
    const customerAllSum = F.sum(data.customers.map(customer => customer.total_all_vnd));
    const matches = monthSum === customerYearSum && customerYearSum === vnd(data.grand_total_year_vnd) && customerAllSum === vnd(data.grand_total_all_vnd);
    // Phép đối chiếu chạy trên toàn bộ khách, không theo bộ lọc: nói rõ phạm vi; bảng lọc ra 0 khách thì không đóng dấu Khớp.
    const scope = 'toàn bộ ' + data.customers.length + ' khách';
    $('#recon').innerHTML = !matches ? 'LỆCH giữa ô tháng, cột khách và tổng ' + scope + '. Cần kiểm tra nguồn.'
      : !data.customers.length ? 'Chưa có khách nào còn số dư để đối chiếu.'
        : !rows.length ? 'Bộ lọc không có khách nào để đối chiếu. Phép cộng của ' + scope + ' được kiểm riêng, không lệch.'
          : '<b>✓ Khớp</b> trên ' + scope + (filtered() ? ', không theo bộ lọc' : '') + ': cộng 12 tháng bằng cột năm, cộng các khách bằng tổng.';
    $('#recon').classList.toggle('mismatch', !matches);
    $('#year-prev').disabled = state.year <= yearMin;
    $('#year-next').disabled = state.year >= yearMax;
    document.querySelectorAll('.cell-btn[data-id]').forEach(button => button.addEventListener('click', () => openDetail(Number(button.dataset.id), Number(button.dataset.month), button)));
    paintActive();
    $('#sort').value = state.sort;
    $('#sort').querySelector('[value="year"]').textContent = 'Nợ nhiều nhất năm ' + state.year;
    $('#only-year-text').textContent = 'Có số dư năm ' + state.year;
    $('#only-open').checked = state.onlyOpen; $('#only-year').checked = state.onlyYear;
    $('#commodity').value = state.commodity;
    if (document.activeElement !== $('#find')) $('#find').value = state.query;
    // Màn hẹp cuộn ngang: mở ra là thấy các tháng gần nhất (năm cũ thì tháng 12), không phải T1.
    if (!state.placed) { state.placed = true; document.querySelector('.table-wrap').scrollLeft = 9999; }
    if (state.focus != null && !state.scrolled) {
      state.scrolled = true;
      document.querySelector('#heat-body tr[data-row="' + state.focus + '"]')?.scrollIntoView({ block: 'center' });
      document.querySelector('.pl-item[data-pl="' + state.focus + '"]')?.scrollIntoView({ block: 'center' });
    }
  }

  async function load(year) {
    const request = ++state.request;
    showError('');
    try {
      const response = await fetch('/api/v7/receivables/matrix?year=' + encodeURIComponent(year), { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || 'Không tải được ma trận công nợ.');
      try { validatePayload(payload, year); } catch { throw Object.assign(Error('invalid'), { invalid: true }); }
      if (request !== state.request) return;
      state.year = payload.year;
      state.data = payload;
      const banner = $('#demo-banner');
      banner.hidden = !payload.demo && !payload.real_copy;
      banner.textContent = payload.real_copy ? 'Dữ liệu thật · bản sao cô lập, chưa phải prod' : payload.demo ? 'Dữ liệu thử · không phải sổ thật' : '';
      const values = [...new Set(payload.customers.map(groupKey).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
      const select = $('#commodity');
      select.replaceChildren(new Option('Tất cả mặt hàng', ''));
      values.forEach(value => select.add(new Option(value, value)));
      if (payload.customers.some(customer => !groupKey(customer))) select.add(new Option('Chưa phân loại', '__none'));
      // Mặt hàng đang lọc không còn khách nào: vẫn giữ bộ lọc, bảng ra 0 khách và nói rõ.
      if (state.commodity && ![...select.options].some(option => option.value === state.commodity)) select.add(new Option(state.commodity === '__none' ? 'Chưa phân loại' : state.commodity, state.commodity));
      render();
      settleView();
      saveView();
      markUpdated();
    } catch (error) {
      if (request !== state.request) return;
      showError(error?.invalid ? 'Số liệu ma trận không hợp lệ nên chưa hiện. Báo người quản trị kiểm tra nguồn số liệu.' : F.loadError('ma trận công nợ'), () => load(year));
      if (!state.data) $('#recon').textContent = '';
    }
  }

  // Sau mỗi lần tải: lần đầu thì mở lại ô theo địa chỉ (?khach=&thang=); ngăn kéo đang mở thì đọc lại theo số và năm mới. Khách không
  // còn trong bảng thì báo, không mở nhầm dòng khác.
  function settleView() {
    const first = state.restore !== undefined;
    const month = first ? state.restore : state.open?.month;
    const id = first ? state.focus : state.open?.id;
    state.restore = undefined;
    if (id == null || !first && month == null) return;
    const shown = (first ? state.rows : state.data.customers).some(customer => customer.customer_id === id);
    if (!shown) {
      if (!first) closeDrawer();
      state.gone = id; state.focus = null;
      paintGone();
    } else if (month != null) openDetail(id, month, null);
  }

  // Bảng chuyến: số không kèm "đ" (tiêu đề cột đã ghi), ngày dd/mm vì tháng đã ở đầu ngăn kéo. Ô tiền một kiểu (CHUAN-GIAO-DIEN-01).
  const moneyTd = value => F.moneyHtml(value ?? null, { tag: 'td' });
  const dayMonth = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso ?? '') ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '—';
  // Chuyến chờ kiểm và chuyến thiếu giá không vào phát sinh, như dòng Tổng tháng của Sổ khách.
  const counted = trip => trip.status !== 'pending_review' && trip.amount_vnd != null;
  const byDate = (a, b) => (a.event_date || '9999').localeCompare(b.event_date || '9999') || String(a.container || '').localeCompare(String(b.container || ''));

  function paintActive() {
    document.querySelectorAll('.cell-btn.active, .pl-month.active').forEach(button => button.classList.remove('active'));
    // Dòng vừa xem vẫn sáng sau khi đóng ngăn kéo để tìm lại được.
    document.querySelectorAll('#heat-body tr[data-row], .pl-item').forEach(row => row.classList.toggle('focus', Number(row.dataset.row ?? row.dataset.pl) === state.focus));
    if (!state.open || $('#drawer').hidden) return;
    const at = '[data-id="' + state.open.id + '"][data-month="' + state.open.month + '"]';
    document.querySelectorAll('.cell-btn' + at + ', .pl-month' + at).forEach(button => button.classList.add('active'));
  }

  function paintNav(month) {
    const prev = $('#drawer-prev'), next = $('#drawer-next');
    prev.textContent = month > 1 ? '‹ Tháng ' + (month - 1) : '‹';
    next.textContent = month < 12 ? 'Tháng ' + (month + 1) + ' ›' : '›';
    prev.disabled = month <= 1; next.disabled = month >= 12;
    $('#drawer-month').textContent = 'Tháng ' + month + '/' + state.year;
  }

  // NT-02: hiện đúng phép tính nào ra được số còn lại, thử lần lượt: (1) phát sinh − thu đã trừ vào tháng (± khoản dư cấn); (2) phát sinh −
  // đã thu trong tháng (± khoản dư cấn), là tháng sổ gốc mà số dư đầu đúng bằng phép trừ; (3) không phép nào ra thì chỉ liệt kê, nói chênh
  // bao nhiêu và số còn lại lấy từ đâu. Số âm nói thẳng là khách trả thừa.
  // Mỗi dòng giải thích chỉ một câu ngắn để phần đầu ngăn kéo thấp, chừa chỗ cho bảng chuyến ở màn 1280x720.
  function summaryHtml(customer, month, ledger) {
    const left = monthValue(customer, month);
    const line = (op, label, value, cls) => '<div' + (cls ? ' class="' + cls + '"' : '') + '><span class="op">' + op + '</span><span>' + label + '</span><b class="cn-money">' + signed(value) + '</b></div>';
    if (!ledger) return '<div class="calc">' + line('', 'Còn lại tháng này', left, 'result') + '</div>';
    const charges = vnd(ledger.charges_vnd), received = vnd(ledger.received_vnd), allocated = vnd(ledger.allocated_vnd);
    // CAN-DU-01: khoản dư của tháng âm cấn vào tháng còn nợ cũ nhất; dương là nhận vào, âm là đã chuyển đi.
    const credit = ledger.credit_applied_vnd === undefined ? 0n : vnd(ledger.credit_applied_vnd);
    const bridged = charges - allocated - credit === left;
    const byMonth = !bridged && charges - received - credit === left;
    const sums = bridged || byMonth;
    let html = vnd(ledger.outstanding_vnd) !== left ? '<div class="warnbox">Ô ma trận và chi tiết sổ không khớp. Cần kiểm tra nguồn.</div>' : '';
    // Không thành phép tính (tháng sổ gốc): hiện thẳng đã thu trong tháng; "thu đã trừ" chỉ hiện khi có số khác 0 và khác đã thu.
    const allocatedLine = bridged || (!byMonth && allocated !== 0n && allocated !== received);
    html += '<div class="calc">' + line('', 'Phát sinh trong tháng', charges) +
      (bridged ? '' : line(byMonth ? '−' : '', 'Đã thu trong tháng', received)) +
      (allocatedLine ? line(bridged ? '−' : '', 'Thu đã trừ vào nợ tháng này', allocated) : '') +
      (credit > 0n ? line(sums ? '−' : '', 'Tiền khách dư tháng khác cấn vào', credit) : '') +
      (credit < 0n ? line(sums ? '+' : '', 'Khoản dư đã cấn sang tháng còn nợ', -credit) : '') +
      line(sums ? '=' : '', 'Còn lại tháng này', left, 'result') + '</div>';
    if (left < 0n) html += '<p class="note over">Khách trả thừa <b class="cn-money">' + signed(-left) + '</b></p>';
    else if (left === 0n && charges > 0n) html += '<p class="note">Tháng này đã tất toán, không còn nợ.</p>';
    const gap = left - (charges - received - credit);
    if (!sums) html += '<p class="note">' + (ledger.opening
      ? 'Còn lại lấy từ số dư đầu trong sổ gốc' + (allocated === 0n ? '' : ', trừ tiếp tiền thu ghi trên web') + ': ' + (gap > 0n ? 'cao' : 'thấp') + ' hơn phát sinh trừ đã thu <b class="cn-money">' + signed(gap < 0n ? -gap : gap) + '</b>.'
      : 'Còn lại khác phát sinh trừ thu đã trừ; xem chi tiết trong sổ khách.') + '</p>';
    // NT-01 (audit 17/12/2026): tiền nhận trong tháng và tiền đã trừ vào tháng là hai số khác nhau, đứng hai dòng; phiếu nào trừ tháng nào ở bảng phiếu.
    else if (bridged && received !== allocated) html += '<p class="note aside"><span>Tiền nhận trong tháng ' + month + '</span><b class="cn-money">' + signed(received) + '</b></p>';
    return html;
  }

  // Phiếu thu theo ngày thu trong tháng, kèm kỳ đang được trừ; phần đã thu không có phiếu web là số Sheet hoặc cấn trừ đi.
  function receiptsHtml(ledger) {
    const receipts = ledger.receipts;
    const received = vnd(ledger.received_vnd);
    if (!Array.isArray(receipts) || (!receipts.length && received === 0n)) return '';
    // Tháng sổ gốc không có phiếu web: đã thu đã nằm ở phần tóm tắt kèm câu "theo sổ gốc", không lặp một mục rỗng.
    if (!receipts.length) return ledger.opening ? '' : '<p class="note">Không có phiếu thu trên web; đã thu ' + esc(signed(received)) + ' là số theo sổ gốc (Sheet) hoặc cấn trừ — xem sổ khách.</p>';
    const total = F.sum(receipts.map(receipt => receipt.amount_vnd));
    const row = receipt => {
      const what = [receipt.pid, CongNoFormat.receiptNote(receipt.reference, receipt.date).label, receipt.counterparty_name ? 'cấn trừ từ ' + receipt.counterparty_name : ''].filter(Boolean).join(' · ');
      const into = (receipt.allocations || []).map(line => line.kind === 'advance' ? 'trả trước' : monthTag(line.month, state.year)).join(', ') || '—';
      return '<tr><td>' + dayMonth(receipt.date) + '</td><td class="wrap">' + esc(what || '—') + '</td>' + moneyTd(receipt.amount_vnd) + '<td class="wrap">' + esc(into) + '</td></tr>';
    };
    let html = '<h3>Phiếu thu trong tháng (' + receipts.length + ')</h3>';
    html += '<table class="mini-table receipts"><thead><tr><th>Ngày</th><th>Phiếu</th><th class="cn-money">Số tiền (đ)</th><th>Trừ vào</th></tr></thead><tbody>' +
      receipts.map(row).join('') + '</tbody><tfoot><tr><td colspan="2">Tổng ' + receipts.length + ' phiếu</td>' + moneyTd(total) + '<td></td></tr></tfoot></table>';
    if (total !== received) html += '<p class="note">Chênh ' + esc(signed(received - total)) + ' so với đã thu trong tháng: phần thu theo sổ gốc (Sheet) hoặc cấn trừ sang sổ khác — xem sổ khách.</p>';
    return html;
  }

  function tripsHtml(ledger) {
    const trips = (ledger.trips || []).slice().sort(byDate);
    let html = ledger.opening && !trips.length ? '<div class="warnbox">Tháng số dư đầu: sổ gốc không có dòng chuyến cho tháng này.</div>' : '';
    if (!trips.length) return html + '<p class="note">Không có chuyến trong tháng.</p>';
    // "Sổ gốc" không gắn nhãn từng dòng (làm bảng tràn ngang): cả tháng sổ gốc thì ghi ở tiêu đề, lẫn dòng web thì tách hai nhóm.
    const historical = trips.filter(trip => trip.historical), web = trips.filter(trip => !trip.historical);
    html += '<h3>Chuyến / container (' + trips.length + ')' + (web.length ? '' : '<span class="h-sub">theo sổ gốc</span>') + '</h3>';
    const hasFee = trips.some(trip => trip.other_fee_vnd != null && vnd(trip.other_fee_vnd) !== 0n);
    const included = trips.filter(counted);
    const total = F.sum(included.map(trip => trip.amount_vnd));
    const head = '<th>Ngày</th><th>Container</th>' + (hasFee ? '<th class="cn-money">Đơn giá</th><th class="cn-money">Phụ phí</th>' : '') + '<th class="cn-money">Thành tiền (đ)</th>';
    const row = trip => {
      const tag = trip.status === 'pending_review' ? ' <span class="cn-tag is-warning" title="Chưa tính vào phát sinh">chờ kiểm</span>' : '';
      const amount = trip.amount_vnd == null ? '<td class="cn-money"><span class="missing">chưa có giá</span></td>' : moneyTd(trip.amount_vnd);
      return '<tr' + (counted(trip) ? '' : ' class="excluded"') + '><td>' + dayMonth(trip.event_date) + '</td><td' + (tag ? ' class="wrap"' : '') + '>' + esc(trip.container || '—') + tag + '</td>' +
        (hasFee ? moneyTd(trip.unit_price_vnd) + moneyTd(trip.other_fee_vnd) : '') +
        amount + '</tr>';
    };
    const part = (title, list) => '<tr class="part"><td colspan="' + (hasFee ? 5 : 3) + '">' + title + ' · ' + list.length + ' chuyến</td></tr>' + list.map(row).join('');
    const body = historical.length && web.length ? part('Theo sổ gốc (đã nằm trong số dư đầu)', historical) + part('Nhập trên web', web) : trips.map(row).join('');
    const label = 'Tổng ' + included.length + ' chuyến' + (included.length < trips.length ? ' có tính' : '');
    html += '<table class="mini-table"><thead><tr>' + head + '</tr></thead><tbody>' + body +
      '</tbody><tfoot><tr><td colspan="' + (hasFee ? 4 : 2) + '">' + label + '</td>' + moneyTd(total) + '</tr></tfoot></table>';
    if (included.length < trips.length) html += '<p class="note">' + (trips.length - included.length) + ' chuyến chờ kiểm hoặc chưa có giá chưa tính vào phát sinh.</p>';
    const charges = vnd(ledger.charges_vnd);
    if (total !== charges) html += '<p class="note">Tổng chuyến chênh ' + esc(signed(charges - total)) + ' so với phát sinh trong tháng: phần này là dòng không phải chuyến (điều chỉnh, phí lẻ) hoặc số theo Sheet — xem sổ khách.</p>';
    return html;
  }

  async function openDetail(customerId, month, trigger) {
    const detail = ++state.detail;
    const customer = state.data.customers.find(item => item.customer_id === customerId);
    if (!customer) return;
    const wasHidden = $('#drawer').hidden;
    if (trigger) state.detailFocus = trigger;
    state.open = { id: customerId, month };
    state.focus = customerId; state.scrolled = true;
    saveView();
    const date = state.year + '-' + String(month).padStart(2, '0');
    $('#drawer-title').textContent = customer.name;
    // SO-GON-04: sổ thu gọn các tháng cũ, nên mở đúng tháng đang xem.
    $('#drawer-ledger').href = '/so-khach-v7-live.html?customer=' + customerId + '&month=' + date;
    $('#drawer-meta').textContent = groupLabel(groupKey(customer));
    paintNav(month);
    $('#drawer-sum').innerHTML = summaryHtml(customer, month, null);
    $('#drawer-body').innerHTML = '<p class="note">Đang tải chi tiết sổ…</p>';
    $('#drawer').hidden = false; document.body.classList.add('drawer-open');
    paintActive();
    document.querySelector('.cell-btn.active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (wasHidden) $('#drawer-close').focus();
    try {
      const response = await fetch('/api/v7/receivables/detail?customer=' + customerId + '&month=' + date + '-01', { cache: 'no-store' });
      const ledger = await response.json();
      if (!response.ok || ledger.status !== 'active') throw Error('Không tải được chi tiết tháng.');
      if (detail !== state.detail || $('#drawer').hidden) return;
      $('#drawer-sum').innerHTML = summaryHtml(customer, month, ledger);
      $('#drawer-body').innerHTML = receiptsHtml(ledger) + tripsHtml(ledger);
      $('#drawer-body').scrollTop = 0;
    } catch {
      if (detail !== state.detail || $('#drawer').hidden) return;
      $('#drawer-body').innerHTML = '<p class="note">Không tải được chi tiết sổ. Giá trị ô vẫn lấy từ ma trận API.</p>';
    }
  }

  function closeDrawer() {
    state.detail++;
    // Ô đang mở trên ma trận hoặc trên danh sách điện thoại, cái nào đang hiện thì trả tiêu điểm về đó.
    const active = [...document.querySelectorAll('.cell-btn.active, .pl-month.active')].find(button => button.offsetParent !== null);
    $('#drawer').hidden = true; state.open = null; document.body.classList.remove('drawer-open');
    paintActive();
    saveView();
    (active || (state.detailFocus?.isConnected ? state.detailFocus : null))?.focus();
  }
  const step = delta => { if (state.open) openDetail(state.open.id, state.open.month + delta, null); };
  $('#phone-list').addEventListener('click', event => {
    const month = event.target.closest('.pl-month[data-month]');
    if (month) { openDetail(Number(month.dataset.id), Number(month.dataset.month), month); return; }
    const row = event.target.closest('.pl-row');
    if (!row) return;
    const item = row.closest('.pl-item');
    const id = Number(item.dataset.pl);
    const open = row.getAttribute('aria-expanded') !== 'true';
    if (open) state.phoneOpen.add(id); else state.phoneOpen.delete(id);
    row.setAttribute('aria-expanded', String(open));
    item.querySelector('.pl-months').hidden = !open;
  });
  $('#year-prev').addEventListener('click', () => load(state.year - 1));
  $('#year-next').addEventListener('click', () => load(state.year + 1));
  const refresh = () => { if ($('#drawer').hidden && !document.querySelector('input:focus,select:focus')) load(state.year); };
  $('#refresh-data').addEventListener('click', () => load(state.year));
  $('#error').addEventListener('click', event => { if (event.target.closest('[data-retry]') && retryLoad) retryLoad(); });
  setInterval(() => { if (!document.hidden) refresh(); }, 60_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  $('#find').value = state.query;
  if (state.query.trim()) loadNames();
  $('#find').addEventListener('focus', loadNames);
  $('#find').addEventListener('input', event => { state.query = event.target.value.slice(0, 100); changed(); });
  $('#commodity').addEventListener('change', event => { state.commodity = event.target.value; changed(); });
  $('#sort').addEventListener('change', event => { state.sort = event.target.value; changed(); });
  $('#only-open').addEventListener('change', event => { state.onlyOpen = event.target.checked; changed(); });
  $('#only-year').addEventListener('change', event => { state.onlyYear = event.target.checked; changed(); });
  // Điện thoại: bốn ô lọc gom sau một nút để danh sách khách lên ngay đầu màn.
  $('#more-filters').addEventListener('click', event => { const open = $('#toolbar').classList.toggle('open'); event.currentTarget.setAttribute('aria-expanded', String(open)); });
  // Mở sổ từ tên khách: nhớ dòng để Back về đúng chỗ.
  document.addEventListener('click', event => {
    const link = event.target.closest('#heat-body td.khach a, .pl-open');
    if (!link) return;
    state.focus = Number(link.closest('[data-row],[data-pl]').dataset.row ?? link.closest('[data-pl]').dataset.pl);
    state.scrolled = true;
    saveView();
  });
  $('#drawer-close').addEventListener('click', closeDrawer);
  $('#drawer-prev').addEventListener('click', () => step(-1));
  $('#drawer-next').addEventListener('click', () => step(1));
  // Ngăn kéo là hộp xem (CHUAN-GIAO-DIEN-01): Đóng, Esc và bấm nền đều đóng. Ngăn kéo không chặn trang nên "nền" là chỗ trống
  // ngoài ngăn kéo; bấm ô tháng khác thì ngăn kéo đổi theo ô đó, bấm nút hay ô lọc (Làm mới, đổi năm) thì ngăn kéo giữ nguyên.
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('#drawer').hidden) closeDrawer(); });
  document.addEventListener('click', event => {
    if ($('#drawer').hidden || !event.target.isConnected || event.target.closest('#drawer, button, a, input, select, label, summary')) return;
    closeDrawer();
  });
  load(state.year);
})();
