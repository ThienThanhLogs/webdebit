/* Trình duyệt (Playwright) cho bảng chuyến một kiểu xem, nút lọc "Cần xử lý (n)", gợi ý tháng của phiếu, lối về tháng này và khối phiếu thu trên
 * Sổ khách (SO-KHACH-MOT-TO-01, specs/so-khach-mot-to.md; thay hai kiểu xem Đối soát / Chi tiết của SO-DOI-SOAT-01). Máy chủ giả, dữ liệu giả,
 * không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, viewMonth, posts, settled } = require('./so-khach-v7-browser-world');

const trip = (id, day, container, extra = {}) => ({ id, month: '2026-09-01', container, carrier: 'Tàu thử', shipper: 'Chủ thử',
  event_date: `2026-09-${day}`, origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: '40000000', other_fee_vnd: null, amount_vnd: '40000000',
  status: 'confirmed', is_missing_price: false, is_fee_only: false, editable: true, info_editable: true, deleted: false, fee_lines: [], ...extra });
const book = world => {
  world.todayMonth = '2026-10-01';
  world.legacy = [];
  world.feeColumns = [1, 2, 3];
  world.vat = [{ from_month: '2026-09-01', base: 'row' }];
  world.trips = [trip(31, '02', 'DEMU1000001', { vat_vnd: '3200000', amount_vnd: '43200000' }),
    trip(32, '03', 'DEMU1000002', { unit_price_vnd: null, amount_vnd: null, is_missing_price: true })];
};
const visibleHeads = page => page.evaluate(() => [...document.querySelectorAll('.ledger-head th')]
  .filter(th => th.getBoundingClientRect().width > 0).map(th => th.textContent.trim()));
const sideways = page => page.evaluate(() => {
  const box = document.querySelector('.trip-body-scroll') ?? document.querySelector('.trip-card');
  return [box.scrollWidth - box.clientWidth, document.documentElement.scrollWidth - innerWidth];
});

// Các chuyến đang thấy trong bảng (bộ lọc ẩn bằng CSS).
const shownTrips = page => page.evaluate(() => [...document.querySelectorAll('.trip-list tr[data-row]')].filter(tr => tr.offsetHeight).map(tr => tr.dataset.row.slice(5)));
const filtering = page => page.getAttribute('.todo-filter', 'aria-pressed');

test('Bảng chuyến một kiểu xem: đủ cột tiền mà không kéo ngang, dòng không cao lên, tổng tháng thẳng cột Thành tiền; công thức xem được, Tab không rơi vào ô ẩn', async () => withPage(async ({ page, world }) => {
  assert.equal(await page.locator('.view-switch, [data-recon]').count(), 0);
  const heads = await visibleHeads(page);
  assert.deepEqual(['STT', 'Số container', 'Hãng tàu', 'Shipper', 'Ngày chuyến', 'Tuyến', 'Đơn giá', 'VAT 8%', 'Khác', 'Thành tiền'].filter(name => !heads.includes(name)), [], heads.join());
  assert.deepEqual(await sideways(page), [0, 0]);
  assert.deepEqual(await page.evaluate(() => [...new Set([...document.querySelectorAll('.trip-list tr[data-row]')].map(tr => tr.offsetHeight))]), [35]);
  assert.ok(await page.evaluate(() => {
    const right = selector => document.querySelector(selector).getBoundingClientRect().right;
    return Math.abs(right('tr.subtotal .amount-total') - right('tr[data-row="trip-31"] .trip-amount')) < 1;
  }));
  await page.locator('tr[data-row="trip-31"] td.trip-amount').click({ position: { x: 60, y: 10 } });
  assert.equal(await page.locator('#cong-thuc-o').innerText(), '= Đơn giá 40.000.000 + VAT 3.200.000');
  await page.keyboard.press('Shift+Tab');
  assert.ok(await page.evaluate(() => document.activeElement.getBoundingClientRect().width > 0));
  assert.deepEqual(posts(world), []);
}, book));

test('Cần xử lý: còn đúng chuyến thiếu giá, con trỏ ở ô phải gõ; Esc hoặc bấm lại về đủ bảng, đổi tháng và tải lại thì về đủ bảng', async () => withPage(async ({ page, world }) => {
  const button = page.locator('.todo-filter');
  assert.deepEqual([await button.innerText(), await filtering(page), await shownTrips(page)], ['Cần xử lý (1)', 'false', ['31', '32']]);
  await button.click();
  assert.deepEqual([await filtering(page), await shownTrips(page)], ['true', ['32']]);
  assert.ok(await page.evaluate(() => document.activeElement.matches('tr[data-row="trip-32"] td.unit-price')));
  // Dòng tổng là tổng cả tháng: đang lọc thì ẩn để không đọc nhầm là tổng của các dòng còn lại.
  assert.equal(await page.locator('.amount-total').isVisible(), false);
  await page.keyboard.press('Escape');
  assert.deepEqual([await filtering(page), await shownTrips(page), await page.locator('.amount-total').isVisible()], ['false', ['31', '32'], true]);
  await button.click();
  await button.click();
  assert.deepEqual([await filtering(page), await shownTrips(page)], ['false', ['31', '32']]);
  await button.click();
  await viewMonth(page, '2026-10');
  await viewMonth(page, '2026-09');
  assert.equal(await filtering(page), 'false', 'sang tháng khác thì thôi lọc');
  await button.click();
  await reload(page);
  assert.equal(await filtering(page), 'false', 'tải lại thì thôi lọc');
  assert.deepEqual(posts(world), []);
}, book));

// Sổ có cột Cước tàu và đủ loại việc: 31 xong, 32 chưa giá và có phí chưa tính, 33 khác loại phí, 34 chưa trừ cước tàu và có phí chưa tính, 35 lệch phí.
const OCEAN = 40;
const asks = world => {
  book(world);
  world.feeTypes.push({ id: OCEAN, name: 'Cước tàu', kind: 'service', sign: 'negative', system_key: 'ocean', active: true, sort: 103 });
  world.bookColumns = [OCEAN];
  world.vat = [];
  const full = (id, day) => trip(id, day, `DEMU10000${id}`, { origin: 'Kho Mẫu Thử Nghiệm Số 15', destination: 'Cảng Mẫu Thử Hai', unit_price_vnd: '152000000', other_fee_vnd: '-26000000',
    amount_vnd: '126000000', fee_lines: [{ id: 900 + id, fee_type_id: OCEAN, amount_vnd: '-26000000', note: null }] });
  world.trips = [full(31, '02'), trip(32, '03', 'DEMU1000032', { unit_price_vnd: null, amount_vnd: null, is_missing_price: true }), full(33, '04'),
    trip(34, '05', 'DEMU1000034', { unit_price_vnd: '152000000', amount_vnd: '152000000' }), full(35, '06')];
  const ask = (id, status, ps, web) => ({ key: `k${id}`, source_row: id, container: `DEMU10000${id}`, date: `2026-09-0${id - 29}`, month: '2026-09', bill_month: '09/2026', ps_source: 'PS T9',
    target_kind: 'trip', target_id: id, status, keepable: true, ps_total: ps, web_total: web, before: [], after: [], message: '', source_fingerprint: String(id % 10).repeat(64) });
  world.psFees = { snapshot_sha256: 'b'.repeat(64), ready_count: 0, ready: [], waived: [], review_count: 4, review: [ask(32, 'WEB_NO_FEE', '1200000', '0'),
    ask(33, 'TYPED_CONFLICT', '700000', '700000'), ask(34, 'WEB_NO_FEE', '1200000', '0'), ask(35, 'TOTAL_DIFF', '900000', '400000')] };
};
// Dấu của từng việc ở đúng ô phải làm: ô Đơn giá thiếu giá, ô Cước tàu chưa nhập, góc ô phụ phí cần xem.
const MARKS = { gia: 'td.missing.unit-price', cuoc: 'td.fee-ask', phi: '.ps-mark' };
const mark = (page, id, kind) => page.locator(`tr[data-row="trip-${id}"] ${MARKS[kind]}`);

test('Cần xử lý: mỗi việc còn thiếu có dấu ở đúng ô phải làm, dấu không đẩy số; bấm dấu nào mở đúng việc đó', async () => withPage(async ({ page, world }) => {
  const kinds = () => page.evaluate(names => Object.fromEntries([...document.querySelectorAll('.trip-list tr[data-row]')]
    .map(tr => [tr.dataset.row.slice(5), Object.keys(names).filter(name => tr.querySelector(names[name]))])), MARKS);
  assert.deepEqual(await kinds(), { 31: [], 32: ['gia', 'phi'], 33: ['phi'], 34: ['cuoc', 'phi'], 35: ['phi'] });
  // Số của mọi dòng thẳng mép phải, không rớt dòng, nhãn đủ chữ, ở mọi bề ngang có bảng chi tiết.
  for (const width of [1000, 1100, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await reload(page);
    assert.equal(await page.locator('.todo-filter').innerText(), 'Cần xử lý (4)');
    const seen = await page.evaluate(() => {
      const rights = [], broken = [];
      for (const td of document.querySelectorAll('.trip-list tr[data-row]>td.trip-amount')) {
        const walker = document.createTreeWalker(td, NodeFilter.SHOW_TEXT, node => (node.parentElement.closest('button,small') || !node.textContent.trim() ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT));
        const range = document.createRange();
        range.selectNodeContents(walker.nextNode());
        if (range.getClientRects().length !== 1) broken.push(td.textContent);
        rights.push(Math.round(range.getBoundingClientRect().right));
      }
      return { rights: [...new Set(rights)].length, broken, cut: [...document.querySelectorAll('.cell-tag')].filter(tag => tag.scrollWidth > tag.clientWidth).map(tag => tag.textContent) };
    });
    assert.deepEqual(seen, { rights: 1, broken: [], cut: [] }, `${width}px`);
  }
  await page.locator('.todo-filter').click();
  assert.deepEqual(await shownTrips(page), ['32', '33', '34', '35']);
  // Dòng hai việc: bấm ô Cước tàu thì gõ cước ngay tại ô, không mở hộp phụ phí; bấm góc ô thì mở hộp phụ phí.
  await mark(page, 34, 'cuoc').click();
  assert.equal(await page.locator('tr[data-row="trip-34"] td.fee-ask input').count(), 1);
  assert.equal(await page.locator('.ps-pop').count(), 0);
  await page.keyboard.press('Escape');
  await mark(page, 34, 'phi').click();
  assert.equal(await page.locator('.ps-pop').count(), 1);
  assert.equal(await filtering(page), 'true');
  assert.deepEqual(posts(world), []);
}, asks));

test('Đang lọc, mở hộp phụ phí tại dấu: Esc, nút đóng, bấm ngoài đều giữ bộ lọc, chỗ cuộn và trả con trỏ về dấu, không ghi gì', async () => withPage(async ({ page, world }) => {
  for (const width of [1280, 800]) {
    await page.setViewportSize({ width, height: 620 });
    await reload(page);
    await page.addStyleTag({ content: 'body{padding-bottom:900px}' });   // sổ giả ngắn: thêm chỗ để trang cuộn được
    await page.locator('.todo-filter').click();
    const look = () => page.evaluate(() => ({ on: document.querySelector('.todo-filter').getAttribute('aria-pressed'), y: Math.round(scrollY),
      rows: [...document.querySelectorAll('.trip-list tr[data-row]')].filter(tr => tr.offsetHeight).length,
      row: Math.round(document.querySelector('tr[data-row="trip-33"]').getBoundingClientRect().top) }));
    // Bảng rộng hơn khung thì ô Khác nằm dưới cột ghim: bấm bằng bàn phím như người dùng Tab tới, bảng tự cuộn cho thấy ô.
    await mark(page, 33, 'phi').scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollTo(0, 60));
    const before = await look();
    assert.deepEqual([before.on, before.y, before.rows], ['true', 60, 4]);
    for (const close of [() => page.keyboard.press('Escape'), () => page.click('.ps-pop-close'), () => page.locator('.trip-toolbar h3').click()]) {
      const tag = mark(page, 33, 'phi');
      await tag.focus();
      await page.keyboard.press('Enter');
      const box = await page.evaluate(() => {
        const rect = node => { const { left, right, top, bottom } = node.getBoundingClientRect(); return { left, right, top, bottom }; };
        const from = document.querySelector('tr[data-row="trip-33"] .ps-mark');
        return { pop: rect(document.querySelector('.ps-pop')), cell: rect(from.closest('td')), open: document.querySelectorAll('.ps-mark[aria-expanded="true"]').length };
      });
      assert.equal(box.open, 1);
      assert.ok(box.pop.left < box.cell.right + 16 && box.pop.right > box.cell.left - 16 && Math.min(Math.abs(box.pop.top - box.cell.bottom), Math.abs(box.cell.top - box.pop.bottom)) <= 16, `${width}px hộp cạnh ô ${JSON.stringify(box)}`);
      assert.match(await page.locator('.ps-pop').innerText(), /Loại phụ phí khác bảng chi phí[\s\S]*Tổng tiền bằng nhau/);
      assert.deepEqual(await look(), before, `${width}px đang mở hộp`);
      await close();
      assert.equal(await page.locator('.ps-pop').count(), 0);
      assert.deepEqual(await look(), before, `${width}px đã đóng hộp`);
      assert.equal(await tag.evaluate(node => node === document.activeElement), true, `${width}px con trỏ về dấu`);
      assert.equal(await page.locator('.ps-mark[aria-expanded="true"]').count(), 0);
    }
  }
  assert.deepEqual(posts(world), [], 'xem rồi đóng không trả lời hộ');
}, asks));

test('Đang lọc: Đến cont tiếp mở hộp tại dấu; khung Chi tiết phụ phí đóng lại vẫn đang lọc; trả lời xong thì mất đúng việc đó', async () => withPage(async ({ page, world }) => {
  await page.click('.todo-filter');
  await page.click('.ps-next');
  await page.locator('tr[data-row="trip-32"] .ps-mark[aria-expanded="true"]').waitFor();
  await page.click('.ps-next');
  await page.locator('tr[data-row="trip-33"] .ps-mark[aria-expanded="true"]').waitFor();
  assert.equal(await filtering(page), 'true');
  await page.click('.ps-pop .ps-fee-open');
  await page.locator('.fee-drawer').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.fee-drawer').waitFor({ state: 'hidden' });
  assert.equal(await filtering(page), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.matches('tr[data-row="trip-33"] td.fee-other')), true, 'về ô Khác mang dấu đó');
  await mark(page, 32, 'phi').click();
  await page.click('.ps-pop .ps-keep');
  await mark(page, 32, 'phi').waitFor({ state: 'detached' });
  await settled(page);
  assert.equal(await filtering(page), 'true');
  assert.equal(await mark(page, 32, 'gia').count(), 1, 'việc còn lại của chuyến vẫn còn dấu');
  assert.deepEqual([await page.locator('.todo-filter').innerText(), await shownTrips(page)], ['Cần xử lý (4)', ['32', '33', '34', '35']]);
  assert.deepEqual(posts(world).map(([path]) => path).filter(path => path !== '/api/v7/sheet/tasks/keep'), []);
}, asks));

test('Chép vùng ô: số liền không kèm nút hay dấu; đang lọc thì bỏ qua các dòng đang ẩn', async () => withPage(async ({ page }) => {
  const copy = (from, to) => page.evaluate(([a, b]) => {
    const td = document.querySelector(a), data = new DataTransfer();
    td.focus();
    if (b) document.querySelector(b).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, shiftKey: true, button: 0 }));
    td.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
    return data.getData('text/plain');
  }, [from, to]);
  assert.equal(await copy('tr[data-row="trip-31"] td.trip-amount'), '43200000');
  await page.click('.todo-filter');
  assert.deepEqual(await shownTrips(page), ['32', '34']);
  assert.equal(await copy('tr[data-row="trip-32"] td[data-field="container"]', 'tr[data-row="trip-34"] td[data-field="container"]'), 'DEMU1000002\nDEMU1000004');
}, world => { book(world); world.trips.push(trip(33, '04', 'DEMU1000003'), trip(34, '05', 'DEMU1000004', { unit_price_vnd: null, amount_vnd: null, is_missing_price: true })); }));

const oneReceipt = world => {
  world.receipts = [{ id: 3, pid: 'PH-003', date: '2026-09-04', method: 'THU TIỀN', amount_vnd: '5000000', reference: 'CK', voided_by_event: null,
    allocations: [{ month: '2026-09-01', amount_vnd: '5000000', kind: 'debt', superseded_by_event: null }] }];
};

const receipts = (world, count) => {
  oneReceipt(world);
  world.receipts = Array.from({ length: count }, (_, index) => ({ ...world.receipts[0], id: index + 1, pid: `PH-${String(index + 1).padStart(3, '0')}`, date: `2026-09-${String(index + 1).padStart(2, '0')}`,
    reference: `CK ${index + 1}` }));
};
const manyReceipts = world => receipts(world, 8);
const shownReceipts = page => page.evaluate(() => [...document.querySelectorAll('.pay-list tr.pay-row')].filter(tr => tr.offsetHeight).length);

test('Phiếu thu hiện sẵn ở mọi khổ màn; một phiếu thì không có nút thu gọn, trang không kéo ngang', async () => withPage(async ({ page }) => {
  for (const width of [390, 768, 800, 1100, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await reload(page);
    assert.deepEqual([await shownReceipts(page), await page.locator('.pay-fold:visible').count()], [1, 0], `${width}px`);
    assert.equal((await sideways(page))[1], 0, `${width}px`);
  }
}, world => { book(world); oneReceipt(world); }));

test('Nhiều phiếu: danh sách gọn còn mấy phiếu đầu và nút "Xem cả n phiếu"; mở ra, gọn lại không gửi lệnh', async () => withPage(async ({ page, world }) => {
  for (const [width, few] of [[390, 2], [800, 3], [1280, 3], [1895, 3]]) {
    await page.setViewportSize({ width, height: 900 });
    await reload(page);
    const fold = page.locator('.pay-fold:visible');
    assert.deepEqual([await shownReceipts(page), await fold.innerText(), await fold.getAttribute('aria-expanded')], [few, 'Xem cả 8 phiếu', 'false'], `${width}px`);
    await fold.click();
    assert.deepEqual([await shownReceipts(page), await fold.getAttribute('aria-expanded')], [8, 'true'], `${width}px`);
    await fold.click();
    assert.equal(await shownReceipts(page), few, `${width}px`);
  }
  assert.deepEqual(posts(world), []);
}, world => { book(world); manyReceipts(world); }));

// Người dùng chốt 23/12/2026: phiếu thu một cột. Đổi lại, tháng từ ba phiếu trở lên đẩy bảng chuyến xuống đúng một dòng, bao nhiêu phiếu cũng vậy.
test('Phiếu thu đứng một cột, số tiền thẳng hàng; bảng chuyến chỉ xuống một dòng từ ba phiếu trở lên', async () => {
  const at = {};
  for (const count of [0, 1, 2, 3, 4, 8, 20]) await withPage(async ({ page }) => {
    for (const width of [1265, 1895]) {
      await page.setViewportSize({ width, height: 560 });
      await reload(page);
      const got = await page.evaluate(() => {
        const box = node => node.getBoundingClientRect(), rows = [...document.querySelectorAll('.pay-kept .pay-row')].filter(row => row.offsetHeight);
        const ends = list => new Set(list.map(Math.round)).size;
        return { lefts: ends(rows.map(row => box(row).left)), sums: ends(rows.map(row => box(row.querySelector('td.pay-amount')).right)), tops: ends(rows.map(row => box(row).top)),
          shown: rows.length, table: Math.round(box(document.querySelector('.trip-toolbar')).top - box(document.querySelector('.month-card')).top) };
      });
      const shown = Math.min(count, 3);
      assert.deepEqual([got.lefts, got.sums, got.tops, got.shown], [Math.min(count, 1), Math.min(count, 1), shown, shown], `${count} phiếu, ${width}px`);
      (at[width] ??= {})[count] = got.table;
    }
  }, world => { book(world); receipts(world, count); });
  for (const [width, tables] of Object.entries(at)) {
    assert.deepEqual(tables, { 0: tables[0], 1: tables[0], 2: tables[0], 3: tables[0] + 32, 4: tables[0] + 32, 8: tables[0] + 32, 20: tables[0] + 32 }, `${width}px`);
  }
});

// 23/12/2026: đúng bốn phiếu ở màn rộng thì cả bốn đã hiện mà nút "Xem cả 4 phiếu" vẫn còn, bấm không có gì đổi.
test('Nút "Xem cả n phiếu" chỉ có khi còn phiếu đang ẩn, từ một tới tám phiếu, ở mọi khổ màn', async () => withPage(async ({ page, world }) => {
  const all = world.receipts;
  for (let count = 1; count <= all.length; count += 1) {
    world.receipts = all.slice(0, count);
    for (const width of [390, 800, 1265, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await reload(page);
      const shown = await shownReceipts(page);
      assert.equal(await page.locator('.pay-fold:visible').count(), shown < count ? 1 : 0, `${count} phiếu, ${width}px: đang thấy ${shown}`);
    }
  }
}, world => { book(world); manyReceipts(world); }));

test('Mở đúng một phiếu (?phieu=): phiếu đó thấy ngay dù đứng ngoài mấy phiếu đầu; điện thoại không có thanh công thức', async () => withPage(async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await reload(page);
    assert.equal(await page.locator('.pay-list tr:has([data-pid="PH-008"])').isVisible(), true, `${width}px`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  assert.equal(await page.locator('.calc-bar').isVisible(), false);
}, world => { book(world); manyReceipts(world); world.query = '&phieu=PH-008'; }));

test('Còn nợ hiện tại là số lớn nhất; còn nợ cuối tháng đang xem nhỏ hơn, ở máy tính và điện thoại', async () => withPage(async ({ page }) => {
  for (const [width, height] of [[1280, 720], [800, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const sizes = await page.evaluate(() => {
      const size = node => parseFloat(getComputedStyle(node).fontSize);
      const now = document.querySelector('.head-item.total strong');
      return [size(now.querySelector('span') ?? now), size(document.querySelector('.month-end b'))];
    });
    // SO-KHACH-MOT-TO-01 (3): nợ cuối tháng 16px đậm, cùng hàng với tên nó; số lớn nhất màn vẫn là Còn nợ hiện tại.
    assert.deepEqual(sizes, [22, 16], `${width}px`);
  }
}, book));

test('Về tháng này: viên tháng hiện tại có chữ "tháng này", bấm là về; đang ở tháng này thì viên đó được tô', async () => withPage(async ({ page }) => {
  const now = page.locator('.month-chip.now');
  const beside = () => now.locator('.chip-name').evaluate(node => getComputedStyle(node, '::after').content);
  assert.deepEqual([await now.innerText(), await beside(), await now.getAttribute('aria-current')], ['T10', '"tháng này"', null]);
  assert.match(await now.getAttribute('aria-label'), /^Tháng 10\/2026 · tháng này/);
  await now.click();
  await page.locator('#thang-2026-10').waitFor({ state: 'attached' });
  assert.deepEqual([await now.getAttribute('aria-current'), new URL(page.url()).searchParams.get('month')], ['true', '2026-10']);
}, book));

test('Ghi phiếu thu: ngày thu khác tháng đang xem thì nói ngay dưới ô ngày, không đợi Xem lại', async () => withPage(async ({ page, world }) => {
  const hint = page.locator('.entry-month-hint'), date = page.locator('.receipt-date');
  await page.locator('.entry-open:visible').click();
  // SO-KHACH-MOT-TO-01 (8), sửa đổi 25/12/2026: ô ngày mở ra trống; đang xem tháng cũ mà bấm "Hôm nay" thì câu nói có ngay.
  assert.deepEqual([await date.inputValue(), await hint.textContent()], ['', '']);
  await page.click('.entry-today');
  assert.deepEqual([await date.inputValue(), await hint.textContent()], ['19/10/2026', 'Phiếu vào T10/2026, đang xem T9/2026']);
  await date.fill('05/09/2026');
  assert.equal(await hint.textContent(), '', 'cùng tháng thì không nói gì');
  await date.fill('05/10/2026');
  assert.equal(await hint.textContent(), 'Phiếu vào T10/2026, đang xem T9/2026');
  await date.fill('05/1');
  assert.equal(await hint.textContent(), '', 'ngày gõ dở');
  // Không rõ ngày thu: theo tháng đã chọn. Ô chọn ngay bên trên đã ghi tháng phiếu vào nên câu nói chỉ còn tháng đang xem.
  await page.check('.receipt-unknown');
  await page.selectOption('.receipt-month', '2026-10');
  assert.equal(await hint.textContent(), 'Đang xem T9/2026');
  await page.uncheck('.receipt-unknown');
  // Đóng giữ nháp, sang tháng khác rồi mở lại: câu nói theo tháng đang xem lúc này.
  await date.fill('05/09/2026');
  await page.click('.entry-close');
  await viewMonth(page, '2026-10');
  await page.locator('.entry-open:visible').click();
  assert.equal(await date.inputValue(), '05/09/2026');
  assert.equal(await hint.textContent(), 'Phiếu vào T9/2026, đang xem T10/2026');
  assert.deepEqual(posts(world), []);
}, world => { book(world); world.clock = '2026-10-19T03:00:00Z'; }));

// THANH-CHUYEN-01: trước đó nút ẩn hiện cột trống đổi chữ dài ngắn nên nút cạnh nó nhảy 12px mỗi lần bấm, nút ghép cao 40px cạnh các nút
// 36px, và công thức chiếm riêng một hàng 32px kể cả khi chưa chọn ô.
test('Thanh bảng chuyến: nút hình cùng cỡ, đổi trạng thái nào thì nút còn lại và bảng vẫn đứng yên', async () => withPage(async ({ page, world }) => {
  for (const width of [1920, 1265, 800]) {
    await page.setViewportSize({ width, height: 848 });
    await reload(page);
    // 800px: cột phí trống tự ẩn khi bảng không đủ chỗ (SO-GON-07), nút bấm để hiện lại; khổ rộng hơn thì đang hiện sẵn.
    const toggle = page.locator('.fee-cols-toggle'), pressed = async () => (await toggle.getAttribute('aria-pressed')) === 'true';
    const neo = page.locator('.ledger-head .fee-col-menu:text-is("Neo")'), start = width > 800;
    assert.deepEqual([await pressed(), await neo.isVisible()], [start, start], `${width}px`);
    const look = () => page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.trip-tools button')].filter(node => node.getClientRects().length);
      return { left: Object.fromEntries(nodes.map(node => [node.className || node.id, Math.round(node.getBoundingClientRect().left)])),
        heights: [...new Set(nodes.map(node => node.offsetHeight))], bar: document.querySelector('.trip-toolbar').offsetHeight,
        row: Math.round(document.querySelector('.trip-list tr[data-row]').getBoundingClientRect().top) };
    });
    const open = await look();
    assert.deepEqual([open.heights, open.bar], [[39], 40], `${width}px`);
    await toggle.click();
    assert.deepEqual([await pressed(), await neo.isVisible()], [!start, !start], `${width}px: bấm một lần là đổi`);
    assert.equal(await page.evaluate(() => document.activeElement?.matches('.fee-cols-toggle')), true, 'bật tắt xong tiêu điểm vẫn ở nút');
    assert.deepEqual(await look(), open, `${width}px: ẩn hiện cột trống`);
    await page.locator('.trip-list td.calc').first().click({ position: { x: 12, y: 10 } });
    await page.locator('.calc-bar.is-on').waitFor();
    assert.deepEqual(await look(), open, `${width}px: đang xem công thức`);
    const covered = await page.evaluate(() => {
      const line = document.querySelector('.calc-line').getBoundingClientRect();
      return [...document.querySelectorAll('.trip-tools button')].some(node => { const box = node.getBoundingClientRect(); return box.right > line.left && box.left < line.right && box.top < line.bottom - 1 && box.bottom > line.top + 1; });
    });
    assert.equal(covered, false, `${width}px: công thức không đè nút`);
    // Đang lấy từ Sheet: câu chữ đứng ngoài cùng bên trái nhóm nút, thiếu chỗ thì cắt bằng dấu ba chấm.
    await page.evaluate(() => {
      Object.assign(document.querySelector('#updated-at'), { className: 'sheet-busy', textContent: 'Đang lấy từ Sheet… (khoảng 1 phút)' });
      document.querySelector('#refresh-data').setAttribute('aria-busy', 'true');
    });
    assert.deepEqual(await look(), open, `${width}px: đang lấy từ Sheet`);
  }
  assert.deepEqual(world.requests, [], 'xem và đổi trạng thái không ghi gì');
}, world => { world.feeColumns = [1, 2, 3]; world.todayMonth = '2026-09-01'; }));
