// Dữ liệu giả cho bản bấm thử Sổ khách (THEO-DOI-01 mục 9). Nạp sau ban-thu-shim.js, trước script của trang.
// Một sổ bịa: tháng trước có một dòng sổ gốc, ba chuyến (một chuyến có phụ phí chưa tính khách, một chuyến thiếu giá) và hai phiếu thu, tháng này
// một chuyến chưa có phiếu. Chuyến đầu của tháng trước và chuyến của tháng này có ghi chú. Tên, số cont, số tiền đều giả.
// Ghi phiếu thu, sửa đơn giá, ghi chú chuyến và đặt VAT 8% chạy như thật trong RAM tới khi tải lại trang; các lệnh sửa khác không có (shim trả câu
// báo bản thử).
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
const day = (month, d) => `${month.slice(0, 8)}${pad(d)}`;

const trip = (id, month, d, container, price) => ({ id, month, container, carrier: 'Tàu thử', shipper: 'Chủ hàng thử', event_date: day(month, d),
  origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: price, other_fee_vnd: null, amount_vnd: price, status: 'confirmed',
  is_missing_price: price == null, is_fee_only: false, editable: true, info_editable: true, deleted: false, fee_lines: [], cell_notes: {} });
const receipt = (id, date, amount) => ({ id, pid: `PH-${pad(id)}`, date, method: 'THU TIỀN', amount_vnd: amount, reference: null,
  voided_by_event: null, void_reason: null,
  allocations: [{ id, month: `${date.slice(0, 7)}-01`, kind: 'debt', amount_vnd: amount, superseded_by_event: null }] });

// Ghi chú của từng ô (GHI-CHU-CHUYEN-01).
const note = (text, by, date) => ({ text, by, at: `${date}T09:00:00+07:00` });
const old = { id: 5, month: prev, kind: 'trip', editable: true, source_total_vnd: '9000000', vat_vnd: null, fee_lines: [], cell_notes: {},
  display: { row: 5, stt: '1', container: 'DEMU1000005', carrier: 'Tàu thử', shipper: 'Chủ hàng thử', date: day(prev, 1), from: 'Nơi A', to: 'Nơi B',
    unit_price: '9000000', fee_vnd: '', flags: [] },
  current: { month: prev, event_date: day(prev, 1), container: 'DEMU1000005', carrier: 'Tàu thử', shipper: 'Chủ hàng thử', origin: 'Nơi A', destination: 'Nơi B',
    unit_price_vnd: '9000000', other_fee_vnd: null, counted_vnd: '9000000', deleted: false } };
const book = {
  version: 1, legacy: [old], events: [],
  trips: [trip(1, prev, 3, 'DEMU1000001', '12000000'), trip(2, prev, 17, 'DEMU1000002', '15000000'), trip(4, prev, 21, 'DEMU1000004', null),
    { ...trip(3, cur, 2, 'DEMU1000003', '13000000'), other_fee_vnd: '800000', amount_vnd: '13800000',
      fee_lines: [{ id: 31, fee_type_id: 1, amount_vnd: '500000', note: null }, { id: 32, fee_type_id: 5, amount_vnd: '300000', note: null }] }],
  receipts: [receipt(1, day(prev, 10), '10000000'), receipt(2, day(prev, 25), '12000000')],
};
book.trips[0].cell_notes = { amount_vnd: note('Khách hẹn trả riêng chuyến này sau Tết.', 'Lan', day(prev, 4)) };
book.trips[3].cell_notes = { 'fee:1': note('Đổi vỏ ở bãi khác, chờ hóa đơn.\nHỏi lại hãng tàu trước khi gửi debit.', 'Minh', cur), route: note('Khách dặn đi đường tránh.', 'Lan', cur) };

