// Trang mẫu thành phần (thanh-phan-mau.html, CHUAN-GIAO-DIEN-01) ở ba bề rộng của bộ điểm gãy: điện thoại 390, máy tính bảng
// 800, máy tính 1280. Kiểm đúng các quy ước đã chốt trong specs/chuan-hoa-giao-dien.md: trang không cuộn ngang, ô tiền thẳng
// mép phải và đúng chữ cho từng trạng thái, hai mẫu bảng hẹp, viên lọc, và nghĩa của Đóng / Thôi / Esc / bấm nền / nháp của
// ba loại hộp thoại. Trang mở thẳng từ ổ đĩa, không cần máy chủ. Mọi số và tên trong trang là bịa.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { launchShared, test } = require('./shared-browser.js');

const PAGE_URL = pathToFileURL(path.join(__dirname, 'thanh-phan-mau.html')).href;
const WIDTHS = [390, 800, 1280];

async function openPage(t, width, { wide = false } = {}) {
  const browser = await launchShared();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(PAGE_URL);
  // Phông của runner Linux (DejaVu Sans) rộng hơn Segoe UI khoảng 20%: giãn chữ để chỗ chật lộ ra ngay trên Windows.
  // Trên Linux phông đã rộng sẵn, giãn thêm thành rộng gấp đôi và đỏ giả.
  if (wide && process.platform === 'win32') await page.addStyleTag({ content: '*{letter-spacing:1.2px!important}' });
  return { page, errors };
}

// Phần tử nào thò ra ngoài màn hình; phần nằm trong khung đang cuộn (overflow-x khác visible) được khung cắt nên không tính.
const stickingOut = page => page.evaluate(() => {
  const clipped = element => {
    for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
      if (getComputedStyle(node).overflowX !== 'visible') return true;
    }
    return false;
  };
  const bad = [];
  for (const element of document.body.querySelectorAll('*')) {
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height || element.closest('.cn-sr') || clipped(element)) continue;
    if (rect.left < -0.5 || rect.right > document.documentElement.clientWidth + 0.5) bad.push(`${element.tagName}.${element.className} ${Math.round(rect.left)}–${Math.round(rect.right)}`);
  }
  return { bad, page: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});

// Mép phải của chữ trong từng ô tiền đang hiện, gom theo cột (bảng) hoặc một nhóm (danh sách khối).
const moneyEdges = (page, tableId) => page.evaluate(id => {
  const textRight = cell => {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    let last = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.textContent.trim() && !node.parentElement.closest('.cn-sr')) last = node;
    const range = document.createRange();
    range.selectNodeContents(last);
    return range.getBoundingClientRect().right;
  };
  const table = document.getElementById(id);
  const stacked = getComputedStyle(table).display === 'block';
  const groups = {};
  for (const row of table.rows) {
    [...row.cells].forEach((cell, index) => {
      if (!cell.classList.contains('cn-money') || !cell.getClientRects().length || (stacked && row.parentElement.tagName === 'THEAD')) return;
      (groups[stacked ? 'khoi' : index] ??= []).push(Math.round(textRight(cell) * 10) / 10);
    });
  }
  return groups;
}, tableId);

function assertOneEdge(groups, what) {
  assert.ok(Object.keys(groups).length, `${what}: không thấy ô tiền nào`);
  for (const [column, edges] of Object.entries(groups)) {
    assert.ok(Math.max(...edges) - Math.min(...edges) <= 0.5, `${what}, cột ${column}: mép phải lệch ${JSON.stringify(edges)}`);
  }
}

