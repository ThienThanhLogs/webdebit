// Kiểm chính bộ kiểm nhập liệu (scripts/kiem-nhap-lieu/, specs/kiem-nhap-lieu.md), không cần trình duyệt:
// mô hình lõi giữ đủ bất biến và bắt được lỗi cài, tờ giấy phân biệt đúng/sai, phát lại xác định, rút gọn, và baseline không che lỗi mới.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const BO = path.join(__dirname, "../../scripts/kiem-nhap-lieu");
const { toGiay, LUAT } = require(path.join(BO, "to-giay.js"));
const { sinh, rutGon, boThu, ghiHut, dauHieu, mauSo, nhoHon, NHOM, doPhu, kePhu } = require(path.join(BO, "chuoi.js"));
const { docCa, soVoiMong, vungCua, boMoiThe, xepLoai, cungLoi, doiChieu } = require(path.join(BO, "ca.js"));
const { chayNhanh, HAT_XANH, SEED_CO_DINH } = require(path.join(BO, "nhanh.js"));
const { LOI_CAI, taoLoi } = require(path.join(BO, "mo-hinh.js"));
const { chayChuoi, ViPham } = require(path.join(BO, "thu-mo-hinh.js"));
const dotBien = require(path.join(BO, "dot-bien.js"));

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
  ["câu báo chưa lưu nêu sai ô", ["I4"], (loi, on, s) => { const cu = on.reply; on.reply = (...x) => { const n = s.notices.length; cu(...x); for (const t of s.notices.slice(n)) t.addr = { ...t.addr, row: kia(t.addr.row) }; }; }],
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

test("tờ giấy và bộ sinh không nạp mã nào của web", () => {
  for (const file of ["to-giay.js", "chuoi.js", "mo-hinh.js"]) assert.doesNotMatch(fs.readFileSync(path.join(BO, file), "utf8"), /\brequire\s*\(|\bimport\b/, file);
  assert.doesNotMatch(fs.readFileSync(path.join(BO, "thu-mo-hinh.js"), "utf8"), /require\((?!"\.\/(mo-hinh|chuoi)\.js"\))/);
});

// Mỗi loại lỗi một tình huống nhỏ viết tay, kèm tình huống sát bên mà đúng: tờ giấy phải đỏ ở cái đầu, im ở cái sau.
const A = "11:gia", B = "12:gia";
function ket({ lam, so, man = so, cau = [], daNoi = cau, mo = [], ten, cho = {}, congDon = false }) {
  const g = toGiay();
  lam(g);
  g.nghe([daNoi].flat());
  g.xet({ so: (o) => so[o] ?? [], man: Object.entries(man).map(([o, hien]) => [o, { hien, cho: false, ...cho }]), cau: [cau].flat(), dangMo: mo, ten, congDon: () => congDon });
  return [...new Set(g.loi.map((x) => x.loai))].sort();
}
const goVao = (o, so, vao = o, truoc = ["1000"]) => (g) => { g.dinhGo(o, so, ["1000"]); g.trangGhi(vao, truoc, [so]); };
const goDe = (g, o, truoc, sau) => { g.dinhGo(o, truoc, ["1000"]); g.goDe(o, truoc); g.dinhGo(o, sau, ["1000"]); };
const XE = (o) => `XE-${o.split(":")[0]}`, RA_NGAY = "11:ngay";
const daXoa = (...o) => (g) => { for (const x of o) g.dinhXoa(x, []); g.dinhGo(A, "41010000"); };
const doiRoiHoanTac = (g, moi) => { g.dinhGo(RA_NGAY, moi, [], { nut: true }); g.trangGhi(RA_NGAY, ["2026-09-20"], [moi]); g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); g.trangGhi(RA_NGAY, [moi], ["2026-09-20"]); };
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
  ["câu của lượt dán trước không đỡ cho lượt dán im lặng sau", ["MAT-IM"], { lam: (g) => { g.dinhGo(B, "41020000", [], { cum: 1 }); g.nghe(["Các số vừa dán chưa ghi vì sổ vừa đổi."]); g.nghe([]); g.trangGhi(B, ["1000"], ["41020000"]); g.dinhGo(A, "41010000", [], { cum: 2 }); }, so: { [A]: ["1000"], [B]: ["41020000"] } }],
  ["Hoàn tác lần hai bị nút từ chối vì ngày đã đổi thêm", [], { lam: (g) => { doiRoiHoanTac(g, "2026-08-21"); g.dinhGo(RA_NGAY, "2026-08-22", [], { nut: true }); g.trangGhi(RA_NGAY, ["2026-09-20"], ["2026-08-22"]); g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); g.tuBo(RA_NGAY, "2026-09-20"); }, so: { [RA_NGAY]: ["2026-08-22"] } }],
  ["nút nói chưa hoàn tác gì mà vẫn ghi, làm mất ngày vừa đổi", ["GHI-SO-BO", "MAT-IM"], { lam: (g) => { g.dinhGo(RA_NGAY, "2026-08-22", [], { nut: true }); g.trangGhi(RA_NGAY, ["2026-09-01"], ["2026-08-22"]); g.dinhGo(RA_NGAY, "2026-09-20", [], { nut: true }); g.tuBo(RA_NGAY, "2026-09-20"); g.trangGhi(RA_NGAY, ["2026-08-22"], ["2026-09-20"]); }, so: { [RA_NGAY]: ["2026-09-20"] } }],
  ["bấm Hoàn tác một lần mà ghi hai lần", ["GHI-HAI-LAN"], { lam: (g) => { g.dinhGo("11:ngay", "2026-09-20", [], { nut: true }); for (const x of [1, 2]) g.trangGhi("11:ngay", [`2026-08-0${x}`], ["2026-09-20"]); }, so: { "11:ngay": ["2026-09-20"] } }],
  ["đã bỏ bằng Esc mà vẫn vào sổ", ["GHI-SO-BO"], { lam: (g) => { g.dinhGo(A, "41010000", ["1000"]); g.tuBo(A, "41010000"); g.trangGhi(A, ["1000"], ["41010000"]); }, so: { [A]: ["41010000"] } }],
  ["không vào sổ mà màn nói đã lưu", ["BAO-DA-LUU"], { lam: (g) => g.dinhGo(A, "41010000"), so: { [A]: ["1000"] }, cau: "Đã lưu Đơn giá (41.010.000 đ)" }],
  ["vào sổ và màn nói đã lưu", [], { lam: goVao(A, "41010000"), so: { [A]: ["41010000"] }, cau: "Đã lưu Đơn giá (41.010.000 đ)" }],
  ["dán dừng giữa chừng, màn đếm đúng", [], { lam: DAN([A, "41010000"]), so: { [A]: ["41010000"], [B]: ["1000"] }, cau: "Ghi được 1/2 giá rồi dừng: sổ vừa đổi." }],
  ["dán dừng giữa chừng, màn đếm thừa", ["BAO-DA-LUU", "MAT-IM"], { lam: DAN([A, "41010000"]), so: { [A]: ["41010000"], [B]: ["1000"] }, cau: "Ghi được 2/2 giá rồi dừng: sổ vừa đổi." }],
  ["dán dừng giữa chừng, màn đếm thiếu", ["BAO-SAI", "MAT-IM"], { lam: DAN([A, "41010000"]), so: { [A]: ["41010000"], [B]: ["1000"] }, cau: "Ghi được 0/2 giá rồi dừng: sổ vừa đổi." }],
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

