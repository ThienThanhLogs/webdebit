/* Trình duyệt (Playwright): số vừa gõ ở Sổ khách bị mất, bị cắt hoặc ghi đè số của người khác (thẻ v338, v346; SUA-LOI-01).
 * Test tái hiện, viết trước bản sửa: mỗi ca đỏ vì đúng một lỗi. Máy chủ giả trả lời khi test cho phép, vì trả lời ngay thì nhiều
 * lỗi không hiện ra. Ca có hai vòng thì vòng đầu là đối chứng: cùng thao tác, bỏ điều gây lỗi, phải xanh.
 * Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled } = require('./so-khach-v7-browser-world');

// Ba chuyến 11, 12, 13 cùng tháng, giá 50 triệu, phí Neo có cột riêng. Chuyến 11 có hai khoản ở ô Khác.
const withPage = (run, setup = () => {}) => openPage(run, world => {
  const [first] = world.trips;
  world.feeColumns = [1];
  world.todayMonth = '2026-09-01';
  world.trips = [11, 12, 13].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}`, fee_lines: [] }));
  Object.assign(world.trips[0], { other_fee_vnd: '700000', amount_vnd: '50700000',
    fee_lines: [{ id: 501, fee_type_id: 2, amount_vnd: '300000', note: null }, { id: 502, fee_type_id: 3, amount_vnd: '400000', note: null }] });
  setup(world);
});
const price = (page, id) => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
const neo = (page, id) => page.locator(`td.fee.own[data-fee-target="trip:${id}"][data-fee-type="1"]`);
const other = (page, id) => page.locator(`td.fee-other[data-fee-target="trip:${id}"]`);
const toast = page => page.locator('.cn-toast .live-notice');
const said = async page => (await toast(page).isVisible() ? toast(page).innerText() : '');
const body = (world, path) => posts(world).filter(([url]) => url === `/api/v7/${path}`).map(([, sent]) => sent);
const prices = world => body(world, 'trips/price').map(sent => [sent.trip_id, sent.unit_price_vnd]);
const neos = world => body(world, 'trips/fees/set').map(sent => [sent.target.trip_id, sent.amount_vnd]);
const tripOf = (world, id) => world.trips.find(row => row.id === id);
const active = page => page.evaluate(() => { const now = document.activeElement; return now === document.body ? 'BODY' : now.closest('tr')?.dataset.row ?? now.className; });

// Giữ mọi yêu cầu tới `path` tới khi test gọi open(); arrived xong khi yêu cầu đầu tiên đã rời trang.
async function gate(page, path) {
  let open, come;
  const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; });
  await page.route(url => url.pathname + url.search === path || url.pathname === path, async route => { come(); await held; await route.continue(); });
  return { open, arrived };
}
const BOOK = '/api/v7/ledger?customer=1&book=1';   // lượt đọc lại sổ ngay sau khi ghi
async function key(page, text) { await page.keyboard.type(text); await page.keyboard.press('Enter'); }
// Dán thật bằng Ctrl+V: khay nhớ của Chromium chạy ẩn tách khỏi khay nhớ của máy. `picture`: Excel trên Windows chép kèm ảnh các ô.
async function paste(page, text, picture = false) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(async ([value, withPicture]) => {
    const parts = { 'text/plain': new Blob([value], { type: 'text/plain' }) };
    if (withPicture) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 80, height: 20 });
      canvas.getContext('2d').fillText('55.000.000', 2, 14);
      parts['image/png'] = await new Promise(done => canvas.toBlob(done, 'image/png'));
    }
    await navigator.clipboard.write([new ClipboardItem(parts)]);
  }, [text, picture]);
  await page.keyboard.press('Control+V');
}

test('lỗi 1: ô bị từ chối thì câu "Chưa lưu …" ở lại tới khi bấm ×, dù ô gõ sau đó lưu được', async () => withPage(async ({ page, world }) => {
  world.failNext = { error: 'PRICE_INVALID', message: 'Đơn giá không hợp lệ.' };
  await price(page, 11).focus();
  await key(page, '41000000');
  await settled(page);
  assert.match(await toast(page).innerText(), /Chưa lưu Đơn giá chuyến DEMU0000011/);
  assert.equal(await toast(page).isVisible(), true);
  await key(page, '42000000');   // con trỏ đã xuống chuyến 12
  await settled(page);
  assert.deepEqual(prices(world).at(-1), [12, '42000000']);
  assert.equal(tripOf(world, 11).unit_price_vnd, '50000000', 'giá chuyến 11 vẫn chưa lưu');
  assert.equal(await toast(page).isVisible(), true, 'giá chuyến 11 chưa lưu mà câu báo đã tự tắt');
}));

test('lỗi 2: gõ giá xuống cột tới ô người khác đang đứng thì con trỏ vẫn ở ô đó, số kế tiếp được lưu', async () => {
  for (const someone of [false, true]) await withPage(async ({ page, world }) => {
    const col = await price(page, 12).evaluate(td => td.cellIndex);
    if (someone) {
      world.people = [{ id: 'p1', name: 'Lan', color: 0, page: 'so-khach', customer_id: 1, month: '2026-09', cell: { row: 'trip:12', col: `c${col}`, editing: false }, pointer: null }];
      await price(page, 12).and(page.locator('[data-presence="Lan"]')).waitFor();
    }
    const read = await gate(page, BOOK);
    await price(page, 11).focus();
    await key(page, '41000000');
    await read.arrived;
    read.open();
    await settled(page);
    const at = await active(page);
    await key(page, '42000000');
    await settled(page);
    assert.deepEqual([at, prices(world)], ['trip-12', [[11, '41000000'], [12, '42000000']]], someone ? 'Lan đang đứng ở ô giá chuyến 12' : 'đối chứng: không ai đứng ở đó');
  });
});

test('lỗi 3a: khung Phụ phí, gõ khoản thứ hai ngay sau Enter thì đủ chữ số', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, '/api/v7/trips/fees/add');
  await other(page, 11).click();
  await key(page, '500000');
  await add.arrived;
  await page.keyboard.type('4');   // tới trước câu trả lời của máy chủ
  add.open();
  await settled(page);
  await key(page, '50000');
  await settled(page);
  assert.deepEqual(body(world, 'trips/fees/add').map(sent => sent.amount_vnd), ['500000', '450000']);
}));

test('lỗi 3b: khung Phụ phí, Enter rồi bấm sang ô giá gõ giá: đó là giá, không thành khoản phụ phí', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, '/api/v7/trips/fees/add');
  await other(page, 11).click();
  await key(page, '500000');
  await add.arrived;
  await price(page, 11).click();
  add.open();
  await settled(page);
  await key(page, '43000000');
  await settled(page);
  assert.deepEqual([body(world, 'trips/fees/add').map(sent => sent.amount_vnd), prices(world)], [['500000'], [[11, '43000000']]]);
}));

test('lỗi 3c: khung Phụ phí, sửa số một khoản xong thì khoản đó vẫn ở chỗ cũ, bấm lại đúng chỗ là sửa tiếp khoản đó', async () => withPage(async ({ page, world }) => {
  await other(page, 11).click();
  const first = await page.locator('.fee-drawer .fee-amt').first().boundingBox();
  const press = () => page.mouse.click(first.x + first.width / 2, first.y + first.height / 2);
  for (const amount of ['350000', '360000']) {
    await press();
    await key(page, amount);
    await settled(page);
  }
  // Khoản Điện 300.000 đứng trước, khoản Ghép 400.000 không ai định sửa.
  assert.deepEqual(Object.fromEntries(tripOf(world, 11).fee_lines.map(line => [line.fee_type_id, line.amount_vnd])), { 2: '360000', 3: '400000' });
}));

test('lỗi 3d: khung Phụ phí, sửa số rồi gõ ghi chú ngay thì ghi chú được lưu', async () => withPage(async ({ page, world }) => {
  const replace = await gate(page, '/api/v7/trips/fees/replace');
  await other(page, 11).click();
  await page.locator('.fee-drawer .fee-amt').first().click();
  await key(page, '350000');
  await replace.arrived;
  await page.locator('.fee-drawer .fee-line-note').first().click();
  await page.keyboard.type('cắm ');   // tới trước câu trả lời của máy chủ
  replace.open();
  await settled(page);
  await page.keyboard.type('hai ngày');
  await page.keyboard.press('Tab');
  await settled(page);
  const line = tripOf(world, 11).fee_lines.find(item => item.fee_type_id === 2);
  assert.deepEqual([line.amount_vnd, line.note], ['350000', 'cắm hai ngày']);
}));

test('lỗi 4a: đang mở ô giá mà dán một ô chép từ Excel (chữ kèm ảnh): số vào ô, khung Ghi phiếu thu không mở', async () => {
  for (const picture of [false, true]) await withPage(async ({ page }) => {
    await price(page, 11).click();
    await paste(page, '55000000', picture);
    await settled(page);
    const box = await price(page, 11).locator('input').evaluateAll(list => list.map(input => input.value));
    assert.deepEqual([box, await page.locator('.entry-drawer').isVisible()], [['55000000'], false], picture ? 'Excel: chữ kèm ảnh' : 'đối chứng: chỉ có chữ');
  });
});

test('lỗi 4b: đang mở ô phí mà dán hai ô chép từ Google Sheets: không ghép thành một số', async () => withPage(async ({ page, world }) => {
  await neo(page, 11).click();
  await paste(page, '300000\n200000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.equal(neos(world).some(([, amount]) => amount === '300000200000'), false, `đã ghi ${JSON.stringify(neos(world))}`);
}));

test('lỗi 5: máy chủ báo bận một lần: giá đang ghi và các giá gõ sau đó không bị bỏ', async () => withPage(async ({ page, world }) => {
  let sent = 0, open;
  const held = new Promise(done => { open = done; });
  await page.route('**/api/v7/trips/price', async route => {
    await held;
    // Đúng câu trả lời của v7_psql.py khi hết chỗ chạy (DB_BUSY, 503): lệnh chưa tới DB.
    if (++sent === 1) await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'DB_BUSY', message: 'Sổ đang bận. Chờ vài giây rồi thử lại.' }) });
    else await route.continue();
  });
  await price(page, 11).focus();
  for (const amount of ['41000000', '42000000', '43000000']) await key(page, amount);
  open();
  await settled(page, 20000);
  if (await page.locator('.retry-command').count()) { await page.locator('.retry-command').click(); await settled(page); }   // tự gửi lại hay bấm Thử lại đều được
  assert.deepEqual([11, 12, 13].map(id => tripOf(world, id).unit_price_vnd), ['41000000', '42000000', '43000000'], await said(page));
}));

