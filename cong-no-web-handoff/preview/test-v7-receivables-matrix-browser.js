const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

const root = __dirname;
const currentYear = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric' }).format(new Date()));
const matrix = year => ({
  as_of: currentYear + '-10-26', year, years_available: [currentYear - 1, currentYear, currentYear + 1],
  customers: [{ customer_id: 1, name: 'Khách A', commodity: 'Sầu riêng', transport_mode: 'CẢNG',
    months: year === currentYear ? { '1': '100000', '2': '-20000', ...Object.fromEntries(Array.from({length:10}, (_, i) => [String(i + 3), '0'])) } : Object.fromEntries(Array.from({length:12}, (_, i) => [String(i + 1), '0'])),
    total_year_vnd: year === currentYear ? '80000' : '0', total_all_vnd: '80000', oldest_open_month: currentYear + '-01-01' },
  { customer_id: 2, name: 'Khách B', commodity: null, transport_mode: null,
    months: year === currentYear ? { '1': '100', '2': '-100', ...Object.fromEntries(Array.from({length:10}, (_, i) => [String(i + 3), '0'])) } : Object.fromEntries(Array.from({length:12}, (_, i) => [String(i + 1), '0'])),
    total_year_vnd: '0', total_all_vnd: '0', oldest_open_month: currentYear + '-01-01' }],
  grand_total_year_vnd: year === currentYear ? '80000' : '0', grand_total_all_vnd: '80000'
});
// Tháng có số dư đầu: dòng sổ gốc và chuyến web cùng hiện; phát sinh/đã thu như Sổ khách, thu phân bổ khác đã thu.
const ledger = { status: 'active', month: currentYear + '-01-01', outstanding_vnd: '100000', charges_vnd: '150000', received_vnd: '50000', allocated_vnd: '0',
  trips: [{ month: currentYear + '-01-01', event_date: currentYear + '-01-03', container: 'FAKE001', unit_price_vnd: '100000', other_fee_vnd: null, amount_vnd: '100000', historical: false },
    { month: currentYear + '-01-01', event_date: currentYear + '-01-02', container: 'FAKE-GOC', unit_price_vnd: '50000', other_fee_vnd: null, amount_vnd: '50000', historical: true }], opening: true, receipts: [] };
// Tháng web: phát sinh − thu đã trừ = còn lại; có phụ phí; chuyến thiếu giá và chờ kiểm không vào tổng.
const ledgerFeb = { status: 'active', month: currentYear + '-02-01', outstanding_vnd: '-20000', charges_vnd: '10000', received_vnd: '30000', allocated_vnd: '30000', opening: false,
  receipts: [{ pid: 'PH-001', date: currentYear + '-02-10', reference: 'FAKE-REF', amount_vnd: '30000', counterparty_name: null,
    allocations: [{ month: currentYear + '-01-01', kind: 'debt', amount_vnd: '20000' }, { month: currentYear + '-02-01', kind: 'advance', amount_vnd: '10000' }] }],
  trips: [{ event_date: currentYear + '-02-06', container: 'FAKE-D', status: 'pending_review', unit_price_vnd: '7000', other_fee_vnd: null, amount_vnd: '7000', historical: false },
    { event_date: currentYear + '-02-05', container: 'FAKE-B', status: 'confirmed', unit_price_vnd: '5000', other_fee_vnd: '5000', amount_vnd: '10000', historical: false },
    { event_date: currentYear + '-02-04', container: 'FAKE-C', status: 'confirmed', unit_price_vnd: null, other_fee_vnd: null, amount_vnd: null, historical: false }] };

