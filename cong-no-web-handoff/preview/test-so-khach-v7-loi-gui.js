// Lớp gửi lệnh của lõi nhập liệu (so-khach-v7-loi-gui.js) với lõi thật, api thật và một máy chủ giả xét "số đã thấy" như giao thức mục 4 và
// migration 2027-01-01-v7-so-da-thay. Dữ liệu bịa. Mỗi ca chính chạy hai lượt: mã thật phải đạt, bản chép đã gỡ lớp bảo vệ phải đỏ.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const coreLib = require('./so-khach-v7-loi-nhap.js');
const model = require('./so-khach-v7-model.js');

const REAL = { api: require('./so-khach-v7-api.js'), gui: require('./so-khach-v7-loi-gui.js') };
const SOURCE = Object.fromEntries(Object.keys(REAL).map(name => [name,
  fs.readFileSync(path.join(__dirname, `so-khach-v7-${name === 'gui' ? 'loi-gui' : name}.js`), 'utf8').replace(/\r\n/g, '\n')]));
// Bản chép trong bộ nhớ đã gỡ một lớp bảo vệ. Chỗ cần gỡ đổi đi thì test đỏ chứ không lẳng lặng bỏ qua.
function broken(name, find, replace) {
  assert.equal(SOURCE[name].split(find).length, 2, `không còn đúng một chỗ: ${find}`);
  const mod = { exports: {} };
  new Function('module', 'require', SOURCE[name].replace(find, () => replace))(mod, require);
  return { ...REAL, [name]: mod.exports };
}

const rest = () => new Promise(resolve => { setTimeout(resolve, 15); });   // máy chủ giả trả lời bằng microtask: một nhịp là đủ
const reply = (status, body) => ({ ok: status === 200, status, json: async () => body });
const MONEY = /^(0|[1-9][0-9]*)$/, SIGNED = /^(0|-?[1-9][0-9]*)$/, DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const FIELDS = {
  '/api/v7/trips/price': ['trip_id', 'unit_price_vnd', 'other_fee_vnd', 'saw'],
  '/api/v7/trips/info': ['trip_id', 'field', 'value', 'saw'],
  '/api/v7/trips/domestic': ['trip_id', 'domestic_vnd', 'saw'],
  '/api/v7/legacy/edit': ['legacy_row_id', 'field', 'value', 'saw'],
  '/api/v7/trips/fees/set': ['target', 'fee_type_id', 'amount_vnd', 'saw'],
  '/api/v7/trips/fees/add': ['targets', 'fee_type_id', 'amount_vnd', 'note', 'saw'],
  '/api/v7/trips/fees/replace': ['fee_line_id', 'fee_type_id', 'amount_vnd', 'note', 'saw'],
  '/api/v7/trips/fees/void': ['fee_line_id', 'saw'],
  '/api/v7/rows/delete': ['rows'],
  '/api/v7/receipts': ['date', 'method', 'amount_vnd', 'reference'],
};
class Refusal extends Error {
  constructor(code, status = 409) { super(code); this.code = code; this.status = status; }
}
const need = (ok, code = 'INVALID_COMMAND', status = 422) => { if (!ok) throw new Refusal(code, status); };
const sum = lines => (lines.length ? String(lines.reduce((total, line) => total + BigInt(line.amount_vnd), 0n)) : null);
const shownAmount = row => String(BigInt(row.current.counted_vnd) + BigInt(row.vat_vnd ?? 0));   // bản sổ thật để vat_vnd null khi dòng chưa có đơn giá

function fakeServer() {
  const trip = (id, month = '2027-01') => ({ id, month: `${month}-01`, event_date: `${month}-05`, unit_price_vnd: null, other_fee_vnd: null,
    domestic_vnd: null, carrier: 'cũ', fee_lines: [], status: 'confirmed' });
  const old = { id: 5, kind: 'trip', month: '2027-01-01', vat_vnd: '80', domestic_vnd: null, fee_lines: [],
    current: { month: '2027-01-01', event_date: '2027-01-03', unit_price_vnd: '1000', counted_vnd: '1000', deleted: false } };
  const S = { version: 1, lineId: 100, locked: new Set(), deny: null, lose: null, held: null, active: 0, peak: 0, log: [], posts: [], writes: [], keys: new Map(),
    trips: [trip(11), trip(12), trip(13), trip(14), trip(21, '2027-02')], legacy: [old] };
  S.trip = id => S.trips.find(row => row.id === id);
  S.line = (row, type, amount, note = null) => { row.fee_lines.push({ id: S.lineId += 1, fee_type_id: type, amount_vnd: amount, note }); return S.lineId; };
  S.move = (id, month) => { S.trip(id).month = `${month}-01`; S.version += 1; };
  S.remove = id => { S.trips = S.trips.filter(row => row.id !== id); S.version += 1; };
  S.hold = () => { S.held = []; };
  S.free = () => { const waiting = S.held ?? []; S.held = null; for (const go of waiting) go(); };
  S.ledger = () => structuredClone({ status: 'active', customer_id: 7, version: S.version, months: [], receipts: [], trips: S.trips, legacy_rows: S.legacy, total_outstanding_vnd: '0' });

  const recount = row => {
    const cur = row.current;
    cur.counted_vnd = cur.unit_price_vnd === null ? '0' : String(BigInt(cur.unit_price_vnd) + BigInt(sum(row.fee_lines) ?? 0));
    row.vat_vnd = cur.unit_price_vnd === null ? null : String(BigInt(cur.counted_vnd) * 8n / 100n);
  };
  const resync = (row, legacy) => { if (legacy) recount(row); else row.other_fee_vnd = sum(row.fee_lines); };
  // Đổi ngày sang tháng khác thì tháng nợ của dòng đi theo, như SQL.
  const move = (holder, date) => { holder.month = `${date.slice(0, 7)}-01`; };
  // Dòng rồi tháng rồi khóa tháng, đúng thứ tự của SQL. Máy chủ thật chỉ chặn máy (người làm không có @) ở khóa tháng: máy khách ở đây đóng vai máy đó.
  function find(kind, id, saw) {
    const row = kind === 'trip' ? S.trip(id) : S.legacy.find(item => item.id === id && !item.current.deleted);
    need(row, kind === 'trip' ? 'TRIP_NOT_FOUND' : 'LEGACY_NOT_FOUND');
    const month = (kind === 'trip' ? row.month : row.current.month).slice(0, 7);
    if (saw) need(saw.month === month, 'ROW_MOVED', 409);
    need(!S.locked.has(month), 'MONTH_LOCKED', 409);
    return row;
  }
  // saw: đúng hình rồi đúng số. legacy: dòng sổ gốc của ô đơn giá hay phụ phí, phải gửi counted.
  function check(saw, cell, current, legacy = null) {
    const field = cell === 'date' ? 'text' : 'vnd', empty = cell === 'fee' ? 'missing' : 'null';
    need(saw && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(saw.month) && (saw.state === 'value' || saw.state === empty));
    const keys = ['month', 'state', ...saw.state === 'value' ? [field] : [], ...legacy ? ['counted'] : []].sort();
    assert.deepEqual(Object.keys(saw).sort(), keys.filter(() => true), 'saw thừa hay thiếu trường');
    if (saw.state === 'value') need((cell === 'date' ? DATE : cell === 'fee' ? SIGNED : MONEY).test(saw[field]));
    need((saw.state === 'value' ? saw[field] : null) === current && (!legacy || saw.counted === shownAmount(legacy)), 'CELL_CHANGED', 409);
  }
  function apply(url, body) {
    const { saw } = body, asTarget = target => (target.trip_id != null ? ['trip', target.trip_id] : ['legacy', target.legacy_row_id]);
    const wrote = (cell, value, extra = {}) => { S.version += 1; S.writes.push({ cell, value, key: body.idempotency_key }); return { version: S.version, ...extra }; };
    if (url === '/api/v7/trips/price') {
      need(Object.hasOwn(body, 'unit_price_vnd') && (body.unit_price_vnd === null || MONEY.test(body.unit_price_vnd)), 'INVALID_VND');
      need(saw ? !Object.hasOwn(body, 'other_fee_vnd') : Object.hasOwn(body, 'other_fee_vnd'));
      const row = find('trip', body.trip_id, saw);
      if (saw) check(saw, 'price', row.unit_price_vnd);
      need(row.unit_price_vnd !== body.unit_price_vnd, 'NO_CHANGE', 409);
      row.unit_price_vnd = body.unit_price_vnd;
      return wrote(`trip:${row.id}|price`, body.unit_price_vnd, { trip_id: row.id, revision_id: S.version + 1, reallocated: [] });
    }
    if (url === '/api/v7/trips/info') {
      const row = find('trip', body.trip_id, saw);
      need(typeof body.value === 'string');
      if (body.field === 'event_date') need(DATE.test(body.value), 'INVALID_DATE');
      if (saw) check(saw, 'date', row.event_date);
      need((row[body.field] ?? '') !== body.value, 'NO_CHANGE', 409);
      row[body.field] = body.value;
      if (body.field === 'event_date') move(row, body.value);
      return wrote(`trip:${row.id}|${body.field}`, body.value, { trip_id: row.id, pending_review: false, reason: null, reallocated: [] });
    }
    if (url === '/api/v7/trips/domestic') {
      need(body.domestic_vnd === null || (MONEY.test(body.domestic_vnd) && body.domestic_vnd !== '0'), 'INVALID_VND');
      const row = find('trip', body.trip_id, saw);
      check(saw, 'price', row.domestic_vnd);
      need(row.domestic_vnd !== body.domestic_vnd, 'NO_CHANGE', 409);
      row.domestic_vnd = body.domestic_vnd;
      return wrote(`trip:${row.id}|domestic`, body.domestic_vnd, { trip_id: row.id, domestic_vnd: body.domestic_vnd });
    }
    if (url === '/api/v7/legacy/edit') {
      const row = find('legacy', body.legacy_row_id, saw), { field, value } = body;
      need(typeof value === 'string' && ['unit_price_vnd', 'event_date', 'domestic_vnd'].includes(field));
      if (field === 'event_date') need(DATE.test(value), 'INVALID_DATE');
      const holder = field === 'domestic_vnd' ? row : row.current, next = value === '' ? null : value;
      check(saw, field === 'event_date' ? 'date' : 'price', holder[field], field === 'unit_price_vnd' ? row : null);
      need(holder[field] !== next, 'NO_CHANGE', 409);
      holder[field] = next;
      if (field === 'event_date') { move(row.current, value); move(row, value); }
      if (field === 'unit_price_vnd') recount(row);
      return wrote(`legacy:${row.id}|${field}`, next, { legacy_row_id: row.id, deleted: false, review_trips: [], reallocated: [] });
    }
    if (url === '/api/v7/rows/delete') {
      for (const item of body.rows) S.trips = S.trips.filter(row => row.id !== item.id);
      return wrote('rows', body.rows.length);
    }
    if (url === '/api/v7/receipts') return wrote('receipt', body.amount_vnd);
    const line = body.fee_line_id != null ? [...S.trips, ...S.legacy].flatMap(row => row.fee_lines.map(item => ({ row, item }))).find(x => x.item.id === body.fee_line_id) : null;
    if (body.fee_line_id != null) need(line, 'FEE_LINE_NOT_FOUND', 409);
    if (url === '/api/v7/trips/fees/add') need(body.targets.length === 1);
    const target = line ? (line.row.current ? { legacy_row_id: line.row.id } : { trip_id: line.row.id }) : url === '/api/v7/trips/fees/add' ? body.targets[0] : body.target;
    const [kind, id] = asTarget(target), row = find(kind, id, saw), legacy = kind === 'legacy' ? row : null;
    need(!legacy || legacy.current.unit_price_vnd !== null, 'LEGACY_NO_UNIT_PRICE');
    const type = body.fee_type_id ?? line.item.fee_type_id, cell = `${kind}:${id}|fee:${type}`;
    if (url !== '/api/v7/trips/fees/void') {
      const nullable = url === '/api/v7/trips/fees/set';
      need(body.amount_vnd === null ? nullable : SIGNED.test(body.amount_vnd) && body.amount_vnd !== '0', 'FEE_AMOUNT_INVALID');
    }
    if (saw && url === '/api/v7/trips/fees/replace') need(type === line.item.fee_type_id);   // đổi loại không nhận saw
    const ofType = row.fee_lines.filter(item => item.fee_type_id === type);
    if (saw) check(saw, 'fee', line ? line.item.amount_vnd : sum(ofType), legacy);
    if (url === '/api/v7/trips/fees/set') row.fee_lines = row.fee_lines.filter(item => item.fee_type_id !== type);
    if (line) row.fee_lines = row.fee_lines.filter(item => item !== line.item);
    // Đặt số cho ô cột giữ ghi chú của các khoản bị gộp; sửa khoản lấy ghi chú trong thân lệnh.
    const joined = url === '/api/v7/trips/fees/set' ? [...new Set(ofType.map(item => item.note).filter(Boolean))].join('; ') || null : body.note ?? null;
    if (url !== '/api/v7/trips/fees/void' && body.amount_vnd !== null) S.line(row, type, body.amount_vnd, joined);
    resync(row, legacy);
    // Hình trả lời thật: sự kiện, từng đích kèm khoản sau đổi và số đã thu vào nợ chưa gồm VAT (null với chuyến), phiếu phân bổ lại.
    const answered = { ...legacy ? { legacy_row_id: row.id } : { trip_id: row.id }, fee_lines: row.fee_lines, counted_vnd: legacy ? row.current.counted_vnd : null };
    return wrote(cell, body.amount_vnd ?? null, { event_id: S.version + 1, targets: [structuredClone(answered)], reallocated: [] });
  }
  S.fail = [];   // mỗi câu là một lần máy chủ từ chối lệnh kế, sổ không đổi
  function run(url, body) {
    if (S.fail.length) return reply(422, { error: 'FEE_INVALID', message: S.fail.shift() });
    const denied = S.deny && body.idempotency_key.startsWith(S.deny.who);
    if (denied) return reply(S.deny.status, { error: S.deny.status === 401 ? 'AUTH_REQUIRED' : 'FORBIDDEN', message: 'Không có quyền.' });
    const { expected_version: expected, ...intent } = body, hash = JSON.stringify([url, intent]);
    try {
      assert.ok(FIELDS[url], `đường lạ: ${url}`);
      assert.deepEqual(Object.keys(body).filter(name => !['customer_id', 'expected_version', 'idempotency_key', ...FIELDS[url]].includes(name)), [], 'thân lệnh thừa trường');
      need(body.customer_id === 7 && Number.isInteger(expected) && typeof body.idempotency_key === 'string' && body.idempotency_key.length <= 128);
      const known = S.keys.get(body.idempotency_key);
      if (known) { need(known.hash === hash, 'IDEMPOTENCY_CONFLICT', 409); return reply(200, known.result); }
      need(body.saw ? expected <= S.version : expected === S.version, url.startsWith('/api/v7/trips/fees/') ? 'VERSION_CONFLICT' : 'STALE_LEDGER', 409);
      const result = apply(url, body);
      S.keys.set(body.idempotency_key, { hash, result });
      return reply(200, result);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      return reply(error.status, { error: error.code, message: `Máy chủ từ chối: ${error.code}` });
    }
  }
  S.fetch = async (url, options) => {
    if (options?.method !== 'POST') { S.log.push(url.includes('book=1') ? 'GET book' : 'GET'); return S.noRead ? reply(503, {}) : reply(200, S.ledger()); }
    const body = JSON.parse(options.body);
    S.log.push(`POST ${url}`);
    S.posts.push({ url, body, raw: options.body });
    S.active += 1;
    S.peak = Math.max(S.peak, S.active);
    try {
      if (S.held) await new Promise(resolve => { S.held.push(resolve); });
      if (S.lose === 'before') { S.lose = null; throw Error('mất mạng'); }
      const answer = run(url, body);
      if (S.lose === 'after') { S.lose = null; throw Error('mất mạng'); }
      return answer;
    } finally { S.active -= 1; }
  };
  return S;
}

