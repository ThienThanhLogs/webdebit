// Gộp JS và CSS của Sổ khách theo so-khach-v7-live.pack.json.
// Trang chỉ tải prefetch, một file CSS và một file JS. Sửa file nguồn rồi chạy:
//   node scripts/build-so-khach-pack.js

const fs = require("node:fs");
const path = require("node:path");

const PREVIEW = path.join(__dirname, "..", "cong-no-web-handoff", "preview");
const MANIFEST = path.join(PREVIEW, "so-khach-v7-live.pack.json");

function build() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const join = (names, banner, sep) => {
    const parts = names.map((name) => fs.readFileSync(path.join(PREVIEW, name), "utf8").replace(/\s*$/, ""));
    return `${banner}\n${parts.join(sep)}\n`;
  };
  return {
    js: join(manifest.js, "/* Gói JS Sổ khách. Sinh bởi scripts/build-so-khach-pack.js. */", "\n;\n"),
    css: join(manifest.css, "/* Gói CSS Sổ khách. Sinh bởi scripts/build-so-khach-pack.js. */", "\n"),
  };
}

function write() {
  const packed = build();
  fs.writeFileSync(path.join(PREVIEW, "so-khach-v7-pack.js"), packed.js);
  fs.writeFileSync(path.join(PREVIEW, "so-khach-v7-pack.css"), packed.css);
}

if (require.main === module) write();

module.exports = { build, write };
