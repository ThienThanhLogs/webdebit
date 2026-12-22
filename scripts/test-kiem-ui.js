const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const K = require("./kiem-ui/ket-qua.js");
const { docThamSo, noiGhi, layBanTruoc, chayNhieu, chayViec, soBan } = require("./kiem-ui.js");
const soKhach = require("./kiem-ui/so-khach.js");
const { NGUONG, SAN_DA_CHOT, chamDong } = require("./kiem-ui/so-khach-bo-cuc.js");
const { chuoiLa, O_TIEN, O_CHU, TIEN } = require("./kiem-ui/so-khach-nhu-web.js");

// Cổng kiểm giao diện (scripts/kiem-ui.js), phần không cần trình duyệt: chấm mức, so hai bản, tham số, và bảng khai của màn Sổ khách.
// Hàm đo trong trang: preview/test-kiem-ui-do-browser.js. Chứng minh từng phép kiểm bắt được lỗi: npm run check:ui:so-khach -- --tu-kiem.
const BANG = { nang: { nhom: "A", ten: "Nặng" }, nhe: { nhom: "A", ten: "Nhẹ", muc: "WARNING" }, tay: { nhom: "B", ten: "Phải thử tay", khongDo: "máy không đo được" } };
const mucCua = (dong, boQua) => Object.fromEntries(K.tongHop(BANG, dong, boQua).map((h) => [h.ma, h.muc]));

test("phép kiểm không chạy thì không bao giờ là PASS: máy không đo được là NOT TESTED, còn lại là BLOCKER", () => {
  assert.deepEqual(mucCua([]), { nang: "BLOCKER", nhe: "BLOCKER", tay: "NOT TESTED" });
  assert.deepEqual(mucCua([{ ma: "nang", dat: true }], { nhe: "chạy với --nhanh" }), { nang: "PASS", nhe: "NOT TESTED", tay: "NOT TESTED" });
  const hang = K.tongHop(BANG, [{ ma: "nang", dat: true }, { ma: "nhe", dat: true }]);
  assert.match(K.cauKet(hang), /^Không còn BLOCKER · 0 WARNING · 2 PASS · 1 NOT TESTED \(không tính là đạt\)$/);
  assert.throws(() => K.tongHop(BANG, [{ ma: "la", dat: true }]), /chưa khai/);
});

test("một chỗ hỏng là cả phép kiểm hỏng; WARNING không làm đỏ mã thoát, BLOCKER thì có", () => {
  const nhe = K.tongHop(BANG, [{ ma: "nang", dat: true }, { ma: "nhe", dat: true }, { ma: "nhe", dat: false, o: "390×844", ct: "x" }]);
  assert.equal(nhe.find((h) => h.ma === "nhe").muc, "WARNING");
  assert.equal(K.maThoat(nhe), 0);
  assert.equal(K.maThoat(K.tongHop(BANG, [{ ma: "nang", dat: false }, { ma: "nhe", dat: true }])), 1);
  // Một lần ghi được phép nặng hơn mức khai: chữ khó đọc hẳn (dưới 3:1) là BLOCKER dù "tương phản" thường chỉ là WARNING.
  assert.equal(K.maThoat(K.tongHop(BANG, [{ ma: "nang", dat: true }, { ma: "nhe", dat: false, muc: "BLOCKER" }])), 1);
});

