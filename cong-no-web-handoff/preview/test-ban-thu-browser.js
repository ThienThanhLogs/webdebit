const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { launchShared, test } = require('./shared-browser.js');
const { build, overlay, sandboxCsp, ORIGIN } = require('./ban-thu.js');

// THEO-DOI-01 mục 9: bản bấm thử dựng từ giao diện thật + dữ liệu giả, chạy dưới đúng CSP hộp cát máy chủ gửi. Không lượt
// mạng nào ra ngoài trang: mọi /api/ do lớp giả trả. Dữ liệu giả.
const DATA = fs.readFileSync(path.join(__dirname, 'ban-thu-du-lieu', 'theo-doi-viec.js'), 'utf8');

async function withPrototype(html, fn) {
  const browser = await launchShared();
  const requests = [], errors = [];
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      if (route.request().url() === `${ORIGIN}/`) {
        return route.fulfill({ status: 200, body: html, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': sandboxCsp() } });
      }
      requests.push(route.request().url());
      return route.abort();
    });
    await page.goto(`${ORIGIN}/`);
    await fn(page);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests.filter(url => !url.startsWith('data:')), [], 'bản thử không ra mạng');
  } finally {
    await browser.close();
  }
}

test('Bản thử: CSP hộp cát lấy từ máy chủ, không cho cùng nguồn, không cho gọi mạng', () => {
  const csp = sandboxCsp();
  assert.match(csp, /^sandbox allow-scripts allow-forms allow-modals; default-src 'none';/);
  assert.match(csp, /connect-src 'none'/);
  assert.doesNotMatch(csp, /allow-same-origin|allow-top-navigation/);
});

test('Bản thử: nhúng đủ CSS/JS của trang, lớp giả đứng trước mọi script, chuỗi đóng thẻ trong mã không cắt trang', () => {
  const html = build({ page: 'theo-doi-viec.html', data: "BanThu.on('GET', '/x', () => ({ s: '</script><b>' }));" });
  assert.doesNotMatch(html, /<script\s+src=|<link\s+rel="stylesheet"/, 'không còn file ngoài');
  assert.ok(html.indexOf('window.BanThu') < html.indexOf("TheoDoiXem.init"), 'lớp giả chạy trước script của trang');
  assert.match(html, /s: '<\\\/script><b>'/);
  assert.ok(Buffer.byteLength(html) < 5 * 1024 * 1024);
});

