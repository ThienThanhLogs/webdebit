/* Trình duyệt (Playwright) cho sửa/xóa tại ô (NHAP-SHEET-01) trên sổ khách V7. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, todayMonth, withPage, tripCell, legacyCell, posts, viewMonth, reload, settled, focused, readQuestion, nhapLoi } = require('./so-khach-v7-browser-world');

// SO-GON-06: phiếu thu là khối riêng ở đầu tháng (ngay dưới thanh tháng, trên bảng chuyến); không chung hàng với chuyến;
// tiêu đề cột không còn ba cột thu, bảng chuyến dùng hết bề ngang.
test('Phiếu thu là khối ở đầu tháng, trên bảng chuyến; không chung hàng với chuyến; bảng chuyến dùng hết bề ngang', async () => withPage(async ({ page, world }) => {
  world.receipts.push({ id: 1, pid: 'PH-001', date: '2026-09-11', method: 'THU TIỀN', amount_vnd: '2000000', reference: null,
    voided_by_event: null, void_reason: null, allocations: [{ id: 1, month: '2026-09-01', kind: 'debt', amount_vnd: '2000000', superseded_by_event: null }] });
  await reload(page);
  const sept = page.locator('#thang-2026-09');
  await sept.locator('.pay-list tr.pay-row').first().waitFor();
  const geo = await sept.evaluate(section => {
    const pay = section.querySelector('.pay-block'), trips = section.querySelector('.trip-list'), bar = document.querySelector('.month-chips');
    return { order: bar.getBoundingClientRect().bottom <= pay.getBoundingClientRect().top && pay.getBoundingClientRect().bottom <= trips.getBoundingClientRect().top,
      inTrips: Boolean(pay.closest('.trip-list')), trips: trips.getBoundingClientRect().width,
      book: document.querySelector('#the-so .ledger-book').clientWidth,
      // Ca này từng đỏ ngẫu nhiên trên Windows mà không có lỗi mạng: ghi số đo để lần sau biết khối nào lệch.
      tops: { scrollY: window.scrollY, bar: bar.getBoundingClientRect().bottom, payTop: pay.getBoundingClientRect().top, payBottom: pay.getBoundingClientRect().bottom, tripsTop: trips.getBoundingClientRect().top } };
  });
  assert.ok(geo.order, `thanh tháng → khối phiếu thu → bảng chuyến ${JSON.stringify(geo.tops)}`);
  assert.equal(geo.inTrips, false);
  assert.ok(geo.book - geo.trips <= 30, `bảng chuyến ${geo.trips}px / vùng sổ ${geo.book}px`);
  // Tên khối và số phiếu dành cho trình đọc màn hình; trên màn chỉ có các phiếu và nút ghi phiếu.
  assert.equal(await sept.locator('.pay-head').textContent(), 'Phiếu thu trong tháng: 1 phiếu');
  assert.equal(await sept.locator('.entry-open').innerText(), '+ Ghi phiếu thu');
  assert.deepEqual(await page.locator('.ledger-head th').evaluateAll(cells => cells.map(cell => cell.textContent).slice(-2)), ['Khác', 'Thành tiền']);
  assert.equal(await page.locator('.trip-list td.pay, .ledger-head th.pay, tr.subtotal td.pay').count(), 0);
  // Tháng không có phiếu: nói một lần, đúng một dòng (SK-G5, SO-GON-08 (28)), không có bảng trống.
  await viewMonth(page, todayMonth);
  const now = page.locator(`#thang-${todayMonth.slice(0, 7)}`);
  assert.equal((await now.locator('.pay-block').innerText()).replace(/\s+/g, ' ').replace(/^Phiếu thu trong tháng: chưa có phiếu /, '').trim(), `Tháng ${Number(todayMonth.slice(5, 7))} chưa có phiếu thu + Ghi phiếu thu`);
  assert.equal(await now.locator('.pay-list').isVisible(), false);
}));

// Khung Ghi phiếu thu đang mở (SO-GON-04) thì tạm dừng tự cập nhật; chữ đang gõ nằm ngoài sổ nên không mất.
test('Sổ khách làm mới thủ công nhưng giữ dữ liệu đang gõ',async () => withPage(async ({ page, world }) => {
  await page.locator('.entry-open').click();
  const amount = page.locator('.entry-drawer .receipt-amount');
  await amount.fill('123');
  const before = world.reads;
  // Khung mở che nút Làm mới (dải dưới đầu sổ, SO-GON-04): bấm thẳng vào nút để thử đường bị chặn.
  await page.locator('#refresh-data').dispatchEvent('click');
  assert.equal(world.reads, before);
  assert.equal(await amount.inputValue(), '123');
  await page.locator('.entry-close').click();
  // Xóa chữ "Cập nhật …" (có sẵn từ lần vẽ đầu) để lần chờ chỉ xong khi đã đọc lại và vẽ lại.
  await page.evaluate(() => { document.querySelector('#updated-at').textContent = ''; });
  await page.locator('#refresh-data').click();
  await page.waitForFunction(() => document.querySelector('#updated-at').textContent.startsWith('Cập nhật'));
  assert.equal(world.reads, before + 1);
  await page.locator('.entry-open').click();
  assert.equal(await amount.inputValue(), '123', 'đóng khung không xóa chữ đã gõ');
}));

test('BO-KHOA-THANG-01: tháng máy thấy khóa, người sửa giá, ngày, container như tháng này; không ổ khóa, không câu hỏi', async () => withPage(async ({ page, world }) => {
  const sept = page.locator('#thang-2026-09');
  assert.equal(await page.locator('.month-lock,.lock-ask,.chip-lock,.month-chip.locked,table.ledger.locked').count(), 0);
  assert.doesNotMatch(await page.locator('#app').innerText(), /khóa/i);
  const fields = await sept.locator('.info-edit[data-kind="trip"]').evaluateAll(cells => [...new Set(cells.map(cell => cell.dataset.field))].sort());
  for (const field of ['carrier', 'container', 'destination', 'event_date', 'origin']) assert.equal(fields.includes(field), true, field);
  assert.equal(await sept.locator('.row-pick[data-row-target="trip:11"]').count(), 1);
  assert.equal(await sept.locator('.add-month-adjustment').isDisabled(), false);
  await sept.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').click();
  await page.locator('.money-input').fill('48.000.000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(posts(world).map(([path, body]) => [path, body.trip_id, body.unit_price_vnd]), [['/api/v7/trips/price', 11, '48000000']], 'một lệnh sửa giá, không mở khóa trước');
  await sept.locator('.info-edit[data-kind="trip"][data-field="container"]').first().click();
  await page.locator('.info-input').fill('DEMU7654321');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([world.requests.at(-1).path, world.requests.at(-1).body.field], ['/api/v7/trips/info', 'container']);
  world.requests.length = 0;
  await page.locator('.entry-open').click();
  await page.locator('.entry-drawer .receipt-date').fill('20/09/2026');
  await page.locator('.entry-drawer .receipt-amount').fill('1.000.000');
  await page.locator('.entry-drawer .receipt-amount').press('Enter');
  // Đang xem tháng 9 và ngày thu cũng ở tháng 9 thì chỉ ghi ngày; vào sổ tháng khác mới nói tháng (test-so-khach-v7-entry-browser.js).
  assert.match((await page.locator('.entry-review').innerText()).replace(/\s+/g, ' '), /Ngày thu 20\/09\/2026(?! · vào sổ)/);
  assert.doesNotMatch(await page.locator('.entry-review').innerText(), /khóa/);
  await settled(page);
  assert.equal(world.requests.length, 0);
}, world => { world.locks = [{ month: '2026-09-01', locked: true }]; }));

test('chuyến web tháng mở: sửa ô bằng Enter, Esc trả lại, Tab lưu; ghi Lịch sử trước → sau', async () => withPage(async ({ page, world, shot }) => {
  await tripCell(page, 'carrier').click();
  await page.locator('.info-input').fill('Tàu đổi');
  await page.keyboard.press('Escape');
  assert.equal(await tripCell(page, 'carrier').innerText(), 'Tàu thử');
  await settled(page);
  assert.equal(world.requests.length, 0);

  await tripCell(page, 'carrier').click();
  await page.locator('.info-input').fill('Tàu đổi');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.info-edit[data-kind="trip"][data-field="carrier"]')?.textContent === 'Tàu đổi');
  await settled(page);   // NHAP-NHANH-01: lệnh tới máy chủ sau khi ô hiện chữ
  const sent = world.requests.at(-1);
  assert.equal(sent.path, '/api/v7/trips/info');
  assert.deepEqual({ ...sent.body, idempotency_key: 'k' }, { customer_id: 1, expected_version: 1, idempotency_key: 'k', trip_id: 11, field: 'carrier', value: 'Tàu đổi' });

  await tripCell(page, 'destination').click();
  await page.locator('.info-input').fill('Nơi mới');
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => document.querySelector('.info-edit[data-kind="trip"][data-field="destination"]')?.textContent === 'Nơi mới');
  await settled(page);
  assert.equal(world.requests.length, 2);

  // Bấm vào rồi rời ô không đổi gì: không gửi lệnh.
  await tripCell(page, 'origin').click();
  await page.locator('.book-head').click({ position: { x: 5, y: 5 } });
  await settled(page);
  assert.equal(world.requests.length, 2);

  if (!await page.locator('.page-more').evaluate(node => node.open)) await page.locator('.page-more > summary').click();
  await page.locator('.history-toggle').click();
  await page.locator('#history-panel .history-items').waitFor();
  assert.match(await page.locator('#history-panel').innerText(), /Sửa ô chuyến[\s\S]*Chuyến DEMU1234567 · Hãng tàu: Tàu thử → Tàu đổi/);
  await shot('sua-o-chuyen-web');
}));

test('đổi ngày sang tháng khác: hỏi lại trước khi chuyển; Chuyển → sổ theo dòng sang tháng mới (dòng vàng), tháng cũ có dòng mờ Xem / Hoàn tác', async () => withPage(async ({ page, world, shot }) => {
  await tripCell(page, 'event_date').click();
  await page.locator('.info-input').fill('31/02/2026');
  await page.keyboard.press('Enter');
  assert.match(await tripCell(page, 'event_date').locator('.cell-error').innerText(), /dd\/mm\/yyyy/);
  await settled(page);
  assert.equal(world.requests.length, 0);

  // Ngày thuộc tháng khác: chưa gửi, hỏi lại ngay dưới dòng; Giữ ngày cũ trả lại ô.
  await page.locator('.info-input').fill('5/8/2026');
  await page.keyboard.press('Enter');
  const ask = page.locator('.move-ask');
  assert.match(await ask.innerText(), /Ngày 05\/08\/2026 thuộc tháng 8\/2026\. Chuyển chuyến DEMU1234567 sang tháng 8\/2026\?/);
  await settled(page);
  assert.equal(world.requests.length, 0);
  await ask.locator('.move-no').click();
  assert.equal(await page.locator('.move-ask').count(), 0);
  assert.equal(await tripCell(page, 'event_date').innerText(), '15/09/2026');
  await settled(page);
  assert.equal(world.requests.length, 0);

  await tripCell(page, 'event_date').click();
  await page.locator('.info-input').fill('5/8/2026');
  await page.keyboard.press('Enter');
  await readQuestion(page);
  await page.locator('.move-ask .move-yes').click();
  // SO-GON-05 (một tháng trên màn hình): sổ theo dòng sang tháng mới, dòng vàng; tháng cũ giữ dòng mờ Xem / Hoàn tác.
  await page.locator('#thang-2026-08 tr.moved').waitFor();
  await settled(page);
  assert.equal(world.requests.at(-1).body.value, '2026-08-05');
  assert.equal(await page.locator('#thang-2026-08 .info-edit[data-field="event_date"]').innerText(), '05/08/2026');
  assert.match(await page.locator('#thang-2026-08 tr.moved + tr.moved-note .moved-tag').innerText(), /Vừa chuyển từ T9/);
  assert.equal(await page.locator('.month-chip[aria-current="true"]').getAttribute('data-month'), '2026-08');
  assert.equal(await page.locator('.live-notice').isVisible(), false);
  await shot('chuyen-thang');
  await viewMonth(page, '2026-09');
  assert.equal(await page.locator('#thang-2026-09 .info-edit[data-kind="trip"]').count(), 0);
  assert.match(await page.locator('#thang-2026-09 .ghost').innerText(), /DEMU1234567 \(ngày cũ 15\/09\/2026\) đã chuyển sang tháng 8\/2026/);
  // Xem: sang tháng mới, tới đúng dòng; quay lại tháng cũ để Hoàn tác.
  await page.locator('#thang-2026-09 .ghost-go').click();
  await page.locator('#thang-2026-08 tr.moved').waitFor();
  await viewMonth(page, '2026-09');

  // Hoàn tác: gửi lại ngày cũ, dòng về tháng 9, hết dòng mờ và màu vàng.
  await page.locator('#thang-2026-09 .ghost-undo').click();
  await page.locator('#thang-2026-09 .info-edit[data-kind="trip"][data-field="event_date"]').waitFor();
  await settled(page);
  assert.equal(world.requests.at(-1).body.value, '2026-09-15');
  assert.equal(await page.locator('.ghost, tr.moved').count(), 0);
}, world => { world.locks.push({ month: '2026-08-01', locked: false }); }));

// PHIEU-ROI-O-01: cùng tháng thì Enter lưu rồi xuống hàng dưới, Enter nữa là mở ô kế, nên gõ theo đà là Enter hai lần. Câu hỏi
// chuyển tháng phải chịu được nhịp đó: chỉ bấm nút Chuyển, hoặc phím → rồi Enter, mới là đồng ý.
// price: ô giá bấm sang tiếp. Của dòng sổ gốc là chuyến nằm dưới dải hỏi: dải hiện ra đẩy nó xuống giữa lúc đang bấm.
const DATES = { 'chuyến': { cell: page => tripCell(page, 'event_date'), old: '15/09/2026', sent: { trip_id: 11, field: 'event_date', value: '2026-08-05' }, row: 'trip-11', price: 'chính dòng đó' },
  'dòng sổ gốc': { cell: page => legacyCell(page, 21, 'event_date'), old: '02/09/2026', sent: { legacy_row_id: 21, field: 'event_date', value: '2026-08-05' }, row: 'legacy-21', price: 'chuyến bên dưới' } };
const askMonth8 = async (page, cell, leave = 'Enter') => {
  await cell(page).click();
  await page.locator('.info-input').fill('5/8/2026');
  if (leave) await page.keyboard.press(leave);
};
const sentDates = world => posts(world).map(([, body]) => Object.fromEntries(Object.entries(body).filter(([key]) => ['trip_id', 'legacy_row_id', 'field', 'value'].includes(key))));
const focusClass = page => page.evaluate(() => document.activeElement.className);
for (const [name, { cell, old, sent, row, price }] of Object.entries(DATES)) {
  for (const keys of [['Enter', 'Enter'], ['Enter', 'Space'], ['Enter', 'Tab', 'Enter'], ['Enter', '1', '6', 'Enter']]) {
    test(`ngày ${name} sang tháng khác, gõ theo đà ${keys.join(', ')}: ngày cũ còn nguyên, không gửi lệnh`, async () => withPage(async ({ page, world }) => {
      await askMonth8(page, cell, keys[0]);
      await page.locator('.move-ask').waitFor();
      assert.equal(await focusClass(page), 'move-no');
      for (const key of keys.slice(1)) await page.keyboard.press(key);
      await settled(page);
      assert.deepEqual([sentDates(world), await page.locator('.move-ask').count(), await cell(page).textContent()], [[], 0, old]);
      assert.ok(await focused(cell(page)), 'tiêu điểm về ô ngày');
    }));
  }
  test(`ngày ${name} sang tháng khác, phím → rồi Enter: chuyển, gửi đúng một lệnh`, async () => withPage(async ({ page, world }) => {
    await askMonth8(page, cell);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await page.locator('#thang-2026-08 tr.moved').waitFor();
    await settled(page);
    assert.deepEqual(sentDates(world), [sent]);
  }));
  // Thẻ v411: câu hỏi từng kéo con trỏ về "Giữ ngày cũ" lúc người dùng đã sang ô khác: giá gõ tiếp không vào đâu, Enter bỏ luôn ngày vừa gõ.
  test(`ngày ${name} sang tháng khác rồi bấm ô giá của ${price}, gõ giá: giá vào đúng ô đó; câu hỏi và ngày đã gõ còn nguyên, trả lời sau vẫn được`, async () => withPage(async ({ page, world }) => {
    await askMonth8(page, cell, null);
    await page.locator('tr[data-row="trip-11"] > td.unit-price').click();
    await page.locator('.move-ask').waitFor();
    await page.keyboard.type('72000000');
    await page.keyboard.press('Enter');
    await settled(page);
    assert.deepEqual(posts(world).map(([path, body]) => [path, body.trip_id, body.unit_price_vnd]), [['/api/v7/trips/price', 11, '72000000']]);
    assert.deepEqual([await page.locator('.move-ask').count(), await page.locator('.info-input').inputValue()], [1, '5/8/2026']);
    await readQuestion(page);
    await page.locator('.move-yes').click();
    await page.locator('#thang-2026-08 tr.moved').waitFor();
    await settled(page);
    assert.deepEqual(sentDates(world).at(-1), sent);
  }));
  test(`ngày ${name} sang tháng khác rồi Tab: con trỏ ở ô kế tiếp của dòng, Enter mở ô đó chứ không trả lời câu hỏi`, async () => withPage(async ({ page, world }) => {
    await askMonth8(page, cell, 'Tab');
    await page.locator('.move-ask').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.closest('tr[data-row]')?.dataset.row), row);
    await page.keyboard.press('Enter');
    await settled(page);
    assert.deepEqual([sentDates(world), await page.locator('.move-ask').count(), await page.locator('td.info-edit .info-input, .route-cell .info-input').count()], [[], 1, 2]);
    assert.equal(await page.evaluate(() => document.activeElement.matches('.info-input') && document.activeElement.value !== '5/8/2026'), true);
  }));
}
// Dải hỏi hiện ngay dưới con trỏ khi rời ô bằng chuột: đo 25/12/2026, bấm hai lần một chỗ ở hàng dưới thì 16 trên 98 chỗ chuyển luôn chuyến.
test('rời ô ngày chuyến bằng chuột, bấm lại đúng chỗ đó: không phải lời đồng ý; dời con trỏ rồi bấm mới chuyển', async () => withPage(async ({ page, world }) => {
  const { cell, sent } = DATES['chuyến'];
  await askMonth8(page, cell);
  const box = await page.locator('.move-yes').boundingBox(), spot = [box.x + box.width / 2, box.y + box.height / 2];
  await page.keyboard.press('Escape');
  await askMonth8(page, cell, null);
  await page.mouse.click(...spot);
  await readQuestion(page);
  await page.mouse.click(...spot);
  await page.mouse.click(...spot);
  await settled(page);
  assert.deepEqual([sentDates(world), await page.locator('.move-ask').count(), await focusClass(page)], [[], 1, 'move-no'], 'còn hỏi, chưa gửi gì');
  await page.mouse.move(5, 5);
  await page.locator('.move-yes').click();
  await page.locator('#thang-2026-08 tr.moved').waitFor();
  await settled(page);
  assert.deepEqual(sentDates(world), [sent]);
}));
// Cửa sổ 1280px: nút Chuyển hiện ra đè gần hết ô đơn giá của hàng dưới, chỗ người gõ bấm tiếp ngay sau Enter (đo 25/12/2026: 89% ô).
// Đồng hồ của trang đứng yên từ lúc hỏi, tuổi câu hỏi do test đặt: đo đúng hai bên mốc nửa giây, không dựa vào máy chạy nhanh hay chậm.
const questionAge = (page, ms) => page.evaluate(age => {
  if (window.askedAt === undefined) {
    const at = window.askedAt = performance.now();
    performance.now = () => at;
    Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: () => at + window.askAge });
  }
  window.askAge = age;
}, ms);
// Hỏi bằng Enter, trả về giữa nút Chuyển. Nút đè lên ô nào của hàng dưới là tùy phông chữ (Ubuntu rộng hơn Windows), nên lấy chỗ từ chính nút.
const askOnClock = async page => {
  await askMonth8(page, DATES['chuyến'].cell, null);
  await questionAge(page, 0);
  await page.keyboard.press('Enter');
  const box = await page.locator('.move-ask .move-yes').boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
};
const stillAsking = async (page, world) => {
  await settled(page);
  assert.deepEqual([sentDates(world), await page.locator('.move-ask').count(), await focusClass(page)], [[], 1, 'move-no'], 'còn hỏi, chưa gửi gì');
};
const movedTo8 = async (page, world) => {
  await page.locator('#thang-2026-08 tr.moved').waitFor();
  await settled(page);
  assert.deepEqual(sentDates(world), [DATES['chuyến'].sent]);
};
test('Enter xong bấm ngay chỗ nút Chuyển vừa hiện: chưa tới nửa giây thì chưa phải lời đồng ý', async () => withPage(async ({ page, world }) => {
  const yes = await askOnClock(page);
  await questionAge(page, 499);
  await page.mouse.click(...yes);
  await stillAsking(page, world);
  await page.keyboard.press('ArrowRight');   // phím → rồi Enter không phải chờ
  await page.keyboard.press('Enter');
  await movedTo8(page, world);
}));
test('câu hỏi chuyển tháng đã hiện nửa giây: bấm Chuyển một lần là chuyển', async () => withPage(async ({ page, world }) => {
  const yes = await askOnClock(page);
  await questionAge(page, 500);
  await page.mouse.click(...yes);
  await movedTo8(page, world);
}));
test('chạm màn: ngón tay đặt xuống nút Chuyển trước nửa giây, nhấc lên sau đó: vẫn chưa phải lời đồng ý', async () => withPage(async ({ page, world }) => {
  const [x, y] = await askOnClock(page), cdp = await page.context().newCDPSession(page);
  const tap = async (down, up) => {
    await questionAge(page, down);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await questionAge(page, up);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await page.evaluate(() => { window.taps = 0; document.addEventListener('click', () => { window.taps += 1; }, true); });
  await tap(499, 560);
  await page.waitForFunction(() => window.taps === 1);
  await stillAsking(page, world);
  await page.waitForTimeout(700);   // chạm lại ngay thì trình duyệt tính là chạm đúp, câu hỏi cũng bỏ qua
  await tap(1500, 1560);
  await movedTo8(page, world);
}));
test('chạm màn: ngón tay đã đặt xuống trước khi câu hỏi hiện, nhấc lên trên nút Chuyển: chưa phải lời đồng ý', async () => withPage(async ({ page, world }) => {
  const [x, y] = await askOnClock(page), cdp = await page.context().newCDPSession(page);
  await page.keyboard.press('Enter');   // đóng câu hỏi đầu, chỉ để biết chỗ nút
  await askMonth8(page, DATES['chuyến'].cell, null);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.keyboard.press('Enter');
  await page.locator('.move-ask').waitFor();
  await page.evaluate(() => { window.taps = []; document.addEventListener('click', event => window.taps.push(event.target.className), true); });
  await questionAge(page, 60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForFunction(() => window.taps.length === 1);
  assert.deepEqual(await page.evaluate(() => window.taps), ['move-yes'], 'cú chạm tới đúng nút Chuyển');
  await stillAsking(page, world);
}));
test('đang hỏi chuyển tháng mà quay lại ô ngày: câu hỏi đóng, gõ ngày khác thì hỏi lại theo ngày mới', async () => withPage(async ({ page, world }) => {
  await askMonth8(page, DATES['chuyến'].cell);
  await page.locator('.info-input').click();
  assert.equal(await page.locator('.move-ask').count(), 0);
  await page.locator('.info-input').fill('6/7/2026');
  await page.keyboard.press('Enter');
  assert.match(await page.locator('.move-ask').innerText(), /Ngày 06\/07\/2026 thuộc tháng 7\/2026/);
  await page.locator('.move-no').click();
  await askMonth8(page, DATES['chuyến'].cell);
  await page.locator('.info-input').click();
  await page.locator('.info-input').fill('16/9/2026');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sentDates(world), [{ trip_id: 11, field: 'event_date', value: '2026-09-16' }]);
}));
// Ctrl+Z vẫn đổi được chữ trong ô khi tiêu điểm ở nút: bấm Chuyển thì không được ghi một ngày mà câu hỏi chưa nói tới.
test('ô ngày đổi trong lúc đang hỏi: bấm Chuyển thì hỏi lại theo ngày đang có, không ghi ngày chưa hỏi', async () => withPage(async ({ page, world }) => {
  await askMonth8(page, DATES['chuyến'].cell);
  await page.locator('.info-input').evaluate(input => { input.value = '6/7/2026'; });
  await readQuestion(page);
  await page.locator('.move-yes').click();
  await settled(page);
  assert.deepEqual(sentDates(world), []);
  assert.match(await page.locator('.move-ask').innerText(), /thuộc tháng 7\/2026/);
}));

// NHAP-NHANH-01: ô đã hiện ngay và lệnh ghi nền; máy chủ từ chối thì sổ đọc lại (ô về số cũ) và tin báo nói ô nào chưa lưu.
test('lỗi server: ô về số cũ, tin báo nói ô nào chưa lưu và vì sao', async () => withPage(async ({ page, world }) => {
  world.failNext = { error: 'INVALID_TRIP_INPUT', message: 'Thiếu thông tin chuyến.' };
  await tripCell(page, 'container').click();
  await page.locator('.info-input').fill('');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => /Chưa lưu ô .*chuyến DEMU1234567: Thiếu thông tin chuyến\./.test(document.querySelector('.live-notice')?.textContent ?? ''));
  await page.waitForFunction(() => document.querySelector('.info-edit[data-kind="trip"][data-field="container"]')?.textContent === 'DEMU1234567');
  assert.equal(await page.locator('.info-input').count(), 0);
}));

test('dòng sổ gốc: điền giá dòng thiếu giá, sửa giá; dòng điều chỉnh sổ gốc cộng phần chênh của tháng', async () => withPage(async ({ page, world, shot }) => {
  // 23/10/2026: không còn chú thích "Từ sổ gốc" và dòng chênh; dòng cũ trông và sửa như chuyến web.
  assert.equal(await page.locator('.legacy-caption, .source-total').count(), 0);
  const cells = page.locator('[data-row="legacy-21"] > td');
  assert.equal(await cells.count(), 9);   // SO-GON-02: hàng chuyến chỉ còn 10 ô chuyến, phiếu thu ở danh sách riêng
  assert.equal(await cells.nth(3).innerText(), 'Chủ hàng thử');
  assert.equal(await cells.nth(4).textContent(), '02/09/2026');   // năm nay thì mắt thấy dd/mm, chép và trình đọc màn hình vẫn đủ năm
  const price = legacyCell(page, 21, 'unit_price_vnd');
  assert.equal(await price.innerText(), 'Thiếu giá');
  assert.match(await price.getAttribute('class'), /missing/);
  await price.click();
  assert.equal(await page.locator('.info-input').inputValue(), '');
  await page.locator('.info-input').fill('70.000.000');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.info-edit[data-kind="legacy"][data-id="21"][data-field="unit_price_vnd"]')?.textContent === '70.000.000');
  await settled(page);
  assert.deepEqual(posts(world).at(-1), ['/api/v7/legacy/edit', { customer_id: 1, expected_version: 1, idempotency_key: world.requests.at(-1).body.idempotency_key,
    legacy_row_id: 21, field: 'unit_price_vnd', value: '70000000', ...(nhapLoi ? { saw: { month: '2026-09', state: 'null', counted: '0' } } : {}) }]);   // SK-001: đường mới gửi saw
  assert.equal(await legacyCell(page, 21, 'unit_price_vnd').innerText(), '70.000.000');

  await legacyCell(page, 22, 'unit_price_vnd').click();
  assert.equal(await page.locator('.info-input').inputValue(), '90.000.000');
  await page.locator('.info-input').fill('85.000.000');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.info-edit[data-kind="legacy"][data-id="22"][data-field="unit_price_vnd"]')?.textContent === '85.000.000');
  await settled(page);   // NHAP-NHANH-01: Lịch sử có dòng sửa khi lệnh đã tới máy chủ
  assert.equal(await page.locator('.legacy-adjustment').count(), 0);

  if (!await page.locator('.page-more').evaluate(node => node.open)) await page.locator('.page-more > summary').click();
  await page.locator('.history-toggle').click();
  await page.locator('#history-panel .history-items').waitFor();
  assert.match(await page.locator('#history-panel').innerText(), /Sửa dòng sổ gốc[\s\S]*Dòng sổ gốc OLDU0000002 · Đơn giá: 90\.000\.000 → 85\.000\.000 · Số tính: 93\.000\.000 → 88\.000\.000/);
  await shot('sua-dong-so-goc');
}));

// NUT-XOA-DONG-02 (3/12/2026, thay thùng rác hiện khi rê chuột của NUT-XOA-DONG-01): mỗi dòng xóa được có nút ⋯ cuối dòng,
// luôn hiện; danh sách việc → hộp hỏi giữa màn có số nợ trước → sau do máy chủ tính thử; nút đỏ gửi một lệnh rows/delete
// qua hàng đợi ghi nền (NHAP-NHANH-01: dòng mất ngay, không có tin "đã xóa").
const writes = world => posts(world).filter(([url]) => !url.endsWith('/preview'));
const ask = page => page.locator('.row-ask');
const askReady = page => ask(page).locator('.row-ask-numbers :is(.row-ask-month, .row-ask-same, .row-ask-error)').first().waitFor();

test('nút ⋯ cuối dòng: danh sách việc, hộp hỏi có số nợ trước → sau; Thôi giữ nguyên; Xóa chuyến gửi một lệnh', async () => withPage(async ({ page, world, shot }) => {
  const more = page.locator('.row-more[data-more="trip:11"]');
  await page.mouse.move(1, 1);
  assert.equal(await more.isVisible(), true, 'nút ⋯ luôn hiện, không cần rê chuột');
  assert.equal(await page.locator('.row-del-mark, td.row-delete').count(), 0, 'không còn thùng rác hiện khi rê');
  await more.click();
  const menu = page.locator('.cn-menu');
  assert.equal(await more.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(await menu.locator('.cn-menu-item').allInnerTexts(), ['Thêm phụ phí', 'Xóa chuyến…']);
  assert.equal(await focused(menu.locator('.cn-menu-item').first()), true, 'mở danh sách thì tiêu điểm vào mục đầu');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(menu.getByRole('menuitem', { name: 'Xóa chuyến…' })), true);
  await page.keyboard.press('Escape');
  assert.equal(await menu.isVisible(), false);
  assert.equal(await more.getAttribute('aria-expanded'), 'false');
  assert.equal(await focused(more), true, 'Esc đóng danh sách, tiêu điểm về ⋯');

  await more.click();
  await menu.getByRole('menuitem', { name: 'Xóa chuyến…' }).click();
  await askReady(page);
  const text = (await ask(page).innerText()).replace(/\s+/g, ' ');
  assert.match(text, /^Xóa chuyến\? Chuyến DEMU1234567 · 15\/09\/2026 50\.000\.000 đ Sau khi xóa/);
  assert.match(text, /Tháng 9\/2026 Phát sinh 143\.000\.000 đ → 93\.000\.000 đ Nợ cuối tháng 143\.000\.000 đ → 93\.000\.000 đ/);
  assert.match(text, /Tháng sau trở đi tính lại từ số mới\. Tổng còn nợ 143\.000\.000 đ → 93\.000\.000 đ\./);
  await shot('xoa-chuyen-hop-hoi');
  // Audit giao diện 23/11 (F5): nút an toàn trước và nhận tiêu điểm, hai nút cao ≥ 40px, cách nhau ≥ 12px.
  assert.equal(await focused(ask(page).locator('.row-ask-no')), true);
  // Hộp modal: Tab đi vòng trong hộp, không lọt ra sổ phía sau.
  await page.keyboard.press('Shift+Tab');
  assert.equal(await focused(ask(page).locator('.row-ask-yes')), true, 'Shift+Tab ở Thôi sang nút đỏ');
  await page.keyboard.press('Tab');
  assert.equal(await focused(ask(page).locator('.row-ask-no')), true, 'Tab ở nút đỏ về Thôi');
  const pair = await ask(page).locator('.row-ask-actions button').evaluateAll(buttons => buttons.map(button => {
    const box = button.getBoundingClientRect();
    return { text: button.textContent, left: box.left, right: box.right, height: box.height };
  }));
  assert.deepEqual(pair.map(item => item.text), ['Thôi', 'Xóa chuyến']);
  assert.ok(pair.every(item => item.height >= 40) && pair[1].left - pair[0].right >= 12, JSON.stringify(pair));
  // Hộp hỏi (CHUAN-GIAO-DIEN-01): bấm ra nền không làm gì, hộp còn nguyên chờ chọn.
  await page.locator('.row-ask-layer').click({ position: { x: 5, y: 5 } });
  assert.equal(await page.locator('.row-ask-layer').isVisible(), true);
  // Tính thử không ghi gì: phiên bản sổ giữ nguyên.
  assert.equal(world.version, 1);
  await ask(page).locator('.row-ask-no').click();
  assert.equal(await page.locator('.row-ask-layer').isVisible(), false);
  assert.equal(await focused(more), true, 'Thôi: tiêu điểm về ⋯ của dòng');
  await settled(page);
  assert.deepEqual(writes(world), []);
  assert.equal(await more.count(), 1);

  // Esc trong hộp cũng như Thôi.
  await more.click();
  await menu.getByRole('menuitem', { name: 'Xóa chuyến…' }).click();
  await askReady(page);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.row-ask-layer').isVisible(), false);
  assert.equal(await focused(more), true);

  await more.click();
  await menu.getByRole('menuitem', { name: 'Xóa chuyến…' }).click();
  await askReady(page);
  await ask(page).locator('.row-ask-yes').click();
  await page.waitForFunction(() => !document.querySelector('.row-more[data-more="trip:11"]'));
  await settled(page);
  assert.deepEqual(writes(world), [['/api/v7/rows/delete', { customer_id: 1, expected_version: 1, idempotency_key: writes(world)[0][1].idempotency_key, rows: [{ kind: 'trip', id: 11 }] }]]);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('row-more')), true, 'xóa xong: tiêu điểm sang ⋯ của dòng gần nhất');

  const legacy = page.locator('.row-more[data-more="legacy:22"]');
  await legacy.click();
  assert.deepEqual(await menu.locator('.cn-menu-item').allInnerTexts(), ['Thêm phụ phí', 'Xóa dòng…']);
  await menu.getByRole('menuitem', { name: 'Xóa dòng…' }).click();
  await askReady(page);
  assert.match((await ask(page).innerText()).replace(/\s+/g, ' '), /^Xóa dòng\? Dòng sổ gốc OLDU0000002 · 03\/09\/2026 93\.000\.000 đ[\s\S]*Số dư đầu không đổi/);
  await ask(page).locator('.row-ask-yes').click();
  await page.waitForFunction(() => !document.querySelector('.row-more[data-more="legacy:22"]'));
  await settled(page);
  assert.deepEqual(writes(world).at(-1)[1].rows, [{ kind: 'legacy', id: 22 }]);
  assert.equal(await page.locator('.legacy-adjustment').count(), 0);
}));

test('ô tích ở cột STT: thanh "Đã chọn N dòng · cộng", Bỏ chọn, Xóa N dòng gửi một lệnh cho cả lô', async () => withPage(async ({ page, world, shot }) => {
  const trip = page.locator('.row-pick[data-row-target="trip:11"]');
  const legacy = page.locator('.row-pick[data-row-target="legacy:22"]');
  assert.equal(await trip.isVisible(), true, 'ô tích luôn hiện');
  // Bấm cả ô STT (nhãn bọc ô tích và số) là tích.
  await page.locator('tr[data-row="trip-11"] .row-pick-hit .stt-num').click();
  assert.equal(await trip.isChecked(), true);
  const bar = page.locator('.row-bar');
  assert.equal((await bar.innerText()).replace(/\s+/g, ' ').trim(), 'Đã chọn 1 dòng · cộng 50.000.000 đ Thêm phụ phí cho 1 chuyến Xóa 1 dòng Bỏ chọn');
  await legacy.check();
  assert.match((await bar.innerText()).replace(/\s+/g, ' '), /^Đã chọn 2 dòng · cộng 143\.000\.000 đ Thêm phụ phí cho 2 chuyến Xóa 2 dòng Bỏ chọn/);
  await shot('chon-nhieu-dong');
  await bar.locator('.row-bar-clear').click();
  assert.equal(await bar.count(), 0);
  assert.equal(await trip.isChecked(), false);

  await trip.check();
  await legacy.check();
  await page.locator('.row-bar-delete').click();
  await askReady(page);
  const text = (await ask(page).innerText()).replace(/\s+/g, ' ');
  assert.match(text, /^Xóa 2 dòng\? Chuyến DEMU1234567 · 15\/09\/2026 50\.000\.000 đ Dòng sổ gốc OLDU0000002 · 03\/09\/2026 93\.000\.000 đ/);
  assert.equal(await ask(page).locator('.row-ask-yes').innerText(), 'Xóa 2 dòng');
  await ask(page).locator('.row-ask-yes').click();
  await page.waitForFunction(() => !document.querySelector('.row-pick[data-row-target="trip:11"]'));
  await settled(page);
  assert.deepEqual(writes(world).map(([url, body]) => [url, body.rows]), [['/api/v7/rows/delete', [{ kind: 'trip', id: 11 }, { kind: 'legacy', id: 22 }]]]);
  assert.equal(await page.locator('.row-bar').count(), 0, 'xóa xong: dòng tích không còn, thanh ẩn');
}));

test('hộp hỏi: máy chủ từ chối thì báo trong hộp, nút đỏ tắt; mất mạng khi tính thử thì có Tính lại', async () => withPage(async ({ page, world }) => {
  const more = page.locator('.row-more[data-more="trip:11"]');
  world.failNext = { error: 'ROW_NOT_FOUND', message: 'Không tìm thấy dòng, có thể đã xóa. Tải lại sổ.' };
  await more.click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Xóa chuyến…' }).click();
  await askReady(page);
  assert.equal(await ask(page).locator('.row-ask-error').innerText(), 'Không tìm thấy dòng, có thể đã xóa. Tải lại sổ.');
  assert.equal(await ask(page).locator('.row-ask-yes').isDisabled(), true);
  assert.equal(await ask(page).locator('.row-ask-retry').count(), 0);
  await page.keyboard.press('Escape');

  await page.route('**/api/v7/rows/delete/preview', route => route.abort('failed'), { times: 1 });
  await more.click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Xóa chuyến…' }).click();
  await askReady(page);
  assert.match(await ask(page).locator('.row-ask-error').innerText(), /^Chưa tính được số nợ sau khi xóa: mất kết nối tới máy chủ\./);
  assert.equal(await ask(page).locator('.row-ask-yes').isDisabled(), true);
  await ask(page).locator('.row-ask-retry').click();
  await ask(page).locator('.row-ask-month').waitFor();
  assert.equal(await ask(page).locator('.row-ask-yes').isDisabled(), false);
  await page.keyboard.press('Escape');
  await settled(page);
  assert.deepEqual(writes(world), []);
}));

