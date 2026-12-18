const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// MAY-CHAY-01: tab Máy chạy. Dữ liệu giả; trang chỉ xem nên không được có lệnh POST nào ngoài presence. Văn phòng vẽ lượt đối soát với
// Sheet sổ nợ, xem lại lượt và diễn tập gỡ 10/12/2026 cùng máy đối soát.
const at = (h, m, s = 0, day = '2026-11-06') => `${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}+07:00`;
const JOBS = [
  { id: 'reconcile', name: 'So sổ với booking', does: 'So chuyến booking với sổ web, không ghi', every: 'Mỗi giờ, 7–22 giờ', last: at(9, 5), next: at(10, 5), state: 'ok' },
  { id: 'sheet', name: 'Bản chụp Sheet', does: 'Đọc CONT_NGUON, CONT_BO', every: '15 phút một lần', last: at(9, 30), next: at(9, 45), state: 'ok' },
  { id: 'ps', name: 'Bảng PS', does: 'Đọc bảng phụ phí PS', every: '15 phút một lần', last: null, next: null, state: 'failed' },
];
const TASKS = { 'kh-9-lech': { title: 'kh-9 còn lệch', body: 'Đã 4 lượt liền với kh-9. Cần chủ sổ xem.', level: 'warn' }, 'sao-luu-tre': { title: 'Sao lưu trễ', body: 'Cần xem.', level: 'urgent' } };
const AUTO = [{ at: at(8, 12), kind: 'table', customer_id: 7, container: 'CONT1', unit_price_vnd: '260800000', before_unit_price_vnd: '248300000' }];
const base = () => ({ now: at(9, 40), jobs: JOBS, office: { state: 'idle', tasks: TASKS, updated_at: at(9, 15), model_called_at: at(9, 15) }, auto: AUTO });
const CUSTOMERS = [{ id: 7, name: 'KHACH BAY', status: 'active' }, { id: 9, name: 'KHACH CHIN', status: 'active' }];

function makeServer(state) {
  return http.createServer((request, response) => {
    const url = new URL(request.url, 'http://x'), route = url.pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    state.calls.push(`${request.method} ${route}`);
    if (route === '/api/v7/machine/now') return state.down ? out({ error: 'X' }, 503) : out(state.data());
    if (route === '/api/v7/customers') return out({ customers: CUSTOMERS });
    if (route.startsWith('/api/v7/presence')) return out({ people: [] });
    if (route.startsWith('/api/')) return out({}, 503);
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    return send(200, type, fs.readFileSync(file));
  });
}

