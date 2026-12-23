const assert = require('node:assert/strict');
const M = require('./may-chay-model.js');

// MAY-CHAY-01: câu trên tab Máy chạy suy đúng từ dữ liệu job; không có số nào do trang tự nghĩ ra. Lượt đối soát với Sheet sổ nợ
// (văn phòng, các lượt, khách lệch, diễn tập) gỡ 10/12/2026 cùng máy đối soát.
const at = (h, m, s = 0) => `2026-11-06T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}+07:00`;
const test = (_name, fn) => fn();

test('thẻ việc: mã khách lấy từ key kh-<số>, key khác không có khách', () => {
  assert.equal(M.taskCustomer('kh-7-lech'), '7');
  assert.equal(M.taskCustomer('job-watchdog'), null);
});

test('dòng trạng thái: so sổ với booking đang nghỉ nêu lượt kế, job đang chạy, job cần xem; lịch sang ngày mai nói rõ', () => {
  const now = '2026-11-06T09:40:00+07:00';
  const booking = (over = {}) => ({ id: 'reconcile', name: 'So sổ với booking', state: 'ok', next: '2026-11-06T10:05:00+07:00', ...over });
  assert.equal(M.idleLine({ now, jobs: [booking()] }), 'So sổ với booking đang nghỉ, lượt kế 10:05.');
  const jobs = [{ id: 'sheet', name: 'Bản chụp Sheet', state: 'running' }, booking({ next: '2026-11-07T07:05:00+07:00' }), { id: 'ps', name: 'Phí PS', state: 'failed' }];
  assert.equal(M.idleLine({ now, jobs }), 'So sổ với booking đang nghỉ, lượt kế 07:05 ngày mai. Bản chụp Sheet đang chạy. Cần xem: Phí PS.');
  assert.equal(M.idleLine({ now, jobs: [] }), 'So sổ với booking đang nghỉ, chưa thấy lịch lượt kế.');
  assert.equal(M.idleLine({ now, jobs: [booking({ state: 'running' })] }), 'So sổ với booking đang chạy.');
});

test('hôm nay: việc máy ghi qua hộp chờ gom theo sổ và loại việc, mới trước; giá một chuyến nêu trước → sau', () => {
  const auto = [
    { at: '2026-11-06T08:10:00+07:00', kind: 'table', customer_id: 7, container: 'MAUU0000001', before_unit_price_vnd: '100', unit_price_vnd: '200' },
    { at: '2026-11-06T09:10:00+07:00', kind: 'trip', customer_id: 9 },
    { at: '2026-11-06T09:20:00+07:00', kind: 'trip', customer_id: 9, pending: true },
  ];
  const items = M.todayMoney(auto);
  assert.deepEqual(items.map(item => [item.id, item.tag]), [[9, 'Thêm chuyến'], [7, 'Điền giá theo bảng']]);
  assert.equal(items[1].amt, '100 đ → 200 đ');
  assert.deepEqual(M.todayMoney(undefined), []);
  // THEO-BOOKING-01: Sheet đổi ngày, số booking của chuyến đã vào sổ là loại riêng; dòng sổ gốc chưa có ngày vẫn là "Điền ngày".
  const taken = [{ at: 'a', customer_id: 7, field: 'event_date', before: '2026-11-05', after: '2026-11-06' }, { at: 'b', customer_id: 7, field: 'booking', before: 'BK1', after: 'BK2' },
    { at: 'c', customer_id: 7, field: 'event_date', before: null, after: '2026-11-06' }, { at: 'd', customer_id: 7, field: 'carrier', before: 'A', after: 'B' }];
  assert.deepEqual(M.todayMoney(taken).map(item => item.tag), ['Điền chữ', 'Điền ngày', 'Đổi số booking', 'Đổi ngày']);
});

test('tiền: dùng hàm chung (đơn vị " đ", dấu trừ −, ô trống —), số lớn hơn 2^53 vẫn đúng từng đồng', () => {
  assert.equal(M.money('0'), '0 đ');
  assert.equal(M.money('-1500000'), '−1.500.000 đ');
  assert.equal(M.money(''), '—');
  assert.equal(M.money(null), '—');
  assert.equal(M.money('9007199254740993'), '9.007.199.254.740.993 đ');
});

