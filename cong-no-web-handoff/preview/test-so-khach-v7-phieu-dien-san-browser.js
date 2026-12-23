/* Trình duyệt (Playwright) cho phiếu điền sẵn từ trang Thu chi, Hỏi đáp (PHIEU-WEB-01 mục 4) và luật hỏi lại số lạ của khung một phiếu.
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, withPage, posts, settled } = require('./so-khach-v7-browser-world');

const today = `${clock.slice(8, 10)}/${clock.slice(5, 7)}/${clock.slice(0, 4)}`;
const drawer = page => page.locator('.entry-drawer');
const receiptPosts = world => posts(world).filter(([path]) => path === '/api/v7/receipts').map(([, body]) => body);

test('Review #676 lần 2: khung một phiếu cùng luật hỏi lại số dưới 100.000 đ', async () => withPage(async ({ page, world }) => {
  await page.locator('.entry-open').click();
  await drawer(page).locator('.receipt-date').fill(today);
  await drawer(page).locator('.receipt-amount').fill('50');
  await drawer(page).locator('.receipt-amount').press('Enter');
  assert.match(await drawer(page).locator('.entry-review').innerText(), /Đúng số này\s*50 đ là dưới 100\.000 đ/);
  await drawer(page).locator('.receipt-save').click();
  assert.match(await drawer(page).locator('.entry-error').innerText(), /^Tích "Đúng số này" thì mới ghi được\.$/);
  await settled(page);
  assert.equal(receiptPosts(world).length, 0);
  await drawer(page).locator('.entry-doubt-ok').check();
  await drawer(page).locator('.receipt-save').click();
  await page.locator('.saved-strip').waitFor();
  assert.deepEqual(receiptPosts(world).map(body => body.amount_vnd), ['50']);
}, world => { world.total = '10000000'; }));

test('Phiếu từ Thu chi: mở khung của đúng sổ, điền sẵn ngày, số tiền, tham chiếu; chưa gửi lệnh; nháp dùng một lần', async () => withPage(async ({ page, world, shot }) => {
  await drawer(page).waitFor({ state: 'visible' });
  assert.equal(await drawer(page).locator('.receipt-date').inputValue(), today);
  assert.equal(await drawer(page).locator('.receipt-amount').inputValue(), '5.000.000');
  assert.equal(await drawer(page).locator('.receipt-reference').inputValue(), 'CK NH thử 14:32 (ảnh Zalo)');
  assert.match(await drawer(page).locator('.entry-from').innerText(), /Điền sẵn từ Thu chi/);
  assert.equal(new URL(page.url()).searchParams.has('ghi-phieu'), false, 'bỏ dấu ghi-phieu khỏi địa chỉ, tải lại không mở lần nữa');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('webdebit:phieu-nhap')), null);
  await shot('phieu-tu-thu-chi');
  await settled(page);
  assert.equal(receiptPosts(world).length, 0, 'chỉ điền sẵn, người tự bấm ghi');
  await drawer(page).locator('.receipt-amount').press('Enter');
  await drawer(page).locator('.receipt-save').click();
  await page.locator('.saved-strip').waitFor();
  assert.deepEqual(receiptPosts(world).map(body => [body.date, body.amount_vnd, body.reference]), [[clock, '5000000', 'CK NH thử 14:32 (ảnh Zalo)']]);
}, world => {
  world.query = '&ghi-phieu=1';
  world.beforeOpen = page => page.addInitScript(([date]) => {
    if (sessionStorage.getItem('test-seeded')) return;
    sessionStorage.setItem('test-seeded', '1');
    sessionStorage.setItem('webdebit:phieu-nhap', JSON.stringify({ customerId: 1, date, amount: '5000000', reference: 'CK NH thử 14:32 (ảnh Zalo)', at: Date.now() }));
  }, [clock]);
}));

test('Phiếu nháp từ Hỏi đáp (HOI-LAM-01 mục 1): ngày trống để ô ngày trống, điền số tiền và tham chiếu, ghi chú nói bot soạn, chưa ghi', async () => withPage(async ({ page, world }) => {
  await drawer(page).waitFor({ state: 'visible' });
  assert.equal(await drawer(page).locator('.receipt-date').inputValue(), '');
  assert.equal(await drawer(page).locator('.receipt-amount').inputValue(), '12.500.000');
  assert.equal(await drawer(page).locator('.receipt-reference').inputValue(), 'CK THU · FT0001 (ảnh Hỏi đáp)');
  assert.match(await drawer(page).locator('.entry-from').innerText(), /Điền sẵn từ Hỏi đáp \(bot soạn, chưa ghi\)/);
  await settled(page);
  assert.equal(receiptPosts(world).length, 0, 'chỉ điền sẵn, người tự bấm ghi');
}, world => {
  world.query = '&ghi-phieu=1';
  world.beforeOpen = page => page.addInitScript(() => {
    if (sessionStorage.getItem('test-seeded')) return;
    sessionStorage.setItem('test-seeded', '1');
    sessionStorage.setItem('webdebit:phieu-nhap', JSON.stringify({ customerId: 1, date: '', amount: '12500000', reference: 'CK THU · FT0001 (ảnh Hỏi đáp)',
      at: Date.now(), nguon: 'hoi-dap' }));
  });
}));

test('Phiếu từ Thu chi của sổ khác hay nháp cũ: không mở khung, không điền', async () => withPage(async ({ page }) => {
  await page.waitForTimeout(300);
  assert.equal(await drawer(page).isHidden(), true);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('webdebit:phieu-nhap')), null, 'nháp không đúng sổ cũng bị bỏ');
}, world => {
  world.query = '&ghi-phieu=1';
  world.beforeOpen = page => page.addInitScript(() => {
    if (sessionStorage.getItem('test-seeded')) return;
    sessionStorage.setItem('test-seeded', '1');
    sessionStorage.setItem('webdebit:phieu-nhap', JSON.stringify({ customerId: 2, date: '2026-11-01', amount: '5000000', reference: 'x', at: Date.now() }));
  });
}));