for (const width of WIDTHS) {
  test(`${width}px: trang không cuộn ngang, không phần tử nào thò ra ngoài, không lỗi script`, async t => {
    const { page, errors } = await openPage(t, width);
    const { bad, page: overflow } = await stickingOut(page);
    assert.equal(overflow, 0, 'trang cuộn ngang');
    assert.deepEqual(bad, []);
    // Thanh cuộn ngang chỉ có trong khung bảng, và mỗi bảng nhiều nhất một thanh.
    const scrollers = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(node => node.scrollWidth > node.clientWidth + 1
      && ['auto', 'scroll'].includes(getComputedStyle(node).overflowX)).map(node => node.id || node.className));
    assert.ok(scrollers.every(id => id.endsWith('-wrap')), `thanh cuộn ngang ngoài khung bảng: ${scrollers}`);
    assert.deepEqual(errors, []);
  });

  test(`${width}px: ô tiền cùng cột thẳng một mép phải`, async t => {
    const { page } = await openPage(t, width);
    for (const id of ['tien', 'thang', 'khach', 'phieu']) assertOneEdge(await moneyEdges(page, id), `bảng #${id}`);
    // Cặp nhãn – số ngoài bảng: số bám mép phải của khung.
    const pairs = await page.evaluate(() => [...document.querySelectorAll('#pairs .cn-pair')].map(pair => {
      const money = pair.querySelector('.cn-money').getBoundingClientRect(), box = pair.getBoundingClientRect();
      return Math.abs(money.right - box.right);
    }));
    assert.ok(pairs.length === 4 && pairs.every(gap => gap <= 0.5), `cặp nhãn – số lệch mép phải: ${pairs}`);
  });

  test(`${width}px: phông rộng như máy CI vẫn không tràn và số vẫn thẳng mép`, async t => {
    const { page } = await openPage(t, width, { wide: true });
    const { bad, page: overflow } = await stickingOut(page);
    assert.equal(overflow, 0, 'trang cuộn ngang');
    assert.deepEqual(bad, []);
    for (const id of ['tien', 'thang', 'khach', 'phieu']) assertOneEdge(await moneyEdges(page, id), `bảng #${id}`);
    await page.click('#open-nhap');
    const box = await page.evaluate(() => {
      const rect = document.querySelector('.cn-dialog').getBoundingClientRect();
      const inside = [...document.querySelectorAll('.cn-dialog *')].every(node => !node.getClientRects().length || node.closest('.cn-sr')
        || (node.getBoundingClientRect().left >= rect.left - 0.5 && node.getBoundingClientRect().right <= rect.right + 0.5));
      return { left: rect.left, right: rect.right, bottom: rect.bottom, inside, view: document.documentElement.clientWidth };
    });
    assert.ok(box.left >= 0 && box.right <= box.view && box.bottom <= 900, `hộp thoại ra ngoài màn hình: ${JSON.stringify(box)}`);
    assert.ok(box.inside, 'có phần tử thò ra ngoài hộp thoại');
  });
}

test('ô tiền: mỗi trạng thái một kiểu chữ, ô trống không phải số 0, khoản chưa tính nhạt và không có dấu cộng', async t => {
  const { page } = await openPage(t, 1280);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#tien tbody tr')].map(row => {
    const [label, inTable, alone] = row.cells;
    const style = getComputedStyle(inTable);
    const shown = cell => { const copy = cell.cloneNode(true); for (const node of copy.querySelectorAll('.cn-sr')) node.remove(); return copy.textContent; };
    return { label: label.textContent, inTable: shown(inTable), alone: shown(alone), cls: inTable.className, color: style.color, weight: style.fontWeight, align: style.textAlign, spoken: inTable.textContent };
  }));
  assert.deepEqual(rows.map(row => [row.label, row.inTable, row.alone]), [
    ['Có số', '48.500.000', '48.500.000 đ'],
    ['Số 0', '0', '0 đ'],
    ['Số âm', '−1.250.000', '−1.250.000 đ'],
    ['Chưa có số', '—', '—'],
    ['Chưa tính', '315.000', '315.000 đ'],
    ['Cộng thêm', '+600.000', '+600.000 đ'],
    ['Lệch', '−80.000', '−80.000 đ'],
  ]);
  const by = Object.fromEntries(rows.map(row => [row.label, row]));
  const faint = by['Chưa có số'].color;
  assert.notEqual(faint, by['Có số'].color, 'ô trống phải nhạt hơn số thật');
  assert.deepEqual([by['Số 0'].color, by['Chưa tính'].color], [faint, faint]);
  assert.equal(by['Số âm'].color, by['Có số'].color, 'số âm không đổi màu');
  assert.ok(rows.every(row => row.weight === '400' && row.align === 'right'), 'ô tiền trong thân bảng: chữ 400, căn phải');
  assert.deepEqual([by['Chưa có số'].cls, by['Số 0'].cls, by['Chưa tính'].cls, by['Số âm'].cls], ['cn-money is-blank', 'cn-money is-zero', 'cn-money is-pending', 'cn-money is-negative']);
  // Màu nhạt không đọc lên được: trình đọc màn hình nghe chữ thay.
  assert.equal(by['Chưa có số'].spoken, 'chưa có số—');
  assert.equal(by['Chưa tính'].spoken, 'chưa tính 315.000');
  assert.equal(await page.textContent('#hero'), '912.400.000 đ');
});

test('độ đậm chữ: ô bảng 400, đầu cột và cột kết quả 600, dòng cộng 700, chỉ một số 800 trên màn', async t => {
  const { page } = await openPage(t, 1280);
  const weights = await page.evaluate(() => {
    const weight = selector => getComputedStyle(document.querySelector(selector)).fontWeight;
    const heavy = [...document.querySelectorAll('main *')].filter(node => getComputedStyle(node).fontWeight === '800' && !node.closest('.tpm-weights')).map(node => node.id);
    return { cell: weight('#khach tbody td:nth-child(2)'), name: weight('#khach tbody td:first-child'), head: weight('#khach thead th'), key: weight('#khach tbody td.is-key'),
      total: weight('#khach tfoot td'), totalKey: weight('#khach tfoot td.is-key'), blankKey: weight('#khach tbody td.is-key.is-blank'), heavy };
  });
  assert.deepEqual(weights, { cell: '400', name: '400', head: '600', key: '600', total: '700', totalKey: '700', blankKey: '400', heavy: ['hero'] });
});

