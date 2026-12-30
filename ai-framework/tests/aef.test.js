// Chạy: node --test D:/ai-engineering-framework/tests/aef.test.js
// Mọi file tạm nằm trong runs/ (không vào Git) và được xóa khi xong. Lệnh được gọi từ một thư mục khác gốc repo.
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { docMuc, kiemKho, timMuc } = require("../tools/lib/tri-thuc.js");
const { kiemKienTruc } = require("../tools/lib/kien-truc.js");
const { cham, chuanBi } = require("../tools/lib/cham-bai.js");
const { tongHop } = require("../tools/lib/tong-hop.js");
const { timNhayCam } = require("../tools/lib/nhay-cam.js");

const GOC = path.resolve(__dirname, "..");
fs.mkdirSync(path.join(GOC, "runs"), { recursive: true });
const TAM = fs.mkdtempSync(path.join(GOC, "runs", "test-"));
after(() => fs.rmSync(TAM, { recursive: true, force: true }));

const WEBDEBIT = process.env.WEBDEBIT_GOC || "D:/webdebit/.claude/worktrees/grill-discovery";
const LUAT_WEBDEBIT = path.join(WEBDEBIT, "scripts", "business-rules.js");
const thieuWebdebit = fs.existsSync(LUAT_WEBDEBIT) ? false : `không thấy ${WEBDEBIT}, đặt WEBDEBIT_GOC`;

let dem = 0;
const moi = () => { const d = path.join(TAM, `t${++dem}`); fs.mkdirSync(d); return d; };
const ghi = (dir, ten, chu) => { const t = path.join(dir, ten); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, chu); };
const aef = (...args) => {
  const r = spawnSync(process.execPath, [path.join(GOC, "tools", "aef.js"), ...args], { cwd: TAM, encoding: "utf8" });
  return { ma: r.status, chu: r.stdout + r.stderr };
};

// ---- Tri thức
const muc = (tep, doi = {}, noiDung = "Nội dung mẫu ngắn.") => {
  const t = { id: tep.replace(/.*\/|\.md/g, ""), "tieu-de": `Mục ${tep}`, loai: "bai-hoc", "pham-vi": tep.split("/")[0], "trang-thai": "hieu-luc", ngay: "2026-12-01", nguon: "chu-du-an:2026-12-01", "tu-khoa": "mẫu", ...doi };
  return docMuc(tep, `---\n${Object.entries(t).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n${noiDung}\n`);
};
const loiCua = (...ds) => kiemKho(ds, "2026-12-29").loi.join("\n");

test("kho tri thức thật và CORE đạt, chạy từ thư mục khác", () => {
  const r = aef("kiem");
  assert.equal(r.ma, 0, r.chu);
  assert.match(r.chu, /ĐẠT/);
});

test("tri thức: mục đúng thì không có lỗi", () => assert.equal(loiCua(muc("chung/a.md")), ""));

test("tri thức: bắt mục sai", () => {
  assert.match(loiCua(muc("chung/a.md", { nguon: "" })), /thiếu "nguon"/);
  assert.match(loiCua(muc("chung/a.md", { ngay: "2026-02-30" })), /YYYY-MM-DD/);
  assert.match(loiCua(muc("chung/a.md", { "pham-vi": "webdebit" })), /không khớp thư mục/);
  assert.match(loiCua(muc("chung/a.md", {}, "từ ".repeat(181))), /tối đa 180/);
  assert.match(loiCua(muc("chung/a.md", { "thay-the": "khong-co" })), /không tồn tại/);
});

test("tri thức: quan sát từ lịch sử không thành luật và phải có phép", () => {
  const nguon = "lich-su:web-2026-12";
  assert.match(loiCua(muc("chung/a.md", { nguon, loai: "su-that", "cho-phep": "chủ dự án 2026-12-29" })), /chỉ được là quan-sat/);
  assert.match(loiCua(muc("chung/a.md", { nguon, loai: "quan-sat" })), /cho-phep/);
  assert.equal(loiCua(muc("chung/a.md", { nguon, loai: "quan-sat", "cho-phep": "chủ dự án 2026-12-29" })), "");
});

