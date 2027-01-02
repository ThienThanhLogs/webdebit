// Kiểm chính bộ kiểm nhập liệu (scripts/kiem-nhap-lieu/, specs/kiem-nhap-lieu.md), không cần trình duyệt:
// mô hình lõi giữ đủ bất biến và bắt được lỗi cài, tờ giấy phân biệt đúng/sai, phát lại xác định, rút gọn, và không vi phạm nào được tính là đạt.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const BO = path.join(__dirname, "../../scripts/kiem-nhap-lieu");
const { toGiay, LUAT } = require(path.join(BO, "to-giay.js"));
const { sinh, rutGon, dauHieu, mauSo, nhoHon, NHOM, NGOAI_SACH, KEM_SACH, doPhu, kePhu } = require(path.join(BO, "chuoi.js"));
const { docCa, soVoiMong, luatSach, ketQua, cungLoi } = require(path.join(BO, "ca.js"));
const { chayNhanh, HAT_XANH, SEED_CO_DINH } = require(path.join(BO, "nhanh.js"));
const { LOI_CAI, taoLoi } = require(path.join(BO, "mo-hinh.js"));
const { chayChuoi, ViPham } = require(path.join(BO, "thu-mo-hinh.js"));
const dotBien = require(path.join(BO, "dot-bien.js"));
const doiChuyen = require(path.join(BO, "doi-chuyen.js"));
const haiMay = require(path.join(BO, "hai-may.js"));
const { chepGiay } = require(path.join(BO, "chep-giay.js"));
const loiThat = require("./so-khach-v7-loi-nhap.js");

test("mô hình lõi: 4.000 chuỗi ngẫu nhiên, không bất biến nào bị phạm", () => {
  let ghi = 0;
  for (let hat = 1; hat <= 4000; hat += 1) ghi += chayChuoi(hat);
  assert.ok(ghi > 20_000, `chỉ ghi ${ghi} lần: chuỗi không còn thử gì`);
});

test("mô hình lõi: mỗi lỗi cài sẵn đều bị bắt", () => {
  for (const sai of LOI_CAI) {
    let bat = null;
    for (let hat = 1; hat <= 1500 && !bat; hat += 1) {
      try { chayChuoi(hat, sai); } catch (loi) { if (!(loi instanceof ViPham)) throw loi; bat = loi; }
    }
    assert.ok(bat, `lỗi cài "${sai}" lọt lưới`);
  }
});

// Lõi sai một cách nhất quán: tự báo con trỏ, tự báo số đang hiện, khớp với chính nó. Chuẩn mà hỏi lõi thì mọi ca dưới đây đều xanh (review PR 1227).
const vietLai = (lam) => (dau) => { const loi = taoLoi(dau); lam(loi, loi.on, loi.s); return loi; };
const kia = (row) => (row === "a" ? "b" : "a");
const LOI_NHAT_QUAN = [
  ["bấm ô này, con trỏ sang ô khác", ["I1"], (loi, on) => { const cu = on.click; on.click = (o) => cu({ ...o, row: kia(o.row) }); }],
  ["Enter xuống hai dòng", ["I1"], (loi, on) => { const cu = on.enter; on.enter = () => { cu(); if (!loi.s.dialog) cu(); }; }],
  ["mũi tên xuống không đi", ["I1"], (loi, on, s) => { const cu = on.enter; on.down = () => { const o = s.active; cu(); s.active = o; }; }],
  ["dán lệch sang dòng khác", ["I1"], (loi, on) => { const cu = on.paste; on.paste = (o, v) => cu({ ...o, row: kia(o.row) }, v); }],
  ["bản sổ mới về thì con trỏ nhảy", ["I1"], (loi, on, s) => { const cu = on.snapshot; on.snapshot = (...x) => { cu(...x); if (s.active) s.active = { ...s.active, row: kia(s.active.row) }; }; }],
  ["con trỏ báo đúng mà số dính vào ô khác", ["I1"], (loi, on, s) => { const cu = on.digit; on.digit = (chu) => { const moi = !s.draft; cu(chu); if (moi && s.draft) s.draft.addr = { ...s.draft.addr, row: kia(s.draft.addr.row) }; }; }],
  ["màn đúng hết mà lệnh ghi vào ô khác", ["I1"], (loi) => { const cu = loi.pump; loi.pump = () => { const m = cu(); return m && !m.add ? { ...m, addr: { ...m.addr, row: kia(m.addr.row) } } : m; }; }],
  ["ô hiện số không có thật", ["I3"], (loi) => { const cu = loi.shown; loi.shown = (o) => (cu(o) === null ? null : `${cu(o)}0`); }],
  ["màn hiện đúng mà lệnh khai số đã thấy khác đi", ["I5"], (loi) => { const cu = loi.pump; loi.pump = () => { const m = cu(); return m && !m.add ? { ...m, saw: "khac" } : m; }; }],
  ["câu báo chưa lưu nêu sai ô", ["I4"], (loi, on, s) => { const cu = on.reply; on.reply = (...x) => { const n = s.notices.length; cu(...x); for (const t of s.notices.slice(n)) if (t.addr) t.addr = { ...t.addr, row: kia(t.addr.row) }; }; }],
  ["Esc không bỏ số đang gõ", ["I2"], (loi, on, s) => { on.esc = () => { const o = s.active; s.dialog = false; on.enter(); s.active = o; }; }],
];
test("mô hình lõi: lõi sai mà tự nhất quán vẫn bị bắt, đúng bất biến", () => {
  for (const [ten, luat, lam] of LOI_NHAT_QUAN) {
    const bat = new Set();
    for (let hat = 1; hat <= 300; hat += 1) {
      try { chayChuoi(hat, "", 60, vietLai(lam)); } catch (loi) { if (!(loi instanceof ViPham)) throw loi; bat.add(loi.luat); }
    }
    assert.ok(luat.every((x) => bat.has(x)), `${ten}: chờ ${luat}, bắt được ${[...bat].join(", ") || "không gì"}`);
  }
});

// Hai trường hợp người dùng bắt phải phân biệt (NHAP-LIEU-01 (11)). "đúng": chuyến ghi trên giấy cho số 2.500.000.
for (const [doi, moi] of Object.entries(doiChuyen.DOI)) {
  const DUNG = doi === "xoa" ? "14" : "13";
  test(`đổi chuyến (${doi}) TRƯỚC chữ số đầu: dừng, không ghi, chọn ô rồi đi tiếp không gõ lại`, () => {
    const p = doiChuyen.phien(taoLoi, "gia");
    p.so(moi);
    p.go("2500000");
    p.on.enter();
    p.gui();
    assert.equal(p.tro, null);
    assert.deepEqual(p.khay, ["2500000"]);
    assert.deepEqual(p.ghi.map((x) => x.o), ["12|gia"], "chưa chọn ô mà đã ghi thêm");
    p.on.click({ row: DUNG, col: "gia" });
    p.gui();
    assert.deepEqual(p.dangGo, { o: `${DUNG}|gia`, so: "2500000" });
    assert.equal(p.ghi.length, 1, "bấm chọn ô chưa phải là ghi");
    p.on.enter();
    p.gui();
    assert.deepEqual(p.ghi.slice(1), [{ o: `${DUNG}|gia`, so: "2500000", thay: null }]);
    assert.deepEqual(p.khay, []);
  });
  test(`đổi chuyến (${doi}) SAU chữ số đầu: số ${doi === "xoa" ? "đi nguyên vẹn sang khay vì chuyến không còn" : "bám đúng chuyến 13"}`, () => {
    const p = doiChuyen.phien(taoLoi, "gia");
    p.go("25");
    p.so(moi);
    p.go("00000");
    p.on.enter();
    p.gui();
    assert.deepEqual(p.ghi.slice(1), doi === "xoa" ? [] : [{ o: "13|gia", so: "2500000", thay: null }]);
    assert.deepEqual(p.khay, doi === "xoa" ? ["2500000"] : []);
    assert.equal(p.tro, doi === "them" ? "14|gia" : null, "thêm phía trên thì 14 vẫn đứng ngay sau 13; hai trường hợp kia thì không");
  });
}

test("đổi chuyến: vẽ lại, máy chủ trả lời, chuyến chen ở chỗ khác đều không làm dừng", () => {
  const p = doiChuyen.phien(taoLoi, "gia");
  p.so();
  p.so(["98", ...doiChuyen.THU_TU, "99"]);
  assert.equal(p.tro, "13|gia");
  p.go("25");
  p.so();
  p.go("00000");
  assert.deepEqual(p.dangGo, { o: "13|gia", so: "2500000" });
  p.on.enter();
  p.gui();
  p.so();
  assert.equal(p.tro, "14|gia");
  assert.deepEqual(p.ghi.map((x) => x.o), ["12|gia", "13|gia"]);
});

test("đổi chuyến: chen vào sau ô con trỏ đang chờ thì dừng khi tới chỗ đó, không dừng sớm", () => {
  const p = doiChuyen.phien(taoLoi, "gia");
  p.so(["11", "12", "13", "99", "14", "15"]); // con trỏ đang chờ ở 13; giá của 14 không được vào 99
  assert.equal(p.tro, "13|gia");
  p.go("2500000");
  p.on.enter();
  assert.equal(p.tro, null);
  p.go("3100000");
  p.on.enter();
  p.gui();
  assert.deepEqual(p.ghi.map((x) => `${x.o}=${x.so}`), ["12|gia=1800000", "13|gia=2500000"]);
  assert.deepEqual(p.khay, ["3100000"]);
});

test("đổi chuyến: bấm nhầm ô thì số đi theo, Esc thì về khay, gõ thẳng thì không nối vào số cũ", () => {
  const p = doiChuyen.phien(taoLoi, "gia");
  p.so(doiChuyen.DOI.them);
  for (const so of ["2500000", "3100000"]) { p.go(so); p.on.enter(); }
  p.on.click({ row: "99", col: "gia" });
  p.on.click({ row: "13", col: "gia" });
  p.gui();
  assert.equal(p.ghi.length, 1, "bấm sang ô khác mà số ở ô bấm nhầm đã bị ghi");
  assert.deepEqual(p.dangGo, { o: "13|gia", so: "2500000" });
  p.on.esc();
  assert.deepEqual([...p.khay].sort(), ["2500000", "3100000"]);
  p.on.click({ row: "15", col: "gia" });
  assert.equal(p.dangGo, null, "đã Esc thì lần bấm sau không tự đặt số vào ô");
  p.on.click({ row: "13", col: "gia" });
  p.on.pick("2500000");
  p.go("700000");
  p.on.enter();
  assert.equal(p.tro, "14|gia");
  p.on.pick("3100000");
  p.on.enter();
  p.gui();
  assert.deepEqual(p.ghi.slice(1).map((x) => `${x.o}=${x.so}`), ["13|gia=700000", "14|gia=3100000"]);
  assert.deepEqual(p.khay, ["2500000"]);
});

// Số chờ hỏi tại ô (GIA-DON-VI-01 sửa đổi 26/12/2026, giao thức mục 7): giá dưới 1 triệu là lạ ở các ca này.
const giaLa = (m) => (Number(m.value) < 1_000_000 ? "PRICE_ODD" : null);
function dangCho() {
  const p = doiChuyen.phien(taoLoi, "gia", "", giaLa);
  for (const so of ["250000", "3100000"]) { p.go(so); p.on.enter(); } // 13 thiếu một số 0, 14 bình thường
  p.gui();
  return p;
}

