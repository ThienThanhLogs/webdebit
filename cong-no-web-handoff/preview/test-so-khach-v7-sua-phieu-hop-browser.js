/* Trình duyệt (Playwright) cho hộp Sửa phiếu thu (SUA-PHIEU-01): ⋯ của phiếu → Chỉnh sửa, sửa mọi ô một chỗ, một lệnh.
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, todayMonth, withPage: openPage, posts, settled, focused, viewMonth } = require('./so-khach-v7-browser-world');

const today = `${clock.slice(8, 10)}/${clock.slice(5, 7)}/${clock.slice(0, 4)}`;
const box = page => page.locator('.edit-receipt');
const more = (page, pid) => page.locator(`.pay-row .row-more[data-more="receipt:${pid}"]`);
const text = async locator => (await locator.innerText()).replace(/\s+/g, ' ').trim();
// Lệnh đã gửi, bỏ mã sổ, version và khóa chống gửi trùng.
const sent = world => posts(world).map(([path, body]) => [path.replace('/api/v7/', ''),
  Object.fromEntries(Object.entries(body).filter(([key]) => !/version$|^idempotency|^customer/.test(key)))]);
async function open(page, pid = 'PH-001') {
  await more(page, pid).click();
  await page.getByRole('menuitem', { name: 'Chỉnh sửa' }).click();
  await box(page).waitFor();
}
const paste = page => page.evaluate(async () => {
  const canvas = document.createElement('canvas');
  canvas.width = 300; canvas.height = 600;
  canvas.getContext('2d').fillRect(0, 0, 300, 600);
  const data = new DataTransfer();
  data.items.add(new File([await new Promise(done => canvas.toBlob(done, 'image/png'))], 'anh-gia.png', { type: 'image/png' }));
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
});
const save = page => box(page).locator('.receipt-save').click();
const gone = page => box(page).waitFor({ state: 'detached' });

// Ba phiếu tháng 9/2026: PH-003 là cấn trừ hai sổ.
const withPage = (run, setup = () => {}) => openPage(run, world => {
  const paid = { method: 'THU TIỀN', voided_by_event: null, void_reason: null };
  const line = amount => [{ id: 1, month: '2026-09-01', kind: 'debt', amount_vnd: amount, superseded_by_event: null }];
  world.total = '80000000';
  world.receipts = [
    { ...paid, id: 1, pid: 'PH-001', date: '2026-09-11', reference: 'CK một', amount_vnd: '7000000', allocations: line('7000000') },
    { ...paid, id: 2, pid: 'PH-002', date: '2026-09-20', reference: null, amount_vnd: '12000000', allocations: line('12000000') },
    { ...paid, id: 3, pid: 'PH-003', date: '2026-09-13', reference: null, amount_vnd: '3000000', allocations: line('3000000'), method: 'CẤN TRỪ', offset_pair_id: 9,
      counterparty_customer_id: 2, counterparty_name: 'Khách Thử Hai' }];
  setup(world);
});

test('⋯ → Chỉnh sửa: hộp điền sẵn phiếu; đổi số tiền thấy trước → sau và còn nợ; Lưu gửi đúng ô đã đổi, một lệnh', async () => withPage(async ({ page, world, shot }) => {
  await open(page);
  const dialog = box(page);
  assert.equal(await dialog.getByRole('heading').innerText(), 'Sửa phiếu thu');
  assert.deepEqual([await dialog.locator('.receipt-amount').inputValue(), await dialog.locator('.receipt-date').inputValue(), await dialog.locator('.receipt-reference').inputValue(),
    await dialog.locator('.edit-method:checked').inputValue()], ['7.000.000', '11/09/2026', 'CK một', 'THU TIỀN']);
  for (const name of ['Số tiền', 'Ngày thu', 'Ghi chú']) assert.equal(await dialog.getByRole('textbox', { name, exact: true }).count(), 1, name);
  // Mở hộp là gõ được số mới ngay: ô Số tiền có tiêu điểm và cả số đang được chọn.
  assert.equal(await dialog.locator('.receipt-amount').evaluate(node => node === document.activeElement && node.selectionStart === 0 && node.selectionEnd === node.value.length), true);
  assert.equal(await dialog.locator('.receipt-save').isDisabled(), true, 'chưa đổi gì thì chưa có gì để lưu');
  assert.equal(await text(dialog.locator('.entry-due')), 'Còn nợ hiện tại tạm tính 80.000.000');
  await page.keyboard.type('12500000');
  assert.equal(await dialog.locator('[data-was="amount_vnd"]').innerText(), 'Hiểu là 12.500.000 đ · Trước: 7.000.000');
  assert.equal(await text(dialog.locator('.entry-due')), 'Còn nợ hiện tại tạm tính 80.000.000 sau khi lưu: →74.500.000');
  await shot('sua-phieu-doi-so-tien');
  await save(page);
  await gone(page);
  await settled(page);
  assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-001', amount_vnd: '12500000' }]]);
  assert.match(await text(page.locator('.pay-row:has([data-more="receipt:PH-001"])')), /12\.500\.000/);
  assert.match(await page.locator('.live-notice').innerText(), /Đã sửa phiếu PH-001: 7\.000\.000 → 12\.500\.000 đ\./);
  assert.equal(await focused(more(page, 'PH-001')), true, 'tiêu điểm về lại ⋯ của phiếu');
}));

test('sửa cả bốn ô rồi Enter: một lệnh, phiếu theo ngày mới, câu báo nói tháng', async () => withPage(async ({ page, world }) => {
  await open(page);
  const dialog = box(page);
  await dialog.locator('.receipt-amount').fill('8.000.000');
  await dialog.getByText('Ứng trước', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Hôm nay' }).click();
  assert.equal(await dialog.locator('.receipt-date').inputValue(), today);
  assert.match(await dialog.locator('[data-was="date"]').innerText(), new RegExp(`^Trước: 11/09/2026 · phiếu sang T${Number(clock.slice(5, 7))}/${clock.slice(0, 4)}$`));
  await dialog.locator('.receipt-reference').fill('CK hai');
  await dialog.locator('.receipt-reference').press('Enter');
  await gone(page);
  await settled(page);
  assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-001', amount_vnd: '8000000', method: 'ỨNG TRƯỚC', date: clock, reference: 'CK hai' }]]);
  assert.match(await page.locator('.live-notice').innerText(), /7\.000\.000 → 8\.000\.000 đ · chuyển sang tháng /);
  assert.equal(await page.locator('#thang-2026-09 [data-more="receipt:PH-001"]').count(), 0, 'màn ở lại tháng đang xem, phiếu đã rời tháng này');
  await viewMonth(page, todayMonth);
  assert.equal(await page.locator('.pay-row:visible [data-more="receipt:PH-001"]').count(), 1);
}));

test('Esc, Thôi, ✕ bỏ chữ vừa gõ, không gửi gì; trả ô về như cũ thì Lưu lại mờ; bỏ trống ghi chú là xóa ghi chú', async () => withPage(async ({ page, world }) => {
  const dialog = box(page);
  for (const leave of [() => page.keyboard.press('Escape'), () => dialog.getByRole('button', { name: 'Thôi' }).click(), () => dialog.getByRole('button', { name: 'Đóng' }).click()]) {
    await open(page);
    await page.keyboard.type('9000000');
    await leave();
    await gone(page);
    assert.equal(await focused(more(page, 'PH-001')), true);
  }
  await open(page);
  assert.equal(await dialog.locator('.receipt-amount').inputValue(), '7.000.000', 'mở lại thấy số đang lưu, không phải chữ đã bỏ');
  await dialog.locator('.receipt-amount').fill('9000000');
  assert.equal(await dialog.locator('.receipt-save').isEnabled(), true);
  await dialog.locator('.receipt-amount').fill('7000000');
  assert.equal(await dialog.locator('.receipt-save').isDisabled(), true);
  assert.deepEqual(sent(world), []);
  await dialog.locator('.receipt-reference').fill('');
  await save(page);
  await gone(page);
  await settled(page);
  assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-001', reference: '' }]]);
}));

test('ô sai thì báo ngay dưới ô và không gửi: số tiền chữ, trống, 0; ngày sai, ngày sau hôm nay', async () => withPage(async ({ page, world }) => {
  await open(page);
  const dialog = box(page);
  for (const [field, typed, said] of [['amount', '5tr', /Số tiền không hợp lệ/], ['amount', '', /Nhập số tiền khách trả/], ['amount', '0', /phải lớn hơn 0/],
    ['date', '31/02/2026', /dạng dd\/mm\/yyyy/], ['date', '', /Nhập ngày thu/], ['date', '01/01/2099', /không được sau hôm nay/]]) {
    const input = dialog.locator(`.receipt-${field}`), before = await input.inputValue();
    await input.fill(typed);
    await save(page);
    assert.match(await dialog.locator(`.receipt-${field}-error`).innerText(), said, typed);
    assert.equal(await focused(input), true);
    assert.equal(await dialog.locator(`.edit-was[data-was="${field === 'amount' ? 'amount_vnd' : 'date'}"]`).isVisible(), false, 'câu lỗi thay chỗ dòng Trước');
    await input.fill(before);
    assert.equal(await dialog.locator(`.receipt-${field}-error`).innerText(), '');
  }
  assert.deepEqual(sent(world), []);
}));

test('số nghi thiếu đơn vị hay trùng phiếu khác: phải tích mới lưu, câu báo nằm trong tầm mắt; sửa số khác thì hỏi lại', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 1280, height: 580 });
  await open(page);
  const dialog = box(page), asks = dialog.locator('.edit-asks input');
  await dialog.locator('.receipt-amount').fill('8500');
  await save(page);
  assert.equal(await asks.count(), 1);
  assert.equal(await focused(asks), true);
  assert.equal(await dialog.locator('.entry-error').innerText(), 'Tích "Đúng số này" thì mới lưu được.');
  for (const part of ['.edit-asks input', '.entry-error', '.receipt-save']) {
    assert.equal(await dialog.locator(part).evaluate(node => { const at = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(at.left + 4, at.top + at.height / 2)); }), true, `${part} bị che`);
  }
  await dialog.locator('.receipt-amount').fill('12.000.000');
  assert.equal(await asks.count(), 0, 'đổi số thì câu hỏi cũ tắt');
  await save(page);
  assert.match(await text(dialog.locator('.edit-asks')), /Vẫn lưu, đây là lần trả khác .*PH-002/);
  await settled(page);
  assert.deepEqual(sent(world), []);
  await asks.check();
  await save(page);
  await gone(page);
  await settled(page);
  assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-001', amount_vnd: '12000000' }]]);
}));

test('hai phiếu vốn đã giống nhau: chỉ sửa ghi chú thì không bị hỏi trùng', async () => withPage(async ({ page, world }) => {
  await open(page);
  await box(page).locator('.receipt-reference').fill('CK ba');
  await save(page);
  await gone(page);
  await settled(page);
  assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-001', reference: 'CK ba' }]]);
}, world => { world.receipts[1].amount_vnd = '7000000'; }));

test('người khác vừa sửa phiếu này: chưa lưu, hộp hiện số mới của họ, giữ chữ mình gõ; bấm Lưu lần nữa mới ghi', async () => withPage(async ({ page, world }) => {
  await open(page);
  const dialog = box(page);
  await dialog.locator('.receipt-reference').fill('CK của mình');
  Object.assign(world.receipts[0], { amount_vnd: '6500000' });
  world.version += 1;
  await save(page);
  await page.waitForFunction(() => /Sổ vừa thay đổi/.test(document.querySelector('.edit-receipt .entry-error')?.textContent ?? ''));
  await settled(page);
  assert.deepEqual([await dialog.locator('.receipt-amount').inputValue(), await dialog.locator('.receipt-reference').inputValue()], ['6.500.000', 'CK của mình']);
  assert.equal(world.receipts[0].reference, 'CK một', 'chưa ghi gì');
  world.requests.length = 0;
  await save(page);
  await gone(page);
  await settled(page);
  assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-001', reference: 'CK của mình' }]]);
  assert.equal(world.receipts[0].amount_vnd, '6500000', 'không ghi đè số của người kia');
}));

test('hai người cùng sửa số tiền, sổ đọc lại lúc hộp đang mở: không ghi đè số của người kia khi chưa cho thấy', async () => withPage(async ({ page, world }) => {
  await open(page);
  const dialog = box(page);
  await dialog.locator('.receipt-amount').fill('9.000.000');
  Object.assign(world.receipts[0], { amount_vnd: '6500000' });
  world.version += 1;
  const reads = world.reads;
  await paste(page);   // lệnh đính ảnh gặp sổ cũ nên trang đọc lại sổ
  for (let turn = 0; turn < 40 && world.reads === reads; turn++) await new Promise(done => setTimeout(done, 50));
  await settled(page);
  world.requests.length = 0;
  await save(page);
  assert.match(await dialog.locator('.entry-error').innerText(), /Sổ vừa thay đổi/);
  assert.equal(await dialog.locator('[data-was="amount_vnd"]').innerText(), 'Trước: 6.500.000');
  await settled(page);
  assert.deepEqual(sent(world), [], 'chưa gửi khi người dùng chưa thấy số mới');
  await save(page);
  await gone(page);
  await settled(page);
  assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-001', amount_vnd: '9000000' }]]);
}));

test('phiếu vừa bị hủy ở nơi khác: nói rõ, khóa hộp, chỉ còn đóng', async () => withPage(async ({ page, world }) => {
  await open(page);
  const dialog = box(page);
  await dialog.locator('.receipt-amount').fill('9000000');
  Object.assign(world.receipts[0], { voided_by_event: 77, void_reason: 'trùng', voided_on: clock });
  world.version += 1;
  await save(page);
  await page.waitForFunction(() => /vừa bị hủy ở nơi khác/.test(document.querySelector('.edit-receipt .entry-error')?.textContent ?? ''));
  assert.equal(await dialog.locator('.receipt-save').isDisabled(), true);
  await dialog.getByRole('button', { name: 'Thôi' }).click();
  await gone(page);
}));

test('máy chủ từ chối: hộp ở lại với chữ đã gõ và lý do; bấm Lưu lại được', async () => withPage(async ({ page, world }) => {
  await open(page);
  const dialog = box(page);
  await dialog.locator('.receipt-amount').fill('9000000');
  world.failNext = { error: 'INVALID_RECEIPT', message: 'Lý do thử.' };
  await save(page);
  await page.waitForFunction(() => /Lý do thử/.test(document.querySelector('.edit-receipt .entry-error')?.textContent ?? ''));
  assert.equal(await dialog.locator('.receipt-amount').inputValue(), '9.000.000');
  await save(page);
  await gone(page);
  await settled(page);
  assert.equal(world.receipts[0].amount_vnd, '9000000');
}));

test('mất mạng sau khi máy chủ đã ghi: hộp nói chưa rõ, Thử lại gửi đúng lệnh cũ cùng khóa', async () => withPage(async ({ page, world }) => {
  const keys = [];
  let drop = true;
  await page.route('**/api/v7/receipts/meta', async route => {
    const body = route.request().postDataJSON();
    keys.push(body.idempotency_key);
    if (!drop) return route.fulfill({ json: { pid: 'PH-001', version: world.version } });   // cùng khóa: máy chủ thật trả lại kết quả cũ
    drop = false;
    world.receipts[0].amount_vnd = body.amount_vnd;
    world.version += 1;
    return route.abort('connectionreset');
  });
  await open(page);
  const dialog = box(page);
  await dialog.locator('.receipt-amount').fill('9000000');
  await save(page);
  await dialog.locator('.entry-retry').waitFor();
  assert.match(await dialog.locator('.entry-error').innerText(), /Chưa rõ đã lưu chưa/);
  assert.equal(await dialog.locator('.receipt-amount').isDisabled(), true);
  assert.equal(await dialog.locator('.receipt-save').isDisabled(), true);
  await dialog.locator('.entry-retry').click();
  await gone(page);
  await settled(page);
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1], 'thử lại phải cùng khóa để không ghi hai lần');
  assert.match(await page.locator('.live-notice').innerText(), /Đã sửa phiếu PH-001: 7\.000\.000 → 9\.000\.000 đ\./);
}));

