/* Trình duyệt (Playwright): dán cả cột giá vào ô Đơn giá (GIA-O-01 phần B, specs/v7-o-gia-nhu-sheet.md).
 * Máy chủ giả giữ phiên bản sổ như API thật (lệnh sai phiên bản → STALE_LEDGER, lệnh đúng trả phiên bản mới). Dữ liệu giả. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, posts, focused, settled } = require('./so-khach-v7-browser-world');

// Ô vừa dán hiện số ngay, nên chữ trong ô chưa có nghĩa là lệnh đã đi hết: đợi `settled` (trang gửi và đọc lại xong) rồi mới đếm lệnh.
// Lệnh giá không mang phụ phí (giao thức mục 9) mà mang số đã thấy ở đúng ô lúc bấm Ghi (mục 4).
const seen = vnd => (typeof vnd === 'string' ? { state: 'value', vnd, month: '2026-09' } : { state: vnd === null ? 'null' : 'missing', month: '2026-09' });   // ô giá trống: 'null'; loại phí chưa có khoản: 'missing'
const priceBody = w => pricePosts(w).map(body => [body.trip_id, body.unit_price_vnd, 'other_fee_vnd' in body, body.saw, body.expected_version]);

// Tháng 9/2026 (mở): sổ gốc 21, 22; chuyến web 11 (50 triệu), 13 (chưa giá), 15 (40 triệu), 14 (chờ kiểm). Tổng còn nợ 100 triệu.
function world(w) {
  const trip = (id, date, extra) => ({ id, month: '2026-09-01', container: `DEMU00000${id}`, carrier: `Tàu ${id}`, event_date: date, origin: 'Nơi E',
    destination: 'Nơi F', unit_price_vnd: '40000000', other_fee_vnd: null, amount_vnd: '40000000', status: 'confirmed', is_missing_price: false,
    is_fee_only: false, editable: true, info_editable: true, deleted: false, ...extra });
  w.trips.push(trip(13, '2026-09-20', { unit_price_vnd: null, amount_vnd: null, is_missing_price: true }), trip(15, '2026-09-21'),
    trip(14, '2026-09-22', { status: 'pending_review', review_reason: 'WEB_DUPLICATE' }));
  w.total = '100000000';
}
// Sổ giả ở tháng 9/2026: để đó là tháng hiện tại cho hiện đủ cột phí trống (SO-GON-07, BO-KHOA-THANG-01).
function feeWorld(w, columns) {
  world(w);
  w.feeColumns = columns;
  w.todayMonth = '2026-09-01';
}
const price = (page, id) => page.locator(`td.editable[data-trip="${id}"]`);
const pricePosts = w => posts(w).filter(([path]) => path === '/api/v7/trips/price').map(([, body]) => body);
async function paste(page, id, text) {
  await price(page, id).focus();
  await page.evaluate(value => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
  await page.locator('.paste-review').waitFor();
}
const toast = page => page.locator('.cn-toast .live-notice');

test('một cột theo thứ tự: xem lại giá cũ → mới và nợ trước → sau, Thôi/Esc không gửi; Ghi gửi lần lượt, phiên bản nối tiếp', async () => withPage(async ({ page, world: w }) => {
  await paste(page, 11, '45000000\n30.000.000\n42,000,000\n47000000\n');
  const review = page.locator('.paste-review');
  const text = await review.innerText();
  assert.match(text, /Ghi giá cho 3 chuyến\?/);
  assert.match(text, /Tổng còn nợ 100\.000\.000 đ → 127\.000\.000 đ/);
  assert.match(text, /DEMU1234567 · 15\/09\/2026 · 50\.000\.000 đ → 45\.000\.000 đ\s*ghi đè giá đang có/);
  assert.match(text, /DEMU0000013 · 20\/09\/2026 · chưa có giá → 30\.000\.000 đ/);
  assert.match(text, /Dòng 4 · DEMU0000014 · không ghi: chờ kiểm/);
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('paste-cancel')), true, 'tiêu điểm vào Thôi, không vào Ghi');
  await page.keyboard.press('Escape');
  assert.equal(await review.count(), 0);
  assert.equal(await focused(price(page, 11)), true, 'Esc trả tiêu điểm về ô đã dán');
  await paste(page, 11, '45000000\n30000000\n42000000');
  await page.locator('.paste-cancel').click();
  assert.equal(pricePosts(w).length, 0);

  await paste(page, 11, '45000000\n30000000\n42000000');
  await page.locator('.paste-write').click();
  await page.waitForFunction(() => document.querySelector('td.editable[data-trip="13"]')?.textContent.startsWith('30.000.000'));
  await settled(page);
  assert.deepEqual(priceBody(w), [[11, '45000000', false, seen('50000000'), 1], [13, '30000000', false, seen(null), 2], [15, '42000000', false, seen('40000000'), 3]]);
  assert.equal(new Set(pricePosts(w).map(body => body.idempotency_key)).size, 3);
  assert.match(await toast(page).innerText(), /Đã ghi 3 giá\./);
  assert.equal(await page.locator('.paste-review').count(), 0);
  assert.equal(await focused(price(page, 11)), true, 'ghi xong tiêu điểm về ô đã dán');
}, world));

test('GIA-DON-VI-01: khung xem lại nêu giá thiếu hay thừa một số 0 so với giá khác của sổ; bấm Ghi là đồng ý', async () => withPage(async ({ page, world: w }) => {
  // Giá mốc của chuyến 13 (20/09): 50 và 90 triệu.
  await paste(page, 13, '4.500.000\n450000000');
  const text = await page.locator('.paste-review').innerText();
  assert.match(text, /DEMU0000013 · 20\/09\/2026 · chưa có giá → 4\.500\.000 đ\s*giá thấp hơn từ 5 lần so với giá khác của sổ: nghi thiếu số 0/);
  assert.match(text, /DEMU0000015 · 21\/09\/2026 · 40\.000\.000 đ → 450\.000\.000 đ\s*ghi đè giá đang có · giá cao hơn từ 5 lần so với giá khác của sổ: nghi thừa số 0/);
  assert.match(text, /Lưu ý: 1 chuyến ghi đè giá đang có, 2 giá khác thường, nghi sai đơn vị hay số 0\./);
  assert.equal(pricePosts(w).length, 0);
  await page.locator('.paste-write').click();
  await page.waitForFunction(() => document.querySelector('td.editable[data-trip="15"]')?.textContent.startsWith('450.000.000'));
  await settled(page);
  assert.deepEqual(pricePosts(w).map(body => [body.trip_id, body.unit_price_vnd]), [[13, '4500000'], [15, '450000000']]);
}, world));

test('hai cột theo container; chữ dán sai thì chặn, nêu dòng; đang gõ trong ô thì dán như chữ thường', async () => withPage(async ({ page, world: w }) => {
  await paste(page, 15, 'DEMU0000013\t31000000\nXXXU9999999\t1000000');
  const text = await page.locator('.paste-review').innerText();
  assert.match(text, /Ghi giá cho 1 chuyến\? Ghép theo số container\./);
  assert.match(text, /DEMU0000013 · 20\/09\/2026 · chưa có giá → 31\.000\.000 đ/);
  assert.match(text, /Dòng 2 · XXXU9999999 · không ghi: không có trong sổ/);
  await page.locator('.paste-cancel').click();

  await paste(page, 15, '45000000\nabc');
  assert.match(await page.locator('.paste-review .price-panel.err').innerText(), /Chưa dán được: chưa ghi gì\.[\s\S]*Dòng 2: “abc” không đọc được/);
  assert.equal(await page.locator('.paste-write').count(), 0);
  await page.locator('.paste-cancel').click();
  assert.equal(await focused(price(page, 15)), true);

  await page.keyboard.press('Enter');   // mở ô với giá đang có
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '45000000\n46000000');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  assert.equal(await page.locator('.paste-review').count(), 0);
  assert.equal(pricePosts(w).length, 0);
}, world));

test('mất mạng giữa chừng: Thử lại gửi đúng lệnh cũ rồi ghi tiếp; lỗi giữa chừng thì dừng và báo đã ghi bao nhiêu', async () => {
  await withPage(async ({ page, world: w }) => {
    const lost = [];
    let seen = 0;
    await page.route('**/api/v7/trips/price', async route => {
      seen += 1;
      if (seen === 2) { lost.push(route.request().postDataJSON()); return route.abort(); }
      return route.continue();
    });
    await paste(page, 11, '45000000\n30000000\n42000000');
    await page.locator('.paste-write').click();
    await page.locator('.retry-command').waitFor();
    assert.equal(pricePosts(w).length, 1);
    await page.locator('.retry-command').click();
    await page.waitForFunction(() => document.querySelector('td.editable[data-trip="15"]')?.textContent.startsWith('42.000.000'));
    await settled(page);
    assert.deepEqual(pricePosts(w)[1], lost[0], 'gửi lại đúng thân lệnh và khóa cũ');
    assert.deepEqual(pricePosts(w).map(body => [body.trip_id, body.expected_version]), [[11, 1], [13, 2], [15, 3]]);
    assert.equal(await page.locator('.retry-command').count(), 0);
  }, world);
  await withPage(async ({ page, world: w }) => {
    let seen = 0;
    await page.route('**/api/v7/trips/price', async route => {
      seen += 1;
      if (seen === 2) return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'STALE_LEDGER', message: 'Sổ vừa thay đổi.' }) });
      return route.continue();
    });
    await paste(page, 11, '45000000\n30000000\n42000000');
    await page.locator('.paste-write').click();
    // NHAP-LIEU-01 (12): số bị từ chối đứng ở ô của nó, các số khác vẫn ghi; câu nêu đúng ô và số chưa lưu.
    await page.waitForFunction(() => /Ghi được 2\/3 giá\./.test(document.querySelector('.cn-toast .live-notice')?.textContent ?? ''));
    assert.match(await toast(page).innerText(), /Ghi được 2\/3 giá\. Chưa lưu Đơn giá chuyến DEMU0000013 \(30\.000\.000 đ\): Sổ vừa thay đổi\./);
    assert.deepEqual(pricePosts(w).map(body => body.trip_id), [11, 15]);
    assert.equal(await page.locator('.retry-command').count(), 0);
  }, world);
});

