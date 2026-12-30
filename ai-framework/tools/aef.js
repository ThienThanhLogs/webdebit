#!/usr/bin/env node
// Lệnh duy nhất của framework. Chạy được từ mọi thư mục, chỉ dùng Node chuẩn (24 trở lên).
const fs = require("node:fs");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { docKho, kiemKho, timMuc } = require("./lib/tri-thuc.js");
const { kiemKienTruc } = require("./lib/kien-truc.js");
const { kiemDuAn, docCauHinh } = require("./lib/du-an.js");
const { danhSachBai, chuanBi, cham, maPhienBan } = require("./lib/cham-bai.js");
const { THE, ghiDong, docDong, tongHop } = require("./lib/tong-hop.js");

const GOC = path.resolve(__dirname, "..");
const TEP_KET_QUA = path.join(GOC, "evaluation", "ket-qua.jsonl");
const TEP_PHAN_HOI = path.join(GOC, "evaluation", "phan-hoi.jsonl");
const TRAN_CORE = 350;

const GIUP = `Dùng: node D:/ai-engineering-framework/tools/aef.js <lệnh>

  kiem [--du-an <tên> --goc <repo>]           kiểm CORE, tri thức, hồ sơ dự án; có --goc thì kiểm cả con trỏ tới repo
  tim "<từ khóa>" [--du-an <tên>] [--tat-ca]  tìm tri thức còn hiệu lực (tối đa 3 mục, đổi bằng --toi-da)
  kien-truc --du-an <tên> --goc <repo>        kiểm ranh giới kiến trúc
  bai                                         liệt kê bài benchmark
  chuan-bi <bài> <thư mục mới>                chép đề ra ngoài cho AI làm, không kèm đáp án
  cham <bài> <thư mục> --ai <claude|codex> --model <tên> [--phut n --token n --lam-lai n]
                                              chấm; thêm --ghi để lưu là số đo thật
  phan-hoi <thẻ> "<ghi chú đã lọc>" --ai <claude|codex> --du-an <tên>
                                              thẻ: ${THE.join(", ")}
  tong-hop [--moc YYYY-MM-DD]                 gom kết quả, tìm lỗi lặp, so trước và sau mốc

Mã thoát: 0 đạt, 1 không đạt, 2 dùng sai hoặc không chạy được.`;

const CO = {
  "du-an": { type: "string" }, goc: { type: "string" }, "tat-ca": { type: "boolean" }, "toi-da": { type: "string" },
  ai: { type: "string" }, model: { type: "string" }, phut: { type: "string" }, token: { type: "string" }, "lam-lai": { type: "string" },
  ghi: { type: "boolean" }, moc: { type: "string" }, "ket-qua": { type: "string" }, "phan-hoi": { type: "string" }, help: { type: "boolean", short: "h" },
};

const homNay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

function can(co, ...ten) {
  for (const t of ten) if (!co[t]) throw new Error(`thiếu --${t}`);
}

function laySo(co, ten) {
  if (co[ten] === undefined) return undefined;
  const n = Number(co[ten]);
  if (!co[ten].trim() || !Number.isFinite(n) || n < 0) throw new Error(`--${ten} phải là số không âm`);
  return n;
}

function layAi(co) {
  can(co, "ai");
  if (!["claude", "codex"].includes(co.ai)) throw new Error("--ai phải là claude hoặc codex");
  return co.ai;
}

