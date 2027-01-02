#!/usr/bin/env node
// Cài lỗi ngược: chép web ra một thư mục tạm, cố tình làm hỏng từng chỗ, rồi xem bộ nhanh (nhanh.js) có đỏ đúng lý do không. Đối chứng chạy đúng
// các chuỗi đó trên bản chép chưa hỏng nên chuỗi đỏ là do lỗi vừa cài.
// "Bộ kiểm xanh" chỉ có nghĩa khi bản hỏng làm nó đỏ. Không bao giờ sửa file trong checkout này.
//
//   node scripts/kiem-nhap-lieu/dot-bien.js            mọi lỗi cài (đối chứng: bản chép chưa hỏng phải xanh trước)
//   node scripts/kiem-nhap-lieu/dot-bien.js sai-o …    chỉ vài lỗi
//
// Thoát 1 khi một lỗi cài lọt lưới, bị bắt vì lý do khác, đối chứng đỏ, hoặc mã nguồn đã đổi nên chỗ cài không còn (sửa `tim` theo mã mới).
//
// "Bắt được" chỉ tính khi tiến trình con tự chạy xong, thoát đúng mã 1 vì đúng lỗi nó ghi ra, và lỗi đó thuộc loại đã đoán trước. Con bị giết, quá
// hạn, không ghi được kết quả, hay chính bộ kiểm hỏng giữa chừng thì là BỘ KIỂM HỎNG, dù trước đó nó đã kịp ghi ra đúng loại lỗi: vẫn thoát 1.

"use strict";

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const GOC = path.resolve(__dirname, "../..");
const UNG_DUNG = "cong-no-web-handoff/preview";

