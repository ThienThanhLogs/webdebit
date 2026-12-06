/* Lệnh "/" và chọn khách "@" trong ô gõ của trang Hỏi đáp (6/12/2026, mục tiêu bot hỏi đáp toàn diện "như Claude Code").
 *
 * - Gõ "/" ở đầu ô: bảng lệnh hiện ngay trên ô gõ, gõ tiếp để lọc; ↑↓ chọn, Enter hay Tab dùng, Esc đóng. Lệnh hỏi sẵn thì gửi
 *   luôn; câu mẫu có "@" thì điền vào ô và mở chọn khách; lệnh việc (Cuộc mới, Chép) gọi hàm trang đưa vào.
 * - Gõ "@" rồi vài chữ tên (không cần dấu): danh sách khách lấy từ /api/v7/customers (cùng một lần đọc với menu, cong-no-net.js);
 *   chọn thì điền "TÊN (sổ N)" để bot biết đúng sổ khi nhiều sổ trùng tên (bộ chặn sổ của bot nhận mã sổ có trong câu).
 *
 * Chỉ đổi chữ trong ô gõ, không ghi gì. Tên khách gán bằng textContent. Cần cong-no-format.js, cong-no-net.js nạp trước. */
globalThis.HoiDapLenh = (() => {
  'use strict';
  const MAX_SHOWN = 8;
  // `cau`: câu gửi đi. Có "@" thì điền rồi mở chọn khách ở chỗ "@" đầu tiên; kết thúc bằng khoảng trắng thì điền để gõ tiếp.
  const LENH = [
    { ma: 'no', ta: 'Nợ một khách', cau: '@ còn nợ bao nhiêu, quá hạn bao nhiêu?' },
    { ma: 'thang', ta: 'Nợ từng tháng của một khách', cau: 'Nợ từng tháng năm nay của @' },
    { ma: 'so-sanh', ta: 'So sánh hai khách cạnh nhau', cau: 'So sánh nợ của @ với ' },
    { ma: 'tong-quan', ta: 'Tình hình nợ cả sổ', cau: 'Tình hình nợ cả sổ: tổng nợ, quá hạn, tuổi nợ' },
    { ma: 'tre-han', ta: 'Khách trễ từ 3 tháng', cau: 'Khách nào trễ từ 3 tháng, mỗi khách nợ bao nhiêu?' },
    { ma: 'thu', ta: 'Tiền thu tháng này', cau: 'Tháng này đã thu được bao nhiêu, từ những khách nào?' },
    { ma: 'cont', ta: 'Tìm một số container', cau: 'Container ' },
    { ma: 'giup', ta: 'Bot tra được những gì', cau: 'Bạn tra được những gì? Kể các loại câu hỏi và màn bạn dựng được.' },
    { ma: 'moi', ta: 'Cuộc mới: hỏi chuyện khác, cuộc này vẫn lưu', viec: 'moi' },
    { ma: 'chep', ta: 'Chép câu trả lời gần nhất', viec: 'chep' },
  ];
  const format = typeof CongNoFormat !== 'undefined' ? CongNoFormat : null;
  const net = globalThis.CongNoNet;
  const fold = text => (format ? format.fold(text) : String(text ?? '').toLowerCase());

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Khách khớp chữ gõ sau "@": tên, tên hiển thị hay tên khác chứa chữ đó (không dấu); khớp ở đầu một chữ lên trước, sổ ngừng sau.
  function matchCustomers(rows, query) {
    const needle = fold(query);
    const found = [];
    for (const row of rows) {
      if (!row || !Number.isSafeInteger(row.id)) continue;
      const names = [row.display_name, row.name, ...(Array.isArray(row.aliases) ? row.aliases : [])].filter(name => typeof name === 'string');
      const folded = names.map(fold);
      if (needle && !folded.some(name => name.includes(needle))) continue;
      found.push({ row, starts: needle ? folded.some(name => name.startsWith(needle) || name.includes(` ${needle}`)) : true, label: row.display_name || row.name || `sổ ${row.id}` });
    }
    found.sort((a, b) => (b.starts - a.starts) || ((a.row.status === 'inactive') - (b.row.status === 'inactive'))
      || a.label.localeCompare(b.label, 'vi', { sensitivity: 'base' }) || a.row.id - b.row.id);
    return found.slice(0, MAX_SHOWN);
  }

  // Lệnh khớp chữ sau "/": mã lệnh bắt đầu bằng chữ đó, hay lời của lệnh chứa chữ đó.
  const matchCommands = query => LENH.filter(cmd => cmd.ma.startsWith(fold(query).replace(/ /g, '-')) || fold(cmd.ta).includes(fold(query)));

  /** Gắn vào ô gõ. `send(text)` gửi câu; `actions.moi()`, `actions.chep()` cho lệnh việc. Trả { close } để trang đóng bảng. */
  function gan({ input, anchor, send, actions = {} }) {
    const list = el('div', 'hdl-ds');
    list.id = 'hdl-ds';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    anchor.append(list);
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    let mode = null;          // 'lenh' | 'khach' | null
    let items = [];           // { text, meta, pick }
    let active = 0;
    let token = null;         // { start, end } của "/…" hay "@…" đang gõ
    let customers = null;     // mảng khách khi đã tải; 'loi' khi tải hỏng
    let loading = false;

    function close() {
      mode = null;
      items = [];
      list.hidden = true;
      list.replaceChildren();
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }

    // Mở phía trên ô gõ; phía trên không đủ chỗ cho cả bảng (ô gõ giữa màn lúc chưa hỏi gì) mà phía dưới rộng hơn thì mở phía dưới.
    // Chừa 64px trên cùng cho thanh tiêu đề và nút menu điện thoại. Cao tối đa bằng chỗ trống bên đó; dài hơn thì cuộn trong bảng.
    function place() {
      const box = anchor.getBoundingClientRect();
      const above = box.top - 64;
      const below = window.innerHeight - box.bottom - 12;
      const down = above < 320 && below > above;
      list.classList.toggle('duoi', down);
      list.style.maxHeight = `${Math.max(Math.min(down ? below : above, 320), 120)}px`;
    }

    function draw(note) {
      list.replaceChildren();
      if (note) list.append(el('p', 'hdl-ghi', note));
      items.forEach((item, index) => {
        const row = el('div', `hdl-dong${index === active ? ' chon' : ''}`);
        row.id = `hdl-dong-${index}`;
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(index === active));
        row.append(el('span', 'hdl-ten', item.text), el('span', 'hdl-phu', item.meta));
        row.addEventListener('mousedown', event => { event.preventDefault(); item.pick(); });   // giữ focus ở ô gõ
        list.append(row);
      });
      list.hidden = !note && !items.length;
      if (!list.hidden) place();
      input.setAttribute('aria-expanded', String(!list.hidden));
      if (items.length) input.setAttribute('aria-activedescendant', `hdl-dong-${active}`);
      else input.removeAttribute('aria-activedescendant');
      list.querySelector('.chon')?.scrollIntoView({ block: 'nearest' });
    }

    // Thay đoạn "/…" hay "@…" đang gõ bằng `text`, để con trỏ ở `caret` (mặc định cuối đoạn mới), báo trang ô gõ đã đổi.
    function replace(text, caret = text.length) {
      const value = input.value;
      input.value = value.slice(0, token.start) + text + value.slice(token.end);
      const at = token.start + caret;
      input.setSelectionRange(at, at);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function useCommand(cmd) {
      close();
      if (cmd.viec) {
        replace('');
        actions[cmd.viec]?.();
        return;
      }
      const slot = cmd.cau.indexOf('@');
      if (slot < 0 && !cmd.cau.endsWith(' ')) {
        replace('');
        send(cmd.cau);
        return;
      }
      replace(cmd.cau, slot < 0 ? cmd.cau.length : slot + 1);   // con trỏ sau "@": bảng chọn khách mở ngay
    }

    function showCommands(query) {
      mode = 'lenh';
      items = matchCommands(query).map(cmd => ({ text: `/${cmd.ma}`, meta: cmd.ta, pick: () => useCommand(cmd) }));
      active = Math.min(active, Math.max(items.length - 1, 0));
      draw(items.length ? '' : 'Không có lệnh nào khớp.');
    }

    function showCustomers(query) {
      mode = 'khach';
      if (customers === null) {
        items = [];
        draw('Đang tải danh sách khách…');
        if (!loading && net?.customers) {
          loading = true;
          net.customers().then(body => { customers = Array.isArray(body?.customers) ? body.customers : 'loi'; })
            .catch(() => { customers = 'loi'; })
            .finally(() => { loading = false; if (mode === 'khach') update(); });
        }
        return;
      }
      if (customers === 'loi') { items = []; draw('Chưa tải được danh sách khách. Gõ tên khách bình thường cũng được.'); return; }
      items = matchCustomers(customers, query).map(({ row, label }) => ({
        text: label, meta: [`sổ ${row.id}`, row.commodity && format ? format.commodityText(row.commodity, row.transport_mode) : row.commodity]
          .filter(Boolean).join(' · '),
        // Sau chỗ "@…" đã có khoảng trắng (câu mẫu của lệnh) thì không thêm khoảng trắng nữa.
        pick: () => { close(); replace(`${label} (sổ ${row.id})${input.value[token.end] === ' ' ? '' : ' '}`); },
      }));
      active = Math.min(active, Math.max(items.length - 1, 0));
      draw(items.length ? (query ? '' : 'Gõ vài chữ tên khách để lọc') : 'Không có khách nào khớp.');
    }

    // Đọc chữ trước con trỏ: "/…" ở đầu ô là lệnh; "@…" ngay sau đầu ô hay khoảng trắng là chọn khách.
    function update() {
      if (input.disabled || input.selectionStart !== input.selectionEnd) { close(); return; }
      const before = input.value.slice(0, input.selectionStart);
      const command = /^\/([^\s/]*)$/.exec(before);
      const mention = /(?:^|\s)@([^\s@()]{0,40})$/.exec(before);
      const previous = mode;
      if (command) {
        token = { start: 0, end: input.selectionStart };
        if (previous !== 'lenh') active = 0;
        showCommands(command[1]);
      } else if (mention) {
        token = { start: input.selectionStart - mention[1].length - 1, end: input.selectionStart };
        if (previous !== 'khach') active = 0;
        showCustomers(mention[1]);
      } else close();
    }

    input.addEventListener('input', () => { active = 0; update(); });
    input.addEventListener('click', update);
    input.addEventListener('blur', close);
    // Pha bắt: chạy trước phím Enter gửi câu của trang khi bảng đang mở.
    input.addEventListener('keydown', event => {
      if (!mode || event.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(); return; }
      if (!items.length) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        active = (active + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
        draw('');
      } else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
        event.preventDefault();
        event.stopImmediatePropagation();
        items[active].pick();
      }
    }, true);
    return { close };
  }

  return { gan, matchCustomers, matchCommands, LENH };
})();
if (typeof module !== 'undefined') module.exports = globalThis.HoiDapLenh;
