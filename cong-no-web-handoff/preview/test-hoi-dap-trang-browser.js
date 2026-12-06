const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// HOI-MAN-01: trang Hỏi đáp kiểu khung chat sáng. Máy chủ giả phục vụ hoi-dap.html thật và đóng vai API (/api/v7/hoi).
// Dữ liệu giả: tên khách, số tiền không phải của sổ thật.
const ANSWER = { xong: true, ket_qua: 'answered', tra_loi: 'KHACH BAY còn nợ 12.500.000 đ, trong đó quá hạn 2.000.000 đ.\n\n1. Tháng 10: 8.000.000 đ\n2. Tháng 11: 4.500.000 đ',
  ghi_chu: ['Sổ: KHACH BAY (mã 7) · số hiện tại', 'Nguồn: Sổ khách · dữ liệu lúc 15:00'], mo: '/so-khach-v7-live.html?customer=7' };
// Trang có khung nổi, để thử mở trang Hỏi đáp từ khung mà cuộc hỏi vẫn tiếp.
const BUBBLE_PAGE = '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>thử</title><link rel="stylesheet" href="hoi-dap.css"></head>'
  + '<body><main>Trang</main><script src="cong-no-net.js"></script><script src="hoi-dap-chu.js"></script><script src="hoi-dap-chung.js"></script>'
  + '<script src="hoi-dap.js"></script></body></html>';

