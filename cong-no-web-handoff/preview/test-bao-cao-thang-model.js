const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('./bao-cao-thang-model.js');

// DOI-CHIEU-01: dữ liệu giả cùng dạng GET /api/v7/report/month.
const MONTH = '2026-11';
const web = (date, amount, extra = {}) => ({ date, status: 'confirmed', debt_month: `${MONTH}-01`, unit_price_vnd: amount, other_fee_vnd: null, amount_vnd: amount, ...extra });
const row = (cont, status, extra = {}) => ({ cont, status, date: null, web: null, booking: { date: '2026-11-03', owner: 'CHU HANG GIA', ref: 'BKGIA1' }, ...extra });
const customer = (name, rows, extra = {}) => ({ name, owner: null, book_id: 1, charges_vnd: null, rows, ...extra });
const kinds = result => result.rows.map(r => [r.cont, r.kind, r.date]);

test('booking và web: đếm từng bên, chuyến không nằm ở cả hai bên hoặc lệch ngày thành một dòng, theo ngày', () => {
  const rows = [
    row('A1', 'khop', { web: web('2026-11-03', '5') }), row('A2', 'khop', { web_khong_ngay: true }),
    row('A3', 'thieu', { web: web('2026-11-04', '5') }),   // ghi sau lượt so, máy chủ đã ghép
    row('A4', 'thieu'), row('A5', 'khop'),                 // A5: chuyến web bị xóa sau lượt so
    row('A6', 'khong_booking', { booking: undefined, date: '2026-11-02', web: web('2026-11-02', '5') }),
    row('A7', 'lech_ngay', { booking: { date: '2026-11-01', owner: 'CHU HANG GIA', ref: 'BK7' }, date: '2026-11-20', web: web('2026-11-20', '5') }),
    row('A8', 'khong_ngay', { booking: undefined }),
  ];
  const result = M.compare({ month: MONTH, customers: [customer('An', rows)] });
  assert.deepEqual([result.booking, result.web], [6, 6]);
  assert.deepEqual(kinds(result), [['A6', 'khong-booking', '2026-11-02'], ['A4', 'thieu', '2026-11-03'], ['A5', 'thieu', '2026-11-03'], ['A7', 'lech-ngay', '2026-11-20'], ['A8', 'khong-ngay', null]]);
  assert.equal(result.rows[3].bookingDate, '2026-11-01');
  const n = kind => result.rows.filter(r => r.kind === kind).length;
  assert.equal(result.web - result.booking, n('khong-booking') + n('khong-ngay') - n('thieu'), 'chênh lệch hai số đọc được từ danh sách');
});

test('bằng số mà vẫn lệch: thiếu một chuyến, thừa một chuyến thì vẫn thấy hai dòng', () => {
  const result = M.compare({ customers: [customer('An', [row('A1', 'thieu'), row('A2', 'khong_booking', { booking: undefined, web: web('2026-11-02', '5') })])] });
  assert.deepEqual([result.booking, result.web, result.rows.length], [1, 1, 2]);
});

test('chuyến không so được đứng ngoài hai số, đếm riêng từng loại', () => {
  const rows = [row('A1', 'thieu', { cho_ngay: true }), row('A2', 'ngoai', { booking: undefined, web: web('2026-11-02', '5') }), row('A3', 'chi_web', { booking: undefined, web: web('2026-11-02', '5') }),
    row('A4', 'khong_booking', { booking: undefined, date: '2026-11-09' })];   // A4: chuyến web đã xóa sau lượt so
  assert.deepEqual(M.compare({ customers: [customer('An', rows)], before_book: 4 }), { booking: 0, web: 0, rows: [], outside: { future: 1, noSource: 1, waiting: 1, early: 4 } });
  assert.deepEqual(M.compare({}), { booking: 0, web: 0, rows: [], outside: { future: 0, noSource: 0, waiting: 0, early: 0 } });
});

test('dòng lệch ghi tên khách; chưa có sổ thì tên chủ hàng trên booking', () => {
  const result = M.compare({ customers: [customer('An', [row('A1', 'thieu')]), customer(null, [row('A2', 'thieu')], { book_id: null, owner: 'CHU HANG X' })] });
  assert.deepEqual(result.rows.map(r => [r.name, r.owner, r.book]), [['An', 'CHU HANG GIA', 1], ['CHU HANG X', 'CHU HANG GIA', null]]);
});

test('chưa giá theo khách: nhiều chuyến trước; 0 đồng là đã có giá, chờ kiểm và chuyến web chưa có không tính', () => {
  const rows = [row('A1', 'khop', { web: web('2026-11-01', null) }), row('A2', 'khop', { web: web('2026-11-02', '0') }),
    row('A3', 'khop', { web: web('2026-11-03', null, { status: 'pending_review' }) }), row('A4', 'thieu'), row('A5', 'khop', { web: web('2026-10-31', null) })];
  const two = [row('B1', 'khop', { web: web('2026-11-01', null) }), row('B2', 'khop', { web: web('2026-11-01', null) })];
  const result = M.unpriced([customer('Đông', rows), customer('An', rows, { book_id: 2 }), customer('Yên', two, { book_id: 3 }), customer('Ba', [row('C1', 'khop', { web: web('2026-11-01', '5') })], { book_id: 4 })], MONTH);
  assert.equal(result.trips, 4);
  assert.deepEqual(result.rows, [{ name: 'Yên', book: 3, unpriced: 2, trips: 2 }, { name: 'An', book: 2, unpriced: 1, trips: 3 }, { name: 'Đông', book: 1, unpriced: 1, trips: 3 }]);
  assert.deepEqual(M.unpriced(undefined, MONTH), { rows: [], trips: 0 });
});