function server({ matrixStatus = 200, matrixPayload = matrix, detail = month => month.endsWith('-02-01') ? ledgerFeb : ledger } = {}) {
  return http.createServer((req, res) => {
    const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type }); res.end(body); };
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/api/v7/receivables/matrix') return send(matrixStatus, 'application/json', JSON.stringify(matrixPayload(Number(url.searchParams.get('year')))));
    if (url.pathname === '/api/v7/receivables/detail') return send(200, 'application/json', JSON.stringify(detail(url.searchParams.get('month'))));
    const file = path.join(root, url.pathname.replace(/^\//, ''));
    if (!file.startsWith(root) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    send(200, file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript', fs.readFileSync(file));
  });
}

test('real matrix page loads API data, validates totals, changes year, filters and opens ledger detail', async () => {
  const app = server();
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto('http://127.0.0.1:' + app.address().port + '/cong-no-theo-thang.html');
    await page.locator('#heat-body .khach').first().waitFor();
    const layout = await page.evaluate(() => {
      const months = [...document.querySelectorAll('#heat-head th.mh')].map(th => Math.round(th.getBoundingClientRect().width));
      const [year, all] = document.querySelectorAll('#heat-head th.tot');
      const wrap = document.querySelector('.table-wrap');
      return { months, equal: new Set(months).size === 1, innerScroll: wrap.scrollHeight > wrap.clientHeight + 1 || wrap.scrollWidth > wrap.clientWidth + 1,
        pageScrollX: document.documentElement.scrollWidth > innerWidth, separated: year.getBoundingClientRect().right <= all.getBoundingClientRect().left + 1 };
    });
    // Mockup v4.1 (duyệt 29/10/2026): 12 cột tháng rộng bằng nhau, bảng không có khung cuộn riêng ở 1280px.
    assert.equal(layout.months.length === 12 && layout.equal && !layout.innerScroll && !layout.pageScrollX && layout.separated, true, JSON.stringify(layout));
    assert.equal(await page.locator('#heat-head th.mh').first().innerText(), 'T1');
    assert.equal(await page.locator('#heat-head th.mh').first().getAttribute('aria-label'), 'Tháng 1');
    // Audit UX 31/10/2026 (P0-6): ô và cột tổng ghi số triệu đồng không kèm đơn vị (không còn "tr"); đơn vị ghi một lần ở tiêu đề.
    assert.match(await page.locator('#heat-head th.khach').innerText(), /^Khách \(triệu đồng\)$/);
    assert.equal(await page.locator('.cell-btn[data-id="1"][data-month="1"]').innerText(), '0,1');
    assert.deepEqual(await page.locator('#heat-body tr[data-row="1"] td.tot').allInnerTexts(), ['0,08', '0,08']);
    assert.match(await page.locator('#scope-receivable').innerText(), /80\.000 đ/);
    assert.match(await page.locator('#recon').innerText(), /Khớp/);
    assert.equal(await page.locator('.neg[data-id="1"]').innerText(), '−0,02');
    assert.equal(await page.locator('.neg[data-id="1"]').getAttribute('title'), '20.000 đ trả thừa');
    // Không có khách trả trước: chân bảng một dòng tổng.
    assert.deepEqual(await page.locator('#heat-foot tr').evaluateAll(rows => rows.map(row => row.className)), ['net']);
    assert.match(await page.locator('#heat-body .group').first().innerText(), /Sầu riêng · cảng/);
    // BO-THE-KHACH-01: tên khách mở thẳng sổ.
    assert.equal(await page.locator('#heat-body a[href="/so-khach-v7-live.html?customer=1"]').count(), 1);
    assert.equal(await page.locator('#heat-body a[href*="the="]').count(), 0);
    await page.locator('#only-open').check();
    assert.doesNotMatch(await page.locator('#heat-body').innerText(), /Khách B/);
    await page.locator('#only-open').uncheck();
    assert.match(await page.locator('#heat-body').innerText(), /Khách B/);
    if (process.env.SHOTS_DIR) {
      fs.mkdirSync(process.env.SHOTS_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'receivables-matrix-1280.png'), fullPage: true });
    }
    await page.locator('#year-next').click();
    await page.waitForFunction(y => document.querySelector('#year-cur').textContent === String(y), currentYear + 1);
    assert.equal(await page.locator('#year-cur').innerText(), String(currentYear + 1));
    await page.locator('#year-prev').click();
    await page.waitForFunction(y => document.querySelector('#year-cur').textContent === String(y), currentYear);
    await page.locator('#find').fill('Không tồn tại');
    assert.match(await page.locator('#heat-body').innerText(), /Không có khách phù hợp/);
    await page.locator('#find').fill('Khách A');
    await page.locator('.cell-btn[data-id="1"]').first().click();
    await page.locator('#drawer-body .mini-table').waitFor();
    // Tháng sổ gốc: chuyến xếp theo ngày dd/mm, không cột phụ phí khi tháng không có, dòng tổng khớp phát sinh.
    // Dòng sổ gốc lẫn dòng web: tách hai nhóm thay cho nhãn "sổ gốc" từng dòng (nhãn làm bảng tràn ngang).
    assert.deepEqual(await page.locator('#drawer-body tr.part').allInnerTexts(), ['Theo sổ gốc (đã nằm trong số dư đầu) · 1 chuyến', 'Nhập trên web · 1 chuyến']);
    const rows = await page.locator('#drawer-body table:not(.receipts) tbody tr:not(.part)').allInnerTexts();
    assert.match(rows[0], /^02\/01\s+FAKE-GOC\s+50\.000$/);
    assert.match(rows[1], /^03\/01\s+FAKE001\s+100\.000$/);
    assert.deepEqual(await page.locator('#drawer-body table:not(.receipts) thead th').allInnerTexts(), ['Ngày', 'Container', 'Thành tiền (đ)']);
    assert.match(await page.locator('#drawer-body table:not(.receipts) tfoot').innerText(), /Tổng 2 chuyến\s+150\.000/);
    const sum = await page.locator('#drawer-sum').innerText();
    assert.match(sum, /Phát sinh trong tháng\s+150\.000 đ/);
    // NT-02: số dư đầu đúng bằng phát sinh trừ đã thu thì hiện thành phép tính, không kèm câu nói ngược lại; bỏ dòng "thu đã trừ 0 đ".
    assert.match(sum, /−\s+Đã thu trong tháng\s+50\.000 đ/);
    assert.doesNotMatch(sum, /Thu đã trừ vào nợ/);
    assert.match(sum, /=\s+Còn lại tháng này\s+100\.000 đ/);
    assert.doesNotMatch(sum, /số dư đầu|thấp hơn|cao hơn|trả thừa/);
    assert.doesNotMatch(await page.locator('#drawer').innerText(), /không có dòng chuyến|không khớp|chênh/);
    assert.doesNotMatch(await page.locator('#drawer-body').innerText(), /Phiếu thu|Không có phiếu thu/);
    // SO-GON-04: sổ mở đúng tháng đang xem ở ngăn kéo.
    assert.equal(await page.locator('#drawer-ledger').getAttribute('href'), `/so-khach-v7-live.html?customer=1&month=${currentYear}-01`);
    assert.equal(await page.locator('#drawer-month').innerText(), 'Tháng 1/' + currentYear);
    assert.equal(await page.locator('.cell-btn.active').getAttribute('data-month'), '1');
    // Ngăn kéo không chặn bảng: bấm ô khác thì đổi tháng; tháng web hiện phép tính, phụ phí và chuyến chưa tính.
    await page.locator('.cell-btn[data-id="1"][data-month="2"]').click();
    await page.locator('#drawer-body').getByText('FAKE-B').waitFor();
    assert.equal(await page.locator('#drawer-month').innerText(), 'Tháng 2/' + currentYear);
    assert.equal(await page.locator('.cell-btn.active').getAttribute('data-month'), '2');
    const feb = await page.locator('#drawer-sum').innerText();
    assert.match(feb, /−\s+Thu đã trừ vào nợ tháng này\s+30\.000 đ/);
    assert.match(feb, /=\s+Còn lại tháng này\s+−20\.000 đ/);
    assert.match(feb, /Khách trả thừa\s+20\.000 đ/);
    assert.deepEqual(await page.locator('#drawer-body table:not(.receipts) thead th').allInnerTexts(), ['Ngày', 'Container', 'Đơn giá', 'Phụ phí', 'Thành tiền (đ)']);
    // Màn 1280: bảng chuyến có phụ phí vừa ngăn kéo, không cuộn ngang.
    assert.equal(await page.locator('#drawer-body').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    assert.equal(await page.locator('#drawer-body tr.part').count(), 0);
    const febRows = await page.locator('#drawer-body table:not(.receipts) tbody tr').allInnerTexts();
    // Ô chưa có số là "—" của ô tiền chung, kèm chữ "chưa có số" cho trình đọc màn hình (CHUAN-GIAO-DIEN-01).
    assert.match(febRows[0], /^04\/02\s+FAKE-C\s+chưa có số\s+—\s+chưa có số\s+—\s+chưa có giá$/);
    assert.match(febRows[2], /FAKE-D\s+chờ kiểm/);
    assert.match(await page.locator('#drawer-body table:not(.receipts) tfoot').innerText(), /Tổng 1 chuyến có tính\s+10\.000/);
    assert.match(await page.locator('#drawer-body').innerText(), /2 chuyến chờ kiểm hoặc chưa có giá/);
    // Phiếu thu của tháng: kỳ được trừ theo nợ cũ trước, phần trả trước ghi rõ; tổng phiếu bằng đã thu nên không báo chênh.
    assert.deepEqual(await page.locator('#drawer-body table.receipts tbody tr').allInnerTexts(), ['10/02\tPH-001 · FAKE-REF\t30.000\tT1, trả trước']);
    assert.match(await page.locator('#drawer-body table.receipts tfoot').innerText(), /Tổng 1 phiếu\s+30\.000/);
    assert.doesNotMatch(await page.locator('#drawer-body').innerText(), /Chênh/);
    await page.locator('#drawer-prev').click();
    await page.locator('#drawer-body').getByText('FAKE001').waitFor();
    assert.equal(await page.locator('#drawer-prev').isDisabled(), true);
    assert.equal(await page.locator('.cell-btn.active').getAttribute('data-month'), '1');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#drawer').isHidden(), true);
    assert.equal(await page.locator('.cell-btn[data-id="1"][data-month="1"]').evaluate(el => el === document.activeElement && !el.classList.contains('active')), true);
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
      nodes: [...document.querySelectorAll('*')].filter(el => el.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(el).position !== 'sticky').slice(0, 8).map(el => [el.tagName, el.className, Math.round(el.getBoundingClientRect().right)]) }));
    assert.equal(overflow.scrollWidth <= overflow.width, true, JSON.stringify(overflow));
    if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'receivables-matrix-390.png'), fullPage: true });
    // DIEN-THOAI-THANG-01: dưới 760px danh sách theo khách thay ma trận; cùng khách, cùng thứ tự; tổng cuối bằng dòng tổng
    // ma trận; chạm khách bung các tháng còn số, chạm tháng mở đúng ngăn kéo, Esc trả tiêu điểm về tháng đó.
    assert.equal(await page.locator('.table-wrap').isVisible(), false);
    // DIEN-THOAI-NUT-01: khung ô lọc (bấm đâu cũng vào ô), nút năm, ô chọn, Làm mới và ô "Chỉ khách còn nợ" (cả nhãn) cao ít nhất 44px.
    // AUDIT-UX-1217: ô lọc, sắp xếp gom sau một nút; mở ra mới đo được.
    assert.equal(await page.locator('#sort').isVisible(), false);
    await page.locator('#more-filters').click();
    assert.equal(await page.locator('#more-filters').getAttribute('aria-expanded'), 'true');
    const low = await page.evaluate(() => ['.filter:has(#find)', '#more-filters', '#year-prev', '#year-next', '#commodity', '#sort', '#refresh-data', 'label:has(#only-open)']
      .map(sel => [sel, Math.round(document.querySelector(sel)?.getBoundingClientRect().height ?? 0)]).filter(([, height]) => height < 44));
    assert.deepEqual(low, []);
    assert.deepEqual(await page.locator('#only-open').evaluate(el => [el.offsetWidth, el.offsetHeight]), [22, 22]);
    assert.deepEqual(await page.locator('.pl-name').allInnerTexts(), await page.locator('#heat-body tr[data-row] td.khach a').allTextContents());
    assert.equal(await page.locator('.pl-item').first().locator('.pl-since').innerText(), 'Nợ từ T1');
    assert.equal(await page.locator('.pl-item').first().locator('.pl-strip i').count(), 12);
    assert.equal(await page.locator('.pl-foot.net b').innerText(), await page.locator('#heat-foot tr:last-child td:last-child').textContent());
    assert.equal(await page.locator('.pl-item').first().locator('.pl-months').isVisible(), false);
    await page.locator('.pl-row').first().click();
    const months = await page.locator('.pl-item').first().locator('.pl-month').evaluateAll(nodes => nodes.map(node => node.innerText.replace(/\s+/g, ' ').trim()));
    assert.deepEqual(months, [`Tháng 1/${currentYear} 0,1 ›`, `Tháng 2/${currentYear} · trả thừa −0,02 ›`]);
    await page.locator('.pl-item').first().locator('.pl-month[data-month="2"]').click();
    await page.locator('#drawer-body').getByText('FAKE-B').waitFor();
    assert.equal(await page.locator('.pl-month.active').getAttribute('data-month'), '2');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.pl-month[data-month="2"]').first().evaluate(el => el === document.activeElement), true);
    if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'receivables-list-390.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 720 });
    assert.deepEqual([await page.locator('.table-wrap').isVisible(), await page.locator('.phone-list').isVisible()], [true, false]);
  } finally {
    await browser.close();
    app.close();
  }
});
// CAN-DU-01: khoản dư tháng âm cấn vào tháng còn nợ cũ nhất; ngăn kéo cộng trừ đủ để ra đúng ô ma trận.
test('drawer explains credit applied from or to other months', async () => {
  const cells = { '1': '0', '2': '0', '3': '129000', ...Object.fromEntries(Array.from({length:9}, (_, i) => [String(i + 4), '0'])) };
  const zero = Object.fromEntries(Array.from({length:12}, (_, i) => [String(i + 1), '0']));
  const credited = year => ({ ...matrix(year), customers: [{ ...matrix(year).customers[0], months: year === currentYear ? cells : zero,
    total_year_vnd: year === currentYear ? '129000' : '0', total_all_vnd: '129000', oldest_open_month: currentYear + '-03-01' }],
    grand_total_year_vnd: year === currentYear ? '129000' : '0', grand_total_all_vnd: '129000' });
  const month = (key, extra) => ({ status: 'active', month: currentYear + key, received_vnd: '0', allocated_vnd: '0', opening: false, receipts: [], trips: [], ...extra });
  const app = server({ matrixPayload: credited, detail: key => key.endsWith('-02-01')
    ? month('-02-01', { outstanding_vnd: '0', charges_vnd: '-271000', credit_applied_vnd: '-271000' })
    : month('-03-01', { outstanding_vnd: '129000', charges_vnd: '300000', credit_applied_vnd: '171000' }) });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + app.address().port + '/cong-no-theo-thang.html');
    await page.locator('.cell-btn[data-id="1"][data-month="3"]').click();
    await page.locator('#drawer-sum').getByText('Tiền khách dư tháng khác cấn vào').waitFor();
    const march = await page.locator('#drawer-sum').innerText();
    assert.match(march, /−\s+Tiền khách dư tháng khác cấn vào\s+171\.000 đ/);
    assert.match(march, /=\s+Còn lại tháng này\s+129\.000 đ/);
    assert.doesNotMatch(await page.locator('#drawer').innerText(), /không khớp|Còn lại khác/);
    await page.locator('#drawer-prev').click();
    await page.locator('#drawer-sum').getByText('Khoản dư đã cấn sang tháng còn nợ').waitFor();
    const feb = await page.locator('#drawer-sum').innerText();
    assert.match(feb, /\+\s+Khoản dư đã cấn sang tháng còn nợ\s+271\.000 đ/);
    assert.match(feb, /=\s+Còn lại tháng này\s+0 đ/);
  } finally { await browser.close(); app.close(); }
});
test('matrix rejects missing money evidence from API', async () => {
  const app = server({ matrixPayload: year => ({ ...matrix(year), customers: [{ ...matrix(year).customers[0], months: {} }] }) });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + app.address().port + '/cong-no-theo-thang.html');
    await page.locator('#error').waitFor({ state: 'visible' });
    assert.match(await page.locator('#error').innerText(), /Số liệu ma trận không hợp lệ nên chưa hiện\. Báo người quản trị kiểm tra nguồn số liệu\./);
    assert.doesNotMatch(await page.locator('#error').innerText(), /API/);
    assert.equal(await page.locator('#heat-body tr').count(), 0);
  } finally { await browser.close(); app.close(); }
});
// Audit UX 31/10/2026 (P1-6): mất mạng khi tải chỉ hiện một câu tiếng Việt "chuyện gì · cần làm gì" và nút Thử lại tải lại.
test('matrix network error: Vietnamese sentence, never the browser string; Thử lại loads the table', async () => {
  const app = server();
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.route('**/api/v7/receivables/matrix*', route => route.abort('failed'));
    await page.goto('http://127.0.0.1:' + app.address().port + '/cong-no-theo-thang.html');
    await page.locator('#error').waitFor({ state: 'visible' });
    const text = await page.locator('#error').innerText();
    assert.match(text, /^Không tải được ma trận công nợ\. Kiểm tra mạng rồi bấm Thử lại\.\s*Thử lại$/);
    assert.doesNotMatch(text, /fetch|TypeError|HTTP/i);
    await page.unroute('**/api/v7/receivables/matrix*');
    await page.locator('#error').getByRole('button', { name: 'Thử lại' }).click();
    await page.locator('#heat-body .khach').first().waitFor();
    assert.equal(await page.locator('#error').isHidden(), true);
  } finally { await browser.close(); app.close(); }
});
test('matrix refresh reads new data while preserving selected year', async () => {
  let total = '80000';
  const app = server({ matrixPayload: year => {
    const data = matrix(year);
    if (year !== currentYear) return data;
    data.customers[0].months['1'] = String(Number(total) + 20000);
    data.customers[0].total_year_vnd = total;
    data.customers[0].total_all_vnd = total;
    data.grand_total_year_vnd = total;
    data.grand_total_all_vnd = total;
    return data;
  } });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + app.address().port + '/cong-no-theo-thang.html');
    await page.locator('#heat-foot').getByText('0,08').first().waitFor();
    total = '80001';
    await page.locator('#refresh-data').click();
    await page.locator('#scope-receivable').getByText('80.001 đ').waitFor();
    assert.equal(await page.locator('#year-cur').innerText(), String(currentYear));
    assert.match(await page.locator('#updated-at').innerText(), /Cập nhật .* tự tải mỗi 60 giây/);
  } finally { await browser.close(); app.close(); }
});

