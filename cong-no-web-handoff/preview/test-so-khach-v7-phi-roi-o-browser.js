/* Trình duyệt (Playwright): gõ số ở ô cột phụ phí rồi rời ô thì số được lưu, như ô Đơn giá (SO-GON-08 (4), specs/nhap-nhanh-01.md bước 1).
 * Trước đó ô này chỉ nghe Enter và Esc: rời ô thì số nằm lại trong ô nhập, sổ vẽ lại hay chuyển trang là mất.
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled } = require('./so-khach-v7-browser-world');
// NHAP-LIEU-01 (12): lệnh xóa đụng số vừa đổi thì dừng ngay tại ô, hiện số của sổ và hai nút.
const heldBy = book => `xóa\nchưa lưu · sổ đang có ${book}\nGhi số của tôi\nGiữ số đang có`;

// Chuyến 11 đang có Bảo hiểm 200.000 kèm ghi chú, chuyến 12 chưa có phí, chuyến 13 ở tháng trước.
const withPage = (run, setup = () => {}) => openPage(run, world => {
  const [first] = world.trips;
  world.feeColumns = [4];
  world.todayMonth = '2026-09-01';   // tháng hiện tại mới hiện đủ cột phí trống (SO-GON-07)
  world.trips = [{ ...first, fee_lines: [{ id: 701, fee_type_id: 4, amount_vnd: '200000', note: 'hai ngày' }], other_fee_vnd: '200000', amount_vnd: '50200000' },
    { ...first, id: 12, container: 'DEMU1234568', event_date: '2026-09-16' },
    { ...first, id: 13, month: '2026-08-01', container: 'DEMU1234569', event_date: '2026-08-20' }];
  setup(world);
});
const fee = (page, target, type = 4) => { const at = `td.fee.own[data-fee-target="${target}"][data-fee-type="${type}"]`; return Object.assign(page.locator(at), { at }); };
const price = page => page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]');
const away = page => page.locator('.book-head').click({ position: { x: 5, y: 5 } });   // chỗ trống trên đầu sổ
const openBoxes = page => page.locator('.fee-own-input').count();
// Lệnh của bảng chuyến đã gửi: [đường, đích, số]; số là null hoặc '' khi xóa.
const sent = world => posts(world).filter(([path]) => /\/(trips|legacy)\//.test(path)).map(([path, body]) => [path.replace('/api/v7/', ''),
  body.target ? Object.values(body.target)[0] : body.trip_id ?? body.legacy_row_id, body[['amount_vnd', 'domestic_vnd', 'value', 'unit_price_vnd'].find(name => name in body)]]);
const type = async (page, cell, text) => { await cell.click(); await page.keyboard.type(text); };   // bấm ô: số cũ được chọn sẵn, gõ là đè
const clear = async (page, cell) => { await cell.click(); await page.keyboard.press('Delete'); };
const box = page => page.locator('.fee-confirm');
const isFocused = cell => cell.evaluate(td => td === document.activeElement);

test('gõ phí chuyến trên, bấm thẳng sang ô phí chuyến dưới, gõ tiếp rồi Enter: lưu cả hai số, mỗi ô một lệnh; ghi chú của khoản còn nguyên', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '500000');
  await type(page, fee(page, 'trip:12'), '300000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000'], ['trips/fees/set', 12, '300000']]);
  assert.deepEqual([await fee(page, 'trip:11').innerText(), await fee(page, 'trip:12').innerText()], ['500.000', '300.000']);
  assert.equal(await page.getByText('Chưa lưu "').count(), 0);
  assert.deepEqual(world.trips[0].fee_lines.map(line => [line.amount_vnd, line.note]), [['500000', 'hai ngày']]);
}));

const LEAVE = {
  'bấm ô đơn giá cùng dòng': page => price(page).click(),
  'bấm chỗ trống': away,
  'bấm sang tháng khác': page => page.locator('.month-chip[data-month="2026-08"]').click(),
  'Tab': page => page.keyboard.press('Tab'),
};
for (const [name, leave] of Object.entries(LEAVE)) {
  test(`gõ phí rồi ${name}: lưu đúng một lần, không còn ô nhập bỏ quên`, async () => withPage(async ({ page, world }) => {
    await type(page, fee(page, 'trip:11'), '500000');
    await leave(page);
    await settled(page);
    assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
    assert.equal(await openBoxes(page), 0);
  }));
}

test('Tab rời ô phí: tiêu điểm sang ô kế trong cùng dòng, kể cả sau khi sổ đọc lại', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '500000');
  await page.keyboard.press('Tab');
  await settled(page);
  assert.equal(sent(world).length, 1);
  assert.deepEqual(await page.evaluate(() => { const now = document.activeElement; return [now.closest('tr')?.dataset.row, now.matches('.fee-other')]; }), ['trip-11', true]);
}));

test('chỉ dùng bàn phím: Enter xuống chuyến dưới, gõ thẳng số vào ô đang đứng rồi Shift+Tab: lưu cả hai, tiêu điểm đứng lại ở ô đó như ô Đơn giá', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '500000');
  await page.keyboard.press('Enter');
  await page.keyboard.type('300000');
  await page.keyboard.press('Shift+Tab');
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000'], ['trips/fees/set', 12, '300000']]);
  assert.ok(await isFocused(fee(page, 'trip:12')));
}));

// Trang chỉ giữ người dùng lại khi còn lệnh đang lưu; số nằm trong ô nhập không phải lệnh nên trước đây chuyển trang là mất, không báo gì.
test('gõ phí rồi bấm link sang trang khác: số vào hàng đợi trước nên trang ở lại tới khi lưu xong', async () => withPage(async ({ page, world }) => {
  let release;
  const gate = new Promise(done => { release = done; });
  await page.route('**/api/v7/trips/fees/set', async route => { await gate; await route.continue(); });
  const here = page.url();
  await type(page, fee(page, 'trip:11'), '500000');
  await page.locator('a[href="/bang-thu.html"]:visible').click();
  await page.waitForLoadState();
  assert.equal(page.url(), here, 'chưa lưu xong thì chưa chuyển trang');
  release();
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
}));

// Ô phí còn mở là trang ngừng tự cập nhật (busyChecks): một ô bỏ quên làm cả sổ đứng yên.
test('mở ô phí rồi rời ô mà không đổi số: không gửi lệnh, ô hiện lại số cũ, sổ vẫn tự cập nhật', async () => withPage(async ({ page, world }) => {
  const before = await fee(page, 'trip:11').innerHTML();
  for (const leave of [away, LEAVE.Tab]) {
    await fee(page, 'trip:11').click();
    await leave(page);
    await settled(page);
    assert.deepEqual([sent(world), await openBoxes(page), await fee(page, 'trip:11').innerHTML()], [[], 0, before]);
  }
  const reads = world.reads;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await settled(page);
  assert.ok(world.reads > reads, 'quay lại trang thì sổ được đọc lại');
}));

test('chữ không phải số tiền rồi rời ô: không gửi, chữ còn nguyên và ô nói lý do; Esc trả số cũ, không gửi', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '5x');
  await away(page);
  await settled(page);
  assert.deepEqual(sent(world), []);
  assert.equal(await fee(page, 'trip:11').locator('input').inputValue(), '5x');
  assert.notEqual(await fee(page, 'trip:11').locator('.cell-error').innerText(), '', 'ô nói vì sao chưa lưu');
  await fee(page, 'trip:11').locator('input').press('Escape');
  assert.ok(await isFocused(fee(page, 'trip:11')), 'Esc đứng lại ở chính ô đó');
  await away(page);
  await settled(page);
  assert.deepEqual([sent(world), await fee(page, 'trip:11').innerText()], [[], '200.000']);
}));

test('Enter ở ô phí: một lệnh dù ô mất tiêu điểm ngay sau đó, con trỏ xuống ô phí chuyến dưới', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '500000');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.feeTarget), 'trip:12');
  await away(page);
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
}));

// Sang cửa sổ khác, Chromium cũng bắn blur cho ô đang gõ, nhưng lúc đó trang không có tiêu điểm và ô vẫn là phần tử đang chọn (đo 23/12/2026 bằng bản
// Chromium đầy đủ chạy ẩn). Playwright giữ trang luôn có tiêu điểm nên ở đây dựng lại đúng trạng thái đó.
test('đang gõ dở số phí mà sang cửa sổ khác: không gửi số dở; quay lại gõ nốt rồi Enter thì lưu số đủ', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '50000');
  await fee(page, 'trip:11').locator('input').evaluate(input => {
    document.hasFocus = () => false;
    input.dispatchEvent(new FocusEvent('blur'));
    delete document.hasFocus;
  });
  await settled(page);
  assert.deepEqual(sent(world), []);
  await page.keyboard.type('0');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
}));

