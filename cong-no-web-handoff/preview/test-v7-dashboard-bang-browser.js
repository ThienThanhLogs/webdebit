// DASH-09, Phần C của specs/v7-tong-quan-ra-soat-17-12.md: tiêu đề cột ghim, dòng tổng và Xóa tất cả bộ lọc, tên nhóm hạn trả ở
// đầu cột, nhãn phạm vi của dải đầu, ba số nhỏ của thẻ Đã thu.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const F = require('./cong-no-format.js');
const { launchShared, test } = require('./shared-browser.js');

// Dữ liệu giả: 30 khách đang nợ, số ngày hôm nay là 17/12/2026.
const AS_OF = '2026-12-17';
const TIERS = ['not_due', 'due_this_month', 'late_1_2', 'late_3_6', 'late_over_6'];
const GOODS = [['Sầu riêng', 'CANG'], ['Sầu riêng', 'BO'], ['Chuối', null], ['Mít', null], ['Dừa', null], ['Ớt', null], ['Thanh long', null]];
const rule = { due_after_months: 1, long_overdue_months: 3, no_pay_days: 60, no_trip_days: 90, active_trip_days: 30, new_days: 60, new_no_pay_days: 30, new_unpaid_days: 45 };
const add = values => values.reduce((total, value) => total + BigInt(value), 0n);
const people = Array.from({ length: 30 }, (_, i) => {
  const unit = BigInt(31 - i) * 10_000_000n + 1234n;   // lẻ đồng để phép cộng sai làm tròn thì lộ
  const tiers = [unit, i % 4 === 1 ? unit / 2n : 0n, i % 3 === 0 ? 0n : unit * 2n, i % 5 === 0 ? unit * 3n : 0n, i % 6 === 0 ? unit * 4n : 0n];
  const late = add(tiers.slice(2));
  const [commodity, mode] = GOODS[i % GOODS.length];
  return { customer_id: i + 1, name: `Khách thử ${String(i + 1).padStart(2, '0')}`, commodity, transport_mode: mode, tiers_vnd: tiers.map(String),
    outstanding_vnd: String(add(tiers)), overdue_vnd: String(late), long_overdue_vnd: String(add(tiers.slice(3))),
    risk: tiers[3] + tiers[4] > 0n ? 'high' : late > 0n ? 'watch' : 'ok', oldest_open_month: '2026-05-01',
    last_receipt_date: '2026-12-01', last_receipt_exact: true, pay_days: 16 + i * 3, last_trip_date: '2026-12-10', last_trip_exact: true, trip_days: 7 + i * 4,
    is_new: i % 9 === 8, first_trip_day: i % 9 === 8 ? '2026-11-20' : '2025-01-05', first_trip_exact: true, new_flag: null, oldest_unpaid_trip_day: null, months: [] };
});
const total = field => String(add(people.map(item => item[field])));
const book = (item, i) => {
  const prior = BigInt(40 - i) * 5_000_000n, charges = BigInt(i % 7 + 1) * 30_000_000n, received = BigInt(i % 5) * 25_000_000n;
  return { customer_id: item.customer_id, prior_months_vnd: String(prior), charges_vnd: String(charges), received_vnd: String(received),
    end_of_month_vnd: String(prior + charges - received), outstanding_vnd: '0' };
};
const thisMonth = (charges, received) => ({ month: `${AS_OF.slice(0, 7)}-01`, charges_vnd: charges, received_vnd: received });
const debtOf = (extra = {}) => ({ as_of: AS_OF, month: `${AS_OF.slice(0, 7)}-01`, rule, receivable_vnd: total('outstanding_vnd'),
  due_tiers: TIERS.map((tier, i) => ({ tier, receivable_vnd: String(add(people.map(item => item.tiers_vnd[i]))) })),
  summary: { overdue_vnd: total('overdue_vnd'), long_overdue_vnd: total('long_overdue_vnd'), overdue_customers: people.filter(item => item.risk !== 'ok').length,
    high_customers: people.filter(item => item.risk === 'high').length, high_overdue_vnd: String(add(people.filter(item => item.risk === 'high').map(item => item.overdue_vnd))) },
  this_month: thisMonth('310000000', '1490000000'), customers: people, ...extra });
const dashboardOf = debt => ({ as_of: debt.as_of, receivable: { total_vnd: debt.receivable_vnd, customers: people.length }, credit: { total_vnd: '0', customers: 0 },
  by_commodity: [], aging: [], top_debtors: [], todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] }, today: { trips: 0, receipts: 0, received_vnd: '0', voids: 0, by_actor: [] } });
