const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// THEO-DOI-01: màn Theo dõi việc (bảng cột). Máy chủ giả giữ bảng trong bộ nhớ, ghi lại mọi POST. Dữ liệu giả.
const API = '/api/v7/admin/viec';
const pad = n => String(n).padStart(2, '0');
const stamp = daysAgo => { const d = new Date(Date.now() - daysAgo * 864e5); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} 10:00`; };
const NOW = Math.floor(Date.now() / 1000);
const card = (id, title, col, extra = {}) => ({ id, title, note: '', col, lane: '', prs: [], created: NOW - Number(id.slice(1)) * 60, updated: NOW,
  done_at: null, log: [[NOW - 3600, 'Máy', `Thêm vào ${col}`]], ...extra });

function board() {
  return {
    cards: [
      card('v1', 'Báo cáo tháng: link sang trang Khách', 'dang', { lane: 'quan-ly', prs: [{ n: 758, state: 'open' }] }),
      card('v2', 'Sổ tiền: chuyển tiền giữa hai quỹ', 'dung', { lane: 'an-toan', prs: [{ n: 639, state: 'draft' }], note: 'Chờ sếp xem bản thử' }),
      card('v3', 'Đội xe: điều độ đợt 3', 'sap', { lane: 'doi-xe' }),
      card('v4', 'Ô số lớn hiện đủ chữ số', 'xong', { lane: 'so-khach', prs: [{ n: 735, state: 'merged' }], done_at: stamp(2) }),
      card('v5', 'Sổ khách: phiếu thu gọn', 'xong', { lane: 'so-khach', done_at: stamp(40) }),
    ],
    open_prs: [{ n: 760, t: 'Thu chi: gợi ý khách theo chuyển khoản', draft: false }, { n: 632, t: 'Thu chi tự sinh', draft: true }],
    checked_at: '03/12/2026 09:30', error: null,
  };
}

function apply(state, body) {
  const cards = state.board.cards;
  if (body.op === 'add') cards.push(card(`v${cards.length + 10}`, body.title, body.col, { lane: body.lane, prs: body.prs.map(n => ({ n, state: 'open' })) }));
  else if (body.op === 'move') cards.find(c => c.id === body.id).col = body.col;
  else if (body.op === 'delete') state.board.cards = cards.filter(c => c.id !== body.id);
  else Object.assign(cards.find(c => c.id === body.id), { title: body.title, col: body.col });
}

function makeServer(state) {
  return http.createServer((request, response) => {
    const url = new URL(request.url, 'http://x'), route = url.pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    state.calls.push(`${request.method} ${route}`);
    if (route === API && request.method === 'POST') {
      let raw = '';
      request.on('data', chunk => { raw += chunk; });
      request.on('end', () => {
        const body = JSON.parse(raw);
        state.posts.push(body);
        if (state.refuse) return out({ error: 'INVALID_REQUEST', message: 'Tên việc cần có, tối đa 160 ký tự.' }, 422);
        apply(state, body);
        return out(state.board);
      });
      return undefined;
    }
    if (route === API) return state.down ? out({ error: 'X', message: 'Máy chủ đang bận.' }, 503) : out(state.board);
    if (route === '/api/v7/customers') return out({ customers: [] });
    if (route.startsWith('/api/')) return out({}, 503);
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    return send(200, type, fs.readFileSync(file));
  });
}

async function withPage(state, fn, { viewport = { width: 1280, height: 800 } } = {}) {
  const shared = { calls: [], posts: [], down: false, refuse: false, board: board(), ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/theo-doi-viec.html`);
    await fn(page, shared);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}

const col = (page, id) => page.locator(`.td-col[data-col="${id}"]`);
const titles = locator => locator.locator('.td-card-title').allInnerTexts();

