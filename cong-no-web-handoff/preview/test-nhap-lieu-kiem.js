// Kiểm chính bộ kiểm nhập liệu (scripts/kiem-nhap-lieu/, specs/kiem-nhap-lieu.md), không cần trình duyệt:
// mô hình lõi giữ đủ bất biến và bắt được lỗi cài, tờ giấy phân biệt đúng/sai, phát lại xác định, rút gọn, và baseline không che lỗi mới.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BO = path.join(__dirname, "../../scripts/kiem-nhap-lieu");
const { toGiay, LUAT } = require(path.join(BO, "to-giay.js"));
const { sinh, rutGon, boThu, dauHieu, mauSo, NHOM } = require(path.join(BO, "chuoi.js"));
const { docCa, soVoiMong, vungCua, xepLoai, cungLoi } = require(path.join(BO, "ca.js"));
const { LOI_CAI } = require(path.join(BO, "mo-hinh.js"));
const { chayChuoi, ViPham } = require(path.join(BO, "thu-mo-hinh.js"));

test("mô hình lõi: 4.000 chuỗi ngẫu nhiên, không bất biến nào bị phạm", () => {
  let ghi = 0;
  for (let hat = 1; hat <= 4000; hat += 1) ghi += chayChuoi(hat);
  assert.ok(ghi > 20_000, `chỉ ghi ${ghi} lần: chuỗi không còn thử gì`);
});

test("mô hình lõi: mỗi lỗi cài sẵn đều bị bắt", () => {
  for (const sai of LOI_CAI) {
    let bat = null;
    for (let hat = 1; hat <= 300 && !bat; hat += 1) {
      try { chayChuoi(hat, sai); } catch (loi) { if (!(loi instanceof ViPham)) throw loi; bat = loi; }
    }
    assert.ok(bat, `lỗi cài "${sai}" lọt lưới`);
  }
});

test("tờ giấy và bộ sinh không nạp mã nào của web", () => {
  for (const file of ["to-giay.js", "chuoi.js", "mo-hinh.js"]) assert.doesNotMatch(fs.readFileSync(path.join(BO, file), "utf8"), /\brequire\s*\(|\bimport\b/, file);
  assert.doesNotMatch(fs.readFileSync(path.join(BO, "thu-mo-hinh.js"), "utf8"), /require\((?!"\.\/(mo-hinh|chuoi)\.js"\))/);
});

// Mỗi loại lỗi một tình huống nhỏ viết tay, kèm tình huống sát bên mà đúng: tờ giấy phải đỏ ở cái đầu, im ở cái sau.
const A = "11:gia", B = "12:gia";
function ket({ lam, so, man = so, cau = [], daNoi = cau, mo = [], ten, cho = {} }) {
  const g = toGiay();
  lam(g);
  g.xet({ so: (o) => so[o] ?? [], man: Object.entries(man).map(([o, hien]) => [o, { hien, cho: false, ...cho }]), cau: [cau].flat(), daNoi: [daNoi].flat(), dangMo: mo, ten });
  return [...new Set(g.loi.map((x) => x.loai))].sort();
}
const goVao = (o, so, vao = o, truoc = ["1000"]) => (g) => { g.dinhGo(o, so, ["1000"]); g.trangGhi(vao, truoc, [so]); };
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
  ["số trong sổ mất, không ai bảo xóa", ["XOA-LA"], { lam: (g) => g.trangGhi(A, ["1000"], []), so: { [A]: [] } }],
  ["người dùng bảo xóa thì được", [], { lam: (g) => { g.dinhXoa(A); g.trangGhi(A, ["1000"], []); }, so: { [A]: [] } }],
  ["số gõ trước nằm lại", ["SO-CU-DE-MOI"], { lam: (g) => { goVao(A, "41010000")(g); g.dinhGo(A, "41020000"); }, so: { [A]: ["41010000"] } }],
  ["đã lưu mà màn nói chưa", ["BAO-SAI"], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] }, cau: "Chưa lưu 41.010.000" }],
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
  ["đã bỏ bằng Esc mà vẫn vào sổ", ["GHI-SO-BO"], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.tuBo(A, "41010000"); g.trangGhi(A, ["1000"], ["41010000"]); }, so: { [A]: ["41010000"] } }],
  ["không vào sổ mà màn nói đã lưu", ["BAO-DA-LUU"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, cau: "Đã lưu Đơn giá (41.010.000 đ)" }],
  ["vào sổ và màn nói đã lưu", [], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] }, cau: "Đã lưu Đơn giá (41.010.000 đ)" }],
  ["dán dừng giữa chừng, màn đếm đúng", [], { lam: DAN([A, "41010000"]), so: { [A]: ["41010000"], [B]: ["1000"] }, cau: "Ghi được 1/2 giá rồi dừng: sổ vừa đổi." }],
  ["dán dừng giữa chừng, màn đếm thừa", ["BAO-DA-LUU", "MAT-IM"], { lam: DAN([A, "41010000"]), so: { [A]: ["41010000"], [B]: ["1000"] }, cau: "Ghi được 2/2 giá rồi dừng: sổ vừa đổi." }],
  ["dán dừng giữa chừng, màn đếm thiếu", ["BAO-SAI", "MAT-IM"], { lam: DAN([A, "41010000"]), so: { [A]: ["41010000"], [B]: ["1000"] }, cau: "Ghi được 0/2 giá rồi dừng: sổ vừa đổi." }],
  ["bảo xóa rồi Enter mà sổ còn, màn im", ["XOA-ROI"], { lam: (g) => g.dinhXoa(A, ["1000"]), so: { [A]: ["1000"] } }],
  ["bảo xóa mà sổ còn, màn có nêu đúng dòng", [], { lam: (g) => g.dinhXoa(A, ["1000"]), so: { [A]: ["1000"] }, cau: "Chưa lưu phụ phí chuyến XE-11: sổ vừa đổi.", ten: () => "XE-11" }],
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

