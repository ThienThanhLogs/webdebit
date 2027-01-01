/* Trình duyệt (Playwright) cho đối chiếu Sheet và Làm mới trên sổ khách V7. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, withPage, tripCell, posts, viewMonth, reload, settled, readQuestion } = require('./so-khach-v7-browser-world');
test('chuyến mới hiện vàng; dòng khác hiện đỏ; duyệt lô giữ giá trống ngoài công nợ', async () => withPage(async ({ page, world, shot }) => {
  // Chuyến mới ở tháng hiện tại, dòng lệch ở tháng 9 (đang xem): mỗi tháng một màn (SO-GON-05).
  await viewMonth(page, clock);
  assert.equal(await page.locator('tr.sheet-new').count(), 1);
  await viewMonth(page, '2026-09');
  assert.equal(await page.locator('[data-row="legacy-21"].sheet-conflict').count(), 1);
  // SO-KHACH-MOT-TO-01 (6): mỗi ô ghi khác (Shipper, Nơi đi) có một khung quanh chữ của nó; bấm khung nào cũng mở cùng khung đối chiếu.
  const boxes = page.locator('[data-row="legacy-21"] .sheet-diff');
  assert.deepEqual(await boxes.allTextContents(), ['Chủ hàng thử', 'Nơi C']);
  await boxes.first().click();
  assert.match(await page.locator('.sheet-detail').innerText(), /Xe 2/);
  assert.match(await page.locator('.sheet-detail').innerText(), /Web: Xe 1/);
  assert.match(await page.locator('.sheet-detail').innerText(), /Giữ web/);
  assert.match(await page.locator('.sheet-detail').innerText(), /Lấy Sheet/);
  await shot('doi-chieu-sheet');
  await page.locator('.sheet-choice-actions button[data-sheet-decision="use_sheet"]').first().click();
  // CHO-GHI-01: chờ lệnh lấy Sheet có phản hồi và sổ đọc lại (khung mở sẵn cột lệch kế tiếp), không chờ chữ trên màn.
  await settled(page);
  assert.match(await page.locator('.sheet-detail').innerText(), /Điểm đi/);
  assert.equal(await page.locator('.sheet-detail').count(), 1);
  // Còn một chỗ khác thì còn một khung; khung bấm lần nữa là đóng, nút Đóng trong khung đối chiếu cũng vậy.
  assert.deepEqual([await boxes.count(), await boxes.getAttribute('aria-expanded')], [1, 'true']);
  await boxes.click();
  assert.deepEqual([await page.locator('.sheet-detail').count(), await boxes.getAttribute('aria-expanded')], [0, 'false']);
  await boxes.click();
  await page.locator('.sheet-detail .sheet-detail-close').click();
  assert.deepEqual([await page.locator('.sheet-detail').count(), await boxes.getAttribute('aria-expanded')], [0, 'false']);
  await boxes.click();
  await page.locator('.sheet-detail [data-sheet-decision="keep_web"]').click();
  await page.waitForFunction(() => !document.querySelector('[data-row="legacy-21"].sheet-conflict'));
  await settled(page);
  assert.equal(world.requests.at(-1).path, '/api/v7/sheet/resolve');
  await settled(page);
  assert.equal(world.requests.at(-1).body.field, 'origin');
  await settled(page);
  assert.equal(world.requests.at(-1).body.source_row, 8);
  await settled(page);
  assert.equal(world.requests.at(-1).body.target_id, 21);
  await settled(page);
  assert.equal(world.requests.at(-1).body.decision, 'keep_web');
  assert.equal(await page.locator('.info-input').count(), 0);
  // DUYET-TAI-HANG-01: duyệt ở chính hàng đó, hàng ghi vì sao máy chưa duyệt; nút Cần xử lý đếm cả hàng này và lọc cho thấy nó.
  // Hàng ở tháng khác thì viên tháng đó có chấm.
  const chip = page.locator(`.month-chip[data-month="${clock.slice(0, 7)}"]`);
  assert.deepEqual([await chip.locator('.chip-work').isVisible(), await chip.getAttribute('title')], [true, '1 chuyến chờ vào sổ']);
  await viewMonth(page, clock);
  assert.equal(await page.locator('.todo-filter').innerText(), 'Cần xử lý (1)');
  await page.locator('.todo-filter').click();
  assert.equal(await page.locator('tr.sheet-new .sheet-row-approve').isVisible(), true);
  await page.locator('tr.sheet-new .sheet-row-approve').focus();
  assert.match(await page.locator('tr.sheet-new').innerText(), /NEWU1234567[\s\S]*Sheet chưa ghi mặt hàng[\s\S]*Duyệt/);
  assert.match(await page.locator('tr.sheet-new .sheet-why').getAttribute('title'), /Đúng khách này thì bấm Duyệt/);
  await shot('duyet-tai-hang');
  await page.locator('tr.sheet-new .sheet-row-approve').click();
  await page.waitForFunction(() => !document.querySelector('tr.sheet-new'));
  await settled(page);
  assert.deepEqual(world.requests.at(-1).body.source_rows, [5]);
  assert.match(await page.locator('.live-notice').innerText(), /Đã duyệt chuyến NEWU1234567[\s\S]*Chưa có giá nên chưa tính tiền/);
  await settled(page);
  assert.equal(world.requests.at(-1).path, '/api/v7/sheet/approve');
  await settled(page);
  assert.equal(world.requests.at(-1).body.snapshot_sha256, 'a'.repeat(64));
  assert.equal(world.trips.at(-1).unit_price_vnd, null);
  await viewMonth(page, clock);
  assert.equal(await page.locator('td[data-trip="200"][data-field="unit_price_vnd"]').innerText(), 'Thiếu giá');   // WEB-CHINH-01: trước đây để trống
  assert.equal(await page.locator('.book-head .head-item.total strong').textContent(), '0 đ');
}, world => {
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 1, conflict_count: 1, items: [
    { sync_state: 'NEW', source_row: 5, book_match: 'COMMODITY_UNKNOWN', event_date: clock, container: 'NEWU1234567', carrier: 'WH', origin: 'A', destination: 'B' },
    { sync_state: 'CONFLICT', source_row: 8, event_date: '2026-09-02', container: 'OLDU0000001', carrier: 'WH', shipper: 'Xe 2', origin: 'Nơi C',
      destination: 'Nơi D', existing_kind: 'legacy', existing_id: 21, changed_fields: ['shipper', 'origin'], existing_values: { shipper: 'Xe 1', origin: 'Nơi Cũ' } },
  ] };
}));

test('DUYET-TAI-HANG-01: chuyến mới khớp mặt hàng chỉ ghi "Tháng cũ, máy không tự thêm" khi máy thấy tháng khóa và trước 10/2026', async () => withPage(async ({ page, shot }) => {
  // Cùng điều kiện với v7_inbox._auto_trips: máy chỉ bỏ qua tháng vừa khóa vừa trước 10/2026, còn lại là máy chưa tới lượt.
  const cases = [['2026-08', 'Chờ máy duyệt'], ['2026-09', 'Tháng cũ, máy không tự thêm'], ['2026-10', 'Chờ máy duyệt'], [clock, 'Chờ máy duyệt']];
  for (const [month, why] of cases) {
    await viewMonth(page, month);
    assert.equal(await page.locator('tr.sheet-new .sheet-why').innerText(), why, month);
    assert.equal(await page.locator('tr.sheet-new .sheet-row-approve').count(), 1, month);
  }
  assert.match(await page.locator('tr.sheet-new .sheet-why').getAttribute('title'), /sau lần đọc Sheet kế tiếp[\s\S]*bấm Duyệt/);
  await shot('cho-may-duyet');
}, world => {
  // Tháng 8 trước 10/2026 nhưng máy thấy mở; tháng 10 khóa nhưng máy vẫn tự mở, dán, khóa lại (MAY-KHOA-01).
  world.locks = [{ month: '2026-08-01', locked: false }, { month: '2026-09-01', locked: true }, { month: '2026-10-01', locked: true }];
  const row = (source_row, event_date) => ({ sync_state: 'NEW', source_row, book_match: 'COMMODITY_OK', event_date,
    container: `NEWU000000${source_row}`, carrier: 'WH', origin: 'A', destination: 'B' });
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 4, conflict_count: 0,
    items: [row(1, '2026-08-20'), row(2, '2026-09-20'), row(3, '2026-10-20'), row(4, clock)] };
}));

test('CHUYEN-KHONG-HOI-01: dòng chờ tab Sheet hiện xám ở tháng của nó, không nút, không tính là việc', async () => withPage(async ({ page, shot }) => {
  await viewMonth(page, '2026-09');
  const row = page.locator('tr.sheet-waiting');
  assert.equal(await row.count(), 1);
  assert.match(await row.innerText(), /WAITU0000001[\s\S]*Chờ tab Sheet/);
  assert.match(await row.locator('.sheet-why').getAttribute('title'), /Không cần làm gì trên web: tab có dòng riêng thì dòng này thành chuyến mới như thường/);
  assert.equal(await row.locator('button').count(), 0);
  assert.equal(await page.locator('tr.sheet-conflict, tr.sheet-new').count(), 0);
  // Không chấm việc trên chip tháng, không dải "chuyến mới chờ duyệt".
  assert.doesNotMatch(await page.locator('#app').innerHTML(), /từ Sheet cần xem|chờ duyệt/);
  await shot('cho-tab-sheet');
}, world => {
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 0, waiting_count: 1, items: [], waiting_items: [
    { sync_state: 'WAITING', sync_reason: 'CONTAINER_REUSED_OR_CHANGED', source_row: 12, event_date: '2026-09-20', container: 'WAITU0000001',
      carrier: 'WH', origin: 'Nơi A', destination: 'Nơi B', changed_fields: [], existing_kind: null, existing_id: null },
  ] };
}));

test('DONG-MO-BOOKING-01: chuyến booking sổ chưa có hiện mờ cuối bảng, không nút ghi; dòng đã hiện từ Sheet không lặp', async () => withPage(async ({ page, shot }) => {
  await viewMonth(page, '2026-09');
  const row = page.locator('tr.booking-missing');
  assert.equal(await row.count(), 1, 'BOTHU0000002 đã hiện thành dòng chờ tab Sheet nên không vẽ lần hai');
  assert.match(await row.textContent(), /MISSU0000001[\s\S]*18\/09\/2026[\s\S]*Chưa vào sổ/);
  assert.doesNotMatch(await row.innerText(), /→/, 'không có tuyến thì không vẽ mũi tên');
  assert.match(await row.getAttribute('title'), /Tháng cũ máy không tự thêm/);
  assert.equal(await row.locator('button, input').count(), 0);
  assert.equal(await row.locator('a.booking-missing-go').getAttribute('href'), '/bao-cao-thang.html?month=2026-09&webchua=1');
  // Bảng vẫn đếm chuyến thật của sổ; dòng mờ không thêm việc trên chip tháng.
  assert.doesNotMatch(await page.locator('#app').innerHTML(), /từ Sheet cần xem/);
  await shot('dong-mo-booking');
  await viewMonth(page, clock);
  assert.match(await page.locator('tr.booking-missing').getAttribute('title'), /Máy thường tự đưa vào sổ/);
}, world => {
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 0, waiting_count: 1, items: [], waiting_items: [
    { sync_state: 'WAITING', sync_reason: 'CONTAINER_REUSED_OR_CHANGED', source_row: 12, event_date: '2026-09-20', container: 'BOTHU0000002',
      carrier: 'WH', origin: 'Nơi A', destination: 'Nơi B', changed_fields: [], existing_kind: null, existing_id: null },
  ] };
  world.bookingMissing = { checked_at: '2026-11-25T15:05:00+07:00', items: [
    { container: 'MISSU0000001', date: '2026-09-18', kind: 'BIEN', ref: 'BK1' },
    { container: 'BOTH U0000002', date: '2026-09-21', kind: 'BIEN', ref: 'BK2' },
    { container: 'NOWU0000003', date: clock, kind: 'BIEN', ref: 'BK3' },
  ] };
}));

const dateBookingConflict = world => {
  world.trips[0].booking = 'BK-OLD';
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 1, items: [
    { sync_state: 'CONFLICT', source_row: 9, event_date: '2026-09-20', container: 'DEMU1234567', carrier: 'Tàu thử', origin: 'Nơi A',
      destination: 'Nơi B', booking: 'BK-NEW', existing_kind: 'trip', existing_id: 11, changed_fields: ['event_date', 'booking'],
      existing_values: { event_date: '2026-09-15', booking: 'BK-OLD' } },
  ] };
};

test('lệch ngày/booking cần người: Giữ web và Lấy Sheet ở cả hai ô; Lấy Sheet đổi ngày qua ô ngày', async () => withPage(async ({ page, world }) => {
  assert.ok(await page.locator('[data-row="trip-11"]').evaluate(item => item.classList.contains('todo-row')), 'cần người chọn thì nằm trong Cần xử lý');
  await page.locator('[data-row="trip-11"] .sheet-diff').click();
  const detail = page.locator('.sheet-detail');
  assert.match(await detail.innerText(), /Web: 15\/09\/2026/);
  assert.match(await detail.innerText(), /Sheet: BK-NEW/);
  assert.equal(await detail.locator('[data-sheet-field="booking"][data-sheet-decision="keep_web"]').innerText(), 'Giữ web');
  await detail.locator('[data-sheet-field="booking"][data-sheet-decision="use_sheet"]').click();
  await page.waitForFunction(() => document.querySelector('.sheet-detail [data-sheet-field="event_date"]')
    && !document.querySelector('.sheet-detail [data-sheet-field="booking"]'));
  const resolved = world.requests.at(-1);
  assert.equal(resolved.path, '/api/v7/sheet/resolve');
  assert.deepEqual([resolved.body.field, resolved.body.decision, resolved.body.target_kind, resolved.body.target_id], ['booking', 'use_sheet', 'trip', 11]);
  await page.locator('.sheet-detail [data-sheet-field="event_date"][data-sheet-decision="use_sheet"]').click();
  await page.waitForFunction(() => document.querySelector('.info-edit[data-kind="trip"][data-id="11"][data-field="event_date"]')?.textContent.includes('20/09/2026'));
  await settled(page);   // NHAP-NHANH-01: lệnh tới máy chủ sau khi ô hiện chữ
  const [route, body] = posts(world).at(-1);
  assert.equal(route, '/api/v7/trips/info');
  assert.equal(body.field, 'event_date');
  assert.equal(body.trip_id, 11);
  await settled(page);
  assert.equal(world.requests.filter(item => item.path === '/api/v7/sheet/resolve' && item.body.field === 'event_date').length, 0);
}, dateBookingConflict));

// PHIEU-ROI-O-01: ngày của Sheet ở tháng khác đi chung câu hỏi với ngày gõ tay.
test('Lấy ngày Sheet ở tháng khác: hỏi trước, Enter theo đà không chuyển chuyến', async () => withPage(async ({ page, world }) => {
  const take = page.locator('.sheet-detail [data-sheet-field="event_date"][data-sheet-decision="use_sheet"]');
  await page.locator('[data-row="trip-11"] .sheet-diff').click();
  await take.focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'move-no');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([posts(world), await page.locator('.move-ask').count()], [[], 0]);
}, world => { dateBookingConflict(world); world.sheetSync.items[0].event_date = '2026-08-05'; }));

// Khung đối chiếu (hay câu hỏi CHỜ KIỂM) mở ra ngay dưới dòng chuyến, chen vào giữa dòng đó và câu hỏi chuyển tháng.
const BETWEEN = { 'khung khác Sheet': ['.sheet-diff', '.sheet-detail'], 'câu hỏi CHỜ KIỂM': ['.review-open', '.review-prompt'] };
for (const [name, [button, panel]] of Object.entries(BETWEEN)) for (const [way, act] of [['Giữ ngày cũ', page => page.locator('.move-no').click()],
  ['Esc', async page => { await page.locator('.move-no').focus(); await page.keyboard.press('Escape'); }]]) {
  test(`đang hỏi chuyển tháng mà mở ${name} cùng dòng: ${way} vẫn đóng được câu hỏi`, async () => withPage(async ({ page, world }) => {
    const cell = page.locator('td.info-edit[data-kind="trip"][data-id="11"][data-field="event_date"]');
    await cell.click();
    await page.locator('.info-input').fill('5/8/2026');
    await page.keyboard.press('Enter');
    await page.locator('.move-ask').waitFor();
    await page.locator(`[data-row="trip-11"] ${button}`).first().click();
    await page.locator(panel).waitFor();
    await act(page);
    await page.waitForFunction(() => !document.querySelector('.move-ask'));
    await settled(page);
    assert.deepEqual([posts(world), await cell.textContent()], [[], '15/09/2026']);
  }, world => {
    if (name === 'câu hỏi CHỜ KIỂM') world.trips[0].status = 'pending_review';
    else { dateBookingConflict(world); Object.assign(world.sheetSync.items[0], { event_date: '2026-09-15', changed_fields: ['booking'] }); }
  }));
}

test('THEO-BOOKING-01: ngày, booking máy tự lấy thì khung không hỏi, không thành việc cần xử lý; Sheet để trống booking thì chỉ có Đã xem', async () => {
  await withPage(async ({ page }) => {
    const row = page.locator('[data-row="trip-11"]');
    assert.deepEqual(await row.evaluate(item => ['sheet-info', 'todo-row'].map(name => item.classList.contains(name))), [true, false], 'không tô màu cảnh báo, không lọt vào Cần xử lý');
    assert.doesNotMatch(await page.locator('#app').innerHTML(), /chuyến khác Sheet/);
    await row.locator('.sheet-diff').first().click();
    const detail = page.locator('.sheet-detail');
    assert.match(await detail.innerText(), /Không cần chọn, tiền không đổi/);
    assert.match(await detail.innerText(), /Web: BK-OLD\s+Sheet: BK-NEW\s+Máy tự lấy trong vài phút\./);
    assert.equal(await detail.locator('[data-sheet-decision]').count(), 0);
  }, world => { dateBookingConflict(world); world.sheetSync.items[0].machine_fields = ['event_date', 'booking']; });
  await withPage(async ({ page }) => {
    await page.locator('[data-row="trip-11"] .sheet-diff').first().click();
    const detail = page.locator('.sheet-detail');
    assert.match(await detail.innerText(), /Tới ngày này máy tự lấy\./);
    assert.match(await detail.innerText(), /Sheet để trống booking\. Sổ giữ số cũ, tiền không đổi\./);
    assert.deepEqual(await detail.locator('[data-sheet-decision]').allInnerTexts(), ['Đã xem, hết báo']);
  }, world => { dateBookingConflict(world); Object.assign(world.sheetSync.items[0], { machine_fields: ['event_date'], event_date: '2099-01-01', booking: null }); });
});

test('BO-KHOA-THANG-01: lệch shipper ở tháng máy thấy khóa: Lấy Sheet gửi lệnh ngay, không bảo mở khóa', async () => withPage(async ({ page, world }) => {
  await page.locator('[data-row="trip-11"] .sheet-diff').click();
  await page.locator('.sheet-detail [data-sheet-field="shipper"][data-sheet-decision="use_sheet"]').click();
  await page.waitForFunction(() => !document.querySelector('[data-row="trip-11"].sheet-conflict'));
  await settled(page);
  assert.deepEqual(world.requests.map(item => [item.path, item.body.decision]), [['/api/v7/sheet/resolve', 'use_sheet']]);
}, world => {
  world.locks = [{ month: '2026-09-01', locked: true }];
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 1, items: [
    { sync_state: 'CONFLICT', source_row: 9, event_date: '2026-09-15', container: 'DEMU1234567', carrier: 'Tàu thử', shipper: 'Xe Sheet',
      origin: 'Nơi A', destination: 'Nơi B', existing_kind: 'trip', existing_id: 11, changed_fields: ['shipper'], existing_values: { shipper: null } },
  ] };
}));
// Chuyến còn khung "khác Sheet" đổi ngày sang tháng khác: tháng cũ giữ dòng mờ "đã chuyển sang tháng", và khung đó vẫn phải tìm đúng dòng
// chuyến, không nhầm sang nút Xem của dòng mờ. Lệnh vừa lưu xong thì trang còn giữ bản đối chiếu cũ, nên chỉ lệch ngày cũng gặp.
const moveTo8 = {
  'gõ ngày ở ô': async page => {
    await tripCell(page, 'event_date').click();
    await page.locator('.info-input').fill('5/8/2026');
    await page.keyboard.press('Enter');
    await readQuestion(page);
    await page.locator('.move-yes').click();
  },
  'Lấy theo Sheet': async page => {
    await page.locator('[data-row="trip-11"] .sheet-diff').first().click();
    await page.locator('.sheet-detail [data-sheet-field="event_date"][data-sheet-decision="use_sheet"]').click();
    await readQuestion(page);
    await page.locator('.move-yes').click();
  },
};
const sheetInMonth8 = (world, fields = ['event_date', 'booking']) => {
  dateBookingConflict(world);
  Object.assign(world.sheetSync.items[0], { event_date: '2026-08-05', changed_fields: fields });
};
for (const [how, fields] of [['gõ ngày ở ô', ['booking']], ['Lấy theo Sheet', ['event_date', 'booking']], ['Lấy theo Sheet', ['event_date']]]) {
  test(`chuyến khác Sheet (${fields.join(', ')}) sang tháng khác bằng ${how}: sổ theo chuyến sang tháng mới, dòng vàng`, async () => withPage(async ({ page, world }) => {
    await moveTo8[how](page);
    await page.locator('#thang-2026-08 tr.moved[data-row="trip-11"]').waitFor();
    await settled(page);
    assert.deepEqual(posts(world).map(([path, body]) => [path, body.trip_id, body.field, body.value]), [['/api/v7/trips/info', 11, 'event_date', '2026-08-05']]);
    assert.equal(await page.locator('.month-chip[aria-current="true"]').getAttribute('data-month'), '2026-08');
    assert.equal(await page.locator('.live-notice').isVisible(), false);
    // Về tháng cũ: dòng mờ vẽ đủ, nút Xem không bị tô như dòng khác Sheet và vẫn đưa tới chuyến.
    await viewMonth(page, '2026-09');
    assert.equal(await page.locator('.ghost .sheet-diff, .ghost .sheet-conflict').count(), 0);
    await page.locator('#thang-2026-09 .ghost-go').click();
    await page.locator('#thang-2026-08 tr.moved[data-row="trip-11"]').waitFor();
  }, world => sheetInMonth8(world, fields)));
}
// Lần vẽ dừng giữa chừng thì khung Phụ phí (nằm ngoài bảng) không được vẽ lại: máy chủ từ chối xóa mà khung vẫn ghi như đã xóa.
test('tháng cũ còn dòng mờ của chuyến khác Sheet: máy chủ từ chối xóa phụ phí thì khung Phụ phí hiện lại khoản đó', async () => withPage(async ({ page, world }) => {
  await moveTo8['gõ ngày ở ô'](page);
  await settled(page);
  await viewMonth(page, '2026-09');
  const amounts = () => page.locator('.fee-drawer .fee-amt').allInnerTexts();
  await page.locator('td.fee-other[data-fee-target="trip:12"]').click();
  assert.deepEqual(await amounts(), ['200.000']);
  world.failNext = { error: 'INVALID_FEE', message: 'Máy chủ từ chối.' };
  await page.locator('.fee-drawer .fee-del').click();
  await settled(page);
  assert.match(await page.locator('.live-notice').innerText(), /Chưa lưu lệnh xóa Bảo hiểm của DEMU7654321/);
  assert.deepEqual(world.trips.find(trip => trip.id === 12).fee_lines.map(line => line.amount_vnd), ['200000'], 'sổ vẫn còn khoản này');
  assert.deepEqual(await amounts(), ['200.000']);
}, world => {
  sheetInMonth8(world, ['booking']);
  world.trips.push({ ...world.trips[0], id: 12, container: 'DEMU7654321', event_date: '2026-09-16', booking: null, unit_price_vnd: '1000000', amount_vnd: '1200000',
    fee_lines: [{ id: 599, fee_type_id: 4, amount_vnd: '200000', note: null }] });
}));

test('Làm mới đọc Sheet ngay: đang lấy → xong thì tải lại sổ; đang nhập thì không gửi; lỗi báo chưa lấy được', async () => withPage(async ({ page, world, shot }) => {
  const old = '2026-10-28T04:45:00Z', fresh = '2026-10-28T04:52:00Z';
  let state = 'idle';
  world.sheetRefresh = method => {
    if (method === 'POST') state = state === 'broken' ? 'failed' : 'running';
    else if (state === 'running') state = 'done';
    if (state === 'done') return { state: 'idle', sheet_at: fresh, requested_at: old };
    return { state, sheet_at: old, requested_at: state === 'idle' ? null : old };
  };
  await page.locator('#refresh-data').click();   // lần đầu: chưa bật lúc mở trang, giờ bật
  const status = page.locator('#updated-at');
  await page.waitForFunction(() => document.querySelector('#updated-at').textContent.startsWith('Đang lấy từ Sheet'));
  assert.equal(await page.locator('#refresh-data').getAttribute('aria-busy'), 'true');
  await shot('lam-moi-dang-lay');
  const reads = world.reads;
  await page.locator('#refresh-data').click();   // bấm lặp khi đang chạy: không gửi thêm
  assert.deepEqual(world.refreshCalls.filter(method => method === 'POST').length, 1);
  await page.waitForFunction(() => document.querySelector('#updated-at').textContent.startsWith('Sheet vừa lấy lúc 11:52'), null, { timeout: 15000 });
  assert.ok(world.reads > reads, 'lấy xong thì tải lại sổ');
  assert.equal(await page.locator('#refresh-data').getAttribute('aria-busy'), 'false');
  await shot('lam-moi-xong');
  await page.locator('#refresh-data').click();   // bấm lại ngay sau khi xong: chạy lượt mới
  await page.waitForFunction(() => document.querySelector('#updated-at').textContent.startsWith('Đang lấy từ Sheet'));
  assert.equal(world.refreshCalls.filter(method => method === 'POST').length, 2);
  await page.waitForFunction(() => document.querySelector('#updated-at').textContent.startsWith('Sheet vừa lấy lúc 11:52'), null, { timeout: 15000 });

  // Khung Ghi phiếu thu đang mở (SO-GON-04) thì không lấy Sheet.
  await page.locator('.entry-open').click();
  await page.locator('.entry-drawer .receipt-amount').fill('123');
  const posts = world.refreshCalls.length;
  await page.locator('#refresh-data').dispatchEvent('click');   // khung mở che nút: bấm thẳng vào nút
  assert.equal(world.refreshCalls.slice(posts).includes('POST'), false);
  await page.locator('.entry-close').click();

  state = 'broken';
  await page.locator('#refresh-data').click();
  await page.waitForFunction(() => document.querySelector('#updated-at').textContent.startsWith('Chưa lấy được từ Sheet, đang dùng bản lúc 11:45'));
  assert.equal(await status.evaluate(node => node.classList.contains('sheet-error')), true);
}));

const removedTrip = (world, extra = {}) => {
  world.sheetSync = { ...world.sheetSync, removed_count: 1, removed_items: [{ source_fingerprint: 'c'.repeat(64), trip_id: 11, container: 'DEMU1234567',
    event_date: '2026-09-15', month: '2026-09-01', status: 'confirmed', amount_vnd: '50000000', has_money: false, machine_deletes: true, ...extra }] };
};

// Mỗi chuyến một dòng (SO-KHACH-MOT-TO-01): nhãn ở ô Tuyến, bấm mới hiện Giữ, Xóa.
const goneTag = page => page.locator('[data-row="trip-11"] .gone-tag');
const goneMenu = async page => { await goneTag(page).click(); const menu = page.locator('.cn-menu'); await menu.waitFor(); return menu; };
const menuText = async page => (await (await goneMenu(page)).innerText()).split('\n').map(line => line.trim()).filter(Boolean);
const asCancelled = (world, flags) => { removedTrip(world); world.sheetSync = { ...world.sheetSync, removed_count: 0, removed_items: [], cancelled_items: world.sheetSync.removed_items.map(item => ({ ...item, ...flags })) }; };

test('Sheet không còn dòng: nhãn ngay trên dòng chuyến, Xóa chuyến qua lệnh xóa có sẵn', async () => withPage(async ({ page, world, shot }) => {
  const row = page.locator('[data-row="trip-11"]'), tag = goneTag(page);
  assert.equal(await tag.innerText(), 'Booking đã xóa');
  assert.equal(await row.evaluate(tr => tr.nextElementSibling?.matches('[data-row],.spacer') ?? true), true, 'không chèn dòng nào dưới chuyến');
  assert.match(await tag.getAttribute('data-tip'), /Booking không còn dòng này\. Máy tự xóa chuyến sau khoảng 1 giờ[\s\S]*Tuyến: /);
  // Cần xử lý đếm chuyến này, lọc còn đúng chuyến và đứng ở nhãn của nó.
  assert.match(await page.locator('.month-chip.on').getAttribute('title'), /1 chuyến booking đã bỏ/);
  await page.locator('.todo-filter').click();
  assert.deepEqual([await row.isVisible(), await tag.isVisible()], [true, true]);
  // MAY-XOA-CHUYEN-01: máy sẽ tự xóa chuyến này, menu nói điều đó ngay trên hai việc.
  assert.deepEqual(await menuText(page), ['Máy xóa sau khoảng 1 giờ', 'Giữ chuyến', 'Xóa chuyến…']);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.act), 'keep', 'mở ra đứng ở Giữ, không đứng ở Xóa');
  await shot('sheet-khong-con-dong');
  await page.keyboard.press('Escape');
  assert.deepEqual([await page.locator('.cn-menu').count(), await page.evaluate(() => document.activeElement.className)], [0, 'gone-tag'], 'Esc đóng menu, về nhãn');
  await (await goneMenu(page)).locator('[data-act="delete"]').click();
  assert.equal(await page.locator('.info-input').count(), 0, 'bấm nhãn không mở sửa ô tuyến');
  // NUT-XOA-DONG-02: cùng hộp hỏi giữa màn và cùng lệnh rows/delete như ⋯ → "Xóa chuyến…".
  const prompt = page.locator('.row-ask');
  await prompt.locator('.row-ask-month').waitFor();
  assert.match((await prompt.innerText()).replace(/\s+/g, ' '), /^Xóa chuyến\? Chuyến DEMU1234567 · 15\/09\/2026 50\.000\.000 đ/);
  await shot('sheet-khong-con-dong-hoi-xoa');
  await prompt.locator('.row-ask-no').click();
  assert.equal(await page.locator('.row-ask-layer').isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'gone-tag', 'Thôi: tiêu điểm về nhãn');
  const writes = () => posts(world).filter(([url]) => !url.endsWith('/preview'));   // tính thử không ghi gì
  await settled(page);
  assert.deepEqual(writes(), []);
  await (await goneMenu(page)).locator('[data-act="delete"]').click();
  await prompt.locator('.row-ask-month').waitFor();
  await prompt.locator('.row-ask-yes').click();
  await page.waitForFunction(() => !document.querySelector('[data-row="trip-11"]'));
  await settled(page);
  assert.deepEqual(writes().map(([url, body]) => [url, body.rows]), [['/api/v7/rows/delete', [{ kind: 'trip', id: 11 }]]]);
}, world => removedTrip(world)));

test('Sheet không còn dòng: Giữ lưu server; bản chụp khác vẫn giữ, dòng liên quan đổi thì hiện lại', async () => withPage(async ({ page, world }) => {
  await (await goneMenu(page)).locator('[data-act="keep"]').click();
  await page.waitForFunction(() => !document.querySelector('.gone-tag'));
  assert.doesNotMatch(await page.locator('.month-chip.on').getAttribute('title') ?? '', /booking đã bỏ/);
  await settled(page);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.more), 'trip:11', 'nhãn hết thì tiêu điểm ở nút ⋯ của đúng chuyến');
  assert.deepEqual(posts(world).map(([url]) => url), ['/api/v7/sheet/tasks/keep'], 'Giữ lưu trên server');
  await reload(page);
  await page.waitForSelector('.book-head');
  assert.equal(await page.locator('.gone-tag').count(), 0, 'Giữ nhớ qua lần tải lại cùng bản chụp');
  world.sheetSync = { ...world.sheetSync, snapshot_sha256: 'b'.repeat(64) };
  await reload(page);
  await page.waitForSelector('.book-head');
  assert.equal(await page.locator('.gone-tag').count(), 0);
  removedTrip(world, { source_fingerprint: 'd'.repeat(64) });
  await reload(page);
  await goneTag(page).waitFor();
}, world => removedTrip(world)));

// HANG-DOI-GIU-SO-01: nút gửi lệnh thẳng hỏi cùng một cửa với mọi lệnh khác.
for (const [name, press, path] of [
  ['Giữ chuyến', async page => (await goneMenu(page)).locator('[data-act="keep"]').click(), '/api/v7/sheet/tasks/keep'],
  ['Duyệt', page => page.locator('tr.sheet-new .sheet-row-approve').click(), '/api/v7/sheet/approve'],
]) test(`${name} lúc giá vừa gõ còn đang lưu: chưa gửi, nói chờ; lưu xong bấm lại thì gửi`, async () => withPage(async ({ page, world }) => {
  let open, come;
  const held = new Promise(done => { open = done; }), arrived = new Promise(done => { come = done; });
  await page.route('**/api/v7/trips/price', async route => { come(); await held; await route.fallback(); });
  const sent = () => posts(world).filter(([url]) => url === path).length;
  await page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').focus();
  await page.keyboard.type('51000000');
  await page.keyboard.press('Enter');
  await arrived;
  await page.keyboard.press('Escape');
  await press(page);
  await page.locator('.live-notice', { hasText: 'Thao tác trước còn đang lưu. Chờ xong rồi bấm lại.' }).waitFor({ timeout: 3000 });
  assert.equal(sent(), 0);
  open();
  await settled(page);
  await press(page);
  await settled(page);
  assert.equal(sent(), 1);
}, world => {
  removedTrip(world);
  Object.assign(world.sheetSync, { new_count: 1, items: [{ sync_state: 'NEW', source_row: 5, book_match: 'COMMODITY_UNKNOWN', event_date: '2026-09-20', container: 'NEWU1234567', carrier: 'WH', origin: 'A', destination: 'B' }] });
}));
test('Giữ chuyến mà mất mạng: gửi lại đúng lệnh cũ, không thành hai lệnh', async () => withPage(async ({ page, world }) => {
  const sent = [];
  await page.route('**/api/v7/sheet/tasks/keep', route => { sent.push(route.request().postDataJSON()); return sent.length === 1 ? route.abort() : route.fallback(); });
  await (await goneMenu(page)).locator('[data-act="keep"]').click();
  await page.getByText('Chưa rõ kết quả giữ chuyến').first().waitFor();
  assert.equal(await goneTag(page).isVisible(), true, 'chưa chắc đã giữ thì nhãn còn');
  await (await goneMenu(page)).locator('[data-act="keep"]').click();
  await page.waitForFunction(() => !document.querySelector('.gone-tag'));
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1], sent[0]);
  assert.equal(posts(world).length, 1);
}, world => removedTrip(world)));

