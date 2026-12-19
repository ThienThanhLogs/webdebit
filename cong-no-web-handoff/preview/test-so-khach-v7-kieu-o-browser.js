/* Trình duyệt (Playwright) cho kiểu dáng theo vai trò ở bảng chuyến Sổ khách (CHUAN-GIAO-DIEN-01, SO-DOI-SOAT-01): hai khoản tiền cùng cột
 * cùng kiểu, ô ghim giữ màu cột và màu trạng thái của dòng, nhãn bấm được khác nhãn chỉ để đọc, nút tắt và tiêu điểm nhìn ra được.
 * So kiểu tính ra (computed style) giữa các ô, không ghim mã màu. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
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
  world.psFees = { snapshot_sha256: 'b'.repeat(64), ready_count: 0, ready: [], waived: [], review_count: 1,
    review: [{ key: 'k13', source_row: 13, container: 'DEMU7000013', date: '2026-09-13', month: '2026-09', bill_month: '09/2026', ps_source: 'PS T9', target_kind: 'trip',
      target_id: 13, status: 'WEB_NO_FEE', keepable: true, ps_total: '3000000', web_total: '0', before: [], after: [], message: '', source_fingerprint: '3'.repeat(64) }] };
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
const ADJUST = 'tr.adjustment>td:last-child', AMOUNT = 'tr[data-row="trip-11"]>td.trip-amount';
// Khung chữ (không phải khung ô) của số tiền, và kiểu chữ của nó.
const money = (page, selector) => page.evaluate(selector => {
  const cell = document.querySelector(selector), walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT), range = document.createRange();
  while (walker.nextNode()) if (/\d/.test(walker.currentNode.data)) { range.selectNodeContents(walker.currentNode); break; }
  const box = range.getBoundingClientRect(), style = getComputedStyle(cell), hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return { text: range.toString(), left: Math.round(box.left), right: Math.round(box.right), seen: cell === hit || cell.contains(hit),
    look: [style.fontFamily, style.fontSize, style.fontWeight, style.color, style.fontVariantNumeric].join(' ') };
}, selector);
const rowTones = (page, row) => page.evaluate(row => [...new Set([...document.querySelector(`tr[data-row="${row}"]`).cells]
  .filter(cell => cell.getBoundingClientRect().width > 1).map(cell => getComputedStyle(cell).backgroundColor))], row);
const frame = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));

test('bảng rộng hơn khung: tiền điều chỉnh cả tháng luôn thấy, thẳng cột và cùng kiểu với tiền chuyến', async () => withPage(async ({ page }) => {
  await page.locator('.ledger-book.fee-over').waitFor();
  for (const scroll of [0, 9999]) {
    // Kéo dòng vào khung trước rồi mới đặt chỗ cuộn ngang: scrollIntoView tự cuộn ngang tới ô đang khuất.
    await page.locator('tr.adjustment').evaluate(row => row.scrollIntoView({ block: 'center' }));
    await page.evaluate(left => { document.querySelector('.trip-body-scroll').scrollLeft = left; }, scroll);
    await frame(page);
    const adjust = await money(page, ADJUST), amount = await money(page, AMOUNT);
    assert.equal(adjust.text, '−300.000');
    assert.ok(adjust.seen && amount.seen, `cuộn ${scroll}: số điều chỉnh không nằm ngoài khung hay dưới cột khác`);
    assert.ok(Math.abs(adjust.right - amount.right) <= 1, `thẳng mép phải: ${adjust.right} và ${amount.right}`);
    assert.equal(adjust.look, amount.look);
  }
}, wideBook));

for (const [name, setup] of [['vừa khung', book], ['rộng hơn khung', wideBook]]) {
  test(`bảng ${name}: Thành tiền nền trắng như cả bảng; tích dòng thì mọi ô một nền, chữ báo thiếu giá còn nguyên`, async () => withPage(async ({ page }) => {
    const tone = selector => page.locator(selector).first().evaluate(cell => getComputedStyle(cell).backgroundColor);
    const plain = await tone(AMOUNT), token = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.background = 'var(--col-total-body)';
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    });
    assert.equal(plain, token, 'màu thân cột Thành tiền, ghim hay không');
    const before = await rowTones(page, 'trip-11');
    for (const row of ['trip-11', 'trip-12']) {
      await page.locator(`tr[data-row="${row}"] .row-pick`).check();
      const tones = await rowTones(page, row);
      assert.equal(tones.length, 1, `${row}: ${tones.join(' ')}`);
    }
    assert.match(await page.locator('tr[data-row="trip-12"] td.missing').innerText(), /chưa có giá/);
    await page.locator('tr[data-row="trip-11"] .row-pick').uncheck();
    assert.deepEqual(await rowTones(page, 'trip-11'), before, 'bỏ tích thì nền cũ trở lại');
  }, setup));
}

test('bảng rộng hơn khung: vạch dòng đang rê và viền vùng ô chọn không đứt ở hai cột ghim', async () => withPage(async ({ page }) => {
  const inset = row => page.evaluate(row => [...document.querySelector(row).cells].filter(cell => cell.getBoundingClientRect().width > 1)
    .map(cell => /inset/.test(getComputedStyle(cell).boxShadow)), row);
  await page.locator('tr[data-row="trip-13"] td.route-cell').hover();
  assert.ok((await inset('tr[data-row="trip-13"]')).every(Boolean), 'đủ vạch từ STT tới Thành tiền');
  await page.locator('tr.adjustment>td').nth(1).hover({ position: { x: 60, y: 10 } });
  assert.ok((await inset('tr.adjustment')).every(Boolean), 'dòng điều chỉnh cũng có vạch');
  const from = await page.locator('tr[data-row="trip-11"] td.unit-price').boundingBox(), to = await page.locator('tr[data-row="trip-13"] td.trip-amount').boundingBox();
  await page.mouse.move(from.x + 12, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
  await page.mouse.move(to.x + 20, to.y + 12, { steps: 12 });
  await page.mouse.up();
  await page.locator('tr[data-row="trip-13"] td.trip-amount.range-right').waitFor();
  // Con trỏ còn đứng ở dòng cuối vùng: viền vùng (2px) thắng vạch rê (1px), cạnh phải có ở cột ghim.
  const edge = await page.locator('td.range-right').evaluateAll(cells => cells.map(cell => /-2px 0px 0px 0px inset/.test(getComputedStyle(cell).boxShadow)));
  assert.deepEqual(edge, [true, true, true]);
  const bottom = await page.locator('td.range-bottom').evaluateAll(cells => cells.every(cell => /0px -2px 0px 0px inset/.test(getComputedStyle(cell).boxShadow)));
  assert.equal(bottom, true);
}, wideBook));

// Một kiểu nhãn trạng thái (GOT-HINH-THUC-01): chữ, không viên, không viền; gạch chân là dấu duy nhất của nhãn bấm được.
test('Đối soát: nhãn bấm được có gạch chân, nhãn chỉ để đọc không có', async () => withPage(async ({ page }) => {
  await page.locator('[data-recon="true"]').click();
  await page.locator('.trip-todo').first().waitFor();
  const pills = await page.evaluate(() => [...document.querySelectorAll('#app :is(.cn-tag,.row-tag,.month-missing,.trip-todo,.sheet-diff)')].filter(node => node.offsetParent)
    .map(node => ({ text: node.textContent.trim(), button: node.tagName === 'BUTTON', line: getComputedStyle(node).textDecorationLine === 'underline' })));
  assert.deepEqual(pills.filter(pill => pill.button !== pill.line), []);
  assert.ok(pills.some(pill => pill.button) && pills.some(pill => !pill.button), JSON.stringify(pills));
}, world => {
  book(world);
  world.receipts = [{ id: 1, pid: 'PH-001', date: '2026-09-10', method: 'THU TIỀN', amount_vnd: '20000000', reference: null, voided_by_event: null, void_reason: null,
    allocations: [{ id: 1, month: MONTH, kind: 'debt', amount_vnd: '20000000', superseded_by_event: null }] }];
}));

test('bàn phím: mọi chỗ nhận tiêu điểm trong sổ có viền của web, không còn viền mặc định của trình duyệt', async () => withPage(async ({ page }) => {
  await page.keyboard.press('Tab');
  const plain = await page.evaluate(() => [...document.querySelectorAll('#app :is(button,a[href],summary,input,select,[tabindex])')].filter(node => {
    if (!node.offsetParent || getComputedStyle(node).visibility === 'hidden') return false;
    node.focus();
    return document.activeElement === node && getComputedStyle(node).outlineStyle === 'auto';
  }).map(node => node.className || node.tagName));
  assert.deepEqual([...new Set(plain)], []);
}, world => {
  book(world);
  world.receipts = [{ id: 1, pid: 'PH-001', date: '2026-09-10', method: 'THU TIỀN', amount_vnd: '20000000', reference: 'Đợt một', voided_by_event: null, void_reason: null,
    allocations: [{ id: 1, month: MONTH, kind: 'debt', amount_vnd: '20000000', superseded_by_event: null }] }];
}));

test('khách chưa ghi được (chưa có số dư đầu hiệu lực): nút "+ Điều chỉnh cả tháng" tắt và nhìn khác nút bật', async () => withPage(async ({ page, world }) => {
  const look = () => page.locator('.add-month-adjustment').evaluate(button => ({ off: button.disabled, opacity: getComputedStyle(button).opacity, cursor: getComputedStyle(button).cursor }));
  assert.deepEqual(await look(), { off: false, opacity: '1', cursor: 'pointer' });
  world.status = 'inactive';
  await reload(page);
  await page.locator('.add-month-adjustment').waitFor();
  assert.deepEqual(await look(), { off: true, opacity: '0.55', cursor: 'not-allowed' });
}, book));

test('điện thoại: dòng điều chỉnh có số ở mép phải như dòng chuyến, không bị ⋯ đè, ghi chú dài không tràn', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  await page.locator('.trip-card tr.ph-row').first().waitFor();
  await page.locator(ADJUST).first().evaluate(cell => cell.scrollIntoView({ block: 'center' }));
  const adjust = await money(page, ADJUST);
  await page.locator(AMOUNT).evaluate(cell => cell.scrollIntoView({ block: 'center' }));
  const amount = await money(page, AMOUNT);
  assert.ok(adjust.seen && Math.abs(adjust.right - amount.right) <= 1, `${adjust.right} và ${amount.right}`);
  assert.equal(adjust.look, amount.look);
  const rows = await page.evaluate(() => [...document.querySelectorAll('tr.adjustment')].map(row => {
    const label = [...row.cells].find(cell => !cell.matches('.num,.row-stt')), more = row.querySelector('.row-more').getBoundingClientRect(), box = row.getBoundingClientRect();
    return { more: [Math.round(more.width), Math.round(more.height)], spill: label.scrollHeight > label.clientHeight + 1 || label.getBoundingClientRect().bottom > box.bottom + 1,
      pick: Boolean(row.querySelector('.row-pick')?.offsetParent) };
  }));
  assert.deepEqual(rows, [0, 1].map(() => ({ more: [40, 40], spill: false, pick: false })));
  const moreRight = await page.locator('tr.adjustment .row-more').first().evaluate(button => button.getBoundingClientRect().right);
  assert.ok(moreRight <= adjust.left, `⋯ (${moreRight}) đứng trước số (${adjust.left})`);
  // Nhãn "n chưa giá" vẽ cao 26px, chạm được trong 40px (DIEN-THOAI-NUT-01).
  const reach = await page.locator('.month-missing').evaluate(button => {
    button.scrollIntoView({ block: 'center' });
    const box = button.getBoundingClientRect(), x = box.left + box.width / 2, middle = box.top + box.height / 2;
    return [-19, 19].map(step => button.contains(document.elementFromPoint(x, middle + step)));
  });
  assert.deepEqual(reach, [true, true]);
}, world => {
  book(world);
  world.adjustments.push({ id: 71, month: MONTH, trip_id: null, legacy_row_id: null, amount_vnd: '1250000', note: 'Phụ thu chờ bãi ba ngày theo biên bản giao nhận của kho mẫu' });
}));

// Nền màu của hàng không phải dấu duy nhất: bỏ màu vẫn biết hàng nào khác Sheet và khác gì, không phải chạm mở từng hàng.
test('điện thoại: hàng khác Sheet ghi chữ dưới số container, cùng chữ với nhãn ở máy tính', async () => withPage(async ({ page }) => {
  const label = id => page.locator(`tr[data-row="trip-${id}"] .sheet-tag`).evaluate(tag => tag.firstChild.textContent);
  const desktop = [await label(11), await label(13)];
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await reload(page);
    await page.locator('tr.ph-row.sheet-conflict').first().waitFor();
    const rows = await page.locator('tr.ph-row.sheet-conflict').evaluateAll(list => list.map(row => {
      const note = row.querySelector('.ph-khac'), tag = row.querySelector('.sheet-tag');
      return { text: note?.offsetParent ? note.textContent : '', cut: note ? note.scrollWidth > note.clientWidth : null, same: note ? getComputedStyle(note).color === getComputedStyle(tag).color : null };
    }));
    assert.deepEqual(rows, desktop.map(text => ({ text, cut: false, same: true })), `khổ ${width}`);
  }
  assert.deepEqual(desktop, ['Booking đổi', 'Khác ngày']);
}, world => {
  book(world);
  const item = (id, field, date) => ({ sync_state: 'CONFLICT', existing_id: id, existing_kind: 'trip', changed_fields: [field], container: world.trips.find(trip => trip.id === id).container, event_date: date, source_row: id });
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 2, items: [item(11, 'booking', '2026-09-11'), item(13, 'event_date', '2026-09-23')] };
}));
