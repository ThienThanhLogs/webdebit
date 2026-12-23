/* Trình duyệt (Playwright) cho bảng chuyến Sổ khách trên điện thoại (DIEN-THOAI-CHUYEN-01, specs/v7-so-khach-dien-thoai.md):
 * dưới 760px chỉ ba cột Số container (dưới là tuyến hay việc còn thiếu) · Ngày · Thành tiền, bấm hàng mở khung chi tiết, không sửa, không gửi lệnh.
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, settled } = require('./so-khach-v7-browser-world');

// Tháng 9/2026 của sổ giả có đủ trạng thái: chuyến web đủ giá, sổ gốc chưa giá, sổ gốc có phụ phí, chuyến chờ kiểm,
// chuyến Sheet mới (có nút Duyệt trên máy tính) và chuyến Sheet chưa nối được vào sổ.
const allStates = world => {
  world.trips.push({ ...world.trips[0], id: 12, container: 'PEND0000001', event_date: '2026-09-18', status: 'pending_review', amount_vnd: null });
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 1, conflict_count: 1, items: [
    { sync_state: 'NEW', source_row: 5, book_match: 'COMMODITY_UNKNOWN', event_date: '2026-09-20', container: 'NEWU1234567', carrier: 'WH', origin: 'A', destination: 'B' },
    { sync_state: 'CONFLICT', source_row: 9, sync_reason: 'OTHER_CUSTOMER', event_date: '2026-09-21', container: 'OTHU7654321', carrier: 'WH', origin: 'A', destination: 'B' },
  ] };
};
const phone = async page => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  await page.locator('.trip-card tr.ph-row').first().waitFor();
};
const row = (page, container) => page.locator('.trip-card tr.ph-row', { has: page.locator('.ph-cont', { hasText: container }) });
// Chữ người dùng thấy ở một hàng: [Thành tiền, số container, các dòng nhỏ dưới số container].
const seen = async (page, container) => row(page, container).evaluate(tr => [tr.querySelector('.ph-amt').innerText.trim(), ...tr.querySelector('.ph-cont').innerText.trim().split(/\n+/).map(line => line.trim())]);
const sheetText = async page => (await page.locator('.ph-sheet .ph-panel').innerText()).replace(/\s+/g, ' ');

test('điện thoại 390px: bảng chuyến ba cột, dưới số container là tuyến hay trạng thái, dòng cộng bằng Phát sinh', async () => withPage(async ({ page, shot }) => {
  await phone(page);
  const layout = await page.evaluate(() => {
    const shown = el => getComputedStyle(el).display !== 'none';
    const rows = [...document.querySelectorAll('.trip-card tr.ph-row')];
    return {
      side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      heads: [...document.querySelectorAll('.trip-card .ledger-head th')].filter(shown).map(th => th.textContent),
      cells: [...new Set(rows.map(tr => [...tr.cells].filter(shown).map(td => td.className.match(/ph-\w+/)[0]).join(' ')))],
      heights: [...new Set(rows.map(tr => tr.offsetHeight))],
      rows: rows.length,
    };
  });
  assert.deepEqual(layout, { side: 0, heads: ['Số container', 'Ngày chuyến', 'Thành tiền'], cells: ['ph-cont ph-date ph-amt'], heights: [44], rows: 6 });
  // Chuyến chưa có số thì Thành tiền là "—" và trạng thái đứng dưới số container; chuyến không còn việc thì chỗ đó là tuyến.
  assert.deepEqual(await seen(page, 'DEMU1234567'), ['50.000.000', 'DEMU1234567', 'Nơi A → Nơi B']);
  assert.deepEqual(await seen(page, 'OLDU0000001'), ['—', 'OLDU0000001', 'Thiếu giá']);
  assert.deepEqual(await seen(page, 'OLDU0000002'), ['93.000.000', 'OLDU0000002', 'Nơi C → Nơi D']);
  assert.deepEqual(await seen(page, 'PEND0000001'), ['—', 'PEND0000001', 'Chờ kiểm']);
  assert.deepEqual(await seen(page, 'NEWU1234567'), ['—', 'NEWU1234567', 'Chờ duyệt']);
  assert.deepEqual(await seen(page, 'OTHU7654321'), ['—', 'OTHU7654321', 'Khác Sheet']);
  assert.match(await page.locator('.trip-card tr.subtotal').innerText(), /^tạm tính\s+143\.000\.000$/);
  assert.equal(await page.locator('.todo-filter').innerText(), 'Cần xử lý (4)');
  await shot('dien-thoai-390');
}, allStates));

test('điện thoại 390px: bấm hàng mở khung chi tiết, không mở ô sửa, không gửi lệnh; Chuyến sau, Esc', async () => withPage(async ({ page, world, shot }) => {
  await phone(page);
  await row(page, 'OLDU0000002').locator('.ph-cont').click();
  const panel = page.locator('.ph-sheet');
  await panel.waitFor();
  assert.equal(await page.locator('#ph-title').textContent(), 'OLDU0000002');
  assert.equal(await page.locator('.ph-sub').textContent(), '03/09/2026');
  // Tiền trước, thông tin chuyến sau; ô trống (Shipper) không chiếm dòng.
  assert.deepEqual(await page.locator('.ph-line').evaluateAll(lines => lines.map(line => line.innerText.replace(/\s+/g, ' ').trim())),
    ['Đơn giá 90.000.000', 'Khác 3.000.000', 'Thành tiền 93.000.000 đ', 'Hãng tàu Xe 2', 'Tuyến Nơi C → Nơi D']);
  assert.equal(await page.locator('.ph-at').textContent(), 'Chuyến 2/6');
  assert.equal(await page.locator('.ph-close').evaluate(el => el === document.activeElement), true);
  await shot('dien-thoai-390-chi-tiet');
  // Chuyến chưa giá: câu vì sao chưa tính vào nợ.
  await page.locator('.ph-sheet [data-ph="prev"]').click();
  assert.equal(await page.locator('#ph-title').textContent(), 'OLDU0000001');
  assert.match(await sheetText(page), /Chưa có giá nên chưa tính vào nợ\./);
  // Hàng đầu bảng: không có Chuyến trước.
  const first = (await page.locator('.trip-card tr.ph-row .ph-cont').first().innerText()).split('\n')[0].trim();
  await page.keyboard.press('Escape');
  await page.locator('.trip-card tr.ph-row').first().click();
  assert.equal(await page.locator('#ph-title').textContent(), first);
  assert.equal(await page.locator('.ph-sheet [data-ph="prev"]').isDisabled(), true);
  // Chuyến Sheet mới: không có nút Duyệt trong khung, câu vì sao máy chưa duyệt.
  await page.keyboard.press('Escape');
  assert.equal(await panel.isHidden(), true);
  await row(page, 'NEWU1234567').click();
  assert.match(await sheetText(page), /Chuyến mới từ Sheet, chưa tính vào nợ cho tới khi duyệt \(Sheet chưa ghi mặt hàng\)\./);
  assert.equal(await page.locator('.ph-sheet button', { hasText: 'Duyệt' }).count(), 0);
  await page.locator('.ph-veil').click({ position: { x: 20, y: 20 } });
  assert.equal(await panel.isHidden(), true);
  assert.equal(await page.locator('#app td input:not(.row-pick), #app .review-prompt, .row-ask-layer:not([hidden])').count(), 0, 'không mở ô sửa hay hỏi xóa');
  await settled(page);
  assert.deepEqual(world.requests, [], 'không gửi lệnh nào');
}, allStates));

test('điện thoại: sổ tự tải lại khi khung đang mở thì khung đọc số mới; màn rộng không có khung', async () => withPage(async ({ page, world }) => {
  await phone(page);
  await row(page, 'DEMU1234567').click();
  assert.match(await sheetText(page), /Thành tiền 50\.000\.000 đ/);
  world.trips[0].unit_price_vnd = '55000000';
  world.trips[0].amount_vnd = '55000000';
  world.version += 1;
  // Tự cập nhật trong trang (như mỗi 60 giây): sổ vẽ lại cả #app, khung nằm ngoài #app nên còn và đọc lại hàng cùng khóa.
  await page.evaluate(() => { document.querySelector('#updated-at').textContent = ''; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(() => /55\.000\.000/.test(document.querySelector('.ph-sheet .ph-money')?.textContent ?? ''));
  assert.equal(await page.locator('.ph-sheet').isVisible(), true);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1280, height: 720 });
  await reload(page);
  assert.equal(await page.locator('.trip-card .ph-tag:visible').count(), 0);
  await page.locator('td[data-trip="11"][data-field="unit_price_vnd"]').click();
  assert.equal(await page.locator('.ph-sheet').isHidden(), true);
  assert.equal(await page.locator('td[data-trip="11"] input.money-input').count(), 1, 'màn rộng vẫn sửa tại ô');
}));

// ---- DIEN-THOAI-CHUYEN-01 mở rộng: phiếu thu trên điện thoại (bảng kê SO-CHI-TIET-01 gỡ 11/12/2026) ----
test('điện thoại 390px: mỗi phiếu thu một dòng 44px, đủ ngày, hình thức, số tiền; màn rộng xếp theo lưới', async () => withPage(async ({ page, world, shot }) => {
  await phone(page);   // SO-KHACH-MOT-TO-01 (4): một phiếu thì không có gì để thu gọn, danh sách hiện sẵn
  const box = await page.evaluate(() => {
    const row = document.querySelector('.pay-list tr.pay-row:not(.legacy-pay)');
    const rect = el => el.getBoundingClientRect();
    const sum = rect(row.querySelector('.receipt-sum'));
    const middles = ['.pay-start', '.pay-method', '.receipt-sum'].map(name => { const one = rect(row.querySelector(name)); return one.top + one.height / 2; });
    return { side: document.documentElement.scrollWidth - document.documentElement.clientWidth, sumIn: sum.width > 0 && sum.right <= document.documentElement.clientWidth,
      sameLine: Math.max(...middles) - Math.min(...middles) < 4, height: row.offsetHeight,
      // Audit 19/12/2026 V09: các nút của phiếu cạnh nhau, mỗi nút một vùng chạm từ 40px, không đè nhau. Phiếu chưa có ảnh thì kẹp giấy không hiện (thêm ảnh nằm trong ⋯).
      touch: [...row.querySelectorAll('.pay-tools button')].filter(one => one.offsetWidth).map(rect).every((one, index, all) => one.width >= 40 && one.height >= 40 && (!index || one.left >= all[index - 1].right - 0.5)),
      tools: [...row.querySelectorAll('.pay-tools button')].filter(one => one.offsetWidth).map(one => one.className), text: row.querySelector('.receipt-sum').textContent };
  });
  assert.deepEqual(box, { side: 0, sumIn: true, sameLine: true, height: 44, touch: true, tools: ['row-more'], text: '12.345.000' });
  await shot('dien-thoai-390-phieu-thu');
  await page.setViewportSize({ width: 1280, height: 720 });
  // Đổi khổ thì sổ vẽ lại (matchMedia): locator.evaluate có thể bắt hàng cũ vừa bị gỡ (display ''), nên tìm và đọc trong
  // cùng một lượt chạy trong trang.
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.pay-list tr.pay-row')).display), 'grid');
  await settled(page);
  assert.deepEqual(world.requests, []);
}, world => {
  world.receipts.push({ id: 1, pid: 'PH-001', date: '2026-09-20', method: 'CHUYỂN KHOẢN', amount_vnd: '12345000', reference: 'TT mẫu', voided_by_event: null, void_reason: null,
    allocations: [{ id: 1, month: '2026-09-01', kind: 'debt', amount_vnd: '12345000', superseded_by_event: null }] });
}));

// ---- Audit Sổ khách 19/12/2026, SK02 và Q06: chữ cam và tam giác góc không tự nói được là việc gì ----
test('điện thoại: chuyến còn việc có chữ nhỏ nói lý do dưới số container; khung chi tiết mỗi việc một dòng cam', async () => withPage(async ({ page, world, shot }) => {
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await reload(page);
    await page.locator('.trip-card tr.ph-row').first().waitFor();
    const list = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.trip-card tr.ph-row')].map(tr =>
      [tr.dataset.row.slice(-2), [tr.querySelector('.ph-amt').innerText.trim(), ...tr.querySelector('.ph-cont').innerText.trim().split(/\n+/).map(line => line.trim())]])));
    assert.deepEqual(list, { 31: ['126.000.000', 'DEMU1000031', 'Nơi A → Nơi B'], 33: ['126.000.000', 'DEMU1000033', 'khác loại phí'], 34: ['152.000.000', 'DEMU1000034', 'chưa trừ cước tàu', 'phí chưa tính'],
      35: ['126.000.000', 'DEMU1000035', 'lệch phí', 'chưa giá Health'] });
    // Lý do đứng vào chỗ của tuyến: cột container của hàng có lý do rộng bằng hàng không có, hàng một lý do cao bằng hàng thường.
    const fit = await page.evaluate(() => {
      const tr = id => document.querySelector(`tr[data-row="trip-${id}"]`), wide = id => Math.round(tr(id).querySelector('.ph-cont').getBoundingClientRect().width);
      const text = cell => { const range = document.createRange(); range.selectNodeContents(cell); range.setEnd(cell, 1); return range.getBoundingClientRect(); };
      const tops = [...tr(33).querySelectorAll('.ph-date,.ph-amt')].map(cell => Math.round(text(cell).top));
      return { side: document.documentElement.scrollWidth - innerWidth, height: tr(33).offsetHeight - tr(31).offsetHeight, wide: [33, 35].map(id => wide(id) - wide(31)), level: Math.max(...tops) - Math.min(...tops) };
    });
    assert.equal(fit.side, 0);
    assert.deepEqual(fit.wide, [0, 0], `${width}px: lý do không làm hẹp cột số container`);
    assert.ok(fit.level <= 2, `${width}px: ngày và số tiền ngang nhau (lệch ${fit.level}px)`);
    assert.equal(fit.height, 0, `${width}px: một lý do thì hàng không cao thêm`);
  }
  await shot('dien-thoai-390-ly-do');
  const strips = async container => {
    await row(page, container).locator('.ph-cont').click();
    const list = await page.locator('.ph-ask > div').evaluateAll(nodes => nodes.map(node => node.innerText.replace(/\s+/g, ' ').trim()));
    const shown = await page.locator('.ph-ask').isVisible();
    await page.keyboard.press('Escape');
    return shown ? list : null;
  };
  assert.deepEqual(await strips('DEMU1000034'), ['Chưa trừ cước tàu Đang cao hơn số phải thu', 'Phụ phí chưa tính khách 1.200.000']);
  assert.deepEqual(await strips('DEMU1000033'), ['Loại phụ phí khác bảng chi phí Tổng tiền bằng nhau'], 'tổng đúng thì không đưa số ra như còn thiếu tiền');
  assert.equal(await strips('DEMU1000031'), null, 'chuyến xong việc không có dòng cam');
  // Máy tính: chữ nhỏ này không hiện, ô Cước tàu và nhãn đã nói.
  await page.setViewportSize({ width: 1280, height: 720 });
  await reload(page);
  assert.equal(await page.locator('.ph-why').count(), 0);
  await settled(page);
  assert.deepEqual(world.requests, []);
}, world => {
  const OCEAN = 40;
  world.todayMonth = '2026-09-01';
  world.feeTypes.push({ id: OCEAN, name: 'Cước tàu', kind: 'service', sign: 'negative', system_key: 'ocean', active: true, sort: 103 });
  world.bookColumns = [OCEAN];
  world.legacy = [];
  const trip = (id, day, freight) => ({ id, month: '2026-09-01', container: `DEMU10000${id}`, carrier: 'Tàu thử', shipper: 'Chủ thử', event_date: `2026-09-${day}`, origin: 'Nơi A', destination: 'Nơi B',
    unit_price_vnd: '152000000', other_fee_vnd: freight ? '-26000000' : null, amount_vnd: freight ? '126000000' : '152000000', status: 'confirmed', is_missing_price: false, is_fee_only: false, editable: true,
    info_editable: true, deleted: false, fee_lines: freight ? [{ id: 900 + id, fee_type_id: OCEAN, amount_vnd: '-26000000', note: null }] : [] });
  world.trips = [trip(31, '02', true), trip(33, '04', true), trip(34, '05', false), trip(35, '06', true)];
  const ask = (id, status, ps, web) => ({ key: `k${id}${status}`, source_row: id, container: `DEMU10000${id}`, date: '2026-09-05', month: '2026-09', bill_month: '09/2026', ps_source: 'PS T9', target_kind: 'trip', target_id: id,
    status, keepable: true, ps_total: ps, web_total: web, before: [], after: [], message: '', source_fingerprint: `${id}${status.length}`.padEnd(64, '0') });
  world.psFees = { snapshot_sha256: 'b'.repeat(64), ready_count: 0, ready: [], waived: [], review_count: 4, review: [ask(33, 'TYPED_CONFLICT', '700000', '700000'),
    ask(34, 'WEB_NO_FEE', '1200000', '0'), ask(35, 'TOTAL_DIFF', '900000', '400000'), ask(35, 'NEED_HEALTH', null, null)] };
}));