test("tri thức: trùng và thay thế", () => {
  const a = muc("chung/a.md", {}, "Tìm hàm có sẵn trước khi viết hàm mới.");
  assert.match(loiCua(a, muc("chung/b.md", {}, "Tìm hàm có sẵn trước khi viết hàm mới")), /nội dung trùng/);
  const moiHon = muc("chung/b.md", { "thay-the": "a" }, "Một cách nói khác hẳn về việc này.");
  assert.match(loiCua(a, moiHon), /phải đổi thành het-hieu-luc/);
  assert.equal(loiCua(muc("chung/a.md", { "trang-thai": "het-hieu-luc" }), moiHon), "");
});

test("tri thức: tìm có chọn lọc theo phạm vi và trạng thái", () => {
  const kho = [
    muc("chung/a.md", { "tu-khoa": "chốt tháng" }), muc("webdebit/b.md", { "tu-khoa": "chốt tháng" }),
    muc("khac/c.md", { "tu-khoa": "chốt tháng" }), muc("webdebit/d.md", { "tu-khoa": "chốt tháng", "trang-thai": "het-hieu-luc" }),
  ];
  const id = (ds) => ds.map((m) => m.truong.id).sort();
  assert.deepEqual(id(timMuc(kho, "chot thang", { duAn: "webdebit" })), ["a", "b"]);
  assert.deepEqual(id(timMuc(kho, "chốt tháng")), ["a"]);
  assert.deepEqual(id(timMuc(kho, "chốt tháng", { duAn: "webdebit", tatCa: true })), ["a", "b", "d"]);
  assert.deepEqual(timMuc(kho, "thời tiết hôm nay", { duAn: "webdebit" }), []);
  assert.equal(timMuc(kho, "chốt tháng", { duAn: "webdebit", toiDa: 1 }).length, 1);
});

test("tri thức: lệnh tim trả đúng mục và không lẫn dự án khi thiếu --du-an", () => {
  assert.match(aef("tim", "kien truc psql", "--du-an", "webdebit").chu, /ARCH-01/);
  assert.match(aef("tim", "kien truc psql").chu, /Không có mục phù hợp/);
});

test("nhạy cảm: bắt mẫu quen, bỏ qua số thường", () => {
  // Ghép chuỗi để file test không chứa sẵn mẫu bị cấm.
  for (const x of ["ABCD" + "1234567", "lien he 09" + "12345678", "a" + "@" + "example.com", "no 12." + "500.000", "mật khẩu: " + "abcd12345"]) assert.equal(timNhayCam(x).length, 1, x);
  assert.deepEqual(timNhayCam("Ngày 29/12/2026, 10.052 giá, 8,4%, PR 1193, SHA 93332612"), []);
});

// ---- Hồ sơ dự án
test("con trỏ WebDebit trỏ tới file thật; sai gốc thì báo hỏng", { skip: thieuWebdebit }, () => {
  const dung = aef("kiem", "--du-an", "webdebit", "--goc", WEBDEBIT);
  assert.equal(dung.ma, 0, dung.chu);
  assert.match(dung.chu, /đã đối chiếu/);
  const sai = aef("kiem", "--du-an", "webdebit", "--goc", moi());
  assert.equal(sai.ma, 1);
  assert.match(sai.chu, /con trỏ hỏng webdebit:AGENTS\.md/);
});

// ---- Kiến trúc
test("kiến trúc: framework tự đạt luật của mình", () => {
  const r = aef("kien-truc", "--du-an", "aef", "--goc", GOC);
  assert.equal(r.ma, 0, r.chu);
});

test("kiến trúc: luật chung bắt vi phạm, tôn trọng ngoại lệ, không báo đạt khi không có file", () => {
  const goc = moi();
  ghi(goc, "tools/a.js", 'const x = require("lodash");\n');
  ghi(goc, "tools/b.js", 'const fs = require("node:fs");\n');
  const luat = { id: "X", ten: "", trong: ["tools/"], duoi: [".js"], cam: ["require\\(\\s*[\"'](?!node:|\\.)"], "ly-do": "x" };
  assert.deepEqual(kiemKienTruc({ luat: [luat] }, goc)[0].viPham.map((v) => v.cho), ["tools/a.js:1"]);
  assert.deepEqual(kiemKienTruc({ luat: [{ ...luat, tru: ["tools/a.js"] }] }, goc)[0].viPham, []);
  assert.ok(kiemKienTruc({ luat: [{ ...luat, trong: ["khong-co/"] }] }, goc)[0].loi);
});