// Bản sổ → thứ lõi thấy. Thành tiền của dòng sổ gốc gồm VAT, như ô trên màn.
function view(data) {
  const cells = new Map(), put = (row, col, value) => { if (value !== null && value !== undefined) cells.set(`${row}|${col}`, String(value)); };
  const fees = (row, lines) => {
    const types = new Set(lines.map(line => line.fee_type_id));
    for (const type of types) put(row, `fee:${type}`, sum(lines.filter(line => line.fee_type_id === type)));
    for (const line of lines) put(row, `line:${line.id}`, line.amount_vnd);
  };
  for (const trip of data.trips) {
    const row = `trip:${trip.id}`;
    put(row, 'price', trip.unit_price_vnd); put(row, 'date', trip.event_date); put(row, 'fee:domestic', trip.domestic_vnd); fees(row, trip.fee_lines);
  }
  for (const old of data.legacy_rows) {
    const row = `legacy:${old.id}`;
    put(row, 'price', old.current.unit_price_vnd); put(row, 'date', old.current.event_date); put(row, 'fee:domestic', old.domestic_vnd);
    put(row, 'counted', model.legacyShown(old.current.counted_vnd, old)); fees(row, old.fee_lines);
  }
  const order = [...data.trips.map(row => `trip:${row.id}`), ...data.legacy_rows.map(row => `legacy:${row.id}`)];
  const thang = new Map([...data.trips.map(row => [`trip:${row.id}`, row.month.slice(0, 7)]), ...data.legacy_rows.map(row => [`legacy:${row.id}`, row.current.month.slice(0, 7)])]);
  return { version: data.version, cells, order, thang };
}

async function open(server, libs = REAL, session = 'a', hoi = () => null) {
  const notices = [], answered = [];
  let core = null, keys = 0, painting = true;
  // Như trang thật: lượt vẽ báo cho api (shown) rồi mới đưa bản sổ cho lõi. Đang gõ dở ô khác thì hoãn cả hai (draws(false)).
  const feed = data => {
    if (!core || !painting) return;
    api.shown();
    const next = view(data);
    core.on.snapshot(next.version, next.cells, next.order, { thang: next.thang });
  };
  const api = libs.api.create({ customerId: 7, fetcher: server.fetch, onSnapshot: feed, onPatched: feed, onNotice: text => notices.push(text),
    key: () => `${session}-cu-${keys += 1}`, pause: async () => {} });
  await api.read();
  core = coreLib.tao({ ...view(api.snapshot()), session, policy: { arrows: 'commit', secondMove: 'hold' }, hoi });
  // answered: lõi ngay sau từng câu trả lời (version đang giữ, giá hai chuyến đầu).
  const gui = libs.gui.tao({ core, api, changed: () => answered.push([core.s.so.version,
    ...[11, 12].map(id => core.shown({ row: `trip:${id}`, col: 'price' }))]) });
  const type = (row, col, text) => {
    core.on.click({ row, col });
    if (col !== 'date' && /^\d+$/.test(text)) for (const digit of text) core.on.digit(digit); else core.on.input(text);
    core.on.enter();
    gui.day();
  };
  return { api, core, gui, notices, type, answered,
    draws: on => { painting = on; if (on) feed(api.snapshot()); },
    add:(row, fee, value) => { core.on.add(row, fee, value); gui.day(); },
    conflicts: () => core.s.notices.filter(x => x.kind === 'xung-dot').map(x => [x.addr.row, x.value]),
    tray: () => core.s.notices.filter(x => x.kind === 'chua-vao-o').map(x => x.value),
    sent: () => server.posts.filter(post => post.body.idempotency_key.startsWith(`${session}:`)),
  };
}
const ids = posts => posts.map(post => post.body.trip_id);

/** Một ca: mã thật đạt; mỗi bản đã gỡ lớp bảo vệ phải đỏ vì một khẳng định, không phải vì lỗi chạy. */
function both(name, run, ...removed) {
  test(name, () => run(REAL));
  for (const [how, libs] of removed) test(`${name} — đỏ khi ${how}`, () => assert.rejects(run(libs()), { name: 'AssertionError' }));
}

