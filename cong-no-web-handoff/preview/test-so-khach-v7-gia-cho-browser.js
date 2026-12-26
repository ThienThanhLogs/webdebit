/* Trình duyệt (Playwright): đơn giá lạ chờ ở ô, không lấy con trỏ (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md).
 * Ca nào cũng đếm lệnh gửi đi, gõ thêm một số sau cùng rồi đọc lại sổ. Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, posts, settled, viewMonth, leaving } = require('./so-khach-v7-browser-world');

// Sổ sáu chuyến chưa có giá, thêm một chuyến tháng trước giá 70 triệu làm giá mốc.
const trip = (id, more = {}) => ({ id, month: '2026-09-01', container: `DEMU10000${id}`, carrier: 'Tàu thử', event_date: `2026-09-${String(id).padStart(2, '0')}`, origin: 'Nơi A', destination: 'Nơi B',
  unit_price_vnd: null, other_fee_vnd: null, amount_vnd: null, status: 'confirmed', is_missing_price: true, is_fee_only: false, editable: true, info_editable: true, deleted: false, ...more });
const priced = (id, price, more = {}) => trip(id, { unit_price_vnd: price, amount_vnd: price, is_missing_price: false, ...more });
const before = priced(90, '70000000', { month: '2026-08-01', event_date: '2026-08-20' });
const six = world => { world.legacy = []; world.trips = [before, ...[11, 12, 13, 14, 15, 16].map(id => trip(id))]; };

const price = (page, id) => page.locator(`tr[data-row="trip-${id}"]>td.unit-price`);
const type = async (page, ...keys) => { for (const key of keys) await (/^-?\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key)); };
const prices = page => page.locator('.trip-list tr[data-row]>td.unit-price').evaluateAll(cells => cells.map(cell => cell.innerText.replace(/\s+/g, ' ').trim()));
const sent = world => posts(world).filter(([path]) => path.endsWith('/price')).map(([, body]) => [body.trip_id, body.unit_price_vnd]);
const text = async locator => (await locator.innerText()).replace(/\s+/g, ' ').trim();   // dấu hỏi nằm riêng ở lề ô nên innerText chèn xuống dòng
const foot = page => page.locator('.trip-foot .subtotal-note');
const ask = page => page.locator('.price-ask');
// Con trỏ đang ở đâu: "trip-12 giá", "trip-12 phí 1", "ô dừng", "không ô nào".
const at = page => page.evaluate(() => {
  const el = document.activeElement, cell = el?.closest?.('td');
  if (!cell) return !el || el === document.body ? 'không ô nào' : el.className;
  const column = cell.matches('.unit-price') ? 'giá' : cell.matches('.unit-total') ? 'ô dừng' : cell.dataset.feeType ? `phí ${cell.dataset.feeType}` : 'ô khác';
  return `${cell.closest('tr').dataset.row ?? ''} ${column}`.trim();
});
const inBook = world => world.trips.filter(row => row.month === '2026-09-01').map(row => row.unit_price_vnd);
const feesOf = (world, id) => (world.trips.find(row => row.id === id).fee_lines ?? []).map(line => [line.fee_type_id, line.amount_vnd]);
// Hai cột phụ phí; chuyến cuối có sẵn khoản ở cả hai, vì cột trống tự ẩn khi bảng không vừa màn.
const twoFees = world => {
  six(world);
  world.feeColumns = [1, 2];
  world.trips.at(-1).fee_lines = [1, 2].map(id => ({ id: 800 + id, fee_type_id: id, amount_vnd: '100000', note: null }));
};

test('sáu giá gõ liền, hai giá thiếu số 0: hai giá lạ chờ ở ô, bốn giá kia vào đúng chuyến, không hộp nào mở', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  for (const value of ['72000000', '800000', '74000000', '75000000', '7100000', '76000000']) {
    await type(page, value, 'Enter');
    assert.equal(await page.locator('.price-ask').count(), 0, value);
  }
  await settled(page);
  assert.deepEqual(await prices(page), ['72.000.000', '800.000 ?', '74.000.000', '75.000.000', '7.100.000 ?', '76.000.000']);
  assert.deepEqual(sent(world), [[11, '72000000'], [13, '74000000'], [14, '75000000'], [16, '76000000']]);
  assert.match(await foot(page).innerText(), /2 giá chưa ghi/);
}, six));

test('giá đầu của sổ thiếu một số 0 nên năm giá đúng sau đó phải chờ: sửa giá đầu rồi đi xuống cột, chỗ gõ lại, chỗ Vẫn ghi, mỗi giá đúng chuyến', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  for (const value of ['7200000', '74000000', '75000000', '71000000', '76000000', '73000000']) await type(page, value, 'Enter');
  await settled(page);
  assert.deepEqual(await prices(page), ['7.200.000', '74.000.000 ?', '75.000.000 ?', '71.000.000 ?', '76.000.000 ?', '73.000.000 ?']);
  await price(page, 11).click();
  await type(page, '72000000', 'Enter');
  assert.equal(await at(page), 'trip-12 giá');
  assert.match(await ask(page).innerText(), /^Giá 74\.000\.000 đ chưa ghi\./, 'số không còn lạ thì câu hỏi nói là chưa ghi');
  await type(page, '74000000', 'Enter');                    // gõ lại
  await type(page, 'ArrowRight', 'Enter');                   // Vẫn ghi
  assert.equal(await at(page), 'trip-14 giá');
  await type(page, 'Enter', 'Enter');                        // mở ra xem rồi đi tiếp: vẫn chờ
  await type(page, '76000000', 'Enter', 'ArrowRight', 'Enter');
  assert.equal(await at(page), 'ô dừng');
  await settled(page);
  assert.deepEqual(await prices(page), ['72.000.000', '74.000.000', '75.000.000', '71.000.000 ?', '76.000.000', '73.000.000']);
  assert.deepEqual(inBook(world), ['72000000', '74000000', '75000000', null, '76000000', '73000000']);
}, world => { six(world); world.trips.shift(); }));

test('giá lạ, Tab, gõ phụ phí, quay lại bấm Vẫn ghi: con trỏ về đúng ô phụ phí vừa rời, số gõ tiếp vào ô đó; đang gõ dở thì số ấy được ghi', async () => {
  for (const half of [false, true]) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await type(page, '800000', 'Tab', '300000', 'Tab');
    if (half) await type(page, '500000');
    assert.equal(await at(page), 'trip-11 phí 2');
    await price(page, 11).click();
    assert.equal(await at(page), 'trip-11 giá');
    assert.match(await ask(page).innerText(), /^Giá chỉ 800\.000 đ\?/);
    await page.locator('.price-yes').click();
    assert.equal(await at(page), half ? 'trip-12 phí 2' : 'trip-11 phí 2');
    await type(page, half ? '400000' : '500000', 'Enter');
    await settled(page);
    assert.deepEqual(inBook(world).slice(0, 2), ['800000', null]);
    assert.deepEqual([feesOf(world, 11), feesOf(world, 12)], [[[1, '300000'], [2, '500000']], half ? [[2, '400000']] : []]);
    assert.equal(await price(page, 11).innerText(), '800.000');
  }, twoFees);
});

test('gõ dư một giá sau chuyến cuối: không vào chuyến nào, dòng tổng nêu số đó, cả sau khi giá cuối lưu xong và sổ vẽ lại', async () => withPage(async ({ page, world }) => {
  await price(page, 15).focus();
  await type(page, '75000000', 'Enter', '76000000', 'Enter');
  assert.equal(await at(page), 'ô dừng');
  await type(page, '77000000');
  assert.match(await foot(page).innerText(), /Hết chuyến · chưa ghi 77\.000\.000/, 'thấy ngay lúc gõ');
  await settled(page);
  assert.equal(await at(page), 'ô dừng', 'sổ vẽ lại: con trỏ và số gõ dở còn nguyên');
  await type(page, '0', 'Enter', '78000000', 'Enter');
  assert.match(await foot(page).innerText(), /Hết chuyến · chưa ghi 770\.000\.000, 78\.000\.000/);
  await settled(page);
  assert.deepEqual(sent(world), [[15, '75000000'], [16, '76000000']]);
  // Số đó thuộc chuyến khác: gõ vào chuyến ấy thì nó rời câu; Esc ở ô dừng thì câu hết.
  await price(page, 12).click();
  await type(page, '78000000', 'Enter');
  assert.match(await foot(page).innerText(), /Hết chuyến · chưa ghi 770\.000\.000(?!,)/);
  await page.locator('td.unit-total').focus();
  await type(page, 'Escape');
  assert.doesNotMatch(await foot(page).innerText(), /chưa ghi/);
  await type(page, 'ArrowUp');
  assert.equal(await at(page), 'trip-16 giá');
  await type(page, 'ArrowDown');
  assert.equal(await at(page), 'trip-16 giá', '↓ ở chuyến cuối đứng yên');
}, six));

test('đang lọc Cần xử lý, phía trên còn chuyến bỏ trống: Enter ở chuyến cuối tới ô dừng chứ không vòng lên, số gõ dư không vào chuyến đó', async () => withPage(async ({ page, world }) => {
  await page.locator('.todo-filter').click();
  await price(page, 12).click();   // bỏ trống chuyến 11
  await type(page, '72000000', 'Enter', '800000', 'Enter', '74000000', 'Enter', '75000000', 'Enter', '76000000', 'Enter');
  assert.equal(await at(page), 'ô dừng');
  await type(page, '77000000', 'Enter');
  await settled(page);
  assert.match(await foot(page).innerText(), /Hết chuyến · chưa ghi 77\.000\.000[\s\S]*1 giá chưa ghi/);
  assert.deepEqual(inBook(world), [null, '72000000', null, '74000000', '75000000', '76000000']);
  assert.equal(await at(page), 'ô dừng');
  // Mỗi lần Esc đóng một thứ: câu "Hết chuyến" trước, bộ lọc sau; giá chờ còn nguyên.
  await type(page, 'Escape');
  assert.deepEqual([/Hết chuyến/.test(await foot(page).innerText()), await page.locator('.trip-card.is-todo').count()], [false, 1]);
  await type(page, 'Escape');
  assert.equal(await page.locator('.trip-card.is-todo').count(), 0);
  assert.equal(await text(price(page, 13)), '800.000 ?');
}, six));

// Thẻ v412: giá vừa lưu là chuyến đủ việc, bộ lọc ẩn luôn hàng đang có con trỏ, phụ phí gõ tiếp không vào đâu.
test('đang lọc Cần xử lý: giá, Tab, hai phụ phí, rồi giá chuyến kế: cả bốn số vào sổ, hàng đang gõ không biến mất dưới tay', async () => withPage(async ({ page, world }) => {
  await page.locator('.todo-filter').click();
  await price(page, 11).focus();
  await type(page, '72000000', 'Tab');
  await settled(page);
  assert.deepEqual([await at(page), await page.locator('.todo-filter').innerText()], ['trip-11 phí 1', 'Cần xử lý (5)'], 'còn hiện nhưng không đếm vào việc');
  await type(page, '300000', 'Tab');
  await settled(page);
  assert.equal(await at(page), 'trip-11 phí 2');
  await type(page, '500000', 'Enter');
  assert.equal(await at(page), 'trip-12 phí 2');
  await settled(page);
  assert.equal(await price(page, 11).isVisible(), false, 'con trỏ đi rồi thì hàng xong việc được ẩn');
  await price(page, 12).click();
  await type(page, '73000000', 'Enter');
  await settled(page);
  assert.deepEqual([sent(world), feesOf(world, 11), await at(page)], [[[11, '72000000'], [12, '73000000']], [[1, '300000'], [2, '500000']], 'trip-13 giá']);
}, twoFees));
test('đang lọc Cần xử lý: rời hàng vừa xong việc để trả lời giá chờ ở trên: hàng đó chưa bị ẩn, trả lời xong con trỏ về đúng ô phụ phí', async () => withPage(async ({ page, world }) => {
  await page.locator('.todo-filter').click();
  await price(page, 11).focus();
  await type(page, '800000', 'Enter', '73000000', 'Tab');
  await settled(page);
  await price(page, 11).click();
  await type(page, 'ArrowRight', 'Enter');
  await settled(page);
  assert.deepEqual([await at(page), await price(page, 12).isVisible(), await price(page, 11).isVisible()], ['trip-12 phí 1', true, false]);
  await type(page, '300000', 'Enter');
  await settled(page);
  assert.deepEqual([sent(world), feesOf(world, 12)], [[[12, '73000000'], [11, '800000']], [[1, '300000']]]);
}, twoFees));

test('chuyến chờ kiểm giữa cột, dòng sổ gốc giá lạ gõ kèm phụ phí: giá sau vẫn đúng chuyến, hai số không ghi được nằm ở dòng tổng kèm số dòng', async () => withPage(async ({ page, world }) => {
  const old = page.locator('tr[data-row="legacy-21"]>td.unit-price');
  await old.focus();
  await type(page, '800000', 'Tab', '300000', 'Tab', '200000');
  await price(page, 11).click();
  await type(page, '71000000', 'Enter', '72000000', 'Enter', '73000000', 'Enter', '74000000', 'Enter');
  await settled(page);
  assert.deepEqual(world.trips.filter(row => row.id < 20).map(row => row.unit_price_vnd), ['71000000', null, '73000000', '74000000', null, null]);
  assert.match(await text(foot(page)), /Chưa ghi 300\.000 \(dòng \d\), 200\.000 \(dòng \d\), 72\.000\.000 \(dòng \d\)/);
  assert.equal(await text(old), '800.000 ?');
  assert.equal(posts(world).some(([path]) => path.includes('fee')), false, 'phụ phí không gửi đi');
  assert.equal(await at(page), 'trip-15 giá');
}, world => {
  const old = world.legacy[0];
  twoFees(world);
  world.trips.find(row => row.id === 12).status = 'pending_review';
  world.legacy = [old];
}));

test('đứng ở ô giá chờ: gõ số, Enter, bấm lần nữa, Sửa lại, Esc, Delete, Backspace, đi chỗ khác; không cách nào ghi số chờ', async () => {
  const ways = {
    'gõ chữ số': [['7'], { open: '7', book: null }],
    Enter: [['Enter'], { open: '800.000' }],
    'Enter ba lần': [['Enter', 'Enter'], { at: 'trip-12 giá', cell: '800.000 ?' }],
    'phím cách': [['Space'], { at: 'trip-11 giá', cell: '800.000 ?', ask: 1 }],
    Esc: [['Escape'], { at: 'trip-12 giá', cell: '800.000 ?', ask: 0 }],
    'Esc trong ô đang sửa': [['Enter', '9', 'Escape'], { at: 'trip-11 giá', cell: '800.000 ?' }],
    Delete: [['Delete'], { at: 'trip-11 giá', cell: 'Thiếu giá', ask: 0 }],
    Backspace: [['Backspace'], { at: 'trip-11 giá', cell: 'Thiếu giá', ask: 0 }],
    Tab: [['Tab'], { cell: '800.000 ?', ask: 0 }],
    '↓': [['ArrowDown'], { at: 'trip-12 giá', cell: '800.000 ?', ask: 0 }],
    'xóa trắng rồi Tab': [['Enter', 'Delete', 'Tab'], { cell: 'Thiếu giá', ask: 0 }],
    'gõ một giá lạ khác': [['Enter', '900000', 'Enter'], { at: 'trip-12 giá', cell: '900.000 ?' }],
    '→ rồi chữ số': [['ArrowRight', '7'], { open: '7' }],
    '→ rồi Tab': [['ArrowRight', 'Tab'], { cell: '800.000 ?', ask: 0 }],
    '→ rồi ↓': [['ArrowRight', 'ArrowDown'], { at: 'trip-12 giá', cell: '800.000 ?', ask: 0 }],
    '→ rồi Esc': [['ArrowRight', 'Escape'], { at: 'trip-12 giá', cell: '800.000 ?', ask: 0 }],
    '→ rồi phím cách': [['ArrowRight', 'Space', 'Enter'], { open: '800.000' }],
  };
  for (const [name, [keys, want]] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    const cell = price(page, 11);
    await cell.focus();
    await type(page, '800000', 'Enter');
    await cell.click();
    assert.equal(await ask(page).count(), 1, name);
    await type(page, ...keys);
    if (want.open !== undefined) assert.equal(await cell.locator('input').inputValue(), want.open, name);
    if (want.at) assert.equal(await at(page), want.at, name);
    if (want.cell) assert.equal(await text(cell), want.cell, name);
    if (want.ask !== undefined) assert.equal(await ask(page).count(), want.ask, name);
    await settled(page);
    assert.deepEqual(sent(world), [], name);
  }, six);
});

// Người khác vừa ghi sổ: máy chủ đổi, trang được báo rồi đọc lại (SO-DOI-TUC-THI-01).
async function theirs(page, world, change) {
  const { reads } = world;
  change(world.trips.find(row => row.id === 11), world);
  world.version += 1;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers: null } })));
  for (const end = Date.now() + 5000; world.reads === reads && Date.now() < end;) await page.waitForTimeout(50);
  await settled(page);
}
const said = page => page.locator('.live-notice').innerText();
async function waiting(page, value = '800000') {
  await price(page, 11).focus();
  await type(page, value, 'Enter');
  assert.equal(await text(price(page, 11)), `${Number(value).toLocaleString('vi-VN')} ?`);
}

test('sổ đổi lúc còn giá chờ: chuyến còn sửa được thì số vẫn chờ, câu hỏi nói sổ đang có bao nhiêu; giá mới đúng bằng số chờ thì thôi; chuyến không còn sửa được thì nói ra', async () => {
  const set = value => row => Object.assign(row, { unit_price_vnd: value, amount_vnd: value, is_missing_price: false });
  const ways = {
    'người khác đổi nơi đi': [row => { row.origin = 'Nơi khác'; }, '800.000 ?', /^Giá chỉ 800\.000 đ\?\s*Sửa lại/],
    'người khác ghi giá khác': [set('75000000'), '800.000 ?', /^Giá chỉ 800\.000 đ\?\s*Sổ đang có 75\.000\.000 đ/],
    'người khác ghi đúng số đó': [set('800000'), '800.000'],
    'chuyến bị xóa': [row => { row.deleted = true; }, null, null, /Chưa lưu.*800\.000.*DEMU1000011/s],
    'chuyến bị loại': [row => { row.status = 'rejected'; }, 'Thiếu giá', null, /Chưa lưu.*800\.000.*DEMU1000011/s],
    'chuyến thành chờ kiểm': [row => { row.status = 'pending_review'; }, null, null, /Chưa lưu.*800\.000.*DEMU1000011/s],
  };
  for (const [name, [change, cell, question, notice]] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    await waiting(page);
    await theirs(page, world, change);
    if (cell !== null) assert.equal(await text(price(page, 11)), cell, name);
    if (question) { await price(page, 11).click(); assert.match(await text(ask(page)), question, name); }
    if (notice) assert.match(await said(page), notice, name);
    assert.equal(await page.locator('.odd-count').count(), question ? 1 : 0, name);
    assert.deepEqual(sent(world), [], name);
  }, six);
});

// Trả lời nhanh nhiều giá liền: lệnh trước ghi xong giữa → và Enter thì lời đồng ý không được rơi mất.
test('đang đứng ở Vẫn ghi mà sổ vẽ lại, câu hỏi y nguyên: con trỏ vẫn ở đó, Enter ghi đúng một lần', async () => withPage(async ({ page, world }) => {
  await waiting(page);
  await price(page, 11).click();
  await type(page, 'ArrowRight');
  await theirs(page, world, () => { world.trips.find(row => row.id === 15).origin = 'Nơi khác'; });
  assert.deepEqual([await at(page), await ask(page).count()], ['price-yes', 1]);
  await type(page, 'Enter');
  assert.equal(await at(page), 'trip-12 giá');
  await settled(page);
  assert.deepEqual(sent(world), [[11, '800000']]);
}, six));

test('câu hỏi đang mở mà sổ vẽ lại: câu hỏi mở lại ở đúng ô với số mới của sổ; đang đứng ở Vẫn ghi thì con trỏ về ô, Enter không ghi', async () => {
  for (const arrow of [false, true]) await withPage(async ({ page, world }) => {
    await waiting(page);
    await price(page, 11).click();
    if (arrow) { await type(page, 'ArrowRight'); assert.equal(await at(page), 'price-yes'); }
    await theirs(page, world, row => Object.assign(row, { unit_price_vnd: '75000000', amount_vnd: '75000000', is_missing_price: false }));
    assert.equal(await at(page), 'trip-11 giá');
    assert.match(await text(ask(page)), /Sổ đang có 75\.000\.000 đ/);
    await type(page, 'Enter');
    assert.equal(await price(page, 11).locator('input').inputValue(), '800.000');
    await settled(page);
    assert.deepEqual(sent(world), []);
  }, six);
});

test('Vẫn ghi: lệnh giá mang phụ phí đang có trong sổ lúc đó; máy chủ từ chối thì như giá gõ thường', async () => {
  await withPage(async ({ page, world }) => {
    await waiting(page);
    await theirs(page, world, row => { row.other_fee_vnd = '300000'; });
    await price(page, 11).click();
    await page.locator('.price-yes').click();
    await settled(page);
    assert.deepEqual(posts(world).filter(([path]) => path.endsWith('/price')).map(([, body]) => [body.unit_price_vnd, body.other_fee_vnd]), [['800000', '300000']]);
  }, six);
  await withPage(async ({ page, world }) => {
    await waiting(page);
    await price(page, 11).click();
    world.failNext = { error: 'INVALID', message: 'Lý do thử.' };
    await page.locator('.price-yes').click();
    await settled(page);
    assert.equal(await text(price(page, 11)), 'Thiếu giá');
    assert.match(await said(page), /Chưa lưu/);
    assert.equal(await page.locator('.odd-count').count(), 0);
  }, six);
});

test('chuột: bấm đúp Vẫn ghi là một lần và không rơi xuống ô dưới; bấm đúp ô chờ, bấm đúp nút đếm không ghi; gõ giá lạ rồi bấm thẳng ô khác thì số gõ tiếp vào ô vừa bấm', async () => {
  await withPage(async ({ page, world }) => {
    await waiting(page);
    await price(page, 11).click();
    await page.locator('.price-yes').dblclick();
    assert.equal(await at(page), 'trip-12 giá');
    await type(page, '72000000', 'Enter');
    await settled(page);
    assert.deepEqual(sent(world), [[11, '800000'], [12, '72000000']]);
  }, six);
  await withPage(async ({ page, world }) => {
    await waiting(page);
    await price(page, 11).dblclick();
    assert.equal(await price(page, 11).locator('input').inputValue(), '800.000', 'cú thứ hai mở ô để sửa');
    await type(page, 'Escape');
    await price(page, 14).click();
    await page.locator('.odd-count').dblclick();
    assert.equal(await at(page), 'trip-11 giá');
    await price(page, 12).click();
    await type(page, '900000');
    await price(page, 14).click();
    await type(page, '74000000', 'Enter');
    await settled(page);
    assert.deepEqual(sent(world), [[14, '74000000']]);
    assert.deepEqual(await Promise.all([11, 12].map(id => text(price(page, id)))), ['800.000 ?', '900.000 ?']);
  }, six);
});

test('hai tháng: nút đếm mở tháng có giá chờ, trả lời xong về đúng ô của tháng cũ; tự đổi tháng thì không kéo về; đóng tab thì trình duyệt hỏi', async () => withPage(async ({ page, world }) => {
  assert.equal(await leaving(page), false);
  await waiting(page);
  await viewMonth(page, '2026-08');
  assert.equal(await page.locator('.odd-count').innerText(), '1 giá chưa ghi', 'đếm cả sổ');
  await price(page, 91).focus();
  await page.locator('.odd-count').click();
  assert.equal(await at(page), 'trip-11 giá');
  assert.equal(await ask(page).count(), 1);
  await type(page, 'ArrowRight', 'Enter');
  assert.equal(await at(page), 'trip-91 giá', 'về cả tháng cũ');
  await type(page, '71000000', 'Enter');
  assert.equal(await at(page), 'ô dừng');
  await settled(page);
  assert.deepEqual(sent(world), [[11, '800000'], [91, '71000000']]);
  await viewMonth(page, '2026-09');
  await price(page, 12).focus();
  await type(page, '900000', 'Enter');
  await viewMonth(page, '2026-08');
  await viewMonth(page, '2026-09');
  assert.equal(await text(price(page, 12)), '900.000 ?');
  assert.equal(await leaving(page), true);
  await price(page, 12).click();
  await type(page, 'Delete');
  assert.equal(await leaving(page), false);
}, world => { six(world); world.trips.splice(1, 0, trip(91, { month: '2026-08-01', event_date: '2026-08-21' })); }));

async function paste(page, id, value) {
  await settled(page);   // nhịp vẽ sau giá lạ vừa gõ: tới sau khi khung xem lại đã mở thì đóng mất khung
  await price(page, id).focus();
  await page.evaluate(text => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, value);
  await page.locator('.paste-write').click();
}
test('dán cột giá đè lên các giá chờ: chuyến nào ghi xong thì hết chờ, dán dừng giữa chừng thì chuyến chưa ghi vẫn chờ', async () => {
  for (const stop of [false, true]) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await type(page, '800000', 'Enter', '810000', 'Enter', '820000', 'Enter');
    let seen = 0;
    if (stop) await page.route('**/api/v7/trips/price', route => (++seen === 2 ? route.fulfill({ status: 422, json: { error: 'INVALID', message: 'Lý do thử.' } }) : route.fallback()));
    await paste(page, 11, '71000000\n72000000');
    await page.waitForFunction(() => !document.querySelector('.paste-review'));
    await settled(page);
    assert.deepEqual((await prices(page)).slice(0, 3), stop ? ['71.000.000', '810.000 ?', '820.000 ?'] : ['71.000.000', '72.000.000', '820.000 ?']);
    assert.deepEqual(inBook(world).slice(0, 3), ['71000000', stop ? null : '72000000', null]);
    assert.match(await foot(page).innerText(), stop ? /2 giá chưa ghi/ : /1 giá chưa ghi/);
    assert.equal(await ask(page).count(), 0, 'con trỏ về ô đã dán, ô đó không còn chờ');
  }, six);
});

