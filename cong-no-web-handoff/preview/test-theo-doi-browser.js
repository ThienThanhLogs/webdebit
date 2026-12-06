const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');
const { vnDay } = require('./cong-no-format.js');

// THEO-DOI-01: màn Theo dõi việc (bảng cột). Máy chủ giả giữ bảng trong bộ nhớ, ghi lại mọi POST. Dữ liệu giả.
// Từ THEO-DOI-02 bảng là tab Bảng cột (#bang) của trang ba tab; tab Hôm nay có test riêng (test-theo-doi-hom-nay-browser.js).
const API = '/api/v7/admin/viec';
// Ngày theo giờ VN như trang ("Hôm nay" dùng vnDay), không theo múi giờ máy chạy test: runner CI là UTC,
// từ 00:00 tới 07:00 giờ VN ngày UTC còn là hôm trước.
const stamp = daysAgo => `${vnDay(Date.now() - daysAgo * 864e5)} 10:00`;
const NOW = Math.floor(Date.now() / 1000);
// Mốc vào cột "một giờ trước" nhưng không trước 00:00 giờ VN hôm nay: chạy trong giờ đầu sau nửa đêm VN thì một giờ trước là
// hôm qua, thẻ hiện "1 ngày" thay vì "hôm nay" (ca hộp xem đỏ lúc 00:1x giờ VN, 7/12/2026; CI đỏ 17:00–18:00 UTC).
const ENTERED = Math.max(NOW - 3600, Math.floor(Date.parse(`${vnDay(NOW * 1000)}T00:00:00+07:00`) / 1000));
// Ảnh PNG 1×1 cho ảnh Trước/Sau giả.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const SHOT = slot => `${API}/tep/v6/${slot}?v=1`;
const card = (id, title, col, extra = {}) => ({ id, title, note: '', col, lane: '', prs: [], created: NOW - Number(id.slice(1)) * 60, updated: NOW,
  done_at: null, log: [[ENTERED, 'Máy', `Thêm vào ${col}`]], ...extra });

function board() {
  return {
    cards: [
      card('v1', 'Báo cáo tháng: link sang trang Khách', 'dang', { lane: 'bao-cao', prs: [{ n: 758, state: 'open' }],
        log: [[NOW - 9 * 86400, 'Máy', 'Chuyển sang Đang làm theo PR']] }),
      card('v2', 'Sổ tiền: chuyển tiền giữa hai quỹ', 'dung', { lane: 'he-thong', prs: [{ n: 639, state: 'draft' }], note: 'Chờ sếp xem bản thử' }),
      card('v3', 'Đội xe: điều độ đợt 3', 'sap', { lane: 'doi-xe' }),
      card('v4', 'Ô số lớn hiện đủ chữ số', 'xong', { lane: 'so-khach', prs: [{ n: 735, state: 'merged' }], done_at: stamp(2) }),
      card('v5', 'Sổ khách: phiếu thu gọn', 'xong', { lane: 'so-khach', done_at: stamp(40) }),
    ],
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
    if (route.startsWith(`${API}/tep/`)) return send(200, 'image/png', PNG);
    if (route === '/api/v7/customers') return out({ customers: [] });
    if (route.startsWith('/api/')) return out({}, 503);
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    return send(200, type, fs.readFileSync(file));
  });
}

