/* Sổ khách V7 bản live — Bảng giá theo ngày hiệu lực (BANG-GIA-01, specs/v7-bang-gia-hieu-luc.md, giai đoạn 2).
 * Khung Bảng giá là ma trận nơi đi × đợt giá, đợt mới nhất sát tên nơi đi (BANG-GIA-05, BANG-GIA-07,
 * specs/v7-bang-gia-ma-tran.md), bên phải là một danh sách shipper chọn giá Khách hay TT,
 * nút "Điền giá theo bảng (N chuyến)" và chữ nhỏ ở ô Đơn giá. Server tra giá và ghi; trang không tự tính giá hay cộng tiền.
 * Nạp trước so-khach-v7-ui.js, dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).price = ctx => {
  'use strict';
  const { root, model, api, live, customerId, escape, fmt, dateText, monthKey, monthLabel, showNotice } = ctx;
  const { keyOf, lookalike, tableChanges } = SoKhachV7SoBangGia;   // so tên và so hai bảng giá: so-khach-v7-so-bang-gia.js
  const TIER = { khach: 'giá khách', tt: 'giá TT' };
  let status = null;            // GET /api/v7/price-table/status của phiên bản sổ đang vẽ
  let loadedVersion = null;
  let confirm = null;           // { kind: 'ready'|'reapply', ids }
  let sending = false;
  let form = null;              // bảng giá đang sửa trong khung { rows, periods, cells, base, ships, aliases }; null = khung đóng
  let savedShape = '';
  let bar = null;               // { kind: 'info'|'ok'|'bad', text } | { kind: 'ask' }
  let bookShippers = [];
  let loading = false;          // đang đọc bảng giá: chưa hiện lưới để không gõ vào bảng sắp bị thay
  let nextUid = 1;

  // ---- Trạng thái giá: tải lại khi phiên bản sổ đổi; server cũ chưa có đường này thì coi như sổ chưa có bảng giá ----
  // MO-SO-NHANH-04: trạng thái cho bản GET đầu đã đọc từ đầu trang (so-khach-v7-prefetch.js), song song với sổ; bản GET đầu
  // không đọc lại. Chỉ dùng cho bản đầu: sổ chưa hiệu lực lúc mở rồi mới có số dư đầu thì bản sau đọc như thường.
  const early = globalThis.SoKhachV7Prefetch?.take?.('prices', customerId) ?? null;
  let fromEarly = Boolean(early);
  ctx.priceOnSnapshot = data => {
    if (!data) return;
    const first = fromEarly;
    fromEarly = false;
    if (data.status !== 'active' || data.version === loadedVersion) return;
    loadedVersion = data.version;
    if (!first) loadStatus();
  };
  if (early) loadStatus(early);
  ctx.busyChecks.push(() => form !== null || confirm !== null);
  async function loadStatus(first = null) {
    try {
      const url = `/api/v7/price-table/status?customer=${encodeURIComponent(customerId)}`;
      // Bản đọc sớm lỗi mạng thì đọc lại một lần như thường.
      const response = await (first ? first.catch(() => fetch(url, { cache: 'no-store' })) : fetch(url, { cache: 'no-store' }));
      if (!response.ok) return;
      const data = await response.json();
      if (typeof data?.ready_count !== 'number' || !Array.isArray(data.trips)) return;
      // Chỉ vẽ lại khi phần hiện ra đổi: vẽ lại cả sổ sẽ đóng các khung chi tiết đang mở.
      const shape = value => JSON.stringify([value?.has_table, value?.ready_count, value?.ready_total_vnd, value?.reapply_count,
        (value?.trips ?? []).map(trip => [trip.trip_id, trip.ready, trip.differs, trip.from_table, trip.lookup])]);
      if (shape(data) === shape(status)) return;
      status = data;
      if (confirm && !confirmIds(confirm.kind).length) confirm = null;
      // Khung hỏi áp giá đang mở thì vẽ ngay để số chuyến trong khung đúng với lệnh sắp gửi.
      if (confirm) ctx.redraw(); else ctx.redrawWhenFree();
    } catch { /* giữ trạng thái cũ; lần đọc sổ sau thử lại */ }
  }
  const tripsOf = () => new Map((ctx.snapshot?.trips ?? []).map(trip => [trip.id, trip]));
  const lookupOf = id => status?.trips.find(row => row.trip_id === id)?.lookup ?? {};
  // Áp lại giá mới chỉ cho chuyến đang theo bảng và tính vào sổ, ở mọi tháng (BO-KHOA-THANG-01).
  function confirmIds(kind) {
    const trips = tripsOf();
    return (status?.trips ?? []).filter(row => kind === 'ready' ? row.ready
      : row.differs && row.from_table && trips.get(row.trip_id)?.editable === true).map(row => row.trip_id);
  }

  // SO-GON-06: "Điền giá theo bảng" là việc (thanh việc), "Bảng giá" là cài đặt của sổ (nút hình trên thanh chuyến).
  ctx.priceButtons = active => {
    if (!active) return { task: '', setting: '' };
    const ready = status?.ready_count ?? 0;
    return { setting: '<button class="price-table-open" aria-haspopup="dialog" aria-label="Bảng giá" data-tip="Bảng giá"><svg viewBox="0 0 24 24" aria-hidden="true">'
      + '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/>'
      + '<circle cx="7.5" cy="7.5" r="1.2"/></svg></button>',
      task: ready && !confirm ? `<button class="price-table-apply">Điền giá theo bảng (${ready} chuyến)</button>` : '' };
  };

  // Sau khi vẽ sổ: nhãn ngắn ở ô Đơn giá và khung hỏi lại dưới đầu sổ. SO-GON-07: mỗi chuyến một dòng. Giá ghi theo bảng không in chữ; khác
  // bảng in nhãn "≠ bảng" cùng dòng; chưa có giá thì nhãn "Thiếu giá" đổi thành lý do ngắn; số của bảng và câu đầy đủ ở chữ rê chuột.
  // SO-GON-08 gói 8: các chữ này cần chỗ nên sổ có bảng giá giữ cột Đơn giá 136px (sổ khác 116px); đổi has_table thì sổ vẽ lại.
  const REASONS = { UNKNOWN_LOCATION: ['ngoài bảng giá', 'Nơi đi chưa có trong bảng giá'], UNKNOWN_DESTINATION: ['chưa có đích', 'Bảng giá chưa có giá cho nơi đến này, cũng chưa có giá chung (Nơi đến trống) của nơi đi'], NO_PERIOD: ['ngoài ngày có giá', 'Bảng giá chưa có giá cho ngày chuyến này'],
    NO_DATE: ['thiếu ngày', 'Chuyến thiếu ngày nên chưa tra được giá'], NO_ORIGIN: ['thiếu nơi đi', 'Chuyến thiếu nơi đi nên chưa tra được giá'], NO_DESTINATION: ['thiếu nơi đến', 'Chuyến thiếu nơi đến mà nơi đi chỉ có giá theo từng nơi đến'] };
  ctx.priceTableOn = () => status?.has_table === true;
  ctx.priceAfterRender = active => {
    if (!active || !status) return;
    for (const row of status.trips) {
      // Ô Đơn giá: vị trí đổi khi sổ không có cột Shipper (audit UX 31/10/2026).
      const cell = root.querySelector(`[data-row="trip-${row.trip_id}"]`)?.children[ctx.columns.unitPrice()];
      if (!cell) continue;
      const lookup = row.lookup ?? {}, tier = TIER[lookup.tier] ?? '';
      // `say`: chữ thay "Thiếu giá" (chuyến chưa có giá); `tag`: nhãn nhỏ cùng dòng sau số.
      let say = '', tag = '', cls = 'price-hint', title = '';
      if (row.ready) { say = 'chờ điền giá'; cls += ' price-ready'; title = `Bảng giá có ${fmt(lookup.unit_price_vnd)} (${tier}${lookup.any_destination ? ', giá chung của nơi đi' : ''}). Bấm "Điền giá theo bảng" để ghi.`; }
      else if (row.differs) { tag = '≠ bảng'; cls += ' price-diff'; title = `Khác bảng giá: bảng ${fmt(lookup.unit_price_vnd)} (${tier})`; }
      else if (row.from_table) title = `Giá ghi theo bảng (${tier})`;
      else if (row.unit_price_vnd == null && lookup.reason === 'NO_RATE') { say = `thiếu ${tier || 'giá'}`; title = `Bảng giá có chuyến từ ${lookup.location ?? 'nơi đi này'} đến ${lookup.destination ?? 'nơi đến này'} nhưng chưa có ${tier || 'giá'}`; }
      else if (row.unit_price_vnd == null && REASONS[lookup.reason]) [say, title] = REASONS[lookup.reason];
      if (title) cell.title = title;
      const label = say ? cell.querySelector(':scope>.cell-tag') : null;
      // Ô đang gợi ý giá booking mà bảng giá chưa có giá: gợi ý đó giúp được nhiều hơn, lý do của bảng giá để ở chữ rê chuột.
      if (label?.matches('.booking-fill') && !row.ready) continue;
      if (label) { label.className = `cell-tag ${cls}`; label.textContent = say; }
      else if (say || tag) cell.insertAdjacentHTML('beforeend', `<small class="${cls}">${escape(say || tag)}</small>`);
      if (row.differs) cell.classList.add('price-differs');
    }
    const reapply = confirmIds('reapply').length;
    const strip = reapply && confirm?.kind !== 'reapply'
      ? `<div class="price-strip">Bảng giá đã đổi: <strong>${reapply}</strong> chuyến đang ghi theo giá cũ của bảng. <button type="button" class="price-reapply-open">Áp lại giá mới</button></div>` : '';
    root.querySelector('.book-tasks')?.insertAdjacentHTML('beforeend', strip);
    root.querySelector('.book-bar')?.insertAdjacentHTML('afterend', confirmPanel());
  };
  function confirmPanel() {
    if (!confirm) return '';
    const count = confirm.ids.length;
    const trips = tripsOf();
    const months = [...new Set(confirm.ids.map(id => monthKey(trips.get(id)?.month)).filter(Boolean))].sort()
      .map(key => `tháng ${monthLabel(key)}`).join(', ');
    const head = confirm.kind === 'ready'
      ? `<strong>Điền giá theo bảng cho ${count} chuyến${months ? ` ${escape(months)}` : ''}?</strong> Tổng còn nợ tăng <strong>${fmt(status.ready_total_vnd)} đ</strong>.`
      : `<strong>Áp lại giá mới của bảng cho ${count} chuyến${months ? ` ${escape(months)}` : ''}?</strong> Đơn giá các chuyến này đổi theo bảng.`;
    const rows = confirm.ids.map(id => {
      const trip = trips.get(id) ?? {};
      const lookup = lookupOf(id);
      return `<tr><td>${escape(trip.container ?? '')}</td><td>${trip.event_date ? escape(dateText(trip.event_date)) : ''}</td><td>${escape(trip.origin ?? '')}</td><td>${escape(trip.destination ?? '')}</td><td>${escape(trip.shipper || '–')}</td>
        ${confirm.kind === 'reapply' ? `<td class="num">${fmt(trip.unit_price_vnd)}</td>` : ''}<td class="num">${fmt(lookup.unit_price_vnd)}</td><td>${TIER[lookup.tier] ?? ''}</td></tr>`;
    }).join('');
    return `<div class="price-panel confirm" role="region" aria-label="Xác nhận điền giá theo bảng"><p>${head} Phiếu thu tự phân bổ lại theo nợ cũ trước.</p>
      <div class="price-confirm-list"><table><thead><tr><th>Số container</th><th>Ngày chuyến</th><th>Nơi đi</th><th>Nơi đến</th><th>Shipper</th>${confirm.kind === 'reapply' ? '<th class="num">Đang ghi</th>' : ''}<th class="num">Đơn giá theo bảng</th><th>Loại giá</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="price-actions"><button type="button" class="price-table-write primary">${confirm.kind === 'ready' ? `Điền ${count} giá` : `Áp ${count} giá`}</button><button type="button" class="price-table-cancel">Thôi</button></div></div>`;
  }
  async function post(path, body) {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let result = {};
    try { result = await response.json(); } catch { /* lỗi không có thân */ }
    return { ok: response.ok, result };
  }
  async function writeApply(button) {
    if (sending || !confirm) return;
    if (api.hasPending()) { showNotice('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.'); return; }
    sending = true; button.disabled = true;
    const { ids, kind } = confirm;
    let outcome;
    try {
      outcome = await post('/api/v7/price-table/apply', { customer_id: customerId, expected_version: ctx.snapshot.version,
        idempotency_key: crypto.randomUUID(), trip_ids: ids });
    } catch {
      sending = false; button.disabled = false;
      showNotice('Chưa rõ kết quả điền giá. Tải lại sổ để kiểm tra trước khi thử lại.');
      return;
    }
    sending = false;
    confirm = null;
    try { await api.read(); } catch { showNotice('Đã gửi lệnh điền giá; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
    showNotice(outcome.ok ? `Đã ${kind === 'ready' ? 'điền giá' : 'áp lại giá'} theo bảng cho ${ids.length} chuyến.`
      : `Chưa điền giá nào. ${outcome.result.message || 'Tải lại sổ rồi thử lại.'}`);
  }

  // ---- Khung Bảng giá: ma trận nơi đi × đợt giá (BANG-GIA-05, BANG-GIA-07, specs/v7-bang-gia-ma-tran.md) ----
  // Hàng = cặp Nơi đi · Nơi đến; cột = một đợt (Từ ngày, Đến ngày) như server lưu, mỗi đợt một cặp ô Giá khách | Giá TT.
  // Đợt mới nhất đứng sát tên nơi đi để so với các đợt cũ bên phải; trong mã, `sorted()` vẫn là ngày tăng dần.
  // Trang chỉ sắp xếp và kiểm dạng dữ liệu; tra giá, đổi giá chuyến và tiền vẫn do server (BANG-GIA-02).
  const TIERS = ['khach', 'tt'];
  const shownMax = () => (globalThis.matchMedia?.('(min-width: 1600px)').matches ? 4 : 3);   // số đợt mới nhất hiện mặc định
  // side: khối phải là 'ship' (danh sách shipper) hoặc 'period' (ngày của một đợt); den: có cột Nơi đến; tried: đã bấm lưu một
  // lần nên báo cả chỗ còn thiếu; names: thứ tự shipper đang hiện, đổi giá thì tên đứng yên.
  const freshUi = () => ({ side: 'ship', period: null, showAll: false, den: false, tried: false, names: [] });
  let ui = freshUi();
  let failed = false;           // đọc bảng giá lỗi: không cho sửa
  let original = null;          // bảng giá như server trả lúc mở, để bước xem lại nói bảng đổi gì
  let review = null;            // bước Xem lại trước khi lưu: { body, result, unknown }
  let errorList = [];
  const layer = () => {
    if (typeof document.createElement !== 'function') return { hidden: true, innerHTML: '', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], contains: () => false };
    const element = document.createElement('div');
    element.className = 'price-table-dialog';
    element.hidden = true;
    element.setAttribute('role', 'dialog');
    element.setAttribute('aria-modal', 'true');
    element.setAttribute('aria-label', 'Bảng giá của sổ');
    document.body.append(element);
    return element;
  };
  const dialog = layer();
  const $ = selector => dialog.querySelector(selector);
  const dmy = iso => iso ? dateText(iso) : '';
  // Ngày dạng d/m/yyyy hoặc dd/mm/yyyy (như Sheet hiện) → yyyy-mm-dd; sai thì null.
  function isoOf(text) {
    const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(String(text ?? '').trim());
    if (!match) return null;
    const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return date.toISOString().slice(0, 10);
  }
  const addDays = (iso, days) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + days)).toISOString().slice(0, 10);
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // Giá gõ/dán: "60,000,000", "60.000.000" hoặc "60000000"; trống hoặc "-" là chưa có giá (không phải 0). Sai thì throw.
  function priceOf(text) {
    const value = String(text ?? '').trim();
    if (!value || /^[-–—]$/.test(value)) return null;
    return model.parseVnd(value).toString();
  }
  const priceOk = text => { try { priceOf(text); return true; } catch { return false; } };
  const dateTidy = text => { const iso = isoOf(text); return iso ? dmy(iso) : String(text ?? '').trim(); };
  const priceTidy = text => { try { const price = priceOf(text); return price == null ? '' : fmt(price); } catch { return String(text ?? '').trim(); } };
  const cellKey = (row, period) => `${row.uid}|${period.uid}`;
  const cellOf = (row, period) => form.cells.get(cellKey(row, period)) ?? { khach: '', tt: '' };
  const hasPrice = cell => Boolean(cell && (String(cell.khach).trim() || String(cell.tt).trim()));
  const named = row => Boolean(keyOf(row.kho) || keyOf(row.den));
  const used = row => named(row) || form.periods.some(period => hasPrice(form.cells.get(cellKey(row, period))));
  function setCell(row, period, tier, value, base) {
    const key = cellKey(row, period);
    const cell = form.cells.get(key) ?? { khach: '', tt: '' };
    cell[tier] = value;
    form.cells.set(key, cell);
    if (base !== undefined) { const old = form.base.get(key) ?? { khach: '', tt: '' }; old[tier] = base; form.base.set(key, old); }
  }
  const sortKey = period => [isoOf(period.from) ?? '9999-99-99', String(period.to).trim() ? (isoOf(period.to) ?? '9999-99-99') : '9999-12-31'];
  const sorted = () => [...form.periods].sort((a, b) => {
    const [x, y] = [sortKey(a), sortKey(b)];
    return x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]) || a.uid - b.uid;
  });
  // Nhãn đợt: "15/09 – 09/10/2026", cùng năm thì bỏ năm ở Từ ngày; Đến ngày trống thì "Từ 10/10/2026".
  function periodLabel(period) {
    const from = isoOf(period.from), to = String(period.to).trim() ? isoOf(period.to) : '';
    if (!from) return period.from.trim() ? `Từ ${period.from.trim()}` : period.fresh ? 'Giá mới' : 'Chưa có Từ ngày';
    if (to === '') return `Từ ${dmy(from)}`;
    if (!to) return `${dmy(from)} – ${period.to.trim()}`;
    return `${from.slice(0, 4) === to.slice(0, 4) ? dmy(from).slice(0, 5) : dmy(from)} – ${dmy(to)}`;
  }
  const freshOne = () => form.periods.find(period => period.fresh);   // giá mới đang nhập, mỗi lúc một đợt
  const shortDate = period => isoOf(period.from) ? dmy(isoOf(period.from)) : period.from.trim() || 'mới';

  function fromServer(table) {
    const aliases = new Map((table?.locations ?? []).map(item => [keyOf(item.name), item.aliases ?? []]));
    const order = new Map((table?.locations ?? []).map((item, index) => [keyOf(item.name), index]));
    const next = { rows: [], periods: [], cells: new Map(), base: new Map(), ships: [...new Set((table?.tt_shippers ?? []).map(keyOf).filter(Boolean))], aliases };
    const byPair = new Map();
    for (const item of [...(table?.periods ?? [])].sort((a, b) => String(a.valid_from).localeCompare(String(b.valid_from)))) {
      const period = { uid: nextUid++, from: dmy(item.valid_from), to: dmy(item.valid_to), fresh: false, closes: [] };
      next.periods.push(period);
      for (const rate of item.rates ?? []) {
        const key = `${keyOf(rate.location)}|${keyOf(rate.destination)}`;
        if (!byPair.has(key)) byPair.set(key, { uid: nextUid++, kho: keyOf(rate.location), den: keyOf(rate.destination) });
        const cellId = `${byPair.get(key).uid}|${period.uid}`;
        for (const map of [next.cells, next.base]) { const cell = map.get(cellId) ?? { khach: '', tt: '' }; cell[rate.tier] = fmt(rate.unit_price_vnd); map.set(cellId, cell); }
      }
    }
    next.rows = [...byPair.values()].sort((a, b) => (order.get(a.kho) ?? 1e9) - (order.get(b.kho) ?? 1e9) || a.kho.localeCompare(b.kho)
      || (a.den ? 1 : 0) - (b.den ? 1 : 0) || a.den.localeCompare(b.den));
    return next;
  }
  // Bảng gửi server: mỗi cột còn giá là một đợt (cột cùng ngày gộp làm một); tên khác của nơi đi giữ như đã lưu.
  function payload() {
    const locations = new Map(), periods = new Map();
    // Nơi đi theo thứ tự hàng trên lưới, chỉ nơi đi còn ít nhất một giá.
    for (const row of form.rows) {
      const key = keyOf(row.kho);
      if (key && !locations.has(key) && form.periods.some(period => hasPrice(form.cells.get(cellKey(row, period))))) locations.set(key, { name: key, aliases: form.aliases.get(key) ?? [] });
    }
    for (const period of sorted()) {
      const from = isoOf(period.from), to = String(period.to).trim() ? isoOf(period.to) : null;
      for (const row of form.rows) {
        const key = keyOf(row.kho);
        const cell = form.cells.get(cellKey(row, period));
        if (!key || !hasPrice(cell)) continue;
        const periodKey = `${from}|${to}`;
        if (!periods.has(periodKey)) periods.set(periodKey, { valid_from: from, valid_to: to, rates: [] });
        for (const tier of TIERS) {
          const price = priceOf(cell[tier]);
          if (price != null) periods.get(periodKey).rates.push({ location: key, destination: keyOf(row.den), tier, unit_price_vnd: price });
        }
      }
    }
    return { tt_shippers: [...new Set(form.ships.map(keyOf).filter(Boolean))], locations: [...locations.values()],
      periods: [...periods.values()].sort((a, b) => a.valid_from.localeCompare(b.valid_from)) };
  }
  // Hình dạng để biết còn thay đổi chưa lưu: tập (đợt, nơi đi, nơi đến, loại giá, giá) đã chuẩn hóa và danh sách shipper TT.
  function shapeOf(value) {
    const items = [];
    for (const period of value.periods) for (const row of value.rows) {
      const cell = value.cells.get(cellKey(row, period));
      for (const tier of TIERS) if (cell && String(cell[tier]).trim()) items.push([dateTidy(period.from), dateTidy(period.to), keyOf(row.kho), keyOf(row.den), tier, priceTidy(cell[tier])].join('|'));
    }
    return JSON.stringify([items.sort(), [...new Set(value.ships.map(keyOf).filter(Boolean))].sort()]);
  }
  const editedCell = (row, period, tier) => priceTidy(cellOf(row, period)[tier]) !== priceTidy((form.base.get(cellKey(row, period)) ?? {})[tier]);
  const editedCount = () => { let n = 0; for (const period of form.periods) for (const row of form.rows) for (const tier of TIERS) if (editedCell(row, period, tier)) n += 1; return n; };

  // Kiểm cả bảng như server: ngày của đợt, giá từng ô, hàng thiếu/trùng nơi đi, trùng ngày cùng nơi đi + nơi đến + loại giá
  // (BANG-GIA-04 mục 4). Lỗi gắn vào đúng ô / đầu cột, kèm danh sách lỗi bằng chữ trên lưới.
  function check() {
    const cells = new Map(), rows = new Map(), periods = new Map(), list = [];
    const where = row => `${keyOf(row.kho) || 'Hàng không tên'}${keyOf(row.den) ? ` → ${keyOf(row.den)}` : ''}`;
    for (const period of form.periods) {
      const from = isoOf(period.from), to = String(period.to).trim() ? isoOf(period.to) : '';
      const late = period.fresh ? form.periods.filter(item => period.closes.includes(item.uid)).map(item => isoOf(item.from) ?? '').sort().at(-1) : '';
      let text = '';
      if (!String(period.from).trim()) {
        if (period.fresh && !ui.tried) continue;   // vừa bấm "Giá mới từ ngày…", đang gõ ngày: chưa phải lỗi
        text = 'Thiếu Từ ngày';
      } else if (!from) text = 'Từ ngày sai';
      else if (late && late >= from) text = `Phải sau ${dmy(late)}`;
      else if (to === null) text = 'Đến ngày sai';
      else if (to && to < from) text = 'Đến trước Từ ngày';
      if (text) { periods.set(period.uid, text); list.push({ text: `Đợt ${periodLabel(period)}: ${text}`, period: period.uid }); }
    }
    const seen = new Map();
    form.rows.forEach((row, index) => {
      if (!used(row)) return;
      const key = `${keyOf(row.kho)}|${keyOf(row.den)}`;
      if (!keyOf(row.kho)) { rows.set(row.uid, 'Thiếu Nơi đi'); list.push({ text: `Hàng ${index + 1}: thiếu Nơi đi`, row: row.uid }); }
      else if (seen.has(key)) { rows.set(row.uid, 'Hai hàng trùng'); list.push({ text: `${where(row)} có hai hàng`, row: row.uid }); }
      else seen.set(key, row);
      for (const period of form.periods) for (const tier of TIERS) {
        if (priceOk(cellOf(row, period)[tier])) continue;
        cells.set(`${row.uid}|${period.uid}|${tier}`, 'sai');
        list.push({ text: `${where(row)}, đợt ${shortDate(period)}: ${tier === 'khach' ? 'Giá khách' : 'Giá TT'} sai`, cell: [row.uid, period.uid, tier] });
      }
    });
    // Trùng ngày: chỉ xét đợt có ngày đúng, trong cùng một hàng (hàng là cặp nơi đi + nơi đến) và cùng loại giá.
    const ranges = form.periods.filter(period => !periods.has(period.uid) && isoOf(period.from))
      .map(period => ({ period, from: isoOf(period.from), to: String(period.to).trim() ? isoOf(period.to) : '9999-12-31' }));
    for (const row of form.rows) {
      if (!keyOf(row.kho) || rows.has(row.uid)) continue;
      for (const tier of TIERS) {
        const have = ranges.filter(item => String(cellOf(row, item.period)[tier]).trim());
        for (let i = 0; i < have.length; i += 1) for (let j = i + 1; j < have.length; j += 1) {
          const [a, b] = [have[i], have[j]];
          if (!(a.from <= b.to && b.from <= a.to)) continue;
          const [first, second] = a.from <= b.from ? [a.period, b.period] : [b.period, a.period];
          cells.set(`${row.uid}|${a.period.uid}|${tier}`, 'trùng'); cells.set(`${row.uid}|${b.period.uid}|${tier}`, 'trùng');
          if (!periods.has(second.uid)) periods.set(second.uid, `Trùng ngày đợt ${shortDate(first)}`);
          if (!periods.has(first.uid)) periods.set(first.uid, `Trùng ngày đợt ${shortDate(second)}`);
          list.push({ text: `${where(row)}: đợt ${shortDate(second)} trùng ngày đợt ${shortDate(first)} (${TIER[tier]})`, cell: [row.uid, second.uid, tier] });
        }
      }
    }
    return { cells, rows, periods, list, size: list.length };
  }
  function periodState(period, errors) {
    if (errors.periods.has(period.uid)) return ['bad', errors.periods.get(period.uid)];
    if (period.fresh) return ['fresh', isoOf(period.from) ? 'giá mới' : ''];
    const from = isoOf(period.from), to = String(period.to).trim() ? isoOf(period.to) : '';
    const now = today();
    if (from > now) return ['future', 'sắp áp dụng'];
    return to && to < now ? ['old', ''] : ['now', 'đang dùng'];   // hết hạn: chữ xám và Đến ngày đã nói đủ
  }
  // Đợt đang làm việc: đợt mới đang nhập, không thì đợt đang dùng mới nhất, không thì đợt cuối.
  function mainPeriod(errors) {
    const all = sorted().reverse();
    return freshOne() ?? all.find(period => periodState(period, errors)[0] === 'now') ?? all[0];
  }
  // Cột hiện: các đợt mới nhất, cộng đợt đang chọn và đợt có lỗi; "Xem N đợt cũ hơn" mở hết. Trả theo ngày tăng dần.
  function visiblePeriods(errors) {
    const all = sorted();
    if (ui.showAll || all.length <= shownMax()) return { shown: all, hidden: 0 };
    const keep = new Set(all.slice(-shownMax()).map(period => period.uid));
    for (const period of all) if (period.uid === ui.period || errors.periods.has(period.uid) || period.fresh) keep.add(period.uid);
    const shown = all.filter(period => keep.has(period.uid));
    return { shown, hidden: all.length - shown.length };
  }
  // Ô khác đợt liền trước (đợt cũ hơn gần nhất có giá của cùng hàng) thì đậm ở cột đang dùng.
  function changedFromPrevious(row, period, tier, order) {
    const value = priceTidy(cellOf(row, period)[tier]);
    if (!value) return false;
    for (let i = order.indexOf(period) - 1; i >= 0; i -= 1) {
      const previous = form.cells.get(cellKey(row, order[i]));
      if (hasPrice(previous)) return priceTidy(previous[tier]) !== value;
    }
    return false;
  }

  async function openDialog() {
    form = fromServer(null);
    original = null; review = null;
    ui = freshUi();
    loading = true;
    bar = { kind: 'info', text: 'Đang đọc bảng giá…' };
    savedShape = shapeOf(form);
    dialog.hidden = false;
    render();
    try {
      const data = await CongNoNet.fetchJson(`/api/v7/price-table?customer=${encodeURIComponent(customerId)}`, { what: 'bảng giá' });
      if (!data?.price_table) throw Error('Không đọc được bảng giá.');
      form = fromServer(data.price_table);
      original = data.price_table;
      bookShippers = Array.isArray(data.book_shippers) ? data.book_shippers : [];
      savedShape = shapeOf(form);
      bar = null;
    } catch (error) { bar = { kind: 'bad', text: CongNoNet.messageOf(error, 'Không đọc được bảng giá.') }; loading = false; failed = true; render(); return; }
    loading = false;
    render();
    $('.price-grid-title')?.focus();
  }
  function closeDialog() { form = null; review = null; bar = null; loading = false; failed = false; dialog.hidden = true; dialog.innerHTML = ''; root.querySelector('.price-table-open')?.focus(); ctx.redraw(); }
  const dirty = () => form && !loading && !failed && shapeOf(form) !== savedShape;
  function requestClose() {
    if (dirty()) { bar = { kind: 'ask' }; renderBar(); $('.price-bar .primary')?.focus(); return; }
    closeDialog();
  }
  const shipCount = name => bookShippers.find(item => keyOf(item.name) === keyOf(name))?.trip_count ?? 0;
  // Vẽ lại cả khung, giữ con trỏ ở ô đang đứng (ô giá, ô nơi đi, ô ở khối phải).
  function focusKey() {
    const el = document.activeElement;
    if (!el || !dialog.contains(el)) return null;
    const d = el.dataset ?? {};
    if (d.tier) return `input[data-row="${d.row}"][data-per="${d.per}"][data-tier="${d.tier}"]`;
    if (d.f) return `input[data-row="${d.row}"][data-f="${d.f}"]`;
    return el.id ? `#${el.id}` : null;
  }
  function rerender() {
    const key = focusKey();
    render();
    if (key) $(key)?.focus();
  }

  // Đầu khung: một nút; đang nhập giá mới thì chỗ đó là ô ngày.
  function headAction() {
    const fresh = freshOne();
    return fresh ? `<label for="price-new-from">Giá mới từ ngày</label><input id="price-new-from" class="price-new-from" value="${escape(fresh.from)}" placeholder="dd/mm/yyyy" inputmode="numeric" autocomplete="off">
        <button type="button" class="price-period-drop" data-per="${fresh.uid}">Bỏ giá mới</button>`
      : '<button type="button" class="price-new-open primary">Giá mới từ ngày…</button>';
  }
  // Bề rộng cột Nơi đi theo tên dài nhất, đo bằng phông đang dùng: phông mỗi máy rộng khác nhau. 28 là lề hai bên của ô.
  function nameWidth() {
    const pen = document.createElement('canvas').getContext('2d');
    pen.font = `600 16px ${getComputedStyle(dialog).fontFamily}`;
    return Math.ceil(Math.max(0, ...form.rows.map(row => pen.measureText(row.kho.toUpperCase()).width))) + 28;
  }
  const CLOSE = '<button type="button" class="price-table-close" aria-label="Đóng">×</button>';
  function render() {
    if (!form) return;
    const title = `<h2 class="price-grid-title" tabindex="-1">Bảng giá <span class="pm-book">${escape(live.customerName?.(customerId) ?? 'sổ khách')}</span></h2>`;
    if (review) { renderReview(); return; }
    if (loading || failed) {
      dialog.innerHTML = `<div class="price-table-panel"><header>${title}${CLOSE}</header><div class="price-bar"></div></div>`;
      renderBar();
      return;
    }
    const errors = check();
    ui.den ||= form.rows.some(row => keyOf(row.den));
    const scrolls = ['.pm-scroll', '.pm-ships'].map(selector => [selector, $(selector)?.scrollTop ?? 0, $(selector)?.scrollLeft ?? 0]);
    const empty = !form.rows.length && !form.periods.length;
    const columns = empty ? 3 : visiblePeriods(errors).shown.length;
    dialog.innerHTML = `<div class="price-table-panel${ui.den ? ' has-den' : ''}" style="--n:${columns};--ten:${nameWidth()}px"><header>${title}${headAction()}${CLOSE}</header>${outsideStrip()}
      <div class="pm-body">${empty ? helpBox() : `<div class="pm-scroll">${grid(errors)}</div>`}
        <aside class="pm-side" aria-label="${ui.side === 'ship' ? 'Shipper tính theo giá nào' : 'Đợt giá'}">${side(errors)}</aside></div>
      <div class="price-bar"></div><div class="pm-errors" role="alert"></div>
      <footer class="price-foot" hidden><span class="price-dirty"></span><button type="button" class="price-revert">Bỏ thay đổi</button><button type="button" class="price-table-save primary">Xem lại và lưu</button></footer></div>`;
    for (const [selector, top, left] of scrolls) { const box = $(selector); if (box) { box.scrollTop = top; box.scrollLeft = left; } }
    renderBar();
    updateGrid(errors);
  }
  // Dải "nơi đi ngoài bảng" (BANG-GIA-05, người dùng chốt 13/11/2026): chuyến chưa có giá vì server tra ra UNKNOWN_LOCATION,
  // gom theo nơi đi chưa có hàng trên lưới. Nút chỉ thêm hàng trống để gõ giá; không tự điền giá, không ghi gì cho tới khi lưu.
  function outsideOrigins() {
    const trips = tripsOf();
    const have = new Set(form.rows.map(row => keyOf(row.kho)).filter(Boolean));
    const counts = new Map();
    for (const row of status?.trips ?? []) {
      const trip = trips.get(row.trip_id);
      if (row.lookup?.reason !== 'UNKNOWN_LOCATION' || row.unit_price_vnd != null || !trip || trip.deleted) continue;
      const key = keyOf(trip.origin);
      if (key && !have.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }
  function outsideStrip() {
    const origins = outsideOrigins();
    if (!origins.length) return '';
    const total = origins.reduce((sum, [, count]) => sum + count, 0);
    const shown = origins.slice(0, 5).map(([name, count]) => `${escape(name)} (${count} chuyến)`).join(', ');
    return `<div class="pm-outside" role="status"><span>${total} chuyến chưa có giá vì nơi đi ngoài bảng: ${shown}${origins.length > 5 ? `, và ${origins.length - 5} nơi đi khác` : ''}.</span>
      <button type="button" class="price-outside-add">Thêm ${origins.length} nơi đi này</button></div>`;
  }
  const SHEET_PICTURE = `<table class="price-sheet" aria-hidden="true"><tr><td class="s">EFFECTIVE FROM</td><td class="s">EFFECTIVE TO</td><td class="s">LOCATION</td><td class="s">… PRICE</td><td class="s r">TT PRICE</td><td class="g"></td><td class="o">SHIPPER ÁP GIÁ TT</td></tr>
      <tr><td class="s">15/09/2026</td><td class="s">09/10/2026</td><td class="s">LONG AN</td><td class="s n">58,000,000</td><td class="s r n">72,000,000</td><td class="g"></td><td class="o">TÊN SHIPPER</td></tr>
      <tr><td class="s">10/10/2026</td><td class="s"></td><td class="s">LONG AN</td><td class="s n">58,000,000</td><td class="s r n">66,000,000</td><td class="g"></td><td class="o"></td></tr></table>`;
  function helpBox() {
    return `<div class="price-help"><div><p><strong>Sổ này chưa có bảng giá.</strong> Trên Sheet chọn vùng bảng giá như hình (kèm cột SHIPPER ÁP GIÁ TT nếu có), Ctrl+C, rồi dán vào ô dưới.</p>
      <textarea class="pm-paste" id="pm-paste-main" rows="3" placeholder="Bấm vào đây rồi Ctrl+V" aria-label="Dán vùng bảng giá từ Sheet" spellcheck="false"></textarea></div>${SHEET_PICTURE}</div>`;
  }
  function grid(errors) {
    const { shown, hidden } = visiblePeriods(errors);
    const columns = [...shown].reverse();
    const main = mainPeriod(errors);
    const states = new Map(columns.map(period => [period.uid, periodState(period, errors)]));
    // Cột tô xanh: giá mới đang nhập; không có thì đợt đang dùng (có thể hai đợt nếu phủ nơi đi khác nhau).
    const tinted = period => (main?.fresh ? period === main : states.get(period.uid)[0] === 'now');
    const klass = period => `st-${states.get(period.uid)[0]}${tinted(period) ? ' cur' : ''}`;
    // "chưa có" chỉ ở đợt đang làm việc, khi loại giá đó có dùng và không đợt đang dùng nào khác giữ giá của hàng.
    const inUse = main?.fresh ? [main] : form.periods.filter(period => period === main || periodState(period, errors)[0] === 'now');
    const priced = (row, period, tier) => Boolean(String(cellOf(row, period)[tier]).trim());
    const tierUsed = new Map(TIERS.map(tier => [tier, Boolean(main) && form.rows.some(row => priced(row, main, tier))]));
    const missing = (row, period, tier) => period === main && tierUsed.get(tier) && named(row) && !inUse.some(item => item !== main && priced(row, item, tier));
    const head1 = columns.map(period => `<th colspan="2" class="ph ${klass(period)}" data-per="${period.uid}"><button type="button" class="pm-period" data-per="${period.uid}" aria-label="Sửa ngày đợt ${escape(periodLabel(period))}">
        <span class="pd">${escape(periodLabel(period))}</span><span class="ps">${escape(states.get(period.uid)[1])}</span></button></th>`).join('');
    const head2 = columns.map(period => `<th class="num sep ${klass(period)}">Giá khách</th><th class="num ${klass(period)}">Giá TT</th>`).join('');
    const body = form.rows.map(row => {
      const label = `${keyOf(row.kho) || 'hàng mới'}${keyOf(row.den) ? ` → ${keyOf(row.den)}` : ''}`;
      return `<tr data-row="${row.uid}"><th class="pk" scope="row"><input data-row="${row.uid}" data-f="kho" value="${escape(row.kho)}" title="${escape(row.kho)}" placeholder="Nơi đi" aria-label="Nơi đi" autocomplete="off" spellcheck="false"></th>
        ${ui.den ? `<td class="pn"><input data-row="${row.uid}" data-f="den" value="${escape(row.den)}" title="${escape(row.den)}" aria-label="Nơi đến của ${escape(keyOf(row.kho) || 'hàng mới')}" autocomplete="off" spellcheck="false"></td>` : ''}
        <td class="px"><button type="button" class="price-row-drop" data-row="${row.uid}" aria-label="Bỏ hàng ${escape(label)}">×</button></td>
        ${columns.map(period => TIERS.map(tier => { const miss = missing(row, period, tier);
          return `<td class="pc ${klass(period)}${tier === 'khach' ? ' sep' : ''}"><input class="num${miss ? ' miss' : ''}" data-row="${row.uid}" data-per="${period.uid}" data-tier="${tier}" value="${escape(cellOf(row, period)[tier])}" placeholder="${miss ? 'chưa có' : '—'}"
            aria-label="${tier === 'tt' ? 'Giá TT' : 'Giá khách'} ${escape(label)} đợt ${escape(periodLabel(period))}" autocomplete="off" spellcheck="false" inputmode="numeric"></td>`; }).join('')).join('')}</tr>`;
    }).join('');
    const older = hidden ? `<button type="button" class="pm-older">Xem ${hidden} đợt cũ hơn ›</button>`
      : ui.showAll && form.periods.length > shownMax() ? `<button type="button" class="pm-older">Chỉ xem ${shownMax()} đợt mới nhất</button>` : '';
    return `<table class="pm-grid"><colgroup><col class="ck">${ui.den ? '<col class="cn">' : ''}<col class="cx">${columns.map(() => '<col class="cc"><col class="cc">').join('')}</colgroup>
      <thead><tr><th class="pk" rowspan="2">Nơi đi</th>${ui.den ? '<th class="pn" rowspan="2">Nơi đến</th>' : ''}<th class="px" rowspan="2"></th>${head1}</tr><tr>${head2}</tr></thead><tbody>${body}</tbody>
      <tfoot><tr><td colspan="${2 + (ui.den ? 1 : 0) + columns.length * 2}"><div class="pm-more"><button type="button" class="price-row-add">+ Thêm nơi đi</button>${ui.den ? ''
        : '<button type="button" class="pm-den-add">+ Cột nơi đến</button>'}<span class="price-grow"></span>${older}</div></td></tr></tfoot></table>`;
  }
  // Một danh sách shipper: lúc mở thì giá TT trước, rồi nhiều chuyến trước; tên thêm sau đứng đầu để thấy ngay.
  const isTt = name => form.ships.some(ship => keyOf(ship) === keyOf(name));
  function shipNames() {
    const all = new Set([...form.ships, ...bookShippers.map(item => item.name)].map(keyOf).filter(Boolean));
    const added = [...all].filter(name => !ui.names.includes(name)).sort((a, b) => Number(isTt(b)) - Number(isTt(a)) || shipCount(b) - shipCount(a) || a.localeCompare(b));
    ui.names = [...added, ...ui.names];
    return ui.names;
  }
  function side(errors) {
    const period = ui.side === 'period' && form.periods.find(item => item.uid === ui.period);
    if (period) {
      const count = form.rows.filter(row => hasPrice(form.cells.get(cellKey(row, period)))).length;
      const error = errors.periods.get(period.uid);
      const date = (field, label, hint) => `<label for="pm-${field}">${label}</label><input id="pm-${field}" class="pm-date" data-pf="${field}" value="${escape(period[field])}" placeholder="${hint}" inputmode="numeric" autocomplete="off">`;
      return `<div class="pm-dates"><h3>${period.fresh ? 'Giá mới' : 'Đợt giá'}</h3>${period.fresh ? '' : date('from', 'Từ ngày', 'dd/mm/yyyy')}${date('to', 'Đến ngày', 'trống = còn dùng')}
        <p class="pm-error"${error ? '' : ' hidden'}>${escape(error ?? '')}</p><p class="pm-note">${count} nơi đi có giá trong đợt này.</p>
        <div class="pm-side-actions"><button type="button" class="price-period-drop" data-per="${period.uid}">Bỏ đợt này</button><button type="button" class="pm-side-close primary">Xong</button></div></div>`;
    }
    const rows = shipNames().map(name => {
      const count = shipCount(name), tt = isTt(name), like = tt ? null : lookalike(name, form.ships);
      return `<li><span class="pm-name">${escape(name)}</span><span class="${count ? 'pm-count' : 'pm-count none'}">${count ? `${count} chuyến` : 'chưa có chuyến'}</span>
        <span class="pm-seg" role="group" aria-label="${escape(name)} tính theo giá">${TIERS.map(tier => `<button type="button" class="price-ship-tier ${tier}" data-name="${escape(name)}" data-gia="${tier}" aria-pressed="${(tier === 'tt') === tt}">${tier === 'tt' ? 'TT' : 'Khách'}</button>`).join('')}</span>${like
          ? `<span class="pm-like">Gần giống ${escape(like)}</span>` : ''}</li>`;
    }).join('');
    return `<h3 class="pm-side-head">Shipper <span>Tính theo giá</span></h3>${rows ? `<ul class="pm-ships">${rows}</ul>` : ''}${bookShippers.length ? ''
      : '<p class="pm-note">Chuyến trong sổ chưa có tên shipper: mọi chuyến lấy giá khách.</p>'}
      <div class="pm-ship-add"><input id="pm-ship-new" class="pm-ship-new" placeholder="Shipper chưa có trong sổ" aria-label="Shipper chưa có trong sổ, thêm vào giá TT" autocomplete="off" spellcheck="false"><button type="button" class="price-ship-add">Thêm</button></div>`;
  }
  // Câu báo, câu hỏi, lỗi và nút lưu đều ở chân khung: hiện hay tắt thì bảng giá phía trên đứng yên.
  function renderBar() {
    const box = $('.price-bar'), foot = $('.price-foot');
    if (!box) return;
    if (foot) foot.hidden = bar?.kind === 'ask' || foot.dataset.on !== '1';
    if (bar?.kind === 'ask') box.innerHTML = '<div class="price-msg ask" role="alert"><span>Bảng giá có thay đổi chưa lưu.</span><button type="button" class="price-stay">Ở lại</button><button type="button" class="price-discard">Bỏ thay đổi</button><button type="button" class="price-table-save primary">Xem lại và lưu</button></div>';
    else box.innerHTML = bar ? `<div class="price-msg ${bar.kind}" role="${bar.kind === 'bad' ? 'alert' : 'status'}"><span>${escape(bar.text)}</span>${bar.undo ? '<button type="button" class="price-undo">Hoàn tác</button>' : ''}${loading || failed ? '' : '<button type="button" class="price-msg-close">Đóng</button>'}</div>` : '';
  }
  const setBar = (kind, text) => { bar = { kind, text }; renderBar(); };
  // Bỏ hàng, bỏ đợt, bỏ mọi thay đổi: làm luôn, kèm Hoàn tác cho tới lần sửa kế tiếp. Chưa ghi gì lên máy chủ.
  function undoable(text, change) {
    const undo = structuredClone(form);
    change();
    bar = { kind: 'info', text, undo };
    render();
    $('.price-grid-title')?.focus();
  }
  // Đang gõ: cập nhật màu ô, chữ ở đầu cột, danh sách lỗi, trạng thái lưu tại chỗ, không vẽ lại ô nhập.
  function updateGrid(errors = check()) {
    const order = sorted();
    const byUid = new Map(form.rows.map(row => [row.uid, row]));
    const periods = new Map(form.periods.map(period => [period.uid, period]));
    for (const input of dialog.querySelectorAll('input[data-tier]')) {
      const row = byUid.get(Number(input.dataset.row)), period = periods.get(Number(input.dataset.per)), tier = input.dataset.tier;
      if (!row || !period) continue;
      const error = errors.cells.get(`${row.uid}|${period.uid}|${tier}`);
      input.classList.toggle('edited', editedCell(row, period, tier));
      input.classList.toggle('changed', changedFromPrevious(row, period, tier, order));
      input.classList.toggle('bad', Boolean(error));
      if (error) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    }
    for (const input of dialog.querySelectorAll('input[data-f="kho"]')) {
      const error = errors.rows.get(Number(input.dataset.row));
      input.classList.toggle('bad', Boolean(error));
      input.title = error ? `${error}: ${input.value}` : input.value;
    }
    for (const th of dialog.querySelectorAll('th.ph')) {
      const period = periods.get(Number(th.dataset.per));
      if (!period) continue;
      const [state, text] = periodState(period, errors);
      th.className = `ph st-${state}${th.classList.contains('cur') ? ' cur' : ''}${ui.period === period.uid ? ' sel' : ''}`;
      th.querySelector('.ps').textContent = text;
      th.querySelector('.pd').textContent = periodLabel(period);
    }
    const box = $('.pm-errors');
    if (box) box.innerHTML = errors.size ? `<strong>Chưa lưu được: ${errors.size} lỗi cần sửa</strong><ul>${errors.list.slice(0, 4).map((item, index) =>
      `<li>${escape(item.text)} <button type="button" class="pm-goto" data-i="${index}">Sửa</button></li>`).join('')}</ul>${errors.size > 4 ? `<span>và ${errors.size - 4} lỗi khác.</span>` : ''}` : '';
    if (box) box.hidden = !errors.size;
    errorList = errors.list;
    const sideError = $('.pm-error');
    if (sideError && ui.period != null) { const text = errors.periods.get(ui.period) ?? ''; sideError.textContent = text; sideError.hidden = !text; }
    const from = $('.price-new-from');
    if (from) { const bad = errors.periods.has(freshOne()?.uid); from.classList.toggle('bad', bad); from.setAttribute('aria-invalid', String(bad)); }
    const foot = $('.price-foot');
    if (!foot) return;
    const isDirty = dirty(), n = editedCount();
    foot.dataset.on = isDirty || errors.size ? '1' : '';
    foot.hidden = bar?.kind === 'ask' || !foot.dataset.on;
    $('.price-dirty').textContent = isDirty ? `Chưa lưu${n ? ` · ${n} ô giá đổi` : ''}` : '';
  }
  function goTo(item) {
    if (!item) return;
    if (item.period != null) {
      if (freshOne()?.uid !== item.period) openPeriod(item.period);
      ($('#pm-from') ?? $('.price-new-from'))?.focus();
      return;
    }
    const [rowUid, periodUid, tier] = item.cell ?? [item.row];
    if (periodUid != null && !visiblePeriods(check()).shown.some(period => period.uid === periodUid)) ui.showAll = true;
    render();
    focusInput(tier ? `input[data-row="${rowUid}"][data-per="${periodUid}"][data-tier="${tier}"]` : `input[data-row="${rowUid}"][data-f="kho"]`);
  }
  function focusInput(selector) {
    const input = $(selector);
    input?.focus();
    input?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  const openPeriod = uid => { ui.side = 'period'; ui.period = uid; render(); };
  function addShips(names) {
    let added = 0;
    for (const name of names) {
      const key = keyOf(name);
      if (!key || /shipper/i.test(key) || form.ships.some(ship => keyOf(ship) === key)) continue;
      form.ships.push(key);
      added += 1;
    }
    return added;
  }
  function rowFor(kho, den) {
    let row = form.rows.find(item => keyOf(item.kho) === kho && keyOf(item.den) === den);
    if (row) return row;
    row = { uid: nextUid++, kho, den };
    // Hàng có nơi đến riêng đứng ngay sau các hàng cùng nơi đi.
    let at = -1;
    form.rows.forEach((item, index) => { if (keyOf(item.kho) === kho) at = index; });
    if (at < 0) { at = form.rows.length; while (at > 0 && !used(form.rows[at - 1])) at -= 1; } else at += 1;
    form.rows.splice(at, 0, row);
    return row;
  }
  function periodFor(from, to) {
    const found = form.periods.find(period => dateTidy(period.from) === from && dateTidy(period.to) === to);
    if (found) return found;
    const period = { uid: nextUid++, from, to, fresh: false, closes: [] };
    form.periods.push(period);
    return period;
  }
  const splitLines = text => String(text).replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').map(line => line.split('\t').map(cell => cell.trim()));
  // Vùng Sheet phẳng (Từ · Đến · Nơi đi · [Nơi đến] · Giá khách · Giá TT, cột shipper sau một cột trống) → gộp vào ma trận:
  // cùng (Từ, Đến) là một đợt, cùng (Nơi đi, Nơi đến) là một hàng; ô cùng đợt cùng hàng bị thay.
  const looksFlat = text => splitLines(text).some(cells => cells.length >= 5 || isoOf(cells[0]));
  function importFlat(text) {
    const names = [], periods = new Set();
    let count = 0;
    for (const cells of splitLines(text)) {
      const withDestination = cells.length === 6 || cells.length >= 8;
      const shipperColumn = cells.length >= 8 ? 7 : 6;
      if (cells[shipperColumn]) names.push(cells[shipperColumn]);
      if (cells[0] && !/\d/.test(cells[0])) continue;   // dòng tiêu đề
      const [from, to, kho, den, khach, tt] = withDestination ? cells : [cells[0], cells[1], cells[2], '', cells[3], cells[4]];
      if (![from, to, kho, den, khach, tt].some(Boolean)) continue;
      const period = periodFor(dateTidy(from), dateTidy(to));
      const row = rowFor(keyOf(kho), keyOf(den));
      setCell(row, period, 'khach', priceTidy(khach));
      setCell(row, period, 'tt', priceTidy(tt));
      periods.add(period.uid);
      count += 1;
    }
    const added = addShips(names);
    ui.side = 'ship'; ui.period = null;
    render();
    if (count || added) setBar('ok', `Đã dán ${[count ? `${count} dòng giá vào ${periods.size} đợt` : '', added ? `${added} shipper áp giá TT` : ''].filter(Boolean).join(' và ')}. Kiểm lại rồi bấm Xem lại và lưu.`);
    else setBar('bad', 'Không thấy dòng giá nào. Trên Sheet chọn từ cột EFFECTIVE FROM tới TT PRICE rồi dán lại.');
  }
  // Dán một khối 1–2 cột vào ô giá: điền xuống từ hàng đang đứng theo thứ tự hàng đang hiện (cột 2 vào ô bên phải).
  function fillDown(el, text) {
    const rows = form.rows;
    const start = rows.findIndex(row => row.uid === Number(el.dataset.row));
    const period = form.periods.find(item => item.uid === Number(el.dataset.per));
    const tiers = el.dataset.tier === 'khach' ? ['khach', 'tt'] : ['tt'];
    const lines = splitLines(text);
    let count = 0;
    lines.forEach((cells, k) => {
      const row = rows[start + k];
      if (!row) return;
      tiers.forEach((tier, c) => { if (c < cells.length) setCell(row, period, tier, priceTidy(cells[c])); });
      count += 1;
    });
    rerender();
    setBar(count < lines.length ? 'bad' : 'ok', count < lines.length ? `Đã dán ${count} dòng; ${lines.length - count} dòng thừa vì hết hàng nơi đi. Thêm nơi đi rồi dán lại phần thừa.`
      : `Đã dán ${count} ô giá vào đợt ${periodLabel(period)}.`);
  }
  // Giá mới từ ngày (Q6 của BANG-GIA-01): bấm là có ngay cột mới sát tên nơi đi, chép giá của các đợt còn dùng để sửa; gõ ngày
  // ở đầu khung thì các đợt đó kết thúc ngày liền trước.
  function newPeriod() {
    const open = form.periods.filter(period => !String(period.to).trim() && isoOf(period.from));
    const period = { uid: nextUid++, from: '', to: '', fresh: true, closes: open.map(item => item.uid) };
    const sources = [...open].sort((a, b) => isoOf(b.from).localeCompare(isoOf(a.from)));
    if (!form.rows.length) form.rows.push({ uid: nextUid++, kho: '', den: '' });
    for (const row of form.rows) {
      const source = sources.find(item => hasPrice(form.cells.get(cellKey(row, item))));
      if (!source) continue;
      const cell = cellOf(row, source);
      for (const tier of TIERS) setCell(row, period, tier, cell[tier], cell[tier]);
    }
    form.periods.push(period);
    Object.assign(ui, { side: 'ship', period: null, tried: false });
    render();
    const box = $('.pm-scroll');
    if (box) box.scrollLeft = 0;
    $('.price-new-from')?.focus();
  }
  // Đang gõ dở ngày thì chưa báo sai; rời ô hay Enter mới báo. Ngày chưa dùng được thì đợt cũ vẫn để còn dùng.
  function setNewFrom(el, final) {
    const period = freshOne();
    if (!period) return;
    if (final) el.value = dateTidy(el.value);
    period.from = final || isoOf(el.value) ? el.value : '';
    const from = isoOf(period.from);
    for (const item of form.periods) if (period.closes.includes(item.uid)) item.to = from && from > (isoOf(item.from) ?? '9') ? dmy(addDays(from, -1)) : '';
    updateGrid();
  }
  // Sửa ngày đợt ở khối phải. Gõ/rời ô chỉ cập nhật tại chỗ (không vẽ lại khi con trỏ đang sang ô kế bên); Enter, "Xong"
  // hoặc đóng khối mới xếp lại cột theo ngày.
  function setPeriodDate(el, final, resort) {
    const period = form.periods.find(item => item.uid === ui.period);
    if (!period) return;
    if (final) el.value = dateTidy(el.value);
    period[el.dataset.pf] = el.value;
    if (resort) rerender(); else updateGrid();
  }

  const failText = result => result.error === 'NO_CHANGE' ? 'Bảng giá không có gì thay đổi.'
    : result.error === 'STALE_LEDGER' ? 'Sổ vừa thay đổi ở nơi khác nên chưa lưu. Chép lại các giá vừa sửa, đóng khung, tải lại sổ rồi sửa lại.'
      : result.message || 'Chưa lưu được bảng giá.';
  // Bước 1 của Lưu (BANG-GIA-05): kiểm tại trang, rồi hỏi server lưu thử (preview_price_table: chạy đúng lệnh lưu rồi hoàn tác)
  // để thấy trước chuyến nào đổi giá, tổng còn nợ đổi bao nhiêu. Trang không tự tính tiền.
  async function startReview() {
    if (sending) return;
    ui.tried = true;
    const errors = check();
    if (errors.size) {
      bar = null; renderBar();
      updateGrid(errors);
      $('.pm-goto')?.focus();
      return;
    }
    const body = { customer_id: customerId, expected_version: ctx.snapshot.version, price_table: payload() };
    review = { body, result: null, unknown: false };
    sending = true;
    render();
    let outcome;
    try { outcome = await post('/api/v7/price-table/preview', { ...body, idempotency_key: crypto.randomUUID() }); } catch { outcome = { ok: false, result: {} }; }
    sending = false;
    if (!review || review.body !== body) return;
    if (outcome.ok) review.result = outcome.result;
    else if (['NO_CHANGE', 'STALE_LEDGER'].includes(outcome.result.error) || /^(INVALID_PRICE_TABLE|PRICE_)/.test(outcome.result.error ?? '')) {
      review = null;
      render();
      setBar('bad', failText(outcome.result));
      return;
    } else review.unknown = true;   // máy chủ chưa tính được: vẫn cho xem bảng đổi gì và lưu, lưu xong báo từng chuyến như cũ
    render();
    $('.price-review-save')?.focus();
  }
  // Bước 2: lưu thật đúng bảng và phiên bản sổ đã xem; sổ đổi giữa chừng thì server trả STALE_LEDGER.
  async function save(button) {
    if (sending || !review) return;
    sending = true; button.disabled = true;
    let outcome;
    try {
      outcome = await post('/api/v7/price-table', { ...review.body, idempotency_key: crypto.randomUUID() });
    } catch {
      sending = false; button.disabled = false;
      review = null; render();
      setBar('bad', 'Chưa rõ đã lưu chưa. Đóng khung, tải lại sổ rồi mở Bảng giá để kiểm tra.');
      return;
    }
    sending = false; button.disabled = false;
    if (!outcome.ok) {
      review = null; render();
      setBar('bad', failText(outcome.result));
      return;
    }
    root.querySelector('.page-more')?.removeAttribute('open');   // menu ⋯ còn mở sẽ che thông báo trước → sau
    closeDialog();
    try { await api.read(); } catch { showNotice('Đã lưu bảng giá; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
    showNotice(savedNotice(outcome.result));
  }
  function renderReview() {
    const name = escape(live.customerName?.(customerId) ?? 'sổ khách');
    const result = review.result;
    const changes = tableChanges(original, review.body.price_table);
    const trips = tripsOf();
    const repriced = result?.repriced_trips ?? [];
    const delta = BigInt(result?.repriced_delta_vnd ?? 0);
    const signed = value => CongNoFormat.money(value, { sign: true });
    const diff = row => { const change = model.priceTableChange(row.was, row.is); return change == null ? '' : signed(change); };
    const tiles = result ? [
      [`${repriced.length} chuyến`, 'tự đổi sang giá mới'],
      [delta === 0n ? '0 đ' : `${signed(delta)} đ`, delta === 0n ? 'còn nợ của khách không đổi' : `còn nợ của khách ${delta > 0n ? 'tăng' : 'giảm'}`],
    ] : [];
    const kept = result ? [result.typed_trips ? `${result.typed_trips} chuyến giá gõ tay khác bảng` : '', result.locked_trips ? `${result.locked_trips} chuyến ở tháng cũ` : '',
      result.no_price_trips ? `${result.no_price_trips} chuyến bảng mới không còn giá` : ''].filter(Boolean) : [];
    const tripRows = repriced.map(item => {
      const trip = trips.get(item.trip_id) ?? {};
      return `<tr><td>${escape(item.container ?? trip.container ?? '')}</td><td>${trip.event_date ? escape(dateText(trip.event_date)) : ''}</td><td>${escape(trip.origin ?? '')}</td>
        <td>${escape(TIER[item.tier] ?? '')}</td><td class="num muted">${fmt(item.before_vnd)}</td><td class="num"><b>${fmt(item.after_vnd)}</b></td></tr>`;
    }).join('');
    const label = !result ? 'Lưu bảng giá' : repriced.length ? `Lưu và đổi giá ${repriced.length} chuyến` : 'Lưu bảng giá';
    const effects = review.unknown
      ? '<p class="pm-note">Chưa tính được trước chuyến nào đổi giá. Lưu xong, web báo từng chuyến giá cũ → mới như trước.</p>'
      : !result ? '<p class="pm-note" role="status">Đang tính chuyến đổi giá…</p>'
        : `<div class="rv-tiles">${tiles.map(([value, text]) => `<div class="rv-tile"><b>${escape(value)}</b><span>${escape(text)}</span></div>`).join('')}</div>
          ${kept.length ? `<p class="rv-kept"><b>Giữ nguyên giá:</b> ${escape(kept.join('; '))}.</p>` : ''}
          ${repriced.length ? `<div class="rv-list"><table><thead><tr><th>Số container</th><th>Ngày chuyến</th><th>Nơi đi</th><th>Loại giá</th><th class="num">Đang ghi</th><th class="num">Giá mới</th></tr></thead><tbody>${tripRows}</tbody></table></div>`
            : '<p class="pm-note">Không chuyến nào trong sổ đổi giá.</p>'}
          <p class="pm-note">${repriced.length ? 'Phiếu thu tự phân bổ lại theo nợ cũ trước.' : ''}${result.ready_count ? ` ${result.ready_count} chuyến chưa có giá sẽ điền được bằng nút "Điền giá theo bảng" sau khi lưu.` : ''}</p>`;
    dialog.innerHTML = `<div class="price-table-panel price-review"><header><h2 class="price-grid-title" tabindex="-1">Xem lại trước khi lưu bảng giá <span class="pm-book">${name}</span></h2><span class="price-grow"></span>
        <button type="button" class="price-review-back">Quay lại sửa</button><button type="button" class="price-review-save primary"${result || review.unknown ? '' : ' disabled'}>${escape(label)}</button></header>
      <div class="rv-body"><section class="rv-card rv-table" aria-label="Bảng giá thay đổi gì"><h3>Bảng giá thay đổi gì</h3>
        ${changes.lines.map(line => `<p>${escape(line)}</p>`).join('')}
        ${changes.rows.length ? `<div class="rv-list"><table><thead><tr><th>Nơi đi → nơi đến</th><th class="num">Trước</th><th class="num">Sau</th><th class="num">Đổi</th></tr></thead><tbody>${changes.rows.map((row, index) =>
          `${index && changes.rows[index - 1].from === row.from ? '' : `<tr class="rv-group"><td colspan="4">Đợt từ ${escape(dmy(row.from))}</td></tr>`}<tr><td><b>${escape(row.kho)}</b>${row.den ? ` → ${escape(row.den)}` : ''} <small>${escape(TIER[row.tier])}</small></td>
            <td class="num muted">${row.was == null ? '—' : fmt(row.was)}</td><td class="num">${row.is == null ? '—' : `<b>${fmt(row.is)}</b>`}</td><td class="num">${escape(diff(row))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="pm-note">Không giá nào đổi.</p>'}
        ${changes.same ? `<p class="pm-note">${changes.same} giá giữ như cũ hoặc như đợt trước.</p>` : ''}</section>
      <section class="rv-card rv-trips" aria-label="Chuyến trong sổ đổi theo"><h3>Chuyến trong sổ đổi theo</h3>${effects}</section></div></div>`;
  }
  // BANG-GIA-02: server đã đổi giá ngay trong lệnh lưu; thao tác đụng tiền phải cho thấy trước → sau.
  function savedNotice(result) {
    const trips = result.repriced_trips ?? [], locked = result.locked_trips ?? 0, noPrice = result.no_price_trips ?? 0;
    const parts = ['Đã lưu bảng giá.'];
    if (trips.length) {
      const shown = trips.slice(0, 3).map(trip => `${trip.container} ${fmt(trip.before_vnd)} → ${fmt(trip.after_vnd)}`).join('; ');
      const more = trips.length > 3 ? ` và ${trips.length - 3} chuyến khác (xem Lịch sử)` : '';
      const delta = BigInt(result.repriced_delta_vnd ?? 0);
      parts.push(`Đã đổi giá ${trips.length} chuyến: ${shown}${more}.`,
        delta === 0n ? 'Tổng tiền các chuyến không đổi.' : `Tổng tiền các chuyến ${delta > 0n ? 'tăng' : 'giảm'} ${fmt(String(delta < 0n ? -delta : delta))} đ.`);
    }
    if (locked) parts.push(`${locked} chuyến ở tháng cũ chưa đổi: bấm "Áp lại giá mới" nếu muốn đổi.`);
    if (noPrice) parts.push(`${noPrice} chuyến không còn giá trong bảng mới, giữ giá đang ghi.`);
    return parts.join(' ');
  }

  const rowOf = el => form.rows.find(row => row.uid === Number(el.dataset.row));
  const periodOf = el => form.periods.find(period => period.uid === Number(el.dataset.per));
  dialog.addEventListener('input', event => {
    const el = event.target;
    if (!form) return;
    if (el.dataset.tier) { setCell(rowOf(el), periodOf(el), el.dataset.tier, el.value); updateGrid(); }
    else if (el.dataset.f) { rowOf(el)[el.dataset.f] = el.value; updateGrid(); }
    else if (el.dataset.pf) setPeriodDate(el, false, false);
    else if (el.matches('.price-new-from')) setNewFrom(el, false);
    else return;
    if (bar?.undo) { bar = null; renderBar(); }
  });
  dialog.addEventListener('change', event => {
    const el = event.target;
    if (!form) return;
    if (el.dataset.tier) { el.value = priceTidy(el.value); setCell(rowOf(el), periodOf(el), el.dataset.tier, el.value); updateGrid(); }
    else if (el.dataset.f) {
      const row = rowOf(el);
      el.value = keyOf(el.value);
      // Đổi tên nơi đi thì tên khác đã lưu đi theo tên mới.
      if (el.dataset.f === 'kho' && row.kho !== el.value && form.aliases.has(keyOf(row.kho)) && !form.rows.some(item => item !== row && keyOf(item.kho) === keyOf(row.kho))) {
        form.aliases.set(el.value, form.aliases.get(keyOf(row.kho)));
      }
      row[el.dataset.f] = el.value;
      updateGrid();
    } else if (el.dataset.pf) setPeriodDate(el, true, false);
    else if (el.matches('.price-new-from')) setNewFrom(el, true);
  });
  dialog.addEventListener('paste', event => {
    const el = event.target;
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!form || loading || failed) return;
    if (el.matches?.('.pm-paste')) { event.preventDefault(); importFlat(text); return; }
    if (!/[\t\n]/.test(text.trim())) return;
    if (el.dataset?.tier || el.dataset?.f) {
      event.preventDefault();
      if (looksFlat(text)) importFlat(text);
      else if (el.dataset.tier) fillDown(el, text);
      else {
        // Dán cột tên vào ô Nơi đi: điền xuống, cột 2 là Nơi đến; hết hàng thì thêm hàng.
        let at = form.rows.findIndex(row => row.uid === Number(el.dataset.row));
        for (const cells of splitLines(text)) {
          let row = form.rows[at];
          if (!row) { row = { uid: nextUid++, kho: '', den: '' }; form.rows.push(row); }
          if (el.dataset.f === 'kho') { row.kho = keyOf(cells[0]); if (cells.length > 1) row.den = keyOf(cells[1]); } else row.den = keyOf(cells[0]);
          at += 1;
        }
        rerender();
      }
    } else if (el.id === 'pm-ship-new') {
      event.preventDefault();
      const added = addShips(text.split(/\r?\n/).map(line => line.split('\t')[0]));
      render();
      setBar('ok', `Đã dán ${added} shipper áp giá TT.`);
    }
  });
  function move(el, step) {
    const at = form.rows.findIndex(row => row.uid === Number(el.dataset.row));
    const next = form.rows[at + step];
    if (!next) return false;
    const selector = el.dataset.tier ? `input[data-row="${next.uid}"][data-per="${el.dataset.per}"][data-tier="${el.dataset.tier}"]` : `input[data-row="${next.uid}"][data-f="${el.dataset.f}"]`;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    $(selector)?.focus();
    return true;
  }
  dialog.addEventListener('keydown', event => {
    const el = event.target;
    const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    if ((el.dataset.tier || el.dataset.f) && plain && ['Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      // SO-GON-04 (L5): Enter và mũi tên xuống sang ô cùng cột hàng dưới, mũi tên lên sang hàng trên; ghi ô đang đứng như Enter.
      event.preventDefault();
      if (!move(el, event.key === 'ArrowUp' ? -1 : 1) && event.key === 'Enter') el.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (event.key === 'Enter' && el.matches('.price-new-from')) {
      event.preventDefault();
      setNewFrom(el, true);
      const fresh = freshOne();
      if (fresh && isoOf(fresh.from) && !check().periods.has(fresh.uid)) focusInput(`input[data-per="${fresh.uid}"][data-tier="khach"]`);
    }
    else if (event.key === 'Enter' && el.dataset.pf) { event.preventDefault(); setPeriodDate(el, true, true); }
    else if (event.key === 'Enter' && el.id === 'pm-ship-new') { event.preventDefault(); $('.price-ship-add')?.click(); }
  });
  dialog.addEventListener('click', event => {
    if (!form) return;
    if (event.target === dialog) return;   // hộp nhập (CHUAN-GIAO-DIEN-01): bấm nền không làm gì, thoát bằng Đóng hay Esc
    const button = event.target.closest('button');
    if (!button) return;
    if (bar?.undo && !button.matches('.price-undo')) { bar = null; renderBar(); }
    if (button.matches('.price-table-save')) { bar = null; renderBar(); startReview(); }
    else if (button.matches('.price-review-save')) api.track(save(button));
    else if (button.matches('.price-review-back')) { review = null; render(); $('.price-table-save')?.focus(); }
    else if (button.matches('.price-table-close')) requestClose();
    else if (button.matches('.price-discard')) closeDialog();
    else if (button.matches('.price-stay,.price-msg-close')) { bar = null; renderBar(); }
    else if (loading || failed) return;
    else if (button.matches('.price-undo')) { form = bar.undo; bar = null; render(); $('.price-grid-title')?.focus(); }
    else if (button.matches('.price-revert')) undoable('Đã bỏ mọi thay đổi chưa lưu.', () => { form = fromServer(original); ui = freshUi(); });
    else if (button.matches('.price-new-open')) { bar = null; newPeriod(); }
    else if (button.matches('.pm-side-close')) { ui.side = 'ship'; ui.period = null; render(); }
    else if (button.matches('.pm-period')) { openPeriod(Number(button.dataset.per)); ($('#pm-from') ?? $('#pm-to'))?.focus(); }
    else if (button.matches('.pm-older')) { ui.showAll = !ui.showAll; render(); }
    else if (button.matches('.pm-goto')) goTo(errorList[Number(button.dataset.i)]);
    else if (button.matches('.pm-den-add')) { ui.den = true; render(); $('input[data-f="den"]')?.focus(); }
    else if (button.matches('.price-row-add')) {
      const row = { uid: nextUid++, kho: '', den: '' };
      form.rows.push(row);
      render();
      focusInput(`input[data-row="${row.uid}"][data-f="kho"]`);
    } else if (button.matches('.price-outside-add')) {
      const added = outsideOrigins().map(([name]) => ({ uid: nextUid++, kho: name, den: '' }));
      form.rows.push(...added);
      render();
      const target = mainPeriod(check());
      focusInput(target ? `input[data-row="${added[0]?.uid}"][data-per="${target.uid}"][data-tier="khach"]` : `input[data-row="${added[0]?.uid}"][data-f="kho"]`);
    } else if (button.matches('.price-row-drop')) {
      const row = rowOf(button);
      const drop = () => { form.rows = form.rows.filter(item => item !== row); };
      if (used(row)) undoable(`Đã bỏ ${keyOf(row.kho) || 'hàng không tên'}${keyOf(row.den) ? ` → ${keyOf(row.den)}` : ''}.`, drop);
      else { drop(); render(); }
    } else if (button.matches('.price-period-drop')) {
      const period = periodOf(button);
      undoable(period.fresh ? 'Đã bỏ giá mới.' : `Đã bỏ đợt ${periodLabel(period)}.`, () => {
        // Bỏ đợt mới vừa thêm thì đợt nó đã đóng lại còn dùng như trước.
        if (period.fresh) for (const item of form.periods) if (period.closes.includes(item.uid)) item.to = '';
        form.periods = form.periods.filter(item => item !== period);
        Object.assign(ui, { side: 'ship', period: null, tried: false });
      });
    } else if (button.matches('.price-ship-add')) {
      const input = $('#pm-ship-new');
      const added = addShips([input?.value ?? '']);
      render();
      if (!added && input?.value.trim()) setBar('bad', 'Shipper này đã có trong danh sách giá TT.');
      $('#pm-ship-new')?.focus();
    } else if (button.matches('.price-ship-tier')) {
      const { name, gia } = button.dataset;
      if (gia === 'tt') addShips([name]); else form.ships = form.ships.filter(ship => keyOf(ship) !== name);
      render();
      [...dialog.querySelectorAll('.price-ship-tier')].find(item => item.dataset.name === name && item.dataset.gia === gia)?.focus();
    }
  });
  // Esc: đóng câu hỏi đang hiện, rồi khối ngày của đợt bên phải, rồi mới đóng khung (hỏi lưu nếu còn thay đổi).
  if (typeof document.addEventListener === 'function') document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !form) return;
    if (review) { review = null; render(); } else if (bar?.kind === 'ask') { bar = null; renderBar(); } else if (ui.side !== 'ship' && !loading && !failed) { ui.side = 'ship'; ui.period = null; render(); } else requestClose();
  });


  root.addEventListener('click', event => {
    const button = event.target.closest('.price-table-open,.price-table-apply,.price-reapply-open,.price-table-cancel,.price-table-write');
    if (!button || button.disabled || !ctx.snapshot) return;
    if (button.matches('.price-table-open')) { openDialog(); return; }
    if (button.matches('.price-table-write')) { api.track(writeApply(button)); return; }
    if (button.matches('.price-table-cancel')) confirm = null;
    else {
      const kind = button.matches('.price-table-apply') ? 'ready' : 'reapply';
      const ids = confirmIds(kind);
      confirm = ids.length ? { kind, ids } : null;
    }
    ctx.redraw();
    root.querySelector(confirm ? '.price-table-write' : '.price-table-open')?.focus();
  });
};
