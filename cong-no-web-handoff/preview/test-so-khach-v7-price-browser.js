/* Trình duyệt (Playwright) cho bảng giá theo ngày hiệu lực (BANG-GIA-01, giai đoạn 2) và khung Bảng giá dạng ma trận
 * (BANG-GIA-05, BANG-GIA-07: mở ra để đọc, đổi giá là màn riêng; specs/v7-bang-gia-ma-tran.md). Máy chủ giả, giá và tên giả, không chạm DB. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, posts, settled } = require('./so-khach-v7-browser-world');

const status = trips => ({ customer_id: 1, version: 1, has_table: true, trips,
  ready_count: trips.filter(row => row.ready).length, ready_total_vnd: '85000000', ready_months: ['2026-09-01'],
  reapply_count: trips.filter(row => row.differs && row.from_table).length });
const lookup = (price, tier = 'khach') => ({ unit_price_vnd: price, tier, location: 'DAK LAK', destination: 'CẢNG B', valid_from: '2026-09-10', valid_to: null });
const missingTrip = { id: 12, month: '2026-09-01', container: 'NEWU0000012', carrier: 'Tàu thử', shipper: 'TT GIẢ', event_date: '2026-09-16',
  origin: 'DAK LAK', destination: 'Cảng B', unit_price_vnd: null, other_fee_vnd: null, amount_vnd: null, status: 'confirmed',
  is_missing_price: true, is_fee_only: false, editable: true, info_editable: true, deleted: false };

test('chuyến chưa có giá: nhãn "chờ điền giá" cùng dòng, áp cả lô qua khung hỏi lại; giá gõ tay khác bảng được tô', async () => withPage(async ({ page, world, shot }) => {
  await page.waitForSelector('.price-table-apply');
  assert.equal(await page.locator('.price-table-apply').innerText(), 'Điền giá theo bảng (1 chuyến)');
  const missing = page.locator('[data-row="trip-12"] td').nth(6);
  // SO-GON-07: mỗi chuyến một dòng — chữ ngắn ở ô, số của bảng ở chữ rê chuột.
  assert.equal(await missing.innerText(), 'chờ điền giá');
  assert.match(await missing.getAttribute('title'), /Bảng giá có 85\.000\.000/);
  const typed = page.locator('[data-row="trip-11"] td').nth(6);
  assert.match(await typed.innerText(), /^50\.000\.000\s*≠ bảng$/);
  assert.match(await typed.getAttribute('title'), /Khác bảng giá: bảng 55\.000\.000/);
  assert.ok((await typed.boundingBox()).height <= 40, 'ô Đơn giá một dòng');
  // SO-GON-08 gói 8: sổ thường có Đơn giá 116px; sổ có bảng giá ít nhất 136px (Segoe UI), phông rộng hơn như DejaVu trên CI thì
  // rộng theo chữ đo được, để nhãn "≠ bảng" và lý do thiếu giá cùng dòng với số.
  assert.ok(parseInt(await page.evaluate(() => document.querySelector('.ledger-head col.col-6').style.width), 10) >= 136);
  assert.equal(await typed.evaluate(cell => {
    const tag = cell.querySelector('.price-diff').getBoundingClientRect(), box = cell.getBoundingClientRect();
    return tag.right <= box.right && cell.scrollWidth <= cell.clientWidth;
  }), true, 'nhãn "≠ bảng" nằm trọn trong ô');
  assert.equal(await typed.evaluate(cell => cell.classList.contains('price-differs')), true);
  await shot('bang-gia-o-don-gia');

  await page.click('.price-table-apply');
  const panel = page.locator('.price-panel.confirm');
  assert.match(await panel.innerText(), /Điền giá theo bảng cho 1 chuyến tháng 9\/2026\?[\s\S]*Tổng còn nợ tăng 85\.000\.000 đ[\s\S]*NEWU0000012[\s\S]*85\.000\.000\s+giá TT/);
  await settled(page);
  assert.equal(world.requests.length, 0, 'mở khung hỏi lại chưa gửi lệnh');
  await page.click('.price-table-cancel');
  assert.equal(await panel.count(), 0);
  await page.click('.price-table-apply');
  await page.click('.price-table-write');
  await page.waitForFunction(() => /Đã điền giá theo bảng cho 1 chuyến/.test(document.querySelector('.live-notice')?.textContent ?? ''));
  const [[path, body]] = posts(world);
  assert.equal(path, '/api/v7/price-table/apply');
  assert.deepEqual([body.customer_id, body.expected_version, body.trip_ids], [1, 1, [12]]);
  assert.match(body.idempotency_key, /^[0-9a-f-]{36}$/);
  await page.waitForSelector('.price-table-apply', { state: 'detached' });
  assert.equal(await page.locator('[data-row="trip-12"] td').nth(6).innerText(), '85.000.000');   // theo bảng là bình thường: không in chữ
  assert.match(await page.locator('[data-row="trip-12"] td').nth(6).getAttribute('title'), /Giá ghi theo bảng/);
}, world => {
  world.trips.push({ ...missingTrip });
  world.priceStatus = status([
    { trip_id: 11, unit_price_vnd: '50000000', from_table: false, lookup: lookup('55000000'), ready: false, differs: true },
    { trip_id: 12, unit_price_vnd: null, from_table: false, lookup: lookup('85000000', 'tt'), ready: true, differs: false }]);
}));

test('Điền giá theo bảng lúc đơn giá vừa gõ còn đang lưu: chưa gửi, nói chờ; lưu xong bấm lại thì điền', async () => withPage(async ({ page, world }) => {
  let open, come;
  const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; });
  await page.route('**/api/v7/trips/price', async route => { come(); await held; await route.fallback(); });
  await page.click('.price-table-apply');
  await page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').focus();
  await page.keyboard.type('56000000');
  await page.keyboard.press('Enter');
  await arrived;
  await page.keyboard.press('Escape');
  await page.click('.price-table-write');
  await page.locator('.live-notice', { hasText: 'Thao tác trước còn đang lưu. Chờ xong rồi bấm lại.' }).waitFor({ timeout: 3000 });
  assert.equal(posts(world).filter(([path]) => path === '/api/v7/price-table/apply').length, 0);
  open();
  await settled(page);
  await page.click('.price-table-write');
  await settled(page);
  assert.deepEqual(posts(world).map(([path]) => path), ['/api/v7/trips/price', '/api/v7/price-table/apply']);
}, world => {
  world.trips.push({ ...missingTrip });
  world.priceStatus = status([{ trip_id: 12, unit_price_vnd: null, from_table: false, lookup: lookup('85000000', 'tt'), ready: true, differs: false }]);
}));

test('bảng giá đổi: chuyến theo giá cũ của bảng có dải "Áp lại giá mới"; lý do không tra được hiện ở ô', async () => withPage(async ({ page, world }) => {
  await page.waitForSelector('.price-reapply-open');
  assert.match(await page.locator('.price-strip').innerText(), /1\s+chuyến đang ghi theo giá cũ của bảng/);
  assert.equal(await page.locator('[data-row="trip-12"] td').nth(6).innerText(), 'ngoài bảng giá');
  assert.equal(await page.locator('.price-table-apply').count(), 0);
  await page.click('.price-reapply-open');
  assert.match(await page.locator('.price-panel.confirm').innerText(), /Áp lại giá mới của bảng cho 1 chuyến/);
  await page.click('.price-table-write');
  await page.waitForFunction(() => /Đã áp lại giá theo bảng/.test(document.querySelector('.live-notice')?.textContent ?? ''));
  await settled(page);
  assert.deepEqual(posts(world).map(([path, body]) => [path, body.trip_ids]), [['/api/v7/price-table/apply', [11]]]);
}, world => {
  world.trips.push({ ...missingTrip, origin: 'CAN THO' });
  world.priceStatus = status([
    { trip_id: 11, unit_price_vnd: '50000000', from_table: true, lookup: lookup('52000000'), ready: false, differs: true },
    { trip_id: 12, unit_price_vnd: null, from_table: false, lookup: { reason: 'UNKNOWN_LOCATION' }, ready: false, differs: false }]);
}));

// ---- Khung Bảng giá (BANG-GIA-07): mở ra để đọc, đổi giá là màn riêng ----
async function pasteInto(page, selector, text) {
  await page.locator(selector).first().focus();
  await page.evaluate(value => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    const taken = !document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    if (!taken) document.execCommand('insertText', false, value.replace(/[\r\n]+/g, ''));   // trang không nhận thì trình duyệt tự chèn vào ô một dòng
  }, text);
}
const D = '.price-table-dialog';
const NOW = '2026-11-05T03:00:00Z';   // trạng thái đợt (đã hết hạn, đang dùng, sắp dùng) tính theo hôm nay giờ VN
const NEXT = `${D} .price-table-save`;
const rowsOf = page => page.locator(`${D} .pm-grid tbody tr`);
// Màn đọc: đầu khối (mỗi đợt một khối), chữ từng hàng (bỏ khe giữa các khối), hàng "So với trước".
const texts = (page, selector) => page.locator(`${D} ${selector}`).evaluateAll(nodes => nodes.map(node => node.innerText.replace(/\s+/g, ' ').trim()));
const matrix = page => rowsOf(page).evaluateAll(nodes => nodes.map(node => [...node.children].filter(cell => !cell.matches('.pm-gap')).map(cell => cell.innerText.trim())));
const matrixOf = table => table.locator('tbody tr').evaluateAll(nodes => nodes.map(node => [...node.children].map(cell => cell.innerText.trim())));
const changes = page => page.locator(`${D} tfoot td.num`).evaluateAll(nodes => nodes.map(node => node.innerText.trim()));
// Màn gõ giá: ô của hàng thứ r, loại giá; con trỏ đang ở đâu.
const price = (page, r, tier = 'khach') => rowsOf(page).nth(r).locator(`input[data-tier="${tier}"]`);
const place = (page, r, field = 'kho') => rowsOf(page).nth(r).locator(`input[data-f="${field}"]`);
const names = page => page.locator(`${D} .pm-edit tbody .pk`).evaluateAll(nodes => nodes.map(node => node.querySelector('input')?.value ?? node.innerText.trim()));
const at = page => page.evaluate(() => document.activeElement?.dataset.tier ?? document.activeElement?.dataset.f ?? document.activeElement?.id ?? '');
const foot = page => page.locator(`${D} .price-dirty`).innerText();
async function openTable(page) {
  await page.click('.trip-tools .price-table-open');   // SO-GON-06 sửa đổi 4/12/2026: nút trên thanh chuyến
  const dialog = page.locator(D);
  await dialog.locator('.pm-view, .price-help').first().waitFor();
  return dialog;
}
const newPrice = async (page, date) => { await page.click(`${D} .price-new-open`); await page.fill('#pm-from', date); await page.press('#pm-from', 'Enter'); };
// Bấm vào số ở màn đọc là sửa đúng ô đó.
const editCell = (page, r, c) => rowsOf(page).nth(r).locator('.pm-cell').nth(c).click();
// BANG-GIA-05: "Tiếp tục" mở bước xem lại (server lưu thử rồi hoàn tác); nút ở bước đó mới lưu thật.
const saves = world => posts(world).filter(([path]) => path === '/api/v7/price-table').map(([, body]) => body);
async function saveAndWait(page) {
  await page.click(NEXT);
  await page.locator(`${D} .price-review-save:not([disabled])`).click();
  await page.waitForFunction(() => /Đã lưu bảng giá/.test(document.querySelector('.live-notice')?.textContent ?? ''));
}
const rate = (location, tier, million, destination = '') => ({ location, destination, tier, unit_price_vnd: `${million}000000` });
const tableOf = (periods, tt_shippers = []) => ({ tt_shippers, locations: [...new Set(periods.flatMap(([, , rates]) => rates.map(item => item.location)))].map(name => ({ name, aliases: [] })),
  periods: periods.map(([valid_from, valid_to, rates]) => ({ valid_from, valid_to, rates })) });

test('dán vùng Sheet phẳng vào sổ chưa có bảng giá (tiêu đề, ô trống, số có dấu phẩy, ngày một chữ số, cột shipper TT) thì gộp thành đợt × nơi đi, xem rồi mới lưu', async () => withPage(async ({ page, world, shot }) => {
  const dialog = await openTable(page);
  assert.match(await dialog.locator('.price-help').innerText(), /Sổ này chưa có bảng giá/);
  await shot('bang-gia-trong');
  await pasteInto(page, `${D} .pm-paste`, [
    'EFFECTIVE FROM\tEFFECTIVE TO\tLOCATION\tKHÁCH PRICE\tTT PRICE\t\tSHIPPER ÁP GIÁ TT',
    '11/09/2026\t9/10/2026\tDAK LAK\t75,000,000\t95,000,000\t\tTT chuẩn',
    '11/09/2026\t9/10/2026\tlam  dong\t70,000,000\t90,000,000',
    '10/10/2026\t\tDAK LAK\t75,000,000\t85,000,000',
    '10/10/2026\t\tVINH LONG\t\t75,000,000'].join('\n'));
  assert.equal(await foot(page), 'Đã dán 4 dòng giá vào 2 đợt và 1 shipper giá TT');
  assert.deepEqual(await texts(page, '.pm-top'), ['Đang dùng từ 10/10', '11/09 – 09/10']);
  assert.deepEqual(await texts(page, '.pm-kind'), ['Giá khách', 'Giá TT', 'Giá khách', 'Giá TT']);
  assert.deepEqual(await matrix(page), [
    ['DAK LAK', '75.000.000', '85.000.000', '75.000.000', '95.000.000'],
    ['LAM DONG', 'Chưa có', 'Chưa có', '70.000.000', '90.000.000'],
    ['VINH LONG', 'Chưa có', '75.000.000', '—', '—']], 'giá trống không phải 0; đợt đang dùng thiếu giá thì nói rõ');
  assert.deepEqual(await texts(page, '.pm-who dd'), ['Mọi shipper', 'Riêng TT CHUẨN']);

  // Dán lại một dòng đã sửa trên Sheet: ô cùng đợt cùng nơi đi bị thay, không thêm hàng.
  await pasteInto(page, `${D} .pm-period`, '10/10/2026\t\tDAK LAK\t76,000,000\t85,000,000\n');
  assert.equal(await foot(page), 'Đã dán 1 dòng giá vào 1 đợt');
  assert.equal(await rowsOf(page).count(), 3);
  assert.equal((await matrix(page))[0][1], '76.000.000');

  await saveAndWait(page);
  await settled(page);
  assert.deepEqual(posts(world).map(([path]) => path), ['/api/v7/price-table/preview', '/api/v7/price-table']);
  const [body] = saves(world);
  assert.equal(body.expected_version, 1);
  assert.deepEqual(body.price_table, { tt_shippers: ['TT CHUẨN'],
    locations: [{ name: 'DAK LAK', aliases: [] }, { name: 'LAM DONG', aliases: [] }, { name: 'VINH LONG', aliases: [] }],
    periods: [{ valid_from: '2026-09-11', valid_to: '2026-10-09', rates: [rate('DAK LAK', 'khach', 75), rate('DAK LAK', 'tt', 95), rate('LAM DONG', 'khach', 70), rate('LAM DONG', 'tt', 90)] },
      { valid_from: '2026-10-10', valid_to: null, rates: [rate('DAK LAK', 'khach', 76), rate('DAK LAK', 'tt', 85), rate('VINH LONG', 'tt', 75)] }] });
}, world => {
  world.bookShippers = [{ name: 'TT CHUẨN', tier: 'khach', trip_count: 4 }];
  world.clock = NOW;
}));

// Bảng đã lưu, đợt không đều: GIA LAI chỉ có ở đợt giữa, DAK LAK có thêm hàng nơi đến riêng; tên khác DAKLAK; 4 đợt.
const uneven = { ...tableOf([
  ['2026-06-01', '2026-07-31', [rate('LONG AN', 'khach', 50)]],
  ['2026-08-01', '2026-09-14', [rate('DAK LAK', 'khach', 65), rate('DAK LAK', 'tt', 79), rate('LONG AN', 'khach', 52)]],
  ['2026-09-15', '2026-10-09', [rate('DAK LAK', 'khach', 65), rate('DAK LAK', 'khach', 67, 'TÂN THANH'), rate('GIA LAI', 'khach', 80), rate('LONG AN', 'khach', 52)]],
  ['2026-10-10', null, [rate('DAK LAK', 'khach', 67), rate('DAK LAK', 'tt', 81), rate('DAK LAK', 'khach', 69, 'TÂN THANH'), rate('LONG AN', 'khach', 52)]]], ['HOA SEN 88']),
locations: [{ name: 'DAK LAK', aliases: ['DAKLAK'] }, { name: 'GIA LAI', aliases: [] }, { name: 'LONG AN', aliases: [] }] };

