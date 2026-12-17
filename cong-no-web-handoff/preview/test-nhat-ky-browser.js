const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// NHAT-KY-01: Nhật ký công việc, chỉ đọc GET /api/v7/nhat-ky. Dữ liệu giả. Từ THEO-DOI-02 là tab Lịch sử của màn Theo dõi việc:
// máy chủ phục vụ trang ba tab ở đường cũ /nhat-ky-cong-viec.html (v7_api_tables.py), mở đường cũ thì vào thẳng tab Lịch sử.
// o: lúc mở PR (giờ VN), để tính giờ làm; không có thì thay đổi không cộng giờ
const change = (n, title, lane, hhmm, o = '') => [`#${n}`, title, lane, 10, 2, 1, hhmm, o ? { o } : null];
const BODY = {
  available: true, repo: 'x/y', checked_at: '20/11/2026 09:30', error: null, from: '2026-11-18', to: '2026-11-20',
  highlights: [{ area: 'doi-xe', title: 'Đội xe', text: 'Chi phí, thu cước.' }, { area: 'so-khach', title: 'Sổ khách trên web', text: 'Chuyến, phiếu thu.' }],
  next: ['Đội xe: điều độ'],
  days: {
    '2026-11-18': { headline: 'Module Đội xe', items: [['doi-xe', 'Ghi chi phí xe trên web.']],
      changes: [change(1, 'Đội xe: phiếu chi', 'doi-xe', '09:00', '2026-11-18 07:30'), change(2, 'Sổ khách: phiếu thu gọn', 'so-khach', '22:30')] },
    // Mã mảng cũ (quan-ly, an-toan) trang vẫn đổi sang khu mới (máy chủ thật đã đổi trước khi gửi)
    '2026-11-20': { headline: 'Điều độ xe', items: [['doi-xe', 'Phân công xe theo booking.'], ['quan-ly', 'Khách mới có nhãn Mới.']],
      changes: [change(3, 'Đội xe: phân công', 'doi-xe', '08:10'), change(4, 'Khách mới: nhãn Mới', 'quan-ly', '10:20', '2026-11-20 09:00'),
        change(5, 'Nhật ký triển khai: x lên hao', 'an-toan', '10:30')] },
  },
};

