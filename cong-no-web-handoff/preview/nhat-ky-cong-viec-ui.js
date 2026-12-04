(() => {
'use strict';
// NHAT-KY-01 (specs/nhat-ky-01.md): Nhật ký công việc dạng bản tin theo ngày (chọn A, 20/11/2026). Chỉ đọc GET /api/v7/nhat-ky.
// Từ 4/12/2026 (THEO-DOI-02) là tab Lịch sử của màn Theo dõi việc: bỏ khối Đang làm tiếp, thay đổi kỹ thuật có mức phức tạp.
// Thứ tự đọc: tuần này mấy thay đổi và mảng nào đang chạy (lưới ô ngày từng mảng) → dòng thời gian từng ngày → giờ làm.
// Ít chữ (20/11 chiều): ô không in số, câu lời thường chỉ hiện khi bấm dòng mảng. Bộ lọc chung: mảng, tuần, ngày, giờ. Mỗi khối không tự lọc theo chiều của chính nó để vẫn thấy và đổi được lựa chọn.
// Không đếm là việc: PR chỉ ghi nhật ký/trạng thái triển khai và PR bot nâng thư viện (máy chủ đã lọc, lọc lại cho chắc)
// PR làm chính trang Nhật ký ("Nhật ký công việc: …", "Nhật ký, Theo dõi việc: …") là việc thật, giữ khớp v7_nhat_ky.NOISE
const NOISE = /^(Nhật ký(?! công việc|,)|docs\(deploys?\)|docs: .*(triển khai|hao)|Record .*deployment)|[Bb]ump |chore\(deps/;
function clean(d) {
  const days = {};
  for (const k in d.days) { const ch = d.days[k].changes.filter(c => !NOISE.test(c[1])); if (ch.length) days[k] = { ...d.days[k], changes: ch }; }
  return { ...d, days };
}
let DATA = null;
// Năm khu theo màn trên menu (THEO-DOI-02 điểm 8), cùng tên và màu với bảng Theo dõi việc (theo-doi-viec-ui.js). `areas` là mã
// cũ của câu tóm tắt ngày lưu trước 4/12/2026 (máy chủ đã đổi, giữ để bản xem cũ không lệch); mã lạ vào Hệ thống.
const LANES = [
  { id: "so-khach", name: "Sổ khách", areas: ["gia", "debit"] },
  { id: "bao-cao", name: "Tổng quan & báo cáo", areas: ["quan-ly", "tong-quan", "dien-thoai"] },
  { id: "doi-xe", name: "Đội xe", areas: [] },
  { id: "quan-tri", name: "Quản trị", areas: [] },
  { id: "he-thong", name: "Hệ thống", areas: ["may", "an-toan", "nen", "zalo"] }
];
LANES.forEach((l, i) => l.color = `var(--l${i + 1})`);
const LANE = Object.fromEntries(LANES.map(l => [l.id, l]));
const laneOfArea = a => LANE[a] || LANES.find(l => l.areas.includes(a)) || LANE["he-thong"];
const WD = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const WD_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const MAX_WEEKS = 6, PAGE = 7;
const LEVEL_NAMES = ["Nhỏ", "Vừa", "Lớn", "Rất lớn"];

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, text) => { const b = el("button", cls, text); b.type = "button"; return b; };
const svgEl = (tag, attrs) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const tip = (node, text) => { node.setAttribute("data-tip", text); return node; };
const dot = color => { const d = el("span", "dot"); d.style.background = color; return d; };
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dm = d => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
const nf = n => n.toLocaleString("vi-VN");
const mins = c => { const [h, m] = c[6].split(":").map(Number); return h * 60 + m; };
const hourOf = c => Math.floor(mins(c) / 60);
const wk = k => { const d = parse(k); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return key(d); };
const addDays = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return key(d); };
// Giờ làm của một thay đổi: từ lúc mở PR (số đo `o`, giờ VN) tới lúc lên web; thiếu mốc thì 0
const atMs = s => Date.parse(`${s.replace(" ", "T")}:00+07:00`);
const workMs = (k, c) => { const o = c[7] && c[7].o, ms = o ? atMs(`${k} ${c[6]}`) - atMs(o) : 0; return ms > 0 ? ms : 0; };
// "19 giờ 40", "2 giờ", "45 phút" (cùng cách viết với tab Hôm nay)
const hm = ms => { const m = Math.max(1, Math.round(ms / 6e4)), h = Math.floor(m / 60); return h ? (m % 60 ? `${nf(h)} giờ ${m % 60}` : `${nf(h)} giờ`) : `${m} phút`; };
// "Hôm nay" theo giờ Việt Nam (DATE-01): en-CA cho dạng yyyy-mm-dd
const vnDay = back => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(Date.now() - back * 86_400_000);
const dayTag = k => k === vnDay(0) ? "Hôm nay" : k === vnDay(1) ? "Hôm qua" : "";

// Bộ lọc chung. lane: mảng; week: thứ Hai đầu tuần (yyyy-mm-dd); day: yyyy-mm-dd; hour: 0–23
let F = { lane: null, week: null, day: null, hour: null };
let G = {}, shown = PAGE;
const open = new Set();   // dòng mảng đang bung trong từng ngày: "ngày|mảng"
function pass(k, c, skip = []) {
  if (F.lane && !skip.includes("lane") && c[2] !== F.lane) return false;
  if (F.week && !skip.includes("week") && wk(k) !== F.week) return false;
  if (F.day && !skip.includes("day") && k !== F.day) return false;
  if (F.hour != null && !skip.includes("hour") && hourOf(c) !== F.hour) return false;
  return true;
}
const anyFilter = () => F.lane || F.week || F.day || F.hour != null;
const rows = skip => G.dates.flatMap(k => DATA.days[k].changes.filter(c => pass(k, c, skip)).map(c => [k, c]));
function setF(patch) {
  for (const d in patch) F[d] = F[d] === patch[d] ? null : patch[d];
  if (patch.day && F.day) F.week = null;
  if (patch.week && F.week) F.day = null;
  shown = PAGE; render();
}
const clearF = () => { F = { lane: null, week: null, day: null, hour: null }; shown = PAGE; render(); };

function derive() {
  const dates = Object.keys(DATA.days).sort(), last = dates[dates.length - 1];
  const weeks = []; for (let w = wk(dates[0]); w <= wk(last); w = addDays(w, 7)) weeks.push(w);
  if (F.week && !weeks.includes(F.week)) F.week = null;
  if (F.day && !DATA.days[F.day]) F.day = null;
  G = { dates, last, weeks, gridWeeks: weeks.slice(-MAX_WEEKS) };
}

// ===== Khối 1: tuần đang xem + lưới ô vuông theo ngày cho từng mảng (kiểu lịch đóng góp GitHub) =====
function renderWeek() {
  const cur = F.week || wk(F.day || G.last), prev = addDays(cur, -7), end = addDays(cur, 6);
  const inWeek = w => rows(["week", "day"]).filter(([k]) => wk(k) === w);
  const now = inWeek(cur), before = inWeek(prev), days = w => new Set(inWeek(w).map(([k]) => k)).size;
  $("weekTitle").textContent = `Tuần ${dm(parse(cur))} – ${dm(parse(end))}`;
  $("weekAside").textContent = cur === wk(vnDay(0)) ? "tuần này" : F.week ? "tuần đã chọn" : "tuần gần nhất";
  const sum = $("weekSum"); sum.replaceChildren();
  const big = el("div", "nk-big"); const n = el("b", "num", nf(now.length)); n.id = "weekNum";
  big.append(n, el("span", null, `thay đổi${F.lane ? " " + LANE[F.lane].name : ""}${F.hour != null ? ` lúc ${F.hour}h` : ""} · ${days(cur)} ngày làm`));
  sum.append(big);
  if (G.weeks.includes(prev)) {
    const p = before.length, delta = el("span", "nk-delta" + (p && now.length >= p ? " up" : ""));
    delta.textContent = p ? `${now.length >= p ? "▲" : "▼"} ${nf(Math.abs(now.length - p))} so tuần trước` : "tuần trước chưa có";
    tip(delta, `Tuần trước: ${nf(p)} thay đổi trong ${days(prev)} ngày`); sum.append(delta);
  }

  // Mỗi mảng một hàng ô ngày; đậm nhạt một sắc theo số thay đổi, không in số (di chuột để xem). Hàng đầu là cả hệ thống.
  const ws = G.gridWeeks, cal = $("cal"); cal.replaceChildren();
  const today = vnDay(0), cnt = {};
  rows(["lane", "week", "day"]).forEach(([k, c]) => { cnt[`${c[2]}|${k}`] = (cnt[`${c[2]}|${k}`] || 0) + 1; cnt[`*|${k}`] = (cnt[`*|${k}`] || 0) + 1; });
  const laneMax = Math.max(1, ...Object.entries(cnt).filter(([key]) => !key.startsWith("*")).map(([, v]) => v));
  const allMax = Math.max(1, ...Object.entries(cnt).filter(([key]) => key.startsWith("*")).map(([, v]) => v));
  const level = (v, mx) => v ? Math.min(4, Math.ceil(v / mx * 4)) : 0;
  const old = j => j < ws.length - 3 ? " old" : "";   // màn hẹp chỉ hiện 3 tuần gần nhất
  // Hàng tiêu đề: nhãn tuần bấm được
  const head = el("div", "cal-row cal-head"); head.append(el("span", "cal-lab"));
  const wrapH = el("div", "cal-weeks");
  ws.forEach((w, j) => {
    const b = btn("cal-wk" + old(j) + (F.week === w ? " on" : ""), dm(parse(w)));
    b.setAttribute("aria-pressed", F.week === w); tip(b, `Xem tuần từ ${dm(parse(w))}`);
    b.addEventListener("click", () => setF({ week: w })); wrapH.append(b);
  });
  head.append(wrapH, el("span", "cal-n", "Tuần"));
  cal.append(head);
  const row = (id, name, color) => {
    const r = el("div", "cal-row" + (id === "*" ? " all" : "") + (F.lane && id !== "*" && F.lane !== id ? " dim" : ""));
    const lab = id === "*" ? el("span", "cal-lab", name) : btn("cal-lab lane" + (F.lane === id ? " on" : ""));
    if (id !== "*") { lab.append(dot(color), el("span", null, name)); lab.setAttribute("aria-pressed", F.lane === id); lab.addEventListener("click", () => setF({ lane: id })); }
    const wrap = el("div", "cal-weeks");
    ws.forEach((w, j) => {
      const g = el("div", "cal-wk7" + old(j) + (F.week && F.week !== w ? " dim" : ""));
      for (let i = 0; i < 7; i++) {
        const k = addDays(w, i), v = cnt[`${id}|${k}`] || 0, label = `${id === "*" ? "Cả hệ thống" : name} · ${WD_SHORT[i]} ${dm(parse(k))}: ${v ? nf(v) + " thay đổi" : "không có"}`;
        if (k > today || k > G.last && !v) { g.append(el("i", "sq fut")); continue; }
        const s = btn(`sq q${level(v, id === "*" ? allMax : laneMax)}` + (F.day === k ? " sel" : ""));
        tip(s, label); s.setAttribute("aria-label", label);
        if (v) s.addEventListener("click", () => { if (id !== "*") F.lane = F.day === k && F.lane === id ? null : id; setF({ day: k }); });
        else s.disabled = true;
        g.append(s);
      }
      wrap.append(g);
    });
    const tot = ws.includes(cur) ? Object.entries(cnt).filter(([key]) => key.startsWith(id + "|") && wk(key.slice(id.length + 1)) === cur).reduce((a, [, v]) => a + v, 0) : 0;
    r.append(lab, wrap, el("b", "cal-n num" + (tot ? "" : " zero"), tot ? nf(tot) : "·"));
    return r;
  };
  cal.append(row("*", "Tất cả"));
  LANES.forEach(l => cal.append(row(l.id, l.name, l.color)));
  const leg = el("div", "cal-leg"); leg.append(el("span", null, "Ít"));
  for (let i = 0; i <= 4; i++) leg.append(el("i", `sq q${i}`));
  leg.append(el("span", null, "Nhiều"));
  cal.append(leg);
}

// ===== Thanh lọc =====
function renderFilterBar() {
  const bar = $("fbar"); bar.replaceChildren();
  if (!anyFilter()) return;
  const chip = (patch, label, color) => {
    const c = btn("fchip"); c.setAttribute("aria-label", `Bỏ lọc ${label}`);
    if (color) c.append(dot(color));
    c.append(document.createTextNode(label), el("span", "x", "×"));
    c.addEventListener("click", () => setF(patch)); bar.append(c);
  };
  if (F.lane) chip({ lane: F.lane }, LANE[F.lane].name, LANE[F.lane].color);
  if (F.week) chip({ week: F.week }, `Tuần ${dm(parse(F.week))}`);
  if (F.day) chip({ day: F.day }, `${WD_SHORT[(parse(F.day).getDay() + 6) % 7]} ${dm(parse(F.day))}`);
  if (F.hour != null) chip({ hour: F.hour }, `${F.hour}h–${F.hour + 1}h`);
  const clr = btn("link", "Xóa lọc"); clr.addEventListener("click", clearF); bar.append(clr);
}

// ===== Khối 2: dòng thời gian kiểu GitHub. Mỗi ngày: tiêu đề + mỗi mảng một thanh dài theo số thay đổi;
// câu lời thường và tên thay đổi chỉ hiện khi bấm dòng mảng =====
function renderFeed() {
  const days = [...G.dates].reverse().filter(k => DATA.days[k].changes.some(c => pass(k, c)));
  const list = F.week || F.day ? days : days.slice(0, shown), feed = $("feed");
  feed.replaceChildren();
  $("feedTitle").textContent = anyFilter() ? `Từng ngày · ${nf(rows([]).length)} thay đổi khớp lọc` : "Từng ngày";
  if (!list.length) { feed.append(el("p", "nk-empty", "Không có thay đổi nào khớp lọc.")); }
  const per = k => LANES.map(l => [l, DATA.days[k].changes.filter(c => c[2] === l.id && pass(k, c))]).filter(([, cs]) => cs.length);
  const max = Math.max(1, ...list.flatMap(k => per(k).map(([, cs]) => cs.length)));
  const tl = el("div", "tl");
  list.forEach(k => {
    const d = parse(k), day = DATA.days[k], hit = day.changes.filter(c => pass(k, c)), tag = dayTag(k);
    const art = el("article", "tl-day"); art.dataset.day = k;
    const head = el("div", "tl-head"), when = el("b", "tl-when num", `${WD_SHORT[(d.getDay() + 6) % 7]} ${dm(d)}`);
    head.append(el("span", "tl-node"), when);
    if (tag) head.append(el("span", "tag", tag));
    head.append(el("h3", DATA.headlines[k] ? null : "muted", DATA.headlines[k] || "Các thay đổi trong ngày"),
      tip(el("span", "count num", `${nf(hit.length)}`), `${hit.length} thay đổi, ${hit[0][6]}–${hit[hit.length - 1][6]}`));
    const ul = el("ul", "tl-lanes");
    per(k).sort((a, b) => b[1].length - a[1].length).forEach(([l, cs]) => {
      const id = `${k}|${l.id}`, isOpen = open.has(id) || !!F.lane || F.hour != null;
      const li = el("li"), b = btn("tl-lane"); b.setAttribute("aria-expanded", isOpen);
      const name = el("span", "tl-name"); name.append(dot(l.color), el("span", null, l.name));
      const track = el("span", "tl-track"), bar = el("i"); bar.style.width = `${Math.max(3, cs.length / max * 100)}%`; bar.style.background = l.color; track.append(bar);
      b.append(name, track, el("b", "num", nf(cs.length)), el("span", "chev", "›"));
      b.addEventListener("click", () => { open.has(id) ? open.delete(id) : open.add(id); renderFeed(); });
      li.append(b);
      if (isOpen) {
        const more = el("div", "tl-more");
        const items = (day.items || []).filter(([a]) => laneOfArea(a) === l).map(([, t]) => t);
        if (items.length) { const u = el("ul", "says"); items.forEach(t => u.append(el("li", null, t))); more.append(u); }
        const o = el("ol", "prs");
        [...cs].reverse().forEach(c => {
          const x = el("li"); x.append(el("span", "t num", c[6]), el("span", null, c[1]));
          const lv = c[7] && c[7].lv;   // THEO-DOI-02: mức phức tạp máy đo
          if (lv) x.append(el("span", `lv lv${lv}`, LEVEL_NAMES[lv - 1]));
          o.append(x);
        });
        // Có câu lời thường thì tên thay đổi kỹ thuật thu lại một dòng; chưa có câu thì hiện luôn
        if (items.length) { const det = el("details", "tech"); det.append(el("summary", null, `Xem ${nf(cs.length)} thay đổi kỹ thuật`), o); more.append(det); }
        else more.append(o);
        li.append(more);
      }
      ul.append(li);
    });
    art.append(head, ul); tl.append(art);
  });
  feed.append(tl);
  const more = $("more"), rest = days.length - list.length;
  more.hidden = rest <= 0;
  more.textContent = `Xem thêm ${Math.min(PAGE, rest)} ngày (còn ${rest})`;
}
$("more").addEventListener("click", () => { shown += PAGE; renderFeed(); });

// ===== Khối 3: giờ làm (THEO-DOI-02 điểm 8): cộng giờ từng thay đổi (từ lúc mở PR tới lúc lên web), chia theo khu; dưới là hai
// biểu đồ một chiều lúc lên web (theo giờ, theo thứ). Không chia trong/ngoài giờ hành chính (người dùng bỏ ngày 4/12/2026).
function renderHours() {
  const rs = rows(["hour"]), box = $("hours"), tot = rs.length;
  box.replaceChildren();
  $("hoursScope").textContent = F.day ? dm(parse(F.day)) : F.week ? `tuần ${dm(parse(F.week))}` : "cả kỳ";
  if (!tot) { box.append(el("p", "muted", "Chưa có thay đổi.")); return; }
  const byLane = new Map();
  let sum = 0, timed = 0;
  rs.forEach(([k, c]) => { const ms = workMs(k, c); if (!ms) return; byLane.set(c[2], (byLane.get(c[2]) || 0) + ms); sum += ms; timed += 1; });
  const lanes = LANES.filter(l => byLane.get(l.id)).sort((a, b) => byLane.get(b.id) - byLane.get(a.id));
  const head = el("div", "nk-big"); const big = el("b", "num", sum ? hm(sum) : "—"); big.id = "workSum";
  head.append(big, el("span", null, sum ? `cộng ${nf(timed)}/${nf(tot)} thay đổi, từ lúc mở PR tới lúc lên web` : "chưa có thay đổi nào có giờ bắt đầu"));
  // Thanh chia theo khu (màu khu như lưới tuần), chú giải là danh sách có số giờ ngay bên dưới
  const bar = el("div", "split");
  lanes.forEach(l => { const i = tip(el("i"), `${l.name}: ${hm(byLane.get(l.id))}`); i.style.flex = byLane.get(l.id); i.style.background = l.color; bar.append(i); });
  const leg = el("ul", "kinds");
  lanes.forEach(l => { const li = el("li"); li.append(dot(l.color), el("span", null, l.name), el("b", "num", hm(byLane.get(l.id)))); leg.append(li); });

  // Theo giờ trong ngày: số thay đổi lên web mỗi giờ, một màu
  const tH = Array(24).fill(0);
  rs.forEach(([, c]) => tH[hourOf(c)]++);
  const mx = Math.max(...tH, 1), peak = tH.indexOf(Math.max(...tH));
  const W = 288, H = 110, B = 92, bw = W / 24, s = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "hist", role: "img", "aria-label": "Số thay đổi theo giờ trong ngày" });
  s.append(svgEl("line", { x1: 0, x2: W, y1: B, y2: B, stroke: "var(--line)" }));
  tH.forEach((n, i) => {
    if (!n) return;
    const hh = n / mx * (B - 6);
    s.append(svgEl("rect", { x: i * bw + 1.5, y: B - hh, width: bw - 3, height: Math.max(hh - 1, 1), rx: 1.5, fill: "var(--h-in)", opacity: F.hour != null && F.hour !== i ? .3 : 1 }));
    const hit = tip(svgEl("rect", { x: i * bw, y: 0, width: bw, height: H, fill: "transparent", class: "pick" + (F.hour === i ? " on" : "") }),
      `${i}h–${i + 1}h: ${n} thay đổi`);
    hit.addEventListener("click", () => setF({ hour: i }));
    s.append(hit);
  });
  [0, 6, 12, 18, 24].forEach(hh => { const t = svgEl("text", { x: Math.min(Math.max(hh * bw, 6), W - 8), y: H - 2, "text-anchor": hh === 0 ? "start" : hh === 24 ? "end" : "middle" }); t.textContent = `${hh}h`; s.append(t); });
  const cap = el("p", "cap"); cap.innerHTML = `Lên web nhiều nhất lúc <b>${peak}h</b>. Bấm một cột để xem giờ đó.`;

  // Theo thứ trong tuần
  const wdN = Array(7).fill(0); rs.forEach(([k]) => wdN[(parse(k).getDay() + 6) % 7]++);
  const wmax = Math.max(...wdN, 1), wrow = el("div", "wdays");
  wdN.forEach((n, i) => {
    const c = tip(el("div", "wd"), `${WD[(i + 1) % 7]}: ${n} thay đổi`), b = el("i");
    b.style.height = `${Math.max(n ? 3 : 0, n / wmax * 36)}px`;
    c.append(el("span", "num", nf(n)), b, el("small", null, WD_SHORT[i])); wrow.append(c);
  });
  box.append(head, bar, leg, el("h3", null, "Theo giờ trong ngày"), s, cap, el("h3", null, "Theo thứ trong tuần"), wrow);
}

