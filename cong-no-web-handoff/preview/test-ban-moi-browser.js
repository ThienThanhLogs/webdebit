const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// BAN-MOI-01 (specs/v7-ban-moi.md): tab mở trước lượt deploy thấy băng "Web vừa có bản mới". Máy chủ giả làm như API thật:
// gắn data-ban vào <html> của trang và header X-Ban-Web vào mọi phản hồi; đổi `state.ban` là giả một lượt deploy đổi giao diện.
// Trang thật Loại phụ phí (có menu, nhịp "ai đang xem"), dữ liệu giả.
function makeServer(state) {
  return http.createServer((request, response) => {
    const route = new URL(request.url, 'http://x').pathname;
    const send = (status, kind, body) => {
      response.writeHead(status, { 'Content-Type': kind, ...(state.header === false ? {} : { 'X-Ban-Web': state.ban }) });
      response.end(body);
    };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    if (route === '/api/v7/admin/fee-types') return out({ fee_types: [], events: [] });
    if (route === '/api/v7/todo-badge') return out({ inbox: { state: 'ready', books: [] }, dashboard: { todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] } }, debt: { customers: [] } });
    if (route.startsWith('/api/v7/presence')) return out({ people: [] });
    if (route.startsWith('/api/')) return out({}, 404);
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    let body = fs.readFileSync(file);
    if (file.endsWith('.html') && state.mark !== false) body = body.toString('utf8').replace('<html lang="vi"', `<html lang="vi" data-ban="${state.ban}"`);
    return send(200, file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript', body);
  });
}

async function withPage(options, fn) {
  const state = { ban: 'aaaaaaaaaaaa', ...options };
  const server = makeServer(state);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1265, height: 560 } })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/loai-phu-phi.html`);
    await page.locator('.app-nav nav a').first().waitFor();
    await fn(page, state);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}

// Một lần gọi máy chủ như trang vẫn gọi (nhịp "ai đang xem" gửi 10 giây một lần; test không chờ nhịp).
const call = page => page.evaluate(() => fetch('/api/v7/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(r => r.status));
const bar = page => page.locator('.ban-moi');

test('Cùng mã: không có băng; deploy đổi giao diện: băng hiện ở góc trái dưới, trong khung 1265×560, không đè menu, nút đủ lớn', () => withPage({}, async (page, state) => {
  assert.equal(await call(page), 200);
  assert.equal(await bar(page).count(), 0);
  state.ban = 'bbbbbbbbbbbb';
  assert.equal(await call(page), 200);
  await bar(page).waitFor();
  assert.equal(await bar(page).getAttribute('role'), 'status');
  assert.equal(await bar(page).locator('.ban-moi-text').innerText(), 'Web vừa có bản mới. Lưu việc đang làm rồi tải lại trang.');
  assert.equal(await bar(page).getByRole('button', { name: 'Tải lại trang' }).isVisible(), true);
  assert.equal(await bar(page).getByRole('button', { name: 'Để sau' }).isVisible(), true);
  // Không lấy tiêu điểm khi hiện: chữ đang gõ ở ô khác không bị cắt.
  assert.equal(await page.evaluate(() => document.activeElement?.closest('.ban-moi') ?? null), null);
  const box = await bar(page).boundingBox();
  const nav = await page.locator('.app-nav').boundingBox();
  assert.ok(box.x >= nav.x + nav.width, `băng đè menu: ${box.x} < ${nav.x + nav.width}`);
  assert.ok(box.y + box.height <= 560 && box.x + box.width <= 1265, JSON.stringify(box));
  for (const name of ['Tải lại trang', 'Để sau']) {
    const button = await bar(page).getByRole('button', { name }).boundingBox();
    assert.ok(button.height >= 40 && button.width >= 40, `${name}: ${button.width}×${button.height}`);
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
}));

test('Để sau: ẩn tới khi có bản mới nữa; Tải lại trang: lấy trang mới, băng không còn', () => withPage({ ban: '111111111111' }, async (page, state) => {
  state.ban = '222222222222';
  await call(page);
  await bar(page).waitFor();
  await bar(page).getByRole('button', { name: 'Để sau' }).click();
  assert.equal(await bar(page).isVisible(), false);
  await call(page);
  assert.equal(await bar(page).isVisible(), false, 'cùng bản mới đó: không hiện lại');
  state.ban = '333333333333';
  await call(page);
  await bar(page).waitFor();
  await Promise.all([page.waitForEvent('load'), bar(page).getByRole('button', { name: 'Tải lại trang' }).click()]);
  assert.equal(await page.locator('html').getAttribute('data-ban'), '333333333333');
  await call(page);
  assert.equal(await bar(page).count(), 0);
}));

test('Trang không có mã (bản thử, máy chủ cũ) hoặc phản hồi không có header: không báo gì', async () => {
  await withPage({ mark: false }, async (page, state) => {
    state.ban = 'cccccccccccc';
    await call(page);
    assert.equal(await bar(page).count(), 0);
  });
  await withPage({}, async (page, state) => {
    state.header = false;
    await call(page);
    assert.equal(await bar(page).count(), 0);
  });
});
