const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// COT-PHU-PHI-02: trang Quản trị › Loại phụ phí (loai-phu-phi-ui.js). Dữ liệu giả; máy chủ giả giữ danh mục và Lịch sử như
// get_fee_type_overview, nhận ba lệnh danh mục như v7_api_validate (thêm, đổi tên, đổi tính chất, ngừng/dùng lại).
const BOSS = 'boss@example.test';
const at = '2026-12-03T03:30:00Z';
const type = (id, name, extra = {}) => ({ id, name, kind: 'service', sign: 'plus', system_key: null, active: true, sort: id, default_position: null, trips: 0, books: 0, ...extra });
function fresh() {
  return {
    fee_types: [
      type(1, 'Neo', { default_position: 1, trips: 12, books: 3 }),
      type(2, 'Điện', { default_position: 2 }),
      type(3, 'Ghép', { trips: 4, books: 2, own_books: 2 }),
      type(4, 'Bảo hiểm', { kind: 'pass_through', trips: 2, books: 1 }),
      type(5, 'Cân hàng cũ', { active: false, trips: 1, books: 1 }),
      type(7, 'Khác', { system_key: 'other', trips: 5, books: 2 }),
    ],
    events: [
      { id: 2, at, actor: 'lan@example.test', actor_name: 'Lan', fee_type_id: null, payload: { command: 'set_fee_columns' },
        before: { fee_columns: [1, 2, 3] }, after: { fee_columns: [1, 2] } },
      { id: 1, at, actor: BOSS, actor_name: 'Quản lý', fee_type_id: 4, payload: { command: 'add_fee_type' },
        before: null, after: { name: 'Bảo hiểm', kind: 'pass_through' } },
    ],
  };
}

function makeServer(state) {
  return http.createServer((request, response) => {
    const route = new URL(request.url, 'http://x').pathname;
    const send = (status, kind, body) => { response.writeHead(status, { 'Content-Type': kind }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    if (route === '/api/v7/admin/fee-types') {
      if (state.readFails) { state.readFails -= 1; return out({ error: 'X', message: 'Máy chủ bận.' }, 503); }
      return out(state.data);
    }
    if (request.method === 'POST' && (route === '/api/v7/fee-types' || route === '/api/v7/fee-types/update')) {
      let raw = '';
      request.on('data', chunk => { raw += chunk; });
      request.on('end', () => {
        const body = JSON.parse(raw);
        state.posts.push({ route, ...body });
        if (state.failNext) { state.failNext = false; return out({ error: 'INTERNAL', message: 'lỗi' }, 500); }
        const types = state.data.fee_types, key = name => name.trim().toLowerCase();
        const duplicate = name => types.some(item => key(item.name) === key(name) && item.id !== body.fee_type_id);
        if (body.name !== undefined && duplicate(body.name)) return out({ error: 'FEE_TYPE_DUPLICATE', message: 'Tên loại phụ phí đã tồn tại.' }, 409);
        let before = null, after;
        if (route === '/api/v7/fee-types') {
          after = type(Math.max(...types.map(item => item.id)) + 1, body.name, { kind: body.kind, sort: 99 });
          types.push(after);
        } else {
          const item = types.find(row => row.id === body.fee_type_id);
          before = { ...item };
          if (body.command === 'rename_fee_type') item.name = body.name;
          else if (body.command === 'set_fee_type_kind') item.kind = body.kind;
          else { item.active = body.active; if (!body.active) item.default_position = null; }
          after = { ...item };
        }
        const command = route === '/api/v7/fee-types' ? 'add_fee_type' : body.command;
        state.data.events.unshift({ id: state.data.events.length + 1, at, actor: BOSS, actor_name: 'Quản lý', fee_type_id: after.id, payload: { command }, before, after });
        return out({ fee_type: after });
      });
      return undefined;
    }
    if (route === '/api/v7/todo-badge') return out({ inbox: { state: 'ready', books: [] }, dashboard: { todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] } }, debt: { customers: [] } });
    if (route.startsWith('/api/v7/presence')) return out({ people: [] });
    if (route.startsWith('/api/')) return out({}, 404);
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    return send(200, file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript', fs.readFileSync(file));
  });
}

async function withPage(options, fn) {
  const state = { posts: [], ...options, data: fresh() };
  const server = makeServer(state);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1265, height: 560 } })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/loai-phu-phi.html`);
    if (!options.readFails) await page.locator('#cols .lpp-row').first().waitFor();
    await fn(page, state);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
// Tên kèm nhãn Chi hộ, đọc bằng textContent (innerText của khối flex chèn xuống dòng giữa tên và nhãn).
const names = (page, list) => page.locator(`#${list} .lpp-row .lpp-what .name`).allTextContents();
const row = (page, id) => page.locator(`.lpp-row[data-id="${id}"]`);
const flash = page => page.locator('#flash');
const history = async page => (await page.locator('#history .nd-hist .what').allInnerTexts());
const idle = page => page.waitForFunction(() => !document.querySelector('#refresh-data').disabled);

