const { oTien } = require("./o-tien.js");

function dongTong(thang) {
  return [
    { khoa: "so_chuyen", nhan: "Số chuyến", giaTri: String(thang.so_chuyen) },
    { khoa: "tong_no", nhan: "Tổng nợ", giaTri: oTien(thang.tong_no) },
  ];
}

module.exports = { dongTong };
