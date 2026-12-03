(() => {
'use strict';
// THEO-DOI-01 (specs/theo-doi-01.md): màn Theo dõi việc, bảng cột (chọn A, 3/12/2026). Đọc GET /api/v7/admin/viec, ghi POST
// cùng đường (add | edit | move | delete). Thẻ có số PR do máy chủ tự chuyển cột theo PR; màn chỉ vẽ lại. Đọc lại mỗi 60 giây
// khi tab đang mở và khi tab quay lại. PR đang mở chưa có thẻ hiện cuối cột Đang làm (nháp: Tạm dừng) với nút Tạo thẻ.
const API = '/api/v7/admin/viec';
const COLS = { quyet: 'Cần sếp quyết', sap: 'Sắp làm', dang: 'Đang làm', dung: 'Tạm dừng', xong: 'Đã lên web' };
// Sáu mảng và màu trùng Nhật ký (nhat-ky-cong-viec-ui.js) để hai màn khớp nhau.
const LANES = [['so-khach', 'Sổ khách'], ['quan-ly', 'Màn quản lý'], ['may', 'Máy tự làm'], ['gia', 'Giá & debit note'],
  ['an-toan', 'An toàn & nền tảng'], ['doi-xe', 'Đội xe']];
const LANE = Object.fromEntries(LANES.map(([id, name], i) => [id, { name, color: `var(--l${i + 1})` }]));
const PR_TEXT = { open: 'đang mở', draft: 'nháp', merged: 'đã merge', unknown: 'chưa thấy' };
const RECENT_DAYS = 14, POLL_MS = 60000;

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
const pad = n => String(n).padStart(2, '0');
const dm = stamp => `${stamp.slice(8, 10)}/${stamp.slice(5, 7)}`;   // "YYYY-MM-DD HH:MM" → dd/mm
const when = sec => { const d = new Date(sec * 1000); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const recent = card => !card.done_at || (Date.now() - new Date(card.done_at.replace(' ', 'T')).getTime()) / 864e5 <= RECENT_DAYS;
let DATA = null, editing = null, showOld = false, dragging = null, flashTimer = 0;

function cardNode(card) {
  const node = button('td-card');
  node.draggable = true;
  node.dataset.id = card.id;
  node.append(el('span', 'td-card-title', card.title));
  const meta = el('span', 'td-meta');
  const lane = LANE[card.lane];
  if (lane) {
    const tag = el('span', 'td-lane'), dot = el('span', 'td-dot');
    dot.style.background = lane.color;
    tag.append(dot, lane.name);
    meta.append(tag);
  }
  for (const pr of card.prs) meta.append(el('span', `td-pr ${pr.state}`, `#${pr.n} ${PR_TEXT[pr.state] || ''}`));
  if (card.col === 'xong' && card.done_at) meta.append(el('span', null, `xong ${dm(card.done_at)}`));
  if (card.note) meta.append(el('span', 'td-note', 'có ghi chú'));
  if (meta.childNodes.length) node.append(meta);
  return node;
}

function githubBlock(col) {
  const prs = DATA.open_prs.filter(pr => (col === 'dang' && !pr.draft) || (col === 'dung' && pr.draft));
  if (!prs.length) return null;
  const box = el('div', 'td-gh');
  box.append(el('h3', null, 'Trên GitHub, chưa có thẻ'));
  for (const pr of prs) {
    const row = el('div', 'td-gh-row'), make = button('nd-btn', 'Tạo thẻ');
    const text = el('span', null, `#${pr.n} ${pr.t}`);
    text.title = pr.t;
    make.dataset.pr = pr.n;
    row.append(text, make);
    box.append(row);
  }
  return box;
}

function render() {
  const of = col => DATA.cards.filter(card => card.col === col).sort((a, b) => b.created - a.created);
  const quyet = of('quyet'), band = $('quyet');
  band.hidden = !quyet.length;
  band.classList.remove('td-floating');
  $('quyet-count').textContent = quyet.length || '';
  $('quyet-list').replaceChildren(...quyet.map(cardNode));
  for (const section of document.querySelectorAll('.td-col')) {
    const col = section.dataset.col, list = of(col);
    if (col === 'xong') list.sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''));
    const shown = col === 'xong' && !showOld ? list.filter(recent) : list;
    const nodes = shown.map(cardNode);
    if (!list.length) nodes.push(el('p', 'td-empty', col === 'xong' ? `Chưa có việc lên web trong ${RECENT_DAYS} ngày` : 'Chưa có việc'));
    if (col === 'xong' && (showOld || shown.length < list.length)) {
      const more = button('td-more', showOld ? 'Chỉ hiện 14 ngày gần nhất' : `Xem ${list.length - shown.length} việc cũ hơn`);
      more.dataset.act = 'old';
      nodes.push(more);
    }
    section.querySelector('.td-count').textContent = list.length;
    section.querySelector('.td-list').replaceChildren(...nodes);
    section.querySelector('.td-gh')?.remove();
    const gh = githubBlock(col);
    if (gh) section.querySelector('.td-list').after(gh);
  }
  const checked = $('checked');
  checked.textContent = DATA.error || (DATA.checked_at ? `GitHub lúc ${DATA.checked_at}` : 'Chưa hỏi GitHub');
  checked.className = DATA.error ? 'sheet-error' : '';
}

async function load() {
  if (dragging) return;
  try {
    DATA = await CongNoNet.fetchJson(API, { what: 'bảng việc' });
    $('error').hidden = true;
    render();
    document.body.dataset.loaded = '1';
  } catch (error) {
    $('error').textContent = CongNoNet.messageOf(error, 'Chưa đọc được bảng việc. Tải lại trang.');
    $('error').hidden = false;
  }
}

async function send(body) {
  DATA = await CongNoNet.postJson(API, body, { what: 'việc' });
  render();
}

function flash(text) {
  const node = $('flash');
  node.textContent = text;
  node.hidden = false;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { node.hidden = true; }, 2500);
}

