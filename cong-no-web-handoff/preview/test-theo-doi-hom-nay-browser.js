const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, now, pinDate, test } = require('./shared-browser.js');
const { vnDay } = require('./cong-no-format.js');

// THEO-DOI-02: tab Hôm nay của màn Theo dõi việc (specs/theo-doi-02.md). Máy chủ giả trả bảng việc và Nhật ký kèm số đo
// từng PR. Ngày theo giờ VN như trang (runner CI chạy giờ UTC). Tên việc, số PR, số dòng đều bịa.
const NOW = Math.floor(now() / 1000);
const TODAY = vnDay(now()), YESTERDAY = vnDay(now() - 864e5);
const at = (day, hhmm) => Math.floor(Date.parse(`${day}T${hhmm}:00+07:00`) / 1000);
const dm = day => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const wd = day => WD[new Date(`${day}T12:00:00+07:00`).getUTCDay()];

const card = (id, title, col, extra = {}) => ({ id, title, note: '', col, lane: '', summary: '', tech: '', tech_auto: false, page: '',
  files: {}, prs: [], created: NOW - 30 * 86400, updated: NOW, done_at: null, started: null, log: [[NOW - 3600, 'Máy', `Thêm vào ${col}`]], ...extra });
const merged = n => ({ n, state: 'merged' });
const BOARD = {
  cards: [
    // Hai PR: 200 + 150 dòng = 350 → Lớn; câu vì sao của PR nhiều dòng hơn; bắt đầu từ lúc thẻ vào Đang làm hôm qua 15:00
    card('v1', 'Sổ khách: phiếu thu gọn', 'xong', { lane: 'so-khach', prs: [merged(101), merged(102)], done_at: `${TODAY} 10:40`,
      started: at(YESTERDAY, '15:00') }),
    // 20 dòng nhưng đụng dữ liệu sổ → Vừa; không có lúc vào Đang làm → tính từ giờ mở PR 17:00
    card('v2', 'Đội xe: phiếu chi', 'xong', { lane: 'doi-xe', prs: [merged(103)], done_at: `${TODAY} 19:05` }),
    card('v3', 'Việc xong hôm qua', 'xong', { lane: 'he-thong', prs: [merged(104)], done_at: `${YESTERDAY} 11:00` }),
    card('v4', 'Báo cáo: chọn kỳ để so', 'quyet', { lane: 'bao-cao' }),
    card('v5', 'Bot hỏi đáp: trả lời công nợ', 'dang', { lane: 'he-thong', log: [[NOW - 9 * 86400, 'Máy', 'Chuyển sang Đang làm theo PR']] }),
  ],
  checked_at: '04/12/2026 09:30', error: null,
};
// ca/cr: dòng thêm/bỏ (PR đo trước khi máy tách hai số thì không có); y: loại việc Claude chọn
const stats = (c, cf, db, w, o, ca, cr, y = null) => ({ lv: null, c, cf, db, w, o, y, ...(ca == null ? {} : { ca, cr }) });
const change = (n, title, lane, hhmm, s) => [`#${n}`, title, lane, 10, 2, 1, hhmm, s];
const JOURNAL = {
  available: true, repo: 'x/y', checked_at: '04/12/2026 09:30', error: null, from: vnDay(now() - 20 * 864e5), to: TODAY,
  levels: [50, 300, 1000], highlights: [], next: [],
  days: {
    [TODAY]: { headline: 'Phiếu thu, phiếu chi', items: [['so-khach', 'Phiếu thu gọn hơn.']], changes: [
      change(105, 'Sửa chữ nút Lưu', 'bao-cao', '09:15', stats(null, null, false, '', '')),
      change(101, 'Sổ khách: màn nhập phiếu', 'so-khach', '10:30', stats(200, 4, false, 'Đổi màn nhập phiếu, không đụng cách tính tiền.', `${YESTERDAY} 16:00`, 170, 30, 'cai-thien')),
      change(102, 'Sổ khách: chữ trên phiếu', 'so-khach', '10:38', stats(150, 2, false, 'Chỉ sửa chỗ hiển thị.', `${TODAY} 08:00`, 120, 30)),
      change(103, 'Đội xe: bảng phiếu chi', 'doi-xe', '19:00', stats(20, 1, true, 'Đụng dữ liệu sổ nên phải kiểm kỹ.', `${TODAY} 17:00`, 15, 5, 'moi')),
    ] },
    [YESTERDAY]: { headline: 'Máy chạy', items: [], changes: [change(104, 'Máy: dọn tệp', 'he-thong', '11:00', stats(10, 1, false, '', ''))] },
  },
};

