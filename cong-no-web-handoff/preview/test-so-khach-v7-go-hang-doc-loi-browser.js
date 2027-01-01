/* Trình duyệt (Playwright): gõ theo hàng (NHAP-LIEU-01 mục 8) lúc khoản đã lưu mà không đọc lại được sổ: máy chủ báo lỗi, đứt mạng, hay không trả
 * lời. Số gõ tiếp không được vào chuyến khác, không được mất im; đọc lại được thì gõ như thường. Dữ liệu giả, máy chủ giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, settled } = require('./so-khach-v7-browser-world');

// Bốn chuyến 11 tới 14 cùng tháng, giá 50 triệu, sổ chỉ có cột Khác.
const withPage = run => openPage(run, world => {
  const [first] = world.trips;
  world.todayMonth = '2026-09-01';
  world.trips = [11, 12, 13, 14].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}`, fee_lines: [] }));
});
const vnd = text => text.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const other = (page, id) => page.locator(`td.fee-other[data-fee-target="trip:${id}"]`);
const pause = (page, ten) => page.waitForTimeout(ten === 'không trả lời' ? 4000 : 900);   // không trả lời: trang đợi có hạn rồi mới đi tiếp
const HONG = {
  'máy chủ báo lỗi 500': route => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"DB_UNAVAILABLE","message":"Không đọc được sổ."}' }),
  'đứt mạng': route => route.abort('failed'),
  'không trả lời': () => {},
};
// Lượt đọc sổ hỏng từ lúc gọi tới khi gọi hàm trả về.
async function hongDoc(page, hong) {
  const held = [];
  const match = url => url.pathname === '/api/v7/ledger';
  const handler = route => { held.push(route); return hong(route); };
  await page.route(match, handler);
  return async () => {
    await page.unroute(match, handler);
    for (const route of held) await route.continue().catch(() => { /* đã trả lời rồi */ });
  };
}
const inBook = (world, so) => world.trips.some(trip => trip.unit_price_vnd === so || trip.fee_lines.some(line => line.amount_vnd === so));
// Mọi số đã gõ: đã vào sổ, hay còn hiện trên màn.
async function khongMat(page, world, ...typed) {
  const shown = await page.locator('body').innerText();
  const inputs = await page.locator('input').evaluateAll(list => list.map(input => input.value));
  for (const so of typed) assert.ok(inBook(world, so) || shown.includes(vnd(so)) || inputs.some(value => value.replace(/\D/g, '') === so), `số ${vnd(so)} biến mất`);
}
const prices = world => world.trips.map(trip => trip.unit_price_vnd);

for (const [ten, hong] of Object.entries(HONG)) {
  for (const luc of ['lúc khoản còn đang lưu', 'sau khi đọc sổ đã hỏng']) {
    test(`${ten}, gõ số kế ${luc}: không vào chuyến khác, không mất im; đọc lại được thì gõ như thường`, async () => withPage(async ({ page, world }) => {
      let release;
      const gate = new Promise(done => { release = done; });
      await page.route(url => url.pathname.endsWith('/fees/add'), async route => { await gate; await route.continue(); });
      await other(page, 11).focus();
      await page.keyboard.type('20000');
      await page.keyboard.press('Enter');
      const lai = await hongDoc(page, hong);
      if (luc === 'sau khi đọc sổ đã hỏng') { release(); await pause(page, ten); }
      await page.keyboard.type('41020000');
      await page.keyboard.press('Enter');
      if (luc === 'lúc khoản còn đang lưu') release();
      await pause(page, ten);
      assert.equal(world.trips[0].fee_lines.length, 1, 'khoản đã lưu đúng một lần');
      assert.ok(['50000000', '41020000'].includes(world.trips[1].unit_price_vnd));
      assert.deepEqual([world.trips[0].unit_price_vnd, world.trips[2].unit_price_vnd, world.trips[3].unit_price_vnd], ['50000000', '50000000', '50000000'], 'không vào chuyến khác');
      await khongMat(page, world, '20000', '41020000');
      // Giá đã vào sổ thì màn nói không đọc lại được; chưa vào thì đầu sổ nói đang lưu và rời trang bị hỏi.
      if (inBook(world, '41020000')) assert.match((await page.locator('.cn-toast .live-notice').allInnerTexts()).join(' '), /Đã lưu nhưng không tải lại được sổ/);
      else assert.deepEqual([await page.locator('.book-status').innerText(), await page.evaluate(() => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      })], ['Đang lưu…', true]);
      await lai();
      await settled(page, 15000);
      await page.locator('td.editable[data-trip="13"][data-field="unit_price_vnd"]').click();
      await page.keyboard.press('Control+a');
      await page.keyboard.type('41030000');
      await page.keyboard.press('Enter');
      await settled(page, 15000);
      assert.equal(prices(world)[2], '41030000', 'đọc lại được thì giá gõ vào đúng chuyến');
      assert.equal(prices(world)[3], '50000000');
      await khongMat(page, world, '20000', '41020000', '41030000');
    }));
  }
}