// Ba lệnh giữ sổ lại trong lúc ghi: chuỗi giá vừa dán, điều chỉnh cả tháng, phiếu thu.
const BLOCKERS = {
  'chuỗi giá vừa dán': ['/api/v7/trips/price', async page => {
    await price(page, 12).focus();
    await paste(page, '42000000\n43000000');
    await page.locator('.paste-write').click();
  }],
  'điều chỉnh cả tháng': ['/api/v7/months/adjust', async page => {
    await page.locator('.add-month-adjustment[data-month="2026-09-01"]').click();
    await key(page, '+1000000');
  }],
  'phiếu thu': ['/api/v7/receipts', async (page, write) => {
    await page.locator('.entry-open').click();
    await page.locator('.entry-drawer .receipt-date').fill('20/09/2026');
    await page.locator('.entry-drawer .receipt-amount').fill('1.000.000');
    await page.locator('.entry-drawer .receipt-amount').press('Enter');
    await page.locator('.entry-drawer .receipt-save').click();
    await write.arrived;
    await page.locator('.entry-drawer .entry-close').click();   // ×: đóng hộp để làm việc khác trong lúc phiếu còn đang gửi
    await page.locator('.entry-drawer').waitFor({ state: 'hidden' });
  }],
};
for (const [name, [path, start]] of Object.entries(BLOCKERS)) {
  test(`lỗi 6: đang ghi ${name} mà gõ phí xuống cột: hai số vào hai chuyến, không dính nhau`, async () => withPage(async ({ page, world }) => {
    const write = await gate(page, path);
    await start(page, write);
    await write.arrived;
    await neo(page, 11).click();
    await key(page, '300000');
    await key(page, '400000');
    const typed = await page.locator('.fee-own-input').evaluateAll(list => list.map(input => input.value));
    write.open();
    await settled(page);
    assert.deepEqual([typed, neos(world)], [[], [[11, '300000'], [12, '400000']]]);
  }));
}

