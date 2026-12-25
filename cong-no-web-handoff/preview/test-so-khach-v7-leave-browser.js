/* Rời Sổ khách khi còn lệnh ghi: dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, tripCell, posts, settled } = require('./so-khach-v7-browser-world');

const unloadBlocked = page => page.evaluate(() => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
});
const destination = page => page.locator('.topbar > nav a[href="/dashboard-v7.html"]');
async function hold(page, path) {
  let release;
  const gate = new Promise(done => { release = done; });
  await page.route(`**${path}`, async route => { await gate; await route.continue(); });
  return release;
}

test('giá lưu nền: chặn rời trang, giữ ô; lưu xong thì không cảnh báo và đi được', async () => withPage(async ({ page, world, shot }) => {
  assert.equal(await unloadBlocked(page), false);
  const release = await hold(page, '/api/v7/trips/price');
  const url = page.url();
  try {
    await page.locator('td.editable[data-trip="11"]').click();
    await page.locator('.money-input').fill('45000000');
    // Bấm link làm ô mất tiêu điểm và bắt đầu ghi, rồi mới xét rời trang.
    await destination(page).click();
    assert.equal(page.url(), url);
    assert.equal(await unloadBlocked(page), true);
    assert.match(await page.locator('td.editable[data-trip="11"]').innerText(), /45\.000\.000/);
    assert.match(await page.locator('.live-notice').innerText(), /Sổ đang lưu/);
    await page.locator('.cn-toast').evaluate(node => Promise.allSettled(node.getAnimations().map(animation => animation.finished)));
    await shot('guard-saving');
  } finally { release(); }
  await settled(page);
  assert.equal(posts(world).filter(([path]) => path === '/api/v7/trips/price').length, 1);
  assert.equal(await unloadBlocked(page), false);
  await destination(page).click();
  await page.waitForURL('**/dashboard-v7.html');
}));

test('mất mạng: tải lại có cảnh báo; ở lại rồi Thử lại giữ khóa và ghi đủ ô', async () => withPage(async ({ page, world, shot }) => {
  let release, attempts = 0;
  const keys = [];
  const gate = new Promise(done => { release = done; });
  await page.route('**/api/v7/trips/info', async route => {
    keys.push(JSON.parse(route.request().postData()).idempotency_key);
    if (++attempts === 1) { await gate; await route.abort(); } else await route.continue();
  });
  try {
    for (const [field, text] of [['carrier', 'Tàu mới'], ['origin', 'Nơi mới']]) {
      await tripCell(page, field).click();
      await page.locator('.info-input').fill(text);
      await page.keyboard.press('Enter');
    }
  } finally { release(); }
  await page.locator('.retry-command').waitFor();
  await destination(page).click();
  assert.match(await page.locator('.live-notice').innerText(), /Bấm Thử lại thao tác vừa gửi/);
  await page.locator('.cn-toast').evaluate(node => Promise.allSettled(node.getAnimations().map(animation => animation.finished)));
  await shot('guard-unknown');
  const opening = page.waitForEvent('dialog', { timeout: 5000 });
  await page.evaluate(() => { setTimeout(() => location.reload()); });
  const dialog = await opening;
  assert.equal(dialog.type(), 'beforeunload');
  await dialog.dismiss();
  assert.equal(await tripCell(page, 'carrier').innerText(), 'Tàu mới');
  assert.equal(await tripCell(page, 'origin').innerText(), 'Nơi mới');
  assert.equal(posts(world).length, 0);
  await page.locator('.retry-command').click();
  await settled(page);
  assert.equal(keys[0], keys[1]);
  assert.deepEqual(posts(world).map(([, body]) => body.field), ['carrier', 'origin']);
  assert.equal(await unloadBlocked(page), false);
}));

test('đổi khách bằng Enter cũng giữ hàng đợi; neo trong trang và mở tab mới không bị chặn', async () => withPage(async ({ page }) => {
  const release = await hold(page, '/api/v7/trips/info');
  try {
    await tripCell(page, 'carrier').click();
    await page.locator('.info-input').fill('Tàu mới');
    await page.keyboard.press('Enter');
    const before = page.url();
    // Không được dựa vào beforeunload để chặn điều hướng nội bộ.
    const dialogs = [];
    page.on('dialog', async dialog => { dialogs.push(dialog.type()); await dialog.dismiss(); });
    await page.locator('.customer-switch').click();
    await page.locator('#customer-search').fill('Khách Khác');
    await page.locator('#customer-search').press('Enter');
    assert.equal(page.url(), before);
    assert.deepEqual(dialogs, []);
    const blocked = await page.evaluate(() => ['#thang-2026-09', '/dashboard-v7.html'].map((href, index) => {
      const link = document.createElement('a');
      link.href = href;
      if (index) link.target = '_blank';
      document.body.append(link);
      let prevented;
      link.addEventListener('click', event => { prevented = event.defaultPrevented; event.preventDefault(); });
      link.click(); link.remove();
      return prevented;
    }));
    assert.deepEqual(blocked, [false, false]);
  } finally { release(); }
  await settled(page);
}, world => { world.customers = [{ id: 1, name: 'Khách Thử Sửa', status: 'active' }, { id: 2, name: 'Khách Khác', status: 'active' }]; }));

test('phiếu thu đang gửi cũng cảnh báo; lỗi bị từ chối không giữ cảnh báo mãi', async () => withPage(async ({ page, world }) => {
  const release = await hold(page, '/api/v7/receipts');
  world.failNext = { error: 'INVALID_AMOUNT', message: 'Số tiền không hợp lệ.' };
  try {
    await page.locator('.entry-open').click();
    await page.locator('.receipt-date').fill('20/09/2026');
    await page.locator('.receipt-amount').fill('1000000');
    await page.locator('.receipt-amount').press('Enter');
    await page.locator('.receipt-save').click();
    assert.equal(await unloadBlocked(page), true);
  } finally { release(); }
  await settled(page);
  assert.equal(await unloadBlocked(page), true, 'phiếu bị từ chối còn nguyên trong hộp đang mở');
  for (let step = 0; step < 2; step++) await page.keyboard.press('Escape');   // về bước nhập, rồi đóng hộp
  assert.equal(await page.locator('.entry-drawer').isHidden(), true);
  assert.equal(await unloadBlocked(page), false);
}));
