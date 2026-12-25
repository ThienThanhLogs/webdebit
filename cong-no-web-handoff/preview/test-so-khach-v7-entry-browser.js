/* Trình duyệt (Playwright) cho hộp "Ghi phiếu thu" có bước xem lại, băng kết quả, "Hủy phiếu vừa ghi"
 * (SO-GON-04, SO-KHACH-MOT-TO-01 (8), specs/so-khach-mot-to.md). Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, withPage, posts, settled } = require('./so-khach-v7-browser-world');

const today = `${clock.slice(8, 10)}/${clock.slice(5, 7)}/${clock.slice(0, 4)}`;
const thisMonth = `${Number(clock.slice(5, 7))}/${clock.slice(0, 4)}`;
const drawer = page => page.locator('.entry-drawer');
// Bước xem lại đọc theo dòng: { 'Số tiền': '…', 'Hình thức': '…', … }, và còn nợ [trước, sau] phiếu.
const facts = page => drawer(page).locator('.entry-review .entry-sum>div').evaluateAll(rows => Object.fromEntries(rows.map(row => [row.querySelector('dt').textContent, row.querySelector('dd').textContent])));
const due = page => drawer(page).locator('.entry-change').evaluate(node => [node.firstChild.textContent, node.querySelector('b').textContent]);
// Số dưới 100.000 đ phải tích "Đúng số này" ở bước xem lại (PHIEU-WEB-01, review #676 lần 2); các test này dùng số nhỏ cho gọn.
const confirmSmall = async page => { const ok = page.locator('.entry-drawer .entry-review .entry-doubt-ok'); if (await ok.count()) await ok.check(); };
const receiptPosts = world => posts(world).filter(([path]) => path === '/api/v7/receipts');
// Mở khung, gõ ngày và số tiền, Enter ở ô Số tiền: sang bước xem lại.
async function fill(page, date, amount) {
  if (await drawer(page).isHidden()) await page.locator('.entry-open').click();
  await drawer(page).locator('.receipt-date').fill(date);
  await drawer(page).locator('.receipt-amount').fill(amount);
  await drawer(page).locator('.receipt-amount').press('Enter');
  await confirmSmall(page);
}

test('Ghi phiếu thu: một nút ở khối phiếu thu, Enter ra bước xem lại (chưa gửi), Tab tới Ghi phiếu rồi Enter mới ghi đúng một lệnh', async () => withPage(async ({ page, world, shot }) => {
  const open = page.locator('.pay-foot .entry-open');
  assert.equal(await open.innerText(), '+ Ghi phiếu thu');
  await open.click();
  // Mở hộp là gõ được số tiền ngay; ngày thu để trống (người dùng chốt 25/12/2026).
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('receipt-amount')), true);
  assert.equal(await drawer(page).locator('.receipt-date').inputValue(), '');
  assert.equal(await drawer(page).locator('#entry-title').innerText(), 'Ghi phiếu thu');
  // Bước nhập ít chữ (23/12/2026): không cột nhãn, nút phụ chỉ có hình; mỗi ô và nút vẫn có tên cho máy đọc màn hình.
  assert.deepEqual(await drawer(page).locator('.entry-form :is(label,span,button,summary)').evaluateAll(nodes => nodes.filter(node => node.checkVisibility() && node.getBoundingClientRect().width > 1 && !node.closest('.entry-notes')).map(node => node.textContent.trim()).filter(Boolean)),
    ['Thu tiền', 'Cấn trừ', 'Ứng trước', 'Khác', 'Hôm nay', 'Không rõ ngày', '⋯', 'Xem lại']);
  for (const name of ['Số tiền', 'Ngày thu', 'Ghi chú']) assert.equal(await drawer(page).getByRole('textbox', { name, exact: true }).count(), 1, name);
  for (const name of ['Đóng', 'Thêm ảnh chứng từ']) assert.equal(await drawer(page).getByRole('button', { name, exact: true }).count(), 1, name);
  assert.equal(await drawer(page).locator('.entry-more > summary').getAttribute('aria-label'), 'Thao tác khác');
  assert.deepEqual(await drawer(page).locator('.entry-more-menu button').allTextContents(), ['Cấn trừ từ sổ khác…']);
  await drawer(page).getByRole('button', { name: 'Hôm nay', exact: true }).click();
  assert.equal(await drawer(page).locator('.receipt-date').inputValue(), today);
  await drawer(page).locator('.receipt-amount').fill('50.000.000');
  await drawer(page).locator('.receipt-reference').fill('CK 123');
  await drawer(page).locator('.receipt-reference').press('Enter');
  const review = drawer(page).locator('.entry-review');
  await review.waitFor();
  assert.equal(await drawer(page).locator('#entry-title').innerText(), 'Xác nhận phiếu thu');
  // Sổ giả đang xem tháng khác tháng của phiếu, và có chuyến chưa đủ giá: nói rõ phiếu vào tháng nào, số nợ mang nhãn tạm tính như đầu sổ.
  assert.deepEqual(await facts(page), { 'Số tiền': '50.000.000 đ', 'Hình thức': 'Thu tiền', 'Ngày thu': `${today} · vào sổ T${thisMonth}`, 'Ghi chú': 'CK 123' });
  assert.equal(await drawer(page).locator('.entry-due>span').first().innerText(), 'Còn nợ hiện tại tạm tính');
  assert.deepEqual(await due(page), ['1.250.000.000', '1.200.000.000']);
  assert.doesNotMatch(await review.innerText(), /khách dư|đang khóa/i);
  await settled(page);
  assert.equal(world.requests.length, 0, 'bước xem lại chưa gửi lệnh nào');
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('entry-sum')), true, 'SK-C2: tiêu điểm ở bản tóm tắt, không ở nút Ghi phiếu');
  await shot('entry-xem-lai');
  // Sửa lại: về ô Số tiền, số đã gõ còn nguyên.
  await drawer(page).locator('.entry-back').click();
  assert.equal(await drawer(page).locator('.receipt-amount').inputValue(), '50.000.000');
  await drawer(page).locator('.receipt-amount').press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('receipt-save')), true, 'Tab hai lần tới nút Ghi phiếu');
  await page.keyboard.press('Enter');
  await page.locator('.saved-strip').waitFor();
  await settled(page);
  assert.equal(receiptPosts(world).length, 1);
  await settled(page);
  assert.deepEqual({ ...receiptPosts(world)[0][1], idempotency_key: typeof receiptPosts(world)[0][1].idempotency_key },
    { customer_id: 1, expected_version: 1, idempotency_key: 'string', date: clock, method: 'THU TIỀN', amount_vnd: '50000000', reference: 'CK 123' });
  // Ghi xong: khung đóng và về trống; băng kết quả ghi phần trừ nợ theo sổ vừa tải; dòng phiếu tô và nằm trong tầm nhìn.
  assert.equal(await drawer(page).isHidden(), true);
  assert.match(await page.locator('.saved-strip').innerText(),
    new RegExp(`Đã ghi phiếu PH-001 · 50\\.000\\.000 đ · ngày ${today.replace(/\//g, '\\/')} · trừ nợ T${thisMonth.replace('/', '\\/')} 50\\.000\\.000\\.`));
  assert.equal(await page.locator('tr.pay-row:has(td[data-pid="PH-001"][data-field="date"])').evaluate(row => row.classList.contains('just-saved')), true);
  // Màu tô phải thấy thật trên phiếu (SO-KHACH-MOT-TO-01: danh sách phiếu đứng riêng, không còn nhận màu của dòng sổ).
  assert.notEqual(await page.locator('tr.pay-row.just-saved').evaluate(row => getComputedStyle(row, '::before').backgroundColor), 'rgba(0, 0, 0, 0)');
  await page.locator('.entry-open').click();
  assert.equal(await drawer(page).locator('.receipt-amount').inputValue(), '');
  await shot('entry-da-ghi');
}, world => { world.total = '1250000000'; }));

// Hai nút đứng cùng một chỗ ở hai bước nên cú thứ hai của một lần bấm đúp rơi đúng nút Ghi phiếu.
test('Bấm đúp (hay chạm đúp) "Xem lại" chỉ sang bước xem lại, không ghi phiếu', async () => withPage(async ({ page, world }) => {
  for (const kind of ['chuột', 'chạm']) {
    await page.locator('.entry-open').click();
    await drawer(page).locator('.receipt-amount').fill('2.000.000');
    await drawer(page).locator('.entry-today').click();
    const next = await drawer(page).locator('.entry-next').boundingBox();
    if (kind === 'chuột') await drawer(page).locator('.entry-next').dblclick();
    else await drawer(page).locator('.entry-next').evaluate(async node => {
      const tap = target => target.dispatchEvent(new PointerEvent('click', { bubbles: true, cancelable: true, pointerType: 'touch', detail: 1 }));
      tap(node);
      await new Promise(resolve => setTimeout(resolve, 60));
      tap(document.querySelector('.entry-drawer .receipt-save'));
    });
    await drawer(page).locator('.entry-review').waitFor();
    const save = await drawer(page).locator('.receipt-save').boundingBox();
    assert.ok(save.x < next.x + next.width && next.x < save.x + save.width && Math.abs(save.y - next.y) < next.height, 'hai nút chồng chỗ nhau nên mới phải chặn');
    await settled(page);
    assert.equal(world.requests.length, 0, kind);
    assert.equal(await drawer(page).locator('.entry-review').isVisible(), true, 'vẫn ở bước xem lại');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    assert.equal(await drawer(page).isHidden(), true);
  }
}));

test('SK-C2: gõ ngày, số tiền, Enter, Enter (kể cả giữ phím) không gửi lệnh ghi; Tab tới Ghi phiếu rồi Enter ghi đúng một lệnh', async () => withPage(async ({ page, world }) => {
  await fill(page, today, '2000000');
  const review = drawer(page).locator('.entry-review');
  await review.waitFor();
  await page.keyboard.press('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');   // phím giữ lặp (event.repeat)
  await page.keyboard.up('Enter');
  await settled(page);
  assert.equal(world.requests.length, 0, 'Enter, Enter và giữ Enter không gửi lệnh nào');
  assert.equal(await review.isVisible(), true, 'bước Xem lại vẫn mở');
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('entry-sum')), true);
  // Ghi có chủ ý: Tab tới Ghi phiếu rồi Enter.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('receipt-save')), true);
  await page.keyboard.press('Enter');
  await page.locator('.saved-strip').waitFor();
  await settled(page);
  assert.equal(receiptPosts(world).length, 1);
  assert.equal(receiptPosts(world)[0][1].amount_vnd, '2000000');
}));

test('SK-N10: ô Số tiền hiện số đã hiểu có nhóm nghìn khi gõ và khi rời ô; lỗi nói dạng đúng và tắt khi sửa ô', async () => withPage(async ({ page, world, shot }) => {
  await page.locator('.entry-open').click();
  const amount = drawer(page).locator('.receipt-amount');
  const hint = drawer(page).locator('.entry-amount-hint');
  const error = drawer(page).locator('.receipt-amount-error');
  await amount.pressSequentially('1234567');
  assert.equal(await hint.innerText(), 'Hiểu là 1.234.567 đ');
  assert.equal(await amount.inputValue(), '1234567', 'đang gõ thì không đổi chữ trong ô');
  await shot('entry-so-tien-hieu-la');
  await drawer(page).locator('.receipt-reference').focus();   // rời ô
  assert.equal(await amount.inputValue(), '1.234.567');
  // Chữ chưa đọc được: giữ nguyên chữ gõ, không hiện số; lỗi chỉ khi bấm Xem lại.
  await amount.fill('45tr');
  assert.equal(await hint.innerText(), '');
  await drawer(page).locator('.receipt-reference').focus();
  assert.equal(await amount.inputValue(), '45tr');
  await drawer(page).locator('.receipt-date').fill(today);
  await amount.press('Enter');
  assert.match(await error.innerText(), /^Số tiền không hợp lệ\. Chỉ gõ chữ số/);
  await shot('entry-so-tien-loi');
  // Sửa ô: lỗi cũ tắt ngay, không đợi lần Xem lại sau.
  await amount.pressSequentially('0');
  assert.equal(await error.innerText(), '');
  await amount.fill('45000000');
  assert.equal(await hint.innerText(), 'Hiểu là 45.000.000 đ');
  await amount.fill('45.000.000');
  assert.equal(await hint.innerText(), '', 'chữ trong ô đã đúng dạng thì không nhắc lại');
  await settled(page);
  assert.equal(world.requests.length, 0);
}));

test('Bấm Ghi phiếu hai lần nhanh vẫn một phiếu; vượt tổng nợ thì xem lại báo khách dư', async () => withPage(async ({ page, world }) => {
  await fill(page, today, '30000000');
  assert.deepEqual(await due(page), ['10.000.000', 'Khách dư 20.000.000']);
  await drawer(page).locator('.receipt-save').dblclick();
  await page.locator('.saved-strip').waitFor();
  await settled(page);
  assert.equal(receiptPosts(world).length, 1);
  assert.equal(world.receipts.length, 1);
}, world => { world.total = '10000000'; }));

test('Chặn tại ô trước khi gửi: ngày sai, ngày sau hôm nay, thiếu số tiền, số 0; Esc đóng khung', async () => withPage(async ({ page, world }) => {
  await fill(page, '', '1000');
  assert.equal(await drawer(page).locator('.receipt-date-error').innerText(), 'Nhập ngày thu, hoặc tích "Không rõ ngày".');
  await fill(page, '32/13/2026', '1000');
  assert.equal(await drawer(page).locator('.receipt-date-error').innerText(), 'Ngày thu phải dạng dd/mm/yyyy.');
  await fill(page, '01/01/2099', '1000');
  assert.equal(await drawer(page).locator('.receipt-date-error').innerText(), 'Ngày thu không được sau hôm nay.');
  await fill(page, today, '');
  assert.equal(await drawer(page).locator('.receipt-amount-error').innerText(), 'Nhập số tiền khách trả.');
  await fill(page, today, '0');
  assert.equal(await drawer(page).locator('.receipt-amount-error').innerText(), 'Số tiền phải lớn hơn 0.');
  await fill(page, today, 'abc');
  assert.match(await drawer(page).locator('.receipt-amount-error').innerText(), /^Số tiền không hợp lệ\. Chỉ gõ chữ số.*45\.000\.000.*không gõ chữ như tr, k/);
  assert.equal(await drawer(page).locator('.entry-review').isHidden(), true);
  await settled(page);
  assert.equal(world.requests.length, 0);
  await page.keyboard.press('Escape');
  assert.equal(await drawer(page).isHidden(), true);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('entry-open')), true);
}));

test('PHIEU-WEB-01: không rõ ngày thu → chọn tháng, ghi ngày cuối tháng (không sau hôm nay) và tham chiếu "(ngày tượng trưng)"', async () => withPage(async ({ page, world, shot }) => {
  const n = Number(clock.slice(0, 4)) * 12 + Number(clock.slice(5, 7)) - 2;
  const prev = `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`;
  const prevEnd = `${prev}-${String(new Date(Date.UTC(Number(prev.slice(0, 4)), Number(prev.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;
  const shown = iso => `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  await page.locator('.entry-open').click();
  await drawer(page).locator('.receipt-unknown').check();
  assert.equal(await drawer(page).locator('.receipt-date').isDisabled(), true, 'ô ngày tắt khi không rõ ngày');
  assert.equal(await drawer(page).locator('.entry-today').isHidden(), true, 'nút Hôm nay đi cùng ô ngày');
  assert.equal(await drawer(page).locator('.receipt-month').inputValue(), '', 'tháng chưa chọn sẵn');
  assert.equal(await drawer(page).locator('.receipt-month option').count(), 13);
  // Chưa chọn tháng: chặn tại ô, không gửi.
  await drawer(page).locator('.receipt-amount').fill('2.000.000');
  await drawer(page).locator('.receipt-amount').press('Enter');
  assert.equal(await drawer(page).locator('.receipt-month-error').innerText(), 'Chọn tháng khách trả.');
  // Tháng trước: ngày cuối tháng đó.
  await drawer(page).locator('.receipt-month').selectOption(prev);
  assert.equal(await drawer(page).locator('.entry-symbolic-hint').innerText(), `Ghi ngày ${shown(prevEnd)} (ngày tượng trưng).`);
  await drawer(page).locator('.receipt-reference').fill('CK qua Zalo');
  await drawer(page).locator('.receipt-reference').press('Enter');
  const review = drawer(page).locator('.entry-review');
  await review.waitFor();
  assert.equal((await facts(page))['Ngày thu'], `${shown(prevEnd)} (ngày tượng trưng) · vào sổ T${Number(prev.slice(5))}/${prev.slice(0, 4)}`);
  await shot('entry-khong-ro-ngay');
  // Tháng hiện tại: ngày cuối tháng sau hôm nay nên lấy hôm nay (cùng luật máy Sheet).
  await drawer(page).locator('.entry-back').click();
  await drawer(page).locator('.receipt-month').selectOption(clock.slice(0, 7));
  assert.equal(await drawer(page).locator('.entry-symbolic-hint').innerText(), `Ghi ngày ${today} (ngày tượng trưng).`);
  await drawer(page).locator('.receipt-month').selectOption(prev);
  await drawer(page).locator('.receipt-amount').press('Enter');
  await drawer(page).locator('.receipt-save').click();
  await page.locator('.saved-strip').waitFor();
  await settled(page);
  assert.equal(receiptPosts(world).length, 1);
  const sent = receiptPosts(world)[0][1];
  assert.equal(sent.date, prevEnd);
  assert.equal(sent.reference, 'CK qua Zalo (ngày tượng trưng)');
  assert.equal(sent.amount_vnd, '2000000');
  // Khung về trống: bỏ đánh dấu, ô ngày bật lại.
  await page.locator('.entry-open').click();
  assert.equal(await drawer(page).locator('.receipt-unknown').isChecked(), false);
  assert.equal(await drawer(page).locator('.receipt-date').isDisabled(), false);
  assert.equal(await drawer(page).locator('.receipt-date').inputValue(), '');
  assert.equal(await drawer(page).locator('.entry-today').isVisible(), true);
  assert.equal(await drawer(page).locator('.receipt-month').isHidden(), true);
  // Cấn trừ là tên hình thức như ba hình thức kia: không rõ ngày cũng sang bước xem lại được (CAN-TRU-NHAN-01).
  await drawer(page).locator('.receipt-unknown').check();
  await drawer(page).locator('.receipt-method[value="CẤN TRỪ"]').check();
  await drawer(page).locator('.receipt-amount').fill('1000');
  await drawer(page).locator('.receipt-amount').press('Enter');
  assert.match(await drawer(page).locator('.receipt-month-error').innerText(), /Chọn tháng khách trả/);
  await drawer(page).locator('.receipt-month').selectOption(prevEnd.slice(0, 7));
  await drawer(page).locator('.receipt-amount').press('Enter');
  assert.match(await drawer(page).locator('.entry-review').innerText(), /Hình thức\s*Cấn trừ\s*Ngày thu\s*.*ngày tượng trưng/);
  assert.equal(receiptPosts(world).length, 1);
}, world => { world.total = '10000000'; }));

test('Server báo ngày sau hôm nay: về ô Ngày, không kẹt lệnh; sổ đổi dưới tay: xem lại số mới rồi ghi lại', async () => withPage(async ({ page, world }) => {
  world.failNext = { error: 'FUTURE_RECEIPT_DATE', message: 'Ngày trả không được sau hôm nay.' };
  await fill(page, today, '1000');
  await drawer(page).locator('.receipt-save').click();
  await drawer(page).locator('.receipt-date-error').filter({ hasText: 'Ngày thu không được sau hôm nay.' }).waitFor();
  assert.equal(await drawer(page).locator('.entry-form').isVisible(), true);
  // Sổ đổi giữa lúc xem lại: lệnh bị từ chối vì phiên bản, sổ tải lại, khung vẫn ở bước xem lại với số mới.
  await drawer(page).locator('.receipt-amount').press('Enter');
  await confirmSmall(page);
  world.version += 1;
  world.total = '7000';
  await drawer(page).locator('.receipt-save').click();
  await drawer(page).locator('.entry-error').filter({ hasText: 'Sổ vừa thay đổi' }).waitFor();
  assert.deepEqual(await due(page), ['7.000', '6.000']);
  await drawer(page).locator('.receipt-save').click();
  await page.locator('.saved-strip').waitFor();
  assert.equal(world.receipts.length, 1);
}));

test('Mất mạng khi ghi: khung báo chưa rõ, Thử lại gửi lại cùng lệnh, chỉ một phiếu', async () => withPage(async ({ page, world }) => {
  await fill(page, today, '2000');
  await page.route('**/api/v7/receipts', route => route.abort(), { times: 1 });
  await drawer(page).locator('.receipt-save').click();
  await drawer(page).locator('.entry-retry').waitFor();
  assert.match(await drawer(page).locator('.entry-error').innerText(), /Chưa rõ phiếu đã lưu chưa/);
  assert.equal(world.receipts.length, 0);
  await drawer(page).locator('.entry-retry').click();
  await page.locator('.saved-strip').waitFor();
  assert.equal(world.receipts.length, 1);
  await settled(page);
  assert.equal(receiptPosts(world).length, 1);
}));

