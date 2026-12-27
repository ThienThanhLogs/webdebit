// Luật con trỏ khi gõ giá (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md): từng câu của mục "Con trỏ sau khi trả lời", rồi hai người gõ ngẫu nhiên
// theo giấy, không nhìn màn: một người đủ mọi thói quen thì không được số nào vào nhầm chuyến; một người gõ đơn giản thì phải về đúng ô, không được tới ô dừng cho chắc.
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

/* Đi một chuỗi bước trên bảng a … h rồi trả lời giá chờ đang đứng, đúng như trang làm: 'c' là bấm vào ô giá c, 'c:fee-1' ô phí; '⏎' là gõ một số rồi Enter, '⇥' gõ rồi Tab sang ô bên
   phải (cols), '?⏎' '?⇥' là gõ một giá lạ nên ô đó đứng chờ; 'Enter', 'Tab', '⇧Tab' là không gõ gì; '↓' '↑' một hàng; '…' gõ rồi bỏ đó (rời ô ở bước sau), 'sai' cũng vậy mà gõ sai nên
   ô còn mở; 'ra' bấm ra ngoài; 'ghi' là Vẫn ghi; 'dán:c-e' dán vào c, d, e, 'ghép:c,e' là dán theo số container. filled, waiting: ô nào đã có số, đang chờ lúc đầu; shut: hàng sổ không nhận số, gõ rồi ô vẫn
   trống; doubt, loose: hàng giấy có thể không có; todo: đang lọc Cần xử lý, hàng nào còn việc khác ngoài giá. Kết quả là ô con trỏ tới; '? e g' là không chắc g hay e nên tới ô dừng;
   hai kết quả là của Vẫn ghi và của gõ lại, khi khác nhau. */
const NAMES = [...'abcdefgh'];
function walk(steps, { filled = '', waiting = '', state = conTro.start(), cols = ['price', 'fee-1', 'fee-2'], shut = '', doubt = '', loose = '', todo } = {}) {
  const kinds = new Map([...filled.split(' ').map(name => [name, 'filled']), ...waiting.split(' ').map(name => [name, 'waiting'])]);
  const id = place => (place.row ?? 'dừng') + (place.col === 'price' ? '' : `:${place.col}`), kindOf = place => (place.row === null ? 'blank' : kinds.get(id(place)) ?? 'blank');
  const gone = todo === undefined ? [] : NAMES.filter(name => kinds.get(name) === 'filled' && !todo.includes(name)), sheet = { todo: todo !== undefined, kindOf, get rows() {
    return NAMES.map(name => row(name, { shown: !gone.includes(name), empty: kinds.get(name) !== 'filled', waiting: kinds.get(name) === 'waiting', work: Boolean(todo?.includes(name)), doubt: doubt.includes(name), loose: loose.includes(name) }));
  } };
  const beside = (place, delta) => ({ ...place, col: cols[cols.indexOf(place.col) + delta] ?? place.col });
  let left = null;   // số còn trong ô đang mở: '…' hay 'sai'
  // Enter, sau khi gõ một số (typed) hay không: trả lời một giá chờ thì về chỗ gõ dở, không thì xuống hàng dưới.
  const under = typed => {
    const spots = state.kind === 'waiting' ? conTro.answered(state, sheet, typed) : [typed && conTro.unsure(state, sheet.rows, state.at) ? STOP : conTro.below(sheet.rows, state.at, sheet.todo)];
    return spots.length > 1 ? STOP : spots[0];
  };
  const go = (to, how, typed) => {
    if (left) state = conTro.arrive(state, left === 'sai' ? state.at : under(true), 'on', sheet, true);
    else if (to && conTro.same(to, state.at)) return;   // con trỏ đứng sẵn ở đó: trang không thấy gì
    left = null;
    state = to ? conTro.arrive(state, to, how, sheet, typed) : conTro.leave(state);
    for (const list of [state.flow, state.flow.open, state.flow.maybe]) Object.freeze(list);   // trạng thái cũ phải y nguyên: lượt dán bị từ chối thì trang quay về đó
  };
  for (const step of steps.split(' ')) {
    const here = state.at, key = step.replace('?', '');
    if ('⏎⇥…'.includes(key)) { left = null; if (here.row !== null && !shut.includes(here.row)) kinds.set(id(here), step === key ? 'filled' : 'waiting'); }
    if (key === '⏎') go(under(true), 'on', true);
    else if (key === '⇥') go(conTro.unsure(state, sheet.rows, here) ? STOP : beside(here, 1), 'on', true);
    else if (step === 'Enter') go(under(false), 'on');
    else if (step === 'Tab') go(beside(here, 1), 'on');
    else if (step === '⇧Tab') go(left ? here : beside(here, -1), 'up');   // ô đang mở thì trình duyệt về chính ô đó trước
    else if (key === '…' || step === 'sai') left = key;
    else if (step === '↓' || step === '↑') { const way = step === '↓' ? 'down' : 'up'; go({ ...here, row: conTro.step(sheet.rows, here, way, sheet.todo) }, way); }
    else if (step === 'ra') go(null);
    else if (step === 'ghi') { kinds.set(id(here), 'filled'); go(under(false), 'on'); }
    else if (/^(dán|ghép):/.test(step)) {
      const [way, list, col] = step.split(':'), places = NAMES.filter(name => (list[1] === '-' ? name >= list[0] && name <= list[2] : list.includes(name))).map(name => at(name, col));
      go(places[0], 'back'); go(null);   // bấm vào ô rồi dán: khung xem lại mở ra
      state = conTro.pasted(state, places, way === 'dán' ? conTro.below(sheet.rows, places.at(-1), sheet.todo) : null, sheet);
      for (const place of places) kinds.set(id(place), 'filled');
      go(places[0], 'back');   // dán xong trang đưa con trỏ về ô đã dán vào
    } else { const [name, col] = step.split(':'); go(name === 'dừng' ? STOP : at(name, col), 'back'); }
  }
  const back = typed => { const spots = conTro.answered(state, sheet, typed).map(id).sort(); return `${spots.length > 1 ? '? ' : ''}${spots.join(' ')}`; };
  return { state, sheet, agreed: back(false), retyped: back(true) };
}
const answers = (steps, more) => { const { agreed, retyped } = walk(steps, more); return agreed === retyped ? agreed : [agreed, retyped]; };
/** Mỗi dòng: chuỗi bước, kết quả, bảng lúc đầu (thêm vào more). */
const all = (more, cases) => { for (const [steps, want, extra] of cases) assert.deepEqual(answers(steps, { ...more, ...extra }), want, `${steps} ${JSON.stringify(extra ?? '')}`); };

test('chỉ rời chỗ gõ dở để xem hay để trả lời thì xong về đúng ô đó, tới giá chờ bằng cách nào cũng vậy', () => {
  all({ waiting: 'b' }, [
    ['c ⏎ ⏎ b', 'e'], ['c ⏎ ⏎ ↑ ↑ ↑', 'e'], ['c ⏎ ⏎ ↑ ↑ ↑ ↑ ↓', 'e'], ['c ⏎ ⏎ ra b', 'e'],
    ['c ⏎ … b', 'e'], ['c ⏎ … ra b', 'e'], ['c ⏎ sai ⏎ b', 'e'], ['c ⏎ Tab b', 'd'],   // số còn gõ dở lúc rời ô cũng là đã gõ; gõ sai thì chưa
    ['c ⏎ a b', 'd', { filled: 'a' }], ['c ⏎ f f:fee-1 b', 'd', { filled: 'f f:fee-1' }], ['c ⏎ f:carrier b', 'd'], ['c ⏎ f:other_fee_vnd b', 'd'],   // xem ô đã có số, ô chữ, ô Khác
    ['h ⏎ b', 'dừng'], ['h:fee-1 ⏎ b', 'dừng', { filled: 'a c d e f g h' }],   // hết chuyến; qua hàng cuối của cột phí thì không ô nào nhận phím, cũng là ô dừng
    ['b', 'c'], ['d b', 'c', { filled: 'd' }], ['c b', 'c'],   // chưa gõ gì: xuống hàng dưới, hay về ô trống đã bấm vào
  ]);
  all({ waiting: 'a c' }, [['d ⏎ a c a', 'e'], ['d ⏎ a ghi c', 'e'], ['d ⏎ a ghi ⏎ c', 'f'], ['d ⏎ a ghi ra c', 'e'], ['d ⏎ a … c', 'e']]);
  // Chỗ gõ dở là chính giá chờ đó: trả lời xong thì xuống, như Enter.
  all({ waiting: 'b' }, [['a ⏎', 'c'], ['a ⏎', 'c', { filled: 'c' }], ['a ⏎ a … b', 'c', { filled: 'c' }]]);
});

