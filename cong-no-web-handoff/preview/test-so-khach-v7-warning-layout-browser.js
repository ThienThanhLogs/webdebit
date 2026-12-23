const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, settled } = require('./so-khach-v7-browser-world');
const handoff = require('./so-khach-v7-handoff-world');

test('Cảnh báo Sheet, ba cột phí và số dư lớn: hành động không vỡ chữ, không ép cột container', async () => withPage(async ({ page, world, shot }) => {
  for (const width of [1895, 1280, 800, 390]) {
    await page.setViewportSize({ width, height: 848 });
    await reload(page);
    const phone = width < 760;
    await page.locator('.gone-tag').first().waitFor({ state: 'attached' });
    const geometry = await page.evaluate(phone => {
      const label = document.querySelector('.month-end');
      const frame = document.querySelector('.trip-card').getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(label.firstChild);
      // Mỗi chuyến một dòng: nhãn nằm gọn trong ô, không đẩy hàng cao thêm, không thêm hàng nào. Điện thoại: nhãn dưới số container.
      const rows = [...document.querySelectorAll('.gone-tag')].map(tag => tag.closest('tr'));
      const tags = rows.map(row => row.querySelector(phone ? '.ph-cont .ph-tag' : '.gone-tag'));
      const inside = tag => { const box = tag.getBoundingClientRect(), cell = tag.closest('td').getBoundingClientRect(); return box.left >= cell.left && box.right <= cell.right && box.top >= cell.top && box.bottom <= cell.bottom; };
      return { rows: rows.length, heights: [...new Set(rows.map(row => row.getBoundingClientRect().height))],
        texts: [...new Set(tags.map(tag => tag.textContent))], inside: tags.every(inside),
        oneLine: tags.every(tag => tag.scrollWidth <= tag.clientWidth && getComputedStyle(tag).whiteSpace === 'nowrap'),
        inView: tags.every(tag => tag.getBoundingClientRect().right <= frame.right),
        oneTag: !phone || rows.every(row => row.querySelectorAll('.ph-cont :is(.ph-tag,.ph-why,.ph-route)').length === 1),
        container: Math.min(...rows.map(row => row.cells[1].scrollWidth - row.cells[1].clientWidth)) <= 0,
        labelLines: range.getClientRects().length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    }, phone);
    // Dưới 760px hàng chuyến là hàng ba cột cao 44px (DIEN-THOAI-CHUYEN-01, SO-KHACH-MOT-TO-01 (7)).
    assert.deepEqual(geometry, { rows: 6, heights: [phone ? 44 : 35], texts: ['Booking đã xóa'], inside: true, oneLine: true, inView: true, oneTag: true, container: true, labelLines: 1, overflow: 0 });
    await shot(`sheet-warning-${width}`);
  }
  // Điện thoại (đang ở 390px): chạm hàng mở khung chi tiết, hai việc nằm trong khung.
  const panel = page.locator('.ph-sheet');
  await page.locator('.todo-filter').click();
  await page.locator('tr.ph-row:has(.gone-tag)').first().click();
  assert.match(await panel.locator('.ph-note').innerText(), /Booking không còn dòng này\. Máy tự xóa chuyến sau khoảng 1 giờ/);
  const act = await panel.locator('.ph-act button').evaluateAll(list => list.map(node => [node.textContent, node.getBoundingClientRect().height]));
  assert.deepEqual(act, [['Giữ chuyến', 44], ['Xóa chuyến…', 44]]);
  await panel.locator('[data-ph="next"]').click();
  assert.match(await panel.locator('.ph-note').innerText(), /vẫn tính nợ tới khi xóa/);
  await panel.locator('[data-act="delete"]').click();
  // NUT-XOA-DONG-02: Xóa mở hộp hỏi giữa màn (có số nợ trước → sau); Thôi đóng, không ghi gì.
  await page.locator('.row-ask .row-ask-yes').waitFor();
  assert.equal(await panel.isVisible(), false);
  await page.locator('.row-ask .row-ask-no').click();
  await page.locator('tr.ph-row:has(.gone-tag)').first().click();
  await panel.locator('[data-act="keep"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.gone-tag').length === 5);
  await settled(page);
  const writes = world.requests.filter(item => !item.path.endsWith('/preview'));   // tính thử của hộp hỏi không ghi gì
  assert.deepEqual(writes.map(item => [item.path, item.body?.target_id]), [['/api/v7/sheet/tasks/keep', world.trips[0].id]]);
  // Chuyến thường không có hai nút đó.
  await page.locator('.todo-filter').click();
  await page.locator('tr.ph-row:not(:has(.gone-tag))').first().click();
  assert.equal(await panel.locator('.ph-act').isVisible(), false);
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
