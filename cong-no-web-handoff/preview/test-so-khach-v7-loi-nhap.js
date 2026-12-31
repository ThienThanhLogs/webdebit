// Lõi nhập liệu thật (so-khach-v7-loi-nhap.js, giao thức specs/so-khach-loi-nhap.md) chạy qua đúng bộ chuỗi của mô hình (scripts/kiem-nhap-lieu/thu-mo-hinh.js)
// và hai ca đổi chuyến (doi-chuyen.js). Oracle đó đi với conflict 'cell', arrows 'commit', không đổi ngày; các giá trị còn lại có bộ kiểm riêng ở dưới.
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
const doiChuyen = require(path.join(BO, "doi-chuyen.js"));
const lib = require("./so-khach-v7-loi-nhap.js");
const NGUON = fs.readFileSync(path.join(__dirname, "so-khach-v7-loi-nhap.js"), "utf8").replace(/\r\n/g, "\n");
const NGUON_MO_HINH = fs.readFileSync(path.join(__dirname, "test-nhap-lieu-kiem.js"), "utf8").replace(/\r\n/g, "\n");

const SO_CHUOI = Number(process.env.LOI_NHAP_CHUOI) || 4000;
const COT = { gia: "price", phi: "fee:1", khac: "other", them: "other" };
const HOP_ORACLE = { conflict: "cell", arrows: "commit", secondMove: "hold" };
const TO_HOP = [];
for (const conflict of ["cell", "queue"]) for (const arrows of ["commit", "ignore"]) for (const secondMove of ["hold", "replace"]) TO_HOP.push({ conflict, arrows, secondMove });
const ten = (p) => Object.values(p).join("/");
const KHONG_HOI = () => null;

// Đổi ý định đúng giao thức của lõi thật sang lời của oracle: ô theo khóa hàng, số đã thấy là chuỗi hay null.
const soTho = (saw) => (saw.state === "value" ? saw.vnd ?? saw.text : null);
const noi = (loiLib = lib, policy = HOP_ORACLE) => (dau) => {
  const loi = loiLib.tao({ ...dau, session: "t", policy, hoi: KHONG_HOI });
  const doi = (m) => m && { id: m.id, addr: { row: String(m.cell.row.id), col: m.cell.col }, saw: m.saw && soTho(m.saw), value: m.value, add: m.op === "add", blind: m.op !== "add" && !m.saw };
  const pump = loi.pump, retry = loi.on.retry;
  loi.pump = () => doi(pump());
  loi.on.retry = () => doi(retry());
  return loi;
};
const chay = (hat, tao) => chayChuoi(hat, "", 60, tao, COT);
function chuoiDo(tao, soHat) {
  const hong = [];
  let ghi = 0;
  for (let hat = 1; hat <= soHat; hat += 1) {
    try { ghi += chay(hat, tao); } catch (loi) { if (!(loi instanceof ViPham)) throw loi; hong.push({ hat, luat: loi.luat, ke: loi.message }); }
  }
  return { ghi, hong };
}
const biBat = (tao) => new Set(chuoiDo(tao, 300).hong.map((x) => x.luat));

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
// Giao thức mục 3 bảo gỡ câu báo cũ khi gõ lại lưu được; chuẩn riêng hiện coi việc đó là mất số (I2). Bản "giữ câu" tắt đúng việc gỡ đó, để
// phần còn lại của lõi vẫn được kiểm và lỗi cài không "bị bắt" nhờ một cái đỏ có sẵn.
const GIU_CAU = ["if (c.op !== 'add') goCau(c);", ""];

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

test("policy còn đúng ba khóa, không có mặc định; rowInserted đã chốt nên là khóa lạ; thiếu hàm hoi thì ném lỗi", () => {
  const dau = { order: ["trip:1"], cells: new Map(), version: 1, session: "p", hoi: KHONG_HOI };
  assert.doesNotThrow(() => lib.tao({ ...dau, policy: HOP_ORACLE }));
  assert.throws(() => lib.tao(dau), /policy/);
  for (const khoa of Object.keys(HOP_ORACLE)) {
    const thieu = { ...HOP_ORACLE };
    delete thieu[khoa];
    assert.throws(() => lib.tao({ ...dau, policy: thieu }), new RegExp(khoa));
    assert.throws(() => lib.tao({ ...dau, policy: { ...HOP_ORACLE, [khoa]: "khac" } }), new RegExp(khoa));
  }
  for (const la of ["rowInserted", "them"]) assert.throws(() => lib.tao({ ...dau, policy: { ...HOP_ORACLE, [la]: "stop" } }), new RegExp(la));
  assert.throws(() => lib.tao({ ...dau, session: "", policy: HOP_ORACLE }), /phiên/);
  assert.throws(() => lib.tao({ ...dau, hoi: undefined, policy: HOP_ORACLE }), /hoi/);
});

