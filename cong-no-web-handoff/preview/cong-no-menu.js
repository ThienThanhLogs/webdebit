// @ts-check
/* Menu nổi dùng chung (MENU-COT-01, specs/v7-menu-cot.md): danh sách việc mở từ một nút. Kiểu dáng ở cong-no-thanh-phan.css (.cn-menu).
 * Hành vi theo mẫu Menu Button của W3C APG và Dropdown Menu của Radix UI; viết tay, không thêm thư viện.
 *
 * Quy ước nội dung:
 *   - Mỗi mục một việc, chữ ngắn, có hình bên trái. Mục mở hộp hỏi thì tên kết thúc bằng "…".
 *   - Việc chia nhóm theo phạm vi ảnh hưởng; nhãn nhóm (`label`) nói phạm vi đó, mục không nhắc lại.
 *   - Không có câu hướng dẫn, số tiền bị ảnh hưởng hay link gạch chân: hậu quả nằm ở hộp hỏi (CongNoModal, loại `hoi`).
 *
 * Bàn phím: mở ra thì đứng ở mục bật đầu tiên; mũi tên lên, xuống đi vòng và bỏ qua mục tắt (trong nhóm gọn, trái, phải cũng vậy); Home, End; Enter, Space chọn; Esc đóng,
 * về nút đã mở; Tab đóng rồi đi tiếp từ nút đó. Chuột rê tới mục nào thì tiêu điểm theo tới mục đó, nên không có hai mục cùng sáng.
 * Vị trí: dưới nút; thiếu chỗ thì lên trên; hai bên và trên dưới luôn cách mép màn 8px, dài quá thì cuộn trong menu. Cuộn trang thì
 * menu đi theo nút, nút bị che hay ra khỏi màn thì đóng. Cả trang mỗi lúc một menu. */