test('mở ra để đọc: không có ô gõ, mỗi đợt một khối có giá khách và giá TT cạnh nhau, đợt mới nhất trước, đợt cũ hơn ẩn, hàng cuối nói đổi bao nhiêu; bấm một số là sửa đúng ô đó', async () => withPage(async ({ page, shot }) => {
  const dialog = await openTable(page);
  assert.equal(await dialog.locator('input').count(), 0);
  assert.equal(await dialog.locator('.price-foot').isVisible(), false, 'đang đọc thì không có nút lưu');
  assert.deepEqual(await texts(page, '.pm-top'), ['Đang dùng từ 10/10', '15/09 – 09/10', '01/08 – 14/09']);
  assert.deepEqual(await texts(page, '.pm-kind'), Array(3).fill(['Giá khách', 'Giá TT']).flat(), 'đợt nào cũng đủ hai cột để nhìn dọc không lệch');
  // Người dùng chọn bản tương phản mạnh (24/12/2026): chỉ đợt đang dùng có màu và chữ đậm, đợt cũ xám, chữ nhạt.
  await page.mouse.move(2, 2);
  const look = await page.evaluate(() => Object.fromEntries(['.khach.now', '.tt.now', '.khach.old', '.tt.old'].map(one => {
    const css = getComputedStyle(document.querySelector(`.pm-view tbody .pm-cell${one}`)), [r, , b] = css.backgroundColor.match(/\d+/g).map(Number);
    return [one, { weight: Number(css.fontWeight), size: parseFloat(css.fontSize), ink: css.color, tint: b - r }];
  })));
  for (const tier of ['.khach', '.tt']) {
    const now = look[`${tier}.now`], old = look[`${tier}.old`];
    assert.ok(now.weight >= 600 && old.weight === 400 && now.size > old.size && now.ink !== old.ink, `giá đang dùng nổi hơn giá cũ: ${JSON.stringify(look)}`);
  }
  assert.ok(look['.tt.now'].tint >= 40 && look['.tt.old'].tint <= 15, `giá TT đang dùng nền xanh rõ, giá TT cũ nền xám: ${JSON.stringify(look)}`);
  assert.deepEqual(await matrix(page), [
    ['DAK LAK', '', '67.000.000', '81.000.000', '65.000.000', '—', '65.000.000', '79.000.000'],
    ['DAK LAK', 'TÂN THANH', '69.000.000', 'Chưa có', '67.000.000', '—', '—', '—'],
    ['GIA LAI', '', 'Chưa có', 'Chưa có', '80.000.000', '—', '—', '—'],
    ['LONG AN', '', '52.000.000', 'Chưa có', '52.000.000', '—', '52.000.000', '—']]);
  assert.deepEqual(await changes(page), ['Đổi 2 nơi', 'Tăng 2.000.000', 'Không đổi', '', 'Đổi 1 nơi', '']);
  await shot('bang-gia-xem');
  assert.equal(await dialog.locator('.pm-older').innerText(), 'Xem 1 đợt cũ hơn');
  await dialog.locator('.pm-older').click();
  assert.deepEqual(await texts(page, '.pm-top'), ['Đang dùng từ 10/10', '15/09 – 09/10', '01/08 – 14/09', '01/06 – 31/07']);
  await dialog.locator('.pm-older').click();
  assert.equal((await texts(page, '.pm-top')).length, 3);

  await editCell(page, 2, 2);   // GIA LAI, giá khách đợt 15/09
  assert.equal(await dialog.locator('h2').innerText(), 'Sửa đợt 15/09 – 09/10');
  assert.deepEqual([await at(page), await price(page, 2).inputValue()], ['khach', '80.000.000']);
  assert.equal(await price(page, 2).evaluate(input => input === document.activeElement), true);
  await page.keyboard.press('Escape');
  assert.equal(await dialog.locator('.pm-view').isVisible(), true, 'chưa gõ gì thì Esc về màn đọc luôn');
}, world => { world.priceTable = uneven; world.clock = NOW; }));

test('giá khách không đổi vẫn hiện ở từng đợt cạnh giá TT; mọi nơi cùng tăng hay giảm một mức thì nói mức đó; đợt chưa tới ngày là "Sắp dùng"; bấm đầu đợt là sửa cả đợt', async () => withPage(async ({ page }) => {
  await openTable(page);
  assert.deepEqual(await texts(page, '.pm-top'), ['Sắp dùng từ 01/12', 'Đang dùng 10/10 – 30/11', '01/09 – 09/10']);
  assert.deepEqual(await matrix(page), [['DAK LAK', '60.000.000', '66.000.000', '60.000.000', '70.000.000', '60.000.000', '75.000.000'],
    ['LONG AN', '50.000.000', '57.000.000', '50.000.000', '61.000.000', '50.000.000', '66.000.000']]);
  assert.deepEqual(await changes(page), ['Không đổi', 'Giảm 4.000.000', 'Không đổi', 'Giảm 5.000.000', '', '']);
  await page.locator(`${D} .pm-period`).nth(1).click();
  assert.equal(await page.locator(`${D} h2`).innerText(), 'Sửa đợt 10/10 – 30/11');
  assert.deepEqual(await texts(page, '.pm-top'), ['Giá khách', 'Giá TT']);
}, world => {
  const khach = [rate('DAK LAK', 'khach', 60), rate('LONG AN', 'khach', 50)];
  world.priceTable = tableOf([['2026-09-01', '2026-10-09', [...khach, rate('DAK LAK', 'tt', 75), rate('LONG AN', 'tt', 66)]],
    ['2026-10-10', '2026-11-30', [...khach, rate('DAK LAK', 'tt', 70), rate('LONG AN', 'tt', 61)]],
    ['2026-12-01', null, [...khach, rate('DAK LAK', 'tt', 66), rate('LONG AN', 'tt', 57)]]], ['HOA SEN 88']);
  world.clock = NOW;
}));

test('giá khách và giá TT đổi khác ngày: khối nào cũng hiện đủ hai giá đang có hiệu lực, bấm số nào thì sửa đúng đợt giữ số đó; hai đợt liền ngày giá y hệt vẫn là hai khối', async () => withPage(async ({ page }) => {
  const dialog = await openTable(page);
  assert.deepEqual(await texts(page, '.pm-top'), ['Đang dùng từ 10/10', '01/09 – 09/10', '01/08 – 31/08']);
  await dialog.locator('.pm-older').click();
  assert.deepEqual((await texts(page, '.pm-top')).slice(2), ['01/08 – 31/08', '01/07 – 31/07'], 'gộp thì sửa một đợt mà tưởng cả hai');
  await dialog.locator('.pm-older').click();
  assert.deepEqual(await matrix(page), [['DAK LAK', '60.000.000', '70.000.000', '60.000.000', '75.000.000', '58.000.000', '—']]);
  assert.deepEqual(await changes(page), ['Không đổi', 'Giảm 5.000.000', 'Tăng 2.000.000', '', 'Không đổi', '']);
  await editCell(page, 0, 0);
  assert.deepEqual([await dialog.locator('h2').innerText(), await at(page), await price(page, 0).inputValue()], ['Sửa đợt từ 01/09', 'khach', '60.000.000'], 'giá khách do đợt từ 01/09 giữ');
  await page.keyboard.press('Escape');
  await dialog.locator('.pm-period').first().click();
  assert.equal(await dialog.locator('h2').innerText(), 'Sửa đợt từ 10/10');
  assert.deepEqual(await texts(page, '.pm-top'), ['Giá TT'], 'đợt từ 10/10 chỉ giữ giá TT nên không mở ô giá khách trống');
}, world => {
  world.priceTable = tableOf([['2026-07-01', '2026-07-31', [rate('DAK LAK', 'khach', 58)]], ['2026-08-01', '2026-08-31', [rate('DAK LAK', 'khach', 58)]],
    ['2026-09-01', null, [rate('DAK LAK', 'khach', 60)]], ['2026-09-01', '2026-10-09', [rate('DAK LAK', 'tt', 75)]], ['2026-10-10', null, [rate('DAK LAK', 'tt', 70)]]], ['HOA SEN 88']);
  world.clock = NOW;
}));

test('đổi giá: chép giá đang dùng, chỉ hiện giá TT, chọn ngày bằng một nút, đợt cũ hết hạn ngày liền trước; tích để đổi cả giá khách, bỏ tích thì trả giá khách như cũ; dán một cột; lưu giữ tên khác', async () => withPage(async ({ page, world, shot }) => {
  const dialog = await openTable(page);
  await dialog.locator('.price-new-open').click();
  assert.deepEqual([await dialog.locator('h2').innerText(), await at(page)], ['Đổi giá TT', 'pm-from']);
  assert.deepEqual(await texts(page, '.pm-day'), ['Hôm nay', '01/12']);
  await dialog.locator('.pm-day').nth(1).click();
  assert.deepEqual([await page.inputValue('#pm-from'), await at(page)], ['01/12/2026', 'tt'], 'chọn ngày xong thì con trỏ ở ô giá đầu');
  assert.deepEqual(await names(page), ['DAK LAK', 'DAK LAK', 'GIA LAI', 'LONG AN']);
  assert.equal(await price(page, 0, 'tt').inputValue(), '81.000.000');
  await page.keyboard.type('80000000');
  await page.keyboard.press('Enter');
  assert.equal(await price(page, 0, 'tt').evaluate(input => input.classList.contains('edited')), true, 'ô đổi tô vàng');
  assert.equal(await rowsOf(page).first().locator('.pm-diff').innerText(), 'Giảm 1.000.000');
  assert.equal(await foot(page), 'Đổi 1 giá');

  const tick = dialog.locator('.price-tier-tick');
  await tick.check();
  assert.equal(await price(page, 3).inputValue(), '52.000.000');
  await price(page, 3).fill('1');
  assert.equal(await foot(page), 'Đổi 2 giá');
  await tick.uncheck();
  assert.equal(await foot(page), 'Đổi 1 giá', 'giá vừa gõ ở cột đã tắt không được lưu ngầm');
  await tick.check();
  assert.equal(await price(page, 3).inputValue(), '52.000.000');
  // Dán một cột giá (2 dòng) từ hàng DAK LAK → TÂN THANH: điền xuống, GIA LAI có giá.
  await pasteInto(page, `${D} .pm-edit tbody tr:nth-child(2) input[data-tier="khach"]`, '70,000,000\n82,000,000\n');
  assert.equal(await foot(page), 'Đã dán 2 dòng');
  assert.deepEqual([await price(page, 1).inputValue(), await price(page, 2).inputValue()], ['70.000.000', '82.000.000']);
  await shot('bang-gia-doi-gia');

  await saveAndWait(page);
  const table = saves(world)[0].price_table;
  assert.deepEqual([table.locations, table.tt_shippers], [uneven.locations, ['HOA SEN 88']]);
  assert.deepEqual(table.periods.map(period => [period.valid_from, period.valid_to, period.rates.length]),
    [['2026-06-01', '2026-07-31', 1], ['2026-08-01', '2026-09-14', 3], ['2026-09-15', '2026-10-09', 4], ['2026-10-10', '2026-11-30', 4], ['2026-12-01', null, 5]]);
  assert.deepEqual(table.periods[4].rates, [rate('DAK LAK', 'khach', 67), rate('DAK LAK', 'tt', 80), rate('DAK LAK', 'khach', 70, 'TÂN THANH'), rate('GIA LAI', 'khach', 82), rate('LONG AN', 'khach', 52)]);
}, world => { world.priceTable = uneven; world.clock = NOW; }));

test('màn đọc: đợt đang dùng luôn hiện dù có nhiều đợt sắp dùng; "Hôm nay" theo giờ VN; nơi đến riêng trống cả hai giá thì lấy giá chung nên không báo thiếu; tên nơi đi không thành HTML', async () => withPage(async ({ page }) => {
  const dialog = await openTable(page);
  assert.deepEqual(await texts(page, '.pm-top'), ['Sắp dùng từ 01/03/2027', 'Sắp dùng 01/02 – 28/02/2027', 'Sắp dùng 01/01 – 31/01/2027', 'Đang dùng 01/12 – 31/12']);
  assert.equal(await dialog.locator('.pm-older').innerText(), 'Xem 1 đợt cũ hơn');
  const table = await matrix(page);
  assert.deepEqual(table.map(row => [row[0], row[1], row.at(-1)]), [['DAK LAK', '', '73.000.000'], ['DAK LAK', 'TÂN THANH', '—'], ['<I>LONG AN</I>', '', 'Chưa có']]);
  assert.equal(await dialog.locator('tbody i').count(), 0);
  await dialog.locator('.price-new-open').click();
  await dialog.locator('.pm-day').first().click();
  assert.equal(await page.inputValue('#pm-from'), '01/12/2026', 'ở VN đã sang ngày 01/12');
}, world => {
  const month = (from, to, million) => [from, to, [rate('DAK LAK', 'khach', million)]];
  world.priceTable = tableOf([['2026-11-01', '2026-11-30', [rate('DAK LAK', 'khach', 74), rate('DAK LAK', 'khach', 76, 'TÂN THANH'), rate('<i>LONG AN</i>', 'khach', 50)]],
    month('2026-12-01', '2026-12-31', 73), month('2027-01-01', '2027-01-31', 72), month('2027-02-01', '2027-02-28', 71), month('2027-03-01', null, 70)]);
  world.clock = '2026-11-30T18:00:00Z';
}));

// Phiên review PR 1146 (24/12/2026): màn chỉ hiện một loại giá nhưng lệnh lưu gửi cả bảng, nên loại giá không hiện không được đổi ngầm.
test('đổi giá TT khi giá khách bắt đầu từ ngày khác: giá khách đang dùng vẫn còn hiệu lực, không bị dừng ngầm', async () => withPage(async ({ page, world }) => {
  await openTable(page);
  await newPrice(page, '01/12/2026');
  await price(page, 0, 'tt').fill('66000000');
  await page.locator(`${D} .price-tier-tick`).check();
  assert.equal(await price(page, 0).inputValue(), '60.000.000', 'giá khách đang dùng hiện ở cột Đang dùng và ô gõ');
  await page.locator(`${D} .price-tier-tick`).uncheck();
  await saveAndWait(page);
  assert.deepEqual(saves(world)[0].price_table.periods.at(-1), { valid_from: '2026-12-01', valid_to: null, rates: [rate('DAK LAK', 'khach', 60), rate('DAK LAK', 'tt', 66)] });
}, world => {
  world.priceTable = tableOf([['2026-09-01', null, [rate('DAK LAK', 'khach', 60)]], ['2026-10-10', null, [rate('DAK LAK', 'tt', 70)]]], ['HOA SEN 88']);
  world.clock = NOW;
}));

test('bước xem lại nói cả giá không hiện ở màn gõ: xóa giá khách rồi đổi giá TT thì thấy giá khách bị dừng, đúng khoảng ngày', async () => withPage(async ({ page }) => {
  await openTable(page);
  await newPrice(page, '01/12/2026');
  await page.locator(`${D} .price-tier-tick`).check();
  await price(page, 0).fill('');
  await price(page, 0, 'tt').fill('66000000');
  await page.click(NEXT);
  await page.locator(`${D} .price-review-save:not([disabled])`).waitFor();
  assert.deepEqual(await matrixOf(page.locator(`${D} .rv-prices`)), [['DAK LAK Giá khách', '60.000.000', '—'], ['DAK LAK Giá TT', '70.000.000', '66.000.000']]);
  await page.keyboard.press('Escape');
  await page.locator(`${D} .price-back`).last().click();
  await page.locator(`${D} .price-discard`).click();
  // Dời ngày bắt đầu của giá TT: khoảng bị mất giá nằm giữa đợt, nên bảng xem lại phải ghi ngày.
  await page.locator(`${D} .pm-period`).first().click();
  await page.fill('#pm-from', '20/10/2026');
  await page.press('#pm-from', 'Enter');
  await page.click(NEXT);
  await page.locator(`${D} .price-review-save:not([disabled])`).waitFor();
  assert.deepEqual(await matrixOf(page.locator(`${D} .rv-prices`)), [['Từ 10/10/2026 đến 19/10/2026'], ['DAK LAK', '70.000.000', '—']]);
}, world => {
  world.priceTable = tableOf([['2026-09-01', null, [rate('DAK LAK', 'khach', 60)]], ['2026-10-10', null, [rate('DAK LAK', 'tt', 70)]]], ['HOA SEN 88']);
  world.clock = NOW;
}));

test('không đợt nào còn dùng: đổi giá phải cho thấy cả hai loại giá sẽ lưu, giá đã hết hạn không sống lại ngầm', async () => withPage(async ({ page }) => {
  await openTable(page);
  await newPrice(page, '05/11/2026');
  assert.deepEqual(await texts(page, '.pm-top'), ['Giá khách', 'Giá TT'], 'loại giá nào sẽ lưu thì phải hiện');
  assert.equal(await page.locator(`${D} .price-tier-tick`).count(), 0, 'không giấu được loại giá nào');
  const review = page.locator(`${D} .price-review-save:not([disabled])`), listed = () => matrixOf(page.locator(`${D} .rv-prices`));
  await page.click(NEXT);
  await review.waitFor();
  assert.deepEqual(await listed(), [['DAK LAK Giá khách', '60.000.000'], ['DAK LAK Giá TT', '70.000.000']], 'dùng lại đúng giá cũ cũng là một thay đổi');
  await page.keyboard.press('Escape');
  await price(page, 0, 'tt').fill('66000000');
  await page.click(NEXT);
  await review.waitFor();
  assert.deepEqual(await listed(), [['DAK LAK Giá khách', '60.000.000'], ['DAK LAK Giá TT', '66.000.000']], 'giá khách có lại hiệu lực thì bước xem lại phải nói');
}, world => {
  world.priceTable = tableOf([['2026-10-10', '2026-10-31', [rate('DAK LAK', 'khach', 60), rate('DAK LAK', 'tt', 70)]]], ['HOA SEN 88']);
  world.clock = NOW;
}));

test('vừa dán bảng từ Sheet rồi sửa giá TT: tích rồi bỏ tích giá khách thì giá khách vừa dán còn nguyên', async () => withPage(async ({ page, world }) => {
  await openTable(page);
  await pasteInto(page, `${D} .pm-period`, '10/10/2026\t\tDAK LAK\t65,000,000\t70,000,000\n10/10/2026\t\tLONG AN\t50,000,000\t57,000,000\n');
  await editCell(page, 0, 1);
  await price(page, 0, 'tt').fill('71000000');
  await page.locator(`${D} .price-tier-tick`).check();
  await page.locator(`${D} .price-tier-tick`).uncheck();
  await saveAndWait(page);
  assert.deepEqual(saves(world)[0].price_table.periods, [{ valid_from: '2026-10-10', valid_to: null,
    rates: [rate('DAK LAK', 'khach', 65), rate('DAK LAK', 'tt', 71), rate('LONG AN', 'khach', 50), rate('LONG AN', 'tt', 57)] }]);
}, world => {
  world.priceTable = tableOf([['2026-10-10', null, [rate('DAK LAK', 'khach', 60), rate('DAK LAK', 'tt', 70)]]], ['HOA SEN 88']);
  world.clock = NOW;
}));

test('gõ nhầm đúng ngày bắt đầu của đợt đang dùng, xem lại rồi quay về sửa ngày: vẫn là thêm đợt mới, đợt đang dùng không bị dời', async () => withPage(async ({ page, world }) => {
  await openTable(page);
  await newPrice(page, '10/10/2026');
  await price(page, 0, 'tt').fill('66000000');
  await page.click(NEXT);
  await page.locator(`${D} .price-review-save:not([disabled])`).waitFor();
  await page.keyboard.press('Escape');
  await page.fill('#pm-from', '10/11/2026');
  await page.press('#pm-from', 'Enter');
  await saveAndWait(page);
  assert.deepEqual(saves(world)[0].price_table.periods.map(period => [period.valid_from, period.valid_to, period.rates.at(-1).unit_price_vnd]),
    [['2026-10-10', '2026-11-09', '70000000'], ['2026-11-10', null, '66000000']]);
}, world => {
  world.priceTable = tableOf([['2026-10-10', null, [rate('DAK LAK', 'khach', 60), rate('DAK LAK', 'tt', 70)]]], ['HOA SEN 88']);
  world.clock = NOW;
}));

