/* Trình duyệt (Playwright): đơn giá lạ chờ ở ô, không lấy con trỏ (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md).
 * Ca nào cũng đếm lệnh gửi đi, gõ thêm một số sau cùng rồi đọc lại sổ. Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, posts, settled, viewMonth, leaving, nhapLoi } = require('./so-khach-v7-browser-world');

// Sổ sáu chuyến chưa có giá, thêm một chuyến tháng trước giá 70 triệu làm giá mốc.
const trip = (id, more = {}) => ({ id, month: '2026-09-01', container: `DEMU10000${id}`, carrier: 'Tàu thử', event_date: `2026-09-${String(id).padStart(2, '0')}`, origin: 'Nơi A', destination: 'Nơi B',
  unit_price_vnd: null, other_fee_vnd: null, amount_vnd: null, status: 'confirmed', is_missing_price: true, is_fee_only: false, editable: true, info_editable: true, deleted: false, ...more });
const priced = (id, price, more = {}) => trip(id, { unit_price_vnd: price, amount_vnd: price, is_missing_price: false, ...more });
const before = priced(90, '70000000', { month: '2026-08-01', event_date: '2026-08-20' });
const six = world => { world.legacy = []; world.trips = [before, ...[11, 12, 13, 14, 15, 16].map(id => trip(id))]; };

const price = (page, id) => page.locator(`tr[data-row="trip-${id}"]>td.unit-price`);
const type = async (page, ...keys) => { for (const key of keys) await (/^-?\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key)); };
// Tìm ô và đọc ô trong một bước. locator.evaluateAll là hai bước: sổ vẽ lại ở giữa thì đọc phải ô đã rời trang, "830.000 ?" ra "830.000?".
const prices = page => page.evaluate(() => [...document.querySelectorAll('.trip-list tr[data-row]>td.unit-price')].map(cell => cell.innerText.replace(/\s+/g, ' ').trim()));
const sent = world => posts(world).filter(([path]) => path.endsWith('/price')).map(([, body]) => [body.trip_id, body.unit_price_vnd]);
const text = async locator => (await locator.innerText()).replace(/\s+/g, ' ').trim();   // dấu hỏi nằm riêng ở lề ô nên innerText chèn xuống dòng
// Dòng tổng nói gì: cả câu (chữ rê chuột: đủ các số cả khi chật nên đang nêu tắt, phông của máy khác rộng hơn), rồi nút đếm. Vừa chỗ hay không thì xem bằng footParts.
const footSays = page => page.evaluate(() => [...document.querySelectorAll('.trip-foot .odd-end>*')].map(el => el.title || el.textContent).join(' ').replace(/\s+/g, ' ').trim());
const ask = page => page.locator('.price-ask');
// Vừa gõ xong một giá thì sổ vẽ lại ở nhịp sau; đang gõ hay đang hỏi thì hẹn lại 0,3 giây (paintWhenFree), lượt đó settled không đếm. Chờ ngay trong trang:
// hẹn giờ đặt trước thì tới trước.
const painted = page => page.evaluate(() => new Promise(done => { setTimeout(done, 320); }));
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
  assert.match(await footSays(page), /2 giá chưa ghi/);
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
  await page.keyboard.type('74.000.000');                    // gõ lại y như đang hiện: nay hết lạ nên ghi
  await type(page, 'Enter');
  await type(page, 'ArrowRight', 'Enter');                   // Vẫn ghi
  assert.equal(await at(page), 'trip-14 giá');
  await type(page, 'Enter', 'Enter');                        // mở ra xem rồi đi tiếp: vẫn chờ
  await type(page, '76000000', 'Enter', 'ArrowRight', 'Enter');
  assert.equal(await at(page), 'ô dừng');
  await settled(page);
  assert.deepEqual(await prices(page), ['72.000.000', '74.000.000', '75.000.000', '71.000.000 ?', '76.000.000', '73.000.000']);
  assert.deepEqual(inBook(world), ['72000000', '74000000', '75000000', null, '76000000', '73000000']);
}, world => { six(world); world.trips.shift(); }));

test('giá chờ của dòng sổ gốc: sổ vừa có thêm giá nên số đó hết lạ, mở ra rồi đóng thì vẫn chờ, gõ lại y như đang hiện thì ghi', async () => withPage(async ({ page, world }) => {
  const old = page.locator('tr[data-row="legacy-21"]>td.unit-price');
  await old.focus();
  await type(page, '400000000', 'Enter');
  await price(page, 11).click();
  await type(page, '90000000', 'Enter');
  await settled(page);
  await old.click();
  await type(page, 'Enter', 'Enter');
  assert.equal(await text(old), '400.000.000 ?');
  await old.click();
  await page.keyboard.type('400.000.000');
  await type(page, 'Enter');
  await settled(page);
  assert.deepEqual([await text(old), world.legacy[0].current.unit_price_vnd, await footSays(page)], ['400.000.000', '400000000', '']);
}, world => { const old = world.legacy[0]; six(world); world.legacy = [old]; old.current.event_date = '2026-09-20'; }));

test('gõ giá từ trên xuống qua hai dòng sổ gốc: ghi cả hai, con trỏ đi tiếp như ở chuyến web', async () => withPage(async ({ page, world }) => {
  await price(page, 16).click();
  await type(page, '76000000', 'Enter', '77000000', 'Enter');
  assert.equal(await at(page), 'legacy-32 giá');
  await type(page, '78000000', 'Enter');
  assert.equal(await at(page), 'ô dừng');
  await settled(page);
  assert.deepEqual([sent(world), world.legacy.map(row => row.current.unit_price_vnd), await footSays(page)], [[[16, '76000000']], ['77000000', '78000000'], '']);
}, world => {
  const [old] = world.legacy;
  six(world);
  world.legacy = [31, 32].map(id => ({ ...structuredClone(old), id, fee_lines: [], source_total_vnd: '0', display: { ...old.display, row: id, container: `OLDU10000${id}`, date: `2026-09-${id - 2}`, unit_price: '', fee_vnd: '' },
    current: { ...old.current, container: `OLDU10000${id}`, event_date: `2026-09-${id - 2}`, unit_price_vnd: null, other_fee_vnd: null, counted_vnd: '0' } }));
}));

test('giá lạ, Tab, gõ phụ phí, quay lại bấm Vẫn ghi: con trỏ về đúng ô phụ phí vừa rời, số gõ tiếp vào ô đó; đang gõ dở thì số ấy được ghi, con trỏ sang giá chuyến sau', async () => {
  for (const half of [false, true]) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await type(page, '800000', 'Tab', '300000', 'Tab');
    if (half) await type(page, '500000');
    assert.equal(await at(page), 'trip-11 phí 2');
    await price(page, 11).click();
    assert.equal(await at(page), 'trip-11 giá');
    assert.match(await ask(page).innerText(), /^Giá chỉ 800\.000 đ\?/);
    await page.locator('.price-yes').click();
    assert.equal(await at(page), half ? 'trip-12 giá' : 'trip-11 phí 2');
    await type(page, half ? '72000000' : '500000', 'Enter');
    await settled(page);
    assert.deepEqual(inBook(world).slice(0, 2), ['800000', half ? '72000000' : null]);
    assert.deepEqual([feesOf(world, 11), feesOf(world, 12)], [[[1, '300000'], [2, '500000']], []]);
    assert.equal(await price(page, 11).innerText(), '800.000');
  }, twoFees);
});

// Enter ở ô phụ phí đưa con trỏ xuống ô phụ phí hàng dưới, nhưng số kế tiếp trên giấy là giá chuyến sau. Từng về lại cột phụ phí: 75 và 76 triệu ghi luôn
// thành phụ phí của chuyến 12, 13 mà không hỏi, vì phụ phí không có giá mốc để so.
test('gõ theo hàng (giá, Tab, phụ phí, Enter) rồi quay lại sửa hay ghi giá đầu: giá gõ tiếp vào ô giá chuyến sau, không thành phụ phí; hết chuyến thì nêu ở dòng tổng', async () => {
  const row = [11, '7400000', 'Tab', '300000', 'Enter'], rest = ['75000000', 'Enter', '76000000', 'Enter'], old = [[2, '100000']];
  for (const [list, back, more, book, fees, foot] of [
    [[...row, 11, '74000000', 'Enter'], 'trip-12 giá', rest, ['74000000', '75000000', '76000000', null, null, null], { 11: [[1, '300000']], 16: [[1, '100000'], ...old] }, ''],
    [[...row, 11, 'ArrowRight', 'Enter'], 'trip-12 giá', rest, ['7400000', '75000000', '76000000', null, null, null], { 11: [[1, '300000']], 16: [[1, '100000'], ...old] }, ''],
    [[11, '7400000', 'Enter', 16, '76000000', 'Tab', '300000', 'Enter', 11, '74000000', 'Enter'], 'ô dừng', ['77000000', 'Enter'],
      ['74000000', null, null, null, null, '76000000'], { 16: [[1, '300000'], ...old] }, 'Chưa ghi 77.000.000'],
  ]) await withPage(async ({ page, world }) => {
    await steps(page, list);
    assert.equal(await at(page), back, `${list}`);
    await type(page, ...more);
    await settled(page);
    assert.deepEqual([inBook(world), Object.fromEntries([11, 12, 13, 14, 15, 16].map(id => [id, feesOf(world, id).sort()]).filter(([, lines]) => lines.length)), await footSays(page)], [book, fees, foot], `${list}`);
  }, twoFees);
});

test('trả lời bằng chuột: ô mà con trỏ về có khung như lúc tới bằng phím, ở cột giá và cột phụ phí', async () => {
  const ring = page => page.evaluate(() => { const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement); return `${outlineStyle} ${outlineWidth}`; });
  for (const [last, place] of [[['72000000', 'Enter'], 'trip-13 giá'], [['72000000', 'Tab'], 'trip-12 phí 1']]) await withPage(async ({ page }) => {
    await price(page, 11).focus();
    await type(page, '811000', 'Enter', ...last);
    await price(page, 11).click();
    await ask(page).locator('.price-yes').click();
    assert.deepEqual([await at(page), await ring(page)], [place, 'solid 2px']);
  }, twoFees);
});

test('gõ dư một giá sau chuyến cuối: không vào chuyến nào, dòng tổng nêu số đó, cả sau khi giá cuối lưu xong và sổ vẽ lại', async () => withPage(async ({ page, world }) => {
  await price(page, 15).focus();
  await type(page, '75000000', 'Enter', '76000000', 'Enter');
  assert.equal(await at(page), 'ô dừng');
  await type(page, '77000000');
  assert.match(await footSays(page), /Hết chuyến · chưa ghi 77\.000\.000/, 'thấy ngay lúc gõ');
  await settled(page);
  assert.equal(await at(page), 'ô dừng', 'sổ vẽ lại: con trỏ và số gõ dở còn nguyên');
  await type(page, '0', 'Enter', '78000000', 'Enter');
  assert.match(await footSays(page), /Hết chuyến · chưa ghi 770\.000\.000, 78\.000\.000/);
  await settled(page);
  assert.deepEqual(sent(world), [[15, '75000000'], [16, '76000000']]);
  // Số đó thuộc chuyến khác: gõ vào chuyến ấy thì nó rời câu; Esc ở ô dừng thì câu hết.
  await price(page, 12).click();
  await type(page, '78000000', 'Enter');
  assert.match(await footSays(page), /Hết chuyến · chưa ghi 770\.000\.000(?!,)/);
  await page.locator('td.unit-total').focus();
  await type(page, 'Escape');
  assert.doesNotMatch(await footSays(page), /chưa ghi/);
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
  assert.match(await footSays(page), /Hết chuyến · chưa ghi 77\.000\.000[\s\S]*1 giá chưa ghi/);
  assert.deepEqual(inBook(world), [null, '72000000', null, '74000000', '75000000', '76000000']);
  assert.equal(await at(page), 'ô dừng');
  // Mỗi lần Esc đóng một thứ: câu "Hết chuyến" trước, bộ lọc sau; giá chờ còn nguyên.
  await type(page, 'Escape');
  assert.deepEqual([/Hết chuyến/.test(await footSays(page)), await page.locator('.trip-card.is-todo').count()], [false, 1]);
  await type(page, 'Escape');
  assert.equal(await page.locator('.trip-card.is-todo').count(), 0);
  assert.equal(await text(price(page, 13)), '800.000 ?');
}, six));

test('đang lọc Cần xử lý (dòng tổng ẩn): Enter qua chuyến cuối mà không gõ gì, ngừng tay một lúc: ô dừng vẫn còn đó, số gõ tiếp được nêu', async () => withPage(async ({ page, world }) => {
  await page.locator('.todo-filter').click();
  await price(page, 16).click();
  await type(page, 'Enter');
  await page.evaluate(() => new Promise(done => { setTimeout(done, 400); }));
  assert.deepEqual([await at(page), await page.locator('td.unit-total').isVisible(), await footSays(page)], ['ô dừng', true, '']);
  await page.keyboard.type('-77000000');   // giá không có số âm: dấu trừ không tính, như ở mọi ô giá
  await type(page, 'Enter');
  assert.equal(await footSays(page), 'Hết chuyến · chưa ghi 77.000.000');
  assert.deepEqual(sent(world), []);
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

// Hộp mở từ một ô cũng vậy: giá ghi xong lúc hộp còn mở thì hàng bị ẩn, đóng hộp không còn ô nào để về, phụ phí gõ tiếp mất.
test('đang lọc Cần xử lý: giá vừa ghi xong lúc ghi chú hay khung phụ phí của hàng đó còn mở: hàng chưa bị ẩn, đóng lại thì về đúng ô, số gõ tiếp vào sổ', async () => {
  const feeOf = page => page.locator('tr[data-row="trip-11"]>td[data-fee-type="1"]'), other = page => page.locator('tr[data-row="trip-11"]>td.fee:not(.own)');
  const ways = {
    'ghi chú ở ô phí': [async page => { await feeOf(page).focus(); await type(page, 'Shift+F2'); await page.keyboard.type('nho hoi'); }, ['Enter'], 'trip-11 phí 1'],
    'ghi chú rồi thôi': [async page => { await feeOf(page).focus(); await type(page, 'Shift+F2'); }, ['Escape'], 'trip-11 phí 1'],
    'khung phụ phí ở ô Khác': [async page => { await other(page).focus(); await type(page, 'Enter'); await page.locator('.fee-drawer .fee-add-amount').waitFor(); }, ['Escape'], 'trip-11 ô khác'],
  };
  for (const [name, [open, close, back]] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    let answer;
    const held = new Promise(done => { answer = done; });
    await page.route('**/api/v7/trips/price', async route => { await held; await route.fallback(); });
    await page.locator('.todo-filter').click();
    await price(page, 11).focus();
    await type(page, '72000000', 'Tab');
    await open(page);
    answer();
    await settled(page);
    assert.deepEqual([await page.locator('.todo-filter').innerText(), await price(page, 11).isVisible()], ['Cần xử lý (5)', true], name);
    await type(page, ...close);
    assert.equal((await at(page)).slice(0, back.length), back, name);
    if (back !== 'trip-11 phí 1') await feeOf(page).focus();
    await type(page, '300000', 'Enter');
    await settled(page);
    assert.deepEqual([sent(world), feesOf(world, 11), await price(page, 11).isVisible()], [[[11, '72000000']], [[1, '300000']], false], name);
  }, world => { twoFees(world); world.trips.forEach(row => { row.cell_notes = {}; }); });
});