both('1. hai giá gõ nhanh: mỗi lúc một lệnh, đúng ô, đúng số đã thấy, đọc lại một lần', async libs => {
  const server = fakeServer(), p = await open(server, libs);
  server.hold();
  p.type('trip:11', 'price', '1500000');
  p.type('trip:12', 'price', '1600000');
  await rest();
  assert.equal(server.posts.length, 1);
  server.free();
  await rest();
  const saw = { state: 'null', month: '2027-01' };
  assert.deepEqual(server.posts.map(post => [post.url, post.body.trip_id, post.body.unit_price_vnd, post.body.saw]),
    [['/api/v7/trips/price', 11, '1500000', saw], ['/api/v7/trips/price', 12, '1600000', saw]]);
  assert.deepEqual([server.peak, server.writes.length, server.log.filter(x => x === 'GET book').length], [1, 2, 1]);
  assert.deepEqual([p.gui.dangGui, p.api.snapshot().trips[0].unit_price_vnd, p.notices.at(-1)], [false, '1500000', 'Đã lưu.']);
},
['bỏ saw khỏi thân lệnh', () => broken('gui', '...fields, saw } });', '...fields } });')],
['đọc lại sổ sau từng lệnh', () => broken('gui', 'stale = wrote = true;', 'wrote = true; await channel.read();')]);

both('2. mất trả lời trước hay sau khi máy chủ ghi: Thử lại gửi đúng thân và khóa, ghi một lần, không gì đi xen', async libs => {
  for (const [lose, press] of [['before', p => p.gui.thuLai()], ['after', p => p.api.retry()]]) {
    const server = fakeServer(), p = await open(server, libs);
    server.lose = lose;
    p.type('trip:11', 'price', '1500000');
    p.type('trip:12', 'price', '1600000');
    await rest();
    // Ô đường cũ gõ lúc này xếp sau lệnh chưa rõ, cùng dòng 11.
    p.api.quick('tripInfo', { trip_id: 11, field: 'carrier', value: 'A' }, { label: 'ô hãng tàu' });
    p.gui.day();
    await rest();
    assert.deepEqual([server.posts.length, p.gui.dangGui, p.api.hasPending(), p.notices.at(-1)], [1, true, true, libs.api.unknown], lose);
    press(p);
    await rest();
    assert.equal(server.posts[1].raw, server.posts[0].raw, lose);
    assert.deepEqual(server.writes.map(write => write.cell), ['trip:11|price', 'trip:12|price', 'trip:11|carrier'], lose);
    assert.deepEqual([server.posts.length, server.peak, p.gui.dangGui, p.api.hasPending(), p.conflicts()], [4, 1, false, false, []], lose);
  }
},
['Thử lại đổi khóa', () => broken('api', 'const sent = pending ??=', "if (pending) pending.body.idempotency_key += 'x';\n        const sent = pending ??=")],
['lệnh chưa rõ không được giữ lại', () => broken('api', 'onNotice(lost); } else pending = null;', 'onNotice(lost); }\n        pending = null;')],
['lượt gửi lại là một lượt mới', () => broken('api', 'Object.assign(pending?.run ?? { to: null }, ', 'Object.assign({ to: null }, ')]);

both('3a. ô đồng nghiệp đã đổi: giữ số đã gõ, ô khác lưu tiếp, số của họ về giữa hai lệnh, chỉ "ghi số của tôi" mới gửi lại', async libs => {
  const server = fakeServer(), a = await open(server, libs), b = await open(server, libs, 'b');
  b.type('trip:12', 'price', '2000000');
  await rest();
  server.log.length = 0;
  for (const [row, value] of [['trip:11', '1500000'], ['trip:12', '1600000'], ['trip:13', '1700000']]) a.type(row, 'price', value);
  await rest();
  assert.deepEqual(ids(a.sent()), [11, 12, 13]);
  assert.deepEqual([11, 12, 13].map(id => server.trip(id).unit_price_vnd), ['1500000', '2000000', '1700000']);
  const posts = server.log.flatMap((line, at) => (line.startsWith('POST') ? [at] : []));
  const read = server.log.indexOf('GET book');
  assert.ok(posts[1] < read && read < posts[2], `phải đọc lại giữa lệnh 2 và 3: ${server.log.join(', ')}`);
  assert.deepEqual([a.conflicts(), a.core.shown({ row: 'trip:12', col: 'price' })], [[['trip:12', '1600000']], '2000000']);
  a.gui.day();
  await rest();
  assert.equal(a.sent().length, 3, 'không tự gửi lại');
  a.core.on.mine(a.core.s.notices.find(x => x.kind === 'xung-dot').id);
  a.gui.day();
  await rest();
  const [first, again] = [a.sent()[1].body, a.sent()[3].body];
  assert.notEqual(again.idempotency_key, first.idempotency_key);
  assert.deepEqual(again.saw, { state: 'value', vnd: '2000000', month: '2027-01' });
  assert.deepEqual([server.trip(12).unit_price_vnd, a.conflicts()], ['1600000', []]);
},
['không đọc lại sau khi bị từ chối', () => broken('gui', 'await read(channel);   // số của người kia', '// số của người kia')]);

test('3b. chuyến vừa bị chuyển tháng hay xóa: số về khay, lệnh sau của chuyến đó không đi, chuyến khác lưu', async () => {
  for (const change of [server => server.move(12, '2027-02'), server => server.remove(12)]) {
    const server = fakeServer(), a = await open(server), b = await open(server, REAL, 'b');
    b.type('trip:14', 'price', '9000000');
    await rest();
    change(server);
    a.type('trip:12', 'price', '1600000');
    a.add('trip:12', 4, '50000');
    a.type('trip:13', 'price', '1700000');
    await rest();
    assert.deepEqual(ids(a.sent()), [12, 13]);
    assert.deepEqual([a.tray(), server.trip(13).unit_price_vnd], [['1600000', '50000'], '1700000']);
  }
});

test('3c. tháng khóa: chỉ tháng đó dừng, không gửi gì của tháng đó tới khi bấm Gửi tiếp, gửi tiếp vẫn so số đã thấy', async () => {
  const server = fakeServer(), a = await open(server), b = await open(server, REAL, 'b');
  server.locked.add('2027-01');
  a.type('trip:11', 'price', '1500000');
  a.type('trip:21', 'price', '2100000');
  a.type('trip:12', 'price', '1600000');
  await rest();
  assert.deepEqual([ids(a.sent()), server.trip(21).unit_price_vnd, a.gui.chuaGui], [[11, 21], '2100000', true]);
  server.locked.clear();
  b.type('trip:12', 'price', '9000000');
  await rest();
  a.gui.day();
  await rest();
  assert.equal(a.sent().length, 2);
  a.core.on.resume('2027-01');
  a.gui.day();
  await rest();
  assert.deepEqual([ids(a.sent()), server.trip(11).unit_price_vnd, server.trip(12).unit_price_vnd, a.conflicts()],
    [[11, 21, 11, 12], '1500000', '9000000', [['trip:12', '1600000']]]);
});

both('3d. hết phiên hay mất quyền: cả sổ dừng, không số nào mất, có quyền lại thì bấm mới gửi', async libs => {
  for (const status of [401, 403]) {
    const server = fakeServer(), a = await open(server, libs), b = await open(server, libs, 'b');
    server.deny = { who: 'a:', status };
    a.type('trip:11', 'price', '1500000');
    a.type('trip:12', 'price', '1600000');
    await rest();
    server.deny = null;
    b.type('trip:12', 'price', '9000000');
    await rest();
    a.gui.day();
    await rest();
    assert.equal(a.sent().length, 1, `${status}: chưa bấm thì chưa gửi`);
    a.core.on.resume();
    a.gui.day();
    await rest();
    assert.deepEqual([server.trip(11).unit_price_vnd, server.trip(12).unit_price_vnd, a.conflicts()], ['1500000', '9000000', [['trip:12', '1600000']]], String(status));
  }
},
['401 và 403 bị coi như mọi lỗi khác', () => broken('gui', "response.status === 401 || response.status === 403 ? 'FORBIDDEN' : ", '')]);

both('4. cùng một ô gõ hai lần liền: lệnh sau thấy số của lệnh trước, cả hai lưu đúng thứ tự', async libs => {
  const server = fakeServer(), p = await open(server, libs);
  server.hold();
  p.type('trip:11', 'price', '1500000');
  await rest();
  p.type('trip:11', 'price', '1700000');
  await rest();
  assert.equal(server.posts.length, 1);
  server.free();
  await rest();
  assert.deepEqual(server.posts[1].body.saw, { state: 'value', vnd: '1500000', month: '2027-01' });
  assert.deepEqual([server.writes.map(write => write.value), server.trip(11).unit_price_vnd], [['1500000', '1700000'], '1700000']);
},
['khóa lệnh theo ô thay vì theo số gõ', () => broken('gui', 'idempotency_key: y.id,', 'idempotency_key: y.cell.col,')]);

both('5. dòng sổ gốc, giá rồi phí cùng dòng: lệnh sau mang Thành tiền mới, gồm VAT', async libs => {
  const server = fakeServer(), p = await open(server, libs);
  p.type('legacy:5', 'price', '2000');
  p.type('legacy:5', 'fee:4', '500');
  await rest();
  assert.deepEqual(server.posts.map(post => post.body.saw), [
    { state: 'value', vnd: '1000', counted: '1080', month: '2027-01' }, { state: 'missing', counted: '2160', month: '2027-01' }]);
  assert.deepEqual([server.writes.length, server.legacy[0].current.counted_vnd, p.conflicts()], [2, '2500', []]);
},
['không đọc lại trước lệnh kế', () => broken('gui', "kind === 'legacy' && col", "kind === 'none' && col")]);

