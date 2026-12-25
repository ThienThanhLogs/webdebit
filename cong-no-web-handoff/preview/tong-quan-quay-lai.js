/* Quay lại từ sổ khách thì Tổng quan về đúng dòng vừa xem (UX-01, specs/v7-tong-quan-ra-soat-17-12.md phần B).
 * Trình duyệt không lo được việc này: bảng khách chỉ có sau khi tải số xong và dựng lại với các nhóm đang gập. Bấm một dòng khách
 * thì ghi vào history.state của chính lượt xem đó: sổ vừa mở, nhóm nào đang mở, dòng và bảng đang cách mép trên
 * khung nhìn bao nhiêu. Quay lại hoặc tiến tới bằng nút trình duyệt thì lượt vẽ đầu tiên mở lại đúng nhóm đó, cuộn về chỗ đó và tô dòng.
 * Mở trang mới, tải lại trang, đổi bộ lọc: không khôi phục gì. Quay lại rồi cuộn, bấm, gõ gì khác thì chỗ đó cũng hết nghĩa: rời
 * trang bằng menu hay ô tìm khách rồi quay lại không được nhảy về khách đã xem từ trước.
 *
 *   const back = TongQuanQuayLai.create({ root, state, paintList, nameOf, filtered });
 *   back.painted() sau mỗi lượt tải số vẽ lại cả trang; back.tint() sau mỗi lần dựng lại dòng của bảng; back.clear() khi bộ lọc
 *   hoặc số đang xếp đổi (địa chỉ trang đổi theo). `state.listed` là tập mã sổ có trong bảng, kể cả dòng đang gập; `state.open` là hai
 *   nhóm gập { rest, none }; filtered() là bảng đang ở một chỗ xem khác lúc mới mở trang.
 */
