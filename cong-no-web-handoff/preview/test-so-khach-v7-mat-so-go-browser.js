/* eslint-disable no-unused-vars -- các hàm dùng chung giữ nguyên cho những ca thêm ở đợt sau */
/* Trình duyệt (Playwright): số vừa gõ ở Sổ khách bị mất, bị cắt hoặc ghi đè số của người khác (thẻ v338, v346; SUA-LOI-01).
 * Test tái hiện, viết trước bản sửa: mỗi ca đỏ vì đúng một lỗi. Máy chủ giả trả lời khi test cho phép, vì trả lời ngay thì nhiều
 * lỗi không hiện ra. Ca có hai vòng thì vòng đầu là đối chứng: cùng thao tác, bỏ điều gây lỗi, phải xanh.
 * Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled } = require('./so-khach-v7-browser-world');

// Ba chuyến 11, 12, 13 cùng tháng, giá 50 triệu, phí Neo có cột riêng. Chuyến 11 có hai khoản ở ô Khác.
const withPage = (run, setup = () => {}) => openPage(run, world => {
  const [first] = world.trips;
  world.feeColumns = [1];
  world.todayMonth = '2026-09-01';
  world.trips = [11, 12, 13].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}`, fee_lines: [] }));
  Object.assign(world.trips[0], { other_fee_vnd: '700000', amount_vnd: '50700000',
    fee_lines: [{ id: 501, fee_type_id: 2, amount_vnd: '300000', note: null }, { id: 502, fee_type_id: 3, amount_vnd: '400000', note: null }] });
  setup(world);
});
const price = (page, id) => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
const neo = (page, id) => page.locator(`td.fee.own[data-fee-target="trip:${id}"][data-fee-type="1"]`);
const other = (page, id) => page.locator(`td.fee-other[data-fee-target="trip:${id}"]`);
const toast = page => page.locator('.cn-toast .live-notice');
const said = async page => (await toast(page).isVisible() ? toast(page).innerText() : '');
const body = (world, path) => posts(world).filter(([url]) => url === `/api/v7/${path}`).map(([, sent]) => sent);
const prices = world => body(world, 'trips/price').map(sent => [sent.trip_id, sent.unit_price_vnd]);
const neos = world => body(world, 'trips/fees/set').map(sent => [sent.target.trip_id, sent.amount_vnd]);
const tripOf = (world, id) => world.trips.find(row => row.id === id);
const active = page => page.evaluate(() => { const now = document.activeElement; return now === document.body ? 'BODY' : now.closest('tr')?.dataset.row ?? now.className; });

// Giữ mọi yêu cầu tới `path` tới khi test gọi open(); arrived xong khi yêu cầu đầu tiên đã rời trang.
async function gate(page, path) {
  let open, come;
  const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; });
  await page.route(url => url.pathname + url.search === path || url.pathname === path, async route => { come(); await held; await route.continue(); });
  return { open, arrived };
}
const BOOK = '/api/v7/ledger?customer=1&book=1';   // lượt đọc lại sổ ngay sau khi ghi
async function key(page, text) { await page.keyboard.type(text); await page.keyboard.press('Enter'); }
// Dán thật bằng Ctrl+V: khay nhớ của Chromium chạy ẩn tách khỏi khay nhớ của máy. `picture`: Excel trên Windows chép kèm ảnh các ô.
async function paste(page, text, picture = false) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(async ([value, withPicture]) => {
    const parts = { 'text/plain': new Blob([value], { type: 'text/plain' }) };
    if (withPicture) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 80, height: 20 });
      canvas.getContext('2d').fillText('55.000.000', 2, 14);
      parts['image/png'] = await new Promise(done => canvas.toBlob(done, 'image/png'));
    }
    await navigator.clipboard.write([new ClipboardItem(parts)]);
  }, [text, picture]);
  await page.keyboard.press('Control+V');
}

test('lỗi 4a: đang mở ô giá mà dán một ô chép từ Excel (chữ kèm ảnh): số vào ô, khung Ghi phiếu thu không mở', async () => {
  for (const picture of [false, true]) await withPage(async ({ page }) => {
    await price(page, 11).click();
    await paste(page, '55000000', picture);
    await settled(page);
    const box = await price(page, 11).locator('input').evaluateAll(list => list.map(input => input.value));
    assert.deepEqual([box, await page.locator('.entry-drawer').isVisible()], [['55000000'], false], picture ? 'Excel: chữ kèm ảnh' : 'đối chứng: chỉ có chữ');
  });
});

test('lỗi 4b: đang mở ô phí mà dán hai ô chép từ Google Sheets: không ghép thành một số', async () => withPage(async ({ page, world }) => {
  await neo(page, 11).click();
  await paste(page, '300000\n200000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.equal(neos(world).some(([, amount]) => amount === '300000200000'), false, `đã ghi ${JSON.stringify(neos(world))}`);
}));
