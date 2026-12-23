// Lịch sử ghi sổ (LICH-SU-GHI-SO-01, trước là tab Đã làm của Việc cần làm theo HOAT-DONG-01): mọi lần ghi vào sổ theo ngày, cho
// mọi người. Dữ liệu giả, cùng hình dạng GET /api/v7/activity.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

const empty = day => ({ day, today: '2026-11-06', prev_day: '2026-11-03', next_day: '2026-11-06', total: 0, events: [], trips: [], receipts: [], legacy_rows: [], fee_types: [] });
const activityDays = {
  '2026-11-06': { day: '2026-11-06', today: '2026-11-06', prev_day: '2026-11-03', next_day: null, total: 4,
    events: [
      { id: 31, customer_id: 3, customer: 'Mẫu Phú Gia', kind: 'receipt', actor: 'ke.toan@example.test', actor_name: 'Kế toán', at: '2026-11-06T03:40:00+00:00', before: {},
        after: { pid: 'PH-008', date: '2026-11-06', method: 'CK', amount_vnd: '2000000', allocations: [] } },
      { id: 30, customer_id: 1, customer: 'Mẫu An Phát', kind: 'receipt', actor: 'thu.ke@example.test', actor_name: 'Thu', at: '2026-11-06T03:20:00+00:00', before: {},
        after: { pid: 'PH-007', date: '2026-11-05', method: 'CK', amount_vnd: '5000000', allocations: [] } },
      { id: 29, customer_id: 3, customer: 'Mẫu Phú Gia', kind: 'price_edit', actor: 'may-theo-bang-gia', actor_name: 'Máy (theo bảng giá)', at: '2026-11-06T02:50:00+00:00',
        before: { price: { trip_id: 41, unit_price_vnd: null, other_fee_vnd: null } }, after: { price: { trip_id: 41, unit_price_vnd: '42000000', other_fee_vnd: null } } },
      { id: 28, customer_id: 1, customer: 'Mẫu An Phát', kind: 'paste', actor: 'may-theo-sheet', actor_name: 'Máy (theo Sheet)', at: '2026-11-06T02:05:00+00:00', before: {},
        after: { trips: [{ trip_id: 40, container: 'MAUU0000002', event_date: '2026-11-05', unitPriceVnd: null, status: 'confirmed', note: 'Chuyến đồng bộ' }, { trip_id: 42, container: 'MAUU0000004', event_date: '2026-11-05', unitPriceVnd: null, status: 'confirmed', note: 'Chuyến đồng bộ' }] } }],
    trips: [{ id: 40, container: 'MAUU0000002' }, { id: 42, container: 'MAUU0000004' }, { id: 41, container: 'MAUU0000003' }], receipts: [], legacy_rows: [], fee_types: [] },
  '2026-11-03': { day: '2026-11-03', today: '2026-11-06', prev_day: null, next_day: '2026-11-06', total: 1,
    events: [{ id: 5, customer_id: 7, customer: 'Mẫu Đông Á', kind: 'void', actor: 'ke.toan@example.test', actor_name: 'Kế toán', at: '2026-11-03T08:00:00+00:00',
      before: { pid: 'PH-002', amount_vnd: '1000000' }, after: { pid: 'PH-002', void_reason: 'ghi trùng' } }],
    trips: [], receipts: [], legacy_rows: [], fee_types: [] },
};

function serverFor(opts = {}) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (url.pathname.startsWith('/api/v7/presence')) return send(200, { people: [] });
    if (url.pathname === '/api/v7/activity') {
      const day = url.searchParams.get('day') ?? '2026-11-06';
      opts.asked?.push(day);
      return opts.status ? send(opts.status, {}) : send(200, (opts.days ?? activityDays)[day] ?? empty(day));
    }
    if (url.pathname === '/api/v7/customers') return send(200, { customers: [] });
    if (url.pathname.startsWith('/api/')) return send(404, {});
    const file = path.join(__dirname, path.basename(url.pathname));
    if (!fs.existsSync(file)) return send(404, {});
    const type = file.endsWith('.html') ? 'text/html; charset=utf-8' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    const body = fs.readFileSync(file, 'utf8');
    res.writeHead(200, { 'Content-Type': type });
    // QUYEN-01: máy chủ thật gắn data-role="user" vào <html> cho login không phải quản lý.
    res.end(opts.role === 'user' && type.startsWith('text/html') ? body.replace('<html lang="vi"', '<html lang="vi" data-role="user"') : body);
  });
}
async function withPage(opts, fn, { width = 1280, height = 560, search = '' } = {}) {
  const server = serverFor(opts);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-11-06T10:45:00+07:00'));
    await page.goto(`http://127.0.0.1:${server.address().port}/lich-su-ghi-so.html${search}`);
    await fn(page);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
}
const rows = page => page.locator('.act-table tbody tr:not(.act-group-head,.act-more)');
const chipTexts = async page => (await page.locator('[data-act-filter]').allInnerTexts()).map(text => text.replace(/\s+/g, ' '));

