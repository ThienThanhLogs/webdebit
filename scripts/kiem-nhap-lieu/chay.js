#!/usr/bin/env node
// Bộ kiểm nhập liệu Sổ khách: tìm lỗi bằng chuỗi ngẫu nhiên, hoặc phát lại một chuỗi đã lưu. Dữ liệu giả, máy chủ giả, trình duyệt ẩn.
// Thiết kế, bất biến, cách đọc kết quả: specs/kiem-nhap-lieu.md.
//
//   node scripts/kiem-nhap-lieu/chay.js --chuoi 50 [--hat 7]      50 chuỗi, seed 7000 tới 7049
//   node scripts/kiem-nhap-lieu/chay.js --phut 15 --hat 7         chạy tới khi hết 15 phút
//   node scripts/kiem-nhap-lieu/chay.js --lai <file.json>         phát lại một chuỗi, kể từng bước và in nhật ký
//   thêm: --tat chen,dan  bỏ vài nhóm thao tác      --ra <thư mục>  lưu chuỗi đã rút gọn của lỗi mới
//         --goc <preview> chạy trên bản mã khác     --khong-rut     không rút gọn (nhanh, khi chỉ cần biết có lỗi hay không)
//         --json <file>   ghi tổng kết cho máy đọc    --hat 30.834  bắt đầu đúng seed 30834
//         --bo-the v425   coi thẻ đó như chưa ai khai, để thử xem lượt tìm có báo đỏ không
//         --lap 5         (với --lai) phát lại nhiều lần, so nhật ký từng chữ      --ban-goc  (với --lai) chuỗi trước khi rút gọn
//   node scripts/kiem-nhap-lieu/chay.js --nhanh                   cả bộ nhanh, dừng ở lỗi mới đầu tiên (dot-bien.js gọi)
//   node scripts/kiem-nhap-lieu/chay.js --co-dinh [--lap 5]       chỉ các seed cố định mà PR nào cũng chạy; --lap: phát lại có y hệt không
//   node scripts/kiem-nhap-lieu/chay.js --chon-xanh 24            tìm các seed chạy đúng hết trên bản này, để đưa vào nhanh.js
//   node scripts/kiem-nhap-lieu/chay.js --chon-co-dinh --chuoi 110 --hat 4   thêm vào seed-co-dinh.json các seed gặp lỗi đã có thẻ
//
// Thoát 1 khi có lỗi ngoài mọi vùng đã khai ở ca/ (lỗi mới), hoặc khi chính bộ kiểm hỏng; câu cuối nói rõ là loại nào. Lỗi trong vùng của
// một thẻ thì đếm và nêu dấu hiệu, không làm đỏ. Mỗi file ở --ra tự đủ để phát lại: chuỗi rút gọn, chuỗi gốc, nhật ký, seed, bản mã.

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { sinh, rutGon, ghiHut, dauHieu, chuDau, ke, doPhu, kePhu } = require("./chuoi.js");
const { choi, PREVIEW } = require("./nguoi-go.js");
const { docCa: docHet, xepLoai, boMoiThe, cungMatMat, doiChieu, soVoiMong, cungLoi, cungKieu } = require("./ca.js");
const { chayNhanh, SEED_CO_DINH } = require("./nhanh.js");
const { test } = require("../../cong-no-web-handoff/preview/shared-browser.js");

const doi = process.argv.slice(2);
const lay = (ten, mac) => (doi.includes(ten) ? doi[doi.indexOf(ten) + 1] : mac);
const goc = path.resolve(lay("--goc", PREVIEW));
const hat = Number(lay("--hat", 1)), phut = Number(lay("--phut", 0)), soChuoi = Number(lay("--chuoi", phut ? 1e6 : 20));
const hatDau = Math.round(hat * 1000), chuaKhai = lay("--bo-the", "").split(",").filter(Boolean), docCa = () => docHet().filter((c) => !chuaKhai.includes(c.the));
const tat = lay("--tat", "").split(",").filter(Boolean);
const giay = (t) => Math.round((Date.now() - t) / 1000);

const MAY = `${process.platform}, Node ${process.version}`;
const banMa = () => process.env.GITHUB_SHA ?? spawnSync("git", ["rev-parse", "HEAD"], { cwd: __dirname, encoding: "utf8" }).stdout?.trim() ?? null;
const keBuoc = (chuoi) => chuoi.buoc.map((b, i) => `  ${i + 1}. ${ke(b)}`);