for (const width of WIDTHS) {
  test(`${width}px: bảng mẫu 1 cuộn trong khung, cột đầu ghim, cột Cộng ghim khi rộng hơn 760px, cuộn được bằng bàn phím`, async t => {
    const { page } = await openPage(t, width);
    const before = await page.evaluate(() => {
      const wrap = document.getElementById('thang-wrap');
      const total = wrap.querySelector('tbody .cn-pin-end').getBoundingClientRect(), month = wrap.querySelector('tbody td').getBoundingClientRect();
      return { totalShown: total.right <= wrap.getBoundingClientRect().right + 0.5, monthShown: month.left >= wrap.querySelector('tbody .cn-pin').getBoundingClientRect().right - 0.5 && month.right <= total.left + 0.5,
        wide: wrap.scrollWidth > wrap.clientWidth, tab: wrap.tabIndex, role: wrap.getAttribute('role'), label: wrap.getAttribute('aria-label'), scrolled: wrap.hasAttribute('data-scrolled') };
    });
    assert.deepEqual(before, { totalShown: width > 760, monthShown: true, wide: true, tab: 0, role: 'region', label: 'Còn nợ theo tháng, cuộn ngang để xem đủ 12 tháng', scrolled: false });
    await page.focus('#thang-wrap');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.getElementById('thang-wrap').hasAttribute('data-scrolled'));
    const after = await page.evaluate(() => {
      const wrap = document.getElementById('thang-wrap'), box = wrap.getBoundingClientRect();
      wrap.scrollLeft = wrap.scrollWidth;
      const pins = [...wrap.querySelectorAll('.cn-pin')].map(cell => Math.round(cell.getBoundingClientRect().left - box.left - wrap.clientLeft));
      const last = wrap.querySelector('tbody tr td:last-child').getBoundingClientRect();
      return { left: wrap.scrollLeft, pins: [...new Set(pins)], lastVisible: last.right <= box.right + 0.5, page: window.scrollX };
    });
    assert.ok(after.left > 0, 'khung không cuộn');
    assert.deepEqual(after.pins, [0], 'cột Khách phải đứng yên ở mép trái khung');
    assert.ok(after.lastVisible, 'cuộn hết phải thấy cột Cộng');
    assert.equal(after.page, 0, 'trang không được cuộn ngang theo');
  });
}

// ---- Đầu cột ghim khi cuộn dọc (bảng 3, 26 dòng). Hai trạng thái của mẫu 1 và danh sách của mẫu 2. ----
// Cuộn trang cho mép trên bảng vượt quá mép trên khung nhìn `past` px rồi đọc vị trí đầu cột và dòng cộng so với khung nhìn.
const pinnedToPage = (page, past) => page.evaluate(async offset => {
  const table = document.getElementById('phieu'), box = table.getBoundingClientRect();
  window.scrollTo(0, box.top + scrollY + offset);
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const head = table.tHead.getBoundingClientRect(), first = table.tHead.rows[0].cells[0].getBoundingClientRect();
  return { tops: [...new Set([...table.tHead.rows[0].cells].filter(cell => cell.getClientRects().length).map(cell => Math.round(cell.getBoundingClientRect().top)))],
    headTop: Math.round(head.top), onTop: Boolean(document.elementFromPoint(first.left + 8, first.top + first.height / 2)?.closest('thead')),
    footGap: Math.round(innerHeight - table.tFoot.rows[0].cells[0].getBoundingClientRect().bottom), tableTop: Math.round(table.getBoundingClientRect().top) };
}, past);
// Trang đã cuộn quá mép trên bảng thật chưa (vị trí cuộn làm tròn theo điểm ảnh nên cho lệch 1px): không ghim thì đầu cột đã khuất.
const scrolledPast = (view, past) => Math.abs(view.tableTop + past) <= 1;

