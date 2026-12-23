/* Trình duyệt (Playwright): thế nào là rời ô ở Sổ khách. Luật chung: Enter, Tab hay rời ô là lưu, Esc trả lại (SO-GON-08 (4)).
 * - Ô ngày, hình thức, ghi chú của phiếu thu và ngày của phiếu cấn trừ: trước đó chỉ nghe Enter và Esc nên rời ô là mất chữ, không báo gì.
 * - Sang cửa sổ hay tab khác không phải rời ô: trước đó ô giá và ô chữ gửi luôn chữ đang gõ dở rồi đóng ô, phần gõ nốt không vào đâu cả.
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled, tripCell, legacyCell } = require('./so-khach-v7-browser-world');

const realDate = text => /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text);
// Hai lệnh sửa phiếu, kiểm version và dạng ngày như API thật. world.hold: giữ câu trả lời của lệnh kế tiếp tới khi test thả.
async function receiptRoutes(page, world) {
  const answer = (find, change) => async route => {
    const body = route.request().postDataJSON(), hold = world.hold;
    world.hold = null;
    world.requests.push({ path: new URL(route.request().url()).pathname, body });
    await hold?.done;
    if (body.expected_version !== world.version) return route.fulfill({ status: 409, json: { error: 'STALE_LEDGER', message: 'Sổ vừa đổi.' } });
    if (body.date !== undefined && !realDate(body.date)) return route.fulfill({ status: 422, json: { error: 'INVALID_DATE', message: 'Ngày không hợp lệ.' } });
    change(world.receipts.find(item => find(item, body)), body);
    world.version += 1;
    return route.fulfill({ json: { ok: true, version: world.version } });
  };
  await page.route('**/api/v7/receipts/meta', answer((item, body) => item.pid === body.pid, (item, body) => {
    for (const key of ['date', 'method', 'reference']) if (body[key] !== undefined) item[key] = body[key];
  }));
  await page.route('**/api/v7/offsets/date', answer((item, body) => item.offset_pair_id === body.offset_pair_id, (item, body) => { item.date = body.date; }));
  await page.route(url => url.pathname === '/api/v7/ledger' && url.searchParams.get('customer') === '2',
    route => route.fulfill({ json: { customer_id: 2, version: 4, receipts: [], outgoing_offsets: [] } }));
}
// Ba phiếu tháng 9/2026, PH-003 là cấn trừ với sổ 2; chuyến 11 chưa có giá; chuyến 13 ở tháng trước.
const withPage = (run, setup = () => {}) => openPage(run, world => {
  const paid = { method: 'THU TIỀN', amount_vnd: '7000000', voided_by_event: null, allocations: [{ month: '2026-09-01', kind: 'debt', amount_vnd: '7000000', superseded_by_event: null }] };
  world.todayMonth = '2026-09-01';
  world.receipts = [
    { ...paid, id: 1, pid: 'PH-001', date: '2026-09-11', reference: 'CK một' },
    { ...paid, id: 2, pid: 'PH-002', date: '2026-09-12', reference: 'CK hai', method: 'KHÁC' },
    { ...paid, id: 3, pid: 'PH-003', date: '2026-09-13', reference: null, method: 'CẤN TRỪ', offset_pair_id: 9, counterparty_customer_id: 2, counterparty_name: 'Khách Thử Hai' }];
  world.trips.push({ ...world.trips[0], id: 13, month: '2026-08-01', container: 'DEMU1234569', event_date: '2026-08-20' });
  Object.assign(world.trips[0], { unit_price_vnd: null, amount_vnd: null, is_missing_price: true });
  world.beforeOpen = page => receiptRoutes(page, world);
  setup(world);
});

const receipt = (page, pid, field) => page.locator(`.pay-row .receipt[data-pid="${pid}"][data-field="${field}"]`);
const price = page => page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]');
// Lệnh đã gửi, bỏ mã sổ, version và khóa chống gửi trùng.
const sent = world => posts(world).map(([path, body]) => [path.replace('/api/v7/', ''),
  Object.fromEntries(Object.entries(body).filter(([key]) => !/version$|^idempotency|^customer/.test(key)))]);