test('bỏ sót một chuyến ở chỗ gõ dở (Enter hay ↓, không gõ gì): số kế tiếp là của chuyến dưới', () => {
  for (const key of ['↓', 'Enter']) {
    all({ waiting: 'b' }, [[`c ⏎ ${key} b`, 'e'], [`c ⏎ ${key} b`, 'e', { filled: 'e f g h' }], [`c ⏎ ${key} ${key} b`, 'f'], [`h Enter b`, 'dừng']]);
    all({ waiting: 'a b' }, [[`c ⏎ b ghi ${key} a`, 'e']]);   // trả lời xong trang đưa về, rồi mới bỏ sót
    all({ waiting: 'b e' }, [[`c ⏎ ${key} b`, '? d f'], [`c ⏎ ${key}`, '? d f']]);   // ngay dưới là giá chờ: bỏ sót d, hay chỉ xuống trả lời e
  }
  all({ waiting: 'b' }, [['c ⏎ ↓ ↑ b', '? d e'], ['c ⏎ ↓ ↑ ↑ ↑', '? d e']]);   // bỏ sót rồi đi lên, hay lúc nãy ↓ lố một hàng
  // Mũi tên đi ngang qua chỗ gõ dở, hay dừng ở đó rồi đi tiếp mà không gõ gì.
  all({ waiting: 'b', filled: 'c d e' }, [['f ⏎ d ↓ ↓ ↓ b', 'g'], ['f ⏎ d ↓ ↓ ↓ ↓ b', '? g h'], ['g ⏎ ↑ ↑ ↑ b', 'h']]);
});

test('đã gõ một số ở ô khác, hay ghé một ô trống mà chưa gõ: không chắc giấy ở đâu', () => {
  all({ waiting: 'b' }, [
    ['f ⏎ d ⏎ b', '? e g', { filled: 'a c d e' }], ['f ⏎ d … b', '? e g', { filled: 'a c d e' }],   // sửa: một ô, hay gõ lại từ đó
    ['f ⏎ c ⏎ b', '? d g', { filled: 'a d e' }], ['c e ⏎ ⏎ c ⏎ ⏎ b', '? e g', { filled: 'a' }], ['f ⏎ ↑ ↑ ↑ ↑ ⏎ b', '? d g', { filled: 'a e' }],   // lấp chuyến bỏ sót
    ['c ⏎ g ⏎ b', '? d h'], ['c ⏎ ⏎ g ⏎ e ⏎ b', '? f h', { filled: 'a f' }],   // giấy nhảy sang đoạn khác
    ['f ⏎ c b', '? c g', { filled: 'a d e' }], ['f ⏎ c ra b', '? c g', { filled: 'a d e' }], ['f ⏎ ↑ ↑ ↑ ↑ b', '? c g', { filled: 'a e' }], ['h ⏎ e:fee-1 b', '? dừng e:fee-1'],   // ô trống
    ['f ⏎ f ⏎ b', 'g'], ['f ⏎ g f ⏎ b', 'g'],   // sửa số ngay trên chỗ gõ dở: ô kế dưới nó chính là chỗ đó
  ]);
  all({ waiting: 'b d' }, [['f ⏎ c ⏎ b', '? e g'], ['f ⏎ c ⏎', '? e g', { waiting: 'd' }]]);   // số của giá chờ d đã gõ rồi nên bỏ qua d
  // Gõ lại chính giá chờ đó là trả lời nó, không phải gõ ở ô khác; giá đó còn lạ cũng vậy.
  all({ waiting: 'a b' }, [['f ⏎ a ⏎ b', 'g'], ['f ⏎ a ?⏎ b', 'g'], ['f ⏎ a ghi b', 'g']]);
});

test('gõ liền ba số ở chỗ mới thì chắc lại: chỗ cũ ở trên thôi không tính, chỗ cũ ở dưới vẫn nhớ', () => {
  all({ waiting: 'a' }, [
    ['b ⏎ d ⏎ a', '? c e'], ['b ⏎ d ⏎ ⏎ a', '? c f'], ['b ⏎ d ⏎ ⏎ ⏎ a', 'g'], ['b ⏎ d ⏎ ⏎ … a', 'g'],
    ['b ⏎ d ⏎ ⏎ ⏎ a', '? c g', { filled: 'd e f g' }],   // gõ đè cả cột mà ô kế vẫn đã có số: chưa chắc
    ['b ⏎ d ⏎ ⏎ e ⏎ a', '? c f'], ['b ⏎ d ⏎ ⏎ b ⏎ f ⏎ a', '? c g'],   // rời ra giữa chừng thì không còn là liền
    ['b ⏎ d ⇥ ⏎ e ⏎ a', 'f'], ['b ⏎ d ⇥ ⏎ e a', '? c e'],   // giá, phí của hàng đó, giá hàng dưới cũng là ba số liền
    ['g ⏎ b ⏎ ⏎ ⏎ a', '? e h'], ['h ⏎ b ⏎ ⏎ ⏎ a', '? dừng e'], ['b ⏎ dán:d-e a', '? c f'], ['b ⏎ dán:d-f a', 'g'],
  ]);
  // Trả lời hai giá chờ liền nhau, hay gõ phí rồi sang giá, không cộng vào ba số đó.
  all({ waiting: 'a e f' }, [['b ⏎ e ghi f ghi g ⏎ a', '? c h']]);
  // Đang gõ phí thì không bao giờ quên một ô giá: giá rơi vào ô phí thì ghi luôn, không ai hỏi.
  all({ waiting: 'a' }, [['b ⏎ d:fee-1 ⏎ ⏎ ⏎ a', '? c e f g:fee-1'], ['c:fee-1 ⏎ g d:fee-1 ⏎ ⏎ ⏎ a', '? g g:fee-1']]);
});

test('mấy giá chờ liền nhau: cột giá gõ hết rồi thì trả lời một mạch xuống; còn dở thì không chắc', () => {
  const run = { waiting: 'b c d', filled: 'a e' };
  all(run, [['h ⏎ b', 'c'], ['h ⏎ b ghi', 'd'], ['h ⏎ b ghi ghi', 'dừng'], ['h ⏎ d', 'dừng'], ['b ghi ghi', 'e']]);
  assert.deepEqual(answers('b', run), ['c', '? c e'], 'chưa biết chỗ gõ dở: Vẫn ghi thì xuống, gõ lại thì có thể là gõ từ đó');
  assert.deepEqual(answers('g', { waiting: 'g h' }), ['h', '? dừng h'], 'như trên, ở cuối cột');
  all(run, [['f ⏎ b', '? c g'], ['f ⏎ c', '? d g'], ['f ⏎ d', 'g'], ['f ⏎ b ghi d', 'g']]);
  all({ waiting: 'a b' }, [['c ⇥ a', '? b c:fee-1'], ['c ⇥ a ghi b', 'c:fee-1']]);
  all({ waiting: 'b c', filled: 'a' }, [['h ⏎ a ⏎', '? c d dừng', { filled: 'a d e f g h' }]]);   // sửa a rồi Enter xuống giá chờ
});

test('gõ theo hàng: giá, Tab, phí, Enter: số kế tiếp là giá của chuyến sau, không phải phí của hàng dưới', () => {
  all({ waiting: 'b' }, [
    ['c ⇥ b', 'c:fee-1'], ['c ⇥ ⏎ b', 'd'], ['c ⇥ ⇥ b', 'c:fee-2'], ['c ⇥ ⇥ ⏎ b', 'd'], ['c ⇥ … b', 'd'], ['c ⇥ Tab b', 'c:fee-2'], ['c ⇥ sai ⏎ b', 'd'],
    ['c ⇥ ↓ b', 'd'], ['c ⇥ Enter b', 'd'], ['c ⇥ d b', 'd'],   // chuyến không có phí
    ['c ⇥ ⏎ d ⇥ ⏎ e ⇥ ⏎ b', 'f'], ['h ⇥ ⏎ b', 'dừng'],
    ['c ⇥ c:fee-2 b', '? c:fee-1 c:fee-2'], ['c ⇥ c:fee-2 ⏎ b', 'd'], ['c ⇥ f:fee-1 b', '? c:fee-1 f:fee-1'],
    ['c ⇥ b', 'c:fee-1', { filled: 'd e' }], ['c ⇥ ⏎ b', '? d f', { filled: 'd e' }], ['a ⏎ c ⇥ ⏎ b', '? d f', { filled: 'a d e' }],   // chuyến dưới đã có giá: giấy có nó hay không
    ['c ⇥ a ⏎ b', '? c c:fee-1 d', { filled: 'a' }], ['c ⇥ f ⏎ b', '? c:fee-1 d g'],   // gõ chỗ khác lúc phí còn dở
  ]);
  // Thêm một phí lúc cột giá còn dở: về chỗ gõ dở khi đó cũng là chuyến còn trống kế dưới hàng ấy.
  all({ waiting: 'b' }, [['e ⏎ a:fee-1 ⏎ b', 'f', { filled: 'a c d' }], ['e ⏎ a:fee-1 ⏎ b', '? d f', { filled: 'a c' }], ['c ⏎ e:fee-1 ⏎ b', '? d f'], ['c ⏎ c:fee-1 ⏎ b', 'd']]);
  // Hết cột giá rồi thì số kế tiếp là của cột phí.
  all({ waiting: 'b', filled: 'a c d e f g h' }, [['c:fee-1 ⏎ b', 'd:fee-1'], ['c:fee-1 ⏎ ⏎ b', 'e:fee-1'], ['c:fee-1 ⇥ b', 'c:fee-2'], ['dừng c:fee-1 ⏎ b', '? d:fee-1 dừng']]);
});

