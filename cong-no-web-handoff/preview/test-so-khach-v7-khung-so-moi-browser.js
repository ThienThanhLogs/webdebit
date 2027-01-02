/* Trình duyệt (Playwright): khung phụ phí còn số chưa lưu mà bấm ra ngoài thì chữ số gõ tiếp là số mới, không nối vào số trong khung
 * (KHUNG-PHU-PHI-01 (5), NHAP-LIEU-01 (11)). Số mới chưa thuộc ô nào nên vào khay "Chưa vào ô nào", không gửi gì. Dữ liệu giả, máy chủ giả. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled } = require('./so-khach-v7-browser-world');

// Sổ chỉ có cột Khác, chuyến 11 rồi 12 trong tháng 9. Khung mở ở chuyến 12 (hộp nằm dưới hàng đó) nên ô giá chuyến 11 còn bấm được.
// `line`: chuyến 12 đã có một khoản.
const withPage = (run, { line = false } = {}) => openPage(run, world => {
  const [first] = world.trips;
  world.todayMonth = '2026-09-01';
  world.feeColumns = [];
  world.trips = [11, 12].map(id => ({ ...first, id, container: `DEMU00000${id}`, event_date: `2026-09-${id + 4}`, fee_lines: [] }));
  if (line) Object.assign(world.trips[1], { fee_lines: [{ id: 701, fee_type_id: 7, amount_vnd: '880000', note: null }], other_fee_vnd: '880000', amount_vnd: '50880000' });
});
const drawer = page => page.locator('.fee-drawer');
const amount = page => page.locator('.fee-drawer .fee-add-amount');
const price = (page, id) => page.locator(`td.editable[data-trip="${id}"]`);
const other = (page, id) => page.locator(`td.fee-other[data-fee-target="trip:${id}"]`);
// [việc, đích, số]: đích là chuyến của khoản thêm, hay mã khoản được thay.
const feePosts = world => posts(world).filter(([path]) => path.includes('/fees/'))
  .map(([path, body]) => [path.split('/').at(-1), body.fee_line_id ?? body.targets.map(target => target.trip_id).join(), body.amount_vnd]);
const prices = world => posts(world).filter(([path]) => path === '/api/v7/trips/price').map(([, body]) => [body.trip_id, body.unit_price_vnd]);
const tray = async page => (await page.locator('.odd-extra').allInnerTexts()).join(' ').replace(/\s+/g, ' ');
const inTray = async (page, ...numbers) => {
  const text = await tray(page);
  assert.match(text, /^Chưa vào ô nào:/);
  assert.deepEqual(text.match(/\d[\d.]*/g), numbers);
};
// Gõ giá chuyến 12, Tab sang ô Khác, gõ số chưa Enter: khung mở với số đó.
async function unsavedInFrame(page, text = '309000') {
  await price(page, 12).click();
  await page.keyboard.type('41080000');
  await page.keyboard.press('Tab');
  await page.keyboard.type(text);
  assert.equal(await amount(page).inputValue(), text);
}
async function refusedClick(page, id = 11) {
  await price(page, id).click();
  assert.match(await drawer(page).locator('.fee-error').innerText(), /Chưa lưu số vừa gõ/);
}

test('bấm ô giá khác bị chặn rồi gõ tiếp: số mới vào khay; Enter nữa không làm gì, bấm vào ô rồi Enter mới lưu số trong khung', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  await page.keyboard.type('41100000');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(feePosts(world), []);
  assert.equal(await amount(page).inputValue(), '309000');
  await inTray(page, '41.100.000');
  await amount(page).click();
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([feePosts(world), prices(world)], [[['add', '12', '309000']], [[12, '41080000']]]);
  await inTray(page, '41.100.000');
}));

// Danh sách số gõ mà không nhìn: giá chuyến 11, phí chuyến 11, giá chuyến 12. Không số nào vào khung, vào ghi chú hay vào ô giá nào.
test('gõ cả dãy số bằng Tab, Enter sau cú bấm bị chặn: cả ba vào khay, khung còn số cũ, không gửi gì', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page, '305000');
  await refusedClick(page);
  for (const key of ['41070000', 'Tab', '308000', 'Enter', '41090000', 'Tab']) await (/^\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key));
  await settled(page);
  assert.deepEqual([await amount(page).inputValue(), await drawer(page).locator('.fee-add-note').inputValue()], ['305000', '']);
  assert.deepEqual([feePosts(world), prices(world)], [[], [[12, '41080000']]]);
  await inTray(page, '41.070.000', '308.000', '41.090.000');
}));

