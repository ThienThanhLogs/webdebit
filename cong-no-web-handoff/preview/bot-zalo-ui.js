(() => {
  'use strict';
  // Trang Bot Zalo (ZALO-BOT-01, specs/bot-zalo-trang.md), chỉ quản lý: tình trạng kênh và bot, các cuộc trong danh sách của bot
  // (người ở `users`, nhóm bật cho bot), tin đi qua bot, nhắn qua nick của bot. Dữ liệu ở bộ não; trang đọc lại mỗi 8 giây khi tab
  // mở. Tab "Nhóm Zalo" (bật/tắt bot từng nhóm) ở bot-zalo-nhom.js, tab "Cần xem" ở bot-zalo-cau-hong.js.
  // Chữ gõ dở giữ riêng từng cuộc: đổi cuộc không mang chữ sang cuộc khác (tránh gửi nhầm nhóm).
  const F = CongNoFormat;
  const { esc } = F;
  const $ = id => document.getElementById(id);
  const URL_TONG = '/api/v7/bot-zalo', URL_CUOC = '/api/v7/bot-zalo/cuoc', URL_GUI = '/api/v7/bot-zalo/gui';
  const POLL_MS = 8000, MAX_TEXT = 2000, NANO = 1e9, CHAT_ID = /^[0-9a-f]{16}$/;
  const KENH = {
    online: ['ok', 'Kênh Zalo đang chạy'], connecting: ['warn', 'Kênh Zalo đang nối'],
    login_required: ['bad', 'Kênh Zalo cần quét QR lại'], login_pending: ['warn', 'Kênh Zalo đang chờ quét QR'],
    kicked: ['bad', 'Nick Zalo của bot bị phiên khác đá ra'], offline: ['bad', 'Mất kết nối tới kênh Zalo'],
    error: ['bad', 'Kênh Zalo báo lỗi'], sandbox_missing: ['bad', 'Kênh Zalo không chạy: chưa chặn mạng'],
  };
  const KIND = { sticker: '[sticker]', file: '[file]' };   // ảnh: bot-zalo-anh.js (ảnh nhỏ, xem lớn)
  const drafts = {};
  let overview = null, current = null, shownJson = '', loading = false, sending = false;
  let openId = CHAT_ID.test(location.hash.slice(1)) ? location.hash.slice(1) : null;

  // Giờ Việt Nam (DATE-01): "10:47" hôm nay, "Hôm qua", không thì ngày.
  const vn = ms => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(part => [part.type, part.value]));
  const dayKey = parts => `${parts.year}-${parts.month}-${parts.day}`;
  const hm = ms => { const parts = vn(ms); return `${parts.hour}:${parts.minute}`; };
  function dayName(ms) {
    const parts = vn(ms);
    if (dayKey(parts) === dayKey(vn(Date.now()))) return 'Hôm nay';
    if (dayKey(parts) === dayKey(vn(Date.now() - 86400000))) return 'Hôm qua';
    return `${parts.day}/${parts.month}/${parts.year}`;
  }
  function shortWhen(ms) {
    if (ms == null) return '';
    const day = dayName(ms);
    return day === 'Hôm nay' ? hm(ms) : day === 'Hôm qua' ? day : day.slice(0, 5);
  }
  window.BotZaloTime = { short: shortWhen, full: ms => (dayName(ms) === 'Hôm nay' ? hm(ms) : `${hm(ms)} ${dayName(ms)}`), day: dayName, hm };   // hai tab kia
  // Ba tab của khung trái: mỗi tab một lớp `mode-…` trên #chat, tab nào cần đọc dữ liệu thì đăng ký bằng `on(tab, fn(đang mở))`.
  const TABS = { cuoc: 'tab-cuoc', nhom: 'tab-nhom', hong: 'tab-hong' }, listeners = {};
  function showTab(name) {
    $('chat').classList.remove('show-detail', 'show-group');
    for (const [tab, button] of Object.entries(TABS)) {
      $('chat').classList.toggle(`mode-${tab}`, tab === name);
      $(button).setAttribute('aria-selected', String(tab === name));
      listeners[tab]?.(tab === name);
    }
  }
  window.BotZaloTab = { on: (tab, fn) => { listeners[tab] = fn; } };
  Object.entries(TABS).forEach(([tab, button]) => $(button).addEventListener('click', () => showTab(tab)));
  const usd = nano => (nano / NANO).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const online = () => overview?.tinh_trang.kenh.trang_thai === 'online';

  function showError(text) {
    $('error').textContent = text;
    $('error').hidden = !text;
  }

  function drawStatus() {
    const state = overview.tinh_trang, kenh = state.kenh, today = state.hom_nay;
    const idle = kenh.trang_thai === 'online' && kenh.ma === 'no_messages';   // đứng tin, kênh đã tự đăng nhập lại một lần (kênh 0.6.0)
    const [tone, label] = idle ? ['warn', 'Kênh Zalo vẫn nối mà không có tin mới'] : KENH[kenh.trang_thai] ?? ['bad', 'Kênh Zalo không rõ tình trạng'];
    $('st-kenh').className = `bz-kenh ${tone}`;
    $('st-kenh-text').textContent = label;
    $('st-kenh-sub').textContent = [kenh.tu_luc != null && `từ ${shortWhen(kenh.tu_luc)}`, kenh.ban && `bản ${kenh.ban}`].filter(Boolean).join(' · ');
    $('st-kenh').parentElement.title = kenh.tin_cuoi != null ? `Kênh báo về bộ não lần cuối lúc ${shortWhen(kenh.tin_cuoi)}` : '';
    $('st-bat').textContent = state.bat ? 'Bật' : 'Tắt';
    $('st-bat').className = state.bat ? '' : 'warn';
    $('st-today').textContent = `${today.tin_toi} tin tới · ${today.tra_loi} câu trả lời · ${today.khong_chac} không chắc · ${today.loi} lỗi`;
    $('st-money').textContent = today.tran_nano_usd ? `${usd(today.tien_nano_usd)} / ${usd(today.tran_nano_usd)} USD` : '—';
    $('status').hidden = false;
  }

  function drawList() {
    const rows = overview.cuoc;
    $('count').textContent = rows.length ? String(rows.length) : '';
    $('chats').innerHTML = rows.length ? rows.map(row => `<button type="button" class="bz-conv" data-id="${esc(row.id)}"${row.id === openId ? ' aria-current="true"' : ''}>`
      + `<span class="ava" aria-hidden="true">${esc(row.ten.replace(/^[^\p{L}\p{N}]+/u, '').charAt(0).toUpperCase() || '?')}</span>`
      + `<span class="nm">${esc(row.ten)}</span><span class="last">${esc(shortWhen(row.tin_cuoi))}</span>`
      + `<span class="sub">${row.loai === 'nhom' ? 'Nhóm' : 'Chat riêng'}${row.tin_cuoi == null ? ' · chưa có tin' : ''}</span></button>`).join('')
      : '<p class="empty">Danh sách của bot chưa có ai.</p>';
  }

  function bubble(item) {
    const who = item.tu === 'bot' ? 'Bot trả lời' : item.tu === 'web' ? `${item.ten || 'Quản lý'} gửi từ web` : item.ten || 'Người nhắn';
    const body = item.loai === 'text' ? `<div class="body">${esc(item.chu ?? '')}</div>`
      : item.loai === 'image' ? window.BotZaloAnh.html(item) : `<div class="body other">${KIND[item.loai] ?? '[tin khác]'}</div>`;
    return `<div class="bz-msg${item.chieu === 'ra' ? ' own' : ''}${item.tu === 'web' ? ' web' : ''}"><div class="meta">`
      + `<span class="who">${esc(who)}</span><time>${hm(item.luc)}</time></div>${body}</div>`;
  }

  // Vẽ lại chỉ khi tin đổi; đang ở đáy (hay mới mở cuộc) thì giữ ở đáy, đang đọc tin cũ thì để yên chỗ đang đọc.
  function drawChat(chat, { fresh = false } = {}) {
    current = chat;
    $('title').textContent = chat.ten;
    $('subtitle').textContent = chat.loai === 'nhom' ? 'Nhóm · cả nhóm thấy tin bạn gửi' : 'Chat riêng';
    const json = JSON.stringify(chat.tin);
    if (json === shownJson && !fresh) return;
    shownJson = json;
    const box = $('messages'), atEnd = fresh || box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    let lastDay = '';
    box.innerHTML = chat.tin.length ? chat.tin.map(item => {
      const day = dayName(item.luc), head = day === lastDay ? '' : `<p class="day">${esc(day)}</p>`;
      lastDay = day;
      return head + bubble(item);
    }).join('') : '<p class="empty">Chưa có tin nào đi qua bot trong cuộc này.</p>';
    if (atEnd) box.scrollTop = box.scrollHeight;
    window.BotZaloAnh.watch(box, chat.id);
  }

  function clearDetail() {
    openId = current = null;
    shownJson = '';
    history.replaceState(null, '', location.pathname + location.search);
    $('title').textContent = 'Chọn một cuộc';
    $('subtitle').textContent = '';
    $('messages').innerHTML = '<p class="empty">Cuộc vừa mở không còn trong danh sách của bot. Chọn cuộc khác bên trái.</p>';
    $('chat').classList.remove('show-detail');
  }

  function drawComposer() {
    $('composer').hidden = !current;
    const text = $('text'), len = text.value.length;
    text.readOnly = sending;
    $('send').disabled = sending || !online();
    $('send').textContent = sending ? 'Đang gửi…' : 'Gửi';
    const count = len > MAX_TEXT - 200 ? ` ${len}/${MAX_TEXT} ký tự.` : '';
    $('send-note').textContent = !online() ? 'Kênh Zalo đang không chạy nên chưa gửi được. Chữ gõ dở vẫn giữ trong ô.'
      : `Gửi bằng nick Zalo của bot${current?.loai === 'nhom' ? ', cả nhóm thấy' : ''}. Ctrl+Enter để gửi.${count}`;
  }

  // Ô nhắn một dòng, cao dần theo chữ tới 6 dòng (khung tin ở 1280×560 còn chỗ).
  function grow() {
    const text = $('text');
    text.style.height = 'auto';
    text.style.height = `${Math.min(text.scrollHeight + 2, 150)}px`;
  }

  function fit() {
    const chat = $('chat');
    if (!chat.hidden) chat.style.setProperty('--chat-h', `${Math.max(320, window.innerHeight - chat.getBoundingClientRect().top - 16)}px`);
  }

  const readChat = id => CongNoNet.fetchJson(`${URL_CUOC}?id=${id}`, { what: 'tin của cuộc này', timeoutMs: 10000 }).then(body => body.cuoc);

  async function refresh() {
    if (loading) return;
    loading = true;
    try {
      overview = await CongNoNet.fetchJson(URL_TONG, { what: 'tình trạng bot Zalo', timeoutMs: 10000 });
      showError('');
      if (openId && !overview.cuoc.some(row => row.id === openId)) clearDetail();
      drawStatus();
      drawList();
      $('chat').hidden = false;
      if (openId) {
        const id = openId, chat = await readChat(id);
        if (openId === id) drawChat(chat, { fresh: !current || current.id !== id });
      }
      $('as-of').textContent = `Đọc lúc ${hm(Date.now())}`;
    } catch (error) {
      showError(CongNoNet.messageOf(error, 'Không đọc được tình trạng bot Zalo. Bấm Đọc lại sau ít phút.'));
      if (error.code === 'BOT_ZALO_TAT' || !overview) { $('status').hidden = true; $('chat').hidden = true; }
    } finally {
      loading = false;
      $('loading').hidden = true;
      drawComposer();
      fit();
    }
  }

  async function open(id) {
    if (id === openId && current) return;
    if (openId) drafts[openId] = $('text').value;
    openId = id;
    current = null;
    shownJson = '';
    history.replaceState(null, '', `#${id}`);
    $('text').value = drafts[id] ?? '';
    grow();
    $('send-error').hidden = true;
    $('chat').classList.add('show-detail');
    drawList();
    $('messages').innerHTML = '<p class="empty">Đang tải…</p>';
    try {
      const chat = await readChat(id);
      if (openId === id) drawChat(chat, { fresh: true });
    } catch (error) {
      if (openId === id) $('messages').innerHTML = `<p class="empty">${esc(CongNoNet.messageOf(error, 'Không đọc được tin của cuộc này.'))}</p>`;
    }
    drawComposer();
  }

  function sendError(text) {
    $('send-error').textContent = text;
    $('send-error').hidden = !text;
  }

  async function send() {
    const id = openId, text = $('text').value;
    if (sending || !id || !online()) return;
    if (!text.trim()) return sendError('Gõ chữ trước khi gửi.');
    sending = true;
    sendError('');
    drawComposer();
    try {
      const body = await CongNoNet.postJson(URL_GUI, { id, chu: text }, { what: 'tin nhắn', timeoutMs: 30000 });
      delete drafts[id];
      if (openId === id) { $('text').value = ''; grow(); drawChat(body.cuoc, { fresh: true }); }
      refresh();   // giờ tin cuối và thứ tự cuộc bên trái
    } catch (error) {
      // Mất mạng giữa chừng: bộ não có thể đã gửi. Không mời bấm lại ngay để khỏi gửi hai lần.
      sendError(error.code === 'NETWORK' ? 'Chưa rõ tin đã gửi chưa vì mất kết nối tới máy chủ. Đợi ít giây xem tin có hiện trong cuộc không rồi mới gửi lại.'
        : CongNoNet.messageOf(error, 'Chưa gửi được. Bấm Gửi lại.'));
    } finally {
      sending = false;
      drawComposer();
    }
  }

  $('chats').addEventListener('click', event => {
    const row = event.target.closest('.bz-conv');
    if (row) open(row.dataset.id);
  });
  $('back-list').addEventListener('click', () => $('chat').classList.remove('show-detail'));
  $('refresh').addEventListener('click', refresh);
  $('composer').addEventListener('submit', event => { event.preventDefault(); send(); });
  $('text').addEventListener('input', () => { grow(); drawComposer(); });
  $('text').addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); send(); }
  });
  window.addEventListener('resize', fit);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
  setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, POLL_MS);
  if (openId) $('chat').classList.add('show-detail');
  refresh();
})();
