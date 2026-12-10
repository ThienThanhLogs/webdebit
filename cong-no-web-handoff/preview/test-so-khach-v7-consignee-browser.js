/* Trình duyệt (Playwright) cho cột Consignee của Sổ khách (CONSIGNEE-01). Máy chủ giả, dữ liệu giả, 1280×720. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage } = require('./so-khach-v7-browser-world');

const heads = page => page.locator('#app thead tr.columns th').allInnerTexts();
// Chữ từng ô của một dòng chuyến (theo data-row), bỏ khoảng trắng hai đầu.
const cells = (page, row) => page.locator(`tr[data-row="${row}"] > td`).allInnerTexts().then(list => list.map(text => text.trim()));
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('Sổ không có phần consignee: không có cột Consignee', async () => withPage(async ({ page }) => {
  assert.ok(!(await heads(page)).some(text => /Consignee/.test(text)));
}));

test('Sổ có phần consignee: cột Consignee ngay sau Shipper; chuyến web ghép được thì có chữ, dòng sổ gốc để trống; không cuộn ngang ở 1280', async () => withPage(async ({ page }) => {
  const names = (await heads(page)).map(text => text.trim());
  assert.equal(names.indexOf('Consignee'), names.indexOf('Shipper') + 1, names.join(' | '));
  const at = names.indexOf('Consignee');
  const web = page.locator('tr[data-row="trip-11"] td.consignee');
  assert.equal((await web.innerText()).trim(), 'Nhận Thử Một Hai Ba Bốn Năm Co., Ltd');
  assert.equal(await web.getAttribute('title'), 'Nhận Thử Một Hai Ba Bốn Năm Co., Ltd');
  // Chữ dài bị cắt "…" trong ô, không đẩy dòng cao lên.
  assert.equal(await web.evaluate(td => getComputedStyle(td).textOverflow), 'ellipsis');
  assert.equal((await cells(page, 'legacy-21'))[at], '');
  assert.equal((await cells(page, 'trip-11'))[at + 1], '15/09/2026', 'Ngày chuyến lùi sau Consignee');
  assert.equal(await overflow(page), 0);
}, world => { world.consignee = { trips: { 11: 'Nhận Thử Một Hai Ba Bốn Năm Co., Ltd' } }; }));

test('Thiếu bản chụp booking: cột vẫn còn, ô trống; ba cột phụ phí riêng vẫn không cuộn ngang ở 1280', async () => withPage(async ({ page }) => {
  assert.ok((await heads(page)).some(text => text.trim() === 'Consignee'));
  assert.equal((await page.locator('tr[data-row="trip-11"] td.consignee').innerText()).trim(), '');
  assert.equal(await overflow(page), 0);
}, world => { world.consignee = { unavailable: true, trips: {} }; world.feeColumns = [1, 2, 3]; }));
