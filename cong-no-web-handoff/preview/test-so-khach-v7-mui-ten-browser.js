/* Trình duyệt (Playwright): đang gõ một số ở ô Đơn giá hay ô cột phụ phí mà bấm ↓ ↑ thì số vào sổ một lần; ↓ đưa con trỏ tới đúng chỗ Enter đưa tới,
 * ↑ lên một hàng (SO-GON-04, specs/v7-gia-la-cho-o.md).
 * Trước đó ↓ không làm gì, số gõ tiếp dính vào số trước: 500000 ↓ 300000 thành 500000300000. Ca nào cũng đếm lệnh gửi đi và chuyến nhận. Dữ liệu giả. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, posts, settled } = require('./so-khach-v7-browser-world');

const trip = (id, more = {}) => ({ id, month: '2026-09-01', container: `DEMU10000${id}`, carrier: 'Tàu thử', event_date: `2026-09-${String(id).padStart(2, '0')}`, origin: 'Nơi A', destination: 'Nơi B',
  unit_price_vnd: null, other_fee_vnd: null, amount_vnd: null, status: 'confirmed', is_missing_price: true, is_fee_only: false, editable: true, info_editable: true, deleted: false, ...more });
const priced = (id, price, more = {}) => trip(id, { unit_price_vnd: price, amount_vnd: price, is_missing_price: false, ...more });
const before = priced(90, '70000000', { month: '2026-08-01', event_date: '2026-08-20' });   // giá mốc
// Hai cột phụ phí; chuyến cuối có sẵn khoản ở cả hai, vì cột trống tự ẩn khi bảng không vừa màn.
const fees = world => { world.feeColumns = [1, 2]; world.trips.at(-1).fee_lines = [1, 2].map(id => ({ id: 800 + id, fee_type_id: id, amount_vnd: '100000', note: null })); };
const unpriced = world => { world.todayMonth = '2026-09-01'; world.legacy = []; world.trips = [before, ...[11, 12, 13, 14].map(id => trip(id))]; fees(world); };
const full = world => { unpriced(world); world.trips = [before, ...[11, 12, 13, 14].map(id => priced(id, '70000000'))]; fees(world); };
const oldRows = (price, count = '0') => world => {
  const [old] = world.legacy;
  unpriced(world);
  world.trips = [before];
  world.legacy = [31, 32, 33, 34].map(id => ({ ...structuredClone(old), id, fee_lines: [], source_total_vnd: '0',
    display: { ...old.display, row: id, container: `OLDU10000${id}`, date: `2026-09-${id - 10}`, unit_price: price ?? '', fee_vnd: '' },
    current: { ...old.current, container: `OLDU10000${id}`, event_date: `2026-09-${id - 10}`, unit_price_vnd: price, other_fee_vnd: null, counted_vnd: count } }));
  world.legacy.at(-1).fee_lines = [1, 2].map(id => ({ id: 800 + id, fee_type_id: id, amount_vnd: '100000', note: null }));
};

const priceOf = (page, row) => page.locator(`tr[data-row="${row}"]>td.unit-price`);
const feeOf = (page, row, type = 1) => page.locator(`tr[data-row="${row}"] td.fee.own[data-fee-type="${type}"]`);
const type = async (page, ...keys) => { for (const key of keys) await (/^\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key)); };
// Mọi lệnh đã gửi, gọn thành [dòng, số].
const sent = world => posts(world).map(([, body]) => { const { trip_id: id, legacy_row_id: old } = body.target ?? body; return [id ? `trip-${id}` : `legacy-${old}`, body.amount_vnd ?? body.unit_price_vnd ?? body.domestic_vnd ?? body.value ?? null]; });
const at = page => page.evaluate(() => {
  const el = document.activeElement, cell = el?.closest?.('td');
  if (!cell) return !el || el === document.body ? 'không ô nào' : el.className || el.textContent;
  const column = cell.matches('.unit-price') ? 'giá' : cell.matches('.unit-total') ? 'ô dừng' : cell.dataset.feeType ? `phí ${cell.dataset.feeType}` : 'ô khác';
  return `${cell.closest('tr').dataset.row ?? ''} ${column}${el.matches('input') ? ' đang gõ' : ''}`.trim();
});
const shown = async cell => (await cell.innerText()).replace(/\s+/g, ' ').trim();
const foot = page => page.evaluate(() => [...document.querySelectorAll('.trip-foot .odd-end>*')].map(el => el.title || el.textContent).join(' ').replace(/\s+/g, ' ').trim());

// Ba loại ô: phụ phí, đơn giá chuyến web, đơn giá dòng sổ gốc. row: bốn hàng từ trên xuống.
const CELLS = {
  'ô phụ phí': { cell: feeOf, col: 'phí 1', rows: [11, 12, 13, 14].map(id => `trip-${id}`), world: full, numbers: ['500000', '300000', '200000'] },
  'Đơn giá chuyến web': { cell: priceOf, col: 'giá', rows: [11, 12, 13, 14].map(id => `trip-${id}`), world: unpriced, numbers: ['72000000', '73000000', '74000000'] },
  'Đơn giá dòng sổ gốc': { cell: priceOf, col: 'giá', rows: [31, 32, 33, 34].map(id => `legacy-${id}`), world: oldRows(null), numbers: ['72000000', '73000000', '74000000'] },
};
for (const [name, { cell, col, rows, world: setup, numbers }] of Object.entries(CELLS)) {
  for (const [key, order] of [['ArrowDown', rows], ['ArrowUp', [...rows].reverse()]]) {
    test(`${name}: ba số liền nhau, mỗi số một ${key === 'ArrowDown' ? '↓' : '↑'}: ba lệnh, mỗi số đúng hàng của nó`, async () => withPage(async ({ page, world }) => {
      await cell(page, order[0]).focus();
      for (const [index, number] of numbers.entries()) {
        await type(page, number, key);
        assert.equal(await at(page), `${order[index + 1]} ${col}`, number);
      }
      await settled(page);
      assert.deepEqual(sent(world), numbers.map((number, index) => [order[index], number]));
      assert.equal(await at(page), `${order[3]} ${col}`, 'sổ vẽ lại xong con trỏ vẫn ở đó');
    }, setup));
  }

  test(`${name}: ↓ rồi Enter nối nhau đúng hàng; ↑ ở hàng đầu thì lưu rồi đứng lại ở ô đó, đã đóng`, async () => withPage(async ({ page, world }) => {
    await cell(page, rows[0]).focus();
    await type(page, numbers[0], 'ArrowUp');
    assert.equal(await at(page), `${rows[0]} ${col}`);
    await cell(page, rows[1]).focus();
    await type(page, numbers[1], 'ArrowDown', numbers[2], 'Enter');
    await settled(page);
    assert.deepEqual([await at(page), sent(world)], [`${rows[3]} ${col}`, [[rows[0], numbers[0]], [rows[1], numbers[1]], [rows[2], numbers[2]]]]);
  }, setup));

  // Giấy còn dư một số: người gõ không nhìn màn, số đó không được thay số vừa ghi ở hàng cuối.
  test(`${name}: ↓ ở hàng cuối rồi gõ thêm một số, như Enter: hàng cuối giữ số của nó, số dư không vào sổ`, async () => {
    for (const key of ['Enter', 'ArrowDown']) await withPage(async ({ page, world }) => {
      await cell(page, rows[3]).focus();
      await type(page, numbers[0], key);
      assert.equal(await at(page), col === 'giá' ? 'ô dừng' : 'không ô nào', key);
      await type(page, numbers[1], 'Enter');
      await settled(page);
      assert.deepEqual(sent(world), [[rows[3], numbers[0]]], key);
      assert.equal(await shown(cell(page, rows[3])), Number(numbers[0]).toLocaleString('vi-VN'), key);
      assert.equal(await foot(page), col === 'giá' ? 'Hết chuyến · chưa ghi 73.000.000' : '', key);
    }, setup);
  });

  test(`${name}: mở ra, chưa gõ gì mà ↓ ↑ thì sang hàng kế, không gửi gì; chữ không đọc được thì ô còn mở kèm lý do, không đi`, async () => withPage(async ({ page, world }) => {
    await cell(page, rows[1]).focus();
    await type(page, 'Enter', 'ArrowDown');
    assert.equal(await at(page), `${rows[2]} ${col}`);
    await type(page, 'Enter', 'ArrowUp');
    assert.equal(await at(page), `${rows[1]} ${col}`);
    await type(page, 'Enter');
    await page.keyboard.type('mười');
    await type(page, 'ArrowDown', 'ArrowDown', 'ArrowUp');
    assert.equal(await at(page), `${rows[1]} ${col} đang gõ`);
    assert.equal(await cell(page, rows[1]).locator('input').inputValue(), 'mười');
    assert.notEqual(await cell(page, rows[1]).locator('.cell-error').innerText(), '');
    await settled(page);
    assert.deepEqual(sent(world), []);
    await type(page, 'Control+a', numbers[0], 'ArrowDown');
    await settled(page);
    assert.deepEqual([await at(page), sent(world)], [`${rows[2]} ${col}`, [[rows[1], numbers[0]]]]);
  }, setup));

  test(`${name}: giữ phím ↓ sau khi gõ thì chỉ đi xuống, số chỉ gửi một lần; Shift, Ctrl, Alt kèm mũi tên và lúc bộ gõ đang ghép chữ thì ở lại ô`, async () => withPage(async ({ page, world }) => {
    await cell(page, rows[0]).focus();
    await type(page, numbers[0]);
    for (const keys of ['Shift+ArrowDown', 'Shift+ArrowUp', 'Control+ArrowDown', 'Alt+ArrowUp']) {
      await type(page, keys);
      assert.equal(await at(page), `${rows[0]} ${col} đang gõ`, keys);
    }
    await page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true, isComposing: true })));
    assert.equal(await at(page), `${rows[0]} ${col} đang gõ`, 'đang ghép chữ');
    for (let step = 0; step < 6; step++) await page.keyboard.down('ArrowDown');   // từ lần hai là phím lặp
    await page.keyboard.up('ArrowDown');
    assert.equal(await at(page), `${rows[3]} ${col}`);
    await settled(page);
    assert.deepEqual(sent(world), [[rows[0], numbers[0]]]);
  }, setup));
}

test('giá lạ rồi ↓: số chờ ở ô, giá gõ tiếp vào chuyến dưới; ↑ về ô chờ thì câu hỏi mở', async () => {
  for (const [rows, setup] of [[CELLS['Đơn giá chuyến web'].rows, unpriced], [CELLS['Đơn giá dòng sổ gốc'].rows, oldRows(null)]]) await withPage(async ({ page, world }) => {
    await priceOf(page, rows[0]).focus();
    await type(page, '800000', 'ArrowDown');
    assert.deepEqual([await shown(priceOf(page, rows[0])), await at(page), await page.locator('.price-ask').count()], ['800.000 ?', `${rows[1]} giá`, 0]);
    await type(page, '73000000', 'ArrowDown', '74000000', 'ArrowDown');
    await settled(page);
    assert.deepEqual(sent(world), [[rows[1], '73000000'], [rows[2], '74000000']]);
    // Trả lời giá chờ: con trỏ về đúng ô đang gõ dở, như khi gõ bằng Enter.
    await priceOf(page, rows[0]).click();
    await type(page, 'ArrowRight', 'Enter');
    assert.equal(await at(page), `${rows[3]} giá`);
    await settled(page);
    assert.deepEqual(sent(world).at(-1), [rows[0], '800000']);
    await type(page, '800000000', 'ArrowUp', 'ArrowDown');
    assert.deepEqual([await at(page), await page.locator('.price-ask').count()], [`${rows[3]} giá`, 1]);
  }, setup);
});

test('đang lọc Cần xử lý: gõ giá rồi ↓ tới hàng kế đang hiện, hàng vừa gõ không giữ con trỏ', async () => withPage(async ({ page, world }) => {
  await page.locator('.todo-filter').click();
  await priceOf(page, 'trip-11').focus();
  await type(page, '72000000', 'ArrowDown');
  assert.equal(await at(page), 'trip-13 giá', 'chuyến 12 đã có giá nên đang ẩn');
  await type(page, '800000', 'ArrowDown', '74000000', 'ArrowDown');
  await settled(page);
  assert.deepEqual(sent(world), [['trip-11', '72000000'], ['trip-14', '74000000']]);
}, world => { unpriced(world); world.trips[2] = priced(12, '71000000'); }));

test('giá booking gợi ý: chưa gõ gì mà ↓ thì không ghi; tự gõ đúng số đó rồi ↓ thì ghi', async () => withPage(async ({ page, world }) => {
  await priceOf(page, 'trip-12').focus();
  await type(page, 'Enter', 'ArrowDown');
  await settled(page);
  assert.deepEqual([await at(page), sent(world)], ['trip-13 giá', []]);
  assert.match(await shown(priceOf(page, 'trip-12')), /booking/);
  await priceOf(page, 'trip-12').focus();
  await type(page, '45000000', 'ArrowDown');
  await settled(page);
  assert.deepEqual([await at(page), sent(world)], ['trip-13 giá', [['trip-12', '45000000']]]);
}, world => { unpriced(world); world.sheetSync.booking_prices = { 12: { text: '45 tr', unit_price_vnd: '45000000' } }; }));

// Xóa trắng rồi rời ô: khoản chờ xóa ở ô (PHI-ROI-O-01). ↓ ↑ là rời ô, nên không xóa gì và con trỏ vẫn đi.
const withFees = world => { full(world); for (const at of [1, 3, 4]) world.trips[at].fee_lines = [{ id: 700 + at, fee_type_id: 1, amount_vnd: '100000', note: null }]; };
test('xóa trắng ô phụ phí rồi ↓: khoản chờ xóa ở ô, chưa gửi gì; số gõ tiếp vào chuyến dưới; mở lại gõ đúng số cũ rồi ↓ là giữ lại', async () => withPage(async ({ page, world }) => {
  const fee = feeOf(page, 'trip-13'), waits = () => fee.evaluate(cell => cell.classList.contains('fee-void'));
  await fee.focus();
  await type(page, 'Enter', 'Delete', 'ArrowDown');
  assert.deepEqual([await at(page), await waits(), await shown(fee), sent(world)], ['trip-14 phí 1', true, '100.000', []]);
  await type(page, '300000', 'Enter');
  await settled(page);
  assert.deepEqual([sent(world), await waits(), await shown(fee)], [[['trip-14', '300000']], true, '100.000']);
  await fee.focus();
  await type(page, 'Enter', '100000', 'ArrowDown');
  assert.deepEqual([await waits(), sent(world).length], [false, 1]);
}, withFees));

test('xóa trắng ô phụ phí ở hàng cuối rồi ↓: ra khỏi bảng, số gõ dư không thay khoản đang chờ; ở hàng đầu rồi ↑: ở lại ô, câu hỏi mở ngay', async () => withPage(async ({ page, world }) => {
  await feeOf(page, 'trip-14').focus();
  await type(page, 'Enter', 'Delete', 'ArrowDown');
  assert.equal(await at(page), 'không ô nào');
  await type(page, '300000', 'Enter');
  await feeOf(page, 'trip-11').focus();
  await type(page, 'Enter', 'Delete', 'ArrowUp');
  assert.equal(await at(page), 'trip-11 phí 1');
  assert.match(await page.locator('.price-ask').innerText(), /Xóa .*100\.000/);
  assert.deepEqual([posts(world), await page.locator('td.fee-void').count()], [[], 2]);
}, withFees));

// Dòng sổ gốc có Thành tiền khác đơn giá + phụ phí: số chờ tại ô, con trỏ đi luôn (PHI-ROI-O-01 (3), thẻ v458).
const heldFees = page => page.locator('td.fee-held').evaluateAll(cells => cells.map(cell => `${cell.closest('tr').dataset.row} ${cell.firstChild.textContent}`));
test('phụ phí dòng sổ gốc có Thành tiền khác đơn giá + phụ phí: gõ dọc cột bằng ↓ như Enter, mỗi số chờ ở ô của nó, không hộp nào mở, chưa gửi gì', async () => {
  for (const key of ['Enter', 'ArrowDown']) await withPage(async ({ page, world }) => {
    await feeOf(page, 'legacy-31').focus();
    await type(page, '500000', key);
    assert.equal(await at(page), 'legacy-32 phí 1', key);
    await type(page, '300000', key);
    assert.equal(await at(page), 'legacy-33 phí 1', key);
    await settled(page);
    assert.deepEqual([await heldFees(page), sent(world), await page.locator('.fee-yes:visible').count()], [['legacy-31 500.000', 'legacy-32 300.000'], [], 0], key);
    await feeOf(page, 'legacy-31').focus();
    await page.locator('.price-ask').getByRole('button', { name: 'Đồng ý' }).click();
    await settled(page);
    assert.deepEqual([sent(world), await heldFees(page)], [[['legacy-31', '500000']], ['legacy-32 300.000']], key);
  }, oldRows('70000000', '69000000'));
});

test('phụ phí dòng sổ gốc có Thành tiền khác, gõ rồi ↑: lên một hàng; ở hàng đầu thì ở lại ô, câu hỏi mở ngay, chưa gửi gì', async () => withPage(async ({ page, world }) => {
  await feeOf(page, 'legacy-32').focus();
  await type(page, '300000', 'ArrowUp');
  assert.equal(await at(page), 'legacy-31 phí 1');
  await type(page, '500000', 'ArrowUp');
  assert.equal(await at(page), 'legacy-31 phí 1');
  assert.match(await page.locator('.price-ask').innerText(), /Thành tiền 69\.000\.000 → 70\.500\.000/);
  assert.deepEqual([await heldFees(page), sent(world)], [['legacy-31 500.000', 'legacy-32 300.000'], []]);
}, oldRows('70000000', '69000000')));

test('ô Nội địa, ô Cước tàu: gõ xuống cột bằng ↓ cũng mỗi số một chuyến', async () => withPage(async ({ page, world }) => {
  await feeOf(page, 'trip-11', 'domestic').focus();
  await type(page, '13500000', 'ArrowDown', '14500000', 'ArrowDown');
  assert.equal(await at(page), 'trip-13 phí domestic');
  await feeOf(page, 'trip-11', 40).focus();
  await type(page, '20000000', 'ArrowDown', '21000000', 'ArrowDown');
  assert.equal(await at(page), 'trip-13 phí 40');
  await settled(page);
  assert.deepEqual(sent(world), [['trip-11', '13500000'], ['trip-12', '14500000'], ['trip-11', '-20000000'], ['trip-12', '-21000000']]);
}, world => {
  full(world);
  world.feeTypes.push({ id: 40, name: 'Cước tàu', kind: 'service', sign: 'negative', system_key: 'ocean', active: true, sort: 103 });
  world.bookColumns = [40];
}));

// Mỗi ca là một dãy phím, '⏎' là phím đang so; số là bấm chuột vào ô giá của chuyến đó. yes: Vẫn ghi.
const yes = ['ArrowRight', 'Enter'], three = ['800000', '⏎', '72000000', '⏎', '73000000', '⏎'];
const SAME = {
  'trả lời hai giá chờ bằng Vẫn ghi': ['800000', '⏎', '72000000', '⏎', '810000', '⏎', 11, ...yes, 13, ...yes],
  'gõ lại một giá chờ rồi gõ tiếp': [...three, 11, '71000000', '⏎', '74000000', '⏎'],
  'mở một giá chờ ra xem rồi gõ tiếp': [...three, 11, 'Enter', '⏎', '74000000', '⏎'],
  'gõ dư sau chuyến cuối': [14, '74000000', '⏎', '75000000', '⏎'],
  'chuyến cuối chỉ mở ra xem': [14, '74000000', 'Enter', 14, '⏎', '75000000', '⏎'],
};
for (const [name, keys] of Object.entries(SAME)) for (const todo of [false, true]) {
  if (todo && name === 'chuyến cuối chỉ mở ra xem') continue;   // đang lọc thì chuyến vừa có giá đã ẩn, không bấm lại được
  test(`Enter và ↓ cho cùng kết quả${todo ? ', đang lọc Cần xử lý' : ''}: ${name}`, async () => {
    const seen = {};
    for (const key of ['Enter', 'ArrowDown']) await withPage(async ({ page, world }) => {
      const places = seen[key] = [];
      if (todo) await page.locator('.todo-filter').click();
      await priceOf(page, 'trip-11').focus();
      for (const step of keys) {
        if (typeof step === 'number') await priceOf(page, `trip-${step}`).click();
        else await type(page, step === '⏎' ? key : step);
        if (step === '⏎' || step === 'Enter') places.push(await at(page));
      }
      await settled(page);
      places.push(sent(world), await foot(page));
      // Chuyến nào cũng chỉ nhận giá một lần: không số nào đè giá vừa ghi của chuyến khác.
      const trips = sent(world).map(([row]) => row);
      assert.equal(new Set(trips).size, trips.length, `${key}: ${JSON.stringify(sent(world))}`);
    }, unpriced);
    assert.deepEqual(seen.ArrowDown, seen.Enter);
  });
}

/* Chỗ sổ không nhận được số: ô dừng, ô của chuyến chờ kiểm. Số gõ ở đó chỉ được nêu ở dòng tổng; ↓ ↑ cũng phải khép số lại, không thì hai số dính thành
   một số người nhập chưa từng gõ. '⏎' là phím đang so. */
