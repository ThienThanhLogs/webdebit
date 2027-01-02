// Bản đặc tả chạy được của lõi nhập liệu mới (chặng 2, specs/kiem-nhap-lieu.md). KHÔNG phải mã sản phẩm, trang không nạp file này.
//
// Bốn luật: con trỏ chỉ đổi qua một cửa; số gắn với ô { row, col } từ chữ số đầu; không phím nào bị bỏ im lặng; mỗi số có một kết quả riêng.
// Hàm thuần: nhận sự kiện, trả lệnh cần gửi. test-nhap-lieu-kiem.js cho hàng nghìn chuỗi ngẫu nhiên chạy qua các hàm này; chặng 2 thay `taoLoi` bằng lõi
// thật là có ngay bộ kiểm đó.
//
// `sai` cài một lỗi có chủ đích để chứng minh bộ kiểm bắt được nó. Tên các lỗi ở LOI_CAI.

"use strict";

const khoa = (o) => `${o.row}|${o.col}`;
const LOI_CAI = ["mat-con-tro", "mui-ten-bi-nuot", "o-diec", "hop-nuot-so", "so-chui-duoi-hop", "nhap-theo-vi-tri", "ve-de-nhap", "nhan-ban-cu", "so-luc-gui", "khong-so", "bao-som", "bao-tat-som", "bo-ca-hang", "bo-theo", "khoa-moi", "tra-loi-cu-de",
  "di-theo-dong-moi", "di-theo-ma", "moc-luc-go", "dung-khi-ve-lai", "duoi-so-dang-go", "bam-la-ghi", "noi-so", "quen-so-khay", "khay-sai-cot", "cat-doi-so",
  "gia-la-gui-luon", "hoi-chan-hang", "saw-so-cho", "quay-ve-dong-duoi", "moc-moi-khi-tra-loi", "hoi-che-so-moi", "cau-bao-con-mai",
  "tu-ghi-de", "ghi-de-mu", "ban-moi-tat-bao", "quen-thang", "chuyen-mat-thi-bo", "khoa-dung-ca-so", "khoa-van-gui", "tu-chay-lai", "het-quyen-bo-so"];

