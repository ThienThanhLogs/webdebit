const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// BAO-HIEM-ZALO-01 F2: extension Zalo Web trên hao (tools/insurance-browser/) ghé nhóm booking từ nhóm bảo hiểm.
// Trang Zalo Web giả theo DOM đo trên hao 8/12/2026: dòng hội thoại .conv-item (đang mở thì .selected), ô tìm
// #contact-search-input trả kết quả sau một lúc, tin .chat-message trong hộp cuộn, kéo lên đỉnh thì nạp thêm 8 tin cũ.
// Tên nhóm, tin, container (MAUU là mã chủ mẫu) và booking đều bịa. chrome.* là bản giả ghi lại tin gửi worker.
// Đồng hồ trang dừng; test cho giờ chạy bằng page.clock.runFor. Ô tìm như ô React: chữ không đổi thì không tìm lại.

const EXTENSION = path.join(__dirname, '..', 'tools', 'insurance-browser');
const manifest = JSON.parse(fs.readFileSync(path.join(EXTENSION, 'manifest.json'), 'utf8'));
const CONTENT = manifest.content_scripts[0].js;
const START = Date.parse('2026-12-08T01:00:00Z');
const INSURANCE = 'Nhóm giấy bảo hiểm (thử)';
const BOOKING = 'Nhóm booking (thử)';
const INSURANCE_ID = 'group-item-g1000000000000000001';
const BOOKING_ID = 'group-item-g1000000000000000002';
const MINUTE = 60_000;

const id = (n, prefix = 'bb_msg_id_17650') => `${prefix}${String(n).padStart(8, '0')}`;
const B01 = 'Booking: BKFAKE01\nCont: MAUU1000101\nHàng: giả';
const B12 = '📦 Book: bkfake12 MAUU1000112';
const B20 = 'Booking: BKFAKE20\nMAUU1000120\nMAUU1000121';   // hai container: native host bỏ, bộ lọc trang vẫn gửi
const B21 = 'Booking: BKFAKE21\nMAUU1000121';
// 20 tin, cũ nhất trước. Chỉ B01, B12, B20 có chữ "book" và một cụm dạng container trong chữ của chính tin.
const bookingMessages = () => [
  { id: id(1), text: 'Chào cả nhóm' },
  { id: id(2), text: B01 },
  { id: id(3), text: 'ok anh', quoteInside: 'Booking: BKFAKE99\nMAUU1000199' },     // trả lời, trích tin khác
  { id: id(4), text: 'đã nhận', quoteOutside: 'Booking: BKFAKE98\nMAUU1000198' },
  ...Array.from({ length: 7 }, (_, i) => ({ id: id(5 + i), image: true })),
  { id: id(12), text: B12 },
  { id: id(13), text: 'Tin thường' },
  { id: id(14), image: true },
  { id: id(15), text: 'Booking: BKFAKE15 (chưa có cont)' },
  { id: id(16), text: 'Tin thường 2' },
  { id: id(17), text: 'MAUU1000117 hạ bãi' },
  { id: id(18), image: true },
  { id: id(19), text: 'Tin thường 3' },
  { id: id(20), text: B20 },
];
const insuranceMessages = () => [{ id: id(9001), text: 'Giấy hôm nay' }, { id: id(9002), pdf: 'giay-thu-1.pdf' }];

