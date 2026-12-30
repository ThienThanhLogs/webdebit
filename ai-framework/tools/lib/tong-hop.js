// Sổ kết quả chấm và phản hồi (JSONL), cùng cách gom để tìm lỗi lặp. Chỉ đề xuất, không tự sửa gì.
const fs = require("node:fs");
const path = require("node:path");
const { timNhayCam } = require("./nhay-cam.js");

const THE = ["lam-lai", "sai-y", "sai-tien", "thieu-kiem", "vuot-pham-vi", "trung-ma", "dai-dong", "tot"];
const LAP_TU = 2;
const MAU_NHO = 5;

function ghiDong(tep, dong) {
  const chu = JSON.stringify(dong);
  const nhay = timNhayCam(chu);
  if (nhay.length) throw new Error(`có thể có ${nhay[0].ten}, lọc rồi ghi lại`);
  fs.mkdirSync(path.dirname(tep), { recursive: true });
  fs.appendFileSync(tep, `${chu}\n`);
}

function docDong(tep) {
  if (!fs.existsSync(tep)) return [];
  return fs.readFileSync(tep, "utf8").split(/\r?\n/).filter(Boolean).map((d, i) => {
    try { return JSON.parse(d); } catch { throw new Error(`${tep}:${i + 1} không phải JSON`); }
  });
}

const nhom = (ds, khoa) => ds.reduce((m, x) => m.set(khoa(x), [...(m.get(khoa(x)) || []), x]), new Map());

function trungVi(ds) {
  const x = ds.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!x.length) return null;
  const giua = Math.floor(x.length / 2);
  return x.length % 2 ? x[giua] : (x[giua - 1] + x[giua]) / 2;
}

const tiLe = (ds) => `${ds.filter((x) => x.dat).length}/${ds.length} đạt${ds.length < MAU_NHO ? " (mẫu nhỏ)" : ""}`;

function tongHop(ketQua, phanHoi, { moc } = {}) {
  const ra = [];
  const deXuat = [];
  if (!ketQua.length && !phanHoi.length) return { dong: ["Chưa có kết quả hay phản hồi nào."], deXuat };

  // Số đo thật và fixture luôn đứng riêng.
  for (const [nhan, theoNhan] of nhom(ketQua, (x) => x.nhan)) {
    ra.push(`Benchmark, ${nhan === "that" ? "SỐ ĐO THẬT" : "FIXTURE, không nói gì về AI thật"}:`);
    for (const [ai, luot] of nhom(theoNhan, (x) => `${x.ai} ${x.model || ""}`.trim())) {
      const so = [["phút", "phut"], ["token", "token"], ["lần làm lại", "lamLai"]]
        .map(([ten, khoa]) => [ten, trungVi(luot.map((x) => x[khoa]))]).filter(([, n]) => n !== null).map(([ten, n]) => `${ten} giữa ${n}`);
      ra.push(`  ${ai}: ${[tiLe(luot), ...so].join(", ")}`);
      for (const [bai, l] of nhom(luot, (x) => x.bai)) {
        ra.push(`    ${bai}: ${tiLe(l)}`);
        if (nhom(l, (x) => x.de).size > 1) ra.push("      đề đã đổi giữa các lượt, không so trực tiếp");
      }
      if (moc) {
        const t = new Date(moc).getTime();
        // Chỉ so những bài có ở cả hai phía với cùng mã đề, để tỷ lệ không đổi chỉ vì đổi bài.
        const khoa = (x) => `${x.bai}/${x.de}`;
        const truoc = luot.filter((x) => new Date(x.luc).getTime() < t);
        const sau = luot.filter((x) => new Date(x.luc).getTime() >= t);
        const chung = (a, b) => a.filter((x) => b.some((y) => khoa(y) === khoa(x)));
        const [a, b] = [chung(truoc, sau), chung(sau, truoc)];
        ra.push(a.length ? `    trước ${moc}: ${tiLe(a)}; từ ${moc}: ${tiLe(b)} (cùng bài, cùng đề)` : `    ${moc}: chưa có cùng bài ở cả hai phía để so`);
      }
    }
    if (nhan !== "that") continue;
    const hong = theoNhan.flatMap((x) => x.kiem.filter((k) => !k.dat).map((k) => ({ ai: x.ai, bai: x.bai, ma: k.ma })));
    for (const [khoa, ds] of nhom(hong, (x) => `${x.bai} / ${x.ma}`)) {
      if (ds.length >= LAP_TU) deXuat.push(`"${khoa}" hỏng ${ds.length} lần (${[...new Set(ds.map((x) => x.ai))].join(", ")}): đọc các lượt đó, tìm nguyên nhân chung.`);
    }
  }

  if (phanHoi.length) {
    ra.push("Phản hồi khi làm việc thật:");
    for (const [the, ds] of nhom(phanHoi, (x) => x.the)) {
      const t = moc && new Date(moc).getTime();
      const tach = moc ? ` (trước ${moc}: ${ds.filter((x) => new Date(x.luc).getTime() < t).length}, từ đó: ${ds.filter((x) => new Date(x.luc).getTime() >= t).length}; chưa chia theo số việc)` : "";
      ra.push(`  ${the}: ${ds.length}${tach}`);
      if (the !== "tot" && ds.length >= LAP_TU) {
        deXuat.push(`"${the}" lặp ${ds.length} lần ở ${[...new Set(ds.map((x) => x.duAn))].join(", ")}: ${ds.slice(-3).map((x) => x.ghi).join(" | ")}`);
      }
    }
  }
  return { dong: ra, deXuat };
}

module.exports = { THE, ghiDong, docDong, tongHop };
