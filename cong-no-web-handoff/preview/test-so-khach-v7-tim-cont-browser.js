/* Trình duyệt (Playwright) cho tìm số cont trên Sổ khách (TIM-CONT-01): ?cont= tô dòng, hộp đổi khách có khối Số cont.
 * Máy chủ giả, dữ liệu giả, không chạm DB. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage } = require('./so-khach-v7-browser-world');

test('mở từ kết quả tìm cont (?cont=): tô đúng chuyến web và dòng sổ gốc có số đó, bỏ đánh dấu xóa cả ?cont=', async () => withPage(async ({ page }) => {
  await page.locator('.loc-bar').waitFor();
  assert.match(await page.locator('.loc-bar').innerText(), /2 chuyến số cont DEMU1234567/);
  assert.deepEqual(await page.locator('tr.loc-hit').evaluateAll(rows => rows.map(row => row.dataset.row).sort()), ['legacy-21', 'trip-11']);
  await page.locator('.loc-next').click();
  await page.locator('.loc-clear').click();
  assert.equal(await page.locator('tr.loc-hit').count(), 0);
  assert.doesNotMatch(await page.evaluate(() => location.search), /cont=/);
}, world => {
  // Số cont gõ có khoảng trắng, chữ thường vẫn khớp; dòng sổ gốc 21 được sửa sang cùng số cont.
  world.query = '&cont=demu%201234567';
  world.legacy[0].current.container = 'DEMU 1234567';
}));

test('?cont= không còn chuyến nào khớp: thanh báo "không còn", không tô dòng nào', async () => withPage(async ({ page }) => {
  await page.locator('.loc-bar').waitFor();
  assert.match(await page.locator('.loc-bar').innerText(), /Sổ này không còn chuyến số cont NONE9999999/);
  assert.equal(await page.locator('tr.loc-hit').count(), 0);
}, world => { world.query = '&cont=NONE9999999'; }));

test('hộp đổi khách: gõ số cont thì có khối Số cont dưới các khách khớp, mỗi dòng mở sổ đúng tháng', async () => withPage(async ({ page, world }) => {
  world.containers = { query: 'DEMU12', more: false, items: [
    { customer_id: 1, debt_month: '2026-09-01', date: '2026-09-15', container: 'DEMU1234567', origin: 'Nơi A', destination: 'Nơi B', source: 'web' }] };
  const search = page.locator('#customer-search');
  await page.locator('.customer-switch').click();
  await search.click();
  await search.fill('demu12');
  const hit = page.locator('#customer-list a.cont-hit');
  await hit.waitFor();
  assert.equal(await hit.innerText(), 'DEMU1234567 · Khách Thử Sửa · 15/09/2026');
  assert.equal(await hit.getAttribute('href'), '/so-khach-v7-live.html?customer=1&month=2026-09&cont=DEMU1234567');
  assert.deepEqual(world.contReads, ['demu12']);
  assert.equal(await page.locator('#customer-list .customer-group').filter({ hasText: 'Số cont (1)' }).count(), 1);
  // Không khách nào khớp "demu12" nhưng có một chuyến: vùng đếm (role=status) báo số chuyến, không báo "Không tìm thấy" (kiểm thử 18/12/2026, SK-1).
  assert.equal(await page.locator('#customer-count').getAttribute('role'), 'status');
  assert.equal(await page.locator('#customer-count').innerText(), 'Tìm thấy 1 container');
  world.containers = { query: 'DEMU99', more: false, items: [] };
  await search.fill('demu99');
  await page.locator('#customer-list .customer-group').filter({ hasText: 'Không có chuyến nào' }).waitFor();
  assert.equal(await page.locator('#customer-count').innerText(), 'Không tìm thấy khách');
}));

test('mở từ nút mở đúng chỗ của Hỏi đáp (?chuyen=, HOI-LAM-01 mục 4): tô đúng chuyến theo mã, không tô dòng cùng cont; bỏ đánh dấu xóa ?chuyen=', async () => withPage(async ({ page }) => {
  await page.locator('.loc-bar').waitFor();
  assert.match(await page.locator('.loc-bar').innerText(), /1 chuyến Hỏi đáp chỉ tới/);
  assert.deepEqual(await page.locator('tr.loc-hit').evaluateAll(rows => rows.map(row => row.dataset.row)), ['trip-11']);
  await page.locator('.loc-clear').click();
  assert.equal(await page.locator('tr.loc-hit').count(), 0);
  assert.doesNotMatch(await page.evaluate(() => location.search), /chuyen=/);
}, world => {
  // Mã lạ, mã sai khuôn bị bỏ; dòng sổ gốc cùng số cont không tô vì nút chỉ tới chuyến theo mã.
  world.query = '&month=2026-09&chuyen=11,abc,999';
  world.legacy[0].current.container = 'DEMU1234567';
}));

test('?chuyen= của chuyến đã xóa hay không có: thanh báo "không còn", không tô dòng nào', async () => withPage(async ({ page }) => {
  await page.locator('.loc-bar').waitFor();
  assert.match(await page.locator('.loc-bar').innerText(), /Sổ này không còn chuyến Hỏi đáp chỉ tới/);
  assert.equal(await page.locator('tr.loc-hit').count(), 0);
}, world => { world.query = '&chuyen=11'; world.trips[0].deleted = true; }));

// AUDIT-UX-1217 (QT-01): mở từ một việc cụ thể của Việc cần làm.
const psItem = (kind, id, extra = {}) => ({ key: 'k', source_row: 5, container: 'DEMU1234567', date: '2026-09-15', target_kind: kind, target_id: id, month: '2026-09', status: 'WEB_NO_FEE', keepable: true, closable: false,
  source_fingerprint: 'c'.repeat(64), ps_total: '1100000', web_total: '0', message: '', before: [], after: [], ...extra });
const psWorld = review => ({ snapshot_sha256: 'b'.repeat(64), ready: [], review, ready_count: 0, review_count: review.length });

test('việc phụ phí từ Việc cần làm (?chuyen=&mo=ps): đúng tháng, đúng chuyến, mở luôn hộp phụ phí, có đường về đúng chỗ, không gửi lệnh nào', async () => withPage(async ({ page, world }) => {
  await page.locator('.ps-pop').waitFor();
  assert.deepEqual(await page.locator('tr.loc-hit').evaluateAll(rows => rows.map(row => row.dataset.row)), ['trip-11']);
  assert.match(await page.locator('.ps-pop').innerText(), /DEMU1234567[\s\S]*1\.100\.000/);
  assert.match(await page.locator('.loc-bar').innerText(), /1 chuyến mở từ Việc cần làm/);
  assert.equal(await page.locator('.loc-bar a').getAttribute('href'), '/viec-can-lam.html');
  await page.evaluate(() => sessionStorage.setItem('webdebit.viecDangXem', '?loc=setup&so=1&nhom=ps&dong=ps%3AWEB_NO_FEE%3Atrip%3A11'));
  await page.reload();
  await page.locator('.ps-pop').waitFor();
  assert.equal(await page.locator('.loc-bar a').getAttribute('href'), '/viec-can-lam.html?loc=setup&so=1&nhom=ps&dong=ps%3AWEB_NO_FEE%3Atrip%3A11');
  assert.equal(world.requests.filter(([method]) => method === 'POST').length, 0);
}, world => { world.query = '&month=2026-09&chuyen=11&mo=ps'; world.psFees = psWorld([psItem('trip', 11)]); }));

test('chuyến đã sang tháng khác từ lúc có liên kết: mở theo tháng thật; đang xem tháng khác thì có nút về đúng tháng', async () => withPage(async ({ page }) => {
  await page.locator('tr.loc-hit').waitFor();
  assert.equal(await page.locator('.month-chip.on').getAttribute('data-month'), '2026-09');
  await page.locator('.month-chip:not(.on)').first().click();
  await page.locator('.loc-go').waitFor();
  assert.match(await page.locator('.loc-bar').innerText(), /T8\/2026 không có chuyến mở từ Việc cần làm\. T9\/2026 còn 1 chuyến[\s\S]*Xem T9\/2026/);
  await page.locator('.loc-go').click();
  await page.locator('tr.loc-hit').waitFor();
  assert.equal(await page.locator('.month-chip.on').getAttribute('data-month'), '2026-09');
}, world => { world.month = '2026-08'; world.query = '&chuyen=11&mo=viec'; world.trips.push({ ...world.trips[0], id: 77, month: '2026-08-01', event_date: '2026-08-10' }); }));

test('việc vừa xong hoặc chuyến không còn: thanh nói rõ, vẫn có đường về Việc cần làm; dòng sổ gốc mở bằng g<mã>', async () => {
  await withPage(async ({ page }) => {
    await page.locator('tr.loc-hit').waitFor();
    assert.equal(await page.locator('tr.loc-hit').getAttribute('data-row'), 'legacy-21');
    assert.match(await page.locator('.loc-bar').innerText(), /phụ phí đã xử lý xong/);
    assert.equal(await page.locator('.ps-pop').count(), 0);
  }, world => { world.query = '&month=2026-09&chuyen=g21&mo=ps'; world.psFees = psWorld([]); });
  await withPage(async ({ page }) => {
    await page.locator('.loc-bar').waitFor();
    assert.match(await page.locator('.loc-bar').innerText(), /không còn chuyến mở từ Việc cần làm: chuyến đã xóa, sang sổ khác hoặc vừa xử lý xong/);
    assert.equal(await page.locator('.loc-bar a').innerText(), 'Về Việc cần làm');
  }, world => { world.query = '&month=2026-09&chuyen=999&mo=ps'; });
});

test('việc booking khác sổ (?mo=booking): mở luôn khung đối chiếu của chuyến; chuyến booking chưa vào sổ (?nguon=) tô đúng dòng chờ', async () => {
  const row = { source_row: 8, source_fingerprint: 'e'.repeat(64), container: 'DEMU1234567', event_date: '2026-09-15', carrier: 'WH', shipper: 'Xe 9', origin: 'Nơi A', destination: 'Nơi B', booking: 'BK1' };
  await withPage(async ({ page, world }) => {
    await page.locator('.sheet-detail').waitFor();
    assert.equal(await page.locator('.sheet-detail').evaluate(node => node.previousElementSibling.dataset.row), 'trip-11');
    assert.equal(await page.locator('.loc-bar').innerText().then(text => /không còn khác/.test(text)), false);
    // Sổ vẽ lại thì khung vẫn mở; người dùng bấm Đóng thì thôi.
    await page.evaluate(() => document.querySelector('.month-chip.on').click());
    await page.locator('.sheet-detail').waitFor();
    await page.locator('.sheet-diff').click();
    assert.equal(await page.locator('.sheet-detail').count(), 0);
    assert.equal(world.requests.filter(([method]) => method === 'POST').length, 0);
  }, world => {
    world.query = '&month=2026-09&chuyen=11&mo=booking';
    world.sheetSync = { ...world.sheetSync, conflict_count: 1, items: [{ ...row, sync_state: 'CONFLICT', sync_reason: 'DIFFERENT_FIELDS', changed_fields: ['shipper'], existing_kind: 'trip', existing_id: 11, existing_values: { shipper: 'Xe 1' } }] };
  });
  await withPage(async ({ page }) => {
    await page.locator('tr.loc-hit').waitFor();
    assert.match(await page.locator('tr.loc-hit').innerText(), /DEMU0000088/);
  }, world => {
    world.query = `&month=2026-09&nguon=${'f'.repeat(16)}&mo=viec`;
    world.sheetSync = { ...world.sheetSync, new_count: 1, items: [{ ...row, container: 'DEMU0000088', source_fingerprint: 'f'.repeat(64), sync_state: 'NEW', sync_reason: '', changed_fields: [], existing_kind: null, existing_id: null }] };
  });
});

test('mở từ danh sách "web chưa có" của Báo cáo tháng (mo=baocao): tô đúng hàng chờ, nút Duyệt trong khung, có đường về đúng tháng', async () => {
  const row = { source_row: 8, source_fingerprint: 'f'.repeat(64), container: 'DEMU0000088', event_date: '2026-09-15', carrier: 'WH', shipper: 'Xe 9', origin: 'Nơi A', destination: 'Nơi B', booking: 'BK1',
    book_match: 'COMMODITY_OK', sync_state: 'NEW', sync_reason: '', changed_fields: [], existing_kind: null, existing_id: null };
  const back = page => page.locator('.loc-bar a').evaluate(link => [link.textContent, link.getAttribute('href')]);
  const home = ['Về Báo cáo tháng', '/bao-cao-thang.html?month=2026-09&webchua=1'];
  await withPage(async ({ page }) => {
    await page.locator('tr.loc-hit').waitFor();
    assert.match(await page.locator('tr.loc-hit').innerText(), /DEMU0000088/);
    assert.match(await page.locator('.loc-bar').innerText(), /^1 chuyến chờ duyệt ở T9\/2026/);
    const button = await page.locator('tr.loc-hit .sheet-row-approve').boundingBox(), view = page.viewportSize();
    assert.ok(button.y >= 0 && button.y + button.height <= view.height && button.x + button.width <= view.width, `nút Duyệt nằm trong khung: ${JSON.stringify(button)}`);
    assert.deepEqual(await back(page), home);
  }, world => { world.query = `&month=2026-09&nguon=${'f'.repeat(16)}&mo=baocao`; world.sheetSync = { ...world.sheetSync, new_count: 1, items: [row] }; });
  await withPage(async ({ page }) => {   // chuyến vừa duyệt xong hoặc không còn chờ
    await page.locator('.loc-bar').waitFor();
    assert.match(await page.locator('.loc-bar').innerText(), /^Sổ này không còn chuyến chờ duyệt: chuyến đã xóa, sang sổ khác hoặc vừa xử lý xong/);
    assert.deepEqual(await back(page), home);
  }, world => { world.query = `&month=2026-09&nguon=${'f'.repeat(16)}&mo=baocao`; });
  await withPage(async ({ page }) => {   // số cont chưa từng có trong sổ
    await page.locator('.loc-bar').waitFor();
    assert.match(await page.locator('.loc-bar').innerText(), /^Sổ này không có chuyến số cont DEMU0000099\./);
    assert.deepEqual(await back(page), home);
  }, world => { world.query = '&month=2026-09&cont=DEMU0000099&mo=baocao'; });
});

// PT-01 (audit 17/12/2026): một dòng của Bảng thu mở đúng phiếu, kể cả hai phiếu cùng khách, cùng ngày, cùng số tiền.
const receipt = (id, extra = {}) => ({ id, pid: `PH-00${id}`, date: '2026-09-11', method: 'THU TIỀN', amount_vnd: '2000000', reference: null, voided_by_event: null, void_reason: null,
  allocations: [{ id, month: '2026-09-01', kind: 'debt', amount_vnd: '2000000', superseded_by_event: null }], ...extra });
const hits = page => page.locator('tr.loc-hit').evaluateAll(rows => rows.map(row => row.dataset.legacyPay ?? row.querySelector('[data-pid]').dataset.pid));
const bar = async page => { await page.locator('.loc-bar').waitFor(); return (await page.locator('.loc-bar').innerText()).replace(/\s+/g, ' '); };

test('mở từ Bảng thu (?phieu=): tô đúng phiếu theo số phiếu, có nền tô; bỏ đánh dấu xóa ?phieu=', async () => withPage(async ({ page }) => {
  assert.match(await bar(page), /^1 phiếu mở từ Bảng thu ở T9\/2026/);
  assert.deepEqual(await hits(page), ['PH-002']);
  // Nền dòng phiếu nằm ở lớp nền của cả dòng (::before), không ở từng ô.
  const paint = key => page.locator(`td[data-pid="${key}"][data-field="date"]`).evaluate(el => getComputedStyle(el.closest('tr'), '::before').backgroundColor);
  assert.notEqual(await paint('PH-002'), await paint('PH-001'));
  await page.locator('.loc-clear').click();
  assert.deepEqual(await hits(page), []);
  assert.doesNotMatch(await page.evaluate(() => location.search), /phieu=/);
}, world => { world.query = '&month=2026-09&phieu=PH-002'; world.receipts.push(receipt(1), receipt(2)); }));

test('?phieu=g<mã> tô khoản thu sổ gốc; phiếu đã hủy thì báo rõ và có đường về Bảng thu', async () => {
  await withPage(async ({ page }) => {
    assert.match(await bar(page), /^1 phiếu mở từ Bảng thu/);
    assert.deepEqual(await hits(page), ['g23']);
  }, world => {
    world.query = '&month=2026-09&phieu=g23';
    world.receipts.push(receipt(1));
    world.legacy.push({ id: 23, month: '2026-09-01', kind: 'receipt', source_total_vnd: '1000000', editable: false, current: { month: '2026-09-01', deleted: false }, display: { row: 5, raw_date: '15/9/2026', note: 'tt' } });
  });
  await withPage(async ({ page }) => {
    assert.match(await bar(page), /^Sổ này không còn phiếu mở từ Bảng thu: phiếu đã hủy hoặc sang sổ khác\. ?Về Bảng thu/);
    assert.deepEqual(await hits(page), []);
  }, world => { world.query = '&month=2026-09&phieu=PH-001'; world.receipts.push(receipt(1, { voided_by_event: 9, voided_on: '2026-09-12', void_reason: 'ghi trùng' })); });
});