test("tự kiểm: chỉ tính bắt được khi phép kiểm chạy thật, đo được và nói đúng lỗi đã cấy", () => {
  const phai = { trung: /không hỏi gì/ }, tot = [{ ma: "trung", dat: true }, { ma: "chay-het", dat: true }];
  const cham = (sach, loi) => { const k = K.ketCay(phai, sach, loi); return [k.dat, k.ly.join("; ")]; };
  assert.deepEqual(cham(tot, [{ ma: "trung", dat: false, ct: "trùng mà không hỏi gì" }]), [true, "trung: trùng mà không hỏi gì"]);
  assert.deepEqual(cham(tot, [{ ma: "trung", dat: false, ct: "nợ sai số" }]), [false, 'trung đỏ vì chuyện khác: "nợ sai số"']);
  // Hết giờ chờ hay gãy giữa chừng: dù câu lỗi có trùng chữ với câu mong đợi cũng không tính.
  assert.deepEqual(cham(tot, [{ ma: "trung", dat: false, gay: true, ct: "không đi hết luồng: không hỏi gì" }]), [false, 'trung gãy giữa chừng, không đo được: "không đi hết luồng: không hỏi gì"']);
  assert.deepEqual(cham(tot, [{ ma: "trung", dat: true }]), [false, "trung vẫn xanh"]);
  assert.deepEqual(cham(tot, [{ ma: "chay-het", dat: false, ct: "hết giờ" }]), [false, "trung không chạy"]);
  // Bản sạch phải chạy hết và đạt: đỏ sẵn, không chạy hay gãy ở bản sạch thì lỗi cấy không chứng minh được gì.
  const do1 = [{ ma: "trung", dat: false, ct: "trùng mà không hỏi gì" }];
  assert.match(cham(do1, do1)[1], /^trung đã đỏ sẵn trên bản sạch/);
  assert.match(cham([], do1)[1], /^trung không chạy trên bản sạch/);
  assert.match(cham([{ ma: "trung", dat: true }, { ma: "chay-het", dat: false, ct: "hết giờ" }], do1)[1], /^bản sạch không chạy hết: hết giờ/);
  // Đối chứng: gãy giữa chừng hay vẫn xanh đều phải ra đúng câu đã khai; bị tính là "bắt được" thì cách chấm hỏng.
  const dc = (loi, ra) => K.dungDoiChung({ phai, ra }, K.ketCay(phai, tot, loi));
  assert.deepEqual([dc([{ ma: "trung", dat: true }], "vẫn xanh"), dc([{ ma: "trung", dat: false, gay: true, ct: "hết giờ" }], "gãy giữa chừng"), dc([{ ma: "trung", dat: false, gay: true, ct: "hết giờ" }], "vẫn xanh"), dc(do1, "vẫn xanh"), dc([], "vẫn xanh")], [true, true, false, false, false]);
  // Một lỗi cấy nhắm hai phép kiểm thì cả hai phải bắt.
  assert.equal(K.ketCay({ trung: /không hỏi gì/, tien: /sai số/ }, [...tot, { ma: "tien", dat: true }], [...do1, { ma: "tien", dat: true }]).dat, false);
});

