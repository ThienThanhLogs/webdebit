// Luật con trỏ khi gõ giá (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md): từng câu của mục "Con trỏ sau khi trả lời",
// rồi một người gõ ngẫu nhiên theo giấy, không nhìn màn.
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

/* Đi một chuỗi bước trên bảng a … h: 'c' là bấm vào ô giá c, 'c:fee-1' ô phí; '⏎' là gõ một số rồi Enter; '⇥' gõ rồi Tab sang ô phí; '↓' '↑' một
   hàng; '…' gõ dở (rời ô ở bước sau); 'ra' bấm ra ngoài; 'Enter' là không gõ gì. filled, waiting: ô nào đã có số, đang chờ lúc đầu. */
const NAMES = [...'abcdefgh'];
function walk(steps, { filled = '', waiting = '', state = conTro.start() } = {}) {
  const kinds = new Map([...filled.split(' ').map(name => [name, 'filled']), ...waiting.split(' ').map(name => [name, 'waiting'])]);
  const id = place => (place.col === 'price' ? place.row : `${place.row}:${place.col}`), kindOf = place => (place.row === null ? 'blank' : kinds.get(id(place)) ?? 'blank');
  const beside = (place, delta) => ({ ...place, row: NAMES[NAMES.indexOf(place.row) + delta] ?? null });
  let half = null;
  const go = (to, how, typed) => {
    if (half) { state = conTro.arrive(state, beside(half, 1), 'on', kindOf, true); half = null; }
    state = to ? conTro.arrive(state, to, how, kindOf, typed) : conTro.leave(state);
  };
  for (const step of steps.split(' ')) {
    const here = state.at;
    if ('⏎⇥…'.includes(step) && here.row !== null) kinds.set(id(here), 'filled');
    if (step === '⏎') go(beside(here, 1), 'on', true);
    else if (step === '⇥') go({ ...here, col: 'fee-1' }, 'on', true);
    else if (step === 'Enter') go(beside(here, 1), 'on');
    else if (step === '…') half = here;
    else if (step === '↓') go(beside(here, 1), 'down');
    else if (step === '↑') go(beside(here, -1), 'up');
    else if (step === 'ra') go(null);
    else { const [name, col] = step.split(':'); go(name === 'dừng' ? STOP : at(name, col), 'back'); }
  }
  const back = (typed, next = beside(state.at, 1)) => { const to = conTro.answered(state, next, kindOf, typed); return to.row === null ? `dừng${to.col === 'price' ? '' : ` ${to.col}`}` : id(to); };
  return { state, kindOf, agreed: back(false), retyped: back(true) };
}
const answers = (steps, more) => { const { agreed, retyped } = walk(steps, more); return agreed === retyped ? agreed : [agreed, retyped]; };

test('quay lại một giá chờ rồi trả lời: về chỗ đang gõ dở, ô mà Enter, Tab hay ↓ vừa đưa tới', () => {
  const b = { waiting: 'b' };
  assert.equal(answers('c ⏎ ⏎ b', b), 'e', 'bấm vào ô chờ hay bấm nút đếm');
  assert.equal(answers('c ⏎ ⏎ ↑ ↑ ↑', b), 'e', '↑ lên tới ô chờ');
  assert.equal(answers('c ⏎ ⏎ ↑ ↑ ↑ ↑ ↓', b), 'e', '↑ quá rồi ↓ lại');
  assert.equal(answers('c ⏎ ↓ b', b), 'e', '↓ là bỏ sót chuyến đó');
  assert.equal(answers('c ⇥ b', b), 'c:fee-1', 'Tab sang ô phí thì về ô phí');
  assert.equal(answers('h ⏎ b', b), 'dừng', 'hết chuyến: số gõ tiếp nêu ở dòng tổng');
  assert.equal(answers('h:fee-1 ⏎ b', { ...b, filled: 'a c d e f g h' }), 'dừng fee-1', 'qua hàng cuối của cột phí thì không ô nào');
});

test('rời ô còn số gõ dở: chỗ đang gõ dở là ô mà Enter sẽ đưa tới; gõ dở ngay ở ô chờ khác cũng vậy', () => {
  assert.equal(answers('c ⏎ … b', { waiting: 'b' }), 'e');
  assert.equal(answers('c ⏎ … ra b', { waiting: 'b' }), 'e', 'bấm ra ngoài trước cũng vậy, không thì số sau đè lên số vừa gõ');
  assert.equal(answers('c ⏎ a … b', { waiting: 'a b' }), 'd');
});

