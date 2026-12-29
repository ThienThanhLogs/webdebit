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
const { test } = require("./shared-browser.js");

const BO = path.join(__dirname, "../../scripts/kiem-nhap-lieu");
const { docCa, soVoiMong } = require(path.join(BO, "ca.js"));
const { choi } = require(path.join(BO, "nguoi-go.js"));
const { sinh, ke, mauSo } = require(path.join(BO, "chuoi.js"));
const { HAT_XANH } = require(path.join(BO, "nhanh.js"));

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

test(`nhập liệu: ${HAT_XANH.length} chuỗi hỗn hợp chạy đúng hết`, { timeout: 120_000 }, async () => {
  for (const hat of HAT_XANH) {
    const chuoi = sinh(hat), { loi, hut, hong } = await choi(chuoi);
    assert.equal(hong, null, `bộ kiểm hỏng ở hạt ${hat}, chưa kết luận gì về web`);
    assert.equal(hut, 0, `bấm hụt ở hạt ${hat}, chưa kiểm đủ chuỗi`);
    assert.deepEqual(loi.map((x) => x.ke), [], `lỗi mới, hạt ${hat}:\n${keHet(chuoi)}`);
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
