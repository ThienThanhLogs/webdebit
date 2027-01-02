/* Trình duyệt (Playwright) cho phụ phí nhiều loại (PHU-PHI-01) trên sổ khách V7 bản live, theo tiêu chí frontend của
 * specs/v7-phu-phi-nhieu-loai.md. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, reload, settled, leaving } = require('./so-khach-v7-browser-world');
// Sổ giả ở tháng 9/2026: để đó là tháng hiện tại cho hiện đủ cột phí trống (SO-GON-07, BO-KHOA-THANG-01).
const withPage = (run, setup = () => {}) => openPage(run, world => { world.todayMonth = '2026-09-01'; setup(world); });

const feePosts = world => world.requests.filter(item => /\/fees\/|fee-columns/.test(item.path)).map(item => [item.path, item.body]);
const own = (page, target, type) => page.locator(`td.fee.own[data-fee-target="${target}"][data-fee-type="${type}"]`);
const other = (page, target) => page.locator(`td.fee-other[data-fee-target="${target}"]`);
const amountOf = (page, row) => page.locator(`tr[data-row="${row}"] > td:last-child`);
const strip = body => Object.fromEntries(Object.entries(body).filter(([name]) => !['idempotency_key', 'customer_id', 'expected_version'].includes(name)));
// SK-001: lệnh mang số đã thấy (saw) của ô.
const withSaw = (body, vnd) => ({ ...body, saw: { month: '2026-09', ...(vnd === null ? { state: 'missing' } : { state: 'value', vnd }) } });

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
  // Danh mục phụ phí về riêng sau sổ (tên cột "Loại #1" tới lúc đó): chờ sổ vẽ lại có tên.
  await page.locator('.ledger-head .fee-col-menu:text-is("Neo")').waitFor();
  assert.deepEqual(await page.locator('.ledger-head th.fee-h').allInnerTexts(), ['Neo', 'Điện', 'Ghép', 'Khác']);
  assert.equal(await page.locator('td.fee.own').first().isVisible(), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.equal(await page.locator('.ledger-book.fee-over').count(), 0, 'ba cột vừa màn: tiêu đề cột vẫn dính, không cuộn trong khung');
  assert.equal(await page.locator('#thang-2026-09 .subtotal td.fee').count(), 4);
  assert.equal(await page.locator('text=sổ gốc').count(), 0);
}));

test('SK-G7: tháng hiện tại hiện đủ cột phí, tháng cũ ẩn cột trống; nút chỉ đổi tạm, không nhớ theo trình duyệt', async () => withPage(async ({ page, world }) => {
  await page.locator('td.fee.own').first().waitFor();
  assert.deepEqual(await page.locator('.ledger-head th.fee-h').allInnerTexts(), ['Neo', 'Điện', 'Ghép', 'Khác']);
  assert.equal(await page.evaluate(() => localStorage.getItem('so-khach.cot-phi-trong')), null, 'khóa nhớ cũ bị xóa');
  await page.getByRole('button', { name: 'Hiện 3 cột phí trống', pressed: true }).click();
  await page.getByRole('button', { name: 'Hiện 3 cột phí trống', pressed: false }).waitFor();
  assert.equal(await page.locator('td.fee.own').count(), 0);
  // Tải lại: về mặc định của tháng hiện tại, không giữ lựa chọn vừa bấm.
  await reload(page);
  await page.getByRole('button', { name: 'Hiện 3 cột phí trống', pressed: true }).waitFor();
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('cot-phi')).length), 0);
  // Tháng cũ: cột trống ẩn để đọc gọn; nút mở lại được.
  world.todayMonth = '2026-10-01';
  world.version += 1;
  await reload(page);
  await page.getByRole('button', { name: 'Hiện 3 cột phí trống', pressed: false }).waitFor();
  assert.deepEqual(await page.locator('.ledger-head th.fee-h').allInnerTexts(), ['Khác']);
  await page.getByRole('button', { name: 'Hiện 3 cột phí trống', pressed: false }).click();
  await page.locator('td.fee.own').first().waitFor();
  assert.deepEqual(await page.locator('.ledger-head th.fee-h').allInnerTexts(), ['Neo', 'Điện', 'Ghép', 'Khác']);
}, world => { world.feeColumns = [1, 2, 3]; world.beforeOpen = page => page.addInitScript(() => { try { localStorage.setItem('so-khach.cot-phi-trong', 'an'); } catch { /* about:blank */ } }); }));

test('COT-PHU-PHI-01 + SO-GON-07: bảy cột riêng trống tự ẩn khi làm bảng tràn khung; bấm Hiện thì cột hẹp, bảng cuộn ngang, Thành tiền ghim phải; bấm Ẩn thì gọn', async () => withPage(async ({ page }) => {
  // SO-KHACH-MOT-TO-01 (5): cột trống mà làm bảng phải cuộn ngang thì mở sổ đã ẩn sẵn, nút trên thanh bảng nói còn bao nhiêu cột.
  await page.getByRole('button', { name: 'Hiện 7 cột phí trống', pressed: false }).waitFor();
  assert.deepEqual([await page.locator('.ledger-head th.fee-h').allInnerTexts(), await page.locator('.ledger-book.fee-over').count()], [['Khác'], 0]);
  await page.getByRole('button', { name: 'Hiện 7 cột phí trống', pressed: false }).click();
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
  await page.getByRole('button', { name: 'Hiện 7 cột phí trống', pressed: true }).click();
  await page.getByRole('button', { name: 'Hiện 7 cột phí trống', pressed: false }).waitFor();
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
  // Số container đứng yên ở mép trái khi cuộn ngang, cả tiêu đề lẫn ô (CHUAN-GIAO-DIEN-01 mục 2).
  const pinned = await page.evaluate(() => {
    const left = document.querySelector('.trip-body-scroll').getBoundingClientRect().left;
    return [document.querySelector('.ledger-head th:nth-child(2)'), document.querySelector('.trip-list tr[data-row]').cells[1]].map(cell => Math.round(cell.getBoundingClientRect().left - left));
  });
  assert.deepEqual(pinned, [0, 0]);
  // Nền đặc che cột trôi bên dưới, nhưng dòng đang tích chọn thì ô ghim cùng màu với cả dòng.
  const tones = () => page.evaluate(() => { const row = document.querySelector('.trip-list tr[data-row]'); return [1, 2].map(i => getComputedStyle(row.cells[i]).backgroundColor); });
  assert.equal((await tones())[0], 'rgb(255, 255, 255)');
  await page.locator('.trip-list tr[data-row] .row-pick').first().evaluate(box => box.click());
  const picked = await tones();
  assert.ok(picked[0] === picked[1] && picked[0] !== 'rgb(255, 255, 255)', picked.join(' '));
  await page.locator('.trip-list tr[data-row] .row-pick').first().evaluate(box => box.click());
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
    .filter(td => [td, ...td.children, ...(td.querySelector('.route-in')?.children ?? [])].some(box => box.clientWidth && box.scrollWidth > box.clientWidth)).map(td => td.title));   // rộng 0: năm của ngày trong năm đang xem, cố ý ẩn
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
    [['/api/v7/trips/fees/set', withSaw({ target: { trip_id: 11 }, fee_type_id: 1, amount_vnd: '1200000' }, null)]]);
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
  assert.deepEqual(strip(feePosts(world).at(-1)[1]), withSaw({ target: { trip_id: 11 }, fee_type_id: 1, amount_vnd: null }, '1200000'));
}, world => { world.feeColumns = [1]; }));

// Khoản có ghi chú nằm ở cột riêng: gõ số mới vào ô không được làm mất ghi chú, kể cả sửa tiếp khi lệnh trước còn đang lưu.
test('ô cột riêng: sửa số thì ghi chú của khoản còn nguyên, sửa hai lần liền cũng vậy; Thành tiền = đơn giá + số mới', async () => withPage(async ({ page, world }) => {
  const cell = own(page, 'trip:11', 1), note = page.locator('.fee-drawer .fee-line-note');
  const type = async value => { await cell.click(); await page.locator('.fee-own-input').fill(value); await page.keyboard.press('Enter'); };
  const noteShown = async () => {
    await other(page, 'trip:11').click();
    const value = await note.inputValue();
    await page.locator('.fee-drawer .fee-close').click();
    return value;
  };
  await type('300.000');
  await page.waitForFunction(() => /50\.300\.000/.test(document.querySelector('tr[data-row="trip-11"]')?.innerText ?? ''));
  await settled(page);
  assert.equal(await noteShown(), 'hai ngày');
  await type('350.000');
  await type('400.000');
  await page.waitForFunction(() => /50\.400\.000/.test(document.querySelector('tr[data-row="trip-11"]')?.innerText ?? ''));
  await settled(page);
  assert.equal(await noteShown(), 'hai ngày');
  assert.deepEqual(world.trips.find(trip => trip.id === 11).fee_lines.map(line => [line.fee_type_id, line.amount_vnd, line.note]), [[1, '400000', 'hai ngày']]);
}, world => {
  world.feeColumns = [1];
  Object.assign(world.trips[0], { fee_lines: [{ id: 701, fee_type_id: 1, amount_vnd: '200000', note: 'hai ngày' }], other_fee_vnd: '200000', amount_vnd: '50200000' });
}));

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
    [['/api/v7/trips/fees/set', withSaw({ target: { trip_id: 11 }, fee_type_id: 1, amount_vnd: '450000' }, null)]]);
  await page.waitForFunction(() => /50\.450\.000/.test(document.querySelector('tr[data-row="trip-11"]')?.innerText ?? ''));   // Thành tiền từ server
  // Đường bấm chuột giữ như cũ: ô mở với số đang có, cùng một lệnh khi gõ số mới.
  await cell.click();
  assert.equal(await input.inputValue(), '450.000');
  await input.fill('300.000');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]')?.textContent === '300.000');
  await settled(page);
  assert.deepEqual(strip(feePosts(world).at(-1)[1]), withSaw({ target: { trip_id: 11 }, fee_type_id: 1, amount_vnd: '300000' }, '450000'));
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

test('ô cột riêng gõ phím: dấu trừ mở ô Giảm trừ với số âm; ô chỉ đọc (sổ gốc chưa đơn giá) gõ không mở, không gửi, dòng tổng nêu số đó', async () => withPage(async ({ page, world }) => {
  const discount = own(page, 'trip:11', 8);
  await discount.focus();
  await page.keyboard.press('-');
  assert.equal(await page.locator('td.fee.own[data-fee-target="trip:11"][data-fee-type="8"] .fee-own-input').inputValue(), '-');
  await page.keyboard.type('200000');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"][data-fee-type="8"]')?.textContent === '−200.000');
  await settled(page);
  assert.deepEqual(feePosts(world).map(([path, body]) => [path, strip(body)]),
    [['/api/v7/trips/fees/set', withSaw({ target: { trip_id: 11 }, fee_type_id: 8, amount_vnd: '-200000' }, null)]]);
  // Dòng sổ gốc 21 chưa có đơn giá: ô cột riêng vẫn chỉ đọc, không mở, không gửi. Nó nhận tiêu điểm để số gõ theo đà không mất im lặng (GIA-DON-VI-01).
  await own(page, 'legacy:21', 1).focus();
  await page.keyboard.press('7');
  assert.equal(await page.locator('.fee-own-input').count(), 0);
  assert.match(await page.locator('.trip-foot .odd-extra').innerText(), /^Chưa ghi 7 \(dòng \d+\)$/);
  await settled(page);
  assert.equal(feePosts(world).length, 1);
}, world => { world.feeColumns = [1, 8]; }));

