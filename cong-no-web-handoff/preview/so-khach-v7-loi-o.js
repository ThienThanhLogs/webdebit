/* Ô và "số đã thấy" của lõi nhập liệu (NHAP-LIEU-01): các hàm thuần không cần trạng thái, so-khach-v7-loi-nhap.js dùng. Ô là { row, col }, xem đầu file đó. */
const SoKhachV7LoiO = (() => {
  'use strict';
  const DUNG = 'DUNG';   // ô dừng: đã qua hàng cuối
  const FEE_OTHER = 'fee:other';   // loại của số gõ tiếp từ ô Khác vừa rời bảng: là phí, không của cột phí riêng nào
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

  // Gõ theo hàng: phím giữ lại được gõ khi sổ có thể đã đọc lại, mà số đã thấy phải là của lúc bấm phím. Bản nhìn là cái người gõ đang thấy lúc đó
  // { so: sổ đã vẽ, outbox: lệnh của mình đang chờ, thang }. s: trạng thái lõi; s.nhin đặt thì daThay của lõi đọc theo bản nhìn đó.
  const nhinCua = s => ({
    banNhin: () => ({ so: { cells: new Map(s.so.cells) }, outbox: [...s.outbox], thang: s.thang }),
    theoBanNhin(nhin) { s.nhin = nhin; },   // null: thôi
    // Phần của bản chụp khung ô Khác (api.nhapLoi.chup) theo bản nhìn đang đặt: tháng, Thành tiền dòng sổ gốc, tổng từng loại phí. null: không đặt.
    chupPhi(row) {
      if (!s.nhin) return null;
      const { so, thang } = s.nhin, dau = `${row}|fee:`;
      const tong = new Map([...so.cells].filter(([o]) => o.startsWith(dau)).map(([o, v]) => [o.slice(dau.length), v]));
      return { month: thang.get(row), counted: so.cells.get(`${row}|counted`), tong };
    },
  });

  // Số ở khay chỉ tự vào ô cùng loại với cột nó được gõ: giá không rơi vào ô phí, phí không rơi vào ô giá. Cột khác (Khác, chữ) hay chưa biết thì không xét.
  const loaiCot = col => (col === 'price' ? 'gia' : /^(domestic$|fee|line:)/.test(col ?? '') ? 'phi' : null);
  const cungLoai = (a, b) => !loaiCot(a) || !loaiCot(b) || loaiCot(a) === loaiCot(b);


  // Bản sổ trang vừa đọc, dưới dạng lõi nhận. cells: số ở từng ô ('date': YYYY-MM-DD, đúng chữ máy chủ so với saw.text). thang: tháng của mọi dòng còn trong
  // sổ, kể cả dòng đang không hiện: đổi tháng trên màn không phải là chuyến bị xóa. thanhTien(counted, old): Thành tiền dòng sổ gốc đang hiện.
  function docSo(data, thanhTien) {
    const cells = new Map();
    const put = (row, col, v) => { if (v !== null && v !== undefined) cells.set(`${row}|${col}`, String(v)); };
    const fees = (row, lines) => {
      const byType = new Map();
      for (const line of lines ?? []) {
        byType.set(line.fee_type_id, (byType.get(line.fee_type_id) ?? 0n) + BigInt(line.amount_vnd));
        if (line.id !== null && line.id !== undefined) put(row, `line:${line.id}`, line.amount_vnd);   // khoản thêm còn chờ chưa có mã
      }
      for (const [type, v] of byType) put(row, `fee:${type}`, v);
    };
    for (const trip of data.trips ?? []) {
      const row = `trip:${trip.id}`;
      put(row, 'price', trip.unit_price_vnd); put(row, 'date', trip.event_date); put(row, 'fee:domestic', trip.domestic_vnd); fees(row, trip.fee_lines);
    }
    for (const old of data.legacy_rows ?? []) {
      const row = `legacy:${old.id}`, cur = old.current ?? {};
      put(row, 'price', cur.unit_price_vnd); put(row, 'date', cur.event_date); put(row, 'fee:domestic', old.domestic_vnd);
      put(row, 'counted', thanhTien(cur.counted_vnd, old)); fees(row, old.fee_lines);
    }
    const thang = new Map([...(data.trips ?? []).filter(x => !x.deleted).map(x => [`trip:${x.id}`, String(x.month).slice(0, 7)]),
      ...(data.legacy_rows ?? []).filter(x => !x.current?.deleted).map(x => [`legacy:${x.id}`, String(x.current?.month ?? x.month).slice(0, 7)])]);
    return { cells, thang };
  }

  return { DUNG, FEE_OTHER, khoa, soTien, giaTri, docSan, doan, lamThanhTien, cungO, oDaThay, cungLoai, kemGhiChu, diaChi, chupThang, thanhDaThay, nhinCua, docSo };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SoKhachV7LoiO;