function makeServer(state) {
  return http.createServer((request, response) => {
    const url = new URL(request.url, 'http://x'), route = url.pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    let raw = '';
    request.on('data', chunk => { raw += chunk; });
    request.on('end', () => {
      if (route === '/thu.html') return send(200, 'text/html', BUBBLE_PAGE);
      if (route === '/api/v7/hoi' && request.method === 'GET') {
        if (state.statusFails > 0) { state.statusFails -= 1; return out({ error: 'X', message: 'lỗi' }, 503); }
        return out({ bat: state.on });
      }
      if (route === '/api/v7/hoi' && request.method === 'POST') {
        state.posts.push(JSON.parse(raw));
        return out({ ma: `000000000000000${state.posts.length}` });
      }
      if (route === '/api/v7/hoi/bao-sai' && request.method === 'POST') {
        state.flags.push(JSON.parse(raw));
        return out({ da_bao: true });
      }
      if (route === '/api/v7/hoi/tra-loi') {
        state.seen.push(url.searchParams.get('buoc'));
        state.thought.push(url.searchParams.get('nghi'));
        // Bước tra và phần nghĩ như máy chủ thật: có bước hay đoạn nghĩ mới hơn số trang đã thấy thì trả ngay, không thì chờ chút
        // rồi trả "chưa xong".
        const waiting = () => ({ xong: false, ...(state.steps ? { buoc: state.steps } : {}), ...(state.thinks ? { nghi: state.thinks } : {}) });
        const newer = state.steps?.length > Number(url.searchParams.get('buoc')) || state.thinks?.length > Number(url.searchParams.get('nghi'));
        if (!state.release && newer) return out(waiting());
        if (!state.release) return setTimeout(() => out(waiting()), 50);
        return out(state.answer());
      }
      if (route === '/api/v7/customers') {
        state.customerReads = (state.customerReads ?? 0) + 1;
        return out({ customers: [{ id: 7, name: 'KHACH BAY', commodity: 'durian', status: 'active' },
          { id: 8, name: 'KHACH BAY HAI', status: 'inactive' }, { id: 9, name: 'KHACH TAM', status: 'active' }] });
      }
      // HOI-MAN-01 mục 5: ghim màn. Không khai `pins` thì như máy chủ chưa có ghim (503), khối không hiện.
      if (route === '/api/v7/hoi/ghim' && state.pins) {
        if (request.method === 'GET') return out({ ghim: state.pins });
        state.pinPosts.push(JSON.parse(raw));
        if (state.pins.length >= 12) return out({ error: 'GHIM_DAY', message: 'Đã ghim đủ 12 màn. Bỏ ghim một màn ở màn chào rồi ghim lại.' }, 409);
        const id = String(state.pins.length + 1).padStart(8, '0');
        state.pins.push({ id, tieu_de: 'Khách nợ nhiều nhất', loai: 'bang', luc: '2026-12-06T09:00:00+07:00' });
        return out({ id, ghim: state.pins });
      }
      if (route === '/api/v7/hoi/ghim/bo' && state.pins) {
        const { id } = JSON.parse(raw);
        state.pins = state.pins.filter(pin => pin.id !== id);
        return out({ ghim: state.pins });
      }
      if (route === '/api/v7/hoi/ghim/mo' && state.pins) {
        state.opens.push(JSON.parse(raw));
        return out({ ma: `abcdef000000000${state.opens.length}` });
      }
      if (route.startsWith('/api/')) return out({}, 503);
      const file = path.join(__dirname, route === '/hoi-dap.html' ? 'hoi-dap.html' : route.replace(/^\//, ''));
      if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
      const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
      return send(200, type, fs.readFileSync(file));
    });
  });
}

async function withPage(state, fn, { viewport = { width: 1265, height: 560 }, reducedMotion = 'reduce', start = '/hoi-dap.html' } = {}) {
  const shared = { posts: [], flags: [], seen: [], thought: [], pinPosts: [], opens: [], on: true, release: true, statusFails: 0, answer: () => ANSWER, ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport, reducedMotion })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => { errors.push(`dialog ${dialog.message()}`); dialog.dismiss(); });
    shared.base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(shared.base + start);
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
const ready = page => page.waitForFunction(() => !document.getElementById('hdt-cau').disabled);
// Bảng lệnh/chọn khách mở phía nào và có nằm trọn trong màn không.
const listPlace = page => page.locator('.hdl-ds').evaluate(list => {
  const box = list.getBoundingClientRect();
  return { duoi: list.classList.contains('duoi'), tron: box.top >= 0 && box.bottom <= window.innerHeight };
});
const noOverflow = page => page.evaluate(() => {
  const root = document.scrollingElement;
  return { x: root.scrollWidth - root.clientWidth, y: root.scrollHeight - root.clientHeight };
});

test('Trang Hỏi đáp: màn chào giữa khung, bốn gợi ý, ô gõ sẵn sàng; lọt 1280×560, không thanh cuộn trang', () => withPage({}, async page => {
  await ready(page);
  assert.equal(await page.locator('#hdt-home h1').textContent(), 'Hôm nay bạn muốn xem gì trong sổ?');
  assert.equal(await page.locator('#hdt-chat').isVisible(), false);
  assert.equal(await page.locator('#hdt-goi-y button').count(), 4);
  assert.equal(await page.locator('#hdt-gui').isDisabled(), true);   // ô trống thì chưa gửi được
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-cau');
  const box = await page.locator('#hdt-go').boundingBox();
  assert.ok(box.y > 100 && box.y + box.height < 460, `ô gõ ở giữa khung: ${JSON.stringify(box)}`);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  // Màu theo cả web (HOI-MAN-01 mục 3, 6/12/2026: người dùng chê trang "tự nhiên đổi màu, đơn sắc"): menu xanh như mọi trang,
  // dải 76px; ô gõ đang gõ viền màu nhấn; có chữ thì nút gửi xanh đậm như nút Gửi của khung nổi, không đen.
  const nav = await page.locator('.app-nav').evaluate(n => ({ nen: getComputedStyle(n).backgroundColor,
    rong: Math.round(n.getBoundingClientRect().width), chu: getComputedStyle(n.querySelector('nav a')).color }));
  assert.deepEqual(nav, { nen: 'rgb(22, 50, 79)', rong: 76, chu: 'rgb(195, 209, 224)' });
  // HOI-MAN-01 mục 3 (người dùng chốt 6/12/2026): menu có mục Hỏi đáp sau Lịch sử, đang sáng; tám mục lọt khung 560, Quản trị không tràn.
  const items = page.locator('.app-nav nav a');
  assert.deepEqual((await items.allInnerTexts()).map(text => text.split('\n')[0]),
    ['Tổng quan', 'Công nợ theo tháng', 'Sổ khách', 'Bảng thu', 'Báo cáo tháng', 'Lịch sử', 'Hỏi đáp', 'Quản trị']);
  assert.equal(await page.locator('.app-nav nav a.active').getAttribute('href'), '/hoi-dap.html');
  const last = await items.last().boundingBox();
  assert.ok(last.y + last.height <= 560, `Quản trị trong khung: ${JSON.stringify(last)}`);
  assert.equal(await page.locator('#hdt-go').evaluate(n => getComputedStyle(n).borderColor), 'rgb(42, 120, 214)');
  await page.fill('#hdt-cau', 'KHACH BAY còn nợ bao nhiêu?');
  assert.equal(await page.locator('#hdt-gui').evaluate(n => getComputedStyle(n).backgroundColor), 'rgb(28, 92, 171)');
}));

test('Trang Hỏi đáp: gửi câu thì thành cột chat; đang tra có số giây; trả lời có Đã tra sổ, số tiền in đậm, nguồn, Mở trang, Báo sai', () => withPage({ release: false }, async (page, state) => {
  await ready(page);
  await page.fill('#hdt-cau', 'KHACH BAY còn nợ bao nhiêu?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-cho');
  assert.equal(await page.locator('#hdt-home').isVisible(), false);
  assert.equal(await page.locator('.hdt-hoi').textContent(), 'KHACH BAY còn nợ bao nhiêu?');
  assert.match(await page.locator('.hdt-cho').textContent(), /Đang tra sổ… \d+ giây/);
  assert.equal(await page.locator('#hdt-gui').isDisabled(), true);   // đang tra thì không gửi câu thứ hai
  assert.equal(await page.locator('#hdt-cau').evaluate(node => node.closest('#hdt-chat') !== null), true);   // ô gõ xuống đáy cột chat
  state.release = true;
  await page.waitForSelector('.hdt-dap');
  assert.deepEqual(state.posts, [{ cau_hoi: 'KHACH BAY còn nợ bao nhiêu?' }]);
  assert.match(await page.locator('.hdt-da-tra').textContent(), /^Đã tra sổ · \d+ giây$/);
  assert.deepEqual(await page.locator('.hdt-dap strong.hoi-dap-tien').allTextContents(), ['12.500.000 đ', '2.000.000 đ', '8.000.000 đ', '4.500.000 đ']);
  assert.equal(await page.locator('.hdt-dap ol li').count(), 2);
  assert.deepEqual(await page.locator('.hdt-ghi li').allTextContents(), ANSWER.ghi_chu);
  assert.equal(await page.locator('.hdt-viec a').getAttribute('href'), '/so-khach-v7-live.html?customer=7');
  // Câu mình hỏi nền xanh nhạt, Mở trang chữ màu nhấn (như khung nổi), không đơn sắc.
  assert.deepEqual(await page.evaluate(() => ({ hoi: getComputedStyle(document.querySelector('.hdt-hoi')).backgroundColor,
    mo: getComputedStyle(document.querySelector('.hdt-viec a')).color })), { hoi: 'rgb(234, 242, 252)', mo: 'rgb(28, 92, 171)' });
  const flag = page.locator('.hdt-bao');
  await flag.click();
  await page.waitForFunction(() => document.querySelector('.hdt-bao').textContent === 'Đã báo');
  assert.deepEqual(state.flags, [{ ma: '0000000000000001' }]);
  assert.equal(await flag.getAttribute('aria-disabled'), 'true');
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
}));

test('Trang Hỏi đáp: bước tra hiện dần từng dòng khi bot gọi công cụ, dòng đang chạy có vòng quay; trả lời xong gập thành N bước, bấm mở lại', () => withPage({ release: false, steps: [] }, async (page, state) => {
  await ready(page);
  await page.fill('#hdt-cau', 'KHACH BAY còn nợ bao nhiêu?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-cho');
  assert.equal(await page.locator('.hdt-buoc-ds').count(), 0);   // chưa gọi công cụ nào: chỉ dòng Đang tra sổ
  state.steps = ['tim_khach'];
  await page.waitForSelector('.hdt-buoc-ds li.dang');
  assert.equal(await page.locator('.hdt-buoc-ds li.dang').textContent(), 'Tìm sổ khách');
  state.steps = ['tim_khach', 'no_khach', 'no_khach', 'cong_cu_moi'];
  await page.waitForFunction(() => document.querySelectorAll('.hdt-buoc-ds li').length === 3);
  assert.deepEqual(await page.locator('.hdt-buoc-ds li').allTextContents(), ['Tìm sổ khách', 'Xem nợ của khách ×2', 'Tra thêm']);
  assert.equal(await page.locator('.hdt-buoc-ds li.dang').count(), 1);
  assert.equal(await page.locator('.hdt-buoc-ds li').nth(0).locator('svg').count(), 1);   // xong: dấu tích
  assert.ok(state.seen.includes('1') && state.seen.includes('4'), `trang báo số bước đã thấy: ${state.seen}`);
  assert.match(await page.locator('.hdt-cho').textContent(), /Đang tra sổ… \d+ giây/);
  state.answer = () => ({ ...ANSWER, buoc: ['tim_khach', 'no_khach', 'no_khach', 'cong_cu_moi'] });
  state.release = true;
  await page.waitForSelector('.hdt-dap');
  const toggle = page.locator('button.hdt-da-tra');
  assert.match(await toggle.textContent(), /^Đã tra sổ · 4 bước · \d+ giây$/);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator('.hdt-dap .hdt-buoc-ds').isVisible(), false);
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(await page.locator('.hdt-dap .hdt-buoc-ds li').allTextContents(), ['Tìm sổ khách', 'Xem nợ của khách ×2', 'Tra thêm']);
  assert.equal(await page.locator('.hdt-dap .hdt-buoc-ds li.dang').count(), 0);
  await toggle.click();
  assert.equal(await page.locator('.hdt-dap .hdt-buoc-ds').isVisible(), false);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
}));