test("baseline: mỗi ca khai đủ, lỗi đã sửa thì không còn vùng nào được bỏ qua", () => {
  const ds = docCa();
  assert.ok(ds.length >= 10);
  for (const ca of ds) {
    assert.ok(ca.ten && ca.chuoi?.buoc?.length, ca.file);
    for (const m of ca.mong) assert.ok(m.loai in LUAT, `${ca.file}: ${m.loai}`);
    if (ca.banGoc) assert.ok(ca.nguon?.ci && ca.nguon.hat === ca.chuoi.hat && /^[0-9a-f]{40}$/.test(ca.nguon.banMa), `${ca.file}: chuỗi gốc phải nói lấy ở lượt CI nào`);
    if (ca.nguon?.chuoiDayDu) assert.equal(ds.find((x) => x.file === ca.nguon.chuoiDayDu)?.banGoc?.hat, ca.chuoi.hat, `${ca.file}: phải còn chuỗi đầy đủ của cùng seed`);
    if (ca.mongGoc) assert.ok(ca.banGoc && ca.mong.length && ca.mongGoc.length > ca.mong.length && !soVoiMong(ca.mongGoc, ca.mong).het.length, `${ca.file}: mongGoc phải giữ nguyên mọi lỗi của mong, chỉ được thêm`);
    if (ca.chuaBaseline) assert.ok(!ca.banGoc && ca.nguon?.hat === ca.chuaBaseline.chuoi?.hat && ca.chuaBaseline.vi && ca.chuaBaseline.gap.length, `${ca.file}: chuỗi chưa ổn định thì nói vì sao và không được làm banGoc`);
    if (!ca.mong.length) assert.deepEqual(ca.vung, [], `${ca.file}: hết lỗi thì vung phải rỗng, không thì lỗi quay lại sẽ bị bỏ qua`);
    for (const v of ca.vung) assert.ok(v.loai?.length && v.loai.every((x) => x in LUAT), `${ca.file}: vùng phải nêu đúng loại lỗi, không thì nó che mọi lỗi`);
    if (ca.mong.length) assert.ok(ca.mong.some((m) => ca.vung.some((v) => v.loai.includes(m.loai))), `${ca.file}: vùng không khớp lỗi nào đã khai`);
  }
});

