/* Dán vào lõi nhập liệu (so-khach-v7-loi-nhap.js): một khối dán từ ô đang chọn, hay từng cặp ô–số của bảng dán. Hàm thuần như lõi. */
const SoKhachV7LoiDan = (() => {
  'use strict';
  const Move = typeof SoKhachV7ConTro === 'undefined' ? require('./so-khach-v7-con-tro.js') : SoKhachV7ConTro;
  const { DUNG, khoa, soTien } = typeof SoKhachV7LoiO === 'undefined' ? require('./so-khach-v7-loi-o.js') : SoKhachV7LoiO;

  // s và các hàm truyền vào là của lõi. Trả các ý định paste, pasteAt, sapDan để gắn vào on.
  function tao(s, { neu, catKhay, traKhay, vaoKhay, veKhay, chot, chonO, nhanSo, duoi, xep, daThay, choO, bang }) {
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
      const daBao = s.sapDan.length > 0;   // đã bấm Ghi và báo trước (sapDan): lúc đó đã dọn chỗ và dời con trỏ, giờ chỉ xếp lệnh
      if (!daBao) truocDan();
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
      for (const value of du.filter(x => x !== '')) if (s.cho) vaoKhay(value, undefined, cot); else neu('chua-vao-o', null, value, { cot: giay.col, giay });
      if (daDan.length && !daBao) s.tro = Move.pasted(s.tro, daDan.map(choO), after && choO(after), bang);
      return ids;
    }

    return {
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
      // Bảng dán vừa bấm Ghi: giấy đã qua các ô này, dù lệnh còn đợi tới lượt mới xếp (pasteAt). Trả hàm gọi khi lượt dán xong; false: chưa lệnh nào đi,
      // coi như chưa dán, trừ khi trong lúc đợi đã gõ tiếp ở chỗ khác.
      sapDan(cells, after = null) {
        truocDan();
        const was = s.tro;
        s.tro = Move.pasted(s.tro, cells.map(choO), after && choO(after), bang);   // bảng lúc chưa dán
        const { flow } = s.tro;
        s.sapDan = cells;
        return sent => {
          if (!sent && s.tro.flow === flow) s.tro = { ...s.tro, flow: was.flow, run: was.run };
          s.sapDan = [];
        };
      },
    };
  }

  return { tao };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7LoiDan;