test('phụ phí của dòng sổ gốc còn chờ giá: số không gửi đi, nêu ở dòng tổng kèm số dòng; dòng đó giấy có nên phụ phí của chuyến sau vẫn đúng chỗ', async () => withPage(async ({ page, world }) => {
  const old = page.locator('tr[data-row="legacy-21"]>td.unit-price');
  await old.focus();
  await type(page, '800000', 'Tab', '300000', 'Tab', '200000', 'Enter', '210000', 'Enter');
  await settled(page);
  assert.match(await footSays(page), /Chưa ghi 300\.000 \(dòng 1\), 200\.000 \(dòng 1\)/);
  assert.deepEqual([await text(old), feesOf(world, 11), posts(world).filter(([path]) => path.includes('fee')).length, await at(page)], ['800.000 ?', [[2, '210000']], 1, 'trip-12 phí 2']);
}, world => { const old = world.legacy[0]; twoFees(world); world.legacy = [old]; }));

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
    '→ rồi ←': [['ArrowRight', 'ArrowLeft', 'Enter'], { open: '800.000' }],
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
    // Đường nhập mới: người khác đổi đúng ô đang chờ là đụng số (spec lõi mục 7 điểm 6), không còn câu hỏi; ô giữ số đã gõ cạnh số của sổ và hai nút.
    'người khác ghi giá khác': nhapLoi ? [set('75000000'), '800.000 chưa lưu · sổ đang có 75.000.000 Ghi số của tôi Giữ số đang có']
      : [set('75000000'), '800.000 ?', /^Giá chỉ 800\.000 đ\?\s*Sổ đang có 75\.000\.000 đ/],
    'người khác ghi đúng số đó': [set('800000'), '800.000'],
    'chuyến bị xóa': [row => { row.deleted = true; }, null, null, nhapLoi ? /Chưa lưu Đơn giá chuyến DEMU1000011 \(800\.000 đ\): dòng này không còn trong sổ\./ : /Chưa lưu.*800\.000.*DEMU1000011/s],
    'chuyến bị loại': [row => { row.status = 'rejected'; }, 'Thiếu giá', null, /Chưa lưu.*800\.000.*DEMU1000011/s],
    'chuyến thành chờ kiểm': [row => { row.status = 'pending_review'; }, null, null, /Chưa lưu.*800\.000.*DEMU1000011/s],
  };
  for (const [name, [change, cell, question, notice]] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    await waiting(page);
    await theirs(page, world, change);
    if (cell !== null) assert.equal(await text(price(page, 11)), cell, name);
    if (question) { await price(page, 11).click(); assert.match(await text(ask(page)), question, name); }
    if (notice) assert.match(await said(page), notice, name);
    // Đường nhập mới: giá chờ của chuyến đã xóa còn nằm ở khay "Chưa vào ô nào" (spec lõi mục 6).
    if (nhapLoi && name === 'chuyến bị xóa') assert.equal(await footSays(page), 'Chưa vào ô nào:800.000×', name);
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
    // Đường nhập mới: đụng số (spec lõi mục 7 điểm 6), không còn câu hỏi; Enter mở ô với số của sổ, không ghi số đã gõ.
    if (nhapLoi) assert.deepEqual([await ask(page).count(), await text(price(page, 11))], [0, '800.000 chưa lưu · sổ đang có 75.000.000 Ghi số của tôi Giữ số đang có']);
    else assert.match(await text(ask(page)), /Sổ đang có 75\.000\.000 đ/);
    await type(page, 'Enter');
    assert.equal(await price(page, 11).locator('input').inputValue(), nhapLoi ? '75.000.000' : '800.000');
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
    // Đường nhập mới: lệnh chỉ mang số đã thấy của ô giá (saw, giao thức mục 4), không mang phụ phí của dòng.
    assert.deepEqual(posts(world).filter(([path]) => path.endsWith('/price')).map(([, body]) => [body.unit_price_vnd, body.other_fee_vnd, body.saw]),
      [nhapLoi ? ['800000', undefined, { state: 'null', month: '2026-09' }] : ['800000', '300000', undefined]]);
  }, six);
  await withPage(async ({ page, world }) => {
    await waiting(page);
    await price(page, 11).click();
    world.failNext = { error: 'INVALID', message: 'Lý do thử.' };
    await page.locator('.price-yes').click();
    await settled(page);
    // Đường nhập mới: số bị từ chối đứng lại cạnh số của sổ (quyết định 12 của chủ, spec lõi mục 10).
    assert.equal(await text(price(page, 11)), nhapLoi ? '800.000 chưa lưu · sổ đang có trống ×' : 'Thiếu giá');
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

// Từng mất im lặng: ô bấm mở mà chưa gõ gì thì đợi nhịp sau mới đóng. Máy bận thì phím tới trước nhịp ấy: số gõ ở ô vừa quay lại mất chữ số đầu
// (78.000.000 thành 8.000.000) hay mất cả.
test('máy bận nên việc hẹn giờ tới muộn hơn phím: mở một ô giá, rời đi rồi quay lại gõ thì con số vào đủ', async () => {
  for (const [name, away] of [['trả lời giá chờ xong về lại', async page => { await price(page, 11).click(); await type(page, 'ArrowRight', 'Enter'); }],
    ['bấm ô khác rồi bấm lại', async page => { await price(page, 13).click(); await price(page, 15).click(); }],
    ['Tab rồi ⇧Tab', page => type(page, 'Tab', 'Shift+Tab')]]) await withPage(async ({ page, world }) => {
    await waiting(page);
    await type(page, 'ArrowDown', 'ArrowDown', 'ArrowDown');   // bỏ sót tới chuyến 15: chỗ đang gõ dở
    await page.evaluate(() => { const real = window.setTimeout.bind(window); window.setTimeout = (run, ms = 0, ...rest) => real(run, Math.max(ms, 500), ...rest); });
    await price(page, 15).click();
    await away(page);
    assert.equal(await at(page), 'trip-15 giá', name);
    await type(page, '78000000', 'Enter', '76000000', 'Enter');
    await settled(page);
    assert.deepEqual(inBook(world).slice(4), ['78000000', '76000000'], name);
  }, six);
});

// Cột nào nằm dưới một nút của câu hỏi thì tùy phông chữ của máy: tìm bề rộng cửa sổ mà nút đó đè lên một ô phụ phí, trả về một điểm như vậy.
async function overFee(page, button) {
  for (let width = 1960; width > 1200; width -= 40) {
    await resize(page, width, 900);
    await settled(page);
    await frames(page);
    const spot = await page.evaluate(name => {
      const { left, right, top, bottom } = document.querySelector(name).getBoundingClientRect(), y = (top + bottom) / 2;
      for (let x = left + 6; x < right - 12; x += 4) if ([x, x + 6].every(one => document.elementsFromPoint(one, y).some(item => item.matches('td.fee.own')))) return [x, y];
      return null;
    }, button);
    if (spot) return spot;
  }
  return assert.fail(`${button}: không lúc nào đè lên một ô phụ phí`);
}
// Vừa bấm một ô phụ phí rồi dùng phím quay lại giá chờ: câu hỏi mở đè đúng chỗ chuột đang nằm. Cú bấm sau nhắm vào ô phụ phí, không phải lời đồng ý.
test('"Vẫn ghi" hiện ra ngay dưới con trỏ chuột vừa bấm: bấm lại hay bấm đúp chỗ đó không ghi; chuột rời đi rồi quay lại thì ghi', async () => withPage(async ({ page, world }) => {
  await waiting(page);
  await price(page, 11).click();
  const [x, y] = await overFee(page, '.price-yes');
  await type(page, 'Escape');
  await page.mouse.click(x, y);
  assert.match(await at(page), /phí/, 'chỗ đó là một ô phụ phí');
  await price(page, 11).focus();
  assert.equal(await page.evaluate(([left, top]) => document.elementFromPoint(left, top).className, [x, y]), 'price-yes');
  for (const again of ['click', 'dblclick']) {
    await page.mouse[again](x, y);
    assert.deepEqual([sent(world), await text(price(page, 11)), await ask(page).count()], [[], '800.000 ?', 1], again);
  }
  await page.mouse.move(x, y + 60);
  await page.mouse.click(x, y);
  await settled(page);
  assert.deepEqual(sent(world), [[11, '800000']]);
}, twoFees));

// Hộp đóng thì dưới chỗ vừa bấm là một ô phụ phí: cú bấm thứ hai (bấm đúp, tay nhích vài px, hay bấm thêm vì tưởng chưa ăn) từng mở ô đó, giá sửa lại và các giá gõ
// tiếp vào sổ thành phụ phí, không câu báo nào.
test('bấm vào chữ của câu hỏi, hay nhấn một nút rồi kéo chuột ra ngoài mới nhả: chưa trả lời, con trỏ vẫn ở ô chờ, số gõ tiếp là của ô đó', async () => {
  const ways = {
    'bấm chữ': async page => page.locator('.price-ask span').first().click(),
    'kéo ra ngoài': async page => { await page.locator('.price-yes').hover(); await page.mouse.down(); await page.mouse.move(5, 5); await page.mouse.up(); },
  };
  for (const [name, act] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    await waiting(page);
    await price(page, 11).click();
    await act(page);
    assert.deepEqual([await at(page), await ask(page).count()], ['trip-11 giá', 1], name);
    await type(page, '71000000', 'Enter');
    await settled(page);
    assert.deepEqual(sent(world), [[11, '71000000']], name);
  }, six);
});

test('chuột vừa bấm ở đúng chỗ "Vẫn ghi" sẽ hiện, rồi câu hỏi mở bằng phím: bấm luôn là đồng ý, không phải dời chuột trước', async () => withPage(async ({ page, world }) => {
  await price(page, 12).focus();
  await type(page, '812000', 'Enter', 'ArrowUp');
  await painted(page);   // vẽ lại thì câu hỏi đóng rồi mở lại
  const button = await page.locator('.price-yes').boundingBox();
  await type(page, 'Escape');
  await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
  await type(page, 'Escape');
  await price(page, 13).focus();
  await type(page, 'ArrowUp');
  assert.deepEqual([await at(page), await ask(page).count(), await page.locator('.price-yes').boundingBox()], ['trip-12 giá', 1, button]);
  await page.mouse.down();
  await page.mouse.up();
  await settled(page);
  assert.deepEqual(sent(world), [[12, '812000']]);
}, six));

test('bấm hai lần ở một nút của câu hỏi, đứng yên, nhích vài px hay chậm 0,7 giây: tính một lần, giá gõ tiếp vào đúng chuyến; hơn một giây sau, hay vừa gõ một giá, thì bấm chỗ đó vẫn tới ô phụ phí; bấm ô khác thì tới liền', async () => {
  for (const button of ['.price-no', '.price-yes']) {
    for (const [name, dx, wait, clickCount] of [['đứng yên', 0, 60, 2], ['nhích 5px', 5, 60, 1], ['chậm', 0, 700, 1]]) await withPage(async ({ page, world }) => {
      await waiting(page);
      await price(page, 11).click();
      const [x, y] = await overFee(page, button);
      await page.mouse.click(x, y);
      await page.waitForTimeout(wait);
      await page.mouse.move(x + dx, y);
      await page.mouse.down({ clickCount });
      await page.mouse.up({ clickCount });
      await type(page, ...button === '.price-no' ? ['71000000', 'Enter'] : [], '72000000', 'Enter');
      await settled(page);
      assert.deepEqual([sent(world), posts(world).length], [[[11, button === '.price-no' ? '71000000' : '800000'], [12, '72000000']], 2], `${button} ${name}`);
    }, twoFees);
    for (const [name, between] of [['để lâu', page => page.waitForTimeout(1700)], ['vừa gõ một giá', page => type(page, '71000000', 'Enter')]]) await withPage(async ({ page }) => {
      await waiting(page);
      await price(page, 11).click();
      const [x, y] = await overFee(page, button);
      await page.mouse.click(x, y);
      await between(page);
      await page.mouse.click(x, y);
      assert.match(await at(page), /phí/, `${button} ${name}: không phải bấm lại nữa`);
    }, twoFees);
    await withPage(async ({ page }) => {
      await waiting(page);
      await price(page, 11).click();
      const [x, y] = await overFee(page, button);
      await page.mouse.click(x, y);
      await price(page, 15).click();
      assert.equal(await at(page), 'trip-15 giá', `${button}: bấm ô khác thì tới liền`);
    }, twoFees);
  }
});

test('đang nhấn "Vẫn ghi" thì người khác ghi giá cho đúng chuyến đó: chưa ghi, câu hỏi hỏi lại với giá mới', async () => withPage(async ({ page, world }) => {
  await waiting(page);
  await price(page, 11).click();
  await page.locator('.price-yes').hover();
  await page.mouse.down();
  await theirs(page, world, row => Object.assign(row, { unit_price_vnd: '71000000', amount_vnd: '71000000', is_missing_price: false, origin: 'Nơi khác' }));
  assert.doesNotMatch(await ask(page).innerText(), /Sổ đang có/, 'chuột còn nhấn thì sổ chưa vẽ');
  await page.mouse.up();
  if (nhapLoi) {
    // Đường nhập mới: người khác ghi đúng ô đang chờ là đụng số (spec lõi mục 7 điểm 6). Không còn câu hỏi, chỉ "Ghi số của tôi" mới ghi.
    await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"]').innerText.includes('Nơi khác'));
    assert.deepEqual([sent(world), await ask(page).count(), await text(price(page, 11))], [[], 0, '800.000 chưa lưu · sổ đang có 71.000.000 Ghi số của tôi Giữ số đang có']);
    await page.getByRole('button', { name: 'Ghi số của tôi' }).click();
    // Số vẫn lạ mà chưa ai đồng ý: hỏi lại với số của sổ lúc này, chưa gửi gì.
    assert.match(await ask(page).innerText(), /Sổ đang có 71\.000\.000 đ/);
    assert.deepEqual(sent(world), []);
    await type(page, ...yes);
  } else {
    assert.match(await ask(page).innerText(), /Sổ đang có 71\.000\.000 đ/);
    assert.deepEqual([sent(world), await at(page), await page.locator('.live-notice').count()], [[], 'trip-11 giá', 0]);
    await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"]').innerText.includes('Nơi khác'));
    await type(page, ...yes);
  }
  await settled(page);
  assert.deepEqual(sent(world), [[11, '800000']]);
}, six));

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

// Dán vào ô giá của một chuyến, dừng ở khung xem lại. paste: rồi bấm Ghi.
const drop = (page, id, value) => dropAt(page, price(page, id), value);
async function dropAt(page, cell, value) {
  await settled(page);
  await dropNow(page, cell, value);
}
// Như trên, lúc lệnh ghi còn đang bị giữ lại.
async function dropNow(page, cell, value) {
  await painted(page);   // sổ vẽ lại lúc khung xem lại đang mở thì khung đóng mất
  await cell.focus();
  await page.evaluate(text => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, value);
  await page.locator('.paste-review').waitFor();
}
async function paste(page, id, value) {
  await drop(page, id, value);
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
    // Đường nhập mới: số dán đã thay số chờ, nên dán bị từ chối thì ô nêu số dán, không quay về số chờ cũ (spec lõi mục 10).
    assert.deepEqual((await prices(page)).slice(0, 3), !stop ? ['71.000.000', '72.000.000', '820.000 ?']
      : ['71.000.000', nhapLoi ? '72.000.000 chưa lưu · sổ đang có trống ×' : '810.000 ?', '820.000 ?']);
    assert.deepEqual(inBook(world).slice(0, 3), ['71000000', stop ? null : '72000000', null]);
    assert.match(await footSays(page), stop && !nhapLoi ? /2 giá chưa ghi/ : /1 giá chưa ghi/);   // số bị từ chối đứng ở ô của nó, không tính là giá chờ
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
  assert.equal(await at(page), 'ô dừng', 'dán hai số ở dưới lúc chuyến 12 còn dở: số kế tiếp là của 12 hay 15 thì chưa chắc');
  release();
  await page.waitForFunction(() => !document.querySelector('.paste-review'));
  await settled(page);
  // Đường nhập mới: mỗi giá là một lệnh trong một hàng đợi, số vừa đồng ý có thể đi xen giữa; mỗi số vẫn đi đúng một lần.
  assert.deepEqual(nhapLoi ? sent(world).toSorted((a, b) => a[0] - b[0]) : sent(world),
    nhapLoi ? [[11, '800000'], [13, '73000000'], [14, '74000000']] : [[13, '73000000'], [14, '74000000'], [11, '800000']]);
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
    assert.match(await footSays(page), /^((?!giá chưa ghi).)*$/s, 'giá vừa dán thay số chờ của cả hai chuyến');
    await type(page, '000000', last);
    const shown = last === 'Enter' ? '75000000' : '72000000';
    await price(page, 12).filter({ hasText: shown.replace(/(?=(\d{3})+$)/g, '.') }).waitFor();
    await settled(page);
    assert.deepEqual(inBook(world).slice(0, 3), ['71000000', shown, null]);
    assert.deepEqual([await page.locator('.price-held').count(), await at(page)], [0, last === 'Enter' ? 'trip-13 giá' : 'trip-12 giá']);
  }, six);
});

// Từng mất: câu trả lời của máy chủ bị mất thì trang kéo con trỏ tới nút Thử lại ở đầu sổ, số đang gõ bị cắt đôi, các giá gõ sau không vào đâu.
test('đang gõ giá ở chuyến dưới mà mất mạng lúc ghi cột giá vừa dán: con trỏ ở yên, giá gõ tiếp đúng chuyến, Thử lại thì vào sổ hết', async () => {
  for (const begun of ['', '740']) await withPage(async ({ page, world }) => {
    let lose;
    const held = new Promise(done => { lose = done; });
    await page.route('**/api/v7/trips/price', async route => { await held; await route.abort('connectionreset'); }, { times: 1 });
    await paste(page, 11, '71000000\n72000000');
    await price(page, 14).click();
    if (begun) await type(page, begun);
    lose();
    await page.waitForFunction(() => !document.querySelector('.paste-review'));
    await type(page, '74000000'.slice(begun.length), 'Enter', '75000000', 'Enter', '76000000', 'Enter');
    assert.equal(await at(page), 'ô dừng', begun);
    await page.locator('.retry-command').click();
    await settled(page);
    assert.deepEqual(inBook(world), ['71000000', '72000000', null, '74000000', '75000000', '76000000'], begun);
  }, six);
});

// Từng mất im lặng: dán xong thì trang bỏ mọi số chờ của các chuyến vừa dán, kể cả số gõ sau khi đã bấm ghi.
test('đang ghi cột giá vừa dán mà gõ giá lạ mới vào ô trong cột đó: số gõ sau vẫn chờ, chỉ số chờ có từ trước mới bị giá dán thay', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '800000', 'Enter', '810000', 'Enter');
  let release;
  const held = new Promise(done => { release = done; });
  await page.route('**/api/v7/trips/price', async route => { await held; await route.fallback(); }, { times: 1 });
  await paste(page, 11, '71000000\n72000000\n73000000');
  for (const [id, value] of [[12, '820000'], [13, '830000']]) {   // chuyến 12 đã có số chờ, chuyến 13 thì chưa
    await price(page, id).focus();
    await type(page, value, 'Enter');
    // Đường nhập mới: từ lúc bấm Ghi, số dán thay số chờ nên ô là ô thường, Enter xuống hàng kế.
    assert.equal(await at(page), nhapLoi ? `trip-${id + 1} giá` : 'trip-14 giá');
  }
  release();
  await settled(page);
  assert.deepEqual(inBook(world).slice(0, 4), ['71000000', '72000000', '73000000', null]);
  assert.deepEqual((await prices(page)).slice(0, 3), ['71.000.000', '820.000 ?', '830.000 ?']);
  assert.match(await footSays(page), /2 giá chưa ghi/);
  await price(page, 12).focus();
  await type(page, 'Delete');
  assert.deepEqual((await prices(page)).slice(0, 3), ['71.000.000', '72.000.000', '830.000 ?'], 'bỏ số chờ thì ô về giá vừa dán');
}, six));

// Số chờ cũ từng đứng lại cạnh câu "Đã ghi 2 giá": bấm Vẫn ghi ở đó là giá sai đè lên giá vừa dán.
test('dán giá mà sổ đã có đúng giá ấy, hay dán rồi mất mạng, bấm Thử lại mới vào sổ: số chờ cũ ở các chuyến đó cũng hết', async () => {
  const stale = async (page, ...ids) => { for (const id of ids) { await price(page, id).focus(); await type(page, `${800 + id}000`, 'Enter'); } await settled(page); };
  const had = world => { six(world); world.trips = world.trips.map(row => (row.id === 12 ? priced(12, '75000000') : row)); };
  await withPage(async ({ page, world }) => {   // chuyến 12 đã có 75 triệu, hai chuyến kia chưa
    await stale(page, 11, 12);
    await paste(page, 11, '71000000\n75000000\n73000000');
    await page.waitForFunction(() => !document.querySelector('.paste-review'));
    await settled(page);
    assert.deepEqual([sent(world), (await prices(page)).slice(0, 3)], [[[11, '71000000'], [13, '73000000']], ['71.000.000', '75.000.000', '73.000.000']]);
    assert.equal(await page.locator('.price-held,.odd-count').count(), 0);
  }, had);
  await withPage(async ({ page, world }) => {   // thôi dán: chưa ghi gì nên số chờ còn nguyên
    await stale(page, 11, 12);
    await drop(page, 11, '71000000\n75000000');
    await page.locator('.paste-cancel').click();
    assert.deepEqual([sent(world), (await prices(page)).slice(0, 2)], [[], ['811.000 ?', '812.000 ?']]);
  }, had);
  await withPage(async ({ page, world }) => {
    await stale(page, 11, 12, 13);
    let seen = 0;
    await page.route('**/api/v7/trips/price', route => (++seen === 2 ? route.abort('connectionreset') : route.fallback()));
    await paste(page, 11, '71000000\n72000000\n73000000');
    await page.locator('.retry-command').click();
    await settled(page);
    assert.deepEqual([inBook(world).slice(0, 3), (await prices(page)).slice(0, 3)], [['71000000', '72000000', '73000000'], ['71.000.000', '72.000.000', '73.000.000']]);
    assert.equal(await page.locator('.price-held,.odd-count').count(), 0);
  }, six);
});

test('dán cột giá rồi quay lại giá chờ ở trên: Vẫn ghi hay Esc thì con trỏ về ngay sau các số vừa dán, dán đè giá cũ thì về chỗ đang gõ dở; số gõ tiếp không đè giá nào', async () => {
  const stale = world => { six(world); world.trips = world.trips.map(row => (row.id === 14 || row.id === 15 ? priced(row.id, `${row.id + 50}000000`) : row)); };
  const over = async page => {   // gõ tới chuyến 13, dán đè 12 và 13, rồi gõ tiếp từ chuyến 14
    await type(page, '71000000', 'Enter', '71500000', 'Enter');
    await paste(page, 12, '72000000\n73000000');
    await settled(page);
    await price(page, 14).click();
  };
  for (const [name, prepare, back, seed] of [
    ['dán vào ô trống', async page => { await paste(page, 12, '72000000\n73000000'); await settled(page); }, page => price(page, 11).click(), six],
    ['dán, ô ngay sau đang có giá cũ', async page => { await paste(page, 12, '72000000\n73000000'); await settled(page); }, page => page.locator('.odd-count').click(), stale],
    ['dán đè giá cũ', async page => { await over(page); await type(page, 'Escape'); }, page => price(page, 11).click(), stale],
  ]) for (const answer of [['ArrowRight', 'Enter'], ['Escape']]) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await type(page, '800000', 'Enter');
    await prepare(page);
    await back(page);
    await type(page, ...answer, '74000000', 'Enter', '75000000', 'Enter', '76000000', 'Enter');
    await settled(page);
    assert.deepEqual(inBook(world), [answer.length > 1 ? '800000' : null, '72000000', '73000000', '74000000', '75000000', '76000000'], `${name}, ${answer.at(-1)}`);
  }, seed);
});
// Ghép theo số container thì các dòng rải rác, trang không biết giấy tới đâu; chép từ Excel thì cuối cột hay dư dòng trống.
test('dán theo số container trùng chỗ đang gõ dở, hay cột dán dư dòng trống, dài hơn bảng, rồi trả lời giá chờ ở trên: con trỏ tới ô trống ngay sau các số vừa dán, giá gõ tiếp không đè số nào', async () => {
  const line = (id, value) => `${trip(id).container}\t${value}`;
  for (const [name, from, value, back, want] of [
    ['theo container', 12, `${line(12, '72000000')}\n${line(14, '74000000')}`, 'trip-13 giá', ['811000', '72000000', '61000000', '74000000', null, null]],
    ['dư dòng trống', 12, '72000000\n73000000\n\n\n', 'trip-14 giá', ['811000', '72000000', '73000000', '61000000', null, null]],
    ['dài hơn bảng, từ một chuyến đã có giá', 13, '73000000\n74000000\n75000000\n76000000\n77000000', 'ô dừng', ['811000', null, '73000000', '74000000', '75000000', '76000000']],
  ]) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await type(page, '811000', 'Enter');
    await paste(page, from, value);
    await page.waitForFunction(() => !document.querySelector('.paste-review'));
    await settled(page);
    await price(page, 11).click();
    await type(page, ...yes);
    assert.equal(await at(page), back, name);
    await type(page, '61000000', 'Enter');
    await settled(page);
    assert.deepEqual(inBook(world), want, name);
  }, world => { six(world); if (from === 13) world.trips = world.trips.map(row => (row.id === 13 ? priced(13, '63000000') : row)); });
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
  if (nhapLoi) {
    // Đường nhập mới: lệnh chỉ so ô giá đang ghi (saw, giao thức mục 4). Người khác đổi phụ phí, nơi đi không đụng ô đó nên lệnh được nhận, không có gì để báo.
    await settled(page);
    await mouse('pointerup');
    await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"]').innerText.includes('Nơi khác'));
    await settled(page);
    assert.deepEqual(posts(world).filter(([path]) => path.endsWith('/price')).map(([, body]) => [body.trip_id, body.unit_price_vnd, body.other_fee_vnd, body.saw]),
      [[12, '72000000', undefined, { state: 'null', month: '2026-09' }], [11, '800000', undefined, { state: 'null', month: '2026-09' }]]);
    assert.deepEqual([await text(price(page, 11)), await ask(page).count(), await page.locator('.live-notice').count()], ['800.000', 0, 0]);
    return;
  }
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