test('đổi giá đúng ngày của đợt đang dùng mà gõ sai: ở nguyên màn đổi giá, lỗi ở đúng ô vừa gõ; sửa xong thì lưu đủ thứ đã gõ', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '10/10/2026');
  await price(page, 0, 'tt').fill('66tr');
  await page.click(NEXT);
  await settled(page);
  assert.deepEqual([await dialog.locator('h2').innerText(), await price(page, 0, 'tt').inputValue(), await price(page, 0, 'tt').getAttribute('aria-invalid')], ['Đổi giá TT', '66tr', 'true']);
  assert.equal(await foot(page), 'DAK LAK: giá TT chưa đúng');
  assert.equal(world.requests.length, 0);
  await page.locator(`${D} .price-tier-tick`).check();
  await price(page, 0).fill('61000000');
  await price(page, 0, 'tt').fill('66000000');
  await saveAndWait(page);
  assert.deepEqual(saves(world)[0].price_table.periods, [{ valid_from: '2026-10-10', valid_to: null, rates: [rate('DAK LAK', 'khach', 61), rate('DAK LAK', 'tt', 66)] }]);
}, world => {
  world.priceTable = tableOf([['2026-10-10', null, [rate('DAK LAK', 'khach', 60), rate('DAK LAK', 'tt', 70)]]], ['HOA SEN 88']);
  world.clock = NOW;
}));

test('đổi giá đúng ngày của đợt đang dùng mà trùng một đợt khác có ngày kết thúc: báo ngay ở màn đổi giá, giá vừa gõ còn nguyên', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '10/10/2026');
  await price(page, 0, 'tt').fill('66000000');
  await page.click(NEXT);
  await settled(page);
  assert.deepEqual([await dialog.locator('h2').innerText(), await price(page, 0, 'tt').inputValue(), await price(page, 0, 'tt').getAttribute('aria-invalid')], ['Đổi giá TT', '66.000.000', 'true']);
  assert.match(await foot(page), /trùng ngày/);
  assert.equal(world.requests.length, 0);
}, world => {
  world.priceTable = tableOf([['2026-10-10', null, [rate('DAK LAK', 'khach', 60)]], ['2026-10-10', '2026-11-30', [rate('DAK LAK', 'tt', 70)]]], ['HOA SEN 88']);
  world.clock = NOW;
}));

test('giá dán sai ở đợt đang dùng: đổi giá đúng ngày đó, sửa giá sai ở màn đổi giá là lưu được', async () => withPage(async ({ page, world }) => {
  await openTable(page);
  await pasteInto(page, `${D} .pm-period`, '10/10/2026\t\tDAK LAK\t60tr\t70,000,000\n');
  await newPrice(page, '10/10/2026');
  await price(page, 0, 'tt').fill('66000000');
  await page.click(NEXT);
  assert.equal(await price(page, 0).getAttribute('aria-invalid'), 'true', 'cột giá khách tự hiện vì lỗi nằm ở đó');
  await price(page, 0).fill('61000000');
  await saveAndWait(page);
  assert.deepEqual(saves(world)[0].price_table.periods, [{ valid_from: '2026-10-10', valid_to: null, rates: [rate('DAK LAK', 'khach', 61), rate('DAK LAK', 'tt', 66)] }]);
}, world => {
  world.priceTable = tableOf([['2026-10-10', null, [rate('DAK LAK', 'khach', 60), rate('DAK LAK', 'tt', 70)]]], ['HOA SEN 88']);
  world.clock = NOW;
}));

test('bỏ tích "Có shipper giá riêng" thì shipper vừa chọn cũng thôi, không bị sang giá TT ngầm', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await price(page, 0).fill('61000000');
  await page.locator(`${D} .price-tier-tick`).check();
  await price(page, 0, 'tt').fill('66000000');
  await page.click(NEXT);
  await page.fill('#pm-ship-new', 'HOA SEN 88');
  await dialog.locator('.price-ship-add').click();
  await dialog.locator('.price-back').last().click();
  await page.locator(`${D} .price-tier-tick`).uncheck();
  await saveAndWait(page);
  assert.deepEqual([saves(world)[0].price_table.tt_shippers, saves(world)[0].price_table.periods.at(-1).rates], [[], [rate('DAK LAK', 'khach', 61)]]);
}, world => { world.priceTable = tableOf([['2026-10-10', null, [rate('DAK LAK', 'khach', 60)]]], []); world.clock = NOW; }));

test('bảng có giá TT mà chưa ai tính giá TT: chỉ đổi giá khách thì không bắt chọn shipper; gõ giá TT mới thì hỏi', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await price(page, 0, 'tt').fill('66000000');
  await page.click(NEXT);
  assert.equal(await dialog.locator('h2').innerText(), 'Ai tính giá TT?');
  await dialog.locator('.price-back').last().click();
  await price(page, 0, 'tt').fill('70000000');
  await page.locator(`${D} .price-tier-tick`).check();
  await price(page, 0).fill('61000000');
  await saveAndWait(page);
  assert.deepEqual([saves(world)[0].price_table.tt_shippers, saves(world)[0].price_table.periods.at(-1).rates], [[], [rate('DAK LAK', 'khach', 61), rate('DAK LAK', 'tt', 70)]]);
}, world => { world.priceTable = tableOf([['2026-10-10', null, [rate('DAK LAK', 'khach', 60), rate('DAK LAK', 'tt', 70)]]], []); world.clock = NOW; }));

// Bảng có giá TT mà chưa ai tính giá TT: giá đó không áp cho chuyến nào cho tới khi có shipper.
const noShip = periods => world => { world.priceTable = tableOf(periods, []); world.clock = NOW; world.bookShippers = [{ name: 'HOA SEN 88', tier: 'khach', trip_count: 28 }]; };
const OPEN = ['2026-10-10', null, [rate('DAK LAK', 'khach', 60), rate('DAK LAK', 'tt', 70)]];
const pickShip = page => page.locator(`${D} .price-ship-tick[data-name="HOA SEN 88"]`);
const title = page => page.locator(`${D} h2`).innerText();
const reviewReady = page => page.locator(`${D} .price-review-save:not([disabled])`).waitFor();

test('chọn shipper cho giá TT vừa gõ rồi đổi ý, bỏ tích hay gõ lại giá TT cũ: shipper vừa chọn cũng thôi; còn giá TT mới thì hỏi lại', async () => {
  await withPage(async ({ page, world }) => {
    await openTable(page);
    await editCell(page, 0, 0);
    await price(page, 0).fill('61000000');
    await page.locator(`${D} .price-tier-tick`).check();
    await price(page, 0, 'tt').fill('66000000');
    await page.click(NEXT);
    await pickShip(page).check();
    await page.click(NEXT);
    await reviewReady(page);
    assert.match(await page.locator(`${D} .rv-facts`).innerText(), /Sang giá TT\s+HOA SEN 88/);
    await page.keyboard.press('Escape');
    await page.locator(`${D} .price-back`).last().click();
    await page.locator(`${D} .price-tier-tick`).uncheck();
    await page.click(NEXT);
    await reviewReady(page);
    assert.doesNotMatch(await page.locator(`${D} .rv-facts`).innerText(), /Sang giá TT/);
    await page.keyboard.press('Escape');
    await saveAndWait(page);
    assert.deepEqual([saves(world)[0].price_table.tt_shippers, saves(world)[0].price_table.periods], [[], [{ valid_from: '2026-10-10', valid_to: null, rates: [rate('DAK LAK', 'khach', 61), rate('DAK LAK', 'tt', 70)] }]]);
  }, noShip([OPEN]));
  await withPage(async ({ page, world }) => {
    await openTable(page);
    await newPrice(page, '01/12/2026');
    await price(page, 0, 'tt').fill('66000000');
    await page.locator(`${D} .price-tier-tick`).check();
    await price(page, 0).fill('61000000');
    await page.click(NEXT);
    await pickShip(page).check();
    await page.locator(`${D} .price-back`).last().click();
    await page.click(NEXT);
    assert.deepEqual([await title(page), await pickShip(page).isChecked()], ['Ai tính giá TT?', false], 'còn giá TT mới thì hỏi lại, không tự lấy lựa chọn đã hủy');
    await page.locator(`${D} .price-back`).last().click();
    await price(page, 0, 'tt').fill('70000000');
    await saveAndWait(page);
    assert.deepEqual([saves(world)[0].price_table.tt_shippers, saves(world)[0].price_table.periods.at(-1).rates], [[], [rate('DAK LAK', 'khach', 61), rate('DAK LAK', 'tt', 70)]]);
  }, noShip([OPEN]));
});

test('dán bảng có giá TT mà không có cột shipper: lưu thẳng hay sửa thêm giá khách rồi lưu đều hỏi ai tính giá TT; chưa chọn thì không đi tiếp, Hủy thì về đúng màn trước', async () => {
  const PASTE = '10/10/2026\t\tDAK LAK\t60,000,000\t70,000,000\n';
  await withPage(async ({ page, world }) => {
    await openTable(page);
    await pasteInto(page, `${D} .pm-paste`, PASTE);
    await page.click(NEXT);
    assert.equal(await title(page), 'Ai tính giá TT?');
    await page.click(NEXT);
    assert.deepEqual([await title(page), await foot(page)], ['Ai tính giá TT?', 'Chọn ít nhất một shipper']);
    await page.locator(`${D} .price-back`).last().click();
    assert.deepEqual([await title(page), await matrix(page)], ['Bảng giá', [['DAK LAK', '60.000.000', '70.000.000']]], 'bảng vừa dán còn nguyên');
    assert.equal(world.requests.length, 0);
    await page.click(NEXT);
    await pickShip(page).check();
    await saveAndWait(page);
    assert.deepEqual([saves(world)[0].price_table.tt_shippers, saves(world)[0].price_table.periods], [['HOA SEN 88'], [{ valid_from: '2026-10-10', valid_to: null, rates: [rate('DAK LAK', 'khach', 60), rate('DAK LAK', 'tt', 70)] }]]);
  }, noShip([]));
  await withPage(async ({ page }) => {
    await openTable(page);
    await pasteInto(page, `${D} .pm-paste`, PASTE);
    await editCell(page, 0, 0);
    await price(page, 0).fill('61000000');
    await page.click(NEXT);
    assert.equal(await title(page), 'Ai tính giá TT?');
    await page.locator(`${D} .price-back`).last().click();
    assert.equal(await price(page, 0).inputValue(), '61.000.000', 'về màn gõ giá, giá vừa gõ còn nguyên');
  }, noShip([]));
});

test('giá TT dùng lại sau khi mọi đợt đã hết hạn, hay gõ xong rồi phải sang đợt khác sửa lỗi: vẫn hỏi ai tính giá TT', async () => {
  await withPage(async ({ page, world }) => {
    await openTable(page);
    await newPrice(page, '05/11/2026');
    await page.click(NEXT);
    assert.equal(await title(page), 'Ai tính giá TT?');
    await pickShip(page).check();
    await saveAndWait(page);
    assert.deepEqual([saves(world)[0].price_table.tt_shippers, saves(world)[0].price_table.periods.at(-1).rates], [['HOA SEN 88'], OPEN[2]]);
  }, noShip([['2026-10-10', '2026-10-31', OPEN[2]]]));
  await withPage(async ({ page, world }) => {
    await openTable(page);
    await pasteInto(page, `${D} .pm-period`, '01/09/2026\t09/10/2026\tDAK LAK\t58tr\t\n');
    await editCell(page, 0, 1);
    await price(page, 0, 'tt').fill('66000000');
    await page.click(NEXT);
    assert.equal(await title(page), 'Sửa đợt 01/09 – 09/10', 'lỗi ở đợt khác thì mở đợt đó');
    await price(page, 0).fill('58000000');
    await page.click(NEXT);
    assert.equal(await title(page), 'Ai tính giá TT?');
    await pickShip(page).check();
    await saveAndWait(page);
    assert.deepEqual(saves(world)[0].price_table.tt_shippers, ['HOA SEN 88']);
  }, noShip([OPEN]));
});

test('đã bỏ shipper giá TT rồi máy hỏi ai tính giá TT: Hủy câu hỏi không được đưa shipper vừa bỏ quay lại', async () => withPage(async ({ page, world }) => {
  await openTable(page);
  await pasteInto(page, `${D} .pm-period`, '01/09/2026\t09/10/2026\tDAK LAK\t58tr\t68,000,000\n');
  await page.click(`${D} .price-ship-open`);
  await pickShip(page).uncheck();
  await page.click(NEXT);
  assert.equal(await title(page), 'Sửa đợt 01/09 – 09/10');
  await price(page, 0).fill('58000000');
  await page.click(NEXT);
  assert.equal(await title(page), 'Ai tính giá TT?');
  await page.locator(`${D} .price-back`).last().click();
  await page.click(NEXT);
  assert.deepEqual([await title(page), await pickShip(page).isChecked(), world.requests.length], ['Ai tính giá TT?', false, 0]);
}, world => { noShip([OPEN])(world); world.priceTable.tt_shippers = ['HOA SEN 88']; }));

test('đang chọn shipper cho giá mới mà bấm ×: hỏi trước khi bỏ, Ở lại thì shipper vừa tích còn nguyên', async () => withPage(async ({ page }) => {
  await openTable(page);
  await newPrice(page, '05/11/2026');
  await page.click(NEXT);
  await pickShip(page).check();
  await page.click(`${D} .price-table-close`);
  assert.equal(await page.locator(D).isVisible(), true);
  assert.equal(await foot(page), 'Bỏ thay đổi chưa lưu?');
  await page.click(`${D} .price-stay`);
  assert.equal(await pickShip(page).isChecked(), true);
}, noShip([['2026-10-10', '2026-10-31', OPEN[2]]])));

test('chỉ đổi tên nơi đi: giá TT sang tên mới, không phải giá mới, nên không bắt chọn shipper', async () => withPage(async ({ page, world }) => {
  await openTable(page);
  await editCell(page, 0, 0);
  await page.locator(`${D} .pm-rename`).click();
  await place(page, 0).fill('DAK NONG');
  await saveAndWait(page);
  assert.deepEqual([saves(world)[0].price_table.tt_shippers, saves(world)[0].price_table.periods[0].rates], [[], [rate('DAK NONG', 'khach', 60), rate('DAK NONG', 'tt', 70)]]);
}, noShip([OPEN])));

test('hỏi shipper giữa chừng không làm mất việc đang làm: đợt mới gõ đúng ngày đợt đang dùng vẫn là đợt mới, đợt vừa bấm xóa vẫn bị xóa', async () => {
  await withPage(async ({ page, world }) => {
    await openTable(page);
    await newPrice(page, '10/10/2026');
    await price(page, 0, 'tt').fill('66000000');
    await page.click(NEXT);
    assert.equal(await title(page), 'Ai tính giá TT?');
    await page.locator(`${D} .price-back`).last().click();
    assert.equal(await title(page), 'Đổi giá TT');
    await page.fill('#pm-from', '10/11/2026');
    await page.press('#pm-from', 'Enter');
    await page.click(NEXT);
    await pickShip(page).check();
    await saveAndWait(page);
    assert.deepEqual(saves(world)[0].price_table.periods.map(period => [period.valid_from, period.valid_to, period.rates.at(-1).unit_price_vnd]),
      [['2026-10-10', '2026-11-09', '70000000'], ['2026-11-10', null, '66000000']]);
  }, noShip([OPEN]));
  await withPage(async ({ page, world }) => {
    await openTable(page);
    await pasteInto(page, `${D} .pm-paste`, '01/09/2026\t09/10/2026\tDAK LAK\t58,000,000\t68,000,000\n10/10/2026\t\tDAK LAK\t60,000,000\t70,000,000\n');
    await page.locator(`${D} .pm-period`).nth(1).click();
    await page.locator(`${D} .price-period-drop`).click();
    assert.equal(await title(page), 'Ai tính giá TT?');
    await page.locator(`${D} .price-back`).last().click();
    assert.equal(await foot(page), 'Bỏ thay đổi chưa lưu?');
    await page.click(`${D} .price-discard`);
    assert.deepEqual([await title(page), await page.locator(`${D} .pm-period`).count()], ['Bảng giá', 2], 'đợt vừa xóa không còn màn gõ để về: về màn đọc, đợt còn nguyên');
    await page.locator(`${D} .pm-period`).nth(1).click();
    await page.locator(`${D} .price-period-drop`).click();
    await pickShip(page).check();
    await saveAndWait(page);
    assert.deepEqual([saves(world)[0].price_table.tt_shippers, saves(world)[0].price_table.periods.map(period => period.valid_from)], [['HOA SEN 88'], ['2026-10-10']]);
  }, noShip([]));
});

test('đang đổi giá đúng ngày đợt đang dùng, sang đợt khác sửa lỗi rồi xóa đợt đó: quay lại từ bước xem lại thì đợt còn nguyên, màn không hỏng', async () => withPage(async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await openTable(page);
  await pasteInto(page, `${D} .pm-period`, '01/09/2026\t09/10/2026\tDAK LAK\t58tr\t\n');
  await newPrice(page, '10/10/2026');
  await price(page, 0, 'tt').fill('66000000');
  await page.click(NEXT);
  assert.equal(await title(page), 'Sửa đợt 01/09 – 09/10');
  await page.locator(`${D} .price-period-drop`).click();
  await reviewReady(page);
  await page.keyboard.press('Escape');
  assert.deepEqual([await title(page), errors], ['Sửa đợt 01/09 – 09/10', []]);
}, world => { noShip([OPEN])(world); world.priceTable.tt_shippers = ['HOA SEN 88']; }));

test('dán khối: có cột tên thì điền theo tên chứ không theo vị trí; vùng rộng hơn số cột đang hiện thì không dán gì', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await pasteInto(page, `${D} input[data-tier="tt"]`, '1,000,000\t2,000,000');
  assert.equal(await foot(page), 'Chưa dán: vùng chép có 2 cột, từ ô này chỉ còn 1 cột');
  assert.equal(await price(page, 0, 'tt').inputValue(), '81.000.000');
  await price(page, 0, 'tt').fill('80000000');
  await pasteInto(page, `${D} input[data-tier="tt"]`, '01/12/2026\t\tDAK LAK\t1,000,000\t2,000,000');
  assert.deepEqual([await foot(page), await price(page, 0, 'tt').inputValue()], ['Đang đổi giá dở. Bấm Hủy rồi dán lại.', '80000000'], 'dán cả vùng Sheet lúc đang gõ thì giá đang gõ còn nguyên');
  await price(page, 0, 'tt').fill('81000000');
  await dialog.locator('.price-row-add').click();
  await pasteInto(page, `${D} .pm-edit tbody tr:last-child input[data-f="kho"]`, 'LONG AN\t\t53,000,000\t60,000,000\nCAN THO\t\t54,000,000\t61,000,000');
  assert.deepEqual(await names(page), ['DAK LAK', 'DAK LAK', 'GIA LAI', 'LONG AN', 'CAN THO'], 'nơi đi đã có thì không thêm hàng');
  assert.deepEqual([await price(page, 3).inputValue(), await price(page, 3, 'tt').inputValue(), await price(page, 4).inputValue()], ['53.000.000', '60.000.000', '54.000.000']);
  await saveAndWait(page);
  assert.deepEqual(saves(world)[0].price_table.periods.at(-1).rates.slice(-4), [rate('LONG AN', 'khach', 53), rate('LONG AN', 'tt', 60), rate('CAN THO', 'khach', 54), rate('CAN THO', 'tt', 61)]);
}, world => { world.priceTable = uneven; world.clock = NOW; }));

