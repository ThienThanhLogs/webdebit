(() => {
  'use strict';
  // Ảnh trong cuộc của trang Bot Zalo (ZALO-BOT-01, mục "Lưu ảnh trên hao, hiện trên trang Bot Zalo" 11/12/2026). Bộ não lưu ảnh
  // của tin đi qua bot lúc tin tới (90 ngày); tin ảnh có `anh: {ma, tt}`. Ảnh nhỏ trong khung tin chỉ tải khi cuộn tới (đọc qua API
  // rồi hiện bằng blob: CSP của trang chỉ cho ảnh 'self' và blob:), bấm thì xem lớn trong hộp phủ (Esc, bấm ra ngoài hay nút Đóng).
  // Tin ảnh cũ chưa có mã: "[ảnh]". Dùng ở bot-zalo-ui.js.
  const { esc } = CongNoFormat;
  const URL_ANH = '/api/v7/bot-zalo/anh', KEEP = 120;
  const NOTE = { dang_tai: '[đang tải ảnh…]', loi: '[ảnh không tải được]', het: '[ảnh đã quá hạn]' };
  const cache = new Map();   // mã ảnh → địa chỉ blob: (giữ tới khi rời trang, chừng KEEP ảnh) hay 'het'
  let observer = null, chatId = null;

  // Ảnh đang hiện (trong khung tin hay hộp xem lớn) thì không thu hồi blob của nó.
  function shown(url) {
    return [...document.querySelectorAll('#messages .bz-pic img, #pic-viewer img')].some(img => img.getAttribute('src') === url);
  }

  // Quá KEEP ảnh thì bỏ ảnh cũ nhất không còn hiện trên trang.
  function remember(ma, value) {
    cache.set(ma, value);
    if (cache.size <= KEEP) return;
    for (const [old, url] of cache) {
      if (old === ma || (url !== 'het' && shown(url))) continue;
      cache.delete(old);
      if (url !== 'het') URL.revokeObjectURL(url);
      return;
    }
  }

  // Phần thân của một tin ảnh: ảnh nhỏ (chờ tải), hay câu ngắn theo tình trạng; chú thích ảnh (nếu có) ở dưới.
  function html(item) {
    const caption = item.chu ? `<div class="body">${esc(item.chu)}</div>` : '';
    const photo = item.anh;
    if (!photo) return `<div class="body other">[ảnh]</div>${caption}`;
    const known = cache.get(photo.ma);
    if (photo.tt !== 'co' || known === 'het') return `<div class="body other">${NOTE[known === 'het' ? 'het' : photo.tt] ?? '[ảnh]'}</div>${caption}`;
    const inner = known ? `<img src="${esc(known)}" alt="Ảnh trong tin">` : '<span class="wait">Đang tải ảnh…</span>';
    return `<button type="button" class="bz-pic" data-ma="${esc(photo.ma)}" aria-label="Xem ảnh lớn"${known ? '' : ' disabled'}>${inner}</button>${caption}`;
  }

  function gone(button) {
    const note = document.createElement('div');
    note.className = 'body other';
    note.textContent = NOTE.het;
    button.replaceWith(note);
  }

  async function load(button) {
    const ma = button.dataset.ma, id = chatId;
    try {
      const response = await CongNoNet.fetchResponse(`${URL_ANH}?id=${id}&ma=${ma}`, { what: 'ảnh', cache: 'no-store', timeoutMs: 20000 });
      if (response.status === 404) {
        remember(ma, 'het');
        if (button.isConnected) gone(button);
        return;
      }
      if (!response.ok) throw new Error('http');
      const url = cache.get(ma) || URL.createObjectURL(await response.blob());
      remember(ma, url);
      if (!button.isConnected) return;
      button.innerHTML = `<img src="${esc(url)}" alt="Ảnh trong tin">`;
      button.disabled = false;
    } catch {
      const wait = button.querySelector('.wait');
      if (!wait) return;
      wait.textContent = 'Chưa tải được ảnh. Bấm để thử lại.';
      button.setAttribute('aria-label', 'Tải lại ảnh');
      button.disabled = false;
    }
  }

  // Sau mỗi lần vẽ cuộc: ảnh chưa có trong bộ nhớ thì tải khi cuộn tới (khung tin là vùng cuộn).
  function watch(box, id) {
    chatId = id;
    observer?.disconnect();
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        load(entry.target);
      }
    }, { root: box, rootMargin: '200px 0px' });
    box.querySelectorAll('.bz-pic[disabled]').forEach(button => observer.observe(button));
  }

  const viewer = document.getElementById('pic-viewer');
  function show(url) {
    viewer.querySelector('img').src = url;
    viewer.showModal();
  }
  viewer.addEventListener('click', event => { if (event.target === viewer || event.target.closest('[data-close]')) viewer.close(); });
  document.getElementById('messages').addEventListener('click', event => {
    const button = event.target.closest('.bz-pic');
    if (!button) return;
    const url = cache.get(button.dataset.ma), wait = button.querySelector('.wait');
    if (url && url !== 'het') show(url);
    else if (wait) {   // lần tải trước lỗi mạng: tải lại
      wait.textContent = 'Đang tải ảnh…';
      button.setAttribute('aria-label', 'Xem ảnh lớn');
      button.disabled = true;
      load(button);
    }
  });

  window.BotZaloAnh = { html, watch };
})();