test('chưa rõ giữa chừng: khung đóng, tiêu điểm tới Thử lại; Ghi phiếu thu không gửi; bấm đúp Thử lại không bỏ sót chuyến', async () => withPage(async ({ page, world: w }) => {
  let seen = 0;
  await page.route('**/api/v7/trips/price', async route => { seen += 1; return seen === 2 ? route.abort() : route.continue(); });
  await paste(page, 11, '45000000\n30000000\n42000000');
  await page.locator('.paste-write').click();
  await page.locator('.retry-command').waitFor();
  assert.equal(await page.locator('.paste-review').count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('retry-command')), true);
  // Ghi phiếu thu khi còn lệnh khác chưa rõ: không gửi phiếu, nói phải xong việc kia trước.
  await page.locator('.entry-open').click();
  await page.locator('.receipt-date').fill('20/09/2026');
  await page.locator('.receipt-amount').fill('5000000');
  await page.locator('.entry-next').click();
  await page.locator('.receipt-save').click();
  assert.match(await page.locator('.entry-error').innerText(), /Còn thao tác khác chưa xong/);
  assert.equal(posts(w).filter(([path]) => path === '/api/v7/receipts').length, 0);
  await page.locator('.entry-close').click();
  await page.locator('.retry-command').dblclick();
  await page.waitForFunction(() => document.querySelector('td.editable[data-trip="15"]')?.textContent.startsWith('42.000.000'));
  await settled(page);
  assert.deepEqual(pricePosts(w).map(body => [body.trip_id, body.expected_version]), [[11, 1], [13, 2], [15, 3]], 'mỗi chuyến đúng một lệnh, không vòng thứ hai');
  assert.match(await toast(page).innerText(), /Đã ghi 3 giá\./);
}, world));

