(() => {
'use strict';
// THEO-DOI-01 mục 9 (3/12/2026 tối): bấm thẻ mở hộp xem như một PR gọn — tên, một dòng mô tả, ảnh Trước/Sau, nút Bấm thử
// (bản thử chạy trong hộp cát trên hao) và Xem trên web, Chi tiết kỹ thuật đóng sẵn, Lịch sử. "Sửa" ra form của
// theo-doi-viec-ui.js. Chữ kỹ thuật (số PR, link GitHub) chỉ nằm trong khối Chi tiết kỹ thuật.
// Nội dung PR là chữ người viết trên GitHub: vẽ bằng textContent (tiêu đề #, gạch đầu dòng, `mã`), không bao giờ innerHTML.
const REPO = 'https://github.com/ThienThanhLogs/webdebit/pull/';
const PR_STATE = { open: 'đang mở', draft: 'nháp', merged: 'đã merge', unknown: 'chưa rõ' };
const SHOTS = [['truoc', 'Trước'], ['sau', 'Sau']];
const OPEN_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5H3.5v9h9V10M9 3.5h3.5V7M12.5 3.5 7.5 8.5"/></svg>';
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let ctx = null, current = null;

// Một dòng chữ có `mã` thành chữ thường xen <code>.
function inline(line) {
  return line.split('`').map((part, i) => (i % 2 ? el('code', null, part) : document.createTextNode(part)));
}

// Chữ kỹ thuật (Markdown của PR) thành vài khối an toàn: tiêu đề, gạch đầu dòng, đoạn. Thẻ HTML trong chữ hiện nguyên văn.
function techNodes(text) {
  const out = [];
  let list = null;
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd(), head = /^#{1,6}\s+(.*)$/.exec(line), item = /^\s*[-*]\s+(.*)$/.exec(line);
    if (item) {
      if (!list) out.push(list = el('ul'));
      const li = el('li');
      li.append(...inline(item[1]));
      list.append(li);
      continue;
    }
    list = null;
    if (!line.trim()) continue;
    const node = el(head ? 'h4' : 'p');
    node.append(...inline(head ? head[1] : line));
    out.push(node);
  }
  return out;
}

function link(cls, href, text) {
  const a = el('a', cls);
  Object.assign(a, { href, target: '_blank', rel: 'noopener' });
  a.append(text);
  a.insertAdjacentHTML('beforeend', OPEN_ICON);
  return a;
}

function shotsNode(files) {
  const have = SHOTS.filter(([slot]) => files[slot]);
  if (!have.length) return null;
  const box = el('div', 'td-shots');
  box.dataset.count = have.length;
  for (const [slot, label] of have) {
    const fig = el('figure'), a = el('a'), img = el('img');
    Object.assign(a, { href: files[slot], target: '_blank', rel: 'noopener', title: `Mở ảnh ${label.toLowerCase()} cỡ thật` });
    Object.assign(img, { src: files[slot], alt: `Ảnh ${label.toLowerCase()} khi đổi`, loading: 'lazy' });
    a.append(img);
    fig.append(el('figcaption', null, label), a);
    box.append(fig);
  }
  return box;
}

function techBox(card) {
  const box = $('v-tech');
  const prs = card.prs.map(pr => {
    const li = el('li');
    li.append(link('td-pr-link', REPO + pr.n, `PR #${pr.n}`), ` · ${PR_STATE[pr.state] || pr.state}` + (pr.title ? ` · ${pr.title}` : ''));
    return li;
  });
  const nodes = prs.length ? [el('ul', 'td-prs')] : [];
  if (prs.length) nodes[0].append(...prs);
  nodes.push(...(card.tech ? techNodes(card.tech) : [el('p', 'td-muted', 'Chưa có chi tiết kỹ thuật.')]));
  box.replaceChildren(...nodes);
}

function open(card) {
  current = card;
  $('v-title').textContent = card.title;
  const chip = el('span', 'td-chip', ctx.cols[card.col]);
  chip.dataset.col = card.col;
  const meta = [chip];
  const lane = ctx.lanes[card.lane];
  if (lane) {
    const tag = el('span', 'td-lane', lane.name);
    tag.style.setProperty('--lane', lane.color);
    meta.push(tag);
  }
  if (card.col !== 'xong') meta.push(ctx.age(card));
  else if (card.done_at) meta.push(el('span', 'td-age', `Lên web ${card.done_at.slice(8, 10)}/${card.done_at.slice(5, 7)}`));
  $('v-meta').replaceChildren(...meta);
  $('v-summary').textContent = card.summary || '';
  $('v-summary').hidden = !card.summary;
  $('v-note').textContent = card.note || '';
  $('v-note').hidden = !card.note;
  const files = card.files || {}, actions = [];
  if (files['ban-thu']) actions.push(link('nd-btn primary', files['ban-thu'], 'Bấm thử'));
  if (card.col === 'xong' && card.page) actions.push(link('nd-btn', card.page, 'Xem trên web'));
  $('v-actions').replaceChildren(...actions);
  $('v-actions').hidden = !actions.length;
  const shots = shotsNode(files);
  $('v-shots').replaceChildren(...(shots ? [shots] : []));
  $('v-shots').hidden = !shots;
  $('v-tech-box').open = false;
  techBox(card);
  $('v-log-box').open = false;
  $('v-log').replaceChildren(...card.log.slice().reverse().map(([at, who, text]) => el('li', null, `${ctx.when(at)} · ${who}: ${text}`)));
  $('view-dialog').showModal();
}

$('v-edit').addEventListener('click', () => {
  $('view-dialog').close();
  ctx.edit(current);
});
$('view-dialog').addEventListener('click', event => {
  if (event.target === event.currentTarget || event.target.closest('[data-close]')) $('view-dialog').close();
});

// theo-doi-viec-ui.js gọi init với tên cột, mảng, cách vẽ số ngày ở cột, định dạng giờ và hàm mở form sửa.
window.TheoDoiXem = { init(options) { ctx = options; }, open, techNodes };
})();