test('sau cú bấm bị chặn, Tab và Shift+Tab không chuyển tiêu điểm; chưa gõ số mới thì Enter vẫn lưu số trong khung', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  for (const key of ['Tab', 'Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    assert.equal(await amount(page).evaluate(node => node === document.activeElement), true, key);
  }
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([feePosts(world), await tray(page)], [[['add', '12', '309000']], '']);
}));

const LIST_GOES_ON = {
  'Enter, gõ một chữ số rồi xóa, Enter': [['4110', 'Enter', '5', 'Backspace', 'Enter'], ['4.110']],
  'Shift+Tab rồi Enter': [['4110', 'Shift+Tab', 'Enter', 'Enter'], ['4.110']],
};
for (const [name, [keys, numbers]] of Object.entries(LIST_GOES_ON)) {
  test(`đã có số vào khay thì Enter không có số mới không làm gì: ${name}`, async () => withPage(async ({ page, world }) => {
    await unsavedInFrame(page);
    await refusedClick(page);
    for (const key of keys) await (/^\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key));
    await settled(page);
    assert.deepEqual([feePosts(world), await amount(page).inputValue()], [[], '309000']);
    await inTray(page, ...numbers);
  }));
}

test('đã có số vào khay vì cú bấm bị chặn lần hai: Enter vẫn không lưu số trong khung', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  await page.keyboard.type('4110');
  await refusedClick(page);
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([feePosts(world), await amount(page).inputValue()], [[], '309000']);
  await inTray(page, '4.110');
}));

test('bấm chỗ khác trong khung là quay lại khung: Tab lại đi tiếp', async () => withPage(async ({ page }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  const note = drawer(page).locator('.fee-add-note');
  await note.click();
  await page.keyboard.press('Tab');
  assert.equal(await note.evaluate(node => node === document.activeElement), false);
}));

test('Esc ở ô số của một khoản cũng là quay lại khung: gõ ở ô Số tiền vào ô đó', async () => withPage(async ({ page }) => {
  await other(page, 12).click();
  await drawer(page).locator('.fee-amt').click();
  await page.keyboard.type('309000');
  await refusedClick(page);
  await page.keyboard.press('Escape');
  await amount(page).focus();
  await page.keyboard.type('5000');
  assert.deepEqual([await amount(page).inputValue(), await tray(page)], ['5000', '']);
}, { line: true }));

test('ô số của một khoản đang có: cùng luật', async () => withPage(async ({ page, world }) => {
  await other(page, 12).click();
  await drawer(page).locator('.fee-amt').click();
  await page.keyboard.type('309000');
  await refusedClick(page);
  await page.keyboard.type('41100000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(feePosts(world), []);
  assert.equal(await drawer(page).locator('.fee-line-amount').inputValue(), '309000');
  await inTray(page, '41.100.000');
  await drawer(page).locator('.fee-line-amount').click();
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(feePosts(world), [['replace', 701, '309000']]);
}, { line: true }));

test('sau cú bấm bị chặn, bấm số tiền của một khoản để mở ô của nó: gõ vào ô đó, không vào khay', async () => withPage(async ({ page }) => {
  await other(page, 12).click();
  await amount(page).click();
  await page.keyboard.type('309000');
  await refusedClick(page);
  await drawer(page).locator('.fee-amt').click();
  await page.keyboard.type('5000');
  assert.deepEqual([await drawer(page).locator('.fee-line-amount').inputValue(), await tray(page)], ['5000', '']);
}, { line: true }));

test('sau cú bấm bị chặn, bấm vào ô Số tiền: gõ tiếp sửa số trong khung', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  await amount(page).click();
  await page.keyboard.press('End');
  await page.keyboard.type('5');
  assert.deepEqual([await amount(page).inputValue(), await tray(page)], ['3090005', '']);
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(feePosts(world), [['add', '12', '3090005']]);
}));