// HOI-MAN-01 mục 6: đoạn nghĩ máy chủ gửi đã che số (•••); trang xen giữa các bước theo `sau`.
const THINKS = [{ sau: 0, chu: 'Cần tìm sổ KHACH BAY trước.' }, { sau: 1, chu: 'Có mã sổ 7.' }, { sau: 1, chu: 'Xem nợ, tổng ••• đ.' }];

test('Trang Hỏi đáp: phần nghĩ hiện dần xen giữa các bước, đoạn liền nhau một khối, số che có ghi chú; xong gập thành Đã nghĩ và tra sổ', () => withPage({ release: false, steps: [], thinks: [] }, async (page, state) => {
  await ready(page);
  await page.fill('#hdt-cau', 'KHACH BAY còn nợ bao nhiêu?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-cho');
  state.thinks = THINKS.slice(0, 1);
  await page.waitForSelector('.hdt-buoc-ds li.hdt-nghi');
  assert.deepEqual(await page.locator('.hdt-buoc-ds li').allTextContents(), ['Cần tìm sổ KHACH BAY trước.']);
  assert.equal(await page.locator('.hdt-buoc-ds li.dang').count(), 0);   // đang nghĩ, chưa gọi công cụ: không vòng quay
  assert.equal(await page.locator('.hdt-nghi-che').count(), 0);   // chưa có số bị che: không ghi chú
  state.steps = ['tim_khach'];
  state.thinks = THINKS;
  await page.waitForSelector('.hdt-nghi-che');
  assert.deepEqual(await page.locator('.hdt-buoc-ds li').allTextContents(),
    ['Cần tìm sổ KHACH BAY trước.', 'Tìm sổ khách', 'Có mã sổ 7.\n\nXem nợ, tổng ••• đ.', 'Số trong phần nghĩ được che (•••), số đúng ở câu trả lời.']);
  assert.equal(await page.locator('.hdt-buoc-ds li.hdt-nghi').nth(1).locator('svg').count(), 1);   // dấu bóng đèn
  state.steps = ['tim_khach', 'no_khach'];
  await page.waitForSelector('.hdt-buoc-ds li.dang');
  assert.equal(await page.locator('.hdt-buoc-ds li.dang').textContent(), 'Xem nợ của khách');
  assert.ok(state.thought.includes('1') && state.thought.includes('3'), `trang báo số đoạn nghĩ đã thấy: ${state.thought}`);
  const box = await page.locator('.hdt-buoc-ds li.hdt-nghi').nth(1).evaluate(node => ({ wrap: getComputedStyle(node.querySelector('.hdt-nghi-chu')).whiteSpace, lines: node.getBoundingClientRect().height }));
  assert.equal(box.wrap, 'pre-line');   // hai đoạn của một khối xuống dòng như bot viết
  assert.ok(box.lines > 40, `khối hai đoạn cao hơn một dòng: ${box.lines}`);
  state.answer = () => ({ ...ANSWER, buoc: ['tim_khach', 'no_khach'], nghi: THINKS });
  state.release = true;
  await page.waitForSelector('.hdt-dap');
  const toggle = page.locator('button.hdt-da-tra');
  assert.match(await toggle.textContent(), /^Đã nghĩ và tra sổ · 2 bước · \d+ giây$/);
  assert.equal(await page.locator('.hdt-dap .hdt-buoc-ds').isVisible(), false);
  await toggle.click();
  assert.deepEqual(await page.locator('.hdt-dap .hdt-buoc-ds li').allTextContents(),
    ['Cần tìm sổ KHACH BAY trước.', 'Tìm sổ khách', 'Có mã sổ 7.\n\nXem nợ, tổng ••• đ.', 'Xem nợ của khách', 'Số trong phần nghĩ được che (•••), số đúng ở câu trả lời.']);
  assert.equal(await page.locator('.hdt-dap .hdt-buoc-ds li.dang').count(), 0);
  assert.equal((await page.locator('.hdt-dap .hoi-dap-chu').textContent()).includes('Cần tìm sổ'), false);   // phần nghĩ không lẫn vào câu trả lời
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
}));

test('Trang Hỏi đáp: chỉ nghĩ, không tra sổ thì gập thành Đã nghĩ; đoạn nghĩ sai khuôn bỏ; câu lỗi không giữ phần nghĩ', () => withPage({
  answer: () => ({ ...ANSWER, nghi: [{ sau: 0, chu: '  Câu chào, không cần tra sổ.  ' }, { sau: -1, chu: 'sai' }, { sau: 0, chu: 7 }, null, { sau: 0, chu: '   ' }] }),
}, async (page, state) => {
  await ready(page);
  await page.fill('#hdt-cau', 'Chào bot');
  await page.keyboard.press('Enter');
  const toggle = page.locator('button.hdt-da-tra');
  await toggle.waitFor();
  assert.match(await toggle.textContent(), /^Đã nghĩ · \d+ giây$/);
  await toggle.click();
  assert.deepEqual(await page.locator('.hdt-dap .hdt-buoc-ds li').allTextContents(), ['Câu chào, không cần tra sổ.']);
  assert.equal(await page.locator('.hdt-nghi-che').count(), 0);
  state.answer = () => ({ xong: true, ket_qua: 'loi', tra_loi: 'Bot đang bận.', nghi: THINKS });
  await page.fill('#hdt-cau', 'Hỏi tiếp');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.hdt-dap').length === 2);
  assert.equal(await page.locator('.hdt-dap').nth(1).locator('.hdt-buoc-ds, button.hdt-da-tra').count(), 0);
}));

test('Trang Hỏi đáp: câu trả lời mới hiện dần rồi đủ chữ; nguồn và nút hiện khi chữ đủ', () => withPage({}, async page => {
  await ready(page);
  // Chữ hiện thêm mỗi khung hình theo giờ thật, còn đọc chữ phải qua một vòng gọi Playwright: máy bận thì lúc đọc đã quá
  // 60 chữ (6/12/2026, CHAP-CHON-01). Dừng đồng hồ trang trước khi hỏi (ở một giờ phía trước, pauseAt không lùi giờ) để
  // khung hình chỉ chạy khi test cho chạy.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.locator('#hdt-goi-y button').first().click();
  await page.waitForSelector('.hdt-dap');
  await page.clock.runFor(100);   // vài khung hình đầu (16 ms giờ giả một khung), như máy rảnh đọc ngay khi câu trả lời hiện
  const early = await page.locator('.hdt-dap .hoi-dap-chu').textContent();
  assert.ok(early.length < 60, `chữ đầu còn ngắn: ${early.length}`);
  await page.clock.resume();
  await page.waitForFunction(() => !document.querySelector('.hdt-dap').classList.contains('hien'));
  assert.equal((await page.locator('.hdt-dap .hoi-dap-chu').innerText()).replace(/\s+/g, ' '),
    'KHACH BAY còn nợ 12.500.000 đ, trong đó quá hạn 2.000.000 đ. Tháng 10: 8.000.000 đ Tháng 11: 4.500.000 đ');
  assert.equal(await page.locator('.hdt-dap').getAttribute('aria-busy'), null);
}, { reducedMotion: 'no-preference' }));

