/* Trình duyệt (Playwright) cho hộp Sửa phiếu thu (SUA-PHIEU-01): ⋯ của phiếu → Chỉnh sửa, sửa mọi ô một chỗ, một lệnh.
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, todayMonth, withPage: openPage, posts, settled, focused, viewMonth, reload, leaving } = require('./so-khach-v7-browser-world');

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
// Nhiều màu là nhiều ảnh trong một lần dán.
const paste = (page, ...colors) => page.evaluate(async colors => {
  const data = new DataTransfer();
  for (const color of colors.length ? colors : ['black']) {
    const canvas = document.createElement('canvas');
    canvas.width = 300; canvas.height = 600;
    const pen = canvas.getContext('2d');
    pen.fillStyle = color;
    pen.fillRect(0, 0, 300, 600);
    data.items.add(new File([await new Promise(done => canvas.toBlob(done, 'image/png'))], 'anh-gia.png', { type: 'image/png' }));
  }
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, colors);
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

const later = () => { let release; const done = new Promise(resolve => { release = resolve; }); return { done, release }; };
const until = async (what, ready) => { for (let turn = 0; turn < 80; turn++) { if (await ready()) return; await new Promise(done => setTimeout(done, 50)); } assert.fail(`chờ mãi không thấy: ${what}`); };
const isBook = url => url.pathname === '/api/v7/ledger';
// Người khác sửa phiếu trên máy chủ, trang đang mở chưa biết.
const other = (world, change) => { Object.assign(world.receipts[0], change); world.version += 1; };
const said = (page, words) => until(words, async () => (await box(page).locator('.entry-error').innerText()).includes(words));
const asks = page => box(page).locator('.edit-asks input');

test('hai người cùng sửa số tiền, sổ đọc lại lúc hộp đang mở: Enter hai lần liền không ghi đè, phải tích mới lưu', async () => withPage(async ({ page, world }) => {
  await open(page);
  const dialog = box(page), amount = dialog.locator('.receipt-amount');
  await amount.fill('9.000.000');
  other(world, { amount_vnd: '6500000' });
  world.total = '80500000';
  const reads = world.reads;
  await paste(page);   // lệnh đính ảnh gặp sổ cũ nên trang đọc lại sổ
  await until('đọc lại sổ', () => world.reads > reads);
  await settled(page);
  world.requests.length = 0;
  await amount.fill('9.100.000');
  assert.equal(await text(dialog.locator('.entry-due')), 'Còn nợ hiện tại tạm tính 80.500.000 sau khi lưu: →77.900.000', 'tổng nợ và số cũ của phiếu cùng một bản sổ');
  await amount.press('Enter');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world), [], 'chưa gửi khi người dùng chưa đồng ý ghi đè');
  assert.match(await text(dialog.locator('.edit-asks')), /Vẫn lưu đè Phiếu vừa được sửa ở nơi khác: số tiền 6\.500\.000$/);
  assert.equal(await dialog.locator('[data-was="amount_vnd"]').innerText(), 'Trước: 6.500.000');
  assert.equal(await focused(asks(page)), true);
  await save(page);
  assert.deepEqual(sent(world), []);
  await asks(page).check();
  await save(page);
  await gone(page);
  await settled(page);
  assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-001', amount_vnd: '9100000' }]]);
}));

test('người khác vừa sửa đúng ghi chú, hình thức mình đang sửa: hộp nói nội dung của họ, phải tích mới ghi đè; họ sửa nữa thì hỏi lại', async () => withPage(async ({ page, world }) => {
  await open(page);
  const dialog = box(page);
  await dialog.locator('.receipt-reference').fill('CK của mình');
  await dialog.getByText('Ứng trước', { exact: true }).click();
  other(world, { reference: 'CK của họ', method: 'KHÁC' });
  await save(page);
  await said(page, 'Tích "Vẫn lưu đè"');
  await settled(page);
  assert.equal(await page.locator('.live-notice').isVisible(), false, 'hộp đã nói lý do, thông báo nổi không che nút');
  assert.match(await text(dialog.locator('.edit-asks')), /hình thức .+ · ghi chú "CK của họ"$/);
  assert.equal(await dialog.locator('.receipt-reference').inputValue(), 'CK của mình');
  await save(page);
  await settled(page);
  assert.equal(world.receipts[0].reference, 'CK của họ', 'bấm Lưu lần nữa mà chưa tích thì chưa ghi');
  await asks(page).check();
  other(world, { reference: 'CK của họ lần hai' });
  await save(page);
  await until('câu hỏi mới', async () => /lần hai/.test(await dialog.locator('.edit-asks').innerText()));
  await settled(page);
  assert.deepEqual([world.receipts[0].reference, await asks(page).isChecked()], ['CK của họ lần hai', false], 'tích cho nội dung cũ không dùng cho nội dung mới');
  await asks(page).check();
  await save(page);
  await gone(page);
  await settled(page);
  assert.deepEqual([world.receipts[0].reference, world.receipts[0].method], ['CK của mình', 'ỨNG TRƯỚC']);
}));

test('sổ vừa đổi ô khác: bấm đúp hay giữ Enter không lưu luôn; người kia đã lưu đúng nội dung mình gõ thì nói không còn gì để lưu', async () => withPage(async ({ page, world }) => {
  await open(page);
  const dialog = box(page), note = dialog.locator('.receipt-reference'), reads = () => world.reads;
  for (const [turn, act] of [
    // Câu báo hiện ra đẩy nút Lưu xuống, nên gửi thẳng hai lần bấm vào nút như khi chuột vẫn trúng nút.
    () => dialog.locator('.receipt-save').evaluate(node => { for (const detail of [1, 2]) node.dispatchEvent(new MouseEvent('click', { bubbles: true, detail })); }),
    async () => { await note.focus(); for (let press = 0; press < 4; press++) await page.keyboard.down('Enter'); await page.keyboard.up('Enter'); }].entries()) {
    await note.fill(`CK mình ${turn}`);
    other(world, { amount_vnd: String(6500000 + turn * 1000) });
    const before = reads();
    await paste(page);
    await until('đọc lại sổ', () => reads() > before);
    await settled(page);
    world.requests.length = 0;
    await act();
    await said(page, 'Sổ vừa thay đổi');
    await settled(page);
    assert.deepEqual(sent(world), [], `lần ${turn}`);
  }
  other(world, { reference: 'CK mình 1' });
  await save(page);
  await said(page, 'Phiếu đã có đúng nội dung này');
  assert.equal(await dialog.locator('.receipt-save').isDisabled(), true);
}));

test('bấm Lưu lúc một ô ở sổ còn đang ghi: chờ sổ đọc lại rồi mới so, không ghi đè số người khác vừa sửa', async () => withPage(async ({ page, world }) => {
  const reading = later();
  await page.route(isBook, async route => { await reading.done; await route.fallback(); });
  await page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').click();
  await page.keyboard.type('45000000');
  await page.keyboard.press('Enter');
  await until('giá đã ghi', () => sent(world).length === 1);
  await page.keyboard.press('Escape');
  await open(page);
  await box(page).locator('.receipt-amount').fill('9.000.000');
  other(world, { amount_vnd: '6500000' });
  await save(page);
  assert.equal(await box(page).locator('.receipt-amount').isDisabled(), true, 'đang chờ ô kia ghi xong');
  reading.release();
  await said(page, 'Tích "Vẫn lưu đè"');
  await settled(page);
  assert.equal(world.receipts[0].amount_vnd, '6500000');
  assert.equal(sent(world).some(([path]) => path === 'receipts/meta'), false);
}));

test('câu đã tích chỉ dùng cho đúng số tiền, đúng phiếu nghi trùng đó; đóng hộp mở lại thì hỏi lại', async () => withPage(async ({ page, world }) => {
  const dialog = box(page), amount = dialog.locator('.receipt-amount');
  const asked = async typed => { await amount.fill(typed); await save(page); return [await asks(page).count(), await asks(page).isChecked()]; };
  await open(page);
  assert.deepEqual(await asked('8500'), [1, false]);
  await asks(page).check();
  assert.deepEqual(await asked('8600'), [1, false], 'số khác');
  assert.deepEqual(await asked('12000000'), [1, false], 'trùng PH-002');
  await asks(page).check();
  assert.deepEqual(await asked('15000000'), [1, false], 'trùng PH-003');
  await dialog.getByRole('button', { name: 'Thôi' }).click();
  await gone(page);
  await open(page);
  for (const typed of ['8500', '12000000']) assert.deepEqual(await asked(typed), [1, false], `mở lại, ${typed}`);
  await settled(page);
  assert.deepEqual(sent(world), []);
}, world => { world.receipts[2] = { ...world.receipts[1], id: 3, pid: 'PH-003', date: '2026-09-15', amount_vnd: '15000000' }; }));

test('mất mạng, đóng hộp rồi Thử lại ở đầu sổ mà máy chủ từ chối: câu báo nói đúng phiếu chưa sửa', async () => withPage(async ({ page, world }) => {
  await page.route('**/api/v7/receipts/meta', route => route.abort('connectionreset'), { times: 1 });
  await open(page);
  await box(page).locator('.receipt-amount').fill('9000000');
  await save(page);
  await box(page).locator('.entry-retry').waitFor();
  await box(page).getByRole('button', { name: 'Thôi' }).click();
  await gone(page);
  world.failNext = { error: 'INVALID_RECEIPT', message: 'Lý do thử.' };
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await settled(page);
  assert.equal(await page.locator('.live-notice').innerText(), 'Chưa sửa phiếu PH-001: Lý do thử.');
  assert.equal(world.receipts[0].amount_vnd, '7000000');
}));

