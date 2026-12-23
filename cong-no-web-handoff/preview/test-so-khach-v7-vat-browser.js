/* Trình duyệt (Playwright) cho VAT 8% của sổ (VAT-SO-01/02, specs/v7-so-vat.md): nút trên thanh chuyến, hộp có tiền VAT của cả ba cách
 * tính và còn nợ trước → sau do máy chủ tính, cảnh báo tính hai lần, cột VAT trên cả chuyến web lẫn dòng sổ gốc, Lịch sử và debit note lấy VAT theo
 * sổ. Máy chủ giả (cùng luật với SQL), dữ liệu giả. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, settled, viewMonth } = require('./so-khach-v7-browser-world');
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
const saveOf = dialog => dialog.getByRole('button', { name: 'Lưu' });
const pick = (dialog, name) => dialog.getByLabel(name).check();
// Tiền VAT của ba cách tính, chờ máy chủ trả đủ.
const amounts = async dialog => {
  await dialog.page().waitForFunction(() => ![...document.querySelectorAll('.vat-money')].some(node => node.textContent === '…'));
  return dialog.locator('.vat-money').allInnerTexts();
};
const due = dialog => dialog.locator('.vat-due span').first();
const saves = world => world.requests.filter(item => item.path === '/api/v7/books/vat')
  .map(item => [item.body.month, item.body.base, item.body.confirm_typed]);

test('Sổ chưa VAT: bật trên đơn giá có xem trước của máy chủ, VAT cả chuyến web lẫn dòng sổ gốc, Lịch sử', async () => withPage(async ({ page, world }) => {
  await page.locator('#thang-2026-09').waitFor();
  assert.equal(await page.locator('.ledger-head th', { hasText: 'VAT' }).count(), 0);
  const button = await openSettings(page);
  assert.equal(await button.getAttribute('aria-label'), 'VAT 8%: Không (tháng 9/2026)');
  assert.equal(await button.getAttribute('data-tip'), 'VAT 8%: Không\nTháng 9/2026');
  assert.equal(await button.evaluate(node => node.classList.contains('is-on')), false);
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'VAT 8% của sổ' });
  await dialog.waitFor();
  // Mở ra là thấy tiền VAT của cả ba cách, chưa phải chọn: 8% của chuyến web 50.000.000 và dòng sổ gốc đơn giá 90.000.000 (dòng
  // chưa có giá không tính); cả chuyến thì thêm phụ phí 3.000.000 của dòng sổ gốc. Chưa đổi gì thì nút Lưu tắt.
  assert.deepEqual(await amounts(dialog), ['0', '11.200.000', '11.440.000']);
  assert.equal(await dialog.locator('select').inputValue(), '2026-09');
  assert.equal(await dialog.locator('.vat-until').innerText(), 'trở đi');
  assert.equal(await dialog.locator('.vat-choice:has(.cn-tag:not([hidden])) b').innerText(), 'Không VAT');
  assert.equal(await due(dialog).innerText(), '0');
  assert.equal(await saveOf(dialog).isDisabled(), true);
  const asked = world.vatPreviews.length;
  await pick(dialog, 'Trên đơn giá');
  assert.match(await due(dialog).innerText(), /^0\s.*→11\.200\.000$/s);
  assert.equal(await dialog.locator('.vat-months').isVisible(), false);   // chỉ tháng đang chọn đổi: không có danh sách tháng
  assert.equal(await saveOf(dialog).isDisabled(), false);
  // Đổi qua lại giữa các cách tính không hỏi lại máy chủ.
  await pick(dialog, 'Trên cả chuyến');
  assert.match(await due(dialog).innerText(), /→11\.440\.000$/);
  await pick(dialog, 'Trên đơn giá');
  assert.equal(world.vatPreviews.length, asked);
  assert.deepEqual(world.vatPreviews.map(item => [item.customer, item.month, item.base]), [['1', '2026-09-01', 'price'], ['1', '2026-09-01', 'row']]);
  await saveOf(dialog).click();
  await dialog.waitFor({ state: 'hidden' });
  await settled(page);
  assert.deepEqual(saves(world), [['2026-09-01', 'price', false]]);
  assert.equal(await page.locator('.cn-toast-text').innerText(), 'Đã lưu VAT 8%: Trên đơn giá, từ 9/2026 trở đi.');
  // Sổ đã vẽ lại nên nút VAT là nút mới: tiêu điểm về đúng nút đó.
  assert.equal(await page.evaluate(() => document.activeElement?.matches('.trip-tools .vat-settings-open')), true);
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
  await amounts(dialog);
  assert.equal(await dialog.locator('.vat-typed').isVisible(), false);
  await pick(dialog, 'Trên đơn giá');
  assert.match(await dialog.locator('.vat-typed').innerText(), /1 chuyến đã có khoản phụ phí đúng bằng 8% đơn giá \(tháng 9\/2026\)[\s\S]*tính hai lần/);
  assert.equal(await saveOf(dialog).isDisabled(), true);
  await dialog.locator('.vat-typed input').check();
  assert.equal(await saveOf(dialog).isDisabled(), false);
  // Đổi cách tính thì lời xác nhận cũ không còn hiệu lực.
  await pick(dialog, 'Trên cả chuyến');
  assert.equal(await dialog.locator('.vat-typed input').isChecked(), false);
  assert.equal(await saveOf(dialog).isDisabled(), true);
  await dialog.locator('.vat-typed input').check();
  await saveOf(dialog).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(saves(world), [['2026-09-01', 'row', true]]);
}, world => {
  world.legacy[1].fee_lines = [{ id: 501, fee_type_id: 9, amount_vnd: '7200000', note: null }];
}));

test('Hộp nói rõ từ tháng nào đến hết tháng nào và từng tháng đổi bao nhiêu; danh sách tháng nhóm theo cách đang tính; không có số thì không lưu được', async () => withPage(async ({ page, world }) => {
  let dialog = await openDialog(page);
  await dialog.locator('select').selectOption('2026-09');
  await amounts(dialog);
  await pick(dialog, 'Trên đơn giá');
  assert.equal(await dialog.locator('.vat-until').innerText(), 'trở đi');
  await dialog.getByText('Xem 2 tháng thay đổi').click();
  assert.deepEqual(await dialog.locator('.vat-months tbody tr').allInnerTexts(), ['9/2026\t2\t0\t11.200.000', '10/2026\t1\t0\t4.000.000']);
  assert.doesNotMatch(await dialog.innerText(), /khóa/);
  assert.equal(await saveOf(dialog).isDisabled(), false);
  // Cả sổ một cách tính thì danh sách tháng không chia nhóm.
  assert.equal(await dialog.locator('optgroup').count(), 0);
  // Đã có cài đặt riêng từ 10/2026: đặt từ 9/2026 chỉ đổi tới hết 9/2026.
  world.vat = [{ from_month: '2026-10-01', base: 'row', rate_pct: 8 }];
  world.version += 1;
  await reload(page);
  dialog = await openDialog(page);
  assert.deepEqual(await dialog.locator('optgroup').evaluateAll(groups => groups.map(group => [group.label, ...[...group.children].map(option => option.value)])),
    [['Trên cả chuyến', '2026-10'], ['Không VAT', '2026-09']]);
  await dialog.locator('select').selectOption('2026-09');
  await amounts(dialog);
  assert.equal(await dialog.locator('.vat-until').innerText(), 'đến hết 9/2026');
  assert.equal(await dialog.locator('.vat-next').innerText(), 'Từ 10/2026 sổ đã đặt riêng: Trên cả chuyến');
  await pick(dialog, 'Trên đơn giá');
  assert.equal(await saveOf(dialog).isDisabled(), false);
  // Không có số trước → sau thì có câu báo, không lưu được; chọn lại thì hỏi lại máy chủ.
  world.previewVatFail = true;
  await dialog.locator('select').selectOption('2026-10');
  await dialog.locator('.cn-error', { hasText: 'Sổ tạm thời không truy cập được.' }).waitFor();
  await pick(dialog, 'Không VAT');
  assert.deepEqual(await amounts(dialog), ['—', '—', '—']);
  assert.equal(await saveOf(dialog).isDisabled(), true);
  world.previewVatFail = false;
  await pick(dialog, 'Trên đơn giá');
  assert.deepEqual(await amounts(dialog), ['0', '4.000.000', '4.000.000']);
  assert.equal(await dialog.locator('.cn-error').innerText(), '');
  assert.equal(await saveOf(dialog).isDisabled(), false);
}, world => {
  world.todayMonth = '2026-10-01';
  world.locks = [{ month: '2026-09-01', locked: true }, { month: '2026-10-01', locked: true }];
  world.trips.push({ ...world.trips[0], id: 12, month: '2026-10-01', container: 'DEMU7654321', event_date: '2026-10-02' });
}));

test('Hộp VAT: Esc đóng và trả tiêu điểm về nút; chọn được tháng cũ; máy chủ từ chối thì hiện câu báo và đọc lại số', async () => withPage(async ({ page, world }) => {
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
  await amounts(dialog);
  await pick(dialog, 'Trên cả chuyến');
  const asked = world.vatPreviews.length;
  world.failNext = { error: 'NO_CHANGE', message: 'Nội dung không thay đổi.' };
  await saveOf(dialog).click();
  await dialog.locator('.cn-error', { hasText: 'Nội dung không thay đổi.' }).waitFor();
  assert.equal(await dialog.isVisible(), true);
  await amounts(dialog);
  assert.equal(world.vatPreviews.length, asked + 2);
  assert.equal(await saveOf(dialog).isDisabled(), false);
}));

// Mất kết quả giữa chừng: không nói "chưa lưu được" (có thể đã ghi), chỉ đường tới nút Thử lại ở đầu sổ.
test('Hộp VAT: máy chủ chưa rõ đã ghi thì nói chưa rõ, không báo đã lưu', async () => withPage(async ({ page, world }) => {
  const dialog = await openDialog(page);
  await amounts(dialog);
  await pick(dialog, 'Trên đơn giá');
  world.failNext = { error: 'RESULT_UNKNOWN', message: 'Chưa rõ kết quả.' };
  await saveOf(dialog).click();
  await dialog.locator('.cn-error', { hasText: 'Chưa rõ đã lưu chưa. Đóng hộp này rồi bấm Thử lại ở đầu sổ.' }).waitFor();
  assert.equal(await page.getByText('Đã lưu VAT 8%').count(), 0);
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await page.locator('.retry-command').waitFor();
}));

// Nút VAT nói về tháng đang xem nên hộp mở đúng tháng đó, không phải tháng hiện tại.
test('Hộp VAT mở ở tháng đang xem', async () => withPage(async ({ page }) => {
  for (const month of ['2026-10', '2026-09']) {
    await viewMonth(page, month);
    await (await openSettings(page)).click();
    assert.equal(await page.getByRole('dialog').locator('select').inputValue(), month);
    await page.keyboard.press('Escape');
  }
}, world => {
  world.todayMonth = '2026-10-01';
  world.trips.push({ ...world.trips[0], id: 12, month: '2026-10-01', container: 'DEMU7654321', event_date: '2026-10-02' });
}));

// CHUAN-GIAO-DIEN-01: hộp VAT là hộp nhập. Bấm trượt ra nền không đóng; Đóng hay Esc giữ lựa chọn chưa lưu làm nháp của sổ,
// mở lại thấy "Nháp chưa ghi" và số trước → sau; Xóa nháp trả về lựa chọn đang dùng. Không gửi lệnh nào khi chưa bấm Lưu.
test('Hộp VAT: bấm nền không đóng; Đóng, Esc giữ nháp, mở lại có Nháp chưa ghi; Xóa nháp về lựa chọn đang dùng; chỉ xem tháng khác thì không có nháp', async () => withPage(async ({ page, world }) => {
  let dialog = await openDialog(page);
  const draft = () => dialog.locator('.cn-draft');
  assert.equal(await draft().isVisible(), false);
  await pick(dialog, 'Trên đơn giá');
  await page.mouse.click(5, 5);
  assert.equal(await dialog.isVisible(), true);
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await dialog.waitFor({ state: 'hidden' });
  dialog = await openDialog(page);
  assert.equal(await draft().innerText(), 'Nháp chưa ghi\nXóa nháp');
  assert.equal(await dialog.getByLabel('Trên đơn giá').isChecked(), true);
  await amounts(dialog);
  assert.match(await due(dialog).innerText(), /→11\.200\.000$/);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  dialog = await openDialog(page);
  await dialog.getByRole('button', { name: 'Xóa nháp' }).click();
  assert.equal(await draft().isVisible(), false);
  assert.equal(await dialog.getByLabel('Không VAT').isChecked(), true);
  // Chọn tháng khác chỉ để xem số rồi đóng: chưa có gì để ghi nên không thành nháp.
  await dialog.locator('select').selectOption('2026-08');
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await dialog.waitFor({ state: 'hidden' });
  dialog = await openDialog(page);
  assert.equal(await draft().isVisible(), false);
  assert.equal(await dialog.locator('select').inputValue(), '2026-09');
  // Nháp của tháng khác: mở lại đúng tháng và cách tính đã chọn.
  await dialog.locator('select').selectOption('2026-08');
  await pick(dialog, 'Trên cả chuyến');
  await page.keyboard.press('Escape');
  dialog = await openDialog(page);
  assert.equal(await dialog.locator('select').inputValue(), '2026-08');
  assert.equal(await dialog.getByLabel('Trên cả chuyến').isChecked(), true);
  await settled(page);
  assert.deepEqual(saves(world), []);
}, world => { world.trips.push({ ...world.trips[0], id: 12, month: '2026-08-01', container: 'DEMU7654321', event_date: '2026-08-02' }); }));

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
