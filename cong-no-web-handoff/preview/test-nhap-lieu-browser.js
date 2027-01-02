// Bộ nhanh của kiểm nhập liệu Sổ khách, chạy ở mỗi PR (specs/kiem-nhap-lieu.md). Tìm bằng seed mới thì ở lượt đêm.
//
// Đỏ thì đọc câu báo trước khi sửa gì:
//   "lỗi mới"       web vừa sai thêm một kiểu: sửa web, không thêm lỗi đó vào `mong`
//   "bấm hụt"       một chỗ định bấm bị che hay không còn, nên số của lượt đó chưa hề được gõ: xem màn trước, đừng sửa `mong`
//   "bộ kiểm hỏng"  chuỗi không chạy hết nên chưa kết luận được gì về web: xem câu lỗi kèm theo, đừng đi sửa web
//   "không còn lỗi" web vừa hết một lỗi đã biết: đặt `mong` của ca đó về [] để nó canh lỗi không quay lại
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { test } = require("./shared-browser.js");

const BO = path.join(__dirname, "../../scripts/kiem-nhap-lieu");
const { docCa, soVoiMong, ketQua } = require(path.join(BO, "ca.js"));
const { choi } = require(path.join(BO, "nguoi-go.js"));
const { sinh, sinhCoDinh, ke, mauSo, NGOAI_SACH, KEM_SACH } = require(path.join(BO, "chuoi.js"));
const { HAT_XANH, HAT_SACH, SEED_CO_DINH } = require(path.join(BO, "nhanh.js"));

const keHet = (chuoi) => chuoi.buoc.map((b, i) => `  ${i + 1}. ${ke(b)}`).join("\n");

for (const ca of docCa()) {
  test(`nhập liệu, ${ca.mong.length ? `lỗi đã biết ${ca.the}` : "phải đúng"}: ${ca.ten}`, async () => {
    const { loi, hut, hong } = await choi(ca.chuoi), { moi, het } = soVoiMong(loi, ca.mong);
    assert.equal(hong, null, `bộ kiểm hỏng ở ${ca.file}, chưa kết luận gì về web`);
    assert.equal(hut, 0, `bấm hụt ở ${ca.file}, chưa kiểm đủ chuỗi`);
    assert.deepEqual(moi, [], `lỗi mới ở ${ca.file}: ${loi.map((x) => x.ke).join("; ")}\n${keHet(ca.chuoi)}`);
    assert.deepEqual(het, [], `không còn lỗi ${het.join(", ")}: nếu đây là chủ ý sửa ${ca.the}, cập nhật scripts/kiem-nhap-lieu/ca/${ca.file}`);
  });
}

// Ca lấy từ CI giữ cả chuỗi đầy đủ trước khi rút gọn: chuỗi ngắn và chuỗi gốc phải nói cùng một điều, trừ lỗi của thẻ khác đã khai ở mongGoc.
// Cú bấm hụt của chuỗi gốc cũng phải khai (hutGoc): hụt thêm một cú là có phần không còn được kiểm.
for (const ca of docCa().filter((c) => c.banGoc)) {
  test(`nhập liệu, chuỗi gốc trên CI của ${ca.file}`, async () => {
    const { loi, hut, hong } = await choi(ca.banGoc), { moi, het } = soVoiMong(loi, ca.mongGoc ?? ca.mong);
    assert.deepEqual([hong, hut, moi, het], [null, ca.hutGoc ?? 0, [], []], keHet(ca.banGoc));
  });
}

test(`nhập liệu: ${HAT_XANH.length} chuỗi hỗn hợp chạy đúng hết`, { timeout: 120_000 }, async () => {
  for (const hat of HAT_XANH) {
    const chuoi = sinhCoDinh(hat), { loi, hut, hong } = await choi(chuoi);
    assert.equal(hong, null, `bộ kiểm hỏng ở hạt ${hat}, chưa kết luận gì về web`);
    assert.equal(hut, 0, `bấm hụt ở hạt ${hat}, chưa kiểm đủ chuỗi`);
    assert.deepEqual(loi.map((x) => x.ke), [], `lỗi mới, hạt ${hat}:\n${keHet(chuoi)}`);
  }
});