test("tự kiểm: lượt chạy có lỗi thực thi thì không làm bằng chứng được, trừ khi chính lỗi đó được khai là thứ cố ý cấy", async () => {
  const phai = { trung: /không hỏi gì/ }, ok = (ma) => ({ ma, dat: true }), hong = (ma, ct, them = {}) => ({ ma, dat: false, ct, ...them });
  const sach = [ok("trung"), ok("chay-het"), ok("loi-js")], bat = hong("trung", "trùng mà không hỏi gì"), lanh = [ok("chay-het"), ok("loi-js")];
  const cham = (s, l, p = phai) => { const k = K.ketCay(p, s, l); return [k.dat, k.loiChay.join("; "), k.ly.join("; ")]; };
  assert.deepEqual(cham(sach, [bat, ...lanh]), [true, "", "trung: trùng mà không hỏi gì"]);
  // Phép kiểm nói đúng câu, nhưng việc gãy giữa chừng và trang ném lỗi JavaScript (review độc lập lần 2, 22/12/2026): không tính, và nói ra cả hai.
  assert.deepEqual(cham(sach, [bat, hong("chay-het", "phiếu thu: hết giờ chờ"), hong("loi-js", "x is not defined")]), [false, "bản có lỗi không chạy hết: phiếu thu: hết giờ chờ; bản có lỗi báo lỗi JavaScript: x is not defined", "trung: trùng mà không hỏi gì"]);
  assert.deepEqual([cham(sach, [bat, hong("chay-het", "hết giờ"), ok("loi-js")])[0], cham(sach, [bat, ok("chay-het"), hong("loi-js", "x is not defined")])[0]], [false, false]);
  // Bản sạch đã ném lỗi JavaScript thì không còn là mốc để so.
  assert.deepEqual(cham([ok("trung"), ok("chay-het"), hong("loi-js", "x is not defined")], [bat, ...lanh]), [false, "", "bản sạch báo lỗi JavaScript: x is not defined"]);
  // Lỗi cấy cố ý làm trang ném lỗi thì khai `loi-js` trong `phai` kèm câu phải gặp: đúng câu mới tính, lỗi JavaScript khác thì không.
  const haiTrieuChung = { trung: /không hỏi gì/, "loi-js": /reading 'no'/ };
  assert.deepEqual(cham(sach, [bat, ok("chay-het"), hong("loi-js", "Cannot read properties of undefined (reading 'no')")], haiTrieuChung), [true, "", "trung: trùng mà không hỏi gì; loi-js: Cannot read properties of undefined (reading 'no')"]);
  assert.deepEqual(cham(sach, [bat, ok("chay-het"), hong("loi-js", "x is not defined")], haiTrieuChung), [false, "bản có lỗi báo lỗi JavaScript: x is not defined", 'loi-js đỏ vì chuyện khác: "x is not defined"']);
  // Trang ném đúng lỗi đã khai rồi ném thêm một lỗi khác: lỗi khác đó vẫn là lỗi thực thi, không được núp sau lỗi đã khai.
  assert.deepEqual(cham(sach, [bat, ok("chay-het"), hong("loi-js", "Cannot read properties of undefined (reading 'no')"), hong("loi-js", "x is not defined")], haiTrieuChung).slice(0, 2), [false, "bản có lỗi báo lỗi JavaScript: x is not defined"]);
  // Đã đo ra đúng lỗi rồi chính phép kiểm đó gãy ở bước sau: lượt chạy vẫn có một lần hết giờ chờ nên không tính. Luồng kiểm thấy lỗi thì phải dừng gọn.
  const gay = (ma) => hong(ma, "không đi hết luồng: hết giờ", { gay: true });
  assert.deepEqual(cham(sach, [bat, gay("trung"), ...lanh]), [false, "bản có lỗi có phép kiểm gãy (trung): không đi hết luồng: hết giờ", "trung: trùng mà không hỏi gì"]);
  // Phép kiểm khác gãy trong cùng lượt cũng vậy, ở bản có lỗi lẫn bản sạch. Phép kiểm bị nhắm gãy mà chưa đo được gì thì đã có câu riêng, không nêu hai lần.
  assert.deepEqual(cham(sach, [bat, gay("tien"), ...lanh]), [false, "bản có lỗi có phép kiểm gãy (tien): không đi hết luồng: hết giờ", "trung: trùng mà không hỏi gì"]);
  assert.deepEqual(cham([...sach, gay("tien")], [bat, ...lanh]), [false, "", "bản sạch có phép kiểm gãy (tien): không đi hết luồng: hết giờ"]);
  assert.deepEqual(cham(sach, [gay("trung"), ...lanh]), [false, "", 'trung gãy giữa chừng, không đo được: "không đi hết luồng: hết giờ"']);
  // Dòng thật do chayViec ghi khi việc gãy và trang ném lỗi cũng bị loại như vậy.
  const so = K.moSo(), man = { tenKho: (k) => k.join("×"), moTrang: async () => ({ loi: ["x is not defined", "x is not defined", "y is not defined"], close: async () => {} }) };
  await chayViec(null, man, "", { ten: "phiếu thu", chay: async (page, kho, ghi) => { ghi("trung", false, { ct: "trùng mà không hỏi gì" }); throw Error("hết giờ chờ"); } }, [1265, 560], so.ghi);
  assert.deepEqual(so.dong.filter((d) => d.ma === "loi-js").map((d) => d.ct), ["x is not defined", "y is not defined"]);
  const k = K.ketCay(phai, sach, so.dong);
  assert.deepEqual([k.dat, k.loiChay], [false, ["bản có lỗi không chạy hết: phiếu thu: hết giờ chờ", "bản có lỗi báo lỗi JavaScript: x is not defined"]]);
  // Đối chứng: lỗi thực thi của lượt chạy phải đúng như đã khai. Không khai mà có, hay khai mà không gặp, đều là đối chứng hỏng.
  const coLoiJs = [ok("trung"), ok("chay-het"), hong("loi-js", "không liên quan")], khai = { loiChay: "báo lỗi JavaScript: không liên quan" };
  const dc = (c, l) => K.dungDoiChung({ phai, ra: "vẫn xanh", ...c }, K.ketCay(phai, sach, l));
  assert.deepEqual([dc(khai, coLoiJs), dc({}, coLoiJs), dc(khai, [ok("trung"), ...lanh]), dc(khai, [ok("trung"), hong("chay-het", "hết giờ"), hong("loi-js", "không liên quan")])], [true, false, false, false]);
});

