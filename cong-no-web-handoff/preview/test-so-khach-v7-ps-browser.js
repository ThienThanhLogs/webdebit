/* Trình duyệt (Playwright) cho tách phụ phí theo bảng PS (specs/v7-phu-phi-tu-ps.md, PR-2). Máy chủ giả, số giả, không chạm DB. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, withPage, posts, reload, settled } = require('./so-khach-v7-browser-world');

const sha = 'b'.repeat(64);
const item = (fields) => ({ key: `${fields.container}|${fields.date}`, source_row: 3, bill_month: '09/2026', ps_source: 'PS T9',
  ps_total: null, web_total: null, before: [], after: [], message: '', ...fields });
// Sổ bật ba cột riêng Neo, Điện, Ghép. Chuyến web 11 và dòng sổ gốc 22 tách được; năm dòng cần trả lời.
function setup(world) {
  world.feeColumns = [1, 2, 3];
  world.todayMonth = '2026-09-01';   // Sổ giả ở tháng 9/2026: để đó là tháng hiện tại cho hiện đủ cột phí trống (SO-GON-07, BO-KHOA-THANG-01).
  world.trips[0].fee_lines = [{ id: 601, fee_type_id: 9, amount_vnd: '2000000', note: null }];
  Object.assign(world.trips[0], { other_fee_vnd: '2000000', amount_vnd: '52000000' });
  world.psFees = { snapshot_sha256: sha, ready_count: 2, review_count: 4,
    ready: [
      item({ container: 'DEMU1234567', date: '2026-09-15', target_kind: 'trip', target_id: 11, month: '2026-09', status: 'READY',
        before: [{ id: 601, fee_type_id: 9, amount_vnd: '2000000', note: null }],
        after: [{ fee_type_id: 1, amount_vnd: '1500000', note: null }, { fee_type_id: 2, amount_vnd: '500000', note: null }] }),
      item({ container: 'OLDU0000002', date: '2026-09-03', target_kind: 'legacy', target_id: 22, month: '2026-09', status: 'READY',
        before: [{ id: 501, fee_type_id: 9, amount_vnd: '3000000', note: null }], after: [{ fee_type_id: 3, amount_vnd: '3000000', note: null }] })],
    review: [
      item({ container: 'DEMU1234567', date: '2026-09-15', target_kind: 'trip', target_id: 11, month: '2026-09', status: 'NEED_HEALTH', keepable: true, source_fingerprint: 'e'.repeat(64), message: 'PS đánh dấu Health cert — nhập giá tay' }),
      item({ container: 'OLDU0000001', date: '2026-09-02', target_kind: 'legacy', target_id: 21, month: '2026-09', status: 'PS_BAD_AMOUNT', keepable: true,
        source_fingerprint: 'c'.repeat(64), ps_field: 'Khác', ps_value: '315789.5', ps_source: 'CHI PHI PS THANG 9 · dòng 73', message: 'PS ghi Khác = 315789.5, không phải số đồng nguyên nên máy không đọc' }),
      item({ container: 'DEMU1234567', date: '2026-09-15', target_kind: 'trip', target_id: 11, month: '2026-09', status: 'PS_BAD_AMOUNT', keepable: true,
        source_fingerprint: 'd'.repeat(64), ps_field: 'Khác', ps_value: '315789.5', ps_source: 'CHI PHI PS THANG 9 · dòng 73', message: 'PS ghi Khác = 315789.5, không phải số đồng nguyên nên máy không đọc' }),
      item({ container: 'DEMU0900009', date: '2026-09-25', target_kind: '', target_id: '', month: '', status: 'PS_SOURCE_ERROR', message: 'Bộ lập bill báo lỗi: PS trùng dòng' })] };
}
const ownCells = async (page, row) => page.locator(`[data-row="${row}"] td.fee.own`).allInnerTexts();

test('tách PS: nút đúng số, khung xác nhận "Tổng tiền không đổi", tách xong ô cột riêng có số và Thành tiền giữ nguyên', async () => withPage(async ({ page, world, shot }) => {
  await page.waitForSelector('.ps-approve');
  assert.equal(await page.locator('.ps-approve').innerText(), 'Tách 2 phụ phí theo bảng PS');
  assert.equal(await page.locator('[data-row="trip-11"]').evaluate(row => row.classList.contains('ps-ready')), true);
  assert.match(await page.locator('[data-row="trip-11"]').innerText(), /52\.000\.000/);
  await shot('ps-co-chuyen-tach-duoc');

  await page.click('.ps-approve');
  const panel = page.locator('.ps-panel.confirm');
  const text = await panel.innerText();
  assert.match(text, /Tách phụ phí theo bảng PS cho 2 chuyến tháng 9\/2026\?/);
  assert.match(text, /DEMU1234567 · 15\/09\/2026 · Phụ phí ban đầu 2\.000\.000\s*→\s*Neo 1\.500\.000 \+ Điện 500\.000/);
  assert.match(text, /OLDU0000002 · 03\/09\/2026 · Phụ phí ban đầu 3\.000\.000\s*→\s*Ghép 3\.000\.000/);
  assert.match(text, /Tổng tiền không đổi: phụ phí 2 chuyến vẫn là 5\.000\.000 đ, tổng còn nợ giữ nguyên\./);
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'ps-write primary', 'con trỏ ở nút Tách');
  assert.deepEqual(await ownCells(page, 'trip-11'), ['1.500.000', '500.000', ''], 'ô hiện kết quả dự kiến');
  assert.equal(await page.locator('.ps-approve').count(), 0);
  await settled(page);
  assert.equal(world.requests.length, 0, 'mở khung chưa gửi lệnh');
  await shot('ps-khung-xac-nhan');
  await page.click('.ps-cancel');
  assert.equal(await panel.count(), 0);
  assert.deepEqual(await ownCells(page, 'trip-11'), ['', '', ''], 'Thôi thì ô về như cũ');

  await page.click('.ps-approve');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => /Đã tách phụ phí 2 chuyến theo bảng PS\. Tổng tiền không đổi/.test(document.querySelector('.live-notice')?.textContent ?? ''));
  const [[path, body]] = posts(world);
  assert.equal(path, '/api/v7/ps/fees');
  assert.deepEqual(Object.keys(body).sort(), ['customer_id', 'expected_version', 'idempotency_key', 'snapshot_sha256']);
  assert.deepEqual([body.customer_id, body.expected_version, body.snapshot_sha256], [1, 1, sha]);
  assert.deepEqual(await ownCells(page, 'trip-11'), ['1.500.000', '500.000', '']);
  assert.deepEqual(await ownCells(page, 'legacy-22'), ['', '', '3.000.000']);
  assert.match(await page.locator('[data-row="trip-11"]').innerText(), /52\.000\.000/, 'Thành tiền không đổi');
  assert.equal(await page.locator('[data-row="trip-11"]').evaluate(row => row.classList.contains('ps-done')), true);
  assert.equal(await page.locator('.ps-approve').count(), 0);
  await shot('ps-da-tach');
}, setup));

test('phụ phí phát sinh trong ô Khác: dấu góc, rê chuột có câu ngắn, bấm mở hộp, cùng khoản trả lời một lần, Đến cont, không đổi tiền', async () => withPage(async ({ page, world, shot }) => {
  await page.locator('.todo-filter').waitFor();
  const strip = page.locator('.ps-strip');
  // Câu gắn với chuyến: đếm ở nút Cần xử lý, dải chỉ hiện khi lọc. Dòng không gắn chuyến không có ở đâu trong bảng nên vẫn là một dòng ở thanh việc.
  assert.equal(await strip.isVisible(), false);
  assert.match(await page.locator('.ps-loose').innerText(), /^1 dòng phụ phí phát sinh không gắn chuyến\s*Xem$/);
  assert.equal(await page.locator('.ps-review').count(), 0, 'không có khung lớn giữa đầu sổ và bảng chuyến');
  assert.equal(await page.locator('tr.ps-ask-row').count(), 0, 'không chen hàng nào vào bảng chuyến');
  // PS-O-KHAC-01 (sửa đổi 17/12/2026): ô mang dấu góc, chữ trong ô vẫn là số sổ đang tính; cột và dòng không phình theo câu hỏi.
  const cell = key => page.locator(`[data-row="${key}"] td.fee-other`);
  const mark = key => cell(key).locator('.ps-mark');
  assert.equal(await cell('trip-11').innerText(), '2.000.000');
  assert.equal(await cell('legacy-21').innerText(), '—');
  const size = key => cell(key).evaluate(td => [td.offsetWidth, td.closest('tr').offsetHeight]);
  assert.deepEqual(await size('trip-11'), await size('legacy-22'), 'ô có dấu rộng và cao như ô không có');
  // Rê chuột: câu ngắn, không mời "+ thêm". Ô PS ghi =631579/2 (Sheet hiện tròn 315.790): hộp chỉ đúng tab, dòng và cả hai số.
  await mark('legacy-21').hover();
  assert.equal(await page.locator('#tip').innerText(), 'Bảng chi phí ghi số lẻ 315.789,5\nBấm để trả lời');
  assert.equal(await cell('legacy-21').innerText(), '—');
  await mark('trip-11').hover();
  assert.match(await page.locator('#tip').innerText(), /^2 câu: có Health cert, bảng ghi số lẻ/);
  await shot('ps-dau-goc-re-chuot');

  // Bấm ô chỉ mở hộp, không mở khung chi tiết phụ phí của ô.
  await mark('trip-11').click();
  const pop = page.locator('.ps-pop');
  assert.equal(await page.locator('.fee-other.open').count(), 0, 'khung chi tiết phụ phí không mở');
  const items = await pop.locator('.ps-pop-item').allInnerTexts();
  assert.equal(items.length, 2);
  assert.match(items[0], /Có Health cert, chưa có giá\s*DEMU1234567 · 15\/09\/2026\s*Bảng chi phí đánh dấu chuyến này có Health cert nhưng không ghi giá\.\s*Không tính\s*Nhập giá…/);
  assert.match(items[1], /Bảng chi phí ghi số lẻ[\s\S]*Phí khác ở CHI PHI PS THANG 9 · dòng 73 là 315\.789,5 đ \(trên Sheet hiện tròn 315\.790\), không phải số đồng nguyên nên máy không đọc được\.\s*Trả lời luôn cho 1 cont cùng khoản\s*OLDU0000001\s*Không tính 2 cont\s*Tính khách…/);
  await settled(page);
  assert.equal(world.requests.length, 0, 'mở hộp không gửi lệnh nào');
  await shot('ps-hop-nho');
  await page.keyboard.press('Escape');
  assert.equal(await pop.count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'ps-mark', 'Esc đưa con trỏ về ô');

  // Đến cont: lần lượt từng chuyến, mở hộp. Con trỏ vào chính hộp, không vào nút nào (SO-DOI-SOAT-01): Enter hay phím cách thừa không trả lời hộ, Tab tới nút đầu.
  await page.locator('.todo-filter').click();   // SO-KHACH-MOT-TO-01 (6): dải "Đến cont tiếp" đi cùng nút Cần xử lý
  assert.match(await strip.innerText(), /^2 cont có phụ phí cần xem\s*Đến cont tiếp$/);
  await page.click('.ps-next');
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'ps-pop');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  assert.equal(await pop.count(), 1, 'Enter, phím cách không bấm nút nào');
  assert.equal(world.requests.length, 0);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Không tính');
  await page.click('.ps-next');
  assert.equal(await page.locator('[data-row="legacy-21"]').evaluate(row => row.classList.contains('ps-flash')), true);
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'ps-pop');
  await page.locator('.trip-count').click();
  assert.equal(await pop.count(), 0, 'bấm ra ngoài thì đóng');

  const total = await page.locator('.book-head .head-item.total strong').textContent();
  await mark('legacy-21').click();
  await pop.locator('.ps-keep').click();
  await page.waitForFunction(() => /Đã ghi câu trả lời cho 2 cont/.test(document.querySelector('.live-notice')?.textContent ?? ''));
  const keeps = posts(world).filter(([path]) => path === '/api/v7/sheet/tasks/keep').map(([, body]) => body);
  assert.deepEqual(keeps.map(body => [body.task_kind, body.target_kind, body.target_id, body.source_fingerprint]),
    [['ps', 'legacy', 21, 'c'.repeat(64)], ['ps', 'trip', 11, 'd'.repeat(64)]]);
  assert.equal(keeps[1].expected_version, keeps[0].expected_version + 1, 'lệnh sau dùng version mới');
  assert.equal(await pop.count(), 0, 'trả lời xong thì hộp đóng');
  assert.equal(await mark('legacy-21').count(), 0, 'đã trả lời: dấu mất');
  assert.match(await mark('trip-11').getAttribute('aria-label'), /có Health cert, chưa có giá/, 'chuyến còn câu Health cert');
  assert.equal(await page.locator('.ps-list-open').count(), 0, 'còn một cont thì không cần danh sách');
  assert.equal(await page.locator('.book-head .head-item.total strong').textContent(), total, 'số nợ không đổi');
}, setup));

test('Bấm câu đếm mở danh sách: mọi câu trong một bảng, trả lời từng dòng tại chỗ, danh sách còn mở tới câu cuối', async () => withPage(async ({ page, world, shot }) => {
  await page.locator('.todo-filter').click();   // SO-KHACH-MOT-TO-01 (6): dải "Đến cont tiếp" đi cùng nút Cần xử lý
  await page.click('.ps-list-open');
  const list = page.locator('.ps-asks');
  const rows = list.locator('tbody tr');
  assert.match(await list.locator('h3').innerText(), /Phụ phí cần xem · T9\/2026/);
  assert.deepEqual((await rows.allInnerTexts()).map(row => row.replace(/\s+/g, ' ').trim()), [
    'DEMU1234567 15/09/2026 Có Health cert Bảng không ghi giá — Không tính Nhập giá…',
    'DEMU1234567 15/09/2026 Bảng ghi số lẻ CHI PHI PS THANG 9 · dòng 73 315.789,5 Không tính Tính khách…',
    'OLDU0000001 02/09/2026 Bảng ghi số lẻ CHI PHI PS THANG 9 · dòng 73 315.789,5 Không tính Tính khách…']);
  const box = await list.boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= page.viewportSize().height && box.x + box.width <= page.viewportSize().width, `danh sách nằm trọn trong màn ${JSON.stringify(box)}`);
  await shot('ps-danh-sach');
  // Kiểm thử 18/12/2026 (SK-4): danh sách đang mở mà co cửa sổ còn cỡ điện thoại thì mỗi câu là một thẻ đủ hai nút, không câu nào bị ép.
  const wide = page.viewportSize();
  for (const width of [390, 360]) {
    const before = await list.elementHandle();
    await page.setViewportSize({ width, height: 844 });
    // Đổi cỡ xong 150 ms thì sổ vẽ lại, danh sách được thay bằng nút mới trong cùng một nhịp (so-khach-v7-ui.js, trình nghe resize).
    // Chờ lần vẽ đó rồi mới đo. Tìm và đo trong một lần page.evaluate: locator.evaluate tìm trước, đo sau, sổ vẽ lại ở giữa thì
    // đo phải danh sách vừa bị gỡ và mọi số đều 0 (đỏ chập chờn 18/12/2026).
    await page.waitForFunction(([w, node]) => innerWidth === w && !node.isConnected, [width, before]);
    const seen = await page.evaluate(() => {
      const node = document.querySelector('.ps-asks');
      const box = el => { const r = el.getBoundingClientRect(); return { x: r.x, width: r.width, height: r.height }; };
      return { panel: box(node), rows: [...node.querySelectorAll('tbody tr')].map(row => ({ ask: box(row.querySelectorAll('td')[1]),
        buttons: [...row.querySelectorAll('.ps-list-actions button')].map(button => ({ text: button.textContent, ...box(button), cut: button.scrollWidth > button.clientWidth })) })) };
    });
    const { panel } = seen;
    assert.ok(panel.x >= 0 && panel.x + panel.width <= width, `${width}px danh sách trong màn ${JSON.stringify(panel)}`);
    assert.equal(seen.rows.length, 3);
    for (const row of seen.rows) {
      assert.ok(row.ask.width >= panel.width - 40, `${width}px câu hỏi rộng ${row.ask.width}`);
      for (const box of row.buttons) {
        assert.ok(box.x >= panel.x && box.x + box.width <= panel.x + panel.width && box.height >= 40, `${width}px nút ${box.text} ${JSON.stringify(box)}`);
        assert.equal(box.cut, false, `${width}px nút ${box.text} cắt chữ`);
      }
    }
  }
  await shot('ps-danh-sach-hep');
  await page.setViewportSize(wide);
  // Mỗi dòng chỉ trả lời đúng câu của nó; con trỏ sang dòng kế chứ không vào nút, để Enter thừa không trả lời luôn câu sau.
  await rows.nth(1).locator('.ps-keep').click();
  await page.waitForFunction(() => document.querySelectorAll('.ps-asks tbody tr').length === 2);
  assert.deepEqual(posts(world).map(([path, body]) => [path, body.target_kind, body.target_id, body.source_fingerprint]), [['/api/v7/sheet/tasks/keep', 'trip', 11, 'd'.repeat(64)]]);
  assert.deepEqual(await page.evaluate(() => [document.activeElement.tagName, document.activeElement.querySelector('.ps-cont')?.textContent]), ['TR', 'OLDU0000001']);
  // "Tính khách…" từ danh sách mở Chi tiết phụ phí của đúng chuyến.
  await rows.nth(1).locator('.ps-fee-open').click();
  await page.waitForSelector('[data-row="legacy-21"] .fee-other.open');
  assert.equal(await list.count(), 0);
  await page.keyboard.press('Escape');
  await page.click('.ps-list-open');
  await page.keyboard.press('Escape');
  assert.equal(await list.count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'ps-list-open', 'Esc đưa con trỏ về nút mở danh sách');
  await page.click('.ps-list-open');
  await rows.nth(0).locator('.ps-keep').click();
  await page.waitForFunction(() => document.querySelectorAll('.ps-asks tbody tr').length === 1);
  await rows.nth(0).locator('.ps-keep').click();
  await page.waitForFunction(() => !document.querySelector('.ps-asks') && !document.querySelector('.ps-mark'));
}, setup));

// Bộ quét bố cục 23/12/2026: đang lọc ở cửa sổ hẹp, câu "n cont có phụ phí cần xem" từng đẩy tới ba nút hình ra ngoài thanh, không bấm được.
test('đang lọc: thiếu chỗ thì câu phụ phí rút ngắn, nút hình nào cũng còn nguyên trên thanh; chọn ô Thành tiền thì công thức lấy chỗ của câu đó', async () => withPage(async ({ page }) => {
  for (const width of [761, 800, 1180, 1265]) {
    await page.setViewportSize({ width, height: 700 });
    await reload(page);
    await page.locator('.todo-filter').click();
    await page.locator('.ps-next').waitFor();
    assert.deepEqual(await page.evaluate(() => {
      const shown = selector => [...document.querySelectorAll(selector)].filter(el => el.offsetWidth).map(el => el.getBoundingClientRect());
      const [bar] = shown('.trip-toolbar'), tools = shown('.trip-tools button'), [next] = shown('.ps-next');
      return { enough: tools.length >= 5, cut: tools.filter(tool => tool.right > bar.right + 1).length, over: next.right > Math.min(...tools.map(tool => tool.left)) + 1 };
    }), { enough: true, cut: 0, over: false }, `${width}px`);
  }
  await page.locator('td.trip-amount.calc:visible').first().click();
  assert.deepEqual([await page.locator('.calc-bar.is-on').count(), await page.locator('.ps-next').isVisible()], [1, false]);
  await page.locator('.trip-count').click();
  assert.deepEqual([await page.locator('.calc-bar.is-on').count(), await page.locator('.ps-next').isVisible()], [0, true]);
}, setup));

// CI ubuntu 3/12/2026: font Linux làm hộp mở lên trên và che nút "Đến cont tiếp" (cột Khác lùi trái khi cột Thành tiền chừa chỗ cho ⋯).
// Đẩy bảng chuyến xuống từng nấc để ô nằm ở các độ cao khác nhau: hộp không bao giờ đè lên dải, không tràn khỏi màn.
test('hộp phụ phí phát sinh không che dải "Đến cont tiếp", không tràn khỏi màn; thiếu chỗ thì cuộn bên trong', async () => withPage(async ({ page }) => {
  await page.locator('.todo-filter').click();   // SO-KHACH-MOT-TO-01 (6): dải "Đến cont tiếp" đi cùng nút Cần xử lý
  await page.waitForSelector('.ps-next');
  for (const push of [0, 40, 80, 120]) {
    await page.addStyleTag({ content: `.trip-card{margin-top:${push}px!important}` });
    await page.locator('[data-row="trip-11"] td.fee-other .ps-mark').click();
    const box = await page.evaluate(() => {
      const pop = document.querySelector('.ps-pop').getBoundingClientRect();
      const strip = document.querySelector('.ps-strip').getBoundingClientRect();
      return { pop: [pop.top, pop.bottom], strip: [strip.top, strip.bottom], height: innerHeight };
    });
    assert.ok(box.pop[0] >= box.strip[1] || box.pop[1] <= box.strip[0], `hộp không đè dải (đẩy ${push}px): ${JSON.stringify(box)}`);
    assert.ok(box.pop[0] >= 0 && box.pop[1] <= box.height, `hộp nằm trọn trong màn (đẩy ${push}px): ${JSON.stringify(box)}`);
    await page.click('.ps-next', { timeout: 3000 });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.ps-pop').count(), 0);
  }
}, setup));

test('phụ phí phát sinh: bỏ tick cùng khoản thì chỉ trả lời chuyến đang mở; "Nhập giá…" mở thẳng chi tiết phụ phí', async () => withPage(async ({ page, world }) => {
  const mark = key => page.locator(`[data-row="${key}"] td.fee-other .ps-mark`);
  await mark('legacy-21').click();
  await page.locator('.ps-pop .ps-group-pick').uncheck();
  assert.equal((await page.locator('.ps-pop .ps-keep').innerText()).trim(), 'Không tính', 'nút đổi theo tick, không còn "2 cont"');
  await page.locator('.ps-pop .ps-keep').click();
  await page.waitForFunction(() => /Đã ghi câu trả lời cho 1 cont/.test(document.querySelector('.live-notice')?.textContent ?? ''));
  await settled(page);
  assert.deepEqual(posts(world).filter(([path]) => path === '/api/v7/sheet/tasks/keep').map(([, body]) => [body.target_kind, body.target_id]), [['legacy', 21]]);
  await mark('trip-11').click();
  await page.locator('.ps-pop .ps-fee-open').first().click();
  assert.equal(await page.locator('.ps-pop').count(), 0);
  await page.waitForFunction(() => document.querySelector('.fee-other.open[data-fee-target]'));
}, setup));

// Màn 1280 chỉ thấy khoảng 560px: dòng nằm giữa thì trên và dưới đều thiếu chỗ, hộp sang trái ô để không mất hàng nút.
test('hộp phụ phí phát sinh ở dòng giữa màn thấp: mở sang trái ô, thấy đủ hai nút, không phải cuộn', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.addStyleTag({ content: 'body{padding-bottom:900px}' });   // sổ giả ngắn: thêm chỗ để cuộn được dòng lên giữa màn
  const mark = page.locator('[data-row="legacy-21"] td.fee-other .ps-mark');
  await mark.evaluate(node => scrollBy(0, node.getBoundingClientRect().top - 262));
  await mark.click();
  const box = await page.evaluate(() => {
    const rect = selector => { const { left, right, top, bottom } = document.querySelector(selector).getBoundingClientRect(); return { left, right, top, bottom }; };
    const body = document.querySelector('.ps-pop-body');
    return { pop: rect('.ps-pop'), mark: rect('.ps-mark[aria-expanded="true"]'), actions: rect('.ps-pop-actions'), side: document.querySelector('.ps-pop').dataset.side, scroll: body.scrollHeight - body.clientHeight };
  });
  assert.equal(box.side, 'left', JSON.stringify(box));
  assert.ok(box.pop.right <= box.mark.left, 'hộp không che ô đang hỏi');
  assert.ok(box.pop.top >= 0 && box.actions.bottom <= 560 && box.scroll <= 0, `hai nút nằm trong màn ${JSON.stringify(box)}`);
}, setup));

test('phụ phí phát sinh ở tháng khác: viên tháng có chấm; đang lọc thì Đến cont mở đúng tháng và vẫn lọc, hộp có số bảng chi phí và Thành tiền trước, sau', async () => withPage(async ({ page }) => {
  await page.locator('.todo-filter').waitFor();
  assert.equal(await page.locator('.ps-mark').count(), 0, 'tháng đang xem không có dấu');
  const chip = page.locator('.month-chip[data-month="2026-09"]');
  assert.deepEqual([await chip.locator('.chip-work').isVisible(), await chip.getAttribute('title')], [true, '1 chuyến thiếu giá, 1 chuyến có phí cần xem']);
  await page.locator('.todo-filter').click();
  assert.equal(await page.locator('.ps-next').innerText(), 'Đến cont');
  await page.click('.ps-next');
  await page.waitForSelector('[data-row="trip-11"] .ps-mark');
  assert.deepEqual([await page.locator('.todo-filter').getAttribute('aria-pressed'), await page.locator('.ps-next').isVisible()], ['true', true], 'sang tháng khác vẫn đang lọc');
  // Khoản chưa tính khách không mang dấu cộng: "+" dễ đọc là đã nằm trong Thành tiền (SO-GON-08).
  assert.equal(await page.locator('[data-row="trip-11"] .ps-mark').getAttribute('data-tip'), 'Chưa tính khách 315.789 đ\nBấm để trả lời');
  assert.match(await page.locator('.ps-pop').innerText(),
    /Phụ phí chưa tính khách\s*ABCU1000099 · 15\/09\/2026\s*Bảng chi phí ghi\s*315\.789 đ\s*Thành tiền nếu tính\s*50\.000\.000 →[\s\S]*50\.315\.789\s*Không tính\s*Tính khách…/);
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'ps-pop');
  // Số của bảng chi phí hiện thẳng trong ô, nhạt hơn số đã tính; chưa vào Thành tiền và dòng Cộng.
  const cell = page.locator('[data-row="trip-11"] td.fee-other');
  assert.equal(await cell.innerText(), '315.789');
  assert.equal(await cell.locator('.ps-suggest').evaluate(node => getComputedStyle(node).color !== getComputedStyle(node.parentElement).color), true);
  assert.match(await page.locator('[data-row="trip-11"]').innerText(), /50\.000\.000/);
  assert.doesNotMatch(await page.locator('.ledger tr.subtotal').first().innerText(), /315\.789/);
}, world => {
  world.month = clock.slice(0, 7);   // tháng hiện tại có một chuyến thiếu giá; chuyến có câu hỏi ở tháng 9
  world.trips.push({ ...world.trips[0], id: 12, month: `${world.month}-01`, container: 'DEMU1000012', event_date: `${world.month}-02`, unit_price_vnd: null, amount_vnd: null, is_missing_price: true, fee_lines: [] });
  world.psFees = { snapshot_sha256: sha, ready_count: 0, review_count: 1, ready: [], review: [
    item({ container: 'ABCU1000099', date: '2026-09-15', target_kind: 'trip', target_id: 11, month: '2026-09', status: 'WEB_NO_FEE', keepable: true,
      ps_total: '315789', source_fingerprint: 'f'.repeat(64), message: 'PS ghi 315.789 đ phụ phí, sổ khách chưa thu' })] };
}));

test('bảng PS đổi sau khi mở sổ: không tách chuyến nào, Tải lại sổ', async () => withPage(async ({ page, world }) => {
  await page.click('.ps-approve');
  await page.click('.ps-write');
  const panel = page.locator('.ps-panel.err');
  await panel.waitFor();
  assert.match(await panel.innerText(), /Chưa tách chuyến nào\. Bảng PS đã đổi sau khi mở sổ\. Tải lại rồi tách\./);
  assert.deepEqual(await ownCells(page, 'trip-11'), ['', '', '']);
  const reads = world.reads;
  await panel.locator('.ps-reload').click();
  await page.waitForFunction(() => !document.querySelector('.ps-panel.err'));
  assert.ok(world.reads > reads);
}, world => { setup(world); world.psStale = true; }));

test('chưa đọc được bảng PS: sổ vẫn dùng, nút tách ẩn', async () => withPage(async ({ page }) => {
  await page.waitForSelector('.ps-unavailable');
  assert.match(await page.locator('.price-strip').innerText(), /Chưa đọc được bảng PS; nút tách phụ phí tạm ẩn/);
  assert.equal(await page.locator('.ps-approve').count(), 0);
}, world => { world.psFees = { unavailable: true, ready: [], review: [], ready_count: 0, review_count: 0 }; }));

test('AUDIT-UX-1217: điện thoại bấm Xem thì mở lần lượt khung chi tiết các cont cần xem, có dòng số tiền cần xem; đóng thì thôi', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  await page.locator('.todo-filter').click();   // SO-KHACH-MOT-TO-01 (6): dải "Đến cont tiếp" đi cùng nút Cần xử lý
  await page.locator('.ps-next').waitFor();
  assert.equal(await page.locator('.ps-next').evaluate(button => button.getBoundingClientRect().right <= innerWidth), true);
  await page.click('.ps-next');
  await page.locator('.ph-sheet:not([hidden])').waitFor();
  const title = await page.locator('#ph-title').textContent();
  assert.equal(await page.locator('.ph-at').textContent(), 'Cần xem 1/2');
  assert.equal(await page.locator('.ph-ask').isVisible(), true);
  await page.locator('.ph-sheet [data-ph="next"]').click();
  assert.equal(await page.locator('.ph-at').textContent(), 'Cần xem 2/2');
  assert.notEqual(await page.locator('#ph-title').textContent(), title);
  assert.equal(await page.locator('.ph-sheet [data-ph="next"]').isDisabled(), true);
  await page.keyboard.press('Escape');
  // Bấm một hàng sau đó thì lại là thứ tự của bảng, không còn là danh sách cần xem.
  await page.locator('.trip-card tr.ph-row').first().click();
  assert.match(await page.locator('.ph-at').textContent(), /^Chuyến 1\//);
  assert.equal(await page.locator('.ps-pop').count(), 0);
  await settled(page);
  assert.equal(posts(world).length, 0);
}, setup));

test('AUDIT-UX-1217: điện thoại, cont cần xem nằm ở hai tháng: bấm tới, lùi vẫn trong khung, sổ theo đúng tháng của cont', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  await page.locator('.todo-filter').click();   // SO-KHACH-MOT-TO-01 (6): dải "Đến cont tiếp" đi cùng nút Cần xử lý
  await page.locator('.ps-next').click();
  const seen = () => page.evaluate(() => [document.querySelector('.ph-at').textContent, document.querySelector('#ph-title').textContent,
    document.querySelector('.month-chip.on').dataset.month, document.querySelector('.ph-sheet').hidden]);
  const [first, second] = [['Cần xem 1/2', 'DEMU1234567', '2026-09', false], ['Cần xem 2/2', 'DEMU1000012', '2026-08', false]];
  assert.deepEqual(await seen(), first);
  await page.locator('.ph-sheet [data-ph="next"]').click();
  assert.deepEqual(await seen(), second);
  await page.locator('.ph-sheet [data-ph="prev"]').click();
  assert.deepEqual(await seen(), first);
}, world => {
  setup(world);
  world.trips.push({ ...world.trips[0], id: 12, month: '2026-08-01', container: 'DEMU1000012', event_date: '2026-08-15', fee_lines: [] });
  const ask = (container, id, month, print) => item({ container, date: `${month}-15`, target_kind: 'trip', target_id: id, month, status: 'NEED_HEALTH',
    keepable: true, source_fingerprint: print.repeat(64), message: 'PS đánh dấu Health cert — nhập giá tay' });
  world.psFees = { ...world.psFees, ready: [], ready_count: 0, review_count: 2, review: [ask('DEMU1234567', 11, '2026-09', 'e'), ask('DEMU1000012', 12, '2026-08', 'd')] };
}));

test('phí chờ duyệt tách theo cột, không cộng vào tiền đã thu', async () => withPage(async ({ page }) => {
  const row = page.locator('[data-row="trip-11"]');
  await row.locator('.ps-mark').first().waitFor();
  assert.equal(await row.locator('td[data-fee-type="1"] .ps-suggest').innerText(), '1.500.000');
  assert.equal(await row.locator('td[data-fee-type="2"] .ps-suggest').innerText(), '450.000');
  assert.equal(await row.locator('.fee-other .ps-mark').count(), 0);
  await row.locator('td[data-fee-type="2"] .ps-mark').click();
  assert.match(await page.locator('.ps-pop').innerText(), /Neo\s*1\.500\.000 đ\s*Điện\s*450\.000 đ/);
  assert.doesNotMatch(await page.locator('.ledger tr.subtotal').first().innerText(), /1\.950\.000/);
}, world => {
  world.feeColumns = [1];   // Điện chưa có trong cấu hình sổ.
  world.psFees = { snapshot_sha256: sha, ready_count: 0, review_count: 1, ready: [], review: [
    item({ container: 'ABCU1000099', date: '2026-09-15', target_kind: 'trip', target_id: 11, month: '2026-09', status: 'WEB_NO_FEE', keepable: true,
      pending_fees: [{ name: 'Neo', fee_type_id: 1, amount: '1500000' }, { name: 'Điện', fee_type_id: 2, amount: '450000' }],
      ps_total: '1950000', source_fingerprint: 'f'.repeat(64), message: 'PS ghi 1.950.000 đ phụ phí, sổ khách chưa thu' })] };
}));

test('xem nguồn ngoài bảng tổng ở đúng chuyến, không ghi sổ', async () => withPage(async ({ page, world }) => {
  await page.route('**/api/v7/ps/audit?*', route => route.fulfill({ json: { tab: 'Tab thử', rows: [
    { num: 9, customer: 1, target: 11, kind: 'trip', container: 'DEMU1234567', parts: [{ name: 'Rệp', col: 'Z', amount: '123000' }] }] } }));
  await page.goto(new URL('/so-khach-v7-live.html?customer=1&month=2026-09&chuyen=11&psSource=2026-09%2F9', page.url()).href);
  assert.match(await page.locator('.ps-origin-note').innerText({ timeout: 8000 }), /Z9 Rệp 123\.000/);
  assert.deepEqual(posts(world), []);
}));