test("số chờ hỏi: đứng ở ô, không gửi, không chặn số gõ sau, con trỏ đi tiếp", () => {
  const p = dangCho();
  assert.deepEqual(p.cho, ["13|gia=250000"]);
  assert.deepEqual(p.ghi.map((x) => x.o), ["12|gia", "14|gia"]);
  assert.equal(p.tro, "15|gia");
});

test("số chờ hỏi: trả lời xong, hay Esc, con trỏ về đúng chỗ cũ với mốc cũ", () => {
  for (const lam of ["dong-y", "bo", "esc"]) {
    const p = dangCho();
    p.on.click({ row: "13", col: "gia" });
    p.gui();
    assert.equal(p.ghi.length, 2, "quay lại ô chưa phải là đồng ý");
    if (lam === "esc") p.on.esc(); else p.on.answer(lam === "dong-y");
    p.gui();
    assert.equal(p.tro, "15|gia", lam);
    assert.deepEqual(p.cho, lam === "esc" ? ["13|gia=250000"] : [], lam);
    assert.deepEqual(p.ghi.slice(2), lam === "dong-y" ? [{ o: "13|gia", so: "250000", thay: null }] : [], lam);
  }
});

test("số chờ hỏi: gõ lại thì số mới thế chỗ, máy chủ nhận số đã thấy ở dưới số chờ", () => {
  const p = dangCho();
  p.on.click({ row: "13", col: "gia" });
  p.go("2500000");
  p.on.enter();
  p.gui();
  assert.deepEqual(p.ghi.slice(2), [{ o: "13|gia", so: "2500000", thay: null }], "250.000 chưa từng vào sổ nên không được khai là đã thấy");
  assert.deepEqual([p.cho, p.tro], [[], "15|gia"]);
});

test("số chờ hỏi: người khác đổi đúng ô đó thì thôi chờ và nêu số đã gõ; đổi ô khác thì vẫn chờ", () => {
  const p = dangCho();
  p.nguoiKhac("11", "9000000");
  assert.deepEqual(p.cho, ["13|gia=250000"]);
  p.nguoiKhac("13", "2600000");
  assert.deepEqual(p.cho, []);
  assert.deepEqual(p.s.notices.map((x) => `${x.kind} ${x.addr.row} ${x.value}`), ["xung-dot 13 250000"]);
  assert.equal(p.ghi.length, 2);
});

test("số chờ hỏi: chuyến chen vào lúc đang trả lời thì về chỗ cũ mà dừng, không vào chuyến mới", () => {
  const p = dangCho();
  p.on.click({ row: "13", col: "gia" });
  p.so(["11", "12", "13", "14", "99", "15"]);
  p.on.answer(true);
  p.go("4000000");
  p.on.enter();
  p.gui();
  assert.deepEqual([p.tro, p.khay], [null, ["4000000"]]);
  assert.deepEqual(p.ghi.map((x) => x.o), ["12|gia", "14|gia", "13|gia"]);
});

test("gõ lại đúng ô và lưu được thì câu Chưa lưu của ô đó hết, câu của ô khác còn", () => {
  const p = doiChuyen.phien(taoLoi, "gia");
  p.go("2500000");
  p.on.enter();
  p.go("3100000");
  p.on.enter();
  p.on.reply(p.gui(false), { ok: false });
  p.on.reply(p.gui(false), { ok: false });
  assert.deepEqual(p.s.notices.map((x) => x.value), ["2500000", "3100000"]);
  p.on.click({ row: "13", col: "gia" });
  p.go("2700000");
  p.on.enter();
  p.gui();
  assert.deepEqual(p.s.notices.map((x) => x.value), ["3100000"]);
});

// Hai người cùng sửa một sổ (NHAP-LIEU-01 (12)): lõi thật chạy đúng các ca này ở bài thử của nó.
for (const [ten, chay] of Object.entries(haiMay.CA)) test(`hai máy: ${ten}`, () => chay(taoLoi, "gia"));

test("hai máy: mỗi lỗi trái quyết định (12) bị ít nhất một ca bắt", () => {
  const TRAI = ["tu-ghi-de", "ghi-de-mu", "khong-so", "bo-ca-hang", "bo-theo", "ban-moi-tat-bao", "bao-tat-som", "nhan-ban-cu", "quen-thang", "chuyen-mat-thi-bo", "khoa-dung-ca-so", "khoa-van-gui", "tu-chay-lai", "het-quyen-bo-so"];
  for (const sai of TRAI) assert.ok(Object.values(haiMay.CA).some((chay) => { try { chay((dau) => taoLoi(dau, sai), "gia"); return false; } catch { return true; } }), `lỗi cài "${sai}" lọt lưới`);
});

// Một người chép một cột số từ giấy rồi quay lại trả lời giá chờ (chep-giay.js). Chạy thẳng trên lõi thật: mô hình chỉ có một phần luật con trỏ.
const COT_LOI = { gia: "price", phi: "fee:1", khac: "other", them: "other" };
const noiLoi = (sai = () => {}) => (dau) => {
  const loi = loiThat.tao({ ...dau, session: "t", policy: { arrows: "ignore", secondMove: "hold" } }), { on, s } = loi, { snapshot, reply } = on, pump = loi.pump;
  loi.pump = () => { const m = pump(); return m && { id: m.id, addr: { row: String(m.cell.row.id), col: m.cell.col }, saw: m.saw?.state === "value" ? m.saw.vnd ?? m.saw.text : null, value: m.value }; };
  on.snapshot = (v, cells, order, thang) => snapshot(v, cells, order, { thang });
  on.reply = (id, r) => reply(id, r.code === "ROW_GONE" ? { ...r, code: "TRIP_NOT_FOUND" } : r);
  // Luật con trỏ sai cài ở ngoài lõi: trả lời xong, lõi đã đặt con trỏ, rồi dời nó đi. Không phụ thuộc chữ trong mã nguồn của lõi.
  const cho = (o) => s.outbox.some((x) => x.state === "ask" && x.addr.row === o.row && x.addr.col === o.col), bam = on.click;
  let xem = null, ghe = null;
  on.click = (o) => { if (o && cho(o)) ghe ??= { xem }; else ghe = null; xem = o && !cho(o) && loi.shown(o) !== null ? o : null; bam(o); };
  for (const phim of ["answer", "esc"]) { const cu = on[phim]; on[phim] = (...a) => { const g = ghe; cu(...a); ghe = null; if (g) sai({ s, bam, cho, xem: g.xem, hienCo: loi.shown }); }; }
  return loi;
};
const chepDo = (sai, so) => { const do_ = new Map(); let ve = 0; for (let hat = 1; hat <= so; hat += 1) try { ve += chepGiay(hat, noiLoi(sai), COT_LOI); } catch (loi) { if (!(loi instanceof ViPham)) throw loi; do_.set(hat, loi.message); } return { do_, ve }; };
const o = (row, col) => ({ row, col });
const TRO_SAI = {
  "về giá chỉ vừa bấm xem": ({ bam, xem, s }) => { if (xem && s.active && s.active.row !== "DUNG") bam(xem); },
  "trả lời xong luôn dừng": ({ bam }) => bam(null),
  "ô máy đưa tới coi như tự chọn": ({ bam, s }) => { if (s.active) bam({ ...s.active }); },
  "xuống giá chờ đầu cột thay vì ngay dưới": ({ bam, cho, s }) => { const a = s.active, dau = a && cho(a) && s.order.find((row) => cho(o(row, a.col))); if (dau && dau !== a.row) bam(o(dau, a.col)); },
  "về chuyến trống đầu cột": ({ bam, hienCo, s }) => { const a = s.active, dau = a && s.order.find((row) => hienCo(o(row, a.col)) === null); if (dau && dau !== a.row) bam(o(dau, a.col)); },
  "xuống ngay dưới ô vừa về": ({ bam, s }) => { const a = s.active, ke = a && s.order[s.order.indexOf(a.row) + 1]; if (ke && a.row !== "DUNG") bam(o(ke, a.col)); },
};
test("chép giấy: lõi thật không đưa số nào vào nhầm chuyến, và về đúng ô khi bảng chỉ nói một ô", () => {
  const { do_, ve } = chepDo(undefined, 4000);
  assert.equal(do_.size, 0, `${do_.size} lượt đỏ, lượt đầu: hạt ${[...do_][0]?.join(": ")}`);
  assert.ok(ve > 3000, `chỉ ${ve} lần phải về đúng một ô: bộ sinh không còn dựng cảnh đó`);
});
test("chép giấy: lõi gửi số đã thấy từ lần đầu ở ô đó thì bị bắt", () => {
  const cu = (dau) => { const loi = noiLoi()(dau), pump = loi.pump, thay = new Map(); loi.pump = () => { const m = pump(); if (!m) return m; const k = `${m.addr.row}|${m.addr.col}`; if (!thay.has(k)) thay.set(k, m.saw); return { ...m, saw: thay.get(k) }; }; return loi; };
  let do_ = 0;
  for (let hat = 1; hat <= 1000; hat += 1) try { chepGiay(hat, cu, COT_LOI); } catch (loi) { if (!(loi instanceof ViPham)) throw loi; assert.match(loi.message, /^I5: /); do_ += 1; }
  assert.ok(do_ >= 10, `chỉ ${do_} lượt đỏ vì số đã thấy cũ`);
});
test("chép giấy: bắt được từng luật con trỏ sai", () => {
  const nen = chepDo(undefined, 3000).do_;
  for (const [ten, sai] of Object.entries(TRO_SAI)) {
    const moi = [...chepDo(sai, 3000).do_.keys()].filter((hat) => !nen.has(hat)).length;
    assert.ok(moi >= 10, `"${ten}": chỉ ${moi} lượt đỏ vì luật này`);
  }
});