// Ảnh bản chạy 3/12/2026: dòng có nhãn trạng thái (chưa có giá) bị phần điện thoại bọc ⋯ vào span nên lệch cột; ⋯ phiếu thu
// không được đặt tuyệt đối nên bị đẩy lên mép trên hàng. SO-GON-08 (25): ⋯ phiếu thu đứng cạnh kẹp giấy trong .pay-tools.
test('nút ⋯ nằm trọn và giữa hàng, của chuyến là con trực tiếp của ô; ⋯ của bảng chuyến thẳng một cột', async () => withPage(async ({ page }) => {
  const spots = await page.evaluate(() => [...document.querySelectorAll('.row-more')].map(button => {
    const b = button.getBoundingClientRect(), td = button.closest('td').getBoundingClientRect(), tr = button.closest('tr').getBoundingClientRect();
    return { key: button.dataset.more, direct: button.parentElement.tagName === 'TD' || button.parentElement.className === 'pay-tools', right: Math.round(b.right),
      inside: b.left >= td.left && b.right <= td.right && b.top >= tr.top && b.bottom <= tr.bottom,
      middle: Math.abs((b.top + b.bottom) / 2 - (tr.top + tr.bottom) / 2) <= 1 };
  }));
  assert.ok(spots.some(spot => spot.key === 'legacy:21') && spots.some(spot => spot.key === 'receipt:PH-001'), JSON.stringify(spots));
  assert.ok(spots.every(spot => spot.direct && spot.inside && spot.middle), JSON.stringify(spots));
  const trips = spots.filter(spot => !spot.key.startsWith('receipt:'));
  assert.equal(new Set(trips.map(spot => spot.right)).size, 1, JSON.stringify(trips));
}, world => {
  world.receipts.push({ id: 1, pid: 'PH-001', date: '2026-09-11', method: 'THU TIỀN', amount_vnd: '2000000', reference: null,
    voided_by_event: null, void_reason: null, allocations: [{ id: 1, month: '2026-09-01', kind: 'debt', amount_vnd: '2000000', superseded_by_event: null }] });
}));

