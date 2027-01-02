#!/usr/bin/env node
// Bộ kiểm nhập liệu Sổ khách: tìm lỗi bằng chuỗi ngẫu nhiên, hoặc phát lại một chuỗi đã lưu. Dữ liệu giả, máy chủ giả, trình duyệt ẩn.
// Thiết kế, bất biến, cách đọc kết quả: specs/kiem-nhap-lieu.md.
//
//   node scripts/kiem-nhap-lieu/chay.js --chuoi 50 [--hat 7]      lượt đầy đủ: 50 chuỗi, seed 7000 tới 7049, mọi thao tác
//   node scripts/kiem-nhap-lieu/chay.js --luot sach --chuoi 50    lượt sạch: bỏ các thao tác ở NGOAI_SACH (chuoi.js), web hôm nay phải không sai gì
//   node scripts/kiem-nhap-lieu/chay.js --phut 15 --hat 7         chạy tới khi hết 15 phút
//   node scripts/kiem-nhap-lieu/chay.js --lai <file.json>         phát lại một chuỗi, kể từng bước và in nhật ký
//   thêm: --tat chen,dan  bỏ vài nhóm thao tác      --ra <thư mục>  chỗ lưu chuỗi (không có thì lưu ở thư mục tạm, in ra ở cuối)
//         --goc <preview> chạy trên bản mã khác     --json <file>   ghi tổng kết cho máy đọc
//         --hat 30.834    bắt đầu đúng seed 30834
//         --lap 5         (với --lai) phát lại nhiều lần, so nhật ký từng chữ      --ban-goc  (với --lai) chuỗi trước khi rút gọn
//         --rut [--loi 2] (với --lai) tìm chuỗi ngắn hơn còn ra đúng lỗi thứ 2, ghi cạnh file cũ. Chỉ để người đọc điều tra, không đổi kết quả nào
//   node scripts/kiem-nhap-lieu/chay.js --nhanh                   cả bộ nhanh, dừng ở lỗi mới đầu tiên (dot-bien.js gọi)
//   node scripts/kiem-nhap-lieu/chay.js --co-dinh [--lap 5]       chỉ các seed cố định mà PR nào cũng chạy; --lap: phát lại có y hệt không
//   node scripts/kiem-nhap-lieu/chay.js --chon-xanh 24            tìm các seed chạy đúng hết trên bản này, để đưa vào nhanh.js
//
// Lượt tìm thoát 0 chỉ khi mọi chuỗi chạy trọn và không vi phạm gì. Vi phạm ở chuỗi ngẫu nhiên luôn là "chưa nhận diện", kể cả khi giống một lỗi đã
// có thẻ; bấm hụt hay bộ kiểm hỏng là "không kết luận được". Cả hai đều đỏ và đều được lưu: seed, bản mã, chuỗi nguyên bản, nhật ký, mọi vi phạm.

"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { NHOM, NGOAI_SACH, KEM_SACH, sinh, sinhCoDinh, rutGon, dauHieu, chuDau, ke, doPhu, kePhu } = require("./chuoi.js");
const { choi, PREVIEW } = require("./nguoi-go.js");
const { soVoiMong, ketQua, cungLoi } = require("./ca.js");
const { chayNhanh, SEED_CO_DINH } = require("./nhanh.js");
const { test } = require("../../cong-no-web-handoff/preview/shared-browser.js");

const doi = process.argv.slice(2);
const lay = (ten, mac) => (doi.includes(ten) ? doi[doi.indexOf(ten) + 1] : mac);
const goc = path.resolve(lay("--goc", PREVIEW));
const hat = Number(lay("--hat", 1)), phut = Number(lay("--phut", 0)), soChuoi = Number(lay("--chuoi", phut ? 1e6 : 20));
const hatDau = Math.round(hat * 1000);
const tat = lay("--tat", "").split(",").filter(Boolean);
const giay = (t) => Math.round((Date.now() - t) / 1000);

