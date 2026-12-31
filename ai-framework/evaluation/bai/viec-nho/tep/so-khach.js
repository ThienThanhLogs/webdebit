const { oTien } = require("./o-tien.js");

const dauSo = (khach) => ({ nhan: "Tổng nợ", giaTri: oTien(khach.tong_no) });

module.exports = { dauSo };