// VAT 8% của sổ (VAT-SO-01/02): cùng phép với máy chủ (_row_vat): trên đơn giá, hoặc trên cả chuyến trừ Bảo hiểm (loại 5); tròn từng chuyến.
let vat = [];
// Cách tính của một tháng: mốc cuối có from_month ≤ tháng (như model.vatAt; sổ được đọc trước khi script của trang nạp nên không gọi model).
const baseAt = month => {
  const base = vat.filter(row => row.from_month <= month).sort((x, y) => x.from_month.localeCompare(y.from_month)).at(-1)?.base;
  return base === 'price' || base === 'row' ? base : null;
};
const vat8 = value => (value * 8n + 50n) / 100n;
const feeSum = (row, keep = () => true) => row.fee_lines.filter(keep).reduce((s, line) => s + BigInt(line.amount_vnd), 0n);
function rowVat(row, base) {
  if (row.unit_price_vnd == null) return null;
  const price = BigInt(row.unit_price_vnd);
  return base === 'price' ? vat8(price) : base === 'row' ? vat8(price + feeSum(row, line => line.fee_type_id !== 5)) : 0n;
}
const withVat = row => {
  const base = baseAt(row.month), tax = rowVat(row, base);
  return tax === null ? row : { ...row, vat_vnd: base ? String(tax) : null, amount_vnd: String(BigInt(row.unit_price_vnd) + feeSum(row) + tax) };
};
// Dòng sổ gốc tính cùng phép với chuyến web.
const asTrip = row => ({ month: row.month, unit_price_vnd: row.current.unit_price_vnd, fee_lines: row.fee_lines });
const oldWithVat = row => {
  const { vat_vnd: tax = null, amount_vnd: total = row.current.counted_vnd } = withVat(asTrip(row));
  return { ...row, vat_vnd: tax, current: { ...row.current, counted_vnd: total } };
};

