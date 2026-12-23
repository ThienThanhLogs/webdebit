const assert = require('node:assert/strict');
const { launchShared, test } = require('./shared-browser.js');
const { createServer } = require('../../scripts/xem-truc-tiep.js');

// Trang xem trực tiếp ở máy (scripts/xem-truc-tiep.html): hai khung Trước / Sau, tự nạp lại khi lưu file. Dữ liệu giả.
test('Xem trực tiếp: mở đúng màn, lưu file thì chỉ khung Sau thay mới, đổi bản, đổi cỡ, đổi màn', async () => {
  const { server, notify, close } = createServer({ base: () => 'HEAD' });
  await new Promise(done => { server.listen(0, '127.0.0.1', done); });
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1000, height: 800 } })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const shown = title => page.locator(`iframe.hien[title="${title}"]`);
    const settled = () => page.waitForFunction(() => document.querySelectorAll('iframe').length === 2 && !document.querySelector('iframe[data-dang-nap]'));

    await page.goto(`http://127.0.0.1:${server.address().port}/#theo-doi-viec`);
    await settled();
    assert.equal(await page.locator('#man').inputValue(), 'theo-doi-viec');
    await page.frameLocator('iframe.hien[title="Sau"]').locator('[data-ban-thu]').waitFor();
    assert.equal(await shown('Sau').evaluate(frame => frame.offsetWidth), 1280, 'khung hẹp vẫn xem bố cục máy tính');

    await page.evaluate(() => document.querySelectorAll('iframe').forEach(frame => { frame.dataset.cu = '1'; }));
    notify();
    await page.locator('iframe.hien[title="Sau"]:not([data-cu])').waitFor();
    await settled();
    assert.equal(await page.locator('iframe[title="Trước"][data-cu]').count(), 1, 'khung Trước giữ nguyên');
    assert.match(await page.locator('#tin').innerText(), /Cập nhật \d/);

    await page.getByRole('button', { name: 'Trước' }).click();
    assert.equal(await shown('Trước').count(), 1);
    assert.equal(await shown('Sau').count(), 0);
    await page.getByRole('button', { name: 'Điện thoại' }).click();
    assert.equal(await shown('Trước').evaluate(frame => frame.offsetWidth), 390);

    await page.locator('#man').selectOption('thu-chi');
    await page.waitForFunction(() => [...document.querySelectorAll('iframe')].every(frame => frame.src.endsWith('/thu-chi')));
    await settled();
    assert.match(page.url(), /#thu-chi$/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    close();
  }
});
