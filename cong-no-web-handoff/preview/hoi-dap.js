/* Ô chat hỏi đáp (HOI-WEB-01, specs/hoi-web.md): nút "Hỏi đáp" góc phải dưới, bấm mở khung chat. Câu hỏi đi qua API
 * (POST /api/v7/hoi) tới bộ não bot hỏi đáp trên máy chủ; trang hỏi lại kết quả theo mã (GET /api/v7/hoi/tra-loi), mỗi
 * lượt máy chủ chờ tối đa 15 giây. Máy chủ báo `bat` = false (không trong danh sách hỏi, bộ não chưa chạy) thì không vẽ gì.
 *
 * Chữ trả lời luôn gán bằng textContent, không HTML: hoi-dap-chu.js chỉ tách chữ thành đoạn, danh sách và số tiền in đậm
 * (HOI-WEB-01 mục 8). Nút "Mở trang" chỉ nhận trang .html của chính web.
 * Lịch sử khung, câu đang tra và cỡ khung (thường / phóng to) nằm trong sessionStorage của tab, nên chuyển trang vẫn thấy và vẫn
 * nhận được câu trả lời; đóng tab là hết. Không ghi gì lên sổ. Cần cong-no-net.js và hoi-dap-chu.js nạp trước.
 *
 * Nút "Báo sai" dưới câu đã trả lời (chốt 4/12/2026): POST /api/v7/hoi/bao-sai theo mã câu, bộ não ghi nhật ký để người xem lại.
 * Báo xong thành "Đã báo", không bấm lại; nút đổi tại chỗ, không vẽ lại khung, để focus và chỗ cuộn giữ nguyên.
 * "Thôi chờ" (mục 8): ngừng hỏi lại câu đang tra, hủy lượt đang chờ; câu trả lời về muộn bị bỏ, có nút Hỏi lại. */