test('chưa giá: chuyến không ghi ngày và chuyến ngày tháng khác tính tiền tháng này cũng đếm, không đếm hai lần', () => {
  const other = (cont, date, amount) => ({ cont, date, status: 'confirmed', unit_price_vnd: amount, other_fee_vnd: null, amount_vnd: amount });
  const khac_ngay = [other('A3', '2026-10-28', null), other('A1', null, null), other('A4', null, '7')];
  const rows = [row('A1', 'khop', { web_khong_ngay: true }), row('A9', 'khop', { web_khong_ngay: true })];
  assert.deepEqual(M.unpriced([customer('A', rows, { khac_ngay })], MONTH).rows, [{ name: 'A', book: 1, unpriced: 2, trips: 4 }], 'A9 không đọc được giá thì không nói là chưa có');
  assert.equal(khac_ngay.length, 3, 'không sửa dữ liệu máy chủ gửi');
});

test('tháng chọn được từ tháng đầu tới tháng hiện tại, qua năm', () => {
  assert.deepEqual(M.months('2025-12', '2026-02'), ['2026-02', '2026-01', '2025-12']);
  assert.deepEqual(M.months(null, '2026-11'), ['2026-11']);
  assert.equal(M.shift('2026-01', -1), '2025-12');
  assert.equal(M.shift('2025-12', 1), '2026-01');
});

test('lý do máy chưa đưa chuyến booking vào web: câu nghiệp vụ và ai phải làm (BAO-CAO-THANG-02)', () => {
  // WEB-CHINH-01: không ca nào của chuyến còn chờ Sheet sổ nợ ghi; container dùng lại theo số dòng booking (DU-CHUYEN-01).
  assert.deepEqual([M.reasonOf('CONTAINER_REUSED_OR_CHANGED').who, M.reasonOf('ROAD_EARLY').who], ['book', 'book']);
  assert.match(M.reasonOf('CONTAINER_REUSED_OR_CHANGED').text, /booking không có thêm dòng[\s\S]*nhập tay trong sổ/);
  assert.match(M.reasonOf('NO_BOOK').text, /chưa gắn sổ web/);
  assert.equal(M.reasonOf('COMMODITY_MISMATCH').who, 'person');
  // WEB-CHINH-01: chuyến bộ không chờ Sheet nữa; người gán tên chủ hàng hoặc chọn sổ trên web.
  for (const code of ['ROAD_NO_TAB', 'ROAD_TAB_FAR', 'ROAD_AMBIGUOUS_TAB']) {
    assert.equal(M.reasonOf(code).who, 'person');
    assert.doesNotMatch(M.reasonOf(code).text, /sửa Sheet|chờ tab/);
  }
  assert.match(M.reasonOf('ROAD_TAB_FAR').text, /chọn sổ ở Sổ khách hoặc Việc cần làm/);
  assert.equal(M.reasonOf('NEXT_RUN').who, 'machine');
  assert.deepEqual(M.reasonOf('UNKNOWN'), { text: 'Chưa đọc được lý do', who: null, needsName: false }, 'mã lạ không đoán');
});

test('chỗ xử lý một chuyến web chưa có: gán tên, Việc cần làm, mở sổ, hoặc không có việc của người', () => {
  const at = (reason, machine_book = 7) => M.actionOf({ reason, machine_book });
  assert.deepEqual(at('NO_BOOK', null), { to: 'khach', book: null });
  assert.deepEqual(at('ROAD_NO_TAB', 7), { to: 'khach', book: null }, 'máy chỉ nhận đúng tên đã gán, sổ đoán theo tên không có chuyến đó');
  assert.deepEqual(at('NEEDS_REVIEW'), { to: 'viec', book: 7, group: 'checks' });
  assert.deepEqual(at('COMMODITY_MISMATCH'), { to: 'viec', book: 7, group: 'new' });
  assert.deepEqual(at('MONTH_LOCKED'), { to: 'so', book: 7 }, 'nút Duyệt nằm ở hàng chờ của sổ, ai cũng bấm được');
  assert.deepEqual(at('CONTAINER_REUSED_OR_CHANGED'), { to: 'so', book: 7 });
  assert.deepEqual(at('NOT_IN_QUEUE'), { to: 'so', book: 7 });
  assert.match(M.reasonOf('NOT_IN_QUEUE').text, /hàng chờ/);
  assert.doesNotMatch(M.reasonOf('NOT_IN_QUEUE').text, /ngày khác|đã có chuyến/);
  for (const code of ['NEXT_RUN', 'FUTURE', 'UNKNOWN']) assert.equal(at(code), null);
  assert.equal(at('MONTH_LOCKED', null), null);
});

test('lý do ghép theo container và ngày booking: cùng container khác ngày là chuyến khác', () => {
  const reasons = M.reasonsByTrip([{ cont: 'GIAU1', date: '2026-11-03', reason: 'NO_BOOK' }, { cont: 'GIAU1', date: '2026-11-20', reason: 'NEXT_RUN' }]);
  assert.equal(reasons.get(M.tripKey({ cont: 'GIAU1', date: '2026-11-20' })).reason, 'NEXT_RUN');
  assert.equal(reasons.get(M.tripKey({ cont: 'GIAU1', date: '2026-11-05' })), undefined);
  assert.equal(M.reasonsByTrip(null).size, 0);
});
