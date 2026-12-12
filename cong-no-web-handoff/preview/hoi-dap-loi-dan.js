/* Lời dặn cho bot trên trang Hỏi đáp (HOI-LOI-DAN-01, specs/hoi-loi-dan.md): quản lý gõ lời dặn thêm, bot làm theo từ câu hỏi sau,
 * cho mọi người hỏi trên web và Zalo. Lời dặn lưu ở bộ não; trang đọc, lưu qua /api/v7/admin/hoi-loi-dan (chỉ quản lý).
 *
 * Chỉ quản lý thấy nút: trang của người dùng có <html data-role="user"> (QUYEN-01), và API cũng chặn. Hộp là <dialog> thật
 * (showModal: chặn trang sau, Esc đóng, tiêu điểm về nút). Esc khi còn chữ chưa lưu thì không đóng mà nhắc bấm Thôi. Xóa hết chữ
 * rồi bấm "Bỏ lời dặn" là bot trả lời như mặc định. "Dùng lại" chép một bản cũ vào ô, chưa lưu. Chữ gán bằng textContent.
 * Mỗi lần chữ hay trạng thái đổi, hộp báo `hdt-ld-doi` ({ saved, typed }) cho khối "Thử trước khi lưu". */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const dialog = $('hdt-ld'), opener = $('hdt-ld-mo');
  if (!dialog || !opener || document.documentElement.dataset.role === 'user') return;
  const PATH = '/api/v7/admin/hoi-loi-dan';
  const MAX = 2000;
  const net = globalThis.CongNoNet;
  const els = { box: $('hdt-ld-chu'), save: $('hdt-ld-luu'), note: $('hdt-ld-bao'), count: $('hdt-ld-so'), last: $('hdt-ld-sua'),
    past: $('hdt-ld-cu'), pastTitle: $('hdt-ld-cu-ten'), pastList: $('hdt-ld-cu-ds'), form: $('hdt-ld-form') };
  let saved = null;   // chữ đang dùng trên máy chủ; null khi chưa đọc được (không cho lưu)
  let busy = false;
  let loads = 0;      // lần đọc mới nhất: lần đọc cũ về muộn thì bỏ

  const two = n => String(n).padStart(2, '0');
  const when = ms => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())} ${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`; };
  const typed = () => els.box.value.trim();
  const dirty = () => saved !== null && typed() !== saved;
  const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };

  function say(text, kind = '') {
    els.note.hidden = !text;
    els.note.textContent = text;
    if (kind) els.note.dataset.loai = kind; else delete els.note.dataset.loai;
  }

  function sync() {
    els.count.textContent = `${els.box.value.length.toLocaleString('vi-VN')}/${MAX.toLocaleString('vi-VN')} chữ`;
    els.save.disabled = busy || !dirty();
    els.save.textContent = !typed() && saved ? 'Bỏ lời dặn' : 'Lưu lời dặn';
    dialog.dispatchEvent(new CustomEvent('hdt-ld-doi', { detail: { saved, typed: typed() } }));   // cho khối Thử (hoi-dap-loi-dan-thu.js)
  }

  function version(row) {
    const item = el('li');
    const head = el('div', 'hdt-ld-ban-dau');
    const reuse = el('button', 'hdt-ld-dung', 'Dùng lại');
    reuse.type = 'button';
    reuse.addEventListener('click', () => {
      els.box.value = row.chu;
      sync();
      say('Đã chép bản này vào ô. Bấm Lưu để bot dùng lại.');
      els.box.focus();
    });
    head.append(el('span', '', `${row.nguoi} · ${when(row.sua)}`), reuse);
    item.append(head, el('p', `hdt-ld-ban-chu${row.chu ? '' : ' trong'}`, row.chu || 'Bỏ lời dặn (bot trả lời như mặc định)'));
    return item;
  }

  function draw(body) {
    saved = body.chu;
    els.box.value = body.chu;
    els.last.textContent = body.sua ? `Sửa lần cuối: ${body.nguoi}, ${when(body.sua)}` : 'Chưa có lời dặn.';
    els.past.hidden = !body.lich_su.length;
    els.pastTitle.textContent = `Các lần sửa trước (${body.lich_su.length})`;
    els.pastList.replaceChildren(...body.lich_su.map(version));
    sync();
  }

  async function load() {
    const mine = ++loads;
    saved = null;
    els.box.disabled = true;
    say('Đang đọc lời dặn…');
    sync();
    try {
      const body = await net.fetchJson(PATH, { what: 'lời dặn của bot' });
      if (mine !== loads) return;
      draw(body);
      els.box.disabled = false;
      say('');
      if (dialog.open) els.box.focus();
    } catch (error) {
      if (mine === loads) say(net.messageOf(error, 'Chưa đọc được lời dặn. Bạn mở lại sau ít phút.'), 'loi');
    }
  }

  opener.closest('[hidden]')?.removeAttribute('hidden');
  opener.addEventListener('click', () => {
    els.past.open = false;
    dialog.showModal();
    load();
  });
  els.box.addEventListener('input', () => { sync(); if (els.note.dataset.loai === 'xong') say(''); });
  dialog.addEventListener('click', event => { if (event.target.closest('[data-dong]')) dialog.close(); });
  dialog.addEventListener('cancel', event => {
    if (!dirty()) return;
    event.preventDefault();   // Esc lỡ tay không làm mất chữ vừa gõ
    say('Lời dặn vừa gõ chưa lưu. Bấm Lưu, hoặc bấm Thôi để bỏ.', 'loi');
  });
  dialog.addEventListener('close', () => { loads += 1; opener.focus(); });
  els.form.addEventListener('submit', async event => {
    event.preventDefault();
    if (els.save.disabled) return;
    busy = true;
    sync();
    say('Đang lưu…');
    try {
      const body = await net.postJson(PATH, { chu: els.box.value }, { what: 'lời dặn của bot' });
      draw(body);
      say(body.chu ? 'Đã lưu. Bot dùng lời dặn này từ câu hỏi sau.' : 'Đã bỏ lời dặn. Bot trả lời như mặc định từ câu hỏi sau.', 'xong');
    } catch (error) {
      say(net.messageOf(error, 'Chưa lưu được lời dặn. Bạn bấm Lưu lại.'), 'loi');
    } finally {
      busy = false;
      sync();
    }
  });
})();