test('Loại phụ phí: ba nhóm theo cột chung, loại hệ thống chỉ xem, Lịch sử ghi câu ngắn, thẻ Quản trị sáng, không cuộn ngang', () => withPage({}, async page => {
  assert.equal(await page.locator('nav.admin-tabs a.active').innerText(), 'Loại phụ phí');
  assert.equal(await page.locator('body').getAttribute('data-presence'), 'loai-phu-phi');
  // Có cột ở mọi sổ: đúng thứ tự cột, đánh số 1, 2.
  assert.deepEqual(await names(page, 'cols'), ['Neo', 'Điện']);
  assert.deepEqual(await page.locator('#cols .lpp-pos').allInnerTexts(), ['1', '2']);
  assert.equal(await page.locator('#cols-count').innerText(), '2 cột');
  assert.equal(await row(page, 1).locator('.sub').innerText(), '12 chuyến · 3 sổ có khoản');
  assert.equal(await row(page, 2).locator('.sub').innerText(), 'Chưa có khoản nào');
  // Không có cột chung: loại thường theo danh mục, loại hệ thống cuối, không có nút; sổ nào có cột riêng thì ghi số sổ (COT-PHU-PHI-03).
  assert.match(await page.locator('#cols-title').innerText(), /^Có cột ở mọi sổ/);
  assert.match(await page.locator('#other-title').innerText(), /^Không có cột chung/);
  assert.deepEqual(await names(page, 'other'), ['Ghép', 'Bảo hiểmChi hộ', 'Khác']);
  assert.equal(await page.locator('#other-count').innerText(), '3 loại');
  assert.equal(await row(page, 3).locator('.sub').innerText(), '4 chuyến · 2 sổ có khoản · cột riêng ở 2 sổ');
  assert.equal(await row(page, 7).locator('button').count(), 0);
  assert.equal(await row(page, 7).locator('.sub').innerText(), 'Loại hệ thống, không sửa · 5 chuyến · 2 sổ có khoản');
  // Mỗi dòng một nút; Ngừng dùng nằm trong dòng sửa.
  assert.deepEqual(await row(page, 3).locator('button').allInnerTexts(), ['Sửa']);
  assert.equal(await row(page, 3).getByRole('button').getAttribute('aria-label'), 'Sửa Ghép');
  // Đã ngừng dùng: chỉ nút Dùng lại.
  assert.equal(await page.locator('#off-card').isVisible(), true);
  assert.deepEqual(await row(page, 5).locator('button').allInnerTexts(), ['Dùng lại']);
  // Lịch sử: đổi bộ cột nêu cột thêm/ẩn và bộ sau; thêm loại nêu tính chất; người và giờ VN.
  assert.deepEqual(await history(page), ['Ẩn cột Ghép: Neo, Điện', 'Thêm loại Bảo hiểm (Chi hộ)']);
  const when = await page.locator('#history .nd-hist .at').first().innerText();
  assert.match(when, /^Lan · /);
  assert.match(when, /10:30/);
  assert.match(when, /03\/12\/2026/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
}));

test('Sửa: đổi tên rồi đổi tính chất (hai lệnh đúng trường), Esc bỏ; trùng tên báo dưới ô và giữ chữ đang gõ', () => withPage({}, async (page, state) => {
  await row(page, 1).getByRole('button', { name: 'Sửa' }).click();
  const input = row(page, 1).locator('.lpp-name-input');
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('lpp-name-input')), true, 'mở dòng sửa thì vào ô tên');
  assert.equal(await input.inputValue(), 'Neo');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.lpp-ask').count(), 0);
  // Trùng tên (không phân biệt hoa thường): báo ngay dưới ô, chữ và tính chất đang chọn còn nguyên.
  await row(page, 1).getByRole('button', { name: 'Sửa' }).click();
  await input.fill('  ghép ');
  await row(page, 1).locator('.lpp-kind').selectOption('pass_through');
  await row(page, 1).getByRole('button', { name: 'Lưu ở mọi sổ' }).click();
  await row(page, 1).locator('.lpp-error').waitFor();
  assert.equal(await row(page, 1).locator('.lpp-error').innerText(), 'Tên loại phụ phí đã tồn tại.');
  assert.equal(await input.inputValue(), 'ghép');
  assert.equal(await row(page, 1).locator('.lpp-kind').inputValue(), 'pass_through');
  // Sửa lại tên: đổi tên trước, được rồi mới đổi tính chất; mỗi lệnh đúng bộ trường của nó.
  await input.fill('Neo cont');
  await input.press('Enter');
  await page.locator('#flash:has-text("thành Chi hộ")').waitFor();
  assert.equal(await flash(page).innerText(), 'Đã đổi Neo cont thành Chi hộ ở mọi sổ.');
  const sent = state.posts.map(({ idempotency_key: key, route: _route, ...rest }) => { assert.ok(key); return rest; });
  assert.deepEqual(sent, [
    { command: 'rename_fee_type', fee_type_id: 1, name: 'ghép' },
    { command: 'rename_fee_type', fee_type_id: 1, name: 'Neo cont' },
    { command: 'set_fee_type_kind', fee_type_id: 1, kind: 'pass_through' }]);
  assert.deepEqual(await names(page, 'cols'), ['Neo contChi hộ', 'Điện']);
  assert.equal(await page.locator('.lpp-ask').count(), 0);
  assert.deepEqual((await history(page)).slice(0, 2), ['Neo cont: Phí dịch vụ → Chi hộ', 'Đổi tên Neo → Neo cont']);
}));