function makeServer(state) {
  return http.createServer((request, response) => {
    const route = new URL(request.url, 'http://x').pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    state.calls.push(`${request.method} ${route}`);
    if (route === '/api/v7/admin/viec') return out(BOARD);
    if (route === '/api/v7/nhat-ky') return out(JOURNAL);
    if (route === '/api/v7/customers') return out({ customers: [] });
    if (route.startsWith('/api/')) return out({}, 503);
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    return send(200, type, fs.readFileSync(file));
  });
}

async function withPage(fn, { viewport = { width: 1280, height: 800 }, hash = '', theme = null } = {}) {
  const shared = { calls: [] };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport })).newPage();
    await pinDate(page.context());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    if (theme) await page.addInitScript(value => localStorage.setItem('nk-theme', value), theme);
    await page.goto(`http://127.0.0.1:${server.address().port}/theo-doi-viec.html${hash}`);
    await page.locator('body[data-loaded][data-nk-loaded]').waitFor({ state: 'attached' });
    await fn(page, shared);
    assert.deepEqual(errors, []);
    assert.deepEqual(shared.calls.filter(call => call.startsWith('POST')), [], 'xem tab Hôm nay không gửi lệnh ghi');
  } finally {
    await browser.close();
    server.close();
  }
}

const rows = page => page.locator('#done-list .tdn-row');
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('Hôm nay: tab mặc định, dải số lớn, đang làm, dòng thời gian, việc trong ngày, khối lượng, lưới đóng góp', () => withPage(async (page, shared) => {
  assert.equal(await page.locator('#t-hom-nay').getAttribute('aria-selected'), 'true');
  assert.equal(await page.locator('#p-bang').isHidden(), true);
  assert.equal(await page.locator('#day-label').innerText(), `Hôm nay, ${wd(TODAY)} ${dm(TODAY)}`);
  assert.equal(await page.locator('#day-next').isDisabled(), true, 'không qua được ngày mai');
  // Ngoài phần chung của mọi trang (nút Hỏi đáp, huy hiệu Việc cần làm, tìm khách), trang chỉ đọc bảng việc và Nhật ký
  const shell = /^GET \/api\/v7\/(hoi|todo-badge|customers)$/;
  assert.deepEqual(shared.calls.filter(c => c.startsWith('GET /api/') && !shell.test(c)).sort(), ['GET /api/v7/admin/viec', 'GET /api/v7/nhat-ky'],
    'không gọi thêm đường nào cho tab Hôm nay');

  // Dải số lớn: việc lên web + mức, dòng code thêm/bỏ, giờ làm, chuỗi ngày; tên ô in hoa bằng CSS nên đọc textContent
  const kpi = i => page.locator('#kpis .tdn-kpi').nth(i);
  const label = i => kpi(i).locator('h3').textContent();
  assert.deepEqual(await Promise.all([0, 1, 2, 3].map(label)), ['Lên web hôm nay', 'Dòng code', 'Giờ làm', 'Chuỗi ngày']);
  assert.match(await kpi(0).innerText(), /3\s*việc\s*1 lớn · 1 vừa · 1 đang đo$/, 'mức nào không có việc thì không in');
  assert.deepEqual(await kpi(1).locator('.tdn-add, .tdn-del').allInnerTexts(), ['+305', '−65']);
  assert.match(await kpi(1).innerText(), /370 dòng · 7 file · 1 đổi dữ liệu sổ$/);
  // Giờ làm: cộng giờ từng việc lên web (19 giờ 40 + 2 giờ 5), chia theo khu nhiều trước ít sau; PR không rõ lúc bắt đầu không cộng
  assert.match(await kpi(2).innerText(), /21\s*giờ 45 phút\s*Sổ khách 19 giờ 40 · Đội xe 2 giờ 5$/);
  assert.match(await kpi(3).innerText(), /2\s*ngày liền\s*đang là kỷ lục/);
  assert.equal(await kpi(3).evaluate(n => n.classList.contains('tdn-hot')), false, 'chưa tới 7 ngày thì ô chưa nổi');
  // Hình nhỏ dưới số: cột 7 ngày (cột hôm nay sáng, cao theo ngày nhiều nhất), dải chia khu, 14 chấm chuỗi ngày
  const sparks = i => kpi(i).locator('.tdn-spark i').evaluateAll(n => n.map(b => [b.className, b.style.height]));
  assert.deepEqual((await sparks(0)).slice(-2), [['', '25%'], ['on', '100%']], 'hôm qua 1 thay đổi, hôm nay 4');
  assert.equal((await sparks(0)).length, 7);
  assert.deepEqual((await sparks(1)).slice(-1), [['on', '100%']]);
  assert.deepEqual(await kpi(2).locator('.tdn-split i').evaluateAll(n => n.map(i => i.className)), ['lv4', 'lv3'], 'khu nhiều giờ nhất đậm nhất');
  assert.equal(await kpi(3).locator('.tdn-streak i').count(), 14);
  assert.equal(await kpi(3).locator('.tdn-streak i.on').count(), 2);

  // Đang làm lúc này: đồng hồ tính từ lúc vào Đang làm, chạy từng giây; quá 7 ngày đổi màu
  assert.equal(await page.locator('#doing-n').innerText(), '1');
  assert.deepEqual(await page.locator('#doing-list .tdn-live-t').allInnerTexts(), ['Bot hỏi đáp: trả lời công nợ']);
  const timer = page.locator('#doing-list .tdn-timer');
  const first = await timer.innerText();
  assert.match(first, /^9 ngày \d\d:\d\d:\d\d$/);
  assert.equal(await timer.evaluate(n => n.classList.contains('old')), true);
  await page.waitForFunction(text => document.querySelector('#doing-list .tdn-timer').textContent !== text, first, { timeout: 3000 });

  // Dòng thời gian (Gantt gọn): mỗi việc một hàng theo lúc bắt đầu, thời gian làm ở cột phải; việc đang làm là thanh màu nhấn;
  // bắt đầu trước mép trái trục thì thanh mờ ở mép trái; PR không rõ lúc bắt đầu là một chấm
  const bars = page.locator('#tl .tdn-tl-row');
  assert.deepEqual(await bars.locator('.tdn-tl-name').allInnerTexts(),
    ['Bot hỏi đáp: trả lời công nợ', 'Sổ khách: phiếu thu gọn', 'Sửa chữ nút Lưu', 'Đội xe: phiếu chi']);
  assert.deepEqual(await bars.locator('.tdn-tl-dur').allInnerTexts(), ['đang làm', '19 giờ 40', '—', '2 giờ 5']);
  assert.deepEqual(await bars.locator('.tdn-tl-bar').evaluateAll(n => n.map(b => b.className)),
    ['tdn-tl-bar dang cut', 'tdn-tl-bar cut', 'tdn-tl-bar dot', 'tdn-tl-bar'], 'mọi thanh cùng một kiểu, chỉ khác khi đang làm');
  assert.equal(await bars.nth(2).evaluate(n => n.tagName), 'DIV', 'PR chưa có thẻ không bấm được');
  assert.equal(await page.locator('#tl .tdn-tl-now').count(), 4, 'vạch bây giờ trên mỗi dòng khi xem hôm nay');
  assert.equal(await page.locator('#tl .tdn-tl-text').count(), 0, 'không còn chữ cạnh thanh');
  assert.equal(await page.locator('#tl .tdn-tl-note').innerText(),
    'Vạch xanh: bây giờ · thanh mờ ở mép trái: bắt đầu từ ngày trước · chấm: không rõ lúc bắt đầu.');

  // Danh sách: nhóm theo khu (khu nhiều giờ làm trước, đầu nhóm có số việc và tổng giờ), trong nhóm mới nhất trước; PR chưa có
  // thẻ hiện tên PR, không bấm được, mức "Đang đo"
  const groups = page.locator('#done-list .tdn-group');
  assert.deepEqual(await groups.locator('.tdn-group-t').evaluateAll(n => n.map(g => g.textContent)), ['Sổ khách', 'Đội xe', 'Tổng quan & báo cáo']);
  assert.deepEqual(await groups.locator('.tdn-group-n').allInnerTexts(), ['1 việc · 19 giờ 40', '1 việc · 2 giờ 5', '1 việc']);
  assert.deepEqual(await rows(page).locator('.tdn-t').allInnerTexts(), ['Sổ khách: phiếu thu gọn', 'Đội xe: phiếu chi', 'Sửa chữ nút Lưu']);
  const [thu, chi, pr] = [0, 1, 2].map(i => rows(page).nth(i));
  assert.equal(await pr.evaluate(n => n.tagName), 'DIV');
  assert.equal(await pr.locator('.tdn-label').innerText(), 'Đang đo');
  assert.equal(await pr.locator('.tdn-meter .on').count(), 0);
  assert.deepEqual(await pr.locator('.tdn-size > *').allInnerTexts(), ['—'], 'không rõ giờ làm, chưa đo thì không có số dòng');
  assert.equal(await pr.locator('.tdn-type').count(), 0, 'chưa có loại việc thì không in nhãn');
  assert.equal(await thu.locator('.tdn-lv').getAttribute('data-lv'), '3');
  assert.equal(await thu.locator('.tdn-label').innerText(), 'Lớn');
  assert.equal(await thu.locator('.tdn-meter .on').count(), 3, 'bốn vạch, sáng bằng mức');
  assert.equal(await thu.locator('.tdn-why').innerText(), 'Đổi màn nhập phiếu, không đụng cách tính tiền.', 'câu của PR nhiều dòng nhất');
  const facts = row => row.locator('.tdn-facts > *').allInnerTexts();   // dấu "·" giữa các mục do CSS vẽ
  assert.deepEqual(await facts(thu), ['Lên web 10:40', `bắt đầu ${dm(YESTERDAY)} 15:00`]);
  assert.equal(await thu.locator('.tdn-type').innerText(), 'Cải thiện', 'loại việc của PR nhiều dòng nhất');
  assert.deepEqual(await thu.locator('.tdn-size > *').allInnerTexts(), ['19 giờ 40', '+290 −60 · 6 file'], 'giờ làm là số to bên phải');
  assert.equal(await chi.locator('.tdn-label').innerText(), 'Vừa', '20 dòng nhưng đụng dữ liệu sổ thì lên một bậc');
  assert.deepEqual(await facts(chi), ['Lên web 19:05', 'bắt đầu 17:00', 'đổi dữ liệu sổ']);
  assert.equal(await chi.locator('.tdn-type').innerText(), 'Mới');
  assert.deepEqual(await chi.locator('.tdn-size > *').allInnerTexts(), ['2 giờ 5', '+15 −5 · 1 file']);

  // Cột phải: Cần sếp quyết, Khối lượng (ô theo dòng code), lưới đóng góp
  assert.equal(await page.locator('#r-quyet').isVisible(), true);
  assert.deepEqual(await page.locator('#r-quyet-list .tdn-mini-t').allInnerTexts(), ['Báo cáo: chọn kỳ để so']);
  const tiles = page.locator('#tm .tdn-tm-tile');
  assert.deepEqual(await tiles.evaluateAll(n => n.map(t => [t.dataset.id, t.className])), [['v1', 'tdn-tm-tile lv3'], ['v2', 'tdn-tm-tile lv2']]);
  const [big, small] = await tiles.evaluateAll(n => n.map(t => t.getBoundingClientRect()).map(r => r.width * r.height));
  assert.ok(big > small * 10, 'ô 350 dòng to hơn hẳn ô 20 dòng');
  assert.match(await page.locator('#tm .tdn-tm-note').innerText(), /tổng 370 dòng · 1 việc đang đo/);
  const cg = day => page.locator(`#cg i[data-day="${day}"]`);
  assert.equal(await cg(TODAY).getAttribute('class'), 'q4 on');
  assert.equal(await cg(YESTERDAY).getAttribute('class'), 'q1');
  assert.match(await page.locator('#cg .tdn-cg-legend').innerText(), /^5 thay đổi trong 22 tuần/);

  // Biểu tượng GitHub đã thay hết chỗ giữ
  assert.equal(await page.locator('[data-octicon]').count(), 0);
  assert.ok(await page.locator('#t-hom-nay svg.octicon-pulse').count());

  // Bấm việc mở hộp xem kiểu PR của bảng
  await thu.click();
  await page.locator('#view-dialog').waitFor();
  assert.equal(await page.locator('#v-title').innerText(), 'Sổ khách: phiếu thu gọn');
}));