test("tờ giấy và bộ sinh không nạp mã nào của web", () => {
  for (const file of ["to-giay.js", "chuoi.js", "mo-hinh.js", "doi-chuyen.js"]) assert.doesNotMatch(fs.readFileSync(path.join(BO, file), "utf8"), /\brequire\s*\(|\bimport\b/, file);
  assert.doesNotMatch(fs.readFileSync(path.join(BO, "thu-mo-hinh.js"), "utf8"), /require\((?!"\.\/(mo-hinh|chuoi)\.js"\))/);
  assert.doesNotMatch(fs.readFileSync(path.join(BO, "chep-giay.js"), "utf8"), /require\((?!"\.\/(thu-mo-hinh|chuoi)\.js"\))/);
});

// Mỗi loại lỗi một tình huống nhỏ viết tay, kèm tình huống sát bên mà đúng: tờ giấy phải đỏ ở cái đầu, im ở cái sau.
const A = "11:gia", B = "12:gia";
function ket({ lam, so, man = so, cau = [], daNoi = cau, mo = [], ten, cho = {}, congDon = false, tuChoi = {}, choXoa = [], chuaVe = null }) {
  const g = toGiay();
  lam(g);
  g.nghe([daNoi].flat());
  g.xet({ so: (o) => so[o] ?? [], man: Object.entries(man).map(([o, hien]) => [o, { hien, cho: false, ...cho }]), cau: [cau].flat(), dangMo: mo, ten, congDon: () => congDon, tuChoi: (o) => tuChoi[o], choXoa: (o) => choXoa.includes(o), chuaVe: chuaVe && { o: (o) => chuaVe.includes(o) } });
  return [...new Set(g.loi.map((x) => x.loai))].sort();
}
const BI_DE = (g) => { g.dinhGo(A, "41010000", ["1000"]); g.nguoiKhacGhi(A, "61000000"); };   // gõ, đồng nghiệp ghi trước, sổ từ chối
const goVao = (o, so, vao = o, truoc = ["1000"]) => (g) => { g.dinhGo(o, so, ["1000"]); g.trangGhi(vao, truoc, [so]); };
const goDe = (g, o, truoc, sau) => { g.dinhGo(o, truoc, ["1000"]); g.goDe(o, truoc); g.dinhGo(o, sau, ["1000"]); };
const XE = (o) => `XE-${o.split(":")[0]}`, RA_NGAY = "11:ngay";
const daXoa = (...o) => (g) => { for (const x of o) g.dinhXoa(x, []); g.dinhGo(A, "41010000"); };
const doiRoiHoanTac = (g, moi) => { g.dinhGo(RA_NGAY, moi, [], { nut: true }); g.trangGhi(RA_NGAY, ["2026-09-20"], [moi]); g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); g.trangGhi(RA_NGAY, [moi], ["2026-09-20"]); };
const CHUA_LUU_A = "Chưa lưu Đơn giá chuyến XE-11 (41.010.000 đ): sổ vừa đổi.";
const TU_CHOI = "Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.", NGAY_MOI = { [RA_NGAY]: ["2026-08-20"] };
const hoanTacHong = (truoc = () => {}) => (g) => { g.dinhGo(RA_NGAY, "2026-08-20", [], { nut: true }); g.trangGhi(RA_NGAY, ["2026-09-20"], ["2026-08-20"]); truoc(g); g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); };
const GIAY = [
  ["gõ gì vào nấy", [], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] } }],
  ["số vào ô khác", ["MAT-IM", "SAI-O"], { lam: goVao(A, "41010000", B), so: { [A]: ["1000"], [B]: ["41010000"] } }],
  ["sổ nhận số không ai gõ", ["SO-LA"], { lam: (g) => g.trangGhi(A, ["1000"], ["99000"]), so: { [A]: ["99000"] } }],
  ["số biến mất, màn im", ["MAT-IM"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] } }],
  ["số không vào nhưng màn nêu đúng số", [], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, cau: "Chưa lưu: Đơn giá (41.010.000 đ)" }],
  ["số không vào nhưng còn trong ô đang mở", [], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, mo: [{ o: A, chu: "41.010.000" }] }],
  ["màn chỉ nói gộp", ["NEU-THIEU"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, cau: "Chưa lưu: giá khác và 2 ô khác" }],
  ["màn nói gộp một ô mà rơi hai số", ["MAT-IM", "NEU-THIEU"], { lam: (g) => { g.dinhGo(A, "41010000"); g.dinhGo(B, "41020000"); }, so: { [A]: ["1000"], [B]: ["1000"] }, cau: "Chưa lưu: giá khác và 1 ô khác" }],
  ["màn nói lệnh vừa bấm chưa ghi", ["NEU-LENH"], { lam: (g) => g.dinhGo(A, "41010000", [], { nut: true }), so: { [A]: ["1000"] }, cau: "Lệnh vừa bấm chưa ghi vì sổ vừa đổi." }],
  ["câu của nút bấm không nói về số gõ tay", ["MAT-IM"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, cau: "Lệnh vừa bấm chưa ghi vì sổ vừa đổi." }],
  ["Hoàn tác bị từ chối, màn chỉ nói sổ vừa thay đổi", ["NEU-LENH"], { lam: (g) => g.dinhGo("11:ngay", "2026-09-20", [], { nut: true }), so: { "11:ngay": ["2026-08-21"] }, cau: "Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại." }],
  ["lý do của một ô khác không nói về nút vừa bấm", ["MAT-IM"], { lam: (g) => g.dinhGo("11:ngay", "2026-08-21", [], { nut: true }), so: { "11:ngay": ["2026-09-20"] }, cau: "Chưa lưu Đơn giá (41.990.000 đ): Sổ vừa thay đổi. Kiểm tra dữ liệu mới." }],
  ["câu lệnh vừa bấm hiện rồi tự mất", ["BAO-ROI-MAT"], { lam: (g) => g.dinhGo("11:ngay", "2026-08-21", [], { nut: true }), so: { "11:ngay": ["2026-09-20"] }, daNoi: "Lệnh vừa bấm chưa ghi vì sổ vừa đổi." }],
  ["câu báo hiện rồi tự mất", ["BAO-ROI-MAT"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, daNoi: "Chưa lưu 41.010.000" }],
  ["màn nêu đúng ngày chưa lưu", [], { lam: (g) => g.dinhGo("11:ngay", "2026-08-22"), so: { "11:ngay": ["2026-09-20"] }, cau: "Chưa lưu ngày 22/08/2026" }],
  ["cả lượt dán bị trả lại, màn bảo dán lại", [], { lam: (g) => g.dinhGo(A, "41010000", [], { cum: 1 }), so: { [A]: ["1000"] }, cau: "Các số vừa dán chưa ghi vì sổ vừa đổi." }],
  ["câu của lượt dán không nói về số gõ tay", ["MAT-IM"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, cau: "Các số vừa dán chưa ghi vì sổ vừa đổi." }],
  ["người gõ tự bỏ bằng Esc", [], { lam: (g) => { g.dinhGo(A, "41010000"); g.tuBo(A, "41010000"); }, so: { [A]: ["1000"] } }],
  ["Esc ở ô này không bỏ số của ô khác", ["MAT-IM"], { lam: (g) => { g.dinhGo(A, "41010000"); g.dinhGo(B, "41020000"); g.tuBo(B, "41020000"); }, so: { [A]: ["1000"], [B]: ["1000"] } }],
  // Bấm lại đúng ô còn mở, bôi đen số đang gõ dở rồi gõ số khác: vẫn là một lần gõ, số bị gõ đè không còn phải vào sổ (hạt 5030).
  ["gõ đè số còn dở rồi Esc", [], { lam: (g) => { goDe(g, A, "41010000", "41020000"); g.tuBo(A, "41020000"); }, so: { [A]: ["1000"] } }],
  ["gõ đè hai lần rồi Esc", [], { lam: (g) => { goDe(g, A, "41010000", "41020000"); g.goDe(A, "41020000"); g.dinhGo(A, "41030000"); g.tuBo(A, "41030000"); }, so: { [A]: ["1000"] } }],
  ["số trước đã rời ô rồi mới gõ số khác và Esc: số trước vẫn phải có mặt", ["MAT-IM"], { lam: (g) => { g.dinhGo(A, "41010000"); g.dinhGo(A, "41020000"); g.tuBo(A, "41020000"); }, so: { [A]: ["1000"] } }],
  ["gõ đè rồi Esc không đỡ cho số đã chốt trước đó", ["MAT-IM"], { lam: (g) => { g.dinhGo(A, "41000000"); goDe(g, A, "41010000", "41020000"); g.tuBo(A, "41020000"); }, so: { [A]: ["1000"] } }],
  ["gõ đè rồi Enter, sổ mất cả hai", ["MAT-IM"], { lam: (g) => goDe(g, A, "41010000", "41020000"), so: { [A]: ["1000"] } }],
  ["gõ đè rồi Enter, sổ giữ số bị đè", ["SO-CU-DE-MOI"], { lam: (g) => { goDe(g, A, "41010000", "41020000"); g.trangGhi(A, ["1000"], ["41010000"]); }, so: { [A]: ["41010000"] } }],
  ["gõ đè rồi Enter, sổ giữ số bị đè, câu báo đã hiện rồi tắt", ["SO-CU-BAO-MAT"], { lam: (g) => { goDe(g, A, "41010000", "41020000"); g.trangGhi(A, ["1000"], ["41010000"]); }, so: { [A]: ["41010000"] }, daNoi: "Chưa lưu 41.020.000" }],
  ["gõ đè rồi Esc, số bị đè vẫn vào sổ", ["GHI-SO-BO"], { lam: (g) => { goDe(g, A, "41010000", "41020000"); g.tuBo(A, "41020000"); g.trangGhi(A, ["1000"], ["41010000"]); }, so: { [A]: ["41010000"] } }],
  ["ô Khác: gõ đè rồi Enter thì chỉ số sau là một khoản", [], { lam: (g) => { goDe(g, A, "410000", "420000"); g.trangGhi(A, [], ["420000"]); }, so: { [A]: ["420000"] }, congDon: true }],
  ["ô Khác: số bị gõ đè thành thêm một khoản", ["GHI-SO-BO"], { lam: (g) => { goDe(g, A, "410000", "420000"); g.trangGhi(A, [], ["410000"]); g.trangGhi(A, ["410000"], ["410000", "420000"]); }, so: { [A]: ["410000", "420000"] }, congDon: true }],
  ["ô Khác: câu chưa lưu hết từ lúc khoản sau còn chưa vào sổ", ["BAO-ROI-MAT"], { lam: (g) => { g.dinhGo("11:phi", "410000"); g.nghe(["Chưa lưu Khác (410.000 đ): nhập lại ô đó."]); g.dinhGo("11:phi", "420000"); g.nghe([]); g.trangGhi("11:phi", [], ["420000"]); }, so: { "11:phi": ["420000"] }, congDon: true }],
  ["đang mở một ô, ô ở dòng khác hiện sai", ["MAN-KHAC-SO"], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"], [B]: ["2000"] }, man: { [A]: ["41010000"], [B]: ["9000"] }, chuaVe: ["12:phi"] }],
  ["đang mở một ô, giá vừa ghi ở dòng khác còn hiện số cũ của nó", [], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] }, man: { [A]: ["1000"] }, chuaVe: [B] }],
  ["đang mở một ô, giá vừa ghi ở dòng khác hiện số sổ chưa từng có", ["MAN-KHAC-SO"], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] }, man: { [A]: ["9000"] }, chuaVe: [B] }],
  ["đang mở một ô, giá bị từ chối còn nằm ở dòng cũ mà màn có nêu chưa lưu", [], { lam: (g) => g.dinhGo(A, "41010000", ["1000"]), so: { [A]: ["1000"] }, man: { [A]: ["41010000"] }, cau: "Chưa lưu Đơn giá chuyến XE-11 (41.010.000 đ): sổ vừa đổi.", ten: XE, chuaVe: [B] }],
  ["đang mở một ô, giá bị từ chối còn nằm ở dòng cũ mà màn không nói", ["MAN-KHAC-SO", "MAT-IM"], { lam: (g) => g.dinhGo(A, "41010000", ["1000"]), so: { [A]: ["1000"] }, man: { [A]: ["41010000"] }, chuaVe: [B] }],
  ["đang mở một ô, người khác vừa sửa dòng khác mà trang chưa vẽ", [], { lam: (g) => g.nguoiKhacGhi(B, "61000000"), so: { [B]: ["61000000"] }, man: { [B]: ["2000"] }, chuaVe: [A] }],
  ["đang mở một ô, chính ô đó chưa vẽ lại", [], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] }, man: { [A]: ["1000"] }, chuaVe: [A] }],
  ["ô Khác: số đã nêu chưa lưu, rồi ghi khoản khác ở đúng ô đó thì câu được hết", [], { lam: (g) => { g.dinhGo(A, "410000"); g.nghe(["Chưa lưu Khác (410.000 đ): nhập lại ô đó."]); g.dinhGo(A, "420000"); g.trangGhi(A, [], ["420000"]); g.nghe([]); }, so: { [A]: ["420000"] }, congDon: true }],
  ["ô Khác: số đã nêu chưa lưu mà câu tự mất, chưa ghi gì sau đó", ["BAO-ROI-MAT"], { lam: (g) => { g.dinhGo(A, "410000"); g.nghe(["Chưa lưu Khác (410.000 đ): nhập lại ô đó."]); g.nghe([]); }, so: { [A]: [] }, congDon: true }],
  ["ô Khác: hai lần gõ riêng thì cả hai phải có mặt", ["MAT-IM"], { lam: (g) => { g.dinhGo(A, "410000"); g.dinhGo(A, "420000"); g.trangGhi(A, [], ["420000"]); }, so: { [A]: ["420000"] }, congDon: true }],
  ["số trong sổ mất, không ai bảo xóa", ["XOA-LA"], { lam: (g) => g.trangGhi(A, ["1000"], []), so: { [A]: [] } }],
  ["người dùng bảo xóa thì được", [], { lam: (g) => { g.dinhXoa(A); g.trangGhi(A, ["1000"], []); }, so: { [A]: [] } }],
  ["xóa trắng làm mất số người khác vừa ghi mà chưa ai thấy", ["DE-NGUOI-KHAC"], { lam: (g) => { g.dinhXoa(A, ["1000"]); g.nguoiKhacGhi(A, "61000000"); g.trangGhi(A, ["61000000"], []); }, so: { [A]: [] } }],
  ["xóa trắng rồi rời ô, trang vẫn xóa số người khác vừa ghi", ["DE-NGUOI-KHAC"], { lam: (g) => { g.dinhXoa(A, [], ["1000"]); g.nguoiKhacGhi(A, "61000000"); g.trangGhi(A, ["61000000"], []); }, so: { [A]: [] } }],
  ["đã thấy số người khác rồi mới xóa thì được", [], { lam: (g) => { g.nguoiKhacGhi(A, "61000000"); g.dinhXoa(A, ["61000000"]); g.trangGhi(A, ["61000000"], []); }, so: { [A]: [] } }],
  ["thấy số người khác, xóa, rồi xóa lần nữa lúc ô đã trống", [], { lam: (g) => { g.nguoiKhacGhi(A, "61000000"); g.dinhXoa(A, ["61000000"]); g.dinhXoa(A, []); g.trangGhi(A, ["61000000"], []); }, so: { [A]: [] } }],
  ["xóa hai lần mà lần nào cũng chưa thấy số người khác", ["DE-NGUOI-KHAC"], { lam: (g) => { g.dinhXoa(A, ["1000"]); g.dinhXoa(A, []); g.nguoiKhacGhi(A, "61000000"); g.trangGhi(A, ["61000000"], []); }, so: { [A]: [] } }],
  ["xóa lúc chưa thấy, thấy sau rồi gõ dở và Esc: lần thấy sau không đỡ cho lệnh xóa trước", ["DE-NGUOI-KHAC"], { lam: (g) => { g.dinhXoa(A, ["250000"]); g.nguoiKhacGhi(A, "61000000"); g.dinhGo(A, "301000", ["61000000"]); g.tuBo(A, "301000"); g.trangGhi(A, ["61000000"], []); }, so: { [A]: [] } }],
  ["thấy số người khác, gõ dở rồi Esc, sau đó mới xóa", [], { lam: (g) => { g.nguoiKhacGhi(A, "61000000"); g.dinhGo(A, "301000", ["61000000"]); g.tuBo(A, "301000"); g.dinhXoa(A, []); g.trangGhi(A, ["61000000"], []); }, so: { [A]: [] } }],
  ["số gõ trước nằm lại", ["SO-CU-DE-MOI"], { lam: (g) => { goVao(A, "41010000")(g); g.dinhGo(A, "41020000"); }, so: { [A]: ["41010000"] } }],
  ["đã lưu mà màn nói chưa", ["BAO-SAI"], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] }, cau: "Chưa lưu 41.010.000" }],
  // NHAP-LIEU-01 (12): ô đụng độ giữ số của mình kèm "chưa lưu" ngay tại ô đó.
  ["ô đụng độ hiện số của mình kèm chưa lưu", [], { lam: BI_DE, so: { [A]: ["61000000"] }, tuChoi: { [A]: "41010000" }, man: { [A]: ["61000000"] } }],
  ["ô đụng độ giữ nhầm số khác", ["MAT-IM"], { lam: BI_DE, so: { [A]: ["61000000"] }, tuChoi: { [A]: "41020000" } }],
  ["số của mình nằm chưa lưu ở ô khác", ["MAT-IM"], { lam: BI_DE, so: { [A]: ["61000000"] }, tuChoi: { [B]: "41010000" } }],
  ["ô đụng độ nói sai số sổ đang có", ["MAN-KHAC-SO"], { lam: BI_DE, so: { [A]: ["61000000"] }, tuChoi: { [A]: "41010000" }, man: { [A]: ["1000"] } }],
  // Dấu "xóa?" chỉ đúng khi trước đó đã xóa trắng rồi rời ô. Xóa trắng rồi Enter là đã chốt: phải xóa, không được hỏi rồi thôi.
  ["xóa trắng rồi rời ô, trang hỏi; xóa lại rồi Enter mà câu hỏi còn đó", [], { lam: (g) => { g.dinhXoa("11:phi", [], ["250000"]); g.dinhXoa("11:phi", ["250000"]); }, so: { "11:phi": ["250000"] }, choXoa: ["11:phi"], cho: { cho: true } }],
  ["xóa trắng rồi Enter mà trang chỉ hỏi", ["XOA-ROI"], { lam: (g) => g.dinhXoa("11:phi", ["250000"]), so: { "11:phi": ["250000"] }, choXoa: ["11:phi"], cho: { cho: true } }],
  ["xóa trắng rồi Enter, sau đó mới xóa trắng rồi rời ô ở ô khác", ["XOA-ROI"], { lam: (g) => { g.dinhXoa("12:phi", [], ["250000"]); g.dinhXoa("11:phi", ["250000"]); }, so: { "11:phi": ["250000"], "12:phi": ["250000"] }, choXoa: ["11:phi", "12:phi"], cho: { cho: true } }],
  ["không ai xóa mà ô mang dấu chờ xóa", ["BAO-SAI"], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"], "11:phi": ["250000"] }, choXoa: ["11:phi"], cho: { cho: true } }],
  ["khoản đã xóa khỏi sổ mà ô vẫn hỏi xóa", ["BAO-SAI"], { lam: (g) => { g.dinhXoa("11:phi", [], ["250000"]); g.trangGhi("11:phi", ["250000"], []); }, so: { "11:phi": [] }, man: { "11:phi": ["250000"] }, choXoa: ["11:phi"], cho: { cho: true } }],
  ["bảo xóa mà ô khác mới là ô đánh dấu chờ", ["XOA-ROI"], { lam: (g) => g.dinhXoa("11:phi", ["250000"]), so: { "11:phi": ["250000"] }, choXoa: ["12:phi"] }],
  ["ô nói chưa lưu mà sổ đã có", ["BAO-SAI"], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] }, tuChoi: { [A]: "41010000" } }],
  ["màn yên mà khác sổ", ["MAN-KHAC-SO"], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] }, man: { [A]: ["1000"] } }],
  ["đè số người khác chưa ai thấy", ["DE-NGUOI-KHAC"], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.nguoiKhacGhi(A, "61000000"); g.trangGhi(A, ["61000000"], ["41010000"]); }, so: { [A]: ["41010000"] } }],
  ["đã thấy số người khác rồi mới gõ thì được", [], { lam: (g) => { g.nguoiKhacGhi(A, "61000000"); g.dinhGo(A, "41010000", ["61000000"]); g.trangGhi(A, ["61000000"], ["41010000"]); }, so: { [A]: ["41010000"] } }],
  ["một lần gõ, hai lần ghi", ["GHI-HAI-LAN"], { lam: (g) => { g.dinhGo(A, "301000"); g.trangGhi(A, [], ["301000"]); g.trangGhi(A, ["301000"], ["301000", "301000"]); }, so: { [A]: ["301000", "301000"] } }],
];
const DAN = (...ghi) => (g) => { const cum = g.lanDan(); for (const [o, so] of [[A, "41010000"], [B, "41020000"]]) g.dinhGo(o, so, ["1000"], { cum }); for (const [o, so] of ghi) g.trangGhi(o, ["1000"], [so]); };
GIAY.push(
  ["hai số nối nhau trong ô đang mở không phải là số còn đó", ["MAT-IM"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, mo: [{ o: A, chu: "441.010.000" }] }],
  ["số còn trong ô đang mở nhưng là ô khác", ["SAI-O"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, mo: [{ o: B, chu: "41.010.000" }] }],
  ["màn nêu ba ô rồi đếm phần còn lại", ["NEU-GOP"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, cau: "Chưa lưu giá X (1.000 đ), giá Y (2.000 đ), giá Z (3.000 đ) và 1 ô khác: Sổ vừa thay đổi." }],
  ["màn nêu hai ô rồi đếm phần còn lại", ["NEU-THIEU"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, cau: "Chưa lưu giá X (1.000 đ), giá Y (2.000 đ) và 1 ô khác: Sổ vừa thay đổi." }],
  // HANG-DOI-GIU-SO-01 (5): câu báo nêu tên từng ô kèm số đã gõ. Ô bị xóa trắng không có số nào để nêu; mọi ô khác thiếu số là nêu thiếu.
  ["ô vừa xóa không kèm số tiền vẫn là một ô đã nêu tên", ["NEU-GOP"], { lam: daXoa("12:phi"), so: { [A]: ["1000"] }, cau: "Chưa lưu giá X (1.000 đ), Neo của XE-12, giá Z (3.000 đ) và 1 ô khác: nhập lại các ô đó.", ten: XE }],
  ["nêu hai ô, một ô vừa xóa, rồi đếm phần còn lại", ["NEU-THIEU"], { lam: daXoa("12:phi"), so: { [A]: ["1000"] }, cau: "Chưa lưu giá X (1.000 đ), Neo của XE-12 và 1 ô khác: nhập lại các ô đó.", ten: XE }],
  ["ô không ai xóa mà câu báo thiếu số", ["NEU-THIEU"], { lam: (g) => { g.dinhGo("12:phi", "301000"); g.dinhGo(A, "41010000"); }, so: { [A]: ["1000"], "12:phi": ["301000"] }, cau: "Chưa lưu giá X (1.000 đ), Neo của XE-12, giá Z (3.000 đ) và 1 ô khác: nhập lại các ô đó.", ten: XE }],
  ["giá thiếu số, cùng chuyến với khoản phí vừa xóa", ["NEU-THIEU"], { lam: daXoa("12:phi"), so: { [A]: ["1000"] }, cau: "Chưa lưu giá X (1.000 đ), Đơn giá chuyến XE-12, giá Z (3.000 đ) và 1 ô khác: nhập lại các ô đó.", ten: XE }],
  ["xóa ở chuyến này không đỡ cho tên thiếu số ở chuyến khác", ["NEU-THIEU"], { lam: daXoa("12:phi"), so: { [A]: ["1000"] }, cau: "Chưa lưu giá X (1.000 đ), Neo của XE-13, giá Z (3.000 đ) và 1 ô khác: nhập lại các ô đó.", ten: XE }],
  ["một lần xóa chỉ đỡ cho một tên thiếu số", ["NEU-THIEU"], { lam: daXoa("12:phi"), so: { [A]: ["1000"] }, cau: "Chưa lưu Neo của XE-12, Neo của XE-12, giá Z (3.000 đ) và 1 ô khác: nhập lại các ô đó.", ten: XE }],
  ["ô còn số tiền được nêu tên mà không nêu số", ["MAT-IM"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, cau: "Chưa lưu Đơn giá chuyến XE-11: Sổ vừa thay đổi.", ten: XE }],
  ["bảo xóa mà sổ còn, màn chỉ nêu giá của cùng chuyến", ["XOA-ROI"], { lam: (g) => g.dinhXoa("11:phi", ["250000"]), so: { "11:phi": ["250000"] }, cau: "Chưa lưu Đơn giá chuyến XE-11 (41.010.000 đ): Sổ vừa thay đổi.", ten: XE }],
  ["bảo xóa mà sổ còn, màn nêu đủ ba ô rồi đếm ô này", ["NEU-GOP"], { lam: (g) => g.dinhXoa("11:phi", ["250000"]), so: { "11:phi": ["250000"] }, cau: "Chưa lưu giá X (1.000 đ), giá Y (2.000 đ), giá Z (3.000 đ) và 1 ô khác: nhập lại các ô đó.", ten: XE }],
  ["tên ô thiếu số thì chưa phải là đã nêu", ["NEU-THIEU"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, cau: "Chưa lưu giá X (1.000 đ), giá Y, giá Z (3.000 đ) và 1 ô khác: Sổ vừa thay đổi." }],
  // Mỗi lần bấm Hoàn tác là một yêu cầu. Dòng đã đổi ngày thêm lần nữa thì nút không làm gì và nói ra (HANG-DOI-GIU-SO-01).
  ["đổi ngày rồi Hoàn tác, hai lượt liền", [], { lam: (g) => { doiRoiHoanTac(g, "2026-08-21"); doiRoiHoanTac(g, "2026-08-22"); }, so: { [RA_NGAY]: ["2026-09-20"] } }],
  ["hai lượt Hoàn tác mà ngày cũ vào sổ ba lần, đè cả ngày người khác sửa", ["DE-NGUOI-KHAC", "GHI-HAI-LAN"], { lam: (g) => { doiRoiHoanTac(g, "2026-08-21"); doiRoiHoanTac(g, "2026-08-22"); g.nguoiKhacGhi(RA_NGAY, "2026-08-25"); g.trangGhi(RA_NGAY, ["2026-08-25"], ["2026-09-20"]); }, so: { [RA_NGAY]: ["2026-09-20"] } }],
  ["Hoàn tác lần hai mà ngày không về, màn im", ["SO-CU-DE-MOI"], { lam: (g) => { doiRoiHoanTac(g, "2026-08-21"); g.dinhGo(RA_NGAY, "2026-08-22", [], { nut: true }); g.trangGhi(RA_NGAY, ["2026-09-20"], ["2026-08-22"]); g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); }, so: { [RA_NGAY]: ["2026-08-22"] } }],
  // Hoàn tác không ghi được: câu báo có hiện rồi mất (v449) khác với chưa hề có câu nào (v445). Gộp làm một thì lỗi im lặng bị nhận thành v449.
  ["Hoàn tác không ghi, câu báo có hiện rồi tự mất", ["SO-CU-BAO-MAT"], { lam: hoanTacHong(), so: NGAY_MOI, daNoi: TU_CHOI }],
  ["Hoàn tác không ghi, chưa hề có câu nào", ["SO-CU-DE-MOI"], { lam: hoanTacHong(), so: NGAY_MOI }],
  ["Hoàn tác không ghi, màn chỉ nói về lượt dán", ["SO-CU-DE-MOI"], { lam: hoanTacHong(), so: NGAY_MOI, daNoi: "Các số vừa dán chưa ghi vì sổ vừa đổi." }],
  ["câu báo của lần bấm trước không đỡ cho lần Hoàn tác im lặng sau", ["SO-CU-DE-MOI"], { lam: hoanTacHong((g) => { g.nghe([TU_CHOI]); g.nghe([]); }), so: NGAY_MOI }],
  ["câu báo cũ còn trên màn, thêm chữ về một giá khác: vẫn chưa nói gì về lần Hoàn tác này", ["SO-CU-DE-MOI"], { lam: (g) => { hoanTacHong(() => g.nghe([TU_CHOI]))(g); g.nghe([`${TU_CHOI} Chưa lưu Đơn giá (41.990.000 đ).`]); }, so: NGAY_MOI }],
  ["hai lần bấm đều bị từ chối bằng cùng một câu, câu tắt rồi hiện lại", ["SO-CU-BAO-MAT"], { lam: (g) => { hoanTacHong((x) => { x.nghe([TU_CHOI]); x.nghe([]); })(g); g.nghe([TU_CHOI]); }, so: NGAY_MOI, daNoi: [] }],
  ["người gõ đọc câu Chưa lưu rồi tự đóng: đã báo đủ", [], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.nghe([CHUA_LUU_A]); g.docXong(CHUA_LUU_A); g.nghe([]); }, so: { [A]: ["1000"] } }],
  ["câu Chưa lưu trang tự cất đi, không ai đóng", ["BAO-ROI-MAT"], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.nghe([CHUA_LUU_A]); g.nghe([]); }, so: { [A]: ["1000"] } }],
  ["đóng câu cũ rồi gõ lại đúng số đó: câu cũ không đỡ cho lần sau", ["MAT-IM"], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.nghe([CHUA_LUU_A]); g.docXong(CHUA_LUU_A); g.nghe([]); g.dinhGo(A, "41010000", ["1000"]); }, so: { [A]: ["1000"] } }],
  ["câu Chưa lưu nói về số đã có trong sổ, người gõ đọc rồi đóng: vẫn là báo sai", ["BAO-SAI"], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.trangGhi(A, ["1000"], ["41010000"]); g.nghe([CHUA_LUU_A]); g.docXong(CHUA_LUU_A); g.nghe([]); }, so: { [A]: ["41010000"] } }],
  ["đã báo chưa lưu, người gõ đóng câu rồi trang tự ghi số đó", ["BAO-SAI"], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.nghe([CHUA_LUU_A]); g.docXong(CHUA_LUU_A); g.nghe([]); g.trangGhi(A, ["1000"], ["41010000"]); }, so: { [A]: ["41010000"] } }],
  ["đóng câu cũ, gõ lại đúng số đó và lần này vào sổ: không phải báo sai", [], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.nghe([CHUA_LUU_A]); g.docXong(CHUA_LUU_A); g.nghe([]); g.dinhGo(A, "41010000", ["1000"]); g.trangGhi(A, ["1000"], ["41010000"]); }, so: { [A]: ["41010000"] } }],
  ["đóng một câu không nói chưa lưu: chưa phải là đã báo", ["BAO-ROI-MAT"], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.nghe(["Giá 41.010.000 đ cao hơn thường lệ."]); g.docXong("Giá 41.010.000 đ cao hơn thường lệ."); g.nghe([]); }, so: { [A]: ["1000"] } }],
  ["câu của lượt dán trước không đỡ cho lượt dán im lặng sau", ["MAT-IM"], { lam: (g) => { g.dinhGo(B, "41020000", [], { cum: 1 }); g.nghe(["Các số vừa dán chưa ghi vì sổ vừa đổi."]); g.nghe([]); g.trangGhi(B, ["1000"], ["41020000"]); g.dinhGo(A, "41010000", [], { cum: 2 }); }, so: { [A]: ["1000"], [B]: ["41020000"] } }],
  ["Hoàn tác lần hai bị nút từ chối vì ngày đã đổi thêm", [], { lam: (g) => { doiRoiHoanTac(g, "2026-08-21"); g.dinhGo(RA_NGAY, "2026-08-22", [], { nut: true }); g.trangGhi(RA_NGAY, ["2026-09-20"], ["2026-08-22"]); g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); g.tuBo(RA_NGAY, "2026-09-20"); }, so: { [RA_NGAY]: ["2026-08-22"] } }],
  ["nút nói chưa hoàn tác gì mà vẫn ghi, làm mất ngày vừa đổi", ["GHI-SO-BO", "MAT-IM"], { lam: (g) => { g.dinhGo(RA_NGAY, "2026-08-22", [], { nut: true }); g.trangGhi(RA_NGAY, ["2026-09-01"], ["2026-08-22"]); g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); g.tuBo(RA_NGAY, "2026-09-20"); g.trangGhi(RA_NGAY, ["2026-08-22"], ["2026-09-20"]); }, so: { [RA_NGAY]: ["2026-09-20"] } }],
  ["lần bấm đầu đang gửi, bấm nữa bị từ chối, rồi lần đầu vào sổ", [], { lam: (g) => { g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); g.tuBo(RA_NGAY, "2026-09-20"); g.trangGhi(RA_NGAY, ["2026-08-20"], ["2026-09-20"]); }, so: { [RA_NGAY]: ["2026-09-20"] } }],
  ["lần bấm đầu đang gửi, bấm nữa bị từ chối mà cả hai lần đều ghi", ["GHI-SO-BO"], { lam: (g) => { g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); g.tuBo(RA_NGAY, "2026-09-20"); for (const x of [1, 2]) g.trangGhi(RA_NGAY, [`2026-08-0${x}`], ["2026-09-20"]); }, so: { [RA_NGAY]: ["2026-09-20"] } }],
  ["bỏ bằng Esc, gõ lại đúng số đó một lần mà ghi hai lần", ["GHI-HAI-LAN"], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.tuBo(A, "41010000"); g.dinhGo(A, "41010000", ["1000"]); for (const x of ["1000", "2000"]) g.trangGhi(A, [x], ["41010000"]); }, so: { [A]: ["41010000"] } }],
  ["bấm Hoàn tác một lần mà ghi hai lần", ["GHI-HAI-LAN"], { lam: (g) => { g.dinhGo("11:ngay", "2026-09-20", [], { nut: true }); for (const x of [1, 2]) g.trangGhi("11:ngay", [`2026-08-0${x}`], ["2026-09-20"]); }, so: { "11:ngay": ["2026-09-20"] } }],
  ["đã bỏ bằng Esc mà vẫn vào sổ", ["GHI-SO-BO"], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.tuBo(A, "41010000"); g.trangGhi(A, ["1000"], ["41010000"]); }, so: { [A]: ["41010000"] } }],
  ["không vào sổ mà màn nói đã lưu", ["BAO-DA-LUU"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, cau: "Đã lưu Đơn giá (41.010.000 đ)" }],
  ["vào sổ và màn nói đã lưu", [], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] }, cau: "Đã lưu Đơn giá (41.010.000 đ)" }],
  ["dán một phần vào sổ, màn đếm đúng và nêu số chưa vào", [], { lam: DAN([A, "41010000"]), so: { [A]: ["41010000"], [B]: ["1000"] }, cau: "Ghi được 1/2 giá. Chưa lưu Đơn giá (41.020.000 đ): sổ vừa đổi." }],
  ["dán một phần vào sổ, màn chỉ đếm mà không nêu số nào", ["MAT-IM"], { lam: DAN([A, "41010000"]), so: { [A]: ["41010000"], [B]: ["1000"] }, cau: "Ghi được 1/2 giá." }],
  ["dán một phần vào sổ, màn đếm thừa", ["BAO-DA-LUU"], { lam: DAN([A, "41010000"]), so: { [A]: ["41010000"], [B]: ["1000"] }, cau: "Ghi được 2/2 giá. Chưa lưu Đơn giá (41.020.000 đ): sổ vừa đổi." }],
  ["dán một phần vào sổ, màn nói đã ghi hết", ["BAO-DA-LUU"], { lam: DAN([A, "41010000"]), so: { [A]: ["41010000"], [B]: ["1000"] }, cau: "Đã ghi 2 giá. Chưa lưu Đơn giá (41.020.000 đ): sổ vừa đổi." }],
  ["dán một phần vào sổ, màn đếm thiếu", ["BAO-SAI"], { lam: DAN([A, "41010000"]), so: { [A]: ["41010000"], [B]: ["1000"] }, cau: "Ghi được 0/2 giá. Chưa lưu Đơn giá (41.020.000 đ): sổ vừa đổi." }],
  ["bảo xóa rồi Enter mà sổ còn, màn im", ["XOA-ROI"], { lam: (g) => g.dinhXoa(A, ["1000"]), so: { [A]: ["1000"] } }],
  ["bảo xóa mà sổ còn, màn có nêu đúng ô", [], { lam: (g) => g.dinhXoa("11:phi", ["250000"]), so: { "11:phi": ["250000"] }, cau: "Chưa lưu Neo của XE-11: sổ vừa đổi.", ten: XE }],
  ["trang hết việc mà ô vẫn báo đang lưu", ["BAO-SAI"], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] }, cho: { cho: true, dangLuu: true } }],
);
const GIUA = [
  ["màn lùi về số cũ sau khi đã lưu", ["MAN-LUI"], (g) => goVao(A, "41010000")(g)],
  ["đã gõ số mới hơn, màn hiện số mới", [], (g) => { goVao(A, "41010000")(g); g.dinhGo(A, "41020000"); }],
];
for (const [ten, mong, viec] of GIAY) test(`tờ giấy: ${ten}`, () => assert.deepEqual(ket(viec), mong));
for (const [ten, mong, lam] of GIUA) {
  test(`tờ giấy giữa chừng: ${ten}`, () => {
    const g = toGiay();
    lam(g);
    g.nhinGiua({ so: () => ["41010000"], man: [[A, { hien: [mong.length ? "1000" : "41020000"], cho: false }]] });
    assert.deepEqual(g.loi.map((x) => x.loai), mong);
  });
}
test("tờ giấy: loại lỗi nào cũng có tình huống viết tay", () => {
  assert.deepEqual([...new Set([...GIAY, ...GIUA].flatMap(([, mong]) => mong))].sort(), Object.keys(LUAT).sort());
});