// PR chạy đúng một bộ đã biết; seed mới chỉ ở lượt đêm và chạy tay. Lẫn hai thứ thì PR đỏ vì lỗi có sẵn của web, không phải vì chính nó.
test("seed cố định: mỗi seed một dòng, lỗi khai đủ thẻ, loại, ô, số", () => {
  const hat = SEED_CO_DINH.map((x) => x.hat);
  assert.ok(hat.length >= 10);
  assert.equal(new Set([...hat, ...HAT_XANH]).size, hat.length + HAT_XANH.length, "seed không lặp");
  const the = new Set(docCa().map((c) => c.the));
  for (const { hat: h, mong } of SEED_CO_DINH) {
    assert.ok(mong.every((m) => the.has(m.the)), `hạt ${h}: thẻ không có trong ca/`);
    assert.ok(Number.isInteger(h) && mong.length, `hạt ${h}: chạy đúng hết thì để ở HAT_XANH`);
    for (const m of mong) assert.ok(m.the && m.loai in LUAT && /^\d+:[a-z]+$/.test(m.o) && m.so, `hạt ${h}: ${JSON.stringify(m)}`);
  }
});

test("workflow: PR không tìm bằng seed mới, lượt đêm và chạy tay thì có, đỏ là đỏ", () => {
  const yml = fs.readFileSync(path.join(__dirname, "../../.github/workflows/nhap-lieu-dem.yml"), "utf8"), buoc = yml.split(/\n(?= {6}- )/).slice(1);
  const voi = (chu) => { const ra = buoc.filter((b) => b.includes(chu)); assert.equal(ra.length, 1, chu); return ra[0]; };
  assert.match(voi("chay.js --phut"), /\n {8}if: \$\{\{ !cancelled\(\) && github\.event_name != 'pull_request' \}\}\n/);
  assert.match(voi("actions/upload-artifact"), /\n {8}if: \$\{\{ always\(\) && github\.event_name != 'pull_request' \}\}\n/);
  assert.doesNotMatch(voi("dot-bien.js"), /\n {8}if:/);
  assert.match(yml, /\n {2}schedule:\n/);
  assert.match(yml, /\n {2}workflow_dispatch:\n/);
  // Lệnh phải đúng nguyên dòng: thêm "|| true", ghi cứng seed hay bỏ --ra đều làm mất ý nghĩa của lượt tìm mà job vẫn xanh.
  const dong = (chu) => assert.ok(yml.split("\n").includes(chu), chu.trim());
  dong("      HAT: ${{ inputs.seed != 0 && inputs.seed || github.run_number }}");
  dong("      PHUT: ${{ inputs.minutes || 15 }}");
  dong("    - cron: '10 20 * * *'   # 03:10 giờ Việt Nam, sau Flaky nightly");
  dong("        run: node scripts/kiem-nhap-lieu/dot-bien.js");
  dong('        run: node scripts/kiem-nhap-lieu/chay.js --phut "$PHUT" --hat "$HAT" --ra "$RUNNER_TEMP/loi-moi" --json "$RUNNER_TEMP/loi-moi/tong-ket.json"');
  dong("          path: ${{ runner.temp }}/loi-moi");
  assert.doesNotMatch(yml, /\n {4}if:/, "job không có điều kiện riêng");
  assert.doesNotMatch(yml, /continue-on-error/);
  // Tìm xong còn rút gọn tối đa 10 phút; chạm hạn của bước thì mất tổng kết.
  const phut = /\n {8}options: \[(.+)\]\n/.exec(yml)[1].split(",").map((x) => Number(x.replaceAll("'", "")));
  assert.ok(phut.length && Math.max(...phut) + 10 < Number(/\n {8}timeout-minutes: (\d+)\n/.exec(voi("chay.js --phut"))[1]));
});

const xong = (loi) => ({ trangThai: "xong", loi });

test("lỗi chỉ thuộc thẻ cũ khi bỏ đúng thao tác của thẻ đó thì lỗi hết", async () => {
  const chuoi = { phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: [{ lam: "chen", truoc: 13 }, { lam: "esc" }] };
  const ds = [{ the: "cu", vung: [{ co: ["chen"], loai: ["SAI-O"], o: ["gia"] }] }], loi = { loai: "SAI-O", o: "13:gia" };
  const coChen = (c) => c.buoc.some((b) => b.lam === "chen"), canChen = async (c) => xong(coChen(c) ? [loi] : []);
  assert.equal((await vungCua(chuoi, loi, ds, canChen))?.ca.the, "cu");
  assert.equal(await vungCua(chuoi, loi, ds, async () => xong([loi])), undefined, "bỏ chen mà lỗi vẫn còn: lỗi khác");
  assert.equal(await vungCua(chuoi, { loai: "MAT-IM", o: "13:gia" }, ds, canChen), undefined, "khác loại");
  assert.equal(await vungCua(chuoi, { loai: "SAI-O", o: "13:phi" }, ds, canChen), undefined, "khác cột");
});