// Xóa tiền chỉ vì rời ô dễ lỡ tay hơn gõ nhầm một số, nên hỏi đúng câu của phím Delete (người dùng chốt 23/12/2026, PHI-ROI-O-01).
const twoLines = world => {
  Object.assign(world.trips[0], { other_fee_vnd: '250000', amount_vnd: '50250000' });
  world.trips[0].fee_lines.push({ id: 702, fee_type_id: 4, amount_vnd: '50000', note: null });
};
// NHAP-LIEU-01 chặng 1 (30/12/2026): hỏi ngay tại ô, không bật hộp giữa màn. Phí còn nguyên và vẫn tính vào nợ tới khi bấm Xóa.
const rowPrice = (page, id) => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
const question = page => page.locator('.price-ask');
const count = page => page.locator('.odd-count');
const total = (page, row) => page.locator(`tr[data-row="${row}"] > td:last-child`).innerText();
const fees = world => sent(world).filter(([path]) => path !== 'trips/price');
const standing = page => page.evaluate(() => { const now = document.activeElement, td = now.closest('td'); return td ? [td.closest('tr').dataset.row, td.dataset.feeType ?? td.dataset.field].join(' ') : now.tagName; });
// Ô chờ xóa: số còn đó, kèm chữ "xóa?" do CSS vẽ, và nhãn đọc màn hình.
// Tìm ô và đọc trong cùng một lệnh của trang. evaluate, evaluateAll của locator đều cầm ô trước rồi mới đọc: sổ vẽ lại ở giữa (khoảng 20 ms sau cú bấm Xóa) thì
// ô cầm trong tay đã rời trang, kiểu đọc ra là chữ trống.
const mark = cell => cell.page().evaluate(at => { const td = document.querySelector(at); return { text: td.textContent, tag: getComputedStyle(td, '::after').content, waits: /chờ xóa/.test(td.getAttribute('aria-label') ?? '') }; }, cell.at);
const WAITS = text => ({ text, tag: '"xóa?"', waits: true });
const PLAIN = text => ({ text, tag: 'none', waits: false });
async function gate(page, path) {
  let open, come;
  const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; });
  await page.route(url => url.pathname === path, async route => { come(); await held; await route.fallback(); });
  return { open, arrived };
}
// Năm chuyến cùng tháng để gõ liền giá; chuyến 11 có phí 200.000.
const five = world => { world.trips = [world.trips[0], ...[12, 13, 14, 15].map(id => ({ ...world.trips[1], id, container: `DEMU12345${id}`, event_date: `2026-09-${id + 4}` }))]; };

test('xóa trắng ô phí rồi bấm ô giá chuyến dưới, gõ liền ba giá: giá vào đúng chuyến; phí còn nguyên, còn tính nợ, ghi rõ chờ xóa', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11'), slow = await gate(page, '/api/v7/trips/price'), before = await total(page, 'trip-11');
  await clear(page, cell);
  await rowPrice(page, 12).click();
  assert.equal(await standing(page), 'trip-12 unit_price_vnd');
  assert.equal(await box(page).isVisible(), false, 'không hộp nào giành con trỏ');
  for (const amount of ['41010000', '41020000', '41030000']) { await page.keyboard.type(amount); await page.keyboard.press('Enter'); }
  await slow.arrived;
  assert.equal(await standing(page), 'trip-15 unit_price_vnd');
  slow.open();   // máy chủ trả lời muộn: con trỏ vẫn ở chỗ đang gõ
  await settled(page);
  await page.waitForTimeout(400);
  assert.equal(await standing(page), 'trip-15 unit_price_vnd');
  assert.deepEqual(sent(world), [['trips/price', 12, '41010000'], ['trips/price', 13, '41020000'], ['trips/price', 14, '41030000']]);
  assert.deepEqual([await mark(cell), await count(page).innerText(), await total(page, 'trip-11')], [WAITS('200.000'), '1 khoản chờ xóa', before]);
}, five));

test('về ô chờ xóa rồi bấm Xóa: một lệnh, con trỏ về chỗ đang gõ dở; máy chủ trả lời muộn cũng không kéo con trỏ', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await clear(page, cell);
  await rowPrice(page, 12).click();
  await page.keyboard.type('41010000');
  await page.keyboard.press('Enter');
  await settled(page);
  await cell.click();
  assert.equal(await question(page).locator('span').innerText(), 'Xóa Bảo hiểm 200.000 đ?');
  assert.deepEqual([await openBoxes(page), await isFocused(cell), fees(world)], [0, true, []], 'mới hỏi, chưa mở ô, chưa gửi');
  const slow = await gate(page, '/api/v7/trips/fees/set');
  await question(page).getByRole('button', { name: 'Xóa', exact: true }).click();
  await slow.arrived;
  assert.deepEqual([await standing(page), await mark(cell), await count(page).count(), await question(page).count()], ['trip-13 unit_price_vnd', PLAIN(''), 0, 0]);
  await page.keyboard.type('4102');
  slow.open();
  await settled(page);
  await page.waitForTimeout(400);
  await page.keyboard.type('0000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([sent(world), world.trips[0].fee_lines], [[['trips/price', 12, '41010000'], ['trips/fees/set', 11, null], ['trips/price', 13, '41020000']], []]);
}, five));

test('bấm Giữ lại: số hiện như cũ, hết dấu chờ, không gửi lệnh nào', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11'), before = await cell.evaluate(td => td.outerHTML);
  await clear(page, cell);
  await away(page);
  assert.equal(await count(page).innerText(), '1 khoản chờ xóa');
  await count(page).click();   // nút đếm đưa tới ô chờ và mở câu hỏi
  await question(page).getByRole('button', { name: 'Giữ lại' }).click();
  await settled(page);
  assert.deepEqual([sent(world), await cell.evaluate(td => td.outerHTML), await count(page).count(), await question(page).count(), await isFocused(cell)], [[], before, 0, 0, true]);
}));

test('ô phí gộp nhiều khoản: câu hỏi nêu từng khoản và tổng, nút đếm đếm khoản; phím theo đà không xóa, → rồi Enter mới xóa', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await clear(page, cell);
  await away(page);
  assert.deepEqual([await mark(cell), await count(page).innerText()], [WAITS('250.000'), '2 khoản chờ xóa']);
  for (const keys of [['Tab'], ['Escape', 'Tab'], ['Delete', 'Tab'], ['Backspace', 'Tab'], ['ArrowRight', 'Escape', 'Tab'], ['Shift+Tab']]) {
    await cell.focus();
    assert.equal(await question(page).locator('span').innerText().then(text => text.replace(/\s+/g, ' ')), 'Xóa 2 khoản Bảo hiểm, tổng 250.000 đ? 200.000 và 50.000');
    for (const key of keys) await page.keyboard.press(key);
    await settled(page);
    assert.deepEqual([sent(world), await mark(cell), await box(page).isVisible()], [[], WAITS('250.000'), false], keys.join(' '));
  }
  await cell.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([sent(world), await cell.innerText()], [[['trips/fees/set', 11, null]], '']);
}, twoLines));

test('gõ số khác vào ô chờ xóa thì ghi số đó, thôi chờ; mở ra gõ lại đúng số cũ rồi Enter là giữ lại', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await clear(page, cell);
  await away(page);
  await cell.focus();
  await page.keyboard.type('200000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([sent(world), await mark(cell), await count(page).count()], [[], PLAIN('200.000'), 0]);
  await clear(page, cell);
  await away(page);
  await cell.focus();
  await page.keyboard.type('300000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([sent(world), await mark(cell), await count(page).count()], [[['trips/fees/set', 11, '300000']], PLAIN('300.000'), 0]);
}));

test('gõ số khác vào ô chờ xóa: thôi chờ ngay lúc lệnh còn đang gửi, và không báo nhầm là chưa xóa khi lưu xong', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11'), slow = await gate(page, '/api/v7/trips/fees/set');
  await clear(page, cell);
  await away(page);
  await type(page, cell, '300000');
  await page.keyboard.press('Enter');
  await slow.arrived;
  assert.deepEqual([await mark(cell), await count(page).count()], [PLAIN('300.000'), 0]);
  slow.open();
  await settled(page);
  await page.waitForTimeout(400);
  assert.deepEqual([sent(world), await mark(cell), await count(page).count()], [[['trips/fees/set', 11, '300000']], PLAIN('300.000'), 0]);
  assert.equal(await page.getByText('Chưa lưu').count(), 0);
}));

test('máy chủ từ chối lệnh xóa lúc đang gõ giá: con trỏ ở yên, phí hiện lại, câu báo nói chưa lưu, không còn dấu chờ xóa', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await clear(page, cell);
  await away(page);
  await cell.click();
  const slow = await gate(page, '/api/v7/trips/fees/set');
  await question(page).locator('.price-yes').click();
  await slow.arrived;
  await rowPrice(page, 13).click();
  await page.keyboard.type('4102');
  world.failNext = { error: 'STALE_LEDGER', message: 'Sổ vừa thay đổi.' };
  slow.open();
  await settled(page);
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => document.activeElement.value), '4102');
  await page.keyboard.type('0000');
  await page.keyboard.press('Enter');
  await settled(page);
  // Lệnh xóa bị từ chối đứng lại cạnh số của sổ (quyết định 12 của chủ, spec lõi mục 10).
  assert.deepEqual([world.trips[2].unit_price_vnd, await mark(cell), await count(page).count()], ['41020000', PLAIN('xóachưa lưu · sổ đang có 200.000×'), 0]);
  assert.match(await page.locator('.live-notice').first().innerText(), /Chưa lưu Bảo hiểm của DEMU1234567/);
}, five));