test('BOOKING-GACH-01: booking gạch ngang dòng thì nhãn ghi đã hủy, chuyến có tiền nói rõ vẫn tính nợ; Giữ và Xóa như chuyến Sheet đã bỏ', async () => withPage(async ({ page, world, shot }) => {
  const row = page.locator('[data-row="trip-11"]');
  assert.equal(await goneTag(page).innerText(), 'Booking đã hủy');
  assert.match(await goneTag(page).getAttribute('data-tip'), /vẫn tính nợ tới khi xóa[\s\S]*phí hủy[\s\S]*Điều chỉnh/);
  assert.match(await page.locator('.month-chip.on').getAttribute('title'), /1 chuyến booking đã bỏ/);
  await page.locator('.todo-filter').click();
  assert.equal(await row.isVisible(), true, 'Cần xử lý giữ lại chuyến này');
  await shot('booking-gach-ngang');
  await (await goneMenu(page)).locator('[data-act="delete"]').click();
  await page.locator('.row-ask .row-ask-month').waitFor();
  await page.locator('.row-ask .row-ask-no').click();
  assert.equal(posts(world).filter(([url]) => !url.endsWith('/preview')).length, 0, 'Thôi: chưa ghi gì');
  await (await goneMenu(page)).locator('[data-act="keep"]').click();
  await page.waitForFunction(() => !document.querySelector('.gone-tag'));
  await settled(page);
  const [url, body] = posts(world).at(-1);
  assert.deepEqual([url, body.task_kind, body.target_id], ['/api/v7/sheet/tasks/keep', 'removed', 11]);
}, world => asCancelled(world, { has_money: true, machine_deletes: false })));