test("v405 là lỗi của việc chuyển tháng: chọn Giữ ngày cũ thì không nhận", async () => {
  const ds = docCa().filter((c) => c.the === "v405"), het = async () => ({ trangThai: "xong", loi: [] });
  assert.equal(ds.length, 2);
  for (const ca of ds) {
    const loi = ca.mong[0], giu = { ...ca.chuoi, buoc: ca.chuoi.buoc.map((b) => (b.lam === "doi-ngay" ? { ...b, tra: "giu" } : b)) };
    assert.equal((await vungCua(ca.chuoi, loi, [ca], het))?.ca.the, "v405");
    assert.equal(await vungCua(giu, loi, [ca], het), undefined);
  }
});

test("bỏ thao tác của thẻ cũ mà số vẫn mất, chỉ khác là hết câu báo, thì chưa phải là hết lỗi", async () => {
  const chuoi = { phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: [{ lam: "chen", truoc: 13 }, { lam: "esc" }] };
  const [baoMat, im] = ["SO-CU-BAO-MAT", "SO-CU-DE-MOI"].map((loai) => ({ loai, o: "16:ngay", so: "2026-09-20" }));
  for (const [loi, con] of [[baoMat, im], [im, baoMat]]) {
    const ds = [{ the: "cu", vung: [{ co: ["chen"], loai: [loi.loai], o: ["ngay"] }] }];
    assert.equal((await vungCua(chuoi, loi, ds, async () => xong([])))?.ca.the, "cu", "đối chứng: hết hẳn thì là thẻ cũ");
    assert.equal(await vungCua(chuoi, loi, ds, async () => xong([con])), undefined, `${loi.loai} thành ${con.loai}`);
  }
});

// Bỏ thao tác của thẻ cũ hay kéo theo đổi tên lỗi: số gõ trước không còn thì SO-CU-DE-MOI thành MAT-IM, dù vẫn đúng số đó mất ở đúng ô đó.
// Theo tên thì tưởng là hết, và một lỗi chưa ai khai bị gán cho thẻ cũ: chỉ đếm, không đỏ, không để lại gì.
test("cùng một số vẫn mất ở cùng ô thì chưa hết lỗi, dù lỗi đổi tên", async () => {
  const ds = docCa(), o = "11:gia", Y = "41020000", go = (so, noi = o, phim = "Enter") => ({ so, o: noi, phim });
  const dung = (buoc) => ({ phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: buoc.map((b, ma) => ({ ma, ...b })) });
  const dan = dung([{ lam: "dan", tu: o, so: ["41010000"] }, { lam: "luot", tu: o, viec: [go(Y)] }]);
  const hang = dung([{ lam: "luot", tu: o, viec: [go("41010000", o, "Tab"), go("301000", "11:phi")] }, { lam: "luot", tu: "11:phi", viec: [go("302000", "11:phi")] }]);
  const loi = (loai, so = Y, noi = o) => ({ loai, o: noi, so }), the = async (chuoi, cacLoi, con) => (await xepLoai(chuoi, cacLoi, ds, async () => xong(con))).map((x) => x.the);
  for (const [chuoi, truoc, ten] of [[dan, loi("SO-CU-DE-MOI"), "v415"], [hang, loi("SO-CU-DE-MOI", "302000", "11:phi"), "v418"], [hang, loi("MAT-IM", "302000", "11:phi"), "v418"]]) {
    assert.deepEqual(await the(chuoi, [truoc], []), [ten], "đối chứng: hết hẳn thì là thẻ cũ");
    assert.deepEqual(await the(chuoi, [truoc], [loi("MAT-IM", "49990000", "15:ngay")]), [ten], "đối chứng: một mất mát khác không nói gì về số này");
    for (const loai of ["MAT-IM", "BAO-ROI-MAT", "SO-CU-DE-MOI", "SO-CU-BAO-MAT", "BAO-DA-LUU"]) assert.deepEqual(await the(chuoi, [truoc], [{ ...truoc, loai }]), [null], `${ten}: ${truoc.loai} thành ${loai}`);
  }
  assert.deepEqual(await the(hang, [loi("SAI-O", "302000", "12:phi")], [loi("MAT-IM", "302000", "11:phi")]), [null], "số vào nhầm ô, bỏ thẻ cũ thì mất hẳn: vẫn chưa về đúng ô");
  assert.deepEqual(await the(dan, [loi("SO-CU-DE-MOI"), loi("SO-CU-DE-MOI", "41050000", "14:gia")], [loi("MAT-IM", "41050000", "14:gia")]), [null], "lỗi đầu hết không che lỗi cùng kiểu đứng sau");
  const chung = await boMoiThe(dan, loi("SO-CU-DE-MOI"), ds, [], async () => xong([loi("MAT-IM")]));
  assert.deepEqual(chung.con, loi("MAT-IM"), "bỏ nhiều thẻ một lúc cũng theo đúng số đó");
  // Seed 4111: một số rơi vào cột phí khác (không thẻ nào khai) và mất ở ô giá (v417, v418 đều khai). Bỏ cả hai thẻ thì hết.
  const chen = dung([{ lam: "chen", truoc: 12 }, { lam: "luot", tu: o, viec: [go("41010000", o, "Tab"), go("301000", "11:phi"), go(Y, "12:gia")] }]), lac = loi("SAI-O", Y, "11:phikhac"), mat = loi("MAT-IM", Y, "12:gia");
  const conCo = async (c) => xong(c.buoc.some((b) => b.lam === "chen" || b.viec?.some((v) => v.phim === "Tab")) ? [mat] : []);
  assert.equal((await boMoiThe(chen, lac, ds, [], conCo, [lac, mat])).con, undefined, "hai tên của một mất mát thì xét thẻ của cả hai");
  assert.deepEqual((await boMoiThe(chen, lac, ds.filter((c) => c.the !== "v417"), [], conCo, [lac, mat])).con, mat, "gỡ v417: còn nguyên nhân chưa khai");
});

