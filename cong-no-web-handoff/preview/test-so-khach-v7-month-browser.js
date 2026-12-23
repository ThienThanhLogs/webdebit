/* Trình duyệt (Playwright) cho thanh chip tháng và tháng đang xem của sổ khách V7 (SO-GON-05: một tháng trên màn hình,
 * specs/v7-so-khach-mot-thang.md; thay phần thu gọn tháng của SO-GON-04).
 * Sổ giả 9 tháng × 30 chuyến tính lùi từ tháng hiện tại (giờ VN), máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { todayMonth, withPage, reload, settled } = require('./so-khach-v7-browser-world');

const shift = (key, back) => {
  let year = Number(key.slice(0, 4)), month = Number(key.slice(5, 7)) - back;
  while (month < 1) { month += 12; year -= 1; }
  return `${year}-${String(month).padStart(2, '0')}`;
};
// Cũ → mới; tháng cuối là tháng hiện tại.
const MONTHS = Array.from({ length: 9 }, (_, index) => shift(todayMonth.slice(0, 7), 8 - index));
const endOf = index => String((index + 1) * 125000000);
const dots = value => value.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// Sổ 9 tháng, mỗi tháng 30 chuyến đã có giá; mặc định của trang (không ?month=).
function nineMonths(world) {
  world.month = null;
  world.locks = [];
  world.legacy = [];
  world.trips = MONTHS.flatMap((key, monthIndex) => Array.from({ length: 30 }, (_, index) => ({
    id: 1000 + monthIndex * 100 + index, month: `${key}-01`, container: `NINE${monthIndex}${String(index).padStart(6, '0')}`, carrier: 'Tàu thử',
    event_date: `${key}-${String(1 + (index % 28)).padStart(2, '0')}`, origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: '1000000',
    other_fee_vnd: null, amount_vnd: '1000000', status: 'confirmed', is_missing_price: false, is_fee_only: false, editable: true,
    info_editable: true, deleted: false })));
  world.monthValues = Object.fromEntries(MONTHS.map((key, index) => [`${key}-01`,
    { prior_months_vnd: '0', charges_vnd: '30000000', received_vnd: '0', end_of_month_vnd: endOf(index), outstanding_vnd: '30000000' }]));
}
// Nợ cuối tháng nằm đầu thanh bảng chuyến (SO-KHACH-MOT-TO-01), luôn thấy khi cuộn; ba số kia ở khối tháng.
const endBar = async page => (await page.locator('.month-end').innerText()).replace(/\s+/g, ' ');
const sections = page => page.$$eval('.ledger-book > section', list => list.map(section => ({ id: section.id,
  open: Boolean(section.querySelector('.month-body')), bar: section.querySelector('.month-card').innerText.replace(/\s+/g, ' ') })));
// Thanh của tháng nằm ngay dưới phần dính (cuộn tới tháng đó xong).
const atTop = (page, key) => page.waitForFunction(id => {
  const top = document.querySelector(`#thang-${id}`).getBoundingClientRect().top;
  return Math.abs(top - document.querySelector('.month-chips').getBoundingClientRect().bottom) <= 2;
}, key);

test('Sổ 9 tháng: lúc mở chỉ một tháng (tháng hiện tại) với dòng tóm tắt; không còn thanh tháng gập hay nút Xem chi tiết', async () => withPage(async ({ page }) => {
  const list = await sections(page);
  assert.deepEqual(list.map(item => item.id), [`thang-${MONTHS[8]}`]);
  assert.ok(list[0].open);
  // Dòng tóm tắt: Nợ đầu tháng, Phát sinh, Đã thu, Nợ cuối tháng, số lấy nguyên từ GET. SO-GON-08 gói 8: dấu + và − vẽ
  // bằng CSS (chỉ để nhìn), không nằm trong chữ; dòng cộng không còn dấu "=".
  assert.match(list[0].bar, /^Nợ đầu tháng 0\s*Phát sinh 30\.000\.000\s*Đã thu 0/);
  assert.equal(await endBar(page), `Nợ cuối tháng ${Number(MONTHS[8].slice(5))} ${dots(endOf(8))}`);
  assert.equal(await page.locator('.month-lock, .month-chip.locked, .chip-lock').count(), 0, 'BO-KHOA-THANG-01: không còn ổ khóa tháng');
  assert.equal(await page.locator('.month-toggle, table.month-collapsed').count(), 0);
  // 9 tháng × 30 chuyến: lúc mở chỉ vẽ 30 dòng.
  assert.equal(await page.locator('.trip-list tr[data-row]').count(), 30);
  assert.equal(await page.locator('.month-chip.on[aria-current="true"]').getAttribute('data-month'), MONTHS[8]);
  // Thanh chip thay danh sách tháng bên phải: 9 chip, còn nợ rút gọn.
  const chips = await page.locator('.month-chip').allInnerTexts();
  assert.equal(chips.length, 9);
  assert.doesNotMatch(chips[0], /125 triệu/);
  assert.doesNotMatch(chips[7], /1 tỷ/);
  assert.equal(await page.locator('.months-nav').count(), 0);
}, nineMonths));

test('Phần dính đầu trang ≤ 180px khi cuộn (trừ băng dữ liệu giả); không cuộn ngang ở 1280', async () => withPage(async ({ page }) => {
  await page.evaluate(() => window.scrollTo({ top: 2400, behavior: 'instant' }));
  const geo = await page.evaluate(() => ({ banner: document.querySelector('#demo-banner').offsetHeight,
    chips: document.querySelector('.month-chips').getBoundingClientRect().top, bottom: document.querySelector('.ledger-head').getBoundingClientRect().bottom,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  assert.ok(geo.bottom - geo.banner <= 180, `phần dính ${geo.bottom - geo.banner}px`);
  assert.ok(Math.abs(geo.chips - geo.banner - 50) <= 2, 'thanh chip dính ngay dưới đầu trang 50px');
  assert.equal(geo.overflow, 0);
}, nineMonths));

test('Màn 1280 trên Chrome Windows (thanh cuộn dọc 15px, khung nhìn 1265): không cuộn ngang; cột tiền vừa mọi con số, kể cả dòng tổng', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1265, height: 720 });
  await reload(page);
  await page.locator('.ledger-book > section .month-body').waitFor({ state: 'attached' });
  await page.waitForFunction(() => {
    const book = document.querySelector('#the-so .ledger-book').clientWidth;
    return [...document.querySelectorAll('#the-so table.ledger')].every(table => table.scrollWidth <= book);
  });
  const geo = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    // Con số nào rộng hơn phần trong của ô (ô trừ đệm hai bên) là bị cắt hoặc dính vạch cột.
    cut: [...document.querySelectorAll('.trip-list td.num, tr.subtotal td.num')].filter(cell => {
      const range = document.createRange(), box = cell.getBoundingClientRect(), style = getComputedStyle(cell);
      range.selectNodeContents(cell.querySelector('.fee-dash') ?? cell.firstChild ?? cell);
      const text = range.getBoundingClientRect();
      return text.width > 0 && (text.left < box.left + parseFloat(style.paddingLeft) - 1 || text.right > box.right - parseFloat(style.paddingRight) + 1);
    }).map(cell => cell.textContent), cells: document.querySelectorAll('.trip-list td.num').length }));
  assert.equal(geo.overflow, 0);
  // Cột rộng theo con số dài nhất của tháng (SO-KHACH-MOT-TO-01 (5), test-so-khach-v7-chia-cot.js), không còn mức cố định 116/100/160px.
  assert.ok(geo.cells >= 90, `${geo.cells} ô tiền`);
  assert.deepEqual(geo.cut, []);
}, nineMonths));

test('Bấm chip: sổ đổi sang tháng đó, cuộn tới ngay dưới phần dính, chip được tô; không gọi API', async () => withPage(async ({ page, world }) => {
  const key = MONTHS[3];
  await page.evaluate(() => window.scrollTo({ top: 800, behavior: 'instant' }));
  await page.locator(`.month-chip[data-month="${key}"]`).click();
  await page.locator(`#thang-${key} .month-body`).waitFor();
  await atTop(page, key);
  assert.deepEqual((await sections(page)).map(item => item.id), [`thang-${key}`]);
  await page.waitForFunction(id => document.querySelector(`.month-chip[data-month="${id}"]`).getAttribute('aria-current') === 'true', key);
  assert.equal(await page.locator('.month-chip[aria-current="true"]').count(), 1);
  assert.equal(await page.locator(`#thang-${key} .trip-list tr[data-row]`).count(), 30);
  assert.equal(await endBar(page), `Nợ cuối tháng ${Number(key.slice(5))} ${dots(endOf(3))}`);
  await settled(page);
  assert.equal(world.requests.length, 0);
}, nineMonths));

// Người dùng báo 10/12/2026: có việc hiện phía trên thanh chip (không dính) thì mỗi lần đổi tháng trang trượt xuống bằng chiều cao đó. Đầu
// tháng còn trong tầm nhìn thì bấm chip không cuộn. Bảng chuyến cũng bắt đầu ở đúng một chỗ, riêng tháng từ ba phiếu thu trở lên thì thấp hơn
// đúng một dòng phiếu (phiếu thu một cột, người dùng chốt 23/12/2026).
test('Bấm chip khi đầu tháng còn thấy: trang đứng yên, việc ở trên, thanh chip và bảng chuyến không bị kéo đi', async () => withPage(async ({ page }) => {
  const geo = () => page.evaluate(() => { const top = selector => Math.round(document.querySelector(selector).getBoundingClientRect().top);
    return { y: Math.round(scrollY), task: top('.book-tasks .loc-bar'), chips: top('.month-chips'), table: top('.trip-toolbar') }; });
  await page.locator('.book-tasks .loc-bar').waitFor();
  await page.locator(`.month-chip[data-month="${MONTHS[8]}"]`).click();
  await page.locator(`#thang-${MONTHS[8]} .month-body`).waitFor();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const before = await geo();
  assert.equal(before.y, 0);
  for (const key of [MONTHS[7], MONTHS[6], MONTHS[8]]) {
    await page.locator(`.month-chip[data-month="${key}"]`).click();
    await page.locator(`#thang-${key} .month-body`).waitFor();
    await page.waitForTimeout(300);   // html cuộn mượt: chờ hết một lượt cuộn nếu có
    assert.deepEqual(await geo(), { ...before, table: before.table + (key === MONTHS[7] ? 32 : 0) }, `bấm ${key}`);   // chỉ MONTHS[7] có phiếu, năm phiếu
  }
}, world => {
  nineMonths(world);
  world.query = '&loc=thieu-gia';
  Object.assign(world.trips.at(-1), { unit_price_vnd: null, amount_vnd: null, is_missing_price: true });
  world.receipts = [5, 6, 7, 8, 9].map(day => ({ id: day, pid: `PH-00${day}`, date: `${MONTHS[7]}-0${day}`, method: 'THU TIỀN', amount_vnd: '1000000', reference: 'CK', voided_by_event: null,
    allocations: [{ month: `${MONTHS[7]}-01`, kind: 'debt', amount_vnd: '1000000', superseded_by_event: null }] }));
}));

// Cột số nợ rộng theo dòng dài nhất của cả sổ: đo riêng tháng đang mở thì vạch chia và mọi thứ bên phải nó chạy ngang mỗi lần đổi tháng.
test('Đổi tháng thì vạch chia hai cột đứng yên, kể cả khi một tháng có số nợ dài hơn hẳn; số dài hiện đủ', async () => withPage(async ({ page }) => {
  for (const width of [1280, 1000]) {
    await page.setViewportSize({ width, height: 800 });
    await reload(page);
    const lefts = [];
    for (const key of [MONTHS[8], MONTHS[7], MONTHS[8]]) {
      await page.locator(`.month-chip[data-month="${key}"]`).click();
      await page.locator(`#thang-${key} .month-body`).waitFor();
      lefts.push(await page.evaluate(() => {
        const at = selector => document.querySelector(selector).getBoundingClientRect(), end = document.querySelector('.month-end');
        return [Math.round(at('.month-stats').right), Math.round(at('.head-item.total').left), Math.round(at('.pay-block').left), end.scrollWidth > end.clientWidth];
      }));
    }
    assert.deepEqual(lefts, [lefts[0], lefts[0], lefts[0]], `${width}px`);
    assert.equal(lefts[0][3], false, `${width}px: số nợ hiện đủ`);
    assert.ok(Math.abs(lefts[0][0] - lefts[0][1]) <= 2, `${width}px: vạch ở đầu sổ thẳng với vạch của tháng ${lefts[0]}`);
  }
}, world => {
  nineMonths(world);
  Object.assign(world.monthValues[`${MONTHS[7]}-01`], { prior_months_vnd: '1987654321000', end_of_month_vnd: '1987684321000' });
  Object.assign(world.trips.find(trip => trip.month === `${MONTHS[7]}-01`), { unit_price_vnd: null, amount_vnd: null, is_missing_price: true });   // có thêm nhãn "tạm tính"
}));

test('Không sang tháng khác khi tháng đang xem có dòng hỏi; số tiền không đổi', async () => withPage(async ({ page, world }) => {
  const key = MONTHS[8];
  const total = await page.locator('.head-item.total strong').textContent();
  const chip = page.locator(`.month-chip[data-month="${MONTHS[7]}"]`);
  // Dòng hỏi "Điều chỉnh cả tháng" đang mở trong tháng: sang tháng khác sẽ làm mất nó, nên chặn và báo. (Xóa dòng hỏi bằng hộp
  // giữa màn, NUT-XOA-DONG-02: hộp chặn cả trang nên không bấm được chip.)
  await page.locator(`.add-month-adjustment[data-month="${key}-01"]`).click();
  await page.locator(`#thang-${key} .month-adjustment-input`).waitFor();
  await chip.click();
  assert.match(await page.locator('.live-notice').innerText(), /còn ô đang sửa hoặc câu hỏi chưa trả lời/);
  assert.equal(await page.locator(`#thang-${key} .month-body`).count(), 1);
  await page.locator(`#thang-${key} .month-adjustment-input .month-amount`).press('Escape');
  await chip.click();
  await page.locator(`#thang-${MONTHS[7]} .month-body`).waitFor();
  assert.ok(await chip.evaluate(link => document.activeElement === link), 'tiêu điểm ở lại chip vừa bấm');
  assert.equal(await page.locator('.head-item.total strong').textContent(), total);
  await settled(page);
  assert.equal(world.requests.length, 0);
}, nineMonths));

test('?month= mở đúng tháng cũ và cuộn tới; chỉ tháng đó hiện', async () => withPage(async ({ page }) => {
  const key = MONTHS[2];
  await page.locator(`#thang-${key} .month-body`).waitFor();
  await atTop(page, key);
  assert.deepEqual((await sections(page)).map(item => item.id), [`thang-${key}`]);
}, world => { nineMonths(world); world.month = MONTHS[2]; }));

test('Tháng hiện tại chưa có số liệu: mở tháng gần nhất có số liệu; chip tháng hiện tại vẫn có', async () => withPage(async ({ page }) => {
  await page.locator(`#thang-${MONTHS[7]} .month-body`).waitFor();
  assert.deepEqual((await sections(page)).map(item => item.id), [`thang-${MONTHS[7]}`]);
  assert.equal(await page.locator(`.month-chip[data-month="${MONTHS[8]}"]`).count(), 1);
}, world => {
  nineMonths(world);
  world.trips = world.trips.filter(trip => trip.month !== `${MONTHS[8]}-01`);
  delete world.monthValues[`${MONTHS[8]}-01`];
}));

test('?loc=thieu-gia: mở tháng cũ có chuyến thiếu giá; chip có chấm việc chờ', async () => withPage(async ({ page }) => {
  const key = MONTHS[1];
  await page.locator('.loc-bar').waitFor();
  assert.match(await page.locator('.loc-bar').innerText(), /1 chuyến thiếu đơn giá/);
  assert.equal(await page.locator(`#thang-${key} tr.loc-hit`).count(), 1);
  // Chấm nói tháng có việc, không ghi số; việc gì, bao nhiêu thì ở chú thích và tên đọc của chip.
  const chip = page.locator(`.month-chip[data-month="${key}"]`);
  assert.deepEqual([await chip.locator('.chip-work').innerText(), await chip.locator('.chip-work').isVisible()], ['', true]);
  assert.match(await chip.getAttribute('title'), /1 chuyến thiếu giá/);
  assert.match(await chip.getAttribute('aria-label'), /1 chuyến thiếu giá/);
  assert.deepEqual((await sections(page)).map(item => item.id), [`thang-${key}`]);
}, world => {
  nineMonths(world);
  world.query = '&loc=thieu-gia';
  Object.assign(world.trips.find(trip => trip.month === `${MONTHS[1]}-01`), { unit_price_vnd: null, amount_vnd: null, is_missing_price: true });
}));

// SO-KHACH-MOT-TO-01 (2): việc của năm đang thu gọn không được mất dấu, vì viên tháng của nó đang ẩn.
test('Năm thu gọn còn chuyến cần xử lý: nút năm có chấm và chú thích đếm; mở năm ra thì chấm nằm ở viên tháng', async () => withPage(async ({ page }) => {
  const key = shift(todayMonth.slice(0, 7), 16), year = page.locator(`.month-year[data-year="${key.slice(0, 4)}"]`), chip = page.locator(`.month-chip[data-month="${key}"]`);
  assert.deepEqual([await year.getAttribute('aria-expanded'), await year.locator('.chip-work').isVisible(), await chip.isVisible()], ['false', true, false]);
  assert.match(await year.getAttribute('title'), / · 1 chuyến cần xử lý$/);
  await year.click();
  assert.deepEqual([await year.locator('.chip-work').isVisible(), await chip.locator('.chip-work').isVisible()], [false, true]);
  assert.equal(await chip.getAttribute('title'), '1 chuyến thiếu giá');
}, world => {
  world.month = null;
  world.locks = [];
  world.legacy = [];
  const now = todayMonth.slice(0, 7);
  world.trips = [[shift(now, 16), null], [now, '1000000']].map(([key, price], index) => ({ id: 2100 + index, month: `${key}-01`, container: `GAPU000001${index}`, carrier: 'Tàu thử',
    event_date: `${key}-01`, origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: price, other_fee_vnd: null, amount_vnd: price, status: 'confirmed', is_missing_price: price === null,
    is_fee_only: false, editable: true, info_editable: true, deleted: false }));
}));

// SK-C1 + THANH-THANG-01: sổ có chuyến ở hai tháng liền cách đây 16 và 15 tháng, tháng hiện tại chưa có gì. Thanh tháng chia
// nhóm theo năm: năm mới nhất mở đủ tháng (tháng trống là ô mờ), năm cũ thu gọn; bấm nút năm thì thu/mở nhóm đó.
// Bấm chip tháng hiện tại thì Nợ đầu tháng và Còn nợ cuối tháng là số của GET (dòng tháng hiện tại có phát sinh 0), không "–".
test('SK-C1 + THANH-THANG-01: thanh tháng chia nhóm năm, năm cũ gom lại, tháng hiện tại có Nợ đầu tháng từ GET', async () => withPage(async ({ page, shot }) => {
  const now = todayMonth.slice(0, 7);
  const [first, second] = [shift(now, 16), shift(now, 15)];
  // Những gì đang thấy trên thanh: năm (nút), tên chip, ô tháng trống ("~").
  const names = () => page.locator('.month-chips').evaluate(nav => [...nav.querySelectorAll('.month-year,.chip-name,.month-empty')]
    .filter(node => node.checkVisibility())
    .map(node => node.dataset.year ?? `${node.classList.contains('month-empty') ? '~' : ''}${node.textContent}`));
  const m = key => Number(key.slice(5, 7));
  const span = (from, to, mark) => Array.from({ length: to - from + 1 }, (_, index) => `${mark}T${from + index}`);
  // Sổ mở tháng gần nhất có số liệu (second): năm của nó mở từ tháng đầu của sổ tới T12; năm cũ hơn (khi second là T1, first
  // nằm ở năm trước) thu gọn chỉ còn nút năm; năm hiện tại mở từ T1 tới tháng hiện tại, các tháng trống là ô mờ.
  const yearOf = key => key.slice(0, 4);
  const head = yearOf(first) === yearOf(second) ? [yearOf(second), `T${m(first)}`, `T${m(second)}`]
    : [yearOf(first), yearOf(second), `T${m(second)}`];
  const all = await names();
  assert.deepEqual(all.slice(0, head.length), head);
  assert.deepEqual(all.slice(head.length, head.length + 12 - m(second)), span(m(second) + 1, 12, '~'));
  assert.deepEqual(all.slice(-m(now) - 1), [yearOf(now), ...span(1, m(now) - 1, '~'), `T${m(now)}`]);
  assert.equal(await page.locator('.month-chip').count(), 3);
  await shot('thanh-thang-nhom-nam');
  await page.locator(`.month-chip[data-month="${now}"]`).click();
  const bar = (await page.locator(`#thang-${now} .month-stats`).innerText()).replace(/\s+/g, ' ');
  // SO-GON-08 gói 8: dấu + và − là chữ CSS (chỉ để nhìn), không nằm trong chữ của khối.
  assert.equal(bar, 'Nợ đầu tháng 2.000.000 Phát sinh 0 Đã thu 0');
  assert.equal(await endBar(page), `Nợ cuối tháng ${m(now)} 2.000.000`);
  await shot('sk-c1-thang-hien-tai');
  // Bấm nút năm hiện tại: nhóm thu lại (chip ẩn, sổ không vẽ lại), bấm lần nữa thì mở ra.
  const nowYear = page.locator(`.month-year[data-year="${yearOf(now)}"]`);
  await nowYear.click();
  assert.equal(await nowYear.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator(`.month-chip[data-month="${now}"]`).isVisible(), false);
  assert.equal(await page.locator(`#thang-${now}`).count(), 1);
  await nowYear.click();
  assert.equal(await page.locator(`.month-chip[data-month="${now}"]`).isVisible(), true);
  // Đang xem tháng hiện tại thì năm của second thu gọn (khác năm hiện tại): mở nhóm năm đó rồi bấm chip.
  const secondYear = page.locator(`.month-year[data-year="${yearOf(second)}"]`);
  if (await secondYear.getAttribute('aria-expanded') === 'false') await secondYear.click();
  await page.locator(`.month-chip[data-month="${second}"]`).click();
  await page.waitForFunction(id => document.querySelector(`.month-chip[data-month="${id}"]`)?.getAttribute('aria-current') === 'true', second);
  assert.equal(await page.locator(`#thang-${second} .add-month-adjustment`).isDisabled(), false, 'tháng cũ điều chỉnh được như tháng này');
}, world => {
  world.month = null;
  world.locks = [];
  world.legacy = [];
  world.trips = [shift(todayMonth.slice(0, 7), 16), shift(todayMonth.slice(0, 7), 15)].map((key, index) => ({
    id: 2000 + index, month: `${key}-01`, container: `GAPU000000${index}`, carrier: 'Tàu thử', event_date: `${key}-05`, origin: 'Nơi A',
    destination: 'Nơi B', unit_price_vnd: '1000000', other_fee_vnd: null, amount_vnd: '1000000', status: 'confirmed',
    is_missing_price: false, is_fee_only: false, editable: false, info_editable: false, deleted: false }));
}));

test('AUDIT-UX-1217: đổi tháng thì tháng nằm trên địa chỉ, F5 vẫn ở tháng đó; tham số mở đúng một chuyến thì bỏ', async () => withPage(async ({ page }) => {
  const customer = new URL(page.url()).searchParams.get('customer');
  await page.locator(`.month-chip[data-month="${MONTHS[6]}"]`).click();
  await page.locator(`#thang-${MONTHS[6]} .month-body`).waitFor();
  const query = new URL(page.url()).searchParams;
  assert.deepEqual([query.get('customer'), query.get('month'), query.get('mo')], [customer, MONTHS[6], null]);
  await page.reload();
  await page.locator('.month-chip.on').waitFor();
  assert.equal(await page.locator('.month-chip.on').getAttribute('data-month'), MONTHS[6]);
}, world => { nineMonths(world); world.query = '&mo=viec'; }));