test('hộp đang mở thì sổ không tự làm mới', async () => withPage(async ({ page, world }) => {
  await open(page);
  const before = world.reads;
  await page.locator('#refresh-data').dispatchEvent('click');
  await settled(page);
  assert.equal(world.reads, before);
  await box(page).getByRole('button', { name: 'Thôi' }).click();
  await gone(page);
  await page.locator('#refresh-data').click();
  await until('đọc lại sổ', () => world.reads > before);
}));

test('đã lưu mà không đọc lại được sổ: câu báo vẫn bảo tải lại trang; sổ vừa đổi mà không đọc được thì chưa lưu và nói rõ', async () => withPage(async ({ page, world }) => {
  const dialog = box(page), deaf = route => route.abort('connectionreset');
  await open(page);
  await dialog.locator('.receipt-amount').fill('9000000');
  other(world, {});
  await page.route(isBook, deaf);
  await save(page);
  await said(page, 'Không tải được sổ mới nên chưa lưu');
  await save(page);
  assert.match(await dialog.locator('.entry-error').innerText(), /Tải lại trang/);
  assert.equal(world.receipts[0].amount_vnd, '7000000');
  await dialog.getByRole('button', { name: 'Thôi' }).click();
  await gone(page);
  await page.unroute(isBook, deaf);
  await reload(page);
  await open(page);
  await dialog.locator('.receipt-amount').fill('9000000');
  await page.route(isBook, deaf);
  await save(page);
  await gone(page);
  await settled(page);
  assert.equal(world.receipts[0].amount_vnd, '9000000');
  assert.match(await page.locator('.live-notice').innerText(), /^Đã sửa phiếu PH-001: 7\.000\.000 → 9\.000\.000 đ\..*Tải lại trang rồi kiểm tra\.$/);
}));