test('đang ghi: đầu sổ báo tiến độ, không có Thử lại, Thôi khóa, sửa ô khác thì ghi sau các giá; ảnh Excel chép kèm không mở khung phiếu thu', async () => withPage(async ({ page, world: w }) => {
  await price(page, 11).focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '45000000\n30000000\n42000000');
    data.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'excel.png', { type: 'image/png' }));
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await page.locator('.paste-review').waitFor();
  assert.equal(await page.evaluate(() => document.querySelector('.entry-drawer')?.hidden ?? true), true, 'khung Ghi phiếu thu không mở vì ảnh');
  let releasePrices;
  const holdPrices = new Promise(done => { releasePrices = done; });
  await page.route('**/api/v7/trips/price', async route => { await holdPrices; return route.continue(); });
  await page.locator('.paste-write').click();
  assert.equal(await page.locator('.paste-cancel').isDisabled(), true);
  assert.equal(await page.locator('.paste-write').innerText(), 'Đang ghi…');
  await page.locator('.info-edit[data-kind="legacy"][data-id="21"][data-field="carrier"]').click();
  await page.locator('.info-input').fill('Xe khác');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => /Đang ghi giá đã dán/.test(document.querySelector('.book-status')?.textContent ?? ''));
  assert.equal(await page.locator('.retry-command').count(), 0);
  assert.equal(posts(w).filter(([path]) => path === '/api/v7/legacy/edit').length, 0, 'đang ghi chuỗi giá thì ô khác chờ');
  releasePrices();
  await page.waitForFunction(() => document.querySelector('td.editable[data-trip="15"]')?.textContent.startsWith('42.000.000'));
  await settled(page);
  assert.deepEqual(pricePosts(w).map(body => body.trip_id), [11, 13, 15]);
  // Trước HANG-DOI-GIU-SO-01 chữ gõ lúc này bị bỏ; nay đi sau giá cuối, với phiên bản giá đó để lại.
  assert.deepEqual(posts(w).slice(-1).map(([path, body]) => [path, body.value, body.expected_version]), [['/api/v7/legacy/edit', 'Xe khác', 4]]);
}, world));

