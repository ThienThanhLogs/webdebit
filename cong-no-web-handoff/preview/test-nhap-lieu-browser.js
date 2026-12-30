// Bộ nhanh của kiểm nhập liệu Sổ khách, chạy ở mỗi PR (specs/kiem-nhap-lieu.md). Tìm lỗi mới bằng chuỗi ngẫu nhiên thì ở lượt đêm.
//
// Đỏ thì đọc câu báo trước khi sửa gì:
//   "lỗi mới"       web vừa sai thêm một kiểu: sửa web, không thêm lỗi đó vào `mong`
//   "bấm hụt"       một chỗ định bấm bị che hay không còn, nên số của lượt đó chưa hề được gõ: xem màn trước, đừng sửa `mong`
//   "bộ kiểm hỏng"  chuỗi không chạy hết nên chưa kết luận được gì về web: xem câu lỗi kèm theo, đừng đi sửa web
//   "không còn lỗi" web vừa hết một lỗi đã biết: đặt `mong` và `vung` của ca đó về [] để nó canh lỗi không quay lại
"use strict";

const path = require("node:path");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { test } = require("./shared-browser.js");

const BO = path.join(__dirname, "../../scripts/kiem-nhap-lieu");
const { docCa, soVoiMong, xepLoai, doiChieu } = require(path.join(BO, "ca.js"));
const { choi } = require(path.join(BO, "nguoi-go.js"));
const { sinh, ke, mauSo } = require(path.join(BO, "chuoi.js"));
const { HAT_XANH, SEED_CO_DINH } = require(path.join(BO, "nhanh.js"));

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
for (const ca of docCa().filter((c) => c.banGoc)) {
  test(`nhập liệu, chuỗi gốc trên CI của ${ca.file}`, async () => {
    const { loi, hong } = await choi(ca.banGoc), { moi, het } = soVoiMong(loi, ca.mongGoc ?? ca.mong);
    assert.deepEqual([hong, moi, het], [null, [], []], keHet(ca.banGoc));
  });
}

test(`nhập liệu: ${HAT_XANH.length} chuỗi hỗn hợp chạy đúng hết`, { timeout: 120_000 }, async () => {
  for (const hat of HAT_XANH) {
    const chuoi = sinh(hat), { loi, hut, hong } = await choi(chuoi);
    assert.equal(hong, null, `bộ kiểm hỏng ở hạt ${hat}, chưa kết luận gì về web`);
    assert.equal(hut, 0, `bấm hụt ở hạt ${hat}, chưa kiểm đủ chuỗi`);
    assert.deepEqual(loi.map((x) => x.ke), [], `lỗi mới, hạt ${hat}:\n${keHet(chuoi)}`);
  }
});

// Seed gặp lỗi đã có thẻ, danh sách cố định nên PR nào cũng chạy đúng chừng đó chuỗi. So từng lỗi với danh sách, không hỏi thẻ nào, không có unknown.
test(`nhập liệu: ${SEED_CO_DINH.length} seed cố định ra đúng các lỗi đã khai, không thừa không thiếu`, { timeout: 180_000 }, async () => {
  for (const { hat, mong } of SEED_CO_DINH) {
    const chuoi = sinh(hat), { loi, hut, hong } = await choi(chuoi), { moi, het } = soVoiMong(loi, mong);
    assert.deepEqual({ hong, hut, moi, het }, { hong: null, hut: 0, moi: [], het: [] }, `hạt ${hat}; "het" là lỗi web vừa hết: sửa seed-co-dinh.json, "moi" là lỗi mới\n${keHet(chuoi)}`);
  }
});

// Phát lại được mới có nghĩa: cùng chuỗi thì nhật ký phải giống từng chữ, kể cả chuỗi có mất mạng, người khác sửa và lệnh chồng nhau.
test("nhập liệu: phát lại một chuỗi ra đúng nhật ký cũ", { timeout: 60_000 }, async () => {
  const chuoi = [docCa().find((c) => c.the === "v446").chuoi, sinh(HAT_XANH.at(-1))];
  for (const c of chuoi) {
    const [a, b] = [await choi(c), await choi(c)];
    assert.ok(a.vet.length > 5);
    assert.deepEqual(b, a);
  }
});