test('ô Khác, ô chữ không bao giờ là chỗ gõ dở: gõ thẳng số ở đó thì số không vào đâu', () => {
  // Năm sổ đang gõ thì bốn sổ chỉ có cột Khác. Giá, Tab, có mở khung gõ phí hay không: số gõ thẳng kế tiếp là giá của chuyến sau.
  all({ waiting: 'b', cols: ['price', 'other_fee_vnd'] }, [['c ⇥ b', 'd'], ['c ⇥ ↓ b', 'd'], ['c ⇥ b', 'd', { filled: 'd e' }], ['h ⇥ b', 'dừng'], ['c ⏎ Tab b', 'd'], ['g ⏎ c ⇥ b', '? d h', { filled: 'd' }]]);
  // Có cột phí riêng thì hết các cột đó mới tới ô Khác.
  all({ waiting: 'b', cols: ['price', 'fee-1', 'other_fee_vnd'] }, [['c ⇥ b', 'c:fee-1'], ['c ⇥ ⇥ b', 'd'], ['c ⇥ Tab b', 'd'], ['c ⇥ c:carrier b', 'c:fee-1'], ['h ⏎ c:carrier b', 'dừng'], ['c:carrier b', 'c']]);
  assert.deepEqual(['price', 'fee-1', 'fee:12', 'domestic', 'other_fee_vnd', 'carrier', 'route/origin', 'event_date', 'vat_vnd'].filter(col => conTro.direct(at('c', col))), ['price', 'fee-1', 'fee:12', 'domestic']);
});

test('dán một cột số là gõ liền từng ấy số; dán theo số container thì không biết giấy tới đâu', () => {
  all({ waiting: 'b' }, [
    ['dán:c-e b', 'f'], ['c ⏎ dán:d-e b', 'f'], ['c ⏎ dán:c-e b', 'f'], ['f ⏎ dán:g-h b', 'dừng'], ['dán:c-d b', 'f', { waiting: 'b e' }], ['dán:c-c b', 'e', { waiting: 'b d' }],
    ['c ⏎ dán:c-d b', 'e', { filled: 'c d e' }], ['c ⏎ dán:d-d ⏎ b', 'e'],
    ['f ⏎ dán:c-d b', '? e g'], ['f ⏎ dán:c-d b', '? e g', { filled: 'c d e' }], ['f ⏎ dán:h-h b', '? dừng g'], ['f dán:c-c b', '? d f', { filled: 'd e' }],
    // Cột phí lúc cột giá còn dở là việc ghé ngang.
    ['d ⏎ dán:c-f:fee-1 b', 'e'], ['c ⇥ dán:c-e:fee-1 b', 'd'], ['h ⏎ dán:c-e:fee-1 b', '? dừng f:fee-1'], ['c ⇥ dán:d-e b', 'f'], ['c ⇥ dán:e-f b', '? c:fee-1 d g'],
    // Ghép theo số container: chỗ gõ dở vừa được dán thì dời xuống ô kế chưa dán, còn lại ở yên.
    ['f ⏎ ghép:d,e b', '? f g'], ['f ⏎ ghép:d,e b', 'g', { filled: 'd e' }], ['c ⏎ ghép:d,e b', 'f'], ['c ⏎ ghép:d,e b', 'g', { waiting: 'b f' }], ['c ⏎ ghép:d,f b', 'g', { waiting: 'b e' }], ['f ⏎ ghép:g,h b', 'dừng'], ['c ⏎ ghép:d,e b', 'f', { filled: 'd e f' }],
    ['ghép:d,e b', 'f'], ['ghép:d,e b', 'c', { filled: 'd e' }], ['c ⇥ ghép:d,e b', 'f'], ['c ⇥ ghép:e,f b', '? c:fee-1 g'], ['c ⇥ ghép:d,e c:fee-1 ⏎ b', 'f'],
  ]);
});

test('gõ theo đà một số ở hàng mà giấy có thể không có thì không biết số nào của ai: tới ô dừng, cho tới khi gõ liền ba số', () => {
  all({ waiting: 'a', doubt: 'c' }, [
    ['b ⏎ ⏎ a', 'dừng'], ['b ⏎ … a', 'dừng'], ['b ⏎ a', 'c'], ['b ⏎ ↓ a', 'd'], ['b:fee-1 ⏎ ⏎ a', 'dừng', { filled: 'b c d e f g h' }],
    ['b ⏎ ⏎ e ⏎ a', '? dừng f'], ['b ⏎ ⏎ e ⏎ ⏎ a', '? dừng g'], ['b ⏎ ⏎ e ⏎ ⏎ ⏎ a', 'h'], ['c ⏎ a', 'd'],   // hàng người gõ tự bấm vào thì biết
  ]);
  all({ waiting: 'a', loose: 'c' }, [['b ⏎ ⏎ a', 'dừng'], ['b:fee-1 ⏎ ⏎ a', 'd:fee-1', { filled: 'b c d e f g h' }]]);   // dòng phí lẻ: giấy không có giá của nó, còn phí thì có
  // Số gõ ở ô dừng cũng vậy: trang chỉ nêu ra.
  all({ waiting: 'b' }, [['h ⏎ ⏎ b', 'dừng'], ['g ⏎ dừng ⏎ b', '? dừng h']]);
  const rows = [row('a'), row('b'), row('c', { doubt: true }), row('d', { empty: false, loose: true }), row('e')];
  const unsure = (steps, col = 'price') => { const { state } = walk(steps, { filled: 'a:fee-1' }); return conTro.unsure(state, rows, at(state.at.row, col)); };
  for (const [steps, want] of [['b ⏎', true], ['b ↓', true], ['b Enter', true], ['c', false], ['e ↑ ↑', false], ['a ⏎', false], ['c ⏎', true], ['c ra c', false], ['b … c', false]]) assert.equal(unsure(steps), want, steps);
  // Cả hàng chung một lời: Enter đưa tới ô giá rồi Tab sang ô phí vẫn là theo đà; bấm vào ô giá rồi Tab thì vẫn là hàng tự chọn.
  assert.equal(unsure('b Enter ⇥', 'fee-1'), true);
  assert.equal(unsure('c ⇥', 'fee-1'), false);
  assert.equal(unsure('c Enter'), true);
  assert.equal(unsure('c:fee-1 Enter', 'fee-1'), false);
  assert.equal(conTro.unsure(walk('b ⏎').state, rows, STOP), false, 'ở ô dừng rồi');
});

