// Bản đặc tả chạy được của lõi nhập liệu mới (chặng 2, specs/kiem-nhap-lieu.md). KHÔNG phải mã sản phẩm, trang không nạp file này.
//
// Bốn luật: con trỏ chỉ đổi qua một cửa; số gắn với ô { row, col } từ chữ số đầu; không phím nào bị bỏ im lặng; mỗi số có một kết quả riêng.
// Hàm thuần: nhận sự kiện, trả lệnh cần gửi. test-nhap-lieu-kiem.js cho hàng nghìn chuỗi ngẫu nhiên chạy qua các hàm này; chặng 2 thay `taoLoi` bằng lõi
// thật là có ngay bộ kiểm đó.
//
// `sai` cài một lỗi có chủ đích để chứng minh bộ kiểm bắt được nó. Tên các lỗi ở LOI_CAI.

"use strict";

const khoa = (o) => `${o.row}|${o.col}`;
const LOI_CAI = ["mat-con-tro", "mui-ten-bi-nuot", "o-diec", "hop-nuot-so", "so-chui-duoi-hop", "nhap-theo-vi-tri", "ve-de-nhap", "nhan-ban-cu", "so-luc-gui", "khong-so", "bao-som", "bao-tat-som", "bo-ca-hang", "bo-theo", "khoa-moi", "tra-loi-cu-de"];

function taoLoi({ order, cells, version }, sai = "") {
  const s = { order: [...order], active: null, draft: null, outbox: [], so: { version, cells: new Map(cells) }, notices: [], loose: "", saved: new Set(), dialog: false };
  let n = 0;
  const moi = (lenh) => { s.outbox.push({ id: `k${++n}`, state: "wait", ...lenh }); };
  // Màn hiện số đang chờ gửi sau cùng của ô, không có thì số trong sổ.
  const shown = (o) => s.outbox.findLast((c) => khoa(c.addr) === khoa(o))?.value ?? s.so.cells.get(khoa(o)) ?? null;
  const nhanSo = (o) => o && o.row !== "DUNG" && o.col !== "khac";
  const duoi = (o) => ({ row: s.order[s.order.indexOf(o.row) + 1] ?? "DUNG", col: o.col });
  const note = (kind, addr, value, id) => { s.notices.push({ kind, addr, value, id }); };
  const cat = () => { if (s.loose) { note("chua-vao-o", s.active, s.loose); s.loose = ""; } };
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
      s.draft ??= { addr: s.active, saw: shown(s.active), text: "" };
      s.draft.text += chu;
    },
    enter() {
      if (s.dialog && s.loose) { cat(); return; }
      cat();
      if (s.dialog) { s.dialog = false; if (sai === "hop-nuot-so") s.active = { row: s.order[0], col: "phi" }; return; }
      chot();
      if (s.active && s.active.row !== "DUNG") s.active = duoi(s.active);
    },
    down() { if (!(s.draft && sai === "mui-ten-bi-nuot")) on.enter(); },
    click(o) { cat(); chot(); s.dialog = false; s.active = o; },
    esc() { s.draft = null; s.loose = ""; s.dialog = false; },
    ask() { s.dialog = true; },
    paste(o, values) {
      cat();
      chot();
      s.active = o;
      let at = o;
      for (const value of values) {
        if (nhanSo(at)) { moi({ addr: at, saw: shown(at), value }); at = duoi(at); } else note("chua-vao-o", at, value);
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
      if (sai === "mat-con-tro") s.active = null;
      if (sai === "ve-de-nhap" && s.draft) s.draft.text = "";
      if (sai === "nhap-theo-vi-tri" && s.draft) s.draft.addr = { row: moiOrder[0], col: s.draft.addr.col };
    },
  };
  return { s, on, pump, shown };
}

module.exports = { taoLoi, khoa, LOI_CAI };
