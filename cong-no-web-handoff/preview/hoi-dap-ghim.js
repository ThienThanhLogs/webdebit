/* Ghim màn trên trang Hỏi đáp (HOI-MAN-01 mục 5, specs/hoi-web.md). Nút "Ghim" ở đầu ngăn màn giữ màn đang mở; màn chào có khối
 * "Màn đã ghim", bấm một thẻ thì mở lại màn đó trong cuộc hỏi với số vừa tra lại (máy chủ chạy lại các lần tra, không giữ số cũ).
 * Mỗi login tối đa 12 màn, giữ tới khi tự bỏ ghim (dấu × trên thẻ, hoặc bấm "Đã ghim" ở ngăn màn).
 *
 * API: GET /api/v7/hoi/ghim, POST /api/v7/hoi/ghim {ma}, POST /api/v7/hoi/ghim/bo {id}; mở màn đi qua hoi-dap-chung.js
 * (POST /api/v7/hoi/ghim/mo rồi chờ như một câu hỏi). Không đọc được danh sách (bot tắt, máy chủ cũ) thì không hiện gì.
 * Cần cong-no-net.js, hoi-dap-chung.js, hoi-dap-man.js, hoi-dap-trang.js nạp trước. Tên màn gán bằng textContent. */
(() => {
  'use strict';
  const net = globalThis.CongNoNet;
  const phien = globalThis.HoiDapChung;
  const screens = globalThis.HoiDapMan;
  const ICON = globalThis.HoiDapTrangIcon;
  const $ = id => document.getElementById(id);
  const root = $('hoi-dap-trang');
  const els = { box: $('hdt-ghim'), list: $('hdt-ghim-ds'), note: $('hdt-ghim-loi'), button: $('hdt-man-ghim'), problem: $('hdt-man-loi'),
    input: $('hdt-cau') };
  if (!net || !phien || !screens || !ICON || !root || !els.box || !els.button) return;
  const { el } = phien;
  let pins = [];
  let current = null;            // câu trả lời có màn đang mở ở ngăn phải
  let busy = false;
  const pinnedBy = new Map();    // mã câu trả lời → mã ghim, cho câu đã ghim trong trang này

  const day = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return d && m && y ? `${d}/${m}` : ''; };
  const pinOf = item => {
    const id = pinnedBy.get(item?.ma) ?? item?.ghim;
    return pins.some(pin => pin.id === id) ? id : null;
  };

  function say(line, text) {
    line.textContent = text ?? '';
    line.hidden = !text;
  }

  function syncButton() {
    const can = Boolean(current?.ma && screens.ok(current.man));
    els.button.hidden = !can;
    if (!can) return;
    const id = pinOf(current);
    els.button.innerHTML = busy ? '<span class="hdt-quay" aria-hidden="true"></span>' : ICON.ghim;
    els.button.append(el('span', 'hdt-man-ghim-chu', id ? 'Đã ghim' : 'Ghim'));   // màn hẹp chỉ còn hình, chữ vẫn là tên nút
    els.button.setAttribute('aria-pressed', String(Boolean(id)));
    els.button.title = id ? 'Bỏ ghim màn này' : 'Ghim màn này: mở lại ở màn chào, số tra mới mỗi lần mở';
    if (busy) els.button.setAttribute('aria-busy', 'true'); else els.button.removeAttribute('aria-busy');
  }

  function card(pin) {
    const row = el('li', 'hdt-ghim-the');
    const open = el('button', 'hdt-ghim-mo');
    open.type = 'button';
    open.title = 'Mở lại màn này với số mới';
    const icon = el('span', 'hdt-the-man-o');
    icon.innerHTML = ICON[pin.loai] ?? ICON.bang;
    const words = el('span', 'hdt-ghim-chu');
    words.append(el('strong', '', pin.tieu_de), el('span', '', [screens.LOAI[pin.loai] ?? 'Màn', day(pin.luc) && `ghim ${day(pin.luc)}`]
      .filter(Boolean).join(' · ')));
    open.append(icon, words);
    open.addEventListener('click', () => {
      if (phien.state.pending) return;
      phien.send(`Mở màn đã ghim: ${pin.tieu_de}`, false, pin.id);
      els.input.focus();
    });
    const drop = el('button', 'hdt-ghim-bo');
    drop.type = 'button';
    drop.innerHTML = ICON.bo;
    drop.setAttribute('aria-label', `Bỏ ghim: ${pin.tieu_de}`);
    drop.title = 'Bỏ ghim';
    drop.addEventListener('click', () => unpin(pin.id, els.note));
    row.append(open, drop);
    return row;
  }

  function draw() {
    els.list.replaceChildren(...pins.map(card));
    els.box.hidden = pins.length === 0 && els.note.hidden;
    syncButton();
  }

  async function load() {
    try {
      const body = await net.fetchJson('/api/v7/hoi/ghim', { what: 'màn đã ghim' });
      pins = Array.isArray(body?.ghim) ? body.ghim : [];
    } catch {
      pins = [];   // bot tắt hay máy chủ chưa có ghim: không hiện khối
    }
    draw();
  }

  async function act(path, body, line) {
    if (busy) return;
    busy = true;
    say(line, '');
    syncButton();
    try {
      const reply = await net.postJson(path, body, { what: 'màn đã ghim' });
      pins = Array.isArray(reply?.ghim) ? reply.ghim : pins;
      return reply;
    } catch (error) {
      say(line, net.messageOf(error, 'Chưa ghim được. Bấm lại sau ít phút.'));
      return null;
    } finally {
      busy = false;
      draw();
    }
  }

  async function unpin(id, line) {
    const reply = await act('/api/v7/hoi/ghim/bo', { id }, line);
    if (!reply) return;
    for (const [ma, pinned] of pinnedBy) if (pinned === id) pinnedBy.delete(ma);
    draw();
  }

  els.button.addEventListener('click', async () => {
    if (!current?.ma || busy) return;
    const id = pinOf(current);
    if (id) { await unpin(id, els.problem); return; }
    const item = current;
    const reply = await act('/api/v7/hoi/ghim', { ma: item.ma }, els.problem);
    if (reply?.id) pinnedBy.set(item.ma, reply.id);
    draw();
  });
  root.addEventListener('hdt-man', event => {
    current = event.detail;
    say(els.problem, '');
    syncButton();
  });
  let had = phien.state.items.length;
  phien.on(() => {   // Cuộc mới: về màn chào, đọc lại danh sách (màn đã ghim ở cuộc trước hiện ngay)
    const now = phien.state.items.length;
    if (had && !now) load();
    had = now;
  });
  load();
})();
