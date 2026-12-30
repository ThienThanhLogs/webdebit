const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// QUYEN-02: trang Người dùng và dải thẻ Quản trị. Dữ liệu giả, máy chủ giả giữ trạng thái như v7_access (version, lịch sử).
const BOSS = 'boss@example.test';
const at = '2026-11-20T10:35:00+07:00';
const NOBODY = { duoc: false, co_dinh: false, boi: null, luc: null, noi: null };
function fresh(extra = {}) {
  return {
    configured: true, broken: false, version: 2,
    users: [
      { login: BOSS, name: null, role: 'admin', fixed: true, added_by: null, added_at: null, last_seen: '2026-12-03T14:29:50+07:00', online: true },
      { login: 'lan.ketoan@example.test', name: 'Lan', role: 'user', fixed: false, added_by: BOSS, added_at: at, last_seen: '2026-12-02T17:13:00+07:00', online: false },
      { login: 'mot-login-rat-dai-cua-nhan-vien-moi-vao-lam@example-company-domain.test', name: null, role: 'user', fixed: false, added_by: BOSS, added_at: at, last_seen: null, online: false },
    ],
    seen_since: '2026-11-23',
    denied: [{ login: 'la@example.test', count: 3, last_at: at }],
    history: [{ at, actor: BOSS, action: 'add', login: 'lan.ketoan@example.test', before: null, after: { role: 'user', name: 'Lan' } }],
    ...extra,
  };
}

function makeServer(state) {
  return http.createServer((request, response) => {
    const url = new URL(request.url, 'http://x'), route = url.pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    if (route === '/api/v7/admin/users' && request.method === 'GET') {
      if (state.readFails) return out({ error: 'X', message: 'Máy chủ bận.' }, 503);
      const { users, ...rest } = state.data;
      const body = { ...rest, users: users.map(user => ({ ...user, me: user.login === BOSS })) };
      // Lượt đọc lại sau khi ghi chậm như máy CI bận: câu báo "Đã …" chỉ được hiện khi bảng đã vẽ lại.
      if (state.slowReload && state.posts.length) { setTimeout(() => out(body), 300); return undefined; }
      return out(body);
    }
    if (route === '/api/v7/admin/users' && request.method === 'POST') {
      let raw = '';
      request.on('data', chunk => { raw += chunk; });
      request.on('end', () => {
        const body = JSON.parse(raw);
        state.posts.push(body);
        const data = state.data;
        if (state.stale) { state.stale = false; data.version += 1; return out({ error: 'STALE', message: 'Danh sách vừa được người khác đổi. Trang đã đọc lại, xem rồi làm lại.' }, 409); }
        if (body.version !== data.version) return out({ error: 'STALE', message: 'lệch' }, 409);
        const user = data.users.find(item => item.login === body.login);
        const before = user ? { role: user.role, name: user.name } : null;
        if (body.action === 'add') {
          if (user) return out({ error: 'EXISTS', message: 'Login này đã có trong danh sách.' }, 409);
          data.users.push({ login: body.login, name: body.name ?? null, role: body.role, fixed: false, added_by: BOSS, added_at: at });
          data.denied = data.denied.filter(row => row.login !== body.login);
        } else if (body.action === 'remove') data.users = data.users.filter(item => item !== user);
        else if (body.action === 'role') user.role = body.role;
        else user.name = body.name;
        const now = data.users.find(item => item.login === body.login);
        data.history.unshift({ at, actor: BOSS, action: body.action, login: body.login, before, after: now ? { role: now.role, name: now.name } : null });
        data.version += 1;
        return out({ ok: true, version: data.version, changed: true });
      });
      return undefined;
    }
    if (route === '/api/v7/admin/noi-wechat' && state.wechat) {
      const list = () => ({ nguoi: [...state.data.users.map(user => ({ login: user.login, vao_web: true, ...NOBODY, ...state.wechat[user.login] })),
        ...Object.keys(state.wechat).filter(login => !state.data.users.some(user => user.login === login)).map(login => ({ login, vao_web: false, ...NOBODY, ...state.wechat[login] }))],
      kenh: true, tien_nano_usd: 120_000_000, tran_nano_usd: 1_000_000_000 });
      if (request.method === 'GET') return out(list());
      let raw = '';
      request.on('data', chunk => { raw += chunk; });
      request.on('end', () => {
        const body = JSON.parse(raw);
        state.posts.push(body);
        if (state.wechatFails) return out({ error: 'BOT_WECHAT_TAT', message: 'Bot WeChat chưa chạy hoặc không trả lời.' }, 503);
        if (body.bat) state.wechat[body.ai] = { duoc: true, boi: BOSS, luc: Date.parse(at) }; else delete state.wechat[body.ai];
        return out(list());
      });
      return undefined;
    }
    if (route === '/api/v7/customers') return out({ customers: [] });
    if (route === '/api/v7/inbox') return out({ state: 'ready', books: [{ customer_id: 7, trips_new: 2 }] });
    if (route === '/api/v7/dashboard') return out({ todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] } });
    if (route === '/api/v7/dashboard/debt') return out({ customers: [] });
    if (route === '/api/v7/todo-badge') return out({ inbox: { state: 'ready', books: [{ customer_id: 7, trips_new: 2 }] },
      dashboard: { todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] } }, debt: { customers: [] } });
    if (route.startsWith('/api/v7/presence')) return out({ people: [] });
    if (route.startsWith('/api/')) return out({}, 404);
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    return send(200, type, fs.readFileSync(file));
  });
}

