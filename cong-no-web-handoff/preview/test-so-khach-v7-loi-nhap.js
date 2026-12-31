// Lõi nhập liệu thật (so-khach-v7-loi-nhap.js, giao thức specs/so-khach-loi-nhap.md) chạy qua đúng bộ chuỗi của mô hình (scripts/kiem-nhap-lieu/thu-mo-hinh.js).
// Oracle đó chỉ đúng với rowInserted 'follow', conflict 'cell', arrows 'commit' (và không đổi ngày). Các giá trị còn lại có bộ kiểm riêng ở dưới, không nới oracle.
// Lượt chạy tay: $env:LOI_NHAP_CHUOI=100000; node --test cong-no-web-handoff/preview/test-so-khach-v7-loi-nhap.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BO = path.join(__dirname, "../../scripts/kiem-nhap-lieu");
const { chayChuoi, ViPham } = require(path.join(BO, "thu-mo-hinh.js"));
const { LOI_CAI } = require(path.join(BO, "mo-hinh.js"));
const { ngauNhien } = require(path.join(BO, "chuoi.js"));
const lib = require("./so-khach-v7-loi-nhap.js");
const NGUON = fs.readFileSync(path.join(__dirname, "so-khach-v7-loi-nhap.js"), "utf8").replace(/\r\n/g, "\n");

const SO_CHUOI = Number(process.env.LOI_NHAP_CHUOI) || 4000;
const COT = { gia: "price", phi: "fee:1", khac: "other", them: "other" };
const HOP_ORACLE = { rowInserted: "follow", conflict: "cell", arrows: "commit", secondMove: "hold" };
const TO_HOP = [];
for (const rowInserted of ["follow", "stop"]) for (const conflict of ["cell", "queue"]) for (const arrows of ["commit", "ignore"]) for (const secondMove of ["hold", "replace"]) TO_HOP.push({ rowInserted, conflict, arrows, secondMove });
const ten = (p) => Object.values(p).join("/");

// Đổi ý định đúng giao thức của lõi thật sang lời của oracle: ô theo khóa hàng, số đã thấy là chuỗi hay null.
const soTho = (saw) => (saw.state === "value" ? saw.vnd ?? saw.text : null);
const noi = (loiLib = lib, policy = HOP_ORACLE) => (dau) => {
  const loi = loiLib.tao({ ...dau, session: "t", policy });
  const doi = (m) => m && { id: m.id, addr: { row: String(m.cell.row.id), col: m.cell.col }, saw: m.saw && soTho(m.saw), value: m.value, add: m.op === "add", blind: m.op !== "add" && !m.saw };
  const pump = loi.pump, retry = loi.on.retry;
  loi.pump = () => doi(pump());
  loi.on.retry = () => doi(retry());
  return loi;
};
const chay = (hat, tao) => chayChuoi(hat, "", 60, tao, COT);
function biBat(tao, soHat = 300) {
  const luat = new Set();
  for (let hat = 1; hat <= soHat; hat += 1) {
    try { chay(hat, tao); } catch (loi) { if (!(loi instanceof ViPham)) throw loi; luat.add(loi.luat); }
  }
  return luat;
}

// ---- Ranh giới ----
const CAM = /\b(document|window|fetch|Date|setTimeout|setInterval|globalThis|performance|crypto|localStorage)\b|Math\s*\.\s*random/g;
const phamRanhGioi = (ma) => ma.match(CAM) ?? [];

test("lõi không nhắc tới trang, mạng, giờ hay số ngẫu nhiên", () => {
  assert.deepEqual(phamRanhGioi(NGUON), []);
});

test("phép quét ranh giới đỏ khi bản chép có một dòng vi phạm", () => {
  for (const dong of ["const x = window.location;", "document.body.focus();", "fetch('/x');", "const t = Date.now();", "const r = Math.random();", "setTimeout(() => {}, 0);", "globalThis.document.title = '';"]) {
    assert.notDeepEqual(phamRanhGioi(`${NGUON}\n${dong}\n`), [], dong);
  }
});