test('số nêu ở dòng tổng mà sau đó dán vào sổ: ghi xong chuyến nào thì câu bớt số của chuyến đó', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '71000000', 'Enter', '72000000', 'Enter', '73000000', 'Enter', '74000000', 'Enter');   // chuyến 12 chờ kiểm nên dừng ở đó
  assert.match(await footSays(page), /Chưa ghi 72\.000\.000 \(dòng 2\), 73\.000\.000, 74\.000\.000/);
  await settled(page);
  let seen = 0;
  await page.route('**/api/v7/trips/price', route => (++seen === 2 ? route.fulfill({ status: 422, json: { error: 'INVALID', message: 'Lý do thử.' } }) : route.fallback()));
  await paste(page, 13, '73000000\n74000000');
  await page.waitForFunction(() => !document.querySelector('.paste-review'));
  await settled(page);
  assert.match(await footSays(page), /Chưa ghi 72\.000\.000 \(dòng 2\), 74\.000\.000$/, 'giá thứ hai bị từ chối nên vẫn chưa ghi');
  await paste(page, 14, '74000000');
  await page.waitForFunction(() => !document.querySelector('.paste-review'));
  await settled(page);
  assert.match(await footSays(page), /Chưa ghi 72\.000\.000 \(dòng 2\)$/);
  assert.deepEqual(inBook(world).slice(0, 4), ['71000000', null, '73000000', '74000000']);
  // Cột phụ phí cũng vậy.
  const fee = id => page.locator(`tr[data-row="trip-${id}"]>td[data-fee-type="1"]`);
  await fee(12).click();
  await type(page, '320000', 'Enter');
  assert.match(await footSays(page), /320\.000 \(dòng 2\)$/);
  await theirs(page, world, () => { world.trips.find(row => row.id === 12).status = 'confirmed'; });
  await dropAt(page, fee(12), '320000\n330000');
  await page.locator('.paste-write').click();
  await page.waitForFunction(() => !document.querySelector('.paste-review'));
  await settled(page);
  assert.deepEqual([feesOf(world, 12), feesOf(world, 13)], [[[1, '320000']], [[1, '330000']]]);
  assert.match(await footSays(page), /Chưa ghi 72\.000\.000 \(dòng 2\)$/);
}, waitingReview(12)));

// Ô mở ra đã điền sẵn "45.000.000": gõ lại đúng số đó, có dấu chấm, rồi Tab từng bị coi là chưa gõ gì, giá mất mà không câu báo.
test('tự gõ đúng giá booking gợi ý, có dấu chấm, rồi Tab hay bấm sang ô khác thì ghi; chưa gõ gì, hay Ctrl+Z về giá gợi ý, thì không ghi', async () => {
  const hint = world => { six(world); world.sheetSync.booking_prices = { 12: { text: '45 tr', unit_price_vnd: '45000000' } }; };
  for (const [keys, leave, saved] of [['45.000.000', 'Tab', true], ['45.000.000', 'chuột', true], ['', 'Tab', false], ['4', 'Tab', false]]) await withPage(async ({ page, world }) => {
    await price(page, 12).click();
    await page.keyboard.type(keys);
    if (keys === '4') await type(page, 'Control+z');
    assert.equal(await price(page, 12).locator('input').inputValue(), '45.000.000', keys);
    if (leave === 'Tab') await type(page, 'Tab'); else await price(page, 13).click();
    await settled(page);
    assert.deepEqual(sent(world), saved ? [[12, '45000000']] : [], `${keys} ${leave}`);
    assert.match(await text(price(page, 12)), saved ? /^45\.000\.000$/ : /booking/, `${keys} ${leave}`);
  }, hint);
  await withPage(async ({ page, world }) => {   // số đó là một số vừa gõ: trả lời giá chờ xong thì tới chuyến kế, không về đè chính nó
    await price(page, 11).focus();
    await type(page, '800000', 'Enter');
    await price(page, 12).click();
    await page.keyboard.type('45.000.000');
    await price(page, 11).click();
    await type(page, ...yes);
    assert.equal(await at(page), 'trip-13 giá');
    await settled(page);
    assert.deepEqual(sent(world), [[12, '45000000'], [11, '800000']]);
  }, hint);
});

test('chép vùng có giá chờ: chép số của sổ, câu báo nói còn mấy giá chưa ghi', async () => withPage(async ({ page }) => {
  await price(page, 12).focus();
  await type(page, '750000000', 'Enter', '800000', 'Enter');
  await settled(page);   // sổ vẽ lại xong mới bôi vùng: vẽ lại thì vùng đang bôi mất, như nay
  await price(page, 11).focus();
  await page.evaluate(() => document.addEventListener('copy', event => { window.copied = event.clipboardData.getData('text/plain'); }));
  await type(page, 'Shift+ArrowDown', 'Shift+ArrowDown', 'Control+c');
  assert.equal(await page.evaluate(() => window.copied), '71000000\n72000000\n');
  assert.match(await page.locator('.cn-toast').innerText(), /Đã chép 3 hàng × 1 cột[\s\S]*Còn 2 giá chưa ghi\./);
  await type(page, 'Escape');
  await price(page, 12).click();
  await type(page, 'Shift+ArrowRight', 'Control+c');   // đang hỏi thì ⇧→ vẫn là bôi vùng, không phải sang "Vẫn ghi"
  assert.deepEqual([await page.evaluate(() => window.copied), await at(page)], ['72000000\t', 'trip-12 giá']);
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
// Đổi bề ngang cửa sổ thì khoảng 0,2 giây sau sổ mới vẽ lại: chờ bảng cũ bị thay rồi mới đo, kẻo đo phải khung đã rời trang.
const resize = async (page, width, height) => {
  const changed = page.viewportSize().width !== width;
  await page.evaluate(() => { window.oldCard = document.querySelector('.trip-card'); });
  await page.setViewportSize({ width, height });
  if (changed) await page.waitForFunction(() => !window.oldCard.isConnected);
};
// Bảng cuộn ngang: còn cuộn được bao xa, và cuộn tới `left`. Làm trong một bước như `prices`.
const slideRoom = page => page.evaluate(() => { const box = document.querySelector('.trip-body-scroll'); return box.scrollWidth - box.clientWidth; });
const slideTo = async (page, left) => { await page.evaluate(to => { document.querySelector('.trip-body-scroll').scrollLeft = to; }, left); await frames(page); };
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
test('dòng tổng hẹp dần: bỏ "Hết chuyến ·" trước, rồi nút đếm, còn con số, hai số trở lên thì sau cùng chỉ đếm; phần nào đang hiện cũng đọc trọn. Hiện đủ năm cột phí cũng vậy', async () => withPage(async ({ page }) => {
  const narrow = async numbers => {
    const ways = [], room = await page.evaluate(() => document.querySelector('.trip-foot .subtotal-note').clientWidth), many = numbers.split(', ').length, brief = `chưa ghi ${many} số`;
    for (let cut = 0; cut < room - 80; cut += 20) {
      await page.evaluate(left => document.querySelector('.trip-foot .subtotal-note').style.setProperty('--note-cut', `${left}px`), cut);
      await frames(page);
      const parts = await footParts(page), [[said]] = parts, way = said === brief ? 'đếm' : `${said.startsWith('Hết chuyến · ') ? 'câu ' : ''}số${parts.length > 1 ? ' nút' : ''}`;
      const roomy = await page.evaluate(() => { const words = document.createRange(); words.selectNodeContents(document.querySelector('.odd-extra')); return words.getBoundingClientRect().width <= document.querySelector('.odd-end').clientWidth; });
      assert.ok(way === 'đếm' || said.endsWith(`chưa ghi ${numbers}`), `hẹp ${cut}px: ${said}`);
      if (way !== (many > 1 ? 'đếm' : 'số') || roomy) assert.ok(parts.every(part => part[1]), `hẹp ${cut}px: ${JSON.stringify(parts)}`);   // tới cách nói ngắn nhất mà ô vẫn không đủ thì mới được "…"
      if (ways.at(-1) !== way) ways.push(way);
    }
    return ways;
  };
  await resize(page, 1920, 620);
  await price(page, 16).focus();
  await type(page, '800000', 'Enter', '77000000', 'Enter');
  await settled(page);
  assert.deepEqual(await narrow('77.000.000'), ['câu số nút', 'số nút', 'số']);
  await type(page, '75000000', 'Enter');
  assert.deepEqual(await narrow('77.000.000, 75.000.000'), ['câu số nút', 'số nút', 'số', 'đếm']);
  await page.keyboard.press('Escape');
  await type(page, '77000000', 'Enter');
  await resize(page, 1265, 620);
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
// Một số thì không đếm được gì gọn hơn: giữ con số, bỏ "(dòng 2)". Từng cắt "…" vào giữa chữ, con số còn hay mất tùy bề ngang.
test('số nêu kèm số dòng mà dòng tổng hẹp dần: bỏ số dòng, con số còn nguyên; rê chuột vẫn đọc đủ', async () => withPage(async ({ page }) => {
  await price(page, 12).click();
  await type(page, '73000000', 'Enter');
  await settled(page);
  const room = await page.evaluate(() => document.querySelector('.trip-foot .subtotal-note').clientWidth), ways = [];
  for (let cut = 0; cut < room; cut += 10) {
    await page.evaluate(left => document.querySelector('.trip-foot .subtotal-note').style.setProperty('--note-cut', `${left}px`), cut);
    await frames(page);
    const [[said, whole]] = await footParts(page), bare = said === 'Chưa ghi 73.000.000';
    assert.ok(bare || said === 'Chưa ghi 73.000.000 (dòng 2)' && whole, `hẹp ${cut}px: ${said}, đọc trọn: ${whole}`);
    if (whole && ways.at(-1) !== said) ways.push(said);
    if (bare && !whole) break;   // tới con số trơn mà ô vẫn không đủ thì hết cách
  }
  assert.deepEqual(ways, ['Chưa ghi 73.000.000 (dòng 2)', 'Chưa ghi 73.000.000']);
  assert.equal(await footSays(page), 'Chưa ghi 73.000.000 (dòng 2)');
}, world => { six(world); world.trips.find(row => row.id === 12).status = 'pending_review'; }));
// Từng cắt mất số thứ ba và cả "và 1 số khác": máy bảng không rê chuột được nên không biết còn bao nhiêu số chưa ghi. Nêu được mấy số thì tùy phông của máy.
test('gõ dư ba, bốn số: cửa sổ cỡ nào câu ở dòng tổng cũng đọc trọn và đếm đúng, chật thì nêu ít số hơn rồi chỉ đếm; rộng ra thì nêu lại đủ ba số', async () => withPage(async ({ page }) => {
  const counted = said => { const [, only, names, more] = /hưa ghi (?:(\d+) số|([\d., ]+?)(?: và (\d+) số khác)?)$/.exec(said); return only ? Number(only) : names.split(', ').length + Number(more ?? 0); };
  await price(page, 16).focus();
  await type(page, '76000000', 'Enter', '77000000', 'Enter', '78000000', 'Enter', '79000000', 'Enter');
  for (const total of [3, 4]) {
    if (total === 4) await type(page, '80000000', 'Enter');
    for (const width of [800, 900, 1024, 1100, 1280, 1920]) {
      await resize(page, width, 768);
      await settled(page);
      await frames(page);
      const parts = await footParts(page);
      assert.deepEqual([parts.every(part => part[1]), counted(parts[0][0])], [true, total], `${width}: ${JSON.stringify(parts)}`);
    }
  }
  assert.deepEqual(await footParts(page), [['Hết chuyến · chưa ghi 77.000.000, 78.000.000, 79.000.000, 80.000.000', true]]);
  // Tới tám số thì nêu đủ tên, không vừa một dòng thì xuống dòng hai; từ số thứ chín mới đếm.
  await type(page, '81000000', 'Enter', '82000000', 'Enter', '83000000', 'Enter', '84000000', 'Enter', '85000000', 'Enter');
  await resize(page, 1280, 768);
  await settled(page);
  await frames(page);
  const [[said, whole]] = await footParts(page);
  assert.deepEqual([said.replace(/^Hết chuyến · /, ''), whole], ['chưa ghi 77.000.000, 78.000.000, 79.000.000, 80.000.000, 81.000.000, 82.000.000, 83.000.000, 84.000.000 và 1 số khác', true]);
}, twoFees));

// Cửa sổ hẹp, bảng cuộn ngang: cuộn tới đâu thì hộp vẫn trọn (menu trái đè lên mọi hộp nổi), số gõ dư vẫn đọc đủ ở đoạn còn thấy của dòng tổng.
test('cửa sổ 800px và 900px, bảng cuộn ngang ở mọi mức: câu hỏi nằm trọn, không che ô giá; số gõ dư và nút đếm ở dòng tổng đọc trọn', async () => {
  // Số dài nhất còn nhận (gần một nghìn tỷ) làm câu hỏi dài nhất: chỉ xét hộp.
  for (const [width, value] of [[800, '800000'], [900, '800000'], [800, '999000000000']]) await withPage(async ({ page }) => {
    await resize(page, width, 900);
    await price(page, 16).focus();
    await type(page, value, 'Enter', '77000000', 'Enter');
    await settled(page);
    const end = await slideRoom(page);
    assert.ok(end > 20, `${width}: bảng phải rộng hơn khung`);
    const steps = [0.4, 0.55, 0.7, 0.85, 1].map(part => Math.round(end * part));
    // Chật thì giữ con số; bỏ câu rồi (Esc) thì nút đếm về lại.
    if (value === '800000') {
      for (const left of steps) { await slideTo(page, left); assert.deepEqual(await footParts(page), [['chưa ghi 77.000.000', true]], `${width}, cuộn ${left}/${end}`); }
      await page.keyboard.press('Escape');
      for (const left of steps) { await slideTo(page, left); assert.deepEqual(await footParts(page), [['1 giá chưa ghi', true]], `${width}, cuộn ${left}/${end}, đã bỏ câu`); }
    }
    await price(page, 16).focus();
    await still(page);
    for (const left of steps) {
      await slideTo(page, left);
      assert.deepEqual(await covers(page), { seen: true, hits: 0, inside: true, level: true }, `${width}, ${value}, cuộn ${left}/${end}`);
    }
  }, twoFees);
});

// Số dài hơn cột thì ô mang dấu "đang bị cắt"; sổ vẽ lại là cột giãn ra, dấu mất. Sổ từng nhận ô theo cả dấu đó nên con trỏ rơi khỏi bảng, số gõ tiếp mất.
test('số chờ dài hơn cột: sổ vẽ lại lúc đang đứng ở ô, cột giãn ra mà con trỏ và câu hỏi vẫn ở đó, số gõ tiếp vào đúng ô', async () => withPage(async ({ page, world }) => {
  const mouse = name => page.evaluate(event => { document.dispatchEvent(new PointerEvent(event, { bubbles: true })); }, name);
  const state = async () => [await at(page), await ask(page).count(), await price(page, 16).getAttribute('data-cut-title')];
  await resize(page, 800, 900);   // bảng cuộn ngang: cột chỉ rộng vừa số đang có
  await price(page, 16).focus();
  await mouse('pointerdown');   // chuột còn giữ: sổ chưa vẽ lại, cột chưa giãn
  await type(page, '999000000000', 'Enter', 'ArrowUp');
  assert.deepEqual(await state(), ['trip-16 giá', 1, '1']);
  await page.evaluate(() => { window.oldCard = document.querySelector('.trip-card'); });
  await mouse('pointerup');
  await page.waitForFunction(() => !window.oldCard.isConnected);
  assert.deepEqual(await state(), ['trip-16 giá', 1, null]);
  await type(page, '76000000', 'Enter');
  await settled(page);
  assert.deepEqual(sent(world), [[16, '76000000']]);
}, twoFees));

// Cửa sổ hẹp, cuộn ngang: cột ghim che một phần cả cột giá nên ô giá nào cũng mang cùng một dấu. Ô chỉ đọc không có dấu nào khác.
test('đứng ở ô giá của chuyến chờ kiểm, bảng cuộn ngang, sổ vẽ lại: con trỏ không nhảy sang ô giá của chuyến khác, số gõ tiếp không đè giá chuyến nào', async () => withPage(async ({ page, world }) => {
  await resize(page, 800, 900);
  await price(page, 14).focus();
  const covered = async left => { await slideTo(page, left); return price(page, 14).getAttribute('data-cut'); };
  let left = 0;
  while (!await covered(left)) { left += 6; assert.ok(left < 600, 'phải có chỗ cột ghim che một phần con số'); }
  assert.ok(await price(page, 11).getAttribute('data-cut'), 'ô giá của chuyến khác cũng bị che');
  await resize(page, 794, 900);
  assert.equal(await at(page), 'trip-14 giá');
  await type(page, '72000000', 'Enter');
  await settled(page);
  assert.deepEqual([sent(world), inBook(world)], [[], [1, 2, 3, 4, 5, 6].map(n => `7${n}500000`)]);
  assert.match(await footSays(page), /Chưa ghi 72\.000\.000 \(dòng 4\)/);
}, world => {
  world.legacy = [];
  world.feeColumns = [1, 2, 3, 4, 5];
  world.trips = [before, ...[11, 12, 13, 14, 15, 16].map(id => priced(id, `7${id - 10}500000`, { fee_lines: world.feeColumns.map(type => ({ id: id * 100 + type, fee_type_id: type, amount_vnd: '1200000', note: null })) }))];
  world.trips.find(row => row.id === 14).status = 'pending_review';
}));

test('số chờ dài 800.000.000 đọc trọn ở 1265px và 1280px, cả khi hiện hết cột phí; chữ đủ tương phản', async () => {
  for (const width of [1265, 1280]) await withPage(async ({ page }) => {
    await resize(page, width, 620);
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
    // Đường nhập mới: chỗ về không còn thì số gõ tiếp chưa biết của chuyến nào, đứng ở khay "Chưa vào ô nào" (spec lõi mục 6).
    if (nhapLoi) assert.equal(await footSays(page), `Chưa vào ô nào:75.000.000×${answer === yes ? '' : ' 1 giá chưa ghi'}`, why);
    else assert.match(await footSays(page), /Chưa ghi 75\.000\.000/, why);
    assert.deepEqual(sent(world), answer === yes ? [[id, '800000']] : [], why);
  }, world => { six(world); world.trips.splice(1, 0, ...[91, 92].map(id => trip(id, { month: '2026-08-01', event_date: `2026-08-${id - 70}` }))); });
});

test('gõ dở một số ở ô dừng rồi đổi tháng: số đó còn trong câu của tháng ấy, không vào chuyến nào, Esc ở tháng kia không bỏ nó', async () => withPage(async ({ page, world }) => {
  await price(page, 16).focus();
  await type(page, '76000000', 'Enter', '77000000');
  await viewMonth(page, '2026-08');
  assert.doesNotMatch(await footSays(page), /chưa ghi/);
  // Tháng này cũng có hai số như vậy, số đầu gõ dư một số 0 ở trước: vào sổ rồi thì câu vẫn bớt đúng số ấy. Esc chỉ bỏ câu của tháng đang xem.
  await page.locator('td.unit-total').click();
  await type(page, '068000000', 'Enter', '69000000', 'Enter');
  await price(page, 90).click();
  await type(page, 'Control+A', '68000000', 'Enter');
  assert.equal(await footSays(page), 'Chưa ghi 69.000.000');
  await page.locator('td.unit-total').click();
  await type(page, 'Escape');
  assert.equal(await footSays(page), '');
  await viewMonth(page, '2026-09');
  assert.match(await footSays(page), /Hết chuyến · chưa ghi 77\.000\.000/);
  assert.equal(await leaving(page), true, 'số chưa vào sổ thì đóng tab phải hỏi');
  await settled(page);
  assert.deepEqual(sent(world), [[16, '76000000'], [90, '68000000']]);
}, six));

test('gõ số ở chỗ sổ không nhận: có dấu cách, dấu chấm vẫn là một số và trang không cuộn đi; Backspace bỏ một chữ số, Esc bỏ cả số', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '71000000', 'Enter');
  assert.equal(await at(page), 'trip-12 giá');
  await settled(page);
  assert.equal(await leaving(page), false);
  const scrolled = () => page.evaluate(() => [scrollY, ...[...document.querySelectorAll('main,.trip-card,.trip-list,.trip-list *')].filter(box => box.scrollTop > 0).map(box => box.scrollTop)]);
  const before = await scrolled();
  await page.keyboard.type('72 000.000');
  assert.equal(await footSays(page), 'Chưa ghi 72.000.000 (dòng 2)');
  await page.evaluate(() => new Promise(done => { setTimeout(done, 300); }));
  assert.deepEqual([await scrolled(), await leaving(page)], [before, true], 'đang gõ dở thì đóng tab phải hỏi');
  await page.keyboard.press('Backspace');
  assert.equal(await footSays(page), 'Chưa ghi 7.200.000 (dòng 2)');
  await page.keyboard.press('Escape');
  assert.equal(await footSays(page), '');
  await type(page, 'Enter', '73000000', 'Enter');
  await settled(page);
  assert.deepEqual([await footSays(page), sent(world)], ['', [[11, '71000000'], [13, '73000000']]]);
}, world => { many(world); world.trips.find(row => row.id === 12).status = 'pending_review'; }));

test('bấm nút đếm lúc một cột giá vừa dán còn đang ghi: đi vòng qua các giá chờ, không tới các chuyến đang ghi', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '811000', 'Enter');
  await price(page, 16).click();
  await type(page, '816000', 'Enter');
  const open = await slow(page);
  await dropNow(page, price(page, 13), '73000000\n74000000');
  await page.locator('.paste-write').click();
  for (const id of [11, 16, 11]) {
    await page.locator('.odd-count').click();
    assert.deepEqual([await at(page), await ask(page).count()], [`trip-${id} giá`, 1]);
  }
  open();
  await settled(page);
  assert.deepEqual(inBook(world), [null, null, '73000000', '74000000', null, null]);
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
  assert.match(await footSays(page), /Hết chuyến · chưa ghi 77\.000\.000/);
  await settled(page);
  assert.deepEqual(sent(world), [[11, '71000000'], [13, '73000000']]);
}, world => {
  six(world);
  for (const row of world.trips) row.cell_notes = [11, 13].includes(row.id) ? { unit_price_vnd: { text: 'Hỏi lại giá', by: 'nhap', at: '2026-09-20T03:00:00Z' } } : {};
}));