test('1280px: bảng dài vừa khung thì trang cuộn dọc, đầu cột ghim ở mép trên khung nhìn (lùi theo --cn-top), dòng cộng ghim mép dưới', async t => {
  const { page, errors } = await openPage(t, 1280);
  const state = await page.evaluate(() => {
    const wrap = document.getElementById('phieu-wrap'), style = getComputedStyle(wrap);
    return { fit: wrap.hasAttribute('data-fit'), overflow: `${style.overflowX}/${style.overflowY}`, maxHeight: style.maxHeight, focusable: wrap.hasAttribute('tabindex'),
      tallerThanView: wrap.offsetHeight > innerHeight, card: getComputedStyle(wrap.closest('.card')).overflowY };
  });
  assert.deepEqual(state, { fit: true, overflow: 'visible/visible', maxHeight: 'none', focusable: false, tallerThanView: true, card: 'clip' });
  // Bảng cao hơn khung nhìn: vừa cuộn qua mép trên bảng thì đầu cột bám mép trên, dòng cộng bám mép dưới khung nhìn
  // (lùi xuống 1px để che khe làm tròn điểm ảnh, xem cong-no-thanh-phan.css).
  const top = await pinnedToPage(page, 40);
  assert.deepEqual([top.tops, top.onTop, top.footGap, scrolledPast(top, 40)], [[0], true, -1, true], JSON.stringify(top));
  const deep = await pinnedToPage(page, 90);
  assert.deepEqual([deep.tops, deep.onTop, scrolledPast(deep, 90)], [[0], true, true], JSON.stringify(deep));
  // Màn có thanh ghim phía trên (thanh tên sổ, dải lọc) khai chiều cao của nó ở --cn-top.
  await page.evaluate(() => document.documentElement.style.setProperty('--cn-top', '48px'));
  const lower = await pinnedToPage(page, 90);
  assert.deepEqual([lower.tops, lower.onTop], [[48], true], JSON.stringify(lower));
  assert.deepEqual(errors, []);
});

test('800px: bảng dài rộng hơn khung thì khung cuộn cả hai chiều, nằm gọn trong khung nhìn, đầu cột và dòng cộng ghim trong khung', async t => {
  const { page, errors } = await openPage(t, 800);
  const read = () => page.evaluate(async () => {
    const wrap = document.getElementById('phieu-wrap'), table = wrap.querySelector('table'), style = getComputedStyle(wrap);
    wrap.scrollIntoView({ block: 'start' });
    wrap.scrollTop = 100;
    wrap.scrollLeft = 60;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const box = wrap.getBoundingClientRect(), cells = [...table.tHead.rows[0].cells], first = cells[0].getBoundingClientRect();
    return { fit: wrap.hasAttribute('data-fit'), overflow: `${style.overflowX}/${style.overflowY}`, tab: wrap.tabIndex, role: wrap.getAttribute('role'),
      scrollsBoth: wrap.scrollHeight > wrap.clientHeight + 1 && wrap.scrollWidth > wrap.clientWidth + 1, spare: Math.round(innerHeight - box.height),
      inView: box.top >= -0.5 && box.bottom <= innerHeight + 0.5, tops: [...new Set(cells.map(cell => Math.round(cell.getBoundingClientRect().top - box.top)))],
      corner: Math.round(first.left - box.left), onTop: Boolean(document.elementFromPoint(first.left + 8, first.top + first.height / 2)?.closest('thead')),
      footGap: Math.round(box.top + wrap.clientTop + wrap.clientHeight - table.tFoot.rows[0].cells[0].getBoundingClientRect().bottom), at: [wrap.scrollTop, wrap.scrollLeft], pageX: scrollX };
  });
  const view = await read();
  assert.deepEqual(view, { fit: false, overflow: 'auto/auto', tab: 0, role: 'region', scrollsBoth: true, spare: 16, inView: true, tops: [0], corner: 0, onTop: true, footGap: -1,
    at: [100, 60], pageX: 0 });
  // Cuộn dọc bằng bàn phím khi khung đang giữ tiêu điểm.
  await page.focus('#phieu-wrap');
  await page.keyboard.press('PageDown');
  await page.waitForFunction(() => document.getElementById('phieu-wrap').scrollTop > 100);
  // Thanh ghim phía trên của màn ăn bớt chiều cao khung, để cả khung vẫn nằm trong phần còn lại của khung nhìn.
  await page.evaluate(() => document.documentElement.style.setProperty('--cn-top', '48px'));
  assert.equal((await read()).spare, 64);
  assert.deepEqual(errors, []);
});

test('390px: bảng dài mẫu 2 là danh sách không có khung cuộn, dòng đầu ghim theo trang', async t => {
  const { page, errors } = await openPage(t, 390);
  const state = await page.evaluate(() => {
    const wrap = document.getElementById('phieu-wrap'), style = getComputedStyle(wrap);
    return { overflow: `${style.overflowX}/${style.overflowY}`, maxHeight: style.maxHeight, scrolls: wrap.scrollHeight > wrap.clientHeight + 1 || wrap.scrollWidth > wrap.clientWidth + 1 };
  });
  assert.deepEqual(state, { overflow: 'visible/visible', maxHeight: 'none', scrolls: false });
  const top = await pinnedToPage(page, 400);
  assert.deepEqual([top.headTop, top.onTop, scrolledPast(top, 400)], [0, true, true], JSON.stringify(top));
  await page.evaluate(() => document.documentElement.style.setProperty('--cn-top', '48px'));
  assert.equal((await pinnedToPage(page, 400)).headTop, 48);
  assert.deepEqual(errors, []);
});

