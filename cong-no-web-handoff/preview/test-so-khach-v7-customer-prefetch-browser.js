const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage } = require('./so-khach-v7-browser-world');

test('JS chưa tải xong thì danh sách khách đã đọc; menu, presence và sổ không đọc trùng', async () => {
  let readBeforeBundle = false, reads = 0, bundleReleased = false;
  await withPage(async ({ page }) => {
    assert.equal(readBeforeBundle, true);
    assert.equal(reads, 1);
    await page.locator('.customer-switch').click();
    await page.locator('#customer-search').fill('Thử');
    assert.equal(await page.locator('#customer-list a').count(), 1);
    assert.equal(reads, 1);
  }, world => {
    world.beforeOpen = async page => {
      let release;
      const gate = new Promise(done => { release = done; });
      // Hạn bảo vệ: bản cũ chỉ gọi customers sau khi bundle chạy, không được treo cả bộ test.
      const timeout = setTimeout(() => { bundleReleased = true; release(); }, 10000);
      await page.route('**/so-khach-v7-pack.js', async route => { await gate; await route.continue(); });
      await page.route('**/api/v7/customers', async route => {
        reads++;
        readBeforeBundle = !bundleReleased;
        clearTimeout(timeout);
        bundleReleased = true;
        release();
        await route.continue();
      });
    };
  });
});
