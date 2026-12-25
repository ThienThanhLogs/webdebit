#!/usr/bin/env node
// Đo việc trên Sổ khách, trước và sau một lần đổi giao diện (SK-001). Cùng sổ bịa, cùng sáu việc, cùng cỡ màn 1265×560 cho hai bản.
//
//   node scripts/do-so-khach.js            dựng plans/do-so-khach/do-so-khach.html: một file, mở bằng Chrome là người nhập làm được
//   node scripts/do-so-khach.js --may      dựng xong cho máy làm sáu việc bằng đường ngắn nhất của từng bản, in số lần bấm, gõ phím, lăn chuột
//   … --cu <ref>                           bản "cũ" (mặc định 5d607e14, bản người dùng dùng tới sáng 23/12/2026)
//   … --moi <ref>                          bản "mới" (mặc định file đang có trong worktree)
//   … --ra <file>                          ghi ra chỗ khác, để đo lại mà không đè file đang gửi cho người làm
//
// Máy đo được bấm, phím, lăn và số dòng thấy lúc mở. Máy không đo được thời gian đọc, nhầm lẫn, chỗ phải hỏi: phần đó cần người nhập làm
// (docs/do-viec-so-khach.md). Đường của máy là đường ngắn nhất màn cho phép, không phải cách người dùng thật sẽ đi.
"use strict";
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { build } = require("../cong-no-web-handoff/preview/ban-thu.js");

const ROOT = path.resolve(__dirname, "..");
const RA = path.join(ROOT, "plans", "do-so-khach", "do-so-khach.html");   // plans/ không vào git; dựng lại lúc nào cũng ra đúng bản này
const BAN_CU = "5d607e14";
const doc = name => fs.readFileSync(path.join(__dirname, name), "utf8");

/* Chạy trong khung, trước mọi script của màn: giữ "hôm nay" cố định, đếm thao tác, dựng máy chủ giả, báo cho trang ra đề ở ngoài. */
function trongKhung() {
  /* global DoSoKhach, BanThu */
  const Goc = Date, lech = Goc.parse(`${DoSoKhach.HOM_NAY}T09:00:00+07:00`) - Goc.now();
  window.Date = class extends Goc {
    constructor(...a) { if (a.length) super(...a); else super(Goc.now() + lech); }
    static now() { return Goc.now() + lech; }
  };
  const bao = tin => parent.postMessage({ doSoKhach: true, ...tin }, "*");
  const dem = { bam: 0, phim: 0, lan: 0 }, them = (loai, n) => { dem[loai] += n; bao({ loai: "dem", dem }); };
  addEventListener("pointerdown", () => them("bam", 1), true);
  addEventListener("keydown", e => { if (!e.repeat && !/^(Shift|Control|Alt|AltGraph|Meta|CapsLock)$/.test(e.key)) them("phim", 1); }, true);
  addEventListener("wheel", e => them("lan", Math.abs(e.deltaY) / 100), { capture: true, passive: true });
  DoSoKhach.moMayChu(BanThu, new URLSearchParams(location.search).get("bo") === "B" ? "B" : "A", viec => bao({ loai: "ghi", viec }));
  const cho = setInterval(() => {
    if (!document.querySelector(".trip-card")) return;
    clearInterval(cho);
    document.querySelector("[data-ban-thu]")?.remove();   // nhãn nổi che số ở góc; dải ra đề phía trên đã nói là dữ liệu bịa
    setTimeout(() => bao({ loai: "san-sang" }), 300);
  }, 50);
}