test('bấm Vẫn ghi lúc trang đang ghi cột giá vừa dán: số đó xếp sau các giá đang ghi, không giá nào mất', async () => withPage(async ({ page, world }) => {
  await waiting(page);
  let release;
  const held = new Promise(done => { release = done; });
  await page.route('**/api/v7/trips/price', async route => { await held; await route.fallback(); }, { times: 1 });
  await paste(page, 13, '73000000\n74000000');
  await price(page, 11).click();
  await type(page, 'ArrowRight', 'Enter');
  assert.equal(await at(page), 'trip-12 giá');
  release();
  await page.waitForFunction(() => !document.querySelector('.paste-review'));
  await settled(page);
  assert.deepEqual(sent(world), [[13, '73000000'], [14, '74000000'], [11, '800000']]);
  assert.deepEqual(inBook(world), ['800000', null, '73000000', '74000000', null, null]);
}, six));

test('đang gõ lại ở một ô chờ thì cột giá vừa dán mới ghi xong: ô đang gõ để yên, gõ nốt rồi Enter vào đúng chuyến; Esc thì về giá vừa dán', async () => {
  for (const last of ['Enter', 'Escape']) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await type(page, '800000', 'Enter', '810000', 'Enter');
    let release;
    const held = new Promise(done => { release = done; });
    await page.route('**/api/v7/trips/price', async route => { await held; await route.fallback(); }, { times: 1 });
    await paste(page, 11, '71000000\n72000000');
    await price(page, 12).focus();
    await type(page, '75');
    release();
    await page.waitForFunction(() => !document.querySelector('.paste-review'));
    assert.match(await foot(page).innerText(), /^((?!giá chưa ghi).)*$/s, 'giá vừa dán thay số chờ của cả hai chuyến');
    await type(page, '000000', last);
    const shown = last === 'Enter' ? '75000000' : '72000000';
    await price(page, 12).filter({ hasText: shown.replace(/(?=(\d{3})+$)/g, '.') }).waitFor();
    await settled(page);
    assert.deepEqual(inBook(world).slice(0, 3), ['71000000', shown, null]);
    assert.deepEqual([await page.locator('.price-held').count(), await at(page)], [0, last === 'Enter' ? 'trip-13 giá' : 'trip-12 giá']);
  }, six);
});

