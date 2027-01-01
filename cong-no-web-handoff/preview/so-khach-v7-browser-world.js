/* Máy chủ giả và trình duyệt dùng chung cho test-so-khach-v7-*-browser.js (sửa tại ô, đối chiếu Sheet).
 * Tách từ test-so-khach-v7-edit-browser.js (29/10/2026). Dữ liệu giả, không chạm DB hay Sheet. */
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { clock, launchShared, now, pinDate } = require('./shared-browser.js');

const shots = process.env.SHOTS_DIR;
const todayMonth = `${clock.slice(0, 7)}-01`;
const monthOf = iso => `${iso.slice(0, 7)}-01`;

// Danh mục phụ phí giả (PHU-PHI-01): như danh mục khởi tạo, id cố định để test chọn được.
const feeCatalog = () => [
  { id: 1, name: 'Neo', kind: 'service', sign: 'positive', system_key: null, active: true, sort: 1, default_position: 3 },
  { id: 2, name: 'Điện', kind: 'service', sign: 'positive', system_key: null, active: true, sort: 2, default_position: 2 },
  { id: 3, name: 'Ghép', kind: 'service', sign: 'positive', system_key: null, active: true, sort: 3, default_position: 1 },
  { id: 4, name: 'Bảo hiểm', kind: 'service', sign: 'positive', system_key: null, active: true, sort: 4 },
  { id: 7, name: 'Khác', kind: 'service', sign: 'positive', system_key: 'other', active: true, sort: 100 },
  { id: 8, name: 'Giảm trừ', kind: 'service', sign: 'negative', system_key: 'discount', active: true, sort: 101 },
  { id: 9, name: 'Phụ phí ban đầu', kind: 'service', sign: 'any', system_key: 'initial', active: true, sort: 102 },
];

// COT-PHU-PHI-03: cột riêng của sổ đọc được (như SQL _fee_columns): loại đang dùng, không ở bộ chung.
const bookColumns = world => (world.bookColumns ?? []).filter(id => !world.feeColumns.includes(id)
  && world.feeTypes.some(type => type.id === id && type.active));
// Sổ giả: chuyến web và dòng sổ gốc tháng 9. locks là cờ khóa của máy (BO-KHOA-THANG-01): người sửa được cả tháng có cờ khóa.
function makeWorld() {
  return {
    feeTypes: feeCatalog(), feeColumns: [], nextFeeLine: 600, catalogRequests: [],
    version: 1, reads: 0, refreshCalls: [], sheetRefresh: null, sheetSync: { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 0, items: [] }, receipts: [], images: [], otherImages: [], requests: [], failNext: null, locks: [{ month: '2026-09-01', locked: false }], nextEvent: 1, events: [], adjustments: [],
    trips: [{ id: 11, month: '2026-09-01', container: 'DEMU1234567', carrier: 'Tàu thử', event_date: '2026-09-15', origin: 'Nơi A', destination: 'Nơi B',
      unit_price_vnd: '50000000', other_fee_vnd: null, amount_vnd: '50000000', status: 'confirmed', is_missing_price: false, is_fee_only: false,
      editable: true, info_editable: true, deleted: false }],
    legacy: [
      { id: 21, month: '2026-09-01', kind: 'trip', source_total_vnd: null, editable: true,
        display: { row: 5, stt: '1', container: 'OLDU0000001', carrier: 'Xe 1', date: '2026-09-02', from: 'Nơi C', to: 'Nơi D', unit_price: '', fee_vnd: '', flags: ['MISSING_PRICE'] },
        current: { container: 'OLDU0000001', carrier: 'Xe 1', shipper: 'Chủ hàng thử', event_date: '2026-09-02', origin: 'Nơi C', destination: 'Nơi D', unit_price_vnd: null, other_fee_vnd: null, counted_vnd: '0', month: '2026-09-01', deleted: false } },
      { id: 22, month: '2026-09-01', kind: 'trip', source_total_vnd: '93000000', editable: true,
        fee_lines: [{ id: 501, fee_type_id: 9, amount_vnd: '3000000', note: null }],
        display: { row: 6, stt: '2', container: 'OLDU0000002', carrier: 'Xe 2', date: '2026-09-03', from: 'Nơi C', to: 'Nơi D', unit_price: '90000000', fee_vnd: '3000000', flags: [] },
        current: { container: 'OLDU0000002', carrier: 'Xe 2', event_date: '2026-09-03', origin: 'Nơi C', destination: 'Nơi D', unit_price_vnd: '90000000', other_fee_vnd: '3000000', counted_vnd: '93000000', month: '2026-09-01', deleted: false } },
    ],
  };
}

// months[] mặc định khớp các dòng như server: phát sinh = Thành tiền chuyến đã duyệt + dòng sổ gốc + điều chỉnh của tháng, đã thu
// = phiếu chưa hủy theo ngày thu; nợ đầu/cuối tháng cộng dồn từ tháng đầu (sổ giả không có số dư đầu). world.monthValues ghi đè.
function monthsOf(world, keys, trips, legacy) {
  const sum = values => values.reduce((total, value) => total + BigInt(value ?? 0), 0n);
  let prior = 0n;
  return keys.map(month => {
    const charges = sum([...trips.filter(trip => trip.month === month && trip.status === 'confirmed').map(trip => trip.amount_vnd),
      ...legacy.filter(row => (row.current?.month ?? row.month) === month && row.kind !== 'receipt')
        .map(row => String(BigInt(row.current?.counted_vnd ?? row.source_total_vnd ?? 0) + BigInt(row.vat_vnd ?? 0))),   // VAT-SO-02: phát sinh gồm VAT dòng sổ gốc
      // Điều chỉnh gắn dòng sổ gốc (legacy_row_id) là phần chênh đã nằm trong counted_vnd của dòng: cộng nữa là tính hai lần.
      ...world.adjustments.filter(row => row.month === month && row.legacy_row_id == null).map(row => row.amount_vnd)]);
    const received = sum(world.receipts.filter(row => row.voided_by_event == null && `${row.date.slice(0, 7)}-01` === month).map(row => row.amount_vnd));
    const end = prior + charges - received;
    const row = { month, prior_months_vnd: String(prior), charges_vnd: String(charges), received_vnd: String(received),
      end_of_month_vnd: String(end), outstanding_vnd: '0', ...world.monthValues?.[month] };
    prior = end;
    return row;
  });
}

// VAT-SO-03: phép VAT của máy chủ giả (bản thật ở SQL _row_vat): tròn một lần tới đồng, nửa lên, số âm đối xứng, trên đúng các khoản đã
// chọn của tháng; dòng chưa có nợ thì null. Test đặt world.vat bằng tên cách tính cũ (`base`) cũng được: fullVat đổi ra bộ khoản như SQL.
const vatModel = () => require('./so-khach-v7-model.js');
const vatOf = (value, rate) => (value < 0n ? -1n : 1n) * (((value < 0n ? -value : value) * BigInt(rate) + 50n) / 100n);
const vatExempt = world => world.feeTypes.filter(type => ['Bảo hiểm', 'Cước tàu trả hộ'].includes(type.name)).map(type => type.id);
const fullVat = world => (world.vat ?? []).map(row => ({ rate_pct: 8, price: row.base !== 'none', other: row.base === 'row',
  except: row.base === 'row' ? vatExempt(world) : [], ...row }));