test('Ngừng dùng (trong dòng sửa) hỏi trên dòng, đứng ở Thôi; xong thì bỏ cột và sang nhóm Đã ngừng; Dùng lại về nhóm cột Khác', () => withPage({}, async (page, state) => {
  const stop = async () => {
    await row(page, 1).getByRole('button', { name: 'Sửa' }).click();
    assert.deepEqual(await row(page, 1).locator('button').allInnerTexts(), ['Ngừng dùng…', 'Thôi', 'Lưu ở mọi sổ']);
    await row(page, 1).getByRole('button', { name: 'Ngừng dùng' }).click();
  };
  await stop();
  const ask = page.locator('.lpp-ask.danger');
  assert.match(await ask.innerText(), /Ngừng dùng Neo\? .*Cột Neo bỏ khỏi mọi sổ, tiền của loại này cộng vào cột Khác\. Khoản đã ghi giữ nguyên\./);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.act), 'cancel', 'Enter lỡ tay không ngừng dùng');
  await page.keyboard.press('Enter');
  assert.equal(await ask.count(), 0);
  assert.deepEqual(state.posts, []);
  // Loại có cột riêng ở vài sổ (COT-PHU-PHI-03): câu hỏi nói trước cột riêng cũng bỏ.
  await row(page, 3).getByRole('button', { name: 'Sửa' }).click();
  await row(page, 3).getByRole('button', { name: 'Ngừng dùng' }).click();
  assert.match(await ask.innerText(), /Ngừng dùng Ghép\? .*Cột riêng ở 2 sổ cũng bỏ, tiền cộng vào cột Khác\. Khoản đã ghi giữ nguyên\./);
  await page.keyboard.press('Enter');
  assert.equal(await ask.count(), 0);
  await stop();
  await ask.getByRole('button', { name: 'Ngừng dùng' }).click();
  await page.locator('#flash:has-text("Đã ngừng dùng Neo")').waitFor();
  assert.deepEqual(await names(page, 'cols'), ['Điện']);
  assert.deepEqual(await page.locator('#cols .lpp-pos').allInnerTexts(), ['1']);
  assert.deepEqual(await names(page, 'off'), ['Neo', 'Cân hàng cũ']);
  assert.equal((await history(page))[0], 'Ngừng dùng Neo, bỏ cột');
  await row(page, 1).getByRole('button', { name: 'Dùng lại' }).click();
  await page.locator('#flash:has-text("Đã dùng lại Neo")').waitFor();
  assert.deepEqual(await names(page, 'other'), ['Neo', 'Ghép', 'Bảo hiểmChi hộ', 'Khác']);
  assert.deepEqual(state.posts.map(post => [post.command, post.active]), [['set_fee_type_active', false], ['set_fee_type_active', true]]);
  // Soát 5/12/2026 (J4): ngừng dùng lần nữa là lệnh mới, mã chống ghi trùng mới. Dùng lại mã lần đầu thì máy chủ thật trả kết quả cũ
  // mà không ghi, trang vẫn báo "Đã ngừng dùng".
  await stop();
  await ask.getByRole('button', { name: 'Ngừng dùng' }).click();
  await page.locator('#flash:has-text("Đã ngừng dùng Neo")').waitFor();
  assert.equal(new Set(state.posts.map(post => post.idempotency_key)).size, 3, 'ba lệnh, ba mã');
}));

