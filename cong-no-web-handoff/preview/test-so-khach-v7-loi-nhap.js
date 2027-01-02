// Lõi nhập liệu thật (so-khach-v7-loi-nhap.js, giao thức specs/so-khach-loi-nhap.md) chạy qua đúng bộ chuỗi của mô hình (scripts/kiem-nhap-lieu/thu-mo-hinh.js)
// các ca đổi chuyến (doi-chuyen.js) và hai máy (hai-may.js). Oracle đi với arrows 'commit', không đổi ngày; các giá trị còn lại có bộ kiểm riêng ở dưới.
// Lượt chạy tay: $env:LOI_NHAP_CHUOI=100000; node --test cong-no-web-handoff/preview/test-so-khach-v7-loi-nhap.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BO = path.join(__dirname, "../../scripts/kiem-nhap-lieu");
const { chayChuoi, ViPham } = require(path.join(BO, "thu-mo-hinh.js"));
const { chepGiay } = require(path.join(BO, "chep-giay.js"));
const { LOI_CAI } = require(path.join(BO, "mo-hinh.js"));
const { ngauNhien } = require(path.join(BO, "chuoi.js"));
const doiChuyen = require(path.join(BO, "doi-chuyen.js"));
const haiMay = require(path.join(BO, "hai-may.js"));
const lib = require("./so-khach-v7-loi-nhap.js");
const NGUON = fs.readFileSync(path.join(__dirname, "so-khach-v7-loi-nhap.js"), "utf8").replace(/\r\n/g, "\n");
const NGUON_MO_HINH = fs.readFileSync(path.join(__dirname, "test-nhap-lieu-kiem.js"), "utf8").replace(/\r\n/g, "\n");

const SO_CHUOI = Number(process.env.LOI_NHAP_CHUOI) || 4000;
const COT = { gia: "price", phi: "fee:1", khac: "other", them: "other" };
const HOP_ORACLE = { arrows: "commit", secondMove: "hold" };
const TO_HOP = [];
for (const arrows of ["commit", "ignore"]) for (const secondMove of ["hold", "replace"]) TO_HOP.push({ arrows, secondMove });
const ten = (p) => Object.values(p).join("/");
const KHONG_HOI = () => null;
const thangCua = (rows, cu = new Map()) => new Map(rows.map((r) => [r, cu.get(r) ?? "2027-01"]));

