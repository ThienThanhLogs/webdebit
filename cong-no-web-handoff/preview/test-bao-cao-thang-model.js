const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('./bao-cao-thang-model.js');

// BAO-CAO-THANG-01: dữ liệu giả cùng dạng GET /api/v7/report/month.
const customer = (name, extra = {}) => ({ name, owner: null, book_id: 1, families: ['BIEN'], booking: 3, sheet: 3, web: 3, thieu: 0,
  khong_booking: 0, lech_ngay: 0, khong_ngay: 0, chep: 0, ngoai: 0, chi_web: 0, web_thieu: 0, issues: 0, ...extra });

test('chữ trạng thái theo nghiệp vụ, tháng đang chạy nói nhẹ hơn', () => {
  assert.deepEqual(M.statusOf({ status: 'khop', web: { date: '2026-10-03' } }), { text: 'Khớp', tone: 'ok' });
  assert.deepEqual(M.statusOf({ status: 'khop', web: null }), { text: 'Web chưa có', tone: 'warn' });
  const web = { date: '2026-10-29', source: 'web' };
  assert.deepEqual(M.statusOf({ status: 'thieu', web }), { text: 'Sheet chưa ghi', tone: 'bad' });
  assert.deepEqual(M.statusOf({ status: 'thieu', web }, true), { text: 'Chưa lên Sheet', tone: 'warn' });
  // BAO-CAO-THANG-02: web chưa có thì nói rõ, kể cả tháng đang chạy
  assert.deepEqual(M.statusOf({ status: 'thieu' }), { text: 'Sheet chưa ghi, web chưa có', tone: 'bad' });
  assert.deepEqual(M.statusOf({ status: 'thieu', web: null }, true), { text: 'Chưa lên Sheet, web chưa có', tone: 'bad' });
  assert.equal(M.statusOf({ status: 'lech_ngay', date: '2026-10-10', booking: { date: '2026-10-25' } }).text, 'Lệch ngày 15 ngày');
  assert.equal(M.statusOf({ status: 'chep' }).tone, 'muted');
  assert.equal(M.statusOf({ status: 'chi_web', web: { date: '2026-10-15' } }).text, 'Chỉ có trên web');
});

test('chip cần xem: chỉ loại có số, theo thứ tự đụng tiền', () => {
  const item = customer('A', { thieu: 2, web_thieu: 1, thieu_web: 1, chep: 11, issues: 3 });
  assert.deepEqual(M.chips(item).map(chip => chip.text), ['Sheet chưa ghi 2', 'Web chưa có 2', 'Chép 0đ 11'],
    'web chưa có gồm dòng Sheet và chuyến booking Sheet chưa ghi');
  assert.equal(M.chips(item, true)[0].text, 'Chưa lên Sheet 2');
  assert.deepEqual(M.chips(customer('B')), []);
});

test('lọc khách lệch và biển/bộ', () => {
  const list = [customer('A', { issues: 2 }), customer('B', { families: ['BO'] }), customer('C', { families: ['BIEN', 'BO'], issues: 1 })];
  assert.deepEqual(M.filter(list, { show: 'lech' }).map(item => item.name), ['A', 'C']);
  assert.deepEqual(M.filter(list, { family: 'BO' }).map(item => item.name), ['B', 'C']);
  assert.deepEqual(M.filter(list).map(item => item.name), ['A', 'B', 'C']);
  assert.equal(M.familyText(['BIEN', 'BO']), 'Biển, Bộ');
  assert.equal(M.familyText([]), '—');
});

test('bảng tổng: null là chưa có số, không thành 0', () => {
  const rows = M.summaryRows({ BIEN: { booking: 262, sheet: 260, web: 255, thieu: 2, web_chua: 7, web_thieu: 5 },
    BO: { booking: 201, sheet: 201, web: 201, thieu: 0, web_chua: 0, web_thieu: 0 }, ALL: { booking: 463, sheet: 461, web: 456, thieu: 2, web_chua: 7, web_thieu: 5 } });
  assert.deepEqual(rows.map(row => row.values), [[262, 201, 463], [260, 201, 461], [255, 201, 456], [2, 0, 2], [7, 0, 7], [5, 0, 5]]);
  assert.deepEqual(rows.filter(row => row.list).map(row => row.label), ['Booking có, web chưa có'], 'chỉ hàng web chưa có mở được danh sách');
  assert.deepEqual(M.summaryRows({ ALL: { booking: null, web: 4 } })[0].values, [null, null, null]);
  assert.equal(M.summaryRows({}, true)[3].label, 'Booking có, chưa lên Sheet');
});