test('ghé nhiều giá chờ, bấm lại đúng ô chờ đang đứng, ra ngoài bảng: vẫn về chỗ đang gõ dở', () => {
  assert.equal(answers('d ⏎ a b a', { waiting: 'a b' }), 'e');
  assert.equal(answers('d ⏎ ra b', { waiting: 'a b' }), 'e');
  // Chỗ đang gõ dở là chính ô chờ đó thì trả lời xong đi tiếp, như Enter: từng đứng lại, mọi giá gõ sau đè lên đúng một chuyến.
  assert.equal(answers('a ⏎ a … b', { waiting: 'b' }), 'c');
  assert.equal(answers('a ⏎ c b', { waiting: 'b c' }), 'c');
});

test('xem hay sửa một ô đã có số thì chỗ đang gõ dở ở yên; gõ hai số liền nhau bằng Enter là gõ lại cả cột, chỗ đó dời theo', () => {
  const some = { filled: 'a c d e', waiting: 'b' };
  assert.equal(answers('f ⏎ a b', some), 'g', 'xem');
  assert.equal(answers('f ⏎ d ⏎ b', some), 'g', 'sửa rồi Enter');
  assert.equal(answers('f ⏎ d … b', some), 'g', 'sửa rồi bấm đi');
  assert.equal(answers('f ⏎ c ⏎ ⏎ b', some), 'e');
  assert.equal(answers('f ⏎ c ⏎ … b', some), 'e');
});

test('bấm vào một ô còn trống thì gõ từ đó; lấp xong đoạn bỏ sót (ô dưới đã có số) thì trở lại chỗ bỏ dở gần nhất', () => {
  const some = { filled: 'a d e', waiting: 'b' };
  assert.equal(answers('f ⏎ c b', some), 'c');
  assert.equal(answers('f ⏎ c ⏎ b', some), 'g');
  assert.equal(answers('f ⏎ c … b', some), 'g');
  assert.equal(answers('f ⏎ h c ⏎ b', some), 'g', 'ô trống chỉ bấm vào mà chưa gõ gì thì không tính là chỗ bỏ dở');
  // Bỏ sót c d bằng cách bấm thẳng xuống e; lấp xong c d thì số kế tiếp là của g.
  for (const way of ['c', '↑ ↑ ↑ ↑']) assert.equal(answers(`c e ⏎ ⏎ ${way} ⏎ ⏎ b`, { filled: 'a', waiting: 'b' }), 'g', way);
  assert.equal(answers('c ⏎ ⏎ g ⏎ e ⏎ b', { filled: 'a f', waiting: 'b' }), 'h', 'mới nhất trước');
  assert.equal(answers('f ⏎ c ⇥ b', { ...some, filled: 'a d e c:fee-1' }), 'c:fee-1', 'Tab sang ô phí không phải là lấp xong');
  // Tới ô dừng mà chưa gõ gì cũng nhớ: lấp xong c thì về đó, số gõ tiếp được nêu ra chứ không đè giá của d.
  assert.equal(answers('h Enter c ⏎ b', { filled: 'a d', waiting: 'b' }), 'dừng');
});

test('đang gõ dở cột giá: một ô phí không giành chỗ, hai số liền nhau thì có; hết cột giá rồi thì ô phí nào cũng có', () => {
  const b = { waiting: 'b' };
  assert.equal(answers('c ⏎ e:fee-1 b', b), 'd', 'bấm vào');
  assert.equal(answers('c ⏎ e:fee-1 ⏎ b', b), 'd', 'thêm một phí lẻ');
  assert.equal(answers('c ⏎ e:fee-1 ⏎ ⏎ b', b), 'g:fee-1');
  assert.equal(answers('h ⏎ e:fee-1 b', b), 'e:fee-1');
  // Đang gõ cột phí mà lấp một giá thì về cột phí; gõ hai giá liền là đang gõ cột giá: giá rơi vào ô phí thì ghi luôn, không ai hỏi.
  const all = { filled: 'a e f g h', waiting: 'b' };
  assert.equal(answers('dừng a:fee-1 ⏎ ⏎ d ⏎ b', all), 'c:fee-1');
  assert.equal(answers('a:fee-1 ⏎ ⏎ c ⏎ ⏎ b', all), 'e');
  assert.equal(answers('dừng a:fee-1 ⏎ ⏎ c ⏎ ⏎ b', all), 'dừng', 'cột giá đã gõ tới ô dừng rồi thì về đó, không đè giá của e');
});