test('người khác vừa đổi đúng chuyến đang chờ mà màn chưa vẽ: Vẫn ghi không được nhận, trang nói lý do, số vẫn chờ; màn vẽ xong thì trả lời được', async () => withPage(async ({ page, world }) => {
  await waiting(page);
  let open;
  const gate = new Promise(done => { open = done; });
  await page.route('**/api/v7/trips/price', async route => { await gate; await route.fallback(); }, { times: 1 });
  await type(page, '72000000', 'Enter', '74');   // ô chuyến 13 đang gõ dở nên sổ đọc lại mà chưa vẽ
  await page.route(url => url.pathname === '/api/v7/ledger', route => { Object.assign(world.trips.find(row => row.id === 11), { other_fee_vnd: '300000', origin: 'Nơi khác' }); world.version += 1; return route.fallback(); }, { times: 1 });
  open();
  await settled(page);
  const mouse = name => page.evaluate(event => { document.dispatchEvent(new PointerEvent(event, { bubbles: true })); }, name);
  await mouse('pointerdown');   // chuột còn giữ: sổ vẫn chưa vẽ
  await type(page, 'Escape');
  await price(page, 11).focus();
  await type(page, 'ArrowRight', 'Enter');
  assert.match(await said(page), /Chưa lưu Đơn giá chuyến DEMU1000011.*Sổ vừa thay đổi/s);
  assert.deepEqual([await text(price(page, 11)), await at(page), await ask(page).count()], ['800.000 ?', 'trip-11 giá', 1]);
  assert.deepEqual(sent(world), [[12, '72000000']]);
  await mouse('pointerup');
  await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"]').innerText.includes('Nơi khác'));
  await type(page, 'ArrowRight', 'Enter');
  await settled(page);
  assert.deepEqual(posts(world).filter(([path]) => path.endsWith('/price')).map(([, body]) => [body.trip_id, body.unit_price_vnd, body.other_fee_vnd]), [[12, '72000000', null], [11, '800000', '300000']]);
}, six));

