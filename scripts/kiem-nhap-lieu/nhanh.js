// Bộ nhanh: phần của bộ kiểm nhập liệu chạy ở mỗi PR (preview/test-nhap-lieu-browser.js), và cũng là phần dot-bien.js đem thử với lỗi cài sẵn.
//
//   ca/*.json   mỗi lỗi đã biết phải hiện ra đúng như đã khai; thừa hay thiếu đều đỏ
//               (ca có `mong` rỗng là việc web đang làm đúng và phải giữ đúng: lỗi đã sửa, hay tình huống dựng tay)
//   HAT_XANH    các seed mà bản hôm nay chạy đúng hết: ra bất cứ lỗi nào cũng đỏ
//   seed-co-dinh.json   các seed gặp lỗi đã có thẻ, khai đúng từng lỗi { the, loai, o, so }: thừa hay thiếu đều đỏ. `the` là thẻ
//               người đọc nên xem trước, không bài thử nào dùng tới nó. PR nào cũng chạy đúng các seed này; seed mới chỉ có ở lượt đêm.
//
// Đổi bộ sinh (chuoi.js) thì seed ra chuỗi khác: chọn lại bằng `node scripts/kiem-nhap-lieu/chay.js --chon-xanh 24`, rồi chạy dot-bien.js để
// chắc bộ mới vẫn bắt được mọi lỗi cài. Seed cố định: chọn trong các chuỗi `chay.js` đã lưu, chạy trọn và gặp lỗi có thẻ, rồi khai đủ từng lỗi.
// Chọn xong chạy `chay.js --co-dinh --lap 5` ở sáu tiến trình cùng lúc, bỏ seed nào nhật ký có lượt khác lượt đầu: chạy một mình thì không lộ ra.
// Rồi chạy `--co-dinh` một lượt trên Linux: phông rộng hơn nên câu báo có thể che nút, seed nào bấm hụt ở đó thì cũng bỏ.

"use strict";

const { sinh, sinhCoDinh, NGOAI_SACH, VIEC_BAM } = require("./chuoi.js");
const { choi } = require("./nguoi-go.js");
const { docCa, soVoiMong } = require("./ca.js");

const SEED_CO_DINH = require("./seed-co-dinh.json");
const HAT_XANH = [1005, 1009, 1031, 1039, 1059, 1066, 1096, 1106, 1123, 1145, 1148, 4000, 4003, 4004, 4012, 4048, 4067, 4074, 4091];

// Các seed của lượt sạch mà dot-bien.js đem thử với lỗi cài chỉ luatSach mới thấy.
const HAT_SACH = Array.from({ length: 12 }, (_, i) => 1500000 + i);

/** Chạy cả bộ nhanh trên bản mã ở `goc`; dừng ở lỗi mới đầu tiên. Trả { hat, loi, lan, hong, het }: hat là seed hay tên file ca; loi rỗng là
 * không có lỗi mới; hong: bộ kiểm không chạy hết được chuỗi đó; het: các lỗi đã khai mà không còn ra. `sach`: chạy HAT_SACH theo luật của lượt sạch thay cho bộ nhanh. */
async function chayNhanh({ goc, sach = false, chay = choi } = {}) {
  let lan = 0;
  const het = [], viec = sach ? HAT_SACH.map((h) => [h, sinh(h, { tat: Object.keys(NGOAI_SACH) }), []]) : [...docCa().map((ca) => [ca.file, ca.chuoi, ca.mong]), ...HAT_XANH.map((h) => [h, sinhCoDinh(h), []]), ...SEED_CO_DINH.map((x) => [x.hat, sinhCoDinh(x.hat), x.mong])];
  for (const [hat, chuoi, mong] of viec) {
    lan += 1;
    const { loi, hut, hong, vetBuoc } = await chay(chuoi, { goc, sach }), so = soVoiMong(loi, mong);
    if (hong) return { hat, loi: [], lan, hong, het };
    // Bấm hụt thì số của lượt đó chưa hề được gõ: không ra lỗi nào cũng không được tính là đúng, càng không được tính là lỗi cũ đã hết.
    if (!hut) het.push(...so.het.map((x) => `${hat}: ${x}`));
    else so.loiMoi.push({ loai: "HUT", luat: null, o: null, so: null, ke: `bấm hụt ${hut} lần nên chưa kiểm đủ: ${[...new Set((vetBuoc ?? []).filter((b) => b.hut).map((b) => VIEC_BAM[b.lam] ?? b.lam))].join(", ")}` });
    if (so.loiMoi.length) return { hat, loi: so.loiMoi, lan, hong: null, het };
  }
  return { hat: null, loi: [], lan, hong: null, het };
}

module.exports = { HAT_XANH, HAT_SACH, SEED_CO_DINH, chayNhanh };