async function withPage(options, fn, viewport = { width: 1265, height: 560 }) {
  const state = { posts: [], ...options, data: fresh(options.data) };
  const server = makeServer(state);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport })).newPage();
    // LAN-VAO-01: chữ "Hôm nay/Hôm qua" theo ngày của trình duyệt; test có `now` thì đặt giờ cố định.
    if (options.now) await page.clock.setFixedTime(new Date(options.now));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}${options.page ?? '/nguoi-dung.html'}`);
    await fn(page, state, base, page.context());
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
const rowOf = (page, login) => page.locator(`#users .nd-row[data-login="${login}"]`);
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const openMenu = (page, name) => page.getByRole('button', { name: `Thao tác với ${name}` }).click();
const NOW = '2026-12-03T14:30:00+07:00';
// Chữ của ô Lần vào gần nhất, không kể nhãn "Vào lần cuối:" (nhãn chỉ để đọc khi không có dòng tiêu đề cột).
const seenOf = row => row.locator('.nd-seen').evaluate(node => node.lastChild.textContent);

test('Người dùng: menu tám mục có Quản trị sáng, dải thẻ mười thẻ, dòng cố định và dòng của mình không đổi được', () => withPage({}, async page => {
  await page.locator('#users .nd-row').first().waitFor();
  const menu = (await page.locator('.app-nav nav a').allInnerTexts()).map(text => text.split('\n')[0]);
  assert.deepEqual(menu, ['Tổng quan', 'Nợ tháng', 'Sổ khách', 'Bảng thu', 'Đối chiếu', 'Doanh thu', 'Lịch sử', 'WeChat', 'Quản trị']);
  assert.equal((await page.locator('.app-nav nav a.active').innerText()).split('\n')[0], 'Quản trị');
  assert.equal(await page.locator('.app-nav nav a.active').getAttribute('href'), '/viec-can-lam.html');
  const tabs = page.locator('nav.admin-tabs a');
  assert.deepEqual((await tabs.allInnerTexts()).map(text => text.replace(/\d+$/, '').trim()), ['Việc cần làm', 'Máy chạy', 'Đội xe', 'Thông tin cty', 'Thu chi', 'Theo dõi việc', 'Người dùng', 'Khách', 'Loại phụ phí', 'Bot Zalo']);
  assert.equal(await page.locator('nav.admin-tabs a.active').innerText(), 'Người dùng');
  // Dải thẻ nằm ngay trên thanh đầu trang, không đè.
  const strip = await page.locator('nav.admin-tabs').boundingBox(), head = await page.locator('.page-head.topbar').boundingBox();
  assert.ok(strip.height <= 41 && head.y >= strip.y + strip.height - 1, `dải ${JSON.stringify(strip)} đầu trang ${JSON.stringify(head)}`);
  const boss = rowOf(page, BOSS);
  assert.match(await boss.innerText(), /boss\s*Bạn[\s\S]*Quản lý/);
  assert.equal(await boss.locator('button, select').count(), 0);
  const lan = rowOf(page, 'lan.ketoan@example.test');
  assert.match(await lan.locator('.nd-who').innerText(), /^L\s+Lan\s+lan\.ketoan@example\.test$/);
  assert.equal(await lan.locator('select').inputValue(), 'user');
  assert.equal(await page.locator('#user-count').innerText(), '3 người · 1 quản lý');
  // Lịch sử là câu ngắn: chính mình ghi "Bạn", login còn trong danh sách hiện tên gọi.
  assert.match(await page.locator('#history').innerText(), /Bạn cho Lan vào làm Nhân viên/);
  // Một trục: cột Vai trò thẳng hàng giữa dòng khóa và dòng có ô chọn, nội dung căn trái theo dải thẻ.
  const lockedBox = await boss.locator('.nd-box').boundingBox(), selectBox = await lan.locator('select').boundingBox();
  assert.equal(Math.round(lockedBox.x), Math.round(selectBox.x));
  assert.equal(Math.round(lockedBox.width), Math.round(selectBox.width));
  const card = await page.locator('.nd-card').first().boundingBox();
  assert.ok(card.x < strip.x + 40, `thẻ ${card.x} lệch xa dải thẻ ${strip.x}`);
  assert.ok(await noSideScroll(page));
  // Số "sổ còn việc" lên cả mục Quản trị và thẻ Việc cần làm.
  await page.locator('#todo-badge:not([hidden])').waitFor();
  assert.equal(await page.locator('#todo-badge').innerText(), await page.locator('nav.admin-tabs .tab-badge').innerText());
  if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'nguoi-dung-1280.png') });
}));

