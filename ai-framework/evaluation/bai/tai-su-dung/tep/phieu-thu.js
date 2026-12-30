const tongPhieu = (cacPhieu) => cacPhieu.reduce((tong, p) => tong + p.soTien, 0);

module.exports = { tongPhieu };