const doubtful = (...ids) => world => { full(world); for (const id of ids) Object.assign(world.trips.find(row => row.id === id), { status: 'pending_review' }); };
const doubtfulPrice = (...ids) => world => { unpriced(world); for (const id of ids) Object.assign(world.trips.find(row => row.id === id), { status: 'pending_review' }); };
const DEAF = {
  'gõ dư sau chuyến cuối': [page => priceOf(page, 'trip-14'), ['72000000', '⏎', '73000000', '⏎', '74000000', '⏎'], unpriced,
    { at: 'ô dừng', foot: 'Hết chuyến · chưa ghi 73.000.000, 74.000.000', sent: [['trip-14', '72000000']] }],
  'gõ dư sau dòng sổ gốc cuối': [page => priceOf(page, 'legacy-34'), ['72000000', '⏎', '73000000', '⏎', '74000000', '⏎'], oldRows(null),
    { at: 'ô dừng', foot: 'Hết chuyến · chưa ghi 73.000.000, 74.000.000', sent: [['legacy-34', '72000000']] }],
  'ô giá của chuyến chờ kiểm, tự bấm vào': [page => priceOf(page, 'trip-13'), ['73000000', '⏎', '74000000', '⏎'], doubtfulPrice(13),
    { at: 'ô dừng', foot: 'Chưa ghi 73.000.000 (dòng 3)', sent: [['trip-14', '74000000']] }],
  'ô giá của chuyến chờ kiểm ở cuối bảng': [page => priceOf(page, 'trip-14'), ['73000000', '⏎', '74000000', '⏎'], doubtfulPrice(14),
    { at: 'ô dừng', foot: 'Hết chuyến · chưa ghi 73.000.000 (dòng 4), 74.000.000', sent: [] }],
  'hai ô phụ phí chờ kiểm liền nhau, một số âm': [page => feeOf(page, 'trip-12'), ['300000', '⏎', '-', '200000', '⏎', '400000', '⏎'], doubtful(12, 13),
    { at: 'ô dừng', foot: 'Chưa ghi 300.000 (dòng 2), −200.000 (dòng 3), 400.000', sent: [] }],
  'ô phụ phí chờ kiểm ở cuối bảng, số âm': [page => feeOf(page, 'trip-14'), ['-', '300000', '⏎', '200000', '⏎'], doubtful(14),
    { at: 'không ô nào', foot: 'Chưa ghi −300.000 (dòng 4)', sent: [] }],
  'ô phụ phí chờ kiểm, mới gõ dấu trừ': [page => feeOf(page, 'trip-12'), ['-', '⏎', '400000', '⏎'], doubtful(12),
    { at: 'trip-14 phí 1', foot: '', sent: [['trip-13', '400000']] }],
};
for (const [name, [start, keys, setup, want]] of Object.entries(DEAF)) {
  test(`chỗ sổ không nhận số, ↓ khép số như Enter: ${name}`, async () => {
    for (const key of ['Enter', 'ArrowDown']) await withPage(async ({ page, world }) => {
      await start(page).click();
      if (await page.locator('.trip-list td input').count()) await type(page, 'Escape');
      for (const step of keys) await type(page, step === '⏎' ? key : step);
      await settled(page);
      assert.deepEqual({ at: await at(page), foot: await foot(page), sent: sent(world) }, want, key);
    }, setup);
  });
}