test('giá booking gợi ý mà lạ: Enter để ghi thì số chờ ở ô như giá gõ; xóa số chờ thì nhãn booking hiện lại', async () => withPage(async ({ page, world }) => {
  const cell = price(page, 12), label = await cell.innerText();
  assert.match(label, /booking/);
  await cell.click();
  assert.equal(await cell.locator('input').inputValue(), '4.500.000');
  await type(page, 'Enter');
  assert.deepEqual([await text(cell), await at(page)], ['4.500.000 ?', 'trip-13 giá']);
  await cell.click();
  await type(page, 'Delete');
  assert.equal(await cell.innerText(), label);
  await settled(page);
  assert.deepEqual(sent(world), []);
}, world => { six(world); world.sheetSync.booking_prices = { 12: { text: '4tr5', unit_price_vnd: '4500000' } }; }));

test('chép vùng có giá chờ: chép số của sổ, câu báo nói còn mấy giá chưa ghi', async () => withPage(async ({ page }) => {
  await price(page, 12).focus();
  await type(page, '750000000', 'Enter', '800000', 'Enter');
  await price(page, 11).focus();
  await page.evaluate(() => document.addEventListener('copy', event => { window.copied = event.clipboardData.getData('text/plain'); }));
  await type(page, 'Shift+ArrowDown', 'Shift+ArrowDown', 'Control+c');
  assert.equal(await page.evaluate(() => window.copied), '71000000\n72000000\n');
  assert.match(await page.locator('.cn-toast').innerText(), /Đã chép 3 hàng × 1 cột[\s\S]*Còn 2 giá chưa ghi\./);
}, world => { six(world); world.trips.splice(1, 2, priced(11, '71000000'), priced(12, '72000000')); }));

