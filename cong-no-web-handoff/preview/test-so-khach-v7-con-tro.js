// Luật con trỏ khi gõ giá (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md): từng câu của mục "Con trỏ sau khi trả lời",
// rồi một người gõ ngẫu nhiên trên hai bảng song song.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const conTro = require('./so-khach-v7-con-tro.js');

const M = '2026-12';
const at = (row, col = 'price', month = M) => ({ month, row, col }), STOP = at(null);
const row = (name, more = {}) => ({ row: name, shown: true, empty: true, waiting: false, work: false, ...more });
const priced = (name, more) => row(name, { empty: false, ...more }), waits = (name, more) => row(name, { waiting: true, ...more });

test('bảng đủ: Enter xuống hàng kế, có giá hay chưa cũng vậy; hết chuyến thì tới ô dừng và đứng đó', () => {
  const rows = [row('a'), priced('b'), waits('c'), row('d')];
  assert.deepEqual(conTro.below(rows, at('a')), at('b'));
  assert.deepEqual(conTro.below(rows, at('b')), at('c'));
  assert.deepEqual(conTro.below(rows, at('d')), STOP);
  assert.deepEqual(conTro.below(rows, STOP), STOP);
  assert.equal(conTro.step(rows, at('d'), 'down'), null, '↓ ở chuyến cuối đứng yên');
  assert.equal(conTro.step(rows, STOP, 'up'), 'd', '↑ ở ô dừng về chuyến cuối');
  assert.equal(conTro.step(rows, at('a'), 'up'), null);
  // Hàng đang ẩn thì phím nào cũng bỏ qua; hàng vừa bị xóa thì không đoán chỗ.
  const some = [row('a'), row('b', { shown: false }), row('c')];
  assert.equal(conTro.step(some, at('a'), 'down'), 'c');
  assert.equal(conTro.step(some, at('c'), 'up'), 'a');
  assert.equal(conTro.step(some, at('x'), 'down'), null);
});

test('lọc Cần xử lý: Enter tới chuyến chưa có giá ở dưới, bỏ qua giá chờ, không vòng lên đầu', () => {
  const rows = [row('a'), row('b'), waits('c'), priced('d', { work: true }), row('e')];
  assert.deepEqual(conTro.below(rows, at('b'), true), at('e'));
  assert.deepEqual(conTro.below(rows, at('e'), true), STOP, 'a còn thiếu giá ở trên mà vẫn tới ô dừng');
  assert.equal(conTro.step(rows, at('b'), 'down', true), 'd', '↓ tới hàng đang thấy, trừ hàng chỉ còn hiện vì giá chờ');
  assert.equal(conTro.step(rows, at('d'), 'up', true), 'c', '↑ dừng ở giá chờ');
  assert.equal(conTro.step([row('a'), waits('b', { work: true }), row('c')], at('a'), 'down', true), 'b', 'còn việc khác thì hàng vẫn ở đường đi');
  assert.deepEqual(conTro.below([row('a'), waits('b', { work: true }), row('c')], at('a'), true), at('c'));
});

test('cột phụ phí: Enter xuống hàng kế cùng cột; qua hàng cuối thì không ở ô nào, không có ô dừng', () => {
  const rows = [row('a'), waits('b'), priced('c', { work: true })];
  assert.deepEqual(conTro.below(rows, at('a', 'fee-3')), at('b', 'fee-3'));
  assert.deepEqual(conTro.below(rows, at('a', 'fee-3'), true), at('c', 'fee-3'), 'đang lọc thì bỏ qua hàng chỉ còn giá chờ');
  assert.deepEqual(conTro.below(rows, at('c', 'fee-3')), at(null, 'fee-3'));
  assert.equal(conTro.same(at(null, 'fee-3'), STOP), false);
});

const from = (place, more = {}) => ({ ...conTro.start(), at: place, ...more });
const WAITS = { waiting: true };

