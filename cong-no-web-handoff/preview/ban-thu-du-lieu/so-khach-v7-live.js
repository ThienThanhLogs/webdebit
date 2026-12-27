// Dữ liệu giả cho bản bấm thử Sổ khách (THEO-DOI-01 mục 9). Nạp sau ban-thu-shim.js, trước script của trang.
// Một sổ bịa: tháng trước có hai dòng sổ gốc (dòng sau là phí lẻ, không số container), ba chuyến (một chuyến có phụ phí chưa tính khách, một chuyến thiếu giá) và hai phiếu thu, tháng này
// mười một chuyến (chín chuyến có phụ phí), chưa có phiếu. Chuyến đầu của tháng trước và chuyến đầu của tháng này có ghi chú. Tên, số cont, số tiền đều giả.
// Ghi phiếu thu, sửa đơn giá, ô chữ, phụ phí (thêm, sửa, xóa, cả thêm loại mới), đặt VAT, bỏ VAT của một chuyến và ghi chú chuyến chạy như thật trong RAM tới khi tải lại trang; các lệnh sửa khác
// không có (shim trả câu báo bản thử).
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
const allMonths = [prev, cur];
const day = (month, d) => `${month.slice(0, 8)}${pad(d)}`;

const trip = (id, month, d, container, price) => ({ id, month, container, carrier: 'Tàu thử', shipper: 'Chủ hàng thử', event_date: day(month, d),
  origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: price, other_fee_vnd: null, amount_vnd: price, status: 'confirmed',
  is_missing_price: price == null, is_fee_only: false, editable: true, info_editable: true, deleted: false, fee_lines: [], cell_notes: {}, vat_skip: false });
const receipt = (id, date, amount, note = null) => ({ id, pid: `PH-${pad(id)}`, date, method: 'THU TIỀN', amount_vnd: amount, reference: note,
  voided_by_event: null, void_reason: null,
  allocations: [{ id, month: `${date.slice(0, 7)}-01`, kind: 'debt', amount_vnd: amount, superseded_by_event: null }] });

// Ghi chú của từng ô (GHI-CHU-CHUYEN-01).
const note = (text, by, date) => ({ text, by, at: `${date}T09:00:00+07:00` });
const old = { id: 5, month: prev, kind: 'trip', editable: true, source_total_vnd: '9000000', vat_vnd: null, vat_skip: false, fee_lines: [], cell_notes: {},
  display: { row: 5, stt: '1', container: 'DEMU1000005', carrier: 'Tàu thử', shipper: 'Chủ hàng thử', date: day(prev, 1), from: 'Nơi A', to: 'Nơi B',
    unit_price: '9000000', fee_vnd: '', flags: [] },
  current: { month: prev, event_date: day(prev, 1), container: 'DEMU1000005', carrier: 'Tàu thử', shipper: 'Chủ hàng thử', origin: 'Nơi A', destination: 'Nơi B',
    unit_price_vnd: '9000000', other_fee_vnd: null, counted_vnd: '9000000', deleted: false } };
// Dòng phí lẻ: chỉ có phụ phí, giá gõ vào đây thì chờ ở ô (GIA-DON-VI-01).
const loose = { id: 7, month: prev, kind: 'trip', editable: true, source_total_vnd: '350000', vat_vnd: null, vat_skip: false, cell_notes: {},
  fee_lines: [{ id: 51, fee_type_id: 7, amount_vnd: '350000', note: 'lưu ca' }],
  display: { row: 7, stt: '', container: '', carrier: '', shipper: '', date: day(prev, 26), from: '', to: '', unit_price: '', fee_vnd: '350000', flags: [] },
  current: { month: prev, event_date: day(prev, 26), container: null, carrier: null, shipper: null, origin: null, destination: null,
    unit_price_vnd: null, other_fee_vnd: '350000', counted_vnd: '350000', deleted: false } };
const book = {
  version: 1, legacy: [old, loose], events: [],
  trips: [trip(1, prev, 3, 'DEMU1000001', '12000000'), trip(2, prev, 17, 'DEMU1000002', '15000000'), trip(4, prev, 21, 'DEMU1000004', null),
    { ...trip(3, cur, 2, 'DEMU1000003', '13000000'), other_fee_vnd: '800000', amount_vnd: '13800000',
      fee_lines: [{ id: 31, fee_type_id: 1, amount_vnd: '500000', note: null }, { id: 32, fee_type_id: 5, amount_vnd: '300000', note: null }] },
    trip(5, cur, 5, 'DEMU1000007', '21000000'), trip(6, cur, 6, 'DEMU1000006', null),
    // Tám chuyến có phụ phí ở ô Khác, để thử chọn cả vùng rồi Delete (XOA-PHI-MOT-LENH-01).
    ...[250, 400, 150, 300, 650, 200, 350, 500].map((nghin, n) => ({ ...trip(11 + n, cur, 2, `DEMU10000${11 + n}`, '12000000'),
      other_fee_vnd: `${nghin}000`, amount_vnd: `${12000 + nghin}000`,
      fee_lines: [{ id: 41 + n, fee_type_id: 7, amount_vnd: `${nghin}000`, note: n % 3 ? null : 'lưu ca' }] }))],
  // Tháng trước năm phiếu (hơn ba thì gọn lại sau "Xem cả"), một phiếu ghi chú dài; tháng này chưa có phiếu.
  receipts: [receipt(1, day(prev, 4), '4000000'), receipt(2, day(prev, 10), '2500000', 'UNC'), receipt(3, day(prev, 14), '3500000'),
    receipt(4, day(prev, 19), '5000000', 'Khách chuyển thay cho công ty bên kia đợt hai, trừ vào nợ cũ trước rồi mới tới tháng này, còn dư thì để sang tháng sau'),
    receipt(5, day(prev, 25), '7000000')],
};

