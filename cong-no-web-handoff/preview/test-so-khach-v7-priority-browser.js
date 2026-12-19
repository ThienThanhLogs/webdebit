const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, viewMonth, settled } = require('./so-khach-v7-browser-world');
const handoff = require('./so-khach-v7-handoff-world');

test('Handoff: kích thước, vị trí, năm cột phiếu và một cột tuyến ở hai khổ desktop', async () => withPage(async ({ page, world, shot }) => {
  for (const width of [1280, 1895]) {
    await page.setViewportSize({ width, height: 848 });
    await reload(page);
    await page.locator('.month-card').waitFor();
    await settled(page);
    const geometry = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const card = box('.month-card'), trips = box('.trip-card');
      return { nav: box('.topbar').width, header: box('.book-head').height, card: card.height,
        gap: trips.top - card.bottom, toolbar: box('.trip-toolbar').height,
        row: box('.trip-list tr').height, pay: box('.pay-list tr.pay-row').height, payHead: box('.pay-list thead tr').height,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    // SO-GON-08 gói 8 (PA1): khối tháng gọn lại (dòng số 32px, đệm 6px), khe giữa hai thẻ 8px, thanh chuyến 44px, dòng phiếu
    // 32px để khung 1280×560 thấy trọn 6 chuyến (trước 4). Mục (25): màn rộng có chỗ thì dòng phiếu thoáng hơn.
    assert.ok(geometry.card >= 150 && geometry.card <= 180, `khối số dư đủ chỗ theo font, không cắt chữ hoặc số: ${geometry.card}`);
    assert.deepEqual({ ...geometry, card: 0 }, { nav: 76, header: 52, card: 0, gap: 8, toolbar: 44, row: 35, pay: width === 1280 ? 32 : 35, payHead: 26, overflow: 0 });
    const attachments = page.locator('.pay-tools>.image-clip');
    assert.deepEqual(await attachments.evaluateAll(all => all.map(node => [node.textContent, node.querySelectorAll('svg').length])), [['', 1], ['', 1]]);
    for (const button of await attachments.all()) {
      assert.equal(await button.isVisible(), true);
      assert.equal(await button.evaluate(node => {
        const amount = node.closest('tr').querySelector('.receipt-sum').getBoundingClientRect();
        const box = node.getBoundingClientRect(), more = node.nextElementSibling.getBoundingClientRect();
        return box.height >= 24 && more.left >= box.right && Math.abs(box.top + box.height / 2 - amount.top - amount.height / 2) <= 1;
      }), true, 'kẹp giấy rồi ⋯ ở cột thao tác, ngang hàng số tiền');
    }
    assert.deepEqual(await page.locator('.ledger-head th').allTextContents(), ['STT', 'Số container', 'Hãng tàu', 'Shipper', 'Ngày chuyến', 'Tuyến', 'Đơn giá', 'Nâng hạ', 'Khác', 'Thành tiền']);
    // Năm cột phiếu và cột nút hủy/xóa ở cuối (NUT-XOA-DONG-01).
    assert.equal(await page.locator('.pay-list tr.pay-row').first().locator('td').count(), 6);
    assert.deepEqual(await page.locator('.pay-list thead th').allTextContents(), ['Ngày thu', 'Hình thức', 'Số tiền', 'Ghi chú', 'Trừ nợ vào tháng', 'Thao tác']);
    assert.equal(await page.locator('.trip-list .route-cell').count(), 8);
    // Thêm cột phí, Bảng giá, VAT | Làm mới, Debit note (THANH-CHUYEN-01).
    assert.equal(await page.locator('.trip-tools button').count(), 5);
    assert.equal(await page.locator('.month-missing').innerText(), '2 chưa giá');
    assert.equal(await page.locator('#demo-banner').isVisible(), true);
    assert.equal(await page.locator('.history-toggle').isVisible(), false);
    assert.equal(await page.locator('.month-chip.on .chip-name').innerText(), 'T11');
    assert.equal(await page.locator('.subtotal .unit-total').innerText(), '57.000.000');
    // Thành tiền ở dòng cộng là phát sinh tháng của GET (months[].charges_vnd), bằng tổng Thành tiền các dòng có giá.
    const rows = await page.locator('.trip-list td.trip-amount').allInnerTexts();
    const sum = rows.map(text => text.replace(/\D/g, '')).filter(Boolean).reduce((total, digits) => total + BigInt(digits), 0n);
    assert.deepEqual([await page.locator('.subtotal .amount-total').innerText(), sum], ['58.750.000', 58750000n]);
    assert.equal(await page.locator('.subtotal').innerText().then(text => text.includes('Cộng cột')), false);
    const colors = await page.locator('.ledger-head th:is(.unit-h,.fee-h,.amount-h)').evaluateAll(nodes =>
      nodes.map(node => getComputedStyle(node).backgroundColor));
    assert.equal(new Set(colors).size, 3);
    // Cột Thành tiền chừa 42px bên phải cho nút ⋯ (NUT-XOA-DONG-02) ở cả tiêu đề, dòng và tổng: số vẫn thẳng cột.
    const padding = await page.locator('.ledger-head th.num,.trip-list td.num,.subtotal td.num').evaluateAll(cells =>
      cells.every(cell => getComputedStyle(cell).paddingLeft === '10px'
        && getComputedStyle(cell).paddingRight === (cell.matches('.amount-h,.trip-amount,.amount-total') ? '42px' : '10px')));
    assert.equal(padding, true, 'tiêu đề, ô tiền và tổng có cùng khoảng đệm hai bên');
    const warningColor = await page.locator('.trip-list td.unit-price:not(.missing)').first().evaluate(cell => {
      cell.classList.add('price-differs');
      const color = getComputedStyle(cell).backgroundColor;
      cell.classList.remove('price-differs');
      return color;
    });
    assert.equal(warningColor, 'rgb(253, 243, 225)');
    await shot(`handoff-${width}`);
  }
  await settled(page);
  assert.deepEqual(world.requests, [], 'xem và đổi cỡ không ghi tiền');
}, handoff));

test('Tuyến: hai đầu sửa riêng, Enter lưu rồi xuống đúng đầu tuyến hàng kế', async () => withPage(async ({ page, world }) => {
  const origin = id => page.locator(`.route-cell .info-edit[data-id="${id}"][data-field="origin"]`);
  // NHAP-NHANH-01: bản sổ của hàng đợi ghi nền vẽ lại #app bất cứ lúc nào; kiểm ô đang chọn trong một lượt của trang
  // (locator.evaluate có thể bắt ô cũ vừa bị thay) — trang chọn lại đúng ô sau mỗi lần vẽ.
  const focused = id => page.waitForFunction(selector => document.activeElement?.matches(selector),
    `.route-cell .info-edit[data-id="${id}"][data-field="origin"]`, { timeout: 2000 }).then(() => true, () => false);
  await origin(11).click();
  await page.locator('.info-input').fill('Kho mới');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.route-cell [data-id="11"][data-field="origin"]')?.textContent === 'Kho mới');
  await settled(page);
  assert.equal(world.requests.at(-1).body.field, 'origin');
  assert.equal(await focused(12), true);
  await page.keyboard.press('ArrowUp');
  assert.equal(await focused(11), true);
  await page.locator('.route-cell [data-id="11"][data-field="destination"]').click();
  await page.locator('.info-input').fill('Cảng mới');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.route-cell [data-id="11"][data-field="destination"]')?.textContent === 'Cảng mới');
  await settled(page);
  assert.equal(world.requests.at(-1).body.field, 'destination');
  await settled(page);
  assert.equal(world.requests.length, 2);
}, handoff));

test('Thiếu giá: nền cả ô, nhập ngay trong ô với một viền focus; Esc giữ NULL', async () => withPage(async ({ page, world, shot }) => {
  const cell = page.locator('.trip-list td.missing').first();
  const before = await cell.evaluate(node => ({ background: getComputedStyle(node).backgroundColor, image: getComputedStyle(node).backgroundImage }));
  assert.deepEqual(before, { background: 'rgb(253, 243, 225)', image: 'none' });
  await cell.click();
  const input = cell.locator('input');
  assert.equal(await input.inputValue(), '');
  assert.deepEqual(await input.evaluate(node => {
    const style = getComputedStyle(node), parent = getComputedStyle(node.parentElement);
    return { background: style.backgroundColor, border: style.borderTopWidth, outline: style.outlineWidth, cellOutline: parent.outlineWidth, cellBackground: parent.backgroundColor };
  }), { background: 'rgba(0, 0, 0, 0)', border: '0px', outline: '0px', cellOutline: '2px', cellBackground: before.background });
  await shot('money-edit-missing');
  await input.fill('9.000.000');
  await page.keyboard.press('Escape');
  assert.equal(await cell.innerText(), 'chưa có giá');
  const fee = page.locator('td.fee.own[data-fee-target="trip:15"]').first();
  await fee.click();
  const feeInput = fee.locator('input');
  assert.deepEqual(await feeInput.evaluate(node => {
    const style = getComputedStyle(node), parent = getComputedStyle(node.parentElement);
    return { background: style.backgroundColor, border: style.borderTopWidth, outline: style.outlineWidth, cellOutline: parent.outlineWidth };
  }), { background: 'rgba(0, 0, 0, 0)', border: '0px', outline: '0px', cellOutline: '2px' });
  await shot('money-edit-fee');
  await page.keyboard.press('Escape');
  await settled(page);
  assert.deepEqual(world.requests, []);
}, handoff));

test('Ô chữ, ô ngày và Tuyến đang sửa cùng khung với ô tiền: viền đậm ở ô bảng, ô nhập không viền, không tràn ô', async () => withPage(async ({ page, world, shot }) => {
  // Góp ý 10/12/2026: ô ngày/chủ hàng từng có viền mảnh riêng của ô nhập, rộng hơn ô bảng nên tràn sang cột bên và bị cắt.
  for (const field of ['event_date', 'shipper', 'carrier', 'origin']) {
    await page.locator(`.trip-list .info-edit[data-kind="trip"][data-id="11"][data-field="${field}"]`).click();
    const frame = await page.locator('.info-input').evaluate(node => {
      const style = getComputedStyle(node), cell = node.closest('td'), box = node.getBoundingClientRect(), outer = cell.getBoundingClientRect();
      return { border: style.borderTopWidth, outline: style.outlineWidth, cellOutline: getComputedStyle(cell).outlineWidth,
        cellOffset: getComputedStyle(cell).outlineOffset, inside: box.left >= outer.left && box.top >= outer.top && box.bottom <= outer.bottom
          && (box.right <= outer.right || cell.classList.contains('route-cell')) };
    });
    assert.deepEqual(frame, { border: '0px', outline: '0px', cellOutline: '2px', cellOffset: '-2px', inside: true }, field);
    await shot(`text-edit-${field}`);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.info-input').count(), 0);
  }
  await settled(page);
  assert.deepEqual(world.requests, []);
}, handoff));

test('Ưu tiên: số API cạnh phiếu thu, trên cột chuyến; mỗi số tháng một chỗ; không ghi tiền khi mở sổ', async () => withPage(async ({ page, world, shot }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  const geometry = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const stats = box('.month-stats'), pays = box('.pay-block'), columns = box('.ledger-head');
    return { sideBySide: stats.right <= pays.left && pays.top < stats.bottom,
      below: columns.top >= Math.max(stats.bottom, pays.bottom), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  assert.deepEqual(geometry, { sideBySide: true, below: true, overflow: 0 });
  assert.deepEqual(await page.locator('.month-stats b').allTextContents(), ['412.600.000', '58.750.000', '150.000.000', '321.350.000 đ']);
  assert.equal(await page.locator('.month-chip .chip-end').count(), 0);
  assert.equal(await page.locator('.subtotal').innerText().then(text => text.includes('58.750.000')), true);
  assert.equal(await page.locator('.entry-open').count(), 1);
  await settled(page);
  assert.equal(world.requests.length, 0);
  await shot('uu-tien-1280');
}, world => {
  world.monthValues = { '2026-09-01': { prior_months_vnd: '412600000', charges_vnd: '58750000', received_vnd: '150000000', end_of_month_vnd: '321350000' } };
  world.receipts = [{ id: 1, pid: 'PH-001', date: '2026-09-15', method: 'THU TIỀN', amount_vnd: '150000000', reference: 'Chứng từ mẫu',
    voided_by_event: null, allocations: [{ month: '2026-09-01', amount_vnd: '150000000', superseded_by_event: null }] }];
}));

test('Ưu tiên: giữ NULL và số âm từ API; không có ☰ ở màn máy tính; đổi khách bằng bàn phím', async () => withPage(async ({ page, world }) => {
  assert.deepEqual(await page.locator('.month-stats b').allTextContents(), ['—', '—', '—', '−12.345 đ']);
  assert.equal(await page.locator('.topbar>.nav-toggle:not(.picker-open)').isVisible(), false, 'SO-GON-08 mục 16: màn máy tính không có nút ☰');
  await page.locator('.customer-switch').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#customer-search').isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#customer-search').isVisible(), false);
  assert.equal(await page.locator('.customer-switch').evaluate(node => node === document.activeElement), true);
  await settled(page);
  assert.equal(world.requests.length, 0);
  await page.goto(new URL('/so-khach-v7-live.html', page.url()).href);
  assert.equal(await page.locator('.topbar>nav').isVisible(), true, 'menu vẫn dùng được trước khi chọn khách');
}, world => { world.monthValues = { '2026-09-01': { prior_months_vnd: null, charges_vnd: null, received_vnd: null, end_of_month_vnd: '-12345' } }; }));

test('Ưu tiên: 1265px có ba cột phí; màn hẹp chỉ cuộn ngang trong vùng sổ', async () => withPage(async ({ page, shot }) => {
  for (const width of [1265, 700, 390]) {
    await page.setViewportSize({ width, height: 560 });
    await page.waitForFunction(() => document.documentElement.scrollWidth === document.documentElement.clientWidth);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `${width}px`);
    assert.equal(await page.locator('.ledger-head .fee-h').count(), 4);
  }
  await shot('uu-tien-390');
}, world => { world.feeColumns = [1, 2, 3]; world.todayMonth = '2026-09-01'; }));

// Đo 12/11/2026 trên hao ở 390px: khối tổng tháng xếp dọc nhưng flex-basis 420px thành chiều cao, Còn nợ cuối tháng cách
// ba dòng trên ~250px; dải menu 76px ăn 1/5 bề ngang. Điện thoại: khối cao theo nội dung, menu chỉ còn nút ☰ ở đầu sổ.
test('Ưu tiên: điện thoại 390px, khối tổng tháng không có khoảng trống, menu thu về nút ☰', async () => withPage(async ({ page }) => {
  for (const width of [390, 900]) {
    await page.setViewportSize({ width, height: 844 });
    const gap = await page.evaluate(() => {
      const stats = document.querySelector('.month-stats').getBoundingClientRect(), end = document.querySelector('.month-stats .month-end').getBoundingClientRect();
      return { height: stats.height, below: stats.bottom - end.bottom };
    });
    assert.ok(gap.height < 260 && gap.below < 40, `${width}px ${JSON.stringify(gap)}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const geo = await page.evaluate(() => {
    const r = el => document.querySelector(el).getBoundingClientRect();
    return { rail: r('.topbar').width, app: r('#app').left, who: r('.page-name').left, toggle: r('.topbar>.nav-toggle').right,
      navShown: getComputedStyle(document.querySelector('.topbar>nav')).display !== 'none' };
  });
  assert.ok(geo.rail <= 60 && geo.app === 0 && geo.who >= geo.toggle && !geo.navShown, JSON.stringify(geo));
  await page.locator('.nav-toggle').first().click();
  assert.equal(await page.locator('.topbar>nav a').evaluateAll(links => links.filter(a => a.getBoundingClientRect().width > 0).length), 8);   // QUYEN-02: năm trang làm sổ + Lịch sử (LICH-SU-GHI-SO-01) + Hỏi đáp (HOI-MAN-01) + Quản trị
}));

// Dữ liệu giả cho danh sách phiếu: ô ngày Sheet lẫn chữ, phiếu chia ba tháng, phiếu máy đặt ngày có mã kỹ thuật.
const HASH_REF = 'Sheet #' + '5bd3cb'.repeat(10) + ': da tt · ngày theo cuối tháng khối Sheet';
function payWorld(world) {
  const debt = (month, amount_vnd) => ({ month, amount_vnd, kind: 'debt', superseded_by_event: null });
  const sheetPay = (id, raw_date, amount) => ({ id, month: '2026-09-01', kind: 'receipt', source_total_vnd: amount, editable: false,
    display: { row: id, raw_date, note: raw_date }, current: { counted_vnd: '-' + amount, month: '2026-09-01', deleted: false } });
  world.locks = [{ month: '2026-09-01', locked: true }];
  world.legacy.push(sheetPay(41, '16/9/2026 tt', '211000000'), sheetPay(42, 'đã tt', '12000000'), sheetPay(43, '', '3000000'));
  world.receipts = [
    { id: 1, pid: 'PH-001', date: '2026-09-30', method: 'THU TIỀN', amount_vnd: '333333333', reference: 'Sheet: 46295', voided_by_event: null,
      allocations: [debt('2026-04-01', '100000000'), debt('2026-05-01', '200000000'), debt('2026-06-01', '33333333')] },
    { id: 2, pid: 'PH-002', date: '2026-09-30', method: 'THU TIỀN', amount_vnd: '11000000', reference: HASH_REF, voided_by_event: null, allocations: [debt('2026-04-01', '11000000')] },
    { id: 3, pid: 'PH-003', date: '2026-09-04', method: 'THU TIỀN', amount_vnd: '5500000000', reference: 'Sheet: 4/9/2026 TT', voided_by_event: null,
      allocations: [debt('2026-06-01', '1500000'), debt('2026-07-01', '2000000000'), debt('2026-08-01', '3498500000')] },
    { id: 4, pid: 'PH-004', date: '2026-09-30', method: 'THU TIỀN', amount_vnd: '7000000', voided_by_event: null, allocations: [debt('2026-04-01', '7000000')],
      reference: 'Sheet #' + 'ab12'.repeat(16) + ': khách chuyển thay cho công ty bên kia đợt hai · ngày theo cuối tháng khối Sheet' },
  ];
}

test('Phiếu thu: ngày và ghi chú tách đúng cột, tháng trừ nợ và số đi liền nhau, số tiền thẳng cột, không hiện mã máy', async () => withPage(async ({ page, shot }) => {
  for (const width of [1280, 1895]) {
    await page.setViewportSize({ width, height: 848 });
    await reload(page);
    await viewMonth(page, '2026-09');
    const rows = await page.locator('.pay-list tbody tr').evaluateAll(all => all.map(row => {
      const cells = [...row.children];
      const money = cells[2].querySelector('.receipt-sum') ?? cells[2];
      const range = document.createRange();
      range.selectNodeContents(money);
      return { day: cells[0].innerText, method: cells[1].innerText, note: cells[3].innerText, tip: cells[3].firstElementChild.title, height: row.getBoundingClientRect().height, right: Math.round(range.getBoundingClientRect().right),
        clipped: cells.map(cell => cell.scrollWidth > cell.clientWidth).some(Boolean) };
    }));
    assert.deepEqual(rows.map(row => [row.day, row.note]), [
      ['16/09/2026', 'tt'], ['không ghi ngày', 'đã tt'], ['không ghi ngày', ''], ['30/09/2026', ''], ['30/09/2026', 'da tt · ngày tượng trưng'], ['04/09/2026', 'TT'],
      ['30/09/2026', 'khách chuyển thay cho công ty bên kia đợt hai · ngày tượng trưng']]);
    // SK-N9: khoản thu sổ gốc không có ô "–" không tên — hình thức ghi "Sổ gốc", thiếu ngày ghi "không ghi ngày".
    assert.deepEqual(rows.slice(0, 3).map(row => row.method), ['Sổ gốc', 'Sổ gốc', 'Sổ gốc']);
    assert.equal(rows.some(row => row.day === '–' || row.method === '–'), false);
    assert.deepEqual(rows.filter(row => row.clipped), [], 'không ô nào bị cắt chữ');
    assert.equal(new Set(rows.map(row => row.right)).size, 1, 'số tiền sổ gốc và phiếu web thẳng một cột: ' + rows.map(row => row.right));
    const line = width === 1280 ? 32 : 35;
    assert.ok(rows[3].height <= (width === 1280 ? 76 : line), `${width}px: phiếu chia ba tháng nằm một dòng khi đủ rộng, hẹp thì xuống dòng: ${rows[3].height}`);
    // SO-GON-08 (25): ghi chú luôn một dòng, dài quá thì "…" và title ghi đủ chữ (cả dấu "ngày tượng trưng" ở cuối).
    assert.ok(rows.every(row => row.tip === row.note), 'rê chuột vào ghi chú thấy đủ chữ');
    for (const index of [0, 4, 6]) assert.ok(Math.abs(rows[index].height - line) <= 1, `${width}px: dòng ${index} cao ${rows[index].height}`);
    const long = await page.locator('.receipt-ref[data-pid="PH-004"]').evaluate(note => ({ cut: note.scrollWidth > note.clientWidth, dots: getComputedStyle(note).textOverflow,
      inCell: note.getBoundingClientRect().right <= note.closest('td').getBoundingClientRect().right }));
    // Màn rộng thì cột Ghi chú có thể đủ chỗ cho cả câu (mục 30), nên chỉ màn 1280 chắc chắn phải cắt.
    assert.deepEqual(long, { cut: width === 1280 || long.cut, dots: 'ellipsis', inCell: true }, 'ghi chú dài cắt bằng "…", không đè cột bên');
    const pairs = await page.locator('tr:has([data-pid="PH-001"]) .alloc-sum').evaluateAll(all => all.map(sum => {
      const box = sum.getBoundingClientRect(), month = sum.previousElementSibling.getBoundingClientRect();
      return { top: Math.round(box.top), right: Math.round(box.right), sameLine: Math.abs(box.top - month.top) < 2, gap: box.left - month.right };
    }));
    assert.equal(pairs.length, 3);
    assert.ok(pairs.every(pair => pair.sameLine && pair.gap >= 4), 'không bẻ tháng và số thành hai dòng');
    assert.ok(pairs.every(pair => pairs.every(other => pair === other || pair.top !== other.top || Math.abs(pair.right - other.right) > 40)), 'hai tháng cùng dòng không đè lên nhau');
    assert.doesNotMatch(await page.locator('.pay-block').innerText(), /Sheet|5bd3cb|46295/);
    await shot(`phieu-thu-${width}`);
  }
}, payWorld));

test('Còn nợ cuối tháng cùng một hàng với nhãn; bảng phiếu chiếm hết ô, cột đúng thứ tự và tỷ lệ, nút ghi phiếu ngay sau tiêu đề', async () => withPage(async ({ page }) => {
  for (const width of [1280, 1895]) {
    await page.setViewportSize({ width, height: 848 });
    await reload(page);
    await viewMonth(page, '2026-09');
    const line = await page.locator('.month-end').evaluate(node => {
      const range = document.createRange();
      range.selectNodeContents(node.firstChild);
      const label = range.getBoundingClientRect(), money = node.querySelector('b').getBoundingClientRect();
      const up = document.querySelector('.month-received b').getBoundingClientRect();
      return { sameLine: label.bottom > money.top && money.bottom > label.top, right: Math.round(money.right - up.right) };
    });
    assert.deepEqual(line, { sameLine: true, right: 0 }, `${width}px: số không rơi xuống dòng dưới, thẳng mép phải với các số trên`);
    // SO-GON-08 (25), phương án C người dùng duyệt 16/12/2026: khối chiếm hết phần còn lại của thẻ; nút "+ Ghi phiếu thu" cùng hàng,
    // cách tiêu đề 20px như "+ Cột phí"; mục 30: ô rộng thì phiếu chia ba tháng kéo cột trừ nợ rộng
    // ra, không quá 42% như trước, và vẫn nằm một dòng; ô hẹp thì ghi chú và tháng chia phần còn lại.
    const pay = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const slot = document.querySelector('.month-pay-slot'), list = box('.pay-list'), button = box('.pay-head .entry-open'), count = box('.pay-count');
      const cells = [...document.querySelector('.pay-row').children].map(cell => cell.getBoundingClientRect());
      return { slot: Math.round(slot.getBoundingClientRect().right - parseFloat(getComputedStyle(slot).paddingRight) - list.right), tools: Math.round(list.right - box('.pay-list .row-more').right),
        gap: Math.round(button.left - count.right), sameRow: button.top < count.top && button.bottom > count.bottom,
        shares: cells.map(cell => Math.round(cell.width / list.width * 100)), overflow: cells.some((cell, index) => index && cell.left < cells[index - 1].right - 1),
        classes: [...document.querySelector('.pay-row').children].map(cell => cell.className.match(/pay-(start|method|amount|reference|allocation|act)/)[1]) };
    });
    assert.deepEqual({ ...pay, shares: 0 }, { slot: 0, tools: 0, gap: 20, sameRow: true, shares: 0, overflow: false,
      classes: ['start', 'method', 'amount', 'reference', 'allocation', 'act'] }, `${width}px`);
    if (width > 1280) {
      assert.ok(pay.shares[4] >= 30 && pay.shares[4] <= 43 && pay.shares[3] > 26, `${width}px: ${pay.shares}`);
      assert.equal(new Set(await page.locator('.pay-row .alloc-line').evaluateAll(all => all.map(one => Math.round(one.getBoundingClientRect().top)))).size, 1, 'ba tháng trừ nợ một dòng');
    }
  }
}, world => {
  world.monthValues = { '2026-09-01': { prior_months_vnd: '25334328759', charges_vnd: '860000000', received_vnd: '6594000000', end_of_month_vnd: '19600328759' } };
  world.receipts = [{ id: 3, pid: 'PH-003', date: '2026-09-04', method: 'THU TIỀN', amount_vnd: '6594000000', reference: 'CK', voided_by_event: null,
    allocations: ['2026-06-01', '2026-07-01', '2026-08-01'].map(month => ({ month, amount_vnd: '2198000000', kind: 'debt', superseded_by_event: null })) }];
}));

// Kiểm thử 18/12/2026 ở 800px: khối phiếu thu còn bề ngang tối thiểu 760px từ trước phương án C nên cột trừ nợ bị cắt, kẹp giấy và ⋯
// nằm ngoài, phải kéo ngang (SK-5); hai nút về cột phí bẻ chữ thành hai dòng sát nhau (SK-3, nay là nút hình 40px). Dưới 800px phông rộng
// của CI vẫn có thể thò ra vài chục px; khi đó khung phiếu tự cuộn ngang như trước, không đè cột.
test('Kiểm thử 18/12/2026 (SK-3, SK-5): 800–1100px thấy đủ khối phiếu thu không cần kéo ngang; nút trên thanh bảng chuyến cùng cỡ', async () => withPage(async ({ page }) => {
  for (const width of [800, 1100]) {
    await page.setViewportSize({ width, height: 848 });
    await reload(page);
    await viewMonth(page, '2026-09');
    // SO-DOI-SOAT-01: khổ này mở ở Đối soát, phiếu thu gọn sẵn; hai nút cột phí có ở Chi tiết.
    await page.click('[data-recon="false"]');
    await page.click('.pay-fold');
    // Giãn chữ trên Windows để giống phông DejaVu (rộng hơn Segoe UI) của máy CI Ubuntu.
    if (process.platform === 'win32') await page.addStyleTag({ content: '.pay-block *, .trip-toolbar *{letter-spacing:1px}' });
    const got = await page.evaluate(() => {
      const box = el => el.getBoundingClientRect();
      const slot = document.querySelector('.month-pay-slot'), edge = box(slot).right - parseFloat(getComputedStyle(slot).paddingRight);
      return { wide: slot.scrollWidth - slot.clientWidth, tools: document.querySelectorAll('.pay-list .row-more').length,
        out: [...document.querySelectorAll('.pay-list :is(.row-more, .image-clip, .alloc-sum)')].filter(el => box(el).right > edge + 0.5).map(el => el.className),
        buttons: [...document.querySelectorAll('.trip-toolbar :is(.fee-cols-toggle, .fee-col-add)')].map(el => [el.getAttribute('aria-label'), Math.round(box(el).height)]),
        count: Math.round(box(document.querySelector('.trip-toolbar h3 > span')).height) };
    });
    const where = `${width}px: ${JSON.stringify(got)}`;
    assert.deepEqual([got.wide, got.out, got.tools > 0], [0, [], true], where);
    assert.deepEqual(got.buttons.map(([text]) => text.replace(/\d+/, 'N')), ['Hiện N cột phí trống', 'Thêm cột phí'], where);
    assert.ok(got.buttons.every(([, height]) => height === 40) && got.count <= 20, where);
  }
}, world => { payWorld(world); world.feeColumns = [1, 2, 3]; world.todayMonth = '2026-10-01'; }));

// SO-GON-08 gói 6, SO-DOI-SOAT-01: số Còn nợ cuối tháng 18px. Phông rộng hơn Segoe UI thì khối tổng tháng nở theo nội dung chứ không bẻ số xuống dòng.
// Gói 8 bỏ cột dấu 22px bên trái nên ô rộng thêm (DejaVu Sans của runner Ubuntu cần 372px, nay vừa); giãn chữ của số mạnh
// hơn (7px) để vẫn thử trường hợp số dài hơn ô trên mọi máy.
test('Số Còn nợ dài hơn ô (phông rộng): khối tổng tháng nở ra, số vẫn cùng hàng với nhãn và nằm trong khối', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 848 });
  await reload(page);
  await viewMonth(page, '2026-09');
  await page.addStyleTag({ content: '.month-stats .month-end b{letter-spacing:7px}' });
  const line = await page.locator('.month-end').evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node.firstChild);
    const label = range.getBoundingClientRect(), money = node.querySelector('b').getBoundingClientRect();
    const stats = document.querySelector('.month-stats').getBoundingClientRect();
    return { sameLine: label.bottom > money.top && money.bottom > label.top, wider: stats.width > 420, inside: money.right <= stats.right };
  });
  assert.deepEqual(line, { sameLine: true, wider: true, inside: true });
}, world => {
  world.monthValues = { '2026-09-01': { prior_months_vnd: '25334328759', charges_vnd: '860000000', received_vnd: '6594000000', end_of_month_vnd: '19600328759' } };
}));

test('Trang chọn khách: ô tìm sẵn con trỏ, đủ mọi sổ theo nhóm, không lặp mặt hàng, gõ thì lọc, Enter mở dòng đầu', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.goto(new URL('/so-khach-v7-live.html', page.url()).href);
  await page.waitForFunction(() => document.querySelector('#customer-count')?.textContent);
  assert.equal(await page.locator('.picker-head h1').innerText(), 'Sổ khách');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'customer-search');
  assert.equal(await page.locator('#customer-count').innerText(), '60 khách');
  // Phiên test đã mở sổ 1 (withPage) nên sổ 1 là khách gần đây duy nhất, đứng đầu với nhãn đủ mặt hàng (SK-N7).
  assert.equal(await page.locator('#customer-list a').count(), 61, 'trang chọn khách không dừng ở 50 dòng: 60 sổ + 1 dòng Gần đây');
  assert.deepEqual(await page.locator('#customer-list .customer-group').allInnerTexts(), ['Gần đây', 'Dừa (30)', 'Thanh long (30)']);
  assert.equal(await page.locator('#customer-list a').first().innerText(), 'Khách 1 · Thanh long');
  assert.equal(await page.locator('#customer-list a').nth(1).innerText(), 'Khách 2');
  assert.equal(await page.locator('#customer-list a.is-active').count(), 0, 'chưa gõ thì chưa dòng nào được tô');
  assert.equal(await page.locator('#live-controls').isVisible(), false, 'chưa có sổ thì không có Làm mới');
  assert.equal(await page.locator('.dashboard-link').isVisible(), false, 'menu trái đã có Tổng quan');
  const geometry = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    page: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    searchTop: document.querySelector('#customer-search').getBoundingClientRect().top,
    list: document.querySelector('#customer-list').scrollHeight > document.querySelector('#customer-list').clientHeight }));
  assert.deepEqual({ overflow: geometry.overflow, page: geometry.page, list: geometry.list }, { overflow: 0, page: 0, list: true }, 'danh sách tự cuộn, ô tìm không trôi khỏi màn');
  await page.locator('#customer-search').fill('khong co ai');
  assert.equal(await page.locator('#customer-count').innerText(), 'Không tìm thấy khách');
  assert.equal(await page.locator('#customer-list').isVisible(), false);
  await page.locator('#customer-search').fill('thanh long');
  assert.equal(await page.locator('#customer-list a').count(), 30);
  assert.notEqual(await page.locator('#customer-list a').first().evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)', 'tô dòng Enter sẽ mở');
  await page.locator('#customer-search').blur();
  await page.locator('.picker-open').click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'customer-search', 'nút Tìm khách của menu đưa con trỏ về ô tìm');
  await page.locator('#customer-search').press('Enter');
  await page.waitForURL(/customer=1$/);
}, world => {
  world.customers = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, name: `Khách ${i + 1}`, status: 'active', commodity: i % 2 ? 'Dừa' : 'Thanh long' }));
}));

// SK-N6 (audit Sổ khách 25/11/2026): ô tìm khách chạy bằng bàn phím như ô tìm ở menu trái; tại một lúc chỉ một dòng được tô.
test('Trang chọn khách: gõ → ↓ ↑ dời dòng tô, Enter mở dòng tô, Tab không để hai dòng cùng tô, Esc xóa chữ gõ', async () => withPage(async ({ page }) => {
  await page.goto(new URL('/so-khach-v7-live.html', page.url()).href);
  await page.waitForFunction(() => document.querySelector('#customer-count')?.textContent);
  const search = page.locator('#customer-search');
  const active = () => page.locator('#customer-list a.is-active').allInnerTexts();
  await search.fill('thanh long');
  assert.deepEqual(await active(), ['Khách 1'], 'gõ xong dòng đầu được tô');
  await search.press('ArrowDown');
  assert.deepEqual(await active(), ['Khách 3']);
  await search.press('ArrowDown');
  await search.press('ArrowUp');
  assert.deepEqual(await active(), ['Khách 3'], '↓ ↓ ↑ về đúng dòng thứ hai');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'customer-search', 'con trỏ ở lại ô tìm để gõ tiếp');
  await search.press('ArrowUp');
  await search.press('ArrowUp');
  assert.deepEqual(await active(), ['Khách 1'], '↑ dừng ở dòng đầu, không vòng lại');
  // Tab sang dòng khác: chỉ dòng đó được tô.
  await search.press('Tab');
  assert.deepEqual(await active(), ['Khách 1']);
  await page.keyboard.press('ArrowDown');
  assert.deepEqual(await active(), ['Khách 3'], '↓ từ dòng đang focus dời sang dòng kế');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'customer-search', '↑ ở dòng đầu trả con trỏ về ô tìm');
  await search.press('Escape');
  assert.equal(await search.inputValue(), '', 'Esc xóa chữ đã gõ');
  assert.equal(await page.locator('#customer-list a.is-active').count(), 0);
  await search.fill('thanh long');
  await search.press('ArrowDown');
  await search.press('Enter');
  await page.waitForURL(/customer=3$/);
}, world => {
  world.customers = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, name: `Khách ${i + 1}`, status: 'active', commodity: i % 2 ? 'Dừa' : 'Thanh long' }));
}));

// SK-N7: cùng một tên ở hai nhóm mặt hàng không còn hai dòng giống hệt.
test('Trang chọn khách: tên trùng ở hai nhóm giữ mặt hàng trên dòng; tên không trùng vẫn gọn', async () => withPage(async ({ page }) => {
  await page.goto(new URL('/so-khach-v7-live.html', page.url()).href);
  await page.waitForFunction(() => document.querySelector('#customer-count')?.textContent);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#customer-list > *')].map(node => `${node.className === 'customer-group' ? '#' : ''}${node.textContent}`));
  assert.deepEqual(rows, ['#Gần đây', 'Khách Lẻ · Chuối', '#Bán cước (1)', 'Khách Lẻ · Bán cước', '#Chuối (2)', 'Khách Lẻ · Chuối', 'Khách Riêng']);
}, world => {
  world.customers = [{ id: 1, name: 'Khách Lẻ', status: 'active', commodity: 'Chuối' }, { id: 2, name: 'Khách Lẻ', status: 'active', commodity: 'Bán cước' },
    { id: 3, name: 'Khách Riêng', status: 'active', commodity: 'Chuối' }];
}));

// Góp ý 13/11/2026 "mở sổ khách lúc load hiện UI cũ": trước khi JS dời ô tìm vào menu trái và dải "Tự cập nhật" vào thanh thẻ
// Sổ, hai khối tĩnh trong HTML không được hiện thành băng ngang đầu trang — cả lúc JS đang tải lẫn lúc đang đọc sổ.
test('Đang tải sổ: không hiện băng tìm khách và dải cập nhật kiểu cũ', async () => withPage(async ({ page }) => {
  const url = page.url();
  // Giữ file JS chính và GET sổ (cả GET đọc sớm ở đầu <head>) cho tới khi test thả từng cái.
  const script = '**/so-khach-v7-pack.js', ledger = /\/api\/v7\/ledger\?/;
  const held = { script: [], ledger: [] };
  await page.route(script, route => (held.script ? held.script.push(route) : route.continue()));
  await page.route(ledger, route => (held.ledger ? held.ledger.push(route) : route.continue()));
  const release = async key => {
    const routes = held[key] ?? [];
    held[key] = null;
    await Promise.all(routes.map(route => route.continue()));
  };
  const visible = () => page.evaluate(() => ['#customer-picker', '#live-controls'].filter(selector => {
    const node = document.querySelector(selector);
    return node && node.getClientRects().length > 0;
  }));
  try {
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction(() => document.querySelector('#app') && document.styleSheets.length >= 1);
    assert.deepEqual(await visible(), [], 'JS chưa tải: không có băng cũ');
    await release('script');
    await page.locator('#app > p[role="status"]').waitFor();
    assert.equal(await page.locator('#app').innerText(), 'Đang đọc sổ khách…');
    assert.deepEqual(await visible(), [], 'đang đọc sổ: không có băng cũ');
  } finally {   // lỗi giữa chừng vẫn thả hết, không treo trình duyệt chung
    await release('script');
    await release('ledger');
  }
  await page.locator('.book-head').waitFor();
  assert.equal(await page.locator('#app #live-controls').count(), 1, 'vẽ xong: dải cập nhật đã vào trong sổ, luật ẩn không còn áp');
  await page.locator('.picker-open').click();
  assert.equal(await page.locator('#customer-picker').evaluate(node => node.matches(':popover-open')), true, 'menu Tìm khách vẫn mở ô tìm');
}));

// SO-GON-08 mục 30 (audit 19/12/2026 V01, V02, V03, V12): nhãn hình thức viết thường, tiền sổ gốc và phiếu web cùng kiểu chữ, số đếm
// của hai khối cùng kiểu, phiếu chỉ trừ một tháng thì chỗ dư vào Ghi chú.
test('Khối phiếu thu: nhãn, số tiền, số đếm một kiểu; tháng trừ nợ ít thì Ghi chú rộng', async () => withPage(async ({ page }) => {
  for (const width of [1920, 1280, 390]) {
    await page.setViewportSize({ width, height: 848 });
    await reload(page);
    await viewMonth(page, '2026-09');
    if (width < 1100) await page.click('.pay-fold');
    const got = await page.evaluate(() => {
      const font = node => { const style = getComputedStyle(node); return [style.fontSize, style.fontWeight, style.color].join(' '); };
      const rows = [...document.querySelectorAll('.pay-row')];
      return { tags: rows.map(row => row.querySelector('.pay-tag').textContent), sums: [...new Set(rows.map(row => font(row.querySelector('.receipt-sum') ?? row.querySelector('td.num'))))],
        counts: new Set([...document.querySelectorAll('.pay-count, .trip-count')].map(font)).size,
        note: rows[1].querySelector('.pay-reference').getBoundingClientRect().width, alloc: rows[1].querySelector('.pay-allocation').getBoundingClientRect().width };
    });
    assert.deepEqual(got.tags, ['Sổ gốc', 'Khác', 'Ứng trước'], `${width}px`);
    assert.equal(got.sums.length, 1, `${width}px: ${got.sums}`);
    assert.match(got.sums[0], width === 390 ? /^16px 600 / : /^14px 600 /);
    assert.equal(got.counts, 1, `${width}px: số phiếu và số chuyến cùng kiểu chữ`);
    if (width === 1920) assert.ok(got.note > got.alloc * 1.5, `1920px: ghi chú ${got.note}, trừ nợ ${got.alloc}`);
  }
}, world => {
  const line = (month, kind = 'debt') => [{ month, kind, amount_vnd: '7000000', superseded_by_event: null }];
  world.legacy.push({ id: 41, month: '2026-09-01', kind: 'receipt', source_total_vnd: '9000000', editable: false,
    display: { row: 9, raw_date: '16/09/2026 tt', note: '16/09/2026 tt' }, current: { counted_vnd: '-9000000', month: '2026-09-01', deleted: false } });
  world.receipts = [
    { id: 1, pid: 'PH-001', date: '2026-09-11', method: 'KHÁC', amount_vnd: '7000000', reference: 'CK', voided_by_event: null, allocations: line('2026-08-01') },
    { id: 2, pid: 'PH-002', date: '2026-09-12', method: 'THU TIỀN', amount_vnd: '7000000', reference: 'CK', voided_by_event: null, allocations: line('2026-09-01', 'advance') }];
}));

// Nhãn viết thường nên ô sửa không so được với chữ trên màn: phải chọn sẵn theo giá trị của phiếu, không thì phiếu KHÁC mở ra thành
// THU TIỀN và Enter ghi sai. Giá trị gửi đi vẫn viết hoa.
test('Sửa hình thức phiếu: ô chọn mở đúng hình thức đang lưu, gửi đúng mã', async () => withPage(async ({ page }) => {
  await viewMonth(page, '2026-09');
  for (const [pid, value, label] of [['PH-001', 'KHÁC', 'Khác'], ['PH-002', 'THU TIỀN', 'Thu tiền']]) {
    const cell = page.locator(`.pay-row td[data-pid="${pid}"][data-field="method"]`);
    const before = await cell.innerText();
    await cell.click();
    const select = cell.locator('select');
    assert.equal(await select.inputValue(), value);
    assert.equal(await select.locator('option:checked').innerText(), label);
    await select.press('Escape');
    assert.equal(await cell.innerText(), before);
  }
  const cell = page.locator('.pay-row td[data-pid="PH-001"][data-field="method"]');
  await cell.click();
  await cell.locator('select').selectOption({ label: 'Ứng trước' });
  const saved = page.waitForRequest(request => request.url().endsWith('/api/v7/receipts/meta'));
  await cell.locator('select').press('Enter');
  assert.equal((await saved).postDataJSON().method, 'ỨNG TRƯỚC');
}, world => {
  const line = kind => [{ month: '2026-09-01', kind, amount_vnd: '7000000', superseded_by_event: null }];
  world.receipts = [
    { id: 1, pid: 'PH-001', date: '2026-09-11', method: 'KHÁC', amount_vnd: '7000000', reference: 'CK', voided_by_event: null, allocations: line('debt') },
    { id: 2, pid: 'PH-002', date: '2026-09-12', method: 'THU TIỀN', amount_vnd: '7000000', reference: 'CK', voided_by_event: null, allocations: line('advance') }];
}));

test('Sửa ghi chú phiếu máy ghi: ô sửa không có mã, lưu vẫn giữ mã để máy nhận ra phiếu', async () => withPage(async ({ page }) => {
  await viewMonth(page, '2026-09');
  const reference = page.locator('.receipt-ref[data-pid="PH-002"][data-field="reference"]');
  await reference.click();
  const input = reference.locator('input');
  assert.equal(await input.inputValue(), 'da tt');
  await input.fill('khách chuyển thiếu');
  const saved = page.waitForRequest(request => request.url().endsWith('/api/v7/receipts/meta'));
  await input.press('Enter');
  const sent = (await saved).postDataJSON();
  assert.equal(sent.pid, 'PH-002');
  assert.equal(sent.reference, 'Sheet #' + '5bd3cb'.repeat(10) + ': khách chuyển thiếu · ngày theo cuối tháng khối Sheet');
}, payWorld));

test('Bảng chuyến 1280: tổng phụ phí đậm không dính mép, sổ có Shipper và ba cột riêng không tràn ngang', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await reload(page);
  await viewMonth(page, '2026-09');
  const fee = page.locator('.ledger tr.subtotal td.fee').last();
  assert.match(await fee.innerText(), /^17\.000\.000$/);
  const fit = await fee.evaluate(cell => {
    const range = document.createRange();
    range.selectNodeContents(cell);
    const text = range.getBoundingClientRect(), box = cell.getBoundingClientRect();
    return { left: text.left - box.left, right: box.right - text.right, width: box.width };
  });
  assert.ok(fit.width >= 90, 'cột Khác đủ rộng: ' + fit.width);
  // Máy CI Ubuntu không có Segoe UI, chữ đậm rộng hơn hẳn: đo sát mép ở nơi có font thật của người dùng.
  if (process.platform === 'win32') assert.ok(fit.left >= 4 && fit.right >= 8, 'số không dính mép: ' + JSON.stringify(fit));
  const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    table: document.querySelector('.ledger-head').getBoundingClientRect().right - document.querySelector('.trip-card').getBoundingClientRect().right }));
  assert.equal(widths.page, 0);
  assert.ok(widths.table <= 0, 'bảng nằm trong thẻ: ' + widths.table);
}, world => {
  world.feeTypes.push({ id: 20, name: 'Neo', kind: 'service', sign: 'positive', active: true, sort: 20 },
    { id: 21, name: 'Ghép', kind: 'service', sign: 'positive', active: true, sort: 21 },
    { id: 22, name: 'Health + KĐ', kind: 'service', sign: 'positive', active: true, sort: 22 });
  world.feeColumns = [20, 21, 22];
  world.todayMonth = '2026-09-01';   // tháng hiện tại hiện cả cột phí trống (SO-GON-07)
  world.legacy[1].fee_lines = [{ id: 501, fee_type_id: 9, amount_vnd: '17000000', note: null }];
  world.legacy[1].current.other_fee_vnd = '17000000';
}));

// Audit Sổ khách 25/11/2026, đợt 3 (SK-N2, SK-N3, SK-N4). Khung 1265×560 = 1280×560 trừ thanh cuộn 15px của Chrome Windows.
const lookupPrice = { unit_price_vnd: '9000000', tier: 'khach', location: 'Ea Kar', destination: 'Cát Lái', valid_from: '2026-09-10', valid_to: null };
function workWorld(world) {
  handoff(world);
  world.query = '&loc=thieu-gia';
  world.priceStatus = { customer_id: 1, version: 1, has_table: true, ready_count: 2, ready_total_vnd: '18000000', ready_months: ['2026-11-01'], reapply_count: 0,
    trips: [17, 18].map(id => ({ trip_id: id, unit_price_vnd: null, from_table: false, lookup: lookupPrice, ready: true, differs: false })) };
  // Tham chiếu dài làm bảng phiếu tháng 11 rộng hơn tháng trống: trước SK-N4 nút Ghi phiếu thu chạy theo bề ngang bảng.
  world.receipts.push({ id: 3, pid: 'PH-003', date: '2026-11-03', method: 'Chuyển khoản', amount_vnd: '1000000', voided_by_event: null,
    reference: 'Chuyển thay cho công ty bên kia, đợt hai, đối chiếu theo bảng kê gửi qua Zalo ngày 3/11',
    allocations: [{ month: '2026-08-01', amount_vnd: '1000000', superseded_by_event: null }] });
}

test('SK-N2/N3: việc giá và ?loc= nằm trên một thanh; chỉ Ghi phiếu thu là nút đậm; thấy ≥ 5 chuyến ở đầu bảng', async () => withPage(async ({ page, world, shot }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  await reload(page);
  await page.locator('.book-tasks .loc-bar').waitFor();
  await page.locator('.book-tasks .price-table-apply').waitFor();
  const bar = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.book-tasks > *')];
    const tasks = document.querySelector('.book-tasks').getBoundingClientRect();
    const filled = [...document.querySelectorAll('#app button')].filter(node => node.offsetParent && getComputedStyle(node).backgroundColor === 'rgb(28, 92, 171)');
    return { kinds: items.map(node => node.className), tops: new Set(items.map(node => Math.round(node.getBoundingClientRect().top))).size,
      height: tasks.height,
      between: (() => { const out = []; for (let node = document.querySelector('.book-bar').nextElementSibling; node && !node.matches('.layout'); node = node.nextElementSibling) if (node.getBoundingClientRect().height > 0) out.push(node.className); return out; })(), filled: filled.map(node => node.className),
      apply: getComputedStyle(document.querySelector('.price-table-apply')).backgroundColor, locOutside: document.querySelectorAll('.loc-bar:not(.book-tasks *)').length };
  });
  assert.deepEqual(bar.kinds, ['price-table-apply', 'loc-bar'], 'mục ?loc= đứng ngay sau Điền giá theo bảng');
  assert.equal(bar.tops, 1, 'mọi việc trên một hàng');
  assert.ok(bar.height <= 56, `thanh việc cao một thanh: ${bar.height}`);
  assert.equal(bar.locOutside, 0, 'không còn dải ?loc= riêng trên thẻ tháng');
  assert.deepEqual(bar.between, [], 'giữa thanh việc và sổ không còn dải nào');
  assert.deepEqual(bar.filled, ['entry-open'], 'SK-N3: chỉ "+ Ghi phiếu thu" nền đậm');
  assert.equal(bar.apply, 'rgb(255, 255, 255)');
  assert.match(await page.locator('.loc-bar').innerText(), /2 chuyến thiếu đơn giá/);
  assert.equal(await page.locator('.loc-clear').getAttribute('aria-label'), 'Bỏ đánh dấu');
  // Cuộn tới đầu bảng chuyến (tiêu đề cột dính dưới chip tháng): thấy đủ ít nhất 5 dòng chuyến.
  const rows = await page.evaluate(async () => {
    const head = document.querySelector('.ledger-head');
    const stuck = parseFloat(getComputedStyle(head).top) + head.getBoundingClientRect().height;
    window.scrollTo({ top: scrollY + document.querySelector('.trip-list tr[data-row]').getBoundingClientRect().top - stuck, behavior: 'instant' });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const top = document.querySelector('.ledger-head').getBoundingClientRect().bottom;
    return [...document.querySelectorAll('.trip-list tr[data-row]')].filter(row => {
      const box = row.getBoundingClientRect();
      return box.top >= top - 1 && box.bottom <= innerHeight;
    }).length;
  });
  assert.ok(rows >= 5, `thấy ${rows} dòng chuyến`);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await shot('sk-n2-thanh-viec-1280x560');
  await page.locator('.loc-clear').click();
  assert.equal(await page.locator('.loc-bar').count(), 0);
  await settled(page);
  assert.deepEqual(world.requests, [], 'xem không ghi tiền');
}, workWorld));

test('SK-N4: nút "+ Ghi phiếu thu" cùng một hàng, ngay sau tiêu đề ở mọi tháng, kể cả tháng có tham chiếu dài và tháng trống', async () => withPage(async ({ page }) => {
  for (const width of [1265, 1895]) {
    await page.setViewportSize({ width, height: 560 });
    await reload(page);
    const tops = [], gaps = [];
    for (const key of ['2026-11', '2026-10', '2026-07', '2026-11']) {
      await viewMonth(page, key);
      const [top, gap] = await page.locator('.pay-head').evaluate(head => {
        const button = head.querySelector('.entry-open').getBoundingClientRect(), range = document.createRange();
        range.selectNodeContents(head.querySelector('.pay-count') ?? head.firstChild);
        return [Math.round(button.top - head.closest('.month-card').getBoundingClientRect().top), Math.round(button.left - range.getBoundingClientRect().right)];
      });
      tops.push(top); gaps.push(gap);
    }
    assert.equal(new Set(tops).size, 1, `${width}px: ${tops}`);
    assert.deepEqual(gaps, [20, 20, 20, 20], `${width}px`);
  }
}, workWorld));

// SO-GON-08 gói 7: dòng cộng cuối bảng chuyến ở màn máy tính. Điện thoại giữ chữ riêng (test-so-khach-v7-phone-browser.js).
test('Dòng cộng: chữ "Cộng" sát số tổng, nét trên 2px, dòng vẫn cao 40px, không chứa nút; "+ Điều chỉnh cả tháng" ở dòng riêng ngay trên, không khung', async () => withPage(async ({ page, world, shot }) => {
  for (const width of [1280, 1265]) {
    await page.setViewportSize({ width, height: 560 });
    await reload(page);
    await page.locator('.trip-card tr.subtotal').waitFor();
    await settled(page);
    const got = await page.evaluate(() => {
      const row = document.querySelector('.trip-card tr.subtotal');
      const adding = row.previousElementSibling, button = adding.querySelector('.add-month-adjustment'), label = row.querySelector('.subtotal-label');
      const box = node => node.getBoundingClientRect(), middle = node => box(node).top + box(node).height / 2;
      return { text: label.innerText, buttons: row.querySelectorAll('button').length, adding: adding.className, addHeight: box(adding).height, toTotals: box(row.cells[0]).right - box(label).right,
        offLine: Math.abs(middle(button) - middle(adding)), rowHeight: box(row).height, buttonHeight: box(button).height,
        buttonFont: getComputedStyle(button).fontSize, frame: getComputedStyle(button).borderTopColor,
        tops: [...new Set([...row.cells].map(td => `${getComputedStyle(td).borderTopWidth} ${getComputedStyle(td).borderTopStyle}`))] };
    });
    const note = `${width}px: ${JSON.stringify(got)}`;
    assert.equal(got.text, 'Cộng', note);
    assert.deepEqual([got.buttons, got.adding], [0, 'adjust-add'], note);
    assert.ok(got.toTotals <= 6 && got.offLine <= 1 && Math.abs(got.addHeight - 35) <= 1, note);
    assert.deepEqual(got.tops, ['2px solid'], note);
    assert.deepEqual([got.buttonFont, got.buttonHeight], ['14px', 28], note);
    assert.equal(got.frame, 'rgba(0, 0, 0, 0)', note);
    assert.ok(Math.abs(got.rowHeight - 40) <= 1, note);
    await shot(`dong-cong-${width}`);
  }
  assert.deepEqual(world.requests, [], 'xem không ghi tiền');
}, handoff));

// SO-GON-08 gói 8 (PA1, người dùng chọn 10/12/2026): nút phụ không khung khi đứng yên, rê chuột mới hiện khung; mép trái và mép
// phải của các khối thẳng một đường; dấu + − đứng sát số thay cột dấu riêng; tiêu đề cột một dòng.
test('Gói 8: nút phụ không khung khi đứng yên, mép trái và mép phải thẳng hàng, dấu cộng trừ sát số', async () => withPage(async ({ page, shot }) => {
  for (const width of [1280, 1265]) {
    await page.setViewportSize({ width, height: 560 });
    await reload(page);
    await page.locator('.month-card').waitFor();
    await settled(page);
    const got = await page.evaluate(() => {
      const q = selector => document.querySelector(selector);
      const line = el => getComputedStyle(el).borderTopColor;
      const textLeft = el => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, node => (node.textContent.trim() ? 1 : 3));
        const range = document.createRange();
        range.selectNodeContents(walker.nextNode());
        return Math.round(range.getBoundingClientRect().left);
      };
      const right = el => Math.round(el.getBoundingClientRect().right);
      const quiet = ['.trip-tools button', '.page-more>summary', '.fee-col-add', '.pay-list .row-more', '.trip-list .row-more'];
      return {
        quiet: quiet.map(selector => [selector, [...document.querySelectorAll(selector)].map(line).filter(color => color !== 'rgba(0, 0, 0, 0)')]),
        left: [textLeft(q('.customer-switch')), textLeft(q('.month-prior')), textLeft(q('.trip-toolbar h3')), textLeft(q('.ledger-head .columns th')),
          Math.round(q('.row-pick').getBoundingClientRect().left)],
        right: [right(q('.page-more>summary')), right(q('.pay-list .row-more')), right(q('.trip-tools button:last-child')),
          right(q('.trip-list .row-more'))],
        signs: { cells: document.querySelectorAll('.month-stats > i').length, plus: getComputedStyle(q('.month-charges b'), '::before').content,
          minus: getComputedStyle(q('.month-received b'), '::before').content },
        head: Math.round(q('.ledger-head .columns th').getBoundingClientRect().height),
      };
    });
    assert.deepEqual(got.quiet.filter(([, framed]) => framed.length), [], `${width}: nút phụ không khung khi đứng yên`);
    assert.ok(Math.max(...got.left) - Math.min(...got.left) <= 1, `${width}: mép trái thẳng hàng ${got.left}`);
    assert.ok(Math.max(...got.right) - Math.min(...got.right) <= 1, `${width}: mép phải thẳng hàng ${got.right}`);
    assert.equal(got.signs.cells, 0, 'không còn cột dấu riêng');
    assert.match(got.signs.plus, /^"\+.*" \/ ""$/);
    assert.match(got.signs.minus, /^"−.*" \/ ""$/);
    // Tên cột phí xuống hai dòng làm tiêu đề cao ~40px. DejaVu trên CI rộng hơn Segoe UI nên "Ngày chuyến" (cột 92px) xuống hai
    // dòng ngay trong 35px (2 × 16,8px) và hàng cao 35,6px, có từ trước gói 8; cho lệch phần lẻ đó.
    assert.ok(got.head <= 36, `${width}: tiêu đề cột một dòng (${got.head}px)`);
    // Rê chuột (hoặc Tab tới) mới hiện khung.
    await page.hover('.fee-col-add');
    assert.notEqual(await page.locator('.fee-col-add').evaluate(node => getComputedStyle(node).borderTopColor), 'rgba(0, 0, 0, 0)');
    await shot(`goi-8-${width}`);
  }
}, handoff));

// Audit Sổ khách 19/12/2026, Q06: tháng khách chưa trả từng hiện "− 0".
test('Dải tháng: số 0 không mang dấu cộng hay trừ, có số thì dấu vẫn sát số', async () => withPage(async ({ page }) => {
  const signs = () => page.evaluate(() => ['.month-charges', '.month-received'].map(selector => {
    const number = document.querySelector(`${selector} b`);
    return [number.textContent, getComputedStyle(number, '::before').content.replace(/[^+−]/g, '')];
  }));
  assert.deepEqual(await signs(), [['143.000.000', '+'], ['0', '']]);
  await viewMonth(page, '2026-10');
  assert.deepEqual(await signs(), [['0', ''], ['0', '']]);
}, world => { world.receipts = []; world.todayMonth = '2026-10-01'; }));
