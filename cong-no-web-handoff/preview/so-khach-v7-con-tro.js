// @ts-check
/* Luật con trỏ khi gõ giá (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md mục "Con trỏ sau khi trả lời"). Một câu: trả lời một
   giá chờ xong, con trỏ đứng đúng ô mà nó sẽ đứng nếu người gõ chưa từng quay lại. Sai một ô là giá gõ sau vào nhầm chuyến.
   Hàm thuần, không đụng trang: test-so-khach-v7-con-tro.js chạy đúng các hàm này trên hai bảng song song. */
const SoKhachV7ConTro = (() => {
  'use strict';
  /** Một chỗ đứng: tháng, khóa hàng ("trip-11") và cột ('price' là Đơn giá). row null là đã qua hàng cuối: ở cột giá là ô dừng (ô Đơn giá của
   * dòng tổng), ở cột phí thì không ô nào cả. @typedef {{ month: string, row: string | null, col: string }} Place */
  /** Một hàng của bảng, theo thứ tự trên màn. shown: đang thấy; empty: sổ chưa có giá; waiting: có giá chờ; work: còn việc khác ngoài giá.
   * @typedef {{ row: string, shown: boolean, empty: boolean, waiting: boolean, work: boolean }} Row */
  /** at: ô đang đứng; back: chỗ về khi trả lời xong; walk: ô đã rời lúc bắt đầu đi lên bằng ↑.
   * @typedef {{ at: Place | null, back: Place | null, walk: Place | null }} State */

  /** @returns {State} */
  const start = () => ({ at: null, back: null, walk: null });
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

  /** Con trỏ vừa tới một ô. how: 'up' là ↑; 'back' là chuột, nút đếm, Shift+Tab; 'on' là Enter, Tab, ↓ hay trang tự đưa về chỗ cũ.
   * waiting: ô vừa tới có giá chờ. left: ô vừa rời còn số gõ dở thì là chỗ Enter sẽ đưa tới từ ô đó (số ấy đã được ghi khi rời ô).
   * @param {State} state @param {Place} to @param {'up' | 'back' | 'on'} how @param {{ waiting?: boolean, left?: Place }} [more] @returns {State} */
  function arrive(state, to, how, { waiting = false, left } = {}) {
    const from = left ?? state.at, walk = how === 'up' ? state.walk ?? state.back ?? from : null;
    return { at: to, back: waiting && how !== 'on' ? state.back ?? walk ?? from : null, walk };
  }
  /** Trả lời xong (Vẫn ghi, hay Enter ở ô đang sửa) thì tới đâu: chỗ đã rời; không có, hay ô đó không còn, thì chỗ Enter đưa tới.
   * @param {State} state @param {Place} next @param {(place: Place) => boolean} [exists] @returns {Place} */
  const answered = (state, next, exists = () => true) => (state.back && exists(state.back) ? state.back : next);
  /** Hàng này đang được con trỏ hay chỗ về dùng tới: lọc Cần xử lý chưa được ẩn nó.
   * @param {State} state @param {string} month @param {string} row */
  const holds = (state, month, row) => [state.at, state.back, state.walk].some(place => place?.month === month && place.row === row);

  return { start, same, step, below, arrive, answered, holds };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7ConTro;