// Người gõ nhìn giấy, không nhìn màn: trả lời xong một giá chờ thì số kế tiếp trên giấy phải vào đúng chuyến của nó, dù đã đi đường nào tới ô chờ.
// Bước là số: bấm ô giá của chuyến đó; [số, cột]: bấm ô chữ của chuyến đó; 'đếm': bấm nút "n giá chưa ghi"; 'ra ngoài': bấm ra ngoài bảng; 'dán rồi thôi':
// dán hai giá ở chuyến 12 rồi Esc ở khung xem lại; còn lại là phím.
const yes = ['ArrowRight', 'Enter'];
const steps = async (page, list) => {
  for (const step of list) {
    if (typeof step === 'number') await price(page, step).click();
    else if (Array.isArray(step)) await page.locator(`.info-edit[data-id="${step[0]}"][data-field="${step[1]}"]`).click();
    else if (step === 'đếm') await page.locator('.odd-count').click();
    else if (step === 'ra ngoài') { await page.mouse.click(4, 4); await page.waitForFunction(() => document.activeElement === document.body); }
    else if (step === 'dán rồi thôi') { await drop(page, 12, '66000000\n67000000'); await type(page, 'Escape'); }
    else if (step.startsWith('⇧Tab về ')) for (let k = 0; k < 60 && await at(page) !== step.slice(8); k += 1) await page.keyboard.press('Shift+Tab');
    else await type(page, step);
  }
};
test('đi đường nào tới giá chờ thì trả lời xong con trỏ cũng về chỗ đang gõ dở; đã gõ một số ở chỗ khác thì tới ô dừng: số gõ tiếp vào đúng chuyến, hoặc chỉ được nêu ra', async () => {
  const start = ['71000000', 'Enter', '800000', 'Enter', '73000000', 'Enter'];   // chuyến 12 chờ, đang gõ dở ở 14
  const ways = {
    // Từng kẹt lại ở chuyến vừa trả lời: mọi giá gõ sau đè lên giá của chuyến đó mà không ai hỏi.
    'sửa ô trên, bấm thẳng sang ô chờ rồi gõ lại': [['70000000', 'Enter', '800000', 'Enter', 11, '71000000', 12, '72000000', 'Enter'], 'trip-13 giá'],
    'đứng ở một ô chờ, nút đếm đi một vòng về chính nó': [['800000', 'Enter', 13, '810000', 'Enter', 12, '72000000', 'Enter', 'đếm', 'đếm', ...yes], 'trip-14 giá'],
    'bấm ô chờ này, ô chờ kia, rồi lại ô này': [['800000', 'Enter', '810000', 'Enter', 12, 11, 12, ...yes], 'trip-13 giá'],
    'mở xem một ô đã có giá': [[...start, 11, 12, ...yes], 'trip-14 giá'],
    'chỗ đang gõ dở đang mở mà chưa gõ gì': [[...start, 14, 12, ...yes], 'trip-14 giá'],
    '↑ quá ô chờ rồi ↓ lại': [[...start, 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown', ...yes], 'trip-14 giá'],
    // ↑ một lần từ chỗ gõ dở rồi mới tới ô chờ: từng về chuyến ↑ đi qua, số kế tiếp đè giá đã có của nó.
    '↑ một lần rồi bấm ô chờ': [[...start, '74000000', 'Enter', 'ArrowUp', 12, ...yes], 'trip-15 giá'],
    '↑ một lần rồi nút đếm': [[...start, '74000000', 'Enter', 'ArrowUp', 'đếm', ...yes], 'trip-15 giá'],
    '↑ quá ô chờ rồi ↓, đã gõ tới 15': [[...start, '74000000', 'Enter', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown', ...yes], 'trip-15 giá'],
    'lấp chuyến bỏ sót mà dưới nó toàn ô chờ': [['ArrowDown', '800000', 'Enter', '810000', 'Enter', 11, '71000000', 'Enter', 13, ...yes, 12, ...yes], 'trip-14 giá'],
    'bấm ra ngoài bảng': [[...start, 'ra ngoài', 12, ...yes], 'trip-14 giá'],
    'đang gõ dở một giá thì bấm ra ngoài bảng': [['71000000', 'Enter', '800000', 'Enter', '73000000', 'ra ngoài', 12, ...yes], 'trip-14 giá'],
    'Esc rồi quay lại lần nữa': [[...start, 12, 'Escape', 12, ...yes], 'trip-14 giá'],
    // Con trỏ ra khỏi bảng rồi trang trả nó về chính ô chờ: hộp ghi chú, khung dán.
    'viết ghi chú ở ô chờ': [[...start, 12, 'Shift+F2', '72', 'Enter', ...yes], 'trip-14 giá'],
    'viết ghi chú ở ô chờ, chưa trả lời': [[...start, 12, 'Shift+F2', '72', 'Enter', 'Escape'], 'trip-14 giá'],
    'dán ở ô chờ rồi thôi': [[...start, 12, 'dán rồi thôi', ...yes], 'trip-14 giá'],
    'xóa số chờ, gõ lại': [[...start, 12, 'Delete', '72000000', 'Enter'], 'trip-14 giá'],
    // Đã gõ một số ở chỗ khác: chỉ một số, hay gõ tiếp ở đó, thì trang không biết. Từng đoán một ô rồi giá gõ tiếp đè lên giá đã có, hay vào chuyến khác.
    'sửa một ô đã có giá, không Enter': [[...start, 11, '75000000', 12, ...yes], 'ô dừng'],
    'lấp chuyến bỏ sót nằm trên ô chờ': [['ArrowDown', '800000', 'Enter', '73000000', 'Enter', 11, '71000000', 'Enter', ...yes], 'ô dừng'],
    'bấm xuống dưới bỏ qua hai chuyến, lấp lại sau': [['800000', 'Enter', 14, '74000000', 'Enter', 12, '72000000', 'Enter', '73000000', 'Enter', 11, ...yes], 'ô dừng'],
    'lấp một trong hai chuyến bỏ sót, giữa chừng trả lời ô chờ ở dưới': [['ArrowDown', 'ArrowDown', '800000', 'Enter', '74000000', 'Enter', 11, '71000000', 'Enter', 13, ...yes], 'ô dừng'],
    'bấm vào một chuyến trống mà chưa gõ': [['800000', 'Enter', '72000000', 'Enter', 15, 11, ...yes], 'ô dừng'],
  };
  for (const [name, [list, back]] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await steps(page, list);
    assert.equal(await at(page), back, name);
    await settled(page);
    const want = inBook(world), stop = back === 'ô dừng';
    if (!stop) want[Number(back.match(/\d+/)[0]) - 11] = '61000000';
    await type(page, '61000000', 'Enter');
    await settled(page);
    assert.deepEqual([inBook(world), /Chưa ghi 61\.000\.000/.test(await footSays(page))], [want, stop], name);
  }, world => { six(world); for (const row of world.trips) row.cell_notes = {}; });
});

// Phiên review dò ra ngày 27/12/2026: mỗi dòng là một lần trang đoán một ô, rồi giá gõ tiếp vào nhầm chuyến, đè một giá đã có hay ghi luôn thành phụ phí, không ai hỏi.
test('bỏ sót, lấp lại, thêm phụ phí, ⇧Tab rồi trả lời giá chờ ở trên: giá gõ tiếp vào đúng chuyến, hoặc chỉ được nêu ra', async () => {
  const ways = {
    'bỏ sót 13, gõ 14, ⇧Tab về 12': [['71000000', 'Enter', '800000', 'Enter', 'ArrowDown', '74000000', 'Enter', '⇧Tab về trip-12 giá', ...yes], 'trip-15 giá'],
    'gõ hết cột giá, ⇧Tab về 15, có cột phí': [['71000000', 'Enter', '72000000', 'Enter', '73000000', 'Enter', '74000000', 'Enter', '800000', 'Enter', '76000000', 'Enter', '⇧Tab về trip-15 giá', ...yes], 'ô dừng', { fees: true }],
    'bỏ sót 12, gõ tới 14, lấp 12; 15 đã có giá': [['71000000', 'Enter', 'ArrowDown', '800000', 'Enter', '74000000', 'Enter', 12, '72000000', 'Enter', ...yes], 'ô dừng', { old: 15 }],
    'bỏ sót 13, qua cả 14 đã có giá': [['800000', 'Enter', '72000000', 'Enter', 'ArrowDown', 'ArrowDown', 11, ...yes], 'trip-15 giá', { old: 14 }],
    'bỏ sót 13, gõ lại 14 đã có giá': [['800000', 'Enter', '72000000', 'Enter', 'ArrowDown', '74000000', 'Enter', 11, ...yes], 'trip-15 giá', { old: 14 }],
    'bỏ sót 13, dừng ở 14 đã có giá': [['800000', 'Enter', '72000000', 'Enter', 'ArrowDown', 11, ...yes], 'trip-14 giá', { old: 14 }],
    'giá, phí, rồi mở giá đã có của 13': [['71000000', 'Enter', '800000', 'Tab', '300000', 'Enter', 13, 12, ...yes], 'ô dừng', { old: 13, fees: true }],
    'đang lọc, giữa hai giá chờ là một chuyến đã ghi nên bị ẩn': [['71000000', 'Enter', '800000', 'Enter', '73000000', 'Enter', '7400000', 'Enter', '75500000', 'Enter', 12, ...yes], 'trip-16 giá', { filter: true }],
    'hai giá chờ liền nhau, cột giá còn dở': [['71000000', 'Enter', '800000', 'Enter', '900000', 'Enter', '74000000', 'Enter', 12, ...yes], 'ô dừng'],
    // ⇧Tab ở ô phí đang mở: con trỏ dừng ở chính ô đó trước. Từng quên mất số vừa gõ, chỗ gõ dở vẫn là ô phí ấy.
    'phí gõ chưa Enter, ⇧Tab về giá của hàng đó': [['800000', 'Tab', '300000', 'Shift+Tab', 'Shift+Tab', ...yes], 'trip-12 giá', { fees: true }],
    'phí gõ chưa Enter, ⇧Tab, Esc': [['800000', 'Tab', '300000', 'Shift+Tab', 'Shift+Tab', 'Escape'], 'trip-12 giá', { fees: true }],
    'hai phí gõ chưa Enter, ⇧Tab ba lần': [['800000', 'Tab', '300000', 'Tab', '200000', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', ...yes], 'trip-12 giá', { fees: true }],
    'phí của 12 gõ chưa Enter, ⇧Tab về 11; 13 đã có giá': [['800000', 'Enter', '72000000', 'Tab', '300000', '⇧Tab về trip-11 giá', ...yes], 'ô dừng', { old: 13, fees: true }],
  };
  for (const [name, [list, back, { old, fees = false, filter = false } = {}]] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    if (filter) await page.locator('.todo-filter').click();
    await price(page, 11).focus();
    await steps(page, list);
    assert.equal(await at(page), back, name);
    await settled(page);
    const want = inBook(world), lines = () => world.trips.map(row => feesOf(world, row.id)), was = lines(), stop = back === 'ô dừng';
    if (!stop) want[Number(back.match(/\d+/)[0]) - 11] = '75000000';
    await type(page, '75000000', 'Enter');
    await settled(page);
    assert.deepEqual([inBook(world), lines(), /chưa ghi 75\.000\.000/i.test(await footSays(page))], [want, was, stop], name);
  }, world => { (fees ? twoFees : six)(world); if (old) Object.assign(world.trips.find(row => row.id === old), { unit_price_vnd: '66000000', amount_vnd: '66000000', is_missing_price: false }); });
});

// Ô Khác và ô chữ không nhận số gõ thẳng. Trả lời xong mà con trỏ về đó thì giá gõ tiếp mất, Enter mở khung phụ phí nên giá sau nữa thành phụ phí. Sửa một ô chữ cũng
// không phải là gõ một số: sửa xong nơi đến thì chỗ đang gõ dở vẫn chắc.
test('ghé ô Khác (gõ phụ phí trong khung hay không), xem hay sửa một ô chữ, rồi trả lời giá chờ ở trên: con trỏ về ô của số kế tiếp trên giấy, số gõ tiếp vào đúng đó', async () => {
  const start = ['7200000', 'Enter', '74000000'], box = ['Enter', '300000', 'Enter', 'Escape'], all = [...start, 'Enter', '75000000', 'Enter', '76000000', 'Enter', '77000000', 'Enter', '78000000'];
  const ways = {
    'chỉ có cột Khác': {
      'giá, Tab, phụ phí trong khung': [[...start, 'Tab', ...box, 11, ...yes], 'trip-13 giá'],
      'giá, Tab, phụ phí trong khung, trả lời bằng cách gõ lại': [[...start, 'Tab', ...box, 11, '72000000', 'Enter'], 'trip-13 giá'],
      'giá, Tab rồi thôi': [[...start, 'Tab', 11, ...yes], 'trip-13 giá'],
      'giá, Tab, ↓': [[...start, 'Tab', 'ArrowDown', 11, ...yes], 'trip-13 giá'],
      'Tab ngay từ giá lạ, phụ phí trong khung, ⇧Tab về trả lời': [['7200000', 'Tab', ...box, 'Shift+Tab', ...yes], 'trip-12 giá'],
      'chuyến cuối, phụ phí trong khung': [[...all, 'Tab', ...box, 11, ...yes], 'ô dừng'],
      'sửa nơi đến của một chuyến đã gõ': [[...start, 'Enter', '75000000', 'Enter', [12, 'destination'], 'C', 'Enter', 11, ...yes], 'trip-14 giá'],
      'hết chuyến, xem ô hãng tàu còn trống': [[...all, 'Enter', [12, 'carrier'], 'Escape', 11, ...yes], 'ô dừng'],
    },
    'hai cột phí riêng': {
      'giá, hai phí, rồi phụ phí trong khung': [[...start, 'Tab', '300000', 'Tab', '400000', 'Tab', ...box, 11, ...yes], 'trip-13 giá'],
      'giá, Tab, xem ô hãng tàu còn trống': [[...start, 'Tab', [12, 'carrier'], 'Escape', 11, ...yes], 'trip-12 phí 1'],
      'giá, Tab, sửa nơi đến': [[...start, 'Tab', [12, 'destination'], 'C', 'Enter', 11, ...yes], 'trip-12 phí 1'],
    },
  };
  for (const [kind, list] of Object.entries(ways)) for (const [name, [keys, back]] of Object.entries(list)) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await steps(page, keys);
    assert.equal(await at(page), back, `${kind}: ${name}`);
    await settled(page);
    const want = inBook(world), fees = () => [11, 12, 13].map(id => feesOf(world, id)), lines = fees();
    if (back.endsWith('giá')) want[Number(back.match(/\d+/)[0]) - 11] = '61000000';
    else if (back !== 'ô dừng') lines[Number(back.match(/\d+/)[0]) - 11].push([1, '61000000']);
    await type(page, '61000000', 'Enter');
    await settled(page);
    assert.deepEqual([inBook(world), fees()], [want, lines], `${kind}: ${name}`);
    assert.equal(await footSays(page), back === 'ô dừng' ? 'Hết chuyến · chưa ghi 61.000.000' : '', `${kind}: ${name}`);
  }, world => { (kind === 'hai cột phí riêng' ? twoFees : six)(world); for (const row of world.trips) row.carrier = ''; });
});

test('đang gõ phụ phí mà quay lại trả lời giá: gõ rồi xóa thì con trỏ về đúng ô phí đó, không xuống một hàng; ⇧Tab hai lần cũng vậy', async () => {
  const ways = {
    'ô phí trống': [['800000', 'Tab', '3', 'Backspace', 11, ...yes], 'trip-11 phí 1'],
    'ô phí đã có số': [[...Array(5).fill('ArrowDown'), '800000', 'Tab', 'Enter', 'End', '5', 'Backspace', 16, ...yes], 'trip-16 phí 1'],
    '⇧Tab hai lần': [['800000', 'Tab', '300000', 'Tab', 'Shift+Tab', 'Shift+Tab', ...yes], 'trip-11 phí 2'],
  };
  for (const [name, [list, back]] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await steps(page, list);
    assert.equal(await at(page), back, name);
    await type(page, '640000', 'Enter');
    await settled(page);
    const [, id, type_id] = back.match(/trip-(\d+) phí (\d)/).map(Number);
    assert.deepEqual(feesOf(world, id).filter(([kind]) => kind === type_id), [[type_id, '640000']], name);
  }, twoFees);
});

test('gõ sai một giá (lẫn chữ) rồi bấm sang giá chờ ở trên: ô gõ sai còn mở, trả lời xong con trỏ về đúng ô đó, sửa lại thì vào đúng chuyến', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '811000', 'Enter', '72000000', 'Enter');
  await page.keyboard.type('73tr');
  await price(page, 11).click();
  await type(page, ...yes);
  assert.equal(await at(page), 'trip-13 giá');
  await type(page, 'Control+A', '73000000', 'Enter', '74000000', 'Enter');
  await settled(page);
  assert.deepEqual(inBook(world), ['811000', '72000000', '73000000', '74000000', null, null]);
}, six));

test('gõ sửa một giá chờ mà lẫn chữ, sang ô khác rồi bấm lại vào ô còn mở: đang sửa thì không hỏi, sửa xong vào sổ', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '811000', 'Enter');
  await price(page, 11).click();
  await page.keyboard.type('71tr');
  await price(page, 13).click();
  await price(page, 11).locator('input').click();
  assert.deepEqual([await at(page), await ask(page).count(), await price(page, 11).locator('input').inputValue()], ['trip-11 giá', 0, '71tr']);
  await type(page, 'Control+A', '71000000', 'Enter');
  await settled(page);
  assert.deepEqual(sent(world), [[11, '71000000']]);
}, six));

test('sửa số container của chuyến cuối rồi Enter: con trỏ ở lại ô đó, không rời bảng', async () => withPage(async ({ page, world }) => {
  await page.locator('tr[data-row="trip-16"]>td[data-field="container"]').focus();
  await type(page, 'Enter', 'Control+A');
  await page.keyboard.type('DEMU1000099');
  await type(page, 'Enter');
  assert.deepEqual([await at(page), await page.locator('.trip-list input.info-input').count()], ['trip-16 ô khác', 0]);
  await settled(page);
  assert.deepEqual([await at(page), world.trips.at(-1).container], ['trip-16 ô khác', 'DEMU1000099']);
}, six));

const allPriced = world => { six(world); for (const row of world.trips.slice(1)) Object.assign(row, { unit_price_vnd: '70000000', amount_vnd: '70000000', is_missing_price: false }); };
test('gõ lại một giá y như số đang hiện, cả dấu chấm, vẫn là vừa gõ một số ở đó nên trả lời giá chờ xong tới ô dừng; mở ra xem rồi thôi thì về chỗ đang gõ dở', async () => {
  for (const [again, end] of [['70.000.000', 'ô dừng'], ['', 'trip-15 giá']]) await withPage(async ({ page, world }) => {
    await price(page, 14).focus();
    await type(page, '700000000', 'Enter');
    await price(page, 12).click();
    await page.keyboard.type(again);
    await type(page, 'Enter');
    await price(page, 14).click();
    await type(page, ...yes);
    assert.equal(await at(page), end);
    await type(page, '75000000', 'Enter');
    await settled(page);
    assert.deepEqual(inBook(world), ['70000000', '70000000', '70000000', '700000000', again ? '70000000' : '75000000', '70000000']);
  }, allPriced);
});

test('đã gõ hết cột giá, gõ lại từ trên xuống gặp một giá chờ: trả lời xong tới ô dừng, số gõ tiếp chỉ được nêu ra, không đè giá nào', async () => {
  for (const [answer, second] of [[['72000000', 'Enter'], '72000000'], [yes, '812000']]) await withPage(async ({ page, world }) => {
    await price(page, 16).focus();
    await type(page, '76000000', 'Enter');
    await price(page, 12).click();
    await type(page, '812000', 'Enter');
    await price(page, 11).click();
    await type(page, '71000000', 'Enter', ...answer);
    assert.equal(await at(page), 'ô dừng');
    await type(page, '73000000', 'Enter');
    await settled(page);
    assert.deepEqual([inBook(world), await footSays(page)], [['71000000', second, '70000000', '70000000', '70000000', '76000000'], 'Chưa ghi 73.000.000']);
  }, allPriced);
});

