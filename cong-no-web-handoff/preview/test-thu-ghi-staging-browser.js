const assert = require('node:assert/strict');
const { launchShared, pinDate, test } = require('./shared-browser.js');
const { withPage, todayMonth } = require('./so-khach-v7-browser-world');
const { thuGhi, DUONG_GHI } = require('../../scripts/thu-ghi-staging.js');

// Lệnh gõ thử trên bản thử (scripts/thu-ghi-staging.js) chạy với trang thật và máy chủ giả: gõ, tải lại, kiểm, gỡ; và các trường hợp lệnh
// phải dừng hoặc báo hỏng. Dữ liệu bịa, không chạm máy nào khác.
const chay = (opts, fn, setup = () => {}, trang = () => {}, sau = () => {}) => withPage(async ({ page, world }) => {
  const browser = await launchShared(), truoc = tien(world);
  const mo = { newContext: async options => { const context = await browser.newContext(options); await pinDate(context); await context.addInitScript(trang); const page = context.newPage.bind(context); context.newPage = async () => { await sau(context); return page(); }; return context; } };
  try { await fn(await thuGhi(mo, new URL(page.url()).origin, { so: 1, han: 3_000, ...opts }).catch(error => error), world, truoc); } finally { await browser.close(); }
}, world => {
  // Tháng hiện tại của test (ngày cố định ở shared-browser.js), vì lệnh bấm "Hôm nay" cho phiếu thu. Chuyến 11 có giá, chưa có phí; chuyến 12 chưa giá nên lệnh không được chọn.
  const day = { month: todayMonth, event_date: `${todayMonth.slice(0, 7)}-01`, other_fee_vnd: null }, [first] = world.trips;
  // Mỗi chuyến một danh sách khoản riêng: chung một mảng thì khoản vừa thêm nằm ở cả hai chuyến.
  Object.assign(world, { month: null, feeColumns: [4], todayMonth, realCopy: true, trips: [{ ...first, ...day, fee_lines: [], amount_vnd: first.unit_price_vnd },
    { ...first, ...day, fee_lines: [], id: 12, container: 'DEMU1234568', is_missing_price: true, unit_price_vnd: null, amount_vnd: null }] });
  setup(world);
});
const tien = world => JSON.stringify([world.trips.map(trip => [trip.unit_price_vnd, trip.amount_vnd, trip.fee_lines.map(line => line.amount_vnd)]),
  world.receipts.filter(row => row.voided_by_event == null).map(row => row.pid)]);
const lenh = world => world.requests.map(item => item.path);

test('gõ thử trọn ba việc: đạt cả, chỉ gửi lệnh trong danh sách, xong thì tiền của sổ y như trước', () => chay({}, (out, world, truoc) => {
  assert.deepEqual(out.ketQua.map(({ viec, loi }) => [viec, loi]), [['phi', []], ['gia', []], ['thu', []]]);
  assert.deepEqual(lenh(world).filter(duong => !DUONG_GHI.has(duong)), []);
  assert.deepEqual(['/api/v7/trips/fees/set', '/api/v7/trips/price', '/api/v7/receipts', '/api/v7/receipts/void'].map(duong => lenh(world).filter(item => item === duong).length), [2, 2, 1, 1]);
  assert.equal(tien(world), truoc);
}));

test('tháng cũ ẩn cột phí trống: bấm nút cột phí trống như người dùng rồi gõ', () => chay({ viec: ['phi'] }, (out, world, truoc) => {
  assert.deepEqual([out.ketQua[0].loi, lenh(world).length, tien(world)], [[], 2, truoc]);
}, world => { for (const trip of world.trips) Object.assign(trip, { month: '2026-10-01', event_date: '2026-10-05' }); }));

test('máy chủ không tự nhận là bản sao thì dừng trước khi gõ: không lệnh nào tới máy chủ', () => chay({}, (out, world) => {
  assert.deepEqual(out.ketQua.map(({ loi }) => loi.some(line => line.includes('real_copy'))), [true, true, true]);
  assert.deepEqual(lenh(world), []);
}, world => { world.realCopy = false; }));

test('máy chủ báo đã lưu mà sổ không có số: báo hỏng, không báo đạt', () => chay({ viec: ['phi'] }, out => {
  assert.ok(out.ketQua[0].loi.includes('khoản phí trong sổ không đúng số vừa gõ'), out.ketQua[0].loi.join(' | '));
  assert.ok(out.ketQua[0].loi.includes('tải lại trang thì ô phí không còn số vừa gõ'));
}, world => {   // nhận lệnh, trả lời như thường, nhưng khoản vừa thêm biến mất trước lần đọc kế
  Object.defineProperty(world.trips[0], 'fee_lines', { get: () => [], set: () => {}, enumerable: true });
}));

test('trang không gửi lệnh khi rời ô (lỗi PHI-ROI-O-01 ngày trước): báo hỏng', () => chay({ viec: ['phi'] }, (out, world) => {
  assert.ok(out.ketQua[0].loi.includes('trang gửi 0 lệnh ghi, phải đúng 1'), out.ketQua[0].loi.join(' | '));
  assert.deepEqual(lenh(world), []);
  // Phá đúng sự kiện trang dùng khi bấm ra chỗ trống (focusout, so-khach-v7-loi-dom.js) và cả blur.
}, undefined, () => { for (const loai of ['blur', 'focusout']) addEventListener(loai, event => { if (event.target?.matches?.('input')) event.stopImmediatePropagation(); }, true); }));

test('--ban-sua: trang lấy từ worktree; trang không nạp gói của worktree thì báo hỏng, không gõ', async () => {
  await chay({ viec: ['gia'], banSua: true }, out => { assert.deepEqual(out.ketQua[0].loi, []); });
  await chay({ viec: ['gia'], banSua: true }, (out, world) => {
    assert.match(out.ketQua[0].loi.join(), /không nạp so-khach-v7-pack\.js của worktree/);
    assert.deepEqual(lenh(world), []);
  }, undefined, undefined, context => context.route('**/so-khach-v7-pack.js', route => route.continue()));
});

test('trang gửi một lệnh ghi ngoài danh sách: chặn trong trình duyệt, không tới máy chủ, báo hỏng', () => chay({ viec: ['phi'] }, (out, world) => {
  assert.deepEqual(out.ketQua[0].loi, ['chặn hoặc lỗi ngoài dự kiến: /api/v7/trips/delete']);
  assert.ok(!lenh(world).includes('/api/v7/trips/delete'));
}, undefined, () => { fetch('/api/v7/trips/delete', { method: 'POST', body: JSON.stringify({ customer_id: 1, trip_id: 11 }) }).catch(() => {}); }));
