// Menu nổi dùng chung (cong-no-menu.js, MENU-COT-01) trên trang mẫu thành phần: căn hình và chữ, rê chuột, tiêu điểm, mục tắt,
// bàn phím, và vị trí khi nút nằm sát mép màn. Trang mở thẳng từ ổ đĩa, mọi tên và số là bịa.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { launchShared, test } = require('./shared-browser.js');

const PAGE_URL = pathToFileURL(path.join(__dirname, 'thanh-phan-mau.html')).href;

async function openPage(t, width = 1280, height = 560) {
  const browser = await launchShared();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto(PAGE_URL);
  return page;
}
const menu = page => page.locator('.cn-menu');
const item = (page, act) => page.locator(`.cn-menu-item[data-act="${act}"]`);
const active = page => page.evaluate(() => document.activeElement?.dataset.act ?? document.activeElement?.id ?? '');
const result = page => page.innerText('#menu-result');
// Mục nào đang sáng nền (chỉ được một), và viền tiêu điểm của mục đang đứng.
const lit = page => page.evaluate(() => [...document.querySelectorAll('.cn-menu-item')]
  .filter(node => getComputedStyle(node).backgroundColor !== 'rgba(0, 0, 0, 0)').map(node => node.dataset.act));
const outline = page => page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
// Nút thử đặt cố định ở một chỗ của màn; bấm thì mở menu `count` mục.
const corner = (page, { css, count = 4, align = 'start' }) => page.evaluate(options => {
  document.getElementById('thu')?.remove();
  const button = document.createElement('button');
  button.id = 'thu';
  button.textContent = 'Thử';
  button.style.cssText = `position:fixed;z-index:60;width:60px;height:40px;${options.css}`;
  document.body.append(button);
  CongNoMenu.open({ name: 'Thử', align: options.align, opener: () => document.getElementById('thu'),
    groups: [{ label: 'Nhóm thử', items: Array.from({ length: options.count }, (_, index) => ({ label: `Mục thử ${index + 1}`, icon: 'plus', act: `m${index + 1}` })) }] });
}, { css, count, align });
const boxes = page => page.evaluate(() => {
  const rect = node => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { left, top, right, bottom }; };
  const el = document.querySelector('.cn-menu'), root = document.documentElement;
  return { menu: rect(el), button: rect(document.getElementById('thu')), side: el.dataset.side, scrolls: el.scrollHeight > el.clientHeight + 1, width: root.clientWidth, height: root.clientHeight };
});

for (const width of [390, 1280]) {
  test(`mục nào của nhóm thường cũng có hình 18px bên trái, chữ thẳng một cột, không gạch chân, cao đủ bấm (${width}px)`, async t => {
    const page = await openPage(t, width);
    for (const id of ['menu-cot', 'menu-them', 'menu-dong']) {
      await page.click(`#${id}`);
      const rows = await menu(page).locator('.cn-menu-group > .cn-menu-item').evaluateAll(list => list.map(node => {
        const icon = node.querySelector('svg.cn-menu-icon'), text = node.querySelector('.cn-menu-text');
        const at = icon.getBoundingClientRect(), style = getComputedStyle(icon);
        return { role: node.getAttribute('role'), tab: node.tabIndex, height: node.getBoundingClientRect().height, line: getComputedStyle(node).textDecorationLine,
          icon: [Math.round(at.width), Math.round(at.height), style.strokeWidth], iconLeft: Math.round(at.left), textLeft: Math.round(text.getBoundingClientRect().left),
          hidden: icon.getAttribute('aria-hidden') };
      }));
      assert.ok(rows.length > 1);
      for (const row of rows) {
        assert.deepEqual([row.role, row.tab, row.line, row.icon, row.hidden], ['menuitem', -1, 'none', [18, 18, '2px'], 'true'], id);
        assert.ok(row.height >= (width < 761 ? 44 : 40), `${id}: mục cao ${row.height}px`);
        assert.deepEqual([row.iconLeft, row.textLeft], [rows[0].iconLeft, rows[0].textLeft], `${id}: hình và chữ lệch cột`);
        assert.ok(row.iconLeft < row.textLeft);
      }
      await page.keyboard.press('Escape');
    }
    // Trình đọc màn hình: tên menu, nhãn nhóm là tên của nhóm.
    await page.click('#menu-cot');
    assert.deepEqual(await page.evaluate(() => { const el = document.querySelector('.cn-menu'), group = el.querySelector('[role="group"]');
      return [el.getAttribute('role'), el.getAttribute('aria-label'), document.getElementById(group.getAttribute('aria-labelledby')).textContent]; }),
    ['menu', 'Cột mẫu', 'Áp dụng cho mọi sổ']);
  });
}