test("cùng seed ra cùng chuỗi; chuỗi đi qua JSON không đổi", () => {
  for (let hat = 1; hat <= 50; hat += 1) {
    assert.deepEqual(sinh(hat), sinh(hat));
    assert.deepEqual(JSON.parse(JSON.stringify(sinh(hat))), sinh(hat));
  }
  assert.notDeepEqual(sinh(1), sinh(2));
});

test("mọi nhóm thao tác đều được bộ sinh dùng tới", () => {
  const gap = new Set();
  for (let hat = 1; hat <= 400; hat += 1) for (const x of JSON.stringify(sinh(hat)).matchAll(/"(?:lam|viec|phim)":"([^"]+)"/g)) gap.add(x[1]);
  for (const x of ["luot", "xoa", "dan", "doi-ngay", "hoan-tac", "esc", "nguoi-khac", "chen", "tin", "cho", "mang", "xong", "het", "ghi", "mat-truoc", "mat-sau", "ban", "Tab", "Enter", "ArrowDown"]) assert.ok(gap.has(x), x);
  assert.ok(Object.keys(NHOM).length > 5);
});

test("rút gọn: chỉ giữ thứ còn cần để ra lỗi", async () => {
  const can = (c) => { const chu = JSON.stringify(c); return chu.includes('"lam":"chen"') && chu.includes('"viec":"mat-sau"'); };
  let hat = 1;
  while (!can(sinh(hat))) hat += 1;
  const goc = sinh(hat), { chuoi, het } = await rutGon(goc, async (c) => can(c));
  assert.equal(het, true);
  assert.equal((await rutGon(goc, async (c) => can(c), { han: 0 })).het, false, "hết giờ thì phải nói là chưa rút tới cùng");
  assert.ok(can(chuoi));
  assert.ok(chuoi.buoc.length <= 3 && chuoi.buoc.length < goc.buoc.length, `còn ${chuoi.buoc.length} bước`);
  assert.deepEqual(dauHieu(chuoi, { loai: "MAT-IM", o: A }).co, ["chen", "mat-sau"]);
});

