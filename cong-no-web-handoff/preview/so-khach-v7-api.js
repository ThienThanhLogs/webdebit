/* Client V7: server giữ số dư và phân bổ; key giữ nguyên khi chưa rõ kết quả. */
(() => {
  'use strict';
  // CHO-GHI-01: việc ghi/đọc sổ đang chạy trên trang (hàng đợi ghi nền, lệnh thường, chuỗi giá, đọc lại sổ, lệnh các phần
  // gửi thẳng). Chỉ đếm, không đổi luồng: test trình duyệt chờ idle() — mọi lệnh đã có phản hồi và sổ đã đọc lại — thay vì
  // chờ chữ trên màn hay hẹn giờ. Lệnh kẹt vì mất mạng không còn chạy nên không giữ idle() chờ mãi.
  // Tính cả ba lượt đọc phụ mà về muộn thì vẽ lại sổ: danh mục phụ phí, trạng thái giá, ảnh chứng từ.
  // Đọc phụ của sổ (sổ bên kia, danh mục, debit note): mất mạng hay thân hỏng thành câu tiếng
  // Việt thay cho "Failed to fetch" của trình duyệt (cong-no-net.js, audit giao diện 23/11/2026 F3). Lệnh ghi giữ đường riêng.
  const net = () => globalThis.CongNoNet ?? (typeof require === 'function' ? require('./cong-no-net.js') : null);
  const work = new Set();
  const track = promise => {
    work.add(promise);
    const drop = () => { work.delete(promise); };
    promise.then(drop, drop);
    return promise;
  };
  // Việc xong có thể mở việc khác ngay (lệnh chờ hàng đợi xong rồi mới gửi): hỏi lại tới khi trống thật.
  const idle = async () => { while (work.size) await Promise.allSettled([...work]); };
  const routes = {
    paste: ['/api/v7/trips/paste', ['debt_month', 'trips']],
    price: ['/api/v7/trips/price', ['trip_id', 'unit_price_vnd', 'other_fee_vnd']],
    monthAdjust: ['/api/v7/months/adjust', ['debt_month', 'amount_vnd', 'note']],
    monthAdjustDelete: ['/api/v7/months/adjust/delete', ['adjustment_id']],
    monthAdjustEdit: ['/api/v7/months/adjust/edit', ['adjustment_id', 'amount_vnd', 'note']],   // SUA-DC-THANG-01
    receipt: ['/api/v7/receipts', ['date', 'method', 'amount_vnd', 'reference']],
    receiptMeta: ['/api/v7/receipts/meta', ['pid', 'date', 'method', 'reference', 'amount_vnd']],   // SUA-PHIEU-01: ô không gửi thì giữ nguyên
    receiptVoid: ['/api/v7/receipts/void', ['pid', 'reason']],
    // CHUNG-TU-01: ảnh chứng từ gắn phiếu đã ghi; ảnh gửi base64, không đổi số tiền.
    imageAttach: ['/api/v7/receipts/images', ['pid', 'content_type', 'data_base64']],
    imageRemove: ['/api/v7/receipts/images/remove', ['image_id', 'reason']],
    tripReview: ['/api/v7/trips/review', ['trip_id', 'decision', 'reason']],
    // NHAP-SHEET-01: sửa một ô / xóa hẳn, ở mọi tháng; value luôn là chuỗi.
    tripInfo: ['/api/v7/trips/info', ['trip_id', 'field', 'value']],
    tripDelete: ['/api/v7/trips/delete', ['trip_id']],
    tripDomestic: ['/api/v7/trips/domestic', ['trip_id', 'domestic_vnd']],   // COT-CUOC-TAU-01: cước nội địa, không tính nợ
    legacyEdit: ['/api/v7/legacy/edit', ['legacy_row_id', 'field', 'value']],
    legacyDelete: ['/api/v7/legacy/delete', ['legacy_row_id']],
    cellNote: ['/api/v7/trips/note', ['target', 'field', 'note']],   // GHI-CHU-CHUYEN-01: ghi chú một ô của chuyến hoặc dòng sổ gốc, không tính nợ; rỗng là bỏ
    rowVat: ['/api/v7/trips/vat', ['target', 'skip']],   // VAT-MOT-CHUYEN-01: bỏ hay tính lại VAT của riêng một chuyến hoặc dòng sổ gốc
    // NUT-XOA-DONG-02: xóa nhiều dòng (chuyến, dòng sổ gốc, điều chỉnh cả tháng) trong một lệnh, tất cả hoặc không dòng nào.
    rowsDelete: ['/api/v7/rows/delete', ['rows']],
    // PHU-PHI-01: khoản phụ phí theo chuyến ({trip_id}) hoặc dòng sổ gốc ({legacy_row_id}).
    feeAdd: ['/api/v7/trips/fees/add', ['targets', 'fee_type_id', 'amount_vnd', 'note']],
    feeSet: ['/api/v7/trips/fees/set', ['target', 'fee_type_id', 'amount_vnd']],
    feeReplace: ['/api/v7/trips/fees/replace', ['fee_line_id', 'fee_type_id', 'amount_vnd', 'note']],
    feeVoid: ['/api/v7/trips/fees/void-many', ['fee_line_ids']],   // XOA-PHI-MOT-LENH-01: một hay nhiều khoản đều một lệnh
    bookVat: ['/api/v7/books/vat', ['settings', 'confirm_typed']],   // VAT-SO-03
    bookFeeColumns: ['/api/v7/books/fee-columns', ['fee_type_ids']],     // COT-PHU-PHI-03: cột riêng của sổ
  };
  // Danh mục loại phụ phí và bộ cột phụ phí dùng chung mọi sổ: không gắn khách, không version sổ. Bộ cột (COT-PHU-PHI-02) mang
  // bộ người gửi đang thấy; máy chủ có bộ khác thì từ chối FEE_COLUMNS_CHANGED.
  const catalogRoutes = {
    feeTypeAdd: ['/api/v7/fee-types', ['name', 'kind']],
    feeTypeUpdate: ['/api/v7/fee-types/update', ['command', 'fee_type_id', 'name', 'kind', 'active']],
    feeColumns: ['/api/v7/fee-columns', ['expected_fee_type_ids', 'fee_type_ids']],
  };
  // Cấn trừ hai sổ (CT-2SO): một lệnh ghi cả hai sổ, cần version của cả hai. 'target' = sổ đang mở là sổ nhận.
  const offsetRoutes = {
    offset: ['/api/v7/offsets', ['source_customer_id', 'source_version', 'date', 'amount_vnd', 'reference'], 'target'],
    offsetVoid: ['/api/v7/offsets/void', ['other_version', 'offset_pair_id', 'reason'], 'self'],
    offsetDate: ['/api/v7/offsets/date', ['other_version', 'offset_pair_id', 'date'], 'self'],
  };
  const idFields = ['source_customer_id', 'source_version', 'other_version', 'offset_pair_id'];
  const stale = 'Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.', staleUnread = 'Sổ vừa thay đổi mà chưa đọc được sổ mới. Đọc được rồi thực hiện lại.';
  const busyText = 'Đang ghi các giá vừa dán. Chờ xong rồi làm tiếp.';
  const unclearText = 'Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.';
  const savingText = 'Thao tác trước còn đang lưu. Chờ xong rồi bấm lại.';
  const unknown = 'Chưa rõ lệnh đã lưu. Thử lại bằng cùng yêu cầu.';
  const sent = 'Đã gửi, chờ kết quả.';   // Esc ở ô mà lệnh đã đi: không rút lại được
  // HANG-DOI-GIU-SO-01: máy chủ hết chỗ chạy (DB_BUSY) thì tự gửi lại đúng lệnh đó sau từng ấy mili giây; hết lượt thì dừng ở Thử lại.
  // Máy chủ đã tự chờ chỗ 10 giây mỗi lượt (v7_psql.py) nên không cần nhiều lượt.
  const busyWaits = [1000, 3000];
  const stillUnsure = 'Chưa rõ lệnh trước đã lưu chưa. Chờ vài giây rồi bấm Thử lại.';
  const stillBusy = 'Sổ đang bận, lệnh chưa ghi xong. Chờ vài giây rồi bấm Thử lại.';
  const heldText = ['Lệnh vừa bấm chưa ghi vì sổ vừa đổi. Xem lại số mới rồi bấm lại.', 'Lệnh vừa bấm chưa ghi: sổ vừa đổi mà chưa đọc được sổ mới. Đọc được rồi bấm lại.'];
  const heldSeries = ['Các số vừa dán chưa ghi vì sổ vừa đổi. Dán lại để xem theo số mới.', 'Các số vừa dán chưa ghi: sổ vừa đổi mà chưa đọc được sổ mới. Đọc được rồi dán lại.'];   // [1]: số của người kia chưa đọc về
  // Lý do trong câu "Chưa lưu …" của lệnh bị cửa whenReady trả lại. Câu còn đó sau khi lệnh trước đã xong, nên nói lúc bấm, không nói "đang".
  const tooEarly = 'bấm lúc thao tác trước chưa xong. Xong thì đổi lại ngày.';
  const pastedTooEarly = 'bấm Ghi lúc thao tác trước chưa xong. Xong thì dán lại.';
  const pastedStale = 'sổ vừa đổi. Dán lại để xem theo số mới.';
  const tripFields = ['date', 'booking', 'container', 'carrier', 'shipper', 'from', 'to', 'note', 'src', 'unitPriceVnd', 'otherFeeVnd'];
  const customerNames = new Map();
  const customerRows = new Map();   // DEBIT-NOTE-02: tên, mặt hàng, phương thức để điền sẵn debit note

  // Danh sách khách tải sau sổ: vẽ lại qua renderer để tên khách vào đúng tiêu đề, không chép đè DOM.
  let redraw = null;
  // Nút "Đổi khách" ở đầu sổ: mở danh sách khách và đặt con trỏ vào ô tìm.
  let showCustomers = () => document.querySelector('#customer-search')?.focus();
  const realCopyText = 'Dữ liệu thật · bản sao cô lập, chưa phải prod';

  const F = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');
  // MH-01: fold hạ chữ thường, bỏ dấu, gộp ký tự lạ thành khoảng trắng — gõ "sau rieng bo" khớp "Sầu riêng · bộ".
  const { customerRank, commodityText, customerLabel, customerLabels } = F;
  const unclassified = F.UNSORTED;
  const groupLabel = row => commodityText(row.commodity, row.transport_mode);

  // Nhóm theo mặt hàng + phương thức, nhóm xếp theo tên, "Chưa phân loại" cuối; trong nhóm giữ thứ tự server.
  // Đang gõ thì khách khớp nhất đứng đầu (customerRank): nhóm có khách khớp nhất lên trước, trong nhóm cũng vậy.
  // found theo đúng thứ tự hiển thị để Enter mở dòng đầu tiên người dùng thấy.
  function groupCustomers(customers, query = '') {
    const typed = Boolean(query.trim());
    const ranks = new Map();
    const groups = new Map();
    for (const row of customers) {
      const label = groupLabel(row);
      if (typed) {
        const rank = customerRank(query, [row.name, row.display_name, customerLabel(row), ...(row.aliases ?? [])], label);
        if (rank === null) continue;
        ranks.set(row, rank);
      }
      if (!groups.has(label)) groups.set(label, { label, rows: [] });
      groups.get(label).rows.push(row);
    }
    const byRank = (a, b) => (ranks.get(a) ?? 0) - (ranks.get(b) ?? 0);
    if (typed) for (const group of groups.values()) group.rows.sort(byRank);
    const ordered = [...groups.values()].sort((a, b) => (typed && byRank(a.rows[0], b.rows[0]))
      || (a.label === unclassified) - (b.label === unclassified) || a.label.localeCompare(b.label, 'vi'));
    // Chưa khách nào có mặt hàng (DB chưa gán): danh sách phẳng như cũ, không hiện một nhóm "Chưa phân loại" thừa.
    return { groups: ordered, found: ordered.flatMap(group => group.rows),
      labelled: customers.some(row => row.commodity) };
  }

  // SK-N7 (audit Sổ khách 25/11/2026): dòng nằm dưới tiêu đề nhóm bỏ phần mặt hàng cho gọn, nhưng cùng một tên ở hai nhóm
  // ("X" dưới Bán cước và dưới Chuối) thì hai dòng giống hệt, không biết là một sổ hay hai. Tên rút gọn trùng thì giữ nhãn đủ
  // "X · Chuối". Trả Map String(id) → chữ hiện trong danh sách (không gồm đuôi "(chưa có số dư đầu)").
  function listLabels(customers) {
    const names = customerLabels(customers);
    const labelled = customers.some(row => row.commodity);
    const short = row => (labelled ? names.get(String(row.id)).replace(` · ${groupLabel(row)}`, '') : names.get(String(row.id)));
    const counts = new Map();
    for (const row of customers) counts.set(short(row), (counts.get(short(row)) ?? 0) + 1);
    return new Map(customers.map(row => [String(row.id), counts.get(short(row)) > 1 ? names.get(String(row.id)) : short(row)]));
  }

  // SK-N7: "Gần đây" ở đầu danh sách — khách vừa mở, mới nhất trước, bỏ khách đang mở và id không còn trong danh sách.
  const RECENT_KEY = 'webdebit.recentCustomers.v1';
  const RECENT_SHOWN = 5;
  function recentRows(customers, ids, currentId) {
    const byId = new Map(customers.map(row => [String(row.id), row]));
    return [...new Set(ids.map(String))].filter(id => id !== String(currentId) && byId.has(id)).slice(0, RECENT_SHOWN).map(id => byId.get(id));
  }
  const readRecent = () => {
    try {
      const saved = JSON.parse(globalThis.localStorage?.getItem(RECENT_KEY) ?? '[]');
      return Array.isArray(saved) ? saved.filter(id => Number.isSafeInteger(id)) : [];
    } catch { return []; }   // chế độ riêng tư hoặc dữ liệu hỏng: coi như chưa có khách gần đây
  };
  function noteRecent(id) {
    try { globalThis.localStorage?.setItem(RECENT_KEY, JSON.stringify([id, ...readRecent().filter(other => other !== id)].slice(0, 10))); } catch { /* không lưu được thì thôi */ }
  }

  async function loadCustomers(fetcher = fetch) {
    const search = document.querySelector('#customer-search');
    const list = document.querySelector('#customer-list');
    if (!search || !list) return;
    try {
      // Một lần đọc chung cả trang (menu, presence, sổ); test truyền fetcher riêng thì đọc thẳng như trước.
      const data = fetcher === fetch && globalThis.CongNoNet ? await CongNoNet.customers() : await (async () => {
        const response = await fetcher('/api/v7/customers', { cache: 'no-store' });
        if (!response.ok) throw Error();
        return response.json();
      })();
      const customers = data.customers ?? [];
      // Show the real-copy/demo banner already on the picker page, before any ledger opens.
      const banner = document.querySelector('#demo-banner');
      if (banner && (data.real_copy === true || data.demo === true)) {
        if (data.real_copy === true) banner.textContent = realCopyText;
        banner.hidden = false;
      }
      customerNames.clear();
      customerRows.clear();
      for (const [id, label] of customerLabels(customers)) customerNames.set(id, label);
      for (const row of customers) customerRows.set(row.id, row);
      // Plain links, not a <select>: the embedded app browser does not open native select popups.
      const current = new URLSearchParams(location.search).get('customer');
      const href = row => `/so-khach-v7-live.html?customer=${encodeURIComponent(row.id)}`;
      const labels = listLabels(customers);
      if (customerRows.has(Number(current))) noteRecent(Number(current));
      let listAll = !current;
      const makeLink = (row, text) => {
        const link = document.createElement('a');
        link.href = href(row);
        link.textContent = row.status === 'active' ? text : `${text} (chưa có số dư đầu)`;
        if (String(row.id) === current) link.setAttribute('aria-current', 'page');
        return link;
      };
      const makeHead = text => {
        const head = document.createElement('div');
        head.className = 'customer-group';
        head.textContent = text;
        return head;
      };
      // SK-N6: một dòng được tô tại một lúc (is-active) — con trỏ ở lại ô tìm nên gõ tiếp được; ↓ ↑ dời dòng, Enter mở dòng tô.
      const links = () => [...list.querySelectorAll('a')];
      const setActive = link => {
        for (const other of list.querySelectorAll('a.is-active')) other.classList.remove('is-active');
        if (!link) return;
        link.classList.add('is-active');
        link.scrollIntoView?.({ block: 'nearest' });
      };
      // TIM-CONT-01: gõ chuỗi có chữ số thì thêm khối "Số cont" dưới các khách khớp (tim-cont.js, dùng chung với menu).
      let cont = null;
      const findCont = globalThis.TimCont ? globalThis.TimCont.searcher(state => { cont = state; render(); }) : () => {};
      const render = () => {
        const query = search.value.trim();
        const grouped = groupCustomers(customers, query);
        const { found } = grouped;
        // Before typing, list everyone only when no customer is open yet or the search box is in use.
        // Trang chọn khách (chưa mở sổ) đủ chỗ nên hiện mọi sổ; hộp đổi khách nhỏ chỉ hiện 50 dòng đầu.
        const shown = new Set(query || listAll ? (current ? found.slice(0, 50) : found) : []);
        const items = [];
        // SK-N7: chưa gõ thì năm khách mở gần nhất ở đầu (nhãn đủ mặt hàng, vì nằm ngoài nhóm).
        if (!query && listAll) {
          const recent = recentRows(customers, readRecent(), current);
          if (recent.length) items.push(makeHead('Gần đây'), ...recent.map(row => makeLink(row, customerNames.get(String(row.id)))));
        }
        for (const group of grouped.groups) {
          const rows = group.rows.filter(row => shown.has(row));
          if (!rows.length) continue;
          if (grouped.labelled) items.push(makeHead(`${group.label} (${group.rows.length})`));
          // Dòng đã nằm dưới nhóm mặt hàng: bỏ phần mặt hàng lặp lại (listLabels giữ lại khi tên trùng ở nhóm khác).
          for (const row of rows) items.push(makeLink(row, labels.get(String(row.id))));
        }
        list.replaceChildren(...items);
        if (cont?.query === query) list.insertAdjacentHTML('beforeend', globalThis.TimCont.html(cont, customerNames, 'customer-group'));
        // Có gõ thì dòng đầu là dòng Enter sẽ mở; chưa gõ thì chưa dòng nào được tô.
        setActive(query ? links()[0] : null);
        const conts = cont?.query === query ? globalThis.TimCont.countText(cont) : '';
        document.querySelector('#customer-count').textContent = query && !found.length
          ? (conts ? (cont.loading ? 'Không có khách khớp, đang tìm số cont' : `Tìm thấy ${conts}`) : 'Không tìm thấy khách')
          : query || listAll
            ? `${found.length} khách${found.length > shown.size ? ` · hiện ${shown.size}, gõ thêm để lọc` : ''}${conts && !cont.loading ? ` · ${conts}` : ''}`
            : `${customers.length} khách · gõ tên để đổi khách`;
      };
      search.addEventListener('input', () => { findCont(search.value); render(); });
      search.addEventListener('focus', () => { listAll = true; render(); });
      showCustomers = () => { listAll = true; render(); search.focus(); };
      const inPopover = () => document.querySelector('#customer-picker')?.hasAttribute('popover');
      search.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const all = links(), at = all.findIndex(link => link.classList.contains('is-active'));
          setActive(all[at < 0 ? 0 : Math.min(all.length - 1, Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1)))]);
        } else if (event.key === 'Enter' && !event.isComposing) {
          const target = list.querySelector('a.is-active');
          if (target) target.click();
        } else if (event.key === 'Escape' && !inPopover() && search.value) {   // trong hộp đổi khách, Esc đóng hộp (trình duyệt lo)
          search.value = '';
          render();
        }
      });
      // Tab hay chuột tới một dòng thì dòng đó thành dòng tô duy nhất (hết cảnh hai dòng cùng tô); ↓ ↑ khi đang ở dòng thì dời tiêu điểm.
      list.addEventListener('focusin', event => { const link = event.target.closest?.('a'); if (link) setActive(link); });
      list.addEventListener('mousemove', event => { const link = event.target.closest?.('a'); if (link && !link.classList.contains('is-active')) setActive(link); });
      list.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !inPopover()) { search.focus(); return; }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        const all = links(), next = all[all.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1)];
        if (next) next.focus(); else if (event.key === 'ArrowUp') search.focus();
      });
      render();
      redraw?.();
    } catch {
      document.querySelector('#customer-count').textContent = 'Không tải được danh sách khách';
    }
  }
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => { loadCustomers(); });

  // onRedraw: trang vẽ lại từ bản đang có mà giữ ô đang gõ; thiếu thì vẽ lại bằng onSnapshot.
  // NHAP-NHANH-01: onPatched nhận bản sổ đã vá (ô vừa gõ) hay bản đọc lại trong lúc hàng đợi ghi nền chạy — trang vẽ khi rảnh,
  // không thay #app lúc đang gõ; thiếu thì vẽ bằng onSnapshot. onSaving: hàng đợi bắt đầu/xong (dòng "Đang lưu…" đầu sổ).
  // asking (HANG-DOI-GIU-SO-01 (6)): dòng hỏi đang gửi lệnh; onSnapshot nhận lại nó để đóng, và trả true khi hoãn vẽ vì có ô đang gõ dở.
  function create({ customerId, fetcher = fetch, key = () => crypto.randomUUID(), onSnapshot = () => {}, onRedraw = null, onNotice = () => {}, asking = () => null,
    onPatched = null, onSaving = () => {}, onUnchanged = () => {}, isBusy = () => false, pause = ms => new Promise(done => { setTimeout(done, ms); }) }) {
    let snapshot = null;
    let pending = null;
    let outcome = null;
    // NHAP-NHANH-01: hàng đợi ghi nền { items, index, version }; items[index..] là lệnh chưa ghi xong, bản sổ hiện ra luôn vá
    // thêm các lệnh đó để lần đọc lại xen vào không làm ô vừa gõ nháy về số cũ.
    let queue = null, queueRun = null;
    let series = null, running = null, inflight = null;   // chuỗi giá đã dán, vòng đang ghi chuỗi đó, lệnh thường đang gửi (bên dưới)
    let lane = null, cells = null; const waiters = [];   // NHAP-LIEU-01: lượt ô của lõi đang giữ kênh {to, done}, móc của lõi, lượt đang đợi kênh
    // Đếm từ lúc mở trang, để lệnh chờ hàng đợi biết sổ còn là sổ người dùng đã đồng ý không. refusals: lệnh ghi nền bị từ chối; strays: người khác đã đổi sổ. unpainted: version có số của họ chưa vẽ (0: không có).
    let refusals = 0, strays = 0, unpainted = 0;
    // confirmed: bản máy chủ gửi lần cuối cộng các ô máy chủ đã nhận sau đó, không có ô còn chờ; `version` là của đúng nội dung đó
    // (saveCell). Hàng đợi dừng thì màn về bản này ngay: bản đang hiện còn mang số máy chủ không nhận, lệnh giá sau đó gửi kèm phụ phí
    // sẽ ghi luôn số đó. Không chặn lệnh sau, kể cả lúc sổ đang đọc lại: ô bị chặn vẫn mở và giữ số, người gõ xuống cột mà không nhìn
    // sẽ gõ dính số kế tiếp vào (300.000 rồi 400.000 thành 300.000.400.000).
    let confirmed = null; const unread = () => confirmed?.version < unpainted;
    // Ô vừa lưu. Lệnh gửi từ đúng bản này thì sổ lên `version` chỉ vì ô đó; không vá được hay lệch bản thì giữ version cũ, lệnh gửi từ
    // bản này về sau bị máy chủ từ chối chứ không ghi đè điều chưa thấy. Bản đang giữ đã mới bằng hoặc hơn `version` (Thử lại một ô đã lưu từ
    // trước) thì đã có ô đó, và có thể có số người khác ghi sau: không vá.
    const saveCell = (item, sentFrom, version) => {
      if (confirmed.version >= version) return;
      const next = item.patch?.(confirmed);
      if (next) confirmed = { ...next, version: Number.isSafeInteger(version) && next.version === sentFrom ? version : next.version };
    };
    const backToConfirmed = () => { snapshot = overlay(confirmed); (onPatched ?? onSnapshot)(snapshot); };
    // Chữ của chuyến hay dòng sổ gốc mà lệnh sửa, để so hai bản sổ; null khi không thấy dòng hoặc lệnh không chỉ đúng một dòng.
    const rowText = (data, { target, ...fields }) => {
      const { trip_id: trip, legacy_row_id: legacy } = target ?? fields;
      const row = (trip != null ? data.trips : legacy != null ? data.legacy_rows : null)?.find(item => String(item.id) === String(trip ?? legacy));
      return row ? JSON.stringify(row) : null;
    };
    // Các dòng người khác vừa đổi mà màn chưa vẽ (hoãn vì có ô đang gõ dở): quick() từ chối ô của dòng đó. Màn vẽ xong thì bỏ (shown).
    const unseen = new Set();
    const rowKey = ({ target, ...fields }) => {
      const { trip_id: trip, legacy_row_id: legacy, pid } = target ?? fields;
      return trip != null ? `trip:${trip}` : legacy != null ? `legacy:${legacy}` : pid != null ? `pid:${pid}` : null;
    };
    // Số của đúng ô mà một lệnh sửa ô chuyến hay dòng sổ gốc nhắm tới; undefined khi lệnh không phải loại đó hoặc không thấy dòng.
    const cellNow = (data, { trip_id: trip, legacy_row_id: legacy, field }) => {
      const row = field === undefined ? null : trip != null ? data.trips?.find(item => String(item.id) === String(trip)) : data.legacy_rows?.find(item => String(item.id) === String(legacy))?.current;
      return row ? row[field] ?? null : undefined;
    };
    const noteUnseen = (before, now) => {
      for (const [list, id] of [['trips', row => ({ trip_id: row.id })], ['legacy_rows', row => ({ legacy_row_id: row.id })], ['receipts', row => ({ pid: row.pid })]]) {
        const same = new Set((now[list] ?? []).map(row => JSON.stringify(row)));
        for (const row of before[list] ?? []) if (!same.has(JSON.stringify(row))) unseen.add(rowKey(id(row)));
      }
    };
    // Lệnh giá mang cả đơn giá lẫn phụ phí của chuyến, người gõ chỉ đổi một. Gõ lúc lệnh khác còn đang ghi (blocked) thì số đi kèm có thể
    // đã cũ khi tới lượt: khoản phụ phí vừa thêm sẽ bị xóa (GIA-DON-VI-01). Trả hàm lấy số đi kèm từ một bản sổ.
    const tripIn = (data, id) => data.trips?.find(row => String(row.id) === String(id));
    const carriedBy = (path, intent) => {
      const row = path === routes.price[0] ? tripIn(snapshot, intent.trip_id) : null;
      const names = row ? ['other_fee_vnd', 'unit_price_vnd'].filter(name => String(row[name] ?? '') === String(intent[name] ?? '')) : [];
      if (!names.length) return null;
      return data => { const now = tripIn(data, intent.trip_id); return now ? Object.fromEntries(names.map(name => [name, now[name] ?? null])) : {}; };
    };
    // Đúng ô nào, bất kể ô đi lối nào (gõ, dán, chuyển tháng); `label` không đủ: hai chuyến cùng số container, hai phiếu cùng số tiền.
    const cellOf = ({ path, intent }) => JSON.stringify([path, intent.pid, intent.trip_id, intent.legacy_row_id, intent.target, intent.fee_type_id, intent.fee_line_ids, intent.rows,
      intent.field, ['date', 'method', 'reference'].filter(name => Object.hasOwn(intent, name)), intent.fee_line_id, intent.lenh]);   // lenh: khoản cộng thêm của lõi, mỗi lần một mục
    // HANG-DOI-GIU-SO-01 (1): các ô chưa lưu được, giữ qua mọi lệnh sau tới khi chính ô đó lưu được hoặc người dùng bấm ×. Mỗi ô một mục
    // { cell, name, why, at: số thứ tự lần gõ hay bấm }; why null: ô gõ sau một ô bị từ chối nên bị bỏ theo. Lượt dán dừng giữa chừng là một câu { text, rest: các ô còn lại }.
    let unsaved = [];
    const NAMED = 3;   // nêu tên từng ấy ô, còn lại đếm
    const listed = names => names.slice(0, NAMED).join(', ') + (names.length > NAMED ? ` và ${names.length - NAMED} ô khác` : '');
    const told = () => {
      const items = unsaved.filter(item => item.cell), dropped = items.filter(item => item.why === null).map(item => item.name);
      return [...unsaved.filter(item => !item.cell).map(item => item.text),
        ...[...new Set(items.map(item => item.why))].filter(why => why !== null).map(why => `Chưa lưu ${listed(items.filter(item => item.why === why).map(item => item.name))}: ${why === stale && unread() ? staleUnread : why}`),
        dropped.length ? `Chưa lưu ${listed(dropped)}: nhập lại ${dropped.length > 1 ? 'các ô' : 'ô'} đó.` : ''].filter(Boolean).join(' ');
    };
    // Tên ô kèm số tiền vừa gõ: màn đã về số cũ nên câu này là chỗ duy nhất còn số đó.
    const nameOf = ({ path, label, intent }) => {
      const field = { [routes.price[0]]: 'unit_price_vnd', [routes.feeSet[0]]: 'amount_vnd', [routes.feeAdd[0]]: 'amount_vnd', [routes.feeReplace[0]]: 'amount_vnd', [routes.tripDomestic[0]]: 'domestic_vnd', ...(intent.field?.endsWith('_vnd') && intent.value ? { [routes.legacyEdit[0]]: 'value' } : {}) }[path];
      return `${label || 'ô vừa sửa'}${field && intent[field] != null ? ` (${F.money(BigInt(intent[field]), { unit: true })})` : ''}`;
    };
    // refused: ô bị máy chủ từ chối, kèm lý do (null: không có); dropped: các ô bị bỏ theo.
    // Ô đã có số bấm sau trong danh sách thì số bấm trước, dù bị từ chối hay bị bỏ, không thay nó. Mục không có `at` (lostCell) là số vừa gõ: mới nhất.
    const notSaved = (refused, dropped, why) => {
      const fresh = [...refused ? [[refused, why]] : [], ...dropped.map(item => [item, null])]
        .map(([item, reason]) => ({ cell: cellOf(item), name: nameOf(item), why: reason, at: item.at ?? ++acts, lenh: item.lenh }))
        .filter(item => !unsaved.some(old => old.cell === item.cell && old.at > item.at));
      unsaved = [...unsaved.filter(old => !fresh.some(item => item.cell === old.cell)), ...fresh];
    };
    // Lệnh chờ ở cửa (whenReady) tới lượt thì bị trả lại. Trong lúc nó chờ mà người dùng đã gõ lại đúng ô đó thì số gõ sau mới là số cần nhớ,
    // và ô đó tự báo kết quả của nó: không ghi số cũ đè lên. acts: số thứ tự mỗi lần gõ hay bấm (`at` của lệnh); typedAt: lần gõ gần nhất của từng ô.
    const typedAt = new Map();
    let acts = 0;
    const waiter = at => (item, why) => { if ((typedAt.get(cellOf(item)) ?? 0) <= at) notSaved({ ...item, at }, [], why); };
    // Các ô mà một lệnh vừa lưu đã nhận số. Thêm hay sửa khoản ở khung phụ phí là ghi cùng chuyến, cùng loại phí với ô cột phí riêng.
    const cellsOf = ({ path, intent }) => {
      const fee = target => cellOf({ path: routes.feeSet[0], intent: { target, fee_type_id: Number(intent.fee_type_id) } });
      const holds = row => row.fee_lines?.some(line => String(line.id) === String(intent.fee_line_id));
      const owner = () => {
        const trip = confirmed?.trips?.find(holds), legacy = trip ? null : confirmed?.legacy_rows?.find(holds);
        return trip ? [{ trip_id: Number(trip.id) }] : legacy ? [{ legacy_row_id: Number(legacy.id) }] : [];
      };
      return [cellOf({ path, intent }), ...(path === routes.feeAdd[0] ? intent.targets : path === routes.feeReplace[0] ? owner() : []).map(fee)];
    };
    // Lệnh bấm trước mà lưu xong sau thì không xóa câu của số bấm sau ở cùng ô: số trong sổ là số cũ, số sau vẫn chưa lưu.
    const savedNow = command => {
      const cells = cellsOf(command), at = command.at ?? Infinity;
      unsaved = unsaved.filter(item => !cells.includes(item.cell) || (item.at ?? 0) > at).map(item => (item.rest ? { ...item, rest: item.rest.filter(cell => !cells.includes(cell)) } : item))
        .filter(item => !item.rest || item.rest.length);
    };
    let coreWait = () => [], coreRun = () => undefined, coreDate = () => false;   // coreDate: lượt của lõi đang giữ một lệnh đổi ngày, cửa dưới không đứng chờ sau nó. Việc của lõi nhập liệu (loi-gui) vào cùng danh sách; coreRun: lượt dán của lõi. mục: { path, intent, label, at, lenh }. lost không nêu why là "sổ vừa thay đổi".
    const retold = change => { const before = told(); change(); if (told() !== before) onNotice(told()); };
    const loi = { lenhKhac: () => !!running || !!series || !!coreRun() || (!!pending && !pending.item && !pending.cell), stamp: () => ++acts, wait: (list, run, date) => { coreWait = list; coreRun = run; coreDate = date; }, data: () => confirmed, saved: muc => retold(() => savedNow(muc)), lost: (refused, dropped, why = stale) => retold(() => notSaved(refused, dropped, why)), answered: ids => retold(() => { unsaved = unsaved.filter(item => !ids.includes(item.lenh)); }) };
    const queueActive = () => !!queueRun && outcome?.status !== 'unknown';
    const laneActive = () => !!lane && (!!inflight || !pending);   // lượt ô của lõi đang gửi bình thường là "đang lưu", không phải "chưa rõ"
    // Lệnh không thuộc hàng đợi (phiếu thu, điều chỉnh, chuỗi giá đã dán…) đang gửi hay chưa rõ kết quả: ô gõ lúc này xếp hàng chờ sau nó.
    const blocked = () => !!lane || !!series || !!running || !!inflight || (!!pending && !pending.item);
    // Chính lệnh đó: ghi xong thì mang `to`, phiên bản nó đưa sổ tới. Ô chờ nhớ lệnh nó đứng sau (behind).
    const blocker = () => series ?? lane ?? (pending?.item ? null : pending?.run ?? pending);
    // Có lệnh chưa rõ kết quả và không gì đang gửi: mọi thứ đứng chờ người dùng bấm Thử lại.
    const unclear = () => (!!pending || !!series) && !inflight && !running && !queueRun;
    const overlay = data => { const next = queue ? queue.items.slice(queue.index).reduce((acc, item) => item.patch?.(acc) ?? acc, data) : data; return cells ? cells.patch(next) : next; };
    // MO-SO-NHANH-01: so-khach-v7-prefetch.js đã GET sổ của ?customer= lúc trang mở; lần đọc đầu lấy phản hồi đó (một lần, đúng mã khách). Lỗi hay đổi khách thì fetch như thường.
    const prefetched = () => {
      const early = typeof window !== 'undefined' ? window.SoKhachV7Prefetch : null;
      if (!early?.response || String(early.customerId) !== String(customerId)) return null;
      const { response } = early;
      early.response = null;
      return response;
    };
    // gentle (hàng đợi ghi nền): vẽ qua onPatched để không thay #app giữa lúc người dùng đang gõ ô kế tiếp.
    const read = options => track(readLedger(options));
    // Audit 19/11/2026 (A05): lần đọc bắt đầu trước một lần đọc đã cài (thường là lần đọc lại ngay sau lệnh ghi) mà trả về sau
    // thì không cài, kể cả cùng version — phần chiếu (chuyến Sheet, PS…) đổi được khi version sổ không đổi. Bản có version nhỏ hơn bản
    // đang giữ, tính cả các ô vừa lưu, cũng không cài: Làm mới lúc mạng chậm về sau khi phụ phí đã lưu thì giá gõ kế tiếp gửi kèm phụ phí
    // cũ và xóa mất phụ phí đó. Lần đọc bị bỏ vẫn trả về (bản sổ đang giữ) để người chờ không treo, và không vẽ lại.
    let readStarted = 0, readInstalled = 0, seenRaw = null;
    // Phần chiếu không phải số dư. Lượt `book` giữ màu đang có cho tới lượt đọc đầy đủ.
    // `background` (màu Sheet sau khi ghi, tự cập nhật 60 giây): trong lúc chờ mà người dùng đã gõ, mở câu hỏi hay gửi lệnh
    // (isBusy) thì bỏ bản này. Không đổi cả bản đang giữ, để lệnh gửi từ màn cũ vẫn mang phiên bản của màn cũ.
    const projectionKeys = ['sheet_sync', 'ps_fees', 'insurance', 'sheet_road', 'booking_missing', 'ship_order'];
    // THU-TU-TAU-01: thứ tự chuyến theo booking cũng giữ khi lượt đọc đầy đủ không đọc được booking (null): các dòng không đổi chỗ lúc đang gõ giá.
    const lacks = (next, key) => next[key] === undefined || (key === 'ship_order' && next[key] === null);
    async function readLedger({ gentle = false, book = false, paint = false, background = false, asked = null, own = 0 } = {}) {
      const generation = ++readStarted;
      const early = book ? null : prefetched();
      const response = await (early ?? fetcher(`/api/v7/ledger?customer=${encodeURIComponent(customerId)}${book ? '&book=1' : ''}`, { cache: 'no-store' }));
      if (!response.ok) throw Error('Không đọc được sổ khách.');
      const next = await response.json();
      if (!next || next.customer_id !== customerId || !Number.isSafeInteger(next.version)) throw Error('Dữ liệu sổ không hợp lệ.');
      if (snapshot && (generation < readInstalled || (snapshot.customer_id === next.customer_id && next.version < Math.max(snapshot.version, confirmed.version)))) return snapshot;
      if (background && snapshot && isBusy()) return snapshot;
      readInstalled = generation;
      const banner = typeof document !== 'undefined' && document.querySelector('#demo-banner');
      if (banner) {
        if (next.real_copy === true) banner.textContent = realCopyText;
        banner.hidden = next.demo !== true && next.real_copy !== true;
      }
      const held = snapshot ? Object.fromEntries(projectionKeys.filter(key => (book || key === 'ship_order') && snapshot[key] != null && lacks(next, key)).map(key => [key, snapshot[key]])) : {};
      const merged = Object.keys(held).length ? { ...next, ...held } : next;
      // Nhịp 60 giây: thân giống hệt (kể cả phần chiếu) và đúng bản đang hiện thì không dựng lại cả sổ.
      // Bản đang giữ đã vá (ô vừa gõ, lệnh vừa bị từ chối) thì vẫn cài lại thân máy chủ. `paint`: người dùng bấm Làm mới
      // hoặc Tải lại — dựng lại dù thân không đổi, để đóng khung lỗi và trả tiêu điểm.
      const before = confirmed;
      confirmed = merged;
      const packed = JSON.stringify(merged);
      const shown = overlay(merged);
      if (!paint && snapshot && packed === seenRaw && JSON.stringify(snapshot) === JSON.stringify(shown)) { onUnchanged(); return snapshot; }
      seenRaw = packed;
      snapshot = shown;
      // Màn hoãn vẽ (đang gõ dở ô khác) thì ghi nhớ dòng người khác vừa đổi, kể cả lượt đọc sau một ô vừa gõ: onPatched luôn vẽ ở nhịp sau.
      // own: phiên bản mà các ô của chính hàng đợi đã đưa sổ tới. Sổ chỉ mới tới đó thì không ai khác ghi, đừng chặn ô kế của người đang gõ.
      const later = gentle && onPatched ? (onPatched(snapshot), true) : onSnapshot(snapshot, asked) === true;
      if (later && before && next.version > Math.max(blocker()?.to ?? 0, own, before.version)) noteUnseen(before, confirmed);
      return next;
    }
    // Sau khi ghi: lệnh chỉ xong khi số sổ đã về và đã vẽ (`book=1`, không chiếu Sheet nên nhanh). Tới lúc đó lệnh khác vẫn bị
    // chặn, nên màn còn số cũ không gửi thêm được (Enter lần nữa ghi hai dòng điều chỉnh) và ô gõ dở bị vẽ đè không tự ghi.
    // Màu Sheet, phí và booking đọc sau ở nền. Trả false khi không đọc được số sổ: bản giữ vẫn mang phiên bản cũ.
    let reloading = null;
    async function reloadAfterSave({ gentle = false, asked = null, own = 0 } = {}) {
      try { await readLedger({ book: true, gentle, asked, own }); } catch { return false; }
      const rest = track(readLedger({ background: true }).catch(() => { /* số sổ đã về; màu Sheet giữ nhịp trước */ }));
      reloading = Promise.allSettled([reloading, rest]).then(() => {});
      return true;
    }
    // MO-SO-NHANH-02: Lịch sử của sổ đọc riêng khi mở khung; không đụng bản sổ đang giữ, không cần lệnh đang chờ.
    async function readEvents() {
      const response = await fetcher(`/api/v7/ledger/events?customer=${encodeURIComponent(customerId)}`, { cache: 'no-store' });
      if (!response.ok) throw Error('Không đọc được lịch sử.');
      const body = await response.json();
      if (!body || body.customer_id !== customerId || !Array.isArray(body.events)) throw Error('Dữ liệu lịch sử không hợp lệ.');
      return body;
    }
    // Kết quả cuối theo khóa lệnh (lưu, sổ đổi, lỗi): phần giao diện hỏi đúng lệnh của mình (khung Ghi phiếu thu với phiếu
    // "chưa rõ" đã Thử lại ở đầu sổ), không dựa vào kết quả dùng chung của lệnh gần nhất.
    const settled = new Map();
    const remember = (key, value) => { settled.set(key, value); if (settled.size > 500) settled.delete(settled.keys().next().value); return value; };
    // Sửa 13/11/2026: lệnh đang gửi (tới khi sổ đọc lại xong). Ai dựng số từ sổ (hộp Debit note) chờ settle() trước, để
    // bấm thẳng nút từ ô vừa gõ (ô lưu lúc mất tiêu điểm) vẫn thấy số vừa ghi.
    // Lệnh mất mạng: ô đang khóa chờ đúng lệnh đó (PHIEU-ROI-O-01) nhận kết quả sau khi Thử lại xong. Không track(): có thể không ai bấm.
    const awaited = new Map();
    const afterRetry = sentKey => new Promise(resolve => { awaited.set(sentKey, resolve); });
    // Một lượt gửi lệnh đang chờ. Chỉ DB_BUSY được tự gửi lại: máy chủ trả câu đó trước khi chạy psql nên lệnh chưa tới DB. Gửi lại y nguyên thân,
    // cùng khóa và phiên bản, nên không ghi hai lần. Lỗi khác (kể cả DB_UNAVAILABLE) có thể đã chạm DB: không tự gửi lại.
    // lost: câu báo khi chưa rõ lệnh đã lưu chưa, '' khi đã rõ. Mất trả lời một lần (unsure) rồi thì chỉ câu do sổ quyết định mới kết thúc được
    // lệnh: đã lưu, hoặc từ chối nghiệp vụ (409, 422: _begin_command trả lại kết quả cũ của khóa trước khi xét gì khác). Sổ không truy cập được,
    // lỗi 500, hết giờ… không nói gì về lượt trước. Coi là "chưa lưu" thì người dùng ghi lại bằng khóa mới, tiền vào hai lần.
    async function post() {
      const sent = pending, { path, body } = sent;
      try {
        for (let turn = 0; ; turn += 1) {
          const response = await fetcher(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          const result = await response.json();
          const full = !response.ok && result?.error === 'DB_BUSY';
          if (full && turn < busyWaits.length) { await pause(busyWaits[turn]); continue; }
          let lost = '';
          if (result?.error === 'RESULT_UNKNOWN') lost = unknown;
          else if (sent.unsure && !response.ok && ![409, 422].includes(response.status)) lost = full ? stillBusy : `${result?.message ?? ''} ${stillUnsure}`.trim();
          if (lost) sent.unsure = true;
          return { response, result, full, lost };
        }
      } catch { sent.unsure = true; return { lost: unknown }; }
    }
    const versionOf = result => [result?.version, Number(result?.source_customer_id) === customerId ? result?.source_version : result?.target_version].map(Number).find(value => Number.isSafeInteger(value) && value > 0);
    // Lệnh chặn đã có kết quả: gửi các ô gõ trong lúc đó. Không đọc lại được sổ thì bản đang giữ còn phiên bản cũ: máy chủ từ chối, không ghi đè điều chưa thấy.
    const taken = () => !!(lane || series || running || inflight || queue || pending);
    const wake = () => { if (!taken()) waiters.splice(0).forEach(go => go()); };
    // Lượt ô (so-khach-v7-loi-gui.js) đợi kênh trống rồi giữ tới khi work xong. Gửi lại lệnh chưa rõ thì không đợi: mọi thứ đang đợi chính nó.
    async function cellRun(work) {
      while (!pending?.cell && taken()) await new Promise(go => waiters.push(go));
      let done; lane = Object.assign(pending?.run ?? { to: null }, { done: new Promise(ready => { done = ready; }) }); onSaving();   // gửi lại thì vẫn là lượt cũ
      try { await track(work(channel)); } finally { lane = null; done(); onSaving(); release(); }
    }
    const channel = {   // send dùng post() sẵn có; đang có lệnh chưa rõ thì gửi lại đúng thân lệnh đó, bỏ qua tham số
      async send(path, fields) {
        const sent = pending ??= { cell: true, path, body: { customer_id: customerId, expected_version: confirmed.version, ...fields } };
        const reply = await (inflight = post().finally(() => { inflight = null; })), lost = reply.lost || (reply.full ? stillBusy : '');
        if (lost) { sent.run = lane; onNotice(lost); } else pending = null;
        return { ...reply, lost, sent };
      },
      saved(patch, from, version) { if (from !== null && lane.to !== from) lane.since = from; lane.to = from === null ? null : version; saveCell({ patch }, from, version); snapshot = overlay(confirmed); if (from === null) strayed(version); },
      read: () => reloadAfterSave({ gentle: true }).then(ok => { if (!ok) backToConfirmed(); return ok; }),
      data: () => confirmed, say: onNotice, note: (refused, moved) => { refusals += Number(refused); strays += Number(moved); },
    };
    function release() {
      if (!queue || queueRun || blocked()) return wake();
      const gone = sift(queue);
      if (gone.length) dropped(gone, outcome?.status === 'stale' ? stale : '');
      if (!queue.items.length) { queue = null; onSaving(); return wake(); }
      queue.quiet = true;   // câu báo của lệnh chặn ở lại, "Đã lưu." của các ô này không thay nó
      runQueue();
    }
    // Lệnh được nhận mà sổ nhảy quá một bước (giao thức mục 4 điểm 12): tới khi bản đó được vẽ, lệnh không mang số đã thấy đều trả lại để bấm lại.
    const strayed = version => { strays += 1; unpainted = Math.max(unpainted, version); if (queue) { const gone = queue.items.splice(queue.index); queue = null; dropped(gone); } };
    function dropped(gone, lead = '') {
      refusals += 1;
      notSaved(gone[0], gone.slice(1), stale);
      backToConfirmed();
      onNotice(`${lead} ${told()}`.trim());
      for (const item of gone) item.resolve({ status: 'dropped' });
    }
    // Sau mỗi lần sổ có thể đã đọc lại, từng ô chờ tự nói nó còn gửi được không, chỉ từ điều nó nhớ lúc gõ: bản sổ lúc đó (seen) và lệnh nó
    // đứng sau (behind). Nơi gọi nào cũng dùng chung, không phải báo gì thêm. Còn gửi được khi:
    //   sổ đang giữ đúng là phiên bản lúc gõ; hoặc dòng của ô còn y như lúc gõ; hoặc sổ chỉ đổi vì chính lệnh nó đứng sau: lệnh đó đã lưu và sổ
    //   đang giữ đúng là bản `to` lệnh đó để lại. Lượt ô ghi nhiều lệnh, giữa chừng có thể đọc lại sổ mang việc người khác (ô bị từ chối, dòng
    //   sổ gốc): `since` là bản đầu của chuỗi chỉ toàn lượt ghi của mình, ô gõ trước bản đó chưa thấy việc kia. Giá lấy số đi kèm (carriedBy).
    const unchanged = ({ intent, seen, behind }) => {
      if (seen.version === confirmed.version || behind?.to === confirmed.version && !(seen.version < behind.since)) return true;
      const text = rowText(seen, intent);
      return text !== null && text === rowText(confirmed, intent);
    };
    // Để lại trong `run` các ô còn gửi được, theo phiên bản đang giữ; trả các ô bị bỏ. Bỏ một ô thì bỏ luôn ô gõ sau của cùng dòng: ô đầu đứng
    // che số mới trên màn. Lệnh không chỉ dòng nào (xóa khoản phí) thì không so được: bỏ nó và mọi ô sau nó, vì giá gõ sau đó gửi kèm phụ phí
    // đã trừ khoản ấy.
    function sift(run) {
      const gone = [], rows = new Set();
      let blind = false;
      const kept = run.items.splice(run.index).filter(item => {
        const row = rowKey(item.intent), pointed = rowText(item.seen, item.intent) !== null;
        if (unchanged(item) && !blind && !rows.has(row) && (pointed || !gone.length)) return true;
        gone.push(item);
        rows.add(row);
        blind ||= !pointed;
        return false;
      });
      run.items.push(...kept);
      run.version = confirmed.version;
      return gone;
    }
    function send() {
      const sentKey = pending.body.idempotency_key;
      // Còn `pending` sau khi gửi xong = chưa rõ kết quả: vẽ lại băng đầu sổ để hiện nút Thử lại (sending() đã tắt).
      const run = track(sendOnce().finally(() => {
        if (inflight === run) inflight = null;
        if (pending) onSaving();
        if (settled.has(sentKey)) { awaited.get(sentKey)?.(settled.get(sentKey)); awaited.delete(sentKey); }
        release();
      }));
      inflight = run;
      return run;
    }
    async function sendOnce() {
      const sent = pending, { asked } = sent, sentKey = sent.body.idempotency_key;
      const lostLink = text => { outcome = { status: 'unknown' }; onNotice(text); };
      try {
        const { response, result, lost } = await post();
        if (lost) { lostLink(lost); return; }
        if (!response.ok) {
          if (result.error === 'STALE_LEDGER') {
            outcome = remember(sentKey, { status: 'stale' });
            pending = null;
            // Vẽ lại dù thân không đổi, để dòng hỏi của lệnh này đóng. Bản đang giữ còn tới lúc đó: ô gõ trong lúc đọc vẫn nhận được.
            try { await read({ paint: true, asked }); } catch { snapshot = null; settled.get(sentKey).unread = true; onNotice('Không tải được sổ mới. Tải lại trang rồi kiểm tra.'); return; }
            outcome = settled.get(sentKey);
            onNotice(stale);
            return;
          }
          outcome = remember(sentKey, { status: 'error', result });
          pending = null;
          if (result.error === 'NO_CHANGE') savedNow({ path: sent.path, intent: sent.body, at: sent.at });   // sổ đã có đúng số đó: câu "Chưa lưu …" của ô hết đúng
          onNotice(result.message || 'Không lưu được thao tác.');
          return result;
        }
        outcome = remember(sentKey, { status: 'saved', result });
        if ('expected_version' in sent.body || 'target_version' in sent.body) sent.to = versionOf(result);   // lệnh danh mục không đổi phiên bản sổ
        savedNow({ path: sent.path, intent: sent.body, at: sent.at });
        const readBack = await reloadAfterSave({ asked });
        // Lệnh khác bị từ chối trong lúc đọc lại sổ đã xóa kết quả dùng chung: gán lại cho đúng lệnh này trước khi nó trả về.
        outcome = settled.get(sentKey);
        if (!readBack) outcome.unread = true;   // đã lưu mà màn còn số cũ: nơi tự viết câu báo phải nói ra
        pending = null;
        onNotice(!readBack ? 'Đã lưu nhưng không tải lại được sổ. Tải lại trang rồi kiểm tra.'
          : result.duplicate_reference ? 'Đã lưu. Ghi chú trùng với phiếu khác trong sổ.' : 'Đã lưu.');
      } catch { lostLink(unknown); }
    }
    // Lệnh bấm lúc còn ô đang ghi nền thì chờ các ô đó xong (submit, submitSeries, submitOffset, submitCatalog, previewDelete; ô phiếu thu
    // gọi thẳng). Trả false: trong lúc chờ, một ô bị từ chối và người khác đã đổi sổ, nên số người dùng vừa đồng ý không còn là số của
    // sổ: không gửi, để họ xem số mới rồi bấm lại. Ô bị từ chối vì lý do khác mà sổ không ai đổi thì vẫn gửi: mọi số khác trên màn
    // vẫn đúng, câu "Chưa lưu …" của ô đó ở lại. since: số lần từ chối lúc câu hỏi mở ra; nơi truyền vào thì lần từ chối nào sau đó cũng dừng lệnh.
    async function afterQueue(since = null) {
      const before = strays;
      while (queueRun || lane) await (queueRun ?? lane.done);
      return strays === before && (since === null || refusals === since);
    }
    // Một cửa cho mọi lệnh không phải ô đang gõ: không lệnh nào bắt đầu lúc lệnh khác đang gửi, đang đọc lại sổ, chưa rõ kết quả, hay còn ô
    // đã gõ mà chưa gửi. Lúc đó màn có số chưa lưu; lệnh mang số của màn đi (giá kèm phụ phí) là ghi luôn số ấy. '' khi đi được.
    const notReady = () => (running ? busyText : queueActive() || laneActive() || coreRun() ? savingText : pending || series ? unclearText : inflight || queue ? savingText : '');
    // Chờ hàng đợi ghi nền xong rồi mới xét. start chạy ngay trong lượt xét, không có nhịp chờ nào ở giữa, nên hai lệnh cùng chờ không cùng
    // qua cửa. agreed: afterQueue().
    // unsent(moved): lệnh mang ngày hay số người dùng vừa gõ thì ghi nó vào danh sách "Chưa lưu …" khi cửa không cho đi (moved: vì sổ vừa đổi).
    // Câu từ chối chỉ nằm ở một chỗ báo, kết quả của lệnh đang chạy tới sau là đè mất nó. Không giữ lại để tự gửi: người dùng phải làm lại.
    async function whenReady(start, wanted = () => true, unsent = () => {}) {
      const early = unpainted > 0, agreed = (!(queueRun || lane) || !!coreRun() || coreDate() || await afterQueue()) && !early, busy = notReady();   // lượt dán và lượt đổi ngày của lõi: không đứng chờ sau chúng
      if (!wanted()) return undefined;
      if (!agreed || busy) unsent(!agreed);
      if (agreed && busy) throw Error(busy);
      return start(agreed);
    }
    // Chờ tới khi saving() tắt hẳn, để `while (api.saving()) await api.queueDone();` không quay mãi: hàng đợi có thể đang chờ một lệnh khác
    // xong (inflight, running) mới chạy, lúc đó chưa có queueRun.
    const saving = () => queueActive() || laneActive() || (!!queue && !pending && !series && !running);
    async function queueDone() {
      while (saving()) await (queueRun ?? inflight ?? running ?? new Promise(done => { setTimeout(done, 50); }));
    }
    // Lệnh không gửi vì afterQueue: như bị STALE_LEDGER, mỗi nơi gọi xử lý sẵn. Vẽ để dòng hỏi cũ đóng.
    const held = (asked = null, text = heldText[+unread()]) => { outcome = { status: 'stale' }; onSnapshot(snapshot, asked); onNotice(text); return outcome; };
    // Hợp đồng kết quả của submit (audit 19/11/2026, A02): giá trị trả về KHÔNG cho biết đã lưu — chỉ là thân lỗi khi máy chủ từ
    // chối (để hiện result.message, xét result.error), còn lại undefined (đã lưu, sổ đổi, chưa rõ). Đã lưu hay chưa: đọc
    // lastOutcome().status ('saved' | 'error' | 'stale' | 'unknown', null khi submit ném lỗi) ngay sau await, như mọi chỗ gọi.
    // Ô đứng chờ kết quả (ngày chuyến sang tháng khác) biết lệnh của mình đang ở đâu: wanted() trả false là thôi, hỏi lại sau khi chờ hàng đợi;
    // onSend(key) gọi đúng lúc lệnh đi, từ đó không rút lại được.
    async function submit(action, fields, { wanted, onSend } = {}) {
      const asked = asking();
      outcome = null;   // trước mọi lần từ chối: kết quả của lệnh trước (hay chuỗi giá) không được đọc nhầm là của lệnh này
      // Người khác vừa đổi đúng dòng này mà màn chưa vẽ, như quick(). Xét cả trước khi chờ hàng đợi: chờ xong thì sổ có thể vừa vẽ lại, người
      // bấm vẫn chưa kịp thấy. Phiếu thu không xét ở đây: hộp Sửa phiếu và câu hỏi chuyển tháng của phiếu tự so rồi hỏi "Vẫn lưu đè".
      const hidden = () => fields.pid == null && unseen.has(rowKey(fields));
      const before = snapshot, unseenAtFirst = hidden(), at = ++acts, unsent = waiter(at);
      // Ngày sang tháng khác và Hoàn tác chuyển tháng: màn về ngày cũ, nên câu "Chưa lưu …" là chỗ duy nhất còn ngày vừa chọn.
      const dayNotSaved = why => {
        const [path, intent] = intentOf(action, fields);
        if (intent.field !== 'event_date') return;
        const kind = intent.trip_id != null ? 'chuyến' : 'dòng', row = kind === 'chuyến' ? tripIn(snapshot ?? {}, intent.trip_id) : snapshot?.legacy_rows?.find(item => String(item.id) === String(intent.legacy_row_id))?.current;
        unsent({ path, intent, label: `ô ngày của ${kind} ${row?.container || 'phí lẻ'} (${F.dateText(intent.value)})` }, why);
      };
      return whenReady(agreed => {   // NHAP-NHANH-01: lệnh khác chờ hàng đợi ghi nền xong
        if (!agreed) { held(asked); return undefined; }
        outcome = null;
        if (snapshot?.status !== 'active') throw Error('Khách chưa có số dư đầu hiệu lực.');
        const [path, intent] = intentOf(action, fields);
        if (unseenAtFirst || hidden() || cellNow(before, intent) !== cellNow(snapshot, intent)) {
          dayNotSaved(stale);
          held(asked, intent.field === 'event_date' ? told() : undefined);
          return undefined;
        }
        pending = { at, path, asked, body: { customer_id: customerId, expected_version: snapshot.version,
          idempotency_key: key(), ...intent } };
        onSend?.(pending.body.idempotency_key);
        return send();
      }, wanted, moved => dayNotSaved(moved ? stale : tooEarly));
    }
    // Lệnh sổ đã lọc trường và kiểm kiểu (chung cho submit và hàng đợi ghi nền).
    function intentOf(action, fields) {
      const route = routes[action];
      if (!route) throw Error('Thao tác không hợp lệ.');
      const intent = Object.fromEntries(route[1].filter(name => Object.hasOwn(fields, name)).map(name => [name, fields[name]]));
      if (Array.isArray(intent.trips)) intent.trips = intent.trips.map(trip =>
        Object.fromEntries(tripFields.filter(name => Object.hasOwn(trip, name)).map(name => [name, trip[name]])));
      for (const name of ['amount_vnd', 'new_amount_vnd', 'new_value_vnd', 'unit_price_vnd', 'other_fee_vnd']) {
        if (Object.hasOwn(intent, name) && intent[name] !== null && typeof intent[name] !== 'string') throw Error('Số tiền phải là chuỗi VND.');
      }
      if (Object.hasOwn(intent, 'value') && typeof intent.value !== 'string') throw Error('Giá trị ô phải là chuỗi.');
      for (const trip of intent.trips ?? []) {
        if (['unitPriceVnd', 'otherFeeVnd'].some(name => trip[name] !== null && trip[name] !== undefined && typeof trip[name] !== 'string')) throw Error('Số tiền phải là chuỗi VND.');
      }
      return [route[0], intent];
    }
    // ---- NHAP-NHANH-01 (specs/nhap-nhanh-01.md): gõ xong hiện ngay, ghi nền như Sheet ----
    // quick() vá bản sổ ngay (patch: bản sổ → bản đã vá, hoặc null) rồi xếp lệnh vào hàng đợi; các lệnh đi lần lượt, lệnh sau
    // dùng `version` lệnh trước trả về; hết lệnh thì đọc lại sổ một lần. Lệnh bị từ chối: dừng, bỏ các lệnh sau (báo số ô),
    // đọc lại sổ cho ô về số thật. Mất mạng: giữ lệnh đó với cùng khóa (`pending`), Thử lại ghi nốt. Trả Promise xong khi sổ
    // đã đọc lại: {status: saved|error|stale|dropped, result}.
    // Lệnh chặn (blocked) còn chạy hay chưa rõ kết quả: vẫn nhận, gửi sau khi nó xong (release). Không nhận thì ô vẫn mở, số kế tiếp dính vào.
    function quick(action, fields, { patch = null, label = '' } = {}) {
      outcome = null;
      if (snapshot?.status !== 'active') throw Error('Khách chưa có số dư đầu hiệu lực.');
      // Nút bấm (xóa dòng, xóa khoản phí, bỏ VAT một chuyến), không phải số đang gõ: từ chối chẳng mất gì, mà nhận thì dòng biến mất như đã xóa
      // xong. Còn lệnh chưa rõ kết quả thì nhắc Thử lại trước, không xếp hàng.
      if (['rowsDelete', 'feeVoid', 'rowVat'].includes(action) && unclear()) throw Error(unclearText);
      const [path, intent] = intentOf(action, fields);
      const at = ++acts;
      typedAt.set(cellOf({ path, intent }), at);
      // Người khác đã đổi đúng dòng này trong lúc ô đang gõ dở mà màn chưa vẽ: người gõ chưa thấy số mới, nên từ chối chứ không ghi đè.
      // Lệnh không chỉ dòng nào (xóa khoản phí) thì không so được: cũng từ chối, như sift().
      if (unpainted || unseen.size && (rowKey(intent) === null || unseen.has(rowKey(intent)))) {
        refusals += 1;
        notSaved({ path, intent, label, at }, [], stale);
        outcome = { status: 'stale' };
        backToConfirmed();
        onNotice(told());
        return Promise.resolve(outcome);
      }
      const carried = blocked() ? carriedBy(path, intent) : null;
      if (carried && patch) {
        const typed = patch;   // bản vá cũng giữ số đi kèm của bản sổ nó vá lên
        patch = data => {
          const next = typed(data), kept = carried(data);
          return next && { ...next, trips: next.trips?.map(row => (String(row.id) === String(intent.trip_id) ? { ...row, ...kept } : row)) };
        };
      }
      let resolve;
      const done = new Promise(ready => { resolve = ready; });
      queue ??= { items: [], index: 0, version: confirmed.version };
      queue.items.push({ path, intent, at, carried, key: key(), patch, label, resolve, result: null, seen: confirmed, behind: blocker() });
      const patched = patch?.(snapshot);
      if (patched) { snapshot = patched; (onPatched ?? onSnapshot)(patched); }
      if (!queueRun && !pending && !blocked()) runQueue();   // còn lệnh chưa rõ kết quả: chờ người dùng bấm Thử lại
      return done;
    }
    const runQueue = () => {
      queueRun ??= track(loopQuick().finally(() => {
        queueRun = null;
        // Lệnh xếp vào đúng lúc vòng trước vừa bỏ hàng đợi của nó (chưa kịp tới đây) nằm ở hàng đợi mới chưa ai chạy: chạy tiếp.
        if (queue && !pending && queue.index < queue.items.length) runQueue();
        onSaving(); wake();
      }));
      onSaving();
      return queueRun;
    };
    // Audit 19/11/2026 (A07): hàng đợi dừng hẳn (lệnh bị từ chối, đã lưu mà không đọc lại được sổ) thì các lệnh đã ghi xong
    // trước đó cũng trả kết quả ngay — người gọi chờ để báo CHỜ KIỂM — không treo tới lượt hàng đợi sau.
    const settleSaved = run => { for (const item of run.items.slice(0, run.index)) item.resolve({ status: 'saved', result: item.result }); };
    const noReload = () => `${told()} ${unsaved.length ? 'Ô khác đã' : 'Đã'} lưu nhưng không tải lại được sổ. Tải lại trang rồi kiểm tra.`.trim();
    async function loopQuick() {
      const run = queue, before = unsaved.length;
      const lostLink = text => { outcome = { status: 'unknown' }; onNotice(text); };
      for (;;) {
        while (run.index < run.items.length) {
          const item = run.items[run.index];
          pending ??= { item, path: item.path, body: { customer_id: customerId, expected_version: run.version, idempotency_key: item.key, ...item.intent, ...item.carried?.(confirmed) } };
          const { response, result, full, lost: unclearText } = await post();
          if (unclearText || full) { lostLink(unclearText || stillBusy); return; }
          if (!response.ok && result?.error !== 'NO_CHANGE') {
            const refused = remember(item.key, { status: result?.error === 'STALE_LEDGER' ? 'stale' : 'error', result });
            const why = result?.error === 'STALE_LEDGER' ? stale : result?.message || 'Không lưu được thao tác.';
            const lost = run.items.slice(run.index + 1);
            const tell = () => { backToConfirmed(); onNotice(told()); };
            pending = queue = null;
            refusals += 1;
            outcome = refused;
            notSaved(item, lost, why);
            tell();
            // Ô gõ trong lúc này vào hàng đợi mới, gửi khi sổ đọc xong; không đọc được thì vẫn gửi, từ bản đã xác nhận.
            try { await read({ gentle: true, own: run.version }); } catch { /* câu báo trên vẫn nói ô nào chưa lưu */ }
            if (refused.status === 'stale' || confirmed.version > run.version) strays += 1;
            if (queue) {
              const gone = sift(queue);
              if (!queue.items.length) { queue = null; outcome = refused; }
              if (gone.length) { lost.push(...gone); notSaved(null, gone); tell(); }
            }
            settleSaved(run);
            item.resolve(refused);
            for (const other of lost) other.resolve({ status: 'dropped' });
            return queue ? loopQuick() : undefined;
          }
          pending = null;
          item.result = response.ok ? result : null;
          saveCell(item, run.version, result?.version);
          savedNow(item);
          remember(item.key, { status: 'saved', result: item.result });
          run.index += 1;
          if (response.ok && Number.isSafeInteger(result?.version)) run.version = result.version;
          else if (response.ok) {
            // Lệnh không trả version: đọc lại sổ lấy version trước khi gửi lệnh sau.
            try {
              await read({ book: true, gentle: true, own: run.version });
              const gone = sift(run);
              if (gone.length) { strays += 1; dropped(gone); }
            } catch {
              const later = run.items.slice(run.index);
              queue = null;
              backToConfirmed();
              outcome = { status: 'unknown' };
              notSaved(null, later);
              onNotice(noReload());
              settleSaved(run);
              for (const other of later) other.resolve({ status: 'dropped' });
              return;
            }
          }
        }
        const readBack = await reloadAfterSave({ gentle: true, own: run.version });
        if (run.index < run.items.length) continue;   // gõ thêm trong lúc đọc lại: ghi nốt rồi đọc lại lần nữa
        queue = null;
        outcome = { status: 'saved' };
        for (const item of run.items) item.resolve({ status: 'saved', result: item.result });
        // Không đọc lại được thì màn về bản đang giữ: ô đã lưu từ trước có thể đang che số người khác ghi sau (saveCell).
        if (!readBack) { backToConfirmed(); onNotice(noReload()); }
        else if (unsaved.length) onNotice(told());
        else if (!run.quiet || before) onNotice('Đã lưu.');
        return;
      }
    }
    // GIA-O-01 (B): chuỗi lệnh cùng loại trên sổ đang mở (dán cột giá). Lệnh sau dùng phiên bản lệnh trước trả về; đọc lại sổ
    // một lần ở cuối. Mất mạng: `pending` giữ đúng lệnh chưa rõ (cùng khóa), `series` giữ phần còn lại; retry() gửi lại lệnh đó
    // rồi đi tiếp. Lệnh lỗi (sổ vừa đổi…): dừng, đọc lại sổ. Trả {status: saved|stopped|unknown, done, total}.
    // Một vòng ghi một lúc: Thử lại (hay bấm đúp) trong lúc vòng đang chạy chỉ chờ vòng đó, không chạy vòng thứ hai trên cùng
    // `series` (hai vòng cùng tăng chỉ số sẽ bỏ sót một chuyến mà vẫn báo đã ghi đủ).
    // Câu báo vẽ sau khi vòng đã xong (running = null): chưa rõ kết quả thì đầu sổ hiện nút Thử lại, không còn "đang ghi".
    const runSeries = () => (running ??= track(loopSeries().then(({ notice }) => { const done = outcome; running = null; onNotice(notice); release(); return done; },
      error => { running = null; throw error; })));
    async function loopSeries() {
      const run = series, total = run.items.length;
      while (run.index < total) {
        pending ??= { path: run.path, body: { customer_id: customerId, expected_version: run.version, idempotency_key: key(), ...run.items[run.index] } };
        const lostLink = notice => { outcome = { status: 'unknown', done: run.index, total }; return { notice }; };
        const { response, result, full, lost } = await post();
        if (lost || full) return lostLink(lost || stillBusy);
        if (!response.ok || !Number.isSafeInteger(result?.version)) {
          pending = null;
          try { await read(); } catch { /* sổ không đọc lại được: câu báo dưới đây vẫn nói rõ đã ghi bao nhiêu */ }
          series = null;
          outcome = { status: 'stopped', done: run.index, total, result };
          const rest = run.items.slice(run.index).map(intent => cellOf({ path: run.path, intent }));
          const notice = `Ghi được ${run.index}/${total} ${run.noun} rồi dừng: ${result?.message || 'không lưu được thao tác.'} ${run.noun === 'phiếu' ? 'Các dòng chưa ghi còn trong khung.' : 'Kiểm tra các chuyến còn lại.'}`;
          unsaved = [...unsaved, { text: notice, rest }];
          return { notice: told() };
        }
        savedNow({ path: run.path, intent: run.items[run.index], at: run.at });
        run.version = run.to = result.version; run.index += 1; pending = null;
      }
      // Chuỗi còn giữ (đang chạy) tới khi số sổ về: lệnh khác gửi vào lúc đó vẫn bị chặn, không đọc nhầm kết quả.
      const readBack = await reloadAfterSave();
      series = null;
      outcome = { status: 'saved', done: total, total };
      return { notice: readBack ? `Đã ghi ${total} ${run.noun}.` : `Đã ghi ${total} ${run.noun} nhưng không tải lại được sổ. Tải lại trang rồi kiểm tra.` };
    }
    // `what`: chữ trong câu báo ("phiếu" cho dán phiếu thu, PHIEU-WEB-01 mục 3); không truyền thì "giá" hay "ô phụ phí" theo lệnh.
    // `source`: danh sách lệnh, hoặc hàm trả danh sách khi lệnh mang theo số khác của sổ (giá kèm phụ phí): gọi sau khi hàng đợi ghi
    // nền xong, để lấy số vừa lưu. Mỗi lệnh kèm `label` (tên ô trong câu "Chưa lưu …"), không gửi đi.
    async function submitSeries(action, source, what, qua = null) {   // qua: đường gửi khác (lõi nhập liệu), đi sau cùng một cửa
      const at = ++acts, unsent = waiter(at);
      return whenReady(agreed => {
        if (!agreed) return held(null, heldSeries[+unread()]);
        outcome = null;
        if (snapshot?.status !== 'active') throw Error('Khách chưa có số dư đầu hiệu lực.'); else if (qua) return qua();
        const route = routes[action], list = typeof source === 'function' ? source() : source;
        if (!route || !Array.isArray(list) || !list.length) throw Error('Thao tác không hợp lệ.');
        const items = list.map(fields => Object.fromEntries(route[1].filter(name => Object.hasOwn(fields, name)).map(name => [name, fields[name]])));
        for (const intent of items) for (const name of ['unit_price_vnd', 'other_fee_vnd']) {
          if (Object.hasOwn(intent, name) && intent[name] !== null && typeof intent[name] !== 'string') throw Error('Số tiền phải là chuỗi VND.');
        }
        series = { path: route[0], items, at, index: 0, version: snapshot.version, noun: what ?? (action === 'feeSet' ? 'ô phụ phí' : 'giá') };
        return runSeries();
      }, undefined, moved => {
        for (const { label, ...intent } of typeof source === 'function' ? source() : source) unsent({ path: routes[action][0], intent, label }, moved ? pastedStale : pastedTooEarly);
      });
    }
    // Lệnh cấn trừ: trả {status: saved|error|stale|unknown, result} để giao diện biết đóng khung hay giữ lại.
    async function submitOffset(action, fields) {
      const asked = asking();
      return whenReady(async agreed => {
        if (!agreed) return held(asked);
        outcome = null;
        if (snapshot?.status !== 'active') throw Error('Khách chưa có số dư đầu hiệu lực.');
        const route = offsetRoutes[action];
        if (!route) throw Error('Thao tác không hợp lệ.');
        const intent = Object.fromEntries(route[1].filter(name => Object.hasOwn(fields, name)).map(name => [name, fields[name]]));
        if (route[1].some(name => name !== 'reference' && !Object.hasOwn(intent, name))) throw Error('Thiếu thông tin cấn trừ.');
        for (const name of idFields) {
          if (!Object.hasOwn(intent, name)) continue;
          const number = Number(intent[name]);
          if (!Number.isSafeInteger(number) || number < 0) throw Error('Mã sổ hoặc phiên bản không hợp lệ.');
          intent[name] = number;
        }
        if (Object.hasOwn(intent, 'amount_vnd') && typeof intent.amount_vnd !== 'string') throw Error('Số tiền phải là chuỗi VND.');
        const head = route[2] === 'target'
          ? { target_customer_id: customerId, target_version: snapshot.version }
          : { customer_id: customerId, expected_version: snapshot.version };
        pending = { path: route[0], asked, body: { ...head, idempotency_key: key(), ...intent } };
        await send();
        return outcome ?? { status: 'unknown' };
      });
    }
    // Đọc sổ khách khác chỉ để lấy version và mã phiếu phía bên kia của cặp; không đổi snapshot của sổ đang mở.
    async function readOther(otherId) {
      const response = await net().fetchResponse(`/api/v7/ledger?customer=${encodeURIComponent(otherId)}`, { fetcher, what: 'sổ bên kia của cấn trừ' });
      if (!response.ok) throw Error('Không đọc được sổ bên kia của cấn trừ.');
      const data = await net().readJson(response, 'sổ bên kia của cấn trừ');
      if (!data || Number(data.customer_id) !== Number(otherId) || !Number.isSafeInteger(data.version)) throw Error('Dữ liệu sổ bên kia không hợp lệ.');
      return data;
    }
    async function loadOffsetSources() {
      const response = await net().fetchResponse(`/api/v7/offset-sources?customer=${encodeURIComponent(customerId)}`, { fetcher, what: 'danh sách sổ đang dư tiền' });
      if (!response.ok) throw Error('Không đọc được danh sách sổ đang dư tiền.');
      const data = await net().readJson(response, 'danh sách sổ đang dư tiền');
      if (!data || !Array.isArray(data.sources)) throw Error('Danh sách sổ đang dư tiền không hợp lệ.');
      return data.sources;
    }
    // Lệnh danh mục: trả {status, result} như cấn trừ; xong thì đọc lại sổ (send) để vẽ lại.
    async function submitCatalog(action, fields) {
      return whenReady(async agreed => {
        if (!agreed) return held();
        outcome = null;
        const route = catalogRoutes[action];
        if (!route) throw Error('Thao tác không hợp lệ.');
        const intent = Object.fromEntries(route[1].filter(name => Object.hasOwn(fields, name)).map(name => [name, fields[name]]));
        pending = { path: route[0], body: { idempotency_key: key(), ...intent } };
        await send();
        return outcome ?? { status: 'unknown' };
      });
    }
    async function loadFeeTypes() {
      const response = await net().fetchResponse('/api/v7/fee-types', { fetcher, what: 'danh mục phụ phí' });
      if (!response.ok) throw Error('Không đọc được danh mục phụ phí.');
      const data = await net().readJson(response, 'danh mục phụ phí');
      if (!data || !Array.isArray(data.fee_types)) throw Error('Danh mục phụ phí không hợp lệ.');
      return data.fee_types;
    }
    // VAT-SO-02: số trước → sau của một mốc VAT do máy chủ tính (cùng phép với lệnh ghi), chỉ đọc.
    async function readVatPreview(settings) {
      const query = new URLSearchParams({ customer: customerId, settings: JSON.stringify(settings) });
      const response = await net().fetchResponse(`/api/v7/books/vat/preview?${query}`, { fetcher, what: 'xem trước VAT' });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.items)) throw Error(data?.message || 'Không xem trước được VAT.');
      return data;
    }
    // NUT-XOA-DONG-02: số tháng trước → sau khi xóa các dòng `rows` (hoặc hủy một phiếu: [{kind:'receipt', pid}]). Máy chủ chạy
    // đúng lệnh xóa/hủy rồi hoàn tác, không ghi gì: không đổi phiên bản sổ, không cần giữ khóa. Lỗi của lệnh thật (sổ vừa đổi)
    // ném ra với `code` của máy chủ để hộp hỏi hiện trước khi bấm.
    async function previewDelete(rows) {
      const stopped = () => { throw Object.assign(Error(stale), { code: 'STALE_LEDGER' }); };
      // Chỉ đọc nên lệnh khác đang gửi thì chờ, không bắt bấm lại. Trong lúc đó sổ vẽ lại thì hộp hỏi đọc lại các dòng rồi tính lại.
      const before = snapshot, waits = !!(inflight || running);
      while (inflight || running) await Promise.allSettled([inflight, running]);
      if (waits && !pending && snapshot !== before) stopped();
      return whenReady(async agreed => {
        if (!agreed) stopped();
        if (snapshot?.status !== 'active') throw Error('Khách chưa có số dư đầu hiệu lực.');
        const data = await net().postJson('/api/v7/rows/delete/preview', { customer_id: customerId, expected_version: snapshot.version,
          idempotency_key: key(), rows }, { fetcher, what: 'số nợ sau khi xóa' });
        if (!Array.isArray(data?.months)) throw Object.assign(Error('Không đọc được số nợ sau khi xóa. Bấm Tính lại.'), { code: 'BAD_BODY' });
        return data;
      });
    }
    // Debit note (DEBIT-NOTE-03): mẫu đang dùng (v3/v4), thông tin công ty, ngân hàng, tên phí Anh/Trung; file cấu hình máy chủ.
    async function readDebitConfig() {
      const response = await net().fetchResponse('/api/v7/debit-note/config', { fetcher, what: 'cấu hình debit note' });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.config || !['v3', 'v4'].includes(data.config.template)) throw Error(data?.message || 'Không đọc được cấu hình debit note.');
      return data.config;
    }
    // THONG-TIN-CTY-01: danh bạ cho hộp debit note v4; chưa bật job thì available: false.
    async function readCompanyInfo() {
      const response = await net().fetchResponse('/api/v7/company-info', { fetcher, what: 'Thông tin cty' });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data.available !== 'boolean') throw Error(data?.message || 'Không đọc được Thông tin cty.');
      return data;
    }
    redraw = () => { if (snapshot) (onRedraw ? onRedraw() : onSnapshot(snapshot)); };
    return { read, readEvents, cellRun, overlayCells: (patch, retry) => { cells = { patch, retry }; return () => { if (confirmed) backToConfirmed(); }; }, submit, submitSeries, submitOffset, submitCatalog, loadFeeTypes, readOther, loadOffsetSources, readVatPreview, previewDelete,
      readDebitConfig, readCompanyInfo, lastOutcome: () => outcome, afterRetry, // Lệnh chưa rõ kết quả đi trước, ô gõ sau nó đi sau (release); bấm Thử lại hai lần thì chờ lượt đang gửi.
      retry: async () => { if (series) await runSeries(); else if (inflight) await inflight; else if (pending?.cell) await cells.retry(); else if (pending && !pending.item) await send(); else if (queue && !lane) await runQueue(); },
      // Câu "Chưa lưu …" còn đúng ('' khi không có); người dùng bấm × thì bỏ.
      notSaved: told, forgetNotSaved: () => { unsaved = []; },
      // Tên các ô đã hiện trên màn nhưng còn đứng sau lệnh chưa rõ kết quả ('' khi không có), để đầu sổ nói chúng chưa lưu.
      waiting: () => (unclear() ? listed([...(queue?.items.slice(queue.index) ?? []).filter(item => item !== pending?.item), ...coreWait()].sort((a, b) => a.at - b.at).map(nameOf)) : ''), loi,
      // Màn vừa vẽ bản sổ mới nhất. asked: dòng còn câu hỏi đang mở ('trip:13'), người dùng trả lời theo số lúc hỏi nên dòng đó vẫn coi là chưa thấy.
      shown: (asked = []) => { if (confirmed.version >= unpainted) unpainted = 0; for (const row of [...unseen]) if (!asked.includes(row)) unseen.delete(row); },
      noteChanged: row => unseen.add(row),
      lostCell: (action, fields, label, why) => notSaved({ path: routes[action][0], intent: fields, label }, [], why),   // chữ đã gõ mà ô không còn trên màn
      // NHAP-NHANH-01: hàng đợi đang ghi bình thường là saving(), không phải "còn lệnh chưa rõ" — các nút khác vẫn bấm được
      // (submit chờ hàng đợi xong); kẹt vì mất mạng thì hasPending() như lệnh thường.
      // Ô xếp hàng sau lệnh chặn: lệnh đó còn chờ thì hasPending(), vừa xong mà hàng đợi chưa kịp chạy thì saving(). Rời trang lúc nào cũng được hỏi.
      hasPending: () => !!series || !!running || !!coreRun() || (!queueActive() && !laneActive() && !!pending), snapshot: () => snapshot, quick,
      saving, queueDone, afterQueue, refusals: () => refusals, notReady: () => notReady() || (unpainted ? heldText[+unread()] : ''),   // lệnh gửi thẳng hỏi trước: '' là gửi được
      settle: ({ sheet = true } = {}) => Promise.allSettled([lane?.done, inflight, running, queueRun, sheet && reloading]).then(() => {}),   // sheet: false thì không chờ lần đọc màu Sheet ở nền
      sending: () => !!inflight,   // lệnh thường đang gửi (chưa trả lời): chưa phải "chưa rõ kết quả"
      pendingKey: () => pending?.body?.idempotency_key ?? null, outcomeOf: key => settled.get(key) ?? null,   // khóa của lệnh đang chờ: khung phiếu thu biết lệnh chờ có phải phiếu của mình
      // Chuỗi đang ghi (không phải chưa rõ kết quả): đầu sổ báo tiến độ thay cho nút Thử lại.
      progress: () => (series ? { done: series.index, total: series.items.length, running: !!running } : coreRun() ?? null),
      // CHO-GHI-01: phần gửi lệnh thẳng (không qua submit) đăng ký việc của mình; tracked bọc trình nghe sự kiện async.
      track, tracked: handler => (...args) => track(handler(...args)) };
  }
  const api = { create, stale, unknown, sent, groupCustomers, listLabels, recentRows, customerLabel, customerLabels, customerName: id => customerNames.get(String(id)), customerRow: id => customerRows.get(id),
    showCustomers: () => showCustomers(), track, idle, busyCount: () => work.size };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.SoKhachV7Api = api;
})();
