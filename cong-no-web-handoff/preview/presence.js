/* PRESENCE-01: ai đang online, đang ở đâu, ô đang chọn (mức 1), mũi tên chuột người khác (mức 2) — specs/v7-ai-dang-online.md.
 * Dùng chung cho mọi trang V7 có .topbar. Báo vị trí qua POST /api/v7/presence, nhận danh sách qua SSE
 * /api/v7/presence/stream; mất SSE thì hỏi định kỳ. Chỉ là chỉ báo: lỗi mạng không ảnh hưởng sổ.
 * MOT-DUONG-01: cả trình duyệt chỉ một luồng SSE: một tab đang hiện giữ luồng, chuyển gói cho các tab khác (BroadcastChannel). */
(() => {
  'use strict';
  const COLORS = ['#c2410c', '#15803d', '#7c3aed', '#0e7490', '#be185d', '#a16207', '#1d4ed8', '#4b5563'];
  const HEARTBEAT = 10000, POLL = 2000, RETRY_STREAM = 30000, LOST_AFTER = 30000, DEBOUNCE = 150, MOVE_GAP = 200;
  const HIDE_KEY = 'presence-hide-pointers';
  const LINE = 'v7-presence-line';   // MOT-DUONG-01: tên khóa (Web Locks) và kênh (BroadcastChannel) của luồng dùng chung
  const PAGE_NAMES = { dashboard: 'Tổng quan', 'cong-no-theo-thang': 'Công nợ theo tháng', 'sheet-queue': 'Chuyến từ Sheet', 'viec-can-lam': 'Việc cần làm', 'doi-no': 'Đòi nợ', 'bang-thu': 'Bảng thu', 'zalo-chat': 'Chat Zalo', 'may-chay': 'Máy chạy', 'thong-tin-cty': 'Thông tin cty', 'nguoi-dung': 'Người dùng', 'lich-su-ghi-so': 'Lịch sử ghi sổ', 'chua-gia': 'Chưa giá' };
  const BOOK_LINK = /so-khach-v7-live\.html\?customer=([1-9][0-9]*)/;
  const { esc } = CongNoFormat;

  const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

  // Mã giữ trong `storage`: sessionStorage là mã tab, localStorage là mã trình duyệt (chung mọi tab).
  function savedId(storage, key) {
    const saved = storage.getItem(key);
    if (saved && /^[a-f0-9]{24}$/.test(saved)) return saved;
    const id = fresh();
    storage.setItem(key, id);
    return id;
  }

  function tabId() {
    try { return savedId(sessionStorage, 'presence-tab'); } catch { return fresh(); }
  }

  // Trình duyệt chia được một luồng cho mọi tab (Web Locks, BroadcastChannel, localStorage); không thì mỗi tab một luồng như trước.
  function browserId() {
    if (typeof EventSource !== 'function' || typeof BroadcastChannel !== 'function' || typeof navigator === 'undefined'
      || typeof navigator.locks?.request !== 'function') return null;
    try { return savedId(localStorage, 'presence-browser'); } catch { return null; }
  }

  function monthText(month) { return month ? `tháng ${Number(month.slice(5, 7))}/${month.slice(0, 4)}` : ''; }

  // options: page, customerId?, position() -> {month, cell}, decorate(people)?, onJump(person)?,
  // pointer() -> {row, col, fx, fy} | null và locate(anchor) -> ô (mức 2, chỉ sổ khách),
  // toggleHost? — chỗ đặt nút Ẩn/Hiện con trỏ (mặc định thanh trên; sổ khách đặt ở dải dưới đầu sổ, SO-GON-04).
  function start(options) {
    const topbar = document.querySelector('.topbar');
    if (!topbar || typeof fetch !== 'function') return null;
    const tab = tabId();
    const browser = browserId();
    const channel = browser ? new BroadcastChannel(LINE) : null;
    const names = new Map();
    let people = [], lastOk = Date.now(), lost = false, stream = null, polling = null, pending = null, namesAsked = false;
    let avatarsKey = '', lastMove = 0, moveTimer = null, hidePointers = false;
    try { hidePointers = localStorage.getItem(HIDE_KEY) === '1'; } catch { /* trình duyệt chặn lưu: mặc định hiện */ }
    const bar = document.createElement('div');
    bar.className = 'presence';
    bar.setAttribute('aria-label', 'Người đang mở web');
    topbar.append(bar);
    const pointers = options.pointer ? document.createElement('div') : null;
    const toggle = options.pointer ? document.createElement('button') : null;
    if (pointers) {
      pointers.className = 'presence-pointers';
      pointers.setAttribute('aria-hidden', 'true');
      document.body.append(pointers);
      toggle.type = 'button';
      toggle.className = 'presence-toggle';
      (options.toggleHost ?? topbar).append(toggle);
    }

    const sameBook = person => options.customerId != null && person.page === 'so-khach' && person.customer_id === options.customerId;
    const where = person => {
      if (person.page !== 'so-khach') return `đang ở ${PAGE_NAMES[person.page] ?? 'trang khác'}`;
      const book = sameBook(person) ? 'sổ này' : `sổ ${names.get(person.customer_id) ?? `khách #${person.customer_id}`}`;
      return `đang mở ${book}${person.month ? `, ${monthText(person.month)}` : ''}${person.cell?.editing ? ' · đang sửa' : ''}`;
    };

    async function loadNames() {
      if (namesAsked) return;
      namesAsked = true;
      try {
        const data = await CongNoNet.customers();
        for (const row of data?.customers ?? []) names.set(row.id, row.name);
        render();
      } catch { /* thiếu tên thì hiện mã sổ */ }
    }

    function render() {
      lost = Date.now() - lastOk > LOST_AFTER;
      bar.classList.toggle('presence-off', lost);
      if (people.some(person => person.page === 'so-khach' && !sameBook(person))) loadNames();
      const sorted = [...people].sort((a, b) => sameBook(b) - sameBook(a));
      // Con trỏ đổi 5 lần/giây; chỉ vẽ lại vòng tròn khi thông tin trên đó đổi, để chú thích đang mở không chớp.
      const key = JSON.stringify([lost, hidePointers, [...names], sorted.map(person => [person.id, person.name, person.color, person.page, person.customer_id, person.month, Boolean(person.cell?.editing)])]);
      if (key === avatarsKey) { decorate(); return; }
      avatarsKey = key;
      if (toggle) {
        toggle.textContent = hidePointers ? 'Hiện con trỏ' : 'Ẩn con trỏ';
        toggle.title = hidePointers ? 'Hiện mũi tên chuột của người khác' : 'Ẩn mũi tên chuột của người khác (vẫn thấy ô họ đang chọn)';
        toggle.setAttribute('aria-pressed', String(hidePointers));
      }
      bar.innerHTML = (lost ? '<span class="presence-lost">Không thấy được người khác</span>' : '') + sorted.map(person => {
        const text = `${person.name} · ${where(person)}`;
        return `<button type="button" class="presence-avatar${sameBook(person) ? '' : ' away'}" data-person="${esc(person.id)}" style="--pc:${COLORS[person.color % COLORS.length]}" aria-label="${esc(text)}">${esc(person.name.slice(0, 1).toUpperCase())}<span class="presence-tip" aria-hidden="true">${esc(text)}</span></button>`;
      }).join('') + (sorted.length > 3 ? `<span class="presence-more" title="${esc(sorted.slice(3).map(person => person.name).join(', '))}">+${sorted.length - 3}</span>` : '');
      decorate();
    }

    const observer = new MutationObserver(() => requestAnimationFrame(decorate));
    function decorate() {
      observer.disconnect();
      try {
        const shown = lost ? [] : people;
        for (const node of document.querySelectorAll('.presence-dots')) node.remove();
        // Mọi chỗ trỏ tới một sổ khách: liên kết mở sổ, hàng khách trên Tổng quan (data-khach).
        for (const link of document.querySelectorAll('a[href*="so-khach-v7-live.html?customer="],[data-khach]')) {
          if (link.closest('.topbar,.presence')) continue;
          const id = Number(link.dataset.khach ?? link.getAttribute('href').match(BOOK_LINK)?.[1]);
          const here = shown.filter(person => person.page === 'so-khach' && person.customer_id === id);
          if (!here.length) continue;
          const dots = document.createElement('span');
          dots.className = 'presence-dots';
          dots.innerHTML = here.map(person => `<span class="presence-dot" style="--pc:${COLORS[person.color % COLORS.length]}" title="${esc(person.name)} đang mở sổ này" role="img" aria-label="${esc(person.name)} đang mở sổ này"></span>`).join('');
          (link.querySelector('.nm') ?? link).append(dots);
        }
        options.decorate?.(shown.filter(sameBook), COLORS);
        drawPointers();
      } finally {
        observer.observe(document.body, { childList: true, subtree: true });
      }
    }

    // Mũi tên neo theo ô (dòng + cột + phần nghìn trong ô), nên đúng chỗ dù hai máy khác cỡ màn hình, zoom hay cuộn.
    function drawPointers() {
      if (!pointers) return;
      const keep = new Map([...pointers.children].map(node => [node.dataset.id, node]));
      const shown = lost || hidePointers ? [] : people.filter(person => sameBook(person) && person.pointer);
      for (const person of shown) {
        const cell = options.locate(person.pointer);
        const box = cell?.getBoundingClientRect();
        if (!box || !box.width) continue;
        let node = keep.get(person.id);
        keep.delete(person.id);
        if (!node) {
          node = document.createElement('div');
          node.className = 'presence-pointer';
          node.dataset.id = person.id;
          const color = COLORS[person.color % COLORS.length];
          node.style.setProperty('--pc', color);
          node.innerHTML = `<svg width="18" height="22" viewBox="0 0 18 22"><path d="M1 1l15 11-7 1-3 7z" fill="${color}" stroke="#fff" stroke-width="1.5"/></svg><b>${esc(person.name)}</b>`;
          pointers.append(node);
        }
        node.style.left = `${box.left + scrollX + box.width * person.pointer.fx / 1000}px`;
        node.style.top = `${box.top + scrollY + box.height * person.pointer.fy / 1000}px`;
      }
      for (const node of keep.values()) node.remove();
    }

    function update(list) {
      lastOk = Date.now();
      if (Array.isArray(list)) people = list.filter(person => person && typeof person.name === 'string' && Number.isInteger(person.color));
      render();
    }

    function body(page = options.page) {
      const position = page ? (options.position?.() ?? {}) : {};
      return JSON.stringify({ tab, ...(browser ? { browser } : {}), page, customer_id: page ? options.customerId ?? null : null,
        month: position.month ?? null, cell: position.cell ?? null,
        pointer: page && !document.hidden ? options.pointer?.() ?? null : null });
    }

    async function send() {
      try {
        const response = await fetch('/api/v7/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body() });
        if (response.ok) update((await response.json()).people);
      } catch { /* mất mạng: nhịp sau gửi lại */ }
    }

    function report() {
      clearTimeout(pending);
      pending = setTimeout(send, DEBOUNCE);
    }

    // Chuột di: gửi ngay nhưng tối đa 5 lần/giây; lần cuối luôn được gửi.
    function move() {
      clearTimeout(moveTimer);
      const wait = lastMove + MOVE_GAP - Date.now();
      if (wait > 0) { moveTimer = setTimeout(move, wait); return; }
      lastMove = Date.now();
      clearTimeout(pending);
      send();
    }

    function poll(on) {
      if (on && !polling) polling = setInterval(send, POLL);
      if (!on && polling) { clearInterval(polling); polling = null; }
    }

    // Gói presence: luồng riêng của tab {people}, luồng chung của trình duyệt {tabs: {mã tab: people}} (MOT-DUONG-01).
    function onPresence(data) {
      if (!data || typeof data !== 'object') return;
      if (!data.tabs) update(data.people);
      else if (Object.hasOwn(data.tabs, tab)) update(data.tabs[tab]);
    }

    // SO-DOI-TUC-THI-01: máy chủ báo sổ vừa đổi (customers: mã sổ, null = mọi sổ). Trang nào cần thì nghe 'v7:books-changed'.
    function onBooks(customers) {
      if (customers !== null && !Array.isArray(customers)) return;
      window.dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers } }));
    }

    // Cổng 8445 là HTTP/1.0: mỗi luồng SSE chiếm hẳn một kết nối, mà Chrome chỉ mở 6 kết nối tới một địa chỉ. Đủ 6 tab mở web
    // (kể cả tab nền) là mọi yêu cầu khác của mọi tab phải chờ một luồng đóng (tới 10 phút): 3/12/2026 Báo cáo tháng đứng ở
    // "Đang xem máy giữ…" dù máy chủ trả trong 0,4 giây. Nên cả trình duyệt chỉ một luồng (MOT-DUONG-01): tab đang hiện xin
    // khóa LINE; tab giữ khóa mở luồng và chuyển mọi gói qua kênh LINE; tab ẩn trả khóa cho tab đang hiện khác (hoặc thôi
    // xin) và chỉ còn nhịp giữ chỗ 10 giây. Trình duyệt không chia được (browser null) thì mỗi tab đang hiện một luồng.
    let retry = null, leading = null;
    const share = message => { if (leading?.held) channel.postMessage(message); };

    function openStream() {
      clearTimeout(retry);
      retry = null;
      if (stream || document.hidden || (channel && !leading?.held)) return;
      if (typeof EventSource !== 'function') { poll(true); return; }
      const source = new EventSource(`/api/v7/presence/stream?tab=${tab}${browser ? `&browser=${browser}` : ''}`);
      stream = source;
      source.onopen = () => { poll(false); lastOk = Date.now(); share({ kind: 'line', ok: true }); };
      source.addEventListener('presence', event => {
        let data;
        try { data = JSON.parse(event.data); } catch { return; }   // gói hỏng: chờ gói sau
        onPresence(data);
        if (data?.tabs) share({ kind: 'presence', tabs: data.tabs });
      });
      source.addEventListener('books', event => {
        let customers;
        try { customers = JSON.parse(event.data).customers; } catch { return; }
        onBooks(customers);
        share({ kind: 'books', customers });
      });
      source.onerror = () => {
        if (source !== stream || source.readyState !== EventSource.CLOSED) return;   // luồng cũ, hoặc đang tự nối lại
        stream = null;
        poll(true);
        share({ kind: 'line', ok: false });   // các tab khác cũng hỏi định kỳ tới khi luồng mở lại
        retry = setTimeout(openStream, RETRY_STREAM);
      };
    }

    function closeStream() {
      clearTimeout(retry);
      retry = null;
      stream?.close();
      stream = null;
      poll(false);   // tab ẩn chỉ còn nhịp giữ chỗ 10 giây
    }

    function lead() {
      if (document.hidden) return;
      if (!channel) { openStream(); return; }
      if (leading) return;
      const me = { abort: new AbortController(), release: null, held: false };
      leading = me;
      navigator.locks.request(LINE, { signal: me.abort.signal }, () => new Promise(release => {
        if (leading !== me) { release(); return; }   // vừa thôi xin đúng lúc tới lượt
        me.release = release;
        me.held = true;
        openStream();
      })).catch(() => { /* thôi xin trước khi tới lượt (tab ẩn) */ }).finally(() => { if (leading === me) leading = null; });
      channel.postMessage({ kind: 'hello' });   // tab đang giữ luồng báo lại luồng có chạy không
    }

    function stepDown() {
      const me = leading;
      leading = null;
      closeStream();
      me?.abort.abort();   // chưa tới lượt: thôi xin
      me?.release?.();     // đang giữ: trả khóa, tab đang hiện kế tiếp mở luồng
    }

    channel?.addEventListener('message', ({ data }) => {
      if (!data) return;
      if (leading?.held) {
        if (data.kind === 'hello') share({ kind: 'line', ok: stream?.readyState === 1 });
        return;
      }
      if (document.hidden) return;   // tab ẩn không vẽ, không đọc sổ; hiện lại thì trang tự đọc lại
      if (data.kind === 'presence' && data.tabs) onPresence(data);
      else if (data.kind === 'books') onBooks(data.customers);
      else if (data.kind === 'line') {
        poll(!data.ok);
        if (data.ok) lastOk = Date.now();
      }
    });

    bar.addEventListener('click', event => {
      const button = event.target.closest('.presence-avatar');
      const person = button && people.find(item => item.id === button.dataset.person);
      if (person && sameBook(person)) options.onJump?.(person);
    });
    toggle?.addEventListener('click', () => {
      hidePointers = !hidePointers;
      try { localStorage.setItem(HIDE_KEY, hidePointers ? '1' : '0'); } catch { /* không nhớ được cũng không sao */ }
      render();
    });
    if (pointers) {
      let frame = 0;
      const redraw = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(drawPointers); };
      addEventListener('scroll', redraw, { capture: true, passive: true });
      addEventListener('resize', redraw);
    }
    document.addEventListener('focusin', report);
    document.addEventListener('focusout', report);
    // Rời tab: mũi tên biến ngay. Quay lại: báo ngay, không đợi nhịp; tab ẩn lâu bị trình duyệt làm chậm hẹn giờ nên đừng coi là mất kết nối.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stepDown();
      else {
        lastOk = Date.now();
        lead();
      }
      send();
    });
    addEventListener('pagehide', () => {
      try { fetch('/api/v7/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body(null), keepalive: true }).catch(() => {}); } catch { /* đóng tab */ }
    });
    setInterval(send, HEARTBEAT);
    setInterval(() => { if ((Date.now() - lastOk > LOST_AFTER) !== lost) render(); }, 5000);
    render();
    send();
    lead();
    return { report, move, people: () => people, sameBook };
  }

  window.Presence = { start, COLORS };
  // Trang không có phần riêng (Tổng quan, ma trận) tự bật qua <body data-presence="…">.
  const page = typeof document !== 'undefined' ? document.body?.dataset.presence : null;
  if (page) start({ page });
})();