// ---------- hộp sửa việc ----------
$('f-col').append(...Object.entries(COLS).map(([id, name]) => {
  const label = el('label'), input = el('input');
  Object.assign(input, { type: 'radio', name: 'col', value: id });
  label.append(input, name);
  return label;
}));
$('f-lane').append(new Option('Chưa chọn', ''), ...LANES.map(([id, name]) => new Option(name, id)));

function openDialog(card, preset = {}) {
  editing = card ? card.id : null;
  $('card-title').textContent = card ? 'Sửa việc' : 'Việc mới';
  $('f-title').value = card ? card.title : preset.title || '';
  $('card-form').elements.namedItem('col').value = card ? card.col : preset.col || 'sap';
  $('f-lane').value = card ? card.lane : '';
  $('f-prs').value = (card ? card.prs.map(pr => pr.n) : preset.prs || []).join(', ');
  $('f-note').value = card ? card.note : '';
  $('f-error').hidden = true;
  $('f-delete').hidden = !card;
  disarm();
  $('f-log-box').hidden = !card;
  $('f-log').replaceChildren(...(card ? card.log.slice().reverse() : []).map(([at, who, text]) => el('li', null, `${when(at)} · ${who}: ${text}`)));
  $('card-dialog').showModal();
  if (!card) $('f-title').focus();
}

function fieldError(text) {
  $('f-error').textContent = text;
  $('f-error').hidden = false;
}

function disarm() {
  const del = $('f-delete');
  delete del.dataset.armed;
  del.textContent = 'Xóa việc';
}