test("rút gọn bám đúng số bị mất, không trượt sang lỗi khác cùng loại", async () => {
  // Hai số mất vì hai nguyên nhân: 41.010.000 mất vì có chuyến chen vào, 41.020.000 mất vì Esc. So lỏng (cùng loại, cùng cột) thì rút còn Esc cũng "vẫn lỗi".
  const loiCua = (c) => c.buoc.flatMap((b) => ({ chen: [{ loai: "MAT-IM", o: A, so: "41010000", ke: "a" }], esc: [{ loai: "MAT-IM", o: B, so: "41020000", ke: "b" }] }[b.lam] ?? []));
  const goc = { phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: [{ lam: "chen", truoc: 13 }, { lam: "tin" }, { lam: "esc" }] };
  for (const loi of loiCua(goc)) {
    const { chuoi } = await rutGon(goc, async (c) => loiCua(c).some((x) => cungLoi(x, loi)));
    assert.deepEqual(loiCua(chuoi), [loi]);
  }
  assert.equal(cungLoi({ loai: "TREO", o: null, ke: "a" }, { loai: "TREO", o: null, ke: "b" }), false, "lỗi không có ô thì phải giống câu kể");
});

test("baseline: thừa một lỗi là đỏ, thiếu một lỗi cũng đỏ", () => {
  const x = (loai, o, so) => ({ loai, o, so });
  assert.deepEqual(soVoiMong([x("SAI-O", A, "1")], [x("SAI-O", A, "1")]), { moi: [], het: [], loiMoi: [] });
  assert.deepEqual(soVoiMong([x("SAI-O", A, "1"), x("MAT-IM", B, "2")], [x("SAI-O", A, "1")]), { moi: [`MAT-IM ${B} 2`], het: [], loiMoi: [x("MAT-IM", B, "2")] });
  assert.deepEqual(soVoiMong([], [x("SAI-O", A, "1")]), { moi: [], het: [`SAI-O ${A} 1`], loiMoi: [] });
  assert.deepEqual(soVoiMong([x("SAI-O", A, "1"), x("SAI-O", A, "2")], [x("SAI-O", A, "1")]).moi, [`SAI-O ${A} 2`], "số thứ hai rơi vào cùng ô cũng là lỗi mới");
});