const vatSetAt = (world, month) => vatModel().vatAt(fullVat(world), month.slice(0, 7));
function vatRows(world) {
  const web = world.trips.filter(trip => !trip.deleted && trip.status === 'confirmed').map(trip => {
    const unit = trip.unit_price_vnd == null ? null : BigInt(trip.unit_price_vnd);
    const owed = unit !== null || (!trip.container && trip.other_fee_vnd != null);
    return { trip, month: trip.month, unit, lines: trip.fee_lines ?? [],
      pre: owed ? (unit ?? 0n) + BigInt(trip.other_fee_vnd ?? 0) : null };
  });
  const old = world.legacy.filter(row => row.kind === 'trip' && !row.current?.deleted).map(row => {
    const cur = row.current ?? {};
    const unit = cur.unit_price_vnd == null ? null : BigInt(cur.unit_price_vnd);
    const counted = BigInt(cur.counted_vnd ?? row.source_total_vnd ?? 0);
    return { legacy: row, month: cur.month ?? row.month, unit, lines: row.fee_lines ?? [], pre: unit === null && counted === 0n ? null : counted };
  });
  return [...web, ...old];
}
function rowVat(row, set) {
  if (row.pre === null) return null;
  if ((row.trip ?? row.legacy).vat_skip) return 0n;   // VAT-MOT-CHUYEN-01
  const taxed = item => vatModel().vatTaxes(set, item), listed = row.lines.reduce((sum, line) => sum + BigInt(line.amount_vnd), 0n);
  // Phần không ghi vào đơn giá hay loại phí nào (dòng sổ gốc chép số cộng) theo "phụ phí nói chung".
  return vatOf((taxed('price') ? row.unit ?? 0n : 0n) + (set.other ? row.pre - (row.unit ?? 0n) - listed : 0n)
    + row.lines.filter(line => taxed(line.fee_type_id)).reduce((sum, line) => sum + BigInt(line.amount_vnd), 0n), set.rate);
}
const setOf = item => ({ rate: item.rate_pct, price: item.price, other: item.other, except: item.except });
const wantVat = (world, settings, month) => {
  const hits = settings.filter(item => item.month === month || (item.onward && item.month <= month)).sort((a, b) => a.month.localeCompare(b.month));
  if (hits.length) return setOf(hits.at(-1));
  const { rate, price, other, except } = vatSetAt(world, month);
  return { rate, price, other, except };
};
const sameVat = (a, b) => JSON.stringify([a.rate, a.price, a.other, [...a.except].sort()]) === JSON.stringify([b.rate, b.price, b.other, [...b.except].sort()]);
function vatPreview(world, settings) {
  const rows = vatRows(world), exempt = vatExempt(world), used = new Set(rows.flatMap(row => row.lines.map(line => Number(line.fee_type_id))));
  const item = type => ({ key: String(type.id), name: type.name, ...(type.name === 'Bảo hiểm' ? { note: 'đã gồm VAT' } : {}) });
  const types = world.feeTypes.filter(type => used.has(type.id));
  let delta = 0n, typed = 0;
  for (const row of rows) {
    const old = wantVat(world, [], row.month), now = wantVat(world, settings, row.month);
    delta += (rowVat(row, now) ?? 0n) - (rowVat(row, old) ?? 0n);
    if (!old.price && now.price && row.unit && row.lines.some(line => [8, 10].some(rate => BigInt(line.amount_vnd) === vatOf(row.unit, rate)))) typed += 1;
  }
  return { items: [{ key: 'price', name: 'Đơn giá' }, ...types.filter(type => !exempt.includes(type.id)).map(item), { key: 'other', name: 'Phí mới sau này' },
    ...types.filter(type => exempt.includes(type.id)).map(item)], typed_rows: typed, delta_vnd: String(delta) };
}
// Như get_ledger: vat_vnd và Thành tiền theo mốc đang có của sổ giả.
function applyVat(world) {
  for (const row of vatRows(world)) {
    const set = vatSetAt(world, row.month), vat = rowVat(row, set);
    if (row.legacy) row.legacy.vat_vnd = set.base === 'none' || vat === null ? null : String(vat);
    else Object.assign(row.trip, { vat_vnd: vat === null ? null : String(vat), amount_vnd: row.pre === null ? null : String(row.pre + (vat ?? 0n)) });
  }
}

// world.todayMonth (tháng hiện tại của server), world.months (cả months[]), world.status và world.total (null khi chưa có số dư
// đầu) để test dựng sổ nhiều tháng; mặc định như trước.
function ledger(world) {
  const trips = world.trips.filter(trip => !trip.deleted);
  const legacy = world.legacy.filter(row => !row.current?.deleted);
  const today = world.todayMonth ?? todayMonth;
  const keys = [...new Set([...trips, ...legacy].map(row => row.month).concat(today))].sort();
  const feeSum = lines => lines.reduce((sum, line) => sum + BigInt(line.amount_vnd), 0n);
  return { status: world.status ?? 'active', customer_id: 1, version: world.version, demo: true, ...(world.realCopy ? { real_copy: true } : {}), today_month: today,
    fee_columns: [...world.feeColumns.map(id => ({ fee_type_id: id })), ...bookColumns(world).map(id => ({ fee_type_id: id, book: true,
      ...(world.feeTypes.find(type => type.id === id)?.system_key === 'ocean' ? { ocean: true } : {}) }))]
      .map((column, index) => ({ ...column, position: index + 1 })),
    month_locks: world.locks, vat: fullVat(world), vat_exempt: vatExempt(world),
    months: world.months ?? monthsOf(world, keys, trips, legacy),
    total_outstanding_vnd: world.total === undefined ? '0' : world.total, trips: trips.map(trip => ({ vat_skip: false, ...trip, fee_lines: trip.fee_lines ?? [] })), adjustments: world.adjustments, opening: [], source_exceptions: [], receipts: world.receipts, outgoing_offsets: world.outgoing ?? [],
    legacy_rows: legacy.map(row => ({ vat_skip: false, ...row, month: row.current?.month ?? row.month, fee_lines: row.fee_lines ?? [],
      counted_differs: row.current?.unit_price_vnd != null && BigInt(row.current.counted_vnd) !== BigInt(row.current.unit_price_vnd) + feeSum(row.fee_lines ?? []) })), sheet_sync: world.sheetSync,
    ...(world.psFees ? { ps_fees: world.psFees } : {}),
    ...(world.bookingMissing ? { booking_missing: world.bookingMissing } : {}), ...(world.sheetRoad ? { sheet_road: world.sheetRoad } : {}),
    ...(world.consignee !== undefined ? { consignee: world.consignee } : {}), ...(world.vessel !== undefined ? { vessel: world.vessel } : {}),
    ...(world.shipOrder !== undefined ? { ship_order: world.shipOrder } : {}) };
}

// Lệnh phụ phí giả: một đích (chuyến web / dòng sổ gốc); tháng khóa và dòng sổ gốc chưa có đơn giá bị chặn như server.
function feeTarget(world, target) {
  if (target.trip_id != null) {
    const trip = world.trips.find(row => row.id === target.trip_id && !row.deleted);
    return { row: trip, month: trip.month, lines: (trip.fee_lines ??= []), legacy: false };
  }
  const row = world.legacy.find(item => item.id === target.legacy_row_id);
  return { row, month: row.current.month, lines: (row.fee_lines ??= []), legacy: true };
}
function syncFee(info) {
  const total = info.lines.length ? info.lines.reduce((sum, line) => sum + BigInt(line.amount_vnd), 0n) : null;
  if (info.legacy) {
    const cur = info.row.current;
    Object.assign(cur, { other_fee_vnd: total?.toString() ?? null, counted_vnd: String(BigInt(cur.unit_price_vnd) + (total ?? 0n)) });
  } else {
    const trip = info.row;
    trip.other_fee_vnd = total?.toString() ?? null;
    if (trip.unit_price_vnd != null) trip.amount_vnd = String(BigInt(trip.unit_price_vnd) + (total ?? 0n));
  }
}
// Id khoản phụ phí là khóa riêng như trong sổ thật. Một id ở hai dòng thì dữ liệu test sai: báo ngay, kẻo kiểm dòng này mà ghi dòng kia.
function oneRowPerLine(world) {
  const seen = new Set();
  for (const row of [...world.trips, ...world.legacy]) {
    for (const line of row.fee_lines ?? []) {
      if (seen.has(line.id)) throw Error(`Sổ giả: khoản phụ phí ${line.id} nằm ở hai nơi.`);
      seen.add(line.id);
    }
  }
}
// Khoản đang nằm ở đâu: một chỗ tra dùng chung cho phép so "số đã thấy" và lệnh ghi.
const lineTargetOf = (world, id) => [...world.trips.map(row => ({ trip_id: row.id, lines: row.fee_lines ?? [] })),
  ...world.legacy.map(row => ({ legacy_row_id: row.id, lines: row.fee_lines ?? [] }))].find(item => item.lines.some(line => line.id === id));