test('Trang Hỏi đáp: chữ có thẻ HTML hiện nguyên chữ; link ngoài web không thành nút; Shift+Enter xuống dòng', () => withPage({
  answer: () => ({ ...ANSWER, tra_loi: '<img src=x onerror="alert(1)"> xem <b>đậm</b>', mo: 'https://ngoai.example/x.html' }),
}, async page => {
  await ready(page);
  await page.fill('#hdt-cau', 'dòng một');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('dòng hai');
  assert.equal(await page.inputValue('#hdt-cau'), 'dòng một\ndòng hai');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-dap');
  assert.equal(await page.locator('.hdt-dap img').count(), 0);
  assert.equal(await page.locator('.hdt-dap .hoi-dap-chu').textContent(), '<img src=x onerror="alert(1)"> xem <b>đậm</b>');
  assert.equal(await page.locator('.hdt-viec a').count(), 0);
  assert.equal(await page.locator('.hdt-hoi').textContent(), 'dòng một\ndòng hai');
}));

test('Trang Hỏi đáp: không được hỏi thì báo chưa bật, không gợi ý, không gõ được; lỗi đọc trạng thái thì Thử lại', async () => {
  await withPage({ on: false }, async page => {
    await page.waitForFunction(() => !document.getElementById('hdt-trang-thai').hidden);
    assert.equal(await page.locator('#hdt-trang-thai').textContent(), 'Ô hỏi đáp chưa bật cho tài khoản này.');
    assert.equal(await page.locator('#hdt-goi-y').isVisible(), false);
    assert.equal(await page.locator('#hdt-cau').isDisabled(), true);
  });
  await withPage({ statusFails: 1 }, async page => {
    await page.waitForSelector('#hdt-trang-thai button');
    assert.match(await page.locator('#hdt-trang-thai').textContent(), /Chưa nối được máy hỏi đáp/);
    await page.click('#hdt-trang-thai button');
    await ready(page);
    assert.equal(await page.locator('#hdt-trang-thai').isVisible(), false);
    assert.equal(await page.locator('#hdt-goi-y button').count(), 4);
  });
});

test('Trang Hỏi đáp: Thôi chờ ngừng tra, Hỏi lại gửi đúng câu; Cuộc mới về màn chào và báo máy chủ', () => withPage({ release: false }, async (page, state) => {
  await ready(page);
  await page.locator('#hdt-goi-y button').nth(1).click();
  await page.click('.hdt-cho .hdt-ghost');
  await page.waitForSelector('.hdt-dap.thoi');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-cau');
  state.release = true;
  await page.click('.hdt-dap.thoi .hdt-ghost');
  await page.waitForSelector('.hdt-dap:not(.thoi)');
  assert.deepEqual(state.posts.map(post => post.cau_hoi), ['Tháng này thu được bao nhiêu tiền?', 'Tháng này thu được bao nhiêu tiền?']);
  assert.equal(await page.locator('.hdt-hoi').count(), 1);   // Hỏi lại không lặp câu hỏi
  await page.click('#hdt-moi');
  await page.waitForSelector('#hdt-home:not([hidden])');
  assert.equal(await page.locator('#hdt-cau').evaluate(node => node.closest('#hdt-home') !== null), true);
  await until(() => state.posts.at(-1).cau_hoi === 'câu mới');
}));

test('Trang Hỏi đáp: ô trống bấm ↑ gọi lại câu đã hỏi, ↓ về ô trống; sửa chữ thì ↑ ↓ như thường; Cuộc mới vẫn gọi lại được; Esc khi đang tra là Thôi chờ', () => withPage({}, async (page, state) => {
  await ready(page);
  const input = page.locator('#hdt-cau');
  const value = () => page.inputValue('#hdt-cau');
  for (const [n, question] of [[1, 'Câu một'], [2, 'Câu hai']]) {
    await input.fill(question);
    await input.press('Enter');
    await page.waitForFunction(count => document.querySelectorAll('.hdt-dap').length === count
      && !document.getElementById('hdt-cau').disabled, n);
  }
  await input.press('ArrowUp');
  assert.equal(await value(), 'Câu hai');
  assert.equal(await page.locator('#hdt-gui').isDisabled(), false);   // nút Gửi sáng theo chữ gọi lại
  await input.press('ArrowUp');
  assert.equal(await value(), 'Câu một');
  await input.press('ArrowUp');
  assert.equal(await value(), 'Câu một');   // câu đầu: đứng yên
  await input.press('ArrowDown');
  assert.equal(await value(), 'Câu hai');
  await input.press('ArrowDown');
  assert.equal(await value(), '');
  await input.press('ArrowUp');
  await page.keyboard.type(' nữa');
  await input.press('ArrowUp');
  assert.equal(await value(), 'Câu hai nữa');   // đã sửa chữ: ↑ không thay câu đang gõ
  await input.fill('');
  await page.click('#hdt-moi');
  await page.waitForSelector('#hdt-home:not([hidden])');
  await input.press('ArrowUp');
  assert.equal(await value(), 'Câu hai');   // Cuộc mới không xóa câu đã hỏi
  state.release = false;
  await input.fill('Câu ba');
  await input.press('Enter');
  await page.waitForSelector('.hdt-cho');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.hdt-dap.thoi');
  assert.equal(await page.locator('.hdt-cho').count(), 0);   // hết khối chờ
  assert.deepEqual(state.posts.map(post => post.cau_hoi), ['Câu một', 'Câu hai', 'câu mới', 'Câu ba']);
}));

test('Trang Hỏi đáp: hỏi ở khung nổi rồi bấm mở trang Hỏi đáp thì cuộc hỏi vẫn tiếp, câu trả lời về trên trang', () => withPage({ release: false }, async (page, state) => {
  await page.waitForSelector('.hoi-dap-nut');
  await page.click('.hoi-dap-nut');
  await page.fill('#hoi-dap-khung textarea', 'Bao nhiêu khách đang quá hạn?');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => JSON.parse(sessionStorage.getItem('hoi-dap-v1'))?.pending?.ma);
  assert.equal(await page.locator('.hoi-dap-trang').getAttribute('href'), '/hoi-dap.html');
  await page.click('.hoi-dap-trang');
  await page.waitForURL(/\/hoi-dap\.html$/);
  await page.waitForSelector('.hdt-cho');
  assert.equal(await page.locator('.hdt-hoi').textContent(), 'Bao nhiêu khách đang quá hạn?');
  state.release = true;
  await page.waitForSelector('.hdt-dap');
  assert.equal(state.posts.length, 1);   // không gửi lại câu hỏi khi chuyển trang
}, { start: '/thu.html' }));