test("báo cáo nêu đủ chỗ hỏng, chỗ chưa kiểm và phép kiểm vừa xấu đi so với bản trước", () => {
  const hong = [1, 2, 3, 4, 5, 6].map((i) => ({ ct: "số bị cắt", o: `cỡ ${i}` }));
  assert.deepEqual(K.gopHong(hong), ["số bị cắt — cỡ 1; cỡ 2; cỡ 3; cỡ 4 và 2 chỗ nữa"]);
  const sau = K.tongHop(BANG, [{ ma: "nang", dat: false, ct: "số bị cắt", o: "1265×560" }, { ma: "nhe", dat: true }]);
  const truoc = K.tongHop(BANG, [{ ma: "nang", dat: true }, { ma: "nhe", dat: true }]);
  assert.deepEqual(K.bangTienTrien(truoc, sau).slice(2), [["A: Nặng", "PASS", "BLOCKER"]]);
  const kq = { ten: "Màn <thử>", file: "a.html", truoc: "HEAD", luc: "nay", giay: 1, hang: sau, bang: [], doi: ["Đầu sổ (1 chỗ): cao 40 → 60px"], anh: [] };
  const md = K.baoCaoMd(kq), html = K.baoCaoHtml(kq);
  // Mốc so sánh đi cùng con số: cùng một bản, khác mốc thì số WARNING khác nhau.
  for (const chu of [md, html, K.tomTat(kq)]) assert.ok(chu.includes("So với HEAD, chưa khai --sua"));
  assert.ok(K.tomTat({ ...kq, sua: "Đầu sổ" }).includes("So với HEAD, định sửa: Đầu sổ")); assert.ok(K.tomTat({ ...kq, truoc: null }).includes("Không so với bản nào"));
  for (const chu of ["KHÔNG ĐẠT: 1 BLOCKER", "số bị cắt — 1265×560", "máy không đo được", "Đầu sổ (1 chỗ)"]) { assert.ok(md.includes(chu), chu); assert.ok(html.includes(chu), chu); }
  assert.ok(!html.includes("<thử>"), "chữ lấy từ trang phải được thoát trước khi vào HTML");
});

const khoi = (them = {}) => ({ "Đầu sổ": { w: 900, h: 50, chu: ["Còn nợ", "1.200.000"], kieu: ["14px 400"] }, "Phiếu thu": { w: 500, h: 96, chu: ["Ghi phiếu thu", "17/12"], kieu: ["14px 400"] }, ...them });
const banCo = (k) => ({ "1265×560": { khoi: { vua: k } } });
function soThu(truoc, sau, sua) { const so = K.moSo(); const doi = soBan({}, banCo(truoc), banCo(sau), so.ghi, sua); return { doi, hong: so.dong.filter((d) => !d.dat).map((d) => `${d.ma} ${d.ct}`), da: new Set(so.dong.map((d) => d.ma)) }; }

test("bảng Markdown: gạch đứng và gạch chéo ngược trong ô đều được thoát, bảng không vỡ cột", () => {
  const dong = K.bangMd([["Ô", "Nói gì"], ["a|b", "c\\|d"]]).split("\n")[2];
  assert.equal(dong, "| a\\|b | c\\\\\\|d |");
});

test("so hai bản: nhãn mất phải nêu tên, số tiền và ngày đổi theo dữ liệu thì không tính là mất", () => {
  const r = soThu(khoi(), khoi({ "Phiếu thu": { w: 500, h: 96, chu: ["18/12"], kieu: ["14px 400"] } }));
  assert.deepEqual(r.hong, ['mat-chu "Ghi phiếu thu"']);
  // Nhãn còn nguyên trên nút nhưng tách ra hai thẻ thì không mất.
  assert.deepEqual(soThu(khoi(), khoi({ "Phiếu thu": { w: 500, h: 96, chu: ["Ghi", "phiếu thu"], nut: ["Ghi phiếu thu"], kieu: ["14px 400"] } })).hong, []);
  // Nhãn dời sang khối khác thì không mất.
  assert.deepEqual(soThu(khoi(), khoi({ "Đầu sổ": { w: 900, h: 50, chu: ["1.200.000"], kieu: [] }, "Phiếu thu": { w: 500, h: 96, chu: ["Ghi phiếu thu", "Còn nợ"], kieu: [] } })).hong, []);
});