if (process.argv.includes('--preview')) {
  const port = Number(process.env.UX_PREVIEW_PORT ?? 18769);
  serverFor({}).listen(port, '127.0.0.1', () => process.stdout.write(`Fixture preview: http://127.0.0.1:${port}/lich-su-ghi-so.html\n`));
} else {
  // XOA-PHI-MOT-LENH-01: một lần xóa phụ phí nhiều chuyến là một dòng; mở ra thấy đủ từng khoản, tìm được số cont nằm trong phần gập.
  test('xóa phụ phí nhiều chuyến: một dòng ghi số khoản và tổng, danh sách đủ gập sẵn, ô tìm thấy cont trong danh sách', async () => {
    const ids = [1, 2, 3, 4, 5, 6, 7], fees = id => [{ id: 100 + id, fee_type_id: 7, amount_vnd: '150000', note: null }];
    const wiped = { ...activityDays['2026-11-06'], total: 1, trips: ids.map(id => ({ id, container: `MAUU100000${id}` })), fee_types: [{ id: 7, name: 'Neo' }],
      events: [{ id: 90, customer_id: 1, customer: 'Mẫu An Phát', kind: 'void_trip_fee', actor: 'thu.ke@example.test', actor_name: 'Thu', at: '2026-11-06T03:20:00+00:00',
        before: { batch_count: 7, targets: ids.map(id => ({ trip_id: id, fee_lines: fees(id) })) },
        after: { batch_count: 7, targets: ids.map(id => ({ trip_id: id, fee_lines: [] })) } }] };
    await withPage({ days: { ...activityDays, '2026-11-06': wiped } }, async page => {
      const cell = page.locator('.act-what').first();
      await cell.waitFor();
      assert.equal((await cell.innerText()).trim(), '7 khoản ở 7 chuyến, tổng 1.050.000\nXem 7 chuyến');
      await page.keyboard.press('Tab');   // bàn phím tới được, viền thấy được, Enter mở
      for (let i = 0; i < 40 && !await cell.locator('summary').evaluate(node => node === document.activeElement); i += 1) await page.keyboard.press('Tab');
      assert.equal(await cell.locator('summary').evaluate(node => getComputedStyle(node).outlineStyle), 'solid');
      await page.keyboard.press('Enter');
      assert.deepEqual(await cell.locator('li').allInnerTexts(), ids.map(id => `MAUU100000${id}: Neo 150.000 → —`));
      await page.locator('#find').fill('MAUU1000007');
      await page.waitForFunction(() => document.querySelector('.act-what .cn-rest'));
      assert.equal(await rows(page).count(), 1);
    });
  });
  test('hôm nay: bảng chia nhóm, câu như Lịch sử của sổ, Mở sổ; lọc máy và từng người; mục menu sáng; lọt khung 1280×560', async () => withPage({}, async page => {
    await page.locator('.act-table').waitFor();
    assert.equal(await page.title(), 'Công nợ HTH · Lịch sử ghi sổ');
    assert.equal((await page.locator('.app-nav nav a.active').innerText()).split('\n')[0], 'Lịch sử');   // nhãn menu ngắn để tám mục lọt khung 560; tên đủ ở tiêu đề trang
    assert.deepEqual((await page.locator('.act-table thead th').allInnerTexts()).slice(0, 6), ['Sổ', 'Giờ', 'Người làm', 'Việc', 'Chi tiết', 'Ghi chú']);
    assert.deepEqual((await page.locator('.act-group-title').allInnerTexts()).map(text => text.replace(/\s+/g, ' ')), ['Chuyến 1', 'Thu tiền 2', 'Giá và phụ phí 1']);
    const cells = async group => page.locator(`[data-act-group="${group}"] tr:not(.act-group-head)`).first().locator('td,th').allInnerTexts();
    assert.deepEqual((await cells('chuyen')).slice(0, 6), ['Mẫu An Phát', '09:05', 'Máy', 'Dán lô chuyến', '2 chuyến: MAUU0000002 (05/11/2026) · MAUU0000004 (05/11/2026)', 'Chuyến đồng bộ']);
    assert.deepEqual((await cells('thu')).slice(0, 4), ['Mẫu Phú Gia', '10:40', 'Kế toán', 'Ghi phiếu thu']);
    assert.deepEqual((await cells('gia')).slice(0, 5), ['Mẫu Phú Gia', '09:50', 'Máy', 'Sửa giá', 'Chuyến MAUU0000003 · Đơn giá: — → 42.000.000']);
    assert.equal(await page.locator('.act-table a').first().getAttribute('href'), '/so-khach-v7-live.html?customer=1');
    // Máy theo Sheet và máy theo bảng giá cùng là "Máy"; mỗi người một nút, nhiều việc lên trước rồi theo tên.
    assert.deepEqual(await chipTexts(page), ['Tất cả 4', 'Máy 2', 'Kế toán 1', 'Thu 1']);
    assert.equal(await page.locator('[data-act-day]', { hasText: 'Sau' }).isDisabled(), true, 'hôm nay không có ngày sau');
    assert.match(await page.locator('#as-of').innerText(), /^Cập nhật \d\d:\d\d$/);
    // Khung thấy thật: thanh ngày và nhóm đầu nằm trong màn.
    assert.ok((await rows(page).first().boundingBox()).y + 30 <= 560);
    const last = await page.locator('.app-nav nav a').last().boundingBox();
    assert.ok(last.y + last.height <= 560, `mục cuối menu ra ngoài khung 560: ${last.y + last.height}`);

    await page.locator('[data-act-filter="nguoi:thu.ke@example.test"]').click();
    assert.equal(await rows(page).count(), 1);
    assert.match(await rows(page).innerText(), /Mẫu An Phát[\s\S]*Thu[\s\S]*PH-007/);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.actFilter), 'nguoi:thu.ke@example.test', 'vẽ lại vẫn giữ tiêu điểm ở nút vừa bấm');
    await page.locator('[data-act-filter="may"]').click();
    assert.equal(await rows(page).count(), 2);
    await page.locator('[data-act-filter="all"]').click();
    assert.equal(await rows(page).count(), 4);
    assert.equal(await page.locator('.ls-note').count(), 0, 'không lọc, không tìm, ngày tải đủ thì không có dòng số kết quả');
  }));

  // LS-01 (audit 17/12/2026): máy lặp cùng một việc thì gom, việc của người luôn hiện đủ; tìm thì không gom.
  test('LS-01: việc máy lặp lại gom sau ba dòng kèm số việc và khoảng giờ, việc của người không gom; tìm theo tên sổ bỏ dấu, theo số cont; giữ web nói rõ ô nào', async () => {
    const day = '2026-11-06', at = minute => `2026-11-06T02:${String(minute).padStart(2, '0')}:00+00:00`;
    const paste = (id, actor, minute) => ({ id, customer_id: id % 2 ? 1 : 3, customer: id % 2 ? 'Mẫu An Phát' : 'Mẫu Phú Gia', kind: 'paste', actor, actor_name: 'Lan', at: at(minute), before: {},
      after: { trips: [{ trip_id: id, container: `MAUU00000${id}`, event_date: '2026-11-05', unitPriceVnd: null, status: 'confirmed' }] } });
    const kept = (id, field, value) => ({ id, customer_id: 1, customer: 'Mẫu An Phát', kind: 'sheet_conflict_resolved', actor: 'thu.ke@example.test', actor_name: 'Thu', at: at(1),
      before: { field, value }, after: { field, target_value: value, decision: 'keep_web' } });
    const events = [...[20, 19, 18, 17, 16, 15, 14].map(id => paste(id, 'may-theo-sheet', id)), paste(13, 'lan@example.test', 13), paste(12, 'lan@example.test', 12),
      kept(11, 'container', 'MAUU0000099'), kept(10, 'task_source', { scope: 'price' })];
    await withPage({ days: { [day]: { ...empty(day), prev_day: null, next_day: null, total: events.length, events } } }, async page => {
      await page.locator('.act-table').waitFor();
      const trips = page.locator('[data-act-group="chuyen"]'), more = page.locator('[data-act-more]');
      const actors = async () => (await trips.locator('.act-who').allInnerTexts()).join(' ');
      assert.equal(await actors(), 'Máy Máy Máy Lan Lan Thu Thu');
      assert.equal((await trips.locator('.act-more').innerText()).replace(/\s+/g, ' ').trim(), 'Xem thêm 4 việc của máy 09:14–09:17');
      assert.equal((await trips.locator('.act-group-title').innerText()).replace(/\s+/g, ' '), 'Chuyến 11', 'số của nhóm vẫn đủ');
      await more.click();
      assert.equal(await trips.locator('.act-who').count(), 11);
      assert.deepEqual([await more.innerText(), await more.getAttribute('aria-expanded'), await page.evaluate(() => document.activeElement?.hasAttribute('data-act-more'))], ['Thu gọn 4 việc của máy', 'true', true]);
      await more.click();
      const texts = await page.locator('.act-what').allInnerTexts();
      assert.ok(texts.includes('Container: giữ giá trị web MAUU0000099 · không đổi') && texts.includes('Bỏ qua một dòng Sheet (giá) · nợ không đổi'), texts.join(' | '));
      await page.locator('#find').fill('phu gia');
      assert.equal(await rows(page).count(), 5, 'đang tìm thì hiện đủ, không gom');
      assert.deepEqual([await more.count(), await page.evaluate(() => document.activeElement?.id)], [0, 'find']);
      await page.locator('#find').fill('mauu0000017');
      assert.equal(await rows(page).count(), 1);
      assert.equal(await page.locator('.ls-note').innerText(), '1 kết quả', 'đang tìm thì chân bảng nói số kết quả (kiểm thử 18/12/2026, LS-1)');
      await page.locator('#find').fill('xyz');
      assert.equal(await page.locator('.ls-state').innerText(), 'Không có việc nào khớp “xyz” trong ngày này.');
      await page.locator('#find').fill('');
      await page.locator('[data-act-filter="may"]').click();
      assert.deepEqual([await rows(page).count(), await more.count()], [7, 0], 'lọc riêng máy thì hiện đủ');
    });
  });

  test('đổi ngày: lùi về ngày gần nhất có việc, ô ngày, ngày trống nói rõ, địa chỉ giữ ngày khi tải lại, lỗi có Thử lại', async () => {
    const opts = { asked: [] };
    await withPage(opts, async page => {
      await page.locator('.act-table').waitFor();
      await page.locator('[data-act-filter="nguoi:thu.ke@example.test"]').click();
      await page.locator('[data-act-day="2026-11-03"]').click();
      await page.waitForFunction(() => document.querySelector('[data-act-date]')?.value === '2026-11-03');
      // Người đang lọc không ghi gì ngày này: vẫn giữ nút (số 0) để thấy đang lọc ai và bỏ lọc được.
      await page.locator('.ls-state', { hasText: 'Ngày này không có việc nào của người đang lọc.' }).waitFor();
      assert.deepEqual(await chipTexts(page), ['Tất cả 1', 'Máy 0', 'Kế toán 1', 'Thu 0']);
      await page.locator('[data-act-filter="all"]').click();
      assert.match(await rows(page).innerText(), /Mẫu Đông Á[\s\S]*15:00[\s\S]*Kế toán[\s\S]*Hủy phiếu\tPH-002: 1\.000\.000 đ\tLý do hủy: ghi trùng/);
      assert.equal(new URL(page.url()).searchParams.get('ngay'), '2026-11-03');
      await page.reload();
      await page.locator('.act-table').waitFor();
      assert.equal(await page.locator('[data-act-date]').inputValue(), '2026-11-03', 'tải lại vẫn đúng ngày');
      assert.ok(opts.asked.includes('2026-11-03'));
      await page.locator('[data-act-date]').fill('2026-11-04');
      await page.locator('.ls-state', { hasText: 'Ngày 04/11/2026 không ai ghi gì.' }).waitFor();
      await page.locator('[data-act-day="today"]').click();
      await page.locator('.act-table').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('ngay'), null);
      opts.status = 503;
      await page.locator('[data-act-date]').fill('2026-11-01');
      await page.locator('[data-act-retry]').waitFor();
      assert.match(await page.locator('.ls-failed').innerText(), /Không tải được việc đã ghi ngày 01\/11\/2026/);
      opts.status = 0;
      await page.locator('[data-act-retry]').click();
      await page.locator('.ls-state', { hasText: 'Ngày 01/11/2026 không ai ghi gì.' }).waitFor();
    });
  });

  // Kiểm thử 18/12/2026 (LS-1): ngày có hơn số việc tải về thì tìm nói số kết quả trước, phạm vi tìm sau; ở 800px chỉ bảng cuộn ngang,
  // không cả trang (chữ ẩn "Mở sổ" của cột cuối từng thoát khỏi hộp cuộn, trang rộng 952px).
  test('LS-1: tìm trong ngày có hơn 2000 việc nói rõ số kết quả và phạm vi; 800px chỉ bảng cuộn ngang', async () => {
    const day = '2026-11-06';
    const trip = (id, container) => ({ id, customer_id: 1, customer: 'Mẫu An Phát', kind: 'paste', actor: 'lan@example.test', actor_name: 'Lan', at: `2026-11-06T02:${String(id).padStart(2, '0')}:00+00:00`,
      before: {}, after: { trips: [{ trip_id: id, container, event_date: '2026-11-05', unitPriceVnd: null, status: 'confirmed' }] } });
    const events = [trip(12, 'MAUU0000012'), trip(11, 'MAUU0000011')];
    await withPage({ days: { [day]: { ...empty(day), prev_day: null, next_day: null, total: 2203, events } } }, async page => {
      await page.locator('.act-table').waitFor();
      assert.equal(await page.locator('.ls-note').innerText(), 'Ngày này có 2.203 việc, đang hiện 2 việc mới nhất.');
      await page.locator('#find').fill('MAUU0000011');
      assert.equal(await rows(page).count(), 1);
      assert.equal(await page.locator('.ls-note').innerText(), '1 kết quả · tìm trong 2/2.203 việc mới nhất của ngày');
      const size = await page.evaluate(() => ({ side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        table: (box => box.scrollWidth > box.clientWidth)(document.querySelector('.cn-table-wrap')) }));
      assert.deepEqual(size, { side: 0, table: true }, 'bảng cuộn trong hộp của nó, trang không cuộn');
      // Cột Sổ ghim cả đầu cột lẫn các dòng: cuộn hết sang phải vẫn đứng ở mép trái khung (spec mục 6, điểm 8).
      const pinned = await page.evaluate(() => {
        const wrap = document.querySelector('.cn-table-wrap');
        wrap.scrollLeft = wrap.scrollWidth;
        const edge = wrap.getBoundingClientRect().left;
        return [...document.querySelectorAll('.act-table thead th:first-child, .act-table tbody th.act-book')].map(node => Math.round(node.getBoundingClientRect().left - edge));
      });
      assert.ok(pinned.length >= 2 && pinned.every(offset => offset === 0), `cột Sổ đứng yên khi cuộn ngang: ${pinned}`);
      await page.locator('#find').fill('');
      await page.locator('[data-act-filter="nguoi:lan@example.test"]').click();
      assert.equal(await page.locator('.ls-note').innerText(), '2 kết quả · lọc trong 2/2.203 việc mới nhất của ngày', 'đang lọc trong ngày bị cắt thì cũng nói số kết quả (CHUAN-GIAO-DIEN-01)');
      await page.locator('#find').fill('xyz');
      assert.equal(await page.locator('.ls-state').innerText(), 'Không có việc nào khớp “xyz” trong 2/2.203 việc mới nhất.');
    }, { width: 800, height: 900 });
  });

  test('địa chỉ có ngày tương lai hay sai dạng thì mở hôm nay', async () => withPage({}, async page => {
    await page.locator('.act-table').waitFor();
    assert.equal(await page.locator('[data-act-date]').inputValue(), '2026-11-06');
  }, { search: '?ngay=2026-12-31' }));

  // DIEN-THOAI-SEP-01: trên điện thoại mỗi việc là một khối nhiều dòng; cột Việc và Chi tiết nằm trong màn, không cuộn ngang.
  test('điện thoại 390px: việc và chi tiết nằm trong màn, không cuộn ngang', async () => withPage({}, async page => {
    await page.locator('.act-table').waitFor();
    const layout = await page.evaluate(() => ({
      side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      wrap: [...document.querySelectorAll('.cn-table-wrap')].every(el => el.scrollWidth <= el.clientWidth),
      outside: [...document.querySelectorAll('.act-table .act-label, .act-table .act-what, .act-table .act-open a')]
        .filter(el => el.getBoundingClientRect().right > innerWidth).length,
    }));
    assert.deepEqual(layout, { side: 0, wrap: true, outside: 0 });
    assert.match(await page.locator('[data-act-group="chuyen"] tr:not(.act-group-head)').first().innerText(), /Mẫu An Phát[\s\S]*09:05[\s\S]*Máy[\s\S]*Dán lô chuyến[\s\S]*2 chuyến: MAUU0000002/);
  }, { width: 390, height: 844 }));

  test('QUYEN-01: người dùng mở được trang, menu có mục Lịch sử và Hỏi đáp, không có Quản trị', async () => withPage({ role: 'user' }, async page => {
    await page.locator('.act-table').waitFor();
    assert.equal(await page.locator('html').getAttribute('data-role'), 'user');
    assert.deepEqual((await page.locator('.app-nav nav a').allInnerTexts()).map(text => text.split('\n')[0]),
      ['Tổng quan', 'Nợ tháng', 'Sổ khách', 'Bảng thu', 'Báo cáo', 'Lịch sử', 'Hỏi đáp']);
    assert.equal(await page.locator('.admin-tabs, #todo-badge').count(), 0);
  }));
}
