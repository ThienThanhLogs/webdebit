/* Trình duyệt (Playwright) cho hai kiểu xem bảng chuyến, gợi ý tháng của phiếu, nút về tháng này và khối phiếu thu thu gọn trên Sổ khách
 * (SO-DOI-SOAT-01, specs/v7-so-khach-doi-soat.md). Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, viewMonth, posts } = require('./so-khach-v7-browser-world');

const trip = (id, day, container, extra = {}) => ({ id, month: '2026-09-01', container, carrier: 'Tàu thử', shipper: 'Chủ thử',
  event_date: `2026-09-${day}`, origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: '40000000', other_fee_vnd: null, amount_vnd: '40000000',
  status: 'confirmed', is_missing_price: false, is_fee_only: false, editable: true, info_editable: true, deleted: false, fee_lines: [], ...extra });
const book = world => {
  world.todayMonth = '2026-10-01';
  world.legacy = [];
  world.feeColumns = [1, 2, 3];
  world.vat = [{ from_month: '2026-09-01', base: 'row' }];
  world.trips = [trip(31, '02', 'DEMU1000001', { vat_vnd: '3200000', amount_vnd: '43200000' }),
    trip(32, '03', 'DEMU1000002', { unit_price_vnd: null, amount_vnd: null, is_missing_price: true })];
};
const press = (page, recon) => page.click(`.view-switch [data-recon="${recon}"]`);
const visibleHeads = page => page.evaluate(() => [...document.querySelectorAll('.ledger-head th')]
  .filter(th => th.getBoundingClientRect().width > 0).map(th => th.textContent.trim()));
const sideways = page => page.evaluate(() => {
  const box = document.querySelector('.trip-body-scroll') ?? document.querySelector('.trip-card');
  return [box.scrollWidth - box.clientWidth, document.documentElement.scrollWidth - innerWidth];
});

test('Máy tính mở Chi tiết; Đối soát chỉ còn cột nhận ra chuyến và Thành tiền, hàng vẫn đủ ô, dòng không cao lên', async () => withPage(async ({ page, world }) => {
  const heads = await visibleHeads(page);
  assert.ok(heads.includes('Đơn giá') && heads.includes('VAT 8%'), heads.join());
  const before = await page.evaluate(() => [document.querySelector('tr[data-row="trip-31"]').cells.length, document.querySelector('tr[data-row="trip-31"]').offsetHeight]);
  await press(page, true);
  const names = await visibleHeads(page);
  assert.deepEqual(names.filter(name => name !== 'Shipper'), ['STT', 'Số container', 'Hãng tàu', 'Ngày chuyến', 'Tuyến', 'Thành tiền']);
  assert.equal(await page.locator('.fee-cols-toggle, .fee-col-add').count(), 0, 'không có cột phí thì không có nút về cột phí');
  assert.deepEqual(await page.evaluate(() => [document.querySelector('tr[data-row="trip-31"]').cells.length, document.querySelector('tr[data-row="trip-31"]').offsetHeight]), before);
  assert.deepEqual(await sideways(page), [0, 0]);
  // Dòng Cộng: tổng tháng vẫn thẳng mép phải với cột Thành tiền.
  assert.ok(await page.evaluate(() => {
    const right = selector => document.querySelector(selector).getBoundingClientRect().right;
    return Math.abs(right('tr.subtotal .amount-total') - right('tr[data-row="trip-31"] .trip-amount')) < 1;
  }));
  // Phép tính vẫn xem được ở thanh công thức dù cột nguồn đang ẩn; Tab không rơi vào ô ẩn.
  await page.locator('tr[data-row="trip-31"] td.trip-amount').click({ position: { x: 100, y: 10 } });
  assert.equal(await page.locator('#cong-thuc-o').innerText(), '= Đơn giá 40.000.000 + VAT 3.200.000');
  await page.keyboard.press('Shift+Tab');
  assert.ok(await page.evaluate(() => document.activeElement.getBoundingClientRect().width > 0));
  // Lựa chọn giữ khi đổi tháng, tải lại thì về mặc định của khổ màn.
  await viewMonth(page, '2026-10');
  assert.equal(await page.getAttribute('[data-recon="true"]', 'aria-pressed'), 'true');
  await reload(page);
  assert.equal(await page.getAttribute('[data-recon="false"]', 'aria-pressed'), 'true');
  assert.deepEqual(posts(world), []);
}, book));

test('Đối soát: chuyến còn thiếu có nhãn cạnh Thành tiền, bấm nhãn về Chi tiết đúng ô phải làm', async () => withPage(async ({ page, world }) => {
  await press(page, true);
  assert.deepEqual(await page.locator('.trip-todo').allTextContents(), ['chưa giá']);
  await page.click('tr[data-row="trip-32"] .trip-todo');
  assert.equal(await page.getAttribute('[data-recon="false"]', 'aria-pressed'), 'true');
  assert.ok(await page.evaluate(() => document.activeElement.matches('tr[data-row="trip-32"] td.unit-price')));
  assert.deepEqual(posts(world), []);
}, book));

test('Đối soát: chép vùng ô không kèm nhãn việc, số chép liền như cũ', async () => withPage(async ({ page }) => {
  await press(page, true);
  await page.locator('tr[data-row="trip-32"] td.trip-amount').click({ position: { x: 120, y: 10 } });
  const copied = await page.evaluate(() => {
    const td = document.querySelector('tr[data-row="trip-31"] td.trip-amount');
    td.focus();
    const data = new DataTransfer();
    td.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
    return data.getData('text/plain');
  });
  assert.equal(copied, '43200000');
}, book));

test('Máy tính bảng mở Đối soát, không kéo ngang; phiếu thu gọn còn số phiếu, bấm thì mở', async () => withPage(async ({ page }) => {
  for (const width of [768, 800, 1100]) {
    await page.setViewportSize({ width, height: 900 });
    await reload(page);
    assert.equal(await page.getAttribute('[data-recon="true"]', 'aria-pressed'), 'true', `${width}px`);
    assert.deepEqual(await sideways(page), [0, 0], `${width}px`);
    assert.equal(await page.locator('.pay-list').isVisible(), false);
    assert.equal(await page.locator('.pay-fold').innerText(), '1 phiếu');
  }
  await page.click('.pay-fold');
  assert.equal(await page.locator('.pay-list').isVisible(), true);
  assert.equal(await page.getAttribute('.pay-fold', 'aria-expanded'), 'true');
  // Máy tính có chỗ cho cả hai cột: danh sách luôn mở, không có nút thu gọn.
  await page.setViewportSize({ width: 1280, height: 720 });
  await reload(page);
  assert.equal(await page.locator('.pay-list').isVisible(), true);
  assert.equal(await page.locator('.pay-fold').isVisible(), false);
}, world => { book(world); oneReceipt(world); }));

const oneReceipt = world => {
  world.receipts = [{ id: 3, pid: 'PH-003', date: '2026-09-04', method: 'THU TIỀN', amount_vnd: '5000000', reference: 'CK', voided_by_event: null,
    allocations: [{ month: '2026-09-01', amount_vnd: '5000000', kind: 'debt', superseded_by_event: null }] }];
};

test('Điện thoại: phiếu thu gọn sẵn, không có nút kiểu xem; mở đúng một phiếu thì danh sách tự mở', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  assert.equal(await page.locator('.pay-list').isVisible(), true, '?phieu= mở sẵn danh sách để thấy phiếu');
  await page.click('.pay-fold');
  assert.equal(await page.locator('.pay-list').isVisible(), false);
  assert.equal(await page.locator('.view-switch').isVisible(), false);
  assert.equal(await page.locator('.calc-bar').isVisible(), false);
}, world => { book(world); oneReceipt(world); world.query = '&phieu=PH-003'; }));

test('Còn nợ hiện tại là số lớn nhất; còn nợ cuối tháng đang xem nhỏ hơn, ở máy tính và điện thoại', async () => withPage(async ({ page }) => {
  for (const [width, height] of [[1280, 720], [800, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const sizes = await page.evaluate(() => {
      const size = node => parseFloat(getComputedStyle(node).fontSize);
      const now = document.querySelector('.head-item.total strong');
      return [size(now.querySelector('span') ?? now), size(document.querySelector('.month-end b'))];
    });
    assert.deepEqual(sizes, [22, 18], `${width}px`);
  }
}, book));

test('Nút Tháng này: có khi xem tháng khác, bấm về tháng hiện tại rồi ẩn', async () => withPage(async ({ page }) => {
  assert.equal(await page.locator('.month-now').innerText(), 'Tháng này');
  await page.click('.month-now');
  await page.locator('#thang-2026-10').waitFor({ state: 'attached' });
  assert.equal(await page.locator('.month-now').count(), 0);
  assert.equal(new URL(page.url()).searchParams.get('month'), '2026-10');
}, book));

test('Ghi phiếu thu: ngày trả khác tháng đang xem thì nói ngay dưới ô ngày, không đợi Xem lại', async () => withPage(async ({ page, world }) => {
  const hint = page.locator('.entry-month-hint');
  await page.locator('.entry-open:visible').click();
  assert.equal(await hint.textContent(), '');
  await page.locator('.receipt-date').fill('05/10/2026');
  assert.equal(await hint.textContent(), 'Phiếu vào T10/2026, đang xem T9/2026');
  await page.locator('.receipt-date').fill('05/09/2026');
  assert.equal(await hint.textContent(), '', 'cùng tháng thì không nói gì');
  await page.click('.entry-today');
  assert.equal(await hint.textContent(), 'Phiếu vào T10/2026, đang xem T9/2026');
  await page.locator('.receipt-date').fill('05/1');
  assert.equal(await hint.textContent(), '', 'ngày gõ dở');
  // Không rõ ngày trả: theo tháng đã chọn.
  await page.check('.receipt-unknown');
  await page.selectOption('.receipt-month', '2026-10');
  assert.equal(await hint.textContent(), 'Phiếu vào T10/2026, đang xem T9/2026');
  await page.uncheck('.receipt-unknown');
  assert.equal(await hint.textContent(), '');
  // Đóng giữ nháp, sang tháng khác rồi mở lại: câu nói theo tháng đang xem lúc này.
  await page.locator('.receipt-date').fill('05/09/2026');
  await page.click('.entry-close');
  await viewMonth(page, '2026-10');
  await page.locator('.entry-open:visible').click();
  assert.equal(await page.locator('.receipt-date').inputValue(), '05/09/2026');
  assert.equal(await hint.textContent(), 'Phiếu vào T9/2026, đang xem T10/2026');
  assert.deepEqual(posts(world), []);
}, world => { book(world); world.clock = '2026-10-19T03:00:00Z'; }));

// THANH-CHUYEN-01: trước đó nút ẩn hiện cột trống đổi chữ dài ngắn nên nút cạnh nó nhảy 12px mỗi lần bấm, nút ghép cao 40px cạnh các nút
// 36px, và công thức chiếm riêng một hàng 32px kể cả khi chưa chọn ô.
test('Thanh bảng chuyến: chỉ nút hình cùng cỡ, đổi trạng thái nào thì nút còn lại và bảng vẫn đứng yên', async () => withPage(async ({ page, world }) => {
  for (const width of [1920, 1265, 800]) {
    await page.setViewportSize({ width, height: 848 });
    await reload(page);
    if (width === 800) await press(page, false);
    await page.locator('.ledger-head .fee-col-menu:text-is("Neo")').waitFor();
    const look = () => page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.trip-toolbar button')].filter(node => node.getClientRects().length);
      return { left: Object.fromEntries(nodes.map(node => [node.className || node.id || node.dataset.recon, Math.round(node.getBoundingClientRect().left)])),
        heights: [...new Set(nodes.map(node => node.offsetHeight))], bar: document.querySelector('.trip-toolbar').offsetHeight,
        row: Math.round(document.querySelector('.trip-list tr[data-row]').getBoundingClientRect().top) };
    });
    const open = await look();
    assert.deepEqual([open.heights, open.bar], width === 800 ? [[40], 48] : [[36], 44], `${width}px`);
    await page.locator('.fee-cols-toggle').click();
    assert.equal(await page.locator('.fee-cols-toggle').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => document.activeElement?.matches('.fee-cols-toggle')), true, 'bật tắt xong tiêu điểm vẫn ở nút');
    assert.deepEqual(await look(), open, `${width}px: tắt cột trống`);
    await page.locator('.trip-list td.calc').first().click({ position: { x: 12, y: 10 } });
    await page.locator('.calc-bar.is-on').waitFor();
    assert.deepEqual(await look(), open, `${width}px: đang xem công thức`);
    const covered = await page.evaluate(() => {
      const line = document.querySelector('.calc-line').getBoundingClientRect();
      return [...document.querySelectorAll('.trip-toolbar button')].some(node => { const box = node.getBoundingClientRect(); return box.right > line.left && box.left < line.right && box.top < line.bottom - 1 && box.bottom > line.top + 1; });
    });
    assert.equal(covered, false, `${width}px: công thức không đè nút`);
    // Đang lấy từ Sheet: câu chữ đứng ngoài cùng bên trái nhóm nút, thiếu chỗ thì cắt bằng dấu ba chấm.
    await page.evaluate(() => {
      Object.assign(document.querySelector('#updated-at'), { className: 'sheet-busy', textContent: 'Đang lấy từ Sheet… (khoảng 1 phút)' });
      document.querySelector('#refresh-data').setAttribute('aria-busy', 'true');
    });
    assert.deepEqual(await look(), open, `${width}px: đang lấy từ Sheet`);
    await press(page, true);
    const recon = await look();
    for (const [name, left] of Object.entries(recon.left)) assert.equal(left, open.left[name], `${width}px, Đối soát: ${name}`);
  }
  assert.deepEqual(world.requests, [], 'xem và đổi kiểu không ghi gì');
}, world => { world.feeColumns = [1, 2, 3]; world.todayMonth = '2026-09-01'; }));