// Hỏi "không làm kiểu đó thì số này có mất không" mà bỏ luôn cả số thì lúc nào cũng ra "không mất".
test("bỏ một thao tác thì các số người gõ định đưa vào vẫn còn, chỉ đổi sang cách nhập thường", () => {
  const so = (c) => [...JSON.stringify(c.buoc).matchAll(/"(\d{6,})"/g)].map(([, x]) => x).sort(), hetO = (c) => c.buoc.flatMap((b) => (b.viec ?? []).filter((v) => v.so && !v.lam).map((v) => `${v.so} ${v.o}`)).sort();
  const c = { phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: [{ ma: 0, lam: "dan", tu: "12:gia", so: ["41010000", "41020000"] },
    { ma: 1, lam: "luot", tu: "11:gia", viec: [{ so: "41030000", o: "11:gia", phim: "Tab" }, { so: "301000", o: "11:phi", phim: "Enter" }, { so: "41040000", o: "12:gia", phim: "Enter" }] }] };
  for (const x of ["dan", "hang"]) assert.deepEqual(so(boThu(c, x)), so(c), x);
  const het = boThu(boThu(c, "dan"), "hang");
  assert.deepEqual(hetO(het), ["301000 11:phi", "41010000 12:gia", "41020000 13:gia", "41030000 11:gia", "41040000 12:gia"]);
  assert.deepEqual(het, boThu(boThu(c, "hang"), "dan"), "bỏ theo thứ tự nào cũng ra một chuỗi");
  assert.deepEqual(dauHieu(het, { loai: "MAT-IM" }).co, []);
  const hut = ghiHut(c, [{ ma: 0, hut: true }, { ma: 1, hut: false }]);
  assert.deepEqual(boThu(hut, "dan").buoc.map((b) => b.ma), [1], "lượt dán vốn đã hụt thì số chưa hề vào, không gõ thay");
  // Phụ phí để cuối, Esc sau mỗi số: ở sổ gộp cột Khác, khung phụ phí mở ra che các ô sau. Esc ấy là của bộ kiểm, không phải dấu hiệu của lỗi.
  assert.deepEqual(boThu({ ...c, mau: mauSo("khac") }, "hang").buoc.slice(-2).map((b) => [b.ma, b.thayCho ?? null, b.lam, b.viec?.[0].so ?? null]), [[1, null, "luot", "301000"], [1, "luot", "esc", null]]);
  assert.deepEqual(boThu(boThu(c, "hang"), "esc"), boThu(c, "hang"));
});

