/* Khay "Chưa vào ô nào" của lõi nhập liệu (NHAP-LIEU-01, specs/so-khach-loi-nhap.md mục 6): số gõ hay rơi ra ngoài mọi ô, giữ từng số riêng tới khi người
   dùng chọn ô hay bỏ. Làm việc trên trạng thái s của so-khach-v7-loi-nhap.js; không đụng trang, mạng hay giờ. */
const SoKhachV7LoiKhay = (() => {
  'use strict';
  const { DUNG, FEE_OTHER, kemGhiChu } = typeof SoKhachV7LoiO === 'undefined' ? require('./so-khach-v7-loi-o.js') : SoKhachV7LoiO;

  /** neu(kind, addr, value, extra): thêm một câu vào s.notices. choO(o): chỗ của luật con trỏ. daThay(o): số đã thấy của ô. */
  function tao(s, { neu, choO, daThay }) {
    // Số gõ ở chỗ sổ không nhận mà thứ tự giấy vẫn chắc (hết chuyến, hàng sổ không nhận số): giay nói gõ ở đâu, câu ở dòng tổng như trang hôm nay. Không có giay
    // là số chưa biết của ô nào (mục 6): giữ lại tới khi người dùng chọn ô.
    // Người gõ đã đổi một chuyến ra khỏi tháng này hay đưa một chuyến của tháng khác vào (lệnh chưa xong hay đã lưu). Giấy đang chép có thể là của tháng kia,
    // và trang tự theo chuyến sang tháng nhận lúc nào không hẹn: số gõ ngoài ô của tháng này phải nêu được ở cả tháng khác. Xét lúc vẽ dòng tổng, không phải
    // lúc gõ, vì chuyến có thể đổi sau khi số đã vào khay.
    const roiThang = (cu, moi, month) => cu === month && Boolean(moi) && moi.slice(0, 7) !== month;
    const vaoThang = (nha, moi, month) => nha !== month && Boolean(moi) && moi.slice(0, 7) === month;   // nha: tháng của chuyến trước mọi lần đổi
    const chuyenDi = month => s.outbox.some(c => c.addr.col === 'date' && (roiThang(c.saw.month, c.value, month) || vaoThang(c.saw.month, c.value, month)))
      || [...s.daDoi.values()].some(d => d.roi.some(cu => roiThang(cu, d.sau, month)) || vaoThang(d.roi[0], d.sau, month));
    const noiGo = () => {
      const o = s.active;
      if (s.cho || !o) return null;
      return o.row === DUNG ? { ...choO(o), col: s.het?.col ?? 'price', end: s.het?.end ?? false } : { ...choO(o), end: false };
    };
    // Cột đang chép của một ô: ở ô dừng là cột đã đi xuống tới đó, không phải cột Đơn giá của dòng tổng.
    const cotDang = (o = s.active) => (o.row === DUNG ? s.het?.col ?? s.cot : o.col);
    // s.ve là chỗ để về khi con trỏ rời chỗ đang chép dở (ghé số chờ, ô Khác, ra ngoài bảng, bấm xem): moc là thứ tự chuyến trên giấy của chỗ đó, cot là
    // cột đang chép, cho là các số đang giữ ở khay, dungLai là lúc đó đang dừng. Chụp một lần lúc rời chỗ đó; qua bao nhiêu ô Khác và lượt ghé vẫn là bản
    // đầu. Bấm xem một ô đã có số, con trỏ đi tiếp bằng phím hay vừa dừng thì chỉ còn { moc }.
    const mocVe = () => s.ve?.moc ?? s.moc;
    const giuMoc = () => s.ve && { moc: s.ve.moc };
    const noiVe = truoc => (s.ve?.cot === undefined
      ? { moc: mocVe(), cot: truoc && cotDang(truoc) !== 'other' ? cotDang(truoc) : s.cot, cho: s.cho, dungLai: !truoc || truoc.row === DUNG } : s.ve);
    // Qua ô Khác thì số giữ ở lượt dừng trước thôi theo tay bấm: lượt dừng vẫn còn, danh sách giữ bắt đầu lại.
    const noiQuaKhac = truoc => { const ve = noiVe(truoc); return ve.cho ? { ...ve, cho: [] } : ve; };
    // Gõ hay đặt số ở một ô thì đó là chỗ đang chép mới, trừ khi đang trả lời số chờ vừa ghé.
    const choMoi = () => { if (s.ve?.cot === undefined || s.tro.kind !== 'waiting') s.ve = null; };
    // cot: số gõ ở cột nào (giá hay phí). Không đứng ở ô nào, hay đứng tạm ở ô dừng giữa lượt dừng vì không chắc, thì là cột gõ gần nhất.
    const vaoKhay = (value, note, cot = s.active && !(s.cho && s.active.row === DUNG) ? cotDang() : s.cot) => {
      const giay = noiGo(), cau = neu('chua-vao-o', null, giay ? value.replace(/^(-?)0+(?=\d)/, '$1') : value, { cot, ...kemGhiChu(note), ...(giay && { giay }) });
      s.cho?.push(cau);
      if (s.cot === FEE_OTHER) s.cot = null;   // chỉ số đầu chắc là phí; Enter hay Tab sau đó đi đâu thì trang không biết: số sau không mang loại
    };
    // Ô dừng là chỗ người gõ đứng mà mắt nhìn giấy. ↑ đứng yên tới khi Esc: còn số chưa ghi nêu ở đó (gõ lên sửa nó là đè chuyến cuối), hay dừng giữa cột.
    const giuODung = () => s.loose !== '' || s.notices.some(x => x.kind === 'chua-vao-o' && x.giay && x.giay.row === null && x.giay.month === s.thangXem)
      || (!s.het?.end && !s.tro.chosen);
    // Số đã nêu mà vừa vào đúng một chuyến thì rời câu. Gõ ở một hàng thì chính hàng đó phải nhận.
    function goKhoiCau(addr, value, told) {
      const i = s.notices.findIndex(x => (!told || told.has(x)) && x.giay &&(x.giay.col === 'price') === (addr.col === 'price') && x.value === value && (x.giay.row ?? addr.row) === addr.row);
      if (i >= 0) s.notices.splice(i, 1);
    }
    const catKhay = () => { if (s.loose) { vaoKhay(s.loose); s.loose = ''; } };
    // Một phím vào khay từ chỗ không phải ô nào (khung ô Khác, lượt gõ theo hàng không đi tiếp được): như gõ ở ô dừng. Trả phần số còn đang gõ.
    function phimKhay(key) {
      if (key === 'Enter' || key === 'Tab') catKhay();
      else if (key === 'Backspace') s.loose = s.loose.slice(0, -1);
      else if (/^[0-9]$/.test(key)) s.loose += key;
      return s.loose;
    }
    // Số từ khay đặt vào ô: chưa phải lệnh, còn đi theo tay bấm cho tới khi Enter.
    function dat(cau) {
      s.notices = s.notices.filter(x => x !== cau);
      s.draft = { addr: s.active, saw: daThay(s.active), text: cau.value, khay: true, cot: cau.cot, ...kemGhiChu(cau.note) };
    }
    function traKhay() {
      const cau = neu('chua-vao-o', null, s.draft.text, { cot: s.draft.cot, ...kemGhiChu(s.draft.note) });
      s.draft = null;
      return cau;
    }
    // Chuyến đã xóa hay sang tháng khác: việc chưa gửi của nó về khay kèm chỗ cũ, không tự bay vào ô nào (kể cả ở lần bấm kế).
    // Lệnh xóa trắng không có số để cất, chỉ còn câu nhắc là chưa xóa.
    const veKhay = (x, code) => neu(x.value === null ? 'chua-xoa' : 'chua-vao-o', null, x.value, { tu: x.addr, cot: x.addr.col, loai: x.loai, code, ...kemGhiChu(x.note) });

    return { cotDang, mocVe, giuMoc, noiVe, noiQuaKhac, choMoi, chuyenDi, vaoKhay, giuODung, goKhoiCau, catKhay, dat, traKhay, veKhay, phimKhay };
  }

  return { tao };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SoKhachV7LoiKhay;
