const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('./bao-cao-thang-model.js');

// BAO-CAO-THANG-04: dữ liệu giả cùng dạng GET /api/v7/report/month.
const MONTH = '2026-11';
const web = (date, amount, extra = {}) => ({ date, status: 'confirmed', debt_month: `${MONTH}-01`, unit_price_vnd: amount, other_fee_vnd: null, amount_vnd: amount, ...extra });
const row = (cont, status, extra = {}) => ({ cont, status, date: null, web: null, booking: { date: '2026-11-03', owner: 'CHU HANG GIA', ref: 'BKGIA1' }, ...extra });
const customer = (name, rows, extra = {}) => ({ name, owner: null, book_id: 1, charges_vnd: null, rows, ...extra });
const one = rows => M.sheet([customer('A', rows)], MONTH)[0];

test('khách theo tên, STT đánh số khách; chuyến theo ngày, kể cả chuyến web chưa có', () => {
  const groups = M.sheet([
    customer('Đông', [row('GIAU3', 'khop', { web: web('2026-11-05', '5') })], { book_id: 3 }),
    customer('An', [row('GIAU2', 'khop', { web: web('2026-11-09', '2') }), row('GIAU1', 'thieu'), row('GIAU4', 'khop', { web: web('2026-11-01', '1') })], { book_id: 2 }),
  ], MONTH);
  assert.deepEqual(groups.map(g => [g.stt, g.name, g.trips.map(t => [t.cont, t.date])]), [
    [1, 'An', [['GIAU4', '2026-11-01'], ['GIAU1', '2026-11-03'], ['GIAU2', '2026-11-09']]], [2, 'Đông', [['GIAU3', '2026-11-05']]]]);
});

test('loại dòng: web chưa có, web không ghi ngày, chuyến web; chưa tới ngày và ngoài tháng thì không lên tờ', () => {
  const group = one([row('A1', 'thieu'), row('A2', 'khop'), row('A3', 'khop', { web_khong_ngay: true }), row('A4', 'chi_web', { booking: undefined, web: web('2026-11-20', '7') }),
    row('A5', 'thieu', { cho_ngay: true }), row('A6', 'khop', { web: web('2026-10-31', '9') }), row('A7', 'khong_booking', { booking: null })]);
  assert.deepEqual(group.trips.map(t => [t.cont, t.kind]), [['A1', 'thieu'], ['A2', 'thieu'], ['A3', 'khong-ngay'], ['A4', 'web']],
    'chuyến web xóa sau lượt so (khớp, không còn web) cũng là web chưa có');
  assert.equal(group.trips[2].amount, undefined, 'không bịa tiền cho chuyến không ngày');
});

test('chưa giá: NULL là chưa, 0 đồng là đã có giá, chờ kiểm không đếm là chưa giá', () => {
  const group = one([row('A1', 'khop', { web: web('2026-11-01', null) }), row('A2', 'khop', { web: web('2026-11-02', '0') }),
    row('A3', 'khop', { web: web('2026-11-03', null, { status: 'pending_review' }) }), row('A4', 'khop', { web: web('2026-11-04', '5') })]);
  assert.deepEqual(group.trips.map(t => t.unpriced), [true, false, false, false]);
  assert.equal(group.unpriced, 1);
  assert.equal(group.trips[2].review, true);
});

test('Cộng bằng đúng các dòng phía trên: tiền chuyến cộng Khoản khác ra Phát sinh; chuyến nợ tháng khác không cộng', () => {
  const rows = [row('A1', 'khop', { web: web('2026-11-01', '100') }), row('A2', 'khop', { web: web('2026-11-02', '200') }),
    row('A3', 'khop', { web: web('2026-11-03', '900', { debt_month: '2026-10-01' }) }), row('A4', 'thieu')];
  const [group] = M.sheet([customer('A', rows, { charges_vnd: '324' })], MONTH);
  assert.deepEqual([group.counted, group.other, group.total], [300n, 24n, 324n]);
  assert.equal(group.trips.find(t => t.cont === 'A3').debt, '2026-10');
  assert.equal(M.hasSum(M.filter([group])[0]), true);
  const big = M.sheet([customer('A', rows.slice(0, 1).map(r => ({ ...r, web: web('2026-11-01', '9007199254740993') })), { charges_vnd: '9007199254740994' })], MONTH)[0];
  assert.equal(big.other, 1n, 'cộng bằng số nguyên lớn, không qua số thực');
});

