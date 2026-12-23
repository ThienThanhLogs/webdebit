/* Hộp thoại tự viết thành hộp chặn thật: khi có phần tử [aria-modal="true"] đang hiện, phần còn lại của trang là `inert`
 * (audit giao diện 23/11/2026, F4).
 *
 * Trước đây các hộp của Sổ khách (debit note, hỏi lại phụ phí, cài đặt phụ phí, bảng giá, cấn trừ, khung chi tiết trên điện
 * thoại) khai aria-modal nhưng không bẫy tiêu điểm: Tab đi xuyên xuống sổ phía sau lớp nền mờ, Enter bấm được một nút người
 * dùng không thấy. Sửa từng hộp sang <dialog>.showModal() phải viết lại cả cách vẽ và đóng của sáu hộp; module này làm một
 * việc chung: theo dõi DOM, thấy hộp chặn nào đang hiện thì đặt `inert` cho mọi phần tử anh em trên đường từ hộp đó lên
 * <body>, hộp đóng thì gỡ đúng những chỗ mình đã đặt. Esc và trả tiêu điểm vẫn do từng hộp lo như trước.
 *
 * Lớp nền mờ (phần tử anh em không có gì bấm hay focus được, ví dụ .ph-veil, .dx-mask) không bị `inert`: bấm nền vẫn đóng
 * hộp. Hộp nằm trong phần tử bị `hidden` không tính là đang hiện. */