function applyFee(world, url, body) {
  const lineTarget = id => lineTargetOf(world, id);
  // XOA-PHI-MOT-LENH-01: như void_trip_fees — thiếu một khoản thì từ chối cả lệnh; mỗi chuyến một mục, một sự kiện.
  const many = url.endsWith('/void-many'), holders = many ? body.fee_line_ids.map(lineTarget) : [];
  const targets = url.endsWith('/add') ? body.targets : url.endsWith('/set') ? [body.target]
    : many ? (holders.includes(undefined) ? [] : [...new Map(holders.map(({ trip_id, legacy_row_id }) => [`${trip_id}:${legacy_row_id}`,
      trip_id != null ? { trip_id } : { legacy_row_id }])).values()])
    : (() => { const found = lineTarget(body.fee_line_id); return found ? [found.trip_id != null ? { trip_id: found.trip_id } : { legacy_row_id: found.legacy_row_id }] : []; })();
  if (!targets.length) return [409, { error: 'FEE_LINE_NOT_FOUND', message: 'Không tìm thấy khoản phụ phí. Tải lại sổ.' }];
  const infos = targets.map(target => feeTarget(world, target));
  if (infos.some(info => info.legacy && info.row.current.unit_price_vnd == null)) return [422, { error: 'LEGACY_NO_UNIT_PRICE', message: 'Dòng sổ gốc chưa có đơn giá.' }];
  const type = world.feeTypes.find(item => item.id === body.fee_type_id);
  if (!url.endsWith('/void') && body.amount_vnd != null && type && ((type.sign === 'positive' && body.amount_vnd.startsWith('-')) || (type.sign === 'negative' && !body.amount_vnd.startsWith('-')))) {
    return [422, { error: 'FEE_SIGN_INVALID', message: 'Dấu phụ phí không phù hợp với loại phí.' }];
  }
  const before = infos.map(info => ({ ...(info.legacy ? { legacy_row_id: info.row.id, counted_vnd: info.row.current.counted_vnd } : { trip_id: info.row.id }), fee_lines: info.lines.map(line => ({ ...line })) }));
  for (const info of infos) {
    // Như _change_trip_fees (GIU-GHI-CHU-PHI-01): đặt số mới thì ghi chú của các khoản cùng loại đi theo.
    const kept = url.endsWith('/set') ? [...new Set(info.lines.filter(line => line.fee_type_id === body.fee_type_id).map(line => line.note).filter(note => note?.trim()))].join('; ') : body.note;
    if (url.endsWith('/set')) info.lines.splice(0, info.lines.length, ...info.lines.filter(line => line.fee_type_id !== body.fee_type_id));
    if (many) info.lines.splice(0, info.lines.length, ...info.lines.filter(line => !body.fee_line_ids.includes(line.id)));
    if (url.endsWith('/replace') || url.endsWith('/void')) info.lines.splice(info.lines.findIndex(line => line.id === body.fee_line_id), 1);
    if (!url.endsWith('/void') && body.amount_vnd != null) info.lines.push({ id: world.nextFeeLine++, fee_type_id: body.fee_type_id, amount_vnd: body.amount_vnd, note: kept || null });
    syncFee(info);
  }
  if (world.vat?.length) applyVat(world);
  const kind = { add: 'add_trip_fees', set: 'set_trip_fee_type', replace: 'replace_trip_fee', void: 'void_trip_fee', 'void-many': 'void_trip_fee' }[url.split('/').pop()];
  world.events.unshift({ kind, actor: 'nguoi-thu', at: '2026-10-01T03:00:00Z', before: { targets: before, batch_count: infos.length },
    after: { targets: infos.map(info => ({ ...(info.legacy ? { legacy_row_id: info.row.id, counted_vnd: info.row.current.counted_vnd } : { trip_id: info.row.id }), fee_lines: info.lines })), batch_count: infos.length } });
  world.version += 1;
  // Như _change_trip_fees → _finish_command: kèm các khoản sau lệnh của từng dòng; trang nhận ra khoản mang mã mới và tổng mới nhờ phần này.
  return [200, { ok: true, version: world.version, targets: structuredClone(infos.map(info => ({
    ...(info.legacy ? { legacy_row_id: info.row.id } : { trip_id: info.row.id }), fee_lines: info.lines }))) }];
}

// NUT-XOA-DONG-02: như delete_rows — kiểm mọi dòng trước, một dòng không còn thì không xóa dòng nào; rồi gọi lần lượt lệnh xóa
// từng loại của sổ giả.
function deleteRows(world, rows) {
  const route = { trip: ['/api/v7/trips/delete', 'trip_id'], legacy: ['/api/v7/legacy/delete', 'legacy_row_id'],
    adjustment: ['/api/v7/months/adjust/delete', 'adjustment_id'] };
  const live = ({ kind, id }) => (kind === 'trip' ? world.trips.some(row => row.id === id && !row.deleted)
    : kind === 'legacy' ? world.legacy.some(row => row.id === id && !row.current?.deleted)
      : kind === 'adjustment' && world.adjustments.some(row => row.id === id && row.trip_id == null && row.legacy_row_id == null));
  if (!Array.isArray(rows) || !rows.length || rows.length > 50) return [400, { error: 'INVALID_COMMAND', message: 'Lệnh không hợp lệ.' }];
  const missing = rows.find(row => !live(row));
  if (missing) return [422, { error: 'ROW_NOT_FOUND', message: 'Có dòng không còn trong sổ, có thể đã xóa. Tải lại sổ.' }];
  for (const row of rows) {
    const [path, field] = route[row.kind];
    apply(world, path, { [field]: row.id, expected_version: world.version });   // như khóa con nối phiên bản của delete_rows
  }
  return [200, {}];
}
// Tính thử: chạy lệnh trên bản sao các dòng của sổ giả, so months[] trước/sau; trả các tháng có số đổi.
function previewDeleteRows(world, rows) {
  const copy = { ...world, trips: structuredClone(world.trips), legacy: structuredClone(world.legacy), adjustments: structuredClone(world.adjustments),
    receipts: structuredClone(world.receipts), events: [], failNext: null, nextEvent: world.nextEvent };
  const voidOne = rows?.length === 1 && rows[0].kind === 'receipt';
  const [status, result] = voidOne ? apply(copy, '/api/v7/receipts/void', { pid: rows[0].pid, reason: 'xem trước', expected_version: copy.version }) : deleteRows(copy, rows);
  if (status !== 200) return [status, result];
  const live = w => [w.trips.filter(trip => !trip.deleted), w.legacy.filter(row => !row.current?.deleted)];
  const keys = [...new Set([...world.trips, ...world.legacy.map(row => ({ month: row.current?.month ?? row.month }))].map(row => row.month)
    .concat(world.todayMonth ?? todayMonth))].sort();
  const before = monthsOf(world, keys, ...live(world)), after = monthsOf(copy, keys, ...live(copy));
  const months = before.map((old, index) => ({ month: old.month, charges_before: old.charges_vnd, charges_after: after[index].charges_vnd,
    received_before: old.received_vnd, received_after: after[index].received_vnd, end_before: old.end_of_month_vnd, end_after: after[index].end_of_month_vnd }))
    .filter(row => row.charges_before !== row.charges_after || row.received_before !== row.received_after || row.end_before !== row.end_after);
  return [200, { months, total_before: before.at(-1).end_of_month_vnd, total_after: after.at(-1).end_of_month_vnd, version: world.version }];
}

// SK-001: "số đã thấy" như _saw_month rồi _saw_check (tools/migrations/2027-01-01-v7-so-da-thay.sql). Dòng không còn, đã sang tháng khác, hay ô không
// còn đúng số người gửi đã thấy thì không ghi gì. Dòng sổ gốc còn so Thành tiền đang hiện (gồm VAT) ở ô đơn giá và phụ phí.
function sawRefusal(world, url, body) {
  const { saw } = body, fee = url.startsWith('/api/v7/trips/fees/');
  const target = body.target ?? body.targets?.[0] ?? (body.fee_line_id != null ? lineTargetOf(world, body.fee_line_id) ?? {} : body);
  const legacyRow = target.legacy_row_id != null ? world.legacy.find(row => row.id === target.legacy_row_id) : null;
  const trip = legacyRow ? null : world.trips.find(row => row.id === target.trip_id);
  if (body.fee_line_id != null && !legacyRow && !trip) return [409, { error: 'FEE_LINE_NOT_FOUND', message: 'Không tìm thấy khoản phụ phí. Tải lại sổ.' }];
  if (legacyRow ? legacyRow.current.deleted : target.legacy_row_id != null) return [422, { error: 'LEGACY_NOT_FOUND', message: 'Không tìm thấy dòng sổ gốc.' }];
  if (!legacyRow && (!trip || trip.deleted)) return [422, { error: 'TRIP_NOT_FOUND', message: 'Không tìm thấy chuyến.' }];
  const month = legacyRow ? legacyRow.current.month ?? legacyRow.month : trip.month;
  if (saw.month !== String(month).slice(0, 7)) return [409, { error: 'ROW_MOVED', message: 'Chuyến vừa chuyển sang tháng khác. Xem lại rồi chọn đúng ô.' }];
  const row = legacyRow ?? trip;
  const sum = type => (row.fee_lines ?? []).filter(line => line.fee_type_id === type).reduce((total, line) => total + BigInt(line.amount_vnd), 0n);
  const field = url === '/api/v7/trips/price' ? 'unit_price_vnd' : url === '/api/v7/trips/info' ? 'event_date' : url === '/api/v7/trips/domestic' ? 'domestic_vnd' : body.field;
  let current;
  if (body.fee_line_id != null) current = row.fee_lines.find(line => line.id === body.fee_line_id).amount_vnd;
  else if (fee) current = (row.fee_lines ?? []).some(line => line.fee_type_id === body.fee_type_id) ? String(sum(body.fee_type_id)) : null;
  else current = legacyRow ? (field === 'domestic_vnd' ? row.domestic_vnd : row.current[field]) : row[field];
  const seen = saw.state === 'value' ? saw.vnd ?? saw.text : null;
  const counted = legacyRow && (fee || field === 'unit_price_vnd') ? String(BigInt(row.current.counted_vnd) + BigInt(row.vat_vnd ?? 0)) : undefined;
  if (seen !== (current == null || current === '' ? null : String(current)) || saw.counted !== counted) {
    return [409, { error: 'CELL_CHANGED', message: 'Ô này vừa có người khác sửa. Tải lại rồi xem số mới.' }];
  }
  return null;
}