// Trang gửi lệnh đọc sổ và lệnh ghi giá gần như cùng lúc; máy bận thì hai lệnh tới đảo nhau. Từng đánh số theo thứ tự tới nên seed 4000 có lượt ra
// kết quả khác. Ép từng loại lệnh tới muộn thì nhật ký vẫn phải giống từng chữ.
test("nhập liệu: hai lệnh gửi cùng lúc mà tới đảo nhau thì phát lại vẫn y hệt", { timeout: 60_000 }, async () => {
  const chuoi = sinh(SEED_CO_DINH[0].hat), muon = (loai) => (doc) => (doc === loai ? new Promise((xong) => { setTimeout(xong, 60); }) : null);
  const [thuong, docMuon, ghiMuon] = [await choi(chuoi), await choi(chuoi, { tre: muon(true) }), await choi(chuoi, { tre: muon(false) })];
  assert.deepEqual(docMuon, thuong);
  assert.deepEqual(ghiMuon, thuong);
});

// Seed 30834 mất giá vì hai thẻ chồng nhau, v418 và v425. Coi v425 như chưa ai khai thì lượt tìm phải đỏ và chỉ đúng phím mũi tên. Trước đây rút gọn
// bỏ mất mũi tên, còn lại v418, nên lượt đêm xanh dù có một lỗi chưa ai biết.
// Seed 31050: bỏ Tab của v418 thì giá vẫn mất ở đúng ô đó, chỉ đổi tên từ MAT-IM sang SO-CU-DE-MOI. Theo tên thì tưởng là hết và gán cho v418.
test("nhập liệu: lỗi chưa khai nằm chồng lên thẻ cũ thì lượt tìm vẫn đỏ", { timeout: 240_000 }, () => {
  const { NODE_TEST_CONTEXT: _, GITHUB_STEP_SUMMARY: __, ...env } = process.env;
  for (const [hat, moi] of [["30.834", "MAT-IM gia | rieng | mui-ten × 1, hạt 30834."], ["31.05", "MAT-IM gia | khac | mui-ten × 1, hạt 31050."]]) {
    const kq = spawnSync(process.execPath, [path.join(BO, "chay.js"), "--chuoi", "1", "--hat", hat, "--bo-the", "v425"], { encoding: "utf8", env });
    assert.equal(kq.status, 1, kq.stdout + kq.stderr);
    assert.ok(kq.stdout.includes(`Lỗi mới: ${moi}`), kq.stdout);
    assert.match(kq.stdout, /Bộ kiểm hỏng: không/);
  }
});

// Trang tự ném lỗi là lỗi web; chuỗi không chạy hết là bộ kiểm hỏng. Lẫn hai thứ thì người đọc đi tìm lỗi sai chỗ.
test("nhập liệu: bộ kiểm hỏng không bị tính là lỗi web, cũng không bị tính là xanh", async () => {
  const { loi, hong, vetBuoc } = await choi({ ...sinh(HAT_XANH[0]), buoc: [{ lam: "buoc-khong-co" }] });
  assert.equal(vetBuoc, null, "không chạy hết thì không có vết để ai đem so");
  assert.deepEqual(loi, []);
  assert.match(hong, /\S/);
});

// Bấm trượt thì con trỏ còn ở ô đang gõ dở. Người gõ giả từng quên điều đó, gõ số sau nối vào số trước rồi đổ lỗi cho web.
test("nhập liệu: bấm hụt giữa lúc gõ dở thì số sau thay số trước, không gõ nối", async () => {
  const go = (so, phim = null) => ({ lam: "luot", tu: "12:gia", viec: [{ o: "12:gia", so, phim }] }), chuyen = (ngay) => ({ lam: "doi-ngay", dong: 16, ngay, tra: "chuyen" }), het = { lam: "mang", viec: "het" };
  const { loi, hut, hong, lenh, vetBuoc } = await choi({ phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: [chuyen("2026-08-20"), het, go("41040000"), chuyen("2026-08-23"), go("41070000", "Enter"), het] });
  assert.deepEqual([loi, hut, hong], [[], 1, null], "chuyến 16 đã sang tháng khác nên lần bấm thứ hai vào ngày của nó phải hụt");
  assert.deepEqual(vetBuoc.map((b) => [b.lam, b.hut]), [["doi-ngay", false], ["mang", false], ["luot", false], ["doi-ngay", true], ["luot", false], ["mang", false]], "vết nói đúng bước nào hụt");
  assert.deepEqual(lenh.filter((x) => x.duong === "trips/price").map((x) => x.than.unit_price_vnd), ["41070000"]);
});

