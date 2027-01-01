/* Trình duyệt (Playwright): hàng đợi ghi nền ở Sổ khách không được làm mất số vừa gõ hay gửi lệnh trên sổ người dùng chưa xem
 * (HANG-DOI-GIU-SO-01, SUA-LOI-01; lỗi 1, 5, 6, 7d của lượt chẩn đoán 25/12/2026). Máy chủ giả trả lời khi test cho phép.
 * Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled, readQuestion, viewMonth, nhapLoi } = require('./so-khach-v7-browser-world');

// Ba chuyến 11, 12, 13 cùng tháng, giá 50 triệu, phí Neo có cột riêng. Chuyến 11 có hai khoản ở ô Khác.
const withPage = (run, setup = () => {}) => openPage(run, world => {
  const [first] = world.trips;
  world.feeColumns = [1];
  world.todayMonth = '2026-09-01';
  world.trips = [11, 12, 13].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}`, fee_lines: [] }));
  Object.assign(world.trips[0], { other_fee_vnd: '700000', amount_vnd: '50700000',
    fee_lines: [{ id: 501, fee_type_id: 2, amount_vnd: '300000', note: null }, { id: 502, fee_type_id: 3, amount_vnd: '400000', note: null }] });
  world.legacy[1].fee_lines[0].id = 521;   // id khoản là duy nhất: 501 đã dùng ở chuyến 11
  setup(world);
});
const price = (page, id) => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
const neo = (page, id) => page.locator(`td.fee.own[data-fee-target="trip:${id}"][data-fee-type="1"]`);
const toast = page => page.locator('.cn-toast .live-notice');
const said = async page => (await toast(page).isVisible() ? toast(page).innerText() : '');
const body = (world, path) => posts(world).filter(([url]) => url === `/api/v7/${path}`).map(([, sent]) => sent);
const prices = world => body(world, 'trips/price').map(sent => [sent.trip_id, sent.unit_price_vnd]);
const neos = world => body(world, 'trips/fees/set').map(sent => [sent.target.trip_id, sent.amount_vnd]);
const tripOf = (world, id) => world.trips.find(row => row.id === id);

// Giữ mọi yêu cầu tới `path` tới khi test gọi open(); arrived xong khi yêu cầu đầu tiên đã rời trang.
async function gate(page, path) {
  let open, come;
  const held = new Promise(done => { open = done; });
  const arrived = new Promise((done, fail) => { come = done; setTimeout(() => fail(Error(`Trang không gửi ${path} sau 20 giây`)), 20000).unref(); });
  arrived.catch(() => {});   // ca không chờ arrived thì thôi, đừng báo lỗi không ai bắt
  await page.route(url => url.pathname + url.search === path || url.pathname === path, async route => { come(); await held; await route.continue(); });
  return { open, arrived };
}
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
test('lỗi 7d: ô giá đang lưu nền bị từ chối vì sổ đã đổi thì lệnh vừa đồng ý trên sổ cũ không tự gửi trên sổ mới', async () => {
  for (const changed of [false, true]) await withPage(async ({ page, world }) => {
    const save = await gate(page, '/api/v7/trips/price');
    await price(page, 11).focus();
    await key(page, '41000000');
    await save.arrived;
    await page.locator('tr[data-row="trip-12"] [data-field="event_date"]').click();
    await page.keyboard.press('Control+A');
    await key(page, '20/08/2026');
    await readQuestion(page);
    if (changed) colleague(world, trip => Object.assign(trip, { unit_price_vnd: '52000000', amount_vnd: '52000000' }));
    await page.locator('.move-yes').click();   // đồng ý chuyển tháng lúc màn còn ghi giá 50 triệu
    save.open();
    await settled(page);
    // Đường nhập mới (NHAP-LIEU-01 (12)): người khác đổi giá, không đổi ngày, nên lần chuyển tháng đã đồng ý vẫn được ghi; giá của họ còn nguyên.
    const moved = nhapLoi || !changed;
    assert.equal(tripOf(world, 12).event_date, moved ? '2026-08-20' : '2026-09-16',
      moved ? 'chuyến phải sang tháng 8' : `giá chuyến 11 bị từ chối mà chuyến 12 (người khác vừa đổi giá) vẫn chuyển tháng; câu báo còn lại: "${await said(page)}"`);
    assert.equal(tripOf(world, 12).unit_price_vnd, changed ? '52000000' : '50000000');
    if (nhapLoi) assert.deepEqual(body(world, 'trips/info')[0].saw, { state: 'value', text: '2026-09-16', month: '2026-09' });
  });
});

// ---- Các ca quanh bốn lỗi trên ----
const info = (page, id, field) => page.locator(`tr[data-row="trip-${id}"] [data-field="${field}"]`);
const refused = { error: 'PRICE_INVALID', message: 'Đơn giá không hợp lệ.' };
async function refusePrice(page, world) {
  world.failNext = refused;
  await price(page, 11).focus();
  await key(page, '41000000');
  await settled(page);
  assert.match(await said(page), /Chưa lưu Đơn giá chuyến DEMU0000011/);
}

test('câu "Chưa lưu …": bấm × thì tắt hẳn, ô lưu sau đó không gọi nó về', async () => withPage(async ({ page, world }) => {
  await refusePrice(page, world);
  await page.locator('.cn-toast-close').click();
  assert.equal(await said(page), '');
  await price(page, 12).focus();
  await key(page, '42000000');
  await settled(page);
  assert.equal(await said(page), '');
}));

test('câu "Chưa lưu …": gõ lại đúng ô đó và lưu được thì tự tắt', async () => withPage(async ({ page, world }) => {
  await refusePrice(page, world);
  await price(page, 11).focus();
  await key(page, '43000000');
  await settled(page);
  assert.deepEqual([tripOf(world, 11).unit_price_vnd, await said(page)], ['43000000', '']);
}));

test('câu "Chưa lưu …" còn cạnh tin của việc khác, và hiện lại khi tin có nút Hoàn tác tắt đi', async () => withPage(async ({ page, world }) => {
  await refusePrice(page, world);
  await price(page, 12).focus();
  await paste(page, '42000000\n43000000');
  await page.locator('.paste-write').click();
  await settled(page);
  assert.match(await said(page), /^Đã ghi 2 giá\. Chưa lưu Đơn giá chuyến DEMU0000011/);
  await page.evaluate(() => window.CongNoThongBao.show('Đã thêm cột.', { kind: 'ok', action: { label: 'Hoàn tác', run() {} } }));
  assert.equal(await said(page), 'Đã thêm cột.');
  await page.locator('.cn-toast-close').click();   // × của tin này không phải × của câu "Chưa lưu"
  assert.match(await said(page), /Chưa lưu Đơn giá chuyến DEMU0000011/);
}));

test('máy chủ bận mãi: hiện Thử lại, các số vẫn trên màn, đóng trang bị hỏi; Thử lại là ghi đủ, mỗi giá một khóa', async () => withPage(async ({ page, world }) => {
  let busy = true;
  const keys = [];
  await page.route('**/api/v7/trips/price', async route => {
    keys.push(route.request().postDataJSON().idempotency_key);
    if (busy) await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'DB_BUSY', message: 'Sổ đang bận. Chờ vài giây rồi thử lại.' }) });
    else await route.continue();
  });
  await price(page, 11).focus();
  for (const amount of ['41000000', '42000000']) await key(page, amount);
  await settled(page, 20000);
  assert.match(await page.locator('.book-status').innerText(), /Sổ đang bận, lệnh chưa ghi xong/);
  assert.equal(await price(page, 12).innerText(), '42.000.000');
  assert.equal(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), true);
  busy = false;
  await page.locator('.retry-command').click();
  await settled(page);
  assert.deepEqual([[11, 12].map(id => tripOf(world, id).unit_price_vnd), new Set(keys).size], [['41000000', '42000000'], 2]);
}));