test("so hai bản: khối ngoài danh sách định sửa mà đổi thì bị nêu; chưa khai danh sách thì không được coi là đã kiểm", () => {
  const moi = khoi({ "Đầu sổ": { w: 900, h: 62, chu: ["Còn nợ", "1.200.000"], kieu: ["14px 400"] } });
  assert.deepEqual(soThu(khoi(), moi, "Phiếu thu").hong, ["ngoai-pham-vi Đầu sổ"]);
  assert.deepEqual(soThu(khoi(), moi, "Phiếu thu, Đầu sổ").hong, []);
  assert.ok(!soThu(khoi(), moi).da.has("ngoai-pham-vi"));
  assert.match(soThu(khoi(), moi).doi[0], /^Đầu sổ \(1 chỗ\): cao 50 → 62px/);
  const mat = khoi(); mat["Đầu sổ"] = null;
  assert.match(soThu(khoi(), mat).doi[0], /Đầu sổ .*biến mất/);
});

test("việc gãy giữa chừng hay trang báo lỗi JavaScript đều được ghi là hỏng, trang vẫn được đóng", async () => {
  let dong = 0;
  const man = { tenKho: (k) => k.join("×"), moTrang: async () => ({ loi: ["x is not defined"], close: async () => { dong++; } }) }, so = K.moSo();
  await chayViec(null, man, "", { ten: "việc", chay: async () => { throw Error("không thấy nút"); } }, [390, 844], so.ghi);
  assert.deepEqual(so.dong.map((d) => [d.ma, d.dat, d.ct]), [["chay-het", false, "việc: không thấy nút"], ["loi-js", false, "x is not defined"]]);
  assert.equal(dong, 1);
});

test("chạy song song: đủ mọi việc, không quá số trang cho phép", async () => {
  let dang = 0, dinh = 0, xong = 0;
  await chayNhieu(Array.from({ length: 12 }, () => async () => { dinh = Math.max(dinh, ++dang); await new Promise(setImmediate); dang--; xong++; }), 3);
  assert.deepEqual([xong, dinh], [12, 3]);
});

test("tham số: sai tên màn, thiếu giá trị hay tham số lạ đều dừng; ảnh không được ghi vào repo", () => {
  assert.deepEqual(docThamSo(["so-khach", "--nhanh", "--truoc", "khong"]), { man: "so-khach", truoc: "khong", nhanh: true });
  assert.throws(() => docThamSo(["man-la"]), /Chưa khai màn/);
  assert.throws(() => docThamSo(["so-khach", "--ra"]), /Thiếu giá trị/);
  assert.throws(() => docThamSo(["so-khach", "--nhan"]), /--nhan/);
  const luc = new Date(2026, 11, 22, 9, 5, 7);
  assert.throws(() => noiGhi(path.join(__dirname, "tam"), "so-khach", luc), /ngoài repo/);
  assert.throws(() => noiGhi(path.join(__dirname, ".."), "so-khach", luc), /ngoài repo/);
  assert.equal(noiGhi(undefined, "so-khach", luc), path.join(os.tmpdir(), "webdebit-kiem-ui", "so-khach-20261222-090507"));
});