const OTHERS = {
  'xóa dòng': { urls: ['/api/v7/rows/delete'], cells: ['rows'],
    run: p => p.api.quick('rowsDelete', { rows: [{ kind: 'trip', id: 14 }] }, { patch: data => model.patchLedger(data, 'rowsDelete', { rows: [{ kind: 'trip', id: 14 }] }) }) },
  'phiếu thu': { urls: ['/api/v7/receipts'], cells: ['receipt'],
    run: p => p.api.submit('receipt', { date: '2027-01-01', method: 'CK', amount_vnd: '1000', reference: 'thử' }) },
};
const CELL = '/api/v7/trips/price';
async function cellsFirst(libs, names = Object.keys(OTHERS)) {
  for (const name of names) {
    const other = OTHERS[name], server = fakeServer(), p = await open(server, libs), errors = [];
    server.hold();
    p.type('trip:11', 'price', '1500000');
    p.type('trip:12', 'price', '1600000');
    await rest();
    other.run(p).catch(error => errors.push(error.message));
    await rest();
    assert.equal(server.posts.length, 1, name);
    server.free();
    await rest();
    assert.deepEqual([errors, server.posts.map(post => post.url), server.peak], [[], [CELL, CELL, ...other.urls], 1], name);
    assert.deepEqual(server.writes.map(write => write.cell), ['trip:11|price', 'trip:12|price', ...other.cells], name);
  }
}
async function cellsAfter(libs) {
  for (const [name, other] of Object.entries(OTHERS)) {
    const server = fakeServer(), p = await open(server, libs), errors = [];
    server.hold();
    other.run(p).catch(error => errors.push(error.message));
    await rest();
    p.type('trip:11', 'price', '1500000');
    await rest();
    assert.equal(server.posts.length, 1, name);
    server.free();
    await rest();
    assert.deepEqual([errors, server.posts.map(post => post.url), server.peak], [[], [...other.urls, CELL], 1], name);
    assert.deepEqual(server.writes.map(write => write.cell), [...other.cells, 'trip:11|price'], name);
  }
}
both('6a. xóa dòng, phiếu thu bấm lúc lệnh ô đang đi: đợi, không hai lệnh một lúc, không mất gì', libs => cellsFirst(libs),
  ['cửa chờ không biết lượt ô', () => broken('api', 'while (queueRun || lane) await (queueRun ?? lane.done);', 'while (queueRun) await queueRun;')]);
both('6b. ô gõ lúc xóa dòng, phiếu thu đang đi: lệnh ô đợi', libs => cellsAfter(libs),
  ['lượt ô không đợi kênh trống', () => broken('api', 'while (!pending?.cell && taken())', 'while (false)')]);
both('6c. lượt ô xong thì ô đường cũ đang xếp hàng được gửi', libs => cellsFirst(libs, ['xóa dòng']),
  ['lượt ô không thả hàng đợi', () => broken('api', 'lane = null; done(); onSaving(); release();', 'lane = null; done(); onSaving();')]);

both('7. thêm khoản và nội địa khi đồng nghiệp đổi dòng khác: ghi một lần; cùng loại phí vừa được họ thêm thì hỏi', async libs => {
  const server = fakeServer(), a = await open(server, libs), b = await open(server, libs, 'b');
  b.type('trip:14', 'price', '9000000');
  await rest();
  a.add('trip:11', 4, '50000');
  a.type('trip:12', 'fee:domestic', '300000');
  await rest();
  assert.deepEqual(a.sent().map(post => [post.url, post.body.saw]), [
    ['/api/v7/trips/fees/add', { state: 'missing', month: '2027-01' }], ['/api/v7/trips/domestic', { state: 'null', month: '2027-01' }]]);
  assert.deepEqual([sum(server.trip(11).fee_lines), server.trip(12).domestic_vnd, a.conflicts()], ['50000', '300000', []]);
  // Hai khoản cùng loại gõ liền, trang chưa vẽ lại ở giữa.
  a.core.on.add('trip:13', 4, '100');
  a.core.on.add('trip:13', 4, '200');
  a.gui.day();
  await rest();
  assert.deepEqual([server.trip(13).fee_lines.map(line => line.amount_vnd), a.conflicts()], [['100', '200'], []]);
  b.add('trip:14', 4, '70000');
  await rest();
  a.add('trip:14', 4, '70000');
  await rest();
  assert.deepEqual([server.trip(14).fee_lines.length, a.conflicts()], [1, [['trip:14', '70000']]]);
},
['bỏ saw (so cả sổ)', () => broken('gui', '...fields, saw } });', '...fields } });')],
['không đưa tổng mới của loại phí cho lõi', () => broken('gui', 'cells.push([`${key}|fee:${type}`, total(lines, type)]);', 'cells.length = 0;')]);

both('8. lệnh giá không bao giờ mang other_fee_vnd; xóa trắng cột phí đi bằng fees/set số null kèm saw', async libs => {
  const server = fakeServer();
  server.line(server.trip(11), 4, '70000');
  server.trip(11).other_fee_vnd = '70000';
  server.line(server.trip(12), 4, '50000');
  const p = await open(server, libs);
  p.type('trip:11', 'price', '1500000');
  await rest();
  p.type('trip:12', 'fee:4', '');
  await rest();
  assert.equal(Object.hasOwn(server.posts[0].body, 'other_fee_vnd'), false);
  assert.deepEqual([server.trip(11).unit_price_vnd, server.trip(11).other_fee_vnd], ['1500000', '70000']);
  assert.deepEqual([server.posts[1].url, server.posts[1].body.amount_vnd, server.posts[1].body.saw],
    ['/api/v7/trips/fees/set', null, { state: 'value', vnd: '50000', month: '2027-01' }]);
  assert.deepEqual(server.trip(12).fee_lines, []);
},
['lệnh giá mang phụ phí', () => broken('gui', 'unit_price_vnd: y.value });', 'unit_price_vnd: y.value, other_fee_vnd: null });')],
['xóa trắng gửi số 0', () => broken('gui', 'Number(y.cell.col.slice(4)), amount_vnd: y.value });', "Number(y.cell.col.slice(4)), amount_vnd: y.value ?? '0' });")]);

both('9. còn số chưa tới máy chủ thì rời trang được hỏi: đang đi, đợi sau phiếu thu, đang dừng vì khóa tháng', async libs => {
  const server = fakeServer(), p = await open(server, libs);
  const unsaved = () => p.api.hasPending() || p.api.saving();   // đúng câu hỏi của so-khach-v7-ui.js lúc beforeunload
  server.hold();
  p.type('trip:11', 'price', '1500000');
  await rest();
  assert.deepEqual([unsaved(), p.gui.chuaGui], [true, true]);
  server.free();
  await rest();
  assert.deepEqual([unsaved(), p.gui.chuaGui], [false, false]);
  server.hold();
  OTHERS['phiếu thu'].run(p);
  await rest();
  p.type('trip:12', 'price', '1600000');
  await rest();
  assert.deepEqual([unsaved(), p.gui.chuaGui], [true, true]);
  server.free();
  await rest();
  server.locked.add('2027-01');
  p.type('trip:11', 'price', '1800000');
  await rest();
  assert.equal(p.gui.chuaGui, true, 'số đang dừng vì khóa tháng vẫn là số chưa lưu');
},
['chỉ tính lệnh đang đi', () => broken('gui', "get chuaGui() { return core.s.outbox.some(item => item.state !== 'ask'); }", "get chuaGui() { return core.s.outbox.some(item => item.state === 'sent'); }")]);

test('mọi việc còn lại qua được luật máy chủ: ngày, ô dòng sổ gốc, sửa khoản hai lần rồi xóa khoản', async () => {
  const server = fakeServer(), line = server.line(server.trip(12), 4, '500', 'ghi chú'), p = await open(server);
  p.type('trip:13', 'date', '2027-01-09');
  p.type('legacy:5', 'date', '2027-01-07');
  p.type('legacy:5', 'fee:domestic', '300');
  p.add('legacy:5', 6, '40');
  await rest();
  server.hold();
  p.type('trip:12', `line:${line}`, '600');
  await rest();
  p.type('trip:12', `line:${line}`, '700');
  server.free();
  await rest();
  const [kept] = server.trip(12).fee_lines;
  assert.deepEqual([server.trip(12).fee_lines.length, kept.amount_vnd, kept.note], [1, '700', 'ghi chú']);
  p.type('trip:12', `line:${kept.id}`, '');
  await rest();
  assert.deepEqual([server.trip(12).fee_lines, p.conflicts(), server.writes.length], [[], [], 7]);
  assert.deepEqual([server.trip(13).event_date, server.legacy[0].current.event_date, server.legacy[0].domestic_vnd], ['2027-01-09', '2027-01-07', '300']);
});

test('khoản phí đã bị người khác xóa: không gửi gì, số ở lại với câu chưa lưu, lệnh sau đi tiếp', async () => {
  const server = fakeServer(), line = server.line(server.trip(12), 4, '500'), p = await open(server);
  server.trip(12).fee_lines = [];
  server.version += 1;
  await p.api.read();
  p.core.on.add('trip:11', 4, '10');
  p.core.s.outbox.unshift({ ...p.core.s.outbox[0], id: 'a:99', addr: { row: 'trip:12', col: `line:${line}` }, op: 'set', value: '600',
    saw: { state: 'value', vnd: '500', month: '2027-01' } });
  p.gui.day();
  await rest();
  assert.deepEqual([server.posts.map(post => post.url), p.conflicts()], [['/api/v7/trips/fees/add'], [['trip:12', '600']]]);
});