// Khung bảng thấp, nhiều chuyến: câu hỏi mở ở mọi chỗ của cột giá, cả khi cuộn, không được nằm trên ô giá nào hay thò khỏi màn.
const many = world => { six(world); world.trips = [before, ...Array.from({ length: 20 }, (_, index) => trip(11 + index, { event_date: '2026-09-11' }))]; };
const covers = page => page.evaluate(() => {
  const box = document.querySelector('.price-ask');
  if (!box) return null;
  const seen = getComputedStyle(box).visibility === 'visible', at = box.getBoundingClientRect(), cell = document.activeElement.closest('td').getBoundingClientRect();
  const hits = [...document.querySelectorAll('td.unit-price,td.unit-total')].filter(one => { const its = one.getBoundingClientRect(); return its.left < at.right && at.left < its.right && its.top < at.bottom && at.top < its.bottom; }).length;
  // Trọn trong màn và không thứ gì đè lên hộp (menu trái, cột ghim): bốn góc đều là của hộp.
  const own = [[at.left + 6, at.top + 6], [at.right - 6, at.top + 6], [at.left + 6, at.bottom - 6], [at.right - 6, at.bottom - 6]].every(([x, y]) => box.contains(document.elementFromPoint(x, y)));
  const words = document.createRange(); words.selectNodeContents(box);
  const its = words.getBoundingClientRect(), whole = its.left >= at.left && its.right <= at.right && its.top >= at.top && its.bottom <= at.bottom;   // chữ không thò khỏi hộp
  return { seen, hits, inside: own && whole && at.left >= 0 && at.right <= document.documentElement.clientWidth && at.top >= 0 && at.bottom <= innerHeight, level: at.top <= cell.bottom && at.bottom >= cell.top };
});
const frames = page => page.evaluate(() => new Promise(done => { let left = 3; const next = () => (left-- ? requestAnimationFrame(next) : done()); next(); }));
// Trang cuộn mượt (html{scroll-behavior:smooth}): chờ ô đang đứng nằm yên sáu khung hình rồi mới đo.
const still = page => page.evaluate(() => new Promise(done => {
  let last = null, same = 0;
  const look = () => {
    const { top, left } = document.activeElement.getBoundingClientRect(), now = `${top} ${left}`;
    same = now === last ? same + 1 : 0; last = now;
    if (same === 6) done(); else requestAnimationFrame(look);
  };
  look();
}));
test('câu hỏi không che ô giá nào và nằm trọn trong màn: chuyến đầu, giữa, cuối, sau khi cuộn, ở 1265×560, 1280×560 và 1920×900', async () => {
  for (const [width, height] of [[1265, 560], [1280, 560], [1920, 900]]) await withPage(async ({ page }) => {
    await page.setViewportSize({ width, height });
    await price(page, 11).focus();
    for (let index = 0; index < 20; index++) await type(page, String(800000 + index), 'Enter');
    await settled(page);
    for (const id of [11, 12, 20, 29, 30]) {
      await price(page, id).focus();
      await still(page);
      assert.deepEqual(await covers(page), { seen: true, hits: 0, inside: true, level: true }, `${width} trip-${id}`);
    }
    await page.evaluate(() => window.scrollBy({ top: -120, behavior: 'instant' }));
    await frames(page);
    const after = await covers(page);
    assert.deepEqual([after.hits, after.inside || !after.seen], [0, true], `${width} sau khi cuộn`);
  }, many);
});