// VAT của sổ: mỗi mốc là một bộ { rate_pct, price, other, except } (xem so-khach-v7-vat-ui.js), dùng từ from_month tới trước mốc
// sau. `base` đi kèm để cột VAT và phiếu báo nợ biết tháng nào có VAT. Tròn từng chuyến.
const EXEMPT = [5, 10];   // Cả chuyến mặc định trừ Bảo hiểm và Cước tàu trả hộ
const NONE = { rate_pct: 8, price: false, other: false, except: [] };
let vat = [];
// Sổ được đọc trước khi script của trang nạp nên không gọi model.
const setAt = month => vat.filter(row => row.from_month <= month).sort((x, y) => x.from_month.localeCompare(y.from_month)).at(-1) ?? NONE;
const isTaxed = (set, type) => set.other !== set.except.includes(type);
const isOn = set => set.price || set.other || set.except.length > 0;
const vatOf = (value, rate) => (value < 0n ? -((-value * BigInt(rate) + 50n) / 100n) : (value * BigInt(rate) + 50n) / 100n);
const feeSum = (row, keep = () => true) => row.fee_lines.filter(keep).reduce((s, line) => s + BigInt(line.amount_vnd), 0n);
const rowVat = (row, set) => (row.unit_price_vnd == null ? null
  : vatOf((set.price ? BigInt(row.unit_price_vnd) : 0n) + feeSum(row, line => isTaxed(set, line.fee_type_id)), set.rate_pct));
const withVat = row => {
  const set = setAt(row.month), tax = row.vat_skip && row.unit_price_vnd != null ? 0n : rowVat(row, set);
  return tax === null ? row : { ...row, vat_vnd: isOn(set) ? String(tax) : null, amount_vnd: String(BigInt(row.unit_price_vnd) + feeSum(row) + tax) };
};
book.trips[0].cell_notes = { amount_vnd: note('Khách hẹn trả riêng chuyến này sau Tết.', 'Lan', day(prev, 4)) };
book.trips[3].cell_notes = { 'fee:1': note('Đổi vỏ ở bãi khác, chờ hóa đơn.\nHỏi lại hãng tàu trước khi gửi debit.', 'Minh', cur), route: note('Khách dặn đi đường tránh.', 'Lan', cur) };

// Dòng sổ gốc tính VAT cùng phép (VAT-SO-02). Như máy chủ: counted_vnd chưa gồm VAT, màn tự cộng vat_vnd; oldTotal là số đã gồm VAT.
const asTrip = row => ({ vat_skip: row.vat_skip, month: row.month, unit_price_vnd: row.current.unit_price_vnd, fee_lines: row.fee_lines });
const oldWithVat = row => { const { vat_vnd: tax = null, amount_vnd: total } = { amount_vnd: row.current.counted_vnd, ...withVat(asTrip(row)) }; return { ...row, vat_vnd: tax, total }; };
const oldTotal = row => oldWithVat(row).total;
const oldShown = row => ({ ...row, vat_vnd: oldWithVat(row).vat_vnd });