// thang: mỗi chuyến đang ở tháng nào, của cả sổ. Chuyến không còn trong đó là đã bị xóa; khác tháng lúc gõ là đã bị chuyển.
function taoLoi({ order, cells, version, hoi = () => null, thang = null }, sai = "") {
  // moc: thứ tự chuyến lúc người dùng tự chọn ô. tuMay: con trỏ do máy đưa tới, chưa gõ gì ở đó. cho: đang dừng, các số gõ từ lúc dừng tới giờ.
  const s = { order: [...order], active: null, draft: null, outbox: [], so: { version, cells: new Map(cells) }, notices: [], loose: "", saved: new Set(), dialog: false,
    moc: [...order], tuMay: false, cho: null, ve: null, // ve: chỗ đứng trước khi ghé ô có số chờ hỏi
    thang: new Map(thang ?? order.map((r) => [r, "T1"])), chan: new Map() }; // chan: phạm vi đang dừng ("tat" hay một tháng), tới khi người dùng bấm gửi tiếp
  let n = 0;
  const choHoi = (o) => s.outbox.find((c) => c.state === "ask" && khoa(c.addr) === khoa(o));
  // Số chờ hỏi: đứng trong ô, chưa phải lệnh. Số mới ở cùng ô thế chỗ nó.
  function moi(lenh) {
    const cu = lenh.add ? null : choHoi(lenh.addr);
    if (cu) s.outbox.splice(s.outbox.indexOf(cu), 1);
    s.outbox.push({ id: `k${++n}`, state: hoi(lenh) && !lenh.dongY && sai !== "gia-la-gui-luon" ? "ask" : "wait", thang: s.thang.get(lenh.addr.row), ...lenh });
  }
  // Màn hiện số đang chờ gửi sau cùng của ô, không có thì số trong sổ.
  const shown = (o) => s.outbox.findLast((c) => khoa(c.addr) === khoa(o))?.value ?? s.so.cells.get(khoa(o)) ?? null;
  // Số người gõ dựa vào để ghi đè: máy chủ chưa từng thấy số chờ hỏi, nên lấy số ở dưới nó.
  const daThay = (o) => { const c = choHoi(o); return c && sai !== "saw-so-cho" ? c.saw : shown(o); };
  const nhanSo = (o) => o && o.row !== "DUNG" && o.col !== "khac";
  const sau = (ds, row) => ds[ds.indexOf(row) + 1] ?? "DUNG", truoc = (ds, row) => ds[ds.indexOf(row) - 1];
  // Hàng kế, null khi không còn chắc: hàng kế trên màn không phải hàng kế lúc người dùng chọn ô.
  function duoi(o) {
    const man = sau(s.order, o.row), can = sau(s.moc, o.row);
    if (sai === "di-theo-ma" && s.order.includes(can)) return { row: can, col: o.col };
    return man === can || sai === "di-theo-dong-moi" ? { row: man, col: o.col } : null;
  }
  const note = (kind, addr, value, them) => { const t = { kind, addr, value, ...them }; s.notices.push(t); return t; };
  const trongSo = (o) => s.so.cells.get(khoa(o)) ?? null;
  // Chưa lưu vì người khác đã đổi ô: giữ số của mình ở đúng ô đó. doc: màn đã có số hiện tại của đồng nghiệp để mà chọn.
  const xungDot = (c, doc) => note("xung-dot", c.addr, c.value, { id: c.id, thang: c.thang, dongY: c.dongY, doc });
  const lac = (x) => s.thang.get(x.addr.row) !== x.thang;
  const boRa = (c) => s.outbox.splice(s.outbox.indexOf(c), 1);
  // Chuyến đã xóa hay đã sang tháng khác: số về khay kèm chỗ cũ (tu), chờ người dùng chọn ô. Không tự bay vào ô nào, kể cả ở lần bấm kế.
  const veKhay = (x) => note("chua-vao-o", null, x.value, { tu: x.addr, cot: x.addr.col });
  function xetHang() {
    for (const c of s.outbox.filter((x) => (x.state === "wait" || x.state === "ask") && lac(x))) { boRa(c); if (sai !== "chuyen-mat-thi-bo") veKhay(c); }
    for (const x of s.notices.filter((y) => y.kind === "xung-dot" && lac(y))) { s.notices.splice(s.notices.indexOf(x), 1); veKhay(x); }
  }
  // "Ghi số của tôi": lệnh mới, số đã thấy là số của đồng nghiệp đang hiện cạnh đó, nên máy chủ vẫn so lại.
  function cuaToi(x) {
    s.notices.splice(s.notices.indexOf(x), 1);
    // Đồng ý lúc trước là cho số cũ của ô; cột phí thì hỏi lại với số đang có (PHI-ROI-O-01).
    moi({ addr: x.addr, saw: shown(x.addr), value: x.value, thang: x.thang, dongY: x.dongY && x.addr.col !== "phi", mu: sai === "ghi-de-mu" });
  }
  // cot: số gõ ở cột nào (giá hay phí). Bấm chọn ô cột khác thì số ở lại khay: giá không rơi vào ô phí (mục 6 điểm 6 của giao thức).
  const vaoKhay = (value, cot = s.active?.col ?? s.cot) => { const t = note("chua-vao-o", null, value, { cot }); s.cho?.push(t); return t; };
  const cat = () => { if (s.loose) { vaoKhay(s.loose); s.loose = ""; } };
  const dung = () => { if (s.active) s.cot = s.active.col; s.active = null; s.ve = null; s.cho ??= []; };
  const chonO = (o) => { s.active = o; s.tuMay = false; s.moc = [...s.order]; };
  // Số từ khay đặt vào ô: chưa phải lệnh ghi, còn đi theo tay bấm cho tới khi Enter.
  function dat(t) {
    s.notices.splice(s.notices.indexOf(t), 1);
    s.draft = { addr: s.active, saw: daThay(s.active), thang: s.thang.get(s.active.row), text: t.value, khay: true, cot: t.cot };
  }
  function traKhay() { const t = note("chua-vao-o", null, s.draft.text, { cot: s.draft.cot }); s.draft = null; return t; }
  function chot() {
    const d = s.draft;
    s.draft = null;
    if (d?.text) moi({ addr: d.addr, saw: d.saw, value: d.text, thang: d.thang });
  }

  // Bản sổ hay câu trả lời vừa về: ô con trỏ đang đứng còn chắc không.
  function xetCho() {
    const o = s.active;
    if (!o || o.row === "DUNG") return;
    if (!s.order.includes(o.row)) { // chuyến đang đứng đã bị xóa
      const d = s.draft;
      s.draft = null;
      dung();
      if (d?.khay) vaoKhay(d.text, d.cot ?? null); else if (d && sai !== "cat-doi-so") s.loose = d.text; else if (d) vaoKhay(d.text); // đang gõ dở thì gõ tiếp ở khay
    } else if (sai !== "di-theo-ma" && sai !== "di-theo-dong-moi") {
      const lech = truoc(s.moc, o.row) !== truoc(s.order, o.row);
      if (s.tuMay && (lech || sai === "dung-khi-ve-lai")) dung();
      else if (lech && s.draft && sai === "duoi-so-dang-go") { const d = s.draft; s.draft = null; dung(); vaoKhay(d.text); }
    }
  }
  // Người khác vừa đổi đúng ô đang có số chờ: thôi chờ, nêu số đã gõ.
  function xetHoi() {
    for (const c of s.outbox.filter((x) => x.state === "ask")) {
      if (s.outbox.slice(0, s.outbox.indexOf(c)).some((x) => khoa(x.addr) === khoa(c.addr))) continue; // còn lệnh trước của mình ở ô đó
      if (trongSo(c.addr) === c.saw || sai === "hoi-che-so-moi") continue;
      boRa(c);
      xungDot(c, true);
    }
  }
  // Trả lời xong: về chỗ đứng trước đó, với mốc cũ.
  function quayVe() {
    const v = s.ve;
    s.ve = null;
    if (sai === "quay-ve-dong-duoi") { s.active = { row: sau(s.order, s.active.row), col: s.active.col }; return; }
    Object.assign(s, sai === "moc-moi-khi-tra-loi" ? { ...v, moc: [...s.order] } : v);
    if (s.active) xetCho(); else dung();
  }

  // Lệnh kế tiếp cần gửi, mỗi lúc một lệnh; null khi đang chờ trả lời hay hết việc.
  function pump() {
    const di = s.chan.has("tat") ? [] : s.outbox.filter((x) => !s.chan.has(x.thang));
    const c = sai === "hoi-chan-hang" ? di[0] : di.find((x) => x.state === "wait");
    if (c?.state !== "wait" || s.outbox.some((x) => x.state === "sent" || x.state === "unsure")) return null;
    c.state = "sent";
    return { ...c, saw: sai === "so-luc-gui" ? s.so.cells.get(khoa(c.addr)) ?? null : c.saw, blind: sai === "khong-so" || c.mu, thang: sai === "quen-thang" ? undefined : c.thang };
  }

  const on = {
    digit(chu) {
      if (s.dialog && sai === "hop-nuot-so") return;
      if (s.dialog && sai === "so-chui-duoi-hop") s.dialog = false;
      if (!s.active && sai === "mat-con-tro") return;
      if (s.active && !nhanSo(s.active) && sai === "o-diec") return;
      if (s.dialog || !nhanSo(s.active)) { s.loose += chu; return; } // khay "chưa vào ô nào"
      if (s.draft?.khay && sai !== "noi-so") traKhay(); // vừa bấm chọn ô thì gõ là gõ số mới, như Excel
      if (!s.draft && sai === "moc-luc-go") s.moc = [...s.order];
      s.tuMay = false;
      s.draft ??= { addr: s.active, saw: daThay(s.active), thang: s.thang.get(s.active.row), text: "" };
      s.draft.khay = false;
      s.draft.text += chu;
    },
    enter() {
      if (s.dialog && s.loose) { cat(); return; }
      cat();
      if (s.dialog) { s.dialog = false; if (sai === "hop-nuot-so") s.active = { row: s.order[0], col: "phi" }; return; }
      chot();
      if (s.ve) { quayVe(); return; }
      if (!s.active || s.active.row === "DUNG") return;
      s.cot = s.active.col;
      s.active = duoi(s.active);
      s.tuMay = true;
      if (!s.active) dung();
    },
    down() { if (!(s.draft && sai === "mui-ten-bi-nuot")) on.enter(); },
    click(o) {
      const dangGo = Boolean(s.draft && !s.draft.khay);
      cat();
      const dau = s.draft?.khay && sai !== "bam-la-ghi" ? traKhay() : s.cho?.[0], cungCot = !["gia", "phi"].includes(dau?.cot) || o.col === "khac" || dau.cot === o.col;
      if (dangGo) s.cot = s.active.col; // bỏ dở một số rồi đi trả lời: trả lời xong mà phải dừng thì giấy vẫn đang ở cột này
      const theo = cungCot || sai === "khay-sai-cot" ? dau : undefined;
      chot();
      s.dialog = false;
      // Bấm vào ô có số chờ là ghé trả lời, không phải chọn chỗ chép mới. Bỏ dở một số ở chỗ cũ thì không biết giấy tới đâu: trả lời xong thì dừng.
      // Ô Khác không bao giờ là chỗ gõ dở (specs/v7-gia-la-cho-o.md): qua đó rồi mới ghé thì về chỗ trước khi tới ô Khác.
      const cho = s.active?.col === "khac" ? s.truocKhac : { active: dangGo ? null : s.active, tuMay: s.tuMay, moc: s.moc, cho: dangGo ? [] : s.cho, cot: s.active?.col ?? s.cot };
      const ve = s.ve ?? cho; // rời ô đang ghé thì chỗ về vẫn là chỗ trước khi ghé
      s.truocKhac = o.col === "khac" ? { ...ve, cho: ve.cho && [] } : null;
      s.ve = !theo && choHoi(o) ? s.ve ?? cho : null;
      s.cho = null;
      chonO(o);
      if (theo && sai === "quen-so-khay") s.notices.splice(s.notices.indexOf(theo), 1);
      else if (theo && nhanSo(o)) dat(theo);
    },
    // Bấm một số trong khay: nó vào ô đang chọn.
    pick(value) {
      const t = s.notices.find((x) => x.kind === "chua-vao-o" && x.value === value);
      if (!t || s.dialog || s.draft || !nhanSo(s.active)) return;
      s.cho = null;
      s.tuMay = false;
      dat(t);
    },
    // Trả lời số chờ ở ô con trỏ đang đứng: ghi, hay bỏ. Không phím nào khác là đồng ý.
    answer(co) {
      const c = s.active && !s.dialog && !s.draft ? choHoi(s.active) : null;
      if (!c) return;
      if (co) Object.assign(c, { state: "wait", dongY: true }); else boRa(c);
      if (s.ve) quayVe();
    },
    // Hai nút ở ô xung đột. Chỉ số gõ sau cùng của ô, khi màn đã hiện số của đồng nghiệp và ô không còn số nào khác của mình đang chờ.
    mine(id) {
      const x = s.notices.find((y) => y.kind === "xung-dot" && y.id === id), cung = (o) => khoa(o) === khoa(x.addr);
      if (!x?.doc || s.dialog || (s.draft && cung(s.draft.addr)) || s.outbox.some((c) => cung(c.addr))) return;
      if (s.notices.findLast((y) => y.kind === "xung-dot" && cung(y.addr)) === x) cuaToi(x);
    },
    dismiss(id) { s.notices = s.notices.filter((x) => x.kind !== "xung-dot" || x.id !== id); }, // giữ số của đồng nghiệp
    resume(phamVi) { if (phamVi) s.chan.delete(phamVi); else s.chan.clear(); }, // chỉ người dùng bấm mới gửi tiếp
    esc() {
      const ghe = s.ve && !s.draft && !s.loose && !s.dialog; // Esc ở câu hỏi: số vẫn chờ, về chỗ cũ
      if (s.draft?.khay) traKhay();
      s.draft = null;
      s.loose = "";
      s.dialog = false;
      if (ghe) quayVe();
    },
    ask() { s.dialog = true; },
    paste(o, values) {
      cat();
      if (s.draft?.khay) traKhay();
      chot();
      s.cho = null;
      s.ve = null;
      if (!s.active || khoa(s.active) !== khoa(o)) chonO(o); // dán ở ô đã chọn từ trước thì mốc vẫn là lúc chọn
      s.tuMay = false;
      let at = o;
      for (const value of values) {
        if (!at) s.cho ??= [];
        if (nhanSo(at)) { moi({ addr: at, saw: daThay(at), value, source: "paste" }); at = duoi(at); } else vaoKhay(value, o.col);
      }
    },
    add(row, value) { moi({ addr: { row, col: "them" }, saw: null, value, add: true }); }, // cộng một khoản: không có "số đã thấy" để so
    reply(id, r) {
      const c = s.outbox.find((x) => x.id === id);
      if (!c) return;
      if (r.lost) { Object.assign(c, { state: "unsure", mat: true }); if (sai === "bao-som") s.saved.add(id); return; }
      const code = r.ok ? null : r.code ?? "CELL_CHANGED";
      // Khóa tháng dừng tháng đó, mất quyền dừng cả sổ. Số còn nguyên trong hàng đợi. Lệnh từng mất trả lời mà gặp mất quyền thì vẫn là chưa rõ.
      if (code === "MONTH_LOCKED" || code === "FORBIDDEN") {
        if (sai === "het-quyen-bo-so" && code === "FORBIDDEN") boRa(c);
        c.state = c.mat && code === "FORBIDDEN" ? "unsure" : "wait";
        if (sai !== "khoa-van-gui") s.chan.set(code === "MONTH_LOCKED" && sai !== "khoa-dung-ca-so" ? c.thang : "tat", code);
        return;
      }
      boRa(c);
      if (code === "ROW_GONE" || code === "ROW_MOVED") {
        veKhay(c);
        for (const x of s.outbox.filter((y) => y.addr.row === c.addr.row && y.thang === c.thang)) { boRa(x); veKhay(x); }
        return;
      }
      if (r.ok) {
        s.saved.add(id);
        // Bản sổ mới hơn đã tới trước câu trả lời này thì nó đã gồm lượt ghi, có khi gồm cả số người khác ghi sau: không đè lại số của mình lên.
        if (r.version > s.so.version || sai === "tra-loi-cu-de") {
          s.so.version = Math.max(s.so.version, r.version);
          s.so.cells.set(khoa(c.addr), c.value);
        }
        if (sai === "bao-tat-som") s.notices = [];
        // Gõ lại đúng ô đó và lưu được thì câu "Chưa lưu" cũ của ô hết việc.
        else if (!c.add && sai !== "cau-bao-con-mai") s.notices = s.notices.filter((x) => x.kind !== "xung-dot" || khoa(x.addr) !== khoa(c.addr));
        xetHoi();
        return;
      }
      // Xung đột chỉ dừng đúng ô đó: số này và các số gõ sau ở cùng ô được nêu ra, ô khác đi tiếp.
      const doc = trongSo(c.addr) !== c.saw;
      xungDot(c, doc);
      for (const x of s.outbox.filter((x) => khoa(x.addr) === khoa(c.addr))) { boRa(x); xungDot(x, doc); }
      xetHoi();
      if (sai === "bo-ca-hang") s.outbox = [];
      if (sai === "bo-theo") for (const x of s.outbox.splice(0)) xungDot(x, doc); // như hàng đợi hiện nay
    },
    // Chưa rõ kết quả: gửi lại đúng lệnh cũ, cùng khóa.
    retry() {
      const c = s.outbox.find((x) => x.state === "unsure");
      if (!c) return null;
      c.state = "sent";
      if (sai === "khoa-moi") c.id = `k${++n}`;
      return { ...c };
    },
    snapshot(v, moiCells, moiOrder, moiThang = null) {
      if (v < s.so.version && sai !== "nhan-ban-cu") return;
      s.so = { version: v, cells: new Map(moiCells) };
      s.order = [...moiOrder];
      s.thang = new Map(moiThang ?? moiOrder.map((r) => [r, s.thang.get(r) ?? "T1"]));
      if (sai === "tu-chay-lai") s.chan.clear();
      xetHang();
      for (const x of s.notices) if (x.kind === "xung-dot") x.doc = true;
      if (sai === "ban-moi-tat-bao") s.notices = s.notices.filter((x) => x.kind !== "xung-dot");
      if (sai === "tu-ghi-de") for (const x of s.notices.filter((y) => y.kind === "xung-dot")) cuaToi(x);
      xetHoi();
      xetCho();
      if (sai === "mat-con-tro") s.active = null;
      if (sai === "ve-de-nhap" && s.draft) s.draft.text = "";
      if (sai === "nhap-theo-vi-tri" && s.draft) s.draft.addr = { row: moiOrder[0], col: s.draft.addr.col };
    },
  };
  return { s, on, pump, shown };
}

module.exports = { taoLoi, khoa, LOI_CAI };