(function () {
  'use strict';
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;

  const MARK = 'data-modal-inert';
  const FOCUSABLE = 'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable="true"],iframe';
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE', 'META']);

  const shown = element => element.isConnected && !element.closest('[hidden]');
  const interactive = element => element.matches(FOCUSABLE) || Boolean(element.querySelector(FOCUSABLE));

  function sync() {
    const open = [...document.querySelectorAll('[aria-modal="true"]')].filter(shown);
    const top = open.at(-1) ?? null;
    const want = new Set();
    for (let node = top; node && node !== document.body && node.parentElement; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling === node || SKIP.has(sibling.tagName) || !interactive(sibling)) continue;
        want.add(sibling);
      }
    }
    for (const element of document.querySelectorAll(`[${MARK}]`)) {
      if (want.has(element)) continue;
      element.inert = false;
      element.removeAttribute(MARK);
    }
    for (const element of want) {
      if (element.inert) continue;   // trang đã tự đặt inert: không đánh dấu để khỏi gỡ nhầm
      element.inert = true;
      element.setAttribute(MARK, '');
    }
  }

  // Hộp đóng (hidden = true) rồi trang gọi ngay opener.focus() trong cùng lượt: lúc đó MutationObserver chưa chạy nên opener vẫn
  // inert và focus() không có tác dụng. Phần tử nằm trong vùng mình đã inert mà được gọi focus() thì đồng bộ ngay trước.
  if (typeof HTMLElement !== 'undefined') {
    const focus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (...args) {
      if (this.closest?.(`[${MARK}]`)) sync();
      return focus.apply(this, args);
    };
  }

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; sync(); });
  };
  const start = () => {
    new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'aria-modal'] });
    sync();
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });

  /* ---- Khung hộp thoại chung (CHUAN-GIAO-DIEN-01, 18/12/2026); kiểu dáng ở cong-no-thanh-phan.css. ----
   * Trước đó hơn 10 màn tự dựng hộp, mỗi hộp một nghĩa cho Đóng, Esc và bấm nền: có hộp bấm trượt ra nền là mất chữ đang gõ,
   * có hộp Đóng xong mở lại vẫn còn số cũ mà không báo gì. Khung này cho mỗi thứ đúng một nghĩa, theo loại hộp (`kind`):
   *
   *   xem   chỉ để đọc. Nút "Đóng" ở đầu hộp; Esc và bấm nền cũng là Đóng.
   *   nhap  có ô nhập. "Đóng" và Esc cất hộp nhưng GIỮ chữ đã gõ làm nháp (trong tab, tới khi ghi xong, bấm "Xóa nháp" hoặc tải
   *         lại trang); mở lại thì hộp có dòng "Nháp chưa ghi" kèm nút "Xóa nháp". Bấm nền không làm gì. Enter trong ô nhập
   *         một dòng là bấm nút chính (`primary`) của hộp.
   *   hoi   hỏi trước một việc khó đảo lại. Không có nút Đóng: nút "Thôi" đứng trước nút làm việc và nhận tiêu điểm khi hộp mở,
   *         Enter lỡ tay không làm gì. Esc là Thôi. Bấm nền không làm gì.
   *
   * Chữ "Hủy" không làm nút thoát hộp: trên web này "Hủy" là hủy phiếu, hủy dòng (đụng tiền, bắt buộc lý do).
   * Đang gửi lệnh (`box.busy(true)`) thì hộp không đóng được: kết quả hay lỗi phải hiện trong chính hộp đó. */
  const drafts = new Map();   // khóa nháp → { tên ô: giá trị }; mất khi tải lại trang
  const boxes = [];           // các hộp đang mở, hộp trên cùng ở cuối

  const draftFields = root => [...root.querySelectorAll('input[name],select[name],textarea[name]')].filter(field => !['file', 'password', 'hidden'].includes(field.type));
  const fieldKey = field => (field.type === 'radio' ? `${field.name}=${field.value}` : field.name);
  const ticked = field => field.type === 'checkbox' || field.type === 'radio';
  const readFields = root => Object.fromEntries(draftFields(root).map(field => [fieldKey(field), ticked(field) ? field.checked : field.value]));
  function writeFields(root, values) {
    for (const field of draftFields(root)) {
      const key = fieldKey(field);
      if (!(key in values) || (ticked(field) ? field.checked : field.value) === values[key]) continue;
      if (ticked(field)) field.checked = values[key]; else field.value = values[key];
      // Trang nghe `input`/`change` để vẽ lại phần phụ thuộc (số đã hiểu dưới ô tiền, ô ẩn hiện theo lựa chọn).
      field.dispatchEvent(new Event(ticked(field) || field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    }
  }
  const sameFields = (a, b) => Object.keys(a).every(key => (typeof a[key] === 'string' ? a[key].trim() === String(b[key] ?? '').trim() : a[key] === b[key]));

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(label, className) {
    const node = make('button', `cn-btn${className ? ` ${className}` : ''}`, label);
    node.type = 'button';
    return node;
  }

  /** Mở một hộp thoại. `body` là phần tử DOM hoặc chuỗi HTML do trang tự dựng (trang chịu trách nhiệm thoát ký tự).
   *  `actions`: nút ở chân hộp theo thứ tự trái → phải, nút chính đứng cuối: { label, primary, danger, run(box) }.
   *  `draftKey` (bắt buộc với loại nhap, thiếu thì ném lỗi): khóa giữ nháp, gồm tên việc và đối tượng ("phieu-thu:412") để nháp
   *  của sổ này không hiện ở sổ khác; ô muốn giữ nháp phải có thuộc tính `name`.
   *  `hasDraft()` (tùy chọn, loại nhap): trả false khi các ô khác lúc mở mà chưa có gì để ghi (mới chọn tháng để xem số): đóng
   *  hộp thì không giữ nháp.
   *  `onEscape()` trả true khi trang đã tự xử lý Esc (lùi một bước trong hộp nhiều bước).
   *  `onClose(reason, how)`: lý do 'dong' | 'thoi' | 'xong'; cách đóng 'nut' | 'esc' | 'nen' | 'lenh' (trang tự gọi), cho màn cần
   *  ghi lại người dùng trả lời bằng gì. Trả về { el, body, close(reason), done(), busy(on), error(text), clearDraft() }. */
  function open({ kind = 'xem', title, body, actions = [], draftKey = '', wide = false, hasDraft = null, onEscape = null, onClose = null } = {}) {
    if (!['xem', 'nhap', 'hoi'].includes(kind)) throw Error('Loại hộp thoại không hợp lệ.');
    // Hộp nhập không có khóa nháp thì Đóng và Esc lặng lẽ bỏ chữ đã gõ: đúng cái lỗi khung này sinh ra để chặn.
    if (kind === 'nhap' && !draftKey) throw Error('Hộp nhập phải có draftKey để giữ nháp khi đóng.');
    const opener = document.activeElement;
    const layer = make('div', 'cn-dialog-layer');
    const dialog = make('div', `cn-dialog${wide ? ' is-wide' : ''}`);
    const heading = make('h2', '', title);
    heading.id = `cn-dialog-title-${Date.now().toString(36)}-${boxes.length}`;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', heading.id);
    dialog.dataset.kind = kind;
    dialog.tabIndex = -1;

    const head = make('div', 'cn-dialog-head');
    head.append(heading);
    const closeButton = kind === 'hoi' ? null : button('Đóng', 'is-quiet cn-dialog-close');
    if (closeButton) head.append(closeButton);

    const main = make('div', 'cn-dialog-body');
    const draftRow = make('p', 'cn-draft');
    draftRow.hidden = true;
    const clearButton = button('Xóa nháp', 'is-quiet');
    draftRow.append(make('span', '', 'Nháp chưa ghi'), clearButton);
    const errorRow = make('p', 'cn-error');
    errorRow.setAttribute('role', 'alert');
    if (typeof body === 'string') main.innerHTML = body; else if (body) main.append(body);
    main.prepend(draftRow);
    main.append(errorRow);

    const foot = make('div', 'cn-dialog-foot');
    const cancelButton = kind === 'hoi' ? button('Thôi', 'cn-dialog-cancel') : null;
    if (cancelButton) foot.append(cancelButton);
    dialog.append(head, main);
    if (cancelButton || actions.length) dialog.append(foot);
    layer.append(dialog);

    let busy = false, closed = false;
    const initial = readFields(main);
    const keepsDraft = kind === 'nhap';
    const box = {
      el: dialog,
      body: main,
      /** Đóng hộp. Hộp nhập đóng bằng 'dong' thì giữ nháp nếu có chữ khác lúc mở; lý do khác thì bỏ nháp. */
      close(reason = 'dong', how = 'lenh') {
        if (closed || busy) return false;
        closed = true;
        if (keepsDraft) {
          const now = readFields(main);
          if (reason === 'dong' && !sameFields(initial, now) && hasDraft?.() !== false) drafts.set(draftKey, now); else drafts.delete(draftKey);
        }
        document.removeEventListener('keydown', onKey, true);
        boxes.splice(boxes.indexOf(box), 1);
        layer.remove();
        if (!boxes.length) document.documentElement.classList.remove('cn-dialog-open', 'cn-dialog-gutter');
        sync();
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
        onClose?.(reason, how);
        return true;
      },
      /** Việc của hộp đã ghi xong: bỏ nháp rồi đóng. */
      done() { busy = false; return box.close('xong'); },
      /** Đang gửi lệnh: khóa nút và không cho đóng tới khi `busy(false)`. */
      busy(on) {
        busy = Boolean(on);
        // Chỉ mở lại nút do chính lần khóa này tắt: nút trang đã tự tắt (chưa đủ điều kiện ghi) thì giữ nguyên.
        for (const node of dialog.querySelectorAll('.cn-dialog-foot .cn-btn,.cn-dialog-close')) {
          if (busy && !node.disabled) { node.disabled = true; node.dataset.cnBusy = ''; }
          else if (!busy && 'cnBusy' in node.dataset) { node.disabled = false; delete node.dataset.cnBusy; }
        }
      },
      /** Lỗi của lệnh hiện ngay trong hộp; chuỗi rỗng là xóa lỗi. */
      error(text) { errorRow.textContent = text ?? ''; },
      clearDraft() {
        drafts.delete(draftKey);
        writeFields(main, initial);
        draftRow.hidden = true;
        (draftFields(main)[0] ?? dialog).focus();
      },
    };

    let primaryButton = null;
    for (const action of actions) {
      const node = button(action.label, action.danger ? 'is-danger' : action.primary ? 'is-primary' : '');
      node.addEventListener('click', () => { if (!busy) action.run?.(box); });
      if (action.primary) primaryButton ??= node;
      foot.append(node);
    }
    closeButton?.addEventListener('click', () => box.close('dong', 'nut'));
    cancelButton?.addEventListener('click', () => box.close('thoi', 'nut'));
    clearButton.addEventListener('click', () => box.clearDraft());
    if (kind === 'nhap' && primaryButton) {
      // Enter trong ô nhập một dòng là bấm nút chính. Nút đang tắt (chưa đủ điều kiện ghi, đang gửi lệnh) thì Enter không làm gì.
      main.addEventListener('keydown', event => {
        const field = event.target;
        if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented) return;
        if (!(field instanceof HTMLInputElement) || ['checkbox', 'radio', 'button', 'submit', 'file'].includes(field.type)) return;
        event.preventDefault();
        primaryButton.click();
      });
    }
    // Chỉ hộp xem đóng khi bấm nền; bấm bắt đầu trong hộp rồi thả ngoài nền (bôi chữ trong ô) không tính.
    let pressedOnLayer = false;
    layer.addEventListener('pointerdown', event => { pressedOnLayer = event.target === layer; });
    // Bấm nền không lấy tiêu điểm khỏi hộp: gõ tiếp, Enter, Tab vẫn ở trong hộp.
    layer.addEventListener('mousedown', event => { if (event.target === layer) event.preventDefault(); });
    layer.addEventListener('click', event => { if (kind === 'xem' && event.target === layer && pressedOnLayer) box.close('dong', 'nen'); });
    function onKey(event) {
      // Nghe ở pha bắt của document để trình nghe Esc của trang phía sau (đóng ngăn kéo, bỏ chọn) không chạy theo.
      if (event.key !== 'Escape' || boxes.at(-1) !== box) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (busy || onEscape?.() === true) return;
      box.close(kind === 'hoi' ? 'thoi' : 'dong', 'esc');
    }
    document.addEventListener('keydown', onKey, true);

    // Trang đứng yên sau hộp: khóa cuộn, giữ chỗ thanh cuộn để bố cục không nhảy ngang.
    const hadScrollbar = window.innerWidth > document.documentElement.clientWidth;
    document.documentElement.classList.add('cn-dialog-open');
    if (hadScrollbar) document.documentElement.classList.add('cn-dialog-gutter');
    boxes.push(box);
    document.body.append(layer);
    sync();

    const saved = keepsDraft ? drafts.get(draftKey) : null;
    if (saved) { writeFields(main, saved); draftRow.hidden = false; }
    const first = kind === 'hoi' ? cancelButton : kind === 'nhap' ? main.querySelector('[autofocus]') ?? draftFields(main).find(field => !field.disabled) : null;
    (first ?? dialog).focus();
    return box;
  }

  globalThis.CongNoModal = { sync, open };
})();
