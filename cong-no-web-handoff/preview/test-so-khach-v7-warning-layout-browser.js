const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, settled } = require('./so-khach-v7-browser-world');
const handoff = require('./so-khach-v7-handoff-world');

test('Cảnh báo Sheet, ba cột phí và số dư lớn: hành động không vỡ chữ, không ép cột container', async () => withPage(async ({ page, world, shot }) => {
  for (const width of [1895, 1280, 800, 390]) {
    await page.setViewportSize({ width, height: 848 });
    await reload(page);
    await page.locator('.sheet-removed-notice').first().waitFor();
    const geometry = await page.evaluate(() => {
      const line = document.querySelector('.sheet-removed-notice');
      const row = line.previousElementSibling;
      const controls = [...line.querySelectorAll('button')];
      const label = document.querySelector('.month-end');
      // Bảng rộng hơn khung thì cuộn ngang: hai nút phải nằm trong phần đang thấy, không trôi ra ngoài (màn 800px).
      const frame = document.querySelector('.trip-card').getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(label.firstChild);
      // Hàng báo: chữ thẳng cột số container, nút cách câu 12px dù câu dài hay ngắn (câu ở chuyến đầu dài hơn), và gần chuyến của nó
      // hơn chuyến sau. Điện thoại: nút ở mép phải.
      const notices = [...document.querySelectorAll('.sheet-removed-notice')], phone = innerWidth < 760;
      const left = (box, name) => Math.round(box.querySelector(name).getBoundingClientRect().left);
      const text = document.createRange();
      text.selectNodeContents(row.querySelector('[data-field="container"]') ?? row.cells[1]);
      return { rowHeight: row.getBoundingClientRect().height, noticeHeight: phone ? 'điện thoại' : line.getBoundingClientRect().height,
        sentences: new Set(notices.map(box => box.querySelector('.sheet-removed-when').textContent)).size,
        questionColumns: new Set(notices.map(box => left(box, '.sheet-removed-when'))).size,
        gaps: phone ? 'điện thoại' : [...new Set(notices.map(box => left(box, '.sheet-removed-delete') - Math.round(box.querySelector('.sheet-removed-when').getBoundingClientRect().right)))]
          .every(gap => Math.abs(gap - 12) <= 1),
        buttonColumns: phone ? new Set(notices.map(box => left(box, '.sheet-removed-delete'))).size : 'theo câu',
        nearOwnTrip: phone || controls[0].getBoundingClientRect().top - line.getBoundingClientRect().top < line.getBoundingClientRect().bottom - controls[0].getBoundingClientRect().bottom,
        underContainer: Math.abs(left(line, '.sheet-removed-tag') - text.getBoundingClientRect().left) <= 1,
        apart: controls[0].getBoundingClientRect().left >= line.querySelector('.sheet-removed-when').getBoundingClientRect().right || phone,
        fullWidth: line.cells[0].colSpan === row.cells.length,
        labelLines: range.getClientRects().length,
        inView: controls.every(button => button.getBoundingClientRect().right <= frame.right),
        controlsFit: controls.every(button => button.scrollWidth <= button.clientWidth && getComputedStyle(button).whiteSpace === 'nowrap'),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    // Dưới 760px hàng chuyến là hàng ba cột cao 44px (DIEN-THOAI-CHUYEN-01, SO-KHACH-MOT-TO-01 (7)); dòng báo vẫn trải hết bảng.
    assert.deepEqual(geometry, { rowHeight: width < 760 ? 44 : 35, noticeHeight: width < 760 ? 'điện thoại' : 35, sentences: 2,
      questionColumns: 1, gaps: width < 760 ? 'điện thoại' : true, buttonColumns: width < 760 ? 1 : 'theo câu', nearOwnTrip: true, underContainer: true, apart: true, fullWidth: true, labelLines: 1, inView: true, controlsFit: true, overflow: 0 });
    await shot(`sheet-warning-${width}`);
  }
  await page.locator('.todo-filter').click();
  assert.equal(await page.locator('.sheet-removed-delete').first().isVisible(), true);
  await page.locator('.sheet-removed-delete').first().click();
  // NUT-XOA-DONG-02: "Xóa trên web" mở hộp hỏi giữa màn (có số nợ trước → sau); Thôi đóng, không ghi gì.
  await page.locator('.row-ask .row-ask-yes').waitFor();
  await page.locator('.row-ask .row-ask-no').click();
  await page.locator('.sheet-removed-keep').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.sheet-removed-notice').length === 5);
  await settled(page);
  const writes = world.requests.filter(item => !item.path.endsWith('/preview'));   // tính thử của hộp hỏi không ghi gì
  assert.deepEqual(writes.map(item => item.path), ['/api/v7/sheet/tasks/keep']);
}, world => {
  handoff(world);
  world.feeColumns = [1, 2, 3];
  world.todayMonth = '2026-09-01';   // Sổ giả ở tháng 9/2026: để đó là tháng hiện tại cho hiện đủ cột phí trống (SO-GON-07, BO-KHOA-THANG-01).
  for (const month of world.months) {
    month.prior_months_vnd = '28123456789';
    month.end_of_month_vnd = '28123456789';
  }
  world.sheetSync = { ...world.sheetSync, removed_count: 6, removed_items: world.trips.slice(0, 6).map((trip, index) => ({
    has_money: index > 0, machine_deletes: index === 0,
    source_fingerprint: 'c'.repeat(64), trip_id: trip.id, container: trip.container, month: trip.month, event_date: trip.event_date,
    status: trip.status, amount_vnd: trip.amount_vnd,
  })) };
}));
