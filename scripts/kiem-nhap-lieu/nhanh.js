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
const { docCa } = require("./ca.js");

const HAT_XANH = [50004, 50005, 50008, 50014, 50022, 50052, 50097, 50098];

/** Chạy mọi chuỗi phải đúng trên bản mã ở `goc`; dừng ở lỗi đầu tiên. Trả { hat, loi, lan }: hat là seed hay tên file ca, loi rỗng là đúng hết. */
async function chayXanh({ goc } = {}) {
  let lan = 0;
  const viec = [...docCa().filter((ca) => !ca.mong.length).map((ca) => [ca.file, ca.chuoi]), ...HAT_XANH.map((h) => [h, sinh(h)])];
  for (const [hat, chuoi] of viec) {
    lan += 1;
    const { loi, hut } = await choi(chuoi, { goc });
    // Bấm hụt thì số của lượt đó chưa hề được gõ: không ra lỗi nào cũng không được tính là đúng.
    if (hut) loi.push({ loai: "HUT", luat: null, o: null, ke: `bấm hụt ${hut} lần nên chưa kiểm đủ` });
    if (loi.length) return { hat, loi, lan };
  }
  return { hat: null, loi: [], lan };
}

module.exports = { HAT_XANH, chayXanh };
