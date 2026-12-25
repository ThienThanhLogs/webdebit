/* Trình duyệt (Playwright): mở sổ dựng #app một lần, dữ liệu phụ về sát nhau chỉ vẽ lại một lần (MO-SO-NHANH-04,
 * specs/mo-so-nhanh-04.md). Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { now, reload, withPage, settled } = require('./so-khach-v7-browser-world');

// Đếm số lần #app được dựng lại cả sổ (gán innerHTML có .ledger-book), cài trước khi trang chạy.
function countPaints() {
  const own = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  window.bookPaints = 0;
  Object.defineProperty(Element.prototype, 'innerHTML', { ...own, set(value) {
    if (this.id === 'app' && String(value).includes('ledger-book')) window.bookPaints += 1;
    own.set.call(this, value);
  } });
}
const paints = page => page.evaluate(() => window.bookPaints);
const AUX = ['/api/v7/receipt-images', '/api/v7/price-table/status', '/api/v7/fee-types'];
// Đếm phản hồi phụ trang đã đọc xong thân (response.json()), cài trước khi trang chạy. Trang gọi redrawWhenFree ngay sau lần
// đọc đó, trong cùng lượt microtask, nên đếm đủ là cả ba đã hẹn vẽ.
function countAuxReads(paths) {
  const read = Response.prototype.json;
  window.auxReads = 0;
  Response.prototype.json = function json() {
    const aux = paths.includes(new URL(this.url).pathname);
    return read.call(this).then(value => { if (aux) window.auxReads += 1; return value; });
  };
}
const isPath = paths => url => paths.includes(new URL(url).pathname);
const delay = ms => new Promise(resolve => { setTimeout(resolve, ms); });
const arrived = (page, path) => page.waitForResponse(response => new URL(response.url()).pathname === path).then(response => response.finished());

// Giữ GET sổ tới khi các lượt đọc `paths` đã về và trang đã xử lý; không về thì thả sau 3 giây để test đỏ chứ không treo
// (bản cũ chỉ gọi ảnh và trạng thái giá sau khi có sổ).
async function holdLedgerUntil(page, paths) {
  let open;
  const gate = new Promise(resolve => { open = resolve; });
  await page.route(url => url.pathname === '/api/v7/ledger', async route => { await gate; await route.continue(); });
  Promise.race([Promise.all(paths.map(path => arrived(page, path))), delay(3000)]).then(() => delay(150)).then(open);
}

// Phiếu có ảnh chứng từ, chuyến lệch bảng giá, một cột phụ phí riêng: cả ba chỉ hiện khi dữ liệu phụ đã về.
function withAuxData(world) {
  world.feeColumns = [1];
  world.todayMonth = '2026-09-01';   // tháng hiện tại hiện cả cột phí trống (SO-GON-07)
  world.receipts.push({ id: 1, pid: 'PH-001', date: '2026-09-11', method: 'THU TIỀN', amount_vnd: '2000000', reference: null, voided_by_event: null,
    void_reason: null, allocations: [{ id: 1, month: '2026-09-01', kind: 'debt', amount_vnd: '2000000', superseded_by_event: null }] });
  world.images.push({ id: 901, pid: 'PH-001', sha256: 'a'.repeat(64), content_type: 'image/png', data: 'iVBORw0KGgo=', removed: false });
  world.priceStatus = { customer_id: 1, version: 1, has_table: true, ready_count: 0, ready_total_vnd: '0', ready_months: [], reapply_count: 0,
    trips: [{ trip_id: 11, ready: false, differs: true, from_table: false, unit_price_vnd: '50000000', lookup: { unit_price_vnd: '40000000', tier: 'tt' } }] };
}
async function auxShown(page) {
  assert.equal(await page.locator('.price-diff').count(), 1, 'thiếu nhãn lệch bảng giá');
  assert.equal(await page.locator('.image-clip[data-pid="PH-001"]:not(.none)').count(), 1, 'thiếu ảnh chứng từ của phiếu');
  // COT-PHU-PHI-02: tên cột phí là nút mở menu cột, nên tìm chữ ở nút.
  assert.equal(await page.locator('.ledger-head th.fee-h .fee-col-menu:text-is("Neo")').count(), 1, 'thiếu cột phụ phí riêng');
}

test('Ảnh, trạng thái giá, danh mục phí đọc song song với sổ: về trước sổ thì #app dựng đúng một lần, đã đủ dữ liệu', async () => withPage(async ({ page }) => {
  await settled(page);
  assert.equal(await paints(page), 1, 'mở sổ dựng #app hơn một lần');
  await auxShown(page);
}, world => {
  withAuxData(world);
  world.beforeOpen = async page => {
    await page.addInitScript(countPaints);
    await holdLedgerUntil(page, [...AUX, '/api/v7/customers']);
  };
}));

test('Dữ liệu phụ về sau sổ, sát nhau: sổ chỉ vẽ lại một lần ở khung hình kế', async () => {
  let release;
  await withPage(async ({ page }) => {
    // Chỉ còn ba lượt đọc phụ đang giữ, tức danh sách khách về sau sổ thì đã vẽ lại: đếm từ đây.
    await page.waitForFunction(count => window.SoKhachV7Api.busyCount() === count, AUX.length);
    const before = await paints(page);
    // install() một mình vẫn để khung hình chạy theo giờ thật (Playwright 1.64 và 1.65, đo 6/12/2026): ba phản hồi về lệch nhau 10–20 ms
    // là sổ vẽ hai lần. pauseAt mới dừng hẳn (ở một giờ phía trước, pauseAt không lùi giờ): khung hình chỉ chạy ở runFor, nên ba
    // phản hồi trang đã đọc xong chắc chắn vào cùng một khung hình.
    await page.clock.install({ time: now() });
    await page.clock.pauseAt(now() + 60_000);
    await release();
    await page.clock.runFor(100);
    await page.clock.resume();
    await settled(page);
    assert.equal(await paints(page), before + 1, 'mỗi phản hồi phụ vẽ lại cả sổ một lần');
    await auxShown(page);
  }, world => {
    withAuxData(world);
    world.holdsReads = true;
    world.beforeOpen = async page => {
      await page.addInitScript(countPaints);
      await page.addInitScript(countAuxReads, AUX);
      let open;
      const gate = new Promise(resolve => { open = resolve; });
      await page.route(isPath(AUX), async route => { await gate; await route.continue(); });
      release = async () => {
        open();
        await page.waitForFunction(count => window.auxReads >= count, AUX.length);   // cả ba đã đọc và hẹn vẽ
      };
    };
  });
});

// Lần vẽ của dữ liệu phụ về muộn chen giữa cú bấm và phép đo thì công thức vừa mở đóng lại: job đêm Windows đỏ 1/10 lượt, 24/12/2026.
test('Mở sổ hay tải lại trong test: chỉ trả về khi dữ liệu phụ về muộn đã vẽ', async () => withPage(async ({ page }) => {
  await auxShown(page);
  await reload(page);
  await auxShown(page);
}, world => {
  withAuxData(world);
  world.beforeOpen = page => page.route(isPath(AUX), async route => { await delay(300); await route.continue(); });
}));

test('Cột tính theo bề ngang vùng sổ ngay lần dựng đầu: cộng đủ bề ngang, mọi bảng cùng cột', async () => withPage(async ({ page }) => {
  await settled(page);
  assert.equal(await paints(page), 1);
  const cols = await page.evaluate(() => {
    const widths = table => [...table.querySelectorAll(':scope > colgroup > col[class^="col-"]')].map(col => Number.parseFloat(col.style.width));
    return { book: Math.floor(document.querySelector('#the-so .ledger-book').clientWidth), head: widths(document.querySelector('.ledger-head')),
      trips: widths(document.querySelector('table.trip-list')) };
  });
  // SO-GON-05: phần dư chia hết cho các cột, nên tổng cột + 2 (viền tờ sổ 1px hai bên, SO-KHACH-MOT-TO-01 (1)) bằng bề ngang vùng sổ.
  assert.equal(cols.head.reduce((sum, width) => sum + width, 0) + 2, cols.book);
  assert.deepEqual(cols.trips, cols.head);
}, world => {
  world.beforeOpen = async page => {
    await page.addInitScript(countPaints);
    await holdLedgerUntil(page, [...AUX, '/api/v7/customers']);
  };
}));
