/* Trình duyệt (Playwright) cho ghi chú của từng ô ở bảng chuyến Sổ khách (GHI-CHU-CHUYEN-01, specs/ghi-chu-chuyen.md): bấm chuột phải vào ô để thêm,
 * sửa, bỏ; đọc khi rê chuột; lọc; chữ đang gõ không mất; tiền không đổi. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, reload, posts, settled } = require('./so-khach-v7-browser-world');

const LAN = { text: 'Hẹn trả riêng chuyến này', by: 'Lan', at: '2026-09-19T03:00:00Z' };
// Chuyến 11 có ghi chú ở ô Đơn giá; cột Neo (loại 1) là cột phí riêng, có một khoản nên không tự ẩn.
const book = world => {
  world.feeColumns = [1];
  world.trips = [{ ...world.trips[0], cell_notes: { unit_price_vnd: LAN } }, { ...world.trips[0], id: 12, container: 'DEMU1234568', cell_notes: {} }];
  world.trips[1].fee_lines = [{ id: 601, fee_type_id: 1, amount_vnd: '200000', note: null }];
  world.legacy.forEach(row => { row.cell_notes = {}; });
};
const receipt = { id: 1, pid: 'PH-001', date: '2026-09-20', method: 'THU TIỀN', amount_vnd: '1000000', reference: null, voided_by_event: null, void_reason: null,
  allocations: [{ id: 1, month: '2026-09-01', kind: 'debt', amount_vnd: '1000000', superseded_by_event: null }] };
const heads = page => page.evaluate(() => [...document.querySelectorAll('.trip-card .ledger-head th')].map(th => th.textContent.trim()));
const cell = (page, row, index) => page.locator(`tr[data-row="${row}"]>td`).nth(index);
const cellOf = async (page, row, name) => {
  const index = (await heads(page)).indexOf(name);
  assert.ok(index > 0, `bảng không có cột ${name}`);
  return cell(page, row, index);
};
const box = page => page.locator('.note-box');
const input = page => box(page).locator('textarea');
const menu = page => page.locator('.cn-menu-item');
const noteOn = async (page, row, name, act = 'note') => {
  await (await cellOf(page, row, name)).click({ button: 'right' });
  await page.locator(`[data-act="${act}"]`).click();
};
const marked = page => page.evaluate(() => {
  const names = [...document.querySelectorAll('.trip-card .ledger-head th')].map(th => th.textContent.trim());
  return [...document.querySelectorAll('.has-note')].map(td => `${td.closest('tr').dataset.row} ${names[td.cellIndex]}`);
});
const shown = page => page.evaluate(() => [...document.querySelectorAll('.trip-list tr[data-row]')].filter(tr => tr.offsetHeight).map(tr => tr.dataset.row));
const money = page => page.evaluate(() => [...document.querySelectorAll('.trip-list td.num,.amount-total,.book-total,.month-stats b')].map(node => node.textContent.trim()));
const sent = world => posts(world).map(([path, body]) => [path, body.target, body.field, body.note]);
const nowAt = page => page.evaluate(() => { const td = document.activeElement.closest('td'); return td && [td.closest('tr').dataset.row, td.cellIndex]; });

test('Ghi chú: góc xanh ở đúng ô, rê chuột đọc được người ghi, ngày và nội dung; dòng vẫn 35px; bấm chuột trái vẫn là sửa ô', async () => withPage(async ({ page }) => {
  assert.deepEqual(await marked(page), ['trip-11 Đơn giá']);
  const price = await cellOf(page, 'trip-11', 'Đơn giá');
  await price.hover();
  assert.match(await page.locator('#tip').innerText(), /^Lan · 19\/09(\/2026)?\nHẹn trả riêng chuyến này$/);
  assert.equal(await price.innerText(), '50.000.000');
  assert.deepEqual(await page.evaluate(() => [...new Set([...document.querySelectorAll('.trip-list tr[data-row]')].map(tr => tr.offsetHeight))]), [35]);
  await price.click();
  assert.equal(await price.locator('input').count(), 1);
}, book));

test('Bấm chuột phải vào ô nào ghi chú được ô đó, kể cả ô máy tính; trừ cột STT; tiền không đổi', async () => withPage(async ({ page, world }) => {
  const names = await heads(page), before = await money(page), fields = [];
  for (let index = 1; index < names.length; index++) {
    await cell(page, 'trip-12', index).click({ button: 'right' });
    assert.deepEqual(await menu(page).allInnerTexts(), ['Thêm ghi chú'], names[index]);
    await menu(page).click();
    assert.equal(await input(page).getAttribute('aria-label').then(text => text.endsWith(', DEMU1234568')), true);
    await page.keyboard.type(`ở ${names[index]}`);
    await page.keyboard.press('Enter');
    await settled(page);
    assert.deepEqual(await nowAt(page), ['trip-12', index], `tiêu điểm về ô ${names[index]}`);
    fields.push(sent(world).at(-1)[2]);
  }
  assert.deepEqual(fields, ['container', 'carrier', 'shipper', 'event_date', 'route', 'unit_price_vnd', 'fee:1', 'other_fee_vnd', 'amount_vnd']);
  assert.deepEqual((await marked(page)).filter(text => text.startsWith('trip-12')), names.slice(1).map(name => `trip-12 ${name}`));
  // Rê chuột từng ô đọc đúng chữ của ô đó, không lẫn sang ô bên.
  for (let index = 1; index < names.length; index++) assert.ok((await cell(page, 'trip-12', index).getAttribute('data-tip')).split('\n')[1] === `ở ${names[index]}`);
  assert.deepEqual(await money(page), before);
  await cell(page, 'trip-12', 0).click({ button: 'right' });
  assert.equal(await menu(page).count(), 0);
}, book));

test('Ghi chú: Shift+Enter xuống dòng; ô đã có thì menu là Sửa và Xóa; các ghi chú khác của chuyến giữ nguyên', async () => withPage(async ({ page, world }) => {
  await noteOn(page, 'trip-11', 'Tuyến');
  await page.keyboard.type('Chờ hóa đơn');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('Hỏi lại hãng tàu');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world), [['/api/v7/trips/note', { trip_id: 11 }, 'route', 'Chờ hóa đơn\nHỏi lại hãng tàu']]);
  assert.deepEqual(await marked(page), ['trip-11 Tuyến', 'trip-11 Đơn giá']);

  await (await cellOf(page, 'trip-11', 'Tuyến')).click({ button: 'right' });
  assert.deepEqual(await menu(page).allInnerTexts(), ['Sửa ghi chú', 'Xóa ghi chú']);
  await menu(page).first().click();
  assert.equal(await input(page).inputValue(), 'Chờ hóa đơn\nHỏi lại hãng tàu');
  await box(page).locator('.note-clear').click();
  await settled(page);
  assert.deepEqual([await marked(page), sent(world).at(-1)[3]], [['trip-11 Đơn giá'], '']);

  await noteOn(page, 'trip-11', 'Đơn giá', 'note-clear');
  assert.equal(await box(page).count(), 0, 'Xóa ở menu thì không mở khung');
  await settled(page);
  assert.deepEqual([await marked(page), sent(world).at(-1).slice(2)], [[], ['unit_price_vnd', '']]);
}, book));

test('Ghi chú: dòng sổ gốc ghi được như chuyến web; phiếu thu và ô đang gõ vẫn ra menu của trình duyệt; ⋯ không có mục ghi chú', async () => withPage(async ({ page, world }) => {
  await noteOn(page, 'legacy-22', 'Thành tiền');
  await input(page).fill('Thiếu tờ khai');
  await box(page).locator('.note-save').click();
  await settled(page);
  assert.deepEqual(sent(world), [['/api/v7/trips/note', { legacy_row_id: 22 }, 'amount_vnd', 'Thiếu tờ khai']]);
  assert.deepEqual(await marked(page), ['legacy-22 Thành tiền', 'trip-11 Đơn giá']);

  await page.evaluate(() => { window.own = []; document.addEventListener('contextmenu', event => window.own.push(!event.defaultPrevented)); });
  await page.locator('.pay-row .pay-amount').first().click({ button: 'right' });
  const price = await cellOf(page, 'trip-12', 'Đơn giá');
  await price.click();
  await page.keyboard.type('5');
  await price.locator('input').click({ button: 'right' });
  assert.deepEqual([await page.evaluate(() => window.own), await menu(page).count()], [[true, true], 0]);
  await page.keyboard.press('Escape');
  await page.locator('.row-more[data-more="trip:11"]').click();
  assert.equal((await menu(page).allInnerTexts()).some(text => /ghi chú/i.test(text)), false);
}, world => { book(world); world.receipts = [receipt]; }));

test('Bấm chuột trái rồi chuột phải cùng ô (chưa gõ gì) vẫn ra menu ghi chú ở mọi ô sửa được, ô đang mở đóng lại, không ghi gì', async () => withPage(async ({ page, world }) => {
  const names = await heads(page), opened = [];
  for (const row of ['trip-12', 'legacy-22']) for (let index = 1; index < names.length; index++) {
    const at = cell(page, row, index), text = await at.innerText();
    // Bấm vào chữ của ô như người dùng: ô Tuyến có hai phần sửa được, ô Khác mở khung phụ phí nên không thử ở đây.
    if (names[index] === 'Khác') continue;
    await at.click({ position: { x: 14, y: 16 } });
    if (await at.locator('input').count()) opened.push(`${row} ${names[index]}`);
    await at.click({ button: 'right', position: { x: 14, y: 16 } });
    assert.deepEqual(await menu(page).allInnerTexts(), ['Thêm ghi chú'], `${row} ${names[index]}`);
    assert.equal(await page.locator('.trip-list input:not([type="checkbox"])').count(), 0, `${row} ${names[index]}: ô sửa đã đóng`);
    assert.equal(await at.innerText(), text, `${row} ${names[index]}: chữ trong ô như cũ`);
    await page.keyboard.press('Escape');
    assert.deepEqual(await nowAt(page), [row, index]);
  }
  for (const name of ['Số container', 'Ngày chuyến', 'Tuyến', 'Đơn giá', 'Neo']) assert.ok(opened.includes(`trip-12 ${name}`), `chuột trái mở ô ${name}`);
  assert.deepEqual(posts(world), []);
}, book));

test('Menu ghi chú đang mở mà bấm chuột trái vào chính ô đó thì menu đóng, ô mở để sửa; không còn hai menu chồng nhau', async () => withPage(async ({ page }) => {
  const price = await cellOf(page, 'trip-11', 'Đơn giá');
  await price.click({ button: 'right' });
  assert.equal(await menu(page).count(), 2);
  await price.click({ position: { x: 14, y: 16 } });
  assert.deepEqual([await menu(page).count(), await price.locator('input').count()], [0, 1]);
  await price.click({ button: 'right', position: { x: 14, y: 16 } });
  assert.deepEqual([await page.locator('.cn-menu').count(), await menu(page).allInnerTexts()], [1, ['Sửa ghi chú', 'Xóa ghi chú']]);
  await price.click({ button: 'right', position: { x: 14, y: 16 } });
  assert.equal(await page.locator('.cn-menu').count(), 1, 'chuột phải lần nữa vẫn là menu ghi chú');
}, book));

test('Ghi chú bằng bàn phím: Shift+F2 mở ở ô đang đứng, Enter lúc đang soạn dấu không ghi, Esc bỏ chữ vừa gõ và về đúng ô', async () => withPage(async ({ page, world }) => {
  const price = await cellOf(page, 'trip-11', 'Đơn giá'), at = ['trip-11', (await heads(page)).indexOf('Đơn giá')];
  await price.focus();
  await page.keyboard.press('Shift+F2');
  assert.equal(await input(page).inputValue(), LAN.text);
  await input(page).evaluate(area => area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));
  assert.equal(await box(page).count(), 1);
  await input(page).fill('chữ bỏ đi');
  await page.keyboard.press('Escape');
  assert.deepEqual([await box(page).count(), posts(world).length, await nowAt(page)], [0, 0, at]);
  // Ghi xong chữ rê chuột của ô đổi, tiêu điểm vẫn ở ô đó sau khi sổ vẽ lại.
  await page.keyboard.press('Shift+F2');
  await input(page).fill('Đã trả');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(await nowAt(page), at);
  // Esc ở menu chuột phải cũng về ô đó.
  await price.click({ button: 'right' });
  await page.keyboard.press('Escape');
  assert.deepEqual([await menu(page).count(), await nowAt(page)], [0, at]);
}, book));

test('Chữ ghi chú không mất: bấm ra ngoài hay bấm phải sang ô khác là ghi; sổ vẽ lại thì khung còn; bị từ chối thì mở lại đúng chữ', async () => withPage(async ({ page, world }) => {
  await noteOn(page, 'trip-12', 'Hãng tàu');
  await input(page).fill('Bấm ra ngoài');
  await page.evaluate(() => dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers: null } })));
  await page.waitForTimeout(600);
  assert.equal(await input(page).inputValue(), 'Bấm ra ngoài');
  await page.locator('.trip-count').click();
  await settled(page);
  assert.deepEqual([await box(page).count(), sent(world).at(-1).slice(2)], [0, ['carrier', 'Bấm ra ngoài']]);

  await noteOn(page, 'trip-12', 'Neo');
  await input(page).fill('Đang gõ dở');
  await noteOn(page, 'trip-12', 'Khác');
  assert.equal(await input(page).inputValue(), '');
  await page.keyboard.press('Escape');
  await settled(page);
  assert.deepEqual(sent(world).at(-1).slice(2), ['fee:1', 'Đang gõ dở']);

  world.failNext = { error: 'STALE_LEDGER', message: 'Sổ vừa thay đổi.' };
  await noteOn(page, 'trip-12', 'Đơn giá');
  await input(page).fill('Câu dài gõ mất công');
  await page.keyboard.press('Enter');
  await box(page).waitFor();
  assert.equal(await input(page).inputValue(), 'Câu dài gõ mất công');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([await box(page).count(), sent(world).at(-1).slice(2)], [0, ['unit_price_vnd', 'Câu dài gõ mất công']]);
}, book));

test('Cột phí đang ẩn: ghi chú của nó hiện ở ô Khác kèm tên cột, vẫn sửa được; không mất', async () => withPage(async ({ page, world }) => {
  assert.deepEqual(await marked(page), ['trip-11 Khác']);
  const other = await cellOf(page, 'trip-11', 'Khác');
  assert.match(await other.getAttribute('data-tip'), /^Lan · 19\/09(\/2026)?\nCủa ô Khác\nĐiện · Lan · 19\/09(\/2026)?\nChờ hóa đơn điện$/);
  await other.click({ button: 'right' });
  assert.deepEqual(await menu(page).allInnerTexts(), ['Sửa ghi chú', 'Xóa ghi chú', 'Sửa ghi chú Điện']);
  await page.locator('[data-act="note-hidden"]').click();
  assert.equal(await input(page).inputValue(), 'Chờ hóa đơn điện');
  await input(page).fill('Đã có hóa đơn điện');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world).at(-1).slice(2), ['fee:2', 'Đã có hóa đơn điện']);
}, world => { book(world); world.trips[0].cell_notes = { 'fee:2': { ...LAN, text: 'Chờ hóa đơn điện' }, other_fee_vnd: { ...LAN, text: 'Của ô Khác' } }; }));

test('Ghi chú dài nhất (500 ký tự) ở cột đầu và cột cuối: chữ rê chuột không chui dưới thanh điều hướng, không ra ngoài màn 1280×560', async () => withPage(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  for (const name of ['Số container', 'Thành tiền']) {
    await (await cellOf(page, 'trip-11', name)).hover({ position: { x: 20, y: 17 } });
    await page.locator('#tip').waitFor({ timeout: 5000 });
    const hidden = await page.evaluate(() => {
      const tip = document.querySelector('#tip'), at = tip.getBoundingClientRect();
      tip.style.pointerEvents = 'auto';
      const lost = [[at.left + 12, at.top + 4], [at.right - 12, at.top + 4], [at.left + 12, at.bottom - 4], [at.right - 12, at.bottom - 4]]
        .filter(([x, y]) => !tip.contains(document.elementFromPoint(x, y))).length;
      tip.style.pointerEvents = '';
      return lost;
    });
    assert.equal(hidden, 0, `bốn góc của ô chú thích ở cột ${name} đều phải thấy được`);
  }
}, world => {
  book(world);
  const long = { ...LAN, text: 'Khách báo đổi lịch giao, chờ xác nhận lại ngày hạ vỏ. '.repeat(10).slice(0, 500) };
  world.trips[0].cell_notes = { container: long, amount_vnd: long };
}));

test('Ô vừa có ghi chú vừa bị cắt chữ: một ô chú thích có đủ ghi chú và chữ của ô, không thêm chú thích của trình duyệt', async () => withPage(async ({ page }) => {
  const route = await cellOf(page, 'trip-11', 'Tuyến');
  await route.hover();
  assert.match(await page.locator('#tip').innerText(), /Hẹn trả riêng chuyến này\nKho lạnh rất dài.* → Cảng/);
  assert.equal(await route.getAttribute('title'), null);
}, world => {
  book(world);
  Object.assign(world.trips[0], { origin: `Kho lạnh rất dài ${'xa trung tâm '.repeat(12)}`.trim(), destination: `Cảng ${'phía bắc '.repeat(12)}`.trim(), cell_notes: { route: LAN } });
}));

test('Lọc Ghi chú (n): chỉ còn chuyến có ghi chú; đổi sang Cần xử lý thì thay nhau; bỏ ghi chú cuối cùng thì về đủ bảng', async () => withPage(async ({ page }) => {
  const notes = page.locator('.note-filter'), todo = page.locator('.todo-filter'), all = await shown(page);
  assert.deepEqual([await notes.innerText(), await todo.innerText()], ['Ghi chú (1)', 'Cần xử lý (1)']);
  await notes.click();
  assert.deepEqual([await shown(page), await notes.getAttribute('aria-pressed')], [['trip-11'], 'true']);
  await todo.click();
  assert.deepEqual([await shown(page), await notes.getAttribute('aria-pressed'), await todo.getAttribute('aria-pressed')], [['legacy-21'], 'false', 'true']);
  await notes.click();
  await page.keyboard.press('Escape');
  assert.deepEqual([await shown(page), await page.evaluate(() => document.activeElement.className)], [all, 'note-filter']);
  await notes.click();
  await noteOn(page, 'trip-11', 'Đơn giá', 'note-clear');
  await settled(page);
  assert.deepEqual([await shown(page), await notes.isVisible()], [all, false]);
}, book));

test('Ghi chú: chép ô chỉ ra số của ô; Lịch sử ghi tên ô, trước → sau; điện thoại chỉ đọc trong khung chi tiết', async () => withPage(async ({ page }) => {
  await (await cellOf(page, 'trip-11', 'Đơn giá')).focus();
  await page.evaluate(() => document.addEventListener('copy', event => { window.copied = event.clipboardData.getData('text/plain'); }, { once: true }));
  await page.keyboard.press('Control+C');
  assert.equal(await page.evaluate(() => window.copied), '50000000');

  await noteOn(page, 'trip-11', 'Đơn giá');
  await input(page).fill('Đã trả đủ');
  await page.keyboard.press('Enter');
  await settled(page);
  await noteOn(page, 'trip-11', 'Neo');
  await input(page).fill('Chờ hóa đơn');
  await page.keyboard.press('Enter');
  await settled(page);
  await page.locator('.page-more > summary').click();
  await page.locator('.history-toggle').click();
  await page.locator('#history-panel .history-items').waitFor();
  const history = await page.locator('#history-panel').innerText();
  assert.match(history, /DEMU1234567 · Ghi chú ô Đơn giá: Hẹn trả riêng chuyến này → Đã trả đủ/);
  assert.match(history, /DEMU1234567 · Ghi chú ô Neo: — → Chờ hóa đơn/);

  await page.setViewportSize({ width: 390, height: 844 });
  await reload(page);
  const corner = row => page.locator(`tr[data-row="${row}"]`).evaluate(tr => getComputedStyle(tr).backgroundImage !== 'none');
  assert.deepEqual([await corner('trip-11'), await corner('trip-12')], [true, false], 'góc xanh ở hàng có ghi chú, dù cột đó không vẽ trên điện thoại');
  await page.locator('tr[data-row="trip-11"] .ph-cont').click();
  await page.locator('.ph-sheet .ph-panel').waitFor();
  assert.deepEqual((await page.locator('.ph-noted').allInnerTexts()).map(text => text.replace(/\s+/g, ' ').replace('/2026', '').trim()),
    ['Ghi chú Đơn giá Đã trả đủ nhap · 02/10', 'Ghi chú Neo Chờ hóa đơn nhap · 02/10']);
  assert.equal(await box(page).count(), 0);
}, book));

test('Máy chủ chưa có phần ghi chú (bản đọc không có cell_notes): chuột phải ra menu của trình duyệt, không có góc, không có nút lọc', async () => withPage(async ({ page }) => {
  await page.evaluate(() => document.addEventListener('contextmenu', event => { window.own = !event.defaultPrevented; }));
  await (await cellOf(page, 'trip-11', 'Đơn giá')).click({ button: 'right' });
  assert.deepEqual([await page.evaluate(() => window.own), await menu(page).count(), await marked(page), await page.locator('.note-filter').isVisible()], [true, 0, [], false]);
}));