test('đổi bề rộng cửa sổ thì khung bảng tự đổi giữa hai trạng thái, không cần vẽ lại bảng', async t => {
  const { page, errors } = await openPage(t, 1280);
  const fit = () => page.evaluate(() => document.getElementById('phieu-wrap').hasAttribute('data-fit'));
  assert.equal(await fit(), true);
  await page.setViewportSize({ width: 800, height: 900 });
  await page.waitForFunction(() => !document.getElementById('phieu-wrap').hasAttribute('data-fit'));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForFunction(() => document.getElementById('phieu-wrap').hasAttribute('data-fit'));
  assert.deepEqual(errors, [], 'ResizeObserver không được báo lặp');
});

test('bảng mẫu 2 ở 390px: mỗi dòng một khối, tên trái, Còn nợ phải, số còn lại có nhãn, ô trống ẩn', async t => {
  const { page } = await openPage(t, 390);
  const view = await page.evaluate(() => {
    const table = document.getElementById('khach'), wrap = document.getElementById('khach-wrap');
    const rows = [...table.tBodies[0].rows].map(row => {
      const [name, charges, paid, left, status] = row.cells;
      const top = cell => Math.round(cell.getBoundingClientRect().top);
      return { display: getComputedStyle(row).display, sameLine: top(name) === top(left), keyRight: Math.round(row.getBoundingClientRect().right - left.getBoundingClientRect().right),
        nameInside: name.getBoundingClientRect().right <= left.getBoundingClientRect().left + 0.5, below: top(paid) > top(name),
        labels: [charges, paid, status].map(cell => (cell.getClientRects().length ? getComputedStyle(cell, '::before').content : null)), key: left.lastChild.textContent };
    });
    return { rows, heads: [...table.tHead.rows[0].cells].filter(cell => cell.getClientRects().length).map(cell => cell.textContent),
      scroll: wrap.scrollWidth > wrap.clientWidth, foot: [...table.tFoot.rows[0].cells].filter(cell => cell.getClientRects().length).map(cell => cell.textContent),
      footLabels: [...table.tFoot.rows[0].cells].slice(1, 3).map(cell => getComputedStyle(cell, '::before').content), role: table.getAttribute('role') };
  });
  assert.deepEqual(view.heads, ['Khách', 'Còn nợ (đ)']);
  assert.equal(view.scroll, false, 'danh sách khối không có thanh cuộn ngang');
  assert.equal(view.role, 'table', 'bảng đổi display vẫn phải là bảng với trình đọc màn hình');
  assert.equal(view.rows.length, 5);
  for (const row of view.rows) {
    assert.equal(row.display, 'grid');
    assert.ok(row.sameLine && row.nameInside, 'tên và Còn nợ cùng dòng đầu, không đè nhau');
    assert.equal(row.keyRight, 12, 'Còn nợ bám mép phải của khối');
    assert.ok(row.below);
  }
  assert.deepEqual(view.rows[0].labels, ['"Phát sinh (đ)"', '"Đã thu (đ)"', '"Trạng thái"']);
  assert.deepEqual(view.rows[1].labels, ['"Phát sinh (đ)"', '"Đã thu (đ)"', null], 'khách không có nhãn trạng thái: ô rỗng ẩn');
  assert.deepEqual(view.rows[2].labels, [null, '"Đã thu (đ)"', '"Trạng thái"'], 'Phát sinh chưa có số: ẩn dòng, không ghi 0');
  assert.equal(view.rows[2].key, '—');
  assert.deepEqual(view.foot, ['5 khách', '411.200.000', '276.050.000', '135.150.000']);
  assert.deepEqual(view.footLabels, ['"Phát sinh (đ)"', '"Đã thu (đ)"']);
});

test('bảng mẫu 2 ở 800px và 1280px vẫn là bảng đủ năm cột', async t => {
  for (const width of [800, 1280]) {
    const { page } = await openPage(t, width);
    const view = await page.evaluate(() => {
      const table = document.getElementById('khach'), row = table.tBodies[0].rows[0];
      return { display: getComputedStyle(row).display, tops: new Set([...row.cells].map(cell => Math.round(cell.getBoundingClientRect().top))).size,
        heads: [...table.tHead.rows[0].cells].filter(cell => cell.getClientRects().length).length, before: getComputedStyle(row.cells[1], '::before').content };
    });
    assert.deepEqual(view, { display: 'table-row', tops: 1, heads: 5, before: 'none' }, `${width}px`);
  }
});