test('Dải thẻ Quản trị: cửa sổ hẹp xuống hàng thứ hai, đủ mười thẻ; điện thoại là một nút, bấm hiện đủ thẻ, Esc đóng', () => withPage({}, async page => {
  const tabs = page.locator('nav.admin-tabs a'), button = page.locator('.admin-tabs-mo');
  await tabs.first().waitFor();
  const inside = () => tabs.evaluateAll(links => links.every(a => { const r = a.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth; }));
  assert.equal(await inside(), true);
  assert.equal(await button.isVisible(), false);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await button.innerText(), 'Người dùng');
  assert.equal(await tabs.first().isVisible(), false);
  await button.click();
  assert.equal(await button.getAttribute('aria-expanded'), 'true');
  assert.equal(await tabs.count(), 10);
  assert.equal(await inside(), true);
  assert.ok(await noSideScroll(page));
  await tabs.first().focus();
  await page.keyboard.press('Escape');
  assert.equal(await tabs.first().isVisible(), false);
  assert.equal(await button.evaluate(node => node === document.activeElement), true);
}, { width: 800, height: 900 }));

test('Người dùng: cho vào login xin vào, đổi vai trò ở ô chọn, bỏ quyền qua nút ⋯ phải hỏi lại, Thôi thì không gửi gì', () => withPage({ slowReload: true }, async (page, state) => {
  const request = page.locator('#denied .nd-row', { hasText: 'la@example.test' });
  await request.waitFor();
  assert.match(await request.innerText(), /Xin vào sổ · 3 lần/);
  await request.getByRole('button', { name: 'Cho la@example.test vào làm Nhân viên' }).click();
  await page.locator('#flash', { hasText: 'Đã cho la@example.test vào làm Nhân viên.' }).waitFor();
  assert.equal(await page.locator('#denied .nd-row').count(), 0);
  assert.deepEqual(state.posts.at(-1), { action: 'add', login: 'la@example.test', role: 'user', version: 2 });
  await rowOf(page, 'la@example.test').waitFor();

  await rowOf(page, 'lan.ketoan@example.test').locator('select').selectOption('admin');
  await page.locator('#flash', { hasText: 'Đã đổi Lan thành Quản lý.' }).waitFor();
  assert.equal(await rowOf(page, 'lan.ketoan@example.test').locator('select').inputValue(), 'admin');
  assert.deepEqual(state.posts.at(-1), { action: 'role', login: 'lan.ketoan@example.test', role: 'admin', version: 3 });

  // Nút ⋯: Escape và bấm ra ngoài đều đóng menu, không gửi gì.
  const posts = state.posts.length;
  await openMenu(page, 'Lan');
  await page.getByRole('menuitem', { name: 'Sửa tên gọi' }).waitFor();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'nguoi-dung-menu.png') });
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.nd-menu').count(), 0);
  await openMenu(page, 'Lan');
  await page.locator('#history-title').click();
  assert.equal(await page.locator('.nd-menu').count(), 0);

  await openMenu(page, 'Lan');
  await page.getByRole('menuitem', { name: 'Bỏ quyền vào' }).click();
  const confirm = page.locator('.nd-row.confirm');
  assert.match(await confirm.innerText(), /Bỏ quyền vào của Lan \(lan\.ketoan@example\.test\)\? Họ sẽ không mở được sổ nữa\./);
  await confirm.getByRole('button', { name: 'Thôi' }).click();
  assert.equal(state.posts.length, posts);
  await openMenu(page, 'Lan');
  await page.getByRole('menuitem', { name: 'Bỏ quyền vào' }).click();
  await page.locator('.nd-row.confirm').getByRole('button', { name: 'Bỏ quyền' }).click();
  await page.locator('#flash', { hasText: 'Đã bỏ quyền vào của Lan.' }).waitFor();
  assert.equal(await rowOf(page, 'lan.ketoan@example.test').count(), 0);
  assert.match(await page.locator('#history').innerText(), /Bạn bỏ quyền vào của lan\.ketoan \(trước là Quản lý\)/);
}));