// ===== Vẽ lại toàn bộ =====
function render() {
  derive();
  renderWeek(); renderFilterBar(); renderFeed(); renderHours();
}
document.addEventListener("keydown", e => { if (e.key === "Escape" && anyFilter()) clearF(); });

// ===== Chú thích nổi =====
const tipEl = $("tooltip");
document.addEventListener("pointerover", e => {
  const t = e.target.closest && e.target.closest("[data-tip]");
  if (!t) { tipEl.hidden = true; return; }
  tipEl.replaceChildren(...t.getAttribute("data-tip").split("\n").filter(Boolean).map((line, i) => el(i ? "div" : "b", null, line)));
  tipEl.hidden = false;
});
document.addEventListener("pointermove", e => {
  if (tipEl.hidden) return;
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  tipEl.style.left = Math.max(8, Math.min(e.clientX + 12, innerWidth - w - 8)) + "px";
  tipEl.style.top = (e.clientY - h - 12 < 8 ? e.clientY + 16 : e.clientY - h - 12) + "px";
});
document.addEventListener("pointerout", e => { if (!e.relatedTarget || !e.relatedTarget.closest || !e.relatedTarget.closest("[data-tip]")) tipEl.hidden = true; });
document.addEventListener("click", () => { tipEl.hidden = true; });

