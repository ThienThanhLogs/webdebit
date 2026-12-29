// Tờ giấy: chuẩn đúng/sai của bộ kiểm nhập liệu Sổ khách (specs/kiem-nhap-lieu.md, bất biến I1–I6).
//
// File này KHÔNG được nạp mã nào của web, kể cả hàm đọc số (test-nhap-lieu-kiem.js chặn): nó chỉ biết ba điều quan sát được từ ngoài.
//   1. người gõ định đưa số nào vào ô nào (theo giấy, không theo con trỏ), và lúc nhìn màn họ thấy gì;
//   2. sổ của máy chủ đổi thế nào ở mỗi lệnh ghi;
//   3. cuối cùng màn hiện gì, nói gì.
// Mỗi số gõ trong một chuỗi là duy nhất, nên thấy một số ở đâu là biết chắc ai đã gõ nó, cho ô nào.
//
// Ô viết là "<chuyến>:<cột>", cột là gia, phi hoặc ngay. Giá trị một ô là danh sách chữ (ô phụ phí có thể có nhiều khoản).

"use strict";

const LUAT = {
  "SAI-O": "I1", // số vào ô khác ô người gõ định
  "SO-LA": "I1", // sổ nhận một số không ai gõ (hai số nối vào nhau, số cũ được gửi lại…)
  "MAT-IM": "I2", // số đã gõ không ở trong sổ mà màn không nói gì
  "NEU-THIEU": "I2", // màn có nói chưa lưu nhưng không nêu số hay ô ("và N ô khác", "Lệnh vừa bấm chưa ghi"): người gõ không biết phải gõ lại số nào
  "XOA-LA": "I2", // số đang có trong sổ bị bỏ mà không ai bảo xóa hay thay
  "SO-CU-DE-MOI": "I3", // số gõ trước nằm lại, số gõ sau ở cùng ô mất
  "MAN-LUI": "I3", // số đã vào sổ rồi mà màn quay lại hiện số cũ, lúc trang không còn việc gì đang chờ
  "BAO-SAI": "I4", // màn nói chưa lưu mà sổ đã có
  "MAN-KHAC-SO": "I4", // màn yên rồi mà ô vẫn hiện khác sổ, không đánh dấu là đang chờ
  "BAO-ROI-MAT": "I4", // câu "chưa lưu" có hiện nhưng tự mất trong khi số vẫn chưa vào sổ
  "DE-NGUOI-KHAC": "I5", // đè số người khác vừa lưu mà người gõ chưa thấy
  "GHI-HAI-LAN": "I6", // một lần gõ thành hai lần ghi
};

// Các số và ngày trong một câu: "Đơn giá (41.010.000 đ)" → ["41010000"], "ngày 22/08/2026" → ["2026-08-22"]. Chữ số liền nhau cũng nhận.
const soTrong = (chu) => [...(String(chu).match(/\d{1,3}(?:\.\d{3})+|\d{5,}/g) ?? []).map((so) => so.replaceAll(".", "")),
  ...[...String(chu).matchAll(/\b(\d\d)\/(\d\d)\/(\d{4})\b/g)].map(([, d, m, y]) => `${y}-${m}-${d}`)];

const bot = (tu, di) => {
  const con = [...tu];
  for (const x of di) if (con.includes(x)) con.splice(con.indexOf(x), 1);
  return con;
};

