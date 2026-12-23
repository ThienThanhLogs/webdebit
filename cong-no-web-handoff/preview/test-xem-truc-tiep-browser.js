const assert = require('node:assert/strict');
const http = require('node:http');
const { launchShared, test } = require('./shared-browser.js');
const { createServer } = require('../../scripts/xem-truc-tiep.js');

/* global address, here:writable */   // hai tên của trang, dùng trong page.evaluate
// Trang xem trực tiếp ở máy (scripts/xem-truc-tiep.html): hai khung Trước / Sau, tự nạp lại khi lưu file. Dữ liệu giả; phần
// Web thật đi qua một máy chủ giả đứng thay web.
const settled = page => page.waitForFunction(() => document.querySelectorAll('iframe').length === 2 && !document.querySelector('iframe[data-dang-nap]'));
test('Xem trực tiếp: mở đúng màn, lưu file thì chỉ khung Sau thay mới, đổi bản, đổi cỡ, đổi màn', async () => {
  const { server, tell, close } = createServer({ live: 'HEAD' });
  await new Promise(done => { server.listen(0, '127.0.0.1', done); });
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1000, height: 800 } })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const shown = title => page.locator(`iframe.hien[title="${title}"]`);

    await page.goto(`http://127.0.0.1:${server.address().port}/#theo-doi-viec`);
    await settled(page);
    assert.equal(await page.locator('#man').inputValue(), 'theo-doi-viec');
    await page.frameLocator('iframe.hien[title="Sau"]').locator('[data-ban-thu]').waitFor();
    assert.equal(await shown('Sau').evaluate(frame => frame.offsetWidth), 1280, 'khung hẹp vẫn xem bố cục máy tính');

    await page.evaluate(() => document.querySelectorAll('iframe').forEach(frame => { frame.dataset.cu = '1'; }));
    tell('sau');
    await page.locator('iframe.hien[title="Sau"]:not([data-cu])').waitFor();
    await settled(page);
    assert.equal(await page.locator('iframe[title="Trước"][data-cu]').count(), 1, 'khung Trước giữ nguyên');
    assert.match(await page.locator('#tin').innerText(), /Cập nhật \d/);

    await page.getByRole('button', { name: 'Trước' }).click();
    assert.equal(await shown('Trước').count(), 1);
    assert.equal(await shown('Sau').count(), 0);
    await page.getByRole('button', { name: 'Điện thoại' }).click();
    assert.equal(await shown('Trước').evaluate(frame => frame.offsetWidth), 390);

    await page.locator('#man').selectOption('thu-chi');
    await page.waitForFunction(() => [...document.querySelectorAll('iframe')].every(frame => frame.src.endsWith('/thu-chi')));
    await settled(page);
    assert.match(page.url(), /#thu-chi$/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    close();
  }
});

test('Xem trực tiếp: màn chưa mở xong thì nói đang mở; quá 10 giây thì nói chưa mở được và cho thử lại, không để khung trống', async () => {
  const { server, close } = createServer({ live: 'HEAD' });
  await new Promise(done => { server.listen(0, '127.0.0.1', done); });
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await page.clock.install();
    let ket = true;
    await page.route(/\/(truoc|sau)\/theo-doi-viec$/, route => (ket ? undefined : route.continue()));   // đang kẹt: không trả lời
    await page.goto(`http://127.0.0.1:${server.address().port}/#theo-doi-viec`);
    await page.locator('iframe[data-dang-nap]').first().waitFor({ state: 'attached' });
    const cho = page.locator('#cho');
    assert.match(await cho.innerText(), /Đang mở/);
    assert.equal(await cho.getByRole('button').isVisible(), false);
    await page.clock.fastForward(10000);
    assert.match(await cho.innerText(), /Chưa mở được sau 10 giây/);
    ket = false;
    await cho.getByRole('button', { name: 'Thử lại' }).click();
    await page.locator('iframe.hien[title="Sau"]').waitFor();
    assert.equal(await cho.isVisible(), false);
  } finally {
    await browser.close();
    close();
  }
});