// ---- Oracle của mô hình ----
for (const secondMove of ["hold", "replace"]) {
  const policy = { ...HOP_ORACLE, secondMove };
  test(`lõi thật, ${ten(policy)}: ${SO_CHUOI.toLocaleString("vi-VN")} chuỗi của oracle, không bất biến nào bị phạm`, () => {
    const { ghi, hong } = chuoiDo(noi(lib, policy), SO_CHUOI);
    if (hong.length) {
      const giu = noi(banHong([GIU_CAU]), policy);
      const doGoCau = hong.filter((x) => { try { chay(x.hat, giu); return true; } catch (loi) { if (!(loi instanceof ViPham)) throw loi; return false; } });
      const luat = [...new Set(hong.map((x) => x.luat))].join(", ");
      assert.fail(`${hong.length}/${SO_CHUOI} chuỗi đỏ (${luat}); ${doGoCau.length} chuỗi xanh khi giữ câu báo. Ví dụ: ${hong[0].ke}`);
    }
    assert.ok(ghi > SO_CHUOI * 5, `chỉ ghi ${ghi} lần: chuỗi không còn thử gì`);
  });
  test(`lõi thật giữ câu báo, ${ten(policy)}: phần còn lại không phạm bất biến nào`, () => {
    const { ghi, hong } = chuoiDo(noi(banHong([GIU_CAU]), policy), SO_CHUOI);
    assert.deepEqual(hong.slice(0, 3), []);
    assert.ok(ghi > SO_CHUOI * 5, `chỉ ghi ${ghi} lần: chuỗi không còn thử gì`);
  });
}

const CAI = {
  "mat-con-tro": [["      snapshot(v, moiCells, moiOrder, conHang = moiOrder) {\n", "      snapshot(v, moiCells, moiOrder, conHang = moiOrder) {\n        s.active = null;\n"], ["      digit(chu) {\n", "      digit(chu) {\n        if (!s.active) return;\n"]],
  "mui-ten-bi-nuot": [["if (policy.arrows === 'ignore' && s.draft) return;\n        di(1);", "if (s.draft) return;\n        di(1);"]],
  "o-diec": [["      digit(chu) {\n", "      digit(chu) {\n        if (s.active && !nhanSo(s.active)) return;\n"]],
  "hop-nuot-so": [["      digit(chu) {\n", "      digit(chu) {\n        if (s.dialog) return;\n"], ["if (s.dialog) { s.dialog = false; return; }", "if (s.dialog) { s.dialog = false; s.active = { row: s.order[0], col: 'fee:1' }; return; }"]],
  "so-chui-duoi-hop": [["      digit(chu) {\n", "      digit(chu) {\n        s.dialog = false;\n"]],
  "nhap-theo-vi-tri": [["      snapshot(v, moiCells, moiOrder, conHang = moiOrder) {\n", "      snapshot(v, moiCells, moiOrder, conHang = moiOrder) {\n        if (s.draft) s.draft.addr = { row: moiOrder[0], col: s.draft.addr.col };\n"]],
  "ve-de-nhap": [["      snapshot(v, moiCells, moiOrder, conHang = moiOrder) {\n", "      snapshot(v, moiCells, moiOrder, conHang = moiOrder) {\n        if (s.draft) s.draft.text = '';\n"]],
  "nhan-ban-cu": [["if (v < s.so.version) return;", ""]],
  "so-luc-gui": [["if (c.saw) y.saw = c.saw;", "if (c.saw) y.saw = thanhDaThay(c.addr, soTrongSo(c.addr));"]],
  "khong-so": [["if (c.saw) y.saw = c.saw;", ""]],
  "bao-som": [["if (r.lost) { c.state = 'unsure'; return; }", "if (r.lost) { c.state = 'unsure'; s.saved.add(id); return; }"]],
  "bao-tat-som": [["if (r.ok) s.saved.add(id);", "if (r.ok) s.saved.add(id);\n          s.notices = [];"]],
  "bo-ca-hang": [["chuaLuu(c, code === 'CELL_CHANGED' ? 'conflict' : 'refused', code);\n", "chuaLuu(c, code === 'CELL_CHANGED' ? 'conflict' : 'refused', code);\n        s.outbox = [];\n"]],
  "bo-theo": [["const caHang = policy.conflict === 'queue';", "const caHang = true;"]],
  "khoa-moi": [["c.state = 'sent';\n        return goi(c);\n      },", "c.state = 'sent';\n        c.id = `${session}:${n += 1}`;\n        return goi(c);\n      },"]],
  "tra-loi-cu-de": [["if (r.version > s.so.version) {", "if (r.ok) {"]],
  // Chín lỗi của luật dừng (NHAP-LIEU-01 (11)).
  "di-theo-dong-moi": [["return man === can ? { row: man, col: o.col } : null;", "return { row: man, col: o.col };"], ["if (s.tuMay && ke(s.moc, o.row, -s.huong) !== ke(s.order, o.row, -s.huong)) dung();", ""]],
  "di-theo-ma": [["return man === can ? { row: man, col: o.col } : null;", "if (s.order.includes(can)) return { row: can, col: o.col };\n      return man === can ? { row: man, col: o.col } : null;"], ["if (s.tuMay && ke(s.moc, o.row, -s.huong) !== ke(s.order, o.row, -s.huong)) dung();", ""]],
  "moc-luc-go": [["s.draft ??= { addr: s.active, saw: daThay(s.active), text: '' };\n        s.draft.khay = false;", "if (!s.draft) s.moc = [...s.order];\n        s.draft ??= { addr: s.active, saw: daThay(s.active), text: '' };\n        s.draft.khay = false;"]],
  "dung-khi-ve-lai": [["if (s.tuMay && ke(s.moc, o.row, -s.huong) !== ke(s.order, o.row, -s.huong)) dung();", "if (s.tuMay) dung();"]],
  "duoi-so-dang-go": [["if (s.tuMay && ke(s.moc, o.row, -s.huong) !== ke(s.order, o.row, -s.huong)) dung();", "const lech = ke(s.moc, o.row, -s.huong) !== ke(s.order, o.row, -s.huong);\n      if (s.tuMay && lech) dung();\n      else if (lech && s.draft) { const d = s.draft; s.draft = null; dung(); vaoKhay(d.text); }"]],
  "bam-la-ghi": [["const theo = s.draft?.khay ? traKhay() : s.cho?.[0];", "const theo = s.draft?.khay ? null : s.cho?.[0];"]],
  "noi-so": [["if (s.draft?.khay) traKhay();   // vừa đặt số từ khay rồi gõ thẳng", ""]],
  "quen-so-khay": [["if (theo && nhanSo(o)) dat(theo);", "if (theo && nhanSo(o)) s.notices = s.notices.filter(x => x !== theo);"]],
  "cat-doi-so": [["else if (d) s.loose = d.text;   // đang gõ dở thì gõ tiếp ở khay", "else if (d) vaoKhay(d.text);"]],
};