// Dòng tháng như máy chủ: phát sinh = Thành tiền chuyến, đã thu = phiếu chưa hủy theo ngày thu, nợ cộng dồn từ tháng đầu; còn nợ của
// từng tháng là phần mọi phiếu chưa trả tới, tháng cũ trước.
function months() {
  let prior = 0n, paid = book.receipts.filter(r => r.voided_by_event == null).reduce((s, r) => s + BigInt(r.amount_vnd), 0n);
  return allMonths.map(month => {
    const charges = [...book.trips.map(withVat).map(t => [t.month, t.amount_vnd]), ...book.legacy.map(t => [t.month, oldTotal(t)])]
      .filter(([key]) => key === month).reduce((s, [, amount]) => s + BigInt(amount ?? 0), 0n);
    const received = book.receipts.filter(r => r.voided_by_event == null && `${r.date.slice(0, 7)}-01` === month)
      .reduce((s, r) => s + BigInt(r.amount_vnd), 0n);
    const end = prior + charges - received;
    const covered = paid < charges ? paid : charges;
    paid -= covered;
    const row = { month, prior_months_vnd: String(prior), charges_vnd: String(charges), received_vnd: String(received),
      end_of_month_vnd: String(end), outstanding_vnd: String(charges - covered) };
    prior = end;
    return row;
  });
}
// Câu hỏi phụ phí phát sinh của chuyến 2 (PS-O-KHAC-01): bảng chi phí có một khoản, sổ chưa tính.
const asks = [{ key: 'hoi-2', source_row: 2, container: 'DEMU1000002', date: day(prev, 17), month: prev.slice(0, 7), bill_month: `${prev.slice(5, 7)}/${prev.slice(0, 4)}`,
  ps_source: 'Bảng thử', target_kind: 'trip', target_id: 2, status: 'WEB_NO_FEE', keepable: true, ps_total: '700000', web_total: '0', before: [], after: [],
  message: 'Chuyến có phụ phí chưa tính.', source_fingerprint: 'c'.repeat(64) }];
// THEO-BOOKING-01: Sheet ghi khác bốn chuyến của tháng này. 11: máy tự lấy cả ngày và số booking; 12: máy lấy khi tới ngày Sheet ghi (cuối tháng);
// 13: lấy ngày Sheet thì nghi trùng chuyến khác nên phải chọn; 14: Sheet để trống số booking. Thật thì máy lấy trong vài phút; bản thử không có máy.
const differs = [[11, { event_date: day(cur, 3), booking: 'BKTHU0111' }, ['event_date', 'booking']], [12, { event_date: day(cur, new Date(parts[0], parts[1], 0).getDate()) }, ['event_date']],
  [13, { event_date: day(prev, 20), booking: 'BKTHU0113' }, []], [14, { booking: null }, []]]
  .map(([id, sheet, machine], index) => ({ id, sheet, machine, row: 20 + index }));
