/* Trình duyệt (Playwright): xóa một dòng lúc câu hỏi giá lạ hay chuyển tháng còn mở (HANG-DOI-GIU-SO-01). Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, tripCell, posts } = require('./so-khach-v7-browser-world');

const writes = world => posts(world).filter(([url]) => !url.endsWith('/preview'));
const ask = page => page.locator('.row-ask');
const askReady = page => ask(page).locator('.row-ask-numbers :is(.row-ask-month, .row-ask-same, .row-ask-error)').first().waitFor();

// HANG-DOI-GIU-SO-01 (D): câu hỏi còn mở không được giữ tổng nợ ở số cũ. Xóa đúng dòng đang hỏi thì câu hỏi mất theo; xóa dòng khác thì
// câu hỏi và số đang gõ còn nguyên. Từng sai 24 và 25/12/2026: dòng đã xóa mà tổng tháng vẫn 143.000.000 tới khi trả lời.
const openAsk = {
  'giá lạ': async page => { await page.locator('td.editable[data-trip="11"]').click(); await page.keyboard.type('45'); await page.keyboard.press('Enter'); await page.locator('.price-ask').waitFor(); },
  'chuyển tháng': async page => { await tripCell(page, 'event_date').click(); await page.locator('.info-input').fill('15/10/2026'); await page.keyboard.press('Enter'); await page.locator('.move-ask').waitFor(); },
};
for (const [name, open] of Object.entries(openAsk)) for (const [key, item, total, left] of [['trip:11', 'Xóa chuyến…', '93.000.000', 0], ['legacy:22', 'Xóa dòng…', '50.000.000', 1]])
  test(`xóa ${key === 'trip:11' ? 'chính chuyến đang hỏi' : 'dòng khác'} lúc câu hỏi ${name} còn mở: tổng tháng là số mới`, async () => withPage(async ({ page, world }) => {
    const charges = page.locator('#thang-2026-09 .month-charges');
    assert.match(await charges.innerText(), /143\.000\.000/);
    await open(page);
    await page.locator(`.row-more[data-more="${key}"]`).click();
    await page.locator('.cn-menu').getByRole('menuitem', { name: item }).click();
    await askReady(page);
    await ask(page).locator('.row-ask-yes').click();
    await charges.filter({ hasText: total }).waitFor({ timeout: 5000 });
    assert.equal(await page.locator('.price-ask,.move-ask').count(), left);
    if (left) assert.equal(await page.locator('td.editable[data-trip="11"] input,.info-input').inputValue(), name === 'giá lạ' ? '45' : '15/10/2026');
    assert.deepEqual(writes(world).map(([url]) => url), ['/api/v7/rows/delete'], 'chưa trả lời thì không ghi giá hay ngày');
  }));
