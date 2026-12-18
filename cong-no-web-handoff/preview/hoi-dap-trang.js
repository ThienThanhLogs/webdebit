/* Trang Hỏi đáp (HOI-MAN-01, specs/hoi-web.md): kiểu khung chat AI nền sáng. Chưa hỏi gì thì là màn chào (câu hỏi lớn, ô gõ,
 * gợi ý); có câu hỏi thì thành cột chat. Phiên hỏi (gửi, chờ, Thôi chờ, Báo sai, Cuộc mới, lịch sử trong tab) ở hoi-dap-chung.js,
 * nên rời trang giữa lúc tra rồi quay lại vẫn thấy cuộc hỏi đang có.
 *
 * Lúc chờ, mỗi công cụ bot gọi hiện một dòng ("Tìm sổ khách", "Xem nợ của khách"…), dòng đang chạy có vòng quay, như khung chat
 * của Claude Code; câu trả lời về thì gập lại thành "Đã tra sổ · N bước · M giây", bấm để mở lại danh sách. Bot nghĩ thì bản tóm
 * tắt phần nghĩ (số đã che) xen giữa các bước thành khối chữ xám (HOI-MAN-01 mục 6, hoi-dap-nghi.js); dòng gập thành "Đã nghĩ và
 * tra sổ" hay "Đã nghĩ". Cũng như Claude Code: ô trống bấm ↑ ↓ gọi lại câu đã hỏi
 * (hoi-dap-goi-lai.js), Esc khi đang tra là Thôi chờ, đang tra vẫn gõ và Enter được: câu chờ tra xong mới gửi (hoi-dap-cho-gui.js).
 *
 * Câu trả lời mới về hiện dần từng chữ trong khoảng một giây (chỉ là cách hiện; chữ đã về đủ, gán bằng textContent); giảm chuyển
 * động thì hiện ngay. Không ghi gì lên sổ. Cần cong-no-net.js, hoi-dap-chu.js, hoi-dap-chung.js nạp trước. */