test('đang đọc lại sổ sau lệnh giá cuối: Ghi phiếu thu bị chặn, không báo đã ghi phiếu; đọc lại lỗi thì khung đóng, không kẹt', async () => {
  await withPage(async ({ page, world: w }) => {
    await paste(page, 11, '45000000\n30000000\n42000000');
    await page.locator('.entry-open').evaluate(node => node.click());
    await page.locator('.entry-drawer .receipt-date').fill('20/09/2026');
    await page.locator('.entry-drawer .receipt-amount').fill('5000000');
    await page.locator('.entry-drawer .receipt-amount').press('Enter');
    let prices = 0;
    const third = page.waitForResponse(response => response.url().includes('/api/v7/trips/price') && ++prices === 3);
    await page.route(url => url.pathname === '/api/v7/ledger', async route => {
      if (prices >= 3) await new Promise(resolve => setTimeout(resolve, 1500));
      return route.continue();
    });
    await page.locator('.paste-write').evaluate(node => node.click());
    await third;
    await page.locator('.entry-drawer .receipt-save').click();
    assert.match(await page.locator('.entry-drawer .entry-error').innerText(), /Còn thao tác khác chưa xong/);
    await page.waitForFunction(() => document.querySelector('td.editable[data-trip="15"]')?.textContent.startsWith('42.000.000'));
    assert.equal(posts(w).filter(([path]) => path === '/api/v7/receipts').length, 0);
    assert.equal(await page.locator('.saved-strip').count(), 0, 'không báo đã ghi phiếu');
  }, world);
  await withPage(async ({ page }) => {
    await paste(page, 11, '45000000\n30000000');
    let prices = 0;
    await page.route('**/api/v7/trips/price', async route => { prices += 1; return route.continue(); });
    await page.route(url => url.pathname === '/api/v7/ledger', async route => (prices >= 2
      ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }) : route.continue()));
    await page.locator('.paste-write').click();
    await page.waitForFunction(() => /không tải lại được sổ/.test(document.querySelector('.cn-toast .live-notice')?.textContent ?? ''));
    assert.equal(await page.locator('.paste-review').count(), 0, 'khung đóng, không kẹt ở "Đang ghi…"');
  }, world);
});

// Lệnh dán mang số đã thấy ở từng ô, và khung xem lại đi qua lượt vẽ của các ô đang lưu.
const theirs = (w, id, vnd) => { Object.assign(w.trips.find(trip => trip.id === id), { unit_price_vnd: vnd, amount_vnd: vnd, is_missing_price: false }); w.version += 1; };
const typePrice = async (page, id, value) => {
  await price(page, id).click();
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
  await settled(page);
};

test('người khác đổi một ô sắp dán lúc màn chưa vẽ: bấm Ghi thì chỉ ô đó không ghi và được nêu, số của họ còn nguyên', async () => withPage(async ({ page, world: w }) => {
  await paste(page, 11, '45000000\n30000000\n42000000');
  theirs(w, 13, '52000000');
  await page.locator('.paste-write').click();
  await page.locator('.cn-toast .live-notice', { hasText: 'Ghi được 2/3 giá.' }).waitFor();
  await settled(page);
  assert.match(await toast(page).innerText(), /Chưa lưu Đơn giá chuyến DEMU0000013 \(30\.000\.000 đ\)/);
  assert.deepEqual(Object.fromEntries(w.trips.filter(trip => [11, 13, 15].includes(trip.id)).map(trip => [trip.id, trip.unit_price_vnd])), { 11: '45000000', 13: '52000000', 15: '42000000' });
}, world));