// Người khác vừa lưu số của mình; máy của người đang gõ đọc lại sổ (sau một ô vừa lưu) nên đã có phiên bản mới.
const colleague = (world, change) => { change(tripOf(world, 12)); world.version += 1; };
test('lỗi 7a: ô giá đang gõ dở, người khác vừa đổi đúng ô đó: không ghi đè mà không báo', async () => withPage(async ({ page, world }) => {
  const read = await gate(page, BOOK);
  await price(page, 11).focus();
  await key(page, '41000000');
  await page.keyboard.type('4');   // mở ô giá chuyến 12, lúc này đang là 50 triệu
  await read.arrived;
  colleague(world, trip => Object.assign(trip, { unit_price_vnd: '52000000', amount_vnd: '52000000' }));
  read.open();
  await settled(page);
  await key(page, '7000000');
  await settled(page);
  assert.ok(tripOf(world, 12).unit_price_vnd === '52000000' || await said(page), `giá 52.000.000 người khác vừa lưu bị thay bằng ${tripOf(world, 12).unit_price_vnd}, không câu báo nào`);
}));

test('lỗi 7b: ô phí đang gõ dở, người khác vừa đổi đúng ô đó: không ghi đè mà không báo', async () => withPage(async ({ page, world }) => {
  const read = await gate(page, BOOK), neoOf = () => tripOf(world, 12).fee_lines.find(line => line.fee_type_id === 1).amount_vnd;
  await neo(page, 11).focus();
  await key(page, '300000');
  await page.keyboard.type('4');   // mở ô Neo chuyến 12, lúc này đang trống
  await read.arrived;
  colleague(world, trip => Object.assign(trip, { fee_lines: [{ id: 590, fee_type_id: 1, amount_vnd: '900000', note: null }], other_fee_vnd: '900000', amount_vnd: '50900000' }));
  read.open();
  await settled(page);
  await key(page, '00000');
  await settled(page);
  assert.ok(neoOf() === '900000' || await said(page), `phí 900.000 người khác vừa lưu bị thay bằng ${neoOf()}, không câu báo nào`);
}));

