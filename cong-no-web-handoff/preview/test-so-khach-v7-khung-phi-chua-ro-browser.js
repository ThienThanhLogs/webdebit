/* Trình duyệt (Playwright): khung Chi tiết phụ phí lúc một khoản của MỘT dòng còn chưa rõ đã lưu chưa (NHAP-LIEU-01, giao thức mục 9 điểm 8).
 * Khoản chưa rõ đó không chặn số kế: số được nhận ngay lúc Enter, vẽ "chưa lưu", đợi đúng thứ tự và ghi đúng một lần sau Thử lại. Chỉ lệnh cho
 * nhiều dòng mới được bảo bấm Thử lại trước. Dữ liệu giả, máy chủ giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, settled } = require('./so-khach-v7-browser-world');

// Ba chuyến 11, 12, 13 cùng tháng, giá 50 triệu. Chuyến 11 có hai khoản ở ô Khác.
const withPage = run => openPage(run, world => {
  const [first] = world.trips;
  world.todayMonth = '2026-09-01';
  world.trips = [11, 12, 13].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}`, fee_lines: [] }));
  Object.assign(world.trips[0], { other_fee_vnd: '700000', amount_vnd: '50700000',
    fee_lines: [{ id: 501, fee_type_id: 2, amount_vnd: '300000', note: null }, { id: 502, fee_type_id: 3, amount_vnd: '400000', note: null }] });
  world.legacy[1].fee_lines[0].id = 521;   // id khoản là duy nhất: 501 đã dùng ở chuyến 11
});
const NHAC = 'Bấm Thử lại ở khoản chưa rõ trước.';
const other = (page, id) => page.locator(`td.fee-other[data-fee-target="trip:${id}"]`);
const drawer = page => page.locator('.fee-drawer');
const amount = page => page.locator('.fee-drawer .fee-add-amount');
const said = async page => (await page.locator('.fee-drawer .fee-error').allInnerTexts()).filter(Boolean).join(' | ');
const waiting = page => page.locator('.fee-drawer tbody tr.fee-sent').evaluateAll(rows => rows.map(row => `${row.children[1].textContent.trim()} ${row.children[3].textContent.trim()}`));
const screenSays = async page => [await page.locator('.book-status').innerText(), ...await page.locator('.cn-toast .live-notice').allInnerTexts()].join(' ');
const leaving = page => page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; });
async function key(page, text) { await page.keyboard.type(text); await page.keyboard.press('Enter'); await settled(page); }
const addNext = async (page, text) => { await amount(page).click(); await key(page, text); };
const retry = async page => { await page.locator('.retry-command').click(); await settled(page); };

// Lệnh phí thứ `which` đứt mạng sau khi máy chủ đã ghi; khóa đã ghi thì trả lại kết quả cũ, không ghi nữa (như sokhach._begin_command).
async function lose(page, which = 1) {
  const answers = new Map(), keys = [];
  await page.route(url => url.pathname.includes('/trips/fees/'), async route => {
    const sent = route.request().postDataJSON().idempotency_key;
    keys.push(sent);
    let answer = answers.get(sent);
    if (!answer) {
      const response = await route.fetch();
      answer = { status: response.status(), contentType: 'application/json', body: await response.text() };
      if (response.ok()) answers.set(sent, answer);
    }
    if (keys.length === which) return route.abort('failed');
    await route.fulfill(answer);
  });
  return { keys, distinct: () => new Set(keys).size };
}
// Mọi khoản của chuyến đang có trong sổ: "loại:số:ghi chú", để một khoản ghi hai lần là thấy ngay.
const book = (world, id) => world.trips.find(trip => trip.id === id).fee_lines.map(line => `${line.fee_type_id}:${line.amount_vnd}:${line.note ?? ''}`).sort();
const OLD = ['2:300000:', '3:400000:'];

// Bốn cách để một khoản của một dòng thành chưa rõ. `after`: sổ phải có gì khi lệnh đó đã xong.
const UNSURE = {
  'thêm khoản': { lam: page => addNext(page, '500000'), after: [...OLD, '7:500000:'] },
  'sửa số': { lam: async page => { await page.locator('.fee-drawer .fee-amt').first().click(); await key(page, '350000'); }, after: ['2:350000:', '3:400000:'] },
  'đổi loại': { lam: async page => { await page.locator('.fee-drawer .fee-line-type').first().selectOption('4'); await settled(page); }, after: ['3:400000:', '4:300000:'] },
  'xóa khoản': { lam: async page => { await page.locator('.fee-drawer .fee-del').first().click(); await settled(page); }, after: ['3:400000:'] },
};

for (const [name, { lam, after }] of Object.entries(UNSURE)) {
  test(`${name} chưa rõ: số kế được nhận ngay, vẽ "chưa lưu", rời trang bị hỏi; Thử lại xong ghi đúng một lần`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page);
    await other(page, 11).click();
    await lam(page);
    await addNext(page, '450000');
    assert.equal(await said(page), '', 'không bảo bấm Thử lại trước');
    assert.equal(await amount(page).inputValue(), '', 'số đã nhận thì rời ô nhập');
    assert.equal((await waiting(page)).at(-1), '450.000 chưa lưu');
    assert.equal(net.keys.length, 1, 'chưa rõ thì không gửi lệnh thứ hai');
    assert.equal(await leaving(page), true, 'rời trang phải hỏi');
    await retry(page);
    assert.deepEqual([book(world, 11), net.distinct(), await waiting(page), await said(page)], [[...after, '7:450000:'].sort(), 2, [], '']);
  }));

  test(`${name} chưa rõ, gõ hai số rồi đóng khung: cả hai được nêu, rời trang bị hỏi; Thử lại xong mỗi số đúng một lần`, async () => withPage(async ({ page, world }) => {
    const net = await lose(page);
    await other(page, 11).click();
    await lam(page);
    await addNext(page, '450000');
    await addNext(page, '460000');
    await page.locator('.fee-drawer .fee-close').click();
    await settled(page);
    assert.equal(await drawer(page).isHidden(), true);
    const shown = await screenSays(page);
    assert.match(shown, /450\.000/);
    assert.match(shown, /460\.000/);
    assert.equal(await leaving(page), true, 'rời trang phải hỏi');
    await retry(page);
    assert.deepEqual([book(world, 11), net.distinct()], [[...after, '7:450000:', '7:460000:'].sort(), 3]);
    assert.doesNotMatch(await screenSays(page), /450\.000|460\.000/, 'đã vào sổ thì câu hết');
  }));
}

// Số sửa ở đúng khoản đang đổi loại đứng ở hàng việc của khung: danh sách "Chờ sau lệnh này" của đầu sổ không có nó, nên câu báo phải nêu.
test('đổi loại chưa rõ, sửa số đúng khoản đó rồi đóng khung: câu báo nêu cả loại và số, mỗi thứ một lần', async () => withPage(async ({ page }) => {
  await lose(page);
  await other(page, 11).click();
  await UNSURE['đổi loại'].lam(page);
  await page.locator('.fee-drawer .fee-amt').first().click();
  await key(page, '350000');
  await page.locator('.fee-drawer .fee-close').click();
  await settled(page);
  const shown = await screenSays(page);
  assert.deepEqual([shown.split('loại Bảo hiểm').length - 1, shown.split('350.000').length - 1], [1, 1], shown);
}));

// Việc khác trên khung lúc khoản thêm còn chưa rõ: không bị chặn bằng câu của lệnh nhiều dòng, và không mất im.
const NEXT = {
  'ghi chú': { lam: async page => { await page.locator('.fee-drawer .fee-line-note').first().click(); await key(page, 'chờ hóa đơn'); }, done: ['2:300000:chờ hóa đơn', '3:400000:'] },
  'đổi loại': { lam: async page => { await page.locator('.fee-drawer .fee-line-type').first().selectOption('4'); await settled(page); }, done: ['3:400000:', '4:300000:'] },
  'xóa khoản': { lam: async page => { await page.locator('.fee-drawer .fee-del').first().click(); await settled(page); }, done: ['3:400000:'] },
};
for (const first of ['thêm khoản', 'đổi loại']) {
  for (const [name, { lam, done }] of Object.entries(NEXT)) {
    if (first === 'đổi loại' && name === 'đổi loại') continue;   // dòng đang đổi loại không còn nút; khoản thứ hai xét ở 'thêm khoản'
    test(`${first} chưa rõ rồi ${name}: nhận và ghi đúng một lần sau Thử lại, hay nói rõ là chưa lưu`, async () => withPage(async ({ page, world }) => {
      await lose(page);
      await other(page, 12).click();
      await page.keyboard.press('Escape');
      await other(page, 11).click();
      if (first === 'thêm khoản') await addNext(page, '500000');
      else { await page.locator('.fee-drawer .fee-line-type').nth(1).selectOption('4'); await settled(page); }
      await lam(page);
      assert.doesNotMatch(await said(page), new RegExp(NHAC.replaceAll('.', '\\.')));
      const refused = /Chưa lưu/.test(await screenSays(page) + await said(page));
      await retry(page);
      const lines = book(world, 11), mine = first === 'thêm khoản' ? [...OLD, '7:500000:'] : ['2:300000:', '4:400000:'];
      const applied = first === 'thêm khoản' ? [...done, '7:500000:']
        : done.map(line => line === '3:400000:' ? '4:400000:' : line);
      assert.deepEqual(lines, (refused ? mine : applied).sort(), refused ? 'đã nói chưa lưu thì sổ không có việc đó' : 'đã nhận thì phải vào sổ');
    }));
  }
}

// Tích đúng một chuyến rồi dùng nút thêm cho nhiều chuyến: vẫn là khoản của một dòng.
test('khoản của chuyến này chưa rõ, tích một chuyến khác rồi thêm: nhận ngay, vẽ "chưa lưu", Thử lại xong mỗi số đúng một lần', async () => withPage(async ({ page, world }) => {
  const net = await lose(page);
  await other(page, 11).click();
  await addNext(page, '500000');
  await page.locator('.fee-drawer .fee-close').click();
  await page.locator('tr[data-row="trip-12"] .row-pick').check();
  await page.locator('.fee-batch').click();
  await addNext(page, '450000');
  assert.doesNotMatch(await said(page), /Chưa lưu|Bấm Thử lại/);
  assert.equal(await amount(page).inputValue(), '');
  assert.deepEqual(await waiting(page), ['450.000 chưa lưu']);
  assert.equal(net.keys.length, 1, 'chưa rõ thì không gửi lệnh thứ hai');
  assert.equal(await leaving(page), true);
  await retry(page);
  assert.deepEqual([book(world, 11), book(world, 12), net.distinct()], [[...OLD, '7:500000:'], ['7:450000:'], 2]);
  assert.equal(await drawer(page).isHidden(), true, 'hết việc thì khung đóng, bỏ tích');
  assert.equal(await page.locator('.row-pick:checked').count(), 0);
}));

test('tích một chuyến, khoản thêm mất trả lời, gõ số khác, Thử lại: mỗi số vào sổ đúng một lần', async () => withPage(async ({ page, world }) => {
  const net = await lose(page);
  await page.locator('tr[data-row="trip-12"] .row-pick').check();
  await page.locator('.fee-batch').click();
  await addNext(page, '500000');
  await addNext(page, '450000');
  assert.equal(await said(page), '', 'không bảo bấm Thử lại trước');
  assert.equal(await amount(page).inputValue(), '');
  assert.equal((await waiting(page)).at(-1), '450.000 chưa lưu');
  assert.equal(net.keys.length, 1, 'chưa rõ thì không gửi lệnh thứ hai');
  assert.equal(await leaving(page), true);
  await retry(page);
  assert.deepEqual([book(world, 12), net.distinct()], [['7:450000:', '7:500000:'], 2]);
}));

// Dòng sổ gốc có Thành tiền khác đơn giá + phụ phí: khoản thứ hai đợi khoản đầu xong mới đi, rồi mới mất trả lời.
test('dòng sổ gốc lệch phép cộng: khoản thứ hai mất trả lời thì khung nói chưa rõ, số thứ ba xếp hàng, Thử lại xong mỗi số đúng một lần', async () => openPage(async ({ page, world }) => {
  const net = await lose(page, 2);
  let open;
  const held = new Promise(done => { open = done; });
  await page.route(url => url.pathname.endsWith('/fees/add'), async route => { await held; await route.fallback(); }, { times: 1 });
  await page.locator('td.fee-other[data-fee-target="legacy:22"]').click();
  await amount(page).fill('1100000');
  await page.keyboard.press('Enter');
  await page.locator('.fee-confirm .fee-yes').click();
  await amount(page).fill('2200000');
  await page.keyboard.press('Enter');
  open();
  await settled(page);
  assert.match(await drawer(page).innerText(), /chưa rõ/i, 'khung nói chưa rõ');
  await addNext(page, '3300000');
  assert.equal(await said(page), '');
  assert.equal((await waiting(page)).at(-1), '3.300.000 chưa lưu');
  assert.equal(net.keys.length, 2);
  assert.equal(await leaving(page), true);
  await retry(page);
  const sent = world.legacy[1].fee_lines.map(line => line.amount_vnd).filter(value => ['1100000', '2200000', '3300000'].includes(value)).sort();
  assert.deepEqual([sent, net.distinct()], [['1100000', '2200000', '3300000'], 3]);
}, world => { world.legacy[1].current.counted_vnd = '95000000'; }));
