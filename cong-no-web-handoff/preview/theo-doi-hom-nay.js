(() => {
'use strict';
// THEO-DOI-02 (specs/theo-doi-02.md): tab Hôm nay của màn Theo dõi việc. Không gọi API riêng: lấy bảng việc từ theo-doi-viec-ui.js
// (sự kiện td:data) và PR đã merge kèm số đo từ nhat-ky-cong-viec-ui.js (nk:data). Việc lên web trong ngày = thẻ Đã lên web có ngày
// xong là ngày đó + PR merge ngày đó chưa thẻ nào giữ (trước khi bảng tự thêm thẻ). Mức phức tạp: máy chủ đo từng PR
// (v7_muc_phuc_tap.py), việc nhiều PR thì cộng dòng code rồi xếp theo cùng ngưỡng. Khu (nhóm theo màn trên menu) và loại việc
// lấy theo PR nhiều dòng code nhất; thẻ thì máy chủ đã tính khu như vậy. Các khối vẽ ở theo-doi-hom-nay-*.js (window.TDN).
const { el, icon, nf, vnDay, vnTime, stampMs, dm, addDay, weekday, hm, laneName, LEVELS, TYPES } = window.TDN;
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const FIRST_DAY = '2026-10-20', RAIL_MAX = 6;
const $ = id => document.getElementById(id);
let BOARD = null, JOURNAL = null, DAY = vnDay(Date.now());

const limits = () => (Array.isArray(JOURNAL?.levels) && JOURNAL.levels.length === 3 ? JOURNAL.levels : [50, 300, 1000]);
const level = (code, db) => Math.min(4, 1 + limits().filter(t => code >= t).length + (db ? 1 : 0));

// Số PR → {n, title, lane, at "YYYY-MM-DD HH:MM", s: số đo}
function prIndex() {
  const index = new Map();
  for (const [day, value] of Object.entries(JOURNAL?.days || {})) {
    for (const c of value?.changes || []) {
      if (!Array.isArray(c) || typeof c[0] !== 'string' || typeof c[6] !== 'string') continue;
      index.set(Number(c[0].slice(1)), { n: Number(c[0].slice(1)), title: c[1], lane: c[2], at: `${day} ${c[6]}`, s: c[7] || {} });
    }
  }
  return index;
}

// Một việc: thẻ (bấm được) hoặc PR chưa có thẻ. Dòng thêm/bỏ chỉ có khi mọi PR đã đo của việc đều tách được hai số. Giờ làm
// (`ms`) là từ lúc bắt đầu tới lúc lên web, cộng cả qua đêm (người dùng chọn "Cộng giờ từng việc", 4/12/2026).
function itemOf(card, prs) {
  const measured = prs.filter(p => Number.isInteger(p.s.c)), total = key => measured.reduce((a, p) => a + (p.s[key] || 0), 0);
  const split = measured.length && measured.every(p => Number.isInteger(p.s.ca) && Number.isInteger(p.s.cr));
  const code = total('c'), db = prs.some(p => p.s.db), top = measured.slice().sort((a, b) => b.s.c - a.s.c)[0];
  const at = card ? card.done_at : prs[0].at;
  const starts = [card?.started ? card.started * 1000 : null, ...prs.map(p => (p.s.o ? stampMs(p.s.o) : null))].filter(Number.isFinite);
  const start = starts.length ? Math.min(...starts) : card ? card.created * 1000 : null;
  const end = at ? stampMs(at) : null, main = top || prs[0];
  return { card, at, title: card ? card.title : prs[0].title, lane: card ? card.lane : main.lane, type: TYPES[main?.s.y] || '',
    lv: measured.length ? level(code, db) : null, pending: !!prs.length && !measured.length, code: measured.length ? code : null,
    add: split ? total('ca') : null, del: split ? total('cr') : null, files: total('cf'), db, why: top?.s.w || '',
    start, end, ms: start != null && end != null && end >= start ? end - start : null };
}

function dayItems() {
  const index = prIndex(), cards = BOARD?.cards || [];
  const held = new Set(cards.flatMap(card => card.prs.map(p => p.n)));
  const items = cards.filter(card => card.col === 'xong' && (card.done_at || '').startsWith(DAY))
    .map(card => itemOf(card, card.prs.map(p => index.get(p.n)).filter(Boolean)));
  for (const pr of index.values()) if (pr.at.startsWith(DAY) && !held.has(pr.n)) items.push(itemOf(null, [pr]));
  return items.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
}

// Mức: bốn vạch đứng (vạch sáng = mức, cùng một màu nhấn), dưới là tên mức
function levelNode(item) {
  const box = el('span', 'tdn-lv'), meter = el('span', 'tdn-meter');
  if (item.lv) box.dataset.lv = item.lv;
  for (let i = 1; i <= 4; i++) meter.append(el('i', i <= (item.lv || 0) ? 'on' : null));
  box.append(meter, el('span', 'tdn-label', item.lv ? LEVELS[item.lv - 1][0] : item.pending ? 'Đang đo' : '—'));
  return box;
}

// Một dòng: mức bên trái · tên (kèm loại việc), câu vì sao, dòng phụ (giờ lên web, lúc bắt đầu, đổi dữ liệu sổ) · bên phải giờ
// làm, dưới là số dòng +/− và số file
function rowNode(item) {
  const row = el(item.card ? 'button' : 'div', 'tdn-row');
  if (item.card) { row.type = 'button'; row.dataset.id = item.card.id; }
  const main = el('span', 'tdn-main'), head = el('span', 'tdn-head');
  head.append(el('span', 'tdn-t', item.title));
  if (item.type) head.append(el('span', 'tdn-type', item.type));
  main.append(head);
  if (item.why) main.append(el('span', 'tdn-why', item.why));
  const facts = el('span', 'tdn-facts');
  facts.append(el('time', null, `Lên web ${(item.at || '').slice(11, 16)}`));
  if (item.ms != null) facts.append(el('span', null, `bắt đầu ${vnDay(item.start) === DAY ? vnTime(item.start) : `${dm(vnDay(item.start))} ${vnTime(item.start)}`}`));
  if (item.db) facts.append(el('span', 'tdn-warn', 'đổi dữ liệu sổ'));
  main.append(facts);
  const size = el('span', 'tdn-size'), code = el('span', 'tdn-code');
  size.append(el('span', 'tdn-hrs', item.ms != null ? hm(item.ms) : '—'));
  if (item.add != null) code.append(el('b', 'tdn-add', `+${nf(item.add)}`), ' ', el('b', 'tdn-del', `−${nf(item.del)}`), ` · ${nf(item.files)} file`);
  else if (item.code != null) code.append(`${nf(item.code)} dòng · ${nf(item.files)} file`);
  if (code.childNodes.length) size.append(code);
  row.append(levelNode(item), main, size);
  const li = el('li');
  li.append(row);
  return li;
}

// Nhóm theo khu: khu nhiều giờ làm nhất lên trước; đầu nhóm ghi số việc và tổng giờ; trong nhóm việc mới nhất trước
function groupNodes(items) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.lane)) groups.set(item.lane, []);
    groups.get(item.lane).push(item);
  }
  const hours = list => list.reduce((a, i) => a + (i.ms || 0), 0);
  return [...groups.entries()].sort(([, a], [, b]) => hours(b) - hours(a) || b.length - a.length).flatMap(([lane, list]) => {
    const head = el('li', 'tdn-group'), sum = hours(list);
    head.dataset.lane = lane || '';
    head.append(el('span', 'tdn-group-t', laneName(lane)), el('span', 'tdn-group-n', `${nf(list.length)} việc${sum ? ` · ${hm(sum)}` : ''}`));
    return [head, ...list.map(rowNode)];
  });
}