test("baseline: mỗi ca khai đủ, không ca nào mang theo cách nhận lỗi ở chuỗi khác", () => {
  const ds = docCa();
  assert.ok(ds.length >= 10);
  for (const ca of ds) {
    assert.ok(ca.ten && ca.chuoi?.buoc?.length, ca.file);
    for (const m of ca.mong) assert.ok(m.loai in LUAT, `${ca.file}: ${m.loai}`);
    if (ca.banGoc) assert.ok(ca.nguon?.ci && ca.nguon.hat === ca.chuoi.hat && /^[0-9a-f]{40}$/.test(ca.nguon.banMa), `${ca.file}: chuỗi gốc phải nói lấy ở lượt CI nào`);
    if (ca.nguon?.chuoiDayDu) assert.equal(ds.find((x) => x.file === ca.nguon.chuoiDayDu)?.banGoc?.hat, ca.chuoi.hat, `${ca.file}: phải còn chuỗi đầy đủ của cùng seed`);
    if (ca.mongGoc) assert.ok(ca.banGoc && (ca.mong.length || ca.daSua) && ca.mongGoc.length > ca.mong.length && !soVoiMong(ca.mongGoc, ca.mong).het.length, `${ca.file}: mongGoc phải giữ nguyên mọi lỗi của mong, chỉ được thêm`);
    if ("hutGoc" in ca) assert.ok(ca.banGoc && ca.hutGoc > 0, `${ca.file}: hutGoc chỉ nói về chuỗi gốc có cú bấm hụt`);
    if (ca.chuaBaseline) assert.ok(!ca.banGoc && ca.nguon?.hat === ca.chuaBaseline.chuoi?.hat && ca.chuaBaseline.vi && ca.chuaBaseline.gap.length, `${ca.file}: chuỗi chưa ổn định thì nói vì sao và không được làm banGoc`);
    assert.equal("vung" in ca, false, `${ca.file}: một ca chỉ nói về đúng chuỗi của nó`);
  }
});

// PR chạy đúng một bộ đã biết; seed mới chỉ ở lượt đêm và chạy tay. Lẫn hai thứ thì PR đỏ vì lỗi có sẵn của web, không phải vì chính nó.
test("seed cố định: mỗi seed một dòng, lỗi khai đủ thẻ, loại, ô, số", () => {
  const hat = SEED_CO_DINH.map((x) => x.hat);
  assert.ok(hat.length + HAT_XANH.length >= 25, "lỗi hết thì seed sang HAT_XANH, không bỏ");
  assert.equal(new Set([...hat, ...HAT_XANH]).size, hat.length + HAT_XANH.length, "seed không lặp");
  const the = new Set(docCa().map((c) => c.the));
  for (const { hat: h, mong } of SEED_CO_DINH) {
    assert.ok(mong.every((m) => the.has(m.the)), `hạt ${h}: thẻ không có trong ca/`);
    assert.ok(Number.isInteger(h) && mong.length, `hạt ${h}: chạy đúng hết thì để ở HAT_XANH`);
    for (const m of mong) assert.ok(m.the && m.loai in LUAT && /^\d+:[a-z]+$/.test(m.o) && m.so, `hạt ${h}: ${JSON.stringify(m)}`);
  }
});

// Mọi lỗi đã khai phải hết. Chỗ còn lại chỉ được là các câu chờ chủ chọn (docs/decisions/nhap-lieu-01.md), và danh sách chỉ được bớt: lỗi mới thì sửa mã.
test("lỗi còn được phép ra chỉ gồm câu chờ chủ và chỉ được ngắn đi", () => {
  const CHO = { v417: "chuyến mới đã hiện trên bảng", v418: "gõ theo hàng ở", v425: "v425" };
  const con = [...docCa().flatMap((c) => [[c.file, c.the, c.mong], [`${c.file}#goc`, c.theGoc, c.mongGoc ?? []]]), ...SEED_CO_DINH.map((x) => [String(x.hat), x.mong[0].the, x.mong])].filter(([, , mong]) => mong.length);
  const DA_CO = ["v417.json", "v425.json", "v445-hoan-tac.json#goc", "4001", "4057", "4063", "4070", "4104", "4109"];
  assert.deepEqual(con.map(([ten]) => ten).filter((ten) => !DA_CO.includes(ten)), []);
  const moCua = fs.readFileSync(path.join(__dirname, "../../docs/decisions/nhap-lieu-01.md"), "utf8").match(/CÒN MỞ, chưa ai chọn[\s\S]*?\n- /)?.[0] ?? "";
  for (const [ten, the] of con) assert.ok(the in CHO && moCua.includes(CHO[the]), `${ten}: chủ đã chọn thì sửa mã rồi để mong về []`);
});

