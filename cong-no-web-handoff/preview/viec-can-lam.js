// Việc cần làm (VIEC-DOI-CHIEU-01): số nợ lệch, dọn chi tiết, máy đã làm; nguồn việc Sheet + sổ web, ghi qua API hiện hành.
(() => {
  'use strict';
  const F = CongNoFormat;
  const vnd = value => F.money(String(value), { unit: true });   // CHUAN-GIAO-DIEN-01: số đứng trong câu kèm " đ"
  const M = DashboardModel;
  const root = document.querySelector('#todo-root');
  const { esc, customerLabels } = F;
  // QT-01: `where` đưa tới đúng chuyến ({ trip | legacy | source | cont }), đúng tháng, và mở luôn hộp của việc (`mo`); so-khach-v7-loc-ui.js đọc.
  const ledgerHref = (id, where = null) => {
    const query = new URLSearchParams({ customer: id });
    if (/^\d{4}-\d{2}/.test(where?.month ?? '')) query.set('month', where.month.slice(0, 7));
    if (where?.trip || where?.legacy) query.set('chuyen', where.trip ?? `g${where.legacy}`);
    if (where?.source) query.set('nguon', where.source.slice(0, 16));
    if (where?.cont) query.set('cont', where.cont);
    if (where?.mo) query.set('mo', where.mo);
    return `/so-khach-v7-live.html?${query}`;
  };
  let loading = false;
  let sheetRefresh = null;
  let currentCustomers = [];
  let dashboard = null;
  let unsorted = null;
  // Hộp ngoại lệ P1: khối riêng, tải và lỗi riêng; đang tính thì hỏi lại sau 5 giây.
  const inboxRoot = document.querySelector('#inbox-root');
  let inboxTimer = null;
  let inboxLoading = false;
  const markUpdated = () => { const node = document.querySelector('#updated-at'); if (node) node.textContent = `Cập nhật ${new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} · tự tải mỗi 60 giây`; sheetRefresh?.paint(); };

  // CHAP-CHON-01, chỉ để test đọc: đếm lượt đọc nền đang chạy (tự tải lại, đọc sổ đang mở, bảng đối chiếu, vùng ô).
  // ViecCanLam.idle() xong khi không còn lượt nào, tức mọi lượt đã vẽ bản đọc về hoặc đã bỏ vì cũ. Chỉ đếm, không đổi luồng.
  const work = new Set();
  const track = promise => {
    const settled = Promise.resolve(promise).catch(() => {}).finally(() => work.delete(settled));
    work.add(settled);
    return promise;
  };
  globalThis.ViecCanLam = Object.freeze({ idle: async () => { while (work.size) await Promise.allSettled([...work]); }, busyCount: () => work.size });
  // Tự tải lại tự đếm ở chính hàm, không ở chỗ gọi: lượt đọc lại sau ghi, Thôi, Làm mới cũng được idle() chờ.
  const load = () => track(loadNow());
  const loadInbox = () => track(loadInboxNow());

  const json = async url => {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw Error(url);
    return response.json();
  };

  // Danh sách khách dùng chung cho hai lượt đọc đang chạy cùng lúc (số Tổng quan và việc từ Sheet): chỉ một request.
  let customersRead = null;
  const readCustomers = () => (customersRead ??= json('/api/v7/customers').then(body => body.customers ?? []).finally(() => { customersRead = null; }));

  async function loadNow() {
    if (loading || inbox.busy || inbox.action) return;
    loading = true;
    try {
      // Đọc cùng lúc ba nguồn: đọc nối tiếp làm mở trang chậm thêm thời gian của /dashboard (0,25 giây trên hao).
      // Sổ cần gán mặt hàng lấy từ danh sách khách đang nợ của Tổng quan; danh sách nào lỗi thì chỉ bỏ nhóm đó.
      const [data, customers, debt] = await Promise.all([
        json('/api/v7/dashboard'),
        readCustomers().catch(() => null),
        json('/api/v7/dashboard/debt').catch(() => null),
      ]);
      const [year, month, day] = data.as_of.split('-');
      document.querySelector('#as-of').textContent = `Số liệu đến ${day}/${month}/${year}`;
      const banner = document.querySelector('#demo-banner');
      if (data.demo || data.real_copy) {
        banner.hidden = false;
        banner.textContent = data.real_copy ? 'Dữ liệu thật · bản sao cô lập, chưa phải prod' : 'Dữ liệu thử · DỮ LIỆU GIẢ · Không phải sổ thật';
      }
      unsorted = debt ? (debt.customers ?? []).filter(row => M.commodityKey(row.commodity, row.transport_mode) === M.UNSORTED)
        .map(row => ({ customer_id: row.customer_id, name: row.name, commodity: row.commodity })) : null;
      dashboard = data;
      firstLoadDone = true;
      if (customers) { currentCustomers = customers; globalThis.AppNav?.setCustomers(customers); }
      markFresh('dashboard');
      paintInbox();
      document.querySelector('#error').hidden = true;
      markUpdated();
      if (!customers || !debt) {
        const alert = document.querySelector('#error');
        alert.hidden = false;
        alert.textContent = 'Chưa tải đủ danh sách khách hoặc mặt hàng. Việc đang hiện có thể thiếu. Bấm Làm mới để thử lại.';
      }
    } catch {
      const alert = document.querySelector('#error');
      alert.hidden = false;
      // Audit UX 31/10/2026 (P1-6): một câu tiếng Việt "chuyện gì · cần làm gì" và nút Thử lại; không bao giờ hiện chữ của trình duyệt.
      alert.innerHTML = `${esc(F.loadError('việc cần làm'))} <button type="button" class="btn" data-retry>Thử lại</button>`;
      root.replaceChildren();
      // Không đọc được bản mới thì không để bản cũ giả làm số hiện tại.
      if (inbox.stale) { dashboard = null; unsorted = null; inbox.stale = false; }
      firstLoadDone = true;
      paintInbox();
    } finally { loading = false; }
  }

  // Hộp việc: bộ lọc, sổ đang mở, nhóm việc đang xem trong sổ, khung xác nhận đang mở; giữ qua các lần tự tải lại.
  const inbox = { data: undefined, busy: false, filter: '', open: null, group: null, row: null, gone: '', reveal: null, details: new Map(), action: null };
  // QT-05: bộ lọc, sổ, nhóm và dòng vừa mở nằm trên địa chỉ, nên Back, tải lại và tab mới đều về đúng chỗ.
  const VIEW_KEYS = { loc: 'filter', so: 'open', nhom: 'group', dong: 'row' };
  const VIEW_STORE = 'webdebit.viecDangXem';   // cho nút "Về Việc cần làm" của Sổ khách, trong tab này
  function saveView() {
    const query = new URLSearchParams(location.search);
    for (const [name, field] of Object.entries(VIEW_KEYS)) if (inbox[field]) query.set(name, inbox[field]); else query.delete(name);
    const text = query.size ? `?${query}` : '';
    try {
      if (text !== location.search) history.replaceState(history.state, '', `${location.pathname}${text}`);
      sessionStorage.setItem(VIEW_STORE, text);
    } catch { /* trình duyệt chặn đổi địa chỉ hay bộ nhớ tab (bản bấm thử): trang vẫn chạy, chỉ không nhớ chỗ */ }
  }
  function readView() {
    const query = new URLSearchParams(location.search);
    if (['money', 'trips', 'setup'].includes(query.get('loc'))) inbox.filter = query.get('loc');
    if (!/^[1-9]\d{0,11}$/.test(query.get('so') ?? '')) return;
    inbox.open = Number(query.get('so'));
    if (Object.values(globalThis.InboxTable?.groupOf ?? {}).includes(query.get('nhom'))) inbox.group = query.get('nhom');
    inbox.row = (query.get('dong') ?? '').slice(0, 200) || null;
    inbox.reveal = { row: inbox.row, restored: true };
    history.scrollRestoration = 'manual';
  }
  const inboxLabel = book => {
    const row = currentCustomers.find(c => c.id === book.customer_id);
    if (!row) return `Sổ #${book.customer_id}`;
    const name = row.display_name ?? row.name;
    return currentCustomers.filter(c => (c.display_name ?? c.name) === name).length === 1 ? name : customerLabels(currentCustomers).get(String(row.id));
  };
  const drafts = new Map();
  const draftKey = input => input.hasAttribute('data-group-price') ? `group:${inbox.open}:${input.dataset.groupPrice}` : input.hasAttribute('data-trip-book') ? `trip-book:${input.dataset.tripBook}` : input.hasAttribute('data-commodity') ? `commodity:${input.dataset.commodity}` : input.hasAttribute('data-transport') ? `transport:${input.dataset.transport}` : input.hasAttribute('data-manual-price') ? `price:${input.dataset.manualPrice}` : `reason:${input.dataset.reason}`;
  // GIA-TUYEN-01: chuyến người đã tự gõ giá riêng; gõ ở hàng tuyến không đè các ô này.
  const priceTouched = new Set();
  // GIA-BOOKING-01: giá booking người đã bấm điền, theo mã chuyến: { unit, fee }. Phụ phí booking chỉ đi vào lệnh ghi giá khi ô còn
  // đúng đơn giá đã điền và chuyến chưa có phụ phí; gõ số khác thì giá là của người, không kèm phụ phí booking.
  const bookingFill = new Map();
  const bookingFee = (row, price) => {
    const fill = bookingFill.get(String(row.id));
    return fill && fill.unit === price && fill.fee != null && row.other_fee_vnd == null ? fill.fee : null;
  };
  const groupInputs = key => [...inboxRoot.querySelectorAll('[data-manual-price][data-price-route]')].filter(input => input.dataset.priceRoute === key);
  const groupInput = key => [...inboxRoot.querySelectorAll('[data-group-price]')].find(node => node.dataset.groupPrice === key);
  // Ô có chữ sai: viền đỏ và lời nhắc ngay tại ô (ô trống là bỏ qua, không phải sai).
  function markPrice(input) {
    let ok = true;
    if (input.value.trim()) try { globalThis.InboxTable.parseMillions(input.value); } catch { ok = false; }
    if (ok) { input.removeAttribute('aria-invalid'); input.removeAttribute('title'); }
    else { input.setAttribute('aria-invalid', 'true'); input.title = 'Giá chưa đúng: nhập bằng triệu đồng, ví dụ 45 hoặc 45,5'; }
    return ok;
  }
  // Nút "Ghi giá n chuyến": n là số ô chuyến có giá hợp lệ; ô trống bỏ qua, có ô sai thì khóa nút tới khi sửa.
  function setGroupState(key) {
    const button = [...inboxRoot.querySelectorAll('[data-price-group]')].find(node => node.dataset.priceGroup === key);
    if (!button) return;
    let n = 0, bad = false;
    const inputs = groupInputs(key), own = inputs.filter(input => priceTouched.has(input.dataset.manualPrice)).length;
    const scope = [...inboxRoot.querySelectorAll('[data-route-scope]')].find(node => node.dataset.routeScope === key);
    if (scope) scope.textContent = `Áp dụng cho ${inputs.length - own} chuyến bên dưới${own ? ` · ${own} chuyến đã gõ giá riêng` : ''}`;
    for (const input of inputs) {
      if (!markPrice(input)) bad = true;
      else if (input.value.trim()) n += 1;
    }
    const head = groupInput(key);
    if (head) markPrice(head);
    button.textContent = n ? `Ghi giá ${n} chuyến` : 'Ghi giá cả tuyến';
    button.disabled = inbox.busy || inbox.stale || bad || !n;
  }
  function fillGroup(head) {
    const key = head.dataset.groupPrice, value = head.value;
    drafts.set(draftKey(head), value);
    for (const input of groupInputs(key)) {
      if (priceTouched.has(input.dataset.manualPrice)) continue;
      input.value = value;
      drafts.set(draftKey(input), value);   // xóa trống ô tuyến thì ô chuyến cũng trống, vẽ lại không hiện lại giá gợi ý
      input.setCustomValidity('');
      setPriceValidity(input);
    }
    setGroupState(key);
  }
  // Tự tải lại chạy nền mỗi 60 giây và mỗi lần quay lại tab: dữ liệu không đổi thì không đụng DOM, để người đang làm không mất
  // ô đang gõ, danh sách đang mở hay cú bấm rơi đúng lúc thay DOM.
  let paintedHtml = null;
  // Dòng tên khách của sổ đang mở cuộn khuất thì thanh dính ở đầu màn mới ghi tên khách (QT-04).
  const rowSeen = globalThis.IntersectionObserver ? new IntersectionObserver(([entry]) => {
    inboxRoot.querySelector('.detail-bar')?.classList.toggle('is-stuck', !entry.isIntersecting && entry.boundingClientRect.top < 0);
  }) : null;
  // Lần mở đầu chờ đủ cả hai bên (số Tổng quan và việc từ Sheet) rồi mới vẽ, để không chớp "Chưa đủ dữ liệu" trong lúc đang tải.
  let firstLoadDone = false;
  const fresh = { dashboard: false, inbox: false };
  function markFresh(part) {
    fresh[part] = true;
    if (fresh.dashboard && fresh.inbox) inbox.stale = false;
    if (!inbox.stale) globalThis.AppNav?.saveTodoSnapshot({ inbox: inbox.data, dashboard, unsorted, customers: currentCustomers });
  }
  // Đang hiện bản cũ của tab: xem được, mở dòng được; mọi nút ghi khóa tới khi có bản mới (thường dưới 1 giây).
  const VIEW_ONLY = ['data-filter', 'data-open-book', 'data-work-group'];
  function paintInbox() {
    if (!firstLoadDone || inbox.data === undefined) return;
    checkRestored();
    saveView();
    const html = globalThis.InboxTable.render(inbox.data, {
      F, esc, href: ledgerHref, failedText: F.loadError('việc từ Sheet'), label: inboxLabel,
      busy: inbox.busy,
      stale: inbox.stale, dashboard, unsorted, filter: inbox.filter, open: inbox.open, group: inbox.group, row: inbox.row, gone: inbox.gone, year: dashboard?.as_of?.slice(0, 4), details: inbox.details, action: inbox.action, actionHtml: actionHtml(), notice: inbox.notice,
      undoHtml: inbox.undo?.length && !inbox.action ? `<div class="inbox-result" role="status">${esc(inbox.undo.length === 1 && inbox.undo[0].text ? inbox.undo[0].text : 'Đã ghi các mục vừa chọn.')} <button type="button" class="btn" data-undo-batch>Hoàn tác</button></div>` : '',
    });
    root.replaceChildren();
    globalThis.AppNav?.setTodoCount(globalThis.InboxTable.books(inbox.data, dashboard, unsorted ?? []).length);
    const sheetAt = inbox.data?.sheet_at;
    document.querySelector('#sheet-clock').textContent = sheetAt ? new Date(sheetAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }) : '—';
    if (html === paintedHtml) { revealWork(); return; }
    paintedHtml = html;
    const active = document.activeElement;
    const scrollLeft = inboxRoot.querySelector('.work-scroll:has(.work-table)')?.scrollLeft ?? 0;
    // Nút của khung xem lại / hỏi lại cũng giữ focus: lượt đọc về muộn (chi tiết sổ vừa mở, bảng đối chiếu, tự tải lại đã chạy
    // trước lúc mở khung) vẽ lại khi khung đang mở thì focus về lại đúng nút đang đứng (Ghi, Xác nhận, Thôi…), không rơi về body (CHAP-CHON-01).
    const focusAttr = inboxRoot.contains(active) && ['data-filter', 'data-pill', 'data-open-book', 'data-work-group', 'data-manual-price', 'data-group-price', 'data-commodity', 'data-transport', 'data-trip-book',
      'data-action-write', 'data-action-cancel'].find(attr => active.hasAttribute(attr));
    const focusValue = focusAttr ? active.getAttribute(focusAttr) : null;
    const caret = focusAttr && active.tagName === 'INPUT' && active.type !== 'checkbox' ? active.selectionStart : null;
    inboxRoot.innerHTML = html;
    for (const wrap of inboxRoot.querySelectorAll('.cn-table-wrap')) CongNoThanhPhan.table(wrap, { label: wrap.classList.contains('work-scroll') ? 'Sổ còn việc' : 'Các mục sẽ hoàn tác' });
    for (const input of inboxRoot.querySelectorAll('[data-manual-price],[data-group-price],[data-reason],[data-commodity],[data-transport],[data-trip-book]')) input.value = drafts.get(draftKey(input)) ?? input.dataset.suggestedPrice ?? '';
    for (const input of inboxRoot.querySelectorAll('[data-manual-price]')) setPriceValidity(input);
    for (const button of inboxRoot.querySelectorAll('[data-price-group]')) setGroupState(button.dataset.priceGroup);
    for (const select of inboxRoot.querySelectorAll('[data-trip-book]')) setAssignState(select);
    // Tuyến đang xem lại hay đang ghi: khóa ô giá các chuyến của tuyến. Số trên dòng xem lại là số sẽ ghi; muốn đổi thì bấm Thôi.
    if (inbox.action?.priceBatch) for (const input of groupInputs(inbox.action.groupKey)) {
      input.disabled = true;
      for (const own of input.closest('.detail-actions')?.querySelectorAll('[data-command="price"],[data-use-booking]') ?? []) own.disabled = true;
    }
    if (inbox.stale) for (const control of inboxRoot.querySelectorAll('button,input,select')) if (!VIEW_ONLY.some(attr => control.hasAttribute(attr))) control.disabled = true;
    if (focusAttr) {
      const again = inboxRoot.querySelector(`[${focusAttr}="${CSS.escape(focusValue)}"]:not(:disabled)`);
      again?.focus({ preventScroll: true });
      if (caret !== null) again?.setSelectionRange(caret, caret);
    }
    const scroller = inboxRoot.querySelector('.work-scroll:has(.work-table)');
    if (scroller) scroller.scrollLeft = scrollLeft;
    rowSeen?.disconnect();
    const openRow = inboxRoot.querySelector('.work-row.expanded');
    if (openRow) rowSeen?.observe(openRow);
    revealWork();
  }
  // QT-05: mở lại trang mà sổ đang xem không còn việc trong bộ lọc đó: nói rõ, giữ bộ lọc, không mở nhầm sổ khác. Bản đủ mới kết luận.
  function checkRestored() {
    if (!inbox.reveal?.restored || inbox.stale || !fresh.dashboard || !fresh.inbox || inbox.data?.state === 'computing') return;
    const T = globalThis.InboxTable, book = T.books(inbox.data, dashboard, unsorted ?? []).find(b => b.customer_id === inbox.open);
    if (book && T.inFilter(book, inbox.filter)) return;
    inbox.gone = `Sổ ${inboxLabel({ customer_id: inbox.open })} không còn việc${inbox.filter ? ' thuộc nhóm đang lọc' : ''}.`;
    Object.assign(inbox, { open: null, group: null, row: null, reveal: null });
  }
  // QT-04, QT-05: bấm một ô ở bảng thì đưa đúng nhóm việc vào màn; quay lại từ sổ thì về đúng dòng vừa mở. Chờ chi tiết sổ tải xong.
  function revealWork() {
    const want = inbox.reveal;
    if (!want || inbox.open === null || !inbox.details.get(inbox.open)) return;
    inbox.reveal = null;
    const detail = inboxRoot.querySelector('.work-detail');
    if (!detail) return;
    if (!want.row) {
      detail.previousElementSibling?.scrollIntoView({ block: 'start' });
      if (!want.restored) detail.querySelector('.detail-group h3')?.focus({ preventScroll: true });
      return;
    }
    const row = [...detail.querySelectorAll('[data-detail-key]')].find(node => node.dataset.detailKey === want.row);
    if (!row) {
      Object.assign(inbox, { gone: 'Việc vừa mở đã xong hoặc không còn trong sổ này. Dưới đây là các việc còn lại.', row: null });
      paintInbox();
      inboxRoot.querySelector('.work-detail')?.previousElementSibling?.scrollIntoView({ block: 'start' });
      return;
    }
    row.scrollIntoView({ block: 'center' });
    row.querySelector('a,button')?.focus({ preventScroll: true });
  }

  async function loadInboxNow() {
    if (inboxLoading || !globalThis.InboxTable || inbox.busy || inbox.action) return;   // không vẽ lại khi đang xem lại/ghi
    inboxLoading = true;
    clearTimeout(inboxTimer);
    try {
      const [data, customers] = await Promise.all([json('/api/v7/inbox'),
        currentCustomers.length ? currentCustomers : readCustomers().catch(() => [])]);
      inbox.data = data;
      if (!currentCustomers.length) currentCustomers = customers;
      // Sổ đang đóng mở lại thì đọc mới; sổ đang mở giữ bản đang hiện tới khi refreshDetail có bản mới.
      for (const id of inbox.details.keys()) if (id !== inbox.open) inbox.details.delete(id);
      markFresh('inbox');
    } catch { inbox.data = null; inbox.stale = false; }
    // Vẽ lỗi (tab còn chạy JS cũ với dữ liệu của bản API mới) cũng phải trả cờ: cờ kẹt thì hộp việc đứng yên tới khi tải lại trang.
    try {
      paintInbox();
      if (inbox.data && (inbox.data.state === 'computing' || inbox.data.refreshing)) inboxTimer = setTimeout(loadInbox, 5_000);
    } finally { inboxLoading = false; }
    if (inbox.open !== null) track(refreshDetail(inbox.open));
  }

  const readDetail = async id => {
    const ledger = await json(`/api/v7/ledger?customer=${id}`);
    ledger.price_status = await json(`/api/v7/price-table/status?customer=${id}`).catch(() => null);
    return ledger;
  };
  // Lần đọc mới nhất mới được vẽ: bản đọc nền về muộn không đè bản đọc ngay sau khi ghi.
  let detailRead = 0;

  async function loadDetail(id, force = false) {
    if (!force && inbox.details.has(id)) return;
    const read = ++detailRead;
    inbox.details.delete(id);
    paintInbox();
    const ledger = await readDetail(id).catch(() => null);
    if (read !== detailRead) return;
    inbox.details.set(id, ledger);
    paintInbox();
  }

  // Đọc nền cho sổ đang mở: không hiện "đang tải". Đọc lỗi thì giữ bản đang hiện, nhịp sau đọc lại; lệnh ghi đã kèm phiên bản sổ nên
  // bản cũ không ghi sai được. Đang xem lại hoặc đang ghi thì bỏ bản vừa đọc để số đang xem lại không đổi dưới tay người dùng.
  async function refreshDetail(id) {
    if (!inbox.details.get(id)) { await loadDetail(id, true); return; }
    const read = ++detailRead;
    const ledger = await readDetail(id).catch(() => null);
    if (!ledger || read !== detailRead || inbox.open !== id || inbox.busy || inbox.action) return;
    inbox.details.set(id, ledger);
    paintInbox();
  }

  function reviewRemove(id) {
    if (inbox.action) return;
    const ledger = inbox.details.get(inbox.open);
    const row = globalThis.InboxTable.goneTrips(ledger).find(r => r.trip_id === id);
    if (!row || !Number.isInteger(ledger.version)) return;
    const counted = row.status === 'confirmed' ? row.amount_vnd ?? '0' : '0';   // chưa có giá thì chưa cộng vào nợ: xóa không đổi nợ
    const preview = `Còn nợ ${F.full(ledger.total_outstanding_vnd)} → ${F.full(globalThis.InboxTable.changePreview(ledger.total_outstanding_vnd, counted, '0'))}.`;
    inbox.action = { title: `Xóa chuyến ${row.container}`, id: inbox.open, rowKey: `removed:${id}`,
      inlineText: `Xóa chuyến · nợ ${vnd(ledger.total_outstanding_vnd)} → ${vnd(globalThis.InboxTable.changePreview(ledger.total_outstanding_vnd, counted, '0'))}`,
      text: `${row.why}. ${preview} Xóa trên web có ghi Lịch sử.`,
      path: '/api/v7/trips/delete', body: { customer_id: inbox.open, expected_version: ledger.version,
        trip_id: id, idempotency_key: crypto.randomUUID() } };
    paintInbox(); inboxRoot.querySelector('[data-action-cancel]')?.focus();
  }

  function reviewCommand(button) {
    if (inbox.action) return;
    const ledger = inbox.details.get(inbox.open);
    if (!Number.isInteger(ledger?.version)) return;
    const kind = button.dataset.command;
    const row = ledger.trips?.find(r => r.id === Number(button.dataset.trip));
    const body = { customer_id: inbox.open, expected_version: ledger.version, idempotency_key: crypto.randomUUID() };
    let title, text, path, inlineText, warn = '', feeNote = '', feeText = '', lines = [];
    try {
      if (kind === 'ps' || kind === 'approve') {
        const part = kind === 'ps' ? ledger.ps_fees : ledger.sheet_sync;
        if (!/^[0-9a-f]{64}$/.test(part?.snapshot_sha256 ?? '')) throw Error();
        body.snapshot_sha256 = part.snapshot_sha256;
        if (kind === 'ps') {
          const plan = SoKhachV7Model.planPsFees(part.ready);
          if (!plan.same) throw Error();
          title = `Tách phí đã tính của ${plan.count} chuyến`;
          text = `Tổng phụ phí ${F.full(plan.totalVnd)}, tổng còn nợ ${F.full(ledger.total_outstanding_vnd)} giữ nguyên.`;
          path = '/api/v7/ps/fees';
        } else {
          const all = part.items.filter(r => r.sync_state === 'NEW'), rows = all.filter(r => !r.closed);
          if (!rows.length) throw Error();
          // Có chuyến đã bấm "Đã xem, hết báo" thì chỉ gửi đúng các chuyến đang hiện, không đưa kèm chuyến đã ẩn.
          if (rows.length < all.length) body.source_rows = rows.map(r => r.source_row);
          title = `Đưa ${rows.length} chuyến mới vào sổ ${inboxLabel({ customer_id: inbox.open })}`;
          text = `${rows.slice(0, 8).map(r => `${r.container} ngày ${F.dateText(r.event_date)}`).join(', ')}${rows.length > 8 ? ` và ${rows.length - 8} chuyến khác` : ''}. Chuyến vào sổ chưa có giá, chưa cộng nợ. Chuyến nghi trùng vào chờ kiểm.`;
          path = '/api/v7/sheet/approve';
        }
      } else {
        if (!row || row.editable !== true) throw Error();
        body.trip_id = row.id;
        let next = '0';
        if (kind === 'price') {
          body.unit_price_vnd = globalThis.InboxTable.parseMillions(inboxRoot.querySelector(`[data-manual-price="${row.id}"]`).value);
          // GIA-BOOKING-01: phụ phí của giá booking đã bấm đi kèm và được nêu rõ ở bước xem lại; không thì giữ phụ phí của chuyến.
          const booked = bookingFee(row, body.unit_price_vnd);
          body.other_fee_vnd = booked ?? row.other_fee_vnd;
          if (booked != null) {
            feeNote = ` + phụ phí ${vnd(booked)}`;
            feeText = `Đơn giá ${F.full(body.unit_price_vnd)}, phụ phí ${F.full(booked)} theo giá booking. `;
          }
          warn = oddWarning(ledger, [{ row, price: body.unit_price_vnd }]);
          next = SoKhachV7Model.tripAmount({ unitPriceVnd: body.unit_price_vnd, otherFeeVnd: body.other_fee_vnd, container: row.container, status: row.status }).amountVnd.toString();
          lines = otherBookings(ledger, [{ row, price: body.unit_price_vnd, fee: booked }]);
          title = `Ghi đơn giá ${F.full(body.unit_price_vnd)}${booked != null ? ` và phụ phí ${F.full(booked)}` : ''} cho ${row.container}`;
          path = '/api/v7/trips/price';
        } else {
          body.reason = '';
          body.decision = kind;
          next = kind === 'confirm' ? SoKhachV7Model.tripAmount({ unitPriceVnd: row.unit_price_vnd, otherFeeVnd: row.other_fee_vnd, container: row.container, status: 'confirmed' }).amountVnd?.toString() ?? '0' : '0';
          title = `${kind === 'confirm' ? 'Tính vào sổ' : 'Loại chuyến'} ${row.container}`;
          path = '/api/v7/trips/review';
        }
        text = `${warn}Còn nợ ${F.full(ledger.total_outstanding_vnd)} → ${F.full(globalThis.InboxTable.changePreview(ledger.total_outstanding_vnd, '0', next))}. ${feeText}${body.reason ?? 'Chuyến bắt đầu tính nợ theo đơn giá đã nhập.'}`;
        inlineText = `${row.origin && row.destination ? `${row.origin} → ${row.destination}\n` : ''}${warn}${kind === 'price' ? `Ghi giá ${vnd(body.unit_price_vnd)}${feeNote}` : kind === 'confirm' ? 'Chuyến riêng' : 'Bỏ chuyến'} · ${next === '0' ? 'nợ không đổi' : `nợ ${vnd(ledger.total_outstanding_vnd)} → ${vnd(globalThis.InboxTable.changePreview(ledger.total_outstanding_vnd, '0', next))}`}`;
      }
      inbox.action = { title, text, inlineText, lines, path, body, id: inbox.open, rowKey: row ? `${kind === 'price' ? 'price' : 'review'}:${row.id}` : kind, reasonRequired: kind === 'confirm' || kind === 'reject' };
      // Lý do đã gõ dở thì giữ làm nháp theo dòng: bấm Thôi hay Esc rồi mở lại vẫn còn chữ (CHUAN-GIAO-DIEN-01, hộp nhập).
      if (inbox.action.reasonRequired) inbox.action.body.reason = drafts.get(`action-reason:${inbox.action.rowKey}`) ?? '';
      paintInbox(); inboxRoot.querySelector('[data-action-cancel]')?.focus();
    } catch {
      const alert = document.querySelector('#error');
      alert.hidden = false;
      alert.textContent = 'Chưa đủ thông tin để ghi. Nhập đơn giá bằng triệu đồng, dùng dấu phẩy cho phần lẻ; hoặc mở sổ để đối chiếu.';
    }
  }

  // GIA-TUYEN-01: một lần xem lại cho cả tuyến; mỗi chuyến vẫn là một lệnh ghi giá đang có (Lịch sử, phân bổ lại như ghi từng chuyến).
  // Khóa lệnh 64 ký tự hex để "Hoàn tác" của Việc cần làm (/sheet/batch/undo) nhận được các lần ghi giá này.
  const hexKey = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
  // GIA-DON-VI-01: ô nhập bằng triệu, nên "45000000" thành 45 nghìn tỷ đồng và "0,5" chỉ 500 nghìn. Giá lạ thì nêu ở đầu bước xem lại, xét từng
  // chuyến theo ngày của nó. Lệch so với giá khác của sổ thì nêu chuyến: cùng một giá, chuyến khác ngày có thể không lạ.
  function oddWarning(ledger, items) {
    const { oddAt, REASONS } = SoKhachV7GiaLa, found = new Map();
    for (const { row, price } of items) {
      const kind = oddAt(ledger, 'trip', row.id, price), key = `${price}|${kind}`;
      if (kind) found.set(key, { price, kind, rows: [...(found.get(key)?.rows ?? []), row] });
    }
    return [...found.values()].map(({ price, kind, rows }) => {
      const which = items.length < 2 ? '' : rows.length > 3 ? ` (${rows.length} chuyến)` : ` (${rows.map(row => row.container).join(', ')})`;
      return `Kiểm lại đơn vị: ${vnd(price)}${which} ${REASONS[kind].replace(':', ',')}. `;
    }).join('');
  }
  // QT-06: chuyến mà booking ghi khác giá sắp ghi (đơn giá khác, hoặc có phụ phí mà lệnh không kèm) thì nêu ra trước khi xác nhận.
  function otherBookings(ledger, items) {
    const T = globalThis.InboxTable;
    const rows = items.map(({ row, price, fee }) => ({ row, price, fee, hint: T.bookingHint(ledger, row) }))
      .filter(({ row, price, fee, hint }) => hint?.unit && (hint.unit !== price || (hint.fee != null && fee == null && row.other_fee_vnd == null)));
    return [...rows.slice(0, 5).map(({ row, hint }) => `${row.container}${row.event_date ? ` ngày ${F.dateText(row.event_date)}` : ''}: booking ghi đơn giá ${vnd(hint.unit)}${hint.fee != null ? `, phụ phí ${vnd(hint.fee)}` : ''}`),
      ...(rows.length > 5 ? [`và ${rows.length - 5} chuyến khác có giá booking khác giá sắp ghi`] : [])];
  }
  function reviewPriceGroup(key) {
    if (inbox.action) return;
    const T = globalThis.InboxTable;
    const ledger = inbox.details.get(inbox.open);
    const group = Number.isInteger(ledger?.version) ? T.priceGroups(ledger).find(g => g.key === key) : null;
    if (!group) return;
    const items = [];
    for (const input of groupInputs(key)) {
      if (!input.value.trim()) continue;
      const row = group.trips.find(r => r.id === Number(input.dataset.manualPrice));
      if (!row) continue;
      // GIA-BOOKING-01: `fee` là phụ phí booking đi kèm (null: giữ phụ phí đang có của chuyến).
      try { const price = T.parseMillions(input.value); items.push({ row, price, fee: bookingFee(row, price) }); }
      catch (error) { input.setCustomValidity(error.message); input.reportValidity(); return; }
    }
    let added = 0n;
    for (const { row, price, fee } of items) {
      const amount = SoKhachV7Model.tripAmount({ unitPriceVnd: price, otherFeeVnd: fee ?? row.other_fee_vnd, container: row.container, status: 'confirmed' }).amountVnd;
      if (amount == null) return;   // không tính được tiền của chuyến thì không cho ghi mù
      added += BigInt(amount);
    }
    if (!items.length) return;
    const before = ledger.total_outstanding_vnd, after = (F.toBig(before) + added).toString();
    const counts = new Map();
    for (const { price, fee } of items) { const k = `${price}|${fee ?? ''}`; counts.set(k, (counts.get(k) ?? 0) + 1); }
    const summary = [...counts].map(([k, n]) => { const [price, fee] = k.split('|'); return `${n} chuyến ${vnd(price)}${fee ? ` + phụ phí ${vnd(fee)}` : ''}`; }).join(' · ');
    const prices = new Set(items.map(({ price }) => price));
    const last = group.last, lastDate = last?.date ? ` (${F.dateText(last.date)})` : '';
    const differ = last && [...prices].some(price => price !== last.price);
    const priceWarn = oddWarning(ledger, items);
    inbox.action = { id: inbox.open, rowKey: `price-group:${key}`, groupKey: key, route: group.label, priceBatch: true, path: '/api/v7/trips/price', count: items.length,
      groupTrips: group.trips.map(r => String(r.id)),
      before, after, title: `Ghi giá ${items.length} chuyến ${group.label}`, lines: otherBookings(ledger, items),
      text: `${priceWarn}${summary}. Còn nợ ${F.full(before)} → ${F.full(after)}.${differ ? ` Giá gần nhất cùng tuyến là ${F.full(last.price)}${lastDate}.` : ''} Mỗi chuyến ghi Lịch sử riêng.`,
      inlineText: `${inboxLabel({ customer_id: inbox.open })} · ${group.label}\n${priceWarn}Ghi ${summary}${items.length < group.trips.length ? ` (tuyến có ${group.trips.length} chuyến)` : ''} · nợ ${vnd(before)} → ${vnd(after)}${differ ? ` · khác giá gần nhất ${vnd(last.price)}${lastDate}` : ''}`,
      tasks: items.map(({ row, price, fee }) => ({ done: false, body: { customer_id: inbox.open, expected_version: ledger.version, idempotency_key: hexKey(),
        trip_id: row.id, unit_price_vnd: price, other_fee_vnd: fee ?? row.other_fee_vnd } })) };
    inbox.action.summaryText = inbox.action.inlineText;
    paintInbox(); inboxRoot.querySelector('[data-action-cancel]')?.focus();
  }

  // GIA-BOOKING-01: nút "Giá booking" chỉ điền ô giá như gõ tay (nút ở hàng tuyến thì điền ô tuyến, rồi xuống các chuyến chưa tự sửa)
  // và nhớ phụ phí booking của từng chuyến cho bước xem lại. Không gửi lệnh nào: ghi vẫn qua Ghi giá → Xác nhận.
  function useBooking(button) {
    const T = globalThis.InboxTable, ledger = inbox.details.get(inbox.open), key = button.dataset.useBookingGroup;
    const group = key == null ? null : T.priceGroups(ledger).find(g => g.key === key);
    const rows = group ? group.trips : (ledger?.trips ?? []).filter(r => r.id === Number(button.dataset.useBooking));
    const hint = group ? T.groupBooking(ledger, group) : rows.length === 1 ? T.bookingHint(ledger, rows[0]) : null;
    const input = group ? groupInput(key) : inboxRoot.querySelector(`[data-manual-price="${rows[0]?.id}"]`);
    if (!hint?.unit || !input || input.disabled) return;
    for (const row of rows) bookingFill.set(String(row.id), { unit: hint.unit, fee: T.bookingHint(ledger, row)?.fee ?? null });
    input.value = T.millionInput(hint.unit);
    input.setCustomValidity('');
    if (group) fillGroup(input);
    else {
      drafts.set(draftKey(input), input.value);
      setPriceValidity(input);
      if (input.dataset.priceRoute) { priceTouched.add(input.dataset.manualPrice); setGroupState(input.dataset.priceRoute); }
    }
    input.focus();
  }

  // Ghi lần lượt; lệnh sau dùng phiên bản lệnh trước trả về. Mất mạng: giữ nguyên lệnh chưa rõ (cùng khóa), Thử lại không ghi trùng.
  // Lỗi giữa chừng (sổ vừa đổi…): dừng, báo đã ghi bao nhiêu, đọc lại sổ; chuyến còn lại vẫn ở danh sách.
  async function writePriceBatch(a) {
    inbox.undo = null;
    const total = a.tasks.length;
    let stop = null, version = null;
    try {
      for (const [i, task] of a.tasks.entries()) {
        if (task.done) continue;
        a.inlineText = `Đang ghi ${i + 1}/${total} chuyến…`; paintInbox();
        const response = await fetch(a.path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(task.body) });
        const body = await response.json();
        a.unknown = false;
        if (!response.ok || !Number.isInteger(body.version)) { stop = body.message ?? 'Chưa ghi được.'; break; }
        task.done = true; version = body.version;
        drafts.delete(`price:${task.body.trip_id}`); priceTouched.delete(String(task.body.trip_id)); bookingFill.delete(String(task.body.trip_id));
        if (a.tasks[i + 1]) a.tasks[i + 1].body.expected_version = body.version;
      }
    } catch {
      a.unknown = true; a.inlineText = a.summaryText;
      a.error = `Mất kết nối khi ghi: đã ghi ${a.tasks.filter(t => t.done).length}/${total} chuyến, chưa rõ chuyến đang ghi. Bấm Thử lại; lệnh giữ nguyên nên không ghi trùng.`;
      inbox.busy = false; paintInbox(); return;
    }
    const done = a.tasks.filter(t => t.done).length;
    inbox.busy = false; inbox.action = null;
    // Chuyến còn lại của tuyến (bỏ trống hay chưa kịp ghi) lại theo ô tuyến ở lần gõ sau; giá đã gõ vẫn giữ trong ô.
    for (const id of a.groupTrips) priceTouched.delete(id);
    if (done === total) {
      drafts.delete(`group:${a.id}:${a.groupKey}`);
      inbox.notice = null;
      inbox.undo = [{ id: a.id, before: a.before, after: a.after, version, keys: a.tasks.map(t => t.body.idempotency_key), text: `Đã ghi giá ${total} chuyến ${a.route}.` }];
    } else inbox.notice = { warn: true, text: `Ghi được ${done}/${total} chuyến ${a.route} rồi dừng: ${stop} Chuyến còn lại vẫn ở danh sách; kiểm sổ rồi ghi tiếp.` };
    inbox.details.delete(a.id);
    await loadDetail(a.id, true);
    // Dừng giữa chừng: đưa câu báo vào tầm nhìn, người đang ở cuối danh sách chuyến vẫn thấy chưa ghi đủ.
    if (done < total) inboxRoot.querySelector('.inbox-result.warn')?.scrollIntoView({ block: 'nearest' });
    loadInbox(); load();
  }

  function actionHtml() {
    const a = inbox.action;
    if (!a) return '';
    if (a.rowKey) return '';
    if (a.rows) return `<section class="receipt-review" role="dialog" aria-labelledby="h-action"><h3 id="h-action">${esc(a.title)} · ${a.count} mục ở ${a.rows.length} sổ</h3><div class="cn-table-wrap"><table class="cn-table"><thead><tr><th scope="col" class="cn-pin">Khách</th><th scope="col">Ghi</th><th scope="col" class="num">Còn nợ trước → sau (đ)</th><th scope="col">Lưu ý</th></tr></thead><tbody>${a.rows.map(r => `<tr><th scope="row" class="cn-pin">${esc(r.name)}</th><td>${esc(r.what)}</td><td class="num action-description">${F.moneyHtml(r.before)} → ${F.moneyHtml(r.after, { cls: 'is-key' })}</td><td>${esc(r.note)}</td></tr>`).join('')}</tbody></table></div><p>Trả giá về trước lần ghi, có Lịch sử. Sổ đã đổi thì dừng để đối chiếu.</p>${a.error ? `<p role="alert">${esc(a.error)}</p>` : ''}<div class="actions">${a.path ? `<button class="btn primary" type="button" data-action-write${inbox.busy ? ' disabled' : ''}>${inbox.busy ? 'Đang ghi…' : a.unknown ? 'Thử lại' : `Hoàn tác ${a.count} mục`}</button>` : ''}${a.unknown ? '' : '<button class="btn" type="button" data-action-cancel>Thôi</button>'}</div></section>`;
    return '';
  }

  async function writeAction() {
    const a = inbox.action;
    if (!a?.path || inbox.busy) return;
    if (a.reasonRequired && !a.unknown) {
      const reason = inboxRoot.querySelector('[data-action-reason]');
      if (!reason?.value.trim() || reason.value.trim().length > 500) {
        reason?.setCustomValidity('Nhập lý do kết luận để lưu Lịch sử.'); reason?.reportValidity(); return;
      }
      a.body.reason = reason.value.trim();
    }
    inbox.busy = true; paintInbox();
    if (a.priceBatch) { await writePriceBatch(a); return; }
    if (a.undo) { await writeUndo(a); return; }
    inbox.undo = null;
    try {
      const response = await fetch(a.path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a.body) });
      const body = await response.json();
      a.unknown = false;
      if (!response.ok) {
        a.error = body.message ?? 'Chưa ghi được. Tải lại sổ rồi thử lại.';
        a.path = null;
      } else {
        inbox.action = null;
        if (a.body.trip_id) { drafts.delete(`price:${a.body.trip_id}`); drafts.delete(`reason:${a.body.trip_id}`); drafts.delete(`action-reason:${a.rowKey}`); bookingFill.delete(String(a.body.trip_id)); }
        inbox.details.delete(a.id);
        inbox.notice = body.complete === false ? `Đã ghi ${body.written ?? body.approved}; còn ${body.remaining} mục chưa ghi. Mở lại sổ để kiểm tra.` : a.doneText ?? `Đã xử lý: ${a.title}. Mở sổ xem Lịch sử nếu cần kiểm tra.`;
        await loadDetail(a.id, true);
      }
    } catch {
      a.unknown = true;
      a.error = 'Mất kết nối khi ghi: chưa rõ kết quả. Bấm Thử lại; yêu cầu giữ nguyên để không ghi trùng.';
    }
    inbox.busy = false; paintInbox();
    if (!inbox.action) { loadInbox(); load(); }
  }

  // Hoàn tác lần ghi giá tuyến vừa rồi: mỗi sổ một lô /sheet/batch/undo, lô sau mang phiên bản sổ của lô trước.
  async function writeUndo(a) {
    try {
      for (const task of a.tasks.filter(t => !t.done)) {
        const response = await fetch(task.path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(task.body) });
        const body = await response.json();
        a.unknown = false;
        if (!response.ok || body.complete !== true) {
          a.path = null;
          a.error = body.message ?? `Ghi được ${body.written ?? 0} mục trong lô rồi dừng. Mở sổ kiểm tra; tải lại trước khi chọn lại.`;
          break;
        }
        task.done = true;
        const next = a.tasks.find(t => !t.done && t.body.customer_id === task.body.customer_id);
        if (next) {
          if (!Number.isInteger(body.version)) { a.path = null; a.error = 'Đã ghi một lô; chưa nhận được phiên bản mới. Mở sổ kiểm tra trước khi làm tiếp.'; break; }
          next.body.expected_version = body.version;
        }
      }
      if (a.tasks.every(t => t.done)) {
        a.path = null;
        a.title = 'Đã hoàn tác các mục vừa ghi';
        inbox.undo = null;
        loadInbox(); load();
      } else a.title = `Đã ghi ${a.tasks.filter(t => t.done).length}/${a.tasks.length} lô theo sổ`;
    } catch {
      a.unknown = true;
      a.error = 'Mất kết nối khi ghi: chưa rõ kết quả lô đang ghi. Thử lại giữ nguyên yêu cầu, bỏ qua các lô đã xong.';
    }
    inbox.busy = false; paintInbox();
  }

  inboxRoot.addEventListener('input', event => {
    if (event.target.matches('[data-action-reason]')) { event.target.setCustomValidity(''); if (inbox.action?.rowKey) drafts.set(`action-reason:${inbox.action.rowKey}`, event.target.value); return; }
    const group = event.target.closest('[data-group-price]');
    if (group) { group.setCustomValidity(''); fillGroup(group); return; }
    const input = event.target.closest('[data-manual-price],[data-reason],[data-commodity],[data-transport],[data-trip-book]');
    if (input) { input.setCustomValidity(''); drafts.set(draftKey(input), input.value); if (input.hasAttribute('data-manual-price')) setPriceValidity(input); }
    if (input?.hasAttribute('data-trip-book')) setAssignState(input);
    if (input?.dataset.priceRoute) { priceTouched.add(input.dataset.manualPrice); setGroupState(input.dataset.priceRoute); }
  });
  inboxRoot.addEventListener('keydown', event => {
    const group = event.target.closest?.('[data-group-price]');
    if (event.key !== 'Enter' || !group) return;
    event.preventDefault();
    [...inboxRoot.querySelectorAll('[data-price-group]')].find(node => node.dataset.priceGroup === group.dataset.groupPrice && !node.disabled)?.click();
  });
  // Bỏ bước xem lại: con trỏ về ô giá hay nút của đúng dòng vừa mở nó, để bàn phím làm tiếp được ngay.
  function dropAction() {
    const key = inbox.action?.rowKey;
    inbox.action = null; paintInbox();
    if (!key) return;
    const row = inboxRoot.querySelector(`[data-detail-key="${CSS.escape(key)}"]`);
    (row?.querySelector('input:not(:disabled),select:not(:disabled),button:not(:disabled)') ?? inboxRoot.querySelector(`[data-command="${CSS.escape(key)}"]`))?.focus({ preventScroll: true });
  }
  // QT-07: chưa chọn sổ nhận thì nút "Vào sổ" của dòng khóa và nói lý do.
  function setAssignState(select) {
    const button = select.closest('.detail-actions')?.querySelector('[data-assign-trip]');
    if (!button) return;
    button.disabled = inbox.busy || !select.value;
    button.title = select.value ? '' : 'Chọn sổ nhận chuyến trước';
  }
  function setPriceValidity(input) {
    const button = input.closest('.detail-actions')?.querySelector('[data-command="price"]');
    if (!button) return;
    try { globalThis.InboxTable.parseMillions(input.value); button.disabled = inbox.busy; }
    catch { button.disabled = true; }
  }
  inboxRoot.addEventListener('click', async event => {
    const away = event.target.closest('a[href]');
    if (away) { inbox.row = away.closest('[data-detail-key]')?.dataset.detailKey ?? null; inbox.gone = ''; saveView(); return; }   // sang Sổ khách: nhớ dòng vừa mở
    if (inbox.busy) return;
    const button = event.target.closest('button');
    if (!button) return;
    if (inbox.action?.unknown && !button.matches('[data-action-write]')) return;
    if (inbox.action && !button.matches('[data-action-write],[data-action-cancel]')) return;
    if (button.hasAttribute('data-filter')) {
      Object.assign(inbox, { filter: inbox.filter === button.dataset.filter ? '' : button.dataset.filter, gone: '', row: null, reveal: null });
      paintInbox(); return;
    }
    if (button.hasAttribute('data-work-group')) {
      Object.assign(inbox, { group: button.dataset.workGroup || null, gone: '', row: null, reveal: null });
      paintInbox();
      const row = inboxRoot.querySelector('.work-detail')?.previousElementSibling;
      if (row?.getBoundingClientRect().top < 0) row.scrollIntoView({ block: 'start' });   // đang ở giữa danh sách dài: nhóm mới bắt đầu từ đầu
      return;
    }
    if (button.hasAttribute('data-close-source')) {
      if (inbox.action) return;
      const ledger = inbox.details.get(inbox.open);
      const [scope, source] = button.dataset.closeSource.split(':');
      if (!ledger || !['ps', 'trip'].includes(scope) || !/^[0-9a-f]{64}$/.test(source ?? '')) return;
      inbox.action = { id: inbox.open, title: 'Đã xem, hết báo', rowKey: scope === 'trip' ? `assignment:${source}` : `source:${source}`,
        text: `Chỉ ẩn việc này khỏi danh sách${scope === 'trip' ? '; chuyến không vào sổ' : ''}. Nợ không đổi, không ghi tiền. Dòng này trên Sheet đổi thì hiện lại. Lưu người làm trong Lịch sử.`,
        inlineText: `Chỉ ẩn việc này · ${scope === 'trip' ? 'chuyến không vào sổ, ' : ''}nợ không đổi`, path: '/api/v7/sheet/tasks/keep',
        body: { customer_id: inbox.open, expected_version: ledger.version, idempotency_key: crypto.randomUUID(), task_kind: 'source', scope, source_fingerprint: source } };
      paintInbox(); inboxRoot.querySelector('[data-action-cancel]')?.focus(); return;
    }
    if (button.hasAttribute('data-open-book')) {
      // Bấm tên sổ hay mũi tên: mở cả sổ, bấm lần nữa thì đóng. Bấm một ô: mở đúng nhóm việc của ô đó; nhóm ấy đang mở thì đóng.
      const id = Number(button.dataset.openBook), group = button.dataset.pill ? globalThis.InboxTable.groupOf[button.dataset.pill.split(':')[1]] : null;
      const close = inbox.open === id && (!group || inbox.group === group);
      Object.assign(inbox, { open: close ? null : id, group: close ? null : group, gone: '', row: null, reveal: group && !close ? {} : null });
      paintInbox();
      if (close || !group) inboxRoot.querySelector('[data-open-book="' + id + '"]')?.focus();
      if (inbox.open !== null) await loadDetail(id);
      return;
    }
    if (button.hasAttribute('data-undo-batch')) {
      if (inbox.action || !inbox.undo?.length) return;
      inbox.action = { undo: true, title: 'Hoàn tác lần vừa ghi', path: 'batch', count: inbox.undo.reduce((n, r) => n + r.keys.length, 0),
        rows: inbox.undo.map(row => ({ id: row.id, name: inboxLabel({ customer_id: row.id }), what: 'Hoàn tác phần vừa ghi', before: row.after, after: row.before, note: 'Phục hồi giá, có Lịch sử' })),
        tasks: inbox.undo.map(row => ({ kind: 'undo', path: '/api/v7/sheet/batch/undo', count: row.keys.length, done: false,
          body: { customer_id: row.id, expected_version: row.version, idempotency_key: crypto.randomUUID(), command_keys: row.keys } })) };
      paintInbox(); inboxRoot.querySelector('[data-action-cancel]')?.focus(); return;
    }
    if (button.hasAttribute('data-detail-retry')) { await loadDetail(Number(button.dataset.detailRetry), true); return; }
    if (button.hasAttribute('data-remove-trip')) { reviewRemove(Number(button.dataset.removeTrip)); return; }
    if (button.hasAttribute('data-command')) { reviewCommand(button); return; }
    if (button.hasAttribute('data-use-last')) {
      const group = [...inboxRoot.querySelectorAll('[data-group-price]')].find(node => node.dataset.groupPrice === button.dataset.useLast);
      if (!group) return;
      group.value = button.dataset.lastPrice;
      fillGroup(group);
      group.focus();
      return;
    }
    if (button.hasAttribute('data-use-booking') || button.hasAttribute('data-use-booking-group')) { useBooking(button); return; }
    if (button.hasAttribute('data-price-group')) { reviewPriceGroup(button.dataset.priceGroup); return; }
    if (button.hasAttribute('data-assign-trip')) {
      if (inbox.action) return;
      const ledger = inbox.details.get(inbox.open), source = button.dataset.assignTrip;
      // Chuyến biển chưa rõ sổ (`sheet_sync`, NEW) hoặc chuyến bộ máy giữ lại (`sheet_road`, NEEDS_BOOK, WEB-CHINH-01): cùng ô chọn sổ.
      const sea = ledger?.sheet_sync?.items?.find(r => r.source_fingerprint === source && r.sync_state === 'NEW');
      const road = sea ? null : ledger?.sheet_road?.items?.find(r => r.source_fingerprint === source && r.sync_reason === 'NEEDS_BOOK');
      const row = sea ?? road;
      const targetId = Number(inboxRoot.querySelector(`[data-trip-book="${source}"]`)?.value);
      const choice = row?.candidate_books?.find(c => c.id === targetId);
      if (!choice) return;
      const where = road ? choice.name : choice.commodity ?? choice.name;   // chuyến bộ: sổ ứng viên có thể của khách khác nhau
      button.disabled = true;
      try {
        const target = targetId === inbox.open ? ledger : await json(`/api/v7/ledger?customer=${targetId}`);
        if (!Number.isInteger(target.version)) throw Error();
        inbox.action = { id: inbox.open, title: `Đưa chuyến ${row.container} vào ${where}`, rowKey: `assignment:${source}`,
          text: 'Chỉ đưa chuyến này vào sổ được chọn, chưa có giá, nợ không đổi. Chuyến nghi trùng sẽ chờ kiểm.',
          inlineText: `Vào sổ ${where} · chưa giá, nợ không đổi`, path: road ? '/api/v7/sheet/road/assign' : '/api/v7/sheet/trips/assign',
          body: { customer_id: inbox.open, expected_version: ledger.version, idempotency_key: crypto.randomUUID(),
            target_customer_id: targetId, target_version: target.version, source_fingerprint: source } };
        paintInbox(); inboxRoot.querySelector('[data-action-cancel]')?.focus();
      } catch { inbox.notice = 'Chưa đọc được sổ đích. Thử lại trước khi đưa chuyến vào sổ.'; paintInbox(); }
      button.disabled = false; return;
    }
    if (button.hasAttribute('data-remember-trip')) {
      if (inbox.action) return;
      // TEN-MAT-HANG-01 (B4): gán tên chủ hàng của dòng cho sổ gợi ý; chuyến vào sổ ở lượt máy sau, chuyến khác mặt hàng ở lại sổ cũ.
      const ledger = inbox.details.get(inbox.open), source = button.dataset.rememberTrip;
      const row = ledger?.sheet_sync?.items?.find(r => r.source_fingerprint === source && r.suggested_books?.length);
      const targetId = Number(inboxRoot.querySelector(`[data-remember-book="${source}"]`)?.value);
      const choice = row?.suggested_books?.find(c => c.id === targetId);
      if (!choice || !Number.isInteger(choice.version) || !Number.isInteger(ledger?.version)) return;
      const name = String(row.customer_name ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
      inbox.action = { id: inbox.open, title: `Gán tên «${name}» cho sổ ${choice.name}`, rowKey: `assignment:${source}`,
        text: `Gán tên «${name}» cho sổ ${choice.name} (mặt hàng ${choice.commodity}). Chuyến tên này, mặt hàng ${choice.commodity}, sẽ tự vào sổ ${choice.name} ở lượt máy sau, chưa giá; nợ chưa đổi.`,
        inlineText: `Gán tên «${name}» cho sổ ${choice.name} (${choice.commodity}) · chuyến ${choice.commodity} tên này tự vào sổ đó ở lượt máy sau, chưa giá; nợ chưa đổi`, path: '/api/v7/admin/booking-names/remember',
        doneText: 'Đã nhớ. Máy đưa chuyến vào sổ ở lượt sau.',
        body: { customer_id: inbox.open, expected_version: ledger.version, source_fingerprint: source, target_customer_id: targetId,
          target_version: choice.version, idempotency_key: crypto.randomUUID(), name } };
      paintInbox(); inboxRoot.querySelector('[data-action-cancel]')?.focus(); return;
    }
    if (button.hasAttribute('data-save-commodity')) {
      if (inbox.action) return;
      const ledger = inbox.details.get(inbox.open);
      const commodity = inboxRoot.querySelector('[data-commodity]')?.value;
      if (!commodity || !Number.isInteger(ledger?.version)) return;
      inbox.action = { id: inbox.open, title: `Gán mặt hàng ${commodity}`, rowKey: 'commodity',
        text: `Gán mặt hàng ${commodity} cho sổ này. Nợ không đổi; không chuyển chuyến hoặc gộp sổ.`,
        inlineText: `Gán mặt hàng ${commodity} · nợ không đổi`, path: '/api/v7/customers/commodity',
        body: { customer_id: inbox.open, expected_version: ledger.version, idempotency_key: crypto.randomUUID(), commodity_name: commodity } };
      paintInbox(); inboxRoot.querySelector('[data-action-cancel]')?.focus(); return;
    }
    if (button.hasAttribute('data-save-transport')) {
      if (inbox.action) return;
      const ledger = inbox.details.get(inbox.open);
      const mode = inboxRoot.querySelector('[data-transport]')?.value;
      if (!mode || !Number.isInteger(ledger?.version)) return;
      const word = { CANG: 'Cảng', BO: 'Bộ' }[mode];
      inbox.action = { id: inbox.open, title: `Gán ${word}`, rowKey: 'transport',
        text: `Ghi sổ này đi ${word}. Nợ không đổi; không chuyển chuyến hoặc gộp sổ.`,
        inlineText: `Gán ${word} · nợ không đổi`, path: '/api/v7/customers/transport',
        body: { customer_id: inbox.open, expected_version: ledger.version, idempotency_key: crypto.randomUUID(), transport_mode: mode } };
      paintInbox(); inboxRoot.querySelector('[data-action-cancel]')?.focus(); return;
    }
    if (button.hasAttribute('data-keep-trip')) {
      if (inbox.action) return;
      const ledger = inbox.details.get(inbox.open);
      const row = globalThis.InboxTable.goneTrips(ledger).find(r => r.trip_id === Number(button.dataset.keepTrip));
      if (!row?.source_fingerprint) return;
      inbox.action = { id: inbox.open, title: 'Giữ chuyến',
        text: 'Giữ số liệu web, nợ không đổi. Lưu người làm trong Lịch sử. Dòng Sheet liên quan đổi thì hỏi lại.',
        inlineText: 'Giữ số liệu web · nợ không đổi', rowKey: `removed:${row.trip_id}`,
        path: '/api/v7/sheet/tasks/keep', body: { customer_id: inbox.open, expected_version: ledger.version,
          idempotency_key: crypto.randomUUID(), task_kind: 'removed', target_kind: 'trip', target_id: row.trip_id, source_fingerprint: row.source_fingerprint } };
      paintInbox(); inboxRoot.querySelector('[data-action-cancel]')?.focus(); return;
    }
    if (button.hasAttribute('data-action-cancel')) { dropAction(); loadInbox(); return; }
    if (button.hasAttribute('data-action-write')) { await writeAction(); return; }
    if (event.target.closest('[data-inbox-retry]')) { loadInbox(); return; }
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || inbox.busy) return;
    if (!inbox.action || inbox.action.unknown) return;
    dropAction();
  });

  // Có bản gần nhất của tab thì vẽ ngay, rồi đọc lại như thường: lần vào trang không còn phải ngồi đợi.
  function showSnapshot(saved) {
    if (!saved?.inbox || !saved.dashboard || !Array.isArray(saved.unsorted) || !Array.isArray(saved.customers)) return;
    try {
      Object.assign(inbox, { data: saved.inbox, stale: true });
      dashboard = saved.dashboard;
      unsorted = saved.unsorted;
      currentCustomers = saved.customers;
      firstLoadDone = true;
      globalThis.AppNav?.setCustomers(saved.customers);
      paintInbox();
    } catch {
      // Bản lưu từ phiên bản web cũ không vẽ được: quay về đợi tải như thường.
      Object.assign(inbox, { data: undefined, stale: false });
      dashboard = null; unsorted = null; currentCustomers = []; firstLoadDone = false; paintedHtml = null;
      inboxRoot.replaceChildren();
    }
  }
  readView();
  showSnapshot(globalThis.AppNav?.readTodoSnapshot());
  load();
  loadInbox();
  const refresh = () => { if (document.activeElement?.id === 'customer-search') return; load(); loadInbox(); track(sheetRefresh?.load()); };
  document.querySelector('#error').addEventListener('click', event => { if (event.target.closest('[data-retry]')) load(); });
  const button = document.querySelector('#refresh-data');
  if (globalThis.SheetRefresh) {
    sheetRefresh = globalThis.SheetRefresh.create({ node: document.querySelector('#updated-at'), button, onDone: () => { load(); loadInbox(); } });
    sheetRefresh.load();
  }
  button?.addEventListener('click', () => { load(); loadInbox(); sheetRefresh?.trigger(); });
  setInterval(() => { if (!document.hidden) refresh(); }, 60_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