test('khung xem lại còn mở mà một ô khác đang lưu: khung còn nguyên; người khác đổi ô sắp dán thì khung đóng, không gửi gì', async () => withPage(async ({ page, world: w }) => {
  await paste(page, 11, '45000000\n30000000');
  await typePrice(page, 15, '41000000');
  assert.equal(await page.locator('.paste-review .paste-write').innerText(), 'Ghi 2 giá');
  assert.match(await price(page, 15).innerText(), /^41\.000\.000/);
  theirs(w, 11, '52000000');
  await typePrice(page, 15, '43000000');
  assert.equal(await page.locator('.paste-review').count(), 0);
  assert.deepEqual(pricePosts(w).map(body => body.trip_id), [15, 15]);
}, world));

// HANG-DOI-GIU-SO-01: máy chủ hết chỗ (DB_BUSY) thì trang tự gửi lại có hạn lượt rồi chờ Thử lại; lượt dán không được rơi giá nào.
test('máy chủ bận giữa lượt dán quá số lượt tự gửi lại: Thử lại thì đủ mọi giá, mỗi giá lặp lại y nguyên khóa và thân', async () => withPage(async ({ page, world: w }) => {
  const sent = [];
  await page.route('**/api/v7/trips/price', async route => {
    sent.push(route.request().postDataJSON());
    // Giá đầu lưu; giá hai gặp bận cả ba lượt (một lượt đầu và hai lượt tự gửi lại); sau đó máy chủ trả lời.
    if (sent.length >= 2 && sent.length <= 4) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'DB_BUSY', message: 'Sổ đang bận.' }) });
    return route.continue();
  });
  await paste(page, 11, '45000000\n30000000\n42000000');
  await page.locator('.paste-write').click();
  await page.locator('.retry-command').waitFor({ timeout: 15000 });
  assert.deepEqual(sent.map(body => body.trip_id), [11, 13, 13, 13], 'hết lượt tự gửi thì dừng, giá sau chưa đi');
  await page.locator('.retry-command').click();
  await page.waitForFunction(() => document.querySelector('td.editable[data-trip="15"]')?.textContent.startsWith('42.000.000'));
  await settled(page);
  assert.deepEqual(sent.map(body => body.trip_id), [11, 13, 13, 13, 13, 15]);
  assert.deepEqual([new Set(sent.map(body => JSON.stringify(body))).size, new Set(sent.map(body => body.idempotency_key)).size], [3, 3], 'mỗi giá một khóa, lặp lại không đổi thân');
  assert.deepEqual(pricePosts(w).map(body => [body.trip_id, body.unit_price_vnd]), [[11, '45000000'], [13, '30000000'], [15, '42000000']], 'mỗi giá tới sổ một lần');
}, world));

test('lượt dán dừng giữa chừng rồi lưu một ô khác: câu vẫn nêu số dán chưa lưu', async () => withPage(async ({ page, world: w }) => {
  let seen = 0;
  await page.route('**/api/v7/trips/price', async route => {
    seen += 1;
    if (seen === 2) return route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'INVALID', message: 'Không lưu được giá.' }) });
    return route.continue();
  });
  const unsaved = /Chưa lưu Đơn giá chuyến DEMU0000013 \(30\.000\.000 đ\): Không lưu được giá\./;
  await paste(page, 11, '45000000\n30000000');
  await page.locator('.paste-write').click();
  await page.locator('.cn-toast .live-notice', { hasText: 'Ghi được 1/2 giá.' }).waitFor();
  await settled(page);
  assert.match(await toast(page).innerText(), unsaved);
  await typePrice(page, 15, '41000000');
  assert.deepEqual(pricePosts(w).map(body => [body.trip_id, body.unit_price_vnd]), [[11, '45000000'], [15, '41000000']]);
  assert.match((await page.locator('.cn-toast .live-notice').allInnerTexts()).join(' '), unsaved);
}, world));

