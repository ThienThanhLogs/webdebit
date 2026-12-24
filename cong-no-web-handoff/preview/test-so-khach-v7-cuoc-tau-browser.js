/* Trình duyệt (Playwright) cho cột Cước tàu của Sổ khách (COT-CUOC-TAU-01, specs/v7-cot-cuoc-tau.md): đơn giá trọn gói tách thành
 * DV hải quan (máy tính), Nội địa, Cước tàu như file Excel của người lập sổ. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, settled } = require('./so-khach-v7-browser-world');

const OCEAN = 40, EXTRA = 41, PAID = 42;
const trip = (id, day, container, extra = {}) => ({ id, month: '2026-09-01', container, carrier: 'Tàu thử', shipper: 'Chủ thử',
  event_date: `2026-09-${day}`, origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: '40000000', other_fee_vnd: null, amount_vnd: '40000000',
  status: 'confirmed', is_missing_price: false, is_fee_only: false, editable: true, info_editable: true, deleted: false, fee_lines: [], ...extra });
const book = world => {
  world.todayMonth = '2026-09-01';   // tháng hiện tại hiện đủ cột phí (SO-GON-07)
  world.feeTypes.push({ id: OCEAN, name: 'Cước tàu', kind: 'service', sign: 'negative', system_key: 'ocean', active: true, sort: 103 },
    { id: EXTRA, name: 'Phí phát sinh', kind: 'service', sign: 'positive', system_key: null, active: true, sort: 60 });
  world.feeColumns = [1, 2, 3];
  world.bookColumns = [EXTRA, OCEAN];
  world.vat = [{ from_month: '2026-09-01', base: 'row' }];
  world.legacy = [];
  world.trips = [trip(31, '02', 'DEMU1000001'), trip(32, '03', 'DEMU1000002'),
    trip(33, '04', 'DEMU1000003', { unit_price_vnd: null, amount_vnd: null, is_missing_price: true })];
};
const heads = page => page.locator('#app thead tr.columns th').allInnerTexts().then(list => list.map(text => text.trim()));
const fee = (page, id, type) => page.locator(`td.fee.own[data-fee-target="trip:${id}"][data-fee-type="${type}"]`);
// Chữ của một ô theo tên cột, bỏ nút ⋯ ở cột Thành tiền.
async function cell(page, id, name) {
  const at = (await heads(page)).indexOf(name);
  assert.ok(at >= 0, `không có cột ${name}`);
  return page.locator(`tr[data-row="trip-${id}"] > td`).nth(at).evaluate(td => {
    const copy = td.cloneNode(true);
    for (const node of copy.querySelectorAll('button')) node.remove();
    return copy.textContent.trim();
  });
}
async function typeInto(page, locator, text) {
  await locator.click();
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await settled(page);
}
const posts = (world, path) => world.requests.filter(item => item.path === path).map(item => item.body);

test('Đơn giá mang tên Giá trọn gói, Cước tàu ngay sau rồi tới các cột cộng ra Thành tiền; cột chung trống ẩn cả ở tháng hiện tại; tháng một shipper thì không có cột Shipper', async () => withPage(async ({ page, world }) => {
  await fee(page, 31, OCEAN).waitFor();
  const names = await heads(page);
  assert.deepEqual(names.slice(names.indexOf('Tuyến') + 1), ['Giá trọn gói', 'Cước tàu', 'DV hải quan', 'Nội địa', 'Phí phát sinh', 'Khác', 'VAT 8%', 'Thành tiền']);
  assert.ok(!names.includes('Shipper'));
  await page.getByRole('button', { name: 'Hiện 3 cột phí trống', pressed: false }).waitFor();
  // DV hải quan, Nội địa không phải cột phí: tên cột chỉ là chữ. Cước tàu có menu nhưng không có "Dùng cho mọi sổ".
  assert.equal(await page.locator('.fee-col-menu').count(), 2);
  await page.locator(`.fee-col-menu[data-fee-type="${OCEAN}"]`).click();
  assert.equal(await page.locator('.cn-menu [data-act="drop"]').count(), 1);
  assert.equal(await page.locator('.cn-menu [data-act="share"]').count(), 0);
  assert.equal(await page.locator('.cn-menu :is([data-act="left"], [data-act="right"])').count(), 0, 'Cước tàu đứng cố định, không dời');
  await page.keyboard.press('Escape');
  // Phí phát sinh là cột riêng duy nhất còn dời được, nên cả hai mục dời đều tắt.
  await page.locator(`.fee-col-menu[data-fee-type="${EXTRA}"]`).click();
  assert.equal(await page.locator('.cn-menu :is([data-act="left"], [data-act="right"])[aria-disabled="true"]').count(), 2);
  await page.keyboard.press('Escape');
  // Chuyến có giá mà chưa có cước tàu: ô nhắc "chưa nhập"; chuyến chưa giá thì không.
  const hint = id => fee(page, id, OCEAN).evaluate(td => getComputedStyle(td, '::before').content);
  assert.equal(await hint(31), '"chưa nhập"');
  assert.notEqual(await hint(33), '"chưa nhập"');
  // Thành tiền của chuyến thiếu cước tàu chữ cam (đang cao hơn thật); chuyến chưa giá thì không.
  assert.equal(await page.locator('tr[data-row="trip-31"] td.trip-amount.amount-over').count(), 1);
  assert.equal(await page.locator('tr[data-row="trip-33"] td.amount-over').count(), 0);
  // Shipper khác chỉ có ở tháng khác: tháng này vẫn không có cột. Chính tháng này có hai shipper thì cột trở lại.
  world.trips.push(trip(34, '05', 'DEMU1000004', { month: '2026-08-01', event_date: '2026-08-05', shipper: 'Chủ khác' }));
  world.version += 1;
  await reload(page);
  await fee(page, 31, OCEAN).waitFor();
  assert.ok(!(await heads(page)).includes('Shipper'));
  world.trips[1].shipper = 'Chủ khác';
  world.version += 1;
  await reload(page);
  await fee(page, 31, OCEAN).waitFor();
  assert.ok((await heads(page)).includes('Shipper'));
}, book));

test('MENU-COT-01: thêm cột Cước tàu thì hỏi trước (số gõ vào trừ khỏi Thành tiền), Thôi thì không gửi gì; loại thường thêm luôn, không hỏi', async () => withPage(async ({ page, world }) => {
  const add = page.locator('.fee-col-add'), sent = () => posts(world, '/api/v7/books/fee-columns').map(body => body.fee_type_ids);
  await add.click();
  const ocean = page.locator('.cn-menu').getByRole('menuitem', { name: 'Cước tàu…' });
  await ocean.click();
  assert.equal(await page.innerText('.cn-dialog h2'), 'Thêm cột Cước tàu cho sổ này?');
  assert.deepEqual(await page.locator('.cn-dialog .cn-pair').evaluateAll(list => list.map(row => [...row.children].map(cell => cell.textContent))),
    [['Dùng khi', 'Khách tự trả hãng tàu'], ['Số gõ vào', 'Trừ khỏi Thành tiền'], ['Thêm kèm', 'DV hải quan, Nội địa']]);
  await page.locator('.cn-dialog-foot').getByRole('button', { name: 'Thôi' }).click();
  await page.locator('.cn-dialog').waitFor({ state: 'detached' });
  assert.deepEqual(sent(), []);
  await add.click();
  await ocean.click();
  await page.locator('.cn-dialog-foot').getByRole('button', { name: 'Thêm cột' }).click();
  await page.locator(`.fee-col-menu[data-fee-type="${OCEAN}"]`).waitFor();
  await settled(page);
  assert.equal(await page.locator('.cn-dialog').count(), 0);
  assert.deepEqual(sent(), [[OCEAN]]);
  await add.click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Phí phát sinh' }).click();
  assert.equal(await page.locator('.cn-dialog').count(), 0);
  await page.locator(`.fee-col-menu[data-fee-type="${EXTRA}"]`).waitFor();
  await settled(page);
  assert.equal(sent().length, 2);
}, world => { book(world); world.bookColumns = []; }));

test('Gõ cước tàu bằng số dương: ghi thành khoản trừ; gõ Nội địa: không đổi Thành tiền; DV hải quan máy tự tính', async () => withPage(async ({ page, world }) => {
  await typeInto(page, fee(page, 31, OCEAN), '20000000');
  assert.deepEqual(posts(world, '/api/v7/trips/fees/set').map(body => [body.target, body.fee_type_id, body.amount_vnd]), [[{ trip_id: 31 }, OCEAN, '-20000000']]);
  assert.equal(await cell(page, 31, 'Cước tàu'), '−20.000.000');
  assert.equal(await cell(page, 31, 'DV hải quan'), '', 'chưa có Nội địa thì chưa tính');
  assert.equal(await cell(page, 31, 'VAT 8%'), '1.600.000');
  assert.equal(await cell(page, 31, 'Thành tiền'), '21.600.000');
  await typeInto(page, fee(page, 31, 'domestic'), '13500000');
  const [domestic] = posts(world, '/api/v7/trips/domestic');
  assert.deepEqual([domestic.trip_id, domestic.domestic_vnd], [31, '13500000']);
  assert.equal(await cell(page, 31, 'Nội địa'), '13.500.000');
  assert.equal(await cell(page, 31, 'DV hải quan'), '6.500.000');
  assert.equal(await cell(page, 31, 'Thành tiền'), '21.600.000', 'Nội địa nằm trong đơn giá');
  // Phí phát sinh cộng vào nợ, không đụng phần tách giá; dòng Cộng có tổng hai cột tách.
  await typeInto(page, fee(page, 31, EXTRA), '1000000');
  assert.equal(await cell(page, 31, 'Thành tiền'), '22.680.000');
  assert.equal(await cell(page, 31, 'DV hải quan'), '6.500.000');
  assert.deepEqual((await page.locator('tr.subtotal td.fee').allInnerTexts()).map(text => text.trim()), ['−20.000.000', '6.500.000', '13.500.000', '1.000.000', '']);
  // Số âm gõ vào ô Cước tàu cũng là khoản trừ; ô Nội địa không nhận số âm; xóa trắng là bỏ số.
  await fee(page, 32, 'domestic').click();
  await page.keyboard.type('-5');
  await page.keyboard.press('Enter');
  assert.equal(await fee(page, 32, 'domestic').locator('.cell-error').innerText(), 'Nội địa nhập số dương');
  await page.keyboard.press('Escape');
  await settled(page);
  await fee(page, 31, 'domestic').click();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.equal(posts(world, '/api/v7/trips/domestic').at(-1).domestic_vnd, null);
  assert.equal(await cell(page, 31, 'DV hải quan'), '');
  // Lịch sử nói bằng tên cột.
  await page.locator('.page-more summary').click();
  await page.locator('.history-toggle').click();
  await page.locator('.history-panel', { hasText: 'Chuyến DEMU1000001 · Nội địa: — → 13.500.000' }).waitFor();
}, book));

test('Cộng ngang như Excel: các cột chữ đậm màu và VAT cộng lại đúng bằng Thành tiền, ở dòng chuyến và dòng tổng; Cước tàu chữ nhạt như Giá trọn gói', async () => withPage(async ({ page }) => {
  await fee(page, 31, OCEAN).waitFor();
  const rows = await page.evaluate(() => {
    const read = td => { const copy = td.cloneNode(true); for (const node of copy.querySelectorAll('button')) node.remove(); return Number(copy.textContent.replace(/[^\d-]/g, '') || 0); };
    // SO-KHACH-MOT-TO-01 bỏ nền màu nhóm cột: cột không cộng vào Thành tiền (Giá trọn gói, Cước tàu) phân biệt bằng chữ nhạt.
    const color = td => getComputedStyle(td).color;
    const take = (tr, unit, total) => {
      const fees = [...tr.querySelectorAll('td.fee')], pale = color(tr.querySelector(unit)), adds = fees.filter(td => color(td) !== pale);
      return { sum: adds.reduce((sum, td) => sum + read(td), 0) + read(tr.querySelector('td.vat')), adds: adds.length,
        total: read(tr.querySelector(total)), sameAsPrice: color(tr.querySelector('td.price-cut')) === pale, over: tr.querySelectorAll('td.amount-over').length };
    };
    return [take(document.querySelector('tr[data-row="trip-31"]'), 'td.unit-price', 'td.trip-amount'), take(document.querySelector('tr.subtotal'), 'td.unit-total', 'td.amount-total')];
  });
  for (const row of rows) {
    assert.equal(row.sum, 22680000);
    assert.deepEqual([row.sum, row.adds, row.sameAsPrice, row.over], [row.total, 4, true, 0]);
  }
}, world => {
  book(world);
  world.trips = [trip(31, '02', 'DEMU1000001', { domestic_vnd: '13500000', vat_vnd: '1680000', amount_vnd: '22680000', other_fee_vnd: '-19000000',
    fee_lines: [{ id: 900, fee_type_id: OCEAN, amount_vnd: '-20000000', note: null }, { id: 901, fee_type_id: EXTRA, amount_vnd: '1000000', note: null }] })];
}));

test('Debit note của sổ có cột Cước tàu (DEBIT-NOTE-07): tách DV hải quan, Nội địa; bảy cột phí trống không in; chữ không tràn cột; nhắc chuyến chưa nhập cước tàu', async () => withPage(async ({ page }) => {
  await page.locator('.debit-open').first().click();
  await page.waitForFunction(() => document.querySelector('.debit-status')?.textContent.includes('container'));
  assert.match(await page.locator('.debit-status').innerText(), /^2 container · 64\.800\.000 đ · 1 chuyến chưa nhập cước tàu$/);
  await page.locator('.dn4-look').click();
  const sheet = page.frameLocator('.debit-preview').locator('[data-page]');
  const heads = await sheet.locator('[data-reftop] > span > span:first-child').allInnerTexts();
  assert.deepEqual(heads.slice(7), ['Unit price', 'Customs service', 'Inland transport', 'Ocean freight (paid by customer)', 'VAT 8%', 'Amount']);
  const row = index => sheet.locator('[data-row]').nth(index).locator(':scope > span').allInnerTexts();
  assert.deepEqual((await row(0)).slice(7), ['–', '6,500,000', '13,500,000', '20,000,000', '1,600,000', '21,600,000']);
  assert.deepEqual((await row(1)).slice(7), ['40,000,000', '', '', '', '3,200,000', '43,200,000']);
  const spill = await sheet.locator('[data-reftop] > span, [data-row] > span, [data-total] > span').evaluateAll(cells =>
    cells.filter(cell => cell.scrollWidth > cell.clientWidth + 1).map(cell => cell.textContent));
  assert.deepEqual(spill, []);
}, world => {
  book(world);
  world.debitConfig = { ...require('./debit-note-config-thu.js'), template: 'v4', show_place_cn: true };
  world.trips = [trip(31, '02', 'DEMU1000001', { origin: 'KHO THỬ - BẾN TRE', destination: 'SHEKOU', domestic_vnd: '13500000', vat_vnd: '1600000', amount_vnd: '21600000',
    fee_lines: [{ id: 900, fee_type_id: OCEAN, amount_vnd: '-20000000' }] }),
  trip(32, '03', 'DEMU1000002', { origin: 'KHO THỬ - TIỀN GIANG', destination: 'NANSHA', vat_vnd: '3200000', amount_vnd: '43200000' })];
}));

test('Debit note có tên tàu, ETD, ETA (DEBIT-NOTE-08): mỗi container một dòng, chữ không tràn cột; nhắc chuyến chưa đủ', async () => withPage(async ({ page }) => {
  await page.locator('.debit-open').first().click();
  await page.waitForFunction(() => document.querySelector('.debit-status')?.textContent.includes('container'));
  assert.match(await page.locator('.debit-status').innerText(), /^3 container · .* · 1 chuyến chưa nhập cước tàu · 1 chuyến chưa đủ tên tàu, ETD, ETA$/);
  await page.locator('.dn4-look').click();
  const sheet = page.frameLocator('.debit-preview').locator('[data-page]');
  const heads = await sheet.locator('[data-reftop] > span > span:first-child').allInnerTexts();
  assert.deepEqual(heads.slice(0, 8), ['No.', 'Container no.', 'Vessel', 'Loading date', 'ETD', 'ETA', 'Loading place', 'POD']);
  const row = index => sheet.locator('[data-row]').nth(index).locator(':scope > span').allInnerTexts();
  assert.deepEqual((await row(0)).slice(1, 6), ['DEMU1000001', 'INTERASIA THU NGHIEM N099', '02 Sep 2026', '05 Sep', '09 Sep']);
  assert.deepEqual((await row(2)).slice(1, 6), ['DEMU1000003', '', '04 Sep 2026', '', '']);
  const cells = await sheet.locator('[data-reftop] > span, [data-row] > span, [data-total] > span').evaluateAll(nodes =>
    nodes.filter(cell => cell.scrollWidth > cell.clientWidth + 1).map(cell => cell.textContent));
  assert.deepEqual(cells, []);
  const heights = await sheet.locator('[data-row]').evaluateAll(nodes => nodes.map(node => /** @type {HTMLElement} */ (node).offsetHeight));
  assert.ok(Math.max(...heights) < 1.5 * Math.min(...heights), `tên tàu dài không làm dòng cao gấp đôi: ${heights}`);
}, world => {
  book(world);
  world.debitConfig = { ...require('./debit-note-config-thu.js'), template: 'v4', show_place_cn: true };
  const paid = { domestic_vnd: '13500000', vat_vnd: '1600000', amount_vnd: '21600000', fee_lines: [{ id: 900, fee_type_id: OCEAN, amount_vnd: '-20000000' }] };
  world.trips = [trip(31, '02', 'DEMU1000001', { origin: 'KHO THỬ DÀI - TIỀN GIANG', destination: 'SHEKOU', ...paid }),
    trip(32, '03', 'DEMU1000002', { origin: 'KHO THỬ - LONG AN', destination: 'NANSHA', ...paid, fee_lines: [{ ...paid.fee_lines[0], id: 901 }] }),
    trip(33, '04', 'DEMU1000003', { origin: 'KHO THỬ - BẾN TRE', destination: 'NANSHA', vat_vnd: '3200000', amount_vnd: '43200000' })];
  world.vessel = { trips: { 31: { vessel: 'INTERASIA THU NGHIEM N099', etd: '2026-09-05', eta: '2026-09-09' }, 32: { vessel: 'TAU THU 002N', etd: '2026-09-06', eta: '2026-09-10' } } };
}));

