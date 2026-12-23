/* Trình duyệt (Playwright) cho bảng chuyến rộng hơn khung (SO-GON-08 mục 31): không lúc nào hiện nửa con số cạnh cột ghim, tiêu đề
 * VAT thẳng cột với số, Tuyến đủ chỗ ở màn rộng. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload } = require('./so-khach-v7-browser-world');

const OCEAN = 40, EXTRA = 41;
const trip = (id, price, extra = {}) => ({ id, month: '2026-09-01', container: `DEMU70000${id}`, carrier: 'Tàu thử', shipper: 'Chủ thử',
  event_date: `2026-09-${id}`, origin: 'Kho Mẫu Thử Nghiệm 02', destination: 'Cảng Mẫu Thử Số Hai', unit_price_vnd: price, other_fee_vnd: '-20000000',
  domestic_vnd: '13000000', status: 'confirmed', is_missing_price: false, is_fee_only: false, editable: true, info_editable: true, deleted: false,
  fee_lines: [{ id: 900 + id, fee_type_id: OCEAN, amount_vnd: '-20000000', note: null }], ...extra });
const book = world => {
  world.todayMonth = '2026-09-01';
  world.feeTypes.push({ id: OCEAN, name: 'Cước tàu', kind: 'service', sign: 'negative', system_key: 'ocean', active: true, sort: 103 },
    { id: EXTRA, name: 'Phí phát sinh', kind: 'service', sign: 'positive', system_key: null, active: true, sort: 60 });
  world.feeColumns = [];
  world.bookColumns = [EXTRA, OCEAN];
  world.vat = [{ from_month: '2026-09-01', base: 'row' }];
  world.legacy = [];
  world.trips = [trip(11, '81200000'), trip(12, '82200000'), trip(13, '83200000')];
  world.psFees = { snapshot_sha256: 'b'.repeat(64), ready_count: 0, ready: [], waived: [], review_count: 1,
    review: [{ key: 'k13', source_row: 13, container: 'DEMU7000013', date: '2026-09-13', month: '2026-09', bill_month: '09/2026', ps_source: 'PS T9', target_kind: 'trip',
      target_id: 13, status: 'WEB_NO_FEE', keepable: true, ps_total: '3000000', web_total: '0', before: [], after: [], message: '', source_fingerprint: '3'.repeat(64) }] };
};
// Số nào đang hiện chữ mà có phần nằm dưới cột ghim hoặc ngoài khung; kèm số ô đang ghi "…".
const look = page => page.evaluate(() => {
  const half = [];
  const cells = [...document.querySelectorAll('.trip-body-scroll tr>td.num:not(:last-child)')];
  for (const td of cells) {
    const row = td.parentElement, text = document.createTreeWalker(td, NodeFilter.SHOW_TEXT).nextNode();
    if (!text || getComputedStyle(td).color === 'rgba(0, 0, 0, 0)') continue;
    const range = document.createRange();
    range.selectNode(text);
    const box = range.getBoundingClientRect(), pin = row.cells[1], right = row.lastElementChild.getBoundingClientRect().left;
    const left = getComputedStyle(pin).position === 'sticky' ? pin.getBoundingClientRect().right : td.closest('.trip-body-scroll').getBoundingClientRect().left;
    if ((box.left < right - 1 && box.right > right + 1) || (box.right > left + 1 && box.left < left - 1)) half.push(td.textContent);
  }
  // Mép cột ghim có trùng mép một cột không (khi chưa cuộn phải trùng).
  const pinned = document.querySelector('.ledger-head th.amount-h').getBoundingClientRect().left;
  const flush = [...document.querySelectorAll('.ledger-head th:not(:last-child)')].some(th => Math.abs(th.getBoundingClientRect().right - pinned) <= 1);
  return { half, flush, dots: cells.filter(td => getComputedStyle(td, '::after').content === '"…"').length };
});

// Audit Sổ khách 19/12/2026, SK08: số bị khuất phải đọc được bằng bàn phím mà không vào sửa.
test('Bảng cuộn ngang: Tab qua từng ô của một dòng, tới ô nào cũng thấy đủ ô đó, không vào sửa', async () => withPage(async ({ page, world }) => {
  const first = page.locator('tr[data-row="trip-12"]');
  const stop = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => {
    const el = document.activeElement, td = el.closest('tr[data-row="trip-12"]>td');
    if (!td) return done(null);
    const row = td.parentElement, box = td.getBoundingClientRect(), pinned = td.cellIndex < 2 || td === row.lastElementChild;
    const covered = pinned ? 0 : Math.max(box.right - row.lastElementChild.getBoundingClientRect().left,
      getComputedStyle(row.cells[1]).position === 'sticky' ? row.cells[1].getBoundingClientRect().right - box.left : 0);
    done({ column: td.cellIndex, covered: Math.max(0, Math.round(covered)), cut: td.dataset.cut ?? '', typing: Boolean(row.querySelector('input:not([type="checkbox"]),select')) });
  }))));
  for (const width of [800, 900, 1000]) {
    await page.setViewportSize({ width, height: 900 });
    await reload(page);
    await page.locator('.ledger-book.fee-over').waitFor();
    await first.locator('input[type="checkbox"]').focus();
    const walk = async key => {
      const seen = [];
      for (let step = 0; step < 30; step += 1) {
        await page.keyboard.press(key);
        const at = await stop();
        if (!at) break;
        seen.push(at);
      }
      return seen;
    };
    const forth = await walk('Tab'), back = await walk('Shift+Tab');
    for (const [way, seen] of [['Tab', forth], ['Shift+Tab', back]]) {
      assert.ok(seen.length > 8, `${width} ${way}: đi qua ${seen.length} chỗ dừng`);
      assert.deepEqual(seen.filter(at => at.covered > 1 || at.cut || at.typing), [], `${width} ${way}`);
    }
  }
  assert.deepEqual(world.requests, []);
}, book));

test('Bảng cuộn ngang: mở hộp phụ phí rồi Esc, cuộn tới đâu cũng không số nào bị cột ghim cắt đôi', async () => withPage(async ({ page }) => {
  for (const width of [800, 1000, 1120]) {   // cột rộng theo số nên từ 1265 bảng này vừa khung, không còn gì để cuộn
    await page.setViewportSize({ width, height: 900 });
    // Sổ đang mở mà đổi bề ngang cửa sổ thì cột chia lại sau khoảng 0,15 giây: chờ mép cột ghim trùng mép một cột rồi mới mở hộp.
    await page.waitForFunction(() => {
      const pinned = document.querySelector('.fee-over .ledger-head th.amount-h')?.getBoundingClientRect().left;
      return [...document.querySelectorAll('.ledger-head th:not(:last-child)')].some(th => Math.abs(th.getBoundingClientRect().right - pinned) <= 1);
    });
    if (width < 1100) {
      await page.locator('.ps-mark').click();
      await page.locator('.ps-pop').waitFor();
      await page.keyboard.press('Escape');
    }
    await page.locator('.ledger-book.fee-over').waitFor();
    await page.waitForFunction(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
    assert.deepEqual((await look(page)).half, [], `${width}: sau khi đóng hộp`);
    let dots = 0;
    for (let left = 0; left <= 700; left += 35) {
      await page.evaluate(x => new Promise(done => {
        document.querySelector('.trip-body-scroll').scrollLeft = x;
        requestAnimationFrame(() => requestAnimationFrame(done));
      }), left);
      const now = await look(page);
      assert.deepEqual(now.half, [], `${width}, cuộn ${left}`);
      if (!left) assert.ok(now.flush, `${width}: chưa cuộn thì mép cột ghim trùng mép một cột`);
      dots += now.dots;
    }
    assert.ok(dots > 0, 'cuộn dở thì ô bị che ghi "…"');
    if (width < 1100) await page.reload();
  }
  // Ô đang ghi "…" vẫn giữ số thật; bấm vào là cuộn tới đủ ô và hiện số.
  assert.equal(await page.locator('tr[data-row="trip-11"] td.unit-price').textContent(), '81.200.000');
}, book));

test('Màn rộng: tiêu đề VAT thẳng cột với số, tuyến dài hiện đủ cả nơi đi và nơi đến', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.locator('.ledger-book:not(.fee-over)').waitFor();
  // Chờ cột đã chia lại theo khung mới: bảng giãn ra trước, bề rộng từng cột đổi ở lượt đo kế.
  await page.waitForFunction(() => [...document.querySelectorAll('.ledger-head col')].reduce((sum, col) => sum + Number.parseFloat(col.style.width), 0) > 1700);
  const seen = await page.evaluate(() => {
    const pad = cell => getComputedStyle(cell).paddingRight;
    return { head: pad(document.querySelector('.ledger-head th.vat-h')), body: [...document.querySelectorAll('.trip-list td.vat')].map(pad),
      amount: pad(document.querySelector('.ledger-head th.amount-h')), amounts: document.querySelectorAll('.ledger-head th.amount-h').length,
      cut: [...document.querySelectorAll('.route-in>*')].filter(part => part.scrollWidth > part.clientWidth).map(part => part.textContent) };
  });
  assert.ok(seen.body.length >= 3);
  assert.deepEqual([...new Set([seen.head, ...seen.body])], ['10px']);
  assert.deepEqual([seen.amount, seen.amounts], ['42px', 1], 'chỉ Thành tiền chừa chỗ cho nút ⋯');
  assert.deepEqual(seen.cut, []);
}, book));