// Seed gặp lỗi đã có thẻ, danh sách cố định nên PR nào cũng chạy đúng chừng đó chuỗi. So từng lỗi với danh sách.
test(`nhập liệu: ${SEED_CO_DINH.length} seed cố định ra đúng các lỗi đã khai, không thừa không thiếu`, { timeout: 180_000 }, async () => {
  for (const { hat, mong } of SEED_CO_DINH) {
    const chuoi = sinhCoDinh(hat), { loi, hut, hong } = await choi(chuoi), { moi, het } = soVoiMong(loi, mong);
    assert.deepEqual({ hong, hut, moi, het }, { hong: null, hut: 0, moi: [], het: [] }, `hạt ${hat}; "het" là lỗi web vừa hết: sửa seed-co-dinh.json, "moi" là lỗi mới\n${keHet(chuoi)}`);
  }
});

// Phát lại được mới có nghĩa: cùng chuỗi thì nhật ký phải giống từng chữ, kể cả chuỗi có mất mạng, người khác sửa và lệnh chồng nhau.
test("nhập liệu: phát lại một chuỗi ra đúng nhật ký cũ", { timeout: 60_000 }, async () => {
  const chuoi = [docCa().find((c) => c.the === "v446").chuoi, sinhCoDinh(HAT_XANH.at(-1))];
  for (const c of chuoi) {
    const [a, b] = [await choi(c), await choi(c)];
    assert.ok(a.vet.length > 5);
    assert.deepEqual(b, a);
  }
});

// Trang gửi lệnh đọc sổ và lệnh ghi giá gần như cùng lúc; máy bận thì hai lệnh tới đảo nhau. Từng đánh số theo thứ tự tới nên seed 4000 có lượt ra
// kết quả khác. Ép từng loại lệnh tới muộn thì nhật ký vẫn phải giống từng chữ.
test("nhập liệu: hai lệnh gửi cùng lúc mà tới đảo nhau thì phát lại vẫn y hệt", { timeout: 60_000 }, async () => {
  const chuoi = sinhCoDinh(SEED_CO_DINH[0].hat), muon = (loai) => (doc) => (doc === loai ? new Promise((xong) => { setTimeout(xong, 60); }) : null);
  const [thuong, docMuon, ghiMuon] = [await choi(chuoi), await choi(chuoi, { tre: muon(true) }), await choi(chuoi, { tre: muon(false) })];
  assert.deepEqual(docMuon, thuong);
  assert.deepEqual(ghiMuon, thuong);
});

