/* Trình duyệt (Playwright) cho cỡ chữ, "+ thêm", nhãn trạng thái dòng và đầu sổ của sổ khách V7 (SO-GON-04, PR 2c).
 * Máy chủ giả, dữ liệu giả, 1280×720; không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, posts } = require('./so-khach-v7-browser-world');

// Cỡ chữ nhỏ nhất của mọi chữ đang hiện trong ô sổ và danh sách phiếu; cỡ chữ số tiền của ô số.
const sizes = page => page.evaluate(() => {
  // Danh sách phiếu thu là bảng riêng, không còn nằm trong .ledger (SO-KHACH-MOT-TO-01).
  const shown = [...document.querySelectorAll('#app :is(.ledger, .pay-list) td, #app :is(.ledger, .pay-list) td *')].filter(node =>
    node.offsetParent !== null && [...node.childNodes].some(child => child.nodeType === 3 && child.textContent.trim()));
  const px = node => Number.parseFloat(getComputedStyle(node).fontSize);
  const small = shown.filter(node => px(node) < (node.closest('.missing') ? 13 : 14)).map(node => `${node.className || node.tagName}: ${node.textContent.trim().slice(0, 20)} (${px(node)}px)`);
  const money = [...document.querySelectorAll('#app :is(.ledger, .pay-list) td.num')].filter(td => /\d\.\d{3}/.test(td.textContent)).map(px);
  return { small, money: [...new Set(money)], overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});
// Sổ giả có phụ phí, phiếu thu có tham chiếu và phần trừ nợ, chuyến chờ kiểm, chuyến đã loại.
function rich(world) {
  world.trips.push({ id: 31, month: '2026-09-01', container: 'HOLD0000031', carrier: 'Tàu thử', event_date: '2026-09-20', origin: 'Nơi A',
    destination: 'Nơi B', unit_price_vnd: '40000000', other_fee_vnd: null, amount_vnd: null, status: 'pending_review', review_reason: 'WEB_DUPLICATE',
    is_missing_price: false, is_fee_only: false, editable: false, info_editable: true, deleted: false },
  { id: 32, month: '2026-09-01', container: 'GONE0000032', carrier: 'Tàu thử', event_date: '2026-09-21', origin: 'Nơi A', destination: 'Nơi B',
    unit_price_vnd: '40000000', other_fee_vnd: null, amount_vnd: null, status: 'rejected', is_missing_price: false, is_fee_only: false,
    editable: false, info_editable: false, deleted: false });
  world.receipts.push({ id: 1, pid: 'PH-001', date: '2026-09-25', method: 'THU TIỀN', amount_vnd: '93000000', reference: 'CK 0099', voided_by_event: null,
    void_reason: null, allocations: [{ id: 1, month: '2026-08-01', kind: 'debt', amount_vnd: '3000000', superseded_by_event: null },
      { id: 2, month: '2026-09-01', kind: 'debt', amount_vnd: '90000000', superseded_by_event: null }] });
}

test('Chữ trong sổ và danh sách phiếu ≥ 14px; số tiền 14px; không cuộn ngang ở 1280', async () => withPage(async ({ page }) => {
  const { small, money, overflow } = await sizes(page);
  assert.deepEqual(small, []);
  assert.deepEqual(money, [14]);
  assert.equal(overflow, 0);
}, rich));

test('Sổ có Shipper và 3 cột phụ phí riêng: không cần khổ chật (SO-GON-06 trả chỗ ba cột thu), số 14px, không cuộn ngang ở 1280', async () => withPage(async ({ page }) => {
  assert.equal(await page.locator('.ledger-book.tight').count(), 0);
  const { small, money, overflow } = await sizes(page);
  assert.deepEqual(small, []);
  assert.deepEqual(money, [14]);
  assert.equal(overflow, 0);
}, world => { rich(world); world.feeColumns = [1, 2, 3]; world.todayMonth = '2026-09-01'; }));

test('"+ thêm" chỉ hiện khi rê chuột vào dòng, đứng ở ô, hoặc tick chọn dòng; ô trống ghi "–"', async () => withPage(async ({ page }) => {
  const row = page.locator('tr[data-row="trip-11"]');
  const plus = row.locator('.fee-plus');
  await page.mouse.move(5, 5);
  assert.equal(await page.locator('.fee-plus:visible').count(), 0);
  assert.equal(await row.locator('.fee-dash').isVisible(), true);
  await row.locator('td').nth(1).hover();
  assert.equal(await plus.isVisible(), true);
  await page.mouse.move(5, 5);
  assert.equal(await plus.isVisible(), false);
  await row.locator('td.fee-other').focus();
  assert.equal(await plus.isVisible(), true);
  await page.locator('#customer-search').focus();
  await page.mouse.move(5, 5);
  await row.locator('.row-pick').check();   // ô tích ở cột STT (NUT-XOA-DONG-02)
  await page.mouse.move(5, 5);
  assert.equal(await plus.isVisible(), true);
}));

test('Trạng thái dòng là nhãn chữ: "chờ kiểm" bấm mở dòng kết luận, "đã loại" gạch, "Thiếu giá" có chữ', async () => withPage(async ({ page }) => {
  const review = page.locator('tr[data-row="trip-31"] .review-open');
  assert.equal(await review.innerText(), 'chờ kiểm');
  await review.click();
  await page.locator('.review-prompt').waitFor();
  const gone = page.locator('tr[data-row="trip-32"] .trip-rejected');
  assert.equal(await gone.innerText(), 'đã loại');
  assert.match(await gone.evaluate(node => getComputedStyle(node).textDecorationLine), /line-through/);
  assert.equal(await page.locator('td.missing').first().innerText(), 'Thiếu giá');
}, rich));

test('Thanh xanh trên cùng chỉ còn tên trang và điều hướng; một nút ghi phiếu dưới danh sách phiếu; thanh chuyến: cài đặt sổ, Debit Note, Làm mới', async () => withPage(async ({ page, world }) => {
  assert.equal(await page.locator('.topbar #refresh-data, .topbar .live-controls, .topbar .presence-toggle').count(), 0);
  const head = page.locator('.book-head');
  assert.deepEqual([await page.locator('.entry-open').count(), await page.locator('.pay-foot button.entry-open').count()], [1, 1]);
  assert.equal(await head.locator('.customer-switch').count(), 1);
  assert.equal(await head.locator('.page-more > summary').isVisible(), true);
  assert.match(await page.locator('.trip-tools #refresh-data').getAttribute('aria-label'), /Làm mới từ Sheet/);
  // SO-GON-06 sửa đổi 4/12/2026: Bảng giá, VAT là nút hình trên thanh chuyến, luôn thấy; không còn menu "Cài đặt ▾". "Hiện/Ẩn con trỏ"
  // nằm thẳng trong menu ⋯.
  // COT-PHU-PHI-02, COT-PHI-CANH-KHAC-01: thanh này không còn nút nào về loại phí; cột phí đổi ở tên cột, thêm ở dấu + cạnh chữ Khác.
  const order = await page.locator('.trip-tools > :is(button, .tools-sep)')
    .evaluateAll(nodes => nodes.map(node => node.classList[0] ?? node.id));
  // SO-KHACH-MOT-TO-01: ba việc của sổ (Bảng giá, VAT, Debit Note), vạch mờ, rồi Làm mới.
  assert.deepEqual(order, ['price-table-open', 'vat-settings-open', 'debit-open', 'tools-sep', 'refresh-data']);
  assert.equal(await page.locator('.fee-settings-open').count(), 0);
  assert.equal(await page.locator('.ledger-head th > .fee-col-add').isVisible(), true);
  for (const name of ['Bảng giá']) {
    const button = page.locator('.trip-tools').getByRole('button', { name, exact: true });
    assert.equal(await button.isVisible(), true, name);
    assert.equal(await button.getAttribute('data-tip'), name);
  }
  assert.match(await page.locator('.trip-tools .vat-settings-open').getAttribute('aria-label'), /^VAT 8%: /);
  // THANH-CHUYEN-01: nhóm nút bên phải chỉ dùng hình, cùng một cỡ; tên nút có ở chú thích và ở tên đọc.
  const tools = await page.locator('.trip-tools button').evaluateAll(nodes => nodes.map(node => [node.textContent.trim(), node.offsetHeight,
    Boolean(node.dataset.tip && node.getAttribute('aria-label')), node.hasAttribute('title')].join()));
  assert.deepEqual([...new Set(tools)], [',39,true,false']);
  await page.hover('#refresh-data');
  assert.match(await page.locator('#tip').innerText(), /^Làm mới từ Sheet\s+\S/);
  await page.hover('.trip-tools .vat-settings-open');
  assert.equal(await page.locator('#tip').innerText(), await page.locator('.trip-tools .vat-settings-open').evaluate(node => node.dataset.tip));
  assert.equal(await page.locator('.book-settings, .settings-menu, .book-bar > .book-tools').count(), 0);
  assert.equal(await page.locator('.page-more-menu > .presence-toggle').count(), 1);
  // Không còn hàng riêng nào giữa thanh việc và chip tháng.
  assert.equal(await page.evaluate(() => document.querySelector('.book-bar').nextElementSibling?.matches('.price-strip')), false);
  assert.equal(await page.locator('.trip-tools #updated-at').count(), 1);
  // Làm mới ở dải mới vẫn tải lại sổ như trước.
  const before = world.reads;
  // Xóa chữ "Cập nhật …" (có sẵn từ lần vẽ đầu) để lần chờ chỉ xong khi đã đọc lại và vẽ lại.
  await page.evaluate(() => { document.querySelector('#updated-at').textContent = ''; });
  await page.locator('#refresh-data').click();
  await page.waitForFunction(() => document.querySelector('#updated-at').textContent.startsWith('Cập nhật'));
  assert.equal(world.reads, before + 1);
}));

// Audit Sổ khách 19/12/2026, SK08: chữ bị cắt "…" trước đó chỉ đọc được bằng rê chuột; bàn phím và chạm thì không có cách nào ngoài vào sửa.
const ROUTE = 'Kho Mẫu Thử Nghiệm Số 27 → Cảng Mẫu Thử Nghiệm Phía Đông';
const NOTE = 'khách chuyển khoản qua ngân hàng thử nghiệm đợt hai, công ty khác trả thay theo giấy giới thiệu mẫu số ba đã đối chiếu';
const longText = world => {
  [world.trips[0].origin, world.trips[0].destination] = ROUTE.split(' → ');
  world.receipts.push({ id: 1, pid: 'PH-001', date: '2026-09-25', method: 'THU TIỀN', amount_vnd: '93000000', reference: NOTE, voided_by_event: null,
    void_reason: null, allocations: [{ id: 1, month: '2026-09-01', kind: 'debt', amount_vnd: '93000000', superseded_by_event: null }] });
};
const tip = page => page.evaluate(() => { const node = document.querySelector('#tip'); return node.hidden ? null : node.textContent; });
// Tab như người dùng (tiêu điểm đặt bằng code không phải lúc nào cũng tính là bàn phím) tới khi đứng ở phần tử cần.
async function tabTo(page, selector) {
  for (let step = 0; step < 60; step += 1) {
    if (await page.evaluate(css => document.activeElement?.matches(css), selector)) return;
    await page.keyboard.press('Tab');
  }
  assert.fail(`Tab không tới được ${selector}`);
}
// Chạm thật (touchstart, touchend của Chromium), không phải bấm chuột.
async function tap(page, locator) {
  const box = await locator.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('Chữ bị cắt "…": Tab tới là hiện đủ, Esc tắt, không vào sửa; chữ không bị cắt thì không hiện gì', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await reload(page);
  const origin = 'tr[data-row="trip-11"] [data-field="origin"]';
  assert.equal(await page.locator(origin).evaluate(node => node.scrollWidth > node.clientWidth), true, 'khung hẹp: nơi đi bị cắt');
  await page.locator('tr[data-row="trip-11"] .row-pick').focus();
  await tabTo(page, 'tr[data-row="trip-11"] [data-field="carrier"]');
  assert.equal(await tip(page), null, 'Hãng tàu hiện đủ chữ');
  await tabTo(page, origin);
  assert.equal(await tip(page), ROUTE);
  const seen = await page.evaluate(() => { const box = document.querySelector('#tip').getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth && box.top >= 0; });
  assert.equal(seen, true, 'chữ nằm trọn trong màn');
  await page.keyboard.press('Escape');
  assert.equal(await tip(page), null);
  assert.equal(await page.locator('.trip-list td input:not(.row-pick)').count(), 0, 'không mở ô sửa');
  // Ghi chú phiếu thu: màn 1280 cũng cắt.
  await page.setViewportSize({ width: 1280, height: 720 });
  await reload(page);
  await page.locator('.pay-list .receipt-edit[data-field="method"]').focus();
  await tabTo(page, '.pay-note [tabindex="0"], .pay-note[tabindex="0"]');
  assert.match(await tip(page), new RegExp(NOTE));
  assert.equal(await page.locator('.pay-list input').count(), 0);
  // Màn rộng hiện đủ tuyến: ô không có chú thích, cũng không thêm chỗ dừng Tab.
  await page.setViewportSize({ width: 1920, height: 900 });
  await reload(page);
  assert.equal(await page.locator('.trip-list [data-cut-title], .trip-list [data-cut-tab]').count(), 0);
  assert.deepEqual(posts(world), []);
}, longText));

test('Điện thoại: ghi chú phiếu thu dài quá hai dòng thì chạm lần đầu để đọc đủ, chạm lần nữa mới sửa', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  const note = page.locator('.pay-list .pay-note'), editing = page.locator('.pay-list input');
  assert.equal(await note.evaluate(node => node.scrollHeight > node.clientHeight), true, 'ghi chú dài hơn hai dòng');
  await tap(page, note);
  await page.waitForFunction(() => !document.querySelector('#tip').hidden);
  assert.match(await tip(page), new RegExp(NOTE));
  assert.equal(await editing.count(), 0, 'chạm lần đầu không vào sửa');
  await tap(page, note);
  await editing.waitFor();
  assert.deepEqual(posts(world), []);
}, longText));

test('Nhãn "chờ kiểm" hiện đủ chữ: Tab tới hay rê chuột không hiện thêm chú thích nhắc lại đúng chữ đó', async () => withPage(async ({ page }) => {
  const tag = page.locator('tr[data-row="trip-11"] .row-tag.review');
  await page.locator('tr[data-row="trip-11"] .row-pick').focus();
  await tabTo(page, 'tr[data-row="trip-11"] .row-tag.review');
  assert.equal(await tip(page), null);
  await tag.hover();
  assert.equal(await page.locator('.trip-list td.trip-amount').evaluateAll(cells => cells.filter(td => td.title).length), 0, 'rê chuột: không có chữ của trình duyệt');
}, world => { world.trips[0].status = 'pending_review'; }));

test('Chữ bị cắt "…": chạm lần đầu chỉ để đọc, chạm lần nữa mới sửa; bấm chuột vẫn sửa ngay', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await reload(page);
  const origin = page.locator('tr[data-row="trip-11"] [data-field="origin"]');
  const editing = page.locator('.trip-list td input:not(.row-pick)');
  await tap(page, origin);
  await page.waitForFunction(() => !document.querySelector('#tip').hidden);
  assert.equal(await tip(page), ROUTE);
  assert.equal(await editing.count(), 0, 'chạm lần đầu không vào sửa');
  await tap(page, origin);
  await editing.waitFor();
  await page.keyboard.press('Escape');
  await editing.waitFor({ state: 'detached' });
  await page.mouse.move(5, 5);
  await origin.click();
  await editing.waitFor();
  assert.deepEqual(posts(world), []);
}, longText));