// Đặt lỗi vào từng vế của luật rồi tìm chuỗi phím ngắn nhất làm lộ lỗi đó: các chuỗi dưới đây bắt những lỗi mà các bài ở trên bỏ lọt. Câu trả lời nào cũng đã
// đối chiếu với spec, không phải chép lại điều luật đang làm. Giá chờ là chuyến bấm sau cùng, trừ khi ghi khác.
test('các chuỗi phím hiếm: mỗi dòng giữ một vế của luật', () => {
  const rare = cases => { for (const [steps, want, extra] of cases) all({ waiting: steps.split(' ').at(-1) }, [[steps, want, extra]]); };
  rare([   // hết hàng: ở cột phí cũng là ô dừng; số gõ dở ở ô dừng không biết của ai
    ['h:fee-1 Enter b', 'dừng'], ['dán:g-h:fee-1 e', 'dừng'], ['h Enter … d', 'dừng', { filled: 'h' }], ['c ⏎ g ⏎ ⏎ … b', '? d dừng'], ['h ⏎ … b ⏎ ⏎ ⏎ a', '? dừng e'],
    ['g ↓ … g ⏎ ?⏎ h', '? dừng h', { waiting: '' }], ['dừng h ↑ ?⏎ sai h ⇥ e', '? dừng h:fee-1'],
  ]);
  rare([   // Enter, ↓ ở một ô trống là giấy không có nó; ↑ tới một ô rồi rời đi thì chưa biết
    ['h f ↓ d', 'g', { filled: 'h' }], ['c ⏎ Enter d b', 'e', { filled: 'd' }], ['c ⏎ Enter f ↑ ↑ b', 'e', { filled: 'd f' }], ['c ⏎ b ↓ ↓ ra d Enter a', 'e', { filled: 'b' }],
    ['c ⏎ Enter ↑ ↑ ↓ a', '? d e f', { filled: 'e', todo: 'e' }], ['c ⏎ f ↑ ↑ Enter a', '? d e', { filled: 'f' }], ['d ⏎ b ⏎ ↓ ↓ ↓ ↓ a', '? d e f g'], ['g ↑ ra e', '? f g'],
    ['f ⇥ ⏎ Enter c', '? g h:fee-1'], ['e:fee-2 g:fee-1 ↓ g', '? e:fee-2 g:fee-1 h:fee-1'], ['b Tab f', '? b b:fee-1'], ['b ⏎ Enter ⏎', 'f', { filled: 'd', waiting: 'e' }],
    ['e', 'h', { filled: 'f', waiting: 'e g', todo: '' }],
  ]);
  rare([   // phí của hàng vừa gõ giá còn dở: chỉ mất khi đã gõ, đã bỏ qua, hay đã sang giá hàng dưới
    ['c ⇥ f ↑ ↑ b', '? c:fee-1 d', { filled: 'e f' }], ['c ⇥ ra c:fee-1 Enter a', 'd'], ['f ⇥ ⇧Tab ↓ e', 'g'], ['e ⇥ a', '? e:fee-1 f', { filled: 'e:fee-1', waiting: 'e a' }],
    ['e ⇥ e ?⏎ e', '? e:fee-1 f', { waiting: '' }], ['g ⇥ a:fee-2 h Enter h', '? a:fee-2 g:fee-1'], ['b ⇥ f ⏎ Enter d', '? b:fee-1 c h', { filled: 'c e f' }], ['b:fee-1 ⇥ h', 'b:fee-2', { filled: 'b:fee-1' }],
  ]);
  rare([   // gõ lại giá của chuyến ngay dưới lúc phí còn dở: hàng trên không có phí, hay chỉ ghé sửa
    ['c ⇥ d ?⏎ d', '? c:fee-1 d e', { filled: 'd', waiting: '' }], ['c ⇥ ra d ?⏎ ⏎ d ↓ a', '? c:fee-1 d f', { filled: 'd' }], ['c ⇥ d ?⏎ ghép:g b', '? c:fee-1 d e h', { filled: 'd' }],
  ]);
  rare([   // thêm một phí lúc cột giá còn dở thì về cột giá
    ['c ⏎ c:fee-1 ⏎ d Enter a', 'e'], ['d ⇥ e Tab ⏎ e', 'f'], ['a ⇥ ⏎ ⇥ d', '? b c'], ['dán:a-b g:fee-1 ⏎ c', 'd', { filled: 'h' }], ['dán:c-c ⇥ ⏎ ⏎ a', '? d e'],
  ]);
  rare([   // ba số liền nhau: trả lời hay rời ra giữa chừng thì đếm lại từ đầu
    ['b ⏎ d ⏎ ⏎ ⏎ a', 'g', { filled: 'd e' }], ['a:fee-2 ⇧Tab ⏎ ⏎ ⏎ a', 'd:fee-1'], ['a ⏎ d ⏎ c ⏎ e ⏎ ⏎ h', '? b g', { waiting: 'c h' }], ['c ⏎ b Enter ?⏎ … g', '? b f', { todo: '' }],
    ['h c ⇥ e ⏎ f ⏎ a', 'g', { waiting: 'a d' }],   // bấm xuống chuyến kế tiếp qua một giá chờ vẫn là gõ liền
  ]);
  rare([   // dán rồi gõ tiếp
    ['dán:b-d ⇥ a', '? c e'], ['dán:a-d:fee-1 ⏎ g', '? b:fee-1 e:fee-1'], ['dán:e-g ⏎ ⏎ ⏎ a', 'h'], ['b:fee-1 dán:f-h b', 'dừng'], ['f:fee-1 dán:a-c d', '? e f:fee-1', { filled: 'e' }],
    ['c ⏎ dán:c-e:fee-1 b', '? d f:fee-1', { filled: 'd' }], ['c ⇥ ghép:c,e:fee-1 b', 'd'], ['a ⏎ d ⏎ ghép:b,c,d,e h', 'f'], ['ghép:d,e:fee-1 ⏎ ⏎ e', '? e:fee-1 f:fee-1'],
  ]);
  rare([['b sai e', 'b'], ['c ⏎ ra ra b', 'd'], ['a ra', '']]);   // gõ sai thì số chưa vào ô; ra ngoài hai lần; đứng ở ngoài thì không có gì để trả lời
  // Không bao giờ đứng lại ở chính ô vừa trả lời: số gõ kế tiếp sẽ đè lên nó.
  const { sheet } = walk('b', { waiting: 'b' });
  assert.deepEqual(conTro.answered({ ...conTro.start(), at: at('b'), kind: 'waiting', flow: { open: [at('b')], fee: null, maybe: [], last: null } }, sheet), [at('c')]);
});

test('nhớ cả tháng: nút đếm sang tháng khác thì về được; tự đổi tháng rồi mới vào ô thì quên', () => {
  const old = (row, col) => at(row, col, '2026-11'), sheet = { rows: NAMES.map(name => row(name)), todo: false, kindOf: place => (place.month === M && place.row === 'b' ? 'waiting' : 'blank') };
  const typed = conTro.arrive(conTro.arrive(conTro.start(), old('c'), 'back', sheet), old('d'), 'on', sheet, true), back = state => conTro.answered(conTro.arrive(state, at('b'), 'back', sheet), sheet);
  assert.deepEqual(back(typed), [old('d')]);
  assert.deepEqual(back(conTro.leave(typed)), [at('c')]);
  assert.equal(answers('dán:c-d b', { waiting: 'b', state: conTro.leave(typed) }), 'e', 'tự đổi tháng rồi dán');
  assert.equal(answers('dán:c-d b', { waiting: 'b', state: typed, filled: 'c' }), '? d e', 'nút đếm sang tháng khác rồi dán ở đó');
  assert.equal(conTro.same(at('d'), old('d')), false);
  assert.equal(conTro.same(at('d'), at('d')), true);
  assert.equal(conTro.same(at('d'), at('d', 'fee-3')), false);
  assert.equal(conTro.same(null, null), true);
  assert.equal(conTro.same(null, STOP), false);
});

test('bấm chuột nhảy xa tới chỗ đang nhớ thì đếm lại từ đầu: số gõ ở hàng khác không tính vào ba số liền', () => {
  // Đang lọc: giá chuyến 1, Tab sang phí; bỏ lọc (chuyến 2, 3 hiện lại), ghé ô trống 7, gõ phí chuyến 1, rồi bấm xuống chuyến 4 gõ hai giá.
  const rows = [...'12345678'].map(name => ({ name, price: '23'.includes(name) ? 9000 : null, wait: name === '8' ? -8 : null, 'fee-1': null, 'fee-2': null }));
  const table = new Table(conTro, rows, true, ['price', 'fee-1', 'fee-2']);
  table.click(at('1')); table.type(9001); table.tab(1); table.outside(); table.unfilter();
  table.click(at('7')); table.click(at('1', 'fee-1')); table.type(9101); table.enter();
  table.click(at('4')); table.type(9004); table.enter(); table.type(9005); table.enter();
  table.click(at('8')); table.accept();
  assert.equal(table.at.row, null, 'hai giá thì chưa chắc: chuyến 7 vẫn là một chỗ có thể');
});

test('lọc Cần xử lý: hàng có con trỏ hay còn có thể là chỗ gõ dở thì chưa được ẩn', () => {
  const { state } = walk('c ⏎ g ⏎ b', { waiting: 'b' });
  for (const [month, name, want] of [[M, 'b', true], [M, 'd', true], [M, 'h', true], ['2026-11', 'd', false], [M, 'c', false]]) assert.equal(conTro.holds(state, month, name), want, name);
  assert.equal(conTro.holds(conTro.leave(state), M, 'd'), false, 'ra ngoài thì ẩn được: quay lại thì trang cho hàng đó hiện ra');
});

/* Một người gõ theo giấy, không nhìn màn. Mỗi tờ giấy (paper) biết số kế tiếp của nó là của ô nào (next); đang gõ phí của một chuyến thì then là ô sau hàng đó. Người gõ sang tờ
   khác (sửa, lấp, thêm phí, sang đoạn khác) rồi về, nhưng còn mấy số ở tờ đó, có về hay không, bỏ sót hay chỉ đi ngang qua thì do gieo ngẫu nhiên: trang chỉ thấy phím và chuột,
   nên luật phải đúng với mọi ý định. Vì vậy mỗi chỗ trang không thể biết đều có cả hai khả năng, trừ các chỗ đoán đã chọn (spec), ghi "đoán đã chọn" ngay tại dòng.
   Trả lời xong một giá chờ thì con trỏ phải ở next, hay ở ô dừng: số gõ ở đó chỉ được nêu ra. Cuối buổi ô nào cũng mang đúng số của nó, số sổ không nhận thì có nêu ra. Số nào cũng khác
   nhau; số âm là giá lạ nên đứng chờ. strict: người gõ đơn giản, chỉ xem, bỏ sót và trả lời, không gõ số ở chỗ khác: phải về đúng ô.
   Bảng làm như trang (so-khach-v7-gia-cho-ui.js), kể cả chỗ trang không làm gì khi con trỏ đứng sẵn ở ô đó. doubt, loose: hàng mà giấy có thể không có. Cột: một ô chữ bên trái
   Đơn giá, các cột phí riêng (nửa số buổi không có cột nào; sổ thật đang gõ thì năm sổ có bốn), rồi ô Khác: gõ phí ở đó phải qua khung. */
