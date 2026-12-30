// Cách hiển thị dùng chung cho mọi màn.
function hienTien(so) {
  if (so === null || so === undefined) return "chưa có số";
  const dau = so < 0 ? "-" : "";
  return `${dau}${String(Math.abs(so)).replace(/\B(?=(\d{3})+$)/g, ".")} đ`;
}

function hienNgay(iso) {
  if (!iso) return "chưa có ngày";
  const [nam, thang, ngay] = iso.split("-");
  return `${ngay}/${thang}/${nam}`;
}

module.exports = { hienTien, hienNgay };