// Nhóm gọn (COT-PHI-CANH-KHAC-01): nút nhỏ xếp ngang rồi xuống dòng, đủ cao để bấm, không tràn menu; trái, phải cũng đi được.
for (const width of [390, 1280]) {
  test(`nhóm gọn: nút không hình, xếp ngang rồi xuống dòng, nằm trọn trong menu; mũi tên trái, phải chỉ có tác dụng trong nhóm đó (${width}px)`, async t => {
    const page = await openPage(t, width);
    await page.click('#menu-them');
    const got = await menu(page).evaluate(el => { const box = el.getBoundingClientRect();
      const list = [...el.querySelectorAll('.cn-menu-compact .cn-menu-item')].map(node => { const at = node.getBoundingClientRect(); return { top: Math.round(at.top), left: at.left, right: at.right, height: at.height, icons: node.querySelectorAll('svg').length, role: node.getAttribute('role'), lines: node.querySelector('.cn-menu-text').getClientRects().length }; });
      return { list, left: box.left, right: box.right, scrolls: el.scrollWidth > el.clientWidth }; });
    assert.equal(got.list.length, 5);
    assert.ok(got.list.every(at => at.icons === 0 && at.role === 'menuitem' && at.height >= (width < 761 ? 44 : 36) && at.left > got.left && at.right < got.right && at.lines === 1), JSON.stringify(got));
    assert.equal(got.scrolls, false);
    const rows = new Set(got.list.map(at => at.top)).size;
    assert.ok(rows > 1 && rows < got.list.length, `xếp ngang rồi xuống dòng: ${rows} hàng`);
    assert.equal(await active(page), 'a');
    for (const [key, at] of [['ArrowRight', 'a'], ['ArrowDown', 'b'], ['ArrowDown', 'c1'], ['ArrowRight', 'c2'], ['ArrowLeft', 'c1'], ['End', 'moi'], ['ArrowRight', 'a'], ['ArrowUp', 'moi']]) {
      await page.keyboard.press(key);
      assert.equal(await active(page), at, key);
    }
    await page.keyboard.press('Enter');
    assert.deepEqual([await menu(page).count(), await result(page), await active(page)], [0, 'Đang gõ tên loại mới', 'menu-them']);
  });
}

test('rê chuột: tiêu điểm theo tới mục đang rê, luôn chỉ một mục sáng; viền chỉ hiện khi đi bằng phím', async t => {
  const page = await openPage(t);
  await page.click('#menu-cot');
  assert.equal(await active(page), 'right', 'mục đầu đang tắt nên đứng ở mục thứ hai');
  assert.deepEqual([await lit(page), await outline(page)], [['right'], 'none']);
  await item(page, 'hide').hover();
  assert.deepEqual([await active(page), await lit(page), await outline(page)], ['hide', ['hide'], 'none']);
  // Đi tiếp bằng phím từ mục đang rê: con trỏ vẫn nằm trên "Ẩn cột…" nhưng mục mới mới là mục đang chọn.
  await page.keyboard.press('ArrowDown');
  assert.deepEqual([await active(page), await outline(page)], ['manage', 'solid']);
  await item(page, 'right').hover();
  assert.deepEqual([await active(page), await lit(page)], ['right', ['right']]);
});