test('Nội địa cộng cước tàu vượt đơn giá: DV hải quan âm, tô đỏ và nói kiểm lại', async () => withPage(async ({ page }) => {
  await fee(page, 31, OCEAN).waitFor();
  const bad = page.locator('tr[data-row="trip-31"] td.part-bad');
  assert.equal(await bad.innerText(), '−5.000.000');
  assert.match(await bad.getAttribute('title'), /kiểm lại/);
}, world => { book(world); Object.assign(world.trips[0], { domestic_vnd: '25000000', fee_lines: [{ id: 1, fee_type_id: OCEAN, amount_vnd: '-20000000', note: null }], other_fee_vnd: '-20000000' }); }));

test('Dán cả cột từ Excel vào Cước tàu và Nội địa: số dương trong Excel vào đúng dấu, ghép theo container', async () => withPage(async ({ page, world }) => {
  const paste = async (locator, text) => {
    await locator.focus();
    await page.evaluate(value => {
      const data = new DataTransfer();
      data.setData('text/plain', value);
      document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, text);
    await page.locator('.paste-review').waitFor();
  };
  await fee(page, 31, OCEAN).waitFor();
  await paste(fee(page, 31, OCEAN), '20,000,000\n21,500,000\n');
  assert.match(await page.locator('.paste-review').innerText(), /Ghi Cước tàu cho 2 chuyến/);
  await page.locator('.paste-write').click();
  await settled(page);
  assert.deepEqual(posts(world, '/api/v7/trips/fees/set').map(body => [body.target.trip_id, body.amount_vnd]), [[31, '-20000000'], [32, '-21500000']]);
  await paste(fee(page, 31, 'domestic'), 'DEMU1000002\t14,500,000\nDEMU1000001\t13,500,000\n');
  const review = await page.locator('.paste-review').innerText();
  assert.match(review, /Ghi Nội địa cho 2 chuyến/);
  await page.locator('.paste-write').click();
  await settled(page);
  assert.deepEqual(posts(world, '/api/v7/trips/domestic').map(body => [body.trip_id, body.domestic_vnd]), [[32, '14500000'], [31, '13500000']]);
  assert.equal(await cell(page, 32, 'DV hải quan'), '4.000.000');
}, book));

test('Khung 1265: chưa cuộn đã thấy trọn ô Cước tàu; tên "Phí phát sinh" tối đa hai dòng; chữ Hãng tàu không dính vạch ghim', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  await reload(page);
  await fee(page, 31, OCEAN).waitFor();
  const at = await page.evaluate(ocean => {
    const row = document.querySelector('.trip-list tr[data-row]'), box = document.querySelector('.trip-body-scroll');
    const extra = [...document.querySelectorAll('.ledger-head th')].find(th => th.innerText.includes('phát sinh'));
    return { scroll: box?.scrollLeft ?? 0, ocean: row.querySelector(`td[data-fee-type="${ocean}"]`).getBoundingClientRect().right, amount: row.lastElementChild.getBoundingClientRect().left,
      gap: parseFloat(getComputedStyle(row.cells[2]).paddingLeft), head: extra.getBoundingClientRect().width };
  }, OCEAN);
  assert.equal(at.scroll, 0);
  assert.ok(at.ocean <= at.amount - 14, `ô Cước tàu tới ${at.ocean}, cột ghim bắt đầu ở ${at.amount}`);
  assert.ok(at.gap >= 8 && at.head >= 78, JSON.stringify(at));
}, world => { book(world); world.consignee = null; }));