function apply(world, url, body) {
  oneRowPerLine(world);
  const fail = world.failNext;
  if (fail) { world.failNext = null; return [422, fail]; }
  // Danh mục loại phụ phí: dùng chung mọi sổ, không version sổ.
  if (url === '/api/v7/fee-types' || url === '/api/v7/fee-types/update') {
    world.catalogRequests.push(body);
    if (url.endsWith('/update')) {
      const type = world.feeTypes.find(item => item.id === body.fee_type_id);
      if (body.command === 'rename_fee_type') type.name = body.name;
      if (body.command === 'set_fee_type_kind') type.kind = body.kind;
      if (body.command === 'set_fee_type_active') type.active = body.active;
    } else {
      if (world.feeTypes.some(item => item.name.toLowerCase() === body.name.toLowerCase())) return [409, { error: 'FEE_TYPE_DUPLICATE', message: 'Tên loại phụ phí đã tồn tại.' }];
      world.feeTypes.push({ id: 20 + world.feeTypes.length, name: body.name, kind: body.kind, sign: 'positive', system_key: null, active: true, sort: 50 });
    }
    return [200, { ok: true }];
  }
  // COT-PHU-PHI-02: bộ cột phụ phí chung mọi sổ, không version sổ; lệnh mang bộ người gửi đang thấy, khác bộ máy chủ thì từ chối.
  if (url === '/api/v7/fee-columns') {
    world.catalogRequests.push(body);
    if (JSON.stringify(body.expected_fee_type_ids) !== JSON.stringify(world.feeColumns)) {
      return [409, { error: 'FEE_COLUMNS_CHANGED', message: 'Bộ cột phụ phí vừa được người khác đổi. Đã tải bộ mới, xem lại rồi thử tiếp.' }];
    }
    if (JSON.stringify(body.fee_type_ids) === JSON.stringify(world.feeColumns)) return [409, { error: 'NO_CHANGE', message: 'Nội dung không thay đổi.' }];
    // COT-PHU-PHI-03: loại rời bộ chung thì bỏ luôn cột riêng của nó (dòng của loại đang ở bộ chung không phải cột sổ chọn).
    const left = world.feeColumns.filter(id => !body.fee_type_ids.includes(id));
    world.bookColumns = (world.bookColumns ?? []).filter(id => !left.includes(id));
    world.feeColumns = [...body.fee_type_ids];
    return [200, { fee_columns: world.feeColumns }];
  }
  // SK-001, như _begin_command: lệnh mang saw đi tiếp cả khi gửi bản sổ cũ hơn, vì máy chủ so đúng ô; lệnh không mang thì so cả sổ.
  if (body.saw ? body.expected_version > world.version : body.expected_version !== world.version) return [409, { error: 'STALE_LEDGER' }];
  const refused = body.saw && sawRefusal(world, url, body);
  if (refused) return refused;
  if (url.startsWith('/api/v7/trips/fees/')) return applyFee(world, url, body);
  // COT-PHU-PHI-03: cột riêng của sổ, lệnh sổ như SQL set_book_fee_columns (loại đang ở bộ chung thì FEE_COLUMNS_CHANGED).
  if (url === '/api/v7/books/fee-columns') {
    if (body.fee_type_ids.some(id => world.feeColumns.includes(id))) {
      return [409, { error: 'FEE_COLUMNS_CHANGED', message: 'Bộ cột phụ phí vừa được người khác đổi. Đã tải bộ mới, xem lại rồi thử tiếp.' }];
    }
    if (JSON.stringify(body.fee_type_ids) === JSON.stringify(bookColumns(world))) return [409, { error: 'NO_CHANGE', message: 'Nội dung không thay đổi.' }];
    world.bookColumns = [...body.fee_type_ids];
    world.version += 1;
    return [200, { fee_columns: world.bookColumns, version: world.version }];
  }
  // VAT-SO-03: máy chủ giả kiểm như SQL (dòng nghi VAT gõ tay), thêm mốc ở mỗi tháng đổi, tính lại VAT chuyến web và dòng sổ gốc, ghi Lịch sử.
  if (url === '/api/v7/books/vat') {
    const next = month => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 10);
    // Mỗi tháng được đặt, tháng liền sau nó (trả lại bộ cũ) và các mốc đang có.
    const points = [...new Set([...body.settings.flatMap(item => [item.month, next(item.month)]), ...(world.vat ?? []).map(row => row.from_month)])].sort();
    const plan = points.map(month => ({ month, old: wantVat(world, [], month), set: wantVat(world, body.settings, month) }));
    if (plan.every(row => sameVat(row.old, row.set))) return [409, { error: 'NO_CHANGE', message: 'Nội dung không thay đổi.' }];
    if (vatPreview(world, body.settings).typed_rows && !body.confirm_typed) return [409, { error: 'VAT_ALREADY_TYPED', message: 'Có dòng đã có khoản phụ phí đúng bằng VAT.' }];
    const mark = set => ({ rate_pct: set.rate, price: set.price, other: set.other, except: set.except });
    const baseOf = set => (!set.price && !set.other && !set.except.length ? 'none' : set.price && !set.other && !set.except.length ? 'price'
      : set.price && set.other && sameVat(set, { ...set, except: vatExempt(world) }) ? 'row' : 'custom');
    const spans = plan.flatMap((row, index) => (sameVat(row.old, row.set) ? [] : [{ from: row.month, row,
      to: plan[index + 1] ? new Date(Date.UTC(Number(plan[index + 1].month.slice(0, 4)), Number(plan[index + 1].month.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10) : null }]));
    world.vat = plan.map(row => ({ from_month: row.month, base: baseOf(row.set), ...mark(row.set) }));
    applyVat(world);
    const said = pick => spans.map(({ from, to, row }) => ({ from, to, ...mark(row[pick]) }));
    world.events.unshift({ kind: 'customer_attr', actor: 'nguoi-thu', at: '2026-10-01T03:00:00Z',
      before: { customer: { id: 1 }, vat: { ranges: said('old') } }, after: { customer: { id: 1 }, vat: { ranges: said('set'), delta_vnd: '0', typed_rows: 0 } } });
    world.version += 1;
    return [200, { delta_vnd: '0', reallocated: [], version: world.version }];
  }
  if (url === '/api/v7/sheet/approve') {
    if (body.snapshot_sha256 !== world.sheetSync.snapshot_sha256) return [409, { error: 'STALE_SHEET' }];
    const row = world.sheetSync.items.find(item => item.sync_state === 'NEW');
    world.trips.push({ id: 200, month: monthOf(row.event_date), container: row.container, carrier: row.carrier,
      event_date: row.event_date, origin: row.origin, destination: row.destination, unit_price_vnd: null,
      other_fee_vnd: null, amount_vnd: null, note: 'Chuyến đồng bộ', status: 'confirmed', is_missing_price: true,
      is_fee_only: false, editable: true, info_editable: true, deleted: false });
    world.sheetSync = { ...world.sheetSync, items: [], new_count: 0, conflict_count: 0 };
    world.version += 1;
    return [200, { approved: 1, remaining: 0, complete: true }];
  }
  // Tách phụ phí theo bảng PS: thay khoản của từng chuyến READY bằng kế hoạch "sau", tổng giữ nguyên.
  if (url === '/api/v7/ps/fees') {
    if (world.psStale || body.snapshot_sha256 !== world.psFees.snapshot_sha256) return [409, { error: 'STALE_SHEET', message: 'Bảng PS đã đổi. Tải lại rồi tách.' }];
    for (const item of world.psFees.ready) {
      const info = feeTarget(world, item.target_kind === 'trip' ? { trip_id: item.target_id } : { legacy_row_id: item.target_id });
      const before = info.lines.map(line => ({ ...line }));
      info.lines.splice(0, info.lines.length, ...item.after.map(line => ({ id: world.nextFeeLine++, ...line })));
      syncFee(info);
      world.events.unshift({ kind: 'rewrite_trip_fees', actor: 'nguoi-thu', at: '2026-10-01T03:00:00Z',
        before: { targets: [{ [item.target_kind === 'trip' ? 'trip_id' : 'legacy_row_id']: item.target_id, fee_lines: before }], batch_count: 1 },
        after: { targets: [{ [item.target_kind === 'trip' ? 'trip_id' : 'legacy_row_id']: item.target_id, fee_lines: info.lines }], batch_count: 1 } });
    }
    const written = world.psFees.ready.length;
    world.psFees = { ...world.psFees, ready: [], ready_count: 0 };
    world.version += 1;
    return [200, { written, remaining: 0, complete: true, version: world.version }];
  }
  if (url === '/api/v7/sheet/tasks/keep' && body.task_kind === 'ps') {
    const item = world.psFees?.review.find(row => row.keepable && row.target_kind === body.target_kind && row.target_id === body.target_id
      && row.source_fingerprint === body.source_fingerprint);
    if (!item || body.expected_version !== world.version) return [409, { error: 'STALE_SHEET', message: 'Dòng PS đã đổi.' }];
    world.psFees.review = world.psFees.review.filter(row => row !== item);
    world.psFees.review_count = world.psFees.review.length;
    return [200, { kept: true, version: ++world.version }];
  }
  if (url === '/api/v7/sheet/tasks/keep') {
    const list = ['removed_items', 'cancelled_items'].find(key => world.sheetSync[key]?.some(row => row.trip_id === body.target_id));
    const item = world.sheetSync[list]?.find(row => row.trip_id === body.target_id);
    if (!item || item.source_fingerprint !== body.source_fingerprint) return [409, { error: 'STALE_SHEET' }];
    world.sheetSync[list] = world.sheetSync[list].filter(row => row !== item);
    world.sheetSync.removed_count = world.sheetSync.removed_items?.length ?? 0;
    return [200, { kept: true, version: ++world.version }];
  }
  if (url === '/api/v7/sheet/resolve') {
    const item = world.sheetSync.items.find(row => row.source_row === body.source_row || row.existing_id === body.target_id);
    if (!item || !item.changed_fields.includes(body.field)) return [404, { message: 'Không còn trường lệch.' }];
    item.changed_fields = item.changed_fields.filter(field => field !== body.field);
    if (!item.changed_fields.length) world.sheetSync = { ...world.sheetSync, items: world.sheetSync.items.filter(row => row !== item), conflict_count: Math.max(0, world.sheetSync.conflict_count - 1) };
    world.version += 1;
    return [200, { resolved: true, version: world.version }];
  }
  const event = (kind, before, after) => world.events.unshift({ kind, actor: 'nguoi-thu', at: '2026-10-01T03:00:00Z', before, after });
  // CHUNG-TU-01: phiếu thu và ảnh chứng từ giả; ảnh không đổi số tiền.
  if (url === '/api/v7/receipts') {
    const pid = `PH-${String(world.receipts.length + 1).padStart(3, '0')}`;
    world.receipts.push({ id: world.receipts.length + 1, pid, date: body.date, method: body.method, amount_vnd: body.amount_vnd,
      reference: body.reference ?? null, voided_by_event: null, void_reason: null,
      allocations: [{ id: 1, month: monthOf(body.date), kind: 'debt', amount_vnd: body.amount_vnd, superseded_by_event: null }] });
    event('receipt', {}, { pid, date: body.date, amount_vnd: body.amount_vnd });
    world.version += 1;
    return [200, { pid, receipt_id: world.receipts.length, version: world.version,
      allocations: world.receipts.at(-1).allocations }];
  }
  // Sửa phiếu (edit_receipt_meta, SUA-PHIEU-01): ô không gửi thì giữ nguyên; ghi chú rỗng là bỏ; Lịch sử luôn ghi đủ bốn ô trước → sau.
  if (url === '/api/v7/receipts/meta') {
    const receipt = world.receipts.find(item => item.pid === body.pid && item.voided_by_event == null);
    if (!receipt) return [422, { error: 'RECEIPT_NOT_FOUND', message: 'Không tìm thấy phiếu.' }];
    if (receipt.offset_pair_id != null && (body.date || body.method || body.amount_vnd)) return [422, { error: 'OFFSET_PAIR_REQUIRED', message: 'Khoản cấn trừ phải sửa theo cặp.' }];
    if (body.date > clock) return [422, { error: 'FUTURE_RECEIPT_DATE', message: 'Ngày phiếu không được sau hôm nay.' }];
    const pick = row => ({ date: row.date, method: row.method, reference: row.reference ?? null, amount_vnd: row.amount_vnd });
    const before = pick(receipt), after = { date: body.date ?? before.date, method: body.method ?? before.method, amount_vnd: body.amount_vnd ?? before.amount_vnd,
      reference: body.reference === undefined ? before.reference : body.reference.trim() || null };
    if (Object.keys(after).every(key => after[key] === before[key])) return [409, { error: 'NO_CHANGE', message: 'Nội dung không thay đổi.' }];
    Object.assign(receipt, after, { allocations: [{ id: 1, month: monthOf(after.date), kind: 'debt', amount_vnd: after.amount_vnd, superseded_by_event: null }] });
    if (world.total != null) world.total = String(BigInt(world.total) + BigInt(before.amount_vnd) - BigInt(after.amount_vnd));
    event('receipt_edit', { pid: body.pid, ...before }, { pid: body.pid, ...after });
    world.version += 1;
    return [200, { pid: body.pid, version: world.version, duplicate_reference: Boolean(after.reference)
      && world.receipts.some(row => row !== receipt && row.voided_by_event == null && row.reference === after.reference) }];
  }
  // Hủy phiếu: phiếu và phần trừ nợ của nó bị thay bằng sự kiện hủy, như void_receipt.
  if (url === '/api/v7/receipts/void') {
    const receipt = world.receipts.find(item => item.pid === body.pid && item.voided_by_event == null);
    if (!receipt) return [422, { error: 'RECEIPT_NOT_FOUND', message: 'Không tìm thấy phiếu.' }];
    const id = 100 + world.nextEvent++;
    Object.assign(receipt, { voided_by_event: id, void_reason: body.reason, voided_on: clock,
      allocations: receipt.allocations.map(line => ({ ...line, superseded_by_event: id })) });
    event('void', { pid: body.pid }, { pid: body.pid, reason: body.reason });
    world.version += 1;
    return [200, { pid: body.pid, version: world.version }];
  }
  // NUT-XOA-DONG-02: xóa nhiều dòng một lệnh (delete_rows) và tính thử (preview_delete_rows, không ghi gì).
  if (url === '/api/v7/rows/delete' || url === '/api/v7/rows/delete/preview') {
    if (url.endsWith('/preview')) return previewDeleteRows(world, body.rows);
    const result = deleteRows(world, body.rows);
    if (result[0] !== 200) return result;
    world.version += 1;
    return [200, { ok: true, deleted: body.rows.length, version: world.version }];
  }
  if (url === '/api/v7/receipts/images') {
    const data = Buffer.from(body.data_base64, 'base64');
    const sha256 = crypto.createHash('sha256').update(data).digest('hex');
    const active = world.images.filter(image => image.pid === body.pid && !image.removed);
    if (active.some(image => image.sha256 === sha256)) return [409, { error: 'IMAGE_DUPLICATE', message: 'Ảnh này đã có trong phiếu.' }];
    const image = { id: 900 + world.images.length, pid: body.pid, sha256, content_type: body.content_type, data: body.data_base64, removed: false };
    world.images.push(image);
    event('receipt_image', {}, { image: { id: image.id, pid: body.pid } });
    world.version += 1;
    return [200, { image: { id: image.id, pid: body.pid, sha256 }, duplicates: world.otherImages.filter(other => other.sha256 === sha256), version: world.version }];
  }
  if (url === '/api/v7/receipts/images/remove') {
    const image = world.images.find(item => item.id === body.image_id);
    image.removed = true;
    event('receipt_image_remove', { image: { id: image.id, pid: image.pid } }, { image: { id: image.id, pid: image.pid, removed: true, reason: body.reason } });
    world.version += 1;
    return [200, { image_id: image.id, removed: true, version: world.version }];
  }
  if (url === '/api/v7/trips/price') {
    const trip = world.trips.find(row => row.id === body.trip_id);
    // Như máy chủ: Thành tiền = đơn giá + phụ phí. Lệnh mang saw không gửi phụ phí, máy chủ giữ số đang có.
    const fee = body.saw ? trip.other_fee_vnd : body.other_fee_vnd;
    Object.assign(trip, { unit_price_vnd: body.unit_price_vnd, other_fee_vnd: fee, is_missing_price: false,
      amount_vnd: body.unit_price_vnd == null ? null : String(BigInt(body.unit_price_vnd) + BigInt(fee ?? 0)) });
    event('price_edit', { price: {} }, { price: {} });
  } else if (url === '/api/v7/trips/info') {
    const trip = world.trips.find(row => row.id === body.trip_id && !row.deleted);
    const before = { id: trip.id, field: body.field, value: trip[body.field], debt_month: trip.month, status: trip.status };
    trip[body.field] = body.value;
    if (body.field === 'event_date') trip.month = monthOf(body.value);
    const after = { trip: { ...before, value: body.value, debt_month: trip.month } };
    if (trip.month !== before.debt_month) Object.assign(after, { moved_from_month: before.debt_month, moved_to_month: trip.month });
    event('trip_edit', { trip: before }, after);
  } else if (url === '/api/v7/trips/domestic') {   // COT-CUOC-TAU-01: như set_trip_domestic, không đổi tiền
    const trip = world.trips.find(row => row.id === body.trip_id && !row.deleted);
    const before = { id: trip.id, field: 'domestic_vnd', value: trip.domestic_vnd ?? null, debt_month: trip.month, status: trip.status };
    trip.domestic_vnd = body.domestic_vnd;
    event('trip_edit', { trip: before }, { trip: { ...before, value: body.domestic_vnd } });
  } else if (url === '/api/v7/trips/note') {   // GHI-CHU-CHUYEN-01: ghi chú một ô của chuyến hoặc dòng sổ gốc, không đổi tiền
    const { trip_id: tripId, legacy_row_id: legacyId } = body.target;
    const row = tripId != null ? world.trips.find(item => item.id === tripId) : world.legacy.find(item => item.id === legacyId);
    const [name, base] = tripId != null ? ['trip', { id: tripId }] : ['legacy', { ...row.current }];
    const side = value => ({ [name]: { ...base, field: 'cell_note', cell: body.field, value } }), { [body.field]: old, ...others } = row.cell_notes;
    event(`${name}_edit`, side(old?.text ?? null), side(body.note || null));
    row.cell_notes = body.note ? { ...others, [body.field]: { text: body.note, by: 'nhap', at: '2026-10-02T03:00:00Z' } } : others;
  } else if (url === '/api/v7/trips/vat') {   // VAT-MOT-CHUYEN-01: như set_row_vat, bỏ hay tính lại VAT của một chuyến
    const { trip_id: tripId, legacy_row_id: legacyId } = body.target, name = tripId != null ? 'trip' : 'legacy';
    const row = tripId != null ? world.trips.find(item => item.id === tripId) : world.legacy.find(item => item.id === legacyId);
    if (body.skip && vatSetAt(world, row.month).base === 'none') return [409, { error: 'VAT_NOT_SET', message: 'Tháng này sổ không tính VAT nên không có gì để bỏ.' }];
    const side = () => ({ [name]: { ...(tripId != null ? { id: tripId } : row.current), field: 'vat_vnd', value: row.vat_skip ? null : row.vat_vnd, vat_skip: Boolean(row.vat_skip),
      amount_vnd: String(BigInt((tripId != null ? row.amount_vnd : row.current.counted_vnd) ?? 0) + (tripId != null ? 0n : BigInt(row.vat_vnd ?? 0))) } });
    const before = side();
    row.vat_skip = body.skip;
    applyVat(world);
    event(`${name}_edit`, before, side());
  } else if (url === '/api/v7/trips/delete') {
    const trip = world.trips.find(row => row.id === body.trip_id);
    event('trip_delete', { trip: { ...trip } }, { trip: { id: trip.id, deleted: true } });
    trip.deleted = true;
  } else if (url === '/api/v7/legacy/edit' || url === '/api/v7/legacy/delete') {
    const row = world.legacy.find(item => item.id === body.legacy_row_id);
    const old = { ...row.current };
    const next = { ...old };
    if (body.field === 'domestic_vnd') {   // CUOC-TAU-TRA-HO-01: cước nội địa của dòng sổ gốc, không đổi tiền
      event('legacy_edit', { legacy: { ...old, field: body.field, value: row.domestic_vnd ?? null } }, { legacy: { ...old, field: body.field, value: body.value || null } });
      row.domestic_vnd = body.value || null;
    } else {
    if (url.endsWith('delete')) Object.assign(next, { deleted: true, counted_vnd: '0' });
    else {
      next[body.field] = body.value === '' ? null : body.value;
      if (body.field === 'event_date') next.month = monthOf(body.value);
      if (body.field.endsWith('_vnd')) next.counted_vnd = next.unit_price_vnd == null ? '0' : String(BigInt(next.unit_price_vnd) + BigInt(next.other_fee_vnd ?? 0));
    }
    const delta = BigInt(next.counted_vnd) - BigInt(old.counted_vnd);
    if (delta !== 0n) world.adjustments.push({ id: world.adjustments.length + 1, month: old.month, trip_id: null, legacy_row_id: row.id, amount_vnd: delta.toString(), note: null });
    row.current = next;
    event(url.endsWith('delete') ? 'legacy_delete' : 'legacy_edit', { legacy: { ...old, field: body.field, value: old[body.field] } }, { legacy: { ...next, field: body.field, value: next[body.field] } });
    }
  } else if (url === '/api/v7/price-table/preview') {
    // BANG-GIA-05: xem trước không ghi gì, không tăng version; số do test đặt như lệnh lưu. world.previewFail: máy chủ chưa tính được.
    if (body.expected_version !== world.version) return [409, { error: 'STALE_LEDGER', message: 'Sổ đã thay đổi. Tải lại rồi thử tiếp.' }];
    if (world.previewFail) return [503, { error: 'DB_UNAVAILABLE', message: 'Sổ tạm thời không truy cập được.' }];
    return [200, { price_table: body.price_table, version: world.version, repriced_trips: (world.repricedTrips ?? []).map(trip => ({ tier: 'khach', ...trip })),
      repriced_delta_vnd: world.repricedDelta ?? '0', locked_trips: world.lockedTrips ?? 0, no_price_trips: world.noPriceTrips ?? 0,
      typed_trips: world.typedTrips ?? 0, ready_count: world.readyAfter ?? 0, ready_total_vnd: '0' }];
  } else if (url === '/api/v7/price-table') {
    if (body.expected_version !== world.version) return [409, { error: 'STALE_LEDGER', message: 'Sổ đã thay đổi. Tải lại rồi thử tiếp.' }];
    const before = world.priceTable ?? { tt_shippers: [], locations: [], periods: [] };
    world.priceTable = body.price_table;
    event('price_table_edit', { price_table: before }, { price_table: body.price_table });
    world.version += 1;
    const locked = world.lockedTrips ?? 0, noPrice = world.noPriceTrips ?? 0;
    return [200, { price_table: body.price_table, affected_trips: locked + noPrice, repriced_trips: world.repricedTrips ?? [],
      repriced_delta_vnd: world.repricedDelta ?? '0', locked_trips: locked, no_price_trips: noPrice, reallocated: [], version: world.version }];
  } else if (url === '/api/v7/price-table/apply') {
    const status = world.priceStatus;
    const rows = body.trip_ids.map(id => status.trips.find(row => row.trip_id === id));
    const before = rows.map(row => ({ trip_id: row.trip_id, unit_price_vnd: world.trips.find(trip => trip.id === row.trip_id).unit_price_vnd }));
    for (const row of rows) {
      const trip = world.trips.find(item => item.id === row.trip_id);
      Object.assign(trip, { unit_price_vnd: row.lookup.unit_price_vnd, amount_vnd: row.lookup.unit_price_vnd, is_missing_price: false });
      Object.assign(row, { unit_price_vnd: row.lookup.unit_price_vnd, ready: false, differs: false, from_table: true });
    }
    world.priceStatus = { ...status, ready_count: status.trips.filter(row => row.ready).length, ready_total_vnd: '0', reapply_count: 0 };
    event('price_table_apply', { trips: before }, { trips: rows.map(row => ({ trip_id: row.trip_id, unit_price_vnd: row.lookup.unit_price_vnd })) });
  } else if (url === '/api/v7/months/adjust') {
    // Như adjust_month: mỗi lệnh thêm một dòng điều chỉnh cả tháng.
    const row = { id: 1000 + world.adjustments.length, month: body.debt_month, trip_id: null, legacy_row_id: null, amount_vnd: body.amount_vnd, note: body.note };
    world.adjustments = [...world.adjustments, row];
    event('adjust_month', {}, { adjustment: { ...row } });
  } else if (url === '/api/v7/months/adjust/delete') {
    const row = world.adjustments.find(item => item.id === body.adjustment_id && item.trip_id == null && item.legacy_row_id == null);
    if (!row) return [422, { error: 'ADJUSTMENT_NOT_FOUND', message: 'Không tìm thấy dòng điều chỉnh cả tháng, có thể đã xóa. Tải lại sổ.' }];
    world.adjustments = world.adjustments.filter(item => item !== row);
    event('adjust_month_delete', { adjustment: { ...row } }, { adjustment: { id: row.id, month: row.month, amount_vnd: '0', deleted: true } });
  } else if (url === '/api/v7/months/adjust/edit') {
    // Như edit_month_adjustment (SUA-DC-THANG-01): ghi dòng mới cùng tháng rồi xóa dòng cũ, một lệnh.
    const old = world.adjustments.find(item => item.id === body.adjustment_id && item.trip_id == null && item.legacy_row_id == null);
    if (!old) return [422, { error: 'ADJUSTMENT_NOT_FOUND', message: 'Không tìm thấy dòng điều chỉnh cả tháng, có thể đã xóa. Tải lại sổ.' }];
    const row = { ...old, id: 2000 + world.adjustments.length, amount_vnd: body.amount_vnd, note: body.note };
    world.adjustments = [...world.adjustments.filter(item => item !== old), row];
    event('adjust_month', {}, { adjustment: { ...row } });
    event('adjust_month_delete', { adjustment: { ...old } }, { adjustment: { id: old.id, month: old.month, amount_vnd: '0', deleted: true } });
  } else if (url === '/api/v7/sheet/road/assign') {
    // WEB-CHINH-01: chuyến bộ chờ chọn sổ vào sổ khác; sổ đang mở không đổi tiền, dòng chờ thôi hiện.
    world.sheetRoad = { ...world.sheetRoad, items: world.sheetRoad.items.filter(item => item.source_fingerprint !== body.source_fingerprint) };
    return [200, { approved: 1, remaining: 0, complete: true, review_count: 0, pending_review: [], pasted: [], target_customer_id: body.target_customer_id }];
  } else if (url === '/api/v7/trips/paste') {
    for (const trip of body.trips) {
      const [d, m, y] = trip.date.split('/');
      world.trips.push({ id: 100 + world.trips.length, month: `${y}-${m}-01`, container: trip.container, carrier: trip.carrier, event_date: `${y}-${m}-${d}`,
        origin: trip.from, destination: trip.to, unit_price_vnd: trip.unitPriceVnd, other_fee_vnd: trip.otherFeeVnd, amount_vnd: trip.unitPriceVnd,
        status: 'confirmed', is_missing_price: trip.unitPriceVnd === null, is_fee_only: false, editable: true, info_editable: true, deleted: false });
    }
    event('paste', {}, { trips: body.trips });
  } else return [404, { error: 'NOT_FOUND' }];
  world.version += 1;
  // Như API thật (_finish_command): lệnh ghi trả phiên bản sổ mới.
  return [200, { ok: true, version: world.version }];
}

const WRITE_DELAY = Number(process.env.WEBDEBIT_TEST_WRITE_DELAY_MS) || 0;
// NHAP-LIEU-01 chặng 3: WEBDEBIT_NHAP_LOI=1 chạy các bộ test này qua đường nhập mới (?nhap-loi=1), 0 là đường cũ. Đặt biến thì gói JS được
// dựng tại chỗ từ file nguồn (không đọc gói sinh sẵn).
const NHAP_LOI = process.env.WEBDEBIT_NHAP_LOI;
let packed = null;
async function fromSources(page) {
  packed ??= require('../../scripts/build-so-khach-pack.js').build();
  await page.route('**/so-khach-v7-pack.js', route => route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: packed.js }));
  await page.route('**/so-khach-v7-pack.css', route => route.fulfill({ contentType: 'text/css; charset=utf-8', body: packed.css }));
}
async function withPage(fn, setup = () => {}) {
  const world = makeWorld();
  setup(world);
  oneRowPerLine(world);
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    // TIM-CONT-01: kết quả tìm số cont do test đặt (world.containers); ghi lại chuỗi đã hỏi.
    if (url.pathname === '/api/v7/containers/find') {
      (world.contReads ??= []).push(url.searchParams.get('q'));
      send(200, world.containers ?? { query: '', more: false, items: [] });
      return;
    }
    if (url.pathname === '/api/v7/customers') { send(200, { customers: world.customers ?? [{ id: 1, name: 'Khách Thử Sửa', status: 'active' }], demo: true }); return; }
    if (url.pathname.startsWith('/api/v7/presence')) {   // PRESENCE-01: không vào world.requests; SSE không có nên trang hỏi định kỳ
      const chunks = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        if (req.method === 'POST') (world.presenceReports ??= []).push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        send(200, { people: world.people ?? [] });
      });
      return;
    }
    if (url.pathname === '/api/v7/client-log') {   // GHI-CAU-BAO-01: không vào world.requests (không phải lệnh sổ)
      const chunks = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => { (world.clientLogs ??= []).push(JSON.parse(Buffer.concat(chunks).toString('utf8'))); send(200, { ok: true }); });
      return;
    }
    if (url.pathname === '/api/v7/hoi' && req.method === 'GET') { send(200, { bat: false }); return; }   // HOI-WEB-01: ô hỏi đáp tắt, không phải lệnh sổ
    if (url.pathname === '/api/v7/ledger') {
      world.reads++;
      const body = ledger(world);
      if (url.searchParams.get('book') === '1') delete body.ship_order;   // lượt đọc ngay sau khi ghi không có phần chiếu, như máy chủ thật
      send(200, body);
      return;
    }
    // MO-SO-NHANH-02: Lịch sử đọc riêng như server thật. world.eventsFail: lỗi một lần để thử nút Thử lại.
    if (url.pathname === '/api/v7/ledger/events') {
      world.eventReads = (world.eventReads ?? 0) + 1;
      if (world.eventsFail) { world.eventsFail = false; send(503, { error: 'DB_UNAVAILABLE', message: 'Sổ tạm thời không truy cập được.' }); return; }
      send(200, { customer_id: 1, version: world.version, events: world.events });
      return;
    }
    if (url.pathname === '/api/v7/fee-types' && req.method === 'GET') { send(200, { fee_types: world.feeTypes }); return; }
    // DEBIT-NOTE-03: cấu hình debit note do test đặt (world.debitConfig); không đặt thì như máy chủ cũ chưa có route.
    if (url.pathname === '/api/v7/debit-note/config' && req.method === 'GET') {
      (world.debitConfigReads ??= []).push(url.search);
      if (world.debitConfig) send(200, { config: world.debitConfig }); else send(404, { error: 'NOT_FOUND' });
      return;
    }
    // THONG-TIN-CTY-01: danh bạ khách và tài khoản nhận tiền do test đặt (world.companyInfo); không đặt thì như chưa bật job.
    if (url.pathname === '/api/v7/company-info' && req.method === 'GET') {
      (world.companyInfoReads ??= []).push(url.search);
      send(200, world.companyInfo ?? { available: false });
      return;
    }
    // GHI-CHU-KHACH-01: giấy nhớ của khách (world.marks), theo hợp đồng v7_api_zalo.py; không vào world.requests (không phải lệnh sổ).
    // world.marksOff: máy chủ chưa có đường này. world.markFail: lệnh kế tiếp đã lưu mà vẫn báo lỗi ('late') hoặc hỏng hẳn ('down').
    if (url.pathname.startsWith('/api/v7/marks')) {
      const marks = world.marks ??= [], chunks = [];
      if (world.marksOff) { send(404, { error: 'NOT_FOUND' }); return; }
      const pictures = world.markImages ??= [];   // { id, content_type, data_base64 }; đưa lại đúng ảnh cũ thì trả mã cũ
      if (url.pathname === '/api/v7/marks/image') {
        const picture = pictures.find(item => item.id === Number(url.searchParams.get('id')));
        if (picture) send(200, picture); else send(422, { error: 'IMAGE_NOT_FOUND', message: 'Không tìm thấy ảnh.' });
        return;
      }
      if (req.method === 'GET') { send(200, { marks: [...marks].reverse() }); return; }
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')), fail = world.markFail;
        world.markFail = null;
        (world.markPosts ??= []).push({ path: url.pathname, body });
        if (fail === 'down') { send(503, { error: 'DB_UNAVAILABLE', message: 'Sổ tạm thời không truy cập được.' }); return; }
        let row;
        if (url.pathname.endsWith('/images')) {
          const { content_type, data_base64 } = body;
          let picture = pictures.find(item => item.data_base64 === data_base64);
          if (!picture) pictures.push(picture = { id: 501 + pictures.length, content_type, data_base64 });
          row = { image_id: picture.id };
        } else if (url.pathname.endsWith('/cancel')) {
          row = marks.find(item => item.id === body.id);
          if (row.cancelled_at) { send(409, { error: 'MARK_ALREADY_CANCELLED', message: 'Dấu này đã được bỏ.' }); return; }
          Object.assign(row, { cancelled_at: '2026-10-20T03:00:00Z', cancel_reason: body.reason });
        } else {
          row = marks.find(item => item.idempotency_key === body.idempotency_key);
          if (!row) marks.push(row = { id: marks.length + 1, created_by: 'lan@thu.test', created_name: 'Lan', created_at: '2026-10-20T03:00:00Z', cancelled_at: null, image_id: null, ...body });
        }
        if (fail === 'late') { send(503, { error: 'DB_UNAVAILABLE', message: 'Sổ tạm thời không truy cập được.' }); return; }
        send(200, row);
      });
      return;
    }
    if (url.pathname === '/api/v7/receipt-images') {
      send(200, { images: world.images.filter(image => !image.removed).map(({ id, pid, sha256, content_type }) => ({ id, pid, sha256, content_type })) });
      return;
    }
    if (url.pathname === '/api/v7/receipt-image') {
      const image = world.images.find(item => item.id === Number(url.searchParams.get('id')));
      if (image) send(200, { id: image.id, content_type: image.content_type, data_base64: image.data }); else send(422, { error: 'IMAGE_NOT_FOUND' });
      return;
    }
    if (url.pathname === '/api/v7/receipt-images/find') {
      (world.finds ??= []).push(url.searchParams.get('sha256'));
      send(200, { matches: world.otherImages.filter(other => other.sha256 === url.searchParams.get('sha256')) });
      return;
    }
    // BANG-GIA-01: bảng giá và trạng thái giá do test đặt sẵn (world.priceTable, world.priceStatus).
    if (url.pathname === '/api/v7/price-table' && req.method === 'GET') {
      send(200, { customer_id: 1, version: world.version, price_table: world.priceTable ?? { tt_shippers: [], locations: [], periods: [] },
        book_shippers: world.bookShippers ?? [] });
      return;
    }
    if (url.pathname === '/api/v7/price-table/status') {
      send(200, world.priceStatus ?? { customer_id: 1, version: world.version, has_table: false, trips: [], ready_count: 0,
        ready_total_vnd: '0', ready_months: [], reapply_count: 0 });
      return;
    }
    if (url.pathname === '/api/v7/books/vat/preview') {   // VAT-SO-03, chỉ đọc
      const settings = JSON.parse(url.searchParams.get('settings'));
      (world.vatPreviews ??= []).push(settings);
      if (world.previewVatFail) send(503, { error: 'DB_UNAVAILABLE', message: 'Sổ tạm thời không truy cập được.' });
      else send(200, vatPreview(world, settings));
      return;
    }
    if (url.pathname === '/api/v7/sheet/refresh') {   // nút Làm mới: mặc định server chưa bật
      world.refreshCalls.push(req.method);
      if (world.sheetRefresh) send(200, world.sheetRefresh(req.method)); else send(404, { error: 'NOT_FOUND' });
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        // NHAP-NHANH-01: WEBDEBIT_TEST_WRITE_DELAY_MS=<ms> làm mọi lệnh ghi tới máy chủ giả chậm như runner CI chậm, để lộ
        // test còn đọc world.requests trước khi hàng đợi ghi nền gửi hết (chạy: set biến rồi npm run test:browser).
        const run = () => { world.requests.push({ path: url.pathname, body }); send(...apply(world, url.pathname, body)); };
        if (WRITE_DELAY) setTimeout(run, WRITE_DELAY); else run();
      });
      return;
    }
    const file = path.join(__dirname, url.pathname.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : file.endsWith('.css') ? 'text/css' : 'text/javascript; charset=utf-8' });
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));    // SO-GON-04: sổ chỉ mở sẵn tháng hiện tại và tháng liền trước. Dữ liệu giả nằm ở tháng 9/2026 nên mặc định mở tháng đó
    // (?month=) để test không đổi theo ngày chạy; world.month = null để thử đúng mặc định.
    const month = world.month === undefined ? '&month=2026-09' : world.month ? `&month=${world.month}` : '';
    if (world.clock) await page.clock.setFixedTime(world.clock);   // ca cần đúng một ngày khác thì dừng đồng hồ trang ở đó
    else await pinDate(page.context());
    if (NHAP_LOI !== undefined) await fromSources(page);
    await world.beforeOpen?.(page);   // cho test chặn phản hồi trước khi trang mở (dữ liệu về muộn)
    await page.goto(`http://127.0.0.1:${server.address().port}/so-khach-v7-live.html?customer=1${month}${world.query ?? ''}${NHAP_LOI === '1' ? '&nhap-loi=1' : ''}`);
    await page.waitForSelector('.book-head');
    await customersLoaded(page);
    if (!world.holdsReads) await settled(page, 30_000);   // ca tự giữ một lượt đọc phụ thì đặt world.holdsReads và tự chờ
    const shot = async name => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true }); } };
    await fn({ page, world, shot });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
}