test('Theo dõi việc: bốn cột, dải Cần sếp quyết ẩn khi trống, PR chưa có thẻ, việc lên web cũ thu lại', () => withPage({}, async page => {
  await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
  assert.equal(await page.locator('nav.admin-tabs a.active').innerText(), 'Theo dõi việc');   // thẻ trong dải Quản trị
  assert.equal(await page.locator('#quyet').isHidden(), true, 'không việc cần quyết thì không chiếm chỗ');
  assert.match(await page.locator('#checked').innerText(), /GitHub lúc 03\/12\/2026 09:30/);
  assert.deepEqual((await page.locator('.td-col h2').allInnerTexts()).map(text => text.replace(/\s+/g, ' ')), ['Sắp làm 1', 'Đang làm 1', 'Tạm dừng 1', 'Đã lên web 2']);
  assert.deepEqual(await titles(col(page, 'dang')), ['Báo cáo tháng: link sang trang Khách']);
  const dang = col(page, 'dang').locator('.td-card');
  assert.match(await dang.innerText(), /Màn quản lý[\s\S]*#758 đang mở/);
  assert.match(await col(page, 'dung').locator('.td-card').innerText(), /#639 nháp[\s\S]*có ghi chú/);

  // PR đang mở chưa có thẻ: PR thường cuối Đang làm, PR nháp cuối Tạm dừng
  assert.match(await col(page, 'dang').locator('.td-gh').innerText(), /#760 Thu chi: gợi ý khách/);
  assert.match(await col(page, 'dung').locator('.td-gh').innerText(), /#632 Thu chi tự sinh/);
  assert.equal(await col(page, 'sap').locator('.td-gh').count(), 0);

  // Đã lên web: chỉ 14 ngày gần nhất, việc cũ sau nút
  assert.deepEqual(await titles(col(page, 'xong')), ['Ô số lớn hiện đủ chữ số']);
  await col(page, 'xong').locator('.td-more').click();
  assert.deepEqual(await titles(col(page, 'xong')), ['Ô số lớn hiện đủ chữ số', 'Sổ khách: phiếu thu gọn']);
  assert.equal(await col(page, 'xong').locator('.td-link').getAttribute('href'), '/nhat-ky-cong-viec.html');
}));

test('Theo dõi việc: Thêm việc, Tạo thẻ từ PR điền sẵn, máy chủ từ chối thì báo trong hộp', () => withPage({}, async (page, shared) => {
  await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
  await page.locator('#add-open').click();
  assert.equal(await page.locator('#card-title').innerText(), 'Việc mới');
  assert.equal(await page.locator('#f-delete').isHidden(), true);
  assert.equal(await page.locator('#f-col input:checked').inputValue(), 'sap');
  await page.locator('#f-save').click();
  assert.match(await page.locator('#f-error').innerText(), /Cần có tên việc/);
  await page.locator('#f-title').fill('Bot Zalo: trả lời công nợ');
  await page.locator('#f-col label', { hasText: 'Cần sếp quyết' }).click();
  await page.locator('#f-lane').selectOption('may');
  await page.locator('#f-prs').fill('12a');
  await page.locator('#f-save').click();
  assert.match(await page.locator('#f-error').innerText(), /Số PR chỉ gồm chữ số/);
  await page.locator('#f-prs').fill('#770, 771');
  await page.locator('#f-save').click();
  await page.locator('#card-dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(shared.posts.at(-1), { op: 'add', title: 'Bot Zalo: trả lời công nợ', note: '', lane: 'may', prs: [770, 771], col: 'quyet' });
  assert.equal(await page.locator('#quyet').isVisible(), true, 'có việc cần quyết thì dải hiện');
  assert.deepEqual(await titles(page.locator('#quyet')), ['Bot Zalo: trả lời công nợ']);
  assert.match(await page.locator('#flash').innerText(), /Đã thêm việc/);

  // Tạo thẻ từ PR nháp: tên, số PR, cột Tạm dừng điền sẵn
  await col(page, 'dung').locator('.td-gh button', { hasText: 'Tạo thẻ' }).click();
  assert.equal(await page.locator('#f-title').inputValue(), 'Thu chi tự sinh');
  assert.equal(await page.locator('#f-prs').inputValue(), '632');
  assert.equal(await page.locator('#f-col input:checked').inputValue(), 'dung');
  shared.refuse = true;
  await page.locator('#f-save').click();
  await page.locator('#f-error:not([hidden])').waitFor();
  assert.match(await page.locator('#f-error').innerText(), /Tên việc cần có/);
  assert.equal(await page.locator('#card-dialog').isVisible(), true, 'lỗi thì hộp còn mở, không mất chữ đã gõ');
}));

test('Theo dõi việc: kéo thẻ sang cột khác, sửa việc có lịch sử, xóa phải bấm hai lần', () => withPage({}, async (page, shared) => {
  await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
  // Dải Cần sếp quyết trống: bắt đầu kéo thì hiện nổi (không đẩy cột), thả vào được
  const top = async () => (await col(page, 'sap').boundingBox()).y;
  const before = await top();
  const box = await col(page, 'sap').locator('.td-card').boundingBox();
  await page.mouse.move(box.x + 20, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + 30, { steps: 3 });
  await page.locator('#quyet.td-floating').waitFor();
  assert.equal(await top(), before, 'các cột không bị đẩy xuống khi dải hiện');
  const band = await page.locator('#quyet').boundingBox();
  await page.mouse.move(band.x + band.width / 2, band.y + band.height / 2, { steps: 3 });
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelectorAll('#quyet .td-card').length === 1);
  assert.deepEqual(shared.posts.at(-1), { op: 'move', id: 'v3', col: 'quyet' });
  assert.equal(await page.locator('#quyet.td-floating').count(), 0, 'có việc thì dải nằm trong trang, không nổi');
  assert.match(await col(page, 'sap').innerText(), /Chưa có việc/);

  // Kéo từ dải sang Đang làm: dải trống lại thì ẩn
  await page.locator('#quyet .td-card').dragTo(col(page, 'dang').locator('.td-list'));
  await page.waitForFunction(() => document.querySelectorAll('.td-col[data-col="dang"] .td-card').length === 2);
  assert.deepEqual(shared.posts.at(-1), { op: 'move', id: 'v3', col: 'dang' });
  assert.equal(await page.locator('#quyet').isHidden(), true, 'thả xong dải trống ẩn lại');

  await col(page, 'dung').locator('.td-card').click();
  assert.equal(await page.locator('#card-title').innerText(), 'Sửa việc');
  assert.equal(await page.locator('#f-prs').inputValue(), '639');
  assert.equal(await page.locator('#f-note').inputValue(), 'Chờ sếp xem bản thử');
  assert.match(await page.locator('#f-log').textContent(), /Máy: Thêm vào dung/);   // Lịch sử thu lại, chữ vẫn có
  await page.locator('#f-delete').click();
  assert.equal(await page.locator('#f-delete').innerText(), 'Bấm lần nữa để xóa');
  assert.equal(shared.posts.filter(p => p.op === 'delete').length, 0, 'bấm một lần chưa xóa');
  await page.locator('#f-delete').click();
  await page.locator('#card-dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(shared.posts.at(-1), { op: 'delete', id: 'v2' });
  assert.deepEqual(await titles(col(page, 'dung')), []);
}));

test('Theo dõi việc: máy chủ lỗi thì báo, tự đọc lại khi tab quay lại; không cuộn ngang ở 1280 và 390', async () => {
  await withPage({ down: true }, async (page, shared) => {
    await page.locator('#error:not([hidden])').waitFor();
    assert.match(await page.locator('#error').innerText(), /Máy chủ đang bận/);
    shared.down = false;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
    assert.equal(await page.locator('#error').isHidden(), true);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  });
  await withPage({}, async page => {
    await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    await page.locator('#add-open').click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'hộp sửa vừa màn điện thoại');
  }, { viewport: { width: 390, height: 844 } });
});
