const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// HOI-MAN-01: trang Hỏi đáp kiểu khung chat sáng. Máy chủ giả phục vụ hoi-dap.html thật và đóng vai API (/api/v7/hoi).
// Dữ liệu giả: tên khách, số tiền không phải của sổ thật.
const ANSWER = { xong: true, ket_qua: 'answered', tra_loi: 'KHACH BAY còn nợ 12.500.000 đ, trong đó quá hạn 2.000.000 đ.\n\n1. Tháng 10: 8.000.000 đ\n2. Tháng 11: 4.500.000 đ',
  ghi_chu: ['Sổ: KHACH BAY (mã 7) · số hiện tại', 'Nguồn: Sổ khách · dữ liệu lúc 15:00'], mo: '/so-khach-v7-live.html?customer=7' };
// Một trang khác của web, để thử rời trang Hỏi đáp giữa lúc tra.
const OTHER_PAGE = '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>thử</title></head><body><main>Trang</main></body></html>';

function makeServer(state) {
  return http.createServer((request, response) => {
    const url = new URL(request.url, 'http://x'), route = url.pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    let raw = '';
    request.on('data', chunk => { raw += chunk; });
    request.on('end', () => {
      if (route === '/thu.html') return send(200, 'text/html', OTHER_PAGE);
      if (route === '/api/v7/hoi' && request.method === 'GET') {
        if (state.statusFails > 0) { state.statusFails -= 1; return out({ error: 'X', message: 'lỗi' }, 503); }
        return out({ bat: state.on });
      }
      if (route === '/api/v7/hoi' && request.method === 'POST') {
        // Mã cuộc (HOI-MAN-01 mục 7) ghi riêng ở `chats`: các kiểm thân câu hỏi giữ nguyên.
        const { cuoc, ...body } = JSON.parse(raw);
        state.chats.push(cuoc);
        state.posts.push(body);
        if (state.postFails-- > 0) return out({ error: 'BAN', message: 'Nhiều người đang hỏi. Đợi chút rồi hỏi lại.' }, 429);
        return out({ ma: `000000000000000${state.posts.length}` });
      }
      if (route === '/api/v7/hoi/bao-sai' && request.method === 'POST') {
        state.flags.push(JSON.parse(raw));
        if (state.flagFails-- > 0) return out({ error: 'HOI_BAO_SAI_LOI', message: 'Chưa báo được. Bạn bấm Báo sai lại sau ít phút.' }, 503);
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
        const { cuoc, ...body } = JSON.parse(raw);
        state.chats.push(cuoc);
        state.opens.push(body);
        return out({ ma: `abcdef000000000${state.opens.length}` });
      }
      // HOI-MAN-01 mục 7: lịch sử cuộc hỏi. Không khai `saved` thì như máy chủ chưa có (503): thanh báo lỗi, trang vẫn hỏi được.
      const listed = () => ({ cuoc: state.saved.map(({ luot, ...row }) => ({ ...row, so_cau: luot.length })) });
      if (route === '/api/v7/hoi/cuoc' && state.saved) {
        if (state.savedStatus) return out({ error: 'CUOC_TAT', message: 'Ô hỏi đáp chưa bật cho tài khoản này.' }, state.savedStatus);
        state.listReads += 1;
        return out(listed());
      }
      if (route === '/api/v7/hoi/cuoc/xem' && state.saved) {
        state.views.push(url.searchParams.get('id'));
        const chat = state.saved.find(item => item.id === url.searchParams.get('id'));
        return chat ? out({ cuoc: chat }) : out({ error: 'CUOC_KHONG_CO', message: 'Không còn cuộc hỏi này (đã xóa hoặc quá 90 ngày).' }, 404);
      }
      if (route === '/api/v7/hoi/cuoc/xoa' && state.saved) {
        const { id } = JSON.parse(raw);
        state.deletes.push(id);
        state.saved = state.saved.filter(item => item.id !== id);
        return out(listed());
      }
      if (route.startsWith('/api/')) return out({}, 503);
      const file = path.join(__dirname, route === '/hoi-dap.html' ? 'hoi-dap.html' : route.replace(/^\//, ''));
      if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
      const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
      // Người dùng (QUYEN-01): máy chủ thật gắn data-role="user" vào thẻ <html> của trang.
      if (type === 'text/html' && state.role === 'user') {
        return send(200, type, fs.readFileSync(file, 'utf8').replace('<html lang="vi"', '<html lang="vi" data-role="user"'));
      }
      return send(200, type, fs.readFileSync(file));
    });
  });
}

async function withPage(state, fn, { viewport = { width: 1265, height: 560 }, reducedMotion = 'reduce' } = {}) {
  const shared = { posts: [], chats: [], views: [], deletes: [], listReads: 0, flags: [], seen: [], thought: [], pinPosts: [], opens: [], on: true, release: true, statusFails: 0, postFails: 0, flagFails: 0, answer: () => ANSWER, ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport, reducedMotion })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => { errors.push(`dialog ${dialog.message()}`); dialog.dismiss(); });
    shared.base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(shared.base + '/hoi-dap.html');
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
// Mọi nút dưới ô gõ nằm trong ô gõ (kẹp giấy, chip, ô chọn mức, nút gửi): Windows không tràn trang mà nút vẫn đè viền.
const rowFits = page => page.evaluate(() => {
  const box = document.getElementById('hdt-go').getBoundingClientRect();
  return [...document.querySelectorAll('.hdt-go-duoi > *')].filter(node => node.getClientRects().length && node.className !== 'hdt-an')
    .every(node => { const r = node.getBoundingClientRect(); return r.left >= box.left && r.right <= box.right - 4; });
});
const noOverflow = page => page.evaluate(() => {
  const root = document.scrollingElement;
  return { x: root.scrollWidth - root.clientWidth, y: root.scrollHeight - root.clientHeight };
});

test('Trang Hỏi đáp: màn chào giữa khung, bốn gợi ý, ô gõ sẵn sàng; lọt 1280×560, không thanh cuộn trang', () => withPage({}, async page => {
  await ready(page);
  assert.equal(await page.locator('#hdt-home h1').textContent(), 'Hỏi về sổ công nợ');
  assert.equal(await page.locator('#hdt-chat').isVisible(), false);
  assert.equal(await page.locator('#hdt-goi-y button').count(), 4);
  assert.equal(await page.locator('#hdt-gui').isDisabled(), true);   // ô trống thì chưa gửi được
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-cau');
  const box = await page.locator('#hdt-go').boundingBox();
  assert.ok(box.y > 100 && box.y + box.height < 460, `ô gõ ở giữa khung: ${JSON.stringify(box)}`);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  // Màu theo cả web (HOI-MAN-01 mục 3, 6/12/2026: người dùng chê trang "tự nhiên đổi màu, đơn sắc"): menu xanh như mọi trang,
  // dải 76px; ô gõ đang gõ viền màu nhấn; có chữ thì nút gửi xanh đậm, không đen.
  const nav = await page.locator('.app-nav').evaluate(n => ({ nen: getComputedStyle(n).backgroundColor,
    rong: Math.round(n.getBoundingClientRect().width), chu: getComputedStyle(n.querySelector('nav a')).color }));
  assert.deepEqual(nav, { nen: 'rgb(22, 50, 79)', rong: 76, chu: 'rgb(195, 209, 224)' });
  // WECHAT-BOT-01 mục 9 (25/12/2026): menu không còn mục Hỏi đáp, trang mở bằng địa chỉ nên không mục nào sáng; chín mục lọt khung 560, Quản trị không tràn.
  const items = page.locator('.app-nav nav a');
  assert.deepEqual((await items.allInnerTexts()).map(text => text.split('\n')[0]),
    ['Tổng quan', 'Nợ tháng', 'Sổ khách', 'Bảng thu', 'Đối chiếu', 'Doanh thu', 'Lịch sử', 'WeChat', 'Quản trị']);
  assert.equal(await page.locator('.app-nav nav a.active').count(), 0);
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
  // Câu mình hỏi nền xanh nhạt, Mở trang chữ màu nhấn, không đơn sắc.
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

test('Trang Hỏi đáp: lúc chờ chỉ có bước bằng lời thường và dòng Đang nghĩ, không hiện chữ nghĩ; xong thì chữ nghĩ nằm trong phần gập Đã nghĩ và tra sổ, số che có ghi chú', () => withPage({ release: false, steps: [], thinks: [] }, async (page, state) => {
  await ready(page);
  await page.fill('#hdt-cau', 'KHACH BAY còn nợ bao nhiêu?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-cho');
  state.thinks = THINKS.slice(0, 1);
  await page.waitForSelector('.hdt-buoc-ds li.dang');
  // Audit bot 18/12/2026 (BOT-03): chữ nghĩ (thường tiếng Anh, lộ tên công cụ) không hiện lúc chờ.
  assert.deepEqual(await page.locator('.hdt-buoc-ds li').allTextContents(), ['Đang nghĩ']);
  state.steps = ['tim_khach'];
  state.thinks = THINKS;
  await page.waitForFunction(() => document.querySelectorAll('.hdt-buoc-ds li').length === 2);
  assert.deepEqual(await page.locator('.hdt-buoc-ds li').allTextContents(), ['Tìm sổ khách', 'Đang nghĩ']);
  assert.equal(await page.locator('.hdt-buoc-ds li').nth(0).locator('svg').count(), 1);   // bước trước đã xong: dấu tích
  state.steps = ['tim_khach', 'no_khach'];
  await page.waitForFunction(() => document.querySelector('.hdt-buoc-ds li.dang')?.textContent === 'Xem nợ của khách');
  assert.deepEqual(await page.locator('.hdt-buoc-ds li').allTextContents(), ['Tìm sổ khách', 'Xem nợ của khách']);
  assert.equal(await page.locator('.hdt-cho-khoi .hdt-nghi, .hdt-cho-khoi .hdt-nghi-che').count(), 0);
  assert.equal((await page.locator('.hdt-cho-khoi').textContent()).includes('Cần tìm sổ'), false);
  assert.ok(state.thought.includes('1') && state.thought.includes('3'), `trang báo số đoạn nghĩ đã thấy: ${state.thought}`);
  state.answer = () => ({ ...ANSWER, buoc: ['tim_khach', 'no_khach'], nghi: THINKS });
  state.release = true;
  await page.waitForSelector('.hdt-dap');
  const toggle = page.locator('button.hdt-da-tra');
  assert.match(await toggle.textContent(), /^Đã nghĩ và tra sổ · 2 bước · \d+ giây$/);
  assert.equal(await page.locator('.hdt-dap .hdt-buoc-ds').isVisible(), false);
  await toggle.click();
  assert.deepEqual(await page.locator('.hdt-dap .hdt-buoc-ds li').allTextContents(),
    ['Cần tìm sổ KHACH BAY trước.', 'Tìm sổ khách', 'Có mã sổ 7.\n\nXem nợ, tổng ••• đ.', 'Xem nợ của khách', 'Số trong phần nghĩ được che (•••), số đúng ở câu trả lời.']);
  assert.equal(await page.locator('.hdt-dap .hdt-buoc-ds li.hdt-nghi').nth(1).locator('svg').count(), 1);   // dấu bóng đèn
  const box = await page.locator('.hdt-dap .hdt-buoc-ds li.hdt-nghi').nth(1).evaluate(node => ({ wrap: getComputedStyle(node.querySelector('.hdt-nghi-chu')).whiteSpace, lines: node.getBoundingClientRect().height }));
  assert.equal(box.wrap, 'pre-line');   // hai đoạn của một khối xuống dòng như bot viết
  assert.ok(box.lines > 40, `khối hai đoạn cao hơn một dòng: ${box.lines}`);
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

test('Trang Hỏi đáp: Thôi chờ ngừng tra, Hỏi lại gửi đúng câu cùng cuộc; Cuộc mới về màn chào, câu sau mang mã cuộc mới', () => withPage({ release: false }, async (page, state) => {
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
  assert.match(state.chats[0], /^[0-9a-f]{16}$/);
  assert.equal(state.chats[1], state.chats[0]);   // Hỏi lại vẫn trong cuộc đó
  await page.click('#hdt-moi');
  await page.waitForSelector('#hdt-home:not([hidden])');
  assert.equal(await page.locator('#hdt-cau').evaluate(node => node.closest('#hdt-home') !== null), true);
  assert.equal(state.posts.length, 2);   // Cuộc mới không gửi gì lên máy chủ
  await page.locator('#hdt-goi-y button').first().click();
  await until(() => state.posts.length === 3);
  assert.match(state.chats[2], /^[0-9a-f]{16}$/);
  assert.notEqual(state.chats[2], state.chats[0]);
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
  assert.deepEqual(state.posts.map(post => post.cau_hoi), ['Câu một', 'Câu hai', 'Câu ba']);   // Cuộc mới không gửi gì (mã cuộc mới, #877)
}));

test('Trang Hỏi đáp: rời trang giữa lúc tra rồi quay lại thì cuộc hỏi vẫn tiếp, câu trả lời về, không gửi lại', () => withPage({ release: false }, async (page, state) => {
  await ready(page);
  await page.fill('#hdt-cau', 'Bao nhiêu khách đang quá hạn?');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => JSON.parse(sessionStorage.getItem('hoi-dap-v1'))?.pending?.ma);
  await page.goto(`${state.base}/thu.html`);
  await page.goto(`${state.base}/hoi-dap.html`);
  await page.waitForSelector('.hdt-cho');
  assert.equal(await page.locator('.hdt-hoi').textContent(), 'Bao nhiêu khách đang quá hạn?');
  state.release = true;
  await page.waitForSelector('.hdt-dap');
  assert.equal(state.posts.length, 1);
}));

test('Trang Hỏi đáp: gửi lỗi thì báo câu của máy chủ, Hỏi lại gửi đúng câu đó, không lặp câu hỏi', () => withPage({ postFails: 1 }, async (page, state) => {
  await ready(page);
  await page.fill('#hdt-cau', 'Tháng này thu bao nhiêu?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-dap.loi');
  assert.equal(await page.locator('.hdt-dap.loi .hoi-dap-chu').innerText(), 'Nhiều người đang hỏi. Đợi chút rồi hỏi lại.');
  await page.getByRole('button', { name: 'Hỏi lại' }).click();
  await page.waitForSelector('.hdt-dap:not(.loi)');
  assert.deepEqual(state.posts.map(post => post.cau_hoi), ['Tháng này thu bao nhiêu?', 'Tháng này thu bao nhiêu?']);
  assert.equal(await page.locator('.hdt-hoi').count(), 1);
  assert.equal(await page.locator('.hdt-dap.loi').count(), 0);
}));

test('Trang Hỏi đáp: Báo sai lỗi thì báo và bấm lại được; báo xong giữ focus, không gửi lại, tải lại trang vẫn nhớ', () => withPage({ flagFails: 1 }, async (page, state) => {
  await ready(page);
  await page.fill('#hdt-cau', 'khách bảy nợ bao nhiêu');
  await page.keyboard.press('Enter');
  const bao = page.locator('.hdt-bao');
  await bao.click();
  await page.locator('.hdt-bao-loi').waitFor();
  assert.equal(await page.locator('.hdt-bao-loi').innerText(), 'Chưa báo được. Bạn bấm Báo sai lại sau ít phút.');
  assert.equal(await bao.getAttribute('aria-disabled'), 'false');
  await bao.click();
  await page.waitForFunction(() => document.querySelector('.hdt-bao')?.textContent === 'Đã báo');
  assert.equal(await page.locator('.hdt-bao-loi').isVisible(), false);
  assert.ok(await page.evaluate(() => document.activeElement.classList.contains('hdt-bao')));   // nút đổi tại chỗ, focus không mất
  await bao.click({ force: true });   // aria-disabled: bấm thẳng để chắc không gửi lại
  await page.waitForTimeout(100);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.hdt-bao')?.textContent === 'Đã báo');
  assert.equal(state.flags.length, 2);
}));

test('Trang Hỏi đáp: điện thoại 390px không tràn ngang, nút menu không đè câu chào; cột chat đủ chỗ', () => withPage({}, async page => {
  await ready(page);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  assert.ok(await rowFits(page), 'quản lý: kẹp giấy, ổ khóa, ô chọn mức, nút gửi nằm trong ô gõ');
  assert.equal(await page.locator('.hdt-chip').evaluate(chip => Math.round(chip.getBoundingClientRect().width)), 32);   // chỉ còn ổ khóa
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

test('Trang Hỏi đáp: tra tiếp ở màn mới nhất, không dùng ngữ cảnh mới cho màn cũ', () => withPage({ answer: withScreen(TABLE) }, async (page, state) => {
  await ready(page);
  await page.fill('#hdt-cau', 'Danh sách khách thử');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hdt-man:not([hidden])');
  await page.getByRole('button', { name: 'Tra tiếp trong cuộc hỏi' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.hdt-the-man').length === 2);
  assert.match(state.posts[1].cau_hoi, /giữ nguyên khách, thời gian, bộ lọc và thứ tự/);
  await page.locator('.hdt-the-man').first().click();
  assert.equal(await page.getByRole('button', { name: 'Tra tiếp trong cuộc hỏi' }).count(), 0);
}));

test('Trang Hỏi đáp: câu trả lời mới không có màn thì ngăn ghi rõ màn của câu hỏi trước; câu mới có màn hay đóng ngăn thì hết dòng báo', () => withPage({ answer: withScreen(TABLE) }, async (page, state) => {
  // Audit bot 18/12/2026 (BOT-04): ngăn phải giữ màn của tháng cũ khi câu sau không có màn, trông như số của câu mới.
  await ready(page);
  await page.fill('#hdt-cau', 'Ai nợ nhiều nhất?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hdt-man:not([hidden])');
  const note = page.locator('#hdt-man-cu');
  assert.equal(await note.isVisible(), false, 'màn của câu trả lời mới nhất: không có dòng báo');
  state.answer = () => ANSWER;   // câu sau chỉ có chữ
  await page.fill('#hdt-cau', 'Còn KHACH BAY thì sao?');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.hdt-dap').length === 2);
  assert.equal(await page.locator('#hdt-man').isVisible(), true, 'màn cũ vẫn mở để đối chiếu');
  assert.equal(await note.textContent(), 'Màn của câu hỏi trước: Ai nợ nhiều nhất?');
  const box = await note.boundingBox(), panel = await page.locator('#hdt-man').boundingBox();
  assert.ok(box.x >= panel.x && box.x + box.width <= panel.x + panel.width + 1 && box.height >= 30, JSON.stringify({ box, panel }));
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  state.answer = withScreen(BARS);   // câu mới có màn: ngăn đổi sang màn mới, hết dòng báo
  await page.fill('#hdt-cau', 'Thu từng tháng');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#hdt-man-ten').textContent === 'Thu theo tháng');
  assert.equal(await note.isVisible(), false);
  await page.locator('.hdt-the-man').first().click();   // tự mở lại màn của câu đầu: vẫn là màn cũ
  assert.equal(await note.textContent(), 'Màn của câu hỏi trước: Ai nợ nhiều nhất?');
  await page.locator('#hdt-man-dong').click();
  assert.equal(await note.isVisible(), false);
}));

test('Trang Hỏi đáp: màn rộng thì ngăn màn nhận 880px rồi cột chat rộng dần tới 680px, không còn 400px cạnh ngăn rất rộng', () => withPage({ answer: withScreen(TABLE) }, async page => {
  // Audit bot 18/12/2026 (BOT-05): ở 1920px cột chat 400px, ngăn màn 1392px.
  await ready(page);
  await page.fill('#hdt-cau', 'Ai nợ nhiều nhất?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hdt-man:not([hidden])');
  const widths = async () => ({ chat: Math.round((await page.locator('#hdt-chat').boundingBox()).width), panel: Math.round((await page.locator('#hdt-man').boundingBox()).width) });
  const wide = await widths();
  assert.ok(Math.abs(wide.chat - 680) <= 1 && wide.panel >= 1100, JSON.stringify(wide));
  assert.ok(await rowFits(page), 'các nút dưới ô gõ nằm trong ô gõ');
  await page.setViewportSize({ width: 1600, height: 900 });
  const mid = await widths();
  assert.ok(Math.abs(mid.panel - 880) <= 1 && mid.chat > 400 && mid.chat < 680, JSON.stringify(mid));
  await page.setViewportSize({ width: 1265, height: 560 });
  assert.equal((await widths()).chat, 400);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
}, { viewport: { width: 1920, height: 900 } }));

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
  assert.ok(await rowFits(page), 'cột chat 400px: các nút dưới ô gõ nằm trong ô gõ');
  const rows = () => page.locator('.hdm-bang tbody tr').evaluateAll(lines => lines.map(line => [...line.cells].map(cell => cell.textContent)));
  assert.deepEqual(await rows(), [['KHACH TAM', '8.000.000 đ', '05/11/2026'], ['KHACH BAY', '12.500.000 đ', '—'], ['KHACH CHIN', '—', '20/10/2026']]);
  assert.match(await page.locator('.hdm-con').textContent(), /^Nguồn còn 2 dòng chưa tải/);
  assert.equal(await page.getByRole('button', { name: 'Tra tiếp trong cuộc hỏi' }).count(), 1);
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
  // 1265 − menu 76 − thanh các cuộc hỏi 248 (HOI-MAN-01 mục 7: ngăn mở thì thanh thu, đóng thì hiện lại)
  assert.ok(Math.abs((await page.locator('#hdt-chat').boundingBox()).width - 941) <= 1, 'đóng ngăn thì chat rộng lại');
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

test('Trang Hỏi đáp: cửa sổ 800px thì màn không tự mở; bấm thẻ thì ngăn phủ cột chat, đủ nút, trang không tràn ngang; đóng thì về chat', () => withPage({ answer: withScreen(TABLE) }, async page => {
  await ready(page);
  await page.locator('#hdt-goi-y button').first().click();
  await page.waitForSelector('.hdt-the-man');
  assert.equal(await page.locator('#hdt-man').isHidden(), true);
  await page.click('.hdt-the-man');
  const panel = await page.locator('#hdt-man').boundingBox(), close = await page.locator('#hdt-man-dong').boundingBox();
  assert.deepEqual([panel.x, panel.width], [76, 724]);   // menu bên trái vẫn thấy
  assert.ok(close.x + close.width <= 800, JSON.stringify(close));
  assert.equal(await page.locator('#hdt-cau').isVisible(), false, 'ô gõ nằm dưới ngăn không nhận phím Tab');
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  await page.click('#hdt-man-dong');
  assert.equal(await page.locator('#hdt-man').isHidden(), true);
  assert.equal(await page.locator('#hdt-cau').isVisible(), true);
}, { viewport: { width: 800, height: 900 } }));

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

// HOI-MAN-01 mục 7: các cuộc đã lưu, khuôn như GET /api/v7/hoi/cuoc/xem trả (web/v7_hoi_cuoc.py clean_turn). Giờ tính theo ngày giờ
// Việt Nam của lúc chạy để mỗi cuộc rơi đúng nhóm: hôm nay, trưa hôm qua, trưa 4, 13 và 40 ngày trước. Dữ liệu giả.
const DAY = 86_400_000;
const savedTurn = (hoi, luc, extra = {}) => ({ hoi, luc, tra: 3000, ma: null, ket_qua: 'answered', tra_loi: ANSWER.tra_loi,
  ghi_chu: ['Nguồn: Sổ khách · dữ liệu lúc 15:00'], mo: '/so-khach-v7-live.html?customer=7', buoc: ['tim_khach', 'no_khach'], nghi: [],
  ghim: null, da_bao: false, ...extra });
function SAVED() {
  const now = Date.now();
  const midnight = Math.floor((now + 7 * 3600_000) / DAY) * DAY - 7 * 3600_000;   // 0 giờ hôm nay, giờ Việt Nam
  const today = Math.max(midnight + 4000, now - 60_000);   // câu đầu bên dưới lùi 3 giây, vẫn phải là hôm nay khi test chạy ngay sau 0 giờ
  const chat = (id, tieu_de, at, extra) => ({ id, tieu_de, sua: at + 3000, luot: [savedTurn(tieu_de, at, extra)] });
  return [
    chat('aaaaaaaaaaaaaaa1', 'KHACH BAY còn nợ bao nhiêu?', today - 3000, { ma: '00000000000000a1' }),
    chat('aaaaaaaaaaaaaaa2', 'Tháng này thu được bao nhiêu tiền?', midnight - DAY / 2),
    chat('aaaaaaaaaaaaaaa3', 'Ai nợ nhiều nhất?', midnight - 3.5 * DAY, { ma: '00000000000000a3', man: TABLE }),
    chat('aaaaaaaaaaaaaaa4', 'Bao nhiêu khách đang quá hạn?', midnight - 12.5 * DAY),
    chat('aaaaaaaaaaaaaaa5', 'Nợ trễ trên 3 tháng tổng bao nhiêu?', midnight - 39.5 * DAY),
  ];
}
const lsWidth = page => page.locator('#hdt-ls').evaluate(node => Math.round(node.getBoundingClientRect().width));

test('Trang Hỏi đáp: thanh các cuộc hỏi bên trái theo nhóm ngày; mở cuộc cũ thì câu hiện ngay, không tự mở màn, giờ kèm ngày, dòng nhắc số lúc hỏi; hỏi tiếp trong cuộc đó', () => withPage({ saved: SAVED(), answer: withScreen(TABLE) }, async (page, state) => {
  await ready(page);
  await page.waitForFunction(() => document.querySelectorAll('.hdt-ls-cuoc').length === 5);
  assert.deepEqual(await page.locator('.hdt-ls-nhom').allTextContents(), ['Hôm nay', 'Hôm qua', '7 ngày qua', '30 ngày qua', 'Cũ hơn']);
  assert.deepEqual(await page.locator('.hdt-ls-cuoc').allTextContents(), state.saved.map(chat => chat.tieu_de));
  assert.equal(await lsWidth(page), 248);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  assert.equal(await page.locator('.hdt-ls-cuoc[aria-current]').count(), 0);
  // Mở cuộc 4 ngày trước: câu đã có hiện ngay (không hiện dần), màn của nó không tự mở, giờ kèm ngày, không Báo sai câu quá một ngày.
  await page.locator('.hdt-ls-cuoc', { hasText: 'Ai nợ nhiều nhất?' }).click();
  await page.waitForSelector('.hdt-dap');
  assert.deepEqual(state.views, ['aaaaaaaaaaaaaaa3']);
  assert.equal(await page.locator('.hdt-dap.hien').count(), 0);
  assert.equal(await page.locator('#hdt-man').isHidden(), true);
  assert.equal(await page.locator('.hdt-the-man').count(), 1);
  assert.match(await page.locator('.hdt-cu').textContent(), /^Cuộc hỏi ngày \d\d\/\d\d\/\d{4}\. Số trong các câu trả lời là số lúc hỏi/);
  assert.match(await page.locator('.hdt-gio').textContent(), /^\d\d:\d\d · \d\d\/\d\d\/\d{4}$/);
  assert.equal(await page.locator('.hdt-bao').count(), 0);
  assert.equal(await page.locator('#hdt-ten').textContent(), 'Ai nợ nhiều nhất?');
  assert.equal(await page.locator('.hdt-ls-cuoc[aria-current="true"]').textContent(), 'Ai nợ nhiều nhất?');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-cau');
  // Hỏi tiếp: câu mang mã cuộc đó; câu trả lời mới có màn thì ngăn mở và thanh thu còn dải hẹp, đóng ngăn thì về như cũ.
  const reads = state.listReads;
  await page.fill('#hdt-cau', 'Còn khách nào nữa?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hdt-man:not([hidden])');
  assert.deepEqual(state.chats, ['aaaaaaaaaaaaaaa3']);
  assert.equal(await lsWidth(page), 52);
  assert.equal(await page.locator('.hdt-ls-ds').isHidden(), true);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  await until(() => state.listReads > reads);   // câu trả lời về thì đọc lại danh sách
  await page.click('#hdt-man-dong');
  assert.equal(await lsWidth(page), 248);
  // Cuộc hôm nay: câu trong ngày còn Báo sai được; không có dòng nhắc.
  await page.locator('.hdt-ls-cuoc', { hasText: 'KHACH BAY còn nợ bao nhiêu?' }).click();
  await page.waitForFunction(() => document.getElementById('hdt-ten').textContent === 'KHACH BAY còn nợ bao nhiêu?');
  assert.equal(await page.locator('.hdt-bao').count(), 1);
  assert.equal(await page.locator('.hdt-cu').count(), 0);
  assert.match(await page.locator('.hdt-gio').textContent(), /^\d\d:\d\d$/);
}, { reducedMotion: 'no-preference' }));

test('Trang Hỏi đáp: xóa cuộc hỏi lại tại dòng, Thôi giữ, xóa cuộc đang mở về màn chào; đang tra thì không mở cuộc khác; câu đầu cuộc mới lên đầu danh sách', () => withPage({ saved: SAVED(), release: false }, async (page, state) => {
  await ready(page);
  await page.waitForFunction(() => document.querySelectorAll('.hdt-ls-cuoc').length === 5);
  await page.locator('.hdt-ls-cuoc').first().click();
  await page.waitForSelector('.hdt-dap');
  const drop = page.locator('.hdt-ls-dong:has([aria-current="true"]) .hdt-ls-xoa');
  assert.equal(await drop.evaluate(node => getComputedStyle(node).opacity), '1');   // cuộc đang mở: thùng rác luôn hiện
  assert.deepEqual(await drop.boundingBox().then(box => [box.width, box.height]), [40, 40]);
  await drop.click();
  assert.equal(await page.locator('.hdt-ls-hoi').textContent(), 'Xóa cuộc này?');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Thôi');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.hdt-ls-hoi').count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.id), 'aaaaaaaaaaaaaaa1');
  await drop.click();
  await page.click('.hdt-ls-co');
  await page.waitForSelector('#hdt-home:not([hidden])');
  assert.deepEqual(state.deletes, ['aaaaaaaaaaaaaaa1']);
  await page.waitForFunction(() => document.querySelectorAll('.hdt-ls-cuoc').length === 4);
  // Câu đầu của cuộc mới hiện ngay đầu danh sách, đang mở; lúc đang tra các cuộc khác không mở được.
  await page.fill('#hdt-cau', 'Khách nào trả tiền hôm nay?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-cho');
  assert.equal(await page.locator('.hdt-ls-cuoc').first().textContent(), 'Khách nào trả tiền hôm nay?');
  assert.equal(await page.locator('.hdt-ls-cuoc').first().getAttribute('aria-current'), 'true');
  assert.equal(await page.locator('.hdt-ls-cuoc').nth(1).getAttribute('aria-disabled'), 'true');
  await page.locator('.hdt-ls-cuoc').nth(1).click({ force: true });   // aria-disabled: Playwright không tự bấm
  assert.deepEqual(state.views, ['aaaaaaaaaaaaaaa1']);
  assert.equal(await page.locator('.hdt-hoi').textContent(), 'Khách nào trả tiền hôm nay?');
  // Cuộc đã bị xóa ở tab khác: báo, đọc lại danh sách.
  state.release = true;
  await page.waitForSelector('.hdt-dap');
  state.saved = state.saved.filter(chat => chat.id !== 'aaaaaaaaaaaaaaa2');
  await page.locator('.hdt-ls-cuoc', { hasText: 'Tháng này thu được bao nhiêu tiền?' }).click();
  await page.waitForSelector('#hdt-ls-loi:not([hidden])');
  assert.match(await page.locator('#hdt-ls-loi').textContent(), /Không còn cuộc hỏi này/);
  await page.waitForFunction(() => ![...document.querySelectorAll('.hdt-ls-cuoc')].some(row => row.textContent.startsWith('Tháng này')));
}));

test('Trang Hỏi đáp: thanh cuộc hỏi thu gọn theo ý người dùng (nhớ khi mở lại trang); máy chủ báo chưa bật thì không có thanh; lỗi khác thì Thử lại', async () => {
  await withPage({ saved: SAVED() }, async page => {
    await ready(page);
    await page.waitForSelector('.hdt-ls-cuoc');
    assert.equal(await page.locator('#hdt-ls-thu').getAttribute('aria-label'), 'Thu gọn danh sách cuộc hỏi');
    await page.click('#hdt-ls-thu');
    assert.equal(await lsWidth(page), 52);
    assert.equal(await page.locator('#hdt-ls-thu').getAttribute('aria-label'), 'Hiện các cuộc hỏi');
    await page.reload();
    await ready(page);
    assert.equal(await lsWidth(page), 52);
    await page.click('#hdt-ls-thu');
    assert.equal(await lsWidth(page), 248);
  });
  await withPage({ saved: [], savedStatus: 403 }, async page => {
    await ready(page);
    await page.waitForSelector('#hdt-ls', { state: 'hidden' });
    const home = await page.locator('#hdt-home').boundingBox();
    assert.equal(home.x, 76);   // thanh không chiếm chỗ
  });
  await withPage({}, async page => {   // máy chủ chưa có lịch sử (503): báo, có Thử lại; trang vẫn hỏi được
    await ready(page);
    await page.waitForSelector('#hdt-ls-loi button');
    assert.match(await page.locator('#hdt-ls-loi').textContent(), /máy chủ/);
    assert.equal(await page.locator('#hdt-cau').isDisabled(), false);
  });
});

test('Trang Hỏi đáp: điện thoại thì danh sách cuộc hỏi là ngăn kéo, nút cạnh nút menu không đè chữ; Esc đóng, chọn cuộc thì đóng', () => withPage({ saved: SAVED() }, async page => {
  await ready(page);
  const menu = await page.locator('#nav-toggle').boundingBox();
  const open = await page.locator('#hdt-ls-mo').boundingBox();
  const title = await page.locator('#hdt-home h1').boundingBox();
  assert.ok(open.x >= menu.x + menu.width && open.width >= 40 && open.height >= 40, JSON.stringify({ menu, open }));
  assert.ok(title.y >= open.y + open.height, 'câu chào dưới nút');
  assert.equal(await page.locator('#hdt-ls').isVisible(), false);
  await page.click('#hdt-ls-mo');
  await page.waitForFunction(() => document.getElementById('hdt-ls').getBoundingClientRect().x === 0);
  assert.equal(await page.locator('#hdt-ls-mo').getAttribute('aria-expanded'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-ls-thu');   // nút Đóng của ngăn
  await page.keyboard.press('Escape');
  await page.waitForSelector('#hdt-ls', { state: 'hidden' });
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-ls-mo');
  await page.click('#hdt-ls-mo');
  await page.locator('.hdt-ls-cuoc').nth(1).click();
  await page.waitForSelector('.hdt-dap');
  await page.waitForSelector('#hdt-ls', { state: 'hidden' });
  assert.equal((await noOverflow(page)).x, 0);
  const head = await page.locator('#hdt-ten').boundingBox();
  assert.ok(head.x >= open.x + open.width, 'tên cuộc trên thanh đầu không nằm dưới nút');
}, { viewport: { width: 390, height: 700 } }));

test('Trang Hỏi đáp: đang tra vẫn gõ và Enter được, câu chờ hiện trên ô gõ, gõ thêm thì nối; tra xong tự gửi trong cùng cuộc; Sửa đưa về ô gõ; Thôi chờ thì câu chờ về ô gõ', () => withPage({ release: false }, async (page, state) => {
  await ready(page);
  const input = page.locator('#hdt-cau');
  await input.fill('Câu một');
  await input.press('Enter');
  await page.waitForSelector('.hdt-cho');
  assert.equal(await page.locator('#hdt-gui').isDisabled(), true);   // ô trống: không có gì để xếp
  await input.fill('Câu hai');
  assert.equal(await page.locator('#hdt-gui').isDisabled(), false);
  assert.equal(await page.locator('#hdt-gui').getAttribute('aria-label'), 'Gửi khi tra xong');
  await input.press('Enter');
  assert.equal(await page.locator('#hdt-xep').isVisible(), true);
  assert.equal(await page.locator('#hdt-xep-chu').textContent(), 'Câu hai');
  assert.equal(await page.inputValue('#hdt-cau'), '');
  await input.fill('Câu ba');
  await input.press('Enter');
  assert.equal(await page.locator('#hdt-xep-chu').textContent(), 'Câu hai\nCâu ba');
  // Dòng chờ một dòng, nằm trong ô gõ, không làm trang cuộn.
  const row = await page.locator('#hdt-xep').boundingBox();
  const form = await page.locator('#hdt-go').boundingBox();
  assert.ok(row.height <= 46 && row.y >= form.y && row.y + row.height <= form.y + form.height, JSON.stringify({ row, form }));
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  assert.equal(state.posts.length, 1);
  await page.click('#hdt-xep-sua');
  assert.equal(await page.inputValue('#hdt-cau'), 'Câu hai\nCâu ba');
  assert.equal(await page.locator('#hdt-xep').isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hdt-cau');
  await input.press('Enter');
  assert.equal(await page.locator('#hdt-xep-chu').textContent(), 'Câu hai\nCâu ba');
  state.release = true;
  await until(() => state.posts.length === 2);
  assert.equal(state.posts[1].cau_hoi, 'Câu hai\nCâu ba');
  assert.equal(state.chats[1], state.chats[0]);   // cùng cuộc hỏi: bot nhớ ngữ cảnh
  await page.waitForFunction(() => document.querySelectorAll('.hdt-dap').length === 2 && !document.querySelector('.hdt-cho'));
  assert.equal(await page.locator('#hdt-xep').isVisible(), false);
  assert.equal(await page.locator('#hdt-gui').getAttribute('aria-label'), 'Gửi câu hỏi');
  // Thôi chờ: câu chờ không gửi, về ô gõ trước chữ đang gõ dở.
  state.release = false;
  await input.fill('Câu bốn');
  await input.press('Enter');
  await page.waitForSelector('.hdt-cho');
  await input.fill('Câu năm');
  await input.press('Enter');
  // Dòng chờ hiện làm ô gõ cao lên: cột chat đang ở cuối thì vẫn ở cuối, dòng đang tra không bị ô gõ che.
  assert.ok(await page.locator('#hdt-cuon').evaluate(box => box.scrollHeight > box.clientHeight));
  await page.waitForFunction(() => { const box = document.getElementById('hdt-cuon'); return box.scrollHeight - box.scrollTop - box.clientHeight < 2; });
  await input.fill('dở');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.hdt-dap.thoi');
  assert.equal(await page.inputValue('#hdt-cau'), 'Câu năm\ndở');
  assert.equal(await page.locator('#hdt-xep').isVisible(), false);
  state.release = true;
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.deepEqual(state.posts.map(post => post.cau_hoi), ['Câu một', 'Câu hai\nCâu ba', 'Câu bốn']);
}));

test('Trang Hỏi đáp: ô tìm đầu thanh cuộc hỏi lọc theo tên không cần dấu, chữ không cần liền nhau; không khớp thì báo; Esc xóa; ↓ xuống dòng đầu, Enter mở; thu thanh thì ẩn; chưa có cuộc thì không có ô', async () => {
  await withPage({ saved: SAVED() }, async (page, state) => {
    await ready(page);
    await page.waitForFunction(() => document.querySelectorAll('.hdt-ls-cuoc').length === 5);
    assert.equal(await page.locator('#hdt-ls-tim').isVisible(), true);
    const names = () => page.locator('.hdt-ls-cuoc').allTextContents();
    await page.fill('#hdt-ls-tim', 'khach bay');
    assert.deepEqual(await names(), ['KHACH BAY còn nợ bao nhiêu?']);
    await page.fill('#hdt-ls-tim', 'tien thang');
    assert.deepEqual(await names(), ['Tháng này thu được bao nhiêu tiền?']);
    assert.deepEqual(await page.locator('.hdt-ls-nhom').allTextContents(), ['Hôm qua']);   // chỉ nhóm có dòng khớp
    await page.fill('#hdt-ls-tim', 'xyz');
    assert.deepEqual(await names(), []);
    assert.match(await page.locator('.hdt-ls-trong').textContent(), /Không có cuộc nào có chữ «xyz»/);
    await page.press('#hdt-ls-tim', 'Escape');
    assert.equal(await page.inputValue('#hdt-ls-tim'), '');
    assert.equal((await names()).length, 5);
    await page.fill('#hdt-ls-tim', 'QUÁ HAN');
    assert.deepEqual(await names(), ['Bao nhiêu khách đang quá hạn?']);
    await page.press('#hdt-ls-tim', 'ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.id), 'aaaaaaaaaaaaaaa4');
    await page.press('#hdt-ls-tim', 'Enter');
    await page.waitForSelector('.hdt-dap');
    assert.deepEqual(state.views, ['aaaaaaaaaaaaaaa4']);
    assert.equal(await page.locator('.hdt-ls-tim input').evaluate(node => Math.round(node.getBoundingClientRect().height)), 40);
    await page.click('#hdt-ls-thu');
    await page.waitForFunction(() => document.getElementById('hdt-ls').getBoundingClientRect().width < 60);
    assert.equal(await page.locator('#hdt-ls-tim').isVisible(), false);
  });
  await withPage({ saved: [] }, async page => {
    await ready(page);
    await page.waitForSelector('.hdt-ls-trong');
    assert.equal(await page.locator('#hdt-ls-tim').isVisible(), false);
  });
});

// HOI-MAN-01 mục 8 (người dùng chọn 7/12/2026): quản lý chọn mức model cho câu sau và thấy chi phí dưới câu trả lời.
const COST = { cau: 51_000_000, hom_nay: 1_231_000_000, tran: 10_000_000_000, model: 'claude-opus-5-5' };
test('Trang Hỏi đáp: quản lý chọn mức model (nhớ khi tải lại), câu gửi kèm mức; dòng chi phí nằm trong phần gập của câu trả lời, không cạnh các nút; người dùng không có ô chọn', async () => {
  await withPage({ answer: () => ({ ...ANSWER, chi_phi: COST }) }, async (page, state) => {
    await ready(page);
    const pick = page.locator('#hdt-muc');
    assert.deepEqual(await pick.locator('option').allTextContents(), ['Thường · Sonnet 5.5', 'Nhanh · Haiku 5.5', 'Kỹ · Opus 5.5']);
    assert.equal(await pick.inputValue(), '');
    assert.equal(await pick.evaluate(node => Math.round(node.getBoundingClientRect().height)), 40);
    await page.fill('#hdt-cau', 'Câu thường');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.hdt-dap');
    // Audit bot 18/12/2026 (BOT-06): chi phí không đứng cạnh các nút; mở dòng "Đã tra sổ" mới thấy.
    const detail = page.locator('button.hdt-da-tra');
    assert.match(await detail.textContent(), /^Đã tra sổ · \d+ giây$/);
    assert.equal(await page.locator('.hdt-chi-phi').isVisible(), false);
    assert.equal(await page.locator('.hdt-viec .hdt-chi-phi').count(), 0);
    await detail.click();
    assert.equal(await page.locator('.hdt-dap .hdt-buoc-ds .hdt-chi-phi').isVisible(), true);
    await pick.selectOption('ky');
    assert.match(await pick.getAttribute('title'), /Opus 5\.5/);
    await page.fill('#hdt-cau', 'Câu khó');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.hdt-buoc-ds .hdt-chi-phi').length === 2);
    assert.deepEqual(state.posts, [{ cau_hoi: 'Câu thường' }, { cau_hoi: 'Câu khó', model: 'ky' }]);
    assert.equal(await page.locator('.hdt-chi-phi').last().textContent(), 'Opus 5.5 · câu này 0,051 USD · hôm nay 1,23/10 USD');
    await page.reload();
    await ready(page);
    assert.equal(await page.locator('#hdt-muc').inputValue(), 'ky');
    assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  });
  await withPage({ role: 'user' }, async (page, state) => {
    await ready(page);
    await page.evaluate(() => localStorage.setItem('hoi-dap-muc', 'ky'));   // máy từng dùng bằng login quản lý
    assert.equal(await page.locator('#hdt-muc').count(), 0);
    await page.fill('#hdt-cau', 'Câu của người dùng');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.hdt-dap');
    assert.deepEqual(state.posts, [{ cau_hoi: 'Câu của người dùng' }]);
    assert.equal(await page.locator('.hdt-chi-phi').count(), 0);
  });
});

// HOI-MAN-01 mục 9: ảnh gửi kèm. PNG 1×1 thật (tạo sẵn, không phải ảnh người dùng); trang đổi ra JPEG trước khi gửi.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const pickFile = (page, file) => page.setInputFiles('#hdt-anh-tep', file);
const isJpeg = data => Buffer.from(data, 'base64').subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));

test('Trang Hỏi đáp: kẹp giấy chọn ảnh, dán ảnh vào ô gõ; ảnh nhỏ trên ô gõ, Bỏ ảnh; gửi ảnh không cần chữ, ảnh là JPEG; câu hỏi có ảnh nhỏ; tệp không phải ảnh thì báo', () => withPage({}, async (page, state) => {
  await ready(page);
  const clip = page.getByRole('button', { name: 'Gửi kèm ảnh' });
  assert.equal(await clip.evaluate(node => Math.round(node.getBoundingClientRect().height)), 40);
  assert.equal(await page.locator('.hdt-anh').isHidden(), true);
  await pickFile(page, { name: 'ghi-chu.txt', mimeType: 'text/plain', buffer: Buffer.from('chữ') });
  assert.equal(await page.locator('.hdt-anh-bao').textContent(), 'Chỉ gửi kèm được ảnh (PNG, JPG…).');
  assert.equal(await page.locator('#hdt-gui').isDisabled(), true);
  await pickFile(page, { name: 'chuyen-khoan.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForSelector('.hdt-anh-xem:not([hidden])');
  assert.match(await page.locator('.hdt-anh-co').textContent(), /^Ảnh · \d+ KB$/);
  assert.equal(await page.locator('.hdt-anh-bao').isHidden(), true);
  assert.equal(await page.locator('#hdt-gui').isDisabled(), false);   // chỉ ảnh, ô chữ trống vẫn gửi được
  await page.getByRole('button', { name: 'Bỏ ảnh' }).click();
  assert.equal(await page.locator('.hdt-anh').isHidden(), true);
  assert.equal(await page.locator('#hdt-gui').isDisabled(), true);
  // Dán ảnh (Ctrl+V ảnh chụp màn hình) vào ô gõ.
  await page.locator('#hdt-cau').evaluate((input, data) => {
    const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
    const files = new DataTransfer();
    files.items.add(new File([bytes], 'anh-chup.png', { type: 'image/png' }));
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: files, bubbles: true, cancelable: true }));
  }, PNG.toString('base64'));
  await page.waitForSelector('.hdt-anh-xem:not([hidden])');
  assert.equal(await page.inputValue('#hdt-cau'), '');
  await page.locator('#hdt-cau').press('Enter');
  await page.waitForSelector('.hdt-dap');
  assert.equal(state.posts.length, 1);
  const [{ anh, ...rest }] = state.posts;
  assert.deepEqual(rest, { cau_hoi: 'Xem ảnh này giúp mình.' });
  assert.deepEqual(Object.keys(anh), ['loai', 'du_lieu']);
  assert.equal(anh.loai, 'image/jpeg');
  assert.ok(isJpeg(anh.du_lieu));
  assert.equal(await page.locator('.hdt-anh').isHidden(), true);   // gửi rồi thì ô gõ bỏ ảnh
  assert.match(await page.locator('.hdt-hoi-anh').getAttribute('src'), /^blob:/);
  assert.equal(await page.locator('.hdt-hoi').textContent(), 'Xem ảnh này giúp mình.');
  // Ảnh không vào sessionStorage: chỉ cờ "có ảnh".
  assert.equal(await page.evaluate(() => sessionStorage.getItem('hoi-dap-v1').includes('du_lieu')), false);
  assert.equal(await page.evaluate(() => globalThis.HoiDapChung.buocTen('doc_anh')), 'Đọc ảnh gửi kèm');
  assert.equal(await page.evaluate(() => globalThis.HoiDapChung.buocTen('man_co_san')), 'Tra và dựng màn');
  // Câu sau không mang ảnh cũ; ↑ không gọi lại câu mặc định của ảnh.
  await page.fill('#hdt-cau', 'Câu chữ');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.hdt-dap').length === 2);
  assert.deepEqual(state.posts[1], { cau_hoi: 'Câu chữ' });
  await page.locator('#hdt-cau').press('ArrowUp');
  await page.locator('#hdt-cau').press('ArrowUp');
  assert.equal(await page.inputValue('#hdt-cau'), 'Câu chữ');
  // Tải lại trang: ảnh đã mất (không lưu), câu hỏi còn dòng ghi có ảnh.
  await page.reload();
  await ready(page);
  assert.equal(await page.locator('.hdt-hoi-anh').count(), 0);
  assert.equal(await page.locator('.hdt-hoi-kem').textContent(), 'Kèm một ảnh (ảnh không lưu lại)');
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
}));

test('Trang Hỏi đáp: đang tra thì không gửi ảnh, báo chờ; câu lỗi có ảnh thì Hỏi lại gửi lại đúng ảnh; người dùng thường cũng gửi được ảnh', () => withPage({ release: false, role: 'user' }, async (page, state) => {
  await ready(page);
  await page.fill('#hdt-cau', 'Câu đang tra');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-cho');
  await pickFile(page, { name: 'bien-lai.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForSelector('.hdt-anh-xem:not([hidden])');
  assert.equal(await page.locator('#hdt-gui').isDisabled(), true);
  await page.fill('#hdt-cau', 'Ảnh này của ai?');
  await page.locator('#hdt-cau').press('Enter');
  assert.equal(await page.locator('.hdt-anh-bao').textContent(), 'Chờ câu đang tra xong rồi gửi ảnh.');
  assert.equal(await page.inputValue('#hdt-cau'), 'Ảnh này của ai?');   // chữ giữ lại, không thành câu chờ
  assert.equal(await page.locator('#hdt-xep').isHidden(), true);
  assert.equal(state.posts.length, 1);
  state.answer = () => ({ xong: true, ket_qua: 'error', tra_loi: 'Bot chưa đọc được ảnh gửi kèm.' });
  state.release = true;
  await page.waitForSelector('.hdt-dap');
  await page.locator('#hdt-cau').press('Enter');
  await until(() => state.posts.length === 2);
  assert.ok(isJpeg(state.posts[1].anh.du_lieu));
  await page.waitForFunction(() => document.querySelectorAll('.hdt-dap').length === 2);
  state.answer = () => ANSWER;
  await page.getByRole('button', { name: 'Hỏi lại' }).click();
  await until(() => state.posts.length === 3);
  assert.deepEqual(state.posts[2], state.posts[1]);   // cùng câu, cùng ảnh
  await page.waitForFunction(() => !document.querySelector('.hdt-cho'));
  assert.equal(await page.locator('.hdt-hoi-anh').count(), 1);
}));

test('Trang Hỏi đáp: phiếu thu nháp (HOI-LAM-01 mục 1) thành thẻ Chưa ghi dưới câu trả lời; phiếu sai khuôn bỏ; Mở sổ để ghi để nháp rồi mở Sổ khách', () => withPage({
  answer: () => ({ ...ANSWER, tra_loi: 'Đã soạn hai phiếu thu nháp, chưa ghi. Bấm Mở sổ để ghi, kiểm lại rồi tự bấm Ghi.', viec: [
    { loai: 'phieu_thu', khach_id: 7, ten: 'KHACH BAY', so_tien_vnd: '5000000', ngay: null, tham_chieu: '' },
    { loai: 'phieu_thu', khach_id: 9, ten: 'KHACH TAM', so_tien_vnd: '12500000', ngay: '2026-11-20', tham_chieu: 'CK THU · FT0001 (ảnh Hỏi đáp)' },
    { loai: 'phieu_thu', khach_id: 8, ten: 'KHACH SAI', so_tien_vnd: '0', ngay: null, tham_chieu: '' },
    { loai: 'phieu_chi', khach_id: 10, ten: 'KHACH CHI', so_tien_vnd: '1000', ngay: null, tham_chieu: '' }] }),
}, async (page) => {
  await ready(page);
  await page.fill('#hdt-cau', 'ghi phiếu thu cho KHACH BAY và KHACH TAM');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-dap .hdp');
  const cards = page.locator('.hdt-dap .hdp');
  assert.equal(await cards.count(), 2);
  const rows = card => cards.nth(card).locator('dd').allInnerTexts();
  assert.deepEqual(await rows(0), ['KHACH BAY', '5.000.000 đ', 'Chưa có, gõ ở Sổ khách']);
  assert.deepEqual(await rows(1), ['KHACH TAM', '12.500.000 đ', '20/11/2026', 'CK THU · FT0001 (ảnh Hỏi đáp)']);
  assert.equal(await cards.first().locator('.hdp-chua').innerText(), 'Chưa ghi');
  assert.match(await cards.first().innerText(), /Bot chưa ghi gì/);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });
  await page.route('**/so-khach-v7-live.html*', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>so</title><p>sổ</p>' }));
  await cards.nth(1).getByRole('button', { name: 'Mở sổ để ghi' }).click();
  await page.waitForURL(url => url.pathname === '/so-khach-v7-live.html');
  const target = new URL(page.url());
  assert.deepEqual([target.searchParams.get('customer'), target.searchParams.get('ghi-phieu')], ['9', '1']);
  const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem('webdebit:phieu-nhap')));
  assert.deepEqual({ ...draft, at: typeof draft.at },
    { customerId: 9, date: '2026-11-20', amount: '12500000', reference: 'CK THU · FT0001 (ảnh Hỏi đáp)', at: 'number', nguon: 'hoi-dap' });
}));

test('Trang Hỏi đáp: nút mở đúng chỗ (HOI-LAM-01 mục 4) có nhãn, nút trùng link Mở trang đứng thay Mở trang, nhãn dài cắt …, không tràn; câu chưa chắc không có nút', () => withPage({
  answer: () => ({ ...ANSWER, tra_loi: 'KHACH BAY có 2 chuyến chưa có giá, bấm nút bên dưới để mở đúng tháng.', mo_them: [
    { nhan: 'Sổ KHACH BAY · tháng 11/2026 · 2 chuyến', link: '/so-khach-v7-live.html?customer=7&month=2026-11&chuyen=11%2C12' },
    { nhan: `Sổ ${'CONG TY TNHH THUONG MAI DICH VU VAN TAI '.repeat(2).trim()} · tháng 10/2026 · cont DEMU1234567`,
      link: '/so-khach-v7-live.html?customer=9&month=2026-10&cont=DEMU1234567' },
    { nhan: 'Sổ KHACH BAY', link: '/so-khach-v7-live.html?customer=7' }] }),
}, async (page, state) => {
  await ready(page);
  await page.fill('#hdt-cau', 'KHACH BAY còn chuyến nào chưa có giá?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-dap .hdt-mo-cho');
  const buttons = page.locator('.hdt-dap .hdt-mo-cho');
  // Audit bot 18/12/2026 (BOT-17): nút mang tên sổ thay nút "Mở trang" chung khi cùng link; không nút nào lặp link.
  assert.equal(await buttons.count(), 3);
  assert.equal(await page.locator('.hdt-dap .hdt-viec a:not(.hdt-mo-cho)').count(), 0, 'không còn nút Mở trang chung trùng link với nút có nhãn');
  assert.deepEqual(await buttons.evaluateAll(nodes => nodes.map(node => node.getAttribute('href'))),
    ['/so-khach-v7-live.html?customer=7&month=2026-11&chuyen=11%2C12', '/so-khach-v7-live.html?customer=9&month=2026-10&cont=DEMU1234567',
      '/so-khach-v7-live.html?customer=7']);
  assert.equal(await buttons.nth(2).textContent(), 'Sổ KHACH BAY');
  const fits = await buttons.evaluateAll(nodes => nodes.map(node => {
    const row = node.parentElement.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    return box.left >= row.left - 1 && box.right <= row.right + 1;
  }));
  assert.deepEqual(fits, [true, true, true]);
  assert.match(await buttons.nth(1).getAttribute('title'), /cont DEMU1234567$/);
  assert.deepEqual(await noOverflow(page), { x: 0, y: 0 });

  state.answer = () => ({ xong: true, ket_qua: 'not_sure', tra_loi: 'Chưa chắc.', ghi_chu: [], mo: null,
    mo_them: [{ nhan: 'Sổ KHACH BAY', link: '/so-khach-v7-live.html?customer=7&month=2026-11' }] });
  await page.fill('#hdt-cau', 'câu khác');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.hdt-dap:not(.hdt-cho)').length === 2);
  assert.equal(await page.locator('.hdt-dap').last().locator('.hdt-mo-cho').count(), 0);
}));

test('Trang Hỏi đáp: câu lỗi hay chưa chắc thì không có thẻ phiếu nháp', () => withPage({
  answer: () => ({ xong: true, ket_qua: 'not_sure', tra_loi: 'Chưa chắc.', ghi_chu: [], mo: null,
    viec: [{ loai: 'phieu_thu', khach_id: 7, ten: 'KHACH BAY', so_tien_vnd: '5000000', ngay: null, tham_chieu: '' }] }),
}, async (page) => {
  await ready(page);
  await page.fill('#hdt-cau', 'ghi phiếu thu 5 triệu cho KHACH BAY');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hdt-dap');
  assert.equal(await page.locator('.hdp').count(), 0);
}));
