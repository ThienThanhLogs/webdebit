const assert = require('node:assert/strict');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

test('revealing rows and changing drawing preserve the selected table order', async () => {
  const browser = await launchShared();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.setContent('<main id="screen"></main>');
  for (const file of ['cong-no-format.js', 'hoi-dap-man-hinh.js', 'hoi-dap-man.js']) await page.addScriptTag({ path: path.join(__dirname, file) });
  await page.evaluate(() => document.querySelector('#screen').append(globalThis.HoiDapMan.ve({
    loai: 'bang', tieu_de: 'Customers', con: 0,
    cot: [{ nhan: 'Name', kieu: 'chu' }, { nhan: 'Debt', kieu: 'tien' }],
    dong: Array.from({ length: 60 }, (_, i) => [`K${i}`, i])
  })));
  await page.getByRole('button', { name: 'Debt', exact: true }).click();
  assert.equal(await page.locator('tbody tr').first().locator('td').first().textContent(), 'K59');
  await page.getByRole('button', { name: 'Xem tiếp', exact: true }).click();
  assert.equal(await page.locator('tbody tr').count(), 60);
  assert.equal(await page.locator('tbody tr').first().locator('td').first().textContent(), 'K59');
  assert.equal(await page.locator('th').nth(1).getAttribute('aria-sort'), 'descending');
  await page.getByLabel('Cách vẽ').selectOption('duong');
  assert.match(await page.locator('.hdm-duong-chu li').first().textContent(), /^K59:/);
  await page.getByLabel('Cách vẽ').selectOption('bang');
  assert.equal(await page.locator('tbody tr').first().locator('td').first().textContent(), 'K59');
  await context.close();
});

test('changing drawing keeps rows; reveal passes 12 without network', async () => {
  const browser = await launchShared();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.setContent('<main class="hdt"><div id="screen"></div></main>');
  for (const file of ['cong-no-theme.css', 'hoi-dap-trang.css', 'hoi-dap-man.css']) await page.addStyleTag({ path: path.join(__dirname, file) });
  for (const file of ['cong-no-format.js', 'hoi-dap-man-hinh.js', 'hoi-dap-man.js']) await page.addScriptTag({ path: path.join(__dirname, file) });
  const rows = Array.from({ length: 27 }, (_, i) => [`KHACH THU ${i}`, i === 2 ? null : (i - 1) * 1000]);
  const source = { loai: 'cot', tieu_de: 'Khách thử', cot: [{ nhan: 'Khách', kieu: 'chu' }, { nhan: 'Nợ', kieu: 'tien' }], dong: rows, con: 0 };
  await page.evaluate(man => { globalThis.testMan = man; document.querySelector('#screen').append(globalThis.HoiDapMan.ve(man)); }, source);
  assert.equal(await page.locator('.hdm-cot li').count(), 12);
  await page.getByRole('button', { name: 'Xem tiếp', exact: true }).click();
  assert.equal(await page.locator('.hdm-cot li').count(), 24);
  await page.getByLabel('Cách vẽ').selectOption('duong');
  const drawing = await page.locator('.hdm-duong svg').boundingBox();
  assert.ok(drawing.width >= 300 && drawing.height > 100, JSON.stringify(drawing));
  assert.equal(await page.locator('.hdm-duong-chu li').count(), 24);
  assert.equal(await page.locator('.hdm-duong circle').count(), 23);
  assert.equal((await page.locator('.hdm-duong path').getAttribute('d')).match(/M/g).length, 2);
  await page.getByLabel('Cách vẽ').selectOption('doc');
  assert.equal(await page.locator('.hdm-cot-doc li').count(), 24);
  assert.equal(await page.locator('.hdm-cot-doc .am').count(), 1);
  await page.getByLabel('Cách vẽ').selectOption('bang');
  assert.equal(await page.locator('tbody tr').count(), 24);
  await page.getByRole('button', { name: 'Xem tiếp', exact: true }).click();
  assert.equal(await page.locator('tbody tr').count(), 27);
  assert.equal(await page.getByRole('button', { name: 'Xem tiếp', exact: true }).isVisible(), false);
  assert.deepEqual(await page.evaluate(() => globalThis.testMan), source);
  await context.close();
});
