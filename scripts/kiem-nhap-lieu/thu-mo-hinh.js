// Chuỗi ngẫu nhiên cho lõi nhập liệu (mo-hinh.js, sau này là lõi thật): máy chủ giả, mạng trễ, đảo thứ tự, mất trả lời, người khác sửa, chèn chuyến.
// Chuẩn đúng sai ở đây không hỏi lõi điều gì: con trỏ phải ở đâu và ô phải hiện số nào được tính riêng (`nguoi`), chỉ từ phím đã bấm và gói tin đã
// tới. Lấy hai thứ đó từ chính lõi thì lõi dời con trỏ sai, chuẩn cũng sai theo, và mọi lượt đều xanh.

"use strict";

const { taoLoi } = require("./mo-hinh.js");
const { ngauNhien } = require("./chuoi.js");

// Số lạ thì phải hỏi trước khi ghi. Chuỗi thử coi số chia hết cho 5 là lạ; số dán và khoản cộng thêm có chỗ hỏi riêng nên không.
const laLa = (v) => Number(v) % 5 === 0;
const hoi = (m) => (m.add || m.op === "add" || m.source === "paste" || !laLa(m.value) ? null : "PRICE_ODD");

const khoa = (o) => (o ? `${o.row}|${o.col}` : "chưa ở ô nào");

// Tên cột: ô giá, ô phí, ô Khác, và "cột" của khoản cộng thêm. Lõi thật truyền tên theo giao thức của nó; phép kiểm không đổi.
const COT_MO_HINH = { gia: "gia", phi: "phi", khac: "khac", them: "them" };

/**
 * Điều người ngồi trước màn có quyền chờ đợi, viết từ bốn luật ở mục 3 của specs/kiem-nhap-lieu.md và mục 6 của specs/so-khach-loi-nhap.md.
 * `giay` là tờ giấy họ đang chép: thứ tự chuyến lúc họ tự chọn ô. `dong` là dòng đang đọc trên giấy, cứ Enter là xuống một dòng dù màn có theo kịp hay
 * không. Con trỏ do máy đưa tới chỉ đúng khi trỏ vào đúng dòng đang đọc; không thì phải dừng (`tro` null).
 */