test('đi xuôi tới giá chờ, hay tới từ ngoài bảng: không có chỗ về, trả lời xong thì xuống hàng dưới', () => {
  for (const state of [conTro.arrive(from(at('a')), at('b'), 'on', WAITS), conTro.arrive(conTro.start(), at('b'), 'back', WAITS)]) {
    assert.equal(state.back, null);
    assert.deepEqual(conTro.answered(state, at('c')), at('c'));
  }
});

test('quay lại: về đúng ô vừa rời, kể cả ô phụ phí, ô đã có số, ô dừng', () => {
  for (const left of [at('d', 'fee-3'), at('d'), STOP]) {
    const state = conTro.arrive(from(left), at('b'), 'back', WAITS);
    assert.deepEqual(conTro.answered(state, at('c')), left);
    // Ô đã rời không còn thì đi như đang đi xuôi.
    assert.deepEqual(conTro.answered(state, at('c'), () => false), at('c'));
  }
});

test('ô vừa rời còn số gõ dở: chỗ về là ô mà Enter sẽ đưa tới', () => {
  const state = conTro.arrive(from(at('d')), at('b'), 'back', { waiting: true, left: at('e') });
  assert.deepEqual(state.back, at('e'));
  // Phụ phí của hàng cuối: Enter ở đó không vào ô nào nữa, nên trả lời xong cũng vậy, số gõ sau không đè giá của chuyến nào.
  const last = at(null, 'fee-3');
  assert.deepEqual(conTro.answered(conTro.arrive(from(at('d', 'fee-3')), at('b'), 'back', { waiting: true, left: last }), at('c')), last);
});

test('↑ nhiều lần, ghé nhiều giá chờ: chỗ về vẫn là ô đầu tiên đã rời', () => {
  let state = conTro.arrive(from(STOP), at('d'), 'up');
  assert.equal(state.back, null, 'ô thường thì chưa có gì để trả lời');
  state = conTro.arrive(state, at('c'), 'up', WAITS);
  assert.deepEqual(state.back, STOP);
  state = conTro.arrive(state, at('b'), 'up');
  state = conTro.arrive(state, at('a'), 'up', WAITS);
  assert.deepEqual(state.back, STOP, 'đi qua ô thường ở giữa');
  assert.deepEqual(conTro.arrive(state, at('c'), 'back', WAITS).back, STOP, 'bấm sang giá chờ khác');
});

test('bấm sang ô thường hay đi xuống: quên chỗ về', () => {
  const state = conTro.arrive(from(STOP), at('b'), 'back', WAITS);
  assert.equal(conTro.arrive(state, at('c'), 'back').back, null);
  assert.equal(conTro.arrive(state, at('c'), 'on', WAITS).back, null);
  const walked = conTro.arrive(conTro.arrive(from(STOP), at('d'), 'up'), at('c'), 'back');
  assert.equal(walked.walk, null, 'bấm chuột giữa chừng thì lượt ↑ sau tính lại từ ô vừa bấm');
});

test('chỗ về nhớ cả tháng; hàng có con trỏ hay là chỗ về thì chưa được ẩn', () => {
  const november = at('d', 'price', '2026-11'), state = conTro.arrive(from(november), at('b'), 'back', WAITS);
  assert.deepEqual(conTro.answered(state, at('c')), november);
  assert.equal(conTro.same(at('d'), november), false);
  assert.equal(conTro.same(at('d'), at('d')), true);
  assert.equal(conTro.same(at('d'), at('d', 'fee-3')), false);
  assert.equal(conTro.same(null, null), true);
  assert.equal(conTro.same(null, STOP), false);
  assert.equal(conTro.holds(state, M, 'b'), true);
  assert.equal(conTro.holds(state, '2026-11', 'd'), true);
  assert.equal(conTro.holds(state, M, 'd'), false);
  assert.equal(conTro.holds(conTro.arrive(from(at('d')), at('c'), 'up'), M, 'd'), true, 'đang đi lên');
});