test('Hủy phiếu vừa ghi: mở dòng hủy có lý do điền sẵn; lý do trống không gửi; hủy xong băng kết quả tắt', async () => withPage(async ({ page, world }) => {
  await fill(page, today, '3000');
  await drawer(page).locator('.receipt-save').click();
  await page.locator('.saved-strip .saved-void').click();
  // NUT-XOA-DONG-02: cùng hộp hỏi giữa màn như ⋯ → "Hủy phiếu…", lý do điền sẵn; nút đỏ bấm được khi đã có số tính thử.
  const reason = page.locator('.row-ask[aria-labelledby] .row-ask-reason-input');
  assert.equal(await reason.inputValue(), 'Ghi nhầm, hủy ngay sau khi ghi');
  await page.locator('.row-ask .row-ask-month').waitFor();
  await reason.fill('');
  await reason.press('Enter');
  assert.equal(await page.locator('.row-ask .row-ask-reason-error').innerText(), 'Cần nhập lý do hủy.');
  await settled(page);
  assert.equal(posts(world).some(([path]) => path === '/api/v7/receipts/void'), false);
  await reason.fill('Ghi nhầm, hủy ngay sau khi ghi');
  await reason.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.saved-strip'));
  await settled(page);
  assert.deepEqual(posts(world).at(-1)[0], '/api/v7/receipts/void');
  await settled(page);
  assert.equal(posts(world).at(-1)[1].reason, 'Ghi nhầm, hủy ngay sau khi ghi');
  assert.match(await page.locator('.void-toggle').innerText(), /1 phiếu đã hủy/);
}));

