(() => {
'use strict';
// THEO-DOI-02 (bản "khủng", 4/12/2026; kiểu "Tối, một màu nhấn"): khối "Đang làm lúc này" (đồng hồ chạy từng giây) và "Dòng
// thời gian" của tab Hôm nay dạng Gantt gọn (người dùng chọn 4/12/2026 sau khi chê bản chữ cạnh thanh "lộn xộn khó hiểu"):
// mỗi việc một hàng, thanh từ lúc bắt đầu tới lúc lên web trên trục giờ của ngày đang chọn, thời gian làm ở cột phải.
const { el, nf, vnDay, vnTime, stampMs, dm, span, hm, clock, laneTag, startOf } = window.TDN;
const LIVE_MAX = 6, FIRST_HOUR = 8, LAST_HOUR = 18;

function live(list, { dang }) {
  const now = Date.now();
  if (!dang.length) { list.replaceChildren(el('li', 'tdn-empty', 'Không có việc nào đang làm.')); return; }
  list.replaceChildren(...dang.slice(0, LIVE_MAX).map(card => {
    const since = startOf(card), old = (now - since) / 864e5 >= TheoDoiBang.OLD_DAYS;
    const row = el('button', 'tdn-live-row'), main = el('span', 'tdn-live-main'), sub = el('span', 'tdn-live-sub'), tag = laneTag(card.lane);
    row.type = 'button';
    row.dataset.id = card.id;
    if (tag) sub.append(tag, ' · ');
    sub.append(`bắt đầu ${vnDay(since) === vnDay(now) ? `lúc ${vnTime(since)}` : `${dm(vnDay(since))} lúc ${vnTime(since)}`}`);
    main.append(el('span', 'tdn-live-t', card.title), sub);
    // Đồng hồ trắng; quá 7 ngày thì thêm một dòng nhỏ màu cảnh báo bên dưới (màu chỉ ở chữ cảnh báo, không tô cả số)
    const time = el('span', 'tdn-live-time'), timer = el('span', old ? 'tdn-timer old' : 'tdn-timer', clock(now - since));
    timer.dataset.since = String(since);
    timer.setAttribute('aria-label', `đã làm ${span(now - since)}`);
    time.append(timer);
    if (old) time.append(el('span', 'tdn-warn', `quá ${TheoDoiBang.OLD_DAYS} ngày`));
    row.append(el('span', 'tdn-pulse'), main, time);
    const li = el('li');
    li.append(row);
    return li;
  }));
  if (dang.length > LIVE_MAX) {
    const li = el('li', 'tdn-mini-more'), a = el('a', null, `Xem cả ${nf(dang.length)} việc ở Bảng cột →`);
    a.href = '#bang';
    li.append(a);
    list.append(li);
  }
}

// Gantt gọn: cột tên việc · trục giờ (vạch mảnh mỗi mốc giờ) · cột thời gian làm canh phải. Mọi thanh cùng màu, cùng độ dày;
// việc đang làm là thanh màu nhấn có chấm ở vạch bây giờ; việc bắt đầu trước mép trái trục thì thanh mờ dần ở mép trái.
function timeline(box, { day, today, items, dang }) {
  const dayStart = stampMs(`${day} 00:00`), dayEnd = dayStart + 864e5, now = Date.now();
  const bars = items.filter(i => i.end != null).map(i => ({ card: i.card, title: i.title, s: i.start, e: i.end }));
  if (day === today) for (const card of dang) bars.push({ card, title: card.title, active: true, s: startOf(card), e: now });
  bars.sort((a, b) => (a.s ?? a.e) - (b.s ?? b.e));
  if (!bars.length) {
    box.replaceChildren(el('p', 'tdn-empty', day === today ? 'Hôm nay chưa có việc nào bắt đầu hay lên web.' : `Ngày ${dm(day)} không có việc nào.`));
    return;
  }
  // Trục giờ: từ giờ bắt đầu sớm nhất trong ngày (không muộn hơn 8h) tới giờ xong muộn nhất (không sớm hơn 18h). Việc bắt đầu từ
  // ngày trước không kéo trục về 0h: thanh của nó bắt đầu ở mép trái trục.
  const hours = ms => (ms - dayStart) / 36e5;
  const inDay = bars.map(b => (b.s == null ? b.e : b.s)).filter(ms => ms >= dayStart);
  const from = Math.max(0, Math.min(FIRST_HOUR, Math.floor(Math.min(...inDay.map(hours)))));
  const to = Math.min(24, Math.max(LAST_HOUR, Math.ceil(Math.max(...bars.map(b => hours(Math.min(b.e, dayEnd)))))));
  const share = h => ((h - from) / (to - from)) * 100, pct = h => `${share(h)}%`;
  const step = to - from > 12 ? 3 : 2, ticks = [];
  for (let h = Math.ceil(from / step) * step; h <= to; h += step) ticks.push(h);
  const axis = el('div', 'tdn-tl-axis'), scale = el('span', 'tdn-tl-scale');
  for (const h of ticks) {
    const tick = el('span', null, `${h}h`);
    tick.style.left = pct(h);
    scale.append(tick);
  }
  axis.append(el('span'), scale, el('span', 'tdn-tl-dur', 'Thời gian'));
  let cut = false;
  const rows = bars.map(b => {
    const row = el(b.card ? 'button' : 'div', b.active ? 'tdn-tl-row dang' : 'tdn-tl-row');
    if (b.card) { row.type = 'button'; row.dataset.id = b.card.id; }
    const track = el('span', 'tdn-tl-track');
    for (const h of ticks) {
      const line = el('i', 'tdn-tl-tick');
      line.style.left = pct(h);
      track.append(line);
    }
    const end = hours(Math.min(b.e, dayEnd)), early = b.s != null && hours(b.s) < from, start = b.s == null ? end : Math.max(from, hours(b.s));
    cut ||= early;
    const bar = el('span', `tdn-tl-bar${b.active ? ' dang' : ''}${early ? ' cut' : ''}${b.s == null ? ' dot' : ''}`);
    bar.style.left = pct(start);
    if (b.s != null) bar.style.width = `max(4px, ${share(end) - share(start)}%)`;
    track.append(bar);
    if (day === today) {
      const line = el('span', 'tdn-tl-now');
      line.style.left = pct(hours(now));
      track.append(line);
    }
    const dur = b.active ? 'đang làm' : b.s != null ? hm(b.e - b.s) : '—';
    row.title = `${b.title}: ${b.s != null ? `bắt đầu ${dm(vnDay(b.s))} ${vnTime(b.s)}, ` : 'không rõ lúc bắt đầu, '}`
      + `${b.active ? `đang làm (${span(now - b.s)})` : `lên web ${vnTime(b.e)}`}`;
    row.append(el('span', 'tdn-tl-name', b.title), track, el('span', 'tdn-tl-dur', dur));
    return row;
  });
  // Chú thích một dòng: chỉ nêu ký hiệu có trên trục hôm đó
  const note = [day === today && 'Vạch xanh: bây giờ', cut && 'thanh mờ ở mép trái: bắt đầu từ ngày trước',
    bars.some(b => b.s == null) && 'chấm: không rõ lúc bắt đầu'].filter(Boolean);
  box.replaceChildren(axis, ...rows, ...(note.length ? [el('p', 'tdn-tl-note', `${note.join(' · ')}.`.replace(/^./, c => c.toUpperCase()))] : []));
}

Object.assign(window.TDN, { live, timeline });
})();
