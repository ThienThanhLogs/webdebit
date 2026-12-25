/* Trình duyệt (Playwright): gõ số ở ô cột phụ phí rồi rời ô thì số được lưu, như ô Đơn giá (SO-GON-08 (4), specs/nhap-nhanh-01.md bước 1).
 * Trước đó ô này chỉ nghe Enter và Esc: rời ô thì số nằm lại trong ô nhập, sổ vẽ lại hay chuyển trang là mất.
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled } = require('./so-khach-v7-browser-world');

// Chuyến 11 đang có Bảo hiểm 200.000 kèm ghi chú, chuyến 12 chưa có phí, chuyến 13 ở tháng trước.
const withPage = (run, setup = () => {}) => openPage(run, world => {
  const [first] = world.trips;
  world.feeColumns = [4];
  world.todayMonth = '2026-09-01';   // tháng hiện tại mới hiện đủ cột phí trống (SO-GON-07)
  world.trips = [{ ...first, fee_lines: [{ id: 701, fee_type_id: 4, amount_vnd: '200000', note: 'hai ngày' }], other_fee_vnd: '200000', amount_vnd: '50200000' },
    { ...first, id: 12, container: 'DEMU1234568', event_date: '2026-09-16' },
    { ...first, id: 13, month: '2026-08-01', container: 'DEMU1234569', event_date: '2026-08-20' }];
  setup(world);
});
const fee = (page, target, type = 4) => page.locator(`td.fee.own[data-fee-target="${target}"][data-fee-type="${type}"]`);
const price = page => page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]');
const away = page => page.locator('.book-head').click({ position: { x: 5, y: 5 } });   // chỗ trống trên đầu sổ
const openBoxes = page => page.locator('.fee-own-input').count();
// Lệnh của bảng chuyến đã gửi: [đường, đích, số]; số là null hoặc '' khi xóa.
const sent = world => posts(world).filter(([path]) => /\/(trips|legacy)\//.test(path)).map(([path, body]) => [path.replace('/api/v7/', ''),
  body.target ? Object.values(body.target)[0] : body.trip_id ?? body.legacy_row_id, body[['amount_vnd', 'domestic_vnd', 'value', 'unit_price_vnd'].find(name => name in body)]]);
const type = async (page, cell, text) => { await cell.click(); await page.keyboard.type(text); };   // bấm ô: số cũ được chọn sẵn, gõ là đè
const clear = async (page, cell) => { await cell.click(); await page.keyboard.press('Delete'); };
const box = page => page.locator('.fee-confirm');
const isFocused = cell => cell.evaluate(td => td === document.activeElement);

test('gõ phí chuyến trên, bấm thẳng sang ô phí chuyến dưới, gõ tiếp rồi Enter: lưu cả hai số, mỗi ô một lệnh; ghi chú của khoản còn nguyên', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '500000');
  await type(page, fee(page, 'trip:12'), '300000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000'], ['trips/fees/set', 12, '300000']]);
  assert.deepEqual([await fee(page, 'trip:11').innerText(), await fee(page, 'trip:12').innerText()], ['500.000', '300.000']);
  assert.equal(await page.getByText('Chưa lưu "').count(), 0);
  assert.deepEqual(world.trips[0].fee_lines.map(line => [line.amount_vnd, line.note]), [['500000', 'hai ngày']]);
}));

const LEAVE = {
  'bấm ô đơn giá cùng dòng': page => price(page).click(),
  'bấm chỗ trống': away,
  'bấm sang tháng khác': page => page.locator('.month-chip[data-month="2026-08"]').click(),
  'Tab': page => page.keyboard.press('Tab'),
};
for (const [name, leave] of Object.entries(LEAVE)) {
  test(`gõ phí rồi ${name}: lưu đúng một lần, không còn ô nhập bỏ quên`, async () => withPage(async ({ page, world }) => {
    await type(page, fee(page, 'trip:11'), '500000');
    await leave(page);
    await settled(page);
    assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
    assert.equal(await openBoxes(page), 0);
  }));
}

test('Tab rời ô phí: tiêu điểm sang ô kế trong cùng dòng, kể cả sau khi sổ đọc lại', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '500000');
  await page.keyboard.press('Tab');
  await settled(page);
  assert.equal(sent(world).length, 1);
  assert.deepEqual(await page.evaluate(() => { const now = document.activeElement; return [now.closest('tr')?.dataset.row, now.matches('.fee-other')]; }), ['trip-11', true]);
}));

test('chỉ dùng bàn phím: Enter xuống chuyến dưới, gõ thẳng số vào ô đang đứng rồi Shift+Tab: lưu cả hai, tiêu điểm đứng lại ở ô đó như ô Đơn giá', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '500000');
  await page.keyboard.press('Enter');
  await page.keyboard.type('300000');
  await page.keyboard.press('Shift+Tab');
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000'], ['trips/fees/set', 12, '300000']]);
  assert.ok(await isFocused(fee(page, 'trip:12')));
}));

// Trang chỉ giữ người dùng lại khi còn lệnh đang lưu; số nằm trong ô nhập không phải lệnh nên trước đây chuyển trang là mất, không báo gì.
test('gõ phí rồi bấm link sang trang khác: số vào hàng đợi trước nên trang ở lại tới khi lưu xong', async () => withPage(async ({ page, world }) => {
  let release;
  const gate = new Promise(done => { release = done; });
  await page.route('**/api/v7/trips/fees/set', async route => { await gate; await route.continue(); });
  const here = page.url();
  await type(page, fee(page, 'trip:11'), '500000');
  await page.locator('a[href="/bang-thu.html"]:visible').click();
  await page.waitForLoadState();
  assert.equal(page.url(), here, 'chưa lưu xong thì chưa chuyển trang');
  release();
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
}));