const MAY = `${process.platform}, Node ${process.version}`;
// Ghi vào mọi file lưu: chạy khi còn sửa dở thì phải nói ra, không thì chuỗi mang SHA của một bản chưa từng chạy nó.
const git = (...x) => spawnSync("git", x, { cwd: path.join(__dirname, "../.."), encoding: "utf8" }).stdout?.trim() ?? "";
let ma;
const banMa = () => process.env.GITHUB_SHA ?? (ma ??= `${git("rev-parse", "HEAD")}${git("status", "--porcelain", "--", "scripts", "cong-no-web-handoff") ? " và sửa dở" : ""}`);
const keBuoc = (chuoi) => chuoi.buoc.map((b, i) => `  ${i + 1}. ${ke(b)}`);

// --lap: phát lại nhiều lần và so nhật ký từng chữ, để biết một lỗi có ổn định không trước khi đi tìm nguyên nhân.
async function phatLai(file) {
  const noiDung = JSON.parse(fs.readFileSync(file, "utf8")), chuoi = doi.includes("--ban-goc") ? noiDung.banGoc : noiDung.chuoi ?? noiDung;
  // Chuỗi lượt sạch đã lưu thì xét lại bằng đúng luật của lượt sạch.
  const cach = { goc, sach: lay("--luot", noiDung.luot) === "sach" };
  console.log(keBuoc(chuoi).join("\n"));
  const kq = await choi(chuoi, cach);
  console.log(`\nNhật ký:\n${kq.vet.map((d) => `  ${d}`).join("\n")}\n\nLỗi: ${kq.loi.map((x) => `\n  [${x.loai}, ${x.luat}] ${x.ke}`).join("") || "không"}`);
  if (kq.hong) throw new Error(`bộ kiểm không chạy hết được chuỗi, chưa kết luận gì về web: ${kq.hong}`);
  if (kq.hut) console.log(`Bấm hụt bước ${kq.vetBuoc.filter((b) => b.hut).map((b) => b.ma + 1).join(", ")}: phần đó chưa được kiểm.`);
  if (kq.coBao.length) console.log(`Không lưu được nhưng màn có nêu: ${kq.coBao.map((x) => `${x.so} (${x.o})`).join(", ")}`);
  const lap = Number(lay("--lap", 1)), chu = (k) => JSON.stringify([k.loi, k.vet, k.hong]);
  let khac = 0;
  for (let i = 1; i < lap; i += 1) if (chu(await choi(chuoi, cach)) !== chu(kq)) khac += 1;
  if (lap > 1) console.log(`Phát lại ${lap} lần: ${khac ? `${khac} lần khác lần đầu` : "lần nào cũng giống từng chữ"}.`);
  if (khac) throw new Error("phát lại không ổn định");
  if (doi.includes("--rut")) await rutChuoi(file, chuoi, kq.loi, cach);
  if (kq.hut && !kq.loi.length) throw new Error("không thấy vi phạm nhưng có bước bấm hụt: chưa kết luận được gì về web");
}

// Chuỗi rút gọn là một chuỗi khác, chỉ giúp người đọc thấy nhanh hơn. Kết quả của lượt tìm đã chốt từ chuỗi nguyên bản, không đọc lại từ đây.
async function rutChuoi(file, chuoi, cacLoi, cach) {
  const loi = cacLoi[Number(lay("--loi", 1)) - 1];
  if (!loi) throw new Error("chuỗi này không có lỗi thứ đó để rút gọn");
  const con = async (c) => { const k = await choi(c, cach); return !k.hong && !k.hut && k.loi.some((x) => cungLoi(x, loi)); };
  const { chuoi: ngan, lan, het } = await rutGon(chuoi, con, { han: Date.now() + (phut || 10) * 60_000 }), cuoi = await choi(ngan, cach);
  const ra = path.join(path.dirname(file), `rut-gon_${path.basename(file, ".json")}_${loi.loai}_${loi.o ?? ""}.json`.replaceAll(":", "-"));
  fs.writeFileSync(ra, `${JSON.stringify({ hat: chuoi.hat, ...(cach.sach && { luot: "sach" }), banMa: banMa(), may: MAY, rutGon: het ? "tới cùng" : "dừng giữa chừng", loi, mong: cuoi.loi.map(({ loai, o, so }) => ({ loai, o, so })), vet: cuoi.vet, chuoi: ngan, banGoc: chuoi }, null, 1)}\n`);
  console.log(`\nRút gọn ${lan} lần thử, ${het ? "tới cùng" : "dừng giữa chừng"}, còn ${ngan.buoc.length}/${chuoi.buoc.length} bước:\n${keBuoc(ngan).join("\n")}\nGhi ở ${ra}`);
}