// Chuẩn kế toán (VAS 21/IAS 1): phải thu và khách trả trước không bù trừ — dải đầu tách hai số, chân bảng ba dòng
// Phải thu / Trừ: khách trả trước / Còn phải thu ròng; số âm ghi trong ngoặc; ba dòng cùng dính đáy màn, không chồng nhau.
test('khách trả trước: chân bảng ba dòng như sổ kế toán, số âm trong ngoặc', async () => {
  const zero = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(i + 1), '0']));
  const one = (id, name, value) => ({ customer_id: id, name, commodity: 'Sầu riêng', transport_mode: 'CẢNG',
    months: { ...zero, '1': value }, total_year_vnd: value, total_all_vnd: value, oldest_open_month: currentYear + '-01-01' });
  const many = Array.from({ length: 30 }, (_, i) => one(10 + i, 'Khách N' + i, '1000000'));
  const payload = year => year !== currentYear ? { as_of: currentYear + '-10-26', year, years_available: [currentYear], customers: [], grand_total_year_vnd: '0', grand_total_all_vnd: '0' }
    : { as_of: currentYear + '-10-26', year, years_available: [currentYear],
      customers: [one(1, 'Khách A', '80000000'), one(2, 'Khách C', '-30000000'), ...many],
      grand_total_year_vnd: '80000000', grand_total_all_vnd: '80000000' };
  const app = server({ matrixPayload: payload });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto('http://127.0.0.1:' + app.address().port + '/cong-no-theo-thang.html');
    await page.locator('#heat-body .khach').first().waitFor();
    assert.match(await page.locator('.summary').innerText(), /Khách trả trước/);
    assert.match(await page.locator('#scope-receivable').innerText(), /110 triệu/);
    assert.match(await page.locator('#scope-credit').innerText(), /30 triệu/);
    assert.deepEqual(await page.locator('#scope-all, #scope-debtors, #scope-creditors').allInnerTexts(), ['Toàn bộ 32 khách', '31 khách', '1 khách']);
    assert.equal(await page.locator('#scope-status').isHidden(), true);
    const foot = await page.locator('#heat-foot tr').evaluateAll(rows => rows.map(row => [row.className, row.cells[0].innerText, row.cells[row.cells.length - 1].innerText]));
    assert.deepEqual(foot, [['sub', 'Phải thu 31 khách', '110'], ['sub', 'Trừ: trả trước 1 khách', '−30'], ['net', 'Còn phải thu ròng', '80']]);
    assert.equal(await page.locator('#heat-foot tr.net td.khach').getAttribute('title'), 'Còn phải thu ròng · 32 khách');
    assert.equal(await page.locator('#heat-body tr[data-row="2"] td.tot.all').innerText(), '−30');
    assert.match(await page.locator('#recon').innerText(), /Khớp/);
    // THEO-THANG-GON-01 (23/11/2026): chỉ dòng ròng dính đáy khi bảng dài hơn màn, một dòng; Phải thu / Trừ: trả trước nằm ở
    // cuối bảng, không dính (trước đó ba dòng dính cao 124px che khách).
    // Không cắt chữ ở chân bảng, kể cả máy không có Segoe UI (font rộng như CI Ubuntu).
    for (const font of [null, 'Verdana, "DejaVu Sans", sans-serif']) {
      if (font) await page.addStyleTag({ content: `.heat tfoot td.khach, .heat tfoot td.khach * { font-family: ${font} !important; }` });
      const clipped = await page.locator('#heat-foot td.khach').evaluateAll(cells => cells.filter(cell => cell.scrollWidth > cell.clientWidth + 1).map(cell => cell.innerText));
      assert.deepEqual(clipped, [], `cắt chữ chân bảng, font ${font ?? 'mặc định'}`);
    }
    const boxes = await page.locator('#heat-foot tr td.khach').evaluateAll(cells => cells.map(cell => { const r = cell.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }));
    assert.ok(Math.abs(boxes[2][1] - 720) <= 1 && boxes[2][1] - boxes[2][0] <= 44, `dòng ròng dính đáy, một dòng: ${JSON.stringify(boxes)}`);
    assert.ok(boxes[1][0] > 720 && boxes[0][0] > 720, `hai dòng Phải thu / trả trước không dính: ${JSON.stringify(boxes)}`);
    // Khung thấy thật 1280×560 có thanh cuộn 15px: dải tổng một dòng, thấy ít nhất 6 dòng trọn (Segoe UI trên máy người dùng 9;
    // DejaVu của CI Ubuntu rộng hơn nên tiêu đề tháng xuống dòng, còn 6; trước THEO-THANG-GON-01 là 5 với Segoe UI).
    await page.setViewportSize({ width: 1265, height: 560 });
    const fit = await page.evaluate(() => ({ summary: Math.round(document.querySelector('.summary').getBoundingClientRect().height),
      rows: [...document.querySelectorAll('#heat-body tr')].filter(tr => { const r = tr.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight - 40; }).length }));
    assert.ok(fit.summary <= 48 && fit.rows >= 6, JSON.stringify(fit));
    // Tiêu đề tháng không bị cắt ở 1265px; font rộng (CI Ubuntu) thì xuống dòng "Tháng / 10" thay vì cắt.
    for (const font of [null, 'Verdana, "DejaVu Sans", sans-serif']) {
      if (font) await page.addStyleTag({ content: `.heat thead th { font-family: ${font} !important; }` });
      const cut = await page.locator('.heat thead th').evaluateAll(cells => cells.filter(cell => cell.scrollWidth > cell.clientWidth + 1).map(cell => cell.innerText));
      assert.deepEqual(cut, [], `tiêu đề cột không cắt chữ ở 1265px, font ${font ?? 'mặc định'}`);
    }
  } finally {
    await browser.close();
    app.close();
  }
});