test('Trang Hỏi đáp: điện thoại 390px không tràn ngang, nút menu không đè câu chào; cột chat đủ chỗ', () => withPage({}, async page => {
  await ready(page);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  const menu = await page.locator('#nav-toggle').boundingBox();
  const title = await page.locator('#hdt-home h1').boundingBox();
  assert.ok(title.y >= menu.y + menu.height, `câu chào dưới nút menu: ${JSON.stringify({ menu, title })}`);
  assert.deepEqual(await page.locator('.app-nav').evaluate(n => ({ nen: getComputedStyle(n).backgroundColor, nut: getComputedStyle(n.querySelector('#nav-toggle')).color })),
    { nen: 'rgba(0, 0, 0, 0)', nut: 'rgb(82, 81, 78)' }, 'điện thoại: chỉ nút ☰, chữ xám đậm thấy được trên nền trắng');
  await page.locator('#hdt-goi-y button').first().click();
  await page.waitForSelector('.hdt-dap');
  assert.equal((await noOverflow(page)).x, 0);
  const head = await page.locator('#hdt-ten').boundingBox();
  assert.ok(head.x >= menu.x + menu.width, 'tên thanh đầu không nằm dưới nút menu');
}, { viewport: { width: 390, height: 700 } }));

// HOI-MAN-01 mục 4: màn bot dựng ở ngăn phải. Khuôn như tools/zalo_bot/man.py trả; dữ liệu giả.
const TABLE = { loai: 'bang', tieu_de: 'Khách nợ nhiều nhất', cot: [{ nhan: 'Khách', kieu: 'chu' }, { nhan: 'Còn nợ', kieu: 'tien' }, { nhan: 'Trả gần nhất', kieu: 'ngay' }],
  dong: [['KHACH TAM', 8000000, '05/11/2026'], ['KHACH BAY', 12500000, null], ['KHACH CHIN', null, '20/10/2026']], con: 2,
  nguon: 'Tổng quan · dữ liệu lúc 15:00 05/12/2026', mo: '/tong-quan-v7-live.html' };
const BARS = { loai: 'cot', tieu_de: 'Thu theo tháng', cot: [{ nhan: 'Tháng', kieu: 'ngay' }, { nhan: 'Đã thu', kieu: 'tien' }],
  dong: [['10/2026', 40000000], ['11/2026', 20000000], ['12/2026', -5000000]], con: 0, nguon: null, mo: null };
const CARDS = { loai: 'the_so', tieu_de: 'Nợ KHACH BAY', o: [{ nhan: 'Còn nợ', kieu: 'tien', gia_tri: 12500000 }, { nhan: 'Quá hạn', kieu: 'tien', gia_tri: null }],
  nguon: null, mo: null };
const withScreen = man => () => ({ ...ANSWER, man });

test('Trang Hỏi đáp: câu có màn bảng thì ngăn phải tự mở, chat thu 400px, ô gõ giữ focus; bảng xếp được, trống là —, còn N dòng', () => withPage({ answer: withScreen(TABLE) }, async page => {
  await ready(page);
  await page.fill('#hdt-cau', 'Ai nợ nhiều nhất?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hdt-man:not([hidden])');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-cau');
  assert.equal(await page.locator('#hdt-man-ten').textContent(), 'Khách nợ nhiều nhất');
  assert.equal(await page.locator('#hdt-man-phu').textContent(), 'Bảng · 5 dòng');
  assert.equal(await page.locator('#hdt-man-mo').getAttribute('href'), '/tong-quan-v7-live.html');
  assert.equal(await page.locator('#hdt-man-nguon').textContent(), TABLE.nguon);
  const chat = await page.locator('#hdt-chat').boundingBox(), panel = await page.locator('#hdt-man').boundingBox();
  assert.ok(Math.abs(chat.width - 400) <= 1 && panel.x >= chat.x + chat.width - 1, JSON.stringify({ chat, panel }));
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  const rows = () => page.locator('.hdm-bang tbody tr').evaluateAll(lines => lines.map(line => [...line.cells].map(cell => cell.textContent)));
  assert.deepEqual(await rows(), [['KHACH TAM', '8.000.000 đ', '05/11/2026'], ['KHACH BAY', '12.500.000 đ', '—'], ['KHACH CHIN', '—', '20/10/2026']]);
  assert.match(await page.locator('.hdm-con').textContent(), /^Còn 2 dòng nữa/);
  await page.click('.hdm-bang th:nth-child(2) button');
  assert.equal(await page.locator('.hdm-bang th:nth-child(2)').getAttribute('aria-sort'), 'descending');
  assert.deepEqual((await rows()).map(row => row[0]), ['KHACH BAY', 'KHACH TAM', 'KHACH CHIN']);   // số lớn trước, trống cuối
  await page.click('.hdm-bang th:nth-child(2) button');
  assert.deepEqual((await rows()).map(row => row[0]), ['KHACH TAM', 'KHACH BAY', 'KHACH CHIN']);   // đảo chiều, trống vẫn cuối
  await page.click('.hdm-bang th:nth-child(3) button');
  assert.deepEqual((await rows()).map(row => row[2]), ['20/10/2026', '05/11/2026', '—']);
  const card = page.locator('.hdt-the-man');
  assert.deepEqual([await card.getAttribute('aria-expanded'), await card.locator('.hdt-the-man-mo').textContent()], ['true', 'Đang mở']);
  await page.click('#hdt-man-dong');
  assert.equal(await page.locator('#hdt-man').isHidden(), true);
  assert.deepEqual([await card.getAttribute('aria-expanded'), await card.locator('.hdt-the-man-mo').textContent()], ['false', 'Mở']);
  assert.ok(Math.abs((await page.locator('#hdt-chat').boundingBox()).width - 1189) <= 1, 'đóng ngăn thì chat rộng lại');
  await card.click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-man-ten');   // bấm mở thì focus vào màn
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#hdt-man').isHidden(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-cau');
}));

test('Trang Hỏi đáp: màn cột ngang và thẻ số; màn sai khuôn thì chỉ có chữ; Cuộc mới đóng ngăn', () => withPage({}, async (page, state) => {
  const answers = [withScreen(BARS), withScreen(CARDS), withScreen({ loai: 'html', tieu_de: '<b>x</b>' }), withScreen({ ...TABLE, dong: [['KHACH TAM', '8.000.000 đ', null]] })];
  state.answer = () => answers[state.posts.length - 1]();
  await ready(page);
  const ask = async (question, count) => {
    await page.fill('#hdt-cau', question);
    await page.keyboard.press('Enter');
    await page.waitForFunction(n => document.querySelectorAll('.hdt-dap').length === n, count);
  };
  await ask('Thu theo tháng?', 1);
  assert.equal(await page.locator('#hdt-man-phu').textContent(), 'Biểu đồ cột · 3 thanh');
  assert.deepEqual(await page.locator('.hdm-gia').allTextContents(), ['40.000.000 đ', '20.000.000 đ', '−5.000.000 đ']);
  const widths = await page.locator('.hdm-thanh').evaluateAll(bars => bars.map(bar => bar.style.width));
  assert.deepEqual(widths, ['100%', '50%', '12.5%']);
  assert.equal(await page.locator('.hdm-cot li.am').count(), 1);
  await ask('KHACH BAY nợ bao nhiêu?', 2);
  assert.equal(await page.locator('#hdt-man-ten').textContent(), 'Nợ KHACH BAY');   // màn câu mới thay màn cũ
  assert.deepEqual(await page.locator('.hdm-o-so').allTextContents(), ['12.500.000 đ', '—']);
  assert.equal(await page.locator('#hdt-man-mo').isHidden(), true);
  assert.equal(await page.locator('#hdt-man-nguon').isHidden(), true);
  assert.deepEqual(await page.locator('.hdt-the-man').evaluateAll(cards => cards.map(card => card.getAttribute('aria-expanded'))), ['false', 'true']);
  await ask('câu ba', 3);
  await ask('câu bốn', 4);
  assert.equal(await page.locator('.hdt-the-man').count(), 2);   // hai màn sai khuôn: không thẻ, không vẽ
  assert.equal(await page.locator('#hdt-man-ten').textContent(), 'Nợ KHACH BAY');
  await page.click('#hdt-moi');
  await page.waitForSelector('#hdt-home:not([hidden])');
  assert.equal(await page.locator('#hdt-man').isHidden(), true);
}));

