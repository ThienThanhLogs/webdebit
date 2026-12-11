/* Trình duyệt (Playwright) cho PRESENCE-01 mức 1 trên sổ khách V7: người khác đang ở đâu, ô đang chọn/đang sửa,
 * câu báo sổ vừa đổi kèm tên. Máy chủ giả không có SSE nên trang hỏi định kỳ. Dữ liệu giả. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, tripCell, reload, settled } = require('./so-khach-v7-browser-world');

const lan = { id: 'p1', name: 'Lan', color: 0, page: 'so-khach', customer_id: 1, month: '2026-09', cell: { row: 'trip:11', col: 'c2', editing: true }, pointer: null };
const hoa = { id: 'p2', name: 'Hoa', color: 2, page: 'dashboard', customer_id: null, month: null, cell: null, pointer: null };

// Báo cáo vị trí mới nhất thỏa `check`. Trang báo bằng POST /api/v7/presence khi đổi ô, khi chuột di và mỗi 2 giây
// (máy chủ giả không có SSE); máy chủ giả ghi báo cáo trước khi trả lời. Nên chờ từng phản hồi rồi xét lại, không ngủ
// rồi đọc: máy chậm chỉ làm phản hồi về muộn, không làm ca đỏ. Đếm số lần báo (không đếm giây) để ca sai không treo mãi.
async function reportWhere(page, world, check, most = 15) {
  for (let seen = 0; ; seen += 1) {
    const answered = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v7/presence' && response.request().method() === 'POST');
    const last = (world.presenceReports ?? []).at(-1);
    if (check(last) || seen === most) { answered.catch(() => {}); return last; }
    await answered;
  }
}

test('thấy người khác: vòng tròn, ô đang sửa, bấm vòng tròn thì tới ô đó', async () => withPage(async ({ page, shot }) => {
  await page.locator('.presence-avatar').nth(1).waitFor();
  const avatars = await page.locator('.presence-avatar').evaluateAll(nodes => nodes.map(node => [node.getAttribute('aria-label'), node.classList.contains('away')]));
  assert.deepEqual(avatars, [['Lan · đang mở sổ này, tháng 9/2026 · đang sửa', false], ['Hoa · đang ở Tổng quan', true]]);
  const cell = page.locator('tr[data-row="trip-11"] > td').nth(2);
  await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"]')?.cells[2].classList.contains('presence-cell'));
  assert.equal(await cell.getAttribute('data-presence'), 'Lan đang sửa…');
  assert.match(await cell.getAttribute('class'), /editing/);
  await shot('presence-dang-sua');
  await page.locator('.presence-avatar').first().click();
  assert.match(await cell.getAttribute('class'), /presence-flash/);
  await page.locator('.presence-avatar').nth(1).click();   // người ở trang khác: không nhảy, không lỗi
}, world => { world.people = [lan, hoa]; }));

test('báo vị trí của mình: khóa dòng + cột, đang sửa khi mở ô nhập', async () => withPage(async ({ page, world }) => {
  const cell = tripCell(page, 'carrier');
  const col = `c${await cell.evaluate(td => td.cellIndex)}`;
  await cell.click();
  await page.locator('.info-input').waitFor();
  const last = await reportWhere(page, world, report => report?.cell?.editing);
  const { pointer: _pointer, browser, ...report } = last;   // chuột vừa bấm ô cũng được báo (mức 2), kiểm riêng ở test dưới
  assert.deepEqual({ ...report, tab: 'x' }, { tab: 'x', page: 'so-khach', customer_id: 1, month: '2026-09', cell: { row: 'trip:11', col, editing: true } });
  assert.match(browser, /^[a-f0-9]{24}$/);   // MOT-DUONG-01: mã trình duyệt để luồng SSE dùng chung
  await settled(page);
  assert.equal(world.requests.length, 0);   // báo vị trí không lẫn vào lệnh ghi sổ
}));

test('lưu lúc sổ vừa đổi: câu báo kèm tên người cùng mở sổ', async () => withPage(async ({ page, world }) => {
  await page.locator('.presence-avatar').first().waitFor();
  world.version += 1;   // người khác vừa ghi
  await tripCell(page, 'carrier').click();
  await page.locator('.info-input').fill('Tàu đổi');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.live-notice')?.textContent.includes('Lan cũng đang mở sổ này'));
  // NHAP-NHANH-01: lệnh ghi nền nên câu nói rõ ô nào chưa lưu.
  assert.equal(await page.locator('.live-notice').innerText(), 'Chưa lưu ô hãng tàu của chuyến DEMU1234567: Sổ vừa thay đổi (Lan cũng đang mở sổ này). Kiểm tra dữ liệu mới rồi thực hiện lại.');
}, world => { world.people = [{ ...lan, cell: null }]; }));

// Mức 2: mũi tên chuột người khác neo theo ô; nút Ẩn con trỏ nhớ sau tải lại.
const pointerInfo = () => {
  const arrow = document.querySelector('.presence-pointer');
  const td = document.querySelector('tr[data-row="trip-11"]')?.cells[2].getBoundingClientRect();
  if (!arrow || !td) return null;
  const x = parseFloat(arrow.style.left) - scrollX, y = parseFloat(arrow.style.top) - scrollY;
  return { inside: x >= td.left && x <= td.right && y >= td.top && y <= td.bottom, name: arrow.textContent };
};
const pointerAt = page => page.evaluate(pointerInfo);

test('mũi tên chuột người khác nằm đúng ô ở mọi cỡ màn hình; Ẩn con trỏ nhớ sau tải lại', async () => withPage(async ({ page, shot }) => {
  await page.locator('.presence-pointer').waitFor();
  assert.deepEqual(await pointerAt(page), { inside: true, name: 'Lan' });
  await shot('presence-con-tro');
  await page.setViewportSize({ width: 1920, height: 1080 });
  // Đổi khổ thì mũi tên vẽ lại ở khung hình kế tiếp (sự kiện resize → requestAnimationFrame): chờ nó về đúng ô.
  await page.waitForFunction(`(${pointerInfo})()?.inside`);
  assert.deepEqual(await pointerAt(page), { inside: true, name: 'Lan' });
  const toggle = page.locator('.page-more-menu .presence-toggle');   // SO-GON-06 sửa đổi 4/12/2026: thẳng trong menu ⋯
  if (!await page.locator('.page-more').evaluate(node => node.open)) await page.locator('.page-more > summary').click();
  assert.equal(await toggle.innerText(), 'Ẩn con trỏ');
  await toggle.click();
  assert.equal(await page.locator('.presence-pointer').count(), 0);
  assert.equal(await page.locator('tr[data-row="trip-11"] > td').nth(2).getAttribute('data-presence'), 'Lan');   // vẫn thấy ô họ chọn
  await reload(page);
  await page.locator('.presence-avatar').first().waitFor();
  assert.equal(await page.locator('.page-more-menu .presence-toggle').textContent(), 'Hiện con trỏ');
  // Ô của Lan được đánh dấu trong cùng lượt vẽ với mũi tên (presence.js decorate → drawPointers), lúc bảng đã có dòng:
  // thấy dấu ô thì lượt vẽ đó đã bỏ mũi tên, khỏi ngủ chờ.
  await page.waitForFunction(() => document.querySelector('tr[data-row="trip-11"]')?.cells[2].dataset.presence === 'Lan');
  assert.equal(await page.locator('.presence-pointer').count(), 0);
}, world => { world.people = [{ ...lan, cell: { row: 'trip:11', col: 'c2', editing: false }, pointer: { row: 'trip:11', col: 'c2', fx: 500, fy: 500 } }]; }));

test('báo chuột của mình: ô + phần nghìn trong ô; rời bảng thì bỏ', async () => withPage(async ({ page, world }) => {
  const cell = tripCell(page, 'carrier');
  const col = `c${await cell.evaluate(td => td.cellIndex)}`;
  const box = await cell.boundingBox();
  await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2);
  const reported = check => reportWhere(page, world, check);
  const moved = await reported(last => last?.pointer);
  assert.equal(moved.pointer.row, 'trip:11');
  assert.equal(moved.pointer.col, col);
  assert.ok(Math.abs(moved.pointer.fx - 250) <= 30 && Math.abs(moved.pointer.fy - 500) <= 60, JSON.stringify(moved.pointer));
  await page.mouse.move(5, 5);   // lên thanh trên cùng, ra khỏi bảng
  assert.equal((await reported(last => last && last.pointer === null)).pointer, null);
  await settled(page);
  assert.equal(world.requests.length, 0);
}));

test('chưa bấm ô nào vẫn báo tháng đang xem, để người khác biết vì sao không thấy mũi tên của mình', async () => withPage(async ({ page, world }) => {
  await page.locator('tr[data-row="trip-11"]').waitFor();
  assert.equal((await reportWhere(page, world, report => report?.month))?.month, '2026-09');
}));

test('tab chưa tải lại còn báo cột bảng chi tiết (đã gỡ): mũi tên về ô container của đúng dòng', async () => withPage(async ({ page }) => {
  await page.locator('.presence-pointer').waitFor();
  const inContainer = await page.evaluate(() => {
    const arrow = document.querySelector('.presence-pointer');
    const td = document.querySelector('tr[data-row="trip-11"]').cells[1].getBoundingClientRect();
    const x = parseFloat(arrow.style.left) - scrollX, y = parseFloat(arrow.style.top) - scrollY;
    return x >= td.left && x <= td.right && y >= td.top && y <= td.bottom;
  });
  assert.equal(inContainer, true);
}, world => { world.people = [{ ...lan, cell: null, pointer: { row: 'trip:11', col: 'd12', fx: 500, fy: 500 } }]; }));

test('quay lại tab: báo ngay, không đợi nhịp 10 giây', async () => withPage(async ({ page, world }) => {
  await page.locator('tr[data-row="trip-11"]').waitFor();
  // "Ngay" là ngay trong lúc xử lý sự kiện: lệnh báo phải được gọi trước khi dispatchEvent trả về. Đo bằng cách nhìn
  // fetch trong chính lượt đó, không đếm báo cáo trong một cửa sổ giờ (nhịp hỏi 2 giây có thể rơi vào, máy chậm thì lỡ).
  const sent = await page.evaluate(() => {
    const real = window.fetch;
    let presence = false;
    window.fetch = (url, init) => {
      if (String(url) === '/api/v7/presence' && init?.method === 'POST') presence = true;
      return real(url, init);
    };
    try { document.dispatchEvent(new Event('visibilitychange')); } finally { window.fetch = real; }
    return presence;
  });
  assert.ok(sent, 'không gửi báo vị trí khi tab hiện lại');
  await reportWhere(page, world, report => report?.month === '2026-09');   // lệnh vừa gửi về tới máy chủ, đúng tháng đang xem
}));

// MOT-DUONG-01: cả trình duyệt một luồng SSE do một tab giữ. Luồng đó hỏng (máy chủ giả không có SSE) thì tab không giữ luồng
// cũng hỏi định kỳ (2 giây), không đứng chờ gói từ tab kia rồi chỉ còn nhịp 10 giây. Đếm 3 lần báo của tab đó: hỏi định kỳ thì
// xong trong vài giây; chỉ có nhịp 10 giây thì phải hơn 20 giây.
test('luồng chung hỏng thì tab không giữ luồng cũng hỏi định kỳ', async () => withPage(async ({ page }) => {
  await page.locator('.presence-avatar').first().waitFor();
  const second = await page.context().newPage();
  await second.goto(page.url());
  await second.waitForSelector('.book-head');
  const reported = () => second.waitForResponse(response => new URL(response.url()).pathname === '/api/v7/presence'
    && response.request().method() === 'POST', { timeout: 12000 });
  await reported();
  const started = Date.now();
  for (let count = 0; count < 3; count += 1) await reported();
  assert.ok(Date.now() - started < 9000, `tab thứ hai chỉ báo theo nhịp 10 giây (${Date.now() - started} ms cho 3 lần)`);
}, world => { world.people = [lan]; }));
