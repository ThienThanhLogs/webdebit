/* Trình duyệt (Playwright) cho phụ phí nhiều loại (PHU-PHI-01) trên sổ khách V7 bản live, theo tiêu chí frontend của
 * specs/v7-phu-phi-nhieu-loai.md. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, settled } = require('./so-khach-v7-browser-world');

const feePosts = world => world.requests.filter(item => /\/fees\/|fee-columns/.test(item.path)).map(item => [item.path, item.body]);
const own = (page, target, type) => page.locator(`td.fee.own[data-fee-target="${target}"][data-fee-type="${type}"]`);
const other = (page, target) => page.locator(`td.fee-other[data-fee-target="${target}"]`);
const strip = body => Object.fromEntries(Object.entries(body).filter(([name]) => !['idempotency_key', 'customer_id', 'expected_version'].includes(name)));

test('sổ mặc định chỉ có cột Khác; ba cột riêng vẫn vừa 1280×720, Tổng tháng có tổng từng cột', async () => withPage(async ({ page, world }) => {
  await page.locator('.fee-other').first().waitFor();
  assert.deepEqual(await page.locator('.ledger-head th.fee-h').allInnerTexts(), ['Khác']);
  assert.equal(await page.locator('td.fee.own').count(), 0);
  // Dòng sổ gốc OLDU0000002: phụ phí cũ đã tách thành một khoản → ô Khác ghi số (một dòng), "1 khoản" ở chữ rê chuột (SO-GON-05).
  assert.equal(await other(page, 'legacy:22').innerText(), '3.000.000');
  assert.equal(await other(page, 'legacy:22').getAttribute('title'), 'Phụ phí khác (1 khoản)');
  world.feeColumns = [1, 2, 3];
  world.version += 1;
  await reload(page);
  // SO-GON-07 sửa đổi 25/11/2026 (SK-G7): tháng đang mở hiện đủ cột riêng, kể cả cột trống, để gõ thẳng vào lưới.
  assert.deepEqual(await page.locator('.ledger-head th.fee-h').allInnerTexts(), ['Neo', 'Điện', 'Ghép', 'Khác']);
  assert.equal(await page.locator('td.fee.own').first().isVisible(), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.equal(await page.locator('.ledger-book.fee-over').count(), 0, 'ba cột vừa màn: tiêu đề cột vẫn dính, không cuộn trong khung');
  assert.equal(await page.locator('#thang-2026-09 .subtotal td.fee').count(), 4);
  assert.equal(await page.locator('text=sổ gốc').count(), 0);
}));

test('SK-G7: tháng mở hiện đủ cột phí, tháng khóa ẩn cột trống; nút chỉ đổi tạm, không nhớ theo trình duyệt', async () => withPage(async ({ page, world }) => {
  await page.locator('td.fee.own').first().waitFor();
  assert.deepEqual(await page.locator('.ledger-head th.fee-h').allInnerTexts(), ['Neo', 'Điện', 'Ghép', 'Khác']);
  assert.equal(await page.evaluate(() => localStorage.getItem('so-khach.cot-phi-trong')), null, 'khóa nhớ cũ bị xóa');
  await page.getByRole('button', { name: 'Ẩn 3 cột phí trống' }).click();
  await page.getByRole('button', { name: 'Hiện 3 cột phí trống' }).waitFor();
  assert.equal(await page.locator('td.fee.own').count(), 0);
  // Tải lại: về mặc định của tháng mở, không giữ lựa chọn vừa bấm.
  await reload(page);
  await page.getByRole('button', { name: 'Ẩn 3 cột phí trống' }).waitFor();
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('cot-phi')).length), 0);
  // Tháng khóa: cột trống ẩn để đọc gọn; nút mở lại được.
  world.locks = [{ month: '2026-09-01', locked: true }];
  world.version += 1;
  await reload(page);
  await page.getByRole('button', { name: 'Hiện 3 cột phí trống' }).waitFor();
  assert.deepEqual(await page.locator('.ledger-head th.fee-h').allInnerTexts(), ['Khác']);
  await page.getByRole('button', { name: 'Hiện 3 cột phí trống' }).click();
  await page.locator('td.fee.own').first().waitFor();
  assert.deepEqual(await page.locator('.ledger-head th.fee-h').allInnerTexts(), ['Neo', 'Điện', 'Ghép', 'Khác']);
}, world => { world.feeColumns = [1, 2, 3]; world.beforeOpen = page => page.addInitScript(() => { try { localStorage.setItem('so-khach.cot-phi-trong', 'an'); } catch { /* about:blank */ } }); }));

