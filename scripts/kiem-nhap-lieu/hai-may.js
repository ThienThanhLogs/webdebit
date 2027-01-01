// Hai người cùng mở một sổ (NHAP-LIEU-01 (12), specs/so-khach-loi-nhap.md mục 10). Hai lõi riêng, một máy chủ giả, mạng do ca thử tự đẩy từng gói.
// Chạy với mô hình lẫn lõi thật: `tao` trả { s, on, pump, shown } như taoLoi, `cot` là tên cột giá.

"use strict";

const assert = require("node:assert/strict");

const khoa = (o) => `${o.row}|${o.col}`;
const THANG = [["11", "T1"], ["12", "T1"], ["13", "T1"], ["14", "T1"], ["15", "T1"], ["21", "T2"], ["22", "T2"]];

/** Máy chủ giả: xử lý từng lệnh một như lúc đang giữ khóa dòng sổ. `ghi` là mọi lần ghi thật. Lệnh quên khai tháng hay số đã thấy thì nó ghi luôn, để ca thử bắt. */
function taoMayChu(cot, dau = {}) {
  const S = { version: 1, thang: new Map(THANG), cells: new Map(THANG.map(([r]) => [`${r}|${cot}`, dau[r] ?? null])), khoa: new Set(), matQuyen: new Set(), daGhi: new Map(), ghi: [] };
  return Object.assign(S, {
    so: (row) => S.cells.get(`${row}|${cot}`),
    chup: () => [S.version, new Map(S.cells), [...S.thang.keys()], new Map(S.thang)],
    xoa(row) { S.version += 1; S.thang.delete(row); },
    chuyen(row, thang) { S.version += 1; S.thang.set(row, thang); },
    xuLy(ai, m) {
      const tu = (code) => ({ ok: false, code }), k = khoa(m.addr), thang = S.thang.get(m.addr.row);
      if (S.matQuyen.has(ai)) return tu("FORBIDDEN");
      if (S.daGhi.has(m.id)) return S.daGhi.get(m.id);
      if (!thang) return tu("ROW_GONE");
      if (m.thang && m.thang !== thang) return tu("ROW_MOVED");
      if (S.khoa.has(thang)) return tu("MONTH_LOCKED");
      if (!m.blind && S.cells.get(k) !== m.saw) return tu("CELL_CHANGED");
      S.version += 1;
      S.ghi.push({ ai, row: m.addr.row, so: m.value, truoc: m.saw });
      S.cells.set(k, m.value);
      S.daGhi.set(m.id, { ok: true, version: S.version });
      return S.daGhi.get(m.id);
    },
  });
}

/** Một trang đang mở sổ. `ten` để khóa lệnh của hai người không trùng nhau. */
function moTrang(tao, cot, mayChu, ten) {
  const [version, cells, order, thang] = mayChu.chup(), { s, on, pump, shown } = tao({ order, cells, version, thang, hoi: () => null });
  const p = {
    s, on, shown,
    go(row, so) { on.click({ row, col: cot }); for (const chu of so) on.digit(chu); },
    nhap(row, so) { p.go(row, so); on.enter(); },
    // Lệnh rời trang; null khi không có gì được gửi. Kết quả của máy chủ nằm trong gói, chưa về tới trang.
    di(m = pump()) { return m && { id: m.id, row: m.addr.row, so: m.value, dap: mayChu.xuLy(ten, { ...m, id: `${ten}:${m.id}` }) }; },
    ve: (goi) => on.reply(goi.id, goi.dap),
    mat: (goi) => on.reply(goi.id, { lost: true }),
    chup: () => mayChu.chup(),
    nhanSo: (chup = mayChu.chup()) => on.snapshot(...chup),
    // Chạy tới khi trang không còn gì để gửi. Trả các chuyến đã gửi, theo thứ tự.
    het() { const ra = []; for (let g = p.di(); g; g = p.di()) { ra.push(g.row); p.ve(g); if (ra.length > 50) throw new Error("gửi mãi không dừng"); } return ra; },
    get xungDot() { return s.notices.filter((x) => x.kind === "xung-dot").map((x) => ({ row: x.addr.row, so: x.value, id: x.id })); },
    get khay() { return s.notices.filter((x) => x.kind === "chua-vao-o").map((x) => `${x.value} từ ${x.tu?.row ?? "chưa có ô"}`); },
  };
  return p;
}

const lanGhi = (mayChu, ai) => mayChu.ghi.filter((x) => x.ai === ai).map((x) => `${x.row}=${x.so}`);

