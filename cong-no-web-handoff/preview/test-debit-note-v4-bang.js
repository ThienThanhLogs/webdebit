/* DEBIT-THONG-TIN-IN-01: ba khối thông tin sẽ in, bảng gọn và dòng chân của hộp Debit note màn rộng. Luật chung: chỗ nào file in
 * [Tên trường] thì màn phải nói; bảng gọn chỉ được bỏ cột phí mà cả chứng từ không có số; dữ liệu giả. */
const test = require('node:test');
const assert = require('node:assert/strict');
const bang = require('./debit-note-v4-bang.js');

const row = (no, cells, more = {}) => ({ no, feeOnly: false, container: `TSTU100000${no}`, line: 'COSCO', shipper: 'CHU HANG THU', date: '2026-09-04', place: { text: 'Kho Thu', cn: '测试仓' }, pod: { text: 'Shekou', cn: '' },
  cells, amount: Object.values(cells).reduce((sum, value) => sum + (value ?? 0n), 0n), ...more });
const column = (code, en = code) => ({ code, en });
const make = (rows, columns, more = {}) => ({ rows, columns, showPlaceCn: true, number: 'HTH-2609-001', company: { name: 'CONG TY THU', address: '1 Duong Thu', taxId: '0000000001' }, payment: {}, customer: {}, showAccount: false,
  total: { cells: Object.fromEntries(columns.map(({ code }) => [code, rows.reduce((sum, item) => sum + (item.cells[code] ?? 0n), 0n)])), amount: rows.reduce((sum, item) => sum + (item.amount ?? 0n), 0n), count: rows.filter(item => !item.feeOnly).length }, ...more });
// Chữ nhìn thấy: ghép các đoạn nằm ngoài thẻ, bỏ câu chỉ dành cho trình đọc màn hình.
const visible = html => html.split(/<span class="cn-sr">[^<]*<\/span>|<[^>]*>/).join('');
const text = html => [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map(([, row]) => [...row.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/g)].map(([, cell]) => visible(cell)));

test('Bảng gọn: bỏ cột phí trống cả tháng, giữ Unit price và VAT; ô không có phí là "—", phí bằng 0 là "0"; ngày dd/mm; tên Trung đi kèm nơi đóng', () => {
  const doc = make([row(1, { LUMP_SUM: 30000000n, STORAGE: 0n, VAT: 0n }), row(2, { LUMP_SUM: 31000000n, STORAGE: 1500000n, HC_FEE: 0n, VAT: 0n }), row(3, { LUMP_SUM: 32000000n, VAT: 0n })],
    [column('LUMP_SUM', 'Unit price'), column('STORAGE', 'Storage'), column('HC_FEE', 'HC fee'), column('VAT', 'VAT 8%')]);
  const [head, one, two, three, total] = text(bang.table(doc));
  assert.deepEqual(head, ['No.', 'Container no.', 'Line', 'Shipper', 'Loading date', 'Loading place', 'POD', 'Unit price', 'Storage', 'VAT 8%', 'Amount']);
  assert.deepEqual(one, ['1', 'TSTU1000001', 'COSCO', 'CHU HANG THU', '04/09', 'Kho Thu测试仓', 'Shekou', '30.000.000', '0', '0', '30.000.000']);
  assert.deepEqual([two[8], three[8]], ['1.500.000', '—']);
  assert.deepEqual(total, ['3 container', '93.000.000', '1.500.000', '0', '94.500.000']);
  assert.match(bang.foot(doc), /File in thêm 1 cột phí trống theo mẫu/);
  assert.doesNotMatch(bang.table({ ...doc, showPlaceCn: false }), /测试仓/);
});

test('Chuyến chưa có giá ghi "Thiếu giá", Amount trống như trên file, phí của nó vẫn hiện; sổ không in cột Unit price thì nhãn nằm ở Amount', () => {
  const missing = row(1, { LUMP_SUM: null, STORAGE: 500000n }, { amount: null, missingPrice: true });
  const doc = make([missing, row(2, { LUMP_SUM: 31000000n, STORAGE: 0n })], [column('LUMP_SUM', 'Unit price'), column('STORAGE', 'Storage')]);
  assert.deepEqual(text(bang.table(doc))[1].slice(7), ['Thiếu giá', '500.000', '']);
  // Cả tháng chưa có giá: tổng là "—" như file in "–", không phải 0.
  const none = make([missing, row(2, { LUMP_SUM: null, STORAGE: null }, { amount: null, missingPrice: true })], doc.columns);
  assert.deepEqual(text(bang.table(none)).at(-1), ['2 container', '—', '500.000', '—']);
  const split = make([row(1, { CUSTOMS: null }, { amount: null, missingPrice: true }), row(2, { CUSTOMS: 6500000n })], [column('CUSTOMS', 'Customs service')]);
  assert.deepEqual(text(bang.table(split))[1].slice(7), ['—', 'Thiếu giá']);
});

