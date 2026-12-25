/* Trình duyệt (Playwright): cấn trừ từ sổ khác mà mất kết nối thì chỉ được ghi một lần (CT-2SO). Khung Ghi phiếu thu theo đúng lệnh của
 * nó tới khi biết kết quả, dù Thử lại ở khung hay ở đầu sổ. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, withPage, posts, settled, viewMonth, leaving } = require('./so-khach-v7-browser-world');

const viDate = iso => iso.split('-').reverse().join('/');
const day = `${clock.slice(0, 7)}-01`;
const drawer = page => page.locator('.entry-drawer');
const note = page => drawer(page).locator('.entry-offset-note');
const notice = page => page.locator('.live-notice');
const topRetry = page => page.locator('.retry-command');

/* Hai sổ: sổ đang mở (world, mã 1) và sổ dư tiền (mã 2). Như sokhach._begin_offset: khóa lệnh đã có thì trả lại đúng kết quả đã lưu, trước cả
 * khi so phiên bản; cùng khóa mà khác nội dung là IDEMPOTENCY_CONFLICT. `srv.plan`: các lượt gửi sắp tới, mỗi lượt một mục (hết thì như thường):
 *   'mat-sau'   máy chủ ghi xong rồi mới mất câu trả lời;   'mat-truoc'  lệnh không tới máy chủ;
 *   { status, body }  trả thẳng câu này, không ghi;          { cho }      chờ promise rồi mới xử lý như thường. */
async function offsetServer(page, world) {
  const srv = { source: { version: 5, outstanding: -100000000n }, plan: [], keys: [], saved: new Map(), pairs: [] };
  const live = () => srv.pairs.filter(pair => !pair.voided);
  Object.assign(srv, { live, amounts: () => live().map(pair => String(pair.amount)), distinct: () => new Set(srv.keys).size });
  const stale = { status: 409, body: { error: 'STALE_LEDGER', message: 'Sổ đã thay đổi. Tải lại rồi thử tiếp.' } };
  const bump = () => { world.version += 1; srv.source.version += 1; };
  function run(path, body) {
    const { idempotency_key: key, target_version, source_version, expected_version, other_version, ...payload } = body;
    const text = JSON.stringify([path, payload]), had = srv.saved.get(key);
    if (had) return had.text === text ? had.answer : { status: 409, body: { error: 'IDEMPOTENCY_CONFLICT', message: 'x' } };
    if ((target_version ?? expected_version) !== world.version || (source_version ?? other_version) !== srv.source.version) return stale;
    let answer;
    if (path === '/api/v7/offsets') {
      const amount = BigInt(body.amount_vnd), credit = -srv.source.outstanding;
      if (amount > credit) return { status: 422, body: { error: 'OFFSET_EXCEEDS_CREDIT', message: 'x', available_credit_vnd: String(credit) } };
      const id = srv.pairs.length + 1, pid = `PH-${String(world.receipts.length + 21).padStart(3, '0')}`, sourcePid = `PH-${String(id + 12).padStart(3, '0')}`;
      srv.pairs.push({ id, amount, pid, sourcePid, date: body.date });
      world.receipts.push({ id: 700 + id, pid, date: body.date, method: 'CẤN TRỪ', amount_vnd: body.amount_vnd, reference: null, voided_by_event: null, void_reason: null,
        offset_pair_id: id, counterparty_customer_id: 2, counterparty_name: 'Khách Thử Hai',
        allocations: [{ id: 700 + id, month: `${body.date.slice(0, 7)}-01`, kind: 'debt', amount_vnd: body.amount_vnd, superseded_by_event: null }] });
      world.total = String(BigInt(world.total) - amount);
      srv.source.outstanding += amount;
      bump();
      answer = { status: 200, body: { offset_pair_id: id, source_customer_id: 2, target_customer_id: 1, source_version: srv.source.version, target_version: world.version,
        source_pid: sourcePid, target_pid: pid, target_receipt: { overpayment_vnd: '0' } } };
    } else {
      const pair = srv.pairs.find(item => item.id === body.offset_pair_id), receipt = world.receipts.find(item => item.offset_pair_id === pair.id);
      if (path.endsWith('/void')) {
        if (pair.voided) return { status: 409, body: { error: 'OFFSET_ALREADY_VOID', message: 'Cặp cấn trừ này đã hủy.' } };
        pair.voided = true;
        Object.assign(receipt, { voided_by_event: 90, voided_on: clock, void_reason: body.reason });
      } else { pair.date = body.date; receipt.date = body.date; }
      bump();
      answer = { status: 200, body: { offset_pair_id: pair.id, source_customer_id: 2, target_customer_id: 1, source_version: srv.source.version, target_version: world.version } };
    }
    srv.saved.set(key, { text, answer });
    return answer;
  }
  const json = ({ status, body }) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/v7/offset-sources?*', route => route.fulfill(json({ status: 200, body: { sources: srv.source.outstanding < 0n ? [{ customer_id: 2, name: 'Khách Thử Hai',
    commodity: 'sầu riêng', version: srv.source.version, outstanding_vnd: String(srv.source.outstanding), available_credit_vnd: String(-srv.source.outstanding) }] : [] } })));
  // Sổ bên kia, đọc trước khi hủy hay đổi ngày cả cặp.
  await page.route('**/api/v7/ledger?customer=2*', route => route.fulfill(json({ status: 200, body: { customer_id: 2, version: srv.source.version, receipts: [],
    outgoing_offsets: srv.pairs.map(pair => ({ offset_pair_id: pair.id, pid: pair.sourcePid, date: pair.date, amount_vnd: String(-pair.amount) })) } })));
  await page.route(/\/api\/v7\/offsets(\/(void|date))?$/, async route => {
    const body = JSON.parse(route.request().postData()), path = new URL(route.request().url()).pathname, plan = srv.plan.shift();
    srv.keys.push(body.idempotency_key);
    if (plan === 'mat-truoc') return route.abort('failed');
    if (plan?.status) return route.fulfill(json(plan));
    if (plan?.cho) await plan.cho;
    const answer = run(path, body);
    return plan === 'mat-sau' ? route.abort('failed') : route.fulfill(json(answer));
  });
  return srv;
}

