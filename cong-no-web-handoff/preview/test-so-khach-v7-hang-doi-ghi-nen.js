// Soát 5/12/2026 (J1): hàng đợi ghi nền của Sổ khách (api.quick, NHAP-NHANH-01) không để lệnh nằm trong hàng đợi không ai chạy.
// Máy chủ giả trả lời theo thứ tự lệnh POST; dữ liệu bịa.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { create, idle } = require('./so-khach-v7-api.js');

const reply = (status, body) => ({ ok: status === 200, json: async () => body });
const ledger = version => ({ status: 'active', customer_id: 7, version, months: [], total_outstanding_vnd: '10' });
// `answers`: câu trả lời cho từng lệnh POST theo thứ tự. `gate.hold`: Promise giữ lượt đọc sổ lại cho tới khi test thả.
function world(answers) {
  const posts = [], notices = [], gate = { hold: null };
  const api = create({ customerId: 7, key: () => `j1-key-${posts.length}`, onNotice: text => notices.push(text),
    fetcher: async (_url, options) => {
      if (options?.method === 'POST') { posts.push(JSON.parse(options.body)); return answers.shift()(); }
      if (gate.hold) await gate.hold;
      return reply(200, ledger(posts.length + 1));
    } });
  return { api, posts, notices, gate };
}

test('ô gõ lúc sổ đang đọc lại sau một lệnh bị từ chối thì báo ngay tại ô, không vào hàng đợi không ai chạy', async () => {
  const { api, posts, notices, gate } = world([() => reply(409, { error: 'MONTH_LOCKED', message: 'Tháng đã khóa.' }), () => reply(200, { version: 3 })]);
  await api.read();
  let release;
  gate.hold = new Promise(resolve => { release = resolve; });
  const first = api.quick('tripInfo', { trip_id: 1, field: 'container', value: 'FAKE-A' }, { label: 'ô A' });
  await new Promise(resolve => setTimeout(resolve, 10));   // lệnh đầu đã bị từ chối, sổ đang đọc lại
  assert.throws(() => api.quick('tripInfo', { trip_id: 2, field: 'carrier', value: 'FIXTURE' }), /sổ đang đọc lại/);
  gate.hold = null; release();
  assert.equal((await first).status, 'error', 'ô bị từ chối vẫn nhận đúng kết quả của nó');
  await idle();
  assert.equal(posts.length, 1, 'ô bị chặn không gửi lệnh');
  assert.match(notices.at(-1), /Chưa lưu ô A: Tháng đã khóa\./, 'câu báo ô không lưu được còn nguyên');
  assert.equal(api.hasPending(), false);
  // Đọc lại xong thì gõ tiếp bình thường.
  assert.deepEqual(await api.quick('tripInfo', { trip_id: 2, field: 'carrier', value: 'FIXTURE' }), { status: 'saved', result: { version: 3 } });
  assert.equal(posts.length, 2);
});

test('lệnh xếp ngay khi vòng trước vừa xong vẫn được gửi, không treo', async () => {
  const { api, posts } = world([() => reply(200, { version: 2 }), () => reply(200, { version: 3 })]);
  await api.read();
  // Người gọi nối lệnh sau ngay trong lúc lệnh trước báo xong (vòng trước chưa kịp dọn).
  let state = 'pending';
  api.quick('tripInfo', { trip_id: 1, field: 'container', value: 'FAKE-A' })
    .then(() => api.quick('tripInfo', { trip_id: 2, field: 'carrier', value: 'FIXTURE' }))
    .then(value => { state = value; });
  await new Promise(resolve => setTimeout(resolve, 50));
  await idle();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(state, { status: 'saved', result: { version: 3 } });
  assert.equal(posts.length, 2);
  assert.equal(api.hasPending(), false);
});