// Sổ đọc lại vì người khác vừa đổi: `change` sửa sổ giả rồi báo trang.
const changed = async (page, world, change) => {
  change(world.trips[0]); world.version += 1;
  await page.evaluate(() => dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers: null } })));
  await page.waitForTimeout(600);
  await settled(page);
};
test('sổ vẽ lại: dấu chờ xóa và câu hỏi đang mở còn nguyên; người khác đổi đúng khoản đó thì thôi chờ và nói rõ', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await clear(page, cell);
  await away(page);
  await cell.focus();
  await changed(page, world, () => { world.trips[1].container = 'DEMU7654321'; });
  assert.deepEqual([await mark(cell), await count(page).innerText(), await question(page).count(), await isFocused(cell)], [WAITS('200.000'), '1 khoản chờ xóa', 1, true]);
  await changed(page, world, trip => { trip.fee_lines = [{ id: 799, fee_type_id: 4, amount_vnd: '350000', note: null }]; });
  assert.deepEqual([await mark(cell), await count(page).count(), await question(page).count(), sent(world)],
    [PLAIN(heldBy('350.000').replaceAll('\n', '')), 0, 0, []]);
  // Ngoài dấu tại ô (số sổ đang có là 350.000), câu trên đầu sổ cũng nói.
  assert.equal(await shownNotice(page), 'Chưa lưu lệnh xóa Bảo hiểm của DEMU1234567: ô này vừa đổi. Xem lại rồi xóa lại.');
}));
test('người khác vừa đổi khoản đang chờ mà trang chưa đọc lại sổ: bấm Xóa thì máy chủ từ chối vì bản sổ cũ, số mới còn nguyên', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await clear(page, cell);
  await away(page);
  await cell.focus();
  await question(page).waitFor();
  world.trips[0].fee_lines = [{ id: 799, fee_type_id: 4, amount_vnd: '350000', note: null }];
  world.version += 1;
  await question(page).locator('.price-yes').click();
  await settled(page);
  assert.deepEqual([world.trips[0].fee_lines.map(line => line.amount_vnd), await cell.innerText()], [['350000'], heldBy('350.000')]);
}));

// Việc sau của người dùng thắng: sửa khoản trong khung làm bỏ lệnh xóa đang chờ, nói như khi thêm khoản.
const inDrawer = {
  'sửa khoản thành 90.000': ['90.000', async page => {
    await page.locator('.fee-drawer .fee-amt[data-line="701"]').click();
    await page.locator('.fee-drawer .fee-line-amount').fill('90000');
  }],
  'thêm khoản 50.000': ['250.000', async page => {
    await page.locator('.fee-drawer .fee-add-type').selectOption('4');
    await page.locator('.fee-drawer .fee-add-amount').fill('50000');
  }],
};
for (const [name, [now, act]] of Object.entries(inDrawer)) {
  test(`ô đang chờ xóa mà ${name} trong khung: lệnh xóa bị bỏ, ô và câu báo nói chưa xóa, không hỏi xóa số mới`, async () => withPage(async ({ page, world }) => {
    const cell = fee(page, 'trip:11');
    await clear(page, cell);
    await away(page);
    await page.locator('td.fee-other[data-fee-target="trip:11"]').click();
    await act(page);
    await page.keyboard.press('Enter');
    await settled(page);
    await page.locator('.fee-drawer .fee-close').click();
    await settled(page);
    assert.deepEqual([await mark(cell), await count(page).count()], [PLAIN(heldBy(now).replaceAll('\n', '')), 0]);
    assert.equal(await shownNotice(page), 'Chưa lưu lệnh xóa Bảo hiểm của DEMU1234567: ô này vừa đổi. Xem lại rồi xóa lại.');
    assert.equal(sent(world).some(([path]) => /void|set/.test(path)), false, 'không lệnh xóa nào đi');
  }));
}

// Dòng sổ gốc 22 có Bảo hiểm 300.000 và Thành tiền khác đơn giá + phụ phí.
const differs = world => { world.legacy[1].fee_lines = [{ id: 811, fee_type_id: 4, amount_vnd: '300000', note: null }]; world.legacy[1].current.counted_vnd = '95000000'; };
// Câu báo đang hiện; tắt rồi thì chữ vẫn nằm trong trang (cong-no-thong-bao.js) nên phải hỏi có thấy không.
const shownNotice = async page => { const at = page.locator('.live-notice').first(); return await at.isVisible() ? at.innerText() : ''; };
for (const [name, id, type, setup] of [['cột riêng', 'trip:11', 4, five], ['Nội địa của chuyến', 'trip:11', 'domestic', world => { five(world); withDomestic(world); world.trips[0].domestic_vnd = '700000'; }],
  ['Nội địa của dòng sổ gốc', 'legacy:22', 'domestic', world => { five(world); withDomestic(world); world.legacy[1].domestic_vnd = '700000'; }]]) {
  test(`thôi chờ xóa vì người khác vừa đổi (${name}), lưu tiếp giá chuyến khác: câu báo còn đó tới khi khoản được xóa thật`, async () => withPage(async ({ page, world }) => {
    const cell = fee(page, id, type);
    await clear(page, cell);
    await rowPrice(page, 12).click();
    await page.keyboard.press('Escape');
    await changed(page, world, trip => { if (type === 4) trip.fee_lines = [{ id: 799, fee_type_id: 4, amount_vnd: '350000', note: null }]; else (id === 'trip:11' ? trip : world.legacy[1]).domestic_vnd = '800000'; });
    const held = heldBy(type === 4 ? '350.000' : '800.000');
    const stillSaid = async why => assert.equal(await cell.innerText(), held, why);
    await stillSaid('vừa thôi chờ');
    await rowPrice(page, 12).click();
    await page.keyboard.type('41010000');
    await page.keyboard.press('Enter');
    await settled(page);
    await page.waitForTimeout(400);
    await stillSaid('giá kế tiếp lưu xong không được tắt câu này: phí vẫn đang tính vào nợ');
    // Điểm 12: ô đang mang hai nút, bấm giữa ô là trúng nút; mở ô bằng bàn phím rồi xóa.
    await cell.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Delete');
    await page.keyboard.press('Enter');
    await settled(page);
    await page.waitForTimeout(400);
    assert.equal(await cell.innerText(), '', 'xóa xong thì câu hết đúng');
  }, setup));
}
// Lệnh gõ trước bị từ chối đúng lúc nút Xóa đang được nhấn: trang đã về số thật mà màn chưa vẽ (chuột còn nhấn thì hoãn vẽ), câu hỏi vẫn nói số vừa gõ.
// Phiên bản sổ không đổi và không ai khác sửa dòng này, nên máy chủ sẽ nhận lệnh xóa: chỉ còn trang tự chặn.
const pressYesWhileRefused = async (page, world, slow) => {
  await question(page).locator('.price-yes').hover();
  await page.mouse.down();
  world.failNext = { error: 'INVALID_INPUT', message: 'Số này chưa ghi được.' };
  slow.open();
  await settled(page);
  const asked = (await question(page).innerText()).replace(/\s+/g, ' ');
  await page.mouse.up();
  await settled(page);
  await page.waitForTimeout(400);
  return asked;
};
for (const [name, id, back, notice] of [['phí về số cũ', 11, '200.000', /Chưa lưu lệnh xóa Bảo hiểm của DEMU1234567: ô này vừa đổi/], ['ô về trống', 12, '', /Chưa lưu Bảo hiểm của DEMU1234512/]]) {
  test(`số vừa gõ bị từ chối lúc đang nhấn Xóa, ${name}: máy chủ sẵn sàng nhận mà trang không gửi lệnh xóa`, async () => withPage(async ({ page, world }) => {
    const cell = fee(page, `trip:${id}`), slow = await gate(page, '/api/v7/trips/fees/set'), before = structuredClone(world.trips);
    await type(page, cell, '350000');
    await page.keyboard.press('Enter');
    await slow.arrived;
    await clear(page, cell);
    await away(page);
    await cell.focus();
    assert.match(await pressYesWhileRefused(page, world, slow), /Xóa Bảo hiểm 350\.000 đ\?/, 'màn còn câu hỏi về số vừa gõ');
    assert.deepEqual([sent(world), world.trips], [[['trips/fees/set', id, '350000']], before]);
    const conflict = back !== '';   // số đã thấy (350.000) không có trong sổ: dừng tại ô như điểm 12
    // Ô về trống: số bị từ chối đứng lại cạnh ô trống của sổ (quyết định 12 của chủ).
    const shows = conflict ? heldBy(back).replaceAll('\n', '') : '350.000chưa lưu · sổ đang có trống×';
    assert.deepEqual([await mark(cell), await count(page).count(), await question(page).count()], [PLAIN(shows), 0, 0]);
    if (!conflict) assert.match(await page.locator('.live-notice').first().innerText(), notice);
  }, five));
}
test('giá vừa gõ của dòng sổ gốc bị từ chối lúc đang nhấn Xóa: phí không đổi nhưng Thành tiền sẽ đổi khác câu vừa đọc, trang hỏi lại, chưa gửi', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'legacy:22'), slow = await gate(page, '/api/v7/legacy/edit'), before = structuredClone(world.legacy[1]);
  await clear(page, cell);
  await page.locator('td[data-kind="legacy"][data-id="22"][data-field="unit_price_vnd"]').click();
  await page.keyboard.type('91000000');
  await page.keyboard.press('Enter');
  await slow.arrived;
  await cell.focus();
  assert.match(await pressYesWhileRefused(page, world, slow), /Thành tiền 95\.000\.000 → 91\.000\.000/, 'câu người dùng đọc tính theo giá vừa gõ');
  assert.deepEqual([fees(world).filter(([path]) => path === 'trips/fees/set'), world.legacy[1]], [[], before]);
  assert.deepEqual([await mark(cell), await count(page).innerText()], [WAITS('300.000'), '1 khoản chờ xóa']);
  assert.match(await question(page).innerText(), /Xóa Bảo hiểm 300\.000 đ\?\s+Thành tiền 95\.000\.000 → 90\.000\.000/);
}, differs));
test('sang tháng khác rồi bấm nút đếm: về đúng ô đang chờ và hỏi; đóng tab lúc còn khoản chờ thì trình duyệt hỏi', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await clear(page, cell);
  await page.locator('.month-chip[data-month="2026-08"]').click();
  await page.locator('#thang-2026-08 .month-body').waitFor({ state: 'attached' });
  assert.equal(await count(page).innerText(), '1 khoản chờ xóa');
  await count(page).click();
  await question(page).waitFor();
  assert.ok(await isFocused(cell));
  const blocked = () => page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); dispatchEvent(event); return event.defaultPrevented; });
  assert.equal(await blocked(), true);
  await question(page).locator('.price-no').click();
  assert.deepEqual([await blocked(), sent(world)], [false, []]);
}));