for (const [name, setup, tag, ask] of [
  ['bị gạch, chưa có tiền, tháng này: máy tự xóa', world => asCancelled(world, { has_money: false, machine_deletes: true }), 'Booking đã hủy', 'Máy xóa sau khoảng 1 giờ'],
  ['bị gạch, chưa có tiền, tháng cũ: để người', world => asCancelled(world, { has_money: false, machine_deletes: false }), 'Booking đã hủy', 'Xóa hay giữ?'],
  ['bị xóa hẳn dòng, có tiền: để người (MAY-XOA-CHUYEN-01)', world => removedTrip(world, { has_money: true, machine_deletes: false }), 'Booking đã xóa', 'Xóa hay giữ?'],
  ['bị xóa hẳn dòng, người từng Giữ: hỏi lại', world => removedTrip(world, { machine_deletes: false }), 'Booking đã xóa', 'Xóa hay giữ?'],
]) {
  test(`Chuyến booking ${name}`, async () => withPage(async ({ page }) => {
    assert.equal(await goneTag(page).innerText(), tag);
    assert.deepEqual(await menuText(page), [ask, 'Giữ chuyến', 'Xóa chuyến…']);
  }, setup));
}

test('Booking đã bỏ, cột Tuyến hẹp: nhãn thay chữ tuyến; phím tới nơi đi thì hiện tuyến và vẫn sửa được', async () => withPage(async ({ page }) => {
  // Tìm dòng và đo trong một lượt: đổi cỡ cửa sổ thì bảng vẽ lại, dòng tìm từ trước có thể đã bị thay (đo ra 0).
  const look = () => page.evaluate(() => { const cell = document.querySelector('[data-row="trip-11"] .route-cell'); return { nhan: cell.querySelector('.gone-tag').getClientRects().length > 0,
    tuyen: cell.querySelector('.route-in').getBoundingClientRect().width > 40, cao: cell.parentElement.getBoundingClientRect().height }; });
  assert.deepEqual(await look(), { nhan: true, tuyen: false, cao: 35 });
  await page.locator('[data-row="trip-11"] [data-field="origin"]').focus();
  assert.deepEqual(await look(), { nhan: false, tuyen: true, cao: 35 });
  await page.keyboard.press('Enter');
  await page.locator('[data-row="trip-11"] .route-cell input').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.todo-filter').focus();
  assert.deepEqual(await look(), { nhan: true, tuyen: false, cao: 35 });
  await page.setViewportSize({ width: 1895, height: 848 });
  await page.waitForFunction(() => document.querySelector('[data-row="trip-11"] .route-in').getBoundingClientRect().width > 40);
  assert.deepEqual(await look(), { nhan: true, tuyen: true, cao: 35 });   // đủ chỗ thì đứng cạnh nhau
}, world => { removedTrip(world); world.feeColumns = [1, 2, 3]; world.todayMonth = '2026-09-01'; }));   // nhiều cột phí: Tuyến còn hẹp ở 1280