const later = () => { let release; const done = new Promise(resolve => { release = resolve; }); return { done, release }; };
// Chờ máy chủ giả nhận đủ số lệnh (lệnh đang bị giữ câu trả lời nên chưa dùng settled được).
async function arrived(world, count) {
  for (let turn = 0; turn < 40 && posts(world).length < count; turn++) await new Promise(done => setTimeout(done, 50));
  return posts(world).length;
}

// ---- 1. Ô của phiếu thu: rời ô là lưu ----
const CELLS = {
  'ghi chú': { pid: 'PH-001', field: 'reference', text: 'CK sửa', sent: ['receipts/meta', { pid: 'PH-001', reference: 'CK sửa' }] },
  'ngày thu': { pid: 'PH-001', field: 'date', text: '10/09/2026', sent: ['receipts/meta', { pid: 'PH-001', date: '2026-09-10' }] },
  'hình thức': { pid: 'PH-001', field: 'method', pick: 'ỨNG TRƯỚC', sent: ['receipts/meta', { pid: 'PH-001', method: 'ỨNG TRƯỚC' }] },
  'ngày cấn trừ': { pid: 'PH-003', field: 'date', text: '10/09/2026', sent: ['offsets/date', { offset_pair_id: 9, date: '2026-09-10' }] },
};
async function edit(page, { pid, field, text, pick }) {
  const cell = receipt(page, pid, field), box = cell.locator('.saved-receipt-input');
  await cell.click();
  if (pick) await box.selectOption(pick);
  else { await box.press('Control+A'); await page.keyboard.type(text); }
  return box;
}
const LEAVE = {
  'bấm chỗ trống': page => page.locator('.book-head').click({ position: { x: 5, y: 5 } }),
  'Tab': page => page.keyboard.press('Tab'),
  'bấm ô giá của chuyến': page => price(page).click(),
  'bấm cùng ô của phiếu khác': (page, field) => receipt(page, 'PH-002', field).click(),
  'bấm sang tháng khác': page => page.locator('.month-chip[data-month="2026-08"]').click(),
};
const pairs = [...Object.keys(CELLS).map(name => [name, 'bấm chỗ trống']),
  ...Object.keys(LEAVE).slice(1).map(way => ['ghi chú', way]), ['ngày cấn trừ', 'bấm cùng ô của phiếu khác']];
for (const [name, way] of pairs) {
  test(`phiếu thu, sửa ${name} rồi ${way}: lưu đúng một lần, không để lại ô nhập`, async () => withPage(async ({ page, world }) => {
    const box = await edit(page, CELLS[name]);
    await LEAVE[way](page, CELLS[name].field);
    await settled(page);
    assert.deepEqual(sent(world), [CELLS[name].sent]);
    assert.equal(await box.count(), 0);
  }));
}

for (const name of ['ghi chú', 'ngày cấn trừ']) {
  test(`phiếu thu, mở ô ${name} mà không sửa gì rồi bấm chỗ trống: đóng ô, không gửi lệnh`, async () => withPage(async ({ page, world }) => {
    const cell = receipt(page, CELLS[name].pid, CELLS[name].field), before = await cell.innerText();
    await cell.click();
    await cell.locator('.saved-receipt-input').waitFor();
    await LEAVE['bấm chỗ trống'](page);
    await settled(page);
    assert.deepEqual([sent(world), await cell.locator('.saved-receipt-input').count(), await cell.innerText()], [[], 0, before]);
  }));

  test(`phiếu thu, sửa ${name} rồi Esc: trả chữ cũ, bấm chỗ khác cũng không gửi lệnh`, async () => withPage(async ({ page, world }) => {
    const cell = receipt(page, CELLS[name].pid, CELLS[name].field), before = await cell.innerText();
    await edit(page, CELLS[name]);
    await page.keyboard.press('Escape');
    await LEAVE['bấm chỗ trống'](page);
    await settled(page);
    assert.deepEqual([sent(world), await cell.locator('.saved-receipt-input').count(), await cell.innerText()], [[], 0, before]);
  }));
}

