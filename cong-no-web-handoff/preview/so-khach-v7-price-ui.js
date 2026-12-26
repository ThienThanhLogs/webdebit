/* Sổ khách V7 bản live — Bảng giá theo ngày hiệu lực (BANG-GIA-01, specs/v7-bang-gia-hieu-luc.md, giai đoạn 2).
 * Khung Bảng giá mở ra để đọc: nơi đi × đợt giá, mỗi đợt có giá khách và giá TT cạnh nhau (BANG-GIA-05, BANG-GIA-07,
 * specs/v7-bang-gia-ma-tran.md); đổi giá, ai tính giá TT và xem lại là từng màn riêng;
 * nút "Điền giá theo bảng (N chuyến)" và chữ nhỏ ở ô Đơn giá. Server tra giá và ghi; trang không tự tính giá hay cộng tiền.
 * Nạp trước so-khach-v7-ui.js, dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).price = ctx => {
  'use strict';
  const { root, model, api, live, customerId, escape, fmt, dateText, monthKey, monthLabel, showNotice } = ctx;
  const { keyOf, lookalike, tableChanges, ttForNobody, addDays, spansOf, isoOf, byDate, labelOf, stateAt, movesPlace, fillsDen, placeNames } = SoKhachV7SoBangGia;   // phần thuần: so-khach-v7-so-bang-gia.js
  const TIER = { khach: 'giá khách', tt: 'giá TT' }, COLS = { kho: 'nơi đi', den: 'nơi đến', ...TIER };
  let status = null;            // GET /api/v7/price-table/status của phiên bản sổ đang vẽ
  let loadedVersion = null;
  let confirm = null;           // { kind: 'ready'|'reapply', ids }
  let sending = false;
  let form = null;              // bảng giá đang sửa trong khung { rows, periods, cells, base, laid, ships, aliases }; null = khung đóng
  let savedShape = '';
  let bar = null;               // câu báo ở chân khung { kind: 'info'|'ok'|'bad', text }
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
    if (!first) api.track(loadStatus());
  };
  if (early) api.track(loadStatus(early));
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
  const mustWait = () => { const text = api.notReady(); if (text) showNotice(text); return !!text; };   // HANG-DOI-GIU-SO-01: một cửa cho mọi lệnh
  async function writeApply(button) {
    if (sending || !confirm || mustWait()) return;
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

  // ---- Khung Bảng giá (BANG-GIA-05, BANG-GIA-07, specs/v7-bang-gia-ma-tran.md) ----
  // Mở ra là một bảng chỉ để đọc (view): hàng là cặp Nơi đi · Nơi đến, mỗi đợt một khối, trong khối là giá khách rồi giá TT, mới nhất trước.
  // Bấm "Đổi giá" hay bấm một số mới có ô gõ (edit), mỗi lúc một đợt; ships là ai tính giá TT; cuối cùng là bước xem lại.
  // Bốn màn vẽ từ cùng `form`; lưu vẫn gửi cả bảng trong một lệnh. Trang chỉ sắp xếp và kiểm dạng dữ liệu; tra giá, đổi giá
  // chuyến và tiền do server (BANG-GIA-02).
  const TIERS = ['khach', 'tt'];
  const NAME = { khach: 'Giá khách', tt: 'Giá TT' };
  // period, tiers: đợt và loại giá đang có ô gõ; extra: loại giá bật thêm được bằng ô tích; before: bảng lúc rời màn đọc, để Hủy;
  // tried: đã bấm Tiếp tục nên báo cả chỗ còn thiếu; names: thứ tự shipper đang hiện, tích hay bỏ tích thì tên đứng yên;
  // asked: máy hỏi ai tính giá TT giữa chừng, từ màn nào ('edit' hay 'view'); ask: câu hỏi ở chân khung { text, yes }.
  const freshUi = () => ({ screen: 'view', period: null, tiers: [], extra: '', before: null, showAll: false, den: false, added: false, tried: false, names: [], asked: '', ask: null });
  let ui = freshUi();
  let failed = false;           // đọc bảng giá lỗi: không cho sửa
  let original = null;          // bảng giá như server trả lúc mở, để bước xem lại nói bảng đổi gì
  let review = null;            // bước xem lại trước khi lưu: { body, result, unknown, restore }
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
  const sorted = () => [...form.periods].sort(byDate);
  const newRow = (kho = '') => ({ uid: nextUid++, kho, den: '', fresh: true, own: !kho, hint: Boolean(kho) });   // fresh: hàng mới, tên là ô gõ; hint: nơi máy điền sẵn; own: người tự đưa vào; named: người đã gõ tên
  const freshOne = () => form.periods.find(period => period.fresh);   // giá mới đang nhập, mỗi lúc một đợt
  const current = () => form.periods.find(period => period.uid === ui.period);
  const shortDate = period => isoOf(period.from) ? dmy(isoOf(period.from)) : period.from.trim() || 'mới';
  const periodLabel = period => labelOf(period, today().slice(0, 4), dmy);
  const stateOf = period => stateAt(period, today());
  // Đợt đang làm việc: đợt đang dùng mới nhất, không có thì đợt cuối.
  const mainPeriod = () => { const all = sorted().reverse(); return all.find(period => stateOf(period) === 'now') ?? all[0]; };
  const digits = text => { try { return priceOf(text); } catch { return null; } };
  const valueOf = (row, period, tier) => digits(cellOf(row, period)[tier]);
  const hasTt = (table = form) => table.ships.length > 0 || table.periods.some(period => table.rows.some(row => String(table.cells.get(cellKey(row, period))?.tt ?? '').trim()));

  function fromServer(table) {
    const aliases = new Map((table?.locations ?? []).map(item => [keyOf(item.name), item.aliases ?? []]));
    const order = new Map((table?.locations ?? []).map((item, index) => [keyOf(item.name), index]));
    const next = { rows: [], periods: [], cells: new Map(), base: new Map(), laid: new Map(), ships: [...new Set((table?.tt_shippers ?? []).map(keyOf).filter(Boolean))], aliases };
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
  const editedCount = (periods = form.periods) => { let n = 0; for (const period of periods) for (const row of form.rows) for (const tier of TIERS) if (editedCell(row, period, tier)) n += 1; return n; };
  const dirty = () => form && !loading && !failed && shapeOf(form) !== savedShape;
  // Từ lúc rời màn đọc đã gõ gì chưa. Đợt mới vừa chép giá thì chưa tính là gõ; đổi tên nơi đi, đổi shipper thì có.
  const renamed = () => ui.before.rows.some(was => keyOf(was.kho) !== keyOf(form.rows.find(row => row.uid === was.uid)?.kho));
  const typed = () => (freshOne() ? editedCount([freshOne()]) > 0 || renamed() || [...form.ships].sort().join() !== [...ui.before.ships].sort().join() : shapeOf(form) !== shapeOf(ui.before));

  // Gõ đúng ngày bắt đầu của đợt đang dùng là sửa chính đợt đó, không phải thêm đợt.
  function sameDay(fresh) {
    const open = form.periods.filter(item => fresh.closes.includes(item.uid));
    return open.length === 1 && isoOf(fresh.from) && isoOf(open[0].from) === isoOf(fresh.from) ? open[0] : null;
  }

  // Kiểm cả bảng như server: ngày của đợt, giá từng ô, hàng thiếu/trùng nơi đi, trùng ngày cùng nơi đi + nơi đến + loại giá
  // (BANG-GIA-04 mục 4). Lỗi viền đỏ ở đúng ô, chữ của lỗi đầu tiên ở chân khung.
  function check() {
    const cells = new Map(), rows = new Map(), periods = new Map(), list = [], replaced = freshOne() && sameDay(freshOne());   // lưu thì giá mới thay đợt này: chỉ kiểm giá mới
    const where = row => `${keyOf(row.kho)}${keyOf(row.den) ? ` → ${keyOf(row.den)}` : ''}` || 'Hàng chưa có tên';
    const here = period => ui.screen === 'edit' && ui.period === period.uid;   // đang gõ đúng đợt đó: câu lỗi không nhắc tên đợt
    for (const period of form.periods) {
      const from = isoOf(period.from), to = String(period.to).trim() ? isoOf(period.to) : '';
      const late = period.fresh ? form.periods.filter(item => period.closes.includes(item.uid)).map(item => isoOf(item.from) ?? '').sort().at(-1) : '';
      let text = '';
      if (!String(period.from).trim()) {
        if (period.fresh && !ui.tried) continue;   // vừa bấm "Đổi giá", chưa gõ ngày: chưa phải lỗi
        text = 'Chưa có ngày bắt đầu';
      } else if (!from) text = 'Từ ngày chưa đúng';
      else if (late && late >= from && !sameDay(period)) text = `Từ ngày phải sau ${dmy(late)}`;
      else if (to === null) text = 'Đến ngày chưa đúng';
      else if (to && to < from) text = 'Đến ngày đang trước Từ ngày';
      if (text) { periods.set(period.uid, text); list.push({ text: here(period) ? text : `Đợt ${periodLabel(period)}: ${text}`, periods: [period.uid] }); }
    }
    const seen = new Set();
    for (const row of form.rows) {
      if (!used(row)) continue;
      const key = `${keyOf(row.kho)}|${keyOf(row.den)}`;
      const text = !keyOf(row.kho) ? 'Có giá mà chưa có tên nơi đi' : seen.has(key) ? `${where(row)} có hai hàng` : '';
      if (text) { rows.set(row.uid, text); list.push({ text, row: row.uid }); }
      seen.add(key);
      for (const period of form.periods) for (const tier of TIERS) {
        if (period === replaced || priceOk(cellOf(row, period)[tier])) continue;
        cells.set(`${row.uid}|${period.uid}|${tier}`, 'sai');
        list.push({ text: `${where(row)}${here(period) ? '' : `, đợt ${shortDate(period)}`}: ${TIER[tier]} chưa đúng`, row: row.uid, tier, periods: [period.uid] });
      }
    }
    // Trùng ngày: chỉ xét đợt có ngày đúng, trong cùng một hàng (hàng là cặp nơi đi + nơi đến) và cùng loại giá; mỗi cặp đợt báo một câu.
    const ranges = form.periods.filter(period => !periods.has(period.uid) && isoOf(period.from) && period !== replaced)
      .map(period => ({ period, from: isoOf(period.from), to: String(period.to).trim() ? isoOf(period.to) : '9999-12-31' }));
    const pairs = new Set();
    for (const row of form.rows) {
      if (!keyOf(row.kho) || rows.has(row.uid)) continue;
      for (const tier of TIERS) {
        const have = ranges.filter(item => String(cellOf(row, item.period)[tier]).trim());
        for (let i = 0; i < have.length; i += 1) for (let j = i + 1; j < have.length; j += 1) {
          const [a, b] = [have[i], have[j]];
          if (!(a.from <= b.to && b.from <= a.to)) continue;
          const [first, second] = a.from <= b.from ? [a.period, b.period] : [b.period, a.period];
          for (const period of [first, second]) {
            cells.set(`${row.uid}|${period.uid}|${tier}`, 'trùng');
            if (!periods.has(period.uid)) periods.set(period.uid, 'Trùng ngày');
          }
          if (pairs.has(`${first.uid}|${second.uid}`)) continue;
          pairs.add(`${first.uid}|${second.uid}`);
          list.push({ text: `${where(row)}: đợt ${shortDate(second)} trùng ngày đợt ${shortDate(first)}`, periods: [second.uid, first.uid] });
        }
      }
    }
    return { cells, rows, periods, list, size: list.length };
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
    showView();
  }
  function closeDialog() { form = null; review = null; bar = null; loading = false; failed = false; dialog.hidden = true; dialog.innerHTML = ''; root.querySelector('.price-table-open')?.focus(); ctx.redraw(); }
  const focusTitle = () => $('.price-grid-title')?.focus();
  function showView() { ui = { ...freshUi(), showAll: ui.showAll }; render(); focusTitle(); }
  // Câu hỏi trước khi bỏ thứ đã gõ: ở chân khung, tiêu điểm ở nút giữ lại.
  function ask(yes) {
    const n = ui.screen === 'edit' ? editedCount([current()]) : 0;
    ui.ask = { text: n ? `Bỏ ${n} giá đã gõ?` : 'Bỏ thay đổi chưa lưu?', yes };
    renderFoot();
    $('.price-stay')?.focus();
  }
  function requestClose() {
    if (loading || failed) closeDialog();
    else if (ui.screen === 'view' ? dirty() : typed() || shapeOf(ui.before) !== savedShape) ask(closeDialog);
    else closeDialog();
  }
  // Hủy hay mũi tên quay lại: về màn trước. Ở màn đọc (bảng vừa dán, chưa lưu) là bỏ phần đã dán.
  function back() {
    if (ui.screen === 'ships' && ui.asked === 'edit') {   // hủy câu hỏi là bỏ câu trả lời; máy chỉ hỏi khi chưa có shipper nào
      form.ships = [];
      Object.assign(ui, { screen: 'edit', asked: '' }); bar = null; render(); focusTitle(); return;
    }
    const drop = () => { form = ui.screen === 'view' ? fromServer(original) : ui.before; bar = null; showView(); };
    if (ui.screen === 'view' ? dirty() : typed()) ask(drop); else drop();
  }
  const shipCount = name => bookShippers.find(item => keyOf(item.name) === keyOf(name))?.trip_count ?? 0;

  // ---- Vẽ ----
  const icon = (path, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const PLUS = icon('M5 12h14M12 5v14', 16);
  const GAP = '<td class="pm-gap"></td>';
  const changeText = amount => (amount === 0n ? 'Không đổi' : `${amount > 0n ? 'Tăng' : 'Giảm'} ${fmt(String(amount < 0n ? -amount : amount))}`);
  const head = (title, action = '', step = false) => `<header>${step ? `<button type="button" class="pm-icon ${review ? 'price-review-back' : 'price-back'}" aria-label="Quay lại">${icon('m12 19-7-7 7-7M19 12H5')}</button>` : ''}
    <div><h2 class="price-grid-title" tabindex="-1">${escape(title)}</h2>${step ? '' : `<p>${escape(live.customerName?.(customerId) ?? 'Sổ khách')}</p>`}</div>${action}
    <button type="button" class="pm-icon price-table-close" aria-label="Đóng">${icon('M18 6 6 18M6 6l12 12')}</button></header>`;
  function render() {
    if (!form) return;
    if (review) { renderReview(); return; }
    if (loading || failed) {
      dialog.innerHTML = `<div class="price-table-panel">${head('Bảng giá')}<p class="price-msg ${bar?.kind ?? ''}" role="${failed ? 'alert' : 'status'}">${escape(bar?.text ?? '')}</p></div>`;
      return;
    }
    ui.den ||= form.rows.some(row => keyOf(row.den));
    const kept = $('.pm-scroll')?.scrollTop ?? 0;
    const screen = { view: viewScreen, edit: editScreen, ships: shipScreen }[ui.screen];
    dialog.innerHTML = `<div class="price-table-panel is-${ui.screen}${ui.tiers.length > 1 ? ' is-two' : ''}">${screen()}<footer class="price-foot"></footer></div>`;
    if ($('.pm-scroll')) $('.pm-scroll').scrollTop = kept;
    updateGrid();
  }

  // Màn đọc: mỗi khối là một khoảng ngày mà không giá nào đổi. at: đợt đang giữ giá của một ô; ô trống thì đợt mới nhất phủ khoảng đó.
  // Đợt có ngày sai (vừa dán) đứng đầu, thành khối riêng. Giá y hệt cũng không gộp khối: gộp thì sửa một đợt mà tưởng cả hai.
  function blocksOf() {
    const dated = [], blocks = [];
    const add = (from, to, state, periods) => {
      const at = (row, tier) => periods.find(period => String(cellOf(row, period)[tier]).trim()) ?? periods[0];
      const text = (row, tier) => String(cellOf(row, at(row, tier))[tier]).trim();
      if (form.rows.some(row => TIERS.some(tier => text(row, tier)))) blocks.push({ from, to, state, periods, at, text });
    };
    for (const period of form.periods) {
      const from = isoOf(period.from), to = String(period.to).trim() ? isoOf(period.to) : '';
      if (from && to !== null && (!to || to >= from)) dated.push({ from, to, period }); else add(period.from, period.to, 'wrong', [period]);
    }
    for (const span of spansOf(dated)) { const range = { from: dmy(span.from), to: dmy(span.to) }; add(range.from, range.to, stateOf(range), span.ranges.map(item => item.period)); }
    return blocks;
  }
  // Một cột so với giá liền trước của từng nơi đi: cùng một mức thì nói mức đó, không thì nói mấy nơi đổi.
  function changeNote(blocks, block, tier) {
    const older = blocks.slice(blocks.indexOf(block) + 1), priced = form.rows.filter(row => digits(block.text(row, tier)) != null);
    const changes = priced.flatMap(row => {
      const before = older.find(item => digits(item.text(row, tier)) != null);
      return before ? [model.priceTableChange(digits(before.text(row, tier)), digits(block.text(row, tier)))] : [];
    });
    if (!changes.length) return '';
    if (changes.length === priced.length && changes.every(change => change === changes[0])) return changeText(changes[0]);
    const n = changes.filter(change => change !== 0n).length;
    return n ? `Đổi ${n} nơi` : 'Không đổi';
  }
  function viewScreen() {
    if (!form.periods.length) return head('Bảng giá') + helpBox();
    const all = blocksOf(), tiers = TIERS.filter(tier => all.some(block => form.rows.some(row => block.text(row, tier)))), two = tiers.length > 1;
    // Mặc định ba đợt gần nhất; màn hẹp mà có hai loại giá thì hai đợt, vừa khung không phải cuộn ngang.
    const blocks = ui.showAll ? all : all.slice(0, Math.max(all.findLastIndex(block => block.state === 'now') + 1, two && window.innerWidth <= 760 ? 2 : 3));
    const hidden = all.length - blocks.length;
    const eachColumn = draw => blocks.map(block => GAP + tiers.map(tier => draw(block, tier, `${tier} ${block.state}`)).join('')).join('');
    // "Chưa có" chỉ ở đợt đang dùng. Hàng có nơi đến riêng mà cả hai loại giá đều trống thì chuyến lấy giá chung của nơi đi
    // (BANG-GIA-04), không phải thiếu.
    const cell = (row, block, tier) => {
      const text = block.text(row, tier), value = digits(text);
      if (value != null) return fmt(value);
      if (text) return `<em class="pm-bad">${escape(text)}</em>`;
      return block.state === 'now' && (!keyOf(row.den) || TIERS.some(one => block.text(row, one))) ? '<em class="pm-miss">Chưa có</em>' : '—';
    };
    // Bấm đầu khối là sửa cả đợt; hai loại giá đến từ hai đợt khác ngày thì chỉ sửa loại giá của đợt mới hơn.
    const top = block => {
      const own = tiers.filter(tier => form.rows.some(row => block.text(row, tier) && block.at(row, tier) === block.periods[0]));
      return `<td class="pm-gap" rowspan="${two ? 2 : 1}"></td><th class="pm-top ${block.state}" colspan="${tiers.length}"><button type="button" class="pm-period" data-per="${block.periods[0].uid}" data-gia="${own.length === 1 ? own[0] : ''}" title="Sửa đợt này">${{ now: '<b>Đang dùng</b> ', future: '<b>Sắp dùng</b> ' }[block.state] ?? ''}${escape(periodLabel(block))}</button></th>`;
    };
    const notes = eachColumn((block, tier, cls) => `<td class="num ${cls}">${changeNote(all, block, tier)}</td>`);
    const older = hidden || ui.showAll ? `<div class="pm-more"><button type="button" class="pm-link pm-older">${hidden ? `Xem ${hidden} đợt cũ hơn` : 'Ẩn bớt đợt cũ'}</button></div>` : '';
    const names = (text, cls) => `<th class="${cls}" rowspan="${two ? 2 : 1}">${text}</th>`;
    return `${head('Bảng giá', '<button type="button" class="price-new-open primary">Đổi giá</button>')}${hasTt() ? whoBox() : ''}${outsideStrip()}
      <div class="pm-scroll"><table class="pm-grid pm-view"><thead><tr>${names('Nơi đi', 'pk')}${ui.den ? names('Nơi đến', 'pn') : ''}${blocks.map(top).join('')}</tr>
        ${two ? `<tr>${blocks.map(block => tiers.map(tier => `<th class="pm-kind num ${tier} ${block.state}">${NAME[tier]}</th>`).join('')).join('')}</tr>` : ''}</thead>
        <tbody>${form.rows.filter(used).map(row => `<tr><th class="pk" scope="row">${escape(row.kho)}</th>${ui.den ? `<td class="pn">${escape(row.den)}</td>` : ''}${eachColumn((block, tier, cls) =>
          `<td class="pm-cell num ${cls}" data-row="${row.uid}" data-per="${block.at(row, tier).uid}" data-gia="${tier}" title="Bấm để sửa">${cell(row, block, tier)}</td>`)}</tr>`).join('')}</tbody>
        ${all.length > 1 ? `<tfoot><tr><th scope="row" colspan="${ui.den ? 2 : 1}">So với trước</th>${notes}</tr></tfoot>` : ''}</table></div>${older}`;
  }
  // Ai trả giá nào; chữ xanh của giá TT là màu cột giá TT ở bảng.
  const whoBox = () => `<dl class="pm-who"><div><dt>Giá khách</dt><dd>Mọi shipper</dd></div>
    <div><dt class="tt">Giá TT</dt><dd title="${escape(form.ships.join(', '))}">${form.ships.length ? `Riêng ${escape(form.ships.join(', '))}` : '<em class="pm-miss">Chưa chọn shipper</em>'}</dd><button type="button" class="pm-link price-ship-open" aria-label="Sửa shipper tính giá TT">Sửa</button></div></dl>`;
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
    return `<div class="price-help"><p>Sổ này chưa có bảng giá</p><button type="button" class="price-new-open primary">Tạo bảng giá</button>
      <div class="pm-sheet"><label for="pm-paste-main">Hoặc chép vùng như hình trên Sheet rồi dán vào đây</label>
        <textarea class="pm-paste" id="pm-paste-main" rows="2" placeholder="Bấm vào đây rồi Ctrl+V" spellcheck="false"></textarea>${SHEET_PICTURE}</div></div>`;
  }

  // Màn gõ giá: một đợt, giá trước ở nền xám, giá mới trong ô. Mặc định chỉ loại giá hay đổi; loại kia bật bằng ô tích.
  function editScreen() {
    const period = current(), creating = !ui.before.periods.length, one = ui.tiers.length === 1;
    const title = creating ? 'Tạo bảng giá' : period.fresh ? `Đổi ${one ? TIER[ui.tiers[0]] : 'giá'}` : `Sửa đợt ${periodLabel(ui.before.periods.find(item => item.uid === period.uid) ?? period)}`;
    const date = (field, label, hint) => `<label for="pm-${field}">${label}</label><input id="pm-${field}" class="pm-date" data-pf="${field}" value="${escape(period[field])}" placeholder="${hint}" inputmode="numeric" autocomplete="off">`;
    const now = today(), month = step => new Date(Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 1 + step, 1)).toISOString().slice(0, 10);
    const day = (iso, text) => `<button type="button" class="pm-day" data-iso="${iso}">${text}</button>`;
    const nextMonth = month(creating ? 0 : 1);
    const dates = date('from', 'Từ ngày', 'dd/mm/yyyy') + (period.fresh ? day(now, 'Hôm nay') + day(nextMonth, dmy(nextMonth).slice(0, 5))
      : `${date('to', 'đến', 'Còn dùng')}<span class="price-grow"></span><button type="button" class="pm-link price-period-drop">Xóa đợt này</button>`);
    const was = period.fresh ? (period.live ? 'Đang dùng' : 'Đợt trước') : 'Trước', will = creating ? 'Giá' : period.fresh ? 'Mới' : 'Sửa thành';
    const field = (row, key, hint) => `<input class="pm-text" data-row="${row.uid}" data-f="${key}" value="${escape(row[key])}" placeholder="${hint}" aria-label="${hint}" autocomplete="off" spellcheck="false">`;
    const body = form.rows.map(row => {
      const label = `${keyOf(row.kho) || 'nơi mới'}${keyOf(row.den) ? ` → ${keyOf(row.den)}` : ''}`;
      return `<tr><th class="pk" scope="row">${row.fresh ? field(row, 'kho', 'Tên nơi đi') : `<button type="button" class="pm-rename" data-row="${row.uid}" title="Bấm để đổi tên">${escape(row.kho)}</button>`}</th>
        ${ui.den ? `<td class="pn">${row.fresh ? field(row, 'den', 'Nơi đến') : escape(row.den)}</td>` : ''}${ui.tiers.map(tier => {
          const base = digits(form.base.get(cellKey(row, period))?.[tier]);
          return `${GAP}${creating ? '' : `<td class="pm-was num">${base == null ? '—' : fmt(base)}</td>`}<td class="pm-will"><input class="pm-in num" data-row="${row.uid}" data-per="${period.uid}" data-tier="${tier}" value="${escape(cellOf(row, period)[tier])}"
            placeholder="${creating ? '' : 'Chưa có'}" aria-label="${NAME[tier]} ${escape(label)}" autocomplete="off" spellcheck="false" inputmode="numeric"></td>${creating || !one ? '' : `<td class="pm-diff" data-row="${row.uid}" data-gia="${tier}"></td>`}`;
        }).join('')}</tr>`;
    }).join('');
    const extra = !ui.extra ? '' : `<label class="pm-tick"><input type="checkbox" class="price-tier-tick"${ui.tiers.includes(ui.extra) ? ' checked' : ''}>${hasTt(ui.before) ? `${period.fresh ? 'Đổi' : 'Sửa'} cả ${TIER[ui.extra]}` : 'Có shipper giá riêng (giá TT)'}</label>`;
    return `${head(title, '', true)}<div class="pm-when">${dates}</div>
      <div class="pm-scroll"><table class="pm-grid pm-edit"><thead><tr><th class="pk" rowspan="2">Nơi đi</th>${ui.den ? '<th class="pn" rowspan="2">Nơi đến</th>' : ''}${ui.tiers.map(tier =>
        `<td class="pm-gap" rowspan="2"></td><th class="pm-top ${tier} now" colspan="${creating ? 1 : 2}">${NAME[tier]}</th>${creating || !one ? '' : '<td class="pm-diff" rowspan="2"></td>'}`).join('')}</tr>
        <tr>${ui.tiers.map(() => `${creating ? '' : `<th class="pm-was num">${was}</th>`}<th class="pm-will num">${will}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>
      <div class="pm-more"><button type="button" class="pm-link price-row-add">${PLUS}Thêm nơi đi</button>${ui.added && !ui.den ? `<button type="button" class="pm-link pm-den-add">${PLUS}Cột nơi đến</button>` : ''}<span class="price-grow"></span>${extra}</div>`;
  }

  // Màn shipper. Lúc mở: giá TT trước, rồi nhiều chuyến trước; tên thêm sau đứng đầu để thấy ngay.
  const isTt = name => form.ships.some(ship => keyOf(ship) === keyOf(name));
  function shipNames() {
    const all = new Set([...form.ships, ...bookShippers.map(item => item.name)].map(keyOf).filter(Boolean));
    const added = [...all].filter(name => !ui.names.includes(name)).sort((a, b) => Number(isTt(b)) - Number(isTt(a)) || shipCount(b) - shipCount(a) || a.localeCompare(b));
    ui.names = [...added, ...ui.names];
    return ui.names;
  }
  function shipScreen() {
    const rows = shipNames().map(name => {
      const count = shipCount(name), like = isTt(name) ? null : lookalike(name, form.ships);
      return `<li><label class="pm-tick"><input type="checkbox" class="price-ship-tick" data-name="${escape(name)}"${isTt(name) ? ' checked' : ''}><span class="pm-name">${escape(name)}${like
        ? `<small class="pm-like">Gần giống ${escape(like)}</small>` : ''}</span><span class="pm-count${count ? '' : ' none'}">${count ? `${count} chuyến` : 'chưa có chuyến'}</span></label></li>`;
    }).join('');
    return `${head('Ai tính giá TT?', '', true)}${bookShippers.length ? '' : '<p class="pm-note">Chuyến trong sổ chưa có tên shipper: mọi chuyến lấy giá khách.</p>'}<ul class="pm-ships">${rows}</ul>
      <div class="pm-ship-add"><input id="pm-ship-new" class="pm-text" placeholder="Tên khác" aria-label="Shipper chưa có trong sổ" autocomplete="off" spellcheck="false"><button type="button" class="price-ship-add">Thêm</button></div>`;
  }

  // Chân khung: một chỗ cho lỗi, câu báo, câu hỏi và nút đi tiếp, nên bảng phía trên không bao giờ bị đẩy.
  function renderFoot(errors = check()) {
    const foot = $('.price-foot');
    if (!foot) return;
    const say = (text, cls, role = 'status') => `<span class="price-dirty ${cls}" role="${role}">${escape(text)}</span>`;
    const draft = ui.screen === 'view' && dirty(), n = ui.screen === 'edit' ? editedCount([current()]) : 0;
    let html = '';
    if (ui.ask) html = `${say(ui.ask.text, 'ask', 'alert')}<button type="button" class="price-stay">Ở lại</button><button type="button" class="price-discard primary">Bỏ</button>`;
    else {
      const first = errors.list[0];
      if (first && !bar?.refused) html = `${say(`${first.text}${errors.size > 1 ? ` (và ${errors.size - 1} lỗi khác)` : ''}`, 'bad', 'alert')}<button type="button" class="pm-goto">Sửa</button>`;
      else if (bar) html = say(bar.text, bar.kind, bar.kind === 'bad' ? 'alert' : 'status');
      else if (draft || n) html = say(draft ? 'Chưa lưu' : `${ui.before.periods.length ? 'Đổi ' : ''}${n} giá`, '');
      if (ui.screen !== 'view' || draft) html += `${html ? '' : '<span class="price-dirty"></span>'}<button type="button" class="price-back">Hủy</button><button type="button" class="price-table-save primary">Tiếp tục</button>`;
    }
    foot.classList.toggle('ask', Boolean(ui.ask));
    foot.hidden = !html;
    if (foot.shown !== html) { foot.innerHTML = html; foot.shown = html; }   // không đổi thì để nguyên, kẻo mất nút đang bấm
  }
  const setBar = (kind, text, refused = false) => { bar = { kind, text, refused }; renderFoot(); };   // refused: vừa dán mà không dán gì, nói trước lỗi có sẵn trong bảng
  // Đang gõ: cập nhật màu ô, "Tăng/Giảm …", ô ngày và chân khung tại chỗ, không vẽ lại ô nhập.
  function updateGrid() {
    const errors = check();
    const byUid = new Map(form.rows.map(row => [row.uid, row])), period = current();
    const mark = (input, error) => { input.classList.toggle('bad', Boolean(error)); if (error) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); };
    for (const input of dialog.querySelectorAll('input[data-tier]')) {
      const row = byUid.get(Number(input.dataset.row)), tier = input.dataset.tier, edited = editedCell(row, period, tier);
      input.classList.toggle('edited', edited && ui.before.periods.length > 0);
      input.classList.toggle('same', !edited);
      mark(input, errors.cells.get(`${row.uid}|${period.uid}|${tier}`));
      const diff = $(`td.pm-diff[data-row="${row.uid}"]`), was = digits(form.base.get(cellKey(row, period))?.[tier]), is = valueOf(row, period, tier);
      if (diff) diff.textContent = edited && was != null && is != null ? changeText(model.priceTableChange(was, is)) : '';
    }
    for (const input of dialog.querySelectorAll('input[data-f="kho"]')) mark(input, errors.rows.get(Number(input.dataset.row)));
    const wrong = period && errors.periods.get(period.uid);
    for (const input of dialog.querySelectorAll('.pm-date')) mark(input, wrong && (/^Đến/.test(wrong) ? input.dataset.pf === 'to' : /^Trùng/.test(wrong) || input.dataset.pf === 'from'));
    renderFoot(errors);
  }

  // Vẽ lại cả khung, giữ con trỏ ở ô đang đứng.
  function rerender() {
    const d = document.activeElement?.dataset ?? {}, id = document.activeElement?.id;
    const key = !dialog.contains(document.activeElement) ? '' : d.tier ? `input[data-row="${d.row}"][data-tier="${d.tier}"]` : d.f ? `input[data-row="${d.row}"][data-f="${d.f}"]` : id ? `#${id}` : '';
    render();
    if (key) $(key)?.focus();
  }
  function focusInput(selector) {
    const input = $(selector);
    input?.focus();
    input?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  const priceInput = (row, tier) => `input[data-row="${row}"][data-tier="${tier}"]`;
  const firstPrice = () => priceInput(form.rows[0]?.uid, ui.tiers[0]);

  // ---- Chuyển màn ----
  // tier: loại giá vừa bấm; không có thì cả hai. extra: loại giá bật tắt bằng ô tích; đợt mới mở cả hai thì không cho giấu loại nào.
  function openEdit(period, tier = '') {
    ui.before ??= structuredClone(form);
    const both = hasTt(ui.before);
    Object.assign(ui, { screen: 'edit', period: period.uid, tiers: both && !tier ? [...TIERS] : [tier || 'khach'], extra: !both || tier === 'khach' ? 'tt' : !tier && period.fresh ? '' : 'khach', ask: null });
    bar = null;
    render();
  }
  // Giá mới (Q6 của BANG-GIA-01): một đợt mới chép giá của các đợt còn dùng để sửa; gõ ngày xong thì các đợt đó kết thúc ngày
  // liền trước. Chép riêng từng loại giá: hai loại có thể do hai đợt khác ngày giữ, chép thiếu là loại kia bị dừng. Không đợt nào
  // còn dùng thì chép các đợt hết hạn sau cùng và hiện cả hai loại. Sổ chưa có bảng giá thì điền sẵn nơi đi của các chuyến.
  function newPeriod() {
    ui.before = structuredClone(form);
    const open = form.periods.filter(period => !String(period.to).trim() && isoOf(period.from));
    const lastEnd = form.periods.map(item => isoOf(item.to) ?? '').sort().at(-1);
    const sources = open.length ? [...open].sort((a, b) => isoOf(b.from).localeCompare(isoOf(a.from))) : sorted().reverse().filter(item => (isoOf(item.to) ?? '') === lastEnd);
    const period = { uid: nextUid++, from: '', to: '', fresh: true, live: sources.some(item => stateOf(item) === 'now'), closes: open.map(item => item.uid) };
    if (!form.rows.length) form.rows = tripOrigins().map(newRow);
    if (!form.rows.length) form.rows = [newRow()];
    for (const row of form.rows) for (const tier of TIERS) {
      const text = sources.map(item => cellOf(row, item)[tier]).find(item => String(item).trim());
      if (text) setCell(row, period, tier, text, text);
    }
    form.periods.push(period);
    openEdit(period, !hasTt() ? 'khach' : open.length ? 'tt' : '');
    $('#pm-from')?.focus();
  }
  function tripOrigins() {
    const counts = new Map();
    for (const trip of ctx.snapshot?.trips ?? []) { const key = keyOf(trip.origin); if (key && !trip.deleted) counts.set(key, (counts.get(key) ?? 0) + 1); }
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12).map(([name]) => name);
  }
  function openShips(asked) {
    ui.before ??= structuredClone(form);
    Object.assign(ui, { screen: 'ships', asked, ask: null });
    bar = null;
    render();
    focusTitle();
  }
  // Đưa con trỏ tới chỗ của lỗi đầu tiên; lỗi ở đợt khác thì mở đợt đó.
  function goTo(item) {
    if (!item) return;
    const period = item.periods?.includes(ui.period) ? current() : form.periods.find(one => one.uid === item.periods?.[0]) ?? current() ?? mainPeriod();
    if (ui.screen !== 'edit' || period.uid !== ui.period) openEdit(period);
    if (item.tier && !ui.tiers.includes(item.tier)) ui.tiers = [...TIERS];
    if (item.row && !item.tier) form.rows.find(row => row.uid === item.row).fresh = true;
    render();
    focusInput(item.tier ? priceInput(item.row, item.tier) : item.row ? `input[data-row="${item.row}"][data-f="kho"]` : '.pm-date.bad');
  }
  function foldSameDay(fresh) {
    const same = sameDay(fresh);
    if (!same) return;
    for (const row of form.rows) for (const tier of TIERS) setCell(row, same, tier, cellOf(row, fresh)[tier]);
    form.periods = form.periods.filter(item => item !== fresh);
    ui.period = same.uid;
  }
  function next() {
    ui.tried = true;
    bar = null;
    if (ui.screen === 'ships') { addShips([$('#pm-ship-new').value]); if (!ui.asked && !typed()) { back(); return; } }   // tên gõ dở, chưa bấm "Thêm", cũng tính
    if (ui.screen === 'edit') {
      const { closes, fresh } = current(), again = fresh && !closes.length && form.rows.some(row => hasPrice(cellOf(row, current())));   // dùng lại giá đã hết hạn
      if (!check().size && !typed() && !again) { render(); setBar('bad', ui.before.periods.length ? 'Chưa đổi gì' : 'Chưa có giá nào'); return; }
    }
    startReview();
  }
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
    if (ui.screen !== 'view') {
      if (typed()) { setBar('bad', 'Đang đổi giá dở. Bấm Hủy rồi dán lại.'); return; }
      form = ui.before;
    }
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
    bar = count || added ? { kind: 'ok', text: `Đã dán ${[count ? `${count} dòng giá vào ${periods.size} đợt` : '', added ? `${added} shipper giá TT` : ''].filter(Boolean).join(' và ')}` }
      : { kind: 'bad', text: 'Không thấy dòng giá nào. Trên Sheet chọn từ cột EFFECTIVE FROM tới TT PRICE rồi dán lại.' };
    ui.showAll = true;
    showView();
  }
  // Dán một khối từ ô đang đứng sang phải và xuống dưới, theo đúng các ô đang hiện; rộng hơn số cột đang hiện thì không dán gì.
  // Giá thuộc về nơi đứng cạnh nó: dán tên chỉ dời cả hàng vào đúng thứ tự dán (placeNames). Ngoại lệ duy nhất, chỉ một lần: cột giá dán riêng lên nơi
  // máy điền sẵn hay đã lưu (form.laid), hoặc giá ở hàng chưa có tên, thì dán tên đè lên là giá sang tên mới theo từng dòng, nơi cũ lấy lại giá trước đó.
  function fillBlock(el, text) {
    const fields = ['kho', ...(ui.den ? ['den'] : []), ...ui.tiers], at = fields.indexOf(el.dataset.tier ?? el.dataset.f), byName = !TIERS.includes(fields[at]);
    const start = form.rows.findIndex(row => row.uid === Number(el.dataset.row)), period = current(), all = splitLines(text);
    const wide = Math.max(...all.map(cells => cells.length)), key = (row, tier) => `${cellKey(row, period)}|${tier}`;
    if (wide > fields.length - at) { setBar('bad', `Chưa dán: vùng chép có ${wide} cột, từ ô này chỉ còn ${fields.length - at} cột`, true); return; }
    const lines = all.slice(0, all.findLastIndex(cells => cells.some(Boolean)) + 1);   // ô trống sau dòng cuối là chép dư: không xóa giá đang có
    if (!lines.length) return;
    const parts = lines.map(cells => Object.fromEntries(cells.map((cell, c) => [fields[at + c], cell])));
    const saved = row => ui.before.rows.some(was => was.uid === row.uid);
    let block = form.rows.slice(start, start + parts.length), left = '';
    if (byName) {
      // Nơi đã lưu vừa được dán giá riêng mà cột tên đẩy nó sang dòng khác: không biết giá là của tên đang thấy hay tên sắp dán, nên không dán gì.
      const unsure = TIERS.findLast(tier => !parts.some(part => part[tier]) && form.rows.some(row => saved(row) && form.laid.has(key(row, tier)) && movesPlace(form.rows, start, parts, row)));
      if (unsure) { setBar('bad', `Chưa dán: không rõ giá vừa dán là của nơi nào. Chép đủ các cột ${fields.slice(0, fields.indexOf(unsure) + 1 || fields.length).map(name => COLS[name]).join(', ')}, dán cùng một lần`, true); return; }
      const laid = block.flatMap((row, k) => TIERS.filter(tier => form.laid.has(key(row, tier)) || ((!keyOf(row.kho) || fillsDen(form.rows.slice(start, start + parts.length), parts, k, saved)) && String(cellOf(row, period)[tier]).trim()))
        .map(tier => ({ row, k, tier, value: cellOf(row, period)[tier] })));
      for (const { row, tier } of laid) { setCell(row, period, tier, form.laid.get(key(row, tier)) ?? ''); form.laid.delete(key(row, tier)); }
      // Nơi ở chỗ khác đang có giá chưa lưu mà dòng này cũng mang giá: để thành hai hàng cho người dùng thấy, không đè mất giá nào.
      const clash = (row, k) => laid.some(item => item.k === k && !parts[k][item.tier] && editedCell(row, period, item.tier) && String(cellOf(row, period)[item.tier]).trim());
      const placed = placeNames(form.rows, start, parts, { make: newRow, saved, clash, keep: row => row.hint || form.periods.some(item => hasPrice(cellOf(row, item))) });
      ({ block, rows: form.rows } = placed);
      for (const row of block) for (const tier of TIERS) form.laid.delete(key(row, tier));   // đã dán tên: giá là của nơi đó
      for (const { k, tier, value } of laid) setCell(block[k], period, tier, value);
      if (placed.stay.length) left = `. Còn ${placed.stay.map(row => keyOf(row.kho)).join(', ')} ở dưới vì đã có giá`;
    } else {
      const end = block.findIndex(row => block[0].own && !row.own);   // cột giá dán cho các nơi người tự đưa vào thì không tràn sang nơi khác
      const more = lines.length - (end < 0 ? block.length : end);
      if (more) left = `, thừa ${more} dòng vì ${end < 0 ? 'hết nơi đi' : 'các nơi ở dưới không có trong cột nơi đi vừa dán'}`;
      if (end >= 0) block = block.slice(0, end);
      const pasted = TIERS.filter(tier => parts.some(part => tier in part));
      for (const row of block.filter(item => !item.own && !item.named && (item.hint || saved(item)))) for (const tier of pasted) if (!form.laid.has(key(row, tier))) form.laid.set(key(row, tier), cellOf(row, period)[tier]);
    }
    block.forEach((row, k) => { for (const tier of ui.tiers) if (tier in parts[k]) setCell(row, period, tier, priceTidy(parts[k][tier])); });
    rerender();
    if (byName) focusInput(`input[data-row="${block[0].uid}"]`);
    setBar(left ? 'bad' : 'ok', `Đã dán ${block.length} dòng${left}`);
  }
  // Ngày của đợt. Đang gõ dở thì chưa báo sai; rời ô hay Enter mới báo. Giá mới: các đợt còn dùng kết thúc ngày liền trước,
  // ngày chưa dùng được thì chúng vẫn để còn dùng.
  function setDate(el, final) {
    const period = current(), field = el.dataset.pf;
    if (final) el.value = dateTidy(el.value);
    if (final || !el.value.trim() || isoOf(el.value)) period[field] = el.value;
    if (period.fresh) {
      const from = isoOf(period.from);
      for (const item of form.periods) if (period.closes.includes(item.uid)) item.to = from && from > (isoOf(item.from) ?? '9') ? dmy(addDays(from, -1)) : '';
    }
    updateGrid();
  }

  const failText = result => result.error === 'NO_CHANGE' ? 'Bảng giá không có gì thay đổi.'
    : result.error === 'STALE_LEDGER' ? 'Sổ vừa thay đổi ở nơi khác nên chưa lưu. Chép lại các giá vừa sửa, đóng khung, tải lại sổ rồi sửa lại.'
      : result.message || 'Chưa lưu được bảng giá.';
  // Bước 1 của Lưu (BANG-GIA-05): kiểm tại trang, rồi hỏi server lưu thử (preview_price_table: chạy đúng lệnh lưu rồi hoàn tác)
  // để thấy trước chuyến nào đổi giá, tổng còn nợ đổi bao nhiêu. Trang không tự tính tiền.
  async function startReview(restore = null) {
    if (sending) return;
    const errors = check();
    if (errors.size) { restore?.(); goTo(errors.list[0]); return; }
    const dropped = restore;   // có là vừa bấm "Xóa đợt này"
    if (freshOne() && sameDay(freshOne())) {   // quay lại sửa thì đợt mới vẫn là đợt mới, kẻo đổi ngày lại thành dời đợt đang dùng
      const kept = structuredClone(form), { period } = ui;
      restore = () => { form = kept; ui.period = period; dropped?.(); };
      foldSameDay(freshOne());
    }
    const body = { customer_id: customerId, expected_version: ctx.snapshot.version, price_table: payload() };
    // Hỏi ở đây vì mọi đường lưu đều qua đây: gõ, dán, dùng lại giá đã hết hạn, sửa lỗi ở đợt khác. Vừa xóa đợt thì đợt đó vẫn xóa.
    if (ttForNobody(original, body.price_table)) {
      if (!dropped) restore?.();
      if (ui.screen === 'ships') setBar('bad', 'Chọn ít nhất một shipper'); else openShips(ui.screen === 'edit' && !dropped ? 'edit' : 'view');
      return;
    }
    review = { body, result: null, unknown: false, restore };
    sending = true;
    render();
    let outcome;
    try { outcome = await post('/api/v7/price-table/preview', { ...body, idempotency_key: crypto.randomUUID() }); } catch { outcome = { ok: false, result: {} }; }
    sending = false;
    if (!review || review.body !== body) return;
    if (outcome.ok) review.result = outcome.result;
    else if (['NO_CHANGE', 'STALE_LEDGER'].includes(outcome.result.error) || /^(INVALID_PRICE_TABLE|PRICE_)/.test(outcome.result.error ?? '')) {
      leaveReview();
      setBar('bad', failText(outcome.result));
      return;
    } else review.unknown = true;   // máy chủ chưa tính được: vẫn cho xem bảng đổi gì và lưu, lưu xong báo từng chuyến như cũ
    render();
    $('.price-review-save')?.focus();
  }
  // Bước 2: lưu thật đúng bảng và phiên bản sổ đã xem; sổ đổi giữa chừng thì server trả STALE_LEDGER.
  async function save(button) {
    if (sending || !review || mustWait()) return;
    sending = true; button.disabled = true; review.saving = true;
    let outcome;
    try {
      outcome = await post('/api/v7/price-table', { ...review.body, idempotency_key: crypto.randomUUID() });
    } catch {
      sending = false; button.disabled = false;
      leaveReview();
      setBar('bad', 'Chưa rõ đã lưu chưa. Đóng khung, tải lại sổ rồi mở Bảng giá để kiểm tra.');
      return;
    }
    sending = false; button.disabled = false;
    if (!outcome.ok) {
      leaveReview();
      setBar('bad', failText(outcome.result));
      return;
    }
    root.querySelector('.page-more')?.removeAttribute('open');   // menu ⋯ còn mở sẽ che thông báo trước → sau
    closeDialog();
    try { await api.read(); } catch { showNotice('Đã lưu bảng giá; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
    showNotice(savedNotice(outcome.result));
  }
  function renderReview() {
    const { result, unknown } = review, changes = tableChanges(original, review.body.price_table);
    const trips = tripsOf(), repriced = result?.repriced_trips ?? [], delta = BigInt(result?.repriced_delta_vnd ?? 0);
    const kept = result ? [result.typed_trips ? `${result.typed_trips} chuyến gõ tay` : '', result.locked_trips ? `${result.locked_trips} chuyến ở tháng cũ` : '',
      result.no_price_trips ? `${result.no_price_trips} chuyến không còn giá trong bảng` : ''].filter(Boolean) : [];
    // Hàng nhóm theo khoảng ngày có giá đổi. Một khoảng đúng bằng một đợt thì các dòng tóm tắt đã nói ngày, không nhắc lại.
    const spanOf = row => `${row.from}|${row.to ?? ''}`, spans = new Set(changes.rows.map(spanOf)), tiers = new Set(changes.rows.map(row => row.tier));
    const [span] = spans, holds = (table, one = false) => table.periods.some(item => one ? `${item.valid_from}|${item.valid_to ?? ''}` === span : item.valid_from === span?.split('|')[0]);
    const now = review.body.price_table, edited = spans.size === 1 && holds(original) && holds(now), dated = spans.size > 1 || !(holds(original, true) || holds(now, true));
    const facts = [...(edited ? [['Sửa giá đợt', `từ ${dmy(changes.rows[0].from)}`]] : []), ...changes.lines, ...(unknown ? [['Chuyến đổi giá', 'Chưa tính được, lưu xong sẽ báo từng chuyến']] : !result ? [['Chuyến đổi giá', 'Đang tính…']] : [
      ['Chuyến đổi giá', repriced.length ? `${repriced.length} chuyến` : 'không có'], ['Khách còn nợ', delta === 0n ? 'không đổi' : `${changeText(delta).toLowerCase()} đ`],
      ...(kept.length ? [['Giữ nguyên giá', kept.join(', ')]] : []), ...(result.ready_count ? [['Chưa có giá', `${result.ready_count} chuyến điền được sau khi lưu`]] : [])])];
    const table = (cls, heads, rows) => `<table class="${cls}"><thead><tr>${heads.map(([text, num]) => `<th${num ? ' class="num"' : ''}>${text}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
    const price = value => (value == null ? '—' : fmt(value));
    const anyWas = changes.rows.some(row => row.was != null), kind = tiers.size === 1 ? NAME[changes.rows[0].tier] : '';
    const priceRows = changes.rows.map((row, i) => `${dated && (!i || spanOf(changes.rows[i - 1]) !== spanOf(row)) ? `<tr class="rv-group"><th colspan="${anyWas ? 3 : 2}">Từ ${escape(dmy(row.from))}${row.to ? ` đến ${escape(dmy(row.to))}` : ''}</th></tr>` : ''}
      <tr><th scope="row">${escape(row.kho)}${row.den ? ` → ${escape(row.den)}` : ''}${tiers.size > 1 ? ` <small>${NAME[row.tier]}</small>` : ''}</th>${anyWas ? `<td class="num">${price(row.was)}</td>` : ''}<td class="num is-new">${price(row.is)}</td></tr>`).join('');
    const tripRows = repriced.map(item => {
      const trip = trips.get(item.trip_id) ?? {};
      return `<tr><th scope="row">${escape(item.container ?? trip.container ?? '')}</th><td>${trip.event_date ? escape(dateText(trip.event_date)) : ''}</td><td>${escape(trip.origin ?? '')}</td><td>${escape(TIER[item.tier] ?? '')}</td>
        <td class="num">${price(item.before_vnd)}</td><td class="num is-new">${price(item.after_vnd)}</td></tr>`;
    }).join('');
    dialog.innerHTML = `<div class="price-table-panel price-review">${head('Lưu thay đổi này?', '', true)}
      <div class="pm-scroll"><dl class="rv-facts"${result || unknown ? '' : ' aria-busy="true"'}>${facts.map(([label, text]) => `<div><dt>${escape(label)}</dt><dd>${escape(text)}</dd></div>`).join('')}</dl>
        ${repriced.length ? `<details class="rv-trips"><summary>Xem ${repriced.length} chuyến đổi giá</summary>${table('rv-list', [['Số container'], ['Ngày chuyến'], ['Nơi đi'], ['Loại giá'], ['Đang ghi', 1], ['Giá mới', 1]], tripRows)}</details>` : ''}
        ${priceRows ? table('rv-list rv-prices', [['Nơi đi'], ...(anyWas ? [[kind ? `${kind} trước` : 'Trước', 1], [kind ? `${kind} mới` : 'Sau', 1]] : [[kind || 'Giá', 1]])], priceRows) : ''}</div>
      <footer class="price-foot"><span class="price-dirty"></span><button type="button" class="price-review-back">Quay lại sửa</button>
        <button type="button" class="price-review-save primary"${result || unknown ? '' : ' disabled'}>${repriced.length ? `Lưu và đổi giá ${repriced.length} chuyến` : 'Lưu'}</button></footer></div>`;
  }
  // Rời bước xem lại mà chưa lưu: về đúng màn trước; đợt vừa xóa thì hiện lại.
  function leaveReview() { review?.restore?.(); review = null; render(); }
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
    if (!form || !(el.dataset.tier || el.dataset.f || el.dataset.pf)) return;
    bar = null; ui.ask = null;
    if (el.dataset.pf) { setDate(el, false); return; }
    for (const tier of el.dataset.tier ? [el.dataset.tier] : TIERS) form.laid.delete(`${cellKey(rowOf(el), current())}|${tier}`);   // gõ tay giá hay tên: giá là của nơi đó
    if (el.dataset.tier) setCell(rowOf(el), current(), el.dataset.tier, el.value); else Object.assign(rowOf(el), { [el.dataset.f]: el.value, hint: false, named: true });
    updateGrid();
  });
  dialog.addEventListener('change', event => {
    const el = event.target;
    if (!form) return;
    if (el.dataset.tier) { el.value = priceTidy(el.value); setCell(rowOf(el), current(), el.dataset.tier, el.value); updateGrid(); }
    else if (el.dataset.f) { rowOf(el)[el.dataset.f] = el.value = keyOf(el.value); updateGrid(); }
    else if (el.dataset.pf) setDate(el, true);
    else if (el.matches('.price-tier-tick')) {
      // Bỏ tích thì loại giá đó về như lúc vào màn này: không để giá vừa gõ nằm ẩn mà vẫn lưu, cũng không bỏ giá vừa dán từ Sheet.
      if (!el.checked) for (const row of form.rows) { const key = cellKey(row, current()); setCell(row, current(), ui.extra, (ui.before.cells.get(key) ?? form.base.get(key))?.[ui.extra] ?? ''); form.laid.delete(`${key}|${ui.extra}`); }
      ui.tiers = TIERS.filter(tier => (tier === ui.extra ? el.checked : ui.tiers.includes(tier)));
      render();
      $('.price-tier-tick')?.focus();
    } else if (el.matches('.price-ship-tick')) {
      const { name } = el.dataset;
      if (el.checked) addShips([name]); else form.ships = form.ships.filter(ship => keyOf(ship) !== name);
      const typedName = $('#pm-ship-new').value;   // vẽ lại giữ tên đang gõ, trừ đúng tên ô vừa bấm: kẻo "Tiếp tục" thêm lại shipper vừa bỏ tích
      bar = null; render(); $('#pm-ship-new').value = keyOf(typedName) === name ? '' : typedName;
      [...dialog.querySelectorAll('.price-ship-tick')].find(item => item.dataset.name === name)?.focus();
    }
  });
  dialog.addEventListener('focusin', event => { if (event.target.dataset?.tier) event.target.select(); });
  dialog.addEventListener('paste', event => {
    const el = event.target, text = event.clipboardData?.getData('text/plain') ?? '';
    if (!form || loading || failed || review) return;
    if (el.matches?.('.pm-paste') || (ui.screen !== 'ships' && /[\t\n]/.test(text.trim()) && looksFlat(text))) { event.preventDefault(); importFlat(text); return; }
    if (!/[\t\n]/.test(text.replace(el.dataset?.tier ? /\r?\n$/ : /[\r\n]+$/, ''))) return;   // một ô thì trình duyệt tự dán; dòng đầu trống vẫn là cả cột, cắt đi thì giá nhảy lên nơi đầu
    if (el.dataset?.tier || el.dataset?.f) { event.preventDefault(); fillBlock(el, text); }
    else if (el.id === 'pm-ship-new') {
      event.preventDefault();
      const added = addShips(text.split(/\r?\n/).map(line => line.split('\t')[0]));
      render();
      setBar('ok', `Đã thêm ${added} shipper giá TT`);
    }
  });
  function move(el, step) {
    const at = form.rows.findIndex(row => row.uid === Number(el.dataset.row));
    const target = form.rows[at + step];
    el.dispatchEvent(new Event('change', { bubbles: true }));
    const input = target && $(`input[data-row="${target.uid}"][${el.dataset.tier ? `data-tier="${el.dataset.tier}"` : `data-f="${el.dataset.f}"`}]`);
    input?.focus();
    return Boolean(input);
  }
  dialog.addEventListener('keydown', event => {
    const el = event.target;
    const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    if ((el.dataset.tier || el.dataset.f) && plain && ['Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      // SO-GON-04 (L5): Enter và mũi tên xuống sang ô cùng cột hàng dưới, mũi tên lên sang hàng trên; Enter ở hàng cuối thì tới Tiếp tục.
      event.preventDefault();
      if (!move(el, event.key === 'ArrowUp' ? -1 : 1) && event.key === 'Enter') $('.price-table-save')?.focus();
    } else if (event.key === 'Enter' && el.dataset.pf) {
      event.preventDefault();
      setDate(el, true);
      if (!check().periods.has(ui.period)) focusInput(firstPrice());
    } else if (event.key === 'Enter' && el.id === 'pm-ship-new') { event.preventDefault(); $('.price-ship-add')?.click(); }
  });
  dialog.addEventListener('click', event => {
    if (!form || event.target === dialog) return;   // hộp nhập (CHUAN-GIAO-DIEN-01): bấm nền không làm gì, thoát bằng Đóng hay Esc
    const cell = event.target.closest('.pm-cell');
    if (cell) { openEdit(periodOf(cell), cell.dataset.gia); focusInput(priceInput(cell.dataset.row, cell.dataset.gia)); return; }
    const button = event.target.closest('button');
    if (!button) return;
    if (review?.saving) return;   // đang ghi: chờ máy chủ trả lời rồi mới đóng hay quay lại
    if (button.matches('.price-table-close')) { if (review) leaveReview(); requestClose(); }
    else if (loading || failed) return;
    else if (button.matches('.price-review-save')) api.track(save(button));
    else if (button.matches('.price-review-back')) { leaveReview(); $('.price-table-save')?.focus(); }
    else if (button.matches('.price-stay')) { ui.ask = null; renderFoot(); (ui.screen === 'edit' ? $(firstPrice()) : $('.price-grid-title'))?.focus(); }
    else if (button.matches('.price-discard')) ui.ask.yes();
    else if (button.matches('.price-back')) back();
    else if (button.matches('.price-table-save')) next();
    else if (button.matches('.pm-goto')) goTo(check().list[0]);
    else if (button.matches('.price-new-open')) newPeriod();
    else if (button.matches('.pm-period')) { openEdit(periodOf(button), button.dataset.gia); focusTitle(); }
    else if (button.matches('.price-ship-open')) openShips('');
    else if (button.matches('.pm-older')) { ui.showAll = !ui.showAll; render(); $('.pm-older')?.focus(); }
    else if (button.matches('.pm-day')) { const input = $('#pm-from'); bar = null; input.value = dmy(button.dataset.iso); setDate(input, true); if (!check().periods.has(ui.period)) focusInput(firstPrice()); }
    else if (button.matches('.pm-rename')) { rowOf(button).fresh = true; render(); focusInput(`input[data-row="${button.dataset.row}"][data-f="kho"]`); }
    else if (button.matches('.pm-den-add')) { ui.den = true; render(); focusInput(`input[data-row="${form.rows.at(-1).uid}"][data-f="den"]`); }
    else if (button.matches('.price-row-add')) {
      const row = newRow();
      form.rows.push(row);
      ui.added = true;
      if (hasTt()) ui.tiers = [...TIERS];   // nơi đi mới cần cả hai giá
      render();
      focusInput(`input[data-row="${row.uid}"][data-f="kho"]`);
    } else if (button.matches('.price-outside-add')) {
      const added = outsideOrigins().map(([name]) => newRow(name));
      ui.before = structuredClone(form);
      form.rows.push(...added);
      openEdit(mainPeriod());
      focusInput(priceInput(added[0]?.uid, 'khach'));
    } else if (button.matches('.price-period-drop') && !sending) {
      const kept = structuredClone(form);
      form.periods = form.periods.filter(period => period.uid !== ui.period);
      startReview(() => { form = kept; });
    } else if (button.matches('.price-ship-add')) {
      const typedName = $('#pm-ship-new')?.value ?? '';
      const added = addShips([typedName]);
      render();
      if (!added && typedName.trim()) setBar('bad', 'Shipper này đã tính giá TT');
      $('#pm-ship-new')?.focus();
    }
  });
  // Esc: rời bước xem lại, đóng câu hỏi, về màn đọc, rồi mới đóng khung; còn thứ chưa lưu thì hỏi.
  if (typeof document.addEventListener === 'function') document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !form) return;
    if (review) { if (!review.saving) leaveReview(); } else if (ui.ask) { ui.ask = null; renderFoot(); focusTitle(); } else if (ui.screen !== 'view' && !loading && !failed) back(); else requestClose();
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