test('khung Chi tiết phụ phí: thêm, đổi loại sang cột riêng, sửa số, xóa; Giảm trừ dương bị chặn tại form', async () => withPage(async ({ page, world }) => {
  await other(page, 'trip:11').click();
  const drawer = page.locator('.fee-drawer');
  await drawer.locator('.fee-close').waitFor();
  assert.match(await drawer.innerText(), /DEMU1234567/);
  assert.equal(await drawer.locator('.fee-lines tbody tr').count(), 0);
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
  assert.deepEqual(strip(feePosts(world)[0][1]), withSaw({ targets: [{ trip_id: 11 }], fee_type_id: 7, amount_vnd: '200000', note: 'lưu bãi' }, null));
  assert.equal(await other(page, 'trip:11').innerText(), '200.000');
  assert.match(await other(page, 'trip:11').getAttribute('aria-label'), /\(1 khoản\)$/);
  // Thành tiền chỉ ở dòng chuyến ngay cạnh, khung không nhắc lại.
  assert.match(await amountOf(page, 'trip-11').innerText(), /50\.200\.000/);
  assert.doesNotMatch(await drawer.innerText(), /Thành tiền/);
  // Đổi loại sang Neo (cột riêng của sổ) → số chuyển qua cột Neo, ô Khác trống.
  await drawer.locator('.fee-line-type').first().selectOption('1');
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]')?.textContent === '200.000');
  await settled(page);
  assert.equal(feePosts(world)[1][0], '/api/v7/trips/fees/replace');
  await settled(page);
  // Đổi loại thì cả hai đường đều không gửi saw (spec lõi mục 4 điểm 11).
  assert.deepEqual({ ...strip(feePosts(world)[1][1]), fee_line_id: 'id' }, { fee_line_id: 'id', fee_type_id: 1, amount_vnd: '200000', note: 'lưu bãi' });
  // Sửa số tại khung: Enter lưu.
  await drawer.locator('.fee-amt').first().click();
  await drawer.locator('.fee-line-amount').fill('350000');
  await drawer.locator('.fee-line-amount').press('Enter');
  await page.waitForFunction(() => document.querySelector('td.fee.own[data-fee-target="trip:11"][data-fee-type="1"]')?.textContent === '350.000');
  // Xóa khoản.
  await drawer.locator('.fee-del').first().click();
  await page.waitForFunction(() => document.querySelector('.fee-drawer .fee-add') && !document.querySelector('.fee-drawer tbody'));
  await settled(page);
  // Xóa một khoản đi /void, một mã, kèm số đã thấy.
  assert.equal(feePosts(world).at(-1)[0], '/api/v7/trips/fees/void');
  assert.deepEqual({ ...strip(feePosts(world).at(-1)[1]), fee_line_id: 'id' }, withSaw({ fee_line_id: 'id' }, '350000'));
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

const batchAdd = async (page, rows, amount) => {
  for (const row of rows) await page.locator(`.row-pick[data-row-target="${row}"]`).check();
  await page.locator('.fee-batch').click();
  await page.locator('.fee-drawer .fee-add-type').selectOption('4');
  await page.locator('.fee-drawer .fee-add-amount').fill(amount);
  await page.keyboard.press('Enter');
};
test('tích đúng một chuyến rồi thêm bằng nút nhiều chuyến: số đó đi lõi, kèm số đã thấy', async () => withPage(async ({ page, world }) => {
  await batchAdd(page, ['trip:11'], '300000');
  await page.waitForFunction(() => !document.querySelector('.row-bar'));
  await settled(page);
  assert.deepEqual(feePosts(world).map(([path, body]) => [path, strip(body)]),
    [['/api/v7/trips/fees/add', withSaw({ targets: [{ trip_id: 11 }], fee_type_id: 4, amount_vnd: '300000' }, null)]]);
  assert.match(await page.locator('.live-notice').innerText(), /Đã thêm Bảo hiểm 300\.000 cho 1 chuyến/);
}));
test('một chuyến đã tích, máy chủ từ chối: khung ở lại và nêu khoản đó, dòng tích còn', async () => withPage(async ({ page, world }) => {
  world.failNext = { error: 'FEE_TYPE_INACTIVE', message: 'Loại phí này đã ngừng dùng.' };
  await batchAdd(page, ['trip:11'], '300000');
  await settled(page);
  assert.match(await page.locator('.fee-drawer .fee-refused').innerText(), /Chưa lưu Bảo hiểm 300\.000 cho 1 chuyến: Loại phí này đã ngừng dùng\./);
  assert.equal(await page.locator('.row-pick[data-row-target="trip:11"]').isChecked(), true);
}));

test('dòng sổ gốc lệch phép cộng, khoản thứ hai gõ khi khoản đầu chưa xong: khoản đó cũng đi lõi kèm số đã thấy', async () => withPage(async ({ page, world }) => {
  const release = await holdAdd(page);
  await other(page, 'legacy:22').click();
  await page.locator('.fee-drawer .fee-add-amount').fill('1000000');
  await page.keyboard.press('Enter');
  await page.locator('.fee-confirm .fee-yes').click();
  await page.locator('.fee-drawer .fee-add-amount').fill('2000000');
  await page.keyboard.press('Enter');
  release();
  await settled(page);
  assert.deepEqual(feePosts(world).map(([, body]) => [body.amount_vnd, Boolean(body.saw)]), [['1000000', true], ['2000000', true]]);
}, world => { world.legacy[1].current.counted_vnd = '95000000'; }));

// Chữ gõ ở khung mà chưa được nhận thì không mất im: đóng khung thì câu ở góc nêu, đóng tab thì trang hỏi.
const closes = { 'nút ×': page => page.locator('.fee-drawer .fee-close').click(), Esc: page => page.keyboard.press('Escape') };
for (const [how, close] of Object.entries(closes)) {
  test(`chữ gõ ở khung chưa Enter, đóng bằng ${how}: câu ở góc nêu chữ đó`, async () => withPage(async ({ page, world }) => {
    await other(page, 'trip:11').click();
    assert.equal(await leaving(page), false, 'khung chưa gõ gì thì không hỏi');
    await page.locator('.fee-drawer .fee-add-amount').fill('450000');
    assert.equal(await leaving(page), true, 'còn chữ ở khung thì đóng tab phải hỏi');
    await close(page);
    assert.equal(await page.locator('.fee-drawer').isVisible(), false);
    // Đóng bằng × thì số vào danh sách Chưa lưu, còn tới khi lưu được hay bấm bỏ (HANG-DOI-GIU-SO-01 (1)); Esc giữ câu ngắn.
    const cau = how === 'Esc' ? /Chưa lưu "450000" gõ ở khung phụ phí của / : /Chưa lưu Khác của DEMU1234567 \(450\.000 đ\): nhập lại ô đó\./;
    assert.match(await page.locator('.live-notice').innerText(), cau);
    assert.deepEqual([await leaving(page), feePosts(world).length], [false, 0]);
    if (how === 'Esc') return;
    await priceCell(page, 'legacy-22').focus();
    await page.keyboard.type('41000000');
    await page.keyboard.press('Enter');
    await settled(page);
    assert.equal(world.legacy.find(row => row.id === 22).current.unit_price_vnd, '41000000');
    assert.match(await page.locator('body').innerText(), cau, 'lưu được số khác thì câu vẫn còn');
  }));
}
test('khung nhiều chuyến còn chữ chưa Enter, đóng: nêu chữ đó và số chuyến', async () => withPage(async ({ page }) => {
  for (const row of ['trip:11', 'legacy:22']) await page.locator(`.row-pick[data-row-target="${row}"]`).check();
  await page.locator('.fee-batch').click();
  await page.locator('.fee-drawer .fee-add-amount').fill('450000');
  await page.locator('.fee-drawer .fee-add-note').fill('ghi chú thử');
  assert.equal(await leaving(page), true);
  await page.locator('.fee-drawer .fee-close').click();
  assert.match(await page.locator('.live-notice').innerText(), /Chưa lưu "ghi chú thử" gõ ở khung phụ phí cho 2 chuyến\. Chưa lưu Khác của DEMU1234567 \(450\.000 đ\), Khác của OLDU0000002 \(450\.000 đ\): nhập lại các ô đó\./);
}));

test('BO-KHOA-THANG-01: tháng máy thấy khóa vẫn gõ được phụ phí; dòng chưa đơn giá chỉ xem',async () => withPage(async ({ page, world }) => {
  await other(page, 'legacy:21').click();
  assert.match(await page.locator('.fee-drawer .fee-info').innerText(), /chưa có đơn giá/);
  assert.equal(await page.locator('.fee-drawer .fee-add').count(), 0);
  await page.locator('.fee-drawer .fee-close').click();
  // Dòng chưa đơn giá vẫn tích được để xóa nhưng không vào lô phụ phí.
  assert.equal(await page.locator('.row-more[data-more="legacy:21"]').getAttribute('data-fee'), null);
  // SO-GON-07: tháng cũ ẩn cột riêng trống; mở lại thì gõ vào ô như tháng này.
  assert.equal(await own(page, 'trip:11', 1).count(), 0);
  await page.getByRole('button', { name: 'Hiện 1 cột phí trống', pressed: false }).click();
  await own(page, 'trip:11', 1).click();
  await page.locator('.fee-own-input').fill('300000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(feePosts(world).map(([path, body]) => [path, body.target, body.amount_vnd]), [['/api/v7/trips/fees/set', { trip_id: 11 }, '300000']]);
  await other(page, 'legacy:22').click();
  assert.equal(await page.locator('.fee-drawer .fee-add').count(), 1);
  assert.doesNotMatch(await page.locator('.fee-drawer').innerText(), /khóa/);
}, world => { world.feeColumns = [1]; world.todayMonth = '2026-10-01'; world.locks = [{ month: '2026-09-01', locked: true }]; }));

// Ô cột riêng của dòng đó thì hỏi tại ô (test-so-khach-v7-phi-roi-o-browser.js); khung Khác vẫn hỏi bằng hộp.
test('dòng sổ gốc có Thành tiền khác đơn giá + phụ phí, thêm khoản ở khung Khác: hỏi lại với số trước → sau; Enter không bấm luôn Ghi', async () => withPage(async ({ page, world }) => {
  const add = async () => { await page.locator('.fee-drawer .fee-add-amount').fill('1000000'); await page.keyboard.press('Enter'); };
  await page.locator('td.fee-other[data-fee-target="legacy:22"]').click();
  await add();
  const box = page.locator('.fee-confirm');
  await box.locator('.fee-yes').waitFor();
  assert.match(await box.innerText(), /OLDU0000002: Thành tiền đang là 95\.000\.000 → 94\.000\.000 \(−1\.000\.000\)/);
  await settled(page);
  assert.equal(feePosts(world).length, 0, 'Enter vừa gửi khoản không được bấm Ghi');
  await box.locator('.fee-no').click();
  await settled(page);
  assert.equal(feePosts(world).length, 0);
  await add();
  await box.locator('.fee-yes').click();
  await settled(page);
  assert.deepEqual([feePosts(world).length, world.legacy[1].current.counted_vnd], [1, '94000000']);
}, world => { world.legacy[1].current.counted_vnd = '95000000'; }));

// ---- COT-PHU-PHI-02: bộ cột phụ phí dùng chung mọi sổ, đổi ở tên cột (so-khach-v7-cot-phi-ui.js) ----
// Sổ giả: cột Neo, Ghép; chuyến 11 có khoản Ghép 500.000 và Bảo hiểm 200.000 (Bảo hiểm chưa có cột nên nằm trong Khác).
const someFees = world => {
  world.feeColumns = [1, 3];
  Object.assign(world.trips[0], { fee_lines: [{ id: 701, fee_type_id: 3, amount_vnd: '500000', note: null },
    { id: 702, fee_type_id: 4, amount_vnd: '200000', note: null }], other_fee_vnd: '700000', amount_vnd: '50700000' });
};
const heads = page => page.locator('.ledger-head th.fee-h').evaluateAll(list => list.map(th => th.textContent));
const headsAre = (page, names) => page.waitForFunction(want => JSON.stringify([...document.querySelectorAll('.ledger-head th.fee-h')]
  .map(th => th.textContent)) === JSON.stringify(want), names);
const toastText = page => page.locator('.cn-toast .live-notice').innerText();
const columnPosts = world => world.catalogRequests.filter(body => 'fee_type_ids' in body).map(({ idempotency_key: _key, ...rest }) => rest);
// Chờ tên cột loại `id` có mặt và là (hay không là) cột riêng; lúc sổ đang vẽ lại thì nút có thể chưa có.
const bookColumnIs = (page, id, want) => page.waitForFunction(([type, book]) =>
  document.querySelector(`.fee-col-menu[data-fee-type="${type}"]`)?.classList.contains('is-book') === book, [id, want]);
// Lệnh cột riêng của sổ (COT-PHU-PHI-03) là lệnh sổ: gắn khách, mang version sổ; trả danh sách cột riêng gửi đi.
const bookPosts = world => world.requests.filter(request => request.path === '/api/v7/books/fee-columns').map(({ body }) => {
  assert.equal(body.customer_id, 1);
  assert.equal(typeof body.expected_version, 'number');
  return body.fee_type_ids;
});
// Menu cột (MENU-COT-01): từng nhóm là [nhãn, ...mục]; số ở mép phải sau dấu "|".
const menuGroups = page => page.locator('.cn-menu .cn-menu-group').evaluateAll(list => list.map(group => [
  [...group.querySelectorAll('.cn-menu-label span')].map(span => span.textContent).join(' | '),
  ...[...group.querySelectorAll('.cn-menu-item')].map(item => [...item.querySelectorAll('span')].map(span => span.textContent).join(' | ')
    + (item.getAttribute('aria-disabled') === 'true' ? ' (tắt)' : ''))]));
const MANAGE = ['', 'Quản lý loại phụ phí'];
const pick = (page, label) => page.locator('.cn-menu').getByRole('menuitem', { name: label }).click();
// Hộp hỏi trước khi ẩn, bỏ cột: [tiêu đề, "nhãn: hậu quả"…].
const askText = page => page.locator('.cn-dialog').evaluate(box => [box.querySelector('h2').textContent,
  ...[...box.querySelectorAll('.cn-pair')].map(row => [...row.children].map(cell => cell.textContent).join(': '))]);
const answer = (page, label) => page.locator('.cn-dialog-foot').getByRole('button', { name: label }).click();
const activeText = page => page.evaluate(() => document.activeElement.textContent);
// Cột đang sáng, đọc ngay trong trang lúc nó vừa sáng: chỉ sáng khoảng 2 giây nên gọi trước khi bấm, đợi bấm xong mới đọc thì có thể đã mờ.
const litColumn = async page => (await page.waitForFunction(() => {
  const cells = [...document.querySelectorAll('td.fee-col-lit')];
  return cells.length ? { head: document.querySelector('.ledger-head th.fee-col-lit')?.textContent,
    cells: cells.map(cell => ({ type: cell.dataset.feeType, target: cell.dataset.feeTarget, text: cell.innerText })) } : null;
})).jsonValue();

test('COT-PHU-PHI-02: tên cột phí mở menu "Áp dụng cho mọi sổ"; dời, ẩn (hỏi trước), thêm cột; Hoàn tác gửi lại bộ cũ', async () => withPage(async ({ page, world }) => {
  await page.locator('.fee-col-menu').first().waitFor();
  assert.deepEqual(await heads(page), ['Neo', 'Ghép', 'Khác']);
  assert.equal(await page.locator('th.fee-h .fee-col-menu').count(), 2, 'cột Khác không có menu');
  // Dời Neo sang phải: ở đầu nên "Dời sang trái" tắt; mở menu thì đứng ở mục bật đầu tiên.
  const neo = page.locator('.fee-col-menu[data-fee-type="1"]');
  await neo.click();
  const pop = page.locator('.cn-menu[role="menu"]');
  assert.equal(await pop.getAttribute('aria-label'), 'Cột Neo');
  assert.deepEqual(await menuGroups(page), [['Áp dụng cho mọi sổ', 'Dời sang trái (tắt)', 'Dời sang phải', 'Ẩn cột…'], MANAGE]);
  assert.equal(await neo.getAttribute('aria-expanded'), 'true');
  assert.equal(await activeText(page), 'Dời sang phải');
  assert.equal(await pop.getByRole('menuitem', { name: 'Quản lý loại phụ phí' }).getAttribute('href'), '/loai-phu-phi.html');
  const moved = litColumn(page);
  await page.keyboard.press('Enter');
  await headsAre(page, ['Ghép', 'Neo', 'Khác']);
  await settled(page);
  assert.equal(await toastText(page), 'Đã dời cột Neo sang phải ở mọi sổ.');
  // Sổ vẽ lại sau khi lưu: tiêu điểm về tên cột vừa dời (nút mới), không rơi về đầu trang.
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.feeType), '1', 'tiêu điểm về tên cột vừa dời');
  const lit = await moved;
  assert.equal(lit.head, 'Neo', 'cột vừa dời sáng lên');
  assert.ok(lit.cells.length > 0 && lit.cells.every(cell => cell.type === '1'));
  // Sáng khoảng 2 giây rồi thôi, trong khi thông báo và nút Hoàn tác còn đó; sổ vẽ lại không sáng lần nữa.
  await page.waitForFunction(() => !document.querySelector('.fee-col-lit'));
  assert.equal(await page.locator('.cn-toast-action').isVisible(), true, 'cột thôi sáng mà vẫn hoàn tác được');
  // Hoàn tác: gửi lại bộ cũ, mang bộ đang thấy; cột không sáng.
  await page.locator('.cn-toast-action').click();
  await headsAre(page, ['Neo', 'Ghép', 'Khác']);
  await settled(page);
  assert.equal(await toastText(page), 'Đã hoàn tác.');
  assert.equal(await page.locator('.fee-col-lit').count(), 0);
  // Ẩn Ghép: menu không nói tiền; hộp hỏi nói 500.000 sang cột Khác, tổng không đổi. Thôi hay Esc thì không gửi gì, tiêu điểm về tên cột.
  const ghep = page.locator('.fee-col-menu[data-fee-type="3"]'), sent = world.catalogRequests.length;
  for (const leave of [() => answer(page, 'Thôi'), () => page.keyboard.press('Escape')]) {
    await ghep.click();
    assert.deepEqual(await menuGroups(page), [['Áp dụng cho mọi sổ', 'Dời sang trái', 'Dời sang phải (tắt)', 'Ẩn cột…'], MANAGE]);
    await pick(page, 'Ẩn cột…');
    assert.deepEqual(await askText(page), ['Ẩn cột Ghép ở mọi sổ?', 'Sổ này, tháng 9/2026: 500.000 đ → cột Khác',
      'Sổ khác: Cũng gộp vào cột Khác', 'Tổng tiền, số nợ: Không đổi']);
    assert.equal(await activeText(page), 'Thôi', 'Enter lỡ tay không ẩn cột');
    await leave();
    await page.locator('.cn-dialog').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.feeType), '3', 'thoát hộp hỏi: tiêu điểm về tên cột');
  }
  assert.equal(world.catalogRequests.length, sent);
  await ghep.click();
  await pick(page, 'Ẩn cột…');
  const hidden = litColumn(page);
  await answer(page, 'Ẩn ở mọi sổ');
  await headsAre(page, ['Neo', 'Khác']);
  await settled(page);
  assert.equal(await toastText(page), 'Đã ẩn cột Ghép ở mọi sổ. 500.000 đ của Ghép nay nằm trong cột Khác.');
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'fee-col-add', 'ẩn cột: tiêu điểm về dấu + cạnh cột Khác');
  assert.equal((await hidden).cells.find(cell => cell.target === 'trip:11')?.text, '700.000', 'cột Khác vừa nhận tiền sáng lên');
  // Dấu + cạnh chữ Khác (COT-PHI-CANH-KHAC-01): thêm cột cho sổ này. Loại đang có tiền trong cột Khác đứng trước, nhiều tiền trước; loại chưa
  // có khoản nào là nút nhỏ; loại hệ thống (Khác, Giảm trừ, Phụ phí ban đầu) không có.
  await page.locator('.fee-col-add').click();
  assert.deepEqual(await menuGroups(page), [['Tách khỏi cột Khác', 'Ghép | 500.000 đ', 'Bảo hiểm | 200.000 đ'], ['Thêm cột trống', 'Điện', '+ Loại mới…']]);
  await pick(page, /Bảo hiểm/);
  await headsAre(page, ['Neo', 'Bảo hiểm', 'Khác']);
  await settled(page);
  assert.equal(await toastText(page), 'Đã thêm cột Bảo hiểm cho sổ này: 200.000 đ tách khỏi cột Khác.');
  assert.equal(await own(page, 'trip:11', 4).innerText(), '200.000');
  assert.equal(await page.locator('.fee-col-menu.is-book[data-fee-type="4"]').count(), 1, 'cột vừa thêm là cột riêng của sổ');
  // Lệnh bộ chung không gắn khách, không version sổ; mỗi lệnh mang bộ người gửi đang thấy. Thêm cột là lệnh sổ.
  assert.deepEqual(columnPosts(world), [
    { expected_fee_type_ids: [1, 3], fee_type_ids: [3, 1] }, { expected_fee_type_ids: [3, 1], fee_type_ids: [1, 3] },
    { expected_fee_type_ids: [1, 3], fee_type_ids: [1] }]);
  assert.equal(world.catalogRequests.some(body => 'customer_id' in body || 'expected_version' in body), false);
  assert.deepEqual(bookPosts(world), [[4]]);
  assert.deepEqual(world.feeColumns, [1], 'bộ chung không đổi khi thêm cột cho sổ');
}, someFees));