test("policy bắt buộc đủ bốn khóa, giá trị lạ thì ném lỗi, không có mặc định", () => {
  const dau = { order: ["trip:1"], cells: new Map(), version: 1, session: "p" };
  assert.doesNotThrow(() => lib.tao({ ...dau, policy: HOP_ORACLE }));
  assert.throws(() => lib.tao(dau), /policy/);
  for (const khoa of Object.keys(HOP_ORACLE)) {
    const thieu = { ...HOP_ORACLE };
    delete thieu[khoa];
    assert.throws(() => lib.tao({ ...dau, policy: thieu }), new RegExp(khoa));
    assert.throws(() => lib.tao({ ...dau, policy: { ...HOP_ORACLE, [khoa]: "khac" } }), new RegExp(khoa));
  }
  assert.throws(() => lib.tao({ ...dau, policy: { ...HOP_ORACLE, them: "x" } }), /them/);
  assert.throws(() => lib.tao({ ...dau, session: "", policy: HOP_ORACLE }), /phiên/);
});

// ---- Oracle của mô hình ----
for (const secondMove of ["hold", "replace"]) {
  const policy = { ...HOP_ORACLE, secondMove };
  test(`lõi thật, ${ten(policy)}: ${SO_CHUOI.toLocaleString("vi-VN")} chuỗi của oracle, không bất biến nào bị phạm`, () => {
    let ghi = 0;
    for (let hat = 1; hat <= SO_CHUOI; hat += 1) ghi += chay(hat, noi(lib, policy));
    assert.ok(ghi > SO_CHUOI * 5, `chỉ ghi ${ghi} lần: chuỗi không còn thử gì`);
  });
}

// Cài từng lỗi vào chính mã nguồn lõi thật (bản chép trong bộ nhớ). Chỗ cần sửa đổi đi thì test này đỏ chứ không lẳng lặng bỏ qua.
function banHong(sua) {
  let ma = NGUON;
  for (const [tim, thay] of sua) {
    assert.equal(ma.split(tim).length, 2, `không còn đúng một chỗ: ${tim}`);
    ma = ma.replace(tim, () => thay);
  }
  const mo = { exports: {} };
  new Function("module", ma)(mo);
  return mo.exports;
}
const CAI = {
  "mat-con-tro": [["      snapshot(v, moiCells, moiOrder) {\n", "      snapshot(v, moiCells, moiOrder) {\n        s.active = null;\n"], ["      digit(chu) {\n", "      digit(chu) {\n        if (!s.active) return;\n"]],
  "mui-ten-bi-nuot": [["if (policy.arrows === 'ignore' && s.draft) return;\n        di(1);", "if (s.draft) return;\n        di(1);"]],
  "o-diec": [["      digit(chu) {\n", "      digit(chu) {\n        if (s.active && !nhanSo(s.active)) return;\n"]],
  "hop-nuot-so": [["      digit(chu) {\n", "      digit(chu) {\n        if (s.dialog) return;\n"], ["if (s.dialog) { s.dialog = false; return; }", "if (s.dialog) { s.dialog = false; s.active = { row: s.order[0], col: 'fee:1' }; return; }"]],
  "so-chui-duoi-hop": [["      digit(chu) {\n", "      digit(chu) {\n        s.dialog = false;\n"]],
  "nhap-theo-vi-tri": [["      snapshot(v, moiCells, moiOrder) {\n", "      snapshot(v, moiCells, moiOrder) {\n        if (s.draft) s.draft.addr = { row: moiOrder[0], col: s.draft.addr.col };\n"]],
  "ve-de-nhap": [["      snapshot(v, moiCells, moiOrder) {\n", "      snapshot(v, moiCells, moiOrder) {\n        if (s.draft) s.draft.text = '';\n"]],
  "nhan-ban-cu": [["if (v < s.so.version) return;", ""]],
  "so-luc-gui": [["if (c.saw) y.saw = c.saw;", "if (c.saw) y.saw = daThay(c.addr);"]],
  "khong-so": [["if (c.saw) y.saw = c.saw;", ""]],
  "bao-som": [["if (r.lost) { c.state = 'unsure'; return; }", "if (r.lost) { c.state = 'unsure'; s.saved.add(id); return; }"]],
  "bao-tat-som": [["if (r.ok) s.saved.add(id);", "if (r.ok) s.saved.add(id);\n          s.notices = [];"]],
  "bo-ca-hang": [["chuaLuu(c, code === 'CELL_CHANGED' ? 'conflict' : 'refused', code);\n", "chuaLuu(c, code === 'CELL_CHANGED' ? 'conflict' : 'refused', code);\n        s.outbox = [];\n"]],
  "bo-theo": [["const caHang = policy.conflict === 'queue';", "const caHang = true;"]],
  "khoa-moi": [["c.state = 'sent';\n        return goi(c);\n      },", "c.state = 'sent';\n        c.id = `${session}:${n += 1}`;\n        return goi(c);\n      },"]],
  "tra-loi-cu-de": [["if (r.version > s.so.version) {", "if (r.ok) {"]],
};