function nguoi(order, cells, ten, thang) {
  const n = { tro: null, hop: false, roi: null, dang: null, dat: null, thuTu: [...order], giay: [...order], dong: 0, tay: true, dung: null, ve: null, nhe: false, phu: [], giaCuoi: null, xd: [], chan: new Set(), nhay: 0, lien: 0, denCho: false, truoc: null, khoi: null }; // xd: số bị từ chối vì người khác đã đổi ô; chan: phạm vi máy chủ đã báo dừng
  let cuaThang = new Map(thang);
  const so = new Map(cells), cho = []; // cho: số của mình đã rời ô, chưa có kết quả
  let ban = 1, thu = 0;
  const nhanSo = (o) => Boolean(o) && o.row !== "DUNG" && o.col !== ten.khac;
  const boCho = (hop) => { for (let i = cho.length - 1; i >= 0; i -= 1) if (hop(cho[i])) cho.splice(i, 1); };
  const vaoKhay = (g) => { g.o = null; g.khay = true; n.nhay += 1; n.dung?.push(g); };
  const hetRoi = () => { if (n.roi) vaoKhay(n.roi); n.roi = null; };
  const thangCua = (o) => (o ? cuaThang.get(o.row) : undefined);
  // Chuyến đã xóa hay sang tháng khác: số chưa gửi về khay, không thuộc lượt dừng nào nên không tự vào ô ở lần bấm kế.
  // Số đã được đặt vào một ô rồi bị trả về thì nhớ loại cột của ô đó: giá không tự vào ô phí, kể cả khi lúc gõ chưa đứng ở cột nào.
  const veKhay = (g) => { Object.assign(g, { cot: g.o?.col ?? g.cot, o: null, khay: true }); n.xd = n.xd.filter((x) => x !== g); };
  const dangCho = (o) => cho.find((x) => x.hoi && x.k === khoa(o));
  // Người gõ đè lên một số đang chờ hỏi: số cũ do chính họ bỏ. Số họ dựa vào để ghi đè là số của sổ ở dưới nó, không phải số chưa ai ghi.
  const daThay = (o) => dangCho(o)?.g.thay ?? (dangCho(o) ? null : thay(o));
  const vaoCho = (k, g, hoiTruoc = laLa(g.v)) => { const cu = cho.find((x) => x.hoi && x.k === k); if (cu) { cu.g.bo = true; boCho((x) => x === cu); } cho.push({ k, v: g.v, g, hoi: hoiTruoc }); g.hoi = hoiTruoc; g.thu = ++thu; }; // thu: thứ tự vào ô, số lấy từ khay vào sau dù gõ trước
  const roiO = () => { hetRoi(); if (n.dang) { if (n.dang.g.o.col === ten.gia) n.giaCuoi = n.dang.g.o.row; vaoCho(n.dang.k, n.dang.g); } n.dang = null; };
  const dong = () => n.giay[n.dong] ?? "DUNG", manKe = (row) => n.thuTu[n.thuTu.indexOf(row) + 1] ?? "DUNG";
  const mat = () => { if (n.tro) n.cot = n.tro.col; n.tro = null; n.ve = null; n.dung ??= []; };
  const chonO = (o) => { n.denCho = Boolean(dangCho(o)); n.tro = { ...o }; n.tay = true; n.coGo = false; n.giay = [...n.thuTu]; n.dong = n.giay.indexOf(o.row); };
  // Bấm chọn chỗ khác, hay dán: giấy có thể ở đó, có thể còn ở chỗ cũ. Gõ liền bốn số thì chắc là đang chép ở đây (GIA-DON-VI-01, sửa đổi (2)).
  const nhayCho = () => { n.nhay += 1; n.lien = 0; };
  const datVao = (g) => { Object.assign(g, { o: { ...n.tro }, thay: daThay(n.tro), thang: thangCua(n.tro), khay: false, chonLai: true, dongY: false, guiLai: true }); n.dat = g; };
  const boDat = () => { const g = n.dat; n.dat = null; if (g) { g.o = null; g.khay = true; } return g; };
  // Ô hiện số mình gõ sau cùng còn chờ kết quả; không có thì số ở bản sổ mới nhất đã tới.
  const thay = (o) => (nhanSo(o) ? cho.findLast((x) => x.k === khoa(o))?.v ?? so.get(khoa(o)) ?? null : null);
  // Bản sổ mới về: ô đang gõ hay ô tự tay chọn thì ở yên, trừ khi chính chuyến đó không còn. Ô máy đưa tới thì hàng trên nó phải vẫn là dòng vừa xong.
  function xetCho() {
    if (!n.tro || n.tro.row === "DUNG") return;
    if (!n.thuTu.includes(n.tro.row)) {
      const g = boDat();
      mat();
      if (g) n.dung.push(g);
      if (n.dang) { n.roi = n.dang.g; n.roi.o = null; n.dang = null; } // đang gõ dở: cả số chuyển sang khay, gõ tiếp ở đó
    } else if (!n.tay && n.thuTu[n.thuTu.indexOf(n.tro.row) - 1] !== n.giay[n.dong - 1]) mat();
  }
  // Người khác đổi đúng ô đang có số chờ hỏi: số đó hết chờ, phải được nêu ra.
  function xetHoi() {
    for (const e of cho.filter((x) => x.hoi)) {
      if (cho.slice(0, cho.indexOf(e)).some((x) => x.k === e.k)) continue;
      if ((so.get(e.k) ?? null) !== e.g.thay) { boCho((x) => x === e); e.g.doi = true; e.g.biet = true; n.xd.push(e.g); }
    }
  }
  // Dòng chưa chép kế dưới `o`, khi màn và giấy còn khớp; null là không chắc.
  function chuaChep(o, giay, d) {
    if (o.row === "DUNG") return null;
    let row = manKe(o.row), toi = d + 1;
    while (row !== "DUNG" && row === giay[toi] && dangCho({ row, col: o.col })) { row = manKe(row); toi += 1; }
    return row === (giay[toi] ?? "DUNG") ? { row, dong: toi } : null;
  }
  // Trả lời xong thì mắt về lại tờ giấy: con trỏ phải ở đúng dòng đó, hoặc dừng. Trang được chọn dừng (`nhe`), và chỉ được chọn ô khác ở hai chỗ quyết định
  // đã nêu (`phu`): cột giá hết mà giá ngay dưới ô vừa trả lời cũng đang chờ (GIA-DON-VI-01, sửa đổi (2)); vừa thêm một phí thì về cột giá còn dở.
  // Trước khi ghé đã dừng vì không chắc thì vẫn dừng (NHAP-LIEU-01 (11)).
  function veCho(xong = false) {
    const o = n.tro, { phi, truoc, ...ve } = n.ve;
    Object.assign(n, ve, { ve: null, nhe: true, phu: [] });
    if (n.tro) xetCho(); else mat();
    if (!n.tro) return;
    n.dung = null;
    // Bấm vào ô đã có số mà không gõ gì là chỉ xem: được về chỗ dở trước đó (GIA-DON-VI-01, sửa đổi (2)).
    if (truoc && thay(n.tro) !== null) n.phu.push(truoc);
    const d = n.giay.indexOf(o.row), duoi = { row: manKe(o.row), col: o.col };
    const hetGia = n.thuTu.every((row) => thay({ row, col: ten.gia }) !== null);
    if (xong && hetGia && (n.tro.row === "DUNG" || truoc?.row === "DUNG") && o.col === ten.gia && d >= 0 && duoi.row === n.giay[d + 1] && dangCho(duoi)) n.phu.push(duoi);
    const gia = phi && n.giay.includes(n.giaCuoi) ? chuaChep({ row: n.giaCuoi, col: ten.gia }, n.giay, n.giay.indexOf(n.giaCuoi)) : null;
    if (gia && (gia.row === 'DUNG' || thay({ row: gia.row, col: ten.gia }) === null)) n.phu.push({ row: gia.row, col: ten.gia });
  }
  return Object.assign(n, {
    thay, mat, dangCho,
    // Bấm "Ghi số của tôi": chỉ khi đã thấy số của đồng nghiệp, và ô không còn số nào khác của mình đang chờ hay đang gõ.
    ghiDuoc: (g) => g.biet && !n.hop && n.xd.findLast((x) => khoa(x.o) === khoa(g.o)) === g && !cho.some((x) => x.k === khoa(g.o)) && n.dang?.k !== khoa(g.o) && khoa(n.dat?.o ?? null) !== khoa(g.o),
    ghiCuaToi(g) {
      n.xd = n.xd.filter((x) => x !== g);
      Object.assign(g, { thay: thay(g.o), guiLai: true, doi: false });
      if (g.o.col === ten.phi) g.dongY = false; // đồng ý lúc trước là cho số cũ của ô: cột phí thì hỏi lại (PHI-ROI-O-01)
      vaoCho(khoa(g.o), g, laLa(g.v) && !g.dongY);
    },
    nhuong(g) { n.xd = n.xd.filter((x) => x !== g); g.bo = true; },
    // Số gõ ra thuộc dòng nào trên giấy (`y`) là chuyện của người, không phụ thuộc màn: kiểm riêng ở `gui`.
    go(v) {
      const o = n.hop ? null : n.tro, dich = nhanSo(o) ? { ...o } : null, g = { v, o: dich, y: dong(), cot: n.tro?.col ?? n.cot, thay: dich && daThay(dich), thang: thangCua(dich), bo: false, khay: false };
      if (!dich) { n.roi = g; return g; }
      boDat(); // vừa bấm chọn ô rồi gõ thẳng: số mới thế chỗ, số từ khay về lại khay
      n.dang = { k: khoa(o), v, g };
      n.tay = true;
      n.coGo = true; // đã gõ ở ô này, kể cả rồi Esc: đây là chỗ dở, không phải ô bấm vào xem
      return g;
    },
    enter() {
      if (n.hop) { if (n.roi) hetRoi(); else n.hop = false; return; } // Enter chỉ trả lời hộp, không dời con trỏ
      const g = n.dat;
      const g0 = Boolean(g || n.dang), sauKhoi = g0 && n.khoi?.o.has(khoa(n.tro)) ? n.khoi : null;
      if (sauKhoi) n.nhay += 1;
      if (g || n.dang || n.roi) { n.lien += 1; if (n.lien >= 4) n.nhay = 1; }
      if (g) { n.dat = null; vaoCho(khoa(g.o), g); }
      roiO();
      if (n.ve) { veCho(true); return; }
      if (n.tro?.row === "DUNG") return;
      // Gõ số khác ở ô lúc tới đã chờ cũng là trả lời: trang được dừng, hay về chỗ dở trước khi bấm tới đó.
      if (n.denCho && g0) { n.nhe = true; n.phu = n.truoc ? [n.truoc] : []; }
      n.dong += 1;
      if (!n.tro) return;
      const ke = manKe(n.tro.row);
      n.tay = n.coGo = false;
      if (ke === dong()) n.tro = { row: ke, col: n.tro.col }; else mat();
      n.denCho = Boolean(n.tro && dangCho(n.tro));
      // Sửa lại một số vừa dán: giấy ở ngay sau khối đã dán, hay người gõ đang gõ lại từ ô này.
      if (sauKhoi) { const ke = chuaChep(sauKhoi.cuoi, n.giay, n.giay.indexOf(sauKhoi.cuoi.row)); n.nhe = true; n.phu = ke ? [{ row: ke.row, col: sauKhoi.cuoi.col }] : []; }
    },
    bam(o) {
      const cu = boDat(), boDo = Boolean(n.dang);
      roiO();
      // Giá chỉ tự vào ô giá, phí chỉ tự vào ô phí; khác cột thì số ở lại khay và ô vừa bấm làm việc như thường.
      const dau = cu ?? n.dung?.[0], g = dau && (![ten.gia, ten.phi].includes(dau.cot) || o.col === ten.khac || dau.cot === o.col) ? dau : undefined, { tro, tay, giay, dong: d, dung, ve } = n;
      if (boDo) n.cot = tro.col;
      n.hop = false;
      n.dung = null;
      n.ve = null;
      if (!g && dangCho(o)) { // ghé trả lời một số chờ: tờ giấy vẫn mở ở dòng cũ; số bỏ dở ở đó đã ghi thì giấy sang dòng sau
        if (boDo && n.khoi?.o.has(khoa(tro))) n.nhay += 1;
        // Dòng có số chờ là dòng đã chép rồi: mắt bỏ qua, xuống dòng chưa chép (GIA-DON-VI-01, sửa đổi 26/12/2026 (2): số kế tiếp vào đúng chuyến của nó).
        const ke = boDo ? chuaChep(tro, giay, d) : null;
        n.lien = 0;
        // Ô Khác không bao giờ là chỗ gõ dở (specs/v7-gia-la-cho-o.md): qua đó rồi mới ghé thì về chỗ trước khi tới ô Khác.
        const goc = tro?.col === ten.khac && n.truocKhac ? n.truocKhac : { tro, tay, giay, dong: d, dung };
        n.ve = ve ?? (boDo ? { tro: ke && { row: ke.row, col: tro.col }, tay: false, giay, dong: ke?.dong ?? d + 1, dung: [], phi: tro.col === ten.phi } : { ...goc, phi: false, truoc: n.truoc });
      } else {
        if (boDo) { const ke = chuaChep(tro, giay, d); n.truoc = ke && { row: ke.row, col: tro.col }; }
        else if ((!tay || n.coGo) && tro && tro.row !== "DUNG" && tro.col !== ten.khac) n.truoc = { ...tro };
        nhayCho();
      }
      if (o.col !== ten.khac) n.truocKhac = null;
      else if (tro?.col !== ten.khac) {
        const ke = boDo ? chuaChep(tro, giay, d) : null;
        n.truocKhac = ve ? { ...ve, dung: ve.dung && [] } : boDo ? { tro: ke && { row: ke.row, col: tro.col }, tay: false, giay, dong: ke?.dong ?? d + 1, dung: [], cot: tro.col } : { tro, tay, giay, dong: d, dung: [], cot: tro?.col ?? n.cot };
      }
      chonO(o);
      if (g && nhanSo(o)) datVao(g);
    },
    nhat(g) { n.dung = null; n.tay = true; datVao(g); },
    dap(co) {
      const e = dangCho(n.tro);
      if (co) { e.hoi = false; e.g.dongY = true; } else { e.g.bo = true; boCho((x) => x === e); }
      if (n.ve) veCho(co); else { n.nhe = true; n.phu = []; }
    },
    esc() {
      const ghe = n.ve && !n.dang && !n.dat && !n.roi && !n.hop;
      boDat(); if (n.dang) n.dang.g.bo = true; if (n.roi) n.roi.bo = true; n.dang = null; n.roi = null; n.hop = false;
      if (ghe && dangCho(n.tro)) veCho();
      else if (ghe) { n.nhe = true; n.phu = n.ve.tro ? [n.ve.tro] : []; } // số chờ ở đó vừa được xử lý xong: đứng yên hay về chỗ cũ đều được
      else if (!n.dang && n.tro && dangCho(n.tro)) { const ke = chuaChep(n.tro, n.giay, n.giay.indexOf(n.tro.row)); n.nhe = true; n.phu = ke ? [{ row: ke.row, col: n.tro.col }] : []; }
    },
    dan(o, ds) {
      boDat();
      roiO();
      n.dung = null;
      n.ve = null;
      if (!n.tro || khoa(n.tro) !== khoa(o)) chonO(o);
      nhayCho();
      n.tay = true;
      let row = o.row;
      const ra = [];
      for (const [i, v] of ds.entries()) {
        const y = n.giay[n.giay.indexOf(o.row) + i] ?? "DUNG", dich = row && row !== "DUNG" ? { row, col: o.col } : null;
        const g = { v, y, o: dich, cot: o.col, thay: dich && daThay(dich), thang: thangCua(dich), bo: false, khay: false };
        ra.push(g);
        if (!dich) { if (!row) n.dung ??= []; vaoKhay(g); continue; }
        const ke = manKe(row);
        row = ke === (n.giay[n.giay.indexOf(o.row) + i + 1] ?? "DUNG") ? ke : null;
      }
      for (const g of ra) if (g.o) { vaoCho(khoa(g.o), g, false); if (o.col === ten.gia) n.giaCuoi = g.o.row; }
      const vao = ra.filter((g) => g.o);
      n.khoi = vao.length ? { o: new Set(vao.map((g) => khoa(g.o))), cuoi: { ...vao.at(-1).o } } : null;
      if (n.khoi) { const ke = chuaChep(n.khoi.cuoi, n.giay, n.giay.indexOf(n.khoi.cuoi.row)); n.truoc = ke && { row: ke.row, col: o.col }; }
      return ra;
    },
    them(g) { g.thang = thangCua(g.o); cho.push({ k: khoa(g.o), v: g.v, g }); g.thu = ++thu; },
    traLoi(g, dap) {
      if (dap.lost) { g.mat = true; return; }
      const { o, v } = g, k = khoa(o);
      if (dap.code === "MONTH_LOCKED") { n.chan.add(g.thang); g.bay = false; return; }
      if (dap.code === "FORBIDDEN") { n.chan.add("tat"); g.bay = Boolean(g.mat); return; } // từng mất trả lời thì vẫn chưa biết đã ghi hay chưa
      g.bay = false;
      if (dap.code === "ROW_GONE" || dap.code === "ROW_MOVED") {
        for (const e of cho.filter((x) => x.g === g || (x.g.o.row === o.row && x.g.thang === g.thang))) { boCho((x) => x === e); veKhay(e.g); }
        return;
      }
      if (!dap.ok) { // từ chối một ô thì các số gõ sau ở đúng ô đó cũng dừng, ô khác thì không
        const biet = (so.get(k) ?? null) !== g.thay;
        for (const e of cho.filter((x) => x.k === k)) { e.g.biet = biet; n.xd.push(e.g); }
        boCho((x) => x.k === k);
        xetHoi();
        return;
      }
      n.xd = n.xd.filter((x) => khoa(x.o) !== k || o.col === ten.them);
      boCho((x) => x.v === v);
      if (dap.version > ban) { ban = dap.version; so.set(k, v); } // bản sổ tới trước đã gồm lượt ghi này, có khi đã gồm cả số người khác ghi sau
      xetHoi();
    },
    banMoi(v, cells2, order2, thang2) {
      if (v < ban) return;
      ban = v;
      so.clear();
      for (const [k, x] of cells2) so.set(k, x);
      n.thuTu = [...order2];
      cuaThang = new Map(thang2);
      for (const e of cho.filter((x) => !x.g.bay && thangCua(x.g.o) !== x.g.thang)) { boCho((x) => x === e); veKhay(e.g); }
      for (const g of n.xd.filter((x) => thangCua(x.o) !== x.thang)) veKhay(g);
      for (const g of n.xd) g.biet = true;
      xetHoi();
      xetCho();
    },
  });
}