test('COT-PHU-PHI-01 + SO-GON-07: tháng mở hiện bảy cột riêng trống, cột hẹp, bảng cuộn ngang, Thành tiền ghim phải; bấm Ẩn thì gọn', async () => withPage(async ({ page }) => {
  await page.locator('td.fee.own').first().waitFor();
  assert.deepEqual(await page.locator('.ledger-head th.fee-h').evaluateAll(list => list.map(th => th.textContent)),
    ['Lưu bãi', 'Ghép', 'Điện', 'Neo', 'Health + KĐ', 'Phí hủy', 'Sửa bill', 'Khác']);
  assert.equal(await page.locator('.ledger-head th.fee-narrow').count(), 7, 'sổ chưa có khoản nào của bảy loại');
  // SK-N1: chỉ thân bảng cuộn ngang (khung riêng); khung ngoài không cuộn nên hàng tiêu đề còn dính theo trang.
  const box = await page.evaluate(() => {
    const card = document.querySelector('#thang-2026-09 .trip-card');
    const body = card.querySelector('.trip-body-scroll');
    const amount = card.querySelector('.ledger-head th:last-child');
    body.scrollLeft = body.scrollWidth;
    const right = amount.getBoundingClientRect().right;
    return { over: Boolean(document.querySelector('.ledger-book.fee-over')), card: getComputedStyle(card).overflowX, scroll: getComputedStyle(body).overflowX,
      inside: right <= card.getBoundingClientRect().right + 1, label: amount.textContent, page: document.documentElement.scrollWidth <= innerWidth };
  });
  assert.deepEqual(box, { over: true, card: 'clip', scroll: 'auto', inside: true, label: 'Thành tiền', page: true });
  // Chưa cuộn ngang: cột Thành tiền ghim phải vẫn nằm trọn trong khung.
  const pinned = await page.evaluate(() => {
    const card = document.querySelector('#thang-2026-09 .trip-card');
    card.querySelector('.trip-body-scroll').scrollLeft = 0;
    const amount = card.querySelector('.trip-list tr[data-row] td:last-child').getBoundingClientRect();
    return amount.right <= card.getBoundingClientRect().right + 1 && amount.left >= card.getBoundingClientRect().left;
  });
  assert.equal(pinned, true, 'Thành tiền thấy được khi chưa cuộn ngang');
  await page.getByRole('button', { name: 'Ẩn 7 cột phí trống' }).click();
  await page.getByRole('button', { name: 'Hiện 7 cột phí trống' }).waitFor();
  assert.deepEqual(await page.locator('.ledger-head th.fee-h').allInnerTexts(), ['Khác']);
  assert.equal(await page.locator('.ledger-book.fee-over').count(), 0, 'cột trống ẩn: bảng vừa khung');
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#thang-2026-09 .trip-list tr[data-row]')].every(tr => tr.getBoundingClientRect().height <= 40)), true, 'mỗi chuyến một dòng');
}, world => {
  for (const [id, name, sort] of [[10, 'Health + KĐ', 7], [11, 'Lưu bãi', 8], [12, 'Phí hủy', 9], [13, 'Sửa bill', 10]]) {
    world.feeTypes.splice(world.feeTypes.length - 3, 0, { id, name, kind: 'service', sign: 'positive', system_key: null, active: true, sort });
  }
  world.feeColumns = [11, 3, 2, 1, 10, 12, 13];
}));

// SK-N1 + SK-N5 (audit Sổ khách 25/11/2026): sổ bảy cột phí đều có khoản, 24 chuyến, tên nơi dài. Khung 1265×560 = màn 1280×560
// trừ thanh cuộn dọc 15px của Chrome Windows (headless không vẽ thanh cuộn).
const wideBook = world => {
  for (const [id, name, sort] of [[10, 'Health + KĐ', 7], [11, 'Lưu bãi', 8], [12, 'Phí hủy', 9], [13, 'Sửa bill', 10]]) {
    world.feeTypes.splice(world.feeTypes.length - 3, 0, { id, name, kind: 'service', sign: 'positive', system_key: null, active: true, sort });
  }
  world.feeColumns = [11, 3, 2, 1, 10, 12, 13];
  const places = ['Kho hàng khu công nghiệp thử số một', 'Cảng A', 'Bãi container thử phía Nam', 'Cửa khẩu B'];
  world.trips = Array.from({ length: 24 }, (_, i) => {
    const fees = world.feeColumns.filter((_, k) => (i + k) % 3 === 0).map((type, k) => ({ id: 700 + i * 10 + k, fee_type_id: type, amount_vnd: '1500000', note: null }));
    return { id: 200 + i, month: '2026-09-01', container: `DEMU${String(1000000 + i)}`, carrier: 'Tàu thử', shipper: 'Chủ hàng thử có tên khá dài',
      event_date: `2026-09-${String(1 + i).padStart(2, '0')}`, origin: places[i % 4], destination: places[(i + 1) % 4], unit_price_vnd: '12000000',
      other_fee_vnd: null, amount_vnd: String(12000000 + fees.length * 1500000), status: 'confirmed', is_missing_price: false, is_fee_only: false,
      editable: true, info_editable: true, deleted: false, fee_lines: fees };
  });
  world.legacy = [];
};

test('SK-N1: bảng rộng ở 1280×560, cuộn tới chuyến cuối vẫn thấy hàng tiêu đề và Thành tiền; tiêu đề cuộn ngang theo thân bảng', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  await reload(page);
  await page.locator('.trip-body-scroll .trip-list tr[data-row]').first().waitFor();
  assert.equal(await page.locator('.ledger-head th.fee-h').count(), 8, 'bảy cột riêng có khoản + Khác');
  const seen = await page.evaluate(() => {
    const rows = document.querySelectorAll('#thang-2026-09 .trip-list tr[data-row]');
    const last = rows[rows.length - 1];
    window.scrollTo({ top: scrollY + last.getBoundingClientRect().bottom - innerHeight + 20, behavior: 'instant' });
    const hit = el => { const b = el.getBoundingClientRect(); const top = document.elementFromPoint(b.left + 6, b.top + b.height / 2); return el === top || el.contains(top); };
    const head = document.querySelector('.ledger-head');
    return { headTop: head.getBoundingClientRect().top > 0, headAmount: hit(head.querySelector('th:last-child')), headFirst: hit(head.querySelector('th')),
      lastAmount: hit(last.lastElementChild), lastShown: last.getBoundingClientRect().bottom <= innerHeight };
  });
  assert.deepEqual(seen, { headTop: true, headAmount: true, headFirst: true, lastAmount: true, lastShown: true });
  // Cuộn ngang thân bảng: hàng tiêu đề đi theo, mỗi tiêu đề vẫn thẳng cột với ô của nó (trừ Thành tiền ghim phải).
  await page.evaluate(() => { document.querySelector('.trip-body-scroll').scrollLeft = 200; });
  await page.waitForFunction(() => document.querySelector('.trip-head-scroll').scrollLeft === 200);
  const aligned = await page.evaluate(() => {
    const ths = [...document.querySelectorAll('.ledger-head th')], tds = [...document.querySelector('.trip-list tr[data-row]').cells];
    return ths.slice(0, -1).every((th, index) => Math.abs(th.getBoundingClientRect().left - tds[index].getBoundingClientRect().left) < 1);
  });
  assert.equal(aligned, true);
  // Cuộn trên hàng tiêu đề (Shift + lăn chuột) cũng cuộn thân bảng.
  await page.evaluate(() => { document.querySelector('.trip-head-scroll').scrollLeft = 60; });
  await page.waitForFunction(() => document.querySelector('.trip-body-scroll').scrollLeft === 60);
}, wideBook));