// Một lỗi có hai nguyên nhân: bỏ thẻ nào một mình thì số vẫn mất. Bỏ cùng lúc mọi thẻ cũ mới tách được "hai thẻ cũ" với "còn một thứ chưa khai".
test("bỏ mọi thẻ cũ cùng lúc: hết thì là thẻ cũ chồng nhau, còn thì là lỗi mới, chưa so được thì không nói gì", async () => {
  const chuoi = { phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: [{ ma: 0, lam: "chen", truoc: 13 }, { ma: 1, lam: "hoan-tac", thu: 0 }, { ma: 2, lam: "esc" }] };
  const loi = { loai: "MAT-IM", o: "13:gia", so: "1" }, khac = { loai: "MAT-IM", o: "15:gia", so: "2" }, vung = (co, o = "gia") => [{ co: [co], loai: ["MAT-IM"], o: [o] }];
  const mat = (...co) => async (c) => xong(c.buoc.some((b) => co.includes(b.lam)) ? [khac] : []), a = { the: "a", vung: vung("chen") }, b = { the: "b", vung: vung("hoan-tac") };
  assert.equal((await boMoiThe(chuoi, loi, [a, b], [], mat("chen", "hoan-tac"))).con, undefined, "hai thẻ đã khai chồng nhau");
  const moi = await boMoiThe(chuoi, loi, [a], [], mat("chen", "hoan-tac"));
  assert.deepEqual([moi.con, moi.chuoi.buoc.map((x) => x.lam)], [khac, ["hoan-tac", "esc"]], "gỡ thẻ b: lỗi còn, ở chuỗi không còn thao tác của thẻ a");
  const phi = { the: "b", vung: vung("hoan-tac", "phi") };
  assert.deepEqual((await boMoiThe(chuoi, loi, [a, phi], [], mat("chen", "hoan-tac"))).con, khac, "thẻ khai cột khác không được đỡ cho lỗi này");
  assert.equal((await boMoiThe(chuoi, loi, [a, phi], ["b"], mat("chen", "hoan-tac"))).con, undefined, "trừ khi thẻ đó đã nhận một lỗi khác trong chính chuỗi");
  assert.equal((await boMoiThe(chuoi, loi, [a], [], async () => ({ trangThai: "unknown", vi: "x" }))).con, undefined);
});

test("lỗi cũ đứng trước không che lỗi mới trong cùng chuỗi", async () => {
  const chuoi = { phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: [{ lam: "chen", truoc: 13 }, { lam: "esc" }] };
  const ds = [{ the: "cu", vung: [{ co: ["chen"], loai: ["SAI-O"], o: ["gia"] }] }];
  const cu = { loai: "SAI-O", o: "13:gia" }, keoTheo = { loai: "SO-LA", o: "14:phi" }, moi = { loai: "BAO-SAI", o: "15:gia" };
  const loiCua = async (c) => (c.buoc.some((b) => b.lam === "chen") ? xong([cu, keoTheo, moi]) : xong([moi]));
  assert.deepEqual(await xepLoai(chuoi, (await loiCua(chuoi)).loi, ds, loiCua), [{ loi: cu, the: "cu" }, { loi: keoTheo, the: "cu" }, { loi: moi, the: null }]);
});

// Vết của một lượt chạy: từng bước, số của nó trong chuỗi gốc, làm được hay bấm hụt. `v(0, "luot", "hut")`.
const v = (ma, lam, hut) => ({ ma, lam, hut: hut === "hut" });
const luotChay = (vetBuoc, them) => ({ loi: [], hong: null, hut: vetBuoc.filter((b) => b.hut).length, vetBuoc, ...them });

test("kiểm tra không hoàn tất trả unknown, không trả danh sách lỗi rỗng", () => {
  const goc = luotChay([v(0, "luot"), v(1, "hoan-tac", "hut"), v(2, "luot")]);
  assert.deepEqual(doiChieu(luotChay([], { hong: "hết giờ chờ" }), goc), { trangThai: "unknown", vi: "hết giờ chờ" });
  const hut = doiChieu(luotChay([v(0, "luot", "hut"), v(1, "hoan-tac", "hut"), v(2, "luot")]), goc);
  assert.equal(hut.trangThai, "unknown", "bấm hụt thêm: có số chưa hề được gõ");
  assert.equal("loi" in hut, false, "không có danh sách lỗi nào để ai đó đọc nhầm là hết lỗi");
  assert.deepEqual(doiChieu(luotChay([v(0, "luot"), v(1, "hoan-tac", "hut")]), goc), { trangThai: "xong", loi: [] }, "bước còn lại làm và hụt y như chuỗi gốc");
});

test("cùng số lần hụt mà hụt bước khác thì vẫn là unknown", () => {
  const goc = luotChay([v(0, "hoan-tac", "hut"), v(1, "luot"), v(2, "luot")]);
  for (const [ten, vet] of [
    ["hụt Hoàn tác đổi thành hụt gõ", [v(0, "hoan-tac"), v(1, "luot", "hut"), v(2, "luot")]],
    ["bỏ bước Hoàn tác, hụt gõ", [v(1, "luot", "hut"), v(2, "luot")]],
    ["bước chuỗi gốc bấm hụt nay lại làm được, có khi đè mất dấu vết của lỗi", [v(0, "hoan-tac"), v(1, "luot"), v(2, "luot")]],
    ["bước không có trong chuỗi gốc", [v(9, "luot")]],
    ["bước không có số", [v(undefined, "luot")]],
  ]) assert.equal(doiChieu(luotChay(vet), goc).trangThai, "unknown", ten);
  const cungLoai = luotChay([v(0, "luot", "hut"), v(1, "luot")]);
  assert.equal(doiChieu(luotChay([v(0, "luot"), v(1, "luot", "hut")]), cungLoai).trangThai, "unknown", "cùng loại bước, khác bước");
  assert.equal(doiChieu({ loi: [], hong: null, hut: 0 }, goc).trangThai, "unknown", "không có vết thì không biết đã làm gì");
  // Trang tự ném lỗi giữa chừng là lỗi web, không phải bộ kiểm hỏng, nhưng phần sau của chuỗi vẫn chưa chạy.
  assert.equal(doiChieu({ loi: [{ loai: "TRANG-LOI", o: null }], hong: null, hut: 0, vetBuoc: null }, goc).trangThai, "unknown", "trang chết giữa chừng");
  assert.equal(doiChieu(luotChay([v(1, "luot")]), { hut: 0 }).trangThai, "unknown", "chuỗi gốc không có vết");
});