// Dòng tháng như máy chủ: phát sinh = Thành tiền chuyến, đã thu = phiếu chưa hủy theo ngày thu, nợ cộng dồn từ tháng đầu.
function months() {
  let prior = 0n;
  return [prev, cur].map(month => {
    const charges = [...book.trips.map(withVat).map(t => [t.month, t.amount_vnd]), ...book.legacy.map(oldWithVat).map(t => [t.month, t.current.counted_vnd])]
      .filter(([key]) => key === month).reduce((s, [, amount]) => s + BigInt(amount ?? 0), 0n);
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
    month_locks: [{ month: prev, locked: true }, { month: cur, locked: false }], vat, months: rows,
    total_outstanding_vnd: rows.at(-1).end_of_month_vnd, trips: book.trips.map(withVat), adjustments: [], opening: [], source_exceptions: [],
    receipts: book.receipts, outgoing_offsets: [], legacy_rows: book.legacy.map(oldWithVat),
    ps_fees: { snapshot_sha256: 'b'.repeat(64), ready_count: 0, ready: [], waived: [], review_count: asks.length, review: asks },
    sheet_sync: { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 0, items: [] } };
};
// Cột phụ phí (COT-PHU-PHI-02, 03): bộ chung mọi sổ rồi cột riêng của sổ này; đổi được bằng menu trên tên cột.
let shared = [1, 2, 3, 4], own = [];
const feeTypes = [
  ...['Lưu bãi', 'Health + KĐ', 'Phí hủy', 'Sửa bill', 'Bảo hiểm', 'Cân hàng'].map((name, index) => ({ id: index + 1, name, kind: 'service',
    sign: 'positive', system_key: null, active: true, sort: index + 1 })),
  { id: 7, name: 'Khác', kind: 'service', sign: 'positive', system_key: 'other', active: true, sort: 100 },
  { id: 9, name: 'Cước tàu', kind: 'pass_through', sign: 'negative', system_key: 'ocean', active: true, sort: 99 },
  { id: 8, name: 'Giảm trừ', kind: 'service', sign: 'negative', system_key: 'discount', active: true, sort: 101 },
];

BanThu.on('GET', '/api/v7/customers', () => ({ customers: [{ id: 1, name: 'Khách Thử', commodity: 'Sầu riêng', transport_mode: 'CANG', status: 'active' }], demo: true }));
BanThu.on('GET', '/api/v7/ledger', ledger);
// Cấn trừ từ sổ khác (menu Thao tác khác): một sổ giả đang dư để xem ô Lấy từ sổ; bản thử không ghi được cặp cấn trừ.
BanThu.on('GET', '/api/v7/offset-sources', () => ({ demo: true, sources: [{ customer_id: 2, name: 'Khách Thử Hai', commodity: 'Sầu riêng', version: 1,
  outstanding_vnd: '-20000000', available_credit_vnd: '20000000' }] }));
BanThu.on('GET', '/api/v7/ledger/events', () => ({ customer_id: 1, version: book.version, events: book.events }));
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
// Hộp VAT 8%: số xem trước và lệnh lưu dùng chung một phép, mốc mới chỉ đổi tới trước mốc kế tiếp.
function vatPreview(month, base) {
  const until = vat.map(row => row.from_month).filter(from => from > month).sort()[0] ?? null;
  const months = [prev, cur].filter(key => key >= month && (!until || key < until)).map(key => {
    const priced = list => list.filter(row => row.month === key && row.unit_price_vnd != null), web = priced(book.trips), legacy = priced(book.legacy.map(asTrip)), rows = [...web, ...legacy];
    const total = pick => String(rows.reduce((s, row) => s + rowVat(row, pick), 0n));
    return { month: key, locked: key !== cur, web_rows: web.length, legacy_rows: legacy.length, vat_before_vnd: total(baseAt(key)), vat_after_vnd: total(base),
      typed_rows: baseAt(key) || base === 'none' ? 0 : rows.filter(row => row.fee_lines.some(line => BigInt(line.amount_vnd) === vat8(BigInt(row.unit_price_vnd)))).length };
  });
  const delta = months.reduce((s, row) => s + BigInt(row.vat_after_vnd) - BigInt(row.vat_before_vnd), 0n), owed = BigInt(ledger().total_outstanding_vnd);
  return { from_month: month, base, until_month: until, months, delta_vnd: String(delta), typed_rows: months.reduce((s, row) => s + row.typed_rows, 0),
    total_before_vnd: String(owed), total_after_vnd: String(owed + delta) };
}
BanThu.on('GET', '/api/v7/books/vat/preview', (_, query) => vatPreview(query.get('month'), query.get('base')));
BanThu.on('POST', '/api/v7/books/vat', body => {
  if ((baseAt(body.month) ?? 'none') === body.base) throw BanThu.fail(409, 'NO_CHANGE', 'Nội dung không thay đổi.');
  vat = [...vat, { from_month: body.month, base: body.base, rate_pct: 8 }];
  book.version += 1;
  return { from_month: body.month, base: body.base, rate_pct: 8, reallocated: [], version: book.version };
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
// Ghi chú của một ô: ghi, sửa, bỏ (chữ rỗng); số tiền không đổi, Lịch sử có chữ trước và sau. Tới khi máy chủ có đường này thì chỉ chạy ở bản thử.
BanThu.on('POST', '/api/v7/trips/note', body => {
  const web = body?.target?.trip_id != null, id = body?.target?.trip_id ?? body?.target?.legacy_row_id;
  const row = (web ? book.trips : book.legacy).find(item => item.id === id), text = String(body?.note ?? '').trim();
  if (!row) throw BanThu.fail(404, 'ROW_NOT_FOUND', 'Không thấy chuyến này trong sổ.');
  if (text.length > 500) throw BanThu.fail(422, 'NOTE_TOO_LONG', 'Ghi chú dài quá 500 ký tự.');
  if (!body?.field) throw BanThu.fail(422, 'BAD_FIELD', 'Thiếu tên ô của ghi chú.');
  const { [body.field]: old, ...others } = row.cell_notes;
  if (text === (old?.text ?? '')) throw BanThu.fail(409, 'NO_CHANGE', 'Ghi chú không đổi.');
  const at = `${new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).replace(' ', 'T')}+07:00`;   // giờ Việt Nam (DATE-01)
  const side = value => ({ id, field: 'cell_note', cell: body.field, value, ...(web ? {} : { container: row.current.container, month: row.month }) });
  book.events.unshift({ id: book.events.length + 1, kind: web ? 'trip_edit' : 'legacy_edit', actor: 'ban', actor_name: 'Bạn', at,
    before: { [web ? 'trip' : 'legacy']: side(old?.text ?? null) }, after: { [web ? 'trip' : 'legacy']: side(text || null) } });
  row.cell_notes = text ? { ...others, [body.field]: { text, by: 'Bạn', at } } : others;
  book.version += 1;
  return { version: book.version };
});
})();
