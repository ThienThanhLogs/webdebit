/* Trình duyệt (Playwright): gõ xong hiện ngay như Sheet, lệnh ghi nền theo hàng đợi (NHAP-NHANH-01, specs/nhap-nhanh-01.md).
 * Lệnh ghi bị giữ tới khi test cho đi, để thấy ô hiện trước khi máy chủ trả lời. Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, tripCell, posts, settled, focused, nhapLoi } = require('./so-khach-v7-browser-world');

const WRITES = /\/api\/v7\/(trips\/(info|price|delete)|legacy\/(edit|delete)|rows\/delete)$/;   // rows/delete/preview không ghi
// CHO-GHI-01: giữ mọi lệnh ghi tới khi test gọi hàm trả về. Trước đây là chậm cố định 400 ms: máy bận gõ ba ô lâu hơn thế thì
// lệnh đầu đã xong và sổ đọc lại trước khi ô sau vào hàng đợi, test đỏ dù trang đúng.
async function hold(page) {
  let release;
  const gate = new Promise(done => { release = done; });
  await page.route(url => WRITES.test(url.pathname), async route => { await gate; await route.continue(); });
  return release;
}
const writes = world => posts(world).filter(([path]) => WRITES.test(path));
const amount = page => page.locator('tr[data-row="trip-11"] > td:last-child');

test('gõ ba ô liên tiếp: cả ba hiện ngay, lệnh đi lần lượt với phiên bản nối tiếp, sổ chỉ đọc lại một lần', async () => withPage(async ({ page, world }) => {
  const release = await hold(page);
  // Thứ tự lệnh ghi và lượt đọc sổ trình duyệt gửi đi (lượt đọc khác của trang, như sau khi kiểm Sheet lúc mở, có thể chen
  // vào trước lệnh đầu hay sau cùng; giữa các lệnh ghi thì không được có).
  const order = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path === '/api/v7/ledger' || WRITES.test(path)) order.push(path === '/api/v7/ledger' ? 'đọc' : 'ghi');
  });
  await tripCell(page, 'carrier').click();
  await page.locator('.info-input').fill('Tàu 1');
  await page.keyboard.press('Enter');
  assert.equal(await tripCell(page, 'carrier').innerText(), 'Tàu 1', 'hiện ngay, chưa chờ máy chủ');
  await tripCell(page, 'destination').click();
  await page.locator('.info-input').fill('Nơi mới');
  await page.keyboard.press('Tab');
  assert.equal(await tripCell(page, 'destination').innerText(), 'Nơi mới');
  await page.locator('td.editable[data-trip="11"]').focus();
  await page.keyboard.type('45000000');
  await page.keyboard.press('Enter');
  assert.match(await page.locator('td.editable[data-trip="11"]').innerText(), /^45\.000\.000/);
  assert.equal(await amount(page).innerText(), '…', 'Thành tiền chờ máy chủ tính, trang không tự cộng');
  await page.locator('.book-status-row.is-saving').waitFor();

  release();
  await settled(page);
  await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"] > td:last-child')?.textContent === '45.000.000');
  assert.deepEqual(writes(world).map(([path, body]) => [path, body.expected_version]),
    [['/api/v7/trips/info', 1], ['/api/v7/trips/info', 2], ['/api/v7/trips/price', 3]]);
  const first = order.indexOf('ghi'), last = order.lastIndexOf('ghi');
  // Đường nhập mới: hai ô chữ đi hàng đợi cũ, giá đi hàng của lõi. Hàng đợi cũ đọc lại sổ xong (hai lượt đọc) rồi mới nhường kênh;
  // giữa hai lệnh cùng một hàng vẫn không đọc.
  assert.deepEqual(order.slice(first, last + 1), nhapLoi ? ['ghi', 'ghi', 'đọc', 'đọc', 'ghi'] : ['ghi', 'ghi', 'ghi'], 'không đọc lại sổ giữa các lệnh cùng hàng');
  assert.equal(order.slice(last + 1).includes('đọc'), true, 'đọc lại sổ sau lệnh cuối');
  assert.equal(await tripCell(page, 'carrier').innerText(), 'Tàu 1');
  assert.equal(await page.locator('.live-notice').isVisible(), false, '"Đã lưu." không nổi');
}));

test('lưu một ô: nhãn "Đang lưu…" hiện rồi tắt mà bảng đứng yên; băng báo cần xử lý vẫn có chỗ riêng', async () => withPage(async ({ page }) => {
  const release = await hold(page), saving = page.locator('.book-status-row.is-saving');
  const top = () => page.evaluate(() => [document.querySelector('.trip-list tr[data-row]').getBoundingClientRect().top, document.documentElement.scrollHeight]);
  const before = await top();
  await page.locator('td.editable[data-trip="11"]').click();
  await page.keyboard.type('45000000');
  await page.keyboard.press('Enter');
  await saving.waitFor();
  assert.deepEqual(await top(), before, 'đang lưu');
  release();
  await settled(page);
  await saving.waitFor({ state: 'detached' });
  assert.deepEqual(await top(), before, 'lưu xong');
  // Tình trạng kéo dài (có nút Thử lại) thì vẫn đẩy bảng xuống, cách trên dưới như cũ, kể cả khi đang lưu cùng lúc.
  const margins = await page.evaluate(() => {
    const band = document.querySelector('.book-status'), of = kinds => {
      band.innerHTML = kinds.map(kind => `<div class="book-status-row ${kind}">x</div>`).join('');
      return getComputedStyle(band).marginTop;
    };
    return [of(['is-saving']), of(['is-error']), of(['is-saving', 'is-error'])];
  });
  assert.deepEqual(margins, ['0px', '8px', '8px']);
}));

test('xóa dòng: dòng biến mất ngay, lệnh xóa ghi nền một lần', async () => withPage(async ({ page, world }) => {
  const release = await hold(page);
  // NUT-XOA-DONG-02: ⋯ → Xóa chuyến… → hộp hỏi (số tính thử đi thẳng, không vào hàng đợi) → Xóa chuyến: hộp đóng, dòng mất ngay.
  await page.locator('.row-more[data-more="trip:11"]').click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Xóa chuyến…' }).click();
  await page.locator('.row-ask .row-ask-month').waitFor();
  await page.locator('.row-ask .row-ask-yes').click();
  assert.equal(await page.locator('tr[data-row="trip-11"]').count(), 0, 'mất ngay, chưa chờ máy chủ');
  assert.equal(await page.locator('.row-ask-layer').isVisible(), false);
  release();
  await settled(page);
  assert.equal(await page.locator('tr[data-row="trip-11"]').count(), 0);
  assert.deepEqual(writes(world).map(([path, body]) => [path, body.rows]),
    [['/api/v7/rows/delete', [{ kind: 'trip', id: 11 }]]]);
}));

test('lệnh thứ hai bị từ chối: ô đó và ô gõ sau về số cũ, tin báo nói ô nào chưa lưu và bao nhiêu ô sau đó', async () => withPage(async ({ page, world }) => {
  let sent = 0, release;
  // Lệnh thứ hai chờ tới khi test đã thấy hai ô hiện ngay (máy chậm thì độ trễ cố định không đủ giữ).
  const gate = new Promise(done => { release = done; });
  await page.route(url => url.pathname === '/api/v7/trips/info', async route => {
    await new Promise(done => setTimeout(done, 300));
    if (++sent === 2) { await gate; await route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'INVALID_TRIP_INPUT', message: 'Thiếu thông tin chuyến.' }) }); }
    else await route.continue();
  });
  for (const [field, value] of [['carrier', 'Tàu 1'], ['origin', 'Nơi X'], ['destination', 'Nơi Y']]) {
    await tripCell(page, field).click();
    await page.locator('.info-input').fill(value);
    await page.keyboard.press('Enter');
  }
  assert.deepEqual([await tripCell(page, 'origin').innerText(), await tripCell(page, 'destination').innerText()], ['Nơi X', 'Nơi Y']);
  release();
  await page.waitForFunction(() => /Chưa lưu ô nơi đi của chuyến DEMU1234567: Thiếu thông tin chuyến\. Chưa lưu ô nơi đến của chuyến DEMU1234567: nhập lại ô đó\./.test(document.querySelector('.live-notice')?.textContent ?? ''));
  await page.waitForFunction(() => document.querySelector('.info-edit[data-kind="trip"][data-field="origin"]')?.textContent === 'Nơi A');
  assert.equal(await tripCell(page, 'destination').innerText(), 'Nơi B', 'ô gõ sau ô lỗi không gửi, về số cũ');
  assert.equal(await tripCell(page, 'carrier').innerText(), 'Tàu 1', 'ô trước đã lưu');
  assert.deepEqual(writes(world).map(([, body]) => body.field), ['carrier']);
  assert.equal(await page.locator('.retry-command').count(), 0);
}));

test('mất mạng ở lệnh giữa: băng đầu sổ có Thử lại; Thử lại gửi lại đúng lệnh đó (cùng khóa) rồi ghi nốt, không trùng', async () => withPage(async ({ page, world }) => {
  let sent = 0, lostKey = null;
  await page.route(url => url.pathname === '/api/v7/trips/info', async route => {
    await new Promise(done => setTimeout(done, 200));
    if (++sent === 2) { lostKey = JSON.parse(route.request().postData()).idempotency_key; await route.abort(); }
    else await route.continue();
  });
  for (const [field, value] of [['carrier', 'Tàu 1'], ['origin', 'Nơi X'], ['destination', 'Nơi Y']]) {
    await tripCell(page, field).click();
    await page.locator('.info-input').fill(value);
    await page.keyboard.press('Enter');
  }
  await page.locator('.retry-command').waitFor();
  assert.match(await page.locator('.book-status').innerText(), /Chưa rõ/);
  assert.equal(await tripCell(page, 'destination').innerText(), 'Nơi Y', 'ô chưa ghi vẫn giữ chữ vừa gõ');
  assert.deepEqual(writes(world).map(([, body]) => body.field), ['carrier']);
  await page.locator('.retry-command').click();
  await settled(page);
  await page.waitForFunction(() => !document.querySelector('.retry-command'));
  const sentNow = writes(world);
  assert.deepEqual(sentNow.map(([, body]) => [body.field, body.expected_version]), [['carrier', 1], ['origin', 2], ['destination', 3]]);
  assert.equal(sentNow[1][1].idempotency_key, lostKey, 'gửi lại cùng khóa');
  assert.deepEqual([await tripCell(page, 'origin').innerText(), await tripCell(page, 'destination').innerText()], ['Nơi X', 'Nơi Y']);
}));

test('ghi phiếu thu trong lúc hàng đợi còn lệnh: chờ hàng đợi xong rồi mới gửi, không báo "chưa rõ kết quả"', async () => withPage(async ({ page, world }) => {
  const release = await hold(page);
  await tripCell(page, 'carrier').click();
  await page.locator('.info-input').fill('Tàu 1');
  await page.keyboard.press('Enter');
  await page.locator('.entry-open').click();
  await page.locator('.entry-drawer .receipt-date').fill('20/09/2026');
  await page.locator('.entry-drawer .receipt-amount').fill('1.000.000');
  await page.locator('.entry-drawer .receipt-amount').press('Enter');
  const receipt = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v7/receipts');
  await page.locator('.entry-drawer .receipt-save').click();
  assert.equal(await page.locator('.entry-drawer .entry-error').innerText(), '', 'không chặn vì lệnh đang ghi nền');
  release();
  await receipt;
  await settled(page);   // CHO-GHI-01: phản hồi phiếu thu đã về; chờ trang xử lý xong rồi mới đọc băng đầu sổ
  const order = posts(world).map(([path]) => path).filter(path => path === '/api/v7/trips/info' || path === '/api/v7/receipts');
  assert.deepEqual(order, ['/api/v7/trips/info', '/api/v7/receipts'], 'phiếu thu gửi sau khi hàng đợi ghi xong');
  assert.doesNotMatch(await page.locator('.book-status').innerText(), /chưa rõ/i);
}));

// F1 audit 23/11: ô Đơn giá tính bằng đồng, Việc cần làm nhập triệu: "45" ở đây là 45 đồng. Số chờ ở ô, quay lại thì hỏi (GIA-DON-VI-01).
const CELL = 'td.editable[data-trip="11"]';
const shown = async (page, spot = CELL) => (await page.locator(spot).innerText()).replace(/\s+/g, ' ').trim();   // dấu hỏi đứng riêng ở lề ô
const here = page => page.evaluate(spot => document.querySelector(spot) === document.activeElement, CELL);   // con trỏ ở ô đó; tìm và xem trong một bước
test('đơn giá gõ 45 (dưới 1.000.000 đ): số chờ ở ô, chưa gửi; quay lại thì hỏi ngắn cạnh ô, Sửa lại mở ô với số đã gõ', async () => withPage(async ({ page, world }) => {
  const cell = page.locator(CELL);
  await cell.focus();
  await page.keyboard.type('45');
  assert.equal(await cell.innerText(), '', 'đang gõ thì cạnh ô không có chữ nhắc nào');
  await page.keyboard.press('Enter');
  const ask = page.locator('.price-ask');
  assert.deepEqual([await shown(page), await ask.count()], ['45 ?', 0], 'không hộp nào mở ra lúc đang gõ');
  await cell.click();
  // Đọc trong một bước: sổ vẽ lại giữa lúc tìm và lúc đọc thì hộp cũ đã rời trang, chữ của nó dính liền.
  assert.deepEqual(await page.evaluate(() => [...document.querySelector('.price-ask').children].map(part => part.innerText.replace(/\s+/g, ' '))), ['Giá chỉ 45 đ? Sổ đang có 50.000.000 đ', 'Sửa lại', 'Vẫn ghi']);
  // Hộp nổi: bảng không nhảy, và không che ô giá nào: cú bấm nhắm ô giá của chuyến khác không rơi vào nút.
  assert.deepEqual(await page.evaluate(spot => {
    const td = document.querySelector(spot), box = document.querySelector('.price-ask').getBoundingClientRect();
    const over = [...document.querySelectorAll('td.unit-price')].filter(one => { const at = one.getBoundingClientRect(); return at.left < box.right && box.left < at.right && at.top < box.bottom && box.top < at.bottom; });
    return { row: Math.round(td.closest('tr').getBoundingClientRect().height), over: over.length, held: td.classList.contains('price-held') };
  }, CELL), { row: 35, over: 0, held: true });
  assert.equal(writes(world).length, 0, 'chưa gửi lệnh nào');
  assert.equal(await here(page), true, 'con trỏ ở lại ô');
  await page.locator('.price-no').click();
  assert.equal(await page.locator('.price-ask,.price-held > .odd-q').count(), 0);
  assert.equal(await cell.locator('input').inputValue(), '45', 'ô mở với số đã gõ');
  assert.equal(writes(world).length, 0);
  await page.keyboard.press('End');
  await page.keyboard.type('000000');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.price-ask,.price-held').count(), 0, '45.000.000 là giá thường, không hỏi');
  await settled(page);
  assert.deepEqual(writes(world).map(([path, body]) => [path, body.unit_price_vnd]), [['/api/v7/trips/price', '45000000']]);
}));

test('đơn giá gõ 45 rồi chọn Vẫn ghi: lệnh gửi đúng 45; trên 1 tỷ cũng hỏi', async () => withPage(async ({ page, world }) => {
  const cell = page.locator(CELL);
  await cell.focus();
  await page.keyboard.type('45000000000000');
  await page.keyboard.press('Enter');
  await cell.click();
  assert.match(await page.locator('.price-ask').innerText(), /^Giá tới 45\.000\.000\.000\.000 đ\?/);
  assert.equal(writes(world).length, 0);
  await page.locator('.price-no').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('45');
  await page.keyboard.press('Enter');
  await cell.click();
  await page.locator('.price-yes').click();
  await settled(page);
  assert.deepEqual(writes(world).map(([path, body]) => [path, body.unit_price_vnd]), [['/api/v7/trips/price', '45']]);
}));

// Lệnh trước ghi xong thì sổ vẽ lại. Trước 24/12/2026 lần vẽ đó xóa luôn câu hỏi về giá vừa gõ, tiêu điểm rơi ra ngoài bảng.
test('lệnh trước ghi xong lúc đang hỏi giá lạ: câu hỏi còn nguyên; Enter theo đà về ô đang gõ, đồng ý thì ghi đúng một lần', async () => {
  for (const agree of [false, true]) await withPage(async ({ page, world }) => {
    const release = await hold(page), cell = page.locator(CELL), ask = page.locator('.price-ask');
    await tripCell(page, 'carrier').click();
    await page.locator('.info-input').fill('Tàu 1');
    await page.keyboard.press('Enter');
    await cell.focus();
    await page.keyboard.type('38');
    await page.keyboard.press('Enter');
    await cell.click();
    const reread = page.waitForResponse(reply => new URL(reply.url()).pathname === '/api/v7/ledger');
    release();
    await reread;
    await page.waitForTimeout(400);   // hơn một nhịp hẹn vẽ lại (300 ms)
    assert.deepEqual([await ask.count(), await here(page)], [1, true]);
    if (agree) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    if (!agree) {
      assert.equal(await cell.locator('input').inputValue(), '38');
      await page.keyboard.press('Escape');
    }
    await settled(page);
    await page.waitForFunction(() => !document.querySelector('td.editable input'));
    assert.deepEqual(writes(world).map(([path, body]) => [path.split('/').at(-1), body.value ?? body.unit_price_vnd, body.expected_version]),
      [['info', 'Tàu 1', 1], ...(agree ? [['price', '38', 2]] : [])]);
    assert.equal(await shown(page), agree ? '38' : '38 ?');
  });
});

// Giá lạ chỉ vào sổ bằng lời đồng ý cố ý. Tab, Enter là đà gõ cả hàng (giá, phí, phí…), nên không được chạm tới nút Ghi.
const TRIP = CELL, LEGACY = '.info-edit[data-kind="legacy"][data-id="21"][data-field="unit_price_vnd"]';
async function odd(page, spot, typed = '38') {
  const cell = page.locator(spot), errors = [], old = await cell.innerText();
  page.on('pageerror', error => errors.push(error.message));
  await cell.click();
  await cell.locator('input').fill(typed);
  return { cell, errors, old };
}
const press = async (page, keys) => { for (const key of keys) await (/^\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key)); };
const inCell = (page, spot) => focused(page.locator(spot));
const closed = page => page.waitForFunction(() => !document.querySelector('.trip-list td input:not([type="checkbox"])'));   // Tab: ô đóng sau khi con trỏ đã sang ô kế

test('đơn giá lạ, gõ theo đà không ghi: Tab, Enter, phím cách, gõ tiếp hai ô phí, ở ô lẫn ở câu hỏi; số vẫn chờ, Delete mới bỏ và trả giá cũ', async () => {
  const runs = [['38', 'Tab', 'Enter'], ['0', 'Tab', 'Enter'], ['45000000000000', 'Tab', 'Enter'], ['38', 'Tab', 'Space'], ['38', 'Shift+Tab', 'Escape'],
    ['38', 'Tab', 'Tab', 'Enter'], ['38', 'Tab', 'Tab', 'Space'], ['38', 'Enter', 'Tab', 'Enter'], ['38', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Escape'],
    ['38', 'Tab', '500000', 'Tab', '300000', 'Enter']];
  // Sau khi quay lại ô chờ: chỉ → rồi Enter hay phím cách ngay sau đó mới là câu trả lời, các cách dưới đây thì không.
  const answers = [['Enter', 'Enter'], ['Enter', 'Tab'], ['Space', 'Enter', 'Escape'], ['ArrowRight', 'ArrowUp', 'Enter', 'Escape'], ['ArrowRight', 'Tab', 'Enter'], ['ArrowRight', 'ArrowLeft', 'Enter', 'Escape'],
    ['ArrowRight', 'Escape', 'Enter']];
  for (const spot of [TRIP, LEGACY]) for (const [index, [typed, ...keys]] of runs.entries()) await withPage(async ({ page, world }) => {
    const { cell, errors, old } = await odd(page, spot, typed), again = answers[index % answers.length], name = `${spot} ${typed} ${keys.join(' ')} | ${again.join(' ')}`;
    const waits = `${Number(typed).toLocaleString('vi-VN')} ?`;
    await press(page, keys);
    await press(page, ['Escape', 'Escape']);   // đóng khung phụ phí mà Enter hay phím cách ở ô Khác vừa mở
    await closed(page);
    assert.equal(await shown(page, spot), waits, name);
    await tripCell(page, 'carrier').focus();   // Shift+Tab từ ô đang gõ dừng ở chính ô đó: đứng chỗ khác trước rồi mới bấm vào
    await cell.click();
    assert.equal(await page.locator('.price-ask').count(), 1, name);
    await press(page, [...again, 'Escape']);
    await closed(page);
    assert.equal(await shown(page, spot), waits, name);
    await cell.focus();
    await press(page, ['Delete']);
    assert.equal(await cell.innerText(), old, name);
    await settled(page);
    assert.deepEqual([writes(world).length, errors], [0, []], name);
  });
});

test('đơn giá lạ, chuột và đổi cửa sổ: bấm lại vào ô là sửa số, bấm đúp hay bấm hai lần chậm ở ô khác, Ctrl+Z, Tab qua câu hỏi, sang cửa sổ khác đều không ghi', async () => {
  const ways = {
    'bấm lại vào ô rồi gõ thêm': async (page, cell, spot) => {
      await page.keyboard.press('Enter');
      await cell.click();
      await cell.click();
      assert.equal(await page.locator('.price-ask').count(), 0);
      await press(page, ['Control+a', '5', 'Tab']);
      assert.equal(await shown(page, spot), '5 ?', 'số mới thay số cũ');
      await cell.click();
      assert.match(await page.locator('.price-ask').innerText(), /^Giá chỉ 5 đ\?/, 'hỏi theo số mới, không còn nút Ghi số cũ');
    },
    'bấm lại vào ô rồi Esc': async (page, cell, spot) => {
      await page.keyboard.press('Enter');
      await cell.click();
      await cell.click();
      await page.keyboard.press('Escape');
      assert.equal(await shown(page, spot), '38 ?');
    },
    'bấm đúp ô chờ': async (page, cell) => {
      await page.keyboard.press('Enter');
      await cell.dblclick();
      assert.equal(await cell.locator('input').inputValue(), '38', 'cú thứ hai mở ô để sửa');
      await page.keyboard.press('Escape');
    },
    'bấm sang ô giá hàng dưới, chờ rồi bấm lại': async (page, cell, spot) => {
      const box = await cell.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height * 1.5 + 8;
      await page.mouse.click(x, y);
      await page.waitForTimeout(700);
      await page.mouse.click(x, y);
      assert.deepEqual([await shown(page, spot), await page.locator('.price-ask').count()], ['38 ?', 0]);
      await page.keyboard.press('Escape');
    },
    'sang cửa sổ khác lúc câu hỏi đang mở rồi quay lại': async (page, cell, spot) => {
      await page.keyboard.press('Enter');
      await cell.click();
      await page.evaluate(() => { document.hasFocus = () => false; window.dispatchEvent(new FocusEvent('blur')); });
      await page.evaluate(() => { delete document.hasFocus; window.dispatchEvent(new FocusEvent('focus')); });
      assert.deepEqual([await page.locator('.price-ask').count(), await inCell(page, spot)], [1, true]);
    },
    'mở ô chờ, gõ số khác rồi Ctrl+Z, rời ô': async (page, cell) => {
      await press(page, ['Enter']);
      await cell.click();
      await press(page, ['Enter', '9', 'Control+z']);
      assert.equal(await cell.locator('input').inputValue(), '38', 'lượt hoàn tác có tác dụng thật');
      await press(page, ['Tab']);
    },
    'Tab từ ô chờ đi tiếp, không dừng ở nút của câu hỏi': async (page, cell) => {
      await page.keyboard.press('Enter');
      await cell.click();
      await page.keyboard.press('Tab');
      assert.deepEqual([await page.locator('.price-ask').count(), await page.evaluate(() => Boolean(document.activeElement.closest('td')))], [0, true]);
    },
  };
  for (const spot of [TRIP, LEGACY]) for (const [name, act] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    const { cell, errors } = await odd(page, spot);
    await act(page, cell, spot);
    await settled(page);
    assert.deepEqual([writes(world).length, errors], [0, []], `${spot} ${name}`);
  });
});

// Hộp hỏi đứng ngang giữa ô, bên trái hoặc bên phải.
const beside = page => page.evaluate(spot => {
  const at = document.querySelector(spot).getBoundingClientRect(), box = document.querySelector('.price-ask').getBoundingClientRect();
  return { top: at.top, off: Math.round(box.top + box.height / 2 - at.top - at.height / 2), gap: Math.round(Math.max(box.left - at.right, at.left - box.right)), inside: box.left >= 0 && box.right <= innerWidth,
    seen: getComputedStyle(document.querySelector('.price-ask')).visibility === 'visible' };
}, CELL);
const frames = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
test('đơn giá lạ, cuộn trang: hộp hỏi đi theo ô, ẩn khi ô trôi khỏi bảng; đổi cỡ cửa sổ vẫn nằm trong màn', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  const { cell } = await odd(page, TRIP), scroll = async top => { await page.evaluate(by => window.scrollBy({ top: by, behavior: 'instant' }), top); await frames(page); };
  await page.keyboard.press('Enter');
  await cell.click();
  const before = await beside(page);
  await scroll(20);
  const after = await beside(page);
  assert.notEqual(after.top, before.top);
  await page.setViewportSize({ width: 1000, height: 420 });
  await frames(page);
  const small = await beside(page);
  assert.deepEqual([before, after, small].map(({ off, gap, inside, seen }) => [off, gap, inside, seen]), [[0, 10, true, true], [0, 10, true, true], [0, 10, true, true]]);
}, world => { world.trips.push(...[31, 32, 33, 34, 35, 36, 37, 38].map(id => ({ ...world.trips[0], id, container: `DEMU00000${id}`, event_date: '2026-09-28' }))); }));

test('đơn giá lạ, sang sửa ô chữ khác cùng hàng rồi thôi: số vẫn chờ, quay lại ô sửa đúng giá thì lưu được', async () => {
  for (const [spot, other] of [[TRIP, 'tr[data-row="trip-11"] .info-edit[data-field="carrier"]'], [LEGACY, '.info-edit[data-kind="legacy"][data-id="21"][data-field="container"]']])
    await withPage(async ({ page, world }) => {
      const { cell, errors } = await odd(page, spot);
      await page.locator(other).click();
      await page.locator(`${other} input`).press('Escape');
      assert.equal(await shown(page, spot), '38 ?', `${spot}: ô khác đóng thì không kéo theo số chờ`);
      await cell.click();
      await press(page, ['38000000', 'Enter']);
      await settled(page);
      assert.deepEqual([writes(world).map(([, body]) => body.unit_price_vnd ?? body.value), errors], [['38000000'], []], spot);
    });
});

test('đơn giá lạ, cố ý ghi bằng bàn phím: phím → sang nút Ghi rồi Enter; giá thường rồi Tab vẫn lưu ngay và sang ô kế', async () => {
  for (const spot of [TRIP, LEGACY]) await withPage(async ({ page, world }) => {
    const { cell } = await odd(page, spot);
    await press(page, ['Tab']);
    await cell.focus();
    await press(page, ['ArrowRight', 'ArrowRight']);
    assert.equal(await page.evaluate(() => document.activeElement?.className), 'price-yes', 'giữ phím → vẫn đứng ở nút Ghi, không nhảy qua lại');
    await press(page, ['ArrowLeft']);
    assert.equal(await inCell(page, spot), true, 'phím khác thì về ô');
    await press(page, ['ArrowRight', 'Enter']);
    await settled(page);
    assert.deepEqual(writes(world).map(([, body]) => body.unit_price_vnd ?? body.value), ['38'], spot);
  });
  await withPage(async ({ page, world }) => {
    const { cell } = await odd(page, TRIP, '38500000');
    await page.keyboard.press('Tab');
    assert.equal(await cell.locator('input').count(), 0);
    assert.equal(await page.evaluate(() => Boolean(document.activeElement?.matches('td.fee'))), true);
    await settled(page);
    assert.deepEqual(writes(world).map(([, body]) => body.unit_price_vnd), ['38500000']);
  });
});

// Chuyến 11 có phụ phí 200.000; giá còn chờ thì gõ phụ phí mới. Lệnh giá gửi kèm phụ phí, nên phải là số mới.
const FEE_WHILE_WAITING = {
  'phí lưu xong rồi bấm Vẫn ghi': async ({ page, fee, cell, yes }) => {
    await fee.press('Enter');
    await settled(page);
    await cell.click();
    await yes.click();
    return '38';
  },
  'phí lưu xong rồi sửa lại giá': async ({ page, fee, cell }) => {
    await fee.press('Enter');
    await settled(page);
    await cell.click();
    await page.keyboard.type('45000000');
    await page.keyboard.press('Enter');
    return '45000000';
  },
  'gõ phí xong bấm thẳng ô giá rồi Vẫn ghi': async ({ cell, yes }) => {
    await cell.click();
    await yes.click();
    return '38';
  },
};
const GIA_50 = { state: 'value', vnd: '50000000', month: '2026-09' };   // số đã thấy kèm lệnh giá chuyến 11 ở đường nhập mới
const priceSaw = world => posts(world).find(([path]) => path.endsWith('/price'))[1].saw;
for (const [name, act] of Object.entries(FEE_WHILE_WAITING)) {
  test(`đơn giá lạ, gõ phụ phí cùng chuyến khi giá còn chờ, ${name}: lưu giá không trả phụ phí về số cũ`, async () => withPage(async ({ page, world }) => {
    const cell = page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]');
    await cell.focus();
    await page.keyboard.type('38');
    await page.keyboard.press('Enter');
    await page.locator('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]').click();
    const fee = page.locator('.fee-own-input');
    await fee.fill('700000');
    const price = await act({ page, fee, cell, yes: page.locator('.price-yes') });
    await page.waitForFunction(() => !document.querySelector('.price-ask,.price-held,td.editable input'));
    await settled(page);
    const sent = posts(world).filter(([path]) => path === '/api/v7/trips/price').map(([, body]) => [body.unit_price_vnd, body.other_fee_vnd]);
    // Đường nhập mới: lệnh giá mang số đã thấy, không mang phụ phí; máy chủ giữ phụ phí đang có.
    assert.deepEqual(sent, [[price, nhapLoi ? undefined : '700000']]);
    if (nhapLoi) assert.deepEqual(posts(world).find(([path]) => path === '/api/v7/trips/price')[1].saw, GIA_50);
    assert.deepEqual([world.trips[0].unit_price_vnd, world.trips[0].other_fee_vnd], [price, '700000']);
  }, world => {
    const [first] = world.trips;
    world.feeColumns = [1];
    world.todayMonth = '2026-09-01';
    world.trips = [{ ...first, fee_lines: [{ id: 701, fee_type_id: 1, amount_vnd: '200000', note: null }], other_fee_vnd: '200000', amount_vnd: '50200000' }];
  }));
}

const fourTrips = world => {
  const [first] = world.trips;
  world.feeColumns = [1];
  world.todayMonth = '2026-09-01';
  world.trips = [first, ...[12, 13, 14].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}` }))];
};
// Gõ hết cột rồi quay lên thì trả lời xong câu này, con trỏ tới ngay ô chờ của chuyến dưới: câu hỏi mới hiện dưới đúng cú bấm vừa rồi. Bấm lại chỗ đó (bấm đúp, hay bấm chậm vì tưởng
// chưa ăn) không phải đồng ý. Thử mọi góc của nút. page.mouse.click luôn là một cú bấm rời (detail 1), như người bấm chậm.
test('hai chuyến liền nhau có giá chờ, bấm hai lần chậm ở bất kỳ chỗ nào của nút Vẫn ghi: chuyến dưới không ghi theo; đưa chuột đi rồi quay lại bấm thì ghi', async () => {
  for (const width of [1280, 1920]) for (const [px, py] of [[0.5, 0.5], [0.1, 0.9], [0.9, 0.9], [0.5, 0.97]]) await withPage(async ({ page, world }) => {
    await page.setViewportSize({ width, height: 800 });
    const cell = id => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`), name = `${width} ${px} ${py}`;
    await cell(12).focus();
    await press(page, ['38', 'Enter', '39', 'Enter', '51000000', 'Enter']);
    await settled(page);
    await cell(12).click();
    await page.locator('.price-yes').waitFor();
    const box = await page.locator('.price-yes').boundingBox(), at = [box.x + box.width * px, box.y + box.height * py];
    await page.mouse.click(...at);
    assert.deepEqual([await focused(cell(13)), await page.locator('.price-ask').count()], [true, 1], name);
    await page.waitForTimeout(700);
    await page.mouse.click(at[0] + 3, at[1] + 2);   // tay không đứng yên hẳn
    await settled(page);
    assert.deepEqual(writes(world).map(([, body]) => body.unit_price_vnd), ['51000000', '38'], name);
    await cell(14).focus();
    await cell(13).click();
    const next = await page.locator('.price-yes').boundingBox();
    await page.mouse.move(next.x, next.y - 200);
    await page.mouse.click(next.x + next.width / 2, next.y + next.height / 2);
    await settled(page);
    assert.deepEqual(writes(world).map(([, body]) => body.unit_price_vnd), ['51000000', '38', '39'], `${name}: bấm có chủ ý`);
  }, fourTrips);
});

test('đơn giá lạ, băng "Thử lại" đẩy bảng xuống khi đang hỏi: hộp hỏi đi theo ô', async () => withPage(async ({ page }) => {
  const { cell } = await odd(page, TRIP);
  await page.keyboard.press('Enter');
  await cell.click();
  await page.locator('#app').evaluate(root => { const band = document.createElement('div'); band.style.height = '56px'; root.prepend(band); });
  await frames(page);
  assert.equal((await beside(page)).off, 0);
}));

// Máy chủ từ chối phụ phí rồi lượt đọc lại sổ cũng lỗi, sau đó sống lại: sổ về đúng số máy chủ gửi lần cuối, gõ tiếp bình thường.
const refused = (world, act) => withPage(async ({ page }) => {
  let down = false;
  await page.route(/\/api\/v7\/(ledger|fees|trips)/, route => (down
    ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"UNAVAILABLE","message":"Máy chủ đang bận."}' }) : route.continue()));
  const fee = id => page.locator(`td.fee.own[data-fee-target="trip:${id}"][data-fee-type="1"]`);
  const type = async values => { for (const value of values) await press(page, [value, 'Enter']); };
  await fee(11).click();
  down = true;
  await type(['700000']);
  await settled(page);
  down = false;
  assert.match(await page.locator('.cn-toast .live-notice').innerText(), /^Chưa lưu .*Máy chủ đang bận/);
  await act({ page, fee, type });
  await settled(page);
}, w => {
  fourTrips(w);
  if (world.fee) Object.assign(w.trips[0], { fee_lines: [{ id: 701, fee_type_id: 1, amount_vnd: world.fee, note: null }], other_fee_vnd: world.fee, amount_vnd: '50200000' });
  world.now = w;
});
const saved = world => posts(world.now).filter(([path]) => /price|fees/.test(path)).map(([path, body]) => (path.endsWith('/price')
  ? ['giá', body.trip_id, body.unit_price_vnd, body.other_fee_vnd] : ['phí', body.target.trip_id, body.amount_vnd]));

test('phụ phí bị từ chối mà sổ không đọc lại được: ô về số cũ, giá gõ sau đó kèm phụ phí của sổ', async () => {
  const world = { fee: '200000' };
  await refused(world, async ({ page, type }) => {
    // Đường nhập mới (giao thức mục 10): số chưa lưu đứng tại ô, cạnh số của sổ.
    if (nhapLoi) await page.waitForFunction(() => /^700\.000\s*chưa lưu · sổ đang có 200\.000/.test(document.querySelector('td.fee.own[data-fee-target="trip:11"]')?.textContent ?? ''));
    else await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"]')?.textContent === '200.000');
    await page.locator('td.editable[data-trip="11"]').focus();
    await type(['45000000']);
  });
  // Đường nhập mới: lệnh giá mang số đã thấy và không mang phụ phí, nên không đụng được khoản đang có.
  assert.deepEqual(saved(world), [['giá', 11, '45000000', nhapLoi ? undefined : '200000']]);
  if (nhapLoi) {
    assert.deepEqual(posts(world.now).find(([path]) => path.endsWith('/price'))[1].saw, { state: 'value', vnd: '50000000', month: '2026-09' });
    assert.equal(world.now.trips[0].other_fee_vnd, '200000');
  }
});

test('phụ phí bị từ chối mà sổ không đọc lại được: gõ phụ phí liền nhau xuống cột thì mỗi số vào đúng chuyến, không dính nhau', async () => {
  const world = {};
  await refused(world, async ({ fee, type }) => { await fee(11).click(); await type(['300000', '400000', '500000']); });
  assert.deepEqual(saved(world), [['phí', 11, '300000'], ['phí', 12, '400000'], ['phí', 13, '500000']]);
});

// Chỉ một lệnh bị từ chối, lượt đọc lại sổ chậm: số gõ trong lúc chờ từng bị chặn ở ô, số kế tiếp gõ dính vào (300.000.400.000).
test('phụ phí bị từ chối, sổ đang đọc lại chậm: gõ tiếp xuống cột thì mỗi số vào đúng chuyến, giá không kèm số bị từ chối, câu "Chưa lưu" ở lại', async () => withPage(async ({ page, world }) => {
  const fee = id => page.locator(`td.fee.own[data-fee-target="trip:${id}"][data-fee-type="1"]`);
  let free, reading;
  const gate = new Promise(done => { free = done; }), held = new Promise(done => { reading = done; });
  await page.route(url => url.pathname === '/api/v7/ledger', async route => { reading(); await gate; await route.continue(); });
  world.failNext = { error: 'INVALID_TRIP_INPUT', message: 'Số thử bị từ chối.' };
  await fee(11).click();
  await press(page, ['700000', 'Enter']);
  await held;
  await press(page, ['300000', 'Enter', '400000', 'Enter']);   // tiêu điểm đã xuống chuyến 12
  await page.locator('td.editable[data-trip="11"]').focus();
  await press(page, ['45000000', 'Enter']);
  assert.equal(await page.locator('td.fee.own .cell-error').count(), 0);
  free();
  await settled(page);
  assert.deepEqual(saved({ now: world }), [['phí', 11, '700000'], ['phí', 12, '300000'], ['phí', 13, '400000'], ['giá', 11, '45000000', nhapLoi ? undefined : null]]);
  if (nhapLoi) assert.deepEqual(priceSaw(world), GIA_50);
  // Đường nhập mới (giao thức mục 10): số bị từ chối đứng tại ô, ghi rõ chưa lưu, cạnh số của sổ.
  assert.deepEqual([await fee(11).innerText(), await fee(12).innerText(), await fee(13).innerText()],
    [nhapLoi ? '700.000\nchưa lưu · sổ đang có trống\n×' : '', '300.000', '400.000']);
  assert.match(await page.locator('.cn-toast .live-notice').innerText(), /^Chưa lưu .*Số thử bị từ chối\.$/);
  assert.equal(await page.locator('.cn-toast').isVisible(), true);
}, fourTrips));

// Lượt đọc sổ của nút Làm mới bắt đầu trước khi gõ, về muộn sau khi phụ phí đã lưu: bản cũ đó từng đè lên, giá gõ kế tiếp gửi phụ phí trống.
test('bấm Làm mới lúc mạng chậm rồi gõ phụ phí và giá cùng chuyến: bản sổ cũ về muộn không xóa phụ phí vừa lưu', async () => withPage(async ({ page, world }) => {
  const fee = page.locator('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]'), holds = [];
  await fee.waitFor();
  await page.route(url => url.pathname === '/api/v7/ledger', async route => {
    const response = await route.fetch(), body = await response.text();   // máy chủ đọc sổ ngay, câu trả lời về muộn
    await new Promise(done => holds.push(done));
    await route.fulfill({ response, body });
  });
  const until = async ready => { for (let i = 0; i < 100 && !ready(); i += 1) await page.waitForTimeout(20); assert.equal(ready(), true); };
  await page.getByRole('button', { name: /Làm mới/ }).first().click();
  await until(() => holds.length === 1);
  await fee.click();
  await press(page, ['300000', 'Enter']);
  await until(() => holds.length === 2);   // phụ phí đã lưu, lượt đọc lại sau lưu cũng đang giữ
  holds[0]();
  await page.waitForTimeout(100);
  await page.locator('td.editable[data-trip="11"]').focus();
  await press(page, ['45000000', 'Enter']);
  await page.unroute(url => url.pathname === '/api/v7/ledger').catch(() => {});
  const timer = setInterval(() => holds.forEach(done => done()), 20);
  await settled(page);
  clearInterval(timer);
  assert.deepEqual(saved({ now: world }), [['phí', 11, '300000'], ['giá', 11, '45000000', nhapLoi ? undefined : '300000']]);
  if (nhapLoi) assert.deepEqual(priceSaw(world), GIA_50);
  assert.equal(world.trips.find(trip => trip.id === 11).other_fee_vnd, '300000');
}, fourTrips));

test('phụ phí bị từ chối mà sổ không đọc lại được: gõ lại đúng số đó thì ghi được, một lần, kể cả khi đã gõ giá trước', async () => {
  const world = {};
  await refused(world, async ({ page, fee, type }) => {
    await page.locator('td.editable[data-trip="11"]').focus();
    await type(['45000000']);
    await fee(11).click();
    await type(['700000']);
  });
  assert.deepEqual(saved(world), [['giá', 11, '45000000', nhapLoi ? undefined : null], ['phí', 11, '700000']]);
  if (nhapLoi) assert.deepEqual(priceSaw(world.now), GIA_50);
  assert.equal(world.now.trips[0].other_fee_vnd, '700000');
});

test('đơn giá lạ, câu hỏi mở bằng phím lúc chuột đang nằm sẵn ở chỗ nút Vẫn ghi: bấm một lần là ghi', async () => withPage(async ({ page, world }) => {
  const { cell } = await odd(page, TRIP, '800000');
  await page.keyboard.press('Enter');
  await cell.click();
  const { x, y, width, height } = await page.locator('.price-yes').boundingBox();
  await press(page, ['Escape']);
  await page.mouse.move(x + width / 2, y + height / 2);
  await cell.focus();
  await page.mouse.click(x + width / 2, y + height / 2);
  await settled(page);
  assert.deepEqual(writes(world).map(([, body]) => body.unit_price_vnd), ['800000']);
}));