// Từ cú bấm bị chặn, không phím nào sửa số trong khung: phím sửa và phím đi là của số mới (hay không làm gì), chữ số gõ tiếp vẫn là số mới.
const NEW_NUMBER = {
  'gõ nhầm rồi Backspace': [['4111', 'Backspace', '00000'], '41.100.000'],
  'Delete giữa số mới không làm gì': [['411', 'Delete', '00000'], '41.100.000'],
  'Backspace trước rồi mới gõ': [['Backspace', '41110000'], '41.110.000'],
  'mũi tên trước rồi mới gõ': [['ArrowLeft', 'ArrowUp', '41110000'], '41.110.000'],
  'Home, End, Delete trước rồi mới gõ': [['Home', 'Delete', 'End', '41110000'], '41.110.000'],
  'Ctrl+Backspace (xóa cả từ) trước rồi mới gõ': [['Control+Backspace', '41110000'], '41.110.000'],
  'Ctrl+Z (hoàn tác chữ đã gõ trong ô) trước rồi mới gõ': [['Control+z', '41110000'], '41.110.000'],
  'chữ và dấu trước rồi mới gõ': [['t', '.', ',', '41110000'], '41.110.000'],
};
for (const [name, [keys, number]] of Object.entries(NEW_NUMBER)) {
  test(`sau cú bấm bị chặn, ${name}: số trong khung còn nguyên, số mới vào khay`, async () => withPage(async ({ page, world }) => {
    await unsavedInFrame(page);
    await refusedClick(page);
    for (const key of keys) await (/^\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key));
    await page.keyboard.press('Enter');
    await settled(page);
    assert.deepEqual(feePosts(world), []);
    assert.equal(await amount(page).inputValue(), '309000');
    await inTray(page, number);
    assert.equal((await tray(page)).match(/\d[\d.]*/g).length, 1, await tray(page));
  }));
}

test('xóa hết số mới bằng Backspace: chưa có số mới, Enter lưu số trong khung', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  for (const key of ['4', '1', 'Backspace', 'Backspace', 'Backspace', 'Enter']) await page.keyboard.press(key);
  await settled(page);
  assert.deepEqual([feePosts(world), await tray(page)], [[['add', '12', '309000']], '']);
}));

test('sau cú bấm bị chặn, Esc vẫn bỏ số trong khung', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  await settled(page);
  assert.deepEqual([feePosts(world), await drawer(page).isVisible()], [[], false]);
}));

test('Tab đi rồi bấm chuột bị chặn: khung tự đưa con trỏ về ô Số tiền không phải là quay lại sửa', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await page.keyboard.press('Tab');
  await refusedClick(page);
  await page.keyboard.type('41100000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([feePosts(world), await amount(page).inputValue()], [[], '309000']);
  await inTray(page, '41.100.000');
}));

test('bị chặn hai lần, gõ hai số: khay giữ hai số riêng, không gửi gì', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  await page.keyboard.type('4110');
  await refusedClick(page);
  await page.keyboard.type('4120');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(feePosts(world), []);
  assert.equal(await amount(page).inputValue(), '309000');
  await inTray(page, '4.110', '4.120');
}));

test('dán sau cú bấm bị chặn: số dán vào khay, không dính vào số trong khung', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  const stopped = await amount(page).evaluate(node => {
    const data = new DataTransfer();
    data.setData('text/plain', '41.100.000\n41.200.000');
    return !node.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  assert.equal(stopped, true);
  await page.keyboard.press('Enter');
  await settled(page);
  await inTray(page, '41.100.000', '41.200.000');
  assert.deepEqual([feePosts(world), await amount(page).inputValue()], [[], '309000']);
}));

// Bàn phím điện thoại hay bộ gõ: chữ số tới bằng beforeinput/input, không có phím đọc được. insertText của trình duyệt không sinh keydown;
// imeSetComposition rồi insertText là ghép chữ thật (compositionstart … compositionend), trang không chặn được phần chữ đang ghép.
const softType = async (page, text) => { for (const char of text) await page.keyboard.insertText(char); };
const fire = (page, type, init) => page.evaluate(([name, options]) => {
  const Kind = name === 'keydown' ? KeyboardEvent : InputEvent;
  document.activeElement.dispatchEvent(new Kind(name, { bubbles: true, cancelable: true, ...options }));
}, [type, init]);
async function compose(page, ...steps) {
  const cdp = await page.context().newCDPSession(page);
  for (const text of steps) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  return () => cdp.send('Input.insertText', { text: steps.at(-1) });
}
const composed = async (page, ...steps) => (await compose(page, ...steps))();
const STEPS = ['4', '411', '41100000'];

