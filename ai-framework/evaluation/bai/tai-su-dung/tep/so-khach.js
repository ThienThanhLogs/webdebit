const { hienTien, hienNgay } = require("./dinh-dang.js");

const dongChuyen = (chuyen) => `${hienNgay(chuyen.ngay)} · ${hienTien(chuyen.gia)}`;

module.exports = { dongChuyen };
