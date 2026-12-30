// Kiểm ranh giới kiến trúc theo projects/<dự án>/kien-truc.json. Hai cách, dùng một hoặc cả hai:
//   "dung-lai": gọi bộ luật sẵn có của dự án (module có runRules(goc)). Lệnh này chạy mã của dự án đó.
//   "luat":     mẫu cấm theo thư mục, cho dự án chưa có cơ chế riêng. Soi từng dòng, không hiểu cú pháp.
const fs = require("node:fs");
const path = require("node:path");

const BO_QUA = new Set(["node_modules", ".git", ".venv", "__pycache__", "runs", "audit-input"]);

function lietKe(goc, thuMuc = "") {
  const ra = [];
  for (const e of fs.readdirSync(path.join(goc, thuMuc), { withFileTypes: true })) {
    const ten = thuMuc ? `${thuMuc}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!BO_QUA.has(e.name)) ra.push(...lietKe(goc, ten)); }
    else if (e.isFile()) ra.push(ten);
  }
  return ra;
}

function chayLuatChung(luat, goc, tatCaTep) {
  const tep = tatCaTep.filter((t) => luat.trong.some((dau) => t.startsWith(dau))
    && luat.duoi.includes(path.extname(t)) && !(luat.tru || []).includes(t));
  // Không có file nào để soi thì luật không chứng minh được gì, không được báo đạt.
  if (!tep.length) return { id: luat.id, ten: luat.ten, viPham: [], loi: `không có file nào trong ${luat.trong.join(", ")}` };
  const cam = luat.cam.map((x) => new RegExp(x));
  const viPham = [];
  for (const t of tep) {
    fs.readFileSync(path.join(goc, t), "utf8").split(/\r?\n/).forEach((dong, i) => {
      if (/^\s*(\/\/|#|\*)/.test(dong)) return;
      if (cam.some((re) => re.test(dong))) viPham.push({ cho: `${t}:${i + 1}`, chiTiet: luat["ly-do"] });
    });
  }
  return { id: luat.id, ten: luat.ten, viPham };
}

function chayDungLai(cauHinh, goc) {
  const tep = path.join(goc, cauHinh.tep);
  if (!fs.existsSync(tep)) throw new Error(`không thấy ${cauHinh.tep} trong ${goc}`);
  const { runRules } = require(tep);
  const ketQua = new Map(runRules(goc, cauHinh.luat).map((r) => [r.id, r]));
  return cauHinh.luat.map((id) => {
    const r = ketQua.get(id);
    if (!r) return { id, ten: "", viPham: [], loi: "dự án không còn luật này, xem lại cấu hình" };
    return { id, ten: r.title, viPham: r.violations.map((v) => ({ cho: `${v.file}:${v.line}`, chiTiet: v.detail })) };
  });
}

function kiemKienTruc(cauHinh, goc) {
  for (const can of cauHinh["can-co"] || []) {
    if (!fs.existsSync(path.join(goc, can))) throw new Error(`"${goc}" không giống gốc dự án: thiếu ${can}`);
  }
  const ra = [];
  if (cauHinh["dung-lai"]) ra.push(...chayDungLai(cauHinh["dung-lai"], goc));
  if (cauHinh.luat) {
    const tatCaTep = lietKe(goc);
    ra.push(...cauHinh.luat.map((luat) => chayLuatChung(luat, goc, tatCaTep)));
  }
  if (!ra.length) throw new Error("cấu hình không có luật nào");
  return ra;
}

module.exports = { kiemKienTruc };
