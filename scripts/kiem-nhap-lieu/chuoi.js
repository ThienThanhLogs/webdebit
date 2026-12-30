// Chuỗi thao tác của bộ kiểm nhập liệu: sinh theo seed, rút gọn, kể lại bằng lời. Hàm thuần, không đụng trình duyệt.
//
// Một chuỗi là JSON tự đủ: phát lại không cần seed, không cần giờ thật, không phụ thuộc bộ sinh đổi về sau.
//   { phien, hat, mau: { cot, chuyen }, nhip, buoc: [...] }
//   mau   dữ liệu giả lúc mở sổ. cot "rieng": loại phí Neo có cột riêng; "khac": mọi phụ phí nằm ở cột Khác.
//   nhip  số mili giây của trang trôi qua sau mỗi phím. Đồng hồ trang chỉ chạy khi một bước cho chạy (nguoi-go.js).
//   buoc  thứ tự sự kiện, gồm cả thứ tự mạng: câu trả lời của máy chủ chỉ về khi có bước `mang`.
//
// Bước:
//   luot         bấm ô `tu` rồi gõ liền không nhìn màn; `viec` là các số { so, o, phim } xen với bước mạng, người khác, chờ.
//                phim null: gõ xong không nhấn gì, cú bấm chuột của bước sau mới rời ô
//   xoa          bấm ô, chọn cả, Delete; `phim` Enter là chốt xóa, không có thì chưa rời ô
//   dan        dán `so` từ ô `tu` trở xuống rồi bấm Ghi
//   doi-ngay     đổi ngày, trả lời câu hỏi chuyển tháng      hoan-tac   bấm Hoàn tác của dòng mờ
//   esc          nhấn Esc                                     nguoi-khac người khác ghi `so` vào `o`
//   chen         chuyến mới xuất hiện trước chuyến `truoc`   tin        trang nhận tin có thay đổi và tự đọc lại sổ
//   cho          `ms` mili giây trôi qua                      mang       một lệnh hay lượt đọc đang chờ được trả lời:
//       viec  xong | het (mọi thứ đang chờ) | ghi (máy chủ ghi, chưa trả lời) | mat-truoc | mat-sau (đã ghi rồi mới mất) | ban

"use strict";

const PHIEN = 1;
const DONG = [11, 12, 13, 14, 15, 16];

