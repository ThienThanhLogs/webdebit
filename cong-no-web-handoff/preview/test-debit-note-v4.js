/* DEBIT-NOTE-03: mẫu debit note v4 (docs/debit-note-v4/SPEC.md) — số của dữ liệu mẫu, chia trang, 6 phép kiểm, dựng từ sổ V7. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const model = require('./so-khach-v7-model.js');
const v4 = require('./debit-note-v4.js');
const chu = require('./debit-note-v4-chu.js');

const ROOT = path.join(__dirname, '..', '..');
const config = require('./debit-note-config-thu.js');
const sample = name => JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'debit-note-v4', 'data', `${name}.json`), 'utf8'));
const KEYS = { lump_sum: 'LUMP_SUM', storage: 'STORAGE', generator_electricity: 'GENSET', overstay: 'OVERSTAY', hc_fee: 'HC_FEE' };
const blocks = doc => v4.checks(doc).filter(item => item.level === 'block');

test('Dữ liệu mẫu ra đúng mục "expected": số container, tổng từng cột, Total, Outstanding, cột hiện', () => {
  for (const name of ['sample-14', 'sample-30', 'sample-8-an-cot']) {
    const data = sample(name), doc = v4.fromSample(data, config), want = data.expected;
    assert.equal(doc.total.count, want.container_count, name);
    for (const [key, value] of Object.entries(want.column_totals)) assert.equal(doc.total.cells[KEYS[key]] ?? 0n, BigInt(value), `${name} ${key}`);
    assert.equal(doc.total.amount, BigInt(want.total_amount), name);
    assert.equal(doc.account.thisNote, BigInt(want.this_debit_note), name);
    assert.equal(doc.account.outstanding, BigInt(want.outstanding_balance), name);
    if (want.visible_fee_columns) assert.deepEqual(doc.columns.map(column => column.code), want.visible_fee_columns.map(key => KEYS[key]), name);
    assert.deepEqual(blocks(doc), [], name);
  }
});

test('Định dạng: phẩy ngăn nghìn, 0 là "–", số âm trong ngoặc, ngày "04 Nov 2026", bỏ dấu tiếng Việt, tách tên Hán', () => {
  assert.equal(v4.money(1070000000n), '1,070,000,000');
  assert.equal(v4.money(0n), '–');
  assert.equal(v4.money(-6594000000n), '(6,594,000,000)');
  assert.equal(v4.money(null), '');
  assert.equal(v4.dateText('2026-11-04'), '04 Nov 2026');
  assert.equal(v4.periodText('2026-11'), 'Nov 2026');
  assert.equal(v4.latin('Công ty Đồng Tháp'), 'Cong ty Dong Thap');
  assert.deepEqual(v4.splitName('SAMPLE 样本'), { en: 'SAMPLE', zh: '样本' });
});

test('Chia trang (SPEC mục 6): Total luôn kèm ít nhất 3 dòng; 16 → 1, 17 → 14 + 3, 30 → 20 + 10, 60 → 20 + 23 + 17', () => {
  // Sức chứa một hàng chữ đo trên trang mẫu: đơn 16, đầu 20, giữa 23, cuối 17.
  const cap = { single: 16, first: 20, middle: 23, last: 17 };
  const split = count => v4.paginate(Array.from({ length: count }, (_, index) => index), (kind, rows) => rows.length <= cap[kind])
    .map(page => `${page.kind}:${page.rows.length}`).join(' + ');
  assert.equal(split(16), 'single:16');
  assert.equal(split(17), 'first:14 + last:3');
  assert.equal(split(30), 'first:20 + last:10');
  assert.equal(split(60), 'first:20 + middle:23 + last:17');
  assert.equal(split(1), 'single:1');
  // Dòng nào cũng không vừa (chữ quá dài) vẫn ra trang, không lặp mãi.
  assert.equal(v4.paginate([1, 2], () => false).map(page => page.rows.length).join('+'), '1+1');
});

test('Sáu phép kiểm (SPEC mục 7) chặn từng ca cố tình sai, câu báo nêu phép và các con số', () => {
  const fresh = () => v4.fromSample(sample('sample-14'), config);
  const cases = [
    [1, doc => { doc.rows[2].amount += 1n; }, /Phép 1: dòng 3 HTHU2611210: Amount 75,000,001 ≠ 70,000,000 \+ – \+ – \+ 5,000,000 \+ – = 75,000,000\./],
    [2, doc => { doc.total.amount += 1000n; }, /Phép 2: Total Amount 1,070,001,000 ≠ tổng Amount các dòng 1,070,000,000\./],
    [3, doc => { doc.total.cells.STORAGE = 0n; }, /Phép 3: tổng cột STORAGE in – ≠ cộng các dòng 5,000,000\./],
    [4, doc => { doc.total.count = 15; }, /Phép 4: có 14 dòng container nhưng dòng Total ghi 15 containers\./],
    [5, doc => { doc.account.thisNote = 1n; }, /Phép 5: This debit note 1 ≠ Total Amount 1,070,000,000\./],
    [6, doc => { doc.account.outstanding += 1n; }, /Phép 6: Opening 25,406,128,759 \+ This debit note 1,070,000,000 − Payments 6,594,000,000 ≠ Outstanding 19,882,128,760\./],
  ];
  for (const [rule, tamper, message] of cases) {
    const doc = fresh();
    tamper(doc);
    const found = blocks(doc);
    assert.ok(found.some(item => item.rule === rule && message.test(item.text)), `phép ${rule}: ${found.map(item => item.text).join(' | ')}`);
  }
  // Phí nằm ở cột bị ẩn cũng là sai phép 1 (in ra không cộng được).
  const hidden = v4.fromSample(sample('sample-8-an-cot'), config);
  hidden.rows[0].cells.HC_FEE = 1000n;
  assert.ok(blocks(hidden).some(item => item.rule === 1 && /cột không hiện \(HC_FEE\)/.test(item.text)));
});

// Sổ V7 (bản GET) có cột phụ phí riêng Điện, Neo; loại khác rơi vào Khác; tháng có điều chỉnh 1.000.000.
function ledger() {
  const trip = (id, extra) => ({ id, month: '2026-11-01', status: 'confirmed', deleted: false, carrier: 'IAL', shipper: 'Công ty Ánh', origin: 'TIEN GIANG',
    destination: 'QINGDAO', is_missing_price: false, is_fee_only: false, fee_lines: [], ...extra });
  return {
    trips: [
      trip(1, { container: 'TGHU1111111', event_date: '2026-11-09', unit_price_vnd: '70000000', amount_vnd: '75000000', fee_lines: [{ fee_type_id: 1, amount_vnd: '5000000' }] }),
      trip(2, { container: 'TGHU2222222', event_date: '2026-11-02', unit_price_vnd: '80000000', amount_vnd: '82000000',
        fee_lines: [{ fee_type_id: 4, amount_vnd: '1500000' }, { fee_type_id: 5, amount_vnd: '500000' }] }),
      trip(3, { container: 'TGHU3333333', event_date: '2026-11-03', status: 'pending_review', unit_price_vnd: '1', amount_vnd: '1' }),
      trip(4, { container: '', event_date: '2026-11-20', unit_price_vnd: null, amount_vnd: '300000', is_fee_only: true, fee_lines: [{ fee_type_id: 3, amount_vnd: '300000' }] }),
      trip(5, { container: 'TGHU5555555', month: '2026-10-01', event_date: '2026-10-30', unit_price_vnd: '9', amount_vnd: '9' }),
    ],
    legacy_rows: [{ kind: 'trip', month: '2026-11-01', editable: false, source_total_vnd: '60000000', fee_lines: [],
      display: { container: 'ABCU1234560', carrier: 'SITC', shipper: 'B', date: '2026-11-02', from: 'Dak Lak', to: 'Nansha', unit_price: '60000000' } }],
    months: [{ month: '2026-11-01', prior_months_vnd: '1000000000', charges_vnd: '218300000', received_vnd: '500000000', end_of_month_vnd: '718300000' }],
    receipts: [{ date: '2026-11-04', voided_by_event: null }, { date: '2026-11-15', voided_by_event: 9 }],
    outgoing_offsets: [{ date: '2026-11-10', voided_by_event: null }],
  };
}
const feeTypes = [{ id: 1, name: 'Neo' }, { id: 2, name: 'Điện' }, { id: 3, name: 'Khác' }, { id: 4, name: 'Phụ phí ban đầu' }, { id: 5, name: 'Health cert' }];
const build = (data = ledger()) => v4.fromLedger(data, '2026-11', { model, feeTypes, feeColumnIds: [2, 1], config,
  form: { number: 'HTH-2611-001', issueDate: '', customer: { nameEn: 'SAMPLE', nameZh: '样本' } } });

const SEVEN = ['Storage 早装产生费用', 'Trucking 拼柜', 'Generator / electricity fee 发电机/电费', 'Overstay 押车', 'HC fee 卫生证',
  'Cancellation fee 取消订柜费', 'AMD fee 改单费'];
test('Từ sổ V7: bảy cột phí luôn in (DEBIT-NOTE-04), phí vào đúng cột theo loại, xếp theo ngày rồi số container, phí lẻ cuối bảng', () => {
  const doc = build();
  assert.deepEqual(doc.columns.map(column => `${column.en} ${column.cn}`), ['Unit price 单价', ...SEVEN, 'Other fees 其他费用']);
  assert.deepEqual(doc.rows.map(row => [row.no, row.container, row.date]), [[1, 'ABCU1234560', '2026-11-02'], [2, 'TGHU2222222', '2026-11-02'],
    [3, 'TGHU1111111', '2026-11-09'], [null, '', '2026-11-20']]);
  // Health cert vào HC fee dù sổ không chọn làm cột riêng; Phụ phí ban đầu không thuộc bảy loại → Other fees.
  assert.deepEqual(doc.rows[1].cells, { LUMP_SUM: 80000000n, OTHER: 1500000n, HC_FEE: 500000n });
  assert.equal(doc.rows[1].shipper, 'Cong ty Anh');   // không in tiếng Việt
  assert.deepEqual([doc.rows[1].place.text, doc.rows[1].pod.text], ['Tien Giang', 'Qingdao']);
  assert.deepEqual(doc.rows[3].cells, { LUMP_SUM: null, OTHER: 300000n });
  assert.equal(doc.total.count, 3);
  assert.equal(doc.total.amount, 217300000n);
  assert.deepEqual(doc.total.cells, { LUMP_SUM: 210000000n, STORAGE: 0n, TRUCKING: 0n, GENSET: 0n, OVERSTAY: 5000000n, HC_FEE: 500000n,
    CANCELLATION: 0n, AMENDMENT: 0n, OTHER: 1800000n });
  // Cột cả tháng bằng 0 in "–" ở mọi dòng và ở Total.
  assert.equal(v4.money(v4.cellValue(doc.rows[0], 'STORAGE')), '–');
  assert.deepEqual(blocks(doc), []);
  assert.ok(v4.checks(doc).some(item => item.level === 'info' && /1 chuyến đang CHỜ KIỂM/.test(item.text)));
  // Other fees chỉ in khi có số; cột riêng ngoài bảy loại (Bảo hiểm) in khi có số, đứng trước Other fees.
  const plain = ledger();
  plain.trips.forEach(trip => { trip.fee_lines = trip.fee_lines.filter(line => line.fee_type_id === 1); });
  plain.trips[3].is_fee_only = false; plain.trips[3].container = 'TGHU4444444'; plain.trips[3].unit_price_vnd = '300000';
  const insured = { ...ledger() };
  insured.trips[0].fee_lines.push({ fee_type_id: 6, amount_vnd: '100000' });
  insured.trips[0].amount_vnd = '75100000';
  const types = [...feeTypes, { id: 6, name: 'Bảo hiểm' }];
  const codes = data => v4.fromLedger(data, '2026-11', { model, feeTypes: types, feeColumnIds: [6, 1], config, form: {} }).columns.map(column => column.code);
  assert.deepEqual(codes(plain), ['LUMP_SUM', 'STORAGE', 'TRUCKING', 'GENSET', 'OVERSTAY', 'HC_FEE', 'CANCELLATION', 'AMENDMENT']);
  assert.deepEqual(codes(insured), ['LUMP_SUM', 'STORAGE', 'TRUCKING', 'GENSET', 'OVERSTAY', 'HC_FEE', 'CANCELLATION', 'AMENDMENT', 'INSURANCE', 'OTHER']);
});

test('Bảy cột phí vừa A4 ngang: cột phí co theo số, tiêu đề xuống dòng, chữ thu nhỏ đều khi cần; chứng từ ít cột in như cũ', () => {
  const width = layout => layout.no + layout.container + layout.line + layout.date + layout.place + layout.pod + layout.amount
    + layout.fees.reduce((a, b) => a + b, 0);
  const doc = build();
  const layout = v4.columnLayout(doc);
  assert.ok(layout.compact && width(layout) + layout.shipperMin <= 1034, `bảng rộng ${width(layout)} + Shipper ${layout.shipperMin} > 1034`);
  assert.ok(layout.fees.every((fee, index) => fee <= doc.columns[index].width), layout.fees.join(','));
  assert.ok(layout.fees[0] >= 70, String(layout.fees[0]));   // Unit price đủ cho số Total in đậm
  const html = v4.pageHtml(doc, 'single', doc.rows);
  assert.match(html, /font-weight: 700">Generator \/ electricity fee</);   // tiêu đề phí được xuống dòng
  // Tên Trung dài và nhiều chữ: chữ bảng thu nhỏ đều (không dưới 80%) hoặc tên Trung xuống dòng; vẫn vừa bề ngang.
  const data = ledger();
  data.trips.forEach(trip => Object.assign(trip, { origin: 'Kim Cuong Tb', destination: 'Mong Cai', shipper: 'Cong ty Thu Nghiem Rat Dai Ten' }));
  const cn = v4.fromLedger(data, '2026-11', { model, feeTypes, feeColumnIds: [], config: { ...config, show_place_cn: true }, form: {} });
  const tight = v4.columnLayout(cn);
  assert.ok(tight.zoom >= 0.8 && width(tight) + tight.shipperMin <= 1034, JSON.stringify(tight));
  const page = v4.pageHtml(cn, 'single', cn.rows);
  if (tight.zoom < 1) assert.match(page, new RegExp(`data-blk="TABLE"[^>]*font-size: ${12 * tight.zoom}px`));
  if (tight.stack) assert.match(page, /<span style="display: block">Kim Cuong Tb<\/span><span style="display: block">同奈省壮奔县<\/span>/);
  // Mẫu ít cột (sample-14: 5 cột) vẫn như cũ: bề rộng cấu hình, cỡ chữ 12px, tiêu đề một dòng.
  // Excel v4 cũng có đủ bảy cột, cột trống cả tháng in "–" ở dòng Total.
  const sheet = readSheet(unzip(require('./debit-note-v4-xlsx.js').xlsx(doc))['xl/worksheets/sheet1.xml']);
  for (const column of doc.columns.slice(1, 8)) assert.ok(sheet.find(`${column.en}\n${column.cn}`), column.code);
  const few = v4.fromSample(sample('sample-14'), config);
  const plain = v4.columnLayout(few);
  assert.deepEqual([plain.fees, plain.zoom, plain.compact], [few.columns.map(column => column.width), 1, false]);
  assert.doesNotMatch(v4.pageHtml(few, 'single', few.rows), /font-weight: 700">Unit price</);
});

test('ACCOUNT STATUS từ months[] của máy chủ: Opening = nợ trước tháng; Adjustments = phát sinh sổ − chứng từ, dòng riêng (DEBIT-NOTE-05); Payments = thu + cấn trừ; Outstanding = cuối tháng', () => {
  const doc = build();
  assert.deepEqual(doc.account, { opening: 1000000000n, openingDate: '2026-11-01', thisNote: 217300000n, adjustments: 1000000n, payments: 500000000n,
    paymentsDate: '2026-11-10', outstanding: 718300000n });
  assert.deepEqual(blocks(doc), [], 'phép 6: Opening + This debit note + Adjustments − Payments = Outstanding');
  const skewed = build();
  skewed.account.outstanding += 1n;
  assert.ok(blocks(skewed).some(item => item.rule === 6 && /\+ This debit note 217,300,000 \+ Adjustments 1,000,000 − Payments 500,000,000 ≠ Outstanding 718,300,001\./.test(item.text)));
  assert.ok(!v4.checks(doc).some(item => /điều chỉnh/.test(item.text)), 'không còn câu "đã tính vào Payments received"');
  // Bản in và Excel: dòng Adjustments nằm giữa This debit note và Payments received, số dương; Payments là tiền thu thật.
  const html = v4.pageHtml(doc, 'single', doc.rows, 1, 1);
  assert.match(html, /This debit note · 本期账单<\/span>.*Adjustments · 本期调整<\/span><span><\/span><span[^>]*>1,000,000<\/span>.*Payments received · 本期已收款/);
  const sheet = readSheet(unzip(require('./debit-note-v4-xlsx.js').xlsx(doc))['xl/worksheets/sheet1.xml']);
  const opening = rowOf(sheet.find('Opening balance · 期初余额')), amountCol = sheet.find('Amount\n金额').replace(/\d+/, '');
  assert.deepEqual([1, 2, 3].map(k => rowOf(sheet.find(['This debit note · 本期账单', 'Adjustments · 本期调整', 'Payments received · 本期已收款'][k - 1]))), [opening + 1, opening + 2, opening + 3]);
  assert.deepEqual([0, 1, 2, 3, 4].map(k => sheet.text(`${amountCol}${opening + k}`)), ['1000000000', '217300000', '1000000', '-500000000', '718300000']);
  // Tháng không có chênh: không in dòng Adjustments.
  const even = ledger();
  Object.assign(even.months[0], { charges_vnd: '217300000', end_of_month_vnd: '717300000' });
  const plain = build(even);
  assert.equal(plain.account.adjustments, 0n);
  assert.deepEqual(blocks(plain), []);
  assert.doesNotMatch(v4.pageHtml(plain, 'single', plain.rows, 1, 1), /Adjustments/);
  assert.ok(!readSheet(unzip(require('./debit-note-v4-xlsx.js').xlsx(plain))['xl/worksheets/sheet1.xml']).find('Adjustments · 本期调整'));
  // Máy chủ trả số cuối tháng không khớp: phép 6 chặn.
  const data = ledger();
  data.months[0].end_of_month_vnd = '718300001';
  assert.ok(blocks(build(data)).some(item => item.rule === 6));
  // Thành tiền của sổ khác đơn giá + phí: phép 1 chặn; thiếu giá: chặn, không coi là 0.
  const off = ledger();
  off.trips[0].amount_vnd = '76000000';
  assert.ok(blocks(build(off)).some(item => item.rule === 1 && /TGHU1111111: Amount 76,000,000/.test(item.text)));
  // Bảng có gì xuất nấy (12/11/2026): chuyến chưa có giá không chặn; Unit price và Amount trống (không in 0), phí vẫn in,
  // Total cộng mọi ô đang in.
  const missing = ledger();
  Object.assign(missing.trips[0], { is_missing_price: true, unit_price_vnd: null });
  const blank = build(missing);
  assert.deepEqual(blocks(blank), []);
  const row = blank.rows.find(item => item.container === 'TGHU1111111');
  assert.equal(row.amount, null);
  assert.equal(v4.cellValue(row, 'LUMP_SUM'), null);
  assert.equal(v4.cellValue(row, 'OVERSTAY'), 5000000n);
  assert.equal(blank.total.amount, 217300000n - 75000000n + 5000000n);
  assert.equal(blank.total.amount, Object.values(blank.total.cells).reduce((a, b) => a + b, 0n));
  assert.match(v4.pageHtml(blank, 'single', blank.rows), /TGHU1111111/);
  // Không có số tháng của máy chủ: ô ACCOUNT STATUS trống, không chặn.
  const noMonth = build({ ...ledger(), months: [] });
  assert.deepEqual(blocks(noMonth), []);
  assert.equal(noMonth.account.opening, null);
  // Không còn cảnh báo nơi/cảng ngoài danh mục hay số container sai.
  const odd = ledger();
  Object.assign(odd.trips[0], { container: 'XXXX', origin: 'NOI LA' });
  assert.deepEqual(v4.checks(build(odd)).filter(item => item.level === 'warn'), []);
});

test('Điều chỉnh cả tháng lên bảng như dòng phí lẻ (DEBIT-NOTE-06): Additional charge kèm ghi chú bỏ dấu, cột Other fees, cộng vào Total; ACCOUNT STATUS hết chênh', () => {
  // Fixture: phát sinh tháng của sổ 218,300,000 = bảng 217,300,000 + điều chỉnh cả tháng 1,500,000 − 500,000.
  const data = ledger();
  data.adjustments = [
    { id: 11, month: '2026-11-01', trip_id: null, legacy_row_id: null, amount_vnd: '1500000', note: 'phí nâng hạ' },
    { id: 12, month: '2026-11-01', trip_id: null, legacy_row_id: null, amount_vnd: '-500000', note: null },
    { id: 13, month: '2026-10-01', trip_id: null, legacy_row_id: null, amount_vnd: '7000000', note: null },   // tháng khác
    { id: 14, month: '2026-11-01', trip_id: null, legacy_row_id: 1, amount_vnd: '2000000', note: null },     // sửa dòng sổ gốc, đã ở trong dòng
    { id: 15, month: '2026-11-01', trip_id: 1, legacy_row_id: null, amount_vnd: '3000000', note: null },     // điều chỉnh một chuyến
  ];
  const doc = build(data);
  const extras = doc.rows.filter(row => row.feeOnly);
  // Sau dòng phí lẻ có ngày; không ngày, không số thứ tự, không đếm vào số container.
  assert.deepEqual(extras.map(row => [row.no, row.date, row.cells, row.amount]), [
    [null, '2026-11-20', { LUMP_SUM: null, OTHER: 300000n }, 300000n],
    [null, null, { LUMP_SUM: null, OTHER: 1500000n }, 1500000n],
    [null, null, { LUMP_SUM: null, OTHER: -500000n }, -500000n],
  ]);
  // Ghi chú của điều chỉnh in sau nhãn, bỏ dấu; không ghi chú (và chuyến chỉ có phí) giữ nhãn chung.
  const labels = ['Additional charge · 附加费用', 'Additional charge · 附加费用 · phi nang ha', 'Additional charge · 附加费用'];
  assert.deepEqual(extras.map(v4.extraLabel), labels);
  assert.equal(doc.total.count, 3);
  assert.equal(doc.total.amount, 218300000n);
  assert.equal(doc.total.cells.OTHER, 2800000n);
  assert.equal(doc.account.thisNote, 218300000n);
  assert.equal(doc.account.adjustments, 0n);
  assert.deepEqual(blocks(doc), []);
  // Bản in: dòng như phí lẻ kèm ghi chú, không tiếng Việt có dấu; không còn dòng Adjustments ở ACCOUNT STATUS.
  const html = v4.pageHtml(doc, 'single', doc.rows, 1, 1);
  assert.equal(html.match(/Additional charge · 附加费用/g).length, 3);
  assert.match(html, />Additional charge · 附加费用 · phi nang ha</);
  assert.match(html, /\(500,000\)/);
  assert.doesNotMatch(html, /Adjustments|nâng/);
  // Mọi dòng không container có nền nhạt (người dùng 03/12/2026), dòng container không có.
  const rowBg = [...html.matchAll(/<div data-row style="([^"]*)">/g)].map(match => /background: #F2F5F8/.test(match[1]));
  assert.deepEqual(rowBg, doc.rows.map(row => row.feeOnly));
  // Excel: cùng các dòng, Total cộng điều chỉnh.
  const sheet = readSheet(unzip(require('./debit-note-v4-xlsx.js').xlsx(doc))['xl/worksheets/sheet1.xml']);
  assert.deepEqual([...sheet.cells.values()].filter(cell => cell.text.startsWith('Additional charge')).map(cell => cell.text), labels);
  // Excel: ô của dòng không container dùng kiểu có nền F2F5F8, ô dòng container không.
  const files = unzip(require('./debit-note-v4-xlsx.js').xlsx(doc));
  const fills = [...files['xl/styles.xml'].matchAll(/<fill>([\s\S]*?)<\/fill>/g)].map(match => /F2F5F8/.test(match[1]));
  const xfFill = [...files['xl/styles.xml'].split('<cellXfs')[1].matchAll(/<xf [^>]*fillId="(\d+)"/g)].map(match => fills[Number(match[1])]);
  const styleOf = ref => Number(new RegExp(`<c r="${ref}" s="(\\d+)"`).exec(files['xl/worksheets/sheet1.xml'])[1]);
  const extraRef = sheet.find(labels[1]), containerRef = sheet.find('TGHU1111111');
  for (const col of ['A', 'B', 'E', 'P']) assert.equal(xfFill[styleOf(col + rowOf(extraRef))], true, `ô ${col} dòng điều chỉnh`);
  assert.equal(xfFill[styleOf('A' + rowOf(containerRef))], false);
  assert.ok(sheet.find('-500000') && sheet.find('218300000'));
  assert.ok(!sheet.find('Adjustments · 本期调整'));
  // VAT 8% trên cả dòng: dòng điều chỉnh chịu VAT như dòng phí lẻ.
  const vat = v4.fromLedger(data, '2026-11', { model, feeTypes, feeColumnIds: [2, 1], config, form: { vat: 'row' } });
  assert.deepEqual(vat.rows.filter(row => row.feeOnly).map(row => [row.cells.VAT, row.amount]), [[24000n, 324000n], [120000n, 1620000n], [-40000n, -540000n]]);
  assert.deepEqual(blocks(vat), []);
});

test('HTML trang: đủ 4 khối ở trang đơn, ô trống in [Tên trường] trừ MST, điện thoại (DEBIT-NOTE-09), không cột B/L, dòng cuối trang không kẻ, Total chữ navy', () => {
  const doc = build();
  const html = v4.pageHtml(doc, 'single', doc.rows, 1, 1);
  for (const block of ['LH', 'INFO', 'TABLE', 'BOTTOM']) assert.match(html, new RegExp(`data-blk="${block}"`));
  for (const label of ['[Issue date]', '[Customer legal name &amp; address]', '[Beneficiary]', '[Bank]', '[Account no.]', '[SWIFT code]'])
    assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /Tax ID|Tel 电话|\[Phone\]/);
  assert.doesNotMatch(html, /B\/L no\./);
  assert.doesNotMatch(html, /Attn|\[Contact\]/);   // bỏ dòng Attn 联系人 (12/11/2026)
  assert.match(html, /Total, 3 containers<span style="font-weight: 400"> · 合计<\/span>/);
  assert.match(html, /color: #14304F">217,300,000<\/span><\/div><\/div>/);
  const rows = html.match(/<div data-row [^>]*>/g);
  assert.equal(rows.length, 4);
  assert.ok(rows.slice(0, -1).every(row => row.includes('border-bottom: 1px solid #B8C0CB')) && !rows.at(-1).includes('border-bottom'));
  assert.match(html, /Payments received · 本期已收款<\/span><span>10 Nov 2026<\/span><span style="text-align: right; padding-left: 0; margin-right: -0.333em">\(500,000,000\)/);
  assert.match(html, /Page 1 of 1/);
  assert.doesNotMatch(html, /[À-ỹ]/u);   // không chữ tiếng Việt có dấu
  // Trang đầu: không Total, không khối thanh toán, chân trang "Continued"; trang giữa: đầu trang rút gọn.
  const first = v4.pageHtml(doc, 'first', doc.rows.slice(0, 2), 1, 2);
  assert.doesNotMatch(first, /data-total|data-blk="BOTTOM"/);
  assert.match(first, /Continued on next page · 续下页<\/span><span>Page 1 of 2/);
  // Tiêu đề mọi trang: DEBIT-tên sổ-tháng, gạch nối liền (27/11/2026; dữ liệu mẫu không có tên sổ nên lấy tên khách).
  const middle = v4.pageHtml(doc, 'middle', doc.rows.slice(2, 3), 2, 3);
  assert.match(middle, /<div data-title style="font-size: 16px;[^>]*><span[^>]*>DEBIT-<\/span><span[^>]*>SAMPLE<\/span><span[^>]*>-NOV<\/span><\/div>/);
  assert.match(middle, /Debit Note No\. 账单号 HTH-2611-001 · Bill to 客户 SAMPLE 样本 · Billing Period 账单期间 Nov 2026 · Currency 币种 VND/);
});

// Đọc lại zip "stored": kiểm chữ ký, CRC, lấy nội dung từng file.
function unzip(bytes) {
  const zlib = require('node:zlib');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  let at = view.getUint32(end + 16, true);
  const files = {};
  for (let index = 0; index < view.getUint16(end + 10, true); index++) {
    const size = view.getUint32(at + 20, true), nameLength = view.getUint16(at + 28, true), local = view.getUint32(at + 42, true);
    const name = Buffer.from(bytes.subarray(at + 46, at + 46 + nameLength)).toString('utf8');
    const start = local + 30 + view.getUint16(local + 26, true);
    const data = Buffer.from(bytes.subarray(start, start + size));
    assert.equal(zlib.crc32(data), view.getUint32(at + 16, true), name);
    files[name] = data.toString('utf8');
    at += 46 + nameLength;
  }
  return files;
}

// Đọc sheet: ô → chữ (gộp mọi đoạn <t>) hoặc số, có chữ đậm không; vùng gộp; bề rộng cột; tìm ô theo chữ.
function readSheet(xmlText) {
  const cells = new Map();
  for (const match of xmlText.matchAll(/<c r="([A-Z]+\d+)" s="\d+"(?: t="inlineStr")?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const [, ref, inner = ''] = match;
    const texts = [...inner.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(item => item[1]);
    const value = /<v>([^<]*)<\/v>/.exec(inner)?.[1];
    cells.set(ref, { text: texts.length ? texts.join('') : value ?? '', bold: /<b\/>/.test(inner) });
  }
  const merges = [...xmlText.matchAll(/<mergeCell ref="([^"]+)"\/>/g)].map(item => item[1]);
  const widths = [...xmlText.matchAll(/<col min="\d+" max="\d+" width="([\d.]+)"/g)].map(item => Number(item[1]));
  const find = text => [...cells].find(([, item]) => item.text === text)?.[0];
  return { cells, merges, widths, find, text: ref => cells.get(ref)?.text };
}
const rowOf = ref => Number(ref.replace(/[A-Z]+/, ''));

test('Excel v4 theo thiết kế: đầu trang, hai khối cạnh nhau, bảng không gộp ô, Total và ACCOUNT STATUS thẳng cột Amount, chỉ Times New Roman', () => {
  const xlsx = require('./debit-note-v4-xlsx.js');
  const doc = v4.fromSample(sample('sample-8-an-cot'), config);
  const files = unzip(xlsx.xlsx(doc));
  assert.deepEqual(Object.keys(files).sort(), ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
  const xmlText = files['xl/worksheets/sheet1.xml'], sheet = readSheet(xmlText);
  // 12 cột: No. … POD, Unit price, Storage, Generator, Overstay, Amount (không HC fee, không B/L).
  assert.equal(sheet.widths.length, 12);
  assert.equal(sheet.text('A3'), 'DEMO LOGISTICS CO.,LTD');
  // Tiêu đề "DEBIT-tên sổ-tháng": ô lùi trái đủ chỗ cho chữ, tên công ty vẫn chiếm phần trái của hàng 3.
  const titleRef = [...sheet.cells.keys()].find(ref => ref !== 'A3' && rowOf(ref) === 3 && sheet.text(ref));
  assert.equal(sheet.text(titleRef), 'DEBIT-SAMPLE-NOV');
  const titleCol = titleRef.replace(/\d+/, ''), beforeTitle = String.fromCharCode(titleCol.charCodeAt(0) - 1);
  for (const range of [`A3:${beforeTitle}3`, `${titleCol}3:L3`, 'A4:L4']) assert.ok(sheet.merges.includes(range), range);
  assert.deepEqual(['A7', 'A8', 'C7', 'C8'].map(sheet.text), ['BILL TO', '客户', 'SAMPLE 样本', '[Customer legal name &amp; address]']);
  assert.ok(![...sheet.cells.keys()].some(ref => /Attn|Contact/.test(sheet.text(ref) ?? '')), 'không còn dòng Attn 联系人');
  assert.ok(sheet.cells.get('C7').bold);
  // DOCUMENT đếm cột từ mép phải: giá trị ở cột cuối (Amount), nhãn ngay bên trái (DEBIT-NOTE-09).
  assert.equal(sheet.text('L7'), 'HTH-2611-001');
  const col = text => sheet.find(text).replace(/\d+/, '');
  assert.equal(sheet.text(`${col('DOCUMENT')}8`), '单据信息');
  assert.ok('G' <= col('DOCUMENT') && col('DOCUMENT') < col('Debit Note No. 账单号') && col('Debit Note No. 账单号') < 'L');
  // Bảng: tiếng Anh đậm + tiếng Trung thường trong cùng ô; dữ liệu là số và ngày thật; trong bảng không gộp ô.
  const header = rowOf(sheet.find('Amount\n金额'));
  assert.deepEqual(['A', 'B', 'H', 'I', 'J', 'K', 'L'].map(col => sheet.text(`${col}${header}`)), ['No.\n序号', 'Container no.\n柜号', 'Unit price\n单价', 'Storage\n早装产生费用',
    'Generator / electricity fee\n发电机/电费', 'Overstay\n押车', 'Amount\n金额']);
  assert.match(xmlText, /<r><rPr><b\/><sz val="9"\/>[^<]*<color [^>]*\/><rFont [^>]*\/><\/rPr><t xml:space="preserve">Storage<\/t><\/r><r><rPr><sz val="9"\/>/);
  const first = header + 1, total = header + 9;
  assert.deepEqual(['A', 'B', 'H', 'I', 'L'].map(col => sheet.text(`${col}${first}`)), ['1', 'HTHU2611078', '70000000', '2500000', '72500000']);
  assert.equal(sheet.text(`E${first}`), String((Date.UTC(2026, 10, 2) - Date.UTC(1899, 11, 30)) / 86400000));
  assert.ok(sheet.merges.every(range => range.match(/\d+/g).map(Number).every(row => row < header || row >= total)), sheet.merges.join(' '));
  assert.equal(sheet.text(`A${total}`), 'Total, 8 containers · 合计');
  assert.deepEqual(['H', 'L'].map(col => sheet.text(`${col}${total}`)), ['570000000', '585000000']);
  // ACCOUNT STATUS: số ở cột Amount (L); PAYMENT bên trái cùng hàng; chân trang.
  const opening = rowOf(sheet.find('Opening balance · 期初余额'));
  assert.deepEqual([0, 1, 2, 3].map(k => sheet.text(`L${opening + k}`)), ['25406128759', '585000000', '-6594000000', '19397128759']);
  assert.equal(rowOf(sheet.find('PAYMENT')), opening);
  for (const label of ['INFORMATION', '付款信息', 'ACCOUNT STATUS', 'For reference only', '[Beneficiary]', '[Bank]', '[Account no.]', '[SWIFT code]', '[Issue date]',
    'Debit Note HTH-2611-001 · Billing queries 账单查询: billing@example.test']) assert.ok(sheet.find(label), label);
  // Kiểu: chỉ Times New Roman, nền tiêu đề #E6EBF2; in A4 ngang vừa bề ngang, lặp hàng tiêu đề bảng.
  assert.deepEqual([...new Set([...files['xl/styles.xml'].matchAll(/<name val="([^"]+)"/g)].map(item => item[1]))], ['Times New Roman']);
  assert.match(files['xl/styles.xml'], /FFE6EBF2/);
  assert.match(xmlText, /<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"\/>/);
  assert.ok(files['xl/workbook.xml'].includes(`'Debit Note'!$${header}:$${header}`));
  assert.doesNotMatch(xmlText, /HC fee/);
  // Tên file "Debit-<tên sổ>-<tháng>": chữ Hán bỏ; tên sổ thật có dấu thì bỏ dấu, khoảng trắng thành "-".
  assert.equal(xlsx.baseName(doc), 'Debit-SAMPLE-Nov');
  const booked = v4.fromSample({ ...sample('sample-8-an-cot'), document: { ...sample('sample-8-an-cot').document, billing_period: 'Jan 2027' } }, config);
  assert.equal(xlsx.baseName({ ...booked, book: v4.latin('Hth419 Đức') }), 'Debit-Hth419-Duc-Jan');
});

test('MST, điện thoại, email của công ty đứng tên (DEBIT-NOTE-09): có thì in, trống thì bỏ cả nhãn ở bản in và Excel, không in [Tax ID]', () => {
  const xlsx = require('./debit-note-v4-xlsx.js');
  const lines = company => {
    const doc = v4.fromSample(sample('sample-8-an-cot'), { ...config, company: { name: 'DEMO CO', address: '1 Demo Street', ...company } });
    const sheet = readSheet(unzip(xlsx.xlsx(doc))['xl/worksheets/sheet1.xml']), html = v4.pageHtml(doc, 'single', doc.rows, 1, 1);
    const foot = [...sheet.cells.values()].map(item => item.text).find(text => text.startsWith('Debit Note HTH'));
    assert.ok(html.includes(`>${sheet.text('A4')}<`) && html.includes(`<span>${foot}</span>`), 'bản in và Excel cùng chữ');
    return [sheet.text('A4'), foot];
  };
  assert.deepEqual(lines({ tax_id: '0000000009', tel: '028 000 000', email: 'a@example.test' }),
    ['1 Demo Street · Tax ID 税号: 0000000009 · Tel 电话: 028 000 000 · Email 邮箱: a@example.test', 'Debit Note HTH-2611-001 · Billing queries 账单查询: a@example.test']);
  assert.deepEqual(lines({ tax_id: null, tel: ' ', email: 'a@example.test' }), ['1 Demo Street · Email 邮箱: a@example.test', 'Debit Note HTH-2611-001 · Billing queries 账单查询: a@example.test']);
  assert.deepEqual(lines({ tax_id: '0000000009' }), ['1 Demo Street · Tax ID 税号: 0000000009', 'Debit Note HTH-2611-001']);
  assert.deepEqual(lines({}), ['1 Demo Street', 'Debit Note HTH-2611-001']);
  assert.equal(lines({ address: '' })[0], '[Company address]');   // địa chỉ vẫn nhắc
});

test('Excel v4 của sổ thật (bảy cột phí, DEBIT-NOTE-09): tiêu đề phí xuống hai dòng và hàng tiêu đề đủ cao, DOCUMENT sát cột Amount, chữ dài không bị cắt', () => {
  const xlsx = require('./debit-note-v4-xlsx.js');
  const bank = 'NGAN HANG THU MAU - CHI NHANH THANH PHO GIA', full = accountStatus => v4.fromLedger(ledger(), '2026-11', { model, feeTypes, feeColumnIds: [2, 1],
    config: { ...config, payment: { ...config.payment, bank } }, form: { number: 'HTH-2611-001', issueDate: '2026-11-30', customer: { nameEn: 'SAMPLE' }, accountStatus } });
  for (const accountStatus of [false, true]) {
    const doc = full(accountStatus), xmlText = unzip(xlsx.xlsx(doc))['xl/worksheets/sheet1.xml'], sheet = readSheet(xmlText);
    const header = rowOf(sheet.find('Amount\n金额')), letters = [...Array(sheet.widths.length).keys()].map(index => String.fromCharCode(65 + index)), last = letters.at(-1);
    // Bề rộng cần của chữ (đơn vị cột Excel 6px, cộng lề ô), tính độc lập với hàm chia cột.
    const need = (text, pt, bold) => chu.estimate(text, pt * 96 / 72, bold) / 6 + 0.8;
    const widthOf = ref => {
      const merge = sheet.merges.find(range => range.startsWith(`${ref}:`)), from = letters.indexOf(ref.replace(/\d+/, ''));
      const to = merge ? letters.indexOf(merge.split(':')[1].replace(/\d+/, '')) : from;
      return sheet.widths.slice(from, to + 1).reduce((sum, value) => sum + value, 0);
    };
    let tallest = 0;
    letters.forEach((letter, index) => {
      const [en, cn] = sheet.text(`${letter}${header}`).split('\n'), wide = sheet.widths[index];
      assert.ok(chu.twoLineWidth(en, part => need(part, 9, true)) <= wide, `${en}: tiêu đề Anh quá hai dòng`);
      tallest = Math.max(tallest, (need(en, 9, true) > wide ? 2 : 1) + (need(cn, 9, false) > wide ? 2 : 1));
      if (index < 7) assert.ok(need(en, 9, true) * 1.1 <= wide, `${en}: cột chữ phải đủ một dòng cả khi Excel thu phóng 90%`);
    });
    assert.ok(tallest >= 3, 'có tiêu đề phí hai dòng');
    assert.ok(Number(new RegExp(`<row r="${header}" ht="([\\d.]+)"`).exec(xmlText)[1]) >= tallest * 12, 'hàng tiêu đề đủ cao cho mọi dòng');
    // Bảy cột phí trống không còn chiếm chỗ: Generator / electricity fee từng rộng 28.
    assert.ok(sheet.widths[doc.columns.findIndex(column => column.code === 'GENSET') + 7] <= 16);
    assert.equal(sheet.text(`${last}7`), 'HTH-2611-001');
    for (const [text, bold] of [[bank, false], ['Billing Period 账单期间', false], ['HTH-2611-001', true], ...(accountStatus ? [['Payments received · 本期已收款', false], ['For reference only', false]] : [])])
      assert.ok(need(text, 10, bold) <= widthOf(sheet.find(text)), `${text}: bị cắt`);
  }
});

test('Excel v4: cột tiền đủ rộng cho số lớn nhất (không ra ####); chỉ có Unit price thì tên khối thành hàng riêng; tên dài tự ngắt hàng', () => {
  const xlsx = require('./debit-note-v4-xlsx.js');
  const doc = v4.fromSample(sample('sample-30'), config);
  const widths = xlsx.widths(doc);
  doc.columns.forEach((column, k) => assert.ok(widths[7 + k] >= v4.money(doc.total.cells[column.code]).length + 2, column.code));
  assert.ok(widths.at(-1) >= v4.money(doc.account.outstanding).length + 2);
  const only = sample('sample-14');
  only.containers = only.containers.map(item => ({ ...item, storage: 0, generator_electricity: 0, overstay: 0, hc_fee: 0, amount: item.lump_sum }));
  const thin = readSheet(unzip(xlsx.xlsx(v4.fromSample(only, config)))['xl/worksheets/sheet1.xml']);
  assert.equal(thin.widths.length, 9);
  assert.deepEqual(['A7', 'F7'].map(thin.text), ['BILL TO · 客户', 'DOCUMENT · 单据信息']);
  assert.ok(thin.find('PAYMENT INFORMATION · 付款信息') && thin.find('ACCOUNT STATUS · 账户情况 · For reference only 仅供参考'));
  const long = sample('sample-14');
  long.customer = { ...long.customer, name_en: 'SAMPLE INTERNATIONAL LOGISTICS (SHENZHEN) CO., LTD', name_zh: '样本国际物流（深圳）有限公司',
    legal_name_address: 'Room 1203, Block B, Sample Century Building, No. 1234 Example Road, Futian District, Shenzhen, Guangdong, China' };
  const xmlText = unzip(xlsx.xlsx(v4.fromSample(long, config)))['xl/worksheets/sheet1.xml'], wide = readSheet(xmlText);
  const lines = [7, 8, 9, 10, 11].map(row => wide.text(`C${row}`)).filter(Boolean);
  assert.ok(lines.length >= 3);
  assert.ok(lines.join(' ').startsWith('SAMPLE INTERNATIONAL LOGISTICS (SHENZHEN) CO., LTD 样本国际物流（深圳）有限公司 Room 1203'), lines.join(' | '));
  assert.doesNotMatch(xmlText, /<row r="(7|8|9|10)" ht="(?!15")/);   // các hàng của khối DOCUMENT không bị kéo cao
});

test('Tên tiếng Trung của nơi/cảng (DIA-DIEM-01): bản in và Excel v4 chỉ in khi cấu hình show_place_cn bật; cột Excel rộng theo chữ', () => {
  const xlsx = require('./debit-note-v4-xlsx.js');
  const placeCells = on => {
    const doc = v4.fromLedger(ledger(), '2026-11', { model, feeTypes, feeColumnIds: [2, 1], config: { ...config, show_place_cn: on },
      form: { number: 'HTH-2611-001', issueDate: '', customer: { nameEn: 'SAMPLE', nameZh: '样本' } } });
    const sheet = readSheet(unzip(xlsx.xlsx(doc))['xl/worksheets/sheet1.xml']);
    const second = rowOf(sheet.find('Amount\n金额')) + 2;   // dòng 2: TGHU2222222, Tien Giang → Qingdao
    return { excel: [sheet.text(`F${second}`), sheet.text(`G${second}`)], widths: sheet.widths, html: v4.pageHtml(doc, 'single', doc.rows) };
  };
  const off = placeCells(false), on = placeCells(true);
  assert.deepEqual(off.excel, ['Tien Giang', 'Qingdao']);
  assert.deepEqual(on.excel, ['Tien Giang  前江省', 'Qingdao  青岛港']);
  assert.ok(on.widths[5] > off.widths[5] && on.widths[6] > off.widths[6]);
  assert.doesNotMatch(off.html, /青岛港/);
  assert.match(on.html, /white-space: nowrap(; font-size: [\d.]+px)?">Qingdao 青岛港</);   // bảy cột phí luôn in: chữ có thể thu nhỏ
});

test('Tên tiếng Trung cùng dòng (người dùng 11/11/2026): nhiều cột phí và tên dài thì chữ hai cột nơi/cảng thu nhỏ, không dưới 9px, không xuống dòng', () => {
  const doc = v4.fromSample(sample('sample-14'), { ...config, show_place_cn: true });
  doc.rows.forEach(row => { if (!row.feeOnly) { row.place = { text: 'Kim Cuong Tb', cn: '同奈省壮奔县', known: true }; row.pod = { text: 'Mong Cai', cn: '东兴—芒街口岸', known: true }; } });
  const html = v4.pageHtml(doc, 'single', doc.rows);
  const size = Number(html.match(/white-space: nowrap; font-size: ([\d.]+)px">Kim Cuong Tb 同奈省壮奔县</)[1]);
  assert.ok(size >= 9 && size < 12, String(size));
  assert.doesNotMatch(html, /Kim Cuong Tb<br>/);
  const off = v4.pageHtml(v4.fromSample(sample('sample-14'), config), 'single', v4.fromSample(sample('sample-14'), config).rows);
  assert.doesNotMatch(off, /white-space: nowrap; font-size/);   // cờ tắt: bố cục v4 như cũ
});

test('ACCOUNT STATUS tùy chọn (người dùng 12/11/2026): không tích thì bản in và Excel không có khối, không chặn khi thiếu số tháng, phép 5–6 không chạy', () => {
  const off = data => v4.fromLedger(data, '2026-11', { model, feeTypes, feeColumnIds: [2, 1], config,
    form: { number: 'HTH-2611-001', issueDate: '', customer: { nameEn: 'SAMPLE', nameZh: '样本' }, accountStatus: false } });
  const doc = off(ledger());
  assert.equal(doc.showAccount, false);
  assert.equal(build().showAccount, true);   // không truyền thì in như trước
  const html = v4.pageHtml(doc, 'single', doc.rows, 1, 1);
  assert.match(html, /PAYMENT/);
  assert.doesNotMatch(html, /ACCOUNT STATUS|Opening balance|Outstanding balance/);
  assert.doesNotMatch(html, /Adjustments/);
  // Thiếu số tháng của máy chủ hay số cuối tháng lệch: không chặn vì không in khối đó.
  assert.deepEqual(blocks(off({ ...ledger(), months: [] })), []);
  const data = ledger();
  data.months[0].end_of_month_vnd = '718300001';
  assert.deepEqual(blocks(off(data)), []);
  // Excel: không có khối, chân trang vẫn có.
  const xlsx = require('./debit-note-v4-xlsx.js');
  const sheet = readSheet(unzip(xlsx.xlsx(doc))['xl/worksheets/sheet1.xml']);
  assert.ok(sheet.find('PAYMENT') && sheet.find('[Beneficiary]'));
  for (const label of ['ACCOUNT STATUS', 'Opening balance · 期初余额', 'For reference only']) assert.ok(!sheet.find(label), label);
  assert.ok(sheet.find('Debit Note HTH-2611-001 · Billing queries 账单查询: billing@example.test'));
});

test('VAT 8% (VAT-DEBIT-01): cột VAT trước Amount, tính trên Unit price hoặc cả dòng, tròn từng dòng, Amount gồm VAT, không in ACCOUNT STATUS', () => {
  const withVat = (vat, data = ledger(), vatRate = undefined) => v4.fromLedger(data, '2026-11', { model, feeTypes, feeColumnIds: [2, 1], config,
    form: { number: 'HTH-2611-001', issueDate: '2026-11-30', customer: { nameEn: 'SAMPLE' }, accountStatus: true, vat, vatRate } });
  assert.ok(!build().columns.some(column => column.code === 'VAT'));   // không chọn thì như trước
  const price = withVat('price');
  assert.deepEqual(price.columns.slice(-2).map(column => `${column.en} ${column.cn}`), ['Other fees 其他费用', 'VAT 8% 增值税']);
  // Trên Unit price: phí không chịu VAT, dòng phí lẻ VAT 0.
  assert.deepEqual(price.rows.map(row => [row.cells.VAT, row.amount]), [[4800000n, 64800000n], [6400000n, 88400000n], [5600000n, 80600000n], [0n, 300000n]]);
  assert.equal(price.total.cells.VAT, 16800000n);
  assert.equal(price.total.amount, 234100000n);
  assert.equal(price.showAccount, false);
  assert.deepEqual(blocks(price), []);
  // Trên cả dòng: giá + phí.
  const row = withVat('row');
  assert.deepEqual(row.rows.map(item => item.cells.VAT), [4800000n, 6560000n, 6000000n, 24000n]);
  assert.equal(row.total.amount, 217300000n + 17384000n);
  assert.deepEqual(blocks(row), []);
  // Tròn tới đồng ở từng dòng, nửa lên: 8% × 60.000.007 = 4.800.000,56 → 4.800.001.
  const odd = ledger();
  Object.assign(odd.legacy_rows[0], { source_total_vnd: '60000007' });
  odd.legacy_rows[0].display.unit_price = '60000007';
  assert.equal(withVat('price', odd).rows[0].cells.VAT, 4800001n);
  // Chuyến chưa có giá: ô VAT trống như Unit price và Amount.
  const missing = ledger();
  missing.legacy_rows[0].display.flags = ['MISSING_PRICE'];
  const blank = withVat('row', missing).rows[0];
  assert.equal(blank.amount, null);
  assert.equal(v4.money(v4.cellValue(blank, 'VAT')), '');
  // Mức 10% (VAT-SO-03): tên cột và phép tính cùng theo mức.
  const ten = withVat('row', ledger(), 10);
  assert.equal(ten.columns.at(-1).en, 'VAT 10%');
  assert.deepEqual(ten.rows.map(item => item.cells.VAT), [6000000n, 8200000n, 7500000n, 30000n]);
  assert.deepEqual(blocks(ten), []);
  // Bản in và Excel có cột VAT, không có ACCOUNT STATUS.
  const html = v4.pageHtml(price, 'single', price.rows, 1, 1);
  assert.match(html, /VAT 8%/);
  assert.doesNotMatch(html, /ACCOUNT STATUS/);
  const xlsx = require('./debit-note-v4-xlsx.js');
  const sheet = readSheet(unzip(xlsx.xlsx(price))['xl/worksheets/sheet1.xml']);
  assert.ok(sheet.find('VAT 8%\n增值税'));
  assert.ok(!sheet.find('ACCOUNT STATUS'));
});

test('VAT theo sổ (VAT-SO-01): ô VAT là vat_vnd của sổ, Amount đã gồm VAT không cộng lại, dòng sổ gốc VAT 0, ACCOUNT STATUS in được', () => {
  // Sổ cộng VAT trên đơn giá: máy chủ trả amount_vnd đã gồm VAT và vat_vnd từng chuyến.
  const data = ledger();
  const vat = { 1: '5600000', 2: '6400000', 4: '0' };
  data.trips = data.trips.map(trip => vat[trip.id] === undefined ? trip
    : { ...trip, vat_vnd: vat[trip.id], amount_vnd: String(BigInt(trip.amount_vnd) + BigInt(vat[trip.id])) });
  data.months[0].charges_vnd = String(218300000n + 12000000n);
  data.months[0].end_of_month_vnd = String(718300000n + 12000000n);
  const doc = v4.fromLedger(data, '2026-11', { model, feeTypes, feeColumnIds: [2, 1], config,
    form: { number: 'HTH-2611-001', issueDate: '2026-11-30', customer: { nameEn: 'SAMPLE' }, accountStatus: true, vat: 'book' } });
  assert.equal(doc.columns.at(-1).code, 'VAT');
  assert.deepEqual(doc.rows.map(row => [row.container, v4.cellValue(row, 'VAT'), row.amount]), [['ABCU1234560', 0n, 60000000n],
    ['TGHU2222222', 6400000n, 88400000n], ['TGHU1111111', 5600000n, 80600000n], ['', 0n, 300000n]]);
  assert.equal(doc.total.cells.VAT, 12000000n);
  assert.equal(doc.total.amount, 217300000n + 12000000n);
  assert.equal(doc.showAccount, true);
  assert.deepEqual(blocks(doc), [], 'phép 1–6 đều đạt: số sổ và chứng từ cùng gồm VAT');
  assert.match(v4.pageHtml(doc, 'single', doc.rows, 1, 1), /ACCOUNT STATUS/);
});

test('Cột Consignee (CONSIGNEE-01): chỉ khi GET có phần consignee; sau Shipper ở bản in và Excel, chữ bỏ dấu, sổ gốc và chuyến không ghép để trống', () => {
  const xlsx = require('./debit-note-v4-xlsx.js');
  const plain = build();
  assert.equal(plain.consignee, false);
  assert.doesNotMatch(v4.pageHtml(plain, 'single', plain.rows, 1, 1), /Consignee/);
  assert.equal(readSheet(unzip(xlsx.xlsx(plain))['xl/worksheets/sheet1.xml']).find('Shipper' + String.fromCharCode(10) + '发货人'), 'D' + rowOf(readSheet(unzip(xlsx.xlsx(plain))['xl/worksheets/sheet1.xml']).find('Amount' + String.fromCharCode(10) + '金额')));
  assert.doesNotMatch(unzip(xlsx.xlsx(plain))['xl/worksheets/sheet1.xml'], /Consignee/);
  const doc = build({ ...ledger(), consignee: { trips: { 1: 'Nhận Hàng Á Co', 9: 'Không có chuyến' } } });
  assert.equal(doc.consignee, true);
  assert.deepEqual(doc.rows.filter(row => !row.feeOnly).map(row => [row.container, row.consignee]),
    [['ABCU1234560', ''], ['TGHU2222222', ''], ['TGHU1111111', 'Nhan Hang A Co']]);
  const layout = v4.columnLayout(doc);
  assert.ok(layout.consignee > 0);
  const html = v4.pageHtml(doc, 'single', doc.rows, 1, 1);
  // Tiêu đề Consignee ngay sau Shipper; lưới có hai cột co giãn; dòng Total trải qua tám cột chữ.
  assert.match(html, /发货人<\/span><\/span><span style="padding-right: 12px"><span style="display: block; font-weight: 700; white-space: nowrap">Consignee<\/span><span style="display: block">收货人<\/span>/);
  assert.match(html, /grid-template-columns: [^;]*px 1fr 1fr \d+px/);
  assert.match(html, /grid-column: 1 \/ 9">Total,/);
  assert.match(html, />Cong ty Anh<\/span><span style="[^"]*">Nhan Hang A Co<\/span><span style="[^"]*">09 Nov 2026</);
  assert.match(html, /grid-column: 2 \/ 6; padding-left: 10px/);   // dòng phí lẻ trải tới hết Consignee
  // Excel: Consignee ở cột E, ngày lùi sang F, cột phí từ I; Total gộp A–H.
  const sheet = readSheet(unzip(xlsx.xlsx(doc))['xl/worksheets/sheet1.xml']);
  const header = rowOf(sheet.find('Amount' + String.fromCharCode(10) + '金额'));
  assert.deepEqual(['D', 'E', 'F', 'I'].map(col => sheet.text(`${col}${header}`)),
    ['Shipper' + String.fromCharCode(10) + '发货人', 'Consignee' + String.fromCharCode(10) + '收货人', 'Loading date' + String.fromCharCode(10) + '装柜日期', 'Unit price' + String.fromCharCode(10) + '单价']);
  const third = header + 3;
  assert.deepEqual(['B', 'E'].map(col => sheet.text(`${col}${third}`)), ['TGHU1111111', 'Nhan Hang A Co']);
  assert.equal(sheet.text(`F${third}`), String((Date.UTC(2026, 10, 9) - Date.UTC(1899, 11, 30)) / 86400000));
  assert.ok(sheet.merges.includes(`A${header + doc.rows.length + 1}:H${header + doc.rows.length + 1}`), sheet.merges.join(' '));
});

// DEBIT-NOTE-07: sổ có cột Cước tàu (COT-CUOC-TAU-01). Chuyến 1, 2 đủ số; chuyến 3 chưa có cước tàu; chuyến 4 có cước tàu, chưa có Nội địa.
const oceanModel = { ...model, ...require('./so-khach-v7-phi-model.js') };
const oceanTypes = [...feeTypes, { id: 40, name: 'Cước tàu', system_key: 'ocean' }, { id: 41, name: 'Phí phát sinh' }];
function oceanLedger() {
  const trip = (id, day, extra) => ({ id, month: '2026-11-01', status: 'confirmed', deleted: false, carrier: 'IAL', shipper: 'KH', origin: 'BEN TRE', destination: 'NANSHA',
    is_missing_price: false, is_fee_only: false, container: `TGHU000000${id}`, event_date: `2026-11-${day}`, unit_price_vnd: '40000000', domestic_vnd: null, fee_lines: [], ...extra });
  const ocean = amount => ({ fee_type_id: 40, amount_vnd: amount });
  return { trips: [
    trip(1, '02', { domestic_vnd: '14000000', fee_lines: [ocean('-20000000')], vat_vnd: '1600000', amount_vnd: '21600000' }),
    trip(2, '03', { domestic_vnd: '13000000', fee_lines: [ocean('-22000000'), { fee_type_id: 41, amount_vnd: '500000' }], vat_vnd: '1480000', amount_vnd: '19980000' }),
    trip(3, '04', { domestic_vnd: '14000000', vat_vnd: '3200000', amount_vnd: '43200000' }),
    trip(4, '05', { fee_lines: [ocean('-21000000')], vat_vnd: '1520000', amount_vnd: '20520000' }),
  ], legacy_rows: [], months: [] };
}
const buildOcean = (data = oceanLedger(), form = { vat: 'book' }, origin = null) => v4.fromLedger(data, '2026-11',
  { model: oceanModel, feeTypes: oceanTypes, feeColumnIds: [2, 1, 41, 40], config, form, origin });

test('Sổ có cột Cước tàu (DEBIT-NOTE-07): cột tiền như Excel khách đang nhận; cước tàu chỉ đối chiếu, không cộng; chuyến chưa tách được ở Unit price', () => {
  const doc = buildOcean();
  assert.deepEqual(doc.columns.map(column => `${column.en} ${column.cn}`), ['Unit price 单价', 'Other fees 其他费用', 'Customs service 报关服务费',
    'Inland transport 内陆运费', 'Ocean freight (paid by customer) 海运费(客户自付)', 'VAT 8% 增值税']);
  const shownRow = row => doc.columns.map(column => v4.money(v4.cellValue(row, column.code))).concat(v4.money(row.amount));
  assert.deepEqual(doc.rows.map(shownRow), [
    ['–', '–', '6,000,000', '14,000,000', '20,000,000', '1,600,000', '21,600,000'],
    ['–', '500,000', '5,000,000', '13,000,000', '22,000,000', '1,480,000', '19,980,000'],
    ['40,000,000', '–', '', '', '', '3,200,000', '43,200,000'],      // chưa có cước tàu: sổ đang tính cả giá trọn gói
    ['19,000,000', '–', '', '', '21,000,000', '1,520,000', '20,520,000'],   // chưa có Nội địa: phần còn lại chưa tách
  ]);
  assert.deepEqual(doc.total.cells, { LUMP_SUM: 59000000n, OTHER: 500000n, CUSTOMS: 11000000n, DOMESTIC: 27000000n, OCEAN_FREIGHT: 63000000n, VAT: 7800000n });
  assert.equal(doc.total.amount, 105300000n);
  assert.equal(doc.oceanMissing, 1);
  assert.deepEqual(v4.checks({ ...doc, showAccount: false }), [], 'cột cước tàu không tính vào phép 1–3');
  // Đủ số cả tháng: không còn cột Unit price, đúng sáu cột tiền của Excel.
  const full = oceanLedger();
  full.trips = full.trips.slice(0, 2);
  const done = buildOcean(full);
  assert.deepEqual(done.columns.map(column => column.code), ['OTHER', 'CUSTOMS', 'DOMESTIC', 'OCEAN_FREIGHT', 'VAT']);
  assert.equal(done.oceanMissing, 0);
  // Phép 1 vẫn bắt được số sổ lệch với các cột cộng được.
  full.trips[0].amount_vnd = '21600001';
  assert.ok(blocks(buildOcean(full)).some(item => item.rule === 1 && /TGHU0000001: Amount 21,600,001/.test(item.text)));
});

test('Cước tàu công ty trả hộ (CUOC-TAU-TRA-HO-01): cột riêng cộng vào Amount, cột "khách tự trả" chỉ còn phần khách trả; dòng sổ gốc tách giá như chuyến web', () => {
  const ocean = amount => ({ fee_type_id: 40, amount_vnd: amount }), paid = amount => ({ fee_type_id: 42, amount_vnd: amount });
  const old = (id, domestic, lines, vat, counted) => ({ id, kind: 'trip', month: '2026-11-01', editable: true, display: {}, domestic_vnd: domestic, fee_lines: lines, vat_vnd: vat,
    current: { month: '2026-11-01', container: `TGHU000000${id}`, carrier: 'IAL', event_date: `2026-11-0${id}`, origin: 'BEN TRE', destination: 'NANSHA', unit_price_vnd: '65000000', counted_vnd: counted } });
  const data = { trips: [], months: [], legacy_rows: [
    old(1, '15000000', [ocean('-43400000'), paid('43400000')], '1728000', '65000000'),      // công ty trả hết
    old(2, '14000000', [ocean('-43400000'), paid('3400000')], '1728000', '25000000') ] };   // khách trả 40.000.000, công ty trả 3.400.000
  const build = form => v4.fromLedger(data, '2026-11', { model: oceanModel, feeTypes: [...oceanTypes, { id: 42, name: 'Cước tàu trả hộ' }], feeColumnIds: [2, 1, 41, 40, 42], config, form });
  const doc = build({ vat: 'book' });
  assert.deepEqual(doc.columns.map(column => column.en), ['Ocean freight (paid on behalf)', 'Customs service', 'Inland transport', 'Ocean freight (paid by customer)', 'VAT 8%']);
  assert.deepEqual(doc.rows.map(row => doc.columns.map(column => v4.money(v4.cellValue(row, column.code))).concat(v4.money(row.amount))), [
    ['43,400,000', '6,600,000', '15,000,000', '–', '1,728,000', '66,728,000'],
    ['3,400,000', '7,600,000', '14,000,000', '40,000,000', '1,728,000', '26,728,000']]);
  assert.deepEqual([doc.oceanMissing, v4.checks({ ...doc, showAccount: false })], [0, []]);
  // VAT tự chọn "cả dòng" cũng không tính trên phần trả hộ.
  for (const row of data.legacy_rows) row.vat_vnd = null;
  assert.deepEqual(build({ vat: 'row' }).rows.map(row => [row.cells.VAT, row.amount]), [[1728000n, 66728000n], [1728000n, 26728000n]]);
});

test('Sổ có cột Cước tàu: tháng chưa ghi theo cước tàu chỉ có Unit price, không báo thiếu; chuyến chưa giá để trống; VAT tự chọn tính trên phần khách trả mình', () => {
  const before = oceanLedger();
  for (const trip of before.trips) Object.assign(trip, { fee_lines: [], domestic_vnd: null, vat_vnd: '0', amount_vnd: '40000000' });
  const old = buildOcean(before, {});
  assert.deepEqual(old.columns.map(column => column.code), ['LUMP_SUM']);
  assert.equal(old.oceanMissing, 0);
  const data = oceanLedger();
  Object.assign(data.trips[2], { unit_price_vnd: null, amount_vnd: null, vat_vnd: null, is_missing_price: true, fee_lines: [{ fee_type_id: 40, amount_vnd: '-20000000' }] });
  const doc = buildOcean(data), empty = doc.rows[2];
  assert.deepEqual(['LUMP_SUM', 'CUSTOMS', 'DOMESTIC', 'OCEAN_FREIGHT', 'VAT'].map(code => v4.cellValue(empty, code)), [null, null, null, 20000000n, null]);
  assert.equal(v4.rowTotal(empty), 0n, 'cước tàu của chuyến chưa có giá không trừ vào Total');
  // VAT tự chọn (sổ không cộng VAT): Unit price là giá đã trừ cước tàu, dù đang in ở hai cột tách.
  const plain = oceanLedger();
  plain.trips = [{ ...plain.trips[1], vat_vnd: '0', amount_vnd: '18500000' }];
  assert.deepEqual(buildOcean(plain, { vat: 'price' }).rows.map(row => [row.cells.VAT, row.amount]), [[1440000n, 19940000n]]);
  assert.deepEqual(buildOcean(plain, { vat: 'row' }).rows.map(row => [row.cells.VAT, row.amount]), [[1480000n, 19980000n]]);
});

test('Sổ có cột Cước tàu: bản in và Excel ghi cước tàu chữ xám, không đậm ở Total; mọi loại phí có tên in, không lộ mã như [OCEAN_FREIGHT]', () => {
  const xlsx = require('./debit-note-v4-xlsx.js');
  const doc = buildOcean();
  const html = v4.pageHtml(doc, 'single', doc.rows);
  assert.match(html, /color: #5F6B7A; font-weight: 400">22,000,000</);
  assert.match(html, /color: #5F6B7A; font-weight: 400">63,000,000</);
  const files = unzip(xlsx.xlsx(doc)), xml = files['xl/worksheets/sheet1.xml'], sheet = readSheet(xml);
  const header = rowOf(sheet.find('Amount\n金额'));
  assert.deepEqual(['H', 'I', 'J', 'K', 'L', 'M', 'N'].map(col => sheet.text(`${col}${header}`).split('\n')[0]),
    ['Unit price', 'Other fees', 'Customs service', 'Inland transport', 'Ocean freight (paid by customer)', 'VAT 8%', 'Amount']);
  assert.deepEqual(['H', 'I', 'J', 'K', 'L', 'M', 'N'].map(col => sheet.text(`${col}${header + 1}`)), ['0', '0', '6000000', '14000000', '20000000', '1600000', '21600000']);
  // Kiểu ô cước tàu khác ô tiền bên cạnh (chữ xám), cả ở dòng Total.
  const style = ref => new RegExp(`<c r="${ref}" s="(\\d+)"`).exec(xml)[1];
  for (const row of [header + 1, header + doc.rows.length + 1]) assert.notEqual(style(`L${row}`), style(`K${row}`), `hàng ${row}`);
  for (const code of [...model.DN_FEES.map(fee => fee.code), 'CUSTOMS', 'DOMESTIC']) assert.ok(config.fees[code]?.en && config.fees[code]?.cn, `debit-note-config.default.json thiếu tên in của ${code}`);
});

test('Debit note xếp theo dòng của file booking như Sổ khách (THU-TU-TAU-01): cùng tàu liền nhau dù ngày xen kẽ; chuyến booking không có đứng sau, theo ngày', () => {
  const row = (id, day) => ({ id, month: '2026-11-01', status: 'confirmed', container: `TGHU000000${id}`, event_date: `2026-11-${day}`, origin: 'A', destination: 'B',
    unit_price_vnd: '1000000', amount_vnd: '1000000', is_missing_price: false, is_fee_only: false, deleted: false, fee_lines: [] });
  const old = { id: 5, kind: 'trip', month: '2026-11-01', editable: true, fee_lines: [], display: {}, current: { container: 'TGHU0000005', event_date: '2026-11-04',
    unit_price_vnd: '1000000', counted_vnd: '1000000' } };
  // Tàu một: chuyến 1 (02/11), sổ gốc 5 (04/11), chuyến 3 (09/11). Tàu hai: chuyến 2 (03/11). Chuyến 4 và 6 booking không có.
  const data = { months: [], receipts: [], adjustments: [], legacy_rows: [old], trips: [row(1, '02'), row(2, '03'), row(3, '09'), row(4, '08'), row(6, '01')] };
  const order = { 'trip-1': 30, 'legacy-5': 31, 'trip-3': 32, 'trip-2': 40 };
  const both = ledgerData => [v4.fromLedger(ledgerData, '2026-11', { model, config }).rows, model.debitNote(ledgerData, '2026-11').rows]
    .map(rows => rows.map(item => [item.no, Number(item.container.slice(-1))]));
  const numbered = list => list.map((id, index) => [index + 1, id]);
  for (const rows of both({ ...data, ship_order: order })) assert.deepEqual(rows, numbered([1, 5, 3, 2, 6, 4]));
  // Không có thứ tự của booking (sổ xe, tháng cũ, máy chủ chưa đọc được): theo ngày như trước.
  for (const none of [undefined, null, {}]) for (const rows of both({ ...data, ship_order: none })) assert.deepEqual(rows, numbered([6, 1, 2, 5, 4, 3]));
  const total = ledgerData => v4.fromLedger(ledgerData, '2026-11', { model, config }).total.amount;
  assert.equal(total({ ...data, ship_order: order }), total(data));
});

test('Tên tàu, ETD, ETA từ booking (DEBIT-NOTE-08): Vessel thay Line và Shipper, cột chữ theo thứ tự file Excel khách đang nhận; thiếu thì để trống và đếm', () => {
  const xlsx = require('./debit-note-v4-xlsx.js');
  const heads = doc => [...v4.pageHtml(doc, 'single', doc.rows).split('data-row')[0].matchAll(/font-weight: 700[^>]*>([^<]+)<\/span><span style="display: block">/g)].map(match => match[1]);
  const COMMON = ['Loading place', 'POD', 'Unit price', 'Other fees', 'Customs service', 'Inland transport', 'Ocean freight (paid by customer)', 'VAT 8%', 'Amount'];
  // Máy chủ không gửi phần `vessel`, hay tháng chưa chuyến nào ghép được: bảng như trước, không báo thiếu.
  for (const vessel of [undefined, null, { trips: {} }]) {
    const doc = buildOcean({ ...oceanLedger(), vessel });
    assert.deepEqual([doc.vessel, doc.vesselMissing, doc.vesselUnread], [false, 0, false]);
    assert.deepEqual(heads(doc), ['No.', 'Container no.', 'Line', 'Shipper', 'Loading date', ...COMMON]);
  }
  assert.equal(buildOcean({ ...oceanLedger(), vessel: { unavailable: true, trips: {} } }).vesselUnread, true);

  const doc = buildOcean({ ...oceanLedger(), vessel: { trips: { 1: { vessel: 'TAU THU 1766-016N', etd: '2026-11-04', eta: '2026-12-03' }, 2: { vessel: 'TAU HAI 002N', etd: '2026-11-05', eta: '' } } },
    adjustments: [{ month: '2026-11-01', amount_vnd: '700000', note: 'Phí gộp' }] });
  assert.equal(doc.vessel, true);
  assert.equal(doc.vesselMissing, 3, 'chuyến 2 thiếu ETA, chuyến 3 và 4 chưa có gì; dòng phí lẻ không tính');
  assert.deepEqual(heads(doc), ['No.', 'Container no.', 'Vessel', 'Loading date', 'ETD', 'ETA', ...COMMON]);
  const html = v4.pageHtml(doc, 'single', doc.rows);
  assert.match(html, />TAU<\/span> <span style="white-space: nowrap">THU<\/span> <span style="white-space: nowrap">1766-016N<\/span><\/span><span style="[^"]*">02 Nov 2026<\/span><span style="[^"]*">04 Nov<\/span><span style="[^"]*">03 Dec<\/span>/);
  assert.match(html, />03 Nov 2026<\/span><span style="[^"]*">05 Nov<\/span><span style="[^"]*"><\/span>/);
  assert.match(html, /grid-column: 2 \/ 4; padding-left: 10px/);   // dòng phí lẻ trải tới hết Vessel
  assert.match(html, /grid-column: 1 \/ 9">Total,/);
  assert.deepEqual(v4.checks({ ...doc, showAccount: false }), []);
  // Excel cùng cột với bản in; ETD, ETA là ngày thật; Total gộp A–H; dòng phí lẻ không có ngày tàu.
  const sheet = readSheet(unzip(xlsx.xlsx(doc))['xl/worksheets/sheet1.xml']), header = rowOf(sheet.find('Amount\n金额'));
  assert.deepEqual([...'ABCDEFGHIJKLMNO'].map(col => sheet.text(`${col}${header}`).split('\n')[0]), ['No.', 'Container no.', 'Vessel', 'Loading date', 'ETD', 'ETA', ...COMMON]);
  const serial = iso => String((Date.parse(iso) - Date.UTC(1899, 11, 30)) / 86400000);
  assert.deepEqual([...'BCDEF'].map(col => sheet.text(`${col}${header + 1}`)), ['TGHU0000001', 'TAU THU 1766-016N', serial('2026-11-02'), serial('2026-11-04'), serial('2026-12-03')]);
  assert.ok(sheet.merges.includes(`A${header + doc.rows.length + 1}:H${header + doc.rows.length + 1}`), sheet.merges.join(' '));
});

test('Số debit note (VAT-DEBIT-01): đuôi là số cuối tên sổ, không có số thì 001', () => {
  assert.equal(model.suggestNumber('HTH', '2026-11', 'DUONG BO KHACH 324'), 'HTH-2611-324');
  assert.equal(model.suggestNumber('HTH', '2026-11', 'KHACH 7 '), 'HTH-2611-007');
  assert.equal(model.suggestNumber('HTH', '2026-11', 'KHACH A'), 'HTH-2611-001');
  assert.equal(model.suggestNumber('HTH', '2026-11'), 'HTH-2611-001');
});
