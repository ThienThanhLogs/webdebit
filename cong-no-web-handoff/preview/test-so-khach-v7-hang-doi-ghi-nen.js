// Soát 5/12/2026 (J1): hàng đợi ghi nền của Sổ khách (api.quick, NHAP-NHANH-01) không để lệnh nằm trong hàng đợi không ai chạy.
// Máy chủ giả trả lời theo thứ tự lệnh POST; dữ liệu bịa.
const { afterEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { create, idle } = require('./so-khach-v7-api.js');

const reply = (status, body) => ({ ok: status === 200, status, json: async () => body });
const ledger = (version, trips = [], legacy_rows = [], receipts = []) => ({ status: 'active', receipts, customer_id: 7, version, months: [], trips, legacy_rows, total_outstanding_vnd: '10' });
// `answers`: câu trả lời cho từng lệnh POST theo thứ tự; sổ giả lên version theo câu trả lời nhận. `gate`: slow là đọc sổ ngay nhưng trả
// về khi test gọi waiting[i](), hold là chưa đọc sổ tới khi free(), down: lượt đọc lỗi, version, trips và legacy: sổ giả đang có.
let free = () => {};
afterEach(() => free());   // test đỏ giữa chừng thì lượt đọc còn giữ làm idle() của test sau chờ mãi
function world(answers, onSnapshot, onPatched) {
  const posts = [], notices = [], waiting = [], gate = { hold: false, slow: false, down: false, version: 1, trips: [], legacy: [], waiting };
  const wait = () => new Promise(resolve => waiting.push(resolve));
  free = () => { gate.hold = gate.slow = false; waiting.splice(0).forEach(done => done()); };
  const urls = [], pauses = [];
  let keys = 0;
  const api = create({ customerId: 7, onSnapshot, onPatched, key: () => `j1-key-${keys++}`, onNotice: text => notices.push(text), pause: async ms => { pauses.push(ms); },
    fetcher: async (url, options) => {
      if (options?.method === 'POST') {
        urls.push(url);
        posts.push(JSON.parse(options.body));
        const answer = await answers.shift()();
        if (answer.ok) gate.version = Math.max(gate.version, (await answer.json()).version ?? gate.version + 1);   // sổ không bao giờ lùi phiên bản
        return answer;
      }
      const early = ledger(gate.version, gate.trips, gate.legacy, gate.receipts);
      if (gate.slow) { await wait(); return reply(200, early); }
      if (gate.hold) await wait();
      return gate.down ? reply(503, { error: 'UNAVAILABLE' }) : reply(200, ledger(gate.version, gate.trips, gate.legacy, gate.receipts));
    } });
  return { api, posts, notices, gate, urls, pauses };
}

// Màn chưa vẽ bản đọc lại (đang gõ dở ô kế): dòng người khác vừa đổi thì từ chối, dòng chỉ mình vừa sửa thì nhận, kể cả lệnh không vá được sổ
// (patch trả null) nên bản đang giữ còn số cũ của chính mình.
for (const [how, more] of [['ô trước lưu xong', []], ['ô sau nó bị từ chối', [() => reply(409, { error: 'MONTH_LOCKED', message: 'Tháng đã khóa.' })]]])
  for (const patch of [null, data => ({ ...data, trips: data.trips.map(row => (row.id === 1 ? { ...row, carrier: 'A' } : row)) })])
    for (const colleague of [false, true])
      test(`${how}, lệnh ${patch ? 'vá được' : 'không vá được'} sổ, ${colleague ? 'người khác vừa đổi dòng 2: chỉ dòng 2 bị từ chối' : 'không ai khác ghi: dòng 2 vẫn nhận'}`, async () => {
        const w = world([() => reply(200, { version: 2 }), ...more, () => reply(200, { version: colleague ? 4 : 3 })], undefined, () => {});   // màn không vẽ lần nào
        w.gate.trips = [{ id: 1, carrier: 'cũ' }, { id: 2, carrier: 'cũ' }];
        await w.api.read();
        w.gate.hold = true;
        const send = (trip_id, field, value, fix = null) => w.api.quick('tripInfo', { trip_id, field, value }, { patch: fix, label: `ô ${field}` });
        const first = [send(1, 'carrier', 'A', patch), ...more.map(() => send(1, 'shipper', 'S'))];
        await tick();
        w.gate.trips = [{ id: 1, carrier: 'A' }, { id: 2, carrier: colleague ? 'của họ' : 'cũ' }];
        if (colleague) w.gate.version = 3;
        free();
        await Promise.all(first);
        await idle();
        const two = await send(2, 'origin', 'B');
        assert.equal(two.status, colleague ? 'stale' : 'saved');
      });
for (const refusedNext of [false, true]) test(`lệnh không vá được sổ đã lưu${refusedNext ? ', ô kế bị từ chối' : ''}, không ai khác ghi, màn chưa vẽ: sửa tiếp chính dòng đó vẫn nhận`, async () => {
  const w = world([() => reply(200, { version: 2 }), ...refusedNext ? [() => reply(409, { error: 'MONTH_LOCKED', message: 'Tháng đã khóa.' })] : [], () => reply(200, { version: 3 })], undefined, () => {});
  w.gate.trips = [{ id: 1, carrier: 'cũ' }];
  await w.api.read();
  w.gate.hold = true;
  const send = (field, value) => w.api.quick('tripInfo', { trip_id: 1, field, value }, { patch: () => null, label: `ô ${field}` });
  const first = [send('carrier', 'A'), ...refusedNext ? [send('shipper', 'S')] : []];
  await tick();
  w.gate.trips = [{ id: 1, carrier: 'A' }];
  free();
  await Promise.all(first);
  await idle();
  assert.equal((await send('origin', 'B')).status, 'saved');
  assert.deepEqual(w.posts.at(-1).expected_version, 2);
});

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
  assert.equal(notices.at(-1), 'Chưa lưu ô shipper: Tháng đã khóa.', 'ô khác lưu được, ô shipper vẫn chưa');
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
test('sổ đọc về do người khác vừa đổi: ô của dòng không đổi vẫn gửi, ô của dòng đã đổi thì không, câu báo nêu cả ô đó', async () => {
  const { posts, notices, results } = await whileOthersEdit([10, 11].map(version => () => reply(200, { version })), { trips: two }, { trips: other },
    api => [api.quick('price', { trip_id: 2, unit_price_vnd: '7', other_fee_vnd: null }, { label: 'giá 2' }), api.quick('price', { trip_id: 1, unit_price_vnd: '8', other_fee_vnd: null }),
      api.quick('feeSet', { target: { trip_id: 1 }, fee_type_id: 1, amount_vnd: '9' }), api.quick('feeVoid', { fee_line_ids: [3] }, { label: 'xóa phí' })]);
  assert.deepEqual(results, ['error', 'dropped', 'saved', 'saved', 'dropped']);
  assert.deepEqual(posts.slice(1).map(post => [post.unit_price_vnd ?? post.amount_vnd, post.expected_version]), [['8', 9], ['9', 10]]);
  assert.equal(notices.at(-1), 'Chưa lưu ô shipper: Tháng đã khóa. Chưa lưu giá 2 (7 đ), xóa phí: nhập lại các ô đó.');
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
    queue => [queue.quick('feeVoid', { fee_line_ids: [3] }, { label: 'xóa phí' }), queue.quick('price', { trip_id: 1, unit_price_vnd: '8', other_fee_vnd: null }, { label: 'giá 1' })]);
  assert.deepEqual([results, posts.length, api.lastOutcome().status], [['error', 'dropped', 'dropped'], 1, 'error']);
  assert.equal(notices.at(-1), 'Chưa lưu ô shipper: Tháng đã khóa. Chưa lưu xóa phí, giá 1 (8 đ): nhập lại các ô đó.');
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
  assert.equal(notices.at(-1), 'Chưa lưu Lưu bãi của DEMU1 (9 đ): Tháng đã khóa.');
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

test('ô gõ lúc đang đọc lại cũng bị từ chối: câu báo nêu đủ ba ô', async () => {
  const { api, notices, results } = await whileReading([locked], send => [send('container', 'C'), send('from', 'D')]);
  assert.deepEqual(results, ['saved', 'error', 'error', 'dropped']);
  assert.equal(notices.at(-1), 'Chưa lưu ô shipper, ô container: Tháng đã khóa. Chưa lưu ô from: nhập lại ô đó.');
  assert.equal(api.snapshot().cells, undefined);
});

test('gõ lại ô bị từ chối và đã lưu, ô sau bị từ chối: câu báo nói ô sau, không nói ô đã lưu', async () => {
  const { notices, results } = await whileReading([() => reply(200, { version: 3 }), locked], send => [send('shipper', 'B2'), send('container', 'C')]);
  assert.deepEqual([results, notices.at(-1)], [['saved', 'error', 'saved', 'error'], 'Chưa lưu ô container: Tháng đã khóa.']);
});

test('gõ lại ô bị từ chối và đã lưu, nhưng ô bị bỏ theo nó thì chưa: câu báo chỉ còn nói ô bị bỏ', async () => {
  const w = world([locked, () => reply(200, { version: 2 })]);
  await w.api.read();
  w.gate.hold = true;
  const send = (field, value) => w.api.quick('tripInfo', { trip_id: 1, field, value }, { label: `ô ${field}` });
  const first = [send('shipper', 'B'), send('container', 'C')];
  await tick();
  const again = send('shipper', 'B2');
  free();
  assert.deepEqual((await Promise.all([...first, again])).map(item => item.status), ['error', 'dropped', 'saved']);
  assert.equal(w.notices.at(-1), 'Chưa lưu ô container: nhập lại ô đó.');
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

// ---- HANG-DOI-GIU-SO-01: không mất số vừa gõ, không gửi hai lần, không gửi trên sổ người dùng chưa xem ----
const ok = version => () => reply(200, { version });
const staleAnswer = () => reply(409, { error: 'STALE_LEDGER' });
const busyAnswer = () => reply(503, { error: 'DB_BUSY', message: 'Sổ đang bận.' });
const cut = () => { throw Error('mất mạng'); };
const later = () => { let open; const held = new Promise(done => { open = done; }); return { open, then: answer => async () => { await held; return answer(); } }; };
const cell = (api, trip_id, value, field = 'carrier') => api.quick('tripInfo', { trip_id, field, value }, { label: `ô ${field} ${trip_id}`, patch: put(`${field}${trip_id}`, value) });
const adjust = api => api.submit('monthAdjust', { debt_month: '2026-09-01', amount_vnd: '5', note: '' });
const three = [1, 2, 3].map(id => ({ id, unit_price_vnd: '5' }));

test('câu "Chưa lưu" qua các lượt ghi sau: ô khác lưu thì ở lại, gõ lại đúng ô và lưu được thì mất', async () => {
  const w = world([locked, ok(2), ok(3), ok(4)]);
  await w.api.read();
  await cell(w.api, 1, 'A');
  await cell(w.api, 2, 'B');
  assert.deepEqual([w.api.notSaved(), w.notices.at(-1)], Array(2).fill('Chưa lưu ô carrier 1: Tháng đã khóa.'));
  await adjust(w.api);
  assert.equal(w.api.notSaved(), 'Chưa lưu ô carrier 1: Tháng đã khóa.', 'lệnh khác lưu được cũng không xóa');
  await cell(w.api, 1, 'A2');
  assert.deepEqual([w.api.notSaved(), w.notices.at(-1)], ['', 'Đã lưu.']);
});

test('hai ô bị từ chối ở hai lượt: câu báo nói cả hai, lưu được ô nào thì bỏ câu của ô đó', async () => {
  const w = world([locked, locked, ok(2), ok(3)]);
  await w.api.read();
  await cell(w.api, 1, 'A');
  await cell(w.api, 2, 'B');
  assert.equal(w.notices.at(-1), 'Chưa lưu ô carrier 1, ô carrier 2: Tháng đã khóa.');
  await cell(w.api, 1, 'A2');
  assert.equal(w.notices.at(-1), 'Chưa lưu ô carrier 2: Tháng đã khóa.');
  w.api.forgetNotSaved();   // bấm ×
  await cell(w.api, 3, 'C');
  assert.equal(w.notices.at(-1), 'Đã lưu.');
});

test('gõ lại đủ các ô chưa lưu thì câu báo mất; giá dán đè đúng ô cũng là gõ lại', async () => {
  const w = world([locked, ok(2), ok(3)]);
  await w.api.read();
  const price = trip_id => ({ trip_id, unit_price_vnd: '7', other_fee_vnd: null });
  await Promise.all([1, 2].map(id => w.api.quick('price', price(id), { label: `giá ${id}` })));
  assert.equal(w.notices.at(-1), 'Chưa lưu giá 1 (7 đ): Tháng đã khóa. Chưa lưu giá 2 (7 đ): nhập lại ô đó.');
  await w.api.submitSeries('price', [price(1), price(2)]);
  assert.deepEqual([w.api.notSaved(), w.notices.at(-1)], ['', 'Đã ghi 2 giá.']);
});

test('máy chủ bận: gửi lại y nguyên thân và khóa, có hạn lượt; rồi giữ cả hàng đợi chờ Thử lại', async () => {
  const w = world([busyAnswer, busyAnswer, busyAnswer, ok(2), ok(3)]);
  await w.api.read();
  const typed = [cell(w.api, 1, 'A'), cell(w.api, 2, 'B')];
  await tick();
  assert.deepEqual([w.posts.length, w.pauses.length], [3, 2]);
  assert.ok(w.pauses.every(ms => ms >= 1000));
  assert.deepEqual(w.posts[2], w.posts[0], 'cùng khóa, cùng phiên bản, cùng nội dung');
  assert.deepEqual([w.api.hasPending(), w.api.saving(), w.api.snapshot().cells], [true, false, { carrier1: 'A', carrier2: 'B' }]);
  assert.match(w.notices.at(-1), /^Sổ đang bận.*Thử lại\.$/);
  await w.api.retry();
  assert.deepEqual((await Promise.all(typed)).map(item => item.status), ['saved', 'saved']);
  assert.deepEqual(w.posts.slice(3).map(post => [post.value, post.expected_version]), [['A', 1], ['B', 2]]);
  assert.equal(w.posts[3].idempotency_key, w.posts[0].idempotency_key);
});

test('chỉ DB_BUSY được tự gửi lại: DB_UNAVAILABLE, lỗi 500, mất mạng thì không', async () => {
  for (const answer of [() => reply(503, { error: 'DB_UNAVAILABLE', message: 'x' }), () => reply(500, { error: 'INTERNAL', message: 'x' }), () => reply(503, { error: 'RESULT_UNKNOWN' }), cut]) {
    const w = world([answer]);
    await w.api.read();
    cell(w.api, 1, 'A');
    await tick();
    assert.deepEqual([w.posts.length, w.pauses], [1, []]);
  }
});

test('chuỗi giá đã dán gặp máy chủ bận: gửi lại rồi ghi nốt, không giá nào bị bỏ', async () => {
  const w = world([ok(2), busyAnswer, busyAnswer, busyAnswer, ok(3)]);
  await w.api.read();
  const list = [1, 2].map(trip_id => ({ trip_id, unit_price_vnd: '7', other_fee_vnd: null }));
  assert.equal((await w.api.submitSeries('price', list)).status, 'unknown');
  await w.api.retry();
  assert.deepEqual([w.api.lastOutcome(), new Set(w.posts.slice(1).map(post => JSON.stringify(post))).size], [{ status: 'saved', done: 2, total: 2 }, 1]);
});

// Lượt đầu mất mạng nên có thể đã ghi. Thử lại mà máy chủ bận thì vẫn chưa biết: bỏ khóa cũ là lần gõ sau ghi thành hai khoản.
test('lệnh chưa rõ kết quả, Thử lại đúng lúc máy chủ bận: vẫn giữ khóa cũ', async () => {
  const w = world([cut, busyAnswer, busyAnswer, busyAnswer, ok(2)]);
  await w.api.read();
  await adjust(w.api);
  await w.api.retry();
  assert.deepEqual([w.api.hasPending(), w.api.lastOutcome().status], [true, 'unknown']);
  await assert.rejects(adjust(w.api), /chưa rõ kết quả/);
  await w.api.retry();
  assert.deepEqual([w.api.hasPending(), new Set(w.posts.map(post => post.idempotency_key)).size], [false, 1]);
});

const BLOCKS = {
  'điều chỉnh cả tháng': api => adjust(api),
  'chuỗi giá đã dán': api => api.submitSeries('price', [{ trip_id: 9, unit_price_vnd: '7', other_fee_vnd: null }]),
  'cấn trừ': api => api.submitOffset('offset', { source_customer_id: 8, source_version: 4, date: '2026-09-01', amount_vnd: '5' }),
};
for (const [name, start] of Object.entries(BLOCKS)) {
  const saved = version => () => reply(200, name === 'cấn trừ' ? { version, source_customer_id: 8, source_version: 5, target_version: version } : { version });
  test(`đang ghi ${name}: ô gõ thêm được nhận, đi sau lệnh đó với phiên bản nó để lại; người gửi lệnh vẫn đọc đúng kết quả của mình`, async () => {
    const hold = later(), w = world([hold.then(saved(2)), ok(3), ok(4)]);
    Object.assign(w.gate, { trips: three });
    await w.api.read();
    const main = start(w.api).then(() => w.api.lastOutcome());
    const typed = [cell(w.api, 1, 'A'), cell(w.api, 2, 'B')];
    await tick();
    assert.deepEqual([w.posts.length, w.api.hasPending() || w.api.saving(), w.api.snapshot().cells], [1, true, { carrier1: 'A', carrier2: 'B' }], 'rời trang lúc này vẫn được hỏi');
    hold.open();
    assert.equal((await main).status, 'saved');
    assert.deepEqual((await Promise.all(typed)).map(item => item.status), ['saved', 'saved']);
    await idle();
    assert.deepEqual(w.posts.slice(1).map(post => [post.value, post.expected_version]), [['A', 2], ['B', 3]]);
    assert.deepEqual([w.api.hasPending(), w.api.saving()], [false, false]);
  });
  test(`${name} mất mạng: ô gõ trước và sau đó chờ Thử lại, đi sau lệnh ấy, không lệnh nào gửi hai lần dưới khóa khác`, async () => {
    const w = world([cut, saved(2), ok(3), ok(4)]);
    Object.assign(w.gate, { trips: three });
    await w.api.read();
    const main = start(w.api), first = cell(w.api, 1, 'A');
    await main;
    const second = cell(w.api, 2, 'B');
    await tick();
    assert.deepEqual([w.posts.length, w.api.hasPending(), w.api.saving()], [1, true, false]);
    await Promise.all([w.api.retry(), w.api.retry()]);   // bấm Thử lại hai lần
    assert.deepEqual((await Promise.all([first, second])).map(item => item.status), ['saved', 'saved']);
    await idle();
    assert.deepEqual([w.posts.length, w.posts[1]], [4, w.posts[0]]);
    assert.deepEqual(w.posts.slice(2).map(post => [post.value, post.expected_version]), [['A', 2], ['B', 3]]);
  });
}

test('lệnh chặn bị từ chối, sổ không ai đổi: các ô gõ trong lúc đó vẫn được ghi, câu từ chối không bị "Đã lưu." thay', async () => {
  const hold = later(), w = world([hold.then(locked), ok(2)]);
  await w.api.read();
  const main = adjust(w.api), typed = cell(w.api, 1, 'A');
  hold.open();
  await main;
  assert.equal((await typed).status, 'saved');
  await idle();
  assert.equal(w.notices.at(-1), 'Tháng đã khóa.');
});

test('lệnh chặn bị từ chối vì người khác đổi sổ: ô của dòng còn y nguyên vẫn ghi, ô của dòng đã đổi thì không và có câu báo', async () => {
  const hold = later(), w = world([hold.then(staleAnswer), ok(10)]);
  w.gate.trips = two;
  await w.api.read();
  const main = adjust(w.api), typed = [cell(w.api, 2, 'B'), cell(w.api, 1, 'A')];
  Object.assign(w.gate, { version: 9, trips: other });
  hold.open();
  await main;
  assert.deepEqual((await Promise.all(typed)).map(item => item.status), ['dropped', 'saved']);
  await idle();
  assert.deepEqual(w.posts.slice(1).map(post => [post.value, post.expected_version]), [['A', 9]]);
  assert.match(w.api.notSaved(), /^Chưa lưu ô carrier 2: Sổ vừa thay đổi/);
});

// Lệnh chặn chưa rõ kết quả, một ô chờ sau nó, người khác đổi sổ, rồi màn đọc lại sổ trước khi bấm Thử lại (hộp Xóa chuyến, khung phụ phí PS…):
// bản đang giữ đã mới, nhưng người gõ thì gõ trên bản cũ. So phiên bản với bản đang giữ là không thấy gì khác và ghi đè.
const noDb = () => reply(503, { error: 'DB_UNAVAILABLE', message: 'Sổ tạm thời không truy cập được.' });
const typePlain = (api, id, amount) => api.quick('price', { trip_id: id, unit_price_vnd: amount, other_fee_vnd: null }, { label: `giá ${id}`, patch: setPrice(id, amount, null) });
async function rereadThenRetry(start, answers, { trips = other, version = 2, then = () => [], turns = 1, down = false } = {}) {
  const w = world([cut, ...answers]);
  w.gate.trips = two;
  await w.api.read();
  await start(w.api);
  const typed = [typePlain(w.api, 2, '9')];
  Object.assign(w.gate, { version, trips });
  await w.api.read();
  typed.push(...then(w.api));
  w.gate.down = down;
  for (let turn = 0; turn < turns; turn += 1) await w.api.retry();
  const results = await Promise.all(typed.map(item => Promise.race([item.then(done => done.status), new Promise(done => { setTimeout(done, 200, 'còn chờ'); })])));
  await idle();
  const sent = w.posts.slice(1 + turns).map(post => [post.trip_id, post.unit_price_vnd, post.expected_version]);
  return { ...w, results, sent, said: w.api.notSaved() };
}
for (const [name, start] of Object.entries(BLOCKS)) {
  const saved = version => () => reply(200, name === 'cấn trừ' ? { version, source_customer_id: 8, source_version: 5, target_version: version } : { version });
  for (const [ending, answers, options] of [
    ['bị từ chối vì sổ đã đổi', [staleAnswer], {}],
    ['bị từ chối vì lý do khác', [locked], {}],
    ['bị từ chối, sổ không đọc lại được', [staleAnswer], { down: true }],
    ['gặp sổ không truy cập được hai lần rồi bị từ chối', [noDb, noDb, staleAnswer], { turns: 3 }],
    ['hóa ra đã lưu từ lượt đầu', [saved(2)], { version: 3 }],
    ['hóa ra đã lưu từ lượt đầu, sổ không đọc lại được', [saved(2)], { version: 3, down: true }],
  ]) test(`${name} mất mạng, người khác đổi giá chuyến 2, màn đọc lại sổ, Thử lại ${ending}: giá chuyến 2 gõ trước đó không ghi đè`, async () => {
    const { results, sent, said } = await rereadThenRetry(start, answers, options);
    assert.deepEqual([results, sent], [['dropped'], []]);
    assert.match(said, /Chưa lưu giá 2 \(9 đ\): Sổ vừa thay đổi/);
  });
  test(`${name} mất mạng, người khác đổi chuyến khác, màn đọc lại sổ, Thử lại bị từ chối: giá chuyến 2 vẫn ghi`, async () => {
    const { results, sent, said } = await rereadThenRetry(start, [staleAnswer, ok(3)], { trips: [{ id: 1, unit_price_vnd: '6' }, two[1]] });
    assert.deepEqual([results, sent], [['saved'], [[2, '9', 2]]]);
    assert.doesNotMatch(said, /giá 2/);
  });
}
test('phụ phí của chuyến 2 đã lưu mà mất trả lời, màn đọc lại sổ rồi Thử lại: dòng khác lúc gõ chỉ vì chính lệnh đó, giá chuyến 2 vẫn ghi', async () => {
  const { results, posts, said } = await rereadThenRetry(api => api.submit('feeAdd', { targets: [{ trip_id: 2 }], fee_type_id: 1, amount_vnd: '4', note: '' }),
    [ok(2), ok(3)], { trips: [two[0], { ...two[1], other_fee_vnd: '4', fee_lines: [{ id: 71, fee_type_id: 1, amount_vnd: '4', note: null }] }] });
  assert.deepEqual([results, posts.slice(2).map(post => [post.unit_price_vnd, post.other_fee_vnd, post.expected_version]), said], [['saved'], [['9', '4', 2]], '']);
});
test('đang ghi điều chỉnh mà xóa khoản phí rồi gõ giá, điều chỉnh bị từ chối, sổ không ai đổi: cả hai vẫn được ghi', async () => {
  const hold = later(), w = world([hold.then(locked), ok(2), ok(3)]);
  w.gate.trips = two;
  await w.api.read();
  const main = adjust(w.api), typed = [w.api.quick('feeVoid', { fee_line_ids: [3] }, { label: 'xóa phí' }), typePlain(w.api, 1, '8')];
  hold.open();
  await main;
  assert.deepEqual([(await Promise.all(typed)).map(item => item.status), w.api.notSaved()], [['saved', 'saved'], '']);
  await idle();
});
test('ô đã lưu mà sổ đọc lại hỏng, lượt đọc sau về đúng phiên bản đó trong lúc màn hoãn vẽ: số khác chỉ vì máy chủ tính lại, không phải người khác đổi', async () => {
  const w = world([ok(2), ok(3)], () => w.waits);
  w.gate.trips = two;
  await w.api.read();
  w.gate.down = true;
  await typePlain(w.api, 1, '8');
  await idle();
  Object.assign(w.gate, { down: false, trips: [{ id: 1, unit_price_vnd: '8', amount_vnd: '8' }, two[1]] });
  w.waits = true;
  await w.api.read();
  assert.equal((await typePlain(w.api, 1, '9')).status, 'saved');
  await idle();
});
test('lệnh chặn bị từ chối, sổ vừa đọc lại mà ô chờ chưa được gửi: lệnh nữa bấm lúc đó không đi, giá chuyến 2 không ghi đè số người khác', async () => {
  let second = null;
  const w = world([staleAnswer], data => { if (data.version === 9) second ??= adjust(w.api).catch(error => error.message); });
  w.gate.trips = two;
  await w.api.read();
  w.gate.hold = true;
  const main = adjust(w.api);
  await tick();
  const typed = typePlain(w.api, 2, '9');
  Object.assign(w.gate, { version: 9, trips: other });
  free();
  await main;
  assert.equal(await second, 'Thao tác trước còn đang lưu. Chờ xong rồi bấm lại.');
  assert.equal((await Promise.race([typed, tick().then(tick)]))?.status, 'dropped');
  await idle();
  assert.equal(w.posts.length, 1);
});
// Ô không đứng sau lệnh nào thì không được mượn lệnh cũ để nói "sổ chỉ đổi vì lệnh của mình": giá gõ lúc màn chưa thấy khoản phí gửi kèm phụ phí
// trống, và máy chủ xóa khoản đó.
test('khoản phí của chuyến 2 đã lưu mà sổ không đọc lại được, giá chuyến 1 bị từ chối, gõ giá chuyến 2 lúc sổ đang đọc lại: không gửi, khoản phí còn', async () => {
  const w = world([ok(2), staleAnswer, ok(3)]);
  w.gate.trips = two;
  await w.api.read();
  w.gate.down = true;
  await w.api.submit('feeAdd', { targets: [{ trip_id: 2 }], fee_type_id: 1, amount_vnd: '4', note: null });
  Object.assign(w.gate, { down: false, hold: true, trips: [two[0], { ...two[1], other_fee_vnd: '4', fee_lines: [{ id: 71, fee_type_id: 1, amount_vnd: '4', note: null }] }] });
  const first = typePlain(w.api, 1, '8');
  await tick();
  const second = typePlain(w.api, 2, '9');
  free();
  assert.deepEqual([(await first).status, (await second).status], ['stale', 'dropped']);
  await idle();
  assert.deepEqual(w.posts.slice(1).map(post => post.trip_id), [1]);
  assert.match(w.api.notSaved(), /giá 2 \(9 đ\)/);
});
// Máy chủ hôm nay luôn trả phiên bản. Thiếu thì sổ đọc lại giữa hàng đợi, và các ô còn chờ cũng phải xét như mọi lần đọc lại khác.
test('ô đầu lưu xong mà trả lời không có phiên bản, sổ đọc lại kèm giá người khác vừa đổi: ô chờ của dòng đó không ghi đè, ô của dòng khác vẫn ghi', async () => {
  const hold = later(), w = world([hold.then(() => reply(200, {})), ok(5)]);
  w.gate.trips = [...two, { id: 3, unit_price_vnd: '5' }];
  await w.api.read();
  const typed = [cell(w.api, 1, 'A'), typePlain(w.api, 2, '9'), typePlain(w.api, 3, '7')];
  Object.assign(w.gate, { version: 3, trips: [...other, { id: 3, unit_price_vnd: '5' }] });
  hold.open();
  assert.deepEqual((await Promise.all(typed)).map(item => item.status), ['saved', 'dropped', 'saved']);
  await idle();
  assert.deepEqual(w.posts.slice(1).map(post => [post.trip_id, post.expected_version]), [[3, 4]]);
  assert.match(w.api.notSaved(), /^Chưa lưu giá 2 \(9 đ\): Sổ vừa thay đổi/);
});
// Thử lại chỉ cho biết ô đã lưu từ trước. Số người khác ghi sau đó mới hơn, bản đang giữ đã có: vá số cũ đè lên thì màn hiện số cũ dưới phiên bản mới.
test('giá chuyến 2 đã lưu mà mất trả lời, người khác đổi tiếp, màn đọc lại sổ rồi Thử lại: màn vẫn hiện số người khác ghi sau', async () => {
  const shown = [], w = world([cut, ok(2), staleAnswer]);
  w.gate.trips = two;
  await w.api.read();
  const typed = [typePlain(w.api, 2, '9'), cell(w.api, 1, 'A')];
  await tick();
  Object.assign(w.gate, { version: 3, trips: other });
  await w.api.read();
  w.gate.hold = true;   // ô sau bị từ chối, sổ đang đọc lại: lúc này gõ tiếp là gõ trên số đang hiện
  const retried = w.api.retry();
  await tick();
  shown.push(w.api.snapshot().trips[1].unit_price_vnd, w.api.snapshot().version);
  free();
  await retried;
  await idle();
  assert.deepEqual([shown, (await Promise.all(typed)).map(item => item.status)], [['6', 3], ['saved', 'stale']]);
});
test('giá chuyến 2 đã lưu mà mất trả lời, người khác đổi tiếp, màn đọc lại sổ, Thử lại xong mà sổ không đọc lại được: màn hiện số người khác, không che', async () => {
  const w = world([cut, ok(2)]);
  w.gate.trips = two;
  await w.api.read();
  const typed = typePlain(w.api, 2, '9');
  await tick();
  Object.assign(w.gate, { version: 3, trips: other });
  await w.api.read();
  w.gate.down = true;
  await w.api.retry();
  assert.equal((await typed).status, 'saved');
  await idle();
  assert.deepEqual([w.api.snapshot().trips[1].unit_price_vnd, w.api.snapshot().version], ['6', 3]);
  assert.match(w.notices.at(-1), /không tải lại được sổ/);
});
// Ô đầu của chuyến 2 còn che số người khác vừa ghi, nên số gõ sau đó cũng gõ mà chưa thấy số ấy, dù lúc đó bản đang giữ đã mới.
test('hai ô chờ của cùng một chuyến, một ô gõ trước và một ô gõ sau khi màn đọc lại sổ: bỏ cả hai, nêu đủ tên; ô của chuyến khác vẫn ghi', async () => {
  const { results, sent, posts, said } = await rereadThenRetry(BLOCKS['điều chỉnh cả tháng'], [staleAnswer, ok(3)],
    { then: api => [typePlain(api, 2, '10'), cell(api, 2, 'B'), cell(api, 1, 'A')] });
  assert.deepEqual([results, sent.length, posts[2].value], [['dropped', 'dropped', 'dropped', 'saved'], 1, 'A']);
  assert.match(said, /Chưa lưu giá 2 \(9 đ\): Sổ vừa thay đổi.* Chưa lưu giá 2 \(10 đ\), ô carrier 2: nhập lại các ô đó\.$/);
});

test('chuỗi giá dừng giữa chừng: câu "Ghi được …" còn sau khi ô khác lưu được', async () => {
  const w = world([ok(2), locked, ok(3)]);
  await w.api.read();
  await w.api.submitSeries('price', [1, 2].map(trip_id => ({ trip_id, unit_price_vnd: '7', other_fee_vnd: null })));
  await cell(w.api, 3, 'C');
  assert.match(w.notices.at(-1), /^Ghi được 1\/2 giá rồi dừng/);
});

// Mọi lệnh phải chờ hàng đợi ghi nền: bấm lúc ô trước còn đang gửi.
const WAITERS = {
  submit: api => adjust(api).then(() => api.lastOutcome().status),
  submitSeries: api => api.submitSeries('price', [{ trip_id: 2, unit_price_vnd: '7', other_fee_vnd: null }]).then(done => done.status),
  submitOffset: api => api.submitOffset('offset', { source_customer_id: 8, source_version: 4, date: '2026-09-01', amount_vnd: '5' }).then(done => done.status),
  submitCatalog: api => api.submitCatalog('feeTypeAdd', { name: 'Phí mẫu', kind: 'service' }).then(done => done.status),
  previewDelete: api => api.previewDelete([{ kind: 'trip', id: 2 }]).then(() => 'saved', error => (error.code === 'STALE_LEDGER' ? 'stale' : error.message)),
};
for (const [name, press] of Object.entries(WAITERS)) {
  const after = async (first, change = {}) => {
    const hold = later(), w = world([hold.then(first), () => reply(200, { version: 11, months: [] })]);
    w.gate.trips = two;
    await w.api.read();
    const typed = cell(w.api, 1, 'A'), pressed = press(w.api);
    Object.assign(w.gate, change);
    hold.open();
    const [, status] = await Promise.all([typed, pressed]);
    await idle();
    return [status, w.posts.length, w.api.notSaved()];
  };
  test(`${name} chờ ô đang ghi: ô đó bị từ chối vì người khác đổi sổ thì không gửi`, async () => {
    const [status, sent, notSaved] = await after(staleAnswer, { version: 9, trips: other });
    assert.deepEqual([status, sent], ['stale', 1]);
    assert.match(notSaved, /^Chưa lưu ô carrier 1: Sổ vừa thay đổi/);
  });
  test(`${name} chờ ô đang ghi: ô đó bị từ chối vì lý do khác mà người khác cũng vừa đổi sổ thì không gửi`, async () => {
    assert.deepEqual((await after(locked, { version: 9, trips: other })).slice(0, 2), ['stale', 1]);
  });
  test(`${name} chờ ô đang ghi: ô đó bị từ chối vì lý do khác, sổ không ai đổi thì vẫn gửi`, async () => {
    assert.equal((await after(locked))[1], 2);
  });
}

// Lệnh chặn vừa bị từ chối, sổ còn đang đọc lại, một ô còn chờ: màn đang có số chưa lưu. Lệnh nào đi lúc này mà lấy số từ màn là ghi luôn số đó.
async function whileHeld(press) {
  const w = world([staleAnswer, () => reply(200, { version: 11, months: [] }), ok(12)]);
  w.gate.trips = [two[0], priced(2, null)];
  await w.api.read();
  const main = adjust(w.api), fee = w.api.quick('feeSet', { target: { trip_id: 2 }, fee_type_id: 1, amount_vnd: '4' }, { label: 'Neo', patch: setPrice(2, '5', '4') });
  Object.assign(w.gate, { version: 9, trips: [two[0], priced(2, '6')], slow: true });
  await tick();
  w.gate.slow = false;
  await w.api.read();   // lượt đọc khác về trước lượt của lệnh bị từ chối
  assert.equal(w.api.snapshot().trips[1].other_fee_vnd, '4', 'màn có khoản chưa lưu');
  const pressed = press(w.api).catch(error => error.message);
  await tick();
  const early = w.posts.length;
  free();
  const said = await pressed;
  await main;
  assert.deepEqual([early, (await fee).status], [1, 'dropped']);
  await idle();
  return { ...w, said };
}
for (const [name, press] of Object.entries({ ...WAITERS,
  'dán giá kèm phụ phí của màn': api => api.submitSeries('price', () => [{ trip_id: 2, unit_price_vnd: '7', other_fee_vnd: api.snapshot().trips[1].other_fee_vnd }]).then(done => done.status) })) {
  test(`${name} lúc lệnh trước vừa bị từ chối, sổ chưa đọc xong và còn ô chờ: chưa gửi gì`, async () => {
    const { posts, said } = await whileHeld(press);
    // Tính thử chỉ đọc: chờ sổ đọc xong, rồi báo sổ đổi để hộp hỏi vẽ lại các dòng.
    assert.deepEqual([said, posts.length], [name === 'previewDelete' ? 'stale' : 'Thao tác trước còn đang lưu. Chờ xong rồi bấm lại.', 1]);
  });
}
test('tính thử lúc lệnh khác đang gửi: chờ lệnh đó; lệnh đó chưa rõ kết quả thì nhắc Thử lại, không tính trên sổ chưa chắc', async () => {
  const w = world([cut]);
  await w.api.read();
  const main = adjust(w.api), asked = w.api.previewDelete([{ kind: 'trip', id: 2 }]);
  await main;
  await assert.rejects(asked, { message: 'Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.' });
  assert.equal(w.posts.length, 1);
});
test('lệnh trước vừa bị từ chối, sổ chưa đọc xong, không có ô nào chờ: lệnh bấm lúc đó cũng không đi, màn còn số cũ', async () => {
  const w = world([staleAnswer, ok(10)]);
  await w.api.read();
  Object.assign(w.gate, { version: 9, hold: true });
  const main = adjust(w.api);
  await tick();
  await assert.rejects(adjust(w.api), { message: 'Thao tác trước còn đang lưu. Chờ xong rồi bấm lại.' });
  free();
  await main;
  await idle();
  assert.equal(w.posts.length, 1);
});
test('lệnh bấm lúc giá vừa dán đang ghi: không đi, nói đang ghi các giá vừa dán', async () => {
  const saved = later(), w = world([saved.then(ok(2)), ok(3)]);
  await w.api.read();
  const main = BLOCKS['chuỗi giá đã dán'](w.api);
  await tick();
  await assert.rejects(adjust(w.api), { message: 'Đang ghi các giá vừa dán. Chờ xong rồi làm tiếp.' });
  saved.open();
  await main;
  await idle();
  assert.equal(w.posts.length, 1);
});
// Lệnh xóa khoản không chỉ dòng nào nên không so được với sổ. Màn lúc bấm còn hiện giá chưa lưu che số người khác vừa ghi.
test('giá chuyến 2 chờ sau lệnh chưa rõ kết quả, người khác đổi giá đó, màn đọc lại sổ, xóa khoản phí lúc Thử lại đang chạy: giá bị bỏ thì lệnh xóa cũng bỏ', async () => {
  const again = later(), w = world([cut, again.then(staleAnswer), ok(4)]);
  w.gate.trips = two;
  await w.api.read();
  await adjust(w.api);
  const typed = typePlain(w.api, 2, '9');
  Object.assign(w.gate, { version: 3, trips: other });
  await w.api.read();
  const retried = w.api.retry();
  await tick();
  const gone = w.api.quick('feeVoid', { fee_line_ids: [3] }, { label: 'xóa phí' });
  again.open();
  await retried;
  assert.deepEqual((await Promise.all([typed, gone])).map(item => item.status), ['dropped', 'dropped']);
  await idle();
  assert.equal(w.posts.length, 2);
  assert.match(w.api.notSaved(), /giá 2 \(9 đ\):.*Chưa lưu xóa phí:/);
});
// Màn hoãn vẽ vì có ô đang gõ dở (onSnapshot trả true). Dòng đổi vì chính lệnh vừa bấm thì không phải số lạ: ô gõ trên dòng đó vẫn gửi.
test('phụ phí chuyến 2 vừa lưu, màn hoãn vẽ: ô gõ ở chính chuyến 2 vẫn được nhận và lưu', async () => {
  const w = world([ok(2), ok(3)], () => true);
  w.gate.trips = [two[0], priced(2, null)];
  await w.api.read();
  w.gate.trips = [two[0], priced(2, '4')];
  await w.api.submit('feeAdd', { targets: [{ trip_id: 2 }], fee_type_id: 1, amount_vnd: '4', note: null });
  assert.equal((await cell(w.api, 2, 'A')).status, 'saved');
  await idle();
  assert.equal(w.posts.length, 2);
});
test('notReady: có câu để hiện suốt lúc ô đang ghi, lệnh đang gửi và lệnh chưa rõ kết quả; xong thì trống', async () => {
  const holds = [later(), later()], w = world([holds[0].then(ok(2)), holds[1].then(cut), ok(3)]);
  await w.api.read();
  const seen = [w.api.notReady()], typed = cell(w.api, 1, 'A');
  seen.push(w.api.notReady());
  holds[0].open();
  await typed;
  const main = adjust(w.api);
  await tick();
  seen.push(w.api.notReady());
  holds[1].open();
  await main;
  seen.push(w.api.notReady());
  await w.api.retry();
  await idle();
  const unclear = 'Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.';
  assert.deepEqual([...seen, w.api.notReady()], ['', 'Thao tác trước còn đang lưu. Chờ xong rồi bấm lại.', unclear, unclear, '']);
});

// Lệnh giá gửi kèm tổng phụ phí của chuyến (GIA-DON-VI-01). Khoản phụ phí đang ghi chưa có trong sổ lúc gõ giá: gửi tổng cũ là xóa khoản đó.
const priced = (id, fee) => ({ id, unit_price_vnd: '5', other_fee_vnd: fee });
const setPrice = (trip_id, unit_price_vnd, other_fee_vnd) => data => ({ ...data, trips: data.trips.map(row => (row.id === trip_id ? { ...row, unit_price_vnd, other_fee_vnd } : row)) });
const typePrice = (api, amount) => {
  const { other_fee_vnd: fee } = api.snapshot().trips[0];   // như ô Đơn giá: số đang có trên màn
  return api.quick('price', { trip_id: 1, unit_price_vnd: amount, other_fee_vnd: fee }, { label: 'giá 1', patch: setPrice(1, amount, fee) });
};
for (const [name, start] of Object.entries({
  'khoản phụ phí đang thêm': api => api.submit('feeAdd', { targets: [{ trip_id: 1 }], fee_type_id: 1, amount_vnd: '3', note: null }),
  'phụ phí vừa dán': api => api.submitSeries('feeSet', [{ target: { trip_id: 1 }, fee_type_id: 1, amount_vnd: '3' }]),
})) {
  test(`gõ giá lúc ${name} của chính chuyến đó còn đang ghi: giá gửi kèm phụ phí mới, kể cả gõ hai lần`, async () => {
    const hold = later(), w = world([hold.then(ok(2)), ok(3), ok(4)]);
    w.gate.trips = [priced(1, null)];
    await w.api.read();
    const main = start(w.api), typed = [typePrice(w.api, '8'), typePrice(w.api, '9')];
    w.gate.trips = [priced(1, '3')];   // máy chủ đã nhận khoản phí
    hold.open();
    await main;
    await Promise.all(typed);
    assert.deepEqual(w.posts.slice(1).map(post => [post.unit_price_vnd, post.other_fee_vnd]), [['8', '3'], ['9', '3']]);
  });
  test(`${name} đã ghi mà sổ không đọc lại được: giá gõ lúc đó không được ghi đè phụ phí, báo chưa lưu`, async () => {
    const hold = later(), w = world([hold.then(ok(2)), staleAnswer]);
    w.gate.trips = [priced(1, null)];
    await w.api.read();
    const main = start(w.api), typed = typePrice(w.api, '8');
    w.gate.down = true;
    hold.open();
    await main;
    assert.equal((await typed).status, 'stale');
    assert.deepEqual([w.posts[1].expected_version, w.api.notSaved().slice(0, 21)], [1, 'Chưa lưu giá 1 (8 đ):'], 'phiên bản cũ nên máy chủ từ chối');
  });
}

test('lệnh chặn bị từ chối, sổ còn đang đọc lại: ô chờ vẫn được tính là chưa lưu khi rời trang, và gõ thêm được', async () => {
  const w = world([staleAnswer, ok(10), ok(11)]);
  w.gate.trips = two;
  await w.api.read();
  const main = adjust(w.api), first = cell(w.api, 1, 'A');
  Object.assign(w.gate, { version: 9, hold: true });
  await tick();
  assert.equal(w.api.hasPending() || w.api.saving(), true);
  const second = cell(w.api, 2, 'B');
  free();
  await main;
  assert.deepEqual([w.api.lastOutcome().status, (await first).status, (await second).status], ['stale', 'saved', 'saved']);
});

test('nhiều ô bị bỏ theo: câu báo nêu tên ba ô đầu, còn lại đếm; lưu bớt thì ô sau được nêu tên', async () => {
  const w = world([locked, ok(2), ok(3)]);
  await w.api.read();
  await Promise.all([1, 2, 3, 4, 5, 6].map(id => cell(w.api, id, 'A')));
  assert.equal(w.api.notSaved(), 'Chưa lưu ô carrier 1: Tháng đã khóa. Chưa lưu ô carrier 2, ô carrier 3, ô carrier 4 và 2 ô khác: nhập lại các ô đó.');
  await cell(w.api, 2, 'B');
  await cell(w.api, 1, 'B');
  assert.equal(w.api.notSaved(), 'Chưa lưu ô carrier 3, ô carrier 4, ô carrier 5 và 1 ô khác: nhập lại các ô đó.');
});

// Phí ở ô cột riêng bị từ chối rồi ghi bằng khung phụ phí: cùng dòng, cùng loại phí thì hết chưa lưu; khác chuyến hay khác loại thì còn.
const line = { id: 31, fee_type_id: 1, amount_vnd: '2', note: null };
for (const [name, target, action, fields, left] of [
  ['thêm khoản cùng loại cho nhiều chuyến', { trip_id: 1 }, 'feeAdd', { targets: [{ trip_id: 2 }, { trip_id: 1 }], fee_type_id: 1, amount_vnd: '3' }, false],
  ['thêm khoản cho dòng sổ gốc', { legacy_row_id: 1 }, 'feeAdd', { targets: [{ legacy_row_id: 1 }], fee_type_id: 1, amount_vnd: '3' }, false],
  ['sửa số của khoản cùng loại', { trip_id: 1 }, 'feeReplace', { fee_line_id: 31, fee_type_id: 1, amount_vnd: '3', note: '' }, false],
  ['đổi khoản sang loại khác', { trip_id: 1 }, 'feeReplace', { fee_line_id: 31, fee_type_id: 2, amount_vnd: '3', note: '' }, true],
  ['thêm khoản loại khác', { trip_id: 1 }, 'feeAdd', { targets: [{ trip_id: 1 }], fee_type_id: 2, amount_vnd: '3' }, true],
  ['thêm khoản cho chuyến khác', { trip_id: 1 }, 'feeAdd', { targets: [{ trip_id: 2 }], fee_type_id: 1, amount_vnd: '3' }, true],
  ['thêm khoản cho dòng sổ gốc cùng số', { trip_id: 1 }, 'feeAdd', { targets: [{ legacy_row_id: 1 }], fee_type_id: 1, amount_vnd: '3' }, true],
]) test(`phí ở cột riêng chưa lưu, ${name}: câu "Chưa lưu" ${left ? 'còn' : 'tắt'}`, async () => {
  const w = world([locked, ok(2)]);
  w.gate.trips = [{ id: 1, fee_lines: [line] }, { id: 2, fee_lines: [] }];
  w.gate.legacy = [{ id: 1, fee_lines: [] }];
  await w.api.read();
  await w.api.quick('feeSet', { target, fee_type_id: 1, amount_vnd: '3' }, { label: 'Neo' });
  await w.api.submit(action, fields);
  assert.equal(w.api.notSaved(), left ? 'Chưa lưu Neo (3 đ): Tháng đã khóa.' : '');
});

// Hộp Sửa phiếu thu chờ bằng `while (api.saving()) await api.queueDone();`: queueDone chỉ xong khi saving() đã tắt, không thì vòng đó quay mãi
// không nghỉ và trang đứng. Lệnh kia vừa bị từ chối, sổ còn đang đọc lại: có hàng đợi mà chưa ai chạy nó.
test('queueDone chỉ xong khi saving() đã tắt, kể cả lúc hàng đợi có ô mà chưa chạy', async () => {
  const w = world([staleAnswer, ok(10)]);
  w.gate.trips = two;
  await w.api.read();
  const main = adjust(w.api), typed = cell(w.api, 1, 'A');
  Object.assign(w.gate, { version: 9, hold: true });
  await tick();
  assert.deepEqual([w.api.saving(), w.api.hasPending(), w.posts.length], [true, false, 1], 'có hàng đợi, chưa chạy');
  let done = false;
  const waiting = w.api.queueDone().then(() => { done = true; });
  await tick();
  assert.equal(done, false, 'còn đang lưu mà đã báo xong');
  free();
  await waiting;
  assert.deepEqual([w.api.saving(), (await typed).status, w.posts.length], [false, 'saved', 2]);
  await main;
  await w.api.queueDone();   // không có gì để chờ thì xong ngay
});

// Lệnh ghi thẳng lên một ô (chuyển chuyến sang tháng khác, Hoàn tác) sau khi ô trước vừa ghi xong: sổ đọc về kèm số người khác vừa đổi ở đúng ô đó.
const moveDate = (api, trip_id, value) => api.submit('tripInfo', { trip_id, field: 'event_date', value });
const dated = day => ({ id: 1, container: 'DEMU0000001', event_date: `2026-09-${day}` });
test('chuyển ngày chuyến lúc ô khác còn đang lưu, người khác đổi đúng ngày đó: không ghi đè, câu báo giữ ngày đã gõ', async () => {
  const hold = later(), w = world([hold.then(ok(2))]);
  w.gate.trips = [dated('17')];
  await w.api.read();
  const first = cell(w.api, 2, 'A'), move = moveDate(w.api, 1, '2026-08-20');
  w.gate.trips = [dated('28')];
  hold.open();
  await Promise.all([first, move]);
  assert.deepEqual([w.posts.length, w.api.lastOutcome().status], [1, 'stale']);
  assert.match(w.notices.at(-1), /Chưa lưu ô ngày của chuyến DEMU0000001 \(20\/08\/2026\)/);
});
test('chuyển ngày chuyến lúc ô khác còn đang lưu, không ai đổi ngày đó: vẫn ghi', async () => {
  const w = world([ok(2), ok(3)]);
  w.gate.trips = [dated('17')];
  await w.api.read();
  await Promise.all([cell(w.api, 2, 'A'), moveDate(w.api, 1, '2026-08-20')]);
  assert.deepEqual([w.posts.length, w.api.lastOutcome().status, w.api.notSaved()], [2, 'saved', '']);
});
// NHAP-LIEU-01 chặng 1, đợt B (thẻ v445, v446, v447): cửa whenReady trả lại một lệnh mang ngày hay số vừa gõ. Câu từ chối chỉ là tin thoáng qua, kết quả
// của lệnh trước tới sau là đè mất; nên việc bị trả lại phải nằm trong danh sách "Chưa lưu …", không tự gửi, và chỉ rời khi làm lại được.
const pastePrice = (api, trip_id, amount) => api.submitSeries('price', [{ trip_id, unit_price_vnd: amount, other_fee_vnd: null, label: `giá ${trip_id}` }]);
const DAY_TOO_EARLY = 'Chưa lưu ô ngày của chuyến DEMU0000001 (20/08/2026): bấm lúc thao tác trước chưa xong. Xong thì đổi lại ngày.';
const REFUSED_WORK = {
  'chuyển ngày': [api => moveDate(api, 1, '2026-08-20'), DAY_TOO_EARLY, { field: 'event_date', value: '2026-08-20' }],
  'dán giá': [api => pastePrice(api, 2, '7'), 'Chưa lưu giá 2 (7 đ): bấm Ghi lúc thao tác trước chưa xong. Xong thì dán lại.', { unit_price_vnd: '7' }],
};
for (const [name, [work, said, sent]] of Object.entries(REFUSED_WORK)) {
  test(`${name} lúc còn lệnh chưa rõ kết quả: không gửi, câu nêu tên còn sau khi Thử lại xong; làm lại thì ghi đúng một lần`, async () => {
    const w = world([cut, ok(2), ok(3), ok(4)]);
    w.gate.trips = [dated('17'), { id: 2, unit_price_vnd: '5' }];
    await w.api.read();
    await adjust(w.api);
    await assert.rejects(work(w.api), { message: 'Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.' });
    assert.deepEqual([w.posts.length, w.api.notSaved()], [1, said]);
    await w.api.retry();
    await idle();
    assert.deepEqual([w.posts.length, w.api.notSaved()], [2, said], 'Thử lại chỉ gửi lệnh cũ, câu còn nguyên');
    await cell(w.api, 3, 'C');
    assert.deepEqual([w.posts.length, w.api.notSaved()], [3, said], 'ô khác lưu được cũng không xóa');
    await work(w.api);
    assert.deepEqual([w.posts.length, w.api.notSaved()], [4, '']);
    for (const [field, value] of Object.entries(sent)) assert.equal(w.posts[3][field], value);
    assert.equal('label' in w.posts[3], false, 'tên ô không gửi lên máy chủ');
  });
  test(`${name} lúc giá vừa dán đang ghi: không gửi, câu nêu tên còn sau khi lượt dán ghi xong`, async () => {
    const saved = later(), w = world([saved.then(ok(2))]);
    w.gate.trips = [dated('17'), { id: 2, unit_price_vnd: '5' }];
    await w.api.read();
    const main = BLOCKS['chuỗi giá đã dán'](w.api);
    await tick();
    await assert.rejects(work(w.api), { message: 'Đang ghi các giá vừa dán. Chờ xong rồi làm tiếp.' });
    saved.open();
    await main;
    await idle();
    assert.deepEqual([w.posts.length, w.api.notSaved()], [1, said]);
  });
}
test('bấm Chuyển ngày rồi dán giá lúc một giá đang ghi mà sổ vừa đổi: cả hai không gửi, câu nêu đủ ngày và giá', async () => {
  const hold = later(), w = world([hold.then(staleAnswer)]);
  w.gate.trips = [dated('17'), { id: 2, unit_price_vnd: '5' }];
  await w.api.read();
  const typed = typePlain(w.api, 3, '9'), move = moveDate(w.api, 1, '2026-08-20'), pasted = pastePrice(w.api, 2, '7');
  await tick();
  w.gate.version = 5;
  hold.open();
  await Promise.all([typed, move, pasted]);
  await idle();
  assert.equal(w.posts.length, 1);
  assert.match(w.api.notSaved(), /ô ngày của chuyến DEMU0000001 \(20\/08\/2026\)/);
  assert.match(w.api.notSaved(), /giá 2 \(7 đ\): sổ vừa đổi\. Dán lại để xem theo số mới\./);
});
test('lượt dán đang chờ mà ô đó được gõ lại, rồi cả hai bị trả lại: câu giữ số gõ sau, không giữ số dán trước', async () => {
  const hold = later(), w = world([hold.then(staleAnswer)]);
  w.gate.trips = [{ id: 2, unit_price_vnd: '5' }, { id: 3, unit_price_vnd: '5' }];
  await w.api.read();
  const first = typePlain(w.api, 3, '9'), pasted = pastePrice(w.api, 2, '7'), again = typePlain(w.api, 2, '8');
  await tick();
  Object.assign(w.gate, { version: 5, trips: [{ id: 2, unit_price_vnd: '6' }, { id: 3, unit_price_vnd: '6' }] });
  hold.open();
  await Promise.all([first, pasted, again]);
  await idle();
  assert.equal(w.posts.length, 1);
  assert.match(w.api.notSaved(), /giá 2 \(8 đ\)/);
  assert.doesNotMatch(w.api.notSaved(), /\(7 đ\)/);
});
// Hạt 900010, 900180 của lượt tìm: ô đó còn một số gõ trước đang chờ lưu. Số trước lưu xong không có nghĩa là số sau đã lưu.
test('gõ giá còn chờ sau lệnh chưa rõ, dán đè đúng ô thì bị trả lại: giá gõ trước lưu xong, câu vẫn nêu giá dán sau', async () => {
  const w = world([cut, ok(2), ok(3), ok(4)]);
  w.gate.trips = [{ id: 2, unit_price_vnd: '5' }];
  await w.api.read();
  await adjust(w.api);
  const typed = typePlain(w.api, 2, '7');
  await assert.rejects(pastePrice(w.api, 2, '8'));
  await w.api.retry();
  await typed;
  await idle();
  assert.deepEqual([w.posts.length, w.posts[2].unit_price_vnd], [3, '7']);
  assert.match(w.api.notSaved(), /giá 2 \(8 đ\)/, 'sổ giữ 7, người dùng muốn 8');
  await typePlain(w.api, 2, '8');
  assert.equal(w.api.notSaved(), '', 'gõ lại sau đó và lưu được thì câu rời');
});
test('đang ghi lượt dán mà dán lượt nữa đè đúng ô: lượt trước ghi xong, câu vẫn nêu số của lượt sau', async () => {
  const saved = later(), w = world([saved.then(ok(2)), ok(3)]);
  w.gate.trips = [{ id: 2, unit_price_vnd: '5' }];
  await w.api.read();
  const main = pastePrice(w.api, 2, '7');
  await tick();
  await assert.rejects(pastePrice(w.api, 2, '8'));
  saved.open();
  await main;
  assert.match(w.api.notSaved(), /giá 2 \(8 đ\)/);
  await pastePrice(w.api, 2, '8');
  assert.deepEqual([w.posts.length, w.posts[1].unit_price_vnd, w.api.notSaved()], [2, '8', '']);
  assert.equal('at' in w.posts[1], false);
});
// Review PR 1234: số bấm trước không lưu được cũng không thay tên số bấm sau ở cùng ô. Ô khác bị bỏ cùng lượt vẫn phải nêu.
const OLDER_THEN_NEWER = {
  'giá': [api => typePlain(api, 2, '7'), api => pastePrice(api, 2, '8'), /giá 2 \(8 đ\)/, /\(7 đ\)/],
  'ngày': [api => api.quick('tripInfo', { trip_id: 1, field: 'event_date', value: '2026-09-20' }, { label: 'ô ngày (20/09/2026)' }), api => moveDate(api, 1, '2026-08-20'), /\(20\/08\/2026\)/, /20\/09\/2026/],
};
for (const [name, [older, newer, kept, gone]] of Object.entries(OLDER_THEN_NEWER))
  for (const how of ['bị máy chủ từ chối', 'bị bỏ vì sổ đổi'])
    test(`${name} bấm trước ${how} sau khi ${name} bấm sau ở đúng ô đã bị trả lại: câu giữ ${name} bấm sau, vẫn nêu ô khác, không gửi thêm`, async () => {
      const refusedHere = how === 'bị máy chủ từ chối', w = world([cut, ok(2), ...refusedHere ? [locked] : [], ok(8)]);
      const trips = changed => [dated(changed ? '28' : '17'), { id: 2, unit_price_vnd: changed ? '6' : '5' }, { id: 3, carrier: changed ? 'của họ' : 'cũ' }];
      w.gate.trips = trips(false);
      await w.api.read();
      await adjust(w.api);
      const waiting = [older(w.api), cell(w.api, 3, 'C')];
      await assert.rejects(newer(w.api));
      if (!refusedHere) Object.assign(w.gate, { version: 5, trips: trips(true) });
      await w.api.retry();
      await Promise.all(waiting);
      await idle();
      assert.equal(w.posts.length, refusedHere ? 3 : 2, 'không gửi thêm lệnh nào');
      assert.match(w.api.notSaved(), kept);
      assert.doesNotMatch(w.api.notSaved(), gone);
      assert.match(w.api.notSaved(), /ô carrier 3/);
      await newer(w.api);
      assert.equal(w.posts.length, refusedHere ? 4 : 3);
      assert.doesNotMatch(w.api.notSaved(), kept);
      assert.match(w.api.notSaved(), /ô carrier 3/, 'làm lại một ô thì chỉ ô đó rời câu');
    });
test('số gõ dở mà dòng không còn sửa được (lostCell) là số mới nhất của ô: số gõ trước bị từ chối sau đó không thay nó', async () => {
  const w = world([cut, ok(2), locked]);
  w.gate.trips = [{ id: 2, unit_price_vnd: '5' }];
  await w.api.read();
  await adjust(w.api);
  const typed = typePlain(w.api, 2, '7');
  w.api.lostCell('price', { trip_id: 2 }, 'đơn giá "9"', 'dòng này không còn sửa được trong sổ.');
  await w.api.retry();
  await typed;
  await idle();
  assert.equal(w.api.notSaved(), 'Chưa lưu đơn giá "9": dòng này không còn sửa được trong sổ.');
});
test('làm lại mà sổ đã có đúng ngày đó (NO_CHANGE): câu "Chưa lưu …" của ngày hết đúng nên mất', async () => {
  const w = world([cut, ok(2), () => reply(409, { error: 'NO_CHANGE', message: 'Không có gì thay đổi.' })]);
  w.gate.trips = [dated('17')];
  await w.api.read();
  await adjust(w.api);
  await assert.rejects(moveDate(w.api, 1, '2026-08-20'));
  await w.api.retry();
  assert.equal(w.api.notSaved(), DAY_TOO_EARLY);
  await moveDate(w.api, 1, '2026-08-20');
  assert.equal(w.api.notSaved(), '');
});
test('lệnh không mang ngày hay số của ô nào (điều chỉnh cả tháng) bị trả lại: vẫn ném câu chờ, không thêm gì vào "Chưa lưu …"', async () => {
  const w = world([cut]);
  await w.api.read();
  await adjust(w.api);
  await assert.rejects(adjust(w.api), { message: 'Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.' });
  assert.deepEqual([w.posts.length, w.api.notSaved()], [1, '']);
});
// Lệnh điều chỉnh vừa ghi xong thì người khác đổi sổ: lượt đọc lại đem về bản mới hơn.
async function adjustThenOther(w, change) {
  w.gate.hold = true;
  const main = adjust(w.api);
  await tick();
  Object.assign(w.gate, { version: 3, ...change });
  free();
  await main;
}
test('chuyển ngày dòng sổ gốc mà người khác vừa đổi, màn chưa vẽ: không ghi đè', async () => {
  const old = day => [{ id: 21, current: { container: 'OLDU0000001', event_date: `2026-09-${day}` } }], w = world([ok(2)], () => true);   // true: đang gõ dở nên hoãn vẽ
  w.gate.legacy = old('02');
  await w.api.read();
  await adjustThenOther(w, { legacy: old('09') });
  await w.api.submit('legacyEdit', { legacy_row_id: 21, field: 'event_date', value: '2026-08-20' });
  assert.deepEqual([w.posts.length, w.api.lastOutcome().status], [1, 'stale']);
  assert.match(w.api.notSaved(), /^Chưa lưu ô ngày của dòng OLDU0000001 \(20\/08\/2026\)/);
});
// Hộp Sửa phiếu thu tự so phiếu với bản mới rồi hỏi "Vẫn lưu đè": người dùng đã tích thì lệnh phải đi.
test('sửa phiếu mà người khác vừa đổi, màn chưa vẽ: hàng đợi không chặn hộp Sửa phiếu', async () => {
  const w = world([ok(2), ok(4)], () => true);
  w.gate.receipts = [{ pid: 'PH-001', date: '2026-09-10' }];
  await w.api.read();
  await adjustThenOther(w, { receipts: [{ pid: 'PH-001', date: '2026-09-12' }] });
  await w.api.submit('receiptMeta', { pid: 'PH-001', date: '2026-09-15' });
  assert.deepEqual([w.posts.length, w.api.lastOutcome().status], [2, 'saved']);
});

// Lệnh đã mất trả lời một lần: có thể máy chủ đã ghi. Thử lại mà gặp câu không phải quyết định của sổ thì vẫn chưa rõ, giữ khóa cũ. Coi là
// "chưa lưu" thì người dùng ghi lại bằng khóa mới, tiền vào hai lần.
const UNDECIDED = {
  'DB_UNAVAILABLE': () => reply(503, { error: 'DB_UNAVAILABLE', message: 'Sổ tạm thời không truy cập được.' }),
  'lỗi 500': () => reply(500, { error: 'INTERNAL', message: 'Máy chủ gặp lỗi. Báo quản trị kiểm.' }),
  'ASSET_UNAVAILABLE': () => reply(503, { error: 'ASSET_UNAVAILABLE' }),
  'hết giờ gửi': () => ({ ok: false, status: 408, json: async () => ({ error: 'REQUEST_TIMEOUT' }) }),
  'không nhận ra người dùng': () => ({ ok: false, status: 403, json: async () => ({ error: 'IDENTITY_UNAVAILABLE' }) }),
  'thân không đọc được': () => ({ ok: false, status: 502, json: async () => { throw Error('không phải JSON'); } }),
};
const SENDERS = {
  'phụ phí': api => api.submit('feeAdd', { targets: [{ trip_id: 1 }], fee_type_id: 2, amount_vnd: '500000' }),
  'phiếu thu': api => api.submit('receipt', { date: '2026-09-10', method: 'CK', amount_vnd: '5', reference: '' }),
  'giá gõ ở ô': api => { api.quick('price', { trip_id: 1, unit_price_vnd: '6', other_fee_vnd: null }); return idle(); },
  'chuỗi giá đã dán': api => api.submitSeries('price', [{ trip_id: 1, unit_price_vnd: '6', other_fee_vnd: null }]),
  'cấn trừ': api => api.submitOffset('offsetDate', { other_version: 1, offset_pair_id: 4, date: '2026-09-10' }),
};
for (const [what, send] of Object.entries(SENDERS)) {
  for (const [why, undecided] of Object.entries(UNDECIDED)) test(`${what} mất trả lời, Thử lại gặp ${why}: vẫn chưa rõ, Thử lại lần nữa gửi đúng khóa cũ`, async () => {
    const w = world([cut, undecided, undecided, ok(2)]);
    w.gate.trips = [two[0]];
    await w.api.read();
    await send(w.api);
    assert.equal(w.api.lastOutcome().status, 'unknown');
    await w.api.retry();
    assert.deepEqual([w.api.lastOutcome().status, w.api.hasPending(), w.api.notSaved()], ['unknown', true, '']);
    assert.match(w.notices.at(-1), /^(?:Sổ tạm thời không truy cập được\. |Máy chủ gặp lỗi\. Báo quản trị kiểm\. )?Chưa rõ lệnh .*[Tt]hử lại/);   // nói vì sao và làm gì
    await w.api.retry();   // vẫn chưa rõ: bấm tiếp được, không kẹt
    assert.deepEqual([w.api.lastOutcome().status, w.api.hasPending()], ['unknown', true]);
    await w.api.retry();
    await idle();
    assert.deepEqual([w.api.lastOutcome().status, w.api.hasPending(), new Set(w.posts.map(post => post.idempotency_key)).size, w.posts.length], ['saved', false, 1, 4]);
  });
  test(`${what} mất trả lời, Thử lại bị sổ từ chối: hết chưa rõ, báo chưa lưu`, async () => {
    const w = world([cut, () => ({ ok: false, status: 409, json: async () => ({ error: 'MONTH_LOCKED', message: 'Tháng đã khóa.' }) })]);
    w.gate.trips = [two[0]];
    await w.api.read();
    await send(w.api);
    await w.api.retry();
    await idle();
    assert.deepEqual([['error', 'stopped'].includes(w.api.lastOutcome().status), w.api.hasPending()], [true, false]);
  });
}
// Chưa mất trả lời lần nào mà gặp DB_UNAVAILABLE: giữ như cũ, báo chưa lưu (còn mở trong HANG-DOI-GIU-SO-01).
test('phụ phí gặp DB_UNAVAILABLE ngay lượt đầu: báo chưa lưu như trước', async () => {
  const w = world([UNDECIDED.DB_UNAVAILABLE]);
  w.gate.trips = [two[0]];
  await w.api.read();
  await SENDERS['phụ phí'](w.api);
  assert.deepEqual([w.api.lastOutcome().status, w.api.hasPending()], ['error', false]);
});
