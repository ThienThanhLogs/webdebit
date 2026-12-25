const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// WECHAT-BOT-01 mục 8: trang Nối WeChat. Dữ liệu giả; máy chủ giả giữ trạng thái như bộ não (tools/zalo_bot/noi_wechat.py).
const BOSS = 'boss@example.test', LAN = 'lan@example.test';
const LINK = { luc: 1_796_000_000_000, co_dinh: false, tt: 'online', het_phien: false, tin_cuoi: null };
const CODE = 'https://x.example/q?ma=0123456789abcdef';
const ERRORS = { down: [503, { error: 'BOT_WECHAT_TAT', message: 'Bot WeChat chưa chạy hoặc không trả lời. Bạn thử lại sau ít phút.' }] };

function person(login, extra = {}) {
  return { login, ten: null, vai_tro: 'user', me: login === BOSS, vao_web: true, duoc: false, co_dinh: false, boi: null, luc: null, noi: null, ...extra };
}

function makeServer(state) {
  return http.createServer((request, response) => {
    const route = new URL(request.url, 'http://x').pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    const people = () => ({ nguoi: state.people, kenh: true, tien_nano_usd: 120_000_000, tran_nano_usd: 1_000_000_000 });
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
      if (route === '/api/v7/admin/noi-wechat') {
        state.adminReads += 1;
        if (body) {
          state.posts.push(body);
          const row = state.people.find(item => item.login === body.ai);
          Object.assign(row, body.bat ? { duoc: true } : { duoc: false, noi: null });
          if (body.ai === BOSS) state.mine.duoc = body.bat;
        }
        return out(people());
      }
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
  const state = { posts: [], reads: 0, adminReads: 0, people: [person(BOSS, { duoc: true }), person(LAN, { ten: 'Lan' })], ...options,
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
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const shot = (page, name) => (process.env.SHOTS_DIR ? page.screenshot({ path: path.join(process.env.SHOTS_DIR, `noi-wechat-${name}.png`) }) : undefined);

test('Nối WeChat: bấm Nối, quét, xác nhận, rồi được nhắc nhắn câu đầu; mã vẽ tại chỗ, không gọi ra ngoài', () => withPage({}, async (page, state) => {
  await button(page, 'Nối WeChat').waitFor();
  assert.equal(await page.locator('.nwx-dt').isVisible(), false);       // câu dành cho điện thoại
  await button(page, 'Nối WeChat').click();
  await page.locator('#mine', { hasText: 'Đang lấy mã' }).waitFor();
  const box = await page.locator('.nwx-qr').boundingBox();
  state.mine.phien = { tt: 'cho_quet', ma: CODE, loi: null };
  const code = page.getByRole('img', { name: 'Mã QR để quét bằng WeChat' });
  await code.waitFor();
  assert.deepEqual(await page.locator('.nwx-qr').boundingBox(), box);   // ô mã không nhảy
  assert.ok(box.y + box.height <= 560, `ô mã lọt khỏi khung nhìn: ${JSON.stringify(box)}`);
  const drawn = await code.locator('path').getAttribute('d');
  assert.equal(drawn, await page.evaluate(text => globalThis.QrWeb.path(globalThis.QrWeb.matrix(text)), CODE));
  await shot(page, 'quet');
  state.mine.phien = { tt: 'cho_quet', ma: `${CODE}2`, loi: null };     // mã hết hạn: trang tự đổi
  await page.waitForFunction(old => document.querySelector('.nwx-qr path').getAttribute('d') !== old, drawn);
  state.mine.phien = { tt: 'da_quet', ma: null, loi: null };
  await lead(page, 'Bấm xác nhận trên điện thoại');
  assert.equal(await code.count(), 0);
  assert.match(await page.locator('#say').textContent(), /Đã quét/);
  await shot(page, 'da-quet');
  const before = state.adminReads;
  Object.assign(state.mine, { phien: null, noi: { ...LINK } });
  await lead(page, 'Đã nối');
  assert.match(await page.locator('#mine').innerText(), /Còn một bước: mở cuộc chat với bot trong WeChat và nhắn câu đầu tiên/);
  assert.equal(await page.locator('.nwx-samples li').count(), 3);
  await shot(page, 'da-noi');
  state.mine.noi.tin_cuoi = LINK.luc + 60_000;                          // bot nhận câu đầu: trang tự biết, rồi thôi hỏi
  await page.locator('#mine', { hasText: 'tin gần nhất' }).waitFor({ timeout: 15_000 });
  assert.doesNotMatch(await page.locator('#mine').innerText(), /Còn một bước/);
  assert.ok(state.adminReads > before);                                 // bảng Ai được dùng cũng đọc lại
  const reads = state.reads;
  await page.waitForTimeout(2500);
  assert.equal(state.reads, reads);
  assert.deepEqual(state.posts, [{ viec: 'bat_dau' }]);
}));

test('Nối WeChat: có mục WeChat trên menu, đang sáng, cho cả quản lý lẫn người dùng; menu lọt khung 560 (mục 9)', async () => {
  for (const staff of [false, true]) {
    await withPage({ staff }, async page => {
      const here = page.locator('.app-nav nav a.active');
      assert.deepEqual([await here.innerText(), await here.getAttribute('href'), await here.getAttribute('title')], ['WeChat', '/noi-wechat.html', 'Nối WeChat']);
      assert.equal(await page.locator('.app-nav a[href="/hoi-dap.html"]').count(), 0);
      const last = await page.locator('.app-nav nav a').last().boundingBox();
      assert.ok(last.y + last.height <= 560, `mục cuối trong khung: ${JSON.stringify(last)}`);
    });
  }
});

test('Nối WeChat: Thôi bỏ lượt quét; lượt hỏng nói rõ vì sao và còn nút lấy mã mới', () => withPage({}, async (page, state) => {
  await button(page, 'Nối WeChat').click();
  await button(page, 'Thôi').click();
  await button(page, 'Nối WeChat').waitFor();
  assert.deepEqual(state.posts, [{ viec: 'bat_dau' }, { viec: 'thoi' }]);
  for (const [loi, words] of [['het_gio', 'Mã đã hết hạn'], ['nick_khac', 'đang nối với tài khoản của người khác']]) {
    await button(page, 'Nối WeChat').click();
    await page.locator('#mine', { hasText: 'Đang lấy mã' }).waitFor();   // lệnh bat_dau đã tới máy chủ, không ghi đè trạng thái đặt dưới đây
    state.mine.phien = { tt: 'loi', ma: null, loi };
    await page.locator('#mine [role="alert"]', { hasText: words }).waitFor();
    assert.ok(await button(page, 'Nối WeChat').isVisible());
  }
  await shot(page, 'loi');
}));

test('Nối WeChat: gỡ phải hỏi lại; hết phiên thì có nút Nối lại; người cấu hình sẵn không có nút Gỡ', () => withPage({ mine: { noi: { ...LINK, tin_cuoi: LINK.luc } } }, async (page, state) => {
  await button(page, 'Gỡ').click();
  await page.locator('#mine', { hasText: 'Gỡ WeChat này?' }).waitFor();
  await button(page, 'Thôi').click();
  assert.deepEqual(state.posts, []);
  await button(page, 'Gỡ').click();
  await button(page, 'Gỡ').click();
  await button(page, 'Nối WeChat').waitFor();
  assert.deepEqual(state.posts, [{ viec: 'go' }]);
  state.mine.noi = { ...LINK, tt: 'login_required', het_phien: true };
  await page.reload();
  await lead(page, 'WeChat đã ngắt bot này');
  await shot(page, 'het-phien');
  assert.ok(await button(page, 'Nối lại').isVisible());
  state.mine.noi = { ...LINK, luc: null, co_dinh: true, tt: 'offline' };
  await page.reload();
  await lead(page, 'Bot đang mất kết nối');
  assert.equal(await button(page, 'Gỡ').count(), 0);
}));

test('Nối WeChat: nhân viên chỉ thấy phần của mình; chưa được bật thì chỉ dẫn nhờ quản lý', () => withPage({ staff: true, mine: { duoc: false } }, async (page, state) => {
  await lead(page, 'Bạn chưa được bật bot WeChat');
  assert.match(await page.locator('#mine').innerText(), /Nhờ quản lý/);
  assert.deepEqual([await page.locator('#mine button').count(), await page.locator('#people-card').isVisible(), state.adminReads], [0, false, 0]);
  await shot(page, 'chua-bat');
}));

test('Nối WeChat: quản lý bật bằng một gạt, tắt người đang nối phải hỏi lại, dùng được bằng bàn phím', () => withPage({
  people: [person(BOSS, { duoc: true }), person(LAN, { ten: 'Lan', duoc: true, noi: { ...LINK } }), person('hoa@example.test'),
    person('chu@example.test', { duoc: true, co_dinh: true, noi: { ...LINK, co_dinh: true } }),
    person('cu@example.test', { vao_web: false, duoc: true, vai_tro: null })],
}, async (page, state) => {
  const toggle = name => page.getByRole('switch', { name: `${name} được dùng bot WeChat` });
  await toggle('hoa').waitFor();
  assert.equal(await page.locator('#people-count').innerText(), '4 người bật · 2 đã nối');
  assert.match(await page.locator('#people').innerText(), /cu@example\.test · không còn vào được web/);
  assert.equal(await toggle('chu').count(), 0);                         // người trong cấu hình máy chủ: chữ Cố định, không có gạt
  assert.match(await page.locator('#people-foot').innerText(), /0,12 USD.*1 USD/);
  await toggle('hoa').focus();
  await page.keyboard.press('Space');
  await page.locator('#people [role="switch"][aria-checked="true"][data-ai="hoa@example.test"]').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.dataset.ai), 'hoa@example.test');   // vẽ lại không mất chỗ đứng
  await toggle('hoa').click();                                          // chưa nối: tắt luôn, không hỏi
  await page.locator('#people [role="switch"][aria-checked="false"][data-ai="hoa@example.test"]').waitFor();
  await toggle('Lan').focus();
  await page.keyboard.press('Enter');
  await page.locator('#people .hoi', { hasText: 'Tắt Lan?' }).waitFor();
  await shot(page, 'tat-nguoi');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Thôi');   // Enter hai lần không tắt nhầm
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#people .hoi').count(), 0);
  await toggle('Lan').click();
  await page.locator('#people .hoi').getByRole('button', { name: 'Tắt' }).click();
  await page.locator('#people [role="switch"][aria-checked="false"][data-ai="lan@example.test"]').waitFor();
  assert.deepEqual(state.posts, [{ ai: 'hoa@example.test', bat: true }, { ai: 'hoa@example.test', bat: false }, { ai: LAN, bat: false }]);
  assert.ok(await noSideScroll(page));
}));

test('Nối WeChat: quản lý tự bật cho mình thì thẻ trên đổi theo; chép được link trang', () => withPage({ mine: { duoc: false }, people: [person(BOSS)] }, async (page, state, { base, context }) => {
  await lead(page, 'Bạn chưa được bật bot WeChat');
  await page.getByRole('switch', { name: 'boss được dùng bot WeChat' }).click();
  await button(page, 'Nối WeChat').waitFor();
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  await page.getByRole('button', { name: 'Chép link trang này' }).click();
  await page.getByRole('button', { name: 'Đã chép link' }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${base}/noi-wechat.html`);
}));

test('Nối WeChat: bot không chạy thì báo và Thử lại được; điện thoại không cuộn ngang', () => withPage({ down: true }, async (page, state) => {
  await page.locator('#error', { hasText: 'Bot WeChat chưa chạy' }).waitFor();
  state.down = false;
  await page.locator('#retry').click();
  await button(page, 'Nối WeChat').waitFor();
  assert.equal(await page.locator('#error').isVisible(), false);
  state.mine.kenh = false;
  await page.reload();
  await lead(page, 'Chưa nối được lúc này');
  state.mine.kenh = true;
  await button(page, 'Thử lại').click();
  await page.locator('.nwx-dt', { hasText: 'mở trang này trên máy tính' }).waitFor();
  await button(page, 'Nối WeChat').click();
  await page.locator('#mine', { hasText: 'Đang lấy mã' }).waitFor();
  state.mine.phien = { tt: 'cho_quet', ma: CODE, loi: null };
  await page.getByRole('img', { name: 'Mã QR để quét bằng WeChat' }).waitFor();
  assert.ok(await noSideScroll(page));
  await shot(page, 'dien-thoai');
}, { width: 390, height: 800 }));
