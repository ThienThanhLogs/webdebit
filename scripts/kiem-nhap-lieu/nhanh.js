// Bộ nhanh: phần của bộ kiểm nhập liệu chạy ở mỗi PR (preview/test-nhap-lieu-browser.js), và cũng là phần dot-bien.js đem thử với lỗi cài sẵn.
//
//   ca/*.json   mỗi lỗi đã biết phải hiện ra đúng như đã khai; thừa hay thiếu đều đỏ
//               (ca có `mong` rỗng là việc web đang làm đúng và phải giữ đúng: lỗi đã sửa, hay tình huống dựng tay)
//   HAT_XANH    các seed mà bản hôm nay chạy đúng hết: ra bất cứ lỗi nào cũng đỏ
//
// Đổi bộ sinh (chuoi.js) thì seed ra chuỗi khác: chọn lại bằng `node scripts/kiem-nhap-lieu/chay.js --chon-xanh 24`, rồi chạy dot-bien.js để
// chắc bộ mới vẫn bắt được mọi lỗi cài.

"use strict";

const { sinh } = require("./chuoi.js");
const { choi } = require("./nguoi-go.js");
const { docCa, soVoiMong } = require("./ca.js");

const HAT_XANH = [1005, 1009, 1031, 1039, 1059, 1066, 1096, 1106, 1123, 1145, 1148];

/** Chạy cả bộ nhanh trên bản mã ở `goc`; dừng ở lỗi mới đầu tiên. Trả { hat, loi, lan, hong, het }: hat là seed hay tên file ca; loi rỗng là
 * không có lỗi mới; hong: bộ kiểm không chạy hết được chuỗi đó; het: các lỗi đã khai mà không còn ra. */
async function chayNhanh({ goc, chay = choi } = {}) {
  let lan = 0;
  const het = [], viec = [...docCa().map((ca) => [ca.file, ca.chuoi, ca.mong]), ...HAT_XANH.map((h) => [h, sinh(h), []])];
  for (const [hat, chuoi, mong] of viec) {
    lan += 1;
    const { loi, hut, hong } = await chay(chuoi, { goc }), so = soVoiMong(loi, mong);
    if (hong) return { hat, loi: [], lan, hong, het };
    // Bấm hụt thì số của lượt đó chưa hề được gõ: không ra lỗi nào cũng không được tính là đúng, càng không được tính là lỗi cũ đã hết.
    if (!hut) het.push(...so.het.map((x) => `${hat}: ${x}`));
    else so.loiMoi.push({ loai: "HUT", luat: null, o: null, so: null, ke: `bấm hụt ${hut} lần nên chưa kiểm đủ` });
    if (so.loiMoi.length) return { hat, loi: so.loiMoi, lan, hong: null, het };
  }
  return { hat: null, loi: [], lan, hong: null, het };
}

module.exports = { HAT_XANH, chayNhanh };