test('Cột Phí phát sinh có số thì rộng ra: mở ô Cước tàu bằng phím, ô gõ không nằm dưới cột Thành tiền ghim', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  await reload(page);
  await fee(page, 32, OCEAN).waitFor();
  await page.evaluate(([id, ocean]) => {
    const box = document.querySelector('.trip-body-scroll');   // cột rộng theo số nên khung này thường vừa cả bảng, không phải cuộn
    if (box) box.scrollLeft = 0;
    document.querySelector(`td.fee.own[data-fee-target="trip:${id}"][data-fee-type="${ocean}"]`).focus();
  }, [32, OCEAN]);
  await page.keyboard.press('Enter');
  const at = await page.evaluate(() => {
    const input = document.querySelector('.fee-own-input');
    return { input: input.getBoundingClientRect().right, amount: input.closest('tr').lastElementChild.getBoundingClientRect().left, pinned: input.closest('tr').cells[1].getBoundingClientRect().right,
      left: input.getBoundingClientRect().left };
  });
  assert.ok(at.input <= at.amount && at.left >= at.pinned, JSON.stringify(at));
}, world => {
  book(world);
  world.trips[0].fee_lines = [{ id: 901, fee_type_id: EXTRA, amount_vnd: '565000', note: null }];
  world.trips[0].other_fee_vnd = '565000'; world.trips[0].amount_vnd = '40565000';
}));