// ---- Dán từng cột (thẻ v401): nơi đi một lượt, giá lượt sau. Giá phải đứng cạnh đúng nơi như khi dán cả hai cột cùng lúc ----
const col = (...cells) => cells.join('\n');
const tr = million => (million === '' ? '' : `${million},000,000`);
const NAMES = 'input[data-f="kho"]', DENS = 'input[data-f="den"]', KHACH = 'input[data-tier="khach"]', TT = 'input[data-tier="tt"]';
const pasteAt = (page, r, field, ...cells) => pasteInto(page, `${D} .pm-edit tbody tr:nth-child(${r + 1}) ${field}`, col(...cells));
// Mỗi hàng của màn gõ: nơi đi (kèm nơi đến), rồi các giá đang hiện, tính bằng triệu.
const grid = page => page.locator(`${D} .pm-edit tbody tr`).evaluateAll(nodes => nodes.map(node => {
  const text = cell => (cell ? cell.querySelector('input')?.value ?? cell.innerText.trim() : '');
  const [kho, den] = [text(node.querySelector('.pk')), text(node.querySelector('.pn'))];
  return [den ? `${kho} → ${den}` : kho, ...[...node.querySelectorAll('input[data-tier]')].map(input => input.value.replace(/\.000\.000$/, ''))];
}));
const byPlace = list => list.map(item => [`${item.location}|${item.destination}|${item.tier}`, item.unit_price_vnd]).sort((a, b) => a[0].localeCompare(b[0]));
const latest = world => saves(world).at(-1).price_table.periods.at(-1).rates;
// Sổ chưa có bảng giá, chuyến đi từ ba nơi nên màn gõ điền sẵn ba nơi, nhiều chuyến đứng trước.
const threePlaces = world => {
  world.clock = NOW;
  world.trips.splice(0, world.trips.length, ...['PHU YEN', 'PHU YEN', 'PHU YEN', 'KON TUM', 'KON TUM', 'GIA LAI'].map((origin, i) => ({ ...missingTrip, id: 21 + i, container: `FAKE${21 + i}`, origin })));
};
const create = async page => {
  await openTable(page);
  await page.click(`${D} .price-new-open`);
  await page.click(`${D} .pm-day`);
  assert.deepEqual(await names(page), ['PHU YEN', 'KON TUM', 'GIA LAI']);
};

test('dán cột nơi đi rồi dán cột giá: khác thứ tự trên màn, có nơi mới, giá vẫn đúng nơi và lưu y như dán cả hai cột cùng lúc', async () => {
  const sent = [];
  for (const together of [true, false]) await withPage(async ({ page, world }) => {
    await create(page);
    if (together) await pasteAt(page, 0, NAMES, 'GIA LAI\t51,000,000', 'LONG AN\t52,000,000', 'PHU YEN\t53,000,000', 'KON TUM\t54,000,000');
    else {
      await pasteAt(page, 0, NAMES, 'GIA LAI', 'LONG AN', 'PHU YEN', 'KON TUM');
      assert.equal(await foot(page), 'Đã dán 4 dòng');
      assert.equal(await page.evaluate(() => document.activeElement.value), 'GIA LAI', 'con trỏ về hàng đầu của khối vừa dán');
      await pasteAt(page, 0, KHACH, tr(51), tr(52), tr(53), tr(54));
      assert.deepEqual(await grid(page), [['GIA LAI', '51'], ['LONG AN', '52'], ['PHU YEN', '53'], ['KON TUM', '54']]);
    }
    await saveAndWait(page);
    sent.push(byPlace(latest(world)));
  }, threePlaces);
  assert.deepEqual(sent[1], sent[0]);
  assert.deepEqual(sent[0], byPlace([rate('GIA LAI', 'khach', 51), rate('LONG AN', 'khach', 52), rate('PHU YEN', 'khach', 53), rate('KON TUM', 'khach', 54)]));
});

test('dán từng cột có dòng trống ở giữa: dòng trống giữ chỗ nên các giá dưới nó không lệch', async () => withPage(async ({ page, world }) => {
  await create(page);
  await pasteAt(page, 0, NAMES, 'KON TUM', '', 'PHU YEN', 'LONG AN');
  await pasteAt(page, 0, KHACH, tr(51), '', tr(53), tr(54));
  assert.deepEqual(await grid(page), [['KON TUM', '51'], ['', ''], ['PHU YEN', '53'], ['LONG AN', '54'], ['GIA LAI', '']], 'nơi máy điền sẵn mà chưa dán thì xuống dưới');
  await saveAndWait(page);
  assert.deepEqual(latest(world), [rate('KON TUM', 'khach', 51), rate('PHU YEN', 'khach', 53), rate('LONG AN', 'khach', 54)]);
}, threePlaces));

test('cột giá chỉ có số ở dòng cuối, các dòng trên trống: số vẫn ở đúng dòng cuối, không nhảy lên nơi đầu', async () => withPage(async ({ page, world }) => {
  await create(page);
  await pasteAt(page, 0, NAMES, 'KON TUM', 'LONG AN', 'PHU YEN');
  await pasteAt(page, 0, KHACH, '', '', tr(53));
  assert.deepEqual(await grid(page), [['KON TUM', ''], ['LONG AN', ''], ['PHU YEN', '53'], ['GIA LAI', '']]);
  await pasteAt(page, 1, KHACH, tr(52), '');
  await page.keyboard.press('Enter');
  assert.deepEqual(await grid(page), [['KON TUM', ''], ['LONG AN', '52'], ['PHU YEN', '53'], ['GIA LAI', '']], 'chép một ô thì chỉ vào ô đang đứng');
  await saveAndWait(page);
  assert.deepEqual(latest(world), [rate('LONG AN', 'khach', 52), rate('PHU YEN', 'khach', 53)]);
}, threePlaces));

test('dán từng cột có một nơi hai lần: mỗi dòng một hàng nên giá dưới nó không lệch, và phải bỏ một hàng mới lưu được', async () => withPage(async ({ page, world }) => {
  await create(page);
  await pasteAt(page, 0, NAMES, 'KON TUM', 'LONG AN', 'KON TUM', 'PHU YEN');
  await pasteAt(page, 0, KHACH, tr(51), tr(52), tr(53), tr(54));
  assert.deepEqual(await grid(page), [['KON TUM', '51'], ['LONG AN', '52'], ['KON TUM', '53'], ['PHU YEN', '54'], ['GIA LAI', '']]);
  assert.equal(await foot(page), 'KON TUM có hai hàng');
  await page.click(NEXT);
  await settled(page);
  assert.equal(world.requests.length, 0, 'hai giá cho một nơi thì không gửi giá nào');
  await place(page, 2).fill('');
  await price(page, 2).fill('');
  await saveAndWait(page);
  assert.deepEqual(latest(world), [rate('KON TUM', 'khach', 51), rate('LONG AN', 'khach', 52), rate('PHU YEN', 'khach', 54)]);
}, threePlaces));

// Bảng đã lưu: đợt cũ và đợt đang dùng, hai loại giá; DAK LAK có hai nơi đến.
const stored = tableOf([
  ['2026-08-01', '2026-09-30', [rate('DAK LAK', 'khach', 31, 'CẢNG A'), rate('DAK LAK', 'khach', 32, 'CẢNG B'), rate('GIA LAI', 'khach', 33), rate('LONG AN', 'khach', 34), rate('LONG AN', 'tt', 44)]],
  ['2026-10-01', null, [rate('DAK LAK', 'khach', 61, 'CẢNG A'), rate('DAK LAK', 'khach', 62, 'CẢNG B'), rate('GIA LAI', 'khach', 63), rate('LONG AN', 'khach', 64), rate('LONG AN', 'tt', 74)]]], ['HOA SEN 88']);
const withStored = world => { world.priceTable = structuredClone(stored); world.clock = NOW; };

test('bảng đã có giá: dán nơi đi, giá khách, giá TT ba lượt từ hàng mới ở cuối; nơi đã có đứng theo thứ tự vừa dán, giá đợt cũ và giá của nơi không dán còn nguyên', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-row-add').click();
  const last = (await rowsOf(page).count()) - 1;
  await pasteAt(page, last, NAMES, 'LONG AN', 'CAN THO', 'GIA LAI');
  assert.deepEqual((await grid(page)).map(([name]) => name), ['DAK LAK → CẢNG A', 'DAK LAK → CẢNG B', 'LONG AN', 'CAN THO', 'GIA LAI']);
  await pasteAt(page, 2, KHACH, tr(81), tr(82), tr(83));
  await pasteAt(page, 2, TT, tr(91), tr(92), tr(93));
  assert.deepEqual(await grid(page), [['DAK LAK → CẢNG A', '61', ''], ['DAK LAK → CẢNG B', '62', ''], ['LONG AN', '81', '91'], ['CAN THO', '82', '92'], ['GIA LAI', '83', '93']]);
  await saveAndWait(page);
  const { periods } = saves(world)[0].price_table;
  assert.deepEqual(periods.map(item => [item.valid_from, item.valid_to]), [['2026-08-01', '2026-09-30'], ['2026-10-01', '2026-11-30'], ['2026-12-01', null]]);
  assert.deepEqual(periods.slice(0, 2).map(item => byPlace(item.rates)), stored.periods.map(item => byPlace(item.rates)), 'đổi thứ tự hàng không dời giá đã lưu sang nơi khác');
  assert.deepEqual(byPlace(periods[2].rates), byPlace([rate('DAK LAK', 'khach', 61, 'CẢNG A'), rate('DAK LAK', 'khach', 62, 'CẢNG B'), rate('LONG AN', 'khach', 81), rate('LONG AN', 'tt', 91),
    rate('CAN THO', 'khach', 82), rate('CAN THO', 'tt', 92), rate('GIA LAI', 'khach', 83), rate('GIA LAI', 'tt', 93)]));
}, withStored));

test('đang hiện Nơi đến mà dán nơi đi không kèm nơi đến: một nơi có nhiều nơi đến thì đòi nơi đến, dán tiếp nơi đến rồi giá thì đúng hàng đã có', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-row-add').click();
  await pasteAt(page, 4, NAMES, 'DAK LAK', 'LONG AN', 'DAK LAK', 'DAK LAK');
  assert.deepEqual((await grid(page)).map(([name]) => name), ['DAK LAK → CẢNG A', 'DAK LAK → CẢNG B', 'GIA LAI', 'DAK LAK', 'LONG AN', 'DAK LAK', 'DAK LAK']);
  assert.match(await foot(page), /^DAK LAK có hai hàng/);
  await pasteAt(page, 3, DENS, 'CẢNG B', '', 'CẢNG C', 'CẢNG A');
  assert.deepEqual((await grid(page)).map(([name]) => name), ['GIA LAI', 'DAK LAK → CẢNG B', 'LONG AN', 'DAK LAK → CẢNG C', 'DAK LAK → CẢNG A']);
  await pasteAt(page, 1, KHACH, tr(81), tr(82), tr(83), tr(84));
  assert.equal(await foot(page), 'Đã dán 4 dòng');
  await saveAndWait(page);
  const { periods } = saves(world)[0].price_table;
  assert.deepEqual(periods.slice(0, 2).map(item => byPlace(item.rates)), stored.periods.map(item => byPlace(item.rates)));
  assert.deepEqual(byPlace(periods[2].rates), byPlace([rate('GIA LAI', 'khach', 63), rate('DAK LAK', 'khach', 81, 'CẢNG B'), rate('LONG AN', 'khach', 82), rate('LONG AN', 'tt', 74),
    rate('DAK LAK', 'khach', 83, 'CẢNG C'), rate('DAK LAK', 'khach', 84, 'CẢNG A')]));
}, withStored));

test('dán cột nơi đến đè lên nơi đã lưu đang mở tên để sửa: thành hàng mới, giá các đợt cũ không sang nơi đến khác', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-tier-tick').check();
  await dialog.locator('.pm-rename', { hasText: 'GIA LAI' }).click();
  await pasteAt(page, 2, DENS, 'CẢNG X', 'CẢNG Y');
  await pasteAt(page, 2, KHACH, tr(81), tr(82), tr(83));
  assert.equal(await foot(page), 'Đã dán 2 dòng, thừa 1 dòng vì các nơi ở dưới không có trong cột nơi đi vừa dán', 'giá thừa không rơi vào nơi đã lưu ở dưới');
  await saveAndWait(page);
  const { periods } = saves(world)[0].price_table;
  assert.deepEqual(periods.slice(0, 2).map(item => byPlace(item.rates)), stored.periods.map(item => byPlace(item.rates)));
  assert.deepEqual(byPlace(periods[2].rates), byPlace([...stored.periods[1].rates, rate('GIA LAI', 'khach', 81, 'CẢNG X'), rate('LONG AN', 'khach', 82, 'CẢNG Y')]));
}, withStored));

test('dán từ hàng thứ hai, giá nhiều hơn nơi đi: giá thừa không rơi vào nơi không có trong cột vừa dán', async () => withPage(async ({ page, world }) => {
  await create(page);
  await pasteAt(page, 1, NAMES, 'GIA LAI', 'LONG AN');
  await pasteAt(page, 1, KHACH, tr(51), tr(52), tr(53));
  assert.deepEqual(await grid(page), [['PHU YEN', ''], ['GIA LAI', '51'], ['LONG AN', '52'], ['KON TUM', '']]);
  assert.equal(await foot(page), 'Đã dán 2 dòng, thừa 1 dòng vì các nơi ở dưới không có trong cột nơi đi vừa dán');
  // Dán thêm một cột nơi đi ngay dưới thì cả bốn nơi là một dải: cột giá bốn dòng điền đủ.
  await pasteAt(page, 3, NAMES, 'KON TUM', 'CAN THO');
  await pasteAt(page, 1, KHACH, tr(61), tr(62), tr(63), tr(64));
  assert.equal(await foot(page), 'Đã dán 4 dòng');
  await saveAndWait(page);
  assert.deepEqual(latest(world), [rate('GIA LAI', 'khach', 61), rate('LONG AN', 'khach', 62), rate('KON TUM', 'khach', 63), rate('CAN THO', 'khach', 64)]);
}, threePlaces));

// Giá thuộc về nơi đứng cạnh nó; dán lại tên chỉ dời hàng.
test('dán lại cột nơi đi: thêm nơi, đổi thứ tự hay sửa tên thì giá nào vẫn ở nơi nấy, dán tên và giá một lượt hay hai lượt cũng vậy', async () => {
  for (const together of [true, false]) await withPage(async ({ page, world }) => {
    await create(page);
    if (together) await pasteAt(page, 0, NAMES, `GIA LAI\t${tr(51)}`, `LONG AN\t${tr(52)}`, `PHU YEN\t${tr(53)}`);
    else { await pasteAt(page, 0, NAMES, 'GIA LAI', 'LONG AN', 'PHU YEN'); await pasteAt(page, 0, KHACH, tr(51), tr(52), tr(53)); }
    await pasteAt(page, 0, NAMES, 'CAN THO', 'GIA LAI', 'LONG AN', 'PHU YEN');
    assert.deepEqual(await grid(page), [['CAN THO', ''], ['GIA LAI', '51'], ['LONG AN', '52'], ['PHU YEN', '53'], ['KON TUM', '']]);
    assert.equal(await foot(page), 'Đã dán 4 dòng');
    await price(page, 2).fill('59000000');
    await pasteAt(page, 0, NAMES, 'PHU YEN', 'CAN THO', 'GIA LAI', 'LONG AN');
    assert.deepEqual(await grid(page), [['PHU YEN', '53'], ['CAN THO', ''], ['GIA LAI', '51'], ['LONG AN', '59'], ['KON TUM', '']]);
    await saveAndWait(page);
    assert.deepEqual(byPlace(latest(world)), byPlace([rate('PHU YEN', 'khach', 53), rate('GIA LAI', 'khach', 51), rate('LONG AN', 'khach', 59)]));
  }, threePlaces);
});

test('sửa một tên sai bằng cách dán lại cột tên: hàng tên sai đã có giá ở lại dưới và chân khung nêu tên, giá không tự sang tên mới', async () => withPage(async ({ page, world }) => {
  await create(page);
  await pasteAt(page, 0, NAMES, 'GIA LAI', 'LOGN AN', 'PHU YEN');
  await pasteAt(page, 0, KHACH, tr(51), tr(52), tr(53));
  await pasteAt(page, 0, NAMES, 'GIA LAI', 'LONG AN', 'PHU YEN');
  assert.deepEqual(await grid(page), [['GIA LAI', '51'], ['LONG AN', ''], ['PHU YEN', '53'], ['LOGN AN', '52'], ['KON TUM', '']]);
  assert.equal(await foot(page), 'Đã dán 3 dòng. Còn LOGN AN ở dưới vì đã có giá');
  await pasteAt(page, 0, KHACH, tr(51), tr(52), tr(53));
  await place(page, 3).fill('');
  await price(page, 3).fill('');
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([rate('GIA LAI', 'khach', 51), rate('LONG AN', 'khach', 52), rate('PHU YEN', 'khach', 53)]));
}, threePlaces));

test('dán cột giá trước rồi mới dán cột nơi đi: giá sang tên mới theo dòng, đúng một lần; giá gõ tay thì ở nơi của nó', async () => withPage(async ({ page, world }) => {
  await create(page);
  await price(page, 2).fill('70000000');
  await pasteAt(page, 0, KHACH, tr(51), tr(52));
  await pasteAt(page, 0, NAMES, 'KON TUM', 'LONG AN');
  assert.deepEqual(await grid(page), [['KON TUM', '51'], ['LONG AN', '52'], ['PHU YEN', ''], ['GIA LAI', '70']]);
  await pasteAt(page, 0, NAMES, 'CAN THO', 'KON TUM', 'LONG AN');
  assert.deepEqual(await grid(page), [['CAN THO', ''], ['KON TUM', '51'], ['LONG AN', '52'], ['PHU YEN', ''], ['GIA LAI', '70']], 'đã có tên rồi thì giá là của nơi');
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([rate('KON TUM', 'khach', 51), rate('LONG AN', 'khach', 52), rate('GIA LAI', 'khach', 70)]));
}, threePlaces));