class ViPham extends Error { constructor(luat, ke) { super(`${luat}: ${ke}`); this.luat = luat; } }

/** Chạy một chuỗi `dai` bước. Ném ViPham khi một bất biến bị phạm; trả số lần đã ghi. */
function chayChuoi(hat, sai = "", dai = 60, tao = taoLoi, ten = COT_MO_HINH) {
  const r = ngauNhien(hat), chon = (ds) => ds[Math.floor(r() * ds.length)], hong = (luat, ke) => { throw new ViPham(luat, ke); };
  const COT = [ten.gia, ten.phi, ten.khac];
  const S = { version: 1, order: ["a", "b", "c", "d"], thang: new Map([["a", "T1"], ["b", "T1"], ["c", "T2"], ["d", "T2"]]), khoa: new Set(), matQuyen: false, cells: new Map(), daTra: new Map(), ghi: [] };
  for (const x of S.order) for (const c of COT) S.cells.set(`${x}|${c}`, `g${x}${c}`);
  const loi = tao({ order: S.order, cells: S.cells, version: 1, hoi, thang: S.thang }, sai), { s, on } = loi, nguoiGo = nguoi(S.order, S.cells, ten, S.thang);
  const giay = [], mang = [], tuChoi = new Set(), daNeu = new Set();
  let so = 100;

  // ---- Máy chủ: quyền trước, rồi khóa đã ghi thì trả đúng kết quả cũ, rồi chuyến còn ở chỗ đã thấy không, khóa tháng, "số đã thấy". Chỉ nhớ lệnh đã ghi ----
  function mayChu(m) {
    const k = khoa(m.addr), co = S.cells.get(k) ?? null, thang = S.thang.get(m.addr.row), tu = (code) => ({ ok: false, code });
    if (S.matQuyen) return tu("FORBIDDEN");
    if (S.daTra.has(m.id)) return S.daTra.get(m.id);
    if (!thang) return tu("ROW_GONE");
    if (m.thang !== undefined && m.thang !== thang) return tu("ROW_MOVED");
    if (S.khoa.has(thang)) return tu("MONTH_LOCKED");
    if (!m.add && !m.blind && co !== m.saw) { tuChoi.add(k); return tu("CELL_CHANGED"); }
    if (giay.find((x) => x.v === m.value).thang !== thang) hong("I5", `${m.value} ghi vào chuyến ${m.addr.row} đã sang tháng khác mà chưa hỏi`);
    S.version += 1;
    S.ghi.push({ id: m.id, k, value: m.value, truoc: m.add ? null : co, luc: giay.length });
    if (!m.add) S.cells.set(k, m.value);
    const dap = { ok: true, version: S.version };
    S.daTra.set(m.id, dap);
    return dap;
  }
  function gui(m, thuLai = false) {
    if (!m) return;
    const g = giay.find((x) => x.v === m.value);
    if (!g) hong("I1", `gửi ${m.value}, số không ai gõ`);
    if (g.bo) hong("I2", `${m.value} đã bỏ bằng Esc mà vẫn gửi`);
    if (g.hoi && !g.dongY) hong("HOI", `${m.value} là số lạ, chưa ai đồng ý mà đã gửi`);
    if (khoa(g.o) !== khoa(m.addr)) hong("I1", `${m.value} gõ ở ${khoa(g.o)} mà lệnh gửi đi cho ${khoa(m.addr)}`);
    if (g.y && !g.chonLai && g.y !== m.addr.row) hong("I1", `${m.value} trên giấy là của ${g.y} mà lệnh gửi đi cho ${m.addr.row}`);
    if (g.id && g.id !== m.id && !g.guiLai) hong("GHI-LAI", `${m.value} đã có kết quả, không ai bấm ghi lại mà trang tự gửi`);
    if (!thuLai && (nguoiGo.chan.has("tat") || nguoiGo.chan.has(g.thang))) hong("PHAM-VI", `${m.value} được gửi trong phạm vi máy chủ đã báo dừng, chưa ai bấm gửi tiếp`);
    Object.assign(g, { id: m.id, guiLai: false, bay: true });
    if (!m.add && m.saw !== g.thay) hong("I5", `${khoa(g.o)}: lệnh nói đã thấy ${m.saw}, người gõ thấy ${g.thay}`);
    mang.push({ loai: "lenh", m, g });
  }
  function mangDi() {
    if (!mang.length) return;
    const [p] = mang.splice(Math.floor(r() * mang.length), 1), nhap = s.draft && { ...s.draft }, banCu = s.so.version;
    if (p.loai === "lenh") {
      const x = r(); // mất trước khi tới máy chủ, mất sau khi đã ghi, hay về đủ
      const dap = x < 0.08 ? { lost: true } : mayChu(p.m);
      mang.push({ loai: "dap", id: p.m.id, g: p.g, dap: x < 0.16 ? { lost: true } : dap });
      return;
    }
    if (p.loai === "dap") { nguoiGo.traLoi(p.g, p.dap); on.reply(p.id, p.dap); } else { nguoiGo.banMoi(p.v, p.cells, p.order, p.thang); on.snapshot(p.v, p.cells, p.order, p.thang); }
    const conChuyen = nhap && nguoiGo.thuTu.includes(nhap.addr.row); // chuyến bị xóa giữa lúc gõ thì số phải nằm nguyên ở khay
    if (nhap && (conChuyen ? s.draft?.text !== nhap.text || khoa(s.draft.addr) !== khoa(nhap.addr) : s.loose !== nhap.text && !s.notices.some((x) => x.kind === "chua-vao-o" && x.value === nhap.text))) hong("I2", "phản hồi làm đổi số đang gõ dở");
    if (s.so.version < banCu) hong("I3", "bản sổ cũ thay bản mới");
  }

  // ---- Người ----
  const bamO = (o) => { nguoiGo.bam(o); on.click({ ...o }); }, nhanEnter = (phim) => { nguoiGo.enter(); on[phim](); };
  const nhanEsc = () => { nguoiGo.esc(); on.esc(); }; // người gõ tự bỏ số đang gõ; số vừa lấy từ khay thì về lại khay
  // Người khác thêm, xóa, chuyển sang tháng khác hay đổi chỗ một chuyến.
  function doiSo() {
    const x = r(), i = Math.floor(r() * (S.order.length - 1));
    S.version += 1;
    if (x < 0.5 || S.order.length < 4) { const id = `n${++so}`; const cho = 1 + Math.floor(r() * 3); S.thang.set(id, S.thang.get(S.order[cho - 1])); S.order.splice(cho, 0, id); for (const c of COT) S.cells.set(`${id}|${c}`, null); }
    else if (x < 0.75) { const [id] = S.order.splice(i, 1); if (x < 0.63) S.thang.delete(id); else S.thang.set(id, "T9"); }
    else S.order.splice(i, 2, S.order[i + 1], S.order[i]);
  }
  function goSo() {
    const g = nguoiGo.go(String(++so));
    giay.push(g);
    for (const chu of g.v) { on.digit(chu); if (r() < 0.12) buoc(true); }
  }
  // Khóa tháng, mất quyền, và người dùng xử lý ô xung đột: riêng một lượt bốc số, không phụ thuộc bước chính.
  function vien(giuaSo) {
    const x = r();
    if (x < 0.012) { if (S.khoa.size) S.khoa.clear(); else S.khoa.add(chon(["T1", "T2"])); }
    else if (x < 0.02) S.matQuyen = !S.matQuyen;
    else if (x < 0.04 && S.matQuyen) S.matQuyen = false;
    else if (x < 0.07 && nguoiGo.chan.size) { nguoiGo.chan.clear(); on.resume(); }
    else if (x < 0.14 && !giuaSo && nguoiGo.xd.length) {
      const g = chon(nguoiGo.xd), id = s.notices.find((y) => y.kind === "xung-dot" && y.value === g.v)?.id;
      if (r() < 0.75) { if (nguoiGo.ghiDuoc(g)) nguoiGo.ghiCuaToi(g); on.mine(id); } else { nguoiGo.nhuong(g); on.dismiss(id); }
    }
  }
  function buoc(giuaSo = false) {
    vien(giuaSo);
    const x = r();
    if (x < 0.34) mangDi();
    else if (x < 0.44) mang.push({ loai: "ban", v: S.version, cells: new Map(S.cells), order: [...S.order], thang: new Map(S.thang) });
    else if (x < 0.52) { S.version += 1; S.cells.set(`${chon(S.order)}|${chon([ten.gia, ten.phi])}`, `x${++so}`); }
    else if (x < 0.55) doiSo();
    else if (x < 0.58) gui(on.retry(), true);
    else if (giuaSo) return;
    else if (x < 0.6) { nguoiGo.hop = true; on.ask(); }
    else if (x < 0.62) nhanEsc();
    else if (x < 0.7) bamO({ row: chon(nguoiGo.thuTu), col: chon([ten.gia, ten.gia, ten.phi, ten.khac]) });
    else if (x < 0.705) { const v = String(++so), row = chon(nguoiGo.thuTu); giay.push({ v, o: { row, col: ten.them }, thay: null }); nguoiGo.them(giay.at(-1)); on.add(row, v); }
    else if (x < 0.74) {
      const taiO = nguoiGo.tro?.col === ten.gia && nguoiGo.tro.row !== "DUNG" && r() < 0.5; // dán ở ô đã chọn từ trước, sổ có thể đã đổi thứ tự
      const tu = taiO ? { ...nguoiGo.tro } : { row: chon(nguoiGo.thuTu), col: ten.gia }, ds = [String(++so), String(++so)];
      giay.push(...nguoiGo.dan(tu, ds));
      on.paste({ ...tu }, ds);
    } else if (nguoiGo.dat && x < 0.88) nhanEnter("enter"); // số từ khay đã nằm trong ô: nhìn rồi Enter
    else if (nguoiGo.ve && nguoiGo.dangCho(nguoiGo.tro) && !nguoiGo.dang && !nguoiGo.dat && !nguoiGo.hop && x < 0.94) {
      const y = r();
      if (y < 0.5) { nguoiGo.dap(true); on.answer(true); } else if (y < 0.75) { nguoiGo.dap(false); on.answer(false); } else nhanEsc();
    } else if (x < 0.76) {
      const g = chon(giay.filter((h) => h.o && nguoiGo.thuTu.includes(h.o.row) && nguoiGo.dangCho(h.o)?.g === h).concat(null));
      if (g) bamO(g.o);
    } else if (x < 0.78) {
      const khay = giay.filter((g) => g.khay && !g.bo);
      if (khay.length && !nguoiGo.hop && !nguoiGo.dat && !nguoiGo.dang && !nguoiGo.ve && nguoiGo.tro && nguoiGo.tro.row !== "DUNG" && nguoiGo.tro.col !== ten.khac) {
        const g = chon(khay);
        nguoiGo.nhat(g);
        on.pick(g.v);
      }
    } else { goSo(); const y = r(); if (y < 0.54) nhanEnter("enter"); else if (y < 0.76) nhanEnter("down"); else if (y < 0.95) bamO({ row: chon(nguoiGo.thuTu), col: ten.gia }); else nhanEsc(); }
    gui(loi.pump());
    kiem();
  }

  // ---- Bất biến sau mỗi bước ----
  function kiem() {
    if (nguoiGo.nhe && nguoiGo.tro && !s.active) nguoiGo.mat(); // trả lời xong mà trang chọn dừng: được
    const phu = nguoiGo.nhe && khoa(s.active) !== khoa(nguoiGo.tro) && nguoiGo.phu.find((x) => khoa(x) === khoa(s.active));
    if (phu) Object.assign(nguoiGo, { tro: { ...phu }, tay: false, ve: null, ...(phu.row === "DUNG" ? { dong: nguoiGo.giay.length, dung: null } : { dong: nguoiGo.giay.indexOf(phu.row) }) });
    // Đã nhảy qua từ hai chỗ trở lên thì trang được nói là không biết giấy đang ở đâu: con trỏ tới ô dừng, số gõ tiếp chỉ được nêu ra.
    else if (nguoiGo.nhe && nguoiGo.tro && s.active?.row === "DUNG" && nguoiGo.nhay >= 2) Object.assign(nguoiGo, { tro: { ...s.active }, tay: false, dong: nguoiGo.giay.length, dung: null });
    // Trước khi ghé không ở ô nào, hay ở ô dừng: cả hai đều là dừng, số gõ tiếp vào khay, không vào chuyến nào.
    else if (nguoiGo.nhe && !nguoiGo.tro && s.active?.row === "DUNG") Object.assign(nguoiGo, { tro: { ...s.active }, tay: false, dong: nguoiGo.giay.length, dung: null });
    nguoiGo.nhe = false;
    for (const x of s.notices) daNeu.add(x.value);
    const cho = (o) => (o?.row === "DUNG" ? "DUNG" : khoa(o)); // ô dừng chỉ có một, con trỏ tới đó từ cột nào cũng vậy
    if (cho(s.active) !== cho(nguoiGo.tro)) hong("I1", `con trỏ ở ${khoa(s.active)}, theo phím đã bấm phải ở ${khoa(nguoiGo.tro)}`);
    const dat = nguoiGo.dat;
    if (dat && (s.draft?.text !== dat.v || khoa(s.draft.addr) !== khoa(dat.o))) hong("I2", `đã chọn ${khoa(dat.o)} cho ${dat.v} mà ô hiện ${s.draft?.text ?? "trống"}`);
    for (const row of nguoiGo.thuTu) for (const col of [ten.gia, ten.phi]) {
      const co = loi.shown({ row, col }), can = nguoiGo.thay({ row, col });
      if (co !== can) hong("I3", `${row}|${col} hiện ${co}, phải là ${can}`);
    }
    for (const w of S.ghi) {
      const g = giay.find((x) => x.v === w.value);
      if (!g) hong("I1", `ghi ${w.value}, số không ai gõ`);
      if (!g.o || khoa(g.o) !== w.k) hong("I1", `${w.value} gõ ở ${g.o ? khoa(g.o) : "chỗ không phải ô"} mà ghi vào ${w.k}`);
      const cuaMinh = giay.some((x) => x.thu < g.thu && x.v === w.truoc && x.o && khoa(x.o) === w.k);
      if (g.o.col !== ten.them && w.truoc !== g.thay && !cuaMinh) hong("I5", `${w.k}: đè ${w.truoc}, lúc gõ thấy ${g.thay}`);
      if (S.ghi.filter((x) => x.value === w.value).length > 1) hong("I6", `ghi hai lần ${w.value}`);
    }
    for (const x of s.notices) {
      const o = giay.find((g) => g.v === x.value)?.o;
      if (x.kind === "xung-dot" && khoa(o) !== khoa(x.addr)) hong("I4", `số ${x.value} gõ ở ${khoa(o)} mà câu báo nói ${khoa(x.addr)}`);
    }
    for (const g of nguoiGo.xd) if (!s.notices.some((x) => x.kind === "xung-dot" && x.value === g.v)) hong("I4", `${g.v} ở ${khoa(g.o)} chưa lưu, chưa ai xử lý mà cảnh báo đã mất`);
    for (const x of s.notices) if (S.ghi.some((w) => w.value === x.value)) hong("I4", `báo chưa lưu ${x.value} mà sổ đã có`);
    for (const id of s.saved) if (!S.ghi.some((w) => w.id === id)) hong("I4", `báo đã lưu ${id} mà sổ không có`);
  }

  for (let i = 0; i < dai; i += 1) buoc();
  const chayHet = () => {
    for (let i = 0; i < 4000; i += 1) {
      gui(loi.pump());
      if (mang.length) mangDi(); else { const m = on.retry(); if (!m) return; gui(m, true); }
    }
  };
  const conCho = () => s.outbox.filter((c) => c.state !== "ask").map((c) => giay.find((g) => g.v === c.value));
  // Mạng tốt trở lại, có quyền trở lại. Tháng còn khóa thì chỉ số của đúng tháng đó được nằm lại, và chưa ai bấm thì không số nào của nó được gửi.
  // Hai lượt: câu "mất quyền" gửi từ trước có thể tới sau khi người dùng đã bấm gửi tiếp.
  S.matQuyen = false;
  for (let i = 0; i < 2; i += 1) { nguoiGo.chan.delete("tat"); on.resume("tat"); chayHet(); }
  kiem();
  for (const g of conCho()) if (!nguoiGo.chan.has(g.thang)) hong("I7", `${g.v} của ${khoa(g.o)} nằm lại theo phạm vi khác`);
  S.khoa.clear();
  nguoiGo.chan.clear();
  on.resume();
  chayHet();
  kiem();
  for (const g of conCho()) hong("I2", `${g.v} của ${khoa(g.o)} không bao giờ được gửi`);
  for (const g of giay) {
    // Đã nêu ra rồi mới gõ lại đúng ô đó và lưu được thì câu báo hết việc (HANG-DOI-GIU-SO-01 (1)); chưa từng nêu thì vẫn là mất.
    const goLai = daNeu.has(g.v) && g.o && g.o.col !== ten.them && giay.some((h) => h.thu > g.thu && h.o && khoa(h.o) === khoa(g.o) && S.ghi.some((w) => w.value === h.v));
    if (goLai && s.notices.some((x) => x.kind === "xung-dot" && x.value === g.v)) hong("I4", `${g.v} đã được gõ lại và lưu mà câu "Chưa lưu" còn đó`);
    const con = g.bo || goLai || nguoiGo.dangCho(g.o)?.v === g.v || S.ghi.some((w) => w.value === g.v) || s.notices.some((x) => x.value === g.v) || s.draft?.text.includes(g.v) || s.loose.includes(g.v);
    if (!con) hong("I2", `số ${g.v} gõ ở ${g.o ? khoa(g.o) : "ngoài ô"} biến mất, không câu nào nêu`);
  }
  for (const x of s.notices) if (x.kind === "chua-vao-o" && giay.find((g) => g.v === x.value)?.o) hong("I2", `${x.value} đã có ô mà còn nằm ở khay`);
  // I7: chỉ ô mà máy chủ thật sự từ chối mới bị dừng, dù ô khác có được nêu tên hay không.
  for (const x of s.notices) if (x.kind === "xung-dot" && !tuChoi.has(khoa(x.addr)) && !giay.find((g) => g.v === x.value)?.doi) hong("I7", `${x.value} ở ${khoa(x.addr)} bị bỏ theo xung đột của ô khác`);
  return S.ghi.length;
}

module.exports = { chayChuoi, ViPham };