test('viên lọc: bấm là lọc, viên đang lọc có ✕, bỏ lọc trả tiêu điểm về viên lọc; chỗ bấm đủ lớn', async t => {
  for (const width of [390, 1280]) {
    const { page } = await openPage(t, width);
    const min = width <= 760 ? 44 : 40;
    await page.click('#chips [data-group="qua-han"]');
    assert.equal(await page.getAttribute('#chips [data-group="qua-han"]', 'aria-pressed'), 'true');
    assert.equal(await page.getAttribute('#chips [data-group=""]', 'aria-pressed'), 'false');
    assert.equal(await page.locator('#khach tbody tr').count(), 2);
    assert.equal((await page.innerText('#khach tfoot td:first-child')).trim(), '2 khách');
    assert.equal(await page.textContent('#applied .cn-chip.is-applied'), 'Quá hạn✕');
    const sizes = await page.evaluate(() => ['#chips .cn-chip', '#applied .cn-chip-x', '#open-nhap'].map(selector => {
      const rect = document.querySelector(selector).getBoundingClientRect();
      return [Math.round(rect.width), Math.round(rect.height)];
    }));
    assert.ok(sizes.every(([w, h]) => w >= min && h >= min), `${width}px: chỗ bấm nhỏ hơn ${min}px: ${JSON.stringify(sizes)}`);
    await page.click('#applied [aria-label="Bỏ lọc Quá hạn"]');
    assert.equal(await page.locator('#khach tbody tr').count(), 5);
    assert.equal(await page.innerText('#applied'), 'Chưa lọc');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.group), 'qua-han');
  }
});

const dialogCount = page => page.locator('.cn-dialog').count();
const activeId = page => page.evaluate(() => document.activeElement?.id ?? '');
const behind = page => page.evaluate(() => ({ inert: document.querySelector('main').inert, locked: document.documentElement.classList.contains('cn-dialog-open') }));

test('hộp xem: Đóng, Esc và bấm nền đều đóng; trang phía sau bị chặn; tiêu điểm về nút đã mở', async t => {
  const { page } = await openPage(t, 800);
  for (const close of [() => page.keyboard.press('Escape'), () => page.mouse.click(6, 6), () => page.click('.cn-dialog-close')]) {
    await page.click('#open-xem');
    const open = await page.evaluate(() => {
      const dialog = document.querySelector('.cn-dialog');
      return { kind: dialog.dataset.kind, modal: dialog.getAttribute('aria-modal'), named: document.getElementById(dialog.getAttribute('aria-labelledby'))?.textContent,
        focusInside: dialog.contains(document.activeElement), buttons: [...dialog.querySelectorAll('button')].map(button => button.textContent) };
    });
    assert.deepEqual(open, { kind: 'xem', modal: 'true', named: 'Phiếu thu 14/12/2026', focusInside: true, buttons: ['Đóng', 'Xóa nháp'] });
    assert.equal(await page.isVisible('.cn-draft'), false);
    assert.deepEqual(await behind(page), { inert: true, locked: true });
    await close();
    assert.equal(await dialogCount(page), 0);
    assert.deepEqual(await behind(page), { inert: false, locked: false });
    assert.equal(await activeId(page), 'open-xem');
  }
  // Bấm trong hộp rồi kéo ra nền mới thả (bôi chữ) không tính là bấm nền.
  await page.click('#open-xem');
  const box = await page.locator('.cn-dialog-body').boundingBox();
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(6, 6);
  await page.mouse.up();
  assert.equal(await dialogCount(page), 1);
});

