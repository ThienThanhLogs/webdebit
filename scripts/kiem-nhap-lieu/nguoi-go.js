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
const { luatSach } = require("./ca.js");

const PREVIEW = path.resolve(__dirname, "../../cong-no-web-handoff/preview");
const NEO = 1;
const GIU = /^\/api\/v7\/(trips\/|ledger$|legacy|months)/;

// ---- Đọc sổ giả theo ô của tờ giấy ----
// Phụ phí là các khoản. Lệnh giá mang theo tổng phụ phí; tổng đó lệch với các khoản thì Thành tiền tính theo tổng, nên coi như ô đã đổi.
// Sổ có cột Neo riêng thì "phi" chỉ là các khoản Neo; khoản loại khác là một ô khác ("phikhac"), số gõ cho Neo mà vào đó là sai ô.
function phiCua({ fee_lines: khoan = [], other_fee_vnd: tong }, rieng) {
  const cong = khoan.reduce((t, k) => t + BigInt(k.amount_vnd), 0n), so = (ds) => ds.map((k) => String(k.amount_vnd));
  if (BigInt(tong ?? 0) !== cong) return { phi: tong == null ? [] : [String(tong)], phikhac: [] };
  return { phi: so(khoan.filter((k) => !rieng || k.fee_type_id === NEO)), phikhac: so(khoan.filter((k) => rieng && k.fee_type_id !== NEO)) };
}
const oCua = (chuyen, rieng) => {
  const { phi, phikhac } = phiCua(chuyen, rieng), { id } = chuyen;
  return { [`${id}:gia`]: chuyen.unit_price_vnd == null ? [] : [String(chuyen.unit_price_vnd)], [`${id}:phi`]: phi, [`${id}:phikhac`]: phikhac, [`${id}:ngay`]: [chuyen.event_date] };
};
const chupSo = (world) => Object.assign({}, ...world.trips.filter((t) => !t.deleted).map((t) => oCua(t, world.feeColumns.includes(NEO))));
const tenDong = (id) => `DEMU00000${id}`;

function dungSo(mau) {
  return (world) => {
    const [goc] = world.trips;
    world.feeColumns = mau.cot === "rieng" ? [NEO] : [];
    world.todayMonth = "2026-09-01";
    world.legacy = [];
    world.trips = mau.chuyen.map(({ id, ngay, gia, phi }) => {
      const khoan = phi.map((so, i) => ({ id: 500 + id * 10 + i, fee_type_id: NEO, amount_vnd: so, note: null }));
      const tong = phi.reduce((t, so) => t + BigInt(so), 0n);
      return { ...goc, id, container: tenDong(id), event_date: ngay, fee_lines: khoan, other_fee_vnd: phi.length ? String(tong) : null, unit_price_vnd: gia, amount_vnd: String(BigInt(gia) + tong) };
    });
    world.beforeOpen = async (page) => {
      await page.clock.install({ time: Date.now() });
      // Đếm lệnh mạng còn dở ngay trong trang: lúc chạy hết thì mới biết trang đã xử lý xong câu trả lời, không chỉ là đã nhận.
      await page.addInitScript(() => {
        window.__dang = 0;
        const dem = (viec) => { window.__dang += 1; const xong = () => { window.__dang -= 1; }; viec.then(xong, xong); return viec; };
        const goi = window.fetch;
        let thu = 0;
        // Đánh số lúc trang GỬI, không lúc tới nơi: hai lệnh gửi gần như cùng lúc có khi tới đảo nhau, "trả lệnh thứ hai" thành trả nhầm lệnh.
        window.fetch = (url, tuy) => { const dau = new Headers(tuy?.headers ?? (url instanceof Request ? url.headers : undefined)); dau.set("x-thu-tu", String(thu += 1)); return dem(goi.call(window, url, { ...tuy, headers: dau })); };
        for (const ten of ["json", "text", "blob"]) { const doc = Response.prototype[ten]; Response.prototype[ten] = function docHet() { return dem(doc.call(this)); }; }
      });
    };
  };
}

/** Chạy một chuỗi. Trả { loi, coBao, hut, vetBuoc, vet, lenh, hong, goDo, thuLaiVoCo }. `vetBuoc`: từng bước { ma, lam, hut }, để biết đúng bước nào không làm được;
 * null khi chuỗi không chạy hết, kể cả vì trang tự ném lỗi. `hong`: câu lỗi khi chính bộ kiểm không chạy hết được chuỗi, null khi chạy hết.
 * Lúc đó chưa kết luận được gì về web, kể cả khi `loi` rỗng. `tre(doc)`: chỉ để thử chính bộ kiểm, bắt lệnh đọc hay ghi tới muộn.
 * `sach`: chuỗi của lượt sạch, xét thêm luatSach (ca.js). */