// Nhiều ô cùng chờ: chuyến nào cũng có khoản riêng, số khác nhau để biết lệnh trúng khoản nào.
const manyWaits = world => { five(world); world.trips.slice(1, 4).forEach((trip, at) => { trip.fee_lines = [{ id: 710 + at, fee_type_id: 4, amount_vnd: `${at + 3}00000`, note: null }]; }); };
const linesOf = world => world.trips.map(trip => (trip.fee_lines ?? []).map(line => line.amount_vnd).join('+'));
test('bốn ô cùng chờ, hàng đổi chỗ vì người khác đổi ngày: Xóa và Giữ lại vẫn trúng đúng khoản, bấm đúp Xóa chỉ một lệnh', async () => withPage(async ({ page, world }) => {
  for (const id of [11, 12, 13, 14]) await clear(page, fee(page, `trip:${id}`));
  await away(page);
  assert.equal(await count(page).innerText(), '4 khoản chờ xóa');
  await changed(page, world, () => { world.trips[3].event_date = '2026-09-01'; });   // chuyến 14 lên đầu bảng
  const order = () => page.locator('tr[data-row^="trip-1"]').evaluateAll(rows => rows.map(row => row.dataset.row));
  assert.equal((await order())[0], 'trip-14');
  await fee(page, 'trip:12').focus();
  assert.match(await question(page).innerText(), /Xóa Bảo hiểm 300\.000/);
  await question(page).locator('.price-yes').dblclick();
  await fee(page, 'trip:13').focus();
  await question(page).locator('.price-no').click();
  await settled(page);
  assert.deepEqual([fees(world), linesOf(world)], [[['trips/fees/set', 12, null]], ['200000', '', '400000', '500000', '']]);
  assert.deepEqual([await count(page).innerText(), await mark(fee(page, 'trip:13')), await mark(fee(page, 'trip:14'))], ['2 khoản chờ xóa', PLAIN('400.000'), WAITS('500.000')]);
}, manyWaits));
// Tháng cũ: cột phí không còn khoản nào thì tự ẩn, nên ô biến mất đúng lúc khoản cuối bị xóa.
test('khoản đang chờ đã bị xóa bằng đường khác và cột tự ẩn: thôi chờ, không báo chưa xóa; cột ẩn mà khoản còn thì mới báo', async () => withPage(async ({ page, world }) => {
  const notice = async () => { const line = page.locator('.live-notice').first(); return (await line.count()) ? line.textContent() : ''; };
  const wait = async () => { await clear(page, fee(page, 'trip:13')); await away(page); assert.equal(await count(page).innerText(), '1 khoản chờ xóa'); };
  await page.locator('.month-chip[data-month="2026-08"]').click();
  await fee(page, 'trip:13').waitFor();
  await wait();
  await changed(page, world, () => { world.feeColumns = []; });
  assert.deepEqual([await fee(page, 'trip:13').count(), await count(page).count()], [0, 0]);
  assert.match(await notice(), /Chưa lưu lệnh xóa Bảo hiểm của DEMU1234569: bảng không còn cột này/);
  await changed(page, world, () => { world.feeColumns = [4]; });
  await page.reload();
  await page.locator('.month-chip[data-month="2026-08"]').click();
  await wait();
  await changed(page, world, () => { world.trips[2].fee_lines = []; });
  assert.deepEqual([await fee(page, 'trip:13').count(), await count(page).count()], [0, 0]);
  assert.doesNotMatch(await notice(), /lệnh xóa/);
}, world => { world.trips[2].fee_lines = [{ id: 720, fee_type_id: 4, amount_vnd: '600000', note: null }]; }));
test('đang lọc nên hàng có khoản chờ bị ẩn: khoản vẫn được đếm, nút đếm đưa tới đúng ô', async () => withPage(async ({ page, world }) => {
  await clear(page, fee(page, 'trip:12'));
  await away(page);
  await page.locator('.todo-filter').click();
  assert.equal(await fee(page, 'trip:12').isVisible(), false, 'hàng đang bị lọc ẩn');
  assert.equal(await count(page).innerText(), '1 khoản chờ xóa');
  await count(page).click();
  assert.match(await question(page).innerText(), /Xóa Bảo hiểm 300\.000/);
  await question(page).locator('.price-yes').click();
  await settled(page);
  assert.deepEqual(fees(world), [['trips/fees/set', 12, null]]);
}, manyWaits));
test('chọn vùng ô phí bắt đầu từ ô đang chờ xóa rồi Delete: hỏi xóa cả vùng, không im lặng', async () => withPage(async ({ page, world }) => {
  await clear(page, fee(page, 'trip:12'));
  await away(page);
  await fee(page, 'trip:12').focus();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Delete');
  assert.equal(await box(page).locator('h2').innerText(), 'Xóa 2 khoản phụ phí?');
  await box(page).locator('.fee-yes').click();
  await settled(page);
  assert.deepEqual([linesOf(world), await count(page).count()], [['200000', '', '', '500000', ''], 0]);
}, manyWaits));
test('còn khoản chờ xóa mà mở Debit note: khoản vẫn nằm trong file nên hộp nói ra; đổi sang kho không có khoản đó thì thôi nhắc', async () => withPage(async ({ page }) => {
  await clear(page, fee(page, 'trip:12'));
  await page.locator('#thang-2026-09 .debit-open').click();
  const foot = page.locator('.debit-dialog .dn4-foot strong');
  await page.locator('.dn4-table table').waitFor();
  assert.match(await foot.innerText(), /1 khoản chờ xóa còn tính/);
  await page.locator('.debit-dialog [name="origin"]').selectOption({ label: 'Nơi C' });
  assert.doesNotMatch(await foot.innerText(), /chờ xóa/);
}, world => { manyWaits(world); world.debitConfig = { ...require('./debit-note-config-thu.js'), template: 'v4' }; }));

test('xóa trắng ô phí rồi Enter: xóa luôn, không hỏi, như trước', async () => withPage(async ({ page, world }) => {
  await clear(page, fee(page, 'trip:11'));
  await page.keyboard.press('Enter');
  assert.equal(await box(page).isVisible(), false);
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, null]]);
}, twoLines));

test('xóa trắng ô phí rồi bấm link sang trang khác: trình duyệt hỏi trước, ở lại thì phí còn chờ', async () => withPage(async ({ page, world }) => {
  const here = page.url(), asked = [];
  page.on('dialog', dialog => { asked.push(dialog.type()); return dialog.dismiss(); });
  await clear(page, fee(page, 'trip:11'));
  await page.locator('a[href="/bang-thu.html"]:visible').click({ noWaitAfter: true });
  await page.waitForTimeout(500);
  assert.deepEqual([asked, page.url(), sent(world), await mark(fee(page, 'trip:11'))], [['beforeunload'], here, [], WAITS('200.000')]);
}));

test('dòng sổ gốc có Thành tiền khác đơn giá + phụ phí, xóa trắng ô phí: câu hỏi tại ô nêu Thành tiền trước và sau', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'legacy:22');
  await clear(page, cell);
  await price(page).click();
  assert.deepEqual([await standing(page), await box(page).isVisible()], ['trip-11 unit_price_vnd', false]);
  await page.keyboard.press('Escape');
  await cell.click();
  assert.match(await question(page).innerText(), /Xóa Bảo hiểm 300\.000 đ\?\s+Thành tiền 95\.000\.000 → [\d.]+/);
  await question(page).locator('.price-yes').click();
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 22, null]]);
}, differs));

// Đang xem trước "Tách phụ phí theo bảng PS", ô hiện số dự kiến chưa có trong sổ: ghé qua ô không phải là đồng ý ghi số đó.
test('ô phí đang hiện số dự kiến của bảng PS: mở ra rồi rời đi thì không ghi, số dự kiến còn nguyên', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await page.locator('.ps-approve').click();
  assert.equal(await cell.innerText(), '700.000');
  await cell.click();
  await away(page);
  await settled(page);
  assert.deepEqual([sent(world), await cell.innerText(), await openBoxes(page)], [[], '700.000', 0]);
}, world => {
  const line = { fee_type_id: 9, amount_vnd: '700000', note: null };
  Object.assign(world.trips[0], { fee_lines: [{ id: 701, ...line }], other_fee_vnd: '700000', amount_vnd: '50700000' });
  world.psFees = { snapshot_sha256: 'b'.repeat(64), ready_count: 1, review_count: 0, review: [], ready: [{ key: 'thu', container: 'DEMU1234567', date: '2026-09-15', source_row: 3,
    bill_month: '09/2026', ps_source: 'PS T9', ps_total: null, web_total: null, message: '', target_kind: 'trip', target_id: 11, month: '2026-09', status: 'READY',
    before: [{ id: 701, ...line }], after: [{ ...line, fee_type_id: 4 }] }] };
}));