test('MENU-COT-01: menu của cột nào cũng chỉ nói việc, không mang tên cột; hộp hỏi và lệnh gửi đi đúng cột vừa bấm; menu cột cuối không ra khỏi màn', async () => withPage(async ({ page, world }) => {
  await page.locator('.fee-col-menu').first().waitFor();
  const columns = await page.locator('.ledger-head .fee-col-menu').evaluateAll(list => list.map(button => [button.dataset.feeType, button.textContent]));
  assert.equal(columns.length, 7);
  const typeNames = world.feeTypes.map(type => type.name);
  for (const [id, name] of columns) {
    await page.locator(`.fee-col-menu[data-fee-type="${id}"]`).click();
    const { text, inside } = await page.locator('.cn-menu').evaluate(el => { const at = el.getBoundingClientRect(), root = document.documentElement;
      return { text: [...el.querySelectorAll('.cn-menu-item')].map(item => item.textContent), inside: at.left >= 8 && at.right <= root.clientWidth - 8 && at.top >= 8 && at.bottom <= root.clientHeight - 8 }; });
    assert.deepEqual(text, ['Dời sang trái', 'Dời sang phải', 'Ẩn cột…', 'Quản lý loại phụ phí'], name);
    assert.deepEqual(typeNames.filter(type => text.some(label => label.includes(type))), [], `menu cột ${name} nhắc tên một loại phí`);
    assert.equal(inside, true, `menu cột ${name} ra khỏi màn`);
    await pick(page, 'Ẩn cột…');
    assert.deepEqual((await askText(page)).slice(0, 2), [`Ẩn cột ${name} ở mọi sổ?`, 'Sổ này, tháng 9/2026: 12.000.000 đ → cột Khác']);
    await answer(page, 'Thôi');
    await page.locator('.cn-dialog').waitFor({ state: 'detached' });
  }
  assert.deepEqual(columnPosts(world), [], 'Thôi thì không gửi gì');
  const [id, name] = columns[3], before = [...world.feeColumns];
  await page.locator(`.fee-col-menu[data-fee-type="${id}"]`).click();
  await pick(page, 'Ẩn cột…');
  await answer(page, 'Ẩn ở mọi sổ');
  await headsAre(page, [...columns.filter(column => column[0] !== id).map(column => column[1]), 'Khác']);
  await settled(page);
  assert.equal(await toastText(page), `Đã ẩn cột ${name} ở mọi sổ. 12.000.000 đ của ${name} nay nằm trong cột Khác.`);
  assert.deepEqual(columnPosts(world), [{ expected_fee_type_ids: before, fee_type_ids: before.filter(type => type !== Number(id)) }]);
}, wideBook));