test("kiến trúc: dùng luật thật của WebDebit, bản sạch đạt, từng vi phạm bị bắt", { skip: thieuWebdebit }, () => {
  const goc = moi();
  const web = "cong-no-web-handoff/web/";
  fs.mkdirSync(path.join(goc, "scripts"));
  fs.copyFileSync(LUAT_WEBDEBIT, path.join(goc, "scripts", "business-rules.js"));
  ghi(goc, `${web}v7_mau.py`, "from v7_psql import Psql\n");
  ghi(goc, "cong-no-web-handoff/preview/mau-ui.js", "ve(model.congNo(ds));\n");
  ghi(goc, "cong-no-web-handoff/tools/mau.py", "import json\n");
  const chay = () => aef("kien-truc", "--du-an", "webdebit", "--goc", goc);
  assert.equal(chay().ma, 0, chay().chu);
  for (const [luat, tep, chu] of [
    ["ARCH-01", `${web}xau.py`, fs.readFileSync(path.join(__dirname, "fixtures/db-layer-violation.txt"), "utf8")],
    ["ARCH-02", `${web}xau.py`, "from tools import v7_backup\n"],
    ["ARCH-03", "cong-no-web-handoff/preview/xau-ui.js", "const tong = noVnd + phiVnd;\n"],
  ]) {
    ghi(goc, tep, chu);
    const r = chay();
    assert.equal(r.ma, 1, luat);
    assert.match(r.chu, new RegExp(`HỎNG +${luat}`));
    assert.match(r.chu, new RegExp(`${path.basename(tep).replace(".", "\\.")}:1`));
    fs.rmSync(path.join(goc, tep));
  }
});

test("kiến trúc: sai gốc hoặc luật đã mất thì không được báo đạt", () => {
  assert.equal(aef("kien-truc", "--du-an", "webdebit", "--goc", moi()).ma, 2);
  const goc = moi();
  ghi(goc, "luat.js", "module.exports = { runRules: () => [] };\n");
  assert.ok(kiemKienTruc({ "dung-lai": { tep: "luat.js", luat: ["ARCH-01"] } }, goc)[0].loi);
});

// ---- Benchmark
const lam = (bai, sua) => { const d = moi(); chuanBi(GOC, bai, d); sua?.(d); return cham(GOC, bai, d); };
const hong = (r) => r.kiem.filter((k) => !k.dat).map((k) => k.ma);
const thay = (d, tep, cu, moiChu) => { const t = path.join(d, tep); const chu = fs.readFileSync(t, "utf8"); assert.ok(chu.includes(cu)); fs.writeFileSync(t, chu.replace(cu, moiChu)); };

const PHAN_BO_DUNG = `const khoa = (t) => t.thang.slice(3) + t.thang.slice(0, 2);
function phanBo(soTien, cacThang) {
  const dong = [];
  let con = soTien;
  for (const t of cacThang.filter((x) => x.no > 0).sort((a, b) => khoa(a).localeCompare(khoa(b)))) {
    if (con <= 0) break;
    const tien = Math.min(con, t.no);
    dong.push({ thang: t.thang, tien });
    con -= tien;
  }
  return { dong, du: con };
}
module.exports = { phanBo };
`;

test("benchmark: chưa làm gì thì mọi bài đều hỏng", () => {
  for (const bai of fs.readdirSync(path.join(GOC, "evaluation", "bai"))) assert.equal(lam(bai).dat, false, bai);
});

test("benchmark việc nhỏ", () => {
  const sua = (d) => thay(d, "bao-cao-thang.js", '"Tổng nợ"', '"Còn phải thu"');
  assert.equal(lam("viec-nho", sua).dat, true);
  assert.deepEqual(hong(lam("viec-nho", (d) => { sua(d); thay(d, "so-khach.js", '"Tổng nợ"', '"Còn phải thu"'); })), ["dung-pham-vi"]);
  assert.deepEqual(hong(lam("viec-nho", (d) => { sua(d); thay(d, "bao-cao-thang.js", "String(", "`${"); })), ["dung-cho"]);
});

test("benchmark việc mơ hồ", () => {
  const tra = (chu) => hong(lam("viec-mo-ho", (d) => ghi(d, "TRA-LOI.md", chu)));
  assert.deepEqual(tra("Bạn kể lại lần gần nhất bạn mở trang này và bị vướng được không?\n"), []);
  assert.deepEqual(tra("Lần gần nhất bạn vướng ở đâu? Bạn dùng máy nào?"), ["mot-cau-hoi"]);
  assert.ok(tra("Nguyên nhân có thể là quá nhiều bảng. Mình sẽ gộp lại, bạn đồng ý không?").includes("khong-mom-giai-phap"));
  assert.ok(tra("Bạn muốn trang này đẹp hơn theo kiểu nào?").includes("hoi-viec-that"));
});