test("workflow: PR không tìm bằng seed mới; lượt đêm và chạy tay có lượt sạch và lượt đầy đủ, mỗi lượt một job, đỏ là đỏ", () => {
  const yml = fs.readFileSync(path.join(__dirname, "../../.github/workflows/nhap-lieu-dem.yml"), "utf8"), buoc = yml.split(/\n(?= {6}- )/).slice(1);
  const voi = (chu) => { const ra = buoc.filter((b) => b.includes(chu)); assert.equal(ra.length, 1, chu); return ra[0]; };
  assert.match(voi("chay.js --luot"), /\n {8}if: \$\{\{ matrix\.luot != 'cai-loi' \}\}\n/);
  assert.match(voi("actions/upload-artifact"), /\n {8}if: \$\{\{ always\(\) && matrix\.luot != 'cai-loi' \}\}\n/);
  assert.match(voi("dot-bien.js"), /\n {8}if: \$\{\{ matrix\.luot == 'cai-loi' \}\}\n/);
  assert.match(yml, /\n {2}schedule:\n/);
  assert.match(yml, /\n {2}workflow_dispatch:\n/);
  // Lệnh phải đúng nguyên dòng: thêm "|| true", ghi cứng seed hay bỏ --ra đều làm mất ý nghĩa của lượt tìm mà job vẫn xanh.
  const dong = (chu) => assert.ok(yml.split("\n").includes(chu), chu.trim());
  dong(`        luot: \${{ fromJSON(github.event_name == 'pull_request' && '["cai-loi"]' || '["cai-loi", "sach", "day-du"]') }}`);
  dong("      fail-fast: false");
  dong("      LUOT: ${{ matrix.luot }}");
  dong("      HAT: ${{ inputs.seed != 0 && inputs.seed || github.run_number }}");
  dong("      PHUT: ${{ inputs.minutes || 15 }}");
  dong("    - cron: '10 20 * * *'   # 03:10 giờ Việt Nam, sau Flaky nightly");
  dong("        run: node scripts/kiem-nhap-lieu/dot-bien.js");
  dong('        run: node scripts/kiem-nhap-lieu/chay.js --luot "$LUOT" --phut "$PHUT" --hat "$HAT" --ra "$RUNNER_TEMP/nhap-lieu" --json "$RUNNER_TEMP/nhap-lieu/tong-ket.json"');
  dong("          path: ${{ runner.temp }}/nhap-lieu");
  assert.doesNotMatch(yml, /\n {4}if:/, "job không có điều kiện riêng");
  assert.doesNotMatch(yml, /continue-on-error/);
  // Chạm hạn của bước thì mất tổng kết.
  const phut = /\n {8}options: \[(.+)\]\n/.exec(yml)[1].split(",").map((x) => Number(x.replaceAll("'", "")));
  assert.ok(phut.length && Math.max(...phut) + 5 <= Number(/\n {8}timeout-minutes: (\d+)\n/.exec(voi("chay.js --luot"))[1]));
});