// Máy chủ thật (preview_delete_rows) trả số "sau" null cho tháng thôi có trong sổ (xóa/hủy dòng cuối của tháng): hộp ghi
// Phát sinh/Đã thu về 0 và câu "không còn dòng nào", không in "–" như thiếu số.
test('hộp hỏi: tháng không còn dòng nào sau khi xóa thì nói rõ, không in dấu thiếu số', async () => withPage(async ({ page }) => {
  await page.route('**/api/v7/rows/delete/preview', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    months: [{ month: '2026-09-01', charges_before: '50000000', charges_after: null, received_before: '0', received_after: null,
      end_before: '50000000', end_after: null }, { month: '2026-10-01', charges_before: '0', charges_after: '0', received_before: '0',
      received_after: '0', end_before: '50000000', end_after: '0' }],
    total_before: '50000000', total_after: '0' }) }), { times: 1 });
  await page.locator('.row-more[data-more="trip:11"]').click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Xóa chuyến…' }).click();
  await askReady(page);
  const text = (await ask(page).locator('.row-ask-numbers').innerText()).replace(/\s+/g, ' ');
  assert.match(text, /Tháng 9\/2026 Phát sinh 50\.000\.000 đ → 0 đ Tháng này không còn dòng nào nên thôi hiện trong sổ\./);
  assert.match(text, /Tổng còn nợ 50\.000\.000 đ → 0 đ\./);
  assert.doesNotMatch(text, /–|Nợ cuối tháng/);
  assert.equal(await ask(page).locator('.row-ask-yes').isDisabled(), false);
  await page.keyboard.press('Escape');
}));

