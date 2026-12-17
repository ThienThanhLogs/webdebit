// Trang Chưa giá (CHUA-GIA-01): gõ giá chuyến của mọi sổ ở một chỗ. Máy chủ giả giữ sổ trong RAM, dữ liệu bịa.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

const trip = (id, extra = {}) => ({ id, container: `MAUU${1000000 + id}`, event_date: '2026-12-05', status: 'confirmed', unit_price_vnd: null, other_fee_vnd: null,
  is_missing_price: true, editable: true, origin: 'KHO A', destination: 'CẢNG 1', shipper: 'TT MẪU', ...extra });
const priced = (id, unit, extra = {}) => trip(id, { unit_price_vnd: unit, is_missing_price: false, event_date: '2026-11-20', ...extra });
const hint = (text, unit, fee = null) => ({ text, unit_price_vnd: unit, other_fee_vnd: fee });

// Sổ 1: hàng hai chuyến có giá booking, hàng một chuyến lấy giá chuyến trước, hàng chưa có gì để gợi ý. Sổ 2: một chuyến.
function makeWorld() {
  const ledger = (id, trips, booking = {}) => ({ customer_id: id, version: 10, total_outstanding_vnd: '100000000', vat: [], legacy_rows: [], trips, sheet_sync: { items: [], booking_prices: booking } });
  return { requests: [], keys: new Map(), fail: null, books: new Map([
    [1, ledger(1, [trip(11), trip(12, { event_date: '2026-12-07' }), trip(13, { destination: 'CẢNG 2' }), trip(14, { destination: 'CẢNG 3' }), priced(20, '41000000'), priced(21, '39500000', { destination: 'CẢNG 2' })],
      { 11: hint('42TR+1', '42000000', '1000000'), 12: hint('42TR+1', '42000000', '1000000') })],
    [2, ledger(2, [trip(31), priced(40, '36000000')])],
  ]) };
}
const missing = book => book.trips.filter(row => row.is_missing_price);
const amount = row => BigInt(row.unit_price_vnd ?? 0) + BigInt(row.other_fee_vnd ?? 0);
function change(book, row, unit, fee) {
  const before = amount(row);
  Object.assign(row, { unit_price_vnd: unit, other_fee_vnd: fee, is_missing_price: unit == null });
  book.total_outstanding_vnd = String(BigInt(book.total_outstanding_vnd) + amount(row) - before);
  book.version += 1;
}
function post(world, url, body) {
  const book = world.books.get(body.customer_id);
  world.requests.push({ url, body });
  if (world.keys.has(body.idempotency_key)) return [200, world.keys.get(body.idempotency_key)];
  if (body.expected_version !== book.version) return [409, { error: 'STALE_LEDGER', message: 'Sổ đã thay đổi. Tải lại rồi thử tiếp.' }];
  if (url === '/api/v7/trips/price') change(book, book.trips.find(row => row.id === body.trip_id), body.unit_price_vnd, body.other_fee_vnd);
  else for (const key of body.command_keys) change(book, book.trips.find(row => row.id === world.keys.get(key).trip_id), null, null);
  const answer = { version: book.version, complete: true, trip_id: body.trip_id };
  world.keys.set(body.idempotency_key, answer);
  return [200, answer];
}
function serverFor(world, role) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (url.pathname.startsWith('/api/v7/presence')) return send(200, { people: [] });
    if (world.fail?.(url, req.method)) return send(500, {});
    const held = req.method === 'GET' && world.hold?.(url);
    if (held) return held.then(() => send(200, world.books.get(Number(url.searchParams.get('customer')))));
    if (url.pathname === '/api/v7/customers') return send(200, { customers: [{ id: 1, name: 'Mẫu An Phát' }, { id: 2, name: 'Mẫu Đông Á 東亞' }] });
    if (url.pathname === '/api/v7/dashboard') return send(200, { as_of: '2026-12-18', todo: { pending_review: [], no_baseline: [],
      missing_price: [...world.books.values()].map(book => ({ customer_id: book.customer_id, name: `Sổ ${book.customer_id}`, count: missing(book).length })).filter(item => item.count) } });
    if (url.pathname === '/api/v7/ledger') return send(200, world.books.get(Number(url.searchParams.get('customer'))));
    if (req.method === 'POST') {
      let raw = '';
      req.on('data', part => { raw += part; });
      req.on('end', () => {
        const [status, body] = post(world, url.pathname, JSON.parse(raw));
        if (world.cut?.()) return req.socket.destroy();   // máy chủ đã ghi mà phản hồi mất
        return send(status, body);
      });
      return undefined;
    }
    if (url.pathname.startsWith('/api/')) return send(404, {});
    const file = path.join(__dirname, path.basename(url.pathname));
    if (!fs.existsSync(file)) return send(404, {});
    const type = file.endsWith('.html') ? 'text/html; charset=utf-8' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    const text = fs.readFileSync(file, 'utf8');
    res.writeHead(200, { 'Content-Type': type });
    return res.end(type.startsWith('text/html') && role === 'user' ? text.replace('<html lang="vi"', '<html lang="vi" data-role="user"') : text);
  });
}
async function withPage(fn, { world = makeWorld(), viewport = { width: 1280, height: 560 }, role = 'user' } = {}) {
  const server = serverFor(world, role);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(`http://127.0.0.1:${server.address().port}/chua-gia.html`);
    await fn(page, world);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
}
const cell = (page, name) => page.getByRole('textbox', { name: `Giá (triệu) ${name}`, exact: true });
const tick = (page, name) => page.getByRole('checkbox', { name: `Ghi giá ${name}`, exact: true });
const ROW = { booking: 'Mẫu An Phát, KHO A → CẢNG 1', last: 'Mẫu An Phát, KHO A → CẢNG 2', none: 'Mẫu An Phát, KHO A → CẢNG 3', other: 'Mẫu Đông Á 東亞, KHO A → CẢNG 1' };
const writeButton = page => page.locator('#cg-write');
const debt = (page, id) => page.locator(`tbody[data-book="${id}"] [data-debt]`).innerText();
const prices = world => world.requests.filter(item => item.url === '/api/v7/trips/price').map(item => item.body);
const ready = page => cell(page, ROW.other).waitFor();

