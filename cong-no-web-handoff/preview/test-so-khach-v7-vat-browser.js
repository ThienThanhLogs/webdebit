/* Trình duyệt (Playwright) cho VAT 8% của sổ (VAT-SO-01/02, specs/v7-so-vat.md): nút trong menu Cài đặt, khung xem trước → sau do
 * máy chủ tính, cảnh báo tính hai lần, cột VAT trên cả chuyến web lẫn dòng sổ gốc, Lịch sử và debit note lấy VAT theo
 * sổ. Máy chủ giả (cùng luật với SQL), dữ liệu giả. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, settled } = require('./so-khach-v7-browser-world');
// Hộp debit note mẫu v4 (cấu hình mặc định, như test-so-khach-v7-debit-v4-browser.js).
const V4 = { ...require('./debit-note-config-thu.js'), template: 'v4' };

// SO-GON-06 sửa đổi 4/12/2026: nút VAT nằm trên thanh chuyến, cạnh Làm mới, Khóa, In; không phải mở menu.
const openSettings = async page => page.locator('.trip-tools .vat-settings-open');
const openDialog = async page => {
  await page.locator('#thang-2026-09').waitFor();
  await (await openSettings(page)).click();
  const dialog = page.getByRole('dialog', { name: 'VAT 8% của sổ' });
  await dialog.waitFor();
  return dialog;
};
const saves = world => world.requests.filter(item => item.path === '/api/v7/books/vat')
  .map(item => [item.body.month, item.body.base, item.body.confirm_typed]);

test('Sổ chưa VAT: bật trên đơn giá có xem trước của máy chủ, VAT cả chuyến web lẫn dòng sổ gốc, Lịch sử', async () => withPage(async ({ page, world }) => {
  await page.locator('#thang-2026-09').waitFor();
  assert.equal(await page.locator('.ledger-head th', { hasText: 'VAT' }).count(), 0);
  const button = await openSettings(page);
  assert.equal(await button.innerText(), 'VAT 8% · Tắt');
  assert.equal(await button.getAttribute('aria-label'), 'VAT 8%: Không (tháng 9/2026)');
  assert.equal(await button.getAttribute('title'), 'VAT 8%: Không (tháng 9/2026)');
  assert.equal(await button.evaluate(node => node.classList.contains('is-on')), false);
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'VAT 8% của sổ' });
  await dialog.waitFor();
  // Chọn được mọi tháng của sổ tới tháng hiện tại; chưa đổi lựa chọn thì nút Lưu khóa.
  const months = await dialog.locator('select[name="month"] option').allInnerTexts();
  assert.ok(months.includes('9/2026'), months.join(','));
  assert.equal(await dialog.locator('.vat-save').isDisabled(), true);
  await dialog.locator('select[name="month"]').selectOption('2026-09');
  await dialog.getByLabel('Trên đơn giá').check();
  // 8% của chuyến web 50.000.000 và của dòng sổ gốc đơn giá 90.000.000; dòng chưa có giá không tính.
  await dialog.locator('.vat-preview li', { hasText: '11.200.000' }).waitFor();
  assert.match(await dialog.locator('.vat-preview').innerText(), /Tháng 9\/2026: 1 chuyến web, 1 dòng sổ gốc · VAT 0 → 11\.200\.000/);
  assert.match(await dialog.innerText(), /Áp cho tháng này và mọi tháng sau/);
  assert.match(await dialog.innerText(), /Tổng còn nợ: 0 → 11\.200\.000/);
  assert.deepEqual(world.vatPreviews.at(-1), { customer: '1', month: '2026-09-01', base: 'price' });
  await dialog.locator('.vat-save').click();
  await dialog.waitFor({ state: 'hidden' });
  await settled(page);
  assert.deepEqual(saves(world), [['2026-09-01', 'price', false]]);
  // Cột VAT 8% trước Thành tiền; Thành tiền đã gồm VAT ở cả hai loại dòng; dòng Tổng tháng cộng cột VAT.
  await page.locator('.ledger-head th', { hasText: 'VAT 8%' }).waitFor();
  const row = page.locator('#thang-2026-09 tr[data-row="trip-11"]');
  assert.equal(await row.locator('td.vat').innerText(), '4.000.000');
  assert.match(await row.innerText(), /54\.000\.000/);
  const old = page.locator('#thang-2026-09 tr[data-row="legacy-22"]');
  assert.equal(await old.locator('td.vat').innerText(), '7.200.000');
  assert.match(await old.innerText(), /100\.200\.000/);
  assert.equal(await page.locator('#thang-2026-09 tr[data-row="legacy-21"] td.vat').innerText(), '');
  assert.equal(await page.locator('#thang-2026-09 .subtotal td.vat').innerText(), '11.200.000');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  // Mốc từ 9/2026 cũng áp cho các tháng sau, nên nút (trạng thái tháng đang xem) đổi theo.
  assert.equal(await (await openSettings(page)).getAttribute('aria-label'), 'VAT 8%: Trên đơn giá (tháng 9/2026)');
  // Sổ đang tính VAT: nút tô màu.
  assert.equal(await (await openSettings(page)).evaluate(node => node.classList.contains('is-on')), true);
  await page.keyboard.press('Escape');
  await page.locator('.history-toggle').evaluate(element => element.click());
  await page.locator('.history-items li', { hasText: 'VAT 8%' }).waitFor();
  assert.match(await page.locator('.history-items li', { hasText: 'VAT 8%' }).innerText(), /Không → Trên đơn giá · từ tháng 9\/2026/);
}));

test('Dòng đã có khoản phụ phí đúng bằng VAT: khung cảnh báo tính hai lần, chỉ lưu khi tích xác nhận', async () => withPage(async ({ page, world }) => {
  const dialog = await openDialog(page);
  await dialog.locator('select[name="month"]').selectOption('2026-09');
  await dialog.getByLabel('Trên đơn giá').check();
  await dialog.locator('.vat-preview', { hasText: '1 dòng đã có khoản phụ phí đúng bằng VAT 8%' }).waitFor();
  assert.equal(await dialog.locator('.vat-save').isDisabled(), true);
  await dialog.locator('.vat-typed input').check();
  assert.equal(await dialog.locator('.vat-save').isDisabled(), false);
  // Đổi cách tính thì lời xác nhận cũ không còn hiệu lực.
  await dialog.getByLabel('Trên cả chuyến', { exact: false }).check();
  await dialog.locator('.vat-typed input').waitFor();
  assert.equal(await dialog.locator('.vat-typed input').isChecked(), false);
  await dialog.locator('.vat-typed input').check();
  await dialog.locator('.vat-save').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(saves(world), [['2026-09-01', 'row', true]]);
}, world => {
  world.legacy[1].fee_lines = [{ id: 501, fee_type_id: 9, amount_vnd: '7200000', note: null }];
}));

test('Khung nói rõ khoảng bị đổi, tháng máy thấy khóa không chặn; không xem trước được thì nút Lưu tắt', async () => withPage(async ({ page, world }) => {
  let dialog = await openDialog(page);
  await dialog.locator('select[name="month"]').selectOption('2026-09');
  await dialog.getByLabel('Trên đơn giá').check();
  await dialog.locator('.vat-preview li', { hasText: 'Tháng 10/2026' }).waitFor();
  assert.doesNotMatch(await dialog.innerText(), /khóa/);
  assert.equal(await dialog.locator('.vat-save').isDisabled(), false);
  await page.keyboard.press('Escape');
  // Đã có cài đặt riêng từ 10/2026: đặt từ 9/2026 chỉ đổi tới trước tháng đó.
  world.vat = [{ from_month: '2026-10-01', base: 'row', rate_pct: 8 }];
  world.version += 1;
  await reload(page);
  dialog = await openDialog(page);
  await dialog.locator('select[name="month"]').selectOption('2026-09');
  await dialog.getByLabel('Trên đơn giá').check();
  await dialog.locator('.vat-range', { hasText: 'Chỉ đổi tới trước tháng 10/2026' }).waitFor();
  assert.equal(await dialog.locator('.vat-save').isDisabled(), false);
  world.previewVatFail = true;
  await dialog.getByLabel('Trên cả chuyến', { exact: false }).check();
  await dialog.locator('.fee-error', { hasText: 'Sổ tạm thời không truy cập được.' }).waitFor();
  assert.equal(await dialog.locator('.vat-save').isDisabled(), true);
}, world => {
  world.todayMonth = '2026-10-01';
  world.locks = [{ month: '2026-09-01', locked: true }, { month: '2026-10-01', locked: true }];
  world.trips.push({ ...world.trips[0], id: 12, month: '2026-10-01', container: 'DEMU7654321', event_date: '2026-10-02' });
}));

test('Khung VAT: Esc đóng và trả tiêu điểm về nút; chọn được tháng cũ; máy chủ từ chối thì hiện câu báo', async () => withPage(async ({ page, world }) => {
  await page.locator('#thang-2026-09').waitFor();
  world.locks = [{ month: '2026-09-01', locked: true }];
  world.version += 1;
  await reload(page);
  await (await openSettings(page)).click();
  const dialog = page.getByRole('dialog', { name: 'VAT 8% của sổ' });
  await dialog.waitFor();
  assert.equal((await dialog.locator('select[name="month"] option').allInnerTexts()).includes('9/2026'), true);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  // Đóng khung thì tiêu điểm về nút VAT trên thanh chuyến.
  assert.equal(await page.evaluate(() => document.activeElement?.matches('.trip-tools .vat-settings-open') && document.activeElement.getClientRects().length > 0), true);
  await (await openSettings(page)).click();
  await dialog.getByLabel('Trên cả chuyến', { exact: false }).check();
  await dialog.locator('.vat-range').waitFor();
  world.failNext = { error: 'NO_CHANGE', message: 'Nội dung không thay đổi.' };
  await dialog.locator('.vat-save').click();
  await dialog.locator('.fee-error', { hasText: 'Nội dung không thay đổi.' }).waitFor();
  assert.equal(await dialog.isVisible(), true);
}));

// CHUAN-GIAO-DIEN-01: khung VAT là hộp nhập. Bấm trượt ra nền không đóng; Đóng hay Esc giữ lựa chọn chưa lưu làm nháp của sổ,
// mở lại thấy "Nháp chưa ghi" và số xem trước; Xóa nháp trả về lựa chọn đang dùng. Không gửi lệnh nào khi chưa bấm Lưu.
test('Khung VAT: bấm nền không đóng; Đóng, Esc giữ nháp, mở lại có Nháp chưa ghi; Xóa nháp về lựa chọn đang dùng', async () => withPage(async ({ page, world }) => {
  let dialog = await openDialog(page);
  assert.equal(await dialog.locator('.vat-draft').count(), 0);
  await dialog.getByLabel('Trên đơn giá').check();
  await dialog.locator('.vat-range').waitFor();
  await dialog.click({ position: { x: 5, y: 5 } });
  assert.equal(await dialog.isVisible(), true);
  await dialog.locator('.vat-close').click();
  await dialog.waitFor({ state: 'hidden' });
  dialog = await openDialog(page);
  assert.equal(await dialog.locator('.vat-draft').innerText(), 'Nháp chưa ghi\nXóa nháp');
  assert.equal(await dialog.getByLabel('Trên đơn giá').isChecked(), true);
  await dialog.locator('.vat-range').waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  dialog = await openDialog(page);
  await dialog.locator('.vat-draft').waitFor();
  await dialog.getByRole('button', { name: 'Xóa nháp' }).click();
  assert.equal(await dialog.locator('.vat-draft').count(), 0);
  assert.equal(await dialog.getByLabel('Trên đơn giá').isChecked(), false);
  await dialog.locator('.vat-close').click();
  await dialog.waitFor({ state: 'hidden' });
  dialog = await openDialog(page);
  assert.equal(await dialog.locator('.vat-draft').count(), 0);
  await settled(page);
  assert.deepEqual(saves(world), []);
}));

test('Debit note của tháng sổ có VAT: ô VAT khóa theo sổ, VAT cả dòng sổ gốc, ACCOUNT STATUS in được', async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await view.locator('[data-page]').first().waitFor();
  const select = dialog.locator('select[name="vat"]');
  assert.equal(await select.isDisabled(), true);
  assert.equal(await select.locator('option:checked').innerText(), 'Theo sổ: trên đơn giá');
  assert.equal(await dialog.locator('[name="accountStatus"]').isDisabled(), false);
  const text = await view.locator('[data-page]').first().innerText();
  assert.match(text, /VAT 8%[\s\S]*4,000,000[\s\S]*54,000,000/);
  assert.match(text, /7,200,000/);
  assert.match(text, /100,200,000/);
}, world => {
  world.debitConfig = V4;
  world.vat = [{ from_month: '2026-09-01', base: 'price', rate_pct: 8 }];
  world.trips = world.trips.map(trip => ({ ...trip, vat_vnd: '4000000', amount_vnd: '54000000' }));
  world.legacy[1].vat_vnd = '7200000';
}));
