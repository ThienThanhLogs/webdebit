#!/usr/bin/env node
// Cài lỗi ngược: chép web ra một thư mục tạm, cố tình làm hỏng từng chỗ, rồi xem bộ nhanh (nhanh.js) có đỏ đúng lý do không.
// "Bộ kiểm xanh" chỉ có nghĩa khi bản hỏng làm nó đỏ. Không bao giờ sửa file trong checkout này.
//
//   node scripts/kiem-nhap-lieu/dot-bien.js            mọi lỗi cài (đối chứng: bản chép chưa hỏng phải xanh trước)
//   node scripts/kiem-nhap-lieu/dot-bien.js sai-o …    chỉ vài lỗi
//
// Thoát 1 khi một lỗi cài lọt lưới, bị bắt vì lý do khác, đối chứng đỏ, hoặc mã nguồn đã đổi nên chỗ cài không còn (sửa `tim` theo mã mới).

"use strict";

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const GOC = path.resolve(__dirname, "../..");
const UNG_DUNG = "cong-no-web-handoff/preview";

// tim → thay: một chỗ sửa; sua: nhiều chỗ, khi web chặn cùng một lỗi ở nhiều lớp. nhom: loại lỗi mà nó đại diện. luat: bộ kiểm phải đỏ vì một trong các bất biến này, đỏ vì lý do khác thì không tính là bắt được.
const LOI_CAI = [
  { ten: "sai-o", nhom: "sai ô", luat: ["I1"], file: "so-khach-v7-con-tro.js", ke: "Enter nhảy hai hàng thay vì một",
    tim: "row: step(rows, from, 'enter', todo) });", thay: "row: step(rows, { ...from, row: step(rows, from, 'enter', todo) }, 'enter', todo) });" },
  { ten: "mat-so", nhom: "mất số", luat: ["I2"], file: "so-khach-v7-edit-ui.js", ke: "bấm chuột ra ngoài ô thì số vừa gõ không được lưu",
    tim: "if (document.hasFocus() && editable.contains(input)) commit({ leaving: true, down: false });", thay: "if (document.hasFocus() && editable.contains(input)) { state = 'done'; editable.innerHTML = original; }" },
  { ten: "de-nhap", nhom: "ghi đè số đang gõ", luat: ["I1", "I2"], file: "so-khach-v7-ui.js", ke: "bản sổ mới về là vẽ lại ngay, kể cả lúc đang gõ dở (web chặn ở hai chỗ, phá cả hai)",
    sua: [["if (typingBox(asked) || ctx.midNumber()) { snapshot = data; paintWhenFree(); return true; }", ""],
      ["if (typing) paintWait = setTimeout(paintWhenFree, 300); else redraw();", "redraw(typing);"]] },
  { ten: "phan-hoi-cu", nhom: "phản hồi cũ", luat: ["I3"], file: "so-khach-v7-api.js", ke: "lượt đọc cũ về sau vẫn được nhận",
    tim: "if (snapshot && (generation < readInstalled || (snapshot.customer_id === next.customer_id && next.version < Math.max(snapshot.version, confirmed.version)))) return snapshot;", thay: "" },
  { ten: "bao-luu-sai", nhom: "báo lưu sai", luat: ["I2", "I4"], file: "so-khach-v7-api.js", ke: "máy chủ từ chối mà trang coi như đã lưu",
    tim: "if (!response.ok && result?.error !== 'NO_CHANGE') {\n            const refused", thay: "if (false) {\n            const refused" },
  { ten: "bao-chua-luu-sai", nhom: "báo lưu sai", luat: ["I4"], file: "so-khach-v7-api.js", ke: "đã lưu xong mà trang vẫn báo chưa lưu",
    tim: "          savedNow(item);\n", thay: "          notSaved(item, [], stale);\n" },
  { ten: "de-nguoi-khac", nhom: "đè số người khác", luat: ["I5"], file: "so-khach-v7-api.js", ke: "sổ vừa đổi thì tự lấy phiên bản mới rồi gửi lại, không hỏi ai",
    tim: "          if (unclearText || full) { lostLink(unclearText || stillBusy); return; }\n",
    thay: "          if (unclearText || full) { lostLink(unclearText || stillBusy); return; }\n          if (result?.error === 'STALE_LEDGER') { pending = null; await read({ gentle: true }); run.version = confirmed.version; continue; }\n" },
  { ten: "ghi-hai-lan", nhom: "ghi hai lần", luat: ["I6"], file: "so-khach-v7-api.js", ke: "Thử lại gửi như một lệnh mới nên một khoản phí ghi hai lần",
    tim: "headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });\n          const result = await response.json();",
    thay: "headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sent.unsure ? { ...body, idempotency_key: key(), expected_version: body.expected_version + 1 } : body) });\n          const result = await response.json();" },
  { ten: "roi-phu-phi", nhom: "mất số", luat: ["I2"], file: "so-khach-v7-edit-ui.js", ke: "lệnh giá không mang theo phụ phí nên phụ phí của chuyến bị xóa",
    tim: "other_fee_vnd: field === 'other_fee_vnd' ? value : now.other_fee_vnd }, `Đơn giá", thay: "other_fee_vnd: field === 'other_fee_vnd' ? value : null }, `Đơn giá" },
];