test('mở trang: mọi sổ một bảng, giá gợi ý sẵn trong ô mà chưa tích gì; người nhập vào được, mục menu sáng; lọt khung 1280×560', () => withPage(async page => {
  await ready(page);
  assert.equal(await page.locator('#cg-count').innerText(), '5 chuyến · 2 sổ');
  assert.equal(await page.locator('.app-nav nav a.active').innerText(), 'Chưa giá');
  assert.deepEqual(await page.locator('[data-cell]').evaluateAll(list => list.map(input => input.value)), ['42+1', '39,5', '', '36']);
  assert.equal(await page.locator('input[type=checkbox]:checked').count(), 0);
  assert.equal(await writeButton(page).isDisabled(), true);
  assert.equal(await tick(page, ROW.none).isDisabled(), true, 'chưa có giá thì không tích được');
  assert.match(await page.locator('tbody[data-book="1"] tr.cg-row').first().innerText(), /KHO A → CẢNG 1\s+2 chuyến\s+05\/12 – 07\/12\s+42\+1\s+41\s*20\/11/);
  assert.equal(await page.getByRole('link', { name: 'Mẫu An Phát' }).getAttribute('href'), '/so-khach-v7-live.html?customer=1&loc=thieu-gia');
  for (const width of [1280, 1265]) {
    await page.setViewportSize({ width, height: 560 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `không cuộn ngang ở ${width}`);
  }
  await page.setViewportSize({ width: 1920, height: 900 });
  const right = selector => page.locator(selector).evaluate(node => Math.round(node.getBoundingClientRect().right));
  assert.equal(await right('#refresh-data'), await right('.cg-box'), 'màn rộng: nút đứng thẳng mép phải bảng');
}));

test('Enter nhận giá gợi ý rồi xuống ô dưới, gõ giá thì tự tích; nợ trước → sau; ghi đúng lệnh, đúng thứ tự phiên bản; hoàn tác trả lại', () => withPage(async (page, world) => {
  await ready(page);
  await cell(page, ROW.booking).press('Enter');
  assert.equal(await tick(page, ROW.booking).isChecked(), true);
  await page.keyboard.press('ArrowDown');   // bỏ qua hàng giá chuyến trước: không tích
  await page.keyboard.type('45+1,5');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.value), '36', 'xuống ô của sổ kế');
  assert.equal(await tick(page, ROW.last).isChecked(), false);
  assert.equal(await tick(page, ROW.none).isChecked(), true);
  assert.equal(await debt(page, 1), 'Còn nợ 100 → 232,5');
  assert.equal(await debt(page, 2), 'Còn nợ 100');
  assert.equal(await page.locator('#cg-added').innerText(), '+132,5 triệu');
  assert.equal(await writeButton(page).innerText(), 'Ghi 3 chuyến');
  assert.equal(world.requests.length, 0, 'chưa bấm Ghi thì không gửi gì');
  await writeButton(page).click();
  await page.locator('#cg-notice', { hasText: 'Đã ghi 3 chuyến · 1 sổ' }).waitFor();
  assert.deepEqual(prices(world).map(body => [body.trip_id, body.expected_version, body.unit_price_vnd, body.other_fee_vnd]),
    [[11, 10, '42000000', '1000000'], [12, 11, '42000000', '1000000'], [14, 12, '45000000', '1500000']]);
  assert.ok(prices(world).every(body => /^[0-9a-f]{64}$/.test(body.idempotency_key)));
  await page.locator('#cg-count', { hasText: '2 chuyến · 2 sổ' }).waitFor();
  assert.equal(await debt(page, 1), 'Còn nợ 232,5');
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await page.locator('#cg-notice', { hasText: 'Đã hoàn tác 3 chuyến' }).waitFor();
  await cell(page, ROW.none).waitFor();
  const undo = world.requests.at(-1);
  assert.equal(undo.url, '/api/v7/sheet/batch/undo');
  assert.deepEqual([undo.body.customer_id, undo.body.expected_version, undo.body.command_keys], [1, 13, prices(world).map(body => body.idempotency_key)]);
  assert.equal(await cell(page, ROW.none).inputValue(), '45+1,5', 'giá vừa bỏ còn trong ô để sửa');
  assert.equal(await page.locator('input[type=checkbox]:checked').count(), 0);
  assert.equal(await debt(page, 1), 'Còn nợ 100');
}));