test("bản để so: không chỉ mốc thì là HEAD; đã commit rồi thì lùi về bản trước lần sửa file gần nhất; chỉ mốc mà trùng thì không so", (t) => {
  const tam = fs.mkdtempSync(path.join(os.tmpdir(), "kiem-ui-test-")), sau = path.join(tam, "a.html"), man = { file: "x/a.html" };
  t.after(() => fs.rmSync(tam, { recursive: true, force: true }));
  fs.writeFileSync(sau, "moi");
  const git = (kho) => (a) => { const k = a.join(" "); if (!(k in kho)) throw Error(k); return Buffer.from(kho[k]); };
  const lay = (o, kho) => { const r = layBanTruoc(o, man, sau, tam, git(kho)); return r.file ? [r.ten, fs.readFileSync(r.file, "utf8")] : r.lyDo; };
  assert.equal(docThamSo(["so-khach"]).truoc, undefined);
  // Đang sửa dở: so với HEAD.
  assert.deepEqual(lay({}, { "show HEAD:x/a.html": "cu" }), ["HEAD:x/a.html", "cu"]);
  // Đã commit: HEAD trùng bản đang kiểm, lùi về bản ngay trước lần sửa file gần nhất, và nói rõ đang so với bản nào.
  const daCommit = { "show HEAD:x/a.html": "moi", "log -1 --format=%h -- x/a.html": "abc1234", "rev-parse --short abc1234~1": "def5678", "show def5678:x/a.html": "cu" };
  assert.deepEqual(lay({}, daCommit), ["def5678:x/a.html (bản trước lần sửa gần nhất, vì bản đang kiểm trùng HEAD)", "cu"]);
  // File mới có một bản trong lịch sử, hoặc người chạy tự chỉ mốc mà trùng: nói là không so, không tự đoán mốc khác.
  assert.match(lay({}, { "show HEAD:x/a.html": "moi", "log -1 --format=%h -- x/a.html": "abc1234" }), /trùng bản ở HEAD.*--truoc/);
  assert.equal(lay({ truoc: "HEAD" }, daCommit), "bản đang kiểm trùng bản ở HEAD");
  assert.deepEqual([lay({ truoc: "v1" }, {}), lay({ truoc: "khong" }, {})], ["không có x/a.html ở v1", "chạy với --truoc khong"]);
});

test("Sổ khách: giữ sáu cỡ và mục tiêu số dòng người dùng giao ngày 22/12/2026", () => {
  assert.deepEqual(soKhach.KHO.map((k) => k.join("×")).sort(), ["1265×560", "1280×800", "1440×900", "1920×1080", "390×844", "800×900"]);
  assert.deepEqual(NGUONG, { "1265×560": 8, "1280×800": 13, "1440×900": 16, "1920×1080": 22, "390×844": 7 });
  // Nhận mức thấp hơn thì phải có ngày người dùng chốt, và vẫn dưới mục tiêu. Hôm nay chưa chốt mức nào.
  assert.deepEqual(SAN_DA_CHOT, {});
});

test("Sổ khách: dưới mục tiêu là BLOCKER; mức thấp hơn chỉ thành WARNING khi người dùng đã chốt mức đó", () => {
  const muc = (...x) => { const [dat, them] = chamDong(...x); return dat ? "PASS" : them.muc; }, chot = { mo: 7, ngay: "23/12/2026" };
  assert.deepEqual([muc("1265×560", "mo", 8), muc("1265×560", "mo", 7), muc("1265×560", "cuon", 7)], ["PASS", "BLOCKER", "BLOCKER"]);
  assert.deepEqual([muc("1265×560", "mo", 7, chot), muc("1265×560", "mo", 6, chot), muc("1265×560", "cuon", 7, chot)], ["WARNING", "BLOCKER", "BLOCKER"]);
  assert.equal(chamDong("1265×560", "mo", 7, chot)[1].ct, "thấy 7 dòng, mục tiêu 8, người dùng nhận từ 7 (23/12/2026)");
});

