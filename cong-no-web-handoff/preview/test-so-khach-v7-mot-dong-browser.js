/* Trình duyệt (Playwright): mỗi chuyến trong bảng chuyến Sổ khách cao đúng một dòng, và khung "khác Sheet" quanh ô ghi khác
 * (SO-KHACH-MOT-TO-01, specs/so-khach-mot-to.md). Nhãn trạng thái đứng thành dòng thứ hai, thứ ba dưới số thì chuyến cao 47–86px và khung
 * bảng mất chỗ cho các chuyến khác. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, settled, posts } = require('./so-khach-v7-browser-world');

// Tháng 9/2026 có đủ mọi loại dòng của bảng chuyến.
function everyRow(world) {
  world.todayMonth = '2026-09-01';
  const base = world.trips[0];
  const trip = (id, container, day, more = {}) => ({ ...base, id, container, event_date: `2026-09-${day}`, ...more });
  world.trips.push(
    trip(12, 'PEND0000012', '18', { status: 'pending_review', amount_vnd: null }),
    trip(13, 'REJE0000013', '19', { status: 'rejected', amount_vnd: null }),
    trip(14, 'MISS0000014', '20', { unit_price_vnd: null, amount_vnd: null, is_missing_price: true }),
    trip(15, 'BOOK0000015', '21', { unit_price_vnd: null, amount_vnd: null, is_missing_price: true }),
    trip(16, 'NGAY0000016', '22'),
    trip(17, 'TUYE0000017', '23', { shipper: '' }));
  const conflict = (id, fields, was, now) => ({ sync_state: 'CONFLICT', sync_reason: 'DIFFERENT_FIELDS', source_row: 20 + id, container: `K${id}`, carrier: 'WH',
    existing_kind: 'trip', existing_id: id, changed_fields: fields, existing_values: was, ...now });
  const pending = (sync_state, source_row, container, more) => ({ sync_state, source_row, container, event_date: '2026-09-20', carrier: 'WH', origin: 'Nơi A', destination: 'Nơi B',
    changed_fields: [], existing_kind: null, existing_id: null, ...more });
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 1, conflict_count: 3, waiting_count: 1,
    booking_prices: { 15: { text: '45,5tr', unit_price_vnd: '45500000' } },
    items: [conflict(16, ['event_date'], { event_date: '2026-09-22' }, { event_date: '2026-09-25' }),
      conflict(17, ['origin', 'shipper'], { origin: 'Nơi A', shipper: '' }, { origin: 'Nơi khác', shipper: 'Vựa Mẫu', destination: 'Nơi B' }),
      pending('NEW', 5, 'NEWU0000005', { book_match: 'COMMODITY_UNKNOWN' }), pending('CONFLICT', 9, 'OTHU0000009', { sync_reason: 'OTHER_CUSTOMER' })],
    waiting_items: [pending('WAITING', 12, 'WAIT0000012', { sync_reason: 'CONTAINER_REUSED_OR_CHANGED' })] };
  world.bookingMissing = { items: [{ container: 'BKMU0000001', date: '2026-09-18', kind: 'BIEN', ref: 'BK1' }] };
}
const LONG_PLACE = 'Kho hàng mẫu số mười hai đường Thử Nghiệm phường Giả Định', LONG_SHIPPER = 'Công ty mẫu tên rất dài để thử chữ bị cắt';
const heights = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.trip-card :is(tr[data-row], tr.sheet-new, tr.sheet-conflict, tr.sheet-waiting, tr.booking-missing)')]
  .filter(tr => tr.offsetHeight).map(tr => [tr.querySelector('td:nth-child(2)').firstChild.textContent.trim(), tr.offsetHeight])));

test('mọi loại dòng chuyến cao đúng một dòng ở máy tính, máy tính bảng và điện thoại', async () => withPage(async ({ page, shot }) => {
  const all = ['OLDU0000001', 'OLDU0000002', 'DEMU1234567', 'PEND0000012', 'REJE0000013', 'MISS0000014', 'BOOK0000015', 'NGAY0000016', 'TUYE0000017',
    'NEWU0000005', 'OTHU0000009', 'WAIT0000012', 'BKMU0000001'];
  for (const [width, height, one] of [[1280, 720, 35], [800, 900, 35], [390, 844, 44]]) {
    await page.setViewportSize({ width, height });
    await reload(page);
    await settled(page);
    // Điện thoại không vẽ dòng "Chờ tab Sheet": chỉ để xem ở máy tính.
    const shown = all.filter(container => width > 760 || container !== 'WAIT0000012');
    assert.deepEqual(await heights(page), Object.fromEntries(shown.map(container => [container, one])), `${width}px`);
  }
  await shot('moi-chuyen-mot-dong');
}, everyRow));

// Mã container để đối chiếu với giấy tờ: mất chữ số cuối thì hai mã khác nhau trông như một. Đầu mã chữ rộng (M, W) thì cột rộng theo.
test('số container luôn đủ chữ số, ở chuyến trong sổ lẫn dòng chờ, bảng vừa khung hay phải cuộn ngang', async () => withPage(async ({ page, world }) => {
  const read = () => page.evaluate(() => [...document.querySelectorAll('.trip-card :is(tr[data-row], tr.sheet-new, tr.sheet-conflict, tr.sheet-waiting, tr.booking-missing)')]
    .map(tr => tr.cells[1]).filter(td => td.scrollWidth > td.clientWidth || td.dataset.cutTitle).map(td => td.textContent.trim()));
  const width = () => page.evaluate(() => Math.round(document.querySelector('.ledger-head th:nth-child(2)').getBoundingClientRect().width));
  for (const size of [[1265, 560], [800, 900]]) {
    await page.setViewportSize({ width: size[0], height: size[1] });
    await reload(page);
    await settled(page);
    assert.deepEqual(await read(), [], `${size[0]}px: không ô nào bị cắt`);
  }
  assert.equal(await page.locator('.ledger-book.fee-over').count(), 1, 'cửa sổ 800px: bảng cuộn ngang, cột container ghim bên trái');
  const wide = await width();
  // Chỗ chừa khi tự cuộn tới ô đang gõ phải tính theo cột ghim đã rộng ra.
  assert.equal(await page.locator('.trip-body-scroll').evaluate(box => Math.round(Number.parseFloat(getComputedStyle(box).scrollPaddingLeft))), wide + 6);
  world.trips.at(-1).container = 'DEMU0000017';
  world.sheetSync.items.at(-1).container = 'DEMU0000009';
  await reload(page);
  await settled(page);
  assert.ok(await width() < wide, 'hết mã chữ rộng thì cột trở lại hẹp');
}, world => {
  everyRow(world);
  world.trips.at(-1).container = 'MWMU0000088';
  world.sheetSync.items.at(-1).container = 'WMWU0000099';
}));

// Dòng chờ cũng cao một dòng nên tuyến hay tên shipper dài bị cắt "…": người duyệt vẫn phải đọc được đủ chữ trước khi bấm Duyệt.
test('dòng chờ vào sổ có chữ dài: rê chuột hay Tab tới ô bị cắt là đọc đủ chữ', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1265, height: 720 });
  await reload(page);
  await settled(page);
  const waiting = '.trip-card :is(tr.sheet-new, tr.sheet-waiting, tr.sheet-conflict:not([data-row]))', tip = page.locator('#tip');
  assert.deepEqual(await page.locator(waiting).evaluateAll(rows => rows.map(tr => tr.offsetHeight)), [35, 35, 35]);
  const cut = page.locator(`${waiting}>td[data-cut-title]`), full = { shipper: LONG_SHIPPER, route: `${LONG_PLACE} → ${LONG_PLACE}` };
  assert.equal(await cut.count(), 6, 'ba dòng, mỗi dòng cắt Shipper và Tuyến');
  assert.deepEqual(await cut.evaluateAll(cells => cells.slice(0, 2).map(td => td.title)), [full.shipper, full.route], 'rê chuột: chữ của trình duyệt');
  await cut.first().focus();
  await page.keyboard.press('Tab');
  assert.equal(await tip.innerText(), full.route, 'Tab tới: ô chú thích của trang');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.matches('tr.sheet-new .sheet-row-approve')), true, 'Tab tiếp là nút Duyệt của dòng đó');
}, world => {
  everyRow(world);
  for (const row of [...world.sheetSync.items, ...world.sheetSync.waiting_items]) {
    if (row.existing_id === null) Object.assign(row, { origin: LONG_PLACE, destination: LONG_PLACE, shipper: LONG_SHIPPER });
  }
}));

test('nút Cần xử lý và chấm ở viên tháng đếm cùng một danh sách việc; lọc thì còn đúng các dòng đó', async () => withPage(async ({ page }) => {
  // Mỗi dòng của tháng giả có đúng một loại việc nên các số ở chú thích của viên tháng cộng lại bằng số trên nút.
  const title = await page.locator('.month-chip[data-month="2026-09"]').getAttribute('title');
  assert.deepEqual(title.split(', ').sort(), ['1 chuyến chờ kiểm', '2 chuyến chờ vào sổ', '3 chuyến khác Sheet', '3 chuyến thiếu giá']);
  assert.equal(await page.locator('.todo-filter').innerText(), 'Cần xử lý (9)');
  await page.locator('.todo-filter').click();
  assert.deepEqual(Object.keys(await heights(page)), ['OLDU0000001', 'PEND0000012', 'MISS0000014', 'BOOK0000015', 'NGAY0000016', 'TUYE0000017', 'NEWU0000005', 'OTHU0000009', 'BKMU0000001']);
}, everyRow));

test('khung khác Sheet: Enter mở, Esc chỉ đóng khung đối chiếu rồi trả tiêu điểm; ô vẫn sửa được và chép ra đúng chữ', async () => withPage(async ({ page, world }) => {
  const row = page.locator('tr[data-row="trip-17"]'), boxes = row.locator('.sheet-diff');
  // Shipper trống trên web: khung quanh dấu "—"; Nơi đi: khung quanh chữ. Số tiền của dòng đứng nguyên.
  assert.deepEqual(await boxes.allTextContents(), ['—', 'Nơi A']);
  assert.equal(await row.locator('.trip-amount').innerText(), '50.000.000');
  await boxes.last().focus();
  await page.keyboard.press('Enter');
  const detail = page.locator('.sheet-detail');
  assert.match(await detail.innerText(), /Vựa Mẫu[\s\S]*Nơi khác/);
  assert.deepEqual(await boxes.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-expanded'))), ['true', 'true']);
  assert.equal(await page.locator('td input.info-input, td input.money-input').count(), 0, 'Enter ở khung không mở ô sửa');
  await page.keyboard.press('Escape');
  assert.equal(await detail.count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement.matches('tr[data-row="trip-17"] .sheet-diff')), true);
  // Ngày có khung vẫn là ô sửa được: Enter ở ô mở ô nhập, Esc trả lại nguyên khung.
  const day = page.locator('tr[data-row="trip-16"] td[data-field="event_date"]');
  await day.focus();
  await page.keyboard.press('Enter');
  assert.equal(await day.locator('input').count() > 0, true);
  await page.keyboard.press('Escape');
  assert.equal(await day.locator('.sheet-diff').textContent(), '22/09/2026');
  await day.focus();
  // Gắn xong tai nghe rồi mới bấm: bấm trước khi gắn thì sự kiện đã qua và test chờ mãi (CI Ubuntu treo 23/12/2026).
  await page.evaluate(() => document.addEventListener('copy', event => { window.copied = event.clipboardData.getData('text/plain'); }, { once: true }));
  await page.keyboard.press('Control+C');
  await page.waitForFunction(() => window.copied !== undefined);
  assert.equal(await page.evaluate(() => window.copied), '22/09/2026');
  await settled(page);
  assert.deepEqual(posts(world), [], 'xem hai bên không ghi gì');
}, everyRow));

test('điện thoại: dòng khác Sheet ghi khác ở ô nào dưới số container, số tiền giữ nguyên; khung chi tiết nói tiền có đổi không', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  const line = id => page.locator(`tr[data-row="trip-${id}"]`);
  const read = id => line(id).evaluate(tr => [tr.querySelector('.ph-amt').innerText.trim(), ...tr.querySelector('.ph-cont').innerText.trim().split(/\n+/)]);
  assert.deepEqual(await read(16), ['50.000.000', 'NGAY0000016', 'khác Sheet: ngày']);
  assert.deepEqual(await read(17), ['50.000.000', 'TUYE0000017', 'khác Sheet: nơi đi, shipper']);
  assert.deepEqual(await read(15), ['—', 'BOOK0000015', 'Thiếu giá']);
  const note = async id => {
    await line(id).locator('.ph-date').click();
    const text = (await page.locator('.ph-sheet .ph-panel').innerText()).replace(/\s+/g, ' ');
    await page.keyboard.press('Escape');
    return text;
  };
  assert.match(await note(16), /Sheet ghi khác ở: ngày\. Sổ vẫn tính theo số đang hiện\./);
  assert.match(await note(17), /Sheet ghi khác ở: nơi đi, shipper\. Tiền không đổi\./);
  assert.match(await note(15), /Đơn giá booking 45,5 tr[\s\S]*Chưa có giá nên chưa tính vào nợ\./);
  assert.equal(await page.locator('.sheet-detail').count(), 0, 'điện thoại chỉ xem: bấm hàng không mở khung đối chiếu');
}, everyRow));
