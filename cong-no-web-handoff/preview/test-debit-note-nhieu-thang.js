/* DEBIT-NHIEU-THANG-01: chứng từ nhiều tháng một trang — ghép tháng, từng lần trả, phép kiểm với số của sổ, file Excel. Dữ liệu giả. */
const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('./so-khach-v7-model.js');
const nhieuThang = require('./debit-note-nhieu-thang.js');
const excel = require('./debit-note-nhieu-thang-xlsx.js');
const inAn = require('./debit-note-nhieu-thang-in.js');
const v4 = require('./debit-note-v4.js');
const config = require('./debit-note-config-thu.js');

const feeTypes = [{ id: 1, code: 'STORAGE' }, { id: 2, code: 'OVERSTAY' }, { id: 3, code: 'HC_FEE' }];
let id = 0;
const trip = (day, price, fees = [], extra = {}) => ({ id: ++id, status: 'confirmed', event_date: day, month: `${day.slice(0, 7)}-01`, container: `HTHU26${String(id).padStart(5, '0')}`,
  carrier: 'IAL', shipper: 'Vườn Mẫu', origin: 'Đắk Lắk', destination: 'Shanghai', unit_price_vnd: price === null ? null : String(price), is_missing_price: price === null,
  fee_lines: fees.map(([type, amount]) => ({ fee_type_id: type, code: feeTypes.find(item => item.id === type)?.code, amount_vnd: String(amount) })),
  amount_vnd: price === null ? null : String(price + fees.reduce((sum, [, amount]) => sum + amount, 0)), ...extra });
const month = (key, prior, charges, received, outstanding) => ({ month: `${key}-01`, prior_months_vnd: String(prior), charges_vnd: String(charges), received_vnd: String(received),
  end_of_month_vnd: String(prior + charges - received), outstanding_vnd: String(outstanding) });
// Sổ giả ba tháng: tháng 10 đã trả một phần, nợ đầu 5 triệu; một phiếu web, một khoản sổ gốc không ghi ngày, một cấn trừ.
function book(over = {}) {
  id = 0;
  return { months: [month('2026-12', 215000000, 73000000, 20000000, 73000000), month('2026-10', 5000000, 140000000, 0, 45000000), month('2026-11', 145000000, 170000000, 100000000, 170000000)],
    trips: [trip('2026-10-02', 70000000), trip('2026-10-09', 65000000, [[1, 5000000]]), trip('2026-11-03', 80000000), trip('2026-11-20', 85000000, [[2, 5000000]]), trip('2026-12-04', 73000000)],
    receipts: [{ pid: 'P1', date: '2026-11-15', amount_vnd: '60000000', method: 'THU TIỀN', reference: 'Anh Mẫu chuyển USD' },
      { pid: 'P9', date: '2026-11-16', amount_vnd: '999', method: 'THU TIỀN', reference: '', void_reason: 'nhầm' }],
    outgoing_offsets: [{ pid: 'P2', date: '2026-12-06', amount_vnd: '20000000', offset_pair_id: 7 }],
    legacy_rows: [{ id: 90, kind: 'receipt', month: '2026-11-01', source_total_vnd: '40000000', display: { date: null, raw_date: 'đã tt', note: 'Bà Mẫu nhận hộ' } }],
    adjustments: [], fee_columns: [], vat: null, ...over };
}
const build = (ledger, from = '2026-10', to = '2026-12', form = {}) => nhieuThang.fromLedger(ledger, { from, to, model, feeTypes, config,
  form: { book: 'MẪU 1', issueDate: '2026-12-25', customer: { nameEn: 'SAMPLE FRUIT CO.', nameZh: '样本果业', legal: '1 Sample Road' }, ...form } });