// Gõ liền ba số thì trang chắc lại là giấy đang ở đó. Enter ở giá gợi ý cũng là một trong ba số.
test('Enter ở giá booking gợi ý là vừa gõ một giá: hai giá rồi tới nó là ba số liền nhau, trả lời giá chờ ở trên xong con trỏ về ngay sau nó', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '800000', 'Enter');
  await price(page, 13).click();
  await type(page, '73000000', 'Enter', '74000000', 'Enter', 'Enter', 'Enter');
  assert.equal(await at(page), 'trip-16 giá');
  await price(page, 11).click();
  await type(page, ...yes);
  assert.equal(await at(page), 'trip-16 giá');
  await settled(page);
  assert.deepEqual(inBook(world), ['800000', null, '73000000', '74000000', '45000000', null]);
}, world => { six(world); world.sheetSync.booking_prices = { 15: { text: '45 tr', unit_price_vnd: '45000000' } }; }));

test('↑ lên xem một chuyến bỏ trống, mở menu của ô bằng phím rồi Esc: vẫn chỉ là ghé xem, trả lời giá chờ xong con trỏ về chỗ đang gõ dở', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '811000', 'Enter', 'ArrowDown', '73000000', 'Enter', 'ArrowUp', 'ArrowUp');
  assert.equal(await at(page), 'trip-12 giá');
  // Phím Menu của Windows ra sự kiện này; trình duyệt không giao diện không ra, nên gửi thẳng.
  await page.evaluate(() => { const { x, y } = document.activeElement.getBoundingClientRect(); document.activeElement.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x + 5, clientY: y + 5 })); });
  await page.locator('.cn-menu').waitFor();
  await type(page, 'Escape');
  assert.equal(await at(page), 'trip-12 giá');
  await type(page, 'ArrowUp', ...yes);
  assert.equal(await at(page), 'trip-14 giá');
  await type(page, '74000000', 'Enter');
  await settled(page);
  assert.deepEqual(inBook(world), ['811000', null, '73000000', '74000000', null, null]);
}, world => { six(world); for (const row of world.trips) row.cell_notes = {}; }));

test('⇧Tab nhiều lần về giá chờ ở trên: chỗ đang gõ dở vẫn là chuyến dưới cùng', async () => withPage(async ({ page, world }) => {
  await price(page, 13).focus();
  await type(page, '73000000', 'Enter', '810000', 'Enter');
  for (let left = 30; left && await at(page) !== 'trip-14 giá'; left -= 1) await type(page, 'Shift+Tab');
  await type(page, ...yes);
  assert.equal(await at(page), 'trip-15 giá');
  await type(page, '75000000', 'Enter');
  await settled(page);
  assert.deepEqual(inBook(world), [null, null, '73000000', '810000', '75000000', null]);
}, six));

test('nút đếm dẫn sang tháng khác: trả lời xong về chỗ đang gõ dở của tháng cũ, cả khi con trỏ đang ở ngoài bảng hay vừa xem ô khác của tháng kia', async () => {
  const ways = { 'ở ngoài bảng': ['ra ngoài', 'đếm'], 'xem ô khác rồi Enter xuống lại': ['đếm', 90, 'Enter'] };
  for (const [name, list] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    await viewMonth(page, '2026-08');
    await price(page, 91).focus();
    await type(page, '800000', 'Enter');
    await viewMonth(page, '2026-09');
    await steps(page, [11, '71000000', 'Enter', ...list]);
    assert.equal(await at(page), 'trip-91 giá', name);
    await page.locator('.price-yes').click();
    assert.equal(await at(page), 'trip-12 giá', name);
    await type(page, '72000000', 'Enter');
    await settled(page);
    assert.deepEqual(sent(world), [[11, '71000000'], [91, '800000'], [12, '72000000']], name);
  }, world => { six(world); world.trips.splice(1, 0, trip(91, { month: '2026-08-01', event_date: '2026-08-21' }), priced(92, '70000000', { month: '2026-08-01', event_date: '2026-08-22' })); });
});

test('→ rồi phím cách là bấm Vẫn ghi, như mọi nút; phím cách còn giữ từ trước thì không', async () => {
  for (const held of [false, true]) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await type(page, '800000', 'Enter', '72000000', 'Enter');
    await price(page, 11).click();
    if (held) { await page.keyboard.down('Space'); await type(page, 'ArrowRight'); await page.keyboard.down('Space'); await page.keyboard.up('Space'); }
    else await type(page, 'ArrowRight', 'Space');
    assert.deepEqual([await text(price(page, 11)), await ask(page).count()], held ? ['800.000 ?', 1] : ['800.000', 0]);
    if (!held) assert.equal(await at(page), 'trip-13 giá');
    await settled(page);
    assert.deepEqual(sent(world), held ? [[12, '72000000']] : [[12, '72000000'], [11, '800000']]);
  }, six);
});

// ---- chỗ sổ không nhận số ----
const waitingReview = id => world => { twoFees(world); world.trips.find(row => row.id === id).status = 'pending_review'; };
test('chuyến chờ kiểm: gõ dở giá ở đó rồi quay lại trả lời giá trên: con trỏ tới ô dừng như vừa Enter ở đó, số gõ dở và số gõ tiếp nêu ở dòng tổng', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '800000', 'Enter', '72000000');
  await price(page, 11).click();
  await type(page, ...yes);
  assert.equal(await at(page), 'ô dừng');
  await type(page, '73000000', 'Enter');
  await settled(page);
  assert.deepEqual(inBook(world).slice(0, 4), ['800000', null, null, null]);
  assert.match(await footSays(page), /Chưa ghi 72\.000\.000 \(dòng 2\), 73\.000\.000/);
}, waitingReview(12)));

/* Giấy có thể không có chuyến đó (nghi trùng, đã loại, người khác vừa xóa): giá gõ theo đà ở đó là của nó hay của chuyến dưới thì trang không biết. Từng
   đi tiếp xuống dưới: giấy không có dòng đó thì mọi giá sau lệch một chuyến, không ai báo. Lượt cuối: giấy có dòng đó, người gõ tự bấm vào. */
test('gõ giá theo đà tới một chuyến mà giấy có thể không có: con trỏ dừng, giá đó và các giá sau không vào chuyến nào, dòng tổng nêu đủ; bấm vào chuyến dưới gõ lại thì đúng chuyến', async () => {
  const mouse = (page, name) => page.evaluate(event => { document.dispatchEvent(new PointerEvent(event, { bubbles: true })); }, name);
  const mark = status => world => { world.trips.find(row => row.id === 13).status = status; }, set = status => world => { six(world); mark(status)(world); };
  const filter = page => page.locator('.todo-filter').click();
  // Chuột còn giữ nên sổ đã đọc lại mà màn chưa vẽ: chuyến 13 không còn trong sổ, hay vừa thành chờ kiểm, ô của nó còn trên màn và trông vẫn gõ được;
  // hay vừa được duyệt mà ô còn chỉ đọc: số gõ ở đó không vào sổ, từng đi tiếp xuống dưới như đã ghi.
  const unseen = change => async (page, world) => { await mouse(page, 'pointerdown'); await theirs(page, world, () => change(world)); };
  const gone = unseen(world => { world.trips = world.trips.filter(row => row.id !== 13); }), doubted = unseen(mark('pending_review')), passed = unseen(mark('confirmed'));
  const ways = [['chờ kiểm', set('pending_review')], ['đã loại', set('rejected')], ['vừa bị xóa', six, gone], ['vừa thành chờ kiểm', six, doubted], ['vừa được duyệt', set('pending_review'), passed], ['chờ kiểm, đang lọc', set('pending_review'), filter],
    ['chờ kiểm, Tab', set('pending_review'), null, 'Tab'], ['chờ kiểm, ↓', set('pending_review'), null, 'ArrowDown']];
  for (const [why, setup, first, key = 'Enter'] of ways) await withPage(async ({ page, world }) => {
    await first?.(page, world);
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter', '72000000', 'Enter');
    assert.equal(await at(page), 'trip-13 giá', why);
    await type(page, '74000000', key);
    assert.equal(await at(page), 'ô dừng', why);
    await type(page, '75000000', 'Enter', '76000000', 'Enter');
    if ([gone, doubted, passed].includes(first)) { await mouse(page, 'pointerup'); await page.waitForFunction(open => Boolean(document.querySelector('tr[data-row="trip-13"]>td.unit-price.editable')) === open, first === passed); }
    await settled(page);
    assert.deepEqual([sent(world), await at(page)], [[[11, '71000000'], [12, '72000000']], 'ô dừng'], why);
    assert.match(await footSays(page), first === gone ? /Chưa ghi 74\.000\.000, 75\.000\.000, 76\.000\.000/ : /Chưa ghi 74\.000\.000 \(dòng 3\), 75\.000\.000, 76\.000\.000/, why);
    await price(page, 14).click();
    await type(page, '74000000', 'Enter', '75000000', 'Enter', '76000000', 'Enter');
    await settled(page);
    assert.deepEqual(sent(world).slice(2), [[14, '74000000'], [15, '75000000'], [16, '76000000']], why);
  }, setup);
  await withPage(async ({ page, world }) => {
    await price(page, 13).click();
    await type(page, '73000000', 'Enter', '74000000', 'Enter');
    await settled(page);
    assert.deepEqual([sent(world), await at(page)], [[[14, '74000000']], 'trip-15 giá']);
    assert.match(await footSays(page), /Chưa ghi 73\.000\.000 \(dòng 3\)/);
    await price(page, 12).click();
    await type(page, '72000000', 'Enter', 'Enter');   // Enter mà không gõ gì thì chuyến chờ kiểm cho qua
    assert.equal(await at(page), 'trip-14 giá');
  }, set('pending_review'));
});

test('dừng giữa chừng rồi đi trả lời giá chờ ở chuyến cuối: về lại ô dừng, câu không nói "Hết chuyến"; gõ tới chuyến cuối thật thì mới nói', async () => withPage(async ({ page, world }) => {
  await price(page, 16).click();
  await type(page, '800000', 'Enter');
  await price(page, 12).click();
  await type(page, '72000000', 'Enter', '74000000', 'Enter');
  await page.locator('.odd-count').click();
  await type(page, ...yes);
  assert.equal(await at(page), 'ô dừng');
  await type(page, '75000000', 'Enter');
  assert.match(await footSays(page), /Chưa ghi 74\.000\.000 \(dòng 3\), 75\.000\.000/);
  await price(page, 14).click();
  await type(page, '74000000', 'Enter', '75000000', 'Enter', '76000000', 'Enter', '77000000', 'Enter');
  // Đọc cả câu ở lời nhắc: câu dài thế này, phông rộng hơn (máy Ubuntu) thì trên màn bỏ bớt "Hết chuyến ·".
  assert.match(await footSays(page), /Hết chuyến · chưa ghi 74\.000\.000 \(dòng 3\), 77\.000\.000/);
  await settled(page);
  assert.deepEqual(sent(world), [[12, '72000000'], [16, '800000'], [14, '74000000'], [15, '75000000'], [16, '76000000']]);
}, waitingReview(13)));

test('đang lọc Cần xử lý, chỉ còn chuyến chờ kiểm là chưa có giá: qua nó thì báo đã đủ giá, vì giá của nó chưa ai gõ được', async () => withPage(async ({ page }) => {
  await page.locator('.todo-filter').click();
  await price(page, 15).click();
  await type(page, '75000000', 'Enter');
  assert.equal(await at(page), 'trip-16 giá');
  await type(page, 'Enter');
  assert.equal(await at(page), 'ô dừng');
  assert.match(await said(page), /Đã đủ giá tháng 9/);
}, world => { six(world); for (const id of [11, 12, 13, 14]) Object.assign(world.trips.find(row => row.id === id), { unit_price_vnd: '70000000', is_missing_price: false }); world.trips.at(-1).status = 'pending_review'; }));

test('đang lọc Cần xử lý, chuyến chờ kiểm vừa được duyệt mà màn chưa vẽ: chuyến đó còn thiếu giá thật nên chưa báo đã đủ giá', async () => withPage(async ({ page, world }) => {
  await page.locator('.todo-filter').click();
  await price(page, 16).focus();
  await page.evaluate(() => { document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); });   // chuột còn giữ nên sổ hoãn vẽ
  await theirs(page, world, () => { world.trips.find(row => row.id === 15).status = 'confirmed'; });
  await type(page, '76000000', 'Enter');
  assert.equal(await at(page), 'ô dừng');
  await settled(page);
  assert.equal(await page.locator('.live-notice').filter({ hasText: 'Đã đủ giá' }).count(), 0);
}, world => { six(world); for (const id of [11, 12, 13, 14]) Object.assign(world.trips.find(row => row.id === id), { unit_price_vnd: '70000000', is_missing_price: false }); world.trips.find(row => row.id === 15).status = 'pending_review'; }));

test('đang lọc Cần xử lý, một chuyến đã có giá còn giá lạ chờ: điền nốt chuyến cuối vẫn chưa báo đủ giá, trả lời giá chờ xong mới báo', async () => withPage(async ({ page, world }) => {
  await price(page, 12).click();
  await type(page, '7200000', 'Enter');
  await page.locator('.todo-filter').click();
  await price(page, 16).click();
  await type(page, '76000000', 'Enter');
  assert.equal(await at(page), 'ô dừng');
  await settled(page);
  assert.equal(await page.locator('.live-notice').filter({ hasText: 'Đã đủ giá' }).count(), 0, 'giá của chuyến 12 còn chưa chắc');
  await page.locator('.odd-count').click();
  await type(page, '72000000', 'Enter');
  assert.match(await said(page), /Đã đủ giá tháng 9/);
  await settled(page);
  assert.deepEqual(sent(world), [[16, '76000000'], [12, '72000000']]);
}, world => {   // chuyến 11 chờ kiểm: tháng vẫn còn việc nên bộ lọc không tự tắt, câu "Đã đủ giá" còn đó mà đọc
  six(world);
  for (const id of [11, 12, 13, 14, 15]) Object.assign(world.trips.find(row => row.id === id), { unit_price_vnd: '70000000', amount_vnd: '70000000', is_missing_price: false });
  world.trips.find(row => row.id === 11).status = 'pending_review';
}));

test('một giá chờ là một việc: viên tháng, nút Cần xử lý và nhãn "tạm tính" đều kể đúng một chuyến, trả lời xong thì hết cả ba', async () => {
  const shows = page => page.evaluate(() => ({
    month: document.querySelector('.month-chip[data-month="2026-09"]').title,
    filter: [...document.querySelectorAll('.todo-filter:not([hidden])')].map(el => el.textContent).join(),
    debt: document.querySelector('.month-end .tam-tinh')?.dataset.tip.split('\n')[1] ?? '',
  }));
  const none = { month: '', filter: '', debt: '' }, one = { month: '1 giá chưa ghi', filter: 'Cần xử lý (1)', debt: 'T9/2026: 1 chuyến' };
  const full = world => { six(world); world.trips = world.trips.map(row => priced(row.id, '70000000', { month: row.month, event_date: row.event_date })); };
  const blank = world => { full(world); Object.assign(world.trips.find(row => row.id === 12), trip(12)); };
  for (const [name, setup, first] of [['đè lên giá đang có', full, none], ['chuyến chưa có giá', blank, { ...one, month: '1 chuyến thiếu giá' }]]) await withPage(async ({ page, world }) => {
    assert.deepEqual(await shows(page), first, name);
    await price(page, 12).click();
    await type(page, '7200000', 'Enter');
    await settled(page);
    await page.locator('.todo-filter').click();
    assert.deepEqual([await shows(page), await at(page), await page.locator('.trip-list tr[data-row]:visible').count()], [one, 'trip-12 giá', 1], name);
    await type(page, '72000000', 'Enter');
    await settled(page);
    await page.waitForFunction(() => !document.querySelector('.todo-filter:not([hidden])'));
    assert.deepEqual([await shows(page), sent(world)], [none, [[12, '72000000']]], name);
  }, setup);
});

/* Dòng phí lẻ không có giá trên giấy. Từng ghi luôn: gõ dư một giá là nợ tăng đúng số đó, dòng tổng không nói gì. */
const LOOSE = { container: null, other_fee_vnd: '200000', amount_vnd: '200000', is_missing_price: false, is_fee_only: true, fee_lines: [{ id: 700, fee_type_id: 1, amount_vnd: '200000', note: null }] };
const looseTrip = id => world => { six(world); Object.assign(world.trips.find(row => row.id === id), LOOSE); };
const looseOld = world => {
  six(world);
  world.legacy = [{ id: 30, month: '2026-09-01', kind: 'trip', source_total_vnd: '200000', editable: true,
    display: { row: 40, stt: '', container: '', carrier: '', date: '2026-09-29', from: '', to: '', unit_price: '', fee_vnd: '200000', flags: [] },
    current: { container: null, carrier: null, shipper: null, event_date: '2026-09-29', origin: null, destination: null, unit_price_vnd: null, other_fee_vnd: '200000', counted_vnd: '200000', month: '2026-09-01', deleted: false } }];
};
test('giá gõ vào dòng phí lẻ, giữa cột hay ở hàng cuối, của chuyến web hay sổ gốc: chờ ở ô, có câu hỏi, con trỏ dừng; Vẫn ghi thì ghi, Delete thì thôi', async () => {
  // Giữa cột: giấy không có dòng đó nên 74 là của chuyến dưới. Hàng cuối: gõ dư một giá.
  for (const [why, setup, key, before, after] of [['giữa cột', looseTrip(13), 'trip-13', 2, ['75000000']], ['hàng cuối', looseTrip(16), 'trip-16', 5, []], ['sổ gốc', looseOld, 'legacy-30', 6, []]]) await withPage(async ({ page, world }) => {
    const cell = page.locator(`tr[data-row="${key}"]>td.unit-price`), values = Array.from({ length: before }, (_, i) => `${71 + i}000000`);
    await price(page, 11).focus();
    await type(page, ...values.flatMap(value => [value, 'Enter']));
    assert.equal(await at(page), `${key} giá`, why);
    await type(page, '88000000', 'Enter');
    assert.deepEqual([await at(page), await text(cell)], ['ô dừng', '88.000.000 ?'], why);
    await type(page, ...after.flatMap(value => [value, 'Enter']));
    await settled(page);
    assert.deepEqual(sent(world), values.map((value, i) => [11 + i, value]), why);
    assert.match(await footSays(page), after.length ? /Chưa ghi 75\.000\.000 ?1 giá chưa ghi/ : /1 giá chưa ghi/, why);
    await page.locator('.odd-count').click();
    assert.match(await text(ask(page)), /^Giá 88\.000\.000 đ\? ?Dòng phí lẻ, không phải chuyến/, why);
    await type(page, 'Delete');
    assert.deepEqual([await page.locator('.odd-count').count(), posts(world).length], [0, before], why);
    await cell.click();
    await type(page, '5000000', 'Enter');
    assert.equal(await text(cell), '5.000.000 ?', why);
    await cell.click();
    await type(page, ...yes);
    await settled(page);
    assert.deepEqual([posts(world).length, await text(cell)], [before + 1, '5.000.000'], why);
  }, setup);
});
test('dòng phí lẻ do người gõ tự bấm vào: giá cũng chờ, nhưng Enter đi tiếp; Enter không gõ gì, hay gõ phụ phí, thì như mọi dòng', async () => withPage(async ({ page, world }) => {
  await price(page, 13).click();
  await type(page, '73000000', 'Enter', '74000000', 'Enter');
  assert.deepEqual([await at(page), await text(price(page, 13))], ['trip-15 giá', '73.000.000 ?']);
  // Sang tháng khác rồi về thì chỗ cũ còn (15); vừa lấp 12 nên giấy đang ở 14 hay 15 là chưa biết: trả lời giá chờ xong tới ô dừng.
  await viewMonth(page, '2026-08');
  await price(page, 90).focus();
  await viewMonth(page, '2026-09');
  await price(page, 12).click();
  await type(page, '72000000');
  await page.locator('.odd-count').click();
  await type(page, '73500000', 'Enter');
  assert.deepEqual([await at(page), await text(price(page, 13))], ['ô dừng', '73.500.000 ?']);
  await price(page, 13).click();
  await type(page, 'Delete');
  await price(page, 12).click();
  await type(page, '72000000', 'Enter', 'Enter', 'Enter', '74000000', 'Enter');
  assert.equal(await at(page), 'trip-15 giá');
  await page.locator('tr[data-row="trip-12"]>td.fee.own').first().click();
  await type(page, '120000', 'Enter', '130000', 'Enter', '140000', 'Enter');
  await settled(page);
  assert.deepEqual([12, 13, 14].map(id => feesOf(world, id).at(0)), [[1, '120000'], [1, '130000'], [1, '140000']]);
}, world => { twoFees(world); Object.assign(world.trips.find(row => row.id === 13), LOOSE); }));

// Nút đếm là người gõ tự chọn: gõ lại giá chờ ở dòng phí lẻ xong về chỗ đang gõ dở, không dừng vì giấy không có giá của dòng đó.
test('tới giá chờ ở dòng phí lẻ bằng nút đếm rồi gõ lại: xong thì về chỗ đang gõ dở, không tới ô dừng', async () => withPage(async ({ page }) => {
  await price(page, 13).click();
  await type(page, '73000000', 'Enter', '74000000', 'Enter');
  await page.locator('.odd-count').click();
  await type(page, '73500000', 'Enter');
  assert.deepEqual([await at(page), await text(price(page, 13))], ['trip-15 giá', '73.500.000 ?']);
}, world => { six(world); Object.assign(world.trips.find(row => row.id === 13), LOOSE); }));