for (const name of ['ngày thu', 'ngày cấn trừ']) {
  test(`phiếu thu, gõ sai ${name} rồi bấm chỗ trống: ngày không đổi, ô còn nguyên chữ kèm lý do`, async () => withPage(async ({ page, world }) => {
    const box = await edit(page, { ...CELLS[name], text: '31/02/2026' });
    await LEAVE['bấm chỗ trống'](page);
    await settled(page);
    assert.deepEqual(world.receipts.map(item => item.date), ['2026-09-11', '2026-09-12', '2026-09-13']);
    assert.equal(await box.inputValue(), '31/02/2026');
    assert.notEqual((await receipt(page, CELLS[name].pid, 'date').locator('.receipt-date-error').innerText()).trim(), '', 'phải nói vì sao chưa lưu');
  }));
}

// Lệnh sửa phiếu ghi xong là sổ vẽ lại ngay: chữ đang gõ ở ô kế không được mất theo.
const NEXT = {
  'ghi chú phiếu dưới': { cell: page => receipt(page, 'PH-002', 'reference'), half: 'CK ha', rest: 'i sửa', sent: ['receipts/meta', { pid: 'PH-002', reference: 'CK hai sửa' }] },
  'đơn giá chuyến': { cell: price, half: '4500000', rest: '0', sent: ['trips/price', { trip_id: 11, unit_price_vnd: '45000000', other_fee_vnd: null }] },
};
for (const [name, next] of Object.entries(NEXT)) {
  test(`sửa ghi chú phiếu, bấm thẳng sang ${name} gõ tiếp, lệnh trước ghi xong giữa lúc gõ: lưu đủ cả hai`, async () => withPage(async ({ page, world }) => {
    const reply = world.hold = later();
    await edit(page, CELLS['ghi chú']);
    await next.cell(page).click();
    assert.equal(await arrived(world, 1), 1, 'bấm sang ô khác là lưu ô trước');
    await page.keyboard.press('Control+A');
    await page.keyboard.type(next.half);
    reply.release();
    await settled(page);
    await page.keyboard.type(next.rest);
    await page.keyboard.press('Enter');
    await settled(page);
    assert.deepEqual(sent(world), [CELLS['ghi chú'].sent, next.sent]);
    assert.equal(world.receipts[0].reference, 'CK sửa');
  }));
}

test('Enter lưu ghi chú phiếu trên rồi gõ ngay ghi chú phiếu dưới: sổ vẽ lại thì chữ đang gõ còn trong ô hoặc được báo Chưa lưu', async () => withPage(async ({ page, world }) => {
  const reply = world.hold = later();
  await edit(page, CELLS['ghi chú']);
  await page.keyboard.press('Enter');
  assert.equal(await arrived(world, 1), 1);
  await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK gõ dở' });
  reply.release();
  await settled(page);
  assert.equal(sent(world).length, 1, 'vẽ lại không phải rời ô');
  assert.equal(await page.evaluate(text => [...document.querySelectorAll('.saved-receipt-input')].some(input => input.value === text)
    || document.body.innerText.includes(`Chưa lưu "${text}"`), 'CK gõ dở'), true, 'chữ đang gõ mất mà không báo gì');
}));