/* Hai bảng song song. Bảng ĐỐI CHỨNG: giá nào cũng được nhận, người gõ không bao giờ quay lại. Bảng THẬT: giá dưới 20 là lạ nên đứng chờ,
   người gõ quay lại trả lời lúc bất kỳ. Luật đúng khi mỗi lần gõ tiếp, con trỏ hai bảng ở cùng một ô; mỗi chuyến mang đúng giá và đúng giá chờ
   mà người gõ muốn; số nào sổ không nhận được thì có nêu ra. Bảng chỉ giữ số và ô đang sửa: con trỏ đi đâu là do file luật. */
const COLS = ['price', 'fee-1', 'fee-2'];
class Table {
  constructor(rule, rows, todo, isOdd) {
    Object.assign(this, { rule, todo, isOdd, state: rule.start(), edit: null, unsaved: [], rows: rows.map(item => ({ ...item, wait: null, fees: {} })) });
  }
  get at() { return this.state.at; }
  item(place) { return this.rows.find(item => item.name === place?.row); }
  waiting(place) { return place?.col === 'price' && place.row !== null && this.item(place).wait !== null; }
  hidden(item) { return this.todo && item.price !== null && item.wait === null && !item.work && !this.rule.holds(this.state, M, item.name); }
  list() { return this.rows.map(item => ({ row: item.name, shown: !this.hidden(item), empty: item.price === null, waiting: item.wait !== null, work: item.work })); }
  below(place) { return this.rule.below(this.list(), place, this.todo); }
  arrive(to, how, left) { this.state = this.rule.arrive(this.state, to, how, { waiting: this.waiting(to), left }); this.edit = null; }
  leave() { this.state = this.rule.start(); this.edit = null; }
  type(value) { this.edit = { value }; }
  // Rời hay Enter một ô đang sửa: ghi số vừa gõ, như trang. Xóa trắng (null) thì bỏ số chờ.
  commit() {
    const place = this.at, edit = this.edit, item = this.item(place);
    this.edit = null;
    if (!edit || edit.untouched) return;
    if (!item || (place.col === 'price' ? item.readOnly : item.old && item.price === null)) this.unsaved.push(edit.value);
    else if (place.col !== 'price') item.fees[place.col] = edit.value;
    else if (edit.value !== null && this.isOdd(edit.value)) item.wait = edit.value;
    else { item.wait = null; item.price = edit.value ?? item.price; }
  }
  answered() { this.arrive(this.rule.answered(this.state, this.below(this.at), place => place.row === null || !this.hidden(this.item(place))), 'on'); }
  enter() {
    if (!this.edit && this.at.row !== null) { this.edit = { untouched: true }; return; }
    this.commit();
    this.answered();
  }
  accept() { const item = this.item(this.at); item.price = item.wait; item.wait = null; this.answered(); }
  escape() { if (this.edit) this.edit = null; else if (this.state.back) this.arrive(this.state.back, 'on'); }
  tab() { const next = at(this.at.row, COLS[COLS.indexOf(this.at.col) + 1]); this.commit(); this.arrive(next, 'on'); }
  arrow(way) { const name = this.rule.step(this.list(), this.at, way, this.todo); if (name !== null) this.arrive(at(name, this.at.col), way === 'up' ? 'up' : 'on'); }
  click(to) {
    const place = this.at, half = this.edit && !this.edit.untouched;
    if (place) this.commit();
    if (!conTro.same(place, to)) this.arrive(to, 'back', half ? this.below(place) : undefined);
  }
}