(() => {
  'use strict';
  const phien = globalThis.HoiDapChung;
  const chu = globalThis.HoiDapChu;
  const screens = globalThis.HoiDapMan;   // vẽ màn bot dựng (hoi-dap-man.js); thiếu thì câu trả lời chỉ có chữ
  const goiLai = globalThis.HoiDapGoiLai;   // ↑ ↓ gọi lại câu đã hỏi (hoi-dap-goi-lai.js); thiếu thì ↑ ↓ như thường
  const xuat = globalThis.HoiDapXuat;     // chép câu trả lời, tải bảng CSV (hoi-dap-xuat.js)
  const nghi = globalThis.HoiDapNghi;     // xếp phần nghĩ xen giữa các bước (hoi-dap-nghi.js)
  const choGuiLib = globalThis.HoiDapChoGui;   // câu gõ lúc đang tra, tra xong mới gửi (hoi-dap-cho-gui.js); thiếu thì phải chờ
  const quanLy = globalThis.HoiDapQuanLy;   // quản lý: chọn mức model, dòng chi phí (hoi-dap-quan-ly.js, HOI-MAN-01 mục 8)
  const phieu = globalThis.HoiDapPhieu;     // thẻ phiếu thu nháp (hoi-dap-phieu.js, HOI-LAM-01 mục 1)
  const anh = globalThis.HoiDapAnh;         // gửi kèm ảnh: kẹp giấy, dán, kéo thả (hoi-dap-anh.js, HOI-MAN-01 mục 9)
  const IMAGE_QUESTION = 'Xem ảnh này giúp mình.';   // chỉ gửi ảnh, không gõ chữ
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
    chep: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>'),
    buoc: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    nghi: svg('<path d="M9.5 18h5M10.5 21h3"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.9V16h5v-.2c0-.8.4-1.5 1-1.9A6 6 0 0 0 12 3z"/>'),
    xuong: svg('<path d="M6 9l6 6 6-6"/>'),
    co: svg('<path d="M5 21V4h11l-1.5 4L16 12H5"/>'),
    bang: svg('<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M10 10v9"/>'),
    cot: svg('<path d="M5 6h9M5 12h14M5 18h6"/>'),
    the_so: svg('<rect x="3.5" y="6" width="7.5" height="12" rx="1.5"/><rect x="13" y="6" width="7.5" height="12" rx="1.5"/>'),
    chong: svg('<rect x="3" y="9" width="18" height="6" rx="1.5"/><path d="M9 9v6M14 9v6M18 9v6"/>'),
    thac: svg('<path d="M4 6h5M7 10h6M11 14h4M4 18h11"/>'),
    nhieu: svg('<rect x="4" y="4" width="16" height="5" rx="1.5"/><rect x="4" y="11" width="7" height="9" rx="1.5"/><rect x="13" y="11" width="7" height="9" rx="1.5"/>'),
    ghim: svg('<path d="M9 3.5h6l-1 6.5 3.5 3.5h-11L10 10z"/><path d="M12 13.5V21"/>'),
    bo: svg('<path d="M7 7l10 10M17 7L7 17"/>'),
  };
  globalThis.HoiDapTrangIcon = ICON;   // hoi-dap-ghim.js vẽ thẻ màn đã ghim bằng cùng bộ hình
  const els = { home: $('hdt-home'), chat: $('hdt-chat'), homeSlot: $('hdt-cho-o-home'), chatSlot: $('hdt-cho-o-chat'), status: $('hdt-trang-thai'),
    picks: $('hdt-goi-y'), log: $('hdt-log'), scroller: $('hdt-cuon'), down: $('hdt-xuong'), fresh: $('hdt-moi'), form: $('hdt-go'),
    input: $('hdt-cau'), submit: $('hdt-gui'), panel: $('hdt-man'), panelIcon: $('hdt-man-o'), panelTitle: $('hdt-man-ten'),
    panelSub: $('hdt-man-phu'), panelOpen: $('hdt-man-mo'), panelClose: $('hdt-man-dong'), panelBody: $('hdt-man-than'),
    panelSource: $('hdt-man-nguon'), panelCsv: $('hdt-man-csv'), panelOld: $('hdt-man-cu'), hint: $('hdt-meo'), title: $('hdt-ten'), queue: $('hdt-xep'),
    queueText: $('hdt-xep-chu'), queueEdit: $('hdt-xep-sua') };
  let shown = null;                 // câu trả lời có màn đang mở ở ngăn phải
  let mode = 'cho';                 // 'cho' đang hỏi máy chủ; 'bat' được hỏi; 'tat' không được hỏi; 'loi' không đọc được trạng thái
  let ticker = null;
  let stepView = null;              // vẽ lại danh sách bước của câu đang tra tại chỗ (phien.onStep)
  let choGui = null;                // câu chờ gửi (gắn ở cuối, sau phien.on(render))
  let pinned = true;                // cột chat đang ở cuối (tính lúc cuộn)
  let lastAnswer = state.items.findLast(item => item.k === 'a') ?? null;   // câu trả lời mới hơn câu này thì hiện dần
  let lastChat = state.cuoc;        // đổi cuộc (mở cuộc đã lưu, Cuộc mới): câu đã có không hiện dần, không tự mở màn
  const FLAG_MS = 86_400_000;       // máy chủ chỉ nhận Báo sai trong một ngày sau khi trả lời (v7_hoi.FLAG_KEEP_SECONDS)

  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = () => matchMedia('(max-width: 760px)').matches;

  function grow() {
    els.input.style.height = 'auto';
    els.input.style.height = `${Math.min(els.input.scrollHeight, 180)}px`;
  }

  function syncButtons() {
    const ready = mode === 'bat';
    els.input.disabled = !ready;
    const later = Boolean(state.pending) && Boolean(choGui);   // đang tra: nút Gửi xếp câu chờ
    const image = Boolean(anh?.co());
    const empty = !els.input.value.trim() && !image;
    // Ảnh không xếp chờ được (câu chờ chỉ giữ chữ): đang tra thì gửi ảnh sau. Đang thu nhỏ ảnh thì chờ xong.
    els.submit.disabled = !ready || empty || Boolean(anh?.dangThuNho()) || (Boolean(state.pending) && (!later || image));
    const label = later ? 'Gửi khi tra xong' : 'Gửi câu hỏi';
    if (els.submit.getAttribute('aria-label') !== label) {
      els.submit.setAttribute('aria-label', label);
      els.submit.title = later ? 'Gửi khi tra xong (Enter)' : 'Gửi (Enter)';
    }
    els.fresh.disabled = Boolean(state.pending);
    for (const pick of els.picks.querySelectorAll('button')) pick.disabled = !ready;
    const clip = els.form.querySelector('.hdt-kem');   // nút kẹp giấy (hoi-dap-anh.js)
    if (clip) clip.disabled = !ready;
  }

  function syncDown() {
    const box = els.scroller;
    els.down.hidden = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  }

  function picks() {
    els.picks.replaceChildren();
    for (const sample of chu.GOI_Y) {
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
    if (item.anh) {
      // Ảnh nhỏ khi ảnh còn trong trang; tải lại trang thì chỉ còn dòng ghi có ảnh (ảnh không lưu).
      const url = phien.anhCua(item);
      if (url) {
        const image = el('img', 'hdt-hoi-anh');
        image.src = url;
        image.alt = 'Ảnh gửi kèm câu hỏi';
        row.append(image);
      } else {
        row.append(el('span', 'hdt-hoi-kem', 'Kèm một ảnh (ảnh không lưu lại)'));
      }
    }
    row.append(el('div', 'hdt-hoi', item.text));
    if (item.at) {
      // Câu của hôm khác (cuộc đã lưu): giờ kèm ngày, để biết số trong câu trả lời là số lúc nào.
      const today = chu.ngaySo(item.at) === chu.ngaySo(Date.now());
      const time = el('time', 'hdt-gio', today ? chu.gio(item.at) : `${chu.gio(item.at)} · ${chu.ngay(item.at)}`);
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

  // Màn bot dựng (HOI-MAN-01 mục 4): thẻ dưới câu trả lời mở/đóng ngăn phải; ngăn chỉ mở một màn một lúc.
  function syncCards() {
    for (const card of els.log.querySelectorAll('.hdt-the-man')) {
      const on = state.items[Number(card.dataset.i)] === shown;
      card.setAttribute('aria-expanded', String(on));
      card.querySelector('.hdt-the-man-mo').textContent = on ? 'Đang mở' : 'Mở';
    }
    syncOld();
  }

  // Audit bot 18/12/2026 (BOT-04): câu trả lời mới không có màn thì ngăn phải vẫn giữ màn của câu trước, trông như số của câu
  // mới. Màn đang mở không phải của câu trả lời mới nhất thì ngăn ghi rõ nó của câu hỏi nào; màn vẫn mở để đối chiếu.
  function syncOld() {
    if (!els.panelOld) return;
    const latest = state.items.findLast(row => row.k === 'a' && !row.error && !row.thoi);
    const old = Boolean(shown) && Boolean(latest) && latest !== shown;
    els.panelOld.hidden = !old;
    if (!old) return;
    const asked = state.items.slice(0, state.items.indexOf(shown)).findLast(row => row.k === 'q')?.text ?? '';
    els.panelOld.textContent = asked ? `Màn của câu hỏi trước: ${asked}` : 'Màn của câu hỏi trước';
    els.panelOld.title = els.panelOld.textContent;
  }

  function closePanel() {
    if (!shown) return;
    shown = null;
    els.panel.hidden = true;
    delete root.dataset.man;
    syncCards();
    root.dispatchEvent(new CustomEvent('hdt-man', { detail: null }));   // nút Ghim (hoi-dap-ghim.js) theo màn đang mở
  }

  function openPanel(item, byUser) {
    const screen = item.man;
    shown = item;
    els.panelIcon.innerHTML = ICON[screen.loai] ?? ICON.bang;
    els.panelTitle.textContent = screen.tieu_de;
    els.panelSub.textContent = screens.ten(screen);
    const link = typeof screen.mo === 'string' && LINK.test(screen.mo);
    els.panelOpen.hidden = !link;
    if (link) els.panelOpen.href = screen.mo;
    els.panelSource.textContent = typeof screen.nguon === 'string' ? screen.nguon : '';
    els.panelSource.hidden = !els.panelSource.textContent;
    const latest = () => state.items.findLast(row => row.k === 'a' && !row.error && !row.thoi) === item;
    const next = latest() ? block => {
      if (!latest() || state.pending) return;
      phien.send(`Xem tiếp các dòng chưa tải của màn “${block.tieu_de}”, giữ nguyên khách, thời gian, bộ lọc và thứ tự. Dùng trang tiếp theo của nguồn, không lặp lại trang đã xem.`);
    } : null;
    els.panelBody.replaceChildren(screens.ve(screen, next));
    if (els.panelCsv) els.panelCsv.hidden = !xuat?.tables(screen).length;   // chỉ màn có bảng mới tải CSV
    els.panelBody.scrollTop = 0;
    els.panel.hidden = false;
    root.dataset.man = 'mo';
    syncCards();
    root.dispatchEvent(new CustomEvent('hdt-man', { detail: item }));
    if (byUser) els.panelTitle.focus({ preventScroll: true });
  }

  function screenCard(item, index) {
    const card = el('button', 'hdt-the-man');
    card.type = 'button';
    card.dataset.i = String(index);
    card.setAttribute('aria-controls', 'hdt-man');
    const icon = el('span', 'hdt-the-man-o');
    icon.innerHTML = ICON[item.man.loai] ?? ICON.bang;
    const words = el('span', 'hdt-the-man-chu');
    words.append(el('strong', '', item.man.tieu_de), el('span', '', screens.ten(item.man)));
    card.append(icon, words, el('span', 'hdt-the-man-mo'));
    card.addEventListener('click', () => { if (shown === item) closePanel(); else openPanel(item, true); });
    return card;
  }

  // Các bước tra và phần nghĩ: công cụ gọi liền nhau trùng tên gộp một dòng "×N", đoạn nghĩ liền nhau gộp một khối chữ xám
  // (hoi-dap-nghi.js). `live` (đang chờ): chỉ các bước bằng lời thường, dòng cuối có vòng quay; chữ nghĩ không hiện lúc chờ
  // (audit bot 18/12/2026, BOT-03: chữ nghĩ thường là tiếng Anh, lộ tên công cụ), bot đang nghĩ thì dòng cuối là "Đang nghĩ".
  // Chữ nghĩ vẫn xem được khi mở dòng "Đã nghĩ và tra sổ" của câu trả lời (HOI-MAN-01 mục 6).
  function stepList(names, thinks, live) {
    const list = el('ol', 'hdt-buoc-ds');
    const rows = nghi ? nghi.rows(names, thinks) : names.map(ten => ({ loai: 'buoc', ten, lan: 1 }));
    rows.forEach((row, index) => {
      const mark = el('span', 'hdt-buoc-dau');
      if (row.loai === 'nghi' && live) {
        if (index < rows.length - 1) return;
        const item = el('li', 'dang');
        mark.append(el('span', 'hdt-quay'));
        item.append(mark, el('span', '', 'Đang nghĩ'));
        list.append(item);
        return;
      }
      if (row.loai === 'nghi') {
        mark.innerHTML = ICON.nghi;
        const item = el('li', 'hdt-nghi');
        item.append(mark, el('span', 'hdt-nghi-chu', row.chu));
        list.append(item);
        return;
      }
      const running = live && index === rows.length - 1;
      const item = el('li', running ? 'dang' : '');
      if (running) mark.append(el('span', 'hdt-quay'));
      else mark.innerHTML = ICON.buoc;
      item.append(mark, el('span', '', phien.buocTen(row.ten) + (row.lan > 1 ? ` ×${row.lan}` : '')));
      list.append(item);
    });
    if (!live && nghi?.masked(thinks)) list.append(el('li', 'hdt-nghi-che', nghi.NOTE));
    return list;
  }

  // Dòng đầu câu trả lời: "Đã tra sổ · N giây"; có bước, phần nghĩ hay chi phí thì là nút mở phần chi tiết (gập sẵn). Dòng chi
  // phí của quản lý (HOI-MAN-01 mục 8) nằm cuối phần gập, không còn đứng cạnh các nút (audit bot 18/12/2026, BOT-06).
  function doneLine(item, index) {
    const seconds = `${Math.max(1, Math.round(item.tra / 1000))} giây`;
    const names = phien.cleanSteps(item.buoc);
    const thinks = phien.cleanThinks(item.nghi);
    const cost = quanLy?.sach(item.chiPhi);   // chỉ câu của quản lý có chi phí (API bỏ của người dùng)
    if (!names.length && !thinks.length && !cost) {
      const done = el('span', 'hdt-da-tra');
      done.innerHTML = ICON.xong;
      done.append(`Đã tra sổ · ${seconds}`);
      return [done];
    }
    const toggle = el('button', 'hdt-da-tra');
    toggle.type = 'button';
    toggle.innerHTML = ICON.xong;
    const what = !thinks.length ? 'Đã tra sổ' : names.length ? 'Đã nghĩ và tra sổ' : 'Đã nghĩ';
    toggle.append(`${what}${names.length ? ` · ${names.length} bước` : ''} · ${seconds}`);
    const caret = el('span', 'hdt-da-tra-mo');
    caret.innerHTML = ICON.xuong;
    toggle.append(caret);
    const list = stepList(names, thinks, false);
    if (cost) {
      const line = el('li', 'hdt-chi-phi-dong');
      line.append(quanLy.dong(cost));
      list.append(line);
    }
    list.id = `hdt-buoc-${index}`;
    toggle.setAttribute('aria-controls', list.id);
    const show = open => {
      list.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
    };
    show(item.moBuoc === true);
    toggle.addEventListener('click', () => { item.moBuoc = list.hidden; show(item.moBuoc); syncDown(); });
    return [toggle, list];
  }

  function answerNode(item, index) {
    const box = el('div', `hdt-dap${item.error ? ' loi' : ''}${item.thoi ? ' thoi' : ''}`);
    if (Number.isFinite(item.tra) && !item.error) box.append(...doneLine(item, index));
    box.append(textNode(item.text));
    if (screens?.ok(item.man)) box.append(screenCard(item, index));
    // Phiếu thu nháp bot soạn (HOI-LAM-01 mục 1): mỗi phiếu một thẻ có nút mở Sổ khách điền sẵn; bot không ghi gì.
    if (!item.error && phieu) for (const draft of item.viec ?? []) box.append(phieu.the(draft));
    if (item.notes?.length) {
      const notes = el('ul', 'hdt-ghi');
      for (const note of item.notes) notes.append(el('li', '', note));
      box.append(notes);
    }
    const actions = el('div', 'hdt-viec');
    // Nút mở đúng chỗ (HOI-LAM-01 mục 4): sổ, tháng, chuyến được tô. Nút có nhãn trùng link Mở trang thì đứng thay Mở trang:
    // câu trích hai sổ có hai nút mang tên sổ, không còn một nút "Mở trang" không rõ của sổ nào (audit bot 18/12/2026, BOT-17).
    const places = item.error ? [] : (item.moThem ?? []).filter(place => LINK.test(place?.link ?? ''));
    if (typeof item.link === 'string' && LINK.test(item.link) && !places.some(place => place.link === item.link)) {
      const link = el('a', '', 'Mở trang');
      link.href = item.link;
      link.insertAdjacentHTML('beforeend', ICON.mo);
      actions.append(link);
    }
    for (const place of places) {
      const open = el('a', 'hdt-mo-cho');
      open.href = place.link;
      open.title = String(place.nhan ?? '');
      open.append(el('span', '', String(place.nhan ?? '')));
      open.insertAdjacentHTML('beforeend', ICON.mo);
      actions.append(open);
    }
    if (!item.error && !item.thoi && xuat && navigator.clipboard) actions.append(copyButton(item));
    let problemLine = null;
    if (item.ma && !item.error && !(Number.isFinite(item.luc) && Date.now() - item.luc > FLAG_MS)) {
      problemLine = el('p', 'hdt-bao-loi');
      problemLine.hidden = true;
      actions.append(flagButton(item, problemLine));
    }
    // Câu có ảnh chỉ hỏi lại được khi ảnh còn trong trang (ảnh không lưu, HOI-MAN-01 mục 9).
    if (item.retry && index === state.items.length - 1 && !state.pending && (!item.anh || phien.anhCuoi())) {
      const again = el('button', 'hdt-ghost', 'Hỏi lại');
      again.type = 'button';
      again.addEventListener('click', () => { state.items.pop(); phien.send(item.retry, true, null, item.anh ? phien.anhCuoi() : null); });
      actions.append(again);
    }
    if (actions.childElementCount) box.append(actions);
    if (problemLine) box.append(problemLine);
    return box;
  }

  // Nút Chép: chữ trả lời và dòng nguồn vào bộ nhớ tạm; chữ trên nút đổi "Đã chép" hai giây.
  function copyButton(item) {
    const button = el('button', 'hdt-ghost hdt-chep');
    button.type = 'button';
    button.title = 'Chép câu trả lời và nguồn để dán vào Zalo hay ghi chú';
    button.innerHTML = ICON.chep;
    const words = el('span', '', 'Chép');
    button.append(words);
    let timer = null;
    button.addEventListener('click', async () => {
      const ok = await copyAnswer(item);
      words.textContent = ok ? 'Đã chép' : 'Chưa chép được';
      clearTimeout(timer);
      timer = setTimeout(() => { words.textContent = 'Chép'; }, 2000);
    });
    return button;
  }

  async function copyAnswer(item) {
    try { await navigator.clipboard.writeText(xuat.copyText(item)); return true; } catch { return false; }
  }

  // Báo ngắn ở dòng gợi ý dưới ô gõ (lệnh /chep), rồi trả lại gợi ý cũ.
  let hintTimer = null;
  function hintSay(text) {
    if (!els.hint) return;
    els.hint.dataset.goc ??= els.hint.textContent;
    els.hint.textContent = text;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { els.hint.textContent = els.hint.dataset.goc; }, 2500);
  }

  async function copyLast() {
    const last = state.items.findLast(item => item.k === 'a' && !item.error && !item.thoi);
    if (!last || !xuat || !navigator.clipboard) { hintSay('Chưa có câu trả lời để chép'); return; }
    hintSay(await copyAnswer(last) ? 'Đã chép câu trả lời gần nhất' : 'Trình duyệt chưa cho chép');
  }

  function waitingNode() {
    const box = el('div', 'hdt-cho-khoi');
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
    stop.title = 'Ngừng chờ câu này (phím Esc); hỏi lại sau được';
    stop.addEventListener('click', () => { phien.giveUp(); els.input.focus(); });
    row.append(icon, text, stop);
    ticker = setInterval(() => { if (state.pending) say(); }, 1000);
    const steps = el('div');
    steps.setAttribute('aria-live', 'off');
    const view = () => {
      const names = phien.cleanSteps(state.pending?.buoc);
      const thinks = phien.cleanThinks(state.pending?.nghi);
      return names.length || thinks.length ? [stepList(names, thinks, true)] : [];
    };
    stepView = () => {
      const scroller = els.scroller;
      const atEnd = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
      steps.replaceChildren(...view());
      if (atEnd) scroller.scrollTop = scroller.scrollHeight;   // đang ở cuối thì theo bước mới; đang đọc câu cũ thì để yên
      syncDown();
    };
    steps.append(...view());
    box.append(row, steps);
    return box;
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
    els.input.placeholder = chatting ? 'Hỏi tiếp…' : 'Hỏi về công nợ…';
    clearInterval(ticker);
    stepView = null;
    if (!chatting || !state.items.includes(shown)) closePanel();   // Cuộc mới, hay câu đã ra khỏi lịch sử
    if (state.cuoc !== lastChat) {   // vừa mở cuộc đã lưu (hay Cuộc mới): câu trả lời cuối đã có từ trước, không phải câu mới về
      lastChat = state.cuoc;
      lastAnswer = state.items.findLast(item => item.k === 'a') ?? null;
    }
    if (chatting) {
      els.log.replaceChildren();
      const first = state.items.find(item => item.k === 'q' && item.at);
      // Tên cuộc trên thanh đầu là câu hỏi đầu, như tên ở thanh các cuộc hỏi (hoi-dap-cuoc.js): đổi cuộc thì biết đang ở cuộc nào.
      const name = state.items.find(item => item.k === 'q')?.text ?? 'Hỏi đáp';
      els.title.textContent = name;
      els.title.title = name;
      if (first && chu.ngaySo(first.at) !== chu.ngaySo(Date.now())) {
        els.log.append(el('p', 'hdt-cu', `Cuộc hỏi ngày ${chu.ngay(first.at)}. Số trong các câu trả lời là số lúc hỏi; hỏi tiếp thì bot tra lại số mới.`));
      }
      let fresh = null;
      state.items.forEach((item, index) => {
        const node = item.k === 'q' ? questionNode(item) : answerNode(item, index);
        if (item.k === 'a' && index === state.items.length - 1 && item !== lastAnswer && !item.error && !item.thoi) fresh = { item, node };
        els.log.append(node);
      });
      if (state.pending) els.log.append(waitingNode());
      lastAnswer = state.items.findLast(item => item.k === 'a') ?? null;
      // Câu mới có màn: mở ngay, không lấy focus khỏi ô gõ. Màn hẹp thì ngăn phủ cả trang, nên chờ người dùng bấm thẻ.
      if (fresh && screens?.ok(fresh.item.man) && !narrow()) openPanel(fresh.item, false);
      syncCards();
      els.scroller.scrollTop = els.scroller.scrollHeight;
      if (fresh) reveal(fresh.node);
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

  // Gửi một câu: ghi vào danh sách ↑ ↓ rồi hỏi máy chủ. `image`: ảnh trong ô gõ (chỉ khi bấm Gửi, câu chờ và lệnh "/" không mang
  // ảnh); câu đã vào cuộc hỏi thì ô gõ bỏ ảnh.
  function ask(question, image = null) {
    if (question !== IMAGE_QUESTION) goiLai?.ghi(question);
    phien.send(question, false, null, image);
    if (image) anh.daGui();
  }

  els.form.addEventListener('submit', event => {
    event.preventDefault();
    if (mode !== 'bat' || anh?.dangThuNho()) return;
    const image = Boolean(anh?.co());
    const question = els.input.value.trim() || (image ? IMAGE_QUESTION : '');
    if (!question) return;
    if (state.pending && image) { anh.bao('Chờ câu đang tra xong rồi gửi ảnh.'); return; }
    if (state.pending && !choGui?.xep(question)) return;
    els.input.value = '';
    grow();
    if (state.pending) { syncButtons(); return; }
    ask(question, anh?.lay() ?? null);
  });
  els.input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); els.form.requestSubmit(); }
  });
  els.input.addEventListener('input', () => { grow(); syncButtons(); });
  goiLai?.gan(els.input, () => { grow(); syncButtons(); });
  // Esc khi đang tra: như nút Thôi chờ (Claude Code: Esc ngắt). Bảng lệnh và ngăn màn dùng Esc trước thì đã chặn hoặc đánh dấu.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || !state.pending) return;
    event.preventDefault();
    phien.giveUp();
    els.input.focus();
  });
  els.fresh.addEventListener('click', () => {
    if (state.pending) return;
    phien.startOver();
    els.input.focus();
  });
  els.scroller.addEventListener('scroll', () => {
    const box = els.scroller;
    pinned = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    syncDown();
  }, { passive: true });
  // Ô gõ cao lên (dòng câu chờ, câu nhiều dòng) thì cột chat thấp lại: đang ở cuối thì giữ ở cuối, không để ô gõ che dòng cuối.
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => { if (pinned) els.scroller.scrollTop = els.scroller.scrollHeight; syncDown(); }).observe(els.scroller);
  }
  els.down.addEventListener('click', () => {
    els.scroller.scrollTo({ top: els.scroller.scrollHeight, behavior: reduced() ? 'auto' : 'smooth' });
    els.input.focus();
  });
  els.panelClose.addEventListener('click', () => { closePanel(); els.input.focus(); });
  els.panelCsv?.addEventListener('click', () => { if (shown) xuat.download(shown.man); });
  // Lệnh "/" và chọn khách "@" (hoi-dap-lenh.js). Đang tra mà chọn lệnh hỏi sẵn: để câu trong ô, gửi sau.
  globalThis.HoiDapLenh?.gan({ input: els.input, anchor: els.form, actions: { moi: () => els.fresh.click(), chep: copyLast },
    send: text => {
      if (mode !== 'bat') return;
      if (state.pending && choGui?.xep(text)) return;
      if (state.pending) { els.input.value = text; grow(); syncButtons(); return; }
      ask(text);
    } });
  els.panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closePanel(); els.input.focus(); }
  });
  phien.on(render);
  phien.onStep(() => stepView?.());
  // Sau phien.on(render): câu trả lời về thì trang vẽ trước, rồi câu chờ mới gửi hay về lại ô gõ.
  choGui = choGuiLib && els.queue ? choGuiLib.gan({ phien, box: els.queue, textEl: els.queueText, editButton: els.queueEdit,
    input: els.input, send: text => { if (mode === 'bat') ask(text); }, onChange: () => { grow(); syncButtons(); } }) : null;
  quanLy?.gan(els.form.querySelector('.hdt-go-duoi'));
  anh?.gan({ form: els.form, input: els.input, row: els.form.querySelector('.hdt-go-duoi'), onChange: syncButtons });
  picks();
  start();
})();