test("mỗi lỗi cài của LOI_CAI, cài vào lõi thật, đều bị oracle bắt", () => {
  assert.deepEqual(Object.keys(CAI).sort(), [...LOI_CAI].sort(), "mỗi lỗi của mô hình phải có chỗ cài ở lõi thật");
  for (const [loai, sua] of Object.entries(CAI)) assert.ok(biBat(noi(banHong(sua))).size, `lỗi cài "${loai}" lọt lưới`);
});

test("các lõi sai mà tự nhất quán, bọc quanh lõi thật, vẫn bị bắt đúng bất biến", () => {
  // Lấy đúng danh sách đang canh mô hình, để thêm lõi sai ở đó thì lõi thật cũng bị thử.
  const ma = fs.readFileSync(path.join(__dirname, "test-nhap-lieu-kiem.js"), "utf8").replace(/\r\n/g, "\n");
  const dau = ma.indexOf("const vietLai ="), cuoi = ma.indexOf("\n];\n", dau);
  assert.ok(dau > 0 && cuoi > dau, "không còn thấy LOI_NHAT_QUAN ở test-nhap-lieu-kiem.js");
  const ds = new Function("taoLoi", `${ma.slice(dau, cuoi + 4)}\nreturn LOI_NHAT_QUAN;`)(noi());
  assert.ok(ds.length >= 11);
  for (const [loai, luat, lam] of ds) {
    const bat = biBat((x) => { const loi = noi()(x); lam(loi, loi.on, loi.s); return loi; });
    assert.ok(luat.every((l) => bat.has(l)), `${loai}: chờ ${luat}, bắt được ${[...bat].join(", ") || "không gì"}`);
  }
});