test("Sổ khách: đáp án đọc số lấy từ hàm của web, và đủ các chuỗi từng bị đọc sai", () => {
  const web = (o, chu) => (O_TIEN[o] || O_CHU[o]).at(-1)(chu);
  for (const chu of ["0", "1.234,567", "12 34 567", "12tr", "1000000000001"]) assert.ok(TIEN.includes(chu), chu);
  assert.deepEqual(["0", "38500", "38.500.000", "1.234,567", "12 34 567", "12tr", "1000000000001", ""].map((x) => web("price", x)), ["hỏi 0", "hỏi 38500", "ghi 38500000", "lỗi", "lỗi", "lỗi", "lỗi", "trống"]);
  // Khoảng trắng lẻ ở ô phụ phí: web còn nhận, GIA-DON-VI-01 thì không. Đáp án theo quyết định, chia đều nhóm ba vẫn nhận.
  assert.deepEqual(["0", "12 34 567", "1 2 3", "1 234 567", " 650000 ", "-5000000", "+5000000"].map((x) => web("stor", x)), ["lỗi", "lỗi", "lỗi", "ghi 1234567", "ghi 650000", "lỗi", "ghi 5000000"]);
  assert.deepEqual([web("ocean", "-5000000"), web("phieu", "45"), web("date", "20/12"), web("date", "15/11")], ["ghi 5000000", "hỏi 45", "lỗi", "hỏi 2026-11-15"]);
  // Chuỗi ngẫu nhiên: lần nào cũng ra đúng dãy đó, và có đủ cả số đọc được lẫn số phải từ chối.
  const la = chuoiLa(3000), ra = la.map((x) => web("stor", x)); assert.deepEqual(chuoiLa(3000), la);
  assert.ok(ra.filter((x) => x === "lỗi").length > 500 && ra.filter((x) => x.startsWith("ghi")).length > 500);
});

test("Sổ khách: mỗi phép kiểm máy đo được phải có ít nhất một lỗi cấy vào để chứng minh nó biết đỏ", () => {
  const cay = soKhach.cayLoi(), daCay = new Set(cay.flatMap((c) => Object.keys(c.phai))), viec = new Map(soKhach.VIEC.map((v) => [v.ten, v]));
  for (const c of soKhach.doiChung()) assert.ok(["vẫn xanh", "gãy giữa chừng"].includes(c.ra), `${c.ten}: chưa khai bộ tự kiểm phải kết luận gì`);
  for (const c of [...cay, ...soKhach.doiChung()]) {
    assert.ok(viec.has(c.viec), `${c.ten}: không có việc "${c.viec}"`);
    assert.ok(c.css || c.js, `${c.ten}: chưa có lỗi nào để cấy`);
    for (const ma of [...Object.keys(c.phai), ...(c.chay || [])]) assert.ok(soKhach.PHEP_KIEM[ma], `${c.ten}: chưa khai phép kiểm "${ma}"`);
    for (const vi of Object.values(c.phai)) assert.ok(vi instanceof RegExp && !vi.test(""), `${c.ten}: câu mong đợi phải nói ra được lỗi, không nhận câu nào cũng đúng`);
  }
  // Các mã dưới đây do phần chung chấm hoặc cần có bản trước, đã thử ở các ca phía trên và hai ca so sánh ngay dưới.
  const phanChung = ["mat-chu", "it-dong-hon", "keo-ngang", "ngoai-pham-vi", "du-co", "chay-het"];
  assert.deepEqual(Object.keys(soKhach.PHEP_KIEM).filter((ma) => !soKhach.PHEP_KIEM[ma].khongDo && !daCay.has(ma) && !phanChung.includes(ma)), []);
});

test("Sổ khách: ít dòng hơn bản trước thì bị nêu, bằng số", () => {
  const so = K.moSo();
  soKhach.soSanh({ truoc: { "1265×560": { mo: 6, cuon: 8 } }, sau: { "1265×560": { mo: 7, cuon: 3 } } }, so.ghi);
  assert.deepEqual(so.dong.map((d) => [d.dat, d.ct]), [[true, "lúc mở thấy 7 dòng, bản trước 6"], [false, "khi đã cuộn thấy 3 dòng, bản trước 8"]]);
});

test("Sổ khách: phải kéo ngang nhiều hơn bản trước thì bị nêu, bằng số", () => {
  const so = K.moSo(), n = { mo: 7, cuon: 10 };
  soKhach.soSanh({ truoc: { "1440×900": { ...n, ngang: { "sổ thường": 0, "sổ nhiều cột": 676 } } }, sau: { "1440×900": { ...n, ngang: { "sổ thường": 296, "sổ nhiều cột": 676 } } } }, so.ghi);
  assert.deepEqual(so.dong.filter((d) => d.ma === "keo-ngang").map((d) => [d.dat, d.o, d.ct]), [[false, "1440×900, sổ thường", "bảng rộng hơn khung 296px, bản trước 0px"], [true, "1440×900, sổ nhiều cột", "bảng rộng hơn khung 676px, bản trước 676px"]]);
});