async function withPage(state, fn, viewport = { width: 1265, height: 560 }) {
  const shared = { calls: [], down: false, data: base, ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/may-chay.html`);
    await page.waitForFunction(() => document.getElementById('now').textContent !== 'Đang tải…');
    await fn(page, shared);
    if (!shared.allowErrors) assert.deepEqual(errors, []);
    assert.deepEqual(shared.calls.filter(call => call.startsWith('POST') && !call.includes('presence')), [], 'trang chỉ xem không gửi lệnh ghi');
  } finally {
    await browser.close();
    server.close();
  }
}
const now = page => page.locator('#now').innerText();
// Trang hỏi /api/v7/machine/now lần lượt (may-chay-ui.js poll): lần hỏi sau chỉ đi khi lần trước đã áp vào trang và vẽ.
// Thấy hai lần hỏi kể từ lúc gọi thì chắc chắn có ít nhất một bản mới đã áp, không phụ thuộc máy nhanh hay chậm.
async function pollsApplied(page) {
  const isPoll = request => new URL(request.url()).pathname === '/api/v7/machine/now';
  await page.waitForRequest(isPoll);
  await page.waitForRequest(isPoll);
}

test('Máy chạy: dòng trạng thái nêu lượt so booking kế và job cần xem; việc máy ghi hôm nay; không còn văn phòng hay dải lượt', () => withPage({}, async page => {
  assert.equal(await now(page), 'So sổ với booking đang nghỉ, lượt kế 10:05. Cần xem: Bảng PS.');
  assert.equal(await page.locator('#lamp').getAttribute('class'), 'lamp bad');
  for (const gone of ['#office', '#scrub', '#live-pill', '#sheet-off', '.slot', '[data-drill]']) assert.equal(await page.locator(gone).count(), 0, gone);
  const cards = await page.locator('#cards').innerText();
  assert.ok(cards.includes('Hôm nay máy đã ghi 1 việc'), cards);
  assert.ok(cards.includes('248.300.000 đ → 260.800.000 đ'), cards);
  assert.ok((await page.locator('#cards a').first().getAttribute('href')).includes('customer=7'));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  const jobs = await page.locator('.jobs h2').boundingBox();
  assert.ok(jobs.y + jobs.height <= 560, `bảng job bắt đầu trong khung 560: ${jobs.y + jobs.height}`);
  assert.equal((await page.locator('.app-nav nav a.active').innerText()).split('\n')[0], 'Quản trị');   // QUYEN-02
  assert.equal(await page.locator('nav.admin-tabs a.active').innerText(), 'Máy chạy');
  const menu = await page.locator('.app-nav nav a').last().boundingBox();
  assert.ok(menu.y + menu.height <= 560, `mục cuối menu lọt khung: ${menu.y + menu.height}`);
}));

test('Máy chạy: chưa ghi gì hôm nay thì nói rõ; mất kết nối thì báo, đèn đỏ', () => withPage({ data: () => ({ ...base(), auto: [], jobs: JOBS.slice(0, 2) }) }, async (page, state) => {
  assert.equal(await page.locator('#cards').innerText(), 'Hôm nay máy chưa ghi gì vào sổ');
  assert.equal(await page.locator('#lamp').getAttribute('class'), 'lamp ok');
  state.down = true;
  await page.waitForFunction(() => document.getElementById('now').textContent.startsWith('Mất kết nối'), null, { timeout: 8000 });
  assert.equal(await page.locator('#lamp').getAttribute('class'), 'lamp bad');
}));

test('Máy chạy: job đang chạy thì nói ngay, xong thì vào nhật ký kèm số giây thật', () => {
  let jobs = JOBS;
  return withPage({ data: () => ({ ...base(), jobs }) }, async page => {
    jobs = JOBS.map(job => (job.id === 'sheet' ? { ...job, state: 'running', started: at(9, 45, 0), ended: null } : job));
    await page.waitForFunction(() => document.getElementById('now').textContent.includes('Bản chụp Sheet đang chạy'), null, { timeout: 6000 });
    assert.ok((await page.locator('#log').innerText()).includes('Bản chụp Sheet đang chạy'), 'nhật ký đổi cùng lúc với dòng trạng thái');
    jobs = JOBS.map(job => (job.id === 'sheet' ? { ...job, state: 'ok', started: at(9, 45, 0), ended: at(9, 45, 4) } : job));
    await page.waitForFunction(() => document.getElementById('log').textContent.includes('Bản chụp Sheet xong, 4 giây'), null, { timeout: 6000 });
    assert.ok(!(await now(page)).includes('đang chạy'));
    assert.ok(!(await page.locator('#log').innerText()).includes('đang chạy'), 'cùng một lần chạy chỉ còn một dòng');
  });
});

test('Máy chạy: việc máy ghi qua hộp chờ cũng hiện trong "hôm nay", gom theo sổ, nói rõ chuyến chưa có giá', () => withPage({ data: () => ({ ...base(), auto: [
  { at: at(9, 31), kind: 'table', customer_id: 9, container: 'CONT1', unit_price_vnd: '12000000', before_unit_price_vnd: null },
  { at: at(9, 32), kind: 'trip', customer_id: 7, container: 'CONT2', pending: true },
  { at: at(9, 33), kind: 'trip', customer_id: 7, container: 'CONT3', pending: false },
] }) }, async page => {
  await page.waitForFunction(() => document.getElementById('cards').textContent.includes('Thêm chuyến'));
  const text = await page.locator('#cards').innerText();
  assert.ok(text.includes('Hôm nay máy đã ghi 2 việc'), text);   // một thẻ mỗi sổ và loại việc
  assert.ok(text.includes('— → 12.000.000 đ'), text);
  assert.ok(text.includes('2 chuyến theo Sheet; 1 chưa có giá nên chưa cộng nợ'), text);
  assert.ok(text.indexOf('Thêm chuyến') < text.indexOf('Điền giá theo bảng'), 'mới nhất lên trên');
  const cut = await page.evaluate(() => [...document.querySelectorAll('#cards .card, #cards .why, #log span')].filter(node => node.scrollWidth > node.clientWidth + 1 && node.clientWidth > 0).map(node => node.textContent.slice(0, 40)));
  assert.deepEqual(cut, [], 'chữ trong khung bên phải xuống dòng, không bị cắt');
}));

test('Máy chạy: bảng việc đổi mã khách thành tên, có link sổ, báo do AI viết; đếm và màu trên nhãn', () => withPage({}, async page => {
  assert.equal(await page.locator('#task-n').innerText(), '2');
  assert.equal(await page.locator('#task-n').getAttribute('class'), 'cn-count is-alert');
  await page.locator('#tab-tasks').click();
  const text = await page.locator('#tasks').innerText();
  assert.ok(text.includes('KHACH CHIN còn lệch'), text);
  assert.ok(text.includes('Đã 4 lượt liền với KHACH CHIN'), text);
  assert.ok(!text.includes('kh-9'), text);
  assert.ok(text.includes('do AI viết'), text);
  assert.ok((await page.locator('#tasks a').first().getAttribute('href')).includes('customer=9'));
  await page.locator('#tab-money').click();
  assert.equal(await page.locator('#money-box').isVisible(), true);
}));

test('Máy chạy: chưa có Hermes thì nói chưa chạy; nội dung thẻ không chèn được HTML', () => withPage({ data: () => ({ ...base(), office: { state: 'off', tasks: { a: { title: '<img src=x onerror=alert(1)>', body: '<b>x</b>', level: 'info' } }, updated_at: null } }) }, async page => {
  await page.locator('#tab-tasks').click();
  assert.ok((await page.locator('#tasks').innerText()).includes('Hermes chưa chạy lần nào'));
  assert.equal(await page.locator('#tasks img').count(), 0);
  assert.ok((await page.locator('#tasks').innerText()).includes('<img src=x'));
}));

test('Máy chạy: bảng job hiện tình trạng, thiếu lịch là gạch; khổ hẹp không tràn trang', () => withPage({}, async page => {
  const rows = await page.locator('#jobs-body tr').allInnerTexts();
  assert.ok(rows[0].includes('So sổ với booking'));
  assert.ok(rows[2].includes('Lần trước lỗi'));
  assert.ok(rows[2].includes('—'));
  const wide = await page.evaluate(() => { const limit = document.documentElement.clientWidth; return document.documentElement.scrollWidth <= limit ? [] : [...document.querySelectorAll('body *')].filter(node => node.getBoundingClientRect().right > limit + 1 && !node.closest('.officebox, .cn-table-wrap')).map(node => `${node.tagName}#${node.id}.${node.className}:${(node.textContent ?? '').slice(0, 30)}:${node.parentElement.className}`).slice(0, 8); });
  assert.deepEqual(wide, [], 'khổ điện thoại không tràn ngang');
  // DIEN-THOAI-NUT-01: hai tab và Làm mới cao ít nhất 40px trên điện thoại.
  const low = await page.evaluate(() => [...document.querySelectorAll('.mc .tabs button, .mc #refresh-data')]
    .filter(el => el.getClientRects().length && el.getBoundingClientRect().height < 40).map(el => `${el.className}:${el.textContent.trim().slice(0, 20)}`));
  assert.deepEqual(low, []);
}, { width: 420, height: 800 }));