const withOffsets = (fn, setup = () => {}) => withPage(async ({ page, world, shot }) => fn({ page, world, shot, srv: await offsetServer(page, world) }), world => { world.total = '50000000'; setup(world); });

async function openEntry(page) { if (await drawer(page).isHidden()) await page.locator('.entry-open').click(); }
async function pick(page) {
  await page.locator('.offset-source-select').click();
  await page.locator('.offset-option', { hasText: 'Khách Thử Hai' }).click();
}
// Điền khung và bấm Xem lại: hộp hỏi hiện.
async function fill(page, amount = '20.000.000') {
  await openEntry(page);
  await page.locator('.entry-more > summary').click();
  await page.locator('.entry-offset').click();
  await page.locator('.receipt-date').fill(viDate(day));
  await page.locator('.receipt-amount').fill(amount);
  await pick(page);
  await page.locator('.receipt-amount').press('Enter');
  await page.locator('.offset-confirm').waitFor();
}
async function confirm(page) {
  await page.locator('.offset-confirm').click();
  await page.waitForFunction(() => !document.querySelector('.offset-dialog'));
  await settled(page);
}
// Ghi cấn trừ mà mất kết nối: khung phải nói chưa rõ.
async function lose(page, srv, how = 'mat-sau', amount) {
  srv.plan.push(how);
  await fill(page, amount);
  await confirm(page);
  await note(page).filter({ hasText: 'Chưa rõ cấn trừ đã lưu chưa' }).waitFor({ timeout: 3000 });
}
// Như câu trả lời đầu về bình thường: khung về trống và đóng, câu báo có mã phiếu hai sổ.
async function assertSaved(page, srv) {
  await notice(page).filter({ hasText: /^Đã ghi PH-\d+: cấn trừ 20\.000\.000 từ sổ Khách Thử Hai · sầu riêng \(phiếu PH-\d+\)\. Sổ đó còn −80\.000\.000\.$/ }).waitFor({ timeout: 3000 });
  await settled(page);
  assert.equal(await drawer(page).isHidden(), true);
  assert.equal(await topRetry(page).count(), 0);
  assert.deepEqual(srv.amounts(), ['20000000'], 'đúng một cặp cấn trừ');
  await openEntry(page);
  assert.equal(await page.locator('.receipt-amount').inputValue(), '');
  assert.equal(await page.locator('.offset-source-row').count(), 0);
  assert.equal(await note(page).count(), 0);
  assert.equal(await drawer(page).locator('.entry-kept').isHidden(), true);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('receipt-amount')), true, 'ô nhập đã mở khóa');
}

