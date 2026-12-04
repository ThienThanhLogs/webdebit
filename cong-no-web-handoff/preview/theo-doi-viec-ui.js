(() => {
'use strict';
// THEO-DOI-01 (specs/theo-doi-01.md): màn Theo dõi việc, bảng cột (chọn A, 3/12/2026). Đọc GET /api/v7/admin/viec, ghi POST
// cùng đường (add | edit | move | delete). Thẻ có số PR do máy chủ tự chuyển cột theo PR; màn chỉ vẽ lại. Đọc lại mỗi 60 giây
// khi tab đang mở và khi tab quay lại. PR chưa có việc thì máy chủ tự thêm thẻ (v7_theo_doi_tu_them.py), màn không còn khối
// "PR chưa có thẻ". Mặt thẻ không có chữ kỹ thuật (số PR, GitHub): chỉ tên, mảng, số ngày ở cột; số PR nằm trong hộp sửa.
// Bấm thẻ mở hộp xem kiểu PR (theo-doi-viec-xem.js, mục 9); nút "Sửa" ở đó mở form của file này.
const API = '/api/v7/admin/viec';
const COLS = { quyet: 'Cần sếp quyết', sap: 'Sắp làm', dang: 'Đang làm', dung: 'Tạm dừng', xong: 'Đã lên web' };
// Năm khu theo màn trên menu (THEO-DOI-02 điểm 8, 4/12/2026; máy chủ xếp theo file code PR, web/v7_khu_viec.py), tên và màu
// trùng tab Lịch sử (nhat-ky-cong-viec-ui.js). Mã mảng cũ máy chủ đã đổi sang khu mới trước khi gửi.
const LANES = [['so-khach', 'Sổ khách'], ['bao-cao', 'Tổng quan & báo cáo'], ['doi-xe', 'Đội xe'], ['quan-tri', 'Quản trị'],
  ['he-thong', 'Hệ thống']];
const LANE = Object.fromEntries(LANES.map(([id, name], i) => [id, { name, color: `var(--l${i + 1})` }]));
// Việc nằm Đang làm từ OLD_DAYS ngày trở lên thì số ngày đổi màu cảnh báo (như chấm "số ngày ở cột" của Jira).
const RECENT_DAYS = 14, POLL_MS = 60000, OLD_DAYS = 7;

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
const pad = n => String(n).padStart(2, '0');
// Ngày "YYYY-MM-DD" theo giờ Việt Nam (DATE-01): "hôm nay", "hôm qua", số ngày ở cột không theo múi giờ của máy xem.
const vnDay = ms => CongNoFormat.vnDay(ms);
const dayGap = (from, to) => Math.round((Date.parse(vnDay(to)) - Date.parse(vnDay(from))) / 864e5);
const dm = stamp => `${stamp.slice(8, 10)}/${stamp.slice(5, 7)}`;   // "YYYY-MM-DD HH:MM" → dd/mm
const when = sec => { const d = new Date(sec * 1000); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const recent = card => !card.done_at || (Date.now() - new Date(card.done_at.replace(' ', 'T')).getTime()) / 864e5 <= RECENT_DAYS;
// Biểu tượng GitHub (octicons-github.js nạp trước, THEO-DOI-02)
const NOTE_ICON = window.Octicon('note'), SHOT_ICON = window.Octicon('image');
let DATA = null, editing = null, showOld = false, dragging = null, flashTimer = 0;

// Lúc thẻ vào cột hiện tại: dòng lịch sử "Thêm vào …"/"Chuyển sang …" gần nhất (máy chủ ghi cả lượt tự chuyển theo PR);
// lịch sử chỉ giữ 20 dòng nên không thấy thì lấy lúc tạo thẻ.
function since(card) {
  const entry = card.log.slice().reverse().find(([, , text]) => /^(Thêm vào|Chuyển sang) /.test(text));
  return entry ? entry[0] : card.created;
}

// Số ngày lịch (giờ Việt Nam) từ lúc vào cột tới hôm nay: vào chiều qua là "1 ngày", không phải "hôm nay".
const ageDays = card => Math.max(0, dayGap(since(card) * 1000, Date.now()));
function ageNode(card) {
  const at = since(card), days = ageDays(card);
  const node = el('span', card.col === 'dang' && days >= OLD_DAYS ? 'td-age old' : 'td-age', days ? `${days} ngày` : 'hôm nay');
  node.title = `Ở cột này từ ${when(at)}`;
  return node;
}

function cardNode(card) {
  const node = button(card.col === 'xong' ? 'td-card td-done' : 'td-card');
  node.draggable = true;
  node.dataset.id = card.id;
  node.title = card.title;   // tên dài bị cắt ở dòng thứ hai: rê chuột thấy đủ
  node.append(el('span', 'td-card-title', card.title));
  const meta = el('span', 'td-meta');
  const lane = LANE[card.lane];
  if (lane) {
    const tag = el('span', 'td-lane', lane.name);   // nhãn màu của mảng: nền nhạt, chữ đậm cùng màu
    tag.style.setProperty('--lane', lane.color);
    meta.append(tag);
  }
  if (card.col !== 'xong') meta.append(ageNode(card));
  const mark = (icon, label) => {
    const node = el('span', 'td-note-mark');
    node.innerHTML = icon;
    node.title = label;
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', label);
    meta.append(node);
  };
  if (card.note) mark(NOTE_ICON, 'Có ghi chú');
  if (Object.keys(card.files || {}).length) mark(SHOT_ICON, 'Có ảnh trước/sau hoặc bản bấm thử');
  if (meta.childNodes.length) node.append(meta);
  return node;
}

// Đã lên web xếp theo ngày xong, có dòng nhóm "Hôm nay", "Hôm qua", rồi dd/mm.
function dayLabel(stamp) {
  if (!stamp) return 'Chưa rõ ngày';
  const day = stamp.slice(0, 10);
  if (day === vnDay(Date.now())) return 'Hôm nay';
  if (day === vnDay(Date.now() - 864e5)) return 'Hôm qua';
  return dm(stamp);
}

function doneNodes(cards) {
  const nodes = [];
  let last = null;
  for (const card of cards) {
    const label = dayLabel(card.done_at);
    if (label !== last) nodes.push(el('h3', 'td-day', label));
    last = label;
    nodes.push(cardNode(card));
  }
  return nodes;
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
    const nodes = col === 'xong' ? doneNodes(shown) : shown.map(cardNode);
    if (!list.length) nodes.push(el('p', 'td-empty', col === 'xong' ? `Chưa có việc lên web trong ${RECENT_DAYS} ngày` : 'Chưa có việc'));
    if (col === 'xong' && (showOld || shown.length < list.length)) {
      const more = button('td-more', showOld ? 'Chỉ hiện 14 ngày gần nhất' : `Xem ${list.length - shown.length} việc cũ hơn`);
      more.dataset.act = 'old';
      nodes.push(more);
    }
    section.querySelector('.td-count').textContent = list.length;
    section.querySelector('.td-list').replaceChildren(...nodes);
  }
  // checked_at "dd/mm/yyyy HH:MM" giờ Việt Nam: hôm nay thì chỉ giờ.
  const at = DATA.checked_at || '', today = vnDay(Date.now());
  const sameDay = at.slice(0, 10) === `${today.slice(8, 10)}/${today.slice(5, 7)}/${today.slice(0, 4)}`;
  const checked = $('checked');
  checked.textContent = DATA.error || (at ? `Cập nhật ${sameDay ? at.slice(11) : at.slice(0, 5) + ' ' + at.slice(11)}` : 'Chưa cập nhật tiến độ');
  checked.className = DATA.error ? 'sheet-error' : '';
  document.dispatchEvent(new CustomEvent('td:data', { detail: DATA }));   // tab Hôm nay (theo-doi-hom-nay.js) vẽ lại theo bảng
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
$('f-lane').append(new Option('Để máy tự xếp', ''), ...LANES.map(([id, name]) => new Option(name, id)));

function openDialog(card) {
  editing = card ? card.id : null;
  $('card-title').textContent = card ? 'Sửa việc' : 'Việc mới';
  $('f-title').value = card ? card.title : '';
  $('f-summary').value = card ? card.summary || '' : '';
  $('card-form').elements.namedItem('col').value = card ? card.col : 'sap';
  $('f-lane').value = card ? card.lane : '';
  $('f-prs').value = (card ? card.prs.map(pr => pr.n) : []).join(', ');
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
  const body = { title, summary: $('f-summary').value, note: $('f-note').value, lane: $('f-lane').value, prs: parts.map(Number), col: $('card-form').elements.namedItem('col').value };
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
  if (card) TheoDoiXem.open(DATA.cards.find(c => c.id === card.dataset.id));
  else if (event.target.closest('[data-act="old"]')) { showOld = !showOld; render(); }
});
$('add-open').addEventListener('click', () => openDialog(null));
TheoDoiXem.init({ cols: COLS, lanes: LANE, age: ageNode, when, edit: openDialog });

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

// Tab Hôm nay (THEO-DOI-02) dùng chung cách tính số ngày ở cột, tên cột, mảng.
window.TheoDoiBang = { ageDays, ageNode, since, OLD_DAYS, COLS, LANE };

load();
setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
})();
