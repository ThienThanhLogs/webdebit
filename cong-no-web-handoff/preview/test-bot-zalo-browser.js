const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// Trang Bot Zalo (ZALO-BOT-01, specs/bot-zalo-trang.md): tình trạng, danh sách cuộc, xem tin, nhắn qua bot. Dữ liệu giả; máy chủ giả
// giữ hộp thư như bộ não (tin gửi từ web thêm vào cuộc, lỗi theo mã của API thật).
const NOW = '2026-12-11T11:00:00+07:00';
const at = (hm, day = '2026-12-11') => Date.parse(`${day}T${hm}:00+07:00`);
const PRIVATE = 'a1a1a1a1a1a1a1a1', GROUP = 'b2b2b2b2b2b2b2b2', EMPTY = 'c3c3c3c3c3c3c3c3';

function fresh() {
  return {
    tinh_trang: { kenh: { trang_thai: 'online', ma: null, ban: '0.3.0', tu_luc: at('08:00'), tin_cuoi: at('10:58') }, bat: true,
      hom_nay: { tin_toi: 12, tra_loi: 10, khong_chac: 1, loi: 0, tien_nano_usd: 420000000, tran_nano_usd: 10000000000 } },
    chats: {
      [GROUP]: { id: GROUP, loai: 'nhom', ten: 'Nhóm thử nghiệm', tin: [
        { luc: at('16:20', '2026-12-10'), chieu: 'vao', tu: 'nguoi', ten: 'Lan', loai: 'text', chu: 'Khách A còn nợ bao nhiêu?' },
        { luc: at('16:20', '2026-12-10'), chieu: 'ra', tu: 'bot', ten: null, loai: 'text', chu: 'Khách A còn nợ 12 chuyến chưa thu.' },
        { luc: at('10:47'), chieu: 'vao', tu: 'nguoi', ten: 'Minh', loai: 'image', chu: null },
      ] },
      [PRIVATE]: { id: PRIVATE, loai: 'rieng', ten: 'Chủ', tin: [
        { luc: at('09:30'), chieu: 'vao', tu: 'nguoi', ten: 'Chủ', loai: 'text', chu: 'chào' },
      ] },
      [EMPTY]: { id: EMPTY, loai: 'nhom', ten: 'Nhóm …7777', tin: [] },
    },
  };
}

function makeServer(state) {
  return http.createServer((request, response) => {
    const url = new URL(request.url, 'http://x'), route = url.pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    const data = state.data;
    if (route === '/api/v7/bot-zalo') {
      state.reads += 1;
      if (state.down) return out({ error: 'BOT_ZALO_TAT', message: 'Bot Zalo chưa chạy hoặc không trả lời. Bạn thử lại sau ít phút.' }, 503);
      const cuoc = Object.values(data.chats).map(chat => ({ id: chat.id, loai: chat.loai, ten: chat.ten, tin_cuoi: chat.tin.at(-1)?.luc ?? null }))
        .sort((a, b) => (b.tin_cuoi ?? 0) - (a.tin_cuoi ?? 0));
      return out({ tinh_trang: data.tinh_trang, cuoc });
    }
    if (route === '/api/v7/bot-zalo/cuoc') {
      const chat = data.chats[url.searchParams.get('id')];
      return chat ? out({ cuoc: chat }) : out({ error: 'CUOC_KHONG_CO', message: 'Cuộc này không còn trong danh sách của bot.' }, 404);
    }
    if (route === '/api/v7/bot-zalo/gui' && request.method === 'POST') {
      let raw = '';
      request.on('data', chunk => { raw += chunk; });
      request.on('end', () => {
        const body = JSON.parse(raw);
        state.posts.push(body);
        if (state.sendFails) return out({ error: 'QUA_NHIP', message: 'Cuộc này vừa nhận 6 tin trong một phút. Đợi một phút rồi gửi lại.' }, 429);
        const chat = data.chats[body.id];
        chat.tin.push({ luc: at('11:00'), chieu: 'ra', tu: 'web', ten: 'boss', loai: 'text', chu: body.chu });
        return out({ da_gui: true, cuoc: chat });
      });
      return undefined;
    }
    if (route === '/api/v7/customers') return out({ customers: [] });
    if (route === '/api/v7/todo-badge') return out({ inbox: { state: 'ready', books: [] }, dashboard: { todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] } }, debt: { customers: [] } });
    if (route.startsWith('/api/')) return out({}, 404);
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    return send(200, type, fs.readFileSync(file));
  });
}