// ===== Sáng / Tối / Theo máy (nhat-ky-theme.js đã áp lựa chọn trước khi vẽ trang) =====
(() => {
  const theme = window.nkTheme; if (!theme) return;
  const MODES = [["light", "Sáng"], ["dark", "Tối"], ["auto", "Theo máy"]];
  const paint = () => $("mode").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === theme.get()));
  MODES.forEach(([id, name]) => {
    const b = btn("", name); b.dataset.mode = id;
    if (id === "auto") tip(b, "Theo cài đặt sáng/tối của máy");
    b.addEventListener("click", () => { theme.set(id); paint(); });   // màu đều là biến CSS nên không cần vẽ lại
    $("mode").append(b);
  });
  paint();
})();

// ===== Tự cập nhật: đọc GET /api/v7/nhat-ky mỗi 60 giây khi tab đang mở =====
const POLL_MS = 60_000;
let seen = null, toastTimer = null, failed = false;
function paintLive(body) {
  const box = $("live");
  box.className = "live" + (failed ? " warn" : body && !body.error ? " on" : " warn");
  $("liveTxt").textContent = failed ? "Chưa đọc được máy chủ, đang thử lại"
    : body?.error ? `${body.error} · số liệu lúc ${body.checked_at || "—"}` : `Trực tiếp · GitHub lúc ${body?.checked_at || "—"}`;
  tip(box, "Máy chủ hỏi GitHub mỗi 5 phút; trang đọc lại máy chủ mỗi phút");
}
function toast(n, latestTitle) {
  const t = $("toast"); t.replaceChildren(el("b", null, `+${n} thay đổi mới`), el("span", null, latestTitle || ""));
  t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
  const num = $("weekNum"); if (num) { num.classList.remove("flash"); void num.offsetWidth; num.classList.add("flash"); }
}
const okChange = c => Array.isArray(c) && c.length >= 7 && typeof c[0] === "string" && typeof c[1] === "string" && typeof c[6] === "string"
  && /^\d\d:\d\d$/.test(c[6]) && [3, 4, 5].every(i => Number.isFinite(c[i]));