// Ô phí còn mở là trang ngừng tự cập nhật (busyChecks): một ô bỏ quên làm cả sổ đứng yên.
test('mở ô phí rồi rời ô mà không đổi số: không gửi lệnh, ô hiện lại số cũ, sổ vẫn tự cập nhật', async () => withPage(async ({ page, world }) => {
  const before = await fee(page, 'trip:11').innerHTML();
  for (const leave of [away, LEAVE.Tab]) {
    await fee(page, 'trip:11').click();
    await leave(page);
    await settled(page);
    assert.deepEqual([sent(world), await openBoxes(page), await fee(page, 'trip:11').innerHTML()], [[], 0, before]);
  }
  const reads = world.reads;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await settled(page);
  assert.ok(world.reads > reads, 'quay lại trang thì sổ được đọc lại');
}));

test('chữ không phải số tiền rồi rời ô: không gửi, chữ còn nguyên và ô nói lý do; Esc trả số cũ, không gửi', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '5x');
  await away(page);
  await settled(page);
  assert.deepEqual(sent(world), []);
  assert.equal(await fee(page, 'trip:11').locator('input').inputValue(), '5x');
  assert.notEqual(await fee(page, 'trip:11').locator('.cell-error').innerText(), '', 'ô nói vì sao chưa lưu');
  await fee(page, 'trip:11').locator('input').press('Escape');
  assert.ok(await isFocused(fee(page, 'trip:11')), 'Esc đứng lại ở chính ô đó');
  await away(page);
  await settled(page);
  assert.deepEqual([sent(world), await fee(page, 'trip:11').innerText()], [[], '200.000']);
}));

test('Enter ở ô phí: một lệnh dù ô mất tiêu điểm ngay sau đó, con trỏ xuống ô phí chuyến dưới', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '500000');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.feeTarget), 'trip:12');
  await away(page);
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
}));

// Sang cửa sổ khác, Chromium cũng bắn blur cho ô đang gõ, nhưng lúc đó trang không có tiêu điểm và ô vẫn là phần tử đang chọn (đo 23/12/2026 bằng bản
// Chromium đầy đủ chạy ẩn). Playwright giữ trang luôn có tiêu điểm nên ở đây dựng lại đúng trạng thái đó.
test('đang gõ dở số phí mà sang cửa sổ khác: không gửi số dở; quay lại gõ nốt rồi Enter thì lưu số đủ', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '50000');
  await fee(page, 'trip:11').locator('input').evaluate(input => {
    document.hasFocus = () => false;
    input.dispatchEvent(new FocusEvent('blur'));
    delete document.hasFocus;
  });
  await settled(page);
  assert.deepEqual(sent(world), []);
  await page.keyboard.type('0');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
}));

// Xóa tiền chỉ vì rời ô dễ lỡ tay hơn gõ nhầm một số, nên hỏi đúng câu của phím Delete (người dùng chốt 23/12/2026, PHI-ROI-O-01).
const twoLines = world => {
  Object.assign(world.trips[0], { other_fee_vnd: '250000', amount_vnd: '50250000' });
  world.trips[0].fee_lines.push({ id: 702, fee_type_id: 4, amount_vnd: '50000', note: null });
};
test('xóa trắng ô phí rồi rời ô: hỏi trước, nêu từng khoản sẽ mất; Thôi thì giữ nguyên, đồng ý thì gửi một lệnh xóa', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await clear(page, cell);
  await away(page);
  assert.equal(await box(page).locator('h2').innerText(), 'Xóa 2 khoản phụ phí?');
  assert.deepEqual((await box(page).locator('.fee-voidlist li').allInnerTexts()).map(text => text.split(' ').at(-1)), ['200.000', '50.000']);
  await box(page).locator('.fee-no:focus').waitFor();   // Enter gõ theo đà là Thôi, không phải xóa
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([sent(world), await cell.innerText(), await openBoxes(page), await isFocused(cell)], [[], '250.000', 0, true]);
  await clear(page, cell);
  await page.keyboard.press('Tab');
  await box(page).locator('.fee-yes').click();
  await settled(page);
  assert.deepEqual([sent(world), await cell.innerText(), await isFocused(cell)], [[['trips/fees/set', 11, null]], '', true]);
}, twoLines));