test('mở từ Tổng quan (?tuoi=&con-no=1): tô cột tháng của nhóm tuổi, chỉ khách còn nợ, bỏ chọn nhóm', async () => {
  const month = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', month: 'numeric' }).format(new Date()));
  const diff = month - 1;
  const age = diff <= 0 ? 0 : diff <= 2 ? 1 : diff <= 6 ? 2 : 3;
  const app = server();
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto('http://127.0.0.1:' + app.address().port + '/cong-no-theo-thang.html?tuoi=' + age + '&con-no=1');
    await page.locator('#heat-body .khach').first().waitFor();
    assert.equal(await page.locator('#age-pick').isVisible(), true);
    assert.equal(await page.locator('#only-open').isChecked(), true);
    assert.ok((await page.locator('#heat-head th.mh.pick').allInnerTexts()).includes('T1'));
    assert.doesNotMatch(await page.locator('#heat-body').innerText(), /Khách B/);
    assert.match(await page.locator('#heat-body').innerText(), /Khách A/);
    await page.locator('#age-clear').click();
    assert.equal(await page.locator('#age-pick').isHidden(), true);
    assert.equal(await page.locator('#heat-head th.mh.pick').count(), 0);
    assert.doesNotMatch(await page.evaluate(() => location.search), /tuoi=/);
  } finally {
    await browser.close();
    app.close();
  }
});