test('Booking đã bỏ mà còn mang nhãn "Tính 2 lần?": đủ chỗ thì hai nhãn đứng hai bên tuyến, chật thì chỉ còn nhãn booking', async () => withPage(async ({ page }) => {
  const look = () => page.evaluate(() => {
    const row = document.querySelector('[data-row="trip-11"]'), cell = row.querySelector('.route-cell');
    const box = name => { const at = cell.querySelector(name).getBoundingClientRect(); return at.width ? [at.left, at.right] : null; };
    const gone = box('.gone-tag'), route = box('.route-in'), twice = box('.twice-mark'), inside = cell.getBoundingClientRect();
    return { cao: row.getBoundingClientRect().height, gone: gone !== null && gone[1] <= inside.right, twice: twice !== null,
      roi: twice === null || (gone[1] <= route[0] && route[1] - route[0] > 40 && route[1] <= twice[0] && twice[1] <= inside.right) };
  });
  assert.deepEqual(await look(), { cao: 35, gone: true, twice: false, roi: true });
  assert.match(await goneTag(page).getAttribute('data-tip'), /^Booking đã xóa\n[\s\S]*\nCùng số container, cùng ngày với dòng \d+ /);
  assert.equal(await page.locator('[data-row="trip-12"] .twice-mark').isVisible(), true, 'dòng kia vẫn có nhãn');
  await page.setViewportSize({ width: 1895, height: 848 });
  await page.waitForFunction(() => document.querySelector('[data-row="trip-11"] .twice-mark').getBoundingClientRect().width > 0);
  assert.deepEqual(await look(), { cao: 35, gone: true, twice: true, roi: true });
}, world => { removedTrip(world, { has_money: true, machine_deletes: false }); world.trips.push({ ...world.trips.find(trip => trip.id === 11), id: 12, fee_lines: [] });
  world.feeColumns = [1, 2, 3]; world.todayMonth = '2026-09-01'; }));