for (const [name, [path, start]] of Object.entries(BLOCKERS)) {
  test(`đang ghi ${name} mà gõ giá và nơi đi của chuyến khác: cả hai được ghi sau lệnh đó`, async () => withPage(async ({ page, world }) => {
    const write = await gate(page, path);
    await start(page, write);
    await write.arrived;
    await price(page, 11).focus();
    await key(page, '41000000');
    await info(page, 11, 'origin').click();
    await page.keyboard.press('Control+A');
    await key(page, 'KHO MẪU B');
    assert.equal(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), true, 'còn ô chờ thì đóng trang phải hỏi');
    write.open();
    await settled(page);
    assert.deepEqual([tripOf(world, 11).unit_price_vnd, tripOf(world, 11).origin, await said(page)], ['41000000', 'KHO MẪU B', name === 'chuỗi giá vừa dán' ? 'Đã ghi 2 giá.' : '']);
  }));
  test(`${name} mất mạng lúc đang gõ phí: phí chờ sau Thử lại, đúng thứ tự, lệnh kia không ghi hai lần`, async () => withPage(async ({ page, world }) => {
    let cut = true, arrive;
    const held = new Promise(done => { arrive = done; }), sent = [];
    let drop;
    const dropped = new Promise(done => { drop = done; });
    await page.route(url => url.pathname === path, async route => {
      sent.push(route.request().postDataJSON().idempotency_key);
      if (!cut) { await route.continue(); return; }
      cut = false; arrive(); await dropped; await route.abort('failed');
    });
    await start(page, { arrived: held });
    await held;
    await neo(page, 11).click();
    await key(page, '300000');
    await key(page, '400000');
    drop();
    await settled(page);
    assert.deepEqual(neos(world), []);
    await page.locator('.retry-command').click();
    await settled(page);
    assert.deepEqual([neos(world), sent[0] === sent[1], posts(world).filter(([url]) => url === path).length], [[[11, '300000'], [12, '400000']], true, name === 'chuỗi giá vừa dán' ? 2 : 1]);
  }));
}

test('chuỗi giá ghi xong lúc đang gõ dở một ô phí: ô đang gõ còn nguyên, phần gõ nốt không rơi vào ô giá', async () => withPage(async ({ page, world }) => {
  const write = await gate(page, '/api/v7/trips/price');
  await BLOCKERS['chuỗi giá vừa dán'][1](page);
  await write.arrived;
  await neo(page, 11).click();
  await key(page, '300000');
  await page.keyboard.type('4');   // ô Neo chuyến 12 đang mở
  write.open();
  await page.waitForFunction(() => document.querySelector('.cn-toast .live-notice')?.textContent === 'Đã ghi 2 giá.');
  await page.waitForTimeout(300);
  await key(page, '00000');
  await settled(page);
  assert.deepEqual([neos(world), prices(world)], [[[11, '300000'], [12, '400000']], [[12, '42000000'], [13, '43000000']]]);
}));

test('lệnh chờ sau ô bị từ chối vì sổ đã đổi: màn nói rõ chưa ghi, bấm lại trên số mới thì ghi', async () => withPage(async ({ page, world }) => {
  const save = await gate(page, '/api/v7/trips/price');
  await price(page, 11).focus();
  await key(page, '41000000');
  await save.arrived;
  await page.locator('.add-month-adjustment[data-month="2026-09-01"]').click();
  await key(page, '+1000000');
  colleague(world, trip => Object.assign(trip, { unit_price_vnd: '52000000', amount_vnd: '52000000' }));
  save.open();
  await settled(page);
  assert.equal(body(world, 'months/adjust').length, 0);
  // NHAP-LIEU-01 (12), đường nhập mới: người khác đổi chuyến 12, ô chuyến 11 không đụng nên vẫn lưu; chỉ lệnh cả tháng bị trả lại.
  if (nhapLoi) assert.deepEqual([tripOf(world, 11).unit_price_vnd, await said(page)], ['41000000', 'Lệnh vừa bấm chưa ghi vì sổ vừa đổi. Xem lại số mới rồi bấm lại.']);
  else assert.match(await said(page), /^Lệnh vừa bấm chưa ghi vì sổ vừa đổi\. Xem lại số mới rồi bấm lại\. Chưa lưu Đơn giá chuyến DEMU0000011/);
  assert.equal(await price(page, 12).innerText(), '52.000.000');
  await page.locator('.add-month-adjustment[data-month="2026-09-01"]').click();
  await key(page, '+1000000');
  await settled(page);
  assert.equal(body(world, 'months/adjust').length, 1);
}));

test('giá dán chờ sau ô bị từ chối vì sổ đã đổi: khung cũ đóng, dán lại thì khung ghi số mới', async () => withPage(async ({ page, world }) => {
  const save = await gate(page, '/api/v7/trips/fees/set');
  await neo(page, 13).focus();
  await key(page, '300000');
  await save.arrived;
  await price(page, 12).focus();
  await paste(page, '47000000');
  await page.locator('.paste-write').click();
  colleague(world, trip => Object.assign(trip, { unit_price_vnd: '52000000', amount_vnd: '52000000' }));
  save.open();
  await settled(page);
  // Đường nhập mới: lượt dán đã bấm Ghi đứng trong hàng của lõi, đi với số thấy lúc dán; máy chủ xét đúng ô đó và từ chối. Sổ giữ số của
  // người kia, ô giữ số đã dán cạnh số đó (giao thức mục 10).
  if (nhapLoi) {
    assert.deepEqual(body(world, 'trips/price').map(sent => [sent.trip_id, sent.unit_price_vnd, sent.saw]), [[12, '47000000', { state: 'value', vnd: '50000000', month: '2026-09' }]]);
    assert.deepEqual([tripOf(world, 12).unit_price_vnd, await page.locator('.paste-review').count()], ['52000000', 0]);
    assert.match(await said(page), /^Ghi được 0\/1 giá\. Chưa lưu Đơn giá chuyến DEMU0000012 \(47\.000\.000 đ\)/);
    assert.match(await price(page, 12).innerText(), /^47\.000\.000\s*chưa lưu · sổ đang có 52\.000\.000/);
    return;
  }
  assert.deepEqual([prices(world), await page.locator('.paste-review').count()], [[], 0]);
  assert.match(await said(page), /^Các số vừa dán chưa ghi vì sổ vừa đổi/);
  await paste(page, '47000000');   // con trỏ về đúng ô đã dán
  assert.match(await page.locator('.paste-review li').innerText(), /52\.000\.000 đ → 47\.000\.000 đ/);
}));