test('SK-N5: ô bị cắt "…" có chữ rê chuột đủ chữ; Tuyến cắt nơi đi trước, giữ nơi đến', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  await reload(page);
  await page.locator('.trip-list tr[data-row]').first().waitFor();
  const cells = await page.evaluate(() => [...document.querySelectorAll('.trip-list td')]
    .filter(td => [td, ...td.children, ...(td.querySelector('.route-in')?.children ?? [])].some(box => box.scrollWidth > box.clientWidth)).map(td => td.title));
  assert.ok(cells.length >= 24, `phải có ô bị cắt để kiểm (${cells.length})`);
  assert.equal(cells.filter(title => !title).length, 0, 'mọi ô bị cắt có title');
  // Chuyến 200: nơi đi dài, nơi đến ngắn → nơi đi co trước (về bề rộng tối thiểu 2em) rồi nơi đến mới co; chữ rê chuột ghép cả
  // tuyến. Không đo "nơi đến còn đủ" thẳng vì font Ubuntu của CI rộng hơn Segoe UI (ở Windows "Cảng A" còn đủ chữ).
  const route = await page.locator('tr[data-row="trip-200"] td.route-cell').evaluate(td => {
    const [from, , to] = td.querySelector('.route-in').children;
    const originFirst = to.scrollWidth <= to.clientWidth || from.clientWidth <= parseFloat(getComputedStyle(from).minWidth) + 1;
    return { from: from.scrollWidth > from.clientWidth, originFirst, toText: to.textContent, title: td.title };
  });
  assert.deepEqual(route, { from: true, originFirst: true, toText: 'Cảng A', title: 'Kho hàng khu công nghiệp thử số một → Cảng A' });
  if (process.platform === 'win32') {
    assert.equal(await page.locator('tr[data-row="trip-200"] td.route-cell .route-in>:last-child').evaluate(to => to.scrollWidth <= to.clientWidth), true, 'Segoe UI: nơi đến còn đủ chữ');
  }
  assert.equal(await page.locator('tr[data-row="trip-200"] td[data-field="shipper"]').getAttribute('title'), 'Chủ hàng thử có tên khá dài');
  assert.equal(await page.locator('tr[data-row="trip-200"]').evaluate(tr => tr.getBoundingClientRect().height), 35, 'ô Tuyến không làm dòng cao thêm');
  // Ô Tuyến là ô bảng thật: cùng đỉnh, cùng chiều cao với ô khác của dòng (flex đặt thẳng lên td làm ô tách khỏi dòng, 28/11/2026).
  assert.deepEqual(await page.locator('tr[data-row="trip-200"]').evaluate(tr => {
    const box = td => td.getBoundingClientRect(), [first] = tr.cells, route = tr.querySelector('td.route-cell');
    return { display: getComputedStyle(route).display, top: box(route).top === box(first).top, height: box(route).height === box(first).height };
  }), { display: 'table-cell', top: true, height: true });
}, wideBook));

test('SK-N5: sổ chuyến bộ (khách có transport_mode BO) gọi cột biển số là "Xe"', async () => withPage(async ({ page }) => {
  await page.locator('.trip-list tr[data-row]').first().waitFor();
  assert.equal(await page.locator('.ledger-head th').nth(2).innerText(), 'Xe');
  assert.equal(await page.locator('.info-edit[data-kind="trip"][data-id="11"][data-field="carrier"]').getAttribute('aria-label'), 'Sửa xe');
}, world => { world.customers = [{ id: 1, name: 'Khách Thử Sửa', status: 'active', transport_mode: 'BO' }]; }));

test('ô cột riêng: gõ số + Enter gửi một lệnh đặt loại; Esc trả lại, xóa trắng bỏ loại đó', async () => withPage(async ({ page, world }) => {
  const cell = own(page, 'trip:11', 1);
  await cell.click();
  await page.keyboard.press('Escape');
  await settled(page);
  assert.equal(feePosts(world).length, 0);
  await cell.click();
  await page.locator('.fee-own-input').fill('1.200.000');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]')?.textContent === '1.200.000');
  await settled(page);
  assert.deepEqual(feePosts(world).map(([path, body]) => [path, strip(body)]),
    [['/api/v7/trips/fees/set', { target: { trip_id: 11 }, fee_type_id: 1, amount_vnd: '1200000' }]]);
  // NHAP-NHANH-01: Thành tiền hiện "…" tới khi máy chủ trả số, nên chờ chứ không đọc ngay sau Enter.
  await page.waitForFunction(() => /51\.200\.000/.test(document.querySelector('tr[data-row="trip-11"]')?.innerText ?? ''));   // Thành tiền từ server
  // Số âm ở loại số dương: báo ngay tại ô, không gửi.
  await cell.click();
  await page.locator('.fee-own-input').fill('-5000');
  await page.keyboard.press('Enter');
  assert.match(await cell.locator('.cell-error').innerText(), /Loại này nhập số dương/);
  await page.locator('.fee-own-input').fill('');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]')?.textContent === '');
  await settled(page);
  assert.deepEqual(strip(feePosts(world).at(-1)[1]), { target: { trip_id: 11 }, fee_type_id: 1, amount_vnd: null });
}, world => { world.feeColumns = [1]; }));

