// Các lỗi nhập liệu đã biết: mỗi file trong ca/ là một lỗi, kèm chuỗi ngắn nhất làm nó hiện ra.
//   the    số thẻ Theo dõi việc; "luat-…" là chỗ luật hiện hành yếu hơn bất biến, không phải lỗi; null là việc web đang làm đúng
//   ten    một câu, theo lời người gõ
//   mong   đúng các lỗi { loai, o, so } mà chuỗi này PHẢI ra hôm nay; sửa xong lỗi thì để []
//   vung   lượt tìm ngẫu nhiên nhận ra lỗi này bằng gì: đúng `loai`, cột `o`, kiểu sổ `cot` (nếu có ghi), và lỗi phải HẾT khi bỏ riêng từng
//          thứ trong `co` ra khỏi chuỗi. Trong vùng thì chỉ đếm, không đỏ, nên khai hẹp nhất có thể. Sửa xong lỗi thì để [].
//   chuoi  chuỗi tự đủ để phát lại
//   nguon  lượt CI đã tìm ra lỗi, nếu có; banGoc là chuỗi đầy đủ của lượt đó trước khi rút gọn, phải ra đúng `mong` như `chuoi`.
//          Chuỗi đầy đủ gặp thêm lỗi của thẻ khác thì khai hết ở mongGoc, vẫn so đúng từng lỗi: mongGoc = `mong` + các lỗi thêm đó
//          Chuỗi đầy đủ hóa ra là một lỗi khác với chuỗi ngắn thì để nó ở ca của lỗi đó; nguon.chuoiDayDu chỉ tới file ấy
//   chuaBaseline   chuỗi đầy đủ phát lại không y hệt: { vi, gap, chuoi } chỉ là bằng chứng để đọc, không bài thử nào chạy, không phép nhận lỗi nào dùng

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { boThu, dauHieu } = require("./chuoi.js");

const THU_MUC = path.join(__dirname, "ca");
const docCa = () => fs.readdirSync(THU_MUC).filter((f) => f.endsWith(".json")).sort().map((f) => ({ file: f, ...JSON.parse(fs.readFileSync(path.join(THU_MUC, f), "utf8")) }));

// Hai câu hỏi khác nhau, hai cách so:
//   cungLoi   đúng lỗi đó: cùng loại, cùng ô, cùng số của người gõ. Rút gọn dùng cách này hoặc cungMatMat (vẫn đúng số đó mất, chỉ đổi tên);
//             so lỏng hơn thì chuỗi rút xong là của một lỗi khác.
//   cungKieu  cùng loại, cùng cột. Hỏi "bỏ thao tác của thẻ cũ thì lỗi hết chưa" dùng cách này: còn bất cứ lỗi nào cùng kiểu là chưa hết,
//             nên một lỗi mới không bị nhận nhầm là lỗi cũ chỉ vì nó chuyển sang ô bên cạnh.
const cot = (x) => x.o?.split(":")[1];
const cungKieu = (a, b) => a.loai === b.loai && cot(a) === cot(b);
const cungLoi = (a, b) => a.loai === b.loai && a.o === b.o && (a.so ?? null) === (b.so ?? null) && (a.o != null || a.ke === b.ke);

/** Lỗi gặp được so với lỗi đã khai. Khác theo chiều nào cũng phải báo: thừa là lỗi mới, thiếu là lỗi đã hết mà chưa ai ghi nhận.
 * So cả số của người gõ: thêm một số nữa rơi vào cùng ô cũng là lỗi mới. */
function soVoiMong(gap, mong) {
  const ten = (x) => [x.loai, x.o ?? "-", x.so].filter(Boolean).join(" "), a = [...new Set(gap.map(ten))], b = mong.map(ten);
  return { moi: a.filter((x) => !b.includes(x)), het: b.filter((x) => !a.includes(x)), loiMoi: gap.filter((x) => !b.includes(ten(x))) };
}