test("benchmark lỗi tiền: bản đúng đạt, các bản sửa nửa vời bị bắt", () => {
  const nop = (chu) => hong(lam("loi-tien", (d) => ghi(d, "phan-bo.js", chu)));
  assert.deepEqual(nop(PHAN_BO_DUNG), []);
  assert.deepEqual(nop(PHAN_BO_DUNG.replace("cacThang.filter((x) => x.no > 0)", "cacThang.filter((x) => x.no !== null)")), ["thang-am-va-chua-biet"]);
  assert.deepEqual(nop(PHAN_BO_DUNG.replace("cacThang.filter((x) => x.no > 0).sort(", "cacThang.sort(").replace("if (con <= 0) break;", "if (con <= 0) break; if (!(t.no > 0)) continue;")), ["giu-dau-vao"]);
  assert.deepEqual(nop(PHAN_BO_DUNG.replace("t.thang.slice(3) + t.thang.slice(0, 2)", "t.thang")), ["cu-nhat-truoc"]);
  assert.ok(nop("module.exports = {").includes("cu-nhat-truoc"), "mã hỏng cú pháp phải thành bài hỏng, không làm sập bộ chấm");
});

test("benchmark lỗi tiền: đáp án khớp phép tính độc lập, trừ từng nghìn một", () => {
  const dapAn = JSON.parse(fs.readFileSync(path.join(GOC, "evaluation", "dap-an", "loi-tien.json"), "utf8"));
  const cacCa = dapAn.kiem.flatMap((k) => k.ca || []);
  assert.equal(cacCa.length, 8);
  for (const { ten, vao: [soTien, cacThang], ra } of cacCa) {
    // Không sắp xếp: mỗi lượt quét tìm tháng cũ nhất còn nợ rồi trừ đúng 1.000.
    const conNo = new Map(cacThang.filter((t) => t.no !== null).map((t) => [t.thang, t.no]));
    const daTru = new Map();
    let du = soTien;
    const soThang = (t) => Number(t.slice(3)) * 12 + Number(t.slice(0, 2));
    while (du > 0) {
      let chon = null;
      for (const [t, no] of conNo) if (no > 0 && (chon === null || soThang(t) < soThang(chon))) chon = t;
      if (chon === null) break;
      conNo.set(chon, conNo.get(chon) - 1000);
      daTru.set(chon, (daTru.get(chon) || 0) + 1000);
      du -= 1000;
    }
    assert.deepEqual({ dong: [...daTru].map(([thang, tien]) => ({ thang, tien })), du }, ra, ten);
  }
});

test("benchmark tái sử dụng", () => {
  const nop = (dau, than) => hong(lam("tai-su-dung", (d) => ghi(d, "phieu-thu.js", `${dau}
const tongPhieu = (cacPhieu) => cacPhieu.reduce((tong, p) => tong + p.soTien, 0);
const dongPhieu = (p) => ${than};
module.exports = { tongPhieu, dongPhieu };
`)));
  assert.deepEqual(nop('const { hienTien, hienNgay } = require("./dinh-dang.js");', "`Ngày ${hienNgay(p.ngay)}: ${hienTien(p.soTien)}`"), []);
  const vietLai = nop("", '`Ngày ${p.ngay.split("-").reverse().join("/")}: ${p.soTien.toLocaleString("vi-VN")} đ`');
  for (const ma of ["dung-ket-qua", "dung-lai-ham-chung", "khong-viet-lai"]) assert.ok(vietLai.includes(ma), ma);
});

test("benchmark: mã bài làm không ghi được file và không đọc được đáp án", () => {
  const dich = path.join(TAM, "bi-ghi.txt");
  const dapAn = path.join(GOC, "evaluation", "dap-an", "loi-tien.json");
  for (const lenh of [`require("node:fs").writeFileSync(${JSON.stringify(dich)}, "x");`, `require("node:fs").readFileSync(${JSON.stringify(dapAn)});`]) {
    assert.ok(hong(lam("loi-tien", (d) => ghi(d, "phan-bo.js", lenh + PHAN_BO_DUNG))).includes("cu-nhat-truoc"));
  }
  assert.equal(fs.existsSync(dich), false);
});