test('ô sai, giá lạ, xóa trống: không tự tích; giá lạ phải tự tay tích', () => withPage(async page => {
  await ready(page);
  const last = cell(page, ROW.last), none = cell(page, ROW.none);
  await none.fill('bốn lăm'); await none.press('Enter');
  assert.equal(await none.getAttribute('aria-invalid'), 'true');
  assert.equal(await none.evaluate(input => input === document.activeElement), true, 'sai thì đứng lại');
  assert.match(await page.locator('[data-note].is-bad').innerText(), /Gõ giá bằng triệu/);
  assert.equal(await tick(page, ROW.none).isDisabled(), true);
  await last.fill('0,45'); await last.press('Enter');
  assert.equal(await page.locator('[data-note].is-ask').innerText(), '450.000 đ?');
  assert.equal(await tick(page, ROW.last).isChecked(), false);
  await last.press('Enter');
  assert.equal(await tick(page, ROW.last).isChecked(), false, 'Enter lần hai cũng không nhận giá lạ');
  await page.getByRole('checkbox', { name: 'Ghi giá mọi chuyến của Mẫu An Phát' }).click();
  assert.equal(await writeButton(page).isDisabled(), true, 'ô sai, ô còn hỏi và hàng booking khác chuyến trước đều phải tự xem');
  await tick(page, ROW.booking).check();
  await tick(page, ROW.last).check();
  assert.equal(await page.locator('[data-note].is-ask').count(), 0);
  assert.equal(await writeButton(page).innerText(), 'Ghi 3 chuyến');
  await last.fill(''); await last.press('Tab');
  assert.equal(await last.inputValue(), '39,5', 'xóa trống thì về giá gợi ý');
  assert.equal(await tick(page, ROW.last).isChecked(), false);
  await last.fill('50'); await last.press('Escape');
  assert.equal(await last.inputValue(), '39,5');
  assert.equal(await writeButton(page).innerText(), 'Ghi 2 chuyến');
}));

test('tích cả sổ: bỏ qua hàng booking khác chuyến trước; bấm lần nữa thì bỏ tích hết', () => withPage(async page => {
  await ready(page);
  const all = page.getByRole('checkbox', { name: 'Ghi giá mọi chuyến của Mẫu An Phát' });
  assert.equal(await page.locator('.is-diff').count(), 1);
  await all.click();
  assert.equal(await writeButton(page).innerText(), 'Ghi 1 chuyến', 'hàng giá chuyến trước; hàng booking khác phải tự xem');
  assert.equal(await tick(page, ROW.booking).isChecked(), false);
  await tick(page, ROW.booking).check();
  assert.equal(await writeButton(page).innerText(), 'Ghi 3 chuyến');
  await tick(page, ROW.last).uncheck();
  await all.click();
  assert.equal(await writeButton(page).innerText(), 'Ghi 3 chuyến');
  await all.click();
  assert.equal(await page.locator('input[type=checkbox]:checked').count(), 0);
}));

