/* Trình duyệt (Playwright): số vừa gõ ở Sổ khách bị mất, bị cắt hoặc ghi đè số của người khác (thẻ v338, v346; SUA-LOI-01).
 * Test tái hiện, viết trước bản sửa: mỗi ca đỏ vì đúng một lỗi.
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
  world.legacy[1].fee_lines[0].id = 521;   // id khoản là duy nhất: 501 đã dùng ở chuyến 11
  setup(world);
});
const price = (page, id) => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
const neo = (page, id) => page.locator(`td.fee.own[data-fee-target="trip:${id}"][data-fee-type="1"]`);
const other = (page, id) => page.locator(`td.fee-other[data-fee-target="trip:${id}"]`);
const body = (world, path) => posts(world).filter(([url]) => url === `/api/v7/${path}`).map(([, sent]) => sent);
const neos = world => body(world, 'trips/fees/set').map(sent => [sent.target.trip_id, sent.amount_vnd]);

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

// Ô phí không tự bỏ dấu cách giữa số, như ô Đơn giá và ô tiền phiếu thu. Ô nhập đổi chỗ xuống dòng thành dấu cách: cắt đi là
// ghép hai ô dán thành một số, kể cả khi mỗi ô đã ngăn nghìn bằng dấu cách. Ba ô nhận số phí: ô cột riêng, khoản mới, khoản đang sửa.
const TWO_CELLS = ['300 000\r\n200 000\r\n', '300\n200', '300000\n200000', '300000\t200000'];
const REFUSED = 'Số có dấu cách. Gõ như 300.000.';
// Một ô chép từ Excel (xuống dòng cuối, có hay không kèm ảnh), ngăn nghìn bằng chấm hay phẩy, số âm: vẫn ghi như trước.
const ONE_CELL = [['350000\r\n', false, '350000'], ['350000\r\n', true, '350000'], ['350.000', false, '350000'], ['350,000', false, '350000'],
  ['-200.000', false, '-200000', true], ['- 200.000', false, '-200000', true]];
// Thêm cho chuyến 11 khoản Neo 150.000 (cột riêng) và khoản Giảm trừ −100.000 (cột riêng thứ hai, nhận số âm).
const feeSetup = world => {
  world.feeColumns = [1, 8];
  Object.assign(world.trips[0], { other_fee_vnd: '750000', amount_vnd: '50750000', fee_lines: [...world.trips[0].fee_lines,
    { id: 503, fee_type_id: 8, amount_vnd: '-100000', note: null }, { id: 504, fee_type_id: 1, amount_vnd: '150000', note: null }] });
};
const ownCell = (page, negative) => page.locator(`td.fee.own[data-fee-target="trip:11"][data-fee-type="${negative ? 8 : 1}"]`);
const OWN = { name: 'ô cột riêng', said: '.cell-error',
  field: async (page, negative) => { await ownCell(page, negative).click(); return ownCell(page, negative).locator('input'); } };
const FEE_FIELDS = [OWN,
  { name: 'khoản mới', said: 'p.fee-error[role="alert"]', field: async (page, negative) => {
    await other(page, 11).click();
    if (negative) await page.locator('.fee-add-type').selectOption('8');
    return page.locator('.fee-add-amount');
  } },
  { name: 'sửa khoản', said: 'p.fee-error[role="alert"]', field: async (page, negative) => {
    await other(page, 11).click();
    await page.locator(`.fee-amt[data-line="${negative ? 503 : 501}"]`).click();
    return page.locator('.fee-line-amount');
  } },
];
const words = text => text.trim().split(/\s+/);
const sentAmounts = world => posts(world).map(([, sent]) => sent.amount_vnd);
const shown = async (page, said) => (await page.locator(said).allInnerTexts()).join('');
// Ô còn mở, còn nguyên chữ đã dán, có câu báo, chưa lệnh nào đi.
async function refused(page, world, input, said, text) {
  await settled(page);
  assert.equal(await input.count(), 1, `ô đã đóng: ${JSON.stringify(text)}`);
  assert.deepEqual([words(await input.inputValue()), await shown(page, said), posts(world)], [words(text), REFUSED, []], JSON.stringify(text));
}

for (const { name, said, field } of FEE_FIELDS) {
  test(`dán hai ô vào ${name} rồi Enter: không ghi, báo, ô còn mở với chữ đã dán`, async () => {
    for (const text of TWO_CELLS) await withPage(async ({ page, world }) => {
      const input = await field(page);
      await paste(page, text);
      await page.keyboard.press('Enter');
      await refused(page, world, input, said, text);
    }, feeSetup);
  });
  test(`${name}: bị từ chối rồi gõ số đúng và Enter thì ghi đúng số đó`, async () => withPage(async ({ page, world }) => {
    const input = await field(page);
    await paste(page, TWO_CELLS[0]);
    await page.keyboard.press('Enter');
    await refused(page, world, input, said, TWO_CELLS[0]);
    await input.fill('250.000');
    await input.press('Enter');
    await settled(page);
    assert.deepEqual(sentAmounts(world), ['250000']);
  }, feeSetup));
  test(`dán một ô vào ${name} rồi Enter: ghi đúng số, không báo`, async () => {
    for (const [text, picture, amount, negative] of ONE_CELL) await withPage(async ({ page, world }) => {
      await field(page, negative);
      await paste(page, text, picture);
      await page.keyboard.press('Enter');
      await settled(page);
      assert.deepEqual([sentAmounts(world), await shown(page, said)], [[amount], ''], JSON.stringify([text, picture]));
      assert.equal(await page.locator('.entry-drawer').isVisible(), false);
    }, feeSetup);
  });
}

for (const [how, leave] of [['Tab', page => page.keyboard.press('Tab')], ['bấm ra ngoài', page => page.locator('.book-head').click()]]) {
  test(`dán hai ô vào ô cột riêng đang có 150.000 rồi ${how}: không ghi, báo, ô còn mở`, async () => withPage(async ({ page, world }) => {
    assert.equal((await ownCell(page).innerText()).trim(), '150.000');
    const input = await OWN.field(page);
    await paste(page, TWO_CELLS[0]);
    await leave(page);
    await refused(page, world, input, OWN.said, TWO_CELLS[0]);
  }, feeSetup));
}
test('ô cột riêng bị từ chối rồi Esc: số cũ trở lại, không ghi gì', async () => withPage(async ({ page, world }) => {
  const input = await OWN.field(page);
  await paste(page, TWO_CELLS[0]);
  await page.keyboard.press('Enter');
  await refused(page, world, input, OWN.said, TWO_CELLS[0]);
  await page.keyboard.press('Escape');
  await settled(page);
  assert.deepEqual([await input.count(), (await ownCell(page).innerText()).trim(), posts(world)], [0, '150.000', []]);
}, feeSetup));

// Câu báo đứng cạnh ô, cùng hàng. Treo dưới ô thì dòng cuối bị thẻ cắt, và giữa ô phí dòng dưới là câu báo: bấm vào đó lại vào ô của
// chuyến trên, số gõ nhầm chuyến.
const threeTrips = world => { world.feeColumns = [1]; world.trips = [11, 12, 13].map(id => ({ ...world.trips[0], id, container: `DEMU00000${id}`, fee_lines: [] })); };
const feeAt = (page, id) => page.locator(`td.fee.own[data-fee-target="trip:${id}"][data-fee-type="1"]`);
for (const [row, fromEnd] of [['dòng cuối', 1], ['dòng trên dòng cuối', 2]]) {
  test(`câu báo ở ô cột riêng, ${row}: không bị thẻ cắt, không che ô dòng dưới`, async () => withPage(async ({ page, world }) => {
    await page.setViewportSize({ width: 1280, height: 560 });
    const ids = await page.locator('td.fee.own[data-fee-type="1"]').evaluateAll(cells => cells.map(td => Number(td.dataset.feeTarget.split(':')[1])));
    const id = ids.at(-fromEnd);
    await feeAt(page, id).click();
    await paste(page, TWO_CELLS[0]);
    await page.keyboard.press('Enter');
    await settled(page);
    const message = feeAt(page, id).locator('.cell-error');
    const box = await message.boundingBox(), card = await message.evaluate(e => e.closest('.trip-card').getBoundingClientRect().toJSON());
    assert.ok(box.x >= card.left && box.y + box.height <= card.bottom, `câu báo bị thẻ cắt: ${JSON.stringify({ box, card })}`);
    if (fromEnd === 1) return;
    const below = feeAt(page, ids.at(-1)), at = await below.boundingBox();
    assert.ok(box.y + box.height <= at.y + 1, `câu báo lấn xuống dòng dưới: ${JSON.stringify({ box, at })}`);
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await settled(page);
    assert.deepEqual([await page.evaluate(() => document.activeElement.closest('td')?.dataset.feeTarget), posts(world)], [`trip:${ids.at(-1)}`, []]);
  }, threeTrips));
}