async function choi(chuoi, { goc = PREVIEW, tre = null, sach = false } = {}) {
  const { withPage } = require(path.join(goc, "so-khach-v7-browser-world.js"));
  let ket = null, hong = null;
  const giay = toGiay(), vet = [], loiTrang = [];
  try {
    await withPage(async ({ page, world }) => { ket = await dien(page, world, chuoi, giay, vet, loiTrang, tre); }, dungSo(chuoi.mau));
  } catch (loi) {
    const dong = stripVTControlCharacters(String(loi?.message ?? loi)).split("\n"), che = dong.find((d) => d.includes("intercepts pointer"));
    const cau = [...dong.slice(0, 3), ...(che ? [che.trim()] : [])].join(" ");
    // Trang tự ném lỗi JS là lỗi của web. Còn lại (hết giờ chờ, không bấm được, trang không yên) là bộ kiểm chưa làm xong việc: báo riêng,
    // để không ai đi tìm lỗi web từ một lượt chạy hỏng, và cũng không ai coi lượt đó là xanh.
    if (loiTrang.length) giay.loi.push({ loai: "TRANG-LOI", luat: null, o: null, so: null, ke: loiTrang[0].slice(0, 200) });
    else hong = cau;
    ket ??= { coBao: [], hut: 0, vetBuoc: null, lenh: [] };
  }
  if (sach) giay.loi.push(...luatSach(ket));
  return { ...ket, loi: giay.loi, vet, hong };
}