for (const how of ['mat-sau', 'mat-truoc']) for (const from of ['khung', 'đầu sổ']) {
  test(`mất kết nối (${how === 'mat-sau' ? 'máy chủ đã ghi' : 'lệnh chưa tới máy chủ'}), Thử lại ở ${from}: đúng một cặp, khung về trống như ghi xong lần đầu`, async () => withOffsets(async ({ page, srv, shot }) => {
    // Màn thấp của PC và điện thoại: câu báo và nút Thử lại phải thấy ngay, không phải cuộn.
    await page.setViewportSize(from === 'khung' ? { width: 1280, height: 560 } : { width: 390, height: 740 });
    await lose(page, srv, how);
    assert.equal(await drawer(page).isVisible(), true);
    assert.equal(await page.locator('.receipt-amount').inputValue(), '20.000.000');
    assert.equal(await page.locator('.receipt-date').inputValue(), viDate(day));
    assert.match(await page.locator('.offset-source-select').innerText(), /Khách Thử Hai/);
    assert.match(await note(page).innerText(), /không bị ghi hai lần/);
    assert.equal(await drawer(page).locator('.entry-retry').evaluate(node => { const { x, y, width, height } = node.getBoundingClientRect(); return document.elementFromPoint(x + width / 2, y + height / 2) === node; }), true);
    await shot(`can-tru-chua-ro-${from === 'khung' ? 'pc' : 'dien-thoai'}`);
    if (from === 'khung') await note(page).getByRole('button', { name: 'Thử lại' }).click();
    else { await drawer(page).locator('.entry-close').click(); await topRetry(page).click(); }
    await assertSaved(page, srv);
    assert.equal(srv.distinct(), 1, 'cùng một khóa lệnh');
  }));
}

test('chưa rõ kết quả: không sửa ô, không mở hộp hỏi, không gửi lệnh nào khác; đóng rồi mở lại vẫn vậy', async () => withOffsets(async ({ page, world, srv }) => {
  await lose(page, srv);
  const typed = async () => [await page.locator('.receipt-amount').inputValue(), await page.locator('.receipt-date').inputValue(), await page.locator('.offset-source-select').innerText()];
  const before = await typed();
  const press = async () => {
    // Chuột bấm đúng chỗ ô (ô khóa không nhận), phím gõ vào nơi đang có tiêu điểm trừ nút Thử lại.
    for (const selector of ['.receipt-amount', '.receipt-date', '.offset-source-select', '.entry-methods label:first-child', '.entry-today', '.entry-more > summary']) {
      const at = await drawer(page).locator(selector).boundingBox();
      await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
      await page.keyboard.type('9');
      assert.equal(await page.locator('.offset-picker').count(), 0);
    }
    for (let i = 0; i < 3; i++) await drawer(page).locator('.entry-next').click();
    await drawer(page).locator('.entry-next').dblclick();
    assert.equal(await page.locator('.offset-dialog').count(), 0);
    assert.equal(await drawer(page).locator('.entry-review').isHidden(), true);
    assert.match(await note(page).innerText(), /Bấm Thử lại .* trước khi sửa hay ghi phiếu khác/);
    assert.equal(await note(page).count(), 1);
    assert.deepEqual(await typed(), before);
    assert.equal(await drawer(page).locator('.entry-clear').isHidden(), true, 'không cho xóa nháp của lệnh chưa rõ');
  };
  await press();
  await drawer(page).locator('.entry-close').click();
  await openEntry(page);
  assert.equal(await drawer(page).locator('.entry-kept').isHidden(), true, 'chưa rõ đã ghi chưa thì không nói "Nháp chưa ghi"');
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'entry-retry');
  await press();
  await settled(page);
  assert.equal(srv.keys.length, 1);
  assert.equal(posts(world).length, 0);
  await drawer(page).locator('.entry-retry').dblclick();   // bấm đúp Thử lại
  await assertSaved(page, srv);
  assert.equal(srv.distinct(), 1);
}));