// ZALO-AGENT-01: nhóm "Máy Zalo". Máy chủ giả trả phần `zalo` đúng hợp đồng (mã, số, giờ); trang đổi thành câu thường.
const zaloView = (over = {}, processors = [{ id: 'bundle', state: 'ok', lag: 0, minutes: null, error: null }]) => ({
  state: 'ok', at: at(9, 39), silent_minutes: 1, selected_groups: 2, identity: 'attached', quiet_minutes: 1, processors, push_error: null, ...over,
});
const withZalo = zalo => ({ data: () => ({ ...base(), ...(zalo ? { zalo } : {}) }) });
const zaloRows = page => page.locator('#zalo-rows li').allInnerTexts().then(rows => rows.map(row => row.replace(/\s+/g, ' ').trim()));
const noOverflow = page => page.evaluate(() => {
  const limit = document.documentElement.clientWidth;
  return document.documentElement.scrollWidth <= limit ? [] : [...document.querySelectorAll('.zalo, .zalo *')]
    .filter(node => node.getBoundingClientRect().right > limit + 1).map(node => `${node.tagName}:${node.textContent.slice(0, 30)}`);
});

for (const [name, viewport] of [['1280×720', { width: 1280, height: 720 }], ['390px', { width: 390, height: 780 }]]) {
  test(`Máy chạy (${name}): nhóm "Máy Zalo" chưa có file báo về thì một câu, không lỗi trang`, () => withPage(withZalo(null), async page => {
    assert.equal(await page.locator('#zalo-head').innerText(), 'Chưa có máy Zalo báo về');
    assert.deepEqual(await zaloRows(page), []);
    assert.deepEqual(await noOverflow(page), []);
  }, viewport));

  test(`Máy chạy (${name}): nhóm "Máy Zalo" hiện bốn trạng thái bằng câu thường, mỗi bộ xử lý một dòng`, async () => {
    await withPage(withZalo(zaloView({}, [{ id: 'bundle', state: 'ok', lag: 0, minutes: null, error: null },
      { id: 'insurance', state: 'ok', lag: 0, minutes: null, error: null }])), async page => {
      assert.equal(await page.locator('#zalo-head').innerText(), 'Máy Zalo báo lúc 09:39 · 2 nhóm đã chọn');
      assert.deepEqual(await zaloRows(page), ['Gói chat Đang chạy, kịp tin mới', 'Bảo hiểm Đang chạy, kịp tin mới']);
      assert.deepEqual(await noOverflow(page), []);
    }, viewport);
    await withPage(withZalo(zaloView({ identity: 'waiting_for_zalo' })), async page => {
      assert.deepEqual(await zaloRows(page), ['Gói chat Zalo chưa mở trên máy Zalo']);
      assert.deepEqual(await noOverflow(page), []);
    }, viewport);
    await withPage(withZalo(zaloView({}, [{ id: 'bundle', state: 'slow', lag: 4, minutes: 12, error: null }])), async page => {
      assert.deepEqual(await zaloRows(page), ['Gói chat Chậm 12 phút']);
      assert.deepEqual(await noOverflow(page), []);
    }, viewport);
    await withPage(withZalo(zaloView({ state: 'silent', at: at(8, 5), silent_minutes: 95 })), async page => {
      assert.deepEqual(await zaloRows(page), ['Gói chat Không nghe máy Zalo từ 08:05']);
      assert.match(await page.locator('#zalo-head').innerText(), /^Máy Zalo báo lúc 08:05/);
      assert.deepEqual(await noOverflow(page), []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    }, viewport);
  });
}

// ZALO-BOT-01: nhóm "Bot Zalo hỏi đáp", ẩn hẳn khi chưa cài bot; cùng kiểu dòng với "Máy Zalo".
const botView = (over = {}) => ({ state: 'ok', at: at(9, 39), silent_minutes: 1, enabled: true, kenh: 'online', kenh_code: null, kenh_minutes: 30,
  error: null, counts: { answered: 4 }, ...over });
const botRows = page => page.locator('#bot-rows li').allInnerTexts().then(rows => rows.map(row => row.replace(/\s+/g, ' ').trim()));

for (const [name, viewport] of [['1280×720', { width: 1280, height: 720 }], ['390px', { width: 390, height: 780 }]]) {
  test(`Máy chạy (${name}): nhóm "Bot Zalo" ẩn khi chưa cài bot, hiện câu thường khi bộ não báo về`, async () => {
    await withPage({ data: () => base() }, async page => {
      assert.equal(await page.locator('#bot').isHidden(), true);
    }, viewport);
    await withPage({ data: () => ({ ...base(), zalo_bot: botView({ kenh: 'login_required', kenh_minutes: 25 }) }) }, async page => {
      assert.equal(await page.locator('#bot-head').innerText(), 'Bot Zalo báo lúc 09:39');
      assert.deepEqual(await botRows(page), ['Nick phụ Cần quét QR đăng nhập lại (25 phút)', 'Hôm nay 4 câu đã trả lời']);
      assert.deepEqual(await noOverflow(page), []);
    }, viewport);
  });
}

test('Máy chạy: nhóm "Máy Zalo" đổi theo lượt hỏi kế tiếp, không cần tải lại trang', () => {
  let zalo = zaloView();
  return withPage({ data: () => ({ ...base(), zalo }) }, async page => {
    assert.deepEqual(await zaloRows(page), ['Gói chat Đang chạy, kịp tin mới']);
    zalo = zaloView({ identity: 'waiting_for_zalo' });
    await pollsApplied(page);
    await page.locator('#zalo-rows li', { hasText: 'Zalo chưa mở trên máy Zalo' }).waitFor();
    zalo = zaloView({ state: 'silent', at: at(9, 20) });
    await page.locator('#zalo-rows li', { hasText: 'Không nghe máy Zalo từ 09:20' }).waitFor();
  });
});

test('Máy chạy: một lần vẽ lỗi không làm trang thôi hỏi máy chủ', () => withPage({}, async (page, shared) => {
  // Trước đây lượt hỏi chỉ hẹn lượt kế SAU khi vẽ: vẽ ném lỗi một lần (tab còn JS cũ, dữ liệu bản API mới) là trang thôi hỏi máy
  // chủ tới khi tải lại.
  shared.allowErrors = true;   // lỗi vẽ do test cố ý gây ra
  await page.evaluate(() => {
    const real = MayChayModel.idleLine, seen = { failed: false, after: 0 };
    globalThis.__veLoi = seen;
    MayChayModel.idleLine = (...args) => {
      if (!seen.failed) { seen.failed = true; throw new Error('vẽ lỗi'); }
      seen.after += 1;
      return real(...args);
    };
  });
  await page.waitForFunction(() => globalThis.__veLoi.failed && globalThis.__veLoi.after > 0, null, { timeout: 10000 });
}));

// JOB-01 phần 2: khối "Mọi job". Tông và câu do máy chủ tính (web/v7_job_status.py); trang chỉ xếp: dòng cần xem luôn hiện,
// dòng ổn gập lại. Dữ liệu giả.
const ALL_JOBS = [
  { machine: 'hao', name: 'Máy chủ hao', head: 'Báo lúc 09:38', tone: 'ok', jobs: [
    { id: 'api', name: 'API + web', every: 'luôn chạy', state: 'ok', tone: 'ok', text: 'Đang chạy', last: null, next: null, commit: null, dirty: null },
    { id: 'hermes-web', name: 'Hermes của web', every: 'luôn chạy', state: 'running', tone: 'ok', text: 'Đang chạy từ 08:00 ngày 06/11', last: null, next: null, commit: null, dirty: null }] },
  { machine: 'msi', name: 'MSI', head: 'Báo lúc 09:37', tone: 'bad', jobs: [
    { id: 'gia-wechat', name: 'Giá WeChat', every: 'mỗi giờ', state: 'failed', tone: 'bad', text: 'Lỗi 2 lượt liền', last: at(9, 0), next: at(10, 0), commit: 'abc1234', dirty: 2 },
    { id: 'zalu-collector', name: 'Zalu: bộ gom tin', every: 'mỗi phút', state: 'ok', tone: 'ok', text: 'Ổn', last: at(9, 37), next: at(9, 38), commit: null, dirty: null }] },
  { machine: 'anhhao', name: 'PC anhhao', head: 'Im từ 18:10 ngày 05/11', tone: 'bad', jobs: [
    { id: 'zalo-boss-alert', name: 'Báo tin sếp', every: 'luôn chạy', state: 'nodata', tone: 'off', text: 'Im từ 18:10 ngày 05/11', last: null, next: null, commit: null, dirty: null }] },
];
const allJobRows = page => page.locator('#alljobs-machines li:visible').allInnerTexts().then(rows => rows.map(row => row.replace(/\s+/g, ' ').trim()));

for (const [name, viewport] of [['1280×720', { width: 1280, height: 720 }], ['390px', { width: 390, height: 780 }]]) {
  test(`Máy chạy (${name}): khối "Mọi job" ẩn khi máy chủ chưa gửi; có thì chỉ hiện chỗ cần xem, phần ổn gập lại`, async () => {
    await withPage({ data: () => base() }, async page => {
      assert.equal(await page.locator('#alljobs').isHidden(), true);
    }, viewport);
    await withPage({ data: () => ({ ...base(), all_jobs: ALL_JOBS }) }, async page => {
      assert.equal(await page.locator('#alljobs-head').innerText(), '2 chỗ cần xem trong 5 job');
      assert.deepEqual(await allJobRows(page), ['Giá WeChat Lỗi 2 lượt liền · lần trước 09:00 6/11 · lần kế 10:00 6/11 · bản abc1234, 2 file sửa tay']);
      assert.deepEqual(await page.locator('.aj-machine h3').allInnerTexts(), ['Máy chủ hao Báo lúc 09:38', 'MSI Báo lúc 09:37', 'PC anhhao Im từ 18:10 ngày 05/11']);
      await page.locator('details[data-machine="anhhao"] summary').click();
      await pollsApplied(page);
      assert.equal(await page.locator('details[data-machine="anhhao"]').getAttribute('open'), '', 'mở rồi thì lượt hỏi kế không gập lại');
      assert.ok((await allJobRows(page)).includes('Báo tin sếp Im từ 18:10 ngày 05/11'));
      assert.deepEqual(await noOverflow(page), []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    }, viewport);
  });
}

test('Máy chạy: khối "Mọi job" không chèn được HTML từ tên hay câu', () => withPage({ data: () => ({ ...base(), all_jobs: [
  { machine: 'msi', name: '<b>x</b>', head: '<i>y</i>', tone: 'bad', jobs: [{ id: 'a', name: '<img src=x onerror=alert(1)>', state: 'failed', tone: 'bad', text: '<u>z</u>' }] }] }) }, async page => {
  assert.equal(await page.locator('#alljobs img, #alljobs u, #alljobs-machines b b').count(), 0);
  assert.deepEqual(await allJobRows(page), ['<img src=x onerror=alert(1)> <u>z</u>']);
}));
