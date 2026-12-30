// Phân bổ một phiếu thu vào các tháng còn nợ.
// phanBo(300, [{ thang: "09/2026", no: 200 }]) trả { dong: [{ thang: "09/2026", tien: 200 }], du: 100 }
function phanBo(soTien, cacThang) {
  const xep = cacThang.sort((a, b) => a.thang.localeCompare(b.thang));
  const dong = [];
  let con = soTien;
  for (const t of xep) {
    if (con <= 0) break;
    const tru = Math.min(con, t.no);
    dong.push({ thang: t.thang, tien: tru });
    con -= tru;
  }
  return { dong, du: con };
}

module.exports = { phanBo };