const NO_KEY = {
  'bàn phím điện thoại gõ từng chữ số, Enter': async page => { await softType(page, '41100000'); await page.keyboard.press('Enter'); },
  'bàn phím gửi cả cụm có dấu chấm một lần, Tab': async page => { await softType(page, ['41.100.000']); await page.keyboard.press('Tab'); },
  'keydown Unidentified rồi mới có chữ': async page => {
    for (const char of '41100000') { await fire(page, 'keydown', { key: 'Unidentified', keyCode: 229 }); await page.keyboard.insertText(char); }
    await page.keyboard.press('Enter');
  },
  'bộ gõ ghép chữ, Enter': async page => { await composed(page, ...STEPS); await page.keyboard.press('Enter'); },
  'bộ gõ ghép chữ, Tab': async page => { await composed(page, ...STEPS); await page.keyboard.press('Tab'); },
  'Enter giữa lúc đang ghép không lưu gì': async page => {
    const commit = await compose(page, ...STEPS);
    await page.keyboard.press('Enter');
    await commit();
    await page.keyboard.press('Enter');
  },
  'Tab giữa lúc đang ghép': async page => { await compose(page, ...STEPS); await page.keyboard.press('Tab'); },
  'xóa lùi không có phím (deleteContentBackward)': async page => {
    await fire(page, 'beforeinput', { inputType: 'deleteContentBackward' });
    await softType(page, '4111');
    await fire(page, 'beforeinput', { inputType: 'deleteContentBackward' });
    await softType(page, '00000');
    await page.keyboard.press('Enter');
  },
};
for (const [name, act] of Object.entries(NO_KEY)) {
  test(`sau cú bấm bị chặn, ${name}: số vào khay, số trong khung còn nguyên`, async () => withPage(async ({ page, world }) => {
    await unsavedInFrame(page);
    await refusedClick(page);
    await act(page);
    await settled(page);
    assert.deepEqual([feePosts(world), await amount(page).inputValue()], [[], '309000']);
    await inTray(page, '41.100.000');
  }));
}

test('sau cú bấm bị chặn, chữ không phải số từ bàn phím hay bộ gõ bị từ chối; Enter lưu số trong khung', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  await softType(page, ['abc']);
  await composed(page, 'd', 'đ');
  assert.deepEqual([await amount(page).inputValue(), await tray(page)], ['309000', '']);
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(feePosts(world), [['add', '12', '309000']]);
}));

// Khung mở bằng cú bấm ô Khác: lượt gõ theo hàng (so-khach-v7-go-hang.js) có bộ nghe phím riêng, đứng trước khung.
test('một lần bấm phím chỉ tính một lần: phím thường, và phím của bộ gõ đang ghép', async () => withPage(async ({ page }) => {
  await other(page, 12).click();
  await page.keyboard.type('309000');
  await refusedClick(page);
  await page.keyboard.type('5');
  await page.keyboard.press('Enter');
  await fire(page, 'keydown', { key: '6', keyCode: 229, isComposing: true });
  await composed(page, '6');
  await page.keyboard.press('Enter');
  await inTray(page, '5', '6');
}));

test('lượt gõ theo hàng, cả dãy số từ bàn phím điện thoại: mỗi số một lần vào khay, không gửi gì', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  await softType(page, '41070000');
  await page.keyboard.press('Enter');
  await softType(page, '308000');
  await page.keyboard.press('Enter');
  await softType(page, '41090000');
  await page.keyboard.press('Tab');
  await settled(page);
  assert.deepEqual([feePosts(world), await amount(page).inputValue()], [[], '309000']);
  await inTray(page, '41.070.000', '308.000', '41.090.000');
}));

test('bấm Thêm giữa lúc đang ghép: gửi đúng số trong khung, chữ đang ghép vào khay; lượt ghép sau vào ô như thường', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  await compose(page, '5');
  await drawer(page).locator('.fee-add button[type="submit"]').click();
  await settled(page);
  assert.deepEqual(feePosts(world), [['add', '12', '309000']]);
  await inTray(page, '5');
  await other(page, 12).click();
  await composed(page, '7', '7000');
  assert.equal(await amount(page).inputValue(), '7000');
  await inTray(page, '5');
}));