test('COT-PHU-PHI-03: cột riêng của sổ gạch đứt dưới tên; menu "chỉ sổ này" dời, bỏ, Dùng cho mọi sổ; Hoàn tác trả đúng chỗ', async () => withPage(async ({ page, world }) => {
  await page.locator('.fee-col-menu').first().waitFor();
  assert.deepEqual(await heads(page), ['Neo', 'Ghép', 'Bảo hiểm', 'Điện', 'Khác'], 'cột riêng đứng sau bộ chung');
  assert.deepEqual(await page.locator('.fee-col-menu.is-book').evaluateAll(list => list.map(button => button.dataset.feeType)), ['4', '2']);
  assert.equal(await page.locator('.fee-col-menu.is-book .fee-col-name').first().evaluate(el => getComputedStyle(el).textDecorationStyle), 'dashed');
  assert.match(await page.locator('.fee-col-menu[data-fee-type="4"]').getAttribute('title'), /chỉ sổ này/);
  // Menu cột riêng: dời trong các cột riêng (Bảo hiểm đứng đầu nhóm nên không dời trái được qua cột chung).
  await page.locator('.fee-col-menu[data-fee-type="4"]').click();
  assert.deepEqual(await menuGroups(page), [['Chỉ sổ này', 'Dời sang trái (tắt)', 'Dời sang phải', 'Bỏ cột…'], ['', 'Dùng cho mọi sổ'], MANAGE]);
  await pick(page, 'Dời sang phải');
  await headsAre(page, ['Neo', 'Ghép', 'Điện', 'Bảo hiểm', 'Khác']);
  await settled(page);
  assert.equal(await toastText(page), 'Đã dời cột Bảo hiểm sang phải ở sổ này.');
  // Bỏ khỏi sổ này: tiền sang cột Khác, Hoàn tác trả cột về chỗ cũ.
  await page.locator('.fee-col-menu[data-fee-type="4"]').click();
  await pick(page, 'Bỏ cột…');
  assert.deepEqual(await askText(page), ['Bỏ cột Bảo hiểm khỏi sổ này?', 'Sổ này, tháng 9/2026: 200.000 đ → cột Khác', 'Tổng tiền, số nợ: Không đổi']);
  await answer(page, 'Bỏ khỏi sổ này');
  await headsAre(page, ['Neo', 'Ghép', 'Điện', 'Khác']);
  await settled(page);
  assert.equal(await toastText(page), 'Đã bỏ cột Bảo hiểm khỏi sổ này. 200.000 đ của Bảo hiểm nay nằm trong cột Khác.');
  assert.equal(await other(page, 'trip:11').innerText(), '200.000');
  await page.locator('.cn-toast-action').click();
  await headsAre(page, ['Neo', 'Ghép', 'Điện', 'Bảo hiểm', 'Khác']);
  await settled(page);
  // Dùng cho mọi sổ: Điện vào cuối bộ chung, thôi là cột riêng; Hoàn tác trả bộ chung rồi trả cột riêng của sổ.
  await page.locator('.fee-col-menu[data-fee-type="2"]').click();
  await pick(page, 'Dùng cho mọi sổ');
  await bookColumnIs(page, 2, false);
  await settled(page);
  assert.equal(await toastText(page), 'Đã dùng cột Điện cho mọi sổ.');
  assert.deepEqual(world.feeColumns, [1, 3, 2]);
  assert.deepEqual(await heads(page), ['Neo', 'Ghép', 'Điện', 'Bảo hiểm', 'Khác']);
  await page.locator('.cn-toast-action').click();
  // Giữa hai lệnh hoàn tác, sổ có thể vẽ lại một nhịp không có cột Điện (bộ chung đã trả, cột riêng chưa trả).
  await bookColumnIs(page, 2, true);
  await settled(page);
  assert.equal(await toastText(page), 'Đã hoàn tác.');
  assert.deepEqual([world.feeColumns, world.bookColumns], [[1, 3], [2, 4]]);
  assert.deepEqual(columnPosts(world), [{ expected_fee_type_ids: [1, 3], fee_type_ids: [1, 3, 2] }, { expected_fee_type_ids: [1, 3, 2], fee_type_ids: [1, 3] }]);
  assert.deepEqual(bookPosts(world), [[2, 4], [2], [2, 4], [2, 4]]);
}, world => { someFees(world); world.bookColumns = [4, 2]; }));

test('COT-PHU-PHI-03: loại vừa được người khác đưa vào bộ chung thì lệnh cột riêng bị từ chối, sổ tải bộ mới', async () => withPage(async ({ page, world }) => {
  await page.locator('.fee-col-menu.is-book').first().waitFor();
  world.feeColumns = [1, 3, 4];   // máy khác vừa Dùng cho mọi sổ cột Bảo hiểm; trang này còn thấy nó là cột riêng
  await page.locator('.fee-col-menu[data-fee-type="4"]').click();
  await pick(page, 'Dời sang phải');
  await bookColumnIs(page, 4, false);
  await settled(page);
  assert.match(await toastText(page), /Bộ cột phụ phí vừa được người khác đổi/);
  assert.deepEqual(await heads(page), ['Neo', 'Ghép', 'Bảo hiểm', 'Điện', 'Khác']);
  assert.deepEqual(world.bookColumns, [4, 2], 'cột riêng của máy chủ giữ nguyên');
  assert.equal(await page.locator('.cn-toast-action').isVisible(), false, 'lệnh bị từ chối không có Hoàn tác');
}, world => { someFees(world); world.bookColumns = [4, 2]; }));

test('COT-PHU-PHI-02: menu cột đi bằng phím, Esc trả về tên cột; tháng cũ dời qua cột đang hiện; người dùng thường không có mục Quản lý loại phụ phí', async () => withPage(async ({ page, world }) => {
  await page.locator('.fee-col-menu').first().waitFor();
  // Tháng cũ ẩn cột trống: thấy Neo, Ghép (Điện trống ẩn). Dời Ghép sang trái là qua Neo, không chỉ qua Điện đang ẩn.
  assert.deepEqual(await heads(page), ['Neo', 'Ghép', 'Khác']);
  const ghep = page.locator('.fee-col-menu[data-fee-type="3"]');
  await ghep.focus();
  await page.keyboard.press('Enter');
  const pop = page.locator('.cn-menu[role="menu"]');
  await pop.waitFor();
  // Dời sang phải đang tắt nên mũi tên bỏ qua; đi vòng ở hai đầu; Home, End.
  for (const [key, text] of [[null, 'Dời sang trái'], ['ArrowDown', 'Ẩn cột…'], ['ArrowDown', 'Quản lý loại phụ phí'], ['ArrowDown', 'Dời sang trái'],
    ['ArrowUp', 'Quản lý loại phụ phí'], ['Home', 'Dời sang trái'], ['End', 'Quản lý loại phụ phí']]) {
    if (key) await page.keyboard.press(key);
    assert.equal(await activeText(page), text, key ?? 'mở bằng Enter');
  }
  await page.keyboard.press('Escape');
  await pop.waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.feeType), '3', 'Esc trả tiêu điểm về tên cột');
  assert.equal(await ghep.getAttribute('aria-expanded'), 'false');
  // Bấm ra ngoài thì đóng, không gửi gì.
  await ghep.click();
  await pop.waitFor();
  await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await pop.waitFor({ state: 'detached' });
  await ghep.click();
  // Bảng tự cuộn (sổ vẽ lại đặt lại chỗ cuộn) khi nút còn trên màn: menu không tự đóng, vẫn nằm dưới nút.
  await page.evaluate(() => document.querySelector('.trip-body-scroll, .ledger').dispatchEvent(new Event('scroll')));
  assert.equal(await pop.count(), 1, 'cuộn bảng làm menu tự đóng');
  const [button, menu] = [await ghep.boundingBox(), await pop.boundingBox()];
  assert.ok(Math.abs(menu.y - (button.y + button.height + 4)) < 2 || Math.abs(menu.y + menu.height + 4 - button.y) < 2, 'menu sát nút');
  await pick(page, 'Dời sang trái');
  await headsAre(page, ['Ghép', 'Neo', 'Khác']);
  await settled(page);
  assert.deepEqual(columnPosts(world), [{ expected_fee_type_ids: [1, 2, 3], fee_type_ids: [3, 1, 2] }]);
  // QUYEN-01: người dùng thường đổi được cột nhưng không có lối sang danh mục ở Quản trị.
  await page.evaluate(() => { document.documentElement.dataset.role = 'user'; });
  await page.locator('.fee-col-add').click();
  assert.deepEqual(await menuGroups(page), [['Thêm cột trống', 'Bảo hiểm', '+ Loại mới…']]);
}, world => {
  world.feeColumns = [1, 2, 3];
  world.todayMonth = '2026-10-01';
  world.trips[0].fee_lines = [{ id: 701, fee_type_id: 1, amount_vnd: '100000', note: null }, { id: 702, fee_type_id: 3, amount_vnd: '500000', note: null }];
}));

test('COT-PHU-PHI-02: người khác vừa đổi bộ cột thì lệnh bị từ chối, sổ tải bộ mới, không có Hoàn tác', async () => withPage(async ({ page, world }) => {
  await page.locator('.fee-col-menu').first().waitFor();
  world.feeColumns = [1, 2, 3];   // máy khác vừa thêm Điện; trang này còn thấy [1, 3]
  await page.locator('.fee-col-menu[data-fee-type="1"]').click();
  await pick(page, 'Ẩn cột…');
  assert.deepEqual(await askText(page), ['Ẩn cột Neo ở mọi sổ?', 'Sổ này, tháng 9/2026: Cột trống', 'Sổ khác: Cũng gộp vào cột Khác', 'Tổng tiền, số nợ: Không đổi']);
  await answer(page, 'Ẩn ở mọi sổ');
  await headsAre(page, ['Neo', 'Điện', 'Ghép', 'Khác']);
  await settled(page);
  assert.match(await toastText(page), /Bộ cột phụ phí vừa được người khác đổi/);
  assert.deepEqual(world.feeColumns, [1, 2, 3], 'bộ của máy chủ giữ nguyên');
  assert.deepEqual(columnPosts(world), [{ expected_fee_type_ids: [1, 3], fee_type_ids: [3] }]);
  assert.equal(await page.locator('.cn-toast-action').isVisible(), false, 'lệnh bị từ chối không có Hoàn tác');
}, someFees));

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
  // Xóa một khoản đi lệnh void (mang số đã thấy), xóa nhiều khoản một lượt đi void-many: giữ cả hai.
  await page.route(url => /^\/api\/v7\/trips\/fees\/void(-many)?$/.test(url.pathname), async route => { await gate; await route.continue(); });
  return release;
}
const voids = world => feePosts(world).filter(([path]) => /\/void(-many)?$/.test(path)).map(([, body]) => [body.fee_line_ids ?? body.fee_line_id, body.expected_version]);
async function dragCells(page, from, to) {
  const center = async locator => { await locator.scrollIntoViewIfNeeded(); const box = await locator.boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  await page.mouse.move(...await center(from));
  await page.mouse.down();
  await page.mouse.move(...await center(to), { steps: 6 });
  await page.mouse.up();
}
const dash = locator => locator.locator('.fee-sum').count();

for (const key of ['Delete', 'Backspace']) {
  test(`chọn vùng ô phụ phí rồi ${key}: hỏi một câu; đồng ý thì mọi khoản mất ngay trong một lệnh`, async () => withPage(async ({ page, world }) => {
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
    assert.deepEqual(voids(world), [[[501, 701, 702], 1]]);
    assert.equal(await page.locator('tr[data-row="trip-11"] > td:last-child').innerText(), '50.000.000');
  }, twoOther));
}

// XOA-PHI-MOT-LENH-01: trước 23/12/2026 mỗi khoản một lệnh, một lần vẽ lại sổ và một dòng Lịch sử (118 khoản mất hơn nửa phút).
const manyFees = count => world => {
  const [first] = world.trips;
  const line = id => [{ id, fee_type_id: 7, amount_vnd: '880000', note: null }];
  world.trips = Array.from({ length: count }, (_, n) => ({ ...first, id: 100 + n, container: `DEMU${String(2000000 + n)}`,
    other_fee_vnd: '880000', amount_vnd: '50880000', fee_lines: line(900 + n) }));
};
const selectFees = page => page.evaluate(() => {
  const cells = [...document.querySelectorAll('td.fee-other[data-fee-target^="trip:"]')];
  cells.forEach(cell => cell.classList.add('cell-range'));
  cells[0].focus();
  const app = document.querySelector('#app');
  window.redraws = 0;
  new MutationObserver(list => { if (list.some(change => change.target === app)) window.redraws += 1; }).observe(app, { childList: true });
});

test('xóa nhiều khoản: một lệnh, sổ vẽ lại một lần; Lịch sử một dòng, mở ra thấy đủ từng khoản', async () => withPage(async ({ page, world }) => {
  const release = await holdVoid(page);
  await selectFees(page);
  await page.keyboard.press('Delete');
  await page.locator('.fee-confirm').getByRole('button', { name: 'Xóa 12 khoản' }).click();
  await page.waitForFunction(() => !document.querySelector('td.fee-other[data-fee-target^="trip:"] .fee-sum'));
  assert.equal(await page.evaluate(() => window.redraws), 1, 'mỗi khoản một lần vẽ lại cả sổ');
  release();
  await settled(page);
  assert.deepEqual(voids(world), [[Array.from({ length: 12 }, (_, n) => 900 + n), 1]]);
  assert.equal(world.events.filter(event => event.kind === 'void_trip_fee').length, 1);
  await page.locator('.page-more > summary').click();
  await page.locator('.history-toggle').click();
  const entry = page.locator('#history-panel .history-items > li').first();
  await entry.waitFor();
  assert.match(await entry.innerText(), /Xóa khoản phụ phí 12 khoản ở 12 chuyến, tổng 10\.560\.000/);
  const rest = entry.locator('details');
  assert.equal(await rest.locator('li').first().isVisible(), false, 'danh sách dài gập sẵn');
  await rest.locator('summary').click();
  const listed = await rest.locator('li').allInnerTexts();
  assert.equal(listed.length, 12);
  assert.deepEqual([listed[0], listed[11]], ['DEMU2000000: Khác 880.000 → —', 'DEMU2000011: Khác 880.000 → —']);
}, manyFees(12)));

test('xóa nhiều khoản mà máy chủ từ chối: không khoản nào mất, trang nói rõ', async () => withPage(async ({ page, world }) => {
  await page.route(url => url.pathname === '/api/v7/trips/fees/void-many', route => route.fulfill({ status: 409, contentType: 'application/json',
    body: JSON.stringify({ error: 'FEE_LINE_NOT_FOUND', message: 'Không tìm thấy khoản phụ phí. Tải lại sổ.' }) }));
  await selectFees(page);
  await page.keyboard.press('Delete');
  await page.locator('.fee-confirm').getByRole('button', { name: 'Xóa 3 khoản' }).click();
  await page.waitForFunction(() => /Chưa lưu lệnh xóa 3 khoản phụ phí: Không tìm thấy/.test(document.body.innerText));
  await settled(page);
  assert.equal(await page.locator('td.fee-other[data-fee-target^="trip:"] .fee-sum').count(), 3);
  assert.equal(world.events.filter(event => event.kind === 'void_trip_fee').length, 0);
}, manyFees(3)));

test('xóa quá 500 khoản: chia lệnh theo giới hạn của máy chủ, không báo lỗi', async () => withPage(async ({ page, world }) => {
  await other(page, 'trip:11').focus();
  await page.keyboard.press('Delete');
  await page.locator('.fee-confirm').getByRole('button', { name: 'Xóa 501 khoản' }).click();
  await settled(page);
  assert.deepEqual(voids(world).map(([ids, at]) => [ids.length, at]), [[500, 1], [1, 2]]);
  assert.equal(await dash(other(page, 'trip:11')), 0);
}, world => {
  Object.assign(world.trips[0], { other_fee_vnd: '501000', amount_vnd: '50501000',
    fee_lines: Array.from({ length: 501 }, (_, n) => ({ id: 1000 + n, fee_type_id: 7, amount_vnd: '1000', note: null })) });
}));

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

test('khung phụ phí: xóa thì khoản mất ngay, xóa tiếp chuyến sau trong lúc còn đang lưu không báo lỗi', async () => withPage(async ({ page, world }) => {
  const release = await holdVoid(page);
  const drawer = page.locator('.fee-drawer');
  for (const target of ['trip:11', 'trip:12']) {
    await other(page, target).click();
    await drawer.locator('.fee-del').click();
    await page.waitForFunction(() => document.querySelector('.fee-drawer .fee-add') && !document.querySelector('.fee-drawer tbody'));
    assert.equal(await drawer.locator('.fee-error').innerText(), '');
    // Khung vẽ ngay, dòng chuyến vẽ ở nhịp sau (onPatched): chờ, không đọc liền. Lệnh xóa còn bị giữ nên "…" phải hiện.
    await page.waitForFunction(row => document.querySelector(`tr[data-row="${row}"] > td:last-child`)?.textContent.includes('…'), target.replace(':', '-'));
    // Khung che dòng ngay dưới: đóng rồi mới mở chuyến sau, như người dùng.
    if (target === 'trip:11') await drawer.locator('.fee-close').click();
  }
  release();
  await settled(page);
  assert.deepEqual(voids(world), [[701, 1], [702, 2]]);
  assert.deepEqual(feePosts(world).map(([path, body]) => [path, strip(body)]),
    [701, 702].map(fee_line_id => ['/api/v7/trips/fees/void', withSaw({ fee_line_id }, '880000')]));
  await page.waitForFunction(() => /50\.000\.000/.test(document.querySelector('tr[data-row="trip-12"] > td:last-child')?.textContent ?? ''));
}, twoOther));

// KHUNG-PHU-PHI-01: khung là hộp nhỏ cạnh ô Khác.
const manyTrips = world => {
  twoOther(world);
  for (let id = 13; id <= 24; id += 1) world.trips.push({ ...world.trips[0], id, container: `DEMU76543${id}`, event_date: '2026-09-16', fee_lines: [{ id: 690 + id, fee_type_id: 7, amount_vnd: '880000', note: null }] });
};
test('khung phụ phí: mở là gõ được số; ở mọi dòng của màn thấp, khung không che dòng đang sửa; các số tiền thẳng một mép', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  const drawer = page.locator('.fee-drawer');
  for (const id of [11, 14, 17, 20, 24]) {
    const cell = other(page, `trip:${id}`);
    await cell.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await cell.click();
    assert.equal(await page.evaluate(() => document.activeElement.className), 'fee-add-amount');
    const [box, row] = [await drawer.boundingBox(), await cell.locator('xpath=..').boundingBox()];
    assert.ok(box.y >= row.y + row.height || box.y + box.height <= row.y, `chuyến ${id}: khung không đè lên dòng của nó`);
    assert.ok(box.y >= 0 && box.y + box.height <= 560 && box.x >= 0 && box.x + box.width <= 1280, `chuyến ${id}: khung nằm trọn trong màn`);
    await page.keyboard.press('Escape');
    assert.equal(await drawer.isHidden(), true);
  }
  await other(page, 'trip:11').click();
  // Số đã lưu và số đang gõ ở dòng thêm: cùng một mép phải.
  const edges = await drawer.evaluate(node => {
    const range = document.createRange(), input = node.querySelector('.fee-add-amount'), style = getComputedStyle(input);
    range.selectNodeContents(node.querySelector('tbody td.num'));
    return [range.getBoundingClientRect().right, input.getBoundingClientRect().right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth)].map(Math.round);
  });
  assert.equal(edges.length, 2);
  assert.equal(new Set(edges).size, 1, `mép phải của số: ${edges}`);
}, manyTrips));