// Chrome thật cuộn mượt. Chromium không cửa sổ trên Windows thì không, nên giả nó: lệnh cuộn nào không ghi rõ "instant" thì 300 ms sau mới tới nơi.
const slowScroll = page => page.evaluate(() => {
  const real = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (how) { if (how?.behavior === 'instant') real.call(this, how); else setTimeout(() => real.call(this, { ...how, behavior: 'instant' }), 300); };
});
test('trang cuộn mượt: ↓ tới ô chờ nào thì câu hỏi hiện ngay ở ô đó; cuộn đi chỗ khác rồi bấm → thì về ô đó, tới Vẫn ghi ngay, Enter ghi đúng giá đó', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  await slowScroll(page);
  await price(page, 11).focus();
  for (let index = 0; index < 20; index++) await type(page, String(800000 + index), 'Enter');
  await settled(page);
  await price(page, 11).focus();
  await still(page);
  for (let id = 12; id <= 30; id++) {
    await type(page, 'ArrowDown');
    assert.deepEqual([await at(page), await covers(page)], [`trip-${id} giá`, { seen: true, hits: 0, inside: true, level: true }], `↓ tới trip-${id}`);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await frames(page);
  assert.equal((await covers(page)).seen, false, 'ô đã khuất thì câu hỏi ẩn theo');
  await type(page, 'ArrowRight');
  assert.deepEqual([await at(page), await ask(page).isVisible()], ['price-yes', true]);
  await type(page, 'Enter');
  await settled(page);
  assert.deepEqual(sent(world), [[30, '800019']]);
}, many));