test('Phí lẻ và điều chỉnh cả tháng: một dòng nhãn như trên file, không số thứ tự, không đơn giá; số âm dấu trừ', () => {
  const doc = make([row(1, { LUMP_SUM: 31000000n }), row(null, { OTHER: -2000000n }, { feeOnly: true, note: 'Giam gia', date: null, place: { text: '', cn: '' }, pod: { text: '', cn: '' } })], [column('LUMP_SUM', 'Unit price'), column('OTHER', 'Other fees')]);
  const html = bang.table(doc), lines = text(html);
  assert.deepEqual(lines[2], ['', 'Additional charge · 附加费用 · Giam gia', '', '', '', '', '−2.000.000', '−2.000.000']);
  assert.deepEqual(lines.at(-1), ['1 container', '31.000.000', '−2.000.000', '29.000.000']);
  // Ô gộp đúng số cột nên mọi dòng cùng tổng số cột.
  const spans = [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map(([, cells]) => [...cells.matchAll(/<t[dh]([^>]*)>/g)].reduce((sum, [, attrs]) => sum + Number(attrs.match(/colspan="(\d+)"/)?.[1] ?? 1), 0));
  assert.equal(new Set(spans).size, 1, String(spans));
});

test('Sổ có tên tàu, Consignee, cước tàu trả hộ: cùng bộ cột với file; cột đối chiếu chữ nhạt, có lời nhắc không cộng', () => {
  const doc = make([row(1, { CUSTOMS: 6500000n }, { vessel: 'TAU THU N099', etd: '2026-09-05', eta: '2026-09-09', consignee: 'KHACH THU', ocean: 20000000n })], [column('CUSTOMS', 'Customs service'), { ...column('OCEAN_FREIGHT', 'Ocean freight'), memo: true }],
    { vessel: true, consignee: true });
  doc.total.cells.OCEAN_FREIGHT = 20000000n;
  const html = bang.table(doc), [head, one] = text(html);
  assert.deepEqual(head, ['No.', 'Container no.', 'Vessel', 'Consignee', 'Loading date', 'ETD', 'ETA', 'Loading place', 'POD', 'Customs service', 'Ocean freight', 'Amount']);
  assert.deepEqual([one[2], one[3], one[5], one[6], one[10], one[11]], ['TAU THU N099', 'KHACH THU', '05/09', '09/09', '20.000.000', '6.500.000']);
  assert.match(html, /is-memo" title="Chỉ để đối chiếu, không cộng vào Amount"/);
});

test('Ba khối: chỗ nào file còn in [Tên trường] thì khối nói ra, kể cả đã chọn tài khoản mà thiếu SWIFT; chữ trên Sheet được thoát HTML', () => {
  const doc = make([], [], { payment: { beneficiary: 'CHU TK <b>', bank: 'NH THU', account: '0381000123456', swift: null, accountLabelEn: 'USD Account' } });
  const { issuer, account, bill } = bang.blocks(doc, { account: true });
  assert.deepEqual([issuer.empty, issuer.name, issuer.detail], [false, 'CONG TY THU', '1 Duong Thu · <span>MST 0000000001</span>']);
  assert.deepEqual([account.empty, account.name, account.detail], [false, 'CHU TK <b>', '<strong>0 381 000 123 456</strong> USD<br>NH THU · <em>file in [SWIFT code]</em>']);
  assert.deepEqual([bill.empty, bill.detail], [true, 'Để trống thì file in [Customer legal name & address]']);
  const bare = bang.blocks(make([], [], { company: {} }), { noAccount: 'Cty <Thu>' });
  assert.deepEqual([bare.issuer.empty, bare.account.empty], [true, true]);
  assert.match(bare.account.detail, /^Cty &lt;Thu&gt; chưa có tài khoản ở cột ngân hàng trên Sheet\.<br>Để trống thì file in \[Account no\.\]$/);
  assert.equal(bang.blocks(make([], []), { bill: { name: 'KHACH', address: '<i>1 Duong</i>', taxId: null } }).bill.detail, '&lt;i&gt;1 Duong&lt;/i&gt;');
});

test('Số tài khoản: viết liền thì tách nhóm ba, đã có dấu cách hay có chữ thì giữ nguyên', () => {
  assert.deepEqual(['1234567890', '8000 008', 'VN00ABC123', '000123', null].map(bang.grouped), ['1 234 567 890', '8000 008', 'VN00ABC123', '000123', '']);
});

test('Dòng chân: lời nhắc đứng đầu; có in ACCOUNT STATUS thì hiện phép tính, điều chỉnh âm là phép trừ; máy chủ thiếu số thì "—"', () => {
  const account = { opening: 5000000n, thisNote: 31000000n, adjustments: -1000000n, payments: 20000000n, outstanding: 15000000n };
  const doc = make([row(1, { LUMP_SUM: 31000000n })], [column('LUMP_SUM')], { account, showAccount: true });
  assert.equal(visible(bang.foot(doc, ['chưa gồm 1 dòng chưa ghi kho', '1 chuyến chưa có giá'])),
    'chưa gồm 1 dòng chưa ghi kho · 1 chuyến chưa có giáHTH-2609-001Nợ trước 5.000.000 + kỳ này 31.000.000 − điều chỉnh 1.000.000 − đã thu 20.000.000 = còn nợ 15.000.000');
  assert.match(visible(bang.foot({ ...doc, account: { ...account, opening: null, adjustments: 0n } })), /Nợ trước — \+ kỳ này 31\.000\.000 − đã thu/);
  assert.doesNotMatch(bang.foot({ ...doc, showAccount: false }), /Nợ trước/);
});
