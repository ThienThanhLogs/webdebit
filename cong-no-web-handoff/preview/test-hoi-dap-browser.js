const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// HOI-WEB-01: ô chat hỏi đáp. Trang thử chỉ nạp cong-no-net.js + hoi-dap.*, máy chủ giả đóng vai API (/api/v7/hoi).
// Dữ liệu giả: tên khách, số tiền không phải của sổ thật.
const pageHtml = top => '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>thử</title>'
  + `<link rel="stylesheet" href="hoi-dap.css"></head><body>${top}<main style="height:2000px">Trang</main>`
  + '<script src="cong-no-net.js"></script><script src="hoi-dap-chu.js"></script><script src="hoi-dap-chung.js"></script>'
  + '<script src="hoi-dap.js"></script></body></html>';
const PAGE = pageHtml('');
const ANSWER = { xong: true, ket_qua: 'answered', tra_loi: 'KHACH BAY còn nợ 12.500.000 đ.',
  ghi_chu: ['Sổ: KHACH BAY (mã 7) · số hiện tại', 'Nguồn: Sổ khách · dữ liệu lúc 15:00'], mo: '/so-khach-v7-live.html?customer=7' };

function makeServer(state) {
  return http.createServer((request, response) => {
    const url = new URL(request.url, 'http://x'), route = url.pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    let raw = '';
    request.on('data', chunk => { raw += chunk; });
    request.on('end', () => {
      state.calls.push(`${request.method} ${route}${url.search}`);
      if (route === '/thu.html' || route === '/bang-thu.html') return send(200, 'text/html', PAGE);
      // Đầu Sổ khách giả: tên sổ đánh dấu data-hoi-dap-khach; state.khach đổi được giữa chừng (tên tạm "#1" rồi tên thật).
      if (route === '/so-khach-v7-live.html') return send(200, 'text/html', pageHtml(`<h1><span data-hoi-dap-khach>${state.khach}</span></h1>`));
      if (route === '/api/v7/hoi' && request.method === 'GET') return out({ bat: state.on });
      if (route === '/api/v7/hoi' && request.method === 'POST') {
        // Mã cuộc (HOI-MAN-01 mục 7) ghi riêng ở `chats`: các kiểm thân câu hỏi giữ nguyên.
        const { cuoc, ...body } = JSON.parse(raw);
        state.chats.push(cuoc);
        state.posts.push(body);
        if (state.postFails > 0) { state.postFails -= 1; return out({ error: 'HOI_QUA_TAI', message: 'Nhiều người đang hỏi. Đợi chút rồi hỏi lại.' }, 503); }
        return out({ ma: `000000000000000${state.posts.length}` });
      }
      if (route === '/api/v7/hoi/bao-sai' && request.method === 'POST') {
        state.flags.push(JSON.parse(raw));
        if (state.flagFails > 0) { state.flagFails -= 1; return out({ error: 'HOI_BAO_SAI_LOI', message: 'Chưa báo được. Bạn bấm Báo sai lại sau ít phút.' }, 503); }
        return out({ da_bao: true });
      }
      if (route === '/api/v7/hoi/tra-loi') {
        if (!state.release) return setTimeout(() => out({ xong: false }), 50);
        return out(state.answer());
      }
      if (route.startsWith('/api/')) return out({}, 503);
      const file = path.join(__dirname, route.replace(/^\//, ''));
      if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
      return send(200, file.endsWith('.css') ? 'text/css' : 'text/javascript', fs.readFileSync(file));
    });
  });
}

async function withPage(state, fn, viewport = { width: 1265, height: 560 }) {
  const shared = { calls: [], posts: [], chats: [], flags: [], khach: 'Khách Thử', on: true, release: true, postFails: 0, flagFails: 0, answer: () => ANSWER, ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => { errors.push(`dialog ${dialog.message()}`); dialog.dismiss(); });
    shared.url = `http://127.0.0.1:${server.address().port}/thu.html`;
    await page.goto(shared.url);
    await page.waitForFunction(() => globalThis.HoiDap !== undefined);
    await fn(page, shared);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}

async function until(check, ms = 3000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw Error('quá giờ chờ');
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}
const nut = page => page.locator('.hoi-dap-nut');
const khung = page => page.locator('#hoi-dap-khung');

test('Hỏi đáp: không được hỏi thì không có nút, không gửi gì', () => withPage({ on: false }, async (page, state) => {
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(entry => entry.name.endsWith('/api/v7/hoi')));
  await page.waitForTimeout(100);
  assert.equal(await page.locator('.hoi-dap').count(), 0);
  assert.equal(await page.evaluate(() => getComputedStyle(document.body, '::after').content), 'none');   // không có nút thì không có khoảng đệm cuối trang
  assert.deepEqual(state.posts, []);
}));

for (const viewport of [{ width: 1265, height: 560 }, { width: 390, height: 700 }]) {
  test(`Hỏi đáp: cuộn hết trang thì nội dung cuối (cột tiền, dòng tổng ở góc phải dưới) nằm trên nút, không bị che (${viewport.width}px)`, () => withPage({}, async (page) => {
    await nut(page).waitFor();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const [cuoi, tren] = await page.evaluate(() => [document.querySelector('main').getBoundingClientRect().bottom,
      document.querySelector('.hoi-dap-nut').getBoundingClientRect().top]);
    assert.ok(cuoi <= tren, `cuối trang ${cuoi}px, đỉnh nút ${tren}px`);
  }, viewport));
}

test('Hỏi đáp: mở bằng nút, đóng bằng Esc trả focus về nút; câu mẫu ra câu trả lời có nguồn và nút Mở trang; khung nổi không vẽ phần nghĩ', () => withPage({
  release: false, answer: () => ({ ...ANSWER, buoc: ['tim_khach'], nghi: [{ sau: 0, chu: 'Cần tìm khách nợ nhiều nhất.' }] }),
}, async (page, state) => {
  await nut(page).click();
  assert.equal(await khung(page).isVisible(), true);
  assert.equal(await nut(page).isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Câu hỏi');
  assert.equal(await page.locator('.hoi-dap-mau button').count(), 3);
  assert.equal(await page.locator('.hoi-dap-gui').isDisabled(), true);
  await page.locator('.hoi-dap-mau button').first().click();
  await page.locator('.hoi-dap-cho').waitFor();
  assert.match(await page.locator('.hoi-dap-cho-chu').innerText(), /^Đang tra… \d+ giây$/);
  assert.equal(await page.locator('.hoi-dap-nut-phu').isDisabled(), true);   // đang tra thì không xóa được khung
  state.release = true;
  await page.locator('.hoi-dap-dap:not(.hoi-dap-cho)').waitFor();
  assert.deepEqual(state.posts, [{ cau_hoi: 'Khách nào đang nợ nhiều nhất?' }]);
  assert.equal(await page.locator('.hoi-dap-hoi').innerText(), 'Khách nào đang nợ nhiều nhất?');
  assert.equal(await page.locator('.hoi-dap-chu').innerText(), ANSWER.tra_loi);
  assert.deepEqual(await page.locator('.hoi-dap-ghi li').allInnerTexts(), ANSWER.ghi_chu);
  assert.equal(await page.locator('.hoi-dap-viec a').getAttribute('href'), '/so-khach-v7-live.html?customer=7');
  assert.equal(await page.locator('.hoi-dap-cho').count(), 0);
  assert.equal((await khung(page).innerText()).includes('Cần tìm khách'), false);   // phần nghĩ chỉ trang Hỏi đáp vẽ
  await page.keyboard.press('Escape');
  assert.equal(await khung(page).isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'hoi-dap-nut');
}));

test('Hỏi đáp: chữ có thẻ HTML hiện nguyên chữ; link ngoài web không thành nút; Enter gửi, Shift+Enter xuống dòng', () => withPage({
  answer: () => ({ xong: true, ket_qua: 'answered', tra_loi: '<img src=x onerror="alert(1)"> <b>đậm</b>', ghi_chu: ['<i>n</i>'], mo: 'https://evil.example/x.html' }),
}, async (page, state) => {
  await nut(page).click();
  const input = page.getByRole('textbox', { name: 'Câu hỏi' });
  await input.fill('dòng một');
  await input.press('Shift+Enter');
  await input.pressSequentially('dòng hai');
  await input.press('Enter');
  await page.locator('.hoi-dap-chu').waitFor();
  assert.deepEqual(state.posts, [{ cau_hoi: 'dòng một\ndòng hai' }]);
  assert.equal(await page.locator('.hoi-dap-chu').innerText(), '<img src=x onerror="alert(1)"> <b>đậm</b>');
  assert.equal(await page.locator('.hoi-dap img, .hoi-dap b, .hoi-dap i').count(), 0);
  assert.equal(await page.locator('.hoi-dap-viec a').count(), 0);
  assert.equal(await input.inputValue(), '');
}));

test('Hỏi đáp: gửi lỗi thì báo câu của máy chủ và Hỏi lại gửi đúng câu đó, không lặp câu hỏi', () => withPage({ postFails: 1 }, async (page, state) => {
  await nut(page).click();
  await page.getByRole('textbox', { name: 'Câu hỏi' }).fill('Tháng này thu bao nhiêu?');
  await page.locator('.hoi-dap-gui').click();
  await page.locator('.hoi-dap-dap.loi').waitFor();
  assert.equal(await page.locator('.hoi-dap-dap.loi .hoi-dap-chu').innerText(), 'Nhiều người đang hỏi. Đợi chút rồi hỏi lại.');
  await page.getByRole('button', { name: 'Hỏi lại' }).click();
  await page.locator('.hoi-dap-dap:not(.loi):not(.hoi-dap-cho)').waitFor();
  assert.deepEqual(state.posts.map(post => post.cau_hoi), ['Tháng này thu bao nhiêu?', 'Tháng này thu bao nhiêu?']);
  assert.equal(await page.locator('.hoi-dap-hoi').count(), 1);
  assert.equal(await page.locator('.hoi-dap-dap.loi').count(), 0);
}));

test('Hỏi đáp: Báo sai dưới câu đã trả lời; lỗi thì báo và bấm lại được; báo xong thành "Đã báo", giữ focus, không gửi lại', () => withPage({
  flagFails: 1,
  answer: (() => { let turn = 0; return () => (turn++ === 0 ? ANSWER : { xong: true, ket_qua: 'not_sure', tra_loi: 'Chưa chắc số này.', ghi_chu: [], mo: null }); })(),
}, async (page, state) => {
  await nut(page).click();
  const input = page.getByRole('textbox', { name: 'Câu hỏi' });
  await input.fill('khách bảy nợ bao nhiêu');
  await input.press('Enter');
  const bao = page.locator('.hoi-dap-bao');
  await bao.waitFor();
  assert.equal(await bao.innerText(), 'Báo sai');
  assert.equal(await page.locator('.hoi-dap-viec a').innerText(), 'Mở trang');   // Báo sai đứng cạnh, không thay Mở trang
  await bao.click();
  await page.locator('.hoi-dap-bao-loi').waitFor();
  assert.equal(await page.locator('.hoi-dap-bao-loi').innerText(), 'Chưa báo được. Bạn bấm Báo sai lại sau ít phút.');
  assert.equal(await bao.getAttribute('aria-disabled'), 'false');
  await bao.click();
  await page.waitForFunction(() => document.querySelector('.hoi-dap-bao')?.textContent === 'Đã báo');
  assert.equal(await bao.getAttribute('aria-disabled'), 'true');
  assert.equal(await page.locator('.hoi-dap-bao-loi').isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'hoi-dap-bao');   // nút đổi tại chỗ, focus không mất
  await bao.click({ force: true });   // aria-disabled: Playwright coi là tắt, bấm thẳng để chắc không gửi lại
  await page.waitForTimeout(100);
  assert.deepEqual(state.flags, [{ ma: '0000000000000001' }, { ma: '0000000000000001' }]);
  await input.fill('còn khách tám');
  await input.press('Enter');
  await page.locator('.hoi-dap-dap:not(.hoi-dap-cho)').nth(1).waitFor();
  assert.equal(await page.locator('.hoi-dap-bao').count(), 1);   // câu "chưa chắc" không có nút Báo sai
  await page.goto(state.url);
  await page.locator('.hoi-dap-bao').waitFor();
  assert.equal(await page.locator('.hoi-dap-bao').innerText(), 'Đã báo');   // chuyển trang vẫn nhớ đã báo
  assert.equal(state.flags.length, 2);
}));

test('Hỏi đáp: chuyển trang giữa lúc tra vẫn thấy khung, câu hỏi và nhận được câu trả lời; Câu mới xóa khung và báo máy chủ', () => withPage({ release: false }, async (page, state) => {
  await nut(page).click();
  await page.getByRole('textbox', { name: 'Câu hỏi' }).fill('khách bảy nợ bao nhiêu');
  await page.keyboard.press('Enter');
  await page.locator('.hoi-dap-cho').waitFor();
  await until(() => state.calls.some(call => call.startsWith('GET /api/v7/hoi/tra-loi')));   // đã có mã: máy chủ đang tra
  await page.goto(state.url);
  await page.locator('.hoi-dap-cho').waitFor();
  assert.equal(await khung(page).isVisible(), true);
  assert.equal(await page.locator('.hoi-dap-hoi').innerText(), 'khách bảy nợ bao nhiêu');
  state.release = true;
  await page.locator('.hoi-dap-chu').waitFor();
  assert.equal(state.posts.length, 1);
  await page.getByRole('button', { name: 'Câu mới' }).click();
  await page.locator('.hoi-dap-mau').waitFor();
  assert.equal(await page.locator('.hoi-dap-hoi').count(), 0);
  // Câu mới không báo máy chủ nữa (HOI-MAN-01 mục 7): câu sau mang mã cuộc mới, bộ não bắt đầu ngữ cảnh mới, cuộc cũ vẫn lưu.
  await page.fill('#hoi-dap-khung textarea', 'khách tám nợ bao nhiêu');
  await page.keyboard.press('Enter');
  await until(() => state.posts.length === 2);
  assert.deepEqual(state.posts.at(-1), { cau_hoi: 'khách tám nợ bao nhiêu' });
  assert.match(state.chats[0], /^[0-9a-f]{16}$/);
  assert.match(state.chats[1], /^[0-9a-f]{16}$/);
  assert.notEqual(state.chats[1], state.chats[0]);
}));

test('Hỏi đáp: màn điện thoại thì khung chiếm cả màn; in trang thì không có nút', () => withPage({}, async page => {
  await nut(page).click();
  const box = await khung(page).boundingBox();
  assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, 375, 700]);
  await page.keyboard.press('Escape');
  await page.emulateMedia({ media: 'print' });
  assert.equal(await nut(page).isVisible(), false);
}, { width: 375, height: 700 }));