// Mục 2 (loại màn như bản thử): thẻ số có dòng phụ và tô đỏ, thanh chia phần, nợ tăng giảm, cột đứng theo tháng, màn nhiều khối.
const RISK = { loai: 'nhieu', tieu_de: 'Rủi ro công nợ', nguon: TABLE.nguon, mo: TABLE.mo, khoi: [
  { loai: 'the_so', tieu_de: 'Số chính', nguon: null, mo: null, o: [
    { nhan: 'Quá hạn', kieu: 'tien', gia_tri: 30000000, muc: 'xau', phu: [{ nhan: 'tổng nợ', kieu: 'ti_le', gia_tri: '37,5' }, { nhan: 'khách quá hạn', kieu: 'so', gia_tri: 2 }] },
    { nhan: 'Tổng nợ', kieu: 'tien', gia_tri: 80000000 }] },
  { loai: 'chong', tieu_de: 'Tuổi nợ', nguon: null, mo: null, o: [{ nhan: 'Chưa tới hạn', kieu: 'tien', gia_tri: 50000000 },
    { nhan: 'Trễ 1–2 tháng', kieu: 'tien', gia_tri: 30000000 }, { nhan: 'Trễ trên 6 tháng', kieu: 'tien', gia_tri: null }] },
  TABLE] };
const FLOW = { loai: 'thac', tieu_de: 'Nợ tháng 11', nguon: null, mo: null, o: [
  { nhan: 'Nợ các tháng trước', kieu: 'tien', gia_tri: 10000000, vai: 'dau' }, { nhan: 'Phát sinh', kieu: 'tien', gia_tri: 15000000, vai: 'tang' },
  { nhan: 'Thu', kieu: 'tien', gia_tri: 20000000, vai: 'giam' }, { nhan: 'Nợ cuối tháng', kieu: 'tien', gia_tri: 5000000, vai: 'cuoi' }] };
const MONTHS = { ...BARS, dong: [['11/2026', 40000000], ['12/2026', 20000000], ['01/2027', null]] };

test('Trang Hỏi đáp: màn tổng hợp (thẻ số đỏ có dòng phụ, tuổi nợ, bảng), nợ tăng giảm, cột đứng theo tháng; màn lồng nhau thì bỏ', () => withPage({}, async (page, state) => {
  const answers = [withScreen(RISK), withScreen(FLOW), withScreen(MONTHS), withScreen({ ...RISK, khoi: [RISK, TABLE] })];
  state.answer = () => answers[state.posts.length - 1]();
  await ready(page);
  const ask = async (question, count) => {
    await page.fill('#hdt-cau', question);
    await page.keyboard.press('Enter');
    await page.waitForFunction(n => document.querySelectorAll('.hdt-dap').length === n, count);
  };
  await ask('Dựng màn rủi ro', 1);
  assert.equal(await page.locator('#hdt-man-phu').textContent(), 'Tổng hợp · 3 phần');
  assert.deepEqual(await page.locator('.hdm-khoi-ten').allTextContents(), ['Số chính', 'Tuổi nợ', 'Khách nợ nhiều nhất']);
  assert.equal(await page.locator('.hdm-o.xau').count(), 1);
  assert.deepEqual(await page.locator('.hdm-o-phu').allTextContents(), ['37,5% tổng nợ · 2 khách quá hạn']);
  assert.deepEqual(await page.locator('.hdm-chong-phan').evaluateAll(parts => parts.map(part => part.style.flexGrow)), ['62.5', '37.5']);
  assert.deepEqual(await page.locator('.hdm-chong-chu strong').allTextContents(), ['50.000.000 đ', '30.000.000 đ', '—']);
  assert.deepEqual(await page.locator('.hdm-chong-pt').allTextContents(), ['62,5%', '37,5%']);
  assert.equal(await page.locator('.hdm-khoi .hdm-bang tbody tr').count(), 3);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  await ask('Vì sao nợ tăng?', 2);
  assert.deepEqual(await page.locator('.hdm-thac-so').allTextContents(), ['10.000.000 đ', '+15.000.000 đ', '−20.000.000 đ', '5.000.000 đ']);
  const spans = await page.locator('.hdm-thac-thanh').evaluateAll(bars => bars.map(bar => [bar.style.left, bar.style.width]));
  assert.deepEqual(spans, [['0%', '40%'], ['40%', '60%'], ['20%', '80%'], ['0%', '20%']]);   // nối tiếp: 10 → 25 → 5
  await ask('Thu mấy tháng gần đây?', 3);
  assert.equal(await page.locator('.hdm-cot').count(), 0, 'nhãn là tháng: cột đứng, không cột ngang');
  assert.deepEqual(await page.locator('.hdm-cd-so').allTextContents(), ['40 tr', '20 tr', '—']);
  assert.deepEqual(await page.locator('.hdm-cd-thanh').evaluateAll(bars => bars.map(bar => bar.style.height)), ['100%', '50%', '0%']);
  assert.deepEqual(await page.locator('.hdm-cd-nhan').allTextContents(), ['T112026', 'T12', 'T12027']);   // năm ở cột đầu và khi đổi năm
  assert.equal(await page.locator('.hdm-cot-doc .hdm-an').first().textContent(), '11/2026: 40.000.000 đ');
  const bottoms = await page.locator('.hdm-cd-ray').evaluateAll(tracks => tracks.map(track => Math.round(track.getBoundingClientRect().bottom)));
  assert.equal(new Set(bottoms).size, 1, `chân cột thẳng hàng: ${bottoms}`);
  await ask('câu bốn', 4);
  assert.equal(await page.locator('.hdt-the-man').count(), 3);
}));

// Mục 4 (so sánh hai khách): màn nhieu có canh, nửa đầu cột trái, nửa sau cột phải; hai biểu đồ cùng hàng chung một thang.
const SIDE = (name, months) => [{ loai: 'the_so', tieu_de: name, nguon: null, mo: null, o: [{ nhan: 'Còn nợ', kieu: 'tien', gia_tri: months[0][1] }] },
  { ...MONTHS, tieu_de: `Nợ cuối tháng ${name}`, dong: months }];
const COMPARE = { loai: 'nhieu', tieu_de: 'So sánh KHACH AN và KHACH BAY', nguon: null, mo: null, canh: true, khoi: [
  ...SIDE('KHACH AN', [['11/2026', 40000000], ['12/2026', 20000000]]), ...SIDE('KHACH BAY', [['11/2026', 80000000], ['12/2026', null]])] };