// Lượt tìm từng bỏ bớt thao tác rồi chạy lại để đoán "lỗi này của thẻ nào", và đoán sai thì lỗi mới xanh. Nay không đoán: chạy thật cả lượt tìm với các
// chuỗi của chính thẻ đã biết, chuỗi bấm hụt, chuỗi làm bộ kiểm hỏng, chuỗi sạch. Chỉ chuỗi cuối được thoát 0; ba loại kia đều đỏ và lưu nguyên bản.
test("nhập liệu: lượt tìm lưu và báo đỏ mọi vi phạm, kể cả của lỗi đã có thẻ; hụt hay hỏng không thành đạt", { timeout: 240_000 }, async () => {
  const { NODE_TEST_CONTEXT: _, GITHUB_STEP_SUMMARY: __, ...env } = process.env, thuMuc = fs.mkdtempSync(path.join(os.tmpdir(), "kiem-luot-tim-"));
  const chay = (chuoi, ten, luot = "day-du") => {
    const ra = path.join(thuMuc, ten), thay = `const ds = ${JSON.stringify(chuoi)}; require(${JSON.stringify(path.join(BO, "chuoi.js"))}).sinh = (h, { tat }) => { console.log('TẮT ' + tat); return ds[h - 7000]; };`;
    const doiSo = ["chay.js", "--luot", luot, "--chuoi", String(chuoi.length), "--hat", "7", "--ra", ra, "--json", path.join(ra, "tong-ket.json")];
    const con = spawnSync(process.execPath, ["-e", `${thay} process.argv = [process.argv[0], ...${JSON.stringify(doiSo)}]; require(${JSON.stringify(path.join(BO, "chay.js"))});`], { encoding: "utf8", env });
    const file = fs.readdirSync(ra).filter((f) => f !== "tong-ket.json").sort();
    return { ma: con.status, chu: con.stdout + con.stderr, tong: JSON.parse(fs.readFileSync(path.join(ra, "tong-ket.json"), "utf8")), file, doc: (f) => JSON.parse(fs.readFileSync(path.join(ra, f), "utf8")) };
  };
  const goi = (...doiSo) => { const con = spawnSync(process.execPath, [path.join(BO, "chay.js"), ...doiSo], { encoding: "utf8", env }); return { ma: con.status, chu: con.stdout + con.stderr }; };
  const ca = (file) => docCa().find((c) => c.file === file), dat = (chuoi, hat) => ({ ...chuoi, hat }), dong16 = (ngay, ma) => ({ ma, lam: "doi-ngay", dong: 16, ngay, tra: "chuyen" });
  const hut = { phien: 1, hat: 7002, mau: mauSo("rieng"), nhip: 60, buoc: [dong16("2026-08-20", 0), { ma: 1, lam: "mang", viec: "het" }, { ma: 2, lam: "xoa", o: "16:gia" }] };   // chuyến 16 không còn trên màn
  const sach = HAT_SACH.slice(0, 2).map((h) => sinh(h, { tat: Object.keys(NGOAI_SACH) }));
  try {
    const coLoi = ["v425.json", "v417.json"];   // hai ca chắc chắn có vi phạm ở cả hai đường, còn chờ chủ chọn
    const xau = [dat(ca(coLoi[0]).chuoi, 7000), dat(ca(coLoi[1]).chuoi, 7001), hut, { ...sach[0], hat: 7003, buoc: [{ ma: 0, lam: "buoc-khong-co" }] }, sach[1]], do1 = chay(xau, "do");
    assert.equal(do1.ma, 1, do1.chu);
    assert.deepEqual(do1.file, ["chua-nhan-dien_7000.json", "chua-nhan-dien_7001.json", "khong-ket-luan_7002.json", "khong-ket-luan_7003.json"]);
    assert.deepEqual([do1.tong.chay, do1.tong.dat, do1.tong.chuaNhanDien.map((x) => x.hat), do1.tong.khongKetLuan.map((x) => x.hat)], [5, 1, [7000, 7001], [7002, 7003]]);
    for (const [f, goc, mong] of [["chua-nhan-dien_7000.json", xau[0], ca(coLoi[0]).mong], ["chua-nhan-dien_7001.json", xau[1], ca(coLoi[1]).mong], ["khong-ket-luan_7002.json", hut, []]]) {
      assert.deepEqual(do1.doc(f).chuoi, goc, `${f}: phải là chuỗi nguyên bản, không bớt bước nào`);
      assert.deepEqual(soVoiMong(do1.doc(f).loi, mong), { moi: [], het: [], loiMoi: [] }, `${f}: lưu đủ mọi vi phạm`);
    }
    assert.match(do1.doc("khong-ket-luan_7002.json").vi, /bấm hụt bước 3/);
    assert.match(do1.doc("khong-ket-luan_7003.json").vi, /bộ kiểm hỏng/);
    assert.match(do1.chu, /Kết luận: KHÔNG ĐẠT, 2 chuỗi có vi phạm chưa nhận diện; 2 chuỗi không kết luận được\./);
    // Chỉ hụt, không vi phạm nào: vẫn đỏ.
    const chiHut = chay([hut], "hut");
    assert.deepEqual([chiHut.ma, chiHut.file], [1, ["khong-ket-luan_7002.json"]], chiHut.chu);
    const trong = chay([], "trong");
    assert.equal(trong.ma, 1, "không chuỗi nào được chạy thì không phải là đạt");
    const imLim = chay(Array.from({ length: 10 }, (_, i) => ({ ...sach[0], hat: 7000 + i, buoc: [{ ma: 0, lam: "cho", ms: 1 }] })), "im");
    assert.deepEqual([imLim.ma, imLim.tong.dat], [1, 10], "mười chuỗi không ghi gì vào sổ: không vi phạm cũng không phải là đạt");
    assert.match(imLim.chu, /không còn gõ được như người/);
    // Số bị từ chối vì người khác vừa sửa, màn có báo: lượt đầy đủ cho qua, đúng luật. Lượt sạch không có ai khác nên đỏ, và phát lại file đã lưu cũng vậy.
    const tuChoi = [dat(ca("dung-cho-nguoi-khac-sua.json").chuoi, 7000)];
    assert.equal(chay(tuChoi, "tu-choi-du").ma, 0);
    const voCo = chay(tuChoi, "tu-choi-sach", "sach");
    assert.deepEqual([voCo.ma, voCo.file, voCo.doc("chua-nhan-dien_7000.json").loi.map((x) => x.loai)], [1, ["chua-nhan-dien_7000.json"], ["TU-CHOI-VO-CO"]], voCo.chu);
    assert.match(goi("--lai", path.join(thuMuc, "tu-choi-sach", "chua-nhan-dien_7000.json")).chu, /TU-CHOI-VO-CO/);
    // Phát lại một chuỗi hụt mà không thấy vi phạm thì không được nói là không có lỗi rồi thoát 0.
    const laiHut = goi("--lai", path.join(thuMuc, "hut", "khong-ket-luan_7002.json"));
    assert.equal(laiHut.ma, 1);
    assert.match(laiHut.chu, /Bấm hụt bước 3/);
    assert.match(goi("--tat", "gia", "--chuoi", "1").chu, /không tắt được nhóm gia/);
    // Đối chứng: chạy trọn và sạch thì xanh, và nói rõ lượt sạch không kiểm gì.
    const xanh = chay(sach, "xanh", "sach");
    assert.deepEqual([xanh.ma, xanh.file, xanh.tong.dat], [0, [], 2], xanh.chu);
    assert.match(xanh.chu, /Kết luận: đạt trong phạm vi trên/);
    // Bộ sinh phải tắt đúng những nhóm đã nói, không hơn không kém.
    assert.deepEqual(/TẮT (.*)/.exec(xanh.chu)[1].split(",").sort(), Object.keys(NGOAI_SACH).sort());
    for (const ten of [...Object.values(NGOAI_SACH), ...KEM_SACH]) assert.ok(/Phạm vi: lượt sạch, KHÔNG kiểm: .+/.exec(xanh.chu)[0].includes(ten), ten);
  } finally { fs.rmSync(thuMuc, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

// Lượt dán trước còn đang ghi thì người thật đợi rồi dán tiếp: cả hai lượt phải được làm. Không có gì để hoàn tác thì là không áp dụng, không tính là đã làm.
// Muốn bấm một ô mà màn không có: việc đó chưa hề được làm, nên là hụt và không được tính là đạt.
test("nhập liệu: đợi được thì đợi, không có gì để làm thì nói không áp dụng, bấm không được thì là hụt", async () => {
  const dan = (tu, so) => ({ lam: "dan", tu, so: [so] });
  const roi = { lam: "doi-ngay", dong: 16, ngay: "2026-08-20", tra: "chuyen" }, het = { lam: "mang", viec: "het" };
  for (const [buoc, vet, ket, ghi] of [
    [[dan("12:gia", "41070000"), dan("14:gia", "41110000")], ["lam", "lam"], "dat", ["41070000", "41110000"]],
    [[{ lam: "hoan-tac", thu: 0 }], ["khong"], "dat", []],
    [[roi, het, { ...roi, ngay: "2026-08-23" }], ["lam", "lam", "lam"], "dat", []],
    [[roi, het, { lam: "xoa", o: "16:gia" }], ["lam", "lam", "hut"], "khong-ket-luan", []],
  ]) {
    const kq = await choi({ phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: buoc.map((b, ma) => ({ ma, ...b })) });
    assert.deepEqual([kq.loi, kq.vetBuoc.map((x) => (x.hut ? "hut" : x.boQua ? "khong" : "lam")), ketQua(kq)], [[], vet, ket]);
    assert.deepEqual(kq.lenh.filter((x) => x.duong === "trips/price" && x.status === 200).map((x) => x.than.unit_price_vnd), ghi);
  }
});

// Dòng mờ ở tháng cũ in "ngày cũ 20/09/2026 … Hoàn tác". Chuyến được sửa ngày thêm lần nữa ở tháng mới thì nút đó vẫn phải đưa về đúng ngày nó in:
// đưa về ngày giữa chừng là tiền nằm lại sai tháng (vòng xem độc lập 2/1/2027).
test("nhập liệu: đổi ngày hai lần rồi Hoàn tác ở dòng mờ thì về đúng ngày dòng đó in", async () => {
  const doi = (ngay) => ({ lam: "doi-ngay", dong: 16, ngay, tra: "chuyen" }), het = { lam: "mang", viec: "het" };
  const buoc = [doi("2026-08-20"), het, doi("2026-08-22"), het, { lam: "hoan-tac", thu: 0 }, het];
  const { loi, hut, hong, lenh } = await choi({ phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: buoc.map((b, ma) => ({ ma, ...b })) });
  assert.deepEqual([hong, hut], [null, 0]);
  assert.deepEqual(lenh.filter((x) => x.duong === "trips/info" && x.status === 200).map((x) => x.than.value), ["2026-08-20", "2026-08-22", "2026-09-20"]);
  assert.deepEqual(loi, []);
});

// Số đã nêu phải ở lại tới khi người dùng đặt vào ô hay bỏ (review 2/1/2027). 350013: trang tự theo chuyến sang tháng 8, số gõ ở ô dừng bị ghi vào
// tháng 8 nên về tháng 9 không còn thấy. 370178: lượt dán bị trả lại mà số thừa (chuyến đã rời bảng) không được nêu.
test("nhập liệu: các chuỗi từng làm mất số đã nêu", { timeout: 60_000 }, async () => {
  for (const hat of [350013, 370178, 370086]) {
    const chuoi = sinh(hat, { tat: ["hang", "mui-ten"] }), { loi, hong } = await choi(chuoi);
    assert.equal(hong, null, `bộ kiểm hỏng ở hạt ${hat}, chưa kết luận gì về web`);
    assert.deepEqual(loi.map((x) => x.ke), [], `hạt ${hat}:\n${keHet(chuoi)}`);
  }
});

// Số gõ dở ở khay không phải ô nhập nào của bảng: bảng vẫn phải vẽ theo sổ mới, không thì ô đứng hiện giá cũ (hay số đã bị từ chối) như đã lưu.
test("nhập liệu: số đang gõ dở ở khay không giữ bảng cũ", { timeout: 60_000 }, async () => {
  for (const hat of [362187, 370161]) {
    const chuoi = sinh(hat, { tat: ["hang", "mui-ten"] }), { loi, hong } = await choi(chuoi);
    assert.equal(hong, null, `bộ kiểm hỏng ở hạt ${hat}, chưa kết luận gì về web`);
    assert.deepEqual(loi.map((x) => x.ke), [], `hạt ${hat}:\n${keHet(chuoi)}`);
  }
});

// Trang tự ném lỗi là lỗi web; chuỗi không chạy hết là bộ kiểm hỏng. Lẫn hai thứ thì người đọc đi tìm lỗi sai chỗ.
test("nhập liệu: bộ kiểm hỏng không bị tính là lỗi web, cũng không bị tính là xanh", async () => {
  const { loi, hong, vetBuoc } = await choi({ ...sinhCoDinh(HAT_XANH[0]), buoc: [{ lam: "buoc-khong-co" }] });
  assert.equal(vetBuoc, null, "không chạy hết thì không có vết từng bước");
  assert.deepEqual(loi, []);
  assert.match(hong, /\S/);
});

// Bấm trượt thì con trỏ còn ở ô đang gõ dở. Người gõ giả từng quên điều đó, gõ số sau nối vào số trước rồi đổ lỗi cho web.
test("nhập liệu: bấm hụt giữa lúc gõ dở thì số sau thay số trước, không gõ nối", async () => {
  const go = (so, phim = null) => ({ lam: "luot", tu: "12:gia", viec: [{ o: "12:gia", so, phim }] }), chuyen = (ngay) => ({ lam: "doi-ngay", dong: 16, ngay, tra: "chuyen" }), het = { lam: "mang", viec: "het" };
  const { loi, hut, hong, lenh, vetBuoc } = await choi({ phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: [chuyen("2026-08-20"), het, go("41040000"), { lam: "xoa", o: "16:gia" }, go("41070000", "Enter"), het] });
  assert.deepEqual([loi, hut, hong], [[], 1, null], "chuyến 16 đã sang tháng khác nên bấm vào ô giá của nó phải hụt");
  assert.deepEqual(vetBuoc.map((b) => [b.lam, b.hut]), [["doi-ngay", false], ["mang", false], ["luot", false], ["xoa", true], ["luot", false], ["mang", false]], "vết nói đúng bước nào hụt");
  assert.deepEqual(lenh.filter((x) => x.duong === "trips/price").map((x) => x.than.unit_price_vnd), ["41070000"]);
});

// Đổi ngày ở chuyến 12 xong muộn, lúc đã gõ tới chuyến 14 (v405): trang không kéo con trỏ đi nên không số nào rơi. Số đã rơi mà sau đó gõ lại rồi Esc
// vẫn là mất: phần đó thử ở test-nhap-lieu-kiem.js.
test("nhập liệu: đổi ngày xong muộn thì số đang gõ ở chuyến khác không rơi", async () => {
  const buoc = [{ lam: "doi-ngay", dong: 12, ngay: "2026-08-20", tra: "chuyen" },
    { lam: "luot", tu: "13:gia", viec: [{ so: "41010000", o: "13:gia", phim: "Enter" }, { lam: "mang", viec: "het", thu: 0 }, { so: "41020000", o: "14:gia", phim: null }] },
    { lam: "luot", tu: "14:gia", viec: [{ so: "41080000", o: "14:gia", phim: null }] }, { lam: "esc" }];
  const { loi, hut, hong } = await choi({ phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc });
  assert.deepEqual([hong, hut, loi.map(({ loai, o, so }) => ({ loai, o, so }))], [null, 0, []]);
});

// Hoàn tác mang ngày đã thấy nên sổ đổi ở ô khác vẫn đưa về được (v445), dù sổ đổi vì người khác sửa hay vì chuyến mới. Người khác đổi đúng ngày đó thì
// ở v449-hoan-tac-nguoi-khac.json.
test("nhập liệu: Hoàn tác ngày vẫn đưa về được khi sổ vừa đổi ở ô khác", { timeout: 60_000 }, async () => {
  const goc = docCa().find((c) => c.file === "v445-hoan-tac.json").chuoi, laNguoiKhac = (x) => x.lam === "nguoi-khac";
  const doi = goc.buoc.flatMap((b) => (b.viec?.some?.(laNguoiKhac) ? [{ ...b, viec: b.viec.filter((x) => !laNguoiKhac(x)) }, { ma: 100, lam: "chen", truoc: 15 }] : [b]));
  const chay = async (chuoi) => { const kq = await choi(chuoi); assert.deepEqual([kq.hong, kq.hut], [null, 0]); return kq; };
  for (const chuoi of [goc, { ...goc, buoc: doi }]) {
    const kq = await chay(chuoi);
    assert.deepEqual([kq.loi, kq.lenh.filter((x) => x.than.field === "event_date").map((x) => [x.than.value, x.status])], [[], [["2026-08-20", 200], ["2026-09-20", 200]]]);
  }
});