test('xóa trắng ô phí rồi Enter: xóa luôn, không hỏi, như trước', async () => withPage(async ({ page, world }) => {
  await clear(page, fee(page, 'trip:11'));
  await page.keyboard.press('Enter');
  assert.equal(await box(page).isVisible(), false);
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, null]]);
}, twoLines));

test('xóa trắng ô phí rồi bấm link sang trang khác: hộp hỏi hiện ra, trang ở lại', async () => withPage(async ({ page, world }) => {
  const here = page.url();
  await clear(page, fee(page, 'trip:11'));
  await page.locator('a[href="/bang-thu.html"]:visible').click();
  await box(page).locator('.fee-no').click();
  await settled(page);
  assert.deepEqual([page.url(), sent(world), await fee(page, 'trip:11').innerText()], [here, [], '200.000']);
}));

test('dòng sổ gốc có Thành tiền khác đơn giá + phụ phí: rời ô phí cũng hỏi trước; Thôi thì trả ô cũ, Ghi thì gửi một lệnh', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'legacy:22'), '1000000');
  await away(page);
  assert.equal(await box(page).locator('h2').innerText(), 'Thành tiền sẽ đổi');
  assert.deepEqual(sent(world), []);
  await box(page).locator('.fee-no').click();
  await settled(page);
  assert.deepEqual([sent(world), await fee(page, 'legacy:22').innerText(), await openBoxes(page)], [[], '', 0]);
  await type(page, fee(page, 'legacy:22'), '1000000');
  await away(page);
  await box(page).locator('.fee-yes').click();
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 22, '1000000']]);
}, world => { world.legacy[1].current.counted_vnd = '95000000'; }));

// Đang xem trước "Tách phụ phí theo bảng PS", ô hiện số dự kiến chưa có trong sổ: ghé qua ô không phải là đồng ý ghi số đó.
test('ô phí đang hiện số dự kiến của bảng PS: mở ra rồi rời đi thì không ghi, số dự kiến còn nguyên', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await page.locator('.ps-approve').click();
  assert.equal(await cell.innerText(), '700.000');
  await cell.click();
  await away(page);
  await settled(page);
  assert.deepEqual([sent(world), await cell.innerText(), await openBoxes(page)], [[], '700.000', 0]);
}, world => {
  const line = { fee_type_id: 9, amount_vnd: '700000', note: null };
  Object.assign(world.trips[0], { fee_lines: [{ id: 701, ...line }], other_fee_vnd: '700000', amount_vnd: '50700000' });
  world.psFees = { snapshot_sha256: 'b'.repeat(64), ready_count: 1, review_count: 0, review: [], ready: [{ key: 'thu', container: 'DEMU1234567', date: '2026-09-15', source_row: 3,
    bill_month: '09/2026', ps_source: 'PS T9', ps_total: null, web_total: null, message: '', target_kind: 'trip', target_id: 11, month: '2026-09', status: 'READY',
    before: [{ id: 701, ...line }], after: [{ ...line, fee_type_id: 4 }] }] };
}));

// Số chưa lưu được phải còn đọc được: trong ô khi ô còn mở, rồi ở câu "Chưa lưu …" khi sổ vẽ lại.
test('rời ô phí lúc sổ chưa nhận lệnh: ô giữ số và nói lý do; sổ vẽ lại thì câu "Chưa lưu" ở lại, mở ô gõ lại là lưu', async () => withPage(async ({ page, world }) => {
  let release;
  const gate = new Promise(done => { release = done; }), cell = fee(page, 'trip:12');
  await page.route(url => url.pathname === '/api/v7/trips/price', async route => { await gate; await route.continue(); });
  await page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '45000000\n46000000');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await page.locator('.paste-write').click();   // đang ghi giá vừa dán: hàng đợi chưa nhận lệnh khác
  await type(page, cell, '300000');
  await away(page);
  assert.equal(await cell.locator('input').inputValue(), '300000');
  assert.match(await cell.locator('.cell-error').innerText(), /Đang ghi các giá vừa dán/);
  release();
  await settled(page);
  assert.equal(await cell.locator('.unsaved').innerText(), 'Chưa lưu "300000"');
  await type(page, cell, '300000');
  await away(page);
  await settled(page);
  assert.deepEqual([sent(world).at(-1), await cell.innerText()], [['trips/fees/set', 12, '300000'], '300.000']);
}));