const CongNoMenu = (() => {
  'use strict';

  /** @typedef {'left'|'right'|'hide'|'remove'|'share'|'settings'|'plus'|'down'|'edit'|'trash'|'void'|'keep'} IconName */
  /** Một việc. `act` ghi vào data-act (test và trang nhận ra mục); `amount` là số ở mép phải; `href` là mục sang trang khác; `plain`: trong nhóm gọn,
   *  mục là chữ xanh không viền (việc khác loại với các nút cạnh nó).
   *  @typedef {{ label: string, icon: IconName, act?: string, amount?: string, disabled?: boolean, danger?: boolean, plain?: boolean, href?: string, run?: () => void }} Item */
  /** Một nhóm việc cùng phạm vi. `compact`: nhóm gọn, mỗi mục là một nút nhỏ không hình, xếp ngang rồi
   *  xuống dòng; cho danh sách tên dài mà ít khi dùng, đứng sau nhóm chính.
   *  @typedef {{ label?: string, compact?: boolean, items: Item[] }} Group */
  /** `opener` tìm lại nút đã mở: trang vẽ lại thì nút cũ mất, nút mới thay chỗ; trả null thì menu đóng. `name`: tên cho trình đọc màn hình.
   *  `fromCell`: menu chuột phải của một ô, không phải của nút; bấm lại ô đó cũng là bấm ra ngoài nên menu đóng (nút thì tự đóng ở click của nó).
   *  @typedef {{ name: string, opener: () => HTMLElement | null, groups: Group[], align?: 'start' | 'end', fromCell?: boolean }} Options */

  const EDGE = 8, GAP = 4;
  /** @type {Record<IconName, string>} */
  const ICONS = {
    left: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    hide: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/><path d="M4 20 20 4"/>',
    remove: '<path d="M6 6l12 12M18 6L6 18"/>',
    share: '<path d="M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4"/>',
    settings: '<path d="M4 7h8M18 7h2M4 17h2M12 17h8"/><circle cx="15" cy="7" r="2.5"/><circle cx="9" cy="17" r="2.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    edit: '<path d="M4 20l1-4L16 5l3 3L8 19zM13.5 7.5l3 3"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    keep: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    void: '<circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/>',
  };
  /** @param {IconName} name */
  const icon = name => `<svg class="cn-menu-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

  /** @type {{ el: HTMLElement, options: Options } | null} */
  let current = null;

  /** @param {string} tag @param {string} cls @param {string} [text] */
  function make(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  /** @param {Item} item @param {boolean} [compact] */
  function row(item, compact = false) {
    const node = make(item.href ? 'a' : 'button', `cn-menu-item${item.danger ? ' is-danger' : ''}${item.plain ? ' is-plain' : ''}`);
    if (item.href) node.setAttribute('href', item.href); else node.setAttribute('type', 'button');
    node.setAttribute('role', 'menuitem');
    node.tabIndex = -1;
    if (item.act) node.dataset.act = item.act;
    if (item.disabled) node.setAttribute('aria-disabled', 'true');
    if (!compact) node.innerHTML = icon(item.icon);
    node.append(make('span', 'cn-menu-text', item.label));
    if (item.amount) node.append(make('span', 'cn-menu-amount cn-money', item.amount));
    node.addEventListener('click', event => {
      if (item.disabled) { event.preventDefault(); return; }
      close();
      item.run?.();
    });
    node.addEventListener('pointermove', event => {
      if (event.pointerType === 'mouse' && !item.disabled && document.activeElement !== node) node.focus({ preventScroll: true });
    });
    return node;
  }
  /** @param {Group} group @param {number} index */
  function section(group, index) {
    const node = make('div', 'cn-menu-group');
    node.setAttribute('role', 'group');
    if (group.label) {
      const label = make('div', 'cn-menu-label');
      label.id = `cn-menu-label-${index}`;
      label.append(make('span', '', group.label));
      node.setAttribute('aria-labelledby', label.id);
      node.append(label);
    }
    const rows = group.items.map(item => row(item, group.compact));
    if (group.compact) {
      const list = make('div', 'cn-menu-compact');
      list.setAttribute('role', 'none');
      list.append(...rows);
      node.append(list);
    } else node.append(...rows);
    return node;
  }

  /** @param {HTMLElement} el @returns {HTMLElement[]} */
  const enabled = el => [...el.querySelectorAll('.cn-menu-item:not([aria-disabled="true"])')].map(node => /** @type {HTMLElement} */ (node));

  function place() {
    if (!current) return;
    const { el, options } = current, button = options.opener();
    if (!button) { close(false); return; }
    button.setAttribute('aria-expanded', 'true');
    const at = button.getBoundingClientRect(), page = document.documentElement;
    const full = el.scrollHeight + el.offsetHeight - el.clientHeight;   // chiều cao cần có, không phụ thuộc max-height đang đặt
    const below = page.clientHeight - at.bottom - GAP - EDGE, above = at.top - GAP - EDGE;
    const up = full > below && above > below;
    const tall = Math.min(full, Math.max(0, up ? above : below));
    const left = options.align === 'end' ? at.right - el.offsetWidth : at.left;
    el.style.maxHeight = `${tall}px`;
    el.style.top = `${up ? at.top - GAP - tall : at.bottom + GAP}px`;
    el.style.left = `${Math.max(EDGE, Math.min(left, page.clientWidth - el.offsetWidth - EDGE))}px`;
    el.dataset.side = up ? 'top' : 'bottom';
  }
  /** Nút đã mở menu ra khỏi màn, hay bị tiêu đề dính, cột ghim, mép khung cuộn che mất điểm giữa.
   *  @param {HTMLElement} button @param {HTMLElement} el */
  function covered(button, el) {
    const at = button.getBoundingClientRect();
    const top = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
    return !top || !(button.contains(top) || el.contains(top));
  }

  /** Đóng menu đang mở. `back`: trả tiêu điểm về nút đã mở (không trả khi người dùng vừa bấm sang chỗ khác). */
  function close(back = true) {
    if (!current) return;
    const { el, options } = current, button = options.opener();
    current = null;
    el.remove();
    button?.setAttribute('aria-expanded', 'false');
    if (back) button?.focus({ preventScroll: true });
  }

  /** @param {KeyboardEvent} event */
  function keys(event) {
    if (!current) return;
    const list = enabled(current.el), at = list.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    const go = /** @param {number} index */ index => { event.preventDefault(); list[(index + list.length) % list.length]?.focus(); };
    const flat = list[at]?.closest('.cn-menu-compact') != null;
    if (event.key === 'ArrowDown' || (flat && event.key === 'ArrowRight')) go(at + 1);
    else if (event.key === 'ArrowUp' || (flat && event.key === 'ArrowLeft')) go(at < 0 ? -1 : at - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(-1);
    else if (event.key === ' ' && list[at]?.matches('a')) { event.preventDefault(); list[at].click(); }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === 'Tab') close();   // không chặn phím: trình duyệt đi tiếp từ nút đã mở
  }

  /** Mở menu dưới `opener`. Menu khác đang mở thì đóng trước. @param {Options} options */
  function open(options) {
    close(false);
    const el = make('div', 'cn-menu');
    el.setAttribute('role', 'menu');
    el.setAttribute('aria-label', options.name);
    el.tabIndex = -1;
    el.append(...options.groups.filter(group => group.items.length || group.label).map(section));
    el.addEventListener('keydown', keys);
    document.body.append(el);
    current = { el, options };
    place();
    (enabled(el)[0] ?? el).focus({ preventScroll: true });
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('pointerdown', event => {
      const target = /** @type {Node} */ (event.target);
      if (!current || current.el.contains(target)) return;
      if (current.options.fromCell || !current.options.opener()?.contains(target)) close(false);
    }, true);
    window.addEventListener?.('scroll', event => {
      if (!current || current.el.contains(/** @type {Node} */ (event.target))) return;
      const button = current.options.opener();
      if (!button || covered(button, current.el)) close(false); else place();
    }, true);
    window.addEventListener?.('resize', () => close(false));
  }

  /** Có menu đang mở không; truyền nút vào thì hỏi riêng menu của nút đó (bấm lại nút là đóng). @param {Element} [button] */
  const isOpen = button => Boolean(current) && (!button || current?.options.opener() === button);

  return { open, close, place, isOpen, icon };
})();
if (typeof module !== 'undefined') module.exports = CongNoMenu;