test('ảnh: dán vào hộp là vào đúng phiếu, xem cạnh ô gõ, chữ đang gõ còn nguyên; Esc thu ảnh trước rồi mới đóng hộp', async () => withPage(async ({ page, world, shot }) => {
  await open(page, 'PH-002');
  const dialog = box(page);
  await dialog.locator('.receipt-amount').fill('11.000.000');
  await paste(page);
  await dialog.locator('.image-clip').waitFor();
  await settled(page);
  assert.deepEqual(sent(world).map(([path, body]) => [path, body.pid]), [['receipts/images', 'PH-002']]);
  assert.equal(await dialog.locator('.receipt-amount').inputValue(), '11.000.000');
  await page.locator('.image-viewer.beside').waitFor();
  const photo = await page.locator('.image-viewer').boundingBox(), form = await dialog.boundingBox();
  assert.ok(photo.x + photo.width <= form.x + 1, `ảnh nằm trái hộp: ${JSON.stringify({ photo, form })}`);
  assert.equal(await page.locator('.image-viewer .image-zoom-tick').first().evaluate(node => getComputedStyle(node).borderTopWidth), '0px', 'nấc phóng ảnh không dính kiểu nút của hộp');
  await shot('sua-phieu-kem-anh');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.image-viewer').isVisible(), false);
  assert.equal(await dialog.isVisible(), true, 'Esc đầu chỉ thu ảnh');
  await save(page);
  await gone(page);
  await settled(page);
  assert.equal(world.receipts[1].amount_vnd, '11000000');
  assert.equal(world.images.length, 1);
}));

