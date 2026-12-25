/* Tổng quan công nợ (DASH-11, 25/12/2026: dựng lại theo số liệu thật). Đọc từ trên xuống: còn phải thu và vì sao nó đổi trong tháng; tiền đang
   ở hạn nào; tháng phát sinh nào chưa thu xong; ai đang giữ phần lớn số đó. Mỗi khối vừa là số vừa là chỗ bấm: hạn trả và cột tháng đổi số
   bảng khách đang xếp, còn/ngừng đi hàng và mặt hàng lọc cả trang (lọc chéo, DASH-08). Mọi phép tính ở dashboard-v7-model.js. */
(() => {
  'use strict';
  const F = CongNoFormat;
  const M = DashboardModel;
  const root = document.querySelector('#dashboard');
  const $ = id => document.getElementById(id);
  const { esc, short, commodityText } = F;
  const admin = globalThis.AppNav?.isAdmin() ?? true;
  const ledgerHref = id => `/so-khach-v7-live.html?customer=${encodeURIComponent(id)}`;
  const tipAttr = lines => ` data-tip="${esc(lines.filter(Boolean).join('\n'))}"`;
  const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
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
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  const SHIP = { con: 'Còn đi hàng', ngung: 'Ngừng đi hàng' };

  // view: số bảng khách đang xếp ('late' quá hạn, 'due' đến hạn cuối tháng, 'total' còn nợ, 'yyyy-mm' hoặc 'truoc' là phần còn nợ của tháng
  // đó); com, ship: hai chiều lọc cả trang; open: dòng gập đang mở; books: phát sinh từng khách của tháng đã bấm.
  const state = { view: 'late', com: null, ship: null, open: { rest: false, none: false }, data: null, debt: null, months: [], customers: [], rows: null,
    coms: [], ready: false, names: new Map(), listed: null, missingOpen: false, books: new Map() };
  let loading = false;
  let sheetRefresh = null;   // Nút Làm mới đọc Sheet ngay (specs/v7-sheet-refresh.md); chữ trạng thái chỉ hiện khi đang lấy hoặc lỗi.

  const asOf = () => state.debt?.as_of ?? state.data.as_of;
  const filter = () => ({ com: state.com, ship: state.ship });
  const filtering = () => state.com != null || state.ship != null;
  const nameOf = id => state.names.get(String(id)) ?? state.rows?.find(row => row.id === id)?.name ?? `Sổ ${id}`;
  const first = () => state.months[0]?.month.slice(0, 7) ?? '';
  const isMonth = view => view === M.OLDER || MONTH.test(view);
  const tag = key => (key === M.OLDER ? `trước ${M.monthTag(first(), asOf())}` : M.monthTag(key, asOf()));
  // Tên của số đang xếp, dùng ở tiêu đề bảng, chú thích và dòng gập.
  const viewName = () => ({ late: 'nợ quá hạn', due: `nợ đến hạn ${M.dueDay(asOf())}`, total: 'còn phải thu' })[state.view] ?? `nợ ${tag(state.view)}`;
  const matrixHref = list => (list ? `/cong-no-theo-thang.html?ds=${list.map(item => item.row.id).join(',')}&nhom=${encodeURIComponent(filterNames().map(([, name]) => name).join(' · '))}&xep=con-no`
    : '/cong-no-theo-thang.html?con-no=1&xep=con-no');
  const filterNames = () => [['com', state.com], ['ship', SHIP[state.ship]]].filter(([, name]) => name);

  function markUpdated(day) {
    const clock = $('as-of');
    // Giờ cập nhật theo giờ VN: đồng hồ ghi HH:MM, chú thích ghi đủ giây.
    const seconds = new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    if (day) clock.dataset.asOf = F.dateText(day);
    clock.textContent = seconds.slice(0, 5);
    clock.dataset.tip = [`Số liệu đến ${clock.dataset.asOf ?? '—'}`, `Cập nhật ${seconds} · tự tải mỗi 60 giây`].join('\n');
    $('updated-at').textContent = `Cập nhật ${seconds} · tự tải mỗi 60 giây`;
    sheetRefresh?.paint();
  }

  // 1. Thanh đầu trang: một số lớn duy nhất của trang, tăng giảm so với cuối tháng trước, và bộ lọc đang bật (bấm ✕ là bỏ).
  function headPart(eq) {
    const total = eq ? eq.now : F.toBig(state.data.receivable.total_vnd);
    const credit = state.data.credit.customers && !filtering() ? `${state.data.credit.customers} khách trả thừa ${short(String(state.data.credit.total_vnd).replace(/^-/, ''))}, tính riêng` : '';
    const change = eq ? eq.now - eq.prior : 0n;
    const delta = change === 0n ? '' : `<span class="delta ${change < 0n ? 'down' : 'up'}" tabindex="0"${tipAttr([`${change < 0n ? 'Giảm' : 'Tăng'} ${short(change < 0n ? -change : change)} so với cuối ${prevTag()}`, `Cuối ${prevTag()}: ${F.full(eq.prior)}`])}>${change < 0n ? '▼' : '▲'} ${esc(short(change < 0n ? -change : change))}<span class="vs"> so với cuối ${esc(prevTag())}</span></span>`;
    return `<span class="lbl">Còn phải thu</span><b class="big-money" tabindex="0"${tipAttr(['Còn phải thu', F.full(total), credit])}>${esc(short(total))}</b>${delta}`
      + filterNames().map(([key, name]) => `<span class="cn-chip is-applied">${esc(name)}<button type="button" class="cn-chip-x" data-clear="${key}" aria-label="Bỏ lọc ${esc(name)}">${CLOSE}</button></span>`).join('');
  }
  const prevTag = () => {
    const at = new Date(Date.UTC(Number(asOf().slice(0, 4)), Number(asOf().slice(5, 7)) - 2, 1));
    return M.monthTag(at.toISOString(), asOf());
  };

  // 2a. Vì sao số đổi trong tháng: bốn dòng cộng trừ như trên Excel. Chuyến chưa giá đứng ngay cạnh Phát sinh vì nó làm chính số đó thấp hơn thật.
  function equationPart(eq) {
    const month = M.monthTag(asOf(), asOf()), flow = state.debt?.this_month;
    const missing = filtering() ? 0 : state.data.todo.missing_price.reduce((count, item) => count + item.count, 0);
    const line = (sign, label, value, cls = '', tip = []) => `<div class="eq ${cls}"><span class="op" aria-hidden="true">${sign}</span><span class="nm">${label}</span><b tabindex="0"${tipAttr([...tip, F.full(value)])}>${esc(short(value))}</b></div>`;
    // QUYEN-01, WEB-CHINH-01: quản trị mở Việc cần làm; người dùng không vào được màn đó nên viên này bung danh sách sổ ngay tại trang.
    const tip = tipAttr([`${missing} chuyến chưa có đơn giá`, 'Chưa tính vào Phát sinh và Còn phải thu', admin ? 'Bấm để mở Việc cần làm' : 'Bấm để xem sổ nào còn chuyến chưa giá']);
    const pill = !missing ? '' : admin ? `<a class="pill cn-tag is-warning" id="missing-price" href="/viec-can-lam.html"${tip}>${missing} chuyến chưa giá</a>`
      : `<button type="button" class="pill cn-tag is-warning" id="missing-price" aria-expanded="${state.missingOpen}" aria-controls="missing-list"${tip}>${missing} chuyến chưa giá</button>`;
    if (!eq) {
      return (flow ? line('', `Phát sinh ${month}${pill}`, F.toBig(flow.charges_vnd)) + line('', `Đã thu ${month}`, F.toBig(flow.received_vnd), 'got') : '')
        + line('', 'Còn phải thu', F.toBig(state.data.receivable.total_vnd), 'sum');
    }
    // Phần trả thừa tăng giảm trong tháng thường rất nhỏ: chỉ thành một dòng khi đủ lớn để bốn dòng kia cộng lại thấy lệch.
    const credit = eq.credit < 0n ? -eq.credit : eq.credit, shown = credit * 200n >= eq.now && credit > 0n;
    return line('', `Nợ cuối ${esc(prevTag())}`, eq.prior)
      + line('+', `Phát sinh ${month}${pill}`, eq.charges)
      + line('−', `<a href="/bang-thu.html">Đã thu ${month}</a>`, eq.received, 'got')
      + (shown ? line(eq.credit < 0n ? '−' : '+', 'Khách trả dư', credit, '', ['Phần khách trả thừa đổi trong tháng, tính riêng ngoài Còn phải thu']) : '')
      + line('=', 'Còn phải thu', eq.now, 'sum', credit && !shown ? [`Gồm ${short(eq.credit)} khách trả dư đổi trong tháng`] : []);
  }

  // Danh sách sổ còn chuyến chưa giá (mọi tháng), nhiều chuyến trước. Chỉ đọc; gõ giá ở Sổ khách như mọi lần.
  function missingPart() {
    if (admin || filtering() || !state.missingOpen || !state.data.todo.missing_price.length) return '';
    const list = [...state.data.todo.missing_price].sort((a, b) => b.count - a.count || nameOf(a.customer_id).localeCompare(nameOf(b.customer_id), 'vi'));
    return `<div class="missing-list" id="missing-list" role="region" aria-label="Sổ còn chuyến chưa giá"><ul>`
      + list.map(item => `<li><a href="${ledgerHref(item.customer_id)}&loc=thieu-gia">${esc(nameOf(item.customer_id))}</a><span>${item.count} chuyến</span></li>`).join('') + '</ul></div>';
  }

  // 2b. Tiền đang ở hạn nào. Màu ở đây cũng là chú giải cho cột tháng và thanh mặt hàng. Bấm Quá hạn, Đến hạn: bảng khách xếp theo số đó.
  function duePart(all) {
    const whole = all.total;
    const line = (view, key, label, value, tip) => {
      const body = `<span class="nm">${key ? `<i class="sw s-${key}" aria-hidden="true"></i>` : ''}${esc(label)}</span><span class="track" aria-hidden="true"><i class="s-${key || 'late'}" style="width:${F.barWidth(value, whole)}%"></i></span><b>${esc(short(value))}</b>`;
      const tips = tipAttr([`${label}: ${F.full(value)}`, `${M.share(value, whole)} còn phải thu`, ...tip]);
      return view ? `<button type="button" class="due" data-view="${view}" aria-pressed="${state.view === view}"${state.ready ? '' : ' disabled'}${tips}>${body}</button>` : `<div class="due${key ? '' : ' sub'}" tabindex="0"${tips}>${body}</div>`;
    };
    const day = M.dueDay(asOf());
    return line('late', 'late', 'Quá hạn', all.late, ['Bấm để xếp khách theo nợ quá hạn']) + line('', '', 'trên 6 tháng', all.old, ['Đã nằm trong Quá hạn'])
      + line('due', 'due', `Đến hạn ${day}`, all.due, [`Sang tháng thành quá hạn nếu chưa trả`, 'Bấm để xếp khách theo nợ này']) + line('', 'next', 'Chưa đến hạn', all.next, []);
  }

  // 2c. Tháng nào chưa thu xong. Cao là phát sinh của tháng; phần dưới là còn nợ, màu theo hạn trả; phần xám là đã trả.
  function chartPart(bars) {
    if (!bars.length) return '<p class="empty">Chưa tải được số từng tháng.</p>';
    const top = bars.reduce((size, bar) => (bar.size > size ? bar.size : size), 0n), whole = !filtering(), hold = M.dueDay(asOf());
    const said = { late: 'Đã quá hạn', due: `Đến hạn ${hold}`, next: 'Chưa đến hạn' };
    const bar = item => {
      const name = item.key === M.OLDER ? `Các tháng trước ${M.monthTag(first(), asOf())}` : `Tháng ${F.monthLabel(item.key)}`;
      const rate = item.charges != null && item.charges > 0n ? M.share(item.unpaid, item.charges) : '';
      const loud = rate && item.unpaid * 10n >= item.charges;   // chỉ ghi % ở tháng còn nợ từ 10%: tháng gần xong thì nhìn cột là đủ
      const px = value => (top > 0n && value > 0n ? `--p:${F.barWidth(value, top)}` : '--p:0');
      return `<button type="button" class="col" data-view="${item.key}" aria-pressed="${state.view === item.key}" aria-label="${esc(`${name}: còn nợ ${short(item.unpaid)}${rate ? `, ${rate} phát sinh` : ''}`)}"${tipAttr([
        name, `Còn nợ ${short(item.unpaid)}${rate ? ` · ${rate} phát sinh` : ''}`, item.charges == null ? '' : `Phát sinh ${short(item.charges)}`, item.paid == null ? '' : `Đã trả ${short(item.paid)}`,
        item.unpaid > 0n ? `${item.count} khách · ${said[item.state]}` : 'Đã thu xong', 'Bấm để xem từng khách'])}><span class="plot" aria-hidden="true">${loud ? `<span class="pct">${rate.replace('%', '')}<span class="u">%</span></span>` : ''}${
        item.paid != null && item.paid > 0n ? `<i class="paid" style="${px(item.paid)}"></i>` : ''}${item.unpaid > 0n ? `<i class="s-${item.state}" style="${px(item.unpaid)}"></i>` : ''}</span><span class="tx">${esc(item.key === M.OLDER ? 'Cũ' : `T${Number(item.key.slice(5))}`)}</span></button>`;
    };
    return `<div class="ch-head"><h2>${whole ? 'Phát sinh mỗi tháng, % còn nợ' : 'Còn nợ của từng tháng'}</h2>${whole ? '<span class="key" aria-hidden="true"><i class="sw paid"></i>Đã trả</span>' : ''}</div>
      <div class="cols" role="group" aria-label="Phát sinh và phần còn nợ của từng tháng" style="--n:${bars.length}">${bars.map(bar).join('')}</div>`;
  }

  // 3. Dòng trên bảng: ít khách nhất giữ 80% số đang xếp, rồi hai viên còn/ngừng đi hàng (tính theo cùng số đó).
  function barPart(ranked) {
    const what = viewName(), held = M.share(ranked.held, ranked.sum);
    const title = ranked.sum <= 0n ? `Không có khách ${state.view === 'total' ? 'đang nợ' : what}` : ranked.rest.length ? `${ranked.top.length} khách giữ ${held} ${what}` : `${ranked.top.length} khách ${state.view === 'total' ? 'đang nợ' : `có ${what}`}`;
    const wide = [...rankOf('ship').top, ...rankOf('ship').rest];
    const chip = key => {
      const members = wide.filter(item => item.row.stopped === (key === 'ngung')), amount = F.sum(members.map(item => item.value)), on = state.ship === key;
      const days = state.debt.rule.no_trip_days;
      return `<button type="button" class="cn-chip" data-ship="${key}" aria-pressed="${on}"${members.length || on ? '' : ' disabled'}${tipAttr([`${SHIP[key]}: ${members.length} khách, ${short(amount)} ${what}`,
        key === 'ngung' ? `Hơn ${days} ngày không có chuyến` : `Có chuyến trong ${days} ngày qua`, on ? 'Bấm để bỏ lọc' : 'Bấm để lọc cả trang'])}>${SHIP[key]}<span class="cn-count">${members.length}</span><b>${esc(short(amount))}</b></button>`;
    };
    const month = isMonth(state.view) ? `<span class="cn-chip is-applied">Nợ ${esc(tag(state.view))}<button type="button" class="cn-chip-x" data-clear="view" aria-label="Thôi xem nợ ${esc(tag(state.view))}">${CLOSE}</button></span>` : '';
    return `<h2 id="h-list">${esc(title)}</h2>${month}${chip('con')}${chip('ngung')}<a class="m-link" id="to-matrix" href="${matrixHref(filtering() ? [...ranked.top, ...ranked.rest, ...ranked.none] : null)}">Nợ tháng ›</a>`;
  }

  // 4. Bảng khách. Ba cột tiền đầu cột bấm được để đổi số đang xếp; đang xem một tháng thì ba cột đó là phép trừ của riêng tháng ấy.
  const monthView = () => isMonth(state.view);
  const columns = () => {
    const days = [['oldest', 'Nợ từ'], ['pay', 'Trả gần nhất'], ['trip', 'Chuyến gần nhất']];
    if (!monthView()) return [['late', 'Quá hạn'], ['due', `Đến hạn ${M.dueDay(asOf())}`], ['total', 'Còn nợ'], ...days];
    const name = tag(state.view);
    return state.view === M.OLDER ? [['value', `Còn nợ ${name}`], ...days] : [['charges', `Phát sinh ${name}`], ['paid', 'Đã trả'], ['value', `Còn nợ ${name}`], ...days.slice(1)];
  };
  const MONEY = ['late', 'due', 'total', 'charges', 'paid', 'value'];
  const keyColumn = () => (monthView() ? 'value' : state.view);
  const tone = () => (monthView() ? (state.view === M.OLDER ? 'late' : M.stateOfMonth(`${state.view}-01`, asOf(), state.debt.rule)) : { late: 'late', due: 'due' }[state.view] ?? 'total');

  function tableHead() {
    const th = ([key, label]) => {
      const sort = !monthView() && MONEY.includes(key), on = key === keyColumn();
      return `<th scope="col" class="c-${key}${on ? ' is-key' : ''}"${on && sort ? ' aria-sort="descending"' : ''}>${sort ? `<button type="button" data-view="${key}"${tipAttr([`Xếp khách theo ${label.toLowerCase()}`])}>${esc(label)}</button>` : esc(label)}</th>`;
    };
    return `<tr><th scope="col" class="stt">STT</th><th scope="col" class="who cn-pin">Khách</th><th scope="col" class="c-share">Chiếm</th>${columns().map(th).join('')}</tr>`;
  }

  const moneyCell = (key, value) => `<td class="cn-money c-${key}${key === keyColumn() ? ' is-key' : ''}${key === 'late' && value > 0n ? ' red' : ''}${value == null ? ' is-blank' : value === 0n ? ' is-zero' : ''}">${value == null ? F.BLANK : value === 0n ? '0' : esc(short(value))}</td>`;
  const shareCell = (value, sum, top, whole = false) => `<td class="c-share">${value > 0n ? `<span class="share">${whole ? '' : `<i class="s-${tone()}" style="--p:${F.barWidth(value, top)}"></i>`}<span>${M.share(value, sum)}</span></span>` : ''}</td>`;

  function rowHtml(item, index, sum, top) {
    const { row } = item;
    const dated = (what, date, exact, none) => (date ? `${what} ${exact ? F.dateText(date) : `khoảng T${F.monthLabel(date)}`}` : none);
    const cell = ([key]) => {
      if (MONEY.includes(key)) return moneyCell(key, { late: row.overdue, due: row.due, total: row.total, charges: item.charges, paid: item.paid, value: item.value }[key]);
      if (row.clear) return `<td class="c-${key}"></td>`;
      if (key === 'oldest') return `<td class="c-oldest">${row.oldest ? esc(M.monthTag(row.oldest, asOf())) : ''}</td>`;
      if (key === 'pay') return `<td class="c-pay"${tipAttr([dated('Trả gần nhất', row.payDate, row.payExact, 'Chưa trả lần nào')])}>${esc(M.ago(row.payDays))}</td>`;
      // Ngừng đi hàng là dấu hiệu duy nhất tô đỏ trong hàng: đo 24 tháng, nợ quá hạn của nhóm này gần như không thu về được (DASH-11).
      return `<td class="c-trip"${tipAttr([dated('Chuyến gần nhất', row.tripDate, row.tripExact, 'Chưa có chuyến'), row.stopped ? `Ngừng đi hàng: hơn ${state.debt.rule.no_trip_days} ngày không có chuyến` : ''])}><span${row.stopped ? ' class="cn-tag is-critical"' : ''}>${esc(M.ago(row.tripDays))}</span></td>`;
    };
    const href = ledgerHref(row.id) + (MONTH.test(state.view) ? `&month=${encodeURIComponent(state.view)}` : '');
    const tips = [nameOf(row.id), row.fresh ? `Khách mới: ${row.fresh.text}` : '', monthView() ? `Còn nợ ${tag(state.view)}: ${F.full(item.value)}` : row.overdue > 0n ? `Quá hạn ${F.full(row.overdue)}` : 'Không quá hạn',
      row.clear ? 'Nay không còn nợ' : `Còn nợ ${F.full(row.total)}`, 'Bấm để mở sổ'];
    return `<tr data-id="${row.id}"${tipAttr(tips)}><td class="stt">${index}</td><td class="who cn-pin"><a href="${href}"><span class="nm">${esc(nameOf(row.id))}</span></a>${
      row.fresh ? '<span class="new-tag cn-tag is-info">Mới</span>' : ''}</td>${shareCell(item.value, sum, top)}${columns().map(cell).join('')}</tr>`;
  }

  // Dòng gập và dòng Tổng: mỗi cột cộng đúng các khách của nó, nên bảng luôn cộng ra bằng số ở các khối trên.
  function sumRow(list, label, sum, kind) {
    const all = M.lineSum(list), foot = kind === 'foot', open = !foot && state.open[kind];
    const cells = columns().map(([key]) => (MONEY.includes(key) ? moneyCell(key, all[key]) : `<td class="c-${key}"></td>`)).join('');
    const name = foot ? label : `<button type="button" data-open="${kind}" aria-expanded="${open}"><span class="tick" aria-hidden="true"></span>${label}</button>`;
    return `<tr class="${foot ? 'is-total' : 'gop'}"><td class="stt"></td><td class="who cn-pin">${name}</td>${foot ? `<td class="c-share">${sum > 0n ? '100%' : ''}</td>` : shareCell(all.value, sum, 0n, true)}${cells}</tr>`;
  }

  const rankOf = skip => {
    const books = state.books.get(state.view)?.customers ?? [];
    return M.rank(M.items(state.rows, state.view, { books, first: first(), customers: state.customers, coms: state.coms, filter: { ...filter(), ...(skip ? { [skip]: null } : {}) } }));
  };

  function paintList() {
    state.listed = null;   // mã sổ có trong danh sách, kể cả dòng đang gập; null khi chưa có danh sách
    const table = root.querySelector('.dtable'), empty = $('list-empty'), bar = root.querySelector('.loc');
    if (!table) return;
    const show = (html, text) => { table.innerHTML = html; empty.hidden = !text; empty.innerHTML = text; };
    if (!state.rows) { bar.innerHTML = '<h2 id="h-list">Khách đang nợ</h2>'; show('', 'Chưa tải được danh sách khách. Bấm Làm mới để thử lại.'); return; }
    const ranked = rankOf(), { top, rest, none, sum } = ranked, body = state.books.get(state.view);
    bar.innerHTML = barPart(ranked);
    if (MONTH.test(state.view) && !body?.customers) {
      show('', body?.error ? `${esc(body.error)} <button type="button" class="btn" data-month-retry>Thử lại</button>` : `Đang tải khách của ${esc(tag(state.view))}…`);
      return;
    }
    const all = [...top, ...rest, ...none], biggest = top[0]?.value ?? 0n;
    state.listed = new Set(all.map(item => item.row.id));
    if (!all.length) { show('', filtering() ? 'Không có khách nào khớp bộ lọc.' : monthView() ? `Không có phát sinh ${esc(tag(state.view))}.` : 'Không có khách đang nợ.'); return; }
    const lines = (list, from) => list.map((item, i) => rowHtml(item, from + i + 1, sum, biggest)).join('');
    const noneName = { late: 'không quá hạn', due: `không có nợ đến hạn ${M.dueDay(asOf())}` }[state.view] ?? `đã trả hết ${tag(state.view)}`;
    show(`<thead>${tableHead()}</thead><tbody id="list">${lines(top, 0)}${rest.length ? sumRow(rest, `${rest.length} khách khác`, sum, 'rest') + (state.open.rest ? lines(rest, top.length) : '') : ''}${
      none.length ? sumRow(none, `${none.length} khách ${esc(noneName)}`, sum, 'none') + (state.open.none ? lines(none, top.length + rest.length) : '') : ''}</tbody><tfoot>${sumRow(all, `Tổng ${all.length} khách`, sum, 'foot')}</tfoot>`, '');
    CongNoThanhPhan.table($('list-wrap'), { label: 'Bảng khách' });   // mẫu 1 trên 760px, mẫu 2 tới 760px (CHUAN-GIAO-DIEN-01)
    back?.tint();
  }

  // 5. Mặt hàng (DASH-07): thanh chia ba phần theo hạn trả, cùng màu khối hạn trả. Bấm một dòng lọc cả trang.
  function comPart() {
    if (!state.ready || state.coms.length < 2) return '';
    const view = M.comView(M.scope(state.rows, filter(), 'com'), state.coms), whole = F.sum(view.map(item => item.total));
    const top = view.reduce((size, item) => (item.total > size ? item.total : size), 0n);
    const line = item => {
      const parts = ['late', 'due', 'next'].filter(key => item[key] > 0n), width = F.sum(parts.map(key => item[key]));
      return `<button type="button" class="com-line${item.count ? '' : ' none'}" data-com="${esc(item.key)}" aria-pressed="${state.com === item.key}"${tipAttr([
        item.label, `Còn nợ ${short(item.total)} · ${M.share(item.total, whole)} còn phải thu`, item.late > 0n ? `Quá hạn ${short(item.late)}` : 'Không quá hạn', `${item.count} khách`,
        item.members.length ? `Gồm: ${item.members.join(', ')}` : '', item.key === M.UNSORTED ? 'Sổ chưa gán mặt hàng, hoặc sầu riêng chưa ghi cảng/bộ' : '', state.com === item.key ? 'Bấm để bỏ lọc' : 'Bấm để lọc cả trang'])}><span class="cn">${esc(item.label)}</span><span class="cbar" aria-hidden="true"><span style="width:${F.barWidth(item.total, top)}%">${
        parts.map(key => `<i class="s-${key}" style="flex:${F.barWidth(item[key], width)} 1 0"></i>`).join('')}</span></span><span class="cn-money co${item.overdue > 0n ? ' red' : ' is-zero'}">${item.overdue === 0n ? '0' : esc(short(item.overdue))}</span><span class="cn-money ct${item.total === 0n ? ' is-zero' : ''}">${item.total === 0n ? '0' : esc(short(item.total))}</span></button>`;
    };
    const half = Math.ceil(view.length / 2);
    const col = list => `<div class="com-col"><div class="com-th" aria-hidden="true"><span>Mặt hàng</span><span></span><span>Quá hạn</span><span>Còn nợ</span></div>${list.map(line).join('')}</div>`;
    return `<h2 class="sr-only">Công nợ theo mặt hàng</h2><div class="com-grid">${col(view.slice(0, half))}${col(view.slice(half))}</div>`;
  }

  // Vẽ lại mọi khối theo phạm vi đang lọc; nút đang có tiêu điểm được trả tiêu điểm sau khi vẽ để người dùng bàn phím không mất chỗ.
  const KEYS = ['data-view', 'data-ship', 'data-com', 'data-open', 'data-clear'];
  function paint() {
    const { debt, ready } = state, active = document.activeElement;
    const key = active?.closest?.('main') && KEYS.find(name => active.hasAttribute(name)), at = key && [key, active.getAttribute(key), active.closest('.tren,.loc,.dtable,.mh')?.className];
    const scoped = ready ? M.scope(state.rows, filter()) : [];
    const eq = ready ? M.equation(state.rows, debt.this_month?.customers ?? [], state.data.todo.credit ?? [], state.coms, filter()) : null;
    const tier = name => F.toBig(debt.due_tiers.find(item => item.tier === name)?.receivable_vnd ?? '0');
    const all = ready ? M.totals(scoped) : debt && { total: F.toBig(debt.receivable_vnd), late: F.toBig(debt.summary.overdue_vnd), old: tier('late_over_6'), due: tier('due_this_month'), next: tier('not_due') };
    $('tong').innerHTML = headPart(eq);
    root.querySelector('.tren').innerHTML = `<div class="pane" role="group" aria-label="Vì sao Còn phải thu đổi trong tháng">${equationPart(eq)}</div>`
      + (all ? `<div class="pane" role="group" aria-label="Còn phải thu theo hạn trả">${duePart(all)}</div><div class="pane chart">${ready ? chartPart(M.monthBars(scoped, state.months, asOf(), debt.rule, !filtering())) : ''}</div>`
        : '<p class="empty">Chưa tải được phần quá hạn. Bấm Làm mới để thử lại.</p>');
    $('missing-slot').innerHTML = missingPart();
    $('list-note').hidden = !state.rows || ready;
    root.querySelector('.mh').innerHTML = comPart();
    paintList();
    if (at) ([...document.querySelectorAll(`main [${at[0]}]`)].filter(node => node.getAttribute(at[0]) === at[1]).find((node, i, list) => node.closest('.tren,.loc,.dtable,.mh')?.className === at[2] || i === list.length - 1))?.focus({ preventScroll: true });
  }

  function render() {
    if (!root.querySelector('.to')) {
      root.innerHTML = `<div class="to"><section class="tren" aria-label="Còn phải thu"></section><div id="missing-slot"></div><div class="duoi"><section class="debtors" aria-labelledby="h-list"><div class="loc"></div>
        <p class="note" id="list-note" role="note" hidden>Số từng khách chưa khớp tổng; xem chi tiết ở <a href="${matrixHref()}">Công nợ theo tháng</a>.</p>
        <div class="tbl-wrap cn-table-wrap" id="list-wrap"><table class="dtable cn-table is-stack"></table></div><p class="empty" id="list-empty" hidden></p></section><section class="mh"></section></div></div>`;
    }
    paint();
  }

  // Địa chỉ trang giữ chỗ đang xem: ?xem= den-han | con-no | yyyy-mm | truoc (không có là quá hạn), ?di= con | ngung, ?mh= mặt hàng.
  const VIEWS = { 'den-han': 'due', 'con-no': 'total' };
  const writeUrl = () => {
    const query = new URLSearchParams();
    const view = Object.keys(VIEWS).find(key => VIEWS[key] === state.view) ?? (state.view === 'late' ? null : state.view);
    for (const [key, value] of [['xem', view], ['di', state.ship], ['mh', state.com]]) if (value != null) query.set(key, value);
    history.replaceState(null, '', location.pathname + (query.toString() ? `?${query}` : ''));
    back?.clear();
  };
  const readUrl = () => {
    const query = new URLSearchParams(location.search), xem = query.get('xem') ?? '';
    // Link của bản trước (?thang=yyyy-mm, ?han=1, ?xep=tong) mở đúng số tương ứng; tham số khác của bản cũ thì bỏ.
    state.view = Object.hasOwn(VIEWS, xem) ? VIEWS[xem] : (isMonth(xem) ? xem : MONTH.test(query.get('thang') ?? '') ? query.get('thang') : query.get('han') === '1' ? 'due' : query.get('xep') === 'tong' ? 'total' : 'late');
    state.ship = Object.hasOwn(SHIP, query.get('di') ?? '') ? query.get('di') : null;
    state.com = query.get('mh') || null;
  };
  // Bỏ chỗ xem không còn nghĩa: số từng khách chưa khớp tổng thì không lọc, xếp tại chỗ; tháng ngoài cửa sổ 12 tháng thì về quá hạn.
  const dropStale = () => {
    if (!state.ready) { state.com = null; state.ship = null; state.view = 'late'; }
    if (state.com != null && !state.coms.some(item => item.key === state.com)) state.com = null;
    if (isMonth(state.view) && state.view !== M.OLDER && !state.months.some(item => item.month.startsWith(state.view))) state.view = 'late';
  };

  // Phát sinh từng khách của một tháng (cả sổ đã trả hết); lỗi giữ câu tiếng Việt để bảng báo, Thử lại tải lại.
  async function loadMonth(key, { force = false } = {}) {
    if (!MONTH.test(key) || (!force && state.books.get(key)?.customers)) return;
    try {
      const body = await CongNoNet.fetchJson(`/api/v7/month-customers?month=${key}-01`, { what: `khách tháng ${F.monthLabel(key)}` });
      if (body?.month?.slice(0, 7) !== key || !Array.isArray(body.customers)) throw Error('Dữ liệu khách của tháng không hợp lệ.');
      state.books.set(key, body);
    } catch (error) {
      if (!state.books.get(key)?.customers) state.books.set(key, { error: CongNoNet.messageOf(error, `Không tải được khách tháng ${F.monthLabel(key)}.`) });
    }
    if (state.view === key && state.data && !loading) paint();
  }

  const setView = view => {
    state.view = view;
    state.open = { rest: false, none: false };
    writeUrl(); paint(); loadMonth(view);
    // Điện thoại: bảng nằm dưới khối vừa bấm; chưa thấy được vài dòng khách đầu thì cuộn tới tiêu đề bảng cho thấy bấm có kết quả.
    const bar = root.querySelector('.loc');
    if (bar.getBoundingClientRect().bottom > innerHeight - 200) bar.scrollIntoView({ block: 'start' });
  };

  // UX-01: quay lại từ sổ khách thì về đúng dòng vừa xem (tong-quan-quay-lai.js).
  const back = globalThis.TongQuanQuayLai?.create({ root, state, paintList, nameOf, filtered: () => filtering() || state.view !== 'late' });

  document.querySelector('main').addEventListener('click', event => {
    const hit = name => event.target.closest(`[data-${name}]`)?.dataset[name];
    const off = hit('clear');
    if (off) { if (off === 'view') setView('late'); else { state[off] = null; writeUrl(); paint(); } return; }
    if (event.target.closest('[data-month-retry]')) { state.books.delete(state.view); paint(); loadMonth(state.view); return; }
    if (event.target.closest('button#missing-price')) { state.missingOpen = !state.missingOpen; paint(); $('missing-price')?.focus(); return; }
    const view = hit('view');
    if (view) { setView(state.view === view && isMonth(view) ? 'late' : view); return; }
    for (const key of ['ship', 'com']) {
      const value = hit(key);
      if (value) { state[key] = state[key] === value ? null : value; writeUrl(); paint(); return; }
    }
    const fold = event.target.closest('.gop')?.querySelector('[data-open]')?.dataset.open;
    if (fold) { state.open[fold] = !state.open[fold]; paintList(); root.querySelector(`[data-open="${fold}"]`)?.focus({ preventScroll: true }); return; }
    // Bấm chỗ khác trên dòng khách cũng mở sổ như bấm tên.
    const line = event.target.closest('#list tr[data-id]');
    if (line && !event.target.closest('a')) location.href = line.querySelector('td.who a').href;
  });
  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !state.missingOpen || !event.target.closest?.('#missing-list, #missing-price')) return;
    state.missingOpen = false; paint(); $('missing-price')?.focus();
  });
  globalThis.DataTip.mount('.tq-page');
  window.addEventListener('popstate', () => { readUrl(); if (state.data) { dropStale(); paint(); loadMonth(state.view); } });

  async function load() {
    if (loading) return;
    loading = true;
    try {
      const data = await CongNoNet.fetchJson('/api/v7/dashboard', { what: 'tổng quan công nợ' });
      const banner = $('demo-banner');
      if (data.demo || data.real_copy) {
        banner.hidden = false;
        banner.textContent = data.real_copy ? 'Dữ liệu thật · bản sao cô lập, chưa phải prod' : 'Dữ liệu thử · DỮ LIỆU GIẢ · Không phải sổ thật';
      }
      // Danh sách khách, nợ quá hạn và số từng tháng là phần thêm: lỗi thì trang vẫn đọc được số tổng.
      const part = (url, what) => CongNoNet.fetchJson(url, { what }).catch(() => null);
      const [customers, debt, totals] = await Promise.all([
        CongNoNet.customers().then(body => body.customers ?? []).catch(() => []),
        part('/api/v7/dashboard/debt', 'nợ quá hạn'), part('/api/v7/month-end-totals', 'số từng tháng'),
        // Tháng đang xem tải lại cùng lượt (máy chủ giữ bản đọc theo dấu dữ liệu), để bảng không nháy.
        loadMonth(state.view, { force: true }),
      ]);
      Object.assign(state, { customers, data, debt, months: totals?.months ?? [], names: shortLabels(customers) });
      try { state.rows = debt ? M.debtors(debt) : null; } catch { state.rows = null; }
      state.ready = Boolean(state.rows) && M.totalsMatch(state.rows, debt);
      state.coms = state.rows ? M.commodities(state.rows) : [];
      dropStale();
      render();
      globalThis.AppNav?.setCustomers(customers);
      $('error').hidden = true;
      markUpdated(data.as_of);
      back?.painted();
    } catch {
      const alert = $('error');
      alert.hidden = false;
      // Audit UX 31/10/2026 (P1-6): một câu tiếng Việt "chuyện gì · cần làm gì" và nút Thử lại; không bao giờ hiện chữ của trình duyệt.
      alert.innerHTML = `${esc(F.loadError('tổng quan công nợ'))} <button type="button" class="btn" data-retry>Thử lại</button>`;
      if (!root.querySelector('.to')) root.replaceChildren();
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