test('đi xuôi tới giá chờ: trả lời xong xuống hàng dưới; hàng dưới đã có số mà chỗ đang gõ dở ở nơi khác thì về đó', () => {
  assert.equal(answers('a ⏎', { waiting: 'b' }), 'c');
  assert.equal(answers('a ⏎', { waiting: 'b', filled: 'c' }), 'c', 'chỗ đang gõ dở chính là ô chờ');
  assert.equal(answers('f ⏎ a ⏎', { waiting: 'b', filled: 'd e' }), 'c', 'hàng dưới còn trống');
  // Gõ lại ngay sau một số khác thì là đang gõ lại cả cột: cứ xuống.
  assert.deepEqual(answers('f ⏎ a ⏎', { waiting: 'b', filled: 'c d e' }), ['g', 'c']);
  assert.equal(answers('f ⏎ a Enter', { waiting: 'b', filled: 'a c d e' }), 'g', 'Enter không gõ gì');
  assert.equal(walk('f ⏎ a ⏎', { waiting: 'b', filled: 'c d e' }).state.back, null, 'Esc thì đứng lại ở ô chờ');
});

test('chưa gõ gì, hay vừa dán cả cột: không biết số kế tiếp là của ai thì xuống hàng dưới', () => {
  assert.equal(answers('b', { waiting: 'b' }), 'c');
  assert.equal(answers('d b', { waiting: 'b', filled: 'd' }), 'c', 'ô đầu tiên bấm vào đã có số');
  const { state } = walk('d ⏎ g ⏎', {});
  assert.equal(answers('b', { waiting: 'b', state: conTro.forget(state) }), 'c');
  assert.deepEqual([conTro.forget(state).rest, state.rest], [[], [at('e')]]);
});

test('chỗ đang gõ dở nhớ cả tháng: nút đếm sang tháng khác thì về được; tự đổi tháng rồi mới vào ô thì quên', () => {
  const kindOf = place => (place.month === M ? 'waiting' : 'blank'), typed = conTro.arrive(conTro.arrive(conTro.start(), at('c', 'price', '2026-11'), 'back', kindOf), at('d', 'price', '2026-11'), 'on', kindOf, true);
  assert.deepEqual(conTro.answered(conTro.arrive(typed, at('b'), 'back', kindOf), at('c'), kindOf), at('d', 'price', '2026-11'));
  assert.deepEqual(conTro.answered(conTro.arrive(conTro.leave(typed), at('b'), 'back', kindOf), at('c'), kindOf), at('c'));
  assert.equal(conTro.same(at('d'), at('d', 'price', '2026-11')), false);
  assert.equal(conTro.same(at('d'), at('d')), true);
  assert.equal(conTro.same(at('d'), at('d', 'fee-3')), false);
  assert.equal(conTro.same(null, null), true);
  assert.equal(conTro.same(null, STOP), false);
});

test('gõ theo đà một số ở hàng mà giấy có thể không có thì dừng; hàng người gõ tự chọn, hay hàng thường, thì đi tiếp', () => {
  const rows = [row('a'), row('b'), row('c', { doubt: true }), row('d', { empty: false, loose: true }), row('e')];
  const unsure = (steps, col = 'price') => { const { state } = walk(steps, { filled: 'a:fee-1' }); return conTro.unsure(state, rows, at(state.at.row, col)); };
  for (const [steps, want] of [['b ⏎', true], ['b ↓', true], ['b Enter', true], ['c', false], ['e ↑ ↑', false], ['a ⏎', false], ['c ⏎', true], ['c ra c', false], ['b … c', false]]) assert.equal(unsure(steps), want, steps);
  // Cả hàng chung một lời: Enter đưa tới ô giá rồi Tab sang ô phí vẫn là theo đà; bấm vào ô giá rồi Tab thì vẫn là hàng tự chọn.
  assert.equal(unsure('b Enter ⇥', 'fee-1'), true);
  assert.equal(unsure('c ⇥', 'fee-1'), false);
  // Dòng phí lẻ: giấy không có giá của nó, còn phụ phí thì có.
  assert.equal(unsure('c Enter'), true);
  assert.equal(unsure('c:fee-1 Enter', 'fee-1'), false);
  assert.equal(conTro.unsure(walk('b ⏎').state, rows, STOP), false, 'ở ô dừng rồi');
});