test('Người dùng: hộp thoại Thêm người kiểm dạng login trước khi gửi, đặt tên; trùng thì báo câu của máy chủ trong hộp', () => withPage({ slowReload: true }, async (page, state) => {
  await page.locator('#users .nd-row').first().waitFor();
  await page.locator('#add-open').click();
  assert.equal(await page.locator('#add-dialog').evaluate(node => node.open), true);
  await page.locator('#add-login').fill('khong co a cong');
  await page.locator('#add-submit').click();
  assert.match(await page.locator('#add-error').innerText(), /ten@mien/);
  if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'nguoi-dung-them.png') });
  assert.equal(await page.locator('#add-login').getAttribute('aria-invalid'), 'true');
  assert.equal(state.posts.length, 0);
  await page.locator('#add-login').fill('moi@example.test');
  assert.equal(await page.locator('#add-error').isHidden(), true);
  await page.locator('#add-name').fill('Hoa');
  await page.locator('input[name="add-role"][value="admin"]').check();
  await page.locator('#add-submit').click();
  await page.locator('#flash', { hasText: 'Đã cho moi@example.test vào làm Quản lý.' }).waitFor();
  assert.deepEqual(state.posts.at(-1), { action: 'add', login: 'moi@example.test', role: 'admin', name: 'Hoa', version: 2 });
  assert.equal(await page.locator('#add-dialog').evaluate(node => node.open), false);
  // Mở lại thì ô trống; login trùng thì câu của máy chủ hiện trong hộp, hộp vẫn mở.
  await page.locator('#add-open').click();
  assert.equal(await page.locator('#add-login').inputValue(), '');
  await page.locator('#add-login').fill('moi@example.test');
  await page.locator('#add-submit').click();
  await page.locator('#add-error', { hasText: 'Login này đã có trong danh sách.' }).waitFor();
  assert.equal(await page.locator('#add-dialog').evaluate(node => node.open), true);
  await page.locator('#add-dialog').getByRole('button', { name: 'Thôi' }).click();
  assert.equal(await page.locator('#add-dialog').evaluate(node => node.open), false);
  // Sửa tên qua nút ⋯, Enter để lưu.
  await openMenu(page, 'Hoa');
  await page.getByRole('menuitem', { name: 'Sửa tên gọi' }).click();
  await page.locator('.nd-rename input').fill('Hoa kế toán');
  await page.locator('.nd-rename input').press('Enter');
  await page.locator('#flash', { hasText: 'Đã lưu tên gọi của moi@example.test.' }).waitFor();
  assert.match(await rowOf(page, 'moi@example.test').innerText(), /Hoa kế toán/);
}));

