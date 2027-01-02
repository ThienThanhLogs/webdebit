/* Trình duyệt (Playwright): lõi nhập liệu trên trang thật (NHAP-LIEU-01 chặng 3, specs/so-khach-loi-nhap.md mục 6, 9, 10).
 * Bộ gửi là so-khach-v7-loi-gui.js thật, máy chủ là bộ giả của test. Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, posts, settled, viewMonth } = require('./so-khach-v7-browser-world');

const trip = (id, more = {}) => ({ id, month: '2026-09-01', container: `DEMU10000${id}`, carrier: 'Tàu thử', event_date: `2026-09-${String(id).padStart(2, '0')}`, origin: 'Nơi A', destination: 'Nơi B',
  unit_price_vnd: null, other_fee_vnd: null, amount_vnd: null, status: 'confirmed', is_missing_price: true, is_fee_only: false, editable: true, info_editable: true, deleted: false, ...more });
const before = trip(90, { month: '2026-08-01', event_date: '2026-08-20', unit_price_vnd: '70000000', amount_vnd: '70000000', is_missing_price: false });
const five = world => { world.legacy = []; world.trips = [before, ...[11, 12, 13, 14, 15].map(id => trip(id))]; };

const price = (page, id) => page.locator(`tr[data-row="trip-${id}"]>td.unit-price`);
const type = async (page, ...keys) => { for (const key of keys) await (/^\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key)); };
const text = async locator => (await locator.innerText()).replace(/\s+/g, ' ').trim();
const sent = world => posts(world).filter(([path]) => path.endsWith('/price')).map(([, body]) => [body.trip_id, body.unit_price_vnd]);
const tray = page => page.locator('.loi-cuoi .loi-so').allInnerTexts();
const at = page => page.evaluate(() => {
  const el = document.activeElement, cell = el?.closest?.('td');
  if (!cell) return el === document.body ? 'không ô nào' : el.className;
  return cell.matches('.unit-total') ? 'ô dừng' : cell.closest('tr').dataset.row;
});
// Người khác vừa ghi sổ: máy chủ đổi, trang được báo rồi đọc lại.
async function theirs(page, world, change) {
  const { reads } = world;
  change();
  world.version += 1;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers: null } })));
  for (const end = Date.now() + 5000; world.reads === reads && Date.now() < end;) await page.waitForTimeout(50);
  await settled(page);
}
const row = (world, id) => world.trips.find(item => item.id === id);
const SHUFFLE = {
  'chuyến mới chen giữa 12 và 13': world => world.trips.push(trip(50, { event_date: '2026-09-12' })),
  'chuyến 13 bị xóa': world => { row(world, 13).deleted = true; },
  'chuyến 14 đổi ngày chen lên trên 13': world => { row(world, 14).event_date = '2026-09-12'; },
};

test('gõ giá rồi Enter dọc cột: mỗi giá một lệnh, đúng chuyến; giá lạ chờ ở ô, → Enter mới ghi', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '72000000', 'Enter', '800000', 'Enter', '74000000', 'Enter');
  await settled(page);
  assert.deepEqual([sent(world), await text(price(page, 12)), await at(page)], [[[11, '72000000'], [13, '74000000']], '800.000 ?', 'trip-14']);
  await price(page, 12).click();
  await type(page, 'ArrowRight', 'Enter');
  await settled(page);
  assert.deepEqual([sent(world).at(-1), await text(price(page, 12)), await at(page)], [[12, '800000'], '800.000', 'trip-14']);
}, five));

test('bảng đổi trước chữ số đầu: không lệnh nào, số vào khay; bấm số rồi chọn ô, Enter thì đúng một lệnh', async () => {
  for (const [name, change] of Object.entries(SHUFFLE)) await withPage(async ({ page, world }) => {
    await price(page, 12).click();
    await type(page, '72000000', 'Enter');
    await settled(page);
    await theirs(page, world, () => change(world));
    await type(page, '74000000', 'Enter');
    await settled(page);
    assert.deepEqual([sent(world), await tray(page), await at(page)], [[[12, '72000000']], ['74.000.000'], 'ô dừng'], name);
    await price(page, 15).click();   // cú bấm ngay sau khi dừng đặt số đầu tiên của lượt dừng vào ô; chưa Enter thì chưa ghi
    assert.deepEqual([await price(page, 15).locator('input').inputValue(), sent(world).length], ['74000000', 1], name);
    await type(page, 'Enter');
    await settled(page);
    assert.deepEqual([sent(world), await tray(page)], [[[12, '72000000'], [15, '74000000']], []], name);
  }, five);
});

test('bảng đổi sau chữ số đầu: đúng một lệnh, đủ chữ số, đúng chuyến đang gõ', async () => {
  for (const [name, change] of Object.entries(SHUFFLE).filter(([key]) => !key.includes('13 bị xóa'))) await withPage(async ({ page, world }) => {
    await price(page, 13).click();
    await type(page, '740');
    change(world);
    world.version += 1;
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers: null } })));
    await page.waitForTimeout(600);
    await type(page, '00000', 'Enter');
    await settled(page);
    assert.deepEqual(sent(world), [[13, '74000000']], name);
  }, five);
});

test('người khác vừa ghi đúng ô đó: hiện số của mình và số của họ; "Ghi số của tôi" gửi lại, "Giữ số đang có" thì thôi', async () => {
  for (const [button, book, orders] of [['.loi-ghi', '72000000', 1], ['.loi-giu', '75000000', 0]]) await withPage(async ({ page, world }) => {
    await price(page, 11).click();
    await type(page, '72000000');
    row(world, 11).unit_price_vnd = '75000000';
    Object.assign(row(world, 11), { amount_vnd: '75000000', is_missing_price: false });
    world.version += 1;
    world.failNext = { error: 'CELL_CHANGED' };
    await type(page, 'Enter');
    await settled(page);
    assert.match(await text(price(page, 11)), /72\.000\.000 chưa lưu · sổ đang có 75\.000\.000/);
    const first = sent(world).length;
    await price(page, 11).locator(button).click();
    await settled(page);
    assert.deepEqual([sent(world).length - first, row(world, 11).unit_price_vnd], [orders, book]);
  }, five);
});

test('bộ gõ tiếng Việt đang ghép chữ: Enter của bộ gõ không ghi, không đi', async () => withPage(async ({ page, world }) => {
  await price(page, 11).click();
  await type(page, '72');
  await page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));
  assert.deepEqual([sent(world), await at(page)], [[], 'trip-11']);
}, five));

test('số gõ dở ở dòng tổng, người khác vừa ghi giá một chuyến: bảng vẽ theo sổ mới, số gõ dở và con trỏ ở nguyên, gõ tiếp vẫn là một số', async () => withPage(async ({ page, world }) => {
  const stop = () => text(page.locator('tr.subtotal').first());
  await price(page, 15).click();
  await type(page, '72000000', 'Enter', '410');
  await settled(page);
  await theirs(page, world, () => Object.assign(row(world, 12), { unit_price_vnd: '61100000', amount_vnd: '61100000', is_missing_price: false }));
  await painted(page);
  assert.deepEqual([await text(price(page, 12)), (await stop()).includes('410'), await at(page)], ['61.100.000', true, 'ô dừng']);
  await type(page, '70000', 'Enter');
  await settled(page);
  assert.deepEqual([sent(world), (await stop()).includes('41.070.000')], [[[15, '72000000']], true]);
}, five));

test('tải lại trang lúc còn số chưa ghi thì trình duyệt hỏi trước',async () => withPage(async ({ page }) => {
  const asked = () => page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; });
  assert.equal(await asked(), false);
  await price(page, 11).click();
  await type(page, '800000', 'Enter');
  assert.equal(await asked(), true);
}, five));

test('một chuyến bị chen, số ở khay: × bỏ được số đó, không lệnh nào gửi', async () => withPage(async ({ page, world }) => {
  await price(page, 12).click();
  await type(page, '72000000', 'Enter');
  await settled(page);
  await theirs(page, world, () => SHUFFLE['chuyến 13 bị xóa'](world));
  await type(page, '74000000', 'Enter', '75000000', 'Enter');
  assert.deepEqual(await tray(page), ['74.000.000', '75.000.000']);
  await page.locator('.loi-cuoi .loi-bo').first().click();
  await settled(page);
  assert.deepEqual([await tray(page), sent(world)], [['75.000.000'], [[12, '72000000']]]);
}, five));

// Một cột phụ phí; chuyến 15 có sẵn một khoản, vì cột trống tự ẩn.
const withFee = world => { five(world); world.feeColumns = [1]; world.trips.at(-1).fee_lines = [{ id: 801, fee_type_id: 1, amount_vnd: '100000', note: null }]; };
const twoFees = world => { withFee(world); world.trips.at(-2).fee_lines = [{ id: 802, fee_type_id: 1, amount_vnd: '100000', note: null }]; };
const fee = (page, id) => page.locator(`tr[data-row="trip-${id}"]>td.fee.own[data-fee-type="1"]`);
const feesSent = world => posts(world).filter(([path]) => path.includes('/fees/')).map(([, body]) => [body.trip_id ?? body.target?.trip_id ?? body.targets?.[0]?.trip_id, body.amount_vnd]);

test('nút × cạnh số bị từ chối đứng cùng dòng chữ "chưa lưu", không làm hàng cao gấp đôi', async () => withPage(async ({ page, world }) => {
  const height = () => price(page, 11).evaluate(td => td.parentElement.getBoundingClientRect().height);
  await price(page, 11).focus();
  world.failNext = { error: 'INVALID_INPUT', message: 'Số này chưa ghi được.' };
  await type(page, '72000000', 'Enter');
  await settled(page);
  const withButton = await height(), cross = await price(page, 11).locator('.loi-giu').boundingBox(), number = await price(page, 11).locator('.loi-cua-toi').boundingBox();
  assert.ok(cross.x + cross.width <= number.x || cross.y >= number.y + number.height, 'nút × không đè lên số');
  await price(page, 11).locator('.loi-giu').evaluate(button => button.remove());
  assert.equal(withButton, await height());
}, five));

test('Enter đúng lúc bộ gõ đang ghép chữ số: ghép xong thì tính là Enter đó, hai khoản phí không nối thành một số', async () => withPage(async ({ page, world }) => {
  await fee(page, 11).click();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text: '110000', selectionStart: 6, selectionEnd: 6 });
  await page.keyboard.press('Enter');
  assert.deepEqual(feesSent(world), [], 'còn đang ghép thì chưa ghi');
  await cdp.send('Input.insertText', { text: '110000' });
  await settled(page);
  await type(page, '120000', 'Enter');
  await settled(page);
  assert.deepEqual(feesSent(world), [[11, '110000'], [12, '120000']]);
}, withFee));

test('hai số bị từ chối ở một ô: bỏ số sau thì số trước không hiện lại', async () => withPage(async ({ page, world }) => {
  for (const value of ['72000000', '73000000']) {
    await price(page, 11).focus();
    world.failNext = { error: 'INVALID_INPUT', message: 'Số này chưa ghi được.' };
    await type(page, value, 'Enter');
    await settled(page);
  }
  assert.match(await text(price(page, 11)), /^73\.000\.000 chưa lưu/);
  await price(page, 11).locator('.loi-giu').click();
  assert.equal(await text(price(page, 11)), 'Thiếu giá');
}, five));

test('Delete ở ô phí đang gửi: trang nói ô còn đang lưu, không im lặng', async () => {
  for (const [name, id, keys] of [['khoản mới', 11, ['300000', 'Enter']], ['sửa khoản đang có', 15, ['300000', 'Enter']], ['lệnh xóa trắng', 15, ['Backspace', 'Enter']]]) await withPage(async ({ page }) => {
    let open;
    const held = new Promise(done => { open = done; });
    await page.route('**/api/v7/trips/fees/**', async route => { await held; await route.fallback(); });
    await fee(page, id).click();
    await type(page, ...keys);
    await fee(page, id).focus();
    await page.keyboard.press('Delete');
    const said = await page.locator('.live-notice:visible').allInnerTexts();
    open();
    await settled(page);
    assert.deepEqual(said, ['Ô vừa sửa còn đang lưu. Đợi lưu xong rồi xóa.'], name);
  }, name === 'lệnh xóa trắng' ? twoFees : withFee);   // xóa trắng khoản duy nhất thì cả cột ẩn, không còn ô để bấm
});

// Số đã gõ cho cột giá, người dùng tự đặt vào ô phí rồi bấm lại đúng ô đó: số còn ở ô hay về khay, không được không ở đâu (hạt 305003 của oracle).
test('số giá đặt tay vào ô phí rồi bấm lại đúng ô đó: số vẫn thấy được ở một chỗ, không lệnh nào tự gửi', async () => {
  for (const [ten, noi, lai] of [['⇧Tab về ô bảng', 'khay', page => page.keyboard.press('Shift+Tab')], ['bấm lề ô', 'khay', page => fee(page, 11).click({ position: { x: 1, y: 1 } })],
    ['bấm vào ô nhập', 'ô', page => fee(page, 11).locator('input').click()]]) {
    await withPage(async ({ page, world }) => {
      // Giá gõ cho chuyến 12 bị trả lại vì chuyến không còn: số về khay, vẫn là một giá.
      world.failNext = { error: 'TRIP_NOT_FOUND', message: 'Không tìm thấy chuyến.' };
      await price(page, 12).focus();
      await type(page, '72000000', 'Enter');
      await settled(page);
      await fee(page, 11).click();
      assert.deepEqual(await tray(page), ['72.000.000'], ten);
      await page.locator('[data-loi-nut="so"]').click();
      const oNhap = fee(page, 11).locator('input');
      const so = async () => (await oNhap.count() ? (await oNhap.inputValue()).replace(/\D/g, '') : '');
      assert.equal(await so(), '72000000', ten);
      await lai(page);
      await settled(page);
      assert.deepEqual([await so() === '72000000', await tray(page)], noi === 'ô' ? [true, []] : [false, ['72.000.000']], ten);
      assert.deepEqual(feesSent(world), [], ten);
    }, withFee);
  }
});

test('người khác bỏ cột phí đúng lúc con trỏ đứng ở đó: con trỏ tới ô dừng, số gõ tiếp không vào chuyến', async () => withPage(async ({ page, world }) => {
  await fee(page, 11).focus();
  await theirs(page, world, () => { world.feeColumns = []; row(world, 15).fee_lines = []; });
  await type(page, '5000', 'Enter');
  await settled(page);
  assert.deepEqual([await at(page), /5\.000/.test(await text(page.locator('tr.subtotal'))), feesSent(world)], ['ô dừng', true, []]);
}, withFee));

const inMonth = (id, month) => trip(id, { month: `${month}-01`, event_date: `${month}-${id % 20}`.replace(/-(\d)$/, '-0$1') });
const twoMonths = world => { world.legacy = []; world.todayMonth = '2026-12-01'; world.month = '2026-11'; world.trips = [...[11, 12, 13].map(id => inMonth(id, '2026-11')), ...[21, 22, 23].map(id => inMonth(id, '2026-12'))]; };

test('nút đếm sang tháng khác, trả lời xong: giá gõ tiếp vào chuyến của tháng đang chép, không vào tháng của giá chờ', async () => {
  for (const [name, typed, next] of [['đã gõ một giá ở tháng 11', ['72000000', 'Enter'], 12], ['mới bấm vào ô tháng 11', [], 11]]) await withPage(async ({ page, world }) => {
    await viewMonth(page, '2026-12');
    await price(page, 21).click();
    await type(page, '800000', 'Enter');
    await viewMonth(page, '2026-11');
    await price(page, 11).click();
    await type(page, ...typed);
    await settled(page);
    await page.locator('.odd-count').click();
    await type(page, 'ArrowRight', 'Enter');
    await settled(page);
    await type(page, '73000000', 'Enter');
    await settled(page);
    assert.deepEqual([row(world, next).unit_price_vnd, row(world, 22).unit_price_vnd, row(world, 21).unit_price_vnd], ['73000000', null, '800000'], name);
  }, twoMonths);
});

test('đã dừng vì không chắc thì Esc không làm giấy chắc lại: số gõ trước và sau Esc đều còn, Esc nữa không xóa', async () => withPage(async ({ page, world }) => {
  await price(page, 12).click();
  await type(page, '72000000', 'Enter');
  await settled(page);
  await theirs(page, world, () => SHUFFLE['chuyến mới chen giữa 12 và 13'](world));
  await type(page, '74000000', 'Enter', 'Escape', '75000000', 'Enter', 'Escape', 'Escape');
  await settled(page);
  assert.deepEqual([sent(world), await tray(page)], [[[12, '72000000']], ['74.000.000', '75.000.000']]);
}, five));

test('tháng chưa có chuyến: số gõ ở ô dừng đứng lại ở tháng đó, không hiện sang tháng khác', async () => withPage(async ({ page, world }) => {
  await viewMonth(page, '2026-12');
  await page.locator('#thang-2026-12 td.unit-total').click();
  await type(page, '7300000', 'Enter');
  await settled(page);
  const foot = month => text(page.locator(`#thang-${month} tr.subtotal`));
  assert.match(await foot('2026-12'), /7\.300\.000/);
  await viewMonth(page, '2026-09');
  assert.doesNotMatch(await foot('2026-09'), /7\.300\.000/);
  assert.deepEqual(sent(world), []);
}, world => { five(world); world.todayMonth = '2026-12-01'; }));

test('RV4 giá chờ hỏi, mở lại gõ chữ sai rồi sang ô khác, sổ vẽ lại: số chờ và chữ sai vẫn còn đọc được', async () => withPage(async ({ page, world }) => {
  await price(page, 12).focus();
  await type(page, '800000', 'Enter');
  await settled(page);
  await price(page, 12).click(); await type(page, 'Enter');
  const box = price(page, 12).locator('input');
  if (await box.count()) await box.fill('73o0000'); else await page.keyboard.type('73o0000');
  await price(page, 14).click();
  await page.waitForTimeout(200);
  const thay = () => page.evaluate(() => [...document.body.innerText.split('\n'), ...[...document.querySelectorAll('.trip-list input')].map(x => x.value)].filter(x => /800[.]?000|73o0000|Chưa lưu/i.test(x)).join(' | '));
  await theirs(page, world, () => { row(world, 15).unit_price_vnd = '61000000'; row(world, 15).is_missing_price = false; });
  await price(page, 14).click(); await type(page, '74000000', 'Enter'); await settled(page); await page.waitForTimeout(400);
  const cuoi = await thay();
  assert.ok(/800[.]?000/.test(cuoi) && /73o0000/.test(cuoi), 'mất: ' + cuoi);
  assert.equal(await price(page, 12).getAttribute('class').then(c => c.includes('price-held')), true, 'giá vẫn đang chờ');
  assert.equal(await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }), true, 'còn chữ chưa lưu thì đóng tab phải hỏi');
  assert.deepEqual(sent(world), [[14, '74000000']]);
}, five));

const painted = page => page.evaluate(() => new Promise(done => { setTimeout(done, 320); }));
// Giữ mọi lệnh ghi chuyến tới khi test gọi hàm trả về.
const giuLai = async page => {
  let open;
  const held = new Promise(done => { open = done; });
  await page.route(url => url.pathname.startsWith('/api/v7/trips/'), async route => { await held; await route.fallback(); });
  return open;
};
const sangThang8 = async (page, id) => {
  await page.locator(`tr[data-row="trip-${id}"] [data-field="event_date"]`).click();
  await page.locator('.info-input').fill('21/08/2026');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);   // câu hỏi bỏ qua cú bấm tới quá sớm
  await page.locator('.move-yes').click();
  await page.locator('.move-ask').waitFor({ state: 'detached' });
  // Bảng vẽ lại ở nhịp sau: chuyến mang ngày tháng 8 lên đầu bảng. focus() không chờ, dán trước lúc đó là chuyến ấy còn nằm dưới ô đang dán.
  // Trang cũng có thể đã theo chuyến sang tháng 8, ở đó chuyến khác đứng trên nó: thấy nó ở bảng tháng 8 cũng là vẽ xong.
  await page.waitForFunction(id => {
    const hang = document.querySelector(`.trip-list tr[data-row="trip-${id}"]`);
    return Boolean(hang?.closest('#thang-2026-08')) || (hang && hang === document.querySelector('.trip-list tr[data-row^="trip-"]'));
  }, id);
};

test('số gõ ở ô dừng lúc chuyến cuối đang chuyển tháng: sổ vẽ lại rồi số vẫn còn nêu tới khi người gõ đặt hay bỏ', async () => {
  for (const [cell, values, said] of [[price, ['72000000', '73000000'], /73\.000\.000/], [fee, ['308000', '309000'], /309\.000/]]) await withPage(async ({ page, world }) => {
    const open = await giuLai(page);
    await sangThang8(page, 15);
    await cell(page, 14).click();
    for (const value of values) await type(page, value, 'Enter');
    assert.match(await text(page.locator('.subtotal-note')), said, 'trước khi sổ vẽ lại');
    open();
    await settled(page);   // trang sang tháng 8 theo chuyến vừa chuyển
    assert.equal(row(world, 15).event_date, '2026-08-21');
    assert.match(await text(page.locator('.subtotal-note')), said, 'sau khi sổ vẽ lại');
    await viewMonth(page, '2026-09'); await settled(page);
    assert.match(await text(page.locator('.subtotal-note')), said, 'về tháng đã gõ');
    await viewMonth(page, '2026-08'); await settled(page);
    await page.locator('.subtotal-note [data-loi-nut="bo"]').click();
    assert.doesNotMatch(await text(page.locator('.subtotal-note')), said, 'bỏ rồi');
  }, world => { withFee(world); world.trips[1].fee_lines = world.trips.at(-1).fee_lines; delete world.trips.at(-1).fee_lines; });   // cột phí còn ở tháng 9 sau khi chuyến 15 đi
});

test('số gõ quá chuyến cuối, sau đó mới đổi chuyến sang tháng khác: trang sang tháng đó vẫn nêu số', async () => withPage(async ({ page }) => {
  await price(page, 15).click();
  await type(page, '72000000', 'Enter', '73000000');
  await settled(page);
  await sangThang8(page, 15);
  await settled(page);
  assert.equal(await page.locator('tr[data-row="trip-15"]').count(), 1, 'trang đã theo chuyến sang tháng 8');
  assert.match(await text(page.locator('.subtotal-note')), /73\.000\.000/);
}, five));

test('dán ba giá sau khi chuyến cuối đã sang tháng khác: khung xem lại nêu số thừa trước khi Ghi, Ghi xong số đó còn ở dòng tổng', async () => withPage(async ({ page, world }) => {
  await sangThang8(page, 15);
  await settled(page);
  await viewMonth(page, '2026-09'); await settled(page);
  await price(page, 13).focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '73000000\n74000000\n75000000');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  assert.match(await text(page.locator('.paste-review')), /Dòng 3 · 75\.000\.000 đ · không ghi: thừa, hết chuyến trong bảng tháng/);
  await page.locator('.paste-write').click();
  await page.waitForFunction(() => !document.querySelector('.paste-review'));
  await settled(page);
  assert.deepEqual(sent(world), [[13, '73000000'], [14, '74000000']]);
  assert.match(await text(page.locator('.subtotal-note')), /Hết chuyến · chưa ghi 75\.000\.000/);
}, five));

test('bấm Ghi ở bảng dán lúc đổi ngày chưa xong, bị trả lại: số thừa ngoài bảng vẫn còn nêu, bấm Ghi lại không thành hai số', async () => withPage(async ({ page, world }) => {
  const open = await giuLai(page);
  await sangThang8(page, 15);
  await price(page, 13).focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '73000000\n74000000\n75000000');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const said = async () => (await text(page.locator('.subtotal-note'))).match(/75\.000\.000/g)?.length ?? 0;
  await page.locator('.paste-write').click();
  await page.locator('.live-notice').filter({ hasText: 'Thao tác trước còn đang lưu' }).first().waitFor();
  assert.deepEqual([sent(world), await said()], [[], 1]);
  await page.locator('.paste-write').evaluate(button => button.click());   // bảng còn mở: bấm lại khi vẫn chưa xong (câu nổi đang che nút)
  await painted(page);
  assert.equal(await said(), 1, 'bấm Ghi lại');
  open();
  await settled(page);
  await viewMonth(page, '2026-09'); await settled(page);
  assert.equal(await said(), 1, 'đổi ngày xong rồi vẫn còn');
}, five));

test('khay có năm số: nêu đủ từng số (xuống dòng hai khi chật), màn 1280 px vẫn đọc trọn', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await price(page, 12).click();
  await type(page, '72000000', 'Enter');
  await settled(page);
  await theirs(page, world, () => SHUFFLE['chuyến mới chen giữa 12 và 13'](world));
  await type(page, '73000000', 'Enter', '74000000', 'Enter', '75000000', 'Enter', '76000000', 'Enter', '77000000', 'Enter');
  await settled(page);
  await painted(page);
  assert.deepEqual(await tray(page), ['73.000.000', '74.000.000', '75.000.000', '76.000.000', '77.000.000']);
  assert.ok(await page.locator('.loi-cuoi .odd-extra').evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1), 'không bị cắt');
}, five));

test('đang lọc Cần xử lý, người khác vừa ghi giá đúng chuyến đang gõ: số bị từ chối ở lại trong bộ lọc; xem tháng khác vẫn thấy có số chưa lưu', async () => withPage(async ({ page, world }) => {
  await page.locator('.todo-filter').click();
  await price(page, 11).click();
  await type(page, '72000000');
  Object.assign(row(world, 11), { unit_price_vnd: '75000000', amount_vnd: '75000000', is_missing_price: false });
  world.version += 1;
  world.failNext = { error: 'CELL_CHANGED' };
  await type(page, 'Enter');
  await settled(page);
  await painted(page);
  assert.equal(await page.locator('.todo-filter[aria-pressed="true"]').count(), 1, 'còn đang lọc');
  assert.match(await text(price(page, 11)), /72\.000\.000 chưa lưu · sổ đang có 75\.000\.000/);
  await viewMonth(page, '2026-08');
  await painted(page);
  assert.match(await page.locator('body').innerText(), /chưa lưu/i, 'tháng khác');
}, five));

// ---- con trỏ ở ô Khác mà dòng rời màn (NHAP-LIEU-01 (11): dừng, số gõ từ đó nêu ở "Chưa vào ô nào") ----
const khac = (page, id) => page.locator(`tr[data-row="trip-${id}"]>td.fee-other`);
const onKhac = page => page.evaluate(() => document.activeElement?.closest?.('td.fee-other')?.closest('tr').dataset.row ?? null);
const GONE = {
  'bị xóa': world => { row(world, 12).deleted = true; },
  'đã sang tháng 8': world => { Object.assign(row(world, 12), { month: '2026-08-01', event_date: '2026-08-13' }); },
};
// Gõ giá chuyến 12 rồi Tab tới ô Khác của nó: sổ có cột phí riêng thì thêm một Tab.
const toKhac = async (page, ownColumns) => {
  await price(page, 12).click();
  await type(page, '72000000', 'Tab', ...(ownColumns ? ['Tab'] : []));
  await settled(page);
  await painted(page);
  assert.equal(await onKhac(page), 'trip-12');
};

for (const [book, setup, ownColumns] of [['chỉ có cột Khác', five, false], ['có cột phí riêng', withFee, true]]) {
  for (const [how, change] of Object.entries(GONE)) {
    test(`sổ ${book}: con trỏ ở ô Khác mà chuyến ${how}: dừng ở ô dừng, không lệnh nào cho số gõ tiếp, nêu đủ từng số`, async () => withPage(async ({ page, world }) => {
      await toKhac(page, ownColumns);
      await theirs(page, world, () => change(world));
      await painted(page);
      assert.equal(await at(page), 'ô dừng');
      await type(page, '150000', 'Enter', '4300000', 'Tab', '160000', 'Enter');
      await settled(page);
      assert.deepEqual([sent(world), feesSent(world), await tray(page)], [[[12, '72000000']], [], ['150.000', '4.300.000', '160.000']]);
      assert.deepEqual([row(world, 12).deleted, row(world, 12).month], how === 'bị xóa' ? [true, '2026-09-01'] : [false, '2026-08-01'], 'thay đổi của đồng nghiệp còn nguyên');
    }, setup));
  }
}

const listedAfterGone = async (page, world) => {
  await toKhac(page, true);
  await theirs(page, world, () => GONE['bị xóa'](world));
  await painted(page);
  await type(page, '150000', 'Enter', '73000000', 'Enter');
};
const inBox = async cell => (await cell.locator('input').inputValue()).replace(/\D/g, '');
test('số đầu gõ sau khi ô Khác biến mất là phí: bấm ô giá thì không tự nhảy vào', async () => withPage(async ({ page, world }) => {
  await listedAfterGone(page, world);
  await price(page, 13).click();
  assert.equal(await inBox(price(page, 13)), '');
}, withFee));

test('số đầu gõ sau khi ô Khác biến mất tự vào ô phí người dùng bấm; số sau đặt được vào ô giá', async () => withPage(async ({ page, world }) => {
  await listedAfterGone(page, world);
  await fee(page, 13).click();
  assert.equal(await inBox(fee(page, 13)), '150000');
  await type(page, 'Enter');
  await settled(page);
  await price(page, 14).click();
  await page.locator('.loi-cuoi .loi-so', { hasText: '73.000.000' }).click();
  await type(page, 'Enter');
  await settled(page);
  assert.deepEqual([feesSent(world), sent(world).at(-1), await tray(page)], [[[13, '150000']], [14, '73000000'], []]);
}, withFee));

test('số thứ hai gõ sau khi ô Khác biến mất không mang loại: số đầu bỏ đi rồi thì nó theo cú bấm vào ô giá', async () => withPage(async ({ page, world }) => {
  await listedAfterGone(page, world);
  await page.locator('.loi-cuoi [aria-label="Bỏ số 150.000"]').click();
  await price(page, 13).click();
  assert.equal(await inBox(price(page, 13)), '73000000');
}, withFee));

test('chuyến cuối cùng của tháng bị xóa lúc con trỏ ở ô Khác của nó: vẫn có ô dừng nhận số gõ tiếp', async () => withPage(async ({ page, world }) => {
  await price(page, 11).click();
  await type(page, '72000000', 'Tab');
  await settled(page);
  await theirs(page, world, () => { row(world, 11).deleted = true; });
  await painted(page);
  await type(page, '150000', 'Enter');
  await settled(page);
  assert.deepEqual([await at(page), await tray(page), feesSent(world)], ['ô dừng', ['150.000'], []]);
}, world => { five(world); world.trips = [before, trip(11)]; }));

test('đang lọc Cần xử lý, giá vừa lưu làm chuyến hết việc: hàng ở lại khi con trỏ ở ô Khác, phí gõ tiếp vào đúng chuyến', async () => withPage(async ({ page, world }) => {
  await page.locator('.todo-filter').click();
  await toKhac(page, false);
  assert.equal(await price(page, 12).isVisible(), true);
  await type(page, '150000', 'Enter');
  await settled(page);
  assert.deepEqual(feesSent(world), [[12, '150000']]);
}, five));

const noted = world => { five(world); for (const item of world.trips) item.cell_notes = [12, 13].includes(item.id) ? { unit_price_vnd: { text: 'Chờ hỏi lại', by: 'nhap', at: '2026-10-02T03:00:00Z' } } : {}; };
for (const [ten, vao, dang] of [['ô Khác', page => toKhac(page, false), onKhac], ['ô Đơn giá', async page => { await price(page, 12).click(); }, at]]) {
  test(`đang lọc Ghi chú, người khác xóa ghi chú của chuyến đang đứng (${ten}): hàng chưa ẩn, số gõ tiếp không mất`, async () => withPage(async ({ page, world }) => {
    await page.locator('.note-filter').click();
    await vao(page);
    await theirs(page, world, () => { row(world, 12).cell_notes = {}; });
    await painted(page);
    assert.deepEqual([await price(page, 12).isVisible(), await dang(page)], [true, 'trip-12']);
  }, noted));
}

test('bảng vẽ lại mà dòng còn: con trỏ ở yên ô Khác của đúng chuyến, phí gõ tiếp vào chuyến đó', async () => withPage(async ({ page, world }) => {
  await toKhac(page, false);
  await theirs(page, world, () => SHUFFLE['chuyến mới chen giữa 12 và 13'](world));
  await painted(page);
  assert.equal(await onKhac(page), 'trip-12');
  await type(page, '150000', 'Enter');
  await settled(page);
  assert.deepEqual(feesSent(world), [[12, '150000']]);
}, five));

test('khung ô Khác đang có số gõ mà chuyến bị xóa: số tiền vẫn đọc được', async () => withPage(async ({ page, world }) => {
  await toKhac(page, false);
  await type(page, '150000');
  await theirs(page, world, () => GONE['bị xóa'](world));
  await painted(page);
  const seen = await page.evaluate(() => [...document.querySelectorAll('input')].filter(box => box.getClientRects().length).map(box => box.value).join(' ') + ' ' + document.body.innerText);
  assert.match(seen, /150\.?000/);
  assert.deepEqual(feesSent(world), []);
}, five));

// Con trỏ không đứng ở ô Khác của dòng vừa mất thì lượt vẽ lại không kéo nó về ô dừng.
for (const [ten, vao] of [
  ['ô tìm khách', page => page.locator('#customer-search').focus()],
  ['khung ô Khác của chuyến khác', page => khac(page, 13).click()],
  ['một nút của bảng', page => page.locator('.todo-filter').focus()],
  ['ô Khác của chuyến khác', page => khac(page, 13).focus()],
  ['ô của tháng khác', async page => { await viewMonth(page, '2026-08'); await khac(page, 90).focus(); }],
  ['chỗ trống người dùng vừa bấm', async page => { await khac(page, 12).focus(); await page.mouse.click(3, 3); }],
]) {
  test(`dòng rời bảng lúc con trỏ ở ${ten}: con trỏ không bị kéo về ô dừng`, async () => withPage(async ({ page, world }) => {
    await vao(page);
    await painted(page);
    const dung = () => page.evaluate(() => { const el = document.activeElement; return `${el.tagName} ${el.id} ${el.className} ${el.closest('tr')?.dataset.row ?? ''}`; });
    const truoc = await dung();
    await theirs(page, world, () => GONE['bị xóa'](world));
    await painted(page);
    assert.equal(await dung(), truoc);
  }, five));
}

// Điện thoại không gõ giá trong bảng: bấm hàng mở khung chi tiết, lõi nhập liệu không được chen vào.
test('màn hẹp 390px: bấm hàng không mở ô nhập, không gửi lệnh', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('tr[data-row="trip-11"] .ph-cont').click();
  assert.deepEqual([await page.locator('.ph-sheet').count(), await page.locator('input[data-loi]').count(), posts(world)], [1, 0, []]);
}, five));
