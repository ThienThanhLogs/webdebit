// DASH-11: bảng khách và các khối của Tổng quan với dữ liệu dày (36 khách, 12 tháng của bản bấm thử): số cộng khớp nhau ở mọi cột tháng,
// tiêu đề ghim khi cuộn, bảng vừa khung ở mọi bề ngang, màn rộng hai khối thẳng hàng.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// File dữ liệu giả đăng ký câu trả lời với BanThu; ở đây nhận lấy để làm máy chủ, khỏi chép một bộ số thứ hai.
const REPLIES = {};
globalThis.BanThu = { on: (_method, url, reply) => { REPLIES[url] = reply; } };
require('./ban-thu-du-lieu/dashboard-v7.js');
delete globalThis.BanThu;

async function withPage({ query = '', viewport = { width: 1280, height: 720 } }, fn) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type }); res.end(body); };
    if (REPLIES[url.pathname]) return send(200, 'application/json', JSON.stringify(REPLIES[url.pathname](null, url.searchParams)));
    const file = path.join(__dirname, url.pathname.replace(/^\//, ''));
    if (url.pathname.startsWith('/api/') || !file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    return send(200, file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript', fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport });
    await page.goto(`http://127.0.0.1:${server.address().port}/dashboard-v7.html${query}`);
    await page.locator('#list tr').first().waitFor();
    await fn(page);
  } finally {
    await browser.close();
    server.close();
  }
}
// Phông của CI Linux (DejaVu) rộng hơn Segoe UI khoảng 15%: trên Windows giãn chữ 1px để đo cùng cảnh đó. Linux đã là phông rộng,
// giãn nữa thì thành rộng gấp đôi, không máy nào có.
const WIDE = { content: process.platform === 'win32' ? 'body.tq *{letter-spacing:1px!important}' : '/* phông đã rộng */' };
const spaced = async locator => (await locator.allInnerTexts()).map(text => text.replace(/\s+/g, ' ').trim());
const sideScroll = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const openAll = async page => { for (const kind of ['rest', 'none']) await page.locator(`[data-open="${kind}"][aria-expanded="false"]`).click(); };

// Đọc số đồng đầy đủ ở chú thích, cộng tay ngoài mã của trang.
const dong = text => BigInt((text.match(/(-?[\d.]+) đ/)?.[1] ?? '0').replaceAll('.', ''));
const add = values => values.reduce((total, value) => total + value, 0n);
const tips = (page, selector) => page.locator(selector).evaluateAll(nodes => nodes.map(node => node.dataset.tip));

test('bấm từng cột tháng: mở hết khách rồi cộng tay phần còn nợ thì đúng bằng còn phải thu; dòng Tổng bằng chú thích của cột', async () => withPage({}, async page => {
  const total = dong((await tips(page, '.big-money'))[0]);
  const keys = await page.locator('.col').evaluateAll(cols => cols.map(col => col.dataset.view));
  assert.equal(keys.length, 13);
  let whole = 0n;
  for (const key of keys) {
    const label = await page.locator(`.col[data-view="${key}"]`).getAttribute('data-tip');
    await page.locator(`.col[data-view="${key}"]`).click();
    await page.locator('#list tr').first().waitFor();
    for (const kind of ['rest', 'none']) if (await page.locator(`[data-open="${kind}"]`).count()) await page.locator(`[data-open="${kind}"]`).click();
    const lines = (await tips(page, '#list tr[data-id]')).map(tip => tip.split('\n').find(line => line.startsWith('Còn nợ ')));
    whole += add(lines.map(dong));
    const foot = await spaced(page.locator('tfoot td.cn-money'));
    if (key === 'truoc') { assert.ok(label.includes(`Còn nợ ${foot[0]}`), `${label} / ${foot}`); continue; }
    assert.ok(label.includes(`Phát sinh ${foot[0]}`) && label.includes(`Đã trả ${foot[1]}`), `${key}: ${label} / ${foot}`);
    assert.ok(label.includes(`Còn nợ ${foot[2] === '0' ? '0 đ' : foot[2]}`), `${key}: ${label} / ${foot}`);
  }
  assert.equal(whole, total);
}));

test('dòng gập: mở ra đúng số khách đã ghi, số thứ tự chạy tiếp, phần trăm giữ nguyên; vẽ lại không tự đóng; Enter cũng mở', async () => withPage({}, async page => {
  const [rest, none] = await spaced(page.locator('.gop button'));
  const before = await page.locator('#list tr[data-id]').count();
  const many = [rest, none].map(text => Number(text.match(/^\d+/)[0]));
  assert.equal(before + many[0] + many[1], Number((await page.locator('tfoot .who').innerText()).match(/\d+/)[0]));
  await page.locator('[data-open="rest"]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.open), 'rest');
  assert.equal(await page.locator('#list tr[data-id]').count(), before + many[0]);
  // Bấm bất cứ đâu trên dòng gập cũng mở, không chỉ chữ.
  await page.locator('.gop').last().locator('.c-total').click();
  assert.deepEqual(await page.locator('#list .stt').allInnerTexts().then(list => list.filter(Boolean)), Array.from({ length: before + many[0] + many[1] }, (_, i) => String(i + 1)));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#list tr[data-id]').count(), before + many[0] + many[1]);
}));

// Cuộn thật bằng con lăn tới khi dòng khách thứ `n` ở nửa trên màn, rồi đo tiêu đề so với ô của dòng đó.
async function scrollToRow(page, n) {
  await page.mouse.move(page.viewportSize().width / 2, 300);
  const top = await page.locator('#list tr').nth(n).evaluate(row => row.getBoundingClientRect().top);
  await page.mouse.wheel(0, Math.round(top - 250));
  await page.waitForFunction(index => Math.abs(document.querySelectorAll('#list tr')[index].getBoundingClientRect().top - 250) < 3, n);
  return page.evaluate(index => {
    const box = el => el.getBoundingClientRect();
    const shown = cells => [...cells].filter(el => getComputedStyle(el).display !== 'none');
    const head = document.querySelector('.dtable thead'), row = document.querySelectorAll('#list tr')[index], wrap = document.querySelector('.tbl-wrap');
    const phone = getComputedStyle(head).display === 'block';   // mẫu 2: đầu bảng là một dải Khách … số đang xếp
    const heads = phone ? [head.querySelector('.is-key')] : shown(document.querySelectorAll('.dtable thead th')), cells = phone ? [row.querySelector('.is-key')] : shown(row.cells);
    return { top: box(phone ? head : heads[0]).top, count: [heads.length, cells.length],
      under: [...document.querySelectorAll('#list tr')].some(tr => box(tr).top < box(heads[0]).bottom - 4 && box(tr).bottom > 4),
      drift: Math.max(...heads.map((el, i) => Math.abs(box(el).right - box(cells[i]).right))),
      onTop: heads.every(el => el.contains(document.elementFromPoint(box(el).left + box(el).width / 2, box(el).top + box(el).height / 2))),
      solid: heads.every(el => [el, el.parentNode].some(node => getComputedStyle(node).backgroundColor === 'rgb(22, 50, 79)')),
      wrap: wrap.scrollWidth - wrap.clientWidth, side: document.documentElement.scrollWidth - innerWidth };
  }, n);
}

test('UX-04: cuộn bảng 36 khách, tiêu đề ở mép trên và thẳng cột, bảng hôm nay và bảng một tháng, máy tính và điện thoại', async () => {
  for (const query of ['', '?xem=2026-10']) for (const [width, height] of [[1280, 560], [1101, 720], [1100, 720], [761, 720], [760, 800], [390, 844]])
    await withPage({ query, viewport: { width, height } }, async page => {
      await openAll(page);
      const seen = await scrollToRow(page, 14);
      const where = `${query || 'hôm nay'} ở ${width}px: ${JSON.stringify(seen)}`;
      assert.ok(Math.abs(seen.top) <= 0.5, where);
      assert.equal(seen.count[0], seen.count[1], where);
      assert.ok(seen.drift <= 1, where);
      assert.deepEqual([seen.under, seen.onTop, seen.solid], [true, true, true], where);
      assert.ok(seen.side <= 0, where);
    });
});

test('mọi bề ngang: trang và bảng không phải kéo ngang, chữ không bị cắt hay rớt dòng, kể cả phông rộng', async () => {
  for (const query of ['', '?xem=2026-10', '?di=ngung&mh=Thanh%20long']) await withPage({ query }, async page => {
    await page.addStyleTag(WIDE);
    for (const width of [360, 390, 414, 760, 761, 900, 1100, 1101, 1265, 1280, 1536, 1600, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      const seen = await page.evaluate(() => {
        const wrap = document.querySelector('.tbl-wrap'), show = [...document.querySelectorAll('.eq b, .due .nm, .due b, .col .tx, .dtable th, .com-line .cn-money, .m-link')].filter(el => el.offsetParent);
        // Một mẩu chữ có hai hàng thì nó đã rớt dòng.
        const tall = el => { const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange(); let many = false;
          while (walker.nextNode()) { range.selectNodeContents(walker.currentNode); many ||= new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size > 1; } return many; };
        return { page: document.documentElement.scrollWidth - innerWidth, wrap: wrap.scrollWidth - wrap.clientWidth, wrapped: show.filter(tall).map(el => el.textContent),
          cut: [...document.querySelectorAll('.eq b, .due b, .com-line .cn-money')].filter(el => el.offsetParent && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline').map(el => el.textContent) };
      });
      assert.deepEqual(seen, { page: 0, wrap: 0, wrapped: [], cut: [] }, `${query || 'mặc định'} ở ${width}px`);
    }
  });
});

test('màn rộng: ba khối đầu chung một mép với bảng; từ 1600px mặt hàng đứng cạnh bảng khách, đầu cột và từng dòng ngang nhau; hẹp hơn thì ở dưới', async () => withPage({}, async page => {
  const boxes = () => page.evaluate(() => {
    const box = selector => { const { left, right, top, bottom } = document.querySelector(selector).getBoundingClientRect(); return { left, right, top, bottom }; };
    return { top: box('.tren'), list: box('.debtors'), com: box('.mh'), heads: [box('.dtable thead').bottom, box('.com-th').bottom],
      rows: [0, 1, 2, 3].map(i => [document.querySelectorAll('#list tr')[i], document.querySelectorAll('.com-line')[i]].map(el => el.getBoundingClientRect().bottom)) };
  });
  const same = (a, b, note) => assert.ok(Math.abs(a - b) <= 1, `${note}: ${a} và ${b}`);
  for (const width of [1101, 1280, 1599, 1600, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const seen = await boxes();
    same(seen.top.left, seen.list.left, `${width}px mép trái`); same(seen.top.right, seen.com.right, `${width}px mép phải`);
    if (width >= 1600) {
      same(seen.list.right, seen.com.left, `${width}px vạch chia`); same(...seen.heads, `${width}px đầu cột`);
      seen.rows.forEach((pair, i) => same(...pair, `${width}px dòng ${i + 1}`));
    } else assert.ok(seen.com.top >= seen.list.bottom - 1, `${width}px: mặt hàng dưới bảng khách`);
    assert.ok(await sideScroll(page) <= 0, `${width}px`);
  }
}));

test('UX-04: đầu cột đang ghim vẫn bấm được để đổi số đang xếp; phím Tab ngược không đưa dòng ra sau tiêu đề', async () => withPage({ viewport: { width: 1280, height: 560 } }, async page => {
  await openAll(page);
  await scrollToRow(page, 20);
  const row = page.locator('#list tr[data-id]').nth(20);
  await row.locator('a').focus();
  for (let i = 0; i < 12; i += 1) await page.keyboard.press('Shift+Tab');
  const seen = await page.evaluate(() => [document.activeElement.getBoundingClientRect().top, document.querySelector('.dtable thead th').getBoundingClientRect().bottom]);
  assert.ok(seen[0] >= seen[1] - 0.5, JSON.stringify(seen));
  await page.locator('th button[data-view="total"]').click();
  assert.equal(await page.locator('th[aria-sort="descending"]').innerText(), 'Còn nợ');
  const values = (await tips(page, '#list tr[data-id]')).map(tip => dong(tip.split('\n').find(line => line.startsWith('Còn nợ '))));
  assert.ok(values.every((value, i) => i === 0 || value <= values[i - 1]), 'nhiều nợ đứng trước');
}));
