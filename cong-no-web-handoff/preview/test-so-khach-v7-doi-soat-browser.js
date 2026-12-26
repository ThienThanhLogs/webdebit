/* Trình duyệt (Playwright) cho đợt đối soát 17/12/2026 (SO-GON-08): câu báo nói đúng phạm vi tháng, khoản chưa tính khách
 * không mang dấu cộng, kỳ ghi sổ của phiếu sổ gốc, menu ⋯, lựa chọn cột phí giữ qua các tháng, nhãn khác Sheet không đụng tiền.
 * Máy chủ giả, số giả, không chạm DB. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, posts, settled, reload } = require('./so-khach-v7-browser-world');

const text = async locator => (await locator.innerText()).replace(/\s+/g, ' ').trim();
const goMonth = async (page, key) => {
  await page.locator(`.month-chip[data-month="${key}"]`).click();
  await page.locator(`#thang-${key}`).waitFor();
};
const trip = (world, id, month, day, price, extra = {}) => ({ ...world.trips[0], id, month: `${month}-01`, container: `DEMU70000${id}`,
  event_date: `${month}-${day}`, unit_price_vnd: price, amount_vnd: price, is_missing_price: price === null, ...extra });
const legacyPay = (id, month, raw, amount) => ({ id, month: `${month}-01`, kind: 'receipt', source_total_vnd: amount, editable: true,
  display: { row: 200 + id, raw_date: raw, flags: [] } });

test('Câu báo thiếu giá nói đúng phạm vi tháng, còn tháng khác thì có nút mở đúng tháng; hết cả sổ mới nói "không còn"', async () => withPage(async ({ page }) => {
  const bar = page.locator('.loc-bar');
  // Tháng đang xem sạch: chỉ nói cho tháng đó, kèm tháng còn và nút đi tới.
  await goMonth(page, '2026-12');
  await page.evaluate(() => scrollTo(0, 0));
  assert.match(await text(bar), /^T12\/2026 không có chuyến thiếu đơn giá\. T10\/2026 còn 2 chuyến, cả sổ còn 3 Xem T10\/2026 ›/);
  await bar.locator('.loc-go').click();
  await page.locator('#thang-2026-10').waitFor();
  assert.deepEqual(await page.locator('tr.loc-hit').evaluateAll(rows => rows.map(row => row.dataset.row)), ['trip-12', 'legacy-23']);
  // "Đến dòng tiếp" đi hết tháng này thì sang tháng kế còn thiếu, đúng dòng.
  for (const [month, row] of [['2026-10', 'legacy-23'], ['2026-09', 'legacy-21'], ['2026-10', 'trip-12']]) {
    await bar.locator('.loc-next').click();
    await page.locator(`#thang-${month} tr[data-row="${row}"]`).waitFor();
    await page.waitForFunction(key => {
      const box = document.querySelector(`tr[data-row="${key}"]`).getBoundingClientRect();
      return box.top > 0 && box.bottom < window.innerHeight;
    }, row);
  }
  // Dòng sổ gốc không có đơn giá nhưng có Thành tiền: nói rõ số trên màn đang gồm gì.
  assert.match(await text(bar), /^2 chuyến thiếu đơn giá ở T10\/2026, 1 chưa cộng vào Phát sinh, 1 tính theo Thành tiền của sổ gốc · 1 ở tháng khác/);
  // Nhãn "tạm tính" cạnh nợ cuối tháng chỉ kể chuyến chưa cộng: dòng đã tính theo Thành tiền của sổ gốc thì không.
  assert.match(await page.locator('.month-end .tam-tinh').getAttribute('data-tip'), /T10\/2026: 1 chuyến/);
}, world => {
  world.query = '&loc=thieu-gia';
  world.todayMonth = '2026-12-01';
  world.trips.push(trip(world, 12, '2026-10', '05', null), trip(world, 13, '2026-12', '02', '7000000'));
  const bare = structuredClone(world.legacy[0]);
  world.legacy.push({ ...bare, id: 23, month: '2026-10-01', source_total_vnd: '9000000', display: { ...bare.display, container: 'OLDU0000023', date: '2026-10-08' },
    current: { ...bare.current, container: 'OLDU0000023', event_date: '2026-10-08', counted_vnd: '9000000', month: '2026-10-01' } });
}));

test('Nhập đơn giá cho chuyến cuối cùng còn thiếu: câu báo đổi sang "không còn ở tháng nào"', async () => withPage(async ({ page }) => {
  const bar = page.locator('.loc-bar');
  assert.match(await text(bar), /^1 chuyến thiếu đơn giá ở T9\/2026/);
  await page.locator('tr[data-row="trip-12"] td.missing').click();
  const input = page.locator('tr[data-row="trip-12"] input').last();
  await input.fill('40000000');
  await page.keyboard.press('Enter');
  await settled(page);
  await page.waitForFunction(() => /không còn/.test(document.querySelector('.loc-bar')?.innerText ?? ''));
  assert.match(await text(bar), /^Sổ này không còn chuyến thiếu đơn giá ở tháng nào\./);
  assert.deepEqual([await page.locator('.todo-filter:visible').count(), await page.locator('.tam-tinh').count()], [0, 0], 'hết việc, hết "tạm tính"');
}, world => {
  world.query = '&loc=thieu-gia';
  world.todayMonth = '2026-09-01';
  world.legacy.shift();
  world.trips.push(trip(world, 12, '2026-09', '20', null));
}));

test('Phụ phí phát sinh: ô có dấu góc ghi số sổ đang tính, sổ chưa có thì số chưa tính khách hiện nhạt, câu hỏi ở chú thích; đã trả lời không tính thì ghi "không tính"', async () => withPage(async ({ page, world }) => {
  const other = id => page.locator(`tr[data-row="trip-${id}"] td.fee`).last();
  const mark = id => page.locator(`tr[data-row="trip-${id}"] .ps-mark`);
  // Khoản chưa tính khách hiện thẳng trong ô bằng chữ nhạt (người dùng chọn 17/12/2026); không vào Thành tiền.
  assert.equal(await text(other(11)), '3.000.000');
  assert.equal(await other(11).locator('.ps-suggest').count(), 1);
  assert.match(await mark(11).getAttribute('data-tip'), /^Chưa tính khách 3\.000\.000 đ/);
  assert.match(await mark(11).getAttribute('aria-label'), /chưa tính khách 3\.000\.000 đ: DEMU7000011/);
  // Khoản lệch: ô giữ đúng số sổ đang tính.
  assert.equal(await text(other(12)), '500.000');
  assert.match(await mark(12).getAttribute('data-tip'), /^Bảng chi phí ghi 2\.500\.000 đ, sổ tính 500\.000 đ/);
  assert.equal(await text(other(13)), 'không tính');
  assert.match(await other(13).getAttribute('title'), /1\.500\.000.*Không tính khách/);
  assert.equal(await text(other(14)), '—');
  assert.equal(await mark(13).count() + await mark(14).count(), 0);
  // Dấu không đổi số tiền của dòng.
  assert.match(await text(page.locator('tr[data-row="trip-11"]')), / 3\.000\.000 50\.000\.000$/);
  await mark(12).click();
  assert.match(await text(page.locator('.ps-pop')), /Bảng chi phí ghi 2\.500\.000 đ Sổ khách đang tính 500\.000 đ Sổ khách tính thiếu 2\.000\.000 đ Thành tiền nếu sửa 7\.500\.000 →.* 9\.500\.000 Giữ như sổ Sửa theo bảng…/);
  await page.keyboard.press('Escape');
  // Đến cont: dấu không nằm dưới cột Thành tiền ghim, kể cả khung hẹp.
  await page.setViewportSize({ width: 800, height: 560 });   // cột rộng theo số nên khung 1000 đã vừa cả bảng này
  await page.locator('.ledger-book.fee-over').waitFor();
  await page.locator('.todo-filter').click();
  await page.locator('.ps-next').click();
  await page.locator('.ps-pop').waitFor();
  assert.equal(await page.evaluate(() => {
    const mark = document.querySelector('.ps-mark[aria-expanded="true"]'), box = mark.getBoundingClientRect();
    return box.right <= mark.closest('tr').lastElementChild.getBoundingClientRect().left + 1;
  }), true, 'dấu lộ hết, không bị cột ghim che');
  assert.deepEqual(posts(world), []);
}, world => {
  world.todayMonth = '2026-09-01';
  world.feeColumns = [1, 2, 3];
  world.trips.push(trip(world, 12, '2026-09', '16', '7000000', { fee_lines: [{ id: 610, fee_type_id: 7, amount_vnd: '500000', note: null }], other_fee_vnd: '500000', amount_vnd: '7500000' }),
    trip(world, 13, '2026-09', '17', '7000000'), trip(world, 14, '2026-09', '18', '7000000'));
  const ask = (id, status, ps, web) => ({ key: `k${id}`, source_row: id, container: `DEMU70000${id}`, date: '2026-09-15', month: '2026-09', bill_month: '09/2026', ps_source: 'PS T9',
    target_kind: 'trip', target_id: id, status, keepable: true, ps_total: ps, web_total: web, before: [], after: [], message: '', source_fingerprint: String(id % 10).repeat(64) });
  world.psFees = { snapshot_sha256: 'b'.repeat(64), ready_count: 0, ready: [], review_count: 2,
    review: [ask(11, 'WEB_NO_FEE', '3000000', '0'), ask(12, 'TOTAL_DIFF', '2500000', '500000')],
    waived: [{ target_kind: 'trip', target_id: 13, ps_total: '1500000' }] };
}));

test('Phiếu sổ gốc ngày khác tháng: ghi kỳ ghi sổ, chỉ hỏi khi ngày có thể đảo; không tự đổi ngày', async () => withPage(async ({ page, world }) => {
  const rows = page.locator('.pay-list tr.pay-row');
  assert.equal(await page.locator('.pay-list thead th').first().innerText(), 'Ngày thu');
  // Ngày serial 46032 = 10/01/2026: đảo lại là 01/10/2026, sau tháng ghi sổ. Web giữ ngày của Sheet và chỉ hỏi.
  assert.match(await text(rows.nth(0)), /^10\/01 ?\/2026 .*có thể là 01\/10 ?\/2026 ?\? kỳ ghi sổ T9 ?\/2026/);
  // Chữ người gõ "1/10/2026 tt": đọc được ngày, không nghi đảo.
  assert.match(await text(rows.nth(1)), /^01\/10 ?\/2026 .*kỳ ghi sổ T9 ?\/2026/);
  assert.equal(await rows.nth(1).locator('.pay-swap').count(), 0);
  // Ngày nằm trong tháng: không thêm chữ nào.
  assert.equal(await rows.nth(2).locator('.pay-period').count(), 0);
  assert.deepEqual(posts(world), []);
}, world => {
  world.todayMonth = '2026-09-01';
  world.legacy.push(legacyPay(31, '2026-09', '46032', '1000000'), legacyPay(32, '2026-09', '1/10/2026 tt', '2000000'), legacyPay(33, '2026-09', '15/9/2026', '3000000'));
}));

// 23/12/2026: ở web thật, màn 1265px xếp phiếu hai cột nên nhãn "kỳ ghi sổ" của 126 phiếu (35 sổ) nằm đè lên nút ⋯.
test('Phiếu sổ gốc ngày khác tháng, màn rộng hẹp đều vậy: không chữ nào lấn sang nút ⋯; thiếu chỗ thì chỉ cắt ở cuối dòng, câu hỏi ngày đứng đầu; chỗ bị cắt đọc được; điện thoại ghi chú được hai dòng', async () => withPage(async ({ page }) => {
  for (const width of [360, 390, 800, 1265, 1440, 1920]) {
    await page.setViewportSize({ width, height: 844 });
    await reload(page);
    const more = page.locator('.pay-fold:visible');
    if (await more.count()) await more.click();
    const rows = await page.locator('.pay-list tr.pay-row').evaluateAll(list => list.map(row => {
      const note = row.querySelector('.pay-note'), line = note.firstElementChild, ask = row.querySelector('.pay-swap'), box = node => node.getBoundingClientRect();
      // Mép phải của phần chữ còn thấy: cắt theo mọi khối bao quanh có overflow.
      const seen = node => { let right = box(node).right;
        for (let up = node; up !== row; up = up.parentElement) if (getComputedStyle(up).overflowX !== 'visible') right = Math.min(right, box(up).right);
        return right; };
      const cut = note.scrollHeight > note.clientHeight + 2 || line.scrollWidth > line.clientWidth;
      return { parts: note.children.length, over: [line, ...line.querySelectorAll('span:not(.day-year)')].some(node => seen(node) > box(row.querySelector('.row-more')).left),
        asked: !ask || seen(ask) >= box(ask).right - 1 || box(ask).width > box(note).width, high: note.clientHeight, unreadable: cut && !(note.title && note.dataset.cutTitle) };
    }));
    assert.deepEqual(rows.map(row => [row.parts, row.over]), [[1, false], [1, false], [1, false]], `${width}px: mỗi ghi chú một dòng chữ, không nằm dưới nút ⋯`);
    assert.deepEqual(rows.map(row => row.asked), [true, true, true], `${width}px: ô còn đủ chỗ cho câu hỏi ngày thì câu hỏi không bị cắt`);
    assert.deepEqual(rows.map(row => row.unreadable), [false, false, false], `${width}px: chữ bị cắt đều đọc được`);
    if (width < 760) assert.equal(rows[2].high, 36, `${width}px: ghi chú dài xuống dòng thứ hai trong hàng 44px`);
  }
}, world => {
  world.todayMonth = '2026-09-01';
  world.legacy.push(legacyPay(31, '2026-09', '46032', '120000000'), legacyPay(32, '2026-09', '1/10/2026 tt', '1250000000'), legacyPay(33, '2026-09', '15/9/2026 khách chuyển lần hai', '300000000'));
}));

test('NGAY-THU-GOC-01: khoản thu sổ gốc đã sửa ngày hiện ngày mới, hết câu nghi đảo ngày, ngày sổ gốc còn trong lời nhắc và hộp xóa nói ngày mới', async () => withPage(async ({ page, world }) => {
  const rows = page.locator('#thang-2026-09 tr.legacy-pay');
  assert.equal(await rows.count(), 2);
  // Ngày mới ngoài tháng ghi sổ: vẫn nói kỳ ghi sổ, không còn "ngày có thể là", không in lại ngày thô của Sheet thành ghi chú.
  assert.match(await text(rows.nth(0)), /^01\/10 ?\/2026 Sổ gốc 1\.000\.000 kỳ ghi sổ T9 ?\/2026/);
  assert.equal(await rows.nth(0).locator('.pay-swap').count(), 0);
  assert.doesNotMatch(await text(rows.nth(0)), /2026-01-10/);
  assert.equal(await rows.nth(0).locator('td.pay-start').getAttribute('title'), 'Ngày thu đã sửa trên web. Sổ gốc ghi: 10/01/2026');
  // Ghi chú chữ của sổ gốc vẫn còn khi ngày đã sửa.
  assert.match(await text(rows.nth(1)), /^12\/09 ?\/2026 Sổ gốc 2\.000\.000 tt$/);
  await rows.nth(0).locator('.row-more').click();
  await page.locator('.cn-menu').getByRole('menuitem').last().click();
  const ask = page.locator('.row-ask');
  await ask.waitFor();
  assert.match(await text(ask), /Khoản thu sổ gốc · 01\/10\/2026/);
  assert.deepEqual(posts(world).map(([path]) => path), ['/api/v7/rows/delete/preview']);   // chỉ xem trước, chưa xóa
}, world => {
  world.todayMonth = '2026-09-01';
  const fixed = (row, day) => ({ ...row, current: { event_date: day, counted_vnd: row.source_total_vnd } });   // counted_vnd: máy chủ giả cần cho hộp xóa
  const swapped = legacyPay(31, '2026-09', '46032', '1000000');
  swapped.display.note = '2026-01-10 00:00:00';
  world.legacy.push(fixed(swapped, '2026-10-01'), fixed(legacyPay(32, '2026-09', '9/12/2026 tt', '2000000'), '2026-09-12'));
}));

test('Còn nợ hiện tại ở đầu sổ, số cuối tháng ghi rõ tháng; menu ⋯ đóng khi Esc, bấm ra ngoài hoặc đổi tháng', async () => withPage(async ({ page }) => {
  assert.match(await text(page.locator('.book-head .head-item.total')), /^Còn nợ hiện tại tạm tính 12\.345\.000 đ$/);
  assert.equal(await page.locator('.page-more .head-item').count(), 0);
  assert.match(await text(page.locator('.month-end')), /^Nợ cuối tháng 9 /);
  const more = page.locator('.page-more'), open = () => more.evaluate(node => node.open);
  await more.locator('summary').click();
  assert.equal(await open(), true);
  await page.keyboard.press('Escape');
  assert.equal(await open(), false);
  assert.equal(await page.evaluate(() => document.activeElement.matches('.page-more > summary')), true);
  await more.locator('summary').click();
  await page.locator('.month-end').click();
  assert.equal(await open(), false, 'bấm ra ngoài');
  await more.locator('summary').click();
  await goMonth(page, '2026-10');
  assert.equal(await open(), false, 'đổi tháng');
  assert.match(await text(page.locator('.month-end')), /^Nợ cuối tháng 10 /);
  assert.match(await text(page.locator('.book-head .head-item.total')), /12\.345\.000 đ$/);
}, world => {
  world.todayMonth = '2026-09-01';
  world.total = '12345000';
  world.trips.push(trip(world, 12, '2026-10', '05', '7000000'));
}));

test('Lựa chọn cột phí giữ qua các tháng; nút VAT nói trạng thái của tháng đang xem', async () => withPage(async ({ page }) => {
  const heads = () => page.locator('.ledger-head th').allTextContents();
  const vat = () => page.locator('.vat-settings-open').evaluate(node => [node.dataset.tip, node.classList.contains('is-on')]);
  await goMonth(page, '2026-12');
  assert.deepEqual(await vat(), ['VAT 8%: Đơn giá\nTháng 12/2026', true]);
  const now = await heads();
  assert.ok(now.includes('Neo') && now.includes('Ghép'), 'tháng hiện tại hiện đủ cột phí');
  await page.locator('.fee-cols-toggle').click();
  assert.equal((await heads()).includes('Neo'), false);
  await goMonth(page, '2026-10');
  assert.equal((await heads()).includes('Neo'), false, 'tháng khác giữ lựa chọn ẩn');
  assert.deepEqual(await vat(), ['VAT 8%: Không\nTháng 10/2026', false]);
  await page.locator('.fee-cols-toggle').click();
  assert.equal((await heads()).includes('Neo'), true);
  await goMonth(page, '2026-12');
  assert.equal((await heads()).includes('Neo'), true, 'tháng khác giữ lựa chọn hiện');
  await goMonth(page, '2026-10');
  assert.equal((await heads()).includes('Neo'), true);
}, world => {
  world.todayMonth = '2026-12-01';
  world.feeColumns = [1, 2, 3];
  world.vat = [{ from_month: '2026-12-01', base: 'price' }];
  world.trips.push(trip(world, 12, '2026-10', '05', '7000000'), trip(world, 13, '2026-12', '05', '7000000'));
}));

test('Khác Sheet chỉ ở booking: chữ rê chuột nói tiền không đổi, không tô màu cảnh báo tiền; chi tiết đưa ô khác lên trước', async () => withPage(async ({ page }) => {
  const info = page.locator('tr[data-row="trip-11"]'), decide = page.locator('tr[data-row="trip-12"]');
  // SO-KHACH-MOT-TO-01 (6): khung quanh đúng ô ghi khác, không thêm dòng chữ dưới container nên hàng vẫn cao một dòng. Booking không có cột: khung ở Số container.
  const box = row => row.locator('.sheet-diff').evaluate(node => [document.querySelectorAll('.ledger-head th')[node.closest('td').cellIndex].textContent.trim(), node.textContent, node.dataset.tip, node.closest('tr').offsetHeight]);
  assert.deepEqual(await box(info), ['Số container', 'DEMU1234567', 'Khác Sheet: booking\nBấm xem hai bên. Tiền không đổi.', 35]);
  assert.deepEqual(await box(decide), ['Ngày chuyến', '16/09/2026', 'Khác Sheet: ngày\nBấm xem hai bên.', 35]);
  assert.equal(await info.evaluate(node => node.classList.contains('sheet-info')), true);
  assert.equal(await decide.evaluate(node => node.classList.contains('sheet-info')), false);
  const paint = row => row.locator('.sheet-diff').evaluate(node => getComputedStyle(node).backgroundColor);
  assert.notEqual(await paint(info), await paint(decide));
  await info.locator('.sheet-diff').click();
  const detail = page.locator('.sheet-detail');
  await detail.waitFor();
  assert.match(await text(detail), /Chỉ đổi thông tin, tiền không đổi/);
  assert.match(await text(detail.locator('.sheet-detail-pair').first()), /^Web: BK-1 Sheet: BK-2$/);
  // Ô khác nhau đứng trước các ô giống nhau, kể cả khi đọc theo thứ tự trong trang.
  assert.equal(await detail.evaluate(node => {
    const pair = node.querySelector('.sheet-detail-pair'), same = node.querySelector('.sheet-detail-same');
    return !same || Boolean(pair.compareDocumentPosition(same) & Node.DOCUMENT_POSITION_FOLLOWING);
  }), true);
}, world => {
  world.todayMonth = '2026-09-01';
  world.trips[0].booking = 'BK-1';
  world.trips.push(trip(world, 12, '2026-09', '16', '7000000'));
  const conflict = (row, fields, was, now) => ({ ...row, source_row: row.id, sync_state: 'CONFLICT', sync_reason: 'DIFFERENT_FIELDS', changed_fields: fields,
    existing_kind: 'trip', existing_id: row.id, existing_values: was, ...now });
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 2, items: [
    conflict(world.trips[0], ['booking'], { booking: 'BK-1' }, { booking: 'BK-2' }),
    conflict(world.trips[1], ['event_date'], { event_date: '2026-09-16' }, { event_date: '2026-09-14' })] };
}));

// XEP-NGAY-01: dòng sổ gốc và chuyến web chung một danh sách theo ngày, STT đếm lại từ 1; phí lẻ không có số; ngày là chữ thì đứng cuối.
test('Bảng chuyến xếp theo ngày, STT đếm từ 1, không còn câu giải thích STT; sửa ngày thì dòng về đúng chỗ, con trỏ xuống dòng kế', async () => withPage(async ({ page }) => {
  const rows = () => page.locator('#thang-2026-09 .trip-list tr[data-row]').evaluateAll(list => list.map(row => [row.querySelector('.stt-num,td').textContent.trim(), row.dataset.row]));
  assert.deepEqual(await rows(), [['1', 'legacy-21'], ['2', 'trip-12'], ['3', 'legacy-22'], ['–', 'legacy-25'], ['4', 'trip-11'], ['5', 'legacy-24']]);
  assert.doesNotMatch(await text(page.locator('#thang-2026-09 .trip-toolbar')), /STT|sổ gốc/);
  await page.locator('tr[data-row="trip-12"] [data-field="event_date"]').click();
  await page.locator('.info-input').fill('28/09/2026');
  await page.locator('.info-input').press('Enter');
  await page.waitForFunction(() => [...document.querySelectorAll('#thang-2026-09 .trip-list tr[data-row]')].at(-2)?.dataset.row === 'trip-12');
  assert.deepEqual(await rows(), [['1', 'legacy-21'], ['2', 'legacy-22'], ['–', 'legacy-25'], ['3', 'trip-11'], ['4', 'trip-12'], ['5', 'legacy-24']]);
  assert.equal(await page.evaluate(() => document.activeElement.closest('tr')?.dataset.row), 'legacy-22');
}, world => {
  world.todayMonth = '2026-09-01';
  const base = structuredClone(world.legacy[1]);
  const extra = (id, row, current, display) => world.legacy.push({ ...base, id, display: { ...base.display, row, stt: String(row), ...display }, current: { ...base.current, ...current }, fee_lines: [] });
  extra(24, 7, { container: 'OLDU0000024', event_date: null }, { container: 'OLDU0000024', date: null, raw_date: 'da tt' });
  extra(25, 8, { container: '', event_date: '2026-09-04' }, { container: '', date: '2026-09-04' });
  world.trips.push(trip(world, 12, '2026-09', '02', '7000000'));
}));

// THU-TU-TAU-01: sổ có trong file booking xếp theo dòng của file, nên container cùng tàu liền nhau dù ngày xen kẽ.
const shipWorld = world => {
  world.todayMonth = '2026-09-01';
  world.legacy = [];
  world.trips = [[31, '02'], [32, '03'], [33, '05'], [34, '03'], [35, '01']].map(([id, day]) => trip(world, id, '2026-09', day, null));
  world.shipOrder = { 'trip-31': 50, 'trip-33': 51, 'trip-32': 60, 'trip-34': 61 };   // tàu một: 31, 33; tàu hai: 32, 34; booking không có 35
};
const BY_SHIP = [['1', 'trip-31'], ['2', 'trip-33'], ['3', 'trip-32'], ['4', 'trip-34'], ['5', 'trip-35']];
const shownOrder = page => page.locator('#thang-2026-09 .trip-list tr[data-row]').evaluateAll(list => list.map(row => [row.querySelector('.stt-num,td').textContent.trim(), row.dataset.row]));
const priceOf = (page, id) => page.locator(`td.editable[data-trip="${id}"]`);

test('Bảng chuyến xếp theo tàu như file booking, không vạch ngăn; gõ giá rồi Enter thì không dòng nào đổi chỗ, con trỏ xuống dòng kế cùng tàu', async () => withPage(async ({ page, world }) => {
  assert.deepEqual(await shownOrder(page), BY_SHIP);
  const lines = await page.locator('#thang-2026-09 .trip-list tr[data-row]').evaluateAll(list => list.map(row => getComputedStyle(row.cells[1]).borderTopWidth + getComputedStyle(row.cells[1]).borderBottomWidth));
  assert.equal(new Set(lines).size, 1, 'mọi dòng cùng một kiểu viền');
  // Ghi mọi thứ tự từng hiện ra, kể cả bản vẽ giữa chừng của lượt đọc không có phần chiếu.
  await page.evaluate(() => {
    window.orders = new Set();
    const note = () => { const rows = [...document.querySelectorAll('#thang-2026-09 .trip-list tr[data-row]')].map(row => row.dataset.row); if (rows.length) window.orders.add(rows.join()); };
    new MutationObserver(note).observe(document.body, { childList: true, subtree: true });
    note();
  });
  await priceOf(page, 31).click();
  await page.keyboard.type('12000000');
  await page.keyboard.press('Enter');
  await page.keyboard.type('13000000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(world.trips.map(row => [row.id, row.unit_price_vnd]), [[31, '12000000'], [32, null], [33, '13000000'], [34, null], [35, null]]);
  assert.deepEqual(await page.evaluate(() => [...window.orders]), [BY_SHIP.map(([, key]) => key).join()]);
}, shipWorld));

test('Dán cột giá đi theo thứ tự tàu đang hiện, dán xong các dòng đứng yên', async () => withPage(async ({ page, world }) => {
  await priceOf(page, 31).focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '11,000,000\n12,000,000\n13,000,000\n');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await page.locator('.paste-write').click();
  await settled(page);
  assert.deepEqual(world.trips.map(row => [row.id, row.unit_price_vnd]), [[31, '11000000'], [32, '13000000'], [33, '12000000'], [34, null], [35, null]]);
  assert.deepEqual(await shownOrder(page), BY_SHIP);
}, shipWorld));