test('mục tắt: rê không sáng, bấm không làm gì và menu vẫn mở, bàn phím bỏ qua', async t => {
  const page = await openPage(t);
  await page.click('#menu-cot');
  assert.equal(await item(page, 'left').getAttribute('aria-disabled'), 'true');
  await item(page, 'left').hover();
  assert.deepEqual([await active(page), await lit(page)], ['right', ['right']]);
  await item(page, 'left').click({ force: true });
  assert.deepEqual([await menu(page).count(), await result(page)], [1, '']);
  await item(page, 'right').hover();
  await page.keyboard.press('ArrowUp');
  assert.equal(await active(page), 'manage', 'lên từ mục bật đầu tiên thì vòng xuống cuối');
});

test('bàn phím: Enter mở, mũi tên đi vòng, Home, End, Enter chọn, Esc về nút, Tab đóng rồi sang nút kế, Space mở link', async t => {
  const page = await openPage(t);
  await page.focus('#menu-cot');
  await page.keyboard.press('Enter');
  assert.deepEqual([await active(page), await outline(page), await page.getAttribute('#menu-cot', 'aria-expanded')], ['right', 'solid', 'true']);
  for (const [key, at] of [['ArrowDown', 'hide'], ['ArrowDown', 'manage'], ['ArrowDown', 'right'], ['End', 'manage'], ['Home', 'right'], ['ArrowUp', 'manage']]) {
    await page.keyboard.press(key);
    assert.equal(await active(page), at, key);
  }
  await page.keyboard.press('Escape');
  assert.deepEqual([await menu(page).count(), await active(page), await page.getAttribute('#menu-cot', 'aria-expanded')], [0, 'menu-cot', 'false']);
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  assert.deepEqual([await menu(page).count(), await result(page), await active(page)], [0, 'Đã dời sang phải', 'menu-cot']);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  assert.deepEqual([await menu(page).count(), await active(page)], [0, 'menu-them']);
  await page.focus('#menu-cot');
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await page.keyboard.press('Space');
  // Đổi #… về tới page.url() sau phím một nhịp: đọc ngay thì máy chậm còn thấy địa chỉ cũ.
  await page.waitForURL(url => url.hash === '#h-menu');
});

test('mục mở hộp hỏi: menu đóng trước, Thôi thì về nút đã mở menu và chưa làm gì', async t => {
  const page = await openPage(t);
  await page.click('#menu-cot');
  await item(page, 'hide').click();
  assert.deepEqual([await menu(page).count(), await page.innerText('.cn-dialog h2')], [0, 'Ẩn cột mẫu ở mọi sổ?']);
  await page.keyboard.press('Enter');   // tiêu điểm ở Thôi
  assert.deepEqual([await page.locator('.cn-dialog').count(), await result(page), await active(page)], [0, '', 'menu-cot']);
});

// Nút ở bốn góc và sát đáy: menu không ra khỏi màn, cách mép ít nhất 8px, không đè lên nút.
for (const [width, height] of [[360, 640], [1280, 560]]) {
  test(`nút sát mép: menu nằm trọn trong màn, cách mép 8px, lật lên khi dưới không đủ chỗ (${width}×${height})`, async t => {
    const page = await openPage(t, width, height);
    for (const [css, align, side] of [['left:0;top:0', 'start', 'bottom'], ['right:0;top:0', 'start', 'bottom'], ['right:0;top:0', 'end', 'bottom'], ['left:0;top:0', 'end', 'bottom'],
      ['left:0;bottom:0', 'start', 'top'], ['right:0;bottom:0', 'end', 'top'], ['left:45%;bottom:40px', 'start', 'top']]) {
      await corner(page, { css, align });
      const at = await boxes(page), where = `${css} ${align} ${JSON.stringify(at)}`;
      assert.equal(at.side, side, where);
      assert.ok(at.menu.left >= 8 && at.menu.top >= 8 && at.menu.right <= at.width - 8 && at.menu.bottom <= at.height - 8, where);
      assert.ok(side === 'top' ? at.menu.bottom <= at.button.top : at.menu.top >= at.button.bottom, where);
      assert.equal(at.scrolls, false, where);
    }
    // Căn theo nút khi đủ chỗ: 'start' thẳng mép trái, 'end' thẳng mép phải.
    if (width > 1000) {
      for (const [align, edge] of [['start', 'left'], ['end', 'right']]) {
        await corner(page, { css: 'left:600px;top:100px', align });
        const at = await boxes(page);
        assert.ok(Math.abs(at.menu[edge] - at.button[edge]) < 1, `${align}: ${JSON.stringify(at)}`);
      }
    }
  });
}

