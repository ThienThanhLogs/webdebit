/* Tổng quan công nợ (DASH-05, 2/11/2026: bản ít chữ theo canvas): dải đầu Còn phải thu + hạn trả, thẻ Thu tháng, khối Công nợ theo mặt hàng (DASH-07,
   9/11/2026), chip mức rủi ro lọc bảng khách. Mỗi số một chỗ; chữ đầy đủ ở ô chú thích khi rê chuột hoặc focus (data-tip).
   KHACH-THANG-01 (28/11/2026, người dùng chọn "Tháng lọc cả trang"; audit cùng ngày: bộ chọn ở thanh đầu trang, tong-quan-chon-thang.js): tháng là một
   chiều lọc như hạn trả, mức rủi ro, mặt hàng: thẻ ra số của tháng đó, dải đầu và khối mặt hàng chỉ tính sổ có số trong tháng, bảng khách còn các sổ đó
   (cả sổ đã hết nợ) với cột Phát sinh · Đã thu · Còn nợ của tháng. Số tháng do GET /api/v7/month-customers tính. */
(() => {
  'use strict';
  const F = CongNoFormat;
  const M = DashboardModel;
  const root = document.querySelector('#dashboard');
  const $ = id => document.getElementById(id);
  const { esc, commodityText } = F;
  const ledgerHref = id => `/so-khach-v7-live.html?customer=${encodeURIComponent(id)}`;
  // Sang Công nợ theo tháng: chỉ khách còn nợ, xếp nợ nhiều nhất trước.
  const matrixHref = rows => (rows ? `/cong-no-theo-thang.html?ds=${rows.map(item => item.row.id).join(',')}&nhom=${encodeURIComponent(scopeName())}&xep=con-no`
    : '/cong-no-theo-thang.html?con-no=1&xep=con-no');
  // Một đơn vị cho mọi số tiền của Tổng quan (audit giao diện 23/11/2026; mục 4.4 audit UX 31/10: không dùng "tr"): rút gọn
  // "2,48 tỷ" / "350 triệu" / dưới 1 triệu đủ số, ở dải đầu, chip và cả bảng khách. Số đồng đầy đủ ở chữ rê chuột.
  const short = value => F.short(value);
  const positive = value => String(value).replace(/^-/, '');
  const admin = globalThis.AppNav?.isAdmin() ?? true;
  const slim = (lead, name) => `<span class="wide">${lead} </span>${esc(name)}`;   // tên cột: điện thoại ẩn chữ đầu
  const tipAttr = lines => ` data-tip="${esc(lines.filter(Boolean).join('\n'))}"`;
  const svg = body => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const ICON = {
    people: svg('<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/>'),
    tag: svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="7.5" r="1.2"/><path d="M14 9l-5 5"/>'),
    wallet: svg('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M12 9v6M9 12h6"/>'),
    calendar: svg('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
    cash: svg('<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>'),
    truck: svg('<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>'),
    next: svg('<path d="M9 6l6 6-6 6"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  };
  // Tên ngắn cho bảng: tên Sheet; trùng tên thì thêm mặt hàng, vẫn trùng thì thêm số sổ.
  const shortLabels = customers => {
    const base = row => row.display_name ?? row.name;
    const withCommodity = row => `${base(row)} · ${commodityText(row.commodity, row.transport_mode)}`;
    return new Map(customers.map(row => {
      if (customers.filter(item => base(item) === base(row)).length < 2) return [String(row.id), base(row)];
      if (customers.filter(item => withCommodity(item) === withCommodity(row)).length < 2) return [String(row.id), withCommodity(row)];
      return [String(row.id), `${withCommodity(row)} · sổ ${row.id}`];
    }));
  };
  // ?xep=: cột đang xếp. Bốn cột tiền của bảng lọc tháng (KHACH-THANG-02) chỉ có khi đang lọc tháng.
  const SORTS = { tong: 'total', 'chua-tra': 'pay', 'di-hang': 'trip', 'phat-sinh': 'charges', 'no-dau': 'prior', 'da-thu': 'received', 'no-cuoi': 'end' };
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  // Nhãn dựng từ số (tháng đến từ ?thang= của địa chỉ): không có ký tự nào ngoài chữ số, vẫn escape ở chỗ ghi HTML.
  const monthTag = key => `T${Number(key.slice(5, 7))}/${Number(key.slice(0, 4))}`;
  const RISK_URL = { cao: 'high', 'theo-doi': 'watch', 'khong-qua-han': 'ok' };
  const PAGE_ROWS = 10;
  let loading = false;
  // Nút Làm mới đọc Sheet ngay (specs/v7-sheet-refresh.md); chữ trạng thái chỉ hiện khi đang lấy hoặc lỗi.
  let sheetRefresh = null;
  // tier: nhóm hạn trả đang lọc (0–4); risk: mức rủi ro; com: mặt hàng; fresh: chỉ khách mới (KHACH-MOI-01);
  // sort: cột xếp; all: đã mở hết danh sách; month: tháng đang lọc "yyyy-mm" (KHACH-THANG-01), monthData: số từng tháng đã tải.
  const state = { tier: null, risk: null, com: null, fresh: false, sort: 'overdue', all: false, data: null, debt: null, rows: null, listed: null, ready: false,
    tiers: [], rk: null, coms: [], names: new Map(), missingOpen: false, month: null, monthData: new Map(), customers: [] };
  const currentMonth = () => (state.debt?.as_of ?? state.data?.as_of ?? '').slice(0, 7);
  const monthBody = () => (state.month ? state.monthData.get(state.month) ?? null : null);
  const monthIds = () => (monthBody()?.customers ? new Set(monthBody().customers.map(book => book.customer_id)) : null);
  const nameOf = id => state.names.get(String(id)) ?? state.rows?.find(row => row.id === id)?.name ?? `Sổ ${id}`;
  const comOf = key => state.coms.find(item => item.key === key) ?? null;
  const tierValue = i => state.debt.due_tiers.find(item => item.tier === M.TIERS[i])?.receivable_vnd ?? '0';
  // Màu chữ số tiền theo nhóm: quá hạn 1–2 tháng cam, từ 3 tháng đỏ.
  const tierInk = i => (i >= 3 ? 'red' : i === 2 ? 'amber' : '');

  function markUpdated(asOf) {
    const clock = $('as-of');
    // Giờ cập nhật theo giờ VN: đồng hồ ghi HH:MM, chú thích ghi đủ giây.
    const seconds = new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    if (asOf) clock.dataset.asOf = `${asOf.slice(8, 10)}/${asOf.slice(5, 7)}/${asOf.slice(0, 4)}`;
    clock.textContent = seconds.slice(0, 5);
    clock.dataset.tip = [`Số liệu đến ${clock.dataset.asOf ?? '—'}`, `Cập nhật ${seconds} · tự tải mỗi 60 giây`].join('\n');
    $('updated-at').textContent = `Cập nhật ${seconds} · tự tải mỗi 60 giây`;
    sheetRefresh?.paint();
  }

  // Lọc chéo (DASH-08): bộ lọc hiện tại và tên của nó cho nhãn "đang lọc" trên các khối.
  const filter = () => ({ tier: state.tier, risk: state.risk, com: state.com, fresh: state.fresh, month: monthIds() });
  const anyFilter = () => state.tier != null || state.risk != null || state.com != null || state.fresh || state.month != null;
  const FRESH = 'Khách mới';
  const scopes = () => [['month', state.month && monthTag(state.month)], ['com', state.com], ['risk', M.RISK[state.risk]], ['fresh', state.fresh && FRESH],
    ['tier', state.tiers[state.tier]?.label]].filter(([, name]) => name);
  const scopeName = skip => scopes().filter(([key]) => key !== skip || key === 'tier').map(([key, name]) => (key === skip ? 'mọi hạn trả' : name)).join(' · ');
  const scopeTag = (skip, tip) => {
    const name = state.ready ? scopeName(skip) : '';
    return name ? `<span class="scope-tag cn-tag is-info" tabindex="0"${tipAttr([`Phạm vi: ${name}`, tip])}>${esc(name)}</span>` : '';
  };

  // 1. Dải đầu: Còn phải thu + nút đếm; ngoặc Trong hạn/Quá hạn, thanh 5 đoạn chỉ là hình, số ở 5 ô. Đang lọc mức rủi
  // ro hoặc mặt hàng thì mọi số tính lại cho phạm vi đó; lọc hạn trả chỉ tô ô đang chọn (chiều của chính khối).
  function owePart(data, debt) {
    const scoped = state.ready && (state.risk != null || state.com != null || state.fresh || filter().month != null);
    const sc = scoped ? M.totals(M.scope(state.rows, filter(), 'tier')) : null;
    const total = scoped ? sc.total : data.receivable.total_vnd;
    const people = scoped ? sc.count : data.receivable.customers;
    const missing = data.todo.missing_price.reduce((count, item) => count + item.count, 0);
    const credit = data.credit.customers ? short(positive(data.credit.total_vnd)) : null;
    // Chuyến chưa giá và khách trả thừa là số cả công ty, không tách theo lọc: ẩn khi đang lọc.
    const pills = `<span class="pill cn-tag" tabindex="0"${tipAttr([`${people} khách đang nợ`])}>${ICON.people}${people}<span class="pl">khách<span class="sr-only"> đang nợ</span></span></span>`
      // QUYEN-01: người dùng không mở được Việc cần làm. WEB-CHINH-01: từ 1/12/2026 người dùng tự gõ giá trên web, nên viên này
      // bung danh sách sổ còn chuyến chưa giá ngay tại khối, mỗi sổ mở Sổ khách tô sẵn chuyến thiếu giá (?loc=thieu-gia).
      + (missing && !scoped ? (admin ? '<a class="pill warn cn-tag is-warning" id="missing-price" href="/viec-can-lam.html"'
        : `<button type="button" class="pill warn cn-tag is-warning" id="missing-price" aria-expanded="${state.missingOpen}" aria-controls="missing-list"`)
        + `${tipAttr([`${missing} chuyến chưa có đơn giá`, `Chưa tính vào số Còn phải thu · ${admin ? 'bấm để mở Việc cần làm' : 'bấm để xem sổ nào còn chuyến chưa giá'}`])}>${ICON.tag}${missing}<span class="pl"><span class="sr-only">chuyến </span>chưa giá</span>${admin ? '</a>' : '</button>'}` : '')
      + (credit && !scoped ? `<span class="pill credit cn-tag is-credit" id="credit" tabindex="0"${tipAttr([`${data.credit.customers} khách trả thừa ${credit}`, 'Tính riêng, không trừ vào số Còn phải thu'])}>${ICON.wallet}${esc(credit)}<span class="pl"><span class="sr-only">khách </span>trả thừa</span></span>` : '');
    const when = state.month ? ' hôm nay' : '', scopeTip = [state.month ? `Còn phải thu đến hôm nay của các sổ có số ${monthTag(state.month)}; số cuối tháng ở bảng khách` : '',
      state.tier != null ? 'Dải đầu luôn cộng đủ các nhóm hạn trả; nhóm đang lọc chỉ được tô' : state.month ? '' : 'Số của dải đầu chỉ tính khách trong phạm vi lọc'].filter(Boolean).join('\n');   // TQ-3 (kiểm thử 18/12/2026): lọc tháng thì dải này là số hôm nay, bảng dưới là số cuối tháng
    const head = `<span class="lbl" id="h-owe">Còn phải thu${when}${scopeTag('tier', scopeTip)}</span><div class="owe-row"><b class="big-money" tabindex="0"${tipAttr([`Còn phải thu${when}`, F.full(total)])}>${esc(short(total))}</b>${pills}</div>`
      + (missing && !scoped && !admin && state.missingOpen ? missingList(data.todo.missing_price) : '');
    if (!debt) return `${head}<p class="empty">Chưa tải được phần quá hạn. Bấm Làm mới để thử lại.</p>`;
    const whole = scoped ? sc.total : debt.receivable_vnd;
    if (scoped && !sc.count) return `${head}<p class="empty">Không có khách nào khớp bộ lọc.</p>`;
    if (F.toBig(whole) <= 0n) return `${head}<p class="empty">Chưa có khách đang nợ.</p>`;
    const values = scoped ? sc.tiers : M.TIERS.map((_, i) => tierValue(i));
    const inTerm = F.sum(values.slice(0, 2));
    const late = scoped ? sc.overdue : debt.summary.overdue_vnd;
    const cr = scoped ? sc.credit : state.rk?.credit;
    const credited = cr?.count ? `Đã trừ ${cr.count} khách dư ở nợ cũ ${short(-cr.overdue)}` : '';
    const brk = `<div class="brk"><div class="in" style="width:max(${F.barWidth(inTerm, whole)}%,9.5em)" tabindex="0"${tipAttr(['Trong hạn: chưa quá hạn', `${short(inTerm)} · ${F.percent(inTerm, whole)} còn phải thu`, F.full(inTerm)])}>Trong hạn <strong>${esc(short(inTerm))}</strong></div>`
      + `<div class="late" tabindex="0"${tipAttr(['Quá hạn', `${short(late)} · ${F.percent(late, whole)} còn phải thu`, credited, F.full(late)])}>Quá hạn <strong>${esc(short(late))}</strong></div></div>`;
    const inScope = state.ready ? M.scope(state.rows, filter(), 'tier') : null;
    const count = i => (inScope ? inScope.filter(row => row.tiers[i] > 0n).length : null);
    const tip = i => [`${state.tiers[i].label} (${state.tiers[i].span})`,
      `${short(values[i])}${count(i) == null ? '' : ` · ${count(i)} khách`} · ${F.percent(values[i], whole)} còn phải thu`, F.full(values[i]), 'Bấm để lọc bảng'];
    const bar = `<div class="age-bar">${values.map((value, i) => (F.toBig(value) > 0n
      ? `<button type="button" class="t${i}" data-tier="${i}" aria-label="Lọc khách: ${esc(state.tiers[i].label)}" style="flex:${F.barWidth(value, whole)} 1 0"${tipAttr(tip(i))}></button>` : '')).join('')}</div>`;
    const tiles = `<div class="tiles">${values.map((value, i) => `<button type="button" class="tile" data-tier="${i}" aria-pressed="false"${F.toBig(value) > 0n ? '' : ' disabled'}${tipAttr(tip(i))}>
        <span class="tl"><i class="sw t${i}" aria-hidden="true"></i>${esc(state.tiers[i].tile)}</span><b class="${tierInk(i)}">${esc(short(value))}</b></button>`).join('')}</div>`;
    return `${head}${brk}${bar}${tiles}`;
  }

  // Danh sách sổ còn chuyến chưa giá (mọi tháng), nhiều chuyến trước. Chỉ đọc; gõ giá ở Sổ khách như mọi lần.
  function missingList(items) {
    const rows = [...items].sort((a, b) => b.count - a.count || nameOf(a.customer_id).localeCompare(nameOf(b.customer_id), 'vi'));
    return `<div class="missing-list" id="missing-list" role="region" aria-label="Sổ còn chuyến chưa giá"><p>Sổ còn chuyến chưa có đơn giá · bấm tên sổ để mở và gõ giá</p><ul>`
      + rows.map(item => `<li><a href="${ledgerHref(item.customer_id)}&loc=thieu-gia">${esc(nameOf(item.customer_id))}</a><span>${item.count} chuyến</span></li>`).join('')
      + '</ul></div>';
  }

  // Thẻ Đã thu: cùng khuôn với Còn phải thu bên cạnh (nhãn, số lớn, thanh, hàng số nhỏ); hai thanh chung một thang tiền (DB-02).
  // KHACH-THANG-01: đang lọc tháng (bộ chọn ở thanh đầu) thì ra số tháng đó, không đếm ngày còn lại. Số tháng lấy từ monthData.
  function monthPart(data, debt) {
    const now = (debt?.as_of ?? data.as_of).slice(0, 7);
    const key = state.month ?? now;
    const body = monthBody();
    // Sổ đã hết nợ không có trong danh sách nợ: mặt hàng lấy từ danh sách sổ để lọc mặt hàng vẫn khớp (như monthFlow).
    const info = new Map(state.customers.map(item => [item.id, item]));
    const source = state.month ? (body?.customers ? { ...body, customers: body.customers.map(book => ({ ...book,
      commodity: info.get(book.customer_id)?.commodity ?? null, transport_mode: info.get(book.customer_id)?.transport_mode ?? null })) } : null)
      : debt?.this_month;
    // Lọc chéo (DASH-08): có số từng sổ thì thẻ tính theo các lọc khác; API cũ chưa có thì thẻ giữ số cả công ty và ghi rõ.
    const others = state.ready && (state.tier != null || state.risk != null || state.com != null || state.fresh);
    const flow = others ? M.monthFlow(source, state.rows, state.coms, filter()) : null;
    const p = M.monthProgress(debt?.as_of ?? data.as_of, flow ?? source, key);
    const only = state.tier != null || state.risk != null || state.fresh ? 'Chỉ tính sổ đang nợ trong phạm vi; sổ đã hết nợ không có nhóm hạn trả hay mức rủi ro' : 'Gồm cả sổ đã hết nợ của mặt hàng này';
    const whole = !others ? '' : flow ? scopeTag('month', only)
      : `<span class="scope-tag all cn-tag" tabindex="0"${tipAttr(['Số cả công ty', 'Thẻ này chưa tính theo lọc'])}>cả công ty</span>`;
    const name = esc(key.slice(0, 4) === now.slice(0, 4) ? String(p.month) : `${p.month}/${Number(key.slice(0, 4))}`);
    const head = `<div class="m-head"><h2 id="h-month">Đã thu tháng ${name}${whole}</h2><a class="m-link" href="/bang-thu.html">Bảng thu ›</a></div>`;
    if (state.month && !body) return `${head}<p class="empty">Đang tải số tháng ${esc(monthTag(key))}…</p>`;
    if (state.month && body.error) return `${head}<p class="empty">${esc(body.error)} <button type="button" class="btn" data-month-retry>Thử lại</button></p>`;
    if (!debt && !state.month) return `${head}<p class="empty">Chưa tải được số thu tháng này.</p>`;
    const none = p.charges < 0n ? 'Phát sinh âm' : p.past ? 'Không có phát sinh' : 'Chưa có phát sinh';
    const tile = (label, value, tip, sw = '') => `<div class="m-tile" tabindex="0"${tipAttr(tip)}><span class="tl">${sw}${label}</span><b>${value}</b></div>`;
    return `${head}<b class="m-big" tabindex="0"${tipAttr([`Đã thu tháng ${name}`, F.full(p.received)])}>${esc(short(p.received))}</b>
      <div class="m-bars" aria-hidden="true">${['received', 'charges'].map(key => `<i class="m-bar ${key}"><i style="width:${p.bars[key]}%"></i></i>`).join('')}</div>
      <div class="m-tiles">${tile('Phát sinh', esc(short(p.charges)), [`Phát sinh tháng ${name}`, F.full(p.charges)], '<i class="sw t0" aria-hidden="true"></i>')}${tile('Tỷ lệ thu', p.percent ?? '—', [p.percent ? `Thu bằng ${p.percent} phát sinh` : none])}${
        p.past ? '' : tile('Còn lại', p.left ? `${p.left} ngày` : 'ngày cuối', [`Tới cuối tháng ${p.days}/${p.month}`])}</div>`;
  }

  // 3. Công nợ theo mặt hàng (DASH-07), sau bảng khách, từ 1640px đứng bên phải (DASH-10): mỗi mặt hàng một dòng, chia hai cột; thanh dài theo còn phải thu (cùng thang =
  // mặt hàng nhiều nhất), phần xanh trong hạn, phần đỏ quá hạn. Bấm dòng = lọc bảng khách. Chỉ hiện khi số từng khách
  // khớp tổng server, nên các dòng cộng lại đúng bằng Còn phải thu của dải đầu.
  // Lọc chéo (DASH-08): đang lọc hạn trả hoặc mức rủi ro thì mỗi dòng chỉ còn khách và tiền trong phạm vi đó; lọc hạn trả
  // thì cột tiền là tiền của nhóm hạn trả ("Nợ > 6 tháng"), như cột đầu của bảng khách. Nhóm và thứ tự dòng giữ nguyên.
  function comPart() {
    if (!state.ready || !state.coms.length) return '';
    const view = M.comView(M.scope(state.rows, filter(), 'com'), state.coms, state.tier);
    const whole = F.sum(view.map(item => item.total));
    const max = view.reduce((top, item) => (item.total > top ? item.total : top), 0n);
    const what = state.tier == null ? 'Còn phải thu' : state.tiers[state.tier].label;
    const line = item => `<button type="button" class="com-line${item.count ? '' : ' none'}" data-com="${esc(item.key)}" aria-pressed="false" aria-label="Lọc khách: ${esc(item.label)}"${tipAttr([
        item.label, `${what} ${short(item.total)} · ${F.percent(item.total, whole)} tổng`,
        item.late > 0n ? `Quá hạn ${short(item.late)}` : 'Không có nợ quá hạn', `${item.count} khách`,
        item.members.length ? `Gồm: ${item.members.join(', ')}` : '',
        item.key === M.UNSORTED ? 'Sổ chưa gán mặt hàng, hoặc sầu riêng chưa ghi cảng/bộ' : '', 'Bấm để lọc bảng khách'])}>
        <span class="cn${item.tone === 'grey' ? ' grey' : ''}">${esc(item.label)}</span>
        <span class="cbar" aria-hidden="true"><span style="width:${F.barWidth(item.total, max)}%">${item.total - item.late > 0n && item.total > 0n ? `<i class="in" style="flex:${F.barWidth(item.total - item.late, item.total)} 1 0"></i>` : ''}${item.late > 0n
          ? `<i class="late" style="flex:${F.barWidth(item.late, item.total)} 1 0"></i>` : ''}</span></span>
        <b class="ct${item.count ? '' : ' cn-money is-zero'}">${item.count ? esc(short(item.total)) : '0'}</b><span class="co${item.late > 0n ? '' : ' cn-money is-zero'}">${item.late > 0n ? esc(short(item.late)) : '0'}</span>
        <span class="cc">${ICON.people}${item.count}<span class="sr-only"> khách</span></span></button>`;
    const half = Math.ceil(view.length / 2);
    const col = list => (list.length ? `<div class="com-col"><div class="com-th" aria-hidden="true"><span>Mặt hàng</span><span></span><span>${state.tier == null ? 'Còn phải thu' : slim('Nợ', state.tiers[state.tier].col.slice(3))}</span><span>Quá hạn</span><span>Khách</span></div>${list.map(line).join('')}</div>` : '');
    return `<section class="com-band" aria-labelledby="h-com"><div class="com-head"><h2 id="h-com">Công nợ theo mặt hàng</h2>${scopeTag('com', 'Mỗi dòng chỉ tính khách trong phạm vi lọc')}
        <span class="legend" aria-hidden="true"><i class="in"></i>Trong hạn<i class="late"></i>Quá hạn</span></div>
      <div class="com-grid${state.tier == null ? '' : ' by-tier'}">${col(view.slice(0, half))}${col(view.slice(half))}</div></section>`;
  }

  function paintComs() {
    document.querySelectorAll('#dashboard .com-line').forEach(el => {
      const on = el.dataset.com === state.com;
      el.setAttribute('aria-pressed', String(on));
      el.classList.toggle('dim', state.com != null && !on);
    });
  }

  // 2. Bảng khách: hàng chip mức rủi ro, tiền rút gọn như dải đầu, ô ngày là viên màu theo ngưỡng.
  function listPart() {
    const rule = state.debt?.rule;
    const head = rule ? '<thead></thead>' : '';
    return `<section class="debtors" aria-labelledby="h-list"><div class="list-head"><h2 id="h-list">Khách cần đòi trước</h2><button type="button" class="how" id="how" aria-label="Cách xếp nhóm">?</button>
        <a class="m-link" id="to-matrix" href="${matrixHref()}">Nợ tháng ›</a></div>
      <div class="risk-chips" id="chips" role="group" aria-label="Lọc theo mức rủi ro"></div><div class="list-sum" id="list-sum" hidden></div>
      <p class="note" id="list-note" role="note" hidden></p>
      <div class="tbl-wrap cn-table-wrap" id="list-wrap"><table class="dtable cn-table is-stack">${head}<tbody id="list"></tbody></table></div>
      <p class="days-key" id="days-key" hidden></p>
      <p class="empty" id="list-empty" hidden></p><div class="more" id="list-more"></div></section>`;
  }

  // Tiêu đề bảng khách. KHACH-THANG-02 (28/11/2026, người dùng chọn phương án A): mỗi bảng một mốc thời gian. Đang lọc tháng thì
  // bảng là sổ tháng như thanh tháng của Sổ khách (SO-GON-05): Nợ đầu tháng + Phát sinh − Đã thu = Còn nợ cuối tháng, không kèm số
  // của hôm nay; không lọc tháng thì mọi cột là số hôm nay (hạn trả, quá hạn, còn nợ, lần trả và chuyến gần nhất).
  function headHtml(rule) {
    // Cột chính của dòng (.is-key): Quá hạn ở bảng hôm nay, Còn nợ cuối tháng ở bảng tháng; điện thoại (mẫu 2) đặt cột này cạnh tên khách.
    const th = (sort, label, icon, tip, pre = '') => `<th scope="col" class="r${sort === 'overdue' || sort === 'end' ? ' is-key' : ''}" data-col="${sort}"><button type="button" data-sort="${sort}"${tipAttr(tip)}>${pre}${icon ?? ''}<span${sort === 'overdue' ? ' id="col-first"' : ''}>${label}</span></button></th>`;
    const op = sign => `<i class="op" aria-hidden="true">${sign}</i>`;
    const go = '<th scope="col" class="go"><span class="sr-only">Mở</span></th>';
    // STT (#694) đứng đầu cả hai bảng.
    const lead = '<th scope="col" class="stt r">STT</th><th scope="col" class="who-h cn-pin">Khách</th>';
    if (state.month) {
      const tag = esc(monthTag(state.month));
      const sorted = 'Bấm để xếp';
      return `<tr>${lead}${th('prior', 'Nợ đầu tháng', null, [`Nợ đầu tháng ${tag}`, 'Còn nợ cuối tháng trước, như thanh tháng của Sổ khách', sorted])}`
        + th('charges', 'Phát sinh', null, [`Phát sinh tháng ${tag}`, 'Chuyến, phụ phí, điều chỉnh của tháng (như dòng Tổng tháng của sổ)', sorted], op('+'))
        + th('received', 'Đã thu', null, [`Đã thu tháng ${tag}`, 'Tiền khách trả trong tháng, theo ngày tiền về; trừ vào nợ cũ trước', sorted], op('−'))
        + th('end', slim('Còn nợ', 'cuối tháng'), null, [`Còn nợ cuối tháng ${tag}`, 'Nợ đầu tháng + Phát sinh − Đã thu',
          state.month === currentMonth() ? 'Tháng chưa hết: là còn nợ đến hôm nay' : '', sorted], op('='))
        + `${go}</tr>`;
    }
    return `<tr>${lead}<th scope="col" class="bar-h">Theo hạn trả</th>
        ${th('overdue', state.tier == null ? 'Quá hạn' : slim('Nợ', state.tiers[state.tier].col.slice(3)), null, ['Bấm để xếp'])}${th('total', 'Còn nợ', null, ['Bấm để xếp'])}
        ${th('pay', 'Trả gần nhất', ICON.cash, ['Lần khách trả gần nhất, cách hôm nay bao lâu', `Vàng khi quá ${rule.active_trip_days} ngày, đỏ khi quá ${rule.no_pay_days} ngày hoặc chưa trả lần nào · bấm để xếp`])}
        ${th('trip', 'Chuyến gần nhất', ICON.truck, ['Chuyến gần nhất, cách hôm nay bao lâu', `Vàng khi quá ${rule.active_trip_days} ngày, đỏ khi quá ${rule.no_trip_days} ngày hoặc chưa có chuyến · bấm để xếp`])}
        ${go}</tr>`;
  }

  function paintChips() {
    const node = $('chips');
    if (!state.rk) { node.hidden = true; return; }
    node.hidden = false;
    const off = state.ready ? '' : ' disabled';
    const tips = M.riskTips(state.debt.rule);
    $('how').dataset.tip = ['Cách xếp nhóm', ...state.rk.groups.map(group => `${group.label}: ${tips[group.key].charAt(0).toLowerCase()}${tips[group.key].slice(1)}`)].join('\n');
    // Lọc chéo (DASH-08): số khách và tiền tính trong phạm vi lọc hạn trả + mặt hàng; lọc hạn trả thì tiền là tiền nhóm đó.
    const groups = state.ready ? M.riskView(M.scope(state.rows, filter(), 'risk'), state.tier)
      : state.rk.groups.map(group => ({ ...group, amount: group.overdue }));
    const what = state.tier == null ? 'Tiền quá hạn' : state.tiers[state.tier].label;
    const showAmt = group => group.count > 0 && (state.tier != null ? group.amount !== 0n : group.key !== 'ok');
    const chip = group => `<button type="button" class="rchip cn-chip r-${group.key}" data-risk="${group.key}" aria-pressed="${state.risk === group.key}"${off}${tipAttr([
      `${group.label}: ${group.count} khách`, tips[group.key], showAmt(group) ? `${what} ${short(group.amount)}` : '', state.risk === group.key ? 'Bấm để bỏ lọc' : 'Bấm để lọc bảng'])}>
        <i class="rdot" aria-hidden="true"></i><span class="rl">${esc(group.label)}</span><span class="n cn-count">${group.count}<span class="sr-only"> khách</span></span>${showAmt(group)
          ? `<span class="amt">${esc(short(group.amount))}</span>` : ''}${state.risk === group.key ? ICON.close : ''}</button>`;
    const tier = state.tier == null ? '' : `<button type="button" class="rchip cn-chip tier-x" data-clear="tier" aria-label="Bỏ lọc ${esc(state.tiers[state.tier].label)}"${tipAttr([`Đang lọc: ${state.tiers[state.tier].label} (${state.tiers[state.tier].span})`, 'Bấm để bỏ lọc'])}>
        <i class="sw t${state.tier}" aria-hidden="true"></i>${esc(state.tiers[state.tier].tile)}${ICON.close}</button>`;
    // Đang lọc mặt hàng (bấm dòng ở khối Công nợ theo mặt hàng hoặc link ?mh=): chip bỏ lọc cùng hàng, như chip hạn trả.
    const com = state.com == null ? '' : `<button type="button" class="rchip cn-chip tier-x com-x" data-clear="com" aria-label="Bỏ lọc mặt hàng ${esc(state.com)}"${tipAttr([`Đang lọc mặt hàng: ${state.com}`, 'Bấm để bỏ lọc'])}>
        ${esc(state.com)}${ICON.close}</button>`;
    // KHACH-THANG-01: chip bỏ lọc tháng, cùng hàng với chip hạn trả, mặt hàng.
    const month = state.month == null ? '' : `<button type="button" class="rchip cn-chip tier-x month-x" data-clear="month" aria-label="Bỏ lọc tháng ${esc(monthTag(state.month))}"${tipAttr([`Đang lọc tháng: ${monthTag(state.month)}`, 'Sổ có phát sinh, tiền thu hoặc còn nợ của tháng này', 'Bấm để bỏ lọc'])}>
        ${ICON.calendar}${esc(monthTag(state.month))}${ICON.close}</button>`;
    // KHACH-MOI-01: ô "Khách mới" là một chiều lọc như mức rủi ro: mọi sổ mới đang nợ, kèm số sổ cần để ý (19/11/2026 người
    // dùng chọn "Thêm lọc" thay cho ô chỉ có sổ cần để ý). API cũ (chưa có mốc new_*) thì không hiện.
    const rule = state.debt.rule;
    const inFresh = state.ready ? M.scope(state.rows, filter(), 'fresh').filter(M.isNew) : state.rows.filter(M.isNew);
    const freshCount = inFresh.length;
    const watchCount = inFresh.filter(M.watchNew).length;
    const fresh = rule.new_days == null ? '' : `<button type="button" class="rchip cn-chip r-new" data-fresh aria-pressed="${state.fresh}"${state.ready && (freshCount || state.fresh) ? '' : ' disabled'}${tipAttr([
      `${FRESH}: ${freshCount} khách, ${watchCount} cần để ý`, `Khách mới: sổ có chuyến đầu trong ${rule.new_days} ngày`,
      `Cần để ý: ${rule.new_no_pay_days} ngày chưa trả lần nào, hoặc có chuyến quá ${rule.new_unpaid_days} ngày chưa trả đủ (nhãn Mới nền đặc, xếp lên đầu)`,
      'Chỉ để ý thu sớm, không đổi mức rủi ro', state.fresh ? 'Bấm để bỏ lọc' : 'Bấm để lọc bảng'])}>
        <i class="rdot" aria-hidden="true"></i><span class="rl">${FRESH}</span><span class="n cn-count">${freshCount}<span class="sr-only"> khách</span></span>${watchCount
          ? `<span class="watch">${watchCount} cần để ý</span>` : ''}${state.fresh ? ICON.close : ''}</button>`;
    node.innerHTML = `<button type="button" class="rchip cn-chip all" data-risk="" aria-pressed="${state.risk == null}"${off}>Tất cả</button>${groups.map(chip).join('')}${fresh}${month}${tier}${com}`;
  }

  // DASH-09: dòng tổng khi đang lọc, cộng mọi khách khớp (cả dòng bảng chưa hiện); `rows` null: số của tháng chưa về.
  function paintSum(rows) {
    const node = $('list-sum');
    node.hidden = !anyFilter();
    const go = $('to-matrix'), picked = anyFilter() && rows?.length ? rows : null;
    go.href = matrixHref(picked);
    go.dataset.tip = picked ? `Nợ tháng · ${picked.length} khách` : 'Nợ tháng';
    go.setAttribute('aria-label', picked ? `Mở nợ theo tháng của ${picked.length} khách đang lọc` : 'Mở Công nợ theo tháng');
    const sum = rows && M.listSum(rows, state.tier), endTag = () => `T${Number(state.month.slice(5, 7))}`;   // "cuối T11", khỏi lẫn với số hôm nay ở dải đầu (TQ-3)
    const parts = !sum?.count ? [] : !state.month ? [...(state.tier == null && sum.overdue > 0n ? [['', sum.overdue, ' quá hạn', 'wide']] : []), ['', sum.amount, state.tier == null ? ' còn nợ' : ` ${state.tiers[state.tier].col.toLowerCase()}`]]
      : [['phát sinh ', sum.charges, '', 'wide'], ['đã thu ', sum.received, '', 'wide'], sum.end < 0n ? [`cuối ${endTag()} dư `, -sum.end] : [`còn nợ cuối ${endTag()} `, sum.end]].filter(part => part[1] != null);
    const minus = !sum ? { count: 0 } : state.month ? sum.credit : M.tierCredit(state.rows, filter());
    const where = state.month ? 'Số cuối tháng' : `Ô ${state.tiers[state.tier]?.tile} ở trên`;
    node.innerHTML = (sum ? `<p tabindex="0"${tipAttr([`${sum.count} khách khớp bộ lọc`, ...parts.map(([before, value, after = '']) => before + F.full(value) + after),
      minus.count ? `${where} đã trừ ${minus.count} khách dư ${short(minus.amount)}${state.month ? '' : ' ở nhóm này'}` : ''])}><b>${sum.count} khách</b>${
      parts.map(([before, value, after = '', only = '']) => `<span class="${only}"> · ${before}<b>${esc(short(value))}</b>${esc(after)}</span>`).join('')}</p>` : '') + '<button type="button" class="btn" data-clear="all">Xóa tất cả bộ lọc</button>';
  }

  function paintList() {
    const rule = state.debt?.rule;
    const empty = $('list-empty');
    const key = $('days-key');
    key.hidden = true;
    state.listed = null;   // mã sổ khớp lọc, kể cả dòng chưa hiện; null khi chưa có danh sách
    $('list-note').hidden = !state.rows || state.ready;
    $('list-note').textContent = 'Số từng khách chưa khớp tổng; xem chi tiết ở Công nợ theo tháng.';
    // KHACH-THANG-02: đang lọc tháng thì tiêu đề nói bảng của tháng nào, không còn "cần đòi trước" (bảng xếp theo tiền của tháng).
    $('h-list').textContent = state.month ? `Khách tháng ${F.monthLabel(state.month)}` : 'Khách cần đòi trước';
    if (!state.rows) {
      $('list').innerHTML = '';
      $('list-more').innerHTML = '';
      empty.hidden = false;
      empty.textContent = 'Chưa tải được danh sách khách. Bấm Làm mới để thử lại.';
      return;
    }
    const head = document.querySelector('#dashboard .dtable thead');
    if (head) head.innerHTML = headHtml(rule);
    document.querySelectorAll('.dtable th[data-col]').forEach(cell => {
      if (cell.dataset.col === state.sort) cell.setAttribute('aria-sort', 'descending'); else cell.removeAttribute('aria-sort');
    });
    const body = monthBody();
    if (state.month && !body?.customers) {
      $('list').innerHTML = '';
      $('list-more').innerHTML = '';
      empty.hidden = false;
      empty.textContent = body?.error ?? `Đang tải khách của tháng ${monthTag(state.month)}…`;
      paintSum(null);
      return;
    }
    // Lọc tháng: dòng mang số của tháng, thêm sổ đã hết nợ có số trong tháng (KHACH-THANG-01).
    const source = state.month ? M.monthRows(state.rows, body.customers, state.customers, state.coms) : state.rows;
    const rows = M.filterRows(source, { ...filter(), sort: state.sort });
    state.listed = new Set(rows.map(item => item.row.id));
    paintSum(rows);
    const shown = state.all ? rows : rows.slice(0, PAGE_ROWS);
    const max = shown.reduce((top, item) => (item.row.total > top ? item.row.total : top), 0n);
    // Ô lần trả / chuyến gần nhất: chữ "… trước", ngày cụ thể ở chú thích (ngày tượng trưng ghi "khoảng" tháng, như câu lý do).
    const day = (days, limit, paid, date, exact, what, none) => {
      if (paid) return '<span class="days zero">—</span>';
      const cell = M.dayCell(days, limit, rule.active_trip_days);
      const tip = date ? `${what} ${exact ? F.dateText(date) : `khoảng T${F.monthLabel(date)}`}` : days == null ? none : '';
      return `<span class="days${cell.tone ? ` ${cell.tone}` : ''}"${tip ? tipAttr([tip]) : ''}>${esc(cell.text)}</span>`;
    };
    const late = state.tier == null || state.tier >= 2;
    // Ô tiền rút gọn như dải đầu; số 0 là "0" nhạt, chưa có số là "—" (CHUAN-GIAO-DIEN-01, người dùng chốt 18/12/2026). `label` là nhãn
    // của ô trên điện thoại (mẫu 2: "nhãn … số" dưới tên khách).
    const money = (value, cls, tip, label = tip) => (value === 0n ? `<td class="num cn-money is-zero${cls}" data-label="${esc(label)}">0</td>`
      : `<td class="num cn-money${cls}" data-label="${esc(label)}"${tipAttr([tip, F.full(value)])}>${esc(short(value))}</td>`);
    // Nợ đầu/cuối tháng âm là khách dư (audit UX 4.4: "dư 15 triệu", không dấu trừ); máy chủ cũ chưa có hai số này thì "—", không như 0.
    const balance = (value, cls, tip) => (value == null ? `<td class="num cn-money is-blank none${cls}" data-label="${esc(tip)}"${tipAttr([tip, 'Chưa có số: máy chủ chưa cập nhật'])}>—</td>`
      : value < 0n ? `<td class="num cn-money${cls}" data-label="${esc(tip)}"${tipAttr([tip, `Khách dư ${F.full(-value)}`])}>dư ${esc(short(-value))}</td>` : money(value, cls, tip));
    const href = id => (state.month ? `${ledgerHref(id)}&month=${encodeURIComponent(state.month)}` : ledgerHref(id));
    // KHACH-MOI-01: nhãn "Mới" sau tên, xanh dương; nền đặc khi cần để ý. Câu dữ kiện nằm trong chú thích của dòng.
    const freshTag = row => (row.fresh ? ` <span class="new-tag cn-tag is-info${row.fresh.flag ? ' warn' : ''}"><span class="sr-only">, khách mới: ${esc(row.fresh.text)}</span><span aria-hidden="true">Mới</span></span>` : '');
    // KHACH-THANG-02: lọc tháng là bốn số của sổ tháng (mỗi dòng tự khớp: đầu + phát sinh − đã thu = cuối); không lọc là số hôm nay.
    const cells = (row, first) => (state.month
      ? balance(row.mon.prior, ' m-pri', 'Nợ đầu tháng') + money(row.mon.charges, ' m-chg', 'Phát sinh') + money(row.mon.received, ' m-rec', 'Đã thu')
        + balance(row.mon.end, ' m-end is-key', 'Còn nợ cuối tháng')
      : `<td class="bar" data-label=""><span class="mbar" aria-hidden="true" style="width:${F.barWidth(row.total, max)}%">${row.tiers.map((value, i) => (value > 0n && row.total > 0n ? `<i class="t${i}" style="flex:${F.barWidth(value, row.total)} 1 0"></i>` : '')).join('')}</span></td>
        <td class="num cn-money od is-key${first > 0n ? (late ? ' red' : '') : ' zero is-zero'}">${first === 0n ? '0' : esc(short(first))}</td>
        <td class="num cn-money tot${row.total === 0n ? ' zero is-zero' : ''}" data-label="Còn nợ">${row.total === 0n ? '0' : esc(short(row.total))}</td>
        <td class="d" data-label="Trả gần nhất">${day(row.payDays, rule.no_pay_days, row.paid, row.payDate, row.payExact, 'Trả gần nhất', 'Chưa trả lần nào')}</td>
        <td class="d" data-label="Chuyến gần nhất">${day(row.tripDays, rule.no_trip_days, row.paid, row.tripDate, row.tripExact, 'Chuyến gần nhất', 'Chưa có chuyến')}</td>`);
    // STT đánh theo thứ tự đang xếp/lọc, đếm tiếp khi bấm Hiện cả (#694).
    $('list').innerHTML = shown.map(({ row, first }, i) => `<tr data-id="${row.id}"${tipAttr([nameOf(row.id), row.paid ? row.why : `${M.RISK[row.risk] ?? ''} — ${row.why}`,
        row.fresh ? `Mới: ${row.fresh.text}` : '', row.paid || state.month ? '' : `Còn nợ ${F.full(row.total)}`, state.month ? `Bấm để mở sổ tháng ${monthTag(state.month)}` : 'Bấm để mở sổ'])}>
        <td class="stt">${i + 1}</td><td class="who cn-pin" data-label=""><a href="${href(row.id)}">${row.paid ? '<i class="rdot none" aria-hidden="true"></i>' : `<i class="rdot r-${esc(row.risk)}" aria-hidden="true"></i><span class="sr-only">${esc(M.RISK[row.risk] ?? '')}: </span>`}<span class="nm">${esc(nameOf(row.id))}</span>${freshTag(row)}</a></td>
        ${cells(row, first)}
        <td class="go" aria-hidden="true">${ICON.next}</td></tr>`).join('');
    empty.hidden = shown.length > 0;
    empty.textContent = anyFilter() ? 'Không có khách nào khớp bộ lọc.' : 'Không có khách đang nợ.';
    $('list-more').innerHTML = rows.length > shown.length ? `<button type="button" class="btn" data-more>Hiện cả ${rows.length} khách</button>` : '';
    // Chú giải màu ô ngày hiện sẵn dưới bảng (người dùng trên 40, không bắt rê chuột mới hiểu màu).
    if (!state.month && shown.length) {
      key.hidden = false;
      key.innerHTML = `Ô trả, chuyến: <span class="days warn">vàng</span> quá ${rule.active_trip_days} ngày · <span class="days bad">đỏ</span> quá ${rule.no_pay_days} ngày chưa trả, quá ${rule.no_trip_days} ngày không có chuyến, hoặc chưa có`;
    }
    // Mẫu 1 ở màn rộng (vừa khung thì đầu cột ghim theo trang, hẹp thì khung cuộn và cột Khách ghim); mẫu 2 tới 760px (CHUAN-GIAO-DIEN-01).
    CongNoThanhPhan.table($('list-wrap'), { label: 'Bảng khách' });
    back?.tint();
  }

  function paintTiers() {
    document.querySelectorAll('#dashboard [data-tier]').forEach(el => {
      const on = Number(el.dataset.tier) === state.tier;
      if (el.classList.contains('tile')) el.setAttribute('aria-pressed', String(on));
      el.classList.toggle('dim', state.tier != null && !on);
    });
  }

  // Lọc chéo (DASH-08): mỗi lần đổi lọc vẽ lại dải đầu, thẻ tháng và khối mặt hàng theo phạm vi mới; nút đang được focus
  // (ô hạn trả, dòng mặt hàng, chip) được focus lại sau khi vẽ để người dùng bàn phím không mất chỗ.
  function repaintBlocks() {
    const focused = document.activeElement?.closest?.('#dashboard [data-tier], #dashboard [data-com], #dashboard [data-risk], #dashboard [data-fresh], #dashboard [data-clear]');
    const key = focused ? ['data-tier', 'data-com', 'data-risk', 'data-fresh', 'data-clear'].map(name => [name, focused.getAttribute(name)]).find(([, value]) => value != null) : null;
    const tag = focused?.tagName;
    root.querySelector('.owe').innerHTML = owePart(state.data, state.debt);
    root.querySelector('.month-card').innerHTML = monthPart(state.data, state.debt);
    const band = root.querySelector('.com-band');
    if (band) band.outerHTML = comPart();
    return () => {
      if (!key) return;
      const again = [...root.querySelectorAll(`[${key[0]}]`)].find(el => el.getAttribute(key[0]) === key[1] && el.tagName === tag);
      again?.focus();
    };
  }

  // Bộ chọn tháng ở thanh đầu (ngoài #dashboard): tạo sau khi khai báo setMonth, vẽ lại cùng mỗi lần paint.
  let picker = null, strip = null;
  function paint() { const refocus = repaintBlocks(); paintTiers(); paintComs(); paintChips(); paintList(); picker?.paint(); strip?.paint(); refocus(); }

  function render(data, debt, customers = []) {
    state.names = shortLabels(customers);
    root.innerHTML = `<section class="strip" aria-labelledby="h-owe"><div class="owe"></div>
      <div class="month-card" role="group" aria-labelledby="h-month"></div></section>${listPart()}${comPart()}`;
    paint();
  }

  // Trạng thái trên địa chỉ trang: ?han= (0–4), ?muc= (mức rủi ro), ?mh= (mặt hàng), ?moi=1 (khách mới cần để ý),
  // ?xep=tong|chua-tra|di-hang|phat-sinh|no-dau|da-thu|no-cuoi (bốn cột sau chỉ khi lọc tháng), ?thang=yyyy-mm.
  const params = () => new URLSearchParams(location.search);
  const writeUrl = () => {
    const query = params();
    const set = (key, value) => (value == null ? query.delete(key) : query.set(key, value));
    set('han', state.tier == null ? null : String(state.tier));
    set('muc', Object.keys(RISK_URL).find(key => RISK_URL[key] === state.risk) ?? null);
    set('mh', state.com);
    set('moi', state.fresh ? '1' : null);
    set('xep', Object.keys(SORTS).find(key => SORTS[key] === state.sort) ?? null);
    set('thang', state.month);
    // Tham số của bản cũ (ô ma trận DASH-04, ngăn kéo, tab cũ) không còn nghĩa.
    for (const key of ['nhom', 'khach', 'xem']) query.delete(key);
    history.replaceState(null, '', location.pathname + (query.toString() ? `?${query}` : ''));
    back?.clear();
  };
  const readUrl = () => {
    const query = params();
    state.tier = /^[0-4]$/.test(query.get('han') ?? '') ? Number(query.get('han')) : null;
    state.risk = RISK_URL[query.get('muc')] ?? null;
    const nhom = query.get('nhom');
    // Link cũ của DASH-03 (?nhom=com:<mặt hàng>) vẫn mở đúng lọc mặt hàng.
    state.com = query.get('mh') || (nhom?.startsWith('com:') ? nhom.slice(4) || null : null);
    state.fresh = query.get('moi') === '1';
    state.month = MONTH.test(query.get('thang') ?? '') ? query.get('thang') : null;
    state.sort = SORTS[query.get('xep')] ?? (state.month ? 'charges' : 'overdue');
    fitSort();
  };
  // KHACH-THANG-02: cột xếp phải có trong bảng đang hiện. Lọc tháng chỉ có bốn cột tiền của tháng (mặc định phát sinh nhiều trước);
  // không lọc tháng thì không có bốn cột đó (mặc định quá hạn).
  const fitSort = () => {
    if (state.month != null && !M.MONTH_SORTS.includes(state.sort)) state.sort = 'charges';
    if (state.month == null && M.MONTH_SORTS.includes(state.sort)) state.sort = 'overdue';
  };
  // Bỏ lọc không còn nghĩa khi số liệu mới không có nhóm đó, hoặc danh sách chưa khớp tổng.
  const dropStale = () => {
    if (!state.ready || state.debt?.rule?.new_days == null) state.fresh = false;
    if (!state.ready) { state.tier = null; state.risk = null; state.com = null; state.month = null; }
    if (state.month != null && state.month > currentMonth()) state.month = null;
    fitSort();
    if (state.com != null && !comOf(state.com)) state.com = null;
  };

  // KHACH-THANG-01: số của một tháng (mọi sổ); lỗi giữ câu tiếng Việt để thẻ và bảng báo, Thử lại tải lại.
  async function loadMonth(key, { force = false } = {}) {
    if (!key || (!force && state.monthData.get(key)?.customers)) return;
    try {
      const body = await CongNoNet.fetchJson(`/api/v7/month-customers?month=${key}-01`, { what: `khách tháng ${monthTag(key)}` });
      if (body?.month?.slice(0, 7) !== key || !Array.isArray(body.customers)) throw Error('Dữ liệu khách của tháng không hợp lệ.');
      state.monthData.set(key, body);
    } catch (error) {
      if (!state.monthData.get(key)?.customers) state.monthData.set(key, { error: CongNoNet.messageOf(error, `Không tải được khách tháng ${monthTag(key)}.`) });
    }
    if (state.month === key && state.data) paint();
  }
  const setMonth = key => {
    state.month = key;
    fitSort();
    state.all = false;
    writeUrl(); paint(); loadMonth(key);
  };
  const NO_FILTER = { month: null, tier: null, risk: null, com: null, fresh: false };
  const drop = keys => {
    for (const key of keys) state[key] = NO_FILTER[key];
    if (keys.includes('month')) setMonth(null); else { writeUrl(); paint(); }
  };
  strip = globalThis.TongQuanDienThoai?.create({ root, drop, names: () => (state.ready ? scopes().filter(([key]) => key !== 'month') : []) });
  const pickNode = document.getElementById('month-pick');
  if (globalThis.TongQuanChonThang && pickNode) {
    picker = globalThis.TongQuanChonThang.create({ node: pickNode, pick: setMonth,
      read: () => ({ month: state.month, current: state.data ? currentMonth() : '', ready: state.ready }) });
  }
  // UX-01: quay lại từ sổ khách thì về đúng dòng vừa xem (tong-quan-quay-lai.js).
  const back = globalThis.TongQuanQuayLai?.create({ root, state, paintList, nameOf });

  root.addEventListener('click', event => {
    const off = event.target.closest('[data-clear]')?.dataset.clear;
    if (off) { drop(off === 'all' ? Object.keys(NO_FILTER) : [off]); if (off === 'all') root.querySelector('#chips .rchip.all').focus(); return; }
    if (event.target.closest('[data-month-retry]')) { state.monthData.delete(state.month); paint(); loadMonth(state.month); return; }
    if (event.target.closest('button#missing-price')) {
      state.missingOpen = !state.missingOpen; paint(); root.querySelector('#missing-price')?.focus(); return;
    }
    const tier = event.target.closest('[data-tier]');
    if (tier) {
      if (!state.ready) { location.href = matrixHref(); return; }
      state.tier = state.tier === Number(tier.dataset.tier) ? null : Number(tier.dataset.tier);
      writeUrl(); paint(); return;
    }
    if (event.target.closest('[data-fresh]')) { state.fresh = !state.fresh; writeUrl(); paint(); return; }
    const risk = event.target.closest('[data-risk]');
    if (risk) {
      const key = risk.dataset.risk || null;
      state.risk = state.risk === key ? null : key;
      writeUrl(); paint(); return;
    }
    const com = event.target.closest('[data-com]');
    if (com) { state.com = state.com === com.dataset.com ? null : com.dataset.com; writeUrl(); paint(); return; }
    const sort = event.target.closest('[data-sort]');
    if (sort) { state.sort = sort.dataset.sort; writeUrl(); paintList(); return; }
    if (event.target.closest('[data-more]')) { state.all = true; paintList(); return; }
    // Bấm chỗ khác trên dòng khách cũng mở sổ như bấm tên.
    const line = event.target.closest('#list tr[data-id]');
    if (line && !event.target.closest('a')) location.href = line.querySelector('td.who a').href;
  });

  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !state.missingOpen || !event.target.closest?.('#missing-list, #missing-price')) return;
    state.missingOpen = false; paint(); root.querySelector('#missing-price')?.focus();
  });
  globalThis.DataTip.mount('.tq-page');
  window.addEventListener('popstate', () => { readUrl(); if (state.data) { dropStale(); paint(); loadMonth(state.month); } });

  const json = async url => {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw Error(url);
    return response.json();
  };

  async function load() {
    if (loading) return;
    loading = true;
    try {
      const response = await fetch('/api/v7/dashboard', { cache: 'no-store' });
      if (!response.ok) throw Error('Không tải được tổng quan công nợ.');
      const data = await response.json();
      const banner = $('demo-banner');
      if (data.demo || data.real_copy) {
        banner.hidden = false;
        banner.textContent = data.real_copy ? 'Dữ liệu thật · bản sao cô lập, chưa phải prod' : 'Dữ liệu thử · DỮ LIỆU GIẢ · Không phải sổ thật';
      }
      // Phần quá hạn và danh sách khách là phần thêm: lỗi thì trang vẫn đọc được số tổng.
      const [customers, debt] = await Promise.all([
        CongNoNet.customers().then(body => body.customers ?? []).catch(() => []),
        json('/api/v7/dashboard/debt').catch(() => null),
        // Tháng đang lọc tải lại cùng lượt (máy chủ giữ bản đọc theo dấu dữ liệu), để bảng không nháy về mọi khách.
        loadMonth(state.month, { force: true }),
      ]);
      state.customers = customers;
      state.data = data;
      state.debt = debt;
      try {
        state.rows = debt ? M.debtors(debt) : null;
      } catch {
        state.rows = null;
      }
      state.rk = state.rows ? M.risks(state.rows) : null;
      // Tổng từng khách phải bằng 5 nhóm của server, chip phải bằng summary; lệch thì không lọc tại chỗ.
      state.ready = Boolean(state.rows) && M.totalsMatch(state.rows, debt) && M.riskMatches(state.rk, debt.summary);
      state.tiers = M.tierLabels(debt?.as_of ?? data.as_of, debt?.rule);
      state.coms = state.rows ? M.commodities(state.rows) : [];
      dropStale();
      render(data, debt, customers);
      globalThis.AppNav?.setCustomers(customers);
      $('error').hidden = true;
      markUpdated(data.as_of);
      back?.painted();
    } catch {
      const alert = $('error');
      alert.hidden = false;
      // Audit UX 31/10/2026 (P1-6): một câu tiếng Việt "chuyện gì · cần làm gì" và nút Thử lại; không bao giờ hiện chữ của trình duyệt.
      alert.innerHTML = `${esc(F.loadError('tổng quan công nợ'))} <button type="button" class="btn" data-retry>Thử lại</button>`;
      if (!root.querySelector('.strip')) root.replaceChildren();
    } finally { loading = false; }
  }

  readUrl();
  load();
  const refresh = () => { if (document.activeElement?.id === 'customer-search') return; load(); sheetRefresh?.load(); };
  $('error').addEventListener('click', event => { if (event.target.closest('[data-retry]')) load(); });
  // XUAT-SO-01: nút Tải cả sổ; file và phép tự kiểm do máy chủ làm.
  if (globalThis.XuatSo && $('export-books')) globalThis.XuatSo.create({ button: $('export-books'), status: $('export-status') });
  const button = $('refresh-data');
  if (globalThis.SheetRefresh) {
    sheetRefresh = globalThis.SheetRefresh.create({ node: $('updated-at'), button, onDone: () => load() });
    sheetRefresh.load();
  }
  button?.addEventListener('click', () => { load(); sheetRefresh?.trigger(); });
  setInterval(() => { if (!document.hidden) refresh(); }, 60_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