test('Cuộn ngang ở 1280×560: Số container đứng yên bên trái, Thành tiền bên phải; hàng cao một dòng', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1265, height: 560 });
  await reload(page);
  await fee(page, 31, OCEAN).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const seen = await page.evaluate(() => {
    const box = document.querySelector('.trip-body-scroll'), row = document.querySelector('.trip-list tr[data-row]');
    if (!box) return null;
    box.scrollLeft = box.scrollWidth;
    const edge = box.getBoundingClientRect();
    const hit = el => { const b = el.getBoundingClientRect(); const top = document.elementFromPoint(b.left + 20, b.top + b.height / 2); return (el === top || el.contains(top)) && b.left >= edge.left - 1 && b.right <= edge.right + 1; };
    return { container: hit(row.cells[1]), amount: hit(row.lastElementChild), head: hit(document.querySelector('.ledger-head th:nth-child(2)')) };
  });
  assert.deepEqual(seen, { container: true, amount: true, head: true });
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.trip-list tr[data-row]')].every(tr => tr.getBoundingClientRect().height <= 40)), true);
}, world => { book(world); world.consignee = { trips: {} }; }));

test('Tháng cũ: có cước tàu thì hiện đủ ba cột, gõ được như tháng này; sổ không có cột Cước tàu thì không có gì mới', async () => withPage(async ({ page, world }) => {
  await fee(page, 31, OCEAN).waitFor();
  assert.equal(await fee(page, 31, OCEAN).evaluate(td => td.classList.contains('fee-edit')), true);
  assert.equal(await cell(page, 31, 'DV hải quan'), '6.500.000');
  // Tháng cũ ghi một số gộp, chưa có khoản Cước tàu nào: không có cột thì Thành tiền cũng không tô cam.
  world.trips = [trip(31, '02', 'DEMU1000001')];
  world.version += 1;
  await reload(page);
  await page.locator('tr[data-row="trip-31"]').waitFor();
  assert.ok(!(await heads(page)).includes('Cước tàu') && (await heads(page)).includes('Đơn giá'), 'số gộp thì vẫn là Đơn giá');
  assert.equal(await page.locator('td.amount-over').count(), 0);
  world.bookColumns = [];
  world.todayMonth = '2026-09-01';
  world.version += 1;
  await reload(page);
  await page.locator('tr[data-row="trip-31"]').waitFor();
  const names = await heads(page);
  assert.deepEqual(names.slice(names.indexOf('Đơn giá')), ['Đơn giá', 'Neo', 'Điện', 'Ghép', 'Khác', 'VAT 8%', 'Thành tiền']);
  assert.ok(names.includes('Shipper'));
  await page.locator('td.fee-other').first().click();
  assert.equal(await page.locator('.fee-add-type option', { hasText: 'Cước tàu' }).count(), 0);
}, world => { book(world); world.todayMonth = '2026-10-01'; world.locks = [{ month: '2026-09-01', locked: true }];
  Object.assign(world.trips[0], { domestic_vnd: '13500000', fee_lines: [{ id: 1, fee_type_id: OCEAN, amount_vnd: '-20000000', note: null }], other_fee_vnd: '-20000000' }); }));

