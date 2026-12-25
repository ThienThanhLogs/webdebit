/* Trình duyệt (Playwright): bấm Chuyển (ngày sang tháng khác) rồi Esc, hay rồi gõ sang ô khác, ở Sổ khách (PHIEU-ROI-O-01). Một luật cho ngày chuyến, ngày dòng sổ gốc
 * và "Lấy theo Sheet"; ô ngày của phiếu thu, cấn trừ thử ở test-so-khach-v7-roi-o-doi-cua-so-browser.js.
 * - Lệnh chưa gửi: Esc là thôi, không gửi gì. Trước đó ô hiện lại ngày cũ mà chuyến vẫn sang tháng kia, không báo gì.
 * - Lệnh đã gửi, hay chưa rõ kết quả: không rút lại được, nên ô ở lại tới khi có kết quả thật, không hiện ngày cũ.
 * Máy chủ từ chối thì lý do ở đúng ô ngày, không giành con trỏ của ô đang gõ.
 * Ca Esc nào sổ cũng vẽ lại một lần trong lúc ô đang chờ. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled, readQuestion } = require('./so-khach-v7-browser-world');

const withPage = (run, setup = () => {}) => openPage(run, world => {
  const [first] = world.trips;
  world.todayMonth = '2026-09-01';
  world.trips = [12, 13].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}`, fee_lines: [], cell_notes: {} }));
  setup(world);
});
const cell = (page, row) => page.locator(`tr[data-row="${row}"] [data-field="event_date"]`);
const typeDate = row => async page => {
  await cell(page, row).click();
  await page.locator('.info-input').fill('20/08/2026');
  await page.keyboard.press('Enter');
};
const tripDate = world => world.trips.find(row => row.id === 13).event_date;
const KINDS = {
  'ngày chuyến': { row: 'trip-13', path: '/api/v7/trips/info', old: '2026-09-17', open: typeDate('trip-13'), date: tripDate },
  'ngày dòng sổ gốc': { row: 'legacy-22', path: '/api/v7/legacy/edit', old: '2026-09-03', open: typeDate('legacy-22'), date: world => world.legacy.find(row => row.id === 22).current.event_date },
  'Lấy theo Sheet': { row: 'trip-13', path: '/api/v7/trips/info', old: '2026-09-17', date: tripDate, open: async page => {
    await page.locator('[data-row="trip-13"] .sheet-diff').first().click();
    await page.locator('.sheet-detail [data-sheet-field="event_date"][data-sheet-decision="use_sheet"]').click();
  }, setup: world => {
    world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 1, items: [{ sync_state: 'CONFLICT', source_row: 9, event_date: '2026-08-20', container: 'DEMU0000013',
      carrier: 'Tàu thử', origin: 'Nơi A', destination: 'Nơi B', existing_kind: 'trip', existing_id: 13, changed_fields: ['event_date'], existing_values: { event_date: '2026-09-17' } }] };
  } },
};
const NEW = '2026-08-20', SENT = 'Đã gửi, chờ kết quả.';
const shown = iso => iso.split('-').reverse().join('/');
const said = async page => { const toast = page.locator('.cn-toast .live-notice'); return (await toast.isVisible()) ? toast.innerText() : ''; };

// Giữ câu trả lời của một lệnh tới khi ca thử thả.
async function gate(page, path) {
  let open, come;
  const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; });
  await page.route(url => url.pathname === path, async route => { come(); await held; await route.fallback(); }, { times: 1 });
  return { open, arrived };
}
const agree = async page => { await readQuestion(page); await page.locator('.move-yes').click(); };
const boxes = page => page.locator('.info-input').evaluateAll(nodes => nodes.map(node => [node.closest('tr').dataset.row, node.value, node.readOnly]));
// Sổ vẽ lại lúc ô đang chờ: mở Lịch sử, và bảng cũ đã bị thay thật.
async function repaint(page) {
  await page.evaluate(() => { window.oldTable = document.querySelector('table.trip-list'); document.querySelector('.history-toggle').click(); });
  await page.waitForFunction(() => !window.oldTable.isConnected, null, { timeout: 3000 });
}
// Khung Lịch sử đang mở che nút Thử lại ở băng đầu sổ: người dùng đóng khung rồi mới bấm.
async function retry(page) {
  if (await page.locator('.history-panel').isVisible()) await page.evaluate(() => document.querySelector('.history-toggle').click());
  await page.locator('.retry-command').click();
}
async function esc(page) { await page.locator('.info-input').focus(); await page.keyboard.press('Escape'); }

for (const [name, { row, path, old, open, date, setup }] of Object.entries(KINDS)) {
  const moves = world => posts(world).filter(([url]) => url === path).length, waiting = [[row, '20/08/2026', true]];
  const done = async (page, world) => {
    await settled(page);
    await page.waitForTimeout(400);   // qua một nhịp vẽ hẹn lại
    assert.deepEqual([date(world), moves(world), await page.locator('.info-input,.move-ask').count()], [NEW, 1, 0]);
    assert.equal(await cell(page, row).textContent(), shown(NEW), 'màn sang tháng 8, dòng ở đó');
  };
  // Giá chuyến 12 còn đang ghi nên lệnh chuyển phải đợi.
  async function waitBehindPrice(page) {
    const price = await gate(page, '/api/v7/trips/price');
    await page.locator('td.editable[data-trip="12"][data-field="unit_price_vnd"]').focus();
    await page.keyboard.type('43000000');
    await page.keyboard.press('Enter');
    await price.arrived;
    await open(page);
    await agree(page);
    await repaint(page);
    assert.deepEqual(await boxes(page), waiting);
    return price;
  }
  test(`${name}, bấm Chuyển lúc giá chuyến khác còn đang lưu rồi Esc: không gửi gì, dòng ở lại tháng cũ`, async () => withPage(async ({ page, world }) => {
    const price = await waitBehindPrice(page);
    await esc(page);
    assert.equal(await cell(page, row).textContent(), shown(old));
    price.open();
    await settled(page);
    await page.waitForTimeout(400);
    assert.deepEqual([date(world), moves(world), await cell(page, row).textContent(), await said(page)], [old, 0, shown(old), '']);
    assert.equal(world.trips.find(trip => trip.id === 12).unit_price_vnd, '43000000');
  }, setup));
  test(`${name}, bấm Chuyển lúc giá chuyến khác còn đang lưu, không Esc: chuyển đúng một lần`, async () => withPage(async ({ page, world }) => {
    (await waitBehindPrice(page)).open();
    await done(page, world);
  }, setup));
  test(`${name}, Esc khi lệnh chuyển đã gửi: ô ở lại, nói đang chờ, rồi hiện đúng kết quả`, async () => withPage(async ({ page, world }) => {
    const move = await gate(page, path);
    await open(page);
    await agree(page);
    await move.arrived;
    await repaint(page);
    await esc(page);
    assert.deepEqual([await boxes(page), await cell(page, row).locator('.cell-error').innerText()], [waiting, SENT]);
    move.open();
    await done(page, world);
  }, setup));
  test(`${name}, Esc khi lệnh chuyển đã gửi rồi máy chủ từ chối: ô mở lại kèm lý do, Esc lần nữa là về ngày cũ`, async () => withPage(async ({ page, world }) => {
    const move = await gate(page, path);
    world.failNext = { error: 'INVALID', message: 'Lý do thử.' };
    await open(page);
    await agree(page);
    await move.arrived;
    await repaint(page);
    await esc(page);
    move.open();
    await settled(page);
    assert.deepEqual([await boxes(page), await cell(page, row).locator('.cell-error').innerText()], [[[row, '20/08/2026', false]], 'Lý do thử.']);
    await esc(page);
    assert.deepEqual([date(world), await cell(page, row).textContent()], [old, shown(old)]);
  }, setup));
  test(`${name}, chuyển mà mất mạng rồi Esc: ô vẫn khóa giữ ngày đã gõ; Thử lại xong thì chuyển đúng một lần`, async () => withPage(async ({ page, world }) => {
    await page.route(`**${path}`, route => route.abort('failed'), { times: 1 });
    await open(page);
    await agree(page);
    await settled(page);
    await repaint(page);
    assert.deepEqual(await boxes(page), waiting, 'chưa rõ kết quả thì không hiện ngày cũ');
    await esc(page);
    assert.deepEqual([await boxes(page), await cell(page, row).locator('.cell-error').innerText()], [waiting, SENT]);
    await retry(page);
    await done(page, world);
  }, setup));
  // Trước đó ô ngày giành con trỏ: ô giá lưu số gõ nửa chừng, mấy số còn lại rơi vào ô ngày.
  test(`${name}, máy chủ từ chối lúc đang gõ giá chuyến khác: con trỏ ở yên, giá gửi một lần đủ số`, async () => withPage(async ({ page, world }) => {
    const move = await gate(page, path), price = page.locator('td.editable[data-trip="12"][data-field="unit_price_vnd"]');
    world.failNext = { error: 'INVALID', message: 'Lý do thử.' };
    await open(page);
    await agree(page);
    await move.arrived;
    await price.focus();
    await page.keyboard.type('4500000');
    move.open();
    await page.waitForFunction(key => document.querySelector(`tr[data-row="${key}"] .cell-error`)?.textContent === 'Lý do thử.', row, { timeout: 5000 });
    await page.keyboard.type('0');
    assert.deepEqual([await price.locator('input').inputValue(), await boxes(page)], ['45000000', [[row, '20/08/2026', false]]]);
    await page.keyboard.press('Enter');
    await settled(page);
    assert.deepEqual(posts(world).filter(([url]) => url === '/api/v7/trips/price').map(([, body]) => body.unit_price_vnd), ['45000000']);
    assert.deepEqual([date(world), await boxes(page)], [old, [[row, '20/08/2026', false]]]);
  }, setup));
  test(`${name}, máy chủ từ chối khi dòng không còn trong bảng: câu báo nói ngày nào của dòng nào chưa lưu`, async () => withPage(async ({ page, world }) => {
    const move = await gate(page, path);
    world.failNext = { error: 'INVALID', message: 'Lý do thử.' };
    await open(page);
    await agree(page);
    await move.arrived;
    await page.evaluate(key => document.querySelector(`tr[data-row="${key}"]`).remove(), row);
    move.open();
    await settled(page);
    assert.match(await said(page), /^Chưa lưu ngày 20\/08\/2026 của (chuyến|dòng) .+: Lý do thử\.$/);
  }, setup));
  // Người khác đổi đúng ngày này trước khi lệnh tới: ô hiện ngày của họ, câu báo nói ngày nào của dòng nào chưa lưu, như ngày phiếu.
  const colleague = world => {
    if (row.startsWith('trip')) world.trips.find(trip => trip.id === 13).event_date = '2026-09-25'; else world.legacy.find(item => item.id === 22).current.event_date = '2026-09-25';
    world.version += 1;
  };
  for (const lost of [false, true]) test(`${name}, ${lost ? 'chuyển mà mất mạng rồi Thử lại' : 'lệnh chuyển đang đi'} thì gặp sổ đã đổi: ô đóng, hiện ngày trong sổ, câu báo nói đúng ngày và dòng`, async () => withPage(async ({ page, world }) => {
    const move = lost ? null : await gate(page, path);
    if (lost) await page.route(`**${path}`, route => route.abort('failed'), { times: 1 });
    await open(page);
    await agree(page);
    if (lost) await settled(page); else await move.arrived;
    colleague(world);
    if (lost) await page.locator('.retry-command').click(); else move.open();
    await settled(page);
    await page.waitForTimeout(400);
    assert.deepEqual([date(world), await cell(page, row).textContent(), await page.locator('.info-input').count()], ['2026-09-25', '25/09/2026', 0]);
    assert.match(await said(page), /^Chưa lưu ngày 20\/08\/2026 của (chuyến|dòng) \S.*: Sổ vừa thay đổi\. Kiểm tra dữ liệu mới rồi thực hiện lại\.$/);
  }, setup));
  test(`${name}, sổ đã đổi mà không đọc lại được: câu bảo tải lại trang còn đó, không bị câu khác thay`, async () => withPage(async ({ page, world }) => {
    const move = await gate(page, path);
    await open(page);
    await agree(page);
    await move.arrived;
    colleague(world);
    await page.route(url => url.pathname === '/api/v7/ledger', route => route.fulfill({ status: 503, json: {} }));
    move.open();
    await settled(page);
    await page.waitForTimeout(400);
    assert.match(await said(page), /Tải lại trang/);
  }, setup));
}