test('chuyến không ghi ngày và chuyến ngày tháng khác hiện thành dòng có giá, không lẫn vào "VAT, phí lẻ, khoản khác"', () => {
  const other = (cont, date, amount, extra = {}) => ({ cont, date, status: 'confirmed', unit_price_vnd: amount, other_fee_vnd: null, amount_vnd: amount, ...extra });
  const rows = [row('A1', 'khop', { web_khong_ngay: true, booking: { date: '2026-11-07', ref: 'BK7' } }), row('A2', 'khop', { web: web('2026-11-02', '200') }), row('A9', 'khop', { web_khong_ngay: true })];
  const khac_ngay = [other('A3', '2026-10-28', '50'), other('A1', null, '100'), other('A4', null, null), other('A9', null, '70', { debt_month: '2026-12-01' })];
  const [group] = M.sheet([customer('A', rows, { charges_vnd: '358', khac_ngay })], MONTH);
  assert.deepEqual(group.trips.map(t => [t.cont, t.date, t.ref, t.kind, t.amount ?? null]), [
    ['A3', '2026-10-28', null, 'web', '50'], ['A2', '2026-11-02', 'BKGIA1', 'web', '200'], ['A9', '2026-11-03', 'BKGIA1', 'web', '70'],
    ['A1', '2026-11-07', 'BK7', 'web', '100'], ['A4', null, null, 'web', null]], 'không ngày thì lấy ngày của booking; không có booking thì ở cuối');
  assert.deepEqual([group.counted, group.other, group.total, group.unpriced], [350n, 8n, 358n, 1], 'dòng chênh chỉ còn phần không phải chuyến');
  assert.equal(group.trips[2].debt, '2026-12', 'không ngày mà tính nợ tháng sau: có giá, không cộng ở tháng này');
  assert.equal(khac_ngay.length, 4, 'không sửa dữ liệu máy chủ gửi');
});

test('khách một chuyến, khách chưa giá nào, chủ hàng chưa có sổ thì không có dòng Cộng', () => {
  const sum = (rows, extra) => M.hasSum(M.filter(M.sheet([customer('A', rows, extra)], MONTH))[0]);
  const trip = (cont, amount) => row(cont, 'khop', { web: web('2026-11-02', amount) });
  assert.equal(sum([trip('A1', '5')], { charges_vnd: '5' }), false);
  assert.equal(sum([trip('A1', '5')], { charges_vnd: '6' }), true, 'có khoản khác thì phải cho thấy tổng');
  assert.equal(sum([trip('A1', null), trip('A2', null)], { charges_vnd: '0' }), false);
  assert.equal(sum([row('A1', 'thieu'), row('A2', 'thieu')], { book_id: null, name: null, owner: 'X' }), false);
  assert.equal(M.sheet([customer(null, [row('A1', 'thieu')], { book_id: null, owner: 'CHU HANG X' })], MONTH)[0].name, 'CHU HANG X');
});

test('khách có tiền trong tháng mà không có chuyến thì vẫn hiện; không tiền không chuyến thì thôi', () => {
  const groups = M.sheet([customer('A', [], { charges_vnd: '50' }), customer('B', [], { charges_vnd: '0', book_id: 2 }), customer('C', [], { book_id: null })], MONTH);
  assert.deepEqual(groups.map(g => [g.name, g.other]), [['A', 50n]]);
});

test('đếm và lọc: khách còn lại giữ STT; tìm theo tên không dấu, số container, số booking', () => {
  const groups = M.sheet([
    customer('Hòa Bình', [row('GIAU1', 'khop', { web: web('2026-11-01', '1') }), row('GIAU2', 'thieu'), row('GIAU3', 'khop', { web: web('2026-11-09', null), booking: { date: '2026-11-09', ref: 'BKRIENG' } })], { charges_vnd: '1' }),
    customer('Đông Á', [row('GIAU4', 'khop', { web: web('2026-11-02', '1') })], { book_id: 2 }), customer('Chỉ tiền', [], { book_id: 3, charges_vnd: '9' })], MONTH);
  assert.deepEqual(M.count(groups), { customers: 3, trips: 4, thieu: 1, 'chua-gia': 1 });
  const view = opts => M.filter(groups, opts).map(g => [g.stt, g.name, g.trips.map(t => t.cont.at(-1)).join('')]);
  assert.deepEqual(view({ show: 'thieu' }), [[3, 'Hòa Bình', '2']]);
  assert.deepEqual(view({ show: 'chua-gia' }), [[3, 'Hòa Bình', '3']]);
  assert.deepEqual(view({ find: 'hoa binh' }), [[3, 'Hòa Bình', '123']]);
  assert.deepEqual(view({ find: 'dong a' }), [[2, 'Đông Á', '4']]);
  assert.deepEqual(view({ find: 'bkrieng' }), [[3, 'Hòa Bình', '3']]);
  assert.deepEqual(view({ find: 'chi tien' }), [[1, 'Chỉ tiền', '']]);
  assert.deepEqual(view({ find: 'giau4', show: 'thieu' }), []);
  assert.equal(M.hasSum(M.filter(groups, { find: 'giau1' })[0]), false, 'đang thấy một phần chuyến thì không ghi Cộng');
  assert.equal(M.hasSum(M.filter(groups, { find: 'hoa binh' })[0]), true);
  assert.equal(M.filter(groups).length, 3);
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
