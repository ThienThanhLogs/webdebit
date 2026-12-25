/* Trình duyệt (Playwright): gõ xong hiện ngay như Sheet, lệnh ghi nền theo hàng đợi (NHAP-NHANH-01, specs/nhap-nhanh-01.md).
 * Lệnh ghi bị giữ tới khi test cho đi, để thấy ô hiện trước khi máy chủ trả lời. Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, tripCell, posts, settled } = require('./so-khach-v7-browser-world');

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
  assert.deepEqual(order.slice(first, last + 1), ['ghi', 'ghi', 'ghi'], 'không đọc lại sổ giữa các lệnh ghi');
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

// F1 audit 23/11: ô Đơn giá tính bằng đồng, Việc cần làm nhập triệu: "45" ở đây là 45 đồng. Hỏi tại chỗ trước khi gửi.
test('đơn giá gõ 45 (dưới 1.000.000 đ): hỏi ngắn cạnh ô, chưa gửi; Sửa lại giữ ô với số đã gõ', async () => withPage(async ({ page, world }) => {
  const cell = page.locator('td.editable[data-trip="11"]');
  await cell.focus();
  await page.keyboard.type('45');
  assert.equal(await cell.innerText(), '', 'đang gõ thì cạnh ô không có chữ nhắc nào');
  await page.keyboard.press('Enter');
  const ask = page.locator('.price-ask');
  await ask.waitFor();
  assert.deepEqual(await ask.evaluate(box => [...box.children].map(part => part.textContent)), ['Giá chỉ 45 đ?', 'Sửa lại', 'Vẫn ghi']);
  // Hộp nổi: bảng không nhảy. Dưới ô giá là câu hỏi, không phải nút "Vẫn ghi".
  assert.deepEqual(await cell.evaluate(td => {
    const at = td.getBoundingClientRect(), box = document.querySelector('.price-ask').getBoundingClientRect(), yes = document.querySelector('.price-yes').getBoundingClientRect();
    return { row: Math.round(td.closest('tr').getBoundingClientRect().height), below: box.top >= at.bottom, near: box.top - at.bottom < 12, yesAside: yes.left >= at.right, odd: td.classList.contains('price-odd') };
  }), { row: 35, below: true, near: true, yesAside: true, odd: true });
  assert.equal(writes(world).length, 0, 'chưa gửi lệnh nào');
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'price-no', 'nút an toàn lấy tiêu điểm');
  await page.locator('.price-no').click();
  assert.equal(await page.locator('.price-ask,.price-odd').count(), 0);
  assert.equal(await cell.locator('input').inputValue(), '45', 'ô vẫn mở với số đã gõ');
  assert.equal(writes(world).length, 0);
  await page.keyboard.press('End');
  await page.keyboard.type('000000');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.price-ask').count(), 0, '45.000.000 nằm trong khoảng, không hỏi');
  await settled(page);
  assert.deepEqual(writes(world).map(([path, body]) => [path, body.unit_price_vnd]), [['/api/v7/trips/price', '45000000']]);
}));

test('đơn giá gõ 45 rồi chọn Vẫn ghi: lệnh gửi đúng 45; trên 1 tỷ cũng hỏi', async () => withPage(async ({ page, world }) => {
  const cell = page.locator('td.editable[data-trip="11"]');
  await cell.focus();
  await page.keyboard.type('45000000000000');
  await page.keyboard.press('Enter');
  assert.match(await page.locator('.price-ask').innerText(), /^Giá tới 45\.000\.000\.000\.000 đ\?/);
  assert.equal(writes(world).length, 0);
  await page.locator('.price-no').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('45');
  await page.keyboard.press('Enter');
  await page.locator('.price-ask').waitFor();
  await page.locator('.price-yes').click();
  await settled(page);
  assert.deepEqual(writes(world).map(([path, body]) => [path, body.unit_price_vnd]), [['/api/v7/trips/price', '45']]);
}));

// Lệnh trước ghi xong thì sổ vẽ lại. Trước 24/12/2026 lần vẽ đó xóa luôn câu hỏi về giá vừa gõ, tiêu điểm rơi ra ngoài bảng.
test('lệnh trước ghi xong lúc đang hỏi giá lạ: câu hỏi còn nguyên; Enter theo đà về ô đang gõ, đồng ý thì ghi đúng một lần', async () => {
  for (const agree of [false, true]) await withPage(async ({ page, world }) => {
    const release = await hold(page), cell = page.locator('td.editable[data-trip="11"]'), ask = page.locator('.price-ask');
    await tripCell(page, 'carrier').click();
    await page.locator('.info-input').fill('Tàu 1');
    await page.keyboard.press('Enter');
    await cell.focus();
    await page.keyboard.type('38');
    await page.keyboard.press('Enter');
    await ask.waitFor();
    const reread = page.waitForResponse(reply => new URL(reply.url()).pathname === '/api/v7/ledger');
    release();
    await reread;
    await page.waitForTimeout(400);   // hơn một nhịp hẹn vẽ lại (300 ms)
    assert.deepEqual([await ask.count(), await page.evaluate(() => document.activeElement?.className)], [1, 'price-no']);
    if (agree) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    if (!agree) {
      assert.equal(await cell.locator('input').inputValue(), '38');
      await page.keyboard.press('Escape');
    }
    await settled(page);
    await page.waitForFunction(() => !document.querySelector('.price-ask,td.editable input'));
    assert.deepEqual(writes(world).map(([path, body]) => [path.split('/').at(-1), body.value ?? body.unit_price_vnd, body.expected_version]),
      [['info', 'Tàu 1', 1], ...(agree ? [['price', '38', 2]] : [])]);
    assert.match(await cell.innerText(), agree ? /^38$/ : /^50\.000\.000$/);
  });
});

// Câu hỏi giá lạ chỉ nhận lời đồng ý cố ý. Tab, Enter là đà gõ cả hàng (giá, phí, phí…), nên không được chạm tới nút Ghi.
const TRIP = 'td.editable[data-trip="11"]', LEGACY = '.info-edit[data-kind="legacy"][data-id="21"][data-field="unit_price_vnd"]';
const focused = page => page.evaluate(() => document.activeElement?.className);
async function odd(page, spot, typed = '38') {
  const cell = page.locator(spot), errors = [], old = await cell.innerText();
  page.on('pageerror', error => errors.push(error.message));
  await cell.click();
  await cell.locator('input').fill(typed);
  return { cell, errors, old };
}
const press = async (page, keys) => { for (const key of keys) await (/^\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key)); };

test('đơn giá lạ, gõ theo đà không ghi: Tab, Enter, phím cách, gõ tiếp hai ô phí; Esc về ô với số đã gõ, Esc nữa trả giá cũ', async () => {
  const runs = [['38', 'Tab', 'Enter'], ['0', 'Tab', 'Enter'], ['45000000000000', 'Tab', 'Enter'], ['38', 'Tab', 'Space'], ['38', 'Shift+Tab', 'Enter'],
    ['38', 'Tab', 'Tab', 'Enter'], ['38', 'Tab', 'Tab', 'Space'], ['38', 'Enter', 'Tab', 'Enter'], ['38', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Enter'],
    ['38', 'Tab', '500000', 'Tab', '300000', 'Enter'],
    // phím → để về cuối số rồi gõ nốt sáu số 0: phím nào không phải câu trả lời thì về lại "Sửa lại"
    ['38', 'Enter', 'ArrowRight', '000000', 'Enter'], ['38', 'Tab', 'ArrowRight', 'Tab', 'Enter'], ['38', 'Enter', 'ArrowRight', 'Backspace', 'Enter']];
  for (const spot of [TRIP, LEGACY]) for (const [typed, ...keys] of runs) await withPage(async ({ page, world }) => {
    const { cell, errors, old } = await odd(page, spot, typed), name = `${spot} ${typed} ${keys.join(' ')}`;
    await press(page, keys.slice(0, -1));
    assert.equal(await focused(page), 'price-no', name);
    await press(page, keys.slice(-1));
    assert.equal(await page.locator('.price-ask').count(), 0, name);
    assert.equal(await cell.locator('input').inputValue(), typed, name);
    await press(page, ['Enter', 'Escape']);
    assert.equal(await cell.locator('input').inputValue(), typed, `${name}: Esc ở câu hỏi về lại ô`);
    await press(page, ['Escape']);
    assert.equal(await cell.innerText(), old, name);
    await settled(page);
    assert.deepEqual([writes(world).length, errors], [0, []], name);
  });
});

test('đơn giá lạ, chuột và đổi cửa sổ: bấm lại vào ô là đóng câu hỏi, bấm đúp trúng nút Vẫn ghi, bấm hai lần chậm ở ô giá hàng dưới hay Tab vào câu hỏi không ghi', async () => {
  const ways = {
    'bấm lại vào ô rồi gõ thêm': async (page, cell) => {
      await page.keyboard.press('Enter');
      await cell.locator('input').click();
      assert.equal(await page.locator('.price-ask').count(), 0);
      await press(page, ['Control+a', '5', 'Tab']);
      assert.match(await page.locator('.price-ask').innerText(), /^Giá chỉ 5 đ\?/, 'hỏi lại theo số mới, không còn nút Ghi số cũ');
    },
    'bấm lại vào ô rồi Esc': async (page, cell) => {
      await page.keyboard.press('Enter');
      await cell.locator('input').click();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.price-ask').count(), 0);
    },
    'bấm đúp chỗ nút Ghi sắp hiện': async page => {
      await page.keyboard.press('Enter');
      const box = await page.locator('.price-yes').boundingBox();
      await press(page, ['Escape']);
      await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
      assert.equal(await page.locator('.price-ask').count(), 1);
    },
    // Hộp hiện dưới con trỏ và che ô vừa bấm: người ta bấm lại đúng chỗ đó, không nhanh như bấm đúp.
    'bấm sang ô giá hàng dưới, chờ rồi bấm lại': async (page, cell) => {
      const box = await cell.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height * 1.5 + 8;
      await page.mouse.click(x, y);
      await page.waitForTimeout(700);
      await page.mouse.click(x, y);
      assert.deepEqual([await page.locator('.price-ask').count(), await focused(page)], [1, 'price-no']);
    },
    'đổi cửa sổ rồi quay lại gõ tiếp': async (page, cell) => {
      await cell.locator('input').evaluate(input => input.dispatchEvent(new FocusEvent('blur')));
      await press(page, ['000000', 'Tab', 'Enter']);
    },
    'Ctrl+Z khi đang hỏi rồi bấm Ghi: số trong ô không còn là số đã hỏi': async (page, cell) => {
      await press(page, ['Escape', '38', 'Enter', 'Control+z']);   // gõ đè lên ô đang đứng: chữ số đầu do trang điền nên hoàn tác còn lại "3"
      assert.notEqual(await cell.locator('input').inputValue(), '38', 'lượt hoàn tác có tác dụng thật');
      await page.locator('.price-yes').click();
    },
    'Tab từ bảng vào câu hỏi': async page => {
      await page.keyboard.press('Enter');
      await page.locator('.price-ask').evaluate(ask => [...document.querySelectorAll('button,a[href],input,[tabindex="0"]')]
        .filter(el => el.getClientRects().length && ask.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING).at(-1).focus());
      await page.keyboard.press('Tab');
      assert.equal(await focused(page), 'price-no');
      await press(page, ['Escape']);
      assert.notEqual(await focused(page), 'price-yes');
    },
  };
  for (const spot of [TRIP, LEGACY]) for (const [name, act] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    const { cell, errors } = await odd(page, spot);
    await act(page, cell);
    await settled(page);
    assert.deepEqual([writes(world).length, errors], [0, []], `${spot} ${name}`);
  });
});

test('đơn giá lạ, cuộn trang: hộp hỏi đi theo ô; đổi cỡ cửa sổ vẫn nằm trong màn', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  const { cell } = await odd(page, TRIP);
  await page.keyboard.press('Enter');
  const seen = () => cell.evaluate(td => {
    const at = td.getBoundingClientRect(), box = document.querySelector('.price-ask').getBoundingClientRect();
    return { top: at.top, gap: Math.round(Math.min(Math.abs(box.top - at.bottom), Math.abs(at.top - box.bottom))), inside: box.left >= 0 && box.right <= innerWidth };
  });
  const before = await seen();
  await page.evaluate(() => window.scrollBy({ top: 60, behavior: 'instant' }));
  await page.waitForFunction(top => document.querySelector('.price-odd').getBoundingClientRect().top !== top, before.top);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const after = await seen();
  await page.setViewportSize({ width: 1000, height: 420 });
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert.deepEqual([before.gap, after.gap, before.inside, (await seen()).inside], [8, 8, true, true]);
}));

test('đơn giá lạ, sang sửa ô chữ khác cùng hàng rồi thôi: câu hỏi còn đó, quay lại ô sửa đúng giá thì lưu được', async () => {
  for (const [spot, other] of [[TRIP, 'tr[data-row="trip-11"] .info-edit[data-field="carrier"]'], [LEGACY, '.info-edit[data-kind="legacy"][data-id="21"][data-field="container"]']])
    await withPage(async ({ page, world }) => {
      const { cell, errors } = await odd(page, spot);
      await page.locator(other).click();
      await page.locator(`${other} input`).press('Escape');
      assert.equal(await page.locator('.price-ask').count(), 1, `${spot}: ô khác đóng thì không kéo theo câu hỏi về giá`);
      await cell.locator('input').click();
      await press(page, ['Control+a', '38000000', 'Enter']);
      await settled(page);
      assert.deepEqual([writes(world).map(([, body]) => body.unit_price_vnd ?? body.value), errors], [['38000000'], []], spot);
    });
});

test('đơn giá lạ, cố ý ghi bằng bàn phím: phím → sang nút Ghi rồi Enter; giá thường rồi Tab vẫn lưu ngay và sang ô kế', async () => {
  for (const spot of [TRIP, LEGACY]) await withPage(async ({ page, world }) => {
    await odd(page, spot);
    await press(page, ['Tab', 'ArrowRight', 'ArrowRight']);
    assert.equal(await focused(page), 'price-yes', 'giữ phím → vẫn đứng ở nút Ghi, không nhảy qua lại');
    await press(page, ['ArrowLeft']);
    assert.equal(await focused(page), 'price-no');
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

// Chuyến 11 có phụ phí 200.000; câu hỏi giá còn mở thì gõ phụ phí mới. Lệnh giá gửi kèm phụ phí, nên phải là số mới.
const FEE_WHILE_ASKING = {
  'phí lưu xong rồi bấm Vẫn ghi': async ({ page, fee, yes }) => {
    await fee.press('Enter');
    await settled(page);
    await yes.click();
    return '38';
  },
  'phí lưu xong rồi sửa lại giá': async ({ page, fee, cell }) => {
    await fee.press('Enter');
    await settled(page);
    await cell.click();
    await cell.locator('input').fill('45000000');
    await page.keyboard.press('Enter');
    return '45000000';
  },
  'gõ phí xong bấm thẳng Vẫn ghi': async ({ yes }) => {
    await yes.click();
    return '38';
  },
};
for (const [name, act] of Object.entries(FEE_WHILE_ASKING)) {
  test(`đơn giá lạ, gõ phụ phí cùng chuyến khi câu hỏi còn mở, ${name}: lưu giá không trả phụ phí về số cũ`, async () => withPage(async ({ page, world }) => {
    const cell = page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]');
    await cell.focus();
    await page.keyboard.type('38');
    await page.keyboard.press('Enter');
    await page.locator('.price-ask').waitFor();
    await page.locator('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]').click();
    const fee = page.locator('.fee-own-input');
    await fee.fill('700000');
    const price = await act({ page, fee, cell, yes: page.locator('.price-yes') });
    await page.waitForFunction(() => !document.querySelector('.price-ask,td.editable input'));
    await settled(page);
    const sent = posts(world).filter(([path]) => path === '/api/v7/trips/price').map(([, body]) => [body.unit_price_vnd, body.other_fee_vnd]);
    assert.deepEqual(sent, [[price, '700000']]);
    assert.deepEqual([world.trips[0].unit_price_vnd, world.trips[0].other_fee_vnd], [price, '700000']);
  }, world => {
    const [first] = world.trips;
    world.feeColumns = [1];
    world.todayMonth = '2026-09-01';
    world.trips = [{ ...first, fee_lines: [{ id: 701, fee_type_id: 1, amount_vnd: '200000', note: null }], other_fee_vnd: '200000', amount_vnd: '50200000' }];
  }));
}

// Hộp hỏi có thể hiện ngay dưới con trỏ, che ô vừa bấm (cột phí hàng dưới ở màn 1280 và 1920): bấm lại đúng chỗ đó để mở ô thì trúng nút "Vẫn ghi".
// Thử mọi góc của nút nên phủ mọi ô nằm dưới nó. page.mouse.click luôn là một cú bấm rời (detail 1), như người bấm chậm.
test('đơn giá lạ, bấm hai lần chậm ở bất kỳ chỗ nào nút Vẫn ghi sắp hiện: không ghi, Enter sau đó về lại ô; đưa chuột đi rồi quay lại bấm thì ghi', async () => {
  for (const [width, spot] of [[1280, TRIP], [1920, TRIP], [1280, LEGACY]]) await withPage(async ({ page, world }) => {
    await page.setViewportSize({ width, height: 800 });
    const { cell, errors, old } = await odd(page, spot);
    await page.keyboard.press('Enter');
    const { x, y, width: wide, height: tall } = await page.locator('.price-yes').boundingBox();
    await press(page, ['Escape', 'Escape']);
    for (const [px, py] of [[0.5, 0.5], [0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85]]) {
      await cell.focus();
      await page.keyboard.type('38');
      const at = [x + wide * px, y + tall * py], name = `${width} ${spot} ${px} ${py}`;
      await page.mouse.click(...at);
      await page.mouse.click(at[0] + 3, at[1] + 2);   // tay không đứng yên hẳn
      assert.deepEqual([await page.locator('.price-ask').count(), await focused(page)], [1, 'price-no'], name);
      await press(page, ['Enter']);
      assert.equal(await cell.locator('input').inputValue(), '38', name);
      await press(page, ['Escape']);
      assert.equal(await cell.innerText(), old, name);
    }
    await settled(page);
    assert.deepEqual([writes(world).length, errors], [0, []], `${width} ${spot}`);
    await cell.focus();
    await page.keyboard.type('38');
    await page.mouse.click(x + wide / 2, y + tall / 2);
    await page.mouse.move(x + wide / 2, y + tall * 3);
    await page.mouse.click(x + wide / 2, y + tall / 2);
    await settled(page);
    assert.deepEqual(writes(world).map(([, body]) => body.unit_price_vnd ?? body.value), ['38'], `${width} ${spot}: bấm có chủ ý`);
  });
});

test('đơn giá lạ, băng "Thử lại" đẩy bảng xuống khi đang hỏi: hộp hỏi đi theo ô', async () => withPage(async ({ page }) => {
  const { cell } = await odd(page, TRIP);
  await page.keyboard.press('Enter');
  await page.locator('#app').evaluate(root => { const band = document.createElement('div'); band.style.height = '56px'; root.prepend(band); });
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert.equal(await cell.evaluate(td => {
    const at = td.getBoundingClientRect(), box = document.querySelector('.price-ask').getBoundingClientRect();
    return Math.round(Math.min(Math.abs(box.top - at.bottom), Math.abs(at.top - box.bottom)));
  }), 8);
}));

const fourTrips = world => {
  const [first] = world.trips;
  world.feeColumns = [1];
  world.todayMonth = '2026-09-01';
  world.trips = [first, ...[12, 13, 14].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}` }))];
};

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
  await refused(world, async ({ page, fee, type }) => {
    await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"]')?.textContent === '200.000');
    assert.equal(await fee(11).innerText(), '200.000');
    await page.locator('td.editable[data-trip="11"]').focus();
    await type(['45000000']);
  });
  assert.deepEqual(saved(world), [['giá', 11, '45000000', '200000']]);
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
  assert.deepEqual(saved({ now: world }), [['phí', 11, '700000'], ['phí', 12, '300000'], ['phí', 13, '400000'], ['giá', 11, '45000000', null]]);
  assert.deepEqual([await fee(11).innerText(), await fee(12).innerText(), await fee(13).innerText()], ['', '300.000', '400.000']);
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
  assert.deepEqual(saved({ now: world }), [['phí', 11, '300000'], ['giá', 11, '45000000', '300000']]);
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
  assert.deepEqual(saved(world), [['giá', 11, '45000000', null], ['phí', 11, '700000']]);
  assert.equal(world.now.trips[0].other_fee_vnd, '700000');
});

test('đơn giá lạ, câu hỏi mở bằng phím Enter lúc chuột đang nằm sẵn ở chỗ nút Vẫn ghi: bấm một lần là ghi', async () => withPage(async ({ page, world }) => {
  const { cell } = await odd(page, TRIP, '800000');
  await page.keyboard.press('Enter');
  const { x, y, width, height } = await page.locator('.price-yes').boundingBox();
  await press(page, ['Escape', 'Escape']);
  await page.mouse.move(x + width / 2, y + height / 2);
  await cell.focus();
  await press(page, ['800000', 'Enter']);
  await page.mouse.click(x + width / 2, y + height / 2);
  await settled(page);
  assert.deepEqual(writes(world).map(([, body]) => body.unit_price_vnd), ['800000']);
}));
