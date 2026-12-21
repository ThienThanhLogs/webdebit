// Kiểm hình thức hồ sơ initiative; bằng chứng và kết quả nghiệp vụ vẫn do AI/người dùng đối chiếu.
const fs = require("node:fs");
const path = require("node:path");

const DIRECTORY = path.resolve(__dirname, "../product/initiatives");
const STATUSES = new Set(["backlog", "discovery", "ready", "in-progress", "review", "released", "validated", "on-hold", "closed"]);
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
  const day = new Date(updated + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(updated) || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== updated) {
    errors.push("Updated phải là ngày YYYY-MM-DD hợp lệ.");
  }
  for (const section of SECTIONS) {
    if (!text.split(/\r?\n/).includes("## " + section)) errors.push(`Thiếu mục ${section}.`);
  }
  if (["released", "validated"].includes(status) && (!release || release.toLowerCase() === "pending")) {
    errors.push("Released/validated cần bằng chứng release.");
  }
  if (status === "validated" && (!validation || validation.toLowerCase() === "pending")) {
    errors.push("Validated cần kết quả kiểm chứng outcome.");
  }
  return errors;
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
  console.log(`${files.length} initiative, ${count} lỗi cấu trúc.`);
  process.exitCode = count ? 1 : 0;
}

module.exports = { checkInitiative };
if (require.main === module) main();