test('lỗi 7c: khung xem lại giá dán còn ghi giá cũ, người khác vừa đổi giá: Ghi không đè giá mới mà không hỏi lại', async () => withPage(async ({ page, world }) => {
  const save = await gate(page, '/api/v7/trips/fees/set'), read = await gate(page, BOOK);
  await neo(page, 13).focus();
  await key(page, '300000');   // một ô đang lưu, máy chủ chậm
  await save.arrived;
  await price(page, 12).focus();
  await paste(page, '47000000');
  const review = await page.locator('.paste-review li').innerText();
  assert.match(review, /50\.000\.000 đ → 47\.000\.000 đ/, 'người dùng đồng ý đổi từ 50 triệu');
  await page.locator('.paste-write').click();
  save.open();
  await read.arrived;
  colleague(world, trip => Object.assign(trip, { unit_price_vnd: '52000000', amount_vnd: '52000000' }));
  read.open();
  await settled(page);
  assert.ok(tripOf(world, 12).unit_price_vnd === '52000000', `khung ghi "${review.split(' · ').at(-1).split('\n')[0]}" nhưng giá bị thay là 52.000.000; câu báo: "${await said(page)}"`);
}));

test('lỗi 7d: ô giá đang lưu nền bị từ chối vì sổ đã đổi thì lệnh vừa đồng ý trên sổ cũ không tự gửi trên sổ mới', async () => {
  for (const changed of [false, true]) await withPage(async ({ page, world }) => {
    const save = await gate(page, '/api/v7/trips/price');
    await price(page, 11).focus();
    await key(page, '41000000');
    await save.arrived;
    await page.locator('tr[data-row="trip-12"] [data-field="event_date"]').click();
    await page.keyboard.press('Control+A');
    await key(page, '20/08/2026');
    await page.locator('.move-yes').waitFor();
    if (changed) colleague(world, trip => Object.assign(trip, { unit_price_vnd: '52000000', amount_vnd: '52000000' }));
    await page.locator('.move-yes').click();   // đồng ý chuyển tháng lúc màn còn ghi giá 50 triệu
    save.open();
    await settled(page);
    assert.equal(tripOf(world, 12).event_date, changed ? '2026-09-16' : '2026-08-20',
      changed ? `giá chuyến 11 bị từ chối mà chuyến 12 (người khác vừa đổi giá) vẫn chuyển tháng; câu báo còn lại: "${await said(page)}"` : 'đối chứng: không ai đổi sổ thì chuyển được');
  });
});
