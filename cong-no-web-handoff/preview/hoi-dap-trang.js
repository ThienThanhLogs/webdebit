/* Trang Hỏi đáp (HOI-MAN-01, specs/hoi-web.md): kiểu khung chat AI nền sáng. Chưa hỏi gì thì là màn chào (câu hỏi lớn, ô gõ,
 * gợi ý); có câu hỏi thì thành cột chat. Phiên hỏi (gửi, chờ, Thôi chờ, Báo sai, Cuộc mới, lịch sử trong tab) ở hoi-dap-chung.js,
 * dùng chung với khung nổi ở các trang khác, nên mở trang này từ khung nổi vẫn thấy cuộc hỏi đang có.
 *
 * Câu trả lời mới về hiện dần từng chữ trong khoảng một giây (chỉ là cách hiện; chữ đã về đủ, gán bằng textContent); giảm chuyển
 * động thì hiện ngay. Không ghi gì lên sổ. Cần cong-no-net.js, hoi-dap-chu.js, hoi-dap-chung.js nạp trước. */
(() => {
  'use strict';
  const phien = globalThis.HoiDapChung;
  const chu = globalThis.HoiDapChu;
  const $ = id => document.getElementById(id);
  const root = $('hoi-dap-trang');
  if (!phien || !chu || !root) return;
  const { state, el, textNode, LINK } = phien;
  // Hình cố định trong mã, không có dữ liệu: gán bằng innerHTML được.
  const svg = path => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
  const ICON = {
    hoi: svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/>'),
    tra: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
    xong: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/>'),
    mo: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    co: svg('<path d="M5 21V4h11l-1.5 4L16 12H5"/>'),
  };
  const els = { home: $('hdt-home'), chat: $('hdt-chat'), homeSlot: $('hdt-cho-o-home'), chatSlot: $('hdt-cho-o-chat'), status: $('hdt-trang-thai'),
    picks: $('hdt-goi-y'), log: $('hdt-log'), scroller: $('hdt-cuon'), down: $('hdt-xuong'), fresh: $('hdt-moi'), form: $('hdt-go'),
    input: $('hdt-cau'), submit: $('hdt-gui') };
  let mode = 'cho';                 // 'cho' đang hỏi máy chủ; 'bat' được hỏi; 'tat' không được hỏi; 'loi' không đọc được trạng thái
  let ticker = null;
  let lastAnswer = state.items.findLast(item => item.k === 'a') ?? null;   // câu trả lời mới hơn câu này thì hiện dần

  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function grow() {
    els.input.style.height = 'auto';
    els.input.style.height = `${Math.min(els.input.scrollHeight, 180)}px`;
  }

  function syncButtons() {
    const ready = mode === 'bat';
    els.input.disabled = !ready;
    els.submit.disabled = !ready || !els.input.value.trim() || Boolean(state.pending);
    els.fresh.disabled = Boolean(state.pending);
    for (const pick of els.picks.querySelectorAll('button')) pick.disabled = !ready;
  }

  function syncDown() {
    const box = els.scroller;
    els.down.hidden = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  }

  function picks() {
    els.picks.replaceChildren();
    for (const sample of chu.goiY('hoi-dap', '')) {
      const pick = el('button');
      pick.type = 'button';
      pick.innerHTML = ICON.hoi;
      pick.append(sample);
      pick.addEventListener('click', () => { phien.send(sample); els.input.focus(); });
      els.picks.append(pick);
    }
  }

  function questionNode(item) {
    const row = el('div', 'hdt-hoi-dong');
    row.append(el('div', 'hdt-hoi', item.text));
    if (item.at) {
      const time = el('time', 'hdt-gio', chu.gio(item.at));
      time.dateTime = new Date(item.at).toISOString();
      row.append(time);
    }
    return row;
  }

  // Đang gửi hay đã báo thì nút giữ focus (aria-disabled, không disabled) nhưng bấm không gửi lại.
  function showFlag(button, item) {
    const busy = phien.flagging.has(item.ma);
    button.innerHTML = busy ? '<span class="hdt-quay" aria-hidden="true"></span>' : ICON.co;
    button.append(item.flagged ? 'Đã báo' : 'Báo sai');
    button.title = item.flagged ? 'Đã báo câu này sai, sẽ có người xem lại' : 'Báo câu trả lời này sai để người xem lại';
    button.setAttribute('aria-disabled', String(Boolean(item.flagged) || busy));
    if (busy) button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy');
  }

  function flagButton(item, problemLine) {
    const button = el('button', 'hdt-ghost hdt-bao');
    button.type = 'button';
    showFlag(button, item);
    button.addEventListener('click', async () => {
      if (item.flagged || phien.flagging.has(item.ma)) return;
      problemLine.hidden = true;
      const sent = phien.flag(item);   // đánh dấu đang gửi ngay, trước lượt chờ đầu tiên
      showFlag(button, item);
      const problem = await sent;
      if (!button.isConnected) { render(); return; }
      showFlag(button, item);
      problemLine.textContent = problem ?? '';
      problemLine.hidden = !problem;
    });
    return button;
  }

  function answerNode(item, index) {
    const box = el('div', `hdt-dap${item.error ? ' loi' : ''}${item.thoi ? ' thoi' : ''}`);
    if (Number.isFinite(item.tra) && !item.error) {
      const done = el('span', 'hdt-da-tra');
      done.innerHTML = ICON.xong;
      done.append(`Đã tra sổ · ${Math.max(1, Math.round(item.tra / 1000))} giây`);
      box.append(done);
    }
    box.append(textNode(item.text));
    if (item.notes?.length) {
      const notes = el('ul', 'hdt-ghi');
      for (const note of item.notes) notes.append(el('li', '', note));
      box.append(notes);
    }
    const actions = el('div', 'hdt-viec');
    if (typeof item.link === 'string' && LINK.test(item.link)) {
      const link = el('a', '', 'Mở trang');
      link.href = item.link;
      link.insertAdjacentHTML('beforeend', ICON.mo);
      actions.append(link);
    }
    let problemLine = null;
    if (item.ma && !item.error) {
      problemLine = el('p', 'hdt-bao-loi');
      problemLine.hidden = true;
      actions.append(flagButton(item, problemLine));
    }
    if (item.retry && index === state.items.length - 1 && !state.pending) {
      const again = el('button', 'hdt-ghost', 'Hỏi lại');
      again.type = 'button';
      again.addEventListener('click', () => { state.items.pop(); phien.send(item.retry, true); });
      actions.append(again);
    }
    if (actions.childElementCount) box.append(actions);
    if (problemLine) box.append(problemLine);
    return box;
  }

  function waitingNode() {
    const row = el('div', 'hdt-cho');
    row.setAttribute('role', 'status');
    const icon = el('span', 'hdt-buoc');
    icon.innerHTML = ICON.tra;
    const text = el('span', 'hdt-sang');
    const say = () => { text.textContent = `Đang tra sổ… ${phien.waitingSeconds()} giây`; };
    say();
    text.setAttribute('aria-live', 'off');   // đồng hồ đếm giây không đọc to mỗi giây
    const stop = el('button', 'hdt-ghost', 'Thôi chờ');
    stop.type = 'button';
    stop.title = 'Ngừng chờ câu này; hỏi lại sau được';
    stop.addEventListener('click', () => { phien.giveUp(); els.input.focus(); });
    row.append(icon, text, stop);
    ticker = setInterval(() => { if (state.pending) say(); }, 1000);
    return row;
  }

  // Hiện dần chữ của câu trả lời vừa về: chia đều số chữ cho khoảng 45 khung hình; dòng nguồn và nút hiện khi chữ đủ.
  function reveal(box) {
    const text = box.querySelector('.hoi-dap-chu');
    if (!text || reduced()) return;
    const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
    const parts = [];
    while (walker.nextNode()) parts.push([walker.currentNode, walker.currentNode.data]);
    const total = parts.reduce((sum, [, data]) => sum + data.length, 0);
    if (total < 30) return;
    const step = Math.max(3, Math.ceil(total / 45));
    let shown = 0;
    box.classList.add('hien');
    box.setAttribute('aria-busy', 'true');
    const frame = () => {
      shown = Math.min(total, shown + step);
      let left = shown;
      for (const [node, data] of parts) {
        node.data = data.slice(0, Math.max(0, Math.min(data.length, left)));
        left -= data.length;
      }
      if (shown < total && box.isConnected) { requestAnimationFrame(frame); return; }
      box.classList.remove('hien');
      box.removeAttribute('aria-busy');
    };
    for (const [node] of parts) node.data = '';
    requestAnimationFrame(frame);
  }

  function render() {
    const chatting = mode === 'bat' && (state.items.length > 0 || Boolean(state.pending));
    els.home.hidden = chatting;
    els.chat.hidden = !chatting;
    const slot = chatting ? els.chatSlot : els.homeSlot;
    if (els.form.parentElement !== slot) {
      const focused = document.activeElement === els.input;
      slot.append(els.form);
      if (focused) els.input.focus();
    }
    root.dataset.cheDo = chatting ? 'chat' : mode;
    els.input.placeholder = chatting ? 'Hỏi tiếp…' : 'Hỏi về sổ, ví dụ: khách nào đang nợ nhiều nhất?';
    clearInterval(ticker);
    if (chatting) {
      els.log.replaceChildren();
      let fresh = null;
      state.items.forEach((item, index) => {
        const node = item.k === 'q' ? questionNode(item) : answerNode(item, index);
        if (item.k === 'a' && index === state.items.length - 1 && item !== lastAnswer && !item.error && !item.thoi) fresh = node;
        els.log.append(node);
      });
      if (state.pending) els.log.append(waitingNode());
      lastAnswer = state.items.findLast(item => item.k === 'a') ?? null;
      els.scroller.scrollTop = els.scroller.scrollHeight;
      if (fresh) reveal(fresh);
      syncDown();
    }
    syncButtons();
  }

  function showStatus(text, retry) {
    els.status.replaceChildren(text);
    if (retry) {
      const again = el('button', '', 'Thử lại');
      again.type = 'button';
      again.addEventListener('click', start);
      els.status.append(again);
    }
    els.status.hidden = !text;
    els.picks.hidden = Boolean(text);
  }

  async function start() {
    mode = 'cho';
    showStatus('', false);
    render();
    mode = await phien.start();
    if (mode === 'tat') showStatus('Ô hỏi đáp chưa bật cho tài khoản này.', false);
    else if (mode === 'loi') showStatus('Chưa nối được máy hỏi đáp. Bấm Thử lại sau ít phút.', true);
    render();
    if (mode === 'bat') els.input.focus();
  }

  els.form.addEventListener('submit', event => {
    event.preventDefault();
    const question = els.input.value.trim();
    if (!question || state.pending || mode !== 'bat') return;
    els.input.value = '';
    grow();
    phien.send(question);
  });
  els.input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); els.form.requestSubmit(); }
  });
  els.input.addEventListener('input', () => { grow(); syncButtons(); });
  els.fresh.addEventListener('click', () => {
    if (state.pending) return;
    phien.startOver();
    els.input.focus();
  });
  els.scroller.addEventListener('scroll', syncDown, { passive: true });
  els.down.addEventListener('click', () => {
    els.scroller.scrollTo({ top: els.scroller.scrollHeight, behavior: reduced() ? 'auto' : 'smooth' });
    els.input.focus();
  });
  phien.on(render);
  picks();
  start();
})();
