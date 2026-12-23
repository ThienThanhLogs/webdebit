/* Trình duyệt (Playwright) cho công thức của ô máy tính trên Sổ khách (CONG-THUC-O-01, specs/v7-cong-thuc-o.md). Máy chủ giả, dữ liệu
 * giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload } = require('./so-khach-v7-browser-world');

const OCEAN = 40, EXTRA = 41;
const trip = (id, day, container, extra = {}) => ({ id, month: '2026-09-01', container, carrier: 'Tàu thử', shipper: 'Chủ thử',
  event_date: `2026-09-${day}`, origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: '40000000', other_fee_vnd: null, amount_vnd: '40000000',
  status: 'confirmed', is_missing_price: false, is_fee_only: false, editable: true, info_editable: true, deleted: false, fee_lines: [], ...extra });
const book = world => {
  world.todayMonth = '2026-09-01';
  world.feeTypes.push({ id: OCEAN, name: 'Cước tàu', kind: 'service', sign: 'negative', system_key: 'ocean', active: true, sort: 103 },
    { id: EXTRA, name: 'Phí phát sinh', kind: 'service', sign: 'positive', system_key: null, active: true, sort: 60 });
  world.feeColumns = [];
  world.bookColumns = [EXTRA, OCEAN];
  world.vat = [{ from_month: '2026-09-01', base: 'row' }];
  world.legacy = [];
  const lines = [{ id: 901, fee_type_id: OCEAN, amount_vnd: '-20000000', note: null }, { id: 902, fee_type_id: EXTRA, amount_vnd: '1000000', note: null }];
  world.trips = [trip(31, '02', 'DEMU1000001', { fee_lines: lines, other_fee_vnd: '-19000000', domestic_vnd: '13000000',
    vat_vnd: '1680000', amount_vnd: '22680000' }), trip(32, '03', 'DEMU1000002', { vat_vnd: '3200000', amount_vnd: '43200000' }),
    trip(33, '04', 'DEMU1000003', { unit_price_vnd: null, amount_vnd: null, is_missing_price: true })];
};
const row = (page, id) => page.locator(`tr[data-row="trip-${id}"]`);
const amount = (page, id) => row(page, id).locator('td.trip-amount');
// Công thức đang hiện trên thanh; null khi chưa chọn ô nào.
const shown = page => page.evaluate(() => {
  const el = document.querySelector('#cong-thuc-o');
  return !el || el.hidden ? null : el.innerText;
});
const cellName = page => page.locator('.calc-cell').textContent();

test('Bấm Thành tiền, VAT, DV hải quan: công thức một dòng, ô nguồn viền cùng màu với số của nó', async () => withPage(async ({ page }) => {
  await amount(page, 31).click({ position: { x: 12, y: 10 } });
  // Tên từng khoản hiện thành chữ, không chỉ phân biệt bằng màu (SO-DOI-SOAT-01).
  assert.equal(await shown(page), '= DV hải quan 7.000.000 + Nội địa 13.000.000 + Phí phát sinh 1.000.000 + VAT 1.680.000');
  assert.equal(await cellName(page), 'Thành tiền DEMU1000001');
  // Đúng bốn ô được viền, mỗi ô cùng màu với số của nó trong công thức; ô đang chọn khác màu với mọi ô nguồn.
  const pairs = await page.evaluate(() => {
    const row = document.querySelector('tr[data-row="trip-31"]');
    const cells = [...row.querySelectorAll('td.calc-src')].map(td => [td.textContent.trim(), getComputedStyle(td).outlineColor]);
    const numbers = [...document.querySelectorAll('#cong-thuc-o b')].map(b => [b.lastChild.textContent, getComputedStyle(b).color]);
    return { cells, numbers, own: getComputedStyle(row.querySelector('td.calc-on')).outlineColor };
  });
  assert.deepEqual(pairs.cells, pairs.numbers);
  assert.equal(new Set([...pairs.cells.map(([, color]) => color), pairs.own]).size, 5);
  // Công thức nằm trong thanh bảng chuyến (THANH-CHUYEN-01): chọn ô nào bảng cũng không nhảy, tiêu đề cột và dòng đầu không bị che.
  const placed = async () => {
    const [line, head, first] = [await page.locator('.calc-line').boundingBox(), await page.locator('.ledger-head').boundingBox(),
      await page.locator('.trip-list tr[data-row]').first().boundingBox()];
    assert.ok(line.height <= 45 && line.y + line.height <= head.y + 1 && head.y + head.height <= first.y + 1, JSON.stringify({ line, head, first }));
    return first.y;
  };
  const top = await placed();

  await row(page, 31).locator('td.vat').click();
  assert.equal(await shown(page), '= (DV hải quan 7.000.000 + Nội địa 13.000.000 + Phí phát sinh 1.000.000) × 8%');
  await row(page, 31).locator('td.price-part.calc').click();
  assert.equal(await shown(page), '= Giá trọn gói 40.000.000 − Cước tàu 20.000.000 − Nội địa 13.000.000');
  assert.equal(await page.locator('td.calc-on').count(), 1);
  // Chuyến chưa nhập cước tàu: lấy Giá trọn gói. Chuyến chưa giá: ô trống, không bấm được.
  await amount(page, 32).click({ position: { x: 12, y: 10 } });
  assert.equal(await shown(page), '= Giá trọn gói 40.000.000 + VAT 3.200.000');
  assert.equal(await placed(), top);
  assert.equal(await row(page, 33).locator('td.calc').count(), 0);
  // Bấm chỗ khác thì đóng, không còn ô nào viền; không có lệnh nào được gửi.
  await page.locator('.trip-card h2, .trip-card h3').first().click();
  assert.equal(await shown(page), null);
  assert.equal(await page.locator('td.calc-src, td.calc-on').count(), 0);
}, book));

test('Cửa sổ hẹp: công thức quá hai dòng của thanh thì bỏ tên ô, công thức ngắn vẫn ghi tên ô', async () => withPage(async ({ page }) => {
  for (const [width, height] of [[1101, 720], [1101, 560], [1200, 720], [1920, 720]]) {
    await page.setViewportSize({ width, height });
    await reload(page);
    const look = () => page.evaluate(() => {
      const bar = document.querySelector('.calc-bar').getBoundingClientRect(), line = document.querySelector('.calc-line'), name = document.querySelector('.calc-cell');
      const named = name.getClientRects().length > 0, fits = () => line.getBoundingClientRect().height <= bar.height + 1, now = fits();
      name.style.display = 'inline';   // thử cho tên ô hiện lại: nếu vẫn vừa thanh thì tên ô phải đang hiện
      const roomy = fits();
      name.style.display = '';
      return { named, now, roomy };
    });
    await amount(page, 31).click({ position: { x: 12, y: 10 } });
    const long = await look();
    assert.equal(long.named, long.roomy, `${width}×${height}: tên ô chỉ bỏ khi thiếu chỗ ${JSON.stringify(long)}`);
    if (width <= 1200) assert.equal(long.named, false, `${width}×${height}`);
    if (width === 1920) {
      await amount(page, 32).click({ position: { x: 12, y: 10 } });
      assert.deepEqual(await look(), { named: true, now: true, roomy: true });
    }
  }
}, book));

test('Bàn phím: mũi tên lên xuống đổi công thức theo ô, Esc đóng, Enter mở lại', async () => withPage(async ({ page }) => {
  await amount(page, 31).click({ position: { x: 12, y: 10 } });
  await page.keyboard.press('ArrowDown');
  assert.equal(await shown(page), '= Giá trọn gói 40.000.000 + VAT 3.200.000');
  assert.equal(await amount(page, 32).getAttribute('aria-describedby'), 'cong-thuc-o');
  await page.keyboard.press('Escape');
  assert.equal(await shown(page), null);
  await page.keyboard.press('Enter');
  assert.equal(await shown(page), '= Giá trọn gói 40.000.000 + VAT 3.200.000');
  await page.keyboard.press('ArrowUp');
  assert.equal(await shown(page), '= DV hải quan 7.000.000 + Nội địa 13.000.000 + Phí phát sinh 1.000.000 + VAT 1.680.000');
  // Tab tới nút ⋯ của dòng: công thức đóng, nút dùng như trước.
  await page.keyboard.press('Tab');
  assert.equal(await shown(page), null);
  assert.ok(await page.evaluate(() => document.activeElement.matches('tr[data-row="trip-31"] .row-more')));
}, book));

test('Kéo chọn vùng để chép như trước, công thức không chen vào', async () => withPage(async ({ page }) => {
  const [from, to] = [await amount(page, 31).boundingBox(), await amount(page, 32).boundingBox()];
  await page.mouse.move(from.x + 12, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 12, to.y + 10, { steps: 4 });
  await page.mouse.up();
  assert.equal(await page.locator('td.cell-range').count(), 2);
  assert.equal(await shown(page), null);
}, book));

// Ca riêng, không kéo chọn trước: bảng rộng hơn khung (phông Linux) thì trình duyệt tự cuộn ngang lúc kéo, sự kiện cuộn cuối tới trễ
// sau cú bấm và đóng danh sách. Bấm bằng tọa độ cũng vì vậy: locator.click() cuộn ngang bảng trước khi bấm.
test('Bấm nút ⋯ của dòng mở danh sách việc, không mở công thức', async () => withPage(async ({ page }) => {
  const more = await row(page, 31).locator('.row-more').boundingBox();
  await page.mouse.click(more.x + more.width / 2, more.y + more.height / 2);
  assert.equal(await page.locator('.cn-menu').count(), 1);
  assert.equal(await page.locator('td.calc-on').count(), 0);
}, book));

test('Dòng sổ gốc ghi số khác phép cộng: nói là số ghi sẵn, không bịa công thức', async () => withPage(async ({ page }) => {
  const legacy = page.locator('tr.legacy[data-row] td.trip-amount.calc').first();
  await legacy.click({ position: { x: 12, y: 10 } });
  assert.equal(await shown(page), 'Số ghi sẵn, không cộng từ các ô');
  assert.equal(await page.locator('td.calc-src').count(), 0);
}, world => {
  const line = world.legacy.find(item => item.kind === 'trip' && item.current?.unit_price_vnd != null);
  line.current.counted_vnd = String(BigInt(line.current.unit_price_vnd) + 12345n);
}));
