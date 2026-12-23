/* Trình duyệt (Playwright) cho ghi chú của một chuyến ở Sổ khách (GHI-CHU-CHUYEN-01, specs/ghi-chu-chuyen.md): thêm, sửa, bỏ; đọc khi rê chuột;
 * lọc; chữ đang gõ không mất; tiền không đổi. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, posts, settled } = require('./so-khach-v7-browser-world');

const LAN = { text: 'Hẹn trả riêng chuyến này', by: 'Lan', at: '2026-09-19T03:00:00Z' };
const book = world => {
  world.trips = [{ ...world.trips[0], row_note: LAN }, { ...world.trips[0], id: 12, container: 'DEMU1234568', row_note: null }];
  world.legacy.forEach(row => { row.row_note = null; });
};
const cont = (page, key) => page.locator(`tr[data-row="${key}"]>td:nth-child(2)`);
const box = page => page.locator('.note-box');
const input = page => box(page).locator('textarea');
const viaMenu = async (page, key) => {
  await page.locator(`.row-more[data-more="${key}"]`).click();
  await page.locator('[data-act="note"]').click();
};
const marked = page => page.evaluate(() => [...document.querySelectorAll('.has-note')].map(td => td.closest('tr').dataset.row));
const shown = page => page.evaluate(() => [...document.querySelectorAll('.trip-list tr[data-row]')].filter(tr => tr.offsetHeight).map(tr => tr.dataset.row));
const money = page => page.evaluate(() => [...document.querySelectorAll('.trip-amount,.amount-total,.month-end,.book-total')].map(node => node.textContent.trim()));
const sent = world => posts(world).map(([path, body]) => [path, body.target, body.note]);

test('Ghi chú: góc xanh ở ô container, rê chuột đọc được người ghi, ngày và nội dung; dòng vẫn 35px, không đẩy chữ', async () => withPage(async ({ page }) => {
  assert.deepEqual(await marked(page), ['trip-11']);
  await cont(page, 'trip-11').hover();
  const tip = page.locator('#tip');
  assert.match(await tip.innerText(), /^Lan · 19\/09(\/2026)?\nHẹn trả riêng chuyến này$/);
  assert.equal(await cont(page, 'trip-11').innerText(), 'DEMU1234567');
  assert.deepEqual(await page.evaluate(() => [...new Set([...document.querySelectorAll('.trip-list tr[data-row]')].map(tr => tr.offsetHeight))]), [35]);
  // Bấm ô vẫn là sửa số container như trước.
  await cont(page, 'trip-11').click();
  assert.equal(await page.locator('tr[data-row="trip-11"] .info-input').inputValue(), 'DEMU1234567');
}, book));

test('Ghi chú dài nhất (500 ký tự): chữ rê chuột không chui dưới thanh điều hướng, không ra ngoài màn 1280×560', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await cont(page, 'trip-11').hover();
  await page.locator('#tip').waitFor({ timeout: 5000 });
  const hidden = await page.evaluate(() => {
    const tip = document.querySelector('#tip'), at = tip.getBoundingClientRect();
    tip.style.pointerEvents = 'auto';
    return [[at.left + 12, at.top + 4], [at.right - 12, at.top + 4], [at.left + 12, at.bottom - 4], [at.right - 12, at.bottom - 4]]
      .filter(([x, y]) => !tip.contains(document.elementFromPoint(x, y))).length;
  });
  assert.equal(hidden, 0, 'bốn góc của ô chú thích đều phải thấy được');
}, world => { book(world); world.trips[0].row_note = { ...LAN, text: 'Khách báo đổi lịch giao, chờ xác nhận lại ngày hạ vỏ. '.repeat(10).slice(0, 500) }; }));

test('Ghi chú: thêm ở ⋯, Enter ghi, Shift+Enter xuống dòng; sửa rồi bỏ; tiền không đổi, tiêu điểm về nút đã mở', async () => withPage(async ({ page, world }) => {
  const before = await money(page);
  await viaMenu(page, 'trip:12');
  assert.equal(await page.evaluate(() => document.activeElement.matches('.note-box textarea')), true);
  await page.keyboard.type('Chờ hóa đơn');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('Hỏi lại hãng tàu');
  await page.keyboard.press('Enter');
  assert.equal(await box(page).count(), 0);
  await page.locator('tr[data-row="trip-12"] .has-note').waitFor({ timeout: 5000 });
  await settled(page);
  assert.deepEqual(await marked(page), ['trip-11', 'trip-12']);
  assert.deepEqual(sent(world), [['/api/v7/trips/note', { trip_id: 12 }, 'Chờ hóa đơn\nHỏi lại hãng tàu']]);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.more), 'trip:12');
  assert.deepEqual(await money(page), before);

  await page.locator('.row-more[data-more="trip:12"]').click();
  assert.equal(await page.locator('[data-act="note"]').innerText(), 'Sửa ghi chú');
  await page.locator('[data-act="note"]').click();
  assert.equal(await input(page).inputValue(), 'Chờ hóa đơn\nHỏi lại hãng tàu');
  await box(page).locator('.note-clear').click();
  await settled(page);
  assert.deepEqual([await marked(page), sent(world).at(-1)[2]], [['trip-11'], '']);
  assert.deepEqual(await money(page), before);
}, book));

test('Ghi chú: dòng sổ gốc ghi được như chuyến web; menu của phiếu thu không có mục này', async () => withPage(async ({ page, world }) => {
  await viaMenu(page, 'legacy:22');
  await input(page).fill('Thiếu tờ khai');
  await box(page).locator('.note-save').click();
  await settled(page);
  assert.deepEqual(sent(world), [['/api/v7/trips/note', { legacy_row_id: 22 }, 'Thiếu tờ khai']]);
  assert.deepEqual(await marked(page), ['legacy-22', 'trip-11']);
  await page.locator('.row-more[data-more^="receipt:"]').first().click({ timeout: 5000 });
  assert.ok(await page.locator('.cn-menu-item').count() > 0);
  assert.equal(await page.locator('[data-act="note"]').count(), 0);
}, world => {
  book(world);
  world.receipts = [{ id: 1, pid: 'PH-001', date: '2026-09-20', method: 'THU TIỀN', amount_vnd: '1000000', reference: null, voided_by_event: null, void_reason: null,
    allocations: [{ id: 1, month: '2026-09-01', kind: 'debt', amount_vnd: '1000000', superseded_by_event: null }] }];
}));

test('Ghi chú bằng bàn phím: Shift+F2 mở, Enter lúc đang soạn dấu không ghi, Esc bỏ chữ vừa gõ và về đúng ô', async () => withPage(async ({ page, world }) => {
  await cont(page, 'trip-11').focus();
  await page.keyboard.press('Shift+F2');
  assert.equal(await input(page).inputValue(), LAN.text);
  await input(page).evaluate(area => area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));
  assert.equal(await box(page).count(), 1);
  await input(page).fill('chữ bỏ đi');
  await page.keyboard.press('Escape');
  assert.deepEqual([await box(page).count(), posts(world).length], [0, 0]);
  assert.equal(await page.evaluate(() => document.activeElement.closest('tr').dataset.row), 'trip-11');
  // Ghi xong chữ rê chuột của ô đổi, tiêu điểm vẫn ở ô đó sau khi sổ vẽ lại.
  await page.keyboard.press('Shift+F2');
  await input(page).fill('Đã trả');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(await page.evaluate(() => [document.activeElement.closest('tr').dataset.row, document.activeElement.dataset.field]), ['trip-11', 'container']);
}, book));

test('Chữ ghi chú không mất: bấm ra ngoài là ghi; sổ vẽ lại lúc đang gõ thì khung còn; máy chủ từ chối thì khung mở lại đúng chữ đó', async () => withPage(async ({ page, world }) => {
  await viaMenu(page, 'trip:12');
  await input(page).fill('Bấm ra ngoài');
  await page.evaluate(() => dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers: null } })));
  await page.waitForTimeout(600);
  assert.equal(await input(page).inputValue(), 'Bấm ra ngoài');
  await page.locator('.trip-count').click();
  await settled(page);
  assert.deepEqual([await box(page).count(), sent(world).at(-1)[2]], [0, 'Bấm ra ngoài']);

  world.failNext = { error: 'STALE_LEDGER', message: 'Sổ vừa thay đổi.' };
  await viaMenu(page, 'trip:12');
  await input(page).fill('Câu dài gõ mất công');
  await page.keyboard.press('Enter');
  await box(page).waitFor();
  assert.equal(await input(page).inputValue(), 'Câu dài gõ mất công');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([await box(page).count(), sent(world).at(-1)[2]], [0, 'Câu dài gõ mất công']);
}, book));

test('Lọc Ghi chú (n): chỉ còn chuyến có ghi chú; đổi sang Cần xử lý thì thay nhau; bỏ ghi chú cuối cùng thì về đủ bảng', async () => withPage(async ({ page }) => {
  const notes = page.locator('.note-filter'), todo = page.locator('.todo-filter'), all = await shown(page);
  assert.deepEqual([await notes.innerText(), await todo.innerText()], ['Ghi chú (1)', 'Cần xử lý (1)']);
  await notes.click();
  assert.deepEqual([await shown(page), await notes.getAttribute('aria-pressed')], [['trip-11'], 'true']);
  await todo.click();
  assert.deepEqual([await shown(page), await notes.getAttribute('aria-pressed'), await todo.getAttribute('aria-pressed')], [['legacy-21'], 'false', 'true']);
  await notes.click();
  await page.keyboard.press('Escape');
  assert.deepEqual([await shown(page), await page.evaluate(() => document.activeElement.className)], [all, 'note-filter']);
  await notes.click();
  await viaMenu(page, 'trip:11');
  await box(page).locator('.note-clear').click();
  await settled(page);
  assert.deepEqual([await shown(page), await notes.isVisible()], [all, false]);
}, book));

test('Ghi chú: chép ô chỉ ra số container; Lịch sử ghi trước → sau; điện thoại chỉ đọc trong khung chi tiết', async () => withPage(async ({ page }) => {
  await cont(page, 'trip-11').focus();
  await page.evaluate(() => document.addEventListener('copy', event => { window.copied = event.clipboardData.getData('text/plain'); }, { once: true }));
  await page.keyboard.press('Control+C');
  assert.equal(await page.evaluate(() => window.copied), 'DEMU1234567');

  await viaMenu(page, 'trip:11');
  await input(page).fill('Đã trả đủ');
  await page.keyboard.press('Enter');
  await settled(page);
  await page.locator('.page-more > summary').click();
  await page.locator('.history-toggle').click();
  await page.locator('#history-panel .history-items').waitFor();
  assert.match(await page.locator('#history-panel').innerText(), /DEMU1234567 · Ghi chú: Hẹn trả riêng chuyến này → Đã trả đủ/);

  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  await page.locator('tr[data-row="trip-11"] .ph-cont').click();
  await page.locator('.ph-sheet .ph-panel').waitFor();
  assert.match((await page.locator('.ph-noted').innerText()).replace(/\s+/g, ' '), /^Ghi chú Đã trả đủ ?nhap · 02\/10(\/2026)?$/);
  assert.equal(await box(page).count(), 0);
}, book));

test('Máy chủ chưa có phần ghi chú (bản đọc không có row_note): không có mục, không có góc, không có nút lọc', async () => withPage(async ({ page }) => {
  await page.locator('.row-more[data-more="trip:11"]').click();
  assert.equal(await page.locator('[data-act="note"]').count(), 0);
  assert.deepEqual([await marked(page), await page.locator('.note-filter').isVisible()], [[], false]);
}));
