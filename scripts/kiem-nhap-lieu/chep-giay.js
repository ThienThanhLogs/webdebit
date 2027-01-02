// Một người chép một cột số từ giấy, không nhìn màn lúc gõ, chốc chốc quay lại trả lời một giá chờ; đồng nghiệp thêm, xóa, đổi chỗ chuyến bất kỳ lúc nào.
// thu-mo-hinh.js bốc thao tác đều tay nên ít khi dựng được cảnh "chỉ có một chỗ để về", và chỗ nào không chắc thì cho trang dừng: trang về nhầm một ô
// vừa bấm xem vẫn lọt. Ở đây cảnh đó là chính, và chỗ về lấy thẳng từ bảng "Trả lời xong, con trỏ tới" của specs/v7-gia-la-cho-o.md, mốc giấy lấy từ
// mục 6 của specs/so-khach-loi-nhap.md: bảng nói đúng một ô thì con trỏ phải ở đúng ô đó, dừng cũng là sai. Không hỏi lõi điều gì.
// Mỗi số trên giấy là của đúng một chuyến. Lệnh gửi đi cho chuyến khác là tiền vào nhầm chuyến.

"use strict";

const { ngauNhien } = require("./chuoi.js");
const { ViPham } = require("./thu-mo-hinh.js");

const LIEN = 3;   // gõ liền từ ba số ở một chỗ: giấy đã sang đó

