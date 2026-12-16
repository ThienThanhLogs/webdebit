const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// Trang Bot Zalo (ZALO-BOT-01, specs/bot-zalo-trang.md): tình trạng, danh sách cuộc, xem tin, nhắn qua bot. Dữ liệu giả; máy chủ giả
// giữ hộp thư như bộ não (tin gửi từ web thêm vào cuộc, lỗi theo mã của API thật).
const NOW = '2026-12-11T11:00:00+07:00';
const at = (hm, day = '2026-12-11') => Date.parse(`${day}T${hm}:00+07:00`);
const PRIVATE = 'a1a1a1a1a1a1a1a1', GROUP = 'b2b2b2b2b2b2b2b2', EMPTY = 'c3c3c3c3c3c3c3c3', KHO = 'd4d4d4d4d4d4d4d4';
// Ảnh bộ não đã lưu (mã 64 hex): PHOTO còn, GONE đã xóa (máy chủ 404), FAILED lúc tải đã lỗi. PNG 1×1 tự tạo.
const PHOTO = 'a'.repeat(64), GONE = 'b'.repeat(64), FAILED = 'c'.repeat(64);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');

function fresh() {
  return {
    tinh_trang: { kenh: { trang_thai: 'online', ma: null, ban: '0.4.0', tu_luc: at('08:00'), tin_cuoi: at('10:58') }, bat: true,
      hom_nay: { tin_toi: 12, tra_loi: 10, khong_chac: 1, loi: 0, tien_nano_usd: 420000000, tran_nano_usd: 10000000000 } },
    chats: {
      [GROUP]: { id: GROUP, loai: 'nhom', ten: 'Nhóm thử nghiệm', tin: [
        { luc: at('16:20', '2026-12-10'), chieu: 'vao', tu: 'nguoi', ten: 'Lan', loai: 'text', chu: 'Khách A còn nợ bao nhiêu?' },
        { luc: at('16:20', '2026-12-10'), chieu: 'ra', tu: 'bot', ten: null, loai: 'text', chu: 'Khách A còn nợ 12 chuyến chưa thu.' },
        { luc: at('10:47'), chieu: 'vao', tu: 'nguoi', ten: 'Minh', loai: 'image', chu: null },
      ] },
      [PRIVATE]: { id: PRIVATE, loai: 'rieng', ten: 'Chủ', tin: [
        { luc: at('09:30'), chieu: 'vao', tu: 'nguoi', ten: 'Chủ', loai: 'text', chu: 'chào' },
        { luc: at('09:31'), chieu: 'vao', tu: 'nguoi', ten: 'Chủ', loai: 'image', chu: 'phiếu này của ai', anh: { ma: PHOTO, tt: 'co' } },
        { luc: at('09:32'), chieu: 'vao', tu: 'nguoi', ten: 'Chủ', loai: 'image', chu: null, anh: { ma: GONE, tt: 'co' } },
        { luc: at('09:33'), chieu: 'vao', tu: 'nguoi', ten: 'Chủ', loai: 'image', chu: null, anh: { ma: FAILED, tt: 'loi' } },
        { luc: at('09:34'), chieu: 'vao', tu: 'nguoi', ten: 'Chủ', loai: 'image', chu: null, anh: { ma: GONE, tt: 'het' } },
      ] },
      [EMPTY]: { id: EMPTY, loai: 'nhom', ten: 'Nhóm …7777', tin: [] },
    },
    groups: [
      { id: GROUP, ten: 'Nhóm thử nghiệm', co_ten: true, thanh_vien: 4, bat: true, co_dinh: false, roi_nhom: false, bat_boi: 'quanly', bat_luc: at('16:00', '2026-12-10') },
      { id: EMPTY, ten: 'Nhóm …7777', co_ten: false, thanh_vien: null, bat: true, co_dinh: true, roi_nhom: false, bat_boi: null, bat_luc: null },
      { id: KHO, ten: 'Đội xe nội bộ', co_ten: true, thanh_vien: 12, bat: false, co_dinh: false, roi_nhom: false, bat_boi: null, bat_luc: null },
      { id: 'e5e5e5e5e5e5e5e5', ten: 'Kế toán', co_ten: true, thanh_vien: 3, bat: false, co_dinh: false, roi_nhom: false, bat_boi: null, bat_luc: null },
    ],
    history: [{ luc: at('16:00', '2026-12-10'), ai: 'quanly', id: GROUP, ten: 'Nhóm thử nghiệm', bat: true }],
    bad: [
      { id: '1'.repeat(16), luc: at('10:20'), cong: 'wechat', loai: 'rieng', ai: 'Chủ', hoi: 'chi tiết 12 khách', dap: 'Khách A – 5 chuyến\nCòn 11 khách chưa kể.',
        ly_do: ['che', 'chiu'], sau: 'sao không gửi đủ', xong: null },
      { id: '2'.repeat(16), luc: at('09:00', '2026-12-10'), cong: 'web', loai: 'web', ai: 'boss', hoi: '<b>so</b> khách A với khách B', dap: '', ly_do: ['loi'], sau: null, xong: null },
      { id: '3'.repeat(16), luc: at('08:00', '2026-12-09'), cong: 'zalo', loai: 'nhom', ai: 'Lan', hoi: 'cụ thể', dap: 'Có 9 khách.', ly_do: ['hoi_lai'], sau: 'cụ thể 9 khách',
        xong: { luc: at('08:30'), ghi_chu: '#12' } },
    ],
  };
}
const groupView = data => ({ nhom: [...data.groups].sort((a, b) => (b.bat - a.bat) || a.ten.localeCompare(b.ten, 'vi')), lay_luc: at('10:58'), lich_su: data.history });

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
    if (route === '/api/v7/bot-zalo/anh') {
      state.photoReads.push(url.search);
      if (url.searchParams.get('ma') === PHOTO) return send(200, 'image/png', PNG);
      return out({ error: 'ANH_HET', message: 'Ảnh này không còn trên máy chủ: đã quá 90 ngày hoặc chưa tải được.' }, 404);
    }
    if (route === '/api/v7/bot-zalo/nhom' && request.method === 'GET') { state.groupReads += 1; return out(groupView(data)); }
    if (route === '/api/v7/bot-zalo/nhom' && request.method === 'POST') {
      let raw = '';
      request.on('data', chunk => { raw += chunk; });
      request.on('end', () => {
        const body = JSON.parse(raw), row = data.groups.find(item => item.id === body.id);
        state.groupPosts.push(body);
        if (state.groupFails) return out({ error: 'TEN_NHOM_SAI', message: 'Tên gõ vào chưa đúng tên nhóm. Gõ lại đúng từng chữ, kể cả dấu và chữ hoa.' }, 409);
        Object.assign(row, { bat: body.bat, bat_boi: body.bat ? 'boss' : null, bat_luc: body.bat ? at('11:00') : null });
        data.history.unshift({ luc: at('11:00'), ai: 'boss', id: row.id, ten: row.ten, bat: body.bat });
        if (body.bat) data.chats[row.id] = { id: row.id, loai: 'nhom', ten: row.ten, tin: [] };
        else delete data.chats[row.id];
        return out(groupView(data));
      });
      return undefined;
    }
    if (route === '/api/v7/bot-zalo/cau-hong') {
      if (state.badFails) return out({ error: 'CAU_HONG_DOC_LOI', message: 'Chưa đọc được nhật ký của bot. Bạn thử lại sau ít phút.' }, 500);
      return out({ cau: data.bad, so_chua: data.bad.filter(row => !row.xong).length + (state.badHidden ?? 0), tu: at('11:00', '2026-11-27') });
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
  const state = { posts: [], reads: 0, groupPosts: [], groupReads: 0, photoReads: [], ...options, data: fresh() };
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
  assert.match(await page.locator('#status').innerText(), /Kênh Zalo đang chạy[\s\S]*bản 0\.4\.0[\s\S]*Tự trả lời\s*Bật[\s\S]*12 tin tới · 10 câu trả lời · 1 không chắc · 0 lỗi[\s\S]*0,42 \/ 10,00 USD/);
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

test('Bot Zalo: ảnh trong tin hiện ảnh nhỏ, bấm xem lớn, Esc hay bấm ngoài thì đóng; ảnh hết hạn, tải lỗi hiện chữ', () => withPage({ hash: `#${PRIVATE}` }, async (page, state) => {
  const pic = page.locator('#messages .bz-pic img');
  await pic.waitFor();
  assert.ok(await pic.evaluate(img => img.complete && img.naturalWidth > 0), 'ảnh nhỏ chưa hiện');
  assert.match(await pic.getAttribute('src'), /^blob:/);
  assert.ok(state.photoReads.includes(`?id=${PRIVATE}&ma=${PHOTO}`));
  const bubbles = page.locator('#messages .bz-msg');
  assert.match(await bubbles.nth(1).innerText(), /phiếu này của ai/);
  await bubbles.nth(2).locator('.body.other', { hasText: '[ảnh đã quá hạn]' }).waitFor();   // máy chủ không còn file: 404
  assert.match(await bubbles.nth(3).innerText(), /\[ảnh không tải được\]/);
  assert.match(await bubbles.nth(4).innerText(), /\[ảnh đã quá hạn\]/);
  assert.equal(state.photoReads.filter(query => query.includes(FAILED)).length, 0);   // tải lỗi, hết hạn: không hỏi máy chủ
  const box = await page.locator('#messages .bz-pic').boundingBox();
  assert.ok(box.width <= 202 && box.height <= 202, `ảnh nhỏ quá cỡ: ${JSON.stringify(box)}`);
  await page.locator('#messages .bz-pic').click();
  await page.locator('#pic-viewer[open] img').waitFor();
  assert.match(await page.locator('#pic-viewer img').getAttribute('src'), /^blob:/);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#pic-viewer').evaluate(node => node.open), false);
  await page.locator('#messages .bz-pic').click();
  await page.locator('#pic-viewer[open]').waitFor();
  await page.mouse.click(5, 5);   // bấm ra ngoài ảnh
  assert.equal(await page.locator('#pic-viewer').evaluate(node => node.open), false);
  const reads = state.photoReads.length;
  await page.locator('#refresh').click();   // đọc lại cuộc: ảnh đã có thì không tải lại
  await page.waitForTimeout(200);
  assert.equal(state.photoReads.length, reads);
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

test('Bot Zalo: kênh vẫn nối mà đứng tin thì dải tình trạng tô vàng và nói rõ, vẫn nhắn được', () => withPage({
  hash: `#${PRIVATE}`, edit: data => { data.tinh_trang.kenh = { trang_thai: 'online', ma: 'no_messages', ban: '0.6.0', tu_luc: at('10:00'), tin_cuoi: at('10:00') }; },
}, async page => {
  await page.locator('#messages .bz-msg').first().waitFor();
  assert.match(await page.locator('#st-kenh').innerText(), /vẫn nối mà không có tin mới/);
  assert.equal(await page.locator('#st-kenh').evaluate(node => node.classList.contains('warn')), true);
  assert.equal(await page.locator('#send').isDisabled(), false);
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

const groupNames = page => page.locator('#groups .bz-conv .nm').allInnerTexts();

test('Nhóm Zalo: tab liệt kê nhóm, bot bật lên đầu, tìm không dấu; bật phải gõ đúng tên, xong thì ghi lịch sử và có trong Trò chuyện', () => withPage({}, async (page, state) => {
  await page.locator('#chats .bz-conv').first().waitFor();
  assert.equal(state.groupReads, 0);   // chưa mở tab thì không hỏi danh sách nhóm
  await page.locator('#tab-nhom').click();
  await page.locator('#groups .bz-conv').first().waitFor();
  assert.equal(await page.locator('#tab-nhom').getAttribute('aria-selected'), 'true');
  assert.equal(await page.locator('#chats').isVisible(), false);
  assert.deepEqual(await groupNames(page), ['Nhóm …7777', 'Nhóm thử nghiệm', 'Đội xe nội bộ', 'Kế toán']);   // thứ tự máy chủ trả
  assert.match(await page.locator('#groups .bz-conv').nth(1).innerText(), /Bot bật[\s\S]*4 thành viên/);
  assert.match(await page.locator('#g-note').innerText(), /Bot đang trả lời 2 nhóm\. Danh sách lấy từ Zalo lúc 10:58\./);
  assert.match(await page.locator('#g-body').innerText(), /Lịch sử bật\/tắt[\s\S]*quanly bật bot cho Nhóm thử nghiệm/);
  await page.locator('#g-filter').fill('doi xe');
  assert.deepEqual(await groupNames(page), ['Đội xe nội bộ']);
  await page.locator('#groups .bz-conv').first().click();
  assert.match(await page.locator('#g-body').innerText(), /Bot không trả lời nhóm này[\s\S]*Ai trong nhóm này cũng hỏi được công nợ/);
  assert.equal(await page.locator('#g-on').isDisabled(), true);
  await page.locator('#g-typed').fill('đội xe nội bộ');   // sai chữ hoa: chưa bật được
  assert.equal(await page.locator('#g-on').isDisabled(), true);
  await page.locator('#g-typed').fill('Đội xe nội bộ ');
  assert.equal(await page.locator('#g-on').isDisabled(), false);
  await page.locator('#g-on').click();
  await page.locator('#g-off').waitFor();
  assert.deepEqual(state.groupPosts, [{ id: KHO, bat: true, ten: 'Đội xe nội bộ ' }]);
  assert.match(await page.locator('#g-body').innerText(), /Bot đang trả lời nhóm này\s*boss bật lúc 11:00[\s\S]*boss bật bot cho Đội xe nội bộ/);
  await page.locator('#g-off').click();
  await page.locator('#g-typed').waitFor();
  assert.deepEqual(state.groupPosts.at(-1), { id: KHO, bat: false });
  assert.equal(await page.locator('#g-typed').inputValue(), '');
  await page.locator('#g-typed').fill('Đội xe nội bộ');
  await page.locator('#g-on').click();
  await page.locator('#g-off').waitFor();
  await page.locator('#tab-cuoc').click();
  await page.locator('#refresh').click();
  await page.locator('#chats .bz-conv', { hasText: 'Đội xe nội bộ' }).waitFor();
}));

test('Nhóm Zalo: nhóm bật trong cấu hình không có nút tắt; bật lỗi thì báo lý do và giữ chữ đã gõ', () => withPage({ groupFails: true }, async (page, state) => {
  await page.locator('#chats .bz-conv').first().waitFor();
  await page.locator('#tab-nhom').click();
  await page.locator('#groups .bz-conv', { hasText: 'Nhóm …7777' }).click();
  assert.match(await page.locator('#g-body').innerText(), /Bot đang trả lời nhóm này[\s\S]*cấu hình máy chủ nên trang không tắt được/);
  assert.equal(await page.locator('#g-off').count(), 0);
  await page.locator('#groups .bz-conv', { hasText: 'Kế toán' }).click();
  await page.locator('#g-typed').fill('Kế toán');
  await page.locator('#g-on').click();
  await page.locator('#g-error').filter({ hasText: 'Tên gõ vào chưa đúng tên nhóm' }).waitFor();
  assert.equal(state.groupPosts.length, 1);
  assert.equal(await page.locator('#g-typed').inputValue(), 'Kế toán');
  assert.match(await page.locator('#g-body').innerText(), /Bot không trả lời nhóm này/);
}));

test('Nhóm Zalo: màn điện thoại xem danh sách nhóm rồi nhóm, nút ← về danh sách, không cuộn ngang', () => withPage({}, async page => {
  await page.addStyleTag({ content: 'body { letter-spacing: .8px }' });
  await page.locator('#chats .bz-conv').first().waitFor();
  await page.locator('#tab-nhom').click();
  await page.locator('#groups .bz-conv', { hasText: 'Kế toán' }).click();
  await page.locator('#g-typed').waitFor();
  assert.equal(await page.locator('.bz-list').isVisible(), false);
  assert.ok(await noSideScroll(page), 'khung nhóm tràn ngang');
  await page.locator('#g-back').click();
  assert.equal(await page.locator('.bz-list').isVisible(), true);
  assert.ok(await noSideScroll(page), 'danh sách nhóm tràn ngang');
}, { width: 390, height: 760 }));

const badNames = page => page.locator('#bad .bz-conv .nm').allInnerTexts();

test('Cần xem: số câu có ngay trên nhãn tab, xếp theo ngày, câu đã xử lý ở cuối; bấm thấy câu hỏi, câu bot, tin sau đó', () => withPage({}, async page => {
  await page.locator('#b-count', { hasText: '2' }).waitFor();   // câu đã xử lý không tính
  assert.equal(await page.locator('#bad-box').isVisible(), false);
  await page.locator('#tab-hong').click();
  assert.deepEqual(await badNames(page), ['chi tiết 12 khách', '<b>so</b> khách A với khách B', 'cụ thể']);
  assert.deepEqual(await page.locator('#bad .bz-day').allInnerTexts(), ['Hôm nay', 'Hôm qua', 'Đã xử lý']);
  assert.match(await page.locator('#bad .bz-conv').nth(0).innerText(), /10:20[\s\S]*WeChat · Người hỏi chê/);
  assert.match(await page.locator('#bad .bz-conv').nth(2).innerText(), /09\/12[\s\S]*Zalo · Đã xử lý #12/);
  assert.equal(await page.locator('#tab-cuoc').getAttribute('aria-selected'), 'false');
  assert.equal(await page.locator('#composer').isVisible(), false);
  await page.locator('#bad .bz-conv').nth(0).click();
  assert.equal(await page.locator('#b-title').innerText(), 'Người hỏi chê · Bot chưa tra được hoặc kể thiếu');
  assert.equal(await page.locator('#b-sub').innerText(), 'WeChat chat riêng');
  assert.match(await page.locator('#b-body').innerText(), /Chủ[\s\S]*chi tiết 12 khách[\s\S]*Bot trả lời[\s\S]*Còn 11 khách chưa kể\.[\s\S]*Tin ngay sau đó[\s\S]*sao không gửi đủ/);
  await page.locator('#bad .bz-conv').nth(1).click();
  assert.match(await page.locator('#b-body').innerText(), /<b>so<\/b> khách A[\s\S]*không còn chữ trả lời/);
  await page.locator('#bad .bz-conv').nth(2).click();
  assert.match(await page.locator('#b-body').innerText(), /Đã xử lý 08:30 · #12/);
  assert.ok(await noSideScroll(page));
  const chat = await page.locator('#chat').boundingBox();
  assert.ok(chat.y + chat.height <= 560, `khung tràn màn: ${JSON.stringify(chat)}`);
  await page.locator('#tab-cuoc').click();
  assert.equal(await page.locator('#bad-box').isVisible(), false);
  assert.equal(await page.locator('.bz-bdetail').isVisible(), false);
  assert.equal(await page.locator('#chats').isVisible(), true);
}));

test('Cần xem: hết câu, còn câu chưa hiện hết và lúc không đọc được thì nói rõ', async () => {
  await withPage({ edit: data => { data.bad = []; } }, async page => {
    await page.locator('#chats .bz-conv').first().waitFor();
    await page.locator('#tab-hong').click();
    await page.locator('#bad .empty', { hasText: 'Không có câu nào cần xem' }).waitFor();
    assert.equal(await page.locator('#b-count').innerText(), '');
  });
  await withPage({ badHidden: 40 }, async page => {
    await page.locator('#b-count', { hasText: '42' }).waitFor();
    await page.locator('#tab-hong').click();
    assert.match(await page.locator('#b-note').innerText(), /Hiện 2 câu mới nhất trong 42 câu/);
  });
  await withPage({ badFails: true }, async page => {
    await page.locator('#chats .bz-conv').first().waitFor();
    await page.locator('#tab-hong').click();
    await page.locator('#bad .empty', { hasText: 'Chưa đọc được nhật ký của bot' }).waitFor();
    assert.equal(await page.locator('#error').isVisible(), false);   // phần còn lại của trang vẫn dùng được
  });
});

test('Cần xem: màn điện thoại xem danh sách rồi câu, nút ← về danh sách, không cuộn ngang', () => withPage({}, async page => {
  await page.addStyleTag({ content: 'body { letter-spacing: .8px }' });
  await page.locator('#chats .bz-conv').first().waitFor();
  await page.locator('#tab-hong').click();
  assert.ok(await noSideScroll(page), 'danh sách tràn ngang');
  await page.locator('#bad .bz-conv').first().click();
  await page.locator('#b-body .bz-msg').first().waitFor();
  assert.equal(await page.locator('.bz-list').isVisible(), false);
  assert.ok(await noSideScroll(page), 'khung câu tràn ngang');
  await page.locator('#b-back').click();
  assert.equal(await page.locator('.bz-list').isVisible(), true);
}, { width: 390, height: 760 }));
