// @ts-check
/* Phép tính cho Tổng quan (hạn trả theo DASH-03, bố cục DASH-11) từ GET /api/v7/dashboard/debt, /month-end-totals và /month-customers.
   Tiền là BigInt từ chuỗi VND của API; máy chủ tính nợ từng tháng, nhóm hạn trả, ngày trả và ngày đi hàng, ở đây chỉ gom, lọc, xếp và
   đối chiếu. Phần vẽ (dashboard-v7.js) không tự cộng trừ. */
const DashboardModel = (() => {
  'use strict';
  const F = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');
  const UNSORTED = F.UNSORTED;
  const OTHER = 'Khác';
  const TIERS = ['not_due', 'due_this_month', 'late_1_2', 'late_3_6', 'late_over_6'];
  const { fold, transportText } = F;
  const compare = (a, b) => (b > a ? 1 : b < a ? -1 : 0);
  const max = (a, b) => (a > b ? a : b);

  /** Chỉ sầu riêng tách cảng/bộ; thiếu mặt hàng, hoặc sầu riêng chưa ghi cảng/bộ, là "Chưa phân loại". */
  function commodityKey(commodity, mode) {
    if (!commodity) return UNSORTED;
    if (fold(commodity) !== 'sau rieng') return commodity;
    return transportText(mode) ? `${commodity} ${transportText(mode)}` : UNSORTED;
  }

  /** Nhóm hạn trả (0–4) của một tháng nợ "YYYY-MM-01", cùng quy tắc với server: nợ tháng M đến hạn cuối tháng M + `due_after_months`. */
  function tierOfMonth(month, asOf, rule) {
    const late = (Number(asOf.slice(0, 4)) - Number(month.slice(0, 4))) * 12
      + Number(asOf.slice(5, 7)) - Number(month.slice(5, 7)) - (rule?.due_after_months ?? 1);
    return late < 0 ? 0 : late === 0 ? 1 : late <= 2 ? 2 : late <= 6 ? 3 : 4;
  }
  /** Ba mức của một tháng nợ, cũng là ba màu trên màn: quá hạn, đến hạn cuối tháng này, chưa đến hạn. */
  const stateOfMonth = (month, asOf, rule) => ['next', 'due', 'late', 'late', 'late'][tierOfMonth(month, asOf, rule)];

  /** Ngày cuối tháng của `asOf`, là hạn trả của nhóm "Đến hạn": "31/12". */
  function dueDay(asOf) {
    const last = new Date(Date.UTC(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)), 0)).getUTCDate();
    return `${last}/${Number(asOf.slice(5, 7))}`;
  }
  /** "T9", hoặc "T9/2025" khi khác năm với `asOf`. */
  const monthTag = (month, asOf) => `T${Number(month.slice(5, 7))}${month.slice(0, 4) === asOf.slice(0, 4) ? '' : `/${Number(month.slice(0, 4))}`}`;

  /**
   * Khách đang nợ từ dashboard/debt, tiền đổi sang BigInt; mặt hàng dưới 1% còn phải thu gom "Khác". `due` là phần đến hạn cuối tháng
   * này, `stopped` là ngừng đi hàng: quá `rule.no_trip_days` ngày (90) không có chuyến, hoặc chưa có chuyến nào.
   */
  function debtors(debt) {
    const rows = debt.customers.map(item => ({
      id: item.customer_id, name: item.name, commodity: item.commodity, transportMode: item.transport_mode,
      total: F.toBig(item.outstanding_vnd), tiers: item.tiers_vnd.map(F.toBig), overdue: F.toBig(item.overdue_vnd), due: F.toBig(item.tiers_vnd[1]),
      months: new Map((item.months ?? []).map(month => [month.month.slice(0, 7), F.toBig(month.outstanding_vnd)])),
      oldest: item.oldest_open_month ?? null, payDate: item.last_receipt_date, payExact: item.last_receipt_exact, payDays: item.pay_days,
      tripDate: item.last_trip_date, tripExact: item.last_trip_exact, tripDays: item.trip_days,
      stopped: item.trip_days == null || item.trip_days > debt.rule.no_trip_days,
      com: commodityKey(item.commodity, item.transport_mode),
      fresh: F.newCustomer(item, debt.as_of),   // KHACH-MOI-01: null khi không mới hoặc API cũ
    }));
    const receivable = F.toBig(debt.receivable_vnd);
    const comTotals = new Map();
    for (const row of rows) comTotals.set(row.com, (comTotals.get(row.com) ?? 0n) + row.total);
    for (const row of rows) if (row.com !== UNSORTED && comTotals.get(row.com) * 100n < receivable) row.com = OTHER;
    return rows;
  }

  /** Server và danh sách khách phải cộng về cùng tổng thì mới cho lọc, xếp tại chỗ. */
  function totalsMatch(rows, debt) {
    return F.sum(rows.map(row => row.total)) === F.toBig(debt.receivable_vnd)
      && F.sum(rows.map(row => row.overdue)) === F.toBig(debt.summary?.overdue_vnd ?? '0')
      && TIERS.every((tier, i) => F.sum(rows.map(row => row.tiers[i])) === F.toBig(debt.due_tiers.find(item => item.tier === tier)?.receivable_vnd ?? '0'));
  }

  /**
   * Mặt hàng (DASH-07): nhiều tiền trước, "Khác" rồi "Chưa phân loại" cuối. `late` là phần quá hạn dương (khách dư ở nợ cũ không làm
   * thanh dài quá còn phải thu); `members` là tên các mặt hàng đã gộp vào "Khác".
   */
  function commodities(rows) {
    return [...new Set(rows.map(row => row.com))]
      .map(key => {
        const members = rows.filter(row => row.com === key);
        const overdue = F.sum(members.map(row => row.overdue));
        return { key, label: key, tone: key === OTHER || key === UNSORTED ? 'grey' : '', count: members.length, total: F.sum(members.map(row => row.total)),
          overdue, late: max(overdue, 0n),
          members: key === OTHER ? [...new Set(members.map(row => F.commodityText(row.commodity, row.transportMode)))].sort((a, b) => a.localeCompare(b, 'vi')) : [] };
      })
      .sort((a, b) => (Number(a.tone === 'grey') - Number(b.tone === 'grey')) || (Number(a.key === UNSORTED) - Number(b.key === UNSORTED))
        || compare(a.total, b.total) || a.key.localeCompare(b.key, 'vi'));
  }

  /**
   * Lọc chéo (DASH-08): khách theo mặt hàng (`com`) và còn hay ngừng đi hàng (`ship`: 'con' | 'ngung'), bỏ chiều `skip` của chính khối
   * đang vẽ để khối vẫn hiện đủ lựa chọn của mình.
   */
  function scope(rows, { com = /** @type {string | null} */ (null), ship = /** @type {string | null} */ (null) } = {}, skip = '') {
    return rows.filter(row => (skip === 'com' || com == null || row.com === com) && (skip === 'ship' || ship == null || row.stopped === (ship === 'ngung')));
  }

  /** Dòng mặt hàng của một phạm vi, giữ nhóm và thứ tự của `coms` để bố cục không nhảy khi lọc. `due`, `next`: phần đến hạn, chưa đến hạn. */
  function comView(rows, coms) {
    return coms.map(item => {
      const members = rows.filter(row => row.com === item.key);
      const all = totals(members);
      return { ...item, count: members.length, total: all.total, overdue: all.late, late: max(all.late, 0n), due: max(all.due, 0n), next: max(all.next, 0n) };
    });
  }

  /** Số của một phạm vi khách: còn phải thu = quá hạn + đến hạn cuối tháng này + chưa đến hạn; `old` là phần quá hạn trên 6 tháng. */
  function totals(rows) {
    const tier = i => F.sum(rows.map(row => row.tiers[i]));
    return { count: rows.length, total: F.sum(rows.map(row => row.total)), late: F.sum(rows.map(row => row.overdue)), old: tier(4), due: tier(1), next: tier(0) };
  }

  /**
   * Phép tính "nợ cuối tháng trước + phát sinh − đã thu = còn phải thu" của một phạm vi. `flows` là `this_month.customers` (cả sổ đã
   * hết nợ), `credits` là khách đang trả thừa ({customer_id, credit_vnd} số âm). Nợ cuối tháng trước của từng khách suy ngược từ số hôm
   * nay; khách trả thừa không nằm trong Còn phải thu, nên phần trả thừa tăng hay giảm trong tháng là số riêng `credit`. Lọc còn/ngừng đi
   * hàng chỉ khớp khách đang nợ; lọc mặt hàng khớp cả sổ đã hết nợ.
   */
  function equation(rows, flows, credits, coms, filter = {}) {
    const inScope = new Map(scope(rows, filter).map(row => [row.id, row]));
    const known = new Set(rows.map(row => row.id));
    const keys = new Set(coms.map(item => item.key));
    const paidIn = item => {
      if (filter.ship != null) return false;
      if (filter.com == null) return true;
      const key = commodityKey(item.commodity ?? null, item.transport_mode ?? null);
      return (key === UNSORTED || (keys.has(key) && key !== OTHER) ? key : OTHER) === filter.com;
    };
    const net = new Map([...inScope.values()].map(row => [row.id, row.total]));
    for (const item of credits) if (!known.has(item.customer_id)) net.set(item.customer_id, F.toBig(item.credit_vnd));
    let charges = 0n, received = 0n, prior = 0n;
    const seen = new Set();
    for (const item of flows) {
      if (known.has(item.customer_id) ? !inScope.has(item.customer_id) : !paidIn(item)) continue;
      const c = F.toBig(item.charges_vnd), r = F.toBig(item.received_vnd);
      charges += c; received += r;
      prior += max((net.get(item.customer_id) ?? 0n) - c + r, 0n);
      seen.add(item.customer_id);
    }
    for (const [id, row] of inScope) if (!seen.has(id)) prior += row.total;
    const now = F.sum([...inScope.values()].map(row => row.total));
    return { prior, charges, received, now, credit: now - prior - charges + received };
  }

  const OLDER = 'truoc';
  /** Phần còn nợ của một khách ở tháng "yyyy-mm", hoặc ở mọi tháng trước `first` khi `key` là 'truoc'. */
  function unpaidOf(row, key, first) {
    if (key !== OLDER) return row.months.get(key) ?? 0n;
    return F.sum([...row.months].filter(([month]) => month < first).map(([, value]) => value));
  }

  /**
   * Cột "phát sinh mỗi tháng: đã trả / còn nợ" (DASH-11). `months` của /month-end-totals cho phát sinh; phần còn nợ cộng từ nợ từng tháng
   * của khách trong phạm vi; đã trả = phát sinh − còn nợ. Nợ của các tháng trước cửa sổ gom vào cột 'truoc'. Đang lọc (`whole` false) thì
   * chưa có phát sinh riêng của phạm vi: chỉ có phần còn nợ, `charges` và `paid` là null.
   */
  function monthBars(rows, months, asOf, rule, whole = true) {
    const first = months[0]?.month.slice(0, 7);
    if (!first) return [];
    const holders = key => rows.filter(row => unpaidOf(row, key, first) > 0n).length;
    const total = key => F.sum(rows.map(row => unpaidOf(row, key, first)));
    const bars = months.map(item => {
      const key = item.month.slice(0, 7), unpaid = total(key), charges = whole ? F.toBig(item.charges_vnd) : null;
      return { key, state: stateOfMonth(item.month, asOf, rule), count: holders(key), unpaid, charges, paid: charges == null ? null : charges - unpaid,
        size: max(max(charges ?? 0n, unpaid), 0n) };
    });
    const older = total(OLDER);
    return older === 0n ? bars : [{ key: OLDER, state: 'late', count: holders(OLDER), unpaid: older, charges: null, paid: null, size: max(older, 0n) }, ...bars];
  }

  /** Tỷ lệ phần trăm số nguyên để đọc nhanh: "47%", "<1%"; mẫu không dương thì rỗng. */
  function share(part, whole) {
    if (whole <= 0n) return '';
    const value = max(part, 0n);
    const rounded = (value * 200n + whole) / (whole * 2n);
    return rounded === 0n && value > 0n ? '<1%' : `${rounded}%`;
  }

  /**
   * Khách của bảng theo số đang xếp (`view`): 'late' quá hạn, 'due' đến hạn cuối tháng này, 'total' còn nợ, 'yyyy-mm' hoặc 'truoc' là phần
   * còn nợ của tháng đó. Tháng thì kèm phát sinh và đã trả của từng khách (`books` của /month-customers, cả sổ đã trả hết).
   */
  function items(rows, view, { books = /** @type {any[]} */ ([]), first = '', customers = /** @type {any[]} */ ([]), coms = /** @type {any[]} */ ([]), filter = /** @type {{ com?: string | null, ship?: string | null }} */ ({}) } = {}) {
    if (['late', 'due', 'total'].includes(view)) {
      return scope(rows, filter).map(row => ({ row, value: view === 'late' ? row.overdue : view === 'due' ? row.due : row.total }));
    }
    const byBook = new Map(books.map(book => [book.customer_id, F.toBig(book.charges_vnd)]));
    const list = scope(rows, filter).map(row => {
      const value = unpaidOf(row, view, first), charges = view === OLDER ? null : byBook.get(row.id) ?? 0n;
      return { row, value, charges, paid: charges == null ? null : charges - value };
    }).filter(item => item.value !== 0n || (item.charges ?? 0n) !== 0n);
    const known = new Set(rows.map(row => row.id)), info = new Map(customers.map(item => [item.id, item])), keys = new Set(coms.map(item => item.key));
    const clear = books.filter(book => !known.has(book.customer_id) && F.toBig(book.charges_vnd) !== 0n).map(book => {
      const item = info.get(book.customer_id) ?? {}, key = commodityKey(item.commodity ?? null, item.transport_mode ?? null), charges = F.toBig(book.charges_vnd);
      return { row: { id: book.customer_id, name: item.name ?? `Sổ ${book.customer_id}`, com: key === UNSORTED || (keys.has(key) && key !== OTHER) ? key : OTHER, clear: true },
        value: 0n, charges, paid: charges };
    });
    // Sổ đã hết nợ không biết còn hay ngừng đi hàng (API chỉ có ngày chuyến của khách đang nợ): đang lọc chiều đó thì bỏ.
    return filter.ship != null ? list : [...list, ...clear.filter(item => filter.com == null || item.row.com === filter.com)];
  }

  /**
   * Xếp nhiều tiền trước và tách ba phần: `top` là ít khách nhất giữ đủ 80% số tiền, `rest` là khách còn lại có tiền, `none` là khách
   * không có khoản này (kể cả số âm vì dư ở nợ cũ). Phần còn lại chỉ một, hai khách thì để chung với `top`: gập lại không gọn hơn.
   */
  function rank(list) {
    const some = list.filter(item => item.value > 0n)
      .sort((a, b) => compare(a.value, b.value) || compare(a.row.total ?? 0n, b.row.total ?? 0n) || a.row.name.localeCompare(b.row.name, 'vi'));
    const none = list.filter(item => item.value <= 0n)
      .sort((a, b) => compare(a.charges ?? a.row.total ?? 0n, b.charges ?? b.row.total ?? 0n) || a.row.name.localeCompare(b.row.name, 'vi'));
    const sum = F.sum(some.map(item => item.value));
    let held = 0n, count = 0;
    while (count < some.length && held * 100n < sum * 80n) held += some[count++].value;
    if (some.length - count <= 2) { count = some.length; held = sum; }
    return { top: some.slice(0, count), rest: some.slice(count), none, sum, held };
  }

  /** Tổng của một nhóm dòng (dòng gập, dòng Tổng): mỗi cột cộng đúng các dòng của nó; cột không có số thì null. */
  function lineSum(list) {
    const add = pick => F.sum(list.map(pick));
    return { count: list.length, value: add(item => item.value), late: add(item => item.row.overdue ?? 0n), due: add(item => item.row.due ?? 0n), total: add(item => item.row.total ?? 0n),
      charges: list.some(item => item.charges == null) ? null : add(item => item.charges), paid: list.some(item => item.paid == null) ? null : add(item => item.paid) };
  }

  /** "… trước" cho ô Trả gần nhất, Chuyến gần nhất (KHACH-THANG-02): tới 90 ngày đếm ngày, lâu hơn đếm tháng; null là "chưa có", không phải 0. */
  const ago = days => (days == null ? 'chưa có' : days === 0 ? 'hôm nay' : days > 90 ? `${Math.floor(days / 30)} tháng trước` : `${days} ngày trước`);

  return { UNSORTED, OTHER, TIERS, OLDER, commodityKey, tierOfMonth, stateOfMonth, dueDay, monthTag, debtors, totalsMatch, commodities, scope, comView, totals, equation,
    monthBars, share, items, rank, lineSum, ago };
})();
if (typeof module !== 'undefined') module.exports = DashboardModel;
