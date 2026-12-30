/* Đối chiếu chuyến (DOI-CHIEU-01, trước là Báo cáo tháng): phần tính của trang (ARCH-03: file -ui.js chỉ vẽ). Từ GET /api/v7/report/month
 * ra hai câu trả lời: booking và web lệch nhau chuyến nào (`compare`), khách nào còn bao nhiêu chuyến chưa có giá (`unpriced`). */
const BaoCaoThangModel = (() => {
  'use strict';
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

  // Giá 0 đồng là đã có giá, NULL là chưa; chuyến chờ kiểm không tính là chưa giá.
  const noPrice = web => (web.unit_price_vnd ?? null) === null && (web.amount_vnd ?? null) === null && web.status !== 'pending_review';

  // Các chuyến web của một khách trong tháng, mỗi chuyến một phần tử có `unpriced`. `khac_ngay` là chuyến không nằm trong danh sách theo
  // ngày dù tính tiền vào tháng này: chuyến không ghi ngày thì ghép vào dòng booking cùng container, chuyến còn lại đếm riêng.
  function webTrips(item, month) {
    const rest = [...(item.khac_ngay ?? [])];
    const trips = item.rows.flatMap(row => {
      if (row.web_khong_ngay) {
        const at = rest.findIndex(other => !other.date && other.cont === row.cont);
        return { cont: row.cont, unpriced: at >= 0 && noPrice(rest.splice(at, 1)[0]) };   // không đọc được giá thì không nói là chưa có
      }
      return row.web?.date?.slice(0, 7) === month ? { cont: row.cont, unpriced: noPrice(row.web) } : [];
    });
    return [...trips, ...rest.map(other => ({ cont: other.cont, unpriced: noPrice(other) }))];
  }

  // Khách còn chuyến chưa có giá, nhiều chuyến trước, bằng nhau thì theo tên. `trips` là số chuyến web của khách trong tháng.
  function unpriced(customers, month) {
    const rows = (customers ?? []).map(item => {
      const trips = webTrips(item, month);
      return { name: nameOf(item), book: item.book_id ?? null, unpriced: trips.filter(trip => trip.unpriced).length, trips: trips.length };
    }).filter(row => row.unpriced).sort((a, b) => b.unpriced - a.unpriced || a.name.localeCompare(b.name, 'vi'));
    return { rows, trips: rows.reduce((n, row) => n + row.unpriced, 0) };
  }

  const byDate = (a, b) => (a.date ?? '9').localeCompare(b.date ?? '9') || a.cont.localeCompare(b.cont);
  // DOI-CHIEU-01: booking và web của tháng. Mỗi dòng máy chủ là một chuyến, đếm vào bên nào có nó; không nằm ở cả hai bên hoặc lệch ngày thì
  // thành một dòng của `rows`. Nên web − booking luôn bằng (booking không có + web không ghi ngày) − web chưa có, đọc được ngay từ danh sách.
  // `kind`: thieu · khong-booking · lech-ngay · khong-ngay (chuyến web không ghi ngày, không ghép được booking).
  // `outside` là chuyến không so được nên không nằm ở bên nào: future (booking chưa tới ngày), noSource (hàng nhập, bán cước: không có
  // booking), waiting (web có mà lượt so chưa ghép: vừa ghi, hoặc booking ghi sang tháng khác), early (booking trước khi khách có sổ).
  function compare(body) {
    const rows = [], outside = { future: 0, noSource: 0, waiting: 0, early: body.before_book ?? 0 };
    let booking = 0, web = 0;
    for (const item of body.customers ?? []) {
      for (const row of item.rows) {
        const base = { cont: row.cont, date: row.booking?.date ?? row.web?.date ?? row.date ?? null, name: nameOf(item, row.booking?.owner), owner: row.booking?.owner ?? null, book: item.book_id ?? null };
        const both = Boolean(row.web || row.web_khong_ngay);
        if (row.cho_ngay) outside.future += 1;
        else if (row.status === 'khop' || row.status === 'thieu') {
          booking += 1;
          if (both) web += 1;
          else rows.push({ ...base, kind: 'thieu' });
        } else if (row.status === 'lech_ngay') {   // vốn là một chuyến web, kể cả khi ngày web rơi ngoài khoảng máy chủ đọc lại
          booking += 1;
          web += 1;
          rows.push({ ...base, kind: 'lech-ngay', date: row.web?.date ?? row.date ?? null, bookingDate: row.booking?.date ?? null });
        } else if (row.status === 'khong_ngay') {
          web += 1;
          rows.push({ ...base, kind: 'khong-ngay' });
        } else if (!row.web) continue;   // chuyến web đã xóa hay đổi ngày sau lượt so
        else if (row.status === 'khong_booking') {
          web += 1;
          rows.push({ ...base, kind: 'khong-booking' });
        } else if (row.status === 'ngoai') outside.noSource += 1;
        else outside.waiting += 1;
      }
    }
    return { booking, web, rows: rows.sort(byDate), outside };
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

  const nameOf = (item, owner) => item.name || item.owner || owner || '—';

  return { MONTH, unpriced, compare, reasonOf, actionOf, reasonsByTrip, tripKey, months, shift };
})();
if (typeof module !== 'undefined') module.exports = BaoCaoThangModel;
