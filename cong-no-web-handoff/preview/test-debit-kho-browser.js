const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { withPage, settled } = require('./so-khach-v7-browser-world');
const config = require('./debit-note-config-thu.js');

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
  await dialog.locator('.dn4-look').click();   // xem bản in: tờ, Excel và bản in phải cùng một kho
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

// Người dùng 23/12/2026, "thiếu phần xuất theo kho rồi": ô Kho nằm ở đầu hộp, cạnh tháng, luôn thấy cả khi cuộn (DEBIT-THONG-TIN-IN-01 giữ ý này).
test('Màn rộng: ô Kho ở đầu hộp cạnh tháng; xuất một kho thì nói số dòng chưa ghi kho không nằm trong file; nhóm chưa có kho đứng cuối', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await settled(page);
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog'), origin = dialog.locator('header [name="origin"]'), status = dialog.locator('.debit-status');
  await dialog.locator('.dn4-table table').waitFor();
  assert.deepEqual(await origin.locator('option').allInnerTexts(), ['Mọi kho', 'Kho A', 'Kho B', 'Chưa có kho / phí chung']);
  assert.doesNotMatch(await status.innerText(), /chưa ghi kho/);
  const [kho, month] = [await origin.boundingBox(), await dialog.locator('.dn4-month').boundingBox()];
  assert.ok(kho.height >= 38 && Math.abs(kho.y - month.y) <= 2 && kho.x > month.x, JSON.stringify([kho, month]));
  await origin.selectOption({ label: 'Kho B' });
  assert.match(await status.innerText(), /^Kho B · 1 container · .* · chưa gồm 1 dòng chưa ghi kho$/);
  assert.equal(await dialog.locator('.dn4-foot strong').innerText(), 'chưa gồm 1 dòng chưa ghi kho');   // chỗ mắt thấy: ngay dưới dòng tổng
  assert.equal(await dialog.locator('.dn4-table tbody tr').count(), 1);
  assert.equal(await dialog.locator('.dn4-status').getAttribute('title'), '(không in khi lọc kho)');
  assert.equal(await dialog.locator('header').evaluate(el => el.offsetHeight < 64 && el.scrollWidth <= el.clientWidth), true);
  await origin.selectOption({ label: 'Chưa có kho / phí chung' });
  assert.doesNotMatch(await status.innerText(), /chưa gồm/);
  assert.equal(await dialog.locator('.dn4-foot strong').count(), 0);
  assert.deepEqual(world.requests, []);
}, world => { setup(world); world.trips[0].origin = null; }));