// ---- Bộ kiểm riêng cho cả 16 tổ hợp policy ----
// Kỳ vọng (e) chỉ tính từ phím đã bấm và gói tin đã tới, không hỏi lõi.
function chayChinhSach(hat, policy, loiLib = lib, dai = 60) {
  const r = ngauNhien(hat), chon = (ds) => ds[Math.floor(r() * ds.length)];
  const sai = (ke) => { throw new ViPham("policy", `hạt ${hat} ${ten(policy)}: ${ke}`); };
  const k = (o) => (o ? `${o.row}|${o.col}` : "-");
  const CO_SO = ["price", "fee:1", "date"];
  let so = 100;
  const may = { version: 1, order: ["a", "b", "c", "d"], cells: new Map(), daTra: new Map(), ghi: new Set() };
  for (const row of may.order) for (const col of CO_SO) may.cells.set(`${row}|${col}`, String(++so));
  const loi = loiLib.tao({ order: may.order, cells: may.cells, version: 1, session: "c", policy }), { s, on } = loi;
  const e = { tro: null, dang: null, cho: [], so: new Map(may.cells), ban: 1, order: [...may.order], moi: new Set() };
  const go = new Map(), boQua = new Set(); // số đã gõ → ô; số người gõ tự bỏ hay tự thay
  const khay = []; // số gõ ở chỗ không nhận, chưa được nêu
  let bay = null, soLenh = 0;

  const thay = (o) => e.cho.findLast((c) => c.k === k(o))?.v ?? e.so.get(k(o)) ?? null;
  function chot() {
    const d = e.dang;
    e.dang = null;
    if (!d) return;
    let saw = d.saw;
    if (d.o.col === "date" && policy.secondMove === "replace") {
      const i = e.cho.findLastIndex((c) => c.k === k(d.o));
      if (i >= 0 && !e.cho[i].di) { saw = e.cho[i].saw; boQua.add(e.cho[i].v); e.cho.splice(i, 1); }
    }
    soLenh += 1;
    e.cho.push({ k: k(d.o), v: d.v, saw, di: false });
  }
  function buoc(huong) {
    khay.length = 0; // Enter và mũi tên đi được thì số trong khay được nêu
    chot();
    const o = e.tro;
    if (!o) return;
    const i = o.row === "DUNG" ? e.order.length : e.order.indexOf(o.row);
    let row = e.order[i + huong] ?? (huong > 0 ? "DUNG" : o.row);
    if (huong > 0 && policy.rowInserted === "stop" && e.moi.has(row)) row = "DUNG";
    e.tro = { row, col: o.col };
  }
  function goSo() {
    const v = String(++so), o = e.tro, ngay = o?.col === "date" && o.row !== "DUNG", vao = o && o.row !== "DUNG" && o.col !== "other";
    go.set(v, k(o));
    if (vao) e.dang ??= { o, saw: thay(o), v: "" };
    if (vao && ngay && e.dang.v) boQua.add(e.dang.v); // ô ngày: chữ mới đè chữ đang có trong ô
    if (vao) e.dang.v = ngay ? v : e.dang.v + v;
    else khay.push(v);
    if (ngay) on.input(v); else for (const chu of v) on.digit(chu);
  }
  function mang() {
    if (!bay) return;
    const p = bay;
    bay = null;
    if (p.lost) { on.reply(p.m.id, { lost: true }); return; }
    let dap = may.daTra.get(p.m.id);
    if (!dap) {
      const o = `${p.m.cell.row.id}|${p.m.cell.col}`;
      if ((may.cells.get(o) ?? null) === soTho(p.m.saw)) {
        may.version += 1;
        may.cells.set(o, p.m.value);
        if (may.ghi.has(p.m.value)) sai(`ghi hai lần ${p.m.value}`);
        may.ghi.add(p.m.value);
        dap = { ok: true, version: may.version };
      } else dap = { ok: false, code: "CELL_CHANGED" };
      may.daTra.set(p.m.id, dap);
    }
    if (r() < 0.1) { on.reply(p.m.id, { lost: true }); return; } // đã ghi mà mất trả lời
    on.reply(p.m.id, dap);
    const dau = e.cho.shift();
    if (dap.ok) { if (dap.version > e.ban) { e.ban = dap.version; e.so.set(dau.k, dau.v); } return; }
    e.cho = policy.conflict === "queue" ? [] : e.cho.filter((c) => c.k !== dau.k);
  }
  function gui() {
    const m = bay ? null : on.retry() ?? loi.pump();
    if (!m) return;
    const can = e.cho[0], o = `${m.cell.row.id}|${m.cell.col}`;
    if (!can) sai(`gửi ${m.value} mà không còn số nào phải gửi`);
    if (o !== can.k || m.value !== can.v || soTho(m.saw) !== can.saw) sai(`gửi ${o}=${m.value} (thấy ${soTho(m.saw)}), phải là ${can.k}=${can.v} (thấy ${can.saw})`);
    can.di = true;
    bay = { m, lost: r() < 0.08 };
  }
  function kiem() {
    if (k(s.active) !== k(e.tro)) sai(`con trỏ ${k(s.active)}, phải là ${k(e.tro)}`);
    if (`${k(s.draft?.addr)}=${s.draft?.text ?? ""}` !== `${k(e.dang?.o)}=${e.dang?.v ?? ""}`) sai(`số đang gõ ${k(s.draft?.addr)}=${s.draft?.text}`);
    const co = s.outbox.map((c) => `${k(c.addr)}=${c.value}`).join(), can = e.cho.map((c) => `${c.k}=${c.v}`).join();
    if (co !== can) sai(`hàng đợi [${co}], phải là [${can}]`);
    for (const row of e.order) for (const col of CO_SO) if (loi.shown({ row, col }) !== thay({ row, col })) sai(`${row}|${col} hiện ${loi.shown({ row, col })}`);
  }
  function lam(x) {
    if (x < 0.2) goSo();
    else if (x < 0.3) { buoc(1); on.enter(); }
    else if (x < 0.36) { if (!(policy.arrows === "ignore" && e.dang)) buoc(1); on.down(); }
    else if (x < 0.41) { if (!(policy.arrows === "ignore" && e.dang)) buoc(-1); on.up(); }
    else if (x < 0.53) { const o = { row: chon(e.order), col: chon(["price", "price", "fee:1", "date", "date", "other"]) }; khay.length = 0; chot(); e.tro = o; e.moi.clear(); on.click({ ...o }); }
    else if (x < 0.55) { if (e.dang) boQua.add(e.dang.v); for (const v of khay.splice(0)) boQua.add(v); e.dang = null; on.esc(); }
    else if (x < 0.62) { // bản sổ tới, có khi là bản đã cũ
      const cu = r() < 0.15, v = cu ? e.ban - 1 : may.version;
      if (v >= e.ban) { e.ban = v; e.so = new Map(may.cells); for (const row of may.order) if (!e.order.includes(row)) e.moi.add(row); e.order = [...may.order]; }
      on.snapshot(v, cu ? new Map() : new Map(may.cells), cu ? [] : [...may.order]);
    } else if (x < 0.66) { may.version += 1; may.cells.set(`${chon(may.order)}|${chon(CO_SO)}`, String(++so)); }
    else if (x < 0.69) { const id = `n${++so}`; may.version += 1; may.order.splice(1 + Math.floor(r() * 3), 0, id); for (const col of CO_SO) may.cells.set(`${id}|${col}`, String(++so)); }
    else mang();
  }

  for (let i = 0; i < dai; i += 1) { lam(r()); gui(); kiem(); }
  for (let i = 0; i < 4000 && (bay || s.outbox.length); i += 1) { gui(); mang(); kiem(); }
  if (s.outbox.length) sai("hết mạng tốt mà còn lệnh treo");
  if (s.results.size !== soLenh) sai(`${soLenh} ý định mà ${s.results.size} kết quả`);
  if ([...s.results.values()].filter((x) => x.result === "saved").length !== may.ghi.size) sai("số 'saved' khác số lần máy chủ ghi");
  for (const [v] of go) {
    const con = [...may.ghi, ...boQua].some((w) => w.includes(v)) || s.notices.some((x) => x.value?.includes(v)) || s.draft?.text.includes(v) || s.loose.includes(v);
    if (!con) sai(`số ${v} gõ ở ${go.get(v)} biến mất`);
  }
  return may.ghi.size;
}