function dung({ cu = BAN_CU, moi } = {}) {
  const duLieu = doc("do-so-khach-du-lieu.js"), data = `${duLieu}\n(${trongKhung})();`;
  const trang = Object.fromEntries([["cu", cu], ["moi", moi]].map(([ten, ref]) => [ten, build({ page: "so-khach-v7-live.html", data, ref })
    .replace(/^\uFEFF/, "")]));   // document.write coi dấu BOM là chữ đứng trước doctype: trang rơi vào chế độ tương thích, lệch bố cục
  // Kết quả chép ra ghi kèm commit của hai bản, để lượt đo sau biết đang so với bản nào ("-dirty": còn sửa chưa commit).
  const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim();
  const ma = ref => (ref ? git("rev-parse", "--short=8", ref) : git("describe", "--always", "--dirty", "--abbrev=8", "--exclude=*"));
  return doc("do-so-khach.html").replace("/*__DU_LIEU__*/", () => duLieu)
    .replace("/*__TRANG__*/null", () => JSON.stringify({ ...trang, ma: { cu: ma(cu), moi: ma(moi) } }).replace(/</g, "\\u003c"));
}

/* Tay lái của máy trong khung: chỉ đọc, chỉ bấm chỗ đang thấy trọn; chưa thấy thì lăn chuột từng nấc 100px như người dùng. */
function tayLai(trang, khung) {
  const thay = (...a) => khung.evaluate(([s, so, trongO]) => {   // `so`: chỉ lấy phần tử có dãy số này; `trongO`: đọc chữ của ô con này
    const e = [...document.querySelectorAll(s)].find(x => x.getClientRects().length && x.textContent.replace(/\D/g, "").includes(so));
    if (!e) return null;
    const hang = e.closest("tr[data-row]") ?? e, b = e.getBoundingClientRect(), h = hang.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    const trong = (px, py) => { const t = document.elementFromPoint(px, py); return t !== null && (hang.contains(t) || t.contains(e)); };
    let cuon = e.parentElement;   // lăn trên khung cuộn chứa ô (khung ghi phiếu của bản cũ có thanh cuộn riêng)
    while (cuon && !(/auto|scroll/.test(getComputedStyle(cuon).overflowY) && cuon.scrollHeight > cuon.clientHeight + 1)) cuon = cuon.parentElement;
    const c = cuon?.getBoundingClientRect();
    return { x, y, chu: (trongO ? e.querySelector(trongO) : e).textContent.trim(), ro: h.top >= 0 && h.bottom <= innerHeight && trong(x, h.top + 3) && trong(x, h.bottom - 3), xuong: h.bottom > innerHeight || !trong(x, h.bottom - 3),
      cho: c ? [c.left + c.width / 2, Math.min(c.bottom, innerHeight) - 40] : [innerWidth / 2, innerHeight - 60] };
  }, a);
  const goc = () => trang.locator("#khung").boundingBox();
  const nghi = (ms = 120) => trang.waitForTimeout(ms);
  const toi = async (sel, so = "", trongO = "") => {
    for (let i = 0; i < 40; i += 1) {
      const o = await thay(sel, so, trongO), g = await goc();
      if (o?.ro) return { chu: o.chu, x: g.x + o.x, y: g.y + o.y };
      if (o) { await trang.mouse.move(g.x + o.cho[0], g.y + o.cho[1]); await trang.mouse.wheel(0, o.xuong ? 100 : -100); }
      await nghi();
    }
    throw new Error(`Máy không tới được "${sel}".`);
  };
  const bam = async sel => { const o = await toi(sel); await trang.mouse.click(o.x, o.y); await nghi(250); };
  const phim = async k => { await trang.keyboard.press(k); await nghi(300); };
  const go = chu => trang.keyboard.type(chu);
  const co = sel => khung.evaluate(s => Boolean(document.querySelector(s)), sel);
  return { bam, go, phim, co,
    // Ô giá mở ra điền sẵn giá booking: trùng giá thật thì chỉ Enter, khác thì gõ đè.
    async goGia(tien) { if (await khung.evaluate(() => document.activeElement.value?.replace(/\D/g, "") ?? "") !== tien) await go(tien); await phim("Enter"); },
    thang: ym => `.month-chip[data-month="${ym}"]`,
    doc: async (...a) => (await toi(...a)).chu,
    dongThay: () => khung.evaluate(() => [...document.querySelectorAll(".trip-list tr[data-row]")].filter(r => {
      const b = r.getBoundingClientRect(), x = b.left + b.width / 2;
      return b.height && b.bottom <= innerHeight && [b.top + 3, b.bottom - 3].every(y => document.elementFromPoint(x, y)?.closest("tr") === r);
    }).length) };
}