test('menu dài hơn chỗ trống: cuộn trong menu, đi phím tới mục cuối thì mục đó hiện đủ, trang phía sau không cuộn', async t => {
  const page = await openPage(t);
  await corner(page, { css: 'left:300px;top:200px', count: 30 });
  const at = await boxes(page);
  assert.equal(at.scrolls, true);
  assert.ok(at.menu.top >= at.button.bottom && at.menu.bottom <= at.height - 8, JSON.stringify(at));
  await page.keyboard.press('End');
  assert.equal(await active(page), 'm30');
  assert.ok(await page.evaluate(() => { const row = document.activeElement.getBoundingClientRect(), box = document.querySelector('.cn-menu').getBoundingClientRect();
    return row.top >= box.top - 0.5 && row.bottom <= box.bottom + 0.5; }), 'mục cuối hiện trọn trong menu');
  assert.deepEqual([await menu(page).count(), await page.evaluate(() => scrollY)], [1, 0]);
});

test('cuộn trang: menu đi theo nút; nút ra khỏi màn, đổi cỡ màn hay nút mất thì đóng', async t => {
  const page = await openPage(t);
  await page.evaluate(() => document.getElementById('menu-cot').scrollIntoView({ block: 'center' }));
  await page.click('#menu-cot');
  const gap = () => page.evaluate(() => Math.round(document.querySelector('.cn-menu').getBoundingClientRect().top - document.getElementById('menu-cot').getBoundingClientRect().bottom));
  const before = await page.evaluate(() => document.getElementById('menu-cot').getBoundingClientRect().top);
  assert.equal(await gap(), 4);
  await page.evaluate(() => scrollBy(0, 60));
  await page.waitForFunction(top => document.getElementById('menu-cot').getBoundingClientRect().top < top - 50
    && Math.round(document.querySelector('.cn-menu').getBoundingClientRect().top - document.getElementById('menu-cot').getBoundingClientRect().bottom) === 4, before);
  await page.evaluate(() => scrollBy(0, 2000));
  await menu(page).waitFor({ state: 'detached' });

  await page.evaluate(() => document.getElementById('menu-cot').scrollIntoView({ block: 'center' }));
  await page.click('#menu-cot');
  await page.setViewportSize({ width: 1100, height: 560 });
  await menu(page).waitFor({ state: 'detached' });

  await corner(page, { css: 'left:300px;top:200px' });
  assert.equal(await page.evaluate(() => { document.getElementById('thu').remove(); CongNoMenu.place(); return document.querySelectorAll('.cn-menu').length; }), 0);
});

test('mỗi lúc một menu: mở menu khác thì menu cũ đóng; bấm lại nút thì đóng; bấm ra ngoài thì đóng, tiêu điểm ở chỗ vừa bấm', async t => {
  const page = await openPage(t);
  await page.click('#menu-cot');
  await page.click('#menu-dong');
  assert.deepEqual([await menu(page).count(), await menu(page).getAttribute('aria-label'), await page.getAttribute('#menu-cot', 'aria-expanded')],
    [1, 'Việc của dòng chuyến 03', 'false']);
  await page.click('#menu-dong');
  assert.deepEqual([await menu(page).count(), await page.getAttribute('#menu-dong', 'aria-expanded')], [0, 'false']);
  await page.click('#menu-dong');
  await page.click('#open-xem');
  assert.equal(await menu(page).count(), 0);
  assert.equal(await page.innerText('.cn-dialog h2'), 'Phiếu thu 14/12/2026', 'lần bấm ra ngoài vẫn làm việc của nút vừa bấm');
});