async function withPage(options, fn, viewport = { width: 1265, height: 560 }) {
  const state = { posts: [], reads: 0, ...options, data: fresh() };
  if (options.edit) options.edit(state.data);
  const server = makeServer(state);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport })).newPage();
    await page.clock.setFixedTime(new Date(NOW));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/bot-zalo.html${options.hash ?? ''}`);
    await fn(page, state);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
}
const names = page => page.locator('#chats .bz-conv .nm').allInnerTexts();
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('Bot Zalo: dải tình trạng, cuộc mới có tin lên đầu, thẻ Quản trị sáng, vừa khung 1265×560', () => withPage({}, async page => {
  await page.locator('#chats .bz-conv').first().waitFor();
  assert.equal(await page.locator('nav.admin-tabs a.active').innerText(), 'Bot Zalo');
  assert.match(await page.locator('#status').innerText(), /Kênh Zalo đang chạy[\s\S]*bản 0\.3\.0[\s\S]*Tự trả lời\s*Bật[\s\S]*12 tin tới · 10 câu trả lời · 1 không chắc · 0 lỗi[\s\S]*0,42 \/ 10,00 USD/);
  assert.deepEqual(await names(page), ['Nhóm thử nghiệm', 'Chủ', 'Nhóm …7777']);
  assert.match(await page.locator('#chats .bz-conv').nth(0).innerText(), /10:47[\s\S]*Nhóm/);
  assert.match(await page.locator('#chats .bz-conv').nth(2).innerText(), /chưa có tin/);
  assert.equal(await page.locator('#composer').isVisible(), false);
  assert.ok(await noSideScroll(page));
  const chat = await page.locator('#chat').boundingBox();
  assert.ok(chat.y + chat.height <= 560, `khung chat tràn màn: ${JSON.stringify(chat)}`);
}));

test('Bot Zalo: mở nhóm thấy tin theo ngày, người nhắn, câu bot, ảnh; gửi thì tin hiện, ô trống, chữ gõ dở giữ riêng từng cuộc', () => withPage({}, async (page, state) => {
  await page.locator('#chats .bz-conv', { hasText: 'Nhóm thử nghiệm' }).click();
  await page.locator('#messages .bz-msg').first().waitFor();
  assert.equal(await page.locator('#title').innerText(), 'Nhóm thử nghiệm');
  assert.match(await page.locator('#subtitle').innerText(), /cả nhóm thấy/);
  assert.deepEqual(await page.locator('#messages .day').allInnerTexts(), ['Hôm qua', 'Hôm nay']);
  const bubbles = page.locator('#messages .bz-msg');
  assert.match(await bubbles.nth(0).innerText(), /Lan\s*16:20\s*Khách A còn nợ bao nhiêu\?/);
  assert.match(await bubbles.nth(1).innerText(), /Bot trả lời/);
  assert.equal(await bubbles.nth(1).evaluate(node => node.classList.contains('own')), true);
  assert.match(await bubbles.nth(2).innerText(), /Minh[\s\S]*\[ảnh\]/);
  assert.match(page.url(), new RegExp(`#${GROUP}$`));
  // Chữ gõ dở ở nhóm không theo sang chat riêng.
  await page.locator('#text').fill('Họp lúc 3 giờ');
  await page.locator('#chats .bz-conv', { hasText: 'Chủ' }).click();
  await page.locator('#title', { hasText: 'Chủ' }).waitFor();
  assert.equal(await page.locator('#text').inputValue(), '');
  await page.locator('#chats .bz-conv', { hasText: 'Nhóm thử nghiệm' }).click();
  await page.locator('#title', { hasText: 'Nhóm thử nghiệm' }).waitFor();
  assert.equal(await page.locator('#text').inputValue(), 'Họp lúc 3 giờ');
  await page.locator('#text').press('Control+Enter');
  await page.locator('#messages .bz-msg.web').waitFor();
  assert.deepEqual(state.posts, [{ id: GROUP, chu: 'Họp lúc 3 giờ' }]);
  assert.match(await page.locator('#messages .bz-msg.web').innerText(), /boss gửi từ web\s*11:00\s*Họp lúc 3 giờ/);
  assert.equal(await page.locator('#text').inputValue(), '');
  await page.locator('#chats .bz-conv', { hasText: 'Nhóm thử nghiệm' }).locator('.last', { hasText: '11:00' }).waitFor();   // đọc lại ngay
  assert.equal(await page.locator('#send').isEnabled(), true);
  const box = await page.locator('#messages').evaluate(node => node.scrollHeight - node.scrollTop - node.clientHeight);
  assert.ok(box < 2, 'gửi xong cuộn tới tin mới');
}));