test('dán giá trước, tên sau, mà một tên đang có giá gõ tay ở hàng khác: thành hai hàng và phải bỏ một, không giá nào mất ngầm', async () => withPage(async ({ page, world }) => {
  await create(page);
  await price(page, 2).fill('70000000');
  await pasteAt(page, 0, KHACH, tr(51), tr(52));
  await pasteAt(page, 0, NAMES, 'GIA LAI', 'LONG AN');
  assert.deepEqual(await grid(page), [['GIA LAI', '51'], ['LONG AN', '52'], ['PHU YEN', ''], ['KON TUM', ''], ['GIA LAI', '70']]);
  await page.click(NEXT);
  await settled(page);
  assert.equal(await foot(page), 'GIA LAI có hai hàng');
  assert.equal(world.requests.length, 0);
}, threePlaces));

test('một nơi có nhiều nơi đến, dán lại riêng cột nơi đi để sửa tên khác: nơi đến và giá của nó còn nguyên', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-row-add').click();
  await pasteAt(page, 4, NAMES, 'CAN THOO\tCẢNG A', 'DAK LAK\tCẢNG C');
  await pasteAt(page, 4, NAMES, 'CAN THO', 'DAK LAK');   // chưa có giá: tên sai mất như Excel, nơi đến của dòng đó còn
  assert.deepEqual((await grid(page)).slice(4).map(row => row.slice(0, 2)), [['CAN THO → CẢNG A', ''], ['DAK LAK → CẢNG C', '']]);
  await pasteAt(page, 4, KHACH, tr(81), tr(82));
  await pasteAt(page, 4, NAMES, 'VINH LONG', 'DAK LAK');
  assert.deepEqual((await grid(page)).slice(4).map(row => row.slice(0, 2)), [['VINH LONG → CẢNG A', ''], ['DAK LAK → CẢNG C', '82'], ['CAN THO → CẢNG A', '81']]);
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([...stored.periods[1].rates, rate('CAN THO', 'khach', 81, 'CẢNG A'), rate('DAK LAK', 'khach', 82, 'CẢNG C')]));
}, withStored));

test('danh sách có nơi đến, dán lại cột nơi đi dài hơn một dòng: cả hàng dời theo tên, kể cả nơi có hai nơi đến', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-row-add').click();
  await pasteAt(page, 4, NAMES, 'CAN THO\tCẢNG A', 'CAN THO\tCẢNG B', 'VINH LONG\tCẢNG C');
  await pasteAt(page, 4, KHACH, tr(81), tr(82), tr(83));
  await pasteAt(page, 4, NAMES, 'TRA VINH', 'CAN THO', 'CAN THO', 'VINH LONG');
  assert.deepEqual((await grid(page)).slice(4).map(row => row.slice(0, 2)), [['TRA VINH', ''], ['CAN THO → CẢNG A', '81'], ['CAN THO → CẢNG B', '82'], ['VINH LONG → CẢNG C', '83']]);
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([...stored.periods[1].rates, rate('CAN THO', 'khach', 81, 'CẢNG A'), rate('CAN THO', 'khach', 82, 'CẢNG B'), rate('VINH LONG', 'khach', 83, 'CẢNG C')]));
}, withStored));

test('dán nơi đến kèm giá, rồi dán lại cột nơi đến theo thứ tự khác: giá đi theo cặp nơi đi, nơi đến', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-row-add').click();
  await pasteAt(page, 4, NAMES, 'CAN THO', 'CAN THO');
  await pasteAt(page, 4, DENS, `CẢNG A\t${tr(81)}`, `CẢNG B\t${tr(82)}`);
  await pasteAt(page, 4, DENS, 'CẢNG B', 'CẢNG A');
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([...stored.periods[1].rates, rate('CAN THO', 'khach', 81, 'CẢNG A'), rate('CAN THO', 'khach', 82, 'CẢNG B')]));
}, withStored));

test('nơi đã lưu: dán cột giá, gõ đè một giá, rồi dán tên khác lên: không dán gì; dán đủ các cột thì giá gõ tay ở lại nơi của nó và được nêu tên, giá chỉ dán thì trả lại giá đã lưu', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-tier-tick').check();
  await pasteAt(page, 2, KHACH, tr(81), tr(82));
  await price(page, 2).fill('90000000');
  await dialog.locator('.pm-rename', { hasText: 'GIA LAI' }).click();
  await pasteAt(page, 2, NAMES, 'CAN THO', 'VINH LONG');
  assert.equal(await foot(page), UNSURE('các cột nơi đi, nơi đến, giá khách'));
  await pasteAt(page, 2, NAMES, 'CAN THO\t\t', `VINH LONG\t\t${tr(82)}`);
  assert.deepEqual((await grid(page)).slice(2).map(row => row.slice(0, 2)), [['CAN THO', ''], ['VINH LONG', '82'], ['GIA LAI', '90'], ['LONG AN', '64']]);
  assert.equal(await foot(page), 'Đã dán 2 dòng. Còn GIA LAI ở dưới vì đã có giá');
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([...stored.periods[1].rates.filter(item => item.location !== 'GIA LAI'), rate('GIA LAI', 'khach', 90), rate('VINH LONG', 'khach', 82)]));
}, withStored));

test('hàng chưa có tên: giá dán hay gõ sang tên dán lên dòng đó; gõ tên cho hàng rồi thì giá là của tên đó', async () => withPage(async ({ page, world }) => {
  await create(page);
  await page.click(`${D} .price-row-add`);
  await page.click(`${D} .price-row-add`);
  await pasteAt(page, 3, KHACH, tr(51), tr(52));
  await price(page, 4).fill('59000000');
  await pasteAt(page, 3, NAMES, 'LONG AN', 'CAN THO');
  assert.deepEqual((await grid(page)).slice(3), [['LONG AN', '51'], ['CAN THO', '59']]);
  await page.click(`${D} .price-row-add`);
  await price(page, 5).fill('30000000');
  await place(page, 5).fill('VINH LONG');
  await pasteAt(page, 5, NAMES, 'TRA VINH', 'BEN TRE');
  assert.deepEqual((await grid(page)).slice(5), [['TRA VINH', ''], ['BEN TRE', ''], ['VINH LONG', '30']]);
  assert.equal(await foot(page), 'Đã dán 2 dòng. Còn VINH LONG ở dưới vì đã có giá');
  // Nơi máy điền sẵn cũng vậy: dán cột giá xong mà gõ tên khác vào hàng thì giá là của tên vừa gõ.
  await pasteAt(page, 0, KHACH, tr(41), tr(42));
  await place(page, 0).fill('TAY NINH');
  await pasteAt(page, 0, NAMES, 'HA TIEN', 'SOC TRANG');
  assert.deepEqual((await grid(page)).slice(0, 5), [['HA TIEN', ''], ['SOC TRANG', '42'], ['TAY NINH', '41'], ['KON TUM', ''], ['GIA LAI', '']]);
  assert.equal(await foot(page), 'Đã dán 2 dòng. Còn TAY NINH ở dưới vì đã có giá', 'tên người gõ thì được nêu');
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([rate('LONG AN', 'khach', 51), rate('CAN THO', 'khach', 59), rate('VINH LONG', 'khach', 30), rate('TAY NINH', 'khach', 41), rate('SOC TRANG', 'khach', 42)]));
}, threePlaces));

test('giá ở hàng chưa có tên, rồi dán tên một nơi đã lưu: giá mới vào đúng nơi đó, một hàng, giá đợt cũ còn nguyên', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-row-add').click();
  await dialog.locator('.price-row-add').click();
  await pasteAt(page, 4, KHACH, tr(81), tr(82));
  await pasteAt(page, 4, NAMES, 'GIA LAI', 'CAN THO');
  assert.deepEqual((await grid(page)).map(row => row.slice(0, 2)), [['DAK LAK → CẢNG A', '61'], ['DAK LAK → CẢNG B', '62'], ['LONG AN', '64'], ['GIA LAI', '81'], ['CAN THO', '82']]);
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([...stored.periods[1].rates.filter(item => item.location !== 'GIA LAI'), rate('GIA LAI', 'khach', 81), rate('CAN THO', 'khach', 82)]));
  assert.deepEqual(byPlace(saves(world).at(-1).price_table.periods[0].rates), byPlace(stored.periods[0].rates));
}, withStored));

test('gõ đổi tên một hàng máy điền sẵn rồi mới dán cột giá: hàng đó là của người gõ, dán lại tên thì giá ở nơi vừa gõ', async () => withPage(async ({ page }) => {
  await create(page);
  await place(page, 0).fill('TAY NINH');
  await pasteAt(page, 0, KHACH, tr(51), '', '');
  await pasteAt(page, 0, NAMES, 'CAN THO', 'TAY NINH');
  assert.deepEqual((await grid(page)).slice(0, 2), [['CAN THO', ''], ['TAY NINH', '51']]);
}, threePlaces));

test('gõ đổi tên một nơi đã lưu rồi mới dán cột giá: giá ở lại tên vừa gõ khi dán danh sách tên dài hơn', async () => withPage(async ({ page }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-tier-tick').check();
  await dialog.locator('.pm-rename', { hasText: 'GIA LAI' }).click();
  await place(page, 2).fill('CAN THO');
  await pasteAt(page, 2, KHACH, tr(81), '', '');
  await pasteAt(page, 2, NAMES, 'VINH LONG', 'CAN THO');
  assert.deepEqual((await grid(page)).slice(2).map(row => row.slice(0, 2)), [['VINH LONG', ''], ['CAN THO', '81'], ['LONG AN', '64']]);
}, withStored));

// Giá dán riêng lên nơi đã lưu, rồi dán tên mà nơi đó nằm ở dòng khác: không biết giá là của tên đang thấy hay của tên sắp dán, nên không dán gì.
const UNSURE = cols => `Chưa dán: không rõ giá vừa dán là của nơi nào. Chép đủ ${cols}, dán cùng một lần`;
const threeSaved = (den = '') => world => {
  world.clock = NOW;
  world.trips = [];
  world.priceTable = { tt_shippers: ['XE KHÁCH'], locations: ['K1', 'K2', 'K3'].map(name => ({ name, aliases: [] })),
    periods: [{ valid_from: '2026-10-01', valid_to: null, rates: ['K1', 'K2', 'K3'].flatMap((name, i) => [rate(name, 'khach', 100 + 10 * i, den), rate(name, 'tt', 200 + 10 * i, den)]) }] };
};
const openSaved = async page => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  if (!await dialog.locator('.price-tier-tick').isChecked()) await dialog.locator('.price-tier-tick').check();
  await dialog.locator('.pm-rename', { hasText: 'K1' }).click();
  return dialog;
};
test('dán riêng cột giá lên nơi đã lưu rồi dán tên đẩy các nơi đó sang dòng khác: không dán gì, lưới còn nguyên, nói cách làm; dán cả tên và giá một lần thì đúng', async () => {
  for (const [prices, names] of [[[1, 2, 3], ['X', 'K1', 'K2', 'K3']], [[1, 2, 3, 4], ['X', 'K1', 'K2', 'K3']], [[1, 2, 3], ['X', 'K1']], [[1, 2, 3], ['K2', 'K1', 'K3']], [[1, 2, 3], ['X\t', 'K1\t', 'K2\t', 'K3\t']]]) await withPage(async ({ page, world }) => {
    await openSaved(page);
    await pasteAt(page, 0, KHACH, ...prices.map(tr));
    const before = await grid(page);
    assert.deepEqual(before.map(row => row[1]), ['1', '2', '3']);
    for (let again = 0; again < 2; again += 1) {   // từ chối rồi dán lại y vậy thì vẫn từ chối
      await pasteAt(page, 0, NAMES, ...names);
      assert.equal(await foot(page), UNSURE('các cột nơi đi, giá khách'));
      assert.deepEqual(await grid(page), before);
    }
    await pasteAt(page, 0, NAMES, ...['X', 'K1', 'K2', 'K3'].map((name, i) => `${name}\t${tr(i + 1)}`));
    assert.deepEqual(await grid(page), [['X', '1', ''], ['K1', '2', '200'], ['K2', '3', '210'], ['K3', '4', '220']]);
    await saveAndWait(page);
    assert.deepEqual(byPlace(latest(world)), byPlace([rate('X', 'khach', 1), ...['K1', 'K2', 'K3'].flatMap((name, i) => [rate(name, 'khach', i + 2), rate(name, 'tt', 200 + 10 * i)])]));
  }, threeSaved());
});

test('giá vừa dán ở ngoài khối tên cũng tính; nơi đã lưu đứng yên dòng cũ thì dán như thường', async () => withPage(async ({ page }) => {
  const dialog = await openSaved(page);
  await pasteAt(page, 1, KHACH, tr(2), tr(3));
  await dialog.locator('.price-row-add').click();
  await pasteAt(page, 3, NAMES, 'X', 'K3');   // K3 vừa có giá dán riêng, đang ở dòng trên khối tên
  assert.equal(await foot(page), UNSURE('các cột nơi đi, giá khách'));
  assert.deepEqual((await grid(page)).map(row => row.slice(0, 2)), [['K1', '100'], ['K2', '2'], ['K3', '3'], ['', '']]);
  await pasteAt(page, 0, NAMES, 'K1', 'K2', 'K3', 'X');
  assert.deepEqual((await grid(page)).map(row => row.slice(0, 2)), [['K1', '100'], ['K2', '2'], ['K3', '3'], ['X', '']]);
  assert.equal(await foot(page), 'Đã dán 4 dòng');
}, threeSaved()));

test('dán riêng cả hai cột giá, rồi dán tên kèm cột giá trống: vẫn là không rõ, câu báo nêu tới giá TT', async () => withPage(async ({ page }) => {
  await openSaved(page);
  await pasteAt(page, 0, KHACH, ...[1, 2, 3].map(n => `${tr(n)}\t${tr(n + 90)}`));
  const before = await grid(page);
  await pasteAt(page, 0, NAMES, 'X\t', 'K1\t', 'K2\t', 'K3\t');
  assert.equal(await foot(page), UNSURE('các cột nơi đi, giá khách, giá TT'));
  assert.deepEqual(await grid(page), before);
}, threeSaved()));

test('giá dán riêng lên nơi đã lưu: tên mới hẳn dán lên cũng không nhận giá đó; dán lại đúng tên cũ thì giá là của nơi đó, từ đấy đổi thứ tự được', async () => {
  await withPage(async ({ page }) => {
    await openSaved(page);
    await pasteAt(page, 0, KHACH, tr(1), tr(2), tr(3));
    const before = await grid(page);
    for (const names of [['N1', 'N2', 'N3'], ['N1', 'K2', 'N3'], ['K2', 'K1', 'K3']]) {
      await pasteAt(page, 0, NAMES, ...names);
      assert.equal(await foot(page), UNSURE('các cột nơi đi, giá khách'));
      assert.deepEqual(await grid(page), before);
    }
    await pasteAt(page, 0, NAMES, 'K1', 'K2', 'K3');
    await pasteAt(page, 0, NAMES, 'K2', 'K1', 'X');
    assert.deepEqual((await grid(page)).map(row => row.slice(0, 2)), [['K2', '2'], ['K1', '1'], ['X', ''], ['K3', '3']]);
    assert.equal(await foot(page), 'Đã dán 3 dòng. Còn K3 ở dưới vì đã có giá');
  }, threeSaved());
  await withPage(async ({ page }) => {
    await openSaved(page);
    await pasteAt(page, 0, KHACH, tr(1), tr(2));
    await pasteAt(page, 0, NAMES, 'X', 'K1', 'K2');
    for (const [r, value] of [[0, '7000000'], [1, '8000000']]) await price(page, r).fill(value);
    await pasteAt(page, 0, NAMES, 'X', 'K1', 'K2');
    assert.deepEqual((await grid(page)).map(row => row.slice(0, 2)), [['X', ''], ['K1', '7'], ['K2', '8'], ['K3', '120']]);
  }, threeSaved());
});

// Dán tên, giá, rồi mới dán cột nơi đến; một nơi có vài nơi đến, có dòng để trống nơi đến.
test('dán cột nơi đến sau cùng: giá ở lại đúng dòng, kể cả khi nơi đó có dòng không ghi nơi đến; dán lại tên kèm nơi đến lên chính các dòng đó cũng vậy', async () => {
  for (const together of [false, true]) for (const prices of [[tr(1), '', tr(3)], [tr(1), tr(2), tr(3)]]) await withPage(async ({ page, world }) => {
    const dialog = await openTable(page);
    await newPrice(page, '01/12/2026');
    await dialog.locator('.price-row-add').click();
    await pasteAt(page, 4, NAMES, 'CAN THO', 'CAN THO', 'VINH LONG');
    await pasteAt(page, 4, KHACH, ...prices);
    if (together) await pasteAt(page, 4, NAMES, 'CAN THO\tCẢNG A', 'CAN THO\t', 'VINH LONG\tCẢNG B');
    else await pasteAt(page, 4, DENS, 'CẢNG A', '', 'CẢNG B');
    assert.deepEqual((await grid(page)).slice(4).map(row => row.slice(0, 2)), [['CAN THO → CẢNG A', '1'], ['CAN THO', prices[1] && '2'], ['VINH LONG → CẢNG B', '3']]);
    await saveAndWait(page);
    assert.deepEqual(byPlace(latest(world)), byPlace([...stored.periods[1].rates, rate('CAN THO', 'khach', 1, 'CẢNG A'), ...prices[1] ? [rate('CAN THO', 'khach', 2)] : [], rate('VINH LONG', 'khach', 3, 'CẢNG B')]));
  }, withStored);
});

