"use strict";
const { context } = require("./lib/project-context");
const { readGit } = require("./lib/relay-cli");
if (process.argv.slice(2).join(" ") !== "webdebit so-khach") {
  console.error("Dùng: node tools/project-context.js webdebit so-khach");
  process.exitCode = 2;
} else {
  try {
    const c = context(args => readGit("D:/webdebit", args));
    console.log(`# Hồ sơ nhập liệu Sổ khách\nNguồn ${c.ref}, SHA ${c.sha}\n` +
      "Chỉ đọc ref local đã commit, không chứng minh PR/CI hay triển khai hiện tại. Không đọc thay đổi chưa commit.\n" +
      "Phạm vi đã giao phải lấy từ quyết định dưới đây. Một bảng lộ trình không tự cấp quyền triển khai.\n" +
      `\n${c.decision}\n\n${c.stages}\n\n${c.open}\n` +
      `\nĐọc sâu đúng bản bằng git -C D:/webdebit show ${c.sha}:specs/kiem-nhap-lieu.md\n`);
  } catch(e) {console.error(e.message); process.exitCode = 1;}
}
