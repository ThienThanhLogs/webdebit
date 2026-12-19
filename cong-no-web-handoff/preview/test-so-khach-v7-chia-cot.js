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

test('khổ 1280 trở xuống: đúng phép chia cũ (Shipper khoảng 2/5 chỗ dư, Tuyến phần còn lại), cột phí không lấy gì', () => {
  const few = [60, 116, 88, 90, 92, 150, 116, 100, 160];
  const wide = C.spread(few, { fit: C.REF_FIT, route: 5, shipper: 3 });
  const extra = C.REF_FIT - sum(few);
  assert.deepEqual([wide[3], wide[5]], [90 + Math.floor(extra / 2.4 + 10), 150 + extra - Math.floor(extra / 2.4 + 10)]);
  assert.deepEqual(C.spread(base, { fit: 0, route: 5, shipper: 3, fees }).slice(3, 6), [100, 92, 140], 'chưa đo: như cũ');
});

test('vượt mốc ít: cột phí cần ít được trước, Tuyến và Shipper không lấy thêm', () => {
  const wide = C.spread(base, { fit: sum(base) + 70, route: 5, shipper: 3, fees });
  assert.ok(sum(base) > C.REF_FIT);
  assert.deepEqual([wide[9], wide[10]], [95, 95]);
  assert.deepEqual([wide[3], wide[5]], [90, 150]);
  assert.equal(sum(wide), sum(base) + 70);
});

test('thiếu chỗ (1280 nhiều cột): STT, Số container nhường phần trống trước, Tuyến nhường tới 110, Shipper giữ 90 (SO-GON-08 mục 20, gói 8)', () => {
  const bit = C.spread(base, { fit: sum(base) - 30, route: 5, shipper: 3, fees });
  assert.deepEqual(bit.slice(0, 6), [48, 104, 88, 100, 92, 134]);
  assert.equal(sum(bit), sum(base) - 30, 'vừa khung, không cuộn ngang');
  // Thiếu nhiều hơn chỗ hai cột nhường được: Shipper vẫn 90 (trước bị ép tới 70, chữ chủ hàng thành "…"); bảng cuộn ngang.
  const tight = C.spread(base, { fit: sum(base) - 200, route: 5, shipper: 3, fees });
  assert.deepEqual([tight[3], tight[4], tight[6]], [C.SHIPPER_MIN, 92, 116]);
  assert.deepEqual(tight.slice(0, 2), [60, 116], 'bảng cuộn ngang thì cột ghim không hẹp lại, số container không bị cắt');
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
  assert.equal(C.feeHeadWidth('Lưu bãi'), 7 * 8 + 40);
  assert.equal(C.feeHeadWidth(null), 40);
});

test('Đơn giá sổ có bảng giá: không đo được chữ (ngoài trình duyệt) thì dùng mức tối thiểu 136 (SO-GON-08 gói 8)', () => {
  assert.equal(C.PRICE_TABLE_MIN, 136);
  assert.equal(C.priceTableWidth(''), C.PRICE_TABLE_MIN);
  assert.equal(C.priceTableWidth('Segoe UI'), C.PRICE_TABLE_MIN);
});

test('Đối soát (SO-DOI-SOAT-01, GOT-HINH-THUC-01): cột giá và phí bề ngang 0, cột Cần xử lý sát trước Thành tiền; hẹp thì Shipper nhường, 768px vẫn vừa', () => {
  // base: STT, cont, hãng, Shipper, ngày, Tuyến, Đơn giá, các cột phí, Khác, Thành tiền.
  const last = base.length - 1;
  for (const fit of [1125, 1780]) {
    const wide = C.reconWidths(base, { fit, route: 5 });
    assert.equal(sum(wide), fit);
    assert.ok(wide.every((width, index) => index > 5 && index < last - 1 ? width === 0 : index === last - 1 ? width >= 120 : width >= base[index] || index === 5), wide.join());
  }
  const narrow = C.reconWidths(base, { fit: 630, route: 5 });
  assert.equal(narrow[3], 0);
  assert.equal(sum(narrow), 630);
  assert.deepEqual([narrow[0], narrow[2]], [48, 72]);
  // Cửa sổ 800px (khung 662): Thành tiền chỉ còn con số nên nhường trước, rồi Cần xử lý, tên tuyến giữ phần còn lại.
  assert.deepEqual([662, 630].map(fit => C.reconWidths(base, { fit, route: 5 })).map(list => [list[5], list.at(-2), list.at(-1)]), [[112, 96, 146], [80, 96, 146]]);
  // Màn rộng: Cần xử lý dừng ở 220 để nhãn không đứng xa con số; Thành tiền giữ bề ngang của kiểu Chi tiết; cột STT không phình.
  assert.deepEqual([1125, 1780].map(fit => C.reconWidths(base, { fit, route: 5 })).map(list => [list.at(-2), list.at(-1)]), [[220, base[last]], [220, base[last]]]);
  assert.equal(C.reconWidths(base, { fit: 1780, route: 5 })[0], base[0]);
});