test('dán cột nơi đến sau cùng mà cặp nơi đi, nơi đến đã lưu từ trước: giá mới vào đúng cặp đó, một hàng, giá đợt cũ còn nguyên', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-row-add').click();
  await pasteAt(page, 4, NAMES, 'DAK LAK', 'DAK LAK', 'DAK LAK');
  await pasteAt(page, 4, KHACH, tr(1), '', tr(3));
  await pasteAt(page, 4, DENS, 'CẢNG B', 'CẢNG A', 'CẢNG C');
  assert.deepEqual((await grid(page)).map(row => row.slice(0, 2)), [['GIA LAI', '63'], ['LONG AN', '64'], ['DAK LAK → CẢNG B', '1'], ['DAK LAK → CẢNG A', '61'], ['DAK LAK → CẢNG C', '3']]);
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([...stored.periods[1].rates.filter(item => item.destination !== 'CẢNG B'), rate('DAK LAK', 'khach', 1, 'CẢNG B'), rate('DAK LAK', 'khach', 3, 'CẢNG C')]));
  assert.deepEqual(byPlace(saves(world).at(-1).price_table.periods[0].rates), byPlace(stored.periods[0].rates));
}, withStored));

test('bảng đang có lỗi khác mà cột tên bị từ chối: chân khung nói chưa dán trước; bấm Tiếp tục thì nói lỗi còn lại', async () => withPage(async ({ page, world }) => {
  const dialog = await openSaved(page);
  await pasteAt(page, 0, KHACH, tr(1), tr(2), tr(3));
  await dialog.locator('.price-row-add').click();
  await place(page, 3).fill('K3');
  assert.equal(await foot(page), 'K3 có hai hàng');
  await pasteAt(page, 0, NAMES, 'X', 'K1');
  assert.equal(await foot(page), UNSURE('các cột nơi đi, giá khách'));
  await page.click(NEXT);
  await settled(page);
  assert.equal(await foot(page), 'K3 có hai hàng');
  await pasteAt(page, 0, KHACH, `${tr(1)}\t${tr(2)}\t${tr(3)}`);   // vùng chép quá rộng cũng là chưa dán
  assert.equal(await foot(page), 'Chưa dán: vùng chép có 3 cột, từ ô này chỉ còn 2 cột');
  await place(page, 3).fill('K4');
  assert.doesNotMatch(await foot(page), /Chưa dán|hai hàng/);
  assert.equal(world.requests.length, 0);
}, threeSaved()));

// Nơi đã lưu K = 100 (có hay không có nơi đến), Q = 110; người dùng dán tên, giá, nơi đến mỗi lần một cột từ hàng mới ở cuối.
const twoSaved = (den = '') => world => { world.priceTable = tableOf([['2026-10-01', null, [rate('K', 'khach', 100, den), rate('Q', 'khach', 110)]]]); world.clock = NOW; };
const withColumns = (den, run) => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-row-add').click();
  if (!await dialog.locator(DENS).count()) await dialog.locator('.pm-den-add').click();
  const shown = async () => (await grid(page)).filter(([name]) => name !== 'Q').map(([name, khach]) => `${name} = ${khach}`);
  await run({ page, dialog, world, shown, top: async name => (await grid(page)).findIndex(([place]) => place === name) });
}, twoSaved(den));
const DEN3 = 'các cột nơi đi, nơi đến, giá khách';

test('nơi đã lưu nhận giá dán riêng rồi mới dán nơi đến khác: không dán gì; dán đủ ba cột thì nơi đã lưu về giá cũ', async () => {
  for (const step of [['den', 'CẢNG A', 'CẢNG B'], ['kho', 'M\tCẢNG A', 'K\tCẢNG B'], ['kho', 'M', 'Z']]) await withColumns('', async ({ page, world, shown, top }) => {
    await pasteAt(page, 2, NAMES, 'M', 'K');
    const at = await top('M');
    await pasteAt(page, at, KHACH, tr(1), tr(2));
    await pasteAt(page, at, step[0] === 'den' ? DENS : NAMES, ...step.slice(1));
    assert.equal(await foot(page), UNSURE(DEN3));
    assert.deepEqual(await shown(), ['M = 1', 'K = 2']);
    await pasteAt(page, at, NAMES, `M\tCẢNG A\t${tr(1)}`, `K\tCẢNG B\t${tr(2)}`);
    assert.deepEqual(await shown(), ['M → CẢNG A = 1', 'K → CẢNG B = 2', 'K = 100']);
    await saveAndWait(page);
    assert.deepEqual(byPlace(latest(world)), byPlace([rate('K', 'khach', 100), rate('Q', 'khach', 110), rate('M', 'khach', 1, 'CẢNG A'), rate('K', 'khach', 2, 'CẢNG B')]));
  });
});

test('mở cột Nơi đến sau khi đã dán tên và giá: giá dán ở nơi đã lưu lại thành chưa rõ, giá gõ tay thì vẫn là của nơi đó', async () => {
  for (const steps of [
    [[NAMES, 'M', 'K'], [KHACH, tr(1), tr(2)]], [[KHACH, tr(1), tr(2)], [NAMES, 'M', 'K']], [[NAMES, 'M', 'K'], [KHACH, tr(1), tr(2)], [NAMES, 'M', 'K']],
    [[NAMES, `M\t${tr(1)}`, `K\t${tr(2)}`]], [[NAMES, 'M', 'K'], ['gõ', '9000000'], [NAMES, `M\t${tr(1)}`, `K\t${tr(2)}`]]]) await withPage(async ({ page, world }) => {
    const dialog = await openTable(page), top = async name => (await grid(page)).findIndex(([place]) => place === name);
    await newPrice(page, '01/12/2026');
    for (let i = 0; i < 2; i += 1) await dialog.locator('.price-row-add').click();
    let at = 2;
    for (const [field, ...cells] of steps) {
      if (field === 'gõ') await price(page, at + 1).fill(cells[0]); else await pasteAt(page, at, field, ...cells);
      if (field === NAMES) at = await top('M');
    }
    await dialog.locator('.pm-den-add').click();
    const before = await grid(page);
    for (const [field, ...cells] of [[DENS, 'CẢNG A', 'CẢNG B'], [NAMES, 'M\tCẢNG A', 'K\tCẢNG B']]) {
      await pasteAt(page, at, field, ...cells);
      assert.equal(await foot(page), UNSURE(DEN3));
      assert.deepEqual(await grid(page), before);
    }
    await pasteAt(page, at, NAMES, `M\tCẢNG A\t${tr(1)}`, `K\tCẢNG B\t${tr(2)}`);
    assert.deepEqual((await grid(page)).filter(([name]) => name && name !== 'Q').map(row => row.slice(0, 2)), [['M → CẢNG A', '1'], ['K → CẢNG B', '2'], ['K', '100']]);
    await saveAndWait(page);
    assert.deepEqual(byPlace(latest(world)), byPlace([rate('K', 'khach', 100), rate('Q', 'khach', 110), rate('M', 'khach', 1, 'CẢNG A'), rate('K', 'khach', 2, 'CẢNG B')]));
  }, twoSaved());
  for (const byHand of ['giá', 'tên']) await withPage(async ({ page }) => {
    const dialog = await openTable(page);
    await newPrice(page, '01/12/2026');
    await dialog.locator('.price-row-add').click();
    if (byHand === 'tên') { await dialog.locator('.pm-rename', { hasText: 'K' }).click(); await place(page, 0).fill('K9'); }
    await pasteAt(page, 0, KHACH, tr(7), tr(8));
    if (byHand === 'giá') await price(page, 0).fill('5000000');
    await dialog.locator('.pm-den-add').click();
    if (byHand === 'giá') await dialog.locator('.pm-rename', { hasText: 'K' }).click();
    await pasteAt(page, 0, NAMES, 'M\tCẢNG A');
    const [name, khach] = byHand === 'giá' ? ['K', '5'] : ['K9', '7'];
    assert.equal(await foot(page), `Đã dán 1 dòng. Còn ${name} ở dưới vì đã có giá`);
    assert.equal((await grid(page)).find(([place]) => place === name)[1], khach);
  }, twoSaved());
  await withPage(async ({ page }) => {   // nơi người tự thêm: giá đã rõ là của nơi đó, mở cột Nơi đến không đổi
    const dialog = await openTable(page);
    await newPrice(page, '01/12/2026');
    await dialog.locator('.price-row-add').click();
    await pasteAt(page, 2, NAMES, 'M', 'N');
    await pasteAt(page, 2, KHACH, tr(1), tr(2));
    await dialog.locator('.pm-den-add').click();
    await pasteAt(page, 2, NAMES, 'X', 'M', 'N');
    assert.deepEqual((await grid(page)).slice(2, 5).map(row => row.slice(0, 2)), [['X', ''], ['M', '1'], ['N', '2']]);
  }, twoSaved());
});

test('hàng người đã đặt tên, có giá, rồi mới điền nơi đến: giá là của nơi đó, dán tên khác lên thì nó xuống dưới cùng giá', async () => withColumns('', async ({ page, shown }) => {
  await pasteAt(page, 2, NAMES, 'M', 'N');
  await pasteAt(page, 2, KHACH, tr(1), tr(2));
  await pasteAt(page, 2, DENS, 'CẢNG A', 'CẢNG B');
  await pasteAt(page, 2, NAMES, 'Z\tCẢNG C', 'N\tCẢNG B');
  assert.deepEqual(await shown(), ['K = 100', 'Z → CẢNG C = ', 'N → CẢNG B = 2', 'M → CẢNG A = 1']);
  assert.equal(await foot(page), 'Đã dán 2 dòng. Còn M → CẢNG A ở dưới vì đã có giá');
}));

test('giá gõ tay ở nơi đã lưu rồi dán nơi đến khác: giá ở lại nơi đó, chân khung nêu tên', async () => withColumns('', async ({ page, shown, top }) => {
  await pasteAt(page, 2, NAMES, 'M', 'K');
  const at = await top('M');
  await price(page, at + 1).fill('5000000');
  await pasteAt(page, at, DENS, 'CẢNG A', 'CẢNG B');
  assert.deepEqual(await shown(), ['M → CẢNG A = ', 'K → CẢNG B = ', 'K = 5']);
  assert.equal(await foot(page), 'Đã dán 2 dòng. Còn K ở dưới vì đã có giá');
}));

test('bảng đang có lỗi khác mà còn nơi giữ giá ở dưới: chân khung nêu nơi đó trước; bấm Tiếp tục thì nói lỗi còn lại', async () => withColumns('', async ({ page, dialog, shown, top }) => {
  await pasteAt(page, 2, NAMES, 'M', 'K');
  const at = await top('M');
  await price(page, at + 1).fill('5000000');
  await dialog.locator('.price-row-add').click();
  await place(page, at + 2).fill('Q');
  assert.equal(await foot(page), 'Q có hai hàng');
  await pasteAt(page, at, DENS, 'CẢNG A', 'CẢNG B');
  assert.equal(await foot(page), 'Đã dán 2 dòng. Còn K ở dưới vì đã có giá');
  assert.ok((await shown()).includes('K = 5'));
  await page.click(NEXT);
  await settled(page);
  assert.equal(await foot(page), 'Q có hai hàng');
}));

test('danh sách có K không ghi nơi đến mà đã lưu K → CẢNG E: ô nơi đến trống cuối cột vẫn tính, giá không vào K → CẢNG E', async () => {
  await withColumns('CẢNG E', async ({ page, world, shown, top }) => {
    await pasteAt(page, 2, NAMES, 'M', 'K');
    const at = await top('M');
    await pasteAt(page, at, DENS, 'CẢNG A', '');
    await pasteAt(page, at, KHACH, tr(1), tr(2));
    assert.deepEqual(await shown(), ['M → CẢNG A = 1', 'K = 2', 'K → CẢNG E = 100']);
    await saveAndWait(page);
    assert.deepEqual(byPlace(latest(world)), byPlace([rate('K', 'khach', 100, 'CẢNG E'), rate('Q', 'khach', 110), rate('M', 'khach', 1, 'CẢNG A'), rate('K', 'khach', 2)]));
  });
  await withColumns('CẢNG E', async ({ page, shown, top }) => {
    await pasteAt(page, 2, NAMES, 'M', 'K');
    const at = await top('M');
    for (const dens of [['CẢNG A', ''], ['', '']]) {
      await pasteAt(page, at, KHACH, tr(1), tr(2));
      assert.equal(await foot(page), 'Đã dán 2 dòng');
      await pasteAt(page, at, DENS, ...dens);
      assert.equal(await foot(page), UNSURE(DEN3));
      assert.deepEqual(await shown(), ['M = 1', 'K → CẢNG E = 2']);
    }
  });
  await withColumns('', async ({ page, shown, top }) => {
    await pasteAt(page, 2, NAMES, 'M\tCẢNG A', 'N\tCẢNG B');
    const at = await top('M → CẢNG A');
    await pasteInto(page, `${D} .pm-edit tbody tr:nth-child(${at + 1}) ${DENS}`, 'CẢNG C\r\n');   // Excel chép đúng một ô: trình duyệt tự dán, hàng dưới còn nguyên
    assert.equal((await shown())[2], 'N → CẢNG B = ');
    await pasteAt(page, at, DENS, 'CẢNG C', '', '', '', '');   // ô trống ngoài các hàng của người dùng là chép dư
    assert.deepEqual(await shown(), ['K = 100', 'M → CẢNG C = ', 'N = ']);
  });
});

test('dán giá, nơi đến, rồi tên sau cùng: tên đứng cạnh nơi đến của dòng nó, kể cả trên nơi máy điền sẵn', async () => {
  await withColumns('CẢNG E', async ({ page, dialog, shown }) => {
    await dialog.locator('.price-row-add').click();
    await pasteAt(page, 2, KHACH, tr(1), tr(2));
    await pasteAt(page, 2, DENS, 'CẢNG A', 'CẢNG F');
    await pasteAt(page, 2, NAMES, 'M', 'K');
    assert.deepEqual(await shown(), ['K → CẢNG E = 100', 'M → CẢNG A = 1', 'K → CẢNG F = 2']);
  });
  await withPage(async ({ page }) => {
    await create(page);
    await page.click(`${D} .price-row-add`);
    await page.click(`${D} .pm-den-add`);
    await pasteAt(page, 0, KHACH, tr(1), tr(2));
    await pasteAt(page, 0, DENS, 'CẢNG A', 'CẢNG B');
    await pasteAt(page, 0, NAMES, 'M', 'N');
    assert.deepEqual((await grid(page)).slice(0, 2), [['M → CẢNG A', '1'], ['N → CẢNG B', '2']]);
    assert.equal(await foot(page), 'Đã dán 2 dòng');
    await pasteAt(page, 0, NAMES, 'X', 'M', 'N');   // tên đã rõ rồi thì dán tên lần nữa, giá ở lại nơi của nó
    assert.deepEqual((await grid(page)).slice(0, 5).map(row => row[1]).filter(Boolean), ['1', '2']);
    assert.equal((await grid(page)).find(([, khach]) => khach === '1')[0], 'M → CẢNG A');
  }, threePlaces);
  await withPage(async ({ page }) => {   // nơi đến trước, rồi giá, rồi tên
    await create(page);
    await page.click(`${D} .price-row-add`);
    await page.click(`${D} .pm-den-add`);
    await pasteAt(page, 0, DENS, 'CẢNG A', 'CẢNG B');
    await pasteAt(page, 0, KHACH, tr(1), tr(2));
    await pasteAt(page, 0, NAMES, 'M', 'N');
    assert.deepEqual((await grid(page)).slice(0, 2), [['M → CẢNG A', '1'], ['N → CẢNG B', '2']]);
  }, threePlaces);
  await withPage(async ({ page }) => {   // giá, rồi tên khi cột Nơi đến đang hiện: giá theo tên một lần, từ đó là của nơi ấy
    await create(page);
    await page.click(`${D} .price-row-add`);
    await page.click(`${D} .pm-den-add`);
    await pasteAt(page, 0, KHACH, tr(1), tr(2));
    await pasteAt(page, 0, NAMES, 'M', 'N');
    await pasteAt(page, 0, NAMES, 'X', 'M', 'N');
    assert.deepEqual((await grid(page)).slice(0, 3), [['X', ''], ['M', '1'], ['N', '2']]);
  }, threePlaces);
});

test('cột Nơi đến đang hiện: dán đúng nơi đi và nơi đến lên dòng đó thì giá đã rõ, đổi thứ tự được; chỉ dán nơi đi thì chưa rõ', async () => withColumns('CẢNG E', async ({ page, shown, top }) => {
  await pasteAt(page, 2, NAMES, 'M', 'K');
  const at = await top('M');
  await pasteAt(page, at, KHACH, tr(1), tr(2));
  await pasteAt(page, at, NAMES, 'M', 'K');
  await pasteAt(page, at, NAMES, 'K', 'M');
  assert.equal(await foot(page), UNSURE(DEN3));
  await pasteAt(page, at, NAMES, 'M\t', 'K\tCẢNG E');
  await pasteAt(page, at, NAMES, 'K', 'M');
  assert.deepEqual(await shown(), ['K → CẢNG E = 2', 'M = 1']);
}));

test('dán nơi đến kèm giá, chép dư ô trống xuống hàng có giá bên dưới: hàng đó còn nguyên', async () => withColumns('', async ({ page, shown }) => {
  await pasteAt(page, 2, NAMES, 'M\tCẢNG A', 'N\tCẢNG B');
  await pasteAt(page, 2, KHACH, tr(1), tr(2));
  await pasteAt(page, 2, DENS, `CẢNG A\t${tr(5)}`, '\t', '\t');
  assert.deepEqual(await shown(), ['K = 100', 'M → CẢNG A = 5', 'N → CẢNG B = 2']);
}));

test('giá ở hàng chưa có tên mà tên dán lên là nơi đã lưu: vẫn chưa rõ cho tới khi dán nơi đến', async () => withColumns('', async ({ page, dialog, shown, top }) => {
  await dialog.locator('.price-row-add').click();
  await pasteAt(page, 2, KHACH, tr(1), tr(2));
  await pasteAt(page, 2, NAMES, 'M', 'K');
  assert.deepEqual(await shown(), ['M = 1', 'K = 2']);
  const at = await top('M');
  await pasteAt(page, at, DENS, 'CẢNG A', 'CẢNG B');
  assert.equal(await foot(page), UNSURE(DEN3));
  await pasteAt(page, at, NAMES, `M\tCẢNG A\t${tr(1)}`, `K\tCẢNG B\t${tr(2)}`);
  assert.deepEqual(await shown(), ['M → CẢNG A = 1', 'K → CẢNG B = 2', 'K = 100']);
}));