// Đổi ý định đúng giao thức của lõi thật sang lời của oracle: ô theo khóa hàng, số đã thấy là chuỗi hay null, tháng tách riêng.
// Máy chủ giả gọi chuyến không còn là ROW_GONE; API thật gọi TRIP_NOT_FOUND. Ca đổi chuyến không khai tháng: mọi dòng đang vẽ ở cùng một tháng.
const soTho = (saw) => (saw?.state === "value" ? saw.vnd ?? saw.text : null);
const noi = (loiLib = lib, policy = HOP_ORACLE) => (dau) => {
  const loi = loiLib.tao({ ...dau, thang: dau.thang ?? thangCua(dau.order), session: "t", policy, hoi: dau.hoi ?? KHONG_HOI });
  const doi = (m) => m && { id: m.id, addr: { row: String(m.cell.row.id), col: m.cell.col }, saw: soTho(m.saw), value: m.value, add: m.op === "add", blind: !m.saw?.state, thang: m.saw?.month };
  const { retry, snapshot, reply, add } = loi.on, pump = loi.pump;
  loi.pump = () => doi(pump());
  loi.on.retry = () => doi(retry());
  loi.on.snapshot = (v, cells, order, thang = thangCua(order, loi.s.thang)) => snapshot(v, cells, order, { thang });
  loi.on.reply = (id, r) => reply(id, r.code === "ROW_GONE" ? { ...r, code: "TRIP_NOT_FOUND" } : r);
  loi.on.add = (row, value) => add(row, 9, value);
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
const biBat = (tao, soHat = 300) => new Set(chuoiDo(tao, soHat).hong.map((x) => x.luat));

// Cài từng lỗi vào chính mã nguồn lõi thật (bản chép trong bộ nhớ). Chỗ cần sửa đổi đi thì test này đỏ chứ không lẳng lặng bỏ qua.
function banHong(sua) {
  let ma = NGUON;
  for (const [tim, thay] of sua) {
    assert.equal(ma.split(tim).length, 2, `không còn đúng một chỗ: ${tim}`);
    ma = ma.replace(tim, () => thay);
  }
  const mo = { exports: {} };
  new Function("module", "require", ma)(mo, require);
  return mo.exports;
}
// Lõi thật ghép với khay đã bị phá một chỗ.
function banHongKhay(sua) {
  let ma = fs.readFileSync(path.join(__dirname, "so-khach-v7-loi-khay.js"), "utf8").replace(/\r\n/g, "\n");
  for (const [tim, thay] of sua) {
    assert.equal(ma.split(tim).length, 2, `không còn đúng một chỗ: ${tim}`);
    ma = ma.replace(tim, () => thay);
  }
  const khay = { exports: {} };
  new Function("module", "require", ma)(khay, require);
  const mo = { exports: {} };
  new Function("module", "require", NGUON)(mo, (ten) => (ten.endsWith("loi-khay.js") ? khay.exports : require(ten)));
  return mo.exports;
}
// ---- Ranh giới ----
const CAM = /\b(document|window|fetch|Date|setTimeout|setInterval|globalThis|performance|crypto|localStorage)\b|Math\s*\.\s*random/g;
const phamRanhGioi = (ma) => ma.match(CAM) ?? [];

test("lõi không nhắc tới trang, mạng, giờ hay số ngẫu nhiên", () => {
  assert.deepEqual(phamRanhGioi(NGUON), []);
  for (const ten of ["so-khach-v7-loi-o.js", "so-khach-v7-loi-khay.js", "so-khach-v7-loi-dan.js"]) assert.deepEqual(phamRanhGioi(fs.readFileSync(path.join(__dirname, ten), "utf8")), [], ten);
});

test("phép quét ranh giới đỏ khi bản chép có một dòng vi phạm", () => {
  for (const dong of ["const x = window.location;", "document.body.focus();", "fetch('/x');", "const t = Date.now();", "const r = Math.random();", "setTimeout(() => {}, 0);", "globalThis.document.title = '';"]) {
    assert.notDeepEqual(phamRanhGioi(`${NGUON}\n${dong}\n`), [], dong);
  }
});

test("policy còn đúng hai khóa, không có mặc định; conflict, rowInserted đã chốt nên là khóa lạ; thiếu hoi hay thang thì ném lỗi", () => {
  const dau = { order: ["trip:1"], cells: new Map(), version: 1, session: "p", hoi: KHONG_HOI, thang: thangCua(["trip:1"]) };
  assert.doesNotThrow(() => lib.tao({ ...dau, policy: HOP_ORACLE }));
  assert.throws(() => lib.tao(dau), /policy/);
  for (const khoa of Object.keys(HOP_ORACLE)) {
    const thieu = { ...HOP_ORACLE };
    delete thieu[khoa];
    assert.throws(() => lib.tao({ ...dau, policy: thieu }), new RegExp(khoa));
    assert.throws(() => lib.tao({ ...dau, policy: { ...HOP_ORACLE, [khoa]: "khac" } }), new RegExp(khoa));
  }
  for (const la of ["conflict", "rowInserted", "them"]) assert.throws(() => lib.tao({ ...dau, policy: { ...HOP_ORACLE, [la]: "stop" } }), new RegExp(la));
  assert.throws(() => lib.tao({ ...dau, session: "", policy: HOP_ORACLE }), /phiên/);
  assert.throws(() => lib.tao({ ...dau, hoi: undefined, policy: HOP_ORACLE }), /hoi/);
  assert.throws(() => lib.tao({ ...dau, thang: undefined, policy: HOP_ORACLE }), /thang/);
  assert.throws(() => lib.tao({ ...dau, policy: HOP_ORACLE }).on.snapshot(2, new Map(), ["trip:1"]), /thang/);
});

// ---- Oracle của mô hình ----
for (const secondMove of ["hold", "replace"]) {
  const policy = { ...HOP_ORACLE, secondMove };
  test(`lõi thật, ${ten(policy)}: ${SO_CHUOI.toLocaleString("vi-VN")} chuỗi của oracle, không bất biến nào bị phạm`, () => {
    const { ghi, hong } = chuoiDo(noi(lib, policy), SO_CHUOI);
    assert.deepEqual(hong.slice(0, 3), [], `${hong.length}/${SO_CHUOI} chuỗi đỏ`);
    assert.ok(ghi > SO_CHUOI * 5, `chỉ ghi ${ghi} lần: chuỗi không còn thử gì`);
  });
}

// Bộ chép giấy từng đỏ oan ở các chuỗi này khi chạy 100.000 (chuyến đang chờ bị xóa, đổi thứ tự rồi đổi lại, ô số bị từ chối là ô trống).
test("lõi thật: tám chuỗi chép giấy từng đỏ ở lượt 100.000 vẫn đi đúng", () => {
  const tao = noi(lib, { arrows: "ignore", secondMove: "hold" });
  for (const hat of [18272, 19863, 22063, 23472, 32226, 39739, 41212, 57552]) assert.doesNotThrow(() => chepGiay(hat, tao, COT), `chuỗi ${hat}`);
});

const DAU_BAN_SO = "      snapshot(v, moiCells, moiOrder, { thang: moiThang, rows = [], todo = false, xem } = {}) {\n";
const dauBanSo = (dong) => [DAU_BAN_SO, `${DAU_BAN_SO}        ${dong}\n`];
const XONG_BAN_SO = "xet(thangCu);   // hết xét bản sổ mới";
const sauBanSo = (dong) => [XONG_BAN_SO, `${XONG_BAN_SO}\n        ${dong}`];
const CAI = {
  "mat-con-tro": [sauBanSo("s.active = null;"), ["      digit(chu) {\n", "      digit(chu) {\n        if (!s.active) return;\n"]],
  "mui-ten-bi-nuot": [["if (policy.arrows === 'ignore' && s.draft) return;\n        di('down');", "if (s.draft) return;\n        di('down');"]],
  "o-diec": [["      digit(chu) {\n", "      digit(chu) {\n        if (s.active && !nhanSo(s.active)) return;\n"]],
  "hop-nuot-so": [["      digit(chu) {\n", "      digit(chu) {\n        if (s.dialog) return;\n"], ["if (s.dialog) { s.dialog = false; return; }", "if (s.dialog) { s.dialog = false; s.active = { row: s.order[0], col: 'fee:1' }; return; }"]],
  "so-chui-duoi-hop": [["      digit(chu) {\n", "      digit(chu) {\n        s.dialog = false;\n"]],
  "nhap-theo-vi-tri": [sauBanSo("if (s.draft) s.draft.addr = { row: moiOrder[0], col: s.draft.addr.col };")],
  "ve-de-nhap": [sauBanSo("if (s.draft) s.draft.text = '';")],
  "nhan-ban-cu": [["if (v < s.so.version) return;", ""]],
  "so-luc-gui": [["y.saw = c.saw;", "y.saw = { ...thanhDaThay(c.addr, soTrongSo(c.addr)), month: c.saw.month };"]],
  "khong-so": [["y.saw = c.saw;", "y.saw = { month: c.saw.month };"]],
  "bao-som": [["if (r.lost) { c.state = 'unsure'; c.mat = true; return; }", "if (r.lost) { c.state = 'unsure'; c.mat = true; s.saved.add(id); return; }"]],
  "bao-tat-som": [["if (r.ok) s.saved.add(id);", "if (r.ok) s.saved.add(id);\n          s.notices = [];"]],
  "bo-ca-hang": [["xungDot(c, doc);   // số bị máy chủ từ chối", "xungDot(c, doc);\n          s.outbox = [];"]],
  "bo-theo": [["s.outbox.filter(x => cungO(x, c))", "s.outbox.filter(x => x.state !== 'ask')"]],
  "khoa-moi": [["c.state = 'sent';\n        return goi(c);\n      },", "c.state = 'sent';\n        c.id = `${session}:${n += 1}`;\n        return goi(c);\n      },"]],
  "tra-loi-cu-de": [["if (r.version > s.so.version) {", "if (r.ok) {"]],
  // Chín lỗi của luật dừng (NHAP-LIEU-01 (11)).
  "di-theo-dong-moi": [["return dungGiay(o.row, row) ? { row, col: o.col } : null;", "return { row, col: o.col };"], ["if (s.tuMay && !dungGiay(s.tu, o.row)) dung();", ""]],
  "di-theo-ma": [["return dungGiay(o.row, row) ? { row, col: o.col } : null;", "const can = s.moc[s.moc.indexOf(o.row) + (how === 'up' ? -1 : 1)];\n      if (s.order.includes(can)) return { row: can, col: o.col };\n      return dungGiay(o.row, row) ? { row, col: o.col } : null;"], ["if (s.tuMay && !dungGiay(s.tu, o.row)) dung();", ""]],
  "moc-luc-go": [["s.draft ??= { addr: s.active, saw: daThay(s.active), text: '' };\n        s.draft.khay = false;", "if (!s.draft) s.moc = [...s.order];\n        s.draft ??= { addr: s.active, saw: daThay(s.active), text: '' };\n        s.draft.khay = false;"]],
  "dung-khi-ve-lai": [["if (s.tuMay && !dungGiay(s.tu, o.row)) dung();", "if (s.tuMay) dung();"]],
  "duoi-so-dang-go": [["if (s.tuMay && !dungGiay(s.tu, o.row)) dung();", "const lech = s.moc[s.moc.indexOf(o.row) - 1] !== s.order[s.order.indexOf(o.row) - 1];\n      if (s.tuMay && lech) dung();\n      else if (lech && s.draft) { const d = s.draft; s.draft = null; dung(); vaoKhay(d.text); }"]],
  "bam-la-ghi": [["const dau = s.draft?.khay ? traKhay() : s.cho?.[0]", "const dau = s.draft?.khay ? null : s.cho?.[0]"]],
  "khay-sai-cot": [["theo = dau && cungLoai(dau.cot, o?.col) ? dau : undefined", "theo = dau"]],
  "noi-so": [["if (s.draft?.khay) traKhay();   // vừa đặt số từ khay rồi gõ thẳng", ""]],
  "quen-so-khay": [["if (theo && nhanSo(o)) dat(theo);", "if (theo && nhanSo(o)) s.notices = s.notices.filter(x => x !== theo);"]],
  "cat-doi-so": [["else if (d) s.loose = d.text;   // đang gõ dở thì gõ tiếp ở khay", "else if (d) vaoKhay(d.text);"]],
  // Số chờ hỏi và câu báo cũ.
  "gia-la-gui-luon": [["? hoi(goi(c)) : null;", "? null : null;"]],
  "hoi-chan-hang": [["s.outbox.find(x => x.state === 'wait' && !s.chan.has(x.saw.month))", "s.outbox.find(x => !s.chan.has(x.saw.month))"], ["if (!c) return null;\n      c.state = 'sent';", "if (c?.state !== 'wait') return null;\n      c.state = 'sent';"]],
  "saw-so-cho": [["if (cho) return { ...cho.saw };", ""]],
  "quay-ve-dong-duoi": [["if (ve) s.moc = ve.moc;", "if (ve) { const o = s.active; s.active = { row: s.order[s.order.indexOf(o.row) + 1] ?? DUNG, col: o.col }; return; }"]],
  "moc-moi-khi-tra-loi": [["if (ve) s.moc = ve.moc;", ""]],
  "hoi-che-so-moi": [["else if (co !== giaTri(c.saw))", "else if (false)"]],
  "cau-bao-con-mai": [["if (c.op !== 'add') goCau(c);", ""]],
  // Chín lỗi của luật dừng theo phạm vi (NHAP-LIEU-01 (12)).
  "tu-ghi-de": [sauBanSo("for (const x of s.notices.filter(y => y.doc)) on.mine(x.id);")],
  "ghi-de-mu": [["daThay(oDaThay(x)), x.value", "{ month: s.thang.get(x.addr.row) }, x.value"]],
  "ban-moi-tat-bao": [sauBanSo("s.notices = s.notices.filter(x => x.kind !== 'xung-dot');")],
  "quen-thang": [["y.saw = c.saw;", "y.saw = { ...c.saw, month: undefined };"]],
  "chuyen-mat-thi-bo": [["boLenh(c); ketThuc(c, 'dropped', ma); veKhay(c, ma);   // bản sổ mới", "boLenh(c); ketThuc(c, 'dropped', ma);"]],
  "khoa-dung-ca-so": [["s.chan.set(code === 'FORBIDDEN' ? 'tat' : c.saw.month, code);", "s.chan.set('tat', code);"]],
  "khoa-van-gui": [["s.chan.set(code === 'FORBIDDEN' ? 'tat' : c.saw.month, code);", ""]],
  "tu-chay-lai": [dauBanSo("s.chan.clear();")],
  "het-quyen-bo-so": [["s.chan.set(code === 'FORBIDDEN' ? 'tat' : c.saw.month, code);", "s.chan.set(code === 'FORBIDDEN' ? 'tat' : c.saw.month, code);\n        if (code === 'FORBIDDEN') boLenh(c);"]],
};

test("mỗi lỗi cài của LOI_CAI, cài vào lõi thật, đều bị oracle bắt", () => {
  assert.deepEqual(Object.keys(CAI).sort(), [...LOI_CAI].sort(), "mỗi lỗi của mô hình phải có chỗ cài ở lõi thật");
  // Chỗ về sau khi trả lời nay theo cả luật con trỏ nên hay dừng hơn: lỗi này rất hiếm gặp, ghim chuỗi bắt được nó (một chuỗi trong 150.000 mà lõi đúng thì xanh).
  const HAT_RIENG = { "moc-moi-khi-tra-loi": [87938] };
  const biBatRieng = (loai, tao) => (HAT_RIENG[loai] ?? []).some((hat) => {
    try { chay(hat, tao); return false; } catch (loi) { if (!(loi instanceof ViPham)) throw loi; return true; }
  });
  const SO_BAT = { "khay-sai-cot": 1000 };   // ít gặp: cần một số ở khay rồi đúng cú bấm sang ô khác loại
  const lot = Object.entries(CAI).filter(([loai, sua]) => { const tao = noi(banHong(sua)); return !biBat(tao, SO_BAT[loai]).size && !biBatRieng(loai, tao); }).map(([loai]) => loai);
  assert.deepEqual(lot, [], "lỗi cài lọt lưới");
});

// Chuỗi giám khảo từng bắt được khi chạy 200.000: giữ lại để lỗi đó không quay lại mà bộ 4.000 chuỗi không thấy.
test("lõi thật: các chuỗi từng đỏ ở lượt 200.000 vẫn đi đúng", () => {
  const HAT = [365160,   // qua ô Khác thì chỗ để về giữ thứ tự trên giấy của nó
    2739, 15635, 29098, 59766, 80496, 80802, 312494, 337642, 357483, 362118, 367888, 389289,   // ... và giữ cột đang chép
    2132];   // số giữ ở lượt dừng trước ô Khác thôi theo tay bấm
  for (const secondMove of ["hold", "replace"]) for (const hat of HAT) assert.doesNotThrow(() => chay(hat, noi(lib, { ...HOP_ORACLE, secondMove })), `${secondMove} ${hat}`);
});

// Bắt đúng lý do trong tên: đúng bất biến của oracle, và đúng ca hai máy đỏ vì một phép so (không phải vì mã cài hỏng cú pháp hay kiểu).
const DUNG_LY_DO = {
  "tu-ghi-de": ["GHI-LAI", "ô xung đột đứng lại"],
  "ghi-de-mu": ["I5", "ghi số của tôi"],
  "ban-moi-tat-bao": ["I4", "ô xung đột đứng lại"],
  "quen-thang": ["I5", "chuyến bị xóa hay chuyển tháng"],
  "chuyen-mat-thi-bo": ["I2", "chuyến bị xóa hay chuyển tháng"],
  "khoa-dung-ca-so": ["I7", "khóa tháng"],
  "khoa-van-gui": ["PHAM-VI", "khóa tháng"],
  "tu-chay-lai": ["PHAM-VI", "mất quyền"],
  "het-quyen-bo-so": ["I2", "mất quyền"],
};
for (const [loai, [luat, dauCa]] of Object.entries(DUNG_LY_DO)) {
  test(`lỗi cài "${loai}" bị bắt đúng lý do: ${luat} và ca hai máy "${dauCa}"`, () => {
    const hong = noi(banHong(CAI[loai]));
    const bat = biBat(hong);
    assert.ok(bat.has(luat), `oracle bắt ${[...bat].join(", ") || "không gì"}`);
    const [, viec] = Object.entries(haiMay.CA).find(([tenCa]) => tenCa.startsWith(dauCa));
    // Ca hai máy tự dừng bằng "gửi mãi không dừng" khi một phạm vi đã đóng mà lõi vẫn gửi.
    assert.throws(() => viec(hong, "price"), (e) => e instanceof assert.AssertionError || e.message === "gửi mãi không dừng");
  });
}

for (const [tenCa, viec] of Object.entries(haiMay.CA)) test(`hai máy, lõi thật: ${tenCa}`, () => viec(noi(), "price"));

test("các lõi sai mà tự nhất quán, bọc quanh lõi thật, vẫn bị bắt đúng bất biến", () => {
  // Lấy đúng danh sách đang canh mô hình, để thêm lõi sai ở đó thì lõi thật cũng bị thử.
  const dau = NGUON_MO_HINH.indexOf("const vietLai ="), cuoi = NGUON_MO_HINH.indexOf("\n];\n", dau);
  assert.ok(dau > 0 && cuoi > dau, "không còn thấy LOI_NHAT_QUAN ở test-nhap-lieu-kiem.js");
  const nen = noi();
  const ds = new Function("taoLoi", `${NGUON_MO_HINH.slice(dau, cuoi + 4)}\nreturn LOI_NHAT_QUAN;`)(nen);
  assert.ok(ds.length >= 11);
  for (const [loai, luat, lam] of ds) {
    const bat = biBat((x) => { const loi = nen(x); lam(loi, loi.on, loi.s); return loi; });
    assert.ok(luat.every((l) => bat.has(l)), `${loai}: chờ ${luat}, bắt được ${[...bat].join(", ") || "không gì"}`);
  }
});

// ---- Đổi chuyến và số chờ hỏi (doi-chuyen.js): chạy đúng đoạn test đang canh mô hình, thay mô hình bằng lõi thật ----
{
  const dau = NGUON_MO_HINH.indexOf("for (const [doi, moi] of Object.entries(doiChuyen.DOI))"), cuoi = NGUON_MO_HINH.indexOf("// Hai người cùng sửa một sổ");
  assert.ok(dau > 0 && cuoi > dau, "không còn thấy các ca đổi chuyến ở test-nhap-lieu-kiem.js");
  // doi-chuyen.js nhận tên cột giá từ người gọi: lõi thật gọi nó là 'price'.
  const veGia = (x) => x?.replace("|price", "|gia") ?? null;
  const chuyenCot = { ...doiChuyen, phien: (tao, _cot, sai, hoi) => {
    const p = doiChuyen.phien(tao, "price", sai, hoi);
    const doiTen = (o) => (o && o.col === "gia" ? { ...o, col: "price" } : o);
    const click = p.on.click;
    p.on.click = (o) => click(doiTen(o));
    return new Proxy(p, { get: (t, k) => {
      if (k === "tro") return veGia(t.tro);
      if (k === "cho") return t.cho.map(veGia);
      if (k === "dangGo") return t.dangGo && { ...t.dangGo, o: veGia(t.dangGo.o) };
      if (k === "ghi") return t.ghi.map((x) => ({ ...x, o: veGia(x.o) }));
      return Reflect.get(t, k);
    } });
  } };
  new Function("test", "assert", "doiChuyen", "taoLoi", NGUON_MO_HINH.slice(dau, cuoi))((tenCa, viec) => test(`lõi thật: ${tenCa}`, viec), assert, chuyenCot, noi());
}

// ---- Bộ kiểm riêng cho cả 4 tổ hợp policy ----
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
  const loi = loiLib.tao({ order: may.order, cells: may.cells, version: 1, session: "c", policy, hoi: KHONG_HOI, thang: thangCua(may.order) }), { s, on } = loi;
  // may2: con trỏ do máy đưa tới, chưa gõ gì. run: các số ở khay của lượt đang dừng.
  const e = { tro: null, dang: null, cho: [], so: new Map(may.cells), ban: 1, order: [...may.order], moc: [...may.order], may: false, huong: 1, run: null, bao: [], neu: false }; // neu: có số gõ ở ô dừng còn đang nêu, ↑ đứng yên ở đó
  const go = new Map(), boQua = new Set(); // số đã gõ → ô; số người gõ tự bỏ hay tự thay
  const khay = []; // số gõ ở chỗ không nhận, chưa thành một mục
  let bay = null, soLenh = 0;

  const thay = (o) => e.cho.findLast((c) => c.k === k(o))?.v ?? e.so.get(k(o)) ?? null;
  // Mỗi số ở khay mang cột nó được gõ: giá chỉ tự vào ô giá, phí chỉ tự vào ô phí (mục 6 điểm 6).
  const don = () => { if (khay.length) { e.run?.push({ v: khay.join(""), cot: e.tro?.col ?? e.cot }); e.neu ||= e.tro?.row === "DUNG"; } khay.length = 0; };
  const dung = () => { if (e.tro) e.cot = e.tro.col; e.tro = null; e.run ??= []; };
  const khacLoai = (cot, o) => (cot === "price" && o.col === "fee:1") || (cot === "fee:1" && o.col === "price");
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
  function buoc(huong, enter = false) {
    const vuaGo = Boolean(e.dang) || khay.length > 0;
    don();
    chot();
    const o = e.tro;
    if (!o || (o.row === "DUNG" && (huong > 0 || e.neu))) return;
    const man = ke(e.order, o.row, huong);
    if (man === "DUNG" && !enter && !vuaGo) return; // ↓ ở hàng cuối mà không gõ gì: đứng yên như trang hôm nay
    if (man !== ke(e.moc, o.row, huong)) { dung(); return; }
    if (man === o.row) return; // ↑ ở hàng đầu: không đi đâu, ô vẫn như trước
    e.tro = { row: man, col: o.row === "DUNG" ? "price" : o.col }; // ô dừng là ô Đơn giá của dòng tổng
    e.may = true;
    e.huong = huong;
  }
  function bam(o) {
    don();
    let dau = e.run?.[0];
    if (e.dang?.khay) { dau = e.dang; e.dang = null; }
    if (e.dang) e.cot = e.dang.o.col;
    chot();
    e.run = null;
    e.tro = o;
    e.may = false;
    e.moc = [...e.order];
    if (dau && !khacLoai(dau.cot, o) && nhan(o)) e.dang = { o, saw: thay(o), v: dau.v, khay: true, cot: dau.cot };
  }
  function goSo() {
    const v = String(++so), o = e.tro, ngay = o?.col === "date" && o.row !== "DUNG", vao = ngay || nhan(o);
    go.set(v, k(o));
    if (vao) {
      if (e.dang?.khay) e.dang = null; // số từ khay về lại khay
      e.cot = o.col;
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
    e.bao.push(dau, ...e.cho.filter((c) => c.k === dau.k));
    e.cho = e.cho.filter((c) => c.k !== dau.k);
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
    const noiDung = (o) => (o?.row === "DUNG" ? "DUNG" : k(o)); // ô dừng chỉ có một, tới từ cột nào cũng vậy
    if (noiDung(s.active) !== noiDung(e.tro)) sai(`con trỏ ${k(s.active)}, phải là ${k(e.tro)}`);
    if (`${k(s.draft?.addr)}=${s.draft?.text ?? ""}` !== `${k(e.dang?.o)}=${e.dang?.v ?? ""}`) sai(`số đang gõ ${k(s.draft?.addr)}=${s.draft?.text}`);
    const co = s.outbox.map((c) => `${k(c.addr)}=${c.value}`).join(), can = e.cho.map((c) => `${c.k}=${c.v}`).join();
    if (co !== can) sai(`hàng đợi [${co}], phải là [${can}]`);
    const cau = s.notices.filter((x) => x.kind === "xung-dot").map((x) => x.value).sort().join(), phai = e.bao.map((x) => x.v).sort().join();
    if (cau !== phai) sai(`câu báo [${cau}], phải là [${phai}]`);
    for (const row of e.order) for (const col of CO_SO) if (loi.shown({ row, col }) !== thay({ row, col })) sai(`${row}|${col} hiện ${loi.shown({ row, col })}`);
  }
  function lam(x) {
    if (x < 0.2) goSo();
    else if (x < 0.3) { buoc(1, true); on.enter(); }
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
      on.snapshot(v, cu ? new Map() : new Map(may.cells), cu ? [] : [...may.order], { thang: thangCua(cu ? [] : may.order) });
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

test("4 tổ hợp policy, mỗi tổ hợp 4.000 chuỗi: con trỏ, hàng đợi, số đã thấy, câu báo và kết quả đúng theo giá trị đã chọn", () => {
  for (const policy of TO_HOP) {
    let ghi = 0;
    for (let hat = 1; hat <= 4000; hat += 1) ghi += chayChinhSach(hat, policy);
    assert.ok(ghi > 4000, `${ten(policy)}: chỉ ghi ${ghi} lần`);
  }
});

test("bộ kiểm riêng bắt được lõi làm sai giá trị policy đã chọn", () => {
  const CA = [
    ["ignore làm như commit", { arrows: "ignore" }, "if (policy.arrows === 'ignore' && s.draft) return;\n        if (s.active?.row === DUNG", "if (s.active?.row === DUNG"],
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
const T = "2027-01";
function moi({ policy = {}, cells = [["trip:1|price", "1000"]], order = ["trip:1", "trip:2", "trip:3"], hoi = KHONG_HOI, thang = thangCua(order) } = {}) {
  const loi = lib.tao({ order, cells: new Map(cells), version: 5, session: "s", policy: { ...HOP_ORACLE, ...policy }, hoi, thang, book: 7 });
  const snapshot = loi.on.snapshot;
  // Không khai tháng: mọi dòng đang vẽ ở cùng một tháng, dòng không vẽ là đã xóa.
  loi.on.snapshot = (v, c, o, t = thangCua(o)) => snapshot(v, c, o, { thang: t });
  return loi;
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
    ["s:1", { book: 7, row: { kind: "trip", id: 1 }, col: "price" }, "set", { state: "value", vnd: "0", month: T }, "5", "type"],
    ["s:2", { book: 7, row: { kind: "trip", id: 2 }, col: "price" }, "set", { state: "null", month: T }, "6", "type"],
    ["s:3", { book: 7, row: { kind: "trip", id: 2 }, col: "fee:4" }, "set", { state: "missing", month: T }, "7", "type"],
    ["s:4", { book: 7, row: { kind: "trip", id: 1 }, col: "fee:4" }, "set", { state: "value", vnd: "200000", month: T }, "8", "type"],
  ]);
});

test("số đã thấy chụp ở chữ số đầu và giữ tới lúc gửi lại; dòng sổ gốc mang thêm Thành tiền đang hiện", () => {
  const loi = moi({ cells: [["legacy:9|price", "1000"], ["legacy:9|counted", "1200"]], order: ["legacy:9"] });
  go(loi, O("legacy:9"), "2");
  loi.on.snapshot(6, new Map([["legacy:9|price", "3000"], ["legacy:9|counted", "3200"]]), ["legacy:9"]);
  loi.on.digit("5");
  loi.on.enter();
  const dau = loi.pump();
  assert.deepEqual([dau.cell.row, dau.saw, dau.value], [{ kind: "legacy", id: 9 }, { state: "value", vnd: "1000", month: T, counted: "1200" }, "25"]);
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
  loi.on.reply(b.id, { ok: false, code: "STATUS_PENDING" });
  loi.on.reply(b.id, { lost: true });
  const c = loi.pump();
  loi.on.reply(c.id, { ok: true, version: 6 });
  assert.deepEqual([...loi.s.results], [["s:1", { result: "same" }], ["s:2", { result: "refused", code: "STATUS_PENDING" }], ["s:3", { result: "saved" }]]);
  assert.equal(loi.s.so.version, 6);
  assert.deepEqual(loi.s.notices.map((x) => [x.kind, x.addr, x.value, x.result]), [["xung-dot", O("trip:2"), "3", "refused"]]);
  loi.on.mine(loi.s.notices[0].id);
  assert.equal(loi.pump(), null, "máy chủ từ chối vì lý do khác thì không có nút ghi đè");
  loi.on.dismiss(loi.s.notices[0].id);
  assert.deepEqual(loi.s.notices, []);
});

test("mục 10: lý do khác chỉ dừng đúng số đó; số gõ sau ở cùng ô vẫn đi với số đã thấy của nó", () => {
  const loi = moi();
  for (const chu of ["2", "3"]) { go(loi, O("trip:1"), chu); loi.on.enter(); }
  loi.on.reply(loi.pump().id, { ok: false, code: "STATUS_PENDING" });
  const sau = loi.pump();
  assert.deepEqual([sau.value, sau.saw.vnd], ["3", "2"]);
});

test("mục 3: gõ lại lưu được chỉ gỡ câu của số gõ trước nó ở đúng ô; ô chữ sai còn mở và khoản cộng thêm không gỡ", () => {
  const loi = moi();
  const vao = (o, chu) => { loi.on.click(o); loi.on.input(chu); loi.on.enter(); };
  for (const [row, chu] of [["trip:1", "1"], ["trip:2", "2"]]) { vao(O(row), chu); loi.on.reply(loi.pump().id, { ok: false, code: "STATUS_PENDING" }); }
  vao(O("trip:1"), "5");
  vao(O("trip:1"), "3x");
  loi.on.add("trip:1", 4, "9");
  assert.deepEqual([cau(loi), loi.s.draft.text], [[["xung-dot", "1"], ["xung-dot", "2"]], "3x"]);
  loi.on.reply(loi.pump().id, { ok: true, version: 6 });
  assert.deepEqual([cau(loi), loi.s.draft.text], [[["xung-dot", "2"]], "3x"]);
  guiHet(loi);
  assert.deepEqual(cau(loi), [["xung-dot", "2"]], "khoản cộng thêm không gỡ câu nào");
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
  loi.on.dismiss(loi.s.notices[0].id);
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

// ---- Chữ sai, rời sang thứ không phải ô, luật con trỏ của trang (chặng 3) ----
const BON_HANG = ["trip:1", "trip:2", "trip:3", "trip:4"];
const trang = ({ hang = {}, todo = false, cells = [], ...khac } = {}) => {
  const loi = lib.tao({ order: BON_HANG, cells: new Map(cells), version: 5, thang: thangCua(BON_HANG), session: "t", policy: HOP_ORACLE, hoi: KHONG_HOI, ...khac });
  loi.on.snapshot(5, new Map(cells), BON_HANG, { thang: thangCua(BON_HANG), todo, rows: BON_HANG.map((row) => ({ row, shown: true, empty: true, work: false, ...hang[row] })) });
  return loi;
};
const guiDuoc = (loi) => { const ra = []; for (let y = loi.pump(); y; y = loi.pump()) { ra.push([`${y.cell.row.kind}:${y.cell.row.id}`, y.cell.col, y.value]); loi.on.reply(y.id, { ok: true, version: loi.s.so.version + 1 }); } return ra; };
const trongKhay = (loi) => loi.s.notices.filter((x) => x.kind === "chua-vao-o").map((x) => x.value);
const docGia = (text) => (/^\d[\d.]*$/.test(text) ? { value: text.replace(/\./g, "") } : { error: "Số tiền không hợp lệ." });

test("chữ chưa đọc được: ô còn mở kèm lý do, Enter không đi, không gửi; sửa xong thì gửi số đã đọc", () => {
  const loi = trang({ doc: docGia });
  loi.on.click(O("trip:1"));
  loi.on.input("5x");
  loi.on.enter();
  assert.deepEqual([loi.s.active, loi.s.draft.text, loi.s.draft.loi, loi.pump()], [O("trip:1"), "5x", "Số tiền không hợp lệ.", null]);
  loi.on.input("5.000");
  assert.equal(loi.s.draft.loi, undefined);
  loi.on.enter();
  assert.deepEqual([loi.s.active, guiDuoc(loi)], [O("trip:2"), [["trip:1", "price", "5000"]]]);
});

test("rời ô đang sai: ô vẫn mở, số gõ ở ô khác không nối vào; quay lại thì còn nguyên; chuyến mất thì chữ vào khay", () => {
  const loi = trang({ doc: docGia });
  loi.on.click(O("trip:1"));
  loi.on.input("5x");
  loi.on.click(O("trip:2"));
  loi.on.input("700");
  loi.on.enter();
  assert.deepEqual([[...loi.s.mo.values()].map((d) => [d.addr, d.text]), guiDuoc(loi)], [[[O("trip:1"), "5x"]], [["trip:2", "price", "700"]]]);
  loi.on.click(O("trip:1"));
  assert.deepEqual([loi.s.draft.text, loi.s.mo.size], ["5x", 0]);
  loi.on.click(O("trip:2"));
  loi.on.snapshot(9, new Map(), ["trip:2"], { thang: thangCua(["trip:2"]) });
  assert.deepEqual([trongKhay(loi), loi.s.mo.size], [["5x"], 0]);
});

test("rời sang thứ không phải ô của lõi: số đang gõ tính như đã Enter, không còn ô nào giữ con trỏ, gõ tiếp không vào chuyến nào", () => {
  const loi = trang();
  loi.on.click(O("trip:1"));
  loi.on.input("500");
  loi.on.leave();
  loi.on.digit("7");
  assert.deepEqual([loi.s.active, guiDuoc(loi), loi.s.loose], [null, [["trip:1", "price", "500"]], "7"]);
});

test("Tab sang ô phụ phí cùng hàng không phải cú bấm chọn ô: trả lời giá chờ xong về đúng ô phí vừa Tab tới", () => {
  for (const dongY of [true, false]) {
    const loi = trang({ hoi: (y) => (y.value === "800000" ? "PRICE_ODD" : null) });
    loi.on.click(O("trip:1"));
    loi.on.input("800000");
    loi.on.click(O("trip:1", "fee:1"), "on");
    loi.on.input("300000");
    loi.on.click(O("trip:1", "fee:2"), "on");
    loi.on.click(O("trip:1"));
    loi.on.answer(dongY);
    assert.deepEqual(loi.s.active, O("trip:1", "fee:2"));
  }
});

test("Tab sang hàng khác mà giữa hai hàng vừa chen thêm chuyến: dừng, số gõ tiếp vào khay", () => {
  const loi = trang();
  loi.on.click(O("trip:1"));
  const moi = ["trip:1", "trip:9", "trip:2", "trip:3", "trip:4"];
  loi.on.snapshot(6, new Map(), moi, { thang: thangCua(moi) });
  loi.on.click(O("trip:2"), "on");
  loi.on.digit("7");
  assert.deepEqual([loi.s.active, loi.s.loose, loi.pump()], [null, "7", null]);
});

test("gõ lại đúng số ô đang có thì không gửi gì; sổ đã đổi dưới tay thì vẫn gửi để máy chủ so", () => {
  const loi = trang({ cells: [["trip:1|price", "500"]] });
  loi.on.click(O("trip:1"));
  loi.on.input("500");
  loi.on.enter();
  assert.equal(loi.pump(), null);
  loi.on.click(O("trip:1"));
  loi.on.input("500");
  loi.on.snapshot(9, new Map([["trip:1|price", "900"]]), BON_HANG, { thang: thangCua(BON_HANG) });
  loi.on.enter();
  assert.deepEqual([loi.pump().value, loi.s.outbox[0].saw.vnd], ["500", "500"]);
});

test("hàng giấy có thể không có: Enter sau khi gõ số thì tới ô dừng, số gõ tiếp vào khay", () => {
  const loi = trang({ hang: { "trip:2": { doubt: true } } });
  loi.on.click(O("trip:1"));
  loi.on.input("100");
  loi.on.enter();
  loi.on.input("200");
  loi.on.enter();
  assert.deepEqual(loi.s.active, { row: lib.DUNG, col: "price" });
  loi.on.digit("3");
  loi.on.enter();
  assert.deepEqual([guiDuoc(loi).map((x) => x[0]), trongKhay(loi)], [["trip:1", "trip:2"], ["3"]]);
});

test("ô sổ không nhận số (diec): số gõ vào khay, không thành lệnh; Enter vẫn đi tiếp", () => {
  const loi = trang({ hang: { "trip:2": { diec: ["price"] } } });
  loi.on.click(O("trip:1"));
  loi.on.enter();
  loi.on.digit("9");
  loi.on.enter();
  assert.deepEqual([loi.pump(), trongKhay(loi), loi.s.active], [null, ["9"], O("trip:3")]);
});

// Bảng được vẽ lại lúc số còn gõ dở ở khay (review 2/1/2027): ô đang đứng thành ô nhận số giữa chừng cũng không được cắt số làm đôi.
test("số đang gõ dở ở khay mà ô thành ô nhận số giữa chừng: các chữ số sau vẫn vào khay, Enter nêu đủ một số, không thành lệnh", () => {
  const loi = trang({ hang: { "trip:2": { diec: ["price"] } } });
  go(loi, O("trip:2"), "41");
  loi.on.snapshot(6, new Map(), BON_HANG, { thang: thangCua(BON_HANG), rows: BON_HANG.map((row) => ({ row, shown: true, empty: true, work: false })) });
  for (const x of "070") loi.on.digit(x);
  assert.equal(loi.s.draft, null);
  loi.on.enter();
  assert.deepEqual([trongKhay(loi), loi.pump()], [["41070"], null]);
});

test("đang lọc Cần xử lý: Enter ở cột giá bỏ qua chuyến đã có giá, ↓ thì không; chuyến chen vào đoạn bị bỏ qua thì dừng", () => {
  const dau = () => trang({ todo: true, hang: { "trip:2": { empty: false } }, cells: [["trip:2|price", "1"]] });
  const a = dau();
  a.on.click(O("trip:1"));
  a.on.enter();
  assert.deepEqual(a.s.active, O("trip:3"));
  const b = dau();
  b.on.click(O("trip:1"));
  b.on.down();
  assert.deepEqual(b.s.active, O("trip:2"));
  const c = dau(), sau = ["trip:1", "trip:2", "trip:9", "trip:3", "trip:4"];
  c.on.click(O("trip:1"));
  c.on.snapshot(9, new Map([["trip:2|price", "1"]]), sau, { thang: thangCua(sau), todo: true, rows: sau.map((row) => ({ row, shown: true, empty: row !== "trip:2" && row !== "trip:9", work: false })) });
  c.on.enter();
  assert.equal(c.s.active, null);
});

test("trả lời số chờ: về chỗ gõ dở; vừa bấm thêm một ô trống khác thì có hai chỗ, tới ô dừng như trang hôm nay", () => {
  const dau = () => trang({ hoi: (y) => (y.value === "9" ? "PRICE_ODD" : null) });
  const go = (loi, so) => { loi.on.input(so); loi.on.enter(); };
  const a = dau();
  a.on.click(O("trip:1"));
  go(a, "9");
  go(a, "200");
  a.on.click(O("trip:1"));
  a.on.answer(true);
  assert.deepEqual(a.s.active, O("trip:3"));
  const b = dau();   // giấy có thể ở trip:2 (chỗ gõ dở), có thể ở trip:4 (ô trống vừa bấm): không đoán
  b.on.click(O("trip:1"));
  go(b, "9");
  b.on.click(O("trip:4"));
  b.on.click(O("trip:1"));
  b.on.answer(true);
  assert.deepEqual(b.s.active, O("DUNG"));
});

test("xét lại số chờ sau saved, same, conflict; không sau trả lời không lộ số nào (ba chuỗi oracle từng đỏ khi chạy 100.000)", () => {
  for (const secondMove of ["hold", "replace"]) {
    const tao = noi(lib, { ...HOP_ORACLE, secondMove });
    for (const hat of [16278, 28449, 34972]) assert.doesNotThrow(() => chay(hat, tao), `chuỗi ${hat}, ${secondMove}`);
  }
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

test("dán: chụp số đã thấy lúc bấm Ghi, dòng trống bỏ qua đúng một hàng; khoản thêm ở ô Khác mang tổng của loại phí đó", () => {
  const loi = moi({ cells: [["trip:3|price", "30"], ["trip:1|fee:4", "200"]] });
  loi.on.paste(O("trip:1"), ["10", "", "40", "50"]);
  loi.on.add("trip:1", 4, "99");
  const ra = guiHet(loi);
  assert.deepEqual(ra.map((m) => [m.cell.row.id, m.cell.col, m.op, m.saw, m.value, m.source, m.type]), [
    [1, "price", "set", { state: "null", month: T }, "10", "paste", undefined],
    [3, "price", "set", { state: "value", vnd: "30", month: T }, "40", "paste", undefined],
    [1, "other", "add", { state: "value", vnd: "200", month: T }, "99", "type", 4],
  ]);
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

// Mốc giấy đi cùng chỗ đang gõ dở: bấm xem một chuyến đã có giá rồi mới quay lại trả lời thì bảng vừa đổi vẫn phải làm dừng như khi không xem.
test("mục 6: bấm xem một chuyến đã có giá không đổi mốc giấy của chỗ đang gõ dở: chuyến chen, xóa, đổi chỗ vẫn làm dừng, không giá nào vào nhầm", () => {
  const dau = Array.from({ length: 10 }, (_, i) => `trip:${i + 1}`);
  const doiBang = {
    chen: (ds) => [...ds.slice(0, 3), "trip:99", ...ds.slice(3)],
    xoa: (ds) => ds.filter((r) => r !== "trip:4"),
    "doi-cho": (ds) => [...ds.slice(0, 3), ds[4], ds[3], ...ds.slice(5)],
  };
  for (const [viec, doi] of Object.entries(doiBang)) {
    for (const xem of [true, false]) {
      const cells = [["trip:9|price", "900"]];
      const loi = moi({ order: dau, cells, hoi: (m) => (m.value === "25" ? "PRICE_ODD" : null) });
      go(loi, O("trip:1"), "11");
      loi.on.enter();
      for (const x of "25") loi.on.digit(x);
      loi.on.enter();
      const gui = guiHet(loi);
      const ds = doi(dau);
      loi.on.snapshot(loi.s.so.version + 1, new Map(loi.s.so.cells), ds, thangCua(ds));
      if (xem) loi.on.click(O("trip:9"));
      loi.on.click(O("trip:2"));
      loi.on.answer(true);
      for (const gia of ["31", "41", "51"]) {
        for (const x of gia) loi.on.digit(x);
        loi.on.enter();
      }
      gui.push(...guiHet(loi));
      assert.deepEqual([gui.map((m) => [m.cell.row.id, m.value]), cau(loi)], [[[1, "11"], [2, "25"], [3, "31"]], [["chua-vao-o", "41"], ["chua-vao-o", "51"]]], `${viec}, ${xem ? "có" : "không"} bấm xem`);
    }
  }
});

// Mỗi mục: một câu chuyện chạy xanh trên lõi thật, và một chỗ phá vào mã nguồn mà chính câu chuyện đó phải đỏ.
function batDuoc(cau, sua, chuyen) {
  chuyen(lib);
  const hong = banHong(sua);   // dựng ở ngoài throws: chỗ phá không còn thì phải đỏ, không được tính là đã bắt
  assert.throws(() => chuyen(hong), { name: "AssertionError" }, `${cau}: phá mà câu chuyện vẫn xanh`);
}
const voi = (thuVien, them = {}) => {
  const order = them.order ?? ["trip:1", "trip:2", "trip:3"], thang = them.thang ?? thangCua(order);
  const loi = thuVien.tao({ order, cells: new Map(them.cells ?? []), version: 5, session: "s", policy: HOP_ORACLE, hoi: them.hoi ?? KHONG_HOI, thang, book: 7 });
  const snapshot = loi.on.snapshot;
  loi.ve = (ds, { cells = loi.s.so.cells, ...khac_ } = {}) => snapshot(loi.s.so.version + 1, new Map(cells), ds, { thang, ...khac_ });
  return loi;
};
const LA = (m) => (m.value === "25" ? "PRICE_ODD" : null);

// Số dán không có hàng chắc chắn nằm ở khay trong khi con trỏ vẫn ở một chuyến; rồi ghé đồng ý một phí đang chờ.
const gheKhiConSoDan = (xao) => {
  const thang = thangCua(["trip:1", "trip:2", "trip:3", "trip:9"]);
  const loi = voi(lib, { thang, hoi: (y) => (y.value === "9" ? "PRICE_ODD" : null) });
  loi.on.click(O("trip:3", "fee:1"));
  loi.on.input("9");
  loi.on.click(O("trip:1"));
  loi.on.input("10");
  loi.on.enter();
  loi.on.pasteAt([[O("trip:2"), "41"], [null, "42"]]);
  if (xao) loi.ve(["trip:1", "trip:2", "trip:9", "trip:3"]);   // chèn dưới chỗ đang đứng: chưa dừng
  assert.deepEqual(loi.s.active, O("trip:2"));
  loi.on.click(O("trip:3", "fee:1"));
  loi.on.answer(true);
  return loi;
};

test("mục 7 điểm 5: còn giá dán ở khay mà chưa dừng, ghé đồng ý phí chờ xong vẫn về chỗ đang gõ dở", () => {
  const loi = gheKhiConSoDan(false);
  // Luật con trỏ có hai chỗ có thể nên tới ô dừng của trang hôm nay, không phải dừng vì không chắc (active null).
  assert.deepEqual([loi.s.active, so(loi)], [O("DUNG"), ["42"]]);
});

test("mục 6 điểm 6: dừng sau lượt ghé là lượt dừng mới, bấm ô thì đặt số gõ trong lượt ấy chứ không phải giá dán cũ", () => {
  const loi = gheKhiConSoDan(true);
  assert.equal(loi.s.active, null);
  dong(loi, "43");
  loi.on.click(O("trip:2"));
  assert.deepEqual([loi.s.draft?.text, so(loi)], ["43", ["42"]]);
});

test("nút đếm sang tháng khác nhớ chỗ đang chép: trả lời xong, giá kế tiếp vẫn vào chuyến của tháng đó", () => {
  const T11 = ["trip:1", "trip:2", "trip:3"], T12 = ["trip:9"];
  const thang = new Map([...T11.map((r) => [r, "2026-11"]), ["trip:9", "2026-12"]]);
  batDuoc("nút đếm không nhớ chỗ", [["if (!s.tro.at) s.tro = { ...s.tro, at: { month, row: null, col: 'price' } }; },", "},"]], (thuVien) => {
    const loi = voi(thuVien, { order: T12, thang, hoi: LA });
    go(loi, O("trip:9"), "25");
    loi.on.enter();
    loi.on.leave();   // bấm sang tháng 11
    loi.ve(T11);
    go(loi, O("trip:1"), "11");
    loi.on.enter();
    const gui = guiHet(loi);
    loi.on.turn("2026-11");   // như trang: nhớ chỗ rồi mới sang tháng có giá chờ
    loi.ve(T12);
    loi.on.anchor("2026-12");
    loi.on.click(O("trip:9"));
    loi.on.answer(true);
    loi.ve(T11);
    for (const x of "12") loi.on.digit(x);
    loi.on.enter();
    gui.push(...guiHet(loi));
    assert.deepEqual(gui.map((m) => [m.cell.row.id, m.value]), [[1, "11"], [9, "25"], [2, "12"]]);
  });
});

const so = (loi) => loi.s.notices.filter((x) => x.kind === "chua-vao-o").map((x) => x.value);
const dong = (loi, chu) => { for (const x of chu) loi.on.digit(x); loi.on.enter(); };

test("mục 6 điểm 11: Esc ở ô dừng không xóa số nào của lượt dừng vì không chắc", () => {
  batDuoc("Esc xóa cả khay", [["s.notices = s.notices.filter(x => x.giay?.month !== s.thangXem);", "s.notices = [];"]], (thuVien) => {
    const loi = voi(thuVien);
    go(loi, O("trip:1"), "11");
    loi.on.enter();
    loi.ve(["trip:1", "trip:9", "trip:2", "trip:3"]);
    dong(loi, "41");
    for (const chu of ["51", "61"]) {   // Esc như trang gọi: đứng lại ở ô dừng, rồi đọc câu
      loi.on.stop(loi.s.het);
      loi.on.read();
      dong(loi, chu);
    }
    loi.on.stop(loi.s.het);
    loi.on.read();
    assert.deepEqual(so(loi), ["41", "51", "61"]);
  });
});

test("tháng đang xem lấy từ trang: tháng chưa có chuyến thì số gõ ở ô dừng vẫn đứng ở tháng đó", () => {
  const loi = voi(lib);
  loi.ve([], { xem: "2026-12" });
  loi.on.click(O("DUNG"));
  dong(loi, "73");
  assert.deepEqual(loi.s.notices.map((x) => [x.value, x.giay?.month]), [["73", "2026-12"]]);
});

test("mục 6 điểm 6: số ở khay chỉ tự vào ô cùng loại; ô khác loại thì chỉ mở ô, Delete và Enter làm việc thường; bấm vào chính số thì vào ô đang chọn", () => {
  for (const [cu, sang] of [["price", "fee:1"], ["fee:1", "price"]]) {
    const loi = voi(lib, { cells: [["trip:3|price", "900"], ["trip:3|fee:1", "500"]] });
    go(loi, O("trip:1", cu), "11");
    loi.on.enter();
    loi.ve(["trip:1", "trip:9", "trip:2", "trip:3"]);
    dong(loi, "41");
    loi.on.click(O("trip:3", sang));
    assert.deepEqual([so(loi), loi.s.draft], [["41"], null], `${cu} → ${sang}`);
    loi.on.input("");
    loi.on.enter();
    assert.deepEqual([guiHet(loi).map((m) => [m.cell.col, m.op]).at(-1), so(loi)], [[sang, "clear"], ["41"]], `${cu} → ${sang}`);
    loi.on.click(O("trip:2", sang));
    loi.on.pick("41");
    loi.on.enter();
    assert.deepEqual([guiHet(loi).map((m) => [m.cell.col, m.value]), so(loi)], [[[sang, "41"]], []], `${cu} → ${sang}`);
  }
});

// Số dán thừa dưới hàng cuối cũng mang cột đã dán: không rơi vào ô khác loại.
test("mục 6 điểm 6: giá dán thừa dưới hàng cuối đã lấy vào ô giá thì không theo tay bấm sang ô phí", () => {
  const loi = moi({ cells: [["trip:1|fee:1", "500"]] });
  loi.on.click(O("trip:3"));
  loi.on.paste(O("trip:3"), ["41", "42"]);
  loi.on.click(O("trip:2"));
  loi.on.pick("42");
  loi.on.click(O("trip:1", "fee:1"));
  assert.deepEqual([so(loi), loi.s.draft], [["42"], null]);
});

test("Delete ở số chờ đang ghé: đứng tại ô, mốc giấy của chỗ đang gõ dở còn nguyên, gõ lại rồi Enter thì bảng vừa đổi vẫn làm dừng", () => {
  batDuoc("Delete bỏ mốc cũ", [["ketThuc(c, 'dropped', 'DECLINED');\n      },", "ketThuc(c, 'dropped', 'DECLINED');\n        s.ve = null;\n      },"]], (thuVien) => {
    const loi = voi(thuVien, { hoi: LA });
    go(loi, O("trip:1"), "25");
    loi.on.enter();
    loi.on.click(O("trip:2"));   // tự chọn chỗ chép, rồi bảng chen một chuyến ngay trên nó
    loi.ve(["trip:1", "trip:9", "trip:2", "trip:3"]);
    loi.on.click(O("trip:1"));
    loi.on.drop();
    assert.equal(loi.s.active?.row, "trip:1", "Delete bỏ số chờ thì đứng tại ô");
    dong(loi, "26");
    dong(loi, "31");
    assert.deepEqual([guiHet(loi).map((m) => [m.cell.row.id, m.value]), so(loi)], [[[1, "26"]], ["31"]]);
  });
});

test("trả lời số chờ rồi về chỗ đang chép: thứ tự trên giấy là của chỗ đó, không phải của lúc đi ghé", () => {
  batDuoc("về chỗ cũ mà lấy thứ tự lúc ghé", [["if (ve) s.moc = ve.moc;", ""]], (thuVien) => {
    const order = ["trip:1", "trip:2", "trip:3", "trip:4", "trip:5"];
    const loi = voi(thuVien, { order, hoi: LA, thang: thangCua([...order, "trip:9"]) });
    go(loi, O("trip:1", "fee:1"), "25");
    loi.on.enter();
    loi.on.click(O("trip:2"));   // chỗ chép: cột giá, gõ liền ba giá rồi đứng ở chuyến 5
    for (const gia of ["11", "12", "13"]) dong(loi, gia);
    loi.ve([...order, "trip:9"]);   // chuyến mới chen dưới chỗ đang chép, trước lượt ghé
    loi.on.click(O("trip:1", "fee:1"));
    loi.on.answer(true);
    assert.deepEqual(loi.s.active, O("trip:5"), "trả lời xong thì về chỗ đang chép");
    dong(loi, "14");
    assert.equal(loi.s.active, null, "hàng kế không có trên giấy thì dừng");
    dong(loi, "31");
    assert.deepEqual([guiHet(loi).filter((m) => m.cell.col === "price").map((m) => [m.cell.row.id, m.value]), so(loi)], [[[2, "11"], [3, "12"], [4, "13"], [5, "14"]], ["31"]]);
  });
});

test("đi ngang một ô chữ không phải là ra khỏi bảng: số gõ ở đó vẫn tính vào luật con trỏ", () => {
  batDuoc("ô chữ tính như ra ngoài bảng", [["if (ngang) s.tro = Move.arrive(", "if (false) s.tro = Move.arrive("]], (thuVien) => {
    const loi = voi(thuVien, { order: ["trip:1", "trip:2", "trip:3", "trip:4", "trip:5"], hoi: LA });
    go(loi, O("trip:1"), "11");
    loi.on.enter();
    dong(loi, "25");
    loi.on.leave({ row: "trip:4", col: "date" }, "on");
    dong(loi, "11");
    loi.on.click(O("trip:2"));
    dong(loi, "11");
    assert.equal(loi.s.active?.row, "DUNG", "hai chỗ có thể: không chắc");
  });
});

// Ô Khác không bao giờ là chỗ gõ dở: chỗ để về, và loại cột của số gõ sau đó, là của ô giá hay ô phí trước khi tới ô Khác.
const loaiOKhay = (loi) => loi.s.notices.filter((x) => x.kind === "chua-vao-o").map((x) => [x.value, x.cot]);

test("ô Khác: đi dọc cột Khác, gõ số ở đó, rồi trả lời số chờ thì con trỏ về ô giá đang chép dở, không về ô Khác", () => {
  for (const di of ["enter", "down"]) {
    const loi = cho45();
    go(loi, O("trip:3", "other"), "8");
    loi.on[di]();
    loi.on.click(O("trip:1"));
    loi.on.answer(false);
    assert.deepEqual([loi.s.active?.row, loi.s.active?.col], ["trip:2", "price"], di);
    assert.deepEqual(loaiOKhay(loi), [["8", "other"]], `${di}: số gõ ngay trên ô Khác không đoán là giá hay phí`);
  }
});

test("ô Khác: ghé số chờ từ ô Khác mà phải dừng thì số gõ sau mang loại cột của ô giá trước đó, không tự vào ô phí", () => {
  for (const [duong, toiOKhac] of [["bấm ô Khác", (loi) => loi.on.click(O("trip:3", "other"))],
    ["Enter dọc cột Khác tới ô dừng", (loi) => { go(loi, O("trip:4", "other"), "8"); loi.on.enter(); assert.equal(loi.s.active?.row, "DUNG"); }]]) {
    const loi = cho45();
    toiOKhac(loi);
    loi.on.click(O("trip:1"));
    loi.on.snapshot(6, new Map([["trip:1|price", "1000"]]), ["trip:1", "trip:3", "trip:4"]);   // chuyến của chỗ đang chép dở bị xóa: trả lời xong phải dừng
    loi.on.answer(false);
    dong(loi, "7");
    assert.deepEqual(loaiOKhay(loi).at(-1), ["7", "price"], duong);
    loi.on.click(O("trip:3", "fee:4"));
    assert.deepEqual([loi.s.draft?.text, trongKhay(loi).includes("7")], [undefined, true], `${duong}: giá không tự vào ô phí`);
  }
});

test("số nêu kèm một hàng không rời câu chỉ vì hàng khác mang đúng số đó", () => {
  const order = ["trip:1", "trip:2", "trip:3", "trip:4"], rows = order.map((row) => ({ row, shown: true, empty: true, work: false, diec: row === "trip:2" ? ["price"] : [] }));
  for (const [cau, sua] of [
    ["sổ nhận số đó ở hàng khác", [["!(x.giay?.row && soTrongSo(x.giay) === x.value)", "!(x.giay?.row && s.order.some(row => soTrongSo({ ...x.giay, row }) === x.value))"]]],
    ["gõ số đó ở hàng khác", [["(x.giay.row ?? addr.row) === addr.row", "true"]]],
  ]) {
    const [tim] = sua[0], file = NGUON.includes(tim) ? "so-khach-v7-loi-nhap.js" : "so-khach-v7-loi-khay.js";
    const chuyen = (thuVien) => {
      const loi = voi(thuVien, { order });
      loi.ve(order, { rows });
      go(loi, O("trip:2"), "55");
      loi.on.enter();
      loi.ve(order, { rows, cells: [["trip:3|price", "55"]] });
      go(loi, O("trip:4"), "55");
      loi.on.enter();
      assert.deepEqual(so(loi), ["55"], cau);
    };
    if (file.endsWith("nhap.js")) batDuoc(cau, sua, chuyen);
    else { chuyen(lib); const hong = banHongKhay(sua); assert.throws(() => chuyen(hong), { name: "AssertionError" }, `${cau}: phá mà câu chuyện vẫn xanh`); }
  }
});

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
  assert.deepEqual(guiHet(dongY).map((m) => [m.id, m.saw, m.value]), [["s:1", { state: "value", vnd: "1000", month: T }, "45"]]);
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

test("mục 7: rời ô vừa gõ bằng cách bấm vào ô đang chờ thì trả lời xong tới ô sau số vừa gõ; vừa có chuyến chen vào đó thì dừng", () => {
  const goDo = () => { const loi = cho45(); for (const x of "50") loi.on.digit(x); loi.on.click(O("trip:1")); return loi; };
  const yen = goDo();
  yen.on.answer(true);
  assert.deepEqual(yen.s.active, O("trip:3"));
  const chen = goDo();
  chen.on.snapshot(6, new Map([["trip:1|price", "1000"]]), ["trip:1", "trip:2", "trip:9", "trip:3", "trip:4"]);
  chen.on.answer(true);
  assert.equal(chen.s.active, null);
});

test("mục 7: đồng ý ở ô lúc tới đã chờ thì đi tiếp như trang hôm nay; giữ lại, Esc thì về chỗ gõ dở, Delete thì đứng tại ô", () => {
  const len = () => { const loi = cho45(); loi.on.up(); assert.deepEqual(loi.s.active, O("trip:1")); return loi; };
  const dongY = len();
  dongY.on.answer(true);
  assert.deepEqual(dongY.s.active, O("trip:2"));
  for (const [phim, bam, conCho] of [["giữ lại", (l) => l.on.answer(false), false], ["Delete", (l) => l.on.drop(), false], ["Esc", (l) => l.on.esc(), true]]) {
    const loi = len();
    bam(loi);
    assert.deepEqual([loi.s.active, loi.shown(O("trip:1")), loi.pump()], [O(phim === "Delete" ? "trip:1" : "trip:2"), conCho ? "45" : "1000", null], phim);
  }
});

test("mục 7: chỗ để về đã bị xóa hay sang tháng khác thì dừng", () => {
  for (const [ten2, thang] of [["xóa", thangCua(["trip:1", "trip:3", "trip:4"])], ["sang tháng", new Map([...thangCua(BON), ["trip:2", "2027-02"]])]]) {
    const loi = cho45();
    loi.on.click(O("trip:1"));
    loi.on.snapshot(6, new Map([["trip:1|price", "1000"]]), ["trip:1", "trip:3", "trip:4"], thang);
    loi.on.answer(true);
    assert.equal(loi.s.active, null, ten2);
  }
});

test("mục 7: người khác đổi đúng ô thì thôi chờ và giữ số tại ô, xóa chuyến thì số về khay; sổ đã có đúng số đó thì thôi chờ im", () => {
  for (const [ten2, cells, order, kq, cauBao] of [
    ["đổi số", [["trip:1|price", "2000"]], BON, { result: "conflict", code: "CELL_CHANGED" }, [["xung-dot", "45"]]],
    ["xóa chuyến", [], BON.slice(1), { result: "dropped", code: "TRIP_NOT_FOUND" }, [["chua-vao-o", "45"]]],
    ["đã có đúng số", [["trip:1|price", "45"]], BON, { result: "same" }, []],
  ]) {
    const loi = cho45();
    loi.on.snapshot(6, new Map(cells), order);
    assert.deepEqual([ketQua(loi, "s:1"), cau(loi), loi.s.outbox.length], [kq, cauBao, 0], ten2);
  }
  const an = cho45();
  an.on.snapshot(6, new Map([["trip:1|price", "1000"]]), BON.slice(1), thangCua(BON));   // chỉ không còn hiện (đổi tháng), chuyến vẫn còn trong sổ
  assert.equal(an.s.outbox.length, 1);
});

test("mục 7: số chờ cũng được xét lại sau mỗi câu trả lời, không đợi bản sổ kế", () => {
  const loi = moi({ cells: [["trip:1|price", "1000"]], hoi: HOI });
  go(loi, O("trip:1"), "20");
  loi.on.enter();
  const dau = loi.pump();
  go(loi, O("trip:1"), "45");
  loi.on.enter();
  loi.on.snapshot(9, new Map([["trip:1|price", "3000"]]), ["trip:1", "trip:2", "trip:3"]);   // còn lệnh trước ở ô: chưa xét
  assert.equal(loi.s.outbox.length, 2);
  loi.on.reply(dau.id, { ok: true, version: 6 });
  assert.deepEqual([loi.s.outbox.length, cau(loi), loi.shown(O("trip:1"))], [0, [["xung-dot", "45"]], "3000"]);
});

test("mục 7: COUNTED_CHANGES lấy Thành tiền lúc câu hỏi mở", () => {
  const cells = [["legacy:9|fee:4", "200"], ["legacy:9|counted", "1200"]];
  const loi = moi({ cells, order: ["legacy:9", "legacy:10"], hoi: HOI });
  go(loi, O("legacy:9", "fee:4"), "300");
  loi.on.enter();
  loi.on.snapshot(6, new Map([["legacy:9|fee:4", "200"], ["legacy:9|counted", "1500"]]), ["legacy:9", "legacy:10"]);
  loi.on.click(O("legacy:9", "fee:4"));
  loi.on.answer(true);
  assert.deepEqual(loi.pump().saw, { state: "value", vnd: "200", month: T, counted: "1500" });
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

// ---- Luật dừng theo phạm vi (mục 10) và số đã thấy (mục 2, 4) ----
const BA = ["trip:1", "trip:2", "trip:3"];
const khay = (loi) => loi.s.notices.map((x) => [x.kind, x.value, x.tu?.row, x.tu?.col]);

test("sửa một khoản từ khung (on.line): không dời con trỏ, không mở ô, không đụng khay; số đã thấy là số của chính khoản đó", () => {
  const cells = [["trip:1|line:9", "200"], ["trip:1|fee:4", "200"], ["legacy:5|line:3", "-50"], ["legacy:5|counted", "900"]];
  const loi = moi({ cells, order: ["trip:1", "legacy:5"] });
  go(loi, O("legacy:5", "fee:4"), "1");
  loi.on.enter();                                    // hết chuyến
  for (const x of "7000000") loi.on.digit(x);
  loi.on.enter();                                    // số nêu ở dòng tổng
  const truoc = [loi.s.active, khay(loi)];
  assert.deepEqual(truoc[1].map((x) => x[1]), ["7000000"]);
  const id = loi.on.line(O("trip:1", "line:9"), "7000000", { note: "bốc lại" });
  assert.deepEqual([loi.s.active, loi.s.draft, khay(loi)], [truoc[0], null, truoc[1]]);
  assert.deepEqual(guiHet(loi).filter((m) => m.cell.col.startsWith("line:")).map((m) => [m.id, m.op, m.value, m.saw, m.note, m.source]),
    [[id, "set", "7000000", { state: "value", vnd: "200", month: T }, "bốc lại", "type"]]);
  loi.on.line(O("legacy:5", "line:3"), "-70");       // số âm, dòng sổ gốc mang Thành tiền đã thấy
  loi.on.line(O("trip:1", "line:99"), null);         // khoản đã mất
  assert.deepEqual(guiHet(loi).map((m) => [m.op, m.value, m.saw]),
    [["set", "-70", { state: "value", vnd: "-50", month: T, counted: "900" }], ["void", null, { state: "missing", month: T }]]);
});

test("dán vào đúng các ô (on.pasteAt): số đã thấy chụp lúc gọi, số chờ hỏi ở ô đó bị thay không hỏi, con trỏ ở yên, số thừa nêu là hết chuyến", () => {
  const loi = moi({ cells: [["trip:2|price", "500"]], hoi: (y) => (y.value === "45" ? "PRICE_ODD" : null) });
  go(loi, O("trip:1"), "45");
  loi.on.enter();                                    // chờ hỏi
  loi.on.click(O("trip:3"));
  const cho = loi.s.outbox[0].id;
  const ids = loi.on.pasteAt([[O("trip:1"), "60"], [O("trip:2"), "70"], [O("trip:9"), "90"]], { after: O("trip:3"), du: ["80"] });
  assert.deepEqual([loi.s.active, ketQua(loi, cho)], [O("trip:3"), { result: "dropped", code: "REPLACED" }]);
  assert.deepEqual(loi.s.outbox.map((c) => [c.id, c.addr.row, c.state, c.value, c.saw.state, c.saw.vnd]),
    [[ids[0], "trip:1", "wait", "60", "null", undefined], [ids[1], "trip:2", "wait", "70", "value", "500"]]);
  assert.deepEqual(loi.s.notices.map((x) => [x.value, x.tu?.row, x.giay?.row, x.giay?.col, x.giay?.end]),
    [["90", "trip:9", undefined, undefined, undefined], ["80", undefined, null, "price", true]]);
  const cot = moi();                                 // cột dán từ một ô quá hàng cuối cũng nêu là hết chuyến, không gán cho hàng bắt đầu
  cot.on.paste(O("trip:3"), ["5", "6"]);
  assert.deepEqual(cot.s.notices.map((x) => [x.value, x.giay.row, x.giay.end]), [["6", null, true]]);
});

test("số gõ ở ô dừng lúc một chuyến của tháng đang chuyển đi: tháng đó tính là có chuyến đi (màn sang tháng khác vẫn phải nêu); không chuyển tháng thì không", () => {
  // daLuu: máy chủ đã trả lời đổi ngày. daVe: bảng cũng đã vẽ lại không còn chuyến đó; giấy đang chép vẫn có nó và trang còn có thể sang tháng của nó.
  for (const [ngay, roi, daLuu, daVe] of [["2027-02-21", true], ["2027-02-21", true, true], ["2027-02-21", true, true, true], ["2027-01-21", false], ["2027-01-21", false, true], [null, false]]) {
    const loi = moi({ cells: [["trip:3|date", "2027-01-15"]], order: ["trip:3", "trip:1", "trip:2"] });
    if (ngay) { loi.on.click(O("trip:3", "date")); loi.on.input(ngay); loi.on.leave(); }
    if (daLuu) guiHet(loi);
    if (daVe) loi.on.snapshot(loi.s.so.version + 1, new Map([["trip:3|date", ngay]]), ["trip:1", "trip:2"], new Map([["trip:1", "2027-01"], ["trip:2", "2027-01"], ["trip:3", "2027-02"]]));
    go(loi, O("trip:2"), "5");
    loi.on.enter();                                    // hết chuyến
    for (const x of "73000") loi.on.digit(x);
    loi.on.enter();
    assert.deepEqual(loi.s.notices.map((x) => [x.value, x.giay.row, loi.on.chuyenDi(x.giay.month)]), [["73000", null, roi]], String(ngay));
  }
});

test("số đã vào khay rồi chuyến mới đổi tháng: lúc vẽ dòng tổng vẫn tính là tháng đó có chuyến đi", () => {
  const loi = moi({ cells: [["trip:3|date", "2027-01-15"]], order: ["trip:3", "trip:1", "trip:2"] });
  go(loi, O("trip:2"), "5");
  loi.on.enter();
  for (const x of "73000") loi.on.digit(x);
  loi.on.enter();
  const [{ giay }] = loi.s.notices;
  assert.equal(loi.on.chuyenDi(giay.month), false);
  loi.on.click(O("trip:3", "date"));
  loi.on.input("2027-02-21");
  loi.on.leave();
  assert.equal(loi.on.chuyenDi(giay.month), true, "lệnh chưa gửi");
  guiHet(loi);
  assert.equal(loi.on.chuyenDi(giay.month), true, "đã lưu");
});

test("chuyến đổi ngày thêm lần nữa ở tháng mới vẫn tính là đã rời tháng đầu; đổi về lại tháng đó thì thôi", () => {
  for (const [lan2, roi, conLai] of [["2027-02-25", true, ["trip:1", "trip:2"]], ["2027-01-20", false, ["trip:3", "trip:1", "trip:2"]]]) {
    const loi = moi({ cells: [["trip:3|date", "2027-01-15"]], order: ["trip:3", "trip:1", "trip:2"] });
    const ve = (iso, order) => loi.on.snapshot(loi.s.so.version + 1, new Map([["trip:3|date", iso]]), order, new Map([["trip:1", "2027-01"], ["trip:2", "2027-01"], ["trip:3", iso.slice(0, 7)]]));
    const doi = (iso) => { loi.on.click(O("trip:3", "date")); loi.on.input(iso); loi.on.leave(); guiHet(loi); };
    doi("2027-02-21");
    ve("2027-02-21", ["trip:3"]);
    doi(lan2);
    ve(lan2, conLai);
    go(loi, O("trip:2"), "5");
    loi.on.enter();
    for (const x of "73000") loi.on.digit(x);
    loi.on.enter();
    assert.deepEqual(loi.s.notices.map((x) => [x.value, loi.on.chuyenDi(x.giay.month)]), [["73000", roi]], lan2);
  }
});

test("số gõ ở ô dừng của tháng vừa nhận một chuyến cũng phải nêu ở tháng khác: trang tự theo chuyến sang đó, giấy đang chép vẫn là tháng cũ", () => {
  const loi = moi({ cells: [["trip:3|date", "2027-01-15"]], order: ["trip:3", "trip:1", "trip:2"] });
  loi.on.click(O("trip:3", "date"));
  loi.on.input("2027-02-21");
  loi.on.leave();
  guiHet(loi);
  loi.on.snapshot(loi.s.so.version + 1, new Map([["trip:3|date", "2027-02-21"]]), ["trip:3"], new Map([["trip:1", "2027-01"], ["trip:2", "2027-01"], ["trip:3", "2027-02"]]));
  go(loi, O("trip:3"), "5");
  loi.on.enter();
  for (const x of "73000") loi.on.digit(x);
  loi.on.enter();
  assert.deepEqual(loi.s.notices.map((x) => [x.value, x.giay.month, loi.on.chuyenDi(x.giay.month)]), [["73000", "2027-02", true]]);
});

test("đang lọc Cần xử lý: chuyến có giá dán còn trong hàng đợi được đi qua; lưu xong thì không còn là lý do để đi qua", () => {
  const loi = moi({ cells: [] });
  const rows = BA.map((row) => ({ row, shown: true, empty: true, work: false, doubt: false, loose: false, diec: [] }));
  loi.on.loc(rows, true);
  loi.on.pasteAt([[O("trip:2"), "60"]]);
  go(loi, O("trip:1"), "5");
  loi.on.enter();
  assert.deepEqual(loi.s.active, O("trip:3"));
  guiHet(loi);
  loi.on.click(O("trip:1"));
  loi.on.down();
  assert.deepEqual(loi.s.active, O("trip:2"));
});

test("dán ở tháng đã đổi một chuyến đi: số thừa cũng phải nêu ở tháng khác; dán lại không thành hai số", () => {
  const loi = moi({ cells: [["trip:3|date", "2027-01-15"]], order: ["trip:3", "trip:1", "trip:2"] });
  loi.on.click(O("trip:3", "date"));
  loi.on.input("2027-02-21");
  loi.on.leave();
  for (let lan = 0; lan < 2; lan += 1) loi.on.pasteAt([[O("trip:2"), ""]], { du: ["80", "80"] });
  assert.deepEqual(loi.s.notices.map((x) => [x.value, x.giay.row, x.giay.end, loi.on.chuyenDi(x.giay.month)]), [["80", null, true, true], ["80", null, true, true]]);
});

// Đầu sổ nêu ba ô rồi đếm, nên lượt dán bị trả lại có hơn ba số thì dòng tổng nêu đủ (review 2/1/2027).
test("lượt dán bị trả lại: dòng tổng nêu từng số kèm hàng của nó, trừ số sổ đã có; trả lại lần nữa không thành hai; dán được thì hết", () => {
  const loi = moi({ cells: [["trip:2|price", "60"]] }), so = [["trip:1", "50"], ["trip:2", "60"], ["trip:3", "70"]].map(([row, value]) => ({ addr: O(row), value }));
  for (let lan = 0; lan < 2; lan += 1) loi.on.traDan(so, "2027-01");
  assert.deepEqual(loi.s.notices.map((x) => [x.value, x.giay.row, x.giay.month]), [["50", "trip:1", "2027-01"], ["70", "trip:3", "2027-01"]]);
  loi.on.pasteAt([[O("trip:1"), "50"], [O("trip:3"), "70"]]);
  guiHet(loi);
  assert.deepEqual(loi.s.notices, []);
});

test("bị từ chối vì người khác mà sổ mới chưa vẽ: vẽ lại bản cũ chưa phải là đã thấy số của họ", () => {
  const cells = [["trip:1|price", "1000"]], order = ["trip:1", "trip:2", "trip:3"];
  for (const [ten, ban, so] of [["bản mới hơn", 6, "1000"], ["cùng bản mà ô đã khác", 5, "6666"]]) {
    const loi = moi();
    go(loi, O("trip:1"), "7200");
    loi.on.enter();
    const m = loi.pump();
    loi.on.snapshot(5, new Map([["trip:1|price", "7200"]]), order);   // trang vẽ đè số đang gửi của mình lên sổ
    loi.on.reply(m.id, { ok: false, code: "CELL_CHANGED" });
    assert.equal(loi.s.notices[0].moi, false, ten);
    loi.on.snapshot(5, new Map(cells), order);
    assert.equal(loi.s.notices[0].moi, false, ten);
    loi.on.snapshot(ban, new Map([["trip:1|price", so]]), order);
    assert.equal(loi.s.notices[0].moi, true, ten);
  }
});

// Một số gõ dở ở chuyến vừa bị xóa nằm ở khay; bấm chuyến kế thì nó vào ô, chưa gửi.
const datTuKhay = () => {
  const loi = moi(), con = ["trip:2", "trip:3"];
  loi.on.click(O("trip:1"));
  for (const x of "41050000") loi.on.digit(x);
  loi.on.snapshot(6, new Map(), con);
  loi.on.enter();
  loi.on.click(O("trip:2"));
  assert.deepEqual([loi.s.draft?.text, loi.s.draft?.khay, khay(loi)], ["41050000", true, []]);
  return loi;
};
const CU = [["chua-vao-o", "41050000", undefined, undefined]];

test("số từ khay trong ô nhập, gõ tiếp ở cuối chữ: chỉ phần vừa gõ là số mới, số cũ về khay, không nối", () => {
  const loi = datTuKhay();
  loi.on.input("410500004");
  assert.deepEqual([loi.s.draft.text, khay(loi)], ["4", CU]);
  loi.on.input("41070000");
  loi.on.enter();
  assert.deepEqual([guiHet(loi).map((m) => m.value), khay(loi)], [["41070000"], CU]);
});

test("số từ khay trong ô nhập bị gõ đè hay xóa trắng: số cũ về khay; xóa trắng không thành lệnh xóa giá", () => {
  const de = datTuKhay();
  de.on.input("1");
  de.on.input("160000");
  assert.deepEqual([de.s.draft.text, khay(de)], ["160000", CU]);
  const trang = datTuKhay();
  trang.s.so.cells.set("trip:2|price", "5000");       // ô đang có giá trong sổ
  trang.on.input("");
  trang.on.enter();
  assert.deepEqual([guiHet(trang), khay(trang)], [[], CU]);
});

test("tháng chụp ở chữ số đầu, lúc dán, lúc thêm khoản; ngày và nội địa của dòng sổ gốc không mang Thành tiền", () => {
  const cells = [["legacy:9|counted", "1200"], ["legacy:9|date", "2027-01-05"]];
  const loi = moi({ cells, order: ["legacy:9"] });
  go(loi, O("legacy:9"), "2");
  loi.on.snapshot(6, new Map(cells), ["legacy:9"], new Map([["legacy:9", "2027-02"]]));
  loi.on.digit("5");
  loi.on.enter();
  loi.on.add("legacy:9", 4, "7");
  loi.on.paste(O("legacy:9"), ["8"]);
  go(loi, O("legacy:9", "fee:domestic"), "9");
  loi.on.click(O("legacy:9", "date"));
  loi.on.input("2027-02-07");
  loi.on.enter();
  assert.deepEqual(guiHet(loi).map((m) => [m.cell.col, m.saw.month, m.saw.counted]), [
    ["price", "2027-01", "1200"], ["other", "2027-02", "1200"], ["price", "2027-02", "1200"], ["fee:domestic", "2027-02", undefined], ["date", "2027-02", undefined],
  ]);
});

test("xóa trắng ở chuyến đã chuyển tháng: không có số để cất, chỉ còn câu chưa xóa; × là hết", () => {
  for (const luc of ["bản sổ", "trả lời"]) {
    const loi = moi({ cells: [["trip:2|fee:4", "200"]] });
    loi.on.click(O("trip:2", "fee:4"));
    loi.on.input("");
    loi.on.enter();
    if (luc === "bản sổ") loi.on.snapshot(6, new Map(), ["trip:1", "trip:3"], new Map([...thangCua(BA), ["trip:2", "2027-02"]]));
    else loi.on.reply(loi.pump().id, { ok: false, code: "ROW_MOVED" });
    assert.deepEqual([loi.pump(), khay(loi)], [null, [["chua-xoa", null, "trip:2", "fee:4"]]], luc);
    loi.on.click(O("trip:1"));
    loi.on.pick(null);
    assert.equal(loi.s.draft, null, "không phải số trong khay");
    loi.on.dismiss(loi.s.notices[0].id);
    assert.deepEqual(loi.s.notices, []);
  }
});

test("chuyến đã xóa: khoản cộng thêm và câu chưa lưu của nó cũng về khay kèm chỗ cũ, chuyến khác gửi tiếp", () => {
  const loi = moi({ cells: [["trip:2|price", "1000"]] });
  go(loi, O("trip:2"), "2");
  loi.on.enter();
  loi.on.reply(loi.pump().id, { ok: false, code: "CELL_CHANGED" });
  loi.on.add("trip:2", 4, "7");
  go(loi, O("trip:3"), "3");
  loi.on.enter();
  loi.on.snapshot(6, new Map(), ["trip:1", "trip:3"]);
  assert.deepEqual(khay(loi), [["chua-vao-o", "7", "trip:2", "other"], ["chua-vao-o", "2", "trip:2", "price"]]);
  assert.deepEqual(guiHet(loi).map((m) => m.value), ["3"]);
});

test("thêm khoản đúng loại đồng nghiệp vừa thêm: đứng lại, không ghi; ghi số của tôi thì gửi với tổng mới", () => {
  const may = new Map([["trip:1|fee:4", "200"]]), loi = moi({ cells: [...may] });
  may.set("trip:1|fee:4", "250");   // đồng nghiệp vừa thêm 50 cùng loại
  loi.on.add("trip:1", 4, "70");
  const m = loi.pump();
  assert.deepEqual([m.op, m.type, m.saw.vnd], ["add", 4, "200"]);
  loi.on.reply(m.id, { ok: false, code: "CELL_CHANGED" });
  assert.deepEqual([loi.pump(), cau(loi)], [null, [["xung-dot", "70"]]]);
  const { id } = loi.s.notices[0];
  loi.on.mine(id);
  assert.equal(loi.pump(), null, "chưa thấy tổng mới thì chưa có gì để đồng ý");
  loi.on.snapshot(6, new Map(may), BA);
  loi.on.mine(id);
  const lai = loi.pump();
  assert.deepEqual([lai.op, lai.type, lai.value, lai.saw.vnd, lai.id === m.id], ["add", 4, "70", "250", false]);
});

test("ghi số của tôi ở cột phí sau đụng độ thì hỏi lại: chưa trả lời cho số mới thì không xóa, không tính lại Thành tiền", () => {
  for (const [ma, chu] of [["FEE_CLEAR", ""], ["COUNTED_CHANGES", "70"]]) {
    const may = new Map([["trip:1|fee:4", "200"]]), loi = moi({ cells: [...may], hoi: () => ma });
    loi.on.click(O("trip:1", "fee:4"));
    loi.on.input(chu);
    loi.on.click(O("trip:2"));          // rời ô: số chờ hỏi
    loi.on.click(O("trip:1", "fee:4"));
    loi.on.answer(true);
    may.set("trip:1|fee:4", "350");     // đồng nghiệp vừa đổi đúng ô đó
    loi.on.reply(loi.pump().id, { ok: false, code: "CELL_CHANGED" });
    loi.on.snapshot(6, new Map(may), BA);
    loi.on.mine(loi.s.notices[0].id);
    assert.deepEqual([loi.pump(), loi.s.outbox.map((c) => [c.state, c.code])], [null, [["ask", ma]]], ma);
    loi.on.click(O("trip:1", "fee:4"));
    loi.on.answer(true);
    assert.equal(loi.pump().saw.vnd, "350", ma);
  }
});

test("cancel: lệnh còn chờ tới lượt thì rút khỏi hàng, lệnh đã đi, số chờ hỏi hay mã không có thì không", () => {
  const loi = moi({ hoi: (y) => (y.value === "45" ? "PRICE_ODD" : null) });
  for (const [row, chu] of [["trip:1", "5"], ["trip:2", "6"], ["trip:3", "45"]]) { go(loi, O(row), chu); loi.on.enter(); }
  const dau = loi.pump(), [, sau, hoiId] = loi.s.outbox.map((c) => c.id);
  assert.deepEqual([loi.on.cancel(dau.id), loi.on.cancel(hoiId), loi.on.cancel("s:99"), loi.on.cancel(sau), loi.on.cancel(sau)], [false, false, false, true, false]);
  assert.deepEqual([loi.s.outbox.map((c) => c.id), ketQua(loi, sau)], [[dau.id, hoiId], { result: "dropped", code: "DECLINED" }]);
});

// Khoản chuyến 1: loại 4 gồm dòng 9 (200) và một dòng 300 nữa.
const HAI_KHOAN = [["trip:1|fee:4", "500"], ["trip:1|line:9", "200"]];
const choXoa = (y) => (y.op === "clear" ? "FEE_CLEAR" : null);
const xoaCaO = (loi) => { loi.on.click(O("trip:1", "fee:4")); loi.on.input(""); loi.on.click(O("trip:2")); };
const veSo = (loi, cells) => loi.on.snapshot(loi.s.so.version, new Map(cells), ["trip:1", "trip:2", "trip:3"]);

test("số chờ hỏi ở cột phí đi theo việc xóa, sửa khoản của chính mình: không thành đụng số người khác; lệnh xóa hỏi sau lần sửa cũng vậy", () => {
  const hoi = (y) => choXoa(y) ?? (y.value === "45" ? "PRICE_ODD" : null);
  const soMoi = (loi) => { loi.on.click(O("trip:1", "fee:4")); loi.on.input("45"); loi.on.click(O("trip:2")); };
  for (const [moiSo, tong] of [[null, "300"], ["250", "550"]]) {
    for (const [ten, truoc, sau] of [["số mới chờ hỏi", soMoi, null], ["lệnh xóa hỏi sau lần sửa", null, xoaCaO]]) {
      const loi = moi({ cells: HAI_KHOAN, hoi });
      truoc?.(loi);
      const id = loi.on.line(O("trip:1", "line:9"), moiSo);
      sau?.(loi);
      veSo(loi, [["trip:1|fee:4", tong]]);              // màn vẽ đè việc đang gửi của mình lên sổ
      assert.equal(loi.pump().id, id);
      loi.on.reply(id, { ok: true, version: 6, cells: [["trip:1|fee:4", tong]] });
      assert.deepEqual([cau(loi), loi.s.outbox.map((c) => [c.state, c.saw.vnd])], [[], [["ask", tong]]], `${ten} ${tong}`);
      loi.on.click(O("trip:1", "fee:4"));
      loi.on.answer(true);
      assert.equal(loi.pump().saw.vnd, tong);
    }
  }
});

test("lệnh xóa đang chờ hỏi mà rồi sửa hay xóa một khoản của loại đó: việc sau thắng, lệnh xóa bị bỏ và nói chưa xóa, như khi thêm khoản", () => {
  for (const [moiSo, tong] of [[null, "300"], ["250", "550"]]) {
    const loi = moi({ cells: HAI_KHOAN, hoi: choXoa });
    xoaCaO(loi);
    const id = loi.on.line(O("trip:1", "line:9"), moiSo);
    veSo(loi, [["trip:1|fee:4", tong]]);
    assert.equal(loi.pump().id, id);
    loi.on.reply(id, { ok: true, version: 6, cells: [["trip:1|fee:4", tong]] });
    assert.deepEqual([cau(loi), loi.s.outbox, loi.pump()], [[["xung-dot", null]], [], null], tong);
  }
});

test("việc xóa khoản bị từ chối thì số chờ hỏi vẫn đối chiếu tổng cũ", () => {
  const loi = moi({ cells: HAI_KHOAN, hoi: choXoa });
  xoaCaO(loi);
  const id = loi.on.line(O("trip:1", "line:9"), null);
  veSo(loi, [["trip:1|fee:4", "300"]]);
  loi.pump();
  loi.on.reply(id, { ok: false, code: "INVALID_AMOUNT" });
  veSo(loi, HAI_KHOAN);
  assert.deepEqual(loi.s.outbox.map((c) => [c.state, c.saw.vnd]), [["ask", "500"]]);
});

test("gõ ở cột phí lúc lệnh xóa khoản còn đang đi: xóa xong thì số đã thấy là tổng còn lại; xóa hết khoản là chưa có", () => {
  for (const [cells, con, saw] of [[HAI_KHOAN, "300", ["value", "300"]], [[["trip:1|fee:4", "200"], ["trip:1|line:9", "200"]], null, ["missing", undefined]]]) {
    const loi = moi({ cells });
    const id = loi.on.line(O("trip:1", "line:9"), null);
    loi.pump();
    go(loi, O("trip:1", "fee:4"), "70");
    loi.on.enter();
    loi.on.reply(id, { ok: true, version: 6, cells: [["trip:1|fee:4", con]] });
    const m = loi.pump();
    assert.deepEqual([m.saw.state, m.saw.vnd], saw);
  }
});

test('"Vẫn ghi" xếp hàng lúc đồng ý: đi sau các số đã gõ trước đó, như trang hôm nay', () => {
  const loi = moi({ hoi: (y) => (y.value === "45" ? "PRICE_ODD" : null) });
  for (const [row, chu] of [["trip:1", "45"], ["trip:2", "6"], ["trip:3", "7"]]) { go(loi, O(row), chu); loi.on.enter(); }
  loi.on.click(O("trip:1"));
  loi.on.answer(true);
  assert.deepEqual(guiHet(loi).map((m) => m.value), ["6", "7", "45"]);
});

test("màn không còn chỗ giữ ở một ô: chữ sai và số chờ hỏi của ô đó bị bỏ, không gửi gì, lệnh đã vào hàng thì còn", () => {
  const loi = moi({ hoi: (y) => (y.value === "45" ? "PRICE_ODD" : null) });
  go(loi, O("trip:1"), "45");
  loi.on.enter();
  go(loi, O("trip:2"), "3");
  loi.on.enter();
  loi.on.forget(O("trip:1"));
  loi.on.forget(O("trip:2"));
  assert.deepEqual([loi.s.outbox.map((c) => c.value), loi.shown(O("trip:1")), cau(loi)], [["3"], "1000", []]);
});

test("cùng người thêm hai khoản một loại: trả lời kèm tổng mới thì tổng đã thấy của khoản sau dời theo, không kèm thì để máy chủ xét", () => {
  for (const [cells, can] of [[[["trip:1|fee:4", "270"]], "270"], [undefined, "200"]]) {
    const loi = moi({ cells: [["trip:1|fee:4", "200"]] });
    loi.on.add("trip:1", 4, "70");
    loi.on.add("trip:1", 4, "30");
    loi.on.reply(loi.pump().id, { ok: true, version: 7, cells });
    assert.equal(loi.pump().saw.vnd, can);
  }
});

test("đổi ngày sang tháng đang khóa: chỉ lệnh đó bị từ chối, tháng cũ không dừng", () => {
  const loi = moi({ cells: [["trip:1|date", "2027-01-05"]] });
  loi.on.click(O("trip:1", "date"));
  loi.on.input("2026-12-31");
  loi.on.enter();
  go(loi, O("trip:2"), "3");
  loi.on.enter();
  const doi = loi.pump();
  loi.on.reply(doi.id, { ok: false, code: "MONTH_LOCKED" });
  assert.deepEqual([ketQua(loi, doi.id), [...loi.s.chan]], [{ result: "refused", code: "MONTH_LOCKED" }, []]);
  assert.equal(loi.pump().value, "3");
});

test("đổi tháng đang xem khi còn lệnh chờ: không phải chuyến bị xóa, lệnh vẫn đi, số đang gõ tính như đã Enter", () => {
  const sau = ["trip:8", "trip:9"], caSo = new Map([...thangCua(BA), ...sau.map((r) => [r, "2027-02"])]);
  const loi = moi({ thang: caSo, hoi: HOI });
  go(loi, O("trip:1"), "45");
  loi.on.enter();                     // chờ hỏi
  go(loi, O("trip:2"), "3");
  loi.on.enter();
  go(loi, O("trip:3"), "4");          // đang gõ dở thì đổi sang tháng 2
  loi.on.snapshot(6, new Map([["trip:1|price", "1000"]]), sau, caSo);
  assert.deepEqual([loi.s.active, loi.s.draft, loi.s.notices], [null, null, []]);
  assert.deepEqual(guiHet(loi).map((m) => [m.cell.row.id, m.value]), [[2, "3"], [3, "4"]]);
  assert.equal(loi.s.outbox.length, 1, "số chờ hỏi còn nguyên");
  loi.on.digit("6");
  loi.on.enter();
  assert.equal(loi.pump(), null, "chưa chọn ô ở tháng mới thì số nằm ở khay");
});

test("số lấy từ khay chưa Enter mà đổi tháng đang xem: số về khay, không gửi", () => {
  const sau = ["trip:8"], caSo = new Map([...thangCua(BA), ["trip:8", "2027-02"]]);
  const loi = moi({ thang: caSo });
  loi.on.digit("5");
  loi.on.enter();
  loi.on.click(O("trip:1"));
  loi.on.pick("5");
  loi.on.snapshot(6, new Map(), sau, caSo);
  assert.deepEqual([loi.pump(), loi.s.draft, cau(loi)], [null, null, [["chua-vao-o", "5"]]]);
});

test("mất quyền sau khi mất trả lời: lệnh vẫn là chưa rõ, chỉ người dùng hỏi lại bằng đúng id", () => {
  const loi = moi();
  go(loi, O("trip:1"), "2");
  loi.on.enter();
  const m = loi.pump();
  loi.on.reply(m.id, { lost: true });
  loi.on.retry();
  loi.on.reply(m.id, { ok: false, code: "FORBIDDEN" });
  assert.deepEqual([loi.s.outbox.map((c) => c.state), [...loi.s.chan.keys()], loi.pump(), ketQua(loi, m.id)], [["unsure"], ["tat"], null, undefined]);
  assert.equal(loi.on.retry().id, m.id);
});

test("ô Nội địa trống là 'null' như đơn giá, không phải 'missing' như phụ phí", () => {
  const loi = moi();
  go(loi, O("trip:1", "fee:domestic"), "7");
  loi.on.enter();
  assert.deepEqual(loi.pump().saw, { state: "null", month: T });
});

test("ghi chú của khoản đi cùng lệnh thêm và lệnh sửa khoản, còn nguyên khi gửi lại, bị từ chối rồi ghi số của tôi", () => {
  const may = new Map([["trip:1|line:9", "200"], ["trip:1|fee:4", "200"]]), loi = moi({ cells: [...may] });
  loi.on.add("trip:1", 4, "70", { note: "bốc thêm", saw: { state: "value", vnd: "150" } });
  const them = loi.pump();
  assert.deepEqual([them.note, them.saw], ["bốc thêm", { state: "value", vnd: "150", month: T }], "số đã thấy do khung chụp thắng số lõi đang có");
  loi.on.reply(them.id, { lost: true });
  assert.deepEqual(loi.on.retry(), them);
  loi.on.reply(them.id, { ok: false, code: "CELL_CHANGED" });
  assert.equal(loi.s.notices[0].note, "bốc thêm");
  loi.on.snapshot(6, new Map(may), BA);
  loi.on.mine(them.id);
  const lai = loi.pump();
  assert.deepEqual([lai.op, lai.value, lai.note], ["add", "70", "bốc thêm"]);
  loi.on.reply(lai.id, { ok: true, version: 7 });
  loi.on.click(O("trip:1", "line:9"));
  loi.on.input("300", { note: "sửa ghi chú" });
  loi.on.enter();
  const sua = loi.pump();
  assert.deepEqual([sua.op, sua.value, sua.note], ["set", "300", "sửa ghi chú"]);
});

test("chỉ đổi ghi chú của khoản cũng là một lệnh; ô không phải khoản thì lệnh không mang ghi chú", () => {
  const loi = moi({ cells: [["trip:1|line:9", "200"]] });
  loi.on.click(O("trip:1", "line:9"));
  loi.on.input("200", { note: "ghi chú mới" });
  loi.on.enter();
  assert.deepEqual([loi.pump().note], ["ghi chú mới"]);
  const gia = moi();
  gia.on.click(O("trip:2"));
  gia.on.input("5", { note: "không dùng" });
  gia.on.enter();
  assert.equal("note" in gia.pump(), false);
});

test("ghi chú theo số vào khay khi chuyến mất, rồi theo số vào khoản được chọn", () => {
  const loi = moi({ cells: [["trip:2|line:9", "200"], ["trip:1|line:8", "100"]] });
  loi.on.add("trip:2", 4, "70", { note: "bốc thêm" });
  loi.on.snapshot(6, new Map([["trip:1|line:8", "100"]]), ["trip:1", "trip:3"]);
  assert.equal(loi.s.notices[0].note, "bốc thêm");
  loi.on.click(O("trip:1", "line:8"));
  loi.on.pick("70");
  loi.on.enter();
  assert.deepEqual([loi.pump().note], ["bốc thêm"]);
});

const doiNgayXong = ({ hoi, sau = "2026-12-31", thang = "2026-12" } = {}) => {
  const loi = moi({ cells: [["trip:1|date", "2027-01-05"]], hoi });
  loi.on.click(O("trip:1", "date"));
  loi.on.input(sau);
  loi.on.enter();
  loi.on.answer(true);
  const doi = loi.pump();
  loi.on.reply(doi.id, { ok: true, version: 6 });
  loi.on.snapshot(6, new Map([["trip:1|date", sau]]), ["trip:1", "trip:2", "trip:3"], new Map([...thangCua(BA), ["trip:1", thang]]));
  return loi;
};

// Ngày in ở dòng mờ được bấm là ngày gửi đi (dòng mờ có thể nói về một lần đổi trước lần cuối).
const NGAY_NGAY = O("trip:1", "date");
const veNgay = (loi, iso) => loi.on.snapshot(loi.s.so.version + 1, new Map([["trip:1|date", iso]]), ["trip:1", "trip:2", "trip:3"], new Map([...thangCua(BA), ["trip:1", iso.slice(0, 7)]]));
const nhan = (loi) => { const m = loi.pump(); loi.on.reply(m.id, { ok: true, version: loi.s.so.version + 1 }); veNgay(loi, m.value); return [m.value, m.saw.text, m.saw.month]; };
const doiNua = (loi, iso) => { loi.on.click(NGAY_NGAY); loi.on.input(iso); loi.on.enter(); loi.on.answer(true); return nhan(loi); };

test("hoàn tác đổi ngày: lệnh move về đúng ngày in ở dòng được bấm, số đã thấy là ngày và tháng lệnh đổi cuối để lại, không hỏi lại", () => {
  const loi = doiNgayXong();
  // Đồng nghiệp đổi tiếp ngày đó: hoàn tác vẫn nói đúng số lệnh gốc để lại, để máy chủ chặn.
  veNgay(loi, "2026-12-20");
  assert.equal(loi.on.undo(NGAY_NGAY, "2027-01-05"), true);
  const m = loi.pump();
  assert.deepEqual([m.op, m.source, m.value, m.saw], ["move", "undo", "2027-01-05", { state: "value", text: "2026-12-31", month: "2026-12" }]);
  assert.equal(loi.on.undo(NGAY_NGAY, "2027-01-05"), false, "đang hoàn tác thì không xếp thêm");
  loi.on.reply(m.id, { ok: true, version: 8 });
  assert.equal(loi.on.undo(NGAY_NGAY, "2027-01-05"), false, "đã ở đúng ngày đó");
});

test("hoàn tác: không đưa ngày, hay ngày đang là ngày đó, thì không gửi gì", () => {
  const loi = doiNgayXong();
  assert.deepEqual([loi.on.undo(NGAY_NGAY), loi.on.undo(NGAY_NGAY, ""), loi.on.undo(NGAY_NGAY, "2026-12-31"), loi.pump()], [false, false, false, null]);
});

test("đổi ngày hai lần trong cùng tháng mới rồi hoàn tác ở dòng mờ: về ngày dòng đó in, không phải ngày giữa chừng", () => {
  const loi = doiNgayXong({ sau: "2026-12-20" });
  doiNua(loi, "2026-12-22");
  assert.equal(loi.on.undo(NGAY_NGAY, "2027-01-05"), true);
  assert.deepEqual(nhan(loi), ["2027-01-05", "2026-12-22", "2026-12"]);
});

test("đổi ngày qua hai tháng, mỗi dòng mờ một nút: bấm theo thứ tự nào thì nút kia vẫn đưa đúng ngày nó in", () => {
  for (const [a, b] of [["2027-01-05", "2026-12-31"], ["2026-12-31", "2027-01-05"]]) {
    const loi = doiNgayXong();
    doiNua(loi, "2026-11-15");
    assert.equal(loi.on.undo(NGAY_NGAY, a), true, a);
    assert.deepEqual(nhan(loi), [a, "2026-11-15", "2026-11"], a);
    assert.equal(loi.on.undo(NGAY_NGAY, b), true, b);
    assert.deepEqual(nhan(loi), [b, a, a.slice(0, 7)], b);
  }
});

test("hoàn tác mà đồng nghiệp đã đổi ngày ở giữa: bị từ chối, bấm lại vẫn nói số trang này đã lưu", () => {
  const loi = doiNgayXong();
  veNgay(loi, "2026-12-20");
  loi.on.undo(NGAY_NGAY, "2027-01-05");
  loi.on.reply(loi.pump().id, { ok: false, code: "CELL_CHANGED" });
  assert.equal(loi.on.undo(NGAY_NGAY, "2027-01-05"), true);
  assert.deepEqual(loi.pump().saw, { state: "value", text: "2026-12-31", month: "2026-12" });
});

test("hoàn tác bị mất trả lời: chưa biết thì không xếp thêm; gửi lại được nhận thì nút của dòng kia tính từ ngày vừa về", () => {
  const loi = doiNgayXong();
  doiNua(loi, "2026-11-15");
  loi.on.undo(NGAY_NGAY, "2026-12-31");
  loi.on.reply(loi.pump().id, { lost: true });
  assert.equal(loi.on.undo(NGAY_NGAY, "2027-01-05"), false);
  const m = loi.on.retry();
  loi.on.reply(m.id, { ok: true, version: loi.s.so.version + 1 });
  veNgay(loi, "2026-12-31");
  assert.equal(loi.on.undo(NGAY_NGAY, "2027-01-05"), true);
  assert.deepEqual(nhan(loi), ["2027-01-05", "2026-12-31", "2026-12"]);
});

test("hoàn tác: chưa đổi gì, hay lệnh đổi chưa xong, thì không có gì để làm; bị từ chối thì còn bấm lại được", () => {
  const loi = moi({ cells: [["trip:1|date", "2027-01-05"]] });
  assert.equal(loi.on.undo(O("trip:1", "date"), "2027-01-01"), false);
  loi.on.click(O("trip:1", "date"));
  loi.on.input("2027-01-09");
  loi.on.enter();
  assert.equal(loi.on.undo(O("trip:1", "date"), "2027-01-05"), false, "lệnh đổi còn trong hàng đợi");
  const xong = doiNgayXong();
  xong.on.undo(O("trip:1", "date"), "2027-01-05");
  xong.on.reply(xong.pump().id, { ok: false, code: "MONTH_LOCKED" });
  assert.equal(xong.on.undo(O("trip:1", "date"), "2027-01-05"), true);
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