test("hoán đổi bước hụt không biến lỗi mới thành lỗi của thẻ cũ", async () => {
  const buoc = [{ ma: 0, lam: "hoan-tac", thu: 0 }, { ma: 1, lam: "chen", truoc: 13 }, { ma: 2, lam: "luot", tu: A, viec: [{ o: A, so: "41010000", phim: "Enter" }] }];
  const chuoi = { phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc }, loi = { loai: "SAI-O", o: B };
  const ds = [{ the: "cu", vung: [{ co: ["chen"], loai: ["SAI-O"], o: ["gia"] }] }], chay = (c, hut) => luotChay(c.buoc.map((b) => v(b.ma, b.lam, b.lam === hut && "hut")));
  const goc = chay(chuoi, "hoan-tac"), xep = (hut) => xepLoai(chuoi, [loi], ds, async (c) => doiChieu(chay(c, hut), goc));
  assert.deepEqual(await xep("hoan-tac"), [{ loi, the: "cu" }], "đối chứng: gõ đủ, chỉ hụt đúng bước chuỗi gốc đã hụt");
  assert.deepEqual(await xep("luot"), [{ loi, the: null, chuaRo: true }], "cũng hụt một lần, nhưng là số cần kiểm");
});

test("mỗi bước mang số riêng, bỏ bớt bước thì số không đổi", async () => {
  for (let hat = 1; hat <= 300; hat += 1) {
    const chuoi = sinh(hat), ma = chuoi.buoc.map((b) => b.ma), goc = new Map(chuoi.buoc.map((b) => [b.ma, b]));
    assert.equal(new Set(ma).size, ma.length);
    assert.ok(ma.every(Number.isInteger));
    const { co } = dauHieu(chuoi, { loai: "" });
    for (const con of [...co.map((x) => boThu(chuoi, x)), ...[...nhoHon(chuoi)].slice(0, 30)]) for (const b of con.buoc) assert.equal(goc.get(b.ma)?.lam, b.thayCho ?? b.lam, `hạt ${hat}`);
  }
});