// tim → thay: một chỗ sửa; sua: nhiều chỗ, khi web chặn cùng một lỗi ở nhiều lớp. nhom: loại lỗi mà nó đại diện. loai: bộ kiểm phải đỏ vì một trong các loại lỗi này (to-giay.js), đỏ vì lý do khác thì không tính là bắt được. noi: chữ phải có trong câu lỗi.
// Số gõ vào ô chỉ có một đường (specs/so-khach-loi-nhap.md): LOI là lõi, GUI là tầng gửi, API là kênh tới máy chủ.
const LOI = "so-khach-v7-loi-nhap.js", GUI = "so-khach-v7-loi-gui.js", API = "so-khach-v7-api.js";
const LOI_CAI = [
  // ---- sai ô ----
  { ten: "sai-o", nhom: "sai ô", loai: ["SAI-O"], file: LOI, ke: "Enter nhảy hai hàng thay vì một",
    tim: "const tim = Move.step(rows, tu, how, s.loc);", thay: "const gan = Move.step(rows, tu, how, s.loc), tim = how === 'enter' && gan !== null ? Move.step(rows, { ...tu, row: gan }, how, s.loc) : gan;" },
  { ten: "chen-van-di", nhom: "sai ô", loai: ["SAI-O"], file: LOI, ke: "người khác thêm chuyến vào giữa mà chỗ gõ theo vị trí hàng thay vì dừng: số của chuyến này vào chuyến mới (điểm 11)",
    tim: "if (s.tuMay && !dungGiay(s.tu, o.row)) dung();", thay: "if (s.tuMay && !dungGiay(s.tu, o.row)) s.active = { ...o, row: s.order[s.order.indexOf(s.tu) + 1] ?? o.row };" },
  { ten: "phi-sai-loai", nhom: "sai ô", loai: ["SAI-O"], file: GUI, ke: "phụ phí gõ ở cột Neo ghi thành loại phí khác",
    tim: "fee_type_id: Number(y.cell.col.slice(4)), amount_vnd: y.value });", thay: "fee_type_id: Number(y.cell.col.slice(4)) === 1 ? 2 : Number(y.cell.col.slice(4)), amount_vnd: y.value });" },
  { ten: "tra-loi-gianh-con-tro", nhom: "sai ô", loai: ["SAI-O", "MAT-IM", "SO-CU-DE-MOI"], file: LOI, ke: "máy chủ trả lời thì chỗ gõ nhảy về ô vừa lưu, số gõ tiếp rơi vào đó",
    tim: "        boLenh(c);\n        if (r.ok || code === 'NO_CHANGE') {", thay: "        boLenh(c);\n        if (r.ok && !s.draft) s.active = c.addr;\n        if (r.ok || code === 'NO_CHANGE') {" },
  // ---- mất số, sai số ----
  { ten: "mat-so", nhom: "mất số", loai: ["MAT-IM"], file: LOI, ke: "bấm chuột ra ngoài ô thì số vừa gõ không được lưu",
    tim: "const tab = how !== 'back', truoc = s.active, le = Boolean(s.loose);", thay: "const tab = how !== 'back', truoc = s.active, le = Boolean(s.loose);\n        if (!tab && !s.draft?.khay) s.draft = null;" },
  { ten: "doi-chu-so", nhom: "sai số", loai: ["MAT-IM", "SO-LA"], file: LOI, ke: "chữ số đầu bị gõ đôi, giá thành gấp mười",
    tim: "        s.draft.text += chu;", thay: "        s.draft.text += s.draft.text ? chu : chu + chu;" },
  { ten: "roi-hang-doi", nhom: "mất số", loai: ["MAT-IM"], file: LOI, ke: "mất câu trả lời thì các số gõ sau rơi mà màn không nói",
    tim: "if (r.lost) { c.state = 'unsure'; c.mat = true; return; }", thay: "if (r.lost) { c.state = 'unsure'; c.mat = true; for (const x of s.outbox.filter(y => y.state === 'wait')) { boLenh(x); ketThuc(x, 'saved'); } return; }" },
  { ten: "go-do-mat-dong", nhom: "mất số", loai: ["MAT-IM"], file: LOI, ke: "chuyến đang gõ bị người khác chuyển tháng: máy chủ từ chối mà số không được nêu ở đâu",
    tim: "          ketThuc(c, 'refused', code);\n          veKhay(c, code);", thay: "          ketThuc(c, 'saved');" },
  { ten: "khay-im", nhom: "mất số", loai: ["MAT-IM", "BAO-ROI-MAT"], file: LOI, ke: "Enter lúc không còn chắc ô nào: số không vào khay mà cũng không ai nói",
    tim: "if (s.dialog && s.loose) { catKhay(); return; }", thay: "if (!s.active) s.loose = '';\n      if (s.dialog && s.loose) { catKhay(); return; }" },
  { ten: "xoa-khong-xoa", nhom: "mất số", loai: ["XOA-ROI"], file: LOI, ke: "xóa trắng phụ phí rồi Enter: ô trống mà lệnh không được gửi",
    tim: "if (d.saw.state === 'value') xep(d.addr, d.addr.col.startsWith('line:') ? 'void' : 'clear', d.saw, null, 'type', leaving);", thay: "" },
  { ten: "roi-phu-phi", nhom: "mất số", loai: ["XOA-LA"], file: LOI, ke: "rời ô phụ phí mà không gõ gì thì khoản đang có bị xóa",
    tim: "      if (!d) return true;\n      const cho = choHoi(d.addr);", thay: "      if (!d) {\n        const o = s.active;\n        if (o?.col.startsWith('fee:') && soTrongSo(o) !== null) xep(o, 'clear', daThay(o), null, 'type', false);\n        return true;\n      }\n      const cho = choHoi(d.addr);" },
  { ten: "esc-van-ghi", nhom: "ghi số đã bỏ", loai: ["GHI-SO-BO"], file: LOI, ke: "nhấn Esc ở ô giá mà số gõ dở vẫn được ghi",
    tim: "        if (s.draft?.khay) traKhay();\n        s.draft = null;\n        s.loose = '';", thay: "        if (s.draft?.khay) traKhay(); else chot(true);\n        s.draft = null;\n        s.loose = '';" },
  // ---- đè số người khác, ghi hai lần ----
  { ten: "so-luc-gui", nhom: "đè số người khác", loai: ["DE-NGUOI-KHAC"], file: GUI, ke: "số đã thấy lấy lúc gửi chứ không phải lúc gõ: người khác ghi xen giữa thì bị đè",
    tim: "      guiNgay ||= y.cell.col === 'date';", thay: "      if (y.cell.col === 'price') { const co = rowOf(channel.data(), y.cell.row)?.unit_price_vnd ?? null, { vnd: _v, ...nen } = command.body.saw; command.body.saw = co === null ? { ...nen, state: 'null' } : { ...nen, state: 'value', vnd: String(co) }; }\n      guiNgay ||= y.cell.col === 'date';" },
  { ten: "de-nguoi-khac", nhom: "đè số người khác", loai: ["DE-NGUOI-KHAC"], file: GUI, ke: "máy chủ báo ô vừa đổi thì tự lấy số mới rồi gửi lại, không hỏi ai (điểm 12)",
    tim: "      await settle(channel, y, await channel.send(command.path, command.body));",
    thay: "      let tra = await channel.send(command.path, command.body);\n      if (tra.result?.error === 'CELL_CHANGED' && y.cell.col === 'price') {\n        await read(channel);\n        const co = rowOf(channel.data(), y.cell.row)?.unit_price_vnd ?? null, { vnd: _v, ...nen } = command.body.saw;\n        tra = await channel.send(command.path, { ...command.body, idempotency_key: `${y.id}b`, saw: co === null ? { ...nen, state: 'null' } : { ...nen, state: 'value', vnd: String(co) } });\n      }\n      await settle(channel, y, tra);" },
  { ten: "xoa-de", nhom: "đè số người khác", loai: ["DE-NGUOI-KHAC"], file: GUI, ke: "xóa trắng phụ phí mà người khác vừa ghi số mới: lấy số mới rồi xóa luôn, không hỏi ai",
    tim: "      await settle(channel, y, await channel.send(command.path, command.body));",
    thay: "      let tra = await channel.send(command.path, command.body);\n      if (tra.result?.error === 'CELL_CHANGED' && y.op === 'clear') {\n        await read(channel);\n        const co = (rowOf(channel.data(), y.cell.row)?.fee_lines ?? []).find(l => Number(l.fee_type_id) === Number(y.cell.col.slice(4)));\n        tra = await channel.send(command.path, { ...command.body, idempotency_key: `${y.id}b`, saw: { ...command.body.saw, state: 'value', vnd: String(co?.amount_vnd ?? 0) } });\n      }\n      await settle(channel, y, tra);" },
  { ten: "ghi-hai-lan", nhom: "ghi hai lần", loai: ["GHI-HAI-LAN", "BAO-SAI"], file: API, ke: "Thử lại gửi như một lệnh mới, không cùng khóa: ghi hai lần, hay báo chưa lưu một số đã vào sổ",
    tim: "        const sent = pending ??= { cell: true, path, body:", thay: "        if (pending) pending = { ...pending, body: { ...pending.body, idempotency_key: crypto.randomUUID() } };\n        const sent = pending ??= { cell: true, path, body:" },
  // ---- lời trên màn ----
  { ten: "bao-luu-sai", nhom: "báo lưu sai", loai: ["MAT-IM", "BAO-DA-LUU", "BAO-ROI-MAT"], file: GUI, ke: "máy chủ từ chối mà trang coi như đã lưu",
    tim: "      if (response.ok) await saved(channel, y, result, from);", thay: "      if (response.ok || result?.error === 'CELL_CHANGED') await saved(channel, y, { version: channel.data().version, ...result }, from);" },
  { ten: "bao-chua-luu-sai", nhom: "báo lưu sai", loai: ["BAO-SAI"], file: GUI, ke: "đã lưu xong mà trang vẫn báo chưa lưu",
    tim: "if (muc.has(y.id)) api.loi.saved(muc.get(y.id));   // trước khi vá", thay: "if (muc.has(y.id)) api.loi.lost(muc.get(y.id), [], 'chưa lưu được.');   // trước khi vá" },
  { ten: "dan-dem-sai", nhom: "báo lưu sai", loai: ["BAO-DA-LUU"], file: GUI, ke: "lượt dán dừng giữa chừng mà câu báo đếm thừa một số",
    tim: "`Ghi được ${xong}/${x.ids.length}", thay: "`Ghi được ${xong + 1}/${x.ids.length}" },
  { ten: "noi-da-luu", nhom: "báo lưu sai", loai: ["BAO-DA-LUU"], file: API, ke: "số bị từ chối mà câu báo nói Đã lưu",
    sua: [["map(why => `Chưa lưu ${listed", "map(why => `Đã lưu ${listed"],
      ["dropped.length ? `Chưa lưu ${listed(dropped)}: nhập lại ${dropped.length > 1 ? 'các ô' : 'ô'} đó.`", "dropped.length ? `Đã lưu ${listed(dropped)}.`"]] },
  { ten: "tra-lai-im", nhom: "mất số", loai: ["MAT-IM"], file: API, ke: "bấm Ghi bảng dán lúc thao tác trước chưa xong: bị trả lại mà không vào danh sách Chưa lưu",
    tim: "moved => { for (const item of muc) unsent(item, moved ? pastedStale : pastedTooEarly); }", thay: "() => {}" },
  // ---- màn khác sổ, trang hỏng ----
  { ten: "phan-hoi-cu", nhom: "phản hồi cũ", loai: ["MAN-LUI"], file: API, ke: "lượt đọc cũ về sau vẫn được nhận",
    tim: "if (snapshot && (generation < readInstalled || (snapshot.customer_id === next.customer_id && next.version < Math.max(snapshot.version, confirmed.version)))) return snapshot;", thay: "" },
  { ten: "hien-sai", nhom: "màn khác sổ", loai: ["MAN-KHAC-SO"], file: "so-khach-v7-trips-ui.js", ke: "một chuyến không ai gõ mà ô giá hiện số khác sổ",
    tim: "${hint || priceText}</td>`", thay: "${hint || (trip.id === 15 ? '49.000.000' : priceText)}</td>`" },
  { ten: "treo", nhom: "trang không hết việc", loai: ["TREO"], file: API, ke: "lưu xong mà trang vẫn tính là còn việc đang chạy",
    tim: "try { await track(work(channel)); }", thay: "try { track(new Promise(() => {})); await track(work(channel)); }" },
  { ten: "ket-thu-lai", nhom: "trang không hết việc", loai: ["TREO"], noi: "Thử lại", file: API, ke: "mất mạng một lần, số đã lưu xong mà dòng Thử lại không tắt, bấm cũng không ăn thua",
    tim: "if (lost) { sent.run = lane; onNotice(lost); } else pending = null;", thay: "if (lost) { sent.run = lane; sent.ket = true; onNotice(lost); } else if (!sent.ket) pending = null;" },
  { ten: "nut-chuyen-tat", nhom: "không bấm được", loai: ["HUT"], noi: "đổi ngày", file: "so-khach-v7-edit-ui.js", ke: "nút Chuyển của câu hỏi đổi tháng không bấm được: phải báo chưa kiểm đủ, không được xanh",
    tim: '<button type="button" class="move-yes" tabindex="-1">Chuyển sang tháng', thay: '<button type="button" class="move-yes" disabled tabindex="-1">Chuyển sang tháng' },
  { ten: "loi-hen-gio", nhom: "trang tự ném lỗi", loai: ["TRANG-LOI"], file: "so-khach-v7-ui.js", ke: "trang ném lỗi trong một hẹn giờ",
    tim: "changeTimer = setTimeout(applyChange, 300);", thay: "changeTimer = setTimeout(() => { throw Error('hỏng trong hẹn giờ'); }, 300);" },
  // ---- Hoàn tác ----
  { ten: "hoan-tac-khong-chay", nhom: "nút không chạy", loai: ["MAT-IM", "SO-CU-DE-MOI"], file: "so-khach-v7-hoan-tac-ui.js", ke: "bấm Hoàn tác lúc nào cũng được trả lời là ngày còn đang lưu",
    tim: "id = api.nhapLoi.hoanTac(row, ghost.oldIso);", thay: "id = 'cho';" },
  { ten: "hoan-tac-noi-sai", nhom: "nút không chạy", loai: ["MAT-IM", "SO-CU-DE-MOI"], file: "so-khach-v7-hoan-tac-ui.js", ke: "lệnh khác đang đi mà Hoàn tác nói là ngày của dòng này đang lưu",
    tim: "id = api.nhapLoi.hoanTac(row, ghost.oldIso);", thay: "id = api.busyCount() > 1 ? 'cho' : api.nhapLoi.hoanTac(row, ghost.oldIso);" },
  { ten: "nut-hoan-tac-muon", nhom: "nút không chạy", loai: ["TRANG-LOI"], file: "so-khach-v7-edit-ui.js", ke: "chuyển tháng xong hơn hai giây dòng mờ có nút Hoàn tác mới hiện",
    tim: "ghosts.push({ kind, id, month: from, to, container: rowValues(kind, after).container, oldIso });",
    thay: "{ const ten = rowValues(kind, after).container; setTimeout(() => { ghosts.push({ kind, id, month: from, to, container: ten, oldIso }); ctx.redraw(); }, 2400); }" },
  // `sach`: màn báo tử tế nên luật chung cho qua; chỉ lượt sạch, nơi không ai khác sửa gì, mới biết là vô cớ.
  { ten: "tu-choi-vo-co", nhom: "từ chối vô cớ", loai: ["TU-CHOI-VO-CO"], sach: true, file: LOI, ke: "số đã thấy của lệnh thứ hai bị ghi sai nên máy chủ từ chối dù không ai sửa gì",
    tim: "      y.saw = c.saw;", thay: "      y.saw = s.saved.size === 1 && c.saw.state === 'value' && c.saw.vnd ? { ...c.saw, vnd: '1' } : c.saw;" },
  { ten: "thu-lai-vo-co", nhom: "từ chối vô cớ", loai: ["THU-LAI-VO-CO"], sach: true, file: API, ke: "lệnh đã lưu xong mà trang vẫn đòi bấm Thử lại",
    tim: "lost = reply.lost || (reply.full ? stillBusy : '');", thay: "lost = reply.lost || (reply.full || !window.__hoi ? stillBusy : '');\n        window.__hoi = true;" },
];

