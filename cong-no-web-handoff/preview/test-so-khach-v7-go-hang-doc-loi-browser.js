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

// ---- Một chủ cho phím sau cú bấm bị chặn (NHAP-LIEU-01 (11)): đang ở trạng thái đó thì gõ theo hàng không đụng phím nào. ----
const amount = page => page.locator('.fee-drawer .fee-add-amount');
const khay = async page => (await page.locator('.odd-extra').allInnerTexts()).join(' ').match(/\d[\d.]*/g) ?? [];
const adds = world => world.requests.filter(item => item.path.endsWith('/fees/add')).map(item => item.body.amount_vnd);
const bamRa = page => page.mouse.click(3, 3);   // cú bấm ra chỗ trống: khung còn số chưa lưu nên chặn
const fire = (page, init) => page.evaluate(options => {
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...options }));
}, init);
async function composed(page, text) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await cdp.send('Input.insertText', { text });
}
// Khung mở bằng gõ theo hàng, đã Enter một khoản không đọc được: từ đó gõ theo hàng tự nhận chữ số của ô Số tiền.
async function enterKhoanHong(page) {
  await other(page, 12).focus();
  await page.keyboard.type('30x');
  await page.keyboard.press('Enter');
  assert.equal(await amount(page).inputValue(), '30x');
}

const HUA = 'Chưa lưu số vừa gõ. Enter để lưu, Esc để bỏ.';
const BAM_LAI = 'Chưa lưu số vừa gõ. Bấm vào ô đó rồi Enter để lưu, Esc để bỏ.';
const cau = page => page.locator('.fee-drawer .fee-error[role="alert"]').innerText();
const KET = {
  'Enter': async page => { await page.keyboard.type('4110'); await page.keyboard.press('Enter'); },
  'Tab': async page => { await page.keyboard.type('4110'); await page.keyboard.press('Tab'); },
  'dán': page => amount(page).evaluate(node => {
    const data = new DataTransfer();
    data.setData('text/plain', '4.110');
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }),
};
for (const [ten, ket] of Object.entries(KET)) {
  test(`khoản không đọc được đã Enter, bị chặn rồi đưa số vào khay bằng ${ten}: câu ở khung không còn hứa Enter lưu ngay`, async () => withPage(async ({ page, world }) => {
    await enterKhoanHong(page);
    await bamRa(page);
    assert.equal(await cau(page), HUA);
    await ket(page);
    await page.keyboard.press('Enter');   // đã có số vào khay: Enter này không làm gì
    await settled(page);
    assert.deepEqual([await cau(page), await khay(page), await amount(page).inputValue(), adds(world)], [BAM_LAI, ['4.110'], '30x', []]);
  }));
}

test('bị chặn rồi mới tới phím của bộ gõ đang ghép: một lần bấm một chữ số', async () => withPage(async ({ page }) => {
  await enterKhoanHong(page);
  await bamRa(page);
  await fire(page, { key: '6', keyCode: 229, isComposing: true });
  await composed(page, '6');
  await page.keyboard.press('Enter');
  assert.deepEqual(await khay(page), ['6']);
}));

test('phím đang ghép chữ không phải chữ số hay Enter của gõ theo hàng: không vào khay', async () => withPage(async ({ page }) => {
  await enterKhoanHong(page);
  await fire(page, { key: '4', isComposing: true });
  await fire(page, { key: 'Enter', isComposing: true });
  await settled(page);
  assert.deepEqual([await khay(page), await amount(page).inputValue()], [[], '30x']);
}));

test('Enter chốt chữ đang ghép không phải là gửi khoản: chữ số gõ tiếp vẫn vào ô', async () => withPage(async ({ page }) => {
  await other(page, 12).focus();
  await page.keyboard.type('20000');
  await fire(page, { key: 'Enter', isComposing: true });
  await page.keyboard.type('5');
  assert.deepEqual([await amount(page).inputValue(), await khay(page)], ['200005', []]);
}));

test('phím đang ghép chữ ở ô Khác không mở khung', async () => withPage(async ({ page }) => {
  await other(page, 12).focus();
  await fire(page, { key: '2', isComposing: true });
  assert.equal(await page.locator('.fee-drawer').isVisible(), false);
}));

test('phím đang ghép chữ lúc khoản còn đang lưu không được gõ lại vào ô giá chuyến kế', async () => withPage(async ({ page, world }) => {
  let release;
  const gate = new Promise(done => { release = done; });
  await page.route(url => url.pathname.endsWith('/fees/add'), async route => { await gate; await route.continue(); });
  await other(page, 11).focus();
  await page.keyboard.type('20000');
  await page.keyboard.press('Enter');
  await fire(page, { key: '4', isComposing: true });
  release();
  await settled(page);
  await page.waitForTimeout(900);
  assert.deepEqual(await page.locator('input').evaluateAll(list => list.map(input => input.value).filter(value => value === '4')), []);
  assert.deepEqual(prices(world), ['50000000', '50000000', '50000000', '50000000']);
}));

test('Enter từ trạng thái bị chặn lưu khoản mà bị từ chối: số gõ tiếp vào khay, không thành khoản thứ hai', async () => withPage(async ({ page, world }) => {
  await other(page, 12).focus();
  await page.keyboard.type('20000');
  await bamRa(page);
  world.failNext = { error: 'FEE_TYPE_INACTIVE', message: 'Loại phí này đã ngừng dùng.' };
  await page.keyboard.press('Enter');
  await settled(page);
  await page.keyboard.type('41020000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([await amount(page).inputValue(), adds(world), await khay(page)], ['20000', ['20000'], ['41.020.000']]);
}));

test('Enter từ trạng thái bị chặn lưu khoản được nhận: sang ô giá chuyến kế như thường', async () => withPage(async ({ page, world }) => {
  await other(page, 12).focus();
  await page.keyboard.type('20000');
  await bamRa(page);
  await page.keyboard.press('Enter');
  await page.keyboard.type('41030000');
  await page.keyboard.press('Enter');
  await settled(page);
  await page.waitForTimeout(900);
  await settled(page);
  assert.deepEqual([adds(world), prices(world)[2]], [['20000'], '41030000']);
}));

test('Enter từ trạng thái bị chặn mà phải hỏi Thành tiền: số gõ mù vào khay, Enter của nó không bấm Ghi', async () => openPage(async ({ page, world }) => {
  await page.locator('td.fee-other[data-fee-target="legacy:22"]').focus();
  await page.keyboard.type('1000000');
  await bamRa(page);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.matches('.fee-yes'));
  await page.keyboard.type('43000000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([await page.locator('.fee-confirm .fee-yes').isVisible(), adds(world), await khay(page)], [true, [], ['43.000.000']]);
}, world => { world.todayMonth = '2026-09-01'; world.legacy[1].current.counted_vnd = '95000000'; }));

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