test('có nơi đến, và giá TT: cũng không dán khi không rõ giá của nơi nào, câu báo nêu đủ các cột phải chép', async () => withPage(async ({ page }) => {
  await openSaved(page);
  await pasteAt(page, 0, TT, tr(91), tr(92), tr(93));
  const before = await grid(page);
  assert.deepEqual(before, [['K1 → CẢNG A', '100', '91'], ['K2 → CẢNG A', '110', '92'], ['K3 → CẢNG A', '120', '93']]);
  await pasteAt(page, 0, NAMES, 'X', 'K1', 'K2', 'K3');
  assert.equal(await foot(page), UNSURE('các cột nơi đi, nơi đến, giá khách, giá TT'));
  await pasteAt(page, 0, NAMES, 'X\tCẢNG A', 'K1\tCẢNG A', 'K2\tCẢNG A', 'K3\tCẢNG A');
  assert.equal(await foot(page), UNSURE('các cột nơi đi, nơi đến, giá khách, giá TT'));
  await pasteAt(page, 0, NAMES, ...['X', 'K1', 'K2', 'K3'].map((name, i) => `${name}\tCẢNG A\t${tr(i + 1)}`));   // có giá khách mà giá TT vẫn chưa rõ
  assert.equal(await foot(page), UNSURE('các cột nơi đi, nơi đến, giá khách, giá TT'));
  assert.deepEqual(await grid(page), before);
  await pasteAt(page, 0, NAMES, ...['X', 'K1', 'K2', 'K3'].map((name, i) => `${name}\tCẢNG A\t${tr(i + 1)}\t${tr(i + 91)}`));
  assert.deepEqual(await grid(page), [['X → CẢNG A', '1', '91'], ['K1 → CẢNG A', '2', '92'], ['K2 → CẢNG A', '3', '93'], ['K3 → CẢNG A', '4', '94']]);
}, threeSaved('CẢNG A')));

test('sau cột giá dán riêng, dán cả tên và giá mà có một nơi từ dưới khối lên: nơi đó một hàng, đúng giá vừa dán kèm', async () => withPage(async ({ page }) => {
  await openSaved(page);
  await pasteAt(page, 0, KHACH, tr(1), tr(2), tr(3));
  await pasteAt(page, 0, NAMES, `X\t${tr(7)}`, `K3\t${tr(8)}`);
  assert.deepEqual((await grid(page)).map(row => row.slice(0, 2)), [['X', '7'], ['K3', '8'], ['K1', '100'], ['K2', '110']]);
}, threeSaved()));

test('nơi máy điền sẵn có giá dán riêng, dán tên nó xuống dòng dưới rồi dán tên lần nữa: giá ở lại nơi đó', async () => withPage(async ({ page }) => {
  await create(page);
  const [first] = (await grid(page))[0];
  await page.click(`${D} .price-row-add`);
  await pasteAt(page, 0, KHACH, tr(51), '', '');
  await pasteAt(page, 3, NAMES, first, 'CAN THO');
  assert.deepEqual((await grid(page)).slice(2), [[first, '51'], ['CAN THO', '']]);
  await pasteAt(page, 2, NAMES, 'VINH LONG', first, 'CAN THO');
  assert.deepEqual((await grid(page)).slice(2), [['VINH LONG', ''], [first, '51'], ['CAN THO', '']]);
}, threePlaces));

test('chép dư ô trống dưới cột giá: giá các nơi bên dưới còn nguyên; ô trống giữa hai giá vẫn xóa; cột tên chép dư ô trống cũng vậy', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-tier-tick').check();
  await pasteAt(page, 0, KHACH, tr(71), '', '', '', '', '');
  assert.equal(await foot(page), 'Đã dán 1 dòng');
  assert.deepEqual((await grid(page)).map(row => row[1]), ['71', '62', '63', '64']);
  await pasteAt(page, 0, KHACH, `${tr(71)}\t`, '\t', '\t', '\t');
  assert.deepEqual((await grid(page)).map(row => row.slice(1)), [['71', ''], ['62', ''], ['63', ''], ['64', '74']], 'hai cột giá cũng vậy');
  await pasteAt(page, 0, KHACH, tr(71), '', tr(73), '');
  assert.deepEqual((await grid(page)).map(row => row[1]), ['71', '', '73', '64']);
  await dialog.locator('.pm-rename', { hasText: 'GIA LAI' }).click();
  await pasteAt(page, 2, NAMES, `CAN THO\t\t${tr(81)}`, 'VINH LONG\t\t', '\t\t', '\t\t');
  assert.equal(await foot(page), 'Đã dán 2 dòng');
  assert.deepEqual((await grid(page)).slice(2).map(row => row.slice(0, 2)), [['CAN THO', '81'], ['VINH LONG', ''], ['GIA LAI', '63'], ['LONG AN', '64']]);
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([rate('DAK LAK', 'khach', 71, 'CẢNG A'), rate('GIA LAI', 'khach', 63), rate('LONG AN', 'khach', 64), rate('LONG AN', 'tt', 74), rate('CAN THO', 'khach', 81)]));
}, withStored));

test('nơi đã lưu vừa dán tên và giá mà bị tên khác thay: không dán; dán đủ các cột thì nơi đó về giá đã lưu, giá thừa không rơi vào nó', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-row-add').click();
  await pasteAt(page, 4, NAMES, 'CAN THO', 'GIA LAI');
  await pasteAt(page, 3, KHACH, tr(81), tr(82));
  await pasteAt(page, 3, NAMES, 'CAN THO', 'VINH LONG');
  assert.equal(await foot(page), UNSURE('các cột nơi đi, nơi đến, giá khách'));
  await pasteAt(page, 3, NAMES, `CAN THO\t\t${tr(81)}`, 'VINH LONG\t\t');
  assert.deepEqual((await grid(page)).map(row => row.slice(0, 2)), [['DAK LAK → CẢNG A', '61'], ['DAK LAK → CẢNG B', '62'], ['LONG AN', '64'], ['CAN THO', '81'], ['VINH LONG', ''], ['GIA LAI', '63']]);
  await pasteAt(page, 3, KHACH, tr(81), tr(83), tr(84));
  assert.equal(await foot(page), 'Đã dán 2 dòng, thừa 1 dòng vì các nơi ở dưới không có trong cột nơi đi vừa dán');
  await pasteAt(page, 5, KHACH, tr(85), tr(86));
  assert.equal(await foot(page), 'Đã dán 1 dòng, thừa 1 dòng vì hết nơi đi');
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([rate('DAK LAK', 'khach', 61, 'CẢNG A'), rate('DAK LAK', 'khach', 62, 'CẢNG B'), rate('GIA LAI', 'khach', 85), rate('LONG AN', 'khach', 64), rate('LONG AN', 'tt', 74),
    rate('CAN THO', 'khach', 81), rate('VINH LONG', 'khach', 83)]));
}, withStored));

test('dán giá khách rồi bỏ tích giá khách, dán giá TT, dán tên và giá khác lên: giá khách đã lưu của nơi này không sang nơi khác ở cột đang ẩn', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await newPrice(page, '01/12/2026');
  await dialog.locator('.price-tier-tick').check();
  await pasteAt(page, 2, KHACH, tr(81), tr(82));
  await dialog.locator('.price-tier-tick').uncheck();
  await pasteAt(page, 2, TT, tr(91), tr(92));
  await dialog.locator('.pm-rename', { hasText: 'GIA LAI' }).click();
  await pasteAt(page, 2, NAMES, 'CAN THO', 'VINH LONG');
  assert.equal(await foot(page), UNSURE('các cột nơi đi, nơi đến, giá TT'));
  await pasteAt(page, 2, NAMES, `CAN THO\t\t${tr(91)}`, `VINH LONG\t\t${tr(92)}`);
  await dialog.locator('.price-tier-tick').check();
  const [khach, tt] = await page.locator(`${D} .pm-edit tbody tr`).first().locator('input[data-tier]').evaluateAll(nodes => nodes.map(node => node.dataset.tier));
  assert.deepEqual([khach, tt], ['khach', 'tt']);
  assert.deepEqual((await grid(page)).slice(2), [['CAN THO', '', '91'], ['VINH LONG', '', '92'], ['GIA LAI', '63', ''], ['LONG AN', '64', '74']]);
  await saveAndWait(page);
  assert.deepEqual(byPlace(latest(world)), byPlace([...stored.periods[1].rates, rate('CAN THO', 'tt', 91), rate('VINH LONG', 'tt', 92)]));
}, withStored));

test('ngày của giá mới: gõ dở chưa báo lỗi, bấm Tiếp tục mới báo; ngày trước đợt đang dùng thì chặn; đúng ngày bắt đầu của đợt đang dùng thì sửa chính đợt đó; Hủy thì đợt cũ vẫn còn dùng', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await dialog.locator('.price-new-open').click();
  await page.keyboard.type('10/1');
  assert.equal(await foot(page), '', 'đang gõ dở ngày chưa phải lỗi');
  await page.fill('#pm-from', '');
  await price(page, 0, 'tt').fill('82000000');
  await page.click(NEXT);
  assert.equal(await foot(page), 'Chưa có ngày bắt đầu');
  assert.equal(await at(page), 'pm-from', 'con trỏ tự tới chỗ thiếu');
  await page.keyboard.type('09/10/2026');
  await page.keyboard.press('Enter');
  assert.equal(await foot(page), 'Từ ngày phải sau 10/10/2026');
  assert.equal(await page.getAttribute('#pm-from', 'aria-invalid'), 'true');
  await page.click(NEXT);
  await settled(page);
  assert.equal(world.requests.length, 0, 'ngày sai thì không gửi gì');

  await page.fill('#pm-from', '10/10/2026');
  assert.equal(await foot(page), 'Đổi 1 giá', 'cùng ngày bắt đầu là sửa giá của đợt đó');
  await page.click(NEXT);
  await dialog.locator('.price-review-save:not([disabled])').waitFor();
  assert.match(await dialog.locator('.rv-facts').innerText(), /Sửa giá đợt\s+từ 10\/10\/2026/);
  await page.keyboard.press('Escape');
  assert.deepEqual([await dialog.locator('h2').innerText(), await foot(page)], ['Đổi giá TT', 'Đổi 1 giá'], 'quay lại vẫn là màn đổi giá');
  assert.deepEqual(posts(world)[0][1].price_table.periods.map(period => [period.valid_from, period.valid_to]).at(-1), ['2026-10-10', null]);
  assert.equal(posts(world)[0][1].price_table.periods.length, 4, 'không thêm đợt');

  await dialog.locator('.price-foot .price-back').click();
  await dialog.locator('.price-discard').click();
  await newPrice(page, '15/11/2026');
  await dialog.locator('.price-foot .price-back').click();
  assert.deepEqual((await texts(page, '.pm-top')).slice(0, 2), ['Đang dùng từ 10/10', '15/09 – 09/10'], 'Hủy thì đợt đang dùng không bị đóng');
  assert.equal(await dialog.locator('.price-foot').isVisible(), false);
}, world => { world.priceTable = uneven; world.clock = NOW; }));

test('lỗi nói một câu ở chân khung, viền đỏ ở đúng ô, Tiếp tục đưa con trỏ tới chỗ sai (ngày sai, trùng ngày, giá sai, thiếu tên, trùng hàng); hàng đang gõ không nhảy', async () => withPage(async ({ page, world, shot }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  const dialog = await openTable(page);
  await dialog.locator('.pm-period').nth(1).click();   // đợt 15/09 – 09/10
  const top = () => rowsOf(page).first().evaluate(row => row.getBoundingClientRect().top), before = await top();
  await page.fill('#pm-from', '32/09/2026');
  await page.press('#pm-from', 'Tab');
  assert.equal(await foot(page), 'Từ ngày chưa đúng');
  await page.fill('#pm-from', '15/09/2026');
  await page.fill('#pm-to', '01/09/2026');
  assert.equal(await foot(page), 'Đến ngày đang trước Từ ngày');
  assert.deepEqual(await dialog.locator('.pm-date').evaluateAll(nodes => nodes.map(node => node.classList.contains('bad'))), [false, true]);
  await page.fill('#pm-to', '15/10/2026');
  assert.equal(await foot(page), 'DAK LAK: đợt 10/10/2026 trùng ngày đợt 15/09/2026');
  assert.equal(await dialog.locator('.pm-in.bad').count(), 3, 'ba hàng có giá ở cả hai đợt');
  await page.fill('#pm-to', '09/10/2026');
  await price(page, 3).fill('5x');
  assert.equal(await foot(page), 'LONG AN: giá khách chưa đúng');
  assert.equal(await price(page, 3).getAttribute('aria-invalid'), 'true');
  assert.equal(await top(), before, 'báo lỗi không đẩy hàng đang gõ');
  await dialog.locator('.price-row-add').click();
  assert.equal(await at(page), 'kho');
  await price(page, 4, 'tt').fill('60000000');
  assert.equal(await foot(page), 'LONG AN: giá khách chưa đúng (và 1 lỗi khác)');
  await page.click(NEXT);
  await settled(page);
  assert.equal(world.requests.length, 0, 'còn lỗi thì không gửi gì');
  assert.equal(await price(page, 3).evaluate(input => input === document.activeElement), true);
  await shot('bang-gia-loi');
  await price(page, 3).fill('53,000,000');
  assert.equal(await foot(page), 'Có giá mà chưa có tên nơi đi');
  await place(page, 4).fill('long an');
  assert.equal(await foot(page), 'LONG AN có hai hàng');
  await place(page, 4).fill('can tho');
  await place(page, 4).press('Enter');
  assert.equal(await place(page, 4).inputValue(), 'CAN THO');
  const box = await page.evaluate(() => { const panel = document.querySelector('.price-table-panel').getBoundingClientRect(), scroll = document.querySelector('.pm-scroll'); return { bottom: panel.bottom, sideways: scroll.scrollWidth - scroll.clientWidth }; });
  assert.ok(box.bottom <= 560 && box.sideways <= 0, JSON.stringify(box));
  await saveAndWait(page);
  const period = saves(world)[0].price_table.periods[2];
  assert.deepEqual(period.rates.slice(-2), [rate('LONG AN', 'khach', 53), rate('CAN THO', 'tt', 60)]);
}, world => { world.priceTable = uneven; world.clock = NOW; }));

test('sửa đợt: Đến ngày trước Từ ngày thì chặn, viền đỏ ở ô Đến ngày', async () => withPage(async ({ page, world }) => {
  await openTable(page);
  await page.locator(`${D} .pm-period`).nth(1).click();
  await page.fill('#pm-to', '14/09/2026');
  await page.press('#pm-to', 'Enter');
  assert.deepEqual([await foot(page), await page.getAttribute('#pm-to', 'aria-invalid')], ['Đến ngày đang trước Từ ngày', 'true']);
  await page.click(NEXT);
  await settled(page);
  assert.equal(world.requests.length, 0);
}, world => { world.priceTable = uneven; world.clock = NOW; }));

test('xóa một đợt: qua bước xem lại, quay lại thì đợt còn nguyên, lưu thì chỉ mất đợt đó', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await dialog.locator('.pm-period').nth(1).click();
  await dialog.locator('.price-period-drop').click();
  await dialog.locator('.price-review-save:not([disabled])').waitFor();
  assert.match(await dialog.locator('.rv-facts').innerText(), /Xóa đợt\s+từ 15\/09\/2026 đến 09\/10\/2026/);
  await dialog.locator('.price-review-back').first().click();
  assert.equal(await dialog.locator('h2').innerText(), 'Sửa đợt 15/09 – 09/10');
  assert.equal(await price(page, 2).inputValue(), '80.000.000');
  await dialog.locator('.price-period-drop').click();
  await dialog.locator('.price-review-save:not([disabled])').click();
  await page.waitForFunction(() => /Đã lưu bảng giá/.test(document.querySelector('.live-notice')?.textContent ?? ''));
  assert.deepEqual(saves(world)[0].price_table.periods, uneven.periods.filter(period => period.valid_from !== '2026-09-15'));
}, world => { world.priceTable = uneven; world.clock = NOW; }));

test('ai tính giá TT: tích từng shipper, tên gần giống được nhắc, tích thì tên đứng yên, thêm tên chưa có trong sổ; lưu qua bước xem lại', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  assert.deepEqual(await texts(page, '.pm-who dd'), ['Mọi shipper', 'Riêng HOA SEN 88']);
  await dialog.locator('.price-ship-open').click();
  const list = () => dialog.locator('.pm-ships li').evaluateAll(nodes => nodes.map(node => [node.querySelector('input').dataset.name, node.querySelector('input').checked, node.querySelector('.pm-count').textContent, node.querySelector('.pm-like')?.textContent ?? '']));
  const pick = name => dialog.locator(`.price-ship-tick[data-name="${name}"]`);
  assert.deepEqual(await list(), [['HOA SEN 88', true, '28 chuyến', ''], ['BIỂN XANH', false, '37 chuyến', ''], ['HOASEN 88', false, '4 chuyến', 'Gần giống HOA SEN 88']]);
  await page.click(NEXT);
  assert.deepEqual([await dialog.locator('h2').innerText(), world.requests.length], ['Bảng giá', 0], 'không đổi gì thì Tiếp tục chỉ là về màn đọc');
  await dialog.locator('.price-ship-open').click();
  // Bằng phím: dấu cách tích, tiêu điểm và chỗ của tên giữ nguyên.
  await pick('HOASEN 88').focus();
  await page.keyboard.press('Space');
  assert.deepEqual((await list()).map(([name, on]) => [name, on]), [['HOA SEN 88', true], ['BIỂN XANH', false], ['HOASEN 88', true]]);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.name), 'HOASEN 88');
  await page.fill('#pm-ship-new', ' sao  mai ');
  await page.press('#pm-ship-new', 'Enter');
  assert.deepEqual((await list())[0], ['SAO MAI', true, 'chưa có chuyến', '']);
  await pick('HOA SEN 88').uncheck();
  await page.click(NEXT);
  await dialog.locator('.price-review-save:not([disabled])').waitFor();
  assert.match(await dialog.locator('.rv-facts').innerText(), /Sang giá TT\s+HOASEN 88, SAO MAI\s+Về giá khách\s+HOA SEN 88/);
  await dialog.locator('.price-review-back').last().click();
  assert.equal(await pick('SAO MAI').isChecked(), true);
  await saveAndWait(page);
  assert.deepEqual(saves(world)[0].price_table.tt_shippers, ['HOASEN 88', 'SAO MAI']);
  assert.deepEqual(saves(world)[0].price_table.periods, uneven.periods, 'đổi shipper không đổi giá nào');
}, world => {
  world.priceTable = uneven;
  world.clock = NOW;
  world.bookShippers = [{ name: 'HOA SEN 88', tier: 'tt', trip_count: 28 }, { name: 'HOASEN 88', tier: 'khach', trip_count: 4 }, { name: 'Biển  Xanh', tier: 'khach', trip_count: 37 }];
}));