/* Đường ngắn nhất mỗi bản cho phép ở từng việc. Trả về câu trả lời của việc chỉ đọc. */
const THANG_CU = ["2026-11", "2026-10", "2026-09", "2026-08"];
const LAM = {
  // Dấu "chưa phải số cuối": bản cũ là nhãn "n chưa giá" cạnh Phát sinh, bản mới là chữ "tạm tính" cạnh số nợ.
  "Đọc nợ": async (m, { ban }) => { await m.doc(ban === "cu" ? ".month-missing" : "em.tam-tinh"); return [await m.doc("strong .cn-money"), "Chưa, còn chuyến chưa có giá"]; },
  "Gõ giá": async (m, { cau }) => { for (const x of cau.lam) { await m.bam(`tr[data-row="trip-${x.chuyen}"] .unit-price`); await m.goGia(x.tien); } },
  "Gõ phụ phí": async (m, { cau: { lam: [x] } }) => { await m.bam(`tr[data-row="trip-${x.chuyen}"] [data-fee-type="${x.loai}"]`); await m.go(x.tien); await m.phim("Enter"); },
  "Ghi phiếu thu": async (m, { cau: { lam: [x] }, ban }) => {
    await m.bam(".entry-open");
    if (ban === "cu") { await m.bam(".entry-today"); await m.bam(".receipt-amount"); }   // bản cũ: ô ngày trống đứng đầu
    await m.go(x.tien);
    // Bản mới đứng ở ô tiền; ô Ngày thu để trống nên còn một cú bấm "Hôm nay" (bản 23–25/12/2026 điền sẵn thì không có nút).
    if (ban === "moi" && await m.co(".entry-today")) await m.bam(".entry-today");
    await m.bam(".receipt-reference");
    await m.go(x.ghi);
    await m.phim("Enter");
    await m.bam(".receipt-save");
  },
  "Tra phiếu thu": async (m, { bo }) => { await m.bam(m.thang(bo.tra.thang.slice(0, 7))); return [(await m.doc(".pay-row", bo.tra.tien, ".pay-start")).slice(0, 5)]; },
  "Tìm chuyến sót giá": async (m, { cau: { lam: [x] }, ban, bo }) => {
    if (ban === "moi") { await m.bam(m.thang(bo.cu.thang)); await m.bam(".todo-filter"); return m.goGia(x.tien); }   // chấm trên ô tháng chỉ thẳng tháng còn việc
    // Bản cũ không đánh dấu tháng nào còn thiếu giá: mở lùi từng tháng tới khi thấy nhãn "n chưa giá", bấm nhãn để tới dòng.
    for (const thang of THANG_CU.slice(0, THANG_CU.indexOf(bo.cu.thang) + 1)) await m.bam(m.thang(thang));
    await m.bam(".month-missing");
    await m.bam(`tr[data-row="trip-${x.chuyen}"] .unit-price`);
    return m.goGia(x.tien);
  },
};

