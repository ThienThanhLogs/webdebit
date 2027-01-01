/* Trình duyệt (Playwright): xóa một dòng lúc còn giá lạ đang chờ, hay câu hỏi chuyển tháng còn mở (HANG-DOI-GIU-SO-01). Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, tripCell, posts, nhapLoi } = require('./so-khach-v7-browser-world');

const writes = world => posts(world).filter(([url]) => !url.endsWith('/preview'));
const ask = page => page.locator('.row-ask');
const askReady = page => ask(page).locator('.row-ask-numbers :is(.row-ask-month, .row-ask-same, .row-ask-error)').first().waitFor();

// HANG-DOI-GIU-SO-01 (D): câu hỏi còn mở không được giữ tổng nợ ở số cũ. Xóa đúng dòng đang hỏi thì câu hỏi mất theo; xóa dòng khác thì
// câu hỏi và số đang gõ còn nguyên. Từng sai 24 và 25/12/2026: dòng đã xóa mà tổng tháng vẫn 143.000.000 tới khi trả lời.
const openAsk = {
  'giá lạ': async page => { const cell = page.locator('td.editable[data-trip="11"]'); await cell.click(); await page.keyboard.type('45'); await page.keyboard.press('Enter'); await cell.click(); await page.locator('.price-ask').waitFor(); },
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
    // Bấm ⋯ là rời ô giá nên câu hỏi của nó đóng, số vẫn chờ ở ô; xóa đúng chuyến đó thì số được nêu trong câu "Chưa lưu …".
    assert.equal(await page.locator('.price-held,.move-ask').count(), left);
    if (left && name === 'giá lạ') assert.match(await page.locator('.price-held').innerText(), /^45\s/);
    else if (left) assert.equal(await page.locator('.info-input').inputValue(), '15/10/2026');
    else if (name === 'giá lạ') assert.match(await page.locator('.live-notice').innerText(), nhapLoi ? /^Chưa lưu Đơn giá chuyến DEMU1234567 \(45 đ\)/ : /^Chưa lưu đơn giá "45" của chuyến DEMU1234567/);
    assert.deepEqual(writes(world).map(([url]) => url), ['/api/v7/rows/delete'], 'chưa trả lời thì không ghi giá hay ngày');
  }));