// HOI-WEB-01 mục 8: khung làm đẹp (người dùng chọn 4/12/2026). Dữ liệu giả.
test('Hỏi đáp: câu trả lời tách đoạn, danh sách đánh số đúng số bot viết, số tiền in đậm; dưới câu hỏi có giờ hỏi', () => withPage({
  answer: () => ({ xong: true, ket_qua: 'answered', tra_loi: 'Ba khách nợ nhiều nhất:\n1. KHÁCH A: 120.000.000 đ\n2. KHÁCH B: 85.500.000 đ\n\nCả hai **đã quá hạn**.',
    ghi_chu: ['Nguồn: Tổng quan'], mo: null }),
}, async (page) => {
  await nut(page).click();
  await page.locator('.hoi-dap-mau button').first().click();
  await page.locator('.hoi-dap-chu ol').waitFor();
  assert.deepEqual(await page.locator('.hoi-dap-chu ol li').evaluateAll(items => items.map(li => [li.value, li.textContent])),
    [[1, 'KHÁCH A: 120.000.000 đ'], [2, 'KHÁCH B: 85.500.000 đ']]);
  assert.deepEqual(await page.locator('.hoi-dap-chu .hoi-dap-tien').allInnerTexts(), ['120.000.000 đ', '85.500.000 đ']);
  assert.equal(await page.locator('.hoi-dap-chu p.cach strong').innerText(), 'đã quá hạn');   // dòng trống tạo khoảng; **…** in đậm, bỏ dấu sao
  assert.equal(await page.locator('.hoi-dap-chu').innerText().then(text => text.includes('*')), false);
  assert.match(await page.locator('.hoi-dap-hoi-dong time').innerText(), /^\d{2}:\d{2}$/);
}));