test('trực tiếp: nhật ký job theo giờ systemd; đang chạy một dòng, xong một dòng cùng khóa', () => {
  const job = { id: 'sheet', name: 'Bản chụp Sheet', state: 'running', started: '2026-11-06T09:45:00+07:00', ended: null };
  const running = M.jobEvent(job), done = M.jobEvent({ ...job, state: 'ok', ended: '2026-11-06T09:47:05+07:00' });
  assert.equal(running.text, 'Bản chụp Sheet đang chạy.');
  assert.equal(done.text, 'Bản chụp Sheet xong, 2 phút 5 giây.');
  assert.equal(done.key, running.key);
  assert.equal(M.jobEvent({ ...job, state: 'failed', ended: '2026-11-06T09:45:03+07:00' }).text, 'Bản chụp Sheet lỗi sau 3 giây.');
  assert.equal(M.jobEvent({ id: 'x', name: 'X', state: 'unknown', started: null }), null);
});

// ZALO-AGENT-01: bốn câu thường của nhóm "Máy Zalo", suy từ mã và số của máy chủ, không có chữ tự do.
const zalo = (over = {}, processors = [{ id: 'bundle', state: 'ok', lag: 0, minutes: null, error: null }]) => ({
  state: 'ok', at: at(8, 4), silent_minutes: 1, selected_groups: 2, identity: 'attached', quiet_minutes: 1, processors, push_error: null, ...over,
});
const texts = view => view.rows.map(row => `${row.name}: ${row.text}`);

test('Máy Zalo: chưa có file báo về thì một câu, không dòng nào, không phải lỗi', () => {
  for (const missing of [undefined, null, { state: 'missing' }]) {
    const view = M.zaloLines(missing);
    assert.deepEqual([view.head, view.rows, view.tone], ['Chưa có máy Zalo báo về', [], 'off']);
  }
});

test('Máy Zalo: bốn trạng thái, mỗi bộ xử lý một dòng câu thường', () => {
  const ok = M.zaloLines(zalo({}, [{ id: 'bundle', state: 'ok' }, { id: 'insurance', state: 'catching_up', lag: 1, minutes: 1 }]));
  assert.deepEqual(texts(ok), ['Gói chat: Đang chạy, kịp tin mới', 'Bảo hiểm: Đang đuổi kịp tin mới']);
  assert.deepEqual([ok.tone, ok.head], ['ok', 'Máy Zalo báo lúc 08:04 · 2 nhóm đã chọn']);
  const waiting = M.zaloLines(zalo({ identity: 'waiting_for_zalo' }));
  assert.deepEqual([texts(waiting), waiting.tone], [['Gói chat: Zalo chưa mở trên máy Zalo'], 'warn']);
  const slow = M.zaloLines(zalo({}, [{ id: 'bundle', state: 'slow', lag: 4, minutes: 12 }]));
  assert.deepEqual([texts(slow), slow.tone], [['Gói chat: Chậm 12 phút'], 'warn']);
  const silent = M.zaloLines(zalo({ state: 'silent', at: at(8, 5) }));
  assert.deepEqual([texts(silent), silent.tone], [['Gói chat: Không nghe máy Zalo từ 08:05'], 'bad']);
});

// ZALO-BOT-01: nhóm "Bot Zalo hỏi đáp", câu thường suy từ mã và số đếm trong ngày của bộ não.
const bot = (over = {}) => ({ state: 'ok', at: at(9, 39), silent_minutes: 0, enabled: true, kenh: 'online', kenh_code: null, kenh_minutes: 50,
  error: null, counts: {}, ...over });

test('Bot Zalo: chưa cài bot thì không có nhóm; đang nhận tin mà chưa ai hỏi thì xanh', () => {
  for (const missing of [undefined, null, { state: 'missing' }]) assert.equal(M.botLines(missing), null);
  const idle = M.botLines(bot());
  assert.deepEqual([idle.head, idle.tone, texts(idle)], ['Bot Zalo báo lúc 09:39', 'ok', ['Nick phụ: Đang nhận tin', 'Hôm nay: Chưa có câu hỏi']]);
});

test('Bot Zalo: nick phụ cần quét QR, bị đá, lỗi có mã và số phút; câu chưa chắc và câu lỗi trong ngày tô vàng', () => {
  assert.deepEqual(texts(M.botLines(bot({ kenh: 'login_required', kenh_minutes: 20 })))[0], 'Nick phụ: Cần quét QR đăng nhập lại (20 phút)');
  assert.equal(M.botLines(bot({ kenh: 'kicked' })).tone, 'bad');
  assert.equal(texts(M.botLines(bot({ kenh: 'error', kenh_code: 'zalo_down', kenh_minutes: 3 })))[0], 'Nick phụ: Gặp lỗi, mã: zalo_down (3 phút)');
  assert.equal(texts(M.botLines(bot({ kenh: 'sleepy' })))[0], 'Nick phụ: Không rõ trạng thái (50 phút)');
  const day = M.botLines(bot({ counts: { answered: 12, not_sure: 1, error: 1, too_slow: 1, stranger: 2, sent_ok: 30 } }));
  assert.deepEqual(texts(day), ['Nick phụ: Đang nhận tin', 'Hôm nay: 12 câu đã trả lời, 1 câu chưa chắc, 2 câu lỗi', 'Người lạ: 2 tin, bot không trả lời']);
  assert.equal(day.tone, 'warn');
});