test('đối chiếu Neo riêng, giữ giảm trừ và số trên sổ', async () => withPage(async ({ page, world }) => {
  const row = page.locator('[data-row="trip-11"]');
  const cell = row.locator('td[data-fee-type="1"]');
  await cell.locator('.ps-mark').click({ timeout: 8000 });
  assert.match(await cell.innerText(), /1\.000\.000/);
  assert.match(await row.innerText(), /50\.700\.000/);
  const text = await page.locator('.ps-pop').innerText();
  assert.match(text, /Neo · Sheet\s*1\.500\.000 đ/);
  assert.match(text, /Sổ thấp hơn\s*500\.000 đ/);
  assert.match(text, /Giảm trừ riêng\s*−300\.000 đ/);
  assert.equal(await row.locator('.fee-other .ps-mark').count(), 0);
  assert.equal(posts(world).length, 0);
}, world => {
  world.feeColumns = [1];
  world.trips[0].fee_lines = [{ id: 600, fee_type_id: 1, amount_vnd: '1000000', note: null },
    { id: 601, fee_type_id: 8, amount_vnd: '-300000', note: 'giữ' }];
  Object.assign(world.trips[0], { other_fee_vnd: '700000', amount_vnd: '50700000' });
  world.psFees = { snapshot_sha256: sha, ready_count: 0, review_count: 1, ready: [], review: [
    item({ container: 'DEMU1234567', date: '2026-09-15', target_kind: 'trip', target_id: 11, month: '2026-09',
      status: 'TOTAL_DIFF', keepable: true, ps_total: '1500000', web_total: '1000000', discount_vnd: '-300000',
      comparison: [{ name: 'Neo', fee_type_id: 1, sheet: '1500000', web: '1000000', delta: '500000' }],
      source_fingerprint: 'd'.repeat(64), message: 'Lệch Neo' })] };
}));

