const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// HOI-LOI-DAN-01: hộp "Lời dặn cho bot" trên trang Hỏi đáp, chỉ quản lý. Máy chủ giả phục vụ hoi-dap.html thật và đóng vai API
// (/api/v7/hoi cho trang chạy, /api/v7/admin/hoi-loi-dan và /api/v7/admin/hoi-loi-dan/thu như API thật trả). Dữ liệu giả.
const T1 = Date.UTC(2026, 11, 10, 2, 5);   // 09:05 10/12/2026 giờ VN
const T2 = Date.UTC(2026, 11, 11, 7, 30);  // 14:30 11/12/2026 giờ VN

const row = (diem, van, ly_do, tra_loi) => ({ diem, van, ly_do, tra_loi });
const CASES = [
  { cau: 'Câu một có tên KHACH AN?', luu: row('dung', 4, 'Gọn.', 'KHACH AN nợ 5 triệu.'), moi: row('dung', 5, 'Đúng điều hỏi.', 'KHACH AN nợ 5 triệu.') },
  { cau: 'Câu hai về tháng trước?', luu: row('dung', 4, 'Gọn.', 'Tháng trước nợ 7 triệu.'), moi: row('thieu', 3, 'Thiếu số.', 'Em chưa tra được.') },
  { cau: 'Câu ba so sánh hai khách?', luu: row('thieu', 2, 'Kể thêm lời khuyên.', 'KHACH AN nợ hơn. Anh nên nhắc.'), moi: row('dung', 4, 'Đủ ý.', 'KHACH AN nợ hơn 3 triệu.') },
];
const sideOf = rows => ({ dung: rows.filter(r => r.diem === 'dung').length, so_cau: rows.length, van_tong: rows.reduce((n, r) => n + r.van, 0), van_so: rows.length, khac_bo: 0 });

// Lần thử giả: POST bắt đầu ở bước 0, mỗi GET đang chạy sang bước kế (bước 1 giữ nguyên khi `hold`), tới bước 3 là xong.
function thuView(state) {
  const base = { con_lai: state.left, tran: 6, uoc_nano: 1_400_000_000 };
  if (state.thuText === null) return { trang_thai: 'chua', chu: null, luu: null, xong: 0, tong: 0, chi_phi_nano: 0, nguoi: null, luc: null, loi_thu: null, ket_qua: null, ...base };
  const head = { chu: state.thuText, luu: state.body.chu, nguoi: 'Phó', luc: T2, loi_thu: null, ...base };
  const step = state.thuStep;
  if (state.thuFail && step >= 2) return { trang_thai: 'loi', xong: 3, tong: 6, chi_phi_nano: 0, ket_qua: null, ...head, loi_thu: 'loi' };
  if (step === 0) return { trang_thai: 'chay', xong: 0, tong: 0, chi_phi_nano: 0, ket_qua: null, ...head };
  if (step < 3) return { trang_thai: 'chay', xong: step * 2, tong: 6, chi_phi_nano: 0, ket_qua: null, ...head };
  return { trang_thai: 'xong', xong: 6, tong: 6, chi_phi_nano: 1_456_000_000, ...head,
    ket_qua: { moi: sideOf(CASES.map(c => c.moi)), luu: sideOf(CASES.map(c => c.luu)), cau: CASES } };
}

