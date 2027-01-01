/* Ô và "số đã thấy" của lõi nhập liệu (NHAP-LIEU-01): các hàm thuần không cần trạng thái, so-khach-v7-loi-nhap.js dùng. Ô là { row, col }, xem đầu file đó. */
const SoKhachV7LoiO = (() => {
  'use strict';
  const DUNG = 'DUNG';   // ô dừng: đã qua hàng cuối
  const khoa = o => `${o.row}|${o.col}`;
  const soTien = text => /^-?\d+$/.test(text);
  const giaTri = saw => (saw.state === 'value' ? saw.vnd ?? saw.text : null);
  // Người gọi không đưa hàm đọc chữ thì chữ trong ô đã là số chuẩn hóa.
  const docSan = (text, cell) => (cell.col === 'date' || soTien(text) ? { value: text } : { error: 'INVALID_AMOUNT' });
  // Đoạn hàng giữa a và b (DUNG: qua hàng cuối). null khi một đầu không còn.
  const doan = (ds, a, b) => {
    const i = a === DUNG ? ds.length : ds.indexOf(a), j = b === DUNG ? ds.length : ds.indexOf(b);
    return i < 0 || j < 0 ? null : ds.slice(Math.min(i, j), Math.max(i, j) + 1).join(' ');
  };
  // Đơn giá và phụ phí làm Thành tiền của dòng sổ gốc đổi; ngày và nội địa thì không.
  const lamThanhTien = col => col === 'price' || col.startsWith('line:') || (col.startsWith('fee:') && col !== 'fee:domestic');
  // Hai số cùng một chỗ. Khoản cộng thêm thì chỗ đó là tổng của loại phí ở dòng đó, không phải cả ô Khác.
  const cungO = (a, b) => a.addr.row === b.addr.row && (a.op === 'add' || b.op === 'add' ? a.op === b.op && a.loai === b.loai : a.addr.col === b.addr.col);
  // Ô mà "số đã thấy" của lệnh nói tới.
  const oDaThay = c => (c.op === 'add' ? { row: c.addr.row, col: `fee:${c.loai}` } : c.addr);
  // Đơn giá, ngày, nội địa là cột của dòng: chưa có số là 'null'. Phụ phí là khoản: chưa có là 'missing'.
  const COT_CUA_DONG = ['price', 'date', 'fee:domestic'];
  // Ghi chú đi theo số tới mọi chỗ số đó tới: lệnh, câu chưa lưu, khay, ô đang mở.
  const kemGhiChu = note => (note === undefined ? {} : { note });

  function diaChi(book, { row, col }) {
    const at = row.indexOf(':'), id = row.slice(at + 1);
    return { book, row: { kind: at < 0 ? 'trip' : row.slice(0, at), id: /^\d+$/.test(id) ? Number(id) : id }, col };
  }
  function chupThang(thang) {
    if (!(thang instanceof Map)) throw Error('Thiếu thang: tháng của mọi dòng trong sổ (Map dòng → YYYY-MM).');
    return new Map(thang);
  }
  // Số người gõ đang thấy ở ô. Chưa có khoản, chưa có số và '0' là ba thứ khác nhau.
  function thanhDaThay(o, value) {
    if (value === null) return { state: COT_CUA_DONG.includes(o.col) ? 'null' : 'missing' };
    return { state: 'value', [o.col === 'date' ? 'text' : 'vnd']: value };
  }

  // Số ở khay chỉ tự vào ô cùng loại với cột nó được gõ: giá không rơi vào ô phí, phí không rơi vào ô giá. Cột khác (Khác, chữ) hay chưa biết thì không xét.
  const loaiCot = col => (col === 'price' ? 'gia' : /^(domestic$|fee|line:)/.test(col ?? '') ? 'phi' : null);
  const cungLoai = (a, b) => !loaiCot(a) || !loaiCot(b) || loaiCot(a) === loaiCot(b);

  return { DUNG, khoa, soTien, giaTri, docSan, doan, lamThanhTien, cungO, oDaThay, cungLoai, kemGhiChu, diaChi, chupThang, thanhDaThay };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SoKhachV7LoiO;