// Lệnh giá mang theo tổng phụ phí của chuyến: khoản vừa thêm còn đang ghi mà gửi tổng cũ là xóa khoản đó.
test('thêm một khoản phụ phí rồi gõ ngay giá chuyến đó: giá gửi sau, kèm phụ phí mới', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, '/api/v7/trips/fees/add');
  await page.locator('td.fee-other[data-fee-target="trip:12"]').click();
  await key(page, '500000');
  await add.arrived;
  await page.keyboard.press('Escape');
  await price(page, 12).focus();
  await key(page, '42000000');
  assert.deepEqual(prices(world), []);
  add.open();
  await settled(page);
  const sent = body(world, 'trips/price');
  // Đường nhập mới: lệnh giá mang số đã thấy, không mang phụ phí; khoản vừa thêm vẫn còn trong sổ.
  assert.deepEqual(sent.map(item => [item.trip_id, item.unit_price_vnd, item.other_fee_vnd]), [[12, '42000000', nhapLoi ? undefined : '500000']]);
  if (nhapLoi) assert.deepEqual(sent[0].saw, { state: 'value', vnd: '50000000', month: '2026-09' });
  assert.equal(tripOf(world, 12).other_fee_vnd, '500000');
}));

// ---- Câu "Chưa lưu …" nói đúng ô còn chưa lưu ----
test('giá chuyến 11 bị từ chối, chuyến 12 bị bỏ theo: câu nêu tên cả hai kèm số; gõ lại 11 lưu được thì chỉ còn 12', async () => withPage(async ({ page, world }) => {
  const save = await gate(page, '/api/v7/trips/price');
  await price(page, 11).focus();
  await key(page, '41000000');
  await save.arrived;
  await key(page, '42000000');
  world.failNext = refused;
  save.open();
  await settled(page);
  // Đường nhập mới (giao thức mục 10, "Lý do khác: riêng số đó"): chuyến 12 không bị bỏ theo, nó được lưu và không có tên trong câu.
  const THEO = 'Chưa lưu Đơn giá chuyến DEMU0000012 (42.000.000 đ): nhập lại ô đó.', DAU = 'Chưa lưu Đơn giá chuyến DEMU0000011 (41.000.000 đ): Đơn giá không hợp lệ.';
  assert.equal(await said(page), nhapLoi ? DAU : `${DAU} ${THEO}`);
  assert.equal(tripOf(world, 12).unit_price_vnd, nhapLoi ? '42000000' : '50000000');
  await price(page, 11).focus();
  await key(page, '41500000');
  await settled(page);
  assert.equal(await said(page), nhapLoi ? '' : THEO);
  await price(page, 12).focus();
  await key(page, '42000000');
  await settled(page);
  assert.deepEqual([[11, 12].map(id => tripOf(world, id).unit_price_vnd), await said(page)], [['41500000', '42000000'], '']);
}));
for (const [name, first] of Object.entries({ 'thêm khoản': null, 'sửa khoản có sẵn': '200000' })) {
  test(`phí Neo ở cột riêng bị từ chối, rồi ${name} Neo ở khung phụ phí: phí đã lưu thì câu tự tắt`, async () => withPage(async ({ page, world }) => {
    world.failNext = { error: 'FEE_INVALID', message: 'Phụ phí không hợp lệ.' };
    await neo(page, 12).click();
    await key(page, '300000');
    await settled(page);
    assert.match(await said(page), /Chưa lưu Neo của .*DEMU0000012 \(300\.000 đ\): Phụ phí không hợp lệ\./);
    await page.locator('td.fee-other[data-fee-target="trip:12"]').click();
    if (first) {
      await page.locator('.fee-drawer .fee-amt').first().click();
      await page.keyboard.press('Control+A');
    } else {
      await page.locator('.fee-add-type').selectOption('1');
      await page.locator('.fee-add-amount').focus();
    }
    await key(page, '300000');
    await settled(page);
    assert.deepEqual([tripOf(world, 12).fee_lines.map(line => [line.fee_type_id, line.amount_vnd]), await said(page)], [[[1, '300000']], '']);
  }, world => { if (first) Object.assign(tripOf(world, 12), { other_fee_vnd: first, fee_lines: [{ id: 601, fee_type_id: 1, amount_vnd: first, note: null }] }); }));
}

// ---- Lệnh trước mất mạng, chưa rõ kết quả: việc làm sau đó không được trông như đã lưu ----
const REFUSED = /Còn thao tác chưa rõ kết quả\. Thử lại thao tác đó trước\./;
async function loseReply(page) {   // điều chỉnh cả tháng mất mạng
  await page.route('**/api/v7/months/adjust', route => route.abort(), { times: 1 });
  await page.locator('.add-month-adjustment[data-month="2026-09-01"]').click();
  await key(page, '+1000000');
  await page.locator('.retry-command').waitFor();
}
test('lệnh trước chưa rõ kết quả, bấm xóa dòng: hộp nói phải Thử lại trước, dòng còn nguyên', async () => withPage(async ({ page, world }) => {
  await loseReply(page);
  await page.locator('.row-more[data-more="trip:12"]').click();
  await page.getByRole('menuitem', { name: /Xóa/ }).click();
  await page.locator('.row-ask', { hasText: REFUSED }).waitFor({ timeout: 3000 });   // nói ngay lúc mở, không đợi bấm nút đỏ
  assert.deepEqual([await page.locator('.row-ask-yes').isDisabled(), body(world, 'rows/delete/preview').length], [true, 0]);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  assert.deepEqual([await page.locator('tr[data-row="trip-12"]').count(), body(world, 'rows/delete').length], [1, 0]);
}));
test('lệnh trước chưa rõ kết quả, xóa khoản phí bằng phím Delete: nói phải Thử lại trước, khoản còn nguyên', async () => withPage(async ({ page, world }) => {
  await loseReply(page);
  await neo(page, 11).focus();
  await page.keyboard.press('Delete');
  await page.locator('.cn-hoi, [role="alertdialog"], [role="dialog"]').last().getByRole('button', { name: /Xóa/ }).click();
  await page.waitForTimeout(400);
  assert.match(`${await said(page)} ${await page.locator('.book-status').innerText()}`, REFUSED);
  assert.deepEqual([await neo(page, 11).innerText(), body(world, 'trips/fees/void').length, body(world, 'trips/fees/void-many').length], ['300.000', 0, 0]);
}, world => { world.trips[0].fee_lines[0].fee_type_id = 1; }));test('lệnh trước chưa rõ kết quả, gõ tiếp nơi đi và giá: đầu sổ nêu tên hai ô còn chờ; Thử lại xong thì cả hai được ghi', async () => withPage(async ({ page, world }) => {
  await loseReply(page);
  await page.locator('tr[data-row="trip-12"] [data-field="origin"]').click();
  await page.keyboard.press('Control+A');
  await key(page, 'KHO MẪU');
  await price(page, 13).focus();
  await key(page, '43000000');
  await page.waitForTimeout(400);
  assert.match(await page.locator('.book-status').innerText(), /Chờ sau lệnh này, chưa lưu: ô nơi đi của chuyến DEMU0000012, Đơn giá chuyến DEMU0000013 \(43\.000\.000 đ\)\./);
  assert.deepEqual([prices(world), body(world, 'trips/info').length], [[], 0]);
  await page.locator('.retry-command').click();
  await settled(page);
  assert.deepEqual([tripOf(world, 12).origin, tripOf(world, 13).unit_price_vnd, await page.locator('.retry-command').count()], ['KHO MẪU', '43000000', 0]);
  assert.doesNotMatch(await page.locator('.book-status').innerText(), /Chờ sau/);
}));
test('giá chuyến 11 mất mạng, gõ tiếp giá 12: đầu sổ nêu 12 còn chờ', async () => withPage(async ({ page }) => {
  await page.route('**/api/v7/trips/price', route => route.abort(), { times: 1 });
  await price(page, 11).focus();
  await key(page, '41000000');
  await page.locator('.retry-command').waitFor();
  await price(page, 12).focus();
  await key(page, '42000000');
  await page.waitForTimeout(400);
  assert.match(await page.locator('.book-status').innerText(), /Chờ sau lệnh này, chưa lưu: Đơn giá chuyến DEMU0000012 \(42\.000\.000 đ\)\./);
}));

