/* Sổ khách V7 bản live — ảnh chứng từ phiếu thu (CHUNG-TU-01, specs/v7-dan-chung-tu.md).
 * Dán (Ctrl+V), kéo thả hoặc chọn ảnh chuyển khoản; ảnh chỉ để đối chiếu, không đổi số tiền.
 * Nạp trước so-khach-v7-ui.js, dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).images = ctx => {
  'use strict';
  const { api, live, customerId, escape, dateText, showNotice, submit } = ctx;
  const { icon, iconButton, zoomControl, thumbs, emptyBox, facts } = SoKhachV7ImageViewerHtml;
  const MAX_IMAGES = 5, MAX_EDGE = 2400, MAX_BYTES = 2 * 1024 * 1024;
  const TYPES = ['image/png', 'image/jpeg', 'image/webp'];
  const PORTRAIT_MAX = 560;     // xem lớn: ảnh dọc rộng tối đa 560px (so-khach-v7-image-zoom.js)
  const HINT = 'Ảnh chỉ để đối chiếu, web không đọc số trên ảnh. Ảnh RMB: Số tiền ghi VND thực nhận, RMB và tỷ giá ghi ở Ghi chú.';
  const PICK = `<button type="button" class="image-pick" title="Thêm ảnh chứng từ: chọn trong máy, dán Ctrl + V hoặc kéo thả vào hộp này" aria-label="Thêm ảnh chứng từ">${icon('clip')}</button>`;
  const drafts = new Map();     // khóa của khung nhập phiếu (so-khach-v7-entry-ui.js) → [{ url, b64, type, sha256, warning }]
  const problems = new Map();   // khóa → câu lỗi gần nhất của khung nhập đó
  let saved = new Map();        // mã phiếu → [{ id, sha256, content_type }]
  let loadedVersion = null;
  const blobs = new Map();      // mã ảnh → object URL đã tải
  let view = null;              // { pid } phiếu đã ghi | { month } phiếu đang nhập; kèm index, zoom (mức phóng), large (xem lớn), removing
  let panel = null;

  const receiptOf = pid => (ctx.snapshot?.receipts ?? []).find(row => row.pid === pid);
  const isVoided = receipt => receipt?.voided_by_event != null;

  // Danh sách ảnh tải lại khi phiên bản sổ đổi; server cũ chưa có đường này thì coi như chưa có ảnh.
  // MO-SO-NHANH-04: danh sách cho bản GET đầu đã đọc từ đầu trang (so-khach-v7-prefetch.js), song song với sổ, nên thường về
  // trước sổ và lần vẽ đầu đã có ảnh; bản GET đầu không đọc lại.
  const early = globalThis.SoKhachV7Prefetch?.take?.('images', customerId) ?? null;
  let fromEarly = Boolean(early);
  ctx.imagesOnSnapshot = data => {
    if (!data || data.version === loadedVersion) return;
    loadedVersion = data.version;
    if (fromEarly) { fromEarly = false; return; }
    api.track(loadList());
  };
  if (early) api.track(loadList(early));
  async function loadList(first = null) {
    try {
      const url = `/api/v7/receipt-images?customer=${encodeURIComponent(customerId)}`;
      // Bản đọc sớm lỗi mạng thì đọc lại một lần như thường.
      const response = await (first ? first.catch(() => fetch(url, { cache: 'no-store' })) : fetch(url, { cache: 'no-store' }));
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data?.images)) return;
      const next = new Map();
      for (const image of data.images) {
        if (!next.has(image.pid)) next.set(image.pid, []);
        next.get(image.pid).push(image);
      }
      // Chỉ vẽ lại khi ảnh thật sự đổi: vẽ lại cả sổ sẽ đóng các khung chi tiết đang mở (đối chiếu Sheet, CHỜ KIỂM).
      const ids = map => JSON.stringify([...map].map(([pid, list]) => [pid, list.map(image => image.id)]));
      if (ids(next) === ids(saved)) return;
      saved = next;
      ctx.redrawWhenFree();
      ctx.editImages?.();
      renderView();
    } catch { /* giữ danh sách cũ; lần đọc sổ sau thử lại */ }
  }

  // Nút kẹp giấy ở cột thao tác của phiếu đã ghi (không áp cho khoản cấn trừ đi và khoản thu sổ gốc).
  const imageClip = ctx.imageClip = receipt => {
    if (!receipt?.pid || receipt.outgoing) return '';
    const count = saved.get(receipt.pid)?.length ?? 0;
    if (!count && isVoided(receipt)) return '';
    return count
      ? `<button type="button" class="image-clip" data-pid="${escape(receipt.pid)}" aria-label="Xem ${count} ảnh chứng từ phiếu ${escape(receipt.pid)}" title="Xem ${count} ảnh chứng từ">${icon('clip', 16)}<span>${count}</span></button>`
      : `<button type="button" class="image-clip none" data-pid="${escape(receipt.pid)}" aria-label="Thêm ảnh chứng từ phiếu ${escape(receipt.pid)}" title="Thêm ảnh chứng từ">${icon('clip', 16)}</button>`;
  };

  // Cùng chỗ đó trong hộp Sửa phiếu thu: có ảnh thì kẹp giấy kèm số ảnh, bấm là xem cạnh hộp; chưa có thì chọn ảnh ngay.
  ctx.imageEditBox = receipt => `<div class="image-entry" data-pid="${escape(receipt.pid)}"><div class="image-drop">${saved.get(receipt.pid)?.length ? imageClip(receipt)
    : `${PICK}<input type="file" class="image-file" accept="${TYPES.join(',')}" multiple hidden>`}</div></div>`;

  // Chỗ dán ảnh trong khung nhập phiếu (trên nút Ghi phiếu): ảnh vừa dán (bấm để xem lớn), ô nét đứt chọn ảnh, phím Ctrl + V,
  // cảnh báo/lỗi.
  ctx.imageEntryBox = month => {
    const list = drafts.get(month) ?? [];
    const tiles = list.map((item, index) => `<span class="image-thumb${view?.month === month && view.index === index ? ' on' : ''}"><button type="button" class="image-thumb-open" data-month="${escape(month)}" data-index="${index}" title="Xem lớn ảnh ${index + 1}" aria-label="Xem lớn ảnh ${index + 1}"><img src="${escape(item.url)}" alt=""></button><button type="button" class="image-thumb-drop" data-month="${escape(month)}" data-index="${index}" title="Bỏ ảnh ${index + 1}" aria-label="Bỏ ảnh ${index + 1} khỏi phiếu đang nhập">×</button></span>`).join('');
    const pick = list.length < MAX_IMAGES ? PICK : '';
    const hint = list.length ? `<span class="image-hint">${list.length}/${MAX_IMAGES} ảnh</span>` : '';
    const warnings = list.filter(item => item.warning).map(item => `<p class="image-warn" role="status">⚠ ${escape(item.warning)}</p>`).join('');
    const problem = problems.get(month);
    return `<div class="image-entry" data-month="${escape(month)}"><div class="image-drop">${tiles}${pick}${hint}<input type="file" class="image-file" accept="${TYPES.join(',')}" multiple hidden></div>${warnings}${problem ? `<p class="image-error" role="alert">${escape(problem)}</p>` : ''}</div>`;
  };

  // Tự cập nhật sổ tạm dừng khi còn ảnh chưa ghi hoặc khung xem đang mở.
  ctx.busyChecks.push(() => drafts.size > 0 || view !== null);

  function bytesToBase64(bytes) {
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
  }
  async function sha256(bytes) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  }
  // Nén nhẹ trước khi gửi: cạnh dài ≤ 2400 px (ảnh chụp màn hình điện thoại giữ nguyên cỡ), WebP 0,9; trình duyệt không có WebP thì JPEG.
  async function compress(file, edge) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
      const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      const encode = type => new Promise(resolve => canvas.toBlob(resolve, type, 0.9));
      let blob = await encode('image/webp');
      if (blob?.type !== 'image/webp') blob = await encode('image/jpeg');
      if (!blob) throw Error('encode');
      return blob;
    } finally { URL.revokeObjectURL(url); }
  }
  async function prepare(file, edge = MAX_EDGE) {
    if (!TYPES.includes(file.type)) throw Error(`File "${file.name || 'vừa dán'}" không phải ảnh. Chỉ nhận ảnh PNG, JPG hoặc WebP.`);
    let blob;
    try { blob = await compress(file, edge); } catch { throw Error('Không mở được ảnh này. Thử chụp màn hình lại rồi dán.'); }
    if (blob.size > MAX_BYTES) throw Error('Ảnh quá lớn kể cả sau khi nén (trên 2 MB). Cắt bớt phần thừa rồi dán lại.');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { url: URL.createObjectURL(blob), b64: bytesToBase64(bytes), type: blob.type, sha256: await sha256(bytes) };
  }
  // Giấy nhớ của khách (so-khach-v7-ghi-chu-khach-ui.js) dùng chung cách nén, kiểm và mở ảnh.
  ctx.imagePrepare = prepare;
  ctx.imageFrom = data => {
    if (!data?.data_base64 || !TYPES.includes(data.content_type)) throw Error('image');
    const bytes = Uint8Array.from(atob(data.data_base64), char => char.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: data.content_type }));
  };
  // Cảnh báo, không chặn: khách trả gộp hai sổ thì cùng một ảnh nằm ở hai phiếu.
  async function duplicateWarning(hash) {
    try {
      const response = await fetch(`/api/v7/receipt-images/find?sha256=${hash}`, { cache: 'no-store' });
      const matches = response.ok ? (await response.json())?.matches : null;
      if (!Array.isArray(matches) || !matches.length) return '';
      return matchText(matches);
    } catch { return ''; }
  }
  const matchText = matches => `Ảnh này đã đính vào ${matches.slice(0, 3).map(row =>
    `phiếu ${row.pid}${Number(row.customer_id) === customerId ? '' : ` của ${row.customer_name}`} ngày ${dateText(row.date)}${row.voided ? ' (đã hủy)' : ''}`).join(', ')}. Vẫn ghi được nếu khách trả gộp; kiểm lại để khỏi ghi trùng.`;

  const narrow = () => typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches;
  async function addDrafts(month, files) {
    problems.delete(month);
    const list = drafts.get(month) ?? [];
    for (const file of files) {
      if (list.length >= MAX_IMAGES) { problems.set(month, `Mỗi phiếu tối đa ${MAX_IMAGES} ảnh. Bỏ bớt ảnh rồi dán lại.`); break; }
      try {
        const item = await prepare(file);
        if (list.some(other => other.sha256 === item.sha256)) { URL.revokeObjectURL(item.url); problems.set(month, 'Ảnh này đã có trong phiếu đang nhập.'); continue; }
        item.warning = await duplicateWarning(item.sha256);
        list.push(item);
      } catch (error) { problems.set(month, CongNoNet.messageOf(error)); }
    }
    if (list.length) drafts.set(month, list);
    // Máy tính mở luôn ảnh lớn cạnh ô gõ để nhìn mà nhập. Điện thoại không đủ chỗ hai bên: ảnh nằm ở hàng Chứng từ, chạm mới mở lớn.
    if (list.length && (view || !narrow())) view = { month, index: list.length - 1, zoom: 0 };
    ctx.redraw();
    renderView();
  }
  // Lần đính sau chờ lần trước xong: dán ảnh thứ hai lúc ảnh đầu đang gửi thì không mất ảnh nào.
  let attaching = Promise.resolve();
  const attachSaved = (pid, files) => (attaching = attaching.catch(() => {}).then(() => attachNow(pid, files)));
  // Ảnh bị máy chủ từ chối, theo phiếu và mã băm: câu "Đã đính ảnh" của ảnh sau phải nói lại một lần; dán lại đúng ảnh đó thì thôi.
  let refused = { pid: null, hashes: new Set() };
  async function attachNow(pid, files) {
    if (isVoided(receiptOf(pid))) { showNotice('Phiếu đã hủy, không đính thêm ảnh được.'); return; }
    if (refused.pid !== pid) refused = { pid, hashes: new Set() };
    for (const [index, file] of files.entries()) {
      const rest = files.length - 1 - index;
      if ((saved.get(pid)?.length ?? 0) >= MAX_IMAGES) { showNotice(`Phiếu ${pid} đã đủ ${MAX_IMAGES} ảnh.`); return; }
      let item;
      try { item = await prepare(file); } catch (error) { showNotice(CongNoNet.messageOf(error)); return; }
      URL.revokeObjectURL(item.url);
      const { status, result } = await send(pid, item);
      if (status === 'blocked') { showNotice(`Ảnh chưa đính vào phiếu ${pid}: còn thao tác chưa rõ kết quả. Bấm Thử lại rồi dán lại ảnh.`); ctx.editImages?.('Ảnh vừa dán chưa đính. '); return; }
      const already = result?.error === 'IMAGE_DUPLICATE';   // đúng ảnh này đã nằm trong phiếu: không phải ảnh chưa lưu
      if (status !== 'saved' && !already) {
        const lostLink = status === 'unknown', unsent = lostLink && rest ? `${rest} ảnh dán cùng lúc chưa gửi, dán lại sau. ` : '';
        if (unsent) showNotice(`${unsent}Ảnh trước đó chưa rõ đã lưu chưa.`);
        ctx.editImages?.(unsent);   // mất mạng: hộp Sửa phiếu thu mời Thử lại
        if (lostLink) return;
        refused.hashes.add(item.sha256);
        if (!rest && refused.hashes.size > 1) showNotice(`${status === 'stale' ? live.stale : result?.message ?? 'Không lưu được ảnh.'} Còn ${refused.hashes.size} ảnh vừa dán chưa lưu, dán lại các ảnh đó.`);
        continue;
      }
      refused.hashes.delete(item.sha256);
      const lost = refused.hashes.size;
      if (!rest) refused.hashes.clear();   // câu của ảnh giữa chừng bị câu của ảnh sau thay ngay, nên nhắc tới ảnh cuối
      showNotice([already ? result.message : `Đã đính ảnh vào phiếu ${pid}.`, lost && `${lost} ảnh dán trước đó chưa lưu, dán lại ảnh đó.`, result.duplicates?.length && matchText(result.duplicates)].filter(Boolean).join(' '));
      // Đang sửa đúng phiếu này trên máy tính: mở ảnh cạnh ô gõ để nhìn mà sửa, như lúc ghi phiếu mới.
      if (!already && ctx.editing()?.pid === pid && !narrow()) { await loadList(); view = { pid, index: (saved.get(pid)?.length ?? 1) - 1, zoom: 0 }; renderView(); }
    }
  }
  // Một lệnh đính ảnh; trả { status, result } của đúng lệnh đó: saved | error, stale (submit đã hiện câu lỗi) | unknown (mất mạng) | blocked
  // (chưa gửi, vì lệnh khác chưa rõ kết quả). Đọc theo khóa, không theo lệnh gần nhất: phiếu vừa bấm Lưu có thể đi ngay sau ảnh.
  // Sổ vừa đổi ở nơi khác thì gửi lại một lần trên sổ mới đọc: ảnh không đổi số tiền nào nên không có gì để người dùng xem lại, mà bắt dán
  // lại thì dễ mất ảnh.
  async function send(pid, item, again = true) {
    // Đang ghi lệnh khác: chờ xong rồi gửi. queueDone() lo cả ô còn đứng chờ trong hàng đợi, settle() lo lệnh không qua hàng đợi.
    do { await api.queueDone(); await api.settle({ sheet: false }); } while (api.saving() || api.sending() || api.progress()?.running);
    // Từ câu hỏi này tới pendingKey() không được có await: lệnh khác chen vào thì không đọc được khóa của ảnh, ảnh đã lưu lại báo là chưa.
    if (api.notReady()) return { status: 'blocked' };
    const sending = submit('imageAttach', { pid, content_type: item.type, data_base64: item.b64 }), key = api.pendingKey();
    await sending;
    const outcome = key ? api.outcomeOf(key) ?? { status: 'unknown' } : { status: 'error' };
    if (outcome.status === 'stale' && again && api.snapshot()) { window.CongNoThongBao?.hide(); return send(pid, item, false); }
    return outcome;
  }

  // Ghi phiếu xong (so-khach-v7-entry-ui.js gọi): đính lần lượt các ảnh đã dán ở khung nhập; trả một câu cho băng kết quả.
  // Đính ảnh nháp vào phiếu vừa ghi. Trả { text, todo } cho băng kết quả; todo: còn việc cho người (ảnh chưa lưu, ảnh đã có ở phiếu khác).
  ctx.afterReceiptSaved = async (month, pid) => {
    const list = drafts.get(month);
    if (!list?.length || !pid) return { text: '', todo: false };
    drafts.delete(month);
    problems.delete(month);
    if (view?.month === month) view = null;
    let stored = 0;
    const warnings = [];
    for (const item of list) {
      const { status, result } = await send(pid, item);
      URL.revokeObjectURL(item.url);
      if (status !== 'saved') break;
      stored += 1;
      if (result.duplicates?.length) warnings.push(matchText(result.duplicates));
    }
    renderView();
    const missing = list.length - stored;
    if (!missing) return { text: `Kèm ${stored} ảnh.${warnings.length ? ` ${warnings[0]}` : ''}`, todo: warnings.length > 0 };
    // Phiếu chưa có ảnh nào thì không vẽ kẹp giấy: lối thêm ảnh nằm trong ⋯ của phiếu (so-khach-v7-row-act-ui.js).
    const way = stored ? `bấm kẹp giấy của phiếu ${pid}` : `bấm ⋯ của phiếu ${pid}, chọn Chỉnh sửa`;
    return { text: `Phiếu đã ghi đúng số tiền, nhưng còn ${missing} ảnh chưa lưu: ${way} rồi dán lại ảnh.`, todo: true };
  };

  // ---- Khung xem ảnh: đè lên vùng chuyến, cạnh danh sách phiếu thu ----
  function images() {
    if (!view) return [];
    return view.pid ? saved.get(view.pid) ?? [] : drafts.get(view.month) ?? [];
  }
  async function imageUrl(image) {
    if (image.url) return image.url;
    if (blobs.has(image.id)) return blobs.get(image.id);
    const response = await fetch(`/api/v7/receipt-image?customer=${encodeURIComponent(customerId)}&id=${encodeURIComponent(image.id)}`, { cache: 'no-store' });
    const url = ctx.imageFrom(response.ok ? await response.json() : null);
    blobs.set(image.id, url);
    return url;
  }
  // Tên tệp khi tải ảnh về: mã phiếu, ngày phiếu, thứ tự ảnh; đuôi theo kiểu ảnh đã lưu (thường là WebP).
  const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  function fileName(image) {
    const date = view.pid ? receiptOf(view.pid)?.date : null;
    const head = view.pid ? `phieu-${view.pid}${date ? `-ngay-${dateText(date).replaceAll('/', '-')}` : ''}` : 'phieu-dang-nhap';
    return `${head}-anh-${view.index + 1}.${EXT[image.content_type ?? image.type] ?? 'webp'}`;
  }
  async function downloadImage() {
    const image = images()[view.index];
    if (!image) return;
    try { SoKhachV7ImageZoom.download(await imageUrl(image), fileName(image)); }
    catch { showNotice('Không tải được ảnh. Đóng khung rồi mở lại.'); }
  }
  // Hai cỡ của cùng một khung (bản C, 4/12/2026): khung nhỏ cạnh sổ để vừa nhìn vừa xem sổ; xem lớn phủ vùng sổ (chừa menu)
  // để đọc chữ nhỏ, cạnh là số đã ghi trên phiếu. Ảnh phiếu đang nhập luôn xem lớn, bên trái khung Ghi phiếu thu.
  function setLarge(large) {
    if (!view) return;
    view = { ...view, large, zoom: 0, removing: false };
    renderView();
  }
  // Bỏ một ảnh khỏi phiếu đang nhập (chưa lưu nên không hỏi lý do).
  function dropDraft(month, index) {
    const list = drafts.get(month) ?? [];
    const [item] = list.splice(index, 1);
    if (item) URL.revokeObjectURL(item.url);
    if (!list.length) drafts.delete(month);
    problems.delete(month);
    if (view?.month === month) view = list.length ? { ...view, index: Math.min(view.index, list.length - 1), zoom: 0 } : null;
    renderView();
    ctx.redraw();
  }

  // Nút Xóa nháp của khung Ghi phiếu thu: bỏ mọi ảnh chưa ghi của phiếu đang nhập; số ảnh đang chờ cho khung biết còn nháp.
  ctx.imageEntryClear = month => {
    for (const item of drafts.get(month) ?? []) URL.revokeObjectURL(item.url);
    drafts.delete(month);
    problems.delete(month);
    if (view?.month === month) view = null;
    renderView();
  };
  ctx.imageEntryCount = month => drafts.get(month)?.length ?? 0;
  // Ảnh đang xem lớn trong hộp Ghi phiếu thu hay hộp Sửa phiếu thu thì thu lại (Esc, Đóng); trả false khi không có ảnh nào đang mở ở đó.
  const editingView = () => Boolean(view?.pid && ctx.editing()?.pid === view.pid);
  ctx.closeDraftImage = () => { if (!view?.month && !editingView()) return false; closeView(); return true; };

  let zoomer = null;   // bộ phóng/kéo của ảnh đang hiện (so-khach-v7-image-zoom.js)
  function renderView() {
    SoKhachV7ImageZoom.release();
    zoomer = null;
    if (!view) { if (panel) panel.hidden = true; return; }
    if (!panel) {
      panel = document.createElement('aside');
      panel.className = 'image-viewer';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', 'Xem ảnh chứng từ');
      document.body.append(panel);
      panel.addEventListener('click', onPanelClick);
      panel.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('.image-reason')) { event.preventDefault(); confirmRemove(); } });
      // Ô chọn ảnh của khung xem (phiếu đã ghi): đính thẳng vào phiếu đang xem.
      panel.addEventListener('change', event => {
        if (!event.target.matches('.image-file-saved') || !event.target.files.length || !view?.pid) return;
        attachSaved(view.pid, [...event.target.files]);
        event.target.value = '';
      });
    }
    const list = images();
    if (view.index >= list.length) view.index = Math.max(0, list.length - 1);
    const draft = !view.pid;
    const receipt = draft ? null : receiptOf(view.pid);
    const voided = isVoided(receipt);
    const has = list.length > 0;
    const beside = draft || editingView();   // nằm trong hộp, cạnh ô gõ
    const large = has && (beside || Boolean(view.large));
    const title = draft ? 'Phiếu đang nhập' : `Phiếu ${view.pid}`;
    // Đầu khung: nhãn phiếu, ngày, nút ⓘ (lưu ý); bên phải nút hình: tải về, gỡ (đỏ), đổi cỡ, đóng.
    const tags = draft ? '<span class="image-chip">Phiếu mới</span><span class="image-chip draft">Chưa lưu</span>'
      : `<span class="image-chip">${escape(view.pid)}</span>${voided ? '<span class="image-chip voided">Đã hủy</span>' : ''}`
        + (receipt?.date ? `<span class="image-date">${icon('calendar', 16)}${escape(dateText(receipt.date))}</span>` : '');
    const note = voided ? `Phiếu đã hủy: chỉ xem ảnh, không đính thêm. ${HINT}` : HINT;
    const actions = [
      has && !draft ? iconButton('image-download', 'download', 'Tải ảnh về máy') : '',
      has && draft ? iconButton('image-drop-draft danger', 'trash', 'Bỏ ảnh này khỏi phiếu đang nhập') : '',
      has && !draft && !voided ? iconButton('image-remove-open danger', 'trash', 'Gỡ ảnh khỏi phiếu') : '',
      has && (draft || !beside) ? '<span class="image-sep" aria-hidden="true"></span>'
        + iconButton('image-size', large ? 'minimize' : 'maximize', draft ? 'Thu ảnh về khung Ghi phiếu thu' : large ? 'Thu về khung nhỏ cạnh sổ (Esc)' : 'Xem lớn') : '',
      draft ? '' : iconButton('image-close', 'close', 'Đóng (Esc)'),
    ].join('');
    const arrows = large && list.length > 1
      ? `<button type="button" class="image-prev" title="Ảnh trước" aria-label="Ảnh trước"${view.index > 0 ? '' : ' disabled'}>${icon('left', 24)}</button>`
        + `<button type="button" class="image-next" title="Ảnh sau" aria-label="Ảnh sau"${view.index < list.length - 1 ? '' : ' disabled'}>${icon('right', 24)}</button>` : '';
    // Thân: ảnh (bấm ở khung nhỏ để xem lớn), đáy là ảnh nhỏ, ô đính thêm và thanh phóng. Phiếu chưa có ảnh: ô dán ảnh.
    const column = has
      ? `<div class="image-viewer-col"><div class="image-stage"><div class="image-viewer-body"><p class="image-loading">Đang tải ảnh…</p>`
        + `<img alt="Ảnh chứng từ ${escape(title)}" draggable="false" hidden></div>${arrows}</div>`
        + `<div class="image-viewer-bar">${thumbs(list.length, view.index, !voided && list.length < MAX_IMAGES)}<span class="image-bar-gap"></span>${zoomControl()}</div></div>`
      : `<div class="image-viewer-col">${emptyBox(voided)}</div>`;
    // Ảnh của phiếu đang nhập, đang sửa nằm trong hộp của phiếu: hộp chặn khóa mọi thứ ngoài nó (cong-no-modal.js), mà ảnh phải bấm được cạnh ô gõ.
    const home = (draft ? ctx.entryBox() : beside && ctx.editing().box) || document.body;
    if (panel.parentNode !== home) home.append(panel);
    panel.hidden = false;
    panel.classList.toggle('empty', !has);
    panel.classList.toggle('large', large);
    panel.classList.toggle('beside', beside);
    panel.innerHTML = `<div class="image-viewer-head">${tags}`
      + `<button type="button" class="icon-btn image-info" title="${escape(note)}" aria-label="Lưu ý khi xem ảnh">${icon('info', 18)}</button>`
      + `<span class="image-head-gap"></span>${actions}</div>`
      + `<div class="image-viewer-main">${column}${large && !beside ? facts(receipt) : ''}</div>`
      + (view.removing ? '<div class="image-remove"><label>Lý do gỡ ảnh (bắt buộc) <input class="image-reason" maxlength="200" placeholder="Ví dụ: đính nhầm ảnh của khách khác"></label><span class="image-reason-error" role="alert"></span><div class="image-remove-actions"><button type="button" class="image-remove-cancel">Thôi</button><button type="button" class="image-remove-confirm danger">Gỡ ảnh</button></div></div>' : '')
      + (draft || voided ? '' : `<input type="file" class="image-file-saved" accept="${TYPES.join(',')}" multiple hidden>`);
    if (view.removing) panel.querySelector('.image-reason').focus();
    const image = list[view.index];
    if (!image) return;
    const shown = view;
    const failed = () => {
      const loading = panel?.querySelector('.image-loading');
      if (loading && view === shown) loading.textContent = 'Không tải được ảnh. Đóng rồi mở lại.';
    };
    imageUrl(image).then(url => {
      if (view !== shown || !panel) return;
      const img = panel.querySelector('.image-viewer-body img');
      if (!img) return;
      img.addEventListener('error', failed, { once: true });
      img.addEventListener('load', () => {
        if (view !== shown || !img.isConnected) return;
        panel.querySelector('.image-loading')?.remove();
        img.hidden = false;
        img.title = large ? 'Bấm để phóng 200%, bấm lần nữa về vừa khung; kéo để dời' : 'Bấm để xem lớn';
        zoomer = SoKhachV7ImageZoom.bind({ body: img.parentElement, img, bar: panel.querySelector('.image-viewer-bar'),
          step: shown.zoom ?? 0, portraitMax: large ? PORTRAIT_MAX : 0, onStep: step => { shown.zoom = step; },
          onTap: () => { if (large) return false; setLarge(true); return true; } });
        fillThumbs(shown, list);
      }, { once: true });
      img.src = url;
    }).catch(failed);
  }
  // Ảnh nhỏ ở đáy khung nạp sau ảnh chính (ảnh đã tải giữ trong bộ nhớ, chuyển ảnh không tải lại); lỗi thì giữ số thứ tự.
  function fillThumbs(shown, list) {
    list.forEach((image, index) => imageUrl(image).then(url => {
      const tile = view === shown ? panel?.querySelector(`.image-thumb-pick[data-index="${index}"]`) : null;
      if (tile) tile.innerHTML = `<img src="${escape(url)}" alt="">`;
    }).catch(() => {}));
  }
  function closeView() { view = null; renderView(); ctx.redraw(); }
  async function confirmRemove() {
    const reason = panel.querySelector('.image-reason')?.value.trim();
    if (!reason) { panel.querySelector('.image-reason-error').textContent = 'Cần ghi lý do trước khi gỡ.'; panel.querySelector('.image-reason').focus(); return; }
    const image = images()[view.index];
    await submit('imageRemove', { image_id: image.id, reason });
    if (api.lastOutcome()?.status !== 'saved') return;
    view = { ...view, removing: false };
    showNotice(`Đã gỡ 1 ảnh khỏi phiếu ${view.pid}. Ảnh không bị xóa hẳn, xem lại trong Lịch sử.`);
  }
  // Chọn ảnh từ máy: phiếu đã ghi dùng ô chọn của khung xem, phiếu đang nhập dùng ô chọn của khung Ghi phiếu thu.
  function pickFile() {
    const input = view.pid ? panel.querySelector('.image-file-saved')
      : [...document.querySelectorAll('.image-entry')].find(box => box.dataset.month === view.month)?.querySelector('.image-file');
    input?.click();
  }
  function onPanelClick(event) {
    const button = event.target.closest('button');
    if (!button || !view) return;
    // Đổi ảnh; phiếu đang nhập thì vẽ lại sổ để ảnh nhỏ trong khung Ghi phiếu thu tô đúng ảnh đang xem.
    const go = index => { view = { ...view, index, removing: false, zoom: 0 }; renderView(); if (!view.pid) ctx.redraw(); };
    if (button.matches('.image-close')) closeView();
    else if (button.matches('.image-size')) { if (view.pid) setLarge(!view.large); else closeView(); }
    else if (button.matches('.image-prev')) go(view.index - 1);
    else if (button.matches('.image-next')) go(view.index + 1);
    else if (button.matches('.image-thumb-pick')) go(Number(button.dataset.index));
    else if (button.matches('.image-zoom-in')) zoomer?.zoomBy(1);
    else if (button.matches('.image-zoom-out')) zoomer?.zoomBy(-1);
    else if (button.matches('.image-zoom-level')) zoomer?.fit();
    else if (button.matches('.image-zoom-tick')) zoomer?.zoomTo(Number(button.dataset.step));
    else if (button.matches('.image-download')) downloadImage();
    else if (button.matches('.image-add, .image-add-file')) pickFile();
    else if (button.matches('.image-info')) showNotice(button.title);
    else if (button.matches('.image-drop-draft')) dropDraft(view.month, view.index);
    else if (button.matches('.image-remove-open')) { view = { ...view, removing: true }; renderView(); }
    else if (button.matches('.image-remove-cancel')) { view = { ...view, removing: false }; renderView(); }
    else if (button.matches('.image-remove-confirm')) confirmRemove();
  }

  // Ảnh dán vào đâu: khung xem của phiếu đã ghi đang mở thì vào phiếu đó; còn lại vào khung Ghi phiếu thu (SO-GON-04: một
  // khung duy nhất, đang đóng thì mở ra).
  function entryMonth(node) {
    const box = node?.closest?.('.image-entry');
    if (box) return box.dataset.month;
    if (view?.month) return view.month;
    return ctx.entryImageKey();
  }
  function take(files, node) {
    if (!files.length) return false;
    const editing = ctx.editing();
    if (editing) { attachSaved(editing.pid, files); return true; }   // hộp Sửa phiếu thu đang mở: ảnh vào đúng phiếu đó
    if (view?.pid && (!node || panel?.contains(node) || !node.closest?.('.image-entry'))) { attachSaved(view.pid, files); return true; }
    const month = entryMonth(node);
    if (!month) { showNotice('Khách chưa có số dư đầu hiệu lực. Chưa thể ghi.'); return true; }
    addDrafts(month, files);
    return true;
  }
  // Excel trên Windows chép ô kèm luôn ảnh của ô: đang đứng ở ô nhập mà khay nhớ có chữ thì người dùng muốn dán chữ.
  const pastingText = event => Boolean(event.clipboardData?.getData?.('text/plain')?.trim())
    && Boolean(document.activeElement?.matches?.('textarea,[contenteditable="true"],input:not([type="checkbox"],[type="radio"],[type="button"],[type="file"])'));
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('paste', event => {
      const files = [...(event.clipboardData?.files ?? [])];
      if (!files.length || pastingText(event)) return;   // dán chữ vào ô nhập vẫn như thường
      event.preventDefault();
      take(files, document.activeElement);
    });
    document.addEventListener('dragover', event => {
      if (!event.dataTransfer?.types?.includes('Files')) return;
      event.preventDefault();
      event.target.closest?.('.image-drop')?.classList.add('over');
    });
    document.addEventListener('dragleave', event => event.target.closest?.('.image-drop')?.classList.remove('over'));
    document.addEventListener('drop', event => {
      const files = [...(event.dataTransfer?.files ?? [])];
      if (!files.length) return;
      event.preventDefault();
      take(files, event.target);
    });
    document.addEventListener('keydown', event => {
      // Esc trong ô nhập ngoài khung xem giữ việc riêng của ô đó (bỏ sửa), không đóng khung. Phiếu đã ghi đang xem lớn thì Esc
      // thu về khung nhỏ cạnh sổ trước; ảnh phiếu đang nhập thì Esc thu về khung Ghi phiếu thu.
      if (event.key !== 'Escape' || !view || (event.target.matches?.('input,select,textarea') && !panel?.contains(event.target))) return;
      if (view.pid && view.large && panel?.classList.contains('large')) setLarge(false); else closeView();
    });
    // Nút 📎 nằm trong sổ, chỗ dán ảnh nằm trong khung Ghi phiếu thu (ngoài #app): nghe ở document.
    document.addEventListener('click', onClick);
    document.addEventListener('change', event => {
      if (!event.target.matches?.('.image-file') || !event.target.files.length) return;
      const { pid, month } = event.target.closest('.image-entry').dataset, files = [...event.target.files];
      if (pid) attachSaved(pid, files); else addDrafts(month, files);
    });
  }
  function onClick(event) {
    const button = event.target.closest?.('button');
    if (!button) return;
    if (button.matches('.image-clip')) { view = { pid: button.dataset.pid, index: 0, zoom: 0 }; renderView(); ctx.redraw(); }
    else if (button.matches('.image-thumb-open')) { view = { month: button.dataset.month, index: Number(button.dataset.index), zoom: 0 }; renderView(); ctx.redraw(); }
    else if (button.matches('.image-thumb-drop')) dropDraft(button.dataset.month, Number(button.dataset.index));
    else if (button.matches('.image-pick')) button.closest('.image-entry').querySelector('.image-file').click();
  }
};