// Câu và nút đếm đang hiện ở dòng tổng: [chữ, đọc trọn không] (không cắt "…", hai đầu nằm trong khung, không bị cột ghim hay ô dừng đè).
const footParts = page => page.evaluate(() => {
  const frame = document.querySelector('.trip-foot').getBoundingClientRect(), stop = document.querySelector('td.unit-total').getBoundingClientRect();
  return [...document.querySelectorAll('.odd-extra,.odd-count')].filter(el => el.getClientRects().length).map(el => {
    const words = document.createRange(); words.selectNodeContents(el);
    const at = el.getBoundingClientRect(), its = words.getBoundingClientRect(), y = at.top + at.height / 2;
    return [el.innerText.trim(), its.left >= at.left - 1 && its.right <= at.right + 1 && at.left >= frame.left && at.right <= stop.left && [at.left + 2, at.right - 2].every(x => el.contains(document.elementFromPoint(x, y)))];
  });
});
// Phông nào của máy cũng vậy (Ubuntu không có Segoe UI, chữ rộng hơn một phần năm): thu hẹp chính ô chữ từng 20px, như khi bảng cuộn ngang.
test('dòng tổng hẹp dần: bỏ "Hết chuyến ·" trước, rồi nút đếm, còn con số; phần nào đang hiện cũng đọc trọn. Một số hay hai số, hiện đủ năm cột phí cũng vậy', async () => withPage(async ({ page }) => {
  const narrow = async numbers => {
    const ways = [], room = await foot(page).evaluate(note => note.clientWidth);
    for (let cut = 0; cut < room - 80; cut += 20) {
      await foot(page).evaluate((note, left) => note.style.setProperty('--note-cut', `${left}px`), cut);
      await frames(page);
      const parts = await footParts(page), [[said]] = parts, way = `${said.startsWith('Hết chuyến · ') ? 'câu ' : ''}số${parts.length > 1 ? ' nút' : ''}`;
      const roomy = await page.evaluate(() => { const words = document.createRange(); words.selectNodeContents(document.querySelector('.odd-extra')); return words.getBoundingClientRect().width <= document.querySelector('.odd-end').clientWidth; });
      assert.ok(said.endsWith(`chưa ghi ${numbers}`), `hẹp ${cut}px: ${said}`);
      if (way !== 'số' || roomy) assert.ok(parts.every(part => part[1]), `hẹp ${cut}px: ${JSON.stringify(parts)}`);   // chỉ còn con số mà ô vẫn không đủ thì mới được "…"
      if (ways.at(-1) !== way) ways.push(way);
    }
    return ways;
  };
  await page.setViewportSize({ width: 1920, height: 620 });
  await price(page, 16).focus();
  await type(page, '800000', 'Enter', '77000000', 'Enter');
  await settled(page);
  assert.deepEqual(await narrow('77.000.000'), ['câu số nút', 'số nút', 'số']);
  await type(page, '75000000', 'Enter');
  assert.deepEqual(await narrow('77.000.000, 75.000.000'), ['câu số nút', 'số nút', 'số']);
  await page.keyboard.press('Escape');
  await type(page, '77000000', 'Enter');
  await page.setViewportSize({ width: 1265, height: 620 });
  await page.locator('.fee-cols-toggle').click();
  await settled(page);
  assert.equal(await page.locator('tr[data-row="trip-11"]>td.fee.own').count(), 5, 'đủ năm cột phí');
  for (const width of [1265, 1366, 1440, 1600, 1920]) {
    await page.setViewportSize({ width, height: 620 });
    await frames(page);
    const parts = await footParts(page);
    assert.ok(parts[0][0].endsWith('chưa ghi 77.000.000') && parts.every(part => part[1]), `${width}: ${JSON.stringify(parts)}`);
  }
}, world => { twoFees(world); world.feeColumns = [1, 2, 3, 4, 5]; }));

// Cửa sổ hẹp, bảng cuộn ngang: cuộn tới đâu thì hộp vẫn trọn (menu trái đè lên mọi hộp nổi), số gõ dư vẫn đọc đủ ở đoạn còn thấy của dòng tổng.
test('cửa sổ 800px và 900px, bảng cuộn ngang ở mọi mức: câu hỏi nằm trọn, không che ô giá; số gõ dư và nút đếm ở dòng tổng đọc trọn', async () => {
  // Số dài nhất còn nhận (gần một nghìn tỷ) làm câu hỏi dài nhất: chỉ xét hộp.
  for (const [width, value] of [[800, '800000'], [900, '800000'], [800, '999000000000']]) await withPage(async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await settled(page);
    await price(page, 16).focus();
    await type(page, value, 'Enter', '77000000', 'Enter');
    await settled(page);
    const frame = page.locator('.trip-body-scroll'), end = await frame.evaluate(box => box.scrollWidth - box.clientWidth);
    assert.ok(end > 20, `${width}: bảng phải rộng hơn khung`);
    const slide = async left => { await frame.evaluate((box, to) => { box.scrollLeft = to; }, left); await frames(page); };
    const steps = [0.4, 0.55, 0.7, 0.85, 1].map(part => Math.round(end * part));
    // Chật thì giữ con số; bỏ câu rồi (Esc) thì nút đếm về lại.
    if (value === '800000') {
      for (const left of steps) { await slide(left); assert.deepEqual(await footParts(page), [['chưa ghi 77.000.000', true]], `${width}, cuộn ${left}/${end}`); }
      await page.keyboard.press('Escape');
      for (const left of steps) { await slide(left); assert.deepEqual(await footParts(page), [['1 giá chưa ghi', true]], `${width}, cuộn ${left}/${end}, đã bỏ câu`); }
    }
    await price(page, 16).focus();
    await still(page);
    for (const left of steps) {
      await slide(left);
      assert.deepEqual(await covers(page), { seen: true, hits: 0, inside: true, level: true }, `${width}, ${value}, cuộn ${left}/${end}`);
    }
  }, twoFees);
});