// Gõ đè chỉ tha cho số còn nằm trong ô đang mở. Ở đây trang kéo con trỏ đi (v405) nên số gõ ở chuyến 14 đã rơi mất trước khi người gõ bấm lại ô đó:
// gõ số khác rồi Esc không được xóa dấu vết của số đã mất.
test("nhập liệu: số trang đã làm rơi vẫn là mất, dù sau đó gõ lại ở đúng ô đó rồi Esc", async () => {
  const buoc = [{ lam: "doi-ngay", dong: 12, ngay: "2026-08-20", tra: "chuyen" },
    { lam: "luot", tu: "13:gia", viec: [{ so: "41010000", o: "13:gia", phim: "Enter" }, { lam: "mang", viec: "het", thu: 0 }, { so: "41020000", o: "14:gia", phim: null }] },
    { lam: "luot", tu: "14:gia", viec: [{ so: "41080000", o: "14:gia", phim: null }] }, { lam: "esc" }];
  const { loi, hut, hong } = await choi({ phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc });
  assert.deepEqual([hong, hut, loi.map(({ loai, o, so }) => ({ loai, o, so }))], [null, 0, [{ loai: "MAT-IM", o: "14:gia", so: "41020000" }]]);
});

// v449 là câu báo có hiện rồi mất. Hoàn tác bị bỏ mà chưa hề có câu nào là lỗi khác (v445): người gõ không có cơ hội nào để biết.
// Đổi "người khác sửa" thành "chuyến mới" thì trang vẫn im như vậy, và từng bị vùng của v449 (Hoàn tác + chuyến mới) nhận vào.
test("nhập liệu: Hoàn tác bị bỏ im lặng không bị xếp vào v449, dù sổ đổi vì người khác sửa hay vì chuyến mới", { timeout: 60_000 }, async () => {
  const goc = docCa().find((c) => c.file === "v445-hoan-tac.json").chuoi, laNguoiKhac = (x) => x.lam === "nguoi-khac";
  const doi = goc.buoc.flatMap((b) => (b.viec?.some?.(laNguoiKhac) ? [{ ...b, viec: b.viec.filter((x) => !laNguoiKhac(x)) }, { ma: 100, lam: "chen", truoc: 15 }] : [b]));
  const xep = async (chuoi) => { const kq = await choi(chuoi); assert.deepEqual([kq.hong, kq.hut], [null, 0]); return [kq, await xepLoai(chuoi, kq.loi, docCa(), async (c) => doiChieu(await choi(c), kq))]; };
  for (const [chuoi, the] of [[goc, "v445"], [{ ...goc, buoc: doi }, null]]) {
    const [kq, ra] = await xep(chuoi);
    assert.equal(kq.vet.some((d) => /^màn nói: (?:Lệnh vừa bấm|Sổ vừa thay đổi)/.test(d)), false, "màn chưa từng nói gì về nút Hoàn tác");
    assert.deepEqual(ra.map((x) => [x.loi.loai, x.loi.o, x.the, x.chuaRo]), [["SO-CU-DE-MOI", "16:ngay", the, undefined]]);
  }
  const mat = docCa().find((c) => c.file === "v449-hoan-tac.json").chuoi, [, ra] = await xep(mat);
  assert.deepEqual(ra.map((x) => [x.loi.loai, x.the]), [["SO-CU-BAO-MAT", "v449"]], "đối chứng: câu báo có hiện rồi mất thì vẫn là v449");
});