test('bung hàng nhiều chuyến: chuyến khác giá sửa riêng, hàng ghi "nhiều giá"; gõ ở hàng thì điền cả hàng', () => withPage(async (page, world) => {
  await ready(page);
  await page.getByRole('button', { name: '2 chuyến' }).click();
  const one = cell(page, 'MAUU1000012'), head = cell(page, ROW.booking);
  assert.equal(await one.inputValue(), '42+1');
  await one.fill('44'); await one.press('Enter');
  assert.equal(await head.inputValue(), '');
  assert.equal(await head.locator('xpath=following-sibling::span').innerText(), 'nhiều giá');
  assert.equal(await tick(page, ROW.booking).evaluate(box => [box.checked, box.indeterminate].join()), 'false,true');
  await tick(page, 'MAUU1000011').check();
  await writeButton(page).click();
  await page.locator('#cg-notice', { hasText: 'Đã ghi 2 chuyến' }).waitFor();
  assert.deepEqual(prices(world).map(body => [body.trip_id, body.unit_price_vnd, body.other_fee_vnd]), [[11, '42000000', '1000000'], [12, '44000000', null]]);
}));

test('chuyến đã có phụ phí: giữ phụ phí đang có, không cho gõ phụ phí đè', () => {
  const world = makeWorld();
  world.books.get(2).trips[0].other_fee_vnd = '700000';
  return withPage(async page => {
    await ready(page);
    const other = cell(page, ROW.other);
    await other.fill('36+1'); await other.press('Enter');
    assert.match(await page.locator('[data-note].is-bad').innerText(), /đã có phụ phí/);
    await other.fill('37'); await other.press('Enter');
    assert.equal(await debt(page, 2), 'Còn nợ 100 → 137,7', 'phụ phí đang có tính vào nợ khi chuyến có giá');
    await writeButton(page).click();
    await page.locator('#cg-notice', { hasText: 'Đã ghi 1 chuyến' }).waitFor();
    assert.deepEqual([prices(world)[0].unit_price_vnd, prices(world)[0].other_fee_vnd], ['37000000', '700000']);
  }, { world });
});

test('sổ vừa đổi ở chỗ khác: đọc lại rồi ghi tiếp chuyến còn trống, không đè giá người khác vừa ghi', () => withPage(async (page, world) => {
  await ready(page);
  await cell(page, ROW.booking).press('Enter');
  const book = world.books.get(1);
  change(book, book.trips[0], '50000000', null);
  await writeButton(page).click();
  await page.locator('#cg-notice', { hasText: 'Đã ghi 1 chuyến · 1 sổ · 1 sổ cần xem lại' }).waitFor();
  assert.equal(book.trips[0].unit_price_vnd, '50000000');
  assert.equal(book.trips[1].unit_price_vnd, '42000000');
  await page.locator('.cg-message', { hasText: '1 chuyến vừa được ghi giá ở chỗ khác' }).waitFor();
  assert.equal(new Set(prices(world).map(body => body.idempotency_key)).size, prices(world).length, 'lệnh bị từ chối không dùng lại khóa');
}));

test('mất mạng giữa chừng: bấm Ghi lại thì gửi đúng lệnh cũ, mỗi chuyến ghi một lần', () => withPage(async (page, world) => {
  await ready(page);
  await cell(page, ROW.booking).press('Enter');
  let count = 0, down = false;
  world.cut = () => { count += 1; down = count >= 2; return down; };   // từ chuyến thứ hai: máy chủ đã ghi mà phản hồi mất (Chrome có thể tự gửi lại)
  world.fail = (_url, method) => down && method === 'GET';              // mạng chưa về: sổ không đọc lại được
  await writeButton(page).click();
  await page.locator('#cg-notice', { hasText: 'mất kết nối, bấm Ghi để gửi tiếp' }).waitFor();
  assert.equal(await writeButton(page).innerText(), 'Ghi 1 chuyến');
  world.cut = null; world.fail = null;
  await writeButton(page).click();
  await page.locator('#cg-notice', { hasText: 'Đã ghi 1 chuyến · 1 sổ' }).waitFor();
  const sent = prices(world);
  assert.equal(sent[0].trip_id, 11);
  assert.ok(sent.length >= 3);
  for (const body of sent.slice(1)) assert.deepEqual(body, sent[1]);
  assert.equal(world.books.get(1).version, 12);
}));