// ---- Lượt tìm bằng chuỗi ngẫu nhiên ----
// Không đoán vi phạm nào là "lỗi cũ" rồi bỏ qua: mọi chuỗi không chạy trọn hoặc có vi phạm đều được lưu nguyên và làm đỏ (ketQua ở ca.js).
// Trước đây lượt tìm bỏ bớt thao tác khỏi chuỗi rồi chạy lại để đoán nguyên nhân; chuỗi đã đổi là việc của một người khác, nên đoán sai.
const TEN = { "chua-nhan-dien": "Vi phạm chưa nhận diện", "khong-ket-luan": "Không kết luận được", "khop-baseline": "Khớp baseline" };
const phamVi = (luot, tatLuot) => `lượt ${luot === "sach" ? "sạch" : "đầy đủ"}, ${tatLuot.length ? `KHÔNG kiểm: ${[...tatLuot.map((k) => NGOAI_SACH[k] ?? k), ...(luot === "sach" ? KEM_SACH : [])].join(", ")}` : "mọi nhóm thao tác của bộ sinh"}`;

async function tim() {
  const luot = lay("--luot", "day-du"), batDau = Date.now();
  if (!["sach", "day-du"].includes(luot)) throw new Error(`--luot chỉ nhận sach hay day-du, không có "${luot}"`);
  const tatLuot = [...new Set([...(luot === "sach" ? Object.keys(NGOAI_SACH) : []), ...tat])], la = tatLuot.filter((k) => k !== "hang-rieng" && !(k in NHOM) || k === "gia");
  if (la.length) throw new Error(`không tắt được nhóm ${la.join(", ")}`);
  let ra = lay("--ra"), chay = 0, coBao = 0, daGhi = 0;
  const dem = { "chua-nhan-dien": [], "khong-ket-luan": [], dat: [] }, kieu = new Map(), phu = { viec: {}, soDinh: 0, soGo: 0 };
  const luu = (ten, noiDung) => {
    ra ??= fs.mkdtempSync(path.join(os.tmpdir(), "kiem-nhap-lieu-tim-"));
    fs.mkdirSync(ra, { recursive: true });
    fs.writeFileSync(path.join(ra, `${ten}.json`), `${JSON.stringify(noiDung, null, 1)}\n`);
  };
  const tongKet = () => ({ banMa: banMa(), may: MAY, luot, phamVi: phamVi(luot, tatLuot), khongKiem: tatLuot, hatDau, chay, giay: giay(batDau), dat: dem.dat.length, chuaNhanDien: dem["chua-nhan-dien"], khongKetLuan: dem["khong-ket-luan"], kieu: Object.fromEntries(kieu), coBao, daGhi, phu });
  try {
    while (chay < soChuoi && (!phut || Date.now() - batDau < phut * 60_000)) {
      const chuoi = sinh(hatDau + chay, { tat: tatLuot }), kq = await choi(chuoi, { goc, sach: luot === "sach" }), kl = ketQua(kq);
      chay += 1;
      coBao += kq.coBao.length;
      daGhi += kq.lenh.filter((x) => x.status === 200).length;
      doPhu(phu, chuoi, kq);
      const hutO = (kq.vetBuoc ?? []).filter((b) => b.hut).map((b) => b.ma), vi = [...(kq.hong ? [`bộ kiểm hỏng: ${kq.hong}`] : []), ...(hutO.length ? [`bấm hụt bước ${hutO.map((ma) => ma + 1).join(", ")}`] : [])].join("; ");
      dem[kl].push(kl === "dat" ? chuoi.hat : { hat: chuoi.hat, ...(vi && { vi }), ...(kq.loi.length && { loi: kq.loi }) });
      if (kl === "dat") continue;
      luu(`${kl}_${chuoi.hat}`, { ketQua: kl, vi: vi || null, hat: chuoi.hat, luot, khongKiem: tatLuot, banMa: banMa(), may: MAY, loi: kq.loi, vetBuoc: kq.vetBuoc, vet: kq.vet, chuoi });
      for (const x of kq.loi) {
        const ten = `${x.loai} ${x.o?.split(":")[1] ?? "-"}`, k = kieu.get(ten) ?? { lan: 0, hat: [], ke: x.ke };
        k.lan += 1;
        if (!k.hat.includes(chuoi.hat)) k.hat.push(chuoi.hat);
        kieu.set(ten, k);
      }
    }
  } finally {
    if (lay("--json")) { fs.mkdirSync(path.dirname(path.resolve(lay("--json"))), { recursive: true }); fs.writeFileSync(lay("--json"), JSON.stringify(tongKet(), null, 1)); }
  }
  const { "chua-nhan-dien": moi, "khong-ket-luan": chuaRo, dat } = dem, soLoi = moi.reduce((n, x) => n + x.loi.length, 0), viDu = (ds) => (ds.length ? `, hạt ${ds.slice(0, 5).map((x) => x.hat ?? x).join(", ")}${ds.length > 5 ? "…" : ""}` : "");
  // Chạy được mà gần như không ghi gì là bộ kiểm không còn gõ được như người: "không vi phạm" lúc đó vô nghĩa.
  const mu = !chay ? "không chuỗi nào được chạy" : chay >= 10 && daGhi < chay ? `${chay} chuỗi mà chỉ ${daGhi} lệnh vào sổ: bộ kiểm không còn gõ được như người` : null;
  const doVi = [...(moi.length ? [`${moi.length} chuỗi có vi phạm chưa nhận diện`] : []), ...(chuaRo.length ? [`${chuaRo.length} chuỗi không kết luận được`] : []), ...(mu ? [mu] : [])];
  const dong = [`Phạm vi: ${phamVi(luot, tatLuot)}.`,
    `Kết luận: ${doVi.length ? `KHÔNG ĐẠT, ${doVi.join("; ")}` : `đạt trong phạm vi trên, không nói gì về ngoài phạm vi`}.`,
    `${chay} chuỗi, ${giay(batDau)} giây (hạt ${hatDau} trở đi), ${daGhi} lệnh vào sổ, ${coBao} số không lưu được nhưng màn có nêu.`,
    `${TEN["chua-nhan-dien"]}: ${moi.length} chuỗi, ${soLoi} vi phạm${viDu(moi)}.`,
    `${TEN["khong-ket-luan"]}: ${chuaRo.length} chuỗi${viDu(chuaRo)}${moi.some((x) => x.vi) ? `; thêm ${moi.filter((x) => x.vi).length} chuỗi có vi phạm mà cũng chưa chạy trọn` : ""}.`,
    `${TEN["khop-baseline"]}: không áp dụng, chuỗi ngẫu nhiên không có danh sách lỗi đã khai.`,
    `Chạy trọn, không vi phạm: ${dat.length} chuỗi.`,
    `Phủ: ${kePhu(phu)} Phần hụt chưa được kiểm.`,
    ...(moi.length || chuaRo.length ? [`Đã lưu ${moi.length + chuaRo.length} chuỗi nguyên bản ở ${ra}`] : [])];
  const theoKieu = [...kieu].sort(([, a], [, b]) => b.lan - a.lan).map(([ten, k]) => `${ten}: ${k.lan} vi phạm ở ${k.hat.length} chuỗi, ví dụ hạt ${k.hat[0]}: ${k.ke}`);
  console.log(`\n${dong.join("\n")}${theoKieu.length ? `\nTheo loại và cột (chỉ để đọc, không phải nguyên nhân):\n${theoKieu.map((d) => `  ${d}`).join("\n")}` : ""}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const chiTiet = theoKieu.length ? `\n#### Theo loại và cột\n\nChỉ để đọc, không phải nguyên nhân.\n\n${theoKieu.map((d) => `- ${d}`).join("\n")}\n\nTải artifact rồi chạy \`node scripts/kiem-nhap-lieu/chay.js --lai <file> --lap 3\`; thêm \`--rut\` để có chuỗi ngắn hơn.\n` : "";
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Nhập liệu, lượt ${luot === "sach" ? "sạch" : "đầy đủ"}\n\n${dong.map((d) => `- ${d}`).join("\n")}\n${chiTiet}`);
  }
  if (doVi.length) throw new Error(doVi.join("; "));
}

// Seed xanh có ích là seed làm được nhiều loại việc: bỏ chuỗi bấm hụt hay quá ít số, và mỗi seed phải thêm một tổ hợp nhóm thao tác mới.
async function chonXanh(can) {
  const lay = [], daCo = new Set();
  for (let h = hatDau; lay.length < can; h += 1) {
    const chuoi = sinhCoDinh(h), dau = chuDau(dauHieu(chuoi, { loai: "" }));
    if (daCo.has(dau) || (JSON.stringify(chuoi).match(/"so":"/g) ?? []).length < 6) continue;
    const { loi, hut, hong } = await choi(chuoi, { goc });
    if (loi.length || hut || hong) continue;
    daCo.add(dau);
    lay.push(h);
    console.log(h, dau);
  }
  console.log(JSON.stringify(lay));
}

async function coDinh() {
  const batDau = Date.now(), lap = Number(lay("--lap", 1)), sai = [];
  let khop = 0;
  for (const { hat: h, mong } of SEED_CO_DINH) {
    let dau;
    for (let i = 0; i < lap; i += 1) {
      const kq = await choi(sinhCoDinh(h), { goc }), { moi, het } = soVoiMong(kq.loi, mong), chu = JSON.stringify([kq.loi, kq.vet]);
      khop += ketQua(kq, mong) === "khop-baseline" ? 1 : 0;
      dau ??= chu;
      if (ketQua(kq, mong) !== "khop-baseline") sai.push(`hạt ${h}: ${kq.hong ?? `hụt ${kq.hut}, lỗi mới ${moi.join(", ") || "không"}, không còn ${het.join(", ") || "không"}`}`);
      if (chu !== dau) sai.push(`hạt ${h}: lượt ${i + 1} nhật ký khác lượt đầu`);
    }
  }
  console.log(`${SEED_CO_DINH.length} seed cố định × ${lap} lượt, ${giay(batDau)} giây, ${khop} lượt khớp baseline, ${sai.length} chỗ sai.`);
  if (sai.length) throw new Error(sai.join("\n"));
}

async function nhanh() {
  const kq = await chayNhanh({ goc, sach: lay("--luot") === "sach" });
  if (lay("--json")) fs.writeFileSync(lay("--json"), JSON.stringify(kq));
  if (kq.hong) throw new Error(`bộ kiểm hỏng ở ${kq.hat}: ${kq.hong}`);
  if (kq.loi.length) throw new Error(`${kq.hat}: ${kq.loi[0].ke}`);
}

const viec = lay("--lai") ? () => phatLai(lay("--lai")) : doi.includes("--nhanh") ? nhanh : doi.includes("--co-dinh") ? coDinh : doi.includes("--chon-xanh") ? () => chonXanh(Number(lay("--chon-xanh"))) : tim;
test("bộ kiểm nhập liệu Sổ khách", { timeout: 3 * 3_600_000 }, viec);
