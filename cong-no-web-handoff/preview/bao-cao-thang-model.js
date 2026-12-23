/* BAO-CAO-THANG-01: phần tính của trang Báo cáo tháng (ARCH-03: file -ui.js chỉ vẽ). Số đếm do API tính sẵn
 * (GET /api/v7/report/month); ở đây chỉ đặt chữ nghiệp vụ, lọc khách và dựng các hàng của bảng tổng. Không cộng tiền. */
const BaoCaoThangModel = (() => {
  'use strict';
  const FAMILY = { BIEN: 'Biển', BO: 'Bộ' };
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  const dayMonth = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  // BC-01 (audit 17/12/2026, P2): chuyến booking chưa tới ngày (`cho_ngay` của máy chủ) máy tự ghi khi tới ngày: không là việc cần xem.
  const waitText = days => (days.length === 1 ? `Chờ ngày ${dayMonth(days[0])}` : 'Chờ tới ngày');

  // Trạng thái một chuyến → chữ người dùng quen và mức màu (ok, warn, bad, muted). `web`: báo cáo chỉ so booking với sổ web (đã thôi
  // Sheet sổ nợ, R2 của specs/go-ma-theo-sheet-so-no.md): không chữ nào nói về Sheet nữa. BC-02 (audit 17/12/2026): "Khớp booking" chỉ
  // nói chuyến có ở cả hai bên, không nói đã có giá.
  function statusOf(row, current = false, web = false) {
    const onWeb = Boolean(row.web);
    if (web) {
      switch (row.status) {
        case 'khop': case 'thieu':
          if (row.web_khong_ngay) return { text: 'Khớp booking', tone: 'ok' };   // chuyến web không ghi ngày, vẫn là web đã có
          if (!onWeb && row.cho_ngay) return { text: waitText([row.booking?.date ?? row.date]), tone: 'muted' };
          // thieu mà đã có chuyến web: web vừa ghi sau lượt so, cùng luật ghép là khớp
          return onWeb ? { text: 'Khớp booking', tone: 'ok' } : { text: 'Web chưa có', tone: row.status === 'thieu' ? 'bad' : 'warn' };
        case 'khong_ngay': return { text: 'Web không ghi ngày', tone: 'warn' };
        case 'chi_web': return { text: 'Web mới ghi, chờ lượt so', tone: 'muted' };
        default: break;   // lệch ngày, booking không có, không thuộc biển/bộ: cùng chữ như báo cáo Sheet
      }
    }
    switch (row.status) {
      case 'khop': return onWeb ? { text: 'Khớp', tone: 'ok' } : { text: 'Web chưa có', tone: 'warn' };
      case 'lech_ngay': return { text: `Lệch ngày ${dayGap(row.date, row.booking?.date)}`, tone: 'warn' };
      case 'thieu': {   // BAO-CAO-THANG-02: nói rõ web đã có chưa, vì máy đưa chuyến booking vào web trước khi Sheet ghi
        const sheet = current ? 'Chưa lên Sheet' : 'Sheet chưa ghi';
        return onWeb ? { text: sheet, tone: current ? 'warn' : 'bad' } : { text: `${sheet}, web chưa có`, tone: 'bad' };
      }
      case 'khong_booking': return { text: 'Booking không có', tone: 'bad' };
      case 'khong_ngay': return { text: 'Sheet không ghi ngày', tone: 'warn' };
      case 'chep': return { text: 'Dòng chép 0đ', tone: 'muted' };
      case 'ngoai': return { text: 'Không thuộc biển/bộ', tone: 'muted' };
      case 'chi_web': return { text: 'Chỉ có trên web', tone: 'bad' };
      default: return { text: String(row.status ?? ''), tone: 'muted' };
    }
  }

  function dayGap(a, b) {
    if (!a || !b) return '';
    const gap = Math.round(Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
    return `${gap} ngày`;
  }

  // Ô "Cần xem" của một khách: mỗi loại lệch một chip, thứ tự theo mức đụng tiền. Bản chép 0đ chỉ để biết.
  function chips(customer, current = false, web = false) {
    const out = [];
    const add = (count, text, tone) => { if (count) out.push({ text: `${text} ${count}`, tone }); };
    if (web) {   // chỉ so booking với sổ web: chuyến web ghi sau lượt so chỉ chờ lượt sau, không là việc cần xem
      add((customer.web_chua ?? 0) - (customer.cho_ngay ?? 0), 'Web chưa có', 'bad');
      add(customer.khong_booking, 'Booking không có', 'bad');
      add(customer.lech_ngay, 'Lệch ngày', 'warn');
      add(customer.khong_ngay, 'Không ngày', 'warn');
      add(customer.chi_web, 'Chờ lượt so', 'muted');
      const days = [...new Set((customer.rows ?? []).filter(row => row.cho_ngay).map(row => row.booking?.date ?? row.date))];
      if (customer.cho_ngay) out.push({ text: `${waitText(days)}${customer.cho_ngay > 1 ? ` · ${customer.cho_ngay}` : ''}`, tone: 'muted' });
      return out;
    }
    add(customer.thieu, current ? 'Chưa lên Sheet' : 'Sheet chưa ghi', current ? 'warn' : 'bad');
    add(customer.khong_booking, 'Booking không có', 'bad');
    add(customer.chi_web, 'Chỉ trên web', 'bad');
    add((customer.web_thieu ?? 0) + (customer.thieu_web ?? 0), 'Web chưa có', 'warn');
    add(customer.lech_ngay, 'Lệch ngày', 'warn');
    add(customer.khong_ngay, 'Không ngày', 'warn');
    add(customer.chep, 'Chép 0đ', 'muted');
    return out;
  }

  const familyText = families => (families?.length ? families.map(family => FAMILY[family] ?? family).join(', ') : '—');

  // BC-02 (audit 17/12/2026): khớp booking không nghĩa là đã tính tiền. Đếm cont trên web của một khách (hay của một loại `family`) theo
  // tiền: `done` cộng vào Phát sinh của tháng, `noPrice` chưa có giá, `review` chờ kiểm, `other` tính vào nợ tháng khác. null: máy chủ
  // chưa trả giá theo chuyến, không đoán.
  function pricing(item, month, family = null) {
    const webs = (item.rows ?? []).filter(row => row.web && (!family || row.family === family)).map(row => row.web);
    if (webs.some(web => !('amount_vnd' in web))) return null;
    const out = { total: webs.length, done: 0, noPrice: 0, review: 0, other: 0 };
    for (const web of webs) {
      if (web.amount_vnd == null) out[web.status === 'pending_review' ? 'review' : 'noPrice'] += 1;
      else out[(web.debt_month ?? month).slice(0, 7) === month ? 'done' : 'other'] += 1;
    }
    return out;
  }
  const unpriced = count => (count ? count.noPrice + count.review : 0);
  // Cộng nhiều khách; một khách chưa có số thì cả tổng chưa có số.
  function pricingSum(customers, month, family = null) {
    const parts = customers.map(item => pricing(item, month, family));
    if (parts.includes(null)) return null;
    return parts.reduce((sum, part) => Object.fromEntries(Object.keys(sum).map(key => [key, sum[key] + part[key]])), { total: 0, done: 0, noPrice: 0, review: 0, other: 0 });
  }
  // Câu cạnh Phát sinh: chỉ hiện khi còn cont chưa tính; đã tính đủ thì trống.
  function pricingText(count) {
    if (!unpriced(count)) return '';
    return [`Đã tính ${count.done}/${count.total}`, count.noPrice ? `${count.noPrice} chưa giá` : '', count.review ? `${count.review} chờ kiểm` : '',
      count.other ? `${count.other} tính tháng khác` : ''].filter(Boolean).join(' · ');
  }

  // `show`: 'lech' khách cần xem (việc của người), 'cho-so' còn chuyến web chờ lượt so (việc của máy, BC-03), 'chua-gia' còn cont chưa tính tiền.
  const SHOWS = ['lech', 'cho-so', 'chua-gia'];
  // Số chuyến của một khách thuộc bộ lọc `show`; có `family` thì hai bộ lọc của máy chỉ đếm chuyến của loại đó.
  const showTrips = (item, show, family, month) => {
    if (show === 'lech') return item.issues;
    if (show === 'chua-gia') return unpriced(pricing(item, month, family));
    return (item.rows ?? []).filter(row => row.status === 'chi_web' && (!family || row.family === family)).length;
  };
  function filter(customers, { show = null, family = null, month = '' } = {}) {
    return (customers ?? []).filter(item => (!family || (item.families ?? []).includes(family)) && (!show || showTrips(item, show, family, month) > 0));
  }
  // Số khách và số chuyến của bộ lọc `show` trong một loại biển/bộ, cho nhãn nút lọc.
  function showCount(customers, show, { family = null, month = '' } = {}) {
    const list = filter(customers, { show, family, month });
    return { customers: list.length, trips: list.reduce((sum, item) => sum + showTrips(item, show, family, month), 0) };
  }

  // Thứ tự chuyến khi mở một khách: chuyến cần người xem lên đầu (đang lọc chưa tính tiền thì chuyến chưa có tiền), phần còn lại theo ngày
  // như máy chủ gửi. Xem theo ngày thì mở sổ.
  function tripOrder(rows, show = null) {
    const first = row => (show === 'chua-gia' ? Boolean(row.web) && row.web.amount_vnd == null
      : row.web?.status === 'pending_review' || ['bad', 'warn'].includes(statusOf(row, false, true).tone));
    return [...rows.filter(first), ...rows.filter(row => !first(row))];
  }

  // Bảng tổng trên cùng: mỗi hàng ba ô Biển, Bộ, Tổng; null là chưa có số (hiện "—", không như 0). `web`: chỉ các hàng booking và web, kèm
  // hàng cont web chưa tính tiền (`priced`: { customers, month }) để số Phát sinh không bị hiểu là đã đủ mọi cont (BC-02).
  function summaryRows(totals, current = false, web = false, priced = null) {
    const pick = key => ['BIEN', 'BO', 'ALL'].map(family => totals?.[family]?.[key] ?? null);
    const booking = { key: 'booking', label: 'Booking có', values: pick('booking') };
    const onWeb = { key: 'web', label: 'Web đã ghi', values: pick('web') };
    const missing = { key: 'web_chua', label: 'Booking có, web chưa có', values: pick('web_chua'), flag: true, list: true };
    // Số chênh gốc giữ nguyên; phần chờ tới ngày ghi ngay dưới, ô nào chỉ còn phần chờ thì không tô đỏ.
    const waiting = { key: 'cho_ngay', label: 'Chờ tới ngày', values: pick('cho_ngay'), sub: true };
    missing.quiet = missing.values.map((value, i) => value != null && value === waiting.values[i]);
    if (web) {
      const left = priced ? ['BIEN', 'BO', null].map(family => pricingSum(priced.customers, priced.month, family)) : [];
      const open = left.length && !left.includes(null)
        ? [{ key: 'chua_gia', label: 'Web đã ghi, chưa tính tiền', values: left.map(unpriced), flag: true, show: 'chua-gia' }] : [];
      return [booking, onWeb, missing, ...(waiting.values[2] ? [waiting] : []), ...open];
    }
    return [
      booking,
      { key: 'sheet', label: 'Sheet sổ nợ đã ghi', values: pick('sheet') },
      onWeb,
      { key: 'thieu', label: current ? 'Booking có, chưa lên Sheet' : 'Booking có, Sheet chưa ghi', values: pick('thieu'), flag: true },
      missing,
      { key: 'web_thieu', label: 'Sheet có, web chưa có', values: pick('web_thieu'), flag: true },
    ];
  }

  // BAO-CAO-THANG-02: lý do máy chưa đưa chuyến booking vào sổ web (mã từ GET /api/v7/report/month/missing) → câu cho người đọc
  // và việc phải làm: `sheet` tự hết khi Sheet ghi chuyến, `person` cần người, `machine` máy tự làm ở lượt sau, `book` xem trong sổ.
  const REASONS = {
    // WEB-CHINH-01: Sheet sổ nợ đứng yên từ 1/12/2026. Từ 10/2026 máy đếm số dòng booking của container (DU-CHUYEN-01): booking không có
    // thêm dòng thì là cùng chuyến sổ đã tính ở ngày khác; là chuyến khác thật thì người nhập tay trong sổ.
    CONTAINER_REUSED_OR_CHANGED: ['Sổ đã có container này ở ngày khác, booking không có thêm dòng: máy coi là cùng chuyến. Nếu là chuyến khác, nhập tay trong sổ', 'book'],
    NO_BOOK: ['Tên chủ hàng chưa gắn sổ web (khách mới hoặc tên khác)', 'person'],
    COMMODITY_MISMATCH: ['Mặt hàng trên booking khác mặt hàng của sổ', 'person'],
    COMMODITY_UNKNOWN: ['Booking chưa ghi mặt hàng', 'person'],
    ROAD_BOOK: ['Tên trên booking biển trùng một sổ đường bộ', 'person'],
    // WEB-CHINH-01: Sheet sổ nợ thôi dùng từ 1/12/2026 nên ba ca chuyến bộ dưới không tự hết nữa; người gán tên hoặc chọn sổ trên web.
    ROAD_NO_TAB: ['Chủ hàng chưa gắn sổ web: gán tên chủ hàng cho sổ ở thẻ Khách (Quản trị)', 'person'],
    ROAD_TAB_FAR: ['Tab khách có dòng cùng container nhưng lệch ngày: chọn sổ ở Sổ khách hoặc Việc cần làm', 'person'],
    ROAD_AMBIGUOUS_TAB: ['Nhiều tab khách cùng ghi container này: chọn sổ ở Sổ khách hoặc Việc cần làm', 'person'],
    ROAD_NO_BOOK: ['Tab khách ghi chuyến này chưa có sổ web', 'person'],
    ROAD_AMBIGUOUS_SOURCE: ['Booking bộ ghi container này hai lần', 'person'],
    // DU-CHUYEN-01 (3): sổ không có chuyến này quanh ngày booking; không nói "đã tính" vì chưa ai kết luận.
    ROAD_EARLY: ['Tháng cũ: xem sót tiền hay booking ghi lặp', 'book'],
    NEEDS_REVIEW: ['Khác thông tin với sổ, cần người xem', 'person'],
    MONTH_LOCKED: ['Tháng cũ, máy không tự thêm', 'person'],
    DISMISSED: ['Đã có người bấm "Đã xem, hết báo"', 'done'],
    NEXT_RUN: ['Đủ điều kiện; máy đưa vào ở lượt tới', 'machine'],
    IN_BOOK_OTHER_DATE: ['Sổ đã có chuyến này ở ngày khác', 'book'],
    FUTURE: ['Ngày chuyến sau hôm nay', 'machine'],
    NOT_IN_SOURCE: ['Không còn trong bản chụp booking mới nhất', 'machine'],
    SOURCE_INCOMPLETE: ['Dòng booking thiếu thông tin', 'sheet'],
  };
  const WHO = { sheet: 'Tự hết khi Sheet ghi', person: 'Cần người', machine: 'Máy tự làm', book: 'Xem trong sổ', done: 'Đã xem' };
  // Máy giữ chuyến vì tên chủ hàng trên booking chưa gắn sổ web: chỗ sửa là trang Khách (gán tên vào sổ hoặc tạo sổ, KHACH-WEB-01),
  // không phải sổ báo cáo đoán theo tên (bỏ số đuôi), vì máy chỉ nhận đúng tên đã gán.
  const NAME_REASONS = new Set(['NO_BOOK', 'ROAD_NO_TAB']);

  function reasonOf(code) {
    const [text, who] = REASONS[code] ?? ['Chưa đọc được lý do', null];
    return { text, who, whoText: who ? WHO[who] : '—', needsName: NAME_REASONS.has(code) };
  }

  // Nơi xử lý một chuyến của danh sách trên: { to, book, source | cont }. Mỗi link tới thẳng chuyến đó, không tới đầu trang chung.
  // `duyet`: hàng chờ có nút Duyệt ở Sổ khách (mọi người bấm được); `viec`: đúng sổ ở Việc cần làm (quản lý); `so`: sổ của chuyến, tô
  // các chuyến cùng số cont đã có để người xem so. ROAD_EARLY chưa qua bước chọn sổ của máy nên dùng sổ báo cáo đoán theo tên.
  function actionOf(row) {
    const { who, needsName } = reasonOf(row.reason), book = row.machine_book ?? null;
    if (needsName) return { to: 'khach' };
    if (row.reason === 'MONTH_LOCKED' && book && row.source) return { to: 'duyet', book, source: row.source };
    if (who === 'person') return book ? { to: 'viec', book, group: row.reason === 'NEEDS_REVIEW' ? 'checks' : 'new' } : null;
    if (who === 'sheet') return book ? { to: 'so', book, cont: row.cont } : null;
    const near = book ?? (row.reason === 'ROAD_EARLY' ? row.book_id : null);
    return who === 'book' && near ? { to: 'so', book: near, cont: row.cont } : null;
  }
  // Chuyến cần người lên đầu (tháng 5/2026 có 2 chuyến như vậy lẫn giữa 38 dòng); phần còn lại giữ thứ tự ngày của máy chủ.
  const missingOrder = rows => [...rows.filter(row => reasonOf(row.reason).who === 'person'), ...rows.filter(row => reasonOf(row.reason).who !== 'person')];

  // Tên chủ hàng (không trùng) của các chuyến trong một khách mà máy giữ vì tên chưa gắn sổ. `missing`: rows của
  // GET /api/v7/report/month/missing; ghép theo container và ngày booking như hàm dựng danh sách đó ở máy chủ.
  function unnamedOwners(customer, missing) {
    const held = new Map((missing ?? []).filter(row => NAME_REASONS.has(row.reason) && row.owner)
      .map(row => [`${row.cont}|${row.date ?? ''}`, row.owner]));
    const out = new Set();
    for (const row of customer?.rows ?? []) {
      const owner = !row.web && row.booking ? held.get(`${row.cont}|${row.booking.date ?? ''}`) : null;
      if (owner) out.add(owner);
    }
    return [...out];
  }

  // Các tháng chọn được: từ tháng đầu báo cáo tới tháng hiện tại, mới nhất trước.
  function months(start, end) {
    if (!MONTH.test(start ?? '') || !MONTH.test(end ?? '') || start > end) return MONTH.test(end ?? '') ? [end] : [];
    const out = [];
    for (let month = end; month >= start; month = shift(month, -1)) out.push(month);
    return out;
  }

  function shift(month, delta) {
    const [year, mon] = month.split('-').map(Number);
    const index = year * 12 + (mon - 1) + delta;
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
  }

  // Chuyến web không thuộc biển hay bộ (bán cước, hàng nhập): nằm trong ô Tổng, không nằm ở hai ô kia. Khác 0 thì trang ghi rõ (BC-01).
  const outsideFamilies = totals => {
    const [sea, road, all] = ['BIEN', 'BO', 'ALL'].map(family => totals?.[family]?.web ?? null);
    return sea == null || road == null || all == null ? 0 : all - sea - road;
  };

  const customerKey = item => `${item.book_id ?? ''}|${item.name ?? ''}|${item.owner ?? ''}`;

  return { statusOf, chips, familyText, filter, showCount, SHOWS, pricing, pricingSum, pricingText, unpriced, outsideFamilies, tripOrder, summaryRows, reasonOf, actionOf, missingOrder, unnamedOwners, months, shift, customerKey, MONTH };
})();
if (typeof module !== 'undefined') module.exports = BaoCaoThangModel;