test('sổ vẽ lại giữa lúc đang ghép: số trong khung còn nguyên, số mới đủ một lần', async () => withPage(async ({ page, world }) => {
  let release;
  const gate = new Promise(done => { release = done; });
  await page.route('**/api/v7/trips/price', async route => { await gate; await route.continue(); });
  await unsavedInFrame(page);
  await refusedClick(page);
  const commit = await compose(page, ...STEPS);
  release();
  await settled(page);
  await commit();
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([feePosts(world), await amount(page).inputValue()], [[], '309000']);
  await inTray(page, '41.100.000');
}));

test('chưa bị chặn thì bộ gõ ghép chữ vào ô Số tiền như thường', async () => withPage(async ({ page }) => {
  await other(page, 12).click();
  await composed(page, '3', '309000');
  assert.deepEqual([await amount(page).inputValue(), await tray(page)], ['309000', '']);
}));

// Sau Enter đầu, lượt gõ theo hàng (so-khach-v7-go-hang.js) tự đưa chữ số vào lõi, không qua khung: cú bấm bị chặn vẫn phải kết số đang gõ.
const AGAIN = {
  'đúng ô vừa bấm': page => price(page, 11).click(),
  'một ô không gõ được (số container)': page => page.locator('tr[data-row="trip-11"]').getByText('DEMU0000011').click(),
  'một nút của trang': page => page.locator('tr[data-row="trip-11"] .row-more').click(),
  'chỗ trống': page => page.mouse.click(3, 3),
  'không bấm mà Shift+Tab': page => page.keyboard.press('Shift+Tab'),
};
for (const [name, act] of Object.entries(AGAIN)) {
  test(`đang gõ số thứ hai thì bị chặn lần nữa ở ${name}: ba số đứng riêng trong khay`, async () => withPage(async ({ page, world }) => {
    await unsavedInFrame(page);
    await refusedClick(page);
    await page.keyboard.type('41060000');
    await page.keyboard.press('Enter');
    await page.keyboard.type('41070000');
    await act(page);
    await page.keyboard.type('41090000');
    await page.keyboard.press('Enter');
    await settled(page);
    await inTray(page, '41.060.000', '41.070.000', '41.090.000');
    assert.deepEqual([feePosts(world), await amount(page).inputValue()], [[], '309000']);
  }));
}

test('số gõ mù sau khoản không đọc được, rồi mới bấm ra ngoài lần đầu: hai số đứng riêng', async () => withPage(async ({ page, world }) => {
  await unsavedInFrame(page, '30x');
  await page.keyboard.press('Enter');
  await page.keyboard.type('4110');
  await price(page, 11).click();
  await page.keyboard.type('4120');
  await page.keyboard.press('Enter');
  await settled(page);
  await inTray(page, '4.110', '4.120');
  assert.deepEqual([feePosts(world), await amount(page).inputValue()], [[], '30x']);
}));

// Đã có số vào khay thì Enter không còn lưu số trong khung, nên câu ở khung không hứa điều đó; trước đó giữ nguyên câu đã chốt.
const HUA = 'Chưa lưu số vừa gõ. Enter để lưu, Esc để bỏ.';
const BAM_LAI = 'Chưa lưu số vừa gõ. Bấm vào ô đó rồi Enter để lưu, Esc để bỏ.';
const frameSays = page => drawer(page).locator('.fee-error').innerText();
const TO_TRAY = {
  'Enter': async page => { await page.keyboard.type('4110'); await page.keyboard.press('Enter'); },
  'Tab': async page => { await page.keyboard.type('4110'); await page.keyboard.press('Tab'); },
  'bàn phím điện thoại rồi Enter': async page => { await softType(page, '4110'); await page.keyboard.press('Enter'); },
  'bị chặn lần nữa': async page => { await page.keyboard.type('4110'); await price(page, 11).click(); },
  'dán': page => amount(page).evaluate(node => {
    const data = new DataTransfer();
    data.setData('text/plain', '4.110');
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }),
};
for (const [name, act] of Object.entries(TO_TRAY)) {
  test(`số vào khay bằng ${name}: câu ở khung bảo bấm vào ô rồi mới Enter; bấm vào ô thì về câu cũ`, async () => withPage(async ({ page }) => {
    await unsavedInFrame(page);
    await price(page, 11).click();
    assert.equal(await frameSays(page), HUA);
    await act(page);
    await inTray(page, '4.110');
    assert.equal(await frameSays(page), BAM_LAI);
    await amount(page).click();
    assert.equal(await frameSays(page), HUA);
  }));
}