async function dien(page, world, chuoi, giay, vet, loiTrang, tre) {
  page.setDefaultTimeout(4000);
  page.on("pageerror", (e) => loiTrang.push(e.message));
  const { cot } = chuoi.mau, cong = cot === "khac";
  const ghiVet = (...x) => vet.push(x.join(" "));
  const cho = [], traLoi = new Map(), lenh = [];
  let hut = 0, boQua, cuoi = false, hongMang = false, thuLaiVoCo = false;

  // ---- Mạng: giữ lại, chỉ trả lời khi có bước mang ----
  await page.route((url) => GIU.test(url.pathname) && !/preview|find/.test(url.pathname), async (route) => {
    const req = route.request(), duong = new URL(req.url()).pathname.replace("/api/v7/", ""), doc = req.method() === "GET";
    if (tre) await tre(doc);
    const viec = { route, duong, doc, thu: Number(req.headers()["x-thu-tu"]), than: doc ? {} : req.postDataJSON() };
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
    // Cả hai phía: lệnh làm mất luôn một dòng thì mọi số của dòng đó là số bị bỏ.
    for (const o of Object.keys({ ...truoc, ...sau })) if (String(truoc[o] ?? []) !== String(sau[o] ?? [])) giay.trangGhi(o, truoc[o] ?? [], sau[o] ?? []);
  }
  async function traLai(viec, cach) {
    cho.splice(cho.indexOf(viec), 1);
    ghiVet("trả", viec.duong, cach);
    const gui = ({ status, body }) => viec.route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (cach === "mat" || cach === "ban" && !viec.dap) hongMang = true;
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
      if (cho.some((x) => !Number.isInteger(x.thu))) throw new Error("có lệnh trang không gửi qua fetch nên không biết thứ tự");
      yen = await vong() === cho.length ? yen + 1 : 0;
      if (Date.now() > han) throw new Error(`trang không yên: đang giữ ${cho.length} lệnh, trang còn ${await vong()}`);
    }
    await nghe();
  }
  // Lỗi trang ném trong một hẹn giờ (setTimeout) thì đi ra ở đây chứ không qua `pageerror`: vẫn là lỗi của web.
  const chay = async (ms) => {
    try { await page.clock.runFor(ms); } catch (loi) {
      if (!page.isClosed() && !/Timeout \d+ms exceeded|has been closed|crashed|context was destroyed/.test(loi.message)) loiTrang.push(loi.message.replace(/^clock\.runFor: /, "").split("\n")[0]);
      throw loi;
    }
  };

  // ---- Màn đang nói gì ----
  let dangNoi = [];
  const cauBao = () => page.evaluate(() => {
    const thay = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== "hidden";
    // Dòng tổng nêu tám số rồi đếm "và 2 số khác"; rê chuột thì đọc đủ. Chỉ nhận câu rê chuột khi nó có đúng ngần ấy số và đủ các số đang hiện: đếm
    // sai hay thiếu một số thì coi như màn không nói.
    const cacSo = (chu) => chu.match(/\d{1,3}(?:\.\d{3})+/g) ?? [];
    const doc = (n) => {
      const chu = n.innerText.replace(/\s+/g, " ").trim(), dem = / và (\d+) số khác/.exec(chu), hien = cacSo(chu);
      const du = dem && [n, ...n.querySelectorAll("[title]")].map((x) => x.title).find((t) => cacSo(t).length === hien.length + Number(dem[1]) && hien.every((x) => cacSo(t).includes(x)));
      return du ? `${chu} (rê chuột: ${du})` : chu;
    };
    const lay = (chon) => [...document.querySelectorAll(chon)].filter(thay).map(doc).filter(Boolean);
    // Chỉ các câu báo. Câu hỏi và khung xem lại cũng nhắc số nhưng chưa phải lời báo số đó ra sao.
    const hoi = ".move-ask,.fee-confirm,.paste-review";
    return lay([".cn-toast", ".live-notice", ".book-status", ".cell-error", ".odd-extra", ".odd-end", "[role=alert]"].map((c) => `${c}:not(${hoi}):not(:is(${hoi}) *)`).join(","));
  });
  async function nghe() {
    const nay = [...new Set(await cauBao())]; // một câu có thể hiện ở hai chỗ
    giay.nghe(nay);
    for (const cau of nay) if (!dangNoi.includes(cau)) ghiVet("màn nói:", cau);
    dangNoi = nay;
  }

  const banRon = () => page.evaluate(() => window.SoKhachV7Api.busyCount());

  // ---- Người ----
  const oGia = (id) => `td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`;
  const oPhi = (id) => (cong ? `td.fee-other[data-fee-target="trip:${id}"]` : `td.fee.own[data-fee-target="trip:${id}"][data-fee-type="${NEO}"]`);
  const oTren = (o) => { const [id, c] = o.split(":"); return c === "gia" ? oGia(id) : c === "phi" ? oPhi(id) : `tr[data-row="trip-${id}"] [data-field="event_date"]`; };
  // Cả bảng đang hiện: ô → các số; `cho`: ô đang đánh dấu là chưa ghi (giá chờ "?", ô còn mở, ô "đang lưu"); `dangLuu`: riêng dấu "đang lưu".
  // Ô Khác hiện tổng các khoản (`tong`). Khung phụ phí còn mở thì ô của nó coi như đang chờ.
  const nhin = async () => new Map(await page.evaluate(({ neo, congDon }) => {
    const ra = [], so = (chu) => (chu.match(/\d[\d.]*/g) ?? []).map((x) => x.replaceAll(".", ""));
    const chuCua = (n) => { const b = n.cloneNode(true); b.querySelectorAll(".cell-unit,.cell-error,button").forEach((x) => x.remove()); return b.textContent; };
    const them = (td, o, doc, chuThem = {}) => {
      const mo = td.querySelector("input"), dangLuu = td.matches(".is-saving");
      // Ô bị từ chối đúng kiểu NHAP-LIEU-01 (12): số của mình, chữ "chưa lưu", và số sổ đang có. Thiếu chữ "chưa lưu", hay dòng đó không hiện trên màn,
      // thì không phải lời báo.
      const cuaToi = td.querySelector(".loi-cua-toi"), cauLoi = td.querySelector(".loi-chu"), loiChu = cauLoi?.textContent ?? "";
      const hienRo = (n) => n.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      if (!mo && cuaToi && /chưa lưu/.test(loiChu) && hienRo(cuaToi) && hienRo(cauLoi)) {
        const dangCo = /sổ đang có (.*)$/.exec(loiChu)?.[1];
        ra.push([o, { hien: dangCo === "trống" ? [] : doc(dangCo ?? cuaToi.textContent), cuaToi: doc(cuaToi.textContent)[0], cho: false, dangLuu: false, ...chuThem }]);
        return;
      }
      ra.push([o, { hien: doc(mo ? mo.value : chuCua(td)), cho: Boolean(mo) || dangLuu || td.matches(".price-held"), dangLuu: dangLuu && !mo,
        ...(td.matches(".fee-void") && { cho: true, choXoa: true }), ...chuThem }]);   // ô đánh dấu chờ trả lời "xóa?" (PHI-ROI-O-01 (2))
    };
    for (const td of document.querySelectorAll('.trip-list td.editable[data-field="unit_price_vnd"]')) them(td, `${td.dataset.trip}:gia`, so);
    const ngay = (chu) => { const m = /(\d\d)\/(\d\d)\/(\d{4})/.exec(chu); return m ? [`${m[3]}-${m[2]}-${m[1]}`] : [chu.trim()]; };
    for (const td of document.querySelectorAll('.trip-list tr[data-row^="trip-"] [data-field="event_date"]')) them(td, `${td.closest("tr").dataset.row.slice(5)}:ngay`, ngay);
    const khung = document.querySelector(".fee-drawer:not([hidden])");
    for (const td of document.querySelectorAll(congDon ? ".trip-list td.fee-other[data-fee-target^='trip:']" : `.trip-list td.fee.own[data-fee-type="${neo}"]`)) {
      them(td, `${td.dataset.feeTarget.split(":")[1]}:phi`, so, congDon ? { tong: true, ...(khung && { cho: true }) } : {});
    }
    return ra;
  }, { neo: NEO, congDon: cong }));
  // Ô nhập còn mở và giá đang chờ, kèm ô nó thuộc về.
  const dangMoODau = () => page.evaluate(() => [...document.querySelectorAll(".trip-list input:not([type=checkbox]),.fee-drawer:not([hidden]) input,.price-held")].map((n) => {
    const khung = n.closest(".fee-drawer"), td = khung ? document.querySelector("td.fee-other.open") : n.closest("td");
    // Khung của chuyến không còn trên màn (người khác vừa dời hay xóa): không có ô nào sáng, thì đọc tên chuyến ở đầu khung như người gõ.
    const tenKhung = khung && !td ? /DEMU00000(\d+)/.exec(khung.querySelector("h2")?.textContent ?? "")?.[1] : null;
    const dong = td?.closest("tr[data-row]")?.dataset.row ?? (tenKhung ? `trip-${tenKhung}` : "");
    const cot = td?.dataset.field === "unit_price_vnd" ? "gia" : td?.dataset.field === "event_date" ? "ngay" : tenKhung || td?.matches(".fee") ? "phi" : "?";
    return { o: `${dong.replace("trip-", "")}:${cot}`, chu: n.value ?? n.textContent, nhap: n.matches("input") };
  }));
  // Mở một tháng như người bấm nút tháng. Chuỗi làm ở tháng 9; chỉ việc đổi tiếp ngày của chuyến đã chuyển đi mới sang tháng khác.
  async function veThang(thang = "2026-09") {
    if (await page.locator(`#thang-${thang} .month-body`).count()) return;
    const nut = page.locator(`.month-chip[data-month="${thang}"]`);
    if (await nut.count()) { await nut.click(); await chay(50); await lang(); }
  }
  // Bấm chuột như người: giữa chỗ định bấm bị che thì bấm phần còn hở của nó, không hở chỗ nào thì cuộn nó ra giữa màn; vẫn bị che hay không còn đó
  // thì trả false. Xét thẳng trên trang, không chờ hết giờ: máy chậm không được biến một cú bấm thành "hụt". Bấm được mà vẫn lỗi thì để lỗi ném ra.
  async function bam(cho) {
    if (!await cho.count()) return false;
    const diem = await cho.evaluate((n) => {
      const ho = () => {
        const r = n.getBoundingClientRect();
        if (!r.width) return null;
        return [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5], [0.15, 0.2], [0.85, 0.2], [0.15, 0.8], [0.85, 0.8]].map(([x, y]) => ({ x: r.width * x, y: r.height * y })).find(({ x, y }) => {
          const t = document.elementFromPoint(r.x + x, r.y + y);
          return Boolean(t && (n.contains(t) || t.contains(n) && t.closest("button,td") === n.closest("button,td")));
        }) ?? null;
      };
      if (n.disabled) return null; // nút đang tắt ("Đang ghi…"): trang chưa cho bấm
      const thay = ho();
      if (thay) return thay;
      n.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      return ho();
    });
    if (diem) await cho.click({ position: diem });
    return Boolean(diem);
  }
  // Thứ đang nằm đè lên một chỗ: câu hỏi tại ô thì người thật bấm Esc (chưa trả lời), câu báo góc màn thì đọc xong bấm đóng. Trả về có dẹp được gì không.
  async function depChe(chon) {
    const che = await page.evaluate((c) => {
      const n = document.querySelector(c), r = n?.getBoundingClientRect(), t = r?.width && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return t?.closest(".price-ask,.fee-confirm") ? "hoi" : t?.closest(".cn-toast") ? "bao" : null;
    }, chon);
    if (che === "hoi") { ghiVet("Esc câu hỏi đang che ô"); await phim("Escape"); return true; }
    if (che !== "bao") return false;
    giay.docXong(await page.locator(".cn-toast-text").first().innerText());
    ghiVet("đọc rồi đóng câu báo đang che ô");
    await page.locator(".cn-toast-close").first().click();
    await chay(300);
    return true;
  }
  const hoDoi = new Set();   // các chuyến người khác đã đổi ngày
  const thangCua = (id) => world.trips.find((t) => t.id === id)?.event_date.slice(0, 7) ?? null, oThang9 = (id) => thangCua(id) === "2026-09";
  const biKhungChe = (o) => page.evaluate((chon) => {
    const n = document.querySelector(chon), r = n?.getBoundingClientRect();
    return Boolean(r?.width && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest(".fee-drawer") && document.querySelector(".fee-close"));
  }, oTren(o));
  // Thứ cần bấm chưa hiện dù sổ nói nó phải có: người thật đợi lệnh đang đi, chốt số gõ dở (trang hoãn vẽ khi ô còn mở), bấm Thử lại nếu trang
  // đang hỏi, rồi chờ thêm ba giây. Trong lúc đợi trang có thể tự sang tháng theo chuyến vừa chuyển: mở lại tháng đang làm. Vẫn không hiện thì là hụt.
  async function doiHien(ten, hien, { thang, bo = () => false } = {}) {
    let cham = 0;   // số giây trang rảnh hẳn mà thứ phải có vẫn chưa hiện
    for (let i = 0, ranh = 0; i < 24 && ranh < 3 && !await hien() && !bo(); i += 1) {
      const thuLai = page.locator(".retry-command");
      if (cho.length) { ghiVet("đợi", ten); await traLai(cho[0], "xong"); }
      else if (goDo) { ghiVet("chốt số gõ dở để màn vẽ lại"); await phim("Enter"); }
      else if (await thuLai.count()) { ghiVet("bấm Thử lại"); await thuLai.first().click(); }
      else { ranh += 1; if (!await banRon()) cham += 1; await chay(1000); }
      await chay(50);
      await lang();
      await veThang(thang);
    }
    // Trang vẽ lại trong chưa tới nửa giây. Rảnh từ hai giây mới hiện là hiện muộn: người thật đã bỏ đi, không được tính như hiện ngay.
    if (cham >= 2 && await hien()) giay.loi.push({ loai: "TRANG-LOI", luat: null, o: null, so: null, ke: `${ten} muộn: trang rảnh ${cham} giây mới thấy` });
  }
  // Bấm vào một ô. Ô bị che hay dòng không còn thì người thật thấy ngay nên không làm tiếp (tính là một lần hụt). Bấm được rồi mà con trỏ ở
  // chỗ khác: khi sắp gõ theo giấy thì mắt đã sang tờ giấy nên vẫn gõ (`mu`); việc phải nhìn ô mới làm được thì thôi.
  async function bamO(o, { mu = false, thang = "2026-09", lai = false } = {}) {
    await veThang(thang);
    // Chuyến vừa về tháng này mà màn chưa vẽ vì còn lệnh đang đi: người thật đợi nó hiện ra.
    await doiHien(`chuyến hiện ra ${o}`, () => page.locator(oTren(o)).count(), { thang, bo: () => thangCua(Number(o.split(":")[0])) !== thang });
    const thay = await nhin();
    // Bấm lại đúng ô còn mở thì số gõ dở vẫn nằm đó, chưa xong lượt gõ.
    const conDo = goDo?.o === o && (await dangMoODau()).some((m) => m.nhap && m.o === o && soTrong(m.chu).includes(goDo.so)) ? goDo : null;
    // Khung ô Khác còn mở và che đúng ô đó: người thật đóng khung trước rồi bấm.
    if (await biKhungChe(o)) { ghiVet("đóng khung ô Khác"); await page.locator(".fee-close").first().click(); await chay(50); }
    // Người khác đã chuyển chuyến sang tháng khác và màn đã bỏ hàng đó: người thật thấy không còn gì để bấm, không phải bấm hụt.
    if (hoDoi.has(Number(o.split(":")[0])) && thangCua(Number(o.split(":")[0])) !== thang && !await page.locator(oTren(o)).count()) { boQua = true; ghiVet("không áp dụng: chuyến đã sang tháng khác", o); return null; }
    // Bấm hụt thì con trỏ chưa đi đâu, số đang gõ dở vẫn ở ô cũ: quên nó thì lượt sau gõ nối vào và đổ lỗi cho web.
    const choBam = page.locator(oTren(o)).first();
    if (!await bam(choBam) && !(await depChe(oTren(o)) && await bam(choBam))) { hut += 1; ghiVet("hụt", o, await page.locator(oTren(o)).count() ? "bị che" : "không có trên màn"); return null; }
    goDo = null;
    await chay(50);
    await lang();
    const vao = await page.evaluate((chon) => {
      const td = document.querySelector(chon), day = document.activeElement;
      // Khung ô Khác chỉ tính cho đúng ô đang mở nó: cú bấm sang ô khác bị chặn thì con trỏ còn ở khung, chưa vào ô vừa bấm.
      return Boolean(td && (td.contains(day) || (td.closest("td").classList.contains("open") && document.querySelector(".fee-drawer:not([hidden])")?.contains(day))));
    }, oTren(o));
    if (vao) goDo = conDo;
    ghiVet("bấm", o, vao ? "" : "(không vào)");
    // Khung ô Khác còn số chưa lưu thì chặn cú bấm và nói vì sao. Người đang nhìn màn bấm vào ô số ở khung, Enter để lưu, rồi bấm lại; một lần thôi.
    if (!vao && !mu && !lai && await bam(page.locator(".fee-drawer:not([hidden]) input[inputmode]").first())) {
      ghiVet("lưu số ở khung rồi bấm lại");
      await phim("Enter");
      return bamO(o, { mu, thang, lai: true });
    }
    if (!vao && !mu) { hut += 1; return null; }
    return thay;
  }
  const hoChuyen = new Set(); // chuyến người khác đã đổi ngày: không có nút Hoàn tác cho mình
  let goDo = null; // số vừa gõ mà chưa nhấn phím nào để rời ô
  const phim = async (k) => { if (k === "Escape" && goDo) giay.tuBo(goDo.o, goDo.so); goDo = null; await page.keyboard.press(k); await chay(chuoi.nhip); await lang(); };

  const LAM = {
    async luot({ tu, viec }) {
      const conMo = goDo?.o === tu; // bấm lại đúng ô đang gõ dở: người thật bôi đen số cũ rồi gõ lại, không gõ nối vào
      const khay = soTrong(dangNoi.filter((c) => /Chưa vào ô nào/.test(c)).join(" ")), luc = await bamO(tu, { mu: true });
      let dau = true;
      if (!luc) { for (const v of viec) if (v.lam) await LAM[v.lam](v); return; }
      let boiDen = goDo;
      if (conMo) { await phim("Control+A"); goDo = boiDen; } // bôi đen chưa phải là rời ô
      for (const v of viec) {
        if (v.lam) { await LAM[v.lam](v); continue; }
        if (boiDen && goDo === boiDen) giay.goDe(boiDen.o, boiDen.so);
        boiDen = null;
        // "Đã thấy" là số màn đang hiện ở ô đó lúc gõ chữ số đầu, như lõi mới sẽ gửi kèm. Trang đã vẽ số của người khác ra rồi thì gõ đè là được.
        // Bấm ô lúc khay còn số thì trang đặt số đó vào ô, che số của sổ: số đã thấy là số ô hiện lúc bấm. Người khác ghi sau cú bấm thì chưa ai thấy.
        const nay = (await nhin()).get(v.o)?.hien;
        giay.dinhGo(v.o, v.so, dau && v.o === tu && nay?.length === 1 && khay.includes(nay[0]) ? luc.get(tu)?.hien : nay);
        dau = false;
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
    async xoa({ o, phim: chot = null }) {
      const thay = await bamO(o);
      if (!thay) return;
      const hien = thay.get(o)?.hien ?? [];
      giay.dinhXoa(o, chot ? hien : [], hien);
      await phim("Control+A");
      await phim("Delete");
      if (chot) await phim(chot);
      ghiVet("xóa", o, chot ?? "");
    },
    async dan({ tu, so }) {
      // Lượt dán trước còn "Đang ghi…", hay nút Ghi của lượt này còn tắt vì lệnh trước đang đi, thì người thật đợi; đợi hết việc mà nút vẫn tắt thì là hụt.
      const doiNutGhi = async () => { for (let i = 0; i < 40 && await page.locator(".paste-write[disabled]").count(); i += 1) {
        if (!cho.length && !await banRon()) return;
        ghiVet("đợi nút Ghi");
        if (cho.length) await traLai(cho[0], "xong"); else await chay(1000);   // máy chủ vừa báo bận: trang tự hẹn gửi lại, chưa có lệnh nào đang đi
        await chay(50); await lang();
      } };
      await doiNutGhi();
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
      await doiNutGhi();
      const nutGhi = page.locator(".paste-write").first();
      if (!await bam(nutGhi) && !(await depChe(".paste-write") && await bam(nutGhi))) { hut += 1; ghiVet("hụt dán", await page.evaluate(() => { const n = document.querySelector(".paste-write"); return n ? `nút ${n.disabled ? "tắt" : "bị che"}: ${n.closest(".paste-review")?.innerText.slice(0, 300).replace(/\s+/g, " ")}` : "không có khung dán: " + (document.activeElement?.outerHTML ?? "").slice(0, 160); })); await phim("Escape"); return; }
      const cum = giay.lanDan();
      for (const [i, x] of so.entries()) { const o = `${thuTu[thuTu.indexOf(Number(dau)) + i]}:gia`; giay.dinhGo(o, x, [...(thay.get(o)?.hien ?? []), ...thayODong(i)], { cum }); }
      ghiVet("dán", so.join(","), "từ", tu);
      await chay(50);
      await lang();
    },
    async "doi-ngay"({ dong, ngay, tra }) {
      const o = `${dong}:ngay`;
      await veThang();
      // Chuyến đã sang tháng khác thì người thật mở tháng đó ra đổi tiếp. Dòng mờ ở tháng 9 vẫn nói ngày cũ của tháng 9, và Hoàn tác phải về đúng ngày đó.
      let thang = await page.locator(oTren(o)).count() ? "2026-09" : thangCua(dong);
      if (!thang) { boQua = true; ghiVet("không áp dụng: chuyến không còn trong sổ", o); return; }
      if (thang !== "2026-09") {
        ghiVet("sang tháng", thang);
        await veThang(thang);
        // Lệnh Hoàn tác đang đi có thể đưa chuyến về tháng cũ đúng lúc đang đợi: người thật nhìn theo chuyến, không đứng lại ở tháng vừa mở.
        await doiHien(`chuyến hiện ra ${o}`, () => page.locator(oTren(o)).count(), { thang, bo: () => thangCua(dong) !== thang });
        if (thangCua(dong) !== thang) { thang = thangCua(dong); ghiVet("chuyến vừa về tháng", thang); }
      }
      const thay = await bamO(o, { thang });
      if (!thay) return;
      const cu = thay.get(o)?.hien ?? [], [y, m, d] = ngay.split("-");
      await phim("Control+A");
      for (const chu of `${d}/${m}/${y}`) { await page.keyboard.press(chu); await chay(chuoi.nhip); }
      await phim("Enter");
      if (!await page.locator(".move-ask").count()) { giay.dinhGo(o, ngay, cu); ghiVet("đổi ngày", o, ngay, "không sang tháng khác nên không hỏi"); return; }
      await chay(600); // nút Chuyển chỉ nhận bấm sau nửa giây
      if (!await bam(page.locator(tra === "chuyen" ? ".move-yes" : ".move-no").first())) { hut += 1; ghiVet("hụt", tra); await phim("Escape"); return; }
      if (tra === "chuyen") giay.dinhGo(o, ngay, cu, { nut: true });
      ghiVet("đổi ngày", o, ngay, tra);
      await chay(50);
      await lang();
    },
    async "hoan-tac"({ thu }) {
      await veThang();
      const nut = page.locator(".ghost-undo");
      await doiHien("nút Hoàn tác", () => nut.count(), { bo: () => !cho.length && world.trips.every((t) => oThang9(t.id) || hoChuyen.has(t.id)) });
      const co = await nut.count();
      if (!co && world.trips.every((t) => oThang9(t.id) || hoChuyen.has(t.id))) { boQua = true; ghiVet("không áp dụng: mình không còn chuyến nào đã chuyển đi"); return; }
      if (!co) { hut += 1; ghiVet("hụt Hoàn tác: có chuyến đã chuyển đi mà không có nút"); return; }
      const dong = nut.nth(thu % co), chu = await dong.evaluate((n) => ({ ghost: n.dataset.ghost, cau: n.closest("tr").innerText }));
      const id = chu.ghost.split("-")[1], [, d, m, y] = /ngày cũ (\d\d)\/(\d\d)\/(\d{4})/.exec(chu.cau) ?? [];
      // Người bấm thấy ngày đang ở tháng nào chứ không thấy ngày người khác vừa sửa, nên `thay` là ngày do chính họ đã đổi.
      const dangLuuNgay = giay.chuaVao(`${id}:ngay`);   // lúc bấm có đúng là còn một ngày của dòng này chưa vào sổ
      if (d) giay.dinhGo(`${id}:ngay`, `${y}-${m}-${d}`, [], { nut: true });
      ghiVet("hoàn tác", id);
      goDo = null;
      await dong.click();
      await chay(50);
      await lang();
      if (d && (await cauBao()).some((c) => c.includes("Chưa hoàn tác gì") || dangLuuNgay && /Đang lưu ngày của dòng này\. Đợi xong/.test(c))) { giay.tuBo(`${id}:ngay`, `${y}-${m}-${d}`); ghiVet("hoàn tác bị từ chối", id); }
    },
    async esc() { await phim("Escape"); },
    async "nguoi-khac"({ o, so }) {
      const [id, c] = o.split(":"), t = world.trips.find((x) => x.id === Number(id));
      if (c === "gia") t.unit_price_vnd = so;
      else if (c === "ngay") { hoChuyen.add(t.id); t.event_date = so; t.month = `${so.slice(0, 7)}-01`; }
      else t.fee_lines = [...(cong ? t.fee_lines : []), { id: world.nextFeeLine++, fee_type_id: NEO, amount_vnd: so, note: null }];
      const phi = t.fee_lines.reduce((s, k) => s + BigInt(k.amount_vnd), 0n);
      t.other_fee_vnd = t.fee_lines.length ? String(phi) : null;
      t.amount_vnd = String(BigInt(t.unit_price_vnd ?? 0) + phi);
      world.version += 1;
      giay.nguoiKhacGhi(o, so);
      if (o.endsWith(":ngay")) hoDoi.add(Number(o.split(":")[0]));
      ghiVet("người khác", o, so);
    },
    async chen({ truoc }) {
      const cho0 = world.trips.findIndex((t) => t.id === truoc), sau = world.trips[cho0], id = 21 + world.trips.filter((t) => t.id > 20 && t.id < 30).length;
      world.trips.splice(cho0, 0, { ...sau, id, container: tenDong(id), event_date: world.trips[Math.max(0, cho0 - 1)].event_date, unit_price_vnd: null, amount_vnd: null, other_fee_vnd: null, fee_lines: [], is_missing_price: true });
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
  const vetBuoc = [];
  for (const b of chuoi.buoc) {
    const truoc = hut;
    boQua = false;
    await LAM[b.lam](b);
    vetBuoc.push({ ma: b.ma, lam: b.lam, hut: hut > truoc, ...(boQua && { boQua }) });
    // Màn đang nói "Chưa rõ lệnh đã lưu, Thử lại" là còn một việc chưa có kết quả: chưa phải lúc so màn với sổ.
    const doiThuLai = await page.locator(".retry-command").count() > 0;
    if (doiThuLai && !hongMang) thuLaiVoCo = true;
    if (cho.length || await banRon() || doiThuLai) continue;
    await chay(50);
    const so = chupSo(world);
    giay.nhinGiua({ so: (o) => so[o] ?? [], man: await nhin() });
  }

  // ---- Hết giấy: mạng tốt trở lại, bấm Thử lại tới khi trang hết việc, đọc lại sổ, rồi mới nhìn màn ----
  let yen = false;
  for (let i = 0; i < 40; i += 1) {
    await LAM.mang({ viec: "het" });
    await chay(500);
    await lang();
    if (cho.length) continue;
    const nut = page.locator(".retry-command");
    if (await nut.count()) {
      if (!hongMang) thuLaiVoCo = true;
      // Hộp hỏi còn mở thì che nút Thử lại: trả lời "không" bằng Esc như người dùng rồi mới bấm. Esc này trả lời hộp hỏi, không phải người gõ
      // bỏ số: tính là tự bỏ thì số gõ rơi vào hộp hỏi mất im mà vẫn xanh.
      if (await page.locator(".fee-confirm:not([hidden]),.move-ask").count()) { goDo = null; await phim("Escape"); }
      ghiVet("bấm Thử lại");
      await nut.first().click();
      await lang();
      continue;
    }
    if (await banRon()) { await chay(2000); await lang(); continue; }
    if (cuoi) { yen = true; break; }
    cuoi = true;
    await LAM.tin();
  }
  // Hết vòng mà trang chưa yên là treo, kể cả khi không lệnh nào còn chạy: dòng Thử lại bấm mãi không tắt thì busyCount() vẫn là 0.
  if (!yen) giay.loi.push({ loai: "TREO", luat: "I4", o: null, so: null, ke: await page.locator(".retry-command").count() ? "bấm Thử lại mãi mà dòng đó không tắt" : "trang không bao giờ hết việc" });
  await chay(1000);
  await lang();
  const cau = await cauBao(), man = await nhin();
  const dangMo = await dangMoODau();
  // Ô "đang mở" của lần gõ dở và câu hỏi còn treo thì trang cố ý chưa vẽ lại: dòng của ô đó, và việc của người khác, chưa so được (to-giay.js, chuaVe).
  // Ô số ở khung ô Khác đang giữ con trỏ cũng vậy (typingBox của so-khach-v7-ui.js); ô bị khóa chờ máy chủ thì không.
  // Ô đánh dấu chọn dòng cũng là input và lúc nào cũng có: tính cả nó thì phép so này không bao giờ chạy (lỗi cài hien-sai canh chỗ đó).
  const conDo = await page.evaluate(() => Boolean(document.querySelector(".trip-list input:not([type=checkbox]),.move-ask,.fee-confirm:not([hidden]),.price-panel") || document.activeElement?.matches(".fee-drawer:not([hidden]) input:read-write")));
  // Màn đã theo chuyến sang tháng khác: ở đó chỉ còn nút đếm "1 khoản chờ xóa". Nút còn thì về tháng 9 nhìn ô đang hỏi; không còn nút thì là màn không nói.
  const man9 = cau.some((c) => /khoản chờ xóa/.test(c)) ? (await veThang(), await nhin()) : man;
  const so = chupSo(world);
  const { coBao } = giay.xet({ so: (o) => so[o] ?? [], man, chuaVe: conDo ? { o: (o) => dangMo.some((m) => m.o.split(":")[0] === o.split(":")[0]) } : null, tuChoi: (o) => man.get(o)?.cuaToi, choXoa: (o) => man.get(o)?.choXoa || man9.get(o)?.choXoa, cau, dangMo, congDon: (o) => cong && o.endsWith(":phi"), ten: (o) => tenDong(o.split(":")[0]) });
  ghiVet("sổ cuối", JSON.stringify(so));
  ghiVet("màn cuối", JSON.stringify([...man]), cau.join(" | "));
  const conMo = goDo && dangMo.some((m) => m.nhap && m.o === goDo.o && soTrong(m.chu).includes(goDo.so));
  return { coBao, hut, vetBuoc, lenh, goDo: conMo ? goDo : null, thuLaiVoCo };
}

module.exports = { choi, PREVIEW };