test('khung phụ phí: bấm ra ngoài thì đóng; còn số chưa lưu thì ở lại và nói rõ; ghi chú đang gõ được lưu', async () => withPage(async ({ page, world }) => {
  const drawer = page.locator('.fee-drawer'), outside = () => page.locator('.ledger-head th').first().click();
  await other(page, 'trip:11').click();
  await outside();
  assert.equal(await drawer.isHidden(), true);
  await other(page, 'trip:11').click();
  await page.keyboard.type('300000');
  await outside();
  assert.equal(await drawer.isVisible(), true);
  assert.match(await drawer.locator('.fee-error').innerText(), /Chưa lưu số vừa gõ/);
  assert.equal(await drawer.locator('.fee-add-amount').inputValue(), '300000');
  await other(page, 'trip:12').evaluate(cell => cell.click());
  assert.match(await drawer.locator('h2').innerText(), /DEMU1234567/, 'không nhảy sang chuyến khác khi còn số chưa lưu');
  assert.equal(feePosts(world).length, 0);
  await page.keyboard.press('Escape');
  assert.equal(await drawer.isHidden(), true);
  await other(page, 'trip:11').click();
  assert.equal(await drawer.locator('.fee-add-amount').inputValue(), '');
  await drawer.locator('.fee-line-note').click();
  await page.keyboard.type('lưu ca');
  await outside();
  assert.equal(await drawer.isHidden(), true);
  await settled(page);
  assert.deepEqual(feePosts(world).map(([path, body]) => [path, strip(body)]),
    [['/api/v7/trips/fees/replace', withSaw({ fee_line_id: 701, fee_type_id: 7, amount_vnd: '880000', note: 'lưu ca' }, '880000')]]);
}, twoOther));

test('khung phụ phí: tên chưa có thì gõ ngay ở cột Loại, Enter thêm loại rồi ghi khoản; tên không vào Ghi chú, dòng kế tiếp về lại Khác', async () => withPage(async ({ page, world }) => {
  const drawer = page.locator('.fee-drawer'), type = drawer.locator('.fee-add-type'), name = drawer.locator('.fee-add-name');
  await other(page, 'trip:11').click();
  await page.keyboard.type('300000');
  await type.selectOption({ label: '+ Thêm loại mới…' });
  assert.equal(await page.evaluate(() => document.activeElement.className), 'fee-add-name');
  assert.equal(await drawer.locator('.fee-add-amount').inputValue(), '300000');
  await page.keyboard.press('Enter');
  assert.match(await drawer.locator('.fee-error').innerText(), /Nhập tên loại mới/);
  assert.equal(world.catalogRequests.length, 0);
  await name.fill('  Phí  cân lại ');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.fee-drawer tbody tr').length === 2);
  await settled(page);
  assert.deepEqual(world.catalogRequests.map(({ name: text, kind }) => ({ text, kind })), [{ text: 'Phí cân lại', kind: 'service' }]);
  const made = world.feeTypes.find(item => item.name === 'Phí cân lại');
  assert.deepEqual(feePosts(world).map(([path, body]) => [path, strip(body)]),
    [['/api/v7/trips/fees/add', withSaw({ targets: [{ trip_id: 11 }], fee_type_id: made.id, amount_vnd: '300000' }, null)]]);
  assert.equal(await drawer.locator('tbody tr').last().locator('.fee-line-type option:checked').innerText(), 'Phí cân lại');
  assert.equal(await type.locator('option:checked').innerText(), 'Khác');
}, twoOther));

test('khung phụ phí: gõ tên đã có (khác dấu, chữ hoa) thì chọn loại đó và chờ Enter, không thêm loại trùng; Esc ở ô tên là quay lại danh sách', async () => withPage(async ({ page, world }) => {
  const drawer = page.locator('.fee-drawer'), type = drawer.locator('.fee-add-type'), name = drawer.locator('.fee-add-name');
  await other(page, 'trip:11').click();
  await drawer.locator('.fee-amt').first().click();
  await page.keyboard.press('Escape');   // thôi sửa một khoản cũng không đóng cả khung
  assert.equal(await drawer.isVisible(), true);
  await drawer.locator('.fee-add-amount').fill('300000');
  await type.selectOption({ label: '+ Thêm loại mới…' });
  await page.keyboard.press('Escape');
  assert.equal(await name.count(), 0);
  assert.equal(await type.locator('option:checked').innerText(), 'Khác');
  assert.equal(await drawer.locator('.fee-add-amount').inputValue(), '300000');
  // Mũi tên trong ô tên: quay lại danh sách với loại đang chọn trước đó, số tiền còn nguyên. Tab từ tên vẫn sang thẳng Số tiền.
  await type.selectOption({ label: 'Neo' });
  await type.selectOption({ label: '+ Thêm loại mới…' });
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'fee-add-amount');
  await drawer.locator('.fee-add-back').click();
  assert.equal(await name.count(), 0);
  assert.equal(await type.locator('option:checked').innerText(), 'Neo');
  assert.equal(await drawer.locator('.fee-add-amount').inputValue(), '300000');
  assert.equal(await drawer.isVisible(), true);
  await type.selectOption({ label: '+ Thêm loại mới…' });
  await name.fill('BAO  hiem');
  await page.keyboard.press('Enter');
  assert.match(await drawer.locator('.fee-error').innerText(), /Đã có loại Bảo hiểm/);
  assert.equal(await type.locator('option:checked').innerText(), 'Bảo hiểm');
  assert.deepEqual([world.catalogRequests.length, feePosts(world).length], [0, 0]);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.fee-drawer tbody tr').length === 2);
  await settled(page);
  assert.equal(world.catalogRequests.length, 0);
  assert.equal(feePosts(world)[0][1].fee_type_id, world.feeTypes.find(item => item.name === 'Bảo hiểm').id);
}, twoOther));

test('khung phụ phí và dấu + Thêm cột phí: còn số chưa lưu thì menu không mở, Enter lưu khoản chứ không thêm cột; lưu rồi thì menu mở như thường', async () => withPage(async ({ page, world }) => {
  const drawer = page.locator('.fee-drawer'), menu = page.locator('.cn-menu'), add = page.locator('.fee-col-add');
  await other(page, 'trip:11').click();
  await page.keyboard.type('300000');
  await add.click();
  assert.equal(await menu.count(), 0);
  assert.match(await drawer.locator('.fee-error').innerText(), /Chưa lưu số vừa gõ/);
  await other(page, 'trip:11').click({ button: 'right' });   // menu ghi chú của ô (GHI-CHU-CHUYEN-01) cũng không mở
  assert.equal(await menu.count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'fee-add-amount');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.fee-drawer tbody tr').length === 2);
  await settled(page);
  assert.deepEqual(feePosts(world).map(([path]) => path), ['/api/v7/trips/fees/add']);
  await add.click();
  assert.equal(await drawer.isHidden(), true);
  await menu.waitFor();
  // Thêm cột cho loại khác: khoản ở ô Khác đứng yên, mở lại khung vẫn đủ hai khoản.
  await menu.locator('.cn-menu-item[data-act="add"]').first().click();
  await settled(page);
  await other(page, 'trip:11').click();
  assert.equal(await drawer.locator('tbody tr').count(), 2);
}, twoOther));