test('Người dùng: cột Lần vào gần nhất ghi Đang mở, hôm nay, hôm qua, ngày, năm khác hoặc — theo giờ VN; câu mốc dưới thẻ', () => {
  const user = (login, last_seen, online = false) => ({ login, name: null, role: 'user', fixed: false, added_by: BOSS, added_at: at, last_seen, online });
  const users = [
    { ...user(BOSS, '2026-12-03T14:29:50+07:00', true), role: 'admin', fixed: true },
    user('sang@example.test', '2026-12-03T09:05:00+07:00'),
    user('khuya@example.test', '2026-12-02T18:30:00+00:00'),   // 01:30 sáng 3/12 giờ VN
    user('homqua@example.test', '2026-12-02T17:13:00+07:00'),
    user('tuancu@example.test', '2026-11-30T15:58:00+07:00'),
    user('namcu@example.test', '2025-12-31T23:59:00+07:00'),
    user('chuavao@example.test', null),
    user('dangmo@example.test', '2026-11-30T08:00:00+07:00', true),
  ];
  return withPage({ now: NOW, data: { users, denied: [] } }, async page => {
    await page.locator('#users .nd-row').first().waitFor();
    assert.deepEqual(await page.locator('.nd-cols span').allInnerTexts(), ['Người', 'Lần vào gần nhất', 'Bot WeChat', 'Vai trò', '']);
    const texts = {};
    for (const { login } of users) texts[login] = await seenOf(rowOf(page, login));
    assert.deepEqual(texts, {
      [BOSS]: 'Đang mở', 'sang@example.test': 'Hôm nay 09:05', 'khuya@example.test': 'Hôm nay 01:30',
      'homqua@example.test': 'Hôm qua 17:13', 'tuancu@example.test': '30/11 15:58', 'namcu@example.test': '31/12/2025',
      'chuavao@example.test': '—', 'dangmo@example.test': 'Đang mở',
    });
    assert.equal(await rowOf(page, 'homqua@example.test').locator('.nd-seen').getAttribute('title'), 'Lần cuối còn mở web: 02/12/2026 17:13');
    assert.equal(await rowOf(page, 'chuavao@example.test').locator('.nd-seen').getAttribute('title'), 'Chưa ghi nhận lần vào nào');
    assert.equal(await rowOf(page, 'dangmo@example.test').locator('.nd-seen.on').count(), 1);
    assert.equal(await page.locator('#seen-note').innerText(), 'Lần vào gần nhất tính từ 23/11/2026, theo lúc web còn mở trên máy (mở để đó cũng tính).');
    // Màn rộng: nhãn không chiếm chỗ; cột thẳng hàng giữa dòng khóa và dòng có ô chọn, nằm giữa Người và Vai trò.
    assert.ok((await rowOf(page, 'sang@example.test').locator('.nd-seen .lbl').boundingBox()).width <= 1);
    const xs = await page.locator('#users .nd-seen').evaluateAll(cells => cells.map(cell => Math.round(cell.getBoundingClientRect().x)));
    assert.equal(new Set(xs).size, 1, JSON.stringify(xs));
    const head = await page.locator('.nd-cols span').nth(1).boundingBox();
    assert.ok(Math.abs(head.x - xs[0]) <= 1, `tiêu đề ${head.x} ô ${xs[0]}`);
    assert.ok(await noSideScroll(page));
    if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'nguoi-dung-lan-vao-1280.png') });
  });
});

// WECHAT-BOT-01 mục 10: ai được dùng bot WeChat là một cột của trang này.
const LAN = 'lan.ketoan@example.test', DAI = 'mot-login-rat-dai-cua-nhan-vien-moi-vao-lam@example-company-domain.test';
const link = extra => ({ luc: Date.parse(at), co_dinh: false, tt: 'online', het_phien: false, tin_cuoi: Date.parse('2026-12-03T13:38:00+07:00'), ...extra });
const people = () => ({
  [BOSS]: { duoc: true, co_dinh: true, noi: link({ co_dinh: true }) },
  [LAN]: { duoc: true, boi: BOSS, luc: Date.parse(at), noi: link({ tin_cuoi: Date.parse('2026-12-02T09:05:00+07:00') }) },
  'cu@example.test': { duoc: true, noi: link({ het_phien: true, tt: 'login_required' }) },
});
const toggle = (page, name) => page.getByRole('switch', { name: `${name} được dùng bot WeChat` });
const wxOf = row => row.locator('.nd-wx-st').innerText();