test('mở từ Tổng quan (?xep=con-no&khach=): bỏ nhóm mặt hàng, nợ nhiều nhất trước, tô dòng khách; đổi lại nhóm', async () => {
  const zero = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(i + 1), '0']));
  const one = (id, name, commodity, value) => ({ customer_id: id, name, commodity, transport_mode: commodity ? 'CẢNG' : null,
    months: { ...zero, '1': value }, total_year_vnd: value, total_all_vnd: value, oldest_open_month: currentYear + '-01-01' });
  // Nhóm Sầu riêng · cảng (A 80.000 + D 30.000) đứng trước Chuối (C 50.000); xếp theo nợ thì C lên giữa A và D.
  const payload = year => ({ as_of: currentYear + '-10-26', year, years_available: [currentYear],
    customers: year === currentYear ? [one(1, 'Khách A', 'Sầu riêng', '80000'), one(3, 'Khách C', 'Chuối', '50000'), one(4, 'Khách D', 'Sầu riêng', '30000')] : [],
    grand_total_year_vnd: year === currentYear ? '160000' : '0', grand_total_all_vnd: year === currentYear ? '160000' : '0' });
  const app = server({ matrixPayload: payload });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto('http://127.0.0.1:' + app.address().port + '/cong-no-theo-thang.html?con-no=1&xep=con-no&khach=3');
    await page.locator('#heat-body .khach').first().waitFor();
    assert.equal(await page.locator('#sort').inputValue(), 'debt');
    assert.equal(await page.locator('#heat-body tr.group').count(), 0);
    assert.deepEqual(await page.locator('#heat-body td.khach a').allInnerTexts(), ['Khách A', 'Khách C', 'Khách D']);
    assert.equal(await page.locator('#heat-body tr.focus').getAttribute('data-row'), '3');
    assert.match(await page.locator('#heat-foot').innerText(), /Tổng 3 khách/);
    await page.locator('#sort').selectOption('group');
    assert.equal(await page.locator('#heat-body tr.group').count(), 2);
    assert.deepEqual(await page.locator('#heat-body td.khach a').allInnerTexts(), ['Khách A', 'Khách D', 'Khách C']);
    assert.doesNotMatch(await page.evaluate(() => location.search), /xep=/);
    await page.locator('#sort').selectOption('debt');
    assert.match(await page.evaluate(() => location.search), /xep=con-no/);
  } finally {
    await browser.close();
    app.close();
  }
});

// ---- AUDIT-UX-1217: Nợ tháng ----
const blank = () => Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(i + 1), '0']));
// Số dư theo năm: { 2025: { tháng: đồng } }. Khách 4 chỉ có tháng trả thừa của năm trước, khách 6 có hai tháng bù nhau thành 0.
const last = currentYear - 1;
const BOOKS = [
  [1, 'Mẫu An Phát', 'Sầu riêng', { [currentYear]: { 1: 900000000 } }],
  [2, 'Mẫu Đông Á 東亞', 'Sầu riêng', { [currentYear]: { 1: 500000000 } }],
  [3, 'Mẫu Hòa Bình', 'Chuối', { [currentYear]: { 2: 70000000 }, [last]: { 12: 30000000 } }],
  [4, 'Mẫu Cửu Long', 'Chuối', { [last]: { 2: -4150000 } }],
  [5, 'Mẫu Tân Thành', 'Chuối', { [currentYear]: { 2: 19000000 } }],
  [6, 'Mẫu Bình Minh', null, { [currentYear]: { 1: 4000000 }, [last]: { 5: 12000000, 6: -12000000 } }],
];
function booksMatrix(books = BOOKS) {
  return year => {
    const add = map => Object.values(map ?? {}).reduce((sum, value) => sum + value, 0);
    const customers = books.map(([id, name, commodity, years]) => ({ customer_id: id, name, commodity, transport_mode: commodity ? 'CANG' : null, oldest_open_month: null,
      months: { ...blank(), ...Object.fromEntries(Object.entries(years[year] ?? {}).map(([month, value]) => [month, String(value)])) },
      total_year_vnd: String(add(years[year])), total_all_vnd: String(Object.values(years).reduce((sum, map) => sum + add(map), 0)) }));
    const total = key => String(customers.reduce((sum, row) => sum + Number(row[key]), 0));
    return { as_of: currentYear + '-10-26', year, years_available: [last, currentYear], customers, grand_total_year_vnd: total('total_year_vnd'), grand_total_all_vnd: total('total_all_vnd') };
  };
}
const monthDetail = (month, extra) => ({ status: 'active', month, outstanding_vnd: '0', charges_vnd: '0', received_vnd: '0', allocated_vnd: '0', credit_applied_vnd: '0', opening: false, receipts: [], trips: [], ...extra });
async function withMatrix(options, fn) {
  const app = server(options);
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width: 1265, height: 560 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const base = 'http://127.0.0.1:' + app.address().port;
    await page.route('**/api/v7/customers', route => route.fulfill({ json: { customers: [{ id: 5, name: 'Mẫu Tân Thành', display_name: 'Tân Thành Co', aliases: ['TTX Logistics'] }] } }));
    const open = async query => { await page.goto(base + '/cong-no-theo-thang.html' + (query ?? '')); await page.waitForFunction(() => document.querySelector('#recon').textContent.length > 25); };
    await fn({ page, open });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); app.close(); }
}
const names = page => page.locator('#heat-body td.khach a').allInnerTexts();
// Hỏi thẳng trang. `page.url()` là bản sao phía Playwright, có lúc tới chậm vài ms sau history.replaceState (đo trên Linux: 1/250 lượt).
const address = page => page.evaluate(() => location.href);