// Diễn tập đường nhập tiền 29/11/2026: đứng ở ô cột riêng gõ số thì không có gì xảy ra, khác ô Đơn giá ngay cạnh (GIA-O-01 A).
test('ô cột riêng nhận bàn phím như ô Đơn giá: gõ số là mở với số đó, Enter gửi đúng lệnh như bấm chuột; Esc, chữ cái, Ctrl, ô Khác không mở', async () => withPage(async ({ page, world }) => {
  const cell = own(page, 'trip:11', 1);
  const input = page.locator('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"] .fee-own-input');
  // Đường gõ phím: chữ số đầu tiên thay số cũ (không cộng vào sau), Enter ghi một lệnh "đặt loại = số".
  await cell.focus();
  await page.keyboard.press('4');
  assert.equal(await input.inputValue(), '4');
  await page.keyboard.type('50000');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]')?.textContent === '450.000');
  await settled(page);
  assert.deepEqual(feePosts(world).map(([path, body]) => [path, strip(body)]),
    [['/api/v7/trips/fees/set', { target: { trip_id: 11 }, fee_type_id: 1, amount_vnd: '450000' }]]);
  await page.waitForFunction(() => /50\.450\.000/.test(document.querySelector('tr[data-row="trip-11"]')?.innerText ?? ''));   // Thành tiền từ server
  // Đường bấm chuột giữ như cũ: ô mở với số đang có, cùng một lệnh khi gõ số mới.
  await cell.click();
  assert.equal(await input.inputValue(), '450.000');
  await input.fill('300.000');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]')?.textContent === '300.000');
  await settled(page);
  assert.deepEqual(strip(feePosts(world).at(-1)[1]), { target: { trip_id: 11 }, fee_type_id: 1, amount_vnd: '300000' });
  // Esc sau khi gõ: không gửi, ô giữ số cũ.
  await cell.focus();
  await page.keyboard.press('9');
  await page.keyboard.press('Escape');
  await settled(page);
  assert.equal(await cell.innerText(), '300.000');
  assert.equal(feePosts(world).length, 2);
  // Chữ cái và phím có Ctrl không mở ô.
  await cell.focus();
  await page.keyboard.press('a');
  await page.keyboard.press('Control+1');
  assert.equal(await input.count(), 0);
  // Ô Khác là khung nhiều dòng: gõ số không mở gì (Enter vẫn mở khung như trước).
  await other(page, 'trip:11').focus();
  await page.keyboard.press('5');
  assert.equal(await page.locator('.fee-drawer').isHidden(), true);
  await settled(page);
  assert.equal(feePosts(world).length, 2);
}, world => { world.feeColumns = [1]; }));

test('ô cột riêng gõ phím: dấu trừ mở ô Giảm trừ với số âm; ô chỉ đọc (sổ gốc chưa đơn giá) không nhận tiêu điểm, gõ không mở gì', async () => withPage(async ({ page, world }) => {
  const discount = own(page, 'trip:11', 8);
  await discount.focus();
  await page.keyboard.press('-');
  assert.equal(await page.locator('td.fee.own[data-fee-target="trip:11"][data-fee-type="8"] .fee-own-input').inputValue(), '-');
  await page.keyboard.type('200000');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"][data-fee-type="8"]')?.textContent === '-200.000');
  await settled(page);
  assert.deepEqual(feePosts(world).map(([path, body]) => [path, strip(body)]),
    [['/api/v7/trips/fees/set', { target: { trip_id: 11 }, fee_type_id: 8, amount_vnd: '-200000' }]]);
  // Dòng sổ gốc 21 chưa có đơn giá: ô cột riêng chỉ đọc như trước (không tabindex), nên phím gõ không tới; không mở, không gửi.
  const legacy = own(page, 'legacy:21', 1);
  assert.equal(await legacy.getAttribute('tabindex'), null);
  await legacy.focus();
  await page.keyboard.press('7');
  assert.equal(await page.locator('.fee-own-input').count(), 0);
  await settled(page);
  assert.equal(feePosts(world).length, 1);
}, world => { world.feeColumns = [1, 8]; }));

test('khung Chi tiết phụ phí: thêm, đổi loại sang cột riêng, sửa số, xóa; Giảm trừ dương bị chặn tại form', async () => withPage(async ({ page, world }) => {
  await other(page, 'trip:11').click();
  const drawer = page.locator('.fee-drawer');
  await drawer.locator('.fee-close').waitFor();
  assert.match(await drawer.innerText(), /DEMU1234567/);
  assert.match(await drawer.innerText(), /Chưa có khoản phụ phí nào/);
  await drawer.locator('.fee-add-type').selectOption('8');
  await drawer.locator('.fee-add-amount').fill('200.000');
  await drawer.locator('.fee-add button[type="submit"]').click();
  assert.match(await drawer.locator('.fee-error').innerText(), /Giảm trừ nhập số âm/);
  await settled(page);
  assert.equal(feePosts(world).length, 0);
  await drawer.locator('.fee-add-type').selectOption('7');
  await drawer.locator('.fee-add-note').fill('lưu bãi');
  await drawer.locator('.fee-add button[type="submit"]').click();
  await drawer.locator('.fee-lines tbody tr').first().waitFor();
  await settled(page);
  assert.deepEqual(strip(feePosts(world)[0][1]), { targets: [{ trip_id: 11 }], fee_type_id: 7, amount_vnd: '200000', note: 'lưu bãi' });
  assert.equal(await other(page, 'trip:11').innerText(), '200.000');
  assert.match(await other(page, 'trip:11').getAttribute('aria-label'), /\(1 khoản\)$/);
  assert.match(await drawer.locator('.fee-sumline.calc').innerText(), /50\.000\.000 \+ 200\.000\s*50\.200\.000/);
  // Đổi loại sang Neo (cột riêng của sổ) → số chuyển qua cột Neo, ô Khác trống.
  await drawer.locator('.fee-line-type').first().selectOption('1');
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]')?.textContent === '200.000');
  await settled(page);
  assert.equal(feePosts(world)[1][0], '/api/v7/trips/fees/replace');
  await settled(page);
  assert.deepEqual({ ...strip(feePosts(world)[1][1]), fee_line_id: 'id' }, { fee_line_id: 'id', fee_type_id: 1, amount_vnd: '200000', note: 'lưu bãi' });
  assert.match(await drawer.locator('.fee-tag').first().innerText(), /cột riêng/);
  // Sửa số tại khung: Enter lưu.
  await drawer.locator('.fee-amt').first().click();
  await drawer.locator('.fee-line-amount').fill('350000');
  await drawer.locator('.fee-line-amount').press('Enter');
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]')?.textContent === '350.000');
  // Xóa khoản.
  await drawer.locator('.fee-del').first().click();
  await page.waitForFunction(() => document.querySelector('.fee-drawer')?.textContent.includes('Chưa có khoản phụ phí nào'));
  await settled(page);
  assert.equal(feePosts(world).at(-1)[0], '/api/v7/trips/fees/void');
  await drawer.locator('.fee-close').click();
  assert.equal(await drawer.isVisible(), false);
}, world => { world.feeColumns = [1]; }));