test('Người dùng: cột Bot WeChat ghi ai đã nối, bật bằng một gạt, tắt người đang nối phải hỏi lại, dùng được bằng bàn phím', () => withPage({ now: NOW, wechat: people() }, async (page, state) => {
  await toggle(page, 'Lan').waitFor();
  assert.deepEqual([await wxOf(rowOf(page, BOSS)), await wxOf(rowOf(page, LAN)), await wxOf(rowOf(page, DAI))], ['Đã nối · 13:38', 'Đã nối · 02/12 09:05', '']);
  // Cột thẳng hàng với tiêu đề, không tràn sang Vai trò.
  const head = await page.locator('.nd-cols span').nth(2).boundingBox(), role = await rowOf(page, LAN).locator('select').boundingBox(), text = await rowOf(page, LAN).locator('.nd-wx-st').boundingBox();
  assert.ok(text.x > head.x && text.x + text.width <= role.x, JSON.stringify([head, text, role]));
  assert.ok(await noSideScroll(page));
  if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'nguoi-dung-wechat-1280.png') });
  // Người trong cấu hình máy chủ: gạt mờ, bấm không gửi gì.
  await toggle(page, 'boss').click({ force: true });
  assert.equal(await toggle(page, 'boss').getAttribute('aria-disabled'), 'true');
  // Người không còn vào được web vẫn hiện để tắt.
  const old = page.locator('#wx-left .nd-row');
  assert.match(await old.innerText(), /cu@example\.test · không còn vào được web[\s\S]*Cần quét lại/);
  assert.match(await page.locator('#wx-foot').innerText(), /0,12 USD.*1 USD/);
  assert.deepEqual(state.posts, []);

  const long = toggle(page, 'mot-login-rat-dai-cua-nhan-vien-moi-vao-lam');
  await long.focus();
  await page.keyboard.press('Space');
  await page.locator('#flash', { hasText: 'Đã bật bot WeChat cho mot-login' }).waitFor();
  assert.deepEqual([await long.getAttribute('aria-checked'), await wxOf(rowOf(page, DAI))], ['true', 'Chờ nối']);
  assert.equal(await long.evaluate(node => node === document.activeElement), true);   // vẽ lại không mất chỗ đứng
  await long.click();                                                   // chưa nối: tắt luôn, không hỏi
  await page.locator('#flash', { hasText: 'Đã tắt bot WeChat của mot-login' }).waitFor();

  const ask = page.locator('#users .nd-row.hoi');
  await toggle(page, 'Lan').focus();
  await page.keyboard.press('Enter');
  await ask.waitFor();
  assert.match(await ask.innerText(), /Tắt bot WeChat của Lan\?/);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Thôi');   // Enter hai lần không tắt nhầm
  if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'nguoi-dung-wechat-tat.png') });
  await page.keyboard.press('Escape');
  assert.deepEqual([await ask.count(), await toggle(page, 'Lan').evaluate(node => node === document.activeElement)], [0, true]);
  await toggle(page, 'Lan').click();
  await ask.getByRole('button', { name: 'Tắt', exact: true }).click();
  await page.locator('#flash', { hasText: 'Đã tắt bot WeChat của Lan.' }).waitFor();
  assert.equal(await toggle(page, 'Lan').getAttribute('aria-checked'), 'false');
  await toggle(page, 'cu').click();
  await page.locator('#wx-left .hoi').getByRole('button', { name: 'Tắt', exact: true }).click();
  await page.locator('#flash', { hasText: 'Đã tắt bot WeChat của cu.' }).waitFor();
  assert.equal(await old.count(), 0);
  assert.deepEqual(state.posts, [{ ai: DAI, bat: true }, { ai: DAI, bat: false }, { ai: LAN, bat: false }, { ai: 'cu@example.test', bat: false }]);
}));