// Chuyến 18 có tiền, máy đã đưa từ cuối tháng trước sang tháng này theo Sheet: dấu ở cả hai tháng.
book.trips.find(t => t.id === 18).sheet_moves = [{ month: prev, date: day(prev, new Date(parts[0], parts[1] - 1, 0).getDate()), amount_vnd: '12500000' }];
for (const { id } of differs) book.trips.find(t => t.id === id).booking = `BKTHU00${id}`;
const differing = () => differs.flatMap(({ id, sheet, machine, row }) => {
  const t = book.trips.find(item => item.id === id), fields = t ? Object.keys(sheet).filter(field => t[field] !== sheet[field]) : [];
  return fields.length ? [{ container: t.container, carrier: t.carrier, shipper: t.shipper, event_date: t.event_date, origin: t.origin, destination: t.destination, booking: t.booking, ...sheet,
    sync_state: 'CONFLICT', sync_reason: 'DIFFERENT_FIELDS', source_row: row, existing_kind: 'trip', existing_id: id, existing_debt_month: t.month,
    changed_fields: fields, machine_fields: machine, existing_values: { event_date: t.event_date, booking: t.booking } }] : [];
});
const crossed = new Set([5, 6]), gone = new Set([3]);   // chuyến booking gạch ngang, chuyến booking xóa hẳn dòng, chưa ai bấm Giữ
const ledger = () => {
  const rows = months();
  return { status: 'active', customer_id: 1, version: book.version, demo: true, today_month: cur,
    // Bốn cột phụ phí riêng (tên giả, giống độ dài tên thật) để thấy cách chia bề ngang cột (SO-GON-08 gói 3).
    fee_columns: [...shared.map(id => ({ fee_type_id: id })), ...own.map(id => ({ fee_type_id: id, book: true }))],
    // Tháng trước khóa đối với máy; người vẫn sửa được (BO-KHOA-THANG-01).
    month_locks: allMonths.map(month => ({ month, locked: month !== cur })), vat, vat_exempt: EXEMPT, months: rows,
    total_outstanding_vnd: rows.at(-1).end_of_month_vnd, trips: book.trips.map(withVat), adjustments: [], opening: [], source_exceptions: [],
    receipts: book.receipts, outgoing_offsets: [], legacy_rows: book.legacy.map(oldShown),
    ps_fees: { snapshot_sha256: 'b'.repeat(64), ready_count: 0, ready: [], waived: [], review_count: asks.length, review: asks },
    sheet_sync: { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: differing().length, items: differing(),
      // BOOKING-GACH-01: booking gạch ngang dòng của chuyến 5 (có tiền, để người) và 6 (chưa có tiền, máy tự xóa); bấm Xóa hay Giữ thì hết báo.
      cancelled_items: book.trips.filter(t => crossed.has(t.id)).map(t => ({ trip_id: t.id, container: t.container, event_date: t.event_date, month: t.month,
        status: t.status, amount_vnd: t.amount_vnd, source_fingerprint: 'd'.repeat(64),
        has_money: t.amount_vnd != null, machine_deletes: t.amount_vnd == null })),
      // MAY-XOA-CHUYEN-01: booking xóa hẳn dòng của chuyến 3 (có tiền): cũng để người.
      removed_items: book.trips.filter(t => gone.has(t.id)).map(t => ({ trip_id: t.id, container: t.container, event_date: t.event_date, month: t.month,
        status: t.status, amount_vnd: t.amount_vnd, source_fingerprint: 'e'.repeat(64), has_money: t.amount_vnd != null, machine_deletes: t.amount_vnd == null })) } };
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
BanThu.on('GET', '/api/v7/ledger/events', () => ({ customer_id: 1, version: book.version, events: book.events }));
BanThu.on('GET', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/presence', () => ({ people: [] }));
BanThu.on('POST', '/api/v7/client-log', () => ({ ok: true }));
BanThu.on('GET', '/api/v7/hoi', () => ({ bat: false }));
BanThu.on('GET', '/api/v7/fee-types', () => ({ fee_types: feeTypes }));
// Debit note mẫu v4 (DEBIT-THONG-TIN-IN-01): công ty, tài khoản và khách giả để thử ba khối thông tin sẽ in.
const company = (name, row, account) => ({ name, company: `${name.toUpperCase()} CO.,LTD`, rows: [row, row + 5], shipper: '', invoice: '', bank: '',
  header: { name: `${name.toUpperCase()} CO.,LTD`, address: `${row} Đường Thử, Phường Thử, TP. Hồ Chí Minh`, tax_id: `00000000${row}`, tel: null, email: null },
  accounts: account ? [{ id: `tk-${row}`, currency: 'USD', beneficiary: `${name.toUpperCase()} CO.,LTD`, address: null, bank: 'NGAN HANG THU - CHI NHANH THU', bank_address: null, account, swift: 'THUTVNVX' }] : [] });
BanThu.on('GET', '/api/v7/debit-note/config', () => ({ config: { template: 'v4', show_place_cn: true, payment: { account_label_en: 'USD Account', account_label_cn: '美元账号' },
  fees: { LUMP_SUM: { en: 'Unit price', cn: '单价', width: 78 },
    STORAGE: { en: 'Storage', cn: '早装产生费用', width: 76 },
    TRUCKING: { en: 'Trucking', cn: '拼柜', width: 68 },
    GENSET: { en: 'Generator / electricity fee', cn: '发电机/电费', width: 129 },
    OVERSTAY: { en: 'Overstay', cn: '押车', width: 68 },
    HC_FEE: { en: 'HC fee', cn: '卫生证', width: 62 },
    CANCELLATION: { en: 'Cancellation fee', cn: '取消订柜费', width: 104 },
    AMENDMENT: { en: 'AMD fee', cn: '改单费', width: 68 },
    INSURANCE: { en: 'Insurance', cn: '保险', width: 72 },
    OTHER: { en: 'Other fees', cn: '其他费用', width: 76 } },
  company: { name: 'CONG TY THU CO.,LTD', address: '1 Duong Thu, Phuong Thu, Ho Chi Minh City, Vietnam', tax_id: '0000000001', tel: null, email: 'thu@example.test' } } }));
BanThu.on('GET', '/api/v7/company-info', () => ({ available: true, read_at: new Date(Date.now() - 1800000).toISOString(), counts: {},
  accounts: [{ id: 'tk-vnd', label: 'VND', currency: 'VND', beneficiary: 'CONG TY THU', address: null, bank: 'NGAN HANG THU', bank_address: null, account: '000111222', swift: null, title: '', lines: [] }],
  customers: [company('Giao Nhan Thu', 11, '000333444'), company('Xuat Khau Thu', 21, '000555666'), company('Khach Thu', 31, null), company('Khach Thu Hai', 41, null)] }));
BanThu.on('POST', '/api/v7/fee-types', body => {
  const type = { id: Math.max(...feeTypes.map(item => item.id)) + 1, name: body.name.trim(), kind: body.kind, sign: 'positive', system_key: null, active: true,
    sort: Math.max(...feeTypes.map(item => item.sort)) + 1 };
  feeTypes.push(type);
  return type;
});
// Giấy nhớ của khách (GHI-CHU-KHACH-01): ghi, gỡ, thêm ảnh được ngay trên bản thử; tải lại trang thì về các tờ này.
const marks = [
  { id: 1, kind: 'note', note: 'Gửi debit note trước ngày 5, kế toán bên khách chốt sổ sớm.', created_by: 'minh@thu.test', created_name: 'Minh', created_at: `${prev}T03:00:00Z`, cancelled_at: null },
  { id: 2, kind: 'note', note: 'Gọi chị Hoa buổi chiều', image_id: 1, created_by: 'lan@thu.test', created_name: 'Lan', created_at: `${cur}T03:00:00Z`, cancelled_at: null },
];
const justNow = `${parts[0]}-${pad(parts[1])}-${pad(parts[2])}T09:00:00+07:00`;   // hôm nay, giờ VN
BanThu.on('GET', '/api/v7/marks', () => ({ marks: [...marks].reverse() }));
BanThu.on('POST', '/api/v7/marks', body => {
  if (body?.kind !== 'note' || !(String(body.note ?? '').trim() || body.image_id)) throw BanThu.fail(422, 'INVALID_MARK', 'Bản thử cần chữ hoặc ảnh của ghi chú.');
  marks.push({ id: marks.length + 1, kind: 'note', note: body.note ?? null, image_id: body.image_id ?? null, created_by: 'lan@thu.test', created_name: 'Lan', created_at: justNow, cancelled_at: null });
  return marks.at(-1);
});
BanThu.on('POST', '/api/v7/marks/cancel', body => {
  const row = marks.find(item => item.id === body?.id);
  if (!row) throw BanThu.fail(422, 'MARK_NOT_FOUND', 'Không tìm thấy dấu này.');
  row.cancelled_at = justNow;
  return row;
});
// Ảnh mẫu vẽ tại chỗ, không phải giấy tờ thật.
const pictures = [];
BanThu.on('GET', '/api/v7/marks/image', (body, query) => {
  if (!pictures.length) {
    const canvas = document.createElement('canvas'), pen = Object.assign(canvas, { width: 420, height: 560 }).getContext('2d');
    pen.fillStyle = 'white'; pen.fillRect(0, 0, 420, 560);
    pen.fillStyle = 'black'; pen.font = 'bold 30px sans-serif'; pen.fillText('GIẤY HẸN (mẫu)', 40, 70);
    pen.font = '24px sans-serif';
    ['Gặp: chị Hoa', 'Giờ: 14:00 – 16:00', 'Mang theo: bill gốc,', '2 bản debit note'].forEach((line, index) => pen.fillText(line, 40, 140 + index * 48));
    pen.strokeRect(20, 20, 380, 520);
    pictures.unshift({ id: 1, content_type: 'image/png', data_base64: canvas.toDataURL('image/png').split(',')[1] });
  }
  const picture = pictures.find(item => item.id === Number(query.get('id')));
  if (!picture) throw BanThu.fail(422, 'IMAGE_NOT_FOUND', 'Không tìm thấy ảnh.');
  return picture;
});
BanThu.on('POST', '/api/v7/marks/images', body => {
  const id = 100 + pictures.length;
  pictures.push({ id, content_type: body.content_type, data_base64: body.data_base64 });
  return { image_id: id };
});
// Ảnh chứng từ đính trong bản thử: giữ trong trang, tải lại trang là hết.
const proofs = [];
BanThu.on('GET', '/api/v7/receipt-images', () => ({ images: proofs.map(({ id, pid, content_type }) => ({ id, pid, content_type, sha256: '' })) }));
BanThu.on('GET', '/api/v7/receipt-image', (_, query) => proofs.find(row => row.id === Number(query.get('id'))));
BanThu.on('GET', '/api/v7/receipt-images/find', () => ({ matches: [] }));
BanThu.on('POST', '/api/v7/receipts/images', body => {
  proofs.push({ id: 900 + proofs.length, pid: body.pid, content_type: body.content_type, data_base64: body.data_base64 });
  book.version += 1;
  return { image: { id: proofs.at(-1).id, pid: body.pid }, duplicates: [], version: book.version };
});
BanThu.on('GET', '/api/v7/receipt-book', () => ({ days: [], undated: [] }));
BanThu.on('GET', '/api/v7/price-table/status', () => ({ customer_id: 1, version: book.version, has_table: false, trips: [],
  ready_count: 0, ready_total_vnd: '0', ready_months: [], reapply_count: 0 }));
// Khung Bảng giá (BANG-GIA-07): ba đợt giá bịa, hai nơi đi thiếu giá ở đợt đang dùng; một shipper viết gần giống shipper giá TT.
// Nơi đi của chuyến giả không có trong bảng nên lưu không đổi giá chuyến nào (tra giá và đổi giá chỉ có ở máy chủ).
const province = { 'AN GIANG': 11, 'BINH PHUOC': 8, 'BINH THUAN': 9, 'CAN THO': 12, 'DAK LAK': 17, 'DAK NONG': 16, 'DONG NAI': 3, 'DONG THAP': 13,
  'GIA LAI': 22, 'LAM DONG': 14, 'LONG AN': 4, 'TAY NINH': 5, 'TIEN GIANG': 7 };
const beforePrev = new Date(Date.UTC(Number(prev.slice(0, 4)), Number(prev.slice(5, 7)) - 2, 16)).toISOString().slice(0, 10);
const endPrev = new Date(Date.UTC(Number(cur.slice(0, 4)), Number(cur.slice(5, 7)) - 1, 0)).toISOString().slice(0, 10);
const period = (from, to, gap, without) => ({ valid_from: from, valid_to: to, rates: Object.entries(province).filter(([name]) => !without.includes(name))
  .flatMap(([location, million]) => [['khach', million], ['tt', million + gap]].map(([tier, price]) => ({ location, destination: '', tier, unit_price_vnd: `${price}000000` }))) });
let priceTable = { tt_shippers: ['CHU HANG MOT', 'CHU HANG HAI', 'CHU HANG TEN DAI BA'], locations: Object.keys(province).map(name => ({ name, aliases: [] })),
  periods: [period(beforePrev, day(prev, 20), 6, ['AN GIANG']), period(day(prev, 21), endPrev, 5, ['CAN THO']), period(cur, null, 3, ['AN GIANG', 'TAY NINH'])] };
const priceSaved = () => ({ customer_id: 1, price_table: priceTable, version: book.version, repriced_trips: [], repriced_delta_vnd: '0', reallocated: [], affected_trips: 0,
  locked_trips: 0, no_price_trips: 0, typed_trips: 0, ready_count: 0, ready_total_vnd: '0' });
BanThu.on('GET', '/api/v7/price-table', () => ({ customer_id: 1, version: book.version, price_table: priceTable,
  book_shippers: [['CHU HANG MOT', 2], ['CHU HANG HAI', 5], ['CHU HANG TEN DAI BA', 38], ['CHU HANG HAII', 6], ['NGUOI GUI BON', 3], ['NGUOI GUI TEN DAI NAM', 3], ['NGUOI GUI SAU', 1]]
    .map(([name, trip_count]) => ({ name, trip_count, tier: priceTable.tt_shippers.includes(name) ? 'tt' : 'khach' })) }));
BanThu.on('POST', '/api/v7/price-table/preview', body => ({ ...priceSaved(), price_table: body.price_table }));
BanThu.on('POST', '/api/v7/price-table', body => { priceTable = body.price_table; book.version += 1; return priceSaved(); });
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
// Sửa phiếu tại ô (PHIEU-ROI-O-01) và trong hộp Sửa phiếu thu (SUA-PHIEU-01): đổi ngày sang tháng khác thì phiếu theo tháng mới, đổi số tiền thì nợ theo số mới.
BanThu.on('POST', '/api/v7/receipts/meta', body => {
  const row = book.receipts.find(item => item.pid === body.pid);
  if (!row) throw BanThu.fail(422, 'RECEIPT_NOT_FOUND', 'Không tìm thấy phiếu.');
  for (const key of ['date', 'method', 'amount_vnd']) if (body[key]) row[key] = body[key];
  if (body.reference !== undefined) row.reference = String(body.reference ?? '').trim() || null;
  row.allocations = receipt(row.id, row.date, row.amount_vnd).allocations;
  book.version += 1;
  return { pid: row.pid, version: book.version };
});
// Hộp VAT: `settings` là bộ khoản mới của từng tháng được đổi; `onward` là từ tháng đó trở đi.
const SAMPLE_NOTE = { 5: 'đã gồm VAT' };
const same = (a, b) => a.rate_pct === b.rate_pct && a.price === b.price && a.other === b.other && [...a.except].sort().join() === [...b.except].sort().join();
const next = parts[1] === 12 ? `${parts[0] + 1}-01-01` : `${parts[0]}-${pad(parts[1] + 1)}-01`;
const pickSet = ({ rate_pct: rate, price, other, except }) => ({ rate_pct: rate, price, other, except });
const newSetAt = (settings, month) => pickSet(settings.filter(row => row.month === month || (row.onward && row.month <= month))
  .sort((x, y) => x.month.localeCompare(y.month)).at(-1) ?? setAt(month));
const baseOf = set => (!isOn(set) ? 'none' : [['price', []], ['row', EXEMPT]].find(([base, except]) => same({ ...set, rate_pct: 8 }, { ...NONE, price: true, other: base === 'row', except }))?.[0] ?? 'custom');
function vatPreview(settings) {
  const every = [...book.trips, ...book.legacy.map(asTrip)], used = new Set(every.flatMap(row => row.fee_lines.map(line => line.fee_type_id)));
  const types = feeTypes.filter(type => used.has(type.id)).sort((a, b) => EXEMPT.includes(a.id) - EXEMPT.includes(b.id));
  const plain = types.filter(type => !EXEMPT.includes(type.id)), exempt = types.filter(type => EXEMPT.includes(type.id));
  const item = type => ({ key: String(type.id), name: type.name, note: SAMPLE_NOTE[type.id] });
  const items = [{ key: 'price', name: 'Đơn giá' }, ...plain.map(item), { key: 'other', name: 'Phí mới sau này' }, ...exempt.map(item)];
  let typed = 0;
  for (const month of allMonths) {
    const rows = every.filter(row => row.month === month && row.unit_price_vnd != null), now = setAt(month), then = newSetAt(settings, month);
    if (then.price && !now.price) typed += rows.filter(row => row.fee_lines.some(line => [8, 10].some(rate => BigInt(line.amount_vnd) === vatOf(BigInt(row.unit_price_vnd), rate)))).length;
  }
  return { items, typed_rows: typed };
}
BanThu.on('GET', '/api/v7/books/vat/preview', (_, query) => vatPreview(JSON.parse(query.get('settings'))));
BanThu.on('POST', '/api/v7/books/vat', body => {
  const plan = [...allMonths, next].map(month => [month, newSetAt(body.settings, month)]);
  if (plan.every(([month, value]) => same(value, setAt(month)))) throw BanThu.fail(409, 'NO_CHANGE', 'Nội dung không thay đổi.');
  vat = plan.filter(([, value], index) => !same(value, plan[index - 1]?.[1] ?? NONE))
    .map(([month, value]) => ({ from_month: month, ...value, base: baseOf(value) }));
  book.version += 1;
  return { settings: body.settings, reallocated: [], version: book.version };
});
// Chọn Giữ web hay Lấy Sheet ở một ô khác Sheet.
BanThu.on('POST', '/api/v7/sheet/resolve', body => {
  const item = differs.find(row => row.id === body?.target_id);
  if (!item || !(body.field in item.sheet)) throw BanThu.fail(409, 'STALE_LEDGER', 'Sổ đã thay đổi. Tải lại rồi thử tiếp.');
  if (body.decision === 'use_sheet') book.trips.find(t => t.id === item.id)[body.field] = item.sheet[body.field];
  delete item.sheet[body.field];
  book.version += 1;
  return { version: book.version };
});
// Chuyến booking đã bỏ: Giữ thì thôi hỏi, Xóa thì bỏ chuyến và nợ giảm theo.
BanThu.on('POST', '/api/v7/sheet/tasks/keep', body => { crossed.delete(body.target_id); gone.delete(body.target_id); book.version += 1; return { kept: true, version: book.version }; });
BanThu.on('POST', '/api/v7/rows/delete/preview', body => {
  const ids = (body?.rows ?? []).map(row => row.id), all = book.trips, before = months();
  book.trips = all.filter(t => !ids.includes(t.id));
  const after = months();
  book.trips = all;
  const changed = before.map((old, i) => ({ month: old.month, charges_before: old.charges_vnd, charges_after: after[i].charges_vnd, received_before: old.received_vnd,
    received_after: after[i].received_vnd, end_before: old.end_of_month_vnd, end_after: after[i].end_of_month_vnd })).filter(row => row.end_before !== row.end_after);
  return { months: changed, total_before: before.at(-1).end_of_month_vnd, total_after: after.at(-1).end_of_month_vnd, version: book.version };
});
BanThu.on('POST', '/api/v7/rows/delete', body => {
  const ids = (body?.rows ?? []).map(row => row.id);
  book.trips = book.trips.filter(t => !ids.includes(t.id));
  book.version += 1;
  return { ok: true, deleted: ids.length, version: book.version };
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
// Phụ phí như máy chủ: mỗi lệnh một sự kiện Lịch sử, Thành tiền = đơn giá + các khoản. Khoản vừa thêm chưa có mã trong sự kiện.
let feeLineId = 100;
function changeFees(kind, rows, change) {
  const targets = () => ({ batch_count: rows.length, targets: rows.map(row => ({ trip_id: row.id, fee_lines: [...row.fee_lines] })) });
  const before = targets();
  for (const row of rows) {
    const fee_lines = change(row.fee_lines), fees = fee_lines.reduce((s, line) => s + BigInt(line.amount_vnd), 0n);
    Object.assign(row, { fee_lines, other_fee_vnd: fee_lines.length ? String(fees) : null,
      amount_vnd: row.unit_price_vnd == null ? null : String(BigInt(row.unit_price_vnd) + fees) });
  }
  book.version += 1;
  book.events = [{ id: book.version, kind, actor: 'ban@example.test', actor_name: 'Bạn', at: `${vnDay.format(Date.now())}T09:00:00+07:00`, before, after: targets() }, ...book.events];
  for (const row of rows) row.fee_lines = row.fee_lines.map(line => line.id == null ? { ...line, id: feeLineId++ } : line);
  return { version: book.version };
}
const newFee = body => {
  if (!/^-?[1-9]\d*$/.test(String(body.amount_vnd))) throw BanThu.fail(422, 'FEE_AMOUNT_INVALID', 'Bản thử cần số tiền nguyên khác 0.');
  return { fee_type_id: body.fee_type_id, amount_vnd: String(body.amount_vnd), note: body.note || null };
};
const tripsOf = targets => {
  const rows = targets.map(target => book.trips.find(row => row.id === target?.trip_id));
  if (!rows.length || rows.includes(undefined)) throw BanThu.fail(404, 'TRIP_NOT_FOUND', 'Bản thử không có chuyến này.');
  return rows;
};
const missingFee = () => BanThu.fail(409, 'FEE_LINE_NOT_FOUND', 'Không tìm thấy khoản phụ phí. Tải lại sổ.');
BanThu.on('POST', '/api/v7/trips/fees/add', body => {
  const line = newFee(body);
  return changeFees('add_trip_fees', tripsOf(body.targets), lines => [...lines, line]);
});
// Ô cột riêng: đặt số của một loại, trống thì bỏ loại đó.
BanThu.on('POST', '/api/v7/trips/fees/set', body => {
  const line = body.amount_vnd == null ? null : newFee(body), same = old => old.fee_type_id === body.fee_type_id;
  // Ghi chú của khoản cũ đi theo số mới như máy chủ (GIU-GHI-CHU-PHI-01).
  const kept = lines => [...new Set(lines.filter(old => same(old) && old.note?.trim()).map(old => old.note))].join('; ') || null;
  return changeFees('set_trip_fee_type', tripsOf([body.target]), lines => [...lines.filter(old => !same(old)), ...(line ? [{ ...line, note: kept(lines) }] : [])]);
});
BanThu.on('POST', '/api/v7/trips/fees/replace', body => {
  const line = newFee(body), row = book.trips.find(item => item.fee_lines.some(old => old.id === body.fee_line_id));
  if (!row) throw missingFee();
  return changeFees('replace_trip_fee', [row], lines => [...lines.filter(old => old.id !== body.fee_line_id), line]);
});
// Thiếu một khoản thì từ chối cả lệnh; một sự kiện cho cả lần xóa (XOA-PHI-MOT-LENH-01).
BanThu.on('POST', '/api/v7/trips/fees/void-many', body => {
  const ids = body?.fee_line_ids ?? [], rows = book.trips.filter(row => row.fee_lines.some(line => ids.includes(line.id)));
  if (!ids.length || rows.flatMap(row => row.fee_lines).filter(line => ids.includes(line.id)).length !== ids.length) throw missingFee();
  return { ...changeFees('void_trip_fee', rows, lines => lines.filter(line => !ids.includes(line.id))), voided: ids.length };
});
// Sửa ô chữ và ngày của chuyến.
BanThu.on('POST', '/api/v7/trips/info', body => {
  const [row] = tripsOf([body]);
  if (!['container', 'carrier', 'shipper', 'event_date', 'origin', 'destination'].includes(body.field)) throw BanThu.fail(422, 'INVALID_COMMAND', 'Bản thử không sửa được ô này.');
  row[body.field] = body.value || null; book.version += 1;
  if (body.field === 'event_date' && body.value) row.month = `${body.value.slice(0, 8)}01`;   // ngày sang tháng khác thì chuyến sang theo
  return { version: book.version };
});
// Bỏ hay tính lại VAT của riêng một chuyến (VAT-MOT-CHUYEN-01).
BanThu.on('POST', '/api/v7/trips/vat', body => {
  const web = body?.target?.trip_id != null, id = body?.target?.trip_id ?? body?.target?.legacy_row_id;
  const row = (web ? book.trips : book.legacy).find(item => item.id === id);
  if (!row) throw BanThu.fail(404, 'ROW_NOT_FOUND', 'Không thấy chuyến này trong sổ.');
  if (row.vat_skip === body.skip) throw BanThu.fail(409, 'NO_CHANGE', 'VAT của chuyến không đổi.');
  if (body.skip && !isOn(setAt(row.month))) throw BanThu.fail(409, 'VAT_NOT_SET', 'Tháng này sổ không tính VAT nên không có gì để bỏ.');
  const side = () => { const now = web ? withVat(row) : oldWithVat(row);
    return { [web ? 'trip' : 'legacy']: { id, ...(web ? {} : { container: row.current.container, month: row.month }), field: 'vat_vnd', value: row.vat_skip ? null : now.vat_vnd,
      vat_skip: row.vat_skip, amount_vnd: web ? now.amount_vnd : now.total } }; };
  const before = side();
  row.vat_skip = body.skip;
  book.version += 1;
  book.events.unshift({ id: book.version, kind: web ? 'trip_edit' : 'legacy_edit', actor: 'ban@example.test', actor_name: 'Bạn', at: `${vnDay.format(Date.now())}T09:00:00+07:00`, before, after: side() });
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
  book.events.unshift({ id: book.version + 1, kind: web ? 'trip_edit' : 'legacy_edit', actor: 'ban', actor_name: 'Bạn', at,
    before: { [web ? 'trip' : 'legacy']: side(old?.text ?? null) }, after: { [web ? 'trip' : 'legacy']: side(text || null) } });
  row.cell_notes = text ? { ...others, [body.field]: { text, by: 'Bạn', at } } : others;
  book.version += 1;
  return { version: book.version };
});
})();