/** Một lượt ngồi chép. `tao` như ở chayChuoi; `ten`: tên cột của lõi. Ném ViPham ở chỗ sai đầu tiên, trả về số lần con trỏ phải về đúng một ô. */
function chepGiay(hat, tao, ten) {
  const r = ngauNhien(hat), may = (p) => r() < p, nguyen = (n) => Math.floor(r() * n), chon = (ds) => ds[nguyen(ds.length)];
  const vet = [], hong = (luat, ke) => { throw new ViPham(luat, `${ke}\n  ${vet.slice(-14).join("\n  ")}`); };
  const col = may(0.8) ? ten.gia : ten.phi, tiLeLa = may(0.3) ? 0.7 : 0.3;
  const N = 5 + nguyen(6), dau = Array.from({ length: N + nguyen(3) }, (_, i) => `c${i + 1}`);
  const S = { version: 1, order: [...dau], cells: new Map(), thang: new Map(dau.map((x) => [x, "T1"])) };
  for (const row of dau.slice(N)) S.cells.set(`${row}|${col}`, String(9001 + 10 * dau.indexOf(row)));
  const loi = tao({ order: [...S.order], cells: new Map(S.cells), version: 1, thang: new Map(S.thang), hoi: (m) => (Number(m.value) % 5 === 0 ? "PRICE_ODD" : null) });
  const { s, on } = loi, mang = [], ghi = new Set(), so = new Map();   // so: số → { row, hoi, bo }
  let n = 0, them = 0, veDung = 0;

  // ---- Người: tờ giấy, dòng đang chép, và con trỏ phải ở đâu ----
  const ng = { giay: [...dau], p: 0, man: [...dau], tuChon: true, go: false, dung: false, mem: false, deu: false, ghe: false, lien: 0, motCho: true, khay: false, do: null };   // khay: đã có số nằm ở khay; do: dòng có số gõ dở, chưa Enter
  const coSo = new Set(dau.slice(N)), cho = new Map(), traLai = new Set();   // coSo: dòng đã có số; cho: dòng → số đang chờ hỏi; traLai: số bị máy chủ trả lại, ô đang trống
  const dong = () => ng.giay[ng.p], tren = (ds, row) => ds[ds.indexOf(row) - 1], duoi = (ds, row) => ds[ds.indexOf(row) + 1];
  const het = () => !dong() || coSo.has(dong());   // dòng kế đã có số: người chép ngước lên, không gõ tiếp
  const daXem = [];
  // Bảng nói đúng một ô. Đã ghé hai nơi mà bảng lại vừa đổi thì trang được dừng (vẫn không được tới ô khác).
  const chac = () => !ng.tuChon && (ng.motCho || ng.lien >= LIEN) && (ng.man.join() === dau.join() || (ng.motCho && !daXem.length));
  // Dòng máy đưa tới mà chưa gõ: hàng ngay trên nó phải vẫn là dòng vừa chép xong. Dòng tự bấm chọn hay đã gõ chữ số đầu thì chỉ dừng khi chuyến không còn.
  // Hàng trên chỉ bị xóa bớt thì dòng kế trên giấy vẫn là nó: về đó hay dừng đều không sai chuyến (`deu`).
  // Số còn gõ dở thì hàng kế chỉ xét lúc rời ô (roiDo): chuyến chen vào rồi lại đi trước lúc đó thì không đổi gì.
  function xet() {
    if (ng.dung || ng.ghe || ng.do || !dong()) return;
    if (!ng.man.includes(dong())) { ng.dung = true; return; }
    if (ng.tuChon || ng.go || tren(ng.man, dong()) === tren(ng.giay, dong())) return;
    if (tren(ng.man, dong()) === ng.giay.slice(0, ng.p).findLast((row) => ng.man.includes(row)) && !ng.man.includes(tren(ng.giay, dong()))) ng.deu = true; else ng.dung = true;
  }
  function roiDo() { const row = ng.do; ng.do = null; if (row && duoi(ng.man, row) !== dong()) ng.dung = true; }
  const noi = () => (s.active ? `${s.active.row}|${s.active.col}` : "không ở ô nào");
  function kiem(luc) {
    if (ng.ghe) return;
    const o = s.active, dungRoi = !o || o.row === "DUNG";
    // Dừng vì giá ngay dưới cũng đang chờ (`mem`): giấy vẫn chắc, lần trả lời sau về lại chỗ gõ dở là đúng.
    if (ng.dung && ng.mem && !dungRoi && o.row === dong()) { ng.dung = ng.mem = false; xet(); }
    if (ng.dung) { if (!dungRoi) hong("I1", `${luc}: con trỏ ở ${noi()}, không chắc ô nào thì phải dừng`); return; }
    if (dong() ? !dungRoi && o.row === dong() && o.col === col : dungRoi) { ng.deu = false; return; }
    if (dungRoi && !ng.go && (ng.deu || !chac())) { ng.dung = true; return; }
    hong("I1", `${luc}: con trỏ ở ${noi()}, số kế tiếp trên giấy là của ${dong() ?? "không chuyến nào"}|${col}`);
  }

  // ---- Mạng và đồng nghiệp ----
  function ve() { ng.man = [...S.order]; for (const row of [...cho.keys()]) if (!S.order.includes(row)) cho.delete(row); xet(); on.snapshot(S.version, new Map(S.cells), [...S.order], new Map(S.thang)); }
  function doiSo(i = nguyen(S.order.length)) {
    const x = r();
    S.version += 1;
    if (x < 0.55 || S.order.length < 5) { const id = `n${them += 1}`; S.order.splice(i, 0, id); S.thang.set(id, "T1"); vet.push(`đồng nghiệp thêm ${id} trên ${S.order[i + 1] ?? "cuối bảng"}`); }
    else if (x < 0.8) { const [id] = S.order.splice(i, 1); S.thang.delete(id); vet.push(`đồng nghiệp xóa ${id}`); }
    else if (i + 1 < S.order.length) { S.order.splice(i, 2, S.order[i + 1], S.order[i]); vet.push(`đồng nghiệp đổi chỗ ${S.order[i + 1]} và ${S.order[i]}`); }
    if (may(0.9)) ve();
  }
  function gui() {
    const m = loi.pump();
    if (!m) return;
    const g = so.get(m.value);
    if (!g) hong("I1", `gửi ${m.value}, số không ai gõ`);
    if (g.row !== m.addr.row || m.addr.col !== col) hong("I1", `${m.value} trên giấy là của ${g.row} mà gửi cho ${m.addr.row}|${m.addr.col}`);
    if (g.hoi) hong("HOI", `${m.value} là số lạ, chưa ai đồng ý mà đã gửi`);
    mang.push(m);
  }
  function mangDi() {
    const m = mang.shift();
    if (!m) return;
    const k = `${m.addr.row}|${m.addr.col}`;
    if (!S.thang.has(m.addr.row)) { traLai.add(m.addr.row); on.reply(m.id, { ok: false, code: "ROW_GONE" }); }
    else if ((S.cells.get(k) ?? null) !== m.saw) hong("I5", `gửi ${m.value} với số đã thấy ${m.saw ?? "trống"} mà ${k} đang là ${S.cells.get(k) ?? "trống"}; ở đây không ai khác sửa giá`);
    else { S.version += 1; S.cells.set(k, m.value); ghi.add(m.value); on.reply(m.id, { ok: true, version: S.version }); }
  }
  function nen(luc) {
    gui();
    if (may(0.6)) mangDi();
    if (may(0.06)) ve();
    if (may(0.012)) doiSo();
    kiem(luc);
  }

  // ---- Phím và chuột ----
  const soMoi = (row, hoi) => { const v = String(1001 + 10 * (n += 1) + (hoi ? 4 : 0)); so.set(v, { row, hoi, bo: false }); return v; };
  const bam = (row) => { vet.push(`bấm ${row}`); on.click(row ? { row, col } : null); };
  function goChu(v) { for (const chu of v) { on.digit(chu); nen(`đang gõ ${v}`); } vet.push(`gõ ${v}`); }
  // Gõ số của dòng đang chép; `enter` hay để đó.
  function chep(enter = true) {
    const row = dong(), v = soMoi(row, may(tiLeLa));
    ng.go = true;
    goChu(v);
    const vao = !ng.dung;   // chuyến bị xóa giữa lúc gõ: số nằm ở khay, không chờ ở ô nào
    if (vao) { coSo.add(row); ng.lien += 1; if (so.get(v).hoi) cho.set(row, v); else cho.delete(row); }
    else ng.khay = true;
    ng.go = false;
    ng.p += 1;
    ng.tuChon = false;
    if (vao) ng.do = row;
    if (enter) { if (vao) roiDo(); vet.push("Enter"); on.enter(); nen("sau Enter"); }
  }
  // Nhìn màn rồi bấm chọn: từ đây giấy là thứ tự đang thấy trên màn.
  function tuChon(row) { Object.assign(ng, { giay: [...ng.man], tuChon: true, go: false, dung: false, mem: false, deu: false, ghe: false, lien: 0, motCho: false, do: null }); ng.p = ng.giay.indexOf(row); bam(row); }

  // Từ lúc rời chỗ gõ dở, người nhập đã làm gì. Mỗi việc là một dòng của bảng, chỗ về là dong() sau việc đó.
  const ROI = {
    khong() {},
    xem() { const ds = ng.man.filter((row) => coSo.has(row) && !cho.has(row) && !traLai.has(row)); ng.ghe = true; for (let i = 1 + nguyen(2); i > 0 && ds.length; i -= 1) { const row = chon(ds); bam(row); nen("xem"); daXem.push(row); } },
    ngoai() { ng.ghe = true; bam(null); nen("bấm ra ngoài bảng"); },
    dodang() { chep(false); },
    nhay() {
      const ds = ng.man.filter((row, i) => i > ng.man.indexOf(dong()) + 1 && ng.man.slice(i, i + LIEN + 1).length > LIEN && ng.man.slice(i, i + LIEN + 1).every((x) => !coSo.has(x)));
      if (ds.length) { tuChon(chon(ds)); for (let i = 0; i < LIEN && !ng.dung; i += 1) chep(); }
    },
    suatren() {
      const row = ng.giay[ng.p - 1];
      if (!row || !ng.man.includes(row) || cho.has(row) || !coSo.has(row) || duoi(ng.man, row) !== dong() || !chac()) return;
      const { lien, motCho } = ng;
      tuChon(row);
      for (const [v, g] of so) if (g.row === row) g.thay = v;   // số cũ do chính người chép bỏ
      Object.assign(ng, { lien, motCho });
      chep(may(0.5));
    },
  };
  function tra() {
    const ds = [...cho.keys()].filter((row) => ng.man.includes(row));
    if (!ds.length) return;
    const viec = ng.dung || ng.ghe || het() ? "khong" : chon(["khong", "khong", "xem", "xem", "ngoai", "dodang", "nhay", "suatren"]);
    vet.push(`— ${viec}`);
    daXem.length = 0;
    ROI[viec]();
    if (ng.khay) return;
    if (ng.dung) ng.ghe = false;
    // Số chưa rời ô mà chuyến không còn: số nằm ở khay, con trỏ không ở ô nào.
    const vaoKhay = () => { if (!ng.do || ng.man.includes(ng.do)) return false; Object.assign(ng, { do: null, khay: true, dung: true, ghe: false }); return true; };
    if (vaoKhay()) return;
    const con = [...cho.keys()].filter((row) => ng.man.includes(row));
    // Giá định trả lời vừa mất theo chuyến: không còn gì để rời ô, số đang gõ dở thì gõ nốt bằng Enter.
    if (!con.length) { if (ng.do) { roiDo(); vet.push("Enter"); on.enter(); nen("gõ nốt"); } else if (ng.ghe) tuVe(); return; }
    if (may(0.2)) doiSo();
    if (vaoKhay()) return;
    roiDo();
    ng.ghe = true;
    const dungSan = !s.active;   // trang đã dừng vì không chắc từ trước khi ghé (đã xét đúng sai ở lúc dừng): trả lời xong vẫn dừng là đúng (NHAP-LIEU-01 (11))
    let w = chon(con.filter((row) => ng.man.includes(row) && cho.has(row)).concat(null).slice(0, -1));
    if (!w) { tuVe(); return; }
    // Chuyến vừa bấm bị xóa dưới tay: bảng bảo tới ô dừng, và dừng tới khi người dùng tự bấm chọn ô, kể cả khi họ trả lời giá chờ khác trước.
    const matDuoiTay = () => { if (!ng.man.includes(w)) ng.dung = true; };
    bam(w);
    nen("tới giá chờ");
    matDuoiTay();
    const khac = con.filter((row) => row !== w && cho.has(row) && ng.man.includes(row));
    if (khac.length && may(0.2)) { w = chon(khac); bam(w); nen("sang giá chờ khác"); matDuoiTay(); }
    if (!cho.has(w) || !ng.man.includes(w) || s.active?.row !== w) { tuVe(); return; }
    const g = so.get(cho.get(w)), cach = chon(["dong", "dong", "go", "esc"]);
    const ke = duoi(ng.man, w), choKe = cho.has(ke), hetGiay = !dong(), day = hetGiay && ng.man.every((row) => coSo.has(row)) && ng.man.join() === ng.giay.join();
    if (cach === "dong") { vet.push("Vẫn ghi"); g.hoi = false; cho.delete(w); on.answer(true); }
    else if (cach === "go") { g.bo = true; cho.delete(w); const v = soMoi(w, false); for (const chu of v) on.digit(chu); vet.push(`gõ lại ${v}, Enter`); on.enter(); } else { vet.push("Esc"); on.esc(); }
    ng.ghe = false;
    const dungTruoc = ng.dung;
    xet();
    // Mấy giá chờ liền nhau: cột đã gõ hết thì xuống giá chờ ngay dưới; còn dở thì số kế tiếp là lời sửa cho giá ngay dưới hay là số của chỗ gõ dở,
    // nên về đúng chỗ dở hoặc dừng, không ô nào khác. Esc là để đó làm tiếp, không phải trả lời.
    if (choKe && cach !== "esc" && !dungTruoc) {
      const o = s.active, dungRoi = !o || o.row === "DUNG", xuong = o?.row === ke && o.col === col, veDo = !ng.dung && !dungRoi && o.row === dong() && o.col === col;
      if (dungSan && dungRoi) { /* vẫn dừng */ } else if (day && col === ten.gia && !ng.dung ? !xuong : !dungRoi && !veDo && !(hetGiay && xuong)) hong("I1", `trả lời ${w} xong, ${ke} ngay dưới cũng đang chờ, cột ${hetGiay ? "đã gõ hết" : "còn dở"}: con trỏ ở ${noi()}`);
      if (xuong) veDung += 1;
      if (xuong) ng.ghe = true; else if (dungRoi && !hetGiay) { ng.mem = !ng.dung; ng.dung = true; }
      return;
    }
    if (!ng.dung && !ng.deu && chac()) veDung += 1;
    kiem(`trả lời ${w} xong`);
    // Chuyến chen vào ngay trên ô vừa về, trước khi gõ chữ số đầu: không còn chắc.
    if (!ng.dung && dong() && may(0.3)) { doiSo(S.order.indexOf(dong())); kiem("bảng vừa đổi ở ô vừa về"); }
  }
  // Không còn biết trang để con trỏ ở đâu: nhìn màn, bấm vào dòng chưa chép đầu tiên.
  function tuVe() { const row = ng.man.find((x) => !coSo.has(x)); if (row) { tuChon(row); nen("tự chọn ô"); } else ng.ghe = true; }

  const bat = nguyen(2);
  ng.p = bat;
  bam(dau[bat]);
  for (let i = 0; i < 24 && !ng.khay; i += 1) {   // số đã ở khay thì lần bấm kế là đặt số đó vào ô, việc của thu-mo-hinh.js
    if (!ng.ghe && !het() && (ng.dung || may(0.65))) {
      chep();
      if (ng.dung) { if (!het() && may(0.5)) chep(); break; }   // gõ tiếp mà chưa ngước lên: các số đó chỉ được nêu ra
    } else if (cho.size) tra();
    else if (ng.ghe || het()) break;
    if (may(0.05)) doiSo();
    kiem("xong một việc");
  }

  // ---- Hết giờ: số nào cũng đã vào đúng chuyến, hay còn đọc được trên màn ----
  for (let i = 0; i < 200; i += 1) { gui(); mangDi(); ve(); }
  for (const [v, g] of so) {
    const con = g.bo || g.thay === v || ghi.has(v) || cho.get(g.row) === v || s.notices.some((x) => x.value === v) || s.loose.includes(v) || s.draft?.text.includes(v) || s.outbox.some((x) => x.value === v);
    if (!con) hong("I2", `${v} gõ cho ${g.row} biến mất, không câu nào nêu`);
  }
  return veDung;
}

module.exports = { chepGiay };