// HANG-DOI-GIU-SO-01: trước đây ô bị chặn, giữ số và phải gõ lại; nay số được nhận và ghi sau các giá.
test('rời ô phí lúc đang ghi các giá vừa dán: số được nhận, ghi một lần sau các giá', async () => withPage(async ({ page, world }) => {
  let release;
  const gate = new Promise(done => { release = done; }), cell = fee(page, 'trip:12');
  await page.route(url => url.pathname === '/api/v7/trips/price', async route => { await gate; await route.continue(); });
  await page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '45000000\n46000000');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await page.locator('.paste-write').click();
  await type(page, cell, '300000');
  await away(page);
  assert.deepEqual([await openBoxes(page), await cell.innerText(), sent(world)], [0, '300.000', []]);
  release();
  await settled(page);
  assert.deepEqual([sent(world).filter(([path]) => path === 'trips/fees/set'), sent(world).at(-1), await cell.innerText()],
    [[['trips/fees/set', 12, '300000']], ['trips/fees/set', 12, '300000'], '300.000']);
}));

test('chữ sai bỏ lại ở một ô phí: câu "Chưa lưu" còn đó qua các lần lưu ô khác, tới khi chính ô đó nhận số khác', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await type(page, cell, '5x');
  for (const amount of ['300000', '400000']) {
    await type(page, fee(page, 'trip:12'), amount);   // câu nằm trong ô của nó: ô phí dòng dưới vẫn bấm được
    await page.keyboard.press('Enter');
    await settled(page);
    assert.equal(await cell.locator('.unsaved').innerText(), 'Chưa lưu "5x"');
  }
  assert.equal(await page.locator('.unsaved').count(), 1);
  await cell.focus();
  await page.keyboard.press('Delete');
  await box(page).locator('.fee-yes').click();
  await settled(page);
  assert.deepEqual([await cell.innerText(), await page.locator('.unsaved').count(), world.trips[0].fee_lines], ['', 0, []]);
}));

// Ô Nội địa mở chung hàm với ô cột riêng nhưng đi lệnh khác và không đổi Thành tiền (COT-CUOC-TAU-01).
const withDomestic = world => {
  world.feeTypes.push({ id: 20, name: 'Cước tàu trả hộ', kind: 'service', sign: 'negative', system_key: 'ocean', active: true, sort: 9 });
  world.bookColumns = [20];
};
for (const [target, path, id, blank] of [['trip:11', 'trips/domestic', 11, null], ['legacy:22', 'legacy/edit', 22, '']]) {
  test(`ô Nội địa của ${target.startsWith('trip') ? 'chuyến web' : 'dòng sổ gốc'}: rời ô là lưu bằng đúng lệnh của nó, xóa trắng thì hỏi tại ô, Thành tiền không đổi`, async () => withPage(async ({ page, world }) => {
    const cell = fee(page, target, 'domestic'), total = page.locator(`tr[data-row="${target.replace(':', '-')}"] > td:last-child`), before = await total.innerText();
    await type(page, cell, '800000');
    await away(page);
    await settled(page);
    assert.deepEqual([sent(world), await cell.innerText(), await total.innerText()], [[[path, id, '800000']], '800.000', before]);
    for (const [answer, commands, shown] of [['.price-no', 1, '800.000'], ['.price-yes', 2, '']]) {
      await clear(page, cell);
      await away(page);
      assert.deepEqual([await mark(cell), sent(world).length], [WAITS('800.000'), 1]);
      await cell.click();
      assert.match(await question(page).innerText(), /Xóa Nội địa 800\.000 đ\?/);
      await question(page).locator(answer).click();
      await settled(page);
      assert.deepEqual([sent(world).length, await cell.innerText(), await total.innerText()], [commands, shown, before]);
    }
    assert.deepEqual(sent(world).at(-1), [path, id, blank]);
  }, withDomestic));
}

// Luật "rời ô là lưu" từng chỉ nằm trong tài liệu: mỗi loại ô tự viết cách lưu nên ô cột phí bỏ sót mà không test nào đỏ. Ca này đi qua mọi loại ô
// gõ được đang có trên bảng chuyến, nên loại ô thêm sau này cũng phải theo.
test('mọi loại ô gõ được của bảng chuyến: gõ rồi bấm ra chỗ khác là gửi đúng một lệnh, không còn ô nhập bỏ quên', async () => withPage(async ({ page, world }) => {
  const rows = 'table.trip-list tr:is([data-row="trip-11"],[data-row="legacy-22"])';
  const kinds = await page.locator(`${rows} :is(.editable,.info-edit,.fee-edit)`).evaluateAll(cells => cells.map(cell => [cell.closest('tr').dataset.row,
    cell.dataset.field ? `[data-field="${cell.dataset.field}"]` : `[data-fee-type="${cell.dataset.feeType}"]`]));
  assert.ok(kinds.length >= 18, `mới thấy ${kinds.length} ô`);
  const text = { '[data-field="event_date"]': '16/09/2026', '[data-field="container"]': 'DEMU7654321' };
  for (const [index, [row, kind]] of kinds.entries()) {
    const cell = page.locator(`tr[data-row="${row}"] ${kind}`);
    await type(page, cell, text[kind] ?? (/_vnd|fee-type/.test(kind) ? '45000000' : 'Chữ thử'));
    await away(page);
    await settled(page);
    assert.deepEqual([sent(world).length, await page.locator('table.trip-list input:not([type="checkbox"])').count()], [index + 1, 0], `${row} ${kind}`);
  }
}, withDomestic));

// ---- Số phí làm Thành tiền của dòng sổ gốc tính lại: chờ ở ô, hỏi khi quay lại (PHI-ROI-O-01 sửa đổi 31/12/2026, thẻ v458) ----
// Dòng sổ gốc 22: đơn giá 90 triệu, Bảo hiểm 300.000, Thành tiền 95 triệu. Đổi Bảo hiểm thành 1 triệu là Thành tiền còn 91 triệu.
const old22 = page => fee(page, 'legacy:22');
const differsFive = world => { five(world); differs(world); world.trips.slice(1).forEach(trip => Object.assign(trip, { unit_price_vnd: null, amount_vnd: null, is_missing_price: true })); };   // chuyến 12 tới 15 chưa có giá
const typedMark = cell => cell.page().evaluate(at => { const td = document.querySelector(at); return [td.textContent, td.classList.contains('fee-held'), /chưa ghi/.test(td.getAttribute('aria-label') ?? '')]; }, cell.at);
const HELD = text => [`${text}?`, true, true], BOOK = text => [text, false, false];
const feeSets = world => sent(world).filter(([path]) => path === 'trips/fees/set');
const ASKED = /Thành tiền 95\.000\.000 → 91\.000\.000\?\s+Bảo hiểm 300\.000 → 1\.000\.000 · chênh của sổ cũ −4\.700\.000/;
const bookOf = world => [world.legacy[1].fee_lines.map(line => line.amount_vnd).join('+'), world.legacy[1].current.counted_vnd];
const notice = page => page.locator('.live-notice').first().innerText();

test('gõ phí ở dòng sổ gốc lệch rồi bấm ô giá, gõ liền ba giá: giá vào đúng chuyến; phí chờ ở ô, Thành tiền giữ nguyên, không lệnh phí nào', async () => withPage(async ({ page, world }) => {
  const cell = old22(page), before = await total(page, 'legacy-22');
  await type(page, cell, '1000000');
  await rowPrice(page, 12).click();
  assert.deepEqual([await standing(page), await box(page).isVisible()], ['trip-12 unit_price_vnd', false], 'không hộp nào giành con trỏ');
  for (const amount of ['41010000', '41020000', '41030000']) { await page.keyboard.type(amount); await page.keyboard.press('Enter'); }
  await settled(page);
  await page.waitForTimeout(400);
  assert.equal(await standing(page), 'trip-15 unit_price_vnd');
  assert.deepEqual(sent(world), [['trips/price', 12, '41010000'], ['trips/price', 13, '41020000'], ['trips/price', 14, '41030000']]);
  assert.deepEqual([await typedMark(cell), await count(page).innerText(), await total(page, 'legacy-22'), bookOf(world)], [HELD('1.000.000'), '1 phí chưa ghi', before, ['300000', '95000000']]);
}, differsFive));

