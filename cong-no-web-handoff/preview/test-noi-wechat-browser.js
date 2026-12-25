const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// WECHAT-BOT-01 mục 8 và 10: trang Bot WeChat dẫn từng bước. Dữ liệu giả; máy chủ giả giữ trạng thái như bộ não (tools/zalo_bot/noi_wechat.py).
const LINK = { luc: 1_796_000_000_000, co_dinh: false, tt: 'online', het_phien: false, tin_cuoi: null };
const CODE = 'https://x.example/q?ma=0123456789abcdef';
const ERRORS = { down: [503, { error: 'BOT_WECHAT_TAT', message: 'Bot WeChat chưa chạy hoặc không trả lời. Bạn thử lại sau ít phút.' }] };

function makeServer(state) {
  return http.createServer((request, response) => {
    const route = new URL(request.url, 'http://x').pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    const answer = body => {
      if (route === '/api/v7/noi-wechat') {
        if (state.down) return out(ERRORS.down[1], ERRORS.down[0]);
        state.reads += 1;
        if (body) state.posts.push(body);
        if (body?.viec === 'bat_dau') state.mine.phien = { tt: 'cho_ma', ma: null, loi: null };
        if (body?.viec === 'thoi') state.mine.phien = null;
        if (body?.viec === 'go') state.mine.noi = null;
        return out(state.mine);
      }
      if (route === '/api/v7/admin/noi-wechat') state.adminReads += 1;   // ai được dùng là việc của trang Người dùng
      if (route === '/api/v7/customers') return out({ customers: [] });
      if (route.startsWith('/api/')) return out({}, 404);
      const file = path.join(__dirname, route.replace(/^\//, ''));
      if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
      const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
      const text = fs.readFileSync(file, 'utf8');
      return send(200, type, state.staff && type === 'text/html' ? text.replace('<html lang="vi"', '<html lang="vi" data-role="user"') : text);
    };
    if (request.method !== 'POST') return answer(null);
    let raw = '';
    request.on('data', chunk => { raw += chunk; });
    request.on('end', () => answer(JSON.parse(raw)));
    return undefined;
  });
}

async function withPage(options, fn, viewport = { width: 1265, height: 560 }) {
  const state = { posts: [], reads: 0, adminReads: 0, ...options,
    mine: { duoc: true, kenh: true, noi: null, phien: null, ...options.mine } };
  const server = makeServer(state);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [], outside = [];
    page.on('pageerror', error => errors.push(error.message));
    const base = `http://127.0.0.1:${server.address().port}`;
    page.on('request', request => { if (!request.url().startsWith(base)) outside.push(request.url()); });
    await page.goto(`${base}/noi-wechat.html`);
    await fn(page, state, { base, context });
    assert.deepEqual([errors, outside], [[], []]);
  } finally {
    await browser.close();
    server.close();
  }
}
const button = (page, name) => page.locator('#mine').getByRole('button', { name, exact: true });
const lead = (page, text) => page.locator('#mine .nwx-lead', { hasText: text }).waitFor();
const step = page => page.locator('.nwx-bar [aria-current="step"]').innerText();
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const fits = page => page.evaluate(() => document.documentElement.scrollHeight <= document.documentElement.clientHeight);
const shot = (page, name) => (process.env.SHOTS_DIR ? page.screenshot({ path: path.join(process.env.SHOTS_DIR, `noi-wechat-${name}.png`) }) : undefined);

test('Bot WeChat: quét mã, xác nhận, nhắn thử, mỗi lúc một bước và vừa khung 560; mã vẽ tại chỗ, không gọi ra ngoài', () => withPage({}, async (page, state) => {
  await button(page, 'Bắt đầu').waitFor();
  assert.deepEqual([await step(page), await page.locator('#mine button').count(), await fits(page)], ['Quét mã', 1, true]);
  assert.equal(await page.locator('.nwx-dt').isVisible(), false);       // câu dành cho điện thoại
  await button(page, 'Bắt đầu').click();
  await page.locator('#mine', { hasText: 'Đang lấy mã' }).waitFor();
  const box = await page.locator('.nwx-qr').boundingBox();
  state.mine.phien = { tt: 'cho_quet', ma: CODE, loi: null };
  const code = page.getByRole('img', { name: 'Mã QR để quét bằng WeChat' });
  await code.waitFor();
  assert.deepEqual(await page.locator('.nwx-qr').boundingBox(), box);   // ô mã không nhảy
  await lead(page, 'Quét mã bằng WeChat của bạn');                      // bot trả lời theo quyền của login đang mở trang
  assert.deepEqual([await step(page), await fits(page)], ['Quét mã', true]);
  const drawn = await code.locator('path').getAttribute('d');
  assert.equal(drawn, await page.evaluate(text => globalThis.QrWeb.path(globalThis.QrWeb.matrix(text)), CODE));
  await shot(page, 'quet');
  state.mine.phien = { tt: 'cho_quet', ma: `${CODE}2`, loi: null };     // mã hết hạn: trang tự đổi
  await page.waitForFunction(old => document.querySelector('.nwx-qr path').getAttribute('d') !== old, drawn);
  state.mine.phien = { tt: 'da_quet', ma: null, loi: null };
  await lead(page, 'Bấm xác nhận trên điện thoại');
  assert.deepEqual([await step(page), await code.count()], ['Xác nhận', 0]);
  assert.match(await page.locator('#say').textContent(), /Đã quét/);
  await shot(page, 'da-quet');
  Object.assign(state.mine, { phien: null, noi: { ...LINK } });
  await lead(page, 'Nhắn thử một câu');
  assert.deepEqual([await step(page), await page.locator('.nwx-bar .xong').count()], ['Nhắn thử', 2]);
  assert.match(await page.locator('#mine').innerText(), /Mở cuộc chat với bot trong WeChat và nhắn:\s*Khách nào đang nợ nhiều nhất\?/);
  assert.match(await page.locator('#say').textContent(), /Còn một bước/);
  await shot(page, 'nhan-thu');
  await page.reload();                                                  // tải lại vẫn ở bước nhắn thử, vẫn tự biết khi bot nhận câu đầu
  await lead(page, 'Nhắn thử một câu');
  state.mine.noi.tin_cuoi = LINK.luc + 60_000;
  await page.locator('.nwx-lead', { hasText: 'Đã nối WeChat' }).waitFor({ timeout: 15_000 });
  assert.deepEqual([await page.locator('.nwx-bar').count(), await page.locator('.nwx-chat li').count(), await fits(page)], [0, 3, true]);
  assert.match(await page.locator('#mine').innerText(), /Tin gần nhất/);
  await shot(page, 'da-noi');
  const reads = state.reads;                                            // xong hết bước thì thôi hỏi
  await page.waitForTimeout(5500);
  assert.deepEqual([state.reads, state.adminReads], [reads, 0]);
  assert.deepEqual(state.posts, [{ viec: 'bat_dau' }]);
}));

test('Bot WeChat: có mục WeChat trên menu, đang sáng, cho cả quản lý lẫn người dùng; menu lọt khung 560 (mục 9)', async () => {
  for (const staff of [false, true]) {
    await withPage({ staff }, async page => {
      const here = page.locator('.app-nav nav a.active');
      assert.deepEqual([await here.innerText(), await here.getAttribute('href'), await here.getAttribute('title')], ['WeChat', '/noi-wechat.html', 'Bot WeChat']);
      assert.equal(await page.locator('.app-nav a[href="/hoi-dap.html"]').count(), 0);
      const last = await page.locator('.app-nav nav a').last().boundingBox();
      assert.ok(last.y + last.height <= 560, `mục cuối trong khung: ${JSON.stringify(last)}`);
    });
  }
});

test('Bot WeChat: Thôi bỏ lượt quét; lượt hỏng nói rõ vì sao và còn nút lấy mã mới', () => withPage({}, async (page, state) => {
  await button(page, 'Bắt đầu').click();
  await button(page, 'Thôi').click();
  await button(page, 'Bắt đầu').waitFor();
  assert.deepEqual(state.posts, [{ viec: 'bat_dau' }, { viec: 'thoi' }]);
  for (const [loi, words] of [['het_gio', 'Mã đã hết hạn'], ['nick_khac', 'đang nối với tài khoản của người khác']]) {
    await button(page, 'Bắt đầu').click();
    await page.locator('#mine', { hasText: 'Đang lấy mã' }).waitFor();   // lệnh bat_dau đã tới máy chủ, không ghi đè trạng thái đặt dưới đây
    state.mine.phien = { tt: 'loi', ma: null, loi };
    await page.locator('#mine [role="alert"]', { hasText: words }).waitFor();
    assert.ok(await button(page, 'Bắt đầu').isVisible());
  }
  await shot(page, 'loi');
}));

test('Bot WeChat: gỡ phải hỏi lại; hết phiên thì có nút Nối lại; người cấu hình sẵn không có nút Gỡ', () => withPage({ mine: { noi: { ...LINK, tin_cuoi: LINK.luc } } }, async (page, state) => {
  await button(page, 'Gỡ').click();
  await page.locator('#mine', { hasText: 'Gỡ WeChat này?' }).waitFor();
  await button(page, 'Thôi').click();
  assert.deepEqual(state.posts, []);
  await button(page, 'Gỡ').click();
  await button(page, 'Gỡ').click();
  await button(page, 'Bắt đầu').waitFor();
  assert.deepEqual(state.posts, [{ viec: 'go' }]);
  state.mine.noi = { ...LINK, tt: 'login_required', het_phien: true };
  await page.reload();
  await lead(page, 'WeChat đã ngắt bot này');
  assert.equal(await page.locator('.nwx-bar').count(), 0);
  await shot(page, 'het-phien');
  assert.ok(await button(page, 'Nối lại').isVisible());
  state.mine.noi = { ...LINK, luc: null, co_dinh: true, tt: 'offline' };
  await page.reload();
  await lead(page, 'Bot đang mất kết nối');
  assert.equal(await button(page, 'Gỡ').count(), 0);
}));

test('Bot WeChat: chưa được bật thì nhân viên được chỉ nhờ quản lý, quản lý có lối sang trang Người dùng', async () => {
  await withPage({ staff: true, mine: { duoc: false } }, async page => {
    await lead(page, 'Bạn chưa được bật bot WeChat');
    assert.match(await page.locator('#mine').innerText(), /Nhờ quản lý bật tên bạn/);
    assert.equal(await page.locator('#mine button, #mine a').count(), 0);
    await shot(page, 'chua-bat');
  });
  await withPage({ mine: { duoc: false } }, async (page, state) => {
    await lead(page, 'Bạn chưa được bật bot WeChat');
    assert.equal(await page.getByRole('link', { name: 'Mở trang Người dùng' }).getAttribute('href'), '/nguoi-dung.html');
    assert.deepEqual([state.adminReads, await page.getByRole('switch').count()], [0, 0]);   // danh sách ai được dùng không còn ở đây
  });
});

test('Bot WeChat: bot không chạy thì báo và Thử lại được; điện thoại không cuộn ngang', () => withPage({ down: true }, async (page, state) => {
  await page.locator('#error', { hasText: 'Bot WeChat chưa chạy' }).waitFor();
  state.down = false;
  await page.locator('#retry').click();
  await button(page, 'Bắt đầu').waitFor();
  assert.equal(await page.locator('#error').isVisible(), false);
  state.mine.kenh = false;
  await page.reload();
  await lead(page, 'Chưa nối được lúc này');
  state.mine.kenh = true;
  await button(page, 'Thử lại').click();
  await page.locator('.nwx-dt', { hasText: 'mở trang này trên máy tính' }).waitFor();
  await button(page, 'Bắt đầu').click();
  await page.locator('#mine', { hasText: 'Đang lấy mã' }).waitFor();
  state.mine.phien = { tt: 'cho_quet', ma: CODE, loi: null };
  await page.getByRole('img', { name: 'Mã QR để quét bằng WeChat' }).waitFor();
  assert.ok(await noSideScroll(page));
  await shot(page, 'dien-thoai');
}, { width: 390, height: 800 }));