// Không báo gì mà sổ bớt một hàng dưới tay: số gõ tiếp là của chuyến vừa mất, không được mất theo, cũng không được vào chuyến dưới.
test('chuyến đang đứng vừa bị người khác xóa hay dời tháng, kể cả lúc đang trả lời giá chờ của nó: số gõ tiếp nêu ở dòng tổng', async () => {
  const gone = row => { row.deleted = true; }, moved = row => Object.assign(row, { month: '2026-10-01', event_date: '2026-10-03' });
  for (const [why, change] of [['xóa', gone], ['dời', moved]]) await withPage(async ({ page, world }) => {
    const lose = async id => { await settled(page); await theirs(page, world, () => change(world.trips.find(row => row.id === id))); };
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter', '800000', 'Enter');
    await lose(13);
    assert.equal(await at(page), 'ô dừng', why);
    await type(page, '73000000', 'Enter', '74000000', 'Enter');
    // Đường nhập mới: số gõ lúc không chắc đứng ở khay "Chưa vào ô nào" (spec lõi mục 6), không tự rời khay khi chuyến khác nhận số bằng nó.
    if (nhapLoi) assert.equal(await footSays(page), 'Chưa vào ô nào: 73.000.000, 74.000.000 1 giá chưa ghi', why);
    else assert.match(await footSays(page), /Chưa ghi 73\.000\.000, 74\.000\.000/, why);
    await price(page, 14).click();
    await type(page, '74000000', 'Enter');
    await price(page, 12).click();
    await lose(12);   // câu hỏi đang mở ở chính chuyến này: số gõ tiếp là lời sửa cho nó, không phải giá của chuyến 15
    assert.equal(await at(page), 'ô dừng', why);
    await type(page, '72000000', 'Enter');
    await price(page, 15).click();
    await type(page, '75000000', 'Tab', '300000', 'Enter');
    await lose(16);   // đang đứng ở ô phụ phí của chuyến 16
    assert.equal(await at(page), 'ô dừng', why);
    await type(page, '400000', 'Enter');
    if (nhapLoi) assert.equal(await footSays(page), 'Chưa vào ô nào: 74.000.000, 73.000.000, 800.000, 72.000.000, 400.000', why);
    else assert.match(await footSays(page), /Chưa ghi 73\.000\.000, 72\.000\.000, 400\.000/, why);
    await settled(page);
    assert.deepEqual(sent(world), [[11, '71000000'], [14, '74000000'], [15, '75000000']], why);
    assert.deepEqual([feesOf(world, 15), feesOf(world, 11)], [[[1, '300000']], []], why);
  }, twoFees);
});

// Vẽ lại xong con trỏ từng về nút lọc hay sang ô bên cạnh: 72, 73 mất im lặng, 74 đè lên giá 71 của chuyến đầu.
test('sổ vẽ lại mà ô đang đứng vừa thành chỉ đọc, bị bộ lọc ẩn, hay bảng vừa thêm cột: con trỏ ở lại đúng ô, giá gõ tiếp không mất, đúng chuyến', async () => {
  const noted = world => { six(world); for (const row of world.trips) row.cell_notes = { unit_price_vnd: { text: 'xem lại' } }; };
  const unnote = (world, id) => { world.trips.find(row => row.id === id).cell_notes = {}; };
  await withPage(async ({ page, world }) => {   // tự sửa số container thành nghi trùng, máy chủ trả lời thì con trỏ đã tới ô giá của chuyến đó
    let answer;
    const held = new Promise(done => { answer = done; });
    await page.route('**/api/v7/trips/info', async route => { await held; world.trips.find(row => row.id === 13).status = 'pending_review'; await route.fallback(); }, { times: 1 });
    await page.locator('.info-edit[data-id="13"][data-field="container"]').click();
    await type(page, 'Control+a');
    await page.keyboard.type('DEMU1000014');
    await price(page, 11).click();
    await type(page, '71000000', 'Enter', '72000000', 'Enter');
    assert.equal(await at(page), 'trip-13 giá');
    answer();
    await page.locator('tr[data-row="trip-13"]>td.unit-price:not(.editable)').waitFor();
    await settled(page);
    assert.equal(await at(page), 'trip-13 giá');
    await type(page, '73000000', 'Enter', '74000000', 'Enter');
    assert.match(await footSays(page), /Chưa ghi 73\.000\.000 \(dòng 3\), 74\.000\.000/);
    assert.deepEqual(inBook(world), ['71000000', '72000000', null, null, null, null]);
  }, six);
  await withPage(async ({ page, world }) => {   // cũng vậy ở ô phụ phí, và ở ô chờ đang hỏi: giá chờ nêu ở câu "Chưa lưu", số gõ sửa nêu ở dòng tổng. Đã gõ theo đà ở hàng chờ kiểm nên rồi tới ô dừng
    const doubt = async id => { await settled(page); await theirs(page, world, () => { world.trips.find(row => row.id === id).status = 'pending_review'; }); };
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter', '800000', 'Enter', '73000000', 'Tab', '300000', 'Enter');
    await doubt(14);
    assert.equal(await at(page), 'trip-14 phí 1');
    await type(page, '400000', 'Enter');
    await price(page, 15).click();
    await price(page, 12).click();
    await doubt(12);
    assert.deepEqual([await at(page), await ask(page).count()], ['trip-12 giá', 0]);
    assert.match(await said(page), /Chưa lưu.*800\.000.*DEMU1000012/s);
    await type(page, '72000000', 'Enter', '75000000', 'Enter');
    await settled(page);
    assert.match(await footSays(page), /400\.000 \(dòng 4\), 72\.000\.000 \(dòng 2\), 75\.000\.000/);
    assert.deepEqual([inBook(world), feesOf(world, 13)], [['71000000', null, '73000000', null, null, null], [[1, '300000']]]);
  }, twoFees);
  await withPage(async ({ page, world }) => {   // đang lọc Ghi chú, người khác bỏ ghi chú của chuyến đang đứng
    await page.locator('.note-filter').click();
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter');
    await settled(page);
    await theirs(page, world, () => unnote(world, 12));
    assert.equal(await at(page), 'trip-12 giá');
    await type(page, '72000000', 'Enter', '73000000', 'Enter', '800000', 'Enter', '75000000', 'Enter');
    await price(page, 14).click();
    await settled(page);
    await theirs(page, world, () => unnote(world, 14));   // câu hỏi đang mở ở chính chuyến này: vẫn còn đó để trả lời
    assert.deepEqual([await at(page), await ask(page).count()], ['trip-14 giá', 1]);
    await type(page, 'ArrowRight', 'Enter', '76000000', 'Enter');
    await settled(page);
    assert.deepEqual(inBook(world), ['71000000', '72000000', '73000000', '800000', '75000000', '76000000']);
  }, noted);
  await withPage(async ({ page, world }) => {   // đứng ở ô giá chỉ đọc của chuyến chờ kiểm, sổ vừa có shipper đầu tiên
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter');
    await settled(page);
    await theirs(page, world, () => { world.trips.find(row => row.id === 13).shipper = 'Shipper thử'; });
    assert.equal(await at(page), 'trip-12 giá');
    await type(page, '72000000', 'Enter', '73000000', 'Enter');
    assert.match(await footSays(page), /Chưa ghi 72\.000\.000 \(dòng 2\), 73\.000\.000/);
    assert.deepEqual(sent(world), [[11, '71000000']]);
  }, waitingReview(12));
});

// Từng đứng lại ở ô chờ khi Enter đưa tới: 75 thay số chờ của chuyến 12, 76 đè giá 73 đã ghi. Không câu báo nào.
test('Enter ở một giá trên đưa tới giá chờ, rồi Esc hay Vẫn ghi: chỉ mở ra xem thì con trỏ về chỗ đang gõ dở; đã sửa hay lấp một giá, hay ngay dưới cũng là giá chờ, thì tới ô dừng; giá gõ tiếp không vào nhầm chuyến', async () => {
  for (const [third, keys, now, sure = false] of [
    ['73000000', ['Enter', 'Escape'], ['71.000.000', '800.000 ?', '73.000.000'], true],
    ['73000000', ['Enter', 'Enter', 'Enter'], ['71.000.000', '800.000 ?', '73.000.000'], true],   // mở cả giá chờ ra xem rồi thôi
    ['810000', ['Enter', 'Enter', 'Enter'], ['71.000.000', '800.000 ?', '810.000 ?']],   // ngay dưới còn một giá chờ nữa
    ['73000000', ['72000000', 'Enter', 'Escape'], ['72.000.000', '800.000 ?', '73.000.000']],
    ['810000', ['72000000', 'Enter', 'Escape'], ['72.000.000', '800.000 ?', '810.000 ?']],
    ['810000', ['72000000', 'Enter', ...yes], ['72.000.000', '800.000', '810.000 ?']],
  ]) await withPage(async ({ page }) => {
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter', '800000', 'Enter', third, 'Enter', '74000000', 'Enter');
    await price(page, 11).click();
    await type(page, ...keys);
    assert.deepEqual([await at(page), await ask(page).count()], [sure ? 'trip-15 giá' : 'ô dừng', 0], `${third} ${keys}`);
    await type(page, '75000000', 'Enter', '76000000', 'Enter');
    await settled(page);
    assert.deepEqual(await prices(page), [...now, '74.000.000', ...sure ? ['75.000.000', '76.000.000'] : ['Thiếu giá', 'Thiếu giá']]);
    assert.equal(/Chưa ghi 75\.000\.000, 76\.000\.000/.test(await footSays(page)), !sure);
  }, six);
  // Dưới ô chờ còn chuyến trống: vừa sửa một giá đã có, hay đang lấp đoạn bỏ sót, thì số kế tiếp là của chuyến trống đó hay của chỗ gõ dở, trang không biết.
  for (const first of ['71000000', null]) await withPage(async ({ page }) => {
    await price(page, first ? 11 : 12).focus();
    if (first) await type(page, first, 'Enter');
    await type(page, '800000', 'Enter', 'ArrowDown', '74000000', 'Enter');
    await price(page, 11).click();
    await type(page, '72000000', 'Enter', 'Escape');
    assert.equal(await at(page), 'ô dừng');
    await type(page, '75000000', 'Enter');
    await settled(page);
    assert.deepEqual(await prices(page), ['72.000.000', '800.000 ?', 'Thiếu giá', '74.000.000', 'Thiếu giá', 'Thiếu giá']);
  }, six);
  // Sang tháng khác chỉ xem rồi về: chỗ đang gõ dở của tháng này còn nguyên. Bấm vào giá chờ rồi Esc là để nó đó, số kế tiếp vào chuyến đang gõ dở. Gõ chuyến
  // trên rồi mới tới nó: số của nó đã gõ rồi, số kế tiếp là của chuyến dưới.
  for (const [first, want, book] of [[12, 'trip-13 giá', [null, null, '72000000']], [11, 'trip-13 giá', ['71000000', null, '72000000']]]) await withPage(async ({ page, world }) => {
    await price(page, 12).focus();
    await type(page, '800000', 'Enter');
    await settled(page);
    await viewMonth(page, '2026-08');
    await price(page, 90).focus();
    await viewMonth(page, '2026-09');
    await price(page, first).focus();
    await type(page, ...first === 11 ? ['71000000', 'Enter'] : [], 'Escape');
    assert.deepEqual([await at(page), await ask(page).count()], [want, 0]);
    await type(page, '72000000', 'Enter');
    await settled(page);
    assert.deepEqual(inBook(world).slice(0, 3), book);
  }, six);
});

// Giá đầu sai thì các giá sau đó phải chờ; mấy giá cùng thiếu số 0 cũng vậy. Cột giá gõ hết rồi thì số kế tiếp chỉ có thể là lời sửa cho giá chờ ngay dưới. Còn dở thì
// cũng có thể là giá của chuyến đang gõ dở: đi tới một trong hai ô là đoán, đoán sai thì giá vào nhầm chuyến mà không ai hỏi.
test('mấy giá chờ liền nhau, cột giá gõ hết rồi: trả lời giá trên thì con trỏ tự xuống giá chờ ngay dưới; còn dở thì tới ô dừng, nút đếm đưa tới giá kế; hết giá chờ hay Esc thì về chỗ đang gõ dở', async () => {
  const right = ['72000000', '74000000', '75000000', '71000000', '76000000', '73000000'];
  const typed = { 'giá đầu thiếu số 0': ['7200000', ...right.slice(1)], 'gõ cả cột theo nghìn': right.map(value => value.slice(0, -3)) };
  for (const [name, wrong] of Object.entries(typed)) for (const count of [6, 4]) for (const end of ['trả lời hết', 'Esc ở giá cuối']) await withPage(async ({ page, world }) => {
    const say = `${name}, gõ ${count} giá, ${end}`, back = count === 6 ? 'ô dừng' : 'trip-15 giá', retype = name === 'gõ cả cột theo nghìn';
    await price(page, 11).focus();
    for (const value of wrong.slice(0, count)) await type(page, value, 'Enter');
    await settled(page);
    await price(page, 11).click();
    await type(page, right[0], 'Enter');
    for (let k = 1; k < count; k += 1) {
      if (count === 4 && (k > 1 || retype)) { assert.equal(await at(page), 'ô dừng', say); await page.locator('.odd-count').click(); }   // sửa giá đầu đã ghi thì Enter xuống như thường
      assert.equal(await at(page), `trip-${11 + k} giá`, say);
      if (k === count - 1 && end === 'Esc ở giá cuối') await type(page, 'Escape'); else await type(page, ...retype ? [right[k], 'Enter'] : yes);
    }
    assert.equal(await at(page), back, say);
    const held = end === 'Esc ở giá cuối' ? count - 1 : -1;
    if (count === 4) await type(page, right[4], 'Enter', right[5], 'Enter');
    await settled(page);
    assert.deepEqual(inBook(world), right.map((value, k) => (k === held ? null : value)), say);
  }, world => { six(world); world.trips.shift(); });
});

// Dòng phí lẻ: giấy có thể không có nó, giá gõ theo đà ở đó có khi là của chuyến ngay dưới. Xuống giá chờ kế thì giá sau nữa vào nhầm chuyến.
test('Enter đưa tới giá chờ ở dòng phí lẻ, ngay dưới cũng là giá chờ: gõ lại hay Vẫn ghi xong đều tới ô dừng, số gõ tiếp không thay số đang chờ ở dưới', async () => {
  for (const answer of [['88000000', 'Enter'], yes]) await withPage(async ({ page }) => {
    await price(page, 13).click();
    await type(page, '73000000', 'Enter', '740000', 'Enter');
    await price(page, 12).click();
    await type(page, '72000000', 'Enter');
    assert.equal(await at(page), 'trip-13 giá');
    await type(page, ...answer);
    assert.equal(await at(page), 'ô dừng');
    await type(page, '75000000', 'Enter');
    await settled(page);
    assert.deepEqual([await text(price(page, 14)), await text(price(page, 15))], ['740.000 ?', 'Thiếu giá']);
  }, looseTrip(13));
});
// Lúc lọc thì Enter bỏ qua giá chờ, vì giấy đã qua nó; đang trả lời thì không bỏ qua.
test('đang lọc Cần xử lý, hai giá liền nhau thiếu số 0: cột giá gõ hết rồi thì trả lời giá trên xong con trỏ xuống giá dưới, bằng phím hay bằng chuột; còn dở thì tới ô dừng', async () => {
  for (const mouse of [false, true]) for (const done of [true, false]) await withPage(async ({ page, world }) => {
    await page.locator('.todo-filter').click();
    await price(page, 11).focus();
    await type(page, '720000', 'Enter', '740000', 'Enter', '75000000', 'Enter', ...done ? ['71000000', 'Enter', '76000000', 'Enter', '73000000', 'Enter'] : []);
    await settled(page);
    await price(page, 11).click();
    if (mouse) await page.locator('.price-yes').click(); else await type(page, '72000000', 'Enter');
    assert.deepEqual([await at(page), await ask(page).count()], done ? ['trip-12 giá', 1] : ['ô dừng', 0]);
    await type(page, '74000000', 'Enter');
    assert.equal(await at(page), 'ô dừng');
    await settled(page);
    assert.deepEqual(inBook(world), [mouse ? '720000' : '72000000', done ? '74000000' : null, '75000000', ...done ? ['71000000', '76000000', '73000000'] : [null, null, null]]);
  }, six);
});

test('giữ phím Enter từ ô trên rồi → sang "Vẫn ghi": nhịp lặp của phím không phải là đồng ý, nhấn lại mới ghi', async () => withPage(async ({ page, world }) => {
  await price(page, 12).focus();
  await type(page, '800000', 'Enter');
  await settled(page);
  await price(page, 11).focus();
  await page.keyboard.type('71000000');
  await page.keyboard.down('Enter');
  assert.deepEqual([await at(page), await ask(page).count()], ['trip-12 giá', 1]);
  await type(page, 'ArrowRight');
  assert.equal(await at(page), 'price-yes');
  await page.keyboard.down('Enter');   // vẫn đang giữ: nhịp lặp
  await page.keyboard.up('Enter');
  await settled(page);
  assert.deepEqual([sent(world), await at(page)], [[[11, '71000000']], 'price-yes']);
  await type(page, 'Enter');
  await settled(page);
  assert.deepEqual(sent(world), [[11, '71000000'], [12, '800000']]);
}, six));

test('chữ ở dòng tổng nói đúng chuyện: dừng giữa chừng rồi sang cửa sổ khác, hay tự bấm vào ô dừng, thì không nói "Hết chuyến"; phí âm giữ dấu trừ; số ở dòng phí lẻ thì gọi tên dòng đó', async () => {
  await withPage(async ({ page }) => {
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter', '73000000', 'Enter');
    assert.equal(await at(page), 'ô dừng');
    await page.evaluate(() => { const cell = document.activeElement; cell.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); cell.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });   // sang cửa sổ khác rồi về: trình duyệt báo lại đúng ô đang đứng
    await type(page, '74000000', 'Enter');
    assert.match(await footSays(page), /^Chưa ghi 73\.000\.000 \(dòng 2\), 74\.000\.000$/);
  }, waitingReview(12));
  await withPage(async ({ page }) => {
    await page.locator('tr[data-row="trip-11"]>td[data-fee-type="1"]').focus();
    await type(page, '100000', 'Enter', '200000', 'Enter', '-', '300000', 'Enter');
    assert.match(await footSays(page), /Chưa ghi 200\.000 \(dòng 2\), [−-]300\.000$/);
  }, world => { twoFees(world); world.trips.find(row => row.id === 12).status = 'pending_review'; });
  await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter');
    await page.locator('td.unit-total').click();
    await type(page, '77000000', 'Enter');
    assert.match(await footSays(page), /Chưa ghi 77\.000\.000$/);
    assert.doesNotMatch(await footSays(page), /Hết chuyến/);
    await type(page, 'Escape');
    await page.locator('tr[data-row="legacy-30"]>td.fee.own').first().click();
    await type(page, '300000', 'Enter');
    assert.match(await footSays(page), /Chưa ghi 300\.000 \(dòng phí lẻ\)$/);
    await settled(page);
    assert.deepEqual(posts(world).map(([, body]) => body.unit_price_vnd), ['71000000']);
  }, world => { looseOld(world); const { legacy } = world; twoFees(world); world.legacy = legacy; });
});

// Giá bị từ chối thì dòng đó lại chưa có giá, sổ thôi nhận phụ phí, mà màn chưa kịp vẽ. Từng mất im lặng cả hai phụ phí, hay mất chữ số đầu: 13.000 thay cho 113.000.
test('dòng sổ gốc chưa có giá: máy chủ từ chối giá đúng lúc đang gõ hai phụ phí theo, lúc nào cũng vậy: cả ba số được nêu đủ chữ số', async () => {
  const keys = ['Tab', ...'112000', 'Tab', ...'113000', 'Enter'];
  // frozen: nút chuột đang giữ nên sổ chưa vẽ lại, ô phụ phí trên màn vẫn như nhận số.
  for (const [when, frozen] of [[1, true], [0], [2], [5], [8], [11]]) await withPage(async ({ page, world }) => {
    let answer;
    const held = new Promise(done => { answer = done; }), mouse = name => page.evaluate(event => { document.dispatchEvent(new PointerEvent(event, { bubbles: true })); }, name);
    await page.route('**/api/v7/legacy/edit', async route => { await held; world.failNext = { error: 'INVALID', message: 'Lý do thử.' }; await route.fallback(); }, { times: 1 });
    await page.locator('tr[data-row="legacy-21"]>td.unit-price').focus();
    await page.keyboard.type('72000000');
    for (const [i, key] of keys.entries()) {
      if (i === when) { if (frozen) await mouse('pointerdown'); answer(); await page.waitForTimeout(frozen ? 400 : 40); }
      await page.keyboard.press(key);
    }
    if (frozen) await mouse('pointerup');
    await settled(page);
    const told = `${await footSays(page)} ${await said(page)}`;
    for (const value of ['72.000.000', '112.000', '113.000']) assert.ok(told.includes(value), `${when}: thiếu ${value} trong "${told}"`);
    assert.equal(world.legacy[0].current.unit_price_vnd, null);
    // Thành tiền của dòng sổ gốc không bao giờ trống trong DB (_legacy_current: coalesce về 0).
  }, world => { const old = world.legacy[0]; twoFees(world); world.legacy = [old]; Object.assign(old.current, { unit_price_vnd: null, other_fee_vnd: null, counted_vnd: '0' }); old.fee_lines = []; });
});