// Danh sách khách tải song song với sổ; về sau thì vẽ lại cả sổ (redraw trong loadCustomers), tách phần tử
// vừa lấy khỏi DOM (rect = 0). Chờ nó xong (#customer-count có chữ) mới thao tác hay đo. Từ MO-SO-NHANH-01 GET sổ bắt đầu ở đầu
// <head> nên sổ gần như luôn vẽ trước danh sách khách; CI windows 4/11/2026 đỏ đúng cửa sổ này sau page.reload() (tái hiện
// tại máy khi /api/v7/customers chậm 30 ms). Vì vậy mọi test tải lại trang bằng reload() dưới đây, không gọi page.reload() thẳng.
// Có danh sách khách rồi vẫn còn lần vẽ của nó (khung hình kế) và của danh mục phụ phí, trạng thái giá, ảnh chứng từ về muộn: chờ
// settled() cho hết, kẻo lần vẽ đó chen giữa cú bấm và phép đo của test (công thức vừa mở đóng lại, CI windows 24/12/2026).
const customersLoaded = page => page.waitForFunction(() => document.querySelector('#customer-count')?.textContent);
async function reload(page) {
  await page.reload();
  await customersLoaded(page);
  await settled(page, 30_000);
}

// Đóng tab hay tải lại trang ngay lúc này thì trình duyệt có hỏi trước không.
const leaving = page => page.evaluate(() => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
});

