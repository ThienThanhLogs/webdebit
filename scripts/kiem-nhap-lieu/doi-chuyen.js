// Chuyến thêm, xóa, đổi chỗ lúc đang gõ (NHAP-LIEU-01 (11), specs/so-khach-loi-nhap.md mục 6): hai trường hợp phải phân biệt.
//   CHƯA gõ ở ô máy đưa tới: dừng, 0 lệnh ghi, số nằm ở khay; người chọn ô rồi Enter thì đúng một lệnh, không gõ lại.
//   ĐÃ gõ chữ số đầu: số bám đúng ô đó, đủ chữ số, đúng một lệnh.
// Chạy với mô hình lẫn lõi thật: `tao` trả { s, on, pump }, `cot` là tên cột giá.

"use strict";

const THU_TU = ["11", "12", "13", "14", "15"];
const DOI = {
  them: ["11", "12", "99", "13", "14", "15"],
  xoa: ["11", "12", "14", "15"],
  doi: ["11", "12", "14", "13", "15"],
};
const khoa = (o) => (o ? `${o.row}|${o.col}` : null);

/** Dựng một phiên đang chép giấy: chọn chuyến 12, gõ giá, Enter. `ghi` là mọi lệnh lõi đã đưa ra, máy chủ giả trả lời ngay. */
function phien(tao, cot, sai = "", hoi = () => null) {
  const cells = new Map(THU_TU.map((r) => [`${r}|${cot}`, null]));
  const loi = tao({ order: [...THU_TU], cells, version: 1, hoi }, sai), { s, on } = loi, ghi = [];
  let ban = 1, thuTu = [...THU_TU];
  const p = {
    s, on, ghi,
    go(so) { for (const chu of so) on.digit(chu); },
    // Gửi hết việc đang chờ, máy chủ nhận cả. `traLoi` false: lệnh đi mà chưa có trả lời.
    gui(traLoi = true) {
      for (let m = loi.pump(); m; m = traLoi ? loi.pump() : null) {
        ghi.push({ o: khoa(m.addr), so: m.value, thay: m.saw });
        if (!traLoi) return m.id;
        cells.set(khoa(m.addr), m.value);
        on.reply(m.id, { ok: true, version: ++ban });
      }
      return null;
    },
    nguoiKhac(row, so) { cells.set(`${row}|${cot}`, so); this.so(); },
    get cho() { return s.outbox.filter((c) => c.state === "ask").map((c) => `${khoa(c.addr)}=${c.value}`); },
    so(moi = thuTu) { thuTu = [...moi]; on.snapshot(++ban, new Map(cells), [...thuTu]); }, // người khác đổi sổ, hoặc chỉ vẽ lại
    get tro() { return khoa(s.active); },
    get khay() { return s.notices.filter((x) => x.kind === "chua-vao-o").map((x) => x.value); },
    get dangGo() { return s.draft ? { o: khoa(s.draft.addr), so: s.draft.text } : null; },
  };
  on.click({ row: "12", col: cot });
  p.go("1800000");
  on.enter();
  p.gui();
  return p;
}

module.exports = { THU_TU, DOI, phien };