// ---- 2. Sang cửa sổ khác không phải rời ô ----
// Đo 23/12/2026 bằng Chromium đầy đủ chạy ẩn, đổi tab và thu nhỏ cửa sổ thật: ô đang gõ nhận change (nếu chữ đã đổi) rồi blur, lúc đó
// document.hasFocus() đã là false mà ô vẫn là document.activeElement; quay lại thì gõ tiếp được. Playwright giữ trang luôn có tiêu điểm nên
// ở đây dựng lại đúng trạng thái đó, giữ hasFocus() = false tới lúc quay lại.
const goAway = page => page.evaluate(() => {
  const box = document.activeElement;
  document.hasFocus = () => false;
  if (box.value !== box.defaultValue) box.dispatchEvent(new Event('change', { bubbles: true }));
  box.dispatchEvent(new FocusEvent('blur'));
  window.dispatchEvent(new FocusEvent('blur'));
});
const comeBack = page => page.evaluate(() => {
  delete document.hasFocus;
  window.dispatchEvent(new FocusEvent('focus'));
  document.activeElement.dispatchEvent(new FocusEvent('focus'));
});
async function switchWindow(page) {
  await goAway(page);
  await settled(page);
}
const TYPED = {
  'đơn giá chuyến': { cell: price, half: '4500000', rest: '0', sent: ['trips/price', { trip_id: 11, unit_price_vnd: '45000000', other_fee_vnd: null }] },
  // Dưới 1 triệu thì rời ô có câu hỏi đơn vị: sang cửa sổ khác cũng chưa được hỏi, vì số còn đang gõ.
  'đơn giá mới gõ tới số dưới 1 triệu': { cell: price, half: '450000', rest: '00', sent: ['trips/price', { trip_id: 11, unit_price_vnd: '45000000', other_fee_vnd: null }] },
  'đơn giá dòng sổ gốc': { cell: page => legacyCell(page, 21, 'unit_price_vnd'), half: '4500000', rest: '0', sent: ['legacy/edit', { legacy_row_id: 21, field: 'unit_price_vnd', value: '45000000' }] },
  'nơi đi': { cell: page => tripCell(page, 'origin'), half: 'Kho Thử', rest: ' Hai', sent: ['trips/info', { trip_id: 11, field: 'origin', value: 'Kho Thử Hai' }] },
  'số container': { cell: page => tripCell(page, 'container'), half: 'DEMU12345', rest: '99', sent: ['trips/info', { trip_id: 11, field: 'container', value: 'DEMU1234599' }] },
  'ghi chú phiếu thu': { cell: page => receipt(page, 'PH-001', 'reference'), half: 'CK', rest: ' sửa', sent: CELLS['ghi chú'].sent },
  'ngày cấn trừ': { cell: page => receipt(page, 'PH-003', 'date'), half: '10/09/', rest: '2026', sent: CELLS['ngày cấn trừ'].sent },
};
for (const [name, { cell, half, rest, sent: want }] of Object.entries(TYPED)) {
  test(`${name}: gõ dở rồi sang cửa sổ khác thì chưa gửi gì, chưa hỏi gì; quay lại gõ nốt rồi Enter thì lưu một lần đủ chữ`, async () => withPage(async ({ page, world }) => {
    await cell(page).click();
    await cell(page).locator('input').press('Control+A');
    await page.keyboard.type(half);
    await switchWindow(page);
    assert.deepEqual(sent(world), [], 'gửi chữ gõ dở');
    assert.equal(await page.locator('.price-ask').count(), 0);
    await comeBack(page);
    await page.keyboard.type(rest);
    await page.keyboard.press('Enter');
    await settled(page);
    assert.deepEqual(sent(world), [want]);
  }));
}

for (const [name, cell, text, want] of [
  ['đơn giá', price, '45000000', TYPED['đơn giá chuyến'].sent],
  ['nơi đi', page => tripCell(page, 'origin'), 'Kho Thử Hai', TYPED['nơi đi'].sent]]) {
  test(`mở ô ${name}, chưa gõ gì đã sang cửa sổ khác để xem số: quay lại gõ được luôn, bấm chỗ khác thì lưu`, async () => withPage(async ({ page, world }) => {
    await cell(page).click();
    await cell(page).locator('input').press('Control+A');
    await switchWindow(page);
    await comeBack(page);
    await page.keyboard.type(text);
    await LEAVE['bấm chỗ trống'](page);
    await settled(page);
    assert.deepEqual(sent(world), [want]);
  }));
}