// COT-PHI-CANH-KHAC-01.
const addMenu = async page => { await page.locator('.fee-col-add').click(); await page.locator('.cn-menu').waitFor(); };
test('COT-PHI-CANH-KHAC-01: dấu + nằm trong ô tên cột Khác, không đè chữ, không còn nút ở thanh bảng; menu mở ngay dưới, thẳng mép phải, nằm trong màn', async () => withPage(async ({ page }) => {
  await page.locator('.fee-col-menu').first().waitFor();
  assert.equal(await page.locator('.trip-toolbar .fee-col-add').count(), 0);
  assert.equal(await page.locator('.ledger-head th .fee-col-add').count(), 1);
  assert.equal(await page.locator('.fee-col-add').getAttribute('aria-label'), 'Thêm cột phí');
  // Giãn chữ trên Windows để giống phông DejaVu (rộng hơn Segoe UI) của máy CI Ubuntu.
  if (process.platform === 'win32') await page.addStyleTag({ content: '.ledger-head th.fee-h{letter-spacing:1px}' });
  const head = await page.locator('.ledger-head th:has(.fee-col-add)').evaluate(th => {
    const box = node => { const { left, right, top, bottom, width, height } = node.getBoundingClientRect(); return { left, right, top, bottom, width, height }; };
    return { text: th.textContent, th: box(th), add: box(th.querySelector('.fee-col-add')), icon: box(th.querySelector('svg')), word: box(th.querySelector('span')), next: th.nextElementSibling?.textContent };
  });
  assert.equal(head.text, 'Khác');
  assert.ok(head.add.left >= head.th.left && head.add.top >= head.th.top && head.add.bottom <= head.th.bottom + 0.5, JSON.stringify(head));
  assert.ok(head.icon.right <= head.word.left, `dấu + đè chữ Khác: ${JSON.stringify(head)}`);
  assert.ok(head.add.width >= 28 && head.add.height >= 28, 'đủ chỗ bấm chuột');
  await addMenu(page);
  const at = await page.locator('.cn-menu').evaluate(el => { const { left, right, top, bottom } = el.getBoundingClientRect(); return { left, right, top, bottom, width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }; });
  assert.ok(at.left >= 8 && at.right <= at.width - 8 && at.bottom <= at.height - 8, JSON.stringify(at));
  assert.ok(Math.abs(at.top - head.add.bottom - 4) < 2 && Math.abs(at.right - head.add.right) < 2, `menu dưới dấu +: ${JSON.stringify([at, head.add])}`);
  // Bấm lại dấu + thì đóng.
  await page.locator('.fee-col-add').click();
  assert.equal(await page.locator('.cn-menu').count(), 0);
}, someFees));

test('COT-PHI-CANH-KHAC-01: cột trống vừa thêm luôn hiện, kể cả khi bảng chật phải ẩn các cột trống khác và ở tháng cũ; Hoàn tác thì cột mất', async () => withPage(async ({ page, world }) => {
  await page.locator('.fee-col-add').waitFor();
  // Bề ngang vừa khít sáu cột trống tùy phông của máy (Ubuntu rộng hơn Windows): nới từng 20px tới khi vừa, thêm một cột (ít nhất 60px) là hết chỗ.
  let before = await heads(page);
  for (let width = 1300; before.length < 7 && width <= 1700; width += 20) {
    await page.setViewportSize({ width, height: 720 });
    await reload(page);
    await page.locator('.fee-col-add').waitFor();
    await settled(page);
    before = await heads(page);
  }
  assert.equal(before.length, 7, 'sáu cột trống và cột Khác đang hiện đủ');
  await addMenu(page);
  await pick(page, 'Cân hàng');
  await page.locator('.fee-col-menu.is-book[data-fee-type="20"]').waitFor();
  await settled(page);
  const after = await heads(page), hidden = before.filter(name => !after.includes(name)).length;
  assert.ok(after.includes('Cân hàng'), after.join(', '));
  assert.ok(hidden > 0, 'bài thử phải ở chỗ bảng hết chỗ');
  assert.equal(await toastText(page), `Đã thêm cột Cân hàng cho sổ này. ${hidden} cột trống khác tạm ẩn cho vừa màn.`);
  await page.getByRole('button', { name: `Hiện ${hidden} cột phí trống`, pressed: false }).waitFor();
  // Cột vừa thêm nằm trong khung nhìn, không phải tự kéo ngang đi tìm.
  assert.equal(await page.locator('.fee-col-menu[data-fee-type="20"]').evaluate(node => {
    const at = node.closest('th').getBoundingClientRect(), box = node.closest('.trip-head-scroll')?.getBoundingClientRect() ?? { left: 0, right: document.documentElement.clientWidth };
    return at.left >= box.left - 1 && at.right <= box.right + 1; }), true);
  await page.locator('.cn-toast-action').click();
  await page.locator('.fee-col-menu[data-fee-type="20"]').waitFor({ state: 'detached' });
  await settled(page);
  assert.deepEqual(bookPosts(world), [[20], []]);
  // Tháng cũ ẩn cột trống: cột vừa thêm vẫn hiện, một mình.
  world.todayMonth = '2026-10-01';
  world.version += 1;
  await reload(page);
  await page.locator('.fee-col-add').waitFor();
  assert.deepEqual(await heads(page), ['Khác']);
  await addMenu(page);
  await pick(page, 'Cân hàng');
  await headsAre(page, ['Cân hàng', 'Khác']);
  await settled(page);
  assert.equal(await toastText(page), 'Đã thêm cột Cân hàng cho sổ này.');
}, world => { world.feeColumns = [1, 2, 3, 4, 5, 6]; world.feeTypes.push({ id: 20, name: 'Cân hàng', kind: 'service', sign: 'positive', active: true, system_key: null }); }));

test('COT-PHI-CANH-KHAC-01: + Loại mới: gõ tên rồi Enter là thêm loại và thêm cột; tên đã có thì dùng loại đó; trống hay đã có cột thì báo ngay trong hộp', async () => withPage(async ({ page, world }) => {
  await page.locator('.fee-col-menu').first().waitFor();
  const name = page.locator('.cn-dialog input[name="ten"]'), problem = page.locator('.cn-dialog .cn-error');
  const catalog = () => world.catalogRequests.filter(body => 'name' in body).map(({ name: text, kind }) => [text, kind]);
  await addMenu(page);
  await pick(page, '+ Loại mới…');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'ten');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => /Nhập tên loại mới/.test(document.querySelector('.cn-dialog .cn-error')?.textContent ?? ''));
  await name.fill('neo');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => /Sổ này đã có cột Neo/.test(document.querySelector('.cn-dialog .cn-error')?.textContent ?? ''));
  assert.deepEqual([catalog(), bookPosts(world)], [[], []], 'chưa gửi lệnh nào');
  assert.equal(await problem.count(), 1);
  await name.fill('  Phí  cân lại ');
  await page.keyboard.press('Enter');
  await page.locator('.cn-dialog').waitFor({ state: 'detached' });
  await headsAre(page, ['Neo', 'Ghép', 'Phí cân lại', 'Khác']);
  await settled(page);
  const made = world.feeTypes.find(type => type.name === 'Phí cân lại');
  assert.deepEqual([catalog(), bookPosts(world)], [[['Phí cân lại', 'service']], [[made.id]]]);
  assert.equal(await toastText(page), 'Đã thêm cột Phí cân lại cho sổ này.');
  // Khác dấu, chữ hoa với loại đã có: dùng loại đó, không đẻ loại trùng.
  await addMenu(page);
  await pick(page, '+ Loại mới…');
  assert.equal(await name.inputValue(), '', 'thêm xong thì không giữ nháp');
  await name.fill('BAO HIEM');
  await page.locator('.cn-dialog-foot').getByRole('button', { name: 'Thêm cột' }).click();
  await headsAre(page, ['Neo', 'Ghép', 'Phí cân lại', 'Bảo hiểm', 'Khác']);
  await settled(page);
  assert.equal(catalog().length, 1);
  assert.deepEqual(bookPosts(world).at(-1), [made.id, 4]);
}, someFees));

test('khung phụ phí: chuyến bị xóa khi một khoản đang lưu và khoản kế đang gõ dở: số đang gõ ở lại, khoản không lưu được vẫn được nêu tên', async () => withPage(async ({ page, world }) => {
  let go; const gate = new Promise(done => { go = done; });
  await page.route(url => url.pathname.endsWith('/fees/add'), async route => { await gate; await route.continue(); });
  await other(page, 'trip:11').click();
  const drawer = page.locator('.fee-drawer'), amount = drawer.locator('.fee-add-amount');
  await amount.fill('123000');
  await amount.press('Enter');
  await drawer.locator('.fee-sent').waitFor();
  await amount.fill('456000');
  world.trips.find(trip => trip.id === 11).deleted = true; world.version += 1;
  go();
  await page.waitForFunction(() => /Chưa lưu[^\n]*123\.000/.test(document.body.innerText));
  assert.equal(await amount.inputValue(), '456000');
  assert.equal(await drawer.isVisible(), true);
  await settled(page);
  assert.doesNotMatch(await page.locator('body').innerText(), /đang lưu/);
}));

test('khung phụ phí: đang gõ khoản mới mà sổ vẽ lại vì lệnh trước vừa lưu xong thì số đang gõ và con trỏ còn nguyên', async () => withPage(async ({ page, world }) => {
  const release = await holdVoid(page), drawer = page.locator('.fee-drawer');
  await other(page, 'trip:11').click();
  await drawer.locator('.fee-del').click();
  await page.waitForFunction(() => !document.querySelector('.fee-drawer tbody'));
  await page.keyboard.type('3500');
  release();
  await page.waitForFunction(() => /50\.000\.000/.test(document.querySelector('tr[data-row="trip-11"] > td:last-child')?.textContent ?? ''));
  await page.keyboard.type('00');
  assert.equal(await drawer.locator('.fee-add-amount').inputValue(), '350000');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.fee-drawer tbody'));
  await settled(page);
  assert.deepEqual(strip(feePosts(world).at(-1)[1]), withSaw({ targets: [{ trip_id: 11 }], fee_type_id: 7, amount_vnd: '350000' }, null));
  assert.deepEqual(world.trips[0].fee_lines.map(line => line.amount_vnd), ['350000'], 'khoản gõ sau lệnh xóa của chính mình phải được ghi');
  assert.doesNotMatch(await page.locator('body').innerText(), /Chưa lưu/);
  assert.equal(await drawer.locator('.fee-add-amount').inputValue(), '');
}, twoOther));

// Số đã thấy của khoản mới phải tính theo lệnh xóa còn đang đi: còn mang 880.000 vừa xóa thì máy chủ từ chối khoản gõ lại.
test('khung phụ phí: xóa một khoản rồi gõ khoản cùng loại khi lệnh xóa còn đang ghi: khoản mới vẫn được ghi', async () => withPage(async ({ page, world }) => {
  const release = await holdVoid(page), drawer = page.locator('.fee-drawer');
  await other(page, 'trip:11').click();
  await drawer.locator('.fee-del').click();
  await page.waitForFunction(() => !document.querySelector('.fee-drawer tbody'));
  await page.keyboard.type('350000');
  await page.keyboard.press('Enter');
  release();
  await settled(page);
  assert.deepEqual(world.trips[0].fee_lines.map(line => line.amount_vnd), ['350000']);
  assert.doesNotMatch(await page.locator('body').innerText(), /Chưa lưu/);
}, twoOther));

// NHAP-LIEU-01 mục 8: sổ chỉ có cột Khác, gõ theo hàng. Hàng: 21 (chưa giá), 22, chuyến 11.
const feeAndPrice = world => world.requests.filter(item => /\/fees\/add|\/trips\/price/.test(item.path))
  .map(item => (/fees/.test(item.path) ? ['phí', item.body.targets[0], item.body.amount_vnd] : ['giá', item.body.trip_id, item.body.unit_price_vnd]));
const priceCell = (page, row) => page.locator(`tr[data-row="${row}"] > td[data-field="unit_price_vnd"]`);
const where = page => page.evaluate(() => {
  const el = document.activeElement, cell = el.closest('td'), row = el.closest('tr[data-row]')?.dataset.row;
  return el.closest('.fee-drawer') ? `khung:${el.className}` : `${row}:${cell?.dataset.field}:${el.tagName === 'INPUT' ? el.value : ''}`;
});
const amountBox = page => page.locator('.fee-drawer .fee-add-amount');
async function holdAdd(page) {
  let release;
  const gate = new Promise(done => { release = done; });
  await page.route(url => url.pathname.endsWith('/fees/add'), async route => { await gate; await route.continue(); });
  return release;
}
const typeFee = async page => {
  await other(page, 'legacy:22').focus();
  await page.keyboard.type('304000');
  await page.keyboard.press('Enter');
};

