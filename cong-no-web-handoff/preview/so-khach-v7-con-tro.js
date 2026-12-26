// @ts-check
/* Luật con trỏ khi gõ giá (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md mục "Con trỏ sau khi trả lời"). Một câu: trả lời một
   giá chờ xong, con trỏ về chỗ đang gõ dở, ô mà số kế tiếp trên giấy sẽ vào. Người gõ nhìn giấy, không nhìn màn: sai một ô là giá gõ sau vào
   nhầm chuyến. Hàm thuần, không đụng trang: test-so-khach-v7-con-tro.js cho một người gõ theo giấy chạy đúng các hàm này. */
const SoKhachV7ConTro = (() => {
  'use strict';
  /** Một chỗ đứng: tháng, khóa hàng ("trip-11") và cột ('price' là Đơn giá). row null là đã qua hàng cuối: ở cột giá là ô dừng (ô Đơn giá của
   * dòng tổng), ở cột phí thì không ô nào cả. @typedef {{ month: string, row: string | null, col: string }} Place */
  /** Một hàng của bảng, theo thứ tự trên màn. shown: đang thấy; empty: sổ chưa có giá; waiting: có giá chờ; work: còn việc khác ngoài giá.
   * doubt: tờ giấy có thể không có hàng này (chuyến chờ kiểm, đã loại, vừa bị người khác xóa); loose: dòng phí lẻ, giấy không có giá của nó.
   * @typedef {{ row: string, shown: boolean, empty: boolean, waiting: boolean, work: boolean, doubt?: boolean, loose?: boolean }} Row */
  /** Một ô lúc này: sổ chưa có số, đang có giá chờ, hay sổ đã có số. @typedef {'blank' | 'waiting' | 'filled'} Kind */
  /** at: ô đang đứng; kind: ô đó lúc vừa tới; chosen: hàng đó do chính người gõ chọn (chuột, ↑, ⇧Tab), không phải Enter, Tab hay ↓ đưa
   * tới; run: tới bằng Enter hay Tab ngay sau khi gõ một số (về lại chỗ gõ dở thì không tính); work: chỗ đang gõ dở; idle: chỗ đó mới bấm vào,
   * chưa gõ gì; rest: các chỗ khác còn bỏ dở, mới nhất ở cuối; back: ở ô này trả lời xong hay Esc thì về đây.
   * @typedef {{ at: Place | null, kind: Kind | null, chosen: boolean, run: boolean, work: Place | null, idle: boolean, rest: Place[], back: Place | null }} State */

  /** @returns {State} */
  const start = () => ({ at: null, kind: null, chosen: false, run: false, work: null, idle: false, rest: [], back: null });
  /** @param {Place | null} a @param {Place | null} b */
  const same = (a, b) => a === b || (!!a && !!b && a.month === b.month && a.row === b.row && a.col === b.col);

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
  const below = (rows, from, todo = false) => (from.row === null ? from : { ...from, row: step(rows, from, 'enter', todo) });
  /** Vừa gõ theo đà một số ở hàng mà giấy có thể không có: số đó của hàng này hay của hàng sau thì trang không biết, nên con trỏ tới ô dừng, các số
   * gõ tiếp cũng chỉ được nêu ra. Đi tiếp hay bỏ qua hàng đó đều là đoán, đoán sai thì mọi giá sau lệch một chuyến. Người gõ tự chọn hàng đó thì
   * biết: đi tiếp như thường. @param {State} state @param {Row[]} rows @param {Place} from */
  const unsure = (state, rows, from) => !state.chosen && rows.some(item => item.row === from.row && (item.doubt === true || item.loose === true && from.col === 'price'));

  /** Con trỏ vừa tới một ô. how: 'on' là Enter, Tab hay trang tự đưa tới; 'down' là ↓; 'up' là ↑; 'back' là chuột, nút đếm, Shift+Tab.
   * typed: ô vừa rời có gõ một số. Rời ô còn số gõ dở bằng cách khác thì trang gọi hai lần: như Enter ('on', typed), rồi mới đi.
   * Chỗ đang gõ dở dời đi khi: gõ một số ở chính nó, ở một ô còn trống, hay hai số liền nhau (gõ lại cả cột); đi tiếp từ nó bằng Enter, Tab, ↓;
   * bấm vào một ô còn trống. Xem hay sửa một ô đã có số thì nó ở yên.
   * @param {State} state @param {Place} to @param {'on' | 'down' | 'up' | 'back'} how @param {(place: Place) => Kind} kindOf @param {boolean} [typed] @returns {State} */
  function arrive(state, to, how, kindOf, typed = false) {
    const from = state.at || state.work?.month === to.month ? state : start();   // ra ngoài rồi vào lại ở tháng khác: quên chỗ cũ
    const { at } = from, kind = kindOf(to), own = !!at && same(at, from.work);
    let { work, idle, rest } = from;
    // Đang gõ dở cột giá thì ô phí, ô chữ không giành chỗ: phí lạc vào ô giá còn bị hỏi vì quá nhỏ, giá lạc vào ô phí thì ghi luôn không ai hỏi.
    const takes = (/** @type {Place} */ place) => place.col === 'price' || work?.col !== 'price' || work.row === null;
    const take = (/** @type {Place} */ place) => { if (same(work, place)) return; if (work && !idle) rest = [...rest, work]; work = place; idle = true; };
    const done = (/** @type {Place | null} */ place) => { rest = rest.filter(item => !same(item, place)); };
    if (typed && at) {
      done(at);
      if (own || from.run || from.kind === 'blank' && takes(at)) {
        take(at); idle = false;
        if (from.run && at.col === 'price') rest = rest.filter(item => item.col === 'price');   // gõ hai giá liền là đang gõ cột giá: quên các ô phí bỏ dở
        // Vừa lấp xong một đoạn bỏ sót (ô kế đã có số) thì trở lại chỗ bỏ dở gần nhất.
        work = from.kind === 'blank' && kind !== 'blank' && at.col === to.col && rest.pop() || to;
      }
    } else if (own && (how === 'on' || how === 'down')) work = to;
    if (work ? how === 'back' && kind === 'blank' && takes(to) : kind !== 'filled') take(to);
    done(work);
    if (work?.row === null) idle = false;   // ô dừng thì lúc nào cũng nhớ: về đó không đè số nào
    const chosen = how === 'back' || how === 'up' || from.chosen && at?.month === to.month && at.row === to.row;
    return { at: to, kind, chosen, run: typed && (own || !same(to, from.work)), work, idle, rest, back: kind === 'waiting' && how !== 'on' && work && !same(work, to) ? work : null };
  }
  /** Con trỏ ra khỏi bảng: chỗ đang gõ dở vẫn nhớ. @param {State} state @returns {State} */
  const leave = state => ({ ...state, at: null, kind: null, run: false, back: null });
  /** Vừa dán cả cột số: các số kế tiếp trên giấy đã vào sổ, chỗ đang gõ dở không còn đúng. @param {State} state @returns {State} */
  const forget = state => ({ ...state, work: null, idle: false, rest: [], back: null });
  /** Trả lời xong (Vẫn ghi, hay Enter ở ô đang sửa) thì tới đâu. next: chỗ Enter đưa tới. Quay lại thì về chỗ đang gõ dở; đi xuôi tới thì xuống
   * hàng dưới, trừ khi hàng dưới đã có số mà chỗ đang gõ dở ở nơi khác. typed: vừa gõ lại chứ không phải Vẫn ghi; đang gõ lại cả cột thì cứ xuống.
   * Chỗ đó không còn thì trang đưa tới ô dừng: số gõ tiếp là của chuyến vừa mất, không được vào chuyến khác.
   * @param {State} state @param {Place} next @param {(place: Place) => Kind} kindOf @param {boolean} [typed] @returns {Place} */
  function answered(state, next, kindOf, typed = false) {
    if (state.back) return state.back;
    const away = state.kind === 'waiting' && state.work && !same(state.work, state.at) && !(typed && state.run);
    return away && state.work && kindOf(next) === 'filled' ? state.work : next;
  }
  /** Hàng này đang được con trỏ hay chỗ đang gõ dở dùng tới: lọc Cần xử lý chưa được ẩn nó.
   * @param {State} state @param {string} month @param {string} row */
  const holds = (state, month, row) => !!state.at && [state.at, state.work].some(place => place?.month === month && place.row === row);

  return { start, same, step, below, unsure, arrive, leave, forget, answered, holds };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7ConTro;
