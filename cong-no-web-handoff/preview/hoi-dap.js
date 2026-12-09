/* Khung chat nổi Hỏi đáp (HOI-WEB-01 mục 8, specs/hoi-web.md): nút "Hỏi đáp" góc phải dưới mọi trang, bấm mở khung chat. Phiên
 * hỏi (gửi câu, chờ trả lời, Thôi chờ, Báo sai, Cuộc mới, lịch sử trong tab) ở hoi-dap-chung.js, dùng chung với trang Hỏi đáp
 * (HOI-MAN-01): nút mở trang trên đầu khung sang trang đó, cuộc hỏi vẫn tiếp. Máy chủ báo `bat` = false (không trong danh sách
 * hỏi, bộ não chưa chạy) thì không vẽ gì. Cỡ khung (thường / phóng to) và khung đang mở nhớ trong tab.
 *
 * Nút "Mở trang" dưới câu trả lời chỉ nhận trang .html của chính web. Nút "Báo sai" báo xong thành "Đã báo", không bấm lại; nút
 * đổi tại chỗ, không vẽ lại khung, để focus và chỗ cuộn giữ nguyên. Cần cong-no-net.js, hoi-dap-chu.js, hoi-dap-chung.js nạp trước. */
globalThis.HoiDap = (() => {
  'use strict';
  // Hình cố định trong mã, không có dữ liệu: gán bằng innerHTML được.
  const svg = path => '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" '
    + `stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
  const ICON = svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"></path>');
  const ICON_TO = svg('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"></path>');
  const ICON_NHO = svg('<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"></path>');
  const ICON_XUONG = svg('<path d="M12 5v14M5 12l7 7 7-7"></path>');
  const ICON_MO = svg('<path d="M5 12h14M13 6l6 6-6 6"></path>');
  // Ô vuông có mũi tên ra ngoài: mở trang Hỏi đáp (HOI-MAN-01).
  const ICON_TRANG = svg('<path d="M14 4h6v6M20 4l-8 8"></path><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"></path>');
  const chu = globalThis.HoiDapChu;
  const phien = globalThis.HoiDapChung;
  const state = phien?.state;
  const { el, textNode, LINK, MAX_QUESTION } = phien ?? {};
  let els = null;
  let ticker = null;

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
    fresh.title = 'Bắt đầu cuộc hỏi mới; cuộc này vẫn lưu ở trang Hỏi đáp';
    const big = iconButton('hoi-dap-icon hoi-dap-to', ICON_TO, 'Phóng to khung');
    const full = el('a', 'hoi-dap-icon hoi-dap-trang');
    full.href = '/hoi-dap.html';
    full.innerHTML = ICON_TRANG;
    full.setAttribute('aria-label', 'Mở trang Hỏi đáp');
    full.title = 'Mở trang Hỏi đáp (cuộc hỏi vẫn tiếp)';
    const close = el('button', 'hoi-dap-icon hoi-dap-dong', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Đóng khung hỏi đáp');
    close.title = 'Đóng (Esc)';
    head.append(badge, names, fresh, big, full, close);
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
    big.addEventListener('click', () => { state.big = !state.big; phien.save(); showSize(); });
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
      phien.send(question);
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
    phien.save();
    els.panel.hidden = false;
    els.button.hidden = true;
    els.button.setAttribute('aria-expanded', 'true');
    render();
    if (focus) els.input.focus();
  }

  function shut() {
    state.open = false;
    phien.save();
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
    box.append(el('p', 'hoi-dap-chao', 'Hỏi về công nợ, tiền thu, chuyến, số cont, ai sửa sổ.'),
      el('p', '', 'Máy tra trên web rồi trả lời, số luôn kèm nguồn. Thử hỏi:'));
    const list = el('div', 'hoi-dap-mau');
    const name = customer();
    for (const sample of chu.goiY(page(), name)) {
      const pick = el('button');
      pick.type = 'button';
      pick.append(el('span', '', sample));
      pick.insertAdjacentHTML('beforeend', ICON_MO);
      pick.addEventListener('click', () => { phien.send(sample); els.input.focus(); });   // nút mẫu biến mất khi vẽ lại: giữ focus trong khung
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

  function questionNode(item) {
    const row = el('div', 'hoi-dap-hoi-dong');
    row.append(el('div', 'hoi-dap-hoi', item.text));
    if (item.anh) row.append(el('span', 'hoi-dap-gio', 'Kèm một ảnh'));   // gửi từ trang Hỏi đáp; khung nổi không vẽ ảnh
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
    // Nút mở đúng chỗ bot đặt (HOI-LAM-01 mục 4): sổ, tháng, chuyến được tô; trùng link Mở trang thì không lặp.
    for (const place of item.error ? [] : item.moThem ?? []) {
      if (!LINK.test(place?.link ?? '') || place.link === item.link) continue;
      const open = el('a', 'hoi-dap-mo-cho');
      open.href = place.link;
      open.title = String(place.nhan ?? '');
      open.append(el('span', '', String(place.nhan ?? '')));
      open.insertAdjacentHTML('beforeend', ICON_MO);
      actions.append(open);
    }
    // Màn bot dựng (HOI-MAN-01 mục 4) chỉ vẽ trên trang Hỏi đáp: câu trả lời mới nhất có màn kèm nút mở trang đó ở màn này.
    if (item.man && !item.error && item === state.items.findLast(other => other.k === 'a' && other.man)) {
      const view = el('a', '', { bang: 'Xem bảng', cot: 'Xem biểu đồ', the_so: 'Xem thẻ số' }[item.man.loai] ?? 'Xem màn');
      view.href = '/hoi-dap.html#man';
      view.title = 'Mở trang Hỏi đáp, màn hiện bên phải câu trả lời';
      actions.append(view);
    }
    // Phiếu thu nháp bot soạn (HOI-LAM-01 mục 1): mỗi phiếu một nút mở Sổ khách với khung Ghi phiếu thu điền sẵn; bot không ghi gì.
    for (const draft of item.error ? [] : item.viec ?? []) {
      const open = el('button', 'hoi-dap-phieu', `Ghi phiếu: ${draft.ten}`);
      open.type = 'button';
      const amount = globalThis.CongNoFormat?.full(draft.so_tien_vnd) ?? draft.so_tien_vnd;
      open.title = `Mở sổ ${draft.ten} với khung Ghi phiếu thu điền sẵn ${amount}. Kiểm lại rồi tự bấm Ghi.`;
      open.addEventListener('click', () => phien.moPhieu(draft));
      actions.append(open);
    }
    let flagError = null;
    if (item.ma && !item.error) {
      flagError = el('p', 'hoi-dap-bao-loi');
      flagError.hidden = true;
      actions.append(flagButton(item, flagError));
    }
    // Câu có ảnh chỉ hỏi lại được khi ảnh còn trong trang (ảnh không lưu, HOI-MAN-01 mục 9).
    if (item.retry && index === state.items.length - 1 && !state.pending && (!item.anh || phien.anhCuoi())) {
      const again = el('button', '', 'Hỏi lại');
      again.type = 'button';
      again.addEventListener('click', () => { state.items.pop(); phien.send(item.retry, true, null, item.anh ? phien.anhCuoi() : null); });
      actions.append(again);
    }
    if (actions.childElementCount) box.append(actions);
    if (flagError) box.append(flagError);
    return box;
  }

  // Đang gửi hay đã báo thì nút giữ focus (aria-disabled, không disabled) nhưng bấm không gửi lại.
  function showFlag(button, item) {
    const busy = phien.flagging.has(item.ma);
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
      if (item.flagged || phien.flagging.has(item.ma)) return;
      flagError.hidden = true;
      const sent = phien.flag(item);   // đánh dấu đang gửi ngay, trước lượt chờ đầu tiên
      showFlag(button, item);
      const problem = await sent;
      if (!button.isConnected) { render(); return; }   // khung vừa vẽ lại (có câu trả lời mới): vẽ lại theo trạng thái mới
      showFlag(button, item);
      flagError.textContent = problem ?? '';
      flagError.hidden = !problem;
    });
    return button;
  }

  // Bot đã gọi công cụ thì nói việc đang làm ("Xem nợ của khách… 7 giây"), chưa thì "Đang tra…".
  const waitingText = () => {
    const steps = phien.cleanSteps(state.pending?.buoc);
    return `${steps.length ? phien.buocTen(steps.at(-1)) : 'Đang tra'}… ${phien.waitingSeconds()} giây`;
  };
  let waitLabel = null;

  function waitingNode() {
    const wait = el('div', 'hoi-dap-dap hoi-dap-cho');
    const dots = el('span', 'hoi-dap-cham');
    dots.append(el('span'), el('span'), el('span'));
    const text = el('span', 'hoi-dap-cho-chu', waitingText());
    waitLabel = text;
    text.setAttribute('aria-live', 'off');   // đồng hồ đếm giây không đọc to mỗi giây
    const stop = el('button', 'hoi-dap-thoi', 'Thôi chờ');
    stop.type = 'button';
    stop.title = 'Ngừng chờ câu này; hỏi lại sau được';
    stop.addEventListener('click', () => { phien.giveUp(); els.input.focus(); });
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

  function startOver() {
    if (state.pending) return;
    phien.startOver();
    els.input.focus();
  }

  async function start() {
    if (!phien || !chu || !document.body) return;
    if (await phien.start() !== 'bat') return;
    mount();
    phien.on(render);
    phien.onStep(() => { if (waitLabel?.isConnected) waitLabel.textContent = waitingText(); });
    if (state.open) open(false);
  }

  start();
  return { send: question => phien?.send(question) };
})();
