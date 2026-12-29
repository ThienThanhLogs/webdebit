#!/usr/bin/env node
// Bộ kiểm nhập liệu Sổ khách: tìm lỗi bằng chuỗi ngẫu nhiên, hoặc phát lại một chuỗi đã lưu. Dữ liệu giả, máy chủ giả, trình duyệt ẩn.
// Thiết kế, bất biến, cách đọc kết quả: specs/kiem-nhap-lieu.md.
//
//   node scripts/kiem-nhap-lieu/chay.js --chuoi 50 [--hat 7]      50 chuỗi, seed 7000 tới 7049
//   node scripts/kiem-nhap-lieu/chay.js --phut 15 --hat 7         chạy tới khi hết 15 phút
//   node scripts/kiem-nhap-lieu/chay.js --lai <file.json>         phát lại một chuỗi, kể từng bước và in nhật ký
//   thêm: --tat chen,dan  bỏ vài nhóm thao tác      --ra <thư mục>  lưu chuỗi đã rút gọn của lỗi mới
//         --goc <preview> chạy trên bản mã khác     --khong-rut     không rút gọn (nhanh, khi chỉ cần biết có lỗi hay không)
//         --json <file>   ghi tổng kết cho máy đọc
//   node scripts/kiem-nhap-lieu/chay.js --xanh                    chỉ các chuỗi xanh của bộ nhanh (dot-bien.js gọi)
//   node scripts/kiem-nhap-lieu/chay.js --chon-xanh 24            tìm các seed chạy đúng hết trên bản này, để đưa vào nhanh.js
//
// Thoát 1 khi có lỗi ngoài mọi vùng đã khai ở ca/ (lỗi mới). Lỗi trong vùng của một thẻ thì đếm và nêu dấu hiệu, không làm đỏ.

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { sinh, rutGon, dauHieu, chuDau, ke } = require("./chuoi.js");
const { choi, PREVIEW } = require("./nguoi-go.js");
const { docCa, caCua } = require("./ca.js");
const { chayXanh } = require("./nhanh.js");
const { test } = require("../../cong-no-web-handoff/preview/shared-browser.js");

const doi = process.argv.slice(2);
const lay = (ten, mac) => (doi.includes(ten) ? doi[doi.indexOf(ten) + 1] : mac);
const goc = path.resolve(lay("--goc", PREVIEW));
const hat = Number(lay("--hat", 1)), phut = Number(lay("--phut", 0)), soChuoi = Number(lay("--chuoi", phut ? 1e6 : 20));
const tat = lay("--tat", "").split(",").filter(Boolean);
const giay = (t) => Math.round((Date.now() - t) / 1000);

async function phatLai(file) {
  const noiDung = JSON.parse(fs.readFileSync(file, "utf8")), chuoi = noiDung.chuoi ?? noiDung;
  chuoi.buoc.forEach((b, i) => console.log(`  ${i + 1}. ${ke(b)}`));
  const kq = await choi(chuoi, { goc });
  console.log(`\nNhật ký:\n${kq.vet.map((d) => `  ${d}`).join("\n")}\n\nLỗi: ${kq.loi.map((x) => `\n  [${x.loai}, ${x.luat}] ${x.ke}`).join("") || "không"}`);
  if (kq.coBao.length) console.log(`Không lưu được nhưng màn có nêu: ${kq.coBao.map((x) => `${x.so} (${x.o})`).join(", ")}`);
}