// HANG-DOI-GIU-SO-01: đang gõ dở thì sổ hoãn vẽ, nút và khung khác Sheet cũ còn trên màn trong khi danh sách lệch đã đổi.
// Ba chuyến 11, 12, 13 cùng khác Sheet ở ngày và nơi đi; con trỏ đang ở ô giá chuyến 14 lúc sổ đọc lại.
const threeDiffs = world => {
  const [first] = world.trips;
  world.todayMonth = '2026-09-01';
  world.trips = [11, 12, 13, 14].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}`, fee_lines: [], cell_notes: {} }));
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 3, items: [11, 12, 13].map(id => ({ sync_state: 'CONFLICT', source_row: 100 + id,
    event_date: `2026-09-${id + 14}`, container: `DEMU00000${id}`, carrier: 'Tàu thử', origin: `Kho ${id}`, destination: 'Nơi B', existing_kind: 'trip', existing_id: id,
    changed_fields: ['event_date', 'origin'], existing_values: { event_date: `2026-09-${id + 4}`, origin: 'Nơi A' } })) };
};
// Mở khung của một chuyến, sang ô giá chuyến 14, rồi cho sổ đọc lại bản đã đổi (change) mà chưa được vẽ.
async function changeWhileTyping({ page, world }, opened, change) {
  let answer; const held = new Promise(done => { answer = done; });
  await page.route('**/api/v7/trips/price', async route => { await held; await route.fallback(); }, { times: 1 });
  const price = id => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
  await price(13).focus();
  await page.keyboard.type('43000000'); await page.keyboard.press('Enter');
  if (opened) await page.locator(`[data-row="trip-${opened}"] .sheet-diff`).first().click();
  await price(14).click();
  world.version += 1;
  world.sheetSync = { ...world.sheetSync, items: change(structuredClone(world.sheetSync.items)) };
  answer();
  await settled(page);
  assert.equal(await page.locator('[data-row="trip-11"] .sheet-diff').count(), 2, 'sổ chưa vẽ lại: nút của chuyến 11 còn trên màn');
}
const sheetSends = world => posts(world).filter(([path]) => /trips\/info|sheet\/resolve/.test(path)).map(([path, body]) => [path, body.trip_id ?? body.target_id, body.value ?? body.source_row]);
const without11 = items => items.slice(1);
const take = (page, field) => page.locator(`.sheet-detail [data-sheet-field="${field}"][data-sheet-decision="use_sheet"]`);

for (const [field, sent] of [['event_date', ['/api/v7/trips/info', 12, '2026-09-26']], ['origin', ['/api/v7/sheet/resolve', 12, 112]]]) {
  test(`chuyến trên vừa hết khác Sheet lúc đang gõ: Lấy Sheet (${field}) ở khung chuyến 12 đổi đúng chuyến 12`, async () => withPage(async tools => {
    await changeWhileTyping(tools, 12, without11);
    await take(tools.page, field).click();
    await settled(tools.page);
    // Đường nhập mới coi lượt đọc mang việc người khác là sổ chưa vẽ: lệnh đối chiếu không đi, và câu nêu ô, chuyến (chủ đã đồng ý giữ lại).
    if (process.env.WEBDEBIT_NHAP_LOI === '1' && field === 'origin') {
      assert.deepEqual(sheetSends(tools.world), []);
      assert.equal(await tools.page.locator('.cn-toast .live-notice').innerText(),
        'Chưa xử lý ô điểm đi của chuyến DEMU0000012. Lệnh vừa bấm chưa ghi vì sổ vừa đổi. Xem lại số mới rồi bấm lại.');
      return;
    }
    assert.deepEqual(sheetSends(tools.world), [sent]);
  }, threeDiffs));
}
test('chuyến trên vừa hết khác Sheet lúc đang gõ: bấm khung chuyến 12 hiện đúng chuyến 12', async () => withPage(async tools => {
  await changeWhileTyping(tools, null, without11);
  await tools.page.locator('[data-row="trip-12"] .sheet-diff').first().dispatchEvent('click');   // không rời ô giá, để sổ chưa vẽ lại lúc đọc khung
  assert.match(await tools.page.locator('.sheet-detail').innerText(), /DEMU0000012[\s\S]*Sheet: 26\/09\/2026/);
}, threeDiffs));
for (const [name, change] of [['dòng đó vừa hết khác Sheet', without11], ['Sheet vừa ghi ngày khác', items => { items[0].event_date = '2026-09-28'; return items; }]]) {
  test(`${name} lúc khung còn mở: Lấy Sheet không gửi gì, câu báo nói tên chuyến`, async () => withPage(async tools => {
    await changeWhileTyping(tools, 11, change);
    await take(tools.page, 'event_date').click();
    await settled(tools.page);
    assert.match(await tools.page.locator('.cn-toast .live-notice').innerText(), /Chưa đổi gì ở chuyến DEMU0000011: /);
    assert.deepEqual(sheetSends(tools.world), []);
  }, threeDiffs));
}

test('WEB-CHINH-01: chuyến bộ chờ chọn sổ hiện ở sổ ứng viên đầu, người nhập chọn sổ và xác nhận ngay trên Sổ khách', async () => withPage(async ({ page, world, shot }) => {
  const strip = page.locator('.road-choice-strip');
  assert.match(await strip.innerText(), /Chuyến bộ chờ chọn sổ:\s*1/);
  assert.equal(await page.locator('.road-choice-panel').count(), 0);   // gọn: chỉ dải, bấm Xem mới mở
  await strip.locator('.road-choice-toggle').click();
  const panel = page.locator('.road-choice-panel');
  assert.match(await panel.innerText(), /MAUU0000041[\s\S]*chọn sổ nhận chuyến/);
  assert.deepEqual(await panel.locator('.road-book option').allTextContents(), ['Chọn sổ', 'Khách Thử Sửa', 'Công ty Mẫu Phú Gia']);
  await panel.locator('.road-choice-pick').click();   // chưa chọn sổ: không gửi gì
  assert.equal(world.requests.length, 0);
  await panel.locator('.road-book').selectOption('2');
  await panel.locator('.road-choice-pick').click();
  await page.locator('.road-choice-write').waitFor();   // đọc phiên bản sổ được chọn xong mới hỏi xác nhận
  assert.match(await panel.innerText(), /Đưa vào sổ Công ty Mẫu Phú Gia\? Chưa có giá, nợ không đổi/);
  await shot('chuyen-bo-chon-so');
  await page.locator('.road-choice-write').click();
  await page.locator('.road-choice-strip').waitFor({ state: 'detached' });
  const [path, body] = posts(world).at(-1);
  assert.equal(path, '/api/v7/sheet/road/assign');
  assert.deepEqual([body.customer_id, body.target_customer_id, body.source_fingerprint], [1, 2, 'e'.repeat(64)]);
  assert.ok(Number.isInteger(body.expected_version) && Number.isInteger(body.target_version));
  assert.match(await page.locator('.live-notice').innerText(), /Đã đưa MAUU0000041 vào sổ Công ty Mẫu Phú Gia/);
}, world => {
  world.sheetRoad = { snapshot_sha256: 'a'.repeat(64), items: [{ sync_state: 'CONFLICT', sync_reason: 'NEEDS_BOOK', source_fingerprint: 'e'.repeat(64),
    container: 'MAUU0000041', event_date: `${clock.slice(0, 7)}-05`, message: 'Tab Sheet ghi container này ở nhiều dòng hoặc nhiều sổ · chọn sổ nhận chuyến',
    candidate_books: [{ id: 1, name: 'Khách Thử Sửa' }, { id: 2, name: 'Công ty Mẫu Phú Gia' }] }] };
}));