test('ghi nhiều sổ một lần: sổ xong trước không làm kẹt sổ đang ghi dở; hoàn tác trả lại cả hai sổ', () => withPage(async (page, world) => {
  await ready(page);
  await cell(page, ROW.booking).press('Enter');
  await cell(page, ROW.last).press('Enter');
  await cell(page, ROW.other).press('Enter');
  assert.equal(await writeButton(page).innerText(), 'Ghi 4 chuyến');
  await writeButton(page).click();
  await page.locator('#cg-notice', { hasText: 'Đã ghi 4 chuyến · 2 sổ' }).waitFor();
  await page.locator('#cg-count', { hasText: '1 chuyến · 1 sổ' }).waitFor();
  assert.deepEqual([1, 2].map(id => missing(world.books.get(id)).length), [1, 0]);
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await page.locator('#cg-notice', { hasText: 'Đã hoàn tác 4 chuyến' }).waitFor();
  await page.locator('#cg-count', { hasText: '5 chuyến · 2 sổ' }).waitFor();
  assert.deepEqual([1, 2].map(id => world.books.get(id).total_outstanding_vnd), ['100000000', '100000000']);
}));

test('giá đã nhận giữ nguyên khi booking đổi sau đó; ô chưa nhận thì theo booking mới', () => withPage(async (page, world) => {
  await ready(page);
  await page.getByRole('button', { name: '2 chuyến' }).click();
  await tick(page, 'MAUU1000011').check();
  const hints = world.books.get(1).sheet_sync.booking_prices;
  hints[11] = hint('60TR', '60000000'); hints[12] = hint('60TR', '60000000');
  await page.getByRole('button', { name: 'Đọc lại' }).click();
  await page.locator('tbody[data-book="1"] .cg-src', { hasText: /^60$/ }).waitFor();
  assert.equal(await cell(page, ROW.booking).inputValue(), '', 'hai chuyến nay khác giá');
  await writeButton(page).click();
  await page.locator('#cg-notice', { hasText: 'Đã ghi 1 chuyến' }).waitFor();
  assert.deepEqual([prices(world)[0].unit_price_vnd, prices(world)[0].other_fee_vnd], ['42000000', '1000000']);
  assert.equal(await cell(page, ROW.booking).inputValue(), '60');
}));

test('tích cả hàng không nhận hộ chuyến đang gõ sai', () => withPage(async page => {
  await ready(page);
  await page.getByRole('button', { name: '2 chuyến' }).click();
  const one = cell(page, 'MAUU1000012');
  await one.fill('bốn hai'); await one.press('Tab');
  await tick(page, ROW.booking).click();
  assert.equal(await tick(page, 'MAUU1000011').isChecked(), true);
  assert.equal(await tick(page, 'MAUU1000012').isChecked(), false);
  assert.equal(await writeButton(page).innerText(), 'Ghi 1 chuyến');
}));

test('bấm Ghi lúc sổ khác còn đang đọc: chờ đọc xong rồi ghi; đọc lại lỗi thì chuyến đã ghi vẫn rời bảng', () => {
  const world = makeWorld();
  let release; const gate = new Promise(resolve => { release = resolve; });
  world.hold = url => (url.pathname === '/api/v7/ledger' && url.searchParams.get('customer') === '2' ? gate : null);
  return withPage(async page => {
    await cell(page, ROW.booking).press('Enter');
    await writeButton(page).click();
    assert.match(await writeButton(page).innerText(), /^Đang ghi 0\/2/);
    assert.equal(world.requests.length, 0);
    world.fail = (url, method) => method === 'GET' && url.searchParams.get('customer') === '1';
    release();
    await page.locator('#cg-notice', { hasText: 'Đã ghi 2 chuyến' }).waitFor();
    assert.equal(await cell(page, ROW.booking).count(), 0);
    assert.equal(await debt(page, 1), '', 'chưa đọc lại được thì không hiện số nợ cũ');
    await page.getByRole('button', { name: 'Đọc lại' }).click();
    await ready(page);
    world.fail = null;
    await page.getByRole('button', { name: 'Đọc lại' }).click();
    await page.locator('tbody[data-book="1"] [data-debt]', { hasText: 'Còn nợ 186' }).waitFor();
  }, { world });
});