test("mỗi lỗi cài của LOI_CAI, cài vào lõi thật, đều bị oracle bắt", () => {
  assert.deepEqual(Object.keys(CAI).sort(), [...LOI_CAI].sort(), "mỗi lỗi của mô hình phải có chỗ cài ở lõi thật");
  const lot = Object.entries(CAI).filter(([, sua]) => !biBat(noi(banHong([GIU_CAU, ...sua]))).size).map(([loai]) => loai);
  assert.deepEqual(lot, [], "lỗi cài lọt lưới");
});

test("các lõi sai mà tự nhất quán, bọc quanh lõi thật, vẫn bị bắt đúng bất biến", () => {
  // Lấy đúng danh sách đang canh mô hình, để thêm lõi sai ở đó thì lõi thật cũng bị thử.
  const dau = NGUON_MO_HINH.indexOf("const vietLai ="), cuoi = NGUON_MO_HINH.indexOf("\n];\n", dau);
  assert.ok(dau > 0 && cuoi > dau, "không còn thấy LOI_NHAT_QUAN ở test-nhap-lieu-kiem.js");
  const nen = noi(banHong([GIU_CAU]));
  const ds = new Function("taoLoi", `${NGUON_MO_HINH.slice(dau, cuoi + 4)}\nreturn LOI_NHAT_QUAN;`)(nen);
  assert.ok(ds.length >= 11);
  for (const [loai, luat, lam] of ds) {
    const bat = biBat((x) => { const loi = nen(x); lam(loi, loi.on, loi.s); return loi; });
    assert.ok(luat.every((l) => bat.has(l)), `${loai}: chờ ${luat}, bắt được ${[...bat].join(", ") || "không gì"}`);
  }
});

// ---- Hai ca bắt buộc của doi-chuyen.js: chạy đúng đoạn test đang canh mô hình, thay mô hình bằng lõi thật ----
{
  const dau = NGUON_MO_HINH.indexOf("for (const [doi, moi] of Object.entries(doiChuyen.DOI))"), cuoi = NGUON_MO_HINH.indexOf('test("tờ giấy và bộ sinh');
  assert.ok(dau > 0 && cuoi > dau, "không còn thấy các ca đổi chuyến ở test-nhap-lieu-kiem.js");
  // doi-chuyen.js nhận tên cột giá từ người gọi: lõi thật gọi nó là 'price'.
  const chuyenCot = { ...doiChuyen, phien: (tao) => {
    const p = doiChuyen.phien(tao, "price");
    const doiTen = (o) => (o && o.col === "gia" ? { ...o, col: "price" } : o);
    const click = p.on.click;
    p.on.click = (o) => click(doiTen(o));
    return new Proxy(p, { get: (t, k) => {
      if (k === "tro") return t.tro?.replace("|price", "|gia") ?? null;
      if (k === "dangGo") return t.dangGo && { ...t.dangGo, o: t.dangGo.o.replace("|price", "|gia") };
      if (k === "ghi") return t.ghi.map((x) => ({ ...x, o: x.o.replace("|price", "|gia") }));
      return Reflect.get(t, k);
    } });
  } };
  new Function("test", "assert", "doiChuyen", "taoLoi", NGUON_MO_HINH.slice(dau, cuoi))((tenCa, viec) => test(`lõi thật: ${tenCa}`, viec), assert, chuyenCot, noi());
}