test("baseline: mỗi ca khai đủ, lỗi đã sửa thì không còn vùng nào được bỏ qua", () => {
  const ds = docCa();
  assert.ok(ds.length >= 10);
  for (const ca of ds) {
    assert.ok(ca.ten && ca.chuoi?.buoc?.length, ca.file);
    for (const m of ca.mong) assert.ok(m.loai in LUAT, `${ca.file}: ${m.loai}`);
    if (!ca.mong.length) assert.deepEqual(ca.vung, [], `${ca.file}: hết lỗi thì vung phải rỗng, không thì lỗi quay lại sẽ bị bỏ qua`);
    for (const v of ca.vung) assert.ok(v.loai?.length && v.loai.every((x) => x in LUAT), `${ca.file}: vùng phải nêu đúng loại lỗi, không thì nó che mọi lỗi`);
    if (ca.mong.length) assert.ok(ca.mong.some((m) => ca.vung.some((v) => v.loai.includes(m.loai))), `${ca.file}: vùng không khớp lỗi nào đã khai`);
  }
});

test("lỗi chỉ thuộc thẻ cũ khi bỏ đúng thao tác của thẻ đó thì lỗi hết", async () => {
  const chuoi = { phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: [{ lam: "chen", truoc: 13 }, { lam: "esc" }] };
  const ds = [{ the: "cu", vung: [{ co: ["chen"], loai: ["SAI-O"], o: ["gia"] }] }], loi = { loai: "SAI-O", o: "13:gia" };
  const coChen = (c) => c.buoc.some((b) => b.lam === "chen"), canChen = async (c) => (coChen(c) ? [loi] : []);
  assert.equal((await vungCua(chuoi, loi, ds, canChen))?.ca.the, "cu");
  assert.equal(await vungCua(chuoi, loi, ds, async () => [loi]), undefined, "bỏ chen mà lỗi vẫn còn: lỗi khác");
  assert.equal(await vungCua(chuoi, { loai: "MAT-IM", o: "13:gia" }, ds, canChen), undefined, "khác loại");
  assert.equal(await vungCua(chuoi, { loai: "SAI-O", o: "13:phi" }, ds, canChen), undefined, "khác cột");
});

test("lỗi cũ đứng trước không che lỗi mới trong cùng chuỗi", async () => {
  const chuoi = { phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: [{ lam: "chen", truoc: 13 }, { lam: "esc" }] };
  const ds = [{ the: "cu", vung: [{ co: ["chen"], loai: ["SAI-O"], o: ["gia"] }] }];
  const cu = { loai: "SAI-O", o: "13:gia" }, keoTheo = { loai: "SO-LA", o: "14:phi" }, moi = { loai: "BAO-SAI", o: "15:gia" };
  const loiCua = async (c) => (c.buoc.some((b) => b.lam === "chen") ? [cu, keoTheo, moi] : [moi]);
  assert.deepEqual(await xepLoai(chuoi, await loiCua(chuoi), ds, loiCua), [{ loi: cu, the: "cu" }, { loi: keoTheo, the: "cu" }, { loi: moi, the: null }]);
});

test("bỏ một thứ: phím thành Enter, số phụ phí sau Tab bỏ theo, việc khác giữ nguyên", () => {
  const go = (so, o, phim) => ({ so, o, phim });
  const chuoi = { buoc: [{ lam: "luot", tu: "11:gia", viec: [go("1", "11:gia", "Tab"), { lam: "mang", viec: "mat-sau", thu: 0 }, go("2", "11:phi", "Enter"), go("3", "12:gia", "ArrowDown")] }, { lam: "tin" }] };
  assert.deepEqual(boThu(chuoi, "hang").buoc[0].viec, [go("1", "11:gia", "Enter"), { lam: "mang", viec: "mat-sau", thu: 0 }, go("3", "12:gia", "ArrowDown")]);
  assert.equal(boThu(chuoi, "mui-ten").buoc[0].viec.at(-1).phim, "Enter");
  assert.equal(boThu(chuoi, "mat-sau").buoc[0].viec[1].viec, "xong");
  assert.deepEqual(boThu(chuoi, "tin").buoc.length, 1);
  const doi = (dong, ngay) => ({ lam: "doi-ngay", dong, ngay, tra: "chuyen" }), hai = { mau: { cot: "rieng" }, buoc: [doi(16, "2026-08-21"), doi(15, "2026-08-22"), doi(16, "2026-08-23")] };
  assert.deepEqual(dauHieu(hai, { loai: "MAT-IM" }).co, ["doi-ngay", "doi-ngay-lai"]);
  assert.deepEqual(boThu(hai, "doi-ngay-lai").buoc, [doi(15, "2026-08-22"), doi(16, "2026-08-23")]);
});
