// @ts-check
/* Luật con trỏ khi gõ giá (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md mục "Con trỏ sau khi trả lời"). Một câu: trả lời một
   giá chờ xong, con trỏ về chỗ đang gõ dở, ô mà số kế tiếp trên giấy sẽ vào. Người gõ nhìn giấy, không nhìn màn: sai một ô là giá gõ sau vào
   nhầm chuyến. Hàm thuần, không đụng trang: test-so-khach-v7-con-tro.js cho một người gõ theo giấy chạy đúng các hàm này. */
const SoKhachV7ConTro = (() => {
  'use strict';
  /** Một chỗ đứng: tháng, khóa hàng ("trip-11") và cột ('price' là Đơn giá). row null là đã qua hàng cuối: ở cột giá là ô dừng (ô Đơn giá của
   * dòng tổng), ở cột phí thì không ô nào cả. @typedef {{ month: string, row: string | null, col: string }} Place */
  /** Một hàng của bảng, theo thứ tự trên màn. shown: đang thấy; empty: sổ chưa có giá; waiting: có giá chờ, hay giá vừa dán còn đang ghi; work: còn việc khác ngoài giá.
   * doubt: tờ giấy có thể không có hàng này (chuyến chờ kiểm, đã loại, vừa được duyệt mà màn chưa vẽ, vừa bị người khác xóa); loose: dòng phí lẻ, giấy không có giá của nó.
   * @typedef {{ row: string, shown: boolean, empty: boolean, waiting: boolean, work: boolean, doubt?: boolean, loose?: boolean }} Row */
  /** Một ô lúc này: sổ chưa có số, đang có giá chờ, hay sổ đã có số. @typedef {'blank' | 'waiting' | 'filled'} Kind */
  /** at: ô đang đứng; kind: ô đó lúc vừa tới; chosen: hàng đó do chính người gõ chọn (chuột, ↑, ⇧Tab), không phải Enter, Tab hay ↓ đưa
   * tới; run: tới bằng Enter hay Tab ngay sau khi gõ một số (ghé sửa rồi về lại chỗ gõ dở thì không tính); work: chỗ đang gõ dở; then: work là ô phí mà Tab từ
   * giá vừa gõ đưa tới, xong phí của hàng đó thì số kế tiếp trên giấy là của ô then, thường là giá chuyến sau; idle: chỗ đó mới bấm vào, chưa gõ gì; rest: các
   * chỗ khác còn bỏ dở, mới nhất ở cuối.
   * @typedef {{ at: Place | null, kind: Kind | null, chosen: boolean, run: boolean, work: Place | null, then: Place | null, idle: boolean, rest: Place[] }} State */
  /** kindOf: ô đó lúc này ra sao; under: Enter ở ô đó thì xuống ô nào. @typedef {(place: Place) => Kind} KindOf @typedef {(place: Place) => Place} Under */

  /** @returns {State} */
  const start = () => ({ at: null, kind: null, chosen: false, run: false, work: null, then: null, idle: false, rest: [] });
  /** @param {Place | null} a @param {Place | null} b */
  const same = (a, b) => a === b || (!!a && !!b && a.month === b.month && a.row === b.row && a.col === b.col);
  /** Ô mà đứng ở đó gõ số là số vào luôn: Đơn giá và các cột phụ phí riêng. Ô Khác, ô chữ thì phải mở ra trước, gõ thẳng là mất số: không bao giờ là chỗ
   * đang gõ dở. @param {Place} place */
  const direct = ({ col }) => /^(price$|domestic$|fee)/.test(col);
  /** Cột giá còn dở: chỗ đang gõ dở là một ô giá, hay là ô phí mà xong hàng đó thì tới một ô giá. @param {Pick<State, 'work' | 'then'>} state */
  const pricing = ({ work, then }) => { const open = then ?? work; return open?.col === 'price' && open.row !== null; };

  /** Hàng kế tiếp cùng cột theo phím Enter, ↓ hay ↑; null khi hết hàng. todo: đang lọc Cần xử lý. Lúc lọc, giá chờ được coi như đã ghi: đi
   * xuống thì bỏ qua hàng chỉ còn hiện vì nó, Enter ở cột giá thì bỏ qua mọi chuyến đã có giá.
   * @param {Row[]} rows @param {Place} from @param {'enter' | 'down' | 'up'} way @param {boolean} [todo] @returns {string | null} */
  function step(rows, from, way, todo = false) {
    const delta = way === 'up' ? -1 : 1, at = from.row === null ? rows.length : rows.findIndex(item => item.row === from.row);
    if (at < 0) return null;
    for (const item of delta < 0 ? rows.slice(0, at).reverse() : rows.slice(at + 1)) {
      if (!item.shown) continue;
      if (todo && way !== 'up' && item.waiting && !item.work) continue;
      if (todo && way === 'enter' && from.col === 'price' && (item.waiting || !item.empty)) continue;
      return item.row;
    }
    return null;
  }
  /** Enter đưa con trỏ tới đâu. Hết hàng thì qua hàng cuối rồi đứng đó. @param {Row[]} rows @param {Place} from @param {boolean} [todo] @returns {Place} */
  const below = (rows, from, todo = false) => ({ ...from, row: step(rows, from, 'enter', todo) });
  /** Vừa gõ theo đà một số ở hàng mà giấy có thể không có: số đó của hàng này hay của hàng sau thì trang không biết, nên con trỏ tới ô dừng, các số
   * gõ tiếp cũng chỉ được nêu ra. Đi tiếp hay bỏ qua hàng đó đều là đoán, đoán sai thì mọi giá sau lệch một chuyến. Người gõ tự chọn hàng đó thì
   * biết: đi tiếp như thường. @param {State} state @param {Row[]} rows @param {Place} from */
  const unsure = (state, rows, from) => !state.chosen && rows.some(item => item.row === from.row && (item.doubt === true || item.loose === true && from.col === 'price'));

  /** Vừa gõ, dán hay bỏ sót một ô còn trống, ô ngay sau là to: số kế tiếp trên giấy là của ô nào. Giá chờ là số đã gõ rồi nên giấy qua nó luôn. Sau đó
   * còn trống (hay hết hàng) thì là ô đó; đã có số là vừa xong một đoạn bỏ sót: trở lại chỗ bỏ dở gần nhất, bớt khỏi rest. null: không còn chỗ nào trống.
   * @param {Place} to @param {Place[]} rest @param {KindOf} kindOf @param {Under} under @returns {Place | null} */
  function follow(to, rest, kindOf, under) {
    let place = to;
    while (place.row !== null && kindOf(place) === 'waiting') place = under(place);
    return kindOf(place) === 'blank' ? place : rest.pop() || null;
  }

  /** Con trỏ vừa tới một ô. how: 'on' là Enter, Tab hay trang tự đưa tới; 'down' là ↓; 'up' là ↑; 'back' là chuột, nút đếm, Shift+Tab.
   * typed: ô vừa rời có gõ một số. Rời ô còn số gõ dở bằng cách khác thì trang gọi hai lần: như Enter ('on', typed), rồi mới đi.
   * Chỗ đang gõ dở dời đi khi: gõ một số ở chính nó, ở một ô còn trống, hay hai số liền nhau (gõ lại cả cột); bỏ sót nó bằng Enter, ↓, không gõ gì;
   * bấm vào một ô còn trống. Xem hay sửa một ô đã có số thì nó ở yên. Bỏ sót mà không còn chỗ nào trống cũng vậy: số gõ tiếp ở ô dưới là đè giá của ô đó.
   * Gõ theo hàng (giá, Tab, phụ phí) mà xong hàng thì nó là giá kế tiếp, như Enter ngay ở ô giá, dù con trỏ đang ở ô phí của hàng dưới. Tab tới ô Khác là xong hàng.
   * @param {State} state @param {Place} to @param {'on' | 'down' | 'up' | 'back'} how @param {KindOf} kindOf @param {Under} under @param {boolean} [typed] @returns {State} */
  function arrive(state, to, how, kindOf, under, typed = false) {
    const from = state.at || state.work?.month === to.month ? state : start();   // ra ngoài rồi vào lại ở tháng khác: quên chỗ cũ
    const { at } = from, kind = kindOf(to), own = !!at && same(at, from.work);
    let { work, then, idle } = from, rest = [...from.rest];
    const inRow = (/** @type {Place} */ place) => !!then && place.row === work?.row && place.col !== 'price';   // ô phí của hàng đang gõ phí
    // Đang gõ dở cột giá thì ô phí, ô chữ không giành chỗ, gõ mấy số ở đó cũng vậy: phí lạc vào ô giá còn bị hỏi vì quá nhỏ, giá lạc vào ô phí thì ghi luôn.
    const takes = (/** @type {Place} */ place) => direct(place) && (place.col === 'price' || inRow(place) || !pricing({ work, then }));
    const take = (/** @type {Place} */ place) => {   // từ nay gõ ở đây; chỗ cũ đang gõ dở mà còn trống thì nhớ để trở lại
      if (same(work, place)) return;
      if (!inRow(place)) {
        const left = then ?? work;
        if (left && !idle && kindOf(left) === 'blank') rest = [...rest, left];
        then = null; idle = true;
      }
      work = place;
    };
    const done = (/** @type {Place | null} */ place) => { rest = rest.filter(item => !same(item, place)); };
    // Số vừa gõ là gõ tiếp theo giấy, không phải ghé sửa một ô. Gõ lại một giá chờ lúc cột giá còn dở là trả lời nó.
    const took = typed && !!at && (own || takes(at) && (from.kind === 'blank' || from.run && !(from.kind === 'waiting' && pricing(from))));
    if (took && at) { take(at); idle = false; } else if (typed && then && at?.col !== 'price') { work = then; then = null; }   // gõ phí ở hàng khác: phí của hàng đang gõ coi như xong
    if (typed && from.run && at?.col === 'price') { rest = rest.filter(item => item.col === 'price'); idle = false; }   // gõ hai giá liền là đang gõ cột giá: quên các ô phí bỏ dở
    if (typed) done(at);
    // Vừa gõ ở chỗ đó, hay bỏ sót nó: giấy sang ô sau. Tab mà chưa gõ giá thì chưa phải bỏ sót: giá của chuyến đó còn chờ gõ.
    if (at && (took || own && (how === 'on' || how === 'down') && (then || takes(to)))) {
      const next = (/** @type {Place} */ place) => (from.kind === 'blank' ? follow(place, rest, kindOf, under) : place);
      const into = direct(to) ? to : under(at), across = into.row === at.row && into.col !== 'price';   // Tab tới ô Khác thì như Enter
      const after = across && at.col === 'price' ? next(under(at)) : into.col === 'price' ? null : then;
      if (after && !same(after, into)) [work, then] = across ? [into, after] : [after, null];
      else [work, then] = [(at.col === into.col ? next(into) : into) || (took ? into : work), null];
    }
    if (kind === 'blank' && (!work || how === 'back') && takes(to)) take(to);
    done(work);
    if (work?.row === null) idle = false;   // ô dừng thì lúc nào cũng nhớ: về đó không đè số nào
    const chosen = how === 'back' || how === 'up' || from.chosen && at?.row === to.row;
    const run = typed && (took || !same(to, from.work)) && from.kind !== 'waiting';   // gõ lại một giá chờ là trả lời nó, chưa phải gõ lại cả cột
    return { at: to, kind, chosen, run, work, then, idle, rest };
  }
  /** Con trỏ ra khỏi bảng: chỗ đang gõ dở vẫn nhớ. @param {State} state @returns {State} */
  const leave = state => ({ ...state, at: null, kind: null });
  /** Vừa dán một cột số vào các ô này. after: ô ngay sau các số đó; null khi ghép theo số container, không biết giấy tới đâu.
   * Dán vào ô còn trống hay vào đúng chỗ đang gõ dở là gõ tiếp theo giấy, nên số kế tiếp tính như lúc gõ (arrive). Chỉ dán đè số đã có, hay dán cột phí
   * lúc đang gõ dở cột giá, là việc ghé ngang: chỗ đang gõ dở ở yên. Ghép theo số container cũng vậy, trừ khi trùng chỗ đang gõ dở: giấy sang ô sau các số ấy.
   * @param {State} state @param {Place[]} places @param {Place | null} after @param {KindOf} kindOf lúc chưa dán @param {Under} under @returns {State} */
  function pasted(state, places, after, kindOf, under) {
    const [{ month, col }] = places, out = state.work?.month === month ? state : start(), { idle } = out, work = out.then ?? out.work;   // đang gõ phí của một hàng mà dán: hàng đó xong
    const blank = places.some(place => kindOf(place) === 'blank'), left = (/** @type {Place} */ item) => !places.some(place => same(place, item));
    const rest = out.rest.filter(left);
    if (work && left(work) && (!after || !blank || col !== 'price' && pricing(out))) return { ...out, work, then: null, rest };
    let to = after ?? work;
    if (!to) return out;
    while (!left(to)) to = under(to);
    const open = [...rest, ...work && left(work) && !idle && kindOf(work) === 'blank' ? [work] : []].filter(item => col !== 'price' || item.col === 'price');   // đang ở cột giá thì quên ô phí bỏ dở
    const now = (/** @type {Place} */ place) => (left(place) ? kindOf(place) : 'waiting');   // ô vừa dán: giấy qua nó luôn
    return { ...out, work: (blank || !after) && follow(to, open, now, under) || to, then: null, idle: false, rest: open };
  }
  /** Chỗ đang gõ dở ở một ô khác ô đang đứng. Esc ở câu hỏi mà vậy thì giá đó chờ tiếp, con trỏ về chỗ đó; không vậy thì đứng yên. @param {State} state */
  const away = state => !!state.work && !same(state.work, state.at);
  /** Trả lời xong (Vẫn ghi, hay Enter ở ô đang sửa) thì tới đâu. Ngay dưới cũng là giá chờ thì xuống đó, trả lời một mạch: mấy giá chờ liền nhau thường cùng một
   * cớ (giá đầu của sổ thiếu số 0 thì các giá đúng sau đó đều phải chờ), và Enter ở bảng nào cũng xuống. Không thì về chỗ đang gõ dở, tới giá chờ này bằng cách
   * nào cũng vậy: số kế tiếp trên giấy là của nó. Chưa biết chỗ nào, hay chính là ô này, thì xuống hàng dưới. Chỗ đó không còn thì trang đưa tới ô dừng: số gõ
   * tiếp là của chuyến vừa mất, không được vào chuyến khác. next: chỗ Enter đưa tới; near: hàng ngay dưới đang thấy, lúc lọc Cần xử lý thì Enter bỏ qua giá chờ
   * nên khác next. typed: vừa gõ lại chứ không phải Vẫn ghi.
   * @param {State} state @param {Place} next @param {Place} near @param {KindOf} kindOf @param {boolean} [typed] @returns {Place} */
  function answered(state, next, near, kindOf, typed = false) {
    const { work } = state;
    if (state.kind === 'waiting' && kindOf(near) === 'waiting') return near;
    if (!work || same(work, state.at) || state.kind !== 'waiting') return next;
    // Gõ lại hai giá liền nhau (run) mà cột giá không còn dở: đang gõ lại cả cột, cứ xuống.
    return typed && state.run && !pricing(state) ? next : work;
  }
  /** Hàng này đang được con trỏ hay chỗ đang gõ dở dùng tới: lọc Cần xử lý chưa được ẩn nó.
   * @param {State} state @param {string} month @param {string} row */
  const holds = (state, month, row) => !!state.at && [state.at, state.work].some(place => place?.month === month && place.row === row);

  return { start, same, direct, step, below, unsure, arrive, leave, pasted, away, answered, holds };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7ConTro;
