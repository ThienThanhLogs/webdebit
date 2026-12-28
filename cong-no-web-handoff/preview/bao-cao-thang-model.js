/* Báo cáo tháng (BAO-CAO-THANG-04): phần tính của trang (ARCH-03: file -ui.js chỉ vẽ). Từ GET /api/v7/report/month dựng một tờ: mỗi khách
 * một nhóm, mỗi chuyến một dòng, kể cả chuyến booking có mà web chưa có. Tiền là chuỗi VND nguyên, cộng bằng BigInt. */
const BaoCaoThangModel = (() => {
  'use strict';
  const F = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  const SHOWS = ['thieu', 'chua-gia'];   // lọc: chuyến web chưa có, chuyến chưa có giá

  // Một dòng của máy chủ thành một dòng của tờ; null khi không thuộc tháng này. `kind`:
  //   thieu       booking có mà web chưa có (cùng luật `web_missing` của máy chủ; chuyến chưa tới ngày không phải thiếu)
  //   khong-ngay  chuyến web không ghi ngày mà booking đã khớp: web đã có, chưa đọc được giá
  //   web         chuyến web, có giá hoặc chưa
  function tripOf(row, month) {
    const booking = row.booking ?? {};
    const base = { cont: row.cont, date: booking.date ?? row.date ?? null, ref: booking.ref ?? null, owner: booking.owner ?? null };
    if (row.web_khong_ngay) return { ...base, kind: 'khong-ngay' };
    if (!row.web) return ['khop', 'thieu'].includes(row.status) && !row.cho_ngay ? { ...base, kind: 'thieu' } : null;
    if (row.web.date?.slice(0, 7) !== month) return null;
    return { ...base, ...priced(row.web, month), date: row.web.date };
  }

  // Giá 0 đồng là đã có giá, NULL là chưa. Chuyến tính vào nợ tháng khác (`debt`) vẫn hiện tiền nhưng không cộng ở đây.
  function priced(web, month) {
    const debt = (web.debt_month ?? month).slice(0, 7), price = web.unit_price_vnd ?? null, amount = web.amount_vnd ?? null, review = web.status === 'pending_review';
    return { kind: 'web', price, fee: web.other_fee_vnd ?? null, amount, review, debt: debt === month ? null : debt, unpriced: price === null && amount === null && !review };
  }

  // Các chuyến của một khách. `khac_ngay` là chuyến không nằm trong danh sách theo ngày dù tiền ở trong Phát sinh tháng này: chuyến không
  // ghi ngày thì ghép vào dòng booking cùng container (ngày lấy của booking), chuyến còn lại thêm thành dòng riêng.
  function tripsOf(item, month) {
    const rest = [...(item.khac_ngay ?? [])];
    const trips = item.rows.map(row => tripOf(row, month)).filter(Boolean).map(trip => {
      const at = trip.kind === 'khong-ngay' ? rest.findIndex(other => !other.date && other.cont === trip.cont) : -1;
      return at < 0 ? trip : { ...trip, ...priced(rest.splice(at, 1)[0], month) };
    });
    return [...trips, ...rest.map(other => ({ cont: other.cont, date: other.date ?? null, ref: null, owner: null, ...priced(other, month) }))].sort(byDate);
  }

  const byDate = (a, b) => (a.date ?? '9').localeCompare(b.date ?? '9') || a.cont.localeCompare(b.cont);
  // Tờ của tháng: khách theo tên, chuyến theo ngày. `stt` đánh số khách, số cuối là số khách của tháng. Khách có tiền trong tháng mà không có
  // chuyến nào vẫn hiện.
  // `total` là Phát sinh tháng của sổ (cùng số với Tổng quan) và luôn bằng `counted` (tiền các chuyến) cộng `other` (VAT tính trên tổng,
  // phí lẻ, điều chỉnh), nên dòng Cộng bằng đúng các dòng phía trên. null: chủ hàng chưa có sổ, không như 0.
  function sheet(customers, month) {
    return (customers ?? []).map(item => {
      const trips = tripsOf(item, month);
      const counted = F.sum(trips.filter(trip => trip.amount != null && !trip.debt).map(trip => trip.amount));
      const total = item.charges_vnd == null ? (item.book_id ? counted : null) : F.toBig(item.charges_vnd);
      return { key: customerKey(item), name: item.name || item.owner || trips[0]?.owner || '—', book: item.book_id ?? null, trips, counted, total,
        other: total === null ? 0n : total - counted, unpriced: trips.filter(trip => trip.unpriced).length };
    }).filter(group => group.trips.length || (group.total ?? 0n) !== 0n).sort((a, b) => a.name.localeCompare(b.name, 'vi') || a.key.localeCompare(b.key))
      .map((group, i) => ({ ...group, stt: i + 1 }));
  }

  const count = groups => ({ customers: groups.length, trips: groups.reduce((n, group) => n + group.trips.length, 0),
    thieu: groups.reduce((n, group) => n + group.trips.filter(trip => trip.kind === 'thieu').length, 0), 'chua-gia': groups.reduce((n, group) => n + group.unpriced, 0) });

  // Lọc theo nút (`show`) và ô tìm (tên khách, số container, số booking; không dấu cũng được). Khách còn lại giữ STT của nó.
  function filter(groups, { show = null, find = '' } = {}) {
    const text = F.foldText(find).trim();
    const has = value => F.foldText(value).includes(text);
    const keep = trip => (show === 'thieu' ? trip.kind === 'thieu' : show === 'chua-gia' ? trip.unpriced : true);
    if (!show && !text) return groups.map(group => ({ ...group, whole: true }));
    return groups.map(group => {
      const trips = group.trips.filter(trip => keep(trip) && (!text || has(group.name) || has(trip.cont) || has(trip.ref)));
      return { ...group, trips, whole: !show && trips.length === group.trips.length };
    }).filter(group => group.trips.length || (!show && has(group.name)));
  }

  // Dòng Cộng: có khi đang thấy đủ dòng của khách (`whole`), từ hai dòng tiền trở lên và đã có số để cộng. Một chuyến thì chính dòng đó là tổng.
  const hasSum = group => group.whole && group.total !== null && (group.other !== 0n || (group.trips.length > 1 && group.trips.some(trip => trip.amount != null && !trip.debt)));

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
    NOT_IN_QUEUE: ['Không tìm thấy chuyến trong hàng chờ. Kiểm tra sổ trước khi nhập thêm', 'book'],
    FUTURE: ['Ngày chuyến sau hôm nay', 'machine'],
    NOT_IN_SOURCE: ['Không còn trong bản chụp booking mới nhất', 'machine'],
    SOURCE_INCOMPLETE: ['Dòng booking thiếu thông tin', 'sheet'],
  };
  // Máy giữ chuyến vì tên chủ hàng trên booking chưa gắn sổ web: chỗ sửa là trang Khách (gán tên vào sổ hoặc tạo sổ, KHACH-WEB-01),
  // không phải sổ báo cáo đoán theo tên (bỏ số đuôi), vì máy chỉ nhận đúng tên đã gán.
  const NAME_REASONS = new Set(['NO_BOOK', 'ROAD_NO_TAB']);

  function reasonOf(code) {
    const [text, who] = REASONS[code] ?? ['Chưa đọc được lý do', null];
    return { text, who, needsName: NAME_REASONS.has(code) };
  }

  // Chỗ xử lý một chuyến web chưa có: { to, book }. `khach`: tên chủ hàng chưa gắn sổ, gán ở trang Khách (quản lý). `viec`: đúng sổ ở Việc
  // cần làm (quản lý). `so`: mở sổ, nơi có hàng chờ và nút Duyệt mà ai cũng bấm được. null: máy tự làm hoặc không có việc.
  function actionOf(row) {
    const { who, needsName } = reasonOf(row.reason), book = row.machine_book ?? null;
    if (needsName) return { to: 'khach', book: null };
    if (!book) return null;
    if (who === 'person' && row.reason !== 'MONTH_LOCKED') return { to: 'viec', book, group: row.reason === 'NEEDS_REVIEW' ? 'checks' : 'new' };
    return who === 'person' || who === 'book' ? { to: 'so', book } : null;
  }
  // Lý do theo chuyến: rows của GET /api/v7/report/month/missing, ghép bằng container và ngày booking như hàm dựng danh sách ở máy chủ.
  const tripKey = trip => `${trip.cont}|${trip.date ?? ''}`;
  const reasonsByTrip = rows => new Map((rows ?? []).map(row => [tripKey(row), row]));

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

  const customerKey = item => `${item.book_id ?? ''}|${item.name ?? ''}|${item.owner ?? ''}`;

  return { MONTH, SHOWS, sheet, count, filter, hasSum, reasonOf, actionOf, reasonsByTrip, tripKey, months, shift, customerKey };
})();
if (typeof module !== 'undefined') module.exports = BaoCaoThangModel;