// Giao thức mục 4 điểm 12: trả lời nhảy quá một bước là người khác đã đổi chỗ trang chưa vẽ.
const without13 = { rows: [{ kind: 'trip', id: 13 }] };
const remove13 = p => p.api.quick('rowsDelete', without13, { patch: data => model.patchLedger(data, 'rowsDelete', without13), label: 'lệnh xóa chuyến' });
async function colleagueFirst(libs) {
  const server = fakeServer(), a = await open(server, libs), b = await open(server, libs, 'b');
  b.type('trip:14', 'price', '2500000');
  b.type('trip:12', 'fee:domestic', '300000');
  await rest();
  return { server, a };
}
both('12a. sổ nhảy quá một bước: lệnh không có số đã thấy đang đợi, hay bấm trước lượt vẽ, đều trả lại; vẽ rồi bấm lại mới đi', async libs => {
  const { server, a } = await colleagueFirst(libs);
  a.draws(false);   // đang gõ dở ô khác
  server.hold();
  a.type('trip:11', 'price', '1500000');
  await rest();
  // Dòng 13 không ai đổi: luật so từng dòng vẫn cho ô chữ này đi, dù người gõ chưa thấy sổ mới.
  const carrier = value => a.api.quick('tripInfo', { trip_id: 13, field: 'carrier', value }, { label: 'ô hãng tàu' });
  const queued = carrier('A');
  server.free();
  await rest();
  assert.deepEqual([(await queued).status, server.trip(11).unit_price_vnd, server.trip(13).carrier], ['dropped', '1500000', 'cũ']);
  // Sổ đã đọc lại mà màn chưa vẽ: xóa, ô chữ và phiếu thu đều chưa đi.
  const late = [await remove13(a), await carrier('B')];
  await a.api.submit('receipt', { date: '2027-01-01', method: 'CK', amount_vnd: '1000', reference: 'thử' });
  assert.deepEqual([late.map(x => x.status), a.api.lastOutcome().status, Boolean(a.api.notReady())], [['stale', 'stale'], 'stale', true]);
  assert.deepEqual([server.writes.length, a.sent().length, server.posts.filter(post => post.body.idempotency_key.startsWith('a-cu')).length], [3, 1, 0]);
  assert.match(a.notices.join(' '), /Chưa lưu lệnh xóa chuyến/);
  a.draws(true);
  assert.equal(a.api.notReady(), '');
  assert.equal((await remove13(a)).status, 'saved');
  assert.equal(Boolean(server.trip(13)), false);
},
['kênh không giữ lệnh cũ lại', () => broken('api', 'if (from === null) strayed(version);', '')],
['cửa chờ bỏ qua lượt chưa vẽ', () => broken('api', '&& !early', '')],
['ô đường cũ bấm trước lượt vẽ vẫn đi', () => broken('api', 'if (unpainted || unseen.size', 'if (unseen.size')]);

both('12a2. xóa một khoản lúc sổ đã đọc mà màn chưa vẽ: không gửi, nêu lệnh; vẽ rồi bấm lại mới xóa', async libs => {
  const server = fakeServer(), lineId = server.line(server.trip(11), 4, '500'), a = await open(server, libs), b = await open(server, libs, 'b');
  b.type('trip:14', 'price', '2500000');
  b.type('trip:12', 'fee:domestic', '300000');
  await rest();
  a.draws(false);
  server.hold();
  a.type('trip:11', 'price', '1500000');
  await rest();
  server.free();
  await rest();
  assert.equal(a.api.nhapLoi.xoaNut('trip:11', lineId), '');
  await rest();
  assert.deepEqual([a.sent().length, server.trip(11).fee_lines.length], [1, 1]);
  assert.match(a.notices.join(' '), /Chưa lưu lệnh xóa /);
  a.draws(true);
  assert.equal(a.api.nhapLoi.xoaNut('trip:11', lineId), '');
  await rest();
  assert.deepEqual(server.trip(11).fee_lines, []);
},
['xóa khoản không xét sổ chưa vẽ', () => broken('api', 'if (!con() || unpainted || unseen.size)', 'if (!con())')]);

both('12c. sổ nhảy mà đọc lại không được: màn vẽ lại bản cũ không tính là đã thấy; đọc được và vẽ rồi lệnh mới đi', async libs => {
  const { server, a } = await colleagueFirst(libs), carrier = () => a.api.quick('tripInfo', { trip_id: 13, field: 'carrier', value: 'A' }, { label: 'ô hãng tàu' });
  server.noRead = true;
  a.type('trip:11', 'price', '1500000');
  await rest();
  a.draws(true);   // màn vẽ lại bản đang giữ, chưa có số của đồng nghiệp
  assert.deepEqual([(await carrier()).status, a.sent().length, server.posts.filter(post => post.body.idempotency_key.startsWith('a-cu')).length], ['stale', 1, 0]);
  // Chưa đọc được sổ thì không câu nào được bảo xem số mới: trên màn chưa có số nào mới.
  assert.match(a.notices.at(-1), /^Chưa lưu ô hãng tàu: Sổ vừa thay đổi mà chưa đọc được sổ mới\./);
  await a.api.submit('tripInfo', { trip_id: 13, field: 'carrier', value: 'B' });
  assert.match(a.notices.at(-1), /^Lệnh vừa bấm chưa ghi: sổ vừa đổi mà chưa đọc được sổ mới\./);
  assert.equal(a.api.notReady(), a.notices.at(-1));
  server.noRead = false;
  await a.api.read();
  await rest();
  assert.deepEqual([(await carrier()).status, server.trip(13).carrier], ['saved', 'A']);
},
['lượt vẽ nào cũng coi là đã thấy', () => broken('api', 'if (confirmed.version >= unpainted) unpainted = 0;', 'unpainted = 0;')]);

both('12d. lệnh bấm lúc lượt ô đang đi, sổ nhảy rồi màn vẽ trước khi nó tới lượt: vẫn trả lại, bấm lại mới đi', async libs => {
  const { server, a } = await colleagueFirst(libs), carrier = () => a.api.submit('tripInfo', { trip_id: 13, field: 'carrier', value: 'C' });
  server.hold();
  a.type('trip:11', 'price', '1500000');
  await rest();
  const waiting = carrier();   // người bấm còn thấy sổ cũ
  server.free();
  await waiting;
  await rest();
  assert.deepEqual([a.api.lastOutcome().status, server.trip(13).carrier, a.api.notReady()], ['stale', 'cũ', '']);
  await carrier();
  await rest();
  assert.equal(server.trip(13).carrier, 'C');
},
['lần sổ nhảy không được đếm', () => broken('api', 'strays += 1; unpainted = Math.max', 'unpainted = Math.max')]);

both('12b. sổ nhảy thì lõi nhận số ngay dưới số máy chủ: hai số liền của mình vẫn vào lõi, bản đọc lại sau đó mới hơn', async libs => {
  const { server, a } = await colleagueFirst(libs);
  const from = a.core.s.so.version;
  server.hold();
  a.type('trip:11', 'price', '1500000');
  a.type('trip:12', 'price', '1600000');
  await rest();
  server.free();
  await rest();
  assert.equal(server.version, from + 4);   // hai lượt của đồng nghiệp, hai lượt của mình
  assert.deepEqual(a.answered.slice(0, 2), [[from + 2, '1500000', '1600000'], [from + 3, '1500000', '1600000']]);
  assert.deepEqual([a.core.s.so.version, a.core.shown({ row: 'trip:14', col: 'price' })], [server.version, '2500000']);
},
['đưa nguyên version máy chủ cho lõi', () => broken('gui', 'result.version - 1', 'result.version')]);

// Mục 4 điểm 11: thay khoản mà đổi loại thì máy chủ không nhận saw, vẫn so cả sổ.
both('13. đổi loại một khoản đi cửa thường: không mang số đã thấy, sổ đã đổi thì trả lại', async libs => {
  const server = fakeServer(), a = await open(server, libs), b = await open(server, libs, 'b');
  a.add('trip:11', 4, '50000');
  await rest();
  const [line] = server.trip(11).fee_lines;
  const change = () => a.api.submit('feeReplace', { fee_line_id: line.id, fee_type_id: 5, amount_vnd: '50000', note: null,
    saw: { state: 'value', vnd: '50000', month: '2027-01' } });
  b.type('trip:12', 'price', '2000000');
  await rest();
  const refused = await change();
  assert.equal(refused?.error, 'VERSION_CONFLICT');
  await a.api.read();
  await change();
  assert.deepEqual([a.api.lastOutcome().status, server.trip(11).fee_lines.map(item => item.fee_type_id)], ['saved', [5]]);
  assert.deepEqual(server.posts.filter(post => post.url.endsWith('/replace')).map(post => 'saw' in post.body), [false, false]);
},
['đường đổi loại mang số đã thấy', () => broken('api', "'/api/v7/trips/fees/replace', ['fee_line_id', 'fee_type_id', 'amount_vnd', 'note']",
  "'/api/v7/trips/fees/replace', ['fee_line_id', 'fee_type_id', 'amount_vnd', 'note', 'saw']")]);

// ---- Cửa của khung ô Khác và nút Hoàn tác (api.nhapLoi). view() đưa cả ô `line:` và `date` vào lõi; trang thật chưa đưa hai loại ô đó. ----
const lines = row => row.fee_lines.map(line => [line.amount_vnd, line.note]);

both('14. thêm ở khung: số đã thấy là số lúc gõ chữ số đầu, ghi chú đi theo; đồng nghiệp vừa thêm cùng loại thì không ghi', async libs => {
  const server = fakeServer(), a = await open(server, libs), b = await open(server, libs, 'b');
  const chup = a.api.nhapLoi.chup('trip:11'), first = a.api.nhapLoi.them('trip:11', 4, '70000', { note: 'bốc thêm', chup });
  await rest();
  assert.deepEqual([a.sent()[0].body.saw, lines(server.trip(11)), a.api.nhapLoi.ketQua(first).ket], [{ state: 'missing', month: '2027-01' }, [['70000', 'bốc thêm']], 'saved']);
  const typed = a.api.nhapLoi.chup('trip:11');   // gõ chữ số đầu: đang thấy 70.000
  await b.api.read(); b.draws(true);
  b.add('trip:11', 4, '5000');
  await rest();
  await a.api.read(); a.draws(true);             // số của đồng nghiệp tới màn trong lúc còn đang gõ
  const second = a.api.nhapLoi.them('trip:11', 4, '30000', { chup: typed });
  await rest();
  assert.deepEqual([a.sent().at(-1).body.saw.vnd, a.api.nhapLoi.ketQua(second), lines(server.trip(11)).length],
    ['70000', { ket: 'conflict', code: 'CELL_CHANGED', cau: 'Máy chủ từ chối: CELL_CHANGED' }, 2]);
  a.api.nhapLoi.bo(second);
  assert.deepEqual(a.conflicts(), []);
},
['số đã thấy lấy lúc Enter', () => broken('gui', 'return giao(on => on.add(row, type, value, { note: note || undefined, saw }));', 'return giao(on => on.add(row, type, value, { note: note || undefined }));')],
['ghi chú không đi theo khoản mới', () => broken('gui', '...(y.note ? { note: y.note } : {})', '')]);