test('đang gõ số mới mà chưa kết, hay đã xóa hết: câu ở khung giữ nguyên', async () => withPage(async ({ page }) => {
  await unsavedInFrame(page);
  await refusedClick(page);
  await page.keyboard.type('4');
  assert.equal(await frameSays(page), HUA);
  await page.keyboard.press('Backspace');
  assert.equal(await frameSays(page), HUA);
}));

// HANG-DOI-GIU-SO-01 (1): đóng khung bằng × thì số tiền vào danh sách "Chưa lưu …" như mọi ô, còn tới khi ô đó lưu được hay người dùng bấm ×.
const said = async page => (await page.locator('.cn-toast .live-notice:visible').allInnerTexts()).join(' ').replace(/\s+/g, ' ');   // câu đã tắt còn chữ trong thẻ ẩn
const closeFrame = page => drawer(page).locator('.fee-close').click();
async function savePrice(page, id = 11) {
  await price(page, id).click();
  await page.keyboard.type('41120000');
  await page.keyboard.press('Enter');
  await settled(page);
}

test('đóng khung bằng ×: số tiền còn được nêu sau lần lưu khác, hết khi gõ lại đúng ô và lưu được', async () => withPage(async ({ page }) => {
  await other(page, 12).click();
  await page.keyboard.type('302000');
  await closeFrame(page);
  const named = /Chưa lưu [^:"]+ của DEMU0000012 \(302\.000 đ\): nhập lại ô đó\./;
  assert.match(await said(page), named);
  await savePrice(page);
  assert.match(await said(page), named);
  await other(page, 12).click();
  await page.keyboard.type('302000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.doesNotMatch(await said(page), /Chưa lưu/);
}));

test('đóng khung bằng × lúc ô số của một khoản còn số chưa Enter: nêu như ô, sửa lại và lưu được thì hết', async () => withPage(async ({ page, world }) => {
  await other(page, 12).click();
  await drawer(page).locator('.fee-amt').click();
  await page.keyboard.type('309000');
  await closeFrame(page);
  await savePrice(page);
  assert.match(await said(page), /Chưa lưu [^:"]+ của DEMU0000012 \(309\.000 đ\): nhập lại ô đó\./);
  await other(page, 12).click();
  await drawer(page).locator('.fee-amt').click();
  await page.keyboard.type('309000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([feePosts(world), /Chưa lưu/.test(await said(page))], [[['replace', 701, '309000']], false]);
}, { line: true }));

test('× khi có cả số tiền và ghi chú: số vào danh sách, ghi chú giữ câu ngắn', async () => withPage(async ({ page }) => {
  await other(page, 12).click();
  await page.keyboard.type('302000');
  await drawer(page).locator('.fee-add-note').fill('ghi chú thử');
  await closeFrame(page);
  const text = await said(page);
  assert.match(text, /Chưa lưu "ghi chú thử" gõ ở khung phụ phí của DEMU0000012\./);
  assert.match(text, /\(302\.000 đ\): nhập lại ô đó\./);
}));

test('× khi hai số chưa Enter cùng một loại phí: cả hai còn được nêu sau lần lưu khác, sửa lại khoản thì số của khoản hết', async () => withPage(async ({ page }) => {
  await other(page, 12).click();
  await drawer(page).locator('.fee-amt').click();
  await page.keyboard.type('309000');
  await drawer(page).locator('.fee-add-type').selectOption('7');
  await amount(page).fill('302000');
  await closeFrame(page);
  await savePrice(page);
  assert.match(await said(page), /\(302\.000 đ\).*\(309\.000 đ\)/);
  await other(page, 12).click();
  await drawer(page).locator('.fee-amt').click();
  await page.keyboard.type('309000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.doesNotMatch(await said(page), /309\.000/);
}, { line: true }));

test('khung nhiều chuyến đóng bằng ×: mỗi chuyến một mục trong danh sách', async () => withPage(async ({ page }) => {
  for (const id of [11, 12]) await page.locator(`tr[data-row="trip-${id}"] .row-pick`).check();
  await page.locator('.fee-batch').click();
  await page.keyboard.type('450000');
  await closeFrame(page);
  await savePrice(page);
  assert.match(await said(page), /Chưa lưu [^:"]+ của DEMU0000011 \(450\.000 đ\), [^:"]+ của DEMU0000012 \(450\.000 đ\): nhập lại các ô đó\./);
}));

// Câu ngắn, mất sau lần lưu kế: Esc là cách bỏ số đã báo trước ("Esc để bỏ"), chữ không đọc ra số tiền thì không thuộc ô nào.
for (const [name, typed, close] of [['Esc', '302000', page => page.keyboard.press('Escape')], ['× với chữ không phải số', '30x', closeFrame]]) {
  test(`đóng khung bằng ${name}: giữ câu ngắn như cũ`, async () => withPage(async ({ page }) => {
    await other(page, 12).click();
    await page.keyboard.type(typed);
    await close(page);
    assert.match(await said(page), new RegExp(`Chưa lưu "${typed}" gõ ở khung phụ phí của DEMU0000012\\.`));
    await savePrice(page);
    assert.doesNotMatch(await said(page), /Chưa lưu/);
  }));
}

test('khung còn số chưa lưu thì bấm ô Khác khác không mở khung khác, số còn nguyên', async () => withPage(async ({ page }) => {
  for (const id of [11, 12]) await page.locator(`tr[data-row="trip-${id}"] .row-pick`).check();
  await page.locator('.fee-batch').click();
  await page.keyboard.type('450000');
  await other(page, 11).click();
  assert.deepEqual([await amount(page).inputValue(), await drawer(page).locator('.fee-error').innerText()], ['450000', 'Chưa lưu số vừa gõ. Enter để lưu, Esc để bỏ.']);
}));

test('Enter lưu số trong khung rồi thì chữ số gõ tiếp lại là khoản kế trong khung', async () => withPage(async ({ page, world }) => {
  await other(page, 12).click();
  await page.keyboard.type('309000');
  await refusedClick(page);
  await page.keyboard.press('Enter');
  await settled(page);
  await page.keyboard.type('5000');
  assert.deepEqual([feePosts(world), await amount(page).inputValue(), await tray(page)], [[['add', '12', '309000']], '5000', '']);
}));

test('Enter bị chặn vì còn lệnh nhiều dòng chưa rõ: chữ số gõ tiếp vẫn là số mới, không nối vào số trong khung', async () => withPage(async ({ page, world }) => {
  await page.route('**/trips/fees/add', route => route.abort('failed'), { times: 1 });
  for (const id of [11, 12]) await page.locator(`tr[data-row="trip-${id}"] .row-pick`).check();
  await page.locator('.fee-batch').click();
  await page.keyboard.type('510000');
  await page.keyboard.press('Enter');
  await page.locator('.retry-command').waitFor();
  await drawer(page).locator('.fee-close').click();
  await other(page, 12).click();
  await page.keyboard.type('309000');
  // Cú bấm bị chặn với câu của lệnh chưa rõ; Enter sau đó cũng bị chặn, số vẫn ở ô.
  await price(page, 11).click();
  await drawer(page).locator('.fee-error', { hasText: 'Bấm Thử lại ở khoản chưa rõ trước.' }).waitFor();
  await page.keyboard.press('Enter');
  assert.equal(await amount(page).inputValue(), '309000');
  await page.keyboard.type('41100000');
  assert.equal(await amount(page).inputValue(), '309000');
  await inTray(page, '41.100.000');
  assert.deepEqual(feePosts(world), []);
}));

test('đang gõ số mới mà giá lưu xong và sổ vẽ lại: số không bị cắt làm đôi', async () => withPage(async ({ page, world }) => {
  let release;
  const gate = new Promise(done => { release = done; });
  await page.route('**/api/v7/trips/price', async route => { await gate; await route.continue(); });
  await unsavedInFrame(page);
  await refusedClick(page);
  await page.keyboard.type('4110');
  release();
  await settled(page);
  await page.keyboard.type('0000');
  await page.keyboard.press('Enter');
  await settled(page);
  await inTray(page, '41.100.000');
  assert.deepEqual([feePosts(world), await amount(page).inputValue()], [[], '309000']);
}));