const isOdd = value => value < 20, rightPrice = name => 70 + Number(name);
/** Một buổi gõ; trả câu nói chỗ hỏng, không hỏng thì null. */
function session(number, rule) {
  let seed = number * 7919 + 13;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = list => list[Math.floor(random() * list.length)], chance = share => random() < share;
  for (let i = 0; i < 4; i++) random();
  const todo = chance(.45), book = ['1', '2', '3', '4', '5', '6', '7'].map(name => {
    const readOnly = chance(.04);
    return { name, price: !readOnly && chance(todo ? .1 : .25) ? 100 + Number(name) : null, readOnly, old: chance(.1), work: chance(.15) };
  });
  const real = new Table(rule, book, todo, isOdd), shadow = new Table(conTro, book, todo, () => false), said = [];
  const both = act => { act(real); act(shadow); };
  // Người gõ muốn gì ở từng chuyến: giá trong sổ, giá đang chờ.
  const meant = new Map(book.map(item => [item.name, { price: item.price, wait: null }]));
  const mean = (name, value) => { const own = meant.get(name); own.wait = value !== null && isOdd(value) ? value : null; if (value !== null && !isOdd(value)) own.price = value; };
  const waits = () => real.rows.filter(item => item.wait !== null).map(item => item.name);
  const where = place => (!place ? 'ngoài bảng' : `${place.row === null ? 'qua hàng cuối' : `chuyến ${place.row}`} ${place.col}`);

  // Quay lại một hay hai giá chờ, chỉ ở bảng thật. half: đang gõ dở một số thì bấm sang; bảng đối chứng coi như vừa Enter.
  function visit(half) {
    if (half) shadow.enter();
    for (let left = chance(.35) ? 2 : 1; left > 0; left--) {
      const list = waits().filter(name => !conTro.same(real.at, at(name)));
      if (!list.length) break;
      const name = pick(list), climb = real.at?.col === 'price' && !real.edit && (real.at.row === null || Number(name) < Number(real.at.row));
      if (climb && chance(.4)) {
        said.push(`↑→${name}`);
        for (let i = 0; i < 9 && real.at.row !== name; i++) real.arrow('up');
        if (real.at.row !== name) return '↑ không tới được giá chờ';
      } else { real.click(at(name)); said.push(`bấm→${name}`); }
      if (left > 1 && chance(.6)) { if (chance(.5)) { said.push('gõ dở'); real.type(rightPrice(name)); mean(name, rightPrice(name)); } continue; }
      const act = pick(['Vẫn ghi', 'gõ lại', 'gõ lại vẫn lạ', 'mở rồi đóng', 'xóa trắng', 'Esc']);
      said.push(`[${act}]`);
      if (act === 'Vẫn ghi') { Object.assign(meant.get(name), { price: real.item(real.at).wait, wait: null }); real.accept(); }
      else if (act === 'Esc') real.escape();
      else {
        const value = { 'gõ lại': rightPrice(name), 'gõ lại vẫn lạ': 3, 'xóa trắng': null }[act];
        real.enter();
        if (value !== undefined) { real.type(value); mean(name, value); }
        if (value === null) shadow.item(at(name)).price = real.item(at(name)).price;
        real.enter();
      }
      left = 0;
    }
    if (real.edit) real.enter(); else if (real.waiting(real.at)) real.escape();
    // Tới từ ngoài bảng thì không có chỗ về: hai bảng cùng gõ tiếp từ ô con trỏ đang đứng.
    if (!shadow.at && real.at) { if (real.waiting(real.at)) real.leave(); else shadow.arrive(real.at, 'back'); }
    return null;
  }
  // Bấm sang ô giá của một chuyến khác để gõ tiếp từ đó, không phải để trả lời giá chờ.
  function jump() {
    const seen = table => table.list().filter(item => item.shown).map(item => item.row), list = seen(shadow).filter(name => seen(real).includes(name) && !waits().includes(name));
    if (!list.length) return false;
    const name = pick(list);
    both(table => table.click(at(name)));
    said.push(`bấm ${name}`);
    return true;
  }
  function play() {
    if (!jump()) return null;
    for (let turn = 0; turn < 14; turn++) {
      const place = shadow.at, name = place?.row, priceCell = place?.col === 'price';
      if (!conTro.same(real.at, place)) return `lệch ô: đáng lẽ ở ${where(place)}, con trỏ ở ${where(real.at)}`;
      let wrong = null;
      if (!name && !priceCell) { if (chance(.5)) wrong = visit(false); if (!wrong && !jump()) return null; }
      else if (name && priceCell && chance(.12)) { both(table => table.arrow('down')); said.push('↓'); }
      else if (chance(.05)) { both(table => { table.commit(); table.leave(); }); said.push('ra ngoài'); }
      else {
        const value = !name || !priceCell ? 900 + turn : chance(.35) ? 7 : rightPrice(name);
        both(table => table.type(value));
        said.push(`${name ?? 'ô dừng'}${priceCell ? '' : ' phí'}:${value}`);
        if (name && priceCell && !real.item(place).readOnly) mean(name, value);
        if (name && chance(.1) && waits().some(other => other !== name)) { said.push('…'); wrong = visit(true); }
        else if (name && place.col !== COLS[2] && chance(.3)) { both(table => table.tab()); said.push('⇥'); }
        else { both(table => table.enter()); said.push('⏎'); }
        if (value >= 900 && !real.unsaved.includes(value) && real.item(place)?.fees[place.col] !== value) return `số ${value} không vào sổ mà cũng không được nêu ra`;
        if (!wrong && chance(.3)) wrong = visit(false);
        if (!wrong && conTro.same(real.at, shadow.at) && real.at?.col !== 'price' && chance(.4)) jump();
      }
      if (wrong) return wrong;
    }
    if (real.edit) both(table => table.enter());
    const lost = real.rows.find(item => item.price !== meant.get(item.name).price || item.wait !== meant.get(item.name).wait);
    return lost ? `chuyến ${lost.name} mang giá ${lost.price}, chờ ${lost.wait}; người gõ muốn ${JSON.stringify(meant.get(lost.name))}` : null;
  }
  const why = play();
  return why && `${why} | ${todo ? 'đang lọc' : 'bảng đủ'} | ${said.join(' ')}`;
}
const firstWrong = (rule, sessions) => { for (let i = 1; i <= sessions; i++) { const why = session(i, rule); if (why) return `buổi ${i}: ${why}`; } return null; };