test('quay lại ô phí đang chờ: câu hỏi nêu Thành tiền trước → sau; Đồng ý gửi một lệnh, con trỏ về chỗ đang gõ, máy chủ trả lời muộn không kéo con trỏ', async () => withPage(async ({ page, world }) => {
  const cell = old22(page);
  await type(page, cell, '1000000');
  await rowPrice(page, 12).click();
  for (const amount of ['41010000', '41020000', '41030000']) { await page.keyboard.type(amount); await page.keyboard.press('Enter'); }
  await settled(page);
  await cell.click();
  assert.match(await question(page).innerText(), ASKED);
  assert.deepEqual([await openBoxes(page), await isFocused(cell), feeSets(world)], [0, true, []], 'mới hỏi, chưa gửi');
  const slow = await gate(page, '/api/v7/trips/fees/set');
  await question(page).getByRole('button', { name: 'Đồng ý' }).dblclick();
  await slow.arrived;
  // "…" do lần vẽ cả sổ viết, một nhịp sau cú bấm (paintSoon). Máy chủ đang bị giữ nên chỉ trang viết được nó.
  await page.waitForFunction(() => document.querySelector('tr[data-row="legacy-22"] > td:last-child').textContent.trim() === '…');
  assert.deepEqual([await standing(page), await typedMark(cell), await total(page, 'legacy-22'), await count(page).count()], ['trip-15 unit_price_vnd', BOOK('1.000.000'), '…', 0]);
  await page.keyboard.type('4104');
  slow.open();
  await settled(page);
  await page.waitForTimeout(400);
  await page.keyboard.type('0000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([feeSets(world), sent(world).at(-1), bookOf(world)], [[['trips/fees/set', 22, '1000000']], ['trips/price', 15, '41040000'], ['1000000', '91000000']]);
}, differsFive));

test('Giữ nguyên, hay Delete ở ô đang chờ: số trong sổ hiện lại y như cũ, không gửi lệnh nào', async () => {
  for (const answer of [page => question(page).getByRole('button', { name: 'Giữ nguyên' }).click(), page => page.keyboard.press('Delete')]) await withPage(async ({ page, world }) => {
    const cell = old22(page), before = await cell.evaluate(td => [td.innerHTML, td.getAttribute('aria-label')]);
    await type(page, cell, '1000000');
    await page.keyboard.press('Tab');
    await cell.focus();
    await question(page).waitFor();
    await answer(page);
    await settled(page);
    await page.waitForTimeout(300);
    assert.deepEqual([await cell.evaluate(td => [td.innerHTML, td.getAttribute('aria-label')]), await count(page).count(), await question(page).count(), sent(world), bookOf(world)],
      [before, 0, 0, [], ['300000', '95000000']]);
  }, differsFive);
});

test('Enter, Tab hay xóa trắng rồi Enter ở dòng sổ gốc lệch: con trỏ đi tiếp như vừa lưu, chưa gửi gì', async () => {
  for (const [text, key, shown] of [['1000000', 'Enter', '1 phí chưa ghi'], ['1000000', 'Tab', '1 phí chưa ghi'], ['', 'Enter', '1 khoản chờ xóa']]) await withPage(async ({ page, world }) => {
    const cell = old22(page);
    if (text) await type(page, cell, text); else await clear(page, cell);
    await page.keyboard.press(key);
    await settled(page);
    assert.deepEqual([await box(page).isVisible(), await isFocused(cell), sent(world), await count(page).innerText()], [false, false, [], shown], `${text || 'xóa trắng'} ${key}`);
  }, differsFive);
});

test('ô đang chờ: phím theo đà không đồng ý; Enter mở ô với số vừa gõ, Esc giữ nguyên chờ, gõ lại số của sổ là thôi chờ; → rồi Enter mới đồng ý', async () => withPage(async ({ page, world }) => {
  const cell = old22(page);
  await type(page, cell, '1000000');
  await away(page);
  await cell.focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.fee-own-input').inputValue(), '1.000.000');
  await page.keyboard.press('Escape');
  assert.deepEqual([await typedMark(cell), sent(world)], [HELD('1.000.000'), []]);
  await cell.click();
  if (!await openBoxes(page)) await cell.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('1200000');
  await page.keyboard.press('Enter');
  assert.deepEqual([await typedMark(cell), await count(page).innerText(), sent(world)], [HELD('1.200.000'), '1 phí chưa ghi', []]);
  await cell.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('300000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([await typedMark(cell), await count(page).count(), sent(world)], [BOOK('300.000'), 0, []]);
  await type(page, cell, '1000000');
  await away(page);
  await cell.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([feeSets(world), bookOf(world)], [[['trips/fees/set', 22, '1000000']], ['1000000', '91000000']]);
}, differsFive));

test('đồng ý rồi máy chủ từ chối: ô và Thành tiền về số của sổ, câu báo nêu đúng số, con trỏ ở yên', async () => withPage(async ({ page, world }) => {
  const cell = old22(page), before = await total(page, 'legacy-22');
  await type(page, cell, '1000000');
  await rowPrice(page, 12).click();
  await cell.click();
  world.failNext = { error: 'INVALID_INPUT', message: 'Số này chưa ghi được.' };
  await question(page).locator('.price-yes').click();
  await rowPrice(page, 13).click();
  await settled(page);
  await page.waitForTimeout(400);
  // Số bị từ chối đứng lại cạnh số của sổ (quyết định 12 của chủ); Thành tiền và sổ vẫn là số cũ.
  assert.deepEqual([await cell.evaluate(td => td.textContent), await total(page, 'legacy-22'), await standing(page), bookOf(world)],
    ['1.000.000chưa lưu · sổ đang có 300.000×', before, 'trip-13 unit_price_vnd', ['300000', '95000000']]);
  assert.match(await notice(page), /Chưa lưu Bảo hiểm của OLDU0000002.*Số này chưa ghi được/);
}, differsFive));

test('người khác vừa ghi đúng ô đang chờ, xóa dòng đó hay bỏ cột: thôi chờ và nói rõ số chưa ghi; đổi đơn giá thì câu hỏi theo số mới', async () => {
  const row = world => world.legacy[1];
  for (const [change, said] of [
    [world => { row(world).fee_lines[0].amount_vnd = '650000'; }, /Chưa lưu Bảo hiểm 1\.000\.000 của OLDU0000002: ô này vừa đổi thành 650\.000/],
    // Dòng đã mất: câu viết tên ô trước, số trong ngoặc, như mọi ô khác.
    [world => { row(world).current.deleted = true; }, /Chưa lưu Bảo hiểm của OLDU0000002 \(1\.000\.000 đ\): dòng này không còn trong sổ/],
    [world => { world.feeColumns = []; world.todayMonth = '2026-10-01'; }, /Chưa lưu Bảo hiểm 1\.000\.000 của OLDU0000002: bảng không còn cột này/]]) await withPage(async ({ page, world }) => {
    await type(page, old22(page), '1000000');
    await rowPrice(page, 12).click();
    await page.keyboard.press('Escape');
    await changed(page, world, () => change(world));
    assert.deepEqual([await count(page).count(), feeSets(world)], [0, []]);
    assert.match(await notice(page), said);
  }, differsFive);
  await withPage(async ({ page, world }) => {
    const cell = old22(page);
    await type(page, cell, '1000000');
    await away(page);
    await cell.focus();
    await changed(page, world, () => { row(world).current.unit_price_vnd = '91000000'; });
    assert.match(await question(page).innerText(), /Thành tiền 95\.000\.000 → 92\.000\.000\?/);
    assert.deepEqual([await typedMark(cell), sent(world)], [HELD('1.000.000'), []]);
  }, differsFive);
});

test('người khác vừa ghi đúng số đang chờ: sổ đã có số đó nên thôi chờ, không báo chưa lưu', async () => withPage(async ({ page, world }) => {
  await type(page, old22(page), '1000000');
  await rowPrice(page, 12).click();
  await page.keyboard.press('Escape');
  assert.equal(await count(page).innerText(), '1 phí chưa ghi');
  await changed(page, world, () => { world.legacy[1].fee_lines[0].amount_vnd = '1000000'; });
  assert.deepEqual([await typedMark(old22(page)), await count(page).count()], [BOOK('1.000.000'), 0]);
  const line = page.locator('.live-notice').first();
  assert.doesNotMatch(await line.count() ? await line.textContent() : '', /Bảo hiểm 1\.000\.000/);
}, differsFive));

test('giá vừa gõ của dòng đó bị từ chối lúc đang nhấn Đồng ý: Thành tiền sau khi ghi đã khác câu vừa đọc nên trang hỏi lại, chưa gửi', async () => withPage(async ({ page, world }) => {
  const cell = old22(page), slow = await gate(page, '/api/v7/legacy/edit'), before = structuredClone(world.legacy[1]);
  await type(page, cell, '1000000');
  await page.locator('td[data-kind="legacy"][data-id="22"][data-field="unit_price_vnd"]').click();
  await page.keyboard.type('91000000');
  await page.keyboard.press('Enter');
  await slow.arrived;
  await cell.focus();
  await pressYesWhileRefused(page, world, slow);
  assert.deepEqual([feeSets(world), world.legacy[1]], [[], before]);
  assert.match(await question(page).innerText(), ASKED);
}, differsFive));

test('hai phí chờ trên cùng một dòng: đồng ý phí này thì câu hỏi của phí kia tính theo Thành tiền mới; đóng tab lúc còn chờ thì trình duyệt hỏi', async () => withPage(async ({ page, world }) => {
  const neo = fee(page, 'legacy:22', 1), cell = old22(page);
  await type(page, cell, '1000000');
  await type(page, neo, '400000');
  await away(page);
  assert.equal(await count(page).innerText(), '2 phí chưa ghi');
  await cell.focus();
  await question(page).locator('.price-yes').click();
  await settled(page);
  await neo.focus();
  assert.match(await question(page).innerText(), /Thành tiền 91\.000\.000 → 91\.400\.000\?\s+Neo \+400\.000/);
  assert.doesNotMatch(await question(page).innerText(), /chênh/);
  const blocked = () => page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); dispatchEvent(event); return event.defaultPrevented; });
  assert.equal(await blocked(), true);
  await question(page).locator('.price-yes').click();
  await settled(page);
  assert.deepEqual([await blocked(), bookOf(world), feeSets(world).length], [false, ['1000000+400000', '91400000'], 2]);
}, world => { differsFive(world); world.feeColumns = [1, 4]; }));