test('Bản phác (BAN-TRUOC-01): CSS/JS đặt chồng đứng sau kiểu và script của trang; không đặt gì thì trang y nguyên', async () => {
  const html = build({ page: 'theo-doi-viec.html', data: DATA }), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ban-phac-'));
  const css = path.join(folder, 'a.css'), js = path.join(folder, 'a.js');
  try {
    fs.writeFileSync(css, 'body.td { font-size: 19px; }');
    fs.writeFileSync(js, "document.body.dataset.phac = String(Boolean(window.TheoDoiXem)) + '</script>';");
    assert.equal(overlay(html, []), html);
    await withPrototype(overlay(html, [css, js]), async page => {
      await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
      assert.deepEqual(await page.evaluate(() => [getComputedStyle(document.body).fontSize, document.body.dataset.phac]), ['19px', 'true</script>']);
    });
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('Bản thử Theo dõi việc: bảng từ dữ liệu giả, mở thẻ, thêm việc trong RAM, link sang trang khác chỉ báo', () => withPrototype(
  build({ page: 'theo-doi-viec.html', data: DATA }), async page => {
    await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
    assert.match(await page.locator('[data-ban-thu]').innerText(), /Bản thử · dữ liệu giả/);
    await page.locator('#t-bang').click();   // THEO-DOI-02: bảng là tab Bảng cột, trang mở ở tab Hôm nay
    assert.equal(await page.locator('#p-bang .td-card').count(), 11);
    await page.locator('.td-card[data-id="v1"]').click();
    assert.deepEqual(await page.locator('.td-shots figcaption').allInnerTexts(), ['Trước', 'Sau']);
    assert.equal(await page.locator('.td-shots img').first().evaluate(img => img.complete && img.naturalWidth > 0), true, 'ảnh data: hiện được trong hộp cát');
    await page.locator('#v-edit').click();
    await page.locator('#f-title').fill('Việc thử thêm trong bản thử');
    await page.locator('#f-save').click();
    await page.locator('#card-dialog').waitFor({ state: 'hidden' });
    await page.locator('#add-open').click();
    await page.locator('#f-title').fill('Việc mới trong bản thử');
    await page.locator('#f-save').click();
    await page.locator('.td-card-title', { hasText: 'Việc mới trong bản thử' }).waitFor();
    await page.locator('.td-link').click();   // "Mọi việc đã làm theo ngày: Lịch sử →": tab cùng trang, chạy được trong bản thử
    await page.locator('#p-lich-su:not([hidden])').waitFor();
    assert.match(await page.locator('#weekTitle').innerText(), /^Tuần /);
    await page.locator('.app-nav nav a').first().click();   // trang khác: bản thử chỉ báo, không đi
    await page.locator('[data-ban-thu]', { hasText: 'Bản thử chỉ có trang này.' }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/');
    assert.equal(await page.evaluate(() => { localStorage.setItem('k', 'v'); return localStorage.getItem('k'); }), 'v');
  }));

// 18/12/2026: người dùng mở file bản thử từ máy Windows thì trang báo "Không tải được" vì "/api/x" thành "/C:/api/x".
// Người dùng thử màn Sổ khách gặp "Bản thử không có dữ liệu cho mục này" khi gõ phụ phí (23/12/2026): các lệnh phụ phí phải lưu được.
test('Bản thử Sổ khách: đặt, đổi, bỏ số ở cột phụ phí riêng, sửa ô chữ đều lưu, không báo thiếu dữ liệu', () => withPrototype(
  build({ page: 'so-khach-v7-live.html', data: fs.readFileSync(path.join(__dirname, 'ban-thu-du-lieu', 'so-khach-v7-live.js'), 'utf8') }), async page => {
    const row = page.locator('tr[data-row="trip-11"]'), cell = row.locator('td.fee.own[data-fee-type="1"]');
    for (const [typed, shown] of [['900000', /^900\.000$/], ['700000', /^700\.000$/], ['', /^$/]]) {
      await cell.click();
      await cell.locator('input').fill(typed);
      await cell.locator('input').press('Enter');
      await page.waitForFunction(re => new RegExp(re).test(document.querySelector('tr[data-row="trip-11"] td.fee.own[data-fee-type="1"]')?.innerText.trim())
        && document.querySelector('tr[data-row="trip-11"] > td:last-child').innerText.trim() !== '…', shown.source);
    }
    const carrier = row.locator('.info-edit[data-field="carrier"]');
    await carrier.click();
    await carrier.locator('input').fill('Tàu đổi');
    await carrier.locator('input').press('Enter');
    await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"] .info-edit[data-field="carrier"]')?.innerText.trim() === 'Tàu đổi');
    await page.locator('.page-more > summary').click();
    await page.locator('.history-toggle').click();
    await page.waitForFunction(() => document.querySelectorAll('#history-panel .history-items > li').length === 3);
    assert.doesNotMatch(await page.locator('body').innerText(), /Bản thử không có dữ liệu/);
  }));

test('Bản thử Sổ khách: đổi số ở cột phụ phí thì ghi chú của khoản còn, xóa trắng mới bỏ (GIU-GHI-CHU-PHI-01)', () => withPrototype(
  build({ page: 'so-khach-v7-live.html', data: fs.readFileSync(path.join(__dirname, 'ban-thu-du-lieu', 'so-khach-v7-live.js'), 'utf8') }), async page => {
    const seen = await page.evaluate(async () => {
      const send = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
      const trips = async () => (await (await fetch('/api/v7/ledger?customer=1')).json()).trips;
      const trip = (await trips()).find(row => row.fee_lines.some(line => line.note)), old = trip.fee_lines.find(line => line.note);
      const lines = async () => (await trips()).find(row => row.id === trip.id).fee_lines.filter(line => line.fee_type_id === old.fee_type_id).map(line => [line.amount_vnd, line.note]);
      const set = amount_vnd => send('/api/v7/trips/fees/set', { target: { trip_id: trip.id }, fee_type_id: old.fee_type_id, amount_vnd });
      await set('900000');
      const kept = await lines();
      await set(null);
      return { note: old.note, kept, cleared: await lines() };
    });
    assert.deepEqual(seen, { note: seen.note, kept: [['900000', seen.note]], cleared: [] });
    assert.ok(seen.note);
  }));

test('Bản thử mở thẳng từ ổ đĩa hay trong khung xem file vẫn có dữ liệu giả', async () => {
  const html = build({ page: 'theo-doi-viec.html', data: DATA }), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ban-thu-')), file = path.join(folder, 'ban-thu.html');
  const browser = await launchShared();
  try {
    fs.writeFileSync(file, html);
    const page = await browser.newPage();
    await page.goto(pathToFileURL(file).href);
    await page.locator('.td-card').first().waitFor({ state: 'attached' });
    await page.setContent('<iframe sandbox="allow-scripts"></iframe>');
    await page.locator('iframe').evaluate((frame, text) => { frame.srcdoc = text; }, html);
    await page.frameLocator('iframe').locator('.td-card').first().waitFor({ state: 'attached' });
  } finally {
    await browser.close();
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('Bản thử: ảnh "Trước" dựng được từ một nhánh git cùng dữ liệu giả', () => {
  const html = build({ page: 'theo-doi-viec.html', data: DATA, ref: 'HEAD' });
  assert.match(html, /window\.BanThu/);
  assert.match(html, /<title>Công nợ HTH · Theo dõi việc<\/title>/);
});