test('NT-01: đi sang Sổ khách rồi Back về đúng năm, bộ lọc, thứ tự và ô đang mở; cả khi lọc tên còn một khách', async () => {
  const detail = month => month === `${last}-02-01` ? monthDetail(month, { outstanding_vnd: '-4150000', charges_vnd: '52350000', received_vnd: '56500000', opening: true }) : monthDetail(month);
  await withMatrix({ matrixPayload: booksMatrix(), detail }, async ({ page, open }) => {
    await page.route('**/so-khach-v7-live.html*', route => route.fulfill({ contentType: 'text/html', body: '<p>sổ</p>' }));
    await open('?con-no=1');
    await page.locator('#sort').selectOption('debt');
    await page.locator('#only-open').uncheck();
    await page.locator('#year-prev').click();
    await page.waitForFunction(year => document.querySelector('#year-cur').textContent === String(year), last);
    const before = await names(page);
    await page.locator('.cell-btn[data-id="4"][data-month="2"]').click();
    await page.locator('#drawer-sum .result').waitFor();
    await page.locator('#drawer-ledger').click();
    await page.waitForURL('**/so-khach-v7-live.html*');
    await page.goBack();
    await page.locator('.cell-btn.active').waitFor();
    assert.equal(await page.locator('#year-cur').innerText(), String(last));
    assert.deepEqual(await names(page), before);
    assert.deepEqual([await page.locator('#only-open').isChecked(), await page.locator('#sort').inputValue()], [false, 'debt']);
    assert.deepEqual(await page.locator('.cell-btn.active').evaluate(node => [node.dataset.id, node.dataset.month]), ['4', '2']);
    assert.equal(await page.locator('#drawer-title').innerText(), 'Mẫu Cửu Long');
    assert.equal(await page.locator('#heat-body tr.focus').getAttribute('data-row'), '4');
    // Ca B: lọc tên, mở ô, sang sổ, Back.
    await open();
    await page.locator('#find').fill('dong a');
    assert.deepEqual(await names(page), ['Mẫu Đông Á 東亞']);
    await page.locator('#commodity').selectOption('Sầu riêng · cảng');
    await page.locator('#heat-body td.khach a').click();   // tên khách mở sổ, không mở ngăn kéo
    await page.waitForURL('**/so-khach-v7-live.html*');
    await page.goBack();
    await page.locator('#heat-body tr.focus').waitFor();
    assert.deepEqual([await page.locator('#find').inputValue(), await page.locator('#commodity').inputValue(), await names(page)], ['dong a', 'Sầu riêng · cảng', ['Mẫu Đông Á 東亞']]);
    assert.equal(await page.locator('#drawer').isHidden(), true);
    // Đóng ngăn kéo rồi tải lại: không tự mở lại ô.
    await page.locator('.cell-btn').first().click();
    assert.match(await address(page), /thang=1/);
    await page.keyboard.press('Escape');
    assert.doesNotMatch(await address(page), /thang=/);
  });
});

test('NT-01: dòng vừa xem không còn khớp thì báo, giữ bộ lọc; số mới về khi ngăn kéo mở thì ngăn kéo đọc lại; địa chỉ sai thì bỏ qua', async () => {
  let books = BOOKS;
  let left = 900000000;
  await withMatrix({ matrixPayload: year => booksMatrix(books)(year), detail: month => monthDetail(month, { charges_vnd: String(left), outstanding_vnd: String(left) }) }, async ({ page, open }) => {
    await open('?mh=' + encodeURIComponent('Chuối · cảng') + '&khach=1&thang=1');
    assert.match(await page.locator('#seen-gone').innerText(), /^Mẫu An Phát vừa xem không còn khớp bộ lọc đang chọn\. Bộ lọc giữ nguyên\. Mở sổ khách ›$/);
    assert.deepEqual([await page.locator('#commodity').inputValue(), await page.locator('#drawer').isHidden(), await page.locator('#heat-body tr.focus').count()], ['Chuối · cảng', true, 0]);
    assert.doesNotMatch(await address(page), /khach=|thang=/);
    await page.locator('#only-open').check();
    assert.equal(await page.locator('#seen-gone').isHidden(), true, 'đổi bộ lọc thì bỏ câu báo');
    // Ngăn kéo đang mở: bấm Làm mới thì cả ô lẫn phép tính theo số mới; khách hết số dư thì đóng và báo.
    await open('?khach=1&thang=1');
    await page.locator('#drawer-sum .result').getByText('900.000.000 đ').waitFor();
    books = BOOKS.map(book => book[0] === 1 ? [1, 'Mẫu An Phát', 'Sầu riêng', { [currentYear]: { 1: 850000000 } }] : book); left = 850000000;
    await page.locator('#refresh-data').click();
    await page.locator('#drawer-sum .result').getByText('850.000.000 đ').waitFor();
    books = BOOKS.slice(1);
    await page.locator('#refresh-data').click();
    await page.locator('#seen-gone').waitFor();
    assert.match(await page.locator('#seen-gone').innerText(), /Khách vừa xem không còn số dư ở năm nào/);
    assert.equal(await page.locator('#drawer').isHidden(), true);
    // Mặt hàng không còn khách nào vẫn là bộ lọc đang chọn, không âm thầm bỏ.
    await open('?mh=' + encodeURIComponent('Dừa · bộ'));
    assert.deepEqual([await page.locator('#commodity').inputValue(), await names(page)], ['Dừa · bộ', []]);
    await open('?nam=19x&tuoi=9&thang=13&khach=abc&xep=la');
    assert.deepEqual([await page.locator('#year-cur').innerText(), (await names(page)).length, await page.locator('#sort').inputValue()], [String(currentYear), 5, 'group']);
  });
});