test('XOA-DC-THANG-01: điều chỉnh cả tháng xóa bằng ⋯ hoặc ô tích, ở tháng cũ cũng vậy', async () => withPage(async ({ page, world }) => {
  // Tháng 9 (máy thấy khóa, đang xem): ô tích và hai mục ⋯ bấm được như tháng này (BO-KHOA-THANG-01).
  assert.equal(await page.locator('#thang-2026-09 .row-pick[data-row-target="adjustment:32"]').count(), 1);
  await page.locator('.row-more[data-more="adjustment:32"]').click();
  for (const name of ['Sửa điều chỉnh…', 'Xóa điều chỉnh…']) {
    assert.equal(await page.locator('.cn-menu').getByRole('menuitem', { name }).getAttribute('aria-disabled'), null, name);
  }
  await page.keyboard.press('Escape');
  await viewMonth(page, todayMonth);
  // Điều chỉnh của một chuyến (trip_id) không xóa ở đây.
  assert.equal(await page.locator('[data-more="adjustment:33"], [data-row-target="adjustment:33"]').count(), 0);
  const row = page.locator('tr.adjustment').filter({ has: page.locator('[data-more="adjustment:31"]') });
  assert.equal(await row.locator('td.num').innerText(), '100');
  assert.equal(await row.locator('.row-pick[data-row-target="adjustment:31"]').count(), 1);
  await row.locator('.row-more').click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Xóa điều chỉnh…' }).click();
  await askReady(page);
  assert.match((await ask(page).innerText()).replace(/\s+/g, ' '), /^Xóa điều chỉnh\? Điều chỉnh cả tháng · test 100 đ/);
  await ask(page).locator('.row-ask-yes').click();
  await page.waitForFunction(() => !document.querySelector('[data-more="adjustment:31"]'));
  await settled(page);
  assert.deepEqual(writes(world).map(([url, body]) => [url, body.rows]), [['/api/v7/rows/delete', [{ kind: 'adjustment', id: 31 }]]]);
}, world => {
  world.locks = [{ month: '2026-09-01', locked: true }];
  world.adjustments.push({ id: 31, month: todayMonth, trip_id: null, legacy_row_id: null, amount_vnd: '100', note: 'test' },
    { id: 32, month: '2026-09-01', trip_id: null, legacy_row_id: null, amount_vnd: '-100', note: null },
    { id: 33, month: todayMonth, trip_id: 11, legacy_row_id: null, amount_vnd: '5', note: null });
}));