globalThis.HoiDap = (() => {
  'use strict';
  const KEY = 'hoi-dap-v1';
  const MAX_ITEMS = 30;
  const MAX_QUESTION = 1000;
  const STALE_MS = 10 * 60 * 1000;          // máy chủ giữ câu trả lời 10 phút
  const LINK = /^\/[a-z0-9-]+\.html(\?[A-Za-z0-9_.~%&=+-]*)?$/;
  const ERRORS = new Set(['loi', 'error']);
  // Hình cố định trong mã, không có dữ liệu: gán bằng innerHTML được.
  const svg = path => '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" '
    + `stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
  const ICON = svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"></path>');
  const ICON_TO = svg('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"></path>');
  const ICON_NHO = svg('<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"></path>');
  const ICON_XUONG = svg('<path d="M12 5v14M5 12l7 7 7-7"></path>');
  const ICON_MO = svg('<path d="M5 12h14M13 6l6 6-6 6"></path>');
  const net = globalThis.CongNoNet;
  const chu = globalThis.HoiDapChu;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const state = load();
  let els = null;
  let polling = false;
  let ticker = null;
  let waitAbort = null;                      // lượt GET câu trả lời đang chờ: Thôi chờ hủy nó ngay
  const flagging = new Set();                // mã câu đang gửi "Báo sai"

  function load() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY));
      if (saved && Array.isArray(saved.items)) {
        return { open: saved.open === true, big: saved.big === true, items: saved.items.slice(-MAX_ITEMS), pending: saved.pending ?? null };
      }
    } catch { /* sessionStorage tắt hoặc dữ liệu hỏng: bắt đầu trống */ }
    return { open: false, big: false, items: [], pending: null };
  }

  function save() {
    state.items = state.items.slice(-MAX_ITEMS);
    try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* đầy hoặc bị tắt: khung vẫn chạy trong trang này */ }
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function iconButton(className, icon, label) {
    const button = el('button', className);
    button.type = 'button';
    button.innerHTML = icon;
    button.setAttribute('aria-label', label);
    button.title = label;
    return button;
  }

  function mount() {
    const root = el('div', 'hoi-dap');
    const button = el('button', 'hoi-dap-nut');
    button.type = 'button';
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'hoi-dap-khung');
    button.innerHTML = ICON;
    button.append('Hỏi đáp');
    const panel = el('section', 'hoi-dap-khung');
    panel.id = 'hoi-dap-khung';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', 'hoi-dap-ten');
    panel.hidden = true;
    const head = el('div', 'hoi-dap-dau');
    const badge = el('span', 'hoi-dap-huy-hieu');
    badge.innerHTML = ICON;
    const names = el('div', 'hoi-dap-tieu-de');
    const title = el('h2', '', 'Hỏi đáp');
    title.id = 'hoi-dap-ten';
    names.append(title, el('p', 'hoi-dap-phu', 'Chỉ đọc, không sửa sổ'));
    const fresh = el('button', 'hoi-dap-nut-phu', 'Câu mới');
    fresh.type = 'button';
    fresh.title = 'Xóa khung và ngữ cảnh, hỏi chuyện khác';
    const big = iconButton('hoi-dap-icon hoi-dap-to', ICON_TO, 'Phóng to khung');
    const close = el('button', 'hoi-dap-icon hoi-dap-dong', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Đóng khung hỏi đáp');
    close.title = 'Đóng (Esc)';
    head.append(badge, names, fresh, big, close);
    const body = el('div', 'hoi-dap-than');
    const log = el('div', 'hoi-dap-log');
    log.setAttribute('aria-live', 'polite');
    const down = iconButton('hoi-dap-xuong', ICON_XUONG, 'Xuống câu mới nhất');
    down.hidden = true;
    body.append(log, down);
    const form = el('form', 'hoi-dap-go');
    const input = el('textarea');
    input.rows = 1;
    input.maxLength = MAX_QUESTION;
    input.placeholder = 'Gõ câu hỏi, Enter để gửi';
    input.setAttribute('aria-label', 'Câu hỏi');
    const submit = el('button', 'hoi-dap-gui', 'Gửi');
    submit.type = 'submit';
    form.append(input, submit);
    panel.append(head, body, form);
    root.append(button, panel);
    document.body.append(root);
    els = { button, panel, fresh, big, close, log, down, form, input, submit };
    showSize();

    button.addEventListener('click', () => open(true));
    close.addEventListener('click', shut);
    fresh.addEventListener('click', startOver);
    big.addEventListener('click', () => { state.big = !state.big; save(); showSize(); });
    down.addEventListener('click', () => {
      const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      log.scrollTo({ top: log.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
      input.focus();
    });
    log.addEventListener('scroll', syncDown, { passive: true });
    // Esc đóng khung khi focus ở trong khung, hoặc rơi về body (nút vừa bấm bị vẽ lại); hộp của trang đang mở thì không đụng.
    document.addEventListener('keydown', event => {
      const where = document.activeElement;
      if (event.key === 'Escape' && !panel.hidden && (panel.contains(where) || where === document.body)) { event.preventDefault(); shut(); }
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const question = input.value.trim();
      if (!question || state.pending) return;
      input.value = '';
      grow();
      send(question);
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); form.requestSubmit(); }
    });
    input.addEventListener('input', () => { grow(); syncButtons(); });
  }

  function grow() {
    els.input.style.height = 'auto';
    els.input.style.height = `${els.input.scrollHeight + 2}px`;
  }

  function syncButtons() {
    els.submit.disabled = !els.input.value.trim() || Boolean(state.pending);
    els.fresh.hidden = !state.items.length;   // khung trống thì không có gì để xóa
    els.fresh.disabled = Boolean(state.pending);
  }

  // Cuộn lên đọc câu cũ (cách đáy hơn 80px) thì hiện nút ↓ về câu mới nhất.
  function syncDown() {
    const { log } = els;
    els.down.hidden = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  }

  function showSize() {
    els.panel.classList.toggle('is-to', state.big);
    els.big.innerHTML = state.big ? ICON_NHO : ICON_TO;
    const label = state.big ? 'Thu nhỏ khung' : 'Phóng to khung';
    els.big.setAttribute('aria-label', label);
    els.big.title = label;
    els.big.setAttribute('aria-pressed', String(state.big));
  }

  function open(focus) {
    state.open = true;
    save();
    els.panel.hidden = false;
    els.button.hidden = true;
    els.button.setAttribute('aria-expanded', 'true');
    render();
    if (focus) els.input.focus();
  }

  function shut() {
    state.open = false;
    save();
    els.panel.hidden = true;
    els.button.hidden = false;
    els.button.setAttribute('aria-expanded', 'false');
    els.button.focus();
  }

  // Trang đang mở: tên file không đuôi; tên khách do trang đánh dấu [data-hoi-dap-khach] (đầu Sổ khách), không có thì rỗng.
  const page = () => location.pathname.split('/').pop().replace(/\.html$/, '');
  // Sổ khách ghi tạm "#<mã sổ>" tới khi danh sách khách tải xong: coi như chưa có tên.
  const customer = () => {
    const name = document.querySelector('[data-hoi-dap-khach]')?.textContent.trim() ?? '';
    return /^#\d+$/.test(name) ? '' : name;
  };
  let waitName = null;

  function intro() {
    const box = el('div', 'hoi-dap-mo-dau');
    box.append(el('p', 'hoi-dap-chao', 'Hỏi về công nợ, tiền thu, chuyến, đối soát với Sheet.'),
      el('p', '', 'Máy tra trên web rồi trả lời, số luôn kèm nguồn. Thử hỏi:'));
    const list = el('div', 'hoi-dap-mau');
    const name = customer();
    for (const sample of chu.goiY(page(), name)) {
      const pick = el('button');
      pick.type = 'button';
      pick.append(el('span', '', sample));
      pick.insertAdjacentHTML('beforeend', ICON_MO);
      pick.addEventListener('click', () => { send(sample); els.input.focus(); });   // nút mẫu biến mất khi vẽ lại: giữ focus trong khung
      list.append(pick);
    }
    box.append(list);
    // Sổ khách vẽ đầu trang sau khi tải sổ: khung mở sẵn từ trang trước có thể vẽ trước tên khách. Chờ tên tối đa 10 giây rồi vẽ lại.
    if (!name && /[?&]customer=/.test(location.search) && !waitName) {
      waitName = new MutationObserver(() => {
        if (!customer()) return;
        stopWaitName();
        if (!state.items.length && !state.pending) render();
      });
      waitName.observe(document.body, { childList: true, subtree: true });
      setTimeout(stopWaitName, 10000);
    }
    return box;
  }

  function stopWaitName() {
    waitName?.disconnect();
    waitName = null;
  }

  // Một dòng chữ đã tách: số tiền và chữ **…** in đậm; số tiền dùng chữ số cùng độ rộng.
  function line(target, pieces) {
    for (const piece of pieces) {
      target.append(piece.dam ? el('strong', piece.tien ? 'hoi-dap-tien' : '', piece.chu) : document.createTextNode(piece.chu));
    }
    return target;
  }

  function textNode(text) {
    const box = el('div', 'hoi-dap-chu');
    for (const block of chu.phanTich(text)) {
      let node;
      if (block.loai === 'p') node = line(el('p'), block.doan);
      else {
        node = el(block.loai);
        for (const item of block.muc) {
          const li = line(el('li'), item.doan);
          if (item.so !== undefined) li.value = item.so;
          node.append(li);
        }
      }
      if (block.cach) node.classList.add('cach');
      box.append(node);
    }
    return box;
  }

  function questionNode(item) {
    const row = el('div', 'hoi-dap-hoi-dong');
    row.append(el('div', 'hoi-dap-hoi', item.text));
    if (item.at) {
      const time = el('time', 'hoi-dap-gio', chu.gio(item.at));
      time.dateTime = new Date(item.at).toISOString();
      row.append(time);
    }
    return row;
  }

  function answerNode(item, index) {
    const box = el('div', `hoi-dap-dap${item.error ? ' loi' : ''}${item.thoi ? ' thoi' : ''}`);
    box.append(textNode(item.text));
    if (item.notes?.length) {
      const notes = el('ul', 'hoi-dap-ghi');
      for (const note of item.notes) notes.append(el('li', '', note));
      box.append(notes);
    }
    const actions = el('div', 'hoi-dap-viec');
    if (typeof item.link === 'string' && LINK.test(item.link)) {
      const link = el('a', '', 'Mở trang');
      link.href = item.link;
      link.insertAdjacentHTML('beforeend', ICON_MO);
      actions.append(link);
    }
    let flagError = null;
    if (item.ma && !item.error) {
      flagError = el('p', 'hoi-dap-bao-loi');
      flagError.hidden = true;
      actions.append(flagButton(item, flagError));
    }
    if (item.retry && index === state.items.length - 1 && !state.pending) {
      const again = el('button', '', 'Hỏi lại');
      again.type = 'button';
      again.addEventListener('click', () => { state.items.pop(); send(item.retry, true); });
      actions.append(again);
    }
    if (actions.childElementCount) box.append(actions);
    if (flagError) box.append(flagError);
    return box;
  }

  // Đang gửi hay đã báo thì nút giữ focus (aria-disabled, không disabled) nhưng bấm không gửi lại.
  function showFlag(button, item) {
    const busy = flagging.has(item.ma);
    button.textContent = item.flagged ? 'Đã báo' : 'Báo sai';
    if (busy) button.prepend(el('span', 'hoi-dap-quay'));
    button.title = item.flagged ? 'Đã báo câu này sai, sẽ có người xem lại' : 'Báo câu trả lời này sai để người xem lại';
    button.setAttribute('aria-disabled', String(Boolean(item.flagged) || busy));
    if (busy) button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy');
  }

  function flagButton(item, flagError) {
    const button = el('button', 'hoi-dap-bao');
    button.type = 'button';
    showFlag(button, item);
    button.addEventListener('click', async () => {
      if (item.flagged || flagging.has(item.ma)) return;
      flagging.add(item.ma);
      flagError.hidden = true;
      showFlag(button, item);
      let problem = null;
      try {
        await net.postJson('/api/v7/hoi/bao-sai', { ma: item.ma }, { what: 'báo sai' });
        item.flagged = true;
        save();
      } catch (error) {
        problem = net.messageOf(error, 'Chưa báo được. Bấm Báo sai lại.');
      } finally {
        flagging.delete(item.ma);
      }
      if (!button.isConnected) { render(); return; }   // khung vừa vẽ lại (có câu trả lời mới): vẽ lại theo trạng thái mới
      showFlag(button, item);
      flagError.textContent = problem ?? '';
      flagError.hidden = !problem;
    });
    return button;
  }

  function waitingText() {
    const seconds = Math.max(0, Math.round((Date.now() - state.pending.at) / 1000));
    return `Đang tra… ${seconds} giây`;
  }

  function waitingNode() {
    const wait = el('div', 'hoi-dap-dap hoi-dap-cho');
    const dots = el('span', 'hoi-dap-cham');
    dots.append(el('span'), el('span'), el('span'));
    const text = el('span', 'hoi-dap-cho-chu', waitingText());
    text.setAttribute('aria-live', 'off');   // đồng hồ đếm giây không đọc to mỗi giây
    const stop = el('button', 'hoi-dap-thoi', 'Thôi chờ');
    stop.type = 'button';
    stop.title = 'Ngừng chờ câu này; hỏi lại sau được';
    stop.addEventListener('click', giveUp);
    wait.append(dots, text, stop);
    ticker = setInterval(() => { if (state.pending) text.textContent = waitingText(); }, 1000);
    return wait;
  }

  function render() {
    if (!els) return;
    const log = els.log;
    log.replaceChildren();
    if (!state.items.length && !state.pending) log.append(intro());
    state.items.forEach((item, index) => log.append(item.k === 'q' ? questionNode(item) : answerNode(item, index)));
    clearInterval(ticker);
    if (state.pending) log.append(waitingNode());
    log.scrollTop = log.scrollHeight;
    syncDown();
    syncButtons();
  }

  function fail(question, message) {
    state.pending = null;
    state.items.push({ k: 'a', text: message, error: true, retry: question });
    save();
    render();
  }

  function giveUp() {
    const pending = state.pending;
    if (!pending) return;
    state.pending = null;
    waitAbort?.abort();
    state.items.push({ k: 'a', text: 'Đã thôi chờ câu này. Bấm Hỏi lại để hỏi lần nữa.', thoi: true, retry: pending.question });
    save();
    render();
    els.input.focus();
  }

  async function send(question, again = false) {
    question = question.trim().slice(0, MAX_QUESTION);
    if (!question || state.pending) return;
    if (!again) state.items.push({ k: 'q', text: question, at: Date.now() });
    const mine = { question, at: Date.now(), ma: null };
    state.pending = mine;
    save();
    render();
    try {
      const body = await net.postJson('/api/v7/hoi', { cau_hoi: question }, { what: 'câu hỏi' });
      if (state.pending !== mine) return;   // đã bấm Thôi chờ trong lúc gửi
      mine.ma = body.ma;
      save();
      poll();
    } catch (error) {
      if (state.pending === mine) fail(question, net.messageOf(error, 'Chưa gửi được câu hỏi. Bấm Hỏi lại.'));
    }
  }

  async function poll() {
    if (polling) return;
    polling = true;
    let misses = 0;
    try {
      while (state.pending?.ma) {
        const { ma, question } = state.pending;
        waitAbort = new AbortController();
        try {
          const body = await net.fetchJson(`/api/v7/hoi/tra-loi?ma=${encodeURIComponent(ma)}`, { what: 'câu trả lời', signal: waitAbort.signal });
          if (state.pending?.ma !== ma) continue;   // đã thôi chờ (hay đã hỏi câu khác): bỏ câu về muộn
          misses = 0;
          if (!body.xong) { await sleep(500); continue; }   // máy chủ đã chờ tới 15 giây; khi nó trả ngay (đông người) thì nghỉ chút
          state.pending = null;
          const error = ERRORS.has(body.ket_qua);
          state.items.push({ k: 'a', text: String(body.tra_loi ?? ''), notes: Array.isArray(body.ghi_chu) ? body.ghi_chu.map(String) : [],
            link: LINK.test(body.mo ?? '') ? body.mo : null, error, retry: error ? question : null,
            ma: body.ket_qua === 'answered' ? ma : null });   // chỉ câu đã trả lời mới báo sai được
          save();
          render();
        } catch (error) {
          if (state.pending?.ma !== ma) continue;
          if (error.status === 404) { fail(question, 'Máy chủ vừa khởi động lại nên mất câu này. Bấm Hỏi lại.'); return; }
          misses += 1;
          if (misses >= 3) { fail(question, net.messageOf(error, 'Chưa nhận được câu trả lời. Bấm Hỏi lại.')); return; }
          await sleep(3000);
        }
      }
    } finally {
      polling = false;
      waitAbort = null;
    }
  }

  function startOver() {
    if (state.pending) return;
    state.items = [];
    save();
    render();
    els.input.focus();
    // Bộ não xóa ngữ cảnh khi nhận "câu mới"; kết quả không cần đọc.
    net.postJson('/api/v7/hoi', { cau_hoi: 'câu mới' }, { what: 'câu hỏi' }).catch(() => {});
  }

  async function start() {
    if (!net || !chu || !document.body) return;
    let status;
    try { status = await net.fetchJson('/api/v7/hoi', { what: 'ô hỏi đáp' }); } catch { return; }
    if (status?.bat !== true) return;
    mount();
    const pending = state.pending;
    if (pending && (!pending.ma || Date.now() - pending.at > STALE_MS)) {
      fail(pending.question, 'Câu hỏi bị ngắt khi chuyển trang. Bấm Hỏi lại.');
    }
    if (state.open) open(false);
    if (state.pending?.ma) poll();
  }

  start();
  return { send };
})();
