const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// HOI-LOI-DAN-01: hộp "Lời dặn cho bot" trên trang Hỏi đáp, chỉ quản lý. Máy chủ giả phục vụ hoi-dap.html thật và đóng vai API
// (/api/v7/hoi cho trang chạy, /api/v7/admin/hoi-loi-dan như API thật trả). Dữ liệu giả.
const T1 = Date.UTC(2026, 11, 10, 2, 5);   // 09:05 10/12/2026 giờ VN
const T2 = Date.UTC(2026, 11, 11, 7, 30);  // 14:30 11/12/2026 giờ VN

function makeServer(state) {
  return http.createServer((request, response) => {
    const route = new URL(request.url, 'http://x').pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    let raw = '';
    request.on('data', chunk => { raw += chunk; });
    request.on('end', () => {
      if (route === '/api/v7/hoi' && request.method === 'GET') return out({ bat: true });
      if (route === '/api/v7/hoi/cuoc') return out({ cuoc: [] });
      if (route === '/api/v7/admin/hoi-loi-dan') {
        if (state.down) return out({ error: 'LOI_DAN_LOI', message: 'Bot chưa chạy hoặc không trả lời, chưa đọc hay lưu được lời dặn. Bạn thử lại sau ít phút.' }, 503);
        if (request.method === 'GET') { state.reads += 1; return out(state.body); }
        const { chu } = JSON.parse(raw);
        state.posts.push(chu);
        if (state.failSave) return out({ error: 'LOI_DAN_GHI_LOI', message: 'Bot chưa lưu được lời dặn. Bạn bấm Lưu lại.' }, 500);
        const text = chu.trim();
        const { lich_su: past, ...head } = state.body;
        state.body = { chu: text, sua: T2, nguoi: 'Phó', lich_su: head.sua ? [head, ...past] : past, tran: 2000 };
        return out(state.body);
      }
      if (route.startsWith('/api/')) return out({}, 503);
      const file = path.join(__dirname, route === '/' ? 'hoi-dap.html' : route.replace(/^\//, ''));
      if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
      const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
      if (type === 'text/html' && state.role === 'user') {
        return send(200, type, fs.readFileSync(file, 'utf8').replace('<html lang="vi"', '<html lang="vi" data-role="user"'));
      }
      return send(200, type, fs.readFileSync(file));
    });
  });
}

async function withPage(state, fn) {
  const shared = { reads: 0, posts: [], body: { chu: '', sua: null, nguoi: null, lich_su: [], tran: 2000 }, ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const context = await browser.newContext({ viewport: { width: 1265, height: 560 }, timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/hoi-dap.html`);
    await page.waitForFunction(() => !document.getElementById('hdt-cau').disabled);
    await fn(page, shared);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}

test('Lời dặn cho bot: quản lý mở hộp, gõ, Lưu; lần sửa trước hiện kèm người, giờ; Dùng lại chép bản cũ; xóa hết chữ là Bỏ lời dặn', () => withPage({
  body: { chu: 'Xưng em.', sua: T1, nguoi: 'Chủ', lich_su: [], tran: 2000 },
}, async (page, state) => {
  const opener = page.locator('#hdt-ld-mo');
  assert.equal(await opener.isVisible(), true);
  assert.equal(await opener.evaluate(node => Math.round(node.getBoundingClientRect().height)), 40);
  await opener.click();
  const box = page.locator('#hdt-ld-chu');
  await page.waitForFunction(() => !document.getElementById('hdt-ld-chu').disabled);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-ld-chu');
  assert.equal(await box.inputValue(), 'Xưng em.');
  assert.equal(await page.locator('#hdt-ld-sua').textContent(), 'Sửa lần cuối: Chủ, 09:05 10/12/2026');
  assert.equal(await page.locator('#hdt-ld-so').textContent(), '8/2.000 chữ');
  assert.equal(await page.locator('#hdt-ld-cu').isVisible(), false);
  assert.equal(await page.locator('#hdt-ld-luu').isDisabled(), true);   // chưa đổi gì

  await box.fill('Xưng em, trả lời ngắn.');
  await page.click('#hdt-ld-luu');
  await page.waitForSelector('#hdt-ld-bao[data-loai="xong"]');
  assert.equal(await page.locator('#hdt-ld-bao').textContent(), 'Đã lưu. Bot dùng lời dặn này từ câu hỏi sau.');
  assert.deepEqual(state.posts, ['Xưng em, trả lời ngắn.']);
  assert.equal(await page.locator('#hdt-ld-sua').textContent(), 'Sửa lần cuối: Phó, 14:30 11/12/2026');
  assert.equal(await page.locator('#hdt-ld-cu-ten').textContent(), 'Các lần sửa trước (1)');
  await page.click('#hdt-ld-cu-ten');
  assert.equal(await page.locator('#hdt-ld-cu-ds li .hdt-ld-ban-dau span').textContent(), 'Chủ · 09:05 10/12/2026');
  await page.click('#hdt-ld-cu-ds .hdt-ld-dung');
  assert.equal(await box.inputValue(), 'Xưng em.');
  assert.equal(await page.locator('#hdt-ld-luu').isDisabled(), false);

  await box.fill('');
  assert.equal(await page.locator('#hdt-ld-luu').textContent(), 'Bỏ lời dặn');
  await page.click('#hdt-ld-luu');
  await page.waitForFunction(() => document.getElementById('hdt-ld-bao').textContent.startsWith('Đã bỏ lời dặn'));
  assert.deepEqual(state.posts, ['Xưng em, trả lời ngắn.', '']);
  assert.equal(await page.locator('#hdt-ld-cu-ten').textContent(), 'Các lần sửa trước (2)');
  const fits = await page.locator('#hdt-ld').evaluate(node => {
    const box = node.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= window.innerHeight && box.left >= 0 && box.right <= window.innerWidth;
  });
  assert.equal(fits, true);

  await page.click('.hdt-ld-thoi');
  assert.equal(await page.locator('#hdt-ld').isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-ld-mo');
}));

test('Lời dặn cho bot: Esc còn chữ chưa lưu thì không đóng mà nhắc; mở lại đọc lại từ máy chủ', () => withPage({}, async (page, state) => {
  await page.click('#hdt-ld-mo');
  await page.waitForFunction(() => !document.getElementById('hdt-ld-chu').disabled);
  assert.equal(await page.locator('#hdt-ld-sua').textContent(), 'Chưa có lời dặn.');
  assert.equal(await page.locator('#hdt-ld-luu').textContent(), 'Lưu lời dặn');
  await page.fill('#hdt-ld-chu', 'Chưa lưu');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#hdt-ld').isVisible(), true);
  assert.match(await page.locator('#hdt-ld-bao').textContent(), /chưa lưu/);
  await page.click('.hdt-ld-x');
  assert.equal(await page.locator('#hdt-ld').isVisible(), false);
  await page.click('#hdt-ld-mo');
  await page.waitForFunction(() => !document.getElementById('hdt-ld-chu').disabled);
  assert.equal(await page.inputValue('#hdt-ld-chu'), '');
  assert.equal(state.reads, 2);
  await page.keyboard.press('Escape');   // không có chữ chưa lưu: Esc đóng
  assert.equal(await page.locator('#hdt-ld').isVisible(), false);
}));

test('Lời dặn cho bot: bot tắt thì báo lỗi, ô khóa, không lưu được; lưu hỏng thì giữ chữ và báo', async () => {
  await withPage({ down: true }, async page => {
    await page.click('#hdt-ld-mo');
    await page.waitForSelector('#hdt-ld-bao[data-loai="loi"]');
    assert.match(await page.locator('#hdt-ld-bao').textContent(), /Bot chưa chạy/);
    assert.equal(await page.locator('#hdt-ld-chu').isDisabled(), true);
    assert.equal(await page.locator('#hdt-ld-luu').isDisabled(), true);
  });
  await withPage({ failSave: true }, async (page, state) => {
    await page.click('#hdt-ld-mo');
    await page.waitForFunction(() => !document.getElementById('hdt-ld-chu').disabled);
    await page.fill('#hdt-ld-chu', 'Xưng em.');
    await page.click('#hdt-ld-luu');
    await page.waitForSelector('#hdt-ld-bao[data-loai="loi"]');
    assert.equal(await page.locator('#hdt-ld-bao').textContent(), 'Bot chưa lưu được lời dặn. Bạn bấm Lưu lại.');
    assert.equal(await page.inputValue('#hdt-ld-chu'), 'Xưng em.');
    assert.equal(await page.locator('#hdt-ld-luu').isDisabled(), false);
    assert.deepEqual(state.posts, ['Xưng em.']);
  });
});

test('Lời dặn cho bot: người dùng không có nút; thanh thu hẹp thì nút chỉ còn biểu tượng', async () => {
  await withPage({ role: 'user' }, async (page, state) => {
    assert.equal(await page.locator('#hdt-ld-mo').isVisible(), false);
    assert.equal(state.reads, 0);
  });
  await withPage({}, async page => {
    await page.click('#hdt-ls-thu');
    await page.waitForFunction(() => document.getElementById('hoi-dap-trang').dataset.ls === 'thu');
    const box = await page.locator('#hdt-ld-mo').boundingBox();
    assert.ok(box.width <= 40 && box.height === 40, JSON.stringify(box));
    assert.equal(await page.locator('.hdt-ls-ld-chu').evaluate(node => node.getBoundingClientRect().width <= 1), true);
  });
});