// ---- Đã lưu mà mất trả lời, Thử lại lại gặp sổ không truy cập được: không được coi là "chưa lưu" ----
// Lượt 1: máy chủ giả ghi thật rồi mất trả lời, hoặc trả `first`. `downs` lượt sau: DB_UNAVAILABLE. Sau đó khóa cũ thì trả lại kết quả đã lưu, như _begin_command.
async function savedButLost(page, path, first = null, downs = 2) {
  const keys = [], saved = new Map();
  await page.route(`**${path}`, async route => {
    const { idempotency_key: sentKey } = route.request().postDataJSON();
    keys.push(sentKey);
    if (keys.length === 1) { const answer = await route.fetch(); saved.set(sentKey, await answer.json()); await (first ? route.fulfill({ status: 503, json: first }) : route.abort()); return; }
    if (keys.length <= 1 + downs) { await route.fulfill({ status: 503, json: { error: 'DB_UNAVAILABLE', message: 'Sổ tạm thời không truy cập được.' } }); return; }
    if (saved.has(sentKey)) await route.fulfill({ json: saved.get(sentKey) }); else await route.continue();
  });
  return keys;
}
async function retryUntilSaved(page, keys) {
  for (const turn of [2, 3]) {
    await page.locator('.retry-command').click();
    await settled(page);
    assert.equal(keys.length, turn);
    assert.match(await page.locator('#app').innerText(), /Sổ tạm thời không truy cập được\. Chưa rõ lệnh trước đã lưu chưa\. Chờ vài giây rồi bấm Thử lại\./);
    assert.doesNotMatch(await page.locator('#app').innerText(), /Chưa lưu/);
    assert.equal(await page.locator('.retry-command').isEnabled(), true, 'vẫn bấm Thử lại được');
  }
  await page.locator('.retry-command').click();
  await page.waitForFunction(() => !document.querySelector('.retry-command'));
  await settled(page);
  assert.equal(new Set(keys).size, 1, 'mọi lượt gửi cùng một khóa');
}
test('phụ phí 500.000 đã lưu mà mất trả lời, Thử lại hai lần gặp sổ không truy cập được: vẫn chưa rõ, xong thì đúng một khoản', async () => withPage(async ({ page, world }) => {
  const keys = await savedButLost(page, '/api/v7/trips/fees/add');
  await page.locator('td.fee-other[data-fee-target="trip:12"]').click();
  await key(page, '500000');
  await page.locator('.retry-command').waitFor();
  await page.keyboard.press('Escape');
  await retryUntilSaved(page, keys);
  assert.deepEqual(tripOf(world, 12).fee_lines.map(line => line.amount_vnd), ['500000']);
  assert.match(await page.locator('td.fee-other[data-fee-target="trip:12"]').innerText(), /500\.000/);
}));
for (const [how, first] of [['mất trả lời', null], ['máy chủ báo chưa rõ kết quả', { error: 'RESULT_UNKNOWN', message: 'Chưa rõ kết quả.' }]]) {
  test(`phiếu thu đã lưu mà ${how}, Thử lại hai lần gặp sổ không truy cập được: vẫn chưa rõ, xong thì đúng một phiếu`, async () => withPage(async ({ page, world }) => {
    const keys = await savedButLost(page, '/api/v7/receipts', first), form = page.locator('.entry-drawer');
    await page.locator('.entry-open').click();
    await form.locator('.receipt-date').fill('10/09/2026');
    await form.locator('.receipt-amount').fill('5000000');
    await form.locator('.receipt-amount').press('Enter');
    await form.locator('.receipt-save').click();
    await form.locator('.entry-retry').waitFor();
    await form.locator('.entry-close').click();
    await retryUntilSaved(page, keys);
    assert.deepEqual(world.receipts.map(row => row.amount_vnd), ['5000000']);
  }));
}
// Chưa rõ mà sổ từ chối thật: hết chưa rõ, khung dùng lại được.
test('phụ phí chưa tới máy chủ, Thử lại bị sổ từ chối: hết chưa rõ, ghi lại được một khoản', async () => withPage(async ({ page, world }) => {
  await page.route('**/api/v7/trips/fees/add', route => route.abort(), { times: 1 });
  await page.locator('td.fee-other[data-fee-target="trip:12"]').click();
  await key(page, '500000');
  await page.locator('.retry-command').waitFor();
  await page.keyboard.press('Escape');
  world.failNext = refused;
  await page.locator('.retry-command').click();
  await page.waitForFunction(() => !document.querySelector('.retry-command'));
  await settled(page);
  assert.deepEqual(tripOf(world, 12).fee_lines, []);
  await page.locator('td.fee-other[data-fee-target="trip:12"]').click();
  await page.keyboard.press('Control+A');
  await key(page, '500000');
  await settled(page);
  assert.deepEqual(tripOf(world, 12).fee_lines.map(line => line.amount_vnd), ['500000']);
}));

