// @ts-check
/* Phần JavaScript của thành phần dùng chung (CHUAN-GIAO-DIEN-01), đi cùng cong-no-thanh-phan.css. Chỉ có việc của bảng:
   viên lọc, nhãn, số đếm và ô tiền không cần JavaScript; hộp thoại ở cong-no-modal.js. */
const CongNoThanhPhan = (() => {
  'use strict';

  const ROLES = { TABLE: 'table', THEAD: 'rowgroup', TBODY: 'rowgroup', TFOOT: 'rowgroup', TR: 'row', TD: 'cell' };

  /** Chuẩn bị một bảng `.cn-table` nằm trong `.cn-table-wrap`. Gọi lại sau mỗi lần vẽ lại bảng.
   *  - Mẫu 2 (.is-stack): mỗi ô thân bảng và dòng cộng nhận `data-label` là chữ đầu cột, để màn hẹp hiện "nhãn … giá trị".
   *  - Ghi vai trò bảng bằng ARIA: bảng đổi `display` ở màn hẹp thì vài trình đọc màn hình thôi coi là bảng.
   *  - Đầu cột ghim: bảng vừa khung thì khung mang `data-fit` và thôi là vùng cuộn, trang cuộn dọc và đầu cột ghim theo
   *    trang (cách mép trên `--cn-top`); bảng rộng hơn khung thì khung cuộn cả hai chiều, đầu cột ghim trong khung.
   *  - Khung cuộn: khi bảng rộng hơn khung thì khung nhận tiêu điểm được (cuộn bằng phím mũi tên) và có tên `label`;
   *    đã cuộn khỏi mép trái thì khung mang `data-scrolled` để cột ghim đổ bóng.
   *  @param {HTMLElement} wrap
   *  @param {{ label?: string }} [options] */
  function table(wrap, { label = '' } = {}) {
    const grid = wrap.querySelector('table');
    if (!grid) return;
    const heads = [...grid.querySelectorAll('thead th')].map(th => (th.textContent ?? '').trim());
    for (const row of grid.querySelectorAll('tbody tr,tfoot tr')) {
      [...row.children].forEach((cell, index) => { if (heads[index] && !cell.hasAttribute('data-label')) cell.setAttribute('data-label', heads[index]); });
    }
    for (const node of [grid, ...grid.querySelectorAll('thead,tbody,tfoot,tr,td')]) node.setAttribute('role', ROLES[node.tagName]);
    for (const th of grid.querySelectorAll('th')) th.setAttribute('role', th.closest('thead') ? 'columnheader' : 'rowheader');

    const first = wrap.dataset.cnLabel === undefined;
    wrap.dataset.cnLabel = label;
    if (first) {
      wrap.addEventListener('scroll', () => syncScroll(wrap), { passive: true });
      // Đổi `data-fit` làm khung đổi kích thước: đo ở khung hình kế tiếp để không tự gọi lại trong cùng lượt quan sát.
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => requestAnimationFrame(() => syncScroll(wrap)));
        observer.observe(wrap);
        observer.observe(grid);
      }
    }
    syncScroll(wrap);
  }

  /** @param {HTMLElement} wrap */
  function syncScroll(wrap) {
    // So bảng với bề rộng khung KHÔNG trừ thanh cuộn dọc: khung đang cuộn dọc hẹp đi một thanh cuộn, nhưng sang trạng thái
    // vừa khung thì thanh đó mất. Đo thế này kết quả không phụ thuộc khung đang ở trạng thái nào, nên không nhấp nháy.
    const grid = wrap.querySelector('table');
    const room = wrap.offsetWidth - wrap.clientLeft * 2;
    const wide = Math.max(grid?.offsetWidth ?? 0, grid?.scrollWidth ?? wrap.scrollWidth) > room + 1;
    wrap.toggleAttribute('data-fit', !wide);
    if (wide) {
      wrap.tabIndex = 0;
      wrap.setAttribute('role', 'region');
      if (wrap.dataset.cnLabel) wrap.setAttribute('aria-label', wrap.dataset.cnLabel);
    } else {
      for (const name of ['tabindex', 'role', 'aria-label']) wrap.removeAttribute(name);
    }
    wrap.toggleAttribute('data-scrolled', wide && wrap.scrollLeft > 0);
  }

  return { table };
})();
if (typeof module !== 'undefined') module.exports = CongNoThanhPhan;
