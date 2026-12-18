/* Sổ khách V7 bản live — hai kiểu xem bảng chuyến (SO-DOI-SOAT-01, specs/v7-so-khach-doi-soat.md). Đối soát: container, hãng tàu, ngày,
 * tuyến và Thành tiền; chuyến còn thiếu việc có nhãn ngay cạnh Thành tiền, bấm nhãn là tới đúng ô phải làm. Chi tiết: bảng như cũ.
 * Chưa bấm nút thì máy tính bảng (761–1100px, bảng Chi tiết không vừa khung) xem Đối soát, máy tính xem Chi tiết; đã bấm thì theo lựa chọn đó
 * tới khi tải lại trang. Cột ẩn chỉ có bề ngang 0 nên số ô của hàng, chép vùng và các phần tìm ô theo cột không đổi. */
(window.SoKhachV7LiveParts ??= {}).view = ctx => {
  'use strict';
  const { root, redraw, columns } = ctx;
  const match = query => typeof matchMedia === 'function' && matchMedia(query).matches;
  let chosen = null;   // true: Đối soát, false: Chi tiết, null: theo khổ màn
  const reconOn = () => !match('(max-width: 760px)') && (chosen ?? match('(max-width: 1100px)'));

  const viewButtons = () => {
    const on = reconOn();
    const button = (recon, label, note, path) => `<button type="button" data-recon="${recon}" aria-pressed="${recon === on}" aria-label="${label}" data-tip="${label}\n${note}">`
      + `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg></button>`;
    return '<div class="view-switch" role="group" aria-label="Kiểu xem bảng chuyến">'
      + button(true, 'Đối soát', 'Chỉ container, ngày, tuyến và Thành tiền', '<path d="M4 6.5 5.5 8 8 5M4 12.5 5.5 14 8 11M4 18.5 5.5 20 8 17M12 6.5h8M12 12.5h8M12 18.5h8"/>')
      + button(false, 'Chi tiết', 'Thêm giá, phụ phí, VAT', '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9.5h18M9 9.5V20M15 9.5V20"/>') + '</div>';
  };

  // Việc còn thiếu của một chuyến: [ô phải tới, chữ trên nhãn]. Chờ kiểm, đã loại, chờ duyệt đã có nhãn sẵn ở ô Thành tiền.
  const TODO = [['td.unit-price.missing', 'chưa giá'], ['.ps-mark', 'hỏi phí'], ['td.fee-ask', 'thiếu cước']];

  function viewAfterRender() {
    const hidden = columns.hidden();
    if (typeof root.querySelectorAll !== 'function') return;
    root.querySelector('.ledger-book')?.classList.toggle('is-recon', hidden.length > 0);
    if (!hidden.length) return;
    const count = columns.count();
    for (const row of root.querySelectorAll('.trip-card tr')) {
      if (row.matches('.subtotal')) { [...row.cells].slice(1, -1).forEach(cell => cell.classList.add('col-off')); continue; }
      if (row.cells.length !== count) continue;
      for (const index of hidden) row.cells[index].classList.add('col-off');
      if (!row.dataset.row) continue;
      const todo = TODO.find(([selector]) => row.querySelector(selector));
      if (todo) row.lastElementChild.insertAdjacentHTML('afterbegin', `<button type="button" class="trip-todo cn-tag is-warning">${todo[1]}</button>`);
    }
  }
  // SO-GON-08 mục 31: bảng cuộn ngang dừng giữa một cột thì cột ghim che một phần con số, đọc nhầm thành số khác ("81.200" của
  // 81.200.000). Ô có chữ số bị che hiện "…" ở phía còn thấy; cuộn tới đủ ô thì số hiện lại. Chữ trong ô giữ nguyên (chép, trình đọc màn).
  function markCutNumbers() {
    if (typeof root.querySelectorAll !== 'function') return;
    const cells = [...root.querySelectorAll('.trip-body-scroll tr>td.num:not(:last-child)')];
    const sides = cells.map(td => {
      const row = td.parentElement, right = row.lastElementChild.getBoundingClientRect().left;
      // Dòng cộng và dòng điều chỉnh không ghim Số container: số trượt ra ở mép trái của khung cuộn.
      const left = getComputedStyle(row.cells[1]).position === 'sticky' ? row.cells[1].getBoundingClientRect().right : td.closest('.trip-body-scroll').getBoundingClientRect().left;
      const text = document.createTreeWalker(td, NodeFilter.SHOW_TEXT).nextNode();
      if (!text) return '';
      const range = document.createRange();
      range.selectNode(text);
      const shown = range.getBoundingClientRect();
      if (shown.left >= right - 1 || shown.right <= left + 1) return '';   // khuất hẳn (1px sai số)
      return shown.right > right + 1 ? 'right' : shown.left < left - 1 ? 'left' : '';
    });
    cells.forEach((td, index) => { if (sides[index]) td.dataset.cut = sides[index]; else delete td.dataset.cut; });
  }
  // Sự kiện cuộn không nổi lên, nghe ở pha bắt.
  root.addEventListener('scroll', event => { if (event.target.matches?.('.trip-body-scroll')) markCutNumbers(); }, { capture: true, passive: true });

  function showAllColumns() {
    if (!reconOn()) return;
    chosen = false;
    redraw();
  }
  root.addEventListener('click', event => {
    const choice = event.target.closest('.view-switch button');
    if (choice) {
      const recon = choice.dataset.recon === 'true';
      if (recon === reconOn()) return;
      chosen = recon;
      redraw();
      root.querySelector(`.view-switch [data-recon="${recon}"]`)?.focus({ preventScroll: true });
      return;
    }
    const todo = event.target.closest('.trip-todo');
    if (!todo) return;
    const key = todo.closest('tr').dataset.row;
    showAllColumns();
    const row = root.querySelector(`.trip-list tr[data-row="${CSS.escape(key)}"]`);
    const selector = TODO.map(([name]) => name).find(name => row?.querySelector(name));
    if (selector === '.ps-mark') { ctx.psOpen?.(key); return; }
    const cell = selector && row.querySelector(selector);
    cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    cell?.focus({ preventScroll: true });
  });
  // Chú thích nút Làm mới đọc câu trạng thái của Sheet ngay lúc rê chuột hay Tab tới: thanh hẹp cắt câu báo lỗi thì ở đây vẫn đủ chữ.
  for (const type of ['pointerover', 'focusin']) root.addEventListener(type, event => {
    const refresh = event.target.closest?.('#refresh-data');
    if (refresh) refresh.dataset.tip = `Làm mới từ Sheet\n${document.querySelector('#updated-at')?.textContent ?? ''}`;
  });
  Object.assign(ctx, { reconOn, showAllColumns, viewButtons, viewAfterRender, markCutNumbers });
};
