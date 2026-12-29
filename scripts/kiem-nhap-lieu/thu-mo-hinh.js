// Chuỗi ngẫu nhiên cho lõi nhập liệu (mo-hinh.js, sau này là lõi thật): máy chủ giả, mạng trễ, đảo thứ tự, mất trả lời, người khác sửa, chèn chuyến.
// Sổ đối chiếu ở đây độc lập với lõi: mỗi số gõ thuộc về ô người gõ đang đứng lúc gõ chữ số đầu, kèm số họ đang thấy ở ô đó.

"use strict";

const { taoLoi, khoa } = require("./mo-hinh.js");
const { ngauNhien } = require("./chuoi.js");

class ViPham extends Error { constructor(luat, ke) { super(`${luat}: ${ke}`); this.luat = luat; } }

/** Chạy một chuỗi `dai` bước. Ném ViPham khi một bất biến bị phạm; trả số lần đã ghi. */
function chayChuoi(hat, sai = "", dai = 60, tao = taoLoi) {
  const r = ngauNhien(hat), chon = (ds) => ds[Math.floor(r() * ds.length)], hong = (luat, ke) => { throw new ViPham(luat, ke); };
  const COT = ["gia", "phi", "khac"];
  const S = { version: 1, order: ["a", "b", "c", "d"], cells: new Map(), daTra: new Map(), ghi: [] };
  for (const x of S.order) for (const c of COT) S.cells.set(`${x}|${c}`, `g${x}${c}`);
  const loi = tao({ order: S.order, cells: S.cells, version: 1 }, sai), { s, on } = loi;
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
  const gui = (m) => { if (m) mang.push({ loai: "lenh", m }); };
  function mangDi() {
    if (!mang.length) return;
    const [p] = mang.splice(Math.floor(r() * mang.length), 1), nhap = s.draft && { ...s.draft }, banCu = s.so.version;
    if (p.loai === "lenh") {
      const x = r(); // mất trước khi tới máy chủ, mất sau khi đã ghi, hay về đủ
      const dap = x < 0.08 ? { lost: true } : mayChu(p.m);
      mang.push({ loai: "dap", id: p.m.id, dap: x < 0.16 ? { lost: true } : dap });
      return;
    }
    if (p.loai === "dap") on.reply(p.id, p.dap); else on.snapshot(p.v, p.cells, p.order);
    if (nhap && (s.draft?.text !== nhap.text || khoa(s.draft.addr) !== khoa(nhap.addr))) hong("I2", "phản hồi làm đổi số đang gõ dở");
    if (s.so.version < banCu) hong("I3", "bản sổ cũ thay bản mới");
  }

  // ---- Người ----
  function goSo() {
    const o = s.dialog ? null : s.active, g = { v: String(++so), o, thay: o && o.row !== "DUNG" && o.col !== "khac" ? loi.shown(o) : null, bo: false };
    giay.push(g);
    for (const chu of g.v) { on.digit(chu); if (r() < 0.12) buoc(true); }
  }
  function buoc(giuaSo = false) {
    const x = r();
    if (x < 0.34) mangDi();
    else if (x < 0.44) mang.push({ loai: "ban", v: S.version, cells: new Map(S.cells), order: [...S.order] });
    else if (x < 0.52) { S.version += 1; S.cells.set(`${chon(S.order)}|${chon(["gia", "phi"])}`, `x${++so}`); }
    else if (x < 0.55) { const id = `n${++so}`; S.version += 1; S.order.splice(1 + Math.floor(r() * 3), 0, id); for (const c of COT) S.cells.set(`${id}|${c}`, null); }
    else if (x < 0.58) gui(on.retry());
    else if (giuaSo) return;
    else if (x < 0.6) on.ask();
    else if (x < 0.62) { if (s.draft || s.loose) giay.at(-1).bo = true; on.esc(); } // Esc: người gõ tự bỏ số đang gõ
    else if (x < 0.7) on.click({ row: chon(s.order), col: chon(["gia", "gia", "phi", "khac"]) });
    else if (x < 0.705) { const v = String(++so), row = chon(s.order); giay.push({ v, o: { row, col: "them" }, thay: null }); on.add(row, v); }
    else if (x < 0.74) {
      const tu = s.order.indexOf(chon(s.order)), v = [String(++so), String(++so)];
      v.forEach((mot, i) => { const o = { row: s.order[tu + i] ?? "DUNG", col: "gia" }; giay.push({ v: mot, o, thay: loi.shown(o) }); });
      on.paste({ row: s.order[tu], col: "gia" }, v);
    } else { goSo(); const y = r(); if (y < 0.56) on.enter(); else if (y < 0.8) on.down(); else on.click({ row: chon(s.order), col: "gia" }); }
    gui(loi.pump());
    kiem();
  }

  // ---- Bất biến sau mỗi bước ----
  function kiem() {
    for (const w of S.ghi) {
      const i = giay.findIndex((g) => g.v === w.value), g = giay[i];
      if (!g) hong("I1", `ghi ${w.value}, số không ai gõ`);
      if (!g.o || khoa(g.o) !== w.k) hong("I1", `${w.value} gõ ở ${g.o ? khoa(g.o) : "chỗ không phải ô"} mà ghi vào ${w.k}`);
      const cuaMinh = giay.some((x, j) => j < i && x.v === w.truoc && x.o && khoa(x.o) === w.k);
      if (g.o.col !== "them" && w.truoc !== g.thay && !cuaMinh) hong("I5", `${w.k}: đè ${w.truoc}, lúc gõ thấy ${g.thay}`);
      if (S.ghi.filter((x) => x.value === w.value).length > 1) hong("I6", `ghi hai lần ${w.value}`);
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
    const con = g.bo || S.ghi.some((w) => w.value === g.v) || s.notices.some((x) => String(x.value).includes(g.v)) || s.draft?.text.includes(g.v) || s.loose.includes(g.v);
    if (!con) hong("I2", `số ${g.v} gõ ở ${g.o ? khoa(g.o) : "ngoài ô"} biến mất, không câu nào nêu`);
  }
  // I7: chỉ ô mà máy chủ thật sự từ chối mới bị dừng, dù ô khác có được nêu tên hay không.
  for (const x of s.notices) if (x.kind === "xung-dot" && !tuChoi.has(khoa(x.addr))) hong("I7", `${x.value} ở ${khoa(x.addr)} bị bỏ theo xung đột của ô khác`);
  return S.ghi.length;
}

module.exports = { chayChuoi, ViPham };