// Từng có hộp giữa màn: lệnh trước lưu xong, sổ vẽ lại lúc hộp còn mở thì trả lời xong con trỏ về đúng dòng cũ, phí của dòng dưới gõ đè lên khoản vừa ghi.
test('gõ phí dọc cột ở ba dòng sổ gốc lệch, lệnh trước lưu xong và sổ vẽ lại giữa chừng: mỗi số vào đúng dòng, Đồng ý từng ô ghi đúng số', async () => {
  for (const redraw of ['lúc ô còn mở', 'ngay sau Enter', 'lúc câu hỏi còn mở']) await withPage(async ({ page, world }) => {
    const ids = [31, 32, 33], cells = ids.map(id => fee(page, `legacy:${id}`)), before = structuredClone(world.legacy), slow = await gate(page, '/api/v7/trips/price');
    const finish = async () => { slow.open(); await settled(page); await page.waitForTimeout(300); };
    await rowPrice(page, 12).click();
    await page.keyboard.type('41010000');
    await page.keyboard.press('Enter');
    await slow.arrived;
    await cells[0].click();
    await page.keyboard.type('500000');
    if (redraw === 'lúc ô còn mở') await finish();
    await page.keyboard.press('Enter');
    if (redraw === 'ngay sau Enter') await finish();
    for (const amount of ['700000', '900000']) { await page.keyboard.type(amount); await page.keyboard.press('Enter'); }
    const texts = ['500.000', '700.000', '900.000'];
    for (const [i, cell] of cells.entries()) assert.deepEqual(await typedMark(cell), HELD(texts[i]), `${redraw}: dòng ${ids[i]}`);
    assert.deepEqual([feeSets(world), world.legacy], [[], before], 'chưa đồng ý thì sổ chưa đổi');
    for (const [i, cell] of cells.entries()) {
      await cell.focus();
      if (!i && redraw === 'lúc câu hỏi còn mở') await finish();
      await question(page).getByRole('button', { name: 'Đồng ý' }).click();
      await settled(page);
      await page.waitForTimeout(100);
    }
    assert.deepEqual(world.legacy.map(row => row.fee_lines.map(line => line.amount_vnd).join('+')), ['500000', '700000', '900000'], redraw);
  }, world => {
    differsFive(world);
    const old = world.legacy[1];
    world.legacy = [31, 32, 33].map(id => ({ ...structuredClone(old), id, fee_lines: [], display: { ...old.display, row: id, container: `OLDU10000${id}` },
      current: { ...old.current, container: `OLDU10000${id}`, unit_price_vnd: '70000000', other_fee_vnd: null, counted_vnd: '69000000' } }));
  });
});

test('phí chưa ghi ở cột đang trống: ẩn cột trống hay thu hẹp cửa sổ thì cột đó ở lại, số còn chờ và không đè dấu hỏi; thôi chờ thì cột lại ẩn như thường', async () => {
  for (const how of ['bấm nút', 'thu hẹp']) await withPage(async ({ page, world }) => {
    const blank = fee(page, 'legacy:22', 1), others = () => page.locator('.trip-list tr[data-row="legacy-22"] td.fee.own').count(), all = await others();
    await type(page, blank, '1500000');
    await away(page);
    if (how === 'bấm nút') await page.locator('.fee-cols-toggle').click();
    else await page.setViewportSize({ width: 1000, height: 700 });
    await page.waitForTimeout(600);
    assert.ok(await others() < all, `${how}: cột trống khác có ẩn`);
    assert.deepEqual([await typedMark(blank), await count(page).innerText(), feeSets(world)], [HELD('1.500.000'), '1 phí chưa ghi', []], how);
    const [mark, edge] = await blank.evaluate(td => { const words = document.createRange(); words.selectNode(td.firstChild); const at = words.getBoundingClientRect();
      return [td.querySelector('.odd-q').getBoundingClientRect().left - at.right, at.left - td.getBoundingClientRect().left]; });
    assert.ok(mark >= 0 && edge >= 0, `${how}: dấu hỏi cách số ${mark}, số cách mép trái ${edge}`);
    await blank.focus();
    await question(page).getByRole('button', { name: 'Giữ nguyên' }).click();
    await away(page);
    await page.waitForTimeout(400);
    assert.equal(await blank.count(), 0, `${how}: thôi chờ thì cột trống ẩn`);
    assert.doesNotMatch(await page.locator('body').innerText(), /Chưa lưu/);
  }, world => { differsFive(world); world.feeColumns = [1, 2, 3, 4]; });
});

test('dòng đó còn khoản khác đang lưu từ khung Khác: Thành tiền sau khi ghi tính cả khoản ấy, câu hỏi không nêu chênh của sổ cũ', async () => withPage(async ({ page, world }) => {
  const slow = await gate(page, '/api/v7/trips/fees/add');
  await page.locator('td.fee-other[data-fee-target="legacy:22"]').click();
  await page.locator('.fee-drawer .fee-add-amount').fill('200000');
  await page.keyboard.press('Enter');
  await box(page).locator('.fee-yes').click();
  await slow.arrived;
  await page.keyboard.press('Escape');
  await type(page, old22(page), '1000000');
  await away(page);
  await old22(page).focus();
  assert.match(await question(page).innerText(), /Thành tiền 95\.000\.000 → 91\.200\.000\?\s+Bảo hiểm 300\.000 → 1\.000\.000\s/);
  assert.doesNotMatch(await question(page).innerText(), /chênh|đang lưu/);
  slow.open();
  await settled(page);
  assert.match(await question(page).innerText(), /Thành tiền 90\.500\.000 → 91\.200\.000\?/);
  assert.deepEqual([feeSets(world), await typedMark(old22(page))], [[], HELD('1.000.000')]);
}, differsFive));

// Lệnh của phí thứ nhất đang gửi thì sổ trên màn đã có khoản đó mà Thành tiền chưa tính lại: phần chênh không còn là chênh của sổ cũ, nên không nêu.
test('hai phí cùng chờ ở một dòng, đồng ý phí thứ nhất: câu hỏi phí thứ hai đúng Thành tiền trước → sau, chênh của sổ cũ chỉ nêu khi không khoản nào đang lưu', async () => withPage(async ({ page, world }) => {
  const slow = await gate(page, '/api/v7/trips/fees/set'), second = fee(page, 'legacy:22', 1), ask = async () => (await question(page).innerText()).replace(/\s+/g, ' ');
  await type(page, old22(page), '1000000');
  await type(page, second, '500000');
  await away(page);
  // Cả hai còn chờ: mỗi câu hỏi chỉ tính số của ô mình, chênh của sổ là 90.300.000 − 95.000.000.
  await second.focus();
  assert.match(await ask(), /Thành tiền 95\.000\.000 → 90\.800\.000\? Neo \+500\.000 · chênh của sổ cũ −4\.700\.000/);
  await old22(page).focus();
  assert.match((await question(page).innerText()), ASKED);
  await question(page).getByRole('button', { name: 'Đồng ý' }).click();
  await slow.arrived;
  await second.focus();
  await question(page).waitFor();
  const during = await ask();
  assert.match(during, /Thành tiền 95\.000\.000 → 91\.500\.000\?/);
  assert.doesNotMatch(during, /chênh|đang lưu/);
  slow.open();
  await settled(page);
  await second.focus();
  await page.waitForTimeout(300);
  assert.equal(feeSets(world).length, 1, 'phí thứ hai chưa đồng ý thì chưa gửi');
  assert.deepEqual(bookOf(world), ['1000000', '91000000']);
}, world => { differsFive(world); world.feeColumns = [1, 4]; }));

// Máy không có Segoe UI thì chữ rộng hơn (máy Ubuntu của CI): cột nới ngay lúc số vừa chờ, không đợi sổ vẽ lại.
test('phí tám chữ số vừa chờ, ô kế đang mở: không đè dấu hỏi, không tràn mép ô, tiêu đề và dòng tổng thẳng cột, cả khi phông rộng hơn', async () => {
  for (const font of [null, 'Verdana, "DejaVu Sans", sans-serif']) for (const type_ of [4, 1]) await withPage(async ({ page }) => {
    if (font) {
      await page.addStyleTag({ content: `body, body * { font-family: ${font} !important; }` });
      await page.setViewportSize({ width: 1281, height: 720 });
      await page.waitForTimeout(500);
    }
    const cell = fee(page, 'legacy:22', type_), at = `${font ?? 'mặc định'}, cột ${type_}`;
    await type(page, cell, '11500000');
    await rowPrice(page, 12).click();
    await rowPrice(page, 12).click();
    assert.equal(await page.locator('.trip-list input:not([type=checkbox])').count(), 1, 'ô giá đang mở nên sổ chưa vẽ lại');
    const seen = await page.evaluate(where => {
      const td = document.querySelector(where), words = document.createRange(), box = td.getBoundingClientRect();
      words.selectNode(td.firstChild);
      const number = words.getBoundingClientRect(), index = td.cellIndex, table = td.closest('table');
      const widths = [...document.querySelectorAll(`.ledger-book col.col-${index}`)].map(col => col.style.width);
      return { mark: td.querySelector('.odd-q').getBoundingClientRect().left - number.right, edge: number.left - box.left, widths: new Set(widths).size, over: table.scrollWidth - table.clientWidth };
    }, cell.at);
    assert.ok(seen.mark >= 0 && seen.edge >= 0 && seen.widths === 1, `${at}: ${JSON.stringify(seen)}`);
  }, world => { differsFive(world); world.feeColumns = [1, 2, 3, 4]; });
});

