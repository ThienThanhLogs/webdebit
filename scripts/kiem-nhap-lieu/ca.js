// Các lỗi nhập liệu đã biết: mỗi file trong ca/ là một lỗi, kèm chuỗi ngắn nhất làm nó hiện ra.
//   the    số thẻ Theo dõi việc ("moi-1"… khi chưa có thẻ)        ten   một câu, theo lời người gõ
//   mong   đúng các lỗi mà chuỗi này PHẢI ra hôm nay; sửa xong lỗi thì để []
//   vung   lượt tìm ngẫu nhiên nhận ra lỗi này bằng gì: đúng `loai`, cột `o`, kiểu sổ `cot` (nếu có ghi), và lỗi phải HẾT khi bỏ riêng từng
//          thứ trong `co` ra khỏi chuỗi. Trong vùng thì chỉ đếm, không đỏ, nên khai hẹp nhất có thể. Sửa xong lỗi thì để [].
//   chuoi  chuỗi tự đủ để phát lại

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { boThu, dauHieu } = require("./chuoi.js");

const THU_MUC = path.join(__dirname, "ca");
const docCa = () => fs.readdirSync(THU_MUC).filter((f) => f.endsWith(".json")).sort().map((f) => ({ file: f, ...JSON.parse(fs.readFileSync(path.join(THU_MUC, f), "utf8")) }));

/** Lỗi gặp được so với lỗi đã khai. Khác theo chiều nào cũng phải báo: thừa là lỗi mới, thiếu là lỗi đã hết mà chưa ai ghi nhận. */
function soVoiMong(gap, mong) {
  const ten = (x) => `${x.loai} ${x.o ?? "-"}`, a = [...new Set(gap.map(ten))], b = mong.map(ten);
  return { moi: a.filter((x) => !b.includes(x)), het: b.filter((x) => !a.includes(x)) };
}

/** Ca đã khai gây ra lỗi này, hoặc undefined: lỗi lạ. `conLoi(chuỗi)`: chạy lại chuỗi, lỗi còn không. */
async function caCua(chuoi, loi, ds, conLoi) {
  const co = new Set(dauHieu(chuoi, loi).co), nho = new Map(), cotO = loi.o?.split(":")[1];
  const hetKhiBo = async (x) => { if (!nho.has(x)) nho.set(x, !await conLoi(boThu(chuoi, x))); return nho.get(x); };
  for (const ca of ds) {
    for (const v of ca.vung) {
      if ((v.loai && !v.loai.includes(loi.loai)) || (v.o && !v.o.includes(cotO)) || (v.cot && v.cot !== chuoi.mau.cot) || !v.co.every((x) => co.has(x))) continue;
      let dung = true;
      for (const x of v.co) dung = dung && await hetKhiBo(x);
      if (dung) return ca;
    }
  }
  return undefined;
}

module.exports = { docCa, caCua, soVoiMong, THU_MUC };
