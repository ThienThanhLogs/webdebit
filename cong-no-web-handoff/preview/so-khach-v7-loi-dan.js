/* Dán vào lõi nhập liệu (so-khach-v7-loi-nhap.js): một khối dán từ ô đang chọn, hay từng cặp ô–số của bảng dán. Hàm thuần như lõi. */
const SoKhachV7LoiDan = (() => {
  'use strict';
  const Move = typeof SoKhachV7ConTro === 'undefined' ? require('./so-khach-v7-con-tro.js') : SoKhachV7ConTro;
  const { DUNG, khoa, soTien } = typeof SoKhachV7LoiO === 'undefined' ? require('./so-khach-v7-loi-o.js') : SoKhachV7LoiO;

  // s và các hàm truyền vào là của lõi. Trả các ý định paste, pasteAt để gắn vào on.
  function tao(s, { neu, catKhay, traKhay, vaoKhay, veKhay, danhDau, chot, chonO, nhanSo, duoi, xep, daThay, choO, bang, soTrongSo }) {
    // Trước mỗi lượt dán: số đang gõ xong (chữ sai thì ô còn mở), thôi lượt dừng và lượt ghé.
    function truocDan() {
      catKhay();
      if (s.draft?.khay) traKhay();
      if (!chot(true)) { s.mo.set(khoa(s.draft.addr), s.draft); s.draft = null; }
      s.cho = s.ve = s.mocCho = null;
    }

    // Dán vào đúng các ô này. after: ô ngay dưới cột vừa dán, null khi ghép theo số container (Move.pasted); du: số còn thừa dưới hàng cuối. Ô null là hàng
    // không còn chắc: số đó vào khay. Số đã thấy chụp lúc gọi; số đang chờ hỏi ở ô được dán thì bị thay, không hỏi. Trả mã các lệnh.
    function pasteAt(pairs, { after = null, du = [] } = {}) {
      truocDan();
      const daDan = [], ids = [], cot = pairs.find(([a]) => a)?.[0].col;
      for (const [addr, value] of pairs) {
        if (!addr) s.cho ??= [];
        if (value === '') continue;
        if (addr && addr.row !== DUNG && !s.thang.has(addr.row)) veKhay({ addr, value }, addr.row.startsWith('legacy:') ? 'LEGACY_NOT_FOUND' : 'TRIP_NOT_FOUND');
        else if (nhanSo(addr) && soTien(value)) { s.mo.delete(khoa(addr)); ids.push(xep(addr, 'set', daThay(addr), value, 'paste')); daDan.push(addr); }
        else vaoKhay(value, undefined, cot);
      }
      const cuoi = pairs.findLast(([addr]) => addr)?.[0];
      const giay = { month: s.thang.get(cuoi?.row) ?? s.thangXem, row: null, col: cuoi?.col ?? 'price', end: true };
      const thua = du.filter(x => x !== '');
      s.notices = s.notices.filter(x => !(x.thua && thua.includes(x.value)));   // bấm Ghi lại sau lần bị trả: không thành hai số
      for (const value of thua) if (s.cho) vaoKhay(value, undefined, cot); else neu('chua-vao-o', null, value, { cot: giay.col, giay: danhDau(giay), thua: true });
      if (daDan.length) s.tro = Move.pasted(s.tro, daDan.map(choO), after && choO(after), bang);
      if (pairs.some(([, value]) => value !== '')) s.lanDan = (s.lanDan ?? 0) + 1;   // trang biết một lượt dán có vào lõi hay không
      return ids;
    }

    // Lượt dán bị trả lại trước khi vào lõi: mỗi số thành một mục ở dòng tổng kèm hàng của nó, tới khi được đặt vào đúng hàng đó hay người dùng bỏ.
    function traDan(so, month) {
      for (const { addr, value } of so) {
        if (soTrongSo(addr) === value) continue;
        s.notices = s.notices.filter(x => !(x.tra && x.value === value && x.giay.row === addr.row));
        neu('chua-vao-o', null, value, { cot: addr.col, giay: danhDau({ month, row: addr.row, col: addr.col, end: false }), tra: true });
      }
    }

    return {
      traDan,
      // Gọi lúc bấm Ghi: số đã thấy chụp ở lúc này. Dòng trống bỏ qua đúng một hàng; tới hàng không còn chắc thì các giá còn lại vào khay.
      paste(o, values) {
        truocDan();
        if (!s.active || khoa(s.active) !== khoa(o)) chonO(o);   // dán ở ô đã chọn từ trước thì mốc vẫn là lúc chọn
        s.tuMay = false;
        let at = o;
        const cap = [], du = [];
        for (const value of values) {
          if (at?.row === DUNG && o.row !== DUNG) du.push(value); else cap.push([at, value]);
          if (nhanSo(at)) at = duoi(at, 'down');
        }
        return pasteAt(cap, { after: at, du });
      },
      pasteAt,
    };
  }

  return { tao };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7LoiDan;