test('phiếu cấn trừ hai sổ: không có Chỉnh sửa, chỉ đổi ngày, thêm ghi chú, ảnh và hủy', async () => withPage(async ({ page }) => {
  await more(page, 'PH-003').click();
  assert.deepEqual(await page.locator('.cn-menu .cn-menu-item').allInnerTexts(), ['Đổi ngày', 'Thêm ghi chú', 'Thêm ảnh chứng từ', 'Hủy cấn trừ…']);
}));

test('điện thoại 360: hộp sát đáy, không tràn ngang, nút đủ to, lưu được', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, 'PH-002');
  const dialog = box(page), frame = await dialog.boundingBox();
  assert.ok(frame.x >= 0 && frame.x + frame.width <= 360 && Math.abs(frame.y + frame.height - 740) <= 1, JSON.stringify(frame));
  assert.equal(await dialog.evaluate(node => [...node.querySelectorAll('*')].every(item => item.scrollWidth <= item.clientWidth + 1 || !item.checkVisibility() || getComputedStyle(item).overflowX === 'visible' || item.matches('input,.sr-only'))), true);
  for (const button of await dialog.locator('button:visible').all()) assert.ok((await button.boundingBox()).height >= 40);
  await dialog.locator('.receipt-amount').fill('9000000');
  await save(page);
  await gone(page);
  await settled(page);
  assert.equal(world.receipts[1].amount_vnd, '9000000');
}));
