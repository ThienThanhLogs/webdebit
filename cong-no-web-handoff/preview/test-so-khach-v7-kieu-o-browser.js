/* Trình duyệt (Playwright): kiểu dáng của ô và dòng ở bảng chuyến Sổ khách (CHUAN-GIAO-DIEN-01, SO-KHACH-MOT-TO-01). Dòng "Điều chỉnh cả
 * tháng" cùng cột và cùng cộng vào tổng với tiền chuyến nên cùng kiểu số; rê, tích hay chọn vùng thì cả dòng một kiểu, kể cả ở cột ghim;
 * nút tắt và chỗ đang đứng bằng bàn phím nhìn ra được. So kiểu tính ra (computed style) giữa các ô, không ghim mã màu. Máy chủ giả, dữ
 * liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload } = require('./so-khach-v7-browser-world');

const MONTH = '2026-09-01', OCEAN = 40, EXTRA = [41, 42, 43, 44];
const trip = (id, price, extra = {}) => ({ id, month: MONTH, container: `DEMU70000${id}`, carrier: 'Tàu thử', shipper: 'Chủ thử', event_date: `2026-09-${id}`,
  origin: 'Kho Mẫu', destination: 'Cảng Mẫu', unit_price_vnd: price, other_fee_vnd: null, amount_vnd: price, status: 'confirmed', is_missing_price: price === null,
  is_fee_only: false, editable: true, info_editable: true, deleted: false, fee_lines: [], ...extra });
const book = world => {
  world.todayMonth = MONTH;
  world.feeColumns = [1, 2, 3];
  world.legacy = [];
  world.trips = [trip(11, '12000000'), trip(12, null), trip(13, '15000000'), trip(14, '13000000', { status: 'pending_review' })];
  world.adjustments = [{ id: 70, month: MONTH, trip_id: null, legacy_row_id: null, amount_vnd: '-300000', note: 'Bớt theo thỏa thuận' }];
  world.receipts = [{ id: 1, pid: 'PH-001', date: '2026-09-10', method: 'THU TIỀN', amount_vnd: '20000000', reference: 'Đợt một', voided_by_event: null, void_reason: null,
    allocations: [{ id: 1, month: MONTH, kind: 'debt', amount_vnd: '20000000', superseded_by_event: null }] }];
};
// Đủ cột Cước tàu, bốn cột riêng và VAT: bảng rộng hơn khung ở 1280px nên Số container và Thành tiền được ghim.
const wideBook = world => {
  book(world);
  world.feeTypes.push({ id: OCEAN, name: 'Cước tàu', kind: 'service', sign: 'negative', system_key: 'ocean', active: true, sort: 103 },
    ...EXTRA.map((id, index) => ({ id, name: `Phí riêng ${index + 1}`, kind: 'service', sign: 'positive', system_key: null, active: true, sort: 60 + index })));
  world.bookColumns = [...EXTRA, OCEAN];
  world.vat = [{ from_month: MONTH, base: 'row' }];
  for (const item of world.trips) {
    item.fee_lines = [{ id: 950 + item.id, fee_type_id: OCEAN, amount_vnd: '-4000000', note: null }, { id: 980 + item.id, fee_type_id: EXTRA[item.id % 4], amount_vnd: '250000', note: null }];
  }
};

const row = id => `tr[data-row="trip-${id}"]`;
const ADJUST_ROW = 'tr.adjustment', ADJUST = `${ADJUST_ROW}>td:last-child`, AMOUNT = `${row(11)}>td.trip-amount`;
// Chỗ đứng và kiểu của chính con số (không tính nút ⋯ cùng ô); `seen`: không bị cột khác che, không nằm ngoài khung.
const money = (page, selector) => page.evaluate(selector => {
  const cell = document.querySelector(selector), text = [...cell.childNodes].find(node => node.nodeType === 3 && node.data.trim()), range = document.createRange();
  range.selectNodeContents(text);
  const box = range.getBoundingClientRect(), style = getComputedStyle(cell), hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return { text: range.toString(), right: Math.round(box.right), seen: cell === hit || cell.contains(hit),
    look: [style.fontFamily, style.fontSize, style.fontWeight, style.color, style.fontVariantNumeric].join(' ') };
}, selector);
// Giá trị khác nhau của một thuộc tính CSS ở các ô nhìn thấy của một dòng: dòng cùng một kiểu thì chỉ có một giá trị.
const kinds = (page, selector, property) => page.evaluate(([selector, property]) => [...new Set([...document.querySelector(selector).cells]
  .filter(cell => cell.getBoundingClientRect().width > 1).map(cell => getComputedStyle(cell)[property]))], [selector, property]);
const frame = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));

test('bảng rộng hơn khung: tiền điều chỉnh cả tháng luôn thấy, thẳng cột và cùng kiểu với tiền chuyến', async () => withPage(async ({ page }) => {
  await page.locator('.ledger-book.fee-over').waitFor();
  for (const scroll of [0, 9999]) {
    // Kéo dòng vào khung trước rồi mới đặt chỗ cuộn ngang: scrollIntoView tự cuộn ngang tới ô đang khuất.
    await page.locator(ADJUST_ROW).evaluate(item => item.scrollIntoView({ block: 'center' }));
    await page.evaluate(left => { document.querySelector('.trip-body-scroll').scrollLeft = left; }, scroll);
    await frame(page);
    const adjust = await money(page, ADJUST), amount = await money(page, AMOUNT);
    assert.equal(adjust.text, '−300.000');
    assert.ok(adjust.seen && amount.seen, `cuộn ${scroll}: hai số không nằm ngoài khung hay dưới cột khác`);
    assert.ok(Math.abs(adjust.right - amount.right) <= 1, `thẳng mép phải: ${adjust.right} và ${amount.right}`);
    assert.equal(adjust.look, amount.look);
  }
}, wideBook));

for (const [name, setup] of [['vừa khung', book], ['rộng hơn khung', wideBook]]) {
  test(`bảng ${name}: tích hay rê vào một dòng thì mọi ô một kiểu, dòng điều chỉnh cũng vậy; ô tích thẳng cột`, async () => withPage(async ({ page }) => {
    const left = selector => page.locator(`${selector} .row-pick`).evaluate(box => box.getBoundingClientRect().left);
    assert.equal(await left(ADJUST_ROW), await left(row(11)), 'ô tích của dòng điều chỉnh thẳng với ô tích của chuyến');
    for (const selector of [row(11), row(12), ADJUST_ROW]) {
      const before = await kinds(page, selector, 'backgroundColor');
      await page.locator(`${selector} .row-pick`).check();
      const ticked = await kinds(page, selector, 'backgroundColor');
      assert.equal(ticked.length, 1, `${selector} đang tích: ${ticked.join(' ')}`);
      assert.notDeepEqual(ticked, before, `${selector}: tích rồi phải nhìn ra`);
      await page.locator(`${selector} .row-pick`).uncheck();
      assert.deepEqual(await kinds(page, selector, 'backgroundColor'), before, `${selector}: bỏ tích thì nền trở lại`);
      await page.mouse.move(2, 2);
      assert.deepEqual(await kinds(page, selector, 'backgroundImage'), ['none']);
      await page.locator(`${selector}>td:last-child`).hover({ position: { x: 6, y: 6 } });
      const over = await kinds(page, selector, 'backgroundImage');
      assert.ok(over.length === 1 && over[0] !== 'none', `${selector} đang rê: ${over.join(' ')}`);
    }
    assert.match(await page.locator(`${row(12)} td.missing`).innerText(), /Thiếu giá/);
  }, setup));
}

test('bảng rộng hơn khung: vùng ô đang chọn có đủ bốn cạnh, kể cả ở cột ghim và ở dòng con trỏ đang đứng', async () => withPage(async ({ page }) => {
  const box = selector => page.locator(selector).boundingBox();
  const from = await box(`${row(11)} td.unit-price`), to = await box(`${row(13)} td.trip-amount`);
  await page.mouse.move(from.x + 12, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
  await page.mouse.move(to.x + 20, to.y + 12, { steps: 12 });
  await page.mouse.up();
  await page.locator(`${row(13)} td.trip-amount.range-right`).waitFor();
  const drawn = (side, shadow) => page.locator(`td.range-${side}`).evaluateAll((cells, shadow) => cells.map(cell => getComputedStyle(cell).boxShadow.includes(shadow)), shadow);
  for (const [side, shadow] of [['top', '0px 2px 0px 0px inset'], ['bottom', '0px -2px 0px 0px inset'], ['left', '2px 0px 0px 0px inset'], ['right', '-2px 0px 0px 0px inset']]) {
    const cells = await drawn(side, shadow);
    assert.ok(cells.length > 0 && cells.every(Boolean), `cạnh ${side}: ${cells.join(' ')}`);
  }
}, wideBook));

test('bàn phím: mọi chỗ nhận tiêu điểm trong sổ có viền của web, không còn viền mặc định của trình duyệt', async () => withPage(async ({ page }) => {
  await page.keyboard.press('Tab');
  const plain = await page.evaluate(() => [...document.querySelectorAll('#app :is(button,a[href],summary,input,select,[tabindex])')].filter(node => {
    if (!node.offsetParent || getComputedStyle(node).visibility === 'hidden') return false;
    node.focus();
    return document.activeElement === node && getComputedStyle(node).outlineStyle === 'auto';
  }).map(node => node.className || node.tagName));
  assert.deepEqual([...new Set(plain)], []);
}, book));

test('khách chưa ghi được (chưa có số dư đầu hiệu lực): nút "Điều chỉnh…" tắt và nhìn ra là tắt, như nút ghi phiếu', async () => withPage(async ({ page, world }) => {
  const look = selector => page.locator(selector).evaluate(button => ({ off: button.disabled, opacity: getComputedStyle(button).opacity, cursor: getComputedStyle(button).cursor }));
  assert.deepEqual(await look('.add-month-adjustment'), { off: false, opacity: '1', cursor: 'pointer' });
  world.status = 'inactive';
  await reload(page);
  await page.locator('.add-month-adjustment').waitFor();
  const off = await look('.add-month-adjustment');
  assert.ok(off.off && Number(off.opacity) < 1, JSON.stringify(off));
  assert.deepEqual(off, await look('.entry-open'));
}, book));

test('điện thoại: tiền điều chỉnh cùng kiểu và thẳng mép phải với tiền chuyến, ghi chú dài không tràn', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  await page.locator('.trip-card tr.ph-row').first().waitFor();
  const at = async selector => { await page.locator(selector).first().evaluate(cell => cell.scrollIntoView({ block: 'center' })); return money(page, selector); };
  const adjust = await at(ADJUST), amount = await at(AMOUNT);
  assert.ok(adjust.seen && Math.abs(adjust.right - amount.right) <= 1, `${adjust.right} và ${amount.right}`);
  assert.equal(adjust.look, amount.look);
  const spill = await page.locator(ADJUST_ROW).evaluateAll(rows => rows.map(item => {
    const label = [...item.cells].find(cell => !cell.matches('.num,.row-stt')), box = item.getBoundingClientRect();
    return label.scrollHeight > label.clientHeight + 1 || label.getBoundingClientRect().bottom > box.bottom + 1;
  }));
  assert.deepEqual(spill, [false, false]);
}, world => {
  book(world);
  world.adjustments.push({ id: 71, month: MONTH, trip_id: null, legacy_row_id: null, amount_vnd: '1250000', note: 'Phụ thu chờ bãi ba ngày theo biên bản giao nhận của kho mẫu' });
}));