function fromApi(body) {
  const days = {}, headlines = {};
  for (const [k, v] of Object.entries(body.days || {})) {
    if (!/^\d{4}-\d\d-\d\d$/.test(k) || !v || !Array.isArray(v.changes)) continue;
    const changes = v.changes.filter(okChange).map(c => [c[0], c[1], LANE[c[2]] ? c[2] : laneOfArea(c[2]).id, c[3], c[4], c[5], c[6],
      c[7] && typeof c[7] === "object" ? c[7] : null])
      .sort((a, b) => a[6].localeCompare(b[6]));
    if (!changes.length) continue;
    days[k] = { items: Array.isArray(v.items) ? v.items.filter(i => Array.isArray(i) && typeof i[1] === "string") : [], changes };
    headlines[k] = typeof v.headline === "string" ? v.headline : "";
  }
  if (!Object.keys(days).length) return null;
  return clean({ updated: body.checked_at || "", headlines, days,
    highlights: Array.isArray(body.highlights) ? body.highlights : [], next: Array.isArray(body.next) ? body.next : [] });
}
async function load() {
  let body;
  try {
    const response = await fetch("/api/v7/nhat-ky", { cache: "no-store" });
    body = await response.json();
    if (!response.ok) throw Error(body?.message || "nhat-ky");
    failed = false;
  } catch {
    failed = true; paintLive(null);
    if (!DATA) { $("nk-error").textContent = "Chưa đọc được Nhật ký công việc từ máy chủ. Trang tự thử lại sau một phút."; $("nk-error").hidden = false; }
    return;
  }
  $("nk-error").hidden = true;
  const next = fromApi(body);
  if (!next || !Object.keys(next.days).length) { $("nk-error").textContent = "Máy chủ chưa có dữ liệu Nhật ký công việc."; $("nk-error").hidden = false; paintLive(body); return; }
  const ids = Object.values(next.days).flatMap(d => d.changes.map(c => c[0]));
  const fresh = seen ? ids.filter(id => !seen.has(id)) : [];
  DATA = next; seen = new Set(ids);
  render(); paintLive(body);
  document.dispatchEvent(new CustomEvent("nk:data", { detail: body }));   // tab Hôm nay (theo-doi-hom-nay.js) dùng chung lượt đọc
  document.body.dataset.nkLoaded = "1";
  if (fresh.length) {
    const all = Object.keys(DATA.days).sort().flatMap(k => DATA.days[k].changes);
    toast(fresh.length, all.filter(c => fresh.includes(c[0])).pop()?.[1]);
  }
}
load();
setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
})();