// --lap: phát lại nhiều lần và so nhật ký từng chữ, để biết một lỗi có ổn định không trước khi đi tìm nguyên nhân.
async function phatLai(file) {
  const noiDung = JSON.parse(fs.readFileSync(file, "utf8")), chuoi = doi.includes("--ban-goc") ? noiDung.banGoc : noiDung.chuoi ?? noiDung;
  console.log(keBuoc(chuoi).join("\n"));
  const kq = await choi(chuoi, { goc });
  console.log(`\nNhật ký:\n${kq.vet.map((d) => `  ${d}`).join("\n")}\n\nLỗi: ${kq.loi.map((x) => `\n  [${x.loai}, ${x.luat}] ${x.ke}`).join("") || "không"}`);
  if (kq.hong) throw new Error(`bộ kiểm không chạy hết được chuỗi, chưa kết luận gì về web: ${kq.hong}`);
  if (kq.coBao.length) console.log(`Không lưu được nhưng màn có nêu: ${kq.coBao.map((x) => `${x.so} (${x.o})`).join(", ")}`);
  const lap = Number(lay("--lap", 1)), chu = (k) => JSON.stringify([k.loi, k.vet, k.hong]);
  let khac = 0;
  for (let i = 1; i < lap; i += 1) if (chu(await choi(chuoi, { goc })) !== chu(kq)) khac += 1;
  if (lap > 1) console.log(`Phát lại ${lap} lần: ${khac ? `${khac} lần khác lần đầu` : "lần nào cũng giống từng chữ"}.`);
  if (khac) throw new Error("phát lại không ổn định");
}

