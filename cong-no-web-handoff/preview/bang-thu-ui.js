(() => {
  'use strict';
  // BANG-THU-01, BANG-THU-02: tiền về theo ngày, gom mọi sổ, chỉ xem, năm cách xem. Không lọc thì số tháng là số của get_receipt_book;
  // lọc, gom nhóm và thanh tỷ lệ tính ở bang-thu-model.js, file này chỉ định dạng (ARCH-03).
  const F = CongNoFormat;
  const M = BangThuModel;
  const root = document.getElementById('bang-thu');
  const $ = id => document.getElementById(id);
  const { esc, dateText, full, monthTag, monthTitle, monthLabel } = F;
  // Tiền: một hàm chung (CHUAN-GIAO-DIEN-01). `number` là chữ (tiêu đề, câu); `money` là ô bảng, trống là "—" nhạt, 0 là "0" nhạt.
  const number = value => F.money(value);
  const money = (value, cls = '') => F.moneyHtml(value, { tag: 'td', cls });
  const short = value => F.short(value, 'tr');
  const tipAttr = lines => ` data-tip="${esc(lines.filter(Boolean).join('\n'))}"`;
  const svg = body => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const ICON = {
    prev: svg('<path d="M15 6l-6 6 6 6"/>'),
    down: svg('<path d="M6 9l6 6 6-6"/>'),
    up: svg('<path d="M6 15l6-6 6 6"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    next: svg('<path d="M9 6l6 6-6 6"/>'),
    people: svg('<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/>'),
    receipt: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
    calendar: svg('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
    box: svg('<path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/>'),
    bars: svg('<path d="M4 20V10M10 20V4M16 20v-8M3 20h18"/>'),
    funnel: svg('<path d="M4 5h16l-6 8v6l-4-2v-4z"/>'),
    swap: svg('<path d="M4 8h13l-3-3M20 16H7l3 3"/>'),
    ban: svg('<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>'),
  };
  const PLAIN_METHOD = 'THU TIỀN';
  const VIEWS = [
    { id: 'ngay', label: 'Theo ngày', icon: ICON.calendar, tip: 'Ngày nào thu bao nhiêu, ai trả' },
    { id: 'khach', label: 'Theo khách', icon: ICON.people, tip: 'Cả tháng ai trả bao nhiêu' },
    { id: 'mat-hang', label: 'Theo mặt hàng', icon: ICON.box, tip: 'Mặt hàng nào thu được bao nhiêu' },
    { id: 'thang-no', label: 'Theo tháng nợ', icon: ICON.receipt, tip: 'Tiền về tháng này trừ vào nợ tháng nào' },
    { id: '12-thang', label: '12 tháng', icon: ICON.bars, tip: 'Tiền về từng tháng' },
  ];
  const DEFAULT_VIEW = 'ngay';
  const YEAR_VIEW = '12-thang';

  const query = new URLSearchParams(location.search);
  const state = {
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(query.get('month') ?? '') ? query.get('month') : null,
    view: VIEWS.some(view => view.id === query.get('xem')) ? query.get('xem') : DEFAULT_VIEW,
    com: query.get('mh') || null,
    day: /^\d{4}-\d{2}-\d{2}$/.test(query.get('ngay') ?? '') ? query.get('ngay') : null,
    // Dòng đang mở (?mo=) và phiếu vừa xem (?phieu=nguồn-số) giữ trên địa chỉ: Back từ sổ về đúng dòng (BT-03). `restore`: lần vẽ đầu cuộn tới đó.
    open: query.get('mo') || null, receipt: /^(web|sheet)-\d+$/.test(query.get('phieu') ?? '') ? query.get('phieu') : null, restore: true, dropped: null,
    book: null, customers: null, labels: null, coms: null, options: [], showVoided: false, painted: null,
  };
  let turn = 0;

  const json = async url => {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw Error(url);
    return response.json();
  };
  const monthKey = iso => String(iso ?? '').slice(0, 7);
  const dayMonth = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const count = (n, what = 'phiếu') => `${n.toLocaleString('vi-VN')} ${what}`;
  // `pay`: mở đúng phiếu trong sổ (PT-01, audit 17/12/2026), số phiếu web hay g<mã> của khoản thu sổ gốc.
  const ledgerHref = (id, month, pay = null) => `/so-khach-v7-live.html?customer=${encodeURIComponent(id)}&amp;month=${esc(monthKey(month))}${pay ? `&amp;phieu=${esc(encodeURIComponent(pay))}` : ''}`;
  const payId = row => (row.source === 'sheet' ? `g${row.id}` : row.pid);
  // Bộ lọc chỉ có tác dụng khi đã biết mặt hàng của sổ và không ở tab 12 tháng (dữ liệu tháng chỉ có tổng).
  const activeCom = () => (state.coms && state.view !== YEAR_VIEW ? state.com : null);
  // TUONG-TAC-01: ngày đang lọc chỉ có hiệu lực trong đúng tháng đang xem và không ở tab 12 tháng.
  const activeDay = book => (state.view !== YEAR_VIEW && state.day?.slice(0, 7) === book.month.slice(0, 7) ? state.day : null);
  const openCustomer = () => state.open?.slice(state.open.lastIndexOf('|') + 1) ?? null;

  // Tên sổ tách hai phần: tên đậm, mặt hàng nhỏ bên cạnh. Sổ trùng tên giữ " · sổ <id>" của customerLabels để phân biệt.
  function whoOf(id, fallback) {
    const row = state.customers?.get(String(id));
    const name = row ? row.display_name ?? row.name : fallback;
    const label = state.labels?.get(String(id)) ?? name;
    return { name, label, extra: label.startsWith(`${name} · `) ? label.slice(name.length + 3) : '' };
  }
  function whoCell(id, fallback, month, { hideCommodity = false, pay = null } = {}) {
    const { name, label, extra } = whoOf(id, fallback);
    const shown = hideCommodity ? /(?:^| · )(sổ \d+)$/.exec(extra)?.[1] ?? '' : extra;
    return `<td class="who"><a class="row-link" href="${ledgerHref(id, month, pay)}" title="Mở sổ ${esc(label)}, tháng ${esc(monthLabel(month))}"><span class="nm">${esc(name)}</span>${shown ? ` <small>${esc(shown)}</small>` : ''}</a></td>`;
  }
  const DASH = '<span class="dash">—</span>';
  const shareBar = (pct, head = false) => (pct > 0 ? `<div class="share${head ? ' head' : ''}" aria-hidden="true" style="width:${pct}%"></div>` : '');
  const goCell = `<td class="go" aria-hidden="true">${ICON.next}</td>`;
  // BT-05: sổ mở ra ở tháng khác tháng đang xem thì ghi tháng đó ngay trên mũi tên; cột chỉ rộng ra khi có dòng như vậy.
  const otherMonth = month => monthKey(month) !== monthKey(state.book.month);
  const goText = month => (otherMonth(month) ? `<span class="to">Sổ T${esc(monthLabel(month))}</span>${ICON.next}` : ICON.next);
  const farClass = months => (months.some(otherMonth) ? ' far' : '');
  const receiptKey = row => `${row.source}-${row.id}`;
  // BT-03: link tới đúng phiếu gốc trong tab Theo ngày, theo số phiếu; giữ bộ lọc mặt hàng.
  const receiptHref = row => `?month=${esc(monthKey(state.book.month))}${activeCom() ? `&amp;mh=${esc(encodeURIComponent(activeCom()))}` : ''}${row.date ? `&amp;ngay=${esc(row.date)}` : ''}&amp;phieu=${esc(receiptKey(row))}`;
  const goHead = '<th scope="col" class="c-go"><span class="sr-only">Mở sổ</span></th>';

  // Ngày trước ngày `iso`, tính theo lịch, không phụ thuộc múi giờ máy.
  function dayBefore(iso) {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
  }
  function dayLabel(iso, asOf) {
    if (iso === asOf) return `Hôm nay ${dayMonth(iso)}`;
    if (iso === dayBefore(asOf)) return `Hôm qua ${dayMonth(iso)}`;
    return dayMonth(iso);
  }

  // Cột Trừ nợ. Phiếu web: các tháng đang được trừ. Dòng Sheet không có phân bổ riêng: tháng của khối ghi nó.
  function debtInfo(row, year) {
    if (row.source === 'sheet') return { text: monthTag(row.book_month, year), title: `Ghi ở khối ${monthLabel(row.book_month)} trên Sheet` };
    const lines = row.allocations ?? [];
    if (!lines.length) return { text: '—', title: '' };
    const seen = new Set();
    const parts = [];
    for (const line of lines) {
      const text = line.kind === 'advance' ? 'ứng trước' : monthTag(line.month, year);
      if (!seen.has(text)) { seen.add(text); parts.push(text); }
    }
    return { text: parts.join(', '), title: lines.map(line => `${line.kind === 'advance' ? 'Ứng trước' : `T${monthLabel(line.month)}`} ${number(line.amount_vnd)}`).join(' · ') };
  }
  // BT-03: phiếu trừ vào nhiều tháng thì hiện đủ tiền từng tháng, không phải rê chuột. `most`: số dòng tối đa, phần dư gộp một dòng.
  function debtParts(row, year, most = Infinity) {
    const parts = M.receiptParts(row).map(part => ({ text: part.kind === 'debt' ? monthTag(part.month, year) : part.kind === 'advance' ? 'ứng trước' : 'chưa phân bổ', amount: part.amount }));
    if (row.source === 'sheet' || parts.length < 2) return '';
    const shown = parts.length > most ? [...parts.slice(0, most - 1), { text: `${parts.length - most + 1} tháng khác`, amount: F.sum(parts.slice(most - 1).map(part => part.amount)) }] : parts;
    return shown.map(part => `<span class="part">${esc(part.text)} <b>${esc(number(String(part.amount)))}</b></span>`).join('');
  }
  function debtCell(row, year) {
    const { text, title } = debtInfo(row, year);
    return `<td class="debt"${title ? ` title="${esc(title)}"` : ''}>${debtParts(row, year, 2) || esc(text)}</td>`;
  }
  function noteText(row) {
    const method = row.method && row.method !== PLAIN_METHOD ? CongNoFormat.methodLabel(row.method) : '';
    return [method, row.note ?? ''].filter(Boolean).join(' · ');
  }
  function receiptRow(row, year) {
    const note = noteText(row);
    const key = receiptKey(row);
    return `<tr class="pay${state.receipt === key ? ' is-target' : ''}" id="phieu-${esc(key)}" data-receipt="${esc(key)}" data-customer="${esc(row.customer_id)}">${whoCell(row.customer_id, row.name, row.book_month, { pay: payId(row) })}${money(row.amount_vnd, 'num amt is-key')}`
      + `<td class="note"${note ? ` title="${esc(note)}"` : ''}>${esc(note)}</td>${debtCell(row, year)}<td class="go">${goText(row.book_month)}</td></tr>`;
  }

  // ---- Theo ngày ----
  function byDayTable(scoped, book, year) {
    const head = `<thead><tr><th scope="col" class="c-who">Khách</th><th scope="col" class="num c-amt" title="Đồng, chính xác tới từng đồng">Số tiền <small>đ</small></th>`
      + `<th scope="col" class="c-note">Ghi chú</th><th scope="col" class="c-debt" title="Tháng nợ mà khoản này trừ vào">Trừ nợ</th>${goHead}</tr></thead>`;
    const picked = activeDay(book);
    const days = scoped.days.map(day => `<tbody class="day"><tr class="group-head"><th scope="rowgroup"><button type="button" class="day-pick" id="head-${esc(day.date)}" data-day="${esc(day.date)}" aria-pressed="${picked === day.date}" title="${picked === day.date ? 'Bỏ lọc ngày này' : 'Chỉ xem ngày này'}">${esc(dayLabel(day.date, book.as_of))}</button> <small>${esc(count(day.count))}</small></th>`
      + `${money(day.total_vnd, 'num is-key')}<td colspan="3"></td></tr>${day.rows.map(row => receiptRow(row, year)).join('')}</tbody>`).join('');
    const undated = scoped.undated.length ? `<tbody class="day undated"><tr class="group-head undated-head" id="khong-ro-ngay"><th scope="rowgroup">Không rõ ngày thu <small>${esc(count(scoped.undated.length))}</small></th>`
      + `${money(scoped.summary.undated_vnd, 'num is-key')}<td colspan="3" class="hint">chưa cộng vào tổng tháng${state.dropped ? esc(` · đã bỏ lọc ngày ${dayMonth(state.dropped)} vì các phiếu này không rõ ngày`) : ''}</td></tr>${scoped.undated.map(row => receiptRow(row, year)).join('')}</tbody>` : '';
    const far = farClass([...scoped.days.flatMap(day => day.rows), ...scoped.undated].map(row => row.book_month));
    return `<table class="cn-table is-stack thu by-day${far}">${head}${days}${undated}</table>`;
  }

  // ---- Theo khách, Theo mặt hàng, Theo tháng nợ: cùng bộ cột ----
  function groupedHead(first, showUndated) {
    return `<thead><tr><th scope="col" class="c-who">${esc(first)}</th><th scope="col" class="c-share">Phần trong tháng</th>`
      + `<th scope="col" class="num c-amt" title="Đồng, tổng khoản có ngày thu trong tháng">Đã trả <small>đ</small></th>`
      + `<th scope="col" class="num c-count" title="Số phiếu có ngày thu; phiếu chia nhiều tháng nợ tính ở mỗi tháng">${showUndated ? 'Lần có ngày' : 'Số lần'}</th>`
      + `${showUndated ? '<th scope="col" class="num c-und" title="Đồng, chưa cộng vào Đã trả">Không rõ ngày <small>đ</small></th>' : ''}`
      + `<th scope="col" class="c-last">Trả gần nhất</th>${goHead}</tr></thead>`;
  }
  // TUONG-TAC-01: bấm tên mở phiếu ngay tại dòng, mũi tên cuối dòng mới mở sổ. Cả dòng là vùng bấm của nút tên, như link tên ở tab Theo ngày.
  function toggleCell(row, key, open, { hideCommodity = false } = {}) {
    const { name, label, extra } = whoOf(row.id, row.name);
    const shown = hideCommodity ? /(?:^| · )(sổ \d+)$/.exec(extra)?.[1] ?? '' : extra;
    return `<td class="who"><button type="button" class="row-link" id="open-${esc(key)}" data-open="${esc(key)}" aria-expanded="${open}" title="${esc(open ? `Thu lại phiếu của ${label}` : `Xem phiếu của ${label}`)}">`
      + `<span class="caret">${open ? ICON.up : ICON.down}</span><span class="nm">${esc(name)}</span>${shown ? ` <small>${esc(shown)}</small>` : ''}</button></td>`;
  }
  function openedLines(scoped, row, showUndated, year, debtKey, inGroup) {
    const blank = `<td class="td-count"></td>${showUndated ? '<td class="num"></td>' : ''}<td class="when"></td><td class="go"></td>`;
    const lines = M.receiptsOf(scoped, row.id, debtKey).map(item => {
      const debt = debtInfo(item.row, year);
      const note = noteText(item.row);
      // Ở tab Theo tháng nợ, số của dòng chỉ là phần trừ vào tháng đó: ghi cả số phiếu gốc để thấy phép chia.
      const parts = debtParts(item.row, year);
      const split = parts ? `${debtKey == null ? '' : `<span class="part">Cả phiếu <b>${esc(number(item.row.amount_vnd))}</b></span>`}${parts}` : `Trừ ${esc(debt.text)}`;
      return `<tr class="sub${inGroup ? ' in-group' : ''}"><td class="who"><a href="${receiptHref(item.row)}">Xem phiếu ${esc(item.dated ? dateText(item.row.date) : 'không rõ ngày')}</a>${note ? ` <small title="${esc(note)}">${esc(note)}</small>` : ''}</td>`
        + `<td class="td-share debt" data-label="Trừ nợ"${debt.title ? ` title="${esc(debt.title)}"` : ''}>${split}</td>`
        + `${item.dated ? F.moneyHtml(item.amount, { tag: 'td', cls: 'num amt is-key' }) : '<td class="amt is-key"></td>'}<td class="td-count"></td>${showUndated ? `<td class="num und-amt">${item.dated ? '' : F.moneyHtml(item.amount)}</td>` : ''}<td class="when"></td><td class="go"></td></tr>`;
    }).join('');
    return `${lines}<tr class="sub sub-open${inGroup ? ' in-group' : ''}"><td class="who"><a href="${ledgerHref(row.id, row.month)}">${/^\d{4}-/.test(debtKey ?? '') ? `Xem nợ T${esc(monthLabel(debtKey))} trong sổ` : `Mở sổ khách này, T${esc(monthLabel(row.month))}`} ${ICON.next}</a></td><td class="td-share"></td><td class="num"></td>${blank}</tr>`;
  }
  function customerLine(row, showUndated, ctx) {
    const { scoped, year, group, debtKey = null, inGroup = false, hideCommodity = false } = ctx;
    const key = `${group}|${row.id}`;
    const open = state.open === key;
    const { label } = whoOf(row.id, row.name);
    return `<tr class="pay${inGroup ? ' in-group' : ''}${open ? ' open' : ''}" data-customer="${esc(row.id)}">${toggleCell(row, key, open, { hideCommodity })}`
      + `<td class="td-share">${shareBar(row.pct)}</td>`
      + `${money(row.count ? row.total : null, 'num amt is-key')}<td class="num td-count">${row.count || DASH}</td>`
      + `${showUndated ? `<td class="num und-amt">${undatedCell(row)}</td>` : ''}`
      + `<td class="when">${row.lastDate ? esc(dateText(row.lastDate)) : DASH}</td>`
      + `<td class="go"><a class="go-link" href="${ledgerHref(row.id, row.month)}" aria-label="${esc(`Mở sổ ${label}, tháng ${monthLabel(row.month)}`)}" title="${esc(`Mở sổ ${label}, tháng ${monthLabel(row.month)}`)}">${goText(row.month)}</a></td></tr>`
      + (open ? openedLines(scoped, row, showUndated, year, debtKey, inGroup) : '');
  }
  // BT-04: số phiếu không rõ ngày đứng ngay cạnh tiền của nó, không gộp vào số phiếu có ngày.
  const undatedCell = row => (row.undatedCount ? `<small>${esc(count(row.undatedCount))}</small> ${F.moneyHtml(row.undated)}` : F.moneyHtml(null));
  function groupHead(group, label, tip, showUndated) {
    return `<tr class="group-head"${tip ? ` title="${esc(tip)}"` : ''}><th scope="rowgroup">${esc(label)} <small>${esc(count(group.rows.length, 'khách'))}</small></th>`
      + `<td class="td-share">${shareBar(group.pct, true)}</td>`
      + `${money(group.count ? group.total : null, 'num is-key')}<td class="num td-count">${group.count || DASH}</td>`
      + `${showUndated ? `<td class="num">${undatedCell(group)}</td>` : ''}<td colspan="2"></td></tr>`;
  }

  function byCustomerTable(scoped, year) {
    const rows = M.byCustomer(scoped);
    const showUndated = rows.some(row => row.undatedCount > 0);
    return `<table class="cn-table is-stack thu by-customer${farClass(rows.map(row => row.month))}">${groupedHead('Khách', showUndated)}<tbody>${rows.map(row => customerLine(row, showUndated, { scoped, year, group: 'khach' })).join('')}</tbody></table>`;
  }
  function byCommodityTable(scoped, year) {
    const groups = M.byCommodity(scoped, state.coms);
    const showUndated = groups.some(group => group.undatedCount > 0);
    // Tên nhóm đã nói mặt hàng nên dòng sổ không lặp lại; riêng "Chưa phân loại" giữ chữ để thấy vì sao (ví dụ sầu riêng chưa ghi cảng/bộ).
    const body = groups.map(group => `<tbody class="group">${groupHead(group, group.key, '', showUndated)}${group.rows.map(row => customerLine(row, showUndated, { scoped, year, group: group.key, inGroup: true, hideCommodity: group.key !== F.UNSORTED })).join('')}</tbody>`).join('');
    return `<table class="cn-table is-stack thu by-commodity${farClass(groups.flatMap(group => group.rows.map(row => row.month)))}">${groupedHead('Mặt hàng · khách', showUndated)}${body}</table>`;
  }
  function debtGroupLabel(group, year) {
    if (group.kind === 'advance') return { label: 'Ứng trước', tip: 'Phần tiền vượt nợ, còn nằm trong sổ khách' };
    if (group.kind === 'none') return { label: 'Chưa phân bổ', tip: 'Phần tiền chưa trừ vào tháng nợ nào' };
    return { label: `Nợ ${monthTag(group.month, year)}`, tip: `Tiền về trong tháng này trừ vào nợ ${monthLabel(group.month)}` };
  }
  function byDebtTable(scoped, year) {
    const groups = M.byDebtMonth(scoped);
    const showUndated = groups.some(group => group.undatedCount > 0);
    const body = groups.map(group => {
      const { label, tip } = debtGroupLabel(group, year);
      return `<tbody class="group">${groupHead(group, label, tip, showUndated)}${group.rows.map(row => customerLine(row, showUndated, { scoped, year, group: group.key, debtKey: group.key, inGroup: true })).join('')}</tbody>`;
    }).join('');
    return `<table class="cn-table is-stack thu by-debt${farClass(groups.flatMap(group => group.rows.map(row => row.month)))}">${groupedHead('Tháng nợ · khách', showUndated)}${body}</table>`;
  }

  // ---- 12 tháng ----
  // BT-01: bảng này luôn tính mọi mặt hàng, nên tên tháng mở cả tháng, không kèm bộ lọc; số phiếu và tiền mở ra bằng đúng số của dòng.
  function yearTable(book) {
    const rows = M.lastYear(book).map(row => {
      const tag = `T${monthLabel(row.month)}`;
      const current = row.month === book.month;
      const name = row.has ? `<a class="row-link" href="?month=${esc(monthKey(row.month))}" title="Xem ${esc(monthTitle(row.month).toLowerCase())} theo ngày, mọi mặt hàng"><span class="nm">${esc(tag)}</span></a>`
        : `<span class="nm none" title="Tháng này không có phiếu thu">${esc(tag)}</span>`;
      const bars = `${row.pct > 0 ? `<i style="width:${row.pct}%"></i>` : ''}${row.undatedPct > 0 ? `<i class="u" style="width:${row.undatedPct}%"></i>` : ''}`;
      return `<tr class="${row.has ? 'pay' : 'idle'}${current ? ' current' : ''}"${current ? ' aria-current="true"' : ''}><td class="who">${name}</td>`
        + `<td class="td-share"><div class="split" aria-hidden="true">${bars}</div></td>`
        + `${money(row.count ? row.total : null, 'num amt is-key')}<td class="num">${row.count || DASH}</td>`
        + `<td class="num und-amt">${undatedCell(row)}</td>${row.has ? goCell : '<td class="go"></td>'}</tr>`;
    }).join('');
    return `<table class="cn-table is-stack thu by-year"><thead><tr><th scope="col" class="c-month">Tháng</th><th scope="col" title="Xanh: có ngày thu trong tháng · vàng: không rõ ngày, tính ở tháng ghi trên Sheet">Tiền về</th>`
      + `<th scope="col" class="num c-amt" title="Đồng, tổng khoản có ngày thu trong tháng">Theo ngày thu <small>đ</small></th><th scope="col" class="num c-count" title="Số phiếu có ngày thu trong tháng">Phiếu có ngày</th>`
      + `<th scope="col" class="num c-und" title="Đồng, nằm ở tháng ghi trên Sheet; chưa cộng vào Theo ngày thu">Không rõ ngày <small>đ</small></th><th scope="col" class="c-go"><span class="sr-only">Mở tháng</span></th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  // ---- Khối tiền về ----
  // TUONG-TAC-01: cột là nút lọc một ngày, bong bóng nằm dưới dải để không che số lớn. Dải luôn vẽ cả tháng, kể cả khi đang lọc.
  function stripPart(monthScoped, book, picked) {
    const mm = book.month.slice(5, 7);
    const strip = M.dayStrip(monthScoped, book);
    state.shares = new Map(strip.map(cell => [cell.date, cell.shares]));
    const cells = strip.map(cell => {
      const name = `${String(cell.day).padStart(2, '0')}/${mm}`;
      const on = picked === cell.date;
      const look = `${cell.today ? ' is-today' : ''}${cell.future ? ' is-future' : ''}${on ? ' is-picked' : ''}`;
      const label = cell.day === 1 || cell.day % 5 === 0 || cell.today || on ? cell.day : '';
      const mark = `<span class="lab">${label}</span>`;
      const gone = cell.voided ? `${count(cell.voided)} đã hủy, không tính tiền` : '';
      if (cell.total == null && gone) {   // ngày chỉ có phiếu hủy vẫn bấm được để tra (BT-02)
        return `<button type="button" class="${`${look} is-void`.trim()}" id="day-${esc(cell.date)}" data-day="${esc(cell.date)}" aria-pressed="${on}" aria-label="${esc(`${name}: ${gone}`)}" data-tip-side="below"`
          + `${tipAttr([name, gone, on ? 'Bấm để bỏ lọc' : 'Bấm để chỉ xem ngày này'])}><span class="bar"></span>${mark}</button>`;
      }
      if (cell.total == null) return `<div class="${look.trim()}" data-tip-side="below"${tipAttr([name, cell.future ? 'Chưa tới' : 'Không có phiếu'])}>${mark}</div>`;
      const text = `${name}: ${full(cell.total)} · ${count(cell.count)} · ${count(cell.customers, 'khách')}`;
      return `<button type="button" class="${look.trim()}" id="day-${esc(cell.date)}" data-day="${esc(cell.date)}" aria-pressed="${on}" aria-label="${esc(text)}" data-tip-side="below"`
        + `${tipAttr([name, `${full(cell.total)} · ${count(cell.count)} · ${count(cell.customers, 'khách')}`, gone, on ? 'Bấm để bỏ lọc' : 'Bấm để chỉ xem ngày này'])}><span class="bar" style="--h:${cell.pct}"><i></i></span>${mark}</button>`;
    });
    return `<div class="day-strip${picked ? ' has-pick' : ''}" id="day-strip" style="--days:${cells.length}">${cells.join('')}</div>`;
  }
  // Tô phần tiền của một khách trên dải ngày; không vẽ lại trang.
  let lit = null;
  function highlight(id) {
    const strip = $('day-strip');
    lit = id;
    if (!strip) return;
    strip.classList.toggle('picking', id != null);
    for (const col of strip.querySelectorAll('[data-day]')) {
      col.querySelector('.bar').style.setProperty('--p', id == null ? 0 : state.shares?.get(col.dataset.day)?.[id] ?? 0);
    }
  }
  function todayCard(monthly, book, picked) {
    if (book.month !== book.today_month) return '';
    const name = `Hôm nay ${dayMonth(book.as_of)}`;
    if (!monthly.today_count) return `<div class="today-card" id="fig-today"><span class="lbl">${esc(name)}</span><span class="none">Chưa có phiếu</span></div>`;
    const on = picked === book.as_of;
    return `<button type="button" class="today-card" id="fig-today" data-day="${esc(book.as_of)}" aria-pressed="${on}"${tipAttr([name, full(monthly.today_vnd), on ? 'Bấm để bỏ lọc' : 'Bấm để chỉ xem hôm nay'])}><span class="lbl">${esc(name)}</span>`
      + `<b>${esc(short(monthly.today_vnd))}</b><small>${ICON.receipt}${esc(count(monthly.today_count))}</small></button>`;
  }
  function bandPart(scoped, monthScoped, book) {
    const s = scoped.summary;
    const monthly = monthScoped.summary;
    const com = activeCom();
    const picked = activeDay(book);
    const hasMoney = F.toBig(s.total_vnd) !== 0n;
    const year = book.month.slice(0, 4);
    const monthName = `tháng ${Number(book.month.slice(5, 7))}${year === book.as_of.slice(0, 4) ? '' : `/${year}`}`;
    const dayName = picked ? dayLabel(picked, book.as_of) : '';
    const label = `Thu ${picked ? dayName.charAt(0).toLowerCase() + dayName.slice(1) : monthName}${com ? ` · ${com}` : ''}`;
    const where = picked ? 'trong ngày' : 'trong tháng';
    // Tháng có cả phiếu không rõ ngày: viết chữ cạnh số để biết 26 khách, 38 phiếu là của phần có ngày (BT-04).
    const split = monthly.undated_count > 0 && !picked;
    const pill = (id, view, icon, value, what, tip) => `<button type="button" class="cn-chip" id="${id}" data-view="${view}" aria-pressed="${state.view === view}"${tipAttr(tip)}>${icon}<span class="cn-count">${value}</span><span>${what}</span></button>`;
    const counts = s.count ? (split ? '<span class="lead">Có ngày thu</span>' : '') + pill('pill-customers', 'khach', ICON.people, s.customers, 'khách', [`${count(s.customers, 'khách')} trả ${where}`, 'Bấm để xem theo khách'])
      + pill('pill-receipts', DEFAULT_VIEW, ICON.receipt, s.count, 'phiếu', [`${count(s.count)} có ngày thu ${where}`, 'Bấm để xem từng phiếu']) : '';
    const dayChip = picked ? `<span class="cn-chip is-applied">${esc(dayMonth(picked))}<button type="button" class="cn-chip-x" id="chip-day" aria-label="${esc(`Bỏ lọc ngày ${dayMonth(picked)}`)}">${ICON.close}</button></span>` : '';
    const undated = monthly.undated_count ? `<a class="cn-chip" id="fig-undated" href="#khong-ro-ngay"${tipAttr([`${count(monthly.undated_count)} không rõ ngày thu`, `${full(monthly.undated_vnd)} · chưa cộng vào tổng tháng`, 'Sheet không ghi ngày hoặc ngày vô lý', picked ? `Bấm để xem, bỏ lọc ngày ${dayMonth(picked)}` : 'Bấm để xem'])}>${esc(`Không rõ ngày · ${count(monthly.undated_count)} · ${short(monthly.undated_vnd)}`)}</a>` : '';
    const strip = state.view !== YEAR_VIEW && (monthScoped.days.length || monthScoped.undated.length || monthScoped.voided.length) ? stripPart(monthScoped, book, picked) : '';
    const ofMonth = picked ? `<small class="of-month">trong ${esc(short(monthly.total_vnd))} của ${esc(monthName)}</small>` : '';
    return `<section class="band" aria-label="Tiền về trong tháng"><div class="band-main" id="fig-month"><span class="lbl">${esc(label)}</span>${ofMonth}<div class="band-row">`
      + `<b class="big-money${hasMoney ? '' : ' zero'}" tabindex="0"${tipAttr([label, full(s.total_vnd)])}>${esc(short(s.total_vnd))}</b>${counts}${dayChip}${undated}</div>${strip}</div>${todayCard(monthly, book, picked)}</section>`;
  }

  // ---- Hàng tab và bộ lọc ----
  // BT-01: 12 tháng không theo bộ lọc. Đang giữ lọc cho các tab khác thì nói ra, vì địa chỉ vẫn còn `mh`, `ngay`.
  function yearScope(book) {
    const kept = [state.coms ? state.com : null, state.day?.slice(0, 7) === monthKey(book.month) ? dayMonth(state.day) : null].filter(Boolean).join(', ');
    return `<span class="year-scope" id="year-scope"><b>Mọi mặt hàng, cả tháng</b>${kept ? esc(` · bỏ qua lọc ${kept}`) : ''}</span>`;
  }
  function barPart(book) {
    const views = VIEWS.map(view => `<button type="button" class="view" id="view-${view.id}" data-view="${view.id}" aria-pressed="${state.view === view.id}"${tipAttr([view.label, view.tip])}>${view.icon}${esc(view.label)}</button>`).join('');
    // Điện thoại (≤760px): năm nút không vừa một hàng, vuốt ngang thì người dùng không thấy hai cách sau (kiểm thử 18/12/2026, BT-1);
    // thay bằng ô chọn ghi cách đang xem, vẫn một hàng như DIEN-THOAI-SEP-01.
    const pick = `<label class="view-pick"><span>Xem</span><select id="view-pick" aria-label="Cách xem">${VIEWS.map(view => `<option value="${view.id}"${state.view === view.id ? ' selected' : ''}>${esc(view.label)}</option>`).join('')}</select></label>`;
    const filter = state.coms && state.view !== YEAR_VIEW ? `<label class="com-pick" id="com-pick">${ICON.funnel}<span class="sr-only">Mặt hàng</span><select id="com-filter" aria-label="Lọc theo mặt hàng">`
      + `<option value="">Mọi mặt hàng</option>${state.options.map(key => `<option value="${esc(key)}"${key === state.com ? ' selected' : ''}>${esc(key)}</option>`).join('')}</select></label>` : state.view === YEAR_VIEW ? yearScope(book) : '';
    return `<div class="list-bar"><div class="views" role="group" aria-label="Cách xem">${views}</div>${pick}${filter}</div>`;
  }

  // ---- Chân bảng ----
  const SHEET_NOTE = 'Sheet ghi khoản thu ở tháng nợ, bảng này xếp theo ngày tiền về, nên tổng tháng có thể khác "Đã thu" của tháng đó trong sổ.';
  function footPart(scoped, monthScoped, book) {
    if (state.view === YEAR_VIEW) return `<div class="foot"><p class="line" id="sheet-note">${ICON.info}<span>${esc(SHEET_NOTE)}</span></p></div>`;
    const offsets = scoped.offsets.length ? `<div id="offsets"><p class="line" title="Cấn trừ giữa hai sổ không phải tiền mới vào, không cộng vào bảng">${ICON.swap}<span>Cấn trừ giữa hai sổ, không cộng vào bảng</span></p><ul>`
      + scoped.offsets.map(row => {
        const from = whoOf(row.source_customer_id, row.source_name).label;
        const to = whoOf(row.target_customer_id, row.target_name).label;
        return `<li>${esc(dateText(row.date))} · <a href="${ledgerHref(row.source_customer_id, row.date)}">${esc(from)}</a> sang <a href="${ledgerHref(row.target_customer_id, row.date)}">${esc(to)}</a> · <span class="money">${esc(number(row.amount_vnd))}</span></li>`;
      }).join('')
      + '</ul></div>' : '';
    // BT-02: lọc ngày thì phiếu hủy theo ngày thu trên phiếu; luôn có lối xem phiếu hủy cả tháng.
    const picked = activeDay(book);
    const all = picked && monthScoped.voided.length > scoped.voided.length ? `<button type="button" class="link" id="void-month">Xem phiếu hủy cả tháng (${monthScoped.voided.length})</button>` : '';
    const none = all && !scoped.voided.length ? `<div id="voided"><p class="line">${ICON.ban}<span>Không có phiếu hủy nào ghi ngày thu ${esc(dayMonth(picked))}</span>${all}</p></div>` : '';
    const voided = scoped.voided.length ? `<div id="voided"><p class="line">${ICON.ban}<span>${esc(`${count(scoped.voided.length)}${picked ? ` ghi ngày thu ${dayMonth(picked)}` : ''} đã hủy, không tính tiền`)}</span><button type="button" class="link" id="void-toggle" aria-expanded="${state.showVoided}">${state.showVoided ? 'Ẩn' : 'Xem'}</button>${all}</p>`
      + (state.showVoided ? `<ul>${scoped.voided.map(row => `<li><s class="money">${esc(number(row.amount_vnd))}</s> · <a href="${ledgerHref(row.customer_id, row.date)}">${esc(whoOf(row.customer_id, row.name).label)}</a> · thu ${esc(dateText(row.date))} · hủy ${esc(dateText(row.voided_on))}${row.void_reason ? ` · ${esc(row.void_reason)}` : ''}</li>`).join('')}</ul>` : '')
      + '</div>' : none;
    const hasRows = scoped.days.length || scoped.undated.length;
    const moves = state.view === 'thang-no' && hasRows ? `<p class="line" id="realloc-note">${ICON.info}<span>Khi sổ được điều chỉnh, phiếu web được phân bổ lại theo nợ cũ trước, nên số ở đây có thể đổi.</span></p>` : '';
    const note = scoped.summary.has_sheet ? `<p class="line" id="sheet-note">${ICON.info}<span>${esc(SHEET_NOTE)}</span></p>` : '';
    const body = offsets + voided + moves + note;
    return body ? `<div class="foot">${body}</div>` : '';
  }

  // Bảng nằm trong khung chung (một thanh cuộn ngang trong khung, đầu cột ghim; điện thoại thành khối, không ẩn cột).
  const framed = table => `<div class="cn-table-wrap">${table}</div>`;
  function listBody(scoped, book) {
    const year = Number(book.month.slice(0, 4));
    if (state.view === YEAR_VIEW) return framed(yearTable(book));
    if (state.view === 'mat-hang' && !state.coms) return '<p class="empty" id="no-commodity">Chưa tải được danh sách mặt hàng. Bấm Làm mới để thử lại.</p>';
    if (!scoped.days.length && !scoped.undated.length) {
      const com = activeCom();
      const day = activeDay(book);
      if (day && scoped.voided.length) return `<p class="empty" id="empty">${esc(`Ngày ${dayMonth(day)} chỉ có ${count(scoped.voided.length)}${com ? ` ${com}` : ''} đã hủy, không tính tiền. Xem ở dưới.`)}</p>`;
      if (day) return `<p class="empty" id="empty">${esc(`Không có phiếu ${com ? `${com} ` : ''}ngày ${dayMonth(day)}.`)}</p>`;
      return `<p class="empty" id="empty">${esc(com ? `Không có phiếu ${com} trong ${monthTitle(book.month).toLowerCase()}.` : `${monthTitle(book.month)} chưa có phiếu thu.`)}</p>`;
    }
    // BT-04: tháng chỉ có khoản không rõ ngày: số lớn là 0 nhưng tháng vẫn có tiền về.
    const only = !scoped.days.length ? `<p class="list-note" id="only-undated">${esc(`${monthTitle(book.month)} chưa có phiếu nào rõ ngày thu. ${count(scoped.undated.length)} không rõ ngày ở dưới cộng ${full(scoped.summary.undated_vnd)}, chưa tính vào số tháng.`)}</p>` : '';
    const shown = [...scoped.days.flatMap(day => day.rows), ...scoped.undated].some(row => receiptKey(row) === state.receipt);
    const gone = state.receipt && !shown ? '<p class="list-note" id="receipt-gone">Phiếu vừa xem không còn trong danh sách này: có thể đã hủy, đổi ngày hoặc chuyển tháng.</p>' : '';
    const notes = only + gone;
    if (state.view === 'khach') return notes + framed(byCustomerTable(scoped, year));
    if (state.view === 'mat-hang') return notes + framed(byCommodityTable(scoped, year));
    if (state.view === 'thang-no') return notes + framed(byDebtTable(scoped, year));
    return notes + framed(byDayTable(scoped, book, year));
  }

  function monthOptions(book) {
    const months = book.months.map(item => item.month);
    if (!months.includes(book.month)) months.push(book.month);
    months.sort().reverse();
    const at = months.indexOf(book.month);
    return { newer: months[at - 1], older: months[at + 1],
      options: months.map(month => `<option value="${esc(monthKey(month))}"${month === book.month ? ' selected' : ''}>${esc(monthTitle(month))}</option>`).join('') };
  }
  function paintMonthNav(book) {
    const { newer, older, options } = monthOptions(book);
    const step = (id, label, icon, target, edge) => `<button type="button" class="btn icon-btn step" id="${id}" aria-label="${label}"${target ? ` data-month="${esc(monthKey(target))}"${tipAttr([monthTitle(target)])}` : ` disabled${tipAttr([edge])}`}>${icon}</button>`;
    $('month-nav').innerHTML = `${step('month-older', 'Tháng trước', ICON.prev, older, 'Không còn tháng cũ hơn')}<select id="month-pick" aria-label="Chọn tháng">${options}</select>${step('month-newer', 'Tháng sau', ICON.next, newer, 'Đang ở tháng mới nhất')}`;
  }

  function paint() {
    const book = state.book;
    if (!book) return;
    const com = activeCom();
    const signature = JSON.stringify([book, state.view, com, state.day, state.open, state.receipt, state.dropped, state.options, state.showVoided, state.labels ? [...state.labels] : null]);
    if (signature === state.painted) return;
    state.painted = signature;
    const focused = document.activeElement?.id;
    const monthScoped = M.scope(book, com, state.coms);
    const scoped = M.scopeDay(monthScoped, activeDay(book));
    paintMonthNav(book);
    $('tip').hidden = true;  // phần tử dưới chuột vừa thay: chú thích cũ không còn đúng
    root.innerHTML = `${bandPart(scoped, monthScoped, book)}<section class="list card" aria-label="Danh sách phiếu thu">${barPart(book)}${listBody(scoped, book)}${footPart(scoped, monthScoped, book)}</section>`;
    for (const wrap of root.querySelectorAll('.cn-table-wrap')) CongNoThanhPhan.table(wrap, { label: 'Bảng phiếu thu' });
    if (state.restore) {   // mở từ Back hay link có dòng đang xem: đưa dòng đó vào khung
      state.restore = false;
      const at = state.receipt ? $(`phieu-${state.receipt}`) : state.open ? $(`open-${state.open}`) : null;
      at?.scrollIntoView({ block: 'center' });
    }
    // Vẽ lại không làm mất tiêu điểm; nút đổi tháng vừa bị khóa (hết tháng) thì chuyển sang nút còn lại.
    const again = focused ? $(focused) : null;
    if (again?.disabled) $(focused === 'month-older' ? 'month-newer' : 'month-older')?.focus();
    else if (focused === 'chip-day' && !again) $('pill-receipts')?.focus();
    else again?.focus();
    highlight(lit ?? openCustomer());
  }

  // Giữ tháng, tab và bộ lọc trên địa chỉ để bấm Back từ sổ về đúng chỗ và gửi link được.
  function syncAddress() {
    const params = new URLSearchParams();
    if (state.month) params.set('month', state.month);
    if (state.view !== DEFAULT_VIEW) params.set('xem', state.view);
    if (state.com) params.set('mh', state.com);
    if (state.day) params.set('ngay', state.day);
    if (state.open) params.set('mo', state.open);
    if (state.receipt) params.set('phieu', state.receipt);
    const text = params.toString();
    history.replaceState(null, '', `${location.pathname}${text ? `?${text}` : ''}`);
  }

  function markUpdated(asOf) {
    const seconds = new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const clock = $('as-of');
    clock.textContent = seconds.slice(0, 5);
    clock.dataset.tip = [`Số liệu đến ${dateText(asOf)}`, `Cập nhật ${seconds} · tự tải mỗi 60 giây`].join('\n');
    $('updated-at').textContent = `Cập nhật ${seconds} · tự tải mỗi 60 giây`;
  }

  function useCustomers(customers) {
    state.customers = new Map(customers.map(row => [String(row.id), row]));
    state.labels = F.customerLabels(customers);
    state.coms = M.commodityMap(customers);
    state.options = M.commodityOptions(state.coms);
    // Link cũ trỏ tới mặt hàng không còn thì bỏ lọc.
    if (state.com && !state.options.includes(state.com)) { state.com = null; syncAddress(); }
    globalThis.AppNav?.setCustomers(customers);
  }

  async function load() {
    const mine = ++turn;
    try {
      const [book, customers] = await Promise.all([
        json(`/api/v7/receipt-book${state.month ? `?month=${state.month}-01` : ''}`),
        state.labels ? null : CongNoNet.customers().then(body => body.customers ?? []).catch(() => null),
      ]);
      if (mine !== turn) return;   // người dùng vừa đổi tháng: lượt mới hơn sẽ vẽ
      if (customers) useCustomers(customers);
      state.book = book;
      const banner = $('demo-banner');
      banner.hidden = !book.demo && !book.real_copy;
      banner.textContent = book.real_copy ? 'Dữ liệu thật · bản sao cô lập, chưa phải prod' : book.demo ? 'Dữ liệu thử · DỮ LIỆU GIẢ' : '';
      markUpdated(book.as_of);
      paint();
      $('error').hidden = true;
    } catch {
      if (mine !== turn) return;
      const alert = $('error');
      alert.hidden = false;
      alert.innerHTML = `${esc(F.loadError('bảng thu'))}<button type="button" class="btn" id="retry">Thử lại</button>`;
      if (!state.book) root.replaceChildren();
    }
    // Chỉ để test đọc: số lượt đọc đã vẽ xong (kể cả lỗi), để chờ đúng lượt tự tải lại thay vì ngủ.
    document.body.dataset.loads = String(mine);
  }

  // Đổi cách xem, tháng hay bộ lọc: dòng đang mở và phiếu vừa xem không còn ý nghĩa.
  function forget() {
    state.open = null;
    state.receipt = null;
    state.dropped = null;
    lit = null;
  }
  function showMonth(month) {
    state.month = month;
    state.showVoided = false;
    state.day = null;
    forget();
    syncAddress();
    if (state.book) root.querySelector('.list')?.setAttribute('aria-busy', 'true');
    load();
  }

  const page = document.querySelector('main.page');
  page.addEventListener('click', event => {
    const step = event.target.closest('.step');
    if (step?.dataset.month) { showMonth(step.dataset.month); return; }
    const view = event.target.closest('[data-view]');
    if (view) { state.view = view.dataset.view; forget(); syncAddress(); paint(); return; }
    const day = event.target.closest('[data-day]');
    if (day) { state.day = activeDay(state.book) === day.dataset.day ? null : day.dataset.day; state.receipt = null; state.dropped = null; syncAddress(); paint(); return; }
    if (event.target.closest('#chip-day')) { state.day = null; syncAddress(); paint(); return; }
    if (event.target.closest('#void-month')) {
      state.day = null;
      state.showVoided = true;
      state.receipt = null;
      syncAddress();
      paint();
      $('voided')?.scrollIntoView({ block: 'nearest' });
      $('void-toggle')?.focus({ preventScroll: true });
      return;
    }
    // Sắp sang Sổ khách: ghi dòng vừa bấm vào địa chỉ để Back về đúng dòng.
    const leaving = event.target.closest('a[href^="/so-khach-v7-live.html"]')?.closest('tr');
    if (leaving) {
      if (leaving.dataset.receipt) state.receipt = leaving.dataset.receipt;
      else state.open = leaving.querySelector('[data-open]')?.dataset.open ?? state.open;
      syncAddress();
      return;
    }
    const opener = event.target.closest('[data-open]');
    if (opener) { state.open = state.open === opener.dataset.open ? null : opener.dataset.open; lit = null; syncAddress(); paint(); return; }
    if (event.target.closest('#void-toggle')) { state.showVoided = !state.showVoided; paint(); return; }
    // Chip Không rõ ngày ở tab khác: sang Theo ngày rồi mới tới được nhóm đó.
    if (event.target.closest('#fig-undated') && (state.view !== DEFAULT_VIEW || state.day)) {
      event.preventDefault();
      const dropped = activeDay(state.book);
      state.view = DEFAULT_VIEW;
      state.day = null;
      forget();
      state.dropped = dropped;
      syncAddress();
      paint();
      $('khong-ro-ngay')?.scrollIntoView();
    }
  });
  page.addEventListener('change', event => {
    if (event.target.id === 'month-pick') showMonth(event.target.value);
    if (event.target.id === 'com-filter') { state.com = event.target.value || null; forget(); syncAddress(); paint(); }
    if (event.target.id === 'view-pick') { state.view = event.target.value; forget(); syncAddress(); paint(); $('view-pick')?.focus(); }
  });
  $('error').addEventListener('click', event => { if (event.target.id === 'retry') load(); });
  $('refresh-data').addEventListener('click', load);
  // Rê hoặc Tab tới một dòng: dải ngày chỉ ngày khách đó trả; rời bảng thì về khách đang mở.
  const pointRow = event => {
    const row = event.target.closest?.('tr[data-customer]');
    const id = row?.dataset.customer ?? openCustomer();
    if (id !== lit) highlight(id);
  };
  root.addEventListener('pointerover', pointRow);
  root.addEventListener('focusin', pointRow);
  globalThis.DataTip.mount('main.page');

  load();
  // Ô chọn đang mở thì không vẽ lại, tránh đóng mất danh sách đang chọn.
  setInterval(() => { if (!document.hidden && !['month-pick', 'com-filter', 'view-pick'].includes(document.activeElement?.id)) load(); }, 60_000);
})();
