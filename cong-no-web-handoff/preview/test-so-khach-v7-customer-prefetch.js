const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup({ search = '?customer=7', fail = false, status = 200 } = {}) {
  const calls = [];
  const context = vm.createContext({ URLSearchParams, Date, location: { search }, fetch: async url => {
    calls.push(url);
    if (fail && url === '/api/v7/customers') throw new TypeError('offline');
    return { ok: status === 200, status, json: async () => ({ customers: [{ id: 7 }], customer_id: 7 }) };
  } });
  vm.runInContext('window = globalThis', context);
  const run = name => vm.runInContext(fs.readFileSync(require.resolve(`./${name}`), 'utf8'), context);
  run('so-khach-v7-prefetch.js');
  return { context, calls, run };
}

test('danh sách khách tải từ đầu head và mọi phần dùng chung một phản hồi', async () => {
  const { context, calls, run } = setup();
  assert.ok(calls.includes('/api/v7/customers'));
  run('cong-no-net.js');
  const [a, b] = await Promise.all([context.CongNoNet.customers(), context.CongNoNet.customers()]);
  assert.equal(a, b);
  assert.equal(calls.filter(url => url === '/api/v7/customers').length, 1);
  assert.equal(context.SoKhachV7Prefetch.customers, null);
  assert.ok(context.SoKhachV7Prefetch.response, 'phản hồi sổ vẫn dành cho lần đọc sổ');
});

test('trang chọn khách cũng tải sớm, không gọi sổ khi chưa chọn khách', async () => {
  const { context, calls, run } = setup({ search: '' });
  assert.deepEqual(calls, ['/api/v7/customers']);
  run('cong-no-net.js');
  await context.CongNoNet.customers();
  assert.equal(calls.length, 1);
});

for (const reason of ['fresh', 'expired', 'custom']) {
  test(`danh sách tải sớm không lấn lượt đọc ${reason}`, async () => {
    const { context, calls, run } = setup();
    run('cong-no-net.js');
    if (reason === 'expired') context.SoKhachV7Prefetch.startedAt -= 60001;
    let custom = 0;
    const options = reason === 'fresh' ? { fresh: true } : reason === 'custom' ? { fetcher: async () => {
      custom++;
      return { ok: true, json: async () => ({ customers: [{ id: 9 }] }) };
    } } : {};
    const result = await context.CongNoNet.customers(options);
    assert.equal(result.customers[0].id, reason === 'custom' ? 9 : 7);
    assert.equal(custom, reason === 'custom' ? 1 : 0);
    assert.equal(calls.filter(url => url === '/api/v7/customers').length, reason === 'custom' ? 1 : 2);
  });
}

for (const mode of ['network', 'http']) {
  test(`tải sớm lỗi ${mode}: giữ câu lỗi chuẩn và lần thử sau đọc mới`, async () => {
    const { context, calls, run } = setup(mode === 'network' ? { fail: true } : { status: 503 });
    run('cong-no-net.js');
    await assert.rejects(context.CongNoNet.customers(), { code: mode === 'network' ? 'NETWORK' : 'HTTP' });
    const firstCount = calls.length;
    await assert.rejects(context.CongNoNet.customers());
    assert.equal(calls.length, firstCount + 1);
  });
}