both('14b. khoản thêm hay khoản sửa lưu được không gỡ câu "Chưa lưu" của số khác (mục 3)', async libs => {
  const server = fakeServer(), line = server.line(server.trip(11), 2, '40000'), a = await open(server, libs), b = await open(server, libs, 'b'), door = a.api.nhapLoi;
  b.type('trip:11', 'fee:4', '300000');
  await rest();
  a.type('trip:11', 'fee:4', '150000');   // A chưa thấy số của B: máy chủ không ghi
  await rest();
  const named = () => a.api.notSaved().includes('150.000');
  assert.equal(named(), true, a.api.notSaved());
  door.them('trip:11', 4, '30000');       // một khoản riêng cùng loại
  await rest();
  assert.equal(named(), true, 'khoản cộng thêm không gỡ câu nào');
  door.suaKhoan('trip:11', line, '41000');
  await rest();
  assert.deepEqual([named(), server.trip(11).fee_lines.length], [true, 3]);
  // Thêm cho nhiều dòng không đi qua lõi: lượt sau cùng loại mà khác dòng không gỡ câu của lượt trước, đúng lượt đó gửi lại thì gỡ.
  const many = (rows, amount) => ({ targets: rows.map(trip_id => ({ trip_id })), fee_type_id: 4, amount_vnd: amount });
  const add = fields => ({ path: '/api/v7/trips/fees/add', intent: fields });
  a.api.lostCell('feeAdd', many([12, 13], '70000'), 'khoản cho hai chuyến');
  a.api.loi.saved(add(many([13, 14], '70000')));
  assert.equal(a.api.notSaved().includes('khoản cho hai chuyến'), true);
  a.api.loi.saved(add(many([12, 13], '70000')));
  assert.equal(a.api.notSaved().includes('khoản cho hai chuyến'), false);
},
['khoản thêm gỡ câu của ô cột phí', () => broken('api', 'const cell = cellOf(command), at', "if (command.path === routes.feeAdd[0]) for (const target of command.intent.targets) unsaved = unsaved.filter(item => item.cell !== cellOf({ path: routes.feeSet[0], intent: { target, fee_type_id: command.intent.fee_type_id } })); const cell = cellOf(command), at")]);

both('15. sửa số, sửa ghi chú, xóa một khoản ở khung: mỗi việc một lệnh kèm số đã thấy; khung đã hỏi Thành tiền thì không hỏi lại', async libs => {
  const server = fakeServer();
  server.line(server.trip(11), 4, '70000', 'cũ');
  // Luật hỏi như trang thật: ô một khoản (line:) không bao giờ hỏi, vì khung đã hỏi trước khi giao việc.
  const a = await open(server, libs, 'a', y => (y.cell.col.startsWith('line:') ? null : 'COUNTED_CHANGES')), door = a.api.nhapLoi, id = () => server.trip(11).fee_lines[0].id;
  assert.deepEqual([door.coKhoan('trip:11', id()), door.coKhoan('trip:11', 999)], [true, false]);
  door.suaKhoan('trip:11', id(), '80000');
  await rest();
  assert.deepEqual(lines(server.trip(11)), [['80000', 'cũ']]);
  door.suaKhoan('trip:11', id(), '80000', 'mới');
  await rest();
  assert.deepEqual(lines(server.trip(11)), [['80000', 'mới']]);
  door.xoaKhoan('trip:11', id());
  await rest();
  assert.deepEqual([lines(server.trip(11)), a.sent().map(post => [post.url.split('/').pop(), post.body.saw.vnd]), a.core.s.outbox.length],
    [[], [['replace', '70000'], ['replace', '80000'], ['void', '80000']], 0]);
},
['ghi chú không đi theo lệnh sửa khoản', () => broken('gui', 'on.line(oKhoan(row, lineId), value, { note })', 'on.line(oKhoan(row, lineId), value)')]);

both('16. khoản thêm đang chờ đứng cạnh khoản đang có, và không bị đếm hai lần khi bản đọc lại đã có nó', async libs => {
  const server = fakeServer();
  server.line(server.trip(11), 4, '70000', 'cũ');
  const a = await open(server, libs), shown = () => a.api.snapshot().trips[0].fee_lines.map(line => [line.amount_vnd, Boolean(line.them)]);
  server.lose = 'after';
  const id = a.api.nhapLoi.them('trip:11', 4, '30000');
  await rest();
  assert.equal(a.api.nhapLoi.ketQua(id).chuaRo, true);
  assert.deepEqual(shown(), [['70000', false], ['30000', true]]);
  await a.api.read();
  assert.deepEqual(shown(), [['70000', false], ['30000', false]]);
  await a.gui.thuLai();
  await rest();
  assert.deepEqual([a.api.nhapLoi.ketQua(id).ket, lines(server.trip(11)).length], ['saved', 2]);
},
['khoản đang chờ được vá cả khi bản sổ đã có nó', () => broken('gui', 'if (tong - BigInt(total(lines, c.loai) ?? 0) !== BigInt(c.value)) return null;', '')]);

both('17. Hoàn tác đổi ngày qua lõi: số đã thấy là ngày lần đổi để lại; đồng nghiệp đổi tiếp thì không đè; còn đang lưu thì đợi', async libs => {
  const server = fakeServer(), a = await open(server, libs), b = await open(server, libs, 'b'), door = a.api.nhapLoi;
  assert.equal(door.hoanTac('trip:11', '2027-01-05'), null);   // chưa đổi ngày nào
  server.hold();
  a.type('trip:11', 'date', '2027-01-09');
  await rest();
  assert.equal(door.hoanTac('trip:11', '2027-01-05'), 'cho');
  server.free();
  await rest();
  const undo = door.hoanTac('trip:11', '2027-01-05');
  await rest();
  assert.deepEqual([a.sent().at(-1).body.value, a.sent().at(-1).body.saw, door.ketQua(undo).ket, server.trip(11).event_date],
    ['2027-01-05', { state: 'value', text: '2027-01-09', month: '2027-01' }, 'saved', '2027-01-05']);
  a.type('trip:11', 'date', '2027-01-09');
  await rest();
  await b.api.read(); b.draws(true);
  b.type('trip:11', 'date', '2027-01-20');
  await rest();
  const late = door.hoanTac('trip:11', '2027-01-05');
  await rest();
  assert.deepEqual([door.ketQua(late).code, server.trip(11).event_date], ['CELL_CHANGED', '2027-01-20']);
},
['Hoàn tác không đợi lần đổi còn đang lưu', () => broken('gui', "if (core.s.outbox.some(item => item.addr.row === row && item.addr.col === 'date')) return 'cho';", '')]);

both('17b. Hoàn tác đưa cho lõi đúng ngày in ở dòng mờ vừa bấm', async libs => {
  const server = fakeServer(), a = await open(server, libs), door = a.api.nhapLoi, asked = [], undo = a.core.on.undo;
  a.core.on.undo = (addr, iso) => { asked.push([addr, iso]); return undo(addr, iso); };
  a.type('trip:11', 'date', '2027-01-09');
  await rest();
  door.hoanTac('trip:11', '2027-01-05');
  await rest();
  assert.deepEqual(asked, [[{ row: 'trip:11', col: 'date' }, '2027-01-05']]);
},
['Hoàn tác không đưa ngày của dòng mờ', () => broken('gui', "on.undo({ row, col: 'date' }, iso)", "on.undo({ row, col: 'date' })")]);

// ---- Khung sửa hay xóa một khoản không đụng tới chỗ người dùng đang gõ: số còn ở khay thì ở nguyên đó. ----
// Khay có '1600000': đồng nghiệp chen một chuyến ngay dưới dòng đang gõ nên số kế không biết của chuyến nào.
async function coSoOKhay(libs) {
  const server = fakeServer();
  server.line(server.trip(13), 4, '70000', 'cũ');
  const a = await open(server, libs), { core } = a, lineId = server.trip(13).fee_lines[0].id;
  core.on.click({ row: 'trip:11', col: 'price' });
  for (const digit of '1500000') core.on.digit(digit);
  server.trips.splice(1, 0, { ...structuredClone(server.trip(12)), id: 99, unit_price_vnd: null, fee_lines: [] }); server.version += 1;
  await a.api.read();
  core.on.enter(); a.gui.day();
  for (const digit of '1600000') core.on.digit(digit);
  core.on.enter(); a.gui.day();
  await rest();
  assert.deepEqual(a.tray(), ['1600000'], 'chuẩn bị: số thứ hai phải ở khay');
  return { server, a, lineId, door: a.api.nhapLoi };
}
both('23. sửa số, sửa ghi chú, xóa một khoản ở khung: số đang nằm ở khay còn nguyên, không bị ghi vào đâu', async libs => {
  for (const [how, act, left] of [
    ['sửa số', (door, id) => door.suaKhoan('trip:13', id, '80000'), [['80000', 'cũ']]],
    ['sửa ghi chú', (door, id) => door.suaKhoan('trip:13', id, '70000', 'mới'), [['70000', 'mới']]],
    ['xóa', (door, id) => door.xoaKhoan('trip:13', id), []]]) {
    const { server, a, lineId, door } = await coSoOKhay(libs);
    // Khung không đụng chỗ người gõ đang đứng: con trỏ, chỗ đang chép dở, số chờ tới lượt bấm.
    const cho = () => structuredClone([a.core.s.active, a.core.s.tro, a.core.s.cho]), truoc = cho();
    act(door, lineId);
    await rest();
    assert.deepEqual(cho(), truoc, how);
    assert.deepEqual([a.tray(), server.writes.filter(write => write.value === '1600000').length, lines(server.trip(13))], [['1600000'], 0, left], how);
  }
},
['sửa khoản đi như bấm vào ô rồi gõ', () => broken('gui', 'suaKhoan: (row, lineId, value, note) => giao(on => on.line(oKhoan(row, lineId), value, { note })),',
  'suaKhoan: (row, lineId, value, note) => giao(on => { on.click(oKhoan(row, lineId)); on.input(value, { note }); on.enter(); on.leave(); }),')],
['xóa khoản đi như bấm vào ô rồi gõ', () => broken('gui', 'on.line(oKhoan(row, lineId), null);', "on.click(oKhoan(row, lineId)); on.input(''); on.enter(); on.leave();")]);

