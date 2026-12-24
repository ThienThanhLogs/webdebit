/* Trình duyệt (Playwright) cho VAT của sổ (VAT-SO-03, specs/v7-so-vat.md): nút trên thanh chuyến; hộp là bảng khoản × tháng, bấm hay kéo qua ô để
 * tính VAT, hàng đầu là mức 8% hay 10% của từng tháng; cảnh báo tính hai lần; cột VAT trên cả chuyến web lẫn dòng sổ gốc, Lịch sử và debit
 * note lấy VAT theo sổ. Máy chủ giả (cùng luật với SQL), dữ liệu giả. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, settled, viewMonth } = require('./so-khach-v7-browser-world');
// Hộp debit note mẫu v4 (cấu hình mặc định, như test-so-khach-v7-debit-v4-browser.js).
const V4 = { ...require('./debit-note-config-thu.js'), template: 'v4' };

// Tháng hiện tại của sổ giả là 10/2026: cột T9, T10 rồi "Về sau" (từ 11/2026). Tháng 9 có chuyến web 50.000.000 (id 11), dòng sổ gốc
// 90.000.000 + phụ phí ban đầu 3.000.000 (id 22) và một dòng chưa có giá (id 21).
const october = world => { world.todayMonth = '2026-10-01'; };
const LATER = 'later', SEP = '2026-09', OCT = '2026-10';
const button = page => page.locator('.trip-tools .vat-settings-open');
const dialogOf = page => page.getByRole('dialog', { name: 'VAT', exact: true });
const openDialog = async (page, month = SEP) => {
  await page.locator('.trip-tools').waitFor();
  if (month) await viewMonth(page, month);
  await button(page).click();
  await dialogOf(page).locator('.vat-table').waitFor();
  return dialogOf(page);
};
const cell = (dialog, month, item) => dialog.locator(`.vat-cell[data-month="${month}"][data-item="${item}"]`);
const saveOf = dialog => dialog.getByRole('button', { name: 'Lưu' });
// Kéo chuột từ ô này sang ô kia như Excel.
const drag = async (page, from, to) => {
  const at = async node => { const box = await node.boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  await page.mouse.move(...await at(from));
  await page.mouse.down();
  await page.mouse.move(...await at(to), { steps: 4 });
  await page.mouse.up();
};
// Các ô đang có dấu, theo hàng: { Đơn giá: ['2026-09'], … }; hàng mức VAT đọc bằng rates().
const ticks = dialog => dialog.locator('tbody tr').evaluateAll(rows => Object.fromEntries(rows.slice(1).map(row => [row.querySelector('th button').textContent,
  [...row.querySelectorAll('.vat-cell[aria-pressed="true"]')].map(item => item.dataset.month)])));
const rates = dialog => dialog.locator('.vat-rate').allInnerTexts();
const saves = world => world.requests.filter(item => item.path === '/api/v7/books/vat').map(item => item.body);
const set = (month, value = {}) => ({ month: `${month}-01`, onward: false, rate_pct: 8, price: false, other: false, except: [], ...value });
const FUTURE = { onward: true };
const waitSave = async dialog => { await dialog.locator('.cn-dialog-foot .is-primary:not([disabled])').waitFor(); return saveOf(dialog); };
const saveAndClose = async (page, dialog) => { await (await waitSave(dialog)).click(); await dialog.waitFor({ state: 'hidden' }); await settled(page); };

test('Sổ chưa VAT: kéo qua ô Đơn giá của mọi tháng rồi lưu; cột VAT ở cả chuyến web lẫn dòng sổ gốc, Lịch sử', async () => withPage(async ({ page, world }) => {
  await page.locator('.trip-tools').waitFor();
  await viewMonth(page, SEP);
  assert.equal(await page.locator('.ledger-head th', { hasText: 'VAT' }).count(), 0);
  assert.equal(await button(page).getAttribute('aria-label'), 'VAT 8%: Không (tháng 9/2026)');
  assert.equal(await button(page).getAttribute('data-tip'), 'VAT 8%: Không\nTháng 9/2026');
  assert.equal(await button(page).evaluate(node => node.classList.contains('is-on')), false);
  const dialog = await openDialog(page, null);
  // Mỗi khoản một hàng, mỗi tháng một cột; không có số tiền nào trong hộp.
  assert.deepEqual(await dialog.locator('tbody th').allInnerTexts(), ['Mức VATbấm để đổi', 'Đơn giá', 'Phụ phí ban đầu', 'Phí mới sau này']);
  assert.deepEqual(await dialog.locator('[data-col]').allInnerTexts(), ['T9', 'T10', 'Về sau']);
  assert.deepEqual(await rates(dialog), ['8%', '8%', '8%']);
  assert.deepEqual(await ticks(dialog), { 'Đơn giá': [], 'Phụ phí ban đầu': [], 'Phí mới sau này': [] });
  assert.doesNotMatch(await dialog.innerText(), /\d\.\d{3}/);
  assert.equal(await saveOf(dialog).isDisabled(), true);
  await drag(page, cell(dialog, SEP, 'price'), cell(dialog, LATER, 'price'));
  assert.deepEqual(await ticks(dialog), { 'Đơn giá': [SEP, OCT, LATER], 'Phụ phí ban đầu': [], 'Phí mới sau này': [] });
  await saveAndClose(page, dialog);
  assert.deepEqual(saves(world).map(({ settings, confirm_typed: confirmed }) => [settings, confirmed]),
    [[[set(SEP, { price: true }), set(OCT, { price: true }), set('2026-11', { price: true, ...FUTURE })], false]]);
  assert.equal(await page.locator('.cn-toast-text').innerText(), 'Đã lưu VAT cho T9 – T10/2026 và các tháng sau.');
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
  assert.equal(await button(page).getAttribute('aria-label'), 'VAT 8%: Đơn giá (tháng 9/2026)');
  assert.equal(await button(page).evaluate(node => node.classList.contains('is-on')), true);
  await page.keyboard.press('Escape');
  await page.locator('.history-toggle').evaluate(element => element.click());
  const event = page.locator('.history-items li', { hasText: 'VAT' }).first();
  await event.waitFor();
  assert.match(await event.innerText(), /từ T9\/2026: Không → 8% đơn giá/);
}, october));

// Năm sau VAT về 10%: hàng Mức VAT đổi riêng từng tháng, tháng cũ giữ nguyên.
test('Mức VAT: bấm ô Về sau thành 10%, tháng cũ giữ 8% và giữ nguyên nợ; kéo ở hàng mức không đụng các khoản và ngược lại', async () => withPage(async ({ page, world }) => {
  const dialog = await openDialog(page);
  const before = world.trips[0].amount_vnd;
  await cell(dialog, LATER, 'rate').click();
  assert.deepEqual(await rates(dialog), ['8%', '8%', '10%']);
  // Kéo từ khoản lên hàng mức: chỉ các khoản đổi. Kéo từ hàng mức xuống: chỉ mức đổi.
  await drag(page, cell(dialog, SEP, '9'), cell(dialog, SEP, 'rate'));
  assert.deepEqual([await rates(dialog), await ticks(dialog)], [['8%', '8%', '10%'], { 'Đơn giá': [SEP, OCT, LATER], 'Phụ phí ban đầu': [SEP], 'Phí mới sau này': [] }]);
  await drag(page, cell(dialog, SEP, '9'), cell(dialog, SEP, 'price'));   // kéo từ ô đang có: bỏ cả hai
  assert.deepEqual(await ticks(dialog), { 'Đơn giá': [OCT, LATER], 'Phụ phí ban đầu': [], 'Phí mới sau này': [] });
  await cell(dialog, SEP, 'price').click();
  await drag(page, cell(dialog, OCT, 'rate'), cell(dialog, OCT, 'other'));
  assert.deepEqual([await rates(dialog), (await ticks(dialog))['Đơn giá']], [['8%', '10%', '10%'], [SEP, OCT, LATER]]);
  await cell(dialog, OCT, 'rate').click();
  // Chữ "Mức VAT" không phải nút: bấm nhầm không đổi mức mọi tháng cũ.
  assert.equal(await dialog.locator('tbody tr').first().locator('th button').count(), 0);
  await saveAndClose(page, dialog);
  assert.deepEqual(saves(world).map(item => item.settings), [[set('2026-11', { rate_pct: 10, price: true, ...FUTURE })]]);
  assert.equal(world.trips[0].amount_vnd, before);
  assert.equal(await page.locator('.cn-toast-text').innerText(), 'Đã lưu VAT cho các tháng sau.');
  await page.locator('.history-toggle').evaluate(element => element.click());
  assert.match(await page.locator('.history-items li', { hasText: 'VAT' }).first().innerText(), /từ T11\/2026: 8% đơn giá → 10% đơn giá/);
}, world => {
  october(world);
  world.vat = [{ from_month: '2026-09-01', base: 'price', rate_pct: 8 }];
  Object.assign(world.trips[0], { vat_vnd: '4000000', amount_vnd: '54000000' });
}));

test('Tháng mức 10%: nút, tên cột và tiền VAT theo 10%', async () => withPage(async ({ page }) => {
  await page.locator('.trip-tools').waitFor();
  await viewMonth(page, SEP);
  assert.equal(await button(page).getAttribute('aria-label'), 'VAT 10%: Đơn giá (tháng 9/2026)');
  await page.locator('.ledger-head th', { hasText: 'VAT 10%' }).waitFor();
  assert.equal(await page.locator('#thang-2026-09 tr[data-row="trip-11"] td.vat').innerText(), '5.000.000');
}, world => {
  october(world);
  world.vat = [{ from_month: '2026-09-01', base: 'price', rate_pct: 10 }];
  Object.assign(world.trips[0], { vat_vnd: '5000000', amount_vnd: '55000000' });
}));

test('Chọn từng khoản: bấm tên tháng là cả chuyến trừ Bảo hiểm; tích Bảo hiểm vẫn được; bấm tên khoản là mọi tháng', async () => withPage(async ({ page, world }) => {
  const dialog = await openDialog(page);
  assert.deepEqual(await dialog.locator('tbody th').allInnerTexts(), ['Mức VATbấm để đổi', 'Đơn giá', 'Phụ phí ban đầu', 'Phí mới sau này', 'Bảo hiểmđã gồm VAT']);
  const insured = dialog.locator('tbody tr', { hasText: 'Bảo hiểm' }).locator('small'), calm = await insured.evaluate(node => getComputedStyle(node).color);
  await dialog.locator(`[data-col="${SEP}"]`).click();
  assert.deepEqual(await ticks(dialog), { 'Đơn giá': [SEP], 'Phụ phí ban đầu': [SEP], 'Phí mới sau này': [SEP], 'Bảo hiểm': [] });
  await cell(dialog, SEP, '4').click();
  assert.deepEqual((await ticks(dialog))['Bảo hiểm'], [SEP]);
  assert.notEqual(await insured.evaluate(node => getComputedStyle(node).color), calm);   // khoản đã gồm VAT mà vẫn tích: chữ nhắc đổi màu
  // Bỏ "Phí mới sau này" thì các loại đang có đứng yên.
  await cell(dialog, SEP, 'other').click();
  assert.deepEqual(await ticks(dialog), { 'Đơn giá': [SEP], 'Phụ phí ban đầu': [SEP], 'Phí mới sau này': [], 'Bảo hiểm': [SEP] });
  // Bấm tên khoản: mọi tháng; bấm lần nữa thì bỏ hết.
  await dialog.locator('[data-row="price"]').click();
  assert.deepEqual((await ticks(dialog))['Đơn giá'], [SEP, OCT, LATER]);
  await dialog.locator('[data-row="price"]').click();
  assert.deepEqual((await ticks(dialog))['Đơn giá'], []);
  await cell(dialog, SEP, '9').click();
  await saveAndClose(page, dialog);
  // Chỉ tính trên Bảo hiểm 1.000.000 của dòng sổ gốc.
  assert.deepEqual(saves(world).map(item => item.settings), [[set(SEP, { except: [4] })]]);
  assert.equal(await page.locator('#thang-2026-09 tr[data-row="legacy-22"] td.vat').innerText(), '80.000');
  assert.equal(await button(page).getAttribute('aria-label'), 'VAT 8%: Tự chọn (tháng 9/2026)');
  assert.equal(await page.locator('.cn-toast-text').innerText(), 'Đã lưu VAT cho T9/2026.');
  await page.locator('.history-toggle').evaluate(element => element.click());
  assert.match(await page.locator('.history-items li', { hasText: 'VAT' }).first().innerText(), /T9\/2026: Không → 8% Bảo hiểm/);
}, world => {
  october(world);
  world.legacy[1].fee_lines.push({ id: 502, fee_type_id: 4, amount_vnd: '1000000', note: null });
  world.legacy[1].current.counted_vnd = '94000000';
  world.legacy[1].current.other_fee_vnd = '4000000';
}));

test('Dòng đã có khoản phụ phí đúng bằng VAT: hỏi trước, chỉ lưu khi tích xác nhận; đổi lựa chọn thì phải tích lại', async () => withPage(async ({ page, world }) => {
  const dialog = await openDialog(page), typed = dialog.locator('.vat-typed');
  assert.equal(await typed.isVisible(), false);
  await cell(dialog, SEP, 'price').click();
  await typed.waitFor();
  assert.match(await typed.innerText(), /1 chuyến đã có khoản phụ phí đúng bằng VAT của đơn giá[\s\S]*tính hai lần/);
  assert.equal(await saveOf(dialog).isDisabled(), true);
  await typed.locator('input').check();
  assert.equal(await saveOf(dialog).isDisabled(), false);
  await cell(dialog, SEP, 'other').click();
  assert.equal(await typed.locator('input').isChecked(), false);
  await typed.waitFor();
  await typed.locator('input').check();
  await saveAndClose(page, dialog);
  assert.deepEqual(saves(world).map(item => [item.settings, item.confirm_typed]), [[[set(SEP, { price: true, other: true, except: [4, 9] })], true]]);
}, world => {
  october(world);
  world.legacy[1].fee_lines = [{ id: 501, fee_type_id: 9, amount_vnd: '7200000', note: null }];
}));

test('Bàn phím: mũi tên đi từng ô, phím cách đổi ô; mở ở tháng đang xem', async () => withPage(async ({ page }) => {
  for (const month of [OCT, SEP]) {
    const dialog = await openDialog(page, month);
    assert.equal(await dialog.locator('[data-col][aria-current]').getAttribute('data-col'), month);
    assert.deepEqual(await page.evaluate(() => [document.activeElement.dataset.month, document.activeElement.dataset.item]), [month, 'price']);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
  }
  const dialog = await openDialog(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  assert.deepEqual(await ticks(dialog), { 'Đơn giá': [], 'Phụ phí ban đầu': [OCT], 'Phí mới sau này': [] });
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  assert.deepEqual(await rates(dialog), ['8%', '10%', '8%']);
}, world => { october(world); world.trips.push({ ...world.trips[0], id: 12, month: '2026-10-01', container: 'DEMU7654321', event_date: '2026-10-02' }); }));

test('Hộp VAT: Esc đóng và trả tiêu điểm về nút; tháng có cờ khóa vẫn đổi được; máy chủ từ chối thì hiện câu báo, hộp còn mở', async () => withPage(async ({ page, world }) => {
  const dialog = await openDialog(page);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.activeElement?.matches('.trip-tools .vat-settings-open') && document.activeElement.getClientRects().length > 0), true);
  await openDialog(page, null);
  await cell(dialog, SEP, 'price').click();
  await waitSave(dialog);
  world.failNext = { error: 'NO_CHANGE', message: 'Nội dung không thay đổi.' };
  const asked = world.vatPreviews.length;
  await saveOf(dialog).click();
  await dialog.locator('.cn-error', { hasText: 'Nội dung không thay đổi.' }).waitFor();
  await waitSave(dialog);
  assert.equal(world.vatPreviews.length, asked + 1);   // đọc lại số rồi mới cho bấm tiếp
  assert.deepEqual((await ticks(dialog))['Đơn giá'], [SEP]);
}, world => { october(world); world.locks = [{ month: '2026-09-01', locked: true }, { month: '2026-10-01', locked: true }]; }));

test('Không đọc được máy chủ thì báo lỗi và chưa cho lưu; đổi ô nữa thì hỏi lại', async () => withPage(async ({ page, world }) => {
  const dialog = await openDialog(page);
  world.previewVatFail = true;
  await cell(dialog, SEP, 'price').click();
  await dialog.locator('.cn-error', { hasText: 'Sổ tạm thời không truy cập được.' }).waitFor();
  assert.equal(await saveOf(dialog).isDisabled(), true);
  world.previewVatFail = false;
  await cell(dialog, OCT, 'price').click();
  await waitSave(dialog);
  assert.equal(await dialog.locator('.cn-error').innerText(), '');
}, october));

// Mất kết quả giữa chừng: không nói "chưa lưu được" (có thể đã ghi), chỉ đường tới nút Thử lại ở đầu sổ.
test('Hộp VAT: máy chủ chưa rõ đã ghi thì nói chưa rõ, không báo đã lưu', async () => withPage(async ({ page, world }) => {
  const dialog = await openDialog(page);
  await cell(dialog, SEP, 'price').click();
  await waitSave(dialog);
  world.failNext = { error: 'RESULT_UNKNOWN', message: 'Chưa rõ kết quả.' };
  await saveOf(dialog).click();
  await dialog.locator('.cn-error', { hasText: 'Chưa rõ đã lưu chưa. Đóng hộp này rồi bấm Thử lại ở đầu sổ.' }).waitFor();
  assert.equal(await page.getByText('Đã lưu VAT').count(), 0);
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await page.locator('.retry-command').waitFor();
}, october));

// CHUAN-GIAO-DIEN-01: hộp VAT là hộp nhập. Bấm trượt ra nền không đóng; Đóng hay Esc giữ lựa chọn chưa lưu làm nháp của sổ,
// mở lại thấy "Nháp chưa ghi"; Xóa nháp trả về lựa chọn đang dùng. Không gửi lệnh nào khi chưa bấm Lưu.
test('Hộp VAT: bấm nền không đóng; Đóng, Esc giữ nháp; bấm đi bấm lại về như cũ thì không còn nháp; Xóa nháp về lựa chọn đang dùng', async () => withPage(async ({ page, world }) => {
  const dialog = await openDialog(page), draft = dialog.locator('.cn-draft');
  assert.equal(await draft.isVisible(), false);
  await cell(dialog, SEP, 'price').click();
  await page.mouse.click(5, 5);
  assert.equal(await dialog.isVisible(), true);
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await openDialog(page, null);
  assert.equal(await draft.innerText(), 'Nháp chưa ghi\nXóa nháp');
  assert.deepEqual((await ticks(dialog))['Đơn giá'], [SEP]);
  await cell(dialog, LATER, 'rate').click();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await openDialog(page, null);
  assert.deepEqual([await rates(dialog), (await ticks(dialog))['Đơn giá']], [['8%', '8%', '10%'], [SEP]]);
  await dialog.getByRole('button', { name: 'Xóa nháp' }).click();
  assert.equal(await draft.isVisible(), false);
  assert.deepEqual([await rates(dialog), (await ticks(dialog))['Đơn giá']], [['8%', '8%', '8%'], []]);
  // Bấm rồi bấm lại: không còn gì để ghi nên không thành nháp.
  await cell(dialog, SEP, 'price').click();
  await cell(dialog, SEP, 'price').click();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await openDialog(page, null);
  assert.equal(await draft.isVisible(), false);
  assert.deepEqual(saves(world), []);
}, october));

test('Sổ đã đặt VAT theo tháng: bảng hiện đúng từng tháng, đọc lại sau khi sổ đổi', async () => withPage(async ({ page, world }) => {
  let dialog = await openDialog(page);
  assert.deepEqual([await rates(dialog), await ticks(dialog)], [['8%', '10%', '10%'], { 'Đơn giá': [SEP, OCT], 'Phụ phí ban đầu': [OCT], 'Phí mới sau này': [OCT] }]);
  await page.keyboard.press('Escape');
  world.vat = [{ from_month: '2026-10-01', base: 'price', rate_pct: 8 }];
  world.version += 1;
  await reload(page);
  dialog = await openDialog(page);
  assert.deepEqual((await ticks(dialog))['Đơn giá'], [OCT, LATER]);
}, world => {
  october(world);
  world.vat = [{ from_month: '2026-09-01', base: 'price' }, { from_month: '2026-10-01', base: 'row', rate_pct: 10 }, { from_month: '2026-11-01', base: 'none', rate_pct: 10 }];
}));

const debitVat = (vat, label, first, second) => test(`Debit note của tháng sổ có VAT (${label}): ô VAT khóa theo sổ, VAT cả dòng sổ gốc, ACCOUNT STATUS in được`, async () => withPage(async ({ page }) => {
  await page.locator('#thang-2026-09 .debit-open').click();
  const dialog = page.locator('.debit-dialog');
  const view = page.frameLocator('.debit-preview');
  await dialog.locator('.dn4-look').click();
  await view.locator('[data-page]').first().waitFor();
  const select = dialog.locator('select[name="vat"]');
  assert.equal(await select.isDisabled(), true);
  // Ô ở đầu hộp ghi mức, cách tính nằm ở lời nhắc khi rê chuột.
  assert.equal(await select.locator('option:checked').innerText(), `VAT ${vat.rate_pct}% theo sổ`);
  assert.ok((await select.getAttribute('title')).startsWith(`Theo sổ: ${label}.`));
  assert.equal(await dialog.locator('[name="accountStatus"]').isDisabled(), false);
  const text = await view.locator('[data-page]').first().innerText(), money = value => value.toLocaleString('en-US');
  assert.match(text, new RegExp(`VAT ${vat.rate_pct}%[\\s\\S]*${money(first)}[\\s\\S]*${money(50000000 + first)}`));
  assert.ok(text.includes(money(second)) && text.includes(money(93000000 + second)), text);
}, world => {
  world.debitConfig = V4;
  world.vat = [{ from_month: '2026-09-01', ...vat }];
  world.trips = world.trips.map(trip => ({ ...trip, vat_vnd: String(first), amount_vnd: String(50000000 + first) }));
  world.legacy[1].vat_vnd = String(second);
}));
debitVat({ base: 'price', rate_pct: 8 }, '8% trên đơn giá', 4000000, 7200000);
debitVat({ base: 'custom', rate_pct: 10, price: true, other: false, except: [9] }, '10% trên các khoản đã chọn', 5000000, 9300000);