// ---- Ô chờ sau lệnh chưa rõ kết quả, người khác đổi đúng số đó, rồi một khung khác đọc lại sổ trước khi bấm Thử lại ----
// Bảng phụ phí PS đã đổi nên khung "Chưa tách chuyến nào" còn mở, nút Tải lại của nó đọc lại sổ lúc nào cũng được.
const psRow = { key: 'DEMU0000012|2026-09-16', source_row: 3, container: 'DEMU0000012', date: '2026-09-16', bill_month: '09/2026', month: '2026-09', ps_source: 'PS T9', ps_total: null, web_total: null,
  target_kind: 'trip', target_id: 12, status: 'READY', message: '', before: [{ id: 601, fee_type_id: 9, amount_vnd: '200000', note: null }], after: [{ fee_type_id: 2, amount_vnd: '200000', note: null }] };
const psSheet = (world, more = {}) => {
  Object.assign(world.trips[1], { other_fee_vnd: '200000', amount_vnd: '50200000', fee_lines: [{ id: 601, fee_type_id: 9, amount_vnd: '200000', note: null }] });
  world.psFees = { snapshot_sha256: 'b'.repeat(64), ready_count: 1, review_count: 0, ready: [psRow], review: [], ...more };
};
const psStale = world => { psSheet(world); world.psStale = true; };
// Chuyển tháng chuyến 13 mất mạng trước khi tới máy chủ (hoặc `saved`: đã ghi rồi mới mất trả lời); giá 60 triệu của chuyến 11 chờ sau nó.
async function priceWaitsBehindMove(page, world, saved = false) {
  await page.locator('.ps-approve').click();
  await page.locator('.ps-write').click();
  await page.locator('.ps-reload').waitFor();
  if (saved) await savedButLost(page, '/api/v7/trips/info', null, 0);
  else await page.route('**/api/v7/trips/info', route => route.abort(), { times: 1 });
  await info(page, 13, 'event_date').click();
  await page.keyboard.press('Control+A');
  await key(page, '05/10/2026');
  await readQuestion(page);
  await page.locator('.move-yes').click();
  await page.locator('.retry-command').waitFor();
  await price(page, 11).focus();
  await key(page, '60000000');
  await page.keyboard.press('Escape');
  Object.assign(tripOf(world, 11), { unit_price_vnd: '55000000', amount_vnd: '55700000' });
  world.version += 1;
  const reread = page.waitForResponse(answer => new URL(answer.url()).pathname === '/api/v7/ledger');
  await page.locator('.ps-reload').click();
  await reread;
  await page.waitForFunction(() => !document.querySelector('.ps-panel.err'));
}
const retry = async page => {
  await page.locator('.retry-command').click();
  await page.waitForFunction(() => !document.querySelector('.retry-command'));
  await settled(page);
};
for (const saved of [false, true]) {
  test(`giá chờ sau lệnh ${saved ? 'đã lưu mà mất trả lời' : 'chưa tới máy chủ'}, người khác đổi đúng giá đó, bấm Tải lại ở khung PS, Thử lại: không ghi đè, câu báo giữ số đã gõ`, async () => withPage(async ({ page, world }) => {
    await priceWaitsBehindMove(page, world, saved);
    await retry(page);
    // Đường nhập mới: lần chuyển tháng chỉ so ngày và tháng của chuyến 13 (NHAP-LIEU-01 (12)) nên vẫn được ghi, dù người khác vừa đổi chuyến 11.
    const moved = saved || nhapLoi;
    if (moved) {   // chuyến 13 đã sang tháng 10 thật: màn theo chuyến như mọi lần chuyển tháng, câu báo của ô giá vẫn còn
      await page.locator('tr.moved[data-row="trip-13"]').waitFor();
      await viewMonth(page, '2026-09');
    }
    // Đường nhập mới (NHAP-LIEU-01 (12), giao thức mục 10): giá đi kèm số đã thấy, máy chủ so đúng ô đó và từ chối; ô hiện cả hai số.
    await page.waitForFunction(want => new RegExp(want).test(document.querySelector('td.editable[data-trip="11"][data-field="unit_price_vnd"]')?.innerText ?? ''),
      nhapLoi ? '^60\\.000\\.000\\s*chưa lưu · sổ đang có 55\\.000\\.000' : '^55\\.000\\.000$', { timeout: 3000 });
    assert.deepEqual([tripOf(world, 11).unit_price_vnd, prices(world), tripOf(world, 13).event_date], ['55000000', nhapLoi ? [[11, '60000000']] : [], moved ? '2026-10-05' : '2026-09-17']);
    if (nhapLoi) assert.deepEqual([body(world, 'trips/price')[0].saw, body(world, 'trips/info')[0].saw],
      [{ state: 'value', vnd: '50000000', month: '2026-09' }, { state: 'value', text: '2026-09-17', month: '2026-09' }]);
    assert.match(await said(page), /Chưa lưu Đơn giá chuyến DEMU0000011 \(60\.000\.000 đ\): Sổ vừa thay đổi/);
    assert.doesNotMatch(await said(page), /chưa đọc được sổ mới/, 'sổ mới đã đọc về thì câu báo không nói là chưa');
  }, psStale));
}
test('giá 60 triệu còn chờ che giá 55 triệu người khác vừa ghi, sửa tiếp thành 61 triệu: Thử lại không ghi số nào, câu báo nêu cả hai; giá chuyến 12 vẫn ghi', async () => withPage(async ({ page, world }) => {
  await priceWaitsBehindMove(page, world);
  assert.equal(await price(page, 11).innerText(), '60.000.000', 'màn chưa cho thấy giá người khác ghi');
  await price(page, 11).focus();
  await key(page, '61000000');
  await price(page, 12).focus();
  await key(page, '42000000');
  await retry(page);
  if (nhapLoi) {   // lần chuyển tháng chỉ so ô ngày nên được ghi: màn theo chuyến 13 sang tháng 10, quay lại tháng 9
    await page.locator('tr.moved[data-row="trip-13"]').waitFor();
    await viewMonth(page, '2026-09');
  }
  assert.equal(tripOf(world, 13).event_date, nhapLoi ? '2026-10-05' : '2026-09-17');
  // Đường nhập mới: giá 60 triệu được gửi kèm số đã thấy rồi bị máy chủ từ chối; 61 triệu đứng sau nó không gửi. Số người khác còn nguyên.
  assert.deepEqual([tripOf(world, 11).unit_price_vnd, prices(world)], ['55000000', nhapLoi ? [[11, '60000000'], [12, '42000000']] : [[12, '42000000']]]);
  assert.match(await said(page), /Chưa lưu Đơn giá chuyến DEMU0000011 \(60\.000\.000 đ\): Sổ vừa thay đổi.*Chưa lưu Đơn giá chuyến DEMU0000011 \(61\.000\.000 đ\): nhập lại ô đó\./);
  if (nhapLoi) {   // trả lời tại ô bằng "Ghi số của tôi": ghi số gõ sau cùng, câu "Chưa lưu" hết
    await page.getByRole('button', { name: 'Ghi số của tôi' }).click();
    await settled(page);
    assert.deepEqual([tripOf(world, 11).unit_price_vnd, await said(page)], ['61000000', '']);
  }
}, psStale));

