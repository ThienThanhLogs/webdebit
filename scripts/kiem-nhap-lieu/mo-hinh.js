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
  "di-theo-dong-moi", "di-theo-ma", "moc-luc-go", "dung-khi-ve-lai", "duoi-so-dang-go", "bam-la-ghi", "noi-so", "quen-so-khay", "cat-doi-so"];

function taoLoi({ order, cells, version }, sai = "") {
  // moc: thứ tự chuyến lúc người dùng tự chọn ô. tuMay: con trỏ do máy đưa tới, chưa gõ gì ở đó. cho: đang dừng, các số gõ từ lúc dừng tới giờ.
  const s = { order: [...order], active: null, draft: null, outbox: [], so: { version, cells: new Map(cells) }, notices: [], loose: "", saved: new Set(), dialog: false,
    moc: [...order], tuMay: false, cho: null };
  let n = 0;
  const moi = (lenh) => { s.outbox.push({ id: `k${++n}`, state: "wait", ...lenh }); };
  // Màn hiện số đang chờ gửi sau cùng của ô, không có thì số trong sổ.
  const shown = (o) => s.outbox.findLast((c) => khoa(c.addr) === khoa(o))?.value ?? s.so.cells.get(khoa(o)) ?? null;
  const nhanSo = (o) => o && o.row !== "DUNG" && o.col !== "khac";
  const sau = (ds, row) => ds[ds.indexOf(row) + 1] ?? "DUNG", truoc = (ds, row) => ds[ds.indexOf(row) - 1];
  // Hàng kế, null khi không còn chắc: hàng kế trên màn không phải hàng kế lúc người dùng chọn ô.
  function duoi(o) {
    const man = sau(s.order, o.row), can = sau(s.moc, o.row);
    if (sai === "di-theo-ma" && s.order.includes(can)) return { row: can, col: o.col };
    return man === can || sai === "di-theo-dong-moi" ? { row: man, col: o.col } : null;
  }
  const note = (kind, addr, value, id) => { const t = { kind, addr, value, id }; s.notices.push(t); return t; };
  const vaoKhay = (value) => { const t = note("chua-vao-o", null, value); s.cho?.push(t); return t; };
  const cat = () => { if (s.loose) { vaoKhay(s.loose); s.loose = ""; } };
  const dung = () => { s.active = null; s.cho ??= []; };
  const chonO = (o) => { s.active = o; s.tuMay = false; s.moc = [...s.order]; };
  // Số từ khay đặt vào ô: chưa phải lệnh ghi, còn đi theo tay bấm cho tới khi Enter.
  function dat(t) {
    s.notices.splice(s.notices.indexOf(t), 1);
    s.draft = { addr: s.active, saw: shown(s.active), text: t.value, khay: true };
  }
  function traKhay() { const t = note("chua-vao-o", null, s.draft.text); s.draft = null; return t; }
  function chot() {
    const d = s.draft;
    s.draft = null;
    if (d?.text) moi({ addr: d.addr, saw: d.saw, value: d.text });
  }

  // Lệnh kế tiếp cần gửi, mỗi lúc một lệnh; null khi đang chờ trả lời hay hết việc.
  function pump() {
    const c = s.outbox[0];
    if (!c || s.outbox.some((x) => x.state !== "wait")) return null;
    c.state = "sent";
    return { ...c, saw: sai === "so-luc-gui" ? s.so.cells.get(khoa(c.addr)) ?? null : c.saw, blind: sai === "khong-so" };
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
      s.draft ??= { addr: s.active, saw: shown(s.active), text: "" };
      s.draft.khay = false;
      s.draft.text += chu;
    },
    enter() {
      if (s.dialog && s.loose) { cat(); return; }
      cat();
      if (s.dialog) { s.dialog = false; if (sai === "hop-nuot-so") s.active = { row: s.order[0], col: "phi" }; return; }
      chot();
      if (!s.active || s.active.row === "DUNG") return;
      s.active = duoi(s.active);
      s.tuMay = true;
      if (!s.active) dung();
    },
    down() { if (!(s.draft && sai === "mui-ten-bi-nuot")) on.enter(); },
    click(o) {
      cat();
      const theo = s.draft?.khay && sai !== "bam-la-ghi" ? traKhay() : s.cho?.[0];
      chot();
      s.dialog = false;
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
    esc() { if (s.draft?.khay) traKhay(); s.draft = null; s.loose = ""; s.dialog = false; },
    ask() { s.dialog = true; },
    paste(o, values) {
      cat();
      if (s.draft?.khay) traKhay();
      chot();
      s.cho = null;
      if (!s.active || khoa(s.active) !== khoa(o)) chonO(o); // dán ở ô đã chọn từ trước thì mốc vẫn là lúc chọn
      s.tuMay = false;
      let at = o;
      for (const value of values) {
        if (!at) s.cho ??= [];
        if (nhanSo(at)) { moi({ addr: at, saw: shown(at), value }); at = duoi(at); } else vaoKhay(value);
      }
    },
    add(row, value) { moi({ addr: { row, col: "them" }, saw: null, value, add: true }); }, // cộng một khoản: không có "số đã thấy" để so
    reply(id, r) {
      const c = s.outbox.find((x) => x.id === id);
      if (!c) return;
      if (r.lost) { c.state = "unsure"; if (sai === "bao-som") s.saved.add(id); return; }
      s.outbox.splice(s.outbox.indexOf(c), 1);
      if (r.ok) {
        s.saved.add(id);
        // Bản sổ mới hơn đã tới trước câu trả lời này thì nó đã gồm lượt ghi, có khi gồm cả số người khác ghi sau: không đè lại số của mình lên.
        if (r.version > s.so.version || sai === "tra-loi-cu-de") {
          s.so.version = Math.max(s.so.version, r.version);
          s.so.cells.set(khoa(c.addr), c.value);
        }
        if (sai === "bao-tat-som") s.notices = [];
        return;
      }
      // Xung đột chỉ dừng đúng ô đó: số này và các số gõ sau ở cùng ô được nêu ra, ô khác đi tiếp.
      note("xung-dot", c.addr, c.value, id);
      for (const x of s.outbox.filter((x) => khoa(x.addr) === khoa(c.addr))) { s.outbox.splice(s.outbox.indexOf(x), 1); note("xung-dot", x.addr, x.value, x.id); }
      if (sai === "bo-ca-hang") s.outbox = [];
      if (sai === "bo-theo") for (const x of s.outbox.splice(0)) note("xung-dot", x.addr, x.value, x.id); // như hàng đợi hiện nay
    },
    // Chưa rõ kết quả: gửi lại đúng lệnh cũ, cùng khóa.
    retry() {
      const c = s.outbox.find((x) => x.state === "unsure");
      if (!c) return null;
      c.state = "sent";
      if (sai === "khoa-moi") c.id = `k${++n}`;
      return { ...c };
    },
    snapshot(v, moiCells, moiOrder) {
      if (v < s.so.version && sai !== "nhan-ban-cu") return;
      s.so = { version: v, cells: new Map(moiCells) };
      s.order = [...moiOrder];
      const o = s.active;
      if (o && o.row !== "DUNG" && !s.order.includes(o.row)) { // chuyến đang đứng đã bị xóa
        const d = s.draft;
        s.draft = null;
        dung();
        if (d?.khay) vaoKhay(d.text); else if (d && sai !== "cat-doi-so") s.loose = d.text; else if (d) vaoKhay(d.text); // đang gõ dở thì gõ tiếp ở khay
      } else if (o && o.row !== "DUNG" && sai !== "di-theo-ma" && sai !== "di-theo-dong-moi") {
        const lech = truoc(s.moc, o.row) !== truoc(s.order, o.row);
        if (s.tuMay && (lech || sai === "dung-khi-ve-lai")) dung();
        else if (lech && s.draft && sai === "duoi-so-dang-go") { const d = s.draft; s.draft = null; dung(); vaoKhay(d.text); }
      }
      if (sai === "mat-con-tro") s.active = null;
      if (sai === "ve-de-nhap" && s.draft) s.draft.text = "";
      if (sai === "nhap-theo-vi-tri" && s.draft) s.draft.addr = { row: moiOrder[0], col: s.draft.addr.col };
    },
  };
  return { s, on, pump, shown };
}

module.exports = { taoLoi, khoa, LOI_CAI };