const TEXT = 'carrier', BOX = 'other_fee_vnd', FEES = ['fee-1', 'fee-2'], isNumber = col => col === 'price' || FEES.includes(col);
class Table {
  constructor(rule, rows, todo, cols) {
    Object.assign(this, { rule, todo, cols, state: rule.start(), picked: false, moves: 0, edit: null, lost: [], rows: rows.map(item => ({ ...item })) });
    this.kind = this.kind.bind(this);
    this.redraw();
  }
  get at() { return this.state.at; }
  get sheet() { return { rows: this.list(), todo: this.todo, kindOf: this.kind }; }
  item(place) { return this.rows.find(item => item.name === place?.row); }
  kind(place) {
    const item = this.item(place);
    if (place?.col === 'price' && item && item.wait !== null) return 'waiting';
    return !item || item[place.col] === null ? 'blank' : 'filled';
  }
  takes(place) { const item = this.item(place); return Boolean(item) && !item.doubt && (place.col === 'price' ? !item.readOnly : !item.old || item.price !== null); }
  // Đang lọc: hàng xong việc còn thấy tới lần bảng vẽ lại kế tiếp (lưu xong, hay người khác sửa sổ); hàng con trỏ còn giữ thì chưa ẩn.
  redraw() {
    const done = item => (item.price !== null || item.doubt || item.loose) && item.wait === null && !item.work;
    this.gone = new Set(this.rows.filter(item => this.todo && done(item) && !this.rule.holds(this.state, M, item.name)).map(item => item.name));
  }
  hidden(item) { return this.gone.has(item.name); }
  list() {
    return this.rows.map(item => ({ row: item.name, shown: !this.hidden(item), empty: item.price === null && !item.readOnly && !item.loose, waiting: item.wait !== null, work: item.work,
      doubt: item.doubt, loose: item.loose && item.price === null }));
  }
  unsure(place) { return this.rule.unsure(this.state, this.list(), place); }
  below(place) { const to = this.rule.below(this.list(), place, this.todo); return to.row === null && !isNumber(place.col) ? place : to; }   // ô chữ: hết hàng thì đứng yên
  onward(place, given = true) { return given && this.unsure(place) ? STOP : this.below(place); }
  // moveOn() của trang: trả lời một giá chờ xong mà có nhiều chỗ thì tới ô dừng.
  after(place, given) {
    const spots = this.state.kind === 'waiting' ? this.rule.answered(this.state, this.sheet, given) : [this.onward(place, given)];
    return this.back(spots);
  }
  back(spots) { return spots.length === 1 && (spots[0].row !== null || this.state.kind !== 'waiting') ? spots[0] : STOP; }   // qua hàng cuối của cột phí thì không ô nào nhận phím: cũng tới ô dừng
  // stand() và arrived() của trang. from: ô vừa rời mới được gõ một số. Con trỏ đứng sẵn ở ô đó thì trang chỉ xét khi vừa có số gõ (⇧Tab đóng ô đang mở).
  go(to, how, from = null) {
    const other = from && !(to && how === 'on');
    if (to && conTro.same(to, this.at) && !other) return;
    this.picked = how === 'back' || how === 'up' || this.picked && to?.row === this.at?.row;   // hàng do người gõ chọn, không phải Enter, Tab hay ↓ đưa tới
    if (to) this.gone.delete(to.row);   // con trỏ về một hàng đã ẩn thì hàng đó hiện lại
    if (other) this.state = this.rule.arrive(this.state, this.onward(from), 'on', this.sheet, true);
    this.state = to ? this.rule.arrive(this.state, to, how, this.sheet, Boolean(from) && !other) : this.rule.leave(this.state);
    this.moves += 1;
  }
  type(value) { this.edit = { value }; }
  // Rời hay Enter ở ô đang gõ: số vào sổ, đứng chờ, hay nêu ra. Trả về ô đó nếu vừa gõ một số. Xóa trắng (null) thì bỏ số chờ.
  commit() {
    const place = this.at, item = this.item(place), value = this.edit?.value;
    this.edit = null;
    if (value === undefined) return null;
    if (!isNumber(place.col)) { item[place.col] = value; return null; }   // chữ không phải là một số vừa gõ (begin của trang)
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
    this.go(this.after(place, from !== null), 'on', from);
  }
  accept() { const item = this.item(this.at); Object.assign(item, { price: item.wait, wait: null }); this.go(this.after(this.at, false), 'on'); }
  // Esc ở ô đang mở thì đóng ô; ở câu hỏi thì về chỗ đang gõ dở, nhiều chỗ thì tới ô dừng, chưa biết hay chính là ô này thì đứng yên.
  escape() {
    if (this.edit) { this.edit = null; return; }
    const spots = this.kind(this.at) === 'waiting' ? this.rule.places(this.state) : [];
    if (spots.length) this.go(this.back(spots), 'on');
  }
  // ⇧Tab ở ô đang mở: trình duyệt về chính ô đó trước, ⇧Tab nữa mới sang ô bên trái.
  tab(delta) {
    const { row: name, col } = this.at, open = delta < 0 && this.edit !== null && this.takes(this.at), from = this.commit();
    const to = open ? this.at : at(name, this.cols[this.cols.indexOf(col) + delta]);
    this.go(delta > 0 && from && this.unsure(from) ? STOP : to, delta > 0 ? 'on' : 'up', from);
  }
  arrow(way) { const name = this.rule.step(this.list(), this.at, way, this.todo); if (name !== null) this.go(at(name, this.at.col), way); return name !== null; }
  click(to) { this.go(to, 'back', this.commit()); this.edit = to.col !== BOX && this.takes(to) && this.kind(to) !== 'waiting' ? {} : null; }
  box(value) { this.item(this.at)[BOX] = value; }   // Enter hay bấm ở ô Khác: khung mở, gõ phí, Enter, Esc; con trỏ về đúng ô đó
  outside() { const from = this.commit(); if (this.at?.row !== null) this.go(null, 'back', from); }
  unfilter() { const from = this.commit(); this.go(null, 'back', from); this.todo = false; this.redraw(); }   // bấm nút lọc lần nữa: về đủ bảng, con trỏ ở nút
  count() {
    const from = this.commit(), list = this.rows.filter(item => item.wait !== null).map(item => item.name);
    if (from) this.go(null, 'back', from);
    if (!this.at) this.state = { ...this.state, at: STOP };   // ngoài bảng: như đang ở ô dừng, nên vẫn nhớ chỗ gõ dở
    this.go(at(list[((this.kind(this.at) === 'waiting' ? list.indexOf(this.at.row) : -1) + 1) % list.length]), 'back');
  }
  pastes(row) { const { readOnly, doubt, loose, old } = this.item(at(row)); return !readOnly && !doubt && !loose && !old; }   // trang chỉ dán vào chuyến web đã duyệt
  // Dán một cột số từ ô name xuống các hàng đang thấy. by: dán theo số container, trang không biết giấy tới đâu; 2 là cách một hàng một số.
  paste(name, col, values, by) {
    const rows = this.list().filter(item => item.shown).map(item => item.row), below = rows.slice(rows.indexOf(name)), order = below.filter((_, i) => i % (by || 1) === 0).slice(0, values.length);
    const took = order.filter(row => this.pastes(row));
    this.edit = null; this.go(at(name, col), 'back'); this.go(null, 'back');   // bấm vào ô rồi mới dán; khung xem lại mở ra thì con trỏ rời bảng
    this.state = this.rule.pasted(this.state, took.map(row => at(row, col)), by ? null : this.below(at(order.at(-1), col)), this.sheet);
    order.forEach((row, i) => { if (took.includes(row)) Object.assign(this.item(at(row)), col === 'price' ? { price: values[i], wait: null } : { [col]: values[i] }); });
    this.go(at(name, col), 'back');
    return { order, took };
  }
}

