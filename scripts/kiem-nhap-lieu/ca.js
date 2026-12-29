// Các lỗi nhập liệu đã biết: mỗi file trong ca/ là một lỗi, kèm chuỗi ngắn nhất làm nó hiện ra.
//   the    số thẻ Theo dõi việc; "luat-…" là chỗ luật hiện hành yếu hơn bất biến, không phải lỗi; null là việc web đang làm đúng
//   ten    một câu, theo lời người gõ
//   mong   đúng các lỗi { loai, o, so } mà chuỗi này PHẢI ra hôm nay; sửa xong lỗi thì để []
//   vung   lượt tìm ngẫu nhiên nhận ra lỗi này bằng gì: đúng `loai`, cột `o`, kiểu sổ `cot` (nếu có ghi), và lỗi phải HẾT khi bỏ riêng từng
//          thứ trong `co` ra khỏi chuỗi. Trong vùng thì chỉ đếm, không đỏ, nên khai hẹp nhất có thể. Sửa xong lỗi thì để [].
//   chuoi  chuỗi tự đủ để phát lại

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { boThu, dauHieu } = require("./chuoi.js");

const THU_MUC = path.join(__dirname, "ca");
const docCa = () => fs.readdirSync(THU_MUC).filter((f) => f.endsWith(".json")).sort().map((f) => ({ file: f, ...JSON.parse(fs.readFileSync(path.join(THU_MUC, f), "utf8")) }));

// Hai câu hỏi khác nhau, hai cách so:
//   cungLoi   đúng lỗi đó: cùng loại, cùng ô, cùng số của người gõ. Rút gọn dùng cách này; so lỏng hơn thì chuỗi rút xong là của một lỗi khác.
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

/** Vùng đã khai gây ra lỗi này: { ca, vung }, hoặc undefined là lỗi lạ. `loiCua(chuỗi)`: chạy lại chuỗi, trả các lỗi. */
async function vungCua(chuoi, loi, ds, loiCua) {
  const co = new Set(dauHieu(chuoi, loi).co);
  for (const ca of ds) {
    for (const v of ca.vung) {
      if ((v.loai && !v.loai.includes(loi.loai)) || (v.o && !v.o.includes(cot(loi))) || (v.cot && v.cot !== chuoi.mau.cot) || !v.co.every((x) => co.has(x))) continue;
      let dung = true;
      for (const x of v.co) dung = dung && !(await loiCua(boThu(chuoi, x))).some((y) => cungKieu(y, loi));
      if (dung) return { ca, vung: v };
    }
  }
  return undefined;
}

/** Xếp mọi kiểu lỗi của một chuỗi: [{ loi, the }], `the` null là lỗi lạ. Không chỉ xét lỗi đầu: lỗi cũ đứng trước không được che lỗi mới.
 * Lỗi đầu hay kéo theo lỗi khác (con trỏ lệch thì mọi số sau đều lệch): lỗi không thuộc riêng vùng nào mà hết khi bỏ thao tác của một thẻ
 * đã nhận trong chính chuỗi này thì là hậu quả của thẻ đó. */
async function xepLoai(chuoi, cacLoi, ds, loiCua) {
  const kieu = cacLoi.filter((x, i) => cacLoi.findIndex((y) => cungKieu(x, y)) === i), ra = [];
  for (const loi of kieu) { const v = await vungCua(chuoi, loi, ds, loiCua); ra.push({ loi, the: v?.ca.the ?? null, vung: v?.vung }); }
  const daNhan = ra.filter((x) => x.the && x.vung.co.length);
  for (const x of ra.filter((y) => !y.the)) {
    for (const { the, vung } of daNhan) {
      const bo = vung.co.reduce(boThu, chuoi);
      if (!(await loiCua(bo)).some((y) => cungKieu(y, x.loi))) { x.the = the; break; }
    }
  }
  return ra.map(({ loi, the }) => ({ loi, the }));
}

module.exports = { docCa, vungCua, xepLoai, soVoiMong, cungLoi, cungKieu, THU_MUC };