// Chạy trong trang, trước content script. Đặt window.fake để test đọc và đổi.
function fakeZalo({ groups, open, linger, rows, decoy, loseFirstSearch }) {
  const fake = window.fake = { groups, open, linger, stale: '', searches: [], sent: [], store: {}, storeOk: true,
    prepared: [], clicks: 0, lastQuery: '', lost: !loseFirstSearch };
  const list = document.getElementById('list');
  const box = document.getElementById('box');
  const search = document.getElementById('contact-search-input');
  const esc = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const lines = text => text.split('\n').map(esc).join('<br>');
  const container = text => `<div class="text-message__container"><span class="text">${lines(text)}</span></div>`;
  const message = m => {
    let body = container(m.text ?? '');
    if (m.pdf) body = `<div class="file-message"><div class="file-message__content-title" title="${esc(m.pdf)}">${esc(m.pdf)}</div><button title="Tải xuống">⬇</button></div>`;
    else if (m.image) body = '<div class="image-message"></div>';
    else if (m.quoteOutside) body = `<div class="message-quote">${container(m.quoteOutside)}</div>${container(m.text)}`;
    else if (m.quoteInside) body = `<div class="text-message__container"><div class="quote-banner"><span class="text">${lines(m.quoteInside)}</span></div><span class="text">${lines(m.text)}</span></div>`;
    return `<div class="chat-message" id="${m.id}"><div class="message-frame" data-qid="${m.id.slice(10)}@0"><div class="message-action">${body}</div></div></div>`;
  };
  const row = name => `<div class="conv-item${name === fake.open ? ' selected' : ''}" id="${groups[name].element}"><div class="conv-item-title__name">${esc(name)}</div></div>`;
  const listRows = names => { list.innerHTML = names.map(row).join(''); };
  fake.render = () => {
    const group = groups[fake.open];
    box.innerHTML = group ? fake.stale + group.messages.slice(-group.shown).map(message).join('') : '';
  };
  // Zalo Web nạp thêm khoảng 8 tin cũ khi hộp tin cuộn tới đỉnh.
  const scrollTop = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
  Object.defineProperty(box, 'scrollTop', {
    get() { return scrollTop.get.call(box); },
    set(value) {
      scrollTop.set.call(box, value);
      const group = groups[fake.open];
      if (value === 0 && group && group.shown < group.messages.length) {
        group.shown = Math.min(group.messages.length, group.shown + 8);
        fake.render();
      }
    },
  });
  list.addEventListener('click', event => {
    const item = event.target.closest('.conv-item');
    const name = item && Object.keys(groups).find(key => groups[key].element === item.id);
    if (!name || name === fake.open) return;
    // linger: tin cuối của nhóm vừa rời còn nằm trên màn một lúc (bộ đọc không được tính nó).
    fake.stale = fake.linger && fake.open ? message(groups[fake.open].messages.at(-1)) : '';
    fake.open = name;
    groups[name].shown = 8;
    for (const node of list.querySelectorAll('.conv-item')) node.classList.toggle('selected', node === item);
    fake.render();
    box.scrollTop = box.scrollHeight;
  });
  search.addEventListener('input', () => {
    const query = search.value;
    if (query === fake.lastQuery) return;
    fake.lastQuery = query;
    fake.searches.push(query);
    // loseFirstSearch: Zalo Web vừa khởi động lại, chưa nạp xong danh bạ: lần tìm đầu không ra dòng nào.
    const found = fake.lost ? Object.keys(groups).filter(name => name.toLowerCase().includes(query.trim().toLowerCase())) : [];
    fake.lost = true;
    setTimeout(() => listRows(found), 300);
  });
  document.addEventListener('click', event => {
    if (event.target.closest?.('[title="Tải xuống"]')) fake.clicks++;
  }, true);
  const clone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
  Object.defineProperty(window, 'chrome', { configurable: true, writable: true, value: {
    runtime: {
      async sendMessage(msg) {
        fake.sent.push(clone(msg));
        if (msg.type === 'prepare') {
          if (fake.prepared.includes(msg.key)) return false;
          fake.prepared.push(msg.key);
          return true;
        }
        return msg.type === 'bookings' ? fake.storeOk : true;
      },
    },
    storage: { local: {
      async get(key) { return key in fake.store ? { [key]: clone(fake.store[key]) } : {}; },
      async set(items) { Object.assign(fake.store, clone(items)); },
    } },
  } });
  listRows(rows ?? [open]);   // như trên hao: danh sách trái đang ở chế độ tìm, chỉ có dòng nhóm bảo hiểm
  // decoy: một dòng mang tên nhóm bảo hiểm nhưng id khác (hội thoại trùng tên); bấm vào không mở gì.
  if (decoy) list.insertAdjacentHTML('beforeend', `<div class="conv-item" id="${decoy.element}"><div class="conv-item-title__name">${esc(decoy.title)}</div></div>`);
  fake.render();
}

