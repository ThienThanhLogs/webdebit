/* Trình duyệt (Playwright) cho Hoàn tác ở dòng mờ của tháng cũ (specs/so-khach-loi-nhap.md mục 2: `on.undo(addr, iso)`).
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, tripCell, legacyCell, posts, viewMonth, settled, readQuestion } = require('./so-khach-v7-browser-world');

const open = world => { world.locks.push({ month: '2026-07-01', locked: false }, { month: '2026-08-01', locked: false }); };
const sent = world => posts(world).filter(([, body]) => body.field === 'event_date').map(([, body]) => `${body.trip_id ?? body.legacy_row_id} ${body.value}`);   // dòng và ngày
// Đổi ngày sang tháng khác ở ô đang hiện rồi bấm Chuyển: sổ theo dòng sang tháng mới.
async function move(page, cell, typed, month) {
  await cell.click();
  await page.locator('.info-input').fill(typed);
  await page.keyboard.press('Enter');
  await readQuestion(page);
  await page.locator('.move-ask .move-yes').click();
  await page.locator(`#thang-${month} tr.moved`).first().waitFor();
  await settled(page);
}
const ghost = (page, month) => page.locator(`#thang-${month} tr.ghost:not(.by-sheet)`);
const ghostText = async (page, month) => { await viewMonth(page, month); return (await ghost(page, month).allInnerTexts()).join(' | '); };
async function undo(page, month) {
  await viewMonth(page, month);
  await ghost(page, month).locator('.ghost-undo').click();
  await settled(page);
}
// Tháng 9 -> 8 -> 7: hai dòng mờ, mỗi dòng in ngày của nó và cùng chỉ sang tháng dòng đang nằm.
async function twice(page) {
  await move(page, tripCell(page, 'event_date'), '20/08/2026', '2026-08');
  await move(page, tripCell(page, 'event_date'), '10/07/2026', '2026-07');
  assert.match(await ghostText(page, '2026-09'), /ngày cũ 15\/09\/2026\) đã chuyển sang tháng 7\/2026/);
  assert.match(await ghostText(page, '2026-08'), /ngày cũ 20\/08\/2026\) đã chuyển sang tháng 7\/2026/);
}

test('hai dòng mờ, Hoàn tác dòng mới trước: mỗi lần về đúng ngày dòng đó in, dòng kia còn bấm được', async () => withPage(async ({ page, world }) => {
  await twice(page);
  await undo(page, '2026-08');
  assert.equal(sent(world).at(-1), '11 2026-08-20');
  assert.equal(await ghostText(page, '2026-08'), '');
  assert.match(await ghostText(page, '2026-09'), /ngày cũ 15\/09\/2026\) đã chuyển sang tháng 8\/2026/);
  await undo(page, '2026-09');
  assert.equal(sent(world).at(-1), '11 2026-09-15');
  assert.equal(await page.locator('.ghost, tr.moved').count(), 0);
}, open));

test('hai dòng mờ, Hoàn tác dòng cũ trước: dòng kia còn đó và đưa chuyến về đúng ngày nó in', async () => withPage(async ({ page, world }) => {
  await twice(page);
  await undo(page, '2026-09');
  assert.equal(sent(world).at(-1), '11 2026-09-15');
  assert.equal(await ghostText(page, '2026-09'), '');
  assert.match(await ghostText(page, '2026-08'), /ngày cũ 20\/08\/2026\) đã chuyển sang tháng 9\/2026/);
  await undo(page, '2026-08');
  assert.equal(sent(world).at(-1), '11 2026-08-20');
  assert.equal(await page.locator('#thang-2026-08 .info-edit[data-kind="trip"][data-field="event_date"]').innerText(), '20/08/2026');
}, open));

test('sau Hoàn tác, sổ hiện tháng dòng vừa về, kể cả khi tháng kia còn dòng khác', async () => withPage(async ({ page }) => {
  await move(page, tripCell(page, 'event_date'), '20/08/2026', '2026-08');
  await viewMonth(page, '2026-09');
  await move(page, legacyCell(page, 21, 'event_date'), '21/08/2026', '2026-08');
  await viewMonth(page, '2026-09');
  await ghost(page, '2026-09').filter({ hasText: 'ngày cũ 15/09/2026' }).locator('.ghost-undo').click();
  await settled(page);
  assert.equal(await page.locator('.month-chip[aria-current="true"]').getAttribute('data-month'), '2026-09');
  assert.equal(await tripCell(page, 'event_date').innerText(), '15/09/2026');
}, open));

// Dòng sổ gốc có ô ngày trống: không có ngày nào để đưa về.
const undated = world => { open(world); world.legacy[0].current.event_date = null; world.legacy[0].display.date = ''; };
test('dòng sổ gốc chưa có ngày vừa sang tháng khác: dòng mờ đọc được và không có Hoàn tác; lần đổi sau vẫn hoàn tác được', async () => withPage(async ({ page, world }) => {
  await move(page, legacyCell(page, 21, 'event_date'), '20/08/2026', '2026-08');
  assert.match(await ghostText(page, '2026-09'), /OLDU0000001 \(trước đó chưa có ngày\) đã chuyển sang tháng 8\/2026/);
  assert.equal(await ghost(page, '2026-09').locator('.ghost-undo').count(), 0);
  await viewMonth(page, '2026-08');
  await move(page, legacyCell(page, 21, 'event_date'), '10/07/2026', '2026-07');
  assert.match(await ghostText(page, '2026-09'), /\(trước đó chưa có ngày\) đã chuyển sang tháng 7\/2026/);
  assert.equal(await ghost(page, '2026-09').locator('.ghost-undo').count(), 0);
  await undo(page, '2026-08');
  assert.deepEqual(sent(world), ['21 2026-08-20', '21 2026-07-10', '21 2026-08-20']);
}, undated));

test('dòng sổ gốc: sửa thêm ngày trong tháng mới rồi Hoàn tác thì về đúng ngày dòng mờ in', async () => withPage(async ({ page, world }) => {
  await move(page, legacyCell(page, 21, 'event_date'), '20/08/2026', '2026-08');
  await legacyCell(page, 21, 'event_date').click();
  await page.locator('.info-input').fill('22/08/2026');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.match(await ghostText(page, '2026-09'), /ngày cũ 02\/09\/2026/);
  await undo(page, '2026-09');
  assert.deepEqual(sent(world), ['21 2026-08-20', '21 2026-08-22', '21 2026-09-02']);
  assert.equal(await page.locator('.ghost, tr.moved').count(), 0);
}, open));
