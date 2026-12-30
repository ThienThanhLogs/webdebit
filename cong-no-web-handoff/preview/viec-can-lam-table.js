/* Bảng sổ × loại việc của Việc cần làm (package 2/11, VIEC-DOI-CHIEU-01). Tab Số nợ lệch (đối soát với Sheet sổ nợ) gỡ 10/12/2026. */
globalThis.InboxTable = (() => {
  'use strict';
  const groups = [
    { key: 'money', label: 'Tiền vào sổ', keys: ['missing', 'removed'] },
    { key: 'trips', label: 'Chuyến', keys: ['trips_new', 'trips_check', 'pending'] },
    { key: 'setup', label: 'Thiết lập sổ', keys: ['baseline', 'commodity', 'transport', 'ps', 'text_diff'] },
  ];
  // AUDIT-UX-1217 (QT-04): nhóm việc trong chi tiết một sổ, và nhóm mà mỗi ô ở bảng mở tới.
  const workGroups = [['removed', 'Booking đã bỏ'], ['missing', 'Chưa giá'], ['checks', 'Cần xem'], ['new', 'Chuyến mới'], ['ps', 'Phụ phí'], ['setup', 'Thiết lập sổ']];
  const groupOf = { missing: 'missing', removed: 'removed', checks: 'checks', text_diff: 'checks', trips_new: 'new', ps: 'ps', baseline: 'setup', commodity: 'setup', transport: 'setup' };
  const inFilter = (b, filter) => !filter || !!groups.find(g => g.key === filter)?.keys.some(key => count(b, key));
  const paths = {
    book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
    down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6', right: 'M9 6l6 6-6 6', left: 'M15 6l-6 6 6 6', check: 'M5 12.5l4.5 4.5L19 7',
  };
  const icon = (name, size = 14) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
  const count = (b, key) => typeof b[key] === 'object' && b[key] !== null ? (b[key].count ?? b[key].ready + b[key].review) : b[key] ?? 0;
  function parseMillions(text) {
    const match = /^(\d+)(?:[,.](\d{1,6}))?$/.exec(String(text).trim());
    if (!match) throw Error('Nhập giá bằng triệu đồng, dùng dấu phẩy cho phần lẻ.');
    const value = BigInt(match[1]) * 1000000n + BigInt((match[2] ?? '').padEnd(6, '0'));
    if (value <= 0n || value > 9223372036854775807n) throw Error('Giá phải lớn hơn 0 và trong giới hạn số tiền.');
    return value.toString();
  }
  function millionInput(value) {
    const n = BigInt(value), fraction = (n % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
    return `${n / 1000000n}${fraction ? ',' + fraction : ''}`;
  }
  // Chuyến chưa giá theo server (`is_missing_price`: chưa đơn giá và không phải dòng phí lẻ không container). Bản thiếu trường đó
  // thì tính theo cùng luật. Dòng phí lẻ đã tính nợ bằng phụ phí: ghi đơn giá vào đó là cộng nợ sai.
  const isMissing = r => r.status === 'confirmed' && r.unit_price_vnd == null
    && (typeof r.is_missing_price === 'boolean' ? r.is_missing_price : !(r.other_fee_vnd != null && !r.container));
  // GIA-TUYEN-01: chuyến chưa giá sửa được, gom theo nơi đi → nơi đến + shipper (bảng giá tách giá TT theo shipper, BANG-GIA-01).
  // Chuyến thiếu container, nơi đi hoặc nơi đến không gom. `last`: giá của chuyến đã có giá cùng khóa, ngày chuyến gần nhất; chỉ để gợi ý.
  function priceGroups(ledger) {
    const trips = ledger?.trips ?? [];
    const key = r => (r.origin && r.destination ? JSON.stringify([r.origin, r.destination, r.shipper ?? '']) : null);
    const last = new Map();
    for (const r of trips) {
      const k = key(r);
      if (!k || r.status !== 'confirmed' || r.unit_price_vnd == null || BigInt(r.unit_price_vnd) <= 0n) continue;
      const seen = last.get(k), date = r.event_date ?? '';
      if (!seen || date > seen.date || (date === seen.date && r.id > seen.id)) last.set(k, { price: r.unit_price_vnd, date, id: r.id });
    }
    const groups = new Map();
    for (const r of trips) {
      const k = key(r);
      if (!k || !r.container || !isMissing(r) || r.editable !== true) continue;
      if (!groups.has(k)) groups.set(k, { key: k, origin: r.origin, destination: r.destination, shipper: r.shipper ?? '', trips: [], last: last.get(k) ?? null });
      groups.get(k).trips.push(r);
    }
    const list = [...groups.values()];
    for (const g of list) {
      g.trips.sort((a, b) => (a.event_date ?? '').localeCompare(b.event_date ?? '') || a.id - b.id);
      // Shipper chỉ ghi ra khi cùng tuyến có nhiều nhóm, để không thêm chữ thừa.
      const twins = list.filter(o => o.origin === g.origin && o.destination === g.destination).length > 1;
      g.label = `${g.origin} → ${g.destination}${twins ? ` · ${g.shipper || 'không shipper'}` : ''}`;
    }
    return list.sort((a, b) => b.trips.length - a.trips.length || (a.trips[0].event_date ?? '').localeCompare(b.trips[0].event_date ?? ''));
  }
  // GIA-BOOKING-01: gợi ý giá booking của một chuyến; luật chung ở model (cùng dùng cho ô giá Sổ khách).
  const bookingHint = (ledger, row) => SoKhachV7Model.bookingHint(ledger, row);
  // Hàng tuyến có nút booking khi mọi chuyến của tuyến có cùng gợi ý (cùng đơn giá và cùng phụ phí sẽ điền).
  function groupBooking(ledger, group) {
    const hints = group.trips.map(row => bookingHint(ledger, row)), first = hints[0];
    return first?.unit && hints.every(hint => hint?.unit === first.unit && hint.fee === first.fee) ? first : null;
  }
  // Sổ còn ít nhất một việc: số trên menu và bảng Dọn chi tiết cùng đếm thế này (bot hỏi đáp chép lại ở tools/zalo_bot/so_con_viec.py).
  function books(data, dashboard, unsorted = []) {
    const map = new Map((data?.books ?? []).map(b => [b.customer_id, { ...b }]));
    const add = (items, key) => (items ?? []).forEach(item => {
      if (!map.has(item.customer_id)) map.set(item.customer_id, { customer_id: item.customer_id });
      map.get(item.customer_id)[key] = item.count ?? 1;
    });
    add(dashboard?.todo.missing_price, 'missing'); add(dashboard?.todo.pending_review, 'pending');
    add(dashboard?.todo.no_baseline, 'baseline');
    // Sổ đã có mặt hàng mà vẫn "chưa phân loại" là Sầu riêng thiếu cảng/bộ: chỉ hỏi đúng phần còn thiếu.
    add(unsorted.filter(item => !item.commodity), 'commodity'); add(unsorted.filter(item => item.commodity), 'transport');
    return [...map.values()].filter(b => groups.some(g => g.keys.some(key => count(b, key))));
  }
  // BAO-THIEU-PHI-01: mỗi chuyến có thể thiếu phí một dòng chữ, chỉ để biết: không nút, nhập phí xong thì tự hết.
  function missingFees(data, { esc, label, year }) {
    const day = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}${year && iso.slice(0, 4) !== year ? `/${iso.slice(0, 4)}` : ''}` : '';
    const rows = (data?.missing_fees?.items ?? []).map(row => `<li><b>Thiếu ${esc(row.fees.join(', '))}</b><span>${esc([
      row.customer_id === null ? 'Chưa có trong sổ nào' : label(row), row.container, day(row.date)].filter(Boolean).join(' · '))}</span></li>`);
    const list = rows.length ? `<ul class="missing-fees" aria-label="Chuyến có thể thiếu phí">${rows.join('')}</ul>` : '';
    // Không đọc được giấy thì nói ra: im lặng ở đây sẽ bị hiểu là không thiếu gì. Đang tính lại thì chờ lượt đó xong.
    const failed = data?.state === 'ready' && !data.refreshing && data.missing_fees?.unavailable;
    return list + (failed ? '<p class="inbox-note warn">Chưa đọc được giấy bảo hiểm, có thể còn chuyến thiếu phí chưa hiện.</p>' : '');
  }
  function render(data, opts) {
    const { esc, label, dashboard, unsorted, filter, open, details } = opts;
    // WEB-CHINH-01: ngày thôi dùng Sheet sổ nợ, cho dòng đầu.
    const sheetOff = data?.debt_sheet_off ?? null;
    const rank = b => (count(b, 'removed') ? 1000000 : 0) + count(b, 'missing') + (groups[0].keys.some(k => count(b, k)) ? 1 : 0);
    const list = books(data, dashboard, unsorted ?? []).filter(b => groups.some(g => g.keys.some(key => count(b, key)))).sort((a, b) => rank(b) - rank(a) || label(a).localeCompare(label(b), 'vi'));
    const partial = !data || ['computing', 'unavailable'].includes(data.state) || data.failed?.length || !dashboard || opts.unsorted === null;
    const shown = list.filter(b => inFilter(b, filter));
    const fees = missingFees(data, opts);
    const total = list.length ? filter && list.length >= 5 ? `<span>Đang xem</span><strong>${shown.length}/${list.length}</strong><span>sổ còn việc</span>` : `<strong>${list.length}</strong><span>sổ còn việc</span>` : partial ? '<strong>Chưa đủ dữ liệu</strong>' : fees ? '<strong>0</strong><span>sổ còn việc</span>' : '<strong class="all-done">Hết việc</strong>';
    const computing = data?.state === 'computing' ? `đang tính việc từ Sheet ${data.books_done ?? 0}/${data.books_total ?? '—'} sổ` : '';
    const errors = !data ? `<p class="inbox-error" role="alert">${esc(opts.failedText)} <button type="button" class="btn" data-inbox-retry>Thử lại</button></p>` : data.state === 'unavailable' ? '<p class="inbox-note warn">Chưa đọc được bản lấy từ Sheet. Bấm Làm mới để lấy lại; việc dưới đây có thể thiếu.</p>' : data.failed?.length ? `<p class="inbox-note warn">${data.failed.length} sổ chưa tính được, việc của các sổ này có thể thiếu.</p>` : '';
    const showFilters = list.length >= 5;
    const chips = !showFilters ? '' : `<div class="cn-chips filter-chips" role="group" aria-label="Lọc theo nhóm việc"><button type="button" class="cn-chip filter-chip" data-filter="" aria-pressed="${!filter}">Tất cả</button>${groups.map(g => `<button type="button" class="cn-chip filter-chip" data-filter="${g.key}" aria-pressed="${filter === g.key}" title="Số sổ có việc nhóm này · bấm để lọc">${g.label}<span class="cn-count">${list.filter(b => inFilter(b, g.key)).length}</span></button>`).join('')}</div>`;
    const toggle = b => `data-open-book="${b.customer_id}" aria-expanded="${open === b.customer_id}" aria-controls="book-detail-${b.customer_id}"`;
    const pill = (b, key, n, text, tone = '') => `<button type="button" class="cn-chip work-pill ${tone}" data-open-book="${b.customer_id}" data-pill="${b.customer_id}:${key}" aria-expanded="${open === b.customer_id && [null, groupOf[key]].includes(opts.group ?? null)}" aria-controls="book-detail-${b.customer_id}" title="Bấm để mở đúng nhóm việc này của sổ">${n === '' ? '' : `<span class="cn-count${tone === 'danger' ? ' is-alert' : ''}">${n}</span>`}${text}</button>`;
    const cell = (b, key) => {
      const n = count(b, key); if (!n) return '';
      const words = { missing: 'chưa giá', removed: 'booking bỏ', trips_new: 'mới', baseline: 'số dư', commodity: 'mặt hàng', transport: 'cảng/bộ', ps: 'phụ phí', text_diff: 'ô chữ' };
      return pill(b, key, ['baseline', 'commodity', 'transport'].includes(key) ? '' : n, words[key], key === 'removed' ? 'danger' : key === 'missing' ? 'warn' : '');
    };
    const columns = [['missing'], ['removed', 'checks', 'trips_new'], ['baseline', 'commodity', 'transport', 'ps', 'text_diff']];
    // Cột ngoài nhóm đang lọc nhạt đi (dimmed), cột của nhóm đang lọc có đầu xanh (focus); ô không có việc là is-blank (mẫu 2 ẩn ô trống).
    const dim = (i, extra = '') => {
      const own = filter ? ((i === 0 ? 'money' : i === 1 ? 'trips' : 'setup') !== filter ? 'dimmed' : 'focus') : '';
      const all = [own, extra].filter(Boolean).join(' ');
      return all ? ` class="${all}"` : '';
    };
    const rows = shown.map(b => {
      const detail = open === b.customer_id ? `<tr class="work-detail" id="book-detail-${b.customer_id}"><td colspan="5">${detailHtml(b, details?.get(b.customer_id), opts)}</td></tr>` : '';
      return `<tr class="work-row${open === b.customer_id ? ' expanded' : ''}${count(b, 'removed') ? ' has-removed' : ''}" data-book="${b.customer_id}"><th scope="row" class="cn-pin"><button class="book-name" type="button" ${toggle(b)} title="Bấm để xử lý việc của ${esc(label(b))} ngay tại đây">${esc(label(b))}</button></th>${columns.map((keys, i) => { const pills = keys.map(key => key === 'checks' ? count(b, 'trips_check') + count(b, 'pending') ? pill(b, 'checks', count(b, 'trips_check') + count(b, 'pending'), 'cần xem', 'warn') : '' : cell(b, key)).join(''); return `<td${dim(i, pills ? '' : 'is-blank')}><div class="cell-pills">${pills}</div></td>`; }).join('')}<td class="is-key cn-pin-end"><button class="row-toggle" type="button" ${toggle(b)} aria-label="${open === b.customer_id ? 'Đóng' : 'Xử lý'} sổ ${esc(label(b))}">${icon(open === b.customer_id ? 'up' : 'down', 16)}</button></td></tr>${detail}`;
    }).join('');
    // QT-02: dòng Cộng chỉ cộng các sổ đang xem. Loại việc có ở sổ khác mà bộ lọc này không có thì ghi 0, không bỏ trống.
    const totalCount = (key, rows = shown) => rows.reduce((sum, b) => sum + (key === 'checks' ? count(b, 'trips_check') + count(b, 'pending') : count(b, key)), 0);
    const footPart = key => {
      const n = totalCount(key);
      if (!n && !totalCount(key, list)) return '';
      return `${n} ${{ missing: 'chưa giá', removed: 'booking bỏ', checks: 'cần xem', trips_new: 'mới', baseline: 'số dư đầu', commodity: 'mặt hàng', transport: 'cảng/bộ', ps: 'phụ phí', text_diff: 'ô chữ' }[key]}`;
    };
    const foot = showFilters ? `<tfoot><tr><th scope="row" class="cn-pin">${filter ? `Cộng ${shown.length} sổ đang xem` : 'Cộng'}</th>${columns.map((keys, i) => `<td${dim(i)}>${keys.map(footPart).filter(Boolean).join(' · ')}</td>`).join('')}<td class="cn-pin-end"></td></tr></tfoot>` : '';
    const table = shown.length ? `<div class="cn-table-wrap work-scroll"><table class="cn-table is-stack work-table"><thead><tr><th scope="col" class="cn-pin">Khách</th>${['Giá chuyến', 'Chuyến cần xử lý', 'Thiết lập sổ'].map((text, i) => `<th scope="col"${dim(i)}>${text}</th>`).join('')}<th scope="col" class="is-key cn-pin-end"><span class="sr-only">Mở</span></th></tr></thead><tbody>${rows}</tbody>${foot}</table></div>` : fees && !filter && !partial ? '' : `<p class="empty">${icon('check', 28)}${filter ? 'Không có sổ nào có việc loại này.' : partial ? 'Đang chờ đủ dữ liệu để tính việc.' : 'Hôm nay không còn việc.'}</p>`;
    const textCount = totalCount('text_diff', list);
    const textNote = textCount ? `<p class="inbox-note">Lệch chữ: ${textCount} chỗ ở ${list.filter(b => b.text_diff > 0).length} sổ. Không đụng tiền; ${data?.auto?.text_enabled ? 'máy lấy theo Sheet ở lượt tính tới.' : 'máy chưa bật tự lấy theo Sheet.'}</p>` : '';
    const shared = showFilters ? list.filter(b => groups.filter(g => inFilter(b, g.key)).length > 1).length : 0;
    const don = `<section class="inbox work-card" aria-labelledby="h-inbox"><div class="work-toolbar"><h2 id="h-inbox" class="band-count">${total}</h2>${chips}</div><p class="dc-lead">Việc còn dở trên từng sổ web.${shared ? ` Có ${shared} sổ nằm ở hơn một nhóm, nên số sổ của ba nhóm cộng lại nhiều hơn ${list.length}.` : ''}</p>${fees}${opts.actionHtml ?? ''}${opts.undoHtml ?? ''}${table}${textNote}</section>`;
    // WEB-CHINH-01: dòng đầu nói Sheet sổ nợ đã thôi dùng (ngày từ file đánh dấu), kèm cờ đang tính và đang cập nhật.
    const since = /^\d{4}-\d{2}-\d{2}$/.test(sheetOff ?? '') ? ` từ ${sheetOff.slice(8, 10)}/${sheetOff.slice(5, 7)}/${sheetOff.slice(0, 4)}` : '';
    const status = `<section class="viec-status" aria-label="Sheet sổ nợ"><div class="status-line"><strong class="cn-tag is-ok">Sheet sổ nợ đã thôi dùng${esc(since)}</strong><span>Web là sổ chính. Máy không còn so hay chép từ Sheet sổ nợ.</span>${computing ? `<span class="cn-tag is-warning computing">${esc(computing)}</span>` : ''}${opts.stale ? '<span class="muted refreshing" role="status">Đang cập nhật…</span>' : ''}</div></section>`;
    return `${status}${errors}${opts.notice ? (opts.notice.warn ? `<p class="inbox-result warn" role="alert">${esc(opts.notice.text)}</p>` : `<p class="inbox-result" role="status">${icon('check', 18)}${esc(opts.notice)}</p>`) : ''}${opts.gone && open === null ? `<p class="inbox-result warn" role="status">${esc(opts.gone)}</p>` : ''}<div class="viec-panel">${don}</div>`;
  }
  function detailHtml(book, ledger, opts) {
    const { F, esc, href, action } = opts;
    // Khác năm đang làm thì ghi đủ năm, khỏi nhầm kỳ; `full`: luôn ghi đủ (chuyến chưa vào sổ).
    const day = (iso, full = false) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}${full || iso.slice(0, 4) !== String(opts.year ?? iso.slice(0, 4)) ? `/${iso.slice(0, 4)}` : ''}` : '—';
    // QT-01: `where` là đúng chuyến và đúng tháng của việc; thiếu thì chỉ mở sổ.
    const link = (text, where) => `<a href="${esc(href(book.customer_id, where))}">${text}${icon('right')}</a>`;
    const tripAt = r => ({ trip: r.id, month: r.month ?? r.event_date, mo: 'viec' });
    const bookLink = `<a class="open-book" href="${href(book.customer_id)}">Mở cả sổ ${icon('right')}</a>`;
    const bar = chips => `<div class="detail-bar"><strong title="${esc(opts.label(book))}">${esc(opts.label(book))}</strong>${chips}${bookLink}</div>`;
    const btn = (text, attrs, tone = '') => `<button type="button" class="btn ${tone}" ${attrs}${opts.busy ? ' disabled' : ''}>${text}</button>`;
    // K3: dòng Sheet máy không ghi được và không có số web để giữ: người chỉ "Đã xem, hết báo" (ẩn tới khi dòng Sheet đổi, nợ không đổi).
    const closeBtn = (scope, source) => (/^[0-9a-f]{64}$/.test(source ?? '') ? btn('Đã xem, hết báo', `data-close-source="${scope}:${source}"`) : '');
    // `more.cls`: lớp thêm cho dòng (hàng tuyến, chuyến trong tuyến); `more.dateText`: chữ ở cột ngày thay cho ngày của dòng.
    const item = (obj, date, desc, amount, buttons, key = '', more = {}) => {
      const pending = action?.rowKey === key;
      return `<li class="${[pending ? 'pending-action' : key && key === opts.row ? 'is-seen' : '', more.cls ?? ''].join(' ').trim()}"${key ? ` data-detail-key="${esc(key)}"` : ''}><b title="${esc(obj)}">${esc(obj)}</b><span>${esc(more.dateText ?? day(date))}</span><span class="detail-description${pending ? ' action-description' : ''}" title="${esc(pending ? action.text : desc)}">${pending ? `<span id="h-action">${esc(action.inlineText ?? action.text)}</span>` : `${esc(desc)}${more.note ?? ''}`}</span>${amount == null ? '<b class="money"></b>' : F.moneyHtml(amount, { unit: true, sign: Boolean(more.signed), pending: Boolean(more.pending), tag: 'b', cls: 'money' })}<div class="detail-actions">${pending ? `${action.path ? btn(action.unknown ? 'Thử lại' : 'Xác nhận', 'data-action-write', 'primary') : ''}${action.unknown ? '' : btn('Thôi', 'data-action-cancel')}` : buttons}</div>${pending && action.reasonRequired ? `<label class="review-reason">Lý do kết luận <input data-action-reason maxlength="500" required aria-label="Lý do kết luận ${esc(obj)}" value="${esc(action.body.reason)}"${action.unknown ? ' disabled' : ''}></label>` : ''}${pending && action.error ? `<p class="row-error" role="alert">${esc(action.error)}</p>` : ''}${pending && action.lines?.length ? `<ul class="action-lines">${action.lines.map(line => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}</li>`;
    };
    const list = rows => rows.length ? `<ul class="detail-items">${rows.join('')}</ul>` : '';
    const section = (label, rows, hint, tone = '', { countText = null, body = null, after = '' } = {}) => rows.length ? `<section class="detail-group ${tone}"><h3 tabindex="-1"><i></i>${label}<span>${countText ?? `${rows.length} ${{ 'Thiết lập sổ': 'việc' }[label] ?? 'chuyến'}`}</span><small>· ${hint}</small></h3>${body ?? list(rows)}${after}</section>` : '';
    // Bước xem lại của nút chung một nhóm nằm ngay chỗ nút vừa bấm, không nhảy lên đầu trang.
    const bulk = (key, button, note) => action?.rowKey !== key ? `<div class="group-bulk">${button}<span>${note}</span></div>`
      : `<div class="receipt-review" role="dialog" aria-labelledby="h-action"><h3 id="h-action">${esc(action.title)}</h3><p class="action-description">${esc(action.text)}</p>${action.error ? `<p role="alert">${esc(action.error)}</p>` : ''}<div class="actions">${action.path ? btn(opts.busy ? 'Đang ghi…' : action.unknown ? 'Thử lại' : 'Xác nhận', 'data-action-write', 'primary') : ''}${action.unknown ? '' : btn('Thôi', 'data-action-cancel')}</div></div>`;
    if (ledger === undefined || ledger === null) return bar('') + (ledger === undefined ? '<p class="loading">Đang tải chi tiết sổ…</p>' : `<p role="alert">Không tải được chi tiết sổ. ${btn('Thử lại', `data-detail-retry="${book.customer_id}"`)}</p>`);
    const removed = goneTrips(ledger).map(r => item(r.container, r.event_date ?? r.date, `${r.origin ?? ''}${r.destination ? ` → ${r.destination}` : ''} · ${r.why}`, r.amount_vnd,
      `${btn('Xóa chuyến', `data-remove-trip="${r.trip_id}"`, 'danger')}${btn('Giữ', `data-keep-trip="${r.trip_id}"`)}`, `removed:${r.trip_id}`));
    const suggestedOf = r => {
      const rate = ledger.price_status?.trips?.find(p => p.trip_id === r.id && p.ready)?.lookup?.unit_price_vnd;
      return rate == null ? '' : millionInput(rate);
    };
    // GIA-BOOKING-01: nút "Giá booking …" đứng cạnh ô giá như nút giá gần nhất: bấm mới điền ô, ghi vẫn qua Ghi giá → Xác nhận.
    const bookingButton = (hint, attrs, kept) => `<button type="button" class="use-booking" ${attrs} title="${esc(`Booking ghi "${hint.text}". Bấm để điền đơn giá ${millionInput(hint.unit)} tr${hint.fee != null ? `, phụ phí ${millionInput(hint.fee)} tr ghi kèm` : kept ? ', phụ phí giữ như sổ' : ''}. Chỉ ghi khi bấm Ghi giá rồi Xác nhận.`)}"${opts.busy ? ' disabled' : ''}>Giá booking ${millionInput(hint.unit)} tr${hint.fee != null ? ` + phụ phí ${millionInput(hint.fee)} tr` : ''}</button>`;
    const tripItem = (r, group = null) => {
      const suggested = suggestedOf(r);
      const booking = bookingHint(ledger, r);
      // Tuyến mà mọi chuyến cùng một giá booking thì nút nằm ở hàng tuyến, dòng chuyến không lặp lại.
      const useBooking = booking?.unit && r.editable === true && !group?.booking ? bookingButton(booking, `data-use-booking="${r.id}"`, r.other_fee_vnd != null) : '';
      const hint = [suggested ? `bảng giá gợi ý ${suggested}` : group || booking ? '' : 'sổ chưa có giá gợi ý',
        booking && !booking.unit ? `Booking ghi: ${booking.text}` : ''].filter(Boolean).join(' · ');
      // Chuyến trong một tuyến: tuyến đã ở hàng trên, dòng chỉ còn gợi ý của bảng giá (nếu có).
      const desc = group ? hint : `${r.origin ?? ''}${r.destination ? ` → ${r.destination}` : ''}${hint ? ` · ${hint}` : ''}`;
      return item(r.container, r.event_date, desc, null,
        r.editable === true ? `${useBooking}<span class="price-entry"><input class="inline-price" inputmode="decimal" aria-label="Đơn giá triệu đồng cho ${esc(r.container)}" data-manual-price="${r.id}"${group ? ` data-price-route="${esc(group.key)}"` : ''} data-suggested-price="${suggested}" placeholder="giá, tr"><span class="price-unit">triệu</span>${btn('Ghi giá chuyến', `data-command="price" data-trip="${r.id}"`)}</span>` : link('Mở trong sổ', tripAt(r)),
        `price:${r.id}`, { cls: [group ? 'price-child' : '', useBooking ? 'has-suggest' : ''].join(' ').trim() });
    };
    // Tuyến có từ hai chuyến: một hàng tuyến gõ giá một lần, điền xuống các chuyến bên dưới (GIA-TUYEN-01).
    const groupItem = g => {
      const shared = new Set(g.trips.map(suggestedOf));
      const common = shared.size === 1 ? [...shared][0] : '';
      const range = `${day(g.trips[0].event_date)}${g.trips.length > 1 && g.trips.at(-1).event_date !== g.trips[0].event_date ? `–${day(g.trips.at(-1).event_date)}` : ''}`;
      // Giá gần nhất là nút điền (người bấm mới vào ô), đặt ở vùng thao tác để tên tuyến không bị cắt.
      const last = g.last ? `<button type="button" class="use-last" data-use-last="${esc(g.key)}" data-last-price="${millionInput(g.last.price)}" title="Điền giá của chuyến gần nhất cùng tuyến đã có giá (${esc(F.dateText(g.last.date))})"${opts.busy ? ' disabled' : ''}>Giá gần nhất ${millionInput(g.last.price)} tr · ${esc(day(g.last.date))}</button>` : '';
      const booking = g.booking ? bookingButton(g.booking, `data-use-booking-group="${esc(g.key)}"`, false) : '';
      // QT-06: hàng tuyến nói rõ giá gõ ở đây đi xuống bao nhiêu chuyến (số đổi theo ô đã gõ riêng, viec-can-lam.js).
      return item('Cả tuyến', null, `${g.label} · ${range}`, null,
        `${booking ? `<span class="suggest">${booking}${last}</span>` : last}<span class="price-entry"><input class="inline-price" inputmode="decimal" aria-label="Đơn giá triệu đồng cho cả tuyến ${esc(g.label)}" data-group-price="${esc(g.key)}" data-suggested-price="${common}" placeholder="giá, tr"><span class="price-unit">triệu</span>${btn('Ghi giá cả tuyến', `data-price-group="${esc(g.key)}"`, 'primary group-write')}</span>`,
        `price-group:${g.key}`, { cls: `price-group${booking ? ' has-suggest' : ''}`, dateText: '', note: `<small data-route-scope="${esc(g.key)}">Áp dụng cho ${g.trips.length} chuyến bên dưới</small>` });
    };
    const missingTrips = (ledger.trips ?? []).filter(isMissing);
    const groups = priceGroups(ledger).filter(g => g.trips.length > 1);
    for (const g of groups) g.booking = groupBooking(ledger, g);
    const grouped = new Set(groups.flatMap(g => g.trips.map(r => r.id)));
    // Mỗi tuyến một khung riêng, để hàng tuyến dính ở đầu màn chỉ trong lúc cuộn qua các chuyến của chính nó.
    const routes = groups.map(g => [groupItem(g), ...g.trips.map(r => tripItem(r, g))]);
    const single = missingTrips.filter(r => !grouped.has(r.id)).map(r => tripItem(r));
    const missing = [...routes.flat(), ...single];
    const routeCount = groups.length + missingTrips.length - grouped.size;
    const missingCount = `${missingTrips.length} chuyến${groups.length ? ` · ${routeCount} tuyến` : ''}`;
    const pending = (ledger.trips ?? []).filter(r => r.status === 'pending_review').map(r => item(r.container, r.event_date, r.review_reason || 'Nghi trùng, chưa cộng vào nợ', r.unit_price_vnd == null ? null : SoKhachV7Model.tripAmount({ unitPriceVnd: r.unit_price_vnd, otherFeeVnd: r.other_fee_vnd, container: r.container, status: 'confirmed' }).amountVnd?.toString(),
      r.editable === true ? `${btn(r.unit_price_vnd == null ? 'Đúng, giữ' : 'Đúng, tính nợ', `data-command="confirm" data-trip="${r.id}"`)}${btn('Trùng, bỏ', `data-command="reject" data-trip="${r.id}"`)}` : link('Mở trong sổ', tripAt(r)), `review:${r.id}`, { pending: true }));
    // Chuyến bộ (NGUON-CHUYEN-01): dòng của sheet_road mang sẵn `message`; máy đưa vào sổ, người mở sổ khi vướng.
    // TEN-MAT-HANG-01 (B3–B4): chuyến giữ ở sổ này vì booking ghi mặt hàng khác; sổ gợi ý theo dấu vân, bấm thì web nhớ tên cho sổ đó.
    const remember = r => `<select class="inline-price" data-remember-book="${r.source_fingerprint}" aria-label="Sổ gợi ý cho chuyến ${esc(r.container)}">${r.suggested_books.map(c => `<option value="${c.id}" title="${esc(c.reasons.join(', ') || 'cùng mặt hàng')}">${esc(c.name)} · ${esc(c.commodity)}</option>`).join('')}</select>${btn('Vào sổ, nhớ tên', `data-remember-trip="${r.source_fingerprint}"`)}${r.closable ? closeBtn('trip', r.source_fingerprint) : ''}`;
    // QT-04: chuyến đã ở sổ này mà booking ghi khác tách riêng khỏi chuyến máy chưa dám đưa vào sổ và chuyến mới.
    const opened = [...(ledger.sheet_sync?.items ?? []), ...(ledger.sheet_road?.items ?? []).map(r => ({ ...r, road: true }))]
      .filter(r => ['NEW', 'CONFLICT'].includes(r.sync_state) && !r.closed);
    const why = { OTHER_BOOK_LEGACY: 'Đã có ở sổ khác · sửa tên khách trên Sheet nếu nhầm', OTHER_CUSTOMER: 'Container ở khách khác', COMMODITY_UNKNOWN: 'Sheet chưa ghi mặt hàng',
      AMBIGUOUS_MATCH: 'Khớp nhiều chuyến trong sổ, máy không biết chuyến nào', DIFFERENT_FIELDS: 'Booking ghi khác sổ', CONTAINER_CHANGED: 'Booking sửa số container của chuyến này' };
    const sourceAt = r => r.existing_id ? { [r.existing_kind === 'legacy' ? 'legacy' : 'trip']: r.existing_id, month: r.existing_debt_month ?? r.event_date, mo: 'booking' }
      : r.road || !r.source_fingerprint ? { month: r.event_date } : { source: r.source_fingerprint, month: r.event_date, mo: 'viec' };
    const assignRow = r => r.suggested_books?.length && r.source_fingerprint
      ? item(r.container, r.event_date, `Sheet ghi ${r.commodity ?? 'mặt hàng khác'}, khác mặt hàng sổ này · ${r.suggested_books[0].reasons.join(', ') || 'sổ cùng mặt hàng'}`, null, remember(r), `assignment:${r.source_fingerprint}`, { dateText: day(r.event_date, true) })
      : item(r.container, r.event_date ?? r.date, bookingDiff(r) || r.message || why[r.sync_reason] || (r.sync_state === 'NEW' ? 'Booking có, sổ chưa có' : 'Máy chưa chắc vào sổ nào'), null,
        (r.sync_state === 'NEW' || r.sync_reason === 'NEEDS_BOOK') && r.candidate_books?.length && r.source_fingerprint
          ? `<select class="inline-price" data-trip-book="${r.source_fingerprint}" aria-label="Sổ nhận chuyến ${esc(r.container)}"><option value="">Chọn sổ</option>${r.candidate_books.map(c => `<option value="${c.id}">${esc(r.sync_reason === 'NEEDS_BOOK' ? c.name : c.commodity ? `Sổ ${c.commodity}` : c.display_name ?? c.name)}</option>`).join('')}</select>${btn('Vào sổ', `data-assign-trip="${r.source_fingerprint}"`)}${r.closable ? closeBtn('trip', r.source_fingerprint) : ''}`
          : `${r.closable ? closeBtn('trip', r.source_fingerprint) : ''}${link('Mở trong sổ', sourceAt(r))}`, `assignment:${r.source_fingerprint}`, { dateText: day(r.event_date ?? r.date, !r.existing_id) });
    const changed = opened.filter(r => r.sync_state === 'CONFLICT' && r.existing_id && SoKhachV7Model.sheetNeedsPerson(r)).map(assignRow);   // THEO-BOOKING-01: ô máy tự lấy không phải việc
    const elsewhere = opened.filter(r => r.sync_state === 'CONFLICT' && !r.existing_id).map(assignRow);
    const fresh = opened.filter(r => r.sync_state === 'NEW');
    const freshSea = fresh.filter(r => !r.road).length;
    // QT-03: chỉ khoản đã nằm trong tổng của sổ mới là "tách, giữ nguyên tổng"; mọi trạng thái khác là phụ phí chưa tính cho khách, chờ người quyết định.
    const psAt = r => r.target_kind ? { [r.target_kind === 'legacy' ? 'legacy' : 'trip']: r.target_id, month: r.month, mo: 'ps' } : { cont: r.container, month: r.event_date ?? r.date, mo: 'ps' };
    const psButtons = r => `${r.closable ? closeBtn('ps', r.source_fingerprint) : ''}${link('Mở trong sổ', psAt(r))}`;
    const psKey = (r, i) => r.closable ? `source:${r.source_fingerprint}` : `ps:${r.status ?? 'READY'}:${r.target_kind ?? ''}:${r.target_id ?? i}`;
    const psText = r => r.comparison?.length ? r.message : ['WEB_NO_FEE', 'TOTAL_DIFF'].includes(r.status) && r.ps_total != null
      ? `${r.status === 'WEB_NO_FEE' ? 'Chưa tính khách' : 'Lệch phụ phí'} · bảng chi phí ${F.full(r.ps_total)}, sổ ${F.full(r.web_total ?? '0')}`
      : String(r.message || 'Cần xem').replace(/\bPS\b/g, 'bảng chi phí');
    const psReady = (ledger.ps_fees?.ready ?? []).map((r, i) => {
      const total = r.web_total ?? (r.before ?? []).reduce((sum, line) => sum + BigInt(line.amount_vnd), 0n).toString();
      return item(r.container || 'Dòng phụ phí', r.event_date ?? r.date, 'Đã tính trong sổ, chỉ chia lại đúng loại phí', total, psButtons(r), psKey(r, i));
    });
    // Dấu + chỉ cho khoản lệch (sổ thiếu so với bảng chi phí); khoản chưa tính khách thì số là cả khoản, hiện chữ nhạt không dấu +, như Sổ khách (CHUAN-GIAO-DIEN-01).
    const psReview = (ledger.ps_fees?.review ?? []).map((r, i) => item(r.container || 'Dòng phụ phí', r.event_date ?? r.date, psText(r),
      r.comparison?.length ? (r.comparison.filter(p => p.delta !== '0').length === 1 ? r.comparison.find(p => p.delta !== '0').delta : null)
        : ['WEB_NO_FEE', 'TOTAL_DIFF'].includes(r.status) && r.ps_total != null ? (BigInt(r.ps_total) - BigInt(r.web_total ?? 0)).toString() : null, psButtons(r), psKey(r, i),
      { signed: r.status === 'TOTAL_DIFF' || !!r.comparison?.length, pending: r.status === 'WEB_NO_FEE' }));
    const setup = [book.baseline ? item('Số dư đầu kỳ', null, 'Chưa có · đối chiếu sổ gốc rồi nhập', null, link('Mở sổ để nhập')) : '', book.commodity ? item('Mặt hàng', null, 'Chưa gán mặt hàng chính của sổ', null, `<select class="inline-price" data-commodity="${book.customer_id}" aria-label="Mặt hàng của sổ"><option value="">Chọn mặt hàng</option>${['Sầu riêng', 'Thanh long', 'Chuối', 'Mít', 'Dừa'].map(name => `<option>${name}</option>`).join('')}</select>${btn('Lưu', 'data-save-commodity')}`, 'commodity') : '',
      book.transport ? item('Cảng/bộ', null, 'Sổ sầu riêng chưa rõ đi cảng hay đi bộ', null, `<select class="inline-price" data-transport="${book.customer_id}" aria-label="Cảng hay bộ của sổ"><option value="">Chọn cảng/bộ</option><option value="CANG">Cảng</option><option value="BO">Bộ</option></select>${btn('Lưu', 'data-save-transport')}`, 'transport') : ''].filter(Boolean);
    // ponytail: phụ phí và số dư đầu chưa có lệnh xử lý tại dòng; hai nhóm này mở đúng chỗ trong sổ thật.
    const route = groups.length ? `${routes.map(list).join('')}${list(single)}` : null;
    const parts = {
      removed: section('Booking đã bỏ', removed, 'đang tính nợ nhưng booking đã xóa hay gạch ngang, nợ có thể thừa', 'danger'),
      missing: section('Chưa giá', missing, groups.length ? 'chưa cộng vào nợ · giá gõ ở hàng "Cả tuyến" điền xuống các chuyến bên dưới' : 'chưa cộng vào nợ', 'warn', { countText: missingCount, body: route }),
      checks: section('Chờ kiểm', pending, 'nghi trùng, chưa cộng vào nợ', 'warn')
        + section('Thông tin booking khác sổ', changed, 'chuyến đã ở sổ này, nợ không đổi · mở để chọn giữ sổ hay lấy booking')
        + section('Chưa vào được sổ này', elsewhere, 'máy chưa chắc chuyến thuộc sổ nào, chưa cộng vào nợ', 'warn'),
      new: section('Chuyến mới', fresh.map(assignRow), 'booking có, chưa vào sổ, chưa cộng vào nợ', '', { after: freshSea
        ? bulk('approve', btn(`Đưa cả ${freshSea} chuyến vào sổ này`, 'data-command="approve"', 'wide'), `Nút chung cho mọi chuyến ở trên, vào sổ ${esc(opts.label(book))}. Chuyến thuộc sổ khác thì chọn sổ ở dòng của nó trước.`) : '' }),
      ps: section('Phụ phí chưa tính khách, cần xem', psReview, 'chưa cộng vào nợ · máy không tự tính, mở sổ để quyết định', 'warn', { countText: `${psReview.length} việc` })
        + section('Tách phí đã tính', psReady, 'giữ nguyên tổng, nợ không đổi', '', { after: ledger.ps_fees?.ready?.length
          ? bulk('ps', btn(`Tách ${ledger.ps_fees.ready.length} chuyến`, 'data-command="ps"', 'wide'), 'Chỉ chia lại loại phí của các khoản ở trên.') : '' }),
      setup: section('Thiết lập sổ', setup, 'cần đối chiếu sổ gốc'),
    };
    const counts = { removed: removed.length, missing: missingTrips.length, checks: pending.length + changed.length + elsewhere.length, new: fresh.length, ps: psReview.length + psReady.length, setup: setup.length };
    const filled = workGroups.filter(([key]) => counts[key]);
    const only = filled.some(([key]) => key === opts.group) ? opts.group : null;   // nhóm vừa làm xong hết thì hiện lại các nhóm còn việc
    const tab = (key, text, n) => `<button type="button" class="group-tab" data-work-group="${key}" aria-pressed="${(only ?? '') === key}">${text}${n ? ` <b>${n}</b>` : ''}</button>`;
    const tabs = filled.length > 1 ? `<div class="group-tabs" role="group" aria-label="Nhóm việc của sổ">${tab('', 'Mọi việc')}${filled.map(([key, text]) => tab(key, text, counts[key])).join('')}</div>` : '';
    return bar(tabs) + (opts.gone ? `<p class="work-gone" role="status">${esc(opts.gone)}</p>` : '')
      + filled.filter(([key]) => !only || key === only).map(([key]) => `<div class="work-group" data-group="${key}">${parts[key]}</div>`).join('');
  }
  // "Booking ghi khác shipper: A → B": nói ngay ô nào khác, chữ cũ và chữ mới.
  function bookingDiff(r) {
    if (!r.existing_id || !r.changed_fields?.length) return '';
    const text = (field, value) => value ? field === 'event_date' ? String(value).slice(0, 10).split('-').reverse().join('/') : String(value) : 'trống';
    return `Booking ghi khác ${r.changed_fields.filter(field => !r.machine_fields?.includes(field)).map(field => {
      const name = field === 'booking' ? 'số booking' : SoKhachV7Model.BOOKING_FIELDS[field] ?? field;
      return Object.hasOwn(r.existing_values ?? {}, field) ? `${name}: ${text(field, r.existing_values[field])} → ${text(field, r[field])}` : name;
    }).join(' · ')}`;
  }
  // Tổng nợ sau khi một khoản `before` thành `after` (chuỗi VND nguyên), cho câu xác nhận "nợ trước → sau".
  // Chuyến booking đã bỏ: xóa hẳn dòng hay gạch ngang dòng (BOOKING-GACH-01); máy chỉ tự xóa chuyến chưa có tiền.
  const goneTrips = ledger => [...(ledger?.sheet_sync?.removed_items ?? []).map(r => ({ ...r, why: 'Booking đã xóa' })),
    ...(ledger?.sheet_sync?.cancelled_items ?? []).map(r => ({ ...r, why: 'Booking đã hủy' }))];
  const changePreview = (total, before, after) => (BigInt(total) - BigInt(before) + BigInt(after)).toString();
  return { render, books, count, inFilter, groupOf, parseMillions, millionInput, priceGroups, bookingHint, groupBooking, icon, changePreview, goneTrips };
})();