test('NT-02: phép tính của ô đúng với thành phần thật: trả thừa, số dư đầu không khớp, thu trừ từ và sang tháng khác, tất toán', async () => {
  const details = {
    // Số dư đầu bằng đúng phép trừ: khách trả thừa, không câu nào nói ngược.
    2: { outstanding_vnd: '-4150000', charges_vnd: '52350000', received_vnd: '56500000', opening: true },
    // Số dư đầu của sổ gốc không bằng phép trừ: nói thấp hơn bao nhiêu và lấy từ đâu.
    3: { outstanding_vnd: '80000', charges_vnd: '150000', received_vnd: '50000', opening: true },
    4: { outstanding_vnd: '120000', charges_vnd: '150000', received_vnd: '50000', allocated_vnd: '10000', opening: true },
    // Thu ở tháng sau trừ vào tháng này, và thu tháng này trừ sang tháng khác.
    5: { outstanding_vnd: '50000', charges_vnd: '100000', received_vnd: '0', allocated_vnd: '50000' },
    6: { outstanding_vnd: '100000', charges_vnd: '100000', received_vnd: '50000', allocated_vnd: '0' },
    7: { outstanding_vnd: '0', charges_vnd: '58000', received_vnd: '58000', allocated_vnd: '58000' },
    8: {},
  };
  const book = [[1, 'Mẫu An Phát', 'Sầu riêng', { [currentYear]: Object.fromEntries(Object.entries(details).map(([month, row]) => [month, Number(row.outstanding_vnd ?? 0)])) }]];
  await withMatrix({ matrixPayload: booksMatrix(book), detail: month => monthDetail(month, details[Number(month.slice(5, 7))] ?? {}) }, async ({ page, open }) => {
    await open('?khach=1&thang=2');
    const texts = {};
    for (let month = 2; month <= 8; month += 1) {
      await page.waitForFunction(m => document.querySelector('#drawer-month').textContent.startsWith(`Tháng ${m}/`) && /Phát sinh/.test(document.querySelector('#drawer-sum').textContent), month);
      texts[month] = (await page.locator('#drawer-sum').innerText()).replace(/\s+/g, ' ');
      if (month < 8) await page.locator('#drawer-next').click();
    }
    assert.match(texts[2], /^Phát sinh trong tháng 52\.350\.000 đ − Đã thu trong tháng 56\.500\.000 đ = Còn lại tháng này −4\.150\.000 đ Khách trả thừa 4\.150\.000 đ$/);
    assert.match(texts[3], /^Phát sinh trong tháng 150\.000 đ Đã thu trong tháng 50\.000 đ Còn lại tháng này 80\.000 đ Còn lại lấy từ số dư đầu trong sổ gốc: thấp hơn phát sinh trừ đã thu 20\.000 đ\.$/);
    assert.match(texts[4], /Thu đã trừ vào nợ tháng này 10\.000 đ Còn lại tháng này 120\.000 đ Còn lại lấy từ số dư đầu trong sổ gốc, trừ tiếp tiền thu ghi trên web: cao hơn phát sinh trừ đã thu 20\.000 đ\.$/);
    assert.match(texts[5], /− Thu đã trừ vào nợ tháng này 50\.000 đ = Còn lại tháng này 50\.000 đ Tiền nhận trong tháng 5 0 đ$/);
    assert.match(texts[6], /− Thu đã trừ vào nợ tháng này 0 đ = Còn lại tháng này 100\.000 đ Tiền nhận trong tháng 6 50\.000 đ$/);
    assert.match(texts[7], /= Còn lại tháng này 0 đ Tháng này đã tất toán, không còn nợ\.$/);
    assert.doesNotMatch(texts[8], /tất toán|trả thừa|số dư đầu/);
  });
});

test('NT-04: mặc định vẫn đủ khách mọi năm; lọc theo năm gồm cả tháng trả thừa và tháng bù nhau thành 0; xếp theo năm đưa dòng trống xuống cuối', async () => withMatrix({ matrixPayload: booksMatrix() }, async ({ page, open }) => {
  await open('?nam=' + last + '&xep=con-no');
  assert.deepEqual(await names(page), ['Mẫu An Phát', 'Mẫu Đông Á 東亞', 'Mẫu Hòa Bình', 'Mẫu Tân Thành', 'Mẫu Bình Minh', 'Mẫu Cửu Long']);
  assert.deepEqual(await page.locator('#sort option').allInnerTexts(), ['Nhóm theo mặt hàng', 'Nợ nhiều nhất', `Nợ nhiều nhất năm ${last}`]);
  await page.locator('#sort').selectOption('year');
  assert.deepEqual(await names(page), ['Mẫu Hòa Bình', 'Mẫu Bình Minh', 'Mẫu Cửu Long', 'Mẫu An Phát', 'Mẫu Đông Á 東亞', 'Mẫu Tân Thành']);
  assert.match(await page.locator('label:has(#only-year)').innerText(), new RegExp(`Có số dư năm ${last}`));
  await page.locator('#only-year').check();
  assert.deepEqual(await names(page), ['Mẫu Hòa Bình', 'Mẫu Bình Minh', 'Mẫu Cửu Long']);
  assert.match(await address(page), new RegExp(`nam=${last}.*trong-nam=1`));
  await page.locator('#year-next').click();
  await page.waitForFunction(year => document.querySelector('#year-cur').textContent === String(year), currentYear);
  assert.equal((await names(page)).length, 5, 'đổi năm thì lọc theo năm mới');
  assert.match(await page.locator('label:has(#only-year)').innerText(), new RegExp(`năm ${currentYear}`));
}));

test('AUDIT-UX-1217: mở từ Tổng quan với đúng các khách đang lọc (?ds=&nhom=): chip tên bộ lọc, bấm ✕ là đủ khách; tải lại vẫn giữ; ds sai khuôn thì bỏ', async () => withMatrix({ matrixPayload: booksMatrix() }, async ({ page, open }) => {
  await open();
  const all = await page.locator('#heat-body td.khach a').evaluateAll(links => links.map(link => [new URL(link.href).searchParams.get('customer'), link.innerText.trim()]));
  const [first, , third] = all;
  await open(`?ds=${first[0]},${third[0]}&nhom=${encodeURIComponent('Rủi ro cao')}&xep=con-no`);
  assert.deepEqual((await names(page)).sort(), [first[1], third[1]].sort());
  assert.equal(await page.locator('#only-clear').getAttribute('aria-label'), 'Bỏ lọc Rủi ro cao');
  assert.match(await page.locator('#filter-result .res').innerText(), /^2\/6 khách/);
  await page.reload();
  await page.locator('#only-clear').waitFor();
  assert.equal((await names(page)).length, 2);
  await page.locator('#only-clear').click();
  assert.equal((await names(page)).length, 6);
  assert.doesNotMatch(await address(page), /ds=|nhom=/);
  await open('?ds=1;drop&nhom=x');
  assert.equal((await names(page)).length, 6);
}));