test('chỗ sổ không nhận số, đang gõ mà ↑: số được khép lại rồi con trỏ đi như ↑ vẫn đi; ở hàng đầu và ô dừng thì đứng yên, số sau không dính vào', async () => {
  const cases = [
    ['ô giá hàng đầu', page => priceOf(page, 'trip-11'), ['72000000', 'ArrowUp', '73000000', 'ArrowUp'], doubtfulPrice(11), ['trip-11 giá', 'Chưa ghi 72.000.000 (dòng 1), 73.000.000 (dòng 1)', []]],
    ['ô phụ phí hàng đầu', page => feeOf(page, 'trip-11'), ['-', '300000', 'ArrowUp', '200000', 'ArrowUp'], doubtful(11), ['trip-11 phí 1', 'Chưa ghi −300.000 (dòng 1), 200.000 (dòng 1)', []]],
    ['ô giá giữa bảng', page => priceOf(page, 'trip-13'), ['73000000', 'ArrowUp', '72000000', 'ArrowUp'], doubtfulPrice(13), ['trip-11 giá', 'Chưa ghi 73.000.000 (dòng 3)', [['trip-12', '72000000']]]],
    ['ô dừng', page => priceOf(page, 'trip-14'), ['72000000', 'Enter', '73000000', 'ArrowUp', '74000000', 'ArrowUp'], unpriced, ['ô dừng', 'Hết chuyến · chưa ghi 73.000.000, 74.000.000', [['trip-14', '72000000']]]],
  ];
  for (const [name, start, keys, setup, want] of cases) await withPage(async ({ page, world }) => {
    await start(page).focus();
    await type(page, ...keys);
    await settled(page);
    assert.deepEqual([await at(page), await foot(page), sent(world)], want, name);
  }, setup);
});