test('hàng có con trỏ hay là chỗ đang gõ dở thì chưa được ẩn', () => {
  const { state } = walk('c ⏎ b', { waiting: 'b' });
  for (const [month, name, want] of [[M, 'b', true], [M, 'd', true], ['2026-11', 'd', false], [M, 'c', false]]) assert.equal(conTro.holds(state, month, name), want, name);
  assert.equal(conTro.holds(conTro.leave(state), M, 'd'), false, 'ra ngoài thì ẩn được: quay lại thì trang cho hàng đó hiện ra');
});

/* Một người gõ theo giấy, không nhìn màn. Số kế tiếp trên giấy là của ô nào thì chính họ biết (next): họ quyết định gõ tới đâu, bỏ sót chuyến nào,
   lúc nào quay lên lấp, ô nào chỉ xem hay sửa lại. Trang thì chỉ thấy phím và chuột. Luật đúng khi trả lời xong một giá chờ, con trỏ đứng ở next;
   cuối buổi ô nào cũng mang đúng số của nó, số sổ không nhận được thì có nêu ra. Bảng làm như trang (so-khach-v7-gia-cho-ui.js), kể cả chỗ trang
   không làm gì khi con trỏ đứng sẵn ở ô đó. Số nào cũng khác nhau; số âm là giá lạ nên đứng chờ.
   doubt, loose: hàng mà tờ giấy có thể không có. Trang không biết, nên có hay không thì cũng phải ra một kết quả: gõ theo đà ở đó rồi thì next là ô
   dừng, các số sau chỉ được nêu ra, không chuyến nào nhận nhầm. */
const COLS = ['price', 'fee-1', 'fee-2'];
class Table {
  constructor(rule, rows, todo) {
    Object.assign(this, { rule, todo, state: rule.start(), came: null, picked: false, moves: 0, edit: null, lost: [], rows: rows.map(item => ({ ...item })) });
    this.kind = this.kind.bind(this);
  }
  get at() { return this.state.at; }
  item(place) { return this.rows.find(item => item.name === place?.row); }
  kind(place) {
    const item = this.item(place);
    if (place?.col === 'price' && item && item.wait !== null) return 'waiting';
    return !item || item[place.col] === null ? 'blank' : 'filled';
  }
  takes(place) { const item = this.item(place); return Boolean(item) && !item.doubt && (place.col === 'price' ? !item.readOnly : !item.old || item.price !== null); }
  hidden(item) { return this.todo && (item.price !== null || item.doubt || item.loose) && item.wait === null && !item.work && !this.rule.holds(this.state, M, item.name); }
  list() {
    return this.rows.map(item => ({ row: item.name, shown: !this.hidden(item), empty: item.price === null && !item.readOnly && !item.loose, waiting: item.wait !== null, work: item.work,
      doubt: item.doubt, loose: item.loose && item.price === null }));
  }
  below(place) { return this.rule.below(this.list(), place, this.todo); }
  onward(place, given = true) { return given && this.rule.unsure(this.state, this.list(), place) ? STOP : this.below(place); }
  // stand() và arrived() của trang. from: ô vừa rời mới được gõ một số.
  go(to, how, from = null) {
    const other = from && !(to && how === 'on');
    if (to && conTro.same(to, this.at)) return;
    this.picked = how === 'back' || how === 'up' || this.picked && to?.row === this.at?.row;   // hàng do người gõ chọn, không phải Enter, Tab hay ↓ đưa tới
    if (other) this.state = this.rule.arrive(this.state, this.onward(from), 'on', this.kind, true);
    this.state = to ? this.rule.arrive(this.state, to, how, this.kind, Boolean(from) && !other) : this.rule.leave(this.state);
    this.came = how; this.moves += 1;
  }
  type(value) { this.edit = { value }; }
  // Rời hay Enter ở ô đang gõ: số vào sổ, đứng chờ, hay nêu ra. Trả về ô đó nếu vừa gõ một số. Xóa trắng (null) thì bỏ số chờ.
  commit() {
    const place = this.at, item = this.item(place), value = this.edit?.value;
    this.edit = null;
    if (value === undefined) return null;
    if (!this.takes(place)) this.lost.push(value);
    else if (place.col !== 'price') item[place.col] = value;
    else if (value !== null && item.loose && item.price === null) item.wait = value;   // giá ở dòng phí lẻ cũng đứng chờ
    else { item.wait = value < 0 ? value : null; if (value > 0) item.price = value; }
    return value === null ? null : place;
  }
  enter() {
    const place = this.at;
    if (!this.edit && this.takes(place)) { this.edit = {}; return; }   // Enter đầu mở ô
    const from = this.commit();
    this.go(this.rule.answered(this.state, this.onward(place, from !== null), this.kind, from !== null), 'on', from);
  }
  accept() { const item = this.item(this.at); Object.assign(item, { price: item.wait, wait: null }); this.go(this.rule.answered(this.state, this.below(this.at), this.kind), 'on'); }
  escape() { if (this.edit) this.edit = null; else if (this.state.back) this.go(this.state.back, 'on'); }
  tab(delta) {
    const { row: name, col } = this.at, from = this.commit(), to = at(name, COLS[COLS.indexOf(col) + delta]);
    this.go(delta > 0 && from && this.rule.unsure(this.state, this.list(), from) ? STOP : to, delta > 0 ? 'on' : 'back', from);
  }
  arrow(way) { const name = this.rule.step(this.list(), this.at, way, this.todo); if (name !== null) this.go(at(name, this.at.col), way); return name !== null; }
  click(to) { this.go(to, 'back', this.commit()); this.edit = this.takes(to) && this.kind(to) !== 'waiting' ? {} : null; }
  outside() { const from = this.commit(); if (this.at?.row !== null) this.go(null, 'back', from); }
  count() {
    const from = this.commit(), list = this.rows.filter(item => item.wait !== null).map(item => item.name);
    if (from) this.go(null, 'back', from);
    if (!this.at) this.state = { ...this.state, at: this.state.work, chosen: true };
    this.go(at(list[((this.kind(this.at) === 'waiting' ? list.indexOf(this.at.row) : -1) + 1) % list.length]), 'back');
  }
  paste(values) {
    const { row: name } = this.at, from = this.rows.findIndex(item => item.name === name);
    this.state = this.rule.forget(this.rule.leave(this.state));
    values.forEach((value, i) => { const item = this.rows[from + i]; if (item && !item.readOnly && !item.doubt && !item.loose) Object.assign(item, { price: value, wait: null }); });
    this.edit = null; this.go(at(name), 'back');
  }
}

