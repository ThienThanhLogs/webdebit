/* Trình duyệt (Playwright) cho VAT 8% của sổ (VAT-SO-01, specs/v7-so-vat.md): nút trong menu Cài đặt, khung xem trước → sau,
 * cột VAT trên bảng tháng, Lịch sử và debit note lấy VAT theo sổ. Máy chủ giả (tính VAT bằng phép của model), dữ liệu giả. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { withPage, reload, settled } = require('./so-khach-v7-browser-world');
// Hộp debit note mẫu v4 (cấu hình mặc định, như test-so-khach-v7-debit-v4-browser.js).
const V4 = { ...JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'web', 'debit-note-config.default.json'), 'utf8')), template: 'v4' };

const openSettings = async page => {
  if (!await page.locator('.page-more').evaluate(node => node.open)) await page.locator('.page-more > summary').click();
  await page.locator('.book-settings > summary').click();
  return page.locator('.vat-settings-open');
};

test('Sổ chưa VAT: nút ghi "Không", bảng không có cột VAT; bật trên đơn giá có xem trước → sau, cột VAT và Lịch sử', async () => withPage(async ({ page, world }) => {
  await page.locator('#thang-2026-09').waitFor();
  assert.equal(await page.locator('.ledger-head th', { hasText: 'VAT' }).count(), 0);
  const button = await openSettings(page);
  assert.equal(await button.innerText(), 'VAT 8%: Không');
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'VAT 8% của sổ' });
  await dialog.waitFor();
  // Chỉ tháng đang mở: 9/2026 (cờ mở) và tháng hiện tại; chưa đổi lựa chọn thì nút Lưu khóa.
  const months = await dialog.locator('select[name="month"] option').allInnerTexts();
  assert.ok(months.includes('9/2026'), months.join(','));
  assert.equal(await dialog.locator('.vat-save').isDisabled(), true);
  await dialog.locator('select[name="month"]').selectOption('2026-09');
  await dialog.getByLabel('Trên đơn giá').check();
  // 8% của 50.000.000 = 4.000.000; tổng còn nợ cộng đúng số đó.
  assert.match(await dialog.locator('.vat-preview').innerText(), /Tháng 9\/2026: 1 chuyến, VAT 0 → 4\.000\.000/);
  assert.match(await dialog.innerText(), /Tổng còn nợ: 0 → 4\.000\.000/);
  await dialog.locator('.vat-save').click();
  await dialog.waitFor({ state: 'hidden' });
  await settled(page);
  const posted = world.requests.filter(item => item.path === '/api/v7/books/vat').map(item => [item.body.month, item.body.base]);
  assert.deepEqual(posted, [['2026-09-01', 'price']]);
  // Cột VAT 8% trước Thành tiền; Thành tiền đã gồm VAT; dòng Tổng tháng cộng cột VAT; dòng sổ gốc để trống.
  await page.locator('.ledger-head th', { hasText: 'VAT 8%' }).waitFor();
  const row = page.locator('#thang-2026-09 tr[data-row="trip-11"]');
  assert.equal(await row.locator('td.vat').innerText(), '4.000.000');
  assert.match(await row.innerText(), /54\.000\.000/);
  assert.equal(await page.locator('#thang-2026-09 tr[data-row="legacy-22"] td.vat').innerText(), '');
  assert.equal(await page.locator('#thang-2026-09 .subtotal td.vat').innerText(), '4.000.000');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  // Mốc từ 9/2026 cũng áp cho các tháng sau, nên nút (trạng thái tháng hiện tại) đổi theo.
  assert.equal(await (await openSettings(page)).innerText(), 'VAT 8%: Trên đơn giá');
  await page.keyboard.press('Escape');
  await page.locator('.history-toggle').evaluate(element => element.click());
  await page.locator('.history-items li', { hasText: 'VAT 8%' }).waitFor();
  assert.match(await page.locator('.history-items li', { hasText: 'VAT 8%' }).innerText(), /Không → Trên đơn giá · từ tháng 9\/2026/);
}));

test('Khung VAT: Esc đóng và trả tiêu điểm về nút; tháng khóa không có trong danh sách; máy chủ báo tháng khóa thì hiện câu báo', async () => withPage(async ({ page, world }) => {
  await page.locator('#thang-2026-09').waitFor();
  world.locks = [{ month: '2026-09-01', locked: true }];
  world.version += 1;
  await reload(page);
  await (await openSettings(page)).click();
  const dialog = page.getByRole('dialog', { name: 'VAT 8% của sổ' });
  await dialog.waitFor();
  assert.equal((await dialog.locator('select[name="month"] option').allInnerTexts()).includes('9/2026'), false);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  // Menu Cài đặt đã đóng sau khi bấm nút: tiêu điểm về chỗ còn thấy được của đường mở (nút, Cài đặt hoặc ⋯).
  assert.equal(await page.evaluate(() => document.activeElement?.matches('.vat-settings-open, .book-settings > summary, .page-more > summary') && document.activeElement.getClientRects().length > 0), true);
  await (await openSettings(page)).click();
  await dialog.getByLabel('Trên cả chuyến', { exact: false }).check();
  world.failNext = { error: 'MONTH_LOCKED', message: 'Tháng đang khóa.' };
  await dialog.locator('.vat-save').click();
  await dialog.locator('.fee-error', { hasText: 'Tháng đang khóa.' }).waitFor();
  assert.equal(await dialog.isVisible(), true);
}));

test('Debit note của tháng sổ có VAT: ô VAT khóa theo sổ, cột VAT lấy số của sổ, ACCOUNT STATUS in được', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await view.locator('[data-page]').first().waitFor();
  const select = dialog.locator('select[name="vat"]');
  assert.equal(await select.isDisabled(), true);
  assert.equal(await select.locator('option:checked').innerText(), 'Theo sổ: trên đơn giá');
  assert.equal(await dialog.locator('[name="accountStatus"]').isDisabled(), false);
  assert.match(await view.locator('[data-page]').first().innerText(), /VAT 8%[\s\S]*4,000,000[\s\S]*54,000,000/);
}, world => {
  world.debitConfig = V4;
  world.vat = [{ from_month: '2026-09-01', base: 'price', rate_pct: 8 }];
  world.trips = world.trips.map(trip => ({ ...trip, vat_vnd: '4000000', amount_vnd: '54000000' }));
}));