test("16 tổ hợp policy, mỗi tổ hợp 4.000 chuỗi: con trỏ, hàng đợi, số đã thấy và kết quả đúng theo giá trị đã chọn", () => {
  for (const policy of TO_HOP) {
    let ghi = 0;
    for (let hat = 1; hat <= 4000; hat += 1) ghi += chayChinhSach(hat, policy);
    assert.ok(ghi > 4000, `${ten(policy)}: chỉ ghi ${ghi} lần`);
  }
});

test("bộ kiểm riêng bắt được lõi làm sai giá trị policy đã chọn", () => {
  const CA = [
    ["queue làm như cell", { conflict: "queue" }, CAI["bo-theo"][0][0], "const caHang = false;"],
    ["stop làm như follow", { rowInserted: "stop" }, "policy.rowInserted === 'stop' && moiChen.has(row)", "false"],
    ["ignore làm như commit", { arrows: "ignore" }, "if (policy.arrows === 'ignore' && s.draft) return;\n        di(-1);", "di(-1);"],
    ["replace làm như hold", { secondMove: "replace" }, "policy.secondMove === 'replace' &&", "false &&"],
  ];
  for (const [loai, doi, tim, thay] of CA) {
    const hong = banHong([[tim, thay]]), policy = { ...HOP_ORACLE, ...doi };
    let bat = false;
    for (let hat = 1; hat <= 2000 && !bat; hat += 1) {
      try { chayChinhSach(hat, policy, hong); } catch (loi) { if (!(loi instanceof ViPham)) throw loi; bat = true; }
    }
    assert.ok(bat, `${loai}: lọt lưới`);
  }
});

// ---- Tình huống viết tay: những điều hai bộ chuỗi trên không sinh ra ----
const O = (row, col = "price") => ({ row, col });
function moi(policy = {}, cells = [["trip:1|price", "1000"]], order = ["trip:1", "trip:2", "trip:3"]) {
  return lib.tao({ order, cells: new Map(cells), version: 5, session: "s", policy: { ...HOP_ORACLE, ...policy }, book: 7 });
}
const go = (loi, o, chu) => { loi.on.click(o); for (const x of chu) loi.on.digit(x); };
const guiHet = (loi) => { const ra = []; for (let m = loi.pump(); m; m = loi.pump()) { ra.push(m); loi.on.reply(m.id, { ok: true, version: loi.s.so.version + 1 }); } return ra; };