test('hộp nhập: Đóng và Esc giữ nháp và báo "Nháp chưa ghi", bấm nền không đóng, Xóa nháp và ghi xong thì hết nháp', async t => {
  const { page } = await openPage(t, 390);
  const values = () => page.evaluate(() => [...document.querySelectorAll('.cn-dialog [name]')].map(field => field.value));
  // Mở rồi đóng mà chưa gõ gì: không có nháp.
  await page.click('#open-nhap');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('name')), 'ngay', 'hộp nhập mở ra là gõ được ngay vào ô đầu');
  await page.click('.cn-dialog-close');
  await page.click('#open-nhap');
  assert.equal(await page.isVisible('.cn-draft'), false);

  await page.fill('.cn-dialog [name="ngay"]', '15/12/2026');
  await page.fill('.cn-dialog [name="so_tien"]', '12.500.000');
  await page.mouse.click(4, 4);
  assert.equal(await dialogCount(page), 1, 'bấm trượt ra nền không được làm mất chữ đang gõ');
  await page.click('.cn-dialog-close');
  assert.equal(await dialogCount(page), 0);
  assert.equal(await activeId(page), 'open-nhap');

  await page.click('#open-nhap');
  assert.deepEqual(await values(), ['15/12/2026', '12.500.000', '']);
  assert.equal(await page.textContent('.cn-draft'), 'Nháp chưa ghiXóa nháp');
  await page.fill('.cn-dialog [name="ghi_chu"]', 'chuyển khoản');
  await page.keyboard.press('Escape');
  assert.equal(await dialogCount(page), 0);

  await page.click('#open-nhap');
  assert.deepEqual(await values(), ['15/12/2026', '12.500.000', 'chuyển khoản']);
  await page.click('.cn-draft button');
  assert.deepEqual(await values(), ['', '', '']);
  assert.equal(await page.isVisible('.cn-draft'), false);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('name')), 'ngay');
  await page.keyboard.press('Escape');
  await page.click('#open-nhap');
  assert.equal(await page.isVisible('.cn-draft'), false, 'đã xóa nháp thì mở lại không còn nháp');

  // Ghi thiếu: lỗi nằm ngay dưới ô, hộp không đóng. Ghi đủ: hộp đóng, hết nháp.
  await page.fill('.cn-dialog [name="so_tien"]', '12.500.000');
  await page.click('.cn-dialog-foot .is-primary');
  assert.equal(await dialogCount(page), 1);
  assert.equal(await page.innerText('#e-ngay'), 'Nhập ngày thu');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('name')), 'ngay');
  await page.fill('.cn-dialog [name="ngay"]', '15/12/2026');
  await page.keyboard.press('Enter');   // Enter trong ô nhập là bấm nút chính
  assert.equal(await dialogCount(page), 0);
  assert.equal(await page.innerText('#result'), 'Đã ghi phiếu 15/12/2026 · 12.500.000 đ');
  await page.click('#open-nhap');
  assert.deepEqual(await values(), ['', '', '']);
  assert.equal(await page.isVisible('.cn-draft'), false);
});

test('hộp nhập thiếu draftKey thì ném lỗi ngay khi mở, không để lại hộp hay khóa trang; hộp xem và hộp hỏi không cần', async t => {
  const { page } = await openPage(t, 1280);
  const out = await page.evaluate(() => {
    const tryOpen = options => { try { CongNoModal.open(options).close(); return 'mở được'; } catch (error) { return error.message; } };
    const body = '<input class="cn-input" name="so_tien">';
    return { thieu: tryOpen({ kind: 'nhap', title: 'Thiếu khóa', body }), rong: tryOpen({ kind: 'nhap', title: 'Khóa rỗng', draftKey: '', body }),
      du: tryOpen({ kind: 'nhap', title: 'Đủ khóa', draftKey: 'thu:du-khoa', body }), xem: tryOpen({ kind: 'xem', title: 'Xem', body: '' }),
      hoi: tryOpen({ kind: 'hoi', title: 'Hỏi', body: '', actions: [{ label: 'Làm', run: box => box.close('xong') }] }) };
  });
  const error = 'Hộp nhập phải có draftKey để giữ nháp khi đóng.';
  assert.deepEqual(out, { thieu: error, rong: error, du: 'mở được', xem: 'mở được', hoi: 'mở được' });
  assert.equal(await dialogCount(page), 0);
  assert.deepEqual(await behind(page), { inert: false, locked: false });
});

test('hộp hỏi: không có Đóng, tiêu điểm ở Thôi, Enter và Esc là Thôi, bấm nền không đóng, nút làm việc đứng sau', async t => {
  const { page } = await openPage(t, 390);
  await page.click('#open-hoi');
  const open = await page.evaluate(() => ({ buttons: [...document.querySelectorAll('.cn-dialog button:not([hidden])')].filter(button => button.getClientRects().length).map(button => button.textContent),
    focus: document.activeElement?.textContent, danger: document.querySelector('.cn-dialog-foot .is-danger')?.textContent }));
  assert.deepEqual(open, { buttons: ['Thôi', 'Xóa dòng'], focus: 'Thôi', danger: 'Xóa dòng' });
  await page.mouse.click(4, 4);
  assert.equal(await dialogCount(page), 1);
  await page.keyboard.press('Enter');
  assert.equal(await dialogCount(page), 0);
  assert.equal(await page.innerText('#result'), 'Chưa xóa gì', 'Enter lỡ tay không được xóa');
  assert.equal(await activeId(page), 'open-hoi');

  await page.evaluate(() => { document.getElementById('result').textContent = ''; });
  await page.click('#open-hoi');
  await page.keyboard.press('Escape');
  assert.equal(await dialogCount(page), 0);
  assert.equal(await page.innerText('#result'), 'Chưa xóa gì');

  await page.click('#open-hoi');
  await page.click('.cn-dialog-foot .is-danger');
  assert.equal(await dialogCount(page), 0);
  assert.equal(await page.innerText('#result'), 'Đã xóa dòng chuyến 03');
});