class Typist {
  constructor(number, rule, strict = false) {
    let seed = Math.imul(number, 0x9E3779B1);   // mulberry32: số nguyên 32 bit, không tràn, nên mỗi buổi là một dãy khác
    this.random = () => {
      let bits = seed = seed + 0x6D2B79F5 | 0;
      bits = Math.imul(bits ^ bits >>> 15, bits | 1);
      bits ^= bits + Math.imul(bits ^ bits >>> 7, bits | 61);
      return ((bits ^ bits >>> 14) >>> 0) / 4294967296;
    };
    this.todo = this.chance(.4);
    const rows = '12345678'.split('').map(name => {
      const odd = this.random(), doubt = odd < .05, loose = odd >= .05 && odd < .09, readOnly = odd >= .09 && odd < .12, full = !loose && !readOnly && this.chance(this.todo ? .15 : .3);
      return { name, price: full ? 9000 + Number(name) : null, wait: null, 'fee-1': this.chance(.15) ? 9100 + Number(name) : null, 'fee-2': null, doubt, loose, readOnly, old: !loose && this.chance(.1), work: readOnly || this.chance(doubt ? .7 : .2),
        [TEXT]: this.chance(.5) ? 9200 + Number(name) : null, [BOX]: null };
    });
    if (strict) for (const item of rows) Object.assign(item, { doubt: false, loose: false });
    this.cols = [TEXT, 'price', ...this.chance(.5) ? FEES : [], BOX];
    Object.assign(this, { strict, table: new Table(rule, rows, this.todo, this.cols), want: new Map(rows.map(item => [item.name, { ...item }])), papers: [], value: 0, named: [], log: [], answers: 0, stops: 0, streak: 0, led: [], seat: null, walked: false, skipped: false });
  }
  chance(share) { return this.random() < share; }
  pick(list) { return list[Math.floor(this.random() * list.length)]; }
  say(text) { this.log.push(text); }
  get paper() { return this.papers.at(-1); }
  get next() { return this.paper.next; }
  get here() { return conTro.same(this.table.at, this.next); }
  isBlank(place) { return place.row === null || this.want.get(place.row)[place.col] === null && (place.col !== 'price' || this.want.get(place.row).wait === null); }
  waits() { return [...this.want.values()].filter(own => own.wait !== null).map(own => own.name); }
  shown(test) { return this.table.list().filter(item => item.shown).map(item => item.row).filter(test); }
  // Người gõ đơn giản (strict) không đi bằng mũi tên từ ô from tới hàng name khi đường đó ngang qua chỗ gõ dở hay chuyến vừa bỏ qua, hay dừng ở một ô trống: ở đó trang cố ý không đoán.
  unclear(from, name) {
    if (!this.strict) return false;
    const { next, then } = this.paper, between = place => place && place.col === from.col && Math.min(from.row ?? 9, name) < (place.row ?? 9) && (place.row ?? 9) < Math.max(from.row ?? 9, name);
    // Đang lọc thì ↓ nhảy qua giá chờ: định xuống đó là đi lố.
    return this.skipped || between(next) || between(then) || [next, then].some(place => conTro.same(place, from)) || this.todo && name > (from.row ?? 9) && this.waits().includes(String(name));
  }
  opens(name) { const { doubt, readOnly } = this.want.get(name); return !doubt && !readOnly; }   // ô chữ, ô Khác của hàng này mở được
  // Theo đà tay: ô mà Enter đưa tới. Giá chờ thì số của nó gõ rồi, mắt sang hàng sau; hết hàng thì số dư, nếu có, không của chuyến nào.
  under(place) {
    let to = this.table.below(place);
    while (to.row !== null && to.col === 'price' && this.waits().includes(to.row)) to = this.table.below(to);
    return to.row === null ? STOP : to;
  }
  // Gõ theo hàng thì xong phí con trỏ không ở cột giá, không có đà: chuyến dưới đã có giá thì giấy có hay không có nó, chỉ người gõ biết.
  afterRow(place) { let to = this.under(place); while (to.row !== null && !this.isBlank(to) && this.chance(.5)) to = this.under(to); return to; }

  // ---- một số ----
  put(value = (this.table.at.col === 'price' && this.table.at.row !== null && this.chance(.35) ? -1 : 1) * ++this.value) {
    const place = this.table.at, own = this.want.get(place.row);
    this.table.type(value); this.walked = false; this.skipped = false;
    this.say(`${place.row ?? 'dừng'}${place.col === 'price' ? '' : `:${place.col}`}=${value}`);
    if (!this.table.takes(place)) { this.named.push(value); return; }
    if (place.col !== 'price') own[place.col] = value;
    else if (own.loose && own.price === null) own.wait = value;
    else { own.wait = value < 0 ? value : null; if (value > 0) own.price = value; }
  }
  // Số của ô này gõ xong rồi: tờ nào đang chờ gõ ở đó thì sang ô dưới.
  typed(place) {
    for (const paper of this.papers) {
      if (paper.then && conTro.same(paper.then, place)) paper.then = this.afterRow(place);
      if (!conTro.same(paper.next, place)) continue;
      const next = paper.then && place.col !== 'price' ? paper.then : this.under(place);
      Object.assign(paper, { next, then: null, fee: next.row === null && (place.col !== 'price' || place.row === null && paper.fee) });
    }
  }
  enter() { this.say('⏎'); this.table.enter(); }
  // Gõ số kế tiếp của tờ đang cầm, ở đúng ô của nó. half: chưa Enter mà đã bấm đi chỗ khác.
  typeNext(half = false) {
    const { table, paper } = this, place = paper.next, { row: name, col } = place, own = this.want.get(name), right = this.cols[this.cols.indexOf(col) + 1];
    // Hàng do phím đưa tới mà giấy có thể không có: số này của hàng đó hay của hàng sau thì trang không biết.
    const astray = Boolean(own) && !table.picked && (own.doubt || own.loose && own.price === null && col === 'price');
    const wasBlank = this.isBlank(place);
    // Ô ngay sau số này, đọc xuống hay đọc theo hàng: giá hàng dưới, phí bên phải, và nếu là phí thì cả phí hàng dưới.
    const below = [this.under(place), ...name !== null && col !== 'price' ? [this.under(at(name))] : []];
    this.count(this.led.some(led => conTro.same(led, place)) ? this.streak + 1 : 1, place); paper.fresh = false;
    if (name !== null) for (const each of this.papers) if (conTro.same(each.next, place)) each.weak = astray || each.weak && (!wasBlank || paper.then !== null);
    this.put();
    paper.left -= 1;
    const after = this.under(place), byRow = !half && !astray && name !== null && paper.left > 0;
    const then = byRow && col === 'price' && this.chance(.35) && (FEES.includes(right) || this.opens(name)) ? this.afterRow(at(name)) : null;
    if (then && (!this.strict || right === BOX || this.isBlank(after))) {
      this.typed(place); this.say('⇥'); table.tab(1);
      if (right === BOX) { if (table.takes(table.at) && this.chance(.7)) { table.box(++this.value); own[BOX] = this.value; this.say(`${name}:khung=${this.value}`); } if (this.chance(.4)) { this.say('↓'); table.arrow('down'); } }
      else Object.assign(paper, { next: at(name, right), then });
      Object.assign(this, { led: right === BOX ? below : [...below, at(name, right)], seat: table.at });
      return;
    }
    if (byRow && col === FEES[0] && this.chance(.4)) {
      const { then } = paper;
      this.typed(place); this.say('⇥'); table.tab(1); Object.assign(paper, { next: at(name, right), then });
      Object.assign(this, { led: [...below, at(name, right)], seat: table.at });
      return;
    }
    this.typed(place);
    if (astray) paper.next = this.chance(.5) ? after : this.under(after);
    paper.fee = (col !== 'price' || paper.fee && name === null) && paper.next.row === null;   // tờ phí mà hết hàng: số dư, nếu có, là một khoản phí
    if (!half) this.enter();
    Object.assign(this, { led: below, seat: table.at });
    if (paper.left > 0 || this.papers.length < 2) return null;
    this.papers.pop();
    return this.paper.lost ? this.comeBack() : null;
  }
  // Đã gõ hay dán streak số liền nhau, tới ô place. Đoán đã chọn: ba số liền nhau là giấy đã sang đó; chỗ gõ dở nằm trên đó, cùng cột, hay ở một cột phí khác
  // thì trang bỏ, muốn về thì người gõ tự tay về. weak: tờ mới bấm vào chứ chưa gõ, hay mới gõ đè lên số cũ, thì ở đâu trang cũng bỏ.
  count(streak, place) {
    Object.assign(this, { streak, led: [], seat: null });
    if (streak <= 2) return;
    const above = spot => spot && spot.col === place.col && spot.row !== null && Number(spot.row) < Number(place.row ?? 9);
    for (const paper of this.papers) {
      const { next, then, weak } = paper, otherFee = next.col !== 'price' && next.col !== place.col;
      if (!conTro.same(next, place) && (place.col === 'price' ? weak || above(next) || above(then) : next.col !== 'price' && (weak || above(next) || otherFee))) paper.lost = true;
    }
  }
  comeBack() {
    const { paper } = this;
    // Về một ô phí mà trang đã quên hàng đó: đoán đã chọn là sau phí ghé ngang chỉ có thể là chuyến còn trống kế dưới, chuyến đã có giá thì không.
    if (paper.lost) while (paper.then && !this.isBlank(paper.then)) paper.then = this.under(paper.then);
    paper.lost = false; this.say('[về]'); this.to(paper.next);
    return paper.next.row === null ? null : this.begin();
  }
  // Giấy không có chuyến này, hay chuyến này không có phí: Enter hay ↓, không gõ gì.
  skip() {
    const { table, paper } = this, { next: place } = paper, down = this.under(place), near = place.col === 'price' && this.waits().includes(this.table.below(place).row);
    if (place.row === null || paper.fresh || this.strict && (near || this.walked)) return;
    const known = conTro.places(table.state), knows = spot => known.some(item => conTro.same(item, spot));
    if (table.picked && !this.isBlank(place) && !knows(place)) return;   // đoán đã chọn: tự tay tới một ô đã có số mà trang không chờ số nào ở đó, rồi không gõ, là xem
    this.skipped = true; table.edit = null; if (this.walked) paper.weak = true;   // đi xem bằng mũi tên rồi về đây, đi tiếp: ngang qua, hay bỏ qua, trang không chắc
    this.walked = false;
    // Hàng cuối thì ↓ không đi đâu được: con trỏ còn ở đó, người gõ thấy, nên Enter.
    const down1 = this.chance(.5) && table.arrow('down');
    this.say(down1 ? '↓' : '⏎ trơn');
    if (!down1) { table.edit = table.takes(place) ? {} : null; table.enter(); }
    // Ngay dưới là giá chờ: xuống để trả lời nó, chứ chưa bỏ qua chuyến này, cũng có thể.
    if (near && this.chance(.5)) return;
    const to = table.at.row !== null && table.kind(table.at) !== 'waiting' ? table.at : down;
    if (knows(to)) paper.weak = true;   // ô tới nơi vốn đã là một chỗ trang nhớ vì chuyện khác: cũng không biết là bỏ qua hay ngang qua
    // Đoán đã chọn: Enter hay ↓ ở chỗ gõ dở mà không gõ gì là giấy không có chuyến đó, tờ nào đang chờ gõ ở đó cũng vậy.
    // Bỏ qua hàng cuối: chưa có số nào gõ ở ô dừng, trang chỉ biết nửa vời.
    for (const each of this.papers) {
      if (each.then && conTro.same(each.then, place)) each.then = to;
      if (conTro.same(each.next, place)) Object.assign(each, { next: each.then ?? to, then: null, weak: each.weak || !each.then && to.row === null, fee: place.col !== 'price' && !each.then && to.row === null });
    }
  }

