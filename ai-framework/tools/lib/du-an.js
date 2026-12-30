// Hồ sơ dự án trong projects/<tên>/: cấu hình kiến trúc và con trỏ dạng `<tên>:<đường dẫn>` tới repo thật.
const fs = require("node:fs");
const path = require("node:path");
const { timNhayCam } = require("./nhay-cam.js");

function thuMucDuAn(goc, ten) {
  const dir = path.join(goc, "projects", ten);
  if (!/^[a-z0-9-]+$/.test(ten) || !fs.existsSync(dir)) {
    throw new Error(`không có dự án "${ten}". Có: ${fs.readdirSync(path.join(goc, "projects")).join(", ")}`);
  }
  return dir;
}

function docCauHinh(goc, ten) {
  const tep = path.join(thuMucDuAn(goc, ten), "kien-truc.json");
  if (!fs.existsSync(tep)) throw new Error(`dự án "${ten}" chưa có kien-truc.json`);
  return JSON.parse(fs.readFileSync(tep, "utf8"));
}

function timConTro(chu, ten) {
  return [...chu.matchAll(new RegExp(`\\b${ten}:([A-Za-z0-9._/-]+[A-Za-z0-9])`, "g"))].map((m) => m[1]);
}

// Quét projects/ và knowledge/. Có `repo` thì mỗi con trỏ của dự án đó phải là file hay thư mục có thật.
function kiemDuAn(goc, tenKiem, repo) {
  if (tenKiem) thuMucDuAn(goc, tenKiem);
  const gocRepo = repo && path.resolve(repo);
  if (gocRepo && !fs.existsSync(gocRepo)) throw new Error(`không thấy ${gocRepo}`);
  const loi = [];
  let soConTro = 0;
  const cacDuAn = fs.readdirSync(path.join(goc, "projects"));
  for (const thuMuc of ["projects", "knowledge"]) {
    for (const ten of fs.readdirSync(path.join(goc, thuMuc), { recursive: true }).map(String).filter((t) => t.endsWith(".md"))) {
      const chu = fs.readFileSync(path.join(goc, thuMuc, ten), "utf8");
      const hien = `${thuMuc}/${ten.split(path.sep).join("/")}`;
      if (thuMuc === "projects") for (const x of timNhayCam(chu)) loi.push(`${hien}:${x.dong}: có thể có ${x.ten}`);
      for (const duAn of tenKiem ? [tenKiem] : cacDuAn) {
        for (const tro of new Set(timConTro(chu, duAn))) {
          soConTro++;
          if (gocRepo && !fs.existsSync(path.join(gocRepo, tro))) loi.push(`${hien}: con trỏ hỏng ${duAn}:${tro}`);
        }
      }
    }
  }
  return { loi, soConTro };
}

module.exports = { docCauHinh, kiemDuAn };