async function tim() {
  const batDau = Date.now(), daCo = docCa(), gap = new Map();
  let chay = 0, hut = 0, coBao = 0;
  while (chay < soChuoi && (!phut || Date.now() - batDau < phut * 60_000)) {
    const chuoi = sinh(hat * 1000 + chay, { tat });
    chay += 1;
    const kq = await choi(chuoi, { goc });
    hut += kq.hut;
    coBao += kq.coBao.length;
    // Lỗi đầu tiên thường kéo theo lỗi ở các ô sau, nên mỗi chuỗi chỉ xét lỗi đầu. Lỗi thứ hai độc lập, nếu có, sẽ tự đứng đầu ở chuỗi khác:
    // mỗi chuỗi chỉ dùng vài nhóm thao tác (chuoi.js).
    for (const loi of kq.loi.slice(0, 1)) {
      const conLoi = async (c) => (await choi(c, { goc })).loi.some((x) => cung(x, loi));
      let the = (await caCua(chuoi, loi, daCo, conLoi))?.the, nho = { chuoi, lan: 0 };
      // Không thuộc riêng thẻ nào: lỗi mới, hoặc hai lỗi cũ cùng gây ra nên bỏ một thứ thì chưa hết. Rút gọn rồi hỏi lại lần nữa.
      if (!the && !doi.includes("--khong-rut")) {
        nho = await rutGon(chuoi, conLoi);
        the = (await caCua(nho.chuoi, loi, daCo, conLoi))?.the;
      }
      const cuoi = (await choi(nho.chuoi, { goc })).loi.find((x) => cung(x, loi)) ?? loi, dau = the ? `${the} ${loi.loai} ${loi.o?.split(":")[1] ?? "-"}` : chuDau(dauHieu(nho.chuoi, cuoi));
      const muc = gap.get(dau);
      if (muc) { muc.lan += 1; continue; }
      gap.set(dau, { lan: 1, the, hat: chuoi.hat, loi: cuoi, chuoi: nho.chuoi });
      if (the) continue;
      console.log(`\nLỖI MỚI [${dau}] hạt ${chuoi.hat}, giây ${giay(batDau)}, rút gọn ${nho.lan} lần\n  ${cuoi.ke}`);
      nho.chuoi.buoc.forEach((b, i) => console.log(`  ${i + 1}. ${ke(b)}`));
      const ra = lay("--ra");
      if (ra) {
        fs.mkdirSync(ra, { recursive: true });
        fs.writeFileSync(path.join(ra, `${dau.replace(/[^\w-]+/g, "_")}.json`), `${JSON.stringify({ the: null, ten: "", vung: [], mong: [{ loai: cuoi.loai, o: cuoi.o }], chuoi: nho.chuoi }, null, 1)}\n`);
      }
    }
  }
  const moi = [...gap].filter(([, m]) => !m.the), cu = [...gap].filter(([, m]) => m.the);
  const dong = [`${chay} chuỗi, ${giay(batDau)} giây (hạt ${hat}), ${hut} lần bấm hụt, ${coBao} số không lưu được nhưng màn có nêu.`,
    `Trong vùng đã khai: ${cu.map(([d, m]) => `${d} × ${m.lan}`).join("; ") || "không gặp"}.`, `Lỗi mới: ${moi.map(([d, m]) => `${d} × ${m.lan}, hạt ${m.hat}`).join("; ") || "không"}.`];
  console.log(`\n${dong.join("\n")}`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Bộ kiểm nhập liệu\n\n${dong.map((d) => `- ${d}`).join("\n")}\n`);
  if (lay("--json")) { fs.mkdirSync(path.dirname(path.resolve(lay("--json"))), { recursive: true }); fs.writeFileSync(lay("--json"), JSON.stringify({ chay, giay: giay(batDau), hut, coBao, gap: [...gap] }, null, 1)); }
  if (moi.length) throw new Error(`${moi.length} lỗi mới chưa có trong scripts/kiem-nhap-lieu/ca/`);
}
// Seed xanh có ích là seed làm được nhiều loại việc: bỏ chuỗi bấm hụt hay quá ít số, và mỗi seed phải thêm một tổ hợp nhóm thao tác mới.
async function chonXanh(can) {
  const lay = [], daCo = new Set();
  for (let h = hat * 1000; lay.length < can; h += 1) {
    const chuoi = sinh(h), dau = chuDau(dauHieu(chuoi, { loai: "" }));
    if (daCo.has(dau) || (JSON.stringify(chuoi).match(/"so":"/g) ?? []).length < 6) continue;
    const { loi, hut } = await choi(chuoi, { goc });
    if (loi.length || hut) continue;
    daCo.add(dau);
    lay.push(h);
    console.log(h, dau);
  }
  console.log(JSON.stringify(lay));
}

async function xanh() {
  const kq = await chayXanh({ goc });
  if (lay("--json")) fs.writeFileSync(lay("--json"), JSON.stringify(kq));
  if (kq.loi.length) throw new Error(`hạt ${kq.hat}: ${kq.loi[0].ke}`);
}
const cung = (a, b) => a.loai === b.loai && a.o?.split(":")[1] === b.o?.split(":")[1];

const viec = lay("--lai") ? () => phatLai(lay("--lai")) : doi.includes("--xanh") ? xanh : doi.includes("--chon-xanh") ? () => chonXanh(Number(lay("--chon-xanh"))) : tim;
test("bộ kiểm nhập liệu Sổ khách", { timeout: 3 * 3_600_000 }, viec);