test('SUA-DC-THANG-01: ⋯ → Sửa điều chỉnh… mở dòng nhập điền sẵn tại chỗ; Esc trả dòng; Enter gửi một lệnh sửa', async () => withPage(async ({ page, world }) => {
  await viewMonth(page, todayMonth);
  const row = page.locator('tr.adjustment').filter({ has: page.locator('[data-more="adjustment:31"]') });
  const open = async () => {
    await row.locator('.row-more').click();
    await page.locator('.cn-menu').getByRole('menuitem', { name: 'Sửa điều chỉnh…' }).click();
  };
  await open();
  const edit = page.locator('tr.month-adjustment-input[data-edit="31"]');
  assert.equal(await row.isHidden(), true);
  assert.equal(await edit.locator('.month-amount').inputValue(), '−12.322.942');
  assert.equal(await edit.locator('.month-note').inputValue(), 'nợ cũ');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'month-amount');
  // Esc: không gửi gì, dòng gốc hiện lại, tiêu điểm về ⋯ của nó.
  await page.keyboard.press('Escape');
  assert.equal(await edit.count(), 0);
  assert.equal(await row.isVisible(), true);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.more), 'adjustment:31');
  // Enter khi chưa đổi gì: đóng, không gửi lệnh.
  await open();
  await page.keyboard.press('Enter');
  assert.equal(await edit.count(), 0);
  assert.equal(await row.isVisible(), true);
  assert.deepEqual(writes(world), []);
  // Số 0: báo dùng Xóa, không gửi.
  await open();
  await edit.locator('.month-amount').fill('0');
  await page.keyboard.press('Enter');
  assert.match(await page.locator('.cn-toast-text').innerText(), /Xóa điều chỉnh/);
  assert.deepEqual(writes(world), []);
  // Đổi số và ghi chú: một lệnh sửa; sổ đọc lại, dòng mới thay dòng cũ.
  await edit.locator('.month-amount').fill('-12.000.000');
  await edit.locator('.month-note').fill('nợ cũ đã soát');
  await edit.locator('.month-note').press('Enter');
  await page.waitForFunction(() => !document.querySelector('[data-more="adjustment:31"]'));
  await settled(page);
  assert.deepEqual(writes(world).map(([url, body]) => [url, body.adjustment_id, body.amount_vnd, body.note]),
    [['/api/v7/months/adjust/edit', 31, '-12000000', 'nợ cũ đã soát']]);
  const after = page.locator('tr.adjustment').filter({ hasText: 'nợ cũ đã soát' });
  assert.equal(await after.locator('td.num').innerText(), '−12.000.000');
  assert.equal(await page.locator('tr.month-adjustment-input').count(), 0);
}, world => {
  world.adjustments.push({ id: 31, month: todayMonth, trip_id: null, legacy_row_id: null, amount_vnd: '-12322942', note: 'nợ cũ' });
}));