test("unknown không được coi là hết lỗi: lỗi không bị gán cho thẻ cũ", async () => {
  const chuoi = { phien: 1, hat: null, mau: mauSo("rieng"), nhip: 60, buoc: [{ lam: "chen", truoc: 13 }, { lam: "esc" }] };
  const ds = [{ the: "cu", vung: [{ co: ["chen"], loai: ["SAI-O"], o: ["gia"] }] }], loi = { loai: "SAI-O", o: "13:gia" }, keoTheo = { loai: "SO-LA", o: "14:phi" };
  const hong = { trangThai: "unknown", vi: "hết giờ chờ" };
  assert.deepEqual(await xepLoai(chuoi, [loi], ds, async () => xong([])), [{ loi, the: "cu" }], "đối chứng: chạy đủ và hết lỗi thì mới là thẻ cũ");
  assert.deepEqual(await xepLoai(chuoi, [loi], ds, async () => hong), [{ loi, the: null, chuaRo: true }]);
  // Vùng nhận được lỗi thứ nhất, nhưng lượt đối chiếu cho lỗi kéo theo thì hỏng: lỗi đó vẫn là lỗi lạ.
  let lan = 0;
  assert.deepEqual(await xepLoai(chuoi, [loi, keoTheo], ds, async () => ((lan += 1) === 1 ? xong([]) : hong)), [{ loi, the: "cu" }, { loi: keoTheo, the: null, chuaRo: true }]);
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

test("bỏ một thứ: phím thành Enter, số phụ phí sau Tab rời khỏi lượt đó, việc khác giữ nguyên", () => {
  const go = (so, o, phim) => ({ so, o, phim });
  const chuoi = { buoc: [{ lam: "luot", tu: "11:gia", viec: [go("1", "11:gia", "Tab"), { lam: "mang", viec: "mat-sau", thu: 0 }, go("2", "11:phi", "Enter"), go("3", "12:gia", "ArrowDown")] }, { lam: "tin" }] };
  assert.deepEqual(boThu(chuoi, "hang").buoc[0].viec, [go("1", "11:gia", "Enter"), { lam: "mang", viec: "mat-sau", thu: 0 }, go("3", "12:gia", "ArrowDown")]);
  assert.equal(boThu(chuoi, "mui-ten").buoc[0].viec.at(-1).phim, "Enter");
  assert.equal(boThu(chuoi, "mat-sau").buoc[0].viec[1].viec, "xong");
  assert.deepEqual(boThu(chuoi, "tin").buoc.length, 1);
  const doi = (dong, ngay) => ({ lam: "doi-ngay", dong, ngay, tra: "chuyen" }), hai = { mau: { cot: "rieng" }, buoc: [doi(16, "2026-08-21"), doi(15, "2026-08-22"), doi(16, "2026-08-23")] };
  assert.deepEqual(dauHieu(hai, { loai: "MAT-IM" }).co, ["chuyen-thang", "doi-ngay", "doi-ngay-lai"]);
  assert.deepEqual(boThu(hai, "doi-ngay-lai").buoc, [doi(15, "2026-08-22"), doi(16, "2026-08-23")]);
});

// Cài lỗi ngược chỉ được nói "bắt được" khi tiến trình con tự chạy xong và đỏ đúng vì lỗi đã đoán. Các tiến trình ở đây là tiến trình thật.
const LOI_DUNG = { loai: "SAI-O", luat: "I1", o: "13:gia", so: "1", ke: "41020000 gõ cho 12:gia mà vào 13:gia" };
const SAI_O = dotBien.LOI_CAI.find((x) => x.ten === "sai-o");
const ketQua = (them) => ({ hat: "x", loi: [], lan: 1, hong: null, het: [], ...them });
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
  assert.equal(chayMa("", { json: ketQua() }).kieu, "xanh");
  const dung = chayMa(NEM, { json: ketQua({ loi: [LOI_DUNG] }) });
  assert.deepEqual([dung.kieu, dung.loi], ["do", [LOI_DUNG]]);
  // Mọi ca dưới đây đều có thể đã ghi ra đúng loại lỗi đang chờ, vẫn không được tính là bắt được.
  const coLoi = ketQua({ loi: [LOI_DUNG] });
  for (const [ten, ma, them, vi] of [
    ["treo", "setTimeout(() => {}, 6000)", { json: coLoi, han: 1500 }, /quá hạn 1.5 giây/],
    // Trên Windows, tiến trình bị giết thoát mã 1 và không có signal, y như test đỏ thật: chỉ câu lỗi nó in ra mới phân biệt được.
    ["bị giết", 'process.kill(process.pid, "SIGKILL")', { json: coLoi }, /bị dừng bởi|lý do khác/],
    ["mã thoát lạ", "process.exit(7)", { json: coLoi }, /thoát mã 7/],
    ["chết trước khi ghi", NEM, {}, /không ghi kết quả/],
    ["thoát 0 mà không ghi", "", {}, /không ghi kết quả/],
    ["file ghi dở", NEM, { json: JSON.stringify(coLoi).slice(0, 40) }, /không đọc được/],
    ["file thiếu phần", NEM, { json: { loi: [LOI_DUNG] } }, /thiếu phần/],
    ["bộ kiểm hỏng sau khi đã thấy lỗi", NEM, { json: ketQua({ loi: [LOI_DUNG], hong: "hết giờ chờ" }) }, /hết giờ chờ/],
    ["thoát 0 mà có lỗi", "", { json: coLoi }, /thoát 0/],
    ["đỏ mà không có lỗi nào", NEM, { json: ketQua() }, /không có lỗi nào/],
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
  const chet = { status: null, signal: "SIGTERM", error: new Error("child terminated") }, coLoi = ketQua({ loi: [LOI_DUNG] });
  try {
    const dung = luot([ketQua()], [coLoi]);
    assert.deepEqual([dung.hong, dung.ma ?? 0], [0, 0]);
    assert.match(dung.dong[0], /^bắt được sai-o/);
    for (const lan of [[coLoi, chet], [ketQua({ loi: [LOI_DUNG], hong: "hỏng sau khi thấy lỗi" }), {}], [ketQua({ loi: [LOI_DUNG], hong: "hỏng sau khi thấy lỗi" }), chet]]) {
      const kq = luot([ketQua()], lan);
      assert.deepEqual([kq.hong, kq.ma], [1, 1]);
      assert.match(kq.dong[0], /^BỘ KIỂM HỎNG ở sai-o/);
    }
    assert.match(luot([ketQua()], [ketQua()]).dong[0], /^LỌT LƯỚI/);
    assert.match(luot([ketQua()], [ketQua({ loi: [{ ...LOI_DUNG, loai: "MAT-IM" }] })]).dong[0], /^SAI LÝ DO/);
    assert.throws(() => luot([ketQua(), chet]), /hỏng ngay ở đối chứng/);
    assert.throws(() => luot([coLoi]), /đối chứng đỏ/);
    assert.throws(() => luot([ketQua({ het: ["v417: SAI-O"] })]), /không còn ra lỗi đã khai/);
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