globalThis.TongQuanQuayLai = (() => {
  'use strict';
  const TINT_MS = 3000;   // bằng animation của .vua-xem trong dashboard-v7.css
  const topOf = node => node.getBoundingClientRect().top;

  function create({ root, state, paintList, nameOf, filtered }) {
    let seen = null;   // dòng đang tô: { id, from }
    let gone = null;   // sổ vừa mở nay không còn trong danh sách đang lọc
    let leaving = false;   // đã bấm một dòng, trang sổ đang tải: cuộn theo đà lúc này không xóa chỗ vừa ghi
    const rowOf = id => [...root.querySelectorAll('#list tr[data-id]')].find(row => Number(row.dataset.id) === id);
    const saved = () => (Number.isInteger(history.state?.quayLai?.id) ? history.state.quayLai : null);

    let pending = performance.getEntriesByType('navigation')[0]?.type === 'back_forward' ? saved() : null;
    // Tải lại trang vẫn còn history.state của lượt trước: bỏ, để lần quay lại sau không về một dòng đã cũ.
    if (!pending && saved()) history.replaceState(null, '');
    // Chỗ cuộn do file này đặt, trình duyệt không tự cuộn nữa. Đo 17/12/2026: Chromium và Edge để 'auto' cũng không cuộn đè sau
    // lượt vẽ, nhưng chuẩn chỉ bảo đảm điều đó ở 'manual' (Safari chưa thử được).
    history.scrollRestoration = pending ? 'manual' : 'auto';
    if (pending) state.open = { rest: Boolean(pending.open?.rest), none: Boolean(pending.open?.none) };

    // Người dùng làm gì khác thì chỗ đã ghi hết nghĩa. Tổ hợp Alt, Ctrl và hai nút lùi/tiến trên chuột là đi lại trong lịch sử, không tính.
    // Không nghe `scroll`: bảng ngắn lại cũng làm trình duyệt tự cuộn.
    const moved = event => {
      if (leaving || event.altKey || event.ctrlKey || event.metaKey || event.button > 2) return;
      if (pending?.cached) pending = null;
      if (saved()) history.replaceState(null, '');
    };
    for (const type of ['wheel', 'touchmove', 'pointerdown', 'click', 'keydown']) document.addEventListener(type, moved, { capture: true, passive: true });

    // Nghe ở lượt capture: ghi xong rồi dashboard-v7.js mới chuyển trang khi bấm chỗ khác trên dòng.
    root.addEventListener('click', event => {
      const row = event.target.closest('#list tr[data-id]');
      // Bấm tên kèm Ctrl, Shift, Alt là mở tab khác hoặc tải về: trang này đứng yên, không có lượt quay lại.
      const aside = event.target.closest('a') && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey);
      if (!row || aside) return;
      leaving = true;
      history.replaceState({ quayLai: { id: Number(row.dataset.id), open: { ...state.open }, top: topOf(row), list: topOf(row.parentNode) } }, '');
    }, true);

    // Tô dòng vừa xem. Lượt tải số vẽ lại bảng giữa chừng thì tô tiếp phần thời gian còn lại, không tô lại từ đầu.
    function tint() {
      const row = seen && rowOf(seen.id);
      const passed = seen ? performance.now() - seen.from : TINT_MS;
      if (!row || passed >= TINT_MS) return;
      row.style.animationDelay = `-${Math.round(passed)}ms`;
      row.classList.add('vua-xem');
      setTimeout(() => row.classList.remove('vua-xem'), TINT_MS - passed);
    }

    const headHeight = () => root.querySelector('.dtable thead')?.offsetHeight ?? 0;

    // Câu báo nằm trên bảng và dính dưới tiêu đề cột (CSS), để đang ở giữa bảng dài vẫn đọc được.
    function tellGone() {
      const node = document.createElement('p');
      node.id = 'list-gone';
      node.setAttribute('role', 'status');
      node.textContent = `${nameOf(gone)} không còn trong danh sách ${filtered() ? 'đang lọc' : 'khách đang nợ'}.`;
      node.style.top = `${headHeight()}px`;
      root.querySelector('.tbl-wrap').before(node);
    }

    function restore(at) {
      gone = null;
      // Danh sách chưa tải được (lỗi máy chủ) thì chưa biết khách còn hay không: không cuộn, không báo gì.
      if (!state.listed) return;
      if (state.listed.has(at.id)) {
        // Khách đã sang nhóm đang gập thì mở cả hai nhóm.
        if (!rowOf(at.id)) { state.open = { rest: true, none: true }; paintList(); }
        const row = rowOf(at.id);
        // Dòng phải nằm trọn trong khung nhìn và dưới tiêu đề cột, kể cả khi cửa sổ nay thấp hơn lúc bấm.
        const top = Math.max(headHeight(), Math.min(at.top, innerHeight - row.offsetHeight));
        scrollBy(0, topOf(row) - top);
        seen ??= { id: at.id, from: performance.now() };
        tint();
      } else {
        gone = at.id;
        tellGone();
        scrollBy(0, topOf(document.getElementById('list')) - at.list);
      }
    }

    function painted() {
      const at = pending;
      pending = null;
      document.getElementById('list-gone')?.remove();   // trang vẽ lại từng khối tại chỗ: câu của lượt trước phải tự gỡ
      if (at) { restore(at); return; }
      if (state.listed?.has(gone)) gone = null;
      if (gone != null && state.listed) tellGone();
    }

    function clear() {
      pending = null; seen = null; gone = null;
      document.getElementById('list-gone')?.remove();
    }

    // Trang lấy nguyên từ bộ nhớ trình duyệt: danh sách và chỗ cuộn còn đủ, chỉ tô dòng vừa xem. Trang tải lại số ngay sau đó
    // (visibilitychange); sổ vừa sửa có thể đổi chỗ hoặc rời danh sách, nên lượt vẽ đó cũng giữ dòng ở chỗ cũ như khi dựng
    // lại trang. Người dùng đã tự cuộn trong lúc chờ thì thôi (`moved`).
    addEventListener('pageshow', event => {
      leaving = false;
      const at = event.persisted ? saved() : null;
      if (!at) return;
      pending = { ...at, cached: true };
      seen = { id: at.id, from: performance.now() };
      tint();
    });

    return { painted, tint, clear };
  }

  return { create };
})();
