/* Trình duyệt (Playwright): con trỏ và số, chữ vừa gõ ở Sổ khách khi máy chủ trả lời chậm hay có người khác đứng trên ô
 * (thẻ v338, v346; SUA-LOI-01). Máy chủ giả trả lời khi test cho phép, vì trả lời ngay thì các lỗi này không hiện ra.
 * Ca có hai vòng thì vòng đầu là đối chứng: cùng thao tác, bỏ điều gây lỗi, phải xanh.
 * Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled, focused } = require('./so-khach-v7-browser-world');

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
const total = (page, id) => page.locator(`tr[data-row="trip-${id}"] > td:last-child`);
const body = (world, path) => posts(world).filter(([url]) => url === `/api/v7/${path}`).map(([, sent]) => sent);
const added = world => body(world, 'trips/fees/add').map(sent => sent.amount_vnd);
const prices = world => body(world, 'trips/price').map(sent => [sent.trip_id, sent.unit_price_vnd]);
const lineOf = (world, type) => world.trips[0].fee_lines.find(item => item.fee_type_id === type);
const active = page => page.evaluate(() => { const now = document.activeElement; return now === document.body ? 'BODY' : now.closest('tr')?.dataset.row ?? now.className; });
const box = page => ({
  all: page.locator('.fee-drawer'), amount: page.locator('.fee-drawer .fee-add-amount'), note: page.locator('.fee-drawer .fee-add-note'),
  lines: page.locator('.fee-drawer .fee-amt'), line: page.locator('.fee-drawer .fee-line-amount'), notes: page.locator('.fee-drawer .fee-line-note'),
  error: page.locator('.fee-drawer .fee-error'),
});
// Cả sổ trong khung: từng dòng theo thứ tự đang hiện, "loại · số".
const shownLines = page => page.locator('.fee-drawer tbody tr').evaluateAll(rows => rows.map(row =>
  `${row.querySelector('.fee-line-type option:checked')?.textContent} ${row.querySelector('.fee-amt').textContent.trim()}`));

// Giữ mọi yêu cầu tới `path` tới khi test gọi open(); arrived xong khi yêu cầu đầu tiên đã rời trang.
async function gate(page, path) {
  let open, come;
  const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; });
  await page.route(url => url.pathname + url.search === path || url.pathname === path, async route => { come(); await held; await route.continue(); });
  return { open, arrived };
}
const BOOK = '/api/v7/ledger?customer=1&book=1';   // lượt đọc lại sổ ngay sau khi ghi
const ADD = '/api/v7/trips/fees/add', REPLACE = '/api/v7/trips/fees/replace';
async function key(page, text) { await page.keyboard.type(text); await page.keyboard.press('Enter'); }

// ---- Lỗi 2: người khác đứng trên ô không được đổi chỗ con trỏ của mình ----
const lan = (col, id) => [{ id: 'p1', name: 'Lan', color: 0, page: 'so-khach', customer_id: 1, month: '2026-09', cell: { row: `trip:${id}`, col: `c${col}`, editing: false }, pointer: null }];
const marked = (cell, page) => cell.and(page.locator('[data-presence="Lan"]')).waitFor();

test('lỗi 2: gõ giá xuống cột tới ô người khác đang đứng thì con trỏ vẫn ở ô đó, số kế tiếp được lưu', async () => {
  for (const someone of [false, true]) await withPage(async ({ page, world }) => {
    const col = await price(page, 12).evaluate(td => td.cellIndex);
    if (someone) { world.people = lan(col, 12); await marked(price(page, 12), page); }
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

test('lỗi 2: cột phí và ô chỉ đọc có người khác đứng cũng giữ con trỏ khi sổ vẽ lại', async () => withPage(async ({ page, world }) => {
  const col = await neo(page, 12).evaluate(td => td.cellIndex);
  world.people = lan(col, 12);
  await marked(neo(page, 12), page);
  const read = await gate(page, BOOK);
  await neo(page, 11).focus();
  await key(page, '300000');
  await read.arrived;
  read.open();
  await settled(page);
  assert.equal(await focused(neo(page, 12)), true, 'ô Neo chuyến 12');
  // Ô Thành tiền (chỉ đọc) đứng được bằng mũi tên: cũng là ô nhận ra theo dòng và cột.
  const last = await total(page, 12).evaluate(td => td.cellIndex);
  world.people = lan(last, 12);
  await marked(total(page, 12), page);
  await total(page, 11).evaluate(td => { td.tabIndex = -1; td.focus(); });
  await page.keyboard.press('ArrowDown');
  await page.setViewportSize({ width: 1500, height: 720 });
  await page.waitForTimeout(400);   // đổi cỡ: sổ vẽ lại sau 150 ms và một khung hình
  await settled(page);
  assert.equal(await focused(total(page, 12)), true, 'ô Thành tiền chuyến 12');
}));

// ---- Lỗi 3a: gõ tiếp ngay sau Enter ----
test('lỗi 3a: khung Phụ phí, gõ khoản thứ hai ngay sau Enter thì đủ chữ số', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD);
  await other(page, 11).click();
  await key(page, '500000');
  await add.arrived;
  await page.keyboard.type('4');   // tới trước câu trả lời của máy chủ
  add.open();
  await settled(page);
  await key(page, '50000');
  await settled(page);
  assert.deepEqual(added(world), ['500000', '450000']);
}));

test('lỗi 3a: gõ và Enter khoản thứ hai khi khoản đầu chưa lưu xong: cả hai được lưu, đúng một lần', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD), drawer = box(page);
  await other(page, 11).click();
  await key(page, '500000');
  await add.arrived;
  await page.keyboard.press('Enter');   // Enter lặp: số đó đã gửi rồi
  await key(page, '500000');            // khoản thứ hai cùng số tiền là khoản khác
  await page.keyboard.press('Enter');
  add.open();
  await settled(page);
  assert.deepEqual(added(world), ['500000', '500000']);
  assert.equal(await drawer.amount.inputValue(), '');
  assert.equal(await drawer.lines.count(), 4);
}));

// ---- Lỗi 3b: đã bấm sang chỗ khác thì chữ gõ đi theo ----
test('lỗi 3b: khung Phụ phí, Enter rồi bấm sang ô giá gõ giá: đó là giá, không thành khoản phụ phí', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD);
  await other(page, 11).click();
  await key(page, '500000');
  await add.arrived;
  await price(page, 11).click();
  add.open();
  await settled(page);
  await key(page, '43000000');
  await settled(page);
  assert.deepEqual([added(world), prices(world)], [['500000'], [[11, '43000000']]]);
}));

// ---- Lỗi 3c: sửa số xong khoản đứng nguyên chỗ ----
test('lỗi 3c: khung Phụ phí, sửa số một khoản xong thì khoản đó vẫn ở chỗ cũ, bấm lại đúng chỗ là sửa tiếp khoản đó', async () => withPage(async ({ page, world }) => {
  await other(page, 11).click();
  const first = await box(page).lines.first().boundingBox();
  const press = () => page.mouse.click(first.x + first.width / 2, first.y + first.height / 2);
  for (const amount of ['350000', '360000']) {
    await press();
    await key(page, amount);
    await settled(page);
  }
  // Khoản Điện 300.000 đứng trước, khoản Ghép 400.000 không ai định sửa.
  assert.deepEqual(Object.fromEntries(world.trips[0].fee_lines.map(line => [line.fee_type_id, line.amount_vnd])), { 2: '360000', 3: '400000' });
  // Đổi ghi chú, đổi loại, đóng rồi mở lại khung: thứ tự vẫn vậy.
  await box(page).notes.first().fill('cắm qua đêm');
  await page.keyboard.press('Tab');
  await settled(page);
  await page.locator('.fee-drawer .fee-line-type').first().selectOption({ label: 'Bảo hiểm' });
  await settled(page);
  await page.locator('.fee-drawer .fee-close').click();
  await other(page, 11).click();
  assert.deepEqual(await shownLines(page), ['Bảo hiểm 360.000', 'Ghép 400.000']);
}));

// ---- Lỗi 3d: ghi chú gõ lúc số đang lưu ----
test('lỗi 3d: khung Phụ phí, sửa số rồi gõ ghi chú ngay thì ghi chú được lưu', async () => withPage(async ({ page, world }) => {
  const replace = await gate(page, REPLACE);
  await other(page, 11).click();
  await box(page).lines.first().click();
  await key(page, '350000');
  await replace.arrived;
  await box(page).notes.first().click();
  await page.keyboard.type('cắm ');   // tới trước câu trả lời của máy chủ
  replace.open();
  await settled(page);
  await page.keyboard.type('hai ngày');
  await page.keyboard.press('Tab');
  await settled(page);
  assert.deepEqual([lineOf(world, 2).amount_vnd, lineOf(world, 2).note], ['350000', 'cắm hai ngày']);
  assert.equal(body(world, 'trips/fees/replace').length, 2, 'không lệnh nào ghi nửa câu ghi chú');
}));

// Gõ xong ghi chú rồi mới có trả lời: rời ô trước hay sau câu trả lời đều lưu đủ, đúng khoản, giữ số vừa sửa.
for (const [name, early, leave] of [['rời ô trước khi máy chủ trả lời', true, 'Tab'], ['gõ xong, chờ trả lời rồi mới Tab', false, 'Tab'],
  ['bấm × khi chưa có trả lời', true, '×'], ['bấm ra ngoài khi chưa có trả lời', true, 'ngoài']]) {
  test(`lỗi 3d: ${name}: ghi chú vẫn đủ`, async () => withPage(async ({ page, world }) => {
    const replace = await gate(page, REPLACE), drawer = box(page);
    await other(page, 11).click();
    await drawer.lines.first().click();
    await key(page, '350000');
    await replace.arrived;
    await drawer.notes.first().click();
    await page.keyboard.type('cắm hai ngày');
    if (!early) { replace.open(); await settled(page); }
    if (leave === 'Tab') await page.keyboard.press('Tab');
    else if (leave === '×') await page.locator('.fee-drawer .fee-close').click();
    else await page.locator('.ledger-head th').first().click();
    if (early) replace.open();
    await settled(page);
    assert.deepEqual([lineOf(world, 2).amount_vnd, lineOf(world, 2).note], ['350000', 'cắm hai ngày']);
    assert.equal(lineOf(world, 3).note, null, 'khoản kia không đụng');
  }));
}

test('khung phụ phí: sửa hai khoản khi máy chủ chậm thì cả hai được lưu, mỗi khoản đúng số của nó', async () => withPage(async ({ page, world }) => {
  const replace = await gate(page, REPLACE), drawer = box(page);
  await other(page, 11).click();
  await drawer.lines.first().click();
  await key(page, '350000');
  await replace.arrived;
  await drawer.lines.nth(1).click();
  await key(page, '450000');
  replace.open();
  await settled(page);
  assert.deepEqual([lineOf(world, 2).amount_vnd, lineOf(world, 3).amount_vnd], ['350000', '450000']);
  assert.deepEqual(await shownLines(page), ['Điện 350.000', 'Ghép 450.000']);
  assert.equal(await drawer.line.count(), 0, 'không còn ô nào mở');
}));

test('khung phụ phí: đang gõ khoản khác thì câu trả lời của lệnh trước không đóng ô đang gõ', async () => withPage(async ({ page, world }) => {
  const replace = await gate(page, REPLACE), drawer = box(page);
  await other(page, 11).click();
  await drawer.lines.first().click();
  await key(page, '350000');
  await replace.arrived;
  await drawer.lines.nth(1).click();
  await page.keyboard.type('45');
  replace.open();
  await settled(page);
  assert.equal(await drawer.line.inputValue(), '45');
  await key(page, '0000');
  await settled(page);
  assert.equal(lineOf(world, 3).amount_vnd, '450000');
}));

test('khung phụ phí: sửa số xong con trỏ không nhảy sang ô Số tiền của khoản mới', async () => withPage(async ({ page }) => {
  await other(page, 11).click();
  await box(page).lines.first().click();
  await key(page, '350000');
  await settled(page);
  assert.equal(await active(page), 'BODY');
}));

test('khung phụ phí: xóa khoản bị từ chối thì khoản quay lại đúng chỗ cũ', async () => withPage(async ({ page, world }) => {
  await other(page, 11).click();
  refuse(world);
  await page.locator('.fee-drawer .fee-del').first().click();
  await settled(page);
  assert.deepEqual(await shownLines(page), ['Điện 300.000', 'Ghép 400.000']);
}));

// Thêm một khoản cho nhiều chuyến: đang gõ khoản kế tiếp thì câu trả lời của khoản trước không đóng khung.
test('khung phụ phí: thêm cho nhiều chuyến, gõ tiếp khi chưa lưu xong thì khung và dòng tích còn nguyên', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD), drawer = box(page);
  for (const id of [12, 13]) await page.locator(`tr[data-row="trip-${id}"] input[type="checkbox"]`).check();
  await page.locator('.fee-batch').click();
  await key(page, '500000');
  await add.arrived;
  await page.keyboard.type('45');
  add.open();
  await settled(page);
  assert.equal(await drawer.amount.inputValue(), '45');
  await key(page, '0000');
  await settled(page);
  assert.deepEqual(added(world), ['500000', '450000']);
  assert.equal(await drawer.all.isHidden(), true);
}));

// ---- Máy chủ từ chối: phải thấy câu báo và chữ đã gõ còn nguyên ----
const refuse = world => { world.failNext = { error: 'FEE_AMOUNT_INVALID', message: 'Máy chủ không nhận số này.' }; };

test('khung phụ phí: thêm khoản bị từ chối thì câu báo hiện, số và ghi chú còn nguyên, Enter gửi lại được', async () => withPage(async ({ page, world }) => {
  const drawer = box(page);
  await other(page, 11).click();
  await drawer.note.fill('lưu ca');
  await drawer.amount.click();
  refuse(world);
  await key(page, '500000');
  await settled(page);
  assert.match(await drawer.error.innerText(), /Máy chủ không nhận số này/);
  assert.deepEqual([await drawer.amount.inputValue(), await drawer.note.inputValue()], ['500000', 'lưu ca']);
  await drawer.amount.press('Enter');
  await settled(page);
  assert.deepEqual(added(world), ['500000', '500000']);
  assert.equal(world.trips[0].fee_lines.length, 3);
}));

test('khung phụ phí: sửa số bị từ chối thì ô còn mở với số đã gõ; khoản gõ sau đó chưa gửi và cũng còn nguyên', async () => withPage(async ({ page, world }) => {
  const replace = await gate(page, REPLACE), drawer = box(page);
  await other(page, 11).click();
  await drawer.lines.first().click();
  refuse(world);
  await key(page, '350000');
  await replace.arrived;
  await drawer.notes.nth(1).click();
  await page.keyboard.type('ghép chung');
  await page.keyboard.press('Tab');
  replace.open();
  await settled(page);
  assert.match(await drawer.error.innerText(), /Máy chủ không nhận số này/);
  assert.equal(await drawer.line.inputValue(), '350000');
  assert.equal(await drawer.notes.nth(1).inputValue(), 'ghép chung');
  assert.equal(body(world, 'trips/fees/replace').length, 1, 'lệnh xếp sau lệnh bị từ chối không tự gửi');
  // Chưa lưu nên bấm ra ngoài không đóng khung.
  await page.locator('.ledger-head th').first().click();
  assert.equal(await drawer.all.isVisible(), true);
}));

for (const [name, close] of [['Esc', page => page.keyboard.press('Escape')], ['nút ×', page => page.locator('.fee-drawer .fee-close').click()]]) {
  test(`khung phụ phí: đóng bằng ${name} lúc đang lưu thì lệnh vẫn đi; bị từ chối thì báo ở góc kèm số chưa lưu`, async () => {
    for (const refused of [false, true]) await withPage(async ({ page, world }) => {
      const add = await gate(page, ADD);
      await other(page, 11).click();
      if (refused) refuse(world);
      await key(page, '500000');
      await add.arrived;
      await close(page);
      assert.equal(await box(page).all.isHidden(), true);
      add.open();
      await settled(page);
      assert.equal(await box(page).all.isHidden(), true, 'câu trả lời không mở lại khung');
      assert.deepEqual(added(world), ['500000']);
      if (refused) assert.match(await page.locator('.cn-toast .live-notice').innerText(), /500\.000.*Máy chủ không nhận số này/s);
    });
  });
}

// Điện thoại không mở khung này (KHUNG-PHU-PHI-01); còn lại là cửa sổ máy tính thu hẹp khi khung đang mở.
test('khung phụ phí: thu cửa sổ cỡ điện thoại lúc đang lưu thì số gõ tiếp vẫn đủ', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD);
  await other(page, 11).click();
  await key(page, '500000');
  await add.arrived;
  await page.keyboard.type('4');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  add.open();
  await settled(page);
  await key(page, '50000');
  await settled(page);
  assert.deepEqual(added(world), ['500000', '450000']);
}));

// ---- Mất mạng giữa chừng (thẻ v360): chưa rõ đã lưu thì không nói "Chưa lưu", không gửi lệnh thứ hai, Thử lại xong khung tự theo ----

// Lượt đầu tới `path` đứt mạng. `saved`: máy chủ đã kịp ghi. Khóa đã ghi thì trả lại kết quả cũ, không ghi nữa, như
// sokhach._begin_command; máy chủ giả chung không làm vậy (trả STALE_LEDGER) nên che mất lỗi ghi hai lần.
async function lose(page, path, { saved = true, times = 1 } = {}) {
  const answers = new Map(), keys = [];
  let lost = 0;
  await page.route(url => url.pathname === path, async route => {
    const sent = route.request().postDataJSON().idempotency_key;
    keys.push(sent);
    let answer = answers.get(sent);
    if (!answer && (saved || lost >= times)) {
      const response = await route.fetch();
      answer = { status: response.status(), contentType: 'application/json', body: await response.text() };
      if (response.ok()) answers.set(sent, answer);
    }
    if (lost < times) { lost += 1; return route.abort('failed'); }
    await route.fulfill(answer);
  });
  return { keys, distinct: () => new Set(keys).size };
}
const feesOf = (world, id, amount) => world.trips.find(trip => trip.id === id).fee_lines.filter(line => line.amount_vnd === amount).length;
const unsure = async page => {
  const text = await box(page).error.innerText();
  assert.match(text, /Chưa rõ/, 'khung nói chưa rõ');
  assert.doesNotMatch(text, /Chưa lưu/, 'chưa rõ thì không nói chưa lưu');
};
const retries = [['nút Thử lại trong khung', page => page.locator('.fee-drawer .fee-retry').click()],
  ['nút Thử lại ở đầu sổ', page => page.locator('.retry-command').click()]];
async function batch(page) {
  for (const id of [12, 13]) await page.locator(`tr[data-row="trip-${id}"] .row-pick`).check();
  await page.locator('.fee-batch').click();
  await box(page).amount.fill('500000');
  await box(page).amount.press('Enter');
  await settled(page);
}

for (const [name, retry] of retries) {
  test(`mất mạng, thêm cho nhiều chuyến: Enter ba lần không gửi thêm; ${name} xong thì đóng khung, bỏ tích, mỗi chuyến một khoản`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, ADD);
    await batch(page);
    await unsure(page);
    for (let turn = 0; turn < 3; turn += 1) await box(page).amount.press('Enter');
    await page.locator('.fee-drawer .fee-add [type="submit"]').click({ force: true });
    await settled(page);
    assert.equal(net.keys.length, 1, 'chưa rõ thì không gửi lệnh thứ hai');
    await retry(page);
    await settled(page);
    assert.equal(await box(page).all.isHidden(), true);
    assert.equal(await page.locator('.row-pick:checked').count(), 0);
    assert.deepEqual([feesOf(world, 12, '500000'), feesOf(world, 13, '500000'), net.distinct()], [1, 1, 1]);
  }));

  test(`mất mạng, thêm cho một chuyến: ${name} xong thì ô Số tiền trống, gõ khoản kế tiếp được ngay`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, ADD);
    await other(page, 12).click();
    await key(page, '500000');
    await settled(page);
    await unsure(page);
    assert.equal(await box(page).amount.inputValue(), '500000', 'số đã gửi còn đó');
    await retry(page);
    await settled(page);
    assert.equal(await box(page).amount.inputValue(), '');
    assert.equal((await box(page).error.textContent()).trim(), '');
    await box(page).amount.click();
    await key(page, '450000');
    await settled(page);
    assert.deepEqual([feesOf(world, 12, '500000'), feesOf(world, 12, '450000'), net.distinct()], [1, 1, 2]);
  }));

  test(`mất mạng, gõ số khác trong lúc chưa rõ: số đó ở lại, không tự gửi; ${name} vẫn bấm được`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, ADD);
    await other(page, 12).click();
    await key(page, '500000');
    await settled(page);
    await key(page, '450000');
    await settled(page);
    assert.equal(net.keys.length, 1);
    await retry(page);
    await settled(page);
    assert.equal(await box(page).all.isVisible(), true, 'khung còn mở');
    assert.equal(await box(page).amount.inputValue(), '450000', 'số gõ thêm còn nguyên');
    assert.deepEqual([feesOf(world, 12, '500000'), feesOf(world, 12, '450000'), net.keys.length, net.distinct()], [1, 0, 2, 1]);
    await box(page).amount.press('Enter');
    await settled(page);
    assert.deepEqual([feesOf(world, 12, '450000'), net.distinct()], [1, 2]);
  }));

  test(`mất mạng, sửa số của một khoản: ${name} xong thì đóng ô sửa, hiện số mới`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, REPLACE);
    await other(page, 11).click();
    await box(page).lines.first().click();
    await key(page, '350000');
    await settled(page);
    await unsure(page);
    await box(page).line.press('Enter');   // Enter lại lúc chưa rõ: không gửi
    await settled(page);
    assert.equal(net.keys.length, 1);
    await retry(page);
    await settled(page);
    assert.equal(await box(page).line.count(), 0, 'ô sửa đã đóng');
    assert.match((await shownLines(page))[0], /350\.000$/);
    assert.equal((await box(page).error.textContent()).trim(), '');
    assert.deepEqual([lineOf(world, 2).amount_vnd, net.distinct()], ['350000', 1]);
  }));

  test(`mất mạng, đang sửa số thì gõ số khác: ${name} xong thì ô sửa còn mở với số mới gõ, chưa gửi`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, REPLACE);
    await other(page, 11).click();
    await box(page).lines.first().click();
    await key(page, '350000');
    await settled(page);
    await key(page, '360000');
    await settled(page);
    await retry(page);
    await settled(page);
    assert.equal(await box(page).line.inputValue(), '360000');
    assert.deepEqual([lineOf(world, 2).amount_vnd, net.keys.length, net.distinct()], ['350000', 2, 1]);
    await box(page).line.press('Enter');
    await settled(page);
    assert.deepEqual([lineOf(world, 2).amount_vnd, net.distinct()], ['360000', 2]);
  }));

  test(`mất mạng, ghi chú của một khoản: ${name} xong thì ghi chú đã lưu, khung không còn câu báo`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, REPLACE);
    await other(page, 11).click();
    await box(page).notes.first().click();
    await key(page, 'chờ hóa đơn');
    await settled(page);
    await unsure(page);
    await retry(page);
    await settled(page);
    assert.equal(await box(page).notes.first().inputValue(), 'chờ hóa đơn');
    assert.equal((await box(page).error.textContent()).trim(), '');
    assert.deepEqual([lineOf(world, 2).note, net.keys.length, net.distinct()], ['chờ hóa đơn', 2, 1]);
  }));
}

test('mất mạng, đóng khung lúc chưa rõ: Thử lại ở đầu sổ vẫn lưu đúng một khoản; bị từ chối thì báo ở góc kèm số', async () => {
  for (const refused of [false, true]) await withPage(async ({ page, world }) => {
    const net = await lose(page, ADD, { saved: !refused });
    await other(page, 12).click();
    await key(page, '500000');
    await settled(page);
    await page.keyboard.press('Escape');
    assert.equal(await box(page).all.isHidden(), true);
    if (refused) refuse(world);
    await page.locator('.retry-command').click();
    await settled(page);
    assert.equal(await box(page).all.isHidden(), true);
    assert.deepEqual([feesOf(world, 12, '500000'), net.distinct()], [refused ? 0 : 1, 1]);
    if (refused) assert.match(await page.locator('.cn-toast .live-notice').innerText(), /Chưa lưu.*500\.000.*Máy chủ không nhận số này/s);
  });
});

test('mất mạng rồi Thử lại bị từ chối: khung nói "Chưa lưu" kèm lý do, giữ số, Enter gửi lại bằng khóa mới', async () => withPage(async ({ page, world }) => {
  const net = await lose(page, ADD, { saved: false });
  await other(page, 12).click();
  await key(page, '500000');
  await settled(page);
  refuse(world);
  await page.locator('.fee-drawer .fee-retry').click();
  await settled(page);
  assert.match(await box(page).error.innerText(), /Chưa lưu.*500\.000.*Máy chủ không nhận số này/s);
  assert.equal(await box(page).amount.inputValue(), '500000');
  await box(page).amount.press('Enter');
  await settled(page);
  assert.deepEqual([feesOf(world, 12, '500000'), net.distinct()], [1, 2]);
}));

test('mất mạng cả lượt Thử lại: khung vẫn nói chưa rõ, lần Thử lại sau vẫn đúng một khoản', async () => withPage(async ({ page, world }) => {
  const net = await lose(page, ADD, { times: 2 });
  await other(page, 12).click();
  await key(page, '500000');
  await settled(page);
  await page.locator('.fee-drawer .fee-retry').click();
  await settled(page);
  await unsure(page);
  await page.locator('.fee-drawer .fee-retry').click();
  await settled(page);
  assert.equal(await box(page).amount.inputValue(), '');
  assert.deepEqual([feesOf(world, 12, '500000'), net.keys.length, net.distinct()], [1, 3, 1]);
}));

test('mất mạng: khoản đã xếp hàng sau lệnh chưa rõ thì không tự gửi, khung nói rõ', async () => withPage(async ({ page, world }) => {
  const net = await lose(page, ADD);
  let open, come;
  const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; });
  await page.route(url => url.pathname === ADD, async route => { come(); await held; await route.fallback(); });   // giữ lại rồi chuyển cho lose()
  await other(page, 12).click();
  await key(page, '500000');
  await arrived;
  await key(page, '450000');   // gõ lúc lệnh đầu còn đang gửi: xếp hàng
  open();
  await settled(page);
  assert.match(await box(page).error.innerText(), /Chưa gửi.*450\.000/s);
  await page.locator('.fee-drawer .fee-retry').click();
  await settled(page);
  assert.equal(await box(page).amount.inputValue(), '450000');
  assert.deepEqual([feesOf(world, 12, '500000'), feesOf(world, 12, '450000'), net.distinct()], [1, 0, 1]);
}));

test('mất mạng khi ô giá còn đang ghi nền: khung vẫn theo đúng lệnh phí của mình', async () => withPage(async ({ page, world }) => {
  const net = await lose(page, ADD);
  const slow = await gate(page, '/api/v7/trips/price');
  await price(page, 13).focus();
  await key(page, '41000000');
  await slow.arrived;
  await other(page, 12).click();
  await key(page, '500000');
  slow.open();
  await settled(page);
  await unsure(page);
  await page.locator('.fee-drawer .fee-retry').click();
  await settled(page);
  assert.equal(await box(page).amount.inputValue(), '');
  assert.deepEqual([feesOf(world, 12, '500000'), net.distinct()], [1, 1]);
}));