test('Dán ảnh khi chưa mở khung: khung Ghi phiếu thu tự mở và giữ ảnh', async () => withPage(async ({ page }) => {
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 120; canvas.height = 240;
    canvas.getContext('2d').fillRect(0, 0, 120, 240);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const data = new DataTransfer();
    data.items.add(new File([blob], 'anh-gia.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await drawer(page).locator('.image-thumb').waitFor();
  assert.equal(await drawer(page).isVisible(), true);
}));

test('Kiểm thử 18/12/2026 (SK-5): Xem lại → Đóng → mở lại giữ nháp và nói rõ; Xóa nháp làm khung trống, kể cả ảnh, không gửi lệnh nào', async () => withPage(async ({ page, world }) => {
  const box = drawer(page);
  await page.locator('.entry-open').click();
  assert.equal(await box.locator('.entry-clear').isHidden(), true, 'khung trống thì không có nút Xóa nháp');
  assert.equal(await box.locator('.entry-kept').isHidden(), true);
  await fill(page, today, '1000');
  await box.locator('.entry-review').waitFor();
  await box.locator('.entry-close').click();
  await page.locator('.entry-open').click();
  assert.equal(await box.locator('.receipt-amount').inputValue(), '1.000');
  // CHUAN-GIAO-DIEN-01: cùng chữ với hộp nhập chung ("Nháp chưa ghi" kèm "Xóa nháp").
  assert.equal(await box.locator('.entry-kept').innerText(), 'Nháp chưa ghi');
  assert.equal(await box.locator('.entry-clear').isVisible(), true);
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 40; canvas.height = 40;
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const data = new DataTransfer();
    data.items.add(new File([blob], 'anh-gia.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await box.locator('.image-thumb').waitFor();
  await box.locator('.entry-clear').click();
  assert.deepEqual(await box.locator('.receipt-date,.receipt-amount,.receipt-reference').evaluateAll(nodes => nodes.map(node => node.value)).then(values => values.sort()), ['', '', ''], 'ngày thu, số tiền và ghi chú đều trống');
  assert.equal(await box.locator('.image-thumb').count(), 0);
  assert.equal(await box.locator('.entry-clear').isHidden(), true);
  assert.equal(await box.locator('.entry-kept').isHidden(), true);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('receipt-amount')), true);
  // Đang gõ lần đầu thì chưa có nháp để xóa; đóng rồi mở với khung trống thì không còn câu giữ nháp.
  await box.locator('.receipt-reference').fill('CK');
  assert.equal(await box.locator('.entry-clear').isHidden(), true);
  await box.locator('.receipt-reference').fill('');
  await box.locator('.entry-close').click();
  await page.locator('.entry-open').click();
  assert.equal(await box.locator('.entry-kept').isHidden(), true);
  await settled(page);
  assert.equal(world.requests.length, 0);
}));

// PHIEU-TRUNG-01: sổ đã có phiếu chưa hủy cùng số tiền, ngày trả cách ≤ 31 ngày (ca thật 1/12/2026: lệch 21 ngày, hủy sau 3 phút).
const daysBefore = days => new Date(Date.parse(`${clock}T00:00:00Z`) - days * 86400000).toISOString().slice(0, 10);
const oldReceipt = (id, date, amount, extra = {}) => ({ id, pid: `PH-00${id}`, date, method: 'THU TIỀN', amount_vnd: amount, reference: 'CK cũ',
  voided_by_event: null, void_reason: null, allocations: [{ id, month: `${date.slice(0, 7)}-01`, kind: 'debt', amount_vnd: amount, superseded_by_event: null }], ...extra });

test('PHIEU-TRUNG-01: phiếu cùng số tiền trong 31 ngày thì bước xem lại hỏi "Vẫn ghi"; chưa tích không gửi; tích rồi ghi đúng một lệnh', async () => withPage(async ({ page, world, shot }) => {
  await fill(page, today, '5.000.000');
  const reviewBox = drawer(page).locator('.entry-review');
  const oldDay = daysBefore(21).split('-').reverse().join('/');
  assert.equal(await reviewBox.locator('.entry-dup b').innerText(), 'Vẫn ghi, đây là lần trả khác');
  assert.equal(await reviewBox.locator('.entry-dup small').innerText(), `Đã có PH-001 cùng số tiền, ngày ${oldDay} · Thu tiền · CK cũ`);
  assert.doesNotMatch(await reviewBox.innerText(), /PH-002|PH-003/, 'phiếu đã hủy và phiếu cách 32 ngày không hỏi');
  await shot('phieu-nghi-trung');
  // Enter rồi bấm Ghi phiếu khi chưa tích "Vẫn ghi": không gửi, tiêu điểm về ô "Vẫn ghi".
  await drawer(page).locator('.receipt-save').click();
  assert.equal(await drawer(page).locator('.entry-error').innerText(), 'Tích "Vẫn ghi, đây là lần trả khác" thì mới ghi được.');
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('entry-dup-ok')), true);
  await settled(page);
  assert.equal(receiptPosts(world).length, 0);
  // Sửa lại số khác thì không hỏi; quay lại số cũ thì hỏi lại từ đầu (chưa tích).
  await drawer(page).locator('.entry-back').click();
  await fill(page, today, '4.000.000');
  assert.equal(await reviewBox.locator('.entry-dup-ok').count(), 0);
  await drawer(page).locator('.entry-back').click();
  await fill(page, today, '5.000.000');
  await drawer(page).locator('.entry-dup-ok').check();
  assert.equal(await drawer(page).locator('.entry-error').innerText(), '');
  await drawer(page).locator('.receipt-save').click();
  await page.locator('.saved-strip').waitFor();
  await settled(page);
  assert.deepEqual(receiptPosts(world).map(([, body]) => body.amount_vnd), ['5000000']);
}, world => {
  world.total = '20000000';
  world.receipts.push(oldReceipt(1, daysBefore(21), '5000000'), oldReceipt(2, daysBefore(32), '5000000'),
    oldReceipt(3, daysBefore(1), '5000000', { voided_on: clock, voided_by_event: 9, void_reason: 'Ghi nhầm' }));
}));