  // ---- sang chỗ khác ----
  // Tự tay tới một ô: bấm chuột, hay ↑ ↓ trong cột. ↓ từ chỗ gõ dở là bỏ qua chuyến đó nên không dùng để đi chỗ khác.
  to(place, papers = this.papers) {
    const { table } = this;
    if (place.row !== null && table.hidden(table.item(place))) { this.say('[tắt lọc]'); table.unfilter(); this.todo = false; }   // hàng đã ẩn mà giấy còn số cho nó
    const from = table.at;
    if (conTro.same(from, place) && !table.edit?.value) return;
    if (!from) { this.say(`→${place.row ?? 'dừng'}${place.col === 'price' ? '' : `:${place.col}`}`); table.click(place); this.walked = false; return; }
    const row = item => (item.row === null ? 9 : Number(item.row)), up = row(place) < row(from), fresh = papers.some(paper => paper.fresh && conTro.same(paper.next, from)), cross = !this.walked && papers.some(({ next, then }) => conTro.same(next, from) || conTro.same(then, from));
    if (place.row !== null && from.col === place.col && !table.edit?.value && !fresh && (up || !cross) && !this.unclear(from, Number(place.row)) && this.chance(.3)) {
      table.edit = null; this.say(`${up ? '↑' : '↓'} tới ${place.row}`);
      while (!conTro.same(table.at, place) && table.arrow(up ? 'up' : 'down')) this.walked = true;
      if (conTro.same(table.at, place)) return;
    }
    this.say(`→${place.row ?? 'dừng'}${place.col === 'price' ? '' : `:${place.col}`}`); table.click(place); this.walked = false; this.skipped = false;
  }
  // Một tờ khác: sửa, lấp, thêm phí, hay giấy nhảy sang đoạn khác. Trang chỉ thấy bấm vào đó rồi gõ; còn mấy số thì chỉ người gõ biết.
  other() {
    const { table } = this, col = this.pick(this.cols.includes(FEES[0]) ? ['price', 'price', ...FEES] : ['price']);
    const free = name => { const place = at(name, col); return table.takes(place) && !this.waits().includes(name) && !conTro.same(place, table.at) && !this.papers.some(paper => conTro.same(paper.next, place)); };
    const name = this.pick(this.shown(free)), forever = this.chance(.3);
    if (!name) return null;
    const left = forever ? Infinity : this.pick([1, 1, 2, 3, 4]), { papers } = this;
    if (forever && this.chance(.5)) this.papers = [];
    this.papers = [...this.papers, { next: at(name, col), then: null, left, weak: true }];
    this.say(`[tờ khác, ${left} số]`); this.to(at(name, col), papers);
    return this.begin();
  }
  // Vừa bấm vào ô của tờ này. Ô còn trống thì có khi chưa gõ đã đi trả lời giá chờ; ô đã có số mà bấm vào không gõ thì là xem (đoán đã chọn), nên gõ luôn.
  begin() {
    if (this.isBlank(this.next) && this.chance(.3)) { this.paper.fresh = this.walked; return null; }   // mũi tên đưa tới: muốn bỏ đi thì bấm chuột, chứ đi tiếp bằng mũi tên là ngang qua
    const half = this.chance(.15);
    return this.typeNext(half) ?? (half ? this.leaveHalf() : null);
  }
  leaveHalf() { return this.answer(); }
  // Thôi tờ đang cầm, tự tay về tờ trước. Con trỏ đứng sẵn ở đó thì không phím nào cho trang biết, nên không đổi tờ kiểu ấy.
  back() { if (this.papers.length < 2 || conTro.same(this.table.at, this.papers.at(-2).next)) return null; this.papers.pop(); return this.comeBack(); }
  // Dán vài số từ một ô: gõ tiếp theo giấy, hay ghé một chỗ khác. by: dán theo số container, trang không biết giấy tới đâu.
  paste(name, col, by = 0) {
    const { table, paper } = this, place = at(name, col);
    if (!name || table.edit?.value || !table.pastes(name) || this.waits().includes(name)) return null;
    const mine = conTro.same(place, paper.next), values = Array.from({ length: 1 + Math.floor(this.random() * 3) }, () => ++this.value);
    const rows = this.shown(row => Number(row) >= Number(name)).filter((_, i) => i % (by || 1) === 0).slice(0, values.length);
    const { order, took } = table.paste(name, col, values, by), last = at(order.at(-1), col), gone = by ? took : order;   // hàng sổ không nhận thì số của nó cũng đã dán rồi
    this.walked = false;
    if (!by) this.count(rows.length, place);
    this.say(`${by ? `ghép ${order}` : `dán ${order[0]}…${order.at(-1)}`}${col === 'price' ? '' : `:${col}`}`);
    order.forEach((row, i) => { if (took.includes(row)) Object.assign(this.want.get(row), col === 'price' ? { price: values[i], wait: null } : { [col]: values[i] }); });
    const past = place => { let to = place; while (to && to.row !== null && to.col === col && gone.includes(to.row)) to = this.under(to); return to; };
    for (const each of this.papers) {
      each.then = past(each.then);
      if (conTro.same(past(each.next), each.next)) continue;
      // Đoán đã chọn: dán phí là ghé ngang. Giá kế tiếp của tờ này mà trang đã quên (ba số liền nhau ở chỗ khác) thì người gõ tự tay tới.
      if (each.then && !conTro.places(table.state).some(item => conTro.same(item, each.then))) each.lost = true;
      Object.assign(each, { next: each.then ?? past(each.next), then: null, fee: col !== 'price' && !each.then && past(each.next).row === null });
    }
    if (mine && !by && !(col !== 'price' && paper.next.col === 'price')) Object.assign(paper, { next: this.under(last), then: null, weak: false, fee: col !== 'price' && this.under(last).row === null });
    if (!by) Object.assign(this, { led: [this.under(last)], seat: table.at });
    return paper.lost ? this.comeBack() : null;
  }
  // Xem, không gõ số nào: số kế tiếp vẫn của tờ đang cầm.
  look() {
    const { table } = this, act = this.pick(['xem', 'xem', '↑', '↓', 'ra', 'chữ', 'khung', 'đếm', 'lố']);
    if (act === 'xem') {
      const col = this.pick(this.cols.filter(isNumber)), name = this.pick(this.shown(row => !this.waits().includes(row) && !conTro.same(at(row, col), table.at) && !(this.strict && this.isBlank(at(row, col)))));
      if (name) { this.say('[xem]'); this.to(at(name, col)); }
    } else if (act === 'lố') {
      // Bấm ↓ quá tay rồi ↑ về: số kế tiếp vẫn của ô vừa đứng.
      const from = table.at;
      if (this.strict || !from || from.row === null || table.edit?.value) return;
      table.edit = null;
      if (table.arrow('down')) { this.say('↓ lố, ↑'); table.arrow('up'); this.walked = true; if (!conTro.same(table.at, from)) table.click(from); }
    } else if (act === 'ra') { this.say('ra ngoài'); table.outside(); this.walked = false; }
    else if (act === '↑' || act === '↓') {
      if (!table.at || table.edit?.value) return;
      if (this.paper.fresh || act === '↓' && !this.walked && this.papers.some(({ next, then }) => conTro.same(next, table.at) || conTro.same(then, table.at))) return;
      if (this.strict) {
        const far = this.shown(row => (act === '↑' ? Number(row) < (table.at.row ?? 9) : Number(row) > (table.at.row ?? 9)) && !this.isBlank(at(row, table.at.col)) && !this.unclear(table.at, Number(row)));
        if (table.at.col !== 'price' || !far.length) return;
        const goal = this.pick(far); table.edit = null; this.say(`${act} tới ${goal}`);
        while (table.at.row !== goal && table.arrow(act === '↑' ? 'up' : 'down')) this.walked = true;
        return;
      }
      table.edit = null;
      for (let i = this.pick([1, 2, 3]); i > 0; i--) { this.say(act); if (!table.arrow(act === '↑' ? 'up' : 'down')) break; this.walked = true; }
    } else if (act === 'đếm') { if (this.waits().length) { this.say('đếm'); table.count(); this.walked = false; } }
    else {
      const name = this.pick(this.shown(row => this.opens(row)));
      if (!name) return;
      this.say(`${act} ${name}`); table.click(at(name, act === 'chữ' ? TEXT : BOX)); this.walked = false;
      if (act === 'khung') { if (table.takes(table.at) && this.chance(.8)) { table.box(++this.value); this.want.get(name)[BOX] = this.value; } return; }
      if (this.chance(.6)) { table.type(++this.value); this.want.get(name)[TEXT] = this.value; this.say('gõ chữ'); }
      if (this.chance(.3)) this.enter(); else if (this.chance(.5) && !(this.strict && this.paper.then?.row === name)) { this.say('⇥'); table.tab(1); }
    }
  }