// ---- Sổ đang đọc lại mà màn còn số cũ hay số chưa lưu ----
const other = (page, id) => page.locator(`td.fee-other[data-fee-target="trip:${id}"]`);
const openDelete = async (page, id) => { await page.locator(`.row-more[data-more="trip:${id}"]`).click(); await page.getByRole('menuitem', { name: /Xóa/ }).click(); };
test('khoản phí 123.000 đã lưu mà sổ không đọc lại được, giá chuyến khác bị từ chối, gõ giá chuyến đó lúc sổ đang đọc lại: khoản phí còn, câu báo nêu cả hai giá', async () => withPage(async ({ page, world }) => {
  let down = false, hold = null;
  await page.route(url => url.pathname === '/api/v7/ledger', async route => {
    if (down) { down = false; await route.fulfill({ status: 503, json: {} }); return; }
    if (hold) await hold;
    await route.fallback();
  });
  await other(page, 12).click();
  await page.locator('.fee-drawer .fee-add-amount').fill('123000');
  down = true;
  await page.keyboard.press('Enter');
  await toast(page).filter({ hasText: 'không tải lại được sổ' }).waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  let open;
  hold = new Promise(done => { open = done; });
  await price(page, 11).focus();
  await key(page, '60000000');
  // Đường nhập mới: giá chuyến 11 mang số đã thấy nên không bị từ chối chỉ vì sổ đã lên phiên bản vì khoản phí ở chuyến 12; cả hai giá được ghi.
  if (!nhapLoi) await toast(page).filter({ hasText: 'Chưa lưu Đơn giá chuyến DEMU0000011' }).waitFor();
  await page.keyboard.press('Escape');
  await price(page, 12).focus();
  await key(page, '61000000');
  await page.keyboard.press('Escape');
  hold = null;
  open();
  await settled(page);
  assert.deepEqual([tripOf(world, 12).fee_lines.map(line => line.amount_vnd), tripOf(world, 11).unit_price_vnd, tripOf(world, 12).unit_price_vnd, prices(world).length],
    nhapLoi ? [['123000'], '60000000', '61000000', 2] : [['123000'], '50000000', '50000000', 1]);
  if (nhapLoi) assert.doesNotMatch(await said(page), /Chưa lưu/);
  else assert.match(await said(page), /Chưa lưu Đơn giá chuyến DEMU0000011 \(60\.000\.000 đ\).*Đơn giá chuyến DEMU0000012 \(61\.000\.000 đ\)/);
}));
test('chuyển tháng bị từ chối, sổ đang đọc lại, phí Neo 777.000 còn chờ: mở rồi thôi hộp Xóa chuyến, Ghi 3 giá không gửi và không ghi kèm phí đó', async () => withPage(async ({ page, world }) => {
  let hold = null, held = 0;
  await page.route(url => url.pathname === '/api/v7/ledger', async route => { if (hold && !held++) await hold; await route.fallback(); });
  const move = await gate(page, '/api/v7/trips/info');
  await info(page, 13, 'event_date').click();
  await page.keyboard.press('Control+A');
  await key(page, '05/10/2026');
  await readQuestion(page);
  await page.locator('.move-yes').click();
  await move.arrived;
  await neo(page, 11).click();
  await key(page, '777000');
  await page.keyboard.press('Escape');
  tripOf(world, 11).origin = 'Nơi mới';
  world.version += 1;
  let open;
  hold = new Promise(done => { open = done; });
  move.open();
  await page.waitForTimeout(300);
  assert.equal(held, 1, 'lượt đọc của lệnh vừa bị từ chối đang chậm');
  await openDelete(page, 12);
  await page.waitForTimeout(500);
  await page.locator('.row-ask-no').click();
  await price(page, 11).focus();
  await paste(page, '61000000\r\n62000000\r\n63000000');
  await page.locator('.paste-write').click();
  await toast(page).filter({ hasText: 'Thao tác trước còn đang lưu. Chờ xong rồi bấm lại.' }).waitFor({ timeout: 3000 });
  open();
  await settled(page);
  // Đường nhập mới (NHAP-LIEU-01 (12)): người khác đổi nơi đi, không đổi ô Neo, nên phí đang chờ vẫn được ghi; ba giá dán vẫn không gửi.
  assert.deepEqual([prices(world), neos(world), tripOf(world, 11).other_fee_vnd, tripOf(world, 11).unit_price_vnd],
    nhapLoi ? [[], [[11, '777000']], '1477000', '50000000'] : [[], [], '700000', '50000000']);
  if (nhapLoi) assert.doesNotMatch(await said(page), /Neo/);
  else assert.match(await said(page), /Chưa lưu Neo của DEMU0000011 \(777\.000 đ\): Sổ vừa thay đổi/);
  assert.match(await said(page), /Đơn giá chuyến DEMU0000011 \(61\.000\.000 đ\)/, 'ba giá dán chưa gửi vẫn được nêu');
}));
// Nút gửi lệnh thẳng, không qua hàng đợi: hỏi cùng một cửa trước khi gửi.
test('tách phụ phí PS lúc giá vừa gõ còn đang lưu: chưa gửi, nói chờ; lưu xong bấm lại thì tách', async () => withPage(async ({ page, world }) => {
  const saving = await gate(page, '/api/v7/trips/price');
  await page.locator('.ps-approve').click();
  await price(page, 11).focus();
  await key(page, '61000000');
  await page.keyboard.press('Escape');
  await saving.arrived;
  await page.locator('.ps-write').click();
  assert.match(await said(page), /^Thao tác trước còn đang lưu\. Chờ xong rồi bấm lại\./);
  assert.equal(body(world, 'ps/fees').length, 0);
  saving.open();
  await settled(page);
  await page.locator('.ps-write').click();
  await settled(page);
  assert.deepEqual([body(world, 'ps/fees').length, tripOf(world, 11).unit_price_vnd], [1, '61000000']);
}, psSheet));

// Lệnh xóa khoản không nói khoản thuộc chuyến nào, nên màn còn một thay đổi chưa vẽ là phải từ chối.
test('người khác sửa khoản phụ phí mà màn chưa vẽ (ô ngày gõ dở còn mở), xóa khoản đó: không xóa, câu báo nói chưa lưu', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/months/adjust');
  await page.locator('.add-month-adjustment[data-month="2026-09-01"]').click();
  await key(page, '+1000000');
  await answer.arrived;
  await info(page, 13, 'event_date').click();
  await page.keyboard.press('Control+A');
  await key(page, '99/99');   // ngày sai: ô ở lại, sổ chưa vẽ được
  Object.assign(tripOf(world, 11), { other_fee_vnd: '1300000', amount_vnd: '51300000' });
  tripOf(world, 11).fee_lines[0].amount_vnd = '900000';
  world.version += 1;
  answer.open();
  await settled(page);
  assert.equal(await neo(page, 11).innerText(), '300.000', 'màn chưa vẽ số mới');
  await neo(page, 11).focus();
  await page.keyboard.press('Delete');
  await page.locator('.cn-hoi, [role="alertdialog"], [role="dialog"]').last().getByRole('button', { name: /Xóa/ }).click();
  await settled(page);
  assert.deepEqual([tripOf(world, 11).fee_lines.map(line => line.amount_vnd), body(world, 'trips/fees/void').length, body(world, 'trips/fees/void-many').length], [['900000', '400000'], 0, 0]);
  assert.match(await said(page), /Chưa lưu lệnh xóa Neo của DEMU0000011: Sổ vừa thay đổi/);
}, world => { world.trips[0].fee_lines[0].fee_type_id = 1; }));

