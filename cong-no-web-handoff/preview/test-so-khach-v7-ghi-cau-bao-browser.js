/* Trình duyệt (Playwright) cho GHI-CAU-BAO-01: Sổ khách gửi câu báo chặn, cách trả lời hộp hỏi phụ phí và lỗi JS về
 * /api/v7/client-log; số dài thành "#"; câu "đã xong" không gửi. Máy chủ giả, dữ liệu giả. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, settled } = require('./so-khach-v7-browser-world');

const other = (page, target) => page.locator(`td.fee-other[data-fee-target="${target}"]`);
const logs = world => (world.clientLogs ?? []).map(({ kind, text }) => [kind, text]);
const withFees = world => {
  const line = id => [{ id, fee_type_id: 7, amount_vnd: '880000', note: null }];
  Object.assign(world.trips[0], { fee_lines: line(701), other_fee_vnd: '880000', amount_vnd: '50880000' });
  world.trips.push({ ...world.trips[0], id: 12, container: 'DEMU7654321', event_date: '2026-09-16', fee_lines: line(702) });
};
async function dragCells(page, from, to) {
  const center = async locator => { await locator.scrollIntoViewIfNeeded(); const box = await locator.boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  await page.mouse.move(...await center(from));
  await page.mouse.down();
  await page.mouse.move(...await center(to), { steps: 6 });
  await page.mouse.up();
}

test('GHI-CAU-BAO-01: câu chặn Delete và hộp hỏi trả lời bằng phím Enter (nút Thôi) được ghi; không lệnh sổ nào', async () => withPage(async ({ page, world }) => {
  await other(page, 'trip:12').focus();
  await page.keyboard.press('Delete');
  await page.locator('.fee-confirm').waitFor();
  await page.waitForFunction(() => document.activeElement?.classList.contains('fee-no'));
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.fee-confirm').isHidden(), true);
  await dragCells(page, page.locator('td.editable[data-trip="11"]'), other(page, 'trip:12'));
  await page.keyboard.press('Delete');
  await page.locator('.cn-toast').waitFor();
  await settled(page);
  await page.waitForTimeout(100);
  const sent = logs(world);
  assert.deepEqual(sent.map(([kind]) => kind), ['ask', 'notice']);
  assert.equal(sent[0][1], 'Xóa 1 khoản phụ phí? → Thôi (phím)');
  assert.match(sent[1][1], /^Phím Delete chỉ xóa khoản phụ phí/);
  assert.equal(world.clientLogs[0].customer_id, 1);
  assert.equal(world.clientLogs[0].page, '/so-khach-v7-live.html');
  assert.equal(world.requests.filter(item => /\/fees\//.test(item.path)).length, 0);
}, withFees));

test('GHI-CAU-BAO-01: bấm chuột nút Xóa ghi "(chuột)"; số dài trong câu thành "#"; lỗi JS chưa bắt cũng ghi', async () => withPage(async ({ page, world }) => {
  await other(page, 'trip:12').focus();
  await page.keyboard.press('Delete');
  await page.locator('.fee-confirm').getByRole('button', { name: 'Xóa 1 khoản' }).click();
  await settled(page);
  await page.evaluate(() => window.CongNoGhiCauBao.report('notice', 'Không lưu được 2.000.000 của DEMU7654321 tháng 9/2026.'));
  // Lỗi giả qua ErrorEvent: ném lỗi thật thì withPage (bắt pageerror) đánh đỏ test.
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'thử lỗi', filename: 'http://x/so-khach-v7-pack.js?v=1', lineno: 12 })));
  await page.waitForTimeout(200);
  const sent = logs(world);
  assert.deepEqual(sent[0], ['ask', 'Xóa 1 khoản phụ phí? → Xóa 1 khoản (chuột)']);
  assert.ok(sent.some(([kind, text]) => kind === 'notice' && text === 'Không lưu được # của DEMU# tháng 9/2026.'), JSON.stringify(sent));
  assert.ok(sent.some(([kind, text]) => kind === 'js' && text === 'thử lỗi @ so-khach-v7-pack.js:12'), JSON.stringify(sent));
  assert.ok(!sent.some(([, text]) => /^Đã /.test(text)), 'câu đã xong không gửi');
}, withFees));
