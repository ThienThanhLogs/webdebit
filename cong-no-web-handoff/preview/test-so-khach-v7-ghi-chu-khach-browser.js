/* Trình duyệt (Playwright) cho giấy nhớ của khách trên Sổ khách (GHI-CHU-KHACH-01, specs/ghi-chu-khach.md): thêm, sửa, gỡ, hoàn tác; mất mạng không mất
 * chữ và không thành hai tờ; thêm tờ không đẩy bảng chuyến. Máy chủ giả theo hợp đồng v7_api_zalo.py, dữ liệu giả, không chạm DB. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, viewMonth, settled } = require('./so-khach-v7-browser-world');

const mark = (id, note, extra = {}) => ({ id, customer_id: 1, kind: 'note', note, created_by: 'lan@thu.test', created_name: 'Lan', created_at: '2026-10-19T03:00:00Z', cancelled_at: null, ...extra });
const texts = page => page.locator('.pin-board .pin-text').allInnerTexts();
const live = world => (world.marks ?? []).filter(row => !row.cancelled_at).map(row => row.note);
const type = async (page, text, key = 'Enter') => { await page.locator('.pin-box textarea').fill(text); await page.keyboard.press(key); await settled(page); };
// Ảnh giả vẽ trong trang → bytes PNG; dán hoặc thả như người dùng làm ở khung đang mở.
const drawn = async (page, color, width = 300, height = 200) => Buffer.from(await page.evaluate(([fill, w, h]) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), pen = canvas.getContext('2d');
  pen.fillStyle = fill; pen.fillRect(0, 0, w, h);
  return canvas.toDataURL('image/png').split(',')[1];
}, [color, width, height]), 'base64');
const give = (page, how, files, text = '') => page.evaluate(([kind, list, plain]) => {
  const data = new DataTransfer(), target = document.querySelector('.pin-box textarea');
  for (const { b64, type } of list) data.items.add(new File([Uint8Array.from(atob(b64), char => char.charCodeAt(0))], 'anh', { type }));
  if (plain) data.setData('text/plain', plain);
  const init = { bubbles: true, cancelable: true };
  target.dispatchEvent(kind === 'paste' ? new ClipboardEvent('paste', { ...init, clipboardData: data }) : new DragEvent('drop', { ...init, dataTransfer: data }));
}, [how, files.map(file => ({ b64: (file.bytes ?? file).toString('base64'), type: file.type ?? 'image/png' })), text]);
const shown = (page, selector) => page.waitForFunction(one => document.querySelector(one)?.naturalWidth > 0, selector);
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
  await at(1500)({ page });   // đủ hai tờ dù phông rộng, để khung gõ không che tờ đầu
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

test('Dán, thả hoặc chọn ảnh cho tờ: tờ chỉ có ảnh ghi được, không mở phiếu thu; sửa chữ giữ ảnh, bỏ ảnh giữ chữ, Hoàn tác trả cả hai', async () => withPage(async ({ page, world }) => {
  const [red, blue, green] = [await drawn(page, 'red'), await drawn(page, 'blue'), await drawn(page, 'green')];
  await page.locator('.pin-add').click();
  await give(page, 'paste', [red]);
  await shown(page, '.pin-photo img');
  assert.equal(await page.locator('.receipt-amount').isVisible(), false, 'ảnh dán vào ghi chú không mở phiếu thu');
  await page.keyboard.press('Enter');
  await settled(page);
  await shown(page, '.pin-thumb');
  const [picture, note] = world.markPosts.map(post => post.body);
  assert.deepEqual([world.markPosts.map(post => post.path), picture.customer_id, /^image\/(webp|jpeg)$/.test(picture.content_type), note.image_id, 'note' in note, world.requests.length],
    [['/api/v7/marks/images', '/api/v7/marks'], 1, true, 501, false, 0]);
  assert.match(await page.locator('.pin-note').getAttribute('aria-label'), /^Ghi chú khách: có ảnh\./);

  // Tải lại rồi sửa chữ: ảnh đọc từ máy chủ, không gửi lại.
  await reload(page);
  await shown(page, '.pin-thumb');
  world.markPosts = [];
  await page.locator('.pin-note').click();
  await shown(page, '.pin-photo img');
  await type(page, 'Bill gốc');
  assert.deepEqual([world.markPosts.map(post => post.path), world.markPosts[0].body.image_id, live(world)], [['/api/v7/marks', '/api/v7/marks/cancel'], 501, ['Bill gốc']]);

  // Gỡ rồi Hoàn tác: còn cả chữ lẫn ảnh.
  await page.locator('.pin-note').click();
  await page.locator('.pin-off').click();
  await settled(page);
  assert.deepEqual(live(world), []);
  await page.locator('.cn-toast-action').click();
  await shown(page, '.pin-thumb');
  assert.deepEqual(world.marks.filter(row => !row.cancelled_at).map(row => [row.note, row.image_id]), [['Bill gốc', 501]]);

  // Thả ảnh khác vào là thay; hai ảnh một lúc thì lấy ảnh đầu và nói rõ; Bỏ ảnh thì còn chữ.
  await page.locator('.pin-note').click();
  await shown(page, '.pin-photo img');
  await give(page, 'drop', [blue, green]);
  await page.waitForSelector('.pin-error:not([hidden])');
  assert.match(await page.locator('.pin-error').innerText(), /đã lấy ảnh đầu/);
  await page.locator('.pin-save').click();
  await settled(page);
  assert.deepEqual([world.markImages.length, world.marks.at(-1).image_id], [2, 502]);
  await page.locator('.pin-note').click();
  await shown(page, '.pin-photo img');
  await page.locator('.pin-photo-off').click();
  await page.locator('.pin-save').click();
  await settled(page);
  assert.deepEqual([await texts(page), await page.locator('.pin-thumb').count(), world.marks.at(-1).image_id], [['Bill gốc'], 0, null]);

  // Nút hình mở hộp chọn tệp (điện thoại: máy ảnh).
  await page.locator('.pin-note').click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.pin-pick').click()]);
  await chooser.setFiles({ name: 'anh.png', mimeType: 'image/png', buffer: green });
  await shown(page, '.pin-photo img');
  await page.keyboard.press('Escape');
}));

test('Ảnh hỏng hoặc gửi hỏng thì khung còn nguyên, bấm lại không gửi ảnh hai lần; dán bảng Excel thì lấy chữ', async () => withPage(async ({ page, world }) => {
  const red = await drawn(page, 'red');
  await page.locator('.pin-add').click();
  await page.locator('.pin-box textarea').fill('Kèm ảnh');
  await give(page, 'paste', [red], 'chữ trong ô');
  await settled(page);
  assert.equal(await page.locator('.pin-photo').isVisible(), false, 'chép từ Excel có cả chữ và ảnh: không lấy ảnh');
  for (const [file, said] of [[{ bytes: Buffer.from('%PDF'), type: 'application/pdf' }, /không phải ảnh/], [{ bytes: Buffer.from('hong'), type: 'image/png' }, /Không mở được ảnh/]]) {
    await give(page, 'paste', [file]);
    await page.waitForSelector('.pin-error:not([hidden])');
    await page.waitForFunction(source => new RegExp(source).test(document.querySelector('.pin-error').textContent), said.source);
  }
  assert.deepEqual(world.markPosts ?? [], []);

  await give(page, 'paste', [red]);
  await shown(page, '.pin-photo img');
  world.markFail = 'down';
  await page.locator('.pin-save').click();
  await page.waitForSelector('.pin-error:not([hidden])');
  await settled(page);
  assert.deepEqual([await page.locator('.pin-box textarea').inputValue(), await page.locator('.pin-photo').isVisible(), live(world)], ['Kèm ảnh', true, []]);
  world.markPosts = [];
  await page.locator('.pin-save').click();
  await settled(page);
  await shown(page, '.pin-thumb');
  assert.deepEqual([world.markPosts.map(post => post.path), live(world), world.markImages.length], [['/api/v7/marks/images', '/api/v7/marks'], ['Kèm ảnh'], 1]);
}));

test('Bấm xem ảnh lớn khi ảnh còn đang tải: ảnh về là mở, bấm hai lần cũng chỉ một khung', async () => withPage(async ({ page }) => {
  await page.locator('.pin-add').click();
  await page.locator('.pin-box textarea').fill('Có ảnh');
  await give(page, 'paste', [await drawn(page, 'red', 900, 600)]);
  await shown(page, '.pin-photo img');
  await page.locator('.pin-save').click();
  await shown(page, '.pin-thumb');
  let send;
  const held = new Promise(done => { send = done; });
  await page.route('**/api/v7/marks/image?**', async route => { await held; await route.fallback(); });
  await reload(page);
  await page.locator('.pin-note').click();
  await page.locator('.pin-photo-open').click();
  await page.locator('.pin-photo-open').click();
  assert.equal(await page.locator('.pin-view').count(), 0);
  send();
  await shown(page, '.pin-view img');
  assert.equal(await page.locator('.pin-view').count(), 1);
}));

