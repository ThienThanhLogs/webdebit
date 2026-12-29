// Người gõ theo giấy: chạy một chuỗi (chuoi.js) trên trang Sổ khách thật với máy chủ giả, rồi hỏi tờ giấy (to-giay.js) đúng hay sai.
//
// Phát lại y hệt được vì không có gì phụ thuộc giờ thật:
//   - đồng hồ của trang đứng yên, chỉ chạy khi một phím hay một bước cho chạy;
//   - mọi lệnh ghi và lượt đọc sổ bị giữ lại, chỉ trả lời khi có bước `mang`;
//   - sau mỗi bước, chờ tới khi trang không còn lệnh nào ngoài những lệnh đang bị giữ.
// `vet` là nhật ký mọi việc theo thứ tự; hai lần chạy cùng một chuỗi phải cho hai `vet` giống từng chữ.
//
// `goc`: thư mục preview khác để chạy (dot-bien.js dùng, trên bản sao đã cài lỗi). Không có thì dùng bản trong checkout này.

"use strict";

const path = require("node:path");
const { stripVTControlCharacters } = require("node:util");
const { toGiay, soTrong } = require("./to-giay.js");

const PREVIEW = path.resolve(__dirname, "../../cong-no-web-handoff/preview");
const NEO = 1;
const GIU = /^\/api\/v7\/(trips\/|ledger$|legacy|months)/;

// ---- Đọc sổ giả theo ô của tờ giấy ----
// Phụ phí là các khoản. Lệnh giá mang theo tổng phụ phí; tổng đó lệch với các khoản thì Thành tiền tính theo tổng, nên coi như ô đã đổi.
function phiCua({ fee_lines: khoan = [], other_fee_vnd: tong }) {
  const cong = khoan.reduce((t, k) => t + BigInt(k.amount_vnd), 0n);
  return BigInt(tong ?? 0) === cong ? khoan.map((k) => String(k.amount_vnd)) : tong == null ? [] : [String(tong)];
}
const oCua = (chuyen) => ({
  [`${chuyen.id}:gia`]: chuyen.unit_price_vnd == null ? [] : [String(chuyen.unit_price_vnd)],
  [`${chuyen.id}:phi`]: phiCua(chuyen),
  [`${chuyen.id}:ngay`]: [chuyen.event_date],
});
const chupSo = (world) => Object.assign({}, ...world.trips.filter((t) => !t.deleted).map(oCua));

function dungSo(mau) {
  return (world) => {
    const [goc] = world.trips;
    world.feeColumns = mau.cot === "rieng" ? [NEO] : [];
    world.todayMonth = "2026-09-01";
    world.legacy = [];
    world.trips = mau.chuyen.map(({ id, ngay, gia, phi }) => {
      const khoan = phi.map((so, i) => ({ id: 500 + id * 10 + i, fee_type_id: NEO, amount_vnd: so, note: null }));
      const tong = phi.reduce((t, so) => t + BigInt(so), 0n);
      return { ...goc, id, container: `DEMU00000${id}`, event_date: ngay, fee_lines: khoan, other_fee_vnd: phi.length ? String(tong) : null, unit_price_vnd: gia, amount_vnd: String(BigInt(gia) + tong) };
    });
    world.beforeOpen = async (page) => {
      await page.clock.install({ time: Date.now() });
      // Đếm lệnh mạng còn dở ngay trong trang: lúc chạy hết thì mới biết trang đã xử lý xong câu trả lời, không chỉ là đã nhận.
      await page.addInitScript(() => {
        window.__dang = 0;
        const dem = (viec) => { window.__dang += 1; const xong = () => { window.__dang -= 1; }; viec.then(xong, xong); return viec; };
        const goi = window.fetch;
        window.fetch = (...a) => dem(goi.apply(window, a));
        for (const ten of ["json", "text", "blob"]) { const doc = Response.prototype[ten]; Response.prototype[ten] = function docHet() { return dem(doc.call(this)); }; }
      });
    };
  };
}