function chepWeb() {
  const thuMuc = fs.mkdtempSync(path.join(os.tmpdir(), "kiem-nhap-lieu-"));
  for (const phan of [UNG_DUNG, "scripts"]) fs.cpSync(path.join(GOC, phan), path.join(thuMuc, phan), { recursive: true, filter: (f) => !/[\\/]node_modules/.test(f) });
  return thuMuc;
}

// node_modules của checkout này, hoặc của checkout chính khi đang ở worktree.
function thuVien() {
  const lay = require.resolve("playwright/package.json", { paths: [GOC, ...(process.env.NODE_PATH ?? "").split(path.delimiter).filter(Boolean)] });
  return path.dirname(path.dirname(lay));
}

function chay(thuMuc) {
  const goi = spawnSync(process.execPath, [path.join(thuMuc, "scripts/build-so-khach-pack.js")], { encoding: "utf8" });
  if (goi.status !== 0) throw new Error(`không dựng được gói trang: ${goi.stderr}`);
  const ra = path.join(thuMuc, "ket-qua.json");
  fs.rmSync(ra, { force: true });
  const r = spawnSync(process.execPath, [path.join(__dirname, "chay.js"), "--xanh", "--goc", path.join(thuMuc, UNG_DUNG), "--json", ra], { encoding: "utf8", env: { ...process.env, NODE_PATH: thuVien() } });
  if (!fs.existsSync(ra)) throw new Error(`bộ nhanh không chạy được:\n${r.stdout}\n${r.stderr}`);
  return JSON.parse(fs.readFileSync(ra, "utf8"));
}

function main(chon) {
  const la = chon.filter((ten) => !LOI_CAI.some((x) => x.ten === ten));
  if (la.length) throw new Error(`không có lỗi cài tên ${la.join(", ")}`);
  const thuMuc = chepWeb(), dong = [];
  let hong = 0;
  try {
    const doiChung = chay(thuMuc);
    if (doiChung.loi.length) throw new Error(`đối chứng đỏ, chưa cài lỗi nào mà đã có lỗi: ${doiChung.loi[0].ke}`);
    console.log(`đối chứng: ${doiChung.lan} chuỗi, xanh`);
    for (const x of LOI_CAI.filter(({ ten }) => !chon.length || chon.includes(ten))) {
      const file = path.join(thuMuc, UNG_DUNG, x.file), goc = fs.readFileSync(file, "utf8"), chu = goc.replaceAll("\r\n", "\n");
      const cho = x.sua ?? [[x.tim, x.thay]];
      if (cho.some(([tim]) => chu.split(tim).length !== 2)) { hong += 1; dong.push(`KHÔNG CÀI ĐƯỢC ${x.ten}: mã ${x.file} đã đổi, sửa lại chỗ cài`); console.log(dong.at(-1)); continue; }
      fs.writeFileSync(file, cho.reduce((t, [tim, thay]) => t.replace(tim, () => thay), chu));
      const batDau = Date.now(), { loi, lan, hat } = chay(thuMuc), dung = loi.find((l) => x.luat.includes(l.luat));
      fs.writeFileSync(file, goc);
      if (!dung) hong += 1;
      dong.push(`${dung ? "bắt được" : loi.length ? "SAI LÝ DO" : "LỌT LƯỚI"} ${x.ten} (${x.nhom}: ${x.ke})${loi.length ? `; chuỗi thứ ${lan} (${hat}), ${(dung ?? loi[0]).luat} ${(dung ?? loi[0]).ke}` : ""}; ${Math.round((Date.now() - batDau) / 1000)} giây`);
      console.log(dong.at(-1));
    }
  } finally { fs.rmSync(thuMuc, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Lỗi cài sẵn\n\n${dong.map((d) => `- ${d}`).join("\n")}\n`);
  if (hong) process.exitCode = 1;
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { LOI_CAI, UNG_DUNG };
