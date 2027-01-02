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
const NHOM = { gia: 5, phi: 4, "mui-ten": 2, hang: 3, "xoa-phi": 2, dan: 3, "nguoi-khac": 3, chen: 2, "doi-ngay": 2, "hoan-tac": 1, "sua-lai": 3, "roi-o": 3, esc: 1, "mang-xau": 2, "mat-dong": 3 };

// Lượt sạch bỏ các nhóm này: mỗi nhóm hôm nay làm web sai ở vài chuỗi, nên để vào thì lượt nào cũng đỏ và không ai thấy khi gõ thường vừa hỏng thêm.
// Còn lại: gõ giá và phụ phí liền tay, Enter, bấm chuột rời ô, sửa lại ô vừa gõ, Esc, mạng chậm, mất mạng, máy chủ bận. Sửa xong lỗi của nhóm nào thì
// bỏ nhóm đó khỏi đây. Chữ bên phải in ở đầu mọi tổng kết, để không ai đọc "đạt" thành "nhập liệu không còn lỗi".
const NGOAI_SACH = { hang: "Tab sang phụ phí", "mui-ten": "phím mũi tên", dan: "dán cột giá", "xoa-phi": "xóa trắng phụ phí", chen: "chuyến mới chen vào", "doi-ngay": "đổi ngày", "hoan-tac": "Hoàn tác",
  "nguoi-khac": "người khác sửa cùng lúc", "mat-dong": "người khác chuyển chuyến đi" };
// Tắt các nhóm trên thì hai tình huống này cũng không còn đường nào sinh ra, nên cũng phải nói. Bài thử so hai lượt với nhau để danh sách không thiếu.
const KEM_SACH = ["phụ phí ở cột Khác", "trang đọc lại sổ giữa lúc gõ"];

function sinh(hat, { tat = [], doDai = 4 } = {}) {
  const r = ngauNhien(hat), chon = (ds) => ds[Math.floor(r() * ds.length)];
  const cot = r() < 0.65 ? "rieng" : "khac";
  let n = 0;
  const gia = () => String(41_000_000 + ++n * 10_000), phi = () => String(300_000 + ++n * 1000), cuaHo = () => String(61_000_000 + ++n * 10_000);
  // Gõ theo hàng ở sổ chỉ có cột Khác đã chốt (NHAP-LIEU-01 (8)); ở sổ có cột phí riêng thì chưa: tắt `hang-rieng` để chỉ bỏ nửa sau.
  const duoc = Object.keys(NHOM).filter((k) => k !== "gia" && !tat.includes(k) && !(cot === "khac" && ["phi", "xoa-phi"].includes(k)) && !(k === "hang" && cot === "rieng" && tat.includes("hang-rieng")));
  // Nhóm thêm sau dùng nguồn ngẫu nhiên riêng: chuỗi không bốc trúng nó thì vẫn y như trước khi có nó, hạt cũ phát lại được.
  const r2 = ngauNhien(hat ^ 0x5bd1e995);
  const bat = new Set(duoc.filter((k) => (k === "mat-dong" ? r2 : r)() < 0.18 + NHOM[k] * 0.05));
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
    if (bat.has("mat-dong") && r2() < 0.1) { const id = DONG[1 + Math.floor(r2() * 4)]; return [{ lam: "nguoi-khac", o: `${id}:ngay`, so: `2026-08-${id}` }, ...(r2() < 0.8 ? [{ lam: "tin" }] : [])]; }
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
      // Người gõ vừa Tab sang phụ phí, đọc giấy, thì chính chuyến dưới con trỏ bị người khác dời đi và màn đã vẽ lại. Hai việc rời nhau ở chungQuanh gần như
      // không bao giờ bốc ra đủ thứ tự đó, nên lỗi mất số ở đó từng lọt qua mọi lượt ngẫu nhiên.
      if (cua === "hang" && bat.has("mat-dong") && viec.at(-1).phim === "Enter" && viec.at(-2)?.phim === "Tab" && r2() < 0.5) {
        viec.splice(-1, 0, { lam: "nguoi-khac", o: `${id}:ngay`, so: `2026-08-${id}` }, { lam: "tin" }, { lam: "mang", viec: "het", thu: 0 }, { lam: "cho", ms: r2() < 0.5 ? 150 : 700 });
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
  // `ma` theo bước suốt lúc rút gọn, để vết của một lượt chạy (vetBuoc) nói được đúng bước nào bấm hụt.
  return { phien: PHIEN, hat, mau: mauSo(cot), nhip: chon([20, 60, 60, 120]), buoc: buoc.map((b, ma) => ({ ma, ...b })) };
}

// Seed đã ghim cùng kết quả của nó (seed-co-dinh.json, HAT_XANH) phải ra đúng chuỗi cũ: bỏ các nhóm thêm sau lúc ghim.
const sinhCoDinh = (hat) => sinh(hat, { tat: ["mat-dong"] });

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

// ---- Dấu hiệu và lời kể ----
const viecCon = (chuoi) => chuoi.buoc.flatMap((b) => (b.lam === "luot" ? [b, ...b.viec.flatMap((v) => (v.giua ? [v, v.giua] : [v]))] : [b]));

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
  const xong = new Set((vetBuoc ?? []).filter((b) => !b.hut).map((b) => b.ma)), khong = new Set((vetBuoc ?? []).filter((b) => b.boQua).map((b) => b.ma));
  for (const b of chuoi.buoc.filter((x) => VIEC_BAM[x.lam])) {
    const dem = tong.viec[b.lam] ??= { dinh: 0, hut: 0, khong: 0 };
    if (khong.has(b.ma)) { dem.khong += 1; continue; }   // không có gì để làm: không tính là đã làm, cũng không là hụt
    dem.dinh += 1;
    if (!xong.has(b.ma)) dem.hut += 1;
  }
  tong.soDinh += chuoi.buoc.reduce((n, b) => n + (b.lam === "dan" ? b.so.length : b.lam === "luot" ? b.viec.filter((v) => !v.lam).length : 0), 0);
  tong.soGo += vet.reduce((n, d) => n + (/^gõ /.test(d) ? 1 : /^dán /.test(d) ? d.split(" ")[1].split(",").length : 0), 0);
  return tong;
}
const kePhu = ({ viec, soDinh, soGo }) => {
  const ds = Object.entries(viec), dinh = ds.reduce((n, [, x]) => n + x.dinh, 0), hut = ds.reduce((n, [, x]) => n + x.hut, 0), khong = ds.filter(([, x]) => x.khong);
  return `Đã làm trọn ${dinh - hut}/${dinh} bước phải bấm, gõ ${soGo}/${soDinh} số${hut ? `. Hụt: ${ds.filter(([, x]) => x.hut).map(([lam, x]) => `${VIEC_BAM[lam]} ${x.hut}/${x.dinh}`).join(", ")}` : ""}${khong.length ? `. Không áp dụng (chuyến đã rời tháng, chưa có gì để hoàn tác): ${khong.map(([lam, x]) => `${VIEC_BAM[lam]} ${x.khong}`).join(", ")}` : ""}.`;
};

module.exports = { VIEC_BAM, doPhu, kePhu, PHIEN, DONG, NHOM, NGOAI_SACH, KEM_SACH, ngauNhien, mauSo, sinh, sinhCoDinh, nhoHon, rutGon, dauHieu, chuDau, ke };