async function tim() {
  const batDau = Date.now(), daCo = docCa(), gap = new Map(), hong = [], ra = lay("--ra"), rut = !doi.includes("--khong-rut");
  // Rút gọn được thêm từng ấy phút sau khi hết giờ tìm, để cả lượt vẫn xong trong hạn của job và còn lưu được kết quả.
  const hanRut = batDau + (phut || 60) * 60_000 + 10 * 60_000;
  let chay = 0, hut = 0, chuoiHut = 0, coBao = 0, daGhi = 0, chayLaiMoiXong = 0;
  const unknown = [], canXem = [], phu = { viec: {}, soDinh: 0, soGo: 0 };
  const luu = (ten, noiDung) => {
    if (!ra) return;
    fs.mkdirSync(ra, { recursive: true });
    fs.writeFileSync(path.join(ra, `${ten.replace(/[^\w-]+/g, "_")}.json`), `${JSON.stringify(noiDung, null, 1)}\n`);
  };
  const tongKet = () => ({ banMa: banMa(), may: MAY, hatDau, chay, giay: giay(batDau), hut, chuoiHut, coBao, daGhi, chayLaiMoiXong, phu, unknown, canXem, hong, gap: [...gap] });
  // Bộ kiểm hỏng giữa chừng thì thử lại một lần: máy nghẽn thì lần sau chạy hết, còn hỏng lần nữa là hỏng thật.
  const choiChac = async (c) => { const k = await choi(c, { goc }); if (!k.hong) return k; const lai = await choi(c, { goc }); if (!lai.hong) chayLaiMoiXong += 1; return lai; };
  try {
    while (chay < soChuoi && (!phut || Date.now() - batDau < phut * 60_000)) {
      const kq = await choiChac(sinh(hatDau + chay, { tat })), chuoi = ghiHut(sinh(hatDau + chay, { tat }), kq.vetBuoc), nho = new Map();
      chay += 1;
      hut += kq.hut;
      chuoiHut += kq.hut ? 1 : 0;
      coBao += kq.coBao.length;
      daGhi += kq.lenh.filter((x) => x.status === 200).length;
      if (kq.hong) { hong.push({ hat: chuoi.hat, cau: kq.hong }); luu(`bo-kiem-hong_${chuoi.hat}`, { hong: kq.hong, hat: chuoi.hat, banMa: banMa(), may: MAY, vet: kq.vet, chuoi }); continue; }
      doPhu(phu, chuoi, kq);
      const chuaRo = [];
      const loiCua = async (c) => { const k = JSON.stringify(c.buoc) + c.nhip; if (!nho.has(k)) { const x = doiChieu(await choiChac(c), kq); nho.set(k, x); if (x.trangThai !== "xong") { unknown.push({ hat: chuoi.hat, vi: x.vi }); chuaRo.push({ vi: x.vi, chuoi: c }); } } return nho.get(k); };
      const xep = await xepLoai(chuoi, kq.loi, daCo, loiCua), theDaNhan = xep.map((x) => x.the).filter(Boolean);
      for (const { loi: gap1, the } of xep) {
        let loi = gap1;
        const dem = (dau, them) => { const m = gap.get(dau); if (m) { m.lan += 1; if (m.cacHat.length < 50) m.cacHat.push(chuoi.hat); return false; } gap.set(dau, { lan: 1, cacHat: [chuoi.hat], ...them }); return true; };
        const dauCu = (t) => `${t} ${loi.loai} ${loi.o?.split(":")[1] ?? "-"}`;
        if (the) { dem(dauCu(the), { the, hat: chuoi.hat, loi }); continue; }
        // Lưu chuỗi gốc ngay, trước khi rút gọn: rút gọn mất nhiều phút, job bị dừng giữa chừng vẫn còn thứ để phát lại.
        const goc0 = { the: null, ten: "", vung: [], hat: chuoi.hat, banMa: banMa(), may: MAY, loi, banGoc: chuoi }, tam = `chua-rut_${chuoi.hat}_${loi.loai}_${loi.o ?? ""}`;
        luu(tam, { ...goc0, rutGon: "chưa", mong: kq.loi.map(({ loai, o, so }) => ({ loai, o, so })), vet: kq.vet, chuoi });
        // Không thuộc riêng thẻ nào: hai lỗi cũ cùng gây ra, hay có lỗi mới. Bỏ hết thao tác của thẻ cũ mà vẫn còn thì là lỗi mới, và rút gọn đúng
        // phần còn lại đó: rút từ chuỗi đầy đủ thì có thể bỏ mất lỗi mới, chỉ còn lại lỗi cũ.
        // Phần còn lại mà chính nó chứng minh được là của một thẻ khác thì bỏ thêm thẻ đó rồi hỏi lại, tới khi hết lỗi hoặc còn thứ không thẻ nào nhận.
        let boThe = theDaNhan, chung, nhoLai, cuoi, dung, xepSau, theSau;
        for (;;) {
          chung = await boMoiThe(chuoi, gap1, daCo, boThe, loiCua, kq.loi);
          loi = chung.con ?? gap1;
          const tuDau = chung.con ? chung.chuoi : chuoi, bam = loi;
          nhoLai = rut ? await rutGon(tuDau, async (c) => { const k = await loiCua(c); return k.trangThai === "xong" && k.loi.some((x) => cungLoi(x, bam) || cungMatMat(x, bam)); }, { han: Math.min(hanRut, Date.now() + 5 * 60_000) }) : { chuoi: tuDau, lan: 0, het: false };
          cuoi = await choiChac(nhoLai.chuoi);
          dung = cuoi.loi.find((x) => cungLoi(x, bam)) ?? cuoi.loi.find((x) => cungMatMat(x, bam));
          xepSau = dung && (await xepLoai(nhoLai.chuoi, cuoi.loi, daCo, loiCua)).find((x) => cungKieu(x.loi, dung));
          theSau = xepSau?.the;
          if (!chung.con || !theSau || boThe.includes(theSau)) break;
          boThe = [...boThe, theSau];
        }
        const bo = () => { if (ra) fs.rmSync(path.join(ra, `${tam.replace(/[^\w-]+/g, "_")}.json`), { force: true }); };
        // Bỏ hết thao tác của thẻ cũ thì hết lỗi, hay chưa so được: không đỏ, nhưng để lại cả hai chuỗi và nêu mọi ô cùng kiểu.
        if (theSau && !chung.con) {
          canXem.push({ hat: chuoi.hat, loai: loi.loai, o: loi.o, cacO: [...new Set(kq.loi.filter((x) => cungKieu(x, loi)).map((x) => x.o))], theSau, vi: chung.kq.trangThai === "xong" ? "bỏ mọi thẻ cũ thì hết" : "bỏ mọi thẻ cũ thì chưa kết luận được" });
          luu(`can-xem_${chuoi.hat}_${loi.loai}_${loi.o ?? ""}`, { ...goc0, the: theSau, ...canXem.at(-1), mong: cuoi.loi.map(({ loai, o, so }) => ({ loai, o, so })), vet: kq.vet, chuoi: nhoLai.chuoi });
          dem(dauCu(theSau), { the: theSau, hat: chuoi.hat, loi });
          bo();
          continue;
        }
        const dau = `${chuDau(dauHieu(nhoLai.chuoi, dung ?? loi))}${dung ? "" : " | không ổn định"}${xepSau?.chuaRo ? " | chưa biết mới hay cũ" : ""}`;
        const laDau = dem(dau, { the: null, hat: chuoi.hat, loi: dung ?? loi, chuoi: nhoLai.chuoi, banGoc: chuoi });
        if (dung) { luu(laDau ? dau : `${dau}_${chuoi.hat}`, { ...goc0, rutGon: nhoLai.het ? "tới cùng" : "dừng giữa chừng", mong: cuoi.loi.map(({ loai, o, so }) => ({ loai, o, so })), vet: cuoi.vet, chuoi: nhoLai.chuoi }); bo(); }
        if (laDau) console.log(`\nLỖI MỚI [${dau}] hạt ${chuoi.hat}, giây ${giay(batDau)}, rút gọn ${nhoLai.lan} lần\n  ${loi.ke}\n${keBuoc(nhoLai.chuoi).join("\n")}`);
      }
      if (chuaRo.length) luu(`unknown_${chuoi.hat}`, { hat: chuoi.hat, banMa: banMa(), may: MAY, ten: "lượt đối chiếu chưa kết luận được, không phải là hết lỗi", loi: kq.loi, vet: kq.vet, doiChieu: chuaRo, chuoi });
    }
  } finally {
    if (lay("--json")) { fs.mkdirSync(path.dirname(path.resolve(lay("--json"))), { recursive: true }); fs.writeFileSync(lay("--json"), JSON.stringify(tongKet(), null, 1)); }
  }
  const moi = [...gap].filter(([, m]) => !m.the), cu = [...gap].filter(([, m]) => m.the);
  // Chuỗi bấm hụt nhiều, hay không lệnh nào tới sổ, là bộ kiểm không còn gõ được gì: "không có lỗi mới" lúc đó vô nghĩa.
  const mu = chay >= 10 && (chuoiHut / chay > 0.5 || daGhi < chay) ? `${chuoiHut}/${chay} chuỗi bấm hụt, chỉ ${daGhi} lệnh được ghi: bộ kiểm không còn gõ được như người` : null;
  const dong = [`${chay} chuỗi, ${giay(batDau)} giây (hạt ${hatDau} trở đi), ${daGhi} lệnh vào sổ, ${chuoiHut} chuỗi có bấm hụt, ${coBao} số không lưu được nhưng màn có nêu.`,
    `Phủ: ${kePhu(phu)} Phần hụt chưa được kiểm.`,
    `Lỗi mới: ${moi.map(([d, m]) => `${d} × ${m.lan}, hạt ${m.hat}`).join("; ") || "không"}.`,
    `Lỗi đã biết gặp lại: ${cu.map(([d, m]) => `${d} × ${m.lan}`).join("; ") || "không gặp"}.`,
    `Bộ kiểm hỏng: ${[...hong.map((x) => `hạt ${x.hat}: ${x.cau}`), ...(mu ? [mu] : [])].join("; ") || "không"}${chayLaiMoiXong ? `; ${chayLaiMoiXong} lượt phải chạy lại mới xong` : ""}.`,
    `Lượt đối chiếu unknown (không được tính là hết lỗi): ${unknown.length}${unknown.length ? `, ví dụ hạt ${unknown[0].hat}: ${unknown[0].vi}` : ""}.`,
    `Cần xem (rút gọn rồi mới vào thẻ cũ, chưa chắc chỉ có thẻ cũ): ${canXem.map((x) => `hạt ${x.hat} ${x.loai} ${x.cacO.join(", ")} → ${x.theSau}, ${x.vi}`).join("; ") || "không"}.`];
  console.log(`\n${dong.join("\n")}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const chiTiet = moi.map(([d, m]) => `\n#### Lỗi mới: ${d}\n\n${m.loi.ke}\n\n\`\`\`text\n${keBuoc(m.chuoi).join("\n")}\n\`\`\`\n\nBản mã ${banMa()}, hạt ${m.cacHat.join(", ")}. Tải artifact rồi chạy \`node scripts/kiem-nhap-lieu/chay.js --lai <file> --lap 3\`.\n`);
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Bộ kiểm nhập liệu\n\n${dong.map((d) => `- ${d}`).join("\n")}\n${chiTiet.join("")}`);
  }
  const vi = [...(moi.length ? [`${moi.length} lỗi mới chưa có trong scripts/kiem-nhap-lieu/ca/`] : []), ...(hong.length || mu ? ["bộ kiểm hỏng, phần đó chưa kết luận gì về web"] : [])];
  if (vi.length) throw new Error(vi.join("; "));
}
// Seed xanh có ích là seed làm được nhiều loại việc: bỏ chuỗi bấm hụt hay quá ít số, và mỗi seed phải thêm một tổ hợp nhóm thao tác mới.
async function chonXanh(can) {
  const lay = [], daCo = new Set();
  for (let h = hatDau; lay.length < can; h += 1) {
    const chuoi = sinh(h), dau = chuDau(dauHieu(chuoi, { loai: "" }));
    if (daCo.has(dau) || (JSON.stringify(chuoi).match(/"so":"/g) ?? []).length < 6) continue;
    const { loi, hut, hong } = await choi(chuoi, { goc });
    if (loi.length || hut || hong) continue;
    daCo.add(dau);
    lay.push(h);
    console.log(h, dau);
  }
  console.log(JSON.stringify(lay));
}

// Seed cố định phải so được từng lỗi một: làm trọn mọi bước, lỗi nào cũng đã có thẻ và không lượt đối chiếu nào unknown, ba lượt phát lại giống từng
// chữ. Chỉ lấy seed thêm được một kiểu lỗi hay một nhóm thao tác chưa có, để bộ này nhỏ.
async function chonCoDinh() {
  const file = path.join(__dirname, "seed-co-dinh.json"), daCo = docCa(), chon = [...SEED_CO_DINH], co = new Set();
  const dauCua = (h, mong) => [...mong.map((x) => `${x.the} ${x.loai} ${x.o.split(":")[1]}`), ...dauHieu(sinh(h), { loai: "" }).co];
  for (const x of chon) for (const d of dauCua(x.hat, x.mong)) co.add(d);
  for (let h = hatDau; h < hatDau + soChuoi; h += 1) {
    const chuoi = sinh(h), kq = await choi(chuoi, { goc });
    if (kq.hong || kq.hut || !kq.loi.length || kq.loi.some((x) => !x.o)) continue;
    const xep = await xepLoai(chuoi, kq.loi, daCo, async (c) => doiChieu(await choi(c, { goc }), kq));
    if (xep.some((x) => !x.the || x.chuaRo)) continue;
    const mong = kq.loi.map(({ loai, o, so }) => ({ the: xep.find((x) => cungKieu(x.loi, { loai, o })).the, loai, o, so })), dau = dauCua(h, mong), moi = dau.filter((d) => !co.has(d));
    if (!moi.length) continue;
    const chu = (k) => JSON.stringify([k.loi, k.vet, k.hut, k.hong]);
    if (chu(await choi(chuoi, { goc })) !== chu(kq) || chu(await choi(chuoi, { goc })) !== chu(kq)) { console.log(h, "phát lại không y hệt, bỏ"); continue; }
    for (const d of dau) co.add(d);
    chon.push({ hat: h, mong });
    console.log(h, moi.join(", "));
  }
  fs.writeFileSync(file, `[\n${chon.map((x) => ` ${JSON.stringify(x)}`).join(",\n")}\n]\n`);
}

async function coDinh() {
  const batDau = Date.now(), lap = Number(lay("--lap", 1)), sai = [];
  for (const { hat: h, mong } of SEED_CO_DINH) {
    let dau;
    for (let i = 0; i < lap; i += 1) {
      const kq = await choi(sinh(h), { goc }), { moi, het } = soVoiMong(kq.loi, mong), chu = JSON.stringify([kq.loi, kq.vet]);
      dau ??= chu;
      if (kq.hong || kq.hut || moi.length || het.length) sai.push(`hạt ${h}: ${kq.hong ?? `hụt ${kq.hut}, lỗi mới ${moi.join(", ") || "không"}, không còn ${het.join(", ") || "không"}`}`);
      if (chu !== dau) sai.push(`hạt ${h}: lượt ${i + 1} nhật ký khác lượt đầu`);
    }
  }
  console.log(`${SEED_CO_DINH.length} seed cố định × ${lap} lượt, ${giay(batDau)} giây, ${sai.length} chỗ sai.`);
  if (sai.length) throw new Error(sai.join("\n"));
}

async function nhanh() {
  const kq = await chayNhanh({ goc });
  if (lay("--json")) fs.writeFileSync(lay("--json"), JSON.stringify(kq));
  if (kq.hong) throw new Error(`bộ kiểm hỏng ở ${kq.hat}: ${kq.hong}`);
  if (kq.loi.length) throw new Error(`${kq.hat}: ${kq.loi[0].ke}`);
}

const viec = lay("--lai") ? () => phatLai(lay("--lai")) : doi.includes("--nhanh") ? nhanh : doi.includes("--co-dinh") ? coDinh : doi.includes("--chon-co-dinh") ? chonCoDinh : doi.includes("--chon-xanh") ? () => chonXanh(Number(lay("--chon-xanh"))) : tim;
test("bộ kiểm nhập liệu Sổ khách", { timeout: 3 * 3_600_000 }, viec);