// ---- Lệnh không mang số đã thấy xếp sau một lượt nhiều ô: lượt đó chỉ thay được việc xem sổ khi mọi lượt ghi giữa chừng là của chính mình. ----
const xoaDong = a => a.api.quick('rowsDelete', { rows: [{ kind: 'trip', id: 13 }] },
  { patch: data => model.patchLedger(data, 'rowsDelete', { rows: [{ kind: 'trip', id: 13 }] }), label: 'lệnh xóa chuyến' });
const oChu = (a, trip = 13) => a.api.quick('tripInfo', { trip_id: trip, field: 'carrier', value: 'của tôi' }, { label: 'ô hãng tàu' });
async function haiGiaDangDi(libs) {
  const server = fakeServer(), a = await open(server, libs);
  server.hold();
  a.type('trip:11', 'price', '1500000');
  a.type('trip:12', 'price', '1600000');
  await rest();
  return { server, a };
}

both('24. lệnh xếp sau lượt ô, trong lượt có ô bị từ chối và đồng nghiệp đã đổi đúng dòng đó: trả lại, không đè', async libs => {
  for (const [how, act] of [['ô chữ', oChu], ['xóa dòng', xoaDong]]) {
    const { server, a } = await haiGiaDangDi(libs);
    server.trip(11).unit_price_vnd = '999'; server.trip(13).carrier = 'của đồng nghiệp'; server.version += 2;
    const queued = act(a);
    server.free();
    const out = await queued;
    await rest();
    assert.deepEqual([server.trip(12).unit_price_vnd, out.status, server.trip(13)?.carrier], ['1600000', 'dropped', 'của đồng nghiệp'], how);
  }
},
['lượt ô không nhớ chuỗi của mình bắt đầu từ đâu', () => broken('api', '&& !(seen.version < behind.since)', '')]);

both('25. cả lượt ô là lệnh của mình thì lệnh xếp sau vẫn đi, kể cả ở dòng lượt đó vừa ghi; dòng không ai đổi thì sổ có nhảy vẫn đi', async libs => {
  for (const [how, act, done] of [['ô chữ', a => oChu(a, 11), server => server.trip(11).carrier === 'của tôi'], ['xóa dòng', xoaDong, server => !server.trip(13)]]) {
    const { server, a } = await haiGiaDangDi(libs);
    const queued = act(a);
    server.free();
    const out = await queued;
    await rest();
    assert.deepEqual([out.status, done(server)], ['saved', true], how);
  }
  const { server, a } = await haiGiaDangDi(libs);
  server.trip(11).unit_price_vnd = '999'; server.version += 1;
  const queued = oChu(a);
  server.free();
  const out = await queued;
  await rest();
  assert.deepEqual([out.status, server.trip(13).carrier], ['saved', 'của tôi'], 'dòng không ai đổi');
},
['ô nào cũng coi như bắt đầu chuỗi mới', () => broken('api', 'if (from !== null && lane.to !== from) lane.since = from;', 'if (from !== null) lane.since = from;')]);

both('26. sổ gốc: đồng nghiệp ghi giữa lệnh của mình và lượt đọc lại ngay sau nó thì chuỗi của mình đứt ở đó', async libs => {
  const server = fakeServer(), fetch = server.fetch;
  server.fetch = async (url, options) => {
    const answer = await fetch(url, options);
    if (url === '/api/v7/legacy/edit') { server.trip(13).carrier = 'của đồng nghiệp'; server.version += 1; }
    return answer;
  };
  const a = await open(server, libs);
  server.hold();
  a.type('legacy:5', 'price', '2000');
  a.type('trip:12', 'price', '1600000');
  await rest();
  const queued = xoaDong(a);
  server.free();
  const out = await queued;
  await rest();
  assert.deepEqual([server.legacy[0].current.unit_price_vnd, server.trip(12).unit_price_vnd, out.status, server.trip(13)?.carrier],
    ['2000', '1600000', 'dropped', 'của đồng nghiệp']);
},
['lượt ô không nhớ chuỗi của mình bắt đầu từ đâu', () => broken('api', '&& !(seen.version < behind.since)', '')]);

// ---- Câu "Chưa lưu …" của trang (HANG-DOI-GIU-SO-01 (1), (5)): việc của lõi vào cùng danh sách, nêu tên ô và số đã gõ. ----
const named = async (libs, server, session) => {
  for (const id of [11, 12, 13]) server.trip(id).container = `DEMU00000${id}`;
  return open(server, libs, session);
};
const STALE = 'Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.';

both('27. đụng số người khác: cả số bị từ chối và số gõ sau ở ô đó đều có tên; trả lời tại ô thì tên đó rời câu', async libs => {
  const server = fakeServer(), a = await named(libs, server), b = await open(server, libs, 'b');
  b.type('trip:11', 'price', '2000000');
  await rest();
  server.hold();
  a.type('trip:11', 'price', '1500000');
  await rest();
  a.type('trip:11', 'price', '1550000');
  server.free();
  await rest();
  const [first, second] = ['1.500.000', '1.550.000'].map(money => `Đơn giá chuyến DEMU0000011 (${money} đ)`);
  assert.equal(a.api.notSaved(), `Chưa lưu ${first}: ${STALE} Chưa lưu ${second}: nhập lại ô đó.`);
  assert.equal(a.notices.at(-1), a.api.notSaved(), 'một câu, không kèm câu thứ hai');
  const [x, y] = a.core.s.notices.filter(item => item.kind === 'xung-dot');
  a.core.on.dismiss(x.id);
  a.gui.day();
  assert.equal(a.api.notSaved(), `Chưa lưu ${second}: nhập lại ô đó.`);
  a.core.on.dismiss(y.id);
  a.gui.day();
  assert.deepEqual([a.api.notSaved(), a.notices.at(-1)], ['', '']);
},
['lệnh không được ghi nhận trước khi gửi', () => broken('gui', 'soat();   // ghi nhận lệnh mới', '// ghi nhận lệnh mới')],
['trả lời tại ô không gỡ tên', () => broken('gui', 'if (traLoi.length) api.loi.answered(traLoi);', '')]);

both('28. phí cột riêng bị từ chối: khoản cộng thêm cùng loại không gỡ tên, ghi lại đúng ô đó thì gỡ', async libs => {
  const server = fakeServer(), p = await named(libs, server);
  p.api.tenLoai = () => 'Neo';
  server.fail = ['Phụ phí không hợp lệ.'];
  p.type('trip:12', 'fee:1', '300000');
  await rest();
  assert.equal(p.api.notSaved(), 'Chưa lưu Neo của DEMU0000012 (300.000 đ): Phụ phí không hợp lệ.');
  p.add('trip:12', 1, '300000');
  await rest();
  assert.equal(p.api.notSaved(), 'Chưa lưu Neo của DEMU0000012 (300.000 đ): Phụ phí không hợp lệ.');
  p.type('trip:12', 'fee:1', '310000');
  await rest();
  assert.deepEqual([server.writes.map(write => write.cell), p.api.notSaved()], [['trip:12|fee:1', 'trip:12|fee:1'], '']);
});

both('28b. ô ngày bị từ chối rồi gõ lại lưu được: tên đó rời câu', async libs => {
  const server = fakeServer(), p = await named(libs, server);
  server.fail = ['Ngày thử.'];
  p.type('trip:11', 'date', '2027-01-09');
  await rest();
  assert.match(p.api.notSaved(), /^Chưa lưu ô ngày của chuyến DEMU0000011 \(09\/01\/2027\)/);
  p.type('trip:11', 'date', '2027-01-09');
  await rest();
  assert.deepEqual([server.trip(11).event_date, p.api.notSaved()], ['2027-01-09', '']);
},
['lệnh lưu được không gỡ tên cùng ô', () => broken('gui', 'if (muc.has(y.id)) api.loi.saved(muc.get(y.id));   // câu', '// câu')]);

both('29. hai khoản cộng thêm giống loại cùng bị từ chối: nêu cả hai, khoản sau không thế chỗ khoản trước', async libs => {
  const server = fakeServer(), p = await named(libs, server);
  server.fail = ['Số thử một.', 'Số thử hai.'];
  p.add('trip:11', 1, '100000');
  p.add('trip:11', 1, '100000');   // cùng dòng, cùng số: chỉ mã lệnh phân biệt được hai khoản
  await rest();
  assert.equal(p.api.notSaved(), 'Chưa lưu Loại #1 của DEMU0000011 (100.000 đ): Số thử một. Chưa lưu Loại #1 của DEMU0000011 (100.000 đ): Số thử hai.');
},
['hai khoản cộng thêm dùng chung một ô', () => broken('api', 'intent.fee_line_id, intent.lenh,', 'intent.fee_line_id,')]);

both('30. một lệnh chưa rõ kết quả: các số còn chờ sau nó được nêu tên theo thứ tự gõ, gửi xong thì hết', async libs => {
  const server = fakeServer(), p = await named(libs, server);
  server.lose = 'before';
  p.type('trip:11', 'price', '1500000');
  p.type('trip:12', 'price', '1600000');
  await rest();
  p.api.quick('tripInfo', { trip_id: 13, field: 'carrier', value: 'A' }, { label: 'ô hãng tàu' });
  p.type('trip:13', 'price', '1700000');
  await rest();
  assert.equal(p.api.waiting(), 'Đơn giá chuyến DEMU0000012 (1.600.000 đ), ô hãng tàu, Đơn giá chuyến DEMU0000013 (1.700.000 đ)');
  await p.api.retry();
  await rest();
  assert.deepEqual([p.api.waiting(), p.api.notSaved()], ['', '']);
},
['số chờ trong lõi không được nêu', () => broken('gui', 'api.loi.wait(', 'String(')]);