function chepWeb() {
  const thuMuc = fs.mkdtempSync(path.join(os.tmpdir(), "kiem-nhap-lieu-"));
  for (const phan of [UNG_DUNG, "scripts"]) fs.cpSync(path.join(GOC, phan), path.join(thuMuc, phan), { recursive: true, filter: (f) => !/[\\/]node_modules/.test(f) });
  return thuMuc;
}

// node_modules của checkout này, hoặc của checkout chính khi đang ở worktree.
function thuVien() {
  const lay = require.resolve("playwright/package.json", { paths: [GOC, ...(process.env.NODE_PATH ?? "").split(path.delimiter).filter(Boolean)] });
  return path.dirname(path.dirname(lay));
}

// Hạn cho từng tiến trình con. Cả bộ nhanh mất khoảng 40 giây trên PC.
const HAN_GOI = 60_000, HAN_NHANH = 5 * 60_000;

/** Chạy một tiến trình Node có hạn giờ. `hong`: câu nói vì sao nó không tự chạy tới cuối, null khi tự thoát. */
function chayCon(doiSo, { han, env = process.env, spawn = spawnSync }) {
  const r = spawn(process.execPath, doiSo, { encoding: "utf8", env, timeout: han, killSignal: "SIGKILL", maxBuffer: 64 * 1024 * 1024 });
  const hong = r.error?.code === "ETIMEDOUT" ? `quá hạn ${han / 1000} giây` : r.error ? `không chạy được: ${r.error.message}` : r.signal ? `bị dừng bởi ${r.signal}` : null;
  return { ma: r.status, hong, chu: `${r.stdout ?? ""}\n${r.stderr ?? ""}` };
}