test('chỉ so booking với web (đã thôi Sheet sổ nợ, R2): không chữ nào nói về Sheet', () => {
  const web = { date: '2026-12-03', source: 'web' };
  assert.deepEqual(M.statusOf({ status: 'khop', web }, false, true), { text: 'Khớp booking', tone: 'ok' });
  assert.deepEqual(M.statusOf({ status: 'khop' }, false, true), { text: 'Web chưa có', tone: 'warn' }, 'chuyến web xóa sau lượt so');
  assert.deepEqual(M.statusOf({ status: 'thieu' }, true, true), { text: 'Web chưa có', tone: 'bad' });
  assert.deepEqual(M.statusOf({ status: 'thieu', web }, true, true), { text: 'Khớp booking', tone: 'ok' }, 'web vừa ghi sau lượt so');
  assert.equal(M.statusOf({ status: 'khong_ngay' }, false, true).text, 'Web không ghi ngày');
  assert.deepEqual(M.statusOf({ status: 'chi_web', web }, false, true), { text: 'Web mới ghi, chờ lượt so', tone: 'muted' });
  assert.equal(M.statusOf({ status: 'lech_ngay', date: '2026-12-20', booking: { date: '2026-12-05' } }, false, true).text, 'Lệch ngày 15 ngày');
  assert.deepEqual(M.chips(customer('A', { web_chua: 2, khong_booking: 1, chi_web: 3, thieu: 2 }), true, true).map(chip => chip.text),
    ['Web chưa có 2', 'Booking không có 1', 'Chờ lượt so 3']);
  const rows = M.summaryRows({ ALL: { booking: 470, web: 468, web_chua: 2, sheet: null } }, true, true);
  assert.deepEqual(rows.map(row => row.label), ['Booking có', 'Web đã ghi', 'Booking có, web chưa có']);
  assert.deepEqual(rows[2].values, [null, null, 2]);
  assert.equal(rows[2].list, true, 'hàng web chưa có vẫn mở được danh sách');
  for (const row of rows) assert.doesNotMatch(row.label, /Sheet/);
});

// BC-01 (audit 17/12/2026, P2): chuyến chưa tới ngày máy tự ghi, không báo đỏ; số chênh gốc giữ nguyên.
test('chuyến booking chưa tới ngày: ghi chờ ngày nào, không là web chưa có; chuyến cần xem lên đầu', () => {
  const wait = { status: 'thieu', web: null, cho_ngay: true, booking: { date: '2026-12-19' } };
  assert.deepEqual(M.statusOf(wait, true, true), { text: 'Chờ ngày 19/12', tone: 'muted' });
  assert.deepEqual(M.chips(customer('A', { web_chua: 3, cho_ngay: 1, rows: [wait] }), true, true), [{ text: 'Web chưa có 2', tone: 'bad' }, { text: 'Chờ ngày 19/12', tone: 'muted' }]);
  const two = { web_chua: 2, cho_ngay: 2, rows: [wait, { ...wait, booking: { date: '2026-12-20' } }] };
  assert.deepEqual(M.chips(customer('B', two), true, true).map(chip => chip.text), ['Chờ tới ngày · 2']);
  const totals = { BIEN: { web_chua: 1, cho_ngay: 1 }, BO: { web_chua: 2, cho_ngay: 0 }, ALL: { web_chua: 3, cho_ngay: 1 } };
  const rows = M.summaryRows(totals, true, true);
  assert.deepEqual(rows.slice(2).map(row => [row.label, row.values]), [['Booking có, web chưa có', [1, 2, 3]], ['Chờ tới ngày', [1, 0, 1]]]);
  assert.deepEqual(rows[2].quiet, [true, false, false], 'ô chỉ còn chuyến chờ thì không tô đỏ');
  assert.equal(M.summaryRows({ ALL: { web_chua: 3, cho_ngay: 0 } }, true, true).length, 3, 'không có chuyến chờ thì không thêm hàng');

  const web = { date: '2026-12-05', amount_vnd: '5', status: 'confirmed' };
  const trips = [{ cont: 'a', status: 'khop', web }, { cont: 'b', status: 'khop', web: { ...web, amount_vnd: null } }, { ...wait, cont: 'c' },
    { cont: 'd', status: 'lech_ngay', web, date: '2026-12-09', booking: { date: '2026-12-05' } }, { cont: 'e', status: 'thieu', web: null }];
  assert.deepEqual(M.tripOrder(trips).map(row => row.cont), ['d', 'e', 'a', 'b', 'c']);
  assert.deepEqual(M.tripOrder(trips, 'chua-gia').map(row => row.cont), ['b', 'a', 'c', 'd', 'e']);
});