// ---- NHAP-LIEU-01 chặng 1, đợt B (thẻ v445, v446, v447): việc bị trả lại vì bấm quá sớm phải còn tên trên màn ----
const NGAY_CHUA_LUU = /Chưa lưu ô ngày của chuyến DEMU0000011 \(20\/08\/2026\): bấm lúc thao tác trước chưa xong\. Xong thì đổi lại ngày\./;
async function moveToAugust(page) {
  await info(page, 11, 'event_date').click();
  await page.keyboard.press('Control+A');
  await key(page, '20/08/2026');
  await readQuestion(page);
  await page.locator('.move-yes').click();
}
const moves = world => body(world, 'trips/info').filter(sent => sent.field === 'event_date').map(sent => [sent.trip_id, sent.value]);
test('v445: bấm Chuyển ngày lúc giá vừa dán đang ghi: ghi xong màn vẫn nêu ngày chưa lưu; đổi lại thì chuyển đúng một lần', async () => withPage(async ({ page, world }) => {
  const write = await gate(page, '/api/v7/trips/price');
  await BLOCKERS['chuỗi giá vừa dán'][1](page);
  await write.arrived;
  await moveToAugust(page);
  write.open();
  await settled(page);
  assert.deepEqual([prices(world), moves(world), tripOf(world, 11).event_date], [[[12, '42000000'], [13, '43000000']], [], '2026-09-15']);
  assert.match(await said(page), /Đã ghi 2 giá\./);
  assert.match(await said(page), NGAY_CHUA_LUU);
  assert.equal(await page.locator('.is-saving').count(), 0, 'không ô nào còn trông như đang lưu');
  await moveToAugust(page);
  await settled(page);
  assert.deepEqual([moves(world), tripOf(world, 11).event_date], [[[11, '2026-08-20']], '2026-08-20']);
  assert.doesNotMatch(await said(page), /Chưa lưu/);
}));
// Ngày cùng tháng thì không bị trả lại: xếp hàng sau chuỗi đang ghi rồi tự đi, như mọi ô gõ.
test('đổi ngày cùng tháng lúc giá vừa dán đang ghi: ghi giá xong thì ngày đi, đúng một lần', async () => withPage(async ({ page, world }) => {
  const write = await gate(page, '/api/v7/trips/price');
  await BLOCKERS['chuỗi giá vừa dán'][1](page);
  await write.arrived;
  await info(page, 11, 'event_date').click();
  await page.keyboard.press('Control+A');
  await key(page, '16/09/2026');
  assert.deepEqual(moves(world), [], 'chuỗi giá chưa ghi xong thì ngày chưa đi');
  write.open();
  await settled(page);
  assert.deepEqual([prices(world), moves(world), tripOf(world, 11).event_date], [[[12, '42000000'], [13, '43000000']], [[11, '2026-09-16']], '2026-09-16']);
  assert.doesNotMatch(await said(page), /Chưa lưu/);
}));
test('v446: bấm Ghi giá vừa dán lúc còn lệnh chưa rõ kết quả: Thử lại xong màn vẫn nêu từng giá; dán lại thì ghi mỗi giá một lần', async () => withPage(async ({ page, world }) => {
  await loseReply(page);
  const pasteTwo = async () => { await price(page, 12).focus(); await paste(page, '42000000\n43000000'); await page.locator('.paste-write').click(); };
  await pasteTwo();
  await toast(page).filter({ hasText: 'Chưa lưu' }).waitFor({ timeout: 3000 });
  assert.deepEqual(prices(world), []);
  await page.locator('.retry-command').click();
  await settled(page);
  assert.deepEqual([prices(world), posts(world).filter(([url]) => url === '/api/v7/months/adjust').length], [[], 1], 'Thử lại không kéo theo lượt dán');
  assert.match(await said(page), /Chưa lưu Đơn giá chuyến DEMU0000012 \(42\.000\.000 đ\).*Đơn giá chuyến DEMU0000013 \(43\.000\.000 đ\)/);
  if (await page.locator('.paste-write').count()) await page.locator('.paste-write').click(); else await pasteTwo();
  await settled(page);
  assert.deepEqual(prices(world), [[12, '42000000'], [13, '43000000']]);
  assert.doesNotMatch(await said(page), /Chưa lưu/);
}));
for (const how of ['máy chủ từ chối', 'người khác vừa đổi giá']) test(`giá gõ trước không lưu được (${how}) sau khi giá dán sau ở đúng ô bị trả lại: màn vẫn nêu giá dán sau`, async () => withPage(async ({ page, world }) => {
  await loseReply(page);
  await price(page, 12).focus();
  await key(page, '41000000');
  await price(page, 12).focus();
  await paste(page, '42000000');
  await page.locator('.paste-write').click();
  await toast(page).filter({ hasText: '42.000.000' }).waitFor({ timeout: 3000 });
  if (how !== 'máy chủ từ chối') colleague(world, trip => Object.assign(trip, { unit_price_vnd: '52000000', amount_vnd: '52000000' }));
  else await page.route('**/api/v7/trips/price', route => route.fulfill({ status: 422, json: refused }), { times: 1 });
  await page.locator('.retry-command').click();
  await settled(page);
  assert.match(await said(page), /Chưa lưu Đơn giá chuyến DEMU0000012 \(42\.000\.000 đ\)/);
  assert.doesNotMatch(await said(page), /41\.000\.000/);
  assert.equal(tripOf(world, 12).unit_price_vnd, how === 'máy chủ từ chối' ? '50000000' : '52000000', 'không số nào tự ghi');
  assert.deepEqual(prices(world).filter(([, amount]) => amount === '42000000'), [], 'giá dán không tự gửi');
}));
test('bấm Hoàn tác chuyển tháng lúc còn lệnh chưa rõ kết quả: Thử lại xong ngày không tự đổi lại, bấm lại thì đổi đúng một lần', async () => withPage(async ({ page, world }) => {
  await moveToAugust(page);
  await settled(page);
  await viewMonth(page, '2026-09');
  await loseReply(page);
  await page.locator('#thang-2026-09 .ghost-undo').click();
  await page.locator('.retry-command').click();
  await settled(page);
  assert.deepEqual([moves(world), tripOf(world, 11).event_date], [[[11, '2026-08-20']], '2026-08-20']);
  await page.locator('#thang-2026-09 .ghost-undo').click();
  await settled(page);
  assert.deepEqual([moves(world), tripOf(world, 11).event_date], [[[11, '2026-08-20'], [11, '2026-09-15']], '2026-09-15']);
}));
test('bấm Hoàn tác lúc điều chỉnh tháng đang ghi: không gửi, nêu ngày chưa đưa về; bấm lại thì đổi đúng một lần', async () => withPage(async ({ page, world }) => {
  await moveToAugust(page);
  await settled(page);
  await viewMonth(page, '2026-09');
  const answer = await gate(page, '/api/v7/months/adjust');
  await page.locator('.add-month-adjustment[data-month="2026-09-01"]').click();
  await key(page, '+1000000');
  await answer.arrived;
  await page.locator('#thang-2026-09 .ghost-undo').click();
  answer.open();
  await settled(page);
  assert.match(await said(page), /Chưa lưu ô ngày của chuyến DEMU0000011 \(15\/09\/2026\): bấm lúc thao tác trước chưa xong\./);
  assert.deepEqual([moves(world), tripOf(world, 11).event_date], [[[11, '2026-08-20']], '2026-08-20']);
  await page.locator('#thang-2026-09 .ghost-undo').click();
  await settled(page);
  assert.deepEqual([moves(world), tripOf(world, 11).event_date], [[[11, '2026-08-20'], [11, '2026-09-15']], '2026-09-15']);
}));
// ---- Dán đã bấm Ghi đứng vào hàng ngay lúc bấm (kiểm nhập liệu v415): số gõ sau đó mới hơn, không bị số dán đè ----
const chiDuongMoi = nhapLoi ? {} : { skip: 'đường đang chạy còn lỗi này (v415)' };
const gia = world => [11, 12, 13].map(id => tripOf(world, id).unit_price_vnd);
async function dan(page, text) {   // dán ở chuyến 12 rồi bấm Ghi; lệnh trước còn đang ghi
  await price(page, 12).focus();
  await paste(page, text);
  await page.locator('.paste-write').click();
}
async function goDe(page, id, amount) {
  await price(page, id).click();
  await key(page, amount);
}
async function cacCa(chan, ca) {
  await withPage(async ({ page, world }) => {
    const giu = await gate(page, chan);
    await ca.truoc(page);
    await giu.arrived;
    await ca.sau(page);
    giu.open();
    await settled(page, 20000);
    assert.deepEqual(gia(world), ca.phai, await said(page));
    assert.doesNotMatch(await said(page), /Chưa lưu/);
  });
}
const goGia11 = async page => { await price(page, 11).focus(); await key(page, '41010000'); };