test('ô chờ có ghi chú: mở câu hỏi rồi đóng thì ô vẫn đọc ra ghi chú như trước', async () => withPage(async ({ page }) => {
  const read = () => price(page, 11).getAttribute('aria-description');
  await waiting(page);
  await settled(page);
  const before = await read();
  assert.match(before, /^Ghi chú: xem lại/);
  await price(page, 11).click();
  assert.match(await read(), /^Giá chỉ 800\.000 đ\?/);
  await type(page, 'Escape');
  assert.equal(await read(), before);
  await price(page, 12).focus();
  assert.equal(await price(page, 12).getAttribute('aria-description'), null);
}, world => { six(world); world.trips.find(row => row.id === 11).cell_notes = { unit_price_vnd: { text: 'xem lại' } }; }));

test('chuyến đã bị xóa mà màn chưa kịp vẽ: đứng ở đó gõ giá, phụ phí thì cả con số nêu ở dòng tổng, trang không lỗi', async () => withPage(async ({ page, world }) => {
  const errors = [], mouse = name => page.evaluate(event => { document.dispatchEvent(new PointerEvent(event, { bubbles: true })); }, name);
  page.on('pageerror', error => errors.push(error.message));
  await price(page, 12).focus();
  await type(page, '800000', 'Enter');
  await settled(page);
  await mouse('pointerdown');   // chuột còn giữ: sổ đọc lại mà chưa vẽ
  await theirs(page, world, () => { world.trips = world.trips.filter(row => ![11, 12].includes(row.id)); });
  await price(page, 12).focus();   // ô này còn hiện số chờ
  await type(page, '172000000', 'Enter');
  for (const spot of ['.info-edit[data-field="origin"]', 'td.unit-price']) await page.locator(`tr[data-row="trip-11"] ${spot}`).evaluate(cell => cell.click());
  await price(page, 11).focus();
  await type(page, '171000000', 'Tab', '310000', 'Enter');
  assert.deepEqual([await price(page, 11).count(), await price(page, 12).count()], [1, 1], 'màn vẫn chưa vẽ');
  await mouse('pointerup');
  await page.waitForFunction(() => !document.querySelector('tr[data-row="trip-11"]'));
  await settled(page);
  assert.match(await footSays(page), /172\.000\.000.*171\.000\.000.*310\.000/);
  // Đường nhập mới: giá chờ của chuyến đã xóa vào khay "Chưa vào ô nào" (spec lõi mục 6), câu "Chưa lưu" nêu tên ô rồi số như mọi ô khác.
  if (nhapLoi) assert.deepEqual([await footSays(page), await said(page)], ['Chưa vào ô nào: 172.000.000, 171.000.000, 310.000, 800.000', 'Chưa lưu Đơn giá chuyến DEMU1000012 (800.000 đ): dòng này không còn trong sổ.']);
  else assert.match(await said(page), /Chưa lưu đơn giá "800\.000"/, 'số chờ của chuyến đã xóa cũng nêu ra');
  assert.deepEqual([errors, posts(world).length], [[], 0]);
}, twoFees));

test('ô dừng: Tab ở lại, số gõ sau Tab được nêu hết; muốn đi thì Esc rồi ↑', async () => withPage(async ({ page, world }) => {
  await price(page, 16).focus();
  await type(page, '76000000', 'Enter', '77000000', 'Tab', '300000', 'Enter', '78000000', 'Enter', 'Tab', 'Tab');
  assert.equal(await at(page), 'ô dừng');
  assert.match(await footSays(page), /Hết chuyến · chưa ghi 77\.000\.000, 300\.000, 78\.000\.000/);
  await type(page, 'Escape', 'ArrowUp');
  assert.equal(await at(page), 'trip-16 giá');
  await settled(page);
  assert.deepEqual(sent(world), [[16, '76000000']]);
}, six));

test('phụ phí ở chuyến chờ kiểm, đã loại: Enter từ trên xuống, Tab từ ô giá hay bấm chuột đều đứng được, sổ vẽ lại vẫn đứng đó; số gõ được nêu, gõ theo đà thì con trỏ dừng, tự bấm vào thì đi tiếp', async () => {
  for (const status of ['pending_review', 'rejected']) await withPage(async ({ page, world }) => {
    await page.locator('tr[data-row="trip-12"]>td.fee.own').first().focus();
    await type(page, '300000', 'Enter');
    await settled(page);   // sổ vẽ lại: từng rơi khỏi bảng ở đây, ba số sau mất mà không ai nói
    assert.equal(await at(page), 'trip-13 phí 1', status);
    await type(page, '400000', 'Enter', '500000', 'Enter', '600000', 'Enter');
    await settled(page);
    assert.deepEqual([12, 13, 14, 15].map(id => feesOf(world, id)), [[[1, '300000']], [], [], []], status);
    assert.match(await footSays(page), /Chưa ghi 400\.000 \(dòng 3\), 500\.000, 600\.000/, status);
    await page.locator('tr[data-row="trip-14"]>td.fee.own').first().click();
    await type(page, '500000', 'Enter', '600000', 'Enter');
    await settled(page);
    assert.deepEqual([14, 15].map(id => feesOf(world, id)), [[[1, '500000']], [[1, '600000']]], status);
    assert.match(await footSays(page), /Chưa ghi 400\.000 \(dòng 3\)(?!,)/, status);
    await price(page, 13).click();
    await type(page, '73000000', 'Tab', '310000', 'Tab', '320000', 'Enter');
    assert.equal(await at(page), 'trip-14 phí 2', status);
    await page.locator('tr[data-row="trip-13"]>td.fee.own').first().click();
    await type(page, '330000', 'Enter', '510000', 'Enter');
    await settled(page);
    assert.deepEqual([13, 14].map(id => feesOf(world, id)), [[], [[1, '510000']]], status);
    assert.match(await footSays(page), /400\.000 \(dòng 3\), 73\.000\.000 \(dòng 3\), 310\.000 \(dòng 3\), 320\.000 \(dòng 3\), 330\.000 \(dòng 3\)/, status);
    assert.equal(posts(world).some(([path]) => path.endsWith('/price')), false, status);
  }, world => { waitingReview(13)(world); world.trips.find(row => row.id === 13).status = status; });
});

test('số nêu ở dòng tổng kèm số dòng: chuyến khác có cùng giá thì câu còn nguyên, chính chuyến đó nhận số thì câu mới hết', async () => withPage(async ({ page, world }) => {
  await price(page, 12).click();
  await type(page, '72000000', 'Enter', '73000000', 'Enter', '72000000', 'Enter');
  await settled(page);
  assert.deepEqual(inBook(world).slice(0, 4), [null, null, '73000000', '72000000']);
  assert.match(await footSays(page), /Chưa ghi 72\.000\.000 \(dòng 2\)/);
  await theirs(page, world, () => { world.trips.find(row => row.id === 12).status = 'confirmed'; });
  await price(page, 12).click();
  await type(page, '72000000', 'Enter');
  await settled(page);
  assert.equal(inBook(world)[1], '72000000');
  assert.doesNotMatch(await footSays(page), /chưa ghi/i);
}, waitingReview(12)));

test('số nêu ở dòng tổng kèm số dòng mà người khác vừa ghi đúng số đó cho đúng chuyến đó: câu hết, số khác còn nguyên', async () => withPage(async ({ page, world }) => {
  await price(page, 12).click();
  await type(page, '72000000');
  await price(page, 13).focus();
  await price(page, 12).click();
  await type(page, '78000000');
  await price(page, 13).focus();
  assert.match(await footSays(page), /Chưa ghi 72\.000\.000 \(dòng 2\), 78\.000\.000 \(dòng 2\)/);
  await theirs(page, world, () => { world.trips = world.trips.map(row => (row.id === 12 ? priced(12, '72000000') : row)); });
  assert.match(await footSays(page), /Chưa ghi 78\.000\.000 \(dòng 2\)/);
  assert.deepEqual([sent(world), await at(page)], [[], 'trip-13 giá']);
}, waitingReview(12)));

// Dán xong thì câu chỉ bớt các số đã nêu từ trước lúc dán: từng bớt cả số vừa gõ dư ở ô dừng khi nó trùng với một giá đang dán, số đó mất không ai nói.
test('số gõ ở ô dừng bằng đúng một giá đang dán hay vừa dán xong: ghi xong, sổ vẽ lại thì câu vẫn nêu số đó', async () => {
  for (const [late, more] of [[true, true], [true, false], [false, true]]) await withPage(async ({ page, world }) => {
    let release;
    const held = new Promise(done => { release = done; });
    await page.route('**/api/v7/trips/price', async route => { await held; await route.fallback(); }, { times: 1 });
    await paste(page, 15, '75000000');
    const written = async () => { release(); await page.waitForFunction(() => !document.querySelector('.paste-review')); await settled(page); };
    if (!late) await written();
    await (more ? price(page, 16) : page.locator('td.unit-total')).click();
    if (more) await type(page, '76000000', 'Enter');
    await type(page, '75000000', 'Enter');
    if (late) await written();
    await theirs(page, world, () => { world.trips.find(row => row.id === 11).carrier = 'Tàu khác'; });
    assert.deepEqual([await footSays(page), inBook(world).slice(4)], [more ? 'Hết chuyến · chưa ghi 75.000.000' : 'Chưa ghi 75.000.000', ['75000000', more ? '76000000' : null]], late ? 'đang ghi' : 'ghi xong');
  }, six);
});

test('dán một giá bị từ chối rồi dán lại: vào sổ một lần thì câu ở dòng tổng chỉ bớt một số', async () => withPage(async ({ page, world }) => {
  await price(page, 16).focus();
  await type(page, '76000000', 'Enter', '72000000', 'Enter', '72000000', 'Enter');   // hai chuyến cùng một giá
  await settled(page);
  assert.equal(await footSays(page), 'Hết chuyến · chưa ghi 72.000.000, 72.000.000');
  await page.route('**/api/v7/trips/price', route => route.fulfill({ status: 422, json: { error: 'INVALID', message: 'Lý do thử.' } }), { times: 1 });
  for (const book of [null, '72000000']) {
    await paste(page, 12, '72000000');
    await page.waitForFunction(() => !document.querySelector('.paste-review'));
    await settled(page);
    assert.equal(inBook(world)[1], book);
  }
  assert.equal(await footSays(page), 'Hết chuyến · chưa ghi 72.000.000');
}, six));

test('phụ phí nêu kèm số dòng: người khác ghi đúng khoản đó cho đúng chuyến thì câu hết; giá của chuyến bằng đúng số đó thì câu còn', async () => {
  const fee = page => page.locator('tr[data-row="trip-13"]>td[data-fee-type="1"]');
  await withPage(async ({ page, world }) => {
    await fee(page).click();
    await type(page, '300000', 'Enter');
    assert.equal(await footSays(page), 'Chưa ghi 300.000 (dòng 3)');
    await theirs(page, world, () => Object.assign(world.trips.find(row => row.id === 13), { status: 'confirmed', fee_lines: [{ id: 900, fee_type_id: 1, amount_vnd: '300000', note: null }] }));
    assert.deepEqual([await fee(page).innerText(), await footSays(page)], ['300.000', '']);
  }, waitingReview(13));
  await withPage(async ({ page, world }) => {
    await fee(page).click();
    await type(page, '75000000', 'Enter');
    await theirs(page, world, () => { world.trips.find(row => row.id === 16).carrier = 'Tàu khác'; });
    assert.equal(await footSays(page), 'Chưa ghi 75.000.000 (dòng 3)');
  }, world => { waitingReview(13)(world); Object.assign(world.trips.find(row => row.id === 13), { unit_price_vnd: '75000000', is_missing_price: false }); });
});

test('gõ phụ phí ở chuyến cuối rồi tự bấm vào ô dừng gõ một giá: số đó là giá, một chuyến nhận đúng giá ấy thì câu hết', async () => withPage(async ({ page, world }) => {
  await page.locator('tr[data-row="trip-16"]>td[data-fee-type="1"]').click();
  await type(page, '160000');
  await page.locator('td.unit-total').click();
  await type(page, '77000000', 'Enter');
  assert.equal(await footSays(page), 'Chưa ghi 77.000.000');
  await price(page, 11).click();
  await type(page, '77000000', 'Enter');
  await settled(page);
  assert.deepEqual([await footSays(page), inBook(world)[0], feesOf(world, 16).sort()], ['', '77000000', [[1, '160000'], [2, '100000']]]);
}, twoFees));

test('số gõ dư ở ô dừng: một phụ phí đúng bằng số đó vào sổ thì câu còn; gõ số đó làm giá của một chuyến thì câu hết, dù giá ấy còn chờ', async () => withPage(async ({ page, world }) => {
  await price(page, 16).focus();
  await type(page, '76000000', 'Enter', '812000', 'Enter');
  assert.equal(await footSays(page), 'Hết chuyến · chưa ghi 812.000');
  await page.locator('tr[data-row="trip-12"]>td[data-fee-type="1"]').focus();
  await type(page, '812000', 'Enter');
  await settled(page);
  assert.deepEqual([feesOf(world, 12), await footSays(page)], [[[1, '812000']], 'Hết chuyến · chưa ghi 812.000']);
  await price(page, 11).click();
  await type(page, '812000', 'Enter');
  assert.deepEqual([await text(price(page, 11)), await footSays(page)], ['812.000 ?', '1 giá chưa ghi']);
}, twoFees));

test('sổ đang có một giá lạ, gõ lại đúng giá đó: không gửi gì, không thành giá chờ', async () => withPage(async ({ page, world }) => {
  await price(page, 12).click();
  await type(page, 'Control+A', '812000');
  const box = await price(page, 13).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();   // chuột còn nhấn thì sổ chưa vẽ lại: thấy đúng cái ô vừa nhận
  assert.deepEqual([await text(price(page, 12)), await footSays(page)], ['812.000', '']);
  await page.mouse.up();
  await settled(page);
  assert.deepEqual(sent(world), []);
}, world => { six(world); Object.assign(world.trips.find(row => row.id === 12), { unit_price_vnd: '812000', amount_vnd: '812000', is_missing_price: false }); }));

test('dán giá đè lên giá chờ thì mất mạng, dán tiếp cột phụ phí không được, bấm Thử lại: giá vào sổ thì giá chờ cũ vẫn hết', async () => withPage(async ({ page, world }) => {
  await price(page, 12).focus();
  await type(page, '812000', 'Enter');
  await page.route('**/api/v7/trips/price', route => route.abort('connectionreset'), { times: 1 });
  await paste(page, 12, '72000000');
  await page.locator('.retry-command').waitFor();
  await dropAt(page, page.locator('tr[data-row="trip-15"]>td[data-fee-type="1"]'), '100000');
  await page.locator('.paste-write').click();
  await page.waitForFunction(() => !document.querySelector('.paste-write:disabled'));
  await page.locator('.retry-command').click();
  await settled(page);
  assert.deepEqual([inBook(world)[1], await text(price(page, 12)), await footSays(page)], ['72000000', '72.000.000', '']);
}, twoFees));

// Ô vừa dán còn trống trên màn tới khi cả cột ghi xong, nhưng số của nó thì giấy đã qua. Từng tính là ô trống nên có lúc là chỗ gõ dở: giá gõ tiếp đè lên giá vừa dán.
const slow = async page => {   // lệnh giá đầu tiên đứng chờ tới khi gọi hàm trả về
  let open;
  const gate = new Promise(done => { open = done; });
  await page.route('**/api/v7/trips/price', async route => { await gate; await route.fallback(); }, { times: 1 });
  return open;
};
test('cột giá vừa dán còn đang ghi, hay mất mạng chờ Thử lại: bấm vào một ô của nó thì chỉ là xem, lấp chuyến ngay trên nó thì không còn chắc; giá gõ tiếp không đè số nào', async () => {
  for (const [name, lost, answer] of [['đang ghi, Vẫn ghi', false, yes], ['đang ghi, Esc', false, ['Escape']], ['mất mạng, Vẫn ghi', true, yes]])
    for (const [from, column, keys, end, book] of [[12, '72000000\n73000000', [13], 'trip-14 giá', ['72000000', '73000000', '75000000', null, null]],
      [13, '73000000\n74000000', [12, '72000000', 'Enter'], 'ô dừng', ['72000000', '73000000', '74000000', null, null]]]) await withPage(async ({ page, world }) => {
      await price(page, 11).focus();
      await type(page, '811000', 'Enter');
      const open = lost ? null : await slow(page);
      if (lost) await page.route('**/api/v7/trips/price', route => route.abort('connectionreset'), { times: 1 });
      await paste(page, from, column);
      if (lost) await page.locator('.retry-command').waitFor();
      await steps(page, keys);
      if (lost) await page.locator('.retry-command').click(); else open();
      await settled(page);
      await price(page, 11).click();
      await type(page, ...answer);
      assert.equal(await at(page), end, `${name}, ${keys}`);
      await type(page, '75000000', 'Enter');
      await settled(page);
      assert.deepEqual(inBook(world), [answer === yes ? '811000' : null, ...book], `${name}, ${keys}`);
    }, six);
});
test('đang lọc Cần xử lý, cột giá vừa dán còn đang ghi: Enter hay ↓ từ trên xuống bỏ qua các chuyến đó, chưa báo đủ giá', async () => {
  for (const way of [['72000000', 'Enter'], ['ArrowDown']]) await withPage(async ({ page, world }) => {
    await page.locator('.todo-filter').click();
    const open = await slow(page);
    await paste(page, 13, '73000000\n74000000');
    await price(page, 12).focus();
    await type(page, ...way);
    assert.equal(await at(page), 'trip-15 giá', way.at(-1));
    await type(page, '75000000', 'Enter');
    open();
    await settled(page);
    assert.deepEqual(inBook(world), [null, way[1] ? '72000000' : null, '73000000', '74000000', '75000000', null], way.at(-1));
  }, six);
  await withPage(async ({ page, world }) => {
    await page.locator('.todo-filter').click();
    const open = await slow(page);
    await paste(page, 12, '72000000\n73000000\n74000000\n75000000\n76000000');
    await price(page, 11).click();
    await type(page, '71000000', 'Enter');
    assert.equal(await at(page), 'ô dừng');
    assert.equal(await page.locator('.live-notice').filter({ hasText: 'Đã đủ giá' }).count(), 0, 'cột dán chưa vào sổ thì chưa đủ giá');
    open();
    await settled(page);
    assert.deepEqual(inBook(world), ['71000000', '72000000', '73000000', '74000000', '75000000', '76000000']);
  }, six);
});
test('cột giá vừa dán còn xếp hàng sau một giá gõ trước đó: bấm vào một ô của nó cũng chỉ là xem; dán dừng giữa chừng thì chuyến chưa ghi lại là chuyến trống', async () => {
  await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await type(page, '811000', 'Enter');
    await settled(page);
    await painted(page);
    const open = await slow(page);
    await type(page, '72000000', 'Enter');
    await dropNow(page, price(page, 13), '73000000\n74000000');
    await page.locator('.paste-write').click();
    await price(page, 14).click();
    await price(page, 11).click();
    await type(page, 'Escape');
    assert.equal(await at(page), 'trip-15 giá');
    await type(page, '75000000', 'Enter');
    open();
    await settled(page);
    assert.deepEqual(inBook(world), [null, '72000000', '73000000', '74000000', '75000000', null]);
  }, six);
  await withPage(async ({ page, world }) => {
    await page.locator('.todo-filter').click();
    let seen = 0;
    await page.route('**/api/v7/trips/price', route => (++seen === 2 ? route.fulfill({ status: 422, json: { error: 'INVALID', message: 'Lý do thử.' } }) : route.fallback()));
    await paste(page, 12, '72000000\n73000000\n74000000');
    await page.waitForFunction(() => !document.querySelector('.paste-review'));
    await settled(page);
    await price(page, 11).click();
    await type(page, '71000000', 'Enter');
    assert.equal(await at(page), 'trip-13 giá');
    await type(page, '73000000', 'Enter');
    await settled(page);
    // Đường nhập mới: giá bị từ chối chỉ dừng ô của nó, giá dán ở chuyến sau vẫn vào sổ (giao thức mục 10, quyết định 12).
    assert.deepEqual(inBook(world), ['71000000', '72000000', '73000000', nhapLoi ? '74000000' : null, null, null]);
  }, six);
});
// Lượt dán sau bị từ chối thì chưa lệnh nào đi. Từng dời chỗ gõ dở như đã dán: trả lời giá chờ xong, giá gõ tiếp cách chỗ của nó hai chuyến.
async function pasteTwice(page, first, second) {   // [chuyến, các số]: lượt đầu mất mạng, chưa rõ đã ghi chưa, nên lượt sau trang chưa gửi lệnh nào
  await page.route('**/api/v7/trips/price', route => route.abort('connectionreset'), { times: 1 });
  await paste(page, ...first);
  await page.locator('.retry-command').waitFor();
  await paste(page, ...second);
  await page.waitForFunction(() => document.querySelector('.paste-write') && !document.querySelector('.paste-write:disabled'));
}
test('lượt dán trước chưa rõ kết quả nên lượt sau không gửi được, bấm Thử lại rồi trả lời giá chờ: con trỏ về ngay sau lượt trước, như chưa dán lượt sau', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '811000', 'Enter');
  await pasteTwice(page, [12, '72000000'], [13, '73000000\n74000000']);
  await page.locator('.retry-command').click();
  await settled(page);
  await price(page, 11).click();
  await type(page, ...yes);
  assert.equal(await at(page), 'trip-13 giá');
  await type(page, '73000000', 'Enter');
  await settled(page);
  assert.deepEqual(inBook(world), ['811000', '72000000', '73000000', null, null, null]);
}, six));

