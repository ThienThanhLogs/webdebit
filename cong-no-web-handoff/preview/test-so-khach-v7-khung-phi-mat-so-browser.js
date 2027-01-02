/* Trình duyệt (Playwright): con trỏ và số, chữ vừa gõ ở Sổ khách khi máy chủ trả lời chậm hay có người khác đứng trên ô
 * (thẻ v338, v346, v360; SUA-LOI-01). Máy chủ giả trả lời khi test cho phép, vì trả lời ngay thì các lỗi này không hiện ra.
 * Ca có hai vòng thì vòng đầu là đối chứng: cùng thao tác, bỏ điều gây lỗi, phải xanh.
 * Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled, focused } = require('./so-khach-v7-browser-world');

// NHAP-LIEU-01: câu ở góc của một khoản, trang mới nói "ô của chuyến (số)" như mọi ô khác.
const cornerOne = (amount, id) => `Khác của DEMU00000${id} (${amount} đ)`;
// Quyết định 12: người khác đổi chỗ khác thì khoản vẫn ghi; đổi đúng loại phí của chính chuyến đó thì mới dừng.
const sameFee = (world, ...ids) => {
  for (const id of ids) world.trips.find(trip => trip.id === id).fee_lines.push({ id: 990 + id, fee_type_id: 7, amount_vnd: '111000', note: null });
  world.version += 1;
};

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

// Lần sửa số đợi sau lần đổi loại của chính khoản đó: đổi loại xong khoản mang mã mới, lần sửa đi như số gõ vào đúng khoản mới (ý định của lõi, kèm số
// người gõ thấy ở đó), không còn là lệnh ghi thẳng.
for (const [name, target, first] of [['chuyến', 'trip:11', 501], ['dòng sổ gốc', 'legacy:22', 521]]) {
  test(`đổi loại một khoản rồi sửa số khi chưa xong (${name}): lần sửa gửi cho khoản mới, kèm số đã thấy`, async () => withPage(async ({ page, world }) => {
    const replace = await gate(page, REPLACE), drawer = box(page);
    await page.locator(`td.fee-other[data-fee-target="${target}"]`).click();
    await page.locator('.fee-drawer .fee-line-type').first().selectOption({ label: 'Bảo hiểm' === await page.locator('.fee-drawer .fee-line-type option:checked').first().innerText() ? 'Ghép' : 'Bảo hiểm' });
    await replace.arrived;
    await drawer.lines.first().click();
    const old = (await drawer.line.inputValue()).replace(/\D/g, '');
    await key(page, '350000');
    replace.open();
    await settled(page);
    const [typed, amount] = body(world, 'trips/fees/replace');
    assert.deepEqual([typed.fee_line_id, typed.saw], [first, undefined]);
    assert.notEqual(amount.fee_line_id, first, 'khoản mới mang mã mới');
    assert.deepEqual([amount.amount_vnd, amount.fee_type_id, amount.saw?.state, amount.saw?.vnd], ['350000', typed.fee_type_id, 'value', old]);
    assert.equal(await drawer.said(), '');
    assert.equal(await drawer.lines.first().innerText(), '350.000');
  }));
}

// Ô giá đang mở thì bảng chưa vẽ sổ mới, lõi chưa có khoản mang mã mới: số đã thấy đi kèm từ khung.
test('đổi loại rồi sửa số, đóng khung và đang gõ ở ô giá khi tới lượt: khoản mới vẫn nhận số, chữ ở ô giá còn nguyên', async () => withPage(async ({ page, world }) => {
  const replace = await gate(page, REPLACE), drawer = box(page);
  await other(page, 11).click();
  await page.locator('.fee-drawer .fee-line-type').first().selectOption({ label: 'Bảo hiểm' });
  await replace.arrived;
  await drawer.lines.first().click();
  await key(page, '350000');
  await page.locator('.fee-drawer .fee-close').click();
  await price(page, 12).click();
  await page.keyboard.type('4300');
  replace.open();
  await settled(page);
  const amount = body(world, 'trips/fees/replace')[1];
  assert.deepEqual([amount?.amount_vnd, amount?.saw?.vnd, lineOf(world, 4)?.amount_vnd], ['350000', '300000', '350000']);
  await key(page, '0000');
  await settled(page);
  assert.deepEqual(prices(world), [[12, '43000000']]);
}));

test('đổi loại bị từ chối mà có lần sửa số đợi sau: lần sửa vào khoản cũ, như trước', async () => withPage(async ({ page, world }) => {
  const replace = await gate(page, REPLACE), drawer = box(page);
  await other(page, 11).click();
  await page.locator('.fee-drawer .fee-line-type').first().selectOption({ label: 'Bảo hiểm' });
  await replace.arrived;
  await drawer.lines.first().click();
  await key(page, '350000');
  world.failNext = { error: 'FEE_TYPE_INACTIVE', message: 'Loại phí này đã ngừng dùng.' };
  replace.open();
  await settled(page);
  const [, amount] = body(world, 'trips/fees/replace');
  assert.deepEqual([amount.fee_line_id, amount.amount_vnd, amount.fee_type_id, amount.saw?.vnd], [501, '350000', 2, '300000']);
  assert.deepEqual([lineOf(world, 2).amount_vnd, world.trips[0].fee_lines.length], ['350000', 2]);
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
// Lượt thứ hai tới `path` (lượt Thử lại) đứng lại tới khi open().
async function holdSecond(page, path) {
  let open, come, count = 0;
  const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; });
  await page.route(url => url.pathname === path, async route => { if (++count === 2) { come(); await held; } await route.fallback(); });
  return { open, arrived };
}
const queued = page => page.locator('.fee-drawer .fee-lines tbody .fee-wait');
const bookSays = page => page.locator('.book-status').innerText();
const leaving = page => page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; });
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

  // Khoản chưa rõ của lõi không chặn khoản sau: khoản sau vào hàng ngay lúc Enter, đứng sau nó, và ghi đúng một lần sau Thử lại.
  test(`mất mạng, gõ số khác trong lúc chưa rõ: số đó thành dòng "chưa lưu", chưa gửi; ${name} xong thì mỗi khoản đúng một lần`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, ADD);
    await other(page, 12).click();
    await key(page, '500000');
    await settled(page);
    await key(page, '450000');
    await settled(page);
    assert.equal(await box(page).said(), '');
    assert.equal(await box(page).amount.inputValue(), '', 'số đã nhận thì rời ô nhập');
    assert.deepEqual(await waiting(page), ['Khác 500.000', 'Khác 450.000']);
    assert.equal(await queued(page).innerText(), 'chưa lưu');
    assert.equal(net.keys.length, 1, 'chưa rõ thì không gửi lệnh thứ hai');
    await retry(page);
    await settled(page);
    assert.equal(await box(page).all.isVisible(), true, 'khung còn mở');
    assert.equal(await box(page).said(), '');
    assert.deepEqual([feesOf(world, 12, '500000'), feesOf(world, 12, '450000'), net.keys.length, net.distinct(), await waiting(page)], [1, 1, 3, 2, []]);
  }));

  test(`mất mạng, gõ số khác lúc Thử lại đang chạy: nhận ngay, ${name} xong thì mỗi khoản đúng một lần`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, ADD);
    const again = await holdSecond(page, ADD);
    await other(page, 12).click();
    await key(page, '500000');
    await settled(page);
    await retry(page);
    await again.arrived;
    await box(page).amount.click();
    await key(page, '450000');
    assert.equal(await box(page).said(), '');
    assert.equal(await box(page).amount.inputValue(), '');
    again.open();
    await settled(page);
    assert.deepEqual([feesOf(world, 12, '500000'), feesOf(world, 12, '450000'), net.distinct(), await waiting(page)], [1, 1, 2, []]);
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

  test(`mất mạng, đang sửa số thì sửa tiếp đúng khoản đó: nhận ngay, dòng ghi "chưa lưu"; ${name} xong thì ghi số sau cùng`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, REPLACE);
    await other(page, 11).click();
    await box(page).lines.first().click();
    await key(page, '350000');
    await settled(page);
    await box(page).lines.first().click();
    await key(page, '360000');
    await settled(page);
    assert.equal(await box(page).line.count(), 0, 'ô sửa đóng ngay lúc Enter');
    assert.equal(await box(page).said(), '');
    assert.match((await shownLines(page))[0], /360\.000/);
    assert.equal(await queued(page).innerText(), 'chưa lưu');
    assert.equal(net.keys.length, 1, 'chưa rõ thì không gửi lệnh thứ hai');
    await retry(page);
    await settled(page);
    assert.equal(await box(page).said(), '');
    assert.deepEqual([lineOf(world, 2).amount_vnd, net.keys.length, net.distinct(), await queued(page).count()], ['360000', 3, 2, 0]);
  }));

  test(`mất mạng, đóng khung khi khoản sau còn đợi: câu ở góc nêu nó, rời trang bị hỏi, ${name === retries[0][0] ? 'Thử lại ở đầu sổ' : name} xong thì đủ khoản`, async () => {
    for (const edit of [false, true]) await withPage(async ({ page, world }) => {
      const net = await lose(page, edit ? REPLACE : ADD);
      await other(page, edit ? 11 : 12).click();
      if (edit) await box(page).lines.first().click();
      await key(page, edit ? '350000' : '500000');
      await settled(page);
      if (edit) await box(page).lines.first().click();
      await key(page, edit ? '360000' : '450000');
      await settled(page);
      await page.keyboard.press('Escape');
      assert.equal(await box(page).all.isHidden(), true);
      assert.match(await bookSays(page), edit ? /360\.000/ : /450\.000/, 'đầu sổ nêu khoản còn đợi');
      assert.equal(await leaving(page), true, 'rời trang phải hỏi');
      await page.locator('.retry-command').click();
      await settled(page);
      assert.doesNotMatch(`${await bookSays(page)} ${await cornerSays(page)}`, edit ? /360\.000/ : /450\.000/);
      assert.deepEqual(edit ? [lineOf(world, 2).amount_vnd] : [feesOf(world, 12, '500000'), feesOf(world, 12, '450000')], edit ? ['360000'] : [1, 1]);
      assert.equal(net.distinct(), 2);
    });
  });

  test(`mất mạng, khoản chưa rõ hóa ra bị từ chối: ${name} xong thì nêu khoản đó, khoản sau vẫn ghi đúng một lần`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, ADD, { saved: false });
    await other(page, 12).click();
    await key(page, '500000');
    await settled(page);
    await key(page, '450000');
    await settled(page);
    refuse(world);
    await retry(page);
    await settled(page);
    assert.match(await box(page).said(), /Chưa lưu Khác 500\.000.*Máy chủ không nhận số này/s);
    assert.doesNotMatch(await box(page).said(), /450\.000/);
    assert.deepEqual([feesOf(world, 12, '500000'), feesOf(world, 12, '450000'), net.distinct()], [0, 1, 2]);
  }));

  test(`mất mạng, đổi loại một khoản hay thêm cho nhiều chuyến lúc khoản trước chưa rõ: không ghi, không mất số; ${name} xong thì làm lại được`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page, ADD);
    await other(page, 12).click();
    await key(page, '500000');
    await settled(page);
    await page.keyboard.press('Escape');
    for (const id of [11, 13]) await page.locator(`tr[data-row="trip-${id}"] .row-pick`).check();
    await page.locator('.fee-batch').click();
    await key(page, '123000');
    await settled(page);
    assert.match(await box(page).all.innerText(), /Chưa lưu Khác 123\.000/);
    assert.equal(await box(page).amount.inputValue(), '123000', 'số về lại ô');
    assert.equal(net.keys.length, 1);
    await retry(page).catch(() => page.locator('.retry-command').click());
    await settled(page);
    await box(page).amount.press('Enter');
    await settled(page);
    assert.deepEqual([feesOf(world, 12, '500000'), feesOf(world, 11, '123000'), feesOf(world, 13, '123000')], [1, 1, 1]);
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
  assert.match(await page.locator('.cn-toast .live-notice').innerText(), /Chưa lưu Khác của DEMU0000011 \(500\.000 đ\)/);
  assert.deepEqual([await box(page).said(), await box(page).amount.inputValue()], ['', '']);
  await page.keyboard.press('Escape');
  await other(page, 11).click();
  assert.match(await box(page).said(), /Chưa lưu Khác 500\.000/);
}));

test('sổ vừa bị người khác đổi: đổi đúng ô đó thì khoản đang lưu và khoản đợi sau nó đều không ghi và được nêu; đổi chỗ khác thì vẫn ghi', async () => {
  for (const same of [false, true]) await withPage(async ({ page, world }) => {
    const add = await gate(page, ADD);
    await other(page, 11).click();
    await key(page, '500000');
    await add.arrived;
    await key(page, '450000');
    if (same) sameFee(world, 11); else world.version += 1;
    add.open();
    await settled(page);
    assert.deepEqual(await waiting(page), []);
    if (!same) { assert.deepEqual([linesOf(world).slice(2), await box(page).said()], [[[7, '500000', null], [7, '450000', null]], '']); return; }
    assert.deepEqual(linesOf(world).slice(2), [[7, '111000', null]]);
    assert.match(await box(page).said(), /Khác 500\.000.*Khác 450\.000/s);
  });
});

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

// ---- Câu hỏi "Thành tiền sẽ đổi" (review PR 1164 lần hai): hỏi ngay lúc Enter, tới lượt gửi thì không mở gì, không lấy con trỏ ----
// Dòng sổ gốc 22: giá 90 triệu + phí 3 triệu nhưng Thành tiền 95 triệu, nên lệnh phí đầu tiên tính lại Thành tiền.
const differ = world => { world.legacy[1].current.counted_vnd = '95000000'; world.legacy[1].fee_lines[0].id = 522; };
const oldRow = page => page.locator('td.fee-other[data-fee-target="legacy:22"]');
const question = page => page.locator('.fee-confirm');
const legacyOf = world => ({ fees: world.legacy[1].fee_lines.map(line => line.amount_vnd), counted: world.legacy[1].current.counted_vnd });
const UNTOUCHED = { fees: ['3000000'], counted: '95000000' };
const yes = async page => { await question(page).locator('.fee-yes').click({ timeout: 3000 }); };
const infoCell = (page, id, field) => page.locator(`tr[data-row="trip-${id}"] [data-field="${field}"]`);
// Khoản 500.000 của chuyến 11 đang gửi, khoản 200.000 của dòng sổ gốc đã đồng ý và đợi sau nó.
async function queueOld(page, held, text = '200000') {
  await other(page, 11).click();
  await key(page, '500000');
  await held.arrived;
  await page.keyboard.press('Escape');
  await oldRow(page).click();
  await key(page, text);
  await yes(page);
}
// Giữ câu trả lời của lệnh đầu; người khác đổi sổ ngay sau khi máy chủ nhận lệnh đó, trước lượt đọc lại.
async function hold(page, path, change) {
  let open, come, count = 0;
  const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; });
  await page.route(url => url.pathname === path, async route => {
    if (count++) return route.fallback();
    come();
    await held;
    const response = await route.fetch();
    change();
    await route.fulfill({ response });
  });
  return { open, arrived };
}

test('khoản đợi trên dòng sổ gốc: hỏi ngay lúc Enter; người gõ sang ô khác thì câu trả lời không mở gì, không lấy con trỏ', async () => {
  const cells = [['Đơn giá', page => price(page, 12), '4100000', '0'], ['phí Neo', page => neo(page, 12), '30', '0000'],
    ['nơi đi', page => infoCell(page, 12, 'origin'), 'Cảng', ' mới']];
  for (const [name, cell, first, rest] of cells) await withPage(async ({ page, world }) => {
    const add = await gate(page, ADD);
    await queueOld(page, add);
    await page.keyboard.press('Escape');
    await cell(page).click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type(first);
    add.open();
    await settled(page);
    assert.equal(await question(page).isVisible(), false, `${name}: không câu hỏi nào mở ra lúc đang gõ`);
    await page.keyboard.type(rest);
    await page.keyboard.press('Enter');
    await settled(page);
    // Ô có thể đóng kèm câu "Chưa lưu" (PR 1165 sửa), nhưng không được lưu một phần chữ đã gõ.
    const trip = world.trips[1], neoLine = trip.fee_lines.map(line => line.amount_vnd);
    assert.ok(['50000000', '41000000'].includes(trip.unit_price_vnd) && ['', '300000'].includes(neoLine.join()) && ['Nơi A', 'Cảng mới'].includes(trip.origin),
      `${name}: ${JSON.stringify([trip.unit_price_vnd, neoLine, trip.origin])}`);
    assert.deepEqual(legacyOf(world), { fees: ['3000000', '200000'], counted: '93200000' });
  }, differ);
});

test('khoản đợi trên dòng sổ gốc: đang gõ khoản của chuyến khác thì cả hai khoản đủ số', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD);
  await queueOld(page, add);
  await page.keyboard.press('Escape');
  await other(page, 12).click();
  await page.keyboard.type('30');
  add.open();
  await settled(page);
  await key(page, '0000');
  await settled(page);
  assert.deepEqual([linesOf(world, 12), legacyOf(world).fees], [[[7, '300000', null]], ['3000000', '200000']]);
}, differ));

test('khoản đợi trên dòng sổ gốc không thay câu hỏi xóa đang mở; Esc lúc đó không làm mất khoản', async () => {
  for (const button of ['.fee-yes', 'Escape']) await withPage(async ({ page, world }) => {
    const add = await gate(page, ADD);
    await queueOld(page, add);
    await page.keyboard.press('Escape');
    await neo(page, 12).focus();
    await page.keyboard.press('Delete');
    await question(page).locator('h2').waitFor();
    add.open();
    await settled(page);
    assert.equal(await question(page).locator('h2').innerText(), 'Xóa 1 khoản phụ phí?');
    if (button === 'Escape') await page.keyboard.press('Escape'); else await question(page).locator(button).click();
    await settled(page);
    assert.deepEqual([linesOf(world, 12).length, legacyOf(world).fees], [button === 'Escape' ? 1 : 0, ['3000000', '200000']]);
  }, world => { differ(world); Object.assign(world.trips[1], { other_fee_vnd: '250000', amount_vnd: '50250000', fee_lines: [{ id: 801, fee_type_id: 1, amount_vnd: '250000', note: null }] }); });
});

test('câu hỏi Thành tiền tính cả giá vừa gõ còn đang lưu của dòng đó', async () => withPage(async ({ page, world }) => {
  const edit = await gate(page, '/api/v7/legacy/edit'), unit = page.locator('tr[data-row="legacy-22"] [data-field="unit_price_vnd"]');
  await unit.focus();
  await key(page, '91000000');
  await edit.arrived;
  await oldRow(page).click();
  await key(page, '200000');
  await question(page).locator('.fee-yes').waitFor({ timeout: 3000 });
  assert.match(await question(page).innerText(), /95\.000\.000 → 94\.200\.000 \(−800\.000\)/);
  await yes(page);
  edit.open();
  await settled(page);
  assert.deepEqual([legacyOf(world), await question(page).isVisible()], [{ fees: ['3000000', '200000'], counted: '94200000' }, false]);
}, differ));

test('hai khoản liền trên dòng sổ gốc: hỏi một lần ở khoản đầu; khoản đầu bị từ chối thì khoản hai không tự tính lại Thành tiền', async () => {
  for (const refused of [false, true]) await withPage(async ({ page, world }) => {
    const add = await gate(page, ADD);
    await oldRow(page).click();
    await key(page, '500000');
    await yes(page);
    await add.arrived;
    await key(page, '200000');
    assert.deepEqual([await waiting(page), await question(page).isVisible()], [['Khác 500.000', 'Khác 200.000'], false]);
    if (refused) refuse(world);
    add.open();
    await settled(page);
    if (!refused) { assert.deepEqual([legacyOf(world), await box(page).said()], [{ fees: ['3000000', '500000', '200000'], counted: '93700000' }, '']); return; }
    assert.deepEqual([legacyOf(world), added(world), await question(page).isVisible()], [UNTOUCHED, ['500000'], false]);
    assert.match(await box(page).said(), /Khác 500\.000: Máy chủ không nhận số này.*Khác 200\.000: Thành tiền của OLDU0000002 đã khác lúc nhập/s);
    // Gõ lại thì hỏi lại, với số đang có trong sổ.
    await key(page, '200000');
    await question(page).locator('.fee-yes').waitFor({ timeout: 3000 });
    assert.match(await question(page).innerText(), /95\.000\.000 → 93\.200\.000/);
    await yes(page);
    await settled(page);
    assert.deepEqual(legacyOf(world), { fees: ['3000000', '200000'], counted: '93200000' });
  }, differ);
});

// Người khác đổi sổ sau khi mình đã đồng ý với một Thành tiền.
const RIVALS = [['đúng dòng đó', world => { Object.assign(world.legacy[1].current, { unit_price_vnd: '80000000', counted_vnd: '83000000' }); world.version += 1; }, true],
  ['dòng khác', world => { Object.assign(world.trips[2], { unit_price_vnd: '61000000', amount_vnd: '61000000' }); world.version += 1; }, false]];
for (const [name, rival, stops] of RIVALS) {
  test(`người khác vừa đổi ${name} lúc khoản còn đợi: ${stops ? 'không ghi, câu báo nêu khoản và lý do, số về lại ô' : 'khoản vẫn ghi'}`, async () => withPage(async ({ page, world }) => {
    const add = await hold(page, ADD, () => rival(world));
    await queueOld(page, add);
    add.open();
    await settled(page);
    assert.equal(await question(page).isVisible(), false);
    if (!stops) { assert.deepEqual(legacyOf(world), { fees: ['3000000', '200000'], counted: '93200000' }); return; }
    assert.deepEqual([legacyOf(world), await box(page).amount.inputValue()], [{ fees: ['3000000'], counted: '83000000' }, '200000']);
    assert.match(await box(page).said(), /Chưa lưu Khác 200\.000: Thành tiền của OLDU0000002 đã khác lúc nhập/);
  }, differ));

  test(`sửa số một khoản của dòng sổ gốc: hỏi ngay lúc Enter; người khác vừa đổi ${name} thì ${stops ? 'không ghi' : 'vẫn ghi'}`, async () => withPage(async ({ page, world }) => {
    const add = await hold(page, ADD, () => rival(world));
    await other(page, 11).click();
    await key(page, '500000');
    await add.arrived;
    await page.keyboard.press('Escape');
    await oldRow(page).click();
    await box(page).lines.first().click();
    await key(page, '2000000');
    await question(page).locator('.fee-yes').waitFor({ timeout: 3000 });
    assert.match(await question(page).innerText(), /95\.000\.000 → 92\.000\.000/);
    await yes(page);
    add.open();
    await settled(page);
    assert.deepEqual([legacyOf(world), await question(page).isVisible()], [stops ? { fees: ['3000000'], counted: '83000000' } : { fees: ['2000000'], counted: '92000000' }, false]);
    if (stops) assert.match(await box(page).said(), /Chưa lưu Phụ phí ban đầu 2\.000\.000: Thành tiền của OLDU0000002 đã khác lúc nhập/);
  }, differ));

  test(`thêm cho nhiều chuyến có dòng sổ gốc: hỏi ngay lúc Enter; người khác vừa đổi ${name} thì ${stops ? 'không chuyến nào ghi' : 'mọi chuyến ghi một lần'}`, async () => withPage(async ({ page, world }) => {
    const add = await hold(page, ADD, () => rival(world));
    await other(page, 11).click();
    await key(page, '500000');
    await add.arrived;
    await page.keyboard.press('Escape');
    for (const target of ['trip:12', 'legacy:22']) await page.locator(`.row-pick[data-row-target="${target}"]`).check();
    await page.locator('.fee-batch').click();
    await key(page, '200000');
    await yes(page);
    assert.deepEqual(await waiting(page), ['Khác 200.000']);
    add.open();
    await settled(page);
    assert.deepEqual([linesOf(world, 12).length, legacyOf(world).fees.length, await question(page).isVisible()], stops ? [0, 1, false] : [1, 2, false]);
    if (stops) assert.match(await box(page).said(), /Chưa lưu Khác 200\.000 cho 2 chuyến: Thành tiền của OLDU0000002/);
  }, differ));

  test(`loại mới trên dòng sổ gốc: hỏi trước khi thêm loại; người khác vừa đổi ${name} thì ${stops ? 'không ghi' : 'ghi đúng loại mới'}`, async () => withPage(async ({ page, world }) => {
    const add = await hold(page, ADD, () => rival(world));
    await other(page, 11).click();
    await key(page, '500000');
    await add.arrived;
    await page.keyboard.press('Escape');
    await oldRow(page).click();
    await page.keyboard.type('200000');
    await box(page).type.selectOption({ label: '+ Thêm loại mới…' });
    await key(page, 'Phí cân lại');
    await yes(page);
    assert.equal(world.feeTypes.some(type => type.name === 'Phí cân lại'), false, 'chưa tới lượt thì chưa thêm loại');
    add.open();
    await settled(page);
    assert.deepEqual([legacyOf(world).fees, await question(page).isVisible()], [stops ? ['3000000'] : ['3000000', '200000'], false]);
    if (stops) assert.match(await box(page).said(), /Chưa lưu Phí cân lại 200\.000: Thành tiền của OLDU0000002/);
    else assert.equal(world.legacy[1].fee_lines[1].fee_type_id, world.feeTypes.at(-1).id);
  }, differ));
}

test('sửa số một khoản của dòng sổ gốc rồi bấm Thôi: không ghi, số vừa gõ còn trong ô', async () => withPage(async ({ page, world }) => {
  await oldRow(page).click();
  await box(page).lines.first().click();
  await key(page, '2000000');
  await question(page).locator('.fee-no').click({ timeout: 3000 });
  await settled(page);
  assert.deepEqual([legacyOf(world), await box(page).line.inputValue(), await focused(box(page).line)], [UNTOUCHED, '2000000', true]);
}, differ));

// ---- Bốn lỗi nhỏ của lượt review thứ hai ----
for (const [name, retry] of retries) {
  test(`mất mạng rồi bấm ${name}: gõ khoản kế tiếp được ngay; đã sang ô khác thì con trỏ ở yên đó`, async () => {
    for (const away of [false, true]) await withPage(async ({ page, world }) => {
      await lose(page, ADD);
      await other(page, 12).click();
      await key(page, '500000');
      await settled(page);
      let open;
      const held = new Promise(done => { open = done; });
      await page.route(url => url.pathname === ADD, async route => { await held; await route.fallback(); });
      await retry(page);
      if (away) await box(page).note.click();
      open();
      await settled(page);
      assert.deepEqual([await focused(box(page).amount), await focused(box(page).note)], [!away, away]);
      if (away) return;
      await key(page, '450000');
      await settled(page);
      assert.deepEqual(linesOf(world, 12), [[7, '500000', null], [7, '450000', null]]);
    });
  });
}

// Gõ tiếng Việt có dấu: bộ gõ giữ chữ chưa xong trong ô (composition). Dựng lại ô giữa lúc đó thì "xếp" thành "xexếp".
async function ime(page) {
  const session = await page.context().newCDPSession(page);
  return { half: text => session.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }),
    done: text => session.send('Input.insertText', { text }) };
}
const SPOTS = [['ghi chú khoản mới', async drawer => { await drawer.note.click(); return drawer.note; }],
  ['tên loại mới', async (drawer, page) => { await drawer.type.selectOption({ label: '+ Thêm loại mới…' }); return page.locator('.fee-drawer .fee-add-name'); }],
  ['ghi chú khoản có sẵn', async drawer => { await drawer.notes.first().click(); return drawer.notes.first(); }]];
for (const [name, go] of SPOTS) {
  test(`đang bỏ dấu ở ô ${name} mà máy chủ trả lời: chữ không bị nhân đôi, ô vẫn là chính nó`, async () => {
    for (const refused of [false, true]) await withPage(async ({ page, world }) => {
      const add = await gate(page, ADD);
      await other(page, 11).click();
      await key(page, '500000');
      await add.arrived;
      const field = await go(box(page), page), typing = await ime(page);
      await page.keyboard.type('bốc ');
      await typing.half('xe');
      await field.evaluate(node => { node.sameNode = 'cũ'; });
      if (refused) refuse(world);
      add.open();
      await settled(page);
      await typing.done('xếp');
      await page.keyboard.type(' hàng');
      assert.deepEqual([await field.inputValue(), await field.evaluate(node => node.sameNode), await focused(field)], ['bốc xếp hàng', 'cũ', true]);
    });
  });
}

test('ghi chú đang bỏ dấu của một khoản vừa đổi số: khoản có mã mới, chữ còn nguyên và được lưu vào khoản đó', async () => withPage(async ({ page, world }) => {
  const replace = await gate(page, REPLACE), drawer = box(page);
  await other(page, 11).click();
  await drawer.lines.first().click();
  await key(page, '350000');
  await replace.arrived;
  await drawer.notes.first().click();
  const typing = await ime(page);
  await typing.half('xe');
  replace.open();
  await settled(page);
  await typing.done('xếp');
  await page.keyboard.press('Tab');
  await settled(page);
  assert.deepEqual(linesOf(world).find(([type]) => type === 2), [2, '350000', 'xếp']);
}));

test('ô giá không lưu được lúc hai khoản của chuyến khác đang đợi: không chặn, cả hai khoản vẫn ghi', async () => {
  for (const rival of [false, true]) await withPage(async ({ page, world }) => {
    const slow = await gate(page, '/api/v7/trips/price');
    await price(page, 12).focus();
    await key(page, '44000000');
    await slow.arrived;
    await other(page, 11).click();
    await key(page, '500000');
    await key(page, '450000');
    if (rival) { Object.assign(world.trips[1], { unit_price_vnd: '61000000', amount_vnd: '61000000' }); world.version += 1; } else refuse(world);
    slow.open();
    await settled(page);
    // Quyết định 12: giá chuyến 12 không lưu được không chặn hai khoản của chuyến 11.
    assert.deepEqual([linesOf(world).length, added(world), await waiting(page), world.trips[1].unit_price_vnd], [4, ['500000', '450000'], [], rival ? '61000000' : '50000000']);
    assert.deepEqual([await box(page).said(), await box(page).amount.inputValue()], ['', '']);
  });
});

test('gõ lại đúng số cũ của ô phí mà người khác vừa đổi ô đó: nói chưa lưu, không ghi đè', async () => withPage(async ({ page, world }) => {
  const slow = await hold(page, '/api/v7/trips/price', () => { Object.assign(world.trips[2], { other_fee_vnd: '900000', amount_vnd: '50900000', fee_lines: [{ id: 950, fee_type_id: 1, amount_vnd: '900000', note: null }] }); world.version += 1; });
  await price(page, 12).focus();
  await key(page, '43000000');
  await slow.arrived;
  await neo(page, 13).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('250');
  slow.open();
  await settled(page);
  await key(page, '000');
  await settled(page);
  assert.deepEqual([linesOf(world, 13), body(world, 'trips/fees/set')], [[[1, '900000', null]], []]);
  assert.match(await page.locator('.cn-toast .live-notice').innerText(), /Chưa lưu Neo 250\.000 của DEMU0000013.*900\.000/);
}, world => { Object.assign(world.trips[2], { other_fee_vnd: '250000', amount_vnd: '50250000', fee_lines: [{ id: 901, fee_type_id: 1, amount_vnd: '250000', note: null }] }); }));

// Câu hỏi đang mở mà lệnh trước vừa có kết quả và người khác vừa đổi đúng dòng đó: bấm Ghi là đồng ý với số không còn đúng.
const neoOld = page => page.locator('tr[data-row="legacy-22"] td.fee.own[data-fee-type="1"]');
const ASKS = [['xóa khoản bằng thùng rác', async page => { await oldRow(page).click(); await page.locator('.fee-drawer .fee-del').first().click(); }, /Chưa lưu lệnh xóa .*3\.000\.000: Thành tiền của OLDU0000002 đã khác/],
  ['xóa khoản bằng phím Delete', async page => { await oldRow(page).focus(); await page.keyboard.press('Delete'); }, /Chưa lưu lệnh xóa .*: Thành tiền của OLDU0000002 đã khác/]];
for (const [name, ask, said] of ASKS) {
  test(`${name} của dòng sổ gốc: người khác vừa đổi dòng đó lúc câu hỏi đang mở thì bấm Ghi không ghi gì`, async () => {
    for (const [, rival, stops] of RIVALS) await withPage(async ({ page, world }) => {
      const edit = await hold(page, '/api/v7/trips/price', () => rival(world));
      await price(page, 12).focus();
      await key(page, '44000000');
      await edit.arrived;
      await ask(page);
      await question(page).locator('.fee-yes').waitFor({ timeout: 3000 });
      edit.open();
      await settled(page);
      await yes(page);
      await settled(page);
      const after = legacyOf(world);
      if (!stops) { assert.notDeepEqual(after, UNTOUCHED, 'dòng khác đổi thì vẫn ghi'); return; }
      assert.deepEqual(after, { fees: ['3000000'], counted: '83000000' });
      assert.match(await page.locator('.cn-toast .live-notice').innerText(), said);
    }, differ);
  });
}

// PHI-ROI-O-01 (3): ô cột phí hỏi tại ô chứ không hiện hộp; cùng hai mốc người khác chen vào: trước lúc đồng ý, và sau khi đồng ý mà lệnh còn đợi trong hàng.
for (const agreed of [false, true]) test(`ô phí Neo của dòng sổ gốc, người khác vừa đổi dòng đó ${agreed ? 'sau khi bấm Đồng ý, lệnh còn đợi: đổi đúng dòng đó thì không ghi và nêu số, đổi dòng khác thì vẫn ghi' : 'lúc câu hỏi đang mở: câu hỏi theo số mới, chưa ghi gì'}`, async () => {
  for (const [, rival, stops] of RIVALS) await withPage(async ({ page, world }) => {
    const edit = await hold(page, '/api/v7/trips/price', () => rival(world)), asked = page.locator('.price-ask');
    await price(page, 12).focus();
    await key(page, '44000000');
    await edit.arrived;
    await neoOld(page).click();
    await key(page, '200000');
    await neoOld(page).focus();
    assert.match(await asked.innerText(), /Thành tiền 95\.000\.000 → 93\.200\.000\?/);
    if (agreed) await asked.getByRole('button', { name: 'Đồng ý' }).click();
    edit.open();
    await settled(page);
    const moved = { fees: ['3000000'], counted: '83000000' };
    if (!agreed) {
      assert.deepEqual(legacyOf(world), stops ? moved : UNTOUCHED);
      assert.match(await asked.innerText(), stops ? /Thành tiền 83\.000\.000 → 83\.200\.000\?/ : /Thành tiền 95\.000\.000 → 93\.200\.000\?/);
    } else if (!stops) {   // quyết định 12: dòng khác đổi thì khoản đã đồng ý vẫn ghi
      assert.deepEqual([legacyOf(world), await cornerSays(page)], [{ fees: ['3000000', '200000'], counted: '93200000' }, '']);
    } else {
      // Sổ đã là bản khác thì hàng đợi trả lại mọi lệnh gửi theo bản cũ (HANG-DOI-GIU-SO-01), kể cả khi dòng đổi là dòng khác: số được nêu lại.
      assert.deepEqual(legacyOf(world), stops ? moved : UNTOUCHED);
      assert.match(await page.locator('.cn-toast .live-notice').innerText(), /Neo của OLDU0000002 \(200\.000 đ\)/);
    }
  }, differ);
});

test('thêm cho nhiều chuyến mất mạng rồi bấm Thử lại ở đầu sổ: con trỏ về ô Số tiền', async () => withPage(async ({ page }) => {
  await lose(page, ADD);
  for (const target of ['trip:12', 'trip:13']) await page.locator(`.row-pick[data-row-target="${target}"]`).check();
  await page.locator('.fee-batch').click();
  await key(page, '200000');
  await settled(page);
  await page.route(url => url.pathname === ADD, route => route.abort(), { times: 1 });
  await page.locator('.retry-command').first().click();
  assert.equal(await focused(box(page).amount), true);
}));

// Trang chậm: nút của câu hỏi nhận con trỏ trễ (setTimeout 0 kéo dài ra). Phím bấm trong lúc đó thuộc câu hỏi, không thuộc khung nằm dưới.
const slowFocus = page => page.evaluate(() => { const real = window.setTimeout; window.setTimeout = (run, wait, ...rest) => real(run, wait || 500, ...rest); });
const openOld = async page => { await oldRow(page).click(); };
// [tên, mở và Enter, ô phải còn số vừa gõ (null: chỗ không có khung), số đó, nút của câu hỏi]
const QUICK = [['khoản mới', async page => { await openOld(page); await slowFocus(page); await key(page, '200000'); }, page => box(page).amount, '200000'],
  ['sửa số một khoản', async page => { await openOld(page); await box(page).lines.first().click(); await slowFocus(page); await key(page, '2000000'); }, page => box(page).line, '2000000'],
  ['nhiều chuyến', async page => {
    for (const target of ['trip:12', 'legacy:22']) await page.locator(`.row-pick[data-row-target="${target}"]`).check();
    await page.locator('.fee-batch').click(); await slowFocus(page); await key(page, '200000');
  }, page => box(page).amount, '200000'],
  ['thùng rác', async page => { await openOld(page); await slowFocus(page); await page.locator('.fee-drawer .fee-del').first().click(); }, page => box(page).amount, ''],
  ['phím Delete', async page => { await slowFocus(page); await oldRow(page).focus(); await page.keyboard.press('Delete'); }, null]];
for (const [name, go, field, typed] of QUICK) {
  test(`${name}: Esc ngay sau khi câu hỏi hiện là Thôi, khung ở lại, không ghi gì; Enter lặp không trả lời thay`, async () => {
    for (const press of ['Escape', 'Enter']) await withPage(async ({ page, world }) => {
      const problems = [];
      page.on('pageerror', error => problems.push(error.message));
      await go(page);
      assert.equal(await question(page).isVisible(), true);
      assert.equal(await question(page).locator('button:focus').count(), 0, 'nút chưa nhận con trỏ');
      await page.keyboard.press(press);
      if (press === 'Enter') {
        await question(page).locator('button:focus').waitFor({ timeout: 3000 });
        assert.deepEqual(legacyOf(world), UNTOUCHED);
        await yes(page);
        await settled(page);
        assert.notDeepEqual(legacyOf(world), UNTOUCHED, 'bấm Ghi thì có ghi');
      } else {
        await settled(page);
        assert.deepEqual([await question(page).isVisible(), legacyOf(world), await page.locator('.fee-drawer').isVisible()], [false, UNTOUCHED, Boolean(field)]);
        if (field) assert.equal(await field(page).inputValue(), typed);
      }
      assert.deepEqual(problems, []);
    }, differ);
  });
}

test('khung nhiều chuyến đóng mất lúc câu hỏi đang mở: bấm Ghi vẫn ghi đủ các chuyến đã hỏi', async () => withPage(async ({ page, world }) => {
  const picks = ['trip:12', 'legacy:22'].map(target => page.locator(`.row-pick[data-row-target="${target}"]`));
  for (const pick of picks) await pick.check();
  await page.locator('.fee-batch').click();
  await key(page, '200000');
  for (const pick of picks) await pick.evaluate(node => node.click());
  assert.equal(await page.locator('.fee-drawer').isVisible(), false);
  await yes(page);
  await settled(page);
  assert.deepEqual([linesOf(world, 12), legacyOf(world).fees], [[[7, '200000', null]], ['3000000', '200000']]);
}, differ));

// Khung đã đóng thì câu ở góc là chỗ duy nhất nói khoản nào chưa lưu: phải nêu đủ, không chỉ khoản cuối (review PR 1164 lần ba).
const corner = page => page.locator('.cn-toast .live-notice');
const cornerSays = async page => (await corner(page).isVisible() ? (await corner(page).innerText()).trim() : '');
const STALE = 'Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.', NO = 'Máy chủ không nhận số này.';
// Ghi `text` vào khung của chuyến `id` rồi đóng khung.
const addAndClose = async (page, id, ...texts) => { await other(page, id).click(); for (const text of texts) await key(page, text); await page.keyboard.press('Escape'); };
for (const [name, second] of [['cùng một chuyến', 11], ['hai chuyến', 12]]) {
  test(`hai khoản của ${name} bị từ chối cùng lượt lúc khung đã đóng: câu ở góc nêu cả hai, đúng chuyến`, async () => {
    for (const same of [false, true]) await withPage(async ({ page, world }) => {
      const add = await gate(page, ADD);
      await addAndClose(page, 11, ...(second === 11 ? ['123000', '45000'] : ['123000']));
      if (second === 12) await addAndClose(page, 12, '45000');
      await add.arrived;
      if (same) sameFee(world, ...new Set([11, second])); else world.version += 1;
      add.open();
      await settled(page);
      const saved = [feesOf(world, 11, '123000'), feesOf(world, second, '45000')];
      if (!same) {
        assert.deepEqual([await cornerSays(page), saved], ['', [1, 1]]);
        await other(page, 11).click();
        assert.equal(await box(page).said(), '');
        return;
      }
      assert.deepEqual(saved, [0, 0]);
      // Cùng một ô thì khoản sau đứng sau khoản đầu trong hàng của ô, nên có câu riêng; hai chuyến thì hai ô, một lý do chung.
      assert.equal(await cornerSays(page), second === 11
        ? `Chưa lưu ${cornerOne('123.000', 11)}: ${STALE} Chưa lưu ${cornerOne('45.000', 11)}: nhập lại ô đó.`
        : `Chưa lưu ${cornerOne('123.000', 11)}, ${cornerOne('45.000', 12)}: ${STALE}`);
      await other(page, 11).click();
      assert.match(await box(page).said(), /Khác 123\.000/);
    });
  });
}

test('khoản đầu bị từ chối, khoản sau có kết quả riêng lúc khung đã đóng: câu ở góc vẫn nêu khoản đầu', async () => {
  const both = `${cornerOne('123.000', 11)}, ${cornerOne('45.000', 11)}`;
  for (const [also, said] of [[false, `Chưa lưu ${cornerOne('123.000', 11)}: ${NO}`], [true, `Chưa lưu ${both}: ${NO}`]]) await withPage(async ({ page, world }) => {
    const first = await gate(page, ADD);
    await addAndClose(page, 11, '123000', '45000');
    await first.arrived;
    refuse(world);
    let sent = 0;
    await page.route(url => url.pathname === ADD, async route => { sent += 1; if (also) refuse(world); await route.fallback(); });
    first.open();
    await settled(page);
    assert.deepEqual([sent, added(world), linesOf(world).length, await cornerSays(page)], [1, ['123000', '45000'], also ? 2 : 3, said], also ? 'khoản sau cũng bị từ chối' : 'khoản sau lưu được');
  });
});

test('khoản bị từ chối sau đó: câu cũ còn hiện thì nêu cả hai, đã bấm × hay đã xem trong khung thì chỉ nêu khoản mới', async () => {
  for (const seen of ['còn hiện', 'bấm ×', 'mở khung']) await withPage(async ({ page, world }) => {
    for (const [id, text] of [[11, '123000'], [12, '45000']]) {
      refuse(world);
      const add = await gate(page, ADD);
      await addAndClose(page, id, text);
      await add.arrived;
      add.open();
      await settled(page);
      if (id === 11 && seen === 'bấm ×') await page.locator('.cn-toast-close').click();
      if (id === 11 && seen === 'mở khung') {
        await other(page, 11).click();
        await page.locator('.fee-drawer .fee-dismiss').click();
        await page.keyboard.press('Escape');
      }
    }
    const both = `${cornerOne('123.000', 11)}, ${cornerOne('45.000', 12)}`;
    assert.equal(await cornerSays(page), `Chưa lưu ${seen === 'còn hiện' ? both : cornerOne('45.000', 12)}: ${NO}`, seen);
  });
});

// Gõ lại đúng khoản vừa bị từ chối là gửi lại khoản đó, không phải khoản thứ hai: lưu được rồi thì không chỗ nào còn nói "Chưa lưu" (thấy vậy mà
// nhập lại là ghi hai lần).
const batchAndClose = async page => { await page.locator('.fee-batch').click(); await key(page, '123000'); await page.keyboard.press('Escape'); };
const AGAIN = [['một chuyến', async () => {}, page => addAndClose(page, 11, '123000'), cornerOne('123.000', 11), [11], ''],
  ['nhiều chuyến', async page => { for (const id of [12, 13]) await page.locator(`tr[data-row="trip-${id}"] .row-pick`).check(); }, batchAndClose, 'Khác 123.000 cho 2 chuyến', [12, 13], 'Đã thêm Khác 123.000 cho 2 chuyến.']];
for (const [name, pick, enter, fee, ids, done] of AGAIN) {
  test(`${name}: một khoản bị từ chối hai lần lúc khung đã đóng thì nêu một lần; lần ba lưu được thì góc và khung không còn nêu`, async () => withPage(async ({ page, world }) => {
    await pick(page);
    for (const refused of [true, true, false]) {
      const add = await gate(page, ADD);
      await enter(page);
      await add.arrived;
      if (refused) refuse(world);
      add.open();
      await settled(page);
      assert.equal(await cornerSays(page), refused ? `Chưa lưu ${fee}: ${NO}` : done);
    }
    assert.deepEqual(ids.map(id => feesOf(world, id, '123000')), ids.map(() => 1));
    if (name === 'nhiều chuyến') { await pick(page); await page.locator('.fee-batch').click(); } else await other(page, 11).click();
    assert.equal(await box(page).said(), '');
  }));
}

const NAMED = 'Khác 123.000';
const named = async page => [(await cornerSays(page)).split(cornerOne('123.000', 11)).length - 1, await other(page, 11).click().then(() => box(page).said()).then(text => text.split(NAMED).length - 1)];
test('hai khoản giống nhau gõ liền, đều bị từ chối: nêu hai lần; gõ lại một khoản lưu được thì còn nêu một', async () => {
  for (const same of [false, true]) await withPage(async ({ page, world }) => {
    const add = await gate(page, ADD);
    await addAndClose(page, 11, '123000', '123000');
    await add.arrived;
    if (same) sameFee(world, 11); else world.version += 1;
    add.open();
    await settled(page);
    if (!same) { assert.deepEqual([feesOf(world, 11, '123000'), await named(page)], [2, [0, 0]]); return; }
    assert.deepEqual(await named(page), [2, 2]);
    await key(page, '123000');
    await settled(page);
    assert.deepEqual([feesOf(world, 11, '123000'), (await box(page).said()).split(NAMED).length - 1], [1, 1]);
  });
});

test('hai khoản giống nhau gõ liền, khoản đầu bị từ chối, khoản sau lưu được: vẫn nêu khoản đầu', async () => withPage(async ({ page, world }) => {
  const add = await gate(page, ADD);
  await addAndClose(page, 11, '123000', '123000');
  await add.arrived;
  refuse(world);
  add.open();
  await settled(page);
  assert.deepEqual([feesOf(world, 11, '123000'), await named(page)], [1, [1, 1]]);
}));

test('hai khoản giống nhau bị từ chối, gõ lại cả hai khi khoản đầu chưa có trả lời, đều lưu được: không còn nêu khoản nào', async () => withPage(async ({ page, world }) => {
  for (const refused of [true, false]) {
    const add = await gate(page, ADD);
    await addAndClose(page, 11, '123000', '123000');
    await add.arrived;
    if (refused) sameFee(world, 11);
    add.open();
    await settled(page);
    assert.deepEqual([feesOf(world, 11, '123000'), await named(page)], refused ? [0, [2, 2]] : [2, [0, 0]]);
    await page.keyboard.press('Escape');
  }
}));

// Cùng các chuyến mà tích theo thứ tự khác thì vẫn là các chuyến đó.
const pickRow = (page, id) => page.locator(`tr[data-row="trip-${id}"] .row-pick`);
test('nhiều chuyến bị từ chối, tích lại đúng các chuyến đó theo thứ tự khác rồi gõ lại, lưu được: góc và khung không còn nêu', async () => withPage(async ({ page, world }) => {
  for (const ids of [[12, 13], [13, 12]]) {
    const refused = ids[0] === 12;
    if (!refused) await page.locator('.row-bar-clear').click();
    for (const id of ids) await pickRow(page, id).check();
    const add = await gate(page, ADD);
    await batchAndClose(page);
    await add.arrived;
    if (refused) refuse(world);
    add.open();
    await settled(page);
    assert.equal(await cornerSays(page), refused ? `Chưa lưu Khác 123.000 cho 2 chuyến: ${NO}` : 'Đã thêm Khác 123.000 cho 2 chuyến.');
  }
  assert.deepEqual([12, 13].map(id => feesOf(world, id, '123000')), [1, 1]);
  await pickRow(page, 12).check();
  await page.locator('.fee-batch').click();
  assert.equal(await box(page).said(), '');
}));

test('khoản của hai chuyến bị từ chối, cùng số tiền cho hai chuyến khác lưu được: vẫn nêu khoản bị từ chối', async () => withPage(async ({ page, world }) => {
  for (const ids of [[12, 13], [11, 12]]) {
    if (ids[0] === 11) await page.locator('.row-bar-clear').click();
    for (const id of ids) await pickRow(page, id).check();
    const add = await gate(page, ADD);
    await batchAndClose(page);
    await add.arrived;
    if (ids[0] === 12) refuse(world);
    add.open();
    await settled(page);
  }
  assert.deepEqual([11, 12, 13].map(id => feesOf(world, id, '123000')), [1, 1, 0]);
  assert.equal(await cornerSays(page), `Chưa lưu Khác 123.000 cho 2 chuyến: ${NO}`);
}));

test('khoản nhiều chuyến đang lưu mà bỏ tích rồi tích lại một chuyến: bị từ chối thì số về lại ô, lưu được thì khung đóng và hết tích', async () => {
  for (const refused of [true, false]) await withPage(async ({ page, world }) => {
    const add = await gate(page, ADD);
    for (const id of [12, 13]) await pickRow(page, id).check();
    await page.locator('.fee-batch').click();
    await key(page, '123000');
    await add.arrived;
    for (const act of ['uncheck', 'check']) await pickRow(page, 12)[act]();
    if (refused) refuse(world);
    add.open();
    await settled(page);
    assert.deepEqual([await box(page).all.isVisible(), await page.locator('.row-pick:checked').count()], refused ? [true, 2] : [false, 0]);
    if (refused) assert.equal(await box(page).amount.inputValue(), '123000');
  });
});

test('khoản sau còn đang lưu mà câu khác làm câu ở góc tắt, rồi gõ thêm một khoản: xong hết vẫn nêu khoản bị từ chối', async () => withPage(async ({ page, world }) => {
  const second = await gate(page, ADD);
  let open;
  const closed = new Promise(done => { open = done; });
  await page.route(url => url.pathname === ADD, async route => { await closed; refuse(world); await route.continue(); }, { times: 1 });
  await addAndClose(page, 11, '123000', '45000');
  open();
  await second.arrived;
  await corner(page).filter({ hasText: `Chưa lưu ${cornerOne('123.000', 11)}` }).waitFor({ timeout: 3000 });
  await price(page, 12).focus();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Delete');   // phím này có câu báo riêng; lúc đang gửi thì câu nào tới cũng tắt câu ở góc
  // Trang không để câu khác che số chưa lưu: câu "Chưa lưu" đi kèm câu của phím.
  assert.equal(await cornerSays(page), `Phím Delete chỉ xóa khoản phụ phí. Chọn vùng chỉ gồm ô phụ phí. Chưa lưu ${cornerOne('123.000', 11)}: ${NO}`);
  await addAndClose(page, 12, '67000');
  second.open();
  await settled(page);
  // Câu của phím có thể tắt khi lệnh sau lưu xong; số chưa lưu thì không được tắt.
  assert.deepEqual([feesOf(world, 11, '45000'), feesOf(world, 12, '67000'), await cornerSays(page)], [1, 1, `Chưa lưu ${cornerOne('123.000', 11)}: ${NO}`]);
}));