function makeServer(state) {
  return http.createServer((request, response) => {
    const route = new URL(request.url, 'http://x').pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    let raw = '';
    request.on('data', chunk => { raw += chunk; });
    request.on('end', () => {
      if (route === '/api/v7/hoi' && request.method === 'GET') return out({ bat: true });
      if (route === '/api/v7/hoi/cuoc') return out({ cuoc: [] });
      if (route === '/api/v7/admin/hoi-loi-dan') {
        if (state.down) return out({ error: 'LOI_DAN_LOI', message: 'Bot chưa chạy hoặc không trả lời, chưa đọc hay lưu được lời dặn. Bạn thử lại sau ít phút.' }, 503);
        if (request.method === 'GET') { state.reads += 1; return out(state.body); }
        const { chu } = JSON.parse(raw);
        state.posts.push(chu);
        if (state.failSave) return out({ error: 'LOI_DAN_GHI_LOI', message: 'Bot chưa lưu được lời dặn. Bạn bấm Lưu lại.' }, 500);
        const text = chu.trim();
        const { lich_su: past, ...head } = state.body;
        state.body = { chu: text, sua: T2, nguoi: 'Phó', lich_su: head.sua ? [head, ...past] : past, tran: 2000 };
        return out(state.body);
      }
      if (route === '/api/v7/admin/hoi-loi-dan/thu') {
        if (state.thuDown) return out({ error: 'LOI_DAN_LOI', message: 'Bot chưa chạy hoặc không trả lời, chưa đọc hay lưu được lời dặn. Bạn thử lại sau ít phút.' }, 503);
        if (request.method === 'GET') {
          state.thuReads += 1;
          const view = thuView(state);
          if (view.trang_thai === 'chay' && !(state.thuHold && state.thuStep === 1)) state.thuStep += 1;
          return out(view);
        }
        const { chu } = JSON.parse(raw);
        state.thuPosts.push(chu);
        if (state.thuRefuse) return out({ error: 'LOI_DAN_THU_HET_LUOT', message: 'Hôm nay đã dùng hết lượt thử lời dặn. Ngày mai thử tiếp.' }, 429);
        state.thuText = chu.trim();
        state.thuStep = 0;
        const view = thuView(state);
        state.thuStep = 1;
        state.left -= 1;
        return out(view);
      }
      if (route.startsWith('/api/')) return out({}, 503);
      const file = path.join(__dirname, route === '/' ? 'hoi-dap.html' : route.replace(/^\//, ''));
      if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
      const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
      if (type === 'text/html' && state.role === 'user') {
        return send(200, type, fs.readFileSync(file, 'utf8').replace('<html lang="vi"', '<html lang="vi" data-role="user"'));
      }
      return send(200, type, fs.readFileSync(file));
    });
  });
}

async function withPage(state, fn) {
  const shared = { reads: 0, posts: [], body: { chu: '', sua: null, nguoi: null, lich_su: [], tran: 2000 },
    thuText: null, thuStep: 0, thuReads: 0, thuPosts: [], left: 6, ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const context = await browser.newContext({ viewport: { width: 1265, height: 560 }, timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/hoi-dap.html`);
    await page.waitForFunction(() => !document.getElementById('hdt-cau').disabled);
    await fn(page, shared);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}

test('Lời dặn cho bot: quản lý mở hộp, gõ, Lưu; lần sửa trước hiện kèm người, giờ; Dùng lại chép bản cũ; xóa hết chữ là Bỏ lời dặn', () => withPage({
  body: { chu: 'Xưng em.', sua: T1, nguoi: 'Chủ', lich_su: [], tran: 2000 },
}, async (page, state) => {
  const opener = page.locator('#hdt-ld-mo');
  assert.equal(await opener.isVisible(), true);
  assert.equal(await opener.evaluate(node => Math.round(node.getBoundingClientRect().height)), 40);
  await opener.click();
  const box = page.locator('#hdt-ld-chu');
  await page.waitForFunction(() => !document.getElementById('hdt-ld-chu').disabled);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-ld-chu');
  assert.equal(await box.inputValue(), 'Xưng em.');
  assert.equal(await page.locator('#hdt-ld-sua').textContent(), 'Sửa lần cuối: Chủ, 09:05 10/12/2026');
  assert.equal(await page.locator('#hdt-ld-so').textContent(), '8/2.000 chữ');
  assert.equal(await page.locator('#hdt-ld-cu').isVisible(), false);
  assert.equal(await page.locator('#hdt-ld-luu').isDisabled(), true);   // chưa đổi gì

  await box.fill('Xưng em, trả lời ngắn.');
  await page.click('#hdt-ld-luu');
  await page.waitForSelector('#hdt-ld-bao[data-loai="xong"]');
  assert.equal(await page.locator('#hdt-ld-bao').textContent(), 'Đã lưu. Bot dùng lời dặn này từ câu hỏi sau.');
  assert.deepEqual(state.posts, ['Xưng em, trả lời ngắn.']);
  assert.equal(await page.locator('#hdt-ld-sua').textContent(), 'Sửa lần cuối: Phó, 14:30 11/12/2026');
  assert.equal(await page.locator('#hdt-ld-cu-ten').textContent(), 'Các lần sửa trước (1)');
  await page.click('#hdt-ld-cu-ten');
  assert.equal(await page.locator('#hdt-ld-cu-ds li .hdt-ld-ban-dau span').textContent(), 'Chủ · 09:05 10/12/2026');
  await page.click('#hdt-ld-cu-ds .hdt-ld-dung');
  assert.equal(await box.inputValue(), 'Xưng em.');
  assert.equal(await page.locator('#hdt-ld-luu').isDisabled(), false);

  await box.fill('');
  assert.equal(await page.locator('#hdt-ld-luu').textContent(), 'Bỏ lời dặn');
  await page.click('#hdt-ld-luu');
  await page.waitForFunction(() => document.getElementById('hdt-ld-bao').textContent.startsWith('Đã bỏ lời dặn'));
  assert.deepEqual(state.posts, ['Xưng em, trả lời ngắn.', '']);
  assert.equal(await page.locator('#hdt-ld-cu-ten').textContent(), 'Các lần sửa trước (2)');
  const fits = await page.locator('#hdt-ld').evaluate(node => {
    const box = node.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= window.innerHeight && box.left >= 0 && box.right <= window.innerWidth;
  });
  assert.equal(fits, true);

  await page.click('.hdt-ld-thoi');
  assert.equal(await page.locator('#hdt-ld').isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-ld-mo');
}));

test('Lời dặn cho bot: Esc còn chữ chưa lưu thì không đóng mà nhắc; mở lại đọc lại từ máy chủ', () => withPage({}, async (page, state) => {
  await page.click('#hdt-ld-mo');
  await page.waitForFunction(() => !document.getElementById('hdt-ld-chu').disabled);
  assert.equal(await page.locator('#hdt-ld-sua').textContent(), 'Chưa có lời dặn.');
  assert.equal(await page.locator('#hdt-ld-luu').textContent(), 'Lưu lời dặn');
  await page.fill('#hdt-ld-chu', 'Chưa lưu');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#hdt-ld').isVisible(), true);
  assert.match(await page.locator('#hdt-ld-bao').textContent(), /chưa lưu/);
  await page.click('.hdt-ld-x');
  assert.equal(await page.locator('#hdt-ld').isVisible(), false);
  await page.click('#hdt-ld-mo');
  await page.waitForFunction(() => !document.getElementById('hdt-ld-chu').disabled);
  assert.equal(await page.inputValue('#hdt-ld-chu'), '');
  assert.equal(state.reads, 2);
  await page.keyboard.press('Escape');   // không có chữ chưa lưu: Esc đóng
  assert.equal(await page.locator('#hdt-ld').isVisible(), false);
}));

test('Lời dặn cho bot: bot tắt thì báo lỗi, ô khóa, không lưu được; lưu hỏng thì giữ chữ và báo', async () => {
  await withPage({ down: true }, async page => {
    await page.click('#hdt-ld-mo');
    await page.waitForSelector('#hdt-ld-bao[data-loai="loi"]');
    assert.match(await page.locator('#hdt-ld-bao').textContent(), /Bot chưa chạy/);
    assert.equal(await page.locator('#hdt-ld-chu').isDisabled(), true);
    assert.equal(await page.locator('#hdt-ld-luu').isDisabled(), true);
  });
  await withPage({ failSave: true }, async (page, state) => {
    await page.click('#hdt-ld-mo');
    await page.waitForFunction(() => !document.getElementById('hdt-ld-chu').disabled);
    await page.fill('#hdt-ld-chu', 'Xưng em.');
    await page.click('#hdt-ld-luu');
    await page.waitForSelector('#hdt-ld-bao[data-loai="loi"]');
    assert.equal(await page.locator('#hdt-ld-bao').textContent(), 'Bot chưa lưu được lời dặn. Bạn bấm Lưu lại.');
    assert.equal(await page.inputValue('#hdt-ld-chu'), 'Xưng em.');
    assert.equal(await page.locator('#hdt-ld-luu').isDisabled(), false);
    assert.deepEqual(state.posts, ['Xưng em.']);
  });
});

test('Lời dặn cho bot: người dùng không có nút; thanh thu hẹp thì nút chỉ còn biểu tượng', async () => {
  await withPage({ role: 'user' }, async (page, state) => {
    assert.equal(await page.locator('#hdt-ld-mo').isVisible(), false);
    assert.equal(await page.getByRole('link', { name: 'Hỏi qua WeChat' }).getAttribute('href'), '/noi-wechat.html');   // dòng này ai cũng có
    assert.equal(state.reads, 0);
  });
  await withPage({}, async page => {
    await page.click('#hdt-ls-thu');
    await page.waitForFunction(() => document.getElementById('hoi-dap-trang').dataset.ls === 'thu');
    const box = await page.locator('#hdt-ld-mo').boundingBox();
    assert.ok(box.width <= 40 && box.height === 40, JSON.stringify(box));
    const link = await page.getByRole('link', { name: 'Hỏi qua WeChat' }).boundingBox();
    assert.ok(link.width <= 40 && link.height === 40, JSON.stringify(link));
    assert.deepEqual(await page.locator('.hdt-ls-ld-chu').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width <= 1)), [true, true]);
  });
});

async function openWith(page, text) {
  await page.click('#hdt-ld-mo');
  await page.waitForFunction(() => !document.getElementById('hdt-ld-chu').disabled && document.getElementById('hdt-ld-thu-con').textContent !== '');
  await page.evaluate(() => { document.getElementById('hdt-ld-thu').dataset.poll = '30'; });   // hỏi nhanh cho test
  if (text != null) await page.fill('#hdt-ld-chu', text);
}

test('Thử lời dặn: nút chỉ sáng khi chữ khác bản đang lưu; thử thấy tiến độ, rồi bảng hai bên, kết luận và từng câu khác nhau lên đầu', () => withPage({
  body: { chu: 'Xưng em.', sua: T1, nguoi: 'Chủ', lich_su: [], tran: 2000 }, thuHold: true,
}, async (page, state) => {
  await openWith(page);
  const start = page.locator('#hdt-ld-thu-bat');
  assert.equal(await page.locator('#hdt-ld-thu-con').textContent(), 'Còn 6/6 lần thử hôm nay, mỗi lần khoảng 1,4 USD.');
  assert.equal(await start.isDisabled(), true);                       // chữ y hệt bản đang lưu
  assert.equal(await page.locator('#hdt-ld-thu-kq').isVisible(), false);
  await page.fill('#hdt-ld-chu', 'Xưng em, trả lời ngắn.');
  assert.equal(await start.isDisabled(), false);
  await page.fill('#hdt-ld-chu', 'Xưng em.');
  assert.equal(await start.isDisabled(), true);
  await page.fill('#hdt-ld-chu', '');                                  // bỏ lời dặn cũng là một lần thử
  assert.equal(await start.isDisabled(), false);
  await page.fill('#hdt-ld-chu', 'Xưng em, trả lời ngắn.');

  await start.click();
  await page.waitForFunction(() => document.getElementById('hdt-ld-thu-tin').textContent === 'Đang thử: 2/6 câu…');
  assert.equal(await start.textContent(), 'Đang thử…');
  assert.equal(await start.isDisabled(), true);
  assert.equal(await page.locator('#hdt-ld-thu-tien').isVisible(), true);
  assert.equal(await page.locator('#hdt-ld-thu-tien').evaluate(node => [node.value, node.max]).then(String), '2,6');
  assert.deepEqual(state.thuPosts, ['Xưng em, trả lời ngắn.']);
  state.thuHold = false;
  await page.waitForSelector('#hdt-ld-thu-kq:not([hidden])');
  assert.equal(await page.locator('#hdt-ld-thu-tien').isVisible(), false);
  assert.equal(await page.locator('#hdt-ld-thu-tin').isVisible(), false);
  assert.equal(await start.textContent(), 'Thử với câu mẫu');
  assert.equal(await page.locator('#hdt-ld-thu-con').textContent(), 'Còn 5/6 lần thử hôm nay, mỗi lần khoảng 1,4 USD.');

  // Kết quả nằm dưới ô gõ: thử xong thì khối được cuộn vào tầm nhìn của thân hộp.
  assert.equal(await page.locator('#hdt-ld-thu-ketluan').evaluate(node => {
    const box = node.getBoundingClientRect(), body = node.closest('.hdt-ld-than').getBoundingClientRect();
    return box.top >= body.top && box.bottom <= body.bottom;
  }), true);
  assert.equal(await page.locator('#hdt-ld-thu-ketluan').textContent(), 'Lời dặn mới làm sai thêm 1 câu, đúng thêm 1 câu: xem từng câu bên dưới.');
  assert.equal(await page.locator('#hdt-ld-thu-ketluan').getAttribute('data-loai'), 'xau');
  const table = await page.locator('#hdt-ld-thu-bang tr').evaluateAll(rows => rows.map(r => [...r.children].map(c => c.textContent)));
  assert.deepEqual(table, [['', 'Đang lưu', 'Đang gõ'], ['Trả lời đúng', '2/3', '2/3'], ['Văn phong (1-5)', '3,3', '4,0']]);
  assert.equal(await page.locator('#hdt-ld-thu-luc').textContent(), 'Lần thử lúc 14:30 11/12/2026, Phó · tốn khoảng 1,46 USD');
  assert.equal(await page.locator('#hdt-ld-thu-khac').isVisible(), false);
  assert.equal(await page.locator('#hdt-ld-thu-cu').isVisible(), false);   // ô gõ đúng là chữ vừa thử

  assert.equal(await page.locator('#hdt-ld-thu-cau-ten').textContent(), 'Xem từng câu (3)');
  assert.equal(await page.locator('#hdt-ld-thu-ds').isVisible(), false);
  await page.click('#hdt-ld-thu-cau-ten');
  assert.deepEqual(await page.locator('#hdt-ld-thu-ds .hdt-ld-thu-hoi').allTextContents(),
    ['Câu hai về tháng trước?', 'Câu ba so sánh hai khách?', 'Câu một có tên KHACH AN?']);   // hai câu khác nhau lên đầu
  assert.deepEqual(await page.locator('#hdt-ld-thu-ds li').evaluateAll(items => items.map(item => item.hasAttribute('data-khac'))), [true, true, false]);
  const first = await page.locator('#hdt-ld-thu-ds li').first().evaluate(item => ({
    names: [...item.querySelectorAll('.hdt-ld-thu-ben-ten')].map(n => n.textContent),
    marks: [...item.querySelectorAll('.hdt-ld-thu-diem')].map(n => [n.textContent, n.dataset.diem]),
    style: [...item.querySelectorAll('.hdt-ld-thu-nhan span:last-child')].map(n => n.textContent),
    answers: [...item.querySelectorAll('.hdt-ld-thu-chu')].map(n => n.textContent) }));
  assert.deepEqual(first, { names: ['Đang lưu', 'Đang gõ'], marks: [['Đúng', 'dung'], ['Sai', 'sai']], style: ['Văn phong 4/5', 'Văn phong 3/5'],
    answers: ['Tháng trước nợ 7 triệu.', 'Em chưa tra được.'] });

  // Sửa chữ sau khi thử: bảng giữ, có dòng nhắc và nút chép lại chữ đã thử.
  await page.fill('#hdt-ld-chu', 'Xưng em, trả lời ngắn, nói thêm.');
  assert.equal(await page.locator('#hdt-ld-thu-cu').isVisible(), true);
  assert.equal(await page.locator('#hdt-ld-thu-kq').isVisible(), true);
  await page.click('#hdt-ld-thu-chep');
  assert.equal(await page.inputValue('#hdt-ld-chu'), 'Xưng em, trả lời ngắn.');
  assert.equal(await page.locator('#hdt-ld-thu-cu').isVisible(), false);
  assert.equal(await page.locator('#hdt-ld-so').textContent(), '22/2.000 chữ');
  const fits = await page.locator('#hdt-ld').evaluate(node => { const box = node.getBoundingClientRect(); return box.top >= 0 && box.bottom <= window.innerHeight; });
  assert.equal(fits, true);
  await page.click('#hdt-ld-luu');                                     // thử xong vẫn Lưu như cũ
  await page.waitForSelector('#hdt-ld-bao[data-loai="xong"]');
  assert.equal(await start.isDisabled(), true);                       // đã lưu thì chữ y hệt bản đang lưu
}));

test('Thử lời dặn: đóng hộp thì dừng hỏi, lần thử vẫn chạy; mở lại thấy tiếp và ra kết quả (kết quả của chữ khác thì có dòng nhắc)', () => withPage({
  body: { chu: 'Xưng em.', sua: T1, nguoi: 'Chủ', lich_su: [], tran: 2000 }, thuHold: true,
}, async (page, state) => {
  await openWith(page, 'Xưng em, ngắn.');
  await page.click('#hdt-ld-thu-bat');
  await page.waitForFunction(() => document.getElementById('hdt-ld-thu-tin').textContent === 'Đang thử: 2/6 câu…');
  await page.click('.hdt-ld-x');
  const reads = state.thuReads;
  await page.waitForTimeout(200);
  assert.equal(state.thuReads, reads);                                // đóng hộp: không hỏi nữa

  await openWith(page);
  await page.waitForFunction(() => document.getElementById('hdt-ld-thu-tin').textContent === 'Đang thử: 2/6 câu…');
  assert.equal(await page.locator('#hdt-ld-thu-bat').isDisabled(), true);
  state.thuHold = false;
  await page.waitForSelector('#hdt-ld-thu-kq:not([hidden])');
  // Hộp mở lại đọc chữ đang lưu vào ô; kết quả là của chữ đã thử, nên có dòng nhắc và nút chép.
  assert.equal(await page.inputValue('#hdt-ld-chu'), 'Xưng em.');
  assert.equal(await page.locator('#hdt-ld-thu-cu').isVisible(), true);
  await page.click('#hdt-ld-thu-chep');
  assert.equal(await page.inputValue('#hdt-ld-chu'), 'Xưng em, ngắn.');
}));

test('Thử lời dặn: hết lượt, lần thử hỏng, bot tắt đều báo trong khối và giữ chữ đã gõ', async () => {
  await withPage({ thuRefuse: true }, async (page, state) => {
    await openWith(page, 'Xưng em.');
    await page.click('#hdt-ld-thu-bat');
    await page.waitForSelector('#hdt-ld-thu-tin[data-loai="loi"]');
    assert.equal(await page.locator('#hdt-ld-thu-tin').textContent(), 'Hôm nay đã dùng hết lượt thử lời dặn. Ngày mai thử tiếp.');
    assert.equal(await page.inputValue('#hdt-ld-chu'), 'Xưng em.');
    assert.equal(await page.locator('#hdt-ld-thu-bat').isDisabled(), false);
    assert.equal(await page.locator('#hdt-ld-thu-kq').isVisible(), false);
    assert.equal(state.thuReads, 1);                                   // chỉ lần đọc lúc mở hộp
  });
  await withPage({ thuFail: true }, async page => {
    await openWith(page, 'Xưng em.');
    await page.click('#hdt-ld-thu-bat');
    await page.waitForSelector('#hdt-ld-thu-tin[data-loai="loi"]');
    assert.equal(await page.locator('#hdt-ld-thu-tin').textContent(), 'Lần thử bị lỗi: bot hay sổ không trả lời. Bạn bấm Thử lại.');
    assert.equal(await page.locator('#hdt-ld-thu-bat').isDisabled(), false);
    assert.equal(await page.locator('#hdt-ld-thu-kq').isVisible(), false);
  });
  await withPage({ left: 0 }, async page => {
    await openWith(page, 'Xưng em.');
    assert.equal(await page.locator('#hdt-ld-thu-con').textContent(), 'Còn 0/6 lần thử hôm nay, mỗi lần khoảng 1,4 USD.');
    assert.equal(await page.locator('#hdt-ld-thu-bat').isDisabled(), true);
  });
  await withPage({ thuDown: true }, async page => {
    await page.click('#hdt-ld-mo');
    await page.waitForSelector('#hdt-ld-thu-tin[data-loai="loi"]');
    assert.match(await page.locator('#hdt-ld-thu-tin').textContent(), /Bot chưa chạy/);
    assert.equal(await page.locator('#hdt-ld-thu-bat').isDisabled(), true);
  });
});

test('Thử lời dặn: người dùng không có khối thử và trang không hỏi lần thử', () => withPage({ role: 'user' }, async (page, state) => {
  assert.equal(await page.locator('#hdt-ld-thu-bat').isVisible(), false);
  assert.equal(state.thuReads, 0);
}));
