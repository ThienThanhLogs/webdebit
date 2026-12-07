const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { withPage, settled } = require('./so-khach-v7-browser-world');
const config = require('../web/debit-note-config.default.json');

const setup = world => {
  world.debitConfig = { ...config, template: 'v4' };
  world.legacy[0].current = { ...world.legacy[0].current, origin: 'Kho A' };
  world.legacy[1].current = { ...world.legacy[1].current, origin: 'Kho B' };
  world.trips[0].origin = 'Kho A';
  world.trips.push({ ...world.trips[0], id: 999, month: '2026-08-01', event_date: '2026-08-02', origin: 'Kho C' });
};

test('Warehouse preview, Excel and print share selection; all/month/reopen restore safe defaults', async () => withPage(async ({ page, world }) => {
  await settled(page);
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog'), origin = dialog.getByLabel('Kho / Nơi đóng hàng');
  const view = page.frameLocator('.debit-preview');
  await view.locator('[data-page]').first().waitFor();
  await dialog.locator('[name="accountStatus"]').check();
  await origin.selectOption({ label: 'Kho B' });
  assert.match(await dialog.locator('.debit-status').innerText(), /^Kho B · 1 container/);
  assert.equal(await view.locator('[data-row]').count(), 1);
  assert.equal(await dialog.locator('[name="accountStatus"]').isDisabled(), true);
  assert.doesNotMatch(await view.locator('[data-blk="BOTTOM"]').innerText(), /ACCOUNT STATUS/);
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.locator('.debit-excel').click()]);
  assert.match(download.suggestedFilename(), /-Kho-B\.xlsx$/);
  const bytes = fs.readFileSync(await download.path());
  assert.equal(bytes.subarray(0, 2).toString(), 'PK');
  const xml = bytes.toString('utf8'); // The existing writer uses uncompressed ZIP entries.
  assert.match(xml, /OLDU0000002/);
  assert.doesNotMatch(xml, /OLDU0000001|DEMU1234567|ACCOUNT STATUS/);
  assert.match(xml, /<v>93000000<\/v>/);
  await dialog.locator('.dn4-back').click();
  await page.evaluate(() => {
    const original = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get;
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get() {
      const win = original.call(this); win.print = () => {}; win.focus = () => {}; return win;
    } });
  });
  await dialog.locator('.debit-print').click();
  const printed = page.frameLocator('.debit-print-frame');
  await printed.locator('[data-row]').first().waitFor({ state: 'attached' });
  assert.equal(await printed.locator('[data-row]').count(), 1);
  assert.doesNotMatch(await printed.locator('[data-blk="BOTTOM"]').innerText(), /ACCOUNT STATUS/);
  await origin.selectOption('all');
  assert.equal(await dialog.locator('[name="accountStatus"]').isChecked(), true);
  assert.equal(await dialog.locator('[name="accountStatus"]').isDisabled(), false);
  assert.equal(await view.locator('[data-row]').count(), 3);
  await origin.selectOption({ label: 'Kho A' });
  await dialog.locator('.dn4-month').selectOption('2026-08');
  assert.equal(await origin.inputValue(), 'all');
  await dialog.locator('.debit-close').click();
  await page.locator('#thang-2026-09 .debit-open').click();
  assert.equal(await origin.inputValue(), 'all');
  await origin.focus();
  await page.keyboard.press('ArrowDown');
  assert.notEqual(await origin.inputValue(), 'all');
  await page.setViewportSize({ width: 390, height: 844 });
  await origin.selectOption({ label: 'Kho B' });
  const box = await origin.boundingBox();
  assert.ok(box.width > 0 && box.x >= 0 && box.x + box.width <= 390 && box.height >= 40);
  assert.deepEqual(world.requests, []);
}, setup));