test('nguồn bổ sung hiện ngay theo cột và không ghi sổ', async () => withPage(async ({ page, world }) => {
  const row = page.locator('[data-row="trip-11"]');
  await row.locator('.ps-hint.verify').click({timeout:5000});
  assert.match(await page.locator('.ps-hint-detail').innerText(), /Cần xác minh.*RỆP/);
  await page.keyboard.press('Escape');
  assert.match(await row.locator('td[data-fee-type="1"] .ps-hint').innerText(), /123.000/);
  assert.equal(posts(world).length, 0);
}, world => {
  setup(world);
  world.psFees.hints = [1, null].map(id => ({target_kind:'trip', target_id:11, month:'2026-09', verify:!id,
    source:'T9 · Z11', container:'TEST', reasons:[], pending_fees:[{fee_type_id:id,name:id?'Neo':'RỆP',amount:'123000'}]}));
}));

for (const decision of ['bill','waive']) test('duyệt ô nguồn riêng sau xác minh ' + decision, async () => withPage(async ({ page }) => {
  const calls = [];
  await page.route('**/api/v7/ps/decision', route => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({json:{version:4}});
  });
  await page.locator('[data-row="trip-11"] .ps-hint').click({timeout:6000});
  const dlg = page.locator('.ps-hint-detail');
  const bill = dlg.locator('[data-choice="bill"]'), waive = dlg.locator('[data-choice="waive"]');
  assert.ok(await bill.isDisabled() && await waive.isDisabled());
  await dlg.locator('input').check();
  assert.ok(await bill.isDisabled() && await waive.isEnabled());
  if (decision === 'bill') {
    await dlg.locator('select').selectOption('1');
    page.once('dialog', d => d.accept());
    await bill.click();
  } else await waive.click();
  await dlg.waitFor({state:'detached',timeout:5000});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].decision, decision);
  assert.equal(calls[0].confirmed, true);
  assert.equal(calls[0].fee_type_id, decision === 'bill' ? 1 : null);
  assert.ok(!('amount_vnd' in calls[0]));
}, world => {
  setup(world);
  world.psFees.hints = [{target_kind:'trip', target_id:11, month:'2026-09', verify:true, source_id:'a'.repeat(64),
    source:'T9 · Z11', container:'TEST', reasons:[], pending_fees:[{fee_type_id:null,name:'RỆP',amount:'123000'}]}];
}));
