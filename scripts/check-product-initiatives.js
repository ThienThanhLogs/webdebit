// Kiểm hình thức hồ sơ initiative; bằng chứng và kết quả nghiệp vụ vẫn do AI/người dùng đối chiếu.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { CHECK } = require("./viec-do-dang.js");

const DIRECTORY = path.resolve(__dirname, "../product/initiatives");
// Năm bước của VIEC-KHONG-ROI-01, và `dung` khi dừng giữa chừng.
const STATUSES = new Set(["van-de", "chon", "lam", "len-web", "co-dung", "dung"]);
const SECTIONS = [
  "Problem and outcome", "Evidence and baseline", "Hypothesis and scope",
  "Success criteria and measurement", "Delivery and validation", "Next step",
];

function checkInitiative(file, text) {
  const errors = [];
  const field = name => {
    const matches = [...text.matchAll(new RegExp(`^- ${name}: (.+)$`, "gm"))];
    const value = matches[0]?.[1].trim() || "";
    if (matches.length !== 1 || !value) errors.push(`${name}: cần đúng một dòng có giá trị`);
    return value;
  };
  const id = field("ID");
  const status = field("Status");
  const updated = field("Updated");
  field("Area");
  const release = field("Release evidence");
  const validation = field("Validation evidence");
  if (!/^[A-Z][A-Z0-9]*-\d{3,}$/.test(id) || file !== `${id.toLowerCase()}.md`) {
    errors.push("ID phải khớp tên file chữ thường, mẫu SK-001.");
  }
  if (!STATUSES.has(status)) errors.push(`Status không hợp lệ: ${status}`);
  if (!isDay(updated)) errors.push("Updated phải là ngày YYYY-MM-DD hợp lệ.");
  for (const section of SECTIONS) {
    if (!text.split(/\r?\n/).includes("## " + section)) errors.push(`Thiếu mục ${section}.`);
  }
  if (["len-web", "co-dung"].includes(status) && (!release || release.toLowerCase() === "pending")) {
    errors.push("len-web/co-dung cần bằng chứng release.");
  }
  if (status === "len-web" && !text.split(/\r?\n/).some(line => CHECK.test(line))) {
    errors.push("len-web cần ngày kiểm lại: - [ ] Kiểm lại YYYY-MM-DD: <đếm gì, ở đâu>");
  }
  if (status === "co-dung" && (!validation || validation.toLowerCase() === "pending")) {
    errors.push("co-dung cần kết quả đã đếm.");
  }
  return errors;
}

// Dòng hẹn kiểm lại viết sai mẫu thì máy không đọc được, tới ngày không ai nhắc. Mẫu có chữ YYYY là câu hướng dẫn.
function badCheckLines(text) {
  return text.split(/\r?\n/).filter(line => /^\s*- \[ \] *kiểm lại/i.test(line) && !line.includes("YYYY")
    && !(CHECK.test(line) && isDay(CHECK.exec(line)[1])));
}

function isDay(text) {
  const day = new Date(text + "T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text;
}

function main() {
  const files = fs.readdirSync(DIRECTORY).filter(name => name.endsWith(".md") && name !== "_template.md");
  let count = 0;
  for (const file of files) {
    for (const error of checkInitiative(file, fs.readFileSync(path.join(DIRECTORY, file), "utf8"))) {
      console.error(`product/initiatives/${file}: ${error}`);
      count++;
    }
  }
  const root = path.resolve(__dirname, "..");
  const documents = spawnSync("git", ["ls-files", "-z", "*.md"], { cwd: root, encoding: "utf8" }).stdout.split("\0").filter(Boolean);
  for (const file of documents.filter(name => fs.existsSync(path.join(root, name)))) {
    for (const line of badCheckLines(fs.readFileSync(path.join(root, file), "utf8"))) {
      console.error(`${file}: hẹn kiểm lại sai mẫu "- [ ] Kiểm lại YYYY-MM-DD: <đếm gì>": ${line.trim().slice(0, 80)}`);
      count++;
    }
  }
  console.log(`${files.length} initiative, ${count} lỗi cấu trúc.`);
  process.exitCode = count ? 1 : 0;
}

module.exports = { checkInitiative, badCheckLines };
if (require.main === module) main();
