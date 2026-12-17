/* Thanh các cuộc hỏi trên trang Hỏi đáp (HOI-MAN-01 mục 7, specs/hoi-web.md), như thanh phiên của Claude hay ChatGPT: cột bên trái
 * liệt kê các cuộc login này đã hỏi (máy chủ giữ 50 cuộc, 90 ngày), xếp Hôm nay / Hôm qua / 7 ngày qua / 30 ngày qua / Cũ hơn. Bấm
 * một cuộc thì các câu đã hỏi hiện lại và hỏi tiếp trong cuộc đó (bot nhớ ngữ cảnh của cuộc); thùng rác xóa cuộc, hỏi lại tại dòng.
 *
 * Ngăn màn mở thì cột thu còn dải hẹp, đóng ngăn thì hiện lại; nút đầu cột thu/mở theo ý người dùng (nhớ ở localStorage). Màn hẹp
 * (≤760px) thì cột là ngăn kéo, mở bằng nút cạnh nút ☰. Câu vừa gửi ở cuộc mới hiện ngay đầu danh sách; câu trả lời về thì đọc lại
 * danh sách (bộ não lưu lượt trước khi trả lời). Ô tìm đầu cột lọc theo tên cuộc ngay khi gõ, không cần dấu, các chữ không cần
 * liền nhau (7/12/2026, như ô tìm phiên cũ của Claude Code); ↓ xuống dòng đầu, Enter mở dòng đầu, Esc xóa chữ đã gõ.
 *
 * API: GET /api/v7/hoi/cuoc, GET /api/v7/hoi/cuoc/xem?id=, POST /api/v7/hoi/cuoc/xoa {id}. Máy chủ báo login chưa bật hỏi đáp
 * (403) thì giấu cả thanh. Tên cuộc gán bằng textContent. Cần cong-no-net.js, hoi-dap-chu.js, hoi-dap-chung.js, hoi-dap-trang.js. */