test('Trang Hỏi đáp: màn so sánh hai bên cạnh nhau, khối cùng hàng thẳng nhau, cột chung thang; điện thoại xếp dọc; hai nửa lệch thì bỏ', () => withPage({}, async (page, state) => {
  const answers = [withScreen(COMPARE), withScreen({ ...COMPARE, khoi: [COMPARE.khoi[0], COMPARE.khoi[1], COMPARE.khoi[3], COMPARE.khoi[2]] })];
  state.answer = () => answers[state.posts.length - 1]();
  await ready(page);
  await page.fill('#hdt-cau', 'So sánh KHACH AN và KHACH BAY');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdm[data-canh]');
  assert.equal(await page.locator('#hdt-man-phu').textContent(), 'So sánh · 2 bên');
  assert.equal(await page.locator('#hdt-man-mo').isHidden(), true);
  assert.deepEqual(await page.locator('.hdm-khoi-ten').allTextContents(), ['KHACH AN', 'Nợ cuối tháng KHACH AN', 'KHACH BAY', 'Nợ cuối tháng KHACH BAY']);
  const boxes = await page.locator('.hdm-khoi').evaluateAll(parts => parts.map(part => {
    const box = part.getBoundingClientRect();
    return [Math.round(box.left), Math.round(box.top)];
  }));
  assert.equal(boxes[0][1], boxes[2][1], `thẻ số hai bên cùng hàng: ${boxes}`);
  assert.equal(boxes[1][1], boxes[3][1], `biểu đồ hai bên cùng hàng: ${boxes}`);
  assert.ok(boxes[0][0] < boxes[2][0] && boxes[0][0] === boxes[1][0], `khách đầu cột trái: ${boxes}`);
  assert.deepEqual(await page.locator('.hdm-cd-thanh').evaluateAll(bars => bars.map(bar => bar.style.height)), ['50%', '25%', '100%', '0%']);
  assert.deepEqual(await page.locator('.hdm-o-so').allTextContents(), ['40.000.000 đ', '80.000.000 đ']);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  await page.setViewportSize({ width: 390, height: 760 });
  const lefts = await page.locator('.hdm-khoi').evaluateAll(parts => parts.map(part => Math.round(part.getBoundingClientRect().left)));
  assert.equal(new Set(lefts).size, 1, `điện thoại: các khối xếp dọc, ${lefts}`);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  await page.setViewportSize({ width: 1265, height: 560 });
  await page.fill('#hdt-cau', 'câu hai');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.hdt-dap').length === 2);
  assert.equal(await page.locator('.hdt-the-man').count(), 1, 'hai nửa khác loại khối: không thẻ, không vẽ');
}));

test('Trang Hỏi đáp: khung nổi có nút Xem bảng ở câu mới nhất có màn, bấm thì trang mở sẵn màn', () => withPage({ answer: withScreen(TABLE) }, async page => {
  await page.waitForSelector('.hoi-dap-nut');
  await page.click('.hoi-dap-nut');
  await page.fill('#hoi-dap-khung textarea', 'Ai nợ nhiều nhất?');
  await page.keyboard.press('Enter');
  const view = page.locator('.hoi-dap-viec a', { hasText: 'Xem bảng' });
  await view.waitFor();
  assert.equal(await view.getAttribute('href'), '/hoi-dap.html#man');
  await view.click();
  await page.waitForSelector('#hdt-man:not([hidden])');
  assert.equal(await page.locator('#hdt-man-ten').textContent(), 'Khách nợ nhiều nhất');
  assert.equal(await page.evaluate(() => location.hash), '');
}, { start: '/thu.html' }));

test('Trang Hỏi đáp: điện thoại thì màn không tự mở; bấm thẻ thì màn phủ cả trang, đóng thì về chat', () => withPage({ answer: withScreen(TABLE) }, async page => {
  await ready(page);
  await page.locator('#hdt-goi-y button').first().click();
  await page.waitForSelector('.hdt-the-man');
  assert.equal(await page.locator('#hdt-man').isHidden(), true);
  await page.click('.hdt-the-man');
  const panel = await page.locator('#hdt-man').boundingBox();
  assert.deepEqual([panel.x, panel.y, panel.width, panel.height], [0, 0, 390, 700]);
  assert.equal(await page.locator('#hdt-man-dong').evaluate(node => document.elementFromPoint(...(r => [r.x + 5, r.y + 5])(node.getBoundingClientRect())) === node
    || node.contains(document.elementFromPoint(node.getBoundingClientRect().x + 5, node.getBoundingClientRect().y + 5))), true);   // nút đóng không bị menu đè
  assert.equal((await noOverflow(page)).x, 0);
  await page.click('#hdt-man-dong');
  assert.equal(await page.locator('#hdt-man').isHidden(), true);
  assert.equal(await page.locator('.hdt-dap').isVisible(), true);
}, { viewport: { width: 390, height: 700 } }));

test('Trang Hỏi đáp: gõ / ra bảng lệnh, lọc, Enter gửi câu sẵn; /no điền câu mẫu rồi mở chọn khách, chọn thì điền tên và mã sổ; Esc đóng', () => withPage({}, async (page, state) => {
  await ready(page);
  assert.equal(await page.locator('#hdt-meo').textContent(), '/ lệnh · @ khách · ↑ câu cũ');
  await page.locator('#hdt-cau').pressSequentially('/');
  await page.waitForSelector('.hdl-ds:not([hidden]) .hdl-dong');
  assert.equal(await page.locator('.hdl-dong').count(), 10);
  assert.equal(await page.locator('#hdt-cau').getAttribute('aria-expanded'), 'true');
  // Màn chào: ô gõ giữa màn, phía trên chật nên bảng mở phía dưới, nằm trọn trong màn (cuộn trong bảng khi dài).
  assert.deepEqual(await listPlace(page), { duoi: true, tron: true });
  await page.keyboard.type('tong');
  assert.deepEqual(await page.locator('.hdl-ten').allTextContents(), ['/tong-quan']);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-dap');
  assert.deepEqual(state.posts, [{ cau_hoi: 'Tình hình nợ cả sổ: tổng nợ, quá hạn, tuổi nợ' }]);
  assert.equal(await page.inputValue('#hdt-cau'), '');
  await page.locator('#hdt-cau').pressSequentially('/no');
  await page.keyboard.press('Enter');   // dòng đầu: /no
  await page.waitForFunction(() => document.getElementById('hdt-cau').value === '@ còn nợ bao nhiêu, quá hạn bao nhiêu?');
  await page.waitForSelector('.hdl-dong');   // danh sách khách đã tải, mở ngay ở chỗ "@"
  assert.deepEqual(await listPlace(page), { duoi: false, tron: true });   // cột chat: ô gõ ở đáy, bảng mở phía trên
  await page.keyboard.type('bay');
  assert.deepEqual(await page.locator('.hdl-ten').allTextContents(), ['KHACH BAY', 'KHACH BAY HAI']);
  assert.match(await page.locator('.hdl-phu').first().textContent(), /^sổ 7/);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  assert.equal(await page.inputValue('#hdt-cau'), 'KHACH BAY (sổ 7) còn nợ bao nhiêu, quá hạn bao nhiêu?');
  assert.equal(await page.locator('.hdl-ds').isHidden(), true);
  assert.equal(state.posts.length, 1, 'chọn khách không gửi câu');
  await page.keyboard.press('End');
  await page.keyboard.type(' và @kh');
  await page.waitForSelector('.hdl-dong');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.hdl-ds').isHidden(), true);
  assert.equal(state.posts.length, 1, 'Esc chỉ đóng bảng');
  await page.keyboard.press('Enter');
  await until(() => state.posts.length === 2);
  assert.deepEqual(state.posts[1], { cau_hoi: 'KHACH BAY (sổ 7) còn nợ bao nhiêu, quá hạn bao nhiêu? và @kh' });
  assert.equal(state.customerReads, 1, 'danh sách khách đọc một lần');
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
}));