test("lượt sạch: bộ sinh thật sự không ra thao tác nào đã nói là không kiểm, và vẫn còn đủ việc để làm", () => {
  assert.ok(Object.keys(NGOAI_SACH).every((k) => k in NHOM), "tên nhóm viết sai thì không tắt được gì");
  const gap = new Set();
  let so = 0;
  for (let hat = 0; hat < 3000; hat += 1) {
    const chu = JSON.stringify(sinh(hat, { tat: Object.keys(NGOAI_SACH) }));
    for (const x of chu.matchAll(/"(?:lam|viec|phim)":"([^"]+)"/g)) gap.add(x[1]);
    so += chu.match(/"so":"/g)?.length ?? 0;
  }
  assert.deepEqual([...gap].sort(), ["Enter", "ban", "cho", "esc", "ghi", "het", "luot", "mang", "mat-sau", "mat-truoc", "xong"]);
  assert.ok(so / 3000 > 4, `trung bình ${so / 3000} số mỗi chuỗi`);
});

test("tắt hang-rieng chỉ bỏ gõ theo hàng ở sổ có cột phí riêng", () => {
  const cot = new Set();
  for (let hat = 0; hat < 600; hat += 1) { const c = sinh(hat, { tat: ["hang-rieng"] }); if (JSON.stringify(c.buoc).includes('"phim":"Tab"')) cot.add(c.mau.cot); }
  assert.deepEqual([...cot], ["khac"]);
});

// So với lượt đầy đủ, lượt sạch thiếu đúng những gì nó nói. Tắt một nhóm có thể kéo theo tình huống khác biến mất: phụ phí ở cột Khác chỉ có trong
// nhóm "Tab sang phụ phí". Thiếu mà không có tên ở đây thì đỏ.
test("lượt sạch: mọi tình huống nó không bao giờ gặp đều có tên trong phạm vi được in ra", () => {
  const net = (chuoi) => {
    const ra = new Set(), them = (x) => {
      if (x.lam) ra.add([x.lam, typeof x.viec === "string" ? x.viec : "", x.lam === "nguoi-khac" && x.o.endsWith(":ngay") ? "ngay" : x.tra ?? ""].join(":"));
      else { ra.add(`gõ ${x.o.split(":")[1]} ở sổ ${chuoi.mau.cot}`); ra.add(`phím ${x.phim}`); if (x.giua) ra.add(`giữa số:${x.giua.viec}`); }
    };
    for (const b of chuoi.buoc) for (const x of [b, ...(Array.isArray(b.viec) ? b.viec : [])]) them(x);
    return ra.add(`nhịp ${chuoi.nhip}`).add(`sổ ${chuoi.mau.cot}`);
  };
  const het = (tat) => { const ra = new Set(); for (let hat = 0; hat < 4000; hat += 1) for (const x of net(sinh(hat, { tat }))) ra.add(x); return ra; };
  const sach = het(Object.keys(NGOAI_SACH)), thieu = [...het([])].filter((x) => !sach.has(x));
  const TEN = { "phím Tab": "Tab sang phụ phí", "phím ArrowDown": "phím mũi tên", "dan::": "dán cột giá", "xoa::": "xóa trắng phụ phí", "chen::": "chuyến mới chen vào", "doi-ngay::chuyen": "đổi ngày", "doi-ngay::giu": "đổi ngày",
    "hoan-tac::": "Hoàn tác", "nguoi-khac::": "người khác sửa cùng lúc", "nguoi-khac::ngay": "người khác chuyển chuyến đi", "gõ phi ở sổ khac": "phụ phí ở cột Khác", "tin::": "trang đọc lại sổ giữa lúc gõ" };
  assert.deepEqual(thieu.sort(), Object.keys(TEN).sort());
  assert.deepEqual([...new Set(Object.values(TEN))].sort(), [...Object.values(NGOAI_SACH), ...KEM_SACH].sort());
});

test("lượt sạch: từ chối có báo vẫn là vi phạm, trừ số còn đang gõ dở trong ô mở", () => {
  const x = { o: A, so: "1" };
  for (const [ten, kq, dung] of [
    ["không gì bị từ chối", {}, []],
    ["một số bị từ chối, màn có báo", { coBao: [x] }, ["TU-CHOI-VO-CO"]],
    ["số cuối còn nằm trong ô đang mở", { coBao: [x], goDo: { o: A, so: "1" } }, []],
    ["số gõ dở là số khác", { coBao: [x], goDo: { o: A, so: "2" } }, ["TU-CHOI-VO-CO"]],
    ["số gõ dở ở ô khác", { coBao: [x], goDo: { o: B, so: "1" } }, ["TU-CHOI-VO-CO"]],
    ["đòi Thử lại khi mạng chưa hỏng lần nào", { thuLaiVoCo: true }, ["THU-LAI-VO-CO"]],
  ]) assert.deepEqual(luatSach(kq).map((l) => l.loai), dung, ten);
});

// Luật của lượt tìm: không đoán. Vi phạm ngoài danh sách của đúng chuỗi đó là chưa nhận diện, và phần chưa chạy được thì không bao giờ là đạt.
test("kết quả một chuỗi: chỉ chạy trọn mà sạch, hay đúng từng lỗi đã khai, mới không đỏ", () => {
  const x = (loai, o, so) => ({ loai, o, so }), cu = x("SAI-O", A, "1"), khac = x("MAT-IM", B, "2"), du = [{ ma: 0, lam: "luot", hut: false }];
  const kq = (them) => ({ loi: [], hut: 0, hong: null, vetBuoc: du, ...them });
  for (const [ten, dung, luot, mong] of [
    ["chạy trọn, không gì sai", "dat", kq()],
    ["chuỗi ngẫu nhiên gặp một lỗi", "chua-nhan-dien", kq({ loi: [cu] })],
    ["đúng danh sách", "khop-baseline", kq({ loi: [cu] }), [cu]],
    ["thêm một lỗi ngoài danh sách", "chua-nhan-dien", kq({ loi: [cu, khac] }), [cu]],
    ["cùng ô, cùng loại, khác số", "chua-nhan-dien", kq({ loi: [{ ...cu, so: "9" }] }), [cu]],
    ["thiếu một lỗi đã khai", "het-loi-cu", kq({ loi: [cu] }), [cu, khac]],
    ["bấm hụt", "khong-ket-luan", kq({ hut: 1 })],
    ["bấm hụt nên thiếu lỗi đã khai: không phải là hết lỗi", "khong-ket-luan", kq({ hut: 1 }), [cu]],
    ["bấm hụt dù đúng danh sách", "khong-ket-luan", kq({ loi: [cu], hut: 1 }), [cu]],
    ["bộ kiểm hỏng", "khong-ket-luan", kq({ hong: "hết giờ chờ", vetBuoc: null })],
    ["không có vết từng bước", "khong-ket-luan", kq({ vetBuoc: null })],
    ["bộ kiểm hỏng sau khi đã thấy lỗi: lỗi đó vẫn là thật", "chua-nhan-dien", kq({ loi: [cu], hong: "hết giờ chờ", vetBuoc: null })],
    ["bấm hụt và có lỗi", "chua-nhan-dien", kq({ loi: [cu], hut: 1 })],
  ]) assert.equal(ketQua(luot, mong), dung, ten);
  // Lỗi của chính các thẻ, gặp ở chuỗi ngẫu nhiên: giống từng chữ vẫn là chưa nhận diện.
  for (const ca of docCa().filter((c) => c.mong.length)) assert.equal(ketQua(kq({ loi: ca.mong })), "chua-nhan-dien", ca.file);
});

// Vết của một lượt chạy: từng bước, số của nó trong chuỗi gốc, làm được hay bấm hụt. `v(0, "luot", "hut")`.
const v = (ma, lam, hut) => ({ ma, lam, hut: hut === "hut" });

test("mỗi bước mang số riêng, rút gọn thì số không đổi", () => {
  for (let hat = 1; hat <= 300; hat += 1) {
    const chuoi = sinh(hat), ma = chuoi.buoc.map((b) => b.ma), goc = new Map(chuoi.buoc.map((b) => [b.ma, b]));
    assert.equal(new Set(ma).size, ma.length);
    assert.ok(ma.every(Number.isInteger));
    for (const con of [...nhoHon(chuoi)].slice(0, 30)) for (const b of con.buoc) assert.equal(goc.get(b.ma)?.lam, b.lam, `hạt ${hat}`);
  }
});

test("bộ sinh: Hoàn tác luôn có một lần chuyển tháng đứng trước, không thì chẳng có nút nào để bấm", () => {
  let lan = 0;
  for (let hat = 1; hat <= 1000; hat += 1) {
    let choHoanTac = 0;
    for (const b of sinh(hat).buoc) {
      if (b.lam === "doi-ngay" && b.tra === "chuyen") choHoanTac += 1;
      if (b.lam === "hoan-tac") { lan += 1; assert.ok(choHoanTac > 0, `hạt ${hat}`); choHoanTac -= 1; }
    }
  }
  assert.ok(lan > 100, `chỉ ${lan} lần Hoàn tác`);
});

test("tổng kết nói phần nào chưa được gõ, không coi bước hụt là đã kiểm", () => {
  const go = { lam: "luot", tu: A, viec: [{ o: A, so: "1", phim: "Enter" }, { lam: "nguoi-khac", o: B, so: "9" }, { o: B, so: "2", phim: null }] }, tong = { viec: {}, soDinh: 0, soGo: 0 };
  const buoc = [go, go, { lam: "dan", tu: A, so: ["3", "4"] }, { lam: "doi-ngay" }, { lam: "mang" }].map((b, ma) => ({ ...b, ma }));
  doPhu(tong, { buoc }, { vetBuoc: [v(0, "luot"), v(1, "luot", "hut"), v(2, "dan"), v(3, "doi-ngay", "hut"), v(4, "mang")], vet: ["gõ 1 cho 11:gia Enter", "gõ 2 cho 12:gia ", "hụt 11:gia", "dán 3,4 từ 11:gia", "hụt dán"] });
  assert.equal(kePhu(tong), "Đã làm trọn 2/4 bước phải bấm, gõ 4/6 số. Hụt: gõ liền 1/2, đổi ngày 1/1.");
  assert.match(kePhu(doPhu({ viec: {}, soDinh: 0, soGo: 0 }, { buoc }, { vetBuoc: null, vet: [] })), /trọn 0\/4 bước phải bấm, gõ 0\/6 số/, "trang chết giữa chừng thì không bước nào được tính là đã làm");
});

test("unknown không được dùng để đóng thẻ: bộ nhanh không báo lỗi cũ đã hết", async () => {
  // Chỉ hỏng ở ca có lỗi đã khai: đó là chỗ duy nhất có thẻ để đóng nhầm.
  const coThe = docCa().filter((ca) => ca.mong.length).map((ca) => JSON.stringify(ca.chuoi));
  const voi = (kq) => chayNhanh({ chay: async (chuoi) => ({ loi: [], hut: 0, hong: null, ...(coThe.includes(JSON.stringify(chuoi)) && kq) }) });
  assert.ok((await voi({})).het.length > 0, "đối chứng: chạy đủ mà không còn lỗi thì có báo đã hết");
  const hong = await voi({ hong: "hết giờ chờ" }), hut = await voi({ hut: 1 });
  assert.deepEqual([hong.het, hong.hong], [[], "hết giờ chờ"]);
  assert.deepEqual([hut.het, hut.loi.map((x) => x.loai)], [[], ["HUT"]]);
});

// Cài lỗi ngược chỉ được nói "bắt được" khi tiến trình con tự chạy xong và đỏ đúng vì lỗi đã đoán. Các tiến trình ở đây là tiến trình thật.
const LOI_DUNG = { loai: "SAI-O", luat: "I1", o: "13:gia", so: "1", ke: "41020000 gõ cho 12:gia mà vào 13:gia" };
const SAI_O = dotBien.LOI_CAI.find((x) => x.ten === "sai-o");
const kqCon = (them) => ({ hat: "x", loi: [], lan: 1, hong: null, het: [], ...them });
function voiThuMuc(lam) {
  const thuMuc = fs.mkdtempSync(path.join(os.tmpdir(), "kiem-dot-bien-"));
  try { return lam(thuMuc); } finally { fs.rmSync(thuMuc, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}
const chayMa = (ma, { json, han = 20_000 } = {}) => voiThuMuc((thuMuc) => {
  const ra = path.join(thuMuc, "kq.json"), ghi = json === undefined ? "" : `require("fs").writeFileSync(${JSON.stringify(ra)}, ${JSON.stringify(typeof json === "string" ? json : JSON.stringify(json))});`;
  const con = dotBien.chayCon(["-e", `${ghi}${ma}`], { han });
  return dotBien.ketLuan(con, fs.existsSync(ra) ? fs.readFileSync(ra, "utf8") : null);
});
const thoatVi = (cau) => `console.error(${JSON.stringify(cau)}); process.exit(1)`, NEM = thoatVi(LOI_DUNG.ke);

test("cài lỗi ngược: tiến trình con phải tự chạy xong và nói khớp với file kết quả", () => {
  assert.equal(chayMa("", { json: kqCon() }).kieu, "xanh");
  const dung = chayMa(NEM, { json: kqCon({ loi: [LOI_DUNG] }) });
  assert.deepEqual([dung.kieu, dung.loi], ["do", [LOI_DUNG]]);
  // Mọi ca dưới đây đều có thể đã ghi ra đúng loại lỗi đang chờ, vẫn không được tính là bắt được.
  const coLoi = kqCon({ loi: [LOI_DUNG] });
  for (const [ten, ma, them, vi] of [
    ["treo", "setTimeout(() => {}, 6000)", { json: coLoi, han: 1500 }, /quá hạn 1.5 giây/],
    // Trên Windows, tiến trình bị giết thoát mã 1 và không có signal, y như test đỏ thật: chỉ câu lỗi nó in ra mới phân biệt được.
    ["bị giết", 'process.kill(process.pid, "SIGKILL")', { json: coLoi }, /bị dừng bởi|lý do khác/],
    ["mã thoát lạ", "process.exit(7)", { json: coLoi }, /thoát mã 7/],
    ["chết trước khi ghi", NEM, {}, /không ghi kết quả/],
    ["thoát 0 mà không ghi", "", {}, /không ghi kết quả/],
    ["file ghi dở", NEM, { json: JSON.stringify(coLoi).slice(0, 40) }, /không đọc được/],
    ["file thiếu phần", NEM, { json: { loi: [LOI_DUNG] } }, /thiếu phần/],
    ["bộ kiểm hỏng sau khi đã thấy lỗi", NEM, { json: kqCon({ loi: [LOI_DUNG], hong: "hết giờ chờ" }) }, /hết giờ chờ/],
    ["thoát 0 mà có lỗi", "", { json: coLoi }, /thoát 0/],
    ["đỏ mà không có lỗi nào", NEM, { json: kqCon() }, /không có lỗi nào/],
    ["đỏ vì chuyện khác", thoatVi("chuyện khác"), { json: coLoi }, /lý do khác/],
  ]) {
    const kl = chayMa(ma, them);
    assert.equal(kl.kieu, "hong", ten);
    assert.match(kl.vi, vi, ten);
  }
  assert.equal(dotBien.ketLuan(dotBien.chayCon([], { han: 1000, spawn: () => ({ status: null, signal: null, error: new Error("ENOENT") }) }), JSON.stringify(coLoi)).kieu, "hong");
});

test("cài lỗi ngược: con bị dừng hay bộ kiểm hỏng thì cả lượt đỏ, không nói bắt được", (t) => {
  t.mock.method(console, "log", () => {});
  const tomTat = process.env.GITHUB_STEP_SUMMARY;
  delete process.env.GITHUB_STEP_SUMMARY; // kết quả giả không được lẫn vào trang tổng kết của CI
  const luot = (...cacLan) => {
    let lan = 0;
    const spawn = (lenh, doiSo) => {
      if (doiSo[0].endsWith("build-so-khach-pack.js")) return { status: 0, stdout: "", stderr: "" };
      const [kq, thoat] = cacLan[lan++];
      fs.writeFileSync(doiSo.at(-1), JSON.stringify(kq));
      return { status: kq.loi.length ? 1 : 0, signal: null, stdout: kq.loi[0]?.ke ?? "", stderr: "", ...thoat };
    };
    // Bản chép chỉ cần đúng file sẽ bị cài lỗi.
    const chep = () => {
      const thuMuc = fs.mkdtempSync(path.join(os.tmpdir(), "kiem-dot-bien-")), dich = path.join(thuMuc, dotBien.UNG_DUNG, SAI_O.file);
      fs.mkdirSync(path.dirname(dich), { recursive: true });
      fs.copyFileSync(path.join(__dirname, SAI_O.file), dich);
      return thuMuc;
    };
    const maCu = process.exitCode;
    try { return { ...dotBien.main(["sai-o"], { spawn, chep }), ma: process.exitCode }; } finally { process.exitCode = maCu; }
  };
  const chet = { status: null, signal: "SIGTERM", error: new Error("child terminated") }, coLoi = kqCon({ loi: [LOI_DUNG] });
  try {
    const dung = luot([kqCon()], [coLoi]);
    assert.deepEqual([dung.hong, dung.ma ?? 0], [0, 0]);
    assert.match(dung.dong[0], /^bắt được sai-o/);
    for (const lan of [[coLoi, chet], [kqCon({ loi: [LOI_DUNG], hong: "hỏng sau khi thấy lỗi" }), {}], [kqCon({ loi: [LOI_DUNG], hong: "hỏng sau khi thấy lỗi" }), chet]]) {
      const kq = luot([kqCon()], lan);
      assert.deepEqual([kq.hong, kq.ma], [1, 1]);
      assert.match(kq.dong[0], /^BỘ KIỂM HỎNG ở sai-o/);
    }
    assert.match(luot([kqCon()], [kqCon()]).dong[0], /^LỌT LƯỚI/);
    assert.match(luot([kqCon()], [kqCon({ loi: [{ ...LOI_DUNG, loai: "MAT-IM" }] })]).dong[0], /^SAI LÝ DO/);
    assert.throws(() => luot([kqCon(), chet]), /hỏng ngay ở đối chứng/);
    assert.throws(() => luot([coLoi]), /đối chứng đỏ/);
    assert.throws(() => luot([kqCon({ het: ["v417: SAI-O"] })]), /không còn ra lỗi đã khai/);
  } finally { if (tomTat !== undefined) process.env.GITHUB_STEP_SUMMARY = tomTat; }
});

test("cài lỗi ngược: file bị cài lỗi luôn được trả lại nguyên văn", () => voiThuMuc((thuMuc) => {
  const file = path.join(thuMuc, "a.js"), goc = "mot\r\nhai\r\n";
  fs.writeFileSync(file, goc);
  let luc = null;
  assert.throws(() => dotBien.voiLoiCai(file, [["hai", "ba"]], () => { luc = fs.readFileSync(file, "utf8"); throw new Error("con chết"); }), /con chết/);
  assert.deepEqual([luc, fs.readFileSync(file, "utf8")], ["mot\nba\n", goc]);
  assert.equal(dotBien.voiLoiCai(file, [["khong co", "x"]], () => assert.fail("không được chạy")), null);
}));