test('Enter nhiều lần ngay sau khi mất kết nối chỉ là Thử lại đúng lệnh đó', async () => withOffsets(async ({ page, srv }) => {
  await lose(page, srv);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
  await assertSaved(page, srv);
  assert.equal(srv.distinct(), 1);
}));

test('Thử lại mà vẫn mất kết nối, rồi máy chủ báo chưa rõ: khung giữ nguyên, nút bấm lại được, vẫn một khóa', async () => withOffsets(async ({ page, srv }) => {
  await lose(page, srv);
  srv.plan.push('mat-truoc', { status: 503, body: { error: 'RESULT_UNKNOWN', message: 'Chưa rõ lệnh đã lưu.' } });
  for (const sent of [2, 3]) {
    await drawer(page).locator('.entry-retry').click();
    await settled(page);
    assert.equal(srv.keys.length, sent);
    assert.match(await note(page).innerText(), /Chưa rõ cấn trừ đã lưu chưa/);
    assert.equal(await page.locator('.receipt-amount').inputValue(), '20.000.000');
  }
  await drawer(page).locator('.entry-retry').click();
  await assertSaved(page, srv);
  assert.equal(srv.distinct(), 1);
}));

test('Thử lại ở đầu sổ, mở lại khung trong lúc chờ: câu trả lời về thì khung đang mở về trống và đóng', async () => withOffsets(async ({ page, srv }) => {
  await lose(page, srv);
  let release;
  srv.plan.push({ cho: new Promise(done => { release = done; }) });
  await drawer(page).locator('.entry-close').click();
  await topRetry(page).click();
  await openEntry(page);
  assert.equal(await note(page).count(), 1);
  release();
  await assertSaved(page, srv);
  assert.equal(srv.distinct(), 1);
}));

test('Thử lại bị từ chối vì sổ kia vừa đổi: nêu lý do, giữ chữ đã gõ, số dư sổ kia đọc lại, ghi lại là lệnh mới', async () => withOffsets(async ({ page, srv, shot }) => {
  await lose(page, srv, 'mat-truoc');
  Object.assign(srv.source, { version: 9, outstanding: -70000000n });
  await drawer(page).locator('.entry-retry').click();
  await note(page).filter({ hasText: 'Cấn trừ vừa gửi không ghi được' }).waitFor();
  await settled(page);
  assert.match(await note(page).innerText(), /sổ vừa thay đổi/);
  assert.equal(await note(page).getByRole('button').count(), 0);
  assert.equal(await page.locator('.receipt-amount').inputValue(), '20.000.000');
  assert.equal(await page.locator('.receipt-date').inputValue(), viDate(day));
  await page.locator('.offset-source-select', { hasText: '−70.000.000' }).waitFor();
  await shot('can-tru-bi-tu-choi');
  assert.deepEqual(srv.amounts(), []);
  await pick(page);   // chọn lại sổ sau lúc chờ
  await page.locator('.receipt-amount').press('Enter');
  await page.locator('.offset-confirm').waitFor();
  assert.equal(await note(page).count(), 0, 'câu cũ tắt khi xem lại');
  await confirm(page);
  await notice(page).filter({ hasText: /^Đã ghi PH-/ }).waitFor();
  assert.deepEqual(srv.amounts(), ['20000000']);
  assert.equal(srv.distinct(), 2);
}));

test('bị từ chối khi Thử lại ở đầu sổ lúc khung đóng: mở khung thấy lý do và chữ đã gõ; ghi lại không cần chọn lại sổ', async () => withOffsets(async ({ page, srv }) => {
  await lose(page, srv, 'mat-truoc');
  srv.plan.push({ status: 422, body: { error: 'OFFSET_EXCEEDS_CREDIT', message: 'x', available_credit_vnd: '4000000' } });
  await drawer(page).locator('.entry-close').click();
  srv.source.version = 8;
  await topRetry(page).click();
  await settled(page);
  assert.equal(await drawer(page).isHidden(), true, 'khung đang đóng thì không tự mở');
  assert.equal(await leaving(page), true, 'đóng khung lúc tưởng đã gửi: đóng tab thì hỏi');
  await openEntry(page);
  assert.match(await note(page).innerText(), /Cấn trừ vừa gửi không ghi được: Sổ lấy tiền chỉ còn dư 4\.000\.000/);
  assert.equal(await drawer(page).locator('.entry-kept').innerText(), 'Nháp chưa ghi');
  assert.equal(await page.locator('.receipt-amount').inputValue(), '20.000.000');
  await page.locator('.receipt-amount').press('Enter');
  await confirm(page);
  await assertSaved(page, srv);
  assert.equal(srv.distinct(), 2);
}));