// BC-02, BC-03 (audit 17/12/2026): khớp booking khác với đã tính tiền; chờ lượt so là việc của máy, có bộ lọc riêng.
const priced = (status, amount_vnd, extra = {}) => ({ family: 'BIEN', status: 'khop', web: { status, amount_vnd, debt_month: '2026-12-01' }, ...extra });
const many = (n, make) => Array.from({ length: n }, make);

test('đếm cont đã tính, chưa giá, chờ kiểm, tính nợ tháng khác; thiếu số thì không đoán', () => {
  const item = { rows: [...many(6, () => priced('confirmed', '1000')), ...many(12, () => priced('confirmed', null)), { family: 'BIEN', status: 'thieu', web: null }] };
  assert.deepEqual(M.pricing(item, '2026-12'), { total: 18, done: 6, noPrice: 12, review: 0, other: 0 });
  assert.equal(M.pricingText(M.pricing(item, '2026-12')), 'Đã tính 6/18 · 12 chưa giá');
  const mixed = { rows: [priced('pending_review', null), priced('confirmed', '5', { web: { status: 'confirmed', amount_vnd: '5', debt_month: '2026-11-01' } }),
    priced('confirmed', '0', { family: 'BO' })] };
  assert.deepEqual(M.pricing(mixed, '2026-12'), { total: 3, done: 1, noPrice: 0, review: 1, other: 1 }, 'giá 0 đồng là đã tính, NULL là chưa');
  assert.deepEqual(M.pricing(mixed, '2026-12', 'BO'), { total: 1, done: 1, noPrice: 0, review: 0, other: 0 });
  assert.equal(M.pricingText(M.pricing(mixed, '2026-12')), 'Đã tính 1/3 · 1 chờ kiểm · 1 tính tháng khác', 'các phần cộng lại đủ 3');
  assert.equal(M.pricingText(M.pricing(mixed, '2026-12', 'BO')), '', 'đủ giá thì không ghi gì');
  assert.equal(M.pricing({ rows: [{ status: 'khop', web: { date: '2026-12-01' } }] }, '2026-12'), null, 'máy chủ chưa trả giá');
  assert.equal(M.pricingText(null), '');
  assert.equal(M.pricingSum([item, mixed], '2026-12').noPrice, 12);
});

test('lọc khách chờ lượt so, khách còn cont chưa tính tiền; kết hợp biển/bộ theo đúng loại của chuyến', () => {
  const late = (family = 'BIEN') => priced('confirmed', '1', { status: 'chi_web', family });
  const list = [customer('A', { chi_web: 1, rows: [late(), priced('confirmed', null)] }),
    customer('B', { chi_web: 2, families: ['BIEN', 'BO'], rows: [late('BO'), late('BO')] }), customer('C', { rows: [priced('confirmed', '1')] })];
  const opts = { month: '2026-12' };
  assert.deepEqual(M.showCount(list, 'lech', opts), { customers: 0, trips: 0 }, 'chờ lượt so không thành việc người phải xem');
  assert.deepEqual(M.showCount(list, 'cho-so', opts), { customers: 2, trips: 3 });
  assert.deepEqual(M.showCount(list, 'cho-so', { ...opts, family: 'BIEN' }), { customers: 1, trips: 1 });
  assert.deepEqual(M.filter(list, { ...opts, show: 'cho-so', family: 'BO' }).map(item => item.name), ['B']);
  assert.deepEqual(M.filter(list, { ...opts, show: 'chua-gia' }).map(item => item.name), ['A']);
  const rows = M.summaryRows({ ALL: { booking: 5, web: 5, web_chua: 0 } }, true, true, { customers: list, month: '2026-12' });
  assert.deepEqual(rows.at(-1), { key: 'chua_gia', label: 'Web đã ghi, chưa tính tiền', values: [1, 0, 1], flag: true, show: 'chua-gia' });
});