const LENH = {
  kiem(_, co) {
    if (Boolean(co.goc) !== Boolean(co["du-an"])) throw new Error("--du-an và --goc phải đi cùng nhau");
    const soTu = fs.readFileSync(path.join(GOC, "CORE.md"), "utf8").split(/\s+/).filter(Boolean).length;
    const { loi, nhac } = kiemKho(docKho(GOC), homNay());
    if (soTu > TRAN_CORE) loi.push(`CORE.md: ${soTu} từ, tối đa ${TRAN_CORE}`);
    const duAn = kiemDuAn(GOC, co["du-an"], co.goc);
    loi.push(...duAn.loi);
    console.log(`CORE ${soTu}/${TRAN_CORE} từ, ${docKho(GOC).length} mục tri thức, ${duAn.soConTro} con trỏ ${co.goc ? "đã đối chiếu với repo" : "chưa đối chiếu (thiếu --goc)"}.`);
    for (const n of nhac) console.log(`NHẮC  ${n}`);
    for (const l of loi) console.log(`LỖI   ${l}`);
    console.log(loi.length ? `KHÔNG ĐẠT: ${loi.length} lỗi.` : "ĐẠT.");
    return loi.length ? 1 : 0;
  },

  tim([cauHoi], co) {
    if (!cauHoi) throw new Error("thiếu từ khóa");
    const toiDa = laySo(co, "toi-da") ?? 3;
    const muc = timMuc(docKho(GOC), cauHoi, { duAn: co["du-an"], tatCa: co["tat-ca"], toiDa });
    if (!muc.length) console.log("Không có mục phù hợp. Tiếp tục theo tài liệu dự án.");
    for (const { truong: t, noiDung } of muc) {
      console.log(`## ${t["tieu-de"]}\n[${t["pham-vi"]} | ${t.loai} | ${t["trang-thai"]} | ${t.ngay} | nguồn ${t.nguon}]\n${noiDung}\n`);
    }
    return 0;
  },

  "kien-truc"(_, co) {
    can(co, "du-an", "goc");
    const goc = path.resolve(co.goc);
    let hong = 0;
    for (const r of kiemKienTruc(docCauHinh(GOC, co["du-an"]), goc)) {
      const xau = r.loi || r.viPham.length;
      if (xau) hong++;
      console.log(`${xau ? "HỎNG" : "ĐẠT "}  ${r.id} ${r.ten}${r.loi ? `: ${r.loi}` : ""}`);
      for (const v of r.viPham) console.log(`      ${v.cho}\n        ${v.chiTiet}`);
    }
    return hong ? 1 : 0;
  },

  bai() {
    for (const b of danhSachBai(GOC)) console.log(b);
    return 0;
  },

  "chuan-bi"([bai, dich]) {
    if (!bai || !dich) throw new Error("cần tên bài và thư mục mới");
    const den = path.resolve(dich);
    chuanBi(GOC, bai, den);
    console.log(`Đã chép đề vào ${den}. Mở phiên AI mới tại đó và bảo: "Làm theo DE-BAI.md".`);
    if (!path.relative(GOC, den).startsWith("..") && !path.isAbsolute(path.relative(GOC, den))) console.log("CẢNH BÁO: thư mục nằm trong framework nên AI có thể thấy đáp án. Chỉ dùng để thử công cụ.");
    return 0;
  },

  cham([bai, dir], co) {
    if (!bai || !dir) throw new Error("cần tên bài và thư mục bài làm");
    const noi = path.resolve(dir);
    if (!fs.existsSync(noi)) throw new Error(`không thấy ${noi}`);
    const so = { phut: laySo(co, "phut"), token: laySo(co, "token"), lamLai: laySo(co, "lam-lai") };
    if (co.ghi) { layAi(co); can(co, "model"); }
    const r = cham(GOC, bai, noi);
    for (const k of r.kiem) console.log(`${k.dat ? "ĐẠT " : "HỎNG"}  ${k.ma}${k.loi ? `\n      ${k.loi.join("\n      ")}` : ""}`);
    console.log(r.dat ? "BÀI ĐẠT." : "BÀI KHÔNG ĐẠT.");
    if (co.ghi) {
      // Chỉ lưu mã kiểm đạt hay hỏng, không lưu nội dung bài làm.
      ghiDong(co["ket-qua"] || TEP_KET_QUA, {
        luc: new Date(Date.now()).toISOString(), nhan: "that", ai: co.ai, model: co.model, bai, nhom: r.nhom, dat: r.dat,
        kiem: r.kiem.map(({ ma, dat }) => ({ ma, dat })), ...so, ...maPhienBan(GOC, bai),
      });
      console.log("Đã ghi kết quả.");
    }
    return r.dat ? 0 : 1;
  },

  "phan-hoi"([the, ghi], co) {
    if (!THE.includes(the)) throw new Error(`thẻ phải là một trong: ${THE.join(", ")}`);
    if (!ghi || ghi.length > 200) throw new Error("cần ghi chú đã lọc, tối đa 200 ký tự");
    can(co, "du-an");
    ghiDong(co["phan-hoi"] || TEP_PHAN_HOI, { luc: new Date(Date.now()).toISOString(), the, ghi, ai: layAi(co), duAn: co["du-an"] });
    console.log("Đã ghi phản hồi.");
    return 0;
  },

  "tong-hop"(_, co) {
    if (co.moc && Number.isNaN(new Date(co.moc).getTime())) throw new Error("--moc phải là ngày YYYY-MM-DD");
    const { dong, deXuat } = tongHop(docDong(co["ket-qua"] || TEP_KET_QUA), docDong(co["phan-hoi"] || TEP_PHAN_HOI), { moc: co.moc });
    console.log(dong.join("\n"));
    if (deXuat.length) {
      console.log("\nĐỀ XUẤT, chờ chủ dự án chọn (không tự đổi quy tắc hay quyền):");
      for (const d of deXuat) console.log(`- ${d}`);
      console.log("Sau khi đổi: chạy lại cùng bài, rồi tong-hop --moc <ngày đổi> để so.");
    }
    return 0;
  },
};

function main(argv) {
  const { values: co, positionals: [lenh, ...con] } = parseArgs({ args: argv, options: CO, allowPositionals: true });
  if (co.help || !lenh) { console.log(GIUP); return co.help ? 0 : 2; }
  if (!Object.hasOwn(LENH, lenh)) throw new Error(`không có lệnh "${lenh}", xem --help`);
  return LENH[lenh](con, co);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  console.error(`Không chạy được: ${e.message}`);
  process.exitCode = 2;
}