test('XOA-THU-GOC-01: khoản thu sổ gốc xóa bằng ⋯ ở cột cuối, ở tháng cũ cũng vậy', async () => withPage(async ({ page, world }) => {
  await page.locator('#thang-2026-09 .pay-list').waitFor();
  await page.locator('.row-more[data-more="legacy:25"]').click();
  assert.equal(await page.locator('.cn-menu').getByRole('menuitem', { name: 'Xóa khoản thu…' }).getAttribute('aria-disabled'), null);
  await page.keyboard.press('Escape');
  await viewMonth(page, todayMonth);
  const row = page.locator('tr.legacy-pay').filter({ has: page.locator('[data-more="legacy:24"]') });
  assert.equal(await row.locator('td.num').innerText(), '1.234.567');
  await row.locator('.row-more').click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Xóa khoản thu…' }).click();
  await askReady(page);
  assert.match((await ask(page).innerText()).replace(/\s+/g, ' '), /^Xóa khoản thu\? Khoản thu sổ gốc 1\.234\.567 đ/);
  await ask(page).locator('.row-ask-yes').click();
  await page.waitForFunction(() => !document.querySelector('[data-more="legacy:24"]'));
  await settled(page);
  assert.deepEqual(writes(world).map(([url, body]) => [url, body.rows]), [['/api/v7/rows/delete', [{ kind: 'legacy', id: 24 }]]]);
}, world => {
  world.locks = [{ month: '2026-09-01', locked: true }];
  world.legacy.push({ id: 24, month: todayMonth, kind: 'receipt', source_total_vnd: '1234567', editable: false,
    current: { month: todayMonth, deleted: false, counted_vnd: '1234567' }, display: { row: 9, container: 'TTNU0000009', raw_date: '', note: '' } },
  { id: 25, month: '2026-09-01', kind: 'receipt', source_total_vnd: '1000000', editable: false,
    current: { month: '2026-09-01', deleted: false, counted_vnd: '1000000' }, display: { row: 8, raw_date: '', note: '' } });
}));