test("ý định đúng giao thức: id theo phiên, địa chỉ ô, số đã thấy phân biệt missing, null, value; '0' khác trống", () => {
  const loi = moi({}, [["trip:1|price", "0"], ["trip:1|fee:4", "200000"]]);
  go(loi, O("trip:1"), "5");
  go(loi, O("trip:2"), "6");
  go(loi, O("trip:2", "fee:4"), "7");
  go(loi, O("trip:1", "fee:4"), "8");
  loi.on.enter();
  assert.deepEqual(guiHet(loi).map((m) => [m.id, m.cell, m.op, m.saw, m.value, m.source]), [
    ["s:1", { book: 7, row: { kind: "trip", id: 1 }, col: "price" }, "set", { state: "value", vnd: "0" }, "5", "type"],
    ["s:2", { book: 7, row: { kind: "trip", id: 2 }, col: "price" }, "set", { state: "null" }, "6", "type"],
    ["s:3", { book: 7, row: { kind: "trip", id: 2 }, col: "fee:4" }, "set", { state: "missing" }, "7", "type"],
    ["s:4", { book: 7, row: { kind: "trip", id: 1 }, col: "fee:4" }, "set", { state: "value", vnd: "200000" }, "8", "type"],
  ]);
});

test("số đã thấy chụp ở chữ số đầu và giữ tới lúc gửi lại; dòng sổ gốc mang thêm Thành tiền đang hiện", () => {
  const loi = moi({}, [["legacy:9|price", "1000"], ["legacy:9|counted", "1200"]], ["legacy:9"]);
  go(loi, O("legacy:9"), "2");
  loi.on.snapshot(6, new Map([["legacy:9|price", "3000"], ["legacy:9|counted", "3200"]]), ["legacy:9"]);
  loi.on.digit("5");
  loi.on.enter();
  const dau = loi.pump();
  assert.deepEqual([dau.cell.row, dau.saw, dau.value], [{ kind: "legacy", id: 9 }, { state: "value", vnd: "1000", counted: "1200" }, "25"]);
  loi.on.reply(dau.id, { lost: true });
  assert.equal(loi.pump(), null, "chưa rõ kết quả thì không lệnh nào khác đi");
  assert.deepEqual(loi.on.retry(), dau, "gửi lại cùng id, y nguyên thân lệnh");
});

test("mỗi ý định đúng một kết quả; trả lời trùng hay muộn không đổi gì; mã lạ là refused, NO_CHANGE là same", () => {
  const loi = moi();
  go(loi, O("trip:1"), "2");
  go(loi, O("trip:2"), "3");
  go(loi, O("trip:3"), "4");
  loi.on.enter();
  const a = loi.pump();
  loi.on.reply(a.id, { code: "NO_CHANGE" });
  loi.on.reply(a.id, { ok: true, version: 99 });
  const b = loi.pump();
  loi.on.reply(b.id, { ok: false, code: "MONTH_LOCKED" });
  loi.on.reply(b.id, { lost: true });
  const c = loi.pump();
  loi.on.reply(c.id, { ok: true, version: 6 });
  assert.deepEqual([...loi.s.results], [["s:1", { result: "same" }], ["s:2", { result: "refused", code: "MONTH_LOCKED" }], ["s:3", { result: "saved" }]]);
  assert.equal(loi.s.so.version, 6);
  const cau = loi.s.notices.filter((x) => x.kind === "xung-dot");
  assert.deepEqual(cau.map((x) => [x.addr, x.value, x.result]), [[O("trip:2"), "3", "refused"]]);
  loi.on.dismiss(cau[0]);
  assert.deepEqual(loi.s.notices, []);
});

test("hàng đang đứng bị xóa khỏi sổ: Enter tới ô dừng, không nhảy về hàng đầu", () => {
  const loi = moi();
  go(loi, O("trip:2"), "3");
  loi.on.snapshot(6, new Map(), ["trip:1", "trip:3"]);
  loi.on.enter();
  assert.deepEqual(loi.s.active, O("DUNG"));
  loi.on.digit("4");
  loi.on.enter();
  assert.deepEqual(loi.s.notices.at(-1), { kind: "chua-vao-o", addr: O("DUNG"), value: "4" });
  assert.equal(loi.pump().value, "3");
});