test('số chờ dài 800.000.000 đọc trọn ở 1265px và 1280px, cả khi hiện hết cột phí; chữ đủ tương phản', async () => {
  for (const width of [1265, 1280]) await withPage(async ({ page }) => {
    await page.setViewportSize({ width, height: 620 });
    await price(page, 11).focus();
    await type(page, '800000000', 'Enter');
    await settled(page);
    const fits = () => price(page, 11).evaluate(cell => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      const words = [...range.getClientRects()], box = cell.getBoundingClientRect(), mark = cell.querySelector('.odd-q').getBoundingClientRect();
      const number = document.createRange(); number.selectNodeContents(cell.firstChild);
      const digits = number.getBoundingClientRect();
      return { inside: words.every(one => one.left >= box.left && one.right <= box.right), apart: digits.right <= mark.left + 1, line: Math.round(digits.height) < 30 };
    });
    assert.deepEqual(await fits(), { inside: true, apart: true, line: true }, `${width}`);
    await page.locator('.fee-cols-toggle').click();
    await settled(page);
    assert.equal(await page.locator('tr[data-row="trip-11"]>td.fee.own').count(), 5, 'đủ năm cột phí');
    assert.deepEqual(await fits(), { inside: true, apart: true, line: true }, `${width}, hiện hết cột phí`);
    // Tương phản chữ của số chờ, của nút đếm, trên nền thật của nó (WCAG 4.5:1).
    const contrast = selector => page.locator(selector).first().evaluate(el => {
      const rgb = text => text.match(/[\d.]+/g).slice(0, 3).map(Number), light = ([r, g, b]) => [r, g, b].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      let under = el;
      while (/^rgba\(.*, 0\)$|^transparent$/.test(getComputedStyle(under).backgroundColor)) under = under.parentElement;
      const a = light(rgb(getComputedStyle(el).color)), b = light(rgb(getComputedStyle(under).backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    for (const selector of ['td.price-held', '.price-held>.odd-q', '.odd-count']) assert.ok(await contrast(selector) >= 4.5, `${selector} ${await contrast(selector)}`);
  }, world => { twoFees(world); world.feeColumns = [1, 2, 3, 4, 5]; });
});

test('chỉ dùng bàn phím: ↑ quay lại ô chờ, trình đọc màn hình nghe số và câu hỏi, → Enter ghi rồi về chỗ cũ', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '72000000', 'Enter', '800000', 'Enter', '74000000', 'Enter');
  assert.equal(await at(page), 'trip-14 giá');
  await type(page, 'ArrowUp', 'ArrowUp');
  assert.equal(await at(page), 'trip-12 giá');
  const cell = price(page, 12);
  assert.match(await cell.getAttribute('aria-label'), /Đơn giá 800\.000.*chưa ghi/);
  assert.match(await cell.getAttribute('aria-description'), /800\.000 đ\?.*Enter để sửa, mũi tên phải rồi Enter để vẫn ghi/);
  assert.equal(await ask(page).getAttribute('role'), 'group');
  await type(page, 'ArrowRight', 'Enter');
  assert.equal(await at(page), 'trip-14 giá');
  assert.doesNotMatch(await cell.getAttribute('aria-label') ?? '', /chưa ghi/);
  assert.equal(await cell.getAttribute('aria-description'), null);
  await type(page, '75000000', 'Enter');
  await settled(page);
  assert.deepEqual(inBook(world), ['72000000', '800000', '74000000', '75000000', null, null]);
}, six));

// Số gõ tiếp là giá của chuyến vừa mất. Từng xuống hàng dưới ô vừa trả lời: số đó đè giá của chuyến khác; chuyến dời sang tháng khác thì mất im lặng.
test('chỗ về không còn (chuyến vừa bị người khác xóa hay dời tháng) thì con trỏ tới ô dừng: số gõ tiếp không vào chuyến khác, dòng tổng nêu số đó', async () => {
  const gone = row => { row.deleted = true; }, moved = row => Object.assign(row, { month: '2026-10-01', event_date: '2026-10-03' }), yes = ['ArrowRight', 'Enter'];
  // far: câu hỏi ở tháng khác với chỗ về.
  const ways = [['xóa, cùng tháng, Vẫn ghi', gone, false, yes], ['dời, cùng tháng, Esc', moved, false, ['Escape']], ['dời, tháng khác, Vẫn ghi', moved, true, yes], ['xóa, tháng khác, Esc', gone, true, ['Escape']]];
  for (const [why, change, far, answer] of ways) await withPage(async ({ page, world }) => {
    const id = far ? 91 : 11;
    if (far) await viewMonth(page, '2026-08');
    await price(page, id).focus();
    await type(page, '800000', 'Enter');
    if (far) await viewMonth(page, '2026-09');
    await price(page, 15).focus();                            // chỗ về
    await page.locator('.odd-count').click();
    assert.equal(await at(page), `trip-${id} giá`, why);
    await theirs(page, world, () => change(world.trips.find(row => row.id === 15)));
    await type(page, ...answer);
    assert.equal(await at(page), 'ô dừng', why);
    await type(page, '75000000', 'Enter');
    await settled(page);
    assert.match(await foot(page).innerText(), /Hết chuyến · chưa ghi 75\.000\.000/, why);
    assert.deepEqual(sent(world), answer === yes ? [[id, '800000']] : [], why);
  }, world => { six(world); world.trips.splice(1, 0, ...[91, 92].map(id => trip(id, { month: '2026-08-01', event_date: `2026-08-${id - 70}` }))); });
});

test('gõ dở một số ở ô dừng rồi đổi tháng: số đó còn trong câu của tháng ấy, không vào chuyến nào', async () => withPage(async ({ page, world }) => {
  await price(page, 16).focus();
  await type(page, '76000000', 'Enter', '77000000');
  await viewMonth(page, '2026-08');
  assert.doesNotMatch(await foot(page).innerText(), /chưa ghi/);
  await viewMonth(page, '2026-09');
  assert.match(await foot(page).innerText(), /Hết chuyến · chưa ghi 77\.000\.000/);
  assert.equal(await leaving(page), true, 'số chưa vào sổ thì đóng tab phải hỏi');
  await settled(page);
  assert.deepEqual(sent(world), [[16, '76000000']]);
}, six));

test('lọc Ghi chú: Enter ở chuyến có ghi chú cuối cùng tới ô dừng, số gõ dư nêu ở dòng tổng', async () => withPage(async ({ page, world }) => {
  await page.locator('.note-filter').click();
  await price(page, 11).focus();
  await type(page, '71000000', 'Enter');
  assert.equal(await at(page), 'trip-13 giá', 'chỉ các chuyến đang hiện');
  await type(page, '73000000', 'Enter');
  assert.equal(await at(page), 'ô dừng');
  await type(page, '77000000', 'Enter');
  assert.equal(await page.locator('.odd-extra').isVisible(), true);
  assert.match(await foot(page).innerText(), /Hết chuyến · chưa ghi 77\.000\.000/);
  await settled(page);
  assert.deepEqual(sent(world), [[11, '71000000'], [13, '73000000']]);
}, world => {
  six(world);
  for (const row of world.trips) row.cell_notes = [11, 13].includes(row.id) ? { unit_price_vnd: { text: 'Hỏi lại giá', by: 'nhap', at: '2026-09-20T03:00:00Z' } } : {};
}));
