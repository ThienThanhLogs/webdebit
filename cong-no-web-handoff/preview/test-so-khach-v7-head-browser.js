/* Trình duyệt (Playwright) cho đầu trang Sổ khách: tên khách ▾, mặt hàng, hộp đổi khách. Trang khách chỉ còn Sổ (BO-THE-KHACH-01): link
 * cũ còn the= vẫn mở Sổ. Máy chủ giả, dữ liệu giả, 1280×720; không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload } = require('./so-khach-v7-browser-world');

const trip = (id, month, extra = {}) => ({ id, month, container: `TABS${String(id).padStart(7, '0')}`, carrier: 'Tàu thử', event_date: `${month.slice(0, 8)}20`,
  origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: '1000000', other_fee_vnd: null, amount_vnd: '1000000', status: 'confirmed',
  is_missing_price: false, is_fee_only: false, editable: true, info_editable: true, deleted: false, ...extra });

test('Link cũ còn the= mở thẳng Sổ: không còn thanh thẻ, không đọc dữ liệu của ba thẻ đã bỏ', async () => withPage(async ({ page }) => {
  const base = page.url().split('?')[0], gone = [];
  page.on('request', request => { if (/dashboard\/debt|reminders|\/marks\?conversation|\/zalo\//.test(request.url())) gone.push(request.url()); });   // marks?customer= là giấy nhớ (GHI-CHU-KHACH-01)
  for (const query of ['', '&the=tinh-hinh', '&the=trao-doi', '&the=ho-so', '&the=so', '&the=trao-doi&month=2026-09']) {
    await page.goto(`${base}?customer=1${query}`);
    await page.waitForSelector('.book-head .customer-switch');
    assert.equal(await page.locator('[role="tab"],[role="tablist"],[role="tabpanel"]').count(), 0, query);
    assert.deepEqual([await page.locator('#the-so .ledger-book').isVisible(), await page.locator('.entry-open').isVisible()], [true, true], query);
  }
  assert.deepEqual(gone, []);
}));

test('Bàn phím: Tab từ tên khách tới nút ⋯; vùng bấm ở đầu trang ≥ 40px', async () => withPage(async ({ page }) => {
  await page.locator('.customer-switch').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.matches('.page-more>summary')), true);
  const small = await page.evaluate(() => [...document.querySelectorAll('.book-head :is(a,button,summary)')].map(node => [node.id || node.className, node.getBoundingClientRect()])
    .filter(([, box]) => box.height > 0 && (box.height < 40 || box.width < 40)).map(([name, box]) => `${name} ${box.width}×${box.height}`));
  assert.deepEqual(small, []);
}));

const LONG = 'CÔNG TY TNHH NÔNG SẢN XUẤT KHẨU GIẢ MIỀN TÂY';
test('Đầu trang 50px: "Tên ▾" · ⋯, tên dài không bị cắt; phần dính ≤ 180px, không cuộn ngang ở 1280', async () => withPage(async ({ page }) => {
  const head = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const bar = box('.book-head'), who = box('.page-who'), more = box('.page-more>summary');
    return { height: bar.height, inside: who.top >= bar.top && who.bottom <= bar.bottom - 2 && who.right <= more.left,
      more: more.width > 0 && more.right <= bar.right, who: document.querySelector('.customer-switch').innerText.replace(/\s+/g, ' ').trim() };
  });
  assert.deepEqual(head, { height: 50, inside: true, more: true, who: `${LONG} Sầu riêng · cảng` }, 'mặt hàng ở dòng nhỏ dưới tên');
  assert.equal(await page.locator('.book-head .head-item.total strong').textContent(), '12.345.678.900 đ');
  await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'instant' }));
  const geo = await page.evaluate(() => ({ banner: document.querySelector('#demo-banner').offsetHeight,
    chips: document.querySelector('.month-chips').getBoundingClientRect().top, bottom: document.querySelector('.ledger-head').getBoundingClientRect().bottom,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  assert.ok(geo.bottom - geo.banner <= 180, `phần dính ${geo.bottom - geo.banner}px`);
  assert.ok(Math.abs(geo.chips - geo.banner - 50) <= 2, 'thanh tháng dính ngay dưới đầu trang');
  assert.equal(geo.overflow, 0);
}, world => {
  world.trips.push(...Array.from({ length: 40 }, (_, index) => trip(300 + index, '2026-09-01')));
  world.total = '12345678900';
  world.customers = [{ id: 1, name: LONG, commodity: 'Sầu riêng', transport_mode: 'CANG', status: 'active' }];
}));

// SO-GON-08 mục 23: một sổ một mặt hàng (V7-MH), đầu trang nói rõ đang ở sổ nào.
const GOODS = [['Chuối', null, 'Chuối', false], ['Sầu riêng', 'BO', 'Sầu riêng · bộ', false],
  ['Sầu riêng', null, 'Sầu riêng · chưa ghi cảng/bộ', true], [null, null, 'Chưa phân loại', true]];
for (const [commodity, mode, text, missing] of GOODS) {
  test(`Đầu trang ghi "${text}" dưới tên khách`, async () => withPage(async ({ page }) => {
    assert.equal(await page.locator('.customer-switch .page-goods').innerText(), text);
    assert.equal(await page.locator('.page-name').innerText(), 'KHÁCH 九龙', 'tên riêng một khối, không dính mặt hàng');
    const got = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      return { below: box('.page-goods').top >= box('.page-name').bottom, button: box('.customer-switch').height, head: box('.book-head').height,
        sameColor: getComputedStyle(document.querySelector('.page-goods')).color === getComputedStyle(document.querySelector('.customer-switch')).color };
    });
    assert.deepEqual(got, { below: true, button: 44, head: 50, sameColor: !missing });
  }, world => { world.customers = [{ id: 1, name: 'KHÁCH 九龙', commodity, transport_mode: mode, status: 'active' }]; }));
}

test('Điện thoại 390px: tên dài xuống dòng, mặt hàng ở dòng riêng, nút ⋯ cùng hàng, không cuộn ngang', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const got = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const who = box('.customer-switch'), more = box('.page-more>summary'), name = box('.page-name');
    return { below: box('.page-goods').top >= name.bottom, lines: Math.round(name.height / 19), sameRow: more.left >= who.right && more.top < who.bottom,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  assert.ok(got.lines >= 2 && got.lines <= 3, `tên ${got.lines} dòng`);
  assert.deepEqual({ below: got.below, sameRow: got.sameRow, overflow: got.overflow }, { below: true, sameRow: true, overflow: 0 });
}, world => { world.customers = [{ id: 1, name: LONG, commodity: 'Sầu riêng', transport_mode: 'CANG', status: 'active' }]; }));

// Audit P1-1: tên khách viết đủ, không cắt. Nợ chục tỷ chiếm chỗ của tên thì tên xuống dòng, đầu sổ cao theo và các phần dính xếp sát nhau dưới nó.
const LONGER = 'CÔNG TY TNHH THƯƠNG MẠI XUẤT NHẬP KHẨU NÔNG SẢN GIẢ ĐỊNH MIỀN TÂY';
test('Máy tính bảng: tên dài xuống dòng, đủ chữ, không cuộn ngang; mở rộng cửa sổ thì đầu sổ về một dòng', async () => withPage(async ({ page }) => {
  const look = () => page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect(), name = document.querySelector('.page-name');
    const head = box('.book-head'), who = box('.page-who'), total = box('.head-item.total'), more = box('.page-more>summary');
    return { lines: name.offsetHeight / 20, cut: name.scrollWidth > name.clientWidth, inside: who.top >= head.top && who.bottom < head.bottom,
      apart: who.right <= total.left + 1 && total.right <= more.left + 1, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      stack: [box('.month-chips').top - head.bottom, box('.trip-toolbar').top - box('.month-chips').bottom, box('.ledger-head').top - box('.trip-toolbar').bottom].map(Math.round) };
  });
  for (const width of [761, 800, 1000]) {
    await page.setViewportSize({ width, height: 800 });
    await reload(page);
    await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'instant' }));
    const { lines, ...rest } = await look();
    assert.ok(lines >= 2, `${width}px: tên ${lines} dòng`);
    assert.deepEqual(rest, { cut: false, inside: true, apart: true, overflow: 0, stack: [0, 0, 0] }, `${width}px`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForFunction(() => document.querySelector('.book-head').offsetHeight === 50);
  assert.equal((await look()).lines, 1);
}, world => {
  world.trips.push(...Array.from({ length: 40 }, (_, index) => trip(300 + index, '2026-09-01')));
  world.total = '28123456789';
  world.customers = [{ id: 1, name: LONGER, commodity: 'Sầu riêng', transport_mode: 'CANG', status: 'active' }];
}));

test('Ô tìm khách ở thanh trên như các trang khác: gõ thì hiện danh sách, rời ô thì đóng; sổ đọc lỗi vẫn tìm được khách', async () => withPage(async ({ page }) => {
  const search = page.locator('.topbar #customer-picker.in-bar #customer-search');
  const list = page.locator('#customer-list');
  assert.equal(await search.getAttribute('placeholder'), 'Gõ tên khách, mặt hàng hoặc số cont');
  assert.equal(await list.isVisible(), false);
  await page.locator('.customer-switch').click();
  await search.fill('thu');
  assert.deepEqual(await list.locator('a').allInnerTexts(), ['Khách Thử Sửa']);
  assert.equal(await list.isVisible(), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, 'danh sách không tràn mép phải');
  await page.locator('.page-more > summary').click();
  assert.equal(await list.isVisible(), false);
  await page.route(/\/api\/v7\/ledger\?/, route => route.abort());
  await reload(page);
  await page.locator('.load-error').waitFor();
  await page.locator('.picker-open').click();
  assert.equal(await search.isVisible(), true);
}));

// SK-N6 + SK-N7 (audit Sổ khách 25/11/2026): hộp đổi khách có "Gần đây" ở đầu (khách vừa mở, bỏ khách đang mở) và chạy bằng mũi tên.
test('Hộp đổi khách: Gần đây ở đầu, ↓ Enter mở khách được tô, Esc đóng hộp', async () => withPage(async ({ page }) => {
  // Máy chủ giả chỉ có sổ khách 1: lịch sử "đã mở 3 rồi 2" đặt sẵn, tải lại thì sổ 1 (đang mở) lên đầu và không hiện trong Gần đây.
  await page.evaluate(() => localStorage.setItem('webdebit.recentCustomers.v1', '[3,2]'));
  await reload(page);
  const search = page.locator('.topbar #customer-picker.in-bar #customer-search');
  await page.locator('.customer-switch').click();
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#customer-list > *')].slice(0, 4).map(node => `${node.className === 'customer-group' ? '#' : ''}${node.textContent}`));
  assert.deepEqual(await rows(), ['#Gần đây', 'Khách Ba · Chuối', 'Khách Hai · Chuối', '#Chuối (4)'], 'khách đang mở (1) không nằm trong Gần đây; mới mở nhất trước');
  await page.keyboard.press('Escape');
  assert.equal(await search.isVisible(), false, 'Esc đóng hộp đổi khách');
  await page.locator('.customer-switch').click();
  await search.fill('khach');
  assert.equal(await page.locator('#customer-list .customer-group', { hasText: 'Gần đây' }).count(), 0, 'đang gõ lọc thì không có Gần đây');
  assert.deepEqual(await page.locator('#customer-list a').allInnerTexts(), ['Khách Ba', 'Khách Một', 'Khách Hai', 'Khách Bốn'], 'cùng mức khớp thì tên ngắn trước');
  await search.press('ArrowDown');
  await search.press('ArrowDown');
  assert.deepEqual(await page.locator('#customer-list a.is-active').allInnerTexts(), ['Khách Hai']);
  await search.press('Enter');
  await page.waitForURL(/customer=2$/);
}, world => {
  world.customers = [1, 2, 3, 4].map(id => ({ id, name: ['', 'Khách Một', 'Khách Hai', 'Khách Ba', 'Khách Bốn'][id], status: 'active', commodity: 'Chuối' }));
}));
