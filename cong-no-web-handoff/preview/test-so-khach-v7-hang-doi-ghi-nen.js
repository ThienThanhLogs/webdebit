// Soát 5/12/2026 (J1): hàng đợi ghi nền của Sổ khách (api.quick, NHAP-NHANH-01) không để lệnh nằm trong hàng đợi không ai chạy.
// Máy chủ giả trả lời theo thứ tự lệnh POST; dữ liệu bịa.
const { afterEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { create, idle } = require('./so-khach-v7-api.js');

const reply = (status, body) => ({ ok: status === 200, json: async () => body });
const ledger = (version, trips = [], legacy_rows = []) => ({ status: 'active', customer_id: 7, version, months: [], trips, legacy_rows, total_outstanding_vnd: '10' });
// `answers`: câu trả lời cho từng lệnh POST theo thứ tự; sổ giả lên version theo câu trả lời nhận. `gate`: slow là đọc sổ ngay nhưng trả
// về khi test gọi waiting[i](), hold là chưa đọc sổ tới khi free(), down: lượt đọc lỗi, version, trips và legacy: sổ giả đang có.
let free = () => {};
afterEach(() => free());   // test đỏ giữa chừng thì lượt đọc còn giữ làm idle() của test sau chờ mãi
function world(answers) {
  const posts = [], notices = [], waiting = [], gate = { hold: false, slow: false, down: false, version: 1, trips: [], legacy: [], waiting };
  const wait = () => new Promise(resolve => waiting.push(resolve));
  free = () => { gate.hold = gate.slow = false; waiting.splice(0).forEach(done => done()); };
  const api = create({ customerId: 7, key: () => `j1-key-${posts.length}`, onNotice: text => notices.push(text),
    fetcher: async (_url, options) => {
      if (options?.method === 'POST') {
        posts.push(JSON.parse(options.body));
        const answer = await answers.shift()();
        if (answer.ok) gate.version = (await answer.json()).version ?? gate.version + 1;
        return answer;
      }
      const early = ledger(gate.version, gate.trips, gate.legacy);
      if (gate.slow) { await wait(); return reply(200, early); }
      if (gate.hold) await wait();
      return gate.down ? reply(503, { error: 'UNAVAILABLE' }) : reply(200, ledger(gate.version, gate.trips, gate.legacy));
    } });
  return { api, posts, notices, gate };
}

// Lệnh bị từ chối thì sổ đọc lại, có khi cả giây. Ô chặn ở lúc đó vẫn mở và giữ số, người gõ xuống cột không nhìn gõ dính số kế tiếp
// vào: 300.000 rồi 400.000 thành 300.000.400.000. Nên ô nào cũng nhận, gửi sau khi sổ đọc xong.
const put = (field, value) => data => ({ ...data, cells: { ...data.cells, [field]: value } });
const locked = () => reply(409, { error: 'MONTH_LOCKED', message: 'Tháng đã khóa.' });
const tick = () => new Promise(resolve => setTimeout(resolve, 10));
// A đã lưu (version 2), B bị từ chối, lượt đọc lại đang bị giữ; `then` gõ tiếp vào lúc đó.
async function whileReading(answers, then) {
  const w = world([() => reply(200, { version: 2 }), locked, ...answers]);
  await w.api.read();
  w.gate.hold = true;
  const send = (field, value) => w.api.quick('tripInfo', { trip_id: 1, field, value }, { patch: put(field, value), label: `ô ${field}` });
  const first = [send('carrier', 'A'), send('shipper', 'B')];
  await tick();
  assert.deepEqual([w.posts.length, w.notices.at(-1)], [2, 'Chưa lưu ô shipper: Tháng đã khóa.'], 'báo ngay, không chờ sổ đọc xong');
  const later = then(send, w);
  await tick();
  assert.equal(w.posts.length, 2, 'chờ sổ đọc xong mới gửi');
  free();
  const results = (await Promise.all([...first, ...later])).map(item => item.status);
  await idle();
  assert.equal(w.api.hasPending(), false);
  return { ...w, results };
}

test('ô gõ lúc sổ đang đọc lại sau một lệnh bị từ chối: nhận, gửi sau khi đọc xong, câu "Chưa lưu" của ô kia ở lại', async () => {
  const { api, posts, notices, results } = await whileReading([3, 4, 5].map(version => () => reply(200, { version })), (send, w) => {
    assert.deepEqual(w.api.snapshot().cells, { carrier: 'A' }, 'ô bị từ chối đã về số cũ: giá gõ lúc này không kèm phụ phí đó');
    const sent = [send('container', 'C'), send('from', 'D')];
    assert.deepEqual(w.api.snapshot().cells, { carrier: 'A', container: 'C', from: 'D' });
    return sent;
  });
  assert.deepEqual(results, ['saved', 'error', 'saved', 'saved']);
  assert.deepEqual(posts.slice(2).map(post => [post.value, post.expected_version]), [['C', 2], ['D', 3]]);
  assert.deepEqual([...new Set(notices)], ['Chưa lưu ô shipper: Tháng đã khóa.']);
  assert.equal((await api.quick('tripInfo', { trip_id: 2, field: 'carrier', value: 'E' })).status, 'saved');
  assert.equal(notices.at(-1), 'Đã lưu.');
});

test('gõ lại đúng ô vừa bị từ chối lúc sổ đang đọc lại: lưu xong thì câu "Chưa lưu" của ô đó không ở lại', async () => {
  const { notices, results } = await whileReading([() => reply(200, { version: 3 })], send => [send('shipper', 'B')]);
  assert.deepEqual([results, notices.at(-1)], [['saved', 'error', 'saved'], 'Đã lưu.']);
});

test('ô đã lưu mà sổ không đọc lại được: ô gõ sau đó gửi đúng version đã lên, không bị coi là sổ vừa đổi', async () => {
  const { api, posts, notices, gate } = world([2, 3].map(version => () => reply(200, { version })));
  await api.read();
  gate.down = true;
  const send = (field, value) => api.quick('tripInfo', { trip_id: 1, field, value }, { patch: put(field, value) });
  await send('carrier', 'A');
  assert.match(notices.at(-1), /không tải lại được sổ/);
  await send('shipper', 'B');
  assert.deepEqual(posts.map(post => post.expected_version), [1, 2]);
  assert.deepEqual(api.snapshot().cells, { carrier: 'A', shipper: 'B' });
});

test('sổ không đọc lại được: ô gõ lúc đang đọc vẫn gửi, đúng version sổ đã lên sau ô đã lưu', async () => {
  const { api, posts, results } = await whileReading([() => reply(200, { version: 3 })], (send, w) => { w.gate.down = true; return [send('container', 'C')]; });
  assert.deepEqual(results, ['saved', 'error', 'saved']);
  assert.deepEqual([posts.at(-1).value, posts.at(-1).expected_version], ['C', 2]);
  assert.deepEqual(api.snapshot().cells, { carrier: 'A', container: 'C' });
});

// Một ô bị từ chối; `then` gõ tiếp lúc sổ đang đọc lại, đúng lúc đó người khác đổi sổ thành `changed`.
async function whileOthersEdit(answers, before, changed, then) {
  const w = world([locked, ...answers]);
  Object.assign(w.gate, before);
  await w.api.read();
  w.gate.hold = true;
  const first = w.api.quick('tripInfo', { trip_id: 1, field: 'shipper', value: 'B' }, { label: 'ô shipper' });
  await tick();
  const later = then(w.api);
  Object.assign(w.gate, { version: 9, ...changed });
  free();
  const results = (await Promise.all([first, ...later])).map(item => item.status);
  await idle();
  return { ...w, results };
}
const two = [{ id: 1, unit_price_vnd: '5' }, { id: 2, unit_price_vnd: '5' }], other = [two[0], { id: 2, unit_price_vnd: '6' }];

// Chuyến 1 còn y nguyên, chuyến 2 vừa bị người khác đổi giá: gửi ô của chuyến 2 với version mới là ghi đè số người gõ chưa thấy.
test('sổ đọc về do người khác vừa đổi: ô của dòng không đổi vẫn gửi, ô của dòng đã đổi thì không, câu báo đếm cả ô đó', async () => {
  const { posts, notices, results } = await whileOthersEdit([10, 11].map(version => () => reply(200, { version })), { trips: two }, { trips: other },
    api => [api.quick('price', { trip_id: 2, unit_price_vnd: '7', other_fee_vnd: null }), api.quick('price', { trip_id: 1, unit_price_vnd: '8', other_fee_vnd: null }),
      api.quick('feeSet', { target: { trip_id: 1 }, fee_type_id: 1, amount_vnd: '9' }), api.quick('feeVoid', { fee_line_ids: [3] })]);
  assert.deepEqual(results, ['error', 'dropped', 'saved', 'saved', 'dropped']);
  assert.deepEqual(posts.slice(1).map(post => [post.unit_price_vnd ?? post.amount_vnd, post.expected_version]), [['8', 9], ['9', 10]]);
  assert.equal(notices.at(-1), 'Chưa lưu ô shipper: Tháng đã khóa. 2 ô sửa sau đó cũng chưa lưu, nhập lại các ô đó.');
});

test('dòng sổ gốc cũng so như chuyến: dòng còn y nguyên thì gửi, dòng vừa bị đổi thì không', async () => {
  const legacy = [{ id: 1, amount_vnd: '5' }, { id: 2, amount_vnd: '5' }];
  const { posts, results } = await whileOthersEdit([() => reply(200, { version: 10 })], { trips: two, legacy }, { legacy: [legacy[0], { id: 2, amount_vnd: '6' }] },
    api => [1, 2].map(id => api.quick('legacyEdit', { legacy_row_id: id, field: 'unit_price_vnd', value: '7' })));
  assert.deepEqual(results, ['error', 'saved', 'dropped']);
  assert.deepEqual(posts.slice(1).map(post => [post.legacy_row_id, post.expected_version]), [[1, 9]]);
});

// Lệnh xóa khoản không nói nó thuộc chuyến nào nên bị bỏ; giá gõ sau đó mang phụ phí đã trừ khoản ấy, gửi đi là xóa khoản mà câu báo nói chưa xóa.
test('người khác vừa đổi sổ, lệnh xóa khoản phí bị bỏ: giá gõ sau đó cũng bỏ, kết quả là bị từ chối', async () => {
  const { api, posts, notices, results } = await whileOthersEdit([], { trips: two }, { trips: other },
    queue => [queue.quick('feeVoid', { fee_line_ids: [3] }), queue.quick('price', { trip_id: 1, unit_price_vnd: '8', other_fee_vnd: null })]);
  assert.deepEqual([results, posts.length, api.lastOutcome().status], [['error', 'dropped', 'dropped'], 1, 'error']);
  assert.equal(notices.at(-1), 'Chưa lưu ô shipper: Tháng đã khóa. 2 ô sửa sau đó cũng chưa lưu, nhập lại các ô đó.');
});

// Ô còn chờ mà biến khỏi màn thì giá gõ kế tiếp của chuyến đó gửi kèm phụ phí cũ, đè lên phụ phí đang chờ.
test('bỏ ô của dòng vừa bị đổi: ô còn chờ gửi vẫn đứng trên màn', async () => {
  let shown, current;
  const { results } = await whileOthersEdit([() => { shown = current.snapshot().cells; return reply(200, { version: 10 }); }], { trips: two }, { trips: other },
    api => { current = api; return [1, 2].map(id => api.quick('price', { trip_id: id, unit_price_vnd: '8', other_fee_vnd: null }, { patch: put(`giá ${id}`, '8') })); });
  assert.deepEqual([results, shown], [['error', 'saved', 'dropped'], { 'giá 1': '8' }]);
});

test('hai chuyến cùng số container: ô của chuyến kia lưu xong không xóa câu "Chưa lưu"', async () => {
  const { api, notices, gate } = world([locked, () => reply(200, { version: 2 })]);
  await api.read();
  const fee = trip_id => api.quick('feeSet', { target: { trip_id }, fee_type_id: 1, amount_vnd: '9' }, { label: 'Lưu bãi của DEMU1' });
  gate.hold = true;
  const first = fee(1);
  await tick();
  const second = fee(2);
  free();
  assert.deepEqual((await Promise.all([first, second])).map(item => item.status), ['error', 'saved']);
  assert.equal(notices.at(-1), 'Chưa lưu Lưu bãi của DEMU1: Tháng đã khóa.');
});

test('hai phiếu thu cùng số tiền, gõ cùng một chữ: phiếu kia lưu xong không xóa câu "Chưa lưu"', async () => {
  const { api, notices, gate } = world([locked, () => reply(200, { version: 2 })]);
  await api.read();
  const note = pid => api.quick('receiptMeta', { pid, reference: 'CK' }, { label: 'ghi chú "CK" của phiếu 9 đ' });
  gate.hold = true;
  const first = note('PH-1');
  await tick();
  const second = note('PH-2');
  free();
  assert.deepEqual((await Promise.all([first, second])).map(item => item.status), ['error', 'saved']);
  assert.equal(notices.at(-1), 'Chưa lưu ghi chú "CK" của phiếu 9 đ: Tháng đã khóa.');
});

test('mất mạng sau một ô bị từ chối: Thử lại xong thì câu "Chưa lưu" hiện lại, không phải "Đã lưu."', async () => {
  const w = world([locked, () => { throw Error('mất mạng'); }, () => reply(200, { version: 2 })]);
  await w.api.read();
  w.gate.hold = true;
  const send = (field, value) => w.api.quick('tripInfo', { trip_id: 1, field, value }, { label: `ô ${field}` });
  const first = send('shipper', 'B');
  await tick();
  const later = send('container', 'C');
  free();
  await first;
  await tick();
  assert.match(w.notices.at(-1), /Chưa rõ lệnh đã lưu/);
  await w.api.retry();
  assert.equal((await later).status, 'saved');
  assert.equal(w.notices.at(-1), 'Chưa lưu ô shipper: Tháng đã khóa.');
});

test('ô sau đã lưu mà sổ không đọc lại được: câu báo nói cả hai', async () => {
  const { notices } = await whileReading([() => reply(200, { version: 3 })], (send, w) => { w.gate.down = true; return [send('container', 'C')]; });
  assert.equal(notices.at(-1), 'Chưa lưu ô shipper: Tháng đã khóa. Ô khác đã lưu nhưng không tải lại được sổ. Tải lại trang rồi kiểm tra.');
});

// Bản đang giữ thiếu ô thứ nhất nên không được mang version mới: lệnh gửi từ đó phải bị máy chủ từ chối, không ghi đè.
test('một ô đã lưu mà bản đang giữ không vá được: version đứng yên dù ô sau đã lưu', async () => {
  const { api, posts, gate } = world([2, 3].map(version => () => reply(200, { version })).concat(() => reply(409, { error: 'STALE_LEDGER' })));
  await api.read();
  gate.down = true;
  await Promise.all([api.quick('tripInfo', { trip_id: 1, field: 'carrier', value: 'A' }), api.quick('tripInfo', { trip_id: 1, field: 'shipper', value: 'B' }, { patch: put('shipper', 'B') })]);
  assert.equal((await api.quick('tripInfo', { trip_id: 1, field: 'container', value: 'C' })).status, 'stale');
  assert.deepEqual(posts.map(post => post.expected_version), [1, 2, 1]);
});

test('ô gõ lúc đang đọc lại cũng bị từ chối: câu báo vẫn nói ô đầu và đếm đủ', async () => {
  const { api, notices, results } = await whileReading([locked], send => [send('container', 'C'), send('from', 'D')]);
  assert.deepEqual(results, ['saved', 'error', 'error', 'dropped']);
  assert.equal(notices.at(-1), 'Chưa lưu ô shipper: Tháng đã khóa. 2 ô sửa sau đó cũng chưa lưu, nhập lại các ô đó.');
  assert.equal(api.snapshot().cells, undefined);
});

test('gõ lại ô bị từ chối và đã lưu, ô sau bị từ chối: câu báo nói ô sau, không nói ô đã lưu', async () => {
  const { notices, results } = await whileReading([() => reply(200, { version: 3 }), locked], send => [send('shipper', 'B2'), send('container', 'C')]);
  assert.deepEqual([results, notices.at(-1)], [['saved', 'error', 'saved', 'error'], 'Chưa lưu ô container: Tháng đã khóa.']);
});

test('gõ lại ô bị từ chối và đã lưu, nhưng ô khác trước đó chưa lưu: câu báo vẫn ở lại', async () => {
  const w = world([locked, () => reply(200, { version: 2 })]);
  await w.api.read();
  w.gate.hold = true;
  const send = (field, value) => w.api.quick('tripInfo', { trip_id: 1, field, value }, { label: `ô ${field}` });
  const first = [send('shipper', 'B'), send('container', 'C')];
  await tick();
  const again = send('shipper', 'B2');
  free();
  assert.deepEqual((await Promise.all([...first, again])).map(item => item.status), ['error', 'dropped', 'saved']);
  assert.equal(w.notices.at(-1), 'Chưa lưu ô shipper: Tháng đã khóa. 1 ô sửa sau đó cũng chưa lưu, nhập lại các ô đó.');
});

test('nút khác bấm lúc còn ô chờ sổ đọc lại: đi sau ô đó, không báo "chưa rõ kết quả"', async () => {
  let other;
  const slowly = async () => { await tick(); return reply(200, { version: 3 }); };   // nút khác tới lượt đúng lúc ô C còn đang gửi
  const { posts } = await whileReading([slowly, () => reply(200, { version: 4 })], (send, w) => {
    const sent = [send('container', 'C')];
    other = w.api.submit('tripInfo', { trip_id: 2, field: 'note', value: 'nút khác' });
    return [...sent, other.then(() => w.api.lastOutcome())];
  });
  await other;
  assert.deepEqual(posts.slice(2).map(post => post.value), ['C', 'nút khác']);
});

// Bấm Làm mới lúc mạng chậm rồi gõ phụ phí: bản sổ cũ về sau khi phụ phí đã lưu, trước lượt đọc lại. Cài bản đó thì giá gõ kế tiếp gửi
// kèm phụ phí trống, máy chủ nhận vì version của lệnh là bản mới nhất, và phụ phí vừa lưu mất.
test('bản sổ cũ hơn ô vừa lưu về muộn thì không cài', async () => {
  const { api, posts, gate } = world([() => reply(200, { version: 2 }), () => reply(200, { version: 3 })]);
  await api.read();
  gate.slow = true;
  const slow = api.read({ paint: true });
  const send = (field, value) => api.quick('tripInfo', { trip_id: 1, field, value }, { patch: put(field, value) });
  const fee = send('carrier', 'A');
  await tick();
  assert.deepEqual([posts.length, gate.waiting.length], [1, 2], 'ô đã lưu, lượt đọc cũ và lượt đọc lại đều chưa về');
  gate.waiting[0]();
  await slow;
  assert.deepEqual(api.snapshot().cells, { carrier: 'A' });
  const price = send('shipper', 'B');
  free();
  assert.deepEqual((await Promise.all([fee, price])).map(item => item.status), ['saved', 'saved']);
  assert.equal(posts.at(-1).expected_version, 2);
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

// Bản đang hiện còn vá theo lệnh máy chủ không nhận thì lệnh sau (giá kèm phụ phí) gửi luôn số đó đi.
test('ô bị từ chối và sổ không đọc lại được: ô đó về số cũ, ô đã lưu trước đó còn nguyên, lệnh sau không bị chặn', async () => {
  const { api, posts, gate } = world([() => reply(200, { version: 2 }), () => { gate.down = true; return reply(409, { error: 'MONTH_LOCKED', message: 'Tháng đã khóa.' }); }, () => reply(200, { version: 3 })]);
  await api.read();
  const send = (field, value) => api.quick('tripInfo', { trip_id: 1, field, value }, { patch: put(field, value) });
  const done = [send('carrier', 'A'), send('shipper', 'B'), send('container', 'C')];
  assert.deepEqual(api.snapshot().cells, { carrier: 'A', shipper: 'B', container: 'C' }, 'ô vừa gõ hiện ngay');
  assert.deepEqual((await Promise.all(done)).map(item => item.status), ['saved', 'error', 'dropped']);
  assert.deepEqual(api.snapshot(), { ...ledger(2), cells: { carrier: 'A' } }, 'sổ và version đi cùng nhau: đã có ô vừa lưu');
  assert.equal((await send('shipper', 'B')).status, 'saved');
  assert.equal(posts.length, 3);
  assert.equal(posts.at(-1).expected_version, 2);
});

test('ô đã lưu mà máy chủ không trả version, sổ không đọc lại được: ô đã lưu còn nguyên, ô sau chưa gửi về số cũ', async () => {
  const { api, posts, gate } = world([() => { gate.down = true; return reply(200, {}); }]);
  await api.read();
  const done = ['carrier', 'shipper'].map(field => api.quick('tripInfo', { trip_id: 1, field, value: 'A' }, { patch: put(field, 'A') }));
  assert.deepEqual((await Promise.all(done)).map(item => item.status), ['saved', 'dropped']);
  assert.deepEqual(api.snapshot(), { ...ledger(1), cells: { carrier: 'A' } });
  assert.equal(posts.length, 1);
});