test('Trang Hỏi đáp: nút Chép chép chữ và nguồn; /chep chép câu gần nhất; màn có bảng có Tải CSV, tệp đúng bảng', () => withPage({ answer: withScreen(TABLE) }, async page => {
  await page.evaluate(() => { window.chep = []; navigator.clipboard.writeText = async text => { window.chep.push(text); }; });
  await ready(page);
  await page.fill('#hdt-cau', 'Ai nợ nhiều nhất?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hdt-man:not([hidden])');
  await page.click('.hdt-chep');
  await page.waitForFunction(() => document.querySelector('.hdt-chep').textContent === 'Đã chép');
  assert.deepEqual(await page.evaluate(() => window.chep), [`${ANSWER.tra_loi}\n\n${ANSWER.ghi_chu.join('\n')}`]);
  await page.locator('#hdt-cau').pressSequentially('/chep');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('hdt-meo').textContent === 'Đã chép câu trả lời gần nhất');
  assert.equal((await page.evaluate(() => window.chep)).length, 2);
  assert.equal(await page.locator('#hdt-man-csv').isVisible(), true);
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#hdt-man-csv')]);
  assert.match(file.suggestedFilename(), /^hoi-dap-\d{4}-\d{2}-\d{2}-\d{4}\.csv$/);
  assert.equal(fs.readFileSync(await file.path(), 'utf8'), '﻿Khách,Còn nợ,Trả gần nhất\r\nKHACH TAM,8000000,05/11/2026\r\n'
    + 'KHACH BAY,12500000,\r\nKHACH CHIN,,20/10/2026\r\nCòn 2 dòng không có trong màn\r\n');
}));

// HOI-MAN-01 mục 5: ghim màn. Dữ liệu giả.
const PINS = () => [{ id: '0a1b2c3d', tieu_de: 'Rủi ro công nợ', loai: 'nhieu', luc: '2026-12-04T09:00:00+07:00' },
  { id: '1b2c3d4e', tieu_de: 'Khách nợ nhiều nhất', loai: 'bang', luc: '2026-12-05T08:30:00+07:00' }];

test('Trang Hỏi đáp: màn chào có màn đã ghim; bấm thì mở lại màn trong cuộc hỏi, nút Đã ghim; dấu × bỏ ghim', () => withPage({ pins: PINS(), answer: withScreen(TABLE) }, async (page, state) => {
  await ready(page);
  await page.waitForSelector('.hdt-ghim-the');
  assert.equal(await page.locator('#hdt-ghim-ten').textContent(), 'Màn đã ghim');
  assert.deepEqual(await page.locator('.hdt-ghim-chu').evaluateAll(cards => cards.map(card => card.innerText.replace(/\s+/g, ' '))),
    ['Rủi ro công nợ Tổng hợp · ghim 04/12', 'Khách nợ nhiều nhất Bảng · ghim 05/12']);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  await page.locator('.hdt-ghim-mo').nth(1).click();
  await page.waitForSelector('#hdt-man:not([hidden])');
  assert.deepEqual(state.opens, [{ id: '1b2c3d4e' }]);
  assert.equal(state.posts.length, 0);   // không gửi câu hỏi cho model
  assert.equal(await page.locator('.hdt-hoi').textContent(), 'Mở màn đã ghim: Khách nợ nhiều nhất');
  const pin = page.locator('#hdt-man-ghim');
  assert.equal(await pin.textContent(), 'Đã ghim');
  assert.equal(await pin.getAttribute('aria-pressed'), 'true');
  await page.click('#hdt-moi');
  await page.waitForSelector('#hdt-home:not([hidden]) .hdt-ghim-the');
  await page.getByRole('button', { name: 'Bỏ ghim: Rủi ro công nợ' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.hdt-ghim-the').length === 1);
  assert.deepEqual(state.pins.map(item => item.id), ['1b2c3d4e']);
}));

test('Trang Hỏi đáp: nút Ghim ghim màn đang mở, bấm lần nữa bỏ ghim; đủ 12 màn thì báo ở ngăn; nhiều màn thì khối cuộn, trang không cuộn', () => withPage({ pins: [], answer: withScreen(TABLE) }, async (page, state) => {
  await ready(page);
  assert.equal(await page.locator('#hdt-ghim').isHidden(), true);   // chưa ghim gì: không có khối
  await page.fill('#hdt-cau', 'Ai nợ nhiều nhất?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hdt-man:not([hidden])');
  const pin = page.locator('#hdt-man-ghim');
  assert.equal(await pin.textContent(), 'Ghim');
  await pin.click();
  await page.waitForFunction(() => document.getElementById('hdt-man-ghim').getAttribute('aria-pressed') === 'true');
  assert.deepEqual(state.pinPosts, [{ ma: '0000000000000001' }]);
  await pin.click();
  await page.waitForFunction(() => document.getElementById('hdt-man-ghim').getAttribute('aria-pressed') === 'false');
  assert.deepEqual(state.pins, []);
  state.pins = Array.from({ length: 12 }, (_, i) => ({ id: String(i + 1).padStart(8, '0'), tieu_de: `Màn thử ${i + 1}`, loai: 'bang', luc: '2026-12-06T09:00:00+07:00' }));
  await pin.click();
  await page.waitForSelector('#hdt-man-loi:not([hidden])');
  assert.match(await page.locator('#hdt-man-loi').textContent(), /đủ 12 màn/);
  assert.equal(await pin.getAttribute('aria-pressed'), 'false');
  await page.click('#hdt-moi');
  await page.waitForFunction(() => document.querySelectorAll('.hdt-ghim-the').length === 12);
  const list = await page.locator('#hdt-ghim-ds').evaluate(box => ({ shown: box.clientHeight, all: box.scrollHeight }));
  assert.ok(list.shown <= 128 && list.all > list.shown, JSON.stringify(list));   // hai hàng thẻ đủ viền, rồi cuộn
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  const box = await page.locator('#hdt-go').boundingBox();
  assert.ok(box.y > 40 && box.y + box.height < 460, `ô gõ vẫn trong khung: ${JSON.stringify(box)}`);
}));