(() => {
  'use strict';
  const net = globalThis.CongNoNet;
  const phien = globalThis.HoiDapChung;
  const chu = globalThis.HoiDapChu;
  const $ = id => document.getElementById(id);
  const root = $('hoi-dap-trang');
  const els = { bar: $('hdt-ls'), list: $('hdt-ls-ds'), note: $('hdt-ls-loi'), fold: $('hdt-ls-thu'), open: $('hdt-ls-mo'), shade: $('hdt-ls-che'),
    input: $('hdt-cau'), search: $('hdt-ls-tim'), searchBox: $('hdt-ls-tim-o') };
  if (!net || !phien || !chu || !root || !els.bar || !els.list || !els.fold) return;
  const { state, el } = phien;
  // Hình cố định trong mã, không có dữ liệu: gán bằng innerHTML được.
  const svg = path => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
  const ICON = {
    thanh: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15"/>'),
    dong: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    thung: svg('<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
  };
  const PREF = 'hoi-dap-ls';
  const GROUPS = [[0, 'Hôm nay'], [1, 'Hôm qua'], [7, '7 ngày qua'], [30, '30 ngày qua'], [Infinity, 'Cũ hơn']];
  const narrowQuery = matchMedia('(max-width: 760px)');
  let rows = null;            // danh sách máy chủ trả gần nhất; null khi chưa đọc được
  let loading = false;
  let asking = null;          // mã cuộc đang hỏi "Xóa cuộc này?"
  let opening = null;         // mã cuộc đang tải để mở
  let deleting = false;
  let manOpen = false;        // ngăn màn đang mở: cột thu còn dải hẹp
  let override = false;       // ngăn màn mở mà người dùng bấm mở cột: giữ mở tới khi ngăn đóng
  let wasPending = Boolean(state.pending);
  let query = '';             // chữ ở ô tìm
  const format = typeof CongNoFormat !== 'undefined' ? CongNoFormat : null;
  const fold = text => (format ? format.fold(text) : String(text ?? '').toLowerCase().trim());

  const pref = () => { try { return localStorage.getItem(PREF) === 'thu' ? 'thu' : 'mo'; } catch { return 'mo'; } };
  const setPref = value => { try { localStorage.setItem(PREF, value); } catch { /* bị tắt: chỉ nhớ trong trang này */ } };
  const clean = list => (Array.isArray(list) ? list.filter(row => row && phien.CHAT.test(row.id ?? '') && typeof row.tieu_de === 'string'
    && Number.isFinite(row.sua)) : []);

  function say(text, retry = false) {
    els.note.replaceChildren(text ?? '');
    if (retry) {
      const again = el('button', '', 'Thử lại');
      again.type = 'button';
      again.addEventListener('click', refresh);
      els.note.append(again);
    }
    els.note.hidden = !text;
  }

  function syncFold() {
    const narrow = narrowQuery.matches;
    const folded = !narrow && (manOpen ? !override : pref() === 'thu');
    root.dataset.ls = folded ? 'thu' : 'mo';
    const label = narrow ? 'Đóng danh sách cuộc hỏi' : folded ? 'Hiện các cuộc hỏi' : 'Thu gọn danh sách cuộc hỏi';
    els.fold.innerHTML = narrow ? ICON.dong : ICON.thanh;
    els.fold.setAttribute('aria-label', label);
    els.fold.title = label;
    els.fold.setAttribute('aria-expanded', String(!folded));
  }

  function openDrawer() {
    root.dataset.lsPhu = 'mo';
    els.shade.hidden = false;
    els.open.setAttribute('aria-expanded', 'true');
    (els.list.querySelector('[aria-current="true"]') ?? els.fold).focus();
  }

  function closeDrawer(back = true) {
    if (root.dataset.lsPhu !== 'mo') return;
    delete root.dataset.lsPhu;
    els.shade.hidden = true;
    els.open.setAttribute('aria-expanded', 'false');
    if (back) els.open.focus();
  }

  // Danh sách để vẽ: của máy chủ, cộng cuộc đang hỏi khi máy chủ chưa có (câu đầu vừa gửi, hay thôi chờ trước khi bộ não lưu).
  function shownRows() {
    const list = rows ? [...rows] : [];
    const first = state.items.find(item => item.k === 'q');
    if (state.cuoc && first && !list.some(row => row.id === state.cuoc)) list.unshift({ id: state.cuoc, tieu_de: first.text, sua: Date.now(), so_cau: 0 });
    return list;
  }

  // Tên cuộc có đủ mọi chữ đã gõ (bỏ dấu, không phân biệt hoa thường, thứ tự nào cũng được).
  function matches(row) {
    const name = ` ${fold(row.tieu_de)} `;
    return fold(query).split(' ').filter(Boolean).every(word => name.includes(word));
  }

  function confirmNode(row) {
    const item = el('li', 'hdt-ls-dong hoi');
    const yes = el('button', 'hdt-ls-co', 'Xóa');
    const no = el('button', 'hdt-ls-thoi', 'Thôi');
    yes.type = 'button';
    no.type = 'button';
    yes.disabled = deleting;
    yes.addEventListener('click', () => remove(row.id));
    no.addEventListener('click', () => {
      asking = null;
      render();
      els.list.querySelector(`.hdt-ls-cuoc[data-id="${row.id}"]`)?.focus();
    });
    item.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); no.click(); } });
    item.append(el('span', 'hdt-ls-hoi', 'Xóa cuộc này?'), yes, no);
    return item;
  }

  function rowNode(row) {
    if (asking === row.id) return confirmNode(row);
    const item = el('li', 'hdt-ls-dong');
    const current = row.id === state.cuoc;
    const blocked = Boolean(state.pending) && !current;
    const open = el('button', 'hdt-ls-cuoc');
    open.append(el('span', '', row.tieu_de));   // tên dài hiện hai dòng: nhiều câu hỏi mở đầu giống nhau (HD-01, audit 17/12/2026)
    open.type = 'button';
    open.dataset.id = row.id;
    if (current) open.setAttribute('aria-current', 'true');
    open.setAttribute('aria-disabled', String(blocked));
    if (opening === row.id) open.setAttribute('aria-busy', 'true');
    open.title = blocked ? 'Đang tra câu hỏi; xong rồi mới mở được cuộc khác'
      : [row.tieu_de, row.so_cau ? `${row.so_cau} câu` : '', `${chu.gio(row.sua)} ${chu.ngay(row.sua)}`].filter(Boolean).join(' · ');
    open.addEventListener('click', () => openRow(row));
    const drop = el('button', 'hdt-ls-xoa');
    drop.type = 'button';
    drop.innerHTML = ICON.thung;
    drop.setAttribute('aria-label', `Xóa cuộc: ${row.tieu_de}`);
    drop.title = 'Xóa cuộc này';
    drop.disabled = current && Boolean(state.pending);
    drop.addEventListener('click', () => {
      asking = row.id;
      render();
      els.list.querySelector('.hdt-ls-thoi')?.focus();
    });
    item.append(open, drop);
    return item;
  }

  function render() {
    const all = shownRows();
    if (els.searchBox) els.searchBox.hidden = !all.length && !query;
    const list = query.trim() ? all.filter(matches) : all;
    const nodes = [];
    if (!all.length && (rows || loading)) {
      nodes.push(el('p', 'hdt-ls-trong', loading && !rows ? 'Đang tải…' : 'Chưa có cuộc hỏi nào. Câu hỏi đầu của mỗi cuộc thành tên cuộc ở đây.'));
    } else if (!list.length && all.length) {
      nodes.push(el('p', 'hdt-ls-trong', `Không có cuộc nào có chữ «${query.trim()}». Ô tìm chỉ xem tên cuộc (câu hỏi đầu).`));
    }
    const today = chu.ngaySo(Date.now());
    let label = null;
    let group = null;
    for (const row of list) {
      const name = GROUPS.find(([max]) => today - chu.ngaySo(row.sua) <= max)[1];
      if (name !== label) {
        label = name;
        group = el('ul');
        nodes.push(el('h3', 'hdt-ls-nhom', name), group);
      }
      group.append(rowNode(row));
    }
    const focused = document.activeElement;
    const keep = els.list.contains(focused) ? focused.dataset.id : null;
    els.list.replaceChildren(...nodes);
    if (keep) els.list.querySelector(`.hdt-ls-cuoc[data-id="${keep}"]`)?.focus();   // vẽ lại khi câu về: focus không rơi mất
  }

  async function refresh() {
    loading = true;
    if (!rows) render();
    try {
      const body = await net.fetchJson('/api/v7/hoi/cuoc', { what: 'các cuộc hỏi' });
      rows = clean(body?.cuoc);
      say('');
    } catch (error) {
      if (error.status === 403) {   // login chưa bật hỏi đáp: không có gì để liệt kê
        els.bar.hidden = true;
        if (els.open) els.open.hidden = true;
        closeDrawer(false);
        return;
      }
      say(net.messageOf(error, 'Chưa đọc được các cuộc hỏi đã lưu.'), true);
    } finally {
      loading = false;
      render();
    }
  }

  async function openRow(row) {
    if (row.id === state.cuoc) { closeDrawer(false); els.input?.focus(); return; }
    if (state.pending || opening) return;
    opening = row.id;
    say('');
    render();
    try {
      const body = await net.fetchJson(`/api/v7/hoi/cuoc/xem?id=${encodeURIComponent(row.id)}`, { what: 'cuộc hỏi' });
      if (!phien.openChat(body?.cuoc)) say('Đang tra câu hỏi; xong rồi mới mở được cuộc khác.');
      else { closeDrawer(false); els.input?.focus(); }
    } catch (error) {
      const message = net.messageOf(error, 'Chưa mở được cuộc này. Bấm lại sau ít phút.');
      if (error.status === 404) await refresh();   // đã xóa ở tab khác hay quá 90 ngày: đọc lại danh sách (đọc xong thì xóa dòng báo)
      say(message);
    } finally {
      opening = null;
      render();
    }
  }

  async function remove(id) {
    if (deleting) return;
    deleting = true;
    render();
    try {
      const body = await net.postJson('/api/v7/hoi/cuoc/xoa', { id }, { what: 'xóa cuộc hỏi' });
      rows = clean(body?.cuoc);
      asking = null;
      say('');
      if (id === state.cuoc && !state.pending) phien.startOver();   // xóa cuộc đang mở: về màn chào
    } catch (error) {
      say(net.messageOf(error, 'Chưa xóa được cuộc này. Bấm Xóa lại.'));
    } finally {
      deleting = false;
      render();
      (els.list.querySelector('.hdt-ls-thoi') ?? els.list.querySelector('.hdt-ls-cuoc') ?? els.fold).focus();
    }
  }

  els.fold.addEventListener('click', () => {
    if (narrowQuery.matches) { closeDrawer(); return; }
    if (manOpen) override = !override;
    else setPref(pref() === 'thu' ? 'mo' : 'thu');
    syncFold();
  });
  els.search?.addEventListener('input', () => { query = els.search.value; render(); });
  els.search?.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const first = els.list.querySelector('.hdt-ls-cuoc');
    if (event.key === 'Escape' && els.search.value) {   // xóa chữ trước; Esc lần nữa mới đóng ngăn kéo (màn hẹp)
      event.preventDefault();
      event.stopPropagation();
      els.search.value = '';
      query = '';
      render();
    } else if (event.key === 'ArrowDown' && first) {
      event.preventDefault();
      first.focus();
    } else if (event.key === 'Enter' && first && query.trim()) {
      event.preventDefault();
      first.click();
    }
  });
  els.open?.addEventListener('click', openDrawer);
  els.shade?.addEventListener('click', () => closeDrawer());
  els.bar.addEventListener('keydown', event => {
    if (event.key === 'Escape' && root.dataset.lsPhu === 'mo') { event.preventDefault(); closeDrawer(); }
  });
  narrowQuery.addEventListener('change', () => { closeDrawer(false); syncFold(); });
  // Ngăn màn mở/đóng (hoi-dap-trang.js): mở thì cột thu cho màn rộng, đóng thì cột về như người dùng để.
  root.addEventListener('hdt-man', event => {
    const open = Boolean(event.detail);
    if (open === manOpen) return;
    manOpen = open;
    override = false;
    syncFold();
  });
  phien.on(() => {
    const answered = wasPending && !state.pending;
    wasPending = Boolean(state.pending);
    if (asking && !shownRows().some(row => row.id === asking)) asking = null;
    render();
    if (answered && state.cuoc) refresh();
  });
  syncFold();
  render();
  refresh();
})();
