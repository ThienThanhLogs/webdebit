// Chuỗi ngẫu nhiên cho lõi nhập liệu (mo-hinh.js, sau này là lõi thật): máy chủ giả, mạng trễ, đảo thứ tự, mất trả lời, người khác sửa, chèn chuyến.
// Chuẩn đúng sai ở đây không hỏi lõi điều gì: con trỏ phải ở đâu và ô phải hiện số nào được tính riêng (`nguoi`), chỉ từ phím đã bấm và gói tin đã
// tới. Lấy hai thứ đó từ chính lõi thì lõi dời con trỏ sai, chuẩn cũng sai theo, và mọi lượt đều xanh.

"use strict";

const { taoLoi } = require("./mo-hinh.js");
const { ngauNhien } = require("./chuoi.js");

const khoa = (o) => (o ? `${o.row}|${o.col}` : "chưa ở ô nào");

// Tên cột: ô giá, ô phí, ô Khác, và "cột" của khoản cộng thêm. Lõi thật truyền tên theo giao thức của nó; phép kiểm không đổi.
const COT_MO_HINH = { gia: "gia", phi: "phi", khac: "khac", them: "them" };

/** Điều người ngồi trước màn có quyền chờ đợi, viết từ bốn luật ở mục 3 của specs/kiem-nhap-lieu.md. */
function nguoi(order, cells, ten) {
  const n = { tro: null, hop: false, roi: false, dang: null, thuTu: [...order] };
  const so = new Map(cells), cho = []; // cho: số của mình đã rời ô, chưa có kết quả
  let ban = 1;
  const nhanSo = (o) => Boolean(o) && o.row !== "DUNG" && o.col !== ten.khac;
  const boCho = (hop) => { for (let i = cho.length - 1; i >= 0; i -= 1) if (hop(cho[i])) cho.splice(i, 1); };
  const roiO = () => { if (n.dang) cho.push(n.dang); n.dang = null; n.roi = false; };
  const duoi = (o) => ({ row: n.thuTu[n.thuTu.indexOf(o.row) + 1] ?? "DUNG", col: o.col });
  // Ô hiện số mình gõ sau cùng còn chờ kết quả; không có thì số ở bản sổ mới nhất đã tới.
  const thay = (o) => (nhanSo(o) ? cho.findLast((x) => x.k === khoa(o))?.v ?? so.get(khoa(o)) ?? null : null);
  return Object.assign(n, {
    thay, duoi,
    go(v) { const o = n.hop ? null : n.tro, dich = o && { ...o }; if (nhanSo(o)) n.dang = { k: khoa(o), v }; else n.roi = true; return { v, o: dich, thay: thay(dich), bo: false }; },
    enter() {
      if (n.hop) { if (n.roi) n.roi = false; else n.hop = false; return; } // Enter chỉ trả lời hộp, không dời con trỏ
      roiO();
      if (n.tro && n.tro.row !== "DUNG") n.tro = duoi(n.tro);
    },
    bam(o) { roiO(); n.hop = false; n.tro = { ...o }; },
    esc() { n.dang = null; n.roi = false; n.hop = false; },
    dan(o, ds) { roiO(); n.tro = { ...o }; for (const g of ds) if (nhanSo(g.o)) cho.push({ k: khoa(g.o), v: g.v }); },
    them(g) { cho.push({ k: khoa(g.o), v: g.v }); },
    traLoi({ o, v }, dap) {
      if (dap.lost) return;
      const k = khoa(o);
      if (!dap.ok) { boCho((x) => x.k === k); return; } // từ chối một ô thì các số gõ sau ở đúng ô đó cũng dừng
      boCho((x) => x.v === v);
      if (dap.version > ban) { ban = dap.version; so.set(k, v); } // bản sổ tới trước đã gồm lượt ghi này, có khi đã gồm cả số người khác ghi sau
    },
    banMoi(v, cells2, order2) { if (v < ban) return; ban = v; so.clear(); for (const [k, x] of cells2) so.set(k, x); n.thuTu = [...order2]; },
  });
}

class ViPham extends Error { constructor(luat, ke) { super(`${luat}: ${ke}`); this.luat = luat; } }

