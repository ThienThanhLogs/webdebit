(() => {
'use strict';
// THEO-DOI-02 (bản "khủng", 4/12/2026; kiểu "Tối, một màu nhấn"): dải số lớn đầu tab Hôm nay (việc lên web, dòng code thêm/bỏ,
// giờ làm chia theo khu, chuỗi ngày), mỗi số kèm một hình nhỏ cùng màu nhấn (cột 7 ngày, dải chia khu, chấm 14 ngày), và lưới
// đóng góp 22 tuần (vừa cột phải) kiểu trang hồ sơ GitHub. Số đếm theo Nhật ký (PR đã merge, đã bỏ PR rác), không gọi API riêng.
const { LEVELS, el, nf, dm, addDay, weekday, hm, laneName } = window.TDN;
const WEEKS = 22, ROW_LABELS = ['T2', '', 'T4', '', 'T6', '', ''], SPARK_DAYS = 7, STREAK_DOTS = 14, SPLIT_NAMES = 3;
const sum = (list, key) => list.reduce((a, i) => a + (i[key] || 0), 0);
const changesOf = (journal, day) => journal?.days?.[day]?.changes || [];
const changesOn = (journal, day) => changesOf(journal, day).length;
const codeOn = (journal, day) => changesOf(journal, day).reduce((a, c) => a + (Number.isInteger(c?.[7]?.c) ? c[7].c : 0), 0);

// Chuỗi ngày liền có việc lên web, tính tới ngày đang chọn. Hôm nay chưa có việc thì chuỗi vẫn giữ tới hôm qua.
function streaks(journal, day, today) {
  const has = d => changesOn(journal, d) > 0;
  const pending = day === today && !has(day);
  let run = 0;
  for (let d = pending ? addDay(day, -1) : day; has(d); d = addDay(d, -1)) run += 1;
  let best = 0, cur = 0, prev = null;
  for (const d of Object.keys(journal?.days || {}).filter(has).sort()) {
    cur = prev && addDay(prev, 1) === d ? cur + 1 : 1;
    best = Math.max(best, cur);
    prev = d;
  }
  return { run, best, pending };
}

function cell(title, ...nodes) {
  const box = el('div', 'tdn-kpi');
  box.append(el('h3', null, title), ...nodes);
  return box;
}
const big = (text, unit) => { const b = el('div', 'tdn-num', text); if (unit) b.append(el('small', null, unit)); return b; };
// Hình nhỏ dưới số chỉ để nhìn xu hướng (số đã in ở trên); rê chuột vào từng cột, từng vạch thấy số
const figure = cls => { const box = el('span', cls); box.setAttribute('aria-hidden', 'true'); return box; };

// Cột 7 ngày tới ngày đang chọn, cao theo ngày nhiều nhất; cột ngày đang chọn là màu nhấn
function spark(day, value, label) {
  const box = figure('tdn-spark'), days = Array.from({ length: SPARK_DAYS }, (_, i) => addDay(day, i - SPARK_DAYS + 1));
  const values = days.map(value), max = Math.max(1, ...values);
  days.forEach((d, i) => {
    const bar = el('i', d === day ? 'on' : null);
    bar.style.height = `${Math.max(8, (values[i] / max) * 100)}%`;
    bar.title = `${dm(d)}: ${label(values[i])}`;
    box.append(bar);
  });
  return box;
}

// Giờ làm theo khu, nhiều trước ít sau: [khu, ms, số việc]
function byLane(items) {
  const lanes = new Map();
  for (const item of items.filter(i => i.ms)) {
    const [ms, n] = lanes.get(item.lane) || [0, 0];
    lanes.set(item.lane, [ms + item.ms, n + 1]);
  }
  return [...lanes.entries()].map(([lane, [ms, n]]) => [lane, ms, n]).sort((a, b) => b[1] - a[1]);
}

// Dải chia giờ làm theo khu: mỗi khu một đoạn dài theo số giờ, đậm nhất là khu nhiều giờ nhất, cùng thứ tự với chữ bên dưới
function laneSplit(lanes) {
  const box = figure('tdn-split'), total = lanes.reduce((a, l) => a + l[1], 0);
  lanes.forEach(([lane, ms, n], i) => {
    const part = el('i', `lv${Math.max(1, 4 - i)}`);
    part.style.flexGrow = String(ms / total);
    part.title = `${laneName(lane)}: ${hm(ms)}, ${nf(n)} việc`;
    box.append(part);
  });
  return box;
}

// 14 chấm tới ngày đang chọn: chấm sáng là ngày có việc lên web
function streakDots(journal, day) {
  const box = figure('tdn-streak');
  for (let i = STREAK_DOTS - 1; i >= 0; i--) {
    const d = addDay(day, -i), dot = el('i', changesOn(journal, d) ? 'on' : null);
    dot.title = `${dm(d)}: ${changesOn(journal, d) ? 'có việc lên web' : 'không có việc'}`;
    box.append(dot);
  }
  return box;
}

function hero(box, { day, today, items, journal }) {
  const measured = items.filter(i => i.lv), split = measured.filter(i => i.add != null);
  const mix = [4, 3, 2, 1].map(lv => [lv, items.filter(i => i.lv === lv).length]).filter(([, n]) => n)
    .map(([lv, n]) => `${nf(n)} ${LEVELS[lv - 1][0].toLowerCase()}`);
  if (items.length > measured.length) mix.push(`${nf(items.length - measured.length)} đang đo`);
  const done = cell(day === today ? 'Lên web hôm nay' : `Lên web ngày ${dm(day)}`, big(nf(items.length), 'việc'),
    spark(day, d => changesOn(journal, d), n => `${nf(n)} thay đổi`), el('p', null, items.length ? mix.join(' · ') : 'Chưa có việc nào'));

  const code = el('div', 'tdn-num tdn-diff'), files = sum(measured, 'files'), db = measured.filter(i => i.db).length;
  if (split.length) code.append(el('span', 'tdn-add', `+${nf(sum(split, 'add'))}`), el('span', 'tdn-del', `−${nf(sum(split, 'del'))}`));
  else code.textContent = measured.length ? nf(sum(measured, 'code')) : '—';
  const notes = el('p', null, measured.length ? `${nf(sum(measured, 'code'))} dòng · ${nf(files)} file` : 'Chưa đo được việc nào');
  if (measured.length > split.length && split.length) notes.append(` · ${nf(measured.length - split.length)} việc chưa tách thêm/bỏ`);
  if (db) notes.append(' · ', el('b', 'tdn-warn', `${nf(db)} đổi dữ liệu sổ`));
  const lines = cell('Dòng code', code, spark(day, d => codeOn(journal, d), n => `${nf(n)} dòng code`), notes);

  // Giờ làm: cộng giờ từng việc lên web trong ngày (từ lúc bắt đầu tới lúc lên web), chia theo khu
  const lanes = byLane(items), worked = lanes.reduce((a, l) => a + l[1], 0);
  const whole = Math.floor(Math.round(worked / 6e4) / 60), rest = Math.round(worked / 6e4) % 60;
  const hours = cell('Giờ làm', worked ? (whole ? big(nf(whole), rest ? `giờ ${rest} phút` : 'giờ') : big(String(rest), 'phút')) : big('—'),
    laneSplit(lanes), el('p', null, lanes.length ? lanes.slice(0, SPLIT_NAMES).map(([lane, ms]) => `${laneName(lane)} ${hm(ms)}`).join(' · ')
      + (lanes.length > SPLIT_NAMES ? ` · ${nf(lanes.length - SPLIT_NAMES)} khu khác` : '') : 'Chưa có việc lên web'));

  const { run, best, pending } = streaks(journal, day, today);
  const streak = cell('Chuỗi ngày', big(nf(run), 'ngày liền'), streakDots(journal, day),
    el('p', null, `${pending && run ? 'hôm nay chưa có việc lên web · ' : ''}${run > 1 && run === best ? 'đang là kỷ lục' : `kỷ lục ${nf(best)} ngày`}`));
  streak.classList.toggle('tdn-hot', run >= 7);
  box.replaceChildren(done, lines, hours, streak);
}

// Lưới đóng góp: cột là tuần (thứ Hai đến Chủ nhật), ô đậm theo số thay đổi trong ngày; bấm ô để xem ngày đó.
function contrib(box, { day, today, journal }) {
  const dow = d => (weekday(d) + 6) % 7, first = addDay(addDay(today, -dow(today)), -7 * (WEEKS - 1));
  const days = Array.from({ length: WEEKS * 7 }, (_, i) => addDay(first, i)).filter(d => d <= today);
  const max = Math.max(1, ...days.map(d => changesOn(journal, d)));
  // Một lưới: cột đầu là tên thứ, sau đó mỗi tuần một cột (ô tự co theo bề rộng khối); dải tên tháng cùng khuôn cột
  const months = el('div', 'tdn-months'), grid = el('div', 'tdn-cg');
  ROW_LABELS.forEach(label => grid.append(el('span', null, label)));
  // Tên tháng ở tuần có ngày mùng 1 (như GitHub); cột đầu lưới ghi tháng của nó khi tên tháng sau còn cách từ ba tuần
  const labels = [];
  for (let w = 0; w < WEEKS; w++) {
    const firstOfMonth = Array.from({ length: 7 }, (_, i) => addDay(first, w * 7 + i)).find(d => d.endsWith('-01'));
    if (firstOfMonth) labels.push([w, firstOfMonth.slice(5, 7)]);
  }
  if (!labels.length || labels[0][0] >= 3) labels.unshift([0, first.slice(5, 7)]);
  for (const [w, month] of labels) {
    const label = el('span', null, `T${Number(month)}`);
    label.style.gridColumn = `${w + 2} / span ${Math.min(3, WEEKS - w)}`;
    months.append(label);
  }
  let total = 0;
  for (const d of days) {
    const n = changesOn(journal, d), q = n ? Math.min(4, Math.ceil((4 * n) / max)) : 0, node = el('i', `q${q}${d === day ? ' on' : ''}`);
    total += n;
    node.dataset.day = d;
    node.title = `${dm(d)}: ${n ? `${nf(n)} thay đổi` : 'không có thay đổi'}`;
    grid.append(node);
  }
  const legend = el('div', 'tdn-cg-legend');
  legend.append(el('span', null, `${nf(total)} thay đổi trong ${WEEKS} tuần`), el('span', 'tdn-cg-scale'));
  legend.lastChild.append('Ít', ...[0, 1, 2, 3, 4].map(q => el('i', `q${q}`)), 'Nhiều');
  box.replaceChildren(months, grid, legend);
}

Object.assign(window.TDN, { hero, contrib });
})();