test('Xem ảnh lớn: Esc hay bấm chỉ đóng ảnh, chữ đang gõ còn nguyên; ảnh lớn thu về 1600px; tờ có ảnh không đổi cỡ', async () => withPage(async ({ page, world }) => {
  await page.locator('.pin-add').click();
  const plain = await page.locator('.pin-board').boundingBox();
  await page.locator('.pin-box textarea').fill('Đang gõ');
  await give(page, 'paste', [await drawn(page, 'red', 1500, 3200)]);
  await shown(page, '.pin-photo img');
  assert.deepEqual(await page.locator('.pin-photo img').evaluate(image => [image.naturalWidth, image.naturalHeight]), [750, 1600]);
  for (const leave of [() => page.keyboard.press('Escape'), () => page.locator('.pin-view').click()]) {
    await page.locator('.pin-photo-open').click();
    await page.waitForSelector('.pin-view.is-tall');
    assert.deepEqual(await page.evaluate(() => { const view = document.querySelector('.pin-view'), box = view.getBoundingClientRect();
      return [view.scrollWidth <= view.clientWidth, box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth]; }), [true, true]);
    await leave();
    await page.waitForSelector('.pin-view', { state: 'detached' });
    assert.equal(await page.locator('.pin-box textarea').inputValue(), 'Đang gõ');
  }
  const box = await page.locator('.pin-box').boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= 620, 'khung kèm ảnh nằm gọn trong màn');
  await page.locator('.pin-save').click();
  await settled(page);
  await shown(page, '.pin-thumb');
  const board = await page.locator('.pin-board').boundingBox();
  assert.deepEqual([board.height, board.y, live(world)], [plain.height, plain.y, ['Đang gõ']]);
  assert.equal(await page.locator('.pin-note').evaluate(note => note.scrollHeight > note.clientHeight || note.scrollWidth > note.clientWidth), false);
}));

