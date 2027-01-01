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

// tim → thay: một chỗ sửa; sua: nhiều chỗ, khi web chặn cùng một lỗi ở nhiều lớp. nhom: loại lỗi mà nó đại diện. loai: bộ kiểm phải đỏ vì một trong các loại lỗi này (to-giay.js), đỏ vì lý do khác thì không tính là bắt được. noi: chữ phải có trong câu lỗi, khi một loại lỗi có nhiều đường ra. sach: thử bằng các chuỗi và luật của lượt sạch.
// Nửa sau là các lỗi bộ kiểm bản đầu bỏ lọt hoặc chỉ bắt nhờ may, tìm ra khi nghiệm thu (specs/kiem-nhap-lieu.md).
const LOI_CAI = [
  { ten: "sai-o", nhom: "sai ô", loai: ["SAI-O"], file: "so-khach-v7-con-tro.js", ke: "Enter nhảy hai hàng thay vì một",
    tim: "row: step(rows, from, 'enter', todo) });", thay: "row: step(rows, { ...from, row: step(rows, from, 'enter', todo) }, 'enter', todo) });" },
  { ten: "mat-so", nhom: "mất số", loai: ["MAT-IM"], file: "so-khach-v7-edit-ui.js", ke: "bấm chuột ra ngoài ô thì số vừa gõ không được lưu",
    tim: "if (document.hasFocus() && editable.contains(input)) commit({ leaving: true, down: false });", thay: "if (document.hasFocus() && editable.contains(input)) { state = 'done'; editable.innerHTML = original; }" },
  { ten: "de-nhap", nhom: "ghi đè số đang gõ", loai: ["SO-LA", "MAT-IM", "SAI-O"], file: "so-khach-v7-ui.js", ke: "bản sổ mới về là vẽ lại ngay, kể cả lúc đang gõ dở (web chặn ở hai chỗ, phá cả hai)",
    sua: [["if (typingBox(asked) || ctx.midNumber()) { snapshot = data; paintWhenFree(); return true; }", ""],
      ["if (typing) paintWait = setTimeout(paintWhenFree, 300); else redraw();", "redraw(typing);"]] },
  { ten: "phan-hoi-cu", nhom: "phản hồi cũ", loai: ["MAN-LUI"], file: "so-khach-v7-api.js", ke: "lượt đọc cũ về sau vẫn được nhận",
    tim: "if (snapshot && (generation < readInstalled || (snapshot.customer_id === next.customer_id && next.version < Math.max(snapshot.version, confirmed.version)))) return snapshot;", thay: "" },
  { ten: "bao-luu-sai", nhom: "báo lưu sai", loai: ["MAT-IM", "BAO-DA-LUU"], file: "so-khach-v7-api.js", ke: "máy chủ từ chối mà trang coi như đã lưu",
    tim: "if (!response.ok && result?.error !== 'NO_CHANGE') {\n            const refused", thay: "if (false) {\n            const refused" },
  { ten: "bao-chua-luu-sai", nhom: "báo lưu sai", loai: ["BAO-SAI"], file: "so-khach-v7-api.js", ke: "đã lưu xong mà trang vẫn báo chưa lưu",
    tim: "          savedNow(item);\n", thay: "          notSaved(item, [], stale);\n" },
  { ten: "de-nguoi-khac", nhom: "đè số người khác", loai: ["DE-NGUOI-KHAC"], file: "so-khach-v7-api.js", ke: "sổ vừa đổi thì tự lấy phiên bản mới rồi gửi lại, không hỏi ai",
    tim: "          if (unclearText || full) { lostLink(unclearText || stillBusy); return; }\n",
    thay: "          if (unclearText || full) { lostLink(unclearText || stillBusy); return; }\n          if (result?.error === 'STALE_LEDGER') { pending = null; await read({ gentle: true }); run.version = confirmed.version; continue; }\n" },
  { ten: "ghi-hai-lan", nhom: "ghi hai lần", loai: ["GHI-HAI-LAN"], file: "so-khach-v7-api.js", ke: "Thử lại gửi như một lệnh mới nên một khoản phí ghi hai lần",
    tim: "headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });\n          const result = await response.json();",
    thay: "headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sent.unsure ? { ...body, idempotency_key: key(), expected_version: body.expected_version + 1 } : body) });\n          const result = await response.json();" },
  { ten: "roi-phu-phi", nhom: "mất số", loai: ["XOA-LA"], file: "so-khach-v7-edit-ui.js", ke: "lệnh giá không mang theo phụ phí nên phụ phí của chuyến bị xóa",
    tim: "other_fee_vnd: field === 'other_fee_vnd' ? value : now.other_fee_vnd }, `Đơn giá", thay: "other_fee_vnd: field === 'other_fee_vnd' ? value : null }, `Đơn giá" },
  { ten: "phi-sai-loai", nhom: "sai ô", loai: ["SAI-O"], file: "so-khach-v7-fee-ui.js", ke: "phụ phí gõ ở cột Neo ghi thành loại phí khác",
    tim: "fields = !domestic ? { target: info.payload, fee_type_id: Number(type), amount_vnd: sent }", thay: "fields = !domestic ? { target: info.payload, fee_type_id: Number(type) === 1 ? 2 : Number(type), amount_vnd: sent }" },
  { ten: "dan-dem-sai", nhom: "báo lưu sai", loai: ["BAO-DA-LUU"], file: "so-khach-v7-api.js", ke: "lượt dán dừng giữa chừng mà câu báo đếm thừa một số",
    tim: "`Ghi được ${run.index}/${total}", thay: "`Ghi được ${run.index + 1}/${total}" },
  { ten: "noi-da-luu", nhom: "báo lưu sai", loai: ["BAO-DA-LUU"], file: "so-khach-v7-api.js", ke: "số bị từ chối mà câu báo nói Đã lưu",
    sua: [["map(why => `Chưa lưu ${listed", "map(why => `Đã lưu ${listed"],
      ["dropped.length ? `Chưa lưu ${listed(dropped)}: nhập lại ${dropped.length > 1 ? 'các ô' : 'ô'} đó.`", "dropped.length ? `Đã lưu ${listed(dropped)}.`"]] },
  { ten: "esc-van-ghi", nhom: "ghi số đã bỏ", loai: ["GHI-SO-BO"], file: "so-khach-v7-edit-ui.js", ke: "nhấn Esc ở ô giá mà số gõ dở vẫn được ghi",
    tim: "if (keyEvent.key === 'Escape') { state = 'done'; editable.innerHTML = original; editable.focus(); return; }", thay: "if (keyEvent.key === 'Escape') { commit({ leaving: true, down: false }); editable.focus(); return; }" },
  { ten: "gui-de", nhom: "đè số người khác", loai: ["DE-NGUOI-KHAC"], file: "so-khach-v7-api.js", ke: "ô đang chờ tới lượt không còn được so với sổ mới trước khi gửi",
    tim: "const unchanged = ({ intent, seen, behind }) => {", thay: "const unchanged = ({ intent, seen, behind }) => { return true;" },
  { ten: "xoa-de", nhom: "đè số người khác", loai: ["DE-NGUOI-KHAC"], file: "so-khach-v7-api.js", ke: "lệnh xóa phụ phí đang chờ tới lượt thì xóa luôn số người khác vừa ghi vào ô đó",
    tim: "const unchanged = ({ intent, seen, behind }) => {", thay: "const unchanged = ({ intent, seen, behind }) => { if (intent.amount_vnd === null) return true;" },
  { ten: "phi-kem-cu", nhom: "mất số", loai: ["XOA-LA"], file: "so-khach-v7-api.js", ke: "giá chờ sau một lệnh khác gửi kèm phụ phí cũ nên xóa khoản phí vừa ghi",
    tim: "const carried = blocked() ? carriedBy(path, intent) : null;", thay: "const carried = null;" },
  { ten: "xoa-khong-xoa", nhom: "mất số", loai: ["XOA-ROI"], file: "so-khach-v7-fee-ui.js", ke: "xóa trắng phụ phí rồi Enter: ô trống mà lệnh không được gửi",
    tim: "try { queueOwn(info, td.dataset.feeType, amount); }", thay: "if (amount === null) { td.textContent = ''; if (!leaving) down(); return; }\n      try { queueOwn(info, td.dataset.feeType, amount); }" },
  { ten: "cho-xoa-gianh-con-tro", nhom: "sai ô", loai: ["SAI-O", "MAT-IM", "SO-CU-DE-MOI"], file: "so-khach-v7-fee-ui.js", ke: "xóa trắng phụ phí rồi bấm ô giá: ô phí vừa rời lấy lại con trỏ, giá gõ tiếp rơi vào đó",
    tim: "ctx.feeHold(td, asked, amount); if (!leaving) down(); return; }", thay: "ctx.feeHold(td, asked, amount); if (!leaving) down(); else setTimeout(() => td.focus()); return; }" },
  { ten: "doi-chu-so", nhom: "sai số", loai: ["MAT-IM", "SO-LA"], file: "so-khach-v7-edit-ui.js", ke: "chữ số đầu bị gõ đôi, giá thành gấp mười nên trang giữ lại chờ hỏi",
    tim: "input.value = event.key;\n", thay: "input.value = event.key + event.key;\n" },
  { ten: "roi-hang-doi", nhom: "mất số", loai: ["MAT-IM"], file: "so-khach-v7-api.js", ke: "mất câu trả lời thì các số gõ sau rơi mà màn không nói",
    tim: "if (unclearText || full) { lostLink(unclearText || stillBusy); return; }", thay: "if (unclearText || full) { run.items.length = run.index + 1; lostLink(unclearText || stillBusy); return; }" },
  { ten: "hien-sai", nhom: "màn khác sổ", loai: ["MAN-KHAC-SO"], file: "so-khach-v7-trips-ui.js", ke: "một chuyến không ai gõ mà ô giá hiện số khác sổ",
    tim: "${hint || priceText}</td>`", thay: "${hint || (trip.id === 15 ? '49.000.000' : priceText)}</td>`" },
  { ten: "treo", nhom: "trang không hết việc", loai: ["TREO"], file: "so-khach-v7-api.js", ke: "lưu xong mà trang vẫn tính là còn việc đang chạy",
    tim: "          savedNow(item);\n", thay: "          savedNow(item);\n          track(new Promise(() => {}));\n" },
  { ten: "ket-thu-lai", nhom: "trang không hết việc", loai: ["TREO"], noi: "Thử lại", file: "so-khach-v7-api.js", ke: "mất mạng một lần, số đã lưu xong mà dòng Thử lại không tắt, bấm cũng không ăn thua",
    sua: [["if (unclearText || full) { lostLink(unclearText || stillBusy); return; }", "if (unclearText || full) { item.mat = true; lostLink(unclearText || stillBusy); return; }"],
      ["          savedNow(item);\n", "          savedNow(item);\n          if (item.mat) window.__ket = true;\n"],
      ["hasPending: () => !!series ||", "hasPending: () => window.__ket || !!series ||"]] },
  { ten: "nut-chuyen-tat", nhom: "không bấm được", loai: ["HUT"], noi: "đổi ngày", file: "so-khach-v7-edit-ui.js", ke: "nút Chuyển của câu hỏi đổi tháng không bấm được: phải báo chưa kiểm đủ, không được xanh",
    tim: '<button type="button" class="move-yes" tabindex="-1">Chuyển sang tháng', thay: '<button type="button" class="move-yes" disabled tabindex="-1">Chuyển sang tháng' },
  { ten: "loi-hen-gio", nhom: "trang tự ném lỗi", loai: ["TRANG-LOI"], file: "so-khach-v7-ui.js", ke: "trang ném lỗi trong một hẹn giờ",
    tim: "changeTimer = setTimeout(applyChange, 300);", thay: "changeTimer = setTimeout(() => { throw Error('hỏng trong hẹn giờ'); }, 300);" },
  { ten: "tra-lai-im", nhom: "mất số", loai: ["MAT-IM"], file: "so-khach-v7-api.js", ke: "bấm Chuyển ngày hay dán lúc thao tác trước chưa xong: bị trả lại mà không vào danh sách Chưa lưu",
    tim: "if (!agreed || busy) unsent(!agreed);", thay: "if (!agreed) unsent(true);" },
  { ten: "bo-lenh-khong-ten", nhom: "mất số", loai: ["NEU-LENH", "SO-CU-DE-MOI"], file: "so-khach-v7-api.js", ke: "sổ vừa đổi nên lệnh đang chờ bị bỏ mà không nêu ngày nào chưa lưu",
    tim: "if (!agreed || busy) unsent(!agreed);", thay: "if (agreed && busy) unsent(false);" },
  // `sach`: màn báo tử tế nên luật chung cho qua; chỉ lượt sạch, nơi không ai khác sửa gì, mới biết là vô cớ.
  { ten: "tu-choi-vo-co", nhom: "từ chối vô cớ", loai: ["TU-CHOI-VO-CO"], sach: true, file: "so-khach-v7-api.js", ke: "số thứ hai trong hàng đợi bị bỏ dù không ai sửa gì, màn báo Chưa lưu",
    tim: "          const item = run.items[run.index];\n          pending ??=", thay: "          const item = run.items[run.index];\n          if (run.index === 1 && !pending) { run.items.splice(1, 1); notSaved(item, [], 'Không lưu được thao tác.'); backToConfirmed(); onNotice(told()); item.resolve({ status: 'error' }); continue; }\n          pending ??=" },
  { ten: "thu-lai-vo-co", nhom: "từ chối vô cớ", loai: ["THU-LAI-VO-CO"], sach: true, file: "so-khach-v7-api.js", ke: "lệnh đã lưu xong mà trang vẫn đòi bấm Thử lại",
    tim: "          if (unclearText || full) { lostLink(unclearText || stillBusy); return; }\n", thay: "          if (unclearText || full || response.ok && !item.hoi) { item.hoi = true; lostLink(unclearText || stillBusy); return; }\n" },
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