test('lượt dán sau không gửi được: các số của nó coi như chưa dán, các số của lượt trước vẫn được nhớ', async () => {
  await withPage(async ({ page }) => {   // đang lọc: Enter bỏ qua chuyến của lượt trước, dừng ở chuyến của lượt sau
    await page.locator('.todo-filter').click();
    await pasteTwice(page, [12, '72000000'], [13, '73000000\n74000000']);
    await price(page, 11).click();
    await type(page, '71000000', 'Enter');
    assert.equal(await at(page), 'trip-13 giá');
  }, six);
  await withPage(async ({ page }) => {   // gõ theo hàng, đang ở ô phụ phí mà dán cột phụ phí: xong phụ phí của hàng đó vẫn là giá chuyến kế
    await price(page, 11).focus();
    await type(page, '811000', 'Enter');
    await page.route('**/api/v7/trips/price', route => route.abort('connectionreset'), { times: 1 });
    await paste(page, 12, '72000000');
    await page.locator('.retry-command').waitFor();
    await price(page, 13).click();
    await type(page, '73000000', 'Tab');
    await dropAt(page, page.locator('tr[data-row="trip-13"]>td[data-fee-type="1"]'), '120000\n130000');
    await page.locator('.paste-write').click();
    await page.waitForFunction(() => document.querySelector('.paste-write') && !document.querySelector('.paste-write:disabled'));
    await type(page, 'Escape');
    await page.locator('tr[data-row="trip-13"]>td[data-fee-type="1"]').click();
    await type(page, '120000', 'Enter');
    await price(page, 11).click();
    await type(page, ...yes);
    assert.equal(await at(page), 'trip-14 giá');
  }, twoFees);
  await withPage(async ({ page, world }) => {   // tự gõ lại đúng giá của lượt sau: câu ở dòng tổng chỉ bớt một số
    await price(page, 16).focus();
    await type(page, '76000000', 'Enter', '73000000', 'Enter', '73000000', 'Enter');
    await pasteTwice(page, [12, '72000000'], [13, '73000000']);
    await page.locator('.retry-command').click();
    await settled(page);
    await price(page, 13).click();
    await type(page, '73000000', 'Enter');
    await settled(page);
    assert.deepEqual([await footSays(page), inBook(world)], ['Hết chuyến · chưa ghi 73.000.000', [null, '72000000', '73000000', null, null, '76000000']]);
  }, six);
  await withPage(async ({ page, world }) => {   // hai lượt cùng một ô: giá của lượt trước vào sổ thì giá chờ có từ trước hết
    await price(page, 12).focus();
    await type(page, '812000', 'Enter');
    await pasteTwice(page, [12, '72000000'], [12, '72500000']);
    await page.locator('.retry-command').click();
    await settled(page);
    assert.deepEqual([inBook(world)[1], await text(price(page, 12)), await footSays(page)], ['72000000', '72.000.000', '']);
  }, six);
  await withPage(async ({ page, world }) => {   // còn xếp hàng sau một giá đang ghi thì đã gõ tiếp ở dưới, rồi giá kia mất mạng: chỗ đang gõ dở là của lúc gõ
    await price(page, 11).focus();
    await type(page, '811000', 'Enter');
    await settled(page);
    await painted(page);
    let fail;
    const gate = new Promise(done => { fail = done; });
    await page.route('**/api/v7/trips/price', async route => { await gate; await route.abort('connectionreset'); }, { times: 1 });
    await type(page, '72000000', 'Enter');
    await dropNow(page, price(page, 13), '73000000\n74000000');
    await page.locator('.paste-write').click();
    await price(page, 15).click();
    await type(page, '75000000', 'Enter');
    fail();
    // Đường nhập mới: lượt dán thứ hai xếp hàng sau giá đang ghi, "Thử lại" xong là nó được ghi. Trước đó trang nêu cả hai số là chưa lưu.
    await page.locator('.retry-command').waitFor();
    if (nhapLoi) for (const value of ['73.000.000', '74.000.000']) await page.locator('.book-status').filter({ hasText: new RegExp(`chưa lưu:.*${value.replaceAll('.', '\\.')}`) }).waitFor();
    await page.locator('.retry-command').click();
    await settled(page);
    await price(page, 11).click();
    await type(page, ...yes);
    assert.equal(await at(page), 'trip-16 giá');
    await settled(page);
    assert.deepEqual(inBook(world), ['811000', '72000000', ...nhapLoi ? ['73000000', '74000000'] : [null, null], '75000000', null]);
  }, six);
});

test('dán một cột phụ phí qua chuyến có giá chờ: giá đó vẫn chờ', async () => withPage(async ({ page, world }) => {
  await price(page, 12).focus();
  await type(page, '812000', 'Enter');
  await dropAt(page, page.locator('tr[data-row="trip-11"]>td[data-fee-type="1"]'), '110000\n120000\n130000');
  await page.locator('.paste-write').click();
  await page.waitForFunction(() => !document.querySelector('.paste-review'));
  await settled(page);
  assert.deepEqual([feesOf(world, 12), await text(price(page, 12)), await footSays(page)], [[[1, '120000']], '812.000 ?', '1 giá chưa ghi']);
}, twoFees));

test('đang hỏi mà mở ghi chú của ô bằng Shift+F2: câu hỏi đóng', async () => withPage(async ({ page }) => {
  await waiting(page);
  await price(page, 11).click();
  assert.equal(await ask(page).count(), 1);
  await type(page, 'Shift+F2');
  await page.locator('.note-box').waitFor();
  assert.equal(await ask(page).count(), 0);
}, world => { six(world); for (const row of world.trips) row.cell_notes ??= {}; }));

// Ô vừa gõ được giữa chừng một con số: từng cắt đôi số đó, phần đuôi vào sổ như một giá hay một phụ phí khác.
test('ô chưa nhận số thành ô nhận số lúc đang gõ dở: sổ chờ gõ xong mới vẽ lại, con số không bị cắt đôi', async () => {
  await withPage(async ({ page, world }) => {   // chuyến chờ kiểm vừa được người khác duyệt
    await price(page, 12).click();
    await type(page, '172');
    await theirs(page, world, () => { world.trips.find(row => row.id === 12).status = 'confirmed'; });
    await page.waitForTimeout(700);   // quá hai nhịp vẽ chờ (300ms)
    await type(page, '000000', 'Enter');
    await settled(page);
    assert.match(await footSays(page), /Chưa ghi 172\.000\.000 \(dòng 2\)/);
    assert.deepEqual([sent(world), await at(page)], [[], 'trip-13 giá']);
    await page.locator('tr[data-row="trip-12"]>td.unit-price.editable').waitFor();   // gõ xong thì sổ vẽ bản mới, ô nhận số
  }, waitingReview(12));
  await withPage(async ({ page, world }) => {   // dòng sổ gốc vừa có giá, sổ chưa kịp vẽ thì phụ phí đã gõ
    const mouse = name => page.evaluate(event => { document.dispatchEvent(new PointerEvent(event, { bubbles: true })); }, name);
    await page.locator('tr[data-row="legacy-21"]>td.unit-price').focus();
    await type(page, '71000000');
    await mouse('pointerdown');   // giữ nhịp vẽ lại
    await type(page, 'Tab', '3');
    await mouse('pointerup');
    await page.waitForTimeout(700);
    await type(page, '50000', 'Enter');
    await settled(page);
    assert.match(await footSays(page), /Chưa ghi 350\.000 \(dòng \d\)/);
    assert.equal(posts(world).some(([path]) => path.includes('fee')), false);
  }, world => { const old = world.legacy[0]; twoFees(world); world.legacy = [old]; });
});

// Từng như nút hỏng: số gõ dở chưa tính là gõ xong nên sổ hoãn vẽ, tháng kia không hiện. Lát sau sổ mới nhảy tháng, giữa lúc đang gõ ở ô khác.
test('đang gõ dở một số ở ô dừng hay ở chuyến chờ kiểm mà bấm nút đếm, giá chờ ở tháng khác: sang tháng đó ngay, trả lời xong về gõ tiếp, dòng tổng nêu đủ các số', async () => {
  const click = page => page.locator('.odd-count').click(), keys = page => type(page, 'Shift+Tab', 'Enter');
  for (const [name, press, first, words] of [['ô dừng', click, 16, /Hết chuyến · chưa ghi 740, 75\.000\.000/], ['ô dừng, bằng phím', keys, 16, /Hết chuyến · chưa ghi 740, 75\.000\.000/],
    ['chuyến chờ kiểm', click, 12, /Chưa ghi 740 \(dòng 3\), 75\.000\.000/]]) await withPage(async ({ page, world }) => {
    await viewMonth(page, '2026-08');
    await price(page, 91).focus();
    await type(page, '800000', 'Enter');
    await viewMonth(page, '2026-09');
    await price(page, first).click();
    await type(page, '72000000', 'Enter', '740');
    await press(page);
    assert.deepEqual([await at(page), await ask(page).count()], ['trip-91 giá', 1], name);
    await type(page, ...yes);
    assert.equal(await at(page), 'ô dừng', name);
    await type(page, '75000000', 'Enter');
    await settled(page);
    assert.match(await footSays(page), words, name);
    assert.deepEqual(sent(world), [[first, '72000000'], [91, '800000']], name);
  }, world => { six(world); world.trips.splice(1, 0, trip(91, { month: '2026-08-01', event_date: '2026-08-21' })); world.trips.find(row => row.id === 13).status = 'pending_review'; });
});

// Rời ô đang gõ thì số đếm đổi giữa lúc nhấn và nhả chuột: từng thay luôn cái nút nên trình duyệt bỏ cú bấm, con trỏ không ở ô nào.
test('nút đếm bấm lúc còn một giá lạ gõ dở: cú bấm vẫn tới giá chờ, số đếm tăng, trả lời xong về dưới chuyến vừa gõ dở', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '810000', 'Enter', '72000000', 'Enter', '800000');
  await page.locator('.odd-count').click();
  assert.deepEqual([await page.locator('.odd-count').innerText(), await at(page), await ask(page).count()], ['2 giá chưa ghi', 'trip-11 giá', 1]);
  await type(page, ...yes);
  assert.equal(await at(page), 'trip-14 giá');
  await settled(page);
  assert.deepEqual(sent(world), [[12, '72000000'], [11, '810000']]);
}, six));

// Ô dừng là chỗ người gõ đang đứng mà mắt nhìn giấy: phím đi khỏi đó rồi gõ tiếp không được thành giá, phí hay điều chỉnh tháng của chỗ khác, cũng không được mất.
test('ô dừng: ⇧Tab chỉ tới nút đếm, chữ số gõ trên nút về lại ô dừng: số gõ tiếp được nêu, không thành điều chỉnh tháng hay giá của chuyến đang chờ', async () => {
  const cases = { 'không giá chờ': ['72000000', ['Shift+Tab']], 'có giá chờ': ['7200000', ['Shift+Tab']], 'có giá chờ, ⇧Tab hai lần': ['7200000', ['Shift+Tab', 'Shift+Tab']],
    '⇧Tab rồi Enter': ['72000000', ['Shift+Tab', 'Enter']], 'có giá chờ, ⇧Tab hai lần rồi Enter': ['7200000', ['Shift+Tab', 'Shift+Tab', 'Enter']],
    'có giá chờ, ⇧Tab rồi Tab': ['7200000', ['Shift+Tab', 'Tab']] };
  for (const [name, [second, keys]] of Object.entries(cases)) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter', second, 'Enter', '73000000', 'Enter', '74000000', 'Enter', '75000000', 'Enter', '76000000', 'Enter');
    await settled(page);
    await type(page, ...keys, '84000000', 'Enter', '85000000', 'Enter');
    await settled(page);
    assert.match(await footSays(page), /Hết chuyến · chưa ghi 84\.000\.000, 85\.000\.000/, name);
    assert.deepEqual([world.adjustments.length, inBook(world)[1]], [0, second === '7200000' ? null : '72000000'], name);
  }, six);
  // Tự đi tới nút đếm từ một chuyến thì Tab đi tiếp như mọi nút, không bị kéo về ô dừng.
  await withPage(async ({ page }) => {
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter', '7200000', 'Enter', '73000000', 'Enter');
    await settled(page);
    await page.locator('.odd-count').focus();
    await type(page, 'Tab');
    assert.notEqual(await at(page), 'ô dừng');
  }, six);
});

test('trang dừng giữa cột hay còn số chưa ghi: ↑, Tab, ⇧Tab đứng yên cho tới khi Esc, số gõ tiếp được nêu hết, không đè giá chuyến cuối', async () => {
  const doubt = world => { six(world); world.trips.find(row => row.id === 13).status = 'pending_review'; world.trips[world.trips.findIndex(row => row.id === 16)] = priced(16, '66000000'); };
  await withPage(async ({ page, world }) => {
    await price(page, 12).focus();
    await type(page, '72000000', 'Enter', '73000000', 'Enter', 'ArrowUp', '73500000', 'Enter', '74000000', 'Tab', 'Tab', '300000', 'Enter', 'Shift+Tab', '75000000', 'Enter');
    assert.equal(await at(page), 'ô dừng');
    await settled(page);
    assert.match(await footSays(page), /Chưa ghi 73\.000\.000 \(dòng 3\), 73\.500\.000, 74\.000\.000, 300\.000, 75\.000\.000/);
    assert.deepEqual([sent(world), inBook(world)[5]], [[[12, '72000000']], '66000000']);
    await type(page, 'Escape', 'ArrowUp');
    assert.equal(await at(page), 'trip-16 giá', 'Esc rồi thì đi được');
  }, doubt);
  // Trả lời xong không chắc về đâu: dừng mà chưa số nào được nêu, ↑ cũng đứng yên.
  await withPage(async ({ page }) => {
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter', '800000', 'Enter');
    await price(page, 14).click();
    await type(page, '74000000', 'Enter');
    await price(page, 12).click();
    await type(page, ...yes);
    assert.equal(await at(page), 'ô dừng');
    await type(page, 'ArrowUp');
    assert.equal(await at(page), 'ô dừng');
    await type(page, 'Escape', 'ArrowUp');
    assert.equal(await at(page), 'trip-16 giá');
  }, six);
  // Hết chuyến mà còn một số dư, đã Enter hay còn gõ dở: ↑ để "sửa số vừa gõ" không được đè giá chuyến cuối.
  for (const extra of [['77000000', 'Enter', 'ArrowUp'], ['77000000', 'ArrowUp']]) await withPage(async ({ page, world }) => {
    await price(page, 16).focus();
    await type(page, '76000000', 'Enter', ...extra, '77500000', 'Enter');
    assert.equal(await at(page), 'ô dừng');
    await settled(page);
    assert.match(await footSays(page), /Hết chuyến · chưa ghi 77\.000\.000, 77\.500\.000/, extra.join(' '));
    assert.deepEqual(sent(world), [[16, '76000000']], extra.join(' '));
  }, six);
  // Đứng ở nút của một dòng rồi gõ số: số về ô dừng và được nêu, không nói "Hết chuyến".
  await withPage(async ({ page, world }) => {
    await price(page, 16).focus();
    await type(page, '76000000', 'Enter');
    await settled(page);
    await page.locator('tr[data-row="trip-12"] button').last().focus();
    await type(page, '84000000', 'Enter');
    assert.equal(await at(page), 'ô dừng');
    assert.match(await footSays(page), /^Chưa ghi 84\.000\.000$/);
    await settled(page);
    assert.deepEqual(sent(world), [[16, '76000000']]);
  }, six);
});

// Dán một cột chép từ Excel: chữ kèm ảnh các ô.
const excelPaste = (page, text) => page.evaluate(text => {
  const data = new DataTransfer();
  if (text) data.setData('text/plain', text);
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
  data.items.add(new File([png], 'image.png', { type: 'image/png' }));
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, text);
test('dán ở ô dừng: số được nêu ở dòng tổng, ảnh Excel chép kèm không mở phiếu thu, con trỏ ở lại; chỉ dán ảnh thì vẫn vào phiếu thu', async () => withPage(async ({ page, world }) => {
  await price(page, 16).focus();
  await type(page, '76000000', 'Enter');
  await settled(page);
  await excelPaste(page, '74.000.000\t\r\n75000000\r\n');
  await type(page, '77000000', 'Enter');
  assert.equal(await at(page), 'ô dừng');
  assert.match(await footSays(page), /Hết chuyến · chưa ghi 74\.000\.000, 75\.000\.000, 77\.000\.000/);
  assert.equal(await page.locator('.receipt-amount:focus').count(), 0);
  assert.equal(await page.locator('.image-entry img').count(), 0);
  await excelPaste(page, '');
  await page.locator('.image-entry img').first().waitFor();
  await settled(page);
  assert.deepEqual(posts(world).map(([path]) => path.split('/').at(-1)), ['price']);
}, six));

// Mỗi tháng một tờ giấy: gõ dở tháng 9, sang tháng 8 gõ hay chỉ xem, quay lại trả lời giá chờ: con trỏ về chỗ của tháng 9, số kế tiếp vào đúng chuyến.
test('sang tháng khác rồi quay lại trả lời giá chờ: con trỏ về chỗ đang gõ dở của tháng ấy, bấm ô hay nút đếm đều vậy', async () => {
  const ways = { 'gõ hai giá ở tháng 8': [[91, '61000000', 'Enter', '62000000', 'Enter'], 12], 'chỉ xem một ô tháng 8': [[90], 12], 'gõ ở tháng 8 rồi nút đếm': [[91, '61000000', 'Enter'], 'đếm'] };
  for (const [name, [there, open]] of Object.entries(ways)) await withPage(async ({ page, world }) => {
    await price(page, 11).focus();
    await type(page, '71000000', 'Enter', '7200000', 'Enter', '73000000', 'Enter');
    await settled(page);
    await viewMonth(page, '2026-08');
    await steps(page, there);
    await settled(page);
    await viewMonth(page, '2026-09');
    await steps(page, [open, ...yes]);
    assert.equal(await at(page), 'trip-14 giá', name);
    await type(page, '74000000', 'Enter');
    await settled(page);
    assert.deepEqual(inBook(world).slice(0, 4), ['71000000', '7200000', '73000000', '74000000'], name);
  }, world => { six(world); world.trips.splice(1, 0, trip(91, { month: '2026-08-01', event_date: '2026-08-21' }), trip(92, { month: '2026-08-01', event_date: '2026-08-22' })); });
});

// Một số gõ dở ở chỗ vừa dừng nằm trong khay; bấm một chuyến thì nó vào ô, chưa gửi. Gõ số khác ở đó: số cũ phải về khay (spec lõi mục 6 điểm 6).
const chips = page => page.locator('.loi-cuoi .loi-so').allInnerTexts();
for (const [name, before] of Object.entries({ 'gõ tiếp': [], 'chọn cả chữ rồi gõ đè': ['Control+a'] })) {
  test(`số từ khay đã đặt vào ô rồi ${name}: số mới thế chỗ, số cũ về khay, không nối vào nhau`, { skip: !nhapLoi && 'khay chỉ có ở đường nhập mới' }, async () => withPage(async ({ page, world }) => {
    await price(page, 12).click();
    await type(page, '72000000', 'Enter');
    await settled(page);
    await theirs(page, world, () => { world.trips = world.trips.filter(row => row.id !== 13); });
    await type(page, '41050000', 'Enter');
    await price(page, 15).click();
    assert.equal(await price(page, 15).locator('input').inputValue(), '41050000');
    await type(page, ...before, '41070000', 'Enter');
    await settled(page);
    assert.deepEqual([sent(world), await chips(page)], [[[12, '72000000'], [15, '41070000']], ['41.050.000']]);
  }, six));
}
test('trả lời xong mà chỗ về đã mất: ô được tô và ô nhận chữ số cùng là ô dừng', { skip: !nhapLoi && 'đường cũ đã có ca riêng' }, async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '800000', 'Enter');   // chờ hỏi; chỗ đang gõ dở là chuyến 12
  await price(page, 11).click();
  await theirs(page, world, () => { world.trips = world.trips.filter(row => row.id !== 12); });
  await type(page, 'Escape');
  assert.equal(await at(page), 'ô dừng');
  await type(page, '74000000', 'Enter');
  await settled(page);
  assert.deepEqual([sent(world), await chips(page), await at(page)], [[], ['74.000.000'], 'ô dừng']);
}, six));