test('Thử lại bị từ chối bằng mã lạ, không nói được lệnh trước đã ghi chưa: không bảo là chưa ghi, xóa số khỏi khung', async () => withOffsets(async ({ page, srv }) => {
  await lose(page, srv);
  srv.plan.push({ status: 409, body: { error: 'MA_LA', message: 'Mã chưa có câu riêng.' } });
  await drawer(page).locator('.entry-retry').click();
  await note(page).filter({ hasText: 'Chưa biết kết quả cấn trừ vừa gửi' }).waitFor();
  assert.match(await note(page).innerText(), /Kiểm tra danh sách phiếu thu/);
  assert.doesNotMatch(await note(page).innerText(), /không ghi được/);
  assert.equal(await page.locator('.receipt-amount').inputValue(), '');
  assert.equal(await page.locator('.offset-source-row').count(), 0);
  assert.deepEqual(srv.amounts(), ['20000000']);
}));

// Đã lưu mà sổ không đọc lại được: màn còn nợ cũ, câu báo phải nói ra.
const OLD = ' Chưa tải lại được sổ nên màn còn số cũ. Tải lại trang rồi kiểm tra.';
const unreadable = page => page.route(url => url.pathname === '/api/v7/ledger' && url.searchParams.get('customer') === '1',
  route => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
for (const first of [true, false]) test(`${first ? 'ghi xong ngay lần đầu' : 'Thử lại xong'} mà không tải lại được sổ: câu báo có mã phiếu và nói màn còn số cũ`, async () => withOffsets(async ({ page, srv }) => {
  if (first) { await fill(page); await unreadable(page); await confirm(page); } else {
    await lose(page, srv);
    await unreadable(page);
    await drawer(page).locator('.entry-retry').click();
  }
  await notice(page).filter({ hasText: /^Đã ghi PH-/ }).waitFor();
  assert.equal((await notice(page).innerText()).trim(), `Đã ghi PH-021: cấn trừ 20.000.000 từ sổ Khách Thử Hai · sầu riêng (phiếu PH-013). Sổ đó còn −80.000.000.${OLD}`);
  assert.equal(await drawer(page).isHidden(), true);
  assert.deepEqual(srv.amounts(), ['20000000']);
}));

test('Thử lại ở đầu sổ xong lúc hộp Sửa phiếu thu đang mở: hộp đó ở lại, trang phía sau vẫn khóa cuộn', async () => withOffsets(async ({ page, srv }) => {
  await viewMonth(page, day);
  await lose(page, srv);
  let release;
  srv.plan.push({ cho: new Promise(done => { release = done; }) });
  await drawer(page).locator('.entry-close').click();
  await topRetry(page).click();
  await page.locator('.row-more[data-more="receipt:PH-009"]').click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Chỉnh sửa' }).click();
  await page.locator('.edit-receipt .receipt-amount').fill('8.000.000');
  release();
  await notice(page).filter({ hasText: /^Đã ghi PH-/ }).waitFor();
  await settled(page);
  const locked = () => page.evaluate(() => document.documentElement.classList.contains('cn-dialog-open'));
  assert.equal(await page.locator('.edit-receipt .receipt-amount').inputValue(), '8.000.000');
  assert.equal(await locked(), true);
  await page.locator('.edit-receipt').getByRole('button', { name: 'Thôi' }).click();
  await page.locator('.edit-receipt').waitFor({ state: 'detached' });
  assert.equal(await locked(), false);
  assert.deepEqual(srv.amounts(), ['20000000']);
}, world => world.receipts.push({ id: 9, pid: 'PH-009', date: day, method: 'THU TIỀN', amount_vnd: '7000000', reference: null, voided_by_event: null, void_reason: null,
  allocations: [{ id: 9, month: day, kind: 'debt', amount_vnd: '7000000', superseded_by_event: null }] })));

test('phiếu thu thường ghi ngay sau khi Thử lại xong: một cặp cấn trừ, một phiếu', async () => withOffsets(async ({ page, world, srv }) => {
  await lose(page, srv);
  await drawer(page).locator('.entry-retry').click();
  await assertSaved(page, srv);
  await page.locator('.receipt-amount').fill('3.000.000');
  await page.locator('.receipt-date').fill(viDate(clock));
  await page.locator('.receipt-amount').press('Enter');
  await drawer(page).locator('.receipt-save').click();
  await page.locator('.saved-strip').waitFor();
  await settled(page);
  assert.deepEqual(posts(world).map(([path, body]) => [path, body.method, body.amount_vnd]), [['/api/v7/receipts', 'THU TIỀN', '3000000']]);
  assert.deepEqual(srv.amounts(), ['20000000']);
}));

test('đang gửi thì khóa cả Thôi: không quay về sửa số khi chưa biết kết quả', async () => withOffsets(async ({ page, srv }) => {
  let release;
  srv.plan.push({ cho: new Promise(done => { release = done; }) });
  await fill(page);
  await page.locator('.offset-confirm').click();
  await page.waitForFunction(() => document.querySelector('.offset-confirm').disabled);
  assert.equal(await page.locator('.offset-back').isDisabled(), true);
  release();
  await assertSaved(page, srv);
}));

// Một cặp đã ghi, để hủy hoặc đổi ngày.
async function recorded(page) {
  await fill(page);
  await confirm(page);
  await notice(page).filter({ hasText: /^Đã ghi PH-/ }).waitFor();
  await viewMonth(page, day);
}

test('hủy cấn trừ mà mất kết nối: dòng hủy nói chưa rõ; Thử lại xong thì báo đã hủy ở cả hai sổ', async () => withOffsets(async ({ page, srv }) => {
  await recorded(page);
  await page.locator('.row-more[data-pair]').last().click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Hủy cấn trừ…' }).click();
  await page.locator('.offset-void-reason').fill('nhập nhầm');
  srv.plan.push('mat-sau');
  await page.locator('.confirm-offset-void').click();
  await page.locator('.offset-void-error').filter({ hasText: 'Chưa rõ đã hủy chưa' }).waitFor({ timeout: 3000 });
  await topRetry(page).click();
  await notice(page).filter({ hasText: /^Đã hủy cấn trừ ở cả hai sổ\.$/ }).waitFor({ timeout: 3000 });
  assert.equal(await page.locator('.offset-void-prompt').count(), 0);
  assert.deepEqual(srv.amounts(), []);
  assert.equal(srv.distinct(), 2, 'một khóa ghi, một khóa hủy');
}));

test('hủy cấn trừ, Thử lại xong mà không tải lại được sổ: câu báo nói màn còn số cũ', async () => withOffsets(async ({ page, srv }) => {
  await recorded(page);
  await page.locator('.row-more[data-pair]').last().click();
  await page.locator('.cn-menu').getByRole('menuitem', { name: 'Hủy cấn trừ…' }).click();
  await page.locator('.offset-void-reason').fill('nhập nhầm');
  srv.plan.push('mat-sau');
  await page.locator('.confirm-offset-void').click();
  await page.locator('.offset-void-error').filter({ hasText: 'Chưa rõ đã hủy chưa' }).waitFor();
  await unreadable(page);
  await topRetry(page).click();
  await notice(page).filter({ hasText: /^Đã hủy cấn trừ/ }).waitFor();
  assert.equal((await notice(page).innerText()).trim(), `Đã hủy cấn trừ ở cả hai sổ.${OLD}`);
}));

test('đổi ngày cấn trừ mà mất kết nối: Thử lại xong thì báo đã đổi ở cả hai sổ', async () => withOffsets(async ({ page, srv }) => {
  await recorded(page);
  const cell = page.locator('td.receipt[data-field="date"][data-pair]');
  await cell.click();
  await cell.locator('input').fill(viDate(`${clock.slice(0, 7)}-02`));
  srv.plan.push('mat-sau');
  await cell.locator('input').press('Enter');
  await topRetry(page).click();
  await notice(page).filter({ hasText: /Đã đổi ngày cấn trừ PH-021 sang .* ở cả hai sổ/ }).waitFor({ timeout: 3000 });
  assert.deepEqual(srv.pairs.map(pair => pair.date), [`${clock.slice(0, 7)}-02`]);
  assert.equal(srv.distinct(), 2);
}));