// WEB-CHINH-01 mục 4: dán cả cột phụ phí riêng (PHU-PHI-01), cùng khung xem lại và cùng luật bỏ qua như dán giá.
const own = (page, id, type) => page.locator(`td.fee.own.fee-edit[data-fee-target="trip:${id}"][data-fee-type="${type}"]`);
const feePosts = w => posts(w).filter(([path]) => path === '/api/v7/trips/fees/set').map(([, body]) => body);
test('dán cột phụ phí: xem lại cũ → mới, chuyến chưa giá không cộng nợ, chờ kiểm bỏ qua; Ghi gửi từng lệnh đặt loại', async () => withPage(async ({ page, world: w }) => {
  await own(page, 11, 1).focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '1.200.000\n300000\n5000\n800000');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const review = page.locator('.paste-review');
  await review.waitFor();
  const text = await review.innerText();
  assert.match(text, /Ghi Neo cho 3 chuyến\?/);
  // Chuyến 11 (50 triệu) +1,2 triệu; chuyến 15 (40 triệu) +5.000; chuyến 13 chưa giá thì chưa tính nợ.
  assert.match(text, /Tổng còn nợ 100\.000\.000 đ → 101\.205\.000 đ/);
  assert.match(text, /DEMU0000013 · 20\/09\/2026 · trống → 300\.000 đ\s*chuyến chưa có giá: chưa cộng vào nợ/);
  assert.match(text, /5\.000 đ\s*dưới 10\.000 đ: nghi sai đơn vị/);
  assert.match(text, /Dòng 4 · DEMU0000014 · không ghi: chờ kiểm/);
  assert.equal(feePosts(w).length, 0);
  await page.locator('.paste-write').click();
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:15"][data-fee-type="1"]')?.textContent === '5.000');
  await settled(page);
  assert.deepEqual(feePosts(w).map(body => body.saw), [seen(), seen(), seen()], 'ba ô đang trống');
  assert.deepEqual(feePosts(w).map(body => [body.target.trip_id, body.fee_type_id, body.amount_vnd, body.expected_version]),
    [[11, 1, '1200000', 1], [13, 1, '300000', 2], [15, 1, '5000', 3]]);
  assert.match(await toast(page).innerText(), /Đã ghi 3 ô phụ phí\./);
}, wb => { feeWorld(wb, [1]); }));

test('dán cột Giảm trừ: số dương bị chặn kèm dòng, không gửi lệnh', async () => withPage(async ({ page, world: w }) => {
  await own(page, 11, 8).focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '200000');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  assert.match(await page.locator('.paste-review .price-panel.err').innerText(), /Dòng 1: “200000”: Giảm trừ nhập số âm\./);
  await page.locator('.paste-cancel').click();
  // Lỗi khác dấu thì không kèm câu về dấu.
  await own(page, 11, 8).focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', 'abc');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const text = await page.locator('.paste-review .price-panel.err').innerText();
  assert.match(text, /Dòng 1: “abc” không đọc được thành số tiền\./);
  assert.doesNotMatch(text, /số âm/);
  assert.equal(feePosts(w).length, 0);
}, wb => { feeWorld(wb, [8]); }));

test('dán phụ phí theo container: ghép đúng chuyến, dán hai lần một chuyến thì bỏ cả hai', async () => withPage(async ({ page, world: w }) => {
  await own(page, 15, 1).focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', 'DEMU0000013\t300000\nDEMU0000015\t200000\nDEMU0000015\t250000\nXXXU9999999\t100000');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const text = await page.locator('.paste-review').innerText();
  assert.match(text, /Ghi Neo cho 1 chuyến\? Ghép theo số container\./);
  assert.match(text, /DEMU0000013 · 20\/09\/2026 · trống → 300\.000 đ/);
  assert.match(text, /Dòng 2 · DEMU0000015 · không ghi: dán hai lần cho cùng chuyến/);
  assert.match(text, /Dòng 3 · DEMU0000015 · không ghi: dán hai lần cho cùng chuyến/);
  assert.match(text, /Dòng 4 · XXXU9999999 · không ghi: không có trong sổ/);
  await page.locator('.paste-write').click();
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:13"][data-fee-type="1"]')?.textContent === '300.000');
  assert.deepEqual(feePosts(w).map(body => [body.target.trip_id, body.amount_vnd]), [[13, '300000']]);
}, wb => { feeWorld(wb, [1]); }));

