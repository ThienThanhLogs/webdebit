// Đo việc trên Sổ khách (SK-001): hai bộ sổ bịa cùng hình dạng (bộ A, bộ B), sáu câu của mỗi bộ và máy chủ giả trả các sổ đó.
// Chạy cả trong trang (sau ban-thu-shim.js) lẫn trong Node (scripts/do-so-khach.js, test).
// Hình dạng lấy theo sổ thật từ 10 chuyến một tháng, chỉ đọc số đếm và độ dài chữ ngày 23/12/2026: khoảng 20 chuyến, 1 tới 2 phiếu thu, 4 trên 5
// chuyến tháng này chưa có giá, 4 trên 5 chuyến chưa giá có giá booking, tuyến dài 18 tới 27 chữ, shipper 11 tới 19 chữ; thiếu giá ở tháng cũ
// thì thường chỉ một tháng. Bỏ giá booking hay viết chữ ngắn hơn thì bản cũ không có dòng cao hai chữ, trông gọn hơn thật. Tên, số container,
// số tiền đều bịa.
(() => {
"use strict";
const HOM_NAY = "2026-12-23";   // "hôm nay" cố định để lượt đo sau vẫn cùng một sổ
const SO_CHUYEN = { "2026-08": 12, "2026-09": 16, "2026-10": 22, "2026-11": 18, "2026-12": 20 };
const LUU_BAI = 1;

// Vị trí dòng trong tháng đếm từ 1. Hai bộ khác tên, số container, số tiền, tháng có chuyến thiếu giá; số dòng, số phiếu, số chuyến thiếu giá như nhau.
// `coGia`: các chuyến tháng này đã có giá. `nhap`: ba chuyến của câu Gõ giá. Chuyến giữa có giá thật khác giá booking điền sẵn, nên chỉ bấm Enter là ghi sai.
const BO = {
  A: { ma: 1, ten: "Khách Mẫu An", cont: 2100000, hat: 7, coGia: [2, 6, 10, 15], khongBooking: [5, 12, 20], nhap: [9, 13, 18], giaMoi: ["42500000", "38200000", "41000000"],
    phi: { dong: 15, tien: "1250000" }, cu: { thang: "2026-10", dong: 9, gia: "36000000" },
    thu: { tien: "150000000", ghi: "UNC 2231" }, tra: { thang: "2026-11", tien: "385500000", ngay: "2026-11-14", chon: [4, 14, 19, 26] },
    phieu: [["2026-08-12", "210000000", "UNC 1187"], ["2026-08-27", "165000000", "Khách trả tiền hàng T8"], ["2026-09-18", "540000000", "UNC 1304"],
      ["2026-10-09", "420000000", "UNC 1466, trả nợ cũ"], ["2026-10-28", "315000000", "UNC 1533"], ["2026-11-14", "385500000", "Chuyển khoản đợt 1"],
      ["2026-11-26", "270000000", "UNC 1702"], ["2026-12-08", "300000000", "UNC 1815 tiền hàng T11"]] },
  B: { ma: 2, ten: "Khách Mẫu Bình", cont: 2200000, hat: 23, coGia: [3, 7, 12, 17], khongBooking: [4, 11, 20], nhap: [8, 14, 19], giaMoi: ["39400000", "43100000", "37600000"],
    phi: { dong: 17, tien: "1350000" }, cu: { thang: "2026-09", dong: 11, gia: "35000000" },
    thu: { tien: "180000000", ghi: "UNC 2247" }, tra: { thang: "2026-10", tien: "347500000", ngay: "2026-10-23", chon: [7, 15, 23, 28] },
    phieu: [["2026-08-14", "225000000", "UNC 1192"], ["2026-08-29", "155000000", "Khách trả tiền hàng T8"], ["2026-09-21", "525000000", "UNC 1318"],
      ["2026-10-07", "405000000", "UNC 1459, trả nợ cũ"], ["2026-10-23", "347500000", "Chuyển khoản đợt 2"], ["2026-11-12", "360000000", "UNC 1611"],
      ["2026-11-27", "285000000", "UNC 1709"], ["2026-12-09", "310000000", "UNC 1822 tiền hàng T11"]] },
};
const FEE_TYPES = [
  ...["Lưu bãi", "Health + KĐ", "Phí hủy", "Sửa bill", "Bảo hiểm", "Cân hàng", "Nâng hạ"].map((name, index) => ({ id: index + 1, name, kind: "service",
    sign: "positive", system_key: null, active: true, sort: index + 1 })),
  { id: 90, name: "Khác", kind: "service", sign: "positive", system_key: "other", active: true, sort: 100 },
  { id: 91, name: "Giảm trừ", kind: "service", sign: "negative", system_key: "discount", active: true, sort: 101 },
];
const hai = n => String(n).padStart(2, "0");
const tong = xs => xs.reduce((s, x) => s + BigInt(x ?? 0), 0n);
const ma = (bo, thang, dong) => bo.ma * 1000 + Number(thang.slice(5)) * 40 + dong;   // 1000 và 40 chia hết cho 40: `mã % 40` ra số dòng

// Một sổ bịa: dãy số giả ngẫu nhiên có hạt cố định nên lần nào dựng cũng ra đúng một sổ.
function taoSo(ten) {
  const bo = BO[ten];
  let hat = bo.hat;
  const boc = n => { hat = (hat * 48271) % 2147483647; return hat % n; };
  const trips = Object.entries(SO_CHUYEN).flatMap(([thang, n]) => Array.from({ length: n }, (_, i) => {
    const dong = i + 1, ngay = 1 + Math.floor(i * (thang === HOM_NAY.slice(0, 7) ? 22 : 28) / n);
    const thieu = (thang === "2026-12" && !bo.coGia.includes(dong)) || (thang === bo.cu.thang && dong === bo.cu.dong);
    const gia = thieu ? null : String(36000000 + boc(100) * 100000);
    // Tháng này mới có vài phụ phí, ở các chuyến đã xong giá (trong đó có Lưu bãi, để cột của câu Gõ phụ phí đã hiện sẵn ở cả hai bản).
    const coPhi = thang === "2026-12" ? bo.coGia.includes(dong) && dong !== bo.phi.dong : boc(5) < 2;
    const phi = coPhi ? [[LUU_BAI + (thang === "2026-12" ? bo.coGia.indexOf(dong) % 2 : boc(3)), 300000 + boc(12) * 50000]] : [];
    const id = ma(bo, thang, dong);
    return dongChuyen({ id, month: `${thang}-01`, container: `DEMU${bo.cont + Number(thang.slice(5)) * 1000 + dong * 7}`, carrier: ["MAUA", "MAUB", "Tàu Đông"][boc(3)],
      shipper: ["Vườn Mẫu 1", "HTX Mẫu Cái Bè", "Cơ sở Mẫu Miền Đông"][boc(3)], event_date: `${thang}-${hai(ngay)}`,
      origin: ["Đắk Lắk", "Tiền Giang", "Kho Krông Pắc", "KCN Tân Phú Trung"][boc(4)], destination: ["Hữu Nghị", "Cốc Nam", "Tân Thanh"][boc(3)], unit_price_vnd: gia, status: "confirmed", is_fee_only: false, editable: true, info_editable: true, deleted: false,
      fee_lines: phi.map(([loai, tien], j) => ({ id: id * 10 + j, fee_type_id: loai, amount_vnd: String(tien), note: null })) });
  }));
  const receipts = bo.phieu.map(([date, amount_vnd, reference], i) => phieuThu(i + 1, date, amount_vnd, reference));
  const booking = {};
  for (const t of trips.filter(x => x.month.startsWith(HOM_NAY.slice(0, 7)) && x.is_missing_price)) {
    const dong = t.id % 40, k = bo.nhap.indexOf(dong);
    const gia = k < 0 ? 36000000 + boc(20) * 500000 : Number(bo.giaMoi[k]) - (k === 1 ? 1000000 : 0);
    if (!bo.khongBooking.includes(dong)) booking[t.id] = { text: `${String(gia / 1e6).replace(".", ",")}tr`, unit_price_vnd: String(gia) };
  }
  return { bo, version: 1, trips, receipts, booking };
}
function dongChuyen(t) {
  const phi = t.fee_lines.length ? tong(t.fee_lines.map(x => x.amount_vnd)) : null;
  return Object.assign(t, { other_fee_vnd: phi === null ? null : String(phi), is_missing_price: t.unit_price_vnd === null,
    amount_vnd: t.unit_price_vnd === null ? null : String(BigInt(t.unit_price_vnd) + (phi ?? 0n)) });
}
const phieuThu = (id, date, amount_vnd, reference, method = "THU TIỀN") => ({ id, pid: `PH-${hai(id)}`, date, method, amount_vnd, reference,
  voided_by_event: null, void_reason: null, allocations: [] });

// Như máy chủ: phát sinh = Thành tiền các chuyến, đã thu theo ngày thu, nợ cộng dồn, phiếu trừ vào nợ cũ trước.
function soNo(so) {
  const thang = Object.keys(SO_CHUYEN).map(k => `${k}-01`);
  const con = new Map(thang.map(m => [m, tong(so.trips.filter(t => t.month === m).map(t => t.amount_vnd))]));
  const phatSinh = new Map(con);
  for (const p of [...so.receipts].sort((x, y) => (x.date < y.date ? -1 : 1))) {
    let le = BigInt(p.amount_vnd);
    p.allocations = [];
    for (const m of thang) {
      const lay = con.get(m) < le ? con.get(m) : le;
      if (lay <= 0n) continue;
      p.allocations.push({ id: p.id * 100 + p.allocations.length, month: m, kind: "debt", amount_vnd: String(lay), superseded_by_event: null });
      con.set(m, con.get(m) - lay);
      le -= lay;
    }
  }
  let dau = 0n;
  const months = thang.map(month => {
    const thu = tong(so.receipts.filter(p => p.date.slice(0, 7) === month.slice(0, 7)).map(p => p.amount_vnd)), cuoi = dau + phatSinh.get(month) - thu;
    const dong = { month, prior_months_vnd: String(dau), charges_vnd: String(phatSinh.get(month)), received_vnd: String(thu), end_of_month_vnd: String(cuoi),
      outstanding_vnd: String(con.get(month)) };
    dau = cuoi;
    return dong;
  });
  return { months, total: months.at(-1).end_of_month_vnd };
}

const tien = v => String(v).replace(/\B(?=(\d{3})+$)/g, ".");
const ngayVn = iso => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const chuyenO = (so, thang, dong) => so.trips.find(t => t.id === ma(so.bo, thang, dong));

/* Sáu câu của một bộ. `lam`: lệnh ghi phải có, đúng từng dòng và không thừa lệnh nào. `hoi`: câu trả lời chọn sau khi bấm Xong,
   lúc màn đã che; câu nào cũng có ý sai nghe hợp lý, để người không để ý thì không đoán trúng được. */
function cauHoi(ten) {
  const so = taoSo(ten), { bo } = so, no = soNo(so), nay = "2026-12", thang12 = no.months.at(-1);
  const nhap = bo.nhap.map(d => chuyenO(so, nay, d)), phi = chuyenO(so, nay, bo.phi.dong), cu = chuyenO(so, bo.cu.thang, bo.cu.dong);
  return [
    { ten: "Đọc nợ", de: "Khách này đang nợ bao nhiêu? Số đó đã đủ để báo khách chưa?",
      hoi: [{ cau: "Khách đang nợ bao nhiêu?", chon: [no.total, thang12.prior_months_vnd, thang12.charges_vnd].map(v => `${tien(v)} đ`).sort(), dung: `${tien(no.total)} đ` },
        { cau: "Số đó đã đủ để báo khách chưa?", chon: ["Đủ rồi, báo được", "Chưa, còn phiếu thu chờ ghi", "Chưa, còn chuyến chưa có giá"], dung: "Chưa, còn chuyến chưa có giá" }] },
    { ten: "Gõ giá", de: `Ba chuyến tháng 12 vừa có giá, nhập vào sổ:\n${nhap.map((t, i) => `${t.container}: ${tien(bo.giaMoi[i])}`).join("\n")}`,
      lam: nhap.map((t, i) => ({ viec: "gia", chuyen: t.id, tien: bo.giaMoi[i] })), dienSan: Object.fromEntries(nhap.map(t => [t.id, so.booking[t.id]?.unit_price_vnd])) },
    { ten: "Gõ phụ phí", de: `Chuyến ${phi.container} tháng 12 có phí Lưu bãi ${tien(bo.phi.tien)}. Nhập vào sổ.`,
      lam: [{ viec: "phi", chuyen: phi.id, loai: LUU_BAI, tien: bo.phi.tien }] },
    { ten: "Ghi phiếu thu", de: `Hôm nay (${ngayVn(HOM_NAY)}) khách chuyển khoản ${tien(bo.thu.tien)}, nội dung ${bo.thu.ghi}. Ghi phiếu thu, có cả nội dung.`,
      lam: [{ viec: "phieu", ngay: HOM_NAY, tien: bo.thu.tien, ghi: bo.thu.ghi }] },
    { ten: "Tra phiếu thu", de: `Khách hỏi: tháng ${Number(bo.tra.thang.slice(5))} đã trả một lần ${tien(bo.tra.tien)}, sổ ghi ngày nào?`,
      hoi: [{ cau: "Phiếu đó ghi ngày nào?", chon: bo.tra.chon.map(n => ngayVn(`${bo.tra.thang}-${hai(n)}`)), dung: ngayVn(bo.tra.ngay) }] },
    { ten: "Tìm chuyến sót giá", de: `Còn một chuyến của tháng cũ chưa có giá. Tìm chuyến đó rồi nhập giá ${tien(bo.cu.gia)}.`,
      lam: [{ viec: "gia", chuyen: cu.id, tien: bo.cu.gia }] },
  ];
}

/* Chấm các lệnh đã ghi: đúng khi trạng thái cuối khớp đề. `ghiSai`: mỗi lệnh ghi khác đề một dòng, nói sai kiểu nào, kể cả khi người làm
   đã tự sửa lại. Nhận luôn số điền sẵn với gõ nhầm số là hai lỗi khác nhau: chỗ phải sửa trên màn khác nhau. */
function cham(cau, ghi, traLoi = []) {
  if (cau.hoi) return { dung: cau.hoi.every((h, i) => h.dung === traLoi[i]), ghiSai: ghi.map(() => "việc này chỉ cần xem") };
  const khop = (x, y) => x.viec === y.viec && x.tien === y.tien && x.chuyen === y.chuyen && x.loai === y.loai && x.ngay === y.ngay
    && (y.ghi === undefined || String(x.ghi ?? "").replace(/\s+/g, " ").toLowerCase().includes(y.ghi.toLowerCase()));
  const khoa = x => (x.viec === "phieu" ? Symbol("phiếu nào cũng tính") : `${x.viec}|${x.chuyen}|${x.loai}`);
  const cuoi = new Map(ghi.map(x => [khoa(x), x]));   // cùng một ô ghi nhiều lần thì lần cuối là số trong sổ
  const dung = cuoi.size === cau.lam.length && cau.lam.every(y => [...cuoi.values()].some(x => khop(x, y)));
  const kieuSai = x => {
    const y = cau.lam.find(l => l.viec === x.viec && l.chuyen === x.chuyen && l.loai === x.loai);
    if (!y) return "nhầm chỗ";
    if (x.tien !== y.tien) return x.tien === cau.dienSan?.[x.chuyen] ? "nhận luôn giá booking điền sẵn" : "sai số tiền";
    return x.ngay === y.ngay ? "sai nội dung" : "sai ngày";
  };
  return { dung, ghiSai: ghi.filter(x => !cau.lam.some(y => khop(x, y))).map(kieuSai) };
}

/* Máy chủ giả trong trang: `bao` nhận từng lệnh ghi. Lệnh ngoài giá, phụ phí, phiếu thu thì ban-thu-shim.js trả câu báo bản thử. */
function moMayChu(BanThu, ten, bao) {
  const so = taoSo(ten);
  const xong = them => { so.version += 1; return { ok: true, version: so.version, ...them }; };
  const chuyen = id => so.trips.find(t => t.id === id) ?? (() => { throw BanThu.fail(422, "ROW_NOT_FOUND", "Không còn chuyến này trong sổ."); })();
  BanThu.on("GET", "/api/v7/customers", () => ({ customers: [{ id: so.bo.ma, name: so.bo.ten, commodity: "Sầu riêng", transport_mode: "CANG", status: "active" }] }));
  BanThu.on("GET", "/api/v7/ledger", () => {
    const no = soNo(so);
    return { status: "active", customer_id: so.bo.ma, version: so.version, today_month: `${HOM_NAY.slice(0, 7)}-01`, fee_columns: FEE_TYPES.slice(0, 7).map(f => ({ fee_type_id: f.id })),
      month_locks: no.months.map(m => ({ month: m.month, locked: m.month.slice(0, 7) !== HOM_NAY.slice(0, 7) })), vat: [], months: no.months, total_outstanding_vnd: no.total,
      trips: so.trips, adjustments: [], opening: [], source_exceptions: [], receipts: so.receipts, outgoing_offsets: [], legacy_rows: [],
      sheet_sync: { snapshot_sha256: "a".repeat(64), new_count: 0, conflict_count: 0, items: [],
        booking_prices: Object.fromEntries(Object.entries(so.booking).filter(([id]) => so.trips.find(t => t.id === Number(id)).is_missing_price)) } };
  });
  BanThu.on("GET", "/api/v7/ledger/events", () => ({ customer_id: so.bo.ma, version: so.version, events: [] }));
  for (const m of ["GET", "POST"]) BanThu.on(m, "/api/v7/presence", () => ({ people: [] }));
  BanThu.on("POST", "/api/v7/client-log", () => ({ ok: true }));
  BanThu.on("GET", "/api/v7/hoi", () => ({ bat: false }));
  BanThu.on("GET", "/api/v7/fee-types", () => ({ fee_types: FEE_TYPES }));
  BanThu.on("GET", "/api/v7/company-info", () => ({ available: false }));
  BanThu.on("GET", "/api/v7/marks", () => ({ marks: [] }));
  BanThu.on("GET", "/api/v7/receipt-images", () => ({ images: [] }));
  BanThu.on("GET", "/api/v7/receipt-book", () => ({ days: [], undated: [] }));
  BanThu.on("GET", "/api/v7/price-table/status", () => ({ customer_id: so.bo.ma, version: so.version, has_table: false, trips: [], ready_count: 0, ready_total_vnd: "0", ready_months: [], reapply_count: 0 }));
  BanThu.on("POST", "/api/v7/trips/price", body => {
    dongChuyen(Object.assign(chuyen(body.trip_id), { unit_price_vnd: body.unit_price_vnd === null ? null : String(body.unit_price_vnd) }));
    bao({ viec: "gia", chuyen: body.trip_id, tien: String(body.unit_price_vnd) });
    return xong();
  });
  BanThu.on("POST", "/api/v7/trips/fees/set", body => {
    const t = chuyen(body.target?.trip_id);
    t.fee_lines = t.fee_lines.filter(x => x.fee_type_id !== body.fee_type_id);
    if (body.amount_vnd != null) t.fee_lines.push({ id: 900000 + so.version, fee_type_id: body.fee_type_id, amount_vnd: String(body.amount_vnd), note: null });
    dongChuyen(t);
    bao({ viec: "phi", chuyen: t.id, loai: body.fee_type_id, tien: String(body.amount_vnd) });
    return xong();
  });
  BanThu.on("POST", "/api/v7/receipts", body => {
    const p = phieuThu(so.receipts.length + 1, body.date, String(body.amount_vnd), body.reference ?? null, body.method || "THU TIỀN");
    so.receipts.push(p);
    soNo(so);
    bao({ viec: "phieu", ngay: p.date, tien: p.amount_vnd, ghi: p.reference });
    return xong({ pid: p.pid, receipt_id: p.id, allocations: p.allocations });
  });
}

const DoSoKhach = { HOM_NAY, BO, SO_CHUYEN, taoSo, soNo, cauHoi, cham, moMayChu };
if (typeof module === "object") module.exports = DoSoKhach;
else window.DoSoKhach = DoSoKhach;
})();