async function withPage(state, fn, { viewport = { width: 1280, height: 800 }, hash = '#bang' } = {}) {
  const shared = { calls: [], posts: [], down: false, refuse: false, board: board(), ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/theo-doi-viec.html${hash}`);
    await fn(page, shared);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}

const col = (page, id) => page.locator(`.td-col[data-col="${id}"]`);
const titles = locator => locator.locator('.td-card-title').allInnerTexts();

test('Theo dõi việc: bốn cột, dải Cần sếp quyết ẩn khi trống, thẻ không chữ kỹ thuật, việc lên web cũ thu lại', () => withPage({}, async page => {
  await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
  assert.equal(await page.locator('nav.admin-tabs a.active').innerText(), 'Theo dõi việc');   // thẻ trong dải Quản trị
  assert.equal(await page.locator('#quyet').isHidden(), true, 'không việc cần quyết thì không chiếm chỗ');
  assert.match(await page.locator('#checked').innerText(), /^Cập nhật (03\/12 )?09:30$/);   // hôm nay thì chỉ giờ
  assert.deepEqual((await page.locator('.td-col h2').allInnerTexts()).map(text => text.replace(/\s+/g, ' ')), ['Sắp làm 1', 'Đang làm 1', 'Tạm dừng 1', 'Đã lên web 2']);
  assert.deepEqual(await titles(col(page, 'dang')), ['Báo cáo tháng: link sang trang Khách']);
  // Thẻ gọn: nhãn mảng màu · số ngày ở cột; không số PR, không chữ GitHub trên mặt thẻ (số PR chỉ trong hộp sửa)
  const dang = col(page, 'dang').locator('.td-card');
  assert.match(await dang.innerText(), /Tổng quan & báo cáo[\s\S]*9 ngày/);
  assert.doesNotMatch(await page.locator('#board').innerText(), /#\d|PR|GitHub|merge|đang mở/);
  assert.notEqual(await dang.locator('.td-lane').evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)', 'nhãn mảng có nền màu');
  assert.equal(await dang.locator('.td-age.old').count(), 1, 'Đang làm từ 7 ngày thì số ngày đổi màu cảnh báo');
  assert.match(await dang.locator('.td-age').getAttribute('title'), /^Ở cột này từ \d\d\/\d\d \d\d:\d\d$/);
  const dung = col(page, 'dung').locator('.td-card');
  assert.equal(await dung.locator('.td-note-mark').getAttribute('aria-label'), 'Có ghi chú');
  assert.equal(await dung.locator('.td-age.old').count(), 0, 'Tạm dừng lâu là bình thường, không cảnh báo');
  // Mỗi cột một nền màu trạng thái
  const bg = id => col(page, id).evaluate(node => getComputedStyle(node).backgroundColor);
  assert.equal(new Set(await Promise.all(['sap', 'dang', 'dung', 'xong'].map(bg))).size, 4);

  // Đã lên web: chỉ 14 ngày gần nhất, việc cũ sau nút; xếp theo ngày xong, có dòng nhóm, thẻ không có số ngày ở cột
  const day = daysAgo => stamp(daysAgo).slice(8, 10) + '/' + stamp(daysAgo).slice(5, 7);
  assert.deepEqual(await titles(col(page, 'xong')), ['Ô số lớn hiện đủ chữ số']);
  assert.deepEqual(await col(page, 'xong').locator('.td-day').allInnerTexts(), [day(2)]);
  assert.equal(await col(page, 'xong').locator('.td-age').count(), 0);
  await col(page, 'xong').locator('.td-more').click();
  assert.deepEqual(await titles(col(page, 'xong')), ['Ô số lớn hiện đủ chữ số', 'Sổ khách: phiếu thu gọn']);
  assert.deepEqual(await col(page, 'xong').locator('.td-day').allInnerTexts(), [day(2), day(40)]);
  assert.equal(await col(page, 'xong').locator('.td-link').getAttribute('href'), '#lich-su');   // tab Lịch sử cùng trang
  await col(page, 'xong').locator('.td-link').click();
  await page.locator('#p-lich-su:not([hidden])').waitFor();   // đổi tab theo sự kiện hashchange
  assert.equal(await page.locator('#p-bang').isHidden(), true);
}));

test('Theo dõi việc: Thêm việc, sửa thẻ thấy số PR, máy chủ từ chối thì báo trong hộp', () => withPage({}, async (page, shared) => {
  await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
  await page.locator('#add-open').click();
  assert.equal(await page.locator('#card-title').innerText(), 'Việc mới');
  assert.equal(await page.locator('#f-delete').isHidden(), true);
  assert.equal(await page.locator('#f-col input:checked').inputValue(), 'sap');
  await page.locator('#f-save').click();
  assert.match(await page.locator('#f-error').innerText(), /Cần có tên việc/);
  await page.locator('#f-title').fill('Bot Zalo: trả lời công nợ');
  await page.locator('#f-col label', { hasText: 'Cần sếp quyết' }).click();
  await page.locator('#f-lane').selectOption('he-thong');
  await page.locator('#f-prs').fill('12a');
  await page.locator('#f-save').click();
  assert.match(await page.locator('#f-error').innerText(), /Số PR chỉ gồm chữ số/);
  await page.locator('#f-prs').fill('#770, 771');
  await page.locator('#f-save').click();
  await page.locator('#card-dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(shared.posts.at(-1), { op: 'add', title: 'Bot Zalo: trả lời công nợ', summary: '', note: '', lane: 'he-thong', prs: [770, 771], col: 'quyet' });
  assert.equal(await page.locator('#quyet').isVisible(), true, 'có việc cần quyết thì dải hiện');
  assert.deepEqual(await titles(page.locator('#quyet')), ['Bot Zalo: trả lời công nợ']);
  assert.match(await page.locator('#flash').innerText(), /Đã thêm việc/);

  // Số PR không lên mặt thẻ nhưng vẫn ở hộp sửa cho người làm (bấm thẻ ra hộp xem, "Sửa" ra form)
  await col(page, 'dung').locator('.td-card').click();
  await page.locator('#v-edit').click();
  assert.equal(await page.locator('#f-prs').inputValue(), '639');
  assert.equal(await page.locator('#f-col input:checked').inputValue(), 'dung');
  shared.refuse = true;
  await page.locator('#f-save').click();
  await page.locator('#f-error:not([hidden])').waitFor();
  assert.match(await page.locator('#f-error').innerText(), /Tên việc cần có/);
  assert.equal(await page.locator('#card-dialog').isVisible(), true, 'lỗi thì hộp còn mở, không mất chữ đã gõ');
}));

test('Theo dõi việc: bấm thẻ mở hộp xem kiểu PR (mô tả, Trước/Sau, Bấm thử, kỹ thuật đóng sẵn), Sửa gửi mô tả', () => withPage({
  board: { ...board(), cards: [...board().cards, card('v6', 'Theo dõi việc: mở thẻ thấy ảnh trước sau', 'dang', {
    lane: 'bao-cao', summary: 'Bấm vào việc thấy ảnh trước và sau.', page: '/theo-doi-viec.html',
    files: { truoc: SHOT('truoc'), sau: SHOT('sau'), 'ban-thu': SHOT('ban-thu') },
    prs: [{ n: 790, state: 'open', title: 'Theo dõi việc: mở thẻ kiểu PR' }], tech_auto: true,
    tech: '## PR #790\n## Máy chủ\n- file cạnh `theo-doi.json`\n<img src=x onerror="window.hacked=1">' })] },
}, async (page, shared) => {
  await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
  const face = page.locator('.td-card[data-id="v6"]');
  assert.equal(await face.locator('.td-note-mark').getAttribute('aria-label'), 'Có ảnh trước/sau hoặc bản bấm thử');
  assert.doesNotMatch(await face.innerText(), /PR|#790|Bấm vào việc|GitHub/, 'mặt thẻ vẫn gọn, không số PR');
  await face.click();
  const view = page.locator('#view-dialog');
  await view.waitFor();
  assert.equal(await page.locator('#card-dialog').isVisible(), false, 'bấm thẻ ra hộp xem, không ra form');
  assert.equal(await page.locator('#v-title').innerText(), 'Theo dõi việc: mở thẻ thấy ảnh trước sau');
  assert.match(await page.locator('#v-meta').innerText(), /Đang làm\s*Tổng quan & báo cáo\s*hôm nay/);
  assert.equal(await page.locator('#v-summary').innerText(), 'Bấm vào việc thấy ảnh trước và sau.');
  assert.equal(await page.locator('#v-note').isHidden(), true, 'không ghi chú thì không chiếm chỗ');
  assert.deepEqual(await view.locator('.td-shots figcaption').allInnerTexts(), ['Trước', 'Sau']);
  assert.deepEqual(await view.locator('.td-shots img').evaluateAll(imgs => imgs.map(img => img.getAttribute('src'))), [SHOT('truoc'), SHOT('sau')]);
  const shots = await view.locator('.td-shots figure').evaluateAll(figs => figs.map(f => f.getBoundingClientRect().top));
  assert.equal(shots[0], shots[1], 'Trước và Sau đặt cạnh nhau');
  const tryIt = view.locator('#v-actions a');
  assert.deepEqual(await tryIt.allInnerTexts(), ['Bấm thử'], 'việc chưa lên web thì chưa có nút Xem trên web');
  assert.deepEqual([await tryIt.getAttribute('href'), await tryIt.getAttribute('target'), await tryIt.getAttribute('rel')],
    [SHOT('ban-thu'), '_blank', 'noopener']);
  // Chi tiết kỹ thuật đóng sẵn; mở ra thấy PR có link và chữ Markdown vẽ an toàn (thẻ HTML trong nội dung PR không chạy)
  assert.equal(await page.locator('#v-tech-box').evaluate(d => d.open), false);
  assert.equal(await page.locator('#v-tech').isVisible(), false);
  await page.locator('#v-tech-box summary').click();
  assert.equal(await page.locator('#v-tech .td-pr-link').getAttribute('href'), 'https://github.com/ThienThanhLogs/webdebit/pull/790');
  assert.match(await page.locator('#v-tech .td-prs').innerText(), /PR #790\s*· đang mở · Theo dõi việc: mở thẻ kiểu PR/);
  assert.deepEqual(await page.locator('#v-tech h4').allInnerTexts(), ['PR #790', 'Máy chủ']);
  assert.equal(await page.locator('#v-tech li code').innerText(), 'theo-doi.json');
  assert.match(await page.locator('#v-tech').innerText(), /<img src=x onerror/);
  assert.equal(await page.evaluate(() => window.hacked), undefined);
  // Sửa: form có mô tả, gửi summary
  await page.locator('#v-edit').click();
  await page.locator('#card-dialog').waitFor();
  assert.equal(await view.isVisible(), false);
  assert.equal(await page.locator('#f-summary').inputValue(), 'Bấm vào việc thấy ảnh trước và sau.');
  await page.locator('#f-summary').fill('Mở việc là thấy ngay thay đổi.');
  await page.locator('#f-save').click();
  await page.locator('#card-dialog').waitFor({ state: 'hidden' });
  assert.equal(shared.posts.at(-1).summary, 'Mở việc là thấy ngay thay đổi.');
  // Việc đã lên web có trang thì thêm nút Xem trên web
  await page.evaluate(() => document.querySelector('#view-dialog').close());
  shared.board.cards.find(c => c.id === 'v6').col = 'xong';
  shared.board.cards.find(c => c.id === 'v6').done_at = stamp(0);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('.td-col[data-col="xong"] .td-card[data-id="v6"]').click();
  assert.deepEqual(await view.locator('#v-actions a').allInnerTexts(), ['Bấm thử', 'Xem trên web']);
  assert.equal(await view.locator('#v-actions a').nth(1).getAttribute('href'), '/theo-doi-viec.html');
  // Thẻ không có gì để xem thì hộp xem không có khối trống
  await page.locator('#view-dialog [data-close]').first().click();
  await col(page, 'sap').locator('.td-card').click();
  assert.equal(await page.locator('#v-shots').isHidden(), true);
  assert.equal(await page.locator('#v-actions').isHidden(), true);
  assert.equal(await page.locator('#v-summary').isHidden(), true);
  await page.locator('#v-tech-box summary').click();
  assert.equal(await page.locator('#v-tech').innerText(), 'Chưa có chi tiết kỹ thuật.');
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
  await page.locator('#v-edit').click();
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

test('Theo dõi việc: bảng vừa khung 1280×560, cột dài tự cuộn, việc xong hôm nay và hôm qua có dòng nhóm', () => withPage({
  board: { ...board(), cards: [...board().cards, ...Array.from({ length: 12 }, (_, i) => card(`v${30 + i}`, `Việc đã xong số ${i + 1}`, 'xong',
    { lane: 'may', done_at: stamp(i < 6 ? 0 : 1) }))] },
}, async page => {
  await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
  const fit = await page.evaluate(() => ({ page: document.documentElement.scrollHeight - innerHeight,
    col: (c => c.scrollHeight - c.clientHeight)(document.querySelector('.td-col[data-col="xong"]')) }));
  assert.ok(fit.page <= 0, `trang không cuộn dọc (thừa ${fit.page}px)`);
  assert.ok(fit.col > 0, 'cột Đã lên web dài thì cuộn trong cột');
  assert.deepEqual((await col(page, 'xong').locator('.td-day').allInnerTexts()).slice(0, 2), ['Hôm nay', 'Hôm qua']);
  const head = col(page, 'xong').locator('h2');
  await col(page, 'xong').evaluate(c => { c.scrollTop = c.scrollHeight; });
  assert.ok((await head.boundingBox()).y >= (await col(page, 'xong').boundingBox()).y - 1, 'đầu cột dính khi cuộn');
}, { viewport: { width: 1280, height: 560 } }));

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