test('thêm một khoản cho nhiều chuyến: một lệnh cho mọi chuyến đã chọn, bấm lặp không gửi hai lần', async () => withPage(async ({ page, world }) => {
  // NUT-XOA-DONG-02: ô tích ở cột STT dùng chung cho xóa và phụ phí; thanh việc làm có nút "Thêm phụ phí cho K chuyến".
  await page.locator('.row-pick[data-row-target="trip:11"]').check();
  await page.locator('.row-pick[data-row-target="legacy:22"]').check();
  assert.equal(await page.locator('.row-ask-layer:not([hidden])').count(), 0, 'tích ô không mở hỏi xóa dòng');
  assert.match(await page.locator('.row-bar').innerText(), /Đã chọn 2 dòng/);
  assert.equal(await page.locator('.row-bar .fee-batch').innerText(), 'Thêm phụ phí cho 2 chuyến');
  await page.locator('.fee-batch').click();
  const drawer = page.locator('.fee-drawer');
  await drawer.locator('.fee-add-type').selectOption('4');
  await drawer.locator('.fee-add-amount').fill('300000');
  await drawer.locator('.fee-add button[type="submit"]').dblclick();
  await page.waitForFunction(() => !document.querySelector('.row-bar'));
  await settled(page);
  assert.deepEqual(feePosts(world).map(([path, body]) => [path, strip(body)]),
    [['/api/v7/trips/fees/add', { targets: [{ trip_id: 11 }, { legacy_row_id: 22 }], fee_type_id: 4, amount_vnd: '300000' }]]);
  assert.match(await page.locator('.live-notice').innerText(), /Đã thêm Bảo hiểm 300\.000 cho 2 chuyến/);
}));

test('tháng khóa: ô cột riêng chỉ đọc, khung không có form, không đánh dấu được; dòng chưa đơn giá cũng chỉ xem', async () => withPage(async ({ page, world }) => {
  await other(page, 'legacy:21').click();
  assert.match(await page.locator('.fee-drawer .fee-info').innerText(), /chưa có đơn giá/);
  assert.equal(await page.locator('.fee-drawer .fee-add').count(), 0);
  await page.locator('.fee-drawer .fee-close').click();
  // Dòng chưa đơn giá vẫn tích được để xóa nhưng không vào lô phụ phí.
  assert.equal(await page.locator('.row-more[data-more="legacy:21"]').getAttribute('data-fee'), null);
  world.locks = [{ month: '2026-09-01', locked: true }];
  world.version += 1;
  await reload(page);
  await other(page, 'trip:11').waitFor();
  assert.equal(await page.locator('#thang-2026-09 .row-pick').count(), 0);
  // SO-GON-07 sửa đổi 25/11/2026: tháng khóa ẩn cột riêng trống; mở lại để thấy ô đó vẫn chỉ đọc.
  assert.equal(await own(page, 'trip:11', 1).count(), 0);
  await page.getByRole('button', { name: 'Hiện 1 cột phí trống' }).click();
  assert.equal(await own(page, 'trip:11', 1).getAttribute('tabindex'), null);
  await own(page, 'trip:11', 1).click();
  assert.equal(await page.locator('.fee-own-input').count(), 0);
  await other(page, 'legacy:22').click();
  assert.match(await page.locator('.fee-drawer .fee-info').innerText(), /Tháng đã khóa — mở khóa tháng để sửa phụ phí/);
  assert.equal(await page.locator('.fee-drawer .fee-add').count(), 0);
  assert.equal(await page.locator('.fee-drawer select').count(), 0);
  await settled(page);
  assert.equal(feePosts(world).length, 0);
}, world => { world.feeColumns = [1]; }));

test('dòng sổ gốc có Thành tiền khác đơn giá + phụ phí: hỏi lại với số trước → sau; Enter không bấm luôn Ghi', async () => withPage(async ({ page, world }) => {
  await own(page, 'legacy:22', 1).click();
  await page.locator('.fee-own-input').fill('1000000');
  await page.keyboard.press('Enter');
  const box = page.locator('.fee-confirm');
  await box.locator('.fee-yes').waitFor();
  assert.match(await box.innerText(), /OLDU0000002: Thành tiền đang là 95\.000\.000 → 94\.000\.000 \(-1\.000\.000\)/);
  await settled(page);
  assert.equal(feePosts(world).length, 0, 'Enter vừa lưu ô không được bấm Ghi');
  await box.locator('.fee-no').click();
  await settled(page);
  assert.equal(feePosts(world).length, 0);
  await own(page, 'legacy:22', 1).click();
  await page.locator('.fee-own-input').fill('1000000');
  await page.keyboard.press('Enter');
  await box.locator('.fee-yes').click();
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="legacy:22"][data-fee-type="1"]')?.textContent === '1.000.000');
  await settled(page);
  assert.deepEqual(strip(feePosts(world)[0][1]), { target: { legacy_row_id: 22 }, fee_type_id: 1, amount_vnd: '1000000' });
}, world => { world.feeColumns = [1]; world.legacy[1].current.counted_vnd = '95000000'; }));