function toGiay() {
  const go = []; // { so, o, thay, luc }: số người dùng định đưa vào ô `o`, lúc nhìn màn ô đó đang là `thay`
  const xoa = []; // { o, luc }: người dùng bảo xóa ô
  const nguoiKhac = []; // { so, o, luc }
  const vao = []; // { so, o, luc }: số vào sổ do lệnh của trang
  const loi = [];
  let luc = 0;
  const them = (loai, o, ke) => {
    if (!loi.some((x) => x.loai === loai && x.o === o && x.ke === ke)) loi.push({ loai, luat: LUAT[loai], o, ke });
  };

  return {
    loi,
    daGo: (so) => go.some((x) => x.so === so),
    // `cum`: số nằm trong một lượt dán. Lượt dán dừng giữa chừng thì màn nói "Ghi được 1/3 giá rồi dừng", đủ để biết từ số nào trở đi chưa vào.
    // `nut`: việc chốt bằng một nút (Chuyển, Hoàn tác). Câu "Lệnh vừa bấm chưa ghi" nói về việc này, không nói về số gõ tay.
    dinhGo(o, so, thay, { cum = false, nut = false } = {}) { go.push({ so, o, thay: thay ?? [], cum, nut, luc: ++luc }); },
    // Người gõ tự bỏ số đang gõ dở (Esc khi chưa rời ô): không vào sổ là đúng ý họ.
    tuBo(o, so) { const x = go.findLast((g) => g.o === o && g.so === so); if (x) x.bo = true; },
    dinhXoa(o) { xoa.push({ o, luc: ++luc }); },
    nguoiKhacGhi(o, so) { nguoiKhac.push({ so, o, luc: ++luc }); },

    // Một lệnh của trang vừa làm ô `o` trong sổ đổi từ `truoc` sang `sau`.
    trangGhi(o, truoc, sau) {
      luc += 1;
      const moi = bot(sau, truoc), mat = bot(truoc, sau);
      let nguon = null;
      for (const so of moi) {
        nguon = go.findLast((x) => x.so === so && x.o === o) ?? null;
        const khac = go.find((x) => x.so === so);
        if (!nguon && khac) them("SAI-O", o, `${so} gõ cho ${khac.o} mà vào ${o}`);
        else if (!nguon) them("SO-LA", o, `${o} nhận ${so}, số không ai gõ`);
        else if (vao.some((x) => x.so === so && x.o === o)) them("GHI-HAI-LAN", o, `${so} ghi vào ${o} hơn một lần`);
        vao.push({ so, o, luc });
      }
      const daBaoXoa = xoa.some((x) => x.o === o);
      if (mat.length && !moi.length && !daBaoXoa) them("XOA-LA", o, `${o} mất ${mat.join(", ")}, không ai bảo xóa`);
      if (!nguon) return;
      for (const so of mat) {
        const ho = nguoiKhac.findLast((x) => x.so === so && x.o === o);
        if (ho && !nguon.thay.includes(so)) them("DE-NGUOI-KHAC", o, `${nguon.so} đè ${so} của người khác; lúc gõ màn còn hiện ${nguon.thay.join(", ") || "trống"}`);
      }
    },

    // Giữa chừng, lúc trang không còn việc gì đang chờ: số của người gõ đã vào sổ thì màn phải hiện nó. Người gõ đã gõ số mới hơn hay bảo xóa
    // ô đó thì thôi: màn hiện việc mới hơn là đúng. Không so với số người khác vừa ghi (trang chưa đọc lại thì chưa biết). Chỉ nhìn ở cuối thì lần đọc lại sau cùng che mất lỗi này.
    nhinGiua({ so, man }) {
      for (const [o, thay] of man) {
        const x = vao.findLast((v) => v.o === o), sau = [...go, ...xoa].filter((v) => v.o === o).sort((a, b) => a.luc - b.luc).at(-1);
        if (x && sau?.so === x.so && !thay.cho && so(o).includes(x.so) && !thay.hien.includes(x.so)) them("MAN-LUI", o, `${o}: sổ đã có ${x.so} mà màn hiện lại ${thay.hien.join(", ") || "trống"}`);
      }
    },

    // Mọi việc đã yên. `so(o)`: sổ đang giữ gì. `man(o)`: { hien: [...], cho: bool } hoặc null khi ô không ở trên màn.
    // `cau`: các câu đang hiện; `cauChuaLuu`: phần đang nói "chưa lưu"; `daNoi`: mọi câu từng hiện; `dangMo`: chữ trong ô còn mở hay đang chờ.
    xet({ so, man, cau, cauChuaLuu, daNoi, dangMo, congDon = () => false }) {
      const noi = new Set(soTrong(cau)), tung = new Set(soTrong(daNoi)), mo = soTrong(dangMo);
      const dungCum = (chu) => /Ghi được \d+\/\d+ .*dừng|Các số vừa dán chưa ghi/.test(chu);
      // Câu nói gộp "và 2 ô khác" chỉ đủ cho hai số, "Lệnh vừa bấm chưa ghi" chỉ nói về nút bấm sau cùng. Số rơi nhiều hơn thế vẫn là mất im.
      let gop = Math.max(0, ...[...cauChuaLuu.matchAll(/và (\d+) (?:ô|giá|số) khác/g)].map((m) => Number(m[1])));
      const nutCuoi = go.findLast((x) => x.nut);
      // Hoàn tác bị từ chối thì câu đứng một mình "Sổ vừa thay đổi. Kiểm tra…"; sau dấu hai chấm thì nó là lý do của ô đã nêu tên.
      const cauNut = (chu) => /Lệnh vừa bấm chưa ghi|(?<!: )Sổ vừa thay đổi\. Kiểm tra/.test(chu);
      const noiGop = (x) => (x === nutCuoi && cauNut(cau)) || gop-- > 0;
      const coBao = [];
      for (const o of new Set(go.map((x) => x.o))) {
        const cua = go.filter((x) => x.o === o && !x.bo), giu = so(o), xoaSau = xoa.findLast((x) => x.o === o)?.luc ?? 0;
        // Ô cộng dồn (cột Khác): mỗi số là một khoản riêng, số nào cũng phải có mặt. Ô thường: chỉ số gõ sau cùng.
        for (const x of congDon(o) ? cua : cua.slice(-1)) {
          if (giu.includes(x.so) || xoaSau > x.luc) continue;
          // Đã vào sổ rồi người khác mới sửa tiếp: số của người gõ đã có kết quả đúng.
          const daVao = vao.findLast((v) => v.so === x.so && v.o === o);
          if (daVao && nguoiKhac.some((h) => h.o === o && h.luc > daVao.luc && giu.includes(h.so))) continue;
          if (noi.has(x.so) || x.cum && dungCum(cau) || mo.some((chu) => chu.includes(x.so))) { coBao.push({ o, so: x.so }); continue; }
          if (noiGop(x)) { them("NEU-THIEU", o, `${x.so} (${o}) không vào sổ, màn chỉ nói chung là có ô chưa lưu`); continue; }
          const cu = cua.find((c) => c.luc < x.luc && giu.includes(c.so));
          if (cu) them("SO-CU-DE-MOI", o, `${o}: gõ ${cu.so} rồi ${x.so}, sổ giữ ${cu.so}`);
          else if (tung.has(x.so) || x.cum && dungCum(daNoi) || x === nutCuoi && cauNut(daNoi)) them("BAO-ROI-MAT", o, `${x.so} (${o}) không vào sổ; câu báo đã hiện rồi tự mất`);
          else them("MAT-IM", o, `${x.so} (${o}) không vào sổ, màn không nói; sổ giữ ${giu.join(", ") || "trống"}`);
        }
      }
      const chuaLuu = new Set(soTrong(cauChuaLuu));
      for (const x of go) if (chuaLuu.has(x.so) && so(x.o).includes(x.so)) them("BAO-SAI", x.o, `màn nói chưa lưu ${x.so} mà sổ đã có ở ${x.o}`);
      for (const [o, thay] of man) {
        if (thay.cho) continue;
        const a = [...thay.hien].sort().join("+"), b = [...so(o)].sort().join("+");
        if (a !== b) them("MAN-KHAC-SO", o, `${o}: màn hiện ${a || "trống"}, sổ là ${b || "trống"}`);
      }
      return { loi, coBao };
    },
  };
}

module.exports = { toGiay, soTrong, LUAT };