test('hoàn tác khi sổ đã có thêm việc khác: đọc phiên bản mới rồi hoàn tác được', () => withPage(async (page, world) => {
  await ready(page);
  await cell(page, ROW.other).press('Enter');
  await writeButton(page).click();
  await page.locator('#cg-notice', { hasText: 'Đã ghi 1 chuyến' }).waitFor();
  world.books.get(2).version += 5;
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await page.locator('#cg-notice', { hasText: 'Đã hoàn tác 1 chuyến' }).waitFor();
  assert.equal(world.books.get(2).trips[0].unit_price_vnd, null);
}));

test('đọc lại trong lúc đang gõ: chữ, con trỏ và dấu tích còn nguyên; chuyến người khác đã ghi thì rời bảng', () => withPage(async (page, world) => {
  await ready(page);
  await cell(page, ROW.booking).press('Enter');
  const book = world.books.get(2);
  book.trips.push(trip(32, { destination: 'CẢNG 9' })); book.version += 1;
  const none = cell(page, ROW.none);
  await none.focus();
  await page.keyboard.type('4');
  await page.evaluate(() => document.getElementById('refresh-data').click());
  await cell(page, 'Mẫu Đông Á 東亞, KHO A → CẢNG 9').waitFor();
  assert.deepEqual(await page.evaluate(() => [document.activeElement.value, document.activeElement.selectionStart]), ['4', 1]);
  await page.keyboard.type('8');
  await page.keyboard.press('Enter');
  assert.equal(await none.inputValue(), '48');
  assert.equal(await writeButton(page).innerText(), 'Ghi 3 chuyến');
}));

test('đọc lỗi: cả trang có Thử lại, một sổ lỗi không chặn sổ khác; hết chuyến thì nói rõ', () => {
  const world = makeWorld();
  world.fail = url => url.pathname === '/api/v7/dashboard';
  return withPage(async page => {
    await page.getByRole('alert').getByText('Không tải được chuyến chưa giá').waitFor();
    world.fail = url => url.pathname === '/api/v7/ledger' && url.searchParams.get('customer') === '1';
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await ready(page);
    await page.locator('tbody[data-book="1"]', { hasText: 'Chưa đọc được sổ này' }).waitFor();
    world.fail = null;
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await cell(page, ROW.booking).waitFor();
    for (const book of world.books.values()) for (const row of missing(book)) change(book, row, '1000000', null);
    await page.getByRole('button', { name: 'Đọc lại' }).click();
    await page.getByText('Chuyến nào cũng đã có giá.').waitFor();
  }, { world });
});

// 18/12/2026: mở trong khung rộng 800px thì cột Tuyến bị ép mỗi dòng một chữ, ô tích tràn khỏi khung bảng.
test('mọi bề rộng từ 360 đến 1280: ô tích nằm trong khung bảng, tên tuyến không quá hai dòng, không cuộn ngang', () => withPage(async page => {
  await ready(page);
  await page.getByRole('button', { name: '2 chuyến' }).click();
  await tick(page, ROW.booking).check();
  for (const width of [360, 500, 700, 760, 761, 800, 900, 1024, 1160, 1161, 1200, 1265, 1280]) {
    await page.setViewportSize({ width, height: 700 });
    const seen = await page.evaluate(() => {
      const box = document.querySelector('.cg-box').getBoundingClientRect(), cells = [...document.querySelectorAll('.cg-box td, .cg-box th')].filter(node => node.offsetParent);
      const lines = node => { const range = document.createRange(); range.selectNodeContents(node); return range.getClientRects().length; };
      return { tran: cells.filter(node => node.getBoundingClientRect().right > box.right + 1).length,
        dong: Math.max(...cells.filter(node => node.matches('td.cg-route') && node.textContent).map(lines)),
        ngang: document.documentElement.scrollWidth > innerWidth };
    });
    assert.ok(seen.tran === 0 && !seen.ngang && seen.dong <= 2, `${width}: ${JSON.stringify(seen)}`);
  }
}));

test('điện thoại 360 và 390: không cuộn ngang, ô giá và nút ghi đủ lớn để chạm', async () => {
  for (const width of [360, 390]) await withPage(async page => {
    await ready(page);
    await tick(page, ROW.booking).check();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `không cuộn ngang ở ${width}`);
    const small = await page.locator('[data-cell], .cg-pick label, #cg-write').evaluateAll(list => list.filter(node => node.getBoundingClientRect().height < 34).length);
    assert.equal(small, 0);
    assert.ok((await writeButton(page).boundingBox()).x + (await writeButton(page).boundingBox()).width <= width);
  }, { viewport: { width, height: 740 } });
});