test('Bot Zalo: kênh vẫn nối mà đứng tin sau khi đã tự đăng nhập lại thì tô vàng kèm số phút, không ghi "Đang nhận tin"', () => {
  const idle = M.botLines(bot({ kenh_code: 'no_messages', kenh_minutes: 16 }));
  assert.deepEqual([texts(idle)[0], idle.tone], ['Nick phụ: Vẫn nối mà không có tin mới, đã tự đăng nhập lại (16 phút)', 'warn']);
});

test('Bot Zalo: bộ não im thì một dòng đỏ; cờ trả lời tắt thì nói rõ; bộ não báo lỗi thì thêm dòng', () => {
  const silent = M.botLines({ state: 'silent', at: at(8, 5) });
  assert.deepEqual([silent.head, texts(silent), silent.tone], ['Không nghe bot Zalo từ 08:05', ['Bộ não: Không ghi nhịp tim'], 'bad']);
  assert.deepEqual(texts(M.botLines(bot({ enabled: false, kenh: 'offline', kenh_minutes: 0 }))), ['Nick phụ: Kênh không nối với bộ não', 'Trả lời: Đang tắt']);
  const broken = M.botLines(bot({ error: 'log_write_failed' }));
  assert.deepEqual([texts(broken).at(-1), broken.tone], ['Bộ não: Gặp lỗi, mã: log_write_failed', 'bad']);
});

test('Máy Zalo: im lặng mà không còn biết bộ xử lý nào thì một dòng chung; lỗi đẩy thêm một dòng; chưa chọn nhóm thì nói rõ', () => {
  const lost = M.zaloLines({ state: 'silent', at: null, processors: [], selected_groups: null });
  assert.deepEqual([texts(lost), lost.head], [['Máy Zalo: Không nghe máy Zalo'], 'Máy Zalo không báo được']);
  const push = M.zaloLines(zalo({ push_error: 'ssh_failed' }));
  assert.deepEqual(texts(push), ['Gói chat: Đang chạy, kịp tin mới', 'Đẩy lên máy chủ: Gặp lỗi, mã: ssh_failed']);
  assert.equal(push.tone, 'bad');
  assert.match(M.zaloLines(zalo({ selected_groups: 0 })).head, /chưa chọn nhóm nào$/);
  assert.deepEqual(texts(M.zaloLines(zalo({}, [{ id: 'money_images', state: 'error', error: 'ocr_failed' }]))), ['Ảnh chuyển khoản: Gặp lỗi, mã: ocr_failed']);
});

test('Máy Zalo: WeChat có tên riêng, ghi số tin đã nhập; Zalo chưa mở không làm dòng WeChat thành "Zalo chưa mở"', () => {
  const both = [{ id: 'bundle', state: 'ok', lag: 0 }, { id: 'wechat', state: 'ok', lag: null, minutes: null, error: null, messages: 1053 }];
  assert.deepEqual(texts(M.zaloLines(zalo({}, both))), ['Gói chat: Đang chạy, kịp tin mới', 'WeChat: Đang chạy, 1.053 tin đã nhập']);
  const waiting = M.zaloLines(zalo({ identity: 'waiting_for_zalo' }, both));
  assert.deepEqual(texts(waiting), ['Gói chat: Zalo chưa mở trên máy Zalo', 'WeChat: Đang chạy, 1.053 tin đã nhập']);
  assert.equal(waiting.tone, 'warn');
  assert.deepEqual(texts(M.zaloLines(zalo({}, [{ id: 'wechat', state: 'ok', messages: null }]))), ['WeChat: Đang chạy']);   // không rõ số tin: không ghi 0
  assert.deepEqual(texts(M.zaloLines(zalo({}, [{ id: 'wechat', state: 'error', error: 'db_locked', messages: 53 }]))), ['WeChat: Gặp lỗi, mã: db_locked']);
  const silent = M.zaloLines(zalo({ state: 'silent', at: at(8, 5) }, [{ id: 'wechat', state: 'ok', messages: 53 }]));
  assert.deepEqual([texts(silent), silent.tone], [['WeChat: Không nghe máy Zalo từ 08:05'], 'bad']);   // máy im thì WeChat cũng không biết
});