test('cài đặt phụ phí: bật cột riêng không giới hạn, đổi tên và thêm loại qua danh mục chung', async () => withPage(async ({ page, world }) => {
  await page.locator('.trip-tools .fee-settings-open').click();   // SO-GON-06 sửa đổi 4/12/2026: nút trên thanh chuyến
  const panel = page.locator('.fee-settings');
  await panel.locator('.fee-col[data-id="2"]').check();
  await page.waitForFunction(() => document.querySelectorAll('.ledger-head th.fee-h').length === 4);
  await settled(page);
  assert.deepEqual(strip(feePosts(world).at(-1)[1]), { fee_type_ids: [1, 3, 2] });
  // COT-PHU-PHI-01: không còn giới hạn 3 cột, ô thứ tư bật được.
  await panel.locator('.fee-col[data-id="4"]').check();
  await page.waitForFunction(() => document.querySelectorAll('.ledger-head th.fee-h').length === 5);
  await settled(page);
  assert.deepEqual(strip(feePosts(world).at(-1)[1]), { fee_type_ids: [1, 3, 2, 4] });
  assert.equal(await panel.locator('.fee-info').count(), 0);
  await panel.locator('.fee-col[data-id="4"]').uncheck();
  await page.waitForFunction(() => document.querySelectorAll('.ledger-head th.fee-h').length === 4);
  // Bỏ cột Ghép: số không mất, chỉ đổi cách hiện.
  await panel.locator('.fee-col[data-id="3"]').uncheck();
  await page.waitForFunction(() => document.querySelectorAll('.ledger-head th.fee-h').length === 3);
  // Tên loại là nút: Tab tới và Enter được (audit giao diện 23/11 F4).
  await panel.locator('td.fee-name[data-id="4"] .fee-name-btn').focus();
  await page.keyboard.press('Enter');
  await panel.locator('.fee-rename').fill('Bảo hiểm hàng');
  await panel.locator('.fee-rename').press('Enter');
  await page.waitForFunction(() => document.querySelector('.fee-settings')?.textContent.includes('Bảo hiểm hàng'));
  await panel.locator('.fee-new-name').fill('neo');
  await panel.locator('.fee-newtype button').click();
  assert.match(await panel.locator('.fee-error').innerText(), /Đã có loại neo/);
  assert.equal(await panel.locator('.fee-new-name').inputValue(), 'neo', 'báo trùng không xóa chữ đang gõ');
  await panel.locator('.fee-new-name').fill('Nâng hạ');
  await panel.locator('.fee-new-kind').selectOption('pass_through');
  await panel.locator('.fee-newtype button').click();
  await page.waitForFunction(() => document.querySelector('.fee-settings')?.textContent.includes('Nâng hạ'));
  // Thêm được rồi thì ô trống lại, tính chất về Phí dịch vụ, cho loại kế tiếp.
  await page.waitForFunction(() => document.querySelector('.fee-new-name')?.value === '' && document.querySelector('.fee-new-kind')?.value === 'service');
  assert.deepEqual(world.catalogRequests.map(({ idempotency_key: _key, ...rest }) => rest), [
    { command: 'rename_fee_type', fee_type_id: 4, name: 'Bảo hiểm hàng' }, { name: 'Nâng hạ', kind: 'pass_through' }]);
  assert.equal(await panel.locator('td.fee-name:not([data-id])').count(), 3, 'ba loại hệ thống không đổi tên');
  await page.keyboard.press('Escape');
  assert.equal(await panel.isVisible(), false);
}, world => { world.feeColumns = [1, 3]; }));

// Audit hộp Cài đặt loại phụ phí 4/12/2026: danh mục 12 loại như sổ thật (dữ liệu giả), khung 1265×560 chỉ thấy vài dòng đầu.
const longCatalog = world => {
  for (const [id, name, sort] of [[10, 'Kiểm định', 5], [11, 'Health cert', 6], [12, 'Health + KĐ', 7], [13, 'Lưu bãi', 8],
    [14, 'Phí hủy', 9], [15, 'Sửa bill', 10], [16, 'Cân hàng', 11], [17, 'Local charge', 12]]) {
    world.feeTypes.splice(world.feeTypes.length - 3, 0, { id, name, kind: 'service', sign: 'positive', system_key: null, active: true, sort });
  }
  world.feeColumns = [13, 3, 2, 1, 12, 14, 15, 4];
};
const settingsPlace = page => page.evaluate(() => {
  const active = document.activeElement;
  return { top: document.querySelector('.fee-panel').scrollTop, focus: `${active.className}#${active.dataset.id ?? ''}` };
});

test('cài đặt phụ phí: lưu xong hộp giữ chỗ cuộn và ô đang đứng; tên loại là chữ gạch chấm, không viền nút', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  await page.locator('.trip-tools .fee-settings-open').click();
  const panel = page.locator('.fee-settings');
  await panel.locator('.fee-panel').evaluate(element => { element.scrollTop = 450; });
  // Bàn phím: Space trên ô Cột riêng của Cân hàng (dòng dưới, ngoài khung đầu) → lưu, vẽ lại hộp.
  await panel.locator('.fee-col[data-id="16"]').focus();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelectorAll('.ledger-head th.fee-h').length === 10);
  await settled(page);
  assert.deepEqual(await settingsPlace(page), { top: 450, focus: 'fee-col#16' });
  assert.deepEqual(strip(feePosts(world).at(-1)[1]), { fee_type_ids: [13, 3, 2, 1, 12, 14, 15, 4, 16] });
  // Dời Ghép (cột 2) lên đầu: nút ← mờ đi, ô đang đứng chuyển sang nút khác cùng dòng chứ không rơi ra ngoài trang.
  // Dòng Ghép ở trên: cuộn tới trước (bấm chuột tự cuộn tới ô cần bấm), rồi so chỗ cuộn trước và sau khi lưu.
  const left = panel.locator('.fee-move[data-id="3"][data-step="-1"]');
  await left.scrollIntoViewIfNeeded();
  const top = await panel.locator('.fee-panel').evaluate(element => element.scrollTop);
  assert.ok(top > 0, 'dòng Ghép thấy được mà hộp chưa về đầu');
  await left.click();
  await page.waitForFunction(() => document.querySelector('.ledger-head th.fee-h')?.textContent === 'Ghép');
  await settled(page);
  const moved = await settingsPlace(page);
  assert.equal(moved.top, top);
  assert.match(moved.focus, /#3$/, `ô đang đứng vẫn ở dòng Ghép (${moved.focus})`);
  // Tên loại (audit 23/11 F4: nút để Tab tới) hiện như chữ gạch chấm: luật .fee-types button không được thêm viền nút.
  assert.deepEqual(await panel.locator('.fee-name-btn[data-id="1"]').evaluate(element => {
    const style = getComputedStyle(element);
    return [style.borderTopWidth, style.paddingLeft, style.textDecorationStyle];
  }), ['0px', '0px', 'dotted']);
}, longCatalog));

