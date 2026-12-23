/* Sổ khách V7 bản live — giấy nhớ của khách (GHI-CHU-KHACH-01, specs/ghi-chu-khach.md): các tờ nhỏ ở chỗ trống bên phải phiếu thu, mỗi tờ một ý,
 * của cả khách nên tháng nào cũng thấy. Không vào phép tính nào, không đổi phiên bản sổ. Lưu ở dấu `note` của /api/v7/marks (ZALO-GROUP-01), gỡ là
 * bỏ dấu: chữ cũ còn trong DB. API không có lệnh sửa nên sửa là ghi tờ mới rồi gỡ tờ cũ. Mỗi tờ kèm được một ảnh: ảnh lưu trước ở /marks/images,
 * tờ trỏ tới mã ảnh, nên sửa chữ không phải gửi lại ảnh.
 * Khối không cao hơn khối phiếu thu, số tờ hiện theo chỗ còn lại, nên thêm tờ không đẩy bảng chuyến. Máy chủ chưa có đường này thì không hiện gì.
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).pin = ctx => {
  'use strict';
  const { root, api, escape, customerId, dateText } = ctx;
  const GAP = 8, EDGE = 16, INSET = 6, SIDE = 72, PAY_MIN = 426;   // px: khe, lề phải, lề trên dưới, cột nút kèm khe, chỗ ít nhất để lại cho phiếu thu
  const NOTE = 154, NOTE_H = 84;   // px: một tờ rộng (1265px vừa hai tờ), cao (tháng ít phiếu nhất trừ hai lề)
  const URL_MARKS = '/api/v7/marks';
  const PHOTO_EDGE = 1600;   // px cạnh dài: mở sổ là tải ảnh của các tờ đang hiện, nên nhỏ hơn ảnh chứng từ mà chữ chụp màn hình vẫn đọc được
  let notes = null;   // null: chưa đọc được, không vẽ; mới nhất trước
  // { box, id (tờ đang sửa, null là tờ mới), before (chữ cũ), held (ảnh cũ), photo (ảnh đang có), adding, sent, saving }; { box, list: true } là khung mọi tờ
  let open = null;
  const photos = new Map();   // mã ảnh → lời hứa object URL
  let version = null;

  async function load() {
    try {
      const data = await CongNoNet.fetchJson(`${URL_MARKS}?customer=${encodeURIComponent(customerId)}`, { cache: 'no-store', what: 'ghi chú khách' });
      if (!Array.isArray(data?.marks)) return;
      const next = data.marks.filter(mark => mark.kind === 'note' && !mark.cancelled_at);
      const same = notes && JSON.stringify(next.map(note => note.id)) === JSON.stringify(notes.map(note => note.id));
      notes = next;
      if (!same) paint();
    } catch { /* giữ các tờ đang có; lần đọc sau thử lại */ }
  }

  // "lan · 19/12"; ngày của năm khác thì có năm.
  function signed({ created_name: name, created_by: by, created_at: at }) {
    const day = at ? CongNoFormat.vnDay(Date.parse(at)) : '';
    const shown = day.slice(0, 4) === CongNoFormat.vnDay(Date.now()).slice(0, 4) ? dateText(day).slice(0, 5) : day && dateText(day);
    return [name || String(by ?? '').split('@')[0], shown].filter(Boolean).join(' · ');
  }
  function sheet(note) {
    const photo = note.image_id == null ? '' : `<img class="pin-thumb" data-photo="${escape(note.image_id)}" alt="">`;
    const said = [note.note, photo && 'có ảnh'].filter(Boolean).join(', ');
    return `<button type="button" class="pin-note" data-note="${escape(note.id)}" aria-label="Ghi chú khách: ${escape(said)}. ${escape(signed(note))}. Bấm để sửa hoặc gỡ">`
      + `<span class="pin-body">${note.note ? `<span class="pin-text">${escape(note.note)}</span>` : ''}${photo}</span><small>${escape(signed(note))}</small></button>`;
  }
  // photo: { url } ảnh vừa đưa vào, hoặc { id } ảnh đã lưu. Tải hỏng thì lần sau thử lại.
  function photoUrl({ id, url }) {
    if (url) return Promise.resolve(url);
    if (!photos.has(id)) {
      const loading = CongNoNet.fetchJson(`${URL_MARKS}/image?customer=${encodeURIComponent(customerId)}&id=${encodeURIComponent(id)}`, { what: 'ảnh ghi chú' }).then(ctx.imageFrom);
      loading.catch(() => photos.delete(id));
      photos.set(id, loading);
    }
    return photos.get(id);
  }
  function fillPhotos(scope) {
    for (const image of scope.querySelectorAll('img[data-photo]')) photoUrl({ id: Number(image.dataset.photo) }).then(url => { image.src = url; }, () => { image.alt = 'Chưa tải được ảnh'; });
  }

  // Tờ nào cũng một cỡ, tháng nào cũng đứng một chỗ. Mở đủ phiếu thì khối cao thêm: còn tờ bị giấu thì thêm hàng, không thì tờ chữ dài mới cao lên.
  // Màn rộng thì thêm tờ chứ không giãn tờ: phần dư để cho ghi chú của phiếu thu.
  function paint() {
    const layout = root.querySelector('.month-summary-layout'), old = layout?.querySelector('.pin-board');
    const focused = old?.contains(document.activeElement) ? document.activeElement.className : '';
    old?.remove();   // đo khối phiếu thu khi chưa có giấy nhớ
    if (!layout || !notes) return;
    const phone = matchMedia('(max-width: 760px)').matches, count = notes.length;
    // Điện thoại: chưa có tờ nào thì không chiếm chỗ.
    if (phone && !count) return;
    const room = layout.clientWidth - layout.querySelector('.month-stats').offsetWidth - PAY_MIN - SIDE - EDGE;
    const tall = phone ? NOTE_H : layout.clientHeight - 2 * INSET;
    // Không đủ chỗ cho một tờ (cửa sổ hẹp, chữ phóng to): chỉ còn hai nút, đứng cùng hàng Ghi phiếu thu, phiếu thu giữ nguyên bề ngang.
    const foot = !phone && room < NOTE ? layout.querySelector('.pay-foot') : null, tight = Boolean(foot);
    const cols = tight ? 0 : phone ? 2 : Math.max(1, Math.floor((room + GAP) / (NOTE + GAP)));
    const rows = cols && Math.max(1, Math.min(Math.ceil(count / cols), Math.floor((tall + GAP) / (NOTE_H + GAP))));
    const shown = Math.min(count, cols * rows);
    const board = document.createElement('div');
    board.className = `pin-board${tight ? ' is-tight' : ''}`;
    board.setAttribute('role', 'group');
    board.setAttribute('aria-label', `Ghi chú khách: ${count ? `${count} tờ` : 'chưa có'}`);
    const add = `<button type="button" class="pin-add" aria-label="Thêm ghi chú khách" data-tip="Ghi chú của khách này, tháng nào cũng thấy">${count || tight ? '+ Ghi chú' : '+ Ghi chú khách'}</button>`;
    const more = count > shown ? `<button type="button" class="pin-more" aria-label="Xem cả ${count} ghi chú khách">Xem ${shown ? 'cả ' : ''}${count}${phone || tight ? ' ghi chú' : ''}</button>` : '';
    board.innerHTML = tight ? add + more
      : count ? `<div class="pin-sheets">${notes.slice(0, shown).map(sheet).join('')}</div><div class="pin-acts">${add}${more}</div>` : `<div class="pin-sheets">${add}</div>`;
    if (!tight) {
      board.style.setProperty('--cols', phone ? 2 : Math.min(cols, count) || 1);
      board.style.setProperty('--w', phone ? 'minmax(0,1fr)' : `${NOTE}px`);
      board.style.setProperty('--lines', Math.floor(((tall - (rows - 1) * GAP) / rows - 28) / 18));   // 28: lề trên dưới và dòng ký tên; 18: một dòng chữ
    }
    fillPhotos(board);
    (foot ?? layout).append(board);
    if (focused) board.querySelector(`.${focused.split(' ')[0]}`)?.focus({ preventScroll: true });
    place();
  }

  // Khung mở ra nằm ngoài #app nên sổ vẽ lại không mất chữ đang gõ; bám mép phải của khối giấy nhớ.
  function place() {
    const at = open && root.querySelector('.pin-board')?.getBoundingClientRect();
    if (!at) return;
    const { offsetWidth: width, offsetHeight: height } = open.box;
    open.box.style.left = `${Math.max(8, Math.min(at.right - EDGE - width, innerWidth - width - 8))}px`;
    open.box.style.top = `${Math.max(8, Math.min(at.top + 6, innerHeight - height - 8))}px`;
  }
  function show(box, state) {
    close(false);
    open = { box, ...state };
    box.setAttribute('role', 'dialog');
    document.body.append(box);
    place();
  }
  function close(back) {
    if (!open) return;
    open.box.remove();
    open = null;
    if (back) root.querySelector('.pin-add')?.focus({ preventScroll: true });
  }

  function openNote(note) {
    const box = document.createElement('div'), before = note?.note ?? '', held = note?.image_id == null ? null : { id: note.image_id };
    box.className = 'pin-box';
    box.setAttribute('aria-label', note ? 'Sửa ghi chú khách' : 'Thêm ghi chú khách');
    box.innerHTML = '<div class="pin-photo" hidden></div><textarea maxlength="500" rows="4" aria-label="Ghi chú khách" placeholder="Ghi chú của khách này, tháng nào cũng thấy. Dán ảnh: Ctrl + V"></textarea>'
      + '<p class="pin-error" role="alert" hidden></p><div class="pin-foot"><input type="file" accept="image/png,image/jpeg,image/webp" hidden>'
      + `<button type="button" class="pin-pick cn-btn is-quiet" title="Thêm ảnh: chọn trong máy, dán Ctrl + V hoặc kéo vào đây" aria-label="Thêm ảnh">${SoKhachV7ImageViewerHtml.icon('imagePlus')}</button>`
      + `<span>${note ? escape(signed(note)) : ''}</span>`
      + `${note ? '<button type="button" class="pin-off cn-btn is-quiet">Gỡ</button>' : ''}<button type="button" class="pin-save cn-btn is-primary">Ghi</button></div>`;
    const input = box.querySelector('textarea');
    input.value = before;
    show(box, { id: note?.id ?? null, before, held, photo: held });
    showPhoto();
    box.addEventListener('keydown', event => {
      if (event.target.closest('dialog')) { event.stopPropagation(); return; }   // đang xem ảnh lớn: Esc chỉ đóng ảnh
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
      // Bộ gõ tiếng Việt đang soạn chữ: Enter là nhận chữ, chưa phải ghi. Shift+Enter xuống dòng.
      if (event.key !== 'Enter' || event.isComposing || event.shiftKey || event.altKey || event.target !== input) return;
      event.preventDefault();
      save(true);
    });
    box.addEventListener('click', event => {
      if (event.target.closest('.pin-save')) save(true);
      else if (event.target.closest('.pin-off')) { input.value = ''; dropPhoto(); save(true); }
      else if (event.target.closest('.pin-pick')) box.querySelector('input').click();
      else if (event.target.closest('.pin-photo-off')) { dropPhoto(); input.focus(); }
      else if (event.target.closest('.pin-photo-open')) enlarge();
    });
    box.querySelector('input').addEventListener('change', event => { addPhoto([...event.target.files]); event.target.value = ''; });
    // Chặn ở khung: trang còn nghe dán và kéo thả ở document để đính ảnh vào phiếu thu. Chép từ Excel, Word có cả chữ lẫn ảnh chụp của chữ: lấy chữ.
    box.addEventListener('paste', event => {
      event.stopPropagation();
      if (!event.clipboardData?.files.length || event.clipboardData.getData('text/plain')) return;
      event.preventDefault();
      addPhoto(event.clipboardData.files);
    });
    for (const name of ['dragover', 'drop']) {
      box.addEventListener(name, event => {
        if (!event.dataTransfer?.types.includes('Files')) return;
        event.preventDefault();
        event.stopPropagation();
        if (name === 'drop') addPhoto(event.dataTransfer.files);
      });
    }
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }
  function fault(now, text) {
    const line = now.box.querySelector('.pin-error');
    line.textContent = text;
    line.hidden = !text;
    place();
  }
  // Mỗi tờ một ảnh: đưa ảnh khác vào là thay ảnh cũ. `adding` là lời hứa nén ảnh, ra câu lỗi nếu hỏng; bấm Ghi trong lúc đó thì chờ nó.
  function addPhoto(files) {
    const now = open, file = files[0], many = files.length > 1;
    if (!now || now.saving || !file) return;
    fault(now, '');
    // Chỉ ảnh đưa vào sau cùng được tính: ảnh trước nén xong muộn hơn, hoặc đã bấm Bỏ ảnh, thì bỏ qua.
    const adding = now.adding = ctx.imagePrepare(file, PHOTO_EDGE).then(photo => {
      if (now.adding !== adding) return '';
      now.adding = null;
      now.photo = photo;
      if (open === now) showPhoto();
      if (many) fault(now, 'Mỗi ghi chú một ảnh, đã lấy ảnh đầu.');
      return '';
    }, error => {
      if (now.adding !== adding) return '';
      now.adding = null;
      fault(now, CongNoNet.messageOf(error));
      return CongNoNet.messageOf(error);
    });
  }
  function dropPhoto() { open.photo = open.adding = null; showPhoto(); }
  function showPhoto() {
    const now = open, frame = now.box.querySelector('.pin-photo'), { photo } = now;
    frame.hidden = !photo;
    frame.innerHTML = photo ? '<button type="button" class="pin-photo-open" aria-label="Xem ảnh lớn"><img alt="Ảnh của ghi chú"></button>'
      + `<button type="button" class="pin-photo-off cn-btn is-quiet" title="Bỏ ảnh" aria-label="Bỏ ảnh">${SoKhachV7ImageViewerHtml.icon('trash', 18)}</button>` : '';
    place();
    if (!photo) return;
    const image = frame.querySelector('img');
    image.addEventListener('load', place);
    photoUrl(photo).then(url => { image.src = url; }, () => { if (now.photo === photo) fault(now, 'Chưa tải được ảnh. Đóng khung rồi mở lại.'); });
  }
  // Ảnh dọc (chụp màn hình điện thoại) giữ bề ngang đọc được rồi cuộn, như ảnh chứng từ. Bấm đâu hay Esc cũng đóng.
  // Ảnh còn đang tải thì đợi về rồi mở; tải hỏng thì showPhoto đã báo.
  async function enlarge() {
    const now = open, { photo } = now, url = await photoUrl(photo).catch(() => '');
    if (!url || open !== now || now.photo !== photo || now.box.querySelector('.pin-view')) return;
    const view = document.createElement('dialog'), image = new Image();
    view.className = 'pin-view';
    view.setAttribute('aria-label', 'Ảnh của ghi chú, bấm để đóng');
    image.alt = 'Ảnh của ghi chú';
    image.addEventListener('load', () => view.classList.toggle('is-tall', image.naturalHeight > image.naturalWidth));
    image.src = url;
    view.append(image);
    view.addEventListener('click', () => view.close());
    view.addEventListener('close', () => view.remove());
    now.box.append(view);
    view.showModal();
  }
  function openList() {
    const box = document.createElement('div');
    box.className = 'pin-box pin-all';
    box.setAttribute('aria-label', `Cả ${notes.length} ghi chú khách`);
    box.tabIndex = -1;
    box.innerHTML = notes.map(sheet).join('');
    fillPhotos(box);
    box.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); close(true); } });
    box.addEventListener('click', pick);
    show(box, { list: true });
    box.focus({ preventScroll: true });
  }

  const send = (path, body) => CongNoNet.postJson(path, body, { what: 'ghi chú khách', keepalive: true });
  const add = (text, image, key) => send(URL_MARKS, { customer_id: customerId, kind: 'note', ...(text && { note: text }), ...(image && { image_id: image }), idempotency_key: key });
  // Không keepalive: trình duyệt chỉ cho thân 64 KB. Gửi lại đúng ảnh cũ thì máy chủ trả mã cũ.
  async function store(photo) {
    if (photo.id != null) return;
    const saved = await CongNoNet.postJson(`${URL_MARKS}/images`, { customer_id: customerId, content_type: photo.type, data_base64: photo.b64 }, { what: 'ảnh ghi chú' });
    photo.id = saved.image_id;
    photos.set(photo.id, Promise.resolve(photo.url));
  }
  async function takeOff(id, reason) {
    try { await send(`${URL_MARKS}/cancel`, { id, reason }); }
    catch (error) { if (error.code !== 'MARK_ALREADY_CANCELLED') throw error; }   // người khác, hoặc lần bấm trước, đã gỡ
  }
  const typed = now => now.box.querySelector('textarea').value.trim();
  const changed = now => Boolean(now.adding) || typed(now) !== now.before || now.photo !== now.held;
  const save = api.tracked(async back => {
    const now = open;
    if (!now || now.list || now.saving) return;
    if (!changed(now)) { close(back); return; }
    now.saving = true;
    now.box.querySelectorAll('button,textarea').forEach(el => { el.disabled = true; });
    try {
      const wrong = await now.adding;   // ảnh vừa đưa vào không dùng được: ở lại khung kèm câu lỗi, không ghi tờ thiếu ảnh
      if (wrong) throw Error(wrong);
      const { id, before, held, photo } = now, text = typed(now), kept = Boolean(text || photo);
      if (photo) await store(photo);
      // Mạng rớt rồi bấm lại đúng tờ đó thì gửi lại đúng khóa cũ: máy chủ trả tờ đã ghi, không thêm tờ thứ hai.
      if (kept) {
        if (now.sent?.text !== text || now.sent.image !== photo?.id) now.sent = { text, image: photo?.id, key: crypto.randomUUID() };
        await add(text, photo?.id, now.sent.key);
      }
      if (id != null) await takeOff(id, kept ? 'Sửa ở Sổ khách' : 'Gỡ ở Sổ khách');
      if (open === now) close(back);
      if (!kept) window.CongNoThongBao?.show('Đã gỡ ghi chú.', { action: { label: 'Hoàn tác', run: restore(before, held?.id) } });
    } catch (error) {
      now.saving = false;
      now.box.querySelectorAll('button,textarea').forEach(el => { el.disabled = false; });
      fault(now, CongNoNet.messageOf(error));
    }
    await load();
  });
  const restore = (text, image) => api.tracked(async () => {
    try { await add(text, image, crypto.randomUUID()); } catch (error) { ctx.showNotice(CongNoNet.messageOf(error)); }
    await load();
  });

  const pick = event => {
    const button = event.target.closest('.pin-note'), note = button && notes.find(item => String(item.id) === button.dataset.note);
    if (note) openNote(note);
  };
  root.addEventListener('click', event => {
    if (!event.target.closest('.pin-board')) return;
    if (event.target.closest('.pin-add')) openNote(null);
    else if (event.target.closest('.pin-more')) openList();
    else pick(event);
  });
  // Bấm ra ngoài: có gõ thì ghi, như ghi chú của Excel; cú bấm vẫn làm việc của nó, khung ở lại tới khi ghi xong nên lỗi thì còn nguyên chữ. Riêng bấm
  // sang tờ khác hay link rời trang thì chỉ ghi: mở tiếp sẽ thay mất khung. Pha capture để chặn được hai trường hợp đó.
  document.addEventListener('click', event => {
    if (!open || open.box.contains(event.target)) return;
    if (open.list) close(false);
    else if (!open.saving) {
      if (changed(open)) save(false);
      else close(false);
    }
    if (open && event.target.closest?.('.pin-board,a[href]')) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  document.addEventListener('scroll', place, { capture: true, passive: true });
  window.addEventListener?.('resize', () => { paint(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  ctx.busyChecks.push(() => open !== null);
  ctx.pinPaint = paint;
  ctx.pinAfterRender = data => {
    // Sổ vừa có bản mới (người khác ghi, hoặc tự đọc lại) thì đọc lại các tờ; lần đầu đã đọc lúc cài.
    if (version !== null && data.version !== version) load();
    version = data.version;
    paint();
  };
  load();
};