// GIA-BOOKING-01 trong ô giá Sổ khách: ô chưa giá ghi giá booking ngay trong nhãn thiếu giá (SO-KHACH-MOT-TO-01: một nhãn, hàng một dòng); mở ô là
// điền sẵn, chỉ Enter mới ghi.
test('ô chưa giá có giá booking: mở ô điền sẵn, rời ô không ghi, Enter ghi đúng giá booking', async () => withPage(async ({ page, world: w }) => {
  const cell = price(page, 13);
  assert.equal(await cell.innerText(), 'booking 45 tr');
  assert.deepEqual([await cell.evaluate(td => td.classList.contains('missing')), await cell.evaluate(td => td.closest('tr').offsetHeight)], [true, 35]);
  assert.match(await cell.locator('.booking-fill').getAttribute('title'), /^Thiếu giá\. Booking ghi "45tr \+ 1tr5": bấm để điền 45\.000\.000 đ, Enter mới ghi\.$/);
  assert.match(await cell.getAttribute('aria-label'), /thiếu giá[\s\S]*giá booking 45\.000\.000 đồng/);
  await cell.click();
  const input = cell.locator('input.money-input');
  assert.equal(await input.inputValue(), '45.000.000');
  assert.match(await cell.locator('.booking-note').innerText(), /giá booking, đồng · Enter để ghi · phụ phí 1\.500\.000 gõ ở cột phụ phí/);
  await input.evaluate(el => el.blur());   // rời ô mà chưa sửa: không ghi
  await page.waitForTimeout(50);
  assert.equal(pricePosts(w).length, 0);
  await cell.click();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('td.editable[data-trip="13"]')?.textContent.startsWith('45.000.000'));
  // Lệnh giá mang số đã thấy (ô đang trống) và không kèm phí.
  assert.deepEqual(pricePosts(w).map(body => [body.trip_id, body.unit_price_vnd, body.other_fee_vnd, body.saw]),
    [[13, '45000000', undefined, { state: 'null', month: '2026-09' }]]);
}, wb => { world(wb); wb.sheetSync.booking_prices = { 13: { text: '45tr + 1tr5', unit_price_vnd: '45000000', other_fee_vnd: '1500000' } }; }));

test('ô có giá booking: Tab rời ô mà chưa sửa không ghi; gõ chữ số khi đứng ở ô thì thay giá gợi ý', async () => withPage(async ({ page, world: w }) => {
  const cell = price(page, 13);
  await cell.focus();
  await page.keyboard.press('Enter');
  assert.equal(await cell.locator('input.money-input').inputValue(), '45.000.000');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(50);
  assert.equal(pricePosts(w).length, 0, 'Tab rời ô với giá gợi ý còn nguyên: không ghi');
  assert.equal(await cell.locator('input').count(), 0);
  await cell.focus();
  await page.keyboard.press('4');
  assert.equal(await cell.locator('input.money-input').inputValue(), '4', 'chữ số gõ thay giá gợi ý');
  await page.keyboard.press('Escape');
  assert.equal(pricePosts(w).length, 0);
}, wb => { world(wb); wb.sheetSync.booking_prices = { 13: { text: '45tr', unit_price_vnd: '45000000' } }; }));

test('ô chưa giá luôn ghi "Thiếu giá", kể cả chuyến máy dán từ booking (trước đây để trống)', async () => withPage(async ({ page }) => {
  assert.equal((await price(page, 13).innerText()).trim(), 'Thiếu giá');
}, wb => { world(wb); wb.trips.find(trip => trip.id === 13).note = 'Chuyến đồng bộ'; }));

// VAT-SO-02: chuyến 11 có VAT 8% theo đơn giá (50 triệu → Thành tiền 54 triệu). Dán 45 triệu: nợ giảm 5 triệu trước thuế, khung báo chưa
// gồm VAT của phần đổi; trước đây lấy 45 triệu trừ 54 triệu nên số sau thấp hơn thật cả phần VAT cũ.
test('dán giá vào tháng có VAT: nợ trước → sau theo phần đổi trước thuế, có câu chưa gồm VAT', async () => withPage(async ({ page }) => {
  await paste(page, 11, '45000000');
  const text = await page.locator('.paste-review').innerText();
  assert.match(text, /Tổng còn nợ 100\.000\.000 đ → 95\.000\.000 đ \(chưa gồm VAT của phần đổi, máy chủ cộng khi ghi\)/);
}, w => {
  world(w);
  w.vat = [{ from_month: '2026-09-01', base: 'price', rate_pct: 8 }];
  Object.assign(w.trips[0], { amount_vnd: '54000000', vat_vnd: '4000000' });
}));