// Đọc lại ô của trang tính: { A17: { text, formula, value, style } }, và tính lại công thức như Excel.
function read(xml) {
  const cells = {};
  for (const [, ref, style, inner = ''] of xml.matchAll(/<c r="([A-Z]+\d+)" s="(\d+)"(?: t="inlineStr")?(?:\/>|>(.*?)<\/c>)/g)) {
    cells[ref] = { style, text: [...inner.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(match => match[1]).join(''), formula: /<f>([^<]*)<\/f>/.exec(inner)?.[1], value: /<v>([^<]*)<\/v>/.exec(inner)?.[1] };
  }
  return cells;
}
function recount(cells) {
  const at = ref => { const cell = cells[ref]; return cell?.formula !== undefined ? run(cell.formula) : cell?.value === undefined ? null : BigInt(cell.value); };
  const range = text => text.split(',').flatMap(part => {
    const [a, b = a] = part.split(':'), [, c1, r1] = /([A-Z])(\d+)/.exec(a), [, c2, r2] = /([A-Z])(\d+)/.exec(b), out = [];
    for (let r = Number(r1); r <= Number(r2); r++) for (let c = c1.charCodeAt(0); c <= c2.charCodeAt(0); c++) out.push(at(`${String.fromCharCode(c)}${r}`));
    return out;
  }).filter(value => value !== null);
  const run = formula => {
    const [, name, inside] = /^(SUM|COUNT)\((.*)\)$/.exec(formula) ?? [];
    if (name) return name === 'SUM' ? range(inside).reduce((sum, value) => sum + value, 0n) : BigInt(range(inside).length);
    return [...formula.matchAll(/([+-]?)([A-Z]+\d+)/g)].reduce((sum, [, sign, ref]) => sum + (sign === '-' ? -1n : 1n) * (at(ref) ?? 0n), 0n);
  };
  return Object.entries(cells).filter(([, cell]) => cell.formula !== undefined).map(([ref, cell]) => ({ ref, formula: cell.formula, written: BigInt(cell.value), counted: run(cell.formula) }));
}

test('Tháng cũ nhất còn nợ; các tháng xếp cũ trước dù máy chủ trả lộn xộn', () => {
  assert.equal(nhieuThang.firstOwing(book()), '2026-10');
  assert.equal(nhieuThang.firstOwing(book({ months: [month('2026-10', 0, 5, 5, 0)] })), null);
  assert.equal(nhieuThang.firstOwing({}), null);
  assert.deepEqual(build(book()).months.map(item => item.label), ['Oct 2026', 'Nov 2026', 'Dec 2026']);
});

test('Nợ đầu + các tháng − các lần trả = còn nợ của sổ; số của từng tháng giống chứng từ một tháng', () => {
  const doc = build(book());
  assert.deepEqual(nhieuThang.checks(doc), []);
  assert.deepEqual([doc.opening, doc.total.amount, doc.adjustments, doc.paid, doc.outstanding], [5000000n, 383000000n, 0n, 120000000n, 268000000n]);
  assert.deepEqual(doc.months.map(item => [item.total.count, item.total.amount]), [[2, 140000000n], [2, 170000000n], [1, 73000000n]]);
  assert.equal(doc.period, 'Oct – Dec 2026');
  assert.equal(doc.monthShort, 'Oct-Dec');
  assert.equal(build(book({ months: [month('2026-12', 0, 0, 0, 0), month('2027-01', 0, 0, 0, 0)] }), '2026-12', '2027-01').period, 'Dec 2026 – Jan 2027');
  // Bắt đầu từ tháng sau thì các tháng trước dồn vào nợ đầu, tổng cuối không đổi.
  const late = build(book(), '2026-11');
  assert.deepEqual([late.opening, late.paid, late.outstanding], [145000000n, 120000000n, 268000000n]);
  assert.deepEqual(nhieuThang.checks(late), []);
});

test('Cột phí không tháng nào có số thì không in; Unit price luôn in', () => {
  assert.deepEqual(build(book()).columns.map(column => column.code), ['LUMP_SUM', 'STORAGE', 'OVERSTAY']);
  assert.deepEqual(build(book({ trips: [trip('2026-10-02', 140000000)] }), '2026-10', '2026-10').columns.map(column => column.code), ['LUMP_SUM']);
});

test('Từng lần trả: không in ghi chú nội bộ, bỏ phiếu đã hủy, ngày không rõ thì để trống', () => {
  const doc = build(book());
  assert.deepEqual(doc.payments.map(item => [item.date, item.label, item.amount]), [
    ['2026-11-15', 'Payment received · 收款 · USD 美金', 60000000n], [null, 'Payment received · 收款', 40000000n], ['2026-12-06', 'Offset · 抵扣', 20000000n]]);
  const text = excel.files(doc)['xl/worksheets/sheet1.xml'];
  for (const hidden of ['Mẫu chuyển', 'Mau chuyen', 'nhận hộ', 'nhan ho', 'nhầm']) assert.ok(!text.includes(hidden), hidden);
  const old = (display, extra = {}) => nhieuThang.paymentsOf({ legacy_rows: [{ kind: 'receipt', month: '2026-11-01', source_total_vnd: '1', display, ...extra }] }, ['2026-11'])[0];
  assert.equal(old({ date: null, raw_date: 'tt 16/11/2026' }).date, '2026-11-16');
  assert.equal(old({ date: null, raw_date: '16/12/2026 tt' }).date, '2026-12-16', 'chữ gõ đủ ngày tháng năm thì tin');
  assert.equal(old({ date: null, raw_date: '46239.0' }).date, null, 'số ngày Excel rơi ngoài tháng (5/8/2026): có thể đã đảo ngày và tháng');
  assert.equal(old({ date: '2026-11-02' }, { current: { event_date: '2026-11-20' } }).date, '2026-11-20', 'ngày đã sửa trên web thắng');
  assert.equal(old({ raw_date: '赔柜 HTHU0000000' }).label, 'Compensation · 赔偿');
  assert.equal(old({ raw_date: 'bồi thường hàng hỏng' }).label, 'Compensation · 赔偿');
  assert.equal(nhieuThang.paymentsOf({ legacy_rows: [{ kind: 'receipt', month: '2026-11-01', source_total_vnd: '1', current: { deleted: true } }] }, ['2026-11']).length, 0);
  // Phiếu "ngày tượng trưng": ngày máy đặt, không phải ngày tiền về.
  assert.equal(nhieuThang.paymentsOf({ receipts: [{ date: '2026-11-30', amount_vnd: '1', reference: 'Không rõ ngày (ngày tượng trưng)' }] }, ['2026-11'])[0].date, null);
});

test('Lệch với sổ thì chặn: thiếu lần trả, còn nợ khác, máy chủ thiếu số, không có chuyến', () => {
  const texts = doc => nhieuThang.checks(doc).map(item => item.text).join(' | ');
  assert.match(texts(build(book({ outgoing_offsets: [] }))), /Dec 2026: các lần trả cộng lại –, sổ ghi đã thu 20,000,000\..*Nợ đầu \+ các tháng − đã trả = 288,000,000, sổ ghi còn nợ 268,000,000/);
  const wrong = build(book());
  wrong.outstanding += 1n;
  assert.match(texts(wrong), /sổ ghi còn nợ 268,000,001/);
  assert.match(texts(build(book({ months: [month('2026-10', 0, 140000000, 0, 1), { month: '2026-11-01' }] }), '2026-10', '2026-11')), /chưa trả đủ số nợ/);
  assert.match(texts(build(book({ trips: [] }))), /không có chuyến nào/);
});

test('Sổ có VAT: chuyến đã bỏ VAT (VAT-MOT-CHUYEN-01) in VAT 0, tổng VAT và còn nợ vẫn khớp sổ ở chứng từ, bản in và Excel', () => {
  id = 0;
  const taxed = (day, price, vat, skip = false) => trip(day, price, [], { vat_vnd: String(vat), vat_skip: skip, amount_vnd: String(price + vat) });
  const doc = build(book({ vat: [{ from_month: '2026-10-01', base: 'row', rate_pct: 8, price: true, other: true, except: [] }], legacy_rows: [], outgoing_offsets: [],
    months: [month('2026-10', 0, 146400000, 0, 116400000), month('2026-11', 146400000, 54000000, 30000000, 54000000)],
    trips: [taxed('2026-10-02', 80000000, 6400000), taxed('2026-10-09', 60000000, 0, true), taxed('2026-11-03', 50000000, 4000000)],
    receipts: [{ pid: 'P1', date: '2026-11-15', amount_vnd: '30000000', method: 'THU TIỀN', reference: '' }] }), '2026-10', '2026-11');
  assert.deepEqual(nhieuThang.checks(doc), []);
  assert.deepEqual(doc.columns.map(column => column.code), ['LUMP_SUM', 'VAT']);
  assert.deepEqual(doc.rows.map(row => row.cells.VAT), [6400000n, 0n, 4000000n]);
  assert.deepEqual([doc.total.amount, doc.paid, doc.outstanding], [200400000n, 30000000n, 170400000n]);
  const counted = recount(read(excel.files(doc)['xl/worksheets/sheet1.xml']));
  for (const item of counted) assert.equal(item.counted, item.written, `${item.ref} =${item.formula}`);
  assert.equal(counted.find(item => item.formula.includes('-')).counted, 170400000n);
  assert.ok(inAn.pagesHtml(doc, inAn.whole(doc)).includes('170,400,000'));
});

test('Phát sinh không nằm trên bảng container thành dòng Adjustments, chuyến chưa giá để trống Amount', () => {
  const ledger = book({ months: [month('2026-10', 0, 138000000, 0, 1), month('2026-11', 138000000, 80000000, 0, 1)],
    trips: [trip('2026-10-02', 70000000), trip('2026-10-09', 70000000), trip('2026-11-03', 80000000), trip('2026-11-04', null)], receipts: [], outgoing_offsets: [], legacy_rows: [] });
  const doc = build(ledger, '2026-10', '2026-11');
  assert.deepEqual([doc.adjustments, doc.outstanding, doc.payments.length], [-2000000n, 218000000n, 0]);
  assert.deepEqual(nhieuThang.checks(doc), []);
  const cells = read(excel.files(doc)['xl/worksheets/sheet1.xml']), all = Object.values(cells).map(cell => cell.text);
  assert.ok(all.includes('Adjustments · 本期调整') && !all.includes('Opening balance · 期初余额'));
  for (const item of recount(cells)) assert.equal(item.counted, item.written, `${item.ref} =${item.formula}`);
});

test('File Excel: tổng là công thức tính lại đúng, tháng thu gọn được, bấm tên tháng tới đúng dòng, chữ Hán và tiếng Anh', () => {
  const doc = build(book()), files = excel.files(doc), xml = files['xl/worksheets/sheet1.xml'], cells = read(xml);
  const find = text => Object.entries(cells).filter(([, cell]) => cell.text.startsWith(text)).map(([ref]) => ref);
  assert.equal(excel.title(doc), 'STATEMENT-MAU 1-OCT-DEC');
  assert.equal(excel.baseName(doc), 'Statement-MAU-1-Oct-Dec');
  const counted = recount(cells);
  assert.ok(counted.length > 20);
  for (const item of counted) assert.equal(item.counted, item.written, `${item.ref} =${item.formula}`);
  // Hai dòng Total cùng hàng; còn nợ = hiệu của hai dòng đó.
  const [left, right] = find('Total · 合计'), row = ref => ref.replace(/\D/g, '');
  assert.equal(row(left), row(right));
  const out = counted.find(item => item.formula.includes('-'));
  assert.equal(out.counted, 268000000n);
  assert.deepEqual([...out.formula.matchAll(/\d+/g)].map(match => match[0]), [row(left), row(right)]);
  // Năm chuyến thu gọn được, dòng tháng ở trên; mỗi tháng trong bảng đầu trang bấm tới dòng tháng ở bảng container.
  assert.equal((xml.match(/outlineLevel="1"/g) ?? []).length, 5);
  assert.match(xml, /<outlinePr summaryBelow="0"\/>/);
  const links = [...xml.matchAll(/<hyperlink ref="(\w+)" location="'Statement'!(\w+)"\/>/g)];
  assert.equal(links.length, 3);
  for (const [, from, to] of links) assert.equal(cells[from].text, cells[to].text);
  assert.ok(!/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(Object.values(cells).map(cell => cell.text).join(' ')), 'không có chữ tiếng Việt');
  assert.equal(new Set(xml.match(/<mergeCell ref="[^"]+"/g)).size, xml.match(/<mergeCell ref="[^"]+"/g).length);
});

test('Bản in: tiêu đề, kỳ, loại tiền, từng tháng, từng lần trả, còn nợ và mọi container; ghi chú phiếu không in', () => {
  const html = inAn.pagesHtml(build(book()), inAn.whole(build(book()))), text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const part of ['STATEMENT-', 'Oct – Dec 2026', 'Currency 币种 VND', 'Opening balance · 期初余额 5,000,000', 'Offset · 抵扣', '268,000,000', 'Total, 5 containers', 'PAYMENT INFORMATION']) assert.ok(text.includes(part), part);
  assert.equal(html.split('data-row').length - 1, 5);
  assert.equal(html.split('data-band').length - 1, 3);
  assert.doesNotMatch(text, /Anh Mẫu|Bà Mẫu|Debit Note No/);
});

test('Bản in chia trang: đủ mọi mục đúng một lần, không ngắt sau dòng tên tháng, ô còn nợ không sang trang một mình', () => {
  const doc = build(book()), all = inAn.items(doc);
  const seen = [];
  for (let room = 1; room <= all.length; room++) {
    const pages = v4.paginate(all, (kind, parts) => parts.length <= room - (kind === 'last' || kind === 'single' ? 1 : 0), inAn.cut);
    assert.deepEqual(pages.flatMap(page => page.rows), all, `trang ${room} mục`);
    if (room < 3) continue;   // trang chỉ vừa một, hai mục thì không còn chỗ để giữ
    for (const page of pages) assert.ok(!page.rows.at(-1).band && !page.rows[0].out, `trang ${room} mục`);
    seen.push(pages.length);
  }
  assert.equal(seen.at(-1), 2);
});