test('tạo bảng giá đầu tiên: điền sẵn nơi đi của chuyến trong sổ, chỉ có giá khách; tích "Có shipper giá riêng" thì phải chọn shipper rồi mới xem lại', async () => withPage(async ({ page, world, shot }) => {
  const dialog = await openTable(page);
  await dialog.locator('.price-new-open').click();
  assert.equal(await dialog.locator('h2').innerText(), 'Tạo bảng giá');
  assert.deepEqual(await names(page), ['PHU YEN', 'KON TUM'], 'nơi đi nhiều chuyến đứng trước');
  await dialog.locator('.pm-day').first().click();
  assert.equal(await price(page, 0, 'tt').count(), 0);
  await price(page, 0).fill('70000000');
  await dialog.locator('.price-tier-tick').check();
  await price(page, 0, 'tt').fill('75000000');
  await shot('bang-gia-tao');
  await page.click(NEXT);
  assert.equal(await dialog.locator('h2').innerText(), 'Ai tính giá TT?');
  await page.click(NEXT);
  assert.equal(await foot(page), 'Chọn ít nhất một shipper');
  await dialog.locator('.price-ship-tick').first().check();
  await saveAndWait(page);
  assert.deepEqual(saves(world)[0].price_table, { tt_shippers: ['BIỂN XANH'], locations: [{ name: 'PHU YEN', aliases: [] }],
    periods: [{ valid_from: '2026-11-05', valid_to: null, rates: [rate('PHU YEN', 'khach', 70), rate('PHU YEN', 'tt', 75)] }] });
}, world => {
  world.clock = NOW;
  world.bookShippers = [{ name: 'BIỂN XANH', tier: 'khach', trip_count: 37 }];
  world.trips.splice(0, world.trips.length, ...[[21, 'Kon Tum'], [22, 'PHU YEN'], [23, 'phu  yen']].map(([id, origin]) => ({ ...missingTrip, id, container: `FAKE${id}`, origin })));
}));

test('sổ chưa ghi shipper thì màn shipper nói rõ mọi chuyến lấy giá khách', async () => withPage(async ({ page }) => {
  const dialog = await openTable(page);
  await dialog.locator('.price-ship-open').click();
  assert.equal(await dialog.locator('.pm-note').innerText(), 'Chuyến trong sổ chưa có tên shipper: mọi chuyến lấy giá khách.');
}, world => { world.priceTable = uneven; world.clock = NOW; }));

test('lỗi server và STALE_LEDGER giữ giá đang gõ; Esc hỏi khi còn giá chưa lưu, Ở lại giữ nguyên, Bỏ thì về màn đọc với giá cũ', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  await editCell(page, 0, 1);
  assert.equal(await at(page), 'tt');
  await price(page, 0, 'tt').fill('85.000.000');
  world.failNext = { error: 'PRICE_PERIOD_OVERLAP', message: 'Hai đợt giá trùng ngày ở cùng kho và cùng loại giá.' };
  await page.click(NEXT);
  await dialog.locator('.price-dirty.bad', { hasText: 'trùng ngày' }).waitFor();
  assert.equal(await price(page, 0, 'tt').inputValue(), '85.000.000');
  world.version = 7;   // sổ đổi ở nơi khác
  await page.click(NEXT);
  await dialog.locator('.price-dirty.bad', { hasText: 'Sổ vừa thay đổi ở nơi khác' }).waitFor();
  assert.equal(await price(page, 0, 'tt').inputValue(), '85.000.000');

  await page.keyboard.press('Escape');
  assert.equal(await foot(page), 'Bỏ 1 giá đã gõ?');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'price-stay');
  await page.keyboard.press('Escape');
  assert.equal(await dialog.locator('.price-stay').count(), 0, 'Esc lần nữa là Ở lại');
  await dialog.locator('.price-table-close').click();
  await dialog.locator('.price-stay').click();
  assert.equal(await price(page, 0, 'tt').inputValue(), '85.000.000');
  await page.keyboard.press('Escape');
  await dialog.locator('.price-discard').click();
  assert.equal((await matrix(page))[0][3], '81.000.000');
  await page.keyboard.press('Escape');
  assert.equal(await dialog.isVisible(), false);
}, world => { world.priceTable = uneven; world.clock = NOW; }));

test('ở 1280×560 có thanh cuộn: bảng vừa khung không cuộn ngang, nút Đổi giá và hàng "So với trước" luôn thấy; tên nơi đi dài hiện đủ', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  const dialog = await openTable(page);
  const box = () => page.evaluate(() => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect(), scroll = document.querySelector('.pm-scroll');
    return { sideways: scroll.scrollWidth - scroll.clientWidth, down: scroll.scrollHeight - scroll.clientHeight, button: rect('.price-new-open').bottom, compare: rect('.pm-view tfoot').bottom, peek: scroll.getBoundingClientRect().bottom - rect('.pm-view tfoot').bottom, panel: rect('.price-table-panel').bottom };
  });
  const now = await box();
  assert.ok(now.sideways <= 0 && now.down > 0, `bảng dài thì chỉ cuộn dọc: ${JSON.stringify(now)}`);
  assert.ok(now.button < 560 && now.compare <= now.panel && now.panel <= 560, JSON.stringify(now));
  assert.equal(await dialog.locator('tbody .pk').first().evaluate(cell => cell.scrollWidth > cell.clientWidth), false);
  assert.equal(await dialog.locator('.pm-older').count(), 1);
  assert.ok(now.peek < 1, `không hàng nào ló ra dưới hàng "So với trước": ${now.peek}`);
  await page.setViewportSize({ width: 655, height: 860 });
  const narrow = await box();
  assert.ok(narrow.down > 0 && narrow.peek < 1, JSON.stringify(narrow));
  await dialog.locator('.price-table-close').click();
  await openTable(page);
  assert.equal((await texts(page, '.pm-top')).length, 2, 'màn hẹp mở ra hai đợt, còn lại ở nút xem đợt cũ hơn');
}, world => {
  const all = (from, to, step) => [from, to, Array.from({ length: 14 }, (_, i) => `KHO THU TEN DAI SO ${i + 1}`).flatMap((name, i) => [rate(name, 'khach', 50 + i + step), rate(name, 'tt', 60 + i + step)])];
  world.priceTable = tableOf([all('2026-07-01', '2026-07-31', 3), all('2026-08-01', '2026-09-14', 0), all('2026-09-15', '2026-10-09', 1), all('2026-10-10', null, 2)], ['HOA SEN 88']);
  world.clock = NOW;
}));

const savedTable = tableOf([['2026-09-11', null, [rate('DAK LAK', 'khach', 75, 'CẢNG B')]]]);
const saveEditedTable = async (page, value) => {
  const dialog = await openTable(page);
  await editCell(page, 0, 0);
  await price(page, 0).fill(value);
  return dialog;
};

test('cột Nơi đến gọi ra khi thêm nơi đi và lưu được giá riêng; bảng chỉ có giá khách thì không nhắc tới giá TT', async () => withPage(async ({ page, world }) => {
  const dialog = await openTable(page);
  assert.equal(await dialog.locator('.pm-who').count(), 0);
  await editCell(page, 0, 0);
  assert.equal(await dialog.locator('.pm-den-add').count(), 0);
  await dialog.locator('.price-row-add').click();
  await place(page, 1).fill('dak lak');
  await dialog.locator('.pm-den-add').click();
  assert.equal(await at(page), 'den');
  await page.keyboard.type('cảng b');
  await price(page, 1).fill('80000000');
  await saveAndWait(page);
  assert.deepEqual(saves(world)[0].price_table.periods[0].rates, [rate('DAK LAK', 'khach', 75), rate('DAK LAK', 'khach', 80, 'CẢNG B')]);
}, world => { world.priceTable = tableOf([['2026-09-11', null, [rate('DAK LAK', 'khach', 75)]]]); }));

test('cùng nơi đi, hai nơi đến giữ hai hàng giá riêng khi mở và lưu', async () => withPage(async ({ page, world }) => {
  await openTable(page);
  assert.deepEqual((await matrix(page)).map(row => row.slice(0, 2)), [['DAK LAK', 'CẢNG A'], ['DAK LAK', 'CẢNG B']]);
  await editCell(page, 0, 0);
  await price(page, 0).fill('71000000');
  await saveAndWait(page);
  assert.deepEqual(saves(world)[0].price_table.periods[0].rates, [rate('DAK LAK', 'khach', 71, 'CẢNG A'), rate('DAK LAK', 'khach', 75, 'CẢNG B')]);
}, world => { world.priceTable = tableOf([['2026-09-11', null, [rate('DAK LAK', 'khach', 70, 'CẢNG A'), rate('DAK LAK', 'khach', 75, 'CẢNG B')]]]); }));

test('BANG-GIA-02: lưu bảng giá báo trước khi lưu; sau khi lưu báo từng chuyến giá cũ → mới, chuyến tháng cũ và chuyến hết giá; chỉ gửi một lệnh', async () => withPage(async ({ page, world, shot }) => {
  const dialog = await saveEditedTable(page, '76000000');
  assert.equal(await foot(page), 'Đổi 1 giá');
  await shot('bang-gia-chua-luu');
  await saveAndWait(page);
  const notice = await page.locator('.live-notice').innerText();
  assert.match(notice, /Đã đổi giá 4 chuyến: FAKE-1 75\.000\.000 → 76\.000\.000; FAKE-2 75\.000\.000 → 76\.000\.000; FAKE-3 77\.000\.000 → 76\.000\.000 và 1 chuyến khác \(xem Lịch sử\)\./);
  assert.match(notice, /Tổng tiền các chuyến tăng 2\.000\.000 đ\./);
  assert.match(notice, /2 chuyến ở tháng cũ chưa đổi: bấm "Áp lại giá mới" nếu muốn đổi\./);
  assert.match(notice, /1 chuyến không còn giá trong bảng mới, giữ giá đang ghi\./);
  assert.doesNotMatch(notice, /không tự đổi/);
  assert.equal(await page.locator('.page-more').evaluate(node => node.open), false, 'menu ⋯ không che thông báo');
  assert.equal(await dialog.isVisible(), false, 'lưu xong thì đóng khung');
  await shot('bang-gia-da-doi');
  await settled(page);
  assert.deepEqual(posts(world).map(([path]) => path), ['/api/v7/price-table/preview', '/api/v7/price-table'], 'đổi giá nằm trong lệnh lưu, không gửi lệnh áp riêng');
}, world => {
  world.priceTable = savedTable;
  world.repricedTrips = ['1', '2', '3', '4'].map((n, index) => ({ trip_id: index + 1, container: `FAKE-${n}`, before_vnd: index === 2 ? '77000000' : '75000000', after_vnd: '76000000' }));
  world.repricedDelta = '2000000';
  world.lockedTrips = 2;
  world.noPriceTrips = 1;
}));

test('BANG-GIA-02: giá giảm thì báo giảm; không có chuyến nào đổi thì chỉ báo đã lưu', async () => withPage(async ({ page, world }) => {
  await saveEditedTable(page, '74000000');
  await saveAndWait(page);
  await page.waitForFunction(() => /Tổng tiền các chuyến giảm 1\.000\.000 đ\./.test(document.querySelector('.live-notice')?.textContent ?? ''));
  world.repricedTrips = [];
  world.repricedDelta = '0';
  await saveEditedTable(page, '73000000');
  await saveAndWait(page);
  await page.waitForFunction(() => document.querySelector('.live-notice')?.textContent === 'Đã lưu bảng giá.');
}, world => {
  world.priceTable = savedTable;
  world.repricedTrips = [{ trip_id: 1, container: 'FAKE-1', before_vnd: '75000000', after_vnd: '74000000' }];
  world.repricedDelta = '-1000000';
}));

test('BANG-GIA-05: Xem lại trước khi lưu — số chuyến đổi giá do server tính, bảng đổi gì, quay lại sửa giữ bảng; lưu đúng bảng đã xem', async () => withPage(async ({ page, world, shot }) => {
  const dialog = await openTable(page);
  await newPrice(page, '10/11/2026');
  await dialog.locator('.price-tier-tick').check();
  await price(page, 0).fill('69,000,000');
  await price(page, 0).press('Enter');
  await page.click(NEXT);
  const review = page.locator(`${D} .price-review`);
  await review.locator('.price-review-save:not([disabled])').waitFor();
  await shot('bang-gia-xem-lai');
  assert.equal(await review.locator('.price-review-save').innerText(), 'Lưu và đổi giá 2 chuyến');
  assert.deepEqual(await review.locator('.rv-facts div').evaluateAll(nodes => nodes.map(node => [...node.children].map(part => part.textContent))), [
    ['Áp dụng từ', '10/11/2026'], ['Đợt từ 10/10/2026', 'hết ngày 09/11/2026'], ['Chuyến đổi giá', '2 chuyến'], ['Khách còn nợ', 'tăng 4.000.000 đ'], ['Giữ nguyên giá', '1 chuyến gõ tay, 3 chuyến ở tháng cũ']]);
  assert.deepEqual(await texts(page, '.rv-prices thead th'), ['Nơi đi', 'Giá khách trước', 'Giá khách mới']);
  assert.deepEqual(await matrixOf(review.locator('.rv-prices')), [['DAK LAK', '67.000.000', '69.000.000']], 'giá giữ như đợt trước không liệt kê');
  assert.equal(await review.locator('.rv-trips table').isVisible(), false, 'danh sách chuyến mở khi cần');
  await review.locator('.rv-trips summary').click();
  assert.match(await review.locator('.rv-trips').innerText(), /FAKE-1\s+[\s\S]*giá khách\s+67\.000\.000\s+69\.000\.000/);
  await settled(page);
  assert.deepEqual(posts(world).map(([path]) => path), ['/api/v7/price-table/preview'], 'xem lại chưa ghi gì');
  const previewed = posts(world)[0][1];

  // Quay lại sửa (và Esc) giữ nguyên bảng đang sửa.
  await review.locator('.price-review-back').last().click();
  assert.equal(await price(page, 0).inputValue(), '69.000.000');
  await page.click(NEXT);
  await review.locator('.price-review-save:not([disabled])').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await review.count(), 0);
  assert.equal(await dialog.locator('.pm-edit').isVisible(), true);

  await saveAndWait(page);
  const [body] = saves(world);
  assert.deepEqual([body.expected_version, body.price_table], [previewed.expected_version, previewed.price_table], 'lưu đúng bảng và phiên bản đã xem');
  assert.notEqual(body.idempotency_key, previewed.idempotency_key);
  assert.equal(saves(world).length, 1);
}, world => {
  world.priceTable = uneven;
  world.clock = NOW;
  world.repricedTrips = [{ trip_id: 11, container: 'FAKE-1', before_vnd: '67000000', after_vnd: '69000000' }, { trip_id: 12, container: 'FAKE-2', before_vnd: '67000000', after_vnd: '69000000' }];
  world.repricedDelta = '4000000';
  world.typedTrips = 1;
  world.lockedTrips = 3;
}));

test('BANG-GIA-05: máy chủ chưa tính được bước xem lại thì vẫn thấy bảng đổi gì và lưu được, lưu xong báo từng chuyến', async () => withPage(async ({ page }) => {
  await saveEditedTable(page, '76000000');
  await page.click(NEXT);
  const review = page.locator(`${D} .price-review`);
  await review.locator('.rv-facts', { hasText: 'Chưa tính được, lưu xong sẽ báo từng chuyến' }).waitFor();
  assert.equal(await review.locator('.price-review-save').innerText(), 'Lưu');
  await review.locator('.price-review-save').click();
  await page.waitForFunction(() => /Đã đổi giá 1 chuyến/.test(document.querySelector('.live-notice')?.textContent ?? ''));
}, world => {
  world.priceTable = savedTable;
  world.previewFail = true;
  world.repricedTrips = [{ trip_id: 1, container: 'FAKE-1', before_vnd: '75000000', after_vnd: '76000000' }];
  world.repricedDelta = '1000000';
}));

test('BANG-GIA-05: dải nơi đi ngoài bảng trên lưới — đếm chuyến chưa có giá theo nơi đi, thêm hàng trống, không tự điền giá, không ghi gì', async () => withPage(async ({ page, world, shot }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  const dialog = await openTable(page);
  const strip = dialog.locator('.pm-outside');
  assert.equal(await strip.locator('span').innerText(), '3 chuyến chưa có giá vì nơi đi ngoài bảng: PHU YEN (2 chuyến), KON TUM (1 chuyến).');
  const box = await page.evaluate(() => ({ strip: document.querySelector('.pm-outside').getBoundingClientRect().bottom,
    grid: document.querySelector('.pm-scroll').getBoundingClientRect().top }));
  assert.ok(box.strip <= box.grid && box.strip < 560, JSON.stringify(box));
  await shot('bang-gia-noi-di-ngoai-bang');
  await strip.locator('.price-outside-add').click();
  assert.equal(await dialog.locator('h2').innerText(), 'Sửa đợt từ 10/10', 'thêm vào đợt đang dùng');
  assert.deepEqual((await names(page)).slice(-2), ['PHU YEN', 'KON TUM']);
  assert.deepEqual([await price(page, 4).inputValue(), await price(page, 5, 'tt').inputValue()], ['', ''], 'hàng trống, không tự điền giá');
  assert.equal(await price(page, 4).evaluate(input => input === document.activeElement), true);
  await settled(page);
  assert.equal(world.requests.length, 0);
  await price(page, 4).fill('70000000');
  await saveAndWait(page);
  const table = saves(world)[0].price_table;
  assert.deepEqual(table.locations.map(item => item.name), ['DAK LAK', 'GIA LAI', 'LONG AN', 'PHU YEN']);
  assert.deepEqual(table.periods.at(-1).rates.at(-1), { location: 'PHU YEN', destination: '', tier: 'khach', unit_price_vnd: '70000000' });
}, world => {
  world.priceTable = uneven;
  world.clock = NOW;
  const trip = (id, origin, extra = {}) => ({ ...missingTrip, id, container: `FAKE${id}`, origin, ...extra });
  world.trips.push(trip(21, 'Phu Yen'), trip(22, 'PHU  YEN'), trip(23, 'KON TUM'),
    trip(24, 'BINH DINH', { unit_price_vnd: '1000', amount_vnd: '1000', is_missing_price: false }), trip(25, 'dak lak'));
  const unknown = (trip_id, unit_price_vnd = null) => ({ trip_id, unit_price_vnd, from_table: false, lookup: { reason: 'UNKNOWN_LOCATION' }, ready: false, differs: false });
  world.priceStatus = status([unknown(21), unknown(22), unknown(23), unknown(24, '1000'), unknown(25)]);
}));