// Lệnh giá không mang phụ phí: máy chủ giữ số đang có. Chuyến 11 có phụ phí 200.000; khung xem lại giá dán còn mở thì gõ phụ phí 700.000 rồi
// bấm thẳng Ghi: giá dán không được đè phụ phí bằng số lúc dán.
const FEE_WHILE_PASTING = { 'phụ phí lưu được: giá không đè số mới': [null, '700000'],
  'phụ phí bị máy chủ từ chối: giá không đè số sổ đang có': [{ error: 'INVALID', message: 'Không lưu được phụ phí.' }, '200000'] };
for (const [name, [refusal, sentFee]] of Object.entries(FEE_WHILE_PASTING)) {
  test(`dán giá, gõ phụ phí cùng chuyến khi khung xem lại còn mở, ${name}`, async () => withPage(async ({ page, world: w }) => {
    await paste(page, 11, '45000000\n30000000');
    await page.locator('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]').click();
    await page.locator('.fee-own-input').fill('700000');
    w.failNext = refusal;
    await page.locator('.paste-write').click();
    await page.waitForFunction(() => document.querySelector('td.editable[data-trip="13"]')?.textContent.startsWith('30.000.000'));
    await settled(page);
    assert.deepEqual(posts(w).filter(([path]) => /fees|trips\/price/.test(path)).map(([, body]) => body.amount_vnd ? [body.target.trip_id, body.amount_vnd] : [body.trip_id, body.unit_price_vnd, body.other_fee_vnd]),
      [[11, '700000'], [11, '45000000', undefined], [13, '30000000', undefined]]);
    assert.equal(w.trips[0].other_fee_vnd, sentFee);
  }, wb => {
    feeWorld(wb, [1]);
    Object.assign(wb.trips[0], { fee_lines: [{ id: 701, fee_type_id: 1, amount_vnd: '200000', note: null }], other_fee_vnd: '200000', amount_vnd: '50200000' });
  }));
}

// Như trên, nhưng lượt đọc lại sổ sau khi phụ phí bị từ chối cũng lỗi: phụ phí của sổ vẫn là 200.000 sau khi giá đã ghi. Lỗi thứ ba là chính lệnh giá.
for (const [name, fails] of Object.entries({ 'rồi máy chủ sống lại: phụ phí của sổ còn nguyên': 2, 'lệnh giá cũng lỗi: số kia vẫn ghi, dán lại thì đúng': 3 })) {
  test(`dán giá, phụ phí bị từ chối và sổ không đọc lại được, ${name}`, async () => withPage(async ({ page, world: w }) => {
    let left = 0;
    await page.route(/\/api\/v7\/(ledger|fees|trips)/, route => (left > 0 && left--
      ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"UNAVAILABLE","message":"Máy chủ đang bận."}' }) : route.continue()));
    await paste(page, 11, '45000000\n30000000');
    await page.locator('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]').click();
    await page.locator('.fee-own-input').fill('700000');
    left = fails;
    await page.locator('.paste-write').click();
    if (fails === 3) {
      // Số bị từ chối đứng riêng, số thứ hai vẫn ghi (NHAP-LIEU-01 (12)).
      await page.locator('.cn-toast .live-notice', { hasText: 'Ghi được 1/2 giá.' }).waitFor();
      assert.equal(pricePosts(w).length, 1);
      await page.locator('.paste-review').waitFor({ state: 'detached' });
      await paste(page, 11, '45000000\n30000000');
      await page.locator('.paste-write').click();
    }
    await page.waitForFunction(() => document.querySelector('td.editable[data-trip="13"]')?.textContent.startsWith('30.000.000'));
    await settled(page);
    const sentPrices = pricePosts(w).map(body => [body.trip_id, body.unit_price_vnd, body.other_fee_vnd]);
    assert.deepEqual([sentPrices.sort(), w.trips[0].other_fee_vnd], [[[11, '45000000', undefined], [13, '30000000', undefined]], '200000']);
  }, wb => {
    feeWorld(wb, [1]);
    Object.assign(wb.trips[0], { fee_lines: [{ id: 701, fee_type_id: 1, amount_vnd: '200000', note: null }], other_fee_vnd: '200000', amount_vnd: '50200000' });
  }));
}
