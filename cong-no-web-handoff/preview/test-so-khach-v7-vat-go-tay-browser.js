/* Trình duyệt (Playwright) cho VAT-GO-TAY-01 (specs/v7-so-vat.md): tháng sổ đã tự cộng VAT mà gõ khoản phụ phí đúng bằng VAT thì hỏi trước khi
 * ghi, ở mọi chỗ gõ phụ phí: ô cột riêng, hộp phụ phí (thêm, sửa số, thêm cho nhiều chuyến), dán cả cột. Máy chủ giả, dữ liệu giả. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, settled } = require('./so-khach-v7-browser-world');

// Chuyến 11 giá 50 triệu, dòng sổ gốc 22 giá 90 triệu và phí 3 triệu; VAT 8% trên đơn giá từ tháng 9: 4 triệu và 7,2 triệu.
function vatWorld(world, base = 'price') {
  Object.assign(world, { todayMonth: '2026-09-01', feeColumns: [1, 2], vat: base && [{ from_month: '2026-09-01', base, rate_pct: 8 }] });
  if (base) Object.assign(world.trips[0], { vat_vnd: '4000000', amount_vnd: '54000000' });
}
const withPage = (run, setup = vatWorld) => openPage(run, world => setup(world));
const TRIP = 'trip:11', OLD = 'legacy:22', NEO = 1;
const own = (page, target = TRIP, type = NEO) => page.locator(`td.fee.own[data-fee-target="${target}"][data-fee-type="${type}"]`);
const sent = world => world.requests.filter(item => /\/trips\/(fees\/|price)/.test(item.path)).map(({ path, body }) => [path.split('/v7/trips/')[1], body.amount_vnd ?? body.unit_price_vnd]);
const ask = page => page.locator('.price-ask'), box = page => page.locator('.fee-confirm');
const standing = page => page.evaluate(() => document.activeElement?.className.split(' ')[0]);
async function type(page, amount, key = 'Enter', target = TRIP) {
  await own(page, target).focus();
  await page.keyboard.type(amount);
  await page.keyboard.press(key);
}

test('ô cột riêng: số đúng bằng VAT thì hỏi ngay dưới dòng, chưa gửi; Không ghi trả ô như cũ; 10% đơn giá và dòng sổ gốc cũng hỏi', async () => {
  for (const [target, amount, shown] of [[TRIP, '4000000', '4.000.000'], [TRIP, '5000000', '5.000.000'], [OLD, '7200000', '7.200.000']]) await withPage(async ({ page, world }) => {
    await type(page, amount, 'Enter', target);
    assert.equal((await ask(page).innerText()).trim(), `${shown} đ trông như tiền VAT. Sổ đã tự cộng VAT rồi, ghi thêm có thể là tính hai lần. Không ghi Ghi ${shown} đ`);
    assert.equal(await ask(page).evaluate(row => row.previousElementSibling.dataset.row), target.replace(':', '-'));
    assert.equal(await standing(page), 'price-no');
    await page.locator('.price-no').click();
    assert.deepEqual([await ask(page).count(), await own(page, target).innerText(), await own(page, target).evaluate(td => td === document.activeElement)], [0, '', true]);
    await settled(page);
    assert.deepEqual(sent(world), []);
  });
});

test('ô cột riêng: gõ theo đà (Enter, Tab, phím cách, gõ tiếp ô sau) không ghi VAT lần hai', async () => {
  for (const keys of [['Enter', 'Enter'], ['Tab', 'Enter'], ['Tab', 'Space'], ['Shift+Tab', 'Enter'], ['Tab', 'Tab', 'Enter'], ['Tab', '300000', 'Tab', 'Enter'], ['Enter', 'ArrowRight', 'Tab', 'Enter'],
    ['Enter', 'Escape']]) await withPage(async ({ page, world }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await type(page, '4000000', keys[0]);
    for (const key of keys.slice(1)) await (/^\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key));
    await settled(page);
    assert.deepEqual([sent(world), await own(page).innerText(), await ask(page).count(), errors], [[], '', 0, []], keys.join(' '));
  });
});

test('ô cột riêng: cố ý thì ghi được bằng chuột hay phím → rồi Enter, đúng một lệnh; bấm lại vào ô là sửa tiếp, số thường lưu ngay', async () => {
  for (const act of [page => page.locator('.price-yes').click(), async page => { await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); }])
    for (const key of ['Enter', 'Tab']) await withPage(async ({ page, world }) => {
      await type(page, '4000000', key);
      await act(page);
      await settled(page);
      assert.deepEqual([sent(world), await own(page).innerText()], [[['fees/set', '4000000']], '4.000.000']);
    });
  await withPage(async ({ page, world }) => {
    await type(page, '4000000');
    await own(page).locator('input').click();
    assert.equal(await ask(page).count(), 0);
    await page.keyboard.press('Control+a');
    await page.keyboard.type('400000');
    await page.keyboard.press('Enter');
    await settled(page);
    assert.deepEqual(sent(world), [['fees/set', '400000']]);
  });
});

test('gõ giá rồi gõ luôn VAT khi lệnh giá còn đang ghi: hỏi theo giá vừa gõ; lệnh giá xong, câu hỏi còn nguyên', async () => withPage(async ({ page, world }) => {
  let release;
  const gate = new Promise(done => { release = done; });
  await page.route(url => url.pathname === '/api/v7/trips/price', async route => { await gate; await route.continue(); });
  await page.locator('td.editable[data-trip="11"]').focus();
  await page.keyboard.type('60000000');
  await page.keyboard.press('Tab');
  await type(page, '4800000');
  assert.match(await ask(page).innerText(), /^4\.800\.000 đ trông như tiền VAT/);
  const saved = page.waitForResponse(reply => new URL(reply.url()).pathname === '/api/v7/ledger');
  release();
  await saved;
  await page.waitForTimeout(100);
  assert.deepEqual([await ask(page).count(), await standing(page)], [1, 'price-no']);
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([sent(world), await own(page).innerText()], [[['price', '60000000']], '']);
}));

test('không hỏi khi sổ chưa tính VAT, hay số không giống VAT', async () => {
  await withPage(async ({ page, world }) => {
    await type(page, '4000000');
    await settled(page);
    assert.deepEqual([await ask(page).count(), sent(world)], [0, [['fees/set', '4000000']]]);
  }, world => vatWorld(world, null));
  await withPage(async ({ page, world }) => {
    await type(page, '1200000');
    await settled(page);
    assert.deepEqual([await ask(page).count(), sent(world)], [0, [['fees/set', '1200000']]]);
  });
});

const openBox = async page => { await page.locator(`td.fee-other[data-fee-target="${TRIP}"]`).click(); await page.locator('.fee-add-amount').waitFor(); };
test('hộp phụ phí: thêm khoản bằng VAT thì hỏi; Thôi không gửi, số vừa gõ còn đó; Ghi thì gửi một lệnh', async () => withPage(async ({ page, world }) => {
  await openBox(page);
  await page.locator('.fee-add-amount').fill('4000000');
  await page.keyboard.press('Enter');
  await box(page).waitFor();
  assert.match(await box(page).innerText(), /^Tính VAT hai lần\?\s+4\.000\.000 đ trông như tiền VAT\..*hai lần\.\s+Thôi\s*Ghi 4\.000\.000 đ$/s);
  await page.waitForFunction(() => document.activeElement?.className === 'fee-no');
  await page.keyboard.press('Enter');
  await box(page).waitFor({ state: 'hidden' });
  assert.deepEqual([sent(world), await page.locator('.fee-add-amount').inputValue()], [[], '4000000']);
  await page.locator('.fee-add [type="submit"]').click();
  await box(page).locator('.fee-yes').click();
  await settled(page);
  assert.deepEqual(sent(world), [['fees/add', '4000000']]);
}));

test('hộp phụ phí: sửa số một khoản thành 10% đơn giá thì hỏi; đổi ghi chú của khoản đã bằng VAT thì không', async () => withPage(async ({ page, world }) => {
  await openBox(page);
  await page.locator('.fee-line-note').fill('ghi chú mới');
  await page.keyboard.press('Tab');
  await settled(page);
  assert.equal(await box(page).isVisible(), false);
  await page.locator('.fee-amt').click();
  await page.locator('.fee-line-amount').fill('5000000');
  await page.keyboard.press('Enter');
  await box(page).waitFor();
  await box(page).locator('.fee-no').click();
  await settled(page);
  assert.deepEqual(sent(world), [['fees/replace', '4000000']]);
}, world => {
  vatWorld(world);
  Object.assign(world.trips[0], { other_fee_vnd: '4000000', amount_vnd: '58000000', fee_lines: [{ id: 610, fee_type_id: 7, amount_vnd: '4000000', note: null }] });
}));

const second = world => { vatWorld(world); world.trips.push({ ...world.trips[0], id: 12, container: 'DEMU7654321', unit_price_vnd: '70000000', vat_vnd: '5600000', amount_vnd: '75600000' }); };
test('thêm một khoản cho nhiều chuyến: nêu chuyến nào trùng VAT; Thôi thì không chuyến nào bị ghi', async () => withPage(async ({ page, world }) => {
  for (const id of [11, 12]) await page.locator(`tr[data-row="trip-${id}"] input[type="checkbox"]`).check();
  await page.locator('.fee-batch').click();
  await page.locator('.fee-add-amount').fill('4000000');
  await page.keyboard.press('Enter');
  await box(page).waitFor();
  assert.match(await box(page).innerText(), /1 trong 2 chuyến: DEMU1234567\s/);
  await box(page).locator('.fee-no').click();
  await settled(page);
  assert.deepEqual(sent(world), []);
}, second));

test('dán cả cột phụ phí: khung xem lại nêu số nào trông như VAT, đứng ở Thôi, chưa gửi gì', async () => withPage(async ({ page, world }) => {
  await own(page).focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '4000000\n300000');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const text = await page.locator('.paste-review').innerText();
  assert.match(text, /Lưu ý: 1 số trông như VAT sổ đã tự cộng, có thể là tính hai lần\./);
  assert.match(text, /DEMU1234567 · .* → 4\.000\.000 đ\s*trông như VAT sổ đã tự cộng/);
  assert.doesNotMatch(text, /300\.000 đ\s*trông như VAT/);
  assert.equal(await standing(page), 'paste-cancel');
  assert.deepEqual(sent(world), []);
}, second));