test('Hôm nay: chọn ngày trước rồi quay lại, đổi tab ghi địa chỉ, phím mũi tên chuyển tab, mở thẳng #bang', async () => {
  await withPage(async page => {
    await page.locator('#day-prev').click();
    assert.equal(await page.locator('#day-label').innerText(), `Hôm qua, ${wd(YESTERDAY)} ${dm(YESTERDAY)}`);
    assert.deepEqual(await rows(page).locator('.tdn-t').allInnerTexts(), ['Việc xong hôm qua']);
    const kpi = i => page.locator('#kpis .tdn-kpi').nth(i);
    assert.equal(await kpi(0).locator('h3').textContent(), `Lên web ngày ${dm(YESTERDAY)}`);
    assert.match(await kpi(0).innerText(), /1\s*việc\s*1 nhỏ$/);
    assert.equal(await kpi(1).locator('.tdn-num').innerText(), '10', 'PR đo trước khi tách thêm/bỏ: chỉ có tổng');
    assert.match(await kpi(3).innerText(), /1\s*ngày liền\s*kỷ lục 2 ngày$/);
    assert.deepEqual((await kpi(0).locator('.tdn-spark i').evaluateAll(n => n.map(b => b.className))).slice(-2), ['', 'on'], 'cột sáng là ngày đang chọn');
    assert.equal(await page.locator('#done-title').textContent(), `Đã lên web ngày ${dm(YESTERDAY)}`);
    assert.equal(await page.locator('#tl .tdn-tl-now').count(), 0, 'ngày cũ không có vạch bây giờ, không có việc đang làm');
    assert.equal(await page.locator(`#cg i[data-day="${YESTERDAY}"]`).getAttribute('class'), 'q1 on');
    await page.locator('#day-next').click();
    assert.equal(await rows(page).count(), 3);
    // Bấm ô của lưới đóng góp: xem ngày đó
    await page.locator(`#cg i[data-day="${YESTERDAY}"]`).click();
    assert.equal(await page.locator('#day-label').innerText(), `Hôm qua, ${wd(YESTERDAY)} ${dm(YESTERDAY)}`);
    await page.locator(`#cg i[data-day="${TODAY}"]`).click();

    await page.locator('#t-bang').click();
    assert.equal(new URL(page.url()).hash, '#bang');
    assert.equal(await page.locator('#p-bang').isVisible(), true);
    assert.equal(await page.locator('#kpis').isHidden(), true, 'dải ô số chỉ ở tab Hôm nay: bảng cần cả chiều cao');
    assert.equal(await page.locator('#t-bang-n').innerText(), '2', 'số việc chưa xong');
    await page.keyboard.press('ArrowRight');
    assert.equal(new URL(page.url()).hash, '#lich-su');
    assert.equal(await page.locator('#t-lich-su').evaluate(n => n === document.activeElement), true);
    assert.equal(await page.locator('#p-lich-su').isVisible(), true);
  });
  await withPage(async page => {
    assert.equal(await page.locator('#t-bang').getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('#p-hom-nay').isHidden(), true);
  }, { hash: '#bang' });
});

