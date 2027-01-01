/* Trình duyệt (Playwright): thế nào là rời ô ở Sổ khách. Luật chung: Enter, Tab hay rời ô là lưu, Esc trả lại (SO-GON-08 (4)).
 * - Ô ngày, hình thức, ghi chú của phiếu thu và ngày của phiếu cấn trừ: trước đó chỉ nghe Enter và Esc nên rời ô là mất chữ, không báo gì.
 * - Sang cửa sổ hay tab khác không phải rời ô: trước đó ô giá và ô chữ gửi luôn chữ đang gõ dở rồi đóng ô, phần gõ nốt không vào đâu cả.
 *   Chữ gõ dở còn trong ô thì đóng tab phải hỏi, và lần tự cập nhật không được xóa nó.
 * - Ngày của phiếu sang tháng khác thì hỏi trước (PHIEU-ROI-O-01): trước đó gõ nhầm tháng là tiền sang tháng khác, không hỏi gì.
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled, tripCell, legacyCell, nhapLoi } = require('./so-khach-v7-browser-world');

const realDate = text => /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text);
// Hai lệnh sửa phiếu, kiểm version và dạng ngày như API thật. world.hold: giữ câu trả lời của lệnh kế tiếp tới khi test thả.
// world.refuse: từ chối lệnh kế tiếp bằng thân lỗi này.
async function receiptRoutes(page, world) {
  const answer = (find, change) => async route => {
    const body = route.request().postDataJSON(), hold = world.hold;
    world.hold = null;
    world.requests.push({ path: new URL(route.request().url()).pathname, body });
    await hold?.done;
    const refuse = world.refuse;
    world.refuse = null;
    if (refuse) return route.fulfill({ status: 422, json: refuse });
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
// Lệnh đổi đơn giá chuyến 11. Đường nhập mới: mang số đã thấy (chưa có giá, tháng 9), không mang phụ phí.
const GIA = value => ['trips/price', { trip_id: 11, unit_price_vnd: value, ...(nhapLoi ? { saw: { state: 'null', month: '2026-09' } } : { other_fee_vnd: null }) }];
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
  'đơn giá chuyến': { cell: price, half: '4500000', rest: '0', sent: GIA('45000000') },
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
// Lúc đó ":focus" cũng thôi khớp dù ô vẫn là activeElement (đo lại 25/12/2026), nên querySelector ở đây bỏ mọi vế ":focus".
const goAway = page => page.evaluate(() => {
  const box = document.activeElement, find = Element.prototype.querySelector;
  document.hasFocus = () => false;
  window.findAsUsual = find;
  Element.prototype.querySelector = function (selector) {
    return find.call(this, selector.split(',').filter(part => !/:focus(?![-\w])/.test(part)).join(',') || 'khong-co');
  };
  if (box.value !== box.defaultValue) box.dispatchEvent(new Event('change', { bubbles: true }));
  box.dispatchEvent(new FocusEvent('blur'));
  window.dispatchEvent(new FocusEvent('blur'));
});
const comeBack = page => page.evaluate(() => {
  delete document.hasFocus;
  Element.prototype.querySelector = window.findAsUsual;
  window.dispatchEvent(new FocusEvent('focus'));
  document.activeElement.dispatchEvent(new FocusEvent('focus'));
});
async function switchWindow(page) {
  await goAway(page);
  await settled(page);
}
const TYPED = {
  'đơn giá chuyến': { cell: price, half: '4500000', rest: '0', sent: GIA('45000000') },
  // Dưới 1 triệu thì rời ô có câu hỏi đơn vị: sang cửa sổ khác cũng chưa được hỏi, vì số còn đang gõ.
  'đơn giá mới gõ tới số dưới 1 triệu': { cell: price, half: '450000', rest: '00', sent: GIA('45000000') },
  'đơn giá dòng sổ gốc': { cell: page => legacyCell(page, 21, 'unit_price_vnd'), half: '4500000', rest: '0',
    sent: ['legacy/edit', { legacy_row_id: 21, field: 'unit_price_vnd', value: '45000000', ...(nhapLoi ? { saw: { state: 'null', counted: '0', month: '2026-09' } } : {}) }] },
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

// Máy hay người khác vừa ghi sổ này trong lúc cửa sổ web nằm cạnh cửa sổ khác: sổ không được vẽ đè ô đang gõ dở.
for (const name of ['đơn giá chuyến', 'ghi chú phiếu thu']) {
  test(`${name}: gõ dở, sang cửa sổ khác, sổ có bản mới: chữ còn nguyên trong ô`, async () => withPage(async ({ page, world }) => {
    const { cell, half } = TYPED[name];
    await cell(page).click();
    await cell(page).locator('input').press('Control+A');
    await page.keyboard.type(half);
    await switchWindow(page);
    world.version += 1;
    world.trips[0].origin = 'Nơi mới';
    const reads = world.reads;
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers: null } })));
    await page.waitForTimeout(700);   // trang chờ 300 ms rồi mới đọc; không có tín hiệu nào cho "đã quyết định không đọc"
    await settled(page);
    assert.deepEqual([await cell(page).locator('input').inputValue(), world.reads], [half, reads]);
  }));
}

// ---- 3. Đóng tab hay tải lại khi còn chữ gõ dở ----
const asksToLeave = page => page.evaluate(() => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
});
for (const [name, { cell, half }] of Object.entries(TYPED)) {
  test(`${name}: đóng tab khi gõ dở thì hỏi, chưa gõ gì hay đã Esc thì không`, async () => withPage(async ({ page }) => {
    await cell(page).click();
    assert.equal(await asksToLeave(page), false, 'mới mở ô');
    await cell(page).locator('input').press('Control+A');
    await page.keyboard.type(half);
    assert.equal(await asksToLeave(page), true, 'đang gõ dở');
    await goAway(page);
    assert.equal(await asksToLeave(page), true, 'đã sang cửa sổ khác');
    await comeBack(page);
    await page.keyboard.press('Escape');
    assert.equal(await asksToLeave(page), false, 'đã Esc');
  }));
}
test('hình thức phiếu thu: đổi mà chưa rời ô thì đóng tab phải hỏi', async () => withPage(async ({ page }) => {
  await receipt(page, 'PH-002', 'method').click();
  assert.equal(await asksToLeave(page), false);
  await receipt(page, 'PH-002', 'method').locator('select').selectOption('ỨNG TRƯỚC');
  assert.equal(await asksToLeave(page), true);
}));

// ---- 4. Ngày sang tháng khác: hỏi trước ----
const MOVED = {
  'ngày thu': { pid: 'PH-001', what: 'phiếu 7.000.000 đ', both: '', old: '11/09/2026', sent: ['receipts/meta', { pid: 'PH-001', date: '2026-08-11' }], done: /Đã chuyển phiếu 7\.000\.000 đ sang tháng 8\/2026/ },
  'ngày cấn trừ': { pid: 'PH-003', what: 'khoản cấn trừ 7.000.000 đ', both: ' ở cả hai sổ', old: '13/09/2026', sent: ['offsets/date', { offset_pair_id: 9, date: '2026-08-11' }], done: /Đã đổi ngày cấn trừ PH-003 sang 11\/08\/2026/ },
};
const question = page => page.locator('.pay-list .move-ask');
// Chỉ Enter đưa con trỏ tới Giữ ngày cũ. Rời ô bằng Tab hay chuột thì con trỏ ở yên chỗ người dùng vừa tới: số gõ tiếp là của chỗ đó (thẻ v411).
const standing = page => page.evaluate(() => {
  const el = document.activeElement;
  return el === document.body ? 'không ô nào' : el.matches('.move-no') ? 'Giữ ngày cũ' : el.closest('.pay-row') ? 'ô kế của phiếu'
    : el.closest('td[data-trip]') ? 'ô giá' : el.matches('.month-chip') ? 'viên tháng' : el.className;
});
const STANDS = { Enter: 'Giữ ngày cũ', Tab: 'ô kế của phiếu', 'bấm chỗ trống': 'không ô nào', 'bấm ô giá của chuyến': 'ô giá', 'bấm sang tháng khác': 'viên tháng' };
for (const [name, { pid, what, both, old, sent: want, done }] of Object.entries(MOVED)) {
  const moveTo8 = page => edit(page, { pid, field: 'date', text: '11/08/2026' });
  const LEAVES = { ...LEAVE, Enter: page => page.keyboard.press('Enter') };
  for (const [way, stands] of Object.entries(STANDS)) {
    test(`${name} sang tháng khác rồi ${way}: hỏi trước, chưa gửi gì, con trỏ ở: ${stands}`, async () => withPage(async ({ page, world }) => {
      await moveTo8(page);
      await LEAVES[way](page);
      await settled(page);
      assert.equal((await question(page).innerText()).replace(/\s+/g, ' ').trim(),
        `Ngày 11/08/2026 thuộc tháng 8/2026. Chuyển ${what} sang tháng 8/2026${both}? Giữ ngày cũ (${old}) Chuyển sang tháng 8/2026`);
      assert.deepEqual(sent(world), []);
      assert.equal(await standing(page), stands);
      assert.equal(await receipt(page, pid, 'date').locator('.saved-receipt-input').inputValue(), '11/08/2026');
    }));
  }
  test(`${name} sang tháng khác rồi bấm ô giá của chuyến, gõ giá: giá được ghi; câu hỏi và ngày đã gõ còn nguyên, trả lời sau vẫn được`, async () => withPage(async ({ page, world }) => {
    await moveTo8(page);
    await LEAVE['bấm ô giá của chuyến'](page);
    await page.keyboard.type('72000000');
    await page.keyboard.press('Enter');
    await settled(page);
    assert.deepEqual(sent(world), [GIA('72000000')]);
    assert.deepEqual([await question(page).count(), await receipt(page, pid, 'date').locator('.saved-receipt-input').inputValue()], [1, '11/08/2026']);
    await question(page).locator('.move-yes').click();
    await settled(page);
    assert.deepEqual(sent(world).at(-1), want);
  }));
  for (const [way, act] of [['Giữ ngày cũ', page => question(page).locator('.move-no').click()], ['Esc', page => page.keyboard.press('Escape')],
    ['Enter lần nữa theo đà', page => page.keyboard.press('Enter')]]) {
    test(`${name} sang tháng khác, trả lời ${way}: ngày cũ còn nguyên, không gửi lệnh`, async () => withPage(async ({ page, world }) => {
      await moveTo8(page);
      await page.keyboard.press('Enter');
      await act(page);
      await settled(page);
      assert.deepEqual([sent(world), await question(page).count(), await receipt(page, pid, 'date').textContent()], [[], 0, old]);
      assert.equal(await page.evaluate(() => document.activeElement.dataset.pid), pid, 'tiêu điểm về ô ngày');
    }));
  }
  test(`${name} sang tháng khác, bấm Chuyển: gửi một lệnh, phiếu nằm ở tháng mới`, async () => withPage(async ({ page, world, shot }) => {
    await moveTo8(page);
    await LEAVE['bấm chỗ trống'](page);
    await shot(`hoi-doi-thang-${pid}`);
    await question(page).locator('.move-yes').click();
    await settled(page);
    assert.deepEqual(sent(world), [want]);
    assert.match(await page.locator('.live-notice').innerText(), done);
    assert.deepEqual([await question(page).count(), await receipt(page, pid, 'date').count()], [0, 0]);
    await LEAVE['bấm sang tháng khác'](page);
    assert.equal(await receipt(page, pid, 'date').textContent(), '11/08/2026');
  }));
  test(`${name} sang tháng khác, máy chủ từ chối: chữ còn trong ô kèm lý do, ngày của sổ không đổi`, async () => withPage(async ({ page, world }) => {
    await moveTo8(page);
    await page.keyboard.press('Enter');
    world.refuse = { error: 'OFFSET_NOT_FOUND', message: 'Lý do thử.' };
    await question(page).locator('.move-yes').click();
    await settled(page);
    const box = receipt(page, pid, 'date').locator('.saved-receipt-input');
    assert.equal(await box.inputValue(), '11/08/2026');
    assert.match(await receipt(page, pid, 'date').locator('.receipt-date-error').innerText(), /Lý do thử|Không tìm thấy cặp cấn trừ/);
    assert.equal(world.receipts.find(item => item.pid === pid).date, old.split('/').reverse().join('-'));
  }));
}
// Dải hỏi hiện ngay dưới con trỏ: đo 25/12/2026, bấm chậm hai lần cùng một chỗ thì 30 trên 252 chỗ chuyển luôn phiếu sang tháng khác.
test('rời ô ngày bằng chuột, bấm lại đúng chỗ đó: không phải lời đồng ý; dời con trỏ rồi bấm mới chuyển', async () => withPage(async ({ page, world }) => {
  await edit(page, { pid: 'PH-001', field: 'date', text: '11/08/2026' });
  await page.keyboard.press('Enter');
  const spots = {};
  for (const name of ['move-yes', 'move-no']) {
    const box = await question(page).locator(`.${name}`).boundingBox();
    spots[name] = [box.x + box.width / 2, box.y + box.height / 2];
  }
  await page.keyboard.press('Escape');
  for (const spot of Object.values(spots)) {
    await edit(page, { pid: 'PH-001', field: 'date', text: '11/08/2026' });
    await page.mouse.click(...spot);
    await question(page).waitFor();
    await page.mouse.click(...spot);
    await page.mouse.click(...spot);
    await settled(page);
    assert.deepEqual([sent(world), await question(page).count()], [[], 1], 'còn hỏi, chưa gửi gì');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'move-no');
    if (spot === spots['move-no']) break;
    await page.keyboard.press('Escape');
  }
  await page.mouse.move(5, 5);
  await question(page).locator('.move-yes').click();
  await settled(page);
  assert.deepEqual(sent(world), [MOVED['ngày thu'].sent]);
}));
test('đang hỏi đổi tháng, gõ phím theo đà: Tab, chữ đều ở nút giữ ngày cũ; phải → rồi Enter mới chuyển', async () => withPage(async ({ page, world }) => {
  await edit(page, { pid: 'PH-001', field: 'date', text: '11/08/2026' });
  for (const key of ['Enter', 'Tab', 'Tab', '5', 'Shift+Tab']) await page.keyboard.press(key);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'move-no');
  assert.deepEqual(sent(world), []);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world), [MOVED['ngày thu'].sent]);
}));
test('đang hỏi đổi tháng mà quay lại ô gõ ngày cùng tháng: câu hỏi đóng, lưu ngày mới', async () => withPage(async ({ page, world }) => {
  const box = await edit(page, { pid: 'PH-001', field: 'date', text: '11/08/2026' });
  await page.keyboard.press('Enter');
  await box.click();
  assert.equal(await question(page).count(), 0);
  await box.press('Control+A');
  await page.keyboard.type('9/9/2026');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-001', date: '2026-09-09' }]]);
}));

test('phiếu thu, xóa trắng ghi chú rồi bấm chỗ trống: lưu ghi chú trống, sổ vẽ lại vẫn trống', async () => withPage(async ({ page, world }) => {
  await edit(page, { pid: 'PH-001', field: 'reference', text: '' });
  await page.keyboard.press('Delete');
  await LEAVE['bấm chỗ trống'](page);
  await settled(page);
  assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-001', reference: '' }]]);
  assert.equal(await receipt(page, 'PH-001', 'reference').textContent(), '');
}));
// SUA-PHIEU-01: phiếu thường sửa ở hộp Chỉnh sửa; phiếu cấn trừ hai sổ không có hộp đó nên ⋯ vẫn mở từng ô.
for (const [item, field, box] of [['Đổi ngày', 'date', 'input'], ['Thêm ghi chú', 'reference', 'input']]) {
  test(`⋯ của phiếu cấn trừ, ${item}: mở ô và ô ở lại chờ gõ, chưa gửi gì`, async () => withPage(async ({ page, world }) => {
    await page.locator('.pay-row [data-more="receipt:PH-003"]').click();
    await page.getByRole('menuitem', { name: item }).click();
    await settled(page);
    assert.equal(await receipt(page, 'PH-003', field).locator(box).evaluate(node => node === document.activeElement), true);
    assert.deepEqual(sent(world), []);
  }));
}

// ---- 5. Không lưu được thì người dùng thấy lại đúng chữ đã gõ ----
for (const name of ['ngày thu', 'ngày cấn trừ']) {
  test(`phiếu thu, ${name} sau hôm nay: báo ngay tại ô, không gửi lệnh`, async () => withPage(async ({ page, world }) => {
    await edit(page, { ...CELLS[name], text: '01/01/2099' });
    await page.keyboard.press('Enter');
    await settled(page);
    assert.match(await receipt(page, CELLS[name].pid, 'date').locator('.receipt-date-error').innerText(), /không được sau hôm nay/);
    assert.deepEqual(sent(world), []);
  }));
}
for (const [name, said] of [['ghi chú', 'ghi chú "CK sửa" của phiếu 7.000.000 đ'], ['ngày thu', 'ngày 10/09/2026 của phiếu 7.000.000 đ'], ['hình thức', 'hình thức Ứng trước của phiếu 7.000.000 đ']]) {
  test(`phiếu thu, sửa ${name} rồi rời ô mà máy chủ từ chối: ô về số cũ, câu báo nói lại chữ đã gõ`, async () => withPage(async ({ page, world }) => {
    const cell = receipt(page, 'PH-001', CELLS[name].field), before = await cell.textContent();
    world.refuse = { error: 'RECEIPT_NOT_FOUND', message: 'Lý do thử.' };
    await edit(page, CELLS[name]);
    await LEAVE['bấm chỗ trống'](page);
    await settled(page);
    assert.equal((await page.locator('.live-notice').innerText()).trim(), `Chưa lưu ${said}: Lý do thử.`);
    assert.equal(await cell.textContent(), before);
  }));
}
test('đang gõ ghi chú phiếu mà bấm Làm mới: sổ chờ, chữ còn nguyên trong ô', async () => withPage(async ({ page, world }) => {
  await edit(page, { pid: 'PH-001', field: 'reference', text: 'CK gõ dở' });
  world.version += 1;
  await page.evaluate(() => document.querySelector('#refresh-data').click());   // bấm bằng mã: ô không mất tiêu điểm
  await settled(page);
  assert.deepEqual([sent(world), await page.locator('.saved-receipt-input').inputValue()], [[], 'CK gõ dở']);
}));
test('phiếu đang chuyển tháng, gõ ngay ghi chú phiếu khác: chuyển xong thì ô còn nguyên, gõ nốt là lưu', async () => withPage(async ({ page, world }) => {
  await edit(page, { pid: 'PH-001', field: 'date', text: '11/08/2026' });
  await page.keyboard.press('Enter');
  const reply = world.hold = later();
  await question(page).locator('.move-yes').click();
  const box = await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK gõ ' });
  reply.release();
  await settled(page);
  assert.equal(await box.inputValue(), 'CK gõ ');
  await page.keyboard.type('nốt');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world).map(([, body]) => body.reference ?? body.date), ['2026-08-11', 'CK gõ nốt']);
}));
test('phiếu đang chuyển tháng, gõ sai ngày phiếu khác rồi rời ô: sổ vẽ lại thì ô ghi Chưa lưu kèm chữ đã gõ, mở lại ô thì hết', async () => withPage(async ({ page, world, shot }) => {
  await edit(page, { pid: 'PH-001', field: 'date', text: '11/08/2026' });
  await page.keyboard.press('Enter');
  const reply = world.hold = later();
  await question(page).locator('.move-yes').click();
  await edit(page, { pid: 'PH-002', field: 'date', text: '99/99' });
  await page.evaluate(() => document.activeElement.blur());
  reply.release();
  await settled(page);
  const tag = page.locator('.pay-row .unsaved');
  assert.equal(await tag.innerText(), 'Chưa lưu "99/99"');
  // Chữ phải nhìn thấy được, không nằm khuất sau dòng phiếu bên dưới.
  assert.equal(await tag.evaluate(node => { const box = node.getBoundingClientRect(); return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === node; }), true);
  await shot('chua-luu');
  await receipt(page, 'PH-002', 'date').click();
  assert.equal(await tag.count(), 0);
  assert.equal(sent(world).length, 1);
}));
test('sửa ngày cấn trừ, bấm thẳng sang đơn giá chuyến gõ tiếp, lệnh trước ghi xong giữa lúc gõ: lưu đủ cả hai', async () => withPage(async ({ page, world }) => {
  const reply = world.hold = later();
  await edit(page, CELLS['ngày cấn trừ']);
  await price(page).click();
  assert.equal(await arrived(world, 1), 1);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('4500000');
  reply.release();
  await settled(page);
  await page.keyboard.type('0');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world), [CELLS['ngày cấn trừ'].sent, NEXT['đơn giá chuyến'].sent]);
}));

// ---- 6. Lệnh chuyển tháng chưa có kết quả: ô khóa lại, có kết quả thì mở ra hoặc đóng, câu báo nói đúng ô ----
const ASK = { 'ngày thu': 'ngày 11/08/2026 của phiếu 7.000.000 đ', 'ngày cấn trừ': 'ngày 11/08/2026 của khoản cấn trừ 7.000.000 đ' };
const noticeText = async page => (await page.locator('.live-notice').innerText()).trim();
async function agreeToMove(page, pid) {
  await edit(page, { pid, field: 'date', text: '11/08/2026' });
  await page.keyboard.press('Enter');
  await question(page).locator('.move-yes').click();
}
for (const [name, { pid, old, sent: want, done }] of Object.entries(MOVED)) {
  const box = page => receipt(page, pid, 'date').locator('.saved-receipt-input');
  async function loseNetwork(page) {
    await page.route(`**/api/v7/${want[0]}`, route => route.abort('failed'), { times: 1 });
    await agreeToMove(page, pid);
    await settled(page);
    assert.deepEqual([await box(page).inputValue(), await box(page).evaluate(node => node.readOnly)], ['11/08/2026', true], 'chưa rõ kết quả thì ô khóa');
  }
  const retry = async page => { await page.locator('.retry-command').click(); await settled(page); };
  test(`${name} sang tháng khác, mất mạng rồi Thử lại bị từ chối: ô mở lại kèm lý do, gõ lại được`, async () => withPage(async ({ page, world }) => {
    await loseNetwork(page);
    world.refuse = { error: 'OFFSET_NOT_FOUND', message: 'Lý do thử.' };
    await retry(page);
    assert.match(await receipt(page, pid, 'date').locator('.receipt-date-error').innerText(), /Lý do thử|Không tìm thấy cặp cấn trừ/);
    assert.deepEqual([await box(page).inputValue(), await box(page).evaluate(node => node.readOnly)], ['11/08/2026', false]);
    await box(page).press('Control+A');
    await page.keyboard.type('10/09/2026');
    await page.keyboard.press('Enter');
    await settled(page);
    assert.deepEqual(sent(world), [want, [want[0], { ...want[1], date: '2026-09-10' }]]);
  }));
  test(`${name} sang tháng khác, mất mạng rồi Thử lại được: gửi đúng lệnh cũ, phiếu sang tháng mới`, async () => withPage(async ({ page, world }) => {
    await loseNetwork(page);
    await retry(page);
    assert.deepEqual([sent(world), await receipt(page, pid, 'date').count()], [[want], 0]);
    assert.match(await noticeText(page), done);
  }));
  test(`${name} sang tháng khác, mất mạng rồi Thử lại thì sổ đã đổi: câu báo nói đúng ô chưa lưu`, async () => withPage(async ({ page, world }) => {
    await loseNetwork(page);
    world.version += 1;
    await retry(page);
    assert.equal(await receipt(page, pid, 'date').textContent(), old);
    assert.ok((await noticeText(page)).startsWith(`Chưa lưu ${ASK[name]}: `), await noticeText(page));
  }));
  test(`${name} sang tháng khác, Thử lại mà mất mạng lần nữa rồi mới được: vẫn một lệnh, câu báo cuối nói đúng ô`, async () => withPage(async ({ page, world }) => {
    await loseNetwork(page);
    await page.route(`**/api/v7/${want[0]}`, route => route.abort('failed'), { times: 1 });
    await retry(page);
    assert.equal(await box(page).evaluate(node => node.readOnly), true, 'vẫn chưa rõ nên ô vẫn khóa');
    await retry(page);
    assert.deepEqual([sent(world), await receipt(page, pid, 'date').count()], [[want], 0]);
    assert.match(await noticeText(page), done);
  }));
  test(`${name} sang tháng khác mà sổ đã đổi, Enter ở ô khác lúc sổ đang đọc lại: câu báo vẫn nói đúng ô ngày`, async () => withPage(async ({ page, world }) => {
    world.version += 1;
    const reading = later();
    await page.route(url => url.pathname === '/api/v7/ledger' && url.searchParams.get('customer') !== '2', async route => { await reading.done; await route.fallback(); });
    await agreeToMove(page, pid);
    assert.equal(await arrived(world, 1), 1);
    await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK hai sửa' });
    await page.keyboard.press('Enter');
    reading.release();
    await settled(page);
    assert.ok((await noticeText(page)).startsWith(`Chưa lưu ${ASK[name]}: `), await noticeText(page));
  }));
  test(`${name}: đồng ý chuyển khi ghi chú phiếu khác còn đang lưu, ghi chú bị từ chối thì không chuyển, câu từ chối còn nguyên`, async () => withPage(async ({ page, world }) => {
    const reply = world.hold = later();
    world.refuse = { error: 'RECEIPT_NOT_FOUND', message: 'Lý do thử.' };
    await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK hai sửa' });
    await agreeToMove(page, pid);
    await arrived(world, 1);
    reply.release();
    await settled(page);
    await page.waitForTimeout(700);
    assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-002', reference: 'CK hai sửa' }]]);
    assert.equal(await noticeText(page), 'Chưa lưu ghi chú "CK hai sửa" của phiếu 7.000.000 đ: Lý do thử.');
    assert.equal(await receipt(page, pid, 'date').locator('xpath=ancestor::tr').locator('.unsaved').innerText(), 'Chưa lưu "11/08/2026"');
  }));
  // `doi`: người khác đổi sổ lúc ghi chú đang gửi. `them`: gõ thêm giá lúc sổ đang đọc lại, giá đó lưu được nên kết quả cuối của hàng đợi là "đã lưu".
  for (const [ca, { doi, them, ngay = old }] of Object.entries({
    'người khác vừa đổi sổ': { doi: () => {} },
    'người khác vừa đổi đúng ngày này': { doi: world => { world.receipts.find(item => item.pid === pid).date = '2026-09-05'; }, ngay: '05/09/2026' },
    'giá gõ sau đó lưu được': { them: true },
  })) {
    test(`${name}: đồng ý chuyển khi ghi chú còn đang lưu, ghi chú bị từ chối, ${ca}: không chuyển, còn câu từ chối và Chưa lưu cạnh phiếu`, async () => withPage(async ({ page, world }) => {
      const reply = world.hold = later(), reading = later();
      if (them) await page.route(url => url.pathname === '/api/v7/ledger' && url.searchParams.get('customer') !== '2', async route => { await reading.done; await route.fallback(); });
      await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK hai sửa' });
      await agreeToMove(page, pid);
      await arrived(world, 1);
      if (doi) { doi(world); world.version += 1; } else world.refuse = { error: 'RECEIPT_NOT_FOUND', message: 'Lý do thử.' };
      reply.release();
      if (them) {
        await page.waitForTimeout(200);
        await price(page).click();
        await page.keyboard.type('45000000');
        await page.keyboard.press('Enter');
        reading.release();
      }
      await settled(page);
      await page.waitForTimeout(700);
      assert.deepEqual(sent(world).map(([path]) => path), ['receipts/meta', ...them ? [NEXT['đơn giá chuyến'].sent[0]] : []]);
      assert.ok((await noticeText(page)).startsWith('Chưa lưu ghi chú "CK hai sửa" của phiếu 7.000.000 đ: '), await noticeText(page));
      const row = receipt(page, pid, 'date').locator('xpath=ancestor::tr');
      assert.deepEqual([await receipt(page, pid, 'date').textContent(), await row.locator('.unsaved').innerText()], [ngay, 'Chưa lưu "11/08/2026"']);
    }));
  }
  test(`${name}: ghi chú vừa bị từ chối, sổ còn đang đọc lại thì bấm Chuyển: không chuyển, câu từ chối còn nguyên`, async () => withPage(async ({ page, world }) => {
    const reply = world.hold = later(), reading = later();
    world.refuse = { error: 'RECEIPT_NOT_FOUND', message: 'Lý do thử.' };
    await page.route(url => url.pathname === '/api/v7/ledger' && url.searchParams.get('customer') !== '2', async route => { await reading.done; await route.fallback(); });
    await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK hai sửa' });
    await edit(page, { pid, field: 'date', text: '11/08/2026' });
    await page.keyboard.press('Enter');
    reply.release();
    await page.waitForTimeout(200);
    await question(page).locator('.move-yes').click();
    await page.waitForTimeout(200);
    reading.release();
    await settled(page);
    await page.waitForTimeout(700);
    assert.equal(sent(world).length, 1);
    assert.equal(await noticeText(page), 'Chưa lưu ghi chú "CK hai sửa" của phiếu 7.000.000 đ: Lý do thử.');
  }));
  // Bấm Chuyển rồi thì con trỏ ở ngoài ô, nên lượt vẽ hẹn mỗi 300 ms chạy ngay trong lúc ô còn chờ: ô phải qua được lượt vẽ đó.
  async function waitingToMove(page, world) {
    const reply = world.hold = later();
    await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK hai sửa' });
    await agreeToMove(page, pid);
    await arrived(world, 1);
    await page.waitForFunction(() => document.querySelector('.pay-row .receipt[data-pid="PH-002"][data-field="reference"]:not(.is-saving)'), null, { timeout: 5000 });   // sổ đã vẽ lại
    return reply;
  }
  const why = page => receipt(page, pid, 'date').locator('.cell-error').innerText();
  const boxNow = page => box(page).evaluateAll(nodes => nodes.map(node => [node.value, node.readOnly]));
  test(`${name}: đồng ý chuyển khi ghi chú còn đang lưu rồi Esc: chưa gửi thì thôi, ngày cũ còn nguyên`, async () => withPage(async ({ page, world }) => {
    const reply = await waitingToMove(page, world);
    assert.deepEqual(await boxNow(page), [['11/08/2026', true]], 'sổ vẽ lại mà ô còn nguyên ngày đã gõ');
    await box(page).focus();
    await page.keyboard.press('Escape');
    assert.equal(await receipt(page, pid, 'date').textContent(), old);
    reply.release();
    await settled(page);
    await page.waitForTimeout(700);
    assert.deepEqual([sent(world).length, await receipt(page, pid, 'date').textContent()], [1, old]);
  }));
  test(`${name}: đồng ý chuyển khi ghi chú còn đang lưu, không bấm gì nữa: ô chờ tới lượt, gửi một lần, sổ vẽ lại sạch`, async () => withPage(async ({ page, world }) => {
    const reply = await waitingToMove(page, world);
    assert.deepEqual(await boxNow(page), [['11/08/2026', true]]);
    reply.release();
    await settled(page);
    await page.waitForTimeout(700);
    assert.deepEqual(sent(world), [['receipts/meta', { pid: 'PH-002', reference: 'CK hai sửa' }], want]);
    assert.deepEqual([await receipt(page, pid, 'date').count(), await page.locator('.saved-receipt-input,.pay-row .is-saving,.pay-row .unsaved').count()], [0, 0]);
    assert.match(await noticeText(page), done);
    assert.doesNotMatch(await noticeText(page), /Chưa lưu/, 'dòng rời bảng vì chính lệnh này, không phải mất chữ');
  }));
  // Sổ chỉ vẽ sau khi ô đã khóa: không còn nhịp hẹn vẽ nào từ lúc hỏi, nên lượt vẽ đó phải tự hẹn lần sau. Vì vậy chờ sổ vẽ xong ghi chú rồi
  // mới mở ô ngày, và vẽ bằng cách mở Lịch sử.
  test(`${name} đang chờ tới lượt gửi: sổ đứng yên, không vẽ đi vẽ lại; Esc thì vẽ thêm một lần cho đúng số mới`, async () => withPage(async ({ page, world }) => {
    const reply = world.hold = later();
    await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK hai sửa' });
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.pay-row .receipt[data-pid="PH-002"][data-field="reference"]:not(.is-saving)')?.textContent === 'CK hai sửa', null, { timeout: 5000 });
    await page.waitForTimeout(400);
    await agreeToMove(page, pid);
    await page.evaluate(() => { document.querySelector('.history-toggle').click(); window.markedList = document.querySelector('.pay-list'); });
    await page.waitForTimeout(1000);
    assert.deepEqual([await page.evaluate(() => window.markedList.isConnected), await boxNow(page)], [true, [['11/08/2026', true]]]);
    await box(page).focus();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.markedList.isConnected, null, { timeout: 3000 });
    reply.release();
    await settled(page);
    assert.equal(sent(world).length, 1);
  }));
  test(`${name} đang chuyển mà mở Lịch sử: sổ vẽ lại, ô chờ không mất`, async () => withPage(async ({ page, world }) => {
    const reply = world.hold = later();
    await agreeToMove(page, pid);
    assert.equal(await arrived(world, 1), 1);
    await page.evaluate(() => document.querySelector('.history-toggle').click());
    await page.locator('.history-panel:not([hidden])').waitFor();
    assert.deepEqual(await boxNow(page), [['11/08/2026', true]]);
    reply.release();
    await settled(page);
    assert.deepEqual([sent(world), await receipt(page, pid, 'date').count()], [[want], 0]);
  }));
  test(`${name}: người khác vừa đổi đúng ngày này trong lúc đang hỏi, bấm Chuyển thì không ghi đè`, async () => withPage(async ({ page, world }) => {
    const reply = world.hold = later();
    await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK hai sửa' });
    await edit(page, { pid, field: 'date', text: '11/08/2026' });
    await page.keyboard.press('Enter');
    world.receipts.find(item => item.pid === pid).date = '2026-09-05';
    world.version += 1;
    reply.release();
    await settled(page);
    await question(page).locator('.move-yes').click();
    await settled(page);
    await page.waitForTimeout(700);
    assert.equal(sent(world).length, 1, 'chỉ có lệnh ghi chú');
    assert.equal(await receipt(page, pid, 'date').textContent(), '05/09/2026');
    assert.ok((await noticeText(page)).startsWith(`Chưa lưu ${ASK[name]}: `), await noticeText(page));
  }));
  // Người khác đổi ngày này, sổ đã vẽ lại dưới ô còn mở, rồi người dùng thôi. Hiện lại ngày lúc mở ô là cho sửa tiếp trên số cũ: gõ ngày mới sẽ ghi
  // đè ngày của người kia mà không báo. Bấm thôi rồi mở lại ô ngay trong một nhịp, trước lượt vẽ hẹn sau đó.
  const colleague = world => { world.receipts.find(item => item.pid === pid).date = '2026-09-25'; world.version += 1; };
  const stopAndReopen = (page, how) => page.evaluate(([id, act]) => {
    const cell = document.querySelector(`.pay-row .receipt[data-pid="${id}"][data-field="date"]`), input = cell.querySelector('input');
    if (act === 'Esc') input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    else document.querySelector('.pay-list .move-no').click();
    const shown = cell.textContent;
    cell.click();
    return [input.readOnly, shown, cell.querySelector('input').value];
  }, [pid, how]);
  test(`${name}: người khác vừa đổi ngày này lúc đang hỏi, sổ vẽ lại, bấm Giữ ngày cũ: ô hiện và mở ra ngày mới của họ`, async () => withPage(async ({ page, world }) => {
    const reply = world.hold = later();
    world.refuse = { error: 'RECEIPT_NOT_FOUND', message: 'Lý do thử.' };
    await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK hai sửa' });
    await edit(page, { pid, field: 'date', text: '11/08/2026' });
    await page.keyboard.press('Enter');
    await arrived(world, 1);
    colleague(world);
    reply.release();
    await settled(page);
    assert.deepEqual(await stopAndReopen(page, 'Giữ'), [false, '25/09/2026', '25/09/2026']);
  }));
  test(`${name}: người khác vừa đổi ngày này lúc ô chờ tới lượt gửi, sổ vẽ lại, Esc: ô hiện và mở ra ngày mới của họ`, async () => withPage(async ({ page, world }) => {
    // Giá chuyến 11 bị từ chối làm sổ đọc lại; giá chuyến 14 gõ trong lúc đọc giữ hàng đợi chạy tiếp, nên lệnh ngày còn phải chờ.
    const first = later(), second = later(), asked = later(), reading = later(), read = later(), priceOf = id => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
    await page.route('**/api/v7/trips/price', async route => {
      if (route.request().postDataJSON().trip_id === 14) { asked.release(); await second.done; return route.fallback(); }
      await first.done;
      return route.fulfill({ status: 422, json: { error: 'INVALID', message: 'Lý do thử.' } });
    });
    const type = async id => { await priceOf(id).focus(); await page.keyboard.type('50000000'); await page.keyboard.press('Enter'); };
    await type(11);
    await agreeToMove(page, pid);
    colleague(world);
    await page.route(url => url.pathname === '/api/v7/ledger' && url.searchParams.get('customer') !== '2', async route => { reading.release(); await read.done; await route.fallback(); }, { times: 1 });
    first.release();
    await reading.done;
    await type(14);
    read.release();
    await Promise.race([asked.done, page.waitForTimeout(5000).then(() => assert.fail('giá chuyến 14 chưa gửi'))]);
    // Đường nhập mới (giao thức mục 10): số bị từ chối đứng lại tại ô, cạnh số của sổ; ô không về "Thiếu giá".
    await page.waitForFunction(want => new RegExp(want).test(document.querySelector('td.editable[data-trip="11"][data-field="unit_price_vnd"]')?.innerText ?? ''),
      nhapLoi ? '^50\\.000\\.000\\s*chưa lưu · sổ đang có trống' : '^Thiếu giá$', { timeout: 5000 });
    assert.deepEqual(await boxNow(page), [['11/08/2026', true]]);
    assert.deepEqual(await stopAndReopen(page, 'Esc'), [true, '25/09/2026', '25/09/2026']);
    second.release();
    await settled(page);
    assert.deepEqual(sent(world).map(([path]) => path), ['trips/price'], 'thôi rồi thì không gửi lệnh ngày nào');
  }, world => { world.trips.push({ ...world.trips[0], id: 14, container: 'DEMU1234575' }); }));
  test(`${name} đang chuyển tháng: ô khóa, gõ thêm không vào; Esc rồi mới bị từ chối thì ô mở lại kèm lý do`, async () => withPage(async ({ page, world }) => {
    const reply = world.hold = later();
    world.refuse = { error: 'OFFSET_NOT_FOUND', message: 'Lý do thử.' };
    await agreeToMove(page, pid);
    assert.equal(await arrived(world, 1), 1);
    await box(page).focus();
    await page.keyboard.type('99');
    assert.equal(await box(page).inputValue(), '11/08/2026');
    await page.keyboard.press('Escape');
    assert.deepEqual([await boxNow(page), await why(page)], [[['11/08/2026', true]], 'Đã gửi, chờ kết quả.'], 'lệnh đã đi, Esc không rút lại được');
    reply.release();
    await settled(page);
    assert.deepEqual(await boxNow(page), [['11/08/2026', false]]);
    assert.match(await why(page), /^(Lý do thử|Không tìm thấy cặp cấn trừ)/);
    await box(page).focus();
    await page.keyboard.press('Escape');
    assert.equal(await receipt(page, pid, 'date').textContent(), old);
  }));
  // Trước đây Esc hiện lại ngày cũ trong khi phiếu vẫn sang tháng 8.
  for (const [how, lost] of [['đã gửi', false], ['mất mạng', true]]) test(`${name} chuyển tháng, ${how} rồi Esc: ô ở lại, có kết quả mới đóng, gửi đúng một lần`, async () => withPage(async ({ page, world }) => {
    const reply = later();
    if (lost) await page.route(`**/api/v7/${want[0]}`, route => route.abort('failed'), { times: 1 }); else world.hold = reply;
    await agreeToMove(page, pid);
    if (lost) await settled(page); else await arrived(world, 1);
    await box(page).focus();
    await page.keyboard.press('Escape');
    assert.deepEqual([await boxNow(page), await why(page)], [[['11/08/2026', true]], 'Đã gửi, chờ kết quả.']);
    if (lost) await page.locator('.retry-command').click(); else reply.release();
    await settled(page);
    assert.deepEqual([sent(world), await page.locator('.saved-receipt-input').count(), await receipt(page, pid, 'date').count()], [[want], 0, 0]);
    assert.match(await noticeText(page), done);
  }));
}
test('ngày thu sang tháng khác mà sổ vừa đổi: ô về ngày cũ, câu báo nói đúng ô chưa lưu', async () => withPage(async ({ page, world }) => {
  world.version += 1;
  await agreeToMove(page, 'PH-001');
  await settled(page);
  assert.equal(await receipt(page, 'PH-001', 'date').textContent(), '11/09/2026');
  assert.ok((await noticeText(page)).startsWith(`Chưa lưu ${ASK['ngày thu']}: `), await noticeText(page));
}));

test('lệnh chuyển tháng chưa rõ kết quả, đang gõ ghi chú phiếu khác thì bấm Thử lại: ăn ngay lần bấm đầu, ghi chú đi sau', async () => withPage(async ({ page, world }) => {
  await page.route('**/api/v7/receipts/meta', route => route.abort('failed'), { times: 1 });
  await agreeToMove(page, 'PH-001');
  await settled(page);
  await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK gõ dở' });
  await page.locator('.retry-command').click({ delay: 60 });
  await settled(page);
  // Trước HANG-DOI-GIU-SO-01 ghi chú bị chặn, phải gõ lại; nay xếp hàng sau lệnh đang chờ.
  assert.deepEqual(sent(world), [MOVED['ngày thu'].sent, ['receipts/meta', { pid: 'PH-002', reference: 'CK gõ dở' }]]);
  assert.equal(await page.locator('.pay-row .unsaved').count(), 0);
}));

// ---- 7. Việc khác trên màn không được đóng câu hỏi hay menu đang mở ----
test('đang hỏi đổi tháng mà lệnh trước ghi xong hay mở Hủy cấn trừ: câu hỏi còn nguyên', async () => withPage(async ({ page, world }) => {
  const reply = world.hold = later();
  await edit(page, { pid: 'PH-002', field: 'reference', text: 'CK hai sửa' });
  await edit(page, { pid: 'PH-001', field: 'date', text: '11/08/2026' });
  await page.keyboard.press('Enter');
  reply.release();
  await settled(page);
  await page.waitForTimeout(700);   // lượt vẽ hẹn lại mỗi 300 ms
  assert.deepEqual([await question(page).count(), await page.evaluate(() => document.activeElement.className)], [1, 'move-no']);
  await page.locator('.pay-row [data-more="receipt:PH-003"]').click();
  await page.getByRole('menuitem', { name: 'Hủy cấn trừ…' }).click();
  await page.locator('.offset-void-prompt').waitFor();
  assert.equal(await question(page).count(), 1);
}));
test('sửa ghi chú phiếu rồi bấm thẳng ⋯: lệnh ghi xong thì menu vẫn mở, đóng menu thì sổ vẽ lại', async () => withPage(async ({ page, world }) => {
  const reply = world.hold = later();
  await edit(page, CELLS['ghi chú']);
  await page.locator('.pay-row [data-more="receipt:PH-002"]').click();
  await page.getByRole('menuitem', { name: 'Hủy phiếu…' }).waitFor();
  reply.release();
  await settled(page);
  await page.waitForTimeout(700);
  assert.equal(await page.getByRole('menuitem', { name: 'Hủy phiếu…' }).count(), 1);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  assert.deepEqual([await receipt(page, 'PH-001', 'reference').textContent(), await page.locator('.is-saving').count()], ['CK sửa', 0]);
}));

for (const [name, gone] of [['còn đó: mở câu hỏi hủy', false], ['vừa bị người khác hủy: báo ngay', true]]) {
  test(`sửa ghi chú phiếu rồi bấm ⋯ › Hủy cấn trừ…, sổ vẽ lại lúc đang đọc sổ kia, khoản cấn trừ ${name}`, async () => withPage(async ({ page, world }) => {
    const reply = world.hold = later(), other = later();
    await page.route(url => url.pathname === '/api/v7/ledger' && url.searchParams.get('customer') === '2', async route => { await other.done; await route.fallback(); });
    await edit(page, CELLS['ghi chú']);
    await page.locator('.pay-row [data-more="receipt:PH-003"]').click();
    await page.getByRole('menuitem', { name: 'Hủy cấn trừ…' }).waitFor();
    await arrived(world, 1);
    if (gone) world.receipts = world.receipts.filter(item => item.pid !== 'PH-003');
    reply.release();
    await settled(page);
    await page.getByRole('menuitem', { name: 'Hủy cấn trừ…' }).click();
    await page.waitForTimeout(700);   // sổ vẽ lại trong lúc sổ kia chưa đọc xong
    other.release();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.offset-void-prompt').count(), gone ? 0 : 1);
    if (gone) assert.match(await noticeText(page), /Không tìm thấy cặp cấn trừ/);
    else assert.equal(await page.evaluate(() => document.activeElement.className), 'offset-void-reason');
  }));
}

// ---- 8. Câu hỏi khi đóng tab: chỉ khi thật sự có chữ gõ dở ----
test('ghi chú phiếu có xuống dòng: chỉ mở ô thì đóng tab không hỏi, rời ô không gửi gì', async () => withPage(async ({ page, world }) => {
  await receipt(page, 'PH-001', 'reference').click();
  assert.equal(await asksToLeave(page), false);
  await LEAVE['bấm chỗ trống'](page);
  await settled(page);
  assert.deepEqual(sent(world), []);
}, world => { world.receipts[0].reference = 'CK một\nđợt hai'; }));
test('điều chỉnh cả tháng đang gõ dở: đóng tab phải hỏi', async () => withPage(async ({ page }) => {
  await page.locator('.add-month-adjustment').first().click();
  assert.equal(await asksToLeave(page), false, 'mới mở');
  await page.locator('.month-adjustment-input .month-amount').click();
  await page.keyboard.type('50');
  assert.equal(await asksToLeave(page), true, 'đang gõ dở');
}));
test('điều chỉnh cả tháng đang gõ dở, giá gõ sau đó bị từ chối: ô giá về Thiếu giá, không đứng lại như đã lưu', async () => withPage(async ({ page }) => {
  await page.route('**/api/v7/trips/price', route => route.fulfill({ status: 422, json: { error: 'INVALID', message: 'Lý do thử.' } }), { times: 1 });
  await page.locator('.add-month-adjustment').first().click();
  await page.keyboard.type('50');
  await price(page).click();
  await page.keyboard.type('45000000');
  await LEAVE['bấm chỗ trống'](page);
  await settled(page);
  await page.waitForTimeout(700);
  assert.match(await noticeText(page), /Lý do thử\.$/);
  // Đường nhập mới (giao thức mục 10): số bị từ chối đứng tại ô, ghi rõ chưa lưu, cạnh số của sổ.
  assert.match(await price(page).textContent(), nhapLoi ? /^45\.000\.000\s*chưa lưu · sổ đang có trống/ : /Thiếu giá/);
}));
test('điều chỉnh cả tháng đang gõ dở mà phiếu chuyển tháng xong: sổ vẽ lại không lỗi', async () => withPage(async ({ page, world }) => {
  await page.locator('.add-month-adjustment').first().click();
  await page.keyboard.type('50');
  await agreeToMove(page, 'PH-001');
  await settled(page);
  assert.deepEqual([sent(world), await receipt(page, 'PH-001', 'date').count()], [[MOVED['ngày thu'].sent], 0]);
}));