/** Cho máy đi hết trang ra đề như một người. Người 1 và người 2 làm cùng lúc, mỗi người một cửa sổ riêng, để mỗi bản làm đủ hai bộ câu. */
async function choMayLam(file) {
  const { chromium } = require("playwright");
  const { BO, cauHoi } = require("./do-so-khach-du-lieu.js");
  const browser = await chromium.launch({ headless: true });
  try {
    const lam = await Promise.all([1, 2].map(async nguoi => {
      const dong = [];
      const trang = await browser.newPage({ viewport: { width: 1000, height: 720 }, locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh" });
      const nut = async chu => { const b = trang.getByRole("button", { name: chu, exact: true }); await b.waitFor(); await trang.waitForTimeout(400); await b.click(); };
      await trang.goto(`file:///${file.replace(/\\/g, "/")}`);
      const batDau = async () => { await trang.waitForTimeout(400); await trang.locator("[data-bat-dau]:enabled").click(); };   // nút vừa hiện bỏ qua cú bấm quá sớm
      await nut(String(nguoi));
      if (await trang.locator("[data-bat-dau]:enabled").count()) throw new Error("Cửa sổ 1000px mà trang vẫn cho bắt đầu: ở cỡ đó bản cũ không có ô giá để gõ.");
      await trang.setViewportSize({ width: 1280, height: 720 });
      await batDau();
      for (const chu of ["Xong", "27", "Không"]) await nut(chu);   // câu làm thử
      for (const [luot, ten] of ["A", "B"].entries()) {
        const ban = (nguoi + luot) % 2 ? "cu" : "moi";
        for (const [i, cau] of cauHoi(ten).entries()) {
          await batDau();
          const m = tayLai(trang, trang.frames().find(k => k !== trang.mainFrame()));
          if (!i) dong.push({ ban, bo: ten, dong: await m.dongThay() });
          const traLoi = await LAM[cau.ten](m, { cau, ban, bo: BO[ten] });
          await nut("Xong");
          for (const x of cau.hoi ? traLoi : []) await nut(x);
          await nut("Không");
        }
        if (!luot) await nut("Làm lượt 2");
      }
      await trang.getByRole("button", { name: "Chép kết quả" }).waitFor();   // việc cuối chấm xong mới có nút này
      return { ketQua: await trang.evaluate(() => window.__doSoKhach.ketQua), dong };
    }));
    return { ketQua: lam.flatMap(x => x.ketQua), dong: lam.flatMap(x => x.dong) };
  } finally {
    await browser.close();
  }
}

function inBang({ ketQua, dong }) {
  const hai = (ban, lay) => ["A", "B"].map(bo => lay(ketQua.filter(k => k.ban === ban && k.bo === bo)));
  const gon = xs => (xs[0] === xs[1] ? String(xs[0]) : xs.join(" / "));   // bộ A / bộ B
  const thay = ban => gon(["A", "B"].map(bo => dong.find(d => d.ban === ban && d.bo === bo).dong));
  console.log(`Khung 1265×560, bộ A / bộ B. Dòng chuyến thấy trọn lúc mở: bản cũ ${thay("cu")}, bản mới ${thay("moi")}`);
  const cot = (ban, i) => ["bam", "phim", "lan"].map(k => gon(hai(ban, xs => xs[i][k]))).join(" · ");
  console.table(ketQua.slice(0, 6).map((k, i) => ({ việc: k.ten, "cũ: bấm · phím · lăn": cot("cu", i), "mới: bấm · phím · lăn": cot("moi", i) })));
  const sai = ketQua.filter(k => !k.dung || k.ghiSai.length || k.hep);
  if (sai.length) throw new Error(`Máy làm chưa đúng: ${sai.map(k => `${k.ban}/${k.bo} ${k.ten}`).join(", ")}. Số trên không dùng được.`);
}

async function main(argv) {
  const lay = ten => { const i = argv.indexOf(ten); return i < 0 ? undefined : argv[i + 1]; };
  const ra = path.resolve(lay("--ra") ?? RA);
  fs.mkdirSync(path.dirname(ra), { recursive: true });
  fs.writeFileSync(ra, dung({ cu: lay("--cu"), moi: lay("--moi") }));
  console.log(`Đã dựng ${path.relative(ROOT, ra)}`);
  if (argv.includes("--may")) inBang(await choMayLam(ra));
}

if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exit(1); });
module.exports = { dung };