// Mỗi ca chạy với mọi lõi: mô hình ở test-nhap-lieu-kiem.js, lõi thật ở bài thử của nó.
const CA = {
  "ô xung đột đứng lại, ba ô độc lập lưu đúng một lần, số của đồng nghiệp còn nguyên"(tao, cot) {
    const S = taoMayChu(cot), a = moTrang(tao, cot, S, "A"), b = moTrang(tao, cot, S, "B");
    b.nhap("12", "2000000");
    b.het();
    for (const [row, so] of [["11", "1500001"], ["12", "1600001"], ["13", "1700001"], ["14", "1800001"]]) a.nhap(row, so);
    a.het();
    assert.deepEqual(lanGhi(S, "A"), ["11=1500001", "13=1700001", "14=1800001"]);
    assert.equal(S.so("12"), "2000000");
    assert.deepEqual(a.xungDot.map((x) => [x.row, x.so]), [["12", "1600001"]], "số của mình phải còn, ở đúng ô");
    a.nhanSo();
    assert.equal(a.shown({ row: "12", col: cot }), "2000000", "màn phải có số hiện tại của đồng nghiệp");
    assert.equal(a.xungDot.length, 1);
    assert.deepEqual([a.het(), S.ghi.length], [[], 4], "không tự gửi lại");
  },
  "ghi số của tôi: máy chủ vẫn so lại, đồng nghiệp vừa sửa thêm lần nữa thì lại đứng lại"(tao, cot) {
    const S = taoMayChu(cot), a = moTrang(tao, cot, S, "A"), b = moTrang(tao, cot, S, "B");
    b.nhap("12", "2000000");
    b.het();
    a.nhap("12", "1600001");
    a.het();
    a.on.mine(a.xungDot[0].id);
    assert.deepEqual(a.het(), [], "chưa thấy số của đồng nghiệp thì chưa có gì để đồng ý ghi đè");
    a.nhanSo();
    b.nhap("12", "2100000");
    b.het();
    a.on.mine(a.xungDot[0].id);
    assert.deepEqual(a.het(), ["12"]);
    assert.deepEqual([S.so("12"), a.xungDot.map((x) => x.so)], ["2100000", ["1600001"]]);
    a.nhanSo();
    a.on.mine(a.xungDot[0].id);
    a.het();
    assert.deepEqual([S.so("12"), a.xungDot, lanGhi(S, "A")], ["1600001", [], ["12=1600001"]]);
    assert.equal(S.ghi.at(-1).truoc, "2100000", "ghi đè đúng số người dùng đã thấy lúc bấm");
  },
  "giữ số của đồng nghiệp: cảnh báo hết, không lệnh nào được gửi"(tao, cot) {
    const S = taoMayChu(cot), a = moTrang(tao, cot, S, "A"), b = moTrang(tao, cot, S, "B");
    b.nhap("12", "2000000");
    b.het();
    a.nhap("12", "1600001");
    a.het();
    a.on.dismiss(a.xungDot[0].id);
    a.nhanSo();
    assert.deepEqual([a.xungDot, a.het(), S.so("12")], [[], [], "2000000"]);
  },
  "hai người gửi cùng lúc vào một ô: người tới trước được ghi, người sau giữ số và thấy số kia"(tao, cot) {
    const S = taoMayChu(cot), a = moTrang(tao, cot, S, "A"), b = moTrang(tao, cot, S, "B");
    a.nhap("13", "1700001");
    b.nhap("13", "1900001");
    const cuaB = b.di(), cuaA = a.di();
    a.ve(cuaA);
    b.ve(cuaB);
    a.nhanSo();
    assert.deepEqual([S.so("13"), a.shown({ row: "13", col: cot }), a.xungDot.map((x) => x.so), b.xungDot], ["1900001", "1900001", ["1700001"], []]);
  },
  "trả lời muộn, trả lời hai lần, bản sổ cũ tới sau: không mất số đang gõ, không xóa cảnh báo, không ghi thêm"(tao, cot) {
    const S = taoMayChu(cot), a = moTrang(tao, cot, S, "A"), b = moTrang(tao, cot, S, "B"), cu = a.chup();
    b.nhap("12", "2000000");
    b.het();
    a.nhap("11", "1500001");
    a.nhap("12", "1600001");
    a.nhap("13", "1700001");
    const mot = a.di();
    a.ve(mot);
    const hai = a.di();
    a.ve(hai);
    a.nhanSo();
    const ba = a.di();
    a.go("14", "18");
    a.mat(ba);
    const canhBao = () => assert.deepEqual([a.xungDot.map((x) => [x.row, x.so]), a.s.draft?.text], [[["12", "1600001"]], "18"]);
    canhBao();
    const lai = a.di(a.on.retry());
    a.ve(lai);
    canhBao();
    for (const goi of [ba, mot, hai, lai]) { a.ve(goi); canhBao(); }
    a.on.snapshot(...cu);
    canhBao();
    assert.equal(a.shown({ row: "12", col: cot }), "2000000", "bản sổ cũ không được che số của đồng nghiệp");
    for (const chu of "00001") a.on.digit(chu);
    a.on.enter();
    a.het();
    assert.deepEqual(lanGhi(S, "A"), ["11=1500001", "13=1700001", "14=1800001"]);
    assert.equal(a.xungDot.length, 1);
  },
  "chuyến bị xóa hay chuyển tháng: số của nó về khay kèm chỗ cũ, chuyến khác lưu tiếp"(tao, cot) {
    for (const [doi, biet] of [["xoa", false], ["xoa", true], ["chuyen", false], ["chuyen", true]]) {
      const S = taoMayChu(cot), a = moTrang(tao, cot, S, "A"), ke = `${doi}, trang ${biet ? "đã" : "chưa"} biết`;
      for (const [row, so] of [["11", "1500001"], ["12", "1600001"], ["13", "1700001"]]) a.nhap(row, so);
      S[doi]("12", "T2");
      if (biet) a.nhanSo();
      const daGui = a.het();
      assert.deepEqual(daGui, biet ? ["11", "13"] : ["11", "12", "13"], ke);
      assert.deepEqual(lanGhi(S, "A"), ["11=1500001", "13=1700001"], ke);
      assert.deepEqual([S.so("12"), a.khay, a.xungDot], [null, ["1600001 từ 12"], []], ke);
      a.nhanSo();
      a.on.click({ row: "15", col: cot });
      a.on.enter();
      assert.deepEqual([a.het(), a.khay], [[], ["1600001 từ 12"]], `${ke}: bấm một ô không được kéo số này vào`);
      const dich = doi === "xoa" ? "14" : "12";   // chuyến chuyển tháng thì vẫn được chọn lại chính nó, sau khi đã biết
      a.on.click({ row: dich, col: cot });
      a.on.pick("1600001");
      assert.deepEqual(a.het(), [], `${ke}: chưa Enter thì chưa gửi`);
      a.on.enter();
      a.het();
      assert.deepEqual([S.so(dich), a.khay], ["1600001", []], ke);
    }
  },
  "khóa tháng: chỉ tháng đó dừng, mở khóa rồi cũng chờ người dùng bấm, mỗi số ghi một lần"(tao, cot) {
    const S = taoMayChu(cot), a = moTrang(tao, cot, S, "A");
    for (const [row, so] of [["11", "1500001"], ["21", "2100001"], ["12", "1600001"], ["22", "2200001"]]) a.nhap(row, so);
    S.khoa.add("T1");
    assert.deepEqual(a.het(), ["11", "21", "22"], "số thứ hai của tháng khóa không được gửi thử");
    assert.deepEqual(lanGhi(S, "A"), ["21=2100001", "22=2200001"]);
    S.khoa.clear();
    a.nhanSo();
    assert.deepEqual([a.het(), a.shown({ row: "11", col: cot })], [[], "1500001"]);
    a.on.resume("T1");
    a.het();
    assert.deepEqual(lanGhi(S, "A").slice(2), ["11=1500001", "12=1600001"]);
  },
  "mất quyền: cả sổ dừng, không mất số nào, người khác vẫn làm; có quyền lại thì bấm mới gửi"(tao, cot) {
    const S = taoMayChu(cot), a = moTrang(tao, cot, S, "A"), b = moTrang(tao, cot, S, "B");
    a.nhap("11", "1500001");
    a.nhap("21", "2100001");
    S.matQuyen.add("A");
    assert.deepEqual(a.het(), ["11"]);
    b.nhap("21", "2900001");
    b.het();
    S.matQuyen.clear();
    a.nhanSo();
    assert.deepEqual(a.het(), []);
    a.on.resume();
    a.het();
    assert.deepEqual([lanGhi(S, "A"), S.so("21"), a.xungDot.map((x) => x.so)], [["11=1500001"], "2900001", ["2100001"]], "gửi tiếp vẫn phải so số đã thấy");
  },
};

module.exports = { taoMayChu, moTrang, lanGhi, CA };