test('Máy Zalo: WeChat tắt, chờ cập nhật, chờ đăng nhập hay không giải được ảnh thì nói bằng câu thường', () => {
  const line = item => M.zaloLines(zalo({}, [{ id: 'wechat', state: 'ok', messages: 53, ...item }]));
  assert.deepEqual(texts(line({ app: 'logged_in', app_minutes: 300, images: 'ok' })), ['WeChat: Đang chạy, 53 tin đã nhập']);
  const closed = line({ app: 'closed', app_minutes: 140 });
  assert.deepEqual([texts(closed), closed.tone], [['WeChat: Chưa mở trên máy Zalo (140 phút)'], 'warn']);
  assert.deepEqual(texts(line({ app: 'update', app_minutes: 0 })), ['WeChat: Đang chờ cập nhật, chưa mở lại trên máy Zalo']);
  assert.deepEqual(texts(line({ app: 'login', app_minutes: 3 })), ['WeChat: Chờ đăng nhập trên máy Zalo, xác nhận trên điện thoại (3 phút)']);
  assert.deepEqual(texts(line({ app: 'unknown', app_minutes: 9 })), ['WeChat: Đang chạy, 53 tin đã nhập']);   // không rõ: không báo nhầm
  const keys = line({ app: 'logged_in', images: 'no_key' });
  assert.deepEqual([texts(keys), keys.tone], [['WeChat: Đang chạy, không giải được ảnh'], 'warn']);
  assert.deepEqual(texts(line({ app: 'closed', state: 'error', error: 'child_failed' })), ['WeChat: Chưa mở trên máy Zalo']);   // tắt app nói rõ hơn mã lỗi
  const waiting = M.zaloLines(zalo({ identity: 'waiting_for_zalo' }, [{ id: 'wechat', state: 'ok', messages: 53, app: 'logged_in' }]));
  assert.deepEqual(texts(waiting), ['WeChat: Đang chạy, 53 tin đã nhập']);   // Zalo chưa mở không liên quan WeChat
});

test('Máy Zalo: Zalo đã mở mà chưa đọc được tin (reprobing) quá 5 phút thì nói kèm số phút; thoáng qua thì không; dòng WeChat không đổi', () => {
  // 22/11/2026: kẹt hơn 18 giờ mà tab vẫn ghi "kịp tin mới".
  const both = [{ id: 'bundle', state: 'error', error: 'ssh_failed' }, { id: 'wechat', state: 'ok', lag: null, minutes: null, error: null, messages: 53 }];
  const stuck = M.zaloLines(zalo({ identity: 'reprobing', quiet_minutes: 1107 }, both));
  assert.deepEqual([texts(stuck), stuck.tone], [
    ['Gói chat: Zalo đã mở nhưng chưa đọc được tin, có thể đang chờ đăng nhập (1.107 phút)', 'WeChat: Đang chạy, 53 tin đã nhập'], 'warn']);   // nói rõ hơn mã lỗi, như Zalo chưa mở
  assert.deepEqual(texts(M.zaloLines(zalo({ identity: 'reprobing', quiet_minutes: 4 }))), ['Gói chat: Đang chạy, kịp tin mới']);   // Zalo vừa mở
  assert.deepEqual(texts(M.zaloLines(zalo({ identity: 'reprobing', quiet_minutes: null }))), ['Gói chat: Đang chạy, kịp tin mới']);   // không rõ từ lúc nào
  const silent = M.zaloLines(zalo({ state: 'silent', at: at(8, 5), identity: 'reprobing', quiet_minutes: 1107 }));
  assert.deepEqual(texts(silent), ['Gói chat: Không nghe máy Zalo từ 08:05']);   // máy im thì không biết Zalo ra sao
});