/** Kết luận của một lượt đối chiếu `kq` so với lượt chạy chuỗi gốc `goc`: { trangThai: "xong", loi } hoặc { trangThai: "unknown", vi }.
 * Chỉ "xong" khi mọi bước còn lại đều làm được hay bấm hụt y như ở chuỗi gốc. So tổng số lần hụt là không đủ: chuỗi gốc hụt Hoàn tác, lượt này hụt
 * đúng số cần kiểm, hai tổng vẫn bằng nhau. Bước chuỗi gốc hụt mà nay làm được cũng không so được: nó có thể đè mất dấu vết của lỗi.
 * Unknown không mang danh sách lỗi: coi nó là "hết lỗi" thì một lỗi mới bị nhận là lỗi cũ và lượt tìm xanh oan. */
function doiChieu(kq, goc) {
  const unknown = (vi) => ({ trangThai: "unknown", vi }), ke = (hut) => (hut ? "bấm hụt" : "làm được");
  if (kq.hong) return unknown(kq.hong);
  if (!Array.isArray(kq.vetBuoc) || !Array.isArray(goc?.vetBuoc)) return unknown("không có vết từng bước để so");
  const truoc = new Map(goc.vetBuoc.map((b) => [b.ma, b]));
  for (const { ma, lam, hut } of kq.vetBuoc) {
    const cu = truoc.get(ma);
    if (!Number.isInteger(ma) || cu?.lam !== lam) return unknown(`bước ${ma} (${lam}) không có ở chuỗi gốc`);
    if (cu.hut !== hut) return unknown(`bước ${ma} (${lam}) ${ke(hut)}, ở chuỗi gốc thì ${ke(cu.hut)}`);
  }
  return { trangThai: "xong", loi: kq.loi };
}
// Một số người gõ đã đưa vào mà không về đúng ô thì mang tên nào là tùy chuyện xung quanh: sổ có còn số gõ trước không, màn có từng nói không, số đi
// lạc hay mất hẳn. Bỏ thao tác của thẻ cũ làm đổi đúng những chuyện đó, nên phải theo chính số ấy ở chính ô ấy, không theo tên lỗi. Số tiền trong một
// chuỗi không trùng nhau nên số đi lạc (SAI-O, `o` là ô nó rơi vào) nhận ra bằng số; ngày thì có trùng nên luôn phải đúng ô.
const SO_CU = ["SO-CU-DE-MOI", "SO-CU-BAO-MAT"], MAT_SO = [...SO_CU, "MAT-IM", "BAO-ROI-MAT", "BAO-DA-LUU", "SAI-O"];
const cungMatMat = (a, b) => a.so != null && a.so === b.so && MAT_SO.includes(a.loai) && MAT_SO.includes(b.loai) && (a.o === b.o || /^\d+$/.test(a.so) && [a, b].some((x) => x.loai === "SAI-O"));
const conLoi = (y, loi) => cungKieu(y, loi) || cungMatMat(y, loi) || SO_CU.includes(y.loai) && SO_CU.includes(loi.loai) && cot(y) === cot(loi);
// `nhom`: mọi lỗi cùng kiểu của chuỗi. Chỉ theo lỗi đầu thì lỗi đứng sau đổi tên là lọt.
const daHet = (kq, nhom) => kq.trangThai === "xong" && !kq.loi.some((y) => nhom.some((x) => conLoi(y, x)));

const hopKieu = (v, loi, chuoi, co) => !(v.loai && !v.loai.includes(loi.loai)) && !(v.o && !v.o.includes(cot(loi))) && !(v.cot && v.cot !== chuoi.mau.cot) && v.co.every((x) => co.has(x));

/** Vùng đã khai gây ra lỗi này: { ca, vung }, hoặc undefined là lỗi lạ. `loiCua(chuỗi)`: chạy lại chuỗi, trả doiChieu(). `nhom`: các lỗi cùng kiểu. */
async function vungCua(chuoi, loi, ds, loiCua, nhom = [loi]) {
  const co = new Set(dauHieu(chuoi, loi).co);
  for (const ca of ds) {
    for (const v of ca.vung) {
      if (!hopKieu(v, loi, chuoi, co)) continue;
      let dung = true;
      for (const x of v.co) dung = dung && daHet(await loiCua(boThu(chuoi, x)), nhom);
      if (dung) return { ca, vung: v };
    }
  }
  return undefined;
}