test('chữ sai bỏ lại ở một ô phí: câu "Chưa lưu" còn đó qua các lần lưu ô khác, tới khi chính ô đó nhận số khác', async () => withPage(async ({ page, world }) => {
  const cell = fee(page, 'trip:11');
  await type(page, cell, '5x');
  for (const amount of ['300000', '400000']) {
    await type(page, fee(page, 'trip:12'), amount);   // câu nằm trong ô của nó: ô phí dòng dưới vẫn bấm được
    await page.keyboard.press('Enter');
    await settled(page);
    assert.equal(await cell.locator('.unsaved').innerText(), 'Chưa lưu "5x"');
  }
  assert.equal(await page.locator('.unsaved').count(), 1);
  await cell.focus();
  await page.keyboard.press('Delete');
  await box(page).locator('.fee-yes').click();
  await settled(page);
  assert.deepEqual([await cell.innerText(), await page.locator('.unsaved').count(), world.trips[0].fee_lines], ['', 0, []]);
}));

// Ô Nội địa mở chung hàm với ô cột riêng nhưng đi lệnh khác và không đổi Thành tiền (COT-CUOC-TAU-01).
const withDomestic = world => {
  world.feeTypes.push({ id: 20, name: 'Cước tàu trả hộ', kind: 'service', sign: 'negative', system_key: 'ocean', active: true, sort: 9 });
  world.bookColumns = [20];
};
for (const [target, path, id, blank] of [['trip:11', 'trips/domestic', 11, null], ['legacy:22', 'legacy/edit', 22, '']]) {
  test(`ô Nội địa của ${target.startsWith('trip') ? 'chuyến web' : 'dòng sổ gốc'}: rời ô là lưu bằng đúng lệnh của nó, xóa trắng thì hỏi trước, Thành tiền không đổi`, async () => withPage(async ({ page, world }) => {
    const cell = fee(page, target, 'domestic'), total = page.locator(`tr[data-row="${target.replace(':', '-')}"] > td:last-child`), before = await total.innerText();
    await type(page, cell, '800000');
    await away(page);
    await settled(page);
    assert.deepEqual([sent(world), await cell.innerText(), await total.innerText()], [[[path, id, '800000']], '800.000', before]);
    for (const [answer, commands, shown] of [['.fee-no', 1, '800.000'], ['.fee-yes', 2, '']]) {
      await clear(page, cell);
      await away(page);
      assert.match(await box(page).innerText(), /Xóa số Nội địa\?[^]*800\.000/);
      await box(page).locator(answer).click();
      await settled(page);
      assert.deepEqual([sent(world).length, await cell.innerText(), await total.innerText()], [commands, shown, before]);
    }
    assert.deepEqual(sent(world).at(-1), [path, id, blank]);
  }, withDomestic));
}

// Luật "rời ô là lưu" từng chỉ nằm trong tài liệu: mỗi loại ô tự viết cách lưu nên ô cột phí bỏ sót mà không test nào đỏ. Ca này đi qua mọi loại ô
// gõ được đang có trên bảng chuyến, nên loại ô thêm sau này cũng phải theo.
test('mọi loại ô gõ được của bảng chuyến: gõ rồi bấm ra chỗ khác là gửi đúng một lệnh, không còn ô nhập bỏ quên', async () => withPage(async ({ page, world }) => {
  const rows = 'table.trip-list tr:is([data-row="trip-11"],[data-row="legacy-22"])';
  const kinds = await page.locator(`${rows} :is(.editable,.info-edit,.fee-edit)`).evaluateAll(cells => cells.map(cell => [cell.closest('tr').dataset.row,
    cell.dataset.field ? `[data-field="${cell.dataset.field}"]` : `[data-fee-type="${cell.dataset.feeType}"]`]));
  assert.ok(kinds.length >= 18, `mới thấy ${kinds.length} ô`);
  const text = { '[data-field="event_date"]': '16/09/2026', '[data-field="container"]': 'DEMU7654321' };
  for (const [index, [row, kind]] of kinds.entries()) {
    const cell = page.locator(`tr[data-row="${row}"] ${kind}`);
    await type(page, cell, text[kind] ?? (/_vnd|fee-type/.test(kind) ? '45000000' : 'Chữ thử'));
    await away(page);
    await settled(page);
    assert.deepEqual([sent(world).length, await page.locator('table.trip-list input:not([type="checkbox"])').count()], [index + 1, 0], `${row} ${kind}`);
  }
}, withDomestic));