function miniList(list, cards, glyph) {
  list.replaceChildren(...cards.slice(0, RAIL_MAX).map(card => {
    const row = el('button', 'tdn-mini-row'), li = el('li');
    row.type = 'button'; row.dataset.id = card.id; row.title = card.title;
    row.append(icon(glyph), el('span', 'tdn-mini-t', card.title), TheoDoiBang.ageNode(card));
    li.append(row);
    return li;
  }));
  if (!cards.length) list.append(el('li', 'tdn-empty', 'Không có việc nào'));
}

function render() {
  if (!BOARD) return;
  const today = vnDay(Date.now()), items = dayItems();
  const cards = BOARD.cards, of = col => cards.filter(c => c.col === col);
  const quyet = of('quyet'), dang = of('dang').sort((a, b) => TDN.startOf(a) - TDN.startOf(b));
  const label = DAY === today ? 'hôm nay' : `ngày ${dm(DAY)}`, ctx = { day: DAY, today, items, dang, journal: JOURNAL };
  const wd = WD[weekday(DAY)];
  $('day-label').textContent = DAY === today ? `Hôm nay, ${wd} ${dm(DAY)}` : DAY === addDay(today, -1) ? `Hôm qua, ${wd} ${dm(DAY)}` : `${wd} ${dm(DAY)}`;
  $('day-next').disabled = DAY >= today;
  $('day-prev').disabled = DAY <= (JOURNAL?.from || FIRST_DAY);
  $('t-bang-n').textContent = nf(cards.filter(c => c.col !== 'xong').length);
  TDN.hero($('kpis'), ctx);
  $('doing-n').textContent = nf(dang.length);
  TDN.live($('doing-list'), ctx);
  $('tl-title').textContent = `Dòng thời gian ${label}`;
  TDN.timeline($('tl'), ctx);
  $('done-title').textContent = `Đã lên web ${label}`;
  $('done-list').replaceChildren(...(items.length ? groupNodes(items)
    : [el('li', 'tdn-empty', DAY === today ? 'Chưa có việc nào lên web hôm nay.' : `Ngày ${dm(DAY)} không có việc nào lên web.`)]));
  $('r-quyet').hidden = !quyet.length;
  $('r-quyet-n').textContent = nf(quyet.length);
  miniList($('r-quyet-list'), quyet, 'question');
  $('tm-title').textContent = `Khối lượng ${label}`;
  TDN.treemap($('tm'), items);
  TDN.contrib($('cg'), ctx);
}

document.addEventListener('td:data', event => { BOARD = event.detail; render(); });
document.addEventListener('nk:data', event => { JOURNAL = event.detail; render(); });
$('day-prev').addEventListener('click', () => { DAY = addDay(DAY, -1); render(); });
$('day-next').addEventListener('click', () => { DAY = addDay(DAY, 1); render(); });
// Bấm một ô của lưới đóng góp: xem ngày đó
$('cg').addEventListener('click', event => {
  const cell = event.target.closest('[data-day]');
  if (cell) { DAY = cell.dataset.day; render(); }
});
// Bấm một việc (danh sách, dòng thời gian, khối lượng, đang làm, cần sếp quyết) mở hộp xem kiểu PR của bảng (theo-doi-viec-xem.js)
$('p-hom-nay').addEventListener('click', event => {
  const row = event.target.closest('[data-id]');
  const card = row && BOARD?.cards.find(c => c.id === row.dataset.id);
  if (card) TheoDoiXem.open(card);
});
})();