// SO-GON-04 (H2): một khung Ghi phiếu thu cho cả sổ thay khung nhập ở từng tháng; vẫn không có bảng nhập chuyến (NHAP-SHEET-02).
test('không còn khung nhập phiếu ở từng tháng (một nút Ghi phiếu thu); không còn bảng nhập chuyến', async () => withPage(async ({ page, world }) => {
  assert.equal(await page.locator('#app .receipt-date:not(.saved-receipt-input),#app .receipt-amount,#app .receipt-method,#app .pay-entry').count(), 0);
  assert.deepEqual([await page.locator('.entry-open').count(), await page.locator('.pay-foot .entry-open').count()], [1, 1]);
  assert.equal(await page.locator('.draft-input,.draft-row,.draft-bar,.paste-input').count(), 0);
  await settled(page);
  assert.equal(world.requests.length, 0);
}, world => { world.locks = [{ month: '2026-09-01', locked: false }]; }));

test('bàn phím: Enter trên ô mở sửa; 1280×720 không cuộn ngang', async () => withPage(async ({ page }) => {
  await tripCell(page, 'origin').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.info-input').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
}));

// Audit UX 31/10/2026 (đợt 1): Esc đóng bảng Lịch sử, tiêu điểm về nút ⋯ (menu đã đóng khi chọn Lịch sử); Esc trong ô đang sửa chỉ bỏ sửa ô đó.
test('Lịch sử: Esc đóng bảng và trả tiêu điểm về nút ⋯; Esc trong ô đang sửa không đóng bảng', async () => withPage(async ({ page }) => {
  const panel = page.locator('#history-panel');
  const toggleFocused = () => page.evaluate(() => document.activeElement?.matches('.page-more > summary'));
  if (!await page.locator('.page-more').evaluate(node => node.open)) await page.locator('.page-more > summary').click();
  // Tên nói phạm vi: menu trái cũng có "Lịch sử", mở lịch sử của mọi sổ.
  assert.equal(await page.locator('.history-toggle').innerText(), 'Lịch sử sổ này');
  await page.locator('.history-toggle').click();
  await panel.waitFor();
  assert.equal(await panel.locator('h2').innerText(), 'Lịch sử sổ này');
  await tripCell(page, 'carrier').click();
  await page.locator('.info-input').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.info-input').count(), 0);
  assert.equal(await panel.isVisible(), true);
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.history-toggle').getAttribute('aria-expanded'), 'false');
  assert.equal(await toggleFocused(), true);
  await page.keyboard.press('Enter');
  await page.locator('.history-toggle').click();
  await panel.waitFor();
  assert.equal(await page.locator('.page-more').evaluate(node => node.open), false, 'chọn Lịch sử thì menu đóng lại');
  await page.locator('.history-close').click();
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await toggleFocused(), true);
}));

// Audit UX 31/10/2026 (đợt 1, P0-2, P0-6, P2-8): chữ trong bảng sổ không dưới 14px, hàng chuyến ≥ 34px, tổng còn nợ có "đ", tiêu đề tab.
test('sổ khách 1280×720: không ô nào chữ dưới 14px, hàng chuyến ≥ 34px, tổng còn nợ có "đ", tiêu đề tab', async () => withPage(async ({ page }) => {
  const small = await page.evaluate(() => [...document.querySelectorAll('.ledger td')]
    .filter(td => Number.parseFloat(getComputedStyle(td).fontSize) < (td.matches('.missing') ? 13 : 14)).map(td => `${td.className}: ${td.textContent.trim().slice(0, 30)}`));
  assert.deepEqual(small, []);
  const heights = await page.evaluate(() => [...document.querySelectorAll('.trip-list tr[data-row]')].map(tr => tr.getBoundingClientRect().height));
  assert.equal(heights.length > 0 && heights.every(height => height >= 34), true, JSON.stringify(heights));
  assert.match(await page.locator('.head-item.total strong').textContent(), /^\d[\d.]* đ$/);
  assert.equal(await page.title(), 'Công nợ HTH · Sổ khách');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}));

// Audit UX 31/10/2026 (P1-6): mất mạng khi đọc sổ chỉ hiện câu tiếng Việt và nút Thử lại; không hiện chữ của trình duyệt.
test('đọc sổ bị mất mạng: câu tiếng Việt và nút Thử lại đọc lại sổ', async () => withPage(async ({ page }) => {
  await page.route('**/api/v7/ledger?*', route => route.abort('failed'), { times: 1 });
  await reload(page);
  const alert = page.locator('.load-error');
  await alert.waitFor();
  assert.match(await alert.innerText(), /^Không tải được sổ khách\. Kiểm tra mạng rồi bấm Thử lại\.\s*Thử lại$/);
  assert.doesNotMatch(await page.locator('#app').innerText(), /fetch|TypeError|HTTP/i);
  await alert.getByRole('button', { name: 'Thử lại' }).click();
  await page.locator('.book-head').waitFor();
  assert.equal(await page.locator('.load-error').count(), 0);
}));

// Mỗi hàng của bảng (chuyến, cả sổ) có đúng số ô bằng số cột — bỏ cột không làm lệch ô.
const rowsFit = page => page.evaluate(() => [...document.querySelectorAll('section > table.ledger, .trip-list')].flatMap(table => {
  const cols = table.querySelectorAll(':scope > colgroup > col').length;
  return [...table.querySelectorAll(':scope > tbody > tr')].map(tr => [...tr.children].reduce((sum, td) => sum + td.colSpan, 0) === cols);
}));