function makeServer(state) {
  return http.createServer((request, response) => {
    const url = new URL(request.url, 'http://x'), route = url.pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    state.calls.push(`${request.method} ${route}`);
    if (route === '/api/v7/nhat-ky') return state.down ? out({ error: 'X', message: 'lỗi' }, 503) : out(state.body);
    if (route === '/api/v7/admin/viec') return out({ cards: [], checked_at: '20/11/2026 09:30', error: null });
    if (route === '/api/v7/customers') return out({ customers: [] });
    if (route.startsWith('/api/')) return out({}, 503);
    const file = path.join(__dirname, route === '/nhat-ky-cong-viec.html' ? 'theo-doi-viec.html' : route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    return send(200, type, fs.readFileSync(file));
  });
}

async function withPage(state, fn, { viewport = { width: 1280, height: 800 } } = {}) {
  const shared = { calls: [], down: false, body: BODY, ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/nhat-ky-cong-viec.html`);
    await fn(page, shared);
    assert.deepEqual(errors, []);
    assert.deepEqual(shared.calls.filter(call => call.startsWith('POST')), [], 'trang chỉ xem không gửi lệnh ghi');
  } finally {
    await browser.close();
    server.close();
  }
}

test('Nhật ký công việc: tuần, lưới ô ngày từng mảng, dòng thời gian, lọc chéo, bỏ PR nhật ký triển khai', () => withPage({}, async page => {
  await page.locator('body[data-nk-loaded]').waitFor({ state: 'attached' });
  assert.equal(await page.locator('#t-lich-su').getAttribute('aria-selected'), 'true', 'đường cũ mở tab Lịch sử');
  assert.equal(await page.locator('#p-bang').isHidden(), true);
  assert.equal(await page.locator('#weekTitle').innerText(), 'Tuần 16/11 – 22/11');
  assert.equal(await page.locator('#weekNum').innerText(), '4');   // PR "Nhật ký triển khai" không đếm
  assert.match(await page.locator('#liveTxt').innerText(), /Trực tiếp · GitHub lúc 20\/11\/2026 09:30/);
  assert.equal(await page.locator('nav.admin-tabs a.active').innerText(), 'Theo dõi việc');   // QUYEN-02; THEO-DOI-02 bỏ thẻ Nhật ký riêng
  assert.equal(await page.locator('nav.admin-tabs a', { hasText: 'Nhật ký' }).count(), 0);
  assert.equal(await page.locator('.app-nav nav a').count(), 9, 'sáu trang làm sổ (có Chưa giá) + Lịch sử + Hỏi đáp + Quản trị');

  // Lưới: hàng Tất cả + năm khu, ô không in số, số bên phải là tuần đang xem
  const laneRow = name => page.locator('#cal .cal-row', { has: page.locator('button.cal-lab', { hasText: name }) });
  assert.equal(await page.locator('#cal .cal-row:not(.cal-head):not(.all)').count(), 5, 'năm khu');
  assert.equal(await laneRow('Tổng quan & báo cáo').locator('.cal-n').innerText(), '1', 'mã cũ quan-ly vào khu Tổng quan & báo cáo');
  assert.equal((await page.locator('#cal .cal-wk7').first().innerText()).trim(), '', 'ô không in số');
  assert.equal(await laneRow('Đội xe').locator('.cal-n').innerText(), '2');
  assert.equal(await page.locator('#cal .all .cal-n').innerText(), '4');

  // Dòng thời gian: mới nhất trước, mỗi mảng một thanh, câu lời thường chỉ hiện khi bấm
  assert.deepEqual(await page.locator('.tl-day').evaluateAll(ns => ns.map(n => n.dataset.day)), ['2026-11-20', '2026-11-18']);
  const first = page.locator('.tl-day').first();
  assert.match(await first.locator('h3').innerText(), /^Điều độ xe$/);
  assert.equal(await first.locator('.tl-lane').count(), 2);
  assert.equal(await page.locator('.tl-more').count(), 0, 'chưa bấm thì không có câu chữ');
  await first.locator('.tl-lane', { hasText: 'Đội xe' }).click();
  assert.match(await first.locator('.tl-more').innerText(), /Phân công xe theo booking\./);
  assert.equal(await first.locator('.tl-more details.tech').evaluate(d => d.open), false, 'tên thay đổi kỹ thuật thu lại');
  assert.doesNotMatch(await first.locator('.tl-more').innerText(), /Khách mới có nhãn Mới/, 'chỉ câu của mảng đã bấm');

  // Bấm tên mảng Đội xe trong lưới: cả trang lọc theo, dòng mảng tự bung
  await page.locator('#cal button.cal-lab', { hasText: 'Đội xe' }).click();
  assert.match(await page.locator('#fbar').innerText(), /Đội xe/);
  assert.match(await page.locator('#feedTitle').innerText(), /2 thay đổi khớp lọc/);
  assert.equal(await page.locator('#weekNum').innerText(), '2');
  assert.equal(await page.locator('.tl-day').first().locator('.tl-lane').count(), 1);
  assert.equal(await page.locator('.tl-lane[aria-expanded="true"]').count(), 2);
  await page.locator('#fbar .link', { hasText: 'Xóa lọc' }).click();

  // Bấm ô Sổ khách ngày 18/11: lọc mảng + ngày
  await laneRow('Sổ khách').locator('button.sq:not([disabled])').first().click();
  assert.match(await page.locator('#fbar').innerText(), /Sổ khách[\s\S]*T4 18\/11/);
  assert.deepEqual(await page.locator('.tl-day').evaluateAll(ns => ns.map(n => n.dataset.day)), ['2026-11-18']);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#fbar .fchip').count(), 0);

  // Lọc giờ bằng cột 22h của biểu đồ giờ: chỉ ngày 18/11 còn, tên thay đổi hiện luôn (mảng chưa có câu tóm tắt)
  await page.locator('.hist rect.pick').nth(2).click();   // các cột có dữ liệu: 8h, 9h, 10h, 22h
  assert.match(await page.locator('#fbar').innerText(), /10h–11h/);
  await page.locator('#fbar .link', { hasText: 'Xóa lọc' }).click();
  await page.locator('.hist rect.pick').nth(3).click();
  assert.match(await page.locator('#fbar').innerText(), /22h–23h/);
  assert.deepEqual(await page.locator('.tl-day').evaluateAll(ns => ns.map(n => n.dataset.day)), ['2026-11-18']);
  assert.match(await page.locator('.tl-day .tl-more').innerText(), /Sổ khách: phiếu thu gọn/);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#fbar .fchip').count(), 0);

  // Giờ làm: cộng giờ từng thay đổi có lúc mở PR (1 giờ 30 + 1 giờ 20), chia theo khu; không còn % ngoài giờ hành chính
  assert.equal(await page.locator('#workSum').innerText(), '2 giờ 50');
  assert.match(await page.locator('#hours .nk-big').innerText(), /cộng 2\/4 thay đổi/);
  assert.deepEqual(await page.locator('#hours .kinds li > span:not(.dot)').allInnerTexts(), ['Đội xe', 'Tổng quan & báo cáo']);
  assert.deepEqual(await page.locator('#hours .kinds li > b').allInnerTexts(), ['1 giờ 30', '1 giờ 20']);
  assert.equal(await page.locator('#offPct').count(), 0);
}));

test('Nhật ký công việc: chưa chọn thì Tối; Theo máy đổi theo máy; Sáng nhớ sau khi tải lại', () => withPage({}, async page => {
  await page.locator('body[data-nk-loaded]').waitFor({ state: 'attached' });
  const theme = () => page.evaluate(() => document.documentElement.dataset.nkTheme);
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const pressed = () => page.locator('#mode button[aria-pressed="true"]').innerText();
  await page.emulateMedia({ colorScheme: 'light' });
  assert.equal(await theme(), 'dark', 'chưa chọn thì Tối dù máy đang sáng (THEO-DOI-02)');
  assert.equal(await pressed(), 'Tối');
  assert.equal(await bg(), 'rgb(13, 17, 23)');
  await page.locator('#mode button', { hasText: 'Theo máy' }).click();
  assert.equal(await theme(), 'light');
  await page.emulateMedia({ colorScheme: 'dark' });   // Theo máy: máy đổi sang tối thì trang đổi theo
  await page.waitForFunction(() => document.documentElement.dataset.nkTheme === 'dark', null, { timeout: 3000 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.documentElement.dataset.nkTheme === 'light', null, { timeout: 3000 });
  await page.locator('#mode button', { hasText: 'Sáng' }).click();
  await page.reload();
  await page.locator('body[data-nk-loaded]').waitFor({ state: 'attached' });
  assert.equal(await theme(), 'light', 'lựa chọn Sáng còn sau khi tải lại');
  assert.equal(await pressed(), 'Sáng');
  assert.equal(await bg(), 'rgb(255, 255, 255)');   // nền trang GitHub sáng (THEO-DOI-02)
}));

test('Nhật ký công việc: máy chủ lỗi thì báo, tự đọc lại khi tab quay lại; không cuộn ngang ở 1280 và 390', async () => {
  await withPage({ down: true }, async (page, shared) => {
    await page.locator('#nk-error:not([hidden])').waitFor();
    assert.match(await page.locator('#nk-error').innerText(), /Chưa đọc được Nhật ký công việc/);
    shared.down = false;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.locator('body[data-nk-loaded]').waitFor({ state: 'attached' });
    assert.equal(await page.locator('#nk-error').isHidden(), true);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  });
  await withPage({}, async page => {
    await page.locator('body[data-nk-loaded]').waitFor({ state: 'attached' });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  }, { viewport: { width: 390, height: 844 } });
});
