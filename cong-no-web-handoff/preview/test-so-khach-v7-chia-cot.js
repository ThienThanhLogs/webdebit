/* SO-GON-08 gói 3: chia bề ngang cột bảng chuyến của Sổ khách (so-khach-v7-chia-cot.js). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('./so-khach-v7-chia-cot.js');

// STT, Số container, Hãng tàu, Shipper, Ngày chuyến, Tuyến, Đơn giá, bốn cột phí riêng trống, Khác, Thành tiền
// (bề ngang tối thiểu như so-khach-v7-ui.js; Đơn giá 116px từ SO-GON-08 gói 8).
const base = [60, 116, 88, 90, 92, 150, 116, 60, 60, 60, 60, 100, 160];
const sum = list => list.reduce((total, value) => total + value, 0);
const fees = [100, 120, 95, 95].map((need, index) => ({ index: 7 + index, need }));

test('màn rộng: cột phí được trước tới khi tên một dòng; Tuyến, Shipper có trần; cộng đúng bề ngang vùng sổ', () => {
  const wide = C.spread(base, { fit: 1800, route: 5, shipper: 3, fees });
  assert.equal(sum(wide), 1800);
  fees.forEach(fee => assert.ok(wide[fee.index] >= fee.need, `cột ${fee.index}: ${wide[fee.index]} < ${fee.need}`));
  assert.ok(wide[5] <= C.ROUTE_MAX + 20, `Tuyến ${wide[5]}`);
  assert.ok(wide[3] <= C.SHIPPER_MAX + 20, `Shipper ${wide[3]}`);
  assert.equal(wide[0], 60, 'STT giữ nguyên');
});

test('khổ 1280, bảng ít cột: Shipper khoảng 2/5 chỗ dư, Tuyến phần còn lại', () => {
  const few = [60, 116, 88, 90, 92, 150, 116, 100, 160];
  const wide = C.spread(few, { fit: 1160, route: 5, shipper: 3 });
  const extra = 1160 - sum(few);
  assert.deepEqual([wide[3], wide[5]], [90 + Math.floor(extra / 2.4 + 10), 150 + extra - Math.floor(extra / 2.4 + 10)]);
  assert.deepEqual(C.spread(base, { fit: 0, route: 5, shipper: 3, fees }).slice(3, 6), [100, 92, 140], 'chưa đo: như cũ');
});

test('chỗ dư ít: cột phí cần ít được trước, Tuyến và Shipper không lấy thêm', () => {
  const wide = C.spread(base, { fit: sum(base) + 70, route: 5, shipper: 3, fees });
  assert.deepEqual([wide[9], wide[10]], [95, 95]);
  assert.deepEqual([wide[3], wide[5]], [90, 150]);
  assert.equal(sum(wide), sum(base) + 70);
});

test('thiếu chỗ (1280 nhiều cột): Tuyến nhường tới 110, Shipper giữ 90 (SO-GON-08 mục 20, gói 8)', () => {
  assert.deepEqual(C.spread(base, { fit: sum(base) - 30, route: 5, shipper: 3, fees }).slice(3, 6), [100, 92, 110]);
  // Thiếu nhiều hơn chỗ hai cột nhường được: Shipper vẫn 90 (trước bị ép tới 70, chữ chủ hàng thành "…"); bảng cuộn ngang.
  const tight = C.spread(base, { fit: sum(base) - 200, route: 5, shipper: 3, fees });
  assert.deepEqual([tight[3], tight[4], tight[6]], [C.SHIPPER_MIN, 92, 116]);
  assert.ok(sum(tight) > sum(base) - 200);
});

test('bảng rộng hơn khung: khi chưa cuộn, mép cột ghim trùng mép một cột, không cột nào hiện nửa con số (SO-GON-08 mục 31)', () => {
  const least = sum(base) - 40;   // Tuyến đã nhường tới 110, Shipper còn 90
  for (let fit = 800; fit < least; fit += 13) {
    const wide = C.spread(base, { fit, route: 5, shipper: 3, fees });
    const edges = wide.map((_, index) => sum(wide.slice(0, index + 1)));
    assert.ok(edges.includes(fit - wide.at(-1)), `${fit}: ${wide.join()}`);
    assert.ok(wide[5] >= 110 && wide[5] < 110 + 116, `Tuyến ${wide[5]}`);
  }
  // Khung hẹp tới mức Tuyến còn chưa hiện trọn: chỉ chữ bị che, giữ 110.
  assert.equal(C.spread(base, { fit: 650, route: 5, shipper: 3, fees })[5], 110);
});

test('tháng có tuyến dài: Tuyến rộng tới khi hiện đủ, trần 420; tuyến ngắn vẫn theo trần 300', () => {
  const few = [48, 116, 72, 92, 150, 116, 100, 100, 100, 100, 104, 160];
  const route = need => C.spread(few, { fit: 1500, route: 4, routeNeed: need })[4];
  assert.ok(route(0) >= C.ROUTE_MAX && route(0) < 330);
  assert.equal(route(250), route(0));
  assert.ok(route(380) >= 380);
  assert.equal(route(900), route(C.ROUTE_LONG));
  assert.equal(sum(C.spread(few, { fit: 1500, route: 4, routeNeed: 380 })), 1500);
  assert.equal(C.routeWidth([['Nơi A', 'Nơi B']], 'Segoe UI'), 0, 'ngoài trình duyệt không đo được chữ');
});

test('màn rộng nhiều cột phí: Tuyến rồi Shipper hiện đủ chữ trước, tên cột phí nhận phần còn lại (THANH-CHUYEN-01)', () => {
  const many = [60, 116, 88, 90, 92, 150, 116, 60, 60, 60, 60, 60, 60, 60, 100, 160];
  const names = [87, 74, 70, 67, 118, 88, 87].map((need, index) => ({ index: 7 + index, need }));
  const wide = C.spread(many, { fit: 1782, route: 5, shipper: 3, fees: names, routeNeed: 380, shipperNeed: 130 });
  assert.deepEqual([wide[5] >= 380, wide[3] >= 130], [true, true], wide.join());
  assert.equal(sum(wide), 1782);
  // Chỗ dư ít hơn Tuyến cần: Tuyến nhận hết, không cột nào hẹp hơn mức tối thiểu.
  const tight = C.spread(many, { fit: sum(many) + 100, route: 5, shipper: 3, fees: names, routeNeed: 380, shipperNeed: 130 });
  assert.equal(tight[5], 250);
  assert.ok(tight.every((width, index) => width >= many[index]), tight.join());
  // Chữ dài bất thường: dừng ở trần, không lấy hết chỗ của cột phí.
  const long = C.spread(many, { fit: 2100, route: 5, shipper: 3, fees: names, routeNeed: 900, shipperNeed: 900 });
  assert.ok(long[5] < C.ROUTE_LONG + 20 && long[3] < C.SHIPPER_MAX + 20, long.join());
  assert.equal(C.textWidth(['Chủ hàng'], 'Segoe UI'), 0, 'ngoài trình duyệt không đo được chữ');
});

test('chưa đo được vùng sổ hoặc sổ không có Shipper', () => {
  const noShipper = base.filter((_, index) => index !== 3);
  const wide = C.spread(noShipper, { fit: 1500, route: 4, fees: fees.map(fee => ({ ...fee, index: fee.index - 1 })) });
  assert.equal(sum(wide), 1500);
});

test('ngoài trình duyệt, bề ngang tên cột phí ước theo số ký tự', () => {
  assert.equal(C.feeHeadWidth('Lưu bãi'), 7 * 8 + 22);
  assert.equal(C.feeHeadWidth(null), 22);
});

test('Đơn giá sổ có bảng giá: không đo được chữ (ngoài trình duyệt) thì dùng mức tối thiểu 136 (SO-GON-08 gói 8)', () => {
  assert.equal(C.PRICE_TABLE_MIN, 136);
  assert.equal(C.priceTableWidth(''), C.PRICE_TABLE_MIN);
  assert.equal(C.priceTableWidth('Segoe UI'), C.PRICE_TABLE_MIN);
});

// SO-KHACH-MOT-TO-01 (5): bề ngang tối thiểu theo chữ và số đang có trong tháng. Ngoài trình duyệt không đo được chữ nên test nạp lại module với
// một bút vẽ giả: mỗi ký tự 8px.
function withPen(run) {
  const file = require.resolve('./so-khach-v7-chia-cot.js'), kept = globalThis.document, loaded = require.cache[file];
  globalThis.document = { createElement: () => ({ getContext: () => ({ measureText: text => ({ width: text.length * 8 }) }) }) };
  delete require.cache[file];
  try { return run(require(file)); } finally { globalThis.document = kept; require.cache[file] = loaded; }
}
const month = { shipper: true, consignee: false, vat: false, priceTable: false, family: 'Segoe UI', empty: [false, true], book: [false, false], ocean: false, rows: 16,
  days: ['01/12', '17/12'], carriers: ['Tàu Một', 'Tàu Hai'], amounts: { price: '476.000.000', fees: ['9.000.000', '0'], other: '700.000', vat: '0', amount: '500.300.000' } };

test('cột tiền vừa con số dài nhất của tháng, cột ngày vừa dd/mm; tháng số dài hơn thì cột rộng theo, không cắt số', () => withPen(D => {
  const pad = 22;   // đệm hai bên ô tiền
  assert.deepEqual(D.baseWidths(month), [54, 112, 7 * 8 + 18, 90, 5 * 8 + 18, 150, 11 * 8 + pad, 9 * 8 + pad, 60, 7 * 8 + pad, 112 + 32]);
  const big = D.baseWidths({ ...month, amounts: { price: '12.476.000.000', fees: ['1.009.000.000', '0'], other: '−100.700.000', vat: '0', amount: '13.500.300.000' } });
  assert.deepEqual([big[6], big[7], big[9], big[10]], [14 * 8 + pad, 13 * 8 + pad, 12 * 8 + pad, 14 * 8 + pad + 32]);
  // Số ngắn: cột không hẹp hơn tên cột và ô nhập.
  const small = D.baseWidths({ ...month, amounts: { price: '0', fees: ['0', '0'], other: '0', vat: '0', amount: '0' } });
  assert.deepEqual([small[6], small[7], small[9], small[10]], [92, 76, 76, 112 + 32]);
  // Chuyến thiếu giá có giá booking: cột Đơn giá vừa trọn nhãn giá dài nhất (chữ + khung nhãn 16px + đệm ô), không cắt và không xuống dòng.
  assert.equal(D.baseWidths({ ...month, hints: ['booking 45 tr', 'booking 45,5 tr'], amounts: { price: '0', fees: ['0', '0'], other: '0', vat: '0', amount: '0' } })[6], 15 * 8 + 16 + pad);
}));

test('số container chữ rộng thì cột rộng theo cho đủ mã, có trần; ngày của năm khác hay chữ gõ tay thì cột ngày rộng thêm; quá 99 chuyến thì STT rộng thêm', () => withPen(D => {
  assert.equal(D.baseWidths({ ...month, containers: ['DEMU0000001', null] })[1], D.CONT_MIN);
  assert.equal(D.baseWidths({ ...month, containers: ['DEMU0000001', 'DEMU 00000022'] })[1], 13 * 8 + 18);
  assert.equal(D.baseWidths({ ...month, containers: ['hai xe nhỏ gộp một chuyến'] })[1], D.CONT_MAX);
  assert.equal(D.baseWidths({ ...month, days: ['01/12', '17/12/2025'] })[4], 10 * 8 + 18);
  assert.equal(D.baseWidths({ ...month, days: ['không ghi ngày giao hàng'] })[4], D.DAY_MAX);
  assert.equal(D.baseWidths({ ...month, days: [] })[4], D.DAY_MIN);
  assert.equal(D.baseWidths({ ...month, carriers: ['Tên hãng tàu dài hơn bình thường'] })[2], 130);
  assert.equal(D.baseWidths({ ...month, rows: 100 })[0], 62);
}));

test('sổ có Cước tàu: STT và Đơn giá có bảng giá bớt chỗ, cột phí riêng còn trống rộng 78px; không đo được chữ thì dùng bề ngang mặc định', () => {
  const plain = { ...month, family: '', shipper: false, consignee: true, vat: true, empty: [true, true, false], book: [true, false, false] };
  assert.deepEqual(C.baseWidths(plain), [54, 112, 88, 90, 56, 150, 116, 60, 60, 100, 100, 104, 160]);
  assert.deepEqual(C.baseWidths({ ...plain, priceTable: true, ocean: true }), [48, 112, 88, 90, 56, 150, 128, 78, 60, 100, 100, 104, 160]);
});

test('PHI-ROI-O-01: bảng quá khung mà chưa vẽ lại được thì cột chữ nhường tạm theo thứ tự, tổng vừa khung; cột tiền giữ nguyên', () => {
  const wide = [54, 110, 90, 107, 144];   // STT, Tuyến, Shipper, phí đang chờ, Thành tiền
  assert.deepEqual(C.lend(wide, 474, [1, 2]), [54, 79, 90, 107, 144]);
  assert.deepEqual(C.lend(wide, 410, [1, 2]), [54, 40, 65, 107, 144], 'Tuyến tới mức thấp nhất rồi mới tới Shipper');
  assert.deepEqual(C.lend(wide, 600, [1, 2]), wide, 'còn vừa thì không đổi');
  assert.deepEqual(wide, [54, 110, 90, 107, 144], 'không sửa bản gốc');
});