test("chuyến mới chen ngay dưới ô đang đứng: follow đi vào nó, stop dừng và nói ra", () => {
  for (const [rowInserted, toi] of [["follow", "trip:9"], ["stop", "DUNG"]]) {
    const loi = moi({ rowInserted });
    go(loi, O("trip:1"), "2");
    loi.on.snapshot(6, new Map(), ["trip:1", "trip:9", "trip:2", "trip:3"]);
    loi.on.enter();
    assert.deepEqual(loi.s.active, O(toi), rowInserted);
    assert.equal(loi.s.notices.some((x) => x.kind === "dung"), rowInserted === "stop");
  }
});

test("xóa trắng giữ đúng hành vi hiện nay: giá xóa luôn, phí Enter thì xóa, phí rời ô thì chờ hỏi", () => {
  const cells = [["trip:1|price", "1000"], ["trip:1|fee:4", "200000"], ["trip:1|line:8", "300000"]];
  const xoa = (col, roi) => {
    const loi = moi({}, cells);
    loi.on.click(O("trip:1", col));
    loi.on.input("");
    if (roi) loi.on.click(O("trip:2", col)); else loi.on.enter();
    return [guiHet(loi).map((m) => [m.op, m.value]), loi.s.notices.map((x) => x.kind)];
  };
  assert.deepEqual(xoa("price", false), [[["clear", null]], []]);
  assert.deepEqual(xoa("price", true), [[["clear", null]], []]);
  assert.deepEqual(xoa("fee:4", false), [[["clear", null]], []]);
  assert.deepEqual(xoa("fee:4", true), [[], ["cho-hoi"]]);
  assert.deepEqual(xoa("line:8", false), [[["void", null]], []]);
});

test("chữ không phải số tiền chuẩn hóa thì không gửi, nêu đúng ô", () => {
  const loi = moi();
  loi.on.click(O("trip:1"));
  loi.on.input("5x");
  loi.on.enter();
  assert.equal(loi.pump(), null);
  assert.deepEqual(loi.s.notices.map((x) => [x.kind, x.addr, x.value, x.code]), [["xung-dot", O("trip:1"), "5x", "INVALID_AMOUNT"]]);
});

test("đổi ngày lần hai khi lần đầu chưa đi: hold gửi cả hai, replace chỉ gửi lần sau với số đã thấy lúc đầu", () => {
  for (const [secondMove, can, ketQua] of [
    ["hold", [["2027-01-02", "2027-01-01"], ["2027-01-03", "2027-01-02"]], ["saved", "saved"]],
    ["replace", [["2027-01-03", "2027-01-01"]], ["dropped", "saved"]],
  ]) {
    const loi = moi({ secondMove }, [["trip:1|date", "2027-01-01"]]);
    for (const ngay of ["2027-01-02", "2027-01-03"]) { loi.on.click(O("trip:1", "date")); loi.on.input(ngay); loi.on.enter(); }
    assert.deepEqual(guiHet(loi).map((m) => [m.value, m.saw.text]), can, secondMove);
    assert.deepEqual(["s:1", "s:2"].map((id) => loi.s.results.get(id).result), ketQua, secondMove);
  }
});

test("dán: chụp số đã thấy lúc bấm Ghi, dòng trống bỏ qua đúng một hàng, khoản thêm ở ô Khác không mang số đã thấy", () => {
  const loi = moi({}, [["trip:3|price", "30"]]);
  loi.on.paste(O("trip:1"), ["10", "", "40", "50"]);
  loi.on.add("trip:1", "99");
  const ra = guiHet(loi);
  assert.deepEqual(ra.map((m) => [m.cell.row.id, m.cell.col, m.op, m.saw, m.value, m.source]), [
    [1, "price", "set", { state: "null" }, "10", "paste"],
    [3, "price", "set", { state: "value", vnd: "30" }, "40", "paste"],
    [1, "other", "add", undefined, "99", "type"],
  ]);
  assert.equal("saw" in ra[2], false);
  assert.deepEqual(loi.s.notices, [{ kind: "chua-vao-o", addr: O("DUNG"), value: "50" }]);
});