/** Đọc một lượt chạy của bộ nhanh: { kieu: "xanh" | "do", loi, het, lan, hat }, hoặc { kieu: "hong", vi } khi chưa kết luận được gì.
 * `chuJson`: nội dung file kết quả, null khi không có file. Mã thoát và file phải nói cùng một chuyện. */
function ketLuan({ ma, hong, chu }, chuJson) {
  const bo = (vi) => ({ kieu: "hong", vi });
  if (hong) return bo(hong);
  if (ma !== 0 && ma !== 1) return bo(`thoát mã ${ma}`);
  if (chuJson === null) return bo(`thoát ${ma} mà không ghi kết quả: ${chu.trim().slice(-600)}`);
  let kq;
  try { kq = JSON.parse(chuJson); } catch (loi) { return bo(`file kết quả không đọc được: ${loi.message}`); }
  if (!Array.isArray(kq?.loi) || !Array.isArray(kq.het) || !("hong" in kq)) return bo("file kết quả thiếu phần");
  if (kq.hong !== null) return bo(`ở chuỗi ${kq.hat}: ${kq.hong}`);
  if (ma === 0) return kq.loi.length ? bo("thoát 0 mà file kết quả có lỗi") : { ...kq, kieu: "xanh" };
  if (!kq.loi.length) return bo(`thoát 1 mà file kết quả không có lỗi nào: ${chu.trim().slice(-600)}`);
  if (!chu.includes(kq.loi[0].ke)) return bo("thoát 1 vì lý do khác lỗi trong file kết quả");
  return { ...kq, kieu: "do" };
}