test('Hỏi đáp: Phóng to làm khung rộng và cao hơn, nhớ khi chuyển trang; bấm lại thì thu nhỏ', () => withPage({}, async (page, state) => {
  await nut(page).click();
  const width = async () => (await khung(page).boundingBox()).width;
  assert.equal(await width(), 420);
  await page.getByRole('button', { name: 'Phóng to khung' }).click();
  assert.equal(await page.getByRole('button', { name: 'Thu nhỏ khung' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await width(), 680);
  assert.equal((await khung(page).boundingBox()).height, 560 - 32);
  await page.goto(state.url);
  await khung(page).waitFor();
  assert.equal(await width(), 680);
  await page.getByRole('button', { name: 'Thu nhỏ khung' }).click();
  assert.equal(await width(), 420);
}));

test('Hỏi đáp: Thôi chờ ngừng tra, câu về muộn bị bỏ; Hỏi lại gửi lại đúng câu', () => withPage({ release: false }, async (page, state) => {
  await nut(page).click();
  await page.locator('.hoi-dap-mau button').first().click();
  await until(() => state.calls.some(call => call.startsWith('GET /api/v7/hoi/tra-loi')));
  await page.getByRole('button', { name: 'Thôi chờ' }).click();
  assert.equal(await page.locator('.hoi-dap-cho').count(), 0);
  assert.equal(await page.locator('.hoi-dap-dap.thoi .hoi-dap-chu').innerText(), 'Đã thôi chờ câu này. Bấm Hỏi lại để hỏi lần nữa.');
  assert.equal(await page.locator('.hoi-dap-gui').isDisabled(), true);   // ô trống; gõ được câu mới ngay
  const reads = state.calls.length;
  state.release = true;
  await page.waitForTimeout(400);
  assert.equal(state.calls.length, reads);   // không hỏi lại máy chủ nữa
  assert.equal(await page.locator('.hoi-dap-dap:not(.thoi)').count(), 0);
  await page.getByRole('button', { name: 'Hỏi lại' }).click();
  await page.locator('.hoi-dap-dap:not(.thoi):not(.hoi-dap-cho)').waitFor();
  assert.deepEqual(state.posts.map(post => post.cau_hoi), ['Khách nào đang nợ nhiều nhất?', 'Khách nào đang nợ nhiều nhất?']);
  assert.equal(await page.locator('.hoi-dap-hoi').count(), 1);
  assert.equal(await page.locator('.hoi-dap-dap.thoi').count(), 0);
}));

test('Hỏi đáp: cuộn lên đọc câu cũ thì có nút xuống câu mới nhất; bấm thì về cuối và nút ẩn', () => withPage({}, async (page, state) => {
  const items = Array.from({ length: 12 }, (_, i) => [{ k: 'q', text: `Câu thử ${i + 1}` }, { k: 'a', text: `Trả lời thử ${i + 1}` }]).flat();
  await page.evaluate(saved => sessionStorage.setItem('hoi-dap-v1', JSON.stringify(saved)), { open: true, items, pending: null });
  await page.goto(state.url);
  await khung(page).waitFor();
  const down = page.getByRole('button', { name: 'Xuống câu mới nhất' });
  assert.equal(await down.isVisible(), false);
  await page.locator('.hoi-dap-log').evaluate(log => log.scrollTo(0, 0));
  await down.waitFor();
  await down.click();
  await page.waitForFunction(() => { const log = document.querySelector('.hoi-dap-log'); return log.scrollHeight - log.scrollTop - log.clientHeight < 2; });
  await page.waitForFunction(() => document.querySelector('.hoi-dap-xuong').hidden);
}));

test('Hỏi đáp: câu gợi ý theo trang; Sổ khách ghi tên khách đang mở, tên tạm "#1" thì chờ tên thật', () => withPage({ khach: '#1' }, async (page, state) => {
  const samples = () => page.locator('.hoi-dap-mau button').allInnerTexts();
  await page.goto(state.url.replace('/thu.html', '/bang-thu.html'));
  await nut(page).click();
  assert.deepEqual(await samples(), ['Hôm nay thu được bao nhiêu tiền?', 'Tháng này thu được bao nhiêu tiền?', 'Tháng trước thu được bao nhiêu tiền?']);
  await page.goto(state.url.replace('/thu.html', '/so-khach-v7-live.html?customer=1'));
  await khung(page).waitFor();
  assert.equal((await samples())[0], 'Khách nào đang nợ nhiều nhất?');   // "#1" chưa phải tên: câu chung
  await page.evaluate(() => { document.querySelector('[data-hoi-dap-khach]').textContent = 'Khách Thử'; });
  await page.waitForFunction(() => document.querySelector('.hoi-dap-mau button')?.textContent.startsWith('Khách Thử'));
  assert.deepEqual(await samples(), ['Khách Thử còn nợ bao nhiêu, quá hạn bao nhiêu?', 'Khách Thử trả tiền lần cuối khi nào?', 'Khách Thử hứa trả khi nào?']);
  await page.locator('.hoi-dap-mau button').nth(1).click();
  await until(() => state.posts.length === 1);
  assert.deepEqual(state.posts, [{ cau_hoi: 'Khách Thử trả tiền lần cuối khi nào?' }]);
}));

test('Hỏi đáp: câu có nút mở đúng chỗ (HOI-LAM-01 mục 4) có nút cạnh Mở trang; trùng link Mở trang hay link ngoài web thì bỏ', () => withPage({
  answer: () => ({ ...ANSWER, tra_loi: 'KHACH BAY có 2 chuyến chưa có giá tháng 11/2026, bấm nút bên dưới.', mo_them: [
    { nhan: 'Sổ KHACH BAY', link: '/so-khach-v7-live.html?customer=7' },
    { nhan: 'Sổ KHACH BAY · tháng 11/2026 · 2 chuyến', link: '/so-khach-v7-live.html?customer=7&month=2026-11&chuyen=11%2C12' },
    { nhan: 'Trang ngoài', link: 'https://example.com/a.html' },
    { nhan: '  ', link: '/bang-thu.html' }] }),
}, async (page) => {
  await nut(page).click();
  await page.fill('#hoi-dap-khung textarea', 'KHACH BAY còn chuyến nào chưa có giá?');
  await page.keyboard.press('Enter');
  await page.locator('.hoi-dap-dap:not(.hoi-dap-cho)').waitFor();
  const buttons = page.locator('.hoi-dap-mo-cho');
  assert.deepEqual(await buttons.allInnerTexts(), ['Sổ KHACH BAY · tháng 11/2026 · 2 chuyến']);
  assert.equal(await buttons.getAttribute('href'), '/so-khach-v7-live.html?customer=7&month=2026-11&chuyen=11%2C12');
  assert.equal(await buttons.getAttribute('title'), 'Sổ KHACH BAY · tháng 11/2026 · 2 chuyến');
  assert.equal(await page.locator('.hoi-dap-viec a', { hasText: 'Mở trang' }).count(), 1);
}));

test('Hỏi đáp: câu có phiếu thu nháp (HOI-LAM-01 mục 1) có nút Ghi phiếu; phiếu sai khuôn bỏ; bấm thì để nháp rồi mở Sổ khách điền sẵn', () => withPage({
  answer: () => ({ ...ANSWER, tra_loi: 'Đã soạn phiếu thu nháp 5.000.000 đ cho KHACH BAY, chưa ghi.', viec: [
    { loai: 'phieu_thu', khach_id: 7, ten: 'KHACH BAY', so_tien_vnd: '5000000', ngay: null, tham_chieu: '' },
    { loai: 'phieu_thu', khach_id: 8, ten: 'KHACH SAI', so_tien_vnd: '5.000.000', ngay: null, tham_chieu: '' },
    { loai: 'phieu_thu', khach_id: '9', ten: 'KHACH CHU', so_tien_vnd: '5000000', ngay: null, tham_chieu: '' }] }),
}, async (page) => {
  await nut(page).click();
  await page.fill('#hoi-dap-khung textarea', 'ghi phiếu thu 5 triệu cho KHACH BAY');
  await page.keyboard.press('Enter');
  await page.locator('.hoi-dap-dap:not(.hoi-dap-cho)').waitFor();
  assert.deepEqual(await page.locator('.hoi-dap-phieu').allInnerTexts(), ['Ghi phiếu: KHACH BAY']);
  assert.match(await page.locator('.hoi-dap-phieu').getAttribute('title'), /Kiểm lại rồi tự bấm Ghi/);
  await page.locator('.hoi-dap-phieu').click();
  await page.waitForURL(url => url.pathname === '/so-khach-v7-live.html');
  const target = new URL(page.url());
  assert.deepEqual([target.searchParams.get('customer'), target.searchParams.get('ghi-phieu')], ['7', '1']);
  const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem('webdebit:phieu-nhap')));
  assert.deepEqual({ ...draft, at: typeof draft.at }, { customerId: 7, date: '', amount: '5000000', reference: '', at: 'number', nguon: 'hoi-dap' });
}));