// Băng kết quả là chỗ đọc "trừ nợ tháng nào" và bấm "Hủy phiếu vừa ghi": ghi xong phải thấy trọn, kể cả màn thấp, điện thoại, tháng nhiều phiếu
// hay đang đứng cuối sổ. Trước đó trang kéo dòng phiếu mới ra giữa màn nên băng chui dưới đầu sổ. Trang có scroll-behavior:smooth: cuộn mượt tới
// dòng rồi tới băng thì lệnh sau bị bỏ qua (lúc gọi băng còn thấy), tháng 25 phiếu băng vẫn trôi mất. Chromium trên Windows có thể tắt cuộn mượt.
for (const [width, height, had] of [[1280, 560, 4], [1280, 720, 4], [800, 600, 4], [390, 844, 4], [1280, 560, 24], [390, 844, 24]]) test(`ghi phiếu xong thấy trọn băng kết quả và nút hủy (${width}×${height}, sẵn ${had} phiếu)`, async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width, height });
  for (const fromEnd of [false, true]) {
    await fill(page, today, fromEnd ? '7.000.000' : '6.000.000');
    if (fromEnd) await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await drawer(page).locator('.receipt-save').click();
    await page.locator('.saved-strip', { hasText: fromEnd ? '7.000.000' : '6.000.000' }).waitFor();
    await page.locator('tr.just-saved').waitFor();
    await settled(page);
    const hidden = await page.evaluate(() => ['.saved-strip>span', '.saved-strip .saved-void', '.saved-strip .saved-close'].filter(selector => {
      const node = document.querySelector(selector), { left, top, bottom } = node.getBoundingClientRect();
      return [top + 2, (top + bottom) / 2, bottom - 2].some(y => !node.contains(document.elementFromPoint(left + 12, y)));
    }));
    assert.deepEqual(hidden, [], fromEnd ? 'đang đứng cuối sổ' : 'đang đứng đầu sổ');
    if (width === 1280 && had === 4) assert.equal(await page.locator('tr.just-saved').evaluate(row => {
      const { top, bottom } = row.getBoundingClientRect();
      return top >= 0 && bottom <= innerHeight;
    }), true, 'đủ chỗ thì dòng phiếu mới cũng trong màn');
  }
}, world => { for (let id = 1; id <= had; id++) world.receipts.push(oldReceipt(id, clock, String(id * 100000))); }));

// Đóng tab hay tải lại trang: sự kiện có bị chặn không, tức là trình duyệt có hỏi trước không.
const leaving = page => page.evaluate(() => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
});
test('đóng tab khi hộp Ghi phiếu thu còn chữ thì hỏi, cả ở bước xem lại; hộp trống, đã ghi hay đã đóng thì không', async () => withPage(async ({ page }) => {
  await page.locator('.entry-open').click();
  assert.equal(await leaving(page), false, 'hộp trống');
  await drawer(page).locator('.receipt-reference').fill('CK đang gõ');
  assert.equal(await leaving(page), true);
  await page.keyboard.press('Escape');
  assert.equal(await leaving(page), false, 'đã đóng, nháp vẫn giữ trong hộp');
  await fill(page, today, '50000000');
  await drawer(page).locator('.entry-review').waitFor();
  assert.equal(await leaving(page), true, 'bước xem lại');
  await drawer(page).locator('.receipt-save').click();
  await page.locator('.saved-strip').waitFor();
  await settled(page);
  assert.equal(await leaving(page), false, 'đã ghi');
}));