// Gõ theo hàng lúc khoản còn đang lưu, người khác đổi dãy chuyến ngay lúc đó: số đã giữ gõ cho chuyến 12 thì không được vào chuyến khác.
const bonChuyen = world => {
  const [dau] = world.trips;
  world.trips = [11, 12, 13, 14].map(id => ({ ...dau, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}`, fee_lines: [] }));
};
const DOI_HANG = {
  'chuyến kế bị xóa': { lam: world => { world.trips.find(trip => trip.id === 12).deleted = true; world.version += 1; } },
  'có chuyến chen vào ngay sau': { lam: world => {
    world.trips.splice(1, 0, { ...world.trips[0], id: 15, container: 'DEMU0000015', event_date: '2026-09-15', fee_lines: [] });
    world.version += 1;
  } },
  'khoản đang lưu bị từ chối': { lam: world => { world.failNext = { error: 'FEE_TYPE_INACTIVE', message: 'Loại phí này đã ngừng dùng.' }; } },
};
for (const [ten, { lam }] of Object.entries(DOI_HANG)) {
  test(`gõ theo hàng lúc khoản còn đang lưu mà ${ten}: số gõ sau vào khay đúng thứ tự, không lệnh giá nào được gửi`, async () => withPage(async ({ page, world }) => {
    const release = await holdAdd(page);
    await other(page, 'trip:11').focus();
    await page.keyboard.type('20000');
    await page.keyboard.press('Enter');
    await page.keyboard.type('41020000');
    await page.keyboard.press('Tab');
    await page.keyboard.type('30000');
    await page.keyboard.press('Enter');
    await page.keyboard.type('41030000');
    await page.keyboard.press('Enter');
    lam(world);
    release();
    await settled(page);
    await page.waitForTimeout(900);
    await settled(page);
    const khay = (await page.locator('.subtotal-note .odd-extra').innerText()).match(/\d{1,3}(\.\d{3})+/g);
    assert.deepEqual([khay, feeAndPrice(world)], [['41.020.000', '30.000', '41.030.000'], [['phí', { trip_id: 11 }, '20000']]]);
    assert.deepEqual(world.trips.map(trip => [trip.unit_price_vnd, trip.fee_lines.length]).filter(([gia, phi]) => gia !== '50000000' || phi), ten.endsWith('từ chối') ? [] : [['50000000', 1]]);
  }, bonChuyen));
}

// Phím giữ lại gõ lại sau khi sổ đã đọc lại: máy chủ vẫn phải so với số trên màn lúc bấm phím, không đè số đồng nghiệp chưa ai thấy.
// Giữ khoản của chuyến 11 trên đường, gõ liền: giá 12, Tab, phí 12, Enter, giá 13, Enter; đồng nghiệp ghi trong lúc đó.
const goTruocHaiHang = async (page, world, lam) => {
  let release, loai;
  const gate = new Promise(done => { release = done; });
  await page.route(url => url.pathname.endsWith('/fees/add'), async route => { loai ??= route.request().postDataJSON().fee_type_id; await gate; await route.continue(); });
  await other(page, 'trip:11').focus();
  await page.keyboard.type('20000');
  await page.keyboard.press('Enter');
  await page.keyboard.type('41020000');
  await page.keyboard.press('Tab');
  await page.keyboard.type('30000');
  await page.keyboard.press('Enter');
  await page.keyboard.type('41030000');
  await page.keyboard.press('Enter');
  lam(world, loai);
  release();
  await settled(page);
  await page.waitForTimeout(900);
  await settled(page);
};
const sawOf = (world, path) => world.requests.filter(item => item.path.endsWith(path)).map(item => item.body.saw);
const chu = async locator => (await locator.innerText()).replace(/\s+/g, ' ').trim();
const thang9 = vnd => ({ month: '2026-09', ...(vnd === null ? { state: 'missing' } : { state: 'value', vnd }) });

test('gõ theo hàng, đồng nghiệp đổi giá chuyến kế lúc phím còn giữ: ô nói xung đột, giá của họ giữ nguyên, hàng sau vẫn lưu một lần', async () => withPage(async ({ page, world }) => {
  await goTruocHaiHang(page, world, () => { Object.assign(world.trips[1], { unit_price_vnd: '61050000', amount_vnd: '61050000' }); world.version += 1; });
  assert.deepEqual(sawOf(world, '/trips/price'), [thang9('50000000'), thang9('50000000')]);
  assert.deepEqual(world.trips.map(trip => trip.unit_price_vnd), ['50000000', '61050000', '41030000', '50000000']);
  assert.equal(await chu(priceCell(page, 'trip-12')), '41.020.000 chưa lưu · sổ đang có 61.050.000 Ghi số của tôi Giữ số đang có');
  assert.deepEqual(feeAndPrice(world).map(([loai, , so]) => [loai, so]), [['phí', '20000'], ['giá', '41020000'], ['phí', '30000'], ['giá', '41030000']]);
}, bonChuyen));

test('gõ theo hàng, đồng nghiệp ghi phí chuyến kế lúc phím còn giữ: phí gõ trước không cộng thêm vào số chưa ai thấy, giá chuyến sau vào khay', async () => withPage(async ({ page, world }) => {
  await goTruocHaiHang(page, world, (so, loai) => { Object.assign(so.trips[1], { fee_lines: [{ id: 900, fee_type_id: loai, amount_vnd: '99000', note: null }], other_fee_vnd: '99000' }); so.version += 1; });
  assert.deepEqual(sawOf(world, '/fees/add'), [thang9(null), thang9(null)]);
  assert.deepEqual(world.trips[1].fee_lines.map(line => line.amount_vnd), ['99000']);
  assert.deepEqual([world.trips[1].unit_price_vnd, world.trips[2].unit_price_vnd], ['41020000', '50000000']);
  assert.match(await chu(page.locator('.subtotal-note .odd-extra')), /41\.030\.000/);
}, bonChuyen));

test('gõ theo hàng, không ai đổi gì lúc phím còn giữ: cả hai hàng lưu như thường', async () => withPage(async ({ page, world }) => {
  await goTruocHaiHang(page, world, () => {});
  assert.deepEqual(world.trips.map(trip => [trip.unit_price_vnd, trip.fee_lines.map(line => line.amount_vnd)]),
    [['50000000', ['20000']], ['41020000', ['30000']], ['41030000', []], ['50000000', []]]);
  assert.doesNotMatch(await page.locator('body').innerText(), /chưa lưu|Chưa lưu|Chưa vào ô nào/);
}, bonChuyen));

test('bấm ô cột riêng của dòng không nhận phụ phí thì nói lý do, không mở ô nhập', async () => withPage(async ({ page }) => {
  const show = page.getByRole('button', { name: /cột phí trống/, pressed: false });
  if (await show.count()) await show.first().click();
  for (const [target, reason] of [['legacy:21', 'Dòng này chưa có đơn giá'], ['trip:11', 'Chuyến đang CHỜ KIỂM']]) {
    const cell = page.locator(`td.fee.own[data-fee-target="${target}"][data-fee-type="1"]`);
    await cell.click();
    await page.locator('.cn-toast .live-notice', { hasText: reason }).waitFor({ timeout: 3000 });
    assert.equal(await cell.locator('input').count(), 0, target);
  }
}, world => {
  world.feeColumns = [1];
  world.trips[0].status = 'pending_review';
  world.trips[0].review_reason = 'duplicate';
}));

test('sổ chỉ có cột Khác: gõ số ở ô Khác mở khung với số đó, Enter được nhận thì khung đóng và con trỏ sang ô giá chuyến kế', async () => withPage(async ({ page, world }) => {
  await other(page, 'legacy:22').focus();
  await page.keyboard.press('3');
  assert.equal(await amountBox(page).inputValue(), '3', 'chữ số đầu đã nằm trong ô Số tiền');
  await page.keyboard.type('04000');
  await page.keyboard.press('Enter');
  await page.locator('.fee-drawer').waitFor({ state: 'hidden' });
  await settled(page);
  assert.equal(await where(page), 'trip-11:unit_price_vnd:');
  await page.keyboard.type('43000000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(feeAndPrice(world), [['phí', { legacy_row_id: 22 }, '304000'], ['giá', 11, '43000000']]);
}));

test('khoản phí chưa được nhận mà đã gõ giá chuyến kế: chữ số không vào khung, được nhận thì nằm đúng ô giá chuyến kế', async () => withPage(async ({ page, world }) => {
  const release = await holdAdd(page);
  await typeFee(page);
  await page.keyboard.type('43000000');
  assert.equal(await amountBox(page).inputValue(), '', 'khung không nhận chữ nào');
  assert.match(await where(page), /^khung:/, 'chưa được nhận thì chưa đi');
  release();
  await page.locator('.fee-drawer').waitFor({ state: 'hidden' });
  await settled(page);
  assert.equal(await where(page), 'trip-11:unit_price_vnd:43000000');
  assert.equal(feeAndPrice(world).length, 1, 'chưa Enter thì giá chưa ghi');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(feeAndPrice(world).at(-1), ['giá', 11, '43000000']);
}));

test('gõ liền cả hàng kế bằng Tab trong lúc chờ: giá và phí vào đúng chuyến, không gộp', async () => withPage(async ({ page, world }) => {
  const release = await holdAdd(page);
  await priceCell(page, 'legacy-22').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.type('304000');
  await page.keyboard.press('Enter');
  await page.keyboard.type('43000000');
  await page.keyboard.press('Tab');
  await page.keyboard.type('200000');
  await page.keyboard.press('Enter');
  release();
  await page.waitForFunction(() => document.querySelector('td.fee-other[data-fee-target="trip:11"]')?.textContent === '200.000');
  await settled(page);
  assert.deepEqual(feeAndPrice(world), [['phí', { legacy_row_id: 22 }, '304000'], ['giá', 11, '43000000'], ['phí', { trip_id: 11 }, '200000']]);
}));

test('khoản phí bị từ chối: số ở lại khung, con trỏ ở lại, giá gõ trong lúc chờ nêu ở dòng tổng', async () => withPage(async ({ page, world }) => {
  const release = await holdAdd(page);
  await typeFee(page);
  await page.keyboard.type('43000000');
  await page.keyboard.press('Enter');
  world.failNext = { error: 'FEE_TYPE_INACTIVE', message: 'Loại phí này đã ngừng dùng.' };
  release();
  await page.waitForFunction(() => document.querySelector('.fee-add-amount')?.value === '304000');
  await settled(page);
  assert.match(await where(page), /^khung:fee-add-amount/);
  assert.match(await page.locator('.subtotal-note').innerText(), /43\.000\.000/);
  assert.equal(feeAndPrice(world).filter(([kind]) => kind === 'giá').length, 0);
}));

test('mất trả lời của khoản phí: con trỏ ở lại khung, số gõ trong lúc chờ nêu ở dòng tổng, không ghi giá nào', async () => withPage(async ({ page, world: _world }) => {
  let lose;
  const gate = new Promise(done => { lose = done; });
  await page.route(url => url.pathname.endsWith('/fees/add'), async route => { await gate; await route.abort(); });
  await typeFee(page);
  await page.keyboard.type('43000000');
  await page.keyboard.press('Enter');
  lose();
  await page.waitForFunction(() => /43\.000\.000/.test(document.querySelector('.subtotal-note')?.textContent ?? ''));
  assert.match(await where(page), /^khung:/);
  assert.equal(feeAndPrice(_world).length, 0);
}));

const khay = async page => ((await page.locator('.subtotal-note .odd-extra').count()) ? (await page.locator('.subtotal-note .odd-extra').innerText()).match(/\d+(\.\d{3})*/g) ?? [] : []);
const phim = async (page, ...list) => { for (const item of list) { if (/^\d+$/.test(item)) await page.keyboard.type(item); else await page.keyboard.press(item); } };
const giaVaPhi = world => world.trips.map(trip => [trip.id, trip.unit_price_vnd, trip.fee_lines.map(line => line.amount_vnd).join('+')]);

test('khoản phí phải chờ sau một lệnh chưa rõ: không giữ phím mãi, gõ tiếp vẫn thấy chữ ở dòng tổng, không vào khung', async () => withPage(async ({ page }) => {
  await page.route(url => url.pathname.endsWith('/trips/price'), route => route.abort());
  await priceCell(page, 'trip-11').focus();
  await page.keyboard.type('41000000');
  await page.keyboard.press('Enter');
  await page.locator('.retry-command').first().waitFor();
  await typeFee(page);
  await page.waitForTimeout(600);
  await page.keyboard.type('5');
  assert.deepEqual([await amountBox(page).inputValue(), await khay(page)], ['', ['5']]);
}));

// Gõ theo hàng mà chuyến đổi chỗ giữa lượt: một chủ giữ thứ tự là lõi (NHAP-LIEU-01 mục 8). Người gõ bấm ô giá chuyến 11 rồi gõ trước theo giấy.
const sangThang8 = (world, id) => { Object.assign(world.trips.find(trip => trip.id === id), { month: '2026-08-01', event_date: `2026-08-${id}` }); world.version += 1; };
const chen = (world, truoc) => {
  const at = world.trips.findIndex(trip => trip.id === truoc);
  world.trips.splice(at, 0, { ...world.trips[0], id: 15, container: 'DEMU0000015', event_date: world.trips[at - 1].event_date, unit_price_vnd: '50000000', fee_lines: [] });
  world.version += 1;
};
const doiCho = world => { const [a, b] = [12, 13].map(id => world.trips.find(trip => trip.id === id)); [a.event_date, b.event_date] = [b.event_date, a.event_date]; world.trips.sort((x, y) => x.event_date.localeCompare(y.event_date)); world.version += 1; };
const HAI_HANG = ['41010000', 'Tab', '30000', 'Enter', '41020000', 'Tab', '31000', 'Enter', '41030000', 'Enter'];
const HAI_DA_GHI = [[11, '41010000', '30000'], [12, '41020000', '31000']];
const DOI_GIUA_LUOT = {
  'chuyến 13 bị chuyển sang tháng 8': [world => sangThang8(world, 13), HAI_HANG, [...HAI_DA_GHI, [13, '50000000', ''], [14, '50000000', '']], ['41.030.000']],
  'có chuyến chen vào trước chuyến 13': [world => chen(world, 13), HAI_HANG, [...HAI_DA_GHI, [15, '50000000', ''], [13, '50000000', ''], [14, '50000000', '']], ['41.030.000']],
  'chuyến 12 và 13 đổi chỗ cho nhau': [doiCho, ['41010000', 'Tab', '30000', 'Enter', '41020000', 'Enter'], [[11, '41010000', '30000'], [13, '50000000', ''], [12, '50000000', ''], [14, '50000000', '']], ['41.020.000']],
  // Chuyến đã sang tháng khác lúc khoản còn đang gửi: máy chủ không nhận khoản đó, nên cả khoản lẫn giá gõ sau đều nêu ở khay.
  'chính chuyến đang gõ phí rời tháng': [world => sangThang8(world, 11), ['41010000', 'Tab', '30000', 'Enter', '41020000', 'Enter'], [[11, '41010000', ''], [12, '50000000', ''], [13, '50000000', ''], [14, '50000000', '']], ['30.000', '41.020.000']],
};
for (const [ten, [lam, keys, book, numbers]] of Object.entries(DOI_GIUA_LUOT)) {
  test(`gõ theo hàng từ ô giá mà ${ten}: lõi dừng, số gõ sau vào khay, không chuyến nào nhận số của chuyến khác`, async () => withPage(async ({ page, world }) => {
    const release = await holdAdd(page);
    await priceCell(page, 'trip-11').click();
    await phim(page, ...keys.slice(0, 4));
    await phim(page, ...keys.slice(4));
    lam(world);
    release();
    await settled(page);
    await page.waitForTimeout(900);
    await settled(page);
    assert.deepEqual([giaVaPhi(world), await khay(page)], [book, numbers]);
  }, bonChuyen));
}

test('lọc Cần xử lý: gõ theo hàng đi đúng chuyến, chuyến kế rời tháng thì dừng', async () => withPage(async ({ page, world }) => {
  const release = await holdAdd(page);
  await page.locator('.todo-filter').click();
  await priceCell(page, 'trip-11').click();
  await phim(page, ...HAI_HANG);
  sangThang8(world, 13);
  release();
  await settled(page);
  await page.waitForTimeout(900);
  await settled(page);
  assert.deepEqual([giaVaPhi(world), await khay(page)], [[...HAI_DA_GHI, [13, null, ''], [14, null, '']], ['41.030.000']]);
}, world => { bonChuyen(world); for (const trip of world.trips) Object.assign(trip, { unit_price_vnd: null, amount_vnd: null, is_missing_price: true }); }));

test('lượt đã dừng mà bấm chọn ô thì gõ theo hàng lại như thường, theo bảng lúc bấm', async () => withPage(async ({ page, world }) => {
  const release = await holdAdd(page);
  await priceCell(page, 'trip-11').click();
  await phim(page, ...HAI_HANG);
  sangThang8(world, 13);
  release();
  await settled(page);
  await page.waitForTimeout(900);
  await priceCell(page, 'trip-12').click();
  await page.keyboard.press('Control+a');
  await phim(page, '41090000', 'Tab', '33000', 'Enter');
  await settled(page);
  await phim(page, '41100000', 'Enter');
  await settled(page);
  assert.deepEqual(giaVaPhi(world).map(([id, gia]) => [id, gia]), [[11, '41010000'], [12, '41090000'], [13, '50000000'], [14, '41100000']]);
}, bonChuyen));

// Bấm hay mũi tên tới ô Khác là lượt mới: bảng đã đổi từ trước đó thì người dùng đã thấy, không dừng.
for (const cach of ['bấm ô Khác', 'mũi tên xuống ô Khác']) {
  test(`${cach} sau khi bảng đã đổi là lượt gõ mới: khoản được nhận thì sang ô giá chuyến kế theo bảng lúc này`, async () => withPage(async ({ page, world }) => {
    await priceCell(page, 'trip-11').click();
    sangThang8(world, 13);
    await phim(page, '41010000', 'Enter');
    await settled(page);
    if (cach === 'bấm ô Khác') { await other(page, 'trip:12').click(); await phim(page, 'Escape'); } else { await other(page, 'trip:11').focus(); await phim(page, 'ArrowDown'); }
    await phim(page, '33000', 'Enter');
    await page.locator('.fee-drawer').waitFor({ state: 'hidden' });
    await settled(page);
    assert.equal(await where(page), 'trip-14:unit_price_vnd:');
  }, bonChuyen));
}

test('máy chủ trả lời chậm, không gõ trước: tới nơi rồi gõ thì vào ô giá chuyến kế', async () => withPage(async ({ page, world }) => {
  const release = await holdAdd(page);
  await priceCell(page, 'trip-11').click();
  await phim(page, '41010000', 'Tab', '30000', 'Enter');
  await page.waitForTimeout(1200);
  release();
  await page.locator('.fee-drawer').waitFor({ state: 'hidden' });
  await settled(page);
  await phim(page, '41020000', 'Enter');
  await settled(page);
  assert.deepEqual(giaVaPhi(world).slice(0, 2), [[11, '41010000', '30000'], [12, '41020000', '']]);
}, bonChuyen));

test('sau một lượt gõ theo hàng, Enter ở ô chữ vẫn xuống ô cùng cột hàng dưới', async () => withPage(async ({ page }) => {
  await priceCell(page, 'trip-11').click();
  await phim(page, '41010000', 'Tab', '30000', 'Enter');
  await page.locator('.fee-drawer').waitFor({ state: 'hidden' });
  await settled(page);
  await page.locator('tr[data-row="trip-11"] [data-field="container"]').first().click();
  await phim(page, 'Enter');
  await settled(page);
  assert.deepEqual(await page.evaluate(() => [document.activeElement.closest('tr').dataset.row, document.activeElement.closest('[data-field]')?.dataset.field]), ['trip-12', 'container']);
}, bonChuyen));

// Khung mở bằng gõ theo hàng: chữ số gõ sau Enter là của chuyến sau. Lượt không đi tiếp được thì vào "Chưa vào ô nào", không thành khoản thứ hai.
const sent = world => feeAndPrice(world).map(([kind, , amount]) => [kind, amount]);
const cauThuLai = page => page.locator('.retry-command').first();

test('khoản phí mất trả lời: số gõ sau đó vào khay, Thử lại xong chỉ có đúng khoản đó', async () => withPage(async ({ page, world }) => {
  await page.route(url => url.pathname.endsWith('/fees/add'), route => route.abort('connectionreset'), { times: 1 });
  await other(page, 'trip:11').focus();
  await phim(page, '20000', 'Enter');
  await cauThuLai(page).waitFor();
  await phim(page, '41020000', 'Enter');
  assert.deepEqual([await amountBox(page).inputValue(), await khay(page)], ['', ['41.020.000']]);
  await cauThuLai(page).click();
  await settled(page);
  await phim(page, '41030000', 'Enter');   // Thử lại không phải bấm vào ô Số tiền: số gõ mù vẫn không thành khoản
  await settled(page);
  assert.deepEqual([sent(world), await khay(page)], [[['phí', '20000']], ['41.020.000', '41.030.000']]);
}, bonChuyen));

test('khoản phí phải chờ sau giá chuyến khác chưa rõ: giá chuyến kế gõ mù vào khay, không thành phí của chuyến này', async () => withPage(async ({ page, world }) => {
  await page.route(url => url.pathname.endsWith('/trips/price'), route => route.abort('connectionreset'), { times: 1 });
  await priceCell(page, 'trip-14').click();
  await phim(page, '41090000', 'Enter');
  await cauThuLai(page).waitFor();
  await priceCell(page, 'trip-11').click();
  await phim(page, '41100000', 'Tab', '311000', 'Enter', '41120000', 'Enter');
  await cauThuLai(page).click();
  await settled(page);
  await page.waitForTimeout(900);
  await settled(page);
  assert.deepEqual([giaVaPhi(world).slice(0, 2), await khay(page)], [[[11, '41100000', '311000'], [12, '50000000', '']], ['41.120.000']]);
}, bonChuyen));

test('khoản phí bị từ chối: số gõ tiếp sau câu từ chối vẫn vào khay, bấm vào ô Số tiền mới là thêm khoản khác', async () => withPage(async ({ page, world }) => {
  const release = await holdAdd(page);
  await other(page, 'trip:11').focus();
  await phim(page, '20000', 'Enter');
  world.failNext = { error: 'FEE_TYPE_INACTIVE', message: 'Loại phí này đã ngừng dùng.' };
  release();
  await page.waitForFunction(() => document.querySelector('.fee-add-amount')?.value === '20000');
  await settled(page);
  await phim(page, '41020000', 'Enter');
  await settled(page);
  assert.deepEqual([await amountBox(page).inputValue(), sent(world), await khay(page)], ['20000', [['phí', '20000']], ['41.020.000']]);
  await amountBox(page).click();
  await amountBox(page).fill('25000');
  await phim(page, 'Enter');
  await settled(page);
  assert.deepEqual(world.trips[0].fee_lines.map(line => line.amount_vnd), ['25000']);
}, bonChuyen));

const hopGhi = page => page.locator('.fee-confirm .fee-yes');
const doiThanhTien = world => { world.legacy[1].current.counted_vnd = '95000000'; };
test('khoản phí phải hỏi Thành tiền: số gõ tiếp vào khay, Enter của nó không bấm Ghi; đồng ý xong cũng không đi tiếp', async () => withPage(async ({ page, world }) => {
  await other(page, 'legacy:22').focus();
  await phim(page, '1000000', 'Enter');
  await page.waitForFunction(() => document.activeElement?.matches('.fee-yes'));
  await phim(page, '43000000', 'Enter');
  await settled(page);
  assert.deepEqual([await hopGhi(page).isVisible(), sent(world), await khay(page)], [true, [], ['43.000.000']]);
  await hopGhi(page).click();
  await settled(page);
  await page.waitForTimeout(900);
  await phim(page, '44000000', 'Enter');
  await settled(page);
  assert.deepEqual([sent(world), await khay(page)], [[['phí', '1000000']], ['43.000.000', '44.000.000']]);
}, doiThanhTien));

test('hỏi Thành tiền mà chưa gõ gì, bấm Ghi: khoản được nhận thì sang ô giá chuyến kế như thường', async () => withPage(async ({ page }) => {
  await other(page, 'legacy:22').focus();
  await phim(page, '1000000', 'Enter');
  await hopGhi(page).click();
  await page.locator('.fee-drawer').waitFor({ state: 'hidden' });
  await settled(page);
  assert.equal(await where(page), 'trip-11:unit_price_vnd:');
}, doiThanhTien));

test('đang chờ mà bấm chuột sang chỗ khác: khoản được nhận không kéo con trỏ về, số đã gõ nêu ở dòng tổng', async () => withPage(async ({ page }) => {
  const release = await holdAdd(page);
  await typeFee(page);
  await page.keyboard.type('4300');
  await page.locator('tr[data-row="trip-11"] [data-field="container"]').first().click();
  const before = await where(page);
  const answered = page.waitForResponse(response => response.url().endsWith('/fees/add'));
  release();
  await answered;
  await settled(page);
  assert.equal(await where(page), before);   // ô đang sửa còn nguyên, sổ vẽ lại sau
  assert.match(await page.locator('.subtotal-note').innerText(), /4\.300/);
}));