test('Bot Zalo: gửi lỗi giữ chữ và báo lý do; chữ trống không gửi', () => withPage({ sendFails: true, hash: `#${PRIVATE}` }, async (page, state) => {
  await page.locator('#messages .bz-msg').first().waitFor();
  assert.equal(await page.locator('#chats .bz-conv[aria-current="true"] .nm').innerText(), 'Chủ');
  await page.locator('#send').click();
  assert.equal(await page.locator('#send-error').innerText(), 'Gõ chữ trước khi gửi.');
  assert.equal(state.posts.length, 0);
  await page.locator('#text').fill('chào anh');
  await page.locator('#send').click();
  await page.locator('#send-error', { hasText: '6 tin trong một phút' }).waitFor();
  assert.equal(await page.locator('#text').inputValue(), 'chào anh');
  assert.equal(await page.locator('#messages .bz-msg.web').count(), 0);
}));

test('Bot Zalo: kênh không chạy thì vẫn xem tin nhưng nút Gửi khóa, dải tình trạng báo đỏ', () => withPage({
  hash: `#${PRIVATE}`, edit: data => { data.tinh_trang.kenh = { trang_thai: 'login_required', ma: 'no_credentials', ban: null, tu_luc: at('10:00'), tin_cuoi: null }; },
}, async page => {
  await page.locator('#messages .bz-msg').first().waitFor();
  assert.match(await page.locator('#st-kenh').innerText(), /cần quét QR lại/);
  assert.equal(await page.locator('#st-kenh').evaluate(node => node.classList.contains('bad')), true);
  assert.equal(await page.locator('#send').isDisabled(), true);
  assert.match(await page.locator('#send-note').innerText(), /đang không chạy/);
}));

test('Bot Zalo: bộ não không chạy thì báo lỗi, không có danh sách; đọc lại được khi bot chạy lại', () => withPage({ down: true }, async (page, state) => {
  await page.locator('#error').waitFor();
  assert.match(await page.locator('#error').innerText(), /Bot Zalo chưa chạy/);
  assert.equal(await page.locator('#chat').isVisible(), false);
  assert.equal(await page.locator('#status').isVisible(), false);
  state.down = false;
  await page.locator('#refresh').click();
  await page.locator('#chats .bz-conv').first().waitFor();
  assert.equal(await page.locator('#error').isVisible(), false);
}));

test('Bot Zalo: màn điện thoại xem danh sách rồi cuộc, nút ← về danh sách, không cuộn ngang', () => withPage({}, async page => {
  // Phông DejaVu của Ubuntu (CI) rộng hơn Segoe UI: giãn chữ để máy Windows cũng thấy chữ tràn như CI.
  await page.addStyleTag({ content: 'body { letter-spacing: .8px }' });
  await page.locator('#chats .bz-conv').first().waitFor();
  assert.ok(await noSideScroll(page), 'danh sách tràn ngang');
  assert.equal(await page.locator('.bz-detail').isVisible(), false);
  await page.locator('#chats .bz-conv', { hasText: 'Chủ' }).click();
  await page.locator('#messages .bz-msg').first().waitFor();
  assert.equal(await page.locator('.bz-list').isVisible(), false);
  assert.ok(await noSideScroll(page));
  await page.locator('#back-list').click();
  assert.equal(await page.locator('.bz-list').isVisible(), true);
}, { width: 390, height: 760 }));