// NT-01 (audit 17/12/2026): 1024px không đủ chỗ cho 15 cột. Cột Mọi năm ghim ở mép phải, mở ra ở các tháng gần nhất, dải tổng một dòng.
test('NT-01: ở 1024px cột Mọi năm luôn trong màn khi cuộn ngang, mở ra thấy tháng hiện tại; từ 1280px bảng vừa khung', async () => withMatrix({ matrixPayload: booksMatrix() }, async ({ page, open }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await open();
  const look = () => page.evaluate(() => {
    const wrap = document.querySelector('.table-wrap'), box = wrap.getBoundingClientRect(), right = cell => Math.round(box.right - cell.getBoundingClientRect().right);
    const row = document.querySelector('#heat-body .khach a').closest('tr'), cells = [document.querySelector('#heat-head th:last-child'), row.lastElementChild, document.querySelector('#heat-foot tr').lastElementChild];
    return { over: wrap.scrollWidth - wrap.clientWidth, left: Math.round(wrap.scrollLeft), gaps: cells.map(right), solid: cells.every(cell => !/, 0\)$|transparent/.test(getComputedStyle(cell).backgroundColor)),
      bar: document.querySelector('.summary').getBoundingClientRect().height };
  });
  const first = await look();
  assert.ok(first.over > 0 && first.left === first.over, JSON.stringify(first));
  assert.ok(first.gaps.every(gap => gap <= 2) && first.solid && first.bar <= 48, JSON.stringify(first));
  await page.locator('.table-wrap').evaluate(el => { el.scrollLeft = 0; });
  assert.ok((await look()).gaps.every(gap => gap <= 2), 'cuộn về T1 vẫn thấy cột Mọi năm');
  // Từ 1280px bảng vừa khung: khung thôi cuộn (data-fit), đầu cột ghim theo trang, cột Mọi năm đứng đúng chỗ của nó.
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.locator('.table-wrap[data-fit]').waitFor();
  assert.equal(await page.locator('.table-wrap').evaluate(el => el.scrollWidth <= el.clientWidth), true);
}));

// CHUAN-GIAO-DIEN-01 (mục 6 điểm 7 của specs/chuan-hoa-giao-dien.md): ở 761–1100px bảng rộng hơn khung thì khung cuộn cả hai chiều,
// cao không quá khung nhìn; cuộn dọc vẫn thấy đầu cột (trước đây khung chỉ cuộn ngang nên cuộn trang là mất đầu cột). Dòng ròng ghim đáy
// khung (.is-pin-foot). Ô bằng 0 là "0" nhạt, không phải gạch. Ngăn kéo là hộp xem: bấm nền thì đóng.
test('Mẫu 1: ở 800px đầu cột và dòng ròng ghim trong khung khi cuộn dọc; ô 0 là "0" nhạt; bấm nền đóng ngăn kéo', async () => withMatrix({ matrixPayload: booksMatrix() }, async ({ page, open }) => {
  await page.setViewportSize({ width: 800, height: 400 });
  await open();
  const wrap = page.locator('.table-wrap');
  assert.equal(await wrap.getAttribute('data-fit'), null);
  const look = () => wrap.evaluate(el => {
    const box = el.getBoundingClientRect(), head = el.querySelector('thead th').getBoundingClientRect(), foot = el.querySelector('#heat-foot tr:last-child td').getBoundingClientRect();
    return { tall: el.scrollHeight > el.clientHeight, fits: box.height <= innerHeight, head: Math.round(head.top - box.top), foot: Math.round(box.bottom - el.clientLeft - foot.bottom), scroll: el.scrollTop };
  });
  const before = await look();
  assert.ok(before.tall && before.fits, JSON.stringify(before));
  await wrap.evaluate(el => { el.scrollTop = el.scrollHeight; });
  const after = await look();
  assert.ok(after.scroll > 0 && Math.abs(after.head) <= 1 && Math.abs(after.foot) <= 2, JSON.stringify(after));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'trang không cuộn ngang');
  const zero = page.locator('#heat-body td.tot.is-zero').first();
  if (await zero.count()) assert.equal(await zero.innerText(), '0');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator('.cell-btn').first().click();
  await page.locator('#drawer').waitFor();
  await page.locator('.rule-note').click();
  assert.equal(await page.locator('#drawer').isHidden(), true);
}));

test('NT-05: dải đầu là toàn bộ khách, kết quả lọc cạnh các ô lọc là số khách và số còn nợ đang hiện; 0 khách thì không đóng dấu Khớp; bỏ lọc một lần', async () => withMatrix({ matrixPayload: booksMatrix() }, async ({ page, open }) => {
  await open();
  const strip = () => page.locator('.summary').innerText();
  const whole = await strip();
  assert.match(whole, /Toàn bộ 6 khách/);
  assert.equal(await page.locator('#filter-result').isHidden(), true);
  assert.match(await page.locator('#recon').innerText(), /^✓ Khớp trên toàn bộ 6 khách: cộng 12 tháng/);
  await page.locator('#commodity').selectOption('Chuối · cảng');
  const result = async () => (await page.locator('#filter-result .res').innerText()).replace(/\s+/g, ' ');
  assert.equal(await result(), '3/6 khách còn nợ mọi năm 114,9 triệu đồng');
  assert.equal(await strip(), whole, 'dải tổng không đổi theo bộ lọc');
  // Số của dòng kết quả bằng đúng dòng ròng ở chân bảng; ba dòng Phải thu, trả trước, ròng còn nguyên.
  assert.deepEqual(await page.locator('#heat-foot tr').evaluateAll(rows => rows.map(row => [row.cells[0].innerText.replace(/ \d+ khách$/, ''), row.cells[13].innerText, row.cells[14].innerText])),
    [['Phải thu', '89', '119'], ['Trừ: trả trước', '0', '−4,2'], ['Còn phải thu ròng', '89', '114,9']]);
  assert.match(await page.locator('#recon').innerText(), /toàn bộ 6 khách, không theo bộ lọc/);
  await page.locator('#find').fill('khong co ai');
  assert.equal(await result(), '0/6 khách');
  assert.equal(await page.locator('#heat-foot tr').count(), 0);
  assert.doesNotMatch(await page.locator('#recon').innerText(), /✓|Khớp/);
  await page.locator('#filter-clear').click();
  assert.deepEqual([(await names(page)).length, await page.locator('#find').inputValue(), await page.locator('#commodity').inputValue(), new URL(await address(page)).search], [6, '', '', '']);
  // Ô lọc khớp như ô Tìm kiếm ở menu: chữ Hán, không dấu, tên khác của khách, mã sổ.
  for (const [text, want] of [['東亞', ['Mẫu Đông Á 東亞']], ['CUU LONG', ['Mẫu Cửu Long']], ['ttx', ['Mẫu Tân Thành']], ['6', ['Mẫu Bình Minh']]]) {
    await page.locator('#find').fill(text);
    await page.waitForFunction(n => document.querySelectorAll('#heat-body td.khach a').length === n, want.length);
    assert.deepEqual(await names(page), want, text);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}));