test('Thêm loại: dòng nhập trong thẻ, tên trống báo ngay; mất kết nối thì bấm lại cùng mã chống ghi trùng; loại mới vào nhóm cột Khác', () => withPage({ failNext: true }, async (page, state) => {
  await page.locator('#add-open').click();
  const add = page.locator('.lpp-add');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Tên loại mới');
  assert.equal(await page.locator('#add-open').isDisabled(), true);
  await add.getByRole('button', { name: 'Thêm' }).click();
  assert.equal(await add.locator('.lpp-error').innerText(), 'Gõ tên loại mới.');
  assert.deepEqual(state.posts, []);
  await add.locator('.lpp-name-input').fill('Nâng hạ');
  await add.locator('.lpp-kind').selectOption('pass_through');
  await add.locator('.lpp-name-input').press('Enter');
  // Máy chủ lỗi: chưa rõ đã lưu chưa; đọc lại, giữ dòng nhập và khóa.
  await page.locator('#error:has-text("chưa rõ đã lưu chưa")').waitFor();
  await idle(page);
  assert.equal(await add.locator('.lpp-name-input').inputValue(), 'Nâng hạ');
  await add.getByRole('button', { name: 'Thêm' }).click();
  await page.locator('#flash:has-text("Đã thêm loại Nâng hạ.")').waitFor();
  assert.equal(state.posts.length, 2);
  assert.equal(state.posts[0].idempotency_key, state.posts[1].idempotency_key, 'bấm lại cùng ý định dùng lại mã');
  assert.deepEqual(state.posts.map(({ idempotency_key: _key, ...rest }) => rest)[1], { route: '/api/v7/fee-types', name: 'Nâng hạ', kind: 'pass_through' });
  assert.deepEqual(await names(page, 'other'), ['Ghép', 'Bảo hiểmChi hộ', 'Nâng hạChi hộ', 'Khác']);
  assert.equal(await page.locator('.lpp-add').count(), 0);
  assert.equal((await history(page))[0], 'Thêm loại Nâng hạ (Chi hộ)');
}));

test('Đọc danh mục lỗi: báo kèm Thử lại; bấm thì đọc lại và vẽ', () => withPage({ readFails: 1 }, async page => {
  await page.locator('#error #retry').waitFor();
  assert.match(await page.locator('#error').innerText(), /Máy chủ bận|Không đọc được/);
  await page.locator('#retry').click();
  await page.locator('#cols .lpp-row').first().waitFor();
  assert.equal(await page.locator('#error').isHidden(), true);
  assert.deepEqual(await names(page, 'cols'), ['Neo', 'Điện']);
}));
