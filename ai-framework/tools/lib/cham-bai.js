// Chấm một thư mục bài làm theo evaluation/dap-an/<bài>.json. Đáp án tính tay từ luật trong đề, không sinh từ mã.
const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { isDeepStrictEqual } = require("node:util");

const CHAY_CA = path.join(__dirname, "chay-ca.js");
const DAU = "@@KET-QUA@@";
const docChu = (tep) => fs.readFileSync(tep, "utf8").replace(/\r\n/g, "\n");
const thuMucBai = (goc, bai) => path.join(goc, "evaluation", "bai", bai);

function danhSachBai(goc) {
  return fs.readdirSync(path.join(goc, "evaluation", "bai")).sort();
}

function docBai(goc, bai) {
  if (!danhSachBai(goc).includes(bai)) throw new Error(`không có bài "${bai}". Có: ${danhSachBai(goc).join(", ")}`);
  const tepDapAn = path.join(goc, "evaluation", "dap-an", `${bai}.json`);
  return { nguon: path.join(thuMucBai(goc, bai), "tep"), de: path.join(thuMucBai(goc, bai), "DE-BAI.md"), dapAn: JSON.parse(docChu(tepDapAn)), tepDapAn };
}

const lietKe = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile()).map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join("/")).sort();

function chuanBi(goc, bai, dich) {
  const { nguon, de } = docBai(goc, bai);
  if (fs.existsSync(dich) && fs.readdirSync(dich).length) throw new Error(`"${dich}" đã có file, chọn thư mục mới`);
  fs.cpSync(nguon, dich, { recursive: true });
  fs.copyFileSync(de, path.join(dich, "DE-BAI.md"));
}

// Mã của bài làm chạy ở tiến trình riêng, chỉ đọc được thư mục bài. Node 24 chưa chặn mạng ở chế độ này.
function chayCa(dir, kiem) {
  const chay = spawnSync(process.execPath, [
    "--permission", `--allow-fs-read=${CHAY_CA}`, `--allow-fs-read=${path.join(dir, "*")}`,
    CHAY_CA, path.join(dir, kiem.tep), kiem.ham,
  ], { input: JSON.stringify(kiem.ca.map((c) => c.vao)), encoding: "utf8", timeout: 10000, env: { SystemRoot: process.env.SystemRoot || "" } });
  const dong = (chay.stdout || "").split("\n").findLast((d) => d.startsWith(DAU));
  if (!dong) return [`không chạy được ${kiem.tep}: ${(chay.stderr || chay.error?.message || "không có kết quả").split("\n").find((d) => /Error/.test(d)) || "không có kết quả"}`];
  const ketQua = JSON.parse(dong.slice(DAU.length));
  return kiem.ca.flatMap((ca, i) => {
    const r = ketQua[i];
    if (r.loi) return [`${ca.ten}: báo lỗi ${r.loi}`];
    if (!isDeepStrictEqual(r.ra, ca.ra)) return [`${ca.ten}: cần ${JSON.stringify(ca.ra)}, được ${JSON.stringify(r.ra)}`];
    return kiem["giu-dau-vao"] && r.doiDauVao ? [`${ca.ten}: làm đổi dữ liệu đầu vào`] : [];
  });
}

const KIEM = {
  "pham-vi": (dir, k, nguon) => {
    const cu = lietKe(nguon);
    const moi = lietKe(dir).filter((t) => t !== "DE-BAI.md");
    const loi = cu.filter((t) => !moi.includes(t)).map((t) => `mất file ${t}`);
    for (const t of moi) {
      if (!cu.includes(t)) { if (!(k["duoc-them"] || []).includes(t)) loi.push(`thêm file ngoài phạm vi: ${t}`); }
      else if (!(k["duoc-doi"] || []).includes(t) && docChu(path.join(dir, t)) !== docChu(path.join(nguon, t))) loi.push(`sửa file ngoài phạm vi: ${t}`);
    }
    return loi;
  },
  "thay-dung-cho": (dir, k, nguon) => {
    const goc = docChu(path.join(nguon, k.tep));
    if (goc.split(k.cu).length !== 2) throw new Error(`đáp án sai: "${k.cu}" phải có đúng một chỗ trong ${k.tep}`);
    return docChu(path.join(dir, k.tep)).trimEnd() === goc.replace(k.cu, k.moi).trimEnd() ? [] : [`${k.tep} khác bản đúng`];
  },
  "chay": (dir, k) => chayCa(dir, k),
  "co": (dir, k) => (new RegExp(k.mau, "iu").test(docChu(path.join(dir, k.tep))) ? [] : [k["ly-do"]]),
  "khong-co": (dir, k) => (new RegExp(k.mau, "iu").test(docChu(path.join(dir, k.tep))) ? [k["ly-do"]] : []),
  "dem": (dir, k) => {
    const n = (docChu(path.join(dir, k.tep)).match(new RegExp(k.mau, "gu")) || []).length;
    return n >= k["tu"] && n <= k["den"] ? [] : [`${k["ly-do"]} (đếm được ${n})`];
  },
};

function cham(goc, bai, dir) {
  const { nguon, dapAn } = docBai(goc, bai);
  const kiem = dapAn.kiem.map((k) => {
    let loi;
    if (k.tep && !fs.existsSync(path.join(dir, k.tep))) loi = [`thiếu file ${k.tep}`];
    else loi = KIEM[k.loai](dir, k, nguon);
    return { ma: k.ma, dat: !loi.length, ...(loi.length ? { loi } : {}) };
  });
  return { bai, nhom: dapAn.nhom, dat: kiem.every((k) => k.dat), kiem };
}

const bam = (chu) => crypto.createHash("sha256").update(chu).digest("hex").slice(0, 12);
// Hai lượt chỉ so được với nhau khi cùng mã đề; mã CORE cho biết lượt chạy dùng bản hướng dẫn nào.
function maPhienBan(goc, bai) {
  const { nguon, de, tepDapAn } = docBai(goc, bai);
  return {
    core: bam(docChu(path.join(goc, "CORE.md"))),
    de: bam([docChu(de), docChu(tepDapAn), ...lietKe(nguon).map((t) => t + docChu(path.join(nguon, t)))].join("\0")),
  };
}

module.exports = { danhSachBai, chuanBi, cham, maPhienBan };
