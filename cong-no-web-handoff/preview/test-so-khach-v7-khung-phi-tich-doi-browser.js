/* Trình duyệt (Playwright): khoản Khác còn đợi lúc dòng tích, tháng đang xem hay khung đổi (NHAP-LIEU-01). Số đã gõ phải còn hiện hay còn
 * được nêu tên tới khi vào sổ, ghi đúng một lần, chỉ vào chuyến đã tích lúc Enter. Dữ liệu giả, máy chủ giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, settled } = require('./so-khach-v7-browser-world');

// Chuyến 11, 12, 13 của tháng 9, chuyến 14 của tháng 8 (để đổi tháng). Chưa chuyến nào có khoản.
const withPage = run => openPage(run, world => {
  const [first] = world.trips;
  world.todayMonth = '2026-09-01';
  world.trips = [11, 12, 13, 14].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}`, fee_lines: [] }));
  Object.assign(world.trips[3], { month: '2026-08-01', event_date: '2026-08-05' });
});
const drawer = page => page.locator('.fee-drawer');
const pick = (page, id) => page.locator(`tr[data-row="trip-${id}"] .row-pick`);
const amount = page => page.locator('.fee-drawer .fee-add-amount');
const rows = page => page.locator('.fee-drawer tbody tr.fee-sent').evaluateAll(list => list.map(row => [...row.children].map(cell => cell.textContent.trim()).join(' ')));
// Chữ người dùng đọc được ngoài ô bảng (ô Khác chỉ có tổng): khung đang mở, đầu sổ, câu ở góc.
const named = async page => [...await drawer(page).isVisible() ? [await drawer(page).innerText()] : [], await page.locator('.book-status').innerText(),
  ...await page.locator('.cn-toast .live-notice').allInnerTexts()].join(' ').replace(/\s+/g, ' ');
const book = world => world.trips.map(trip => trip.fee_lines.map(line => line.amount_vnd).sort().join('+'));
async function add(page, text) { await amount(page).click(); await page.keyboard.type(text); await page.keyboard.press('Enter'); await page.waitForTimeout(300); }

// Lệnh phí đầu tiên: 'mất trả lời' thì máy chủ đã ghi mà trang không nhận được; 'đang lưu chậm' thì giữ lại tới khi gọi finish().
async function firstCommand(page, mode) {
  let open, count = 0;
  const gate = new Promise(done => { open = done; }), answers = new Map(), keys = [];
  await page.route(url => url.pathname.includes('/trips/fees/'), async route => {
    const key = route.request().postDataJSON().idempotency_key, first = ++count === 1;
    keys.push(key);
    if (first && mode === 'đang lưu chậm') await gate;
    let answer = answers.get(key);
    if (!answer) {
      const response = await route.fetch();
      answer = { status: response.status(), contentType: 'application/json', body: await response.text() };
      if (response.ok()) answers.set(key, answer);
    }
    if (first && mode === 'mất trả lời') return route.abort('failed');
    await route.fulfill(answer);
  });
  return {
    distinct: () => new Set(keys).size,
    async finish() {
      open();
      if (mode === 'mất trả lời') await page.locator('.retry-command').click();
      await settled(page);
    },
  };
}
// Tích đúng chuyến 12 rồi thêm hai khoản: khoản đầu chưa có trả lời, khoản sau đợi nó.
async function twoWaiting(page, mode) {
  const net = await firstCommand(page, mode);
  await pick(page, 12).check();
  await page.locator('.fee-batch').click();
  await add(page, '510000');
  await add(page, '450000');
  return net;
}
const ACTIONS = {
  'tích thêm chuyến thứ hai': page => pick(page, 13).check(),
  'bỏ tích chuyến': page => pick(page, 12).uncheck(),
  'mở khung chuyến khác': page => page.locator('td.fee-other[data-fee-target="trip:13"]').click(),
  'đổi tháng': page => page.locator('.month-chip[data-month="2026-08"]').click(),
  'đóng khung': page => page.locator('.fee-drawer .fee-close').click(),
};

for (const mode of ['mất trả lời', 'đang lưu chậm']) {
  for (const [name, act] of Object.entries(ACTIONS)) {
    test(`một chuyến đã tích, khoản ${mode}, ${name}: mỗi số vào đúng chuyến đó một lần`, async () => withPage(async ({ page, world }) => {
      const net = await twoWaiting(page, mode);
      await act(page);
      await page.waitForTimeout(300);
      // Mất trả lời thì người dùng phải làm tiếp (Thử lại) nên cả hai số phải được nêu. Đang lưu chậm thì như mọi lượt lưu: đầu sổ "Đang lưu…".
      if (mode === 'mất trả lời') {
        const text = await named(page);
        for (const so of ['510.000', '450.000']) assert.ok(text.includes(so), `${so} không còn được nêu: ${text}`);
        assert.match(text, /DEMU0000012/, 'nêu đúng chuyến');
      }
      await net.finish();
      assert.deepEqual([book(world), net.distinct()], [['', '450000+510000', '', ''], 2]);
      assert.doesNotMatch(await named(page), /Chưa rõ|chưa lưu/, 'đã vào sổ thì không còn câu nào báo chưa lưu');
    }));
  }

  test(`một chuyến đã tích, khoản ${mode}, tích thêm chuyến thứ hai: khung vẫn liệt kê khoản, ghi rõ chuyến của nó`, async () => withPage(async ({ page }) => {
    await twoWaiting(page, mode);
    await pick(page, 13).check();
    const text = await drawer(page).innerText();
    for (const so of ['510.000', '450.000']) assert.ok(text.includes(so), `khung thôi hiện ${so}`);
    const listed = await rows(page);
    assert.ok(listed.some(row => row.includes('450.000') && row.includes('DEMU0000012')), `dòng đợi phải ghi chuyến: ${listed.join(' | ')}`);
    assert.equal(listed.filter(row => row.includes('450.000')).length, 1);
  }));
}

test('tích hai chuyến, khoản đang lưu, bỏ tích một chuyến: khung vẫn liệt kê khoản cho hai chuyến; vào cả hai đúng một lần', async () => withPage(async ({ page, world }) => {
  const net = await firstCommand(page, 'đang lưu chậm');
  await pick(page, 12).check();
  await pick(page, 13).check();
  await page.locator('.fee-batch').click();
  await add(page, '520000');
  await pick(page, 13).uncheck();
  const listed = await rows(page);
  assert.ok(listed.some(row => row.includes('520.000') && row.includes('DEMU0000012') && row.includes('DEMU0000013')), `khung thôi hiện khoản hai chuyến: ${listed.join(' | ')}`);
  await net.finish();
  assert.deepEqual([book(world), net.distinct()], [['', '520000', '520000', ''], 1]);
}));