// ---- Bộ kiểm riêng cho cả 8 tổ hợp policy ----
// Kỳ vọng (e) chỉ tính từ phím đã bấm và gói tin đã tới, không hỏi lõi. Có chuyến chen vào giữa chừng nên gồm cả luật dừng ở mục 6 và việc gỡ câu ở mục 3.
function chayChinhSach(hat, policy, loiLib = lib, dai = 60) {
  const r = ngauNhien(hat), chon = (ds) => ds[Math.floor(r() * ds.length)];
  const sai = (ke2) => { throw new ViPham("policy", `hạt ${hat} ${ten(policy)}: ${ke2}`); };
  const k = (o) => (o ? `${o.row}|${o.col}` : "-");
  const ke = (ds, row, h) => (row === "DUNG" ? (h < 0 ? ds.at(-1) : "DUNG") : ds[ds.indexOf(row) + h] ?? (h > 0 ? "DUNG" : row));
  const nhan = (o) => Boolean(o) && o.row !== "DUNG" && o.col !== "other" && o.col !== "date";
  const CO_SO = ["price", "fee:1", "date"];
  let so = 100, thu = 0;
  const may = { version: 1, order: ["a", "b", "c", "d"], cells: new Map(), daTra: new Map(), ghi: new Set() };
  for (const row of may.order) for (const col of CO_SO) may.cells.set(`${row}|${col}`, String(++so));
  const loi = loiLib.tao({ order: may.order, cells: may.cells, version: 1, session: "c", policy, hoi: KHONG_HOI }), { s, on } = loi;
  // may2: con trỏ do máy đưa tới, chưa gõ gì. run: các số ở khay của lượt đang dừng.
  const e = { tro: null, dang: null, cho: [], so: new Map(may.cells), ban: 1, order: [...may.order], moc: [...may.order], may: false, huong: 1, run: null, bao: [] };
  const go = new Map(), boQua = new Set(); // số đã gõ → ô; số người gõ tự bỏ hay tự thay
  const khay = []; // số gõ ở chỗ không nhận, chưa thành một mục
  let bay = null, soLenh = 0;

  const thay = (o) => e.cho.findLast((c) => c.k === k(o))?.v ?? e.so.get(k(o)) ?? null;
  const don = () => { if (khay.length) e.run?.push(khay.join("")); khay.length = 0; };
  const dung = () => { e.tro = null; e.run ??= []; };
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
    e.cho.push({ k: k(d.o), v: d.v, saw, di: false, at: ++thu });
  }
  function buoc(huong) {
    don();
    chot();
    const o = e.tro;
    if (!o || (o.row === "DUNG" && huong > 0)) return;
    const man = ke(e.order, o.row, huong);
    if (man !== ke(e.moc, o.row, huong)) { dung(); return; }
    if (man === o.row) return; // ↑ ở hàng đầu: không đi đâu, ô vẫn như trước
    e.tro = { row: man, col: o.col };
    e.may = true;
    e.huong = huong;
  }
  function bam(o) {
    don();
    let theo = e.run?.[0];
    if (e.dang?.khay) { theo = e.dang.v; e.dang = null; }
    chot();
    e.run = null;
    e.tro = o;
    e.may = false;
    e.moc = [...e.order];
    if (theo && nhan(o)) e.dang = { o, saw: thay(o), v: theo, khay: true };
  }
  function goSo() {
    const v = String(++so), o = e.tro, ngay = o?.col === "date" && o.row !== "DUNG", vao = ngay || nhan(o);
    go.set(v, k(o));
    if (vao) {
      if (e.dang?.khay) e.dang = null; // số từ khay về lại khay
      e.dang ??= { o, saw: thay(o), v: "" };
      if (ngay && e.dang.v) boQua.add(e.dang.v); // ô ngày: chữ mới đè chữ đang có trong ô
      e.dang.v = ngay ? v : e.dang.v + v;
      e.may = false;
    } else khay.push(v);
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
    if (dap.ok) {
      e.bao = e.bao.filter((x) => !(x.k === dau.k && x.at < dau.at) || (boQua.add(x.v), false)); // gõ lại lưu được: gỡ câu của số gõ trước ở đúng ô
      if (dap.version > e.ban) { e.ban = dap.version; e.so.set(dau.k, dau.v); }
      return;
    }
    const caHang = policy.conflict === "queue";
    e.bao.push(dau, ...e.cho.filter((c) => caHang || c.k === dau.k));
    e.cho = caHang ? [] : e.cho.filter((c) => c.k !== dau.k);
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
    const cau = s.notices.filter((x) => x.kind === "xung-dot").map((x) => x.value).sort().join(), phai = e.bao.map((x) => x.v).sort().join();
    if (cau !== phai) sai(`câu báo [${cau}], phải là [${phai}]`);
    for (const row of e.order) for (const col of CO_SO) if (loi.shown({ row, col }) !== thay({ row, col })) sai(`${row}|${col} hiện ${loi.shown({ row, col })}`);
  }
  function lam(x) {
    if (x < 0.2) goSo();
    else if (x < 0.3) { buoc(1); on.enter(); }
    else if (x < 0.36) { if (!(policy.arrows === "ignore" && e.dang)) buoc(1); on.down(); }
    else if (x < 0.41) { if (!(policy.arrows === "ignore" && e.dang)) buoc(-1); on.up(); }
    else if (x < 0.53) { const o = { row: chon(e.order), col: chon(["price", "price", "fee:1", "date", "date", "other"]) }; bam(o); on.click({ ...o }); }
    else if (x < 0.55) { if (e.dang && !e.dang.khay) boQua.add(e.dang.v); for (const v of khay.splice(0)) boQua.add(v); e.dang = null; on.esc(); }
    else if (x < 0.62) { // bản sổ tới, có khi là bản đã cũ
      const cu = r() < 0.15, v = cu ? e.ban - 1 : may.version;
      if (v >= e.ban) {
        e.ban = v; e.so = new Map(may.cells); e.order = [...may.order];
        const o = e.tro;
        if (o && o.row !== "DUNG" && e.may && ke(e.moc, o.row, -e.huong) !== ke(e.order, o.row, -e.huong)) dung();
      }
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

test("8 tổ hợp policy, mỗi tổ hợp 4.000 chuỗi: con trỏ, hàng đợi, số đã thấy, câu báo và kết quả đúng theo giá trị đã chọn", () => {
  for (const policy of TO_HOP) {
    let ghi = 0;
    for (let hat = 1; hat <= 4000; hat += 1) ghi += chayChinhSach(hat, policy);
    assert.ok(ghi > 4000, `${ten(policy)}: chỉ ghi ${ghi} lần`);
  }
});

test("bộ kiểm riêng bắt được lõi làm sai giá trị policy đã chọn", () => {
  const CA = [
    ["queue làm như cell", { conflict: "queue" }, "const caHang = policy.conflict === 'queue';", "const caHang = false;"],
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

// ---- Tình huống viết tay ----
const O = (row, col = "price") => ({ row, col });
function moi({ policy = {}, cells = [["trip:1|price", "1000"]], order = ["trip:1", "trip:2", "trip:3"], hoi = KHONG_HOI } = {}) {
  return lib.tao({ order, cells: new Map(cells), version: 5, session: "s", policy: { ...HOP_ORACLE, ...policy }, hoi, book: 7 });
}
const go = (loi, o, chu) => { loi.on.click(o); for (const x of chu) loi.on.digit(x); };
const guiHet = (loi) => { const ra = []; for (let m = loi.pump(); m; m = loi.pump()) { ra.push(m); loi.on.reply(m.id, { ok: true, version: loi.s.so.version + 1 }); } return ra; };
const cau = (loi) => loi.s.notices.map((x) => [x.kind, x.value]);
const ketQua = (loi, id) => loi.s.results.get(id);

test("ý định đúng giao thức: id theo phiên, địa chỉ ô, số đã thấy phân biệt missing, null, value; '0' khác trống", () => {
  const loi = moi({ cells: [["trip:1|price", "0"], ["trip:1|fee:4", "200000"]] });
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
  const loi = moi({ cells: [["legacy:9|price", "1000"], ["legacy:9|counted", "1200"]], order: ["legacy:9"] });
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
  assert.deepEqual(loi.s.notices.map((x) => [x.kind, x.addr, x.value, x.result]), [["xung-dot", O("trip:2"), "3", "refused"]]);
  loi.on.dismiss(loi.s.notices[0]);
  assert.deepEqual(loi.s.notices, []);
});

test("mục 3: gõ lại lưu được chỉ gỡ câu của số gõ trước nó ở đúng ô; số gõ sau bị chặn ở màn và khoản cộng thêm không gỡ", () => {
  const loi = moi();
  const chan = (o, chu) => { loi.on.click(o); loi.on.input(chu); loi.on.enter(); };
  chan(O("trip:1"), "1x");
  chan(O("trip:2"), "2x");
  go(loi, O("trip:1"), "5");
  loi.on.enter();
  chan(O("trip:1"), "3x");
  loi.on.add("trip:1", "9");
  assert.deepEqual(cau(loi), [["xung-dot", "1x"], ["xung-dot", "2x"], ["xung-dot", "3x"]]);
  const a = loi.pump();
  loi.on.reply(a.id, { ok: true, version: 6 });
  assert.deepEqual(cau(loi), [["xung-dot", "2x"], ["xung-dot", "3x"]]);
  guiHet(loi);
  assert.deepEqual(cau(loi), [["xung-dot", "2x"], ["xung-dot", "3x"]], "khoản cộng thêm không gỡ câu nào");
  go(loi, O("trip:1"), "8");
  loi.on.enter();
  guiHet(loi);
  assert.deepEqual(cau(loi), [["xung-dot", "2x"]]);
});

test("hàng đang đứng bị xóa khỏi sổ: con trỏ không ở ô nào, số gõ tiếp nằm ở khay, không nhảy về hàng đầu", () => {
  const loi = moi();
  go(loi, O("trip:2"), "3");
  loi.on.snapshot(6, new Map(), ["trip:1", "trip:3"]);
  assert.equal(loi.s.active, null);
  loi.on.enter();
  loi.on.digit("4");
  loi.on.enter();
  assert.deepEqual(cau(loi), [["chua-vao-o", "3"], ["chua-vao-o", "4"]]);
  assert.equal(loi.pump(), null);
});

test("khay: bỏ bằng × thì lần bấm chọn ô đặt số kế của lượt dừng; bấm ra chỗ trống không phải chọn ô", () => {
  const loi = moi();
  go(loi, O("trip:1"), "2");
  loi.on.enter();
  loi.on.snapshot(6, new Map(), ["trip:1", "trip:9", "trip:2", "trip:3"]);
  assert.equal(loi.s.active, null, "chuyến chen vào chỗ chưa gõ gì");
  for (const x of ["4", "5"]) { loi.on.digit(x); loi.on.enter(); }
  loi.on.dismiss(loi.s.notices[0]);
  loi.on.click(null);
  loi.on.click(O("trip:2"));
  assert.deepEqual([loi.s.draft.text, loi.s.draft.addr], ["5", O("trip:2")]);
  assert.deepEqual(cau(loi), []);
});

test("mũi tên lên cũng theo mốc: chuyến chen vào phía vừa đi tới thì dừng", () => {
  const loi = moi();
  loi.on.click(O("trip:3"));
  loi.on.up();
  assert.deepEqual(loi.s.active, O("trip:2"));
  loi.on.snapshot(6, new Map(), ["trip:1", "trip:2", "trip:9", "trip:3"]);
  assert.equal(loi.s.active, null);
});

test("xóa trắng giữ đúng hành vi hiện nay: giá xóa luôn, phí Enter thì xóa, phí rời ô thì chờ hỏi", () => {
  const cells = [["trip:1|price", "1000"], ["trip:1|fee:4", "200000"], ["trip:1|line:8", "300000"]];
  const hoi = (y) => (y.op === "clear" && y.cell.col.startsWith("fee:") ? "FEE_CLEAR" : null);
  const xoa = (col, roi) => {
    const loi = moi({ cells, hoi });
    loi.on.click(O("trip:1", col));
    loi.on.input("");
    if (roi) loi.on.click(O("trip:2", col)); else loi.on.enter();
    return [guiHet(loi).map((m) => [m.op, m.value]), loi.s.outbox.map((c) => [c.state, c.code])];
  };
  assert.deepEqual(xoa("price", false), [[["clear", null]], []]);
  assert.deepEqual(xoa("price", true), [[["clear", null]], []]);
  assert.deepEqual(xoa("fee:4", false), [[["clear", null]], []]);
  assert.deepEqual(xoa("fee:4", true), [[], [["ask", "FEE_CLEAR"]]]);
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
  for (const [secondMove, can, kq] of [
    ["hold", [["2027-01-02", "2027-01-01"], ["2027-01-03", "2027-01-02"]], ["saved", "saved"]],
    ["replace", [["2027-01-03", "2027-01-01"]], ["dropped", "saved"]],
  ]) {
    const loi = moi({ policy: { secondMove }, cells: [["trip:1|date", "2027-01-01"]] });
    for (const ngay of ["2027-01-02", "2027-01-03"]) { loi.on.click(O("trip:1", "date")); loi.on.input(ngay); loi.on.enter(); }
    assert.deepEqual(guiHet(loi).map((m) => [m.value, m.saw.text]), can, secondMove);
    assert.deepEqual(["s:1", "s:2"].map((id) => ketQua(loi, id).result), kq, secondMove);
  }
});

test("dán: chụp số đã thấy lúc bấm Ghi, dòng trống bỏ qua đúng một hàng, khoản thêm ở ô Khác không mang số đã thấy", () => {
  const loi = moi({ cells: [["trip:3|price", "30"]] });
  loi.on.paste(O("trip:1"), ["10", "", "40", "50"]);
  loi.on.add("trip:1", "99");
  const ra = guiHet(loi);
  assert.deepEqual(ra.map((m) => [m.cell.row.id, m.cell.col, m.op, m.saw, m.value, m.source]), [
    [1, "price", "set", { state: "null" }, "10", "paste"],
    [3, "price", "set", { state: "value", vnd: "30" }, "40", "paste"],
    [1, "other", "add", undefined, "99", "type"],
  ]);
  assert.equal("saw" in ra[2], false);
  assert.deepEqual(cau(loi), [["chua-vao-o", "50"]]);
});

// ---- Mục 7: số chờ hỏi tại ô. Người gọi quyết số nào phải hỏi. ----
const HOI = (y) => {
  if (y.cell.row.kind === "legacy" && y.cell.col.startsWith("fee:")) return "COUNTED_CHANGES";
  if (y.cell.col === "price" && y.value === "45") return "PRICE_ODD";
  return y.op === "clear" && y.cell.col.startsWith("fee:") ? "FEE_CLEAR" : null;
};
const BON = ["trip:1", "trip:2", "trip:3", "trip:4"];
// Gõ giá lạ ở chuyến 1 rồi Enter: số chờ ở chuyến 1, con trỏ ở chuyến 2.
function cho45(them = {}) {
  const loi = moi({ order: BON, cells: [["trip:1|price", "1000"]], hoi: HOI, ...them });
  go(loi, O("trip:1"), "45");
  loi.on.enter();
  return loi;
}

test("mục 7: hoi trả mã lạ thì ném lỗi", () => {
  const loi = moi({ hoi: () => "LA" });
  go(loi, O("trip:1"), "2");
  assert.throws(() => loi.on.enter(), /hoi/);
});

test("mục 7: số chờ chưa phải lệnh, ô vẫn hiện nó, con trỏ đi tiếp, lệnh sau không đợi nó; chỉ answer là đồng ý", () => {
  const loi = cho45();
  assert.deepEqual([loi.s.active, loi.pump(), loi.shown(O("trip:1")), loi.s.outbox[0].code], [O("trip:2"), null, "45", "PRICE_ODD"]);
  for (const x of "50") loi.on.digit(x);
  loi.on.enter();
  assert.deepEqual(guiHet(loi).map((m) => m.value), ["50"]);
  loi.on.answer(true);   // con trỏ không đứng ở ô đang chờ
  assert.equal(loi.pump(), null);
  loi.on.click(O("trip:1"));
  loi.on.enter();
  loi.on.click(O("trip:1"));
  loi.on.esc();
  assert.deepEqual([loi.pump(), loi.shown(O("trip:1"))], [null, "45"]);
});

test("mục 7: đồng ý thì gửi đúng id và số đã thấy rồi về chỗ cũ; từ chối thì ô về số của sổ", () => {
  const dongY = cho45();
  dongY.on.click(O("trip:1"));
  dongY.on.answer(true);
  assert.deepEqual(dongY.s.active, O("trip:2"));
  assert.deepEqual(guiHet(dongY).map((m) => [m.id, m.saw, m.value]), [["s:1", { state: "value", vnd: "1000" }, "45"]]);
  const tuChoi = cho45();
  tuChoi.on.click(O("trip:1"));
  tuChoi.on.answer(false);
  assert.deepEqual([tuChoi.s.active, tuChoi.shown(O("trip:1")), ketQua(tuChoi, "s:1")], [O("trip:2"), "1000", { result: "dropped", code: "DECLINED" }]);
});

test("mục 7: gõ số khác thì thế chỗ với số đã thấy cũ, không câu báo; gõ đúng số sổ hay xóa trắng giá đang chờ là thôi chờ", () => {
  const khac = cho45();
  khac.on.click(O("trip:1"));
  for (const x of "77") khac.on.digit(x);
  khac.on.enter();
  assert.deepEqual([khac.s.active, ketQua(khac, "s:1"), khac.s.notices], [O("trip:2"), { result: "dropped", code: "REPLACED" }, []]);
  assert.deepEqual(guiHet(khac).map((m) => [m.saw.vnd, m.value]), [["1000", "77"]]);
  for (const chu of ["1000", ""]) {
    const loi = cho45();
    loi.on.click(O("trip:1"));
    loi.on.input(chu);
    loi.on.enter();
    assert.deepEqual([loi.pump(), loi.shown(O("trip:1")), loi.s.outbox.length, ketQua(loi, "s:1").result], [null, "1000", 0, "dropped"], `chữ "${chu}"`);
  }
});

test("mục 7: trả lời xong về chỗ cũ với mốc cũ; chỗ đó không còn chắc thì dừng", () => {
  const moc = cho45();
  moc.on.click(O("trip:1"));
  moc.on.snapshot(6, new Map([["trip:1|price", "1000"]]), ["trip:1", "trip:2", "trip:9", "trip:3", "trip:4"]);
  moc.on.esc();
  assert.deepEqual(moc.s.active, O("trip:2"));
  moc.on.enter();
  assert.equal(moc.s.active, null, "hàng kế của chuyến 2 không còn là chuyến 3 như lúc chọn");
  const dung = cho45();
  dung.on.click(O("trip:1"));
  dung.on.snapshot(6, new Map([["trip:1|price", "1000"]]), ["trip:1", "trip:9", "trip:2", "trip:3", "trip:4"]);
  dung.on.answer(false);
  assert.equal(dung.s.active, null, "hàng trên chuyến 2 không còn là chuyến 1");
});

test("mục 7: rời ô vừa gõ bằng cách bấm vào ô đang chờ thì về ô kế của nó, không về đúng ô vừa gõ", () => {
  const loi = cho45();
  for (const x of "50") loi.on.digit(x);
  loi.on.click(O("trip:1"));
  loi.on.answer(true);
  assert.deepEqual(loi.s.active, O("trip:3"));
});

test("mục 7: người khác đổi đúng ô hay xóa chuyến thì thôi chờ và còn câu giữ số; sổ đã có đúng số đó thì thôi chờ im", () => {
  for (const [ten2, cells, order, kq, cauBao] of [
    ["đổi số", [["trip:1|price", "2000"]], BON, { result: "conflict", code: "CELL_CHANGED" }, [["xung-dot", "45"]]],
    ["xóa chuyến", [], BON.slice(1), { result: "conflict", code: "ROW_GONE" }, [["xung-dot", "45"]]],
    ["đã có đúng số", [["trip:1|price", "45"]], BON, { result: "same" }, []],
  ]) {
    const loi = cho45();
    loi.on.snapshot(6, new Map(cells), order);
    assert.deepEqual([ketQua(loi, "s:1"), cau(loi), loi.s.outbox.length], [kq, cauBao, 0], ten2);
  }
  const an = cho45();
  an.on.snapshot(6, new Map([["trip:1|price", "1000"]]), BON.slice(1), BON);   // chỉ không còn hiện (đổi tháng), chuyến vẫn còn trong sổ
  assert.equal(an.s.outbox.length, 1);
});

test("mục 7: COUNTED_CHANGES lấy Thành tiền lúc câu hỏi mở", () => {
  const cells = [["legacy:9|fee:4", "200"], ["legacy:9|counted", "1200"]];
  const loi = moi({ cells, order: ["legacy:9", "legacy:10"], hoi: HOI });
  go(loi, O("legacy:9", "fee:4"), "300");
  loi.on.enter();
  loi.on.snapshot(6, new Map([["legacy:9|fee:4", "200"], ["legacy:9|counted", "1500"]]), ["legacy:9", "legacy:10"]);
  loi.on.click(O("legacy:9", "fee:4"));
  loi.on.answer(true);
  assert.deepEqual(loi.pump().saw, { state: "value", vnd: "200", counted: "1500" });
});

test("mục 7: không phím nào khác answer(true) là đồng ý, qua 4.000 chuỗi ngẫu nhiên", () => {
  let daHoi = 0, daDongY = 0;
  for (let hat = 1; hat <= 4000; hat += 1) {
    const r = ngauNhien(hat), chon = (ds) => ds[Math.floor(r() * ds.length)];
    const loi = moi({ order: BON, cells: [], hoi: (y) => (y.value?.endsWith("7") ? "PRICE_ODD" : null) }), dongY = new Set();
    for (let i = 0; i < 60; i += 1) {
      const x = r();
      if (x < 0.3) loi.on.digit(chon(["1", "2", "7"]));
      else if (x < 0.45) loi.on.enter();
      else if (x < 0.5) loi.on.down();
      else if (x < 0.55) loi.on.up();
      else if (x < 0.75) loi.on.click({ row: chon(BON), col: "price" });
      else if (x < 0.8) loi.on.esc();
      else if (x < 0.85) { const c = loi.s.outbox.find((y) => y.state === "ask" && y.addr.row === loi.s.active?.row); if (c && !loi.s.draft) dongY.add(c.id); loi.on.answer(true); }
      else if (x < 0.88) loi.on.answer(false);
      else if (x < 0.9) loi.on.paste({ row: chon(BON), col: "price" }, ["12", "21"]);
      for (let m = loi.pump(); m; m = loi.pump()) {
        if (m.value.endsWith("7") && m.source === "type") { assert.ok(dongY.has(m.id), `hạt ${hat}: ${m.value} được gửi mà chưa ai đồng ý`); daDongY += 1; }
        loi.on.reply(m.id, { ok: true, version: loi.s.so.version + 1 });
      }
      daHoi += loi.s.outbox.filter((y) => y.state === "ask").length;
    }
  }
  assert.ok(daHoi > 1000 && daDongY > 100, `chỉ hỏi ${daHoi} lần, đồng ý ${daDongY} lần: chuỗi không còn thử gì`);
});

// ---- Dòng sổ gốc: hai lệnh liền nhau của cùng người (cuối mục 7) ----
function soGoc() {
  const may = new Map([["legacy:9|price", "1000"], ["legacy:9|fee:4", "200"], ["legacy:9|counted", "1200"]]);
  const loi = moi({ cells: [...may], order: ["legacy:9"] });
  let ban = 5;
  // Máy chủ giả so cả ô lẫn Thành tiền đã thấy, ghi rồi trả các ô đổi vì chính lệnh đó.
  const gui = () => {
    const m = loi.pump(), o = `legacy:9|${m.cell.col}`;
    if (may.get(o) !== soTho(m.saw) || may.get("legacy:9|counted") !== m.saw.counted) { loi.on.reply(m.id, { ok: false, code: "CELL_CHANGED" }); return m; }
    may.set(o, m.value);
    may.set("legacy:9|counted", String(BigInt(may.get("legacy:9|price")) + BigInt(may.get("legacy:9|fee:4"))));
    loi.on.reply(m.id, { ok: true, version: ++ban, cells: [[o, m.value], ["legacy:9|counted", may.get("legacy:9|counted")]] });
    return m;
  };
  const goHai = () => { go(loi, O("legacy:9"), "2000"); loi.on.enter(); go(loi, O("legacy:9", "fee:4"), "300"); loi.on.enter(); };
  return { loi, may, gui, goHai, ban: () => ban };
}

test("dòng sổ gốc: cùng người sửa giá rồi phí thì không bị báo xung đột nhầm", () => {
  const { loi, gui, goHai } = soGoc();
  goHai();
  gui();
  assert.equal(gui().saw.counted, "2200");
  assert.deepEqual([...loi.s.results.values()].map((x) => x.result), ["saved", "saved"]);
  assert.deepEqual(loi.s.notices, []);
});

test("dòng sổ gốc: giá lưu xong trong lúc đang gõ phí thì số đã thấy của số đang gõ cũng dời", () => {
  const { loi, gui } = soGoc();
  go(loi, O("legacy:9"), "2000");
  loi.on.enter();
  go(loi, O("legacy:9", "fee:4"), "3");
  gui();
  loi.on.enter();
  assert.equal(gui().saw.counted, "2200");
});

test("dòng sổ gốc: người khác xen vào giữa hai lệnh thì lệnh sau bị từ chối", () => {
  const { loi, may, gui, goHai, ban } = soGoc();
  goHai();
  gui();
  may.set("legacy:9|counted", "2500");
  loi.on.snapshot(ban() + 1, new Map(may), ["legacy:9"]);
  gui();
  assert.deepEqual([...loi.s.results.values()].map((x) => x.result), ["saved", "conflict"]);
});

test("dòng sổ gốc: Thành tiền đã thấy khác số ngay trước lệnh vừa lưu thì để nguyên cho máy chủ xét", () => {
  const { loi } = soGoc();
  go(loi, O("legacy:9"), "2000");
  loi.on.enter();
  loi.on.snapshot(6, new Map([["legacy:9|price", "1000"], ["legacy:9|fee:4", "200"], ["legacy:9|counted", "1300"]]), ["legacy:9"]);
  go(loi, O("legacy:9", "fee:4"), "300");
  loi.on.enter();
  const gia = loi.pump();
  loi.on.reply(gia.id, { ok: true, version: 7, cells: [["legacy:9|counted", "2300"]] });
  assert.equal(loi.pump().saw.counted, "1300");
});