/** Làm hỏng một file trong lúc `lam` chạy, rồi luôn trả lại nguyên văn. */
function voiLoiCai(file, cho, lam) {
  const goc = fs.readFileSync(file, "utf8"), chu = goc.replaceAll("\r\n", "\n");
  if (cho.some(([tim]) => chu.split(tim).length !== 2)) return null;
  try {
    fs.writeFileSync(file, cho.reduce((t, [tim, thay]) => t.replace(tim, () => thay), chu));
    return lam();
  } finally { fs.writeFileSync(file, goc); }
}

function chay(thuMuc, spawn, sach) {
  const goi = chayCon([path.join(thuMuc, "scripts/build-so-khach-pack.js")], { han: HAN_GOI, spawn });
  if (goi.hong || goi.ma !== 0) return { kieu: "hong", vi: `không dựng được gói trang: ${goi.hong ?? goi.chu.trim().slice(-600)}` };
  const ra = path.join(thuMuc, "ket-qua.json");
  fs.rmSync(ra, { force: true });
  const con = chayCon([path.join(__dirname, "chay.js"), "--nhanh", ...(sach ? ["--luot", "sach"] : []), "--goc", path.join(thuMuc, UNG_DUNG), "--json", ra], { han: HAN_NHANH, env: { ...process.env, NODE_PATH: thuVien() }, spawn });
  return ketLuan(con, fs.existsSync(ra) ? fs.readFileSync(ra, "utf8") : null);
}

