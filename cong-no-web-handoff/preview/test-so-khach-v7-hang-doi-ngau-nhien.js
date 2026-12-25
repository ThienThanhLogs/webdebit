// Hàng đợi ghi nền của Sổ khách (HANG-DOI-GIU-SO-01) dưới thao tác ngẫu nhiên: gõ ô, bấm lệnh, người khác đổi sổ, mất mạng, đọc lại sổ, Thử lại,
// chen nhau theo thứ tự bất kỳ. Bốn lượt soát 25/12/2026 mỗi lượt tìm thêm một thứ tự làm sai tiền mà test viết tay chưa nghĩ tới.
// Hạt giống cố định: đỏ thì chạy lại là đỏ đúng ca đó, câu báo kèm đủ các bước. Không trình duyệt, không DB, dữ liệu bịa.
// Màn ở đây luôn vẽ ngay bản sổ vừa nhận; ca màn hoãn vẽ có test riêng ở test-so-khach-v7-hang-doi-ghi-nen.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('./so-khach-v7-api.js');

const copy = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(done => { setImmediate(done); });
const randomOf = seed => () => {   // mulberry32
  seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const feeOf = trip => (trip.fee_lines.length ? String(trip.fee_lines.reduce((sum, line) => sum + Number(line.amount_vnd), 0)) : null);
const lineOf = (trip, type) => trip.fee_lines.find(line => line.fee_type_id === type)?.amount_vnd ?? null;
const setLine = (trip, id, amount) => {
  trip.fee_lines = [...trip.fee_lines.filter(line => line.fee_type_id !== 1), { id, fee_type_id: 1, amount_vnd: amount }];
  trip.other_fee_vnd = feeOf(trip);
};

// Máy chủ giả giữ đúng ba luật của máy chủ thật: khóa đã ghi thì trả lại kết quả cũ, phiên bản cũ thì từ chối, lệnh giá thay luôn phụ phí.
// Nó cũng là người chấm: ô nào bị ghi đè mà người gõ chưa thấy số đang có, lệnh giá nào làm đổi phụ phí.
function bookOf(faults) {
  const book = { version: 1, line: 1, trips: [11, 12, 13].map(id => ({ id, unit_price_vnd: '5000000', other_fee_vnd: null, fee_lines: [] })), adjustments: [] };
  const answers = new Map(), byOther = new Map(), typed = new Map(), written = new Set();
  const overwrite = (cell, amount) => {   // byOther: ô người khác ghi sau cùng; typed: số trên màn lúc gõ `amount` vào ô
    if (byOther.has(cell) && typed.get(`${cell} ${amount}`) !== byOther.get(cell)) faults.push(`${amount} đè lên ${byOther.get(cell)} ở ô ${cell} mà người gõ chưa thấy`);
    byOther.delete(cell);
  };
  return {
    answers, written,
    read: () => copy({ customer_id: 7, status: 'active', version: book.version, trips: book.trips, adjustments: book.adjustments }),
    typing: (cell, amount, seen) => typed.set(`${cell} ${amount}`, seen),
    colleague(id, kind, amount) {
      const trip = book.trips.find(row => row.id === id);
      if (kind === 'price') trip.unit_price_vnd = amount; else setLine(trip, book.line++, amount);
      byOther.set(`${id} ${kind}`, amount);
      book.version += 1;
    },
    write(path, { idempotency_key: key, expected_version: version, ...body }) {
      if (answers.has(key)) return answers.get(key);
      if (version !== book.version) return [409, { error: 'STALE_LEDGER', message: 'Sổ đã đổi.' }];
      const trip = book.trips.find(row => row.id === (body.trip_id ?? body.target?.trip_id ?? body.targets?.[0].trip_id)), amount = body.unit_price_vnd ?? body.amount_vnd;
      if (path.endsWith('/trips/price')) {
        overwrite(`${trip.id} price`, amount);
        trip.unit_price_vnd = amount;
        if ((body.other_fee_vnd ?? null) !== trip.other_fee_vnd) faults.push(`lệnh giá ${amount} đổi phụ phí chuyến ${trip.id} từ ${trip.other_fee_vnd} thành ${body.other_fee_vnd}`);
      } else if (path.endsWith('/fees/set')) {
        overwrite(`${trip.id} fee`, amount);
        setLine(trip, book.line++, amount);
      } else if (path.endsWith('/fees/add')) {
        trip.fee_lines.push({ id: book.line++, fee_type_id: 3, amount_vnd: amount });
        trip.other_fee_vnd = feeOf(trip);
      } else book.adjustments.push({ id: book.line++, amount_vnd: amount });
      if (written.has(amount)) faults.push(`${amount} ghi hai lần`);
      written.add(amount);
      book.version += 1;
      answers.set(key, [200, { version: book.version }]);
      return answers.get(key);
    },
  };
}

const HOW = ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'lost', 'lost', 'cut', 'busy', 'unclear', 'refused'];
async function play(seed) {
  const random = randomOf(seed), upTo = count => Math.floor(random() * count), faults = [], steps = [], cells = [], book = bookOf(faults);
  let calm = false, keys = 0;
  const reply = (status, body) => ({ ok: status === 200, status, json: async () => copy(body) });
  const wait = async () => { for (let left = 1 + upTo(5); left > 0; left -= 1) await tick(); };
  const api = create({ customerId: 7, key: () => `khoa-${keys += 1}`, pause: wait, fetcher: async (path, options) => {
    await wait();
    if (!options?.body) {
      if (!calm && random() < 0.1) { steps.push('đọc sổ hỏng'); throw TypeError('mất mạng'); }
      const early = book.read();
      await wait();
      return reply(200, early);
    }
    const body = JSON.parse(options.body), how = calm ? 'ok' : HOW[upTo(HOW.length)];
    const answer = ['ok', 'lost', 'unclear'].includes(how) ? book.write(path, body) : null;
    steps.push(`gửi ${path.split('/v7/')[1]} ${body.unit_price_vnd ?? body.amount_vnd} bản ${body.expected_version}: ${how} ${answer?.[0] ?? ''}`);
    await wait();
    if (how === 'ok') return reply(...answer);
    if (how === 'busy') return reply(503, { error: 'DB_BUSY', message: 'Bận.' });
    if (how === 'unclear') return reply(503, { error: 'RESULT_UNKNOWN', message: 'Chưa rõ.' });
    if (how === 'refused' && !book.answers.has(body.idempotency_key)) return reply(422, { error: 'MONTH_LOCKED', message: 'Tháng đã khóa.' });
    throw TypeError('mất mạng');
  } });
  calm = true;
  await api.read();
  calm = false;
  function press(index) {
    const screen = api.snapshot();   // null: sổ không đọc lại được, trang không cho gõ
    if (!screen) return;
    const trip = screen.trips[upTo(3)], id = trip.id, amount = String(1000000 + index * 1000), kind = ['price', 'price', 'price', 'fee', 'fee', 'fee', 'feeAdd', 'feeAdd', 'adjust', 'paste'][upTo(10)];
    steps.push(`${kind} ${id} ${amount}`);
    const patch = change => data => ({ ...data, trips: data.trips.map(row => { if (row.id !== id) return row; const next = copy(row); change(next); return next; }) });
    const type = (action, seen, fields, change) => {
      book.typing(`${id} ${kind}`, amount, seen);
      api.quick(action, { amount_vnd: amount, ...fields }, { patch: patch(change), label: `ô ${amount}` }).then(done => { cells.push([amount, done.status]); });
    };
    const send = {
      price: () => type('price', trip.unit_price_vnd, { trip_id: id, unit_price_vnd: amount, other_fee_vnd: trip.other_fee_vnd }, row => { row.unit_price_vnd = amount; }),
      fee: () => type('feeSet', lineOf(trip, 1), { target: { trip_id: id }, fee_type_id: 1 }, row => setLine(row, null, amount)),
      feeAdd: () => api.submit('feeAdd', { targets: [{ trip_id: id }], fee_type_id: 3, amount_vnd: amount, note: null }),
      adjust: () => api.submit('monthAdjust', { debt_month: '2026-09-01', amount_vnd: amount, note: 'thử' }),
      paste: () => api.submitSeries('price', () => api.snapshot().trips.slice(0, 2).map((row, order) => {
        const own = String(Number(amount) + order + 1);
        book.typing(`${row.id} price`, own, row.unit_price_vnd);
        return { trip_id: row.id, unit_price_vnd: own, other_fee_vnd: row.other_fee_vnd };
      })),
    }[kind];
    const refused = error => { steps.push(`  không gửi: ${error.message}`); };
    try { send()?.catch(refused); } catch (error) { refused(error); }
  }
  for (let index = 1, count = 6 + upTo(12); index <= count; index += 1) {
    const turn = random();
    if (turn < 0.6) press(index);
    else if (turn < 0.72) { if (api.hasPending()) { steps.push('Thử lại'); api.retry(); } }
    else if (turn < 0.86) { const id = 11 + upTo(3), kind = ['price', 'fee'][upTo(2)], amount = String(7000000 + index * 1000); steps.push(`người khác ${kind} ${id} ${amount}`); book.colleague(id, kind, amount); }
    else { steps.push('đọc lại sổ'); api.read().catch(() => {}); }
    for (let left = upTo(14); left > 0; left -= 1) await tick();
  }
  calm = true;
  for (let turn = 0; turn < 30 && (api.hasPending() || api.saving() || api.sending()); turn += 1) { await api.retry(); await api.settle(); await tick(); }
  await tick();
  if (api.hasPending() || api.saving() || api.sending()) faults.push('hàng đợi không bao giờ xong');
  for (const [amount, status] of cells) {
    if (book.written.has(amount) !== (status === 'saved')) faults.push(`ô ${amount} báo ${status} mà sổ ${book.written.has(amount) ? 'đã' : 'chưa'} ghi`);
  }
  return faults.length ? `hạt ${seed}: ${faults.join('; ')}\n    ${steps.join('\n    ')}` : null;
}

// Ngoài dãy chạy đều, ba hạt đã từng tìm ra lỗi: 522 giá dán kèm khoản phí chưa lưu, 1608 giá cũ che số người khác vừa ghi, 5848 giá xóa mất khoản phí.
test('2.500 lượt thao tác ngẫu nhiên: không ghi đè số chưa thấy, không đổi phụ phí ngoài ý, không ghi hai lần, câu lưu hay chưa lưu đúng với sổ', async () => {
  const bad = [];
  for (const seed of [...Array.from({ length: 2500 }, (none, index) => index + 1), 5848]) { const fault = await play(seed); if (fault) bad.push(fault); }
  assert.equal(bad.length, 0, `${bad.length} lượt sai. Lượt đầu:\n${bad[0]}`);
});
module.exports = { play };
