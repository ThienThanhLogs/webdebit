/* Trình duyệt (Playwright): câu trả lời của một lệnh không đóng, xóa hay kéo con trỏ khỏi ô người dùng đang gõ ở Sổ khách
 * (HANG-DOI-GIU-SO-01 (6)). Mỗi ca gõ nửa số, cho máy chủ trả lời, chờ sổ đọc lại xong, gõ nốt rồi Enter: số lưu phải đủ và con trỏ
 * không rời ô lúc nào. Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled, readQuestion, viewMonth, nhapLoi } = require('./so-khach-v7-browser-world');
// Đường mới (nhập lõi), điểm 12: ô đụng độ dừng riêng, hiện số của mình cạnh số của sổ và hai nút; ô khác vẫn gửi.
const lech = mine => `${mine}\nchưa lưu · sổ đang có 52.000.000\nGhi số của tôi\nGiữ số đang có`;

const receipt = { id: 1, pid: 'PH-001', date: '2026-09-10', method: 'CK', amount_vnd: '2000000', reference: 'cũ', allocations: [], voided_by_event: null, void_reason: null };
// Ba chuyến 11, 12, 13 cùng tháng, giá 50 triệu, phí Neo có cột riêng; chuyến 11 có một khoản ở ô Khác; một phiếu thu đã ghi.
const withPage = (run, setup = () => {}) => openPage(async tools => {
  const { page, world } = tools;
  // Sổ giả chung chưa có hai lệnh này: sửa ô của phiếu, hủy cấn trừ.
  const answer = apply => route => {
    const sent = route.request().postDataJSON(), url = new URL(route.request().url()).pathname;
    world.requests.push([url, sent]);
    if (sent.expected_version !== world.version) return route.fulfill({ status: 409, json: { error: 'STALE_LEDGER' } });
    apply(sent);
    world.version += 1;
    return route.fulfill({ json: { ok: true, version: world.version } });
  };
  await page.route('**/api/v7/receipts/meta', answer(sent => { for (const name of ['date', 'method', 'reference']) if (sent[name] !== undefined) world.receipts[0][name] = sent[name]; }));
  await page.route('**/api/v7/offsets/void', answer(sent => { world.receipts.find(row => row.offset_pair_id === sent.offset_pair_id).voided_by_event = 9; }));
  await page.route(url => url.pathname === '/api/v7/ledger' && url.searchParams.get('customer') === '2',
    route => route.fulfill({ json: { customer_id: 2, version: 4, receipts: [], outgoing_offsets: [] } }));
  await run(tools);
}, world => {
  const [first] = world.trips;
  world.feeColumns = [1];
  world.todayMonth = '2026-09-01';
  world.trips = [11, 12, 13].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}`, fee_lines: [], cell_notes: {} }));
  // Mã khoản không được trùng khoản có sẵn ở dòng sổ gốc (501): DB thật không có hai khoản cùng mã, sổ giả tìm khoản theo mã.
  Object.assign(world.trips[0], { other_fee_vnd: '300000', amount_vnd: '50300000', fee_lines: [{ id: 601, fee_type_id: 2, amount_vnd: '300000', note: null }] });
  world.receipts = [{ ...receipt }];
  setup(world);
});
const tripOf = (world, id) => world.trips.find(row => row.id === id);
const price = (page, id) => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
const said = async page => { const toast = page.locator('.cn-toast .live-notice'); return (await toast.isVisible()) ? toast.innerText() : ''; };

async function gate(page, path) {
  let open, come;
  const held = new Promise(done => { open = done; });
  const arrived = new Promise((done, fail) => { come = done; setTimeout(() => fail(Error(`Trang không gửi ${path} sau 20 giây`)), 20000).unref(); });
  arrived.catch(() => {});   // ca không chờ arrived thì thôi, đừng báo lỗi không ai bắt
  await page.route(url => url.pathname === path, async route => { come(); await held; await route.fallback(); });
  return { open, arrived };
}
async function paste(page, text) {
  await page.evaluate(value => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
}
async function key(page, text) { await page.keyboard.type(text); await page.keyboard.press('Enter'); }

// Ô đang gõ: mở thế nào, nửa đầu, nửa sau, số máy chủ phải nhận.
const info = field => page => page.locator(`tr[data-row="trip-13"] [data-field="${field}"]`).click();
const pay = field => page => page.locator(`[data-pid="PH-001"][data-field="${field}"]`).click();
const BOXES = {
  'đơn giá': [page => price(page, 13).click(), '43', '000000', world => tripOf(world, 13).unit_price_vnd, '43000000'],
  'cột phí riêng': [page => page.locator('td.fee.own[data-fee-target="trip:13"][data-fee-type="1"]').click(), '30', '0000',
    world => posts(world).filter(([url]) => url === '/api/v7/trips/fees/set').map(([, sent]) => sent.amount_vnd).join(), '300000'],
  'nơi đi': [info('origin'), 'KHO ', 'MẪU B', world => tripOf(world, 13).origin, 'KHO MẪU B'],
  'ngày chuyến': [info('event_date'), '20/0', '9/2026', world => tripOf(world, 13).event_date, '2026-09-20'],
  'ghi chú ô': [async page => { await price(page, 13).focus(); await page.keyboard.press('Shift+F2'); }, 'chờ ', 'báo giá',
    world => tripOf(world, 13).cell_notes?.unit_price_vnd?.text, 'chờ báo giá'],
  'ghi chú phiếu': [pay('reference'), 'chuyển ', 'khoản mẫu', world => world.receipts[0].reference, 'chuyển khoản mẫu', true],
  'ngày phiếu': [pay('date'), '12/0', '9/2026', world => world.receipts[0].date, '2026-09-12'],
};
// Lệnh đang gửi: đường gửi, cách bấm.
const COMMANDS = {
  'thêm phụ phí': ['/api/v7/trips/fees/add', async page => {
    await page.locator('td.fee-other[data-fee-target="trip:11"]').click();
    await key(page, '500000');
  }],
  'sửa phụ phí': ['/api/v7/trips/fees/replace', async page => {
    await page.locator('td.fee-other[data-fee-target="trip:11"]').click();
    await page.locator('.fee-drawer .fee-amt').first().click();
    await page.keyboard.press('Control+A');
    await key(page, '350000');
  }],
  'điều chỉnh cả tháng': ['/api/v7/months/adjust', async page => {
    await page.locator('.add-month-adjustment[data-month="2026-09-01"]').click();
    await key(page, '+1000000');
  }],
  'phiếu thu': ['/api/v7/receipts', async page => {
    await page.locator('.entry-open').click();
    await page.locator('.entry-drawer .receipt-date').fill('20/09/2026');
    await page.locator('.entry-drawer .receipt-amount').fill('1.000.000');
    await page.locator('.entry-drawer .receipt-amount').press('Enter');
    await page.locator('.entry-drawer .receipt-save').click();
  }],
  'giá vừa dán': ['/api/v7/trips/price', async page => {
    await price(page, 11).focus();
    await paste(page, '41000000\n42000000');
    await page.locator('.paste-write').click();
  }],
};
// Khung của lệnh nằm ngoài bảng (phụ phí, phiếu thu): người dùng đóng nó rồi mới sang ô khác.
const closeFrame = async (page, name) => {
  if (name.includes('phụ phí')) { await page.locator('.fee-close').click(); await page.locator('.fee-drawer').waitFor({ state: 'hidden' }); }
  if (name === 'phiếu thu') { await page.locator('.entry-drawer .entry-close').click(); await page.locator('.entry-drawer').waitFor({ state: 'hidden' }); }
};
// Ghi lại mọi lần con trỏ rời ô đang gõ; trả hàm đọc { rời, còn đứng ở đúng ô, chữ trong ô }.
async function watch(page) {
  await page.evaluate(() => {
    const box = window.watched = document.activeElement;
    window.left = 0;
    box.addEventListener('blur', () => { window.left += 1; });
  });
  return () => page.evaluate(() => ({ left: window.left, here: window.watched === document.activeElement, text: window.watched.value }));
}

for (const [command, [path, send]] of Object.entries(COMMANDS)) for (const [box, [open, first, rest, saved, wanted, all]] of Object.entries(BOXES)) {
  test(`${command} có kết quả lúc đang gõ dở ${box}: ô còn nguyên, gõ nốt là lưu đủ`, async () => withPage(async ({ page, world }) => {
    const answer = await gate(page, path);
    await send(page);
    await answer.arrived;
    await closeFrame(page, command);
    await open(page);
    if (all) await page.keyboard.press('Control+A');
    await page.keyboard.type(first);
    const typing = await watch(page);
    answer.open();
    await settled(page);
    await page.waitForTimeout(400);   // quá một nhịp hẹn vẽ (300 ms)
    assert.deepEqual(await typing(), { left: 0, here: true, text: first });
    await key(page, rest);
    await settled(page);
    assert.equal(saved(world), wanted, await said(page));
    assert.equal(await said(page).then(text => /Chưa lưu/.test(text)), false);
    assert.equal(await page.locator('.month-adjustment-input,.paste-review').count(), 0, 'dòng hỏi của lệnh vừa xong phải đóng');
  }));
}

// ---- Các lệnh khác, mỗi lệnh thử với ô giá ----
async function typedThrough(page, world, answer, before = () => {}) {
  await price(page, 13).click();
  await page.keyboard.type('43');
  const typing = await watch(page);
  before();
  answer.open();
  await settled(page);
  await page.waitForTimeout(400);
  assert.deepEqual(await typing(), { left: 0, here: true, text: '43' });
  await key(page, '000000');
  await settled(page);
}
test('chuyển ngày chuyến sang tháng khác ghi xong lúc đang gõ dở giá: con trỏ ở yên, màn không nhảy sang tháng kia', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/trips/info');
  await page.locator('tr[data-row="trip-11"] [data-field="event_date"]').click();
  await page.keyboard.press('Control+A');
  await key(page, '20/08/2026');
  await readQuestion(page);
  await page.locator('.move-yes').click();
  await answer.arrived;
  await typedThrough(page, world, answer);
  assert.deepEqual([tripOf(world, 11).event_date, tripOf(world, 13).unit_price_vnd], ['2026-08-20', '43000000']);
  assert.equal(await price(page, 13).innerText(), '43.000.000', 'vẫn xem tháng 9');
  await page.locator('#thang-2026-09 .ghost-go').waitFor({ timeout: 3000 });   // rời ô thì sổ vẽ: dòng mờ có Xem để sang tháng kia
}));

test('hủy cấn trừ ghi xong lúc đang gõ dở giá: dòng hỏi đóng, ô giá còn nguyên', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/offsets/void');
  await page.locator('.row-more[data-pair="9"]').click();
  await page.getByRole('menuitem', { name: /Hủy cấn trừ/ }).click();
  await page.locator('.offset-void-prompt input:focus').waitFor();   // khung mở sau khi đọc xong sổ bên kia: gõ sớm là mất chữ
  await key(page, 'ghi nhầm sổ');
  await answer.arrived;
  await typedThrough(page, world, answer);
  assert.deepEqual([await page.locator('.offset-void-prompt').count(), tripOf(world, 13).unit_price_vnd], [0, '43000000']);
}, world => { world.receipts.push({ ...receipt, id: 2, pid: 'PH-002', method: 'CẤN TRỪ', offset_pair_id: 9, counterparty_customer_id: 2, counterparty_name: 'Khách Thử Hai' }); }));

test('sửa dòng điều chỉnh ghi xong lúc đang gõ dở giá: chỉ dòng sửa đóng, dòng cũ hiện lại tới khi sổ vẽ', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/months/adjust/edit');
  await page.locator('.row-more[data-more="adjustment:5"]').click();
  await page.getByRole('menuitem', { name: /Sửa điều chỉnh/ }).click();
  await page.keyboard.press('Control+A');
  await key(page, '+700000');
  await answer.arrived;
  await price(page, 13).click();
  await page.keyboard.type('43');
  const typing = await watch(page);
  answer.open();
  await settled(page);
  assert.deepEqual([await typing(), await page.locator('.month-adjustment-input').count(), await page.locator('.row-more[data-more="adjustment:5"]').isVisible()],
    [{ left: 0, here: true, text: '43' }, 0, true]);
  await key(page, '000000');
  await settled(page);
  assert.deepEqual([world.adjustments.map(row => row.amount_vnd), tripOf(world, 13).unit_price_vnd], [['700000'], '43000000']);
}, world => { world.adjustments = [{ id: 5, month: '2026-09-01', trip_id: null, legacy_row_id: null, amount_vnd: '500000', note: 'mẫu' }]; }));

// ---- Hai việc tự đưa con trỏ về chỗ của mình khi máy chủ trả lời (NHAP-LIEU-01 chặng 1): chỉ đưa khi người dùng chưa sang chỗ khác ----
const gone = world => { world.sheetSync = { ...world.sheetSync, removed_count: 1, removed_items: [{ source_fingerprint: 'c'.repeat(64), trip_id: 11, container: 'DEMU0000011',
  event_date: '2026-09-15', month: '2026-09-01', status: 'confirmed', amount_vnd: '50300000', has_money: false, machine_deletes: true }] }; };
const keep = async page => { await page.locator('[data-row="trip-11"] .gone-tag').click(); await page.locator('.cn-menu [data-act="keep"]').click(); };
// Đứng ở ô giá mà chưa gõ: ô chưa có ô nhập nên sổ vẫn vẽ lại, con trỏ phải còn ở đúng ô đó.
const at = page => page.evaluate(() => { const now = document.activeElement; return now.closest('.note-box') ? 'khung ghi chú' : [now.closest('tr')?.dataset.row, now.dataset.field ?? now.dataset.more ?? now.tagName].join(' '); });
test('Giữ chuyến ghi xong lúc đang gõ dở giá chuyến khác: con trỏ ở yên, gõ nốt là lưu đủ', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/sheet/tasks/keep');
  await keep(page);
  await answer.arrived;
  await typedThrough(page, world, answer);
  assert.equal(tripOf(world, 13).unit_price_vnd, '43000000', await said(page));
}, gone));
test('Giữ chuyến ghi xong lúc đang đứng ở ô giá chuyến khác, chưa gõ: gõ theo đà vẫn vào ô đó', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/sheet/tasks/keep');
  await keep(page);
  await answer.arrived;
  await price(page, 13).focus();
  answer.open();
  await settled(page);
  await page.waitForTimeout(400);
  assert.equal(await at(page), 'trip-13 unit_price_vnd');
  await key(page, '43000000');
  await settled(page);
  assert.equal(tripOf(world, 13).unit_price_vnd, '43000000');
}, gone));
const writeNote = async page => { await price(page, 11).focus(); await page.keyboard.press('Shift+F2'); await key(page, 'chờ báo giá'); };
const refuse = world => { world.failNext = { error: 'STALE_LEDGER', message: 'Sổ vừa thay đổi.' }; };
test('ghi chú bị từ chối lúc đang gõ dở giá chuyến khác: con trỏ ở yên, chữ ghi chú vẫn mở lại được', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/trips/note');
  await writeNote(page);
  await answer.arrived;
  await typedThrough(page, world, answer, () => refuse(world));
  assert.equal(tripOf(world, 13).unit_price_vnd, '43000000', await said(page));
  assert.match(await said(page), /Chưa lưu ghi chú ô Đơn giá của DEMU0000011/);
  await price(page, 11).focus();
  await page.keyboard.press('Shift+F2');
  assert.equal(await page.locator('.note-box textarea').inputValue(), 'chờ báo giá', 'chữ đã gõ không được mất');
}));
test('ghi chú bị từ chối lúc đang đứng ở ô giá chuyến khác, chưa gõ: gõ theo đà vẫn vào ô đó', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/trips/note');
  await writeNote(page);
  await answer.arrived;
  await price(page, 13).focus();
  refuse(world);
  answer.open();
  await settled(page);
  await page.waitForTimeout(400);
  assert.equal(await at(page), 'trip-13 unit_price_vnd');
  await key(page, '43000000');
  await settled(page);
  assert.equal(tripOf(world, 13).unit_price_vnd, '43000000');
}));
test('ghi chú bị từ chối lúc đang gõ ghi chú ô khác: khung đang gõ ở yên, chữ bị từ chối còn khi mở lại; Esc là bỏ hẳn', async () => withPage(async ({ page, world }) => {
  const text = page.locator('.note-box textarea'), answer = await gate(page, '/api/v7/trips/note');
  const open = async id => { await price(page, id).focus(); await page.keyboard.press('Shift+F2'); };
  await writeNote(page);
  await answer.arrived;
  await open(13);
  await page.keyboard.type('ghi chú thứ hai');
  refuse(world);
  answer.open();
  await settled(page);
  await page.waitForTimeout(400);
  assert.equal(await text.inputValue(), 'ghi chú thứ hai');
  assert.ok(await text.evaluate(box => box === document.activeElement), 'con trỏ còn ở khung đang gõ');
  await page.keyboard.press('Escape');
  for (const kept of ['chờ báo giá', '']) {   // Esc ở lần mở đầu là bỏ chữ, lần sau khung trống
    await open(11);
    assert.equal(await text.inputValue(), kept);
    await page.keyboard.press('Escape');
  }
}));
// Chữ giữ lại có thể mở ra lâu sau đó: trong lúc ấy ô có ghi chú mới của người khác thì mở ra xem không được là ghi đè.
test('ghi chú bị từ chối, sau đó người khác ghi chú đúng ô ấy: mở ra thấy cả hai, bấm ra ngoài không ghi đè; bấm Ghi mới ghi', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/trips/note'), notes = () => posts(world).filter(([path]) => path.endsWith('/trips/note')).length;
  const open = async () => { await price(page, 11).focus(); await page.keyboard.press('Shift+F2'); };
  await writeNote(page);
  await answer.arrived;
  await price(page, 13).focus();
  refuse(world);
  tripOf(world, 11).cell_notes = { unit_price_vnd: { text: 'của Lan', by: 'Lan', at: '2026-10-01T03:00:00Z' } };
  answer.open();
  await settled(page);
  await page.waitForTimeout(400);
  const before = notes();
  await open();
  assert.equal(await page.locator('.note-box textarea').inputValue(), 'chờ báo giá');
  assert.match(await page.locator('.note-error').innerText(), /chưa lưu.*của Lan/i);
  await page.locator('.book-head').click({ position: { x: 5, y: 5 } });
  await settled(page);
  assert.deepEqual([notes(), tripOf(world, 11).cell_notes.unit_price_vnd.text, await page.locator('.note-box').count()], [before, 'của Lan', 0]);
  await open();
  await page.locator('.note-save').click();
  await settled(page);
  assert.equal(tripOf(world, 11).cell_notes.unit_price_vnd.text, 'chờ báo giá');
}));
test('ghi chú bị từ chối lúc khung của chính ô đó đang mở lại: khung nói chưa lưu, bấm Ghi là gửi lại', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/trips/note'), box = page.locator('.note-box');
  await writeNote(page);
  await answer.arrived;
  await price(page, 11).focus();
  await page.keyboard.press('Shift+F2');
  assert.equal(await box.locator('textarea').inputValue(), 'chờ báo giá');
  refuse(world);
  answer.open();
  await settled(page);
  await page.waitForTimeout(400);
  assert.match(await box.locator('.note-error').innerText(), /Chữ này chưa lưu/);
  assert.equal(tripOf(world, 11).cell_notes.unit_price_vnd, undefined);
  await box.locator('.note-save').click();
  await settled(page);
  assert.equal(tripOf(world, 11).cell_notes.unit_price_vnd.text, 'chờ báo giá');
}));
test('còn chữ ghi chú bị từ chối chưa mở lại mà rời trang: trình duyệt hỏi trước; ghi được rồi thì thôi', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/trips/note');
  const asks = () => page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); dispatchEvent(event); return event.defaultPrevented; });
  await writeNote(page);
  await answer.arrived;
  await price(page, 13).focus();
  refuse(world);
  answer.open();
  await settled(page);
  await page.waitForTimeout(400);
  assert.equal(await asks(), true);
  await price(page, 11).focus();
  await page.keyboard.press('Shift+F2');
  await page.locator('.note-save').click();
  await settled(page);
  assert.deepEqual([await asks(), tripOf(world, 11).cell_notes.unit_price_vnd.text], [false, 'chờ báo giá']);
}));

// Lệnh bị từ chối vì người khác vừa đổi sổ: màn đọc lại sổ, ô đang gõ vẫn còn.
const colleague = (world, id, change) => { Object.assign(tripOf(world, id), change); world.version += 1; };
const CHUA_LUU_12 = 'Chưa lưu Đơn giá chuyến DEMU0000012 (42.000.000 đ): Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.';
test('lệnh bị từ chối vì sổ vừa đổi lúc đang gõ dở giá chuyến không ai đụng: ô còn nguyên, giá lưu được', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/months/adjust');
  await COMMANDS['điều chỉnh cả tháng'][1](page);
  await answer.arrived;
  await typedThrough(page, world, answer, () => colleague(world, 12, { unit_price_vnd: '52000000' }));
  assert.deepEqual([12, 13].map(id => tripOf(world, id).unit_price_vnd), ['52000000', '43000000']);
  assert.equal(world.adjustments.length, 0);
}));
test('lệnh bị từ chối vì người khác vừa đổi đúng ô đang gõ dở: không ghi đè, câu báo nói số chưa lưu, màn hiện số mới', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/months/adjust');
  await COMMANDS['điều chỉnh cả tháng'][1](page);
  await answer.arrived;
  await typedThrough(page, world, answer, () => colleague(world, 13, { unit_price_vnd: '52000000' }));
  await page.waitForTimeout(400);
  assert.deepEqual([tripOf(world, 13).unit_price_vnd, await price(page, 13).innerText()], ['52000000', nhapLoi ? lech('43.000.000') : '52.000.000']);
  // Câu hỏi của ô nằm ngay tại ô; đầu sổ nêu tên ô và số chưa lưu như đường đang chạy.
  if (nhapLoi) assert.equal(await said(page), 'Chưa lưu Đơn giá chuyến DEMU0000013 (43.000.000 đ): Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.');
  else assert.match(await said(page), /Chưa lưu Đơn giá chuyến DEMU0000013 \(43\.000\.000 đ\): Sổ vừa thay đổi/);
  await price(page, 13).focus();   // đã thấy số mới, gõ lại thì ghi
  await key(page, '43000000');
  await settled(page);
  assert.deepEqual([tripOf(world, 13).unit_price_vnd, await said(page)], ['43000000', '']);
}));

// Bấm thẳng sang ô khác thì sổ vẫn chưa vẽ: ô đó cũng đang gõ trên số cũ.
test('người khác đổi chuyến 12 lúc đang gõ giá chuyến 11: bấm thẳng sang 12 gõ tiếp thì 12 không bị ghi đè', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/months/adjust');
  await COMMANDS['điều chỉnh cả tháng'][1](page);
  await answer.arrived;
  await price(page, 11).click();
  await page.keyboard.type('41');
  colleague(world, 12, { unit_price_vnd: '52000000' });
  answer.open();
  await settled(page);
  await page.waitForTimeout(400);
  await page.keyboard.type('000000');
  await price(page, 12).click();   // bấm thẳng: không lúc nào rảnh để sổ vẽ
  await key(page, '42000000');
  await settled(page);
  await page.waitForTimeout(400);
  assert.deepEqual([[11, 12].map(id => tripOf(world, id).unit_price_vnd), await price(page, 12).innerText()], [['41000000', '52000000'], nhapLoi ? lech('42.000.000') : '52.000.000']);
  if (nhapLoi) assert.equal(await said(page), CHUA_LUU_12);
  else assert.match(await said(page), /Chưa lưu Đơn giá chuyến DEMU0000012 \(42\.000\.000 đ\): Sổ vừa thay đổi/);
}));
// Ô ghi nền cũng vậy: sổ đọc lại sau một giá vừa gõ mà màn chưa vẽ vì ô kế đang gõ dở.
for (const [how, early] of [['bị từ chối vì người khác vừa đổi chuyến 12', true], ['lưu xong rồi người khác mới đổi chuyến 12', false]])
  test(`giá chuyến 11 ${how}, lúc đó đang gõ dở giá chuyến 12: 12 không bị ghi đè, màn hiện số mới`, async () => withPage(async ({ page, world }) => {
    const answer = await gate(page, '/api/v7/trips/price');
    await price(page, 11).focus();
    await key(page, '41000000');
    await answer.arrived;
    await price(page, 12).focus();
    await page.keyboard.type('42');
    if (early) colleague(world, 12, { unit_price_vnd: '52000000' });
    else await page.route(url => url.pathname === '/api/v7/ledger', route => { colleague(world, 12, { unit_price_vnd: '52000000' }); return route.fallback(); }, { times: 1 });
    answer.open();
    await settled(page);
    await page.keyboard.type('000000');
    await page.keyboard.press('Enter');
    await settled(page);
    await page.waitForTimeout(400);
    // Đường mới so từng ô: chuyến 11 không ai đụng nên vẫn lưu, kể cả khi sổ đã đổi ở chuyến 12 trước đó (điểm 12).
    const book = nhapLoi || !early ? '41000000' : '50000000';
    assert.deepEqual([[11, 12].map(id => tripOf(world, id).unit_price_vnd), await price(page, 12).innerText()], [[book, '52000000'], nhapLoi ? lech('42.000.000') : '52.000.000']);
    if (nhapLoi) assert.equal(await said(page), CHUA_LUU_12);
    else assert.match(await said(page), /Đơn giá chuyến DEMU0000012 \(42\.000\.000 đ\).*Sổ vừa thay đổi/);
  }));
test('một mình gõ nhanh nhiều ô của một chuyến, sổ đọc lại giữa chừng mà chưa vẽ: ô nào cũng lưu, không câu báo nào', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/trips/price');
  await price(page, 12).focus();
  await key(page, '41000000');
  await answer.arrived;
  await page.locator('tr[data-row="trip-12"] [data-field="carrier"]').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Hãng');
  answer.open();
  await settled(page);
  await page.waitForTimeout(400);
  await page.keyboard.type(' mới');
  await page.keyboard.press('Enter');
  await price(page, 12).focus();
  await key(page, '42000000');
  await settled(page);
  assert.deepEqual([tripOf(world, 12).carrier, tripOf(world, 12).unit_price_vnd, await said(page)], ['Hãng mới', '42000000', '']);
}));
test('điều chỉnh ghi xong lúc con trỏ còn ở dòng đó và chuột đang bấm giữ: dòng vẫn đóng, không gửi lần hai', async () => withPage(async ({ page, world }) => {
  const answer = await gate(page, '/api/v7/months/adjust');
  await COMMANDS['điều chỉnh cả tháng'][1](page);
  await answer.arrived;
  await page.mouse.move(400, 5);
  await page.evaluate(() => { document.getElementById('app').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); });
  answer.open();
  await settled(page);
  assert.deepEqual([await page.locator('.month-adjustment-input').count(), world.adjustments.length], [0, 1]);
}));

test('không gõ ở ô nào thì sổ vẫn vẽ ngay khi lệnh xong: dòng điều chỉnh đóng, số mới lên bảng', async () => withPage(async ({ page }) => {
  await COMMANDS['điều chỉnh cả tháng'][1](page);
  await page.waitForFunction(() => window.SoKhachV7Api.busyCount() === 0);
  assert.deepEqual([await page.locator('.month-adjustment-input').count(), await page.locator('.row-more[data-more^="adjustment:"]').count()], [0, 1]);
}));

// ---- Câu hỏi còn mở: phần còn lại của sổ vẫn mới, và trả lời câu hỏi không ghi đè số người khác vừa đổi ----
const total = (page, id) => page.locator(`tr[data-row="trip-${id}"] > td:last-child`);
const addFee = async page => { await page.locator('td.fee-other[data-fee-target="trip:11"]').click(); await key(page, '500000'); };
async function askMonth(page, date = '20/08/2026') {
  await info('event_date')(page);
  await page.keyboard.press('Control+A');
  await key(page, date);
  await page.locator('.move-ask').waitFor();
}
for (const [name, ask, box, text, close] of [
  ['chuyển chuyến sang tháng khác', page => askMonth(page), '.info-input', '20/08/2026', '.move-ask .move-no'],
  ['chuyển phiếu sang tháng khác', async page => { await pay('date')(page); await page.keyboard.press('Control+A'); await key(page, '20/08/2026'); await page.locator('.move-ask').waitFor(); },
    '.saved-receipt-input', '20/08/2026', '.move-ask .move-no'],
]) test(`câu hỏi ${name} còn mở mà phụ phí vừa ghi xong: bảng hiện số mới, câu hỏi và chữ đã gõ còn nguyên`, async () => withPage(async ({ page }) => {
  await ask(page);
  await addFee(page);
  await settled(page);
  await page.keyboard.press('Escape');   // đóng khung phụ phí
  await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"] > td:last-child').innerText === '50.800.000', null, { timeout: 3000 });
  assert.deepEqual([await page.locator('.move-ask').count(), await page.locator(box).inputValue()], [1, text]);
  await page.locator(close).click();
  await page.waitForTimeout(500);
  assert.deepEqual([await page.locator('.move-ask,#app td input.money-input,.info-input,.saved-receipt-input').count(), await said(page)], [0, '']);
}));
test('giá lạ đang chờ mà phụ phí chuyến khác vừa ghi xong: bảng hiện số mới, số chờ còn nguyên, quay lại vẫn hỏi', async () => withPage(async ({ page }) => {
  await price(page, 13).focus();
  await key(page, '5');
  await price(page, 13).click();
  await page.locator('.price-ask').waitFor();
  await addFee(page);
  await settled(page);
  await page.keyboard.press('Escape');   // đóng khung phụ phí
  await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"] > td:last-child').innerText === '50.800.000', null, { timeout: 3000 });
  assert.match(await price(page, 13).innerText(), /^5\s*\?$/);
  await price(page, 13).click();
  await page.locator('.price-no').click();
  assert.equal(await page.evaluate(() => document.activeElement.value), '5');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Delete');
  await page.waitForTimeout(500);
  assert.deepEqual([await page.locator('.price-ask,.price-held,#app td input.money-input').count(), await said(page)], [0, '']);
}));
test('câu hỏi chuyển tháng vẽ lại cùng sổ rồi bấm Chuyển: ghi đúng ngày đã gõ', async () => withPage(async ({ page, world }) => {
  await askMonth(page);
  await addFee(page);
  await settled(page);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"] > td:last-child').innerText === '50.800.000', null, { timeout: 3000 });
  await readQuestion(page);
  await page.locator('.move-yes').click();
  await settled(page);
  assert.equal(tripOf(world, 13).event_date, '2026-08-20');
}));
// Bấm Chuyển lúc giá chuyến khác còn đang ghi: ô ngày chờ tới lượt, có thể rất lâu. Trước đây ô này giữ cả sổ ở số cũ, và mở Lịch sử là mất ô.
test('đã bấm Chuyển mà còn chờ giá chuyến khác: sổ vẫn vẽ số mới, mở Lịch sử không mất ô ngày; giá xong thì chuyển một lần', async () => withPage(async ({ page, world }) => {
  const held = await gate(page, '/api/v7/trips/price');
  await price(page, 12).focus();
  await key(page, '43000000');
  await held.arrived;
  await askMonth(page);
  await readQuestion(page);
  await page.locator('.move-yes').click();
  const box = () => page.locator('.info-input').evaluateAll(nodes => nodes.map(node => [node.closest('tr').dataset.row, node.value, node.readOnly]));
  const waiting = [['trip-13', '20/08/2026', true]];
  await page.waitForFunction(() => document.querySelector('td.editable[data-trip="12"][data-field="unit_price_vnd"]:not(.is-saving)'), null, { timeout: 3000 });   // sổ đã vẽ lại
  assert.deepEqual([await price(page, 12).innerText(), await box()], ['43.000.000', waiting]);
  await price(page, 11).focus();   // ô ngày đang khóa không cản sổ vẽ số gõ sau nó
  await key(page, '44000000');
  await page.waitForFunction(() => document.querySelector('td.editable[data-trip="11"][data-field="unit_price_vnd"]:not(.is-saving)')?.innerText === '44.000.000', null, { timeout: 3000 });
  assert.deepEqual(await box(), waiting);
  await page.evaluate(() => document.querySelector('.history-toggle').click());
  await page.locator('.history-panel:not([hidden])').waitFor();
  assert.deepEqual(await box(), waiting);
  held.open();
  await settled(page);
  assert.deepEqual([tripOf(world, 12).unit_price_vnd, tripOf(world, 13).event_date, posts(world).filter(([url]) => url === '/api/v7/trips/info').length], ['43000000', '2026-08-20', 1]);
  assert.deepEqual([await page.locator('.info-input').count(), await said(page)], [0, ''], 'dòng rời bảng vì chính lệnh này: không báo Chưa lưu');
}));
// Phụ phí của chuyến 11 còn trên đường gửi, câu hỏi của chuyến 13 đang mở, con trỏ ở Giữ ngày cũ, rồi máy chủ trả lời: sổ vẽ lại.
const moves = world => posts(world).filter(([url]) => url === '/api/v7/trips/info').length;
for (const [name, answer, date, sent] of [
  ['Enter hai lần: giữ ngày cũ', async page => { await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); }, '2026-09-17', 0],
  ['Esc: giữ ngày cũ', page => page.keyboard.press('Escape'), '2026-09-17', 0],
  ['→ rồi Enter: chuyển đúng ngày đã gõ', async page => { await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); }, '2026-08-20', 1],
  ['bấm lại vào ô ngày, gõ ngày khác: câu hỏi đóng, lưu ngày mới', async page => {
    await page.locator('.info-input').click();
    assert.equal(await page.locator('.move-ask').count(), 0);
    await page.keyboard.press('Control+A');
    await key(page, '20/09/2026');
  }, '2026-09-20', 1],
]) test(`sổ vẽ lại lúc đang hỏi chuyển tháng của chuyến, ${name}`, async () => withPage(async ({ page, world }) => {
  const fee = await gate(page, '/api/v7/trips/fees/add');
  await addFee(page);
  await fee.arrived;
  await page.keyboard.press('Escape');
  await askMonth(page);
  await page.evaluate(() => { window.oldRow = document.querySelector('tr[data-row="trip-11"]'); });
  fee.open();
  await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"] > td:last-child').innerText === '50.800.000', null, { timeout: 5000 });
  assert.equal(await page.evaluate(() => window.oldRow.isConnected), false, 'sổ chưa vẽ lại');
  assert.deepEqual([await page.locator('.move-ask').count(), await page.evaluate(() => document.activeElement.className), await page.locator('.info-input').inputValue()],
    [1, 'move-no', '20/08/2026']);
  await answer(page);
  await settled(page);
  await page.waitForTimeout(500);
  assert.deepEqual([tripOf(world, 13).event_date, moves(world), await page.locator('.move-ask').count()], [date, sent, 0]);
}));
for (const [when, early] of [['trước khi câu hỏi hiện', true], ['lúc câu hỏi đang mở', false]]) {
  test(`người khác đổi ngày của chuyến ${when}: bấm Chuyển không ghi đè, màn hiện ngày mới, câu báo giữ ngày đã gõ`, async () => withPage(async ({ page, world }) => {
    const change = () => { tripOf(world, 13).event_date = '2026-09-28'; world.version += 1; };
    if (early) {
      const held = await gate(page, '/api/v7/trips/fees/add');
      await addFee(page);
      await held.arrived;
      await page.keyboard.press('Escape');
      await info('event_date')(page);
      await page.keyboard.press('Control+A');
      await page.keyboard.type('20/08');
      const post = page.waitForResponse('**/api/v7/trips/fees/add');
      held.open();
      await post;
      change();
      await settled(page);
      await key(page, '/2026');
    } else {
      await askMonth(page);
      const post = page.waitForResponse('**/api/v7/trips/fees/add');
      await addFee(page);
      await post;
      change();
      await settled(page);
      await page.keyboard.press('Escape');
    }
    await readQuestion(page);
    await page.locator('.move-yes').click();
    await settled(page);
    await page.waitForTimeout(400);
    assert.deepEqual([tripOf(world, 13).event_date, posts(world).some(([url]) => url === '/api/v7/trips/info')], ['2026-09-28', false]);
    assert.match(await page.locator('tr[data-row="trip-13"]').innerText(), /28\/09/);
    assert.match(await said(page), /Chưa lưu ô ngày của chuyến DEMU0000013 \(20\/08\/2026\)/);
  }));
}
// Đường nhập mới, Hoàn tác bị từ chối: câu nêu chuyến và ngày không được đưa về, cùng dạng với các câu "Chưa lưu ô ngày của chuyến …".
const undoRefused = (what, iso) => `Chưa lưu ô ngày của ${what} (${iso.split('-').reverse().join('/')}): chưa hoàn tác được, ngày của dòng này vừa đổi thêm lần nữa.`;
test('Hoàn tác chuyển tháng mà người khác vừa đổi ngày chuyến đó lần nữa: không ghi đè', async () => withPage(async ({ page, world }) => {
  const old = tripOf(world, 13).event_date;
  await askMonth(page);
  await readQuestion(page);
  await page.locator('.move-yes').click();
  await settled(page);
  await page.locator('.month-chip[data-month="2026-09-01"], .month-chip[data-month="2026-09"]').first().click();
  await page.locator('.ghost-undo').waitFor();
  const held = await gate(page, '/api/v7/trips/price');
  await price(page, 12).focus();
  await key(page, '43000000');
  await held.arrived;
  await page.locator('.ghost-undo').click();
  // Đường nhập mới gửi Hoàn tác ngay sau lệnh giá, không đọc lại sổ xen giữa: đổi trước để máy chủ phải xét ngày đã thấy và từ chối.
  if (nhapLoi) tripOf(world, 13).event_date = '2026-08-25';
  const post = page.waitForResponse('**/api/v7/trips/price');
  held.open();
  await post;
  tripOf(world, 13).event_date = '2026-08-25';
  await settled(page);
  assert.deepEqual([tripOf(world, 13).event_date, posts(world).filter(([url]) => url === '/api/v7/trips/info').length], ['2026-08-25', nhapLoi ? 2 : 1]);
  if (nhapLoi) assert.ok((await said(page)).includes(undoRefused('chuyến DEMU0000013', old)), await said(page));
}));
// Đang gõ dở thì sổ hoãn vẽ, nên nút Hoàn tác cũ còn trên màn trong khi danh sách chuyến vừa chuyển đã đổi: nút phải nhớ chuyến của nó.
const dateOfRow = (world, key) => { const [kind, id] = key.split('-'); return kind === 'trip' ? tripOf(world, Number(id)).event_date : world.legacy.find(row => row.id === Number(id)).current.event_date; };
const undoOf = (page, container) => page.locator('tr.ghost', { hasText: container }).locator('.ghost-undo');
async function moveRow(page, key, date) {
  await page.locator(`tr[data-row="${key}"] [data-field="event_date"]`).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type(date);
  await page.keyboard.press('Enter');
  await readQuestion(page);
  await page.locator('.move-yes').click();
}
async function typeWhileSaving(page, path, command) {
  const answer = await gate(page, path);
  await command();
  await answer.arrived;
  await price(page, 14).focus();
  await page.keyboard.type('41');
  answer.open();
  await page.waitForFunction(() => window.SoKhachV7Api.busyCount() === 0);
  assert.equal(await page.locator('#app td input.money-input').inputValue(), '41', 'sổ đã vẽ lại, ca này không còn đo lúc hoãn vẽ');
}
const fourth = world => { world.trips.push({ ...structuredClone(world.trips[2]), id: 14, container: 'DEMU0000014', event_date: '2026-09-18' }); };
for (const [name, rows] of [
  ['ba chuyến', [['trip-11', 'DEMU0000011'], ['trip-12', 'DEMU0000012'], ['trip-13', 'DEMU0000013']]],
  ['hai chuyến', [['trip-11', 'DEMU0000011'], ['trip-12', 'DEMU0000012']]],
  ['dòng sổ gốc lẫn chuyến', [['legacy-21', 'OLDU0000001'], ['legacy-22', 'OLDU0000002'], ['trip-13', 'DEMU0000013']]],
]) test(`vừa chuyển tháng ${name}, Hoàn tác dòng đầu rồi gõ ngay ô khác, Hoàn tác dòng thứ hai: đúng dòng đó về, dòng khác ở yên`, async () => withPage(async ({ page, world }) => {
  const old = Object.fromEntries(rows.map(([key]) => [key, dateOfRow(world, key)]));
  for (const [key] of rows) { await viewMonth(page, '2026-09'); await moveRow(page, key, '20/08/2026'); await settled(page); }
  await viewMonth(page, '2026-09');
  const [[first, firstName], [second, secondName], ...rest] = rows;
  await typeWhileSaving(page, first.startsWith('trip') ? '/api/v7/trips/info' : '/api/v7/legacy/edit', () => undoOf(page, firstName).click());
  await undoOf(page, secondName).click();
  await settled(page);
  assert.deepEqual(Object.fromEntries(rows.map(([key]) => [key, dateOfRow(world, key)])),
    { [first]: old[first], [second]: old[second], ...Object.fromEntries(rest.map(([key]) => [key, '2026-08-20'])) });
}, fourth));
// Sau một ô giá, sổ đọc lại rồi nhớ dòng người khác vừa đổi mà màn chưa vẽ (HANG-DOI-GIU-SO-01). Nút Hoàn tác đi qua cùng chỗ chặn đó:
// chỉ mình mình ghi thì không bao giờ bị chặn, người khác vừa đổi dòng ấy thì bị chặn cho tới khi màn hiện số mới.
for (const [kind, row, container, path] of [['chuyến', 'trip-13', 'DEMU0000013', '/api/v7/trips/info'], ['dòng sổ gốc', 'legacy-22', 'OLDU0000002', '/api/v7/legacy/edit']]) {
  const moveThenPrice = async (page, world) => {
    const old = dateOfRow(world, row);
    await moveRow(page, row, '20/08/2026');
    await settled(page);
    await viewMonth(page, '2026-09');
    const answer = await gate(page, '/api/v7/trips/price');
    await price(page, 12).focus();
    await key(page, '43000000');
    await answer.arrived;
    return { old, answer };
  };
  const sentUndo = world => posts(world).filter(([url, sent]) => url === path && sent.field === 'event_date').length - 1;
  for (const [when, press] of [
    ['giá lưu xong', async (page, answer) => { answer.open(); await settled(page); await undoOf(page, container).click(); }],
    ['giá còn đang lưu', async (page, answer) => { await undoOf(page, container).click(); answer.open(); }],
    ['giá lưu xong mà đang gõ dở ô khác', async (page, answer) => {
      await price(page, 14).focus();
      await page.keyboard.type('41000000');
      answer.open();
      await settled(page);
      await undoOf(page, container).click();
    }],
  ]) test(`một mình chuyển tháng ${kind}, sửa giá chuyến khác, bấm Hoàn tác lúc ${when}: dòng về ngày cũ, không câu báo nào`, async () => withPage(async ({ page, world }) => {
    const { old, answer } = await moveThenPrice(page, world);
    await press(page, answer);
    await settled(page);
    await page.waitForFunction(() => !document.querySelector('tr.ghost'), null, { timeout: 3000 });
    assert.deepEqual([dateOfRow(world, row), sentUndo(world), tripOf(world, 12).unit_price_vnd, await said(page)], [old, 1, '43000000', '']);
  }, fourth));
  for (const [what, change, kept] of [
    ['ngày', cells => { cells.event_date = '2026-08-25'; }, '2026-08-25'],
    ['nơi đi', cells => { cells.origin = 'KHO CỦA HỌ'; }, '2026-08-20'],
  ]) test(`chuyển tháng ${kind}, sửa giá chuyến khác, lúc đó người khác đổi ${what} của dòng ấy mà màn chưa vẽ: Hoàn tác bị từ chối, nói ngày nào; màn vẽ xong bấm lại được`, async () => withPage(async ({ page, world }) => {
    const { old, answer } = await moveThenPrice(page, world);
    await price(page, 14).focus();
    await page.keyboard.type('41000000');
    await page.route(url => url.pathname === '/api/v7/ledger', route => {
      change(row.startsWith('trip') ? tripOf(world, 13) : world.legacy.find(item => item.id === 22).current);
      world.version += 1;
      return route.fallback();
    }, { times: 1 });
    answer.open();
    await settled(page);
    await undoOf(page, container).click();
    await settled(page);
    // Đường nhập mới: Hoàn tác là một lệnh mang ngày mà lần đổi đó để lại (giao thức mục 7). Người khác đổi ô khác thì vẫn về được (quyết định 12);
    // đổi chính ngày đó thì máy chủ từ chối, bấm lại vẫn từ chối.
    if (nhapLoi && what === 'nơi đi') {
      assert.deepEqual([dateOfRow(world, row), sentUndo(world), await page.locator('tr.ghost').count()], [old, 1, 0]);
      return;
    }
    if (nhapLoi) {
      assert.deepEqual([dateOfRow(world, row), sentUndo(world)], [kept, 1]);
      const sentence = undoRefused(`${row.startsWith('trip') ? 'chuyến' : 'dòng'} ${container}`, old);
      assert.ok((await said(page)).includes(sentence), await said(page));
      await undoOf(page, container).click();
      await settled(page);
      assert.deepEqual([dateOfRow(world, row), sentUndo(world), await page.locator('tr.ghost').count()], [kept, 2, 1]);
      return;
    }
    assert.deepEqual([dateOfRow(world, row), sentUndo(world)], [kept, 0]);
    assert.match(await said(page), new RegExp(`ô ngày của ${kind === 'chuyến' ? 'chuyến' : 'dòng'} ${container} \\(\\d\\d/09/2026\\)`));
    await undoOf(page, container).click();
    await settled(page);
    assert.deepEqual([dateOfRow(world, row), sentUndo(world), await page.locator('tr.ghost').count()], [old, 1, 0]);
  }, fourth));
}
// Sửa tay ngày của một chuyến đã chuyển cũng đổi danh sách đó.
for (const [name, date, saved] of [['về lại tháng cũ', '15/09/2026', '2026-09-15'], ['sang tháng thứ ba', '10/07/2026', '2026-07-10']]) {
  test(`sửa tay chuyến vừa chuyển ${name} rồi gõ ngay ô khác, Hoàn tác một chuyến khác: đúng chuyến đó về`, async () => withPage(async ({ page, world }) => {
    await moveRow(page, 'trip-11', '20/08/2026');
    await settled(page);
    for (const key of ['trip-12', 'trip-13']) { await viewMonth(page, '2026-08'); await moveRow(page, key, '20/07/2026'); await settled(page); }
    await viewMonth(page, '2026-08');
    await typeWhileSaving(page, '/api/v7/trips/info', () => moveRow(page, 'trip-11', date));
    await undoOf(page, 'DEMU0000012').click();
    await settled(page);
    assert.deepEqual([11, 12, 13].map(id => tripOf(world, id).event_date), [saved, '2026-08-16', '2026-07-20']);
  }, world => {
    fourth(world);
    for (const id of [12, 13, 14]) Object.assign(tripOf(world, id), { month: '2026-08-01', event_date: `2026-08-${id + 4}` });
    world.locks.push({ month: '2026-08-01', locked: false }, { month: '2026-07-01', locked: false });
  }));
}
for (const [what, change] of [['xóa chuyến', trip => { trip.deleted = true; }], ['chuyển chuyến sang tháng 10', trip => { Object.assign(trip, { event_date: '2026-10-02', month: '2026-10-01' }); }]]) {
  test(`người khác ${what} lúc câu hỏi chuyển tháng của nó đang mở: câu hỏi mất theo dòng, câu báo giữ ngày đã gõ`, async () => withPage(async ({ page, world }) => {
    await askMonth(page);
    const post = page.waitForResponse('**/api/v7/trips/fees/add');
    await addFee(page);
    await post;
    change(tripOf(world, 13));
    world.version += 1;
    await settled(page);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.move-ask,tr[data-row="trip-13"]'), null, { timeout: 3000 });
    assert.equal(await said(page), 'Chưa lưu ngày "20/08/2026" của chuyến DEMU0000013: dòng này không còn trong bảng đang hiện.');
    assert.equal(await total(page, 11).innerText(), '50.800.000');
  }));
}
test('người khác xóa chuyến lúc giá lạ của nó đang chờ: câu báo nêu đơn giá đã gõ, không bảo nhập lại vào ô đã mất', async () => withPage(async ({ page, world }) => {
  await price(page, 13).focus();
  await key(page, '5');
  await page.locator('.price-held').waitFor();
  const post = page.waitForResponse('**/api/v7/trips/fees/add');
  await addFee(page);
  await post;
  tripOf(world, 13).deleted = true;
  world.version += 1;
  await settled(page);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.price-held,tr[data-row="trip-13"]'), null, { timeout: 3000 });
  if (!nhapLoi) assert.equal(await said(page), 'Chưa lưu đơn giá "5" của chuyến DEMU0000013: dòng này không còn sửa được trong sổ.');
  else {   // điểm 11: chuyến đã xóa thì số về khay "Chưa vào ô nào", kèm chỗ cũ
    const chip = page.locator('.loi-cuoi .loi-so');
    assert.deepEqual([await chip.allInnerTexts(), await chip.getAttribute('title'), await said(page)],
      [['5'], 'đơn giá của chuyến DEMU0000013', 'Chưa lưu Đơn giá chuyến DEMU0000013 (5 đ): dòng này không còn trong sổ.']);
  }
}));
