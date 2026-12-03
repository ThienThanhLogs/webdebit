/* Trình duyệt (Playwright) cho SO-DOI-TUC-THI-01: máy chủ đẩy "sổ vừa đổi" qua luồng SSE của presence, sổ đang mở đọc lại ngay,
 * không đợi nhịp 60 giây; đang gõ thì đợi rảnh mới đọc. Máy chủ giả không có SSE nên EventSource giả do test phát sự kiện.
 * Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, settled } = require('./so-khach-v7-browser-world');

// EventSource giả: luồng presence mở như thật, test gọi window.__emitBooks(customers) để máy chủ "đẩy" sự kiện books.
function fakeStream(world) {
  world.beforeOpen = async page => page.addInitScript(() => {
    const streams = [];
    window.EventSource = class {
      constructor(url) {
        this.url = url;
        this.readyState = 1;
        this.handlers = {};
        streams.push(this);
        setTimeout(() => this.onopen?.(), 0);
      }

      addEventListener(name, handler) { (this.handlers[name] ??= []).push(handler); }

      close() { this.readyState = 2; }
    };
    window.EventSource.CLOSED = 2;
    const emit = (name, data) => {
      for (const stream of streams.filter(item => item.readyState === 1)) for (const handler of stream.handlers[name] ?? []) handler({ data: JSON.stringify(data) });
    };
    window.__emitBooks = customers => emit('books', { customers });
    window.__emitPresence = data => emit('presence', data);
    window.__openStreams = () => streams.filter(stream => stream.readyState === 1).length;
    window.__streamUrls = () => streams.map(stream => stream.url);
  });
}

// Chờ thêm chừng này mà không có lượt đọc sổ mới thì coi như trang không đọc (300 ms gộp tín hiệu + dư cho máy chậm).
async function quiet(page, ms = 1200) {
  await page.evaluate(wait => new Promise(done => { setTimeout(done, wait); }), ms);
}

const ledgerRead = response => new URL(response.url()).pathname === '/api/v7/ledger';

test('sổ khác đổi thì thôi; sổ đang mở hoặc "mọi sổ" thì đọc lại ngay', async () => withPage(async ({ page, world }) => {
  await settled(page);
  const before = world.reads;
  await page.evaluate(() => window.__emitBooks([2]));
  await quiet(page);
  assert.equal(world.reads, before, 'sổ 2 đổi mà sổ 1 cũng đọc lại');
  let read = page.waitForResponse(ledgerRead);
  await page.evaluate(() => window.__emitBooks([1, 5]));
  await read;
  assert.equal(world.reads, before + 1);
  read = page.waitForResponse(ledgerRead);
  await page.evaluate(() => window.__emitBooks(null));
  await read;
  assert.equal(world.reads, before + 2);
}, fakeStream));

// Cổng 8445 là HTTP/1.0 và Chrome chỉ mở 6 kết nối tới một địa chỉ: tab nền mà giữ luồng SSE thì đủ 6 tab là mọi yêu cầu
// khác của mọi tab phải chờ (3/12/2026, Báo cáo tháng treo). Tab ẩn trả luồng; hiện lại thì mở đúng một luồng và đọc lại sổ.
test('tab ẩn trả luồng SSE, hiện lại mở đúng một luồng và đọc lại sổ', async () => withPage(async ({ page, world }) => {
  await settled(page);
  const visible = shown => page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => !value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, shown);
  assert.equal(await page.evaluate(() => window.__openStreams()), 1);
  await visible(false);
  assert.equal(await page.evaluate(() => window.__openStreams()), 0, 'tab ẩn vẫn giữ luồng SSE');
  await visible(false);   // báo ẩn lần nữa: không lỗi, không mở lại
  assert.equal(await page.evaluate(() => window.__openStreams()), 0);
  const before = world.reads;
  const read = page.waitForResponse(ledgerRead);
  await visible(true);
  await read;
  assert.equal(world.reads, before + 1);
  await visible(true);   // báo hiện lần nữa: không mở luồng thứ hai
  assert.equal(await page.evaluate(() => window.__openStreams()), 1);
}, fakeStream));

// MOT-DUONG-01: cả trình duyệt một luồng SSE, dù mở bao nhiêu tab. Tab giữ luồng chuyển "sổ vừa đổi" và danh sách người của
// từng tab cho tab khác; tab giữ luồng ẩn đi thì tab đang hiện còn lại nhận luồng.
test('hai tab cùng trình duyệt chung một luồng SSE; tab giữ luồng ẩn thì tab kia nhận', async () => withPage(async ({ page, world }) => {
  await settled(page);
  const second = await page.context().newPage();
  const errors = [];
  second.on('pageerror', error => errors.push(error.message));
  await world.beforeOpen(second);
  await second.goto(page.url());
  await second.waitForSelector('.book-head');
  await settled(second);
  const open = async () => [await page.evaluate(() => window.__openStreams()), await second.evaluate(() => window.__openStreams())];
  assert.deepEqual(await open(), [1, 0], 'tab thứ hai mở luồng riêng');
  assert.match((await page.evaluate(() => window.__streamUrls())).at(-1), /[?&]browser=[a-f0-9]{24}(&|$)/);

  const read = second.waitForResponse(ledgerRead);   // tab không giữ luồng vẫn đọc lại sổ ngay khi sổ đổi
  await page.evaluate(() => window.__emitBooks([1]));
  await read;

  const tabOf = target => target.evaluate(() => sessionStorage.getItem('presence-tab'));
  const tabs = { [await tabOf(page)]: [], [await tabOf(second)]: [{ id: 'p9', name: 'Mai', color: 1, page: 'dashboard', customer_id: null, month: null, cell: null, pointer: null }] };
  await page.evaluate(data => window.__emitPresence({ tabs: data }), tabs);
  await second.locator('.presence-avatar[aria-label="Mai · đang ở Tổng quan"]').waitFor();   // tab kia thấy đúng danh sách của nó
  assert.equal(await page.locator('.presence-avatar[aria-label^="Mai"]').count(), 0);

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await second.waitForFunction(() => window.__openStreams() === 1);
  assert.deepEqual(await open(), [0, 1]);
  assert.deepEqual(errors, []);
}, fakeStream));

test('đang gõ dở thì không đọc lại; thôi gõ thì đọc, chữ không bị vẽ đè lúc đang gõ', async () => withPage(async ({ page, world }) => {
  await settled(page);
  // NUT-XOA-DONG-02: ⋯ cuối dòng phiếu → "Hủy phiếu…" mở hộp hỏi giữa màn có ô lý do.
  await page.locator('.row-more[data-more="receipt:PH-001"]').click();
  await page.locator('.row-menu').getByRole('menuitem', { name: 'Hủy phiếu…' }).click();
  await page.locator('.row-ask-reason-input').fill('ghi trùng');
  const before = world.reads;
  await page.evaluate(() => window.__emitBooks([1]));
  await quiet(page, 2500);
  assert.equal(world.reads, before, 'đọc lại khi đang gõ lý do hủy');
  assert.equal(await page.locator('.row-ask-reason-input').inputValue(), 'ghi trùng');
  const read = page.waitForResponse(ledgerRead);
  await page.keyboard.press('Escape');
  await read;
  assert.equal(world.reads, before + 1, 'thôi gõ mà không đọc lại tín hiệu đã nhớ');
}, world => {
  fakeStream(world);
  world.receipts.push({ id: 1, pid: 'PH-001', date: '2026-09-11', method: 'THU TIỀN', amount_vnd: '2000000', reference: null, voided_by_event: null, void_reason: null,
    allocations: [{ id: 1, month: '2026-09-01', kind: 'debt', amount_vnd: '2000000', superseded_by_event: null }] });
}));
