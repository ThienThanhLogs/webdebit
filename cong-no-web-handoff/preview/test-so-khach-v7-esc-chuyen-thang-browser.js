/* Trình duyệt (Playwright): bấm Chuyển (ngày sang tháng khác) rồi Esc, hay rồi gõ sang ô khác, ở Sổ khách (PHIEU-ROI-O-01). Một luật cho ngày chuyến, ngày dòng sổ gốc
 * và "Lấy theo Sheet"; ô ngày của phiếu thu, cấn trừ thử ở test-so-khach-v7-roi-o-doi-cua-so-browser.js.
 * - Lệnh chưa gửi: Esc là thôi, không gửi gì. Trước đó ô hiện lại ngày cũ mà chuyến vẫn sang tháng kia, không báo gì.
 * - Lệnh đã gửi, hay chưa rõ kết quả: không rút lại được, nên ô ở lại tới khi có kết quả thật, không hiện ngày cũ.
 * Máy chủ từ chối thì lý do ở đúng ô ngày, không giành con trỏ của ô đang gõ.
 * Ca Esc nào sổ cũng vẽ lại một lần trong lúc ô đang chờ. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled, readQuestion, leaving } = require('./so-khach-v7-browser-world');
// Lệnh ngày bị từ chối vào cùng danh sách "Chưa lưu …" với các ô khác, nêu tên ô rồi tới ngày đã gõ.
const STALE_DATE = /^Chưa lưu ô ngày của (chuyến|dòng) \S+ \(20\/08\/2026\): Sổ vừa thay đổi\. Kiểm tra dữ liệu mới rồi thực hiện lại\.$/;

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
  const colleague = world => {
    if (row.startsWith('trip')) world.trips.find(trip => trip.id === 13).event_date = '2026-09-25'; else world.legacy.find(item => item.id === 22).current.event_date = '2026-09-25';
    world.version += 1;
  };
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
  // Ô ngày bị từ chối còn mở mà không có con trỏ: sổ vẫn vẽ số mới quanh nó. Trước đó sổ đứng số cũ tới khi đóng ô, và giá người khác vừa đổi bị ghi đè.
  const priceAt = (page, id) => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
  async function refusedBox(page, world) {
    const move = await gate(page, path);
    world.failNext = { error: 'INVALID', message: 'Lý do thử.' };
    await open(page);
    await agree(page);
    await move.arrived;
    await priceAt(page, 12).focus();
    move.open();
    await settled(page);
  }
  async function typePrice(page, id, text) { await priceAt(page, id).focus(); await page.keyboard.type(text); await page.keyboard.press('Enter'); await settled(page); await page.waitForTimeout(400); }
  const withThird = world => { setup?.(world); world.trips.push({ ...world.trips[0], id: 14, container: 'DEMU0000014', event_date: '2026-09-18' }); };
  const reason = page => page.locator('.info-input + .cell-error').textContent();
  test(`${name} bị từ chối còn mở, người khác đổi giá chuyến 14: sổ hiện giá mới, ô ngày còn nguyên chữ và lý do, vẫn sửa được`, async () => withPage(async ({ page, world }) => {
    await refusedBox(page, world);
    world.trips.find(trip => trip.id === 14).unit_price_vnd = '99000000';
    world.version += 1;
    await typePrice(page, 12, '45500000');
    assert.deepEqual([await priceAt(page, 14).innerText(), await boxes(page), await reason(page)], ['99.000.000', [[row, '20/08/2026', false]], 'Lý do thử.']);
    await typePrice(page, 12, '45500000');
    assert.deepEqual([12, 14].map(id => world.trips.find(trip => trip.id === id).unit_price_vnd), ['45500000', '99000000']);
    assert.ok(!(await page.locator('table.trip-list').allInnerTexts()).join(' ').includes('…'), 'ô thành tiền không đứng ở dấu …');
    assert.deepEqual(await boxes(page), [[row, '20/08/2026', false]]);
    await page.locator('.info-input').focus();
    await page.keyboard.press('Enter');
    await agree(page);
    await settled(page);
    await page.waitForTimeout(400);
    assert.deepEqual([date(world), await page.locator('.info-input,.move-ask').count()], [NEW, 0]);
  }, withThird));
  test(`${name} bị từ chối còn mở, người khác đổi đúng ngày đó, sổ đã vẽ lại: gửi lại từ ô này thì không ghi đè`, async () => withPage(async ({ page, world }) => {
    await refusedBox(page, world);
    colleague(world);
    await typePrice(page, 12, '45500000');
    await typePrice(page, 12, '45500000');
    assert.deepEqual(await boxes(page), [[row, '20/08/2026', false]]);
    await page.locator('.info-input').focus();
    await page.keyboard.press('Enter');
    await agree(page);
    await settled(page);
    await page.waitForTimeout(400);
    assert.deepEqual([date(world), moves(world), await page.locator('.info-input,.move-ask').count()], ['2026-09-25', 1, 0]);
    assert.equal(await cell(page, row).textContent(), '25/09/2026');
    assert.match(await said(page), /Chưa lưu .*20\/08\/2026.*Sổ vừa thay đổi/);
  }, withThird));
  test(`${name} bị từ chối còn mở mà người khác xóa dòng đó: câu báo nói ngày nào chưa lưu`, async () => withPage(async ({ page, world }) => {
    await refusedBox(page, world);
    (row.startsWith('trip') ? world.trips.find(trip => trip.id === 13) : world.legacy.find(item => item.id === 22).current).deleted = true;
    world.version += 1;
    await typePrice(page, 12, '45500000');
    assert.equal(await page.locator(`tr[data-row="${row}"]`).count(), 0);
    assert.match(await said(page), /Chưa lưu ngày "20\/08\/2026" của \S.*: dòng này không còn trong bảng đang hiện\./);
  }, withThird));
  if (!setup) test(`${name} gõ sai còn mở mà người khác xóa dòng đó: câu báo nói chữ đã gõ, dòng và vì sao`, async () => withPage(async ({ page, world }) => {
    await cell(page, row).click();
    await page.locator('.info-input').fill('31/9');
    await priceAt(page, 12).focus();
    (row.startsWith('trip') ? world.trips.find(trip => trip.id === 13) : world.legacy.find(item => item.id === 22).current).deleted = true;
    world.version += 1;
    await typePrice(page, 12, '45500000');
    assert.match(await said(page), /Chưa lưu ngày "31\/9" của (chuyến|dòng) \S.*: dòng này không còn trong bảng đang hiện\./);
  }, withThird));
  if (!setup) test(`${name} gõ sai còn mở, người khác đổi giá chuyến 14: sổ hiện giá mới, ô ngày còn nguyên chữ và lý do`, async () => withPage(async ({ page, world }) => {
    await cell(page, row).click();
    await page.locator('.info-input').fill('20/08/20260');
    await priceAt(page, 12).focus();
    const why = await reason(page);
    world.trips.find(trip => trip.id === 14).unit_price_vnd = '99000000';
    world.version += 1;
    await typePrice(page, 12, '45500000');
    assert.ok(why);
    assert.deepEqual([await priceAt(page, 14).innerText(), await boxes(page), await reason(page)], ['99.000.000', [[row, '20/08/20260', false]], why]);
  }, withThird));
  // Người khác đổi đúng ngày này trước khi lệnh tới: ô hiện ngày của họ, câu báo nói ngày nào của dòng nào chưa lưu, như ngày phiếu.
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
    assert.match(await said(page), STALE_DATE);
  }, setup));
  // Ô ngày không có chỗ vẽ câu của lõi. Dòng sang tháng khác thì ngày đã gõ không được rơi vào khay số ở dòng tổng.
  test(`${name}, người khác chuyển dòng sang tháng khác trước khi lệnh tới: ngày đã gõ chỉ nằm ở câu "Chưa lưu", không vào khay số`, async () =>withPage(async ({ page, world }) => {
    const move = await gate(page, path);
    await open(page);
    await agree(page);
    await move.arrived;
    const theirs = row.startsWith('trip') ? world.trips.find(trip => trip.id === 13) : world.legacy.find(item => item.id === 22).current;
    Object.assign(theirs, { event_date: '2026-07-10', month: '2026-07-01' });
    if (!row.startsWith('trip')) world.legacy.find(item => item.id === 22).month = '2026-07-01';
    world.version += 1;
    move.open();
    await settled(page);
    await page.waitForTimeout(400);
    assert.match(await said(page), STALE_DATE);
    // Gõ một giá để sổ vẽ lại thêm một lượt: câu của lõi (nếu còn) chỉ dời sang khay ở bản sổ kế.
    await page.locator('td.editable[data-trip="12"][data-field="unit_price_vnd"]').focus();
    await page.keyboard.type('43000000');
    await page.keyboard.press('Enter');
    await settled(page);
    await page.waitForTimeout(400);
    assert.deepEqual([await page.locator('[data-loi-nut]').count(), (await page.locator('body').innerText()).includes('2026-08-20')], [0, false], 'không khay, không ô đụng số, không ngày thô');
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

  // Đổi tiếp ngày khác ở đúng ô đó lúc lệnh chuyển chưa có kết quả (kiểm nhập liệu v448, secondMove 'hold'): ngày gõ sau gửi khi lệnh đầu
  // được nhận, số đã thấy là ngày lệnh đầu để lại; lệnh đầu không được nhận thì không gửi, nhưng phải nêu ngày đó. Ngày gõ sau không được mất im.
  if (name === 'Lấy theo Sheet') continue;
  const dates = world => posts(world).filter(([url]) => url === path).map(([, body]) => [body.value, body.saw]);
  const saw = (text, month) => ({ state: 'value', text, month });
  const FIRST = [NEW, saw(old, '2026-09')];
  async function sentFirst(page) {
    const move = await gate(page, path);
    await open(page);
    await agree(page);
    await move.arrived;
    return move;
  }
  async function typeAgain(page, text, enter = true) {
    await page.locator('.info-input').click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type(text);
    if (enter) await page.keyboard.press('Enter');
  }
  const answer = async (page, move) => { move.open(); await settled(page); await page.waitForTimeout(400); await settled(page); };
  const heldTest = (title, run) => test(`${name}, ${title}`, async () =>withPage(run, setup));

  heldTest('đổi tiếp ngày khác khi lệnh chuyển chưa có kết quả: gửi sau lệnh đầu, ngày gõ sau vào sổ', async ({ page, world }) => {
    const move = await sentFirst(page);
    await typeAgain(page, '21/08/2026');
    assert.deepEqual(dates(world), [], 'lệnh đầu còn bị giữ: chưa gửi gì thêm');
    await answer(page, move);
    assert.deepEqual(dates(world), [FIRST, ['2026-08-21', saw(NEW, '2026-08')]]);
    assert.deepEqual([date(world), await page.locator('.info-input,.move-ask').count(), await cell(page, row).textContent()], ['2026-08-21', 0, '21/08/2026']);
    assert.doesNotMatch(await said(page), /Chưa lưu/);
  });
  heldTest('gõ ngày khác rồi Esc khi lệnh chuyển đang đi: bỏ ngày gõ thêm, chỉ lệnh đầu vào sổ', async ({ page, world }) => {
    const move = await sentFirst(page);
    await typeAgain(page, '21/08/2026', false);
    await page.keyboard.press('Escape');
    assert.deepEqual([await boxes(page), await cell(page, row).locator('.cell-error').innerText()], [waiting, SENT]);
    await answer(page, move);
    assert.deepEqual([dates(world), date(world), await page.locator('.info-input,.move-ask').count()], [[FIRST], NEW, 0]);
    assert.doesNotMatch(await said(page), /Chưa lưu/);
  });
  heldTest('đổi tiếp ngày khác mà lệnh đầu bị từ chối: không gửi ngày sau, câu báo nêu ngày đó', async ({ page, world }) => {
    const move = await sentFirst(page);
    await typeAgain(page, '21/08/2026');
    colleague(world);
    await answer(page, move);
    assert.deepEqual(dates(world), [FIRST]);
    assert.equal(date(world), '2026-09-25');
    assert.match(await said(page), /Chưa lưu ô ngày của (chuyến|dòng) \S+ \(21\/08\/2026\): nhập lại ô đó\./);
  });
  heldTest('đổi tiếp ngày rồi sang gõ giá chuyến khác: ngày gõ sau vẫn gửi, con trỏ ở yên', async ({ page, world }) => {
    const move = await sentFirst(page);
    await typeAgain(page, '21/08/2026', false);
    const price = page.locator('td.editable[data-trip="12"][data-field="unit_price_vnd"]');
    await price.click();
    await page.keyboard.type('4300000');
    await answer(page, move);
    await page.keyboard.type('0');
    assert.equal(await price.locator('input').inputValue(), '43000000', 'số đang gõ không bị giành con trỏ');
    await page.keyboard.press('Enter');
    await settled(page);
    await page.waitForTimeout(800);   // ngày gõ sau đợi sổ vẽ lại rồi mới đi
    await settled(page);
    assert.equal(date(world), '2026-08-21');
    assert.deepEqual(dates(world), [FIRST, ['2026-08-21', saw(NEW, '2026-08')]]);
  });
  // Ngày gõ thêm không gửi được thì nêu dòng, chữ đã gõ và vì sao.
  const price12 = page => page.locator('td.editable[data-trip="12"][data-field="unit_price_vnd"]');
  const leftOut = (typed, why) => new RegExp(`Chưa lưu ô ngày của (chuyến|dòng) (?!phí lẻ)\\S+ \\(${typed}\\): ${why}`);
  const BAD = leftOut('31\\/9', 'Ngày phải dạng dd\\/mm\\/yyyy\\.');
  heldTest('ngày gõ sau không đọc được, con trỏ đã sang ô khác: câu báo nêu chữ đã gõ và lý do', async ({ page, world }) => {
    const move = await sentFirst(page);
    await typeAgain(page, '31/9');
    await price12(page).click();
    await answer(page, move);
    assert.deepEqual(dates(world), [FIRST]);
    assert.match(await said(page), BAD);
  });
  heldTest('ngày gõ sau không đọc được mà lệnh đầu bị từ chối: câu báo nêu chữ đã gõ và lý do', async ({ page, world }) => {
    const move = await sentFirst(page);
    await typeAgain(page, '31/9');
    colleague(world);
    await answer(page, move);
    assert.deepEqual(dates(world), [FIRST]);
    assert.match(await said(page), BAD);
  });
  // Đứng ở một ô giá chưa gõ gì: sổ chưa vẽ lại, ngày gõ sau đợi lõi thấy dòng ở tháng mới.
  async function waitingDate(page, move) {
    await typeAgain(page, '21/08/2026');
    await price12(page).click();
    await answer(page, move);
  }
  // Ngày gõ sau chưa vào sổ thì người gõ phải thấy nó, từ lúc gõ: ô hiện đúng ngày đó kèm "chưa lưu", dòng tổng nêu tên.
  const foot = page => page.locator('.trip-card .subtotal-note').innerText();
  const marked = page => cell(page, row).evaluate(td => [td.querySelector('input')?.value ?? td.querySelector('.loi-cua-toi')?.textContent, /chưa lưu/i.test(td.textContent)]);
  const left = () => /Chưa lưu ngày 21\/08\/2026 của (chuyến|dòng) (?!phí lẻ)\S+/;
  heldTest('ngày gõ sau còn đợi sổ vẽ lại: ô và dòng tổng nêu nó từ lúc gõ tới lúc vào sổ', async ({ page, world }) => {
    const move = await sentFirst(page);
    await typeAgain(page, '21/08/2026');
    assert.deepEqual(await marked(page), ['21/08/2026', true], 'lệnh đầu còn đang đi');
    assert.match(await foot(page), left());
    await price12(page).click();
    await page.keyboard.type('4300');   // số gõ dở giữ cả sổ ở bản cũ
    await answer(page, move);
    await page.waitForTimeout(800);
    assert.deepEqual([dates(world), await marked(page)], [[FIRST], ['21/08/2026', true]]);
    assert.match(await foot(page), left());
    await page.keyboard.type('0000');
    await page.keyboard.press('Enter');
    await settled(page);
    await page.waitForTimeout(800);
    await settled(page);
    assert.deepEqual([dates(world), date(world)], [[FIRST, ['2026-08-21', saw(NEW, '2026-08')]], '2026-08-21']);
    assert.equal(await page.locator('.loi-chua-luu,.ngay-cho').count(), 0, 'vào sổ rồi thì gỡ câu');
  });
  heldTest('ngày gõ sau đã nêu rồi bỏ bằng Esc, hay lệnh đầu bị từ chối: gỡ dấu chưa lưu ở ô và dòng tổng', async ({ page, world }) => {
    const move = await sentFirst(page);
    await typeAgain(page, '21/08/2026');
    assert.match(await foot(page), left());
    await esc(page);
    assert.doesNotMatch(await foot(page), /21\/08\/2026/);
    await typeAgain(page, '21/08/2026');
    assert.match(await foot(page), left());
    colleague(world);
    await answer(page, move);
    assert.deepEqual([dates(world), await page.locator('.ngay-cho').count()], [[FIRST], 0]);
    assert.match(await said(page), leftOut('21\\/08\\/2026', 'nhập lại ô đó\\.'));
  });
  heldTest('dòng mất khỏi sổ trước khi ngày gõ sau tới lượt: câu báo nêu đúng dòng, ngày và vì sao', async ({ page, world }) => {
    const move = await sentFirst(page);
    // Người khác xóa dòng ngay sau khi lệnh đầu vào sổ: bản đọc lại của lệnh đó không còn dòng.
    await page.route(url => url.pathname === '/api/v7/ledger', async route => {
      (row.startsWith('trip') ? world.trips.find(trip => trip.id === 13) : world.legacy.find(item => item.id === 22).current).deleted = true;
      world.version += 1;
      await route.fallback();
    }, { times: 1 });
    await waitingDate(page, move);
    await page.waitForTimeout(800);
    assert.deepEqual(dates(world), [FIRST]);
    assert.match(await said(page), leftOut('21\\/08\\/2026', 'dòng này không còn trong sổ\\.'));
  });
  // Lõi không bao giờ thấy tháng mới (lỗi không đoán trước): sổ đã vẽ lại thì thôi đợi, không hẹn mãi.
  heldTest('sổ đã vẽ lại mà lõi vẫn chưa thấy tháng mới: thôi đợi và nêu ngày', async ({ page, world }) => {
    const { js } = require('../../scripts/build-so-khach-pack.js').build(), line = 'thang: row => core.s.thang.get(row),';
    assert.equal(js.split(line).length, 2, 'còn đúng một chỗ để làm hỏng');
    await page.route('**/so-khach-v7-pack.js', route => route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: js.replace(line, "thang: () => '2000-01',") }));
    await page.reload();
    await cell(page, row).waitFor();
    await waitingDate(page, await sentFirst(page));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    await settled(page);
    assert.deepEqual(dates(world), [FIRST]);
    assert.match(await said(page), leftOut('21\\/08\\/2026', 'nhập lại ô đó\\.'));
  });
  heldTest('rời trang lúc ngày gõ sau đang đợi thì hỏi: đóng, tải lại và bấm liên kết; gửi xong thì thôi hỏi', async ({ page, world }) => {
    const linkHeld = () => page.evaluate(() => {
      const link = Object.assign(document.createElement('a'), { href: '/dashboard-v7.html' });
      document.body.append(link);
      let held;
      link.addEventListener('click', event => { held = event.defaultPrevented; event.preventDefault(); });
      link.click(); link.remove();
      return held !== false;   // bị chặn từ trước thì trình nghe trên liên kết không chạy
    });
    await waitingDate(page, await sentFirst(page));
    assert.deepEqual([dates(world), await leaving(page), await linkHeld()], [[FIRST], true, true]);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    await settled(page);
    assert.deepEqual([dates(world).length, await leaving(page), await linkHeld()], [2, false, false]);
  });
  heldTest('gõ lại ngày của tháng cũ khi lệnh chuyển chưa có kết quả: hỏi chuyển về rồi mới gửi', async ({ page, world }) => {
    const move = await sentFirst(page);
    await typeAgain(page, '10/09/2026');
    await answer(page, move);
    assert.deepEqual(dates(world), [FIRST], 'chưa trả lời câu hỏi thì chưa gửi');
    await agree(page);
    await settled(page);
    assert.deepEqual(dates(world), [FIRST, ['2026-09-10', saw(NEW, '2026-08')]]);
    assert.deepEqual([date(world), await page.locator('.info-input,.move-ask').count()], ['2026-09-10', 0]);
  });
}

// Chỉ ô ngày đi theo qua lượt vẽ. Ô giá gõ sai thì đóng, ghi "Chưa lưu …" ngay tại ô như trước nay, và cũng không giữ cả sổ ở số cũ.
test('đơn giá dòng sổ gốc gõ sai còn mở, người khác đổi giá chuyến 14: sổ hiện giá mới, ô ghi Chưa lưu "45x"', async () => withPage(async ({ page, world }) => {
  const legacy = page.locator('tr[data-row="legacy-22"] [data-field="unit_price_vnd"]');
  const priceAt = id => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
  await legacy.click();
  await page.locator('.info-input').fill('45x');
  await priceAt(12).focus();
  world.trips.find(trip => trip.id === 14).unit_price_vnd = '99000000';
  world.version += 1;
  await page.keyboard.type('45500000');
  await page.keyboard.press('Enter');
  await settled(page);
  await legacy.getByText('Chưa lưu "45x"').waitFor({ timeout: 3000 });
  assert.deepEqual([await priceAt(14).innerText(), await page.locator('.info-input').count()], ['99.000.000', 0]);
}, world => { world.trips.push({ ...world.trips[0], id: 14, container: 'DEMU0000014', event_date: '2026-09-18' }); }));