const tripCell = (page, field, id = 11) => page.locator(`.info-edit[data-kind="trip"][data-id="${id}"][data-field="${field}"]`);
const legacyCell = (page, id, field) => page.locator(`.info-edit[data-kind="legacy"][data-id="${id}"][data-field="${field}"]`);
const posts = world => world.requests.map(item => [item.path, item.body]);

// SO-GON-05: sổ hiện một tháng; sang tháng khác bằng chip như người dùng, chờ bảng tháng đó vẽ xong. `key` là yyyy-mm hoặc ngày.
async function viewMonth(page, key) {
  const month = key.slice(0, 7);
  await page.locator(`.month-chip[data-month="${month}"]`).click();
  // Tháng không có dòng nào thì thân tháng cao 0px: chờ có mặt, không chờ "nhìn thấy".
  await page.locator(`#thang-${month} .month-body`).waitFor({ state: 'attached' });
}

// NHAP-NHANH-01: bản sổ của hàng đợi ghi nền vẽ lại #app bất cứ lúc nào (trang chọn lại đúng ô sau khi vẽ). Một lần
// locator.evaluate có thể bắt ô cũ vừa bị thay, nên hỏi lại tới khi đúng (mỗi lần locator tìm ô mới), tối đa `timeout`.
async function focused(locator, timeout = 2000) {
  const end = Date.now() + timeout;
  for (;;) {
    const ok = await locator.evaluate(node => node === document.activeElement).catch(() => false);
    if (ok || Date.now() > end) return ok;
    await new Promise(done => setTimeout(done, 50));
  }
}