// CUOC-TAU-TRA-HO-01: tháng cũ là dòng sổ gốc, công ty trả hộ cước tàu. Số tự bịa, cộng ngang khớp: 6.600.000 + 15.000.000 + 3.029.630 + 43.400.000 + VAT 1.970.370.
const paidBook = world => {
  book(world);
  world.todayMonth = '2026-10-01';
  world.feeTypes.push({ id: PAID, name: 'Cước tàu trả hộ', kind: 'pass_through', sign: 'positive', system_key: null, active: true, sort: 13 });
  world.bookColumns = [EXTRA, OCEAN, PAID];
  world.trips = [];
  const line = (id, type, amount) => ({ id, fee_type_id: type, amount_vnd: amount, note: null });
  world.legacy = [{ id: 61, month: '2026-09-01', kind: 'trip', source_total_vnd: '70000000', editable: true, domestic_vnd: null, vat_vnd: '1970370',
    fee_lines: [line(1, OCEAN, '-43400000'), line(2, EXTRA, '3029630'), line(3, PAID, '43400000')],
    display: { row: 5, stt: '1', container: 'DEMU2000001', carrier: 'Tàu thử', date: '2026-09-02', from: 'Nơi A', to: 'Nơi B', unit_price: '65000000', flags: [] },
    current: { container: 'DEMU2000001', carrier: 'Tàu thử', event_date: '2026-09-02', origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: '65000000', other_fee_vnd: '3029630',
      counted_vnd: '68029630', month: '2026-09-01', deleted: false } }];
};
test('Tháng cũ, dòng sổ gốc: gõ được Nội địa, DV hải quan máy tính, Cước tàu trả hộ có cột riêng và không chịu VAT; các cột cộng ngang ra Thành tiền', async () => withPage(async ({ page, world }) => {
  const names = await heads(page);
  assert.deepEqual(names.slice(names.indexOf('Giá trọn gói')), ['Giá trọn gói', 'Cước tàu', 'DV hải quan', 'Nội địa', 'Phí phát sinh', 'Cước tàu trả hộ', 'Khác', 'VAT 8%', 'Thành tiền']);
  const texts = () => page.locator('tr[data-row="legacy-61"] > td.num').evaluateAll(list => list.map(td => {
    const copy = td.cloneNode(true);
    for (const node of copy.querySelectorAll('button, .fee-dash, .fee-plus')) node.remove();
    return copy.textContent.trim();
  }));
  assert.deepEqual(await texts(), ['65.000.000', '−43.400.000', '', '', '3.029.630', '43.400.000', '', '1.970.370', '70.000.000']);
  await typeInto(page, page.locator('td.fee.own[data-fee-target="legacy:61"][data-fee-type="domestic"]'), '15000000');
  assert.deepEqual(await texts(), ['65.000.000', '−43.400.000', '6.600.000', '15.000.000', '3.029.630', '43.400.000', '', '1.970.370', '70.000.000']);
  assert.deepEqual(posts(world, '/api/v7/legacy/edit').map(({ legacy_row_id, field, value }) => ({ legacy_row_id, field, value })), [{ legacy_row_id: 61, field: 'domestic_vnd', value: '15000000' }]);
  assert.equal(posts(world, '/api/v7/trips/domestic').length, 0);
  // Dòng Cộng có cả hai cột tách giá của dòng sổ gốc; công thức VAT bỏ phần trả hộ.
  assert.match(await page.locator('tr.month-sum, tr.subtotal, tfoot tr').first().innerText(), /6\.600\.000[\s\S]*15\.000\.000[\s\S]*1\.970\.370[\s\S]*70\.000\.000/);
  await page.locator('tr[data-row="legacy-61"] td.vat.calc').click();
  assert.equal((await page.locator('#cong-thuc-o').textContent()).replace(/\s+/g, ' '), '= (DV hải quan 6.600.000 + Nội địa 15.000.000 + Phí phát sinh 3.029.630) × 8%');
  // Xóa trắng ô: gửi chữ trống, hai cột tách giá trống lại, Thành tiền không đổi.
  const box = page.locator('td.fee.own[data-fee-target="legacy:61"][data-fee-type="domestic"]');
  await box.click();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.equal(posts(world, '/api/v7/legacy/edit').at(-1).value, '');
  assert.equal((await texts()).at(-1), '70.000.000');
  // Tháng hiện tại không có cont nào công ty trả hộ: cột đó không chiếm chỗ.
  world.todayMonth = '2026-09-01';
  world.legacy[0].fee_lines.pop();
  Object.assign(world.legacy[0].current, { counted_vnd: '24629630' });
  world.version += 1;
  await reload(page);
  await page.locator('tr[data-row="legacy-61"]').waitFor();
  assert.ok(!(await heads(page)).includes('Cước tàu trả hộ') && (await heads(page)).includes('Phí phát sinh'));
}, paidBook));

test('Điện thoại: khung chuyến ghi DV hải quan, Nội địa ngay dưới Giá trọn gói, cước tàu là dòng trừ', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  await page.locator('tr[data-row="trip-31"]').click();
  const lines = await page.locator('.ph-money .ph-line').evaluateAll(list => list.map(line => [...line.children].map(node => node.textContent.trim()).filter(Boolean).join(' ')));
  assert.deepEqual(lines, ['Giá trọn gói 40.000.000', 'trong đó DV hải quan 6.500.000', 'trong đó Nội địa 13.500.000', 'Cước tàu −20.000.000', 'VAT 8% 1.600.000',
    'Thành tiền 21.600.000 đ'], 'AUDIT-UX-1217: phí trống không chiếm dòng, dấu trừ nằm ở số');
}, world => { book(world); Object.assign(world.trips[0], { domestic_vnd: '13500000', fee_lines: [{ id: 1, fee_type_id: OCEAN, amount_vnd: '-20000000', note: null }], other_fee_vnd: '-20000000' });
  world.trips[0].vat_vnd = '1600000'; world.trips[0].amount_vnd = '21600000'; }));
