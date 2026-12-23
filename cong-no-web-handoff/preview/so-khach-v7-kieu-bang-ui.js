/* Sổ khách V7 bản live — nút lọc "Cần xử lý (n)" (SO-KHACH-MOT-TO-01 (6)), "Ghi chú (n)" (GHI-CHU-CHUYEN-01) của bảng chuyến và lời nhắc của ô: chữ bị cắt "…", số bị cột ghim che.
 * Mỗi lúc một bộ lọc. Cần xử lý lọc bảng còn các dòng có dấu việc: thiếu giá, thiếu cước tàu, chờ kiểm, phụ phí cần xem, khác Sheet, có thể tính 2 lần, booking đã bỏ, chờ vào sổ. Chỉ
 * ẩn bằng CSS nên ô, số cộng và các phần tìm dòng không đổi; dòng tổng ẩn theo để không đọc nhầm là tổng của các dòng đang lọc. */
(window.SoKhachV7LiveParts ??= {}).view = ctx => {
  'use strict';
  const { root, showNotice } = ctx;
  const match = query => typeof matchMedia === 'function' && matchMedia(query).matches;

  // Dấu của một việc phải làm, ngay ở ô phải làm. Hai loại dòng không có dấu ở ô: khác Sheet mà chưa nối được, booking đã bỏ (xóa hay gạch dòng).
  const MARKS = 'td.missing,td.fee-ask,.review-open,.ps-mark,.sheet-diff,.twice-mark,.sheet-row-approve,.booking-missing-go';
  let filter = null;   // { month, kind }: khối tháng (id) đang lọc và bộ lọc nào; sang tháng khác thì về đủ bảng
  const card = () => root.querySelector?.('.trip-card') ?? null;
  const viewButtons = () => '<button type="button" class="todo-filter" aria-pressed="false" hidden></button><button type="button" class="note-filter" aria-pressed="false" hidden></button><span class="todo-tools"></span>';
  const seen = node => node.getClientRects().length > 0;

  function todoRows(box) {
    const rows = new Set([...box.querySelectorAll(MARKS)].map(mark => mark.closest('tr')));
    box.querySelectorAll('tr.sheet-conflict:not([data-row])').forEach(row => rows.add(row));
    box.querySelectorAll('tr.sheet-removed').forEach(row => rows.add(row));
    return rows;
  }
  const FILTERS = {
    todo: { button: '.todo-filter', label: 'Cần xử lý', rows: todoRows, first: `:is(${MARKS})`, none: 'không còn chuyến cần xử lý' },
    note: { button: '.note-filter', label: 'Ghi chú', rows: box => new Set([...box.querySelectorAll('td.has-note')].map(cell => cell.closest('tr'))),
      first: 'td.has-note', none: 'không còn chuyến có ghi chú' },
  };
  // .is-todo: bảng đang lọc, bằng bộ lọc nào cũng vậy; .todo-row: hàng được hiện khi lọc (CSS, chép vùng ô, điện thoại và phím ↑ ↓ cùng đọc hai lớp này).
  function viewAfterRender() {
    const box = card();
    if (!box?.querySelector('.todo-filter')) return;
    const month = box.closest('section').id, rows = Object.fromEntries(Object.entries(FILTERS).map(([kind, one]) => [kind, one.rows(box)]));
    const done = filter?.month === month && !rows[filter.kind].size ? FILTERS[filter.kind].none : '';
    if (filter?.month !== month || done) filter = null;
    box.querySelectorAll('.todo-row').forEach(row => row.classList.remove('todo-row'));
    rows[filter?.kind ?? 'todo'].forEach(row => row.classList.add('todo-row'));
    for (const [kind, one] of Object.entries(FILTERS)) {
      const button = box.querySelector(one.button);
      button.hidden = !rows[kind].size;
      button.textContent = `${one.label} (${rows[kind].size})`;
      button.setAttribute('aria-pressed', String(filter?.kind === kind));
    }
    box.classList.toggle('is-todo', filter !== null);
    box.classList.toggle('is-note', filter?.kind === 'note');
    if (done) showNotice(`Tháng ${Number(month.slice(-2))} ${done}.`);
  }
  // Tới ô đầu tiên của các dòng đang lọc; dòng không có ô nào làm được ở đây (sổ gốc không sửa được) thì bỏ qua.
  function firstRow(box, kind) {
    const at = [...box.querySelectorAll(`.todo-row ${FILTERS[kind].first}`)].find(mark => seen(mark) && mark.matches('[tabindex],button,a'));
    at?.focus({ preventScroll: true });
    at?.scrollIntoView({ block: 'nearest' });
  }
  // kind null: về đủ bảng, tiêu điểm ở lại nút của bộ lọc vừa tắt.
  function setFilter(kind) {
    const box = card();
    if (!box) return;
    const button = FILTERS[kind ?? filter?.kind ?? 'todo'].button;
    filter = kind && { month: box.closest('section').id, kind };
    viewAfterRender();
    if (kind && !match('(max-width: 760px)')) firstRow(box, kind); else box.querySelector(button)?.focus({ preventScroll: true });
  }
  // "Đến cont tiếp" đang lọc mà sang cont của tháng khác: tháng mới vẫn lọc, đi hết các cont mà không phải bấm lại (so-khach-v7-ps-ui.js).
  function keepTodo() {
    const box = card();
    if (box) { filter = { month: box.closest('section').id, kind: 'todo' }; viewAfterRender(); }
  }
  // Đang lọc mà vừa ghi giá xong (Enter): sang ô thiếu giá kế tiếp, hết bảng thì quay lại từ đầu; không còn ô nào thì báo. Trả về true khi đã
  // lo xong tiêu điểm (so-khach-v7-edit-ui.js).
  function nextPrice(cell) {
    const box = card();
    if (filter?.kind !== 'todo' || !cell?.matches('td.unit-price') || !box) return false;
    const cells = [...box.querySelectorAll('.trip-list td.unit-price')].filter(td => seen(td) && (td === cell || td.matches('.missing.editable,.missing.info-edit')));
    const at = cells.indexOf(cell), next = cells[at + 1] ?? cells[0];
    if (next === cell) { cell.focus({ preventScroll: true }); showNotice(`Đã đủ giá tháng ${Number(filter.month.slice(-2))}.`); return true; }
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest' });
    return true;
  }
  root.addEventListener('click', event => {
    const kind = Object.keys(FILTERS).find(name => event.target.closest(FILTERS[name].button));
    if (kind) setFilter(filter?.kind === kind ? null : kind);
  });
  // Esc về đủ bảng, khi không đang gõ và không có gì khác đang mở: mỗi lần Esc chỉ đóng một thứ, thứ mở sau đóng trước.
  const OPENED = ':is(.calc-on,.price-panel,.sheet-detail,.review-prompt,.void-prompt,.move-ask,.month-adjustment-input,.paste-review,.ps-pop,.ps-asks,.history-panel,.fee-drawer,.image-viewer):not([hidden])';
  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || filter === null || event.defaultPrevented || event.target.matches('input,select,textarea') || document.querySelector(OPENED)) return;
    event.preventDefault();
    setFilter(null);
  });

  // Khoảng còn thấy của một hàng, giữa hai cột ghim. Dòng điều chỉnh không ghim Số container: số trượt ra ở mép trái của khung cuộn. Dòng tổng ghim ô đầu.
  const openSpan = row => {
    const foot = row.closest('.trip-foot'), pin = row.cells[foot ? 0 : 1];
    return { right: row.lastElementChild.getBoundingClientRect().left,
      left: getComputedStyle(pin).position === 'sticky' ? pin.getBoundingClientRect().right : (foot ?? row.closest('.trip-body-scroll')).getBoundingClientRect().left };
  };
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
    const cells = [...root.querySelectorAll(':is(.trip-body-scroll,.trip-foot.is-over) tr>td.num:not(:last-child)')];
    const sides = cells.map(td => {
      const { left, right } = openSpan(td.parentElement), shown = textBox(td);
      if (!shown) return '';
      if (shown.left >= right - 1 || shown.right <= left + 1) return '';   // khuất hẳn (1px sai số)
      return shown.right > right + 1 ? 'right' : shown.left < left - 1 ? 'left' : '';
    });
    cells.forEach((td, index) => { if (sides[index]) td.dataset.cut = sides[index]; else delete td.dataset.cut; });
  }
  // SK-N5: chữ bị cắt "…" (Tuyến, Shipper, Hãng tàu, kể cả ở dòng chờ vào sổ; ghi chú phiếu) có chữ rê chuột đủ chữ; chỗ đã có chữ rê chuột riêng thì giữ. Tuyến ghép "nơi đi →
  // nơi đến". data-cut-title đánh dấu chỗ đang bị cắt ("own": chữ rê chuột có sẵn) để Tab, chạm cũng đọc được; chỗ chỉ để xem thì Tab dừng được ở đó.
  const CUT = '.trip-list td,tr:is(.sheet-new,.sheet-waiting,.sheet-conflict,.booking-missing)>td,.pay-note';
  function markCutText(box) {
    const text = [...box.childNodes].map(node => node.textContent.trim()).filter(Boolean).join(' ');
    // Tuyến cắt ở từng phần (nơi đi, nơi đến) nên xét cả ô con; phần cố ý ẩn (rộng 0: năm của ngày trong năm đang xem) thì không tính.
    // Ghi chú phiếu ở điện thoại được hai dòng: dài hơn nữa thì phần thừa nằm dưới, không nằm bên phải.
    const cut = text && !box.querySelector('input')
      && (box.matches('.pay-note') && box.scrollHeight > box.clientHeight + 2 || [box, ...box.children, ...(box.querySelector('.route-in')?.children ?? [])].some(part => part.clientWidth && part.scrollWidth > part.clientWidth
        && getComputedStyle(part).overflowX !== 'visible'));   // vùng bấm nới quanh nút "chờ kiểm" cũng làm scrollWidth lớn hơn, chữ vẫn đủ
    // Ô có ghi chú đã có chữ rê chuột: chữ đủ đứng cuối chữ đó (GHI-CHU-CHUYEN-01).
    if (box.matches('.has-note')) { ctx.noteTip(box, cut ? text : ''); return; }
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
  // Ô chú thích chung của trang; điện thoại đọc chữ đủ của chuyến ở khung chi tiết, phiếu thu không có khung đó nên chạm vào ghi chú để đọc.
  globalThis.DataTip?.mount('#app', { full: target => target.closest?.(match('(max-width: 760px)') ? '.pay-note[data-cut-title]' : '[data-cut-title]') });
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

  // Chú thích nút Làm mới đọc câu trạng thái của Sheet ngay lúc rê chuột hay Tab tới: thanh hẹp cắt câu báo lỗi thì ở đây vẫn đủ chữ.
  for (const type of ['pointerover', 'focusin']) root.addEventListener(type, event => {
    const refresh = event.target.closest?.('#refresh-data');
    if (refresh) refresh.dataset.tip = `Làm mới từ Sheet\n${document.querySelector('#updated-at')?.textContent ?? ''}`;
  });
  Object.assign(ctx, { viewButtons, viewAfterRender, keepTodo, nextPrice, markCut });
};