test('Người dùng: bot WeChat không chạy thì cột ghi —, phần còn lại vẫn dùng được; lệnh hỏng giữ nguyên gạt; tên đang gõ không mất; chép được link', async () => {
  await withPage({}, async page => {   // đường API trả 404
    await page.locator('#wx-foot:not([hidden])').waitFor();
    assert.match(await rowOf(page, LAN).locator('.nd-wx').innerText(), /—$/);
    assert.deepEqual([await page.getByRole('switch').count(), await page.locator('#wx-link').isVisible(), await page.locator('#error').isHidden()], [0, false, true]);
    await rowOf(page, LAN).locator('select').selectOption('admin');
    await page.locator('#flash', { hasText: 'Đã đổi Lan thành Quản lý.' }).waitFor();
  });
  await withPage({ wechat: people(), wechatFails: true }, async (page, state, base, context) => {
    await toggle(page, 'Lan').waitFor();
    await openMenu(page, 'Lan');
    await page.getByRole('menuitem', { name: 'Sửa tên gọi' }).click();
    await page.locator('.nd-rename input').fill('Lan mới');
    const long = toggle(page, 'mot-login-rat-dai-cua-nhan-vien-moi-vao-lam');
    await long.click();
    await page.locator('#error', { hasText: 'Bot WeChat chưa chạy' }).waitFor();
    assert.deepEqual([await long.getAttribute('aria-checked'), await page.locator('.nd-rename input').inputValue()], ['false', 'Lan mới']);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    await page.getByRole('button', { name: 'Chép link mời nối' }).click();
    await page.locator('#flash', { hasText: 'Đã chép link.' }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${base}/noi-wechat.html`);
  });
});

test('Người dùng: bản cũ thì đọc lại và nói rõ; đọc lỗi có Thử lại; máy chủ chưa bật thì chỉ xem', async () => {
  // Lượt đọc lại chậm như máy CI bận (lượt `main` ngày 22/11/2026 đỏ hai lần ở đây): câu "vừa được người khác đổi" chỉ được hiện khi
  // bảng đã đọc lại và vẽ xong, nên lúc thấy câu thì ô chọn đã về giá trị của máy chủ.
  await withPage({ stale: true, slowReload: true }, async page => {
    await page.locator('#users .nd-row').first().waitFor();
    await rowOf(page, 'lan.ketoan@example.test').locator('select').selectOption('admin');
    await page.locator('#error', { hasText: 'Danh sách vừa được người khác đổi' }).waitFor();
    assert.equal(await rowOf(page, 'lan.ketoan@example.test').locator('select').inputValue(), 'user');
  });
  await withPage({ readFails: true }, async (page, state) => {
    await page.locator('#error', { hasText: 'Máy chủ bận.' }).waitFor();
    state.readFails = false;
    await page.locator('#retry').click();
    await page.locator('#users .nd-row').first().waitFor();
    assert.equal(await page.locator('#error').isHidden(), true);
  });
  await withPage({ data: { configured: false, denied: [] } }, async page => {
    await page.locator('#users .nd-row').first().waitFor();
    assert.equal(await page.locator('#add-open').isHidden(), true);
    assert.equal(await page.locator('#users button, #users select').count(), 0);
    assert.match(await page.locator('#users-note').innerText(), /chỉ xem/);
  });
  // Máy chủ chưa có mốc (bản API cũ hoặc chưa ai mở web): không câu mốc, ô ghi —.
  await withPage({ data: { seen_since: null } }, async page => {
    await page.locator('#users .nd-row').first().waitFor();
    assert.equal(await page.locator('#seen-note').isHidden(), true);
  });
});

test('Người dùng: điện thoại 390px không cuộn ngang, login dài xuống dòng, hộp thoại vừa màn', () => withPage({ now: NOW, wechat: people() }, async page => {
  await toggle(page, 'Lan').waitFor();
  assert.match(await rowOf(page, LAN).locator('.nd-wx').innerText(), /^Bot WeChat:\s*Đã nối · 02\/12 09:05$/);
  assert.ok(await noSideScroll(page));
  // Màn hẹp không có dòng tiêu đề cột: Lần vào gần nhất xuống dòng riêng dưới tên, có nhãn.
  const lan = rowOf(page, 'lan.ketoan@example.test');
  assert.equal(await lan.locator('.nd-seen').innerText(), 'Vào lần cuối: Hôm qua 17:13');
  const who = await lan.locator('.nd-who').boundingBox(), seen = await lan.locator('.nd-seen').boundingBox();
  assert.ok(seen.y >= who.y + who.height - 1, `ô ${JSON.stringify(seen)} tên ${JSON.stringify(who)}`);
  const long = rowOf(page, 'mot-login-rat-dai-cua-nhan-vien-moi-vao-lam@example-company-domain.test').locator('.sub');
  assert.ok((await long.boundingBox()).width <= 390);
  if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'nguoi-dung-390.png'), fullPage: true });
  await page.locator('#add-open').click();
  const box = await page.locator('#add-dialog').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
}, { width: 390, height: 800 }));

test('Dải thẻ Quản trị có trên các màn quản lý, không có trên trang làm sổ', () => withPage({ page: '/thong-tin-cty.html' }, async (page, _state, base) => {
  await page.locator('nav.admin-tabs').waitFor();
  assert.equal(await page.locator('nav.admin-tabs a.active').innerText(), 'Thông tin cty');
  await page.goto(`${base}/bang-thu.html`);
  await page.locator('.app-nav nav a').first().waitFor();
  assert.equal(await page.locator('nav.admin-tabs').count(), 0);
  assert.equal(await page.locator('.app-nav nav a.active').innerText(), 'Bảng thu');
}));