test('hộp đang gửi lệnh không đóng được, lỗi hiện trong hộp; hộp chồng hộp thì Esc chỉ đóng hộp trên; Esc lùi một bước khi trang tự xử lý', async t => {
  const { page } = await openPage(t, 800);
  await page.evaluate(() => {
    globalThis.reasons = [];
    globalThis.box = CongNoModal.open({ kind: 'nhap', title: 'Đang gửi', draftKey: 'thu:dang-gui', body: '<label class="cn-field"><span>Ghi chú</span><input class="cn-input" name="ghi_chu"></label>',
      actions: [{ label: 'Ghi', primary: true, run() {} }], onClose: (reason, how) => globalThis.reasons.push(`${reason} ${how}`) });
    globalThis.box.busy(true);
    globalThis.box.error('Máy chủ chưa nhận. Bấm Ghi lại.');
  });
  await page.keyboard.press('Escape');
  assert.equal(await dialogCount(page), 1, 'đang gửi lệnh thì Esc không đóng hộp');
  assert.deepEqual(await page.evaluate(() => ({ closed: globalThis.box.close(), disabled: [...document.querySelectorAll('.cn-dialog-close,.cn-dialog-foot .cn-btn')].every(button => button.disabled),
    error: document.querySelector('.cn-dialog .cn-error[role="alert"]').textContent })), { closed: false, disabled: true, error: 'Máy chủ chưa nhận. Bấm Ghi lại.' });
  await page.keyboard.press('Enter');
  assert.equal(await dialogCount(page), 1, 'đang gửi lệnh thì Enter không gửi lần nữa');
  assert.equal(await page.evaluate(() => { globalThis.box.busy(false); return [...document.querySelectorAll('.cn-dialog-close,.cn-dialog-foot .cn-btn')].some(button => button.disabled); }), false);

  // Nút chính trang tự tắt (chưa đủ điều kiện ghi): Enter không ghi, hết bận cũng không tự bật nút lại.
  await page.evaluate(() => {
    globalThis.ran = 0;
    globalThis.box2 = CongNoModal.open({ kind: 'nhap', title: 'Chưa đủ', draftKey: 'thu:chua-du', body: '<input class="cn-input" name="so_tien">', actions: [{ label: 'Ghi', primary: true, run() { globalThis.ran += 1; } }] });
    globalThis.box2.el.querySelector('.cn-dialog-foot .is-primary').disabled = true;
    globalThis.box2.busy(true);
    globalThis.box2.busy(false);
  });
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => [globalThis.ran, globalThis.box2.el.querySelector('.cn-dialog-foot .is-primary').disabled]), [0, true]);
  await page.evaluate(() => { globalThis.box2.el.querySelector('.cn-dialog-foot .is-primary').disabled = false; });
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => { globalThis.box2.close(); return globalThis.ran; }), 1);

  // Hộp hỏi mở chồng lên hộp nhập: hộp dưới bị chặn, Esc chỉ đóng hộp trên.
  await page.evaluate(() => { CongNoModal.open({ kind: 'hoi', title: 'Bỏ dòng này?', actions: [{ label: 'Bỏ dòng', danger: true, run: box => box.close('xong') }] }); });
  assert.equal(await page.evaluate(() => document.querySelectorAll('.cn-dialog-layer')[0].inert), true);
  await page.keyboard.press('Escape');
  assert.equal(await dialogCount(page), 1);
  assert.equal(await page.evaluate(() => document.querySelector('.cn-dialog h2').textContent), 'Đang gửi');
  assert.equal(await page.evaluate(() => document.querySelectorAll('.cn-dialog-layer')[0].inert), false);
  assert.deepEqual(await behind(page), { inert: true, locked: true });
  await page.keyboard.press('Escape');
  assert.equal(await dialogCount(page), 0);
  assert.deepEqual(await page.evaluate(() => globalThis.reasons), ['dong esc'], 'onClose nhận lý do và cách đóng');
  assert.deepEqual(await behind(page), { inert: false, locked: false });

  // Hộp nhiều bước: Esc ở bước xem lại lùi về bước nhập, Esc lần nữa mới đóng.
  await page.evaluate(() => {
    globalThis.step = 2;
    CongNoModal.open({ kind: 'nhap', title: 'Hai bước', draftKey: 'thu:hai-buoc', body: '<input class="cn-input" name="so_tien">', onEscape: () => { if (globalThis.step === 2) { globalThis.step = 1; return true; } return false; } });
  });
  await page.keyboard.press('Escape');
  assert.deepEqual([await dialogCount(page), await page.evaluate(() => globalThis.step)], [1, 1]);
  await page.keyboard.press('Escape');
  assert.equal(await dialogCount(page), 0);
});
