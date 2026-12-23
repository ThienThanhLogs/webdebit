// Hai bộ câu của trang đo việc Sổ khách (SK-001) phải ngang nhau, đáp án khớp sổ bịa, và phần chấm phân biệt được đúng với sai.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { dung } = require("./do-so-khach.js");
const { BO, HOM_NAY, SO_CHUYEN, taoSo, soNo, cauHoi, cham, moMayChu } = require("./do-so-khach-du-lieu.js");

const hai = ham => ["A", "B"].map(ham);
const thieuGia = so => so.trips.filter(t => t.is_missing_price);
const nay = HOM_NAY.slice(0, 7);

test("hai bộ cùng hình dạng, không chung tên, container hay số tiền phải tìm", () => {
  const dang = ten => {
    const so = taoSo(ten);
    return { chuyen: so.trips.length, thieu: thieuGia(so).length, thieuThangCu: thieuGia(so).filter(t => !t.month.startsWith(nay)).length, booking: Object.keys(so.booking).length,
      phieu: so.receipts.length, coPhiThangNay: so.trips.filter(t => t.month.startsWith(nay) && t.fee_lines.length).length,
      cau: cauHoi(ten).map(c => [c.ten, c.lam?.length ?? 0, c.hoi?.map(h => h.chon.length)]) };
  };
  assert.deepEqual(dang("A"), dang("B"));
  assert.equal(dang("A").chuyen, Object.values(SO_CHUYEN).reduce((s, n) => s + n, 0));
  const [contA, contB] = hai(ten => new Set(taoSo(ten).trips.map(t => t.container)));
  assert.equal([...contA].filter(c => contB.has(c)).length, 0);
  const soCua = bo => [bo.ten, ...bo.giaMoi, bo.phi.tien, bo.cu.gia, bo.thu.tien, bo.thu.ghi, bo.tra.tien, bo.tra.ngay, ...bo.phieu.map(p => p[1])];
  assert.deepEqual(soCua(BO.A).filter(x => soCua(BO.B).includes(x)), []);
  // Tháng phải mở thì khác nhau ở từng câu: nhớ tháng của lượt trước không giúp được lượt sau.
  assert.ok(BO.A.cu.thang !== BO.B.cu.thang && BO.A.tra.thang !== BO.B.tra.thang);
});

for (const ten of ["A", "B"]) {
  test(`bộ ${ten}: đề và đáp án khớp với sổ`, () => {
    const so = taoSo(ten), no = soNo(so), [docNo, goGia, goPhi, ghiPhieu, traPhieu, sotGia] = cauHoi(ten);
    const chuyen = id => so.trips.find(t => t.id === id), tong = xs => xs.reduce((s, x) => s + BigInt(x ?? 0), 0n);
    assert.equal(BigInt(no.total), tong(so.trips.map(t => t.amount_vnd)) - tong(so.receipts.map(p => p.amount_vnd)));
    assert.equal(docNo.hoi[0].dung.replace(/\D/g, ""), no.total);
    for (const h of [...docNo.hoi, ...traPhieu.hoi]) assert.equal(h.chon.filter(c => c === h.dung).length, 1);

    // Ba giá phải gõ: chuyến tháng này đang thiếu giá, đề nêu đúng container; đúng một chuyến có giá booking khác giá thật (bẫy nhận bừa số điền sẵn).
    for (const x of goGia.lam) assert.ok(chuyen(x.chuyen).is_missing_price && chuyen(x.chuyen).month.startsWith(nay) && goGia.de.includes(chuyen(x.chuyen).container));
    assert.equal(goGia.lam.filter(x => so.booking[x.chuyen].unit_price_vnd !== x.tien).length, 1);
    // Cột phí của câu gõ phụ phí phải đang hiện sẵn: bản cũ ẩn cột phí mà cả tháng không chuyến nào có.
    const phi = goPhi.lam[0];
    assert.ok(goPhi.de.includes(chuyen(phi.chuyen).container) && !chuyen(phi.chuyen).fee_lines.length);
    assert.ok(so.trips.some(t => t.month.startsWith(nay) && t.fee_lines.some(f => f.fee_type_id === phi.loai)));
    assert.equal(ghiPhieu.lam[0].ngay, HOM_NAY);
    assert.deepEqual(so.receipts.filter(p => p.amount_vnd === BO[ten].tra.tien).map(p => p.date), [BO[ten].tra.ngay]);
    assert.deepEqual(thieuGia(so).filter(t => !t.month.startsWith(nay)).map(t => t.id), sotGia.lam.map(x => x.chuyen));
  });
}