test('cột Shipper chỉ hiện khi sổ có ít nhất một dòng có shipper; bỏ cột thì ô vẫn thẳng cột', async () => {
  await withPage(async ({ page }) => {
    assert.equal(await page.locator('.ledger-head th', { hasText: /^Shipper$/ }).count(), 1);
    assert.equal(await legacyCell(page, 21, 'shipper').innerText(), 'Chủ hàng thử');
    assert.equal((await rowsFit(page)).every(Boolean), true);
  });
  await withPage(async ({ page }) => {
    assert.equal(await page.locator('.ledger-head th', { hasText: /^Shipper$/ }).count(), 0);
    assert.equal(await page.locator('td[data-field="shipper"]').count(), 0);
    assert.equal((await rowsFit(page)).every(Boolean), true);
    assert.equal(await tripCell(page, 'carrier').innerText(), 'Tàu thử');
    // Chú thích bảng giá vẫn nằm ở ô Đơn giá khi cột Shipper không còn.
    assert.match(await page.locator('[data-row="trip-11"] td[data-field="unit_price_vnd"]').innerText(), /50\.000\.000\s*≠ bảng/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }, world => {
    delete world.legacy[0].current.shipper;
    world.priceStatus = { customer_id: 1, version: 1, has_table: true, ready_count: 0, ready_total_vnd: '0', ready_months: [], reapply_count: 0,
      trips: [{ trip_id: 11, unit_price_vnd: '50000000', from_table: false, ready: false, differs: true,
        lookup: { unit_price_vnd: '55000000', tier: 'khach', location: 'Nơi A', valid_from: '2026-09-01', valid_to: null } }] };
  });
});

// SO-GON-02 (29/10/2026): phiếu thu là danh sách riêng bên phải: khoản thu Sheet trước, phiếu web sau. Ghi phiếu mới ở khung
// Ghi phiếu thu (SO-GON-04), không còn hàng nhập trong danh sách.
const webReceipt = (pid, month, date, amount, reference = null) => ({ id: pid, pid, reference, date, method: 'THU TIỀN', amount_vnd: amount, void_reason: null,
  offset_pair_id: null, counterparty_customer_id: null, counterparty_name: null, voided_on: null, voided_by_event: null,
  allocations: [{ month, amount_vnd: amount, kind: 'debt', superseded_by_event: null }] });
// Mỗi hàng của danh sách phiếu thu trong tháng → [ngày trả, hình thức, số tiền].
const payRows = (page, key) => page.evaluate(id => [...document.querySelectorAll(`#thang-${id} .pay-list tr.pay-row`)]
  .map(tr => { const pay = [...tr.querySelectorAll('td.pay')];
    return { date: pay[0]?.textContent.trim() ?? '', method: pay[1]?.textContent.trim() ?? '', amount: (pay[2]?.querySelector('.receipt-sum') ?? pay[2])?.textContent.trim() ?? '' }; }), key);

test('danh sách phiếu thu: khoản thu Sheet trước, phiếu web sau; ngày Sheet dd/mm/yyyy', async () => withPage(async ({ page, world, shot }) => {
  world.legacy.push({ id: 23, month: '2026-09-01', kind: 'receipt', source_total_vnd: '1000000', editable: false, current: { month: '2026-09-01', deleted: false },
    display: { row: 5, raw_date: '46032.0', note: '2026-01-10 00:00:00' } });
  world.receipts.push(webReceipt('PH-001', '2026-09-01', '2026-09-11', '2000000', 'REF-A'), webReceipt('PH-002', '2026-09-01', '2026-09-12', '3000000'),
    webReceipt('PH-003', '2026-09-01', '2026-09-13', '4000000'), webReceipt('PH-004', todayMonth, clock, '5000000'));
  await reload(page);
  await page.waitForSelector('#thang-2026-09');
  // Tháng 9: khoản thu Sheet rồi ba phiếu web.
  const sept = await payRows(page, '2026-09');
  assert.equal(sept.length, 4);
  assert.equal(sept[0].date, '10/01/2026');   // 46032 = 10/01/2026, ghi chú lặp cùng ngày bị bỏ
  assert.equal(sept[0].method, 'Sổ gốc');   // SK-N9: không còn ô "–" không tên
  assert.deepEqual(sept.slice(1, 4).map(row => row.date), ['11/09/2026', '12/09/2026', '13/09/2026']);
  assert.equal(await page.locator('#thang-2026-09 [data-pid="PH-001"][data-field="date"]').count(), 1);
  // Tháng hiện tại: một phiếu, không có hàng nhập (SO-GON-05: sang tháng đó bằng chip rồi về tháng 9).
  await viewMonth(page, todayMonth);
  const now = await payRows(page, todayMonth.slice(0, 7));
  assert.equal(now.length, 1);
  assert.equal(now[0].amount, '5.000.000');
  await viewMonth(page, '2026-09');
  // Tham chiếu là chữ nhỏ trong ô Số tiền trả, bấm để sửa; không còn hàng Tham chiếu riêng.
  assert.equal(await page.locator('tr.reference-row').count(), 0);
  const reference = page.locator('.receipt-ref[data-pid="PH-001"][data-field="reference"]');
  assert.equal(await reference.innerText(), 'REF-A');
  await reference.click();
  assert.equal(await reference.locator('input').inputValue(), 'REF-A');
  await reference.locator('input').press('Escape');
  assert.equal(await reference.innerText(), 'REF-A');
  // NUT-XOA-DONG-02: bấm số tiền không mở hộp hủy; ⋯ cuối dòng (luôn hiện) → "Hủy phiếu…" mở hộp có ô lý do bắt buộc.
  const amount = page.locator('#thang-2026-09 tr.pay-row').filter({ has: page.locator('[data-pid="PH-002"]') }).locator('.receipt-sum');
  await amount.click();
  assert.equal(await page.locator('.row-ask-layer:not([hidden])').count(), 0);
  const more = page.locator('.row-more[data-more="receipt:PH-002"]');
  await page.mouse.move(1, 1);
  assert.equal(await more.isVisible(), true);
  await more.click();
  const items = await page.locator('.cn-menu .cn-menu-item').allInnerTexts();
  // SUA-PHIEU-01: mọi ô của phiếu, cả ảnh, sửa ở một hộp; kẹp giấy chỉ hiện ở dòng khi đã có ảnh.
  assert.deepEqual(items, ['Chỉnh sửa', 'Hủy phiếu…']);
  assert.equal(await page.locator('.image-clip[data-pid="PH-002"]').isVisible(), false);
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Hủy phiếu…' }).click();
  await askReady(page);
  assert.match((await ask(page).innerText()).replace(/\s+/g, ' '), /^Hủy phiếu PH-002\? Phiếu PH-002 · Thu tiền · 12\/09\/2026 3\.000\.000 đ Lý do hủy \(bắt buộc\) Sau khi hủy Tháng 9\/2026 Đã thu 9\.000\.000 đ → 6\.000\.000 đ Nợ cuối tháng 134\.000\.000 đ → 137\.000\.000 đ/);
  assert.equal(await focused(ask(page).locator('.row-ask-reason-input')), true, 'hủy phiếu: tiêu điểm ở ô lý do');
  // Enter ở ô lý do như bấm "Hủy phiếu"; thiếu lý do thì báo và không gửi lệnh.
  await page.keyboard.press('Enter');
  assert.equal(await ask(page).locator('.row-ask-reason-error').innerText(), 'Cần nhập lý do hủy.');
  await settled(page);
  assert.deepEqual(writes(world), []);
  await ask(page).locator('.row-ask-no').click();
  assert.equal(await page.locator('.row-ask-layer').isVisible(), false);
  assert.equal(await focused(more), true);
  await shot('phieu-thu-hang-ke-tiep');
  // Tháng chưa có phiếu: danh sách trống.
  world.receipts.length = 0; world.legacy.pop();
  await reload(page);
  await page.waitForSelector('#thang-2026-09');
  assert.equal((await payRows(page, '2026-09')).length, 0);
  assert.equal((await payRows(page, todayMonth.slice(0, 7))).length, 0);
}));

test('mở từ Việc cần làm (?loc=thieu-gia): tô chuyến thiếu giá, nhảy tới dòng, bỏ đánh dấu; không ẩn dòng nào', async () => withPage(async ({ page }) => {
  await page.locator('.loc-bar').waitFor();
  assert.match(await page.locator('.loc-bar').innerText(), /^2 chuyến thiếu đơn giá ở T9\/2026, chưa cộng vào Phát sinh/);
  // Cả dòng sổ gốc lẫn chuyến nhập trên web: con số khớp chú thích của tháng và nút "Cần xử lý".
  assert.deepEqual(await page.locator('tr.loc-hit').evaluateAll(rows => rows.map(row => row.dataset.row)), ['legacy-21', 'trip-12']);
  assert.match(await page.locator('.month-chip.on').getAttribute('title'), /2 chuyến thiếu giá/);
  assert.equal(await page.locator('.todo-filter').innerText(), 'Cần xử lý (2)');
  assert.equal(await page.locator('tr[data-row="trip-11"]').count(), 1);
  await page.locator('.loc-next').click();
  await page.locator('.loc-clear').click();
  assert.equal(await page.locator('tr.loc-hit').count(), 0);
  assert.equal(await page.locator('.loc-bar').count(), 0);
  assert.doesNotMatch(await page.evaluate(() => location.search), /loc=/);
}, world => {
  world.query = '&loc=thieu-gia';
  world.trips.push({ ...world.trips[0], id: 12, container: 'DEMU7654321', unit_price_vnd: null, amount_vnd: null, is_missing_price: true });
}));