// ---- Cửa của các lệnh không phải một số gõ vào một ô (mục 11). Mỗi cửa trả [tên lệnh, thân] cho nơi gọi gửi; ở đây gửi bằng api.submit thật. ----
async function thanGui(command) {
  const server = fakeServer(), sent = [];
  const fetcher = async (url, options) => (options?.method === 'POST' ? (sent.push([url, JSON.parse(options.body)]), reply(200, { version: 2 })) : server.fetch(url, options));
  const api = REAL.api.create({ customerId: 7, fetcher, key: () => 'k1' });
  await api.read();
  await api.submit(...command);
  return sent[0];
}
const head = { customer_id: 7, expected_version: 1, idempotency_key: 'k1' };
const line = { id: 101, fee_type_id: 4 };

both('18. chu: chỉ nhận ô chữ, thân lệnh của chuyến và của dòng sổ gốc', async ({ gui }) => {
  for (const field of ['unit_price_vnd', 'event_date', 'domestic_vnd', 'other_fee_vnd', 'unit_price', 'UNIT_PRICE_VND', 'booking', '']) {
    assert.throws(() => gui.chu({ kind: 'trip', id: '11' }, field, '1'), /không phải ô chữ/, field);
  }
  for (const field of ['container', 'carrier', 'shipper', 'origin', 'destination']) assert.equal(gui.chu({ kind: 'trip', id: '11' }, field, 'x')[0], 'tripInfo');
  assert.deepEqual(await thanGui(gui.chu({ kind: 'trip', id: '11' }, 'carrier', 'Mới')), ['/api/v7/trips/info', { ...head, trip_id: 11, field: 'carrier', value: 'Mới' }]);
  assert.deepEqual(await thanGui(gui.chu({ kind: 'legacy', id: '5' }, 'shipper', '')), ['/api/v7/legacy/edit', { ...head, legacy_row_id: 5, field: 'shipper', value: '' }]);
},
['ô tiền lọt vào cửa chữ', () => broken('gui', "'origin', 'destination'];", "'origin', 'destination', 'unit_price_vnd'];")],
['ô ngày lọt vào cửa chữ', () => broken('gui', "'origin', 'destination'];", "'origin', 'destination', 'event_date'];")]);

both('19. doiLoai: chỉ khi loại đổi, thân lệnh mang loại mới, số và ghi chú', async ({ gui }) => {
  assert.throws(() => gui.doiLoai(line, '4', '1', ''), /loại không đổi/);
  assert.deepEqual(await thanGui(gui.doiLoai(line, 6, '70000', 'bốc')),
    ['/api/v7/trips/fees/replace', { ...head, fee_line_id: 101, fee_type_id: 6, amount_vnd: '70000', note: 'bốc' }]);
},
['cùng loại vẫn đi cửa đổi loại', () => broken('gui', 'Number(typeId) !== Number(line.fee_type_id)', 'true')]);

both('20. xoaNhieu: từ hai khoản, một lệnh mang mọi mã khoản', async ({ gui }) => {
  assert.throws(() => gui.xoaNhieu([line]), /từ hai khoản/);
  assert.deepEqual(await thanGui(gui.xoaNhieu([line, { id: '102' }])), ['/api/v7/trips/fees/void-many', { ...head, fee_line_ids: [101, 102] }]);
  const many = Array.from({ length: 501 }, (_, n) => ({ id: 1000 + n }));
  assert.deepEqual([gui.xoaNhieu(many)[1].fee_line_ids.length, gui.xoaNhieu(many, 500)[1].fee_line_ids], [500, [1500]]);
},
['một khoản vẫn đi cửa xóa nhiều', () => broken('gui', 'lines.length > 1', 'true')]);

both('21. themNhieu: từ hai dòng, một khoản cho mọi dòng trong một lệnh; không ghi chú thì không gửi trường đó', async ({ gui }) => {
  const targets = [{ trip_id: 11 }, { legacy_row_id: 5 }];
  assert.throws(() => gui.themNhieu(targets.slice(1), 4, '1', ''), /từ hai dòng/);
  assert.deepEqual(await thanGui(gui.themNhieu(targets, 4, '30000', 'neo')), ['/api/v7/trips/fees/add', { ...head, targets, fee_type_id: 4, amount_vnd: '30000', note: 'neo' }]);
  assert.deepEqual(await thanGui(gui.themNhieu(targets, 4, '30000', '')), ['/api/v7/trips/fees/add', { ...head, targets, fee_type_id: 4, amount_vnd: '30000' }]);
},
['một dòng vẫn đi cửa thêm nhiều', () => broken('gui', 'targets.length > 1', 'true')]);

both('22. hai khoản gõ liền cùng đụng số người khác: "Ghi số của tôi" nhận từ khoản gõ sau cùng, mỗi lần số đã thấy là số đang có', async libs => {
  const server = fakeServer(), a = await open(server, libs), b = await open(server, libs, 'b'), door = a.api.nhapLoi;
  const chup = door.chup('trip:11');   // gõ chữ số đầu: chưa có khoản nào
  await b.api.read(); b.draws(true);
  b.add('trip:11', 4, '5000');
  await rest();
  const first = door.them('trip:11', 4, '70000', { chup }), second = door.them('trip:11', 4, '30000', { chup });
  await rest();
  assert.deepEqual([first, second, 'lạ'].map(id => door.xungDot(id)), [{ doc: true, dang: '5000', ghi: false }, { doc: true, dang: '5000', ghi: true }, null]);
  assert.equal(door.ghi(first), null);
  door.ghi(second);
  await rest();
  assert.deepEqual(door.xungDot(first), { doc: true, dang: '35000', ghi: true });
  door.ghi(first);
  await rest();
  assert.deepEqual([server.trip(11).fee_lines.map(line => line.amount_vnd), a.sent().map(post => post.body.saw.vnd), a.conflicts()],
    [['5000', '30000', '70000'], [undefined, '5000', '35000'], []]);
},
['khoản gõ trước cũng được báo là ghi được', () => broken('gui', "const ghi = core.s.notices.findLast(y => 'doc' in y && cung(y)) === x && !core.s.outbox.some(cung);", 'const ghi = true;')]);

both('23. gõ số khoản mới, xóa khoản cùng loại của chính mình rồi mới Enter: khoản mới được ghi; đồng nghiệp vừa thêm cùng loại thì vẫn không ghi', async libs => {
  for (const [cho, dongNghiep] of [[true, false], [false, false], [true, true]]) {
    const server = fakeServer();
    server.line(server.trip(11), 4, '70000', 'cũ');
    const a = await open(server, libs, 'a', () => null), b = await open(server, libs, 'b'), door = a.api.nhapLoi;
    const chup = door.chup('trip:11');   // gõ chữ số đầu: đang thấy 70.000
    if (dongNghiep) { await b.api.read(); b.draws(true); b.add('trip:11', 4, '5000'); await rest(); }
    door.xoaKhoan('trip:11', server.trip(11).fee_lines[0].id);
    if (cho) await rest();   // false: Enter khi lệnh xóa còn đang đi
    const id = door.them('trip:11', 4, '30000', { chup });
    await rest();
    await rest();
    assert.deepEqual([a.sent().at(-1).body.saw.state, door.ketQua(id).ket, server.trip(11).fee_lines.map(line => line.amount_vnd)],
      ['missing', dongNghiep ? 'conflict' : 'saved', dongNghiep ? (cho ? ['5000'] : ['70000', '5000']) : ['30000']], `${cho} ${dongNghiep}`);
  }
},
['khoản mình vừa xóa vẫn nằm trong số đã thấy', () => broken('gui', '!sau.has(String(line.id))', 'true')]);

both('24. lệnh xóa bị từ chối thì khoản còn trên màn: số gõ sau đó vẫn đối chiếu cả khoản ấy và được ghi', async libs => {
  const server = fakeServer();
  server.line(server.trip(11), 4, '70000', 'cũ');
  const a = await open(server, libs, 'a', () => null), door = a.api.nhapLoi;
  server.fail = ['Không xóa được lúc này.'];
  door.xoaKhoan('trip:11', server.trip(11).fee_lines[0].id);
  await rest();
  const id = door.them('trip:11', 4, '30000', { chup: door.chup('trip:11') });
  await rest();
  assert.deepEqual([a.sent().at(-1).body.saw.vnd, door.ketQua(id).ket, server.trip(11).fee_lines.map(line => line.amount_vnd)], ['70000', 'saved', ['70000', '30000']]);
},
['lệnh xóa từ trước lúc chụp vẫn bị trừ', () => broken('gui', 'tuXoa.slice(chup?.moc)', 'tuXoa')]);

test('thao tác, ô hay loại dòng lạ: ném lỗi, không đoán đường đi', () => {
  const intent = (col, op, kind = 'trip') => ({ id: 'a:1', op, value: '1', saw: {}, cell: { row: { kind, id: 1 }, col } });
  for (const bad of [intent('price', 'void'), intent('fee:4', 'add'), intent('fee:x', 'set'), intent('other', 'set'), intent('container', 'set'), intent('price', 'set', 'receipt')]) {
    assert.throws(() => REAL.gui.lenh(bad), /lạ/, `${bad.cell.col} ${bad.op}`);
  }
});

test('thân lệnh: nội địa trống đi với null; ghi chú của khoản đi theo lệnh thêm và lệnh sửa khoản', () => {
  const y = (col, op, extra = {}) => ({ id: 'a:1', op, value: '7', saw: { state: 'missing' }, cell: { row: { kind: 'trip', id: 1 }, col }, ...extra });
  assert.equal(REAL.gui.lenh(y('fee:domestic', 'set')).body.saw.state, 'null');
  assert.deepEqual([REAL.gui.lenh(y('other', 'add', { type: 4, note: 'bốc thêm' })).body.note, 'note' in REAL.gui.lenh(y('other', 'add', { type: 4 })).body], ['bốc thêm', false]);
  const line = { id: 9, fee_type_id: 4, note: 'cũ' };
  assert.deepEqual([REAL.gui.lenh(y('line:9', 'set'), line).body.note, REAL.gui.lenh(y('line:9', 'set', { note: '' }), line).body.note], ['cũ', '']);
});