test('ô Tổng hơn Biển cộng Bộ thì đếm được chuyến ngoài biển, bộ (BC-01)', () => {
  assert.equal(M.outsideFamilies({ BIEN: { web: 236 }, BO: { web: 19 }, ALL: { web: 255 } }), 0);
  assert.equal(M.outsideFamilies({ BIEN: { web: 4 }, BO: { web: 2 }, ALL: { web: 7 } }), 1);
  assert.equal(M.outsideFamilies({ ALL: { web: 7 } }), 0, 'chưa có số thì không kết luận');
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
  assert.equal(M.reasonOf('NO_BOOK').who, 'person');
  assert.equal(M.reasonOf('COMMODITY_MISMATCH').who, 'person');
  // WEB-CHINH-01: chuyến bộ không chờ Sheet nữa; người gán tên chủ hàng hoặc chọn sổ trên web.
  for (const code of ['ROAD_NO_TAB', 'ROAD_TAB_FAR', 'ROAD_AMBIGUOUS_TAB']) {
    assert.equal(M.reasonOf(code).who, 'person');
    assert.doesNotMatch(M.reasonOf(code).text, /sửa Sheet|chờ tab/);
  }
  assert.match(M.reasonOf('ROAD_NO_TAB').text, /thẻ Khách/);
  assert.match(M.reasonOf('ROAD_TAB_FAR').text, /chọn sổ ở Sổ khách hoặc Việc cần làm/);
  assert.equal(M.reasonOf('NEXT_RUN').whoText, 'Máy tự làm');
  assert.deepEqual(M.reasonOf('UNKNOWN'), { text: 'Chưa đọc được lý do', who: null, whoText: '—', needsName: false }, 'mã lạ không đoán');
});

test('tên chủ hàng máy giữ vì chưa gắn sổ: chỉ NO_BOOK và ROAD_NO_TAB, ghép theo container và ngày booking, không trùng', () => {
  assert.equal(M.reasonOf('NO_BOOK').needsName, true);
  assert.equal(M.reasonOf('ROAD_NO_TAB').needsName, true);
  assert.equal(M.reasonOf('ROAD_TAB_FAR').needsName, false, 'chọn sổ, không phải gán tên');
  assert.equal(M.reasonOf('XYZ').needsName, false);
  const trip = (cont, date, web = null) => ({ cont, web, booking: { date, owner: 'X' } });
  const item = { rows: [trip('GIAU1', '2026-12-02'), trip('GIAU2', '2026-12-02'), trip('GIAU3', '2026-12-03'),
    trip('GIAU4', '2026-12-02', { date: '2026-12-02' }), { cont: 'GIAU5', web: null }, trip('GIAU6', '2026-12-05')] };
  const missing = [
    { cont: 'GIAU1', date: '2026-12-02', owner: 'CHU HANG 425', reason: 'NO_BOOK' },
    { cont: 'GIAU2', date: '2026-12-02', owner: 'CHU HANG 425', reason: 'ROAD_NO_TAB' },
    { cont: 'GIAU3', date: '2026-12-01', owner: 'KHAC NGAY', reason: 'NO_BOOK' },   // cùng cont khác ngày booking: chuyến khác
    { cont: 'GIAU4', date: '2026-12-02', owner: 'DA CO WEB', reason: 'NO_BOOK' },   // web vừa ghi sau lượt so
    { cont: 'GIAU5', date: null, owner: 'KHONG BOOKING', reason: 'NO_BOOK' },
    { cont: 'GIAU6', date: '2026-12-05', owner: 'LUOT TOI', reason: 'NEXT_RUN' },
  ];
  assert.deepEqual(M.unnamedOwners(item, missing), ['CHU HANG 425']);
  assert.deepEqual(M.unnamedOwners(item, null), []);
  assert.deepEqual(M.unnamedOwners({}, missing), []);
});