/** `spawn`, `chep` chỉ để test thay tiến trình con và bản chép. */
function main(chon, { spawn = spawnSync, chep = chepWeb } = {}) {
  const la = chon.filter((ten) => !LOI_CAI.some((x) => x.ten === ten));
  if (la.length) throw new Error(`không có lỗi cài tên ${la.join(", ")}`);
  const thuMuc = chep(), dong = [];
  let hong = 0;
  try {
    const cai = LOI_CAI.filter(({ ten }) => !chon.length || chon.includes(ten));
    for (const sach of new Set(cai.map((x) => Boolean(x.sach)))) {
      const doiChung = chay(thuMuc, spawn, sach);
      if (doiChung.kieu === "hong") throw new Error(`bộ kiểm hỏng ngay ở đối chứng: ${doiChung.vi}`);
      if (doiChung.kieu === "do") throw new Error(`đối chứng đỏ, chưa cài lỗi nào mà đã có lỗi: ${doiChung.loi[0].ke}`);
      if (doiChung.het.length) throw new Error(`đối chứng không còn ra lỗi đã khai: ${doiChung.het.join("; ")}`);
      console.log(`đối chứng${sach ? " theo luật lượt sạch" : ""}: ${doiChung.lan} chuỗi, không lỗi nào ngoài các lỗi đã khai`);
    }
    for (const x of cai) {
      const batDau = Date.now(), kq = voiLoiCai(path.join(thuMuc, UNG_DUNG, x.file), x.sua ?? [[x.tim, x.thay]], () => chay(thuMuc, spawn, x.sach));
      const dung = kq?.kieu === "do" && kq.loi.find((l) => x.loai.includes(l.loai) && l.ke.includes(x.noi ?? ""));
      if (!dung) hong += 1;
      if (!kq) dong.push(`KHÔNG CÀI ĐƯỢC ${x.ten}: mã ${x.file} đã đổi, sửa lại chỗ cài`);
      else {
        const loi = dung || kq.loi?.[0], dau = dung ? "bắt được" : { hong: "BỘ KIỂM HỎNG ở", do: "SAI LÝ DO", xanh: "LỌT LƯỚI" }[kq.kieu];
        dong.push(`${dau} ${x.ten} (${x.nhom}: ${x.ke})${kq.vi ? `; ${kq.vi}` : loi ? `; chuỗi thứ ${kq.lan} (${kq.hat}), ${loi.loai} ${loi.ke}` : ""}; ${Math.round((Date.now() - batDau) / 1000)} giây`);
      }
      console.log(dong.at(-1));
    }
  } finally {
    // Trình duyệt của lượt vừa bị giết có khi còn giữ file một lúc: không xóa được thì nói ra, không để câu đó che mất lỗi thật.
    try { fs.rmSync(thuMuc, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (loi) { console.error(`Chưa xóa được thư mục tạm ${thuMuc}: ${loi.message}`); }
  }
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Lỗi cài sẵn\n\n${dong.map((d) => `- ${d}`).join("\n")}\n`);
  if (hong) process.exitCode = 1;
  return { hong, dong };
}

// Xin lượt test một lần ở đây, các tiến trình con thừa hưởng: để con tự xếp hàng thì giờ chờ máy bị tính vào hạn của nó.
if (require.main === module) require("../luot-test.js").takeTurn("trinh-duyet").then((tra) => { try { main(process.argv.slice(2)); } finally { tra(); } });
module.exports = { LOI_CAI, UNG_DUNG, chayCon, ketLuan, voiLoiCai, main };
