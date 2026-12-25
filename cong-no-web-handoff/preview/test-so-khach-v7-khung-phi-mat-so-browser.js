/* Trình duyệt (Playwright): con trỏ và số, chữ vừa gõ ở Sổ khách khi máy chủ trả lời chậm hay có người khác đứng trên ô
 * (thẻ v338, v346, v360; SUA-LOI-01). Máy chủ giả trả lời khi test cho phép, vì trả lời ngay thì các lỗi này không hiện ra.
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
  type: page.locator('.fee-drawer .fee-add-type'), retry: page.locator('.fee-drawer .fee-retry'),
  said: async () => (await page.locator('.fee-drawer .fee-error').allInnerTexts()).filter(Boolean).join(' | '),   // mọi câu báo trong khung
});
// Cả sổ trong khung: từng dòng theo thứ tự đang hiện, "loại · số".
const shownLines = page => page.locator('.fee-drawer tbody tr').evaluateAll(rows => rows.map(row =>
  `${row.querySelector('.fee-line-type option:checked')?.textContent} ${row.querySelector('.fee-amt').textContent.trim()}`));

// Khoản mới đã Enter mà máy chủ chưa xác nhận: "loại · số".
const waiting = page => page.locator('.fee-drawer tbody tr.fee-sent').evaluateAll(rows => rows.map(row => [...row.children].slice(0, 2).map(cell => cell.textContent.trim()).join(' ')));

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
  assert.match(await drawer.said(), /Chưa lưu Khác 500\.000: Máy chủ không nhận số này/);
  assert.deepEqual([await drawer.amount.inputValue(), await drawer.note.inputValue()], ['500000', 'lưu ca']);
  await drawer.amount.press('Enter');
  await settled(page);
  assert.deepEqual(added(world), ['500000', '500000']);
  assert.equal(world.trips[0].fee_lines.length, 3);
}));

test('khung phụ phí: sửa số bị từ chối thì về số của sổ, câu báo nêu số chưa lưu; ghi chú gõ sau đó là lệnh riêng nên vẫn lưu', async () => withPage(async ({ page, world }) => {
  const replace = await gate(page, REPLACE), drawer = box(page);
  await other(page, 11).click();
  await drawer.lines.first().click();
  refuse(world);
  await key(page, '350000');
  await replace.arrived;
  assert.deepEqual(await shownLines(page), ['Điện 350.000', 'Ghép 400.000'], 'số mới hiện ngay');
  await drawer.notes.nth(1).click();
  await page.keyboard.type('ghép chung');
  await page.keyboard.press('Tab');
  replace.open();
  await settled(page);
  assert.match(await drawer.said(), /Chưa lưu Điện 350\.000: Máy chủ không nhận số này/);
  assert.deepEqual(await shownLines(page), ['Điện 300.000', 'Ghép 400.000']);
  assert.deepEqual([lineOf(world, 2).amount_vnd, lineOf(world, 3).note], ['300000', 'ghép chung']);
  // Sửa lại đúng khoản đó và lưu được thì câu báo mất.
  await drawer.lines.first().click();
  await key(page, '340000');
  await settled(page);
  assert.deepEqual([lineOf(world, 2).amount_vnd, await drawer.said()], ['340000', '']);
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
  const text = await box(page).all.innerText();
  assert.match(text, /chưa rõ/i, 'khung nói chưa rõ');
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
    assert.equal(await box(page).amount.inputValue(), '', 'số đã gửi là một dòng, không còn ở ô nhập');
    await retry(page);
    await settled(page);
    assert.equal(await box(page).amount.inputValue(), '');
    assert.equal(await box(page).said(), '');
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
    assert.match(await box(page).said(), /Bấm Thử lại ở khoản chưa rõ trước/);
    assert.equal(net.keys.length, 1);
    await retry(page);
    await settled(page);
    assert.equal(await box(page).all.isVisible(), true, 'khung còn mở');
    assert.equal(await box(page).amount.inputValue(), '450000', 'số gõ thêm còn nguyên');
    assert.equal(await box(page).said(), '', 'Thử lại xong thì hết câu nhắc');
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
    assert.equal(await box(page).line.count(), 0, 'ô sửa đóng ngay lúc Enter');
    await retry(page);
    await settled(page);
    assert.match((await shownLines(page))[0], /350\.000$/);
    assert.equal(await box(page).said(), '');
    assert.deepEqual([lineOf(world, 2).amount_vnd, net.distinct()], ['350000', 1]);
  }));

  test(`mất mạng, đang sửa số thì gõ số khác: ${name} xong thì ô sửa còn mở với số mới gõ, chưa gửi`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, REPLACE);
    await other(page, 11).click();
    await box(page).lines.first().click();
    await key(page, '350000');
    await settled(page);
    await box(page).lines.first().click();
    await key(page, '360000');
    await settled(page);
    assert.equal(net.keys.length, 1, 'chưa rõ thì không gửi lệnh thứ hai');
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
    assert.equal(await box(page).said(), '');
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
  assert.match(await box(page).said(), /Chưa lưu.*500\.000.*Máy chủ không nhận số này/s);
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

test('mất mạng: khoản đã Enter trước lúc đứt vẫn hiện, đợi Thử lại xong mới gửi, mỗi khoản đúng một lần', async () => withPage(async ({ page, world }) => {
  const net = await lose(page, ADD);
  let open, come;
  const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; });
  await page.route(url => url.pathname === ADD, async route => { come(); await held; await route.fallback(); });   // giữ lại rồi chuyển cho lose()
  await other(page, 12).click();
  await key(page, '500000');
  await arrived;
  await key(page, '450000');
  open();
  await settled(page);
  assert.equal(net.keys.length, 1, 'còn chưa rõ thì không gửi lệnh thứ hai');
  assert.deepEqual(await waiting(page), ['Khác 500.000', 'Khác 450.000']);
  await box(page).retry.click();
  await settled(page);
  assert.deepEqual([feesOf(world, 12, '500000'), feesOf(world, 12, '450000'), net.distinct(), await waiting(page)], [1, 1, 2, []]);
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

// ---- Khoản đã Enter rời ô nhập ngay (review PR 1164): số, loại, ghi chú đang thấy trong ô đúng là thứ sắp gửi ----
// Máy chủ trả lời ở ba lúc; con trỏ về ô Số tiền theo ba cách. Xem cái máy chủ giữ, không chỉ xem màn.
const MOMENTS = ['trước chữ số kế tiếp', 'giữa số', 'sau Enter thứ hai'];
const WAYS = [['con trỏ ở yên', async () => {}], ['bấm lại ô Số tiền', page => box(page).amount.click()],
  ['Tab đi rồi quay lại', async page => { await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab'); }]];
const linesOf = (world, id = 11) => world.trips.find(trip => trip.id === id).fee_lines.map(line => [line.fee_type_id, line.amount_vnd, line.note ?? null]);
// Gõ `text` rồi Enter, mở cửa cho máy chủ trả lời đúng lúc `moment`.
async function typeAround(page, held, moment, text, look = async () => {}) {
  const answer = async () => { held.open(); await settled(page); };
  if (moment === MOMENTS[0]) await answer();
  await page.keyboard.type(text.slice(0, 3));
  if (moment === MOMENTS[1]) await answer();
  await page.keyboard.type(text.slice(3));
  await look();
  await page.keyboard.press('Enter');
  if (moment === MOMENTS[2]) await answer();
  await settled(page);
}
const inputs = async page => [await box(page).type.locator('option:checked').innerText(), await box(page).amount.inputValue(), await box(page).note.inputValue()];

for (const [way, go] of WAYS) for (const moment of MOMENTS) {
  test(`khoản thứ hai, ${way}, trả lời ${moment}: đúng số, đúng loại, không dính ghi chú khoản đầu`, async () => withPage(async ({ page, world }) => {
    const add = await gate(page, ADD), drawer = box(page);
    await other(page, 11).click();
    await drawer.type.selectOption('2');
    await drawer.note.fill('lưu ca');
    await drawer.amount.focus();
    await key(page, '500000');
    assert.deepEqual([await inputs(page), await focused(drawer.amount)], [['Khác', '', ''], true], 'khoản đã gửi rời ô nhập ngay');
    await add.arrived;
    await go(page);
    await typeAround(page, add, moment, '450000', async () => assert.deepEqual(await inputs(page), ['Khác', '450000', '']));
    assert.deepEqual(linesOf(world).slice(2), [[2, '500000', 'lưu ca'], [7, '450000', null]]);
    assert.deepEqual([await inputs(page), await focused(drawer.amount), await drawer.said()], [['Khác', '', ''], true, '']);
  }));
}

for (const moment of MOMENTS) {
  test(`sửa số hai lần liền, trả lời ${moment}: khoản giữ số gõ sau, không nối hai số`, async () => withPage(async ({ page, world }) => {
    const replace = await gate(page, REPLACE), drawer = box(page);
    await other(page, 11).click();
    await drawer.lines.first().click();
    await key(page, '350000');
    await replace.arrived;
    assert.deepEqual([await drawer.line.count(), (await shownLines(page))[0]], [0, 'Điện 350.000'], 'Enter là đóng ô, hiện số mới');
    await drawer.lines.first().click();
    assert.equal(await drawer.line.inputValue(), '', 'mở lại lúc đang lưu thì ô trống');
    await drawer.line.click();
    await typeAround(page, replace, moment, '360000', async () => assert.equal(await drawer.line.inputValue(), '360000'));
    assert.deepEqual(linesOf(world).map(([type, amount]) => [type, amount]).sort(), [[2, '360000'], [3, '400000']]);
    assert.deepEqual([await drawer.line.count(), await shownLines(page)], [0, ['Điện 360.000', 'Ghép 400.000']]);
  }));

  test(`nhiều chuyến, gõ tiếp khoản hai, trả lời ${moment}: không khoản nào sai số, sai loại hay thành hai lần`, async () => withPage(async ({ page, world }) => {
    const add = await gate(page, ADD), drawer = box(page);
    for (const id of [12, 13]) await page.locator(`tr[data-row="trip-${id}"] .row-pick`).check();
    await page.locator('.fee-batch').click();
    await drawer.type.selectOption('2');
    await drawer.amount.focus();
    await key(page, '500000');
    await add.arrived;
    assert.deepEqual(await waiting(page), ['Điện 500.000']);
    await typeAround(page, add, moment, '450000');
    // Trả lời trước khi gõ thì xong việc: khung đóng, bỏ tích, chữ gõ sau đó không vào đâu.
    const want = moment === MOMENTS[0] ? [[2, '500000', null]] : [[2, '500000', null], [7, '450000', null]];
    assert.deepEqual([linesOf(world, 12), linesOf(world, 13), prices(world)], [want, want, []]);
    assert.deepEqual([await drawer.all.isHidden(), await page.locator('.row-pick:checked').count()], [true, 0]);
  }));
}

test('khoản vừa Enter là một dòng "đang lưu" ngay, không sửa không xóa được; lưu xong thành dòng thường', async () => withPage(async ({ page }) => {
  const add = await gate(page, ADD), row = page.locator('.fee-drawer tr.fee-sent');
  await other(page, 11).click();
  await box(page).note.fill('lưu ca');
  await box(page).amount.focus();
  await key(page, '500000');
  await add.arrived;
  assert.match((await row.innerText()).replace(/\s+/g, ' '), /Khác 500\.000 lưu ca đang lưu/);
  assert.equal(await row.locator('input,select,button,[role="button"]').count(), 0);
  // Đóng rồi mở lại lúc còn đang lưu: dòng vẫn ở đó.
  await page.keyboard.press('Escape');
  await other(page, 11).click();
  assert.deepEqual(await waiting(page), ['Khác 500.000']);
  add.open();
  await settled(page);
  assert.deepEqual([await row.count(), await box(page).lines.count()], [0, 3]);
}));

test('khoản đầu bị từ chối lúc khoản hai đang đợi: khoản hai vẫn lưu, câu báo khoản đầu còn tới khi bấm ×', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD), drawer = box(page);
  await other(page, 11).click();
  await key(page, '500000');
  await add.arrived;
  await key(page, '450000');
  refuse(world);
  add.open();
  await settled(page);
  assert.deepEqual(linesOf(world).slice(2), [[7, '450000', null]]);
  assert.match(await drawer.said(), /Chưa lưu Khác 500\.000: Máy chủ không nhận số này/);
  await key(page, '470000');   // việc khác lưu được không xóa câu báo
  await settled(page);
  await page.keyboard.press('Escape');
  await other(page, 11).click();   // đóng mở khung cũng không
  assert.match(await drawer.said(), /Chưa lưu Khác 500\.000/);
  await page.locator('.fee-drawer .fee-dismiss').click();
  assert.deepEqual([await drawer.said(), await drawer.all.isVisible()], ['', true]);
}));

test('hai khoản đều bị từ chối: câu báo nêu cả hai; gõ lại và lưu được khoản nào thì câu của khoản đó mất', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD), drawer = box(page);
  await page.route(url => url.pathname === ADD, async route => { refuse(world); await route.fallback(); }, { times: 2 });
  await other(page, 11).click();
  await key(page, '500000');
  await add.arrived;
  await key(page, '450000');
  await page.keyboard.type('4');   // ô không còn trống: để yên
  add.open();
  await settled(page);
  assert.match(await drawer.said(), /Khác 500\.000.*Khác 450\.000/s);
  assert.equal(await drawer.amount.inputValue(), '4');
  await page.keyboard.press('Backspace');
  await key(page, '500000');
  await settled(page);
  assert.match(await drawer.said(), /Chưa lưu Khác 450\.000/);
  assert.doesNotMatch(await drawer.said(), /500\.000/);
  assert.deepEqual(linesOf(world).slice(2), [[7, '500000', null]]);
}));

for (const [way, go] of WAYS) {
  test(`bị từ chối: số, loại, ghi chú về lại ô; ${way} rồi gõ số khác thì thay số cũ, không nối vào`, async () => withPage(async ({ page, world }) => {
    const drawer = box(page);
    await other(page, 11).click();
    await drawer.type.selectOption('2');
    await drawer.note.fill('lưu ca');
    await drawer.amount.focus();
    refuse(world);
    await key(page, '500000');
    await settled(page);
    assert.deepEqual(await inputs(page), ['Điện', '500000', 'lưu ca']);
    await go(page);
    await key(page, '450000');
    await settled(page);
    assert.deepEqual(linesOf(world).slice(2), [[2, '450000', 'lưu ca']]);
    assert.match(await drawer.said(), /Chưa lưu Điện 500\.000/, 'số cũ chưa lưu thì vẫn nói');
  }));
}

test('khoản số âm bị từ chối: về lại ô đúng số âm, Enter gửi lại được', async () => withPage(async ({ page, world }) => {
  await other(page, 11).click();
  await box(page).type.selectOption('8');
  await box(page).amount.focus();
  refuse(world);
  await key(page, '-100000');
  await settled(page);
  assert.deepEqual(await inputs(page), ['Giảm trừ', '-100000', '']);
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([linesOf(world).slice(2), await box(page).said()], [[[8, '-100000', null]], '']);
}));

test('bấm Thêm hai lần, hay giữ Enter: một khoản, không báo thiếu số', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD);
  await other(page, 11).click();
  await page.keyboard.type('500000');
  await page.locator('.fee-drawer .fee-add [type="submit"]').dblclick();
  await page.keyboard.press('Enter');
  add.open();
  await settled(page);
  assert.deepEqual([added(world), await box(page).said(), await focused(box(page).amount)], [['500000'], '', true]);
}));

test('bấm Thêm hai lần mà máy chủ trả lời giữa hai cú bấm: cú thứ hai trúng thùng rác của khoản vừa thêm cũng không xóa', async () => withPage(async ({ page, world }) => {
  await other(page, 11).click();
  await page.keyboard.type('500000');
  const spot = await page.locator('.fee-drawer .fee-add [type="submit"]').boundingBox(), at = [spot.x + spot.width / 2, spot.y + spot.height / 2];
  await page.mouse.click(...at);
  await settled(page);
  const bin = await page.locator('.fee-drawer .fee-del').last().boundingBox();
  await page.mouse.move(bin.x + bin.width / 2, bin.y + bin.height / 2);
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  await settled(page);
  assert.equal(feesOf(world, 11, '500000'), 1);
}));

test('dòng sổ gốc phải hỏi lại Thành tiền: bấm Thôi thì khoản về lại ô, không câu báo; Ghi thì lưu một khoản', async () => withPage(async ({ page, world }) => {
  const legacy = page.locator('td.fee-other[data-fee-target="legacy:22"]'), ask = page.locator('.fee-confirm');
  await legacy.click();
  await key(page, '500000');
  await ask.locator('.fee-no').click();
  await settled(page);
  assert.deepEqual([await box(page).amount.inputValue(), await box(page).said(), await waiting(page), added(world)], ['500000', '', [], []]);
  assert.equal(await focused(box(page).amount), true);
  await page.keyboard.press('Enter');
  await ask.locator('.fee-yes').click();
  await settled(page);
  assert.deepEqual([added(world), await box(page).amount.inputValue()], [['500000'], '']);
}, world => { world.legacy[1].current.counted_vnd = '95000000'; }));

test('bị từ chối hai lần cùng một khoản: chỉ một câu báo', async () => withPage(async ({ page, world }) => {
  await other(page, 11).click();
  for (const text of ['500000', '']) { refuse(world); await key(page, text); await settled(page); }
  assert.equal((await box(page).said()).match(/500\.000/g).length, 1);
  assert.deepEqual([added(world), await box(page).amount.inputValue()], [['500000', '500000'], '500000']);
}));

test('đóng khung rồi khoản mới bị từ chối: báo ở góc, mở lại khung vẫn thấy câu báo', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD);
  await other(page, 11).click();
  await key(page, '500000');
  await add.arrived;
  await page.keyboard.press('Escape');
  await other(page, 12).click();   // khung của chuyến khác: không nhận số của chuyến này
  refuse(world);
  add.open();
  await settled(page);
  assert.match(await page.locator('.cn-toast .live-notice').innerText(), /Chưa lưu Khác 500\.000 của DEMU0000011/);
  assert.deepEqual([await box(page).said(), await box(page).amount.inputValue()], ['', '']);
  await page.keyboard.press('Escape');
  await other(page, 11).click();
  assert.match(await box(page).said(), /Chưa lưu Khác 500\.000/);
}));

test('sổ vừa bị người khác đổi: khoản đang lưu và khoản đợi sau nó đều không ghi, câu báo nêu cả hai', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD);
  await other(page, 11).click();
  await key(page, '500000');
  await add.arrived;
  await key(page, '450000');
  world.version += 1;
  add.open();
  await settled(page);
  assert.deepEqual(linesOf(world).slice(2), []);
  assert.match(await box(page).said(), /Khác 500\.000: Sổ vừa thay đổi.*Khác 450\.000: Sổ vừa thay đổi/s);
  assert.deepEqual(await waiting(page), []);
}));

const TYPES = '/api/v7/fee-types';
for (const refused of [false, true]) {
  test(`loại mới đang thêm mà gõ tiếp khoản hai: ${refused ? 'loại bị từ chối thì chỉ khoản đầu chưa lưu, có câu báo' : 'cả hai được lưu, đúng loại'}`, async () => withPage(async ({ page, world }) => {
    let open, come;
    const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; }), drawer = box(page);
    await page.route(url => url.pathname === TYPES, async route => { if (route.request().method() === 'POST') { come(); await held; } await route.fallback(); });
    await other(page, 11).click();
    await page.keyboard.type('500000');
    await drawer.type.selectOption({ label: '+ Thêm loại mới…' });
    await key(page, 'Phí cân lại');
    await arrived;
    assert.deepEqual([await waiting(page), await inputs(page), await focused(drawer.amount)], [['Phí cân lại 500.000'], ['Khác', '', ''], true]);
    await page.keyboard.type('450');
    if (refused) refuse(world);
    open();
    await settled(page);
    await key(page, '000');
    await settled(page);
    const made = world.feeTypes.find(type => type.name === 'Phí cân lại')?.id;
    assert.deepEqual(linesOf(world).slice(2), refused ? [[7, '450000', null]] : [[made, '500000', null], [7, '450000', null]]);
    if (refused) assert.match(await drawer.said(), /Chưa lưu Phí cân lại 500\.000: Máy chủ không nhận số này/);
    else assert.equal(await drawer.said(), '');
  }));
}

test('loại mới không thêm được: tên và số về lại ô, Enter là thử lại', async () => withPage(async ({ page, world }) => {
  const drawer = box(page), name = page.locator('.fee-drawer .fee-add-name');
  await other(page, 11).click();
  await page.keyboard.type('500000');
  await drawer.type.selectOption({ label: '+ Thêm loại mới…' });
  refuse(world);
  await key(page, 'Phí cân lại');
  await settled(page);
  assert.deepEqual([await name.inputValue(), await drawer.amount.inputValue()], ['Phí cân lại', '500000']);
  await drawer.amount.press('Enter');
  await settled(page);
  assert.deepEqual([linesOf(world).slice(2), await drawer.said()], [[[world.feeTypes.at(-1).id, '500000', null]], '']);
}));

test('nhiều chuyến bị từ chối: số về lại ô, các dòng tích còn nguyên; đã tích thêm chuyến thì không điền số', async () => {
  for (const more of [false, true]) await withPage(async ({ page, world }) => {
    const add = await gate(page, ADD), pick = id => page.locator(`tr[data-row="trip-${id}"] .row-pick`).check();
    await pick(12);
    await pick(13);
    await page.locator('.fee-batch').click();
    await key(page, '500000');
    await add.arrived;
    if (more) await page.locator('tr[data-row="trip-11"] .row-pick').evaluate(node => node.click());
    refuse(world);
    add.open();
    await settled(page);
    assert.match(await box(page).said(), /Chưa lưu Khác 500\.000 cho 2 chuyến/);
    assert.deepEqual([await box(page).amount.inputValue(), await page.locator('.row-pick:checked').count()], more ? ['', 3] : ['500000', 2]);
    assert.deepEqual([linesOf(world, 12), linesOf(world, 13)], [[], []]);
  });
});