/** Xếp mọi kiểu lỗi của một chuỗi: [{ loi, the }], `the` null là lỗi lạ; thêm `chuaRo` khi có lượt đối chiếu unknown nên chưa biết mới hay cũ. Không chỉ xét lỗi đầu: lỗi cũ đứng trước không được che lỗi mới.
 * Lỗi đầu hay kéo theo lỗi khác (con trỏ lệch thì mọi số sau đều lệch): lỗi không thuộc riêng vùng nào mà hết khi bỏ thao tác của một thẻ
 * đã nhận trong chính chuỗi này thì là hậu quả của thẻ đó. */
async function xepLoai(chuoi, cacLoi, ds, loiCua) {
  const kieu = cacLoi.filter((x, i) => cacLoi.findIndex((y) => cungKieu(x, y)) === i), ra = [];
  let unknown;
  const nhomCua = (loi) => cacLoi.filter((x) => cungKieu(x, loi)), hoi = async (c) => { const k = await loiCua(c); if (k.trangThai !== "xong") unknown = true; return k; };
  for (const loi of kieu) { unknown = false; const v = await vungCua(chuoi, loi, ds, hoi, nhomCua(loi)); ra.push({ loi, the: v?.ca.the ?? null, vung: v?.vung, chuaRo: unknown }); }
  const daNhan = ra.filter((x) => x.the && x.vung.co.length);
  for (const x of ra.filter((y) => !y.the)) {
    unknown = x.chuaRo;
    for (const { the, vung } of daNhan) {
      const bo = vung.co.reduce(boThu, chuoi);
      if (daHet(await hoi(bo), nhomCua(x.loi))) { x.the = the; break; }
    }
    x.chuaRo = unknown;
  }
  return ra.map(({ loi, the, chuaRo }) => ({ loi, the, ...(!the && chuaRo && { chuaRo }) }));
}

/** Lỗi không thuộc riêng thẻ nào: hai thẻ cũ chồng nhau, hay còn một nguyên nhân chưa ai khai? Bỏ cùng lúc thao tác của mọi thẻ có thể gây ra kiểu lỗi
 * này, cộng các thẻ đã nhận lỗi khác trong chính chuỗi (`theDaNhan`: chúng hay kéo theo). `cacLoi`: mọi lỗi của chuỗi; một số vừa SAI-O ở ô này vừa
 * MAT-IM ở ô kia là một mất mát, nên xét cả hai tên. Trả { chuoi, kq, con }: `con` là lỗi cùng kiểu vẫn còn,
 * nghĩa là chắc chắn có nguyên nhân chưa khai. Chuỗi trả về không còn thao tác của thẻ cũ nên rút gọn nó thì ra đúng lỗi mới. */
async function boMoiThe(chuoi, loi, ds, theDaNhan, loiCua, cacLoi = [loi]) {
  const cungKieuCu = cacLoi.filter((x) => cungKieu(x, loi)), nhom = cacLoi.filter((x) => cungKieuCu.some((y) => x === y || cungMatMat(x, y)));
  const co = new Set(dauHieu(chuoi, loi).co), vung = ds.flatMap((ca) => ca.vung.filter((v) => nhom.some((x) => hopKieu(v, x, chuoi, co)) || theDaNhan.includes(ca.the) && v.co.every((x) => co.has(x))));
  const con = [...new Set(vung.flatMap((v) => v.co))].reduce((c, x) => boThu(c, x), chuoi), kq = await loiCua(con);
  return { chuoi: con, kq, con: kq.trangThai === "xong" ? kq.loi.find((y) => nhom.some((x) => conLoi(y, x))) : undefined };
}

module.exports = { docCa, vungCua, xepLoai, boMoiThe, doiChieu, soVoiMong, cungMatMat, cungLoi, cungKieu, THU_MUC };
