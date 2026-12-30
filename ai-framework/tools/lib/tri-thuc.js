// Kho tri thức: mỗi mục một file Markdown trong knowledge/<phạm vi>/, phần đầu file là các dòng "khóa: giá trị".
const fs = require("node:fs");
const path = require("node:path");
const { timNhayCam } = require("./nhay-cam.js");

const LOAI = ["su-that", "so-thich", "bai-hoc", "quan-sat"];
const TRANG_THAI = ["hieu-luc", "de-xuat", "het-hieu-luc"];
const BAT_BUOC = ["id", "tieu-de", "loai", "pham-vi", "trang-thai", "ngay", "nguon", "tu-khoa"];
// Nguồn riêng tư: phải ghi ai cho phép, chỉ giữ tham chiếu, và chỉ được là quan sát.
const NGUON_RIENG = /^(lich-su|trao-doi|chung-tu):/;
// Loại nguồn hoặc tên dự án, rồi tới tham chiếu: chu-du-an:2026-12-29, webdebit:docs/x.md, lich-su:...
const NGUON = /^[a-z0-9-]+:\S/;
const TOI_DA_TU = 180;

const tachDanhSach = (text) => (text || "").split(",").map((x) => x.trim()).filter(Boolean);

function laNgay(text) {
  const ngay = new Date(`${text}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(ngay.getTime()) && ngay.toISOString().slice(0, 10) === text;
}

function docMuc(tep, text) {
  const khop = text.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!khop) return { tep, truong: {}, noiDung: text, loi: "thiếu phần đầu ---" };
  const truong = {};
  for (const dong of khop[1].split("\n")) {
    const m = dong.match(/^([a-z-]+):\s*(.*)$/);
    if (m) truong[m[1]] = m[2].trim();
  }
  return { tep, truong, noiDung: khop[2].trim() };
}

function docKho(goc) {
  const kho = path.join(goc, "knowledge");
  if (!fs.existsSync(kho)) return [];
  return fs.readdirSync(kho, { recursive: true })
    .map(String).filter((ten) => ten.endsWith(".md")).sort()
    .map((ten) => docMuc(ten.split(path.sep).join("/"), fs.readFileSync(path.join(kho, ten), "utf8")));
}

const boDau = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const tachTu = (text) => boDau(text).split(/[^a-z0-9]+/).filter((tu) => tu.length > 1);

function giongNhau(a, b) {
  const x = new Set(tachTu(a.noiDung));
  const y = new Set(tachTu(b.noiDung));
  const chung = [...x].filter((tu) => y.has(tu)).length;
  return chung / (x.size + y.size - chung || 1);
}

function kiemKho(kho, homNay) {
  const loi = [];
  const nhac = [];
  const theoId = new Map();
  for (const muc of kho) {
    const t = muc.truong;
    const bao = (text) => loi.push(`knowledge/${muc.tep}: ${text}`);
    if (muc.loi) { bao(muc.loi); continue; }
    for (const khoa of BAT_BUOC) if (!t[khoa]) bao(`thiếu "${khoa}"`);
    if (theoId.has(t.id)) bao(`trùng id "${t.id}" với ${theoId.get(t.id).tep}`);
    theoId.set(t.id, muc);
    if (t.loai && !LOAI.includes(t.loai)) bao(`loai "${t.loai}" không hợp lệ (${LOAI.join(", ")})`);
    if (t["trang-thai"] && !TRANG_THAI.includes(t["trang-thai"])) bao(`trang-thai "${t["trang-thai"]}" không hợp lệ (${TRANG_THAI.join(", ")})`);
    if (t.ngay && !laNgay(t.ngay)) bao("ngay phải là YYYY-MM-DD");
    if (t.ngay && t.ngay > homNay) bao("ngay ở tương lai");
    if (t["pham-vi"] && muc.tep.split("/")[0] !== t["pham-vi"]) bao(`pham-vi "${t["pham-vi"]}" không khớp thư mục`);
    for (const nguon of tachDanhSach(t.nguon)) {
      if (!NGUON.test(nguon)) bao(`nguồn "${nguon}" sai mẫu`);
      if (NGUON_RIENG.test(nguon)) {
        if (t.loai !== "quan-sat") bao("nguồn lịch sử, trao đổi, chứng từ chỉ được là quan-sat, không thành luật");
        if (!t["cho-phep"]) bao('nguồn riêng tư cần "cho-phep: <ai, ngày>"');
      }
    }
    if (t["kiem-lai"] && !laNgay(t["kiem-lai"])) bao("kiem-lai phải là YYYY-MM-DD");
    else if (t["kiem-lai"] && t["kiem-lai"] <= homNay && t["trang-thai"] !== "het-hieu-luc") nhac.push(`${t.id}: tới hẹn kiểm lại ${t["kiem-lai"]}`);
    const soTu = muc.noiDung.split(/\s+/).filter(Boolean).length;
    if (soTu > TOI_DA_TU) bao(`${soTu} từ, tối đa ${TOI_DA_TU}: rút gọn hoặc trỏ tới nguồn`);
    for (const x of timNhayCam(muc.noiDung + "\n" + Object.values(t).join("\n"))) bao(`có thể có ${x.ten}, lọc trước khi ghi`);
  }
  for (const muc of kho) {
    for (const cu of tachDanhSach(muc.truong["thay-the"])) {
      const mucCu = theoId.get(cu);
      if (cu === muc.truong.id) loi.push(`knowledge/${muc.tep}: tự thay thế chính mình`);
      else if (!mucCu) loi.push(`knowledge/${muc.tep}: thay-the "${cu}" không tồn tại`);
      else if (muc.truong["trang-thai"] === "hieu-luc" && mucCu.truong["trang-thai"] !== "het-hieu-luc") {
        loi.push(`knowledge/${mucCu.tep}: đã bị "${muc.truong.id}" thay, phải đổi thành het-hieu-luc`);
      }
    }
  }
  const conDung = kho.filter((m) => !m.loi && m.truong["trang-thai"] !== "het-hieu-luc");
  conDung.forEach((a, i) => conDung.slice(i + 1).forEach((b) => {
    if (boDau(a.truong["tieu-de"] || "") === boDau(b.truong["tieu-de"] || "") || giongNhau(a, b) >= 0.8) {
      loi.push(`knowledge/${a.tep} và ${b.tep}: nội dung trùng, gộp lại hoặc dùng thay-the`);
    }
  }));
  return { loi, nhac };
}

// Chỉ trả mục còn hiệu lực, của phạm vi chung và đúng dự án đang hỏi. Mục dự án khác không bao giờ lẫn vào.
function timMuc(kho, cauHoi, { duAn, tatCa = false, toiDa = 3 } = {}) {
  const tuKhoa = [...new Set(tachTu(cauHoi))];
  if (!tuKhoa.length) return [];
  return kho
    .filter((m) => !m.loi && (m.truong["pham-vi"] === "chung" || m.truong["pham-vi"] === duAn))
    .filter((m) => tatCa || m.truong["trang-thai"] === "hieu-luc")
    .map((m) => {
      const manh = new Set(tachTu(`${m.truong["tu-khoa"]} ${m.truong["tieu-de"]} ${m.truong.id}`));
      const yeu = new Set(tachTu(m.noiDung));
      const trungManh = tuKhoa.filter((tu) => manh.has(tu)).length;
      const trung = tuKhoa.filter((tu) => manh.has(tu) || yeu.has(tu)).length;
      // Âm tiết tiếng Việt trùng nhau rất dễ: chỉ trùng ở thân bài thì phải trùng đủ mọi từ.
      return { muc: m, diem: trungManh * 3 + trung, du: trung === tuKhoa.length || (trungManh > 0 && trung * 2 >= tuKhoa.length) };
    })
    .filter((x) => x.du)
    .sort((a, b) => b.diem - a.diem || (a.muc.truong.ngay < b.muc.truong.ngay ? 1 : -1))
    .slice(0, toiDa)
    .map((x) => x.muc);
}

module.exports = { docKho, docMuc, kiemKho, timMuc, laNgay, TRANG_THAI };