/** Chạy một chuỗi `dai` bước. Ném ViPham khi một bất biến bị phạm; trả số lần đã ghi. */
function chayChuoi(hat, sai = "", dai = 60, tao = taoLoi, ten = COT_MO_HINH) {
  const r = ngauNhien(hat), chon = (ds) => ds[Math.floor(r() * ds.length)], hong = (luat, ke) => { throw new ViPham(luat, ke); };
  const COT = [ten.gia, ten.phi, ten.khac];
  const S = { version: 1, order: ["a", "b", "c", "d"], cells: new Map(), daTra: new Map(), ghi: [] };
  for (const x of S.order) for (const c of COT) S.cells.set(`${x}|${c}`, `g${x}${c}`);
  const loi = tao({ order: S.order, cells: S.cells, version: 1 }, sai), { s, on } = loi, nguoiGo = nguoi(S.order, S.cells, ten);
  const giay = [], mang = [], tuChoi = new Set();
  let so = 100;

  // ---- Máy chủ: nhận "số đã thấy", so với số đang có; khóa đã xử lý thì trả đúng kết quả cũ ----
  function mayChu(m) {
    if (S.daTra.has(m.id)) return S.daTra.get(m.id);
    const k = khoa(m.addr), co = S.cells.get(k) ?? null;
    let dap = { ok: false };
    if (m.add || m.blind || co === m.saw) {
      S.version += 1;
      S.ghi.push({ id: m.id, k, value: m.value, truoc: m.add ? null : co, luc: giay.length });
      if (!m.add) S.cells.set(k, m.value);
      dap = { ok: true, version: S.version };
    } else tuChoi.add(k);
    S.daTra.set(m.id, dap);
    return dap;
  }
  function gui(m) {
    if (!m) return;
    const g = giay.find((x) => x.v === m.value);
    if (!g) hong("I1", `gửi ${m.value}, số không ai gõ`);
    if (g.bo) hong("I2", `${m.value} đã bỏ bằng Esc mà vẫn gửi`);
    if (khoa(g.o) !== khoa(m.addr)) hong("I1", `${m.value} gõ ở ${khoa(g.o)} mà lệnh gửi đi cho ${khoa(m.addr)}`);
    if (!m.add && m.saw !== g.thay) hong("I5", `${khoa(g.o)}: lệnh nói đã thấy ${m.saw}, người gõ thấy ${g.thay}`);
    mang.push({ loai: "lenh", m, g });
  }
  function mangDi() {
    if (!mang.length) return;
    const [p] = mang.splice(Math.floor(r() * mang.length), 1), nhap = s.draft && { ...s.draft }, banCu = s.so.version;
    if (p.loai === "lenh") {
      const x = r(); // mất trước khi tới máy chủ, mất sau khi đã ghi, hay về đủ
      const dap = x < 0.08 ? { lost: true } : mayChu(p.m);
      mang.push({ loai: "dap", id: p.m.id, g: p.g, dap: x < 0.16 ? { lost: true } : dap });
      return;
    }
    if (p.loai === "dap") { nguoiGo.traLoi(p.g, p.dap); on.reply(p.id, p.dap); } else { nguoiGo.banMoi(p.v, p.cells, p.order); on.snapshot(p.v, p.cells, p.order); }
    if (nhap && (s.draft?.text !== nhap.text || khoa(s.draft.addr) !== khoa(nhap.addr))) hong("I2", "phản hồi làm đổi số đang gõ dở");
    if (s.so.version < banCu) hong("I3", "bản sổ cũ thay bản mới");
  }

  // ---- Người ----
  const bamO = (o) => { nguoiGo.bam(o); on.click({ ...o }); }, nhanEnter = (phim) => { nguoiGo.enter(); on[phim](); };
  const nhanEsc = () => { if (nguoiGo.dang || nguoiGo.roi) giay.at(-1).bo = true; nguoiGo.esc(); on.esc(); }; // người gõ tự bỏ số đang gõ
  function goSo() {
    const g = nguoiGo.go(String(++so));
    giay.push(g);
    for (const chu of g.v) { on.digit(chu); if (r() < 0.12) buoc(true); }
  }
  function buoc(giuaSo = false) {
    const x = r();
    if (x < 0.34) mangDi();
    else if (x < 0.44) mang.push({ loai: "ban", v: S.version, cells: new Map(S.cells), order: [...S.order] });
    else if (x < 0.52) { S.version += 1; S.cells.set(`${chon(S.order)}|${chon([ten.gia, ten.phi])}`, `x${++so}`); }
    else if (x < 0.55) { const id = `n${++so}`; S.version += 1; S.order.splice(1 + Math.floor(r() * 3), 0, id); for (const c of COT) S.cells.set(`${id}|${c}`, null); }
    else if (x < 0.58) gui(on.retry());
    else if (giuaSo) return;
    else if (x < 0.6) { nguoiGo.hop = true; on.ask(); }
    else if (x < 0.62) nhanEsc();
    else if (x < 0.7) bamO({ row: chon(nguoiGo.thuTu), col: chon([ten.gia, ten.gia, ten.phi, ten.khac]) });
    else if (x < 0.705) { const v = String(++so), row = chon(nguoiGo.thuTu); giay.push({ v, o: { row, col: ten.them }, thay: null }); nguoiGo.them(giay.at(-1)); on.add(row, v); }
    else if (x < 0.74) {
      const tu = { row: chon(nguoiGo.thuTu), col: ten.gia }, ds = [tu, nguoiGo.duoi(tu)].map((o) => ({ v: String(++so), o, thay: nguoiGo.thay(o) }));
      giay.push(...ds);
      nguoiGo.dan(tu, ds);
      on.paste({ ...tu }, ds.map((g) => g.v));
    } else { goSo(); const y = r(); if (y < 0.54) nhanEnter("enter"); else if (y < 0.76) nhanEnter("down"); else if (y < 0.95) bamO({ row: chon(nguoiGo.thuTu), col: ten.gia }); else nhanEsc(); }
    gui(loi.pump());
    kiem();
  }

  // ---- Bất biến sau mỗi bước ----
  function kiem() {
    if (khoa(s.active) !== khoa(nguoiGo.tro)) hong("I1", `con trỏ ở ${khoa(s.active)}, theo phím đã bấm phải ở ${khoa(nguoiGo.tro)}`);
    for (const row of nguoiGo.thuTu) for (const col of [ten.gia, ten.phi]) {
      const co = loi.shown({ row, col }), can = nguoiGo.thay({ row, col });
      if (co !== can) hong("I3", `${row}|${col} hiện ${co}, phải là ${can}`);
    }
    for (const w of S.ghi) {
      const i = giay.findIndex((g) => g.v === w.value), g = giay[i];
      if (!g) hong("I1", `ghi ${w.value}, số không ai gõ`);
      if (!g.o || khoa(g.o) !== w.k) hong("I1", `${w.value} gõ ở ${g.o ? khoa(g.o) : "chỗ không phải ô"} mà ghi vào ${w.k}`);
      const cuaMinh = giay.some((x, j) => j < i && x.v === w.truoc && x.o && khoa(x.o) === w.k);
      if (g.o.col !== ten.them && w.truoc !== g.thay && !cuaMinh) hong("I5", `${w.k}: đè ${w.truoc}, lúc gõ thấy ${g.thay}`);
      if (S.ghi.filter((x) => x.value === w.value).length > 1) hong("I6", `ghi hai lần ${w.value}`);
    }
    for (const x of s.notices) {
      const o = giay.find((g) => g.v === x.value)?.o;
      if (x.kind === "xung-dot" && khoa(o) !== khoa(x.addr)) hong("I4", `số ${x.value} gõ ở ${khoa(o)} mà câu báo nói ${khoa(x.addr)}`);
    }
    for (const x of s.notices) if (x.kind === "xung-dot" && S.ghi.some((w) => w.value === x.value)) hong("I4", `báo chưa lưu ${x.value} mà sổ đã có`);
    for (const id of s.saved) if (!S.ghi.some((w) => w.id === id)) hong("I4", `báo đã lưu ${id} mà sổ không có`);
  }

  for (let i = 0; i < dai; i += 1) buoc();
  for (let i = 0; i < 4000; i += 1) { // mạng tốt trở lại, chạy tới khi hết việc
    gui(loi.pump());
    if (mang.length) mangDi(); else { const m = on.retry(); if (m) gui(m); else if (!s.outbox.length) break; }
  }
  kiem();
  for (const g of giay) {
    const con = g.bo || S.ghi.some((w) => w.value === g.v) || s.notices.some((x) => x.value === g.v) || s.draft?.text.includes(g.v) || s.loose.includes(g.v);
    if (!con) hong("I2", `số ${g.v} gõ ở ${g.o ? khoa(g.o) : "ngoài ô"} biến mất, không câu nào nêu`);
  }
  // I7: chỉ ô mà máy chủ thật sự từ chối mới bị dừng, dù ô khác có được nêu tên hay không.
  for (const x of s.notices) if (x.kind === "xung-dot" && !tuChoi.has(khoa(x.addr))) hong("I7", `${x.value} ở ${khoa(x.addr)} bị bỏ theo xung đột của ô khác`);
  return S.ghi.length;
}

module.exports = { chayChuoi, ViPham };