test("chấm: đúng, sai rồi tự sửa, thiếu, thừa, ghi trùng phiếu; mỗi lần ghi sai nói sai kiểu nào", () => {
  const [docNo, goGia, , ghiPhieu] = cauHoi("A"), [mot, haiGia, ba] = goGia.lam, phieu = { ...ghiPhieu.lam[0], ghi: "unc  2231" };
  assert.deepEqual(cham(goGia, [ba, mot, haiGia]), { dung: true, ghiSai: [] });
  assert.deepEqual(cham(goGia, [{ ...mot, tien: "1" }, mot, haiGia, ba]), { dung: true, ghiSai: ["sai số tiền"] });
  assert.deepEqual(cham(goGia, [mot, haiGia, { ...ba, tien: "1" }]), { dung: false, ghiSai: ["sai số tiền"] });
  assert.deepEqual(cham(goGia, [mot, haiGia]), { dung: false, ghiSai: [] });
  assert.deepEqual(cham(goGia, [mot, haiGia, ba, { ...ba, chuyen: 1 }]), { dung: false, ghiSai: ["nhầm chỗ"] });
  // Bấm Enter ở cả ba ô, nhận luôn số điền sẵn: chỉ chuyến có giá booking khác giá thật là sai, và phải gọi đúng tên lỗi đó.
  assert.deepEqual(cham(goGia, goGia.lam.map(x => ({ ...x, tien: goGia.dienSan[x.chuyen] }))), { dung: false, ghiSai: ["nhận luôn giá booking điền sẵn"] });
  assert.deepEqual(cham(ghiPhieu, [phieu]), { dung: true, ghiSai: [] });
  assert.deepEqual(cham(ghiPhieu, [{ ...phieu, ngay: "2026-12-22" }]), { dung: false, ghiSai: ["sai ngày"] });
  assert.equal(cham(ghiPhieu, [phieu, phieu]).dung, false);
  assert.deepEqual(cham(ghiPhieu, [{ ...phieu, ghi: null }]), { dung: false, ghiSai: ["sai nội dung"] });
  assert.equal(cham(docNo, [], docNo.hoi.map(h => h.dung)).dung, true);
  assert.equal(cham(docNo, [], [docNo.hoi[0].dung, "Đủ rồi, báo được"]).dung, false);
});

test("máy chủ giả: gõ giá thì nợ tăng đúng Thành tiền của chuyến, giá booking của chuyến đó hết hiện", () => {
  const duong = new Map(), ghi = [];
  moMayChu({ on: (cach, noi, ham) => duong.set(`${cach} ${noi}`, ham), fail: (...a) => new Error(a.join(" ")) }, "A", x => ghi.push(x));
  const doc = () => JSON.parse(JSON.stringify(duong.get("GET /api/v7/ledger")())), truoc = doc(), x = cauHoi("A")[1].lam[0];
  duong.get("POST /api/v7/trips/price")({ trip_id: x.chuyen, unit_price_vnd: x.tien });
  const sau = doc(), chuyen = sau.trips.find(t => t.id === x.chuyen);
  assert.equal(BigInt(sau.total_outstanding_vnd) - BigInt(truoc.total_outstanding_vnd), BigInt(chuyen.amount_vnd));
  assert.ok(truoc.sheet_sync.booking_prices[x.chuyen] && !sau.sheet_sync.booking_prices[x.chuyen]);
  assert.deepEqual(ghi, [x]);
});

test("dựng một file: đủ hai bản màn, không dấu BOM, chữ của màn không làm đứt thẻ script", () => {
  const html = dung({ cu: null, moi: null });   // null = file trong worktree: CI chép cạn, không có commit của bản cũ
  assert.equal(html.match(/<script/g).length, 3);
  const trang = JSON.parse(html.match(/window\.__TRANG = (\{.*\});<\/script>/)[1]);
  for (const ban of ["cu", "moi"]) assert.match(trang[ban], /^<!doctype html>/i);
  assert.match(trang.ma.cu, /^[0-9a-f]{8,}/);
});