// CHO-GHI-01: chờ trang hết việc ghi/đọc sổ — mọi lệnh đã gửi (hàng đợi ghi nền NHAP-NHANH-01, lệnh thường, chuỗi giá, lệnh
// các phần gửi thẳng) đã có phản hồi, sổ đã đọc lại và vẽ bản đó (SoKhachV7Api.idle, so-khach-v7-api.js). Chờ đúng trạng
// thái chứ không chờ chữ "Đang lưu…" hay hẹn giờ; kiểm lệnh đã gửi (posts, world.requests) sau bước này. Lệnh kẹt vì lỗi
// hay mất mạng không còn chạy nên không chờ mãi. Hạn giờ đếm ở Node vì test có thể đã cài đồng hồ giả trong trang.
async function settled(page, timeout = 5000) {
  let timer;
  const late = new Promise((_, fail) => {
    timer = setTimeout(async () => {
      const busy = await page.evaluate(() => window.SoKhachV7Api.busyCount()).catch(() => '?');
      fail(Error(`settled: trang còn ${busy} việc ghi/đọc sổ sau ${timeout} ms`));
    }, timeout);
  });
  const idle = page.evaluate(() => window.SoKhachV7Api.idle());
  idle.catch(() => {});   // quá hạn rồi trang mới đóng: không thành lỗi lạc
  try { await Promise.race([idle, late]); }
  finally { clearTimeout(timer); }
}

// Nửa giây đầu bấm nút Chuyển chưa tính (PHIEU-ROI-O-01): ca nào bấm thật thì chờ như người đọc xong câu hỏi.
const readQuestion = async page => { await page.locator('.move-ask').waitFor(); await page.waitForTimeout(500); };

// nhapLoi: đang chạy qua đường nhập mới, cho những kỳ vọng được phép khác (lệnh mang saw, ô đụng độ dừng riêng, dòng đổi chỗ).
module.exports = { clock, now, todayMonth, withPage, reload, tripCell, legacyCell, posts, viewMonth, focused, settled, readQuestion, leaving, nhapLoi: NHAP_LOI === '1' };