function ngauNhien(hat) {
  let a = hat >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mauSo(cot) {
  return { cot, chuyen: DONG.map((id) => ({ id, ngay: `2026-09-${id + 4}`, gia: "50000000", phi: cot === "rieng" && id < 13 ? ["250000"] : [] })) };
}

// Các nhóm thao tác và trọng số. Mỗi chuỗi chỉ dùng vài nhóm bốc ngẫu nhiên: nếu chuỗi nào cũng có đủ nhóm thì lỗi dễ gặp nhất
// luôn nổ trước và che các lỗi khác.
const NHOM = { gia: 5, phi: 4, "mui-ten": 2, hang: 3, "xoa-phi": 2, dan: 3, "nguoi-khac": 3, chen: 2, "doi-ngay": 2, "hoan-tac": 1, "sua-lai": 3, "roi-o": 3, esc: 1, "mang-xau": 2 };

function sinh(hat, { tat = [], doDai = 4 } = {}) {
  const r = ngauNhien(hat), chon = (ds) => ds[Math.floor(r() * ds.length)];
  const cot = r() < 0.65 ? "rieng" : "khac";
  let n = 0;
  const gia = () => String(41_000_000 + ++n * 10_000), phi = () => String(300_000 + ++n * 1000), cuaHo = () => String(61_000_000 + ++n * 10_000);
  const duoc = Object.keys(NHOM).filter((k) => k !== "gia" && !tat.includes(k) && !(cot === "khac" && ["phi", "xoa-phi"].includes(k)));
  const bat = new Set(duoc.filter((k) => r() < 0.18 + NHOM[k] * 0.05));
  const mang = chon(["nhanh", "cham", "cham", "lon-xon"]);
  const lam = ["gia", "gia", "phi", "hang", "xoa-phi", "dan", "doi-ngay", "hoan-tac", "sua-lai", "esc"].filter((k) => k === "gia" || bat.has(k));
  const buoc = [];

  const viecMang = () => {
    if (bat.has("mang-xau") && r() < 0.3) return { lam: "mang", viec: chon(["mat-truoc", "mat-sau", "ban", "ghi"]), thu: 0 };
    return { lam: "mang", viec: "xong", thu: mang === "lon-xon" ? Math.floor(r() * 3) : 0 };
  };
  // Việc xảy ra xung quanh người gõ, chen được cả vào giữa một lượt gõ.
  const chungQuanh = () => {
    const x = r();
    if (bat.has("nguoi-khac") && x < 0.12) return [{ lam: "nguoi-khac", o: `${chon(DONG)}:${r() < 0.75 || cot === "khac" ? "gia" : "phi"}`, so: cuaHo() }, ...(r() < 0.6 ? [{ lam: "tin" }] : [])];
    if (bat.has("chen") && x > 0.93) return [{ lam: "chen", truoc: chon(DONG.slice(1)) }, { lam: "tin" }];
    if (mang === "nhanh") return [{ lam: "mang", viec: "het", thu: 0 }];
    return r() < 0.5 ? [viecMang()] : r() < 0.15 ? [{ lam: "cho", ms: chon([100, 400, 1200]) }] : [];
  };
  const luot = (cua, tuDong, dem) => {
    const viec = [];
    for (let i = tuDong; i < Math.min(DONG.length, tuDong + dem); i += 1) {
      const id = DONG[i];
      if (cua === "hang") {
        const coPhi = r() < 0.65;
        viec.push({ so: gia(), o: `${id}:gia`, phim: coPhi ? "Tab" : "Enter" });
        if (coPhi) viec.push({ so: phi(), o: `${id}:phi`, phim: "Enter" });
      } else {
        const phim = bat.has("mui-ten") && r() < 0.35 ? "ArrowDown" : "Enter";
        const go = { so: cua === "gia" ? gia() : phi(), o: `${id}:${cua}`, phim };
        if (mang !== "nhanh" && r() < 0.15) go.giua = { sau: 1 + Math.floor(r() * 5), ...viecMang() };
        viec.push(go);
      }
      viec.push(...chungQuanh());
    }
    const cuoi = viec.findLast((x) => x.so && !x.lam);
    if (bat.has("roi-o") && cuoi.phim === "Enter" && r() < 0.6) cuoi.phim = null;
    return { lam: "luot", tu: viec[0].o, viec };
  };

  for (let i = 0; i < doDai; i += 1) {
    const k = chon(lam), tu = Math.floor(r() * 4), dem = 1 + Math.floor(r() * 3);
    if (["gia", "phi", "hang"].includes(k)) buoc.push(luot(k, tu, dem));
    if (k === "sua-lai") {   // gõ rồi quay lại sửa đúng ô đó khi lệnh trước có thể còn đang chờ
      const o = `${DONG[tu]}:gia`;
      buoc.push({ lam: "luot", tu: o, viec: [{ so: gia(), o, phim: "Enter" }] }, ...chungQuanh(), { lam: "luot", tu: o, viec: [{ so: gia(), o, phim: "Enter" }] });
    }
    if (k === "xoa-phi") buoc.push({ lam: "xoa", o: `${chon([11, 12])}:phi`, ...(r() < 0.4 && { phim: "Enter" }) }, luot("gia", tu, dem));
    if (k === "dan") {
      const so = Array.from({ length: Math.min(dem + 1, DONG.length - tu) }, gia);
      buoc.push({ lam: "dan", tu: `${DONG[tu]}:gia`, so });
      if (r() < 0.5) buoc.push(...chungQuanh(), luot("gia", tu, 1));
    }
    if (k === "doi-ngay") buoc.push({ lam: "doi-ngay", dong: 16, ngay: `2026-08-${20 + i}`, tra: r() < 0.75 ? "chuyen" : "giu" }, ...chungQuanh(), luot("gia", Math.min(tu, 2), dem));
    if (k === "hoan-tac") {   // chưa chuyến nào sang tháng khác thì không có nút Hoàn tác để bấm
      const soLan = (lam) => buoc.filter((b) => b.lam === lam && b.tra !== "giu").length;
      if (soLan("doi-ngay") <= soLan("hoan-tac")) buoc.push({ lam: "doi-ngay", dong: 16, ngay: `2026-08-${20 + i}`, tra: "chuyen" }, { lam: "mang", viec: "het", thu: 0 }, ...(r() < 0.5 ? [luot("gia", Math.min(tu, 2), dem)] : []));
      buoc.push({ lam: "hoan-tac", thu: 0 });
    }
    if (k === "esc") {   // phần lớn là bỏ một số đang gõ dở
      if (r() < 0.7) { const go = luot("gia", tu, 1); go.viec = [{ ...go.viec[0], phim: null }]; buoc.push(go); }
      buoc.push({ lam: "esc" });
    }
    buoc.push(...chungQuanh());
  }
  // `ma` theo bước suốt lúc rút gọn hay bỏ bớt thao tác, để so hai lượt chạy theo từng bước (doiChieu ở ca.js).
  return { phien: PHIEN, hat, mau: mauSo(cot), nhip: chon([20, 60, 60, 120]), buoc: buoc.map((b, ma) => ({ ma, ...b })) };
}

// ---- Rút gọn ----
// Các bản nhỏ hơn một bậc. Chỉ bỏ những thứ mà bỏ đi chuỗi vẫn là việc một người làm được: bỏ một số ở giữa lượt gõ thì con trỏ và giấy
// lệch nhau do bộ kiểm, không phải do web, nên trong một lượt chỉ được cắt số đầu hoặc số cuối.
function* nhoHon(chuoi) {
  const { buoc } = chuoi, thay = (moi) => ({ ...chuoi, buoc: moi });
  for (let khuc = Math.floor(buoc.length / 2); khuc >= 1; khuc = Math.floor(khuc / 2)) {
    for (let i = buoc.length - khuc; i >= 0; i -= khuc) yield thay([...buoc.slice(0, i), ...buoc.slice(i + khuc)]);
  }
  for (const [i, b] of buoc.entries()) {
    const doi = (moi) => thay(buoc.map((x, j) => (j === i ? { ...b, ...moi } : x)));
    if (b.lam === "dan" && b.so.length > 1) yield doi({ so: b.so.slice(0, -1) });
    if (b.lam !== "luot") continue;
    const cacSo = b.viec.filter((x) => x.so && !x.lam);
    if (cacSo.length > 1) {
      yield doi({ viec: b.viec.slice(0, b.viec.lastIndexOf(cacSo.at(-1))) });
      const hai = b.viec.indexOf(cacSo[1]);
      if (cacSo[1].o.endsWith(b.tu.split(":")[1])) yield doi({ tu: cacSo[1].o, viec: b.viec.slice(hai) });
    }
    for (const [j, v] of b.viec.entries()) {
      if (v.lam) yield doi({ viec: b.viec.filter((_, k) => k !== j) });
      if (v.giua) yield doi({ viec: b.viec.map((x, k) => { if (k !== j) return x; const con = { ...x }; delete con.giua; return con; }) });
    }
  }
  for (const [i, b] of buoc.entries()) if (b.lam === "mang" && b.viec !== "xong" && b.viec !== "het") yield thay(buoc.map((x, j) => (j === i ? { ...b, viec: "xong" } : x)));
  if (chuoi.nhip !== 60) yield { ...chuoi, nhip: 60 };
}

/** Bỏ dần tới khi không bỏ thêm được gì mà `conLoi(chuỗi)` vẫn đúng. Trả { chuoi, lan, het }: số lần đã thử, và đã rút tới cùng hay
 * phải dừng vì hết lượt (`tran`) hay hết giờ (`han`, mốc Date.now()). */
async function rutGon(chuoi, conLoi, { tran = 400, han = Infinity } = {}) {
  let lan = 0, tot = chuoi, tiep = true;
  while (tiep) {
    tiep = false;
    for (const nho of nhoHon(tot)) {
      if (!nho.buoc.length) continue;
      if (lan >= tran || Date.now() > han) return { chuoi: tot, lan, het: false };
      lan += 1;
      if (await conLoi(nho)) { tot = nho; tiep = true; break; }
    }
  }
  return { chuoi: tot, lan, het: true };
}

// ---- Bỏ đúng một thứ ----
// Cùng chuỗi, không còn thao tác hay sự cố `thu`. Phím Tab và mũi tên thì thay bằng Enter, để con trỏ và giấy vẫn khớp; các
// việc khác vẫn nguyên. Số người gõ định đưa vào không được mất theo: phụ phí gõ sau Tab thì gõ riêng ở cuối chuỗi, giá dán thì gõ từng ô. Bỏ luôn cả
// số thì "số này còn mất không" lúc nào cũng ra "không". Phụ phí để cuối và nhấn Esc sau mỗi số vì ở sổ gộp cột Khác, khung phụ phí mở ra che các ô sau.
// `thayCho` giữ tên thao tác cũ để so theo từng bước.
// Bước đã bấm hụt (`hut`, ghiHut) thì số của nó chưa hề được đưa vào, không có gì phải giữ: gõ vào là thêm việc chuỗi gốc không có.
const ghiHut = (chuoi, vetBuoc) => { const hut = new Set((vetBuoc ?? []).filter((b) => b.hut).map((b) => b.ma)); return hut.size ? { ...chuoi, buoc: chuoi.buoc.map((b) => (hut.has(b.ma) ? { ...b, hut: true } : b)) } : chuoi; };
function boThu(chuoi, thu) {
  // Đổi ngày cùng một chuyến nhiều lần: chỉ giữ lần sau cùng.
  if (thu === "doi-ngay-lai") return { ...chuoi, buoc: chuoi.buoc.filter((b, i) => b.lam !== "doi-ngay" || !chuoi.buoc.slice(i + 1).some((x) => x.lam === "doi-ngay" && x.dong === b.dong)) };
  if (thu === "chuyen-thang") return { ...chuoi, buoc: chuoi.buoc.filter((b) => b.lam !== "doi-ngay" || b.tra !== "chuyen") };
  const phiCuoi = [], bo = (b) => {
    if (b.lam === "mang" && b.viec === thu) return [{ ...b, viec: "xong" }];
    if (b.lam === thu && thu === "dan" && !b.hut) {
      const id = chuoi.mau.chuyen.map((c) => c.id), dau = id.indexOf(Number(b.tu.split(":")[0]));
      return [{ ma: b.ma, thayCho: "dan", lam: "luot", tu: b.tu, viec: b.so.map((so, i) => ({ so, o: `${id[dau + i]}:gia`, phim: "Enter" })) }];
    }
    if (b.lam === thu && !b.thayCho) return [];
    if (b.lam !== "luot") return [b];
    const viec = [];
    let sauTab = false;
    for (const v of b.viec.flatMap((x) => (x.lam ? bo(x) : [x]))) {
      if (!v.so || v.lam) { viec.push(v); continue; }
      if (sauTab) { sauTab = false; if (!b.hut) phiCuoi.push({ ma: b.ma, lam: "luot", tu: v.o, viec: [v] }, { ma: b.ma, thayCho: "luot", lam: "esc" }); continue; }
      const moi = { ...v, ...(v.giua && { giua: bo(v.giua)[0] }) };
      if (thu === "hang" && v.phim === "Tab") { moi.phim = "Enter"; sauTab = true; }
      if (thu === "mui-ten" && v.phim === "ArrowDown") moi.phim = "Enter";
      viec.push(moi);
    }
    return [{ ...b, viec }];
  };
  return { ...chuoi, buoc: [...chuoi.buoc.flatMap(bo), ...phiCuoi] };
}

// ---- Dấu hiệu và lời kể ----
const viecCon = (chuoi) => chuoi.buoc.filter((b) => b.lam !== "esc" || !b.thayCho).flatMap((b) => (b.lam === "luot" ? [b, ...b.viec.flatMap((v) => (v.giua ? [v, v.giua] : [v]))] : [b]));

/** Dấu hiệu của một lỗi trong chuỗi đã rút gọn: loại lỗi, cột bị, kiểu sổ, và đúng những thứ còn phải có mới ra lỗi. */
function dauHieu(chuoi, loi) {
  const co = new Set(), doiNgay = chuoi.buoc.filter((b) => b.lam === "doi-ngay").map((b) => b.dong);
  if (new Set(doiNgay).size < doiNgay.length) co.add("doi-ngay-lai");
  if (chuoi.buoc.some((b) => b.lam === "doi-ngay" && b.tra === "chuyen")) co.add("chuyen-thang");
  for (const v of viecCon(chuoi)) {
    if (v.lam === "luot") {
      const so = v.viec.filter((x) => x.so && !x.lam);
      if (so.some((x) => x.phim === "Tab")) co.add("hang");
      if (so.some((x) => x.phim === "ArrowDown")) co.add("mui-ten");
    } else if (v.lam === "mang") { if (["mat-truoc", "mat-sau", "ban"].includes(v.viec)) co.add(v.viec); }
    else if (v.lam && !["tin", "cho"].includes(v.lam)) co.add(v.lam);
  }
  return { loai: loi.loai, o: loi.o?.split(":")[1] ?? null, cot: chuoi.mau.cot, co: [...co].sort() };
}
const chuDau = (d) => `${d.loai} ${d.o ?? "-"} | ${d.cot} | ${d.co.join("+") || "go"}`;

const tien = (so) => (/^\d+$/.test(so) ? Number(so).toLocaleString("de-DE") : so);
function ke(b) {
  if (!b.lam) return `gõ ${tien(b.so)} (giấy: ${b.o})${b.giua ? `, sau ${b.giua.sau} chữ số thì ${ke(b.giua)}` : ""}, ${b.phim ? `nhấn ${b.phim}` : "để đó, chưa nhấn gì"}`;
  switch (b.lam) {
    case "luot": return `bấm ô ${b.tu}, rồi không nhìn màn: ${b.viec.map(ke).join("; ")}`;
    case "xoa": return `bấm ô ${b.o}, xóa trắng, ${b.phim ? `nhấn ${b.phim}` : "chưa rời ô"}`;
    case "dan": return `dán ${b.so.map(tien).join(", ")} từ ô ${b.tu} xuống, bấm Ghi`;
    case "doi-ngay": return `đổi ngày chuyến ${b.dong} thành ${b.ngay}, chọn ${b.tra === "chuyen" ? "Chuyển" : "Giữ ngày cũ"}`;
    case "hoan-tac": return `bấm Hoàn tác thứ ${b.thu + 1}`;
    case "esc": return "nhấn Esc";
    case "nguoi-khac": return `người khác ghi ${tien(b.so)} vào ${b.o}`;
    case "chen": return `có chuyến mới trước chuyến ${b.truoc}`;
    case "tin": return "trang tự đọc lại sổ";
    case "cho": return `chờ ${b.ms} ms`;
    case "mang": return { xong: `một việc đang chờ xong${b.thu ? ` (thứ ${b.thu + 1})` : ""}`, het: "mọi việc đang chờ xong", ghi: "máy chủ ghi, chưa trả lời", "mat-truoc": "mất mạng, lệnh chưa tới",
      "mat-sau": "đã ghi rồi mất mạng", ban: "máy chủ báo bận" }[b.viec];
    default: throw new Error(`bước lạ: ${b.lam}`);
  }
}

const VIEC_BAM = { luot: "gõ liền", xoa: "xóa", dan: "dán", "doi-ngay": "đổi ngày", "hoan-tac": "Hoàn tác" };
/** Cộng vào `tong` phần chuỗi định làm và phần đã làm thật: bước phải bấm (theo loại), số phải gõ. Bấm hụt thì các số của lượt đó không được gõ,
 * nên "không có lỗi mới" chỉ nói về phần đã làm. */
function doPhu(tong, chuoi, { vetBuoc, vet }) {
  const xong = new Set((vetBuoc ?? []).filter((b) => !b.hut).map((b) => b.ma));
  for (const b of chuoi.buoc.filter((x) => VIEC_BAM[x.lam])) {
    const dem = tong.viec[b.lam] ??= { dinh: 0, hut: 0 };
    dem.dinh += 1;
    if (!xong.has(b.ma)) dem.hut += 1;
  }
  tong.soDinh += chuoi.buoc.reduce((n, b) => n + (b.lam === "dan" ? b.so.length : b.lam === "luot" ? b.viec.filter((v) => !v.lam).length : 0), 0);
  tong.soGo += vet.reduce((n, d) => n + (/^gõ /.test(d) ? 1 : /^dán /.test(d) ? d.split(" ")[1].split(",").length : 0), 0);
  return tong;
}
const kePhu = ({ viec, soDinh, soGo }) => {
  const ds = Object.entries(viec), dinh = ds.reduce((n, [, x]) => n + x.dinh, 0), hut = ds.reduce((n, [, x]) => n + x.hut, 0);
  return `Đã làm trọn ${dinh - hut}/${dinh} bước phải bấm, gõ ${soGo}/${soDinh} số${hut ? `. Hụt: ${ds.filter(([, x]) => x.hut).map(([lam, x]) => `${VIEC_BAM[lam]} ${x.hut}/${x.dinh}`).join(", ")}` : ""}.`;
};

module.exports = { doPhu, kePhu, PHIEN, DONG, NHOM, ngauNhien, mauSo, sinh, nhoHon, rutGon, boThu, ghiHut, dauHieu, chuDau, ke };