test('ảnh dán lúc đang lưu, hai ảnh dán liền nhau: không mất ảnh nào; bấm Lưu lúc ảnh đang gửi thì báo chờ', async () => withPage(async ({ page, world }) => {
  let hold = later();
  await page.route(/\/api\/v7\/receipts\/(meta|images)$/, async route => { await hold.done; await route.fallback(); });
  await open(page);
  const dialog = box(page);
  await dialog.locator('.receipt-amount').fill('9000000');
  await save(page);
  await paste(page, 'red');
  await paste(page, 'green');
  await page.waitForTimeout(300);
  assert.deepEqual(sent(world), []);
  hold.release();
  await gone(page);
  await until('hai ảnh', () => world.images.length === 2);
  await settled(page);
  assert.deepEqual(sent(world).map(([path, body]) => [path, body.pid]), [['receipts/meta', 'PH-001'], ['receipts/images', 'PH-001'], ['receipts/images', 'PH-001']]);
  hold = later();
  await open(page, 'PH-002');
  await dialog.locator('.receipt-amount').fill('11000000');
  await paste(page, 'blue');
  await until('ảnh đang gửi', () => page.evaluate(() => window.SoKhachV7Api.busyCount() > 0));
  await save(page);
  assert.match(await dialog.locator('.entry-error').innerText(), /Còn thao tác khác chưa xong/);
  hold.release();
  await until('ảnh thứ ba', () => world.images.length === 3);
  await settled(page);
  await save(page);
  await gone(page);
  await settled(page);
  assert.equal(world.receipts[1].amount_vnd, '11000000');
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
  assert.equal(await leaving(page), false, 'không còn gì lưu được thì đóng tab không hỏi');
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

// ---- Lỗi vặt thấy lúc review PR 1169 (25/12/2026) ----
const isImages = url => url.pathname === '/api/v7/receipts/images';
const notice = page => page.locator('.live-notice').innerText();
test('sổ vừa đổi rồi dán hai ảnh liền nhau: ảnh đầu tự gửi lại, cả hai vào phiếu', async () => withPage(async ({ page, world }) => {
  await open(page);
  other(world, { reference: 'CK của họ' });
  await paste(page, 'red');
  await paste(page, 'green');
  await until('hai ảnh', () => world.images.length === 2);
  await settled(page);
  assert.equal(await notice(page), 'Đã đính ảnh vào phiếu PH-001.');
}));

test('ảnh đầu bị máy chủ từ chối, ảnh sau lưu được: câu báo còn nói ảnh chưa lưu, một lần; dán lại đúng ảnh đó thì không nói', async () => withPage(async ({ page, world }) => {
  await open(page);
  world.failNext = { error: 'DB_UNAVAILABLE', message: 'Lý do thử.' };
  await paste(page, 'red');
  await paste(page, 'green');
  await until('ảnh sau', () => world.images.length === 1);
  await settled(page);
  assert.equal(await notice(page), 'Đã đính ảnh vào phiếu PH-001. 1 ảnh dán trước đó chưa lưu, dán lại ảnh đó.');
  await paste(page, 'blue');
  await until('nói rồi thì thôi', () => world.images.length === 2);
  await settled(page);
  assert.equal(await notice(page), 'Đã đính ảnh vào phiếu PH-001.');
  world.failNext = { error: 'DB_UNAVAILABLE', message: 'Lý do thử.' };
  await paste(page, 'red');
  await until('lý do', async () => (await notice(page)) === 'Lý do thử.');
  await paste(page, 'red');
  await until('dán lại', () => world.images.length === 3);
  await settled(page);
  assert.equal(await notice(page), 'Đã đính ảnh vào phiếu PH-001.');
}));

test('dán ba ảnh một lúc, có ảnh bị từ chối: câu cuối cùng còn trên màn vẫn đếm đủ ảnh chưa lưu', async () => withPage(async ({ page, world }) => {
  let turn = 0, refuse = [1];
  await page.route(isImages, route => (refuse.includes(++turn)
    ? route.fulfill({ status: 422, json: { error: 'IMAGE_LIMIT', message: 'Lý do thử.' } }) : route.fallback()));
  await open(page);
  await paste(page, 'red', 'green', 'blue');
  await until('hai ảnh sau', () => world.images.length === 2);
  await settled(page);
  assert.equal(await notice(page), 'Đã đính ảnh vào phiếu PH-001. 1 ảnh dán trước đó chưa lưu, dán lại ảnh đó.');
  turn = 0; refuse = [1, 3];
  await paste(page, 'red', 'orange', 'purple');
  await until('ảnh giữa', () => world.images.length === 3 && turn === 3);
  await settled(page);
  assert.equal(await notice(page), 'Lý do thử. Còn 2 ảnh vừa dán chưa lưu, dán lại các ảnh đó.');
}));

test('dán ba ảnh một lúc rồi mất mạng ở ảnh đầu: hộp nói hai ảnh sau chưa gửi', async () => withPage(async ({ page, world }) => {
  await page.route(isImages, route => route.abort('connectionreset'), { times: 1 });
  await open(page);
  await paste(page, 'red', 'green', 'blue');
  await said(page, '2 ảnh dán cùng lúc chưa gửi, dán lại sau.');
  await box(page).locator('.entry-retry').click();
  await until('ảnh đầu đã lưu', () => world.images.length === 1);
}));

test('mất mạng ở ảnh đầu, Thử lại rồi dán lại cả ba: ảnh đã có trong phiếu không bị kể là chưa lưu', async () => withPage(async ({ page, world }) => {
  await page.route(isImages, route => route.abort('connectionreset'), { times: 1 });
  await open(page);
  await paste(page, 'red', 'green', 'blue');
  await box(page).locator('.entry-retry').click();
  await until('ảnh đầu đã lưu', () => world.images.length === 1);
  await settled(page);
  await box(page).locator('.receipt-amount').focus();
  await paste(page, 'red', 'green', 'blue');
  await until('hai ảnh còn lại', () => world.images.length === 3);
  await settled(page);
  assert.equal(await notice(page), 'Đã đính ảnh vào phiếu PH-001.');
  await paste(page, 'red', 'green');
  await until('câu của máy chủ', async () => (await notice(page)) === 'Ảnh này đã có trong phiếu.');
  await settled(page);
  assert.equal(await notice(page), 'Ảnh này đã có trong phiếu.');
}));

test('ảnh cuối đã có trong phiếu mà ảnh trước đó bị từ chối: câu báo vẫn nhắc ảnh chưa lưu, một lần', async () => withPage(async ({ page, world }) => {
  await open(page);
  await paste(page, 'red');
  await until('ảnh đầu', () => world.images.length === 1);
  await settled(page);
  world.failNext = { error: 'DB_UNAVAILABLE', message: 'Lý do thử.' };
  await paste(page, 'green', 'red');
  await until('còn nhắc ảnh giữa', async () => (await notice(page)) === 'Ảnh này đã có trong phiếu. 1 ảnh dán trước đó chưa lưu, dán lại ảnh đó.');
  await settled(page);
  await paste(page, 'red');
  await until('nói rồi thì thôi', async () => (await notice(page)) === 'Ảnh này đã có trong phiếu.');
}));

// Giá ở sổ còn đang ghi, dán ảnh rồi bấm Lưu ngay: ba lệnh nối đuôi nhau.
async function priceThenPhotoThenSave(page, photo) {
  const hold = later();
  await page.evaluate(() => { window.saidAll = []; new MutationObserver(() => window.saidAll.push(document.querySelector('.live-notice')?.innerText ?? '')).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  await page.route('**/api/v7/trips/price', async route => { await hold.done; await route.fallback(); }, { times: 1 });
  await page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').click();
  await page.keyboard.type('45000000');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await open(page);
  if (photo) await page.route(isImages, photo, { times: 1 });
  await paste(page, 'red');
  await box(page).locator('.receipt-amount').fill('9000000');
  await save(page);
  hold.release();
}

test('giá, ảnh và phiếu gửi sát nhau: chờ nhau rồi lưu đủ cả ba, không báo oan là chưa rõ kết quả', async () => withPage(async ({ page, world }) => {
  await priceThenPhotoThenSave(page);
  await gone(page);
  await until('ảnh đã lưu', () => world.images.length === 1);
  await settled(page);
  assert.equal(world.receipts[0].amount_vnd, '9000000');
  assert.deepEqual(sent(world).map(([path]) => path).toSorted(), ['receipts/images', 'receipts/meta', 'trips/price']);
  assert.doesNotMatch(await page.evaluate(() => window.saidAll.join(' | ')), /chưa lưu|chưa rõ|dán lại/, 'không câu nào nói oan là ảnh hay phiếu chưa lưu');
}));

test('đang chờ để lưu phiếu mà ảnh đi trước mất mạng: hộp mời Thử lại, chưa gửi phiếu, số đã gõ còn nguyên', async () => withPage(async ({ page, world }) => {
  const retry = box(page).locator('.entry-retry');
  await priceThenPhotoThenSave(page, route => route.abort('connectionreset'));
  await retry.waitFor();
  assert.equal(await focused(retry), true);
  assert.equal(await box(page).locator('.receipt-amount').inputValue(), '9.000.000');
  assert.deepEqual(sent(world).map(([path]) => path), ['trips/price']);
  await retry.click();
  await until('ảnh đã lưu', () => world.images.length === 1);
  await settled(page);
  await save(page);
  await gone(page);
  await settled(page);
  assert.equal(world.receipts[0].amount_vnd, '9000000');
}));

test('đang chờ để lưu mà nơi khác vừa ghi phiếu giống: hộp hỏi lại, chưa lưu', async () => withPage(async ({ page, world }) => {
  await priceThenPhotoThenSave(page, async route => {
    world.receipts.push({ ...world.receipts[0], id: 99, pid: 'PH-099', reference: 'nơi khác ghi', amount_vnd: '9000000' });
    await route.fallback();
  });
  await asks(page).waitFor();
  assert.match(await text(box(page).locator('.edit-asks')), /Vẫn lưu, đây là lần trả khác/);
  assert.equal(world.receipts[0].amount_vnd, '7000000');
  await asks(page).check();
  await save(page);
  await gone(page);
  await settled(page);
  assert.equal(world.receipts[0].amount_vnd, '9000000');
}));

test('Lưu và ảnh không chờ lần đọc màu Sheet ở nền', async () => withPage(async ({ page, world }) => {
  const sheet = later();
  let held = 0;
  await page.route(url => isBook(url) && !url.searchParams.has('book'), async route => { held += 1; await sheet.done; await route.fallback(); });
  await page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').click();
  await page.keyboard.type('45000000');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await until('đang đọc màu Sheet', () => held > 0);
  await priceThenPhotoThenSave(page);
  await gone(page);
  assert.equal(world.receipts[0].amount_vnd, '9000000');
  await until('ảnh cũng không chờ', () => world.images.length === 1);
  sheet.release();
  await settled(page);
}));

test('đang chờ để lưu mà sổ không đọc lại được: hộp bảo tải lại trang, chưa gửi phiếu; Esc đóng được', async () => withPage(async ({ page, world }) => {
  // Lần đọc màu Sheet của giá mà về sau lúc ảnh bị từ chối thì trả lại sổ cũ, hộp có sổ để gửi: chặn từ đầu cho ca này luôn như nhau.
  await page.route(url => isBook(url) && !url.searchParams.has('book'), route => route.abort('connectionreset'));
  await priceThenPhotoThenSave(page, async route => {
    await page.route(isBook, book => book.abort('connectionreset'));
    await route.fulfill({ status: 409, json: { error: 'STALE_LEDGER', message: 'Lý do thử.' } });
  });
  await said(page, 'Không tải được sổ mới nên chưa lưu. Tải lại trang rồi sửa lại phiếu.');
  assert.deepEqual(sent(world).map(([path]) => path), ['trips/price']);
  await page.keyboard.press('Escape');
  await gone(page);
}));

test('đang gõ số lúc Thử lại chạy xong: con trỏ ở yên, Enter lưu đúng số đã gõ hết', async () => withPage(async ({ page, world }) => {
  const dialog = box(page), amount = dialog.locator('.receipt-amount'), hold = later();
  await page.route(isImages, route => route.abort('connectionreset'), { times: 1 });
  await open(page);
  await paste(page, 'red');
  await dialog.locator('.entry-retry').waitFor();
  await page.route(isImages, async route => { await hold.done; await route.fallback(); }, { times: 1 });
  await dialog.locator('.entry-retry').click();
  await amount.click();
  await amount.selectText();
  await page.keyboard.type('900000');
  hold.release();
  await until('ảnh đã lưu', () => world.images.length === 1);
  await settled(page);
  await page.keyboard.type('0');
  await page.keyboard.press('Enter');
  await gone(page);
  await settled(page);
  assert.equal(world.receipts[0].amount_vnd, '9000000');
}));

test('đang ở nút Thôi lúc Thử lại vẫn mất mạng rồi chạy xong: con trỏ không nhảy sang nút khác', async () => withPage(async ({ page, world }) => {
  const dialog = box(page), retry = dialog.locator('.entry-retry'), leave = dialog.getByRole('button', { name: 'Thôi' });
  await page.route(isImages, route => route.abort('connectionreset'), { times: 1 });
  await open(page);
  await paste(page, 'red');
  await retry.waitFor();
  await dialog.locator('.receipt-amount').fill('9000000');
  await save(page);
  for (const answer of ['mất mạng', 'xong']) {
    const hold = later();
    await page.route(isImages, async route => { await hold.done; await (answer === 'xong' ? route.fallback() : route.abort('connectionreset')); }, { times: 1 });
    await retry.click();
    await leave.focus();
    hold.release();
    if (answer === 'xong') await until('ảnh đã lưu', () => world.images.length === 1);
    else await until('mời Thử lại', async () => await retry.isVisible() && await retry.isEnabled());
    await settled(page);
    assert.equal(await focused(leave), true, answer);
  }
  await page.keyboard.press('Enter');
  await gone(page);
  assert.deepEqual(sent(world).filter(([path]) => path !== 'receipts/images'), [], 'Enter ở nút Thôi không lưu phiếu');
}));

test('ảnh mất mạng lúc hộp đang mở: hộp có Thử lại của mình, bấm xong thì lưu phiếu được', async () => withPage(async ({ page, world, shot }) => {
  const dialog = box(page), retry = dialog.locator('.entry-retry');
  await page.route(isImages, route => route.abort('connectionreset'), { times: 1 });
  await open(page);
  await paste(page, 'red');
  await retry.waitFor();
  assert.match(await dialog.locator('.entry-error').innerText(), /chưa rõ đã lưu chưa \(mất kết nối\)/);
  assert.equal(await focused(dialog.locator('.receipt-amount')), true, 'câu báo tự hiện không kéo tiêu điểm khỏi ô đang gõ');
  await shot('sua-phieu-anh-mat-mang');
  await paste(page, 'green');
  await said(page, 'Ảnh vừa dán chưa đính');
  await dialog.locator('.receipt-amount').fill('9000000');
  await save(page);
  assert.equal(await focused(retry), true);
  assert.deepEqual(sent(world), [], 'chưa gửi phiếu khi lệnh trước chưa rõ');
  await retry.click();
  await until('ảnh đã lưu', () => world.images.length === 1);
  await settled(page);
  assert.equal(await dialog.locator('.entry-error').innerText(), '');
  assert.equal(await dialog.locator('.receipt-amount').inputValue(), '9.000.000');
  assert.equal(await focused(dialog.locator('.receipt-save')), true);
  await save(page);
  await gone(page);
  await settled(page);
  assert.equal(world.receipts[0].amount_vnd, '9000000');
}));

test('ảnh mất mạng, Thử lại vẫn mất mạng hay bị từ chối: hộp nói đúng tình trạng', async () => withPage(async ({ page, world }) => {
  const dialog = box(page), retry = dialog.locator('.entry-retry');
  await page.route(isImages, route => route.abort('connectionreset'), { times: 2 });
  await open(page);
  await paste(page, 'red');
  await retry.click();
  await settled(page);
  assert.equal(await retry.isEnabled(), true, 'vẫn mất mạng thì bấm lại được');
  world.failNext = { error: 'IMAGE_LIMIT', message: 'Lý do thử.' };
  await retry.click();
  await said(page, 'Lý do thử.');
  await settled(page);
  assert.equal(await dialog.locator('.entry-error').innerText(), 'Chưa lưu được: Lý do thử. Nếu là ảnh vừa dán thì dán lại.');
  assert.equal(await page.locator('.live-notice').isVisible(), false, 'hộp đã nói lý do, thông báo nổi không che nút');
  assert.equal(world.images.length, 0);
}));

test('Thử lại ảnh còn đang chạy mà đóng hộp, mở phiếu khác: kết quả không viết vào hộp mới', async () => withPage(async ({ page, world }) => {
  const dialog = box(page), hold = later();
  await page.route(isImages, route => route.abort('connectionreset'), { times: 1 });
  await open(page);
  await paste(page, 'red');
  await dialog.locator('.entry-retry').waitFor();
  await page.route(isImages, async route => { await hold.done; await route.fallback(); }, { times: 1 });
  world.failNext = { error: 'IMAGE_LIMIT', message: 'Lý do thử.' };
  await dialog.locator('.entry-retry').click();
  await dialog.getByRole('button', { name: 'Thôi' }).click();
  await gone(page);
  await open(page, 'PH-002');
  await dialog.locator('.receipt-amount').fill('11000000');
  hold.release();
  await until('lý do', async () => (await notice(page)) === 'Lý do thử.');
  await settled(page);
  assert.equal(await dialog.locator('.entry-error').innerText(), '');
}));

test('mở hộp khi thao tác trước đang mất mạng: hộp nói ngay và có Thử lại', async () => withPage(async ({ page, world }) => {
  await page.route('**/api/v7/trips/price', route => route.abort('connectionreset'), { times: 1 });
  await page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').click();
  await page.keyboard.type('45000000');
  await page.keyboard.press('Enter');
  await page.locator('.retry-command').waitFor();
  await page.keyboard.press('Escape');
  await open(page);
  await box(page).locator('.receipt-amount').fill('8000000');
  const due = await text(box(page).locator('.edit-due'));
  world.total = '81500000';
  await box(page).locator('.entry-retry').click();
  await until('giá đã ghi', () => sent(world).some(([path]) => path === 'trips/price'));
  await settled(page);
  assert.equal(await box(page).locator('.entry-error').innerText(), '');
  assert.notEqual(await text(box(page).locator('.edit-due')), due);
  assert.match(await text(box(page).locator('.edit-due')), /81\.500\.000 .*80\.500\.000/, 'Còn nợ theo sổ vừa đọc lại');
}));

// ---- Hàng đợi ghi nền (HANG-DOI-GIU-SO-01) nhận cả ô gõ lúc lệnh khác đang chạy: ảnh và Lưu phải chờ được cả lúc đó ----
// Vòng chờ mà quay không nghỉ thì trang đứng hẳn: trang phải trả lời trong 3 giây.
const alive = async page => assert.ok(await Promise.race([page.evaluate(() => new Promise(done => { setTimeout(() => done(true), 50); })), new Promise(done => { setTimeout(() => done(false), 3000); })]), 'trang đứng');
const isAdjust = url => url.pathname === '/api/v7/months/adjust';
const typePrice = async page => {
  await page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').click();
  await page.keyboard.type('45000000');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
};

test('ảnh bị trả "sổ vừa đổi", giá đang chờ sau ảnh, bấm Lưu lúc sổ đang đọc lại: trang không đứng, đủ cả ba', async () => withPage(async ({ page, world }) => {
  const photo = later(), book = later();
  let sends = 0, reading = false;
  await page.route(isImages, async route => { if (sends++) return route.fallback(); await photo.done; return route.fulfill({ status: 409, json: { error: 'STALE_LEDGER', message: 'Lý do thử.' } }); });
  await open(page);
  await paste(page, 'red');
  await until('ảnh đang gửi', () => sends === 1);
  await box(page).getByRole('button', { name: 'Thôi' }).click();
  await gone(page);
  await typePrice(page);
  await open(page);
  await box(page).locator('.receipt-amount').fill('9000000');
  await page.route(isBook, async route => { reading = true; await book.done; await route.fallback(); }, { times: 1 });
  photo.release();
  await until('đang đọc lại sổ', () => reading);
  await save(page);
  await alive(page);
  book.release();
  await gone(page);
  await until('ảnh đã lưu', () => world.images.length === 1);
  await settled(page);
  assert.deepEqual([world.trips.find(trip => trip.id === 11).unit_price_vnd, world.receipts[0].amount_vnd, sends], ['45000000', '9000000', 2]);
}));

for (const answer of ['lưu được', 'bị từ chối', 'mất mạng']) test(`dán ảnh lúc ô giá còn đứng chờ sau điều chỉnh tháng, điều chỉnh ${answer}: trang không đứng, không mất giá hay ảnh`, async () => withPage(async ({ page, world }) => {
  const adjust = later();
  let sends = 0;
  await page.route(isAdjust, async route => {
    if (sends++) return route.fallback();
    await adjust.done;
    if (answer === 'mất mạng') return route.abort('connectionreset');
    return answer === 'bị từ chối' ? route.fulfill({ status: 422, json: { error: 'ADJUSTMENT_INVALID', message: 'Lý do thử.' } }) : route.fallback();
  });
  await page.locator('.add-month-adjustment[data-month="2026-09-01"]').click();
  await page.keyboard.type('+1000000');
  await page.keyboard.press('Enter');
  await until('điều chỉnh đang gửi', () => sends === 1);
  await typePrice(page);
  await open(page);
  await paste(page, 'red');
  await alive(page);
  assert.deepEqual([world.images.length, sent(world).length], [0, 0], 'giá và ảnh đứng chờ');
  adjust.release();
  await alive(page);
  if (answer === 'mất mạng') {
    await said(page, 'Ảnh vừa dán chưa đính.');
    await box(page).locator('.entry-retry').click();
    await until('giá đã lưu', () => world.trips.find(trip => trip.id === 11).unit_price_vnd === '45000000');
    await settled(page);
    await box(page).locator('.receipt-amount').focus();
    await paste(page, 'red');
  }
  await until('ảnh đã lưu', () => world.images.length === 1);
  await settled(page);
  assert.equal(world.trips.find(trip => trip.id === 11).unit_price_vnd, '45000000');
}));

test('dán ảnh lúc sổ đang đọc lại sau khi lưu giá: chờ đọc xong rồi gửi, không báo oan', async () => withPage(async ({ page, world }) => {
  const book = later();
  let reading = false;
  await page.route(isBook, async route => { reading = true; await book.done; await route.fallback(); }, { times: 1 });
  await typePrice(page);
  await until('đang đọc lại sổ', () => reading);
  await open(page);
  await paste(page, 'red');
  await alive(page);
  assert.equal(world.images.length, 0);
  book.release();
  await until('ảnh đã lưu', () => world.images.length === 1);
  await settled(page);
  assert.deepEqual(sent(world).map(([path]) => path), ['trips/price', 'receipts/images']);
}));

// ---- Đóng tab, tải lại trang lúc hộp còn chữ chưa lưu ----
test('đóng tab khi hộp còn chữ chưa lưu thì hỏi; chưa đổi gì, trả về như cũ, đã lưu hay đã đóng hộp thì không', async () => withPage(async ({ page }) => {
  const amount = box(page).locator('.receipt-amount');
  await open(page);
  assert.equal(await leaving(page), false, 'mới mở');
  await amount.fill('9000000');
  assert.equal(await leaving(page), true, 'đã đổi số');
  await amount.fill('7000000');
  assert.equal(await leaving(page), false, 'trả về như cũ');
  await amount.fill('chưa đọc được');
  assert.equal(await leaving(page), true, 'chữ chưa đọc được cũng là chữ đã gõ');
  await page.keyboard.press('Escape');
  await gone(page);
  assert.equal(await leaving(page), false, 'đã bỏ');
  await open(page);
  await amount.fill('9000000');
  await save(page);
  await gone(page);
  await settled(page);
  assert.equal(await leaving(page), false, 'đã lưu');
}));

test('tải lại trang lúc đang sửa phiếu: trình duyệt hỏi; ở lại thì hộp và chữ đã gõ còn nguyên', async () => withPage(async ({ page }) => {
  await open(page);
  await box(page).locator('.receipt-amount').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('9000000');
  const asking = page.waitForEvent('dialog', { timeout: 5000 });
  await page.evaluate(() => { setTimeout(() => location.reload()); });
  const dialog = await asking;
  assert.equal(dialog.type(), 'beforeunload');
  await dialog.dismiss();
  assert.equal((await box(page).locator('.receipt-amount').inputValue()).replace(/\D/g, ''), '9000000');
}));

test('bấm Lưu mà sổ vừa đổi ở nơi khác: trong lúc sổ đọc lại, đóng tab vẫn hỏi', async () => withPage(async ({ page, world }) => {
  await open(page);
  await box(page).locator('.receipt-amount').fill('9000000');
  other(world, { reference: 'CK của họ' });
  const reading = later(), asked = page.waitForRequest(request => isBook(new URL(request.url())));
  await page.route(isBook, async route => { await reading.done; await route.fallback(); }, { times: 1 });
  try {
    await save(page);
    await asked;   // máy chủ đã từ chối lệnh, sổ mới chưa về
    assert.equal(await leaving(page), true);
  } finally { reading.release(); }
  await said(page, 'Sổ vừa thay đổi');
  assert.equal(await leaving(page), true, 'chưa lưu, hộp còn mở');
}));
