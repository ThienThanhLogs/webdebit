// @ts-check
/* Luật con trỏ khi gõ giá (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md mục "Con trỏ sau khi trả lời"). Một câu: trả lời một giá chờ xong,
   con trỏ về chỗ đang gõ dở; không chắc là ô nào thì tới ô dừng, số gõ ở đó chỉ được nêu ra, không vào chuyến nào.
   Người gõ nhìn giấy, không nhìn màn: sai một ô là giá gõ sau vào nhầm chuyến. Trang thì chỉ thấy phím và chuột, không thấy giấy, nên không đoán một ô mà nhớ
   mọi ô số kế tiếp có thể vào (places). Hàm thuần, không đụng trang: test-so-khach-v7-con-tro.js cho một người gõ theo giấy chạy đúng các hàm này. */
const SoKhachV7ConTro = (() => {
  'use strict';
  /** Một chỗ đứng: tháng, khóa hàng ("trip-11") và cột ('price' là Đơn giá). row null là đã qua hàng cuối: ở cột giá là ô dừng (ô Đơn giá của
   * dòng tổng), ở cột phí thì không ô nào cả. @typedef {{ month: string, row: string | null, col: string }} Place */
  /** Một hàng của bảng, theo thứ tự trên màn. shown: đang thấy; empty: sổ chưa có giá; waiting: có giá chờ, hay giá vừa dán còn đang ghi; work: còn việc khác ngoài giá.
   * doubt: tờ giấy có thể không có hàng này (chuyến chờ kiểm, đã loại, vừa được duyệt mà màn chưa vẽ, vừa bị người khác xóa); loose: dòng phí lẻ, giấy không có giá của nó.
   * @typedef {{ row: string, shown: boolean, empty: boolean, waiting: boolean, work: boolean, doubt?: boolean, loose?: boolean }} Row */
  /** Một ô lúc này: sổ chưa có số, đang có giá chờ, hay sổ đã có số. @typedef {'blank' | 'waiting' | 'filled'} Kind */
  /** Bảng lúc này. todo: đang lọc Cần xử lý. @typedef {{ rows: Row[], todo: boolean, kindOf: (place: Place) => Kind }} Sheet */
  /** Số kế tiếp trên giấy có thể vào ô nào. open: ô ngay sau một số đã gõ, mới nhất ở đầu: chỗ đang gõ dở, và các chỗ cũ khi người gõ nhảy sang đoạn khác.
   * fee: ô phí mà Tab từ giá vừa gõ đưa tới; gõ xong phí của hàng đó mới tới open. maybe: ô trống bấm vào hay đi tới mà chưa gõ gì, ô ngay sau một số sửa ở
   * chỗ khác, và ô dừng khi vừa gõ một số không biết của chuyến nào. last: ô ngay sau số vừa gõ.
   * @typedef {{ open: Place[], fee: Place | null, maybe: Place[], last: Place | null }} Flow */
  /** at: ô đang đứng; kind: ô đó lúc vừa tới; chosen: hàng đó do chính người gõ chọn (chuột, ↑, ⇧Tab), không phải Enter, Tab hay ↓ đưa tới; came: tới bằng gì,
   * over: ô vừa bỏ sót để đi tiếp; run: tới thẳng đây sau mấy số gõ liền nhau. @typedef {'on' | 'down' | 'up' | 'back'} How
   * past: chỗ đang gõ dở của các tháng khác (turn). @typedef {{ at: Place | null, kind: Kind | null, chosen: boolean, came: How, over: Place | null, run: number, flow: Flow,
   * past: Record<string, Flow> }} State */

  /** Đã gõ liền từng này số rồi gõ thêm một số nữa thì mới chắc là giấy đang ở đây, các chỗ có thể khác mới được bỏ. Hai số liền nhau còn có thể là hai chỗ sửa. */
  const SURE = 2;
  /** @returns {State} */
  const start = () => ({ at: null, kind: null, chosen: false, came: 'back', over: null, run: 0, flow: { open: [], fee: null, maybe: [], last: null }, past: {} });
  /** @param {Place | null} a @param {Place | null} b */
  const same = (a, b) => a === b || (!!a && !!b && a.month === b.month && a.row === b.row && a.col === b.col);
  /** @param {Place[]} list @param {Place | null} place */
  const has = (list, place) => list.some(item => same(item, place));
  /** Ô mà đứng ở đó gõ số là số vào luôn: Đơn giá và các cột phụ phí riêng. Ô Khác, ô chữ thì phải mở ra trước, gõ thẳng là mất số: không bao giờ là chỗ
   * đang gõ dở. @param {Place} place */
  const direct = ({ col }) => /^(price$|domestic$|fee)/.test(col);
  /** @param {Place} place */
  const isFee = place => direct(place) && place.col !== 'price';
  /** Khóa hàng là của cả sổ nên không cần so tháng. @param {Place} a @param {Place | null} b */
  const sameRow = (a, b) => a.row === b?.row;

  /** Hàng kế tiếp cùng cột theo phím Enter, ↓ hay ↑; null khi hết hàng. todo: đang lọc Cần xử lý. Lúc lọc, giá chờ được coi như đã ghi: đi
   * xuống thì bỏ qua hàng chỉ còn hiện vì nó, Enter ở cột giá thì bỏ qua mọi chuyến đã có giá.
   * @param {Row[]} rows @param {Place} from @param {'enter' | 'down' | 'up'} way @param {boolean} [todo] @returns {string | null} */
  function step(rows, from, way, todo) {
    const at = from.row === null ? rows.length : rows.findIndex(item => item.row === from.row);
    if (at < 0) return null;
    for (const item of way === 'up' ? rows.slice(0, at).reverse() : rows.slice(at + 1)) {
      if (!item.shown) continue;
      if (todo && way !== 'up' && item.waiting && !item.work) continue;
      if (todo && way === 'enter' && from.col === 'price' && (item.waiting || !item.empty)) continue;
      return item.row;
    }
    return null;
  }
  /** Enter đưa con trỏ tới đâu. Hết hàng thì qua hàng cuối rồi đứng đó. @param {Row[]} rows @param {Place} from @param {boolean} [todo] @returns {Place} */
  const below = (rows, from, todo) => ({ ...from, row: step(rows, from, 'enter', todo) });
  /** Vừa gõ theo đà một số ở hàng mà giấy có thể không có: số đó của hàng này hay của hàng sau thì trang không biết, nên con trỏ tới ô dừng, các số
   * gõ tiếp cũng chỉ được nêu ra. Đi tiếp hay bỏ qua hàng đó đều là đoán, đoán sai thì mọi giá sau lệch một chuyến. Người gõ tự chọn hàng đó thì
   * biết: đi tiếp như thường. @param {State} state @param {Row[]} rows @param {Place} from */
  const unsure = (state, rows, from) => !state.chosen && rows.some(item => item.row === from.row && (item.doubt === true || item.loose === true && from.col === 'price'));

  /** @param {Place[]} list @param {Place} place */
  const add = (list, place) => (has(list, place) ? list : [place, ...list]);
  /** Các ô mà số kế tiếp trên giấy có thể vào: một ô thì về đó, nhiều ô thì không chắc, không ô nào là chưa biết gì. @param {State} state @returns {Place[]} */
  const places = ({ flow: { open, fee, maybe } }) => maybe.reduce((list, place) => (has(list, place) ? list : [...list, place]), fee ? [fee] : open);
  /** Cột giá còn dở. @param {Sheet} sheet @param {Place[]} open */
  const pricing = ({ kindOf }, open) => open.some(place => place.col === 'price' && place.row !== null && kindOf(place) === 'blank');
  /** Ô kế dưới, bỏ qua giá chờ vì số của ô ấy đã gõ rồi; empty: ô còn trống kế dưới. Hết hàng thì là ô dừng, cột phí cũng vậy: ở đó không có ô nào nhận phím.
   * @param {Sheet} sheet @param {Place} from @param {boolean} [empty] @returns {Place} */
  function beneath({ rows, todo, kindOf }, from, empty = false) {
    let place = below(rows, from, todo);
    while (kindOf(place) === 'waiting' || empty && kindOf(place) === 'filled') place = below(rows, place, todo);
    return place.row === null ? { ...place, col: 'price' } : place;
  }
  /** place ở từ hàng của from trở xuống, cùng cột; ô dừng thì ở dưới mọi giá. @param {Row[]} rows @param {Place} place @param {Place} from */
  function under(rows, place, from) {
    const order = (/** @type {Place} */ { row }) => (row === null ? rows.length : rows.findIndex(item => item.row === row));
    return place.month === from.month && place.col === from.col && order(place) >= order(from);
  }

  /** Đang gõ phí ở here thì còn nhớ mọi ô giá có thể: giá rơi vào ô phí thì ghi luôn, không ai hỏi. @param {Place} here */
  const priceFrom = here => (/** @type {Place} */ place) => isFee(here) && place.col === 'price';
  /** Số của ô here xong rồi (gõ, dán, hay bỏ sót): số kế tiếp vào next. Các chỗ khác còn có thể thì giữ. sure: chắc là đang gõ ở đây, thì chỉ còn giữ chỗ ở dưới.
   * @param {Place[]} open @param {Place} here @param {Place} next @param {boolean} sure @param {Row[]} rows @returns {Place[]} */
  const goOn = (open, here, next, sure, rows) => add(open.filter(place => !same(place, here) && (!sure || under(rows, place, here) || priceFrom(here)(place))), next);

  /** Vừa gõ một số ở ô đang đứng, con trỏ tới to. @param {State} state @param {Place} here @param {Place} to @param {Sheet} sheet @returns {Flow} */
  function typedAt(state, here, to, sheet) {
    const { kind, run, flow } = state, { fee } = flow, { month } = here, { rows, kindOf } = sheet, stop = { month, row: null, col: 'price' };
    if (same(here, to) && here.row !== null) return flow;   // gõ sai, ô còn mở
    const rest = flow.maybe.filter(place => !same(place, here)), others = fee ? add(rest, fee) : rest;   // gõ ở chỗ khác lúc phí của một hàng còn dở
    // Gõ ở ô dừng, hay theo đà ở hàng giấy có thể không có: không biết giấy tới đâu.
    if (here.row === null || unsure(state, rows, here)) return { open: flow.open.filter(place => place.row === null || !same(place, here)), fee: null, maybe: add(others, stop), last: null };
    if (kind === 'waiting' && places(state).length) return flow;   // gõ lại một giá chờ là trả lời nó
    const tab = isFee(to) && sameRow(here, to), pending = here.col === 'price' && tab ? to : null;
    if (isFee(here) && sameRow(here, fee)) return { ...flow, fee: tab ? to : null, maybe: rest };
    const open = flow.open.length || !has(flow.maybe, here) ? flow.open : [here], mine = has(open, here), next = isFee(here) && tab ? to : beneath(sheet, here);
    const fixed = kind !== 'blank', on = run >= SURE && same(here, flow.last), sure = on && kindOf(next) === 'blank';
    const nexts = pending ? [next, beneath(sheet, here, true)] : [next];   // gõ theo hàng mà hàng dưới đã có giá: giấy có hàng đó không thì chưa biết
    if (!mine && !on) {
      // Thêm một phí lúc cột giá còn dở: về cột giá, vì phí rơi vào ô giá thì bị hỏi, giá rơi vào ô phí thì không. Mà cũng có thể là đang gõ theo hàng ở đó:
      // số kế tiếp là giá của chuyến còn trống ngay sau hàng ấy.
      if (isFee(here) && pricing(sheet, open)) {
        const row = beneath(sheet, { ...here, col: 'price' }, true);
        return { ...flow, fee: null, maybe: row.row === null || has(open, row) ? rest : add(rest, row), last: next };
      }
      // Gõ đè lên số đã có ở một chỗ khác: chỉ sửa một số đó, hay gõ lại từ đó, thì chưa biết.
      if (fixed) return { ...flow, fee: open.length ? null : pending, maybe: nexts.filter(place => !has(open, place)).reduce(add, others), last: next };
    }
    let list = nexts.reduce(add, goOn(open, here, next, sure, rows));
    if (mine && fixed && (others.some(isFee) || has(open, next))) list = add(list, here);   // phí của hàng trên chưa gõ mà gõ lại giá này: hàng trên không có phí, hay chỉ ghé sửa
    return { open: list, fee: pending, maybe: sure ? others.filter(priceFrom(here)) : others, last: next };
  }
  /** Bấm chuột, nút đếm hay ra ngoài từ một ô trống mà ↑ ↓ đưa tới, chưa gõ gì: có thể số kế tiếp là của ô đó. @param {State} state @returns {Flow} */
  function leftAt(state) {
    const { at, kind, came, flow } = state;
    if (!at || at.row === null || kind !== 'blank' || !direct(at) || has(places(state), at)) return flow;
    return came === 'up' || came === 'down' || !flow.open.length ? { ...flow, maybe: [at, ...flow.maybe] } : flow;
  }
  /** Con trỏ rời ô here sang to, không gõ gì. skip: Enter hay ↓ ở chỗ gõ dở, là bỏ sót chuyến đó: giấy không có nó.
   * @param {State} state @param {Place} here @param {Place} to @param {How} how @param {boolean} skip @param {Sheet} sheet @returns {Flow} */
  function movedOff(state, here, to, how, skip, sheet) {
    const { came, over, flow } = state, { open, fee, maybe } = flow;
    if (same(here, fee)) return how === 'on' || how === 'down' ? { ...flow, fee: isFee(to) && sameRow(here, to) ? to : null } : flow;   // hàng đó không có phí này
    if (skip) {
      // Xuống một giá chờ: bỏ sót here, hay chỉ xuống trả lời giá đó, thì chưa biết.
      if (sheet.kindOf(to) === 'waiting') return { ...flow, maybe: add(maybe, beneath(sheet, to)) };
      const goal = to.row === null ? { ...to, col: 'price' } : to;
      // Mũi tên đưa tới rồi đi tiếp, ô mới chỉ bấm vào, hay ô dưới cũng là một chỗ có thể: ngang qua, hay bỏ sót, thì chưa biết.
      if (came === 'down' || came === 'up' || has(places(state), goal) || !has(open, here) && places(state).length > 1) return { ...flow, maybe: add(maybe, goal) };
      return has(open, here) ? { ...flow, open: goOn(open, here, goal, false, sheet.rows) } : { ...flow, maybe: add(maybe.filter(place => !same(place, here)), goal) };
    }
    // ↑ về ô vừa bỏ sót: bỏ sót rồi đi lên, hay lúc nãy ↓ lố một hàng, thì chưa biết.
    if (how === 'up' && same(over, to)) return { ...flow, maybe: add(maybe, to) };
    return how === 'back' ? leftAt(state) : flow;
  }
  /** Con trỏ vừa tới to. ↑, ⇧Tab ngang qua chỗ gõ dở thì chưa phải là về đó. @param {Flow} flow @param {Place} to @param {How} how @param {Kind} kind @returns {Flow} */
  function reached(flow, to, how, kind) {
    const { open, fee, maybe } = flow;
    if (same(fee, to) || to.row === null && how !== 'back') return flow;   // trang đưa tới ô dừng là vì không chắc: chưa bỏ gì
    if (has(open, to)) return fee && how !== 'up' ? { ...flow, fee: null, maybe: kind === 'filled' ? add(maybe, fee) : maybe } : flow;   // sang giá hàng dưới: hàng trên không có phí
    return kind === 'blank' && how === 'back' && direct(to) ? { ...flow, maybe: add(maybe, to) } : flow;   // bấm vào một ô trống: có thể sắp gõ ở đó
  }

  /** Mỗi tháng một tờ giấy: đã rời bảng rồi sang tháng khác thì cất chỗ đang gõ dở của tháng đang giữ, lấy lại chỗ của tháng tới. Nút đếm dẫn sang tháng
   * khác thì con trỏ còn "đứng" ở ô dừng (at), vẫn giữ tờ cũ để trả lời xong về đó. @param {State} state @param {string} month @returns {State} */
  function turn(state, month) {
    const held = places(state);
    if (state.at || held.some(place => place.month === month)) return state;
    const { [month]: kept, ...past } = state.past;
    if (held.length) past[held[0].month] = state.flow;
    return { ...start(), past, flow: kept ?? start().flow };
  }

  /** Con trỏ vừa tới một ô. how: 'on' là Enter, Tab hay trang tự đưa tới; 'down' là ↓; 'up' là ↑ hay ⇧Tab; 'back' là chuột, nút đếm.
   * typed: ô vừa rời có gõ một số. Rời ô còn số gõ dở bằng cách khác thì trang gọi hai lần: như Enter ('on', typed), rồi mới đi.
   * @param {State} state @param {Place} to @param {How} how @param {Sheet} sheet @param {boolean} [typed] @returns {State} */
  function arrive(state, to, how, sheet, typed = false) {
    const from = turn(state, to.month), { at, flow } = from, kind = sheet.kindOf(to), stays = same(at, to), down = !!at && at.col === to.col;
    // Ô Khác không bao giờ là chỗ gõ dở: số gõ ngay trên nó vào khay, đi khỏi ô đó như chưa gõ gì, chỗ gõ dở ở yên.
    typed = typed && !(at?.col === 'other' && at.row !== null);
    const skip = !typed && down && from.kind !== 'waiting' && (how === 'on' || how === 'down') && (has(flow.open, at) || has(flow.maybe, at) || same(flow.fee, at));
    const now = !at ? flow : typed ? typedAt(from, at, to, sheet) : movedOff(from, at, to, how, skip, sheet);
    const on = same(at, flow.last) || same(at, flow.fee) ? from.run : 0;   // gõ liền: ô vừa gõ là ô ngay sau số trước, hay ô phí của hàng đó
    // Nhảy: tới một hàng khác mà không phải chuyến kế tiếp còn phải gõ giá (giá chờ thì số đã gõ rồi). Số đã đếm ở chỗ kia không theo sang.
    const jumped = !!at && at.row !== to.row && beneath(sheet, { ...at, col: 'price' }).row !== to.row;
    return {
      at: to, kind, flow: reached(now, to, how, kind),
      chosen: how === 'back' || how === 'up' || from.chosen && at?.row === to.row,
      // Enter không gõ gì cũng như ↓. Bỏ sót hẳn một ô, hay trả lời xong trang đưa về, thì là tới chỗ gõ dở chứ không phải ngang qua.
      came: typed || skip && !has(places(from), to) ? 'on' : how === 'on' && down && from.kind !== 'waiting' ? 'down' : how,
      over: skip ? at : how === 'up' ? from.over : null,
      run: typed && !stays ? (from.kind === 'waiting' ? 0 : on + 1) : sameRow(to, now.last) && !jumped ? from.run : 0,
      past: from.past,
    };
  }
  /** Con trỏ ra khỏi bảng: chỗ đang gõ dở vẫn nhớ. @param {State} state @returns {State} */
  const leave = state => ({ ...state, at: null, kind: null, run: 0, flow: leftAt(state) });

  /** Vừa dán một cột số vào các ô này: như gõ liền từng ấy số. after: ô ngay sau các số đó; null khi ghép theo số container, các dòng rải rác nên không biết giấy
   * tới đâu: chỗ gõ dở nào vừa được dán thì dời xuống ô kế chưa có trong lượt dán, còn lại ở yên. Dán cột phí lúc cột giá còn dở là việc ghé ngang.
   * @param {State} state @param {Place[]} list @param {Place | null} after @param {Sheet} sheet lúc chưa dán @returns {State} */
  function pasted(state, list, after, sheet) {
    const [first] = list, last = /** @type {Place} */ (list.at(-1)), { col } = first, { rows, todo, kindOf } = sheet;
    const past = (/** @type {Place} */ from) => {
      let place = from;
      while (has(list, place) || kindOf(place) === 'waiting') place = below(rows, place, todo);
      return place.row === null ? { ...place, col: 'price' } : place;
    };
    const once = (/** @type {Place[]} */ places) => places.reduce((list, place) => (has(list, place) ? list : [...list, place]), /** @type {Place[]} */ ([]));
    const moved = (/** @type {Place[]} */ places) => once(places.map(place => (has(list, place) ? past(place) : place)));
    const { fee, maybe } = state.flow;
    if (!after) return { ...state, flow: { ...state.flow, open: moved(state.flow.open), fee: has(list, fee) ? null : fee, maybe: moved(maybe) } };
    const flow = { ...state.flow, fee: null, maybe: (fee ? add(maybe, fee) : maybe).filter(place => !has(list, place)) };
    if (col !== 'price' && pricing(sheet, flow.open)) return { ...state, flow };
    const open = flow.open.filter(place => !(under(rows, place, first) && under(rows, last, place)));   // chỗ gõ dở nằm trong khoảng vừa dán thì đã qua
    const next = past(after), sure = list.length > SURE && kindOf(next) === 'blank';
    return { ...state, flow: { open: goOn(open, last, next, sure, rows), fee: null, maybe: sure ? flow.maybe.filter(priceFrom(first)) : flow.maybe, last: next } };
  }

  /** Trả lời xong (Vẫn ghi, hay Enter ở ô đang sửa) thì tới đâu: về chỗ đang gõ dở; nhiều ô là không chắc. Chưa biết chỗ nào, hay chính là ô này, thì xuống hàng
   * dưới. Ngay dưới cũng là giá chờ: cột giá gõ hết rồi thì xuống đó, trả lời một mạch, vì mấy giá chờ liền nhau thường cùng một cớ (giá đầu của sổ thiếu số 0
   * thì các giá đúng sau đó đều phải chờ); còn dở thì số kế tiếp là của giá chờ đó hay của chỗ gõ dở, không chắc. typed: vừa gõ lại chứ không phải Vẫn ghi.
   * @param {State} state @param {Sheet} sheet @param {boolean} [typed] @returns {Place[]} */
  function answered(state, sheet, typed) {
    const { at } = state;
    if (!at) return [];
    const next = below(sheet.rows, at, sheet.todo), near = below(sheet.rows.map(item => ({ ...item, shown: true })), at);   // near: hàng ngay dưới, đang lọc mà ẩn cũng tính
    const flow = typed ? typedAt(state, at, next, sheet) : state.flow, list = places({ ...state, flow });
    if (sheet.kindOf(near) === 'waiting') return flow.maybe.length || list.some(place => place.row !== null) ? add(list, near) : [near];
    return !list.length || list.length === 1 && same(list[0], at) ? [next] : list;
  }
  /** Hàng này đang được con trỏ hay chỗ đang gõ dở dùng tới: lọc Cần xử lý chưa được ẩn nó.
   * @param {State} state @param {string} month @param {string} row */
  const holds = (state, month, row) => !!state.at && [state.at, ...places(state)].some(place => place.month === month && place.row === row);

  return { start, same, direct, step, below, unsure, places, turn, arrive, leave, pasted, answered, holds };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7ConTro;