test('cài đặt phụ phí: đổi Tính chất, Ngừng dùng áp cho mọi sổ nên hỏi lại; phím mũi tên trên ô Tính chất không tự lưu', async () => withPage(async ({ page, world }) => {
  await page.locator('.trip-tools .fee-settings-open').click();
  const panel = page.locator('.fee-settings');
  const box = page.locator('.fee-confirm');
  const catalogPosts = () => world.catalogRequests.map(({ idempotency_key: _key, ...rest }) => rest);
  // Windows: ô chọn đang có focus đổi giá trị ngay khi bấm ↓ → trước đây lưu luôn cho mọi sổ.
  await panel.locator('.fee-kind[data-id="1"]').focus();
  await page.keyboard.press('ArrowDown');
  await box.getByText('Đổi Neo thành Chi hộ?').waitFor();
  assert.match(await box.innerText(), /mọi sổ/);
  await page.waitForFunction(() => document.activeElement?.classList.contains('fee-no'));   // Enter theo thói quen là Thôi
  await page.keyboard.press('Enter');
  await box.waitFor({ state: 'hidden' });
  assert.equal(await panel.locator('.fee-kind[data-id="1"]').inputValue(), 'service', 'Thôi: ô về như cũ');
  assert.deepEqual(catalogPosts(), []);
  assert.deepEqual(await settingsPlace(page), { top: 0, focus: 'fee-kind#1' });
  // Chọn bằng chuột rồi đồng ý: mới lưu.
  await panel.locator('.fee-kind[data-id="1"]').selectOption('pass_through');
  await box.getByRole('button', { name: 'Đổi ở mọi sổ' }).click();
  await page.waitForFunction(() => document.querySelector('.fee-kind[data-id="1"]')?.value === 'pass_through' && !document.querySelector('.fee-confirm:not([hidden])'));
  assert.deepEqual(catalogPosts(), [{ command: 'set_fee_type_kind', fee_type_id: 1, kind: 'pass_through' }]);
  // Ngừng dùng: hỏi lại, Esc là thôi; đồng ý mới lưu. Dùng lại thì không hỏi.
  await panel.locator('.fee-active[data-id="4"]').click();
  await box.getByText('Ngừng dùng loại Bảo hiểm?').waitFor();
  await page.waitForFunction(() => document.activeElement?.classList.contains('fee-no'));
  await page.keyboard.press('Escape');
  await box.waitFor({ state: 'hidden' });
  assert.equal(catalogPosts().length, 1);
  await panel.locator('.fee-active[data-id="4"]').click();
  await box.getByRole('button', { name: 'Ngừng dùng ở mọi sổ' }).click();
  await panel.getByRole('button', { name: 'Dùng lại' }).waitFor();
  await panel.getByRole('button', { name: 'Dùng lại' }).click();
  await panel.locator('.fee-active[data-id="4"]', { hasText: 'Ngừng dùng' }).waitFor();
  assert.equal(await box.isVisible(), false);
  assert.deepEqual(catalogPosts().slice(1), [
    { command: 'set_fee_type_active', fee_type_id: 4, active: false }, { command: 'set_fee_type_active', fee_type_id: 4, active: true }]);
  assert.equal(await panel.isVisible(), true, 'Esc trong hộp hỏi không đóng luôn hộp cài đặt');
}, world => { world.feeColumns = [1, 3]; }));

test('cài đặt phụ phí: Tắt tất cả, Bật tất cả giữ thứ tự cũ rồi thêm theo danh mục, Về mặc định theo thứ tự chứng từ', async () => withPage(async ({ page, world }) => {
  await page.locator('.trip-tools .fee-settings-open').click();
  const panel = page.locator('.fee-settings');
  const heads = n => page.waitForFunction(count => document.querySelectorAll('.ledger-head th.fee-h').length === count, n);
  await panel.locator('.fee-col-none').click();
  await heads(1);   // chỉ còn cột Khác
  await settled(page);
  assert.deepEqual(strip(feePosts(world).at(-1)[1]), { fee_type_ids: [] });
  assert.equal(await panel.locator('.fee-col-none').isDisabled(), true);
  await panel.locator('.fee-col[data-id="4"]').check();
  await heads(2);
  await panel.locator('.fee-col-all').click();
  await heads(5);
  await settled(page);
  assert.deepEqual(strip(feePosts(world).at(-1)[1]), { fee_type_ids: [4, 1, 2, 3] }, 'loại hệ thống không thành cột riêng');
  assert.equal(await panel.locator('.fee-col-all').isDisabled(), true);
  await panel.locator('.fee-col-default').click();
  await heads(4);
  await settled(page);
  assert.deepEqual(strip(feePosts(world).at(-1)[1]), { fee_type_ids: [3, 2, 1] });
  assert.equal(await panel.locator('.fee-col-default').isDisabled(), true);
  assert.match(await panel.locator('.fee-types thead').innerText(), /Cột riêng trên sổ này \(3\)/);
}, world => { world.feeColumns = [1, 3]; }));