test('Thêm tờ không đẩy bảng chuyến; tờ không đủ chỗ thì đếm và mở được; không cuộn ngang', async () => withPage(async ({ page, world }) => {
  const long = 'Kế toán bên khách chốt sổ sớm, gửi debit note trước ngày 5 và nhắn lại khi đã gửi xong để họ kịp đối chiếu.';
  for (const width of [800, 900, 1100, 1265, 1895]) {
    await at(width)({ page });
    const tops = [];
    for (const count of [0, 1, 2, 7]) {
      world.marks = Array.from({ length: count }, (_, index) => mark(index + 1, `${index + 1} ${long}`));
      await reload(page);
      await page.waitForSelector('.pin-board');
      const seen = await page.evaluate(() => {
        const box = selector => document.querySelector(selector).getBoundingClientRect(), board = box('.pin-board'), pay = box('.pay-block');
        return { top: box('.trip-toolbar').top, inside: board.right <= box('.month-card').right && board.bottom <= box('.month-card').bottom, tight: Boolean(document.querySelector('.pay-foot .pin-board')),
          // Không chữ, nút nào của khối phiếu thu nằm dưới khối giấy nhớ, và ngược lại.
          covered: [...document.querySelectorAll('.pay-block button, .pay-block td, .pin-board button')].filter(el => { const r = el.getBoundingClientRect();
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width && !el.contains(top); }).map(el => el.className),
          notes: document.querySelectorAll('.pin-board .pin-note').length, more: Number(document.querySelector('.pin-more')?.textContent.replace(/\D/g, '') ?? 0),
          spill: [...document.querySelectorAll('.pin-board .pin-note')].some(note => note.scrollHeight > note.clientHeight || note.scrollWidth > note.clientWidth
            || note.querySelector('.pin-text').getBoundingClientRect().bottom > note.querySelector('small').getBoundingClientRect().top),
          pay: pay.width, over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      tops.push(seen.top);
      assert.deepEqual([seen.inside, seen.covered, seen.spill, seen.over, seen.more], [true, [], false, 0, seen.notes < count ? count : 0], `${width}px, ${count} tờ`);
      assert.ok(seen.tight || seen.pay >= 380, `${width}px, ${count} tờ: phiếu thu còn ${seen.pay}px`);
    }
    assert.equal(new Set(tops).size, 1, `${width}px: bảng chuyến ở ${tops}`);
  }
  await at(1265)({ page });
  await page.waitForFunction(() => innerWidth === 1265 && [1, 2].includes(document.querySelectorAll('.pin-board .pin-note').length));   // phông rộng thì vừa một tờ
  await page.locator('.pin-more').click();
  assert.equal(await page.locator('.pin-all .pin-note').count(), 7);
  await page.locator('.pin-all .pin-note').last().click();
  assert.equal(await page.locator('.pin-box textarea').inputValue(), `1 ${long}`);
}));

test('Mở đủ phiếu thu thì các tờ bị giấu hiện thêm hàng, tờ chữ dài hiện đủ; tháng ít phiếu hay mở đủ thì một tờ vẫn một cỡ, bảng chuyến không nhúc nhích vì giấy nhớ', async () => withPage(async ({ page, world }) => {
  const long = 'Kế toán bên khách chốt sổ sớm, gửi debit note trước ngày 5 và nhắn lại khi đã gửi xong để họ kịp đối chiếu.';
  const state = () => page.evaluate(() => {
    const box = one => one.getBoundingClientRect(), notes = [...document.querySelectorAll('.pin-board .pin-note')], first = notes[0], text = first?.querySelector('.pin-text');
    return { trips: box(document.querySelector('.trip-toolbar')).top, inside: box(document.querySelector('.pin-board')).bottom <= box(document.querySelector('.month-card')).bottom,
      notes: notes.length, width: first && box(first).width, height: first && box(first).height, cut: text && text.scrollHeight > text.clientHeight + 1 };
  });
  const seen = async (count, note) => {
    world.marks = Array.from({ length: count }, (_, index) => mark(index + 1, note));
    await reload(page);
    await viewMonth(page, '2026-09');
    await page.waitForSelector('.pin-board');
    const folded = await state();
    await page.click('.pay-fold');
    const open = await state();
    await page.click('.pay-fold');
    assert.deepEqual(await state(), folded, 'thu gọn lại thì về như cũ');
    return [folded, open];
  };
  await at(1895)({ page });
  const [none, noneOpen] = await seen(0), [few, fewOpen] = await seen(8, 'Gọi lại'), [one, oneOpen] = await seen(1, long);
  assert.ok(fewOpen.notes > few.notes, `mở đủ phiếu hiện ${fewOpen.notes} tờ, lúc gọn ${few.notes} tờ`);
  assert.deepEqual([few, fewOpen].map(({ height, inside }) => [height, inside]), [[84, true], [84, true]]);
  assert.deepEqual([few.width, one.width], [fewOpen.width, oneOpen.width]);
  assert.deepEqual([oneOpen.cut, oneOpen.inside], [false, true], 'đủ chỗ thì tờ dài hiện hết chữ');
  assert.deepEqual([few.trips, one.trips, fewOpen.trips, oneOpen.trips], [none.trips, none.trips, noneOpen.trips, noneOpen.trips]);
}, world => { world.receipts = [1, 2, 3, 4, 5].map(id => ({ id, pid: `PH-00${id}`, date: `2026-09-0${id}`, method: 'THU TIỀN', amount_vnd: '1000000', reference: '', voided_by_event: null, note: null, allocations: [] })); }));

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