  // ---- trả lời một giá chờ ----
  answer() {
    const { table } = this; this.led = [];
    for (let more = this.chance(.25) ? 1 : 0; ; more--) {
      // Giá lạ còn gõ dở thì chưa đứng chờ: bấm lại vào ô đó chỉ là dời dấu nháy, chưa có câu hỏi nào.
      const here = table.at, busy = Boolean(table.edit?.value), list = this.waits().filter(name => !busy || !conTro.same(here, at(name))), name = this.pick(list);
      if (!name) { this.say('ra ngoài'); table.outside(); return null; }
      const climb = !busy && !this.paper.fresh && here?.col === 'price' && (here.row === null || Number(name) < Number(here.row)) && !(this.strict && this.skipped), beside = here && !this.paper.fresh && this.cols.indexOf(here.col) > 1 && list.includes(here.row);
      if (busy || !(conTro.same(here, at(name)))) {
        if (climb && this.chance(.4)) { table.edit = null; this.say(`↑ tới ${name}`); while (table.at.row !== name) if (!table.arrow('up')) return this.fail('↑ không tới được giá chờ'); }
        else if (beside && this.chance(.6)) while (table.at.col !== 'price') { this.say('⇧⇥'); table.tab(-1); }
        else if (this.chance(.4)) { this.say('đếm'); table.count(); }
        else { this.say(`→${name}`); table.click(at(name)); }
      }
      this.walked = false;
      if (table.kind(table.at) !== 'waiting') return this.fail('không tới được giá chờ');
      if (more <= 0) break;
    }
    for (;;) {
      const place = table.at, own = this.want.get(place.row), near = String(Number(place.row) + 1), chain = this.waits().includes(near), act = this.pick(['Vẫn ghi', 'Vẫn ghi', 'gõ lại', 'gõ lại vẫn lạ', 'mở rồi đóng', 'xóa trắng', 'Esc']);
      this.answers += 1; this.say(`[${act}]`);
      if (act === 'Vẫn ghi') { Object.assign(own, { price: own.wait, wait: null }); table.accept(); }
      else if (act === 'Esc') table.escape();
      else {
        if (act === 'xóa trắng') { table.enter(); table.type(null); own.wait = null; } else if (act === 'mở rồi đóng') table.enter(); else this.put(act === 'gõ lại' ? ++this.value : -(++this.value));
        table.enter();
      }
      if (act !== 'Esc' && chain && conTro.same(table.at, at(near)) && this.next.row === null) continue;   // cột giá gõ hết rồi: trả lời một mạch
      return this.landed(chain);
    }
  }
  // Trả lời xong, số kế tiếp trên giấy là của next: con trỏ phải ở đó, hay ở ô dừng, nơi số gõ chỉ được nêu ra. Phí mà rơi vào ô giá thì bị hỏi vì quá nhỏ, nên cũng an toàn;
  // giá rơi vào ô phí thì ghi luôn, không ai hỏi.
  landed(chain) {
    const { table, next } = this, { at: place } = table, stop = conTro.same(place, STOP);
    if (conTro.same(place, next)) return null;
    if (stop && (!this.strict || chain)) {
      this.stops += 1;
      for (let i = this.pick([0, 0, 1, 2]); i > 0; i--) { this.put(++this.value); this.enter(); }
      return null;
    }
    return (this.strict ? conTro.same(place, this.paper.then) : (next.col !== 'price' || this.paper.fee) && place?.col === 'price') ? null : this.fail(`đáng lẽ ở ${where(next)}, con trỏ ở ${where(place)}`);
  }
  fail(why) { return `${why} | ${this.todo ? 'đang lọc' : 'bảng đủ'} | sẵn giá ${this.first} | ${this.log.join(' ')}`; }

  // Một buổi gõ: câu nói chỗ hỏng, không hỏng thì null.
  play() {
    const { table } = this, first = this.shown(name => this.isBlank(at(name)) && table.takes(at(name)));
    this.first = [...this.want.values()].filter(own => own.price !== null).map(own => own.name).join('');
    if (!first.length) return null;
    this.papers = [{ next: at(this.pick(first.slice(0, 3))), then: null, left: Infinity, weak: true }];
    this.to(this.next);
    if (this.strict) this.typeNext();
    for (let turn = 0; turn < 26; turn++) {
      if (this.chance(.6)) table.redraw();   // lưu nhanh hay chậm: người gõ không biết lúc nào bảng vẽ lại
      const { here, next } = this, busy = Boolean(table.edit?.value), own = this.want.get(next.row);
      if (!conTro.same(table.at, this.seat) && !this.led.some(({ row }) => row === table.at?.row)) this.led = [];   // đi xem chỗ khác rồi: không còn là gõ liền
      const lacks = next.row !== null && this.chance(next.col !== 'price' ? .3 : own.loose ? .8 : own.doubt || own.price !== null ? .5 : .15);
      let why = null;
      if (here && !busy && this.chance(.5)) {
        const half = !lacks && this.chance(.15);
        if (lacks) this.skip(); else why = this.typeNext(half) ?? (half ? this.leaveHalf() : null);
      }
      else if (this.waits().length && this.chance(.5)) why = this.answer();
      else if (this.chance(.25)) { if (this.strict) { if (here && !busy && next.col === 'price') why = this.paste(next.row, 'price'); } else if (this.chance(.3)) why = this.paste(here ? next.row : this.pick(this.shown(() => true)), here ? next.col : this.pick(this.cols.filter(isNumber)), this.chance(.2) ? this.pick([1, 2]) : 0); else why = this.other(); }
      else if (this.chance(.4)) this.look();
      else if (this.chance(.15)) why = this.back();
      else this.to(this.next);
      if (why) return why;
    }
    table.commit();
    for (const item of table.rows) for (const key of ['wait', 'price', ...FEES, TEXT, BOX]) {
      const mine = this.want.get(item.name)[key];
      if (item[key] !== mine) return this.fail(`chuyến ${item.name} ${key} mang ${item[key]}, người gõ muốn ${mine}`);
    }
    return String(table.lost) === String(this.named) ? null : this.fail(`nêu ra ${table.lost}, đáng lẽ ${this.named}`);
  }
}
const where = place => (!place ? 'ngoài bảng' : `${place.row === null ? 'ô dừng' : `chuyến ${place.row}`}${place.col === 'price' ? '' : ` ${place.col}`}`);
/** Chạy tới buổi sai đầu tiên. stops: trong các lần trả lời, bao nhiêu phần tới ô dừng. */
function play(sessions, strict) {
  let answers = 0, stops = 0;
  for (let i = 1; i <= sessions; i++) {
    const typist = new Typist(i, conTro, strict), why = typist.play();
    if (why) return { wrong: `buổi ${i}: ${why}` };
    answers += typist.answers; stops += typist.stops;
  }
  return { wrong: null, stops: stops / answers };
}

test('20.000 buổi gõ theo giấy, đủ mọi thói quen: không số nào vào nhầm chuyến, trả lời xong con trỏ ở ô của số kế tiếp hay ở ô dừng', () => {
  const { wrong, stops } = play(20000, false);
  assert.equal(wrong, null);
  assert.ok(stops < .55, `${stops} số lần trả lời tới ô dừng: người gõ này rẽ ngang liên tục nên khoảng một nửa là đúng, nhiều hơn là trang dừng cho chắc`);
});

test('10.000 buổi gõ đơn giản: trả lời xong luôn về đúng ô, chỉ tới ô dừng khi ngay dưới cũng là giá chờ', () => {
  const { wrong, stops } = play(10000, true);
  assert.equal(wrong, null);
  assert.ok(stops < .06, `${stops} số lần trả lời tới ô dừng`);
});