// Khung Browser của app Claude để trắng khung nhúng vừa tự đổi địa chỉ: mở sổ hay bấm sang tháng khác đều không được đổi địa chỉ khung.
test('Xem trực tiếp: khung Sổ khách không tự đổi địa chỉ khi mở và khi bấm tháng', async () => {
  const { server, close } = createServer({ live: 'HEAD' });
  await new Promise(done => { server.listen(0, '127.0.0.1', done); });
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    const visits = [];
    page.on('framenavigated', frame => { if (frame !== page.mainFrame()) visits.push(new URL(frame.url()).pathname + new URL(frame.url()).search); });
    await page.goto(`http://127.0.0.1:${server.address().port}/#so-khach-v7-live`);
    await settled(page);
    const book = page.frameLocator('iframe.hien[title="Sau"]');
    await book.locator('.month-chip').first().click();
    await book.locator('.month-chip.on').first().waitFor();
    assert.match(await book.locator('.month-chip').first().getAttribute('class'), /\bon\b/, 'tháng vừa bấm đang mở');
    assert.deepEqual([...visits].sort(), ['/sau/so-khach-v7-live?customer=1', '/truoc/so-khach-v7-live?customer=1']);
  } finally {
    await browser.close();
    close();
  }
});

test('Xem trực tiếp trên Web thật: hai bản luôn ở cùng một chỗ, web có bản mới thì nạp lại cả hai, báo khi nhánh thiếu', async () => {
  let ban = 'ban1', keo = 0;
  const calls = [];
  const web = http.createServer((req, res) => {
    calls.push(req.method);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'X-Ban-Web': ban, 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'" });
    res.end(`<!doctype html><html lang="vi"><meta charset="utf-8"><p>${ban}</p><a href="/thu-chi.html?so=2">Sang màn khác</a>`);
  });
  await new Promise(done => { web.listen(0, '127.0.0.1', done); });
  const diff = () => ({ sua: new Set(['thu-chi-ui.js']), moi: new Set(), trung: new Set(['thu-chi-ui.js']) });
  const { server, ask, close } = createServer({ live: 'HEAD', web: `http://127.0.0.1:${web.address().port}`, diff, pull: done => { keo += 1; done(); } });
  await new Promise(done => { server.listen(0, '127.0.0.1', done); });
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const { port } = server.address();
    const src = title => page.locator(`iframe[title="${title}"]`).getAttribute('data-o');
    await page.goto(`http://127.0.0.1:${port}/#theo-doi-viec`);
    await settled(page);
    assert.equal(await page.getByRole('button', { name: 'Web thật' }).getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#tin').innerText(), /Chỉ xem, không ghi/);
    assert.equal(await page.locator('#thieu').isVisible(), false);

    await page.frameLocator('iframe.hien').getByRole('link', { name: 'Sang màn khác' }).click();
    await page.waitForFunction(() => document.querySelector('#man').value === 'thu-chi');
    assert.match(await page.locator('#thieu').innerText(), /cần gộp main/);
    await page.getByRole('button', { name: 'Trước' }).click();
    await page.locator('iframe.hien[title="Trước"][data-o="/thu-chi.html?so=2"]').waitFor();
    assert.equal(await src('Sau'), '/thu-chi.html?so=2');

    await ask();
    ban = 'ban2';
    await ask();
    for (const title of ['Trước', 'Sau']) await page.frameLocator(`iframe[title="${title}"]`).getByText('ban2').waitFor({ state: 'attached' });
    await settled(page);
    assert.equal(keo, 1, 'lấy main mới một lần');
    assert.equal(await src('Trước'), '/thu-chi.html?so=2', 'nạp lại vẫn đứng ở chỗ đang xem');

    for (const la of ['//may-khac.test/x', '@may-khac.test/x', 'javascript:alert(1)']) {
      const to = await page.evaluate(noi => {
        const cu = here;
        here = noi;
        const src = address('sau');
        here = cu;
        return src;
      }, la);
      assert.equal(new URL(to).host, `sau.localhost:${port}`, la);
    }

    await page.getByRole('button', { name: 'Dữ liệu giả' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('iframe')].every(frame => /\/(truoc|sau)\/thu-chi$/.test(frame.src)));
    await settled(page);
    assert.match(page.url(), /#thu-chi\/gia$/);
    await page.locator('#man').selectOption('theo-doi-viec');
    await settled(page);
    assert.match(page.url(), /#theo-doi-viec\/gia$/, 'đổi màn vẫn giữ nguồn đang chọn');
    assert.deepEqual([...new Set(calls)], ['GET']);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    close();
    web.close();
    web.closeAllConnections();
  }
});