test('Màn trực: từ tab Bảng về Hôm nay, nền tối, ẩn menu và nút sửa; bấm lại hoặc Esc về như cũ', () => withPage(async page => {
  const theme = () => page.evaluate(() => document.documentElement.dataset.nkTheme);
  const before = await theme();
  assert.equal(before, 'light', 'người dùng đã chọn Sáng');
  const truc = page.locator('#truc');
  assert.equal(await truc.getAttribute('aria-pressed'), 'false');
  await truc.click();
  assert.equal(new URL(page.url()).hash, '#hom-nay');
  // Tab chuyển ở sự kiện hashchange (theo-doi-tab.js), tới sau cú bấm một nhịp: chờ panel hiện, không đọc ngay (CI Linux đỏ chập chờn)
  await page.locator('#p-hom-nay').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => document.body.classList.contains('td-truc')), true);
  assert.equal(await theme(), 'dark');
  assert.equal(await truc.getAttribute('aria-pressed'), 'true');
  assert.equal(await truc.innerText(), 'Thoát màn trực');
  for (const sel of ['.app-nav', '#add-open', '.tdn-tabs']) assert.equal(await page.locator(sel).isHidden(), true, `${sel} ẩn ở màn trực`);
  assert.ok(await noSideScroll(page));
  await truc.click();
  assert.equal(await page.evaluate(() => document.body.classList.contains('td-truc')), false);
  assert.equal(await theme(), before, 'trả lại chế độ Sáng/Tối người dùng đã chọn');
  assert.equal(await truc.innerText(), 'Màn trực');
  await truc.click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.body.classList.contains('td-truc'));
  assert.equal(await theme(), before);
}, { hash: '#bang', theme: 'light' }));