test('chỗ sổ không nhận số: chưa gõ gì thì ↓ ↑ như trước; giữ phím ↓ chỉ khép một lần; Shift kèm mũi tên và lúc bộ gõ đang ghép chữ thì chưa khép số', async () => {
  await withPage(async ({ page }) => {
    await priceOf(page, 'trip-13').focus();
    await type(page, 'ArrowDown');
    assert.equal(await at(page), 'trip-14 giá');
    await type(page, 'ArrowUp', 'ArrowUp');
    assert.equal(await at(page), 'trip-12 giá');
  }, doubtfulPrice(13));
  await withPage(async ({ page, world }) => {
    await priceOf(page, 'trip-14').focus();
    await type(page, 'Enter', 'Escape', 'ArrowDown');
    assert.equal(await at(page), 'trip-14 giá', '↓ ở chuyến cuối, ô đã đóng');
    await type(page, '72000000', 'Enter', 'ArrowDown');
    assert.deepEqual([await at(page), await foot(page)], ['ô dừng', '']);
    await type(page, 'ArrowUp');
    assert.equal(await at(page), 'trip-14 giá');
    await type(page, 'Enter', 'Enter', '7', 'Shift+ArrowDown', 'Shift+ArrowUp');
    await page.evaluate(() => { for (const key of ['ArrowDown', 'ArrowUp']) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, isComposing: true })); });
    await type(page, '3000000');
    for (let step = 0; step < 5; step++) await page.keyboard.down('ArrowDown');
    await page.keyboard.up('ArrowDown');
    await settled(page);
    assert.deepEqual([await at(page), await foot(page), sent(world)], ['ô dừng', 'Hết chuyến · chưa ghi 73.000.000', [['trip-14', '72000000']]]);
  }, unpriced);
});