// Màn 1000px: bảng đang vừa khung, cột phí nới thêm là phải chuyển sang cuộn ngang, mà đang gõ ô khác thì chưa vẽ lại được.
test('màn 1000px, phí chín chữ số, ô kế đang mở: dấu hỏi không đè số ở một hay hai cột; bảng vẫn trong khung, ô đang gõ còn nguyên; vẽ lại vẫn không đè', async () => {
  for (const font of [null, 'Verdana, "DejaVu Sans", sans-serif']) for (const types of [[4], [4, 1]]) await withPage(async ({ page, world }) => {
    if (font) await page.addStyleTag({ content: `body, body * { font-family: ${font} !important; }` });
    // Phông rộng hay hai cột phí thì ở 1000px bảng đã cuộn ngang sẵn: lấy bề rộng nhỏ nhất mà bảng còn vừa khung.
    let wide = 990;
    do { wide += 10; await page.setViewportSize({ width: wide, height: 800 }); await page.waitForTimeout(350); } while (await page.locator('.ledger-book.fee-over').count() && wide < 1300);
    assert.equal(await page.locator('.ledger-book.fee-over').count(), 0, 'lúc đầu bảng vừa khung');
    const seen = () => page.evaluate(wheres => wheres.map(where => {
      const td = document.querySelector(where), words = document.createRange(), box = td.getBoundingClientRect(), table = td.closest('table');
      words.selectNode(td.firstChild);
      const number = words.getBoundingClientRect();
      return { mark: td.querySelector('.odd-q').getBoundingClientRect().left - number.right, edge: number.left - box.left, widths: new Set([...document.querySelectorAll(`.ledger-book col.col-${td.cellIndex}`)].map(col => col.style.width)).size,
        over: table.closest('.fee-over') ? 0 : Math.round(table.getBoundingClientRect().right - document.querySelector('.ledger-book').getBoundingClientRect().right) };
    }), types.map(kind => fee(page, 'legacy:22', kind).at));
    const fits = (list, when) => { for (const one of list) assert.ok(one.mark >= 0 && one.edge >= 0 && one.widths === 1 && one.over <= 0, `${font ?? 'mặc định'} ${wide}px ${types} ${when}: ${JSON.stringify(list)}`); };
    for (const kind of types) await type(page, fee(page, 'legacy:22', kind), '111500000');
    await rowPrice(page, 12).click();
    await page.keyboard.type('4');
    fits(await seen(), 'đang gõ ô khác');
    assert.equal(await page.evaluate(() => document.activeElement.value), '4', 'ô đang gõ còn nguyên');
    await page.keyboard.press('Escape');
    await away(page);
    await page.waitForTimeout(600);
    fits(await seen(), 'đã vẽ lại');
    assert.deepEqual([feeSets(world), await page.locator('.ledger-book.fee-over').count()], [[], 1], 'vẽ lại thì bảng cuộn ngang');
  }, world => { differsFive(world); world.feeColumns = types; if (types.length > 1) world.legacy[1].fee_lines.push({ id: 812, fee_type_id: 1, amount_vnd: '200000', note: null }); });
});

test('chép ô đang chờ ra số của sổ; Debit note nói còn phí chưa ghi; số tám chữ số không đè dấu hỏi', async () => withPage(async ({ page }) => {
  const cell = old22(page);
  await type(page, cell, '11500000');
  const gap = () => cell.evaluate(td => { const words = document.createRange(); words.selectNode(td.firstChild); return [td.querySelector('.odd-q').getBoundingClientRect().left - words.getBoundingClientRect().right, words.getBoundingClientRect().left - td.getBoundingClientRect().left]; });
  // Đang mở ô khác nên sổ chưa vẽ lại (cột chưa nới), rồi khi đã vẽ lại.
  for (const leave of [() => rowPrice(page, 12).click(), () => away(page)]) {
    await leave();
    await page.waitForTimeout(300);
    const [mark, edge] = await gap();
    assert.ok(mark >= 0 && edge >= 0, `dấu hỏi cách số ${mark}, số cách mép trái ${edge}`);
  }
  await cell.focus();
  await page.evaluate(() => document.addEventListener('copy', event => { window.copied = event.clipboardData.getData('text/plain'); }, { once: true }));
  await page.keyboard.press('Control+C');
  assert.equal(await page.evaluate(() => window.copied), '300000');
  assert.match(await notice(page), /Còn 1 phí chưa ghi\./);
  await page.locator('#thang-2026-09 .debit-open').click();
  await page.locator('.dn4-table table').waitFor();
  assert.match(await page.locator('.debit-dialog .dn4-foot strong').innerText(), /1 phí chưa ghi/);
}, world => { differsFive(world); world.feeColumns = [1, 2, 3, 4]; world.debitConfig = { ...require('./debit-note-config-thu.js'), template: 'v4' }; }));

// ---- Chỗ để về (NHAP-LIEU-01): ô Khác và lượt ghé số chờ không làm chỗ đang chép dở quên thứ tự trên giấy hay cột của nó. ----
const otherCell = (page, row) => page.locator(`td.fee-other[data-fee-target="${row}"]`);
const priceSets = world => sent(world).filter(([path]) => path === 'trips/price').map(([, id, value]) => [id, value]);
const agree = page => question(page).getByRole('button', { name: 'Đồng ý' }).click();
const passOther = async page => { await otherCell(page, 'trip:11').click(); await page.keyboard.press('Escape'); };
// Đồng nghiệp thêm một chuyến ngày `event_date`, trang được báo rồi đọc lại.
const colleagueAdds = async (page, world, event_date) => {
  const { reads } = world;
  world.trips.push({ ...world.trips[1], id: 16, container: 'DEMU1234516', event_date });
  world.version += 1;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers: null } })));
  for (const end = Date.now() + 5000; world.reads === reads && Date.now() < end;) await page.waitForTimeout(50);
  await settled(page);
  await page.locator('tr[data-row="trip-16"]').waitFor();
};
const typePrice = async (page, amount) => { await page.keyboard.type(amount); await page.keyboard.press('Enter'); };

test('chuyến mới chen dưới chỗ đang chép, rồi qua ô Khác mới trả lời phí đang chờ: gõ tiếp tới chuyến chen thì dừng, không giá nào vào chuyến đó', async () => withPage(async ({ page, world }) => {
  const cell = old22(page), typed = [[12, '41010000'], [13, '41020000'], [14, '41030000']];
  await type(page, cell, '1000000');
  await rowPrice(page, 12).click();
  for (const [, amount] of typed) await typePrice(page, amount);   // gõ liền ba giá: chỗ đang chép chỉ còn một, ở chuyến 15
  await settled(page);
  await colleagueAdds(page, world, '2026-09-20');   // dưới chuyến 15, đoạn chưa gõ
  await passOther(page);
  await page.keyboard.press('ArrowDown');
  await cell.click();
  await agree(page);
  await settled(page);
  assert.equal(await standing(page), 'trip-15 unit_price_vnd');
  await typePrice(page, '41080000');
  await typePrice(page, '41090000');
  await settled(page);
  assert.deepEqual(priceSets(world), [...typed, [15, '41080000']]);
  assert.match(await page.locator('.subtotal-note').innerText(), /41\.090\.000/);
}, differsFive));

test('đang chọn ô giá, ghé phí đang chờ, qua ô Khác rồi ghé lại và trả lời mà phải dừng: số gõ sau là giá, không phải phí', async () => withPage(async ({ page, world }) => {
  const cell = old22(page);
  await type(page, cell, '1000000');   // cột gõ gần nhất là phí
  await rowPrice(page, 13).click();    // chỗ chép: ô giá, chưa gõ
  await cell.click();
  await passOther(page);
  await colleagueAdds(page, world, '2026-09-16');   // ngay trên chuyến 13: trả lời xong phải dừng
  await cell.click();
  await agree(page);
  await settled(page);
  await typePrice(page, '41030000');
  assert.match(await page.locator('.subtotal-note').innerText(), /41\.030\.000/);
  await rowPrice(page, 14).click();   // số giá theo tay bấm vào ô giá
  assert.equal((await rowPrice(page, 14).evaluate(td => td.querySelector('input')?.value ?? '')).replace(/\D/g, ''), '41030000');
  assert.deepEqual(priceSets(world), []);
}, differsFive));

test('dòng sổ gốc không lệch và ô Nội địa của dòng lệch: gõ phí rồi rời ô là lưu ngay, không chờ', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'legacy:22', 'domestic'), '800000');
  await away(page);
  await settled(page);
  world.legacy[1].current.counted_vnd = '90300000';
  world.version += 1;
  await page.reload();
  await type(page, old22(page), '1000000');
  await away(page);
  await settled(page);
  assert.deepEqual([sent(world), await count(page).count()], [[['legacy/edit', 22, '800000'], ['trips/fees/set', 22, '1000000']], 0]);
}, world => { differs(world); withDomestic(world); }));