class Typist {
  constructor(number, rule) {
    let seed = number * 7919 + 13;
    this.random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 4; i++) this.random();
    this.todo = this.chance(.4);
    const rows = '12345678'.split('').map(name => {
      const odd = this.random(), doubt = odd < .05, loose = odd >= .05 && odd < .09, readOnly = odd >= .09 && odd < .12, full = !loose && !readOnly && this.chance(this.todo ? .15 : .3);
      return { name, price: full ? 9000 + Number(name) : null, wait: null, 'fee-1': this.chance(.15) ? 9100 + Number(name) : null, 'fee-2': null, doubt, loose, readOnly, old: !loose && this.chance(.1), work: readOnly || this.chance(doubt ? .7 : .2) };
    });
    // next: ô của số kế tiếp trên giấy. rest: các chỗ còn bỏ dở, mới nhất ở cuối. begun: đã gõ gì ở next chưa. inRow: số vừa gõ là số thứ mấy
    // gõ liền nhau, ô này Enter hay Tab sang ô kia; straight: lần dời gần nhất như vậy.
    Object.assign(this, { table: new Table(rule, rows, this.todo), want: new Map(rows.map(item => [item.name, { ...item }])), next: null, rest: [], begun: false, inRow: 0, straight: -1, value: 0, named: [], log: [] });
  }
  chance(share) { return this.random() < share; }
  pick(list) { return list[Math.floor(this.random() * list.length)]; }
  say(text) { this.log.push(text); }
  isBlank(place) { return place.row === null || this.want.get(place.row)[place.col] === null && (place.col !== 'price' || this.want.get(place.row).wait === null); }
  waits() { return [...this.want.values()].filter(own => own.wait !== null).map(own => own.name); }
  shown(test) { return this.table.list().filter(item => item.shown).map(item => item.row).filter(test); }
  // Ô dưới theo giấy. Đang lọc thì giấy giá chỉ có các chuyến còn thiếu giá.
  under(place) {
    if (place.row === null) return place;
    if (this.todo && place.col !== 'price') return this.table.below(place);
    const lacks = own => !own.readOnly && !own.loose && this.isBlank(at(own.name)) && !this.table.hidden(this.table.item(at(own.name)));
    const below = [...this.want.values()].slice(Number(place.row)).find(own => !this.todo || lacks(own));
    return at(below?.name ?? null, place.col);
  }
  // Vừa gõ một số ở ô này mà hàng do phím đưa tới, giấy lại có thể không có nó: không biết số sau của chuyến nào thì ô dừng mới là chỗ đúng.
  astray(place) { const own = this.want.get(place.row); return Boolean(own) && !this.table.picked && (own.doubt || own.loose && own.price === null && place.col === 'price'); }
  // Gõ một số vào ô đang đứng.
  put(value = (this.table.at.col === 'price' && this.table.at.row !== null && this.chance(.35) ? -1 : 1) * ++this.value) {
    const place = this.table.at, own = this.want.get(place.row);
    this.inRow = this.table.moves === this.straight ? this.inRow + 1 : 1;
    this.table.type(value);
    if (!this.table.takes(place)) this.named.push(value);
    else if (place.col !== 'price') own[place.col] = value;
    else if (own.loose && own.price === null) own.wait = value;
    else { own.wait = value < 0 ? value : null; if (value > 0) own.price = value; }
    this.rest = this.rest.filter(item => !conTro.same(item, place));
    this.say(`${place.row ?? 'dừng'}${place.col === 'price' ? '' : `:${place.col}`}=${value}`);
  }
  // Enter hay Tab ngay sau khi gõ một số. Về lại next từ nơi khác thì số sau đó không tính là liền.
  enter(tab = false) {
    const mine = this.here;
    this.say(tab ? '⇥' : '⏎');
    if (tab) this.table.tab(1); else this.table.enter();
    this.straight = this.here && !mine ? -1 : this.table.moves;
  }
  // Từ đây gõ tiếp ở một chỗ khác; chỗ đang gõ thì để dở đó.
  leaveFor(place) {
    if (conTro.same(place, this.next)) return;
    if (this.next && (this.begun || this.next.row === null)) this.rest.push(this.next);
    this.rest = this.rest.filter(item => !conTro.same(item, place));
    Object.assign(this, { next: place, begun: false });
  }
  // Số vừa gõ ở next (lúc đó ô còn trống hay đã có số): số kế tiếp là của ô to, trừ khi vừa lấp xong một đoạn bỏ sót.
  passed(to, wasBlank) {
    this.begun = true;
    if (this.inRow > 1 && this.next.col === 'price') this.rest = this.rest.filter(item => item.col === 'price');   // gõ hai giá liền: phí để sau
    const back = wasBlank && !this.isBlank(to) && to.col === this.next.col ? this.rest.pop() : null;
    this.next = back ?? to;
    this.rest = this.rest.filter(item => !conTro.same(item, this.next));
  }
  get here() { return conTro.same(this.table.at, this.next); }

  // ---- gõ tiếp theo giấy ----
  // Trả về true nếu rời đi lúc số còn gõ dở.
  typeNext(half = false) {
    const wasBlank = this.isBlank(this.next), { row: name, col } = this.next, astray = this.astray(this.next);
    this.put();
    const tab = !half && name !== null && col !== 'fee-2' && this.chance(.25), to = astray ? STOP : tab ? at(name, COLS[COLS.indexOf(col) + 1]) : this.under(this.next);
    if (!half) this.enter(tab);
    this.passed(to, wasBlank);
    return half;
  }
  // Nhìn màn, thấy đang ở hàng mà giấy không có: Enter cho qua, không gõ gì.
  pass() {
    const to = this.under(this.next);
    this.say('⏎ trơn'); this.table.edit = this.table.takes(this.table.at) ? {} : null; this.table.enter();
    this.next = to; this.rest = this.rest.filter(item => !conTro.same(item, to));
    return this.stands(to);
  }
  skip() { this.table.edit = null; this.say('↓'); if (this.table.arrow('down')) { this.next = this.table.at; this.rest = this.rest.filter(item => !conTro.same(item, this.next)); } }
  jump() {
    const list = this.shown(name => this.isBlank(at(name)) && !conTro.same(at(name), this.table.at));
    if (!list.length) return false;
    const place = at(this.pick(list));
    this.say(`sang ${place.row}`); this.table.click(place); this.leaveFor(place);
    return true;
  }
  // Gõ lại vài giá liền nhau từ một chuyến đã có giá, hay gõ một cột phí: từ số thứ hai thì giấy đi theo cột đó.
  column(col) {
    const list = this.shown(name => (col === 'price' ? !this.isBlank(at(name)) && !this.waits().includes(name) : this.isBlank(at(name, col))));
    const place = list.length && at(this.pick(list), col);
    if (!place || conTro.same(place, this.next) || conTro.same(place, this.table.at)) return;
    this.say(`${col === 'price' ? 'gõ lại từ' : 'cột phí từ'} ${place.row}`); this.table.click(place);
    // Hết cột giá rồi thì ô phí nào cũng là chỗ gõ tiếp, ngay từ số đầu.
    const atOnce = col !== 'price' && (this.next === null || this.next.col !== 'price' || this.next.row === null);
    if (atOnce) this.leaveFor(place);
    for (let i = 0; i < 2 && this.table.at.row !== null; i++) {
      const from = this.table.at, wasBlank = this.isBlank(from), astray = this.astray(from);
      this.put();
      const to = astray ? STOP : this.under(from);
      this.enter();
      if (i || atOnce) { this.leaveFor(from); this.passed(to, wasBlank); }
      if (this.here && !atOnce && !i) return;   // rơi đúng ô của số kế tiếp: gõ tiếp như thường
    }
  }
  paste() {
    const values = Array.from({ length: 1 + Math.floor(this.random() * 3) }, () => ++this.value), from = Number(this.next.row) - 1;
    this.say(`dán ${values.length} giá`); this.table.paste(values);
    values.forEach((value, i) => { const own = this.want.get(String(from + i + 1)); if (own && !own.readOnly && !own.doubt && !own.loose) Object.assign(own, { price: value, wait: null }); });
    Object.assign(this, { next: null, rest: [], begun: false });   // giấy đã qua các số vừa dán: gõ tiếp ở đâu thì bấm vào đó
  }

  // ---- việc rẽ ngang: xong thì số kế tiếp trên giấy vẫn là của next ----
  aside() {
    const { table } = this, act = this.pick(['xem', 'sửa', 'sửa', 'phí', 'ra', '↑', '↓']);
    const filled = this.shown(name => !this.isBlank(at(name)) && !this.waits().includes(name)).filter(name => !conTro.same(at(name), table.at) && !conTro.same(at(name), this.next));
    if (act === 'ra') { this.say('ra ngoài'); table.outside(); }
    else if (act === '↑' || act === '↓') {
      if (!table.at || table.edit?.value) return;   // đang gõ trong ô thì ↑ ↓ không làm gì
      table.edit = null;
      for (let i = this.pick([1, 2, 3]); i > 0; i--) { if (act === '↓' && this.here) break; this.say(act); table.arrow(act === '↑' ? 'up' : 'down'); }
    } else if (act === 'phí') {
      const list = this.next.col === 'price' && this.next.row !== null ? this.shown(name => this.isBlank(at(name, 'fee-2')) && !conTro.same(at(name, 'fee-2'), table.at)) : [];
      if (!list.length) return;
      table.click(at(this.pick(list), 'fee-2')); this.put();
      if (this.chance(.6)) this.enter();
    } else if (filled.length) {
      const name = this.pick(filled);
      this.say(`${act} ${name}`); table.click(at(name));
      if (act === 'sửa') { this.put(); if (this.chance(.6)) this.enter(); }
    }
  }
  // ---- quay lại trả lời giá chờ; xong thì con trỏ phải ở next ----
  answer() {
    const { table } = this;
    for (let left = this.chance(.3) ? 2 : 1; left > 0; left--) {
      const list = this.waits().filter(name => !conTro.same(at(name), table.at));
      if (!list.length && table.edit?.value) { table.outside(); return null; }
      if (!list.length || !table.edit?.value && table.kind(table.at) === 'waiting' && this.chance(.5)) break;   // đang đứng sẵn ở một giá chờ: trả lời luôn
      const name = this.pick(list), here = table.at, climb = !table.edit && here?.col === 'price' && (here.row === null || Number(name) < Number(here.row));
      const beside = !table.edit?.value && here?.col === 'fee-1' && list.includes(here.row);
      if (climb && this.chance(.4)) {
        this.say(`↑→${name}`);
        while (table.at.row !== name) if (!table.arrow('up')) return this.fail('↑ không tới được giá chờ');
        // ↑ quá một hàng rồi ↓ lại. Đang lọc thì ↓ bỏ qua giá chờ; hàng đó là chỗ đang gõ dở thì ↓ nghĩa là bỏ sót nó.
        if (!this.todo && !conTro.same(at(String(name - 1)), this.next) && this.chance(.3) && table.arrow('up')) { this.say('↑↓'); table.arrow('down'); }
      } else if (beside && this.chance(.6)) { this.say('⇧⇥'); table.tab(-1); }
      else if (this.chance(.4)) { this.say('đếm'); table.count(); }
      else { this.say(`→${name}`); table.click(at(name)); }
      if (table.kind(table.at) !== 'waiting') return this.fail('không tới được giá chờ');
      if (left > 1 && this.waits().length > 1) { this.say('xem rồi thôi'); continue; }
      left = 0;
    }
    if (!table.at || table.kind(table.at) !== 'waiting') return null;
    const { at: place } = table, own = this.want.get(place.row), mine = conTro.same(place, this.next);
    const act = this.pick(['Vẫn ghi', 'gõ lại', 'gõ lại vẫn lạ', 'mở rồi đóng', 'xóa trắng', 'Esc']);
    const onward = table.came === 'on', row = table.moves === this.straight, astray = this.astray(place);   // Enter đưa tới đây; ngay sau khi gõ một số
    this.say(`[${act}]`);
    if (act === 'Vẫn ghi') { Object.assign(own, { price: own.wait, wait: null }); table.accept(); }
    else if (act === 'Esc') table.escape();
    else {
      if (act === 'xóa trắng') { table.enter(); table.type(null); own.wait = null; }
      else if (act === 'mở rồi đóng') table.enter();
      else this.put(act === 'gõ lại' ? ++this.value : -(++this.value));
      if (act.startsWith('gõ lại')) this.enter(); else table.enter();
    }
    // Đi xuôi tới (Enter từ ô trên): xuống hàng dưới, trừ khi hàng dưới đã có giá mà next ở nơi khác. Vừa gõ lại ngay sau một số khác: đang gõ cả cột.
    const number = act.startsWith('gõ lại'), to = number && astray ? STOP : this.under(place);
    if (mine && number || onward && number && row) { this.leaveFor(place); this.passed(to, false); return this.stands(this.next); }
    if (onward && act === 'Esc') return this.stands(place);
    if (mine && act !== 'Esc') this.next = to;
    else if (onward && (this.isBlank(to) || this.waits().includes(to.row))) return this.stands(to);
    this.rest = this.rest.filter(item => !conTro.same(item, this.next));
    return this.stands(this.next);
  }
  stands(place) { return conTro.same(this.table.at, place) ? null : this.fail(`đáng lẽ ở ${where(place)}, con trỏ ở ${where(this.table.at)}`); }
  fail(why) { return `${why} | ${this.todo ? 'đang lọc' : 'bảng đủ'} | ${this.log.join(' ')}`; }

  // Một buổi gõ: câu nói chỗ hỏng, không hỏng thì null.
  play() {
    const { table } = this;
    for (let turn = 0; turn < 22; turn++) {
      const own = table.item(this.next), canType = this.next && this.here && (this.next.row !== null || this.next.col === 'price');
      if (table.at && own && table.hidden(own)) return this.fail(`chuyến ${own.name} đang gõ dở mà bị ẩn`);
      let why = null;
      if (!this.next) { if (!this.jump()) return null; }
      else if (canType && !table.edit?.value && this.next.row !== null && this.astray(this.next) && this.chance(.4)) why = this.pass();
      else if (canType && this.chance(.6)) { if (this.typeNext(this.chance(.15))) why = this.waits().length ? this.answer() : (table.outside(), null); }
      else if (this.waits().length && this.chance(.45)) why = this.answer();
      else if (canType && !table.edit?.value && this.next.col === 'price' && this.next.row !== null && this.chance(.25)) { if (!this.todo && this.chance(.3)) this.paste(); else this.skip(); }
      else if (this.chance(.36)) { if (this.chance(.55)) this.jump(); else this.column(this.pick(['price', 'fee-1'])); }
      else if (this.chance(.6)) this.aside();
      else if (this.next.row !== null || this.next.col === 'price') { this.say('về chỗ gõ dở'); if (!this.here) table.click(this.next); }
      if (why) return why;
    }
    table.commit();
    for (const item of table.rows) for (const key of ['wait', ...COLS]) {
      const mine = this.want.get(item.name)[key];
      if (item[key] !== mine) return this.fail(`chuyến ${item.name} ${key} mang ${item[key]}, người gõ muốn ${mine}`);
    }
    return String(table.lost) === String(this.named) ? null : this.fail(`nêu ra ${table.lost}, đáng lẽ ${this.named}`);
  }
}
const where = place => (!place ? 'ngoài bảng' : `${place.row === null ? 'qua hàng cuối' : `chuyến ${place.row}`} ${place.col}`);
const firstWrong = (rule, sessions) => { for (let i = 1; i <= sessions; i++) { const why = new Typist(i, rule).play(); if (why) return `buổi ${i}: ${why}`; } return null; };

test('20.000 buổi gõ ngẫu nhiên theo giấy: trả lời xong một giá chờ, con trỏ luôn ở ô của số kế tiếp trên giấy', () => {
  assert.equal(firstWrong(conTro, 20000), null);
});