// ---- Xóa khoản phụ phí bằng Delete/Backspace và trong khung (người dùng báo 30/11/2026) ----
// Sổ giả: chuyến 11 và 12 mỗi chuyến một khoản Khác 880.000; dòng sổ gốc 22 có khoản "Phụ phí ban đầu" 3.000.000.
const twoOther = world => {
  const line = id => [{ id, fee_type_id: 7, amount_vnd: '880000', note: null }];
  Object.assign(world.trips[0], { fee_lines: line(701), other_fee_vnd: '880000', amount_vnd: '50880000' });
  world.trips.push({ ...world.trips[0], id: 12, container: 'DEMU7654321', event_date: '2026-09-16', fee_lines: line(702) });
};
// Giữ mọi lệnh xóa khoản tới khi test cho đi, để thấy ô đổi trước khi máy chủ trả lời.
async function holdVoid(page) {
  let release;
  const gate = new Promise(done => { release = done; });
  await page.route(url => url.pathname === '/api/v7/trips/fees/void', async route => { await gate; await route.continue(); });
  return release;
}
const voids = world => feePosts(world).filter(([path]) => path.endsWith('/void')).map(([, body]) => [body.fee_line_id, body.expected_version]);
async function dragCells(page, from, to) {
  const center = async locator => { await locator.scrollIntoViewIfNeeded(); const box = await locator.boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  await page.mouse.move(...await center(from));
  await page.mouse.down();
  await page.mouse.move(...await center(to), { steps: 6 });
  await page.mouse.up();
}
const dash = locator => locator.locator('.fee-sum').count();

for (const key of ['Delete', 'Backspace']) {
  test(`chọn vùng ô phụ phí rồi ${key}: hỏi một câu; đồng ý thì mọi khoản mất ngay, lệnh xóa đi lần lượt`, async () => withPage(async ({ page, world }) => {
    const release = await holdVoid(page);
    await dragCells(page, other(page, 'legacy:22'), other(page, 'trip:12'));
    await page.keyboard.press(key);
    const box = page.locator('.fee-confirm');
    await box.waitFor();
    assert.match(await box.innerText(), /Xóa 3 khoản phụ phí\?[\s\S]*4\.760\.000/);
    await box.getByRole('button', { name: 'Xóa 3 khoản' }).click();
    await page.waitForFunction(() => !document.querySelector('td.fee-other .fee-sum'));
    assert.equal(await page.locator('tr[data-row="trip-11"] > td:last-child').innerText(), '…', 'Thành tiền chờ máy chủ');
    release();
    await settled(page);
    assert.deepEqual(voids(world), [[501, 1], [701, 2], [702, 3]]);
    assert.equal(await page.locator('tr[data-row="trip-11"] > td:last-child').innerText(), '50.000.000');
  }, twoOther));
}

test('vùng nhiều cột phí: đếm theo dòng sổ, ô cột riêng và ô Khác mỗi ô giữ đúng khoản của mình', async () => withPage(async ({ page }) => {
  await dragCells(page, own(page, 'trip:11', 1), other(page, 'trip:12'));
  await page.keyboard.press('Delete');
  const text = await page.locator('.fee-confirm').innerText();
  assert.match(text, /Xóa 3 khoản phụ phí\?\s*2 dòng, tổng 1\.860\.000/);
  assert.match(text, /DEMU1234567 · Neo 100\.000[\s\S]*DEMU1234567 · Khác 880\.000[\s\S]*DEMU7654321 · Khác 880\.000/);
}, world => { twoOther(world); world.feeColumns = [1]; world.trips[0].fee_lines.push({ id: 703, fee_type_id: 1, amount_vnd: '100000', note: null }); }));

test('Delete rồi Thôi hoặc Esc: không gửi gì; vùng có ô không phải phụ phí thì chỉ báo, không hỏi', async () => withPage(async ({ page, world }) => {
  await dragCells(page, other(page, 'trip:11'), other(page, 'trip:12'));
  await page.keyboard.press('Delete');
  await page.locator('.fee-confirm .fee-no').click();
  assert.equal(await page.locator('.fee-confirm').isHidden(), true);
  await dragCells(page, other(page, 'trip:11'), other(page, 'trip:12'));
  await page.keyboard.press('Delete');
  await page.locator('.fee-confirm').waitFor();
  await page.waitForFunction(() => document.activeElement?.classList.contains('fee-no'));
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.fee-confirm').isHidden(), true);
  await dragCells(page, page.locator('td.editable[data-trip="11"]'), other(page, 'trip:12'));
  await page.keyboard.press('Delete');
  assert.match(await page.locator('.cn-toast').innerText(), /chỉ xóa khoản phụ phí/);
  assert.equal(await page.locator('.fee-confirm').isHidden(), true);
  await settled(page);
  assert.equal(feePosts(world).length, 0);
}, twoOther));

test('đứng ở một ô phụ phí bấm Delete: hỏi rồi xóa đúng khoản của ô đó; ô trống không làm gì', async () => withPage(async ({ page, world }) => {
  await own(page, 'trip:11', 1).focus();
  await page.keyboard.press('Delete');
  assert.equal(await page.locator('.fee-confirm').isHidden(), true, 'ô trống');
  await other(page, 'trip:12').focus();
  await page.keyboard.press('Delete');
  await page.locator('.fee-confirm').getByRole('button', { name: 'Xóa 1 khoản' }).click();
  await settled(page);
  assert.deepEqual(voids(world), [[702, 1]]);
  assert.deepEqual([await dash(other(page, 'trip:11')), await dash(other(page, 'trip:12'))], [1, 0]);
}, world => { twoOther(world); world.feeColumns = [1]; }));

test('tháng khóa: Delete không hỏi, không gửi, báo phải mở khóa', async () => withPage(async ({ page, world }) => {
  await other(page, 'trip:12').focus();
  await page.keyboard.press('Delete');
  assert.match(await page.locator('.cn-toast').innerText(), /Tháng đã khóa/);
  assert.equal(await page.locator('.fee-confirm').isHidden(), true);
  await settled(page);
  assert.equal(feePosts(world).length, 0);
}, world => { twoOther(world); world.locks = [{ month: '2026-09-01', locked: true }]; }));

test('khung phụ phí: xóa thì khoản mất ngay, xóa tiếp chuyến sau trong lúc còn đang lưu không báo lỗi', async () => withPage(async ({ page, world }) => {
  const release = await holdVoid(page);
  const drawer = page.locator('.fee-drawer');
  for (const target of ['trip:11', 'trip:12']) {
    await other(page, target).click();
    await drawer.locator('.fee-del').click();
    await page.waitForFunction(() => document.querySelector('.fee-drawer')?.textContent.includes('Chưa có khoản phụ phí nào'));
    assert.equal(await drawer.locator('.fee-error').innerText(), '');
    assert.match(await drawer.locator('.fee-sumline.calc').innerText(), /Thành tiền\s*…/);
    // Khung che cột Khác: đóng rồi mới mở chuyến sau, như người dùng.
    if (target === 'trip:11') await drawer.locator('.fee-close').click();
  }
  release();
  await settled(page);
  assert.deepEqual(voids(world), [[701, 1], [702, 2]]);
  await page.waitForFunction(() => /50\.000\.000\s*$/.test(document.querySelector('.fee-drawer .fee-sumline.calc')?.textContent ?? ''));
}, twoOther));

test('khung phụ phí của chuyến có VAT: phép tính ghi cả VAT cho khớp Thành tiền', async () => withPage(async ({ page }) => {
  await other(page, 'trip:11').click();
  assert.match(await page.locator('.fee-drawer .fee-sumline.calc').innerText(), /50\.000\.000 \+ 880\.000 \+ VAT 4\.000\.000\s*54\.880\.000/);
}, world => { twoOther(world); Object.assign(world.trips[0], { vat_vnd: '4000000', amount_vnd: '54880000' }); world.vat = [{ from_month: '2026-09-01', base: 'price', rate_pct: 8 }]; }));