$('card-form').addEventListener('submit', async event => {
  event.preventDefault();
  const title = $('f-title').value.trim();
  if (!title) { fieldError('Cần có tên việc.'); $('f-title').focus(); return; }
  const parts = $('f-prs').value.split(/[\s,;#]+/).filter(Boolean);
  if (!parts.every(part => /^\d{1,6}$/.test(part))) { fieldError('Số PR chỉ gồm chữ số, cách nhau bằng dấu phẩy.'); $('f-prs').focus(); return; }
  const body = { title, note: $('f-note').value, lane: $('f-lane').value, prs: parts.map(Number), col: $('card-form').elements.namedItem('col').value };
  $('f-save').disabled = true;
  try {
    await send(editing ? { op: 'edit', id: editing, ...body } : { op: 'add', ...body });
    $('card-dialog').close();
    flash(editing ? 'Đã lưu.' : 'Đã thêm việc.');
  } catch (error) {
    fieldError(CongNoNet.messageOf(error, 'Chưa lưu được. Thử lại.'));
  } finally {
    $('f-save').disabled = false;
  }
});

$('f-delete').addEventListener('click', async event => {
  const del = event.currentTarget;
  if (!del.dataset.armed) {
    del.dataset.armed = '1';
    del.textContent = 'Bấm lần nữa để xóa';
    setTimeout(disarm, 4000);
    return;
  }
  try {
    await send({ op: 'delete', id: editing });
    $('card-dialog').close();
    flash('Đã xóa việc.');
  } catch (error) {
    fieldError(CongNoNet.messageOf(error, 'Chưa xóa được. Thử lại.'));
  }
});

$('card-dialog').addEventListener('click', event => {
  if (event.target === event.currentTarget || event.target.closest('[data-close]')) $('card-dialog').close();
});

// ---------- bấm trên bảng ----------
document.querySelector('main').addEventListener('click', event => {
  const card = event.target.closest('.td-card');
  const make = event.target.closest('[data-pr]');
  if (card) openDialog(DATA.cards.find(c => c.id === card.dataset.id));
  else if (make) {
    const pr = DATA.open_prs.find(p => String(p.n) === make.dataset.pr);
    openDialog(null, { title: pr.t, prs: [pr.n], col: pr.draft ? 'dung' : 'dang' });
  } else if (event.target.closest('[data-act="old"]')) { showOld = !showOld; render(); }
});
$('add-open').addEventListener('click', () => openDialog(null));

// ---------- kéo thả: thả vào cột hoặc dải Cần sếp quyết ----------
const zones = () => document.querySelectorAll('[data-col]');
document.addEventListener('dragstart', event => {
  const card = event.target.closest?.('.td-card');
  if (!card) return;
  dragging = card.dataset.id;
  event.dataTransfer.setData('text/plain', dragging);
  event.dataTransfer.effectAllowed = 'move';
  card.classList.add('td-drag');
  // Dải Cần sếp quyết đang trống thì hiện nổi phía trên để thả vào, không đẩy các cột xuống giữa lúc kéo. Đợi một nhịp:
  // đổi DOM ngay trong dragstart có thể làm trình duyệt bỏ lượt kéo.
  if (!DATA.cards.some(c => c.col === 'quyet')) setTimeout(() => { if (dragging) { $('quyet').classList.add('td-floating'); $('quyet').hidden = false; } });
});
document.addEventListener('dragover', event => {
  const zone = event.target.closest?.('[data-col]');
  if (!zone || !dragging) return;
  event.preventDefault();
  zones().forEach(z => z.classList.toggle('td-over', z === zone));
});
document.addEventListener('drop', async event => {
  const zone = event.target.closest?.('[data-col]');
  if (!zone || !dragging) return;
  event.preventDefault();
  const card = DATA.cards.find(c => c.id === dragging), col = zone.dataset.col;
  dragging = null;
  zones().forEach(z => z.classList.remove('td-over'));
  if (!card || card.col === col) { render(); return; }
  card.col = col;   // vẽ ngay, máy chủ trả bảng mới thì vẽ lại theo bảng đó
  render();
  try {
    await send({ op: 'move', id: card.id, col });
    flash(`Đã chuyển sang ${COLS[col]}.`);
  } catch (error) {
    $('error').textContent = CongNoNet.messageOf(error, 'Chưa chuyển được việc. Tải lại trang.');
    $('error').hidden = false;
    load();
  }
});
document.addEventListener('dragend', () => {
  if (!dragging) return;
  dragging = null;
  zones().forEach(z => z.classList.remove('td-over'));
  render();
});

load();
setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
})();