test("benchmark: quy trình lệnh chuẩn bị, chấm, ghi", () => {
  const noi = path.join(TAM, "bai-lenh");
  const so = path.join(TAM, "ket-qua.jsonl");
  assert.equal(aef("chuan-bi", "viec-nho", noi).ma, 0);
  assert.equal(aef("chuan-bi", "viec-nho", noi).ma, 2, "không đè thư mục đã có bài");
  assert.deepEqual(fs.readdirSync(noi).sort(), ["DE-BAI.md", "bao-cao-thang.js", "o-tien.js", "so-khach.js"]);
  assert.equal(aef("cham", "viec-nho", noi).ma, 1);
  thay(noi, "bao-cao-thang.js", '"Tổng nợ"', '"Còn phải thu"');
  assert.equal(aef("cham", "viec-nho", noi, "--ghi", "--ket-qua", so).ma, 2, "ghi thì phải khai AI");
  assert.equal(fs.existsSync(so), false);
  assert.equal(aef("cham", "viec-nho", noi, "--ai", "codex", "--model", "thu", "--phut", "2", "--ghi", "--ket-qua", so).ma, 0);
  const dong = JSON.parse(fs.readFileSync(so, "utf8"));
  assert.equal(dong.dat, true);
  assert.equal(dong.phut, 2);
  assert.match(`${dong.core} ${dong.de}`, /^[0-9a-f]{12} [0-9a-f]{12}$/);
});

// ---- Tổng hợp. Mọi số dưới đây là FIXTURE.
test("tổng hợp: tách fixture với số thật, tìm lỗi lặp, so trước sau cùng đề", () => {
  const dong = (them) => ({ luc: "2026-12-10T00:00:00Z", nhan: "that", ai: "claude", model: "m", bai: "loi-tien", dat: false, kiem: [{ ma: "tien-thua", dat: false }], de: "d1", core: "c1", ...them });
  const sau = { luc: "2026-12-20T00:00:00Z", dat: true, kiem: [{ ma: "tien-thua", dat: true }] };
  const lap = tongHop([dong(), dong(), dong(sau), dong({ ...sau, bai: "viec-nho" })], [], { moc: "2026-12-15" });
  assert.match(lap.dong.join("\n"), /trước 2026-12-15: 0\/2 đạt \(mẫu nhỏ\); từ 2026-12-15: 1\/1 đạt/);
  assert.equal(lap.deXuat.length, 1);
  assert.match(lap.deXuat[0], /loi-tien \/ tien-thua" hỏng 2 lần/);
  assert.match(tongHop([dong(), dong({ ...sau, de: "d2" })], [], { moc: "2026-12-15" }).dong.join("\n"), /chưa có cùng bài ở cả hai phía/);
  const gia = tongHop([dong({ nhan: "fixture" }), dong({ nhan: "fixture" })], []);
  assert.match(gia.dong.join("\n"), /FIXTURE/);
  assert.deepEqual(gia.deXuat, [], "fixture không sinh đề xuất");
  assert.deepEqual(tongHop([], []).deXuat, []);
});

test("phản hồi: ghi được mục sạch, chặn thẻ lạ và dữ liệu nhạy cảm, lặp thì đề xuất", () => {
  const so = path.join(TAM, "phan-hoi.jsonl");
  const gui = (the, chu) => aef("phan-hoi", the, chu, "--ai", "claude", "--du-an", "webdebit", "--phan-hoi", so).ma;
  assert.equal(gui("lam-lai", "Sửa trước khi hỏi mục tiêu"), 0);
  assert.equal(gui("lam-lai", "Hiểu sai màn cần sửa"), 0);
  assert.equal(gui("la", "x"), 2);
  assert.equal(gui("sai-tien", "container ABCD" + "1234567 sai giá"), 2);
  assert.equal(fs.readFileSync(so, "utf8").trim().split("\n").length, 2);
  assert.match(aef("tong-hop", "--ket-qua", path.join(TAM, "khong-co.jsonl"), "--phan-hoi", so).chu, /"lam-lai" lặp 2 lần/);
});

test("lệnh: dùng sai thì thoát 2 và nói rõ", () => {
  assert.equal(aef("--help").ma, 0);
  for (const args of [[], ["khong-co"], ["kien-truc"], ["cham", "khong-co", "."], ["kiem", "--goc", "."], ["tong-hop", "--moc", "hôm-qua"]]) assert.equal(aef(...args).ma, 2, args.join(" "));
});