test('hai bảng song song, 20.000 buổi gõ ngẫu nhiên: con trỏ luôn ở ô mà nó sẽ đứng nếu không ai quay lại', () => {
  assert.equal(firstWrong(conTro, 20000), null);
});

test('bỏ một luật bất kỳ thì hai bảng lệch nhau: phép thử trên bắt được', () => {
  const broken = {
    'hàng là chỗ về bị ẩn lúc lọc': { holds: (state, ...rest) => conTro.holds({ ...state, back: null, walk: null }, ...rest) },
    'lúc lọc, giá chờ vẫn nằm trên đường đi xuống': { below: (rows, ...rest) => conTro.below(rows.map(item => ({ ...item, waiting: false })), ...rest) },
    'số gõ dở: về ô vừa rời thay vì ô kế': { arrive: (state, to, how, more) => conTro.arrive(state, to, how, { ...more, left: undefined }) },
    '↑ chỉ nhớ một bước': { arrive: (state, ...rest) => conTro.arrive({ ...state, walk: null }, ...rest) },
    'ghé giá chờ thứ hai thì quên ô đầu': { arrive: (state, ...rest) => conTro.arrive({ ...state, back: null }, ...rest) },
    'đi xuôi cũng coi là quay lại': { arrive: (state, to, how, more) => conTro.arrive(state, to, how === 'on' ? 'back' : how, more) },
    'trả lời xong luôn xuống hàng dưới': { answered: (state, next) => next },
    'hết chuyến thì đứng lại ở chuyến cuối': { below: (rows, place, todo) => { const next = conTro.below(rows, place, todo); return next.row === null ? place : next; } },
  };
  for (const [name, change] of Object.entries(broken)) assert.notEqual(firstWrong({ ...conTro, ...change }, 20000), null, name);
});