// Tháng 11: mọi sổ đang nợ và sổ 90 đã hết nợ, cuối tháng dư (trả thừa).
const PAID = { customer_id: 90, prior_months_vnd: '10000000', charges_vnd: '20000000', received_vnd: '45000000', end_of_month_vnd: '-15000000', outstanding_vnd: '0' };
const monthOf = books => month => ({ month, charges_vnd: String(add(books.map(item => item.charges_vnd))), received_vnd: String(add(books.map(item => item.received_vnd))), outstanding_vnd: '0', customers: books });
const november = monthOf([...people.map(book), PAID]);

async function withPage(options, fn) {
  const { debt = debtOf(), month = november, query = '', viewport = { width: 1280, height: 720 } } = options;
  const replies = { '/api/v7/dashboard': () => dashboardOf(debt), '/api/v7/dashboard/debt': () => debt, '/api/v7/presence': () => ({ people: [] }),
    '/api/v7/customers': () => ({ customers: [...people.map(item => ({ id: item.customer_id, name: item.name, commodity: item.commodity, transport_mode: item.transport_mode })),
      { id: 90, name: 'Khách đã trả hết', commodity: 'Chuối', transport_mode: null }] }),
    '/api/v7/month-customers': query => month(query.get('month')) };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type }); res.end(body); };
    if (replies[url.pathname]) return send(200, 'application/json', JSON.stringify(replies[url.pathname](url.searchParams)));
    const file = path.join(__dirname, url.pathname.replace(/^\//, ''));
    if (url.pathname.startsWith('/api/') || !file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    return send(200, file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript', fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport });
    await page.goto(`http://127.0.0.1:${server.address().port}/dashboard-v7.html${query}`);
    await page.locator('.strip .big-money').waitFor();
    await fn(page);
  } finally {
    await browser.close();
    server.close();
  }
}


const ALL = '?thang=2026-11&han=4&muc=cao&mh=S%E1%BA%A7u%20ri%C3%AAng%20c%E1%BA%A3ng';
// Phông của CI Linux (DejaVu) rộng hơn Segoe UI khoảng 15%: trên Windows giãn chữ 1px để đo cùng cảnh đó. Linux đã là phông rộng,
// giãn nữa thì thành rộng gấp đôi, không máy nào có.
const WIDE = { content: process.platform === 'win32' ? 'body.tq *{letter-spacing:1px!important}' : '/* phông đã rộng */' };
const search = page => page.evaluate(() => location.search);
const spaced = async locator => (await locator.innerText()).replace(/\s+/g, ' ').trim();
const tipLines = async locator => (await locator.getAttribute('data-tip')).split('\n');
const sumOf = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0n);
const tierMoney = tier => row => BigInt(row.tiers_vnd[tier]);
const inTier = tier => people.filter(row => BigInt(row.tiers_vnd[tier]) > 0n);
const sideScroll = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

// Cuộn thật bằng con lăn tới khi dòng khách thứ `n` ở nửa trên màn, rồi đo tiêu đề so với ô của dòng đó.
async function scrollToRow(page, n) {
  await page.mouse.move(page.viewportSize().width / 2, 300);
  const top = await page.locator('#list tr').nth(n).evaluate(row => row.getBoundingClientRect().top);
  await page.mouse.wheel(0, Math.round(top - 250));
  await page.waitForFunction(index => Math.abs(document.querySelectorAll('#list tr')[index].getBoundingClientRect().top - 250) < 3, n);
  return page.evaluate(index => {
    const box = el => el.getBoundingClientRect();
    const shown = cells => [...cells].filter(el => getComputedStyle(el).display !== 'none');
    // Điện thoại: tiêu đề ghim ngay dưới dải đang lọc (cao 0 khi không lọc).
    const strip = document.querySelector('.dt-filters').offsetHeight;
    // Mẫu 2 (tới 760px): đầu bảng là một dải Khách … cột chính; cột chính của đầu và của dòng cùng mép phải, dải có nền đặc.
    const head = document.querySelector('.dtable thead');
    if (getComputedStyle(head).display === 'block') {
      const row = document.querySelectorAll('#list tr')[index], key = head.querySelector('.is-key'), bar = head.querySelector('tr');
      return { tops: [box(head).top - strip], count: [1, 1],
        under: [...document.querySelectorAll('#list tr')].some(tr => box(tr).top < box(head).bottom - 4 && box(tr).bottom > 4),
        drift: Math.abs(box(key).right - box(row.querySelector('.is-key')).right),
        onTop: key.contains(document.elementFromPoint(box(key).left + box(key).width / 2, box(key).top + box(key).height / 2)),
        solid: !['rgba(0, 0, 0, 0)', 'transparent'].includes(getComputedStyle(bar).backgroundColor),
        wrap: document.querySelector('.tbl-wrap').scrollWidth - document.querySelector('.tbl-wrap').clientWidth, side: document.documentElement.scrollWidth - innerWidth };
    }
    const heads = shown(document.querySelectorAll('.dtable thead th')), cells = shown(document.querySelectorAll('#list tr')[index].cells);
    const under = [...document.querySelectorAll('#list tr')].some(row => box(row).top < box(heads[0]).bottom - 4 && box(row).bottom > 4);
    return { tops: heads.map(el => box(el).top - strip), count: [heads.length, cells.length], under,
      drift: Math.max(...heads.flatMap((el, i) => [Math.abs(box(el).left - box(cells[i]).left), Math.abs(box(el).right - box(cells[i]).right)])),
      // Điểm giữa mỗi ô tiêu đề là chính ô đó, không phải dòng khách lộ ra; nền đặc, có đường kẻ dưới.
      onTop: heads.every(el => el.contains(document.elementFromPoint(box(el).left + box(el).width / 2, box(el).top + box(el).height / 2))),
      solid: heads.every(el => getComputedStyle(el).backgroundColor === 'rgb(255, 255, 255)' && getComputedStyle(el).boxShadow.includes('inset')),
      wrap: document.querySelector('.tbl-wrap').scrollWidth - document.querySelector('.tbl-wrap').clientWidth, side: document.documentElement.scrollWidth - innerWidth };
  }, n);
}

test('UX-04: cuộn bảng 30 khách, tiêu đề ở mép trên và thẳng cột, bảng hôm nay và bảng lọc tháng, máy tính và điện thoại', async () => {
  for (const query of ['', '?thang=2026-11', '?han=0']) for (const [width, height] of [[1280, 560], [1101, 720], [1100, 720], [761, 720], [760, 800], [390, 844]])
    await withPage({ query, viewport: { width, height } }, async page => {
      await page.locator('[data-more]').click();
      const seen = await scrollToRow(page, 14);
      const where = `${query || 'không lọc'} ở ${width}px: ${JSON.stringify(seen)}`;
      assert.ok(seen.tops.every(top => Math.abs(top) <= 0.5), where);
      assert.equal(seen.count[0], seen.count[1], where);
      assert.ok(seen.drift <= 1, where);
      assert.deepEqual([seen.under, seen.onTop, seen.solid], [true, true, true], where);
      assert.ok(seen.side <= 0, where);
    });
});

// Kiểm thử 18/12/2026 (TQ-1, TQ-3): ở 800px bảng từng rộng 820px trong thẻ 626px, phải kéo ngang mới thấy Trả gần nhất, Chuyến gần nhất
// hay Còn nợ cuối tháng. Nay từ 761 tới 1100px bảng bỏ STT và thanh hạn trả, vừa khung kể cả phông rộng và thanh cuộn 15px của Chrome.
test('UX-04: từ 761 tới 1101px bảng hôm nay và bảng tháng vừa khung, thấy đủ cột cuối không cần kéo ngang, kể cả phông rộng', async () => {
  for (const width of [761, 800, 900, 1100, 1101]) for (const query of ['', '?thang=2026-11', '?han=0'])
    await withPage({ query, viewport: { width, height: 720 } }, async page => {
      await page.addStyleTag({ content: `body{margin-right:15px}${WIDE.content}` });
      const seen = await page.evaluate(() => {
        const wrap = document.querySelector('.tbl-wrap').getBoundingClientRect();
        const shown = [...document.querySelectorAll('.dtable thead th')].filter(el => getComputedStyle(el).display !== 'none');
        return { over: document.querySelector('.dtable').getBoundingClientRect().right - wrap.right,
          last: shown.at(-2).getBoundingClientRect().right - wrap.right, heads: shown.map(el => el.innerText.trim()) };
      });
      const where = `${query || 'không lọc'} ở ${width}px: ${JSON.stringify(seen)}`;
      assert.ok(seen.over <= 0.5 && seen.last <= 0.5, where);
      assert.ok(seen.heads.at(-2).replace(/^[+−=]\s*/, '').startsWith(query.includes('thang') ? 'Còn nợ' : 'Chuyến gần nhất'), where);
      assert.equal(await sideScroll(page), 0, where);
    });
});

test('UX-04: bấm xếp, dấu cột đang xếp và chú thích vẫn chạy khi tiêu đề đang ghim; phím Tab ngược không đưa dòng ra sau tiêu đề', async () => withPage({}, async page => {
  await page.locator('[data-more]').click();
  await scrollToRow(page, 14);
  const before = await page.evaluate(() => scrollY);
  const pay = page.locator('th[data-col="pay"] button');
  await pay.hover();
  const tip = await page.locator('#tip').evaluate(el => ({ hidden: el.hidden, top: el.getBoundingClientRect().top, text: el.textContent, z: Number(getComputedStyle(el).zIndex) }));
  const head = await page.locator('th[data-col="pay"]').evaluate(el => ({ bottom: el.getBoundingClientRect().bottom, z: Number(getComputedStyle(el).zIndex) }));
  assert.equal(tip.hidden, false);
  assert.match(tip.text, /^Lần khách trả gần nhất/);
  assert.ok(tip.top > 0 && tip.z > head.z, JSON.stringify({ tip, head }));
  // Bảng chọn tháng (.mp-pop) cũng phải nằm trên tiêu đề ghim.
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('#month-pick .mp-main').click();
  assert.ok(await page.locator('.mp-pop').evaluate(el => Number(getComputedStyle(el).zIndex)) > head.z);
  await page.keyboard.press('Escape');
  await page.evaluate(y => scrollTo(0, y), before);
  await pay.click();
  assert.equal(await page.locator('th[data-col="pay"]').getAttribute('aria-sort'), 'descending');
  assert.equal(await page.locator('th[aria-sort]').count(), 1);
  assert.equal(await page.locator('#list .nm').first().textContent(), 'Khách thử 30', 'lâu chưa trả nhất lên đầu');
  assert.deepEqual(await page.evaluate(() => [scrollY, document.querySelector('.dtable th').getBoundingClientRect().top]), [before, 0]);
  // Dòng 15 nằm ngay dưới tiêu đề ghim; từ dòng 16 bấm Shift+Tab lên dòng 15 thì trang cuộn để thấy nó.
  await page.evaluate(() => {
    const rows = document.querySelectorAll('#list tr');
    scrollBy(0, rows[14].getBoundingClientRect().top);
    rows[15].querySelector('a').focus({ preventScroll: true });
  });
  await page.keyboard.press('Shift+Tab');
  const at = await page.evaluate(() => ({ row: document.activeElement.closest('tr').rowIndex, top: document.activeElement.getBoundingClientRect().top, head: document.querySelector('.dtable th').getBoundingClientRect().bottom }));
  assert.equal(at.row, 15);
  assert.ok(at.top >= at.head - 1, JSON.stringify(at));
}));

test('UX-05: dòng tổng cộng mọi khách khớp lọc, kể cả dòng chưa hiện; số đồng ở chú thích; không lọc thì ẩn', async () => withPage({}, async page => {
  const line = page.locator('#list-sum p');
  assert.equal(await page.locator('#list-sum').isVisible(), false);
  // Từng nhóm hạn trả: tiền thuộc nhóm đó, chữ theo tên nhóm.
  const names = ['nợ chưa đến hạn', 'nợ hạn 31/12', 'nợ 1–2 tháng', 'nợ 3–6 tháng', 'nợ > 6 tháng'];
  for (const [tier, name] of names.entries()) {
    await page.locator(`.tile[data-tier="${tier}"]`).click();
    const rows = inTier(tier), money = sumOf(rows, tierMoney(tier));
    assert.equal(await spaced(line), `${rows.length} khách · ${F.short(money)} ${name}`);
    assert.deepEqual(await tipLines(line), [`${rows.length} khách khớp bộ lọc`, `${F.full(money)} ${name}`]);
  }
  await page.locator('#chips .tier-x').click();
  // Mức rủi ro: tiền còn nợ; bảng mới hiện 10 dòng hay đã mở hết thì tổng vẫn vậy và bằng tổng mọi dòng.
  await page.locator('#chips [data-risk="watch"]').click();
  const watch = people.filter(row => row.risk === 'watch'), owed = sumOf(watch, row => BigInt(row.outstanding_vnd)), late = sumOf(watch, row => BigInt(row.overdue_vnd));
  assert.ok(watch.length > 10);
  assert.equal(await page.locator('#list tr').count(), 10);
  assert.equal(await spaced(line), `${watch.length} khách · ${F.short(late)} quá hạn · ${F.short(owed)} còn nợ`);
  await page.locator('[data-more]').click();
  const dong = await page.locator('#list tr').evaluateAll(rows => rows.map(row => /Còn nợ ([\d.]+) đ/.exec(row.dataset.tip)[1].replaceAll('.', '')));
  assert.equal(dong.length, watch.length);
  assert.deepEqual(await tipLines(line), [`${watch.length} khách khớp bộ lọc`, `${F.full(late)} quá hạn`, `${F.full(dong.reduce((total, value) => total + BigInt(value), 0n))} còn nợ`]);
  // Không có khách khớp: "0 khách", câu của bảng giữ nguyên.
  await page.locator('#chips .rchip.all').click();
  await page.locator('.tile[data-tier="4"]').click();
  await page.locator('#chips [data-risk="ok"]').click();
  assert.equal(await spaced(line), '0 khách');
  assert.equal(await page.locator('#list-empty').innerText(), 'Không có khách nào khớp bộ lọc.');
}));

test('UX-05: có khách dư ở nhóm đang lọc thì ô trên dải đầu ít hơn dòng tổng; chú thích của dòng tổng nói rõ phần đã trừ', async () => {
  // Khách 30 dư 150 triệu ở nợ trên 6 tháng, còn nợ mới: số ròng của nhóm và tổng đều đã trừ khoản này.
  const minus = 150_000_000n, body = debtOf();
  const customers = people.map(row => (row.customer_id !== 30 ? row : { ...row, tiers_vnd: row.tiers_vnd.map((value, i) => (i === 4 ? String(-minus) : value)),
    outstanding_vnd: String(BigInt(row.outstanding_vnd) - minus), overdue_vnd: String(BigInt(row.overdue_vnd) - minus), long_overdue_vnd: String(BigInt(row.long_overdue_vnd) - minus), risk: 'ok' }));
  const all = pick => String(add(customers.map(pick))), late = customers.filter(row => row.risk !== 'ok');
  const debt = { ...body, customers, receivable_vnd: all(row => row.outstanding_vnd), due_tiers: TIERS.map((tier, i) => ({ tier, receivable_vnd: all(row => row.tiers_vnd[i]) })),
    summary: { ...body.summary, overdue_vnd: all(row => row.overdue_vnd), long_overdue_vnd: all(row => row.long_overdue_vnd), overdue_customers: late.length } };
  await withPage({ debt }, async page => {
    const rows = inTier(4), money = sumOf(rows, tierMoney(4)), line = page.locator('#list-sum p');
    await page.locator('.tile[data-tier="4"]').click();
    assert.equal(await page.locator('.tile[data-tier="4"] b').innerText(), F.short(money - minus));
    assert.equal(await spaced(line), `${rows.length} khách · ${F.short(money)} nợ > 6 tháng`);
    assert.equal((await tipLines(line)).at(-1), 'Ô > 6 tháng ở trên đã trừ 1 khách dư 150 triệu ở nhóm này');
    // Thêm lọc làm khách dư ra khỏi phạm vi: hai số bằng nhau, không còn câu đó.
    await page.locator('#chips [data-risk="high"]').click();
    assert.equal(await page.locator('.tile[data-tier="4"] b').innerText(), F.short(money));
    assert.deepEqual(await tipLines(line), [`${rows.length} khách khớp bộ lọc`, `${F.full(money)} nợ > 6 tháng`]);
  });
});

test('UX-05: lọc tháng thì dòng tổng là số của tháng, bằng tổng từng cột; cuối tháng âm: ô mang dấu trừ, câu tổng ghi "dư"; máy chủ chưa có số thì bỏ vế đó', async () => {
  await withPage({ query: '?thang=2026-11' }, async page => {
    const line = page.locator('#list-sum p');
    await page.locator('[data-more]').click();
    const column = name => page.locator(`#list td.${name}`).evaluateAll(cells => cells.map(cell => {
      const tip = cell.dataset.tip?.split('\n')[1] ?? '0';   // ô "–" không có chú thích: số 0
      return `${tip.startsWith('Khách dư') ? '-' : ''}${tip.replace(/\D/g, '')}`;
    }));
    const cols = {};
    for (const name of ['m-chg', 'm-rec', 'm-end']) cols[name] = (await column(name)).reduce((total, value) => total + BigInt(value), 0n);
    assert.equal(await page.locator('#list tr').count(), 31);
    // Kiểm thử 18/12/2026 (TQ-3): dòng tổng ghi "cuối T11", dải đầu ghi "hôm nay", hai mốc không lẫn nhau.
    assert.equal(await spaced(line), `31 khách · phát sinh ${F.short(cols['m-chg'])} · đã thu ${F.short(cols['m-rec'])} · còn nợ cuối T11 ${F.short(cols['m-end'])}`);
    assert.deepEqual(await tipLines(line), ['31 khách khớp bộ lọc', `phát sinh ${F.full(cols['m-chg'])}`, `đã thu ${F.full(cols['m-rec'])}`, `còn nợ cuối T11 ${F.full(cols['m-end'])}`,
      'Số cuối tháng đã trừ 1 khách dư 15 triệu']);
    // Cùng số với thẻ Đã thu.
    assert.deepEqual(await page.locator('.m-big, .m-tile:first-child b').allInnerTexts(), [F.short(cols['m-rec']), F.short(cols['m-chg'])]);
    assert.match(await page.locator('#h-owe').innerText(), /^Còn phải thu hôm nay/);
    assert.equal((await tipLines(page.locator('.big-money')))[0], 'Còn phải thu hôm nay');
  });
  await withPage({}, async page => assert.equal((await tipLines(page.locator('.big-money')))[0], 'Còn phải thu'));
  await withPage({ query: '?thang=2026-11', month: monthOf([PAID]) }, async page => {
    assert.equal(await spaced(page.locator('#list-sum p')), '1 khách · phát sinh 20 triệu · đã thu 45 triệu · cuối T11 dư 15 triệu');
    assert.equal((await tipLines(page.locator('#list-sum p'))).at(-1), 'cuối T11 dư 15.000.000 đ');
    const end = page.locator('#list td.m-end');
    assert.equal(await spaced(end), '−15 triệu');
    assert.match((await tipLines(end)).at(-1), /^Khách dư 15\.000\.000/);
  });
  const old = people.slice(0, 2).map((item, i) => ({ ...book(item, i), end_of_month_vnd: undefined, prior_months_vnd: undefined }));
  await withPage({ query: '?thang=2026-11', month: monthOf(old) }, async page => {
    assert.equal(await spaced(page.locator('#list-sum p')), '2 khách · phát sinh 90 triệu · đã thu 25 triệu');
  });
  // Số của tháng chưa về (lỗi): không bịa tổng, nút xóa lọc vẫn bấm được.
  await withPage({ query: '?thang=2026-11', month: () => ({}) }, async page => {
    await page.locator('.month-card [data-month-retry]').waitFor();
    assert.equal(await page.locator('#list-sum p').count(), 0);
    await page.locator('#list-sum [data-clear="all"]').click();
    assert.equal(await page.locator('#list tr').count(), 10);
  });
});

test('UX-05: bỏ từng lọc bằng dấu × trên chip; chip Tất cả chỉ đặt lại mức rủi ro; Xóa tất cả bộ lọc đưa về đầu, focus về chip Tất cả', async () => withPage({ query: `${ALL}&moi=1&xep=no-cuoi` }, async page => {
  const chips = page.locator('#chips');
  await page.locator('#list-sum p').waitFor();
  // Năm chip đang chọn đều có dấu × ở cuối; chip chưa chọn thì không.
  const crossed = () => chips.locator('.rchip').evaluateAll(nodes => nodes.filter(node => node.lastElementChild?.matches('svg')).map(node => node.dataset.risk ?? node.dataset.clear ?? 'fresh'));
  assert.deepEqual(await crossed(), ['high', 'fresh', 'month', 'tier', 'com']);
  assert.equal((await tipLines(chips.locator('[data-risk="high"]'))).at(-1), 'Bấm để bỏ lọc');
  assert.equal((await tipLines(chips.locator('[data-risk="watch"]'))).at(-1), 'Bấm để lọc bảng');
  await chips.locator('[data-fresh]>svg').click();
  assert.deepEqual(await crossed(), ['high', 'month', 'tier', 'com']);
  await chips.locator('.rchip.all').click();
  assert.deepEqual(await crossed(), ['month', 'tier', 'com'], 'Tất cả chỉ bỏ mức rủi ro');
  await chips.locator('[data-risk="high"]').click();
  await chips.locator('[data-risk="high"]>svg').click();
  assert.deepEqual(await crossed(), ['month', 'tier', 'com']);
  await chips.locator('[data-clear="com"]').click();
  await chips.locator('[data-clear="tier"]').click();
  assert.equal(await search(page), '?thang=2026-11&xep=no-cuoi');
  // Chồng lại đủ bộ rồi xóa một lượt: cột xếp chỉ có ở bảng tháng thì về mặc định.
  await page.locator('.tile[data-tier="4"]').click();
  await chips.locator('[data-risk="high"]').click();
  await page.locator('.com-line').first().click();
  await page.locator('#list-sum [data-clear="all"]').click();
  assert.equal(await search(page), '');
  assert.deepEqual(await crossed(), []);
  assert.equal(await page.evaluate(() => document.activeElement.matches('#chips .rchip.all')), true);
  assert.equal(await page.locator('#list-sum').isVisible(), false);
  assert.equal(await page.locator('.scope-tag').count(), 0);
  assert.equal(await page.locator('#month-pick .mp.on').count(), 0);
  assert.equal(await page.locator('th[data-col="overdue"]').getAttribute('aria-sort'), 'descending');
  assert.equal(await page.locator('#list-more button').innerText(), 'Hiện cả 30 khách');
  // Cột xếp có ở cả bảng hôm nay thì giữ.
  await page.locator('[data-sort="total"]').click();
  await chips.locator('[data-risk="high"]').click();
  await page.locator('#list-sum [data-clear="all"]').press('Enter');
  assert.equal(await search(page), '?xep=tong');
}));

test('UX-05: đầu cột ghi tên nhóm hạn trả ở khối mặt hàng và bảng khách, không cắt chữ, thẳng cột số; dải đầu ghi "mọi hạn trả"', async () => {
  for (const width of [1280, 1101, 1100, 761, 390]) for (const wide of [false, true]) await withPage({ viewport: { width, height: 720 } }, async page => {
    if (wide) await page.addStyleTag(WIDE);
    // Điện thoại bỏ chữ "Nợ" đầu tên cột và nhãn phạm vi: dải đang lọc ở trên cùng đã nói (AUDIT-UX-1217).
    const phone = width <= 760;
    const scope = async text => (phone ? assert.equal(await page.locator('.owe .scope-tag').isVisible(), false)
      : assert.equal(await page.locator('.owe .scope-tag').innerText(), text));
    const cutNames = () => page.locator('.com-line .cn').evaluateAll(nodes => nodes.filter(el => el.scrollWidth > el.clientWidth).map(el => el.textContent));
    if (!phone) assert.deepEqual(await cutNames(), [], `${width}px ${wide} chưa lọc`);
    else for (const key of ['in', 'late']) await page.locator(`.brk-more[data-fold="${key}"]`).click();   // nhóm hạn trả gập dưới hai mức
    for (const [tier, name] of ['Nợ chưa đến hạn', 'Nợ hạn 31/12', 'Nợ 1–2 tháng', 'Nợ 3–6 tháng', 'Nợ > 6 tháng'].entries()) {
      await page.locator(`.tile[data-tier="${tier}"]`).click();
      assert.equal((await page.locator('#col-first').innerText()).toLowerCase(), (phone ? name.slice(3) : name).toLowerCase());
      await scope('mọi hạn trả');
      const cols = await page.locator('.com-col').evaluateAll(nodes => nodes.map(node => {
        const head = node.querySelector('.com-th span:nth-child(3)'), range = document.createRange();
        range.selectNodeContents(head);
        const cell = head.getBoundingClientRect(), text = range.getBoundingClientRect();
        return { text: head.textContent, shown: cell.width > 0, width: cell.width, cut: text.left < cell.left - 0.5 || text.right > cell.right + 0.5,
          drift: Math.max(0, ...[...node.querySelectorAll('.ct')].filter(el => el.getBoundingClientRect().width).map(el => Math.abs(el.getBoundingClientRect().right - cell.right))) };
      }));
      for (const col of cols.filter(item => item.shown)) {
        assert.deepEqual([col.text, col.cut], [name, false], JSON.stringify({ width, wide, col }));
        assert.ok(col.drift <= 1, JSON.stringify({ width, wide, col }));
        // Máy tính: cột rộng đủ cho tên dài nhất trên một dòng (khoảng 110px với Segoe UI); điện thoại thì xuống dòng.
        if (width > 760) assert.ok(col.width >= 112, JSON.stringify(col));
      }
      // Cửa sổ hẹp: thanh màu nhường chỗ, "Sầu riêng cảng" và "Sầu riêng bộ" không bị cắt thành giống nhau.
      if (width > 760) assert.deepEqual(await cutNames(), [], `${width}px ${wide}`);
      assert.equal(await sideScroll(page), 0, `${width}px ${name}`);
    }
    await page.locator('#chips [data-risk="high"]').click();
    await scope('Rủi ro cao · mọi hạn trả');
    assert.match(await page.locator('.owe .scope-tag').getAttribute('data-tip'), /^Phạm vi: Rủi ro cao · mọi hạn trả\nDải đầu luôn cộng đủ các nhóm hạn trả/);
    await page.locator(phone ? '.dt-filters [data-drop="tier"]' : '#chips .tier-x').click();
    await scope('Rủi ro cao');
    assert.equal(await page.locator('#col-first').innerText(), 'Quá hạn');
  });
});

test('UX-06, DB-02: thẻ Đã thu ghi sẵn tỷ lệ và số ngày còn lại, hai thanh cùng thang tiền; ba số nhỏ một hàng trong thẻ, ngang hàng số của Còn phải thu, kể cả phông rộng', async () => {
  const cases = [
    ['dưới 100%', AS_OF, '400000000', '100000000', '25%', '14 ngày'],
    ['bằng 100%', AS_OF, '310000000', '310000000', '100%', '14 ngày'],
    ['trên 100%', AS_OF, '310000000', '1490000000', '480,6%', '14 ngày'],
    ['phát sinh 0', AS_OF, '0', '50000000', '—', '14 ngày', 'Chưa có phát sinh'],
    ['phát sinh âm', AS_OF, '-5000000', '20000000', '—', '14 ngày', 'Phát sinh âm'],
    ['ngày cuối tháng', '2026-12-31', '310000000', '1490000000', '480,6%', 'ngày cuối'],
  ];
  const inside = page => page.evaluate(() => {
    const box = el => el.getBoundingClientRect(), card = box(document.querySelector('.month-card')), strip = box(document.querySelector('.strip'));
    const nums = [...document.querySelectorAll('.m-tile b')].map(box), tiles = [...document.querySelectorAll('.m-tile')].map(box);
    return { inCard: tiles.every(r => r.left >= card.left + 19 && r.right <= card.right - 19 && r.bottom <= card.bottom - 10),
      apart: tiles.every((r, i) => !i || r.left >= tiles[i - 1].right + 4), level: nums.every(r => Math.abs(r.top - box(document.querySelector('.tile b')).top) <= 1),
      strip: strip.height, bottom: strip.bottom };
  });
  for (const [name, asOf, charges, received, ratio, left, why] of cases) await withPage({ debt: debtOf({ as_of: asOf, this_month: thisMonth(charges, received) }) }, async page => {
    const card = page.locator('.month-card');
    assert.deepEqual((await card.locator('.m-tile b').allInnerTexts()).slice(1), [ratio, left], name);
    if (why) assert.deepEqual(await tipLines(card.locator('.m-tile').nth(1)), [why]);
    // Độ dài hai thanh đúng tỷ lệ tiền: số lớn hơn đầy thanh, số âm hay 0 không vẽ.
    const [got, owe] = [received, charges].map(value => Math.max(0, Number(value))), top = Math.max(got, owe);
    const widths = await card.locator('.m-bar').evaluateAll(bars => bars.map(bar => bar.firstElementChild.getBoundingClientRect().width / bar.getBoundingClientRect().width));
    assert.ok([got / top, owe / top].every((share, i) => Math.abs(widths[i] - share) < 0.02), `${name}: ${widths}`);
    assert.doesNotMatch(await card.innerText(), /hoàn thành|chỉ tiêu/i);
    const normal = await inside(page);
    await page.addStyleTag(WIDE);
    const wide = await inside(page);
    for (const seen of [normal, wide]) assert.deepEqual([seen.inCard, seen.apart, seen.level], [true, true, true], `${name}: ${JSON.stringify({ normal, wide })}`);
    assert.ok(wide.strip <= normal.strip + 1 && wide.bottom <= 560, `${name}: ${JSON.stringify({ normal, wide })}`);
  });
  // Tháng đã qua: không có ngày còn lại.
  await withPage({ query: '?thang=2026-11' }, async page => {
    const card = page.locator('.month-card');
    const { charges_vnd: charges, received_vnd: received } = november('2026-11-01');
    assert.deepEqual(await card.locator('.m-tile b').allInnerTexts(), [F.short(charges), F.percent(received, charges)]);
  });
});

test('không cuộn ngang ở mọi khung, kể cả lọc đủ bộ và bảng tháng có số lẻ; nhãn phạm vi nằm trong thẻ', async () => {
  // Số lẻ ("543,5 triệu") rộng hơn số tròn: điện thoại bỏ khung cuộn ngang của bảng nên bảng phải tự vừa.
  const odd = monthOf(people.map(item => ({ customer_id: item.customer_id, prior_months_vnd: '345678900', charges_vnd: '543456789', received_vnd: '234567890', end_of_month_vnd: '654567799', outstanding_vnd: '0' })));
  for (const width of [390, 760, 761, 800, 1100, 1101, 1280, 1366, 1440, 1599, 1600, 1920]) for (const query of ['', '?han=0', '?thang=2026-11', ALL])
    await withPage({ query, month: odd, viewport: { width, height: 720 } }, async page => {
      const seen = await page.evaluate(() => {
        const right = el => el.getBoundingClientRect().right;
        // Nhãn của thẻ Đã thu dừng trước link Bảng thu; nhãn khác và link dừng trong khối của mình.
        const limit = el => (el.matches('.month-card .scope-tag') ? document.querySelector('.month-card .m-link').getBoundingClientRect().left : right(el.closest('.month-card, .owe, .com-band, .debtors')));
        return { side: document.documentElement.scrollWidth - innerWidth, table: right(document.querySelector('.dtable')) - right(document.querySelector('.tbl-wrap')),
          out: [...document.querySelectorAll('.scope-tag, .m-link')].filter(el => right(el) > limit(el) + 0.5).map(el => el.textContent) };
      });
      assert.deepEqual([seen.side <= 0, seen.table <= 0.5, seen.out], [true, true, []], `${query || 'không lọc'} ở ${width}px: ${JSON.stringify(seen)}`);
    });
});
