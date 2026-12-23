/* Trình duyệt (Playwright): nhãn "Tính 2 lần?" ở hai dòng cùng số container, cùng ngày mà đều đang tính tiền, và chỗ của chúng trong "Cần xử lý"
 * (TINH-2-LAN-01). Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, settled, posts } = require('./so-khach-v7-browser-world');

const DAY = '2026-09-18';
// Tháng 9 có một cặp trùng thật (12, 13); các dòng còn lại mỗi dòng thiếu đúng một điều kiện nên không được nhắc. Chuyến 20 cùng ngày với
// chuyến 12 nhưng nằm ở khối tháng 8.
function pairs(world) {
  world.todayMonth = '2026-09-01';
  const base = world.trips[0];
  const trip = (id, container, day = DAY, more = {}) => ({ ...base, id, container, event_date: day, fee_lines: [], ...more });
  world.trips.push(trip(12, 'TWIU0000012'), trip(13, 'twiu 0000012'),
    trip(14, 'DAYU0000014'), trip(15, 'DAYU0000014', '2026-09-19'),                                                      // khác ngày
    trip(16, 'NOPU0000016'), trip(17, 'NOPU0000016', DAY, { unit_price_vnd: null, amount_vnd: null, is_missing_price: true }),   // một dòng chưa tính tiền
    trip(18, 'XE CHUNG'), trip(19, 'XE CHUNG'),                                                                          // không phải số container
    trip(21, 'REJU0000021'), trip(22, 'REJU0000021', DAY, { status: 'rejected', amount_vnd: null }));                    // dòng kia đã loại
}
const marked = page => page.locator('.trip-card .twice-mark').evaluateAll(list => list.map(mark => mark.closest('tr').dataset.row));

test('chỉ hai dòng cùng container, cùng ngày, đều có tiền mang nhãn; nút Cần xử lý lọc đúng hai dòng đó', async () => withPage(async ({ page, world, shot }) => {
  assert.deepEqual(await marked(page), ['trip-12', 'trip-13']);
  const mark = page.locator('[data-row="trip-12"] .twice-mark');
  assert.equal(await mark.innerText(), 'Tính 2 lần?');
  const beside = await page.locator('[data-row="trip-13"] td').first().innerText();
  assert.match(await mark.getAttribute('data-tip'), new RegExp(`^Cùng cont, cùng ngày với dòng ${beside.trim()}: [\\d.]+ đ\\n`));
  assert.match(await mark.getAttribute('aria-label'), /^Tính 2 lần\? /);
  // Nhãn không đè lên tuyến, không làm dòng cao thêm.
  const box = await page.locator('[data-row="trip-12"]').evaluate(row => {
    const at = node => node.getBoundingClientRect(), cell = row.querySelector('.route-cell');
    return { height: row.offsetHeight, gap: at(cell.querySelector('.twice-mark')).left - at(cell.querySelector('.route-in')).right, cut: at(cell).right - at(cell.querySelector('.twice-mark')).right };
  });
  assert.equal(box.height, 35);
  assert.ok(box.gap >= 0 && box.cut >= 0, JSON.stringify(box));
  assert.equal(await page.locator('.todo-filter').innerText(), 'Cần xử lý (4)', 'hai dòng trùng và hai dòng thiếu giá');
  await page.locator('.todo-filter').click();
  assert.deepEqual(await page.locator('.trip-card tr.todo-row').evaluateAll(rows => rows.map(row => row.dataset.row).sort()), ['legacy-21', 'trip-12', 'trip-13', 'trip-17']);
  await shot('tinh-hai-lan');
  // Bấm nhãn thì sang dòng kia; chỉ nhắc, không gửi lệnh nào.
  await mark.click();
  assert.equal(await page.evaluate(() => document.activeElement.closest('tr')?.dataset.row), 'trip-13');
  assert.equal(posts(world).length, 0);
}, pairs));

test('sửa ngày một dòng thì hết nhắc ngay; cặp nằm ở hai tháng thì bấm nhãn sang tháng kia', async () => withPage(async ({ page, world }) => {
  world.trips.find(row => row.id === 13).event_date = '2026-09-20';
  await reload(page);
  await settled(page);
  assert.deepEqual(await marked(page), []);
  world.trips.find(row => row.id === 13).event_date = DAY;
  world.trips.find(row => row.id === 13).month = '2026-08-01';
  await reload(page);
  await settled(page);
  assert.deepEqual(await marked(page), ['trip-12']);
  assert.match(await page.locator('.twice-mark').getAttribute('data-tip'), /với một dòng ở T8\/2026/);
  await page.locator('.twice-mark').click();
  await page.waitForFunction(() => document.activeElement.closest('tr')?.dataset.row === 'trip-13');
  assert.deepEqual(await marked(page), ['trip-13']);
}, pairs));

test('dòng sổ gốc cũng được nhắc, số tiền trong lời nhắc là Thành tiền gồm VAT; điện thoại ghi dưới số container và trong khung chi tiết', async () => withPage(async ({ page }) => {
  const paid = (await page.locator('tr.legacy:has(.twice-mark) td.num').last().innerText()).trim();
  assert.match(paid, /^100\.200\.000/, 'có VAT 8% trên đơn giá');
  assert.ok((await page.locator('[data-row="trip-30"] .twice-mark').getAttribute('data-tip')).includes(`: ${paid.split(/\s/)[0]} đ\n`));
  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  await settled(page);
  const row = page.locator('tr.legacy:has(.twice-mark)');
  assert.equal(await row.count(), 1);
  assert.match(await row.locator('.ph-why').innerText(), /tính 2 lần\?/i);
  await row.locator('.ph-cont').click();
  assert.match(await page.locator('.ph-sheet, #chuyen-chi-tiet, [role="dialog"]').filter({ hasText: 'Cùng số container' }).first().innerText(), /Thừa thì xóa một dòng, sai ngày thì sửa ngày/);
}, world => {
  world.todayMonth = '2026-09-01';
  world.vat = [{ from_month: '2026-09-01', base: 'price', rate_pct: 8 }];
  const old = world.legacy.find(row => row.id === 22);
  old.vat_vnd = '7200000';
  world.trips.push({ ...world.trips[0], id: 30, container: old.current.container, event_date: old.current.event_date, month: old.current.month ?? old.month });
}));