/** Chạy một chuỗi. Trả { loi, coBao, hut, vet, lenh }. */
async function choi(chuoi, { goc = PREVIEW } = {}) {
  const { withPage } = require(path.join(goc, "so-khach-v7-browser-world.js"));
  let ket = null;
  const giay = toGiay(), vet = [];
  try {
    await withPage(async ({ page, world }) => { ket = await dien(page, world, chuoi, giay, vet); }, dungSo(chuoi.mau));
  } catch (loi) {
    const dong = stripVTControlCharacters(String(loi?.message ?? loi)).split("\n"), che = dong.find((d) => d.includes("intercepts pointer"));
    const cau = [...dong.slice(0, 3), ...(che ? [che.trim()] : [])].join(" ");
    // Trang ném lỗi JS (withPage tự kiểm) hay bộ kiểm hỏng: không phải bất biến nào nhưng không được bỏ qua.
    ket ??= { coBao: [], hut: 0, lenh: [] };
    giay.loi.push({ loai: "TRANG-LOI", luat: null, o: null, ke: cau });
  }
  return { ...ket, loi: giay.loi, vet };
}

async function dien(page, world, chuoi, giay, vet) {
  page.setDefaultTimeout(4000);
  const { cot } = chuoi.mau, cong = cot === "khac";
  const ghiVet = (...x) => vet.push(x.join(" "));
  const cho = [], traLoi = new Map(), lenh = [];
  let soThuTu = 0, hut = 0, cuoi = false;

  // ---- Mạng: giữ lại, chỉ trả lời khi có bước mang ----
  await page.route((url) => GIU.test(url.pathname) && !/preview|find/.test(url.pathname), async (route) => {
    const req = route.request(), duong = new URL(req.url()).pathname.replace("/api/v7/", ""), doc = req.method() === "GET";
    const viec = { route, duong, doc, thu: ++soThuTu, than: doc ? {} : req.postDataJSON() };
    if (doc) { const r = await route.fetch(); viec.dap = { status: r.status(), body: await r.json() }; } // máy chủ đọc ngay, câu trả lời về sau
    cho.push(viec);
    cho.sort((a, b) => a.thu - b.thu);
  });
  async function mayChuGhi(viec) {
    if (viec.dap) return;
    const { idempotency_key: khoa, ...than } = viec.than;
    if (khoa && traLoi.has(khoa)) { viec.dap = traLoi.get(khoa); return; } // khóa đã ghi: trả đúng kết quả cũ, như máy chủ thật
    const truoc = chupSo(world), r = await viec.route.fetch(), sau = chupSo(world);
    viec.dap = { status: r.status(), body: await r.json() };
    if (khoa && r.ok()) traLoi.set(khoa, viec.dap);
    lenh.push({ duong: viec.duong, than, status: viec.dap.status });
    ghiVet("máy chủ", viec.duong, JSON.stringify(than), viec.dap.status, viec.dap.body.error ?? "");
    for (const o of Object.keys(sau)) if (String(truoc[o]) !== String(sau[o])) giay.trangGhi(o, truoc[o] ?? [], sau[o]);
  }
  async function traLai(viec, cach) {
    cho.splice(cho.indexOf(viec), 1);
    ghiVet("trả", viec.duong, cach);
    const gui = ({ status, body }) => viec.route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (cach === "ban" && !viec.dap) await gui({ status: 503, body: { error: "DB_BUSY", message: "Sổ đang bận. Chờ vài giây rồi thử lại." } });
    else if (cach === "mat") await viec.route.abort("failed");
    else { await mayChuGhi(viec); await gui(viec.dap); }
    await lang();
  }

  // ---- Chờ trang yên: mọi lệnh còn dở của trang đúng bằng những lệnh đang bị giữ, hai vòng liền ----
  const vong = () => page.evaluate(() => new Promise((xong) => { const k = new MessageChannel(); k.port1.onmessage = () => xong(window.__dang); k.port2.postMessage(0); }));
  async function lang() {
    const han = Date.now() + 15_000;
    for (let yen = 0; yen < 2;) {
      yen = await vong() === cho.length ? yen + 1 : 0;
      if (Date.now() > han) throw new Error(`trang không yên: đang giữ ${cho.length} lệnh, trang còn ${await vong()}`);
    }
    await nghe();
  }
  const chay = async (ms) => { await page.clock.runFor(ms); };

  // ---- Màn đang nói gì ----
  const noi = new Set();
  const cauBao = () => page.evaluate(() => {
    const thay = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== "hidden";
    const lay = (chon) => [...document.querySelectorAll(chon)].filter(thay).map((n) => n.innerText.replace(/\s+/g, " ").trim()).filter(Boolean);
    // Chỉ các câu báo. Câu hỏi và khung xem lại cũng nhắc số nhưng chưa phải lời báo số đó ra sao.
    const hoi = ".move-ask,.fee-confirm,.paste-review";
    return lay([".cn-toast", ".live-notice", ".book-status", ".cell-error", ".odd-extra", ".odd-end", "[role=alert]"].map((c) => `${c}:not(${hoi}):not(:is(${hoi}) *)`).join(","));
  });
  async function nghe() { for (const cau of await cauBao()) if (!noi.has(cau)) { noi.add(cau); ghiVet("màn nói:", cau); } }

  // ---- Người ----
  const oGia = (id) => `td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`;
  const oPhi = (id) => (cong ? `td.fee-other[data-fee-target="trip:${id}"]` : `td.fee.own[data-fee-target="trip:${id}"][data-fee-type="${NEO}"]`);
  const oTren = (o) => { const [id, c] = o.split(":"); return c === "gia" ? oGia(id) : c === "phi" ? oPhi(id) : `tr[data-row="trip-${id}"] [data-field="event_date"]`; };
  // Cả bảng đang hiện: ô → các số, và ô nào đang đánh dấu là chưa ghi (giá chờ "?", ô còn mở, ô "đang lưu").
  const nhin = async () => new Map(await page.evaluate(({ neo, congDon }) => {
    const ra = [], so = (n) => { const b = n.cloneNode(true); b.querySelectorAll(".cell-unit,.cell-error,button").forEach((x) => x.remove()); return b.innerText ?? b.textContent; };
    for (const td of document.querySelectorAll('.trip-list td.editable[data-field="unit_price_vnd"]')) {
      const mo = td.querySelector("input"), chu = mo ? mo.value : td.textContent;
      ra.push([`${td.dataset.trip}:gia`, { hien: (chu.match(/\d[\d.]*/g) ?? []).map((x) => x.replaceAll(".", "")), cho: Boolean(mo) || td.matches(".price-held,.is-saving") }]);
    }
    if (!congDon) for (const td of document.querySelectorAll(`.trip-list td.fee.own[data-fee-type="${neo}"]`)) {
      const mo = td.querySelector("input"), chu = mo ? mo.value : so(td);
      ra.push([`${td.dataset.feeTarget.split(":")[1]}:phi`, { hien: (chu.match(/\d[\d.]*/g) ?? []).map((x) => x.replaceAll(".", "")), cho: Boolean(mo) || td.matches(".is-saving") }]);
    }
    return ra;
  }, { neo: NEO, congDon: cong }));
  async function veThang9() {
    if (await page.locator("#thang-2026-09 .month-body").count()) return;
    const nut = page.locator('.month-chip[data-month="2026-09"]');
    if (await nut.count()) { await nut.click(); await chay(50); await lang(); }
  }
  // Bấm chuột như người: chỗ định bấm bị che thì cuộn nó ra giữa màn rồi bấm; vẫn bị che hay không còn đó thì trả false. Xét thẳng trên trang,
  // không chờ hết giờ: máy chậm không được biến một cú bấm thành "hụt". Bấm được mà vẫn lỗi thì để lỗi ném ra.
  async function bam(cho) {
    if (!await cho.count()) return false;
    const trong = await cho.evaluate((n) => {
      const thay = () => {
        const r = n.getBoundingClientRect(), t = r.width && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return Boolean(t && (n.contains(t) || t.contains(n) && t.closest("button,td") === n.closest("button,td")));
      };
      if (n.disabled) return false; // nút đang tắt ("Đang ghi…"): trang chưa cho bấm
      if (thay()) return true;
      n.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      return thay();
    });
    if (trong) await cho.click();
    return trong;
  }
  // Bấm vào một ô. Ô bị che hay dòng không còn thì người thật thấy ngay nên không làm tiếp (tính là một lần hụt). Bấm được rồi mà con trỏ ở
  // chỗ khác: khi sắp gõ theo giấy thì mắt đã sang tờ giấy nên vẫn gõ (`mu`); việc phải nhìn ô mới làm được thì thôi.
  async function bamO(o, { mu = false } = {}) {
    await veThang9();
    goDo = null;
    const thay = await nhin();
    if (!await bam(page.locator(oTren(o)).first())) { hut += 1; ghiVet("hụt", o); return null; }
    await chay(50);
    await lang();
    const vao = await page.evaluate((chon) => {
      const td = document.querySelector(chon), day = document.activeElement;
      return Boolean(td && (td.contains(day) || document.querySelector(".fee-drawer:not([hidden])")?.contains(day)));
    }, oTren(o));
    ghiVet("bấm", o, vao ? "" : "(không vào)");
    if (!vao && !mu) { hut += 1; return null; }
    return thay;
  }
  let goDo = null; // số vừa gõ mà chưa nhấn phím nào để rời ô
  const phim = async (k) => { if (k === "Escape" && goDo) giay.tuBo(goDo.o, goDo.so); goDo = null; await page.keyboard.press(k); await chay(chuoi.nhip); await lang(); };

  const LAM = {
    async luot({ tu, viec }) {
      const conMo = goDo?.o === tu; // bấm lại đúng ô đang gõ dở: người thật bôi đen số cũ rồi gõ lại, không gõ nối vào
      if (!await bamO(tu, { mu: true })) { for (const v of viec) if (v.lam) await LAM[v.lam](v); return; }
      if (conMo) await phim("Control+A");
      for (const v of viec) {
        if (v.lam) { await LAM[v.lam](v); continue; }
        // "Đã thấy" là số màn đang hiện ở ô đó lúc gõ chữ số đầu, như lõi mới sẽ gửi kèm. Trang đã vẽ số của người khác ra rồi thì gõ đè là được.
        giay.dinhGo(v.o, v.so, (await nhin()).get(v.o)?.hien);
        ghiVet("gõ", v.so, "cho", v.o, v.phim);
        for (const [i, chu] of [...v.so].entries()) {
          await page.keyboard.press(chu);
          await chay(chuoi.nhip);
          if (v.giua?.sau === i + 1) await LAM.mang(v.giua);
        }
        goDo = v;
        if (v.phim) await phim(v.phim);
      }
    },
    async xoa({ o }) {
      if (!await bamO(o)) return;
      giay.dinhXoa(o);
      await phim("Control+A");
      await phim("Delete");
    },
    async dan({ tu, so }) {
      const thay = await bamO(tu);
      if (!thay) return;
      await phim("Escape");
      const [dau] = tu.split(":"), thuTu = chuoi.mau.chuyen.map((c) => c.id);
      await page.evaluate((chu) => {
        const du = new DataTransfer();
        du.setData("text/plain", chu);
        document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: du, bubbles: true, cancelable: true }));
      }, so.join("\n"));
      await chay(50);
      await lang();
      // Trước khi bấm Ghi, người dán đọc khung xem lại: dòng "Dòng 2 · … 61.090.000 đ → 41.110.000 đ, ghi đè giá đang có" là đã thấy số đang có.
      const xem = await page.evaluate(() => [...document.querySelectorAll(".paste-review .paste-list .what")].map((n) => n.innerText));
      const thayODong = (i) => soTrong(xem.find((d) => d.startsWith(`Dòng ${i + 1} `)) ?? "");
      if (!await bam(page.locator(".paste-write").first())) { hut += 1; ghiVet("hụt dán"); await phim("Escape"); return; }
      for (const [i, x] of so.entries()) { const o = `${thuTu[thuTu.indexOf(Number(dau)) + i]}:gia`; giay.dinhGo(o, x, [...(thay.get(o)?.hien ?? []), ...thayODong(i)], { cum: true }); }
      ghiVet("dán", so.join(","), "từ", tu);
      await chay(50);
      await lang();
    },
    async "doi-ngay"({ dong, ngay, tra }) {
      const o = `${dong}:ngay`;
      if (!await bamO(o)) return;
      const cu = world.trips.find((t) => t.id === dong).event_date, [y, m, d] = ngay.split("-");
      await phim("Control+A");
      for (const chu of `${d}/${m}/${y}`) { await page.keyboard.press(chu); await chay(chuoi.nhip); }
      await phim("Enter");
      if (!await page.locator(".move-ask").count()) { giay.dinhGo(o, ngay, [cu]); ghiVet("đổi ngày", o, ngay, "không sang tháng khác nên không hỏi"); return; }
      await chay(600); // nút Chuyển chỉ nhận bấm sau nửa giây
      if (!await bam(page.locator(tra === "chuyen" ? ".move-yes" : ".move-no").first())) { hut += 1; ghiVet("hụt", tra); await phim("Escape"); return; }
      if (tra === "chuyen") giay.dinhGo(o, ngay, [cu], { nut: true });
      ghiVet("đổi ngày", o, ngay, tra);
      await chay(50);
      await lang();
    },
    async "hoan-tac"({ thu }) {
      await veThang9();
      const nut = page.locator(".ghost-undo"), co = await nut.count();
      if (!co) { hut += 1; return; }
      const dong = nut.nth(thu % co), chu = await dong.evaluate((n) => ({ ghost: n.dataset.ghost, cau: n.closest("tr").innerText }));
      const id = chu.ghost.split("-")[1], [, d, m, y] = /ngày cũ (\d\d)\/(\d\d)\/(\d{4})/.exec(chu.cau) ?? [];
      // Người bấm thấy ngày đang ở tháng nào chứ không thấy ngày người khác vừa sửa, nên `thay` là ngày do chính họ đã đổi.
      if (d) giay.dinhGo(`${id}:ngay`, `${y}-${m}-${d}`, [], { nut: true });
      ghiVet("hoàn tác", id);
      goDo = null;
      await dong.click();
      await chay(50);
      await lang();
    },
    async esc() { await phim("Escape"); },
    async "nguoi-khac"({ o, so }) {
      const [id, c] = o.split(":"), t = world.trips.find((x) => x.id === Number(id));
      if (c === "gia") t.unit_price_vnd = so;
      else if (c === "ngay") { t.event_date = so; t.month = `${so.slice(0, 7)}-01`; }
      else t.fee_lines = [...(cong ? t.fee_lines : []), { id: world.nextFeeLine++, fee_type_id: NEO, amount_vnd: so, note: null }];
      const phi = t.fee_lines.reduce((s, k) => s + BigInt(k.amount_vnd), 0n);
      t.other_fee_vnd = t.fee_lines.length ? String(phi) : null;
      t.amount_vnd = String(BigInt(t.unit_price_vnd ?? 0) + phi);
      world.version += 1;
      giay.nguoiKhacGhi(o, so);
      ghiVet("người khác", o, so);
    },
    async chen({ truoc }) {
      const cho0 = world.trips.findIndex((t) => t.id === truoc), sau = world.trips[cho0], id = 21 + world.trips.filter((t) => t.id > 20 && t.id < 30).length;
      world.trips.splice(cho0, 0, { ...sau, id, container: `DEMU00000${id}`, event_date: world.trips[Math.max(0, cho0 - 1)].event_date, unit_price_vnd: null, amount_vnd: null, other_fee_vnd: null, fee_lines: [], is_missing_price: true });
      world.version += 1;
      ghiVet("chuyến mới", id, "trước", truoc);
    },
    async tin() {
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("v7:books-changed", { detail: { customers: null } })));
      await chay(350);
      await lang();
    },
    async cho({ ms }) { await chay(ms); await lang(); },
    async mang({ viec, thu = 0 }) {
      if (viec === "het") { for (let i = 0; i < 40 && cho.length; i += 1) await traLai(cho[0], "xong"); return; }
      const x = cho[thu % (cho.length || 1)];
      if (!x) return;
      if (viec === "ghi") { if (!x.doc) await mayChuGhi(x); }
      else if (viec === "mat-sau") { if (!x.doc) await mayChuGhi(x); await traLai(x, "mat"); }
      else if (viec === "mat-truoc") await traLai(x, x.dap && !x.doc ? "xong" : "mat");
      else await traLai(x, viec === "ban" && !x.doc ? "ban" : "xong");
      await chay(chuoi.nhip);
      await lang();
    },
  };

  await page.clock.pauseAt(Date.now() + 2000); // từ đây giờ của trang chỉ chạy khi có bước cho chạy
  await LAM.mang({ viec: "het" });
  await lang();
  vet.length = 0;
  const banRon = () => page.evaluate(() => window.SoKhachV7Api.busyCount());
  for (const b of chuoi.buoc) {
    await LAM[b.lam](b);
    // Màn đang nói "Chưa rõ lệnh đã lưu, Thử lại" là còn một việc chưa có kết quả: chưa phải lúc so màn với sổ.
    if (cho.length || await banRon() || await page.locator(".retry-command").count()) continue;
    await chay(50);
    const so = chupSo(world);
    giay.nhinGiua({ so: (o) => so[o] ?? [], man: await nhin() });
  }

  // ---- Hết giấy: mạng tốt trở lại, bấm Thử lại tới khi trang hết việc, đọc lại sổ, rồi mới nhìn màn ----
  for (let i = 0; i < 40; i += 1) {
    await LAM.mang({ viec: "het" });
    await chay(500);
    await lang();
    if (cho.length) continue;
    const nut = page.locator(".retry-command");
    if (await nut.count()) {
      // Hộp hỏi còn mở thì che nút Thử lại: trả lời "không" bằng Esc như người dùng rồi mới bấm.
      if (await page.locator(".fee-confirm:not([hidden]),.move-ask").count()) await phim("Escape");
      ghiVet("bấm Thử lại");
      await nut.first().click();
      await lang();
      continue;
    }
    if (await banRon()) { await chay(2000); await lang(); continue; }
    if (cuoi) break;
    cuoi = true;
    await LAM.tin();
  }
  if (cho.length || await banRon()) giay.loi.push({ loai: "TREO", luat: "I4", o: null, ke: "trang không bao giờ hết việc" });
  await chay(1000);
  await lang();
  const cau = await cauBao(), man = await nhin();
  const dangMo = await page.evaluate(() => [...document.querySelectorAll(".trip-list input,.fee-drawer:not([hidden]) input,.price-held")].map((n) => n.value ?? n.textContent).join(" | "));
  // Ô "đang mở" của lần gõ dở và câu hỏi còn treo thì trang cố ý chưa vẽ lại: không so màn với sổ lúc đó.
  const conDo = await page.evaluate(() => Boolean(document.querySelector(".trip-list input,.move-ask,.fee-confirm:not([hidden]),.price-panel")));
  const so = chupSo(world);
  const { coBao } = giay.xet({ so: (o) => so[o] ?? [], man: conDo ? new Map() : man, cau: cau.join(" "), cauChuaLuu: cau.filter((c) => /chưa (lưu|ghi)/i.test(c)).join(" "), daNoi: [...noi].join(" "), dangMo, congDon: (o) => cong && o.endsWith(":phi") });
  ghiVet("sổ cuối", JSON.stringify(so));
  ghiVet("màn cuối", JSON.stringify([...man]), cau.join(" | "));
  return { coBao, hut, lenh };
}

module.exports = { choi, PREVIEW };
