// Dữ liệu giả cho bản bấm thử Sổ khách (THEO-DOI-01 mục 9). Nạp sau ban-thu-shim.js, trước script của trang.
// Một sổ bịa: tháng trước có ba chuyến (một chuyến có phụ phí chưa tính khách, một chuyến thiếu giá) và hai phiếu thu, tháng này một chuyến
// chưa có phiếu, trước nữa là tám tháng mỗi tháng một chuyến đã trả đủ (để thấy sổ nhiều tháng, nhiều loại phụ phí). Tên, số cont, số tiền
// đều giả.
// Ghi phiếu thu, sửa đơn giá và đặt VAT 8% chạy như thật trong RAM tới khi tải lại trang; các lệnh sửa khác không có (shim trả câu báo bản thử).
(() => {
'use strict';
// Trang mở sổ theo ?customer=; bản thử luôn mở sổ giả số 1. Hộp cát không cho đổi địa chỉ thì trang hiện danh sách khách.
try {
  if (!new URLSearchParams(location.search).get('customer')) history.replaceState(null, '', '?customer=1');
} catch (_) {
  // Nguồn mờ của hộp cát chặn replaceState: bấm tên khách trong danh sách không đi đâu, ảnh chụp vẫn dùng đường này.
}
const pad = n => String(n).padStart(2, '0');
const vnDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
const parts = vnDay.format(Date.now()).split('-').map(Number);   // tháng hiện tại theo giờ Việt Nam (DATE-01)
const cur = `${parts[0]}-${pad(parts[1])}-01`;
const prev = parts[1] === 1 ? `${parts[0] - 1}-12-01` : `${parts[0]}-${pad(parts[1] - 1)}-01`;
const back = (month, n) => { const at = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 - n; return `${Math.floor(at / 12)}-${pad(at % 12 + 1)}-01`; };
const older = Array.from({ length: 8 }, (_, index) => back(prev, 8 - index)), allMonths = [...older, prev, cur];
const day = (month, d) => `${month.slice(0, 8)}${pad(d)}`;

const trip = (id, month, d, container, price) => ({ id, month, container, carrier: 'Tàu thử', shipper: 'Chủ hàng thử', event_date: day(month, d),
  origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: price, other_fee_vnd: null, amount_vnd: price, status: 'confirmed',
  is_missing_price: price == null, is_fee_only: false, editable: true, info_editable: true, deleted: false, fee_lines: [] });
const receipt = (id, date, amount) => ({ id, pid: `PH-${pad(id)}`, date, method: 'THU TIỀN', amount_vnd: amount, reference: null,
  voided_by_event: null, void_reason: null,
  allocations: [{ id, month: `${date.slice(0, 7)}-01`, kind: 'debt', amount_vnd: amount, superseded_by_event: null }] });

// Tháng cũ: phụ phí xoay vòng qua các loại trong danh mục, có cả Cước tàu trả hộ.
const OLD_FEES = [[1, '600000'], [6, '350000'], [5, '320000'], [10, '4500000'], [2, '450000']];
const oldTrip = (month, index) => {
  const row = trip(100 + index, month, 12, `DEMU20000${pad(index + 1)}`, String(11000000 + index * 500000));
  const lines = [OLD_FEES[index % 5], OLD_FEES[(index + 2) % 5]].map(([type, amount], at) => ({ id: 1000 + index * 2 + at, fee_type_id: type, amount_vnd: amount, note: null }));
  const fees = lines.reduce((sum, line) => sum + Number(line.amount_vnd), 0);
  return { ...row, other_fee_vnd: String(fees), amount_vnd: String(Number(row.unit_price_vnd) + fees), fee_lines: lines };
};
const oldTrips = older.map(oldTrip);

const book = {
  version: 1,
  trips: [...oldTrips, trip(1, prev, 3, 'DEMU1000001', '12000000'), trip(2, prev, 17, 'DEMU1000002', '15000000'), trip(4, prev, 21, 'DEMU1000004', null),
    { ...trip(3, cur, 2, 'DEMU1000003', '13000000'), other_fee_vnd: '800000', amount_vnd: '13800000',
      fee_lines: [{ id: 31, fee_type_id: 1, amount_vnd: '500000', note: null }, { id: 32, fee_type_id: 5, amount_vnd: '300000', note: null }] }],
  receipts: [...oldTrips.map((row, index) => receipt(101 + index, day(row.month, 26), row.amount_vnd)), receipt(1, day(prev, 10), '10000000'), receipt(2, day(prev, 25), '12000000')],
};

// VAT 8% của sổ: mỗi mốc là một bộ khoản chịu VAT { price, other, except } (xem so-khach-v7-vat-ui.js), dùng từ from_month tới trước mốc
// sau. `base` đi kèm để cột VAT và phiếu báo nợ biết tháng nào có VAT. Tròn từng chuyến.
const EXEMPT = [5, 10];   // Cả chuyến mặc định trừ Bảo hiểm và Cước tàu trả hộ
const NONE = { price: false, other: false, except: [] };
let vat = [];
// Sổ được đọc trước khi script của trang nạp nên không gọi model.
const setAt = month => vat.filter(row => row.from_month <= month).sort((x, y) => x.from_month.localeCompare(y.from_month)).at(-1) ?? NONE;
const isTaxed = (set, type) => set.other !== set.except.includes(type);
const isOn = set => set.price || set.other || set.except.length > 0;
const vat8 = value => (value < 0n ? -((-value * 8n + 50n) / 100n) : (value * 8n + 50n) / 100n);
const feeSum = (row, keep = () => true) => row.fee_lines.filter(keep).reduce((s, line) => s + BigInt(line.amount_vnd), 0n);
const rowVat = (row, set) => (row.unit_price_vnd == null ? null
  : vat8((set.price ? BigInt(row.unit_price_vnd) : 0n) + feeSum(row, line => isTaxed(set, line.fee_type_id))));
const withVat = row => {
  const set = setAt(row.month), tax = rowVat(row, set);
  return tax === null ? row : { ...row, vat_vnd: isOn(set) ? String(tax) : null, amount_vnd: String(BigInt(row.unit_price_vnd) + feeSum(row) + tax) };
};

// Dòng tháng như máy chủ: phát sinh = Thành tiền chuyến, đã thu = phiếu chưa hủy theo ngày thu, nợ cộng dồn từ tháng đầu.
function months() {
  let prior = 0n;
  return allMonths.map(month => {
    const charges = book.trips.filter(t => t.month === month).map(withVat).reduce((s, t) => s + BigInt(t.amount_vnd ?? 0), 0n);
    const received = book.receipts.filter(r => r.voided_by_event == null && `${r.date.slice(0, 7)}-01` === month)
      .reduce((s, r) => s + BigInt(r.amount_vnd), 0n);
    const end = prior + charges - received;
    const row = { month, prior_months_vnd: String(prior), charges_vnd: String(charges), received_vnd: String(received),
      end_of_month_vnd: String(end), outstanding_vnd: '0' };
    prior = end;
    return row;
  });
}
// Câu hỏi phụ phí phát sinh của chuyến 2 (PS-O-KHAC-01): bảng chi phí có một khoản, sổ chưa tính.
const asks = [{ key: 'hoi-2', source_row: 2, container: 'DEMU1000002', date: day(prev, 17), month: prev.slice(0, 7), bill_month: `${prev.slice(5, 7)}/${prev.slice(0, 4)}`,
  ps_source: 'Bảng thử', target_kind: 'trip', target_id: 2, status: 'WEB_NO_FEE', keepable: true, ps_total: '700000', web_total: '0', before: [], after: [],
  message: 'Chuyến có phụ phí chưa tính.', source_fingerprint: 'c'.repeat(64) }];
const ledger = () => {
  const rows = months();
  return { status: 'active', customer_id: 1, version: book.version, demo: true, today_month: cur,
    // Bốn cột phụ phí riêng (tên giả, giống độ dài tên thật) để thấy cách chia bề ngang cột (SO-GON-08 gói 3).
    fee_columns: [...shared.map(id => ({ fee_type_id: id })), ...own.map(id => ({ fee_type_id: id, book: true }))],
    // Tháng trước khóa đối với máy; người vẫn sửa được (BO-KHOA-THANG-01).
    month_locks: allMonths.map(month => ({ month, locked: month !== cur })), vat, vat_exempt: EXEMPT, months: rows,
    total_outstanding_vnd: rows.at(-1).end_of_month_vnd, trips: book.trips.map(withVat), adjustments: [], opening: [], source_exceptions: [],
    receipts: book.receipts, outgoing_offsets: [], legacy_rows: [],
    ps_fees: { snapshot_sha256: 'b'.repeat(64), ready_count: 0, ready: [], waived: [], review_count: asks.length, review: asks },
    sheet_sync: { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 0, items: [] } };
};
// Cột phụ phí (COT-PHU-PHI-02, 03): bộ chung mọi sổ rồi cột riêng của sổ này; đổi được bằng menu trên tên cột.
let shared = [1, 2, 3, 4], own = [];
const feeTypes = [
  ...['Lưu bãi', 'Health + KĐ', 'Phí hủy', 'Sửa bill', 'Bảo hiểm', 'Cân hàng'].map((name, index) => ({ id: index + 1, name, kind: 'service',
    sign: 'positive', system_key: null, active: true, sort: index + 1 })),
  { id: 10, name: 'Cước tàu trả hộ', kind: 'pass_through', sign: 'positive', system_key: null, active: true, sort: 7 },
  { id: 7, name: 'Khác', kind: 'service', sign: 'positive', system_key: 'other', active: true, sort: 100 },
  { id: 9, name: 'Cước tàu', kind: 'pass_through', sign: 'negative', system_key: 'ocean', active: true, sort: 99 },
  { id: 8, name: 'Giảm trừ', kind: 'service', sign: 'negative', system_key: 'discount', active: true, sort: 101 },
];

BanThu.on('GET', '/api/v7/customers', () => ({ customers: [{ id: 1, name: 'Khách Thử', commodity: 'Sầu riêng', transport_mode: 'CANG', status: 'active' }], demo: true }));
BanThu.on('GET', '/api/v7/ledger', ledger);
// Cấn trừ từ sổ khác (menu Thao tác khác): một sổ giả đang dư để xem ô Lấy từ sổ; bản thử không ghi được cặp cấn trừ.
BanThu.on('GET', '/api/v7/offset-sources', () => ({ demo: true, sources: [{ customer_id: 2, name: 'Khách Thử Hai', commodity: 'Sầu riêng', version: 1,
  outstanding_vnd: '-20000000', available_credit_vnd: '20000000' }] }));
BanThu.on('GET', '/api/v7/ledger/events', () => ({ customer_id: 1, version: book.version, events: [] }));
BanThu.on('GET', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/client-log', () => ({ ok: true }));
BanThu.on('GET', '/api/v7/hoi', () => ({ bat: false }));
BanThu.on('GET', '/api/v7/fee-types', () => ({ fee_types: feeTypes }));
BanThu.on('GET', '/api/v7/company-info', () => ({ available: false }));
BanThu.on('GET', '/api/v7/receipt-images', () => ({ images: [] }));
BanThu.on('GET', '/api/v7/receipt-book', () => ({ days: [], undated: [] }));
BanThu.on('GET', '/api/v7/price-table/status', () => ({ customer_id: 1, version: book.version, has_table: false, trips: [],
  ready_count: 0, ready_total_vnd: '0', ready_months: [], reapply_count: 0 }));
BanThu.on('POST', '/api/v7/fee-columns', body => { shared = [...body.fee_type_ids]; own = own.filter(id => !shared.includes(id)); return { fee_columns: shared }; });
BanThu.on('POST', '/api/v7/books/fee-columns', body => { own = [...body.fee_type_ids]; book.version += 1; return { fee_columns: own, version: book.version }; });
// Ghi phiếu thu: phiếu vào tháng của ngày thu, trừ nợ đúng tháng đó (bản thử không phân bổ theo nợ cũ trước như máy chủ).
BanThu.on('POST', '/api/v7/receipts', body => {
  if (!/^\d+$/.test(String(body?.amount_vnd ?? '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(body?.date ?? ''))) {
    throw BanThu.fail(422, 'BAD_RECEIPT', 'Bản thử cần ngày thu và số tiền nguyên.');
  }
  const id = book.receipts.length + 1;
  book.receipts.push({ ...receipt(id, body.date, String(body.amount_vnd)), method: body.method || 'THU TIỀN', reference: body.reference ?? null });
  book.version += 1;
  return { pid: `PH-${pad(id)}`, receipt_id: id, version: book.version, allocations: book.receipts.at(-1).allocations };
});
// Hộp VAT 8%: số xem trước và lệnh lưu dùng chung một phép. `months` là các tháng được chọn, `later` là mọi tháng sau tháng này.
const SAMPLE_NOTE = { 5: 'Giá đã gồm VAT', 10: 'Trả hộ hãng tàu' };
const same = (a, b) => a.price === b.price && a.other === b.other && [...a.except].sort().join() === [...b.except].sort().join();
const next = back(cur, -1);
const pickSet = ({ price, other, except }) => ({ price, other, except });
const PRESETS = { none: NONE, price: { ...NONE, price: true }, row: { price: true, other: true, except: EXEMPT } };
// Danh sách khoản: loại có trong sổ và hai loại mặc định không chịu VAT.
const listed = () => [...new Set([...EXEMPT, ...book.trips.flatMap(row => row.fee_lines.map(line => line.fee_type_id))])];
// Cài đặt mới của một tháng: chọn nhanh thay cả bộ, rồi chỉ đổi khoản được bấm.
function applyTo(current, { preset, on, off }) {
  let set = pickSet(preset ? PRESETS[preset] : current);
  for (const [ids, value] of [[on, true], [off, false]]) for (const id of ids) {
    if (id === 'price') set = { ...set, price: value };
    else if (id === 'other') set = { ...set, other: value, except: [...new Set([...listed(), ...set.except])].filter(type => isTaxed(set, type) !== value) };
    else if (isTaxed(set, Number(id)) !== value) set = { ...set, except: set.except.includes(Number(id)) ? set.except.filter(type => type !== Number(id)) : [...set.except, Number(id)] };
  }
  return set;
}
function vatPreview({ months: chosen, later, ...change }) {
  const rows = book.trips.filter(row => chosen.includes(row.month) && row.unit_price_vnd != null);
  const total = pick => rows.reduce((s, row) => s + rowVat(row, pick(row)), 0n), before = total(row => setAt(row.month)), newSet = row => applyTo(setAt(row.month), change), after = total(newSet);
  const used = listed();
  const items = [{ key: 'price', name: 'Đơn giá', amount_vnd: String(rows.reduce((s, row) => s + BigInt(row.unit_price_vnd), 0n)) },
    ...feeTypes.filter(type => used.includes(type.id)).map(type => ({ key: String(type.id), name: type.name, note: SAMPLE_NOTE[type.id],
      amount_vnd: String(rows.reduce((s, row) => s + feeSum(row, line => line.fee_type_id === type.id), 0n)) })),
    { key: 'other', name: 'Loại phí thêm sau này', amount_vnd: null }];
  const typed = rows.filter(row => newSet(row).price && !setAt(row.month).price && row.fee_lines.some(line => BigInt(line.amount_vnd) === vat8(BigInt(row.unit_price_vnd)))).length;
  const owed = BigInt(ledger().total_outstanding_vnd);
  return { months: chosen, later, items, typed_rows: typed, vat_before_vnd: String(before), vat_after_vnd: String(after),
    total_before_vnd: String(owed), total_after_vnd: String(owed + after - before) };
}
BanThu.on('GET', '/api/v7/books/vat/preview', (_, query) => vatPreview({ months: query.get('months').split(',').filter(Boolean), later: query.get('later') === 'true',
  preset: query.get('preset') || null, on: query.get('on').split(',').filter(Boolean), off: query.get('off').split(',').filter(Boolean) }));
BanThu.on('POST', '/api/v7/books/vat', body => {
  const wanted = month => (month === next ? body.later : body.months.includes(month)) ? applyTo(setAt(month), body) : pickSet(setAt(month));
  const plan = [...allMonths, next].map(month => [month, wanted(month)]);
  if (plan.every(([month, value]) => same(value, setAt(month)))) throw BanThu.fail(409, 'NO_CHANGE', 'Nội dung không thay đổi.');
  vat = plan.filter(([, value], index) => !same(value, plan[index - 1]?.[1] ?? NONE))
    .map(([month, value]) => ({ from_month: month, ...value, rate_pct: 8, base: !isOn(value) ? 'none' : same(value, { ...NONE, price: true }) ? 'price' : 'row' }));
  book.version += 1;
  return { months: body.months, later: body.later, rate_pct: 8, reallocated: [], version: book.version };
});
// Sửa đơn giá ở tháng nào cũng ghi ngay: Thành tiền = đơn giá + phụ phí đang có.
BanThu.on('POST', '/api/v7/trips/price', body => {
  const row = book.trips.find(item => item.id === body?.trip_id);
  if (!row || !/^\d+$/.test(String(body.unit_price_vnd ?? ''))) throw BanThu.fail(422, 'BAD_PRICE', 'Bản thử cần đơn giá là số tiền nguyên.');
  const fees = row.fee_lines.reduce((s, line) => s + BigInt(line.amount_vnd), 0n);
  Object.assign(row, { unit_price_vnd: String(body.unit_price_vnd), amount_vnd: String(BigInt(body.unit_price_vnd) + fees), is_missing_price: false });
  book.version += 1;
  return { version: book.version };
});
})();
