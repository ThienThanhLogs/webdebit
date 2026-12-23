/* Trình duyệt (Playwright) cho giấy nhớ của khách trên Sổ khách (GHI-CHU-KHACH-01, specs/ghi-chu-khach.md): thêm, sửa, gỡ, hoàn tác; mất mạng không mất
 * chữ và không thành hai tờ; thêm tờ không đẩy bảng chuyến. Máy chủ giả theo hợp đồng v7_api_zalo.py, dữ liệu giả, không chạm DB. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, settled } = require('./so-khach-v7-browser-world');

const mark = (id, note, extra = {}) => ({ id, customer_id: 1, kind: 'note', note, created_by: 'lan@thu.test', created_name: 'Lan', created_at: '2026-10-19T03:00:00Z', cancelled_at: null, ...extra });
const texts = page => page.locator('.pin-board .pin-text').allInnerTexts();
const live = world => (world.marks ?? []).filter(row => !row.cancelled_at).map(row => row.note);
const type = async (page, text, key = 'Enter') => { await page.locator('.pin-box textarea').fill(text); await page.keyboard.press(key); await settled(page); };
const at = (width, height = 620) => ({ page }) => page.setViewportSize({ width, height });

test('Thêm một tờ: hiện ngay kèm người viết, còn sau khi tải lại; không phải lệnh sổ', async () => withPage(async ({ page, world }) => {
  await page.locator('.pin-add').click();
  await type(page, '  Gọi trước 9 giờ  ');
  assert.deepEqual(await texts(page), ['Gọi trước 9 giờ']);
  assert.match(await page.locator('.pin-note small').innerText(), /^Lan · 20\/10/);
  const { idempotency_key: key, ...sent } = world.markPosts[0].body;
  assert.deepEqual([world.markPosts.length, sent, key.length > 10], [1, { customer_id: 1, kind: 'note', note: 'Gọi trước 9 giờ' }, true]);
  assert.equal(world.requests.length, 0, 'không gửi lệnh sổ nào');
  await reload(page);
  await page.waitForSelector('.pin-note');
  assert.deepEqual(await texts(page), ['Gọi trước 9 giờ']);
}));

test('Sửa là ghi tờ mới rồi gỡ tờ cũ; Gỡ có Hoàn tác; Esc và để trống thì không gửi gì', async () => withPage(async ({ page, world }) => {
  await page.waitForSelector('.pin-note');
  await page.locator('.pin-note').click();
  await page.locator('.pin-box textarea').fill('chữ bỏ dở');
  await page.keyboard.press('Escape');
  await page.locator('.pin-add').click();
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([await page.locator('.pin-box').count(), world.markPosts ?? []], [0, []]);

  await page.locator('.pin-note').click();
  await type(page, 'Gửi debit note ngày 3');
  assert.deepEqual([live(world), world.markPosts.map(post => post.path)], [['Gửi debit note ngày 3'], ['/api/v7/marks', '/api/v7/marks/cancel']]);

  await page.locator('.pin-note').click();
  await page.locator('.pin-off').click();
  await settled(page);
  assert.deepEqual([live(world), await page.locator('.pin-note').count()], [[], 0]);
  await page.locator('.cn-toast-action').click();
  await page.waitForSelector('.pin-note');
  assert.deepEqual([live(world), await texts(page)], [['Gửi debit note ngày 3'], ['Gửi debit note ngày 3']]);
}, world => { world.marks = [mark(1, 'Gửi debit note ngày 5')]; }));

test('Lưu hỏng thì khung còn nguyên chữ kèm lý do; đã lưu mà báo lỗi thì bấm lại không thành hai tờ', async () => withPage(async ({ page, world }) => {
  for (const fail of ['down', 'late']) {
    world.marks = [];
    world.markFail = fail;
    await page.locator('.pin-add').click();
    await type(page, `Hẹn thứ hai ${fail}`);
    await page.waitForSelector('.pin-error:not([hidden])');
    assert.equal(await page.locator('.pin-box textarea').inputValue(), `Hẹn thứ hai ${fail}`);
    await page.locator('.pin-save').click();
    await settled(page);
    assert.deepEqual([live(world), await page.locator('.pin-box').count()], [[`Hẹn thứ hai ${fail}`], 0], fail);
  }
}));

test('Bấm ra ngoài thì ghi chữ đang gõ và cú bấm vẫn làm việc của nó; bấm sang tờ khác thì chỉ ghi, lỗi thì còn nguyên chữ', async () => withPage(async ({ page, world }) => {
  await page.waitForSelector('.pin-note');
  await page.locator('.pin-add').click();
  await page.locator('.pin-box textarea').fill('Trả cuối tháng');
  await page.locator('.entry-open').click();
  await settled(page);
  assert.deepEqual([live(world), await page.locator('.pin-box').count(), await page.locator('.receipt-amount').isVisible()], [['Có sẵn', 'Trả cuối tháng'], 0, true]);
  await page.keyboard.press('Escape');
  await page.locator('.receipt-amount').waitFor({ state: 'hidden' });

  await page.locator('.pin-add').click();
  await page.locator('.pin-box textarea').fill('Tờ thứ hai');
  world.markFail = 'down';
  await page.locator('.pin-note').first().click({ position: { x: 5, y: 5 } });
  await settled(page);
  assert.deepEqual([await page.locator('.pin-box textarea').inputValue(), await page.locator('.pin-error').isVisible(), live(world)], ['Tờ thứ hai', true, ['Có sẵn', 'Trả cuối tháng']]);
  await page.locator('.pin-note').first().click({ position: { x: 5, y: 5 } });
  await settled(page);
  assert.deepEqual([live(world), await page.locator('.pin-box').count()], [['Có sẵn', 'Trả cuối tháng', 'Tờ thứ hai'], 0]);
}, world => { world.marks = [mark(1, 'Có sẵn')]; }));

test('Thêm tờ không đẩy bảng chuyến; tờ không đủ chỗ thì đếm và mở được; không cuộn ngang', async () => withPage(async ({ page, world }) => {
  const long = 'Kế toán bên khách chốt sổ sớm, gửi debit note trước ngày 5 và nhắn lại khi đã gửi xong để họ kịp đối chiếu.';
  for (const width of [900, 1100, 1265, 1895]) {
    await at(width)({ page });
    const tops = [];
    for (const count of [0, 1, 2, 7]) {
      world.marks = Array.from({ length: count }, (_, index) => mark(index + 1, `${index + 1} ${long}`));
      await reload(page);
      await page.waitForSelector('.pin-board');
      const seen = await page.evaluate(() => {
        const box = selector => document.querySelector(selector).getBoundingClientRect(), board = box('.pin-board'), pay = box('.pay-block');
        return { top: box('.trip-toolbar').top, inside: board.right <= box('.month-card').right && board.bottom <= box('.month-card').bottom && pay.right <= board.left,
          notes: document.querySelectorAll('.pin-board .pin-note').length, more: document.querySelector('.pin-more')?.textContent.replace(/\D/g, '') ?? '0',
          spill: [...document.querySelectorAll('.pin-board .pin-note')].some(note => note.scrollHeight > note.clientHeight || note.scrollWidth > note.clientWidth),
          pay: pay.width, over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      tops.push(seen.top);
      assert.deepEqual([seen.inside, seen.spill, seen.over, seen.notes + Number(seen.more)], [true, false, 0, count], `${width}px, ${count} tờ`);
      assert.ok(seen.pay >= 380, `${width}px, ${count} tờ: phiếu thu còn ${seen.pay}px`);
    }
    assert.equal(new Set(tops).size, 1, `${width}px: bảng chuyến ở ${tops}`);
  }
  await at(1265)({ page });
  await page.waitForFunction(() => document.querySelectorAll('.pin-board .pin-note').length === 2);
  await page.locator('.pin-more').click();
  assert.equal(await page.locator('.pin-all .pin-note').count(), 7);
  await page.locator('.pin-all .pin-note').last().click();
  assert.equal(await page.locator('.pin-box textarea').inputValue(), `1 ${long}`);
}));

test('Điện thoại: chưa có tờ nào thì không chiếm chỗ, có thì đọc được; bản in không có giấy nhớ', async () => withPage(async ({ page, world }) => {
  await at(390, 844)({ page });
  await reload(page);
  await settled(page);
  assert.equal(await page.locator('.pin-board').count(), 0);
  world.marks = [mark(1, 'Gọi buổi chiều')];
  await reload(page);
  await page.waitForSelector('.pin-note');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.locator('.pin-board').isVisible(), false);
}));

test('Chữ của tờ không thành HTML; dấu hứa trả và tờ đã gỡ không hiện; máy chủ chưa có đường này thì sổ như cũ', async () => withPage(async ({ page, world }) => {
  await page.waitForSelector('.pin-note');
  assert.deepEqual([await texts(page), await page.locator('.pin-board img').count()], [['<img src=x onerror=alert(1)>'], 0]);
  world.marksOff = true;
  await reload(page);
  await settled(page);
  assert.deepEqual([await page.locator('.pin-board').count(), await page.locator('.trip-toolbar').isVisible()], [0, true]);
}, world => { world.marks = [mark(1, '<img src=x onerror=alert(1)>'), mark(2, 'đã gỡ', { cancelled_at: '2026-10-19T04:00:00Z' }), mark(3, 'hứa', { kind: 'promise', amount_vnd: '1000000', on_date: '2026-10-25' })]; }));