test('Hôm nay: không cuộn ngang ở 1280 và 390; chưa chọn thì Tối, áp cả trang; chọn Sáng thì nền trắng', async () => {
  await withPage(async page => assert.ok(await noSideScroll(page)));
  await withPage(async page => {
    assert.ok(await noSideScroll(page));
    const top = async sel => (await page.locator(sel).boundingBox()).y;
    assert.ok(await top('.tdn-done') < await top('#r-quyet'), 'màn hẹp: danh sách việc trước, cột phải xuống dưới');
  }, { viewport: { width: 390, height: 844 } });
  const bg = (page, sel) => page.locator(sel).evaluate(n => getComputedStyle(n).backgroundColor);
  await withPage(async page => {
    await page.emulateMedia({ colorScheme: 'light' });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.nkTheme), 'dark', 'chưa chọn thì Tối dù máy đang sáng');
    assert.equal(await bg(page, 'body'), 'rgb(13, 17, 23)');
    assert.equal(await bg(page, '.tdn-done'), 'rgba(0, 0, 0, 0)', 'khối không có hộp: nằm thẳng trên nền trang');
    await page.locator('#add-open').click();
    assert.equal(await bg(page, '#card-dialog'), 'rgb(21, 27, 35)', 'hộp thoại cũng tối');
  });
  await withPage(async page => {
    assert.equal(await bg(page, 'body'), 'rgb(255, 255, 255)');
    assert.equal(await page.locator('#mode button[aria-pressed="true"]').innerText(), 'Sáng');
  }, { theme: 'light' });
});
