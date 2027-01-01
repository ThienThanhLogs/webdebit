// Các lỗi nhập liệu đã biết: mỗi file trong ca/ là một lỗi, kèm chuỗi ngắn nhất làm nó hiện ra.
//   the    số thẻ Theo dõi việc; "luat-…" là chỗ luật hiện hành yếu hơn bất biến, không phải lỗi; null là việc web đang làm đúng
//   ten    một câu, theo lời người gõ
//   mong   đúng các lỗi { loai, o, so } mà chuỗi này PHẢI ra hôm nay; sửa xong lỗi thì để []
//   daSua  lỗi của ca đã hết trên web từ khi nào, theo việc nào. Ca ở lại để lỗi quay về là đỏ
//   chuoi  chuỗi tự đủ để phát lại
//   nguon  lượt CI đã tìm ra lỗi, nếu có; banGoc là chuỗi đầy đủ của lượt đó trước khi rút gọn, phải ra đúng `mong` như `chuoi`.
//          Chuỗi đầy đủ gặp thêm lỗi của thẻ khác thì khai hết ở mongGoc, vẫn so đúng từng lỗi: mongGoc = `mong` + các lỗi thêm đó
//          Chuỗi đầy đủ có cú bấm hụt thì khai đúng số lần ở hutGoc
//          Chuỗi đầy đủ hóa ra là một lỗi khác với chuỗi ngắn thì để nó ở ca của lỗi đó; nguon.chuoiDayDu chỉ tới file ấy
//   chuaBaseline   chuỗi đầy đủ phát lại không y hệt: { vi, gap, chuoi } chỉ là bằng chứng để đọc, không bài thử nào chạy

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const THU_MUC = path.join(__dirname, "ca");
// Đường nhập mới: mọi lỗi đã khai của đường đang chạy phải hết, trừ các mục ở duong-moi.json, mỗi mục trỏ tới một câu còn chờ chủ.
const MOI = process.env.WEBDEBIT_NHAP_LOI === "1" ? require("./duong-moi.json") : null;
const mongMoi = (muc) => muc?.mong ?? [];
const docCa = () => fs.readdirSync(THU_MUC).filter((f) => f.endsWith(".json")).sort().map((f) => {
  const ca = { file: f, ...JSON.parse(fs.readFileSync(path.join(THU_MUC, f), "utf8")) };
  return MOI ? { ...ca, mong: mongMoi(MOI.ca[f]), ...(ca.banGoc && { mongGoc: mongMoi(MOI.ca[`${f}#goc`] ?? MOI.ca[f]), hutGoc: MOI.hutGoc[f]?.so ?? ca.hutGoc }) } : ca;
});
const mongCuaSeed = (ds) => (MOI ? [...ds, ...MOI.seedThem.map((hat) => ({ hat }))].map((x) => ({ ...x, mong: mongMoi(MOI.seed[x.hat]) })) : ds);

// Đúng lỗi đó: cùng loại, cùng ô, cùng số của người gõ. Rút gọn bám theo cách này: so lỏng hơn thì chuỗi rút xong là của một lỗi khác.
const cungLoi = (a, b) => a.loai === b.loai && a.o === b.o && (a.so ?? null) === (b.so ?? null) && (a.o != null || a.ke === b.ke);

/** Lỗi gặp được so với lỗi đã khai. Khác theo chiều nào cũng phải báo: thừa là lỗi mới, thiếu là lỗi đã hết mà chưa ai ghi nhận.
 * So cả số của người gõ: thêm một số nữa rơi vào cùng ô cũng là lỗi mới. */
function soVoiMong(gap, mong) {
  const ten = (x) => [x.loai, x.o ?? "-", x.so].filter(Boolean).join(" "), a = [...new Set(gap.map(ten))], b = mong.map(ten);
  return { moi: a.filter((x) => !b.includes(x)), het: b.filter((x) => !a.includes(x)), loiMoi: gap.filter((x) => !b.includes(ten(x))) };
}

/** Luật thêm của lượt sạch. Nói chung thì "không lưu được nhưng màn có nêu" là đúng luật: người khác vừa sửa thì phải từ chối. Lượt sạch không có
 * ai khác, nên mọi lời từ chối đều vô cớ. `goDo`: số gõ sau cùng còn nằm trong ô đang mở, chưa nhấn gì, nên chưa vào sổ là đúng. */
function luatSach({ coBao = [], goDo = null, thuLaiVoCo = false }) {
  return [...coBao.filter((x) => x.o !== goDo?.o || x.so !== goDo.so).map(({ o, so }) => ({ loai: "TU-CHOI-VO-CO", luat: "I2", o, so, ke: `${so} (${o}) không vào sổ dù không ai khác sửa gì; màn có báo` })),
    ...(thuLaiVoCo ? [{ loai: "THU-LAI-VO-CO", luat: "I4", o: null, so: null, ke: "màn đòi Thử lại dù chưa lệnh nào mất mạng hay gặp máy chủ bận" }] : [])];
}

/** Kết quả của một chuỗi, chỉ từ những gì thấy ở chính lượt chạy đó (`kq` của choi()). `mong`: danh sách đã khai cho đúng chuỗi này, có ở ca và seed
 * cố định; chuỗi ngẫu nhiên không có danh sách nào, nên vi phạm nào của nó cũng là chưa nhận diện, dù giống một lỗi đã biết tới đâu: đoán
 * "chắc là lỗi cũ" thì lỗi mới giống lỗi cũ sẽ lọt.
 *   chua-nhan-dien   có vi phạm ngoài `mong`. Xét trước: chuỗi chạy dở mà đã thấy vi phạm thì vi phạm đó vẫn là thật
 *   khong-ket-luan   không thấy gì thêm, nhưng bộ kiểm hỏng, trang chết giữa chừng, hay có bước bấm hụt: phần đó chưa được kiểm
 *   het-loi-cu       chạy đủ mà thiếu lỗi đã khai: web vừa hết lỗi, chờ người ghi nhận
 *   khop-baseline    chạy đủ, ra đúng từng lỗi đã khai
 *   dat              chạy đủ, không vi phạm nào
 * Chỉ hai loại cuối không làm đỏ. */
function ketQua({ loi, hut, hong, vetBuoc }, mong = []) {
  const { moi, het } = soVoiMong(loi, mong);
  if (moi.length) return "chua-nhan-dien";
  if (hong || hut || !Array.isArray(vetBuoc)) return "khong-ket-luan";
  if (het.length) return "het-loi-cu";
  return mong.length ? "khop-baseline" : "dat";
}

module.exports = { docCa, mongCuaSeed, soVoiMong, luatSach, ketQua, cungLoi, THU_MUC };