function pageHtml({ config, linger, restart }) {
  const groups = {
    [INSURANCE]: { element: INSURANCE_ID, messages: insuranceMessages(), shown: 8 },
    [BOOKING]: { element: BOOKING_ID, messages: bookingMessages(), shown: 8 },
  };
  const scripts = CONTENT.map(name => (name === 'group-config.js'
    ? Object.entries(config).map(([key, value]) => `globalThis.${key} = ${JSON.stringify(value)};`).join('\n')
    : fs.readFileSync(path.join(EXTENSION, name), 'utf8')));
  assert.ok(scripts.every(code => !code.includes('</script')));
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><style>
    body { margin: 0; display: flex; font: 14px sans-serif; }
    #left { width: 260px; }
    .conv-item { padding: 6px; }
    .message-view__scroll { flex: 1; }
    .transform-gpu { height: 240px; overflow-y: auto; }
    .chat-message { min-height: 48px; }
  </style></head><body>
  <div id="left"><input id="contact-search-input" placeholder="Tìm kiếm"><div id="list"></div></div>
  <div id="messageView" class="message-view__scroll"><div class="transform-gpu" id="box"></div></div>
  <script>(${fakeZalo})(${JSON.stringify(restart
    // Zalo Web mở lại nhóm khác; danh sách không có dòng nhóm bảo hiểm, chỉ có một dòng trùng tên mà khác id.
    ? { groups, open: BOOKING, linger, rows: [BOOKING], decoy: { title: INSURANCE, element: 'group-item-g1000000000000000009' }, loseFirstSearch: true }
    : { groups, open: INSURANCE, linger })});</script>
  ${scripts.map(code => `<script>${code}</script>`).join('\n')}
  </body></html>`;
}

// Mở trang giả với đồng hồ đã dừng từ trước khi content script đặt hẹn giờ.
async function openZalo(browser, { config, linger = false, restart = false }) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  await page.clock.install({ time: START });
  await page.clock.pauseAt(START + MINUTE);
  const body = pageHtml({ config, linger, restart });
  await page.route(url => url.hostname === 'chat.zalo.me', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body }));
  await page.goto('https://chat.zalo.me/');
  return { page, errors };
}

async function waitFor(page, predicate, arg, limitMs, stepMs = 1000) {
  for (let spent = 0; ; spent += stepMs) {
    if (await page.evaluate(predicate, arg)) return;
    if (spent >= limitMs) throw new Error(`chờ quá ${limitMs} ms: ${predicate}`);
    await page.clock.runFor(stepMs);
  }
}

const visits = page => page.evaluate(() => {
  const reports = window.fake.sent.filter(m => m.type === 'status').map(m => m.value.booking).filter(Boolean);
  return reports.filter((report, i) => i === 0 || report.at !== reports[i - 1].at);
});
// Chờ tới khi trang đã báo đủ `count` lần ghé và nhóm bảo hiểm (nhóm đầu của trang giả) đang mở lại.
const visitCount = (page, count) => waitFor(page, n => {
  const ats = new Set(window.fake.sent.filter(m => m.type === 'status' && m.value.booking).map(m => m.value.booking.at));
  return ats.size >= n && window.fake.open === Object.keys(window.fake.groups)[0];
}, count, 20 * MINUTE, 5000);
const sentTexts = page => page.evaluate(() => window.fake.sent.filter(m => m.type === 'bookings').map(m => m.texts));
const counts = ({ at, ...report }) => {
  assert.match(at, /^2026-12-08T\d\d:\d\d:\d\d\.\d{3}Z$/);
  return report;
};
const BOUND = { insuranceGroupElement: INSURANCE_ID, insuranceGroupName: INSURANCE, bookingGroupElement: BOOKING_ID, bookingGroupName: BOOKING };
const NAMED = { insuranceGroupElement: '', insuranceGroupName: INSURANCE, bookingGroupElement: '', bookingGroupName: BOOKING };

test('Ghé nhóm booking: đọc mọi tin chưa đọc, gửi đúng chữ tin booking, về lại nhóm bảo hiểm và vẫn tải PDF', async () => {
  const browser = await launchShared();
  try {
    const { page, errors } = await openZalo(browser, { config: BOUND, linger: true });
    await waitFor(page, () => window.fake.clicks === 1, null, 30_000);   // PDF của nhóm bảo hiểm tải như trước
    assert.deepEqual(await page.evaluate(() => window.fake.searches), [], 'chưa đủ 60 giây ở nhóm bảo hiểm mà đã đi');

    await visitCount(page, 1);
    const [first] = await visits(page);
    assert.deepEqual(counts(first), { opened: true, steps: 5, messages: 20, texts: 3, sent: 3, gap: false, error: '' });
    assert.deepEqual(await sentTexts(page), [[B20, B12, B01]]);
    const seen = await page.evaluate(() => window.fake.store.bookingSeen);
    assert.deepEqual([...seen].sort(), bookingMessages().map(m => m.id).sort(), 'tin còn sót của nhóm bảo hiểm bị tính là đã đọc');
    assert.deepEqual(await page.evaluate(() => [window.fake.searches, window.fake.clicks, window.fake.open]), [[BOOKING, INSURANCE], 1, INSURANCE]);

    // 15 phút sau, nhóm booking có 3 tin mới: chỉ đọc tới tin đã đọc lần trước, không cuộn.
    await page.evaluate(([name, more]) => window.fake.groups[name].messages.push(...more), [BOOKING, [
      { id: id(21), text: B21 }, { id: id(22), text: 'Tin mới' }, { id: id(23), text: 'ok', quoteInside: B01 }]]);
    await visitCount(page, 2);
    const second = (await visits(page))[1];
    assert.deepEqual(counts(second), { opened: true, steps: 0, messages: 3, texts: 1, sent: 1, gap: false, error: '' });
    const wait = Date.parse(second.at) - Date.parse(first.at);
    assert.ok(wait >= 15 * MINUTE && wait <= 15 * MINUTE + 10_000, `lần ghé sau cách ${wait} ms`);
    assert.deepEqual((await sentTexts(page))[1], [B21]);
    assert.equal((await page.evaluate(() => window.fake.store.bookingSeen)).length, 23);

    // Id tin đổi hết (như Zalo nạp lại theo cách khác): cuộn tới đầu nhóm mà không gặp tin đã đọc thì báo gap.
    await page.evaluate(name => {
      for (const m of window.fake.groups[name].messages) m.id = m.id.replace('bb_msg_id_17650', 'bb_msg_id_17651');
    }, BOOKING);
    await visitCount(page, 3);
    assert.deepEqual(counts((await visits(page))[2]), { opened: true, steps: 5, messages: 23, texts: 4, sent: 4, gap: true, error: '' });
    assert.deepEqual(await page.evaluate(() => [window.fake.clicks, window.fake.open]), [1, INSURANCE], 'tải thêm file hoặc không về nhóm bảo hiểm');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('Sau khởi động lại: bỏ dòng trùng tên khác id, gõ tên tìm; lần tìm lúc Zalo Web chưa tải xong không ra dòng thì xóa ô, gõ lại và mở nhóm bảo hiểm', async () => {
  const browser = await launchShared();
  try {
    const { page, errors } = await openZalo(browser, { config: BOUND, restart: true });
    await waitFor(page, () => window.fake.clicks === 1, null, 60_000);
    const state = await page.evaluate(() => ({ searches: window.fake.searches, open: window.fake.open,
      reports: window.fake.sent.filter(m => m.type === 'status').map(m => [m.value.heading, m.value.open]) }));
    assert.deepEqual(state.searches, [INSURANCE, '', INSURANCE]);
    assert.equal(state.open, INSURANCE);
    // status cho thấy từng chặng: nhóm khác đang mở và dòng trùng tên, ô giữ tên mà không ra dòng, nhóm bảo hiểm đã mở
    const open = (rows, selected, mine, titled, bound) => ({ rows, selected, mine, titled, bound, box: true, typed: true });
    assert.deepEqual(state.reports.slice(0, 2), [[false, open(2, 1, 0, 1, false)], [false, open(0, 0, 0, 0, false)]]);
    assert.deepEqual(state.reports.at(-1), [true, open(1, 1, 1, 1, true)]);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('Native host không lưu được: tin chưa tính là đã đọc, lần ghé sau gửi lại', async () => {
  const browser = await launchShared();
  try {
    const { page, errors } = await openZalo(browser, { config: NAMED });   // chỉ có tên nhóm, không có id dòng
    await page.evaluate(() => { window.fake.storeOk = false; });
    await visitCount(page, 1);
    assert.deepEqual(counts((await visits(page))[0]), { opened: true, steps: 5, messages: 20, texts: 3, sent: 0, gap: false, error: 'not stored' });
    assert.equal(await page.evaluate(() => window.fake.store.bookingSeen), undefined);
    await page.evaluate(() => { window.fake.storeOk = true; });
    await visitCount(page, 2);
    assert.deepEqual(counts((await visits(page))[1]), { opened: true, steps: 5, messages: 20, texts: 3, sent: 3, gap: false, error: '' });
    assert.equal((await page.evaluate(() => window.fake.store.bookingSeen)).length, 20);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('Chưa cấu hình nhóm booking: extension chỉ tải PDF như trước, không rời nhóm bảo hiểm', async () => {
  const browser = await launchShared();
  try {
    const { page, errors } = await openZalo(browser, { config: { ...BOUND, bookingGroupElement: '', bookingGroupName: '' } });
    await page.clock.runFor(40 * MINUTE);
    const state = await page.evaluate(() => ({
      searches: window.fake.searches, clicks: window.fake.clicks, open: window.fake.open,
      bookings: window.fake.sent.filter(m => m.type === 'bookings').length,
      visits: window.fake.sent.filter(m => m.type === 'status' && m.value.booking !== null).length,
    }));
    assert.deepEqual(state, { searches: [], clicks: 1, open: INSURANCE, bookings: 0, visits: 0 });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
