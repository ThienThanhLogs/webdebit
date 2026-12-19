/* Sổ khách V7 bản live — hai kiểu xem bảng chuyến (SO-DOI-SOAT-01, specs/v7-so-khach-doi-soat.md). Đối soát: container, hãng tàu, ngày,
 * tuyến, Cần xử lý và Thành tiền. Mọi việc còn thiếu của chuyến nằm trong một cột "Cần xử lý" sát trước Thành tiền (GOT-HINH-THUC-01), nên
 * Thành tiền chỉ còn con số: thiếu giá, thiếu cước thì bấm nhãn là tới đúng ô phải gõ (về Chi tiết), phụ phí cần xem thì mở hộp trả lời
 * ngay tại nhãn, khác Sheet thì mở khung đối chiếu. Chi tiết: bảng như cũ.
 * Chưa bấm nút thì máy tính bảng (761–1100px, bảng Chi tiết không vừa khung) xem Đối soát, máy tính xem Chi tiết; đã bấm thì theo lựa chọn đó
 * tới khi tải lại trang. Cột ẩn chỉ có bề ngang 0 nên số ô của hàng, chép vùng và các phần tìm ô theo cột không đổi. */
(window.SoKhachV7LiveParts ??= {}).view = ctx => {
  'use strict';
  const { root, redraw, columns, escape } = ctx;
  const match = query => typeof matchMedia === 'function' && matchMedia(query).matches;
  let chosen = null;   // true: Đối soát, false: Chi tiết, null: theo khổ màn
  const reconOn = () => !match('(max-width: 760px)') && (chosen ?? match('(max-width: 1100px)'));

  const viewButtons = () => {
    const on = reconOn();
    const button = (recon, label, note, path) => `<button type="button" data-recon="${recon}" aria-pressed="${recon === on}" aria-label="${label}" data-tip="${label}\n${note}">`
      + `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg></button>`;
    return '<div class="view-switch" role="group" aria-label="Kiểu xem bảng chuyến">'
      + button(true, 'Đối soát', 'Ẩn giá, phụ phí, VAT', '<path d="M4 6.5 5.5 8 8 5M4 12.5 5.5 14 8 11M4 18.5 5.5 20 8 17M12 6.5h8M12 12.5h8M12 18.5h8"/>')
      + button(false, 'Chi tiết', 'Thêm giá, phụ phí, VAT', '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9.5h18M9 9.5V20M15 9.5V20"/>') + '</div>';
  };

  // Việc phải gõ ở một ô đang ẩn: [ô phải tới, chữ trên nhãn, chú thích]. Câu hỏi phụ phí lấy chữ từ dấu ở ô Khác (so-khach-v7-ps-ui.js).
  // Chờ kiểm, đã loại và khác Sheet đã có nhãn sẵn trong dòng: dời chính nhãn đó sang.
  const TODO = { price: ['td.unit-price.missing', 'chưa giá', 'Chưa có giá\nBấm để tới ô giá'],
    ocean: ['td.fee-ask', 'thiếu cước', 'Chưa trừ cước tàu, đang cao hơn số phải thu\nBấm để tới ô Cước tàu'] };
  // Phần sau dấu phẩy ("khác loại phí, tổng đúng") chỉ bổ sung: màn hẹp ẩn đi như điện thoại để dòng không cao lên, gợi ý vẫn ghi đủ.
  const todoTag = (data, text, tip) => `<button type="button" class="trip-todo" ${data} data-tip="${escape(tip)}" data-tip-align="end">`
    + `${escape(text).replace(/,.*$/, '<span class="todo-tail">$&</span>')}</button>`;
  function todoCell(row, cell) {
    const amount = row.lastElementChild, box = document.createElement('div'), kept = document.createElement('span');
    // Ô giữ nội dung cũ (ẩn) cho chép vùng và các phần tìm ô Khác, VAT; người dùng chỉ thấy nhãn việc.
    kept.append(...cell.childNodes);
    cell.append(kept);
    cell.classList.add('todo-cell');
    for (const name of ['tabindex', 'role', 'aria-label', 'title']) cell.removeAttribute(name);
    box.className = 'trip-todos';
    const state = amount.querySelector('.row-tag');
    if (state) {
      amount.dataset.copy = state.textContent;
      state.replaceWith(CongNoFormat.BLANK);
      box.append(state);
    }
    const sheet = row.querySelector('.sheet-tag'), why = row.querySelector('.sheet-why');
    box.insertAdjacentHTML('beforeend', row.dataset.row ? todoLabels(row) : '');
    box.append(...[sheet, why].filter(Boolean));
    if (box.childNodes.length) cell.append(box);
  }
  function todoLabels(row) {
    const key = escape(row.dataset.row), ask = row.querySelector('.ps-mark')?.dataset;
    const tags = Object.entries(TODO).filter(([, [selector]]) => row.querySelector(selector))
      .map(([name, [, text, tip]]) => todoTag(`data-todo="${name}" data-todo-row="${key}"`, text, tip));
    if (ask) tags.push(todoTag(`data-ps-row="${key}" aria-haspopup="dialog" aria-expanded="false"`, ask.why, ask.tip));
    return tags.join('');
  }

  function viewAfterRender() {
    const hidden = columns.hidden();
    if (typeof root.querySelectorAll !== 'function') return;
    root.querySelector('.ledger-book')?.classList.toggle('is-recon', hidden.length > 0);
    if (!hidden.length) return;
    const count = columns.count(), todo = count - 2;
    for (const row of root.querySelectorAll('.trip-card tr')) {
      if (row.matches('.subtotal')) {
        [...row.cells].slice(1, -2).forEach(cell => cell.classList.add('col-off'));
        const blank = row.cells[row.cells.length - 2];
        blank.className = 'todo-cell';
        blank.textContent = '';
        continue;
      }
      if (row.cells.length !== count) continue;
      for (const index of hidden) row.cells[index].classList.add('col-off');
      if (row.matches('.columns')) {
        row.cells[todo].className = 'todo-h';
        row.cells[todo].removeAttribute('title');
        row.cells[todo].textContent = 'Cần xử lý';
        // Cột VAT đang ẩn: nói ngay ở tên cột là số đã gồm VAT.
        if (columns.vat()) row.cells[count - 1].insertAdjacentHTML('beforeend', '<small class="with-vat">gồm VAT</small>');
      } else todoCell(row, row.cells[todo]);
    }
  }
  // Khoảng còn thấy của một hàng, giữa hai cột ghim. Dòng cộng và dòng điều chỉnh không ghim Số container: số trượt ra ở mép trái của khung cuộn.
  const openSpan = row => ({ right: row.lastElementChild.getBoundingClientRect().left,
    left: getComputedStyle(row.cells[1]).position === 'sticky' ? row.cells[1].getBoundingClientRect().right : row.closest('.trip-body-scroll').getBoundingClientRect().left });
  const textBox = td => {
    const text = document.createTreeWalker(td, NodeFilter.SHOW_TEXT).nextNode();
    if (!text) return null;
    const range = document.createRange();
    range.selectNode(text);
    return range.getBoundingClientRect();
  };
  // SO-GON-08 mục 31: bảng cuộn ngang dừng giữa một cột thì cột ghim che một phần con số, đọc nhầm thành số khác ("81.200" của
  // 81.200.000). Ô có chữ số bị che hiện "…" ở phía còn thấy; cuộn tới đủ ô thì số hiện lại. Chữ trong ô giữ nguyên (chép, trình đọc màn).
  function markCutNumbers() {
    const cells = [...root.querySelectorAll('.trip-body-scroll tr>td.num:not(:last-child)')];
    const sides = cells.map(td => {
      const { left, right } = openSpan(td.parentElement), shown = textBox(td);
      if (!shown) return '';
      if (shown.left >= right - 1 || shown.right <= left + 1) return '';   // khuất hẳn (1px sai số)
      return shown.right > right + 1 ? 'right' : shown.left < left - 1 ? 'left' : '';
    });
    cells.forEach((td, index) => { if (sides[index]) td.dataset.cut = sides[index]; else delete td.dataset.cut; });
  }
  // SK-N5: chữ bị cắt "…" (Tuyến, Shipper, Hãng tàu, ghi chú phiếu) có chữ rê chuột đủ chữ; chỗ đã có chữ rê chuột riêng thì giữ. Tuyến ghép "nơi đi →
  // nơi đến". data-cut-title đánh dấu chỗ đang bị cắt ("own": chữ rê chuột có sẵn) để Tab, chạm cũng đọc được; chỗ chỉ để xem thì Tab dừng được ở đó.
  const CUT = '.trip-list td:not(.col-off),.off-book>td:not(.col-off,.sheet-why-cell),.pay-note';
  function markCutText(box) {
    const text = [...box.childNodes].map(node => node.textContent.trim()).filter(Boolean).join(' ');
    // Tuyến cắt ở từng phần (nơi đi, nơi đến) nên xét cả ô con.
    const cut = text && !box.querySelector('input')
      && [box, ...box.children, ...(box.querySelector('.route-in')?.children ?? [])].some(part => part.scrollWidth > part.clientWidth);
    const own = box.title && box.dataset.cutTitle !== '1';
    if (cut) {
      if (!own) box.title = text;
      box.dataset.cutTitle = own ? 'own' : '1';
      if (!box.matches('[tabindex]') && !box.querySelector('[tabindex],a,button')) { box.tabIndex = 0; box.dataset.cutTab = ''; }
    } else if (box.dataset.cutTitle) {
      if (!own) box.removeAttribute('title');
      if (box.dataset.cutTab === '') box.removeAttribute('tabindex');
      delete box.dataset.cutTitle; delete box.dataset.cutTab;
    }
  }
  function markCut() {
    if (typeof root.querySelectorAll !== 'function') return;
    root.querySelectorAll(CUT).forEach(markCutText);
    markCutNumbers();
  }
  // Tính lại lúc rê chuột hay Tab vào: sửa tại ô đổi chữ mà không vẽ lại cả sổ.
  for (const type of ['mouseover', 'focusin']) root.addEventListener(type, event => { const box = event.target.closest?.(CUT); if (box) markCutText(box); });
  // Ô chú thích chung của trang; điện thoại đọc chữ đủ ở khung chi tiết.
  globalThis.DataTip?.mount('#app', { full: target => match('(max-width: 760px)') ? null : target.closest?.('[data-cut-title]') });
  // Tab tới ô nằm một phần dưới cột ghim: trình duyệt coi là đã thấy nên không cuộn, số vẫn là "…". Cuộn thêm cho lộ hết ô và hết con số (phông
  // rộng thì số dài tràn khỏi ô).
  root.addEventListener('focusin', event => {
    const td = event.target.closest?.('.trip-body-scroll tr[data-row]>td:not(:last-child)');
    if (!td || td.cellIndex < 2 || !event.target.matches(':focus-visible')) return;
    const { left, right } = openSpan(td.parentElement), box = td.getBoundingClientRect();
    const end = Math.max(box.right, td.matches('.num') ? textBox(td)?.right ?? 0 : 0);
    td.closest('.trip-body-scroll').scrollLeft += Math.max(0, end - right) || Math.min(0, box.left - left);
  });
  // Sự kiện cuộn không nổi lên, nghe ở pha bắt.
  root.addEventListener('scroll', event => { if (event.target.matches?.('.trip-body-scroll')) markCutNumbers(); }, { capture: true, passive: true });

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
    const todo = event.target.closest('[data-todo]')?.dataset;
    if (!todo) return;
    chosen = false;
    redraw();
    const cell = root.querySelector(`.trip-list tr[data-row="${CSS.escape(todo.todoRow)}"]`)?.querySelector(TODO[todo.todo][0]);
    cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    cell?.focus({ preventScroll: true });
  });
  // Chú thích nút Làm mới đọc câu trạng thái của Sheet ngay lúc rê chuột hay Tab tới: thanh hẹp cắt câu báo lỗi thì ở đây vẫn đủ chữ.
  for (const type of ['pointerover', 'focusin']) root.addEventListener(type, event => {
    const refresh = event.target.closest?.('#refresh-data');
    if (refresh) refresh.dataset.tip = `Làm mới từ Sheet\n${document.querySelector('#updated-at')?.textContent ?? ''}`;
  });
  Object.assign(ctx, { reconOn, viewButtons, viewAfterRender, markCut });
};