test('Máy Zalo: vẫn nối mà không có tin mới lâu bất thường (idle_minutes) thì nói kèm số phút; dòng WeChat không đổi', () => {
  // 15/12/2026: Zalo bị đăng xuất từ 10:27 tới 14:21 mà tab vẫn ghi "kịp tin mới".
  const both = [{ id: 'bundle', state: 'ok' }, { id: 'wechat', state: 'ok', lag: null, minutes: null, error: null, messages: 53 }];
  const idle = M.zaloLines(zalo({ idle_minutes: 186 }, both));
  assert.deepEqual([texts(idle), idle.tone], [
    ['Gói chat: Không có tin mới 186 phút, xem Zalo có đang ở màn đăng nhập không', 'WeChat: Đang chạy, 53 tin đã nhập'], 'warn']);
  assert.deepEqual(texts(M.zaloLines(zalo({ idle_minutes: null }))), ['Gói chat: Đang chạy, kịp tin mới']);
  const failing = M.zaloLines(zalo({ idle_minutes: 186 }, [{ id: 'bundle', state: 'error', error: 'ssh_failed' }]));
  assert.deepEqual([texts(failing), failing.tone], [['Gói chat: Gặp lỗi, mã: ssh_failed'], 'bad']);   // lỗi thật không bị câu này che
  const silent = M.zaloLines(zalo({ state: 'silent', at: at(8, 5), idle_minutes: 186 }));
  assert.deepEqual(texts(silent), ['Gói chat: Không nghe máy Zalo từ 08:05']);
});

test('Máy Zalo: WeChat ghi "đọc lần cuối" và "tin mới nhất"; quá ngưỡng chưa đọc được lượt nào thì nói im; tin mới nhất cũ không phải lỗi', () => {
  // 23/11/2026: WeChat ngừng đọc mà tab vẫn ghi "Đang chạy" (nhịp tim sáng, không có lượt đọc nào).
  const line = item => M.zaloLines(zalo({}, [{ id: 'wechat', state: 'ok', messages: 53, app: 'logged_in', groups: 1, ...item }]));
  assert.deepEqual(texts(line({ read_minutes: 0, newest_minutes: 5 })), ['WeChat: Đang chạy, đọc lần cuối vừa xong, tin mới nhất 5 phút trước, 53 tin đã nhập']);
  assert.deepEqual(texts(line({ read_minutes: 3, newest_minutes: 14 * 60 })), ['WeChat: Đang chạy, đọc lần cuối 3 phút trước, tin mới nhất 14 giờ trước, 53 tin đã nhập']);
  assert.deepEqual(texts(line({ read_minutes: 3, newest_minutes: 3 * 1440 })), ['WeChat: Đang chạy, đọc lần cuối 3 phút trước, tin mới nhất 3 ngày trước, 53 tin đã nhập']);
  const ok = line({ read_minutes: 15 });
  assert.deepEqual([texts(ok), ok.tone], [['WeChat: Đang chạy, đọc lần cuối 15 phút trước, 53 tin đã nhập'], 'ok']);   // đúng ngưỡng chưa quá
  const quiet = line({ read_minutes: 16 });
  assert.deepEqual([texts(quiet), quiet.tone], [['WeChat: Im 16 phút: chưa đọc được lượt nào'], 'warn']);
  assert.deepEqual(texts(line({ read_minutes: 18 * 60 + 5 })), ['WeChat: Im 18 giờ 5 phút: chưa đọc được lượt nào']);
  assert.deepEqual(texts(line({ read_minutes: 20, read_limit_minutes: 30 })), ['WeChat: Đang chạy, đọc lần cuối 20 phút trước, 53 tin đã nhập']);   // nhịp đọc dài: ngưỡng do máy chủ tính
  assert.equal(line({ read_minutes: 31, read_limit_minutes: 30 }).tone, 'warn');
  assert.deepEqual(texts(line({ read_minutes: 600, app: 'closed', app_minutes: 140 })), ['WeChat: Chưa mở trên máy Zalo (140 phút)']);   // câu về app nói rõ hơn, không nói chồng
  assert.deepEqual(texts(line({ read_minutes: 600, state: 'error', error: 'thread_died' })), ['WeChat: Gặp lỗi, mã: thread_died']);
  assert.deepEqual(texts(line({ read_minutes: null, newest_minutes: null })), ['WeChat: Đang chạy, 53 tin đã nhập']);   // agent cũ hoặc chưa chọn nhóm: không nói gì
  assert.deepEqual(texts(line({ read_minutes: 600, app: 'closed', app_minutes: 3 })), ['WeChat: Im 10 giờ 0 phút: chưa đọc được lượt nào']);   // app vừa đóng: câu về app chưa quá 15 phút nên vẫn nói im
  assert.deepEqual(texts(line({ read_minutes: 600, app: 'unknown', app_minutes: 900 })), ['WeChat: Im 10 giờ 0 phút: chưa đọc được lượt nào']);   // không rõ app kéo dài: vẫn nói im
});

console.log('may-chay-model: OK');