test('dán một giá lúc giá khác còn đang ghi, rồi gõ đè đúng ô vừa dán: số gõ sau ở lại', chiDuongMoi, () => cacCa('/api/v7/trips/price', {
  truoc: goGia11,
  sau: async page => { await dan(page, '41030000'); await goDe(page, 12, '41070000'); },
  phai: ['41010000', '41070000', '50000000'],
}));
test('dán hai giá, gõ đè một ô: ô đó giữ số gõ sau, ô kia giữ số dán', chiDuongMoi, () => cacCa('/api/v7/trips/price', {
  truoc: goGia11,
  sau: async page => { await dan(page, '41030000\n41040000'); await goDe(page, 13, '41070000'); },
  phai: ['41010000', '41030000', '41070000'],
}));
test('ô được dán đã có số gõ chưa gửi: dán đứng sau số đó, số gõ sau lượt dán đứng sau cùng', chiDuongMoi, () => cacCa('/api/v7/trips/price', {
  truoc: async page => { await goGia11(page); await key(page, '41020000'); },
  sau: async page => { await dan(page, '41030000\n41040000'); await goDe(page, 12, '41070000'); },
  phai: ['41010000', '41070000', '41040000'],
}));
test('ô chữ còn đang ghi lúc bấm Ghi bảng dán: số gõ sau vẫn không bị số dán đè', chiDuongMoi, () => cacCa('/api/v7/trips/info', {
  truoc: async page => { await info(page, 11, 'origin').click(); await page.keyboard.type('Kho mới'); await page.keyboard.press('Enter'); },
  sau: async page => { await dan(page, '41030000'); await goDe(page, 12, '41070000'); },
  phai: ['50000000', '41070000', '50000000'],
}));

// Gõ số khoản mới, xóa khoản cùng loại của chính mình, rồi mới Enter: số đã thấy chụp lúc gõ còn khoản vừa xóa, nhưng đó không phải việc người khác.
for (const xong of [true, false]) {
  test(`khung Khác: gõ số, xóa khoản cùng loại của mình ${xong ? 'và đợi xóa xong' : 'khi lệnh xóa còn đang đi'} rồi Enter: khoản mới được ghi`, async () => withPage(async ({ page, world }) => {
    const voided = await gate(page, `/api/v7/trips/fees/${nhapLoi ? 'void' : 'void-many'}`);   // hai đường xóa một khoản bằng hai lệnh
    if (xong) voided.open();
    await page.locator('td.fee-other[data-fee-target="trip:11"]').click();
    await page.locator('.fee-drawer .fee-add-type').selectOption('2');
    const amount = page.locator('.fee-drawer .fee-add-amount');
    await amount.click();
    await page.keyboard.type('30000');
    await page.locator('.fee-drawer .fee-del[data-line="901"]').click();
    await voided.arrived;
    if (xong) await settled(page);
    await amount.click();
    await page.keyboard.press('Enter');
    voided.open();
    await settled(page);
    assert.deepEqual(tripOf(world, 11).fee_lines.map(line => [line.fee_type_id, line.amount_vnd]), [[3, '400000'], [2, '30000']]);
    assert.doesNotMatch(await said(page), /Chưa lưu/);
    // Mã khoản riêng: máy chủ giả tìm khoản theo mã ở dòng sổ gốc trước, trùng mã thì so nhầm dòng.
  }, world => { world.trips[0].fee_lines.forEach(line => { line.id += 400; }); }));
}

test('v447: bấm Chuyển ngày lúc còn lệnh chưa rõ kết quả: Thử lại xong màn vẫn nêu ngày chưa lưu; đổi lại thì chuyển đúng một lần',async () => withPage(async ({ page, world }) => {
  await loseReply(page);
  await moveToAugust(page);
  await toast(page).filter({ hasText: 'Chưa lưu' }).waitFor({ timeout: 3000 });
  await page.locator('.retry-command').click();
  await settled(page);
  assert.deepEqual([moves(world), tripOf(world, 11).event_date], [[], '2026-09-15']);
  assert.match(await said(page), NGAY_CHUA_LUU);
  assert.equal(await page.locator('.is-saving').count(), 0, 'không ô nào còn trông như đang lưu');
  await moveToAugust(page);
  await settled(page);
  assert.deepEqual([moves(world), tripOf(world, 11).event_date], [[[11, '2026-08-20']], '2026-08-20']);
  assert.doesNotMatch(await said(page), /Chưa lưu/);
}));
